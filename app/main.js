import {exchange} from './exchangeUI.js';
import {convertEntry} from './currency.js';
import {drawPortfolio,editHolding,editRate} from './portfolioUI.js';
import { $,
  parse,
  iso,
  dateText,
  escapeText,
  money,
  compact,
  types,
  start,
  end,
  today,
  renewHorizon,
  state,
  people,
  ownerOf,
  accountTitle,
  person,
  mapping,
  categoryOf } from './core.js';
import { field, cashField, dateField, select, whoField, cents, form, modal, card } from './controls.js';
import {participants,personSummary,moveMoney} from './familyTools.js';
import {toggleMask,masked} from './core.js';
import { initialize, persist, replaceState, request, beginDemo, demo } from './storage.js';
import { run,planLedger } from './finance.js';
import { createAnalytics } from './analytics.js';
import { importDialog, editImported, manageAccounts } from './importUI.js';
import { through, monthEnd, pad, offset, validDate } from './core.js';
import { backup } from './backup.js';
import { historyStart, statementStart } from './core.js';
import { preferences } from './preferences.js';
import {historyDialog,revertImport,movementLine} from './movementUI.js';
import {movementDate} from './movements.js';
import {loanLedger} from './interest.js';
import { linked, byAccount } from './cards.js';
import { accountsView,payCard,paymentSource,editAccount } from './cardUI.js';
import { walletDialog, accountOptions } from './walletUI.js';
import { remind, reminderDialog, exportCalendar } from './reminders.js';
import { planning, planAction, resetPlanningScope } from './planning.js';
import { generated, skipSalary } from './payroll.js';
import { profile } from './profile.js';
import { repayment } from './repay.js';
import { reconcile } from './creditTools.js';
import { loanPage, loanEditor, groups } from './loans.js';
import {confirmInterest} from './depositPayouts.js';
import { savingLine, depositsPage, depositEditor, redeem, confirmFunding } from './deposits.js';
import {exportIncome} from './incomeUI.js';
import {checkForecast,healthDetails,reviewPlans} from './health.js';
import {subscription} from './patterns.js';
import {monthlyDate} from './schedule.js';
import {budget,switchBudget} from './budget.js';
import { drawDaily, dailyDetails, dayBudget, balanceDetails } from './overview.js';
import {undoLast,refreshUndo} from './undo.js';
import {activityDialog} from './history.js';
import {drawOnboarding,setupAction} from './onboarding.js';
import {defaultWallet,recentExpenses,purchaseDialog} from './purchase.js';
import {cycleDialog,incomeDialog,delayDialog} from './cycle.js';
import {weekSnapshot} from './week.js';
import { capital, drawToday, netDialog, nearestBills } from './today.js';
import { splitDialog, rulesDialog, contribute } from './household.js';
import { compareDialog } from './compareUI.js';
import { categoryRule, rememberBox, learn } from './rules.js';
import {drawMember,memberSettings} from './memberView.js';
const more=$('moreTab'),rail=$('rail');
function menu(on){
  rail.classList.toggle('expanded',on);
  more.setAttribute('aria-expanded',String(on));
  if(on)rail.querySelector('button').focus();
}
more.onclick=()=>menu(!rail.classList.contains('expanded'));
document.addEventListener('click',e=>{
  if(e.target!==more&&rail.classList.contains('expanded')&&(!rail.contains(e.target)||e.target.closest('button')))menu(false);
},true);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&rail.classList.contains('expanded')){menu(false);more.focus();}
});
rail.addEventListener('focusout',e=>{if(e.relatedTarget&&!rail.contains(e.relatedTarget)&&e.relatedTarget!==more)menu(false)});
const narrow=matchMedia('(max-width:740px)');
const defaultMode=()=>sessionStorage.getItem('calendarView')||(narrow.matches?'list':'calendar');
let member='';
let screen = 'home', brief = true;
let toastTimer;
let selected = today(),
  mode = defaultMode(),
  forecast;
const analytics = createAnalytics(entry, pickMonth);
try {
  await initialize();
  brief = state.landing !== 'calendar';
} catch (err) {
  $('storage').textContent = 'Ошибка запуска. ' + err.message;
  throw err;
}
function checkpoint(draft){
  const now=today(),family=!!draft.familyEnabled;
  if(!draft.opening&&!draft.second&&!draft.accounts.length&&!draft.records.length&&!draft.walletChecks.length&&!draft.deposits.length&&!draft.holdings?.length&&!draft.otherAssets&&!draft.goals.length&&!draft.salary&&!draft.partnerSalary&&!draft.reports?.length)return;
  const horizon=through();
  const {cards,records}=planLedger(draft,horizon);
  const f=run(null,now,draft.deposits,records,horizon,cards);
  const health=checkForecast({...draft,records},f,now);
  const valid=health.difference===0;
  const safe=valid&&!f.firstShort&&!f.late&&!health.issues.some(x=>x.id==='card');
  draft.weekLimits=weekSnapshot(draft,safe?f.days:{},now,safe?f.baseLimit:0);
  const c=capital(f);
  if(!valid||c.debts.some(d=>d.amount==null))return;
  const key=now.slice(0,7);
  draft.reports=(draft.reports||[]).filter(r=>r.family!==family||!r.date.startsWith(key));
  draft.reports.push({family,date:now,net:c.net,debt:c.total,approx:c.approx});
}
async function refreshDay(){
  if(!demo&&!document.body.inert){
    const draft={...state};
    checkpoint(draft);
    if(JSON.stringify([draft.weekLimits,draft.reports])!==JSON.stringify([state.weekLimits,state.reports])){
      try{await persist({kind:'checkpoint'},s=>{s.weekLimits=draft.weekLimits;s.reports=draft.reports;});}
      catch(err){$('storage').textContent='Не удалось сохранить дневную сводку. '+err.message;}
    }
  }
  render();
}
async function save(event={}) {
  const previous=forecast?.remaining;
  try {
    await persist(event,checkpoint);
    $('storage').textContent = '';
  } catch (err) {
    $('storage').textContent = 'Изменение не сохранено. ' + err.message;
  }
  render();
  if (!$('storage').textContent) {
    clearTimeout(toastTimer);
    $('toast').textContent = forecast.health.difference!==0?'Проверьте расхождение в балансе':
      (event.kind==='scope'?(state.familyEnabled?'Семейный бюджет':'Личный бюджет'):'Сохранено')+' · Ещё сегодня ' + money(forecast.remaining) + (previous!=null && previous!==forecast.remaining && event.kind!=='scope'?' ('+(forecast.remaining>previous?'+':'')+money(forecast.remaining-previous)+')':'');
    if(!$('undoTab').disabled&&event.kind!=='scope'&&event.kind!=='revertLast'){
      const undo=document.createElement('button');
      undo.dataset.action='undoLast';undo.textContent='Отменить';
      $('toast').append(undo);
    }
    $('toast').hidden = false;
    toastTimer = setTimeout(() => ($('toast').hidden = true), 4800);
  } else $('storage').scrollIntoView();
}
function entry(index, planned = null, split = null) {
  const r = state.records[index],
    partial = r.type === 'loan' && r.fact !== null && r.fact < r.plan;
  const status =
    planned !== null
      ? 'Осталось'
      : r.history
        ? 'История'
        : partial
          ? (r.date<today()?'Просрочено · осталось ':'Осталось ') + money(r.plan - r.fact)
          : r.fact !== null
            ? r.type==='loan'?'Внесено':'Факт'
            : r.date < today()
              ? r.type==='loan'?'Просрочено':'Проверить'
              : 'План';
  const style = subscription(r)?'subscription':r.type === 'income' ? 'plus' : r.type === 'loan' ? 'loan' : 'minus';
  const account = r.accountId && state.accounts.find((a) => a.id === r.accountId);
  return (
    '<button class="line" data-action="edit" data-id="' +
    index +
    '"><div>' +
    escapeText(r.name) +
    '<small>' +
    dateText(r.date) +
    ' · ' +
    status +
    ' · ' +
    escapeText(person(r)) +
    ' · ' +
    escapeText(categoryOf(r)) +
    (account ? ' · ' + escapeText(accountTitle(account)) : '') +
    '</small>' +
    (r.comment ? '<div class="memo">' + escapeText(r.comment) + '</div>' : '') +
    '</div><div class="amount ' +
    style +
    '">' +
    (r.type === 'income' ? '+' : '−') +
    money(planned ?? r.fact ?? r.plan) +
    (planned===null&&r.type==='loan'&&r.fact&&split?
      '<small>('+(split.estimated?'≈ ':'')+money(split.interest)+' на проценты)</small>':'') +
    '</div></button>'
  );
}
function firstMonth() {
  const first = historyStart();
  return (first < start ? first : start).slice(0,7) + '-01';
}
const calendarClamp = (d) => (d < firstMonth() ? firstMonth() : d > end ? end : d);
function monthDays(f, month) {
  const scope=budget(state);
  const result = [];
  const paymentSplits=new Map();
  for(const g of groups(f.cards)){
    if(!g.rows.some(r=>r.fact&&r.date.startsWith(month)))continue;
    const split=f.cards?.get(linked(g)?.accountId)??loanLedger(g);
    for(const [id,value] of split.splits)paymentSplits.set(id,value);
  }
  const last = monthEnd(month);
  for (let date = month + '-01'; date <= last; date = offset(date, 1)) {
    result.push(
      f.days[date]
        ? { ...f.days[date], items: [...f.days[date].items] }
        : { date, income: 0, loan: 0, expense: 0, extra: 0, balance: null, items: [] },
    );
  }
  for (const [i, r] of state.records.entries()) {
    if (!scope.record(r)||!r.history || !r.date.startsWith(month)) continue;
    const d = result[Number(r.date.slice(-2)) - 1];
    d.items.push(i);
    if(r.type==='loan'||(r.type==='income'&&byAccount(r.accountId)))continue;
    if (r.type === 'income') d.historyIncome = (d.historyIncome || 0) + (r.fact || 0);
    else d.historyAmount = (d.historyAmount || 0) + (r.fact || 0);
  }
  for(const t of state.transfers){
    if(!scope.transfer(t)||t.manualId||t.kind==='loan')continue;
    const date=movementDate(t);
    if(date.startsWith(month))(result[Number(date.slice(-2))-1].moves??=[]).push(t);
  }
  for(const d of result){
    d.paymentSplits=paymentSplits;
    for(const i of d.items){
      const r=state.records[i];
      if(r.type==='loan'&&r.fact&&state.interestOverrides?.[r.id]!=null&&!paymentSplits.has(r.id))
        paymentSplits.set(r.id,{interest:state.interestOverrides[r.id]});
    }
  }
  return result;
}
function calendarEntries(day){
  return (day.moves||[]).map(movementLine).join('')+
    day.items.map(i=>entry(i,null,day.paymentSplits.get(state.records[i].id))).join('')+(day.events||[]).map(savingLine).join('');
}
let previousScope;
function render() {
  const scope=budget(state);
  if(previousScope!==scope.family){
    analytics.resetScope();
    resetPlanningScope();
    previousScope=scope.family;
  }
  if(!scope.family||screen!=='home'||!brief||!people()[member])member='';
  $('memberView').hidden=!member;
  $('personTab').setAttribute('aria-pressed',String(!!member));
  $('personTab').hidden=!scope.family;
  $('exitDemo').hidden=!demo;
  $('privacy').setAttribute('aria-label', masked ? 'Показать суммы' : 'Скрыть суммы');
  $('privacy').setAttribute('aria-pressed',String(masked));
  $('toast').hidden=true;
  $('personalTab').setAttribute('aria-pressed',String(!scope.family));
  $('householdTab').setAttribute('aria-pressed',String(scope.family&&!member));
  const dark =
    (state.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('themeTab').querySelector('span').textContent = dark ? 'Светлая тема' : 'Тёмная тема';
  $('themeTab').title = $('themeTab').querySelector('span').textContent;
  $('themeTab').setAttribute('aria-label',$('themeTab').title);
  document.body.classList.toggle('compactMode',!!state.compact);
  const keys=state.keys==='digits'?['2','3','4']:['N','I','O'];
  ['addTab','depositTab','feedTab','privacy','nowTab'].forEach((id,i)=>{
    if(state.keys==='off')$(id).removeAttribute('aria-keyshortcuts');
    else $(id).setAttribute('aria-keyshortcuts','Alt+'+(keys[i]|| (i===3?'H':'1')));
  });
  document.body.classList.toggle('familyOn',!!state.familyEnabled);
  $('dateNow').textContent = dateText(today(), true);
  for (const [key, area] of Object.entries({
    home: 'home',
    savings: 'savings',
    property:'property',
    debts: 'loans',
    stats: 'analytics',
    plans: 'planning',
  })) {
    $(area).hidden = screen !== key;
    const button = $(key + 'Tab');
    button.classList.toggle('on', screen === key);
    if (screen === key) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  const showBrief = screen === 'home' && brief;
  for(const b of $('compactNav').children)b.classList.toggle('on',b.dataset.action===(showBrief?'now':screen));
  $('calendarSummary').hidden=brief;
  $('todayView').hidden = !showBrief;
  $('home').querySelector('.layout').hidden = brief;
  $('home').querySelector('h1').textContent = brief ? 'Сегодня' : 'Платёжный календарь';
  $('nowTab').classList.toggle('on', showBrief);
  $('nowTab').setAttribute('aria-pressed',String(showBrief));
  if (showBrief) {
    $('homeTab').classList.remove('on');
    $('homeTab').removeAttribute('aria-current');
  }
  const calendar=screen==='home'&&!brief;
  if(calendar)selected=calendarClamp(selected);
  const horizon = through();
  const far = calendar && selected > horizon;
  const until = far ? monthEnd(selected) : horizon;
  const chartEnd = offset(today(),364);
  const limitDate=until>chartEnd?until:chartEnd;
  const {cards,records}=planLedger(state,limitDate);
  state.records=records;
  forecast = run(member?{viewer:member}:null,calendar?selected:today(),state.deposits,state.records,horizon,cards);
  const health=forecast.health=checkForecast(state,forecast,today(),member||undefined);
  refreshUndo();
  $('foot').hidden=!calendar;
  if(member){
    $('home').hidden=true;
    drawMember(member,forecast);
    return;
  }
  const check=$('forecastCheck');
  check.hidden=!health.issues.length;
  check.classList.toggle('warn',health.difference!==0||health.issues.some(x=>x.id==='card'));
  check.textContent=health.issues.length?health.issues[0].label+' · Проверить прогноз ('+health.issues.length+') ›':'';
  if(health.difference!==0)forecast.remaining=0;
  const extended = far ? run({keepLimit:forecast.baseLimit,keepToday:forecast.limit}, selected, state.deposits, state.records, until,cards) : forecast;
  if(screen==='property')drawPortfolio(capital(forecast));
  if (screen === 'savings') depositsPage(forecast);
  if (screen === 'stats') analytics.draw(forecast);
  if (screen === 'debts') loanPage(forecast);
  if (screen === 'plans') planning(forecast, render);
  remind(forecast);
  if(screen!=='home')return;
  $('home').classList.toggle('bankHome',showBrief);
  drawOnboarding(forecast,showBrief);
  $('period').textContent = 'Прогноз до ' + dateText(forecast.end, true)+' ›';
  if(showBrief){drawToday(forecast);return;}
  drawDaily(forecast);
  $('calendarSummary').querySelector('summary').textContent=forecast.firstShort?'Сводка и лимиты · риск дефицита':'Сводка и лимиты';
  const month = selected.slice(0, 7);
  const days = monthDays(extended, month);
  const f = forecast,
    now = today(),
    day = days[Number(selected.slice(-2)) - 1],
    {next,count,dueSum} = nearestBills(f);
  $('metrics').innerHTML =
    card(scope.family?'Деньги семьи':'Мои деньги', money(f.actual), 'Изменить остатки', f.actual < 0) +
    card('На вкладах', money(f.locked), f.capitalized?'С капитализацией ≈':'Основная сумма') +
    card('Минимум до доходов', money(f.min), dateText(f.lowDate, true), f.min < f.reserve) +
    card(
      'Ближайшие платежи',
      next ? money(dueSum) : 'Нет в плане',
      next
        ? dateText(next.date) +
            ' · ' +
            (count === 1 ? escapeText(state.records[next.index].name) : 'взносов: ' + count)
        : 'До конца прогноза',
    );
  const targets = [
    ['balance', 'Сверить суммы по счетам'],
    ['savings', 'Перейти к вкладам'],
    ['day', 'К дате минимума', f.lowDate],
    next ? ['day', 'К дате платежа', next.date] : ['debts', 'Открыть кредиты'],
  ];
  $('metrics')
    .querySelectorAll('.card')
    .forEach((el, i) => {
      const [action, title, date] = targets[i];
      const b = document.createElement('button');
      b.className = 'card';
      b.dataset.action = action;
      b.title = title;
      if (date) b.dataset.id = date;
      b.innerHTML = el.innerHTML;
      el.replaceWith(b);
    });
  $('pickMonth').textContent = parse(selected).toLocaleDateString('ru-RU',{year:'numeric', month:'long'}) + ' ▾';
  document.querySelector('[data-action=prev]').disabled = month === firstMonth().slice(0, 7);
  document.querySelector('[data-action=next]').disabled = month === end.slice(0, 7);
  const firstBank = statementStart();
  $('firstOperation').hidden = !firstBank;
  $('firstOperation').textContent = firstBank ? 'Первая операция из выписок · '+dateText(firstBank,true)+' ›' : '';
  $('outside').hidden = selected <= f.end;
  $('outside').innerHTML =
    'Расчёт по текущему лимиту и внесённым планам. <button data-action="extend">Продлить прогноз до конца месяца</button>';
  for (const name of ['list', 'calendar']) {
    $(name).classList.toggle('on', mode === name);
    $(name).setAttribute('aria-pressed', String(mode === name));
  }

  $('nextBill').textContent=next?(next.date<now?'Просрочено':'Взнос')+' · '+dateText(next.date)+' · '+money(dueSum):'Нет обязательных взносов';
  if (mode === 'list'){
    const group=d=>d.date===selected||d.items.length||d.moves?.length||d.events?.length?
      '<button class="dateGroup" data-action="day" data-id="'+d.date+'">'+(d.date===now?'Сегодня · ':'')+dateText(d.date)+'</button>'+calendarEntries(d):'';
    const past=days.filter(d=>d.date<selected).map(group).join('');
    const monthList=(past?'<details '+(narrow.matches?'':'open')+'><summary>Ранее в этом месяце</summary>'+past+'</details>':'')+days.filter(d=>d.date>=selected).map(group).join('');
    $('body').innerHTML =
      '<div class="list">' + (monthList || '<p class="emptytext">Операций пока нет</p>') + '</div>';
  } else {
    let grid = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
      .map((x) => '<div class="week">' + x + '</div>')
      .join('');
    const blanks = (parse(month + '-01').getDay() + 6) % 7;
    grid += '<div class="empty"></div>'.repeat(blanks);
    const first = Number(days[0].date.slice(-2));
    for (let i = 1; i < first; i++) grid += '<button disabled class="day past">' + i + '</button>';
    for (const d of days) {
      let subs=0,paid=0,outstanding=d.loan;
      for(const i of d.items){
        const r=state.records[i];
        if(subscription(r))subs+=r.fact??r.plan;
        if(r.type!=='loan'||!r.fact)continue;
        paid+=r.fact;
        if(!r.history)outstanding-=r.fact;
      }
      for(const t of d.moves||[]){
        if(t.kind==='card'&&!t.refund&&t.debit)paid+=(t.out||t.incoming).fact;
      }
      outstanding=Math.max(0,outstanding);
      const other=d.expense+d.extra+(d.historyAmount||0)-subs;
      const income=d.income+(d.historyIncome||0);
      const label=[
        dateText(d.date,true),
        income?'поступления '+money(income):'',
        paid?'внесено '+money(paid):'',outstanding?'кредит '+money(outstanding):'',
        subs?'подписки '+money(subs):'',
        other?'расходы '+money(other):'',
        d.moves?'переводов '+d.moves.length:'',
        d.lock?'отложено '+money(d.lock):'',
        d.balance!==null?'к вечеру '+money(d.balance):'',
        d.low<f.reserve?'ниже резерва':''
      ].filter(Boolean).join(', ');
      const styles = [
        d.date === selected ? 'chosen' : '',
        d.date === now ? 'today' : '',
        d.date < now
          ? 'past'
          : d.balance === null
            ? ''
            : d.low < 0
              ? 'bad'
              : d.low < f.reserve
                ? 'low'
                : '',
      ].join(' ');
      grid +=
        '<button class="day ' +
        styles +
        '" data-action="day" data-id="' +
        d.date +
        '" aria-label="'+label+'" title="'+label+'" aria-pressed="'+(d.date===selected)+'"'+
        (d.date===now?' aria-current="date"':'')+
        '><b>' +
        Number(d.date.slice(-2)) +
        (d.moves?' <i aria-hidden="true">⇄</i>':'')+
        '</b>' +
        (income
          ? '<span class="plus">+' + compact(income) + '</span>'
          : '') +
        (paid?'<span class="loan">✓ −'+compact(paid)+'</span>':'')+
        (outstanding?'<span class="loan">−'+compact(outstanding)+'</span>':'')+
        (subs?'<span class="subscription" title="Подписки" aria-label="Подписки '+money(subs)+'">−'+compact(subs)+'</span>':'')+
        (other
          ? '<span class="minus">−' + compact(other) + '</span>'
          : '') +
        (d.lock ? '<span class="loan">'+(d.saving?'Резерв':'Вклад')+' −' + compact(d.lock) + '</span>' : '') +
        (d.events?.some(e=>e.kind==='monthly'||e.kind==='compound')?'<span class="loan">Проценты</span>':'')+
        (d.events?.some((e) => e.kind === 'due') ? '<span class="loan">Срок вклада</span>' : '') +
        '<span class="end">' +
        (d.balance === null ? '' : compact(d.balance)) +
        '</span></button>';
    }
    grid += '<div class="empty"></div>'.repeat((7 - ((blanks + first - 1 + days.length) % 7)) % 7);
    $('body').innerHTML = '<div class="grid">' + grid + '</div>';
  }
  const summary = (name, value) =>
    '<div class="row"><small>' + name + '</small><strong>' + money(value) + '</strong></div>';
  $('detail').innerHTML =
    '<button class="backMonth" data-action="backMonth">↑ К месяцу</button><div class="row"><h2>' +
    dateText(selected, true) +
    '</h2><span class="tag">' +
    parse(selected).toLocaleDateString('ru-RU', { weekday: 'long' }) +
    '</span></div><div class="summary">' +
    (day.balance === null
      ? '<small>' + (selected < start ? 'До начального остатка' : 'За пределами прогноза') + '</small>'
      : summary('Остаток к вечеру', day.balance)) +
    (day.adjustment ? summary('Изменение по счетам', day.adjustment) : '') +
    (day.cardSpent ? summary('Из покупок оплачено кредиткой',day.cardSpent) : '') +
    (day.grace ? summary('Дополнительно для льготы',day.grace) : '') +
    (day.low !== undefined && day.low < day.balance ? summary('До поступлений', day.low) : '') +
    (day.historyIncome ? summary('Доход в истории', day.historyIncome) : '') +
    (day.historyAmount ? summary('Только в статистике', day.historyAmount) : '') +
    (selected >= now && selected <= f.end
      ? dayBudget(f,day)
      : '') +
    '</div>' +
    (calendarEntries(day) ||
      '<p class="emptytext">На этот день записей нет</p>') +
    (selected < start
      ? (selected >= historyStart() ? '<button class="wide ghost" data-action="add">＋ Записать в историю</button>' : '')
      : '<button class="wide ghost" data-action="add">＋ Добавить на ' +
        dateText(selected) +
        '</button><br><br>') +
    '<div class="row"><h2>Ближайшие взносы</h2><button class="subtle" data-action="debts">Все ›</button></div>' +
    (f.pending
      .slice(0, 4)
      .map((n) => entry(n.index, n.remaining))
      .join('') || '<p class="muted">Нет взносов в прогнозе</p>');
  $('foot').textContent =
    'Суммы дней округлены до рубля. Плановые доходы доступны для расходов на следующий день. Вернувшийся вклад подтвердите во «Вкладах».';
}
function openForm(title, html, submit, button = 'Сохранить') {
  $('toast').hidden = true;
  modal.classList.remove('loanDialog');
  modal.scrollTop = 0;
  $('heading').textContent = title;
  form.innerHTML =
    html + (submit ? '<button type="submit" class="primary wide">' + button + '</button>' : '');
  form.onsubmit = (e) => {
    e.preventDefault();
    if (submit && submit(Object.fromEntries(new FormData(form))) !== false) {
      modal.close();
      save();
    }
  };
  form.oninput = null;
  form.onchange = null;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
function revisePayment(model,r,item,interest) {
  if(interest!==undefined||(!item&&model.interestOverrides?.[r.id]!=null)){
    model.interestOverrides={...model.interestOverrides};
    if(interest&&item?.type==='loan')model.interestOverrides[r.id]=cents(interest);
    else delete model.interestOverrides[r.id];
  }
  const match=model.cardMatches?.[r.id];
  if(!match)return;
  const index=model.records.findIndex(x=>x.id===match.due);
  const due=model.records[index];
  // Only the unpaid remainder can be assigned in addition to this payment's old share.
  const available=match.part+Math.max(0,(due?.plan||0)-(due?.fact||0));
  const same=item?.type==='loan'&&item.name===r.name&&item.owner===r.owner;
  const part=same?Math.min(available,item.fact||0):0;
  model.cardMatches={...model.cardMatches};
  if(due)model.records[index]={...due,plan:due.plan+match.part-part};
  if(part&&(due||match.due?.startsWith('minimum:')))model.cardMatches[r.id]={...match,part};
  else delete model.cardMatches[r.id];
}
function edit(id, kind = 'expense', template=null, planOnly=false) {
  const existing = state.records[id];
  if(existing?.type==='loan' && linked(existing) && !existing.fact){
    const c=linked(existing);
    payCard(state.accounts.findIndex(a=>a.id===c.accountId),openForm);
    return;
  }
  if (existing?.bank) {
    editImported(id, openForm);
    return;
  }
  if(existing && state.transfers.some(t=>t.manualId===existing.id || t.loanId===existing.id)){
    openForm('Платёж подтверждён выпиской','<p>Для изменения сначала отмените соответствующий импорт.</p><button type="button" class="wide" data-action="historyLog">История изменений</button>');return;
  }
  const scope=budget(state);
  const ownAccounts=state.accounts.filter(a=>scope.owned(a)&&!byAccount(a.id));
  const recent=existing?null:recentExpenses(member||undefined);
  const earliest=historyStart();
  const preferred=existing?existing.accountId:member?(ownAccounts.find(a=>a.owner===member)?.id||''):kind==='expense'?defaultWallet(recent):state.preferredAccount&&scope.account(state.preferredAccount)&&!(kind==='income'&&byAccount(state.preferredAccount))?state.preferredAccount:
    ownAccounts.length===1?ownAccounts[0].id:'';
  const fixedOwner=state.familyEnabled && kind==='expense' && state.purchaseOwner && state.purchaseOwner!=='account'?state.purchaseOwner:null;
  const r = existing || (template?{
    date:today(),type:kind,name:template.name,plan:null,fact:template.fx?.amount??template.fact,
    accountId:template.accountId||'',owner:template.owner||'me',category:template.category||''
  }:{
    date: planOnly || screen !== 'home' || brief || selected < earliest ? today() : selected,
    type: kind,
    name: kind === 'income' ? 'Пополнение' : '',
    plan: null,
    fact: null,
    accountId: preferred,
    owner: member||fixedOwner||(screen === 'stats' ? analytics.owner : state.accounts.find(a=>a.id===preferred)?.owner || 'me'),
  });
  // Saving and previewing use the same dates, exceptions and replacement row.
  const recordId=existing&&!generated(existing)?existing.id:crypto.randomUUID();
  function entryPlan(v){
    const item = {
      history: v.day < start,
      id: recordId,
      owner: v.owner,
      accountId: v.walletAccount || null,
      ownerOverride: !!v.walletAccount && state.accounts.find(a=>a.id===v.walletAccount)?.owner !== v.owner,
      comment: v.comment.trim(),
      category: v.category.trim(),
      date: v.day,
      type: v.kind,
      name: v.title.trim()||v.category.trim()||types[v.kind],
      plan: cents(v.plan),
      fact: v.fact === '' ? null : cents(v.fact),
    };
    const code=state.accounts.find(a=>a.id===item.accountId)?.currency;
    if(code){
      if(item.type==='loan'||item.plan||v.repeat)return {error:'Для валютного счёта укажите фактическую покупку или пополнение. Планы и кредиты ведутся в рублях.'};
      try{convertEntry(item,code,existing?.accountId===item.accountId&&existing.fx?existing.fx.rate:state.fxRates[code].rate);}
      catch(err){return {error:err.message};}
    }
    if(!code&&existing?.fx)item.fx=null;
    if(existing?.seriesId)item.seriesId=existing.seriesId;
    let records=state.records.slice(),repeats=0;
    if(v.repeat&&item.type!=='loan'){
      if(!item.plan||v.repeat<=item.date.slice(0,7))
        return {error:'Укажите сумму плана и месяц позже первого платежа.'};
      const used=new Set();
      for(const row of records){
        if(row!==existing&&row.type===item.type&&row.name===item.name&&ownerOf(row)===item.owner)used.add(row.date);
      }
      if(used.has(item.date))return {error:'На эту дату уже есть такая операция. Откройте её в календаре.'};
      if(item.type!=='income')item.seriesId=item.id;
      const now=today();
      for(let i=1;i<=650;i++){
        const date=monthlyDate(item.date,i);
        if(date.slice(0,7)>v.repeat)break;
        if(date<=now||used.has(date))continue;
        records.push({...item,id:crypto.randomUUID(),date,fact:null});
        repeats++;
      }
    }
    records[existing?id:records.length]=item;
    if(v.stopSeries&&existing?.seriesId)records=records.filter(r=>
      r.seriesId!==existing.seriesId||r.fact!=null||r.date<=item.date||r.date<today());
    return {item,records,repeats};
  }
  openForm(
    existing ? 'Изменить операцию' : kind === 'income' ? 'Пополнение' : 'Новая операция',
    (existing?'<div class="pair">':'<div id="amountMode"><nav class="tabs"><button type="button" id="actualMode">'+(kind==='income'?'Получено':'Потрачено')+'</button><button type="button" id="plannedMode">Запланировано</button></nav>')+
      field('Сумма, ₽', cashField('fact', r.fx?.amount??r.fact, false)) +
      field(existing?'План, если нужно, ₽':'Сумма плана, ₽', cashField('plan', r.plan, false)) + '</div>'+
    (existing?.type==='loan' && linked(existing) ? field('Из платежа в проценты, ₽',cashField('exactInterest',state.interestOverrides?.[existing.id],false)) : existing?.type==='loan' ?
      '<div class="summary" id="loanSplit"></div><details><summary>Уточнить проценты по выписке</summary>'+
      field('Из платежа в проценты, ₽',cashField('exactInterest',state.interestOverrides?.[existing.id],false))+'</details>':'')+
    '<div class="pair">'+field('Дата', dateField('day', r.date, earliest<start ? earliest : start)) +
      field('Вид', select('kind', types, r.type)) + '</div>'+ 
      (state.accounts.some(scope.owned) ? field(kind==='income'||r.type==='income'?'Куда зачислено':'Откуда оплачено',select('walletAccount',accountOptions(),r.accountId || (r.type==='loan'&&!r.fact?paymentSource(r.owner):''))) : '') +
      whoField(r) +
      field(
        'Название',
        '<input '+(existing?'required ':'')+'maxlength="100" name="title" list="labels" value="' +
          escapeText(r.name) +
          '" placeholder="Например, продукты"><datalist id="labels">' +
          [...new Set(state.records.filter((r) =>scope.owned(r)&&r.type === 'loan').map((r) => r.name))]
            .map((n) => '<option>' + escapeText(n) + '</option>')
            .join('') +
          '</datalist>',
      ) +
      field(
        'Категория',
        '<input name="category" list="categoryNames" maxlength="90" placeholder="Выберите или введите свою" value="' +
          escapeText(r.category || '') +
          '"><datalist id="categoryNames">' +
          [
            ...new Set([
              'Зарплата',
              'Премии',
              'Подарки',
              'Кредиты',
              'Рассрочка',
              'Жильё',
              'Продукты','Подписки',
              ...Object.keys(mapping),
              ...state.records.filter(scope.record).map(categoryOf),
            ]),
          ]
            .map((n) => '<option>' + escapeText(n) + '</option>')
            .join('') +
          '</datalist>',
      ) +
      (!existing&&kind==='expense'?'<button type="button" class="subPreset" id="subPreset">＋ Ежемесячная подписка</button>':'')+
      (!existing?'<div id="quickCats"></div>':'')+
      rememberBox +
      '<details '+(r.comment?'open':'')+'><summary>Комментарий</summary><textarea aria-label="Комментарий" name="comment" maxlength="800" rows="2">'+escapeText(r.comment||'')+'</textarea></details>' +
      (existing&&r.type==='loan'&&r.plan&&!r.fact&&r.date>today()
        ? '<button type="button" class="wide" id="payToday">Внести сегодня · '+money(r.plan)+'</button>':'')+
      (existing && r.plan && r.date <= today() && (r.fact ?? 0) < r.plan
        ? '<button type="button" class="wide" id="samePlan">Подставить сумму плана</button>'
        : '') +
      '<div class="summary" id="impactPreview" role="status" hidden></div>' +
      (existing?.seriesId?'<label class="remember"><input type="checkbox" name="stopSeries">Отменить следующие списания после этой даты</label>':'')+
      (r.type === 'income'||!existing
        ? field(
            'Повторять ежемесячно до (по желанию)',
            '<input type="month" name="repeat" max="' + end.slice(0, 7) + '">',
          ) +
          '<p>План повторится каждый месяц включительно. В короткие месяцы используем последний день. Совпадения пропускаем.</p>'
        : '') +
      '<p id="entryHint"></p>' +
      (existing
        ? '<button type="button" class="danger wide" data-action="remove" data-id="' +
          id +
          '">Удалить запись</button>'
        : ''),
    (v) => {
      if(!existing&&!v.title.trim()&&v.kind!=='loan')v.title=v.category.trim()||types[v.kind];
      if(!existing&&!v.fact&&!v.plan){
        const el=fields.fact.parentElement.hidden?fields.plan:fields.fact;
        return showError(el,'Введите сумму');
      }
      if ((!v.fact && !v.plan) || !v.title.trim()) {
        return showError(!v.title.trim()?fields.title:fields.fact,'Укажите название и хотя бы одну сумму.');
      }
      if (v.fact && v.day > today()) {
        return showError(fields.day,'Для будущей даты укажите только план.');
      }
      if (v.day < start && (v.fact === '' || v.kind === 'loan' || v.repeat)) {
        return showError(fields.day,'До исходного остатка можно записать только фактическую покупку или доход.');
      }
      const card=byAccount(v.walletAccount);
      if(card && v.kind==='loan') { alert('Для платежа выберите счёт с собственными деньгами.'); return false; }
      if(card && v.kind==='income') { alert('Для возврата на кредитку откройте «Счета» → «Внести платёж».'); return false; }
      const {item,records,error,repeats}=entryPlan(v);
      if(error){alert(error);return false;}
      if(item.type==='loan'&&linked(item)&&!existing){
        alert('Откройте кредитную карту в разделе «Счета» и выберите «Внести платёж».');return false;
      }
      if(repeats&&!confirm('Добавить будущих операций по '+money(item.plan)+' — '+repeats+'?'))return false;
      if (v.exactInterest && cents(v.exactInterest)>(item.fact||0)){
        alert('Проценты не могут превышать фактический платёж.');return false;
      }
      if (v.remember && ['expense','extra'].includes(item.type)) learn(state, item.name, item.category);
      state.records=records;
      if(existing){
        revisePayment(state,existing,item,v.exactInterest);
        skipSalary(state,existing);
      }
      if (screen === 'stats') analytics.showItem(item);
      selected = item.date;
    },
  );
  const preview = () => {
    const v = Object.fromEntries(new FormData(form));
    const box = $('impactPreview');
    const code=state.accounts.find(a=>a.id===v.walletAccount)?.currency;
    form.elements.fact.parentNode.firstChild.textContent='Сумма, '+(code||'₽');
    if($('loanSplit')){
      const g=groups().find(x=>x.rows.includes(existing));
      const amount=cents(v.fact || v.plan);
      const model={...state,interestOverrides:{...state.interestOverrides}};
      if(v.exactInterest)model.interestOverrides[r.id]=cents(v.exactInterest);
      else delete model.interestOverrides[r.id];
      const part=g && loanLedger(g,g.rows.map(x=>x===existing?{...x,fact:amount,date:v.day}:x),model).splits.get(r.id);
      $('loanSplit').textContent=part? (part.estimated?'Оценка · ':'По выписке · ')+'в долг '+money(part.principal)+' · проценты '+money(part.interest):
        'Разбивка доступна по проведённым платежам после последней сверки.';
    }
    $('entryHint').textContent = {
      income:
        'Фактическое пополнение доступно сразу. Если этот доход уже запланирован, укажите факт в его записи.',
      expense: existing?'Факт заменяет план и учитывается в дневном лимите.':'',
      extra: 'Вся сумма вычитается дополнительно к дневному лимиту.',
      loan: 'Укажите общую внесённую сумму. Недостающая часть взноса останется в плане.',
    }[v.kind];
    if (validDate(v.day) && v.day < start) {
      $('entryHint').textContent = 'Только история. Операция уже входит в исходный остаток и не изменит текущий баланс.';
    }
    box.hidden =
      !validDate(v.day) ||
      v.day < start ||
      v.day > end ||
      (!v.plan && !v.fact) ||
      !form.elements.fact.validity.valid ||
      !form.elements.plan.validity.valid;
    if (box.hidden) return;
    if (v.day > today() && v.fact) {
      box.textContent = 'Для будущей даты укажите только план.';
      return;
    }
    const card=byAccount(v.walletAccount);
    if(card && v.kind==='income'){box.textContent='Для возврата долга используйте «Счета» → «Внести платёж».';return;}
    if(card && v.kind==='loan'){box.textContent='Для платежа выберите счёт с собственными деньгами.';return;}
    const {item,records,error,repeats}=entryPlan(v);
    if(error){box.textContent=error;return;}
    const draft={...state,records};
    if(existing)revisePayment(draft,existing,item,v.exactInterest);
    if(existing&&generated(existing)){
      const key=existing.owner==='partner'?'partnerSalary':'salary';
      if(state[key])draft[key]={...state[key],skip:[...state[key].skip]};
      skipSalary(draft,existing);
    }
    const until=through();
    const {cards,records:rowsForPreview}=planLedger(draft,until);
    const f = run(member?{viewer:member}:null, today(), state.deposits,rowsForPreview,until,cards);
    if (v.day > f.end) {
      box.textContent = 'Дата за пределами прогноза. Увеличьте его срок в настройках.';
      return;
    }
    const nextCard=card && f.pending.find(x=>linked(rowsForPreview[x.index])===card);
    box.innerHTML =
      (code&&item?.fact?'<p>В бюджете · '+money(item.fact)+'</p>':'')+
      (repeats?'<p>Повторов после первой даты · '+repeats+'. Лимит рассчитан до '+dateText(until,true)+'.</p>':'')+
      '<div class="row"><small>Свои деньги</small><b>'+money(forecast.actual)+' → '+money(f.actual)+'</b></div>'+
      (card && v.fact?'<p>Покупка увеличит долг. Со своих счетов сейчас спишется 0 ₽.</p>'+
        '<div class="row"><small>Доступно на карте</small><b>'+money(cards.get(card.accountId).available)+'</b></div>'+
        (nextCard?'<div class="row"><small>Ближайший минимум · '+dateText(nextCard.date)+'</small><b>'+money(nextCard.remaining)+'</b></div>':'<p>Минимальный платёж не задан. Уточните сумму в выписке.</p>'):'')+
      '<div class="row"><small>Лимит в день</small><b>' +
      money(forecast.limit) +
      ' → ' +
      money(f.limit) +
      '</b></div><div class="row"><small>Ещё сегодня</small><b>' +
      money(f.remaining) +
      '</b></div>' +
      (f.firstShort
        ? '<p class="warn">До резерва не хватит ' +
          money(f.reserve - f.min) +
          ' к ' +
          dateText(f.lowDate, true) +
          '</p>'
        : '');
  };
  const fields = form.elements;
  function showError(field,message){
    const details=field.closest('details');
    if(details)details.open=true;
    const hint=$('entryError')||document.createElement('span');
    hint.id='entryError';
    hint.setAttribute('role','alert');
    hint.textContent=message;
    field.after(hint);
    field.focus();
    field.addEventListener('input',()=>hint.remove(),{once:true});
    return false;
  }
  let customCategory = !!existing||!!template?.category;
  const syncRule = () => {
    const incoming=fields.kind.value==='income';
    if($('actualMode'))$('actualMode').textContent=incoming?'Получено':fields.kind.value==='loan'?'Внесено':'Потрачено';
    if(fields.walletAccount)fields.walletAccount.parentElement.firstChild.textContent=incoming?'Куда зачислено':'Откуда оплачено';
    const purchase = ['expense','extra'].includes(fields.kind.value);
    fields.remember.disabled = fields.remember.parentElement.hidden = !purchase;
    if (!customCategory) fields.category.value = purchase ? categoryRule(state, fields.title.value) : '';
  };
  const quick=$('quickCats');
  if(quick){
    const details=document.createElement('details');
    details.id='entryDetails';
    details.innerHTML='<summary>Детали · '+(r.date===today()?'Сегодня':dateText(r.date,true))+'</summary>';
    const category=fields.category.closest('label');
    category.before(details);
    details.append(fields.day.closest('.pair'),category,fields.remember.closest('label'));
    if(!state.familyEnabled)details.append(fields.owner.closest('label'));
    const comment=fields.comment.closest('details');
    const label=document.createElement('label');
    label.append('Комментарий',fields.comment);
    comment.remove();
    details.append(label);
    if(fields.repeat)details.append(fields.repeat.closest('label'),fields.repeat.closest('label').nextElementSibling);
    details.open=planOnly||r.date!==today();
    fields.day.addEventListener('input',()=>{details.querySelector('summary').textContent='Детали · '+(fields.day.value||'Дата')});
    fields.fact.placeholder='350 или 350 кофе';
    const submit=form.querySelector('[type=submit]');
    submit.textContent='Сохранить';
    details.addEventListener('invalid',()=>{details.open=true},true);
  }
  function suggest(){
    if(!quick)return;
    const type=fields.kind.value;
    const names=type==='income'?['Зарплата','Аванс','Премия','Подарок']:type==='loan'?[]:recent.names.slice(0,4);
    quick.innerHTML=names.map(n=>'<button type="button" aria-pressed="'+(fields.category.value===n)+'">'+escapeText(n)+'</button>').join('');
    quick.onclick=ev=>{
      if(ev.target.tagName!=='BUTTON')return;
      const name=ev.target.textContent;
      if(type==='income' && (fields.title.value==='Пополнение'||names.includes(fields.title.value)))fields.title.value=name;
      fields.category.value=name;
      customCategory=true;suggest();preview();
    };
  }
  syncRule();suggest();
  if(!existing){
    const planned=on=>{
      const from=on?fields.fact:fields.plan,to=on?fields.plan:fields.fact;
      if(!from.validity.valid){from.reportValidity();return;}
      if(from.value)to.value=from.value;
      from.value='';
      from.parentElement.hidden=true;
      to.parentElement.hidden=false;
      for(const b of [$('actualMode'),$('plannedMode')]){
        const active=(b.id==='plannedMode')===on;
        b.classList.toggle('on',active);
        b.setAttribute('aria-pressed',String(active));
      }
      if(fields.repeat){
        on=on&&fields.kind.value!=='loan';
        fields.repeat.disabled=!on;
        fields.repeat.parentElement.hidden=!on;
        fields.repeat.parentElement.nextElementSibling.hidden=!on;
      }
    };
    $('plannedMode').onclick=()=>{planned(true);fields.plan.focus();preview()};
    $('actualMode').onclick=()=>{planned(false);fields.fact.focus();preview()};
    fields.day.onchange=()=>{if(fields.day.value>today()){planned(true);preview()}};
    fields.kind.onchange=()=>{planned(fields.fact.parentElement.hidden);preview();};
    if($('subPreset'))$('subPreset').onclick=()=>{
      fields.kind.value='extra';
      fields.category.value='Подписки';
      customCategory=true;
      planned(true);
      $('entryDetails').open=true;
      fields.repeat.value=monthlyDate(validDate(fields.day.value)?fields.day.value:today(),11).slice(0,7);
      syncRule();suggest();preview();
      fields.plan.focus();
    };
    planned(planOnly||r.date>today());
    (fields.walletAccount?.closest('label')||$('amountMode')).after(quick);
    if(kind==='expense'){
      fields.fact.maxLength=110;
      fields.fact.placeholder='350 или 350 кофе';
      fields.fact.addEventListener('input',()=>{
        const match=fields.fact.value.match(/^([\d\s]+(?:[.,]\d{1,2})?)\s+([^\d\s].*)$/);
        if(match&&!fields.title.value&&cents(match[1])<=1e11){
          fields.fact.value=match[1].replace(',','.');
          fields.title.value=match[2].trim().slice(0,80);
          fields.title.focus();
          fields.title.setSelectionRange(fields.title.value.length,fields.title.value.length);
        }
      });
    }
    fields.title.placeholder='Например, кофе';
    (planOnly||r.date>today()?fields.plan:fields.fact).focus({preventScroll:true});
  }
  form.oninput = event => {
    if (event.target === fields.walletAccount && fields.walletAccount.value && fields.kind.value!=='loan' && (!fixedOwner||fields.kind.value==='income'))
      fields.owner.value = state.accounts.find(a=>a.id===fields.walletAccount.value).owner;
    if(event.target===fields.owner&&fields.walletAccount&&fields.kind.value==='income'){
      const current=state.accounts.find(a=>a.id===fields.walletAccount.value);
      if(!current||current.owner!==fields.owner.value){
        const eligible=ownAccounts.filter(a=>a.owner===fields.owner.value);
        fields.walletAccount.value=eligible.length===1?eligible[0].id:'';
      }
    }
    if(event.target===fields.comment||event.target===fields.remember)return;
    if (event.target === fields.category) customCategory = true;
    syncRule();
    if([fields.kind,fields.category,fields.title].includes(event.target))suggest();
    preview();
  };
  if ($('payToday')) $('payToday').onclick=()=>{
    fields.day.value=today();
    fields.fact.value=fields.plan.value;
    fields.fact.dispatchEvent(new Event('input',{bubbles:true}));
    fields.fact.focus();
  };
  if ($('samePlan'))
    $('samePlan').onclick = () => {
      form.elements.fact.value = form.elements.plan.value;
      fields.fact.dispatchEvent(new Event('input',{bubbles:true}));
    };
  preview();
}
function openAccount(index) {
  editAccount(index, openForm, async showBalance => {
    modal.close();
    await save();
    if (!$('storage').textContent) {
      if (showBalance) walletDialog(forecast,openForm);
      else accountsView(openForm);
    }
  });
}
function pickMonth(current, choose, from=firstMonth(), to=end) {
  const lower=from.slice(0,7), upper=to.slice(0,7);
  const min=Number(lower.slice(0,4)), max=Number(upper.slice(0,4));
  openForm('Перейти к месяцу',
    '<div id="monthChooser"><div class="yearPick"><button type="button" id="yearMinus" aria-label="Предыдущий год">‹</button>'+
    '<input aria-label="Год" type="number" id="jumpYear" min="'+min+'" max="'+max+'" value="'+(current||today()).slice(0,4)+'">'+
    '<button type="button" id="yearPlus" aria-label="Следующий год">›</button></div>'+
    '<div id="monthPick"></div><button type="button" class="wide" data-action="jump" data-id="'+today()+'">Текущий месяц</button>'+
    (screen==='stats'?'<button type="button" class="wide" data-action="jump" data-id="">Все месяцы</button>':'')+'</div>');
  $('monthChooser').onclick=e=>{
    const button=e.target.closest('[data-action="jump"]');
    if(!button)return;
    e.stopPropagation();
    modal.close();
    choose(button.dataset.id);
  };
  const input=$('jumpYear');
  const paint=()=>{
    const y=Number(input.value);
    $('yearMinus').disabled=y<=min;
    $('yearPlus').disabled=y>=max;
    $('monthPick').innerHTML=Array.from({length:12},(_,i)=>{
      const m=y+'-'+pad(i+1);
      return '<button type="button" data-action="jump" data-id="'+m+'-01" '+
        (!Number.isInteger(y)||y<min||y>max||m<lower||m>upper?'disabled':'')+
        (m===current.slice(0,7)?' class="primary" aria-current="true"':'')+'>'+new Date(2000,i,1).toLocaleString('ru-RU',{month:'long'})+'</button>';
    }).join('');
  };
  $('yearMinus').onclick=()=>{input.stepDown();paint()};
  $('yearPlus').onclick=()=>{input.stepUp();paint()};
  input.oninput=paint;
  input.onfocus=()=>input.select();
  paint();
}
function settings(until = through()) {
  preferences(openForm,forecast.typical,until);
}
document.querySelector('.skipMain').onclick=e=>{
  e.preventDefault();$('content').focus();$('content').scrollIntoView();
};
document.addEventListener('click', async (e) => {
  const button = e.target.closest('[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  switch (action) {
    case 'unCap': state.capDaily=false;state.pauseUntilPay=null;modal.close();await save();return;
    case 'privacy': toggleMask(); render();return;
    case 'moveMoney': if(state.familyEnabled)moveMoney(openForm);return;
    case 'members': if(state.familyEnabled)participants(openForm);return;
    case 'personSummary': if(state.familyEnabled)personSummary(openForm,member);return;
    case 'openMember':
      member=form.elements.viewer.value;modal.close();screen='home';brief=true;render();return;
    case 'memberInfo':{
      const f=forecast;
      openForm('Лимит · '+people()[member],'<div class="summary"><p>Свои деньги · '+money(f.actual)+'</p><p>Резерв · '+money(f.reserve)+'</p><p>На цели · '+money(f.goalMoney)+'</p><p>Ближайший взнос · '+(f.pending.length?money(nearestBills(f).dueSum):'нет')+'</p><p>Лимит дня · '+money(f.limit)+'</p><p>Покупки и планы сегодня · '+money(f.days[today()].expense)+'</p></div><button type="button" class="wide" data-action="memberSettings">Настроить бюджет</button>');
      return;
    }
    case 'memberSettings':if(member)memberSettings(member,openForm);return;
    case 'profileWindow':
      try{
        const mode=form.elements.profileMode.value;
        const result=await request('profile',{slot:Number(form.elements.slot.value),secure:mode!=='open',clone:mode==='clone'});
        if(result.opened!==false)modal.close();
      }
      catch(err){alert(err.message);}return;
    case 'lockProfile':
      try{await request('lockProfile');}
      catch(err){alert(err.message);}return;
    case 'demo':
      modal.close();member=''; beginDemo(); screen='home';brief=true;selected=today();render();return;
    case 'exitDemo': location.reload();return;
    case 'health': healthDetails(forecast.health,forecast,openForm);return;
    case 'reviewPlans':reviewPlans(state,forecast.health,openForm);return;
    case 'planExpense':edit(-1,'expense',null,true);return;
    case 'noBills':
      state.noBills={...state.noBills,[forecast.health.key]:today().slice(0,7)};
      modal.close();await save();return;
    case 'switchBudget':{
      const family=id==='family';
      member='';
      if(family===!!state.familyEnabled){render();return;}
      switchBudget(state,family);
      await save({kind:'scope'});
      return;
    }
    case 'newHolding':
    case 'convertHolding':
    case 'editHolding':editHolding(action,id,openForm);return;
    case 'editRate':editRate(id,openForm);return;
    case 'capital': netDialog(forecast,openForm); return;
    case 'compare': compareDialog(forecast,openForm); return;
    case 'rules': rulesDialog(openForm); return;
    case 'split': splitDialog(openForm); return;
    case 'contribute': {
      const [index,suggestion]=id.split(':').map(Number);
      contribute(index,forecast,openForm,suggestion);
      return;
    }
    case 'extendChart': settings(id); return;
    case 'showBudgets':
    case 'goals':
    case 'signals':
      modal.close();
      screen = 'plans';
      window.scrollTo(0,0);
      planAction('planTab', action==='showBudgets'?'budget':action, {render, all:true});
      return;
    case 'incomePlan': incomeDialog(forecast,openForm);return;
    case 'delayPay':delayDialog(forecast,openForm);return;
    case 'cycle': cycleDialog(forecast,openForm);return;
    case 'plans':
      modal.close();
      screen = 'plans';
      window.scrollTo(0, 0);
      break;
    case 'editBudget':
    case 'editGoal':
    case 'planTab':
    case 'addSeries':
    case 'signal':
    case 'ignore':
    case 'unhide':
      planAction(action, id, { openForm, render, save, entry });
      return;
    case 'cardSettings':
    case 'debtAmount': {
      const g = groups()[Number(id)], c=linked(g);
      if(!c) { reconcile(g,openForm); return; }
      openAccount(state.accounts.findIndex(a=>a.id===c.accountId));
      return;
    }
    case 'assistant':
      repayment(openForm,forecast);
      return;
    case 'notify':
      reminderDialog(openForm,forecast);
      return;
    case 'undoLast':await undoLast(save);return;
    case 'feed':activityDialog(openForm,id,save);return;
    case 'setup':screen='home';brief=true;modal.close();await setupAction(id,forecast,render,save);return;
    case 'repeatExpense':edit(-1,'expense',state.records[Number(id)]);return;
    case 'checkPurchase':purchaseDialog(forecast,openForm,item=>edit(-1,'expense',item));return;
    case 'balance': walletDialog(forecast,openForm); return;
    case 'newCard':
      openAccount(-1);
      form.elements.accountType.value='credit';
      form.elements.accountType.dispatchEvent(new Event('input',{bubbles:true}));
      return;
    case 'addAccount': openAccount(-1); return;
    case 'editAccount': openAccount(Number(id)); return;
    case 'payCard': payCard(Number(id),openForm); return;
    case 'assignOwners': if(state.familyEnabled)manageAccounts(openForm); return;
    case 'alertSettings': preferences(openForm,forecast.typical,through(),'alerts'); return;
    case 'calendarExport': exportCalendar(); return;
    case 'payments':
      modal.close();
      screen='debts';
      render();
      $('payments').focus({preventScroll:true});
      $('payments').scrollIntoView({block:'start'});
      return;
    case 'earliest':
      modal.close();
      selected=statementStart() || today();
      screen='home';
      mode='calendar';
      brief=false;
      render();
      $('detail').scrollIntoView({block:'start'});
      return;
    case 'balanceInfo':
      balanceDetails(forecast, openForm);
      return;
    case 'budget':
      dailyDetails(forecast, openForm);
      return;
    case 'unbindInterest':
      if(state.deposits[id]?.receipts?.[button.dataset.date]&&confirm('Отвязать выплату от вклада? Деньги останутся в доходах. Ошибочную операцию можно удалить в истории.')){
        delete state.deposits[id].receipts[button.dataset.date];
        await save();
      }
      return;
    case 'depositInterest':
      confirmInterest(id,button.dataset.date,openForm);
      return;
    case 'fund':
      confirmFunding(id, save);
      return;
    case 'saving':
      depositEditor(id, openForm, save);
      return;
    case 'redeem':
      redeem(id, openForm);
      return;
    case 'home':
    case 'property':
    case 'savings':
    case 'stats':
    case 'debts':
      modal.close();
      if (action === 'home'){brief=false;mode=defaultMode();}
      screen = action;
      window.scrollTo(0, 0);
      break;
    case 'theme':
      state.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      save();
      return;
    case 'extend':
      settings(selected);
      return;
    case 'backMonth':
      $('monthPanel').scrollIntoView();
      return;
    case 'contract':
      loanEditor(id, openForm);
      return;
    case 'slice':
      analytics.focusCategory(button.dataset.kind, Number(id));
      return;
    case 'exchange': exchange(openForm);return;
    case 'accounts':
      accountsView(openForm);
      return;
    case 'historyLog': historyDialog(openForm); return;
    case 'undoImport': await revertImport(Number(id),save); return;
    case 'import':
      importDialog(openForm, (event) => {
        analytics.showItem();
        screen = 'stats';
        save(event);
      });
      return;
    case 'exportIncome': exportIncome(openForm,id,button.dataset.owner);return;
    case 'family':
      profile(openForm);
      return;
    case 'quickEntry':
      openForm('Добавить операцию','<div class="quickChoices"><button class="primary" data-action="add" type="button">Расход</button><button type="button" data-action="deposit">Пополнение</button></div>');
      return;
    case 'deposit':
      edit(-1, 'income');
      return;
    case 'now':
      screen = 'home';
      mode = 'calendar';
      selected = today();
      brief = true;
      window.scrollTo(0,0);
      break;
    case 'goToday':selected=today();break;
    case 'list':
    case 'calendar':
      mode = action;sessionStorage.setItem('calendarView',mode);
      break;
    case 'prev':
    case 'next': {
      const d = parse(selected);
      selected = calendarClamp(
        iso(new Date(d.getFullYear(), d.getMonth() + (action === 'next' ? 1 : -1), 1)),
      );
      break;
    }
    case 'day':
      modal.close();
      brief = false;
      screen = 'home';
      selected = id;
      if(button.classList.contains('bill')){mode='list';requestAnimationFrame(()=>$('monthPanel').scrollIntoView());}
      if (button.classList.contains('day'))
        requestAnimationFrame(() => {
          const target = matchMedia('(max-width: 1030px)').matches
            ? $('detail').querySelector('.backMonth')
            : $('body').querySelector('.chosen');
          target?.focus({ preventScroll: true });
        });
      if (button.classList.contains('card')) {
        mode = 'calendar';
        requestAnimationFrame(() => $('monthPanel').scrollIntoView({ block: 'start' }));
      }
      if (matchMedia('(max-width: 1030px)').matches)
        requestAnimationFrame(() => $('detail').scrollIntoView({ block: 'start' }));
      break;
    case 'close':
      modal.close();
      return;
    case 'add':
      edit(-1);
      return;
    case 'edit':
      edit(Number(id));
      return;
    case 'remove':
      if (confirm('Удалить эту запись из календаря?')) {
        revisePayment(state,state.records[Number(id)]);
        skipSalary(state,state.records[Number(id)]);
        state.records.splice(Number(id), 1);
        modal.close();
        save();
      }
      return;
    case 'settings':
      settings();
      return;
    case 'pickMonth':
      pickMonth(selected,date=>{
        selected=calendarClamp(date);
        render();
        $('pickMonth').focus({preventScroll:true});
      });
      return;
    case 'backup':
      if(demo){alert('Копии доступны после выхода из демо.');return;}
      backup(openForm, (value) => {
        replaceState(value);
        selected = today();
        analytics.showItem();
        screen = 'home';
        save({kind:'restore'});
      });
      return;
  }
  render();
});
document.addEventListener('keydown',e=>{
  if(modal.open||!e.altKey||e.ctrlKey||e.metaKey||e.repeat||e.target.closest('input,textarea,select,[contenteditable]'))return;
  if(state.keys==='off')return;
  const id=['privacy','nowTab','addTab','depositTab','feedTab'].find(k=>$(k).getAttribute('aria-keyshortcuts')==='Alt+'+e.code.replace(/^(Key|Digit)/,''));
  if(id){e.preventDefault();$(id).click();}
});
let lastSeen = today();
function checkClock() {
  if (modal.open||document.body.inert) return;
  renewHorizon();
  const date = today();
  if (lastSeen === date) return;
  if (selected === lastSeen) selected = date;
  analytics.updateDate(lastSeen, date);
  lastSeen = date;
  refreshDay();
}
window.addEventListener('focus', checkClock);
document.addEventListener('visibilitychange', checkClock);
setInterval(checkClock, 15000);
await refreshDay();
document.body.classList.add('ready');
