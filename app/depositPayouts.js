import {state,today,start,offset,dateText,money,accountTitle,escapeText as esc} from './core.js';
import {field,cashField,select,cents,dateField,form} from './controls.js';
import {byAccount} from './cards.js';
import {estimate} from './savings.js';

export function cashAccounts(owner){
  const options={'':'Без привязки к счёту'};
  for(const a of state.accounts)if(a.owner===owner&&!a.currency&&!byAccount(a.id))options[a.id]=accountTitle(a);
  return options;
}
export function payoutSchedule(d,i,rows,records){
  const links=d.receipts||{};
  if(d.mode==='end')return '';
  const monthly=d.mode==='monthly',now=today();
  const due=monthly&&!d.planned&&!d.closed&&rows.find(r=>r.date>=start&&r.date<=now&&r.gain&&!links[r.date]);
  const action=r=>'<button type="button" class="wide" data-action="depositInterest" data-id="'+i+'" data-date="'+r.date+'">Подтвердить '+money(r.gain)+' · '+dateText(r.date)+'</button>';
  const entries=rows.filter(r=>!d.closed||r.date<=d.closed).map(r=>{
    const paid=records.get(links[r.date]);
    const pending=monthly&&!paid&&!d.closed&&r.date>=start&&r.date<=now&&!d.planned&&r.gain>0;
    const label=paid?'Получено · '+dateText(paid.date,true):r.date>now||d.planned?'Прогноз':
      monthly?(r.date<start?'До начала учёта':'Нет подтверждения'):'Капитализация';
    return '<div class="interestRow"><div><b>'+dateText(r.date,true)+'</b><small>'+label+'</small></div><b>'+
      (paid?'':'≈ ')+money(paid?.fact??r.gain)+'</b></div>'+(pending&&due!==r?action(r):'')+
      (paid&&!d.closed?'<button type="button" class="subtle" data-action="unbindInterest" data-id="'+i+'" data-date="'+r.date+'">Отвязать поступление</button>':'');
  }).join('');
  return (due?action(due):'')+(entries?'<details><summary>График процентов</summary>'+entries+'</details>':'');
}

export function confirmInterest(id,period,openForm){
  const d=state.deposits[id],now=today();
  if(!d||d.mode!=='monthly'||d.planned||d.closed||period>now||period<start||d.receipts?.[period])return;
  const item=estimate(d).rows.find(r=>r.date===period);
  if(!item?.gain)return;
  const linked=new Set(state.deposits.flatMap(x=>Object.values(x.receipts||{})));
  const from=offset(period,-7),to=offset(period,7);
  const candidates=state.records.filter(r=>r.type==='income'&&r.owner===d.owner&&r.fact>0&&
    !byAccount(r.accountId)&&r.date>=d.open&&r.date>=from&&r.date<=to&&r.date<=now&&!linked.has(r.id));
  const options=Object.fromEntries(candidates.map((r,i)=>['row'+i,dateText(r.date,true)+' · '+money(r.fact)+' · '+r.name]));
  const accounts=cashAccounts(d.owner);
  openForm('Проценты на счёт','<h2>'+esc(d.name)+'</h2><p>За период по '+dateText(period,true)+' ожидается около '+money(item.gain)+'. Укажите фактическую выплату банка.</p>'+
    (candidates.length?field('Зачисление',select('match',{'':'Выберите поступление',...options,new:'Добавить новое поступление'},'').replace('<select','<select required'))+
    '<p>Здесь показаны поступления за неделю до и после даты выплаты. Выберите уже внесённое, чтобы не удвоить доход.</p>':'')+
    '<div id="newInterest">'+field('Счёт зачисления',select('destination',accounts,d.payoutAccount||''))+
    field('Дата получения',dateField('day',period,d.open>start?d.open:start,now))+
    field('Получено, ₽',cashField('amount',item.gain).replace('min="0"','min="0.01"'))+
    '<label class="remember"><input type="checkbox" name="included">Уже учтено в остатке счёта</label></div>',
    v=>{
      if(d.receipts?.[period])return false;
      const existing=candidates.length&&v.match!=='new'?candidates[Number(v.match.slice(3))]:null;
      const r=existing||{id:crypto.randomUUID(),date:v.day,owner:d.owner,accountId:v.destination||null,
        type:'income',plan:0,fact:cents(v.amount),category:'Проценты по вкладам',
        name:('Проценты · '+d.name).slice(0,100),history:!!v.included};
      if(!existing)state.records.push(r);
      d.receipts={...d.receipts,[period]:r.id};
    },'Подтвердить зачисление');
  if(candidates.length){
    const select=form.elements.match;
    const update=()=>{
      const area=form.querySelector('#newInterest');
      area.hidden=select.value!=='new';
      for(const field of area.querySelectorAll('input,select'))field.disabled=area.hidden;
    };
    select.onchange=update;
    update();
  }
}
