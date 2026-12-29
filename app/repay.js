import {linked,cardBreakdown} from './cards.js';
import {run} from './finance.js';
import {$,state,today,money,person,dateText,escapeText as esc,monthLabel} from './core.js';
import {form,field,cashField,cents,select} from './controls.js';
import {groups} from './loans.js';
import {debt} from './creditTools.js';
import {simulate,toDeadline} from './repayMath.js';
import {monthlyDate} from './schedule.js';

export function repayment(openForm,f){
  const contracts=groups(f.cards);
  const loans=contracts.map((g,i)=>{
    const card=linked(g);
    const parts=card&&(f.cards?.get(card.accountId)??cardBreakdown(card));
    const d=debt(g,parts);
    const grace=card?.planGrace&&card.grace&&card.grace.due>=today()?parts.grace:0;
    let graceMonths=0;
    if(grace)while(graceMonths<600 && monthlyDate(today(),graceMonths)<=card.grace.due)graceMonths++;
    const r=g.rows.find(r=>r.plan>(r.fact||0));
    return {i,grace,graceMonths,name:g.name,owner:g.owner,amount:d.amount,rate:g.meta?.rate,
      checked:d.record&&!d.stale,payment:r?r.plan-(r.fact||0):0};
  }).filter(l=>l.amount!==0);
  if(!loans.length){openForm('План погашения','<p>Нет открытых долгов.</p>');return;}
  const missing=loans.filter(l=>l.amount==null || l.rate==null || !l.payment);
  if(missing.length){
    openForm('План погашения','<p>Для расчёта по всем долгам укажите остаток, ставку и ближайший платёж.</p>'+
      missing.map(l=>'<button type="button" class="line" data-action="'+(l.rate==null?'contract':l.amount==null?'debtAmount':linked(contracts[l.i])?'cardSettings':'contract')+'" data-id="'+l.i+'">'+esc(l.name)+' · '+(l.amount==null?'Остаток':l.rate==null?'Ставка':'Взнос')+' ›</button>').join(''));return;
  }
  const base=simulate(loans,0,'base');
  const first=today();
  const max=monthlyDate(first,599);
  openForm('План погашения',
    field('Что посчитать',select('goal',{extra:'Куда направить доплату',target:'Сколько нужно к дате'},'extra'))+
    field('Сверх обязательных платежей в месяц, ₽',cashField('extra',null).replace('required','placeholder="Введите сумму"'))+
    field('Закрыть все долги к','<input required type="date" name="deadline" min="'+first+'" max="'+max+'" value="'+monthlyDate(first,12)+'">')+
    (contracts.some(g=>linked(g)?.minimum?.percent)?'<p>Для сравнения стратегий берём ближайший взнос по кредитке за основу. В календаре минимум меняется вместе с долгом.</p>':'')+
    '<div id="repayResult" role="status"></div>'+
    '<details><summary>Как устроен расчёт</summary><p>Первый взнос сегодня по текущему остатку, дальше раз в месяц с начислением процентов. Сначала обязательные платежи, затем доплата по убыванию ставки. При сокращении срока общая сумма сохраняется, при снижении платежа уменьшаем взнос пропорционально долгу, доплата остаётся прежней.</p><p>Оценка по ближайшим взносам и годовой ставке, делённой на 12. Льготу учитываем только при включённом резервировании суммы до даты платежа. Новые покупки, комиссии и перерасчёт процентов при утрате льготы не моделируются. Фактический график определяет банк. Календарь не меняется.</p></details>');
  const e=form.elements;
  function paint(){
    const target=e.goal.value==='target';
    e.extra.disabled=e.extra.parentElement.hidden=target;
    e.deadline.disabled=e.deadline.parentElement.hidden=!target;
    const out=$('repayResult');
    if(!form.checkValidity()||(!target&&!e.extra.value)){
      out.textContent='Введите доплату за месяц или выберите расчёт к дате.';return;
    }
    let n=1;
    if(target)while(n<600&&monthlyDate(first,n)<=e.deadline.value)n++;
    const plans=['term','payment'].map((mode,i)=>{
      const r=target?toDeadline(loans,n,mode):simulate(loans,cents(e.extra.value),mode);
      return r&&{...r,title:i?'Уменьшать платёж':'Сокращать срок'};
    });
    const best=plans.filter(Boolean).sort((a,b)=>(target?a.peak-b.peak:0) || a.interest-b.interest || a.months-b.months)[0];
    if(!best){out.textContent='Не получается закрыть долг за 50 лет. Увеличьте доплату или проверьте взносы.';return;}
    // Retain every confirmed outflow. Replace only future payments on modeled loans.
    const modeled = state.records.map(r=>{
      if(r.type!=='loan'||r.history||r.date<first||!loans.some(l=>l.name===r.name&&l.owner===r.owner))return r;
      return {...r,plan:r.fact||0};
    });
    best.schedule.forEach((v,i)=>{
      const date=monthlyDate(first,i);
      if(date<=f.end)v.parts.forEach((amount,j)=>{
        if(amount)modeled.push({type:'loan',date,fact:null,plan:amount,name:loans[j].name,owner:loans[j].owner});
      });
    });
    const check=run(null,today(),state.deposits,modeled);
    const warning=check.firstShort?'<p class="warn">На '+dateText(check.lowDate,true)+' до резерва не хватит '+money(check.reserve-check.min)+'.</p>':
      '<p>Лимит в день до '+dateText(check.end,true)+' · '+money(f.limit)+' → '+money(check.limit)+'</p>';
    const schedule='<details><summary>По месяцам · '+best.schedule.length+'</summary><div class="repayMonths" tabindex="0" role="region" aria-label="Взносы по месяцам">'+best.schedule.map((v,i)=>
      '<div class="repayMonth"><b>'+dateText(monthlyDate(first,i),true)+' · '+money(v.total)+'</b>'+
      v.parts.map((x,j)=>x?'<small>'+esc(loans[j].name)+' · '+money(x)+'</small>':'').join('')+'</div>').join('')+'</div></details>';
    const summary=plans.map(r=>r?'<section class="repayOption '+(best===r?'pick':'')+'"><b>'+r.title+'</b><strong>'+
      (target?'+'+money(r.extra)+' / мес.':r.months+' мес.')+'</strong><small>Проценты · '+money(r.interest)+'</small><small>Во 2-й месяц · '+money(r.second)+'</small></section>':'<section>Срок больше 50 лет</section>').join('');
    out.innerHTML='<div class="summary"><small>'+(target?'Наименьший пиковый платёж':'Меньше процентов за весь срок')+'</small><b>'+best.title+'</b><h2>'+money(best.first)+' в первый месяц</h2>'+
      '<small>Полное погашение · '+monthLabel(monthlyDate(first,best.months-1).slice(0,7))+'</small>'+
      (base&&base.interest>best.interest?'<p>Экономия процентов · '+money(base.interest-best.interest)+'</p>':'')+
      (target?'<p>Сверх обязательных взносов · '+money(best.extra)+' в месяц</p>':'')+warning+'</div>'+
      '<h3>Как разделить первый платёж</h3>'+best.order.map(l=>'<div class="row repayRow"><div>'+esc(l.name)+' · '+esc(person(l))+' · '+l.rate+'%<small>Платёж '+money(l.minimum||0)+' · сверху '+money(l.add)+'</small></div><b>'+money((l.minimum||0)+l.add)+'</b></div>').join('')+
      '<div class="pair">'+summary+'</div>'+schedule+'<p>Оценка при ежемесячных выплатах. '+(loans.some(l=>!l.checked)?'Есть несверенные долги.':'')+'</p>';
  }
  form.oninput=paint;
  paint();
}
