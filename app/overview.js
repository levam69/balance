import {budget} from './budget.js';
import { byAccount } from './cards.js';
import { $, money, dateText, today, state } from './core.js';
import { remainingFor } from './finance.js';
const row = (text, value) =>
  '<div class="row"><small>' + text + '</small><strong>' + money(value) + '</strong></div>';
export function drawDaily(f) {
  const d = f.days[today()];
  const planned = d.expense - d.spent;
  const total = Math.max(d.expense, f.limit, 1);
  const spentPct = (d.spent / total) * 100;
  const planPct = (planned / total) * 100;
  const cap = f.manual && f.limit === state.limit && f.limit < f.ceiling;
  const issue = f.health.difference!==0 ? 'Сначала сверьте баланс' : f.firstShort
    ? 'Резерв под угрозой'
    : f.limit < d.expense
      ? (d.spent > f.limit ? 'Сверх лимита ' : 'По плану сверх лимита ') + money(d.expense - f.limit)
      : cap
        ? 'Ограничено настройкой'
        : f.carry?'Перенос +'+money(f.carry):'Автолимит';
  const available=f.health.difference!==0?'—':money(f.remaining);
  $('daily').innerHTML =
    '<button data-action="budget" id="dailySummary" aria-label="Как рассчитан дневной лимит. Ещё сегодня ' +
    available +
    '"><div><small>Ещё можно сегодня</small><strong>' +
    available +
    '</strong><span>' +
    issue +
    '</span></div>' +
    '<div class="meterBox"><div class="row"><b>Лимит сегодня</b><b>' +
    money(f.limit) +
    '</b></div><div class="dailyMeter"><i style="width:' +
    spentPct +
    '%"></i><i style="width:' +
    planPct +
    '%"></i></div><div class="row"><small>Потрачено ' +
    money(d.spent) +
    '</small><small>В плане ' +
    money(planned) +
    '</small></div></div>' +
    '<div class="why"><small>' +
    (f.firstShort ? 'Нехватка до резерва' : 'Резерв и цели') +
    '</small><b>' +
    money(f.firstShort ? f.reserve - f.min : f.reserve) +
    '</b><span>Как рассчитано ›</span></div></button>';
  const warnings = [];
  if (f.goalMoney)
    warnings.push('На цели отложено ' + money(f.goalMoney) + '. Дневной лимит уже учитывает эту сумму.');
  if (f.firstNegative)
    warnings.push(
      'Даже без новых трат денег не хватит с ' +
        dateText(f.firstNegative, true) +
        '. Максимальный дефицит ' +
        money(-f.min) +
        ' к ' +
        dateText(f.lowDate, true) +
        '.',
    );
  else if (f.firstShort)
    warnings.push(
      'Даже без новых трат резерв уменьшится с ' +
        dateText(f.firstShort, true) +
        '. До полного резерва не хватит ' +
        money(f.reserve - f.min) +
        '.',
    );
  if (f.late) warnings.push('Проверьте прошедшие взносы на ' + money(f.late) + '. В прогнозе они вычтены.');
  if (f.missed) warnings.push('Неподтверждённые доходы прошлых дней исключены — ' + money(f.missed) + '.');
  if (state.deposits.filter(budget(state).owned).some((s) => s.planned && s.open <= today()))
    warnings.push('Подтвердите открытие вклада. Перевод пока учтён только в плане.');
  if (state.deposits.filter(budget(state).owned).some((s) => !s.planned && !s.closed && s.due <= today()))
    warnings.push('Наступил срок возврата вклада. Проверьте зачисление в разделе «Вклады».');
  const lateIncome = state.records.filter(budget(state).record).some(
    (r) => r.type === 'income' && r.date === today() && r.fact === null && r.plan > 0,
  );
  if (lateIncome)
    warnings.push(
      'Сегодня ожидается пополнение. Отметьте факт получения, чтобы использовать деньги сегодня.',
    );
  $('warning').classList.toggle('goalOnly',!!f.goalMoney&&warnings.length===1);
  $('warning').textContent = warnings.join(' ').replaceAll('г..', 'г.');
}
export function dayBudget(f,d) {
  if(f.health.difference!==0)return '<small>Сначала сверьте баланс по счетам.</small>';
  const planned=d.expense-d.spent;
  const left=remainingFor(d);
  const reason=left?'':d.allowance>0
    ? d.expense>d.allowance?'Сверх лимита на '+money(d.expense-d.allowance):'Весь лимит использован или запланирован'
    : f.manual && state.limit===0 && (!state.pauseUntilPay || d.date===today())?'В настройках задан нулевой лимит'
    : d.income>d.confirmed?'Подтвердите поступление, чтобы учесть его в этот день. В прогнозе оно доступно со следующего дня.'
    : 'В прогнозе нет свободных денег сверх платежей и резерва';
  return (d.date===today()&&f.carry?row('Базовый лимит',f.baseLimit)+row('Перенос с начала недели',f.carry):'')+
    (d.expense||d.date===today()&&f.carry?row('Лимит на день',d.allowance):'')+
    (d.spent?row('Покупки',-d.spent):'')+
    (planned?row('Запланировано',-planned):'')+
    row('Можно потратить',left)+
    (reason?'<small>'+reason+'</small>':'');
}
function proofPanel(f){
  const p=f.proof;
  if(!p)return '';
  return '<details><summary>Как получился лимит</summary>'+
    '<p>Прогноз до '+dateText(f.end,true)+' · ограничивающая дата '+dateText(p.date,true)+'</p>'+ 
    '<div class="summary">'+row('На начало сегодняшнего дня',p.opening)+
    (p.incoming?row('Поступления до расчётной даты',p.incoming):'')+
    (p.fixed?row('Платежи, накопления и траты вне лимита',-p.fixed):'')+
    (p.purchases?row('Покупки в дни сверх лимита',-p.purchases):'')+
    (f.reserve?row('Резерв и отложенные деньги',-f.reserve):'')+
    row('Остаётся на обычные дни',p.flex+p.slack)+'</div>'+
    (p.usedDays && p.slack>=0?'<p>'+money(p.flex+p.slack)+' ÷ '+p.usedDays+' дн. = '+money(f.ceiling)+' в день с округлением вниз.</p>':'')+
    (f.manual&&!state.pauseUntilPay&&f.manualMin<f.reserve?'<p>При расходах '+money(state.limit)+' в день до резерва не хватит '+money(f.reserve-f.manualMin)+' к '+dateText(f.manualDate,true)+'.</p>':'')+
    '</details>';
}
export function dailyDetails(f, openForm) {
  const d=f.days[today()];
  const cap=f.manual && f.limit===state.limit;
  const source=cap?(state.pauseUntilPay?'До подтверждения зарплаты':'Лимит из настроек'):
    f.usual && f.limit===f.usual?(state.usualDaily?'Привычный расход из настроек':'Средний расход по истории'):'По прогнозу платежей и резерва';
  openForm('Дневной бюджет',
    '<div class="summary limitProof">'+dayBudget(f,d)+'</div>'+
    (f.health.difference!==0||!f.limit||f.carry?'':'<p>'+source+(f.limit<f.ceiling?' · максимум по прогнозу '+money(f.ceiling):'')+'</p>')+
    (f.unused&&f.health.difference===0?'<p>С начала недели не использовано '+money(f.unused)+'. '+(f.carry<f.unused?'Перенос ограничен платежами, целями, резервом или заданным потолком. ':'')+'В понедельник перенос обнуляется.</p>':'')+
    (d.cardSpent?'<p>Из покупок '+money(d.cardSpent)+' оплачено кредиткой. С баланса спишется только платёж по карте.</p>':'')+
    (f.firstShort?'<p class="warn">До резерва не хватит '+money(f.reserve-f.min)+' к '+dateText(f.lowDate,true)+'.</p>':'')+
    (f.health.issues.length?'<button type="button" class="wide" data-action="health">Проверить прогноз · '+f.health.issues.length+' ›</button>':'')+
    '<button class="wide" type="button" data-action="checkPurchase">Проверить покупку ›</button>'+
    (f.health.difference===0?proofPanel(f):'')+
    '<button type="button" class="wide" data-action="settings">Настроить резерв и лимит</button>');
}
export function balanceDetails(f, openForm) {
  const now = today();
  let income = 0,
    expense = 0,
    loan = 0;
  for (const r of state.records.filter(budget(state).record))
    if (!byAccount(r.accountId) && !r.history && r.fact !== null && r.date <= now) {
      if (r.type === 'income') income += r.fact;
      else if (r.type === 'loan') loan += r.fact;
      else expense += r.fact;
    }
  const opening = budget(state).opening;
  const transferred = state.deposits.filter(budget(state).owned).reduce((sum,d)=>sum+
    (d.closed&&d.closed<=now?d.paid:0)-(!d.planned&&d.open<=now&&d.source==='balance'?d.principal:0),0);
  openForm(
    'Как сложился остаток',
    '<p>По подтверждённым операциям на ' +
      dateText(now, true) +
      '</p><div class="summary">' +
      row('На старте', opening) +
      row('Сверки счетов', f.adjusted) +
      row('Переводы и погашения по выписке',f.moved) +
      row('Пополнения', income) +
      row('Расходы', -expense || 0) +
      row('Оплачено по кредитам', -loan || 0) +
      row('Переводы на вклады и возвраты', transferred) +
      row('Доступные деньги', f.actual) +
      (Number.isSafeInteger(f.health.total)?row('Сумма счетов и наличных',f.health.total):'')+
      '<button type="button" class="wide" data-action="health">'+(f.health.difference===0?'Суммы совпадают':'Проверить расхождение')+' ›</button>'+
      '</div><div class="summary">' +
      row(f.capitalized?'Вклады с капитализацией ≈':'На вкладах', f.locked) +
      row('Деньги и вклады', f.actual + f.locked) +
      '</div><p>Это активы до вычета долгов. Сверяйте остаток с банком. Исторические покупки, планы и ожидаемые проценты не меняют фактические деньги.</p>',
  );
}
