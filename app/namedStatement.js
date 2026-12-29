import {currencyCode,maskKey,bankSource} from './currency.js';
import {convertRows} from './mapping.js';
import {budget} from './budget.js';
import {people,who,sourceKey,accountTitle,escapeText as esc,person} from './core.js';
import {byAccount} from './cards.js';

const norm=v=>String(v??'').trim().toLowerCase().replaceAll('ё','е').replace(/\s+/g,' ');
export function namedStatement(rows){
  const cols=new Map(Object.entries(rows[0]||{}).map(([k,v])=>[norm(v),k]));
  const keys=['имя счета','номер карты','дата операции','сумма в валюте счета','валюта счета','статус','категория по-умолчанию','описание'];
  if(!keys.every(k=>cols.has(k)))return null;
  const [name,card,date,sum,currency,status,category,description]=keys.map(k=>cols.get(k));
  const groups=new Map();
  let excluded=0,rounded=0;
  for(const [i,row] of rows.entries()){
    if(!i)continue;
    const mark=norm(row[status]);
    if(mark!=='ок'&&mark!=='ok'){excluded++;continue;}
    const alias=String(row[name]||'').trim();
    if(!alias||alias.length>60)throw Error('Проверьте имя счёта в строке '+(i+1));
    const code=currencyCode(row[currency]);
    const key=maskKey(norm(alias),code);
    if(!groups.has(key))groups.set(key,{alias,currency:code==='RUB'?undefined:code,cards:new Map(),rows:[]});
    const group=groups.get(key);
    const last=String(row[card]||'').replace(/\D/g,'').slice(-4);
    if(last.length===4)group.cards.set(last,(group.cards.get(last)||0)+1);
    const item=convertRows([row],{header:i,mask:'0',mode:'signed',map:{date,sum,currency,category,description}}).purchases[0];
    if(!item){excluded++;continue;}
    if(Number(row[cols.get('округление')]))rounded++;
    item.review=/^(переводы|кредиты)$/.test(norm(item.category))||norm(row[cols.get('учет в аналитике')])==='нет';
    item.mask=key;
    group.rows.push(item);
  }
  if(!groups.size)throw Error('В таблице нет операций со статусом ОК.');
  if(groups.size>100)throw Error('Слишком много названий счетов. Разделите выписку.');
  return {groups:[...groups.values()].filter(g=>g.rows.length),excluded,rounded};
}

// The account name is the grouping key. A card suffix is just a suggested label.
export function chooseNamed(doc,s,source,host,preview,display){
  const scope=budget(s);
  function paint(){
    preview.replaceChildren();
    source.oninput=paint;
    const choices=doc.groups.map(g=>{
      const binding=(s.statementNames||[]).find(b=>b.key===sourceKey(bankSource(source.value,g.currency),norm(g.alias)));
      const known=s.accounts.find(a=>a.id===binding?.id);
      const cards=[...g.cards].sort((a,b)=>b[1]-a[1]).map(([mask])=>mask);
      const candidates=s.accounts.filter(a=>cards.includes(a.mask.slice(-4))&&norm(a.source)===norm(bankSource(source.value,g.currency)));
      const saved=known||(candidates.length===1?candidates[0]:null);
      const hidden=saved&&!scope.owned(saved);
      const shared=/совместн|общий счет/.test(norm(g.alias));
      return {...g,cards,saved,hidden,shared};
    });
    host.innerHTML='<h3>Счета из выписки</h3><p>Карты объединены по имени счёта. Выберите уже добавленные счета и кредитки. Возможные кредитки без привязки пропускаются. Сначала создайте кредитку в «Счетах» или выберите другой тип. Для общих денег откройте семейный бюджет.</p>'+
      '<p>Загружено строк со статусом ОК · '+choices.reduce((n,g)=>n+g.rows.length,0)+'. Пропущено · '+doc.excluded+'. Суммы в валюте счёта без бонусов. Округление не добавлено к покупкам · '+doc.rounded+' строк.</p>'+
      choices.map((g,i)=>{
        const options=[['skip','Пропустить счёт']];
        if(!g.hidden){
          for(const a of s.accounts.filter(a=>scope.owned(a)&&a.currency===g.currency))options.push(['use:'+a.id,accountTitle(a)+' · '+person(a)+(byAccount(a.id,s)?' · кредитка':'')]);
          if(!g.saved)for(const owner of scope.family?Object.keys(people()):['me'])options.push([owner,'Новый счёт · '+person({owner})]);
        }
        const selected=g.hidden?'skip':g.saved?'use:'+g.saved.id:g.shared?(scope.family?'shared':'skip'):/платинум|platinum|кредит/i.test(g.alias)?'skip':'me';
        return '<section class="summary"><label>'+esc(g.alias)+(g.currency?' · '+g.currency:'')+' · '+g.rows.length+' операций<select name="bind'+i+'">'+
          options.map(([v,t])=>'<option value="'+esc(v)+'" '+(v===selected?'selected':'')+'>'+esc(t)+'</option>').join('')+
          '</select></label><label>Окончание для нового счёта<input inputmode="numeric" name="suffix'+i+'" maxlength="6" value="'+(g.cards[0]||'')+'"></label><small>'+
          (g.hidden?'Счёт доступен в семейном бюджете':g.cards.length?'Карты · '+g.cards.join(', '):'В файле нет номера карты. Укажите последние цифры счёта.')+'</small></section>';
      }).join('')+'<button type="button" class="primary wide" id="namedPreview">Проверить операции</button>';
    const get=n=>host.querySelector('[name="'+n+'"]');
    function reset(){
      preview.replaceChildren();
      choices.forEach((g,i)=>get('suffix'+i).parentElement.hidden=!who.includes(get('bind'+i).value));
    }
    host.oninput=reset;reset();
    host.querySelector('#namedPreview').onclick=()=>{
      const purchases=[],bindings=new Map(),used=new Set();
      let excluded=doc.excluded;
      try{
        choices.forEach((g,i)=>{
          const value=get('bind'+i).value;
          if(value==='skip'){excluded+=g.rows.length;return;}
          const a=s.accounts.find(x=>'use:'+x.id===value);
          const mask=a?.mask||get('suffix'+i).value.trim();
          if(!/^\d{1,6}$/.test(mask)||used.has(maskKey(mask,g.currency)))throw Error('Укажите разные окончания для выбранных счетов.');
          if(!a&&s.accounts.some(x=>sourceKey(x.source,x.mask)===sourceKey(bankSource(source.value,g.currency),mask)))throw Error('Счёт уже есть. Выберите его из списка.');
          used.add(maskKey(mask,g.currency));
          bindings.set(maskKey(mask,g.currency),{account:a,owner:a?.owner||value,alias:g.alias,key:sourceKey(bankSource(source.value,g.currency),norm(g.alias))});
          for(const row of g.rows)purchases.push({...row,mask});
        });
        if(!source.value.trim())throw Error('Введите название источника.');
        display({purchases,excluded,bindings,skippedAccounts:excluded-doc.excluded});
        source.oninput=paint;
      }catch(e){preview.textContent=e.message;}
    };
  }
  paint();
}
