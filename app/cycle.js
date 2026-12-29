import {state,today,offset,monthEnd,dateText,money,categoryOf,escapeText as esc,person} from './core.js';
import {budget} from './budget.js';
import {salaryReceipt} from './payroll.js';
import {suggestedSaving} from './household.js';
import {balances} from './wallet.js';
import {remainingFor,allocate,run} from './finance.js';
import {incomeRows} from './income.js';
import {byAccount} from './cards.js';

const row=(label,n)=>'<div class="row"><span>'+esc(label)+'</span><b>'+money(n)+'</b></div>';
const button=(action,label,id='')=>'<button type="button" class="wide" data-action="'+action+'" data-id="'+id+'">'+label+' ›</button>';
export function receipts(end,viewer){
  const scope=budget(state,viewer),now=today();
  const result=[];
  state.records.forEach((r,i)=>{
    if(r.history||r.type!=='income'||r.fact!=null||!r.plan||r.date>end||!scope.record(r)||byAccount(r.accountId))return;
    result.push({r,i,salary:salaryReceipt(state,r),late:r.date<now});
  });
  return result.sort((a,b)=>a.r.date.localeCompare(b.r.date));
}

// Planned purchases, minimum payments and protected goals are already in the forecast.
export function cycle(f,items=receipts(f.end)){
  const now=today(), next=items.find(x=>!x.late), pay=items.find(x=>!x.late&&x.salary);
  const until=pay?.r.date||next?.r.date||[monthEnd(now),f.end].sort()[0];
  const week=[offset(now,6),f.end].sort()[0];
  let left=0,weekly=0,planned=0,loans=0,other=0,saving=0;
  const months=new Map();
  for(let date=now;date<=until||date<=week;date=offset(date,1)){
    const d=f.days[date],value=remainingFor(d);
    if(date<=week)weekly+=value;
    if(date>until)continue;
    left+=value;
    const month=date.slice(0,7);
    months.set(month,(months.get(month)||0)+value);
    planned+=d.expense-d.spent;
    saving+=d.saving||0;
    loans+=d.grace||0;
    other+=d.extra-(d.cardExtra||0)+d.lock-(d.saving||0);
    if(date===now)for(const e of d.events){
      const deposit=state.deposits[e.index];
      if(e.kind==='open'&&!deposit.planned)other-=deposit.principal;
    }
    if(date===now)for(const i of d.items){
      const r=state.records[i];
      if(r.type==='extra'&&r.fact&&!byAccount(r.accountId))other-=r.fact;
    }
  }
  for(const p of f.pending)if(p.date>=now&&p.date<=until)loans+=p.remaining;
  return {until,pay,next,week,left,weekly,planned,loans,other,saving,months};
}

export function envelopes(f,period){
  const scope=budget(state),now=today(),since=offset(now,-90);
  const caps=new Map(),history=new Map(),result=new Map();
  for(const b of state.budgets){
    if(scope.family?b.owner!=='all':!(b.owner==='me'||b.owner==='all'&&!b.familyOnly))continue;
    caps.set(b.category,b.amount);
  }
  const available=new Map([...period.months.keys()].map(m=>[m,new Map(caps)]));
  for(const r of state.records){
    if(!['expense','extra'].includes(r.type)||!scope.record(r))continue;
    const cat=categoryOf(r),month=available.get(r.date.slice(0,7));
    if(month?.has(cat))month.set(cat,Math.max(0,month.get(cat)-(r.fact??r.plan)));
    if(r.type==='expense'&&r.fact&&f.typical&&r.date>=since&&r.date<now&&!caps.has(cat))
      history.set(cat,(history.get(cat)||0)+r.fact);
  }
  const add=(amount,weights)=>{
    const buckets=Array.from(weights,([category,weight])=>({category,weight})).filter(x=>x.weight>0);
    if(!buckets.length)buckets.push({category:'На выбор',weight:1});
    for(const x of allocate(amount,{buckets}))result.set(x.category,(result.get(x.category)||0)+x.value);
  };
  for(const [month,n] of period.months){
    const weights=available.get(month),priority=Math.min(n,[...weights.values()].reduce((a,b)=>a+b,0));
    if(priority)add(priority,weights);
    if(n>priority)add(n-priority,history);
  }
  return [...result].sort((a,b)=>b[1]-a[1]);
}

function familyTotals(){
  if(!state.familyEnabled)return '';
  const loose={},sums=balances(state,today(),loose);
  for(const a of state.accounts)if(!byAccount(a.id))loose[a.owner||'me']=(loose[a.owner||'me']||0)+(sums.get(a.id)||0);
  return '<details><summary>Чьи деньги на счетах</summary>'+
    Object.entries(loose).filter(([,n])=>n).map(([owner,n])=>row(person({owner}),n)).join('')+'</details>';
}

export function delayDialog(f,openForm){
  const pay=receipts(f.end).find(x=>!x.late&&x.salary);
  if(!pay)return;
  const date=offset(pay.r.date,7),rows=state.records.slice();
  rows[pay.i]={...pay.r,date};
  const trial=run({keepLimit:f.baseLimit,keepToday:f.limit},today(),state.deposits,rows,f.end,f.cards);
  const revised=run(null,today(),state.deposits,rows,f.end,f.cards);
  openForm('Если зарплата задержится',
    '<p>'+esc(pay.r.name)+' · '+money(pay.r.plan)+' переносится с '+dateText(pay.r.date)+' на '+dateText(date,true)+'. График не изменится.</p>'+
    '<div class="summary">'+row('Лимит сегодня',f.limit)+row('При задержке',revised.limit)+row('Минимум при прежнем темпе',trial.min)+'</div>'+
    (trial.firstShort?'<p class="warn">При текущем дневном лимите с '+dateText(trial.firstShort,true)+' не хватит до резерва. Максимальная нехватка '+money(trial.reserve-trial.min)+'.</p>':'<p>При сегодняшнем лимите по внесённым данным резерв сохранится до '+dateText(f.end,true)+'.</p>')+
    button('cycle','Вернуться к плану'));
}

export function cycleDialog(f,openForm){
  const p=cycle(f),now=today(),scope=budget(state);
  const goals=state.goals.map((g,i)=>({g,i})).filter(({g})=>scope.owned(g)&&g.saved<g.target&&g.protect!==false&&g.date>=now).sort((a,b)=>a.g.date.localeCompare(b.g.date));
  let allocated=0;
  const suggestions=goals.map(({g,i})=>{
    const value=suggestedSaving(g,f,allocated);
    allocated+=value;
    return button('contribute',esc(g.name)+(value?' · можно отложить '+money(value):' · осталось '+money(g.target-g.saved))+' к '+dateText(g.date,true),i+':'+value);
  });
  const unsafe=f.health.difference!==0||f.firstShort||f.health.issues.some(x=>x.id==='card');
  openForm('План до '+dateText(p.until,true),
    (unsafe?'<p class="warn">'+(f.firstShort?'Риск нехватки денег с '+dateText(f.firstShort,true):'Уточните остатки и платежи')+'</p>'+button('health','Проверить прогноз'):'')+
    '<p>По '+dateText(p.until)+' включительно. Доступно за весь период, с учётом дневных лимитов. Плановый доход доступен со следующего дня или после подтверждения.</p>'+
    '<div class="summary">'+row('Защищено сейчас с учётом целей',f.reserve)+
    row('Взносы по кредитам',p.loans)+row('Покупки в плане',p.planned)+
    (p.other?row('Другие списания и вклады',p.other):'')+(p.saving?row('На цели по срокам',p.saving):'')+
    (!unsafe?row('Ещё на покупки за период',p.left):'')+'</div>'+
    (!unsafe?'<h2>Как распределить '+money(p.left)+'</h2><div class="summary">'+
    (envelopes(f,p).map(([name,value])=>row(name,value)).join('')||'Свободного лимита пока нет')+
    '</div><p>Сначала учитываем остатки месячных бюджетов'+(scope.family?' всей семьи':'')+'. '+(f.typical?'Остальное делим по покупкам за 90 дней.':'Пока истории мало, остаток оставляем на выбор.')+' Это ориентиры в пределах дневных лимитов.</p>'+
    row((p.week===offset(now,6)?'На 7 дней, по ':'До конца прогноза, по ')+dateText(p.week),p.weekly):'')+
    familyTotals()+button('showBudgets','Настроить бюджеты')+
    (p.pay&&!unsafe?button('delayPay','Если зарплата задержится на неделю'):'')+
    '<h2>Накопления</h2>'+
    (!unsafe&&f.free>0?'<p>Сверх расходов и резерва по прогнозу свободно <b>'+money(f.free)+'</b>. '+(goals.length?'Сначала показаны ближайшие цели.':'Выберите, на что копить.')+'</p>':'')+suggestions.join('')+
    button('goals','Все цели')+button('incomePlan','Поступления'));
}

function incomeLine({r,i,late}){
  return button('edit',(late?'Не подтверждено · ':'')+dateText(r.date,true)+' · '+esc(r.name)+(state.familyEnabled?' · '+esc(person(r)):'')+' · '+money(r.plan),i);
}

export function incomeDialog(f,openForm){
  const items=receipts(f.end),month=today().slice(0,7);
  const expected=items.filter(x=>!x.late&&x.r.date.startsWith(month)).reduce((n,x)=>n+x.r.plan,0);
  const received=incomeRows(state).reduce((sum,r)=>sum+(r.date.startsWith(month)?r.value:0),0);
  openForm('Доходы', '<div class="summary">'+row('Получено за месяц',received)+row('Ожидается до конца месяца',expected)+'</div>'+
    button('deposit','Добавить доход')+button('family','График зарплаты')+
    '<h2>Ожидаемые поступления</h2><p>Откройте запись, чтобы подтвердить сумму или изменить дату.</p>'+
    (items.slice(0,5).map(incomeLine).join('')||'<p>Нет ожидаемых поступлений.</p>')+
    (items.length>5?'<details><summary>Другие поступления · '+(items.length-5)+'</summary>'+items.slice(5).map(incomeLine).join('')+'</details>':'')+
    button('feed','Полученные доходы','income')+button('exportIncome','Выгрузить доходы'));
}
