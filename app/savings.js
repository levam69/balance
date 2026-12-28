// Generated from src/savings.ts by node src/emit-limits.mjs
import { amountOk, validDate, start, end, who, today } from './core.js';
import { monthlyDate } from './schedule.js';

export function validateDeposit(d        , beginning = start) {
  if (
    !d ||
    typeof d.id !== 'string' ||
    !d.id ||
    d.id.length > 80 ||
    typeof d.name !== 'string' ||
    !d.name.trim() ||
    d.name.length > 100 ||
    !who.includes(d.owner) ||
    !['external', 'balance'].includes(d.source) ||
    !['end', 'compound', 'monthly'].includes(d.mode) ||
    !Number.isFinite(d.rate) ||
    d.rate < 0 ||
    d.rate > 100 ||
    !amountOk(d.principal) ||
    !d.principal ||
    !validDate(d.open) ||
    !validDate(d.due) ||
    d.open < '1900-01-01' ||
    d.due <= d.open ||
    d.due > end ||
    d.due > monthlyDate(d.open, 600) ||
    (d.source === 'balance' && d.open < beginning) ||
    (d.source === 'external' && d.open > today()) ||
    (d.planned != null && typeof d.planned !== 'boolean') ||
    (d.planned && (d.closed || d.source !== 'balance')) ||
    (d.closed != null &&
      (!validDate(d.closed) ||
        d.closed < beginning ||
        d.closed > today() ||
        d.closed < d.open ||
        !amountOk(d.paid))) ||
    (d.note != null && (typeof d.note !== 'string' || d.note.length > 800))
  )
    throw Error(
      'Проверьте сумму, даты и источник денег. Максимальный срок — 50 лет. Вне общего остатка можно указать только уже открытый вклад.',
    );
}
// From the day after placement through the payment date, inclusive.
function interest(principal       , rate       , from       , until       ) {
  let value = 0;
  while (from < until) {
    const year = Number(from.slice(0, 4));
    const boundary = year + '-12-31';
    const stop = boundary < until ? boundary : until;
    const days = (Date.parse(stop) - Date.parse(from)) / 86400000;
    const basis = Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1);
    value += (((principal * rate) / 100) * days) / (basis / 86400000);
    from = stop;
    if (from === boundary && from < until) {
      const next = String(year + 1) + '-01-01';
      const nextBasis = Date.UTC(year + 2, 0, 1) - Date.UTC(year + 1, 0, 1);
      value += (principal * rate) / 100 / (nextBasis / 86400000);
      from = next;
    }
  }
  return value;
}
export function estimate(d             , asOf = d.due) {
  const stop = asOf < d.due ? asOf : d.due;
  let balance = d.principal,
    from = d.open;
  const rows = [];
  let earned=0,capitalized=0;
  for (let i = 1; from < stop; i++) {
    const next = d.mode === 'end' ? d.due : monthlyDate(d.open, i);
    const date = next < stop ? next : stop;
    const gain = Math.round(interest(balance, d.rate, from, date));
    earned+=gain;
    const complete=date===next||date===d.due;
    if(d.mode==='compound'&&complete)capitalized+=gain;
    if(d.mode!=='monthly')balance+=gain;
    if (!Number.isSafeInteger(earned) || d.principal+earned > 100000000000)
      throw Error('Итоговая сумма превышает доступный диапазон.');
    rows.push({ date, gain, balance, complete });
    from = date;
  }
  return { rows, balance, gain:earned, capitalized };
}

// Scenario only. A deposit made on a monthly anniversary earns interest
// from the next day. No additional payment is made on the maturity date.
export function simulateTopUps(d             , contribution       , after = d.open) {
  if (!validDate(d.open) || !validDate(d.due) || !validDate(after) ||
      d.due <= d.open || d.due > monthlyDate(d.open, 600) || d.due > end ||
      !amountOk(d.principal) || !amountOk(contribution) || !Number.isFinite(d.rate) ||
      d.rate < 0 || d.rate > 100 || !['end', 'compound', 'monthly'].includes(d.mode))
    throw Error('Проверьте суммы, ставку и срок до 600 месяцев.');
  const baseline = estimate(d);
  let from = d.open, invested = d.principal, gain = 0, count = 0, first = '';
  const compound = d.mode === 'compound', monthly=d.mode==='monthly';
  for (let i = 1; from < d.due; i++) {
    const next = monthlyDate(d.open, i);
    const date = next < d.due ? next : d.due;
    if (compound || monthly) {
      gain += Math.round(interest(invested + (compound?gain:0), d.rate, from, date));
    }
    if (date > after && date < d.due && contribution) {
      invested += contribution;
      count++;
      first ||= date;
      if (!compound&&!monthly) gain += interest(contribution, d.rate, date, d.due);
    }
    if (invested + gain > 100000000000)
      throw Error('Итоговая сумма превышает доступный диапазон.');
    from = date;
  }
  if (!compound&&!monthly) gain = count
    ? Math.round(interest(d.principal, d.rate, d.open, d.due) + gain)
    : baseline.gain;
  const balance = invested + gain;
  if (balance > 100000000000) throw Error('Итоговая сумма превышает доступный диапазон.');
  return { baseline: baseline.gain, extra: gain - baseline.gain, gain, invested, balance, count, first };
}
