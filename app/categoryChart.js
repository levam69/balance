import {escapeText as esc, money, masked} from './core.js';
import {categoryColor} from './controls.js';
import {merchantKey} from './patterns.js';

const tau=2*Math.PI;
const pct=(value,total)=>masked?'':(100*value/total).toFixed(1).replace('.',',')+'%';
const point=(angle,r)=>[r*Math.sin(angle),-r*Math.cos(angle)].map(x=>x.toFixed(5));
// Use two arcs so a single category also renders a complete circle.
function arc(start,end,gap=0.024){
  const inset=Math.min(gap,(end-start)*0.12)/2;
  return 'M'+point(start+inset,81)+' A81 81 0 0 1 '+point((start+end)/2,81)+' A81 81 0 0 1 '+point(end-inset,81);
}
function places(rows,estimate){
  const shops=new Map();
  for(const r of rows){
    const key=merchantKey(r.name);
    if(!shops.has(key))shops.set(key,{name:r.name?.trim()||'Без названия',amount:0,count:0});
    const shop=shops.get(key);
    shop.amount+=r.value;
    shop.count++;
  }
  const groups=[...shops.values()].sort((a,b)=>b.amount-a.amount);
  if(estimate)groups.push({name:'Оценка без конкретных покупок',amount:estimate,count:0});
  return groups;
}
const labels={Еда:'Магазины',Рестораны:'Рестораны',Подписки:'Сервисы'};
export function categoryChart(container,parts,rows,estimates,open){
  const kind=container.dataset.chart;
  const total=parts.reduce((s,[,n])=>s+n,0);
  const center=container.querySelector('.ring > div');
  const normal=center.innerHTML;
  if(!total)return;
  const svg=container.querySelector('svg'),legend=container.querySelector('.legendlist');
  const panel=container.querySelector('.places');
  const categories=new Map();
  let sum=0;
  parts.forEach(([name,amount],i)=>{
    const start=tau*sum/total,end=tau*(sum+=amount)/total;
    categories.set(name,{name,amount,start,end,i,color:categoryColor(name),rows:[],estimate:0});
  });
  for(const row of rows)categories.get(row.category).rows.push(row);
  for(const row of estimates)categories.get(row.category).estimate+=row.value;
  const data=[...categories.values()];
  svg.innerHTML=data.map(({start,end,color,i})=>{
    const [x,y]=point((start+end)/2,9);
    const shift=data.length===1?'scale(1.055)':'translate('+x+'px,'+y+'px)';
    return '<g style="--lift:'+shift+';stroke:'+color+'"><path d="'+arc(start,end,data.length===1?0:0.024)+'"/></g>'+
      '<path data-sector="'+i+'" d="'+arc(start,end,0)+'" class="sectorHit"/>';
  }).join('');
  legend.innerHTML=data.map(({name,amount,color,i})=>
    '<button type="button" class="slice" data-sector="'+i+'" aria-expanded="false" aria-controls="places-'+kind+'">'+
    '<i style="background:'+color+'"></i><span>'+esc(name)+'<small>'+pct(amount,total)+'</small></span><b>'+money(amount)+'</b></button>'
  ).join('');
  const arcs=svg.querySelectorAll('g'),buttons=legend.querySelectorAll('button');
  let active=null,pinned=null;
  function show(i){
    if(i===active)return;
    if(active!==null){
      arcs[active].classList.remove('lift');
      buttons[active].setAttribute('aria-expanded','false');
    }
    active=i;
    panel.hidden=i===null;
    if(i===null){center.innerHTML=normal;return;}
    const c=data[i];
    const groups=c.groups??=places(c.rows,c.estimate);
    const node=arcs[i];
    buttons[i].setAttribute('aria-expanded','true');
    center.innerHTML='<small>'+esc(c.name)+'</small><strong>'+money(c.amount)+'</strong>';
    if(!node.querySelector('.splits')&&groups.length>1){
      let used=0;
      const slices=groups.slice(0,8).map((g,j)=>{
        const start=c.start+(c.end-c.start)*used/c.amount;
        used+=g.amount;
        const end=j===7?c.end:c.start+(c.end-c.start)*used/c.amount;
        return '<path d="'+arc(start,end)+'" stroke="'+shade(c,j)+'"/>';
      });
      node.insertAdjacentHTML('beforeend','<g class="splits">'+slices.join('')+'</g>');
    }
    node.classList.add('lift');
    panel.innerHTML='<div class="row"><b>'+esc(Object.hasOwn(labels,c.name)?labels[c.name]:'По названиям')+'</b>'+
      '<button class="subtle" type="button" data-all>Все операции ›</button></div>'+
      (groups.length>8?'<small>На кольце семь крупнейших сумм, остальные объединены.</small>':'')+
      '<div class="placeRows"></div>';
    let shown=0;
    const list=panel.lastElementChild;
    function more(){
      const last=Math.min(shown+40,groups.length);
      const html=groups.slice(shown,last).map(({name,amount,count},idx)=>{
        const tag=count?'button':'div';
        const label=count&&merchantKey(name)===merchantKey(c.name)?'Без уточнения':name;
        return '<'+tag+' class="place" '+(count?'type="button" data-shop="'+(shown+idx)+'"':'')+
          ' style="--ink:'+shade(c,Math.min(shown+idx,7))+';--share:'+amount/c.amount*100+'%">'+
          '<span>'+esc(label)+(count>1?' <small>× '+count+'</small>':'')+'</span><small>'+pct(amount,c.amount)+'</small><b>'+money(amount)+'</b></'+tag+'>';
      });
      shown=last;
      list.insertAdjacentHTML('beforeend',html.join('')+(shown<groups.length?'<button type="button" class="subtle" data-more>Показать ещё</button>':''));
    }
    more();
    panel.onclick=e=>{
      const b=e.target.closest('button');
      if(!b)return;
      if(b.hasAttribute('data-more')){b.remove();more();return;}
      open(kind,c.name,groups[b.dataset.shop]?.name);
    };
  }
  function shade(c,j){
    if(!j)return c.color;
    return 'color-mix(in srgb,'+c.color+','+(j%2?'white':'black')+' '+(13+Math.ceil(j/2)*10)+'%)';
  }
  function explore(e){
    const target=e.target.closest('[data-sector]');
    if(!target||e.pointerType==='touch'||pinned!==null)return;
    show(+target.dataset.sector);
  }
  container.onpointerover=explore;
  container.addEventListener('focusin',e=>{if(e.target.matches(':focus-visible'))explore(e)});
  container.onpointerleave=()=>{if(!container.querySelector(':focus-visible'))show(pinned)};
  container.addEventListener('focusout',e=>{if(!container.contains(e.relatedTarget))show(pinned)});
  function pin(i){
    if(pinned!==null)buttons[pinned].classList.remove('pinned');
    pinned=pinned===i?null:i;
    if(pinned!==null)buttons[pinned].classList.add('pinned');
    container.querySelector('.unpin').hidden=pinned===null;
    show(pinned);
  }
  container.onclick=e=>{
    const target=e.target.closest('[data-sector]');
    if(target)pin(+target.dataset.sector);
    if(e.target.closest('.unpin'))pin(null);
  };
  container.onkeydown=e=>{
    if(e.key==='Escape'&&active!==null){
      buttons[active].focus({preventScroll:true});pin(null);
    }
  };
}
