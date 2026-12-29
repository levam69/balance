import {today,money,dateText,escapeText as esc} from './core.js';
import {state} from './core.js';
import {cycle} from './cycle.js';
import {simulate} from './repayMath.js';
import {budget} from './budget.js';
import {monthlyDate} from './schedule.js';
import {linked} from './cards.js';

// Replay the existing cash path with one payoff and no further instalments
// for this contract. Do not spend the savings a second time on another loan.
export function payoff(f,g,info,now=today()){
  const quote=info.record?.quote;
  if(!quote||info.record.date!==now||info.stale||!info.amount||g.meta?.draft)return null;
  let released=0,total=0;
  const byDate=new Map();
  for(const r of g.rows){
    const due=r.plan-(r.fact??0);
    if(due<=0)continue;
    if(r.date<now||r.estimate)return null;
    total+=due;
    byDate.set(r.date,(byDate.get(r.date)||0)+due);
  }
  if(!byDate.size)return null;
  let min=f.actual-quote,lowDate=now;
  for(const d of Object.values(f.days)){
    if(d.date<now||d.date>f.end)continue;
    released+=byDate.get(d.date)||0;
    const low=d.low+released-quote;
    if(low<min){min=low;lowDate=d.date}
  }
  return {quote,total,difference:total-quote,min,lowDate,after:f.actual-quote};
}
// Compare one-off payments, leaving the scheduled instalment unchanged.
// Reject a model that cannot reproduce the actual remaining schedule.
function shorter(g,info,free,now){
  const rate=g.meta?.rate, principal=info.amount;
  if(!free||!principal||!(rate>0)||info.stale||g.meta.draft)return;
  const rows=g.rows.filter(r=>r.plan>(r.fact||0));
  const amount=Math.min(free,principal);
  if(!rows.length||rows.length>600||rows[0].date<=now||rows[0].date>monthlyDate(now,1))return;
  let before=principal,after=principal-amount,saved=0;
  for(const [i,r] of rows.entries()){
    if(r.fact||r.estimate||r.date.slice(0,7)!==monthlyDate(rows[0].date,i).slice(0,7))return;
    const a=Math.round(before*rate/1200);
    // Do not count savings for the already elapsed part of this period.
    const fraction=i?1:Math.min(1,(Date.parse(r.date)-Date.parse(now))/(86400000*31));
    const b=a-Math.floor((a-Math.round(after*rate/1200))*fraction);
    if(r.plan<=a||r.plan>before+a)return;
    before+=a-r.plan;
    after=Math.max(0,after+b-r.plan);
    saved+=a-b;
  }
  if(!before&&saved>0)return {amount,saved,full:amount===principal};
}
export function advice(f,debts){
  const now=today(),scope=budget(state);
  if(f.firstShort||f.late||f.health.difference||f.health.issues.some(x=>['opening','late','card'].includes(x.id))||
    state.goals.some(g=>scope.owned(g)&&g.protect!==false&&g.target>g.saved&&(!g.date||g.date<now||g.date>f.end)))return [];
  const options=[];
  for(const info of debts){
    const g=info.g;
    if(info.stale||!info.amount)continue;
    const c=linked(g);
    if(c){
      const parts=f.cards?.get(c.accountId);
      const due=g.rows.find(r=>r.plan>(r.fact||0));
      if(!f.free||!parts||parts.grace||c.minimum?.percent||!c.minimum?.repeat||!c.rate||!due||due.date>monthlyDate(now,1)||
        due.plan!==c.minimum.amount||due.fact)continue;
      const amount=Math.min(f.free,parts.total);
      const cost=balance=>simulate([{amount:balance,rate:c.rate,payment:due.plan}],0,'base')?.interest;
      const saved=cost(parts.total)-cost(parts.total-amount);
      if(saved>0)options.push({g,amount,saved,card:true,full:amount===parts.total,min:f.min-amount});
      continue;
    }
    const exact=payoff(f,g,info,now);
    if(exact&&exact.min>=f.reserve&&exact.difference>0){
      options.push({g,amount:exact.quote,saved:exact.difference,full:true,quoted:true,min:exact.min});
      continue;
    }
    const plan=shorter(g,info,f.free,now);
    if(plan&&!(plan.full&&info.record?.quote&&info.record.date===now))
      options.push({...plan,g,min:f.min-plan.amount});
  }
  return options.sort((a,b)=>b.saved-a.saved||a.amount-b.amount);
}
export const benefit=x=>(x.quoted?'Экономия по графику ':'Экономия на процентах ≈ ')+money(x.saved);
function recommendation(f,options){
  const [x,...others]=options;
  if(!x)return '<p>Пока нет подтверждённой выгоды с сохранением бюджета. Проверьте остатки, ставки, даты и свободную сумму.</p>';
  const period=cycle(f);
  const label=o=>esc(o.g.name)+' · '+money(o.amount);
  return '<div class="advice"><small>Разовая доплата сегодня</small><h3>'+label(x)+'</h3><b class="plus">'+benefit(x)+'</b>'+
    '<p>'+(x.card?'Внести сверх минимума и сохранить размер платежа':x.full?'Проверить полное закрытие':'Уменьшить срок, сохранив платёж')+'. Лимит на жизнь сохраняется.</p>'+
    '<div class="adviceGrid">'+[['После доплаты на счетах',f.actual-x.amount],['Ещё сегодня на жизнь',f.remaining],['На жизнь по '+dateText(period.until,true),period.left],['Резерв без целей',f.reserve-f.goalMoney],['На цели с учётом плана',f.goalMoney+f.plannedSavings],['Минимум сверх резерва',x.min-f.reserve]]
      .map(([k,v])=>'<div><small>'+k+'</small><b>'+money(v)+'</b></div>').join('')+'</div>'+
    '<details><summary>Как выбрали'+(others.length?' · ещё вариантов '+others.length:'')+'</summary>'+
    others.map(o=>'<p>'+label(o)+'<br>'+benefit(o)+'</p>').join('')+
    '<p>Сравниваем доступные варианты по общей экономии при одной доплате. Варианты не складываются. Для оценки берём годовую ставку, делённую на 12, и погашение основного долга сегодня. До первого взноса учитываем оставшиеся дни из 31. Для карт без указанной льготы считаем ближайший минимум без нового начисления, дальше сохраняем сумму платежа без новых покупок. Фактические проценты зависят от даты. Разница по сумме закрытия банка может включать комиссии.</p></details>'+
    '<small>Прогноз до '+dateText(f.end,true)+' при поступлениях по плану. Сверьте расчёт в банке. Деньги не списываются.</small></div>';
}
export function payoffPanel(f,groups,amounts){
  const cards=[];
  const options=advice(f,groups.map((g,i)=>({...amounts[i],g})));
  for(const [i,g] of groups.entries()){
    if(linked(g))continue;
    const info=amounts[i];
    if(info.amount===0||!g.rows.some(r=>r.plan>(r.fact??0)))continue;
    const result=payoff(f,g,info);
    const check='<button type="button" data-action="debtAmount" data-id="'+i+'">Сверить с банком ›</button>';
    let body;
    if(!result)body='<p>Нужны актуальный график и сумма полного закрытия из банка на сегодня.</p>';
    else{

      const {quote,total,difference,min,lowDate,after}=result;
      const risk=f.health.issues.some(x=>['mismatch','opening','card','late'].includes(x.id));
      body='<p>По графику '+money(total)+' · закрытие сегодня '+money(quote)+'</p>'+
        '<b>'+(difference>0?'Возможная экономия '+money(difference):'Экономии по графику нет')+'</b>'+
        '<p>После закрытия '+money(after)+' · минимум '+money(min)+' к '+dateText(lowDate,true)+'</p>'+
        (min<f.reserve?'<p class="warn">До резерва не хватит '+money(f.reserve-min)+'.</p>':
        risk?'<p class="warn">Сначала проверьте данные прогноза.</p>':'<p>По текущему прогнозу резерв сохраняется.</p>');
    }
    cards.push('<section class="pane"><h3>'+esc(g.name)+'</h3>'+body+check+'</section>');
  }
  return cards.length||options.length?'<details class="early" '+(options.length?'open':'')+'><summary>Куда направить свободные деньги</summary>'+recommendation(f,options)+(cards.length?'<details><summary>Полное закрытие по данным банка</summary><p>Каждый вариант рассчитан отдельно. Сравнение учитывает все оставшиеся взносы, включая возможные комиссии. Проверьте сумму в банке. Деньги и график не меняются.</p>'+cards.join('')+'</details>':'')+'</details>':'';
}
