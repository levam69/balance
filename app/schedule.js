// Generated from src/schedule.ts by node src/emit-limits.mjs
import { iso, parse, monthEnd, pad, validDate, end, amountOk } from './core.js';
export function installment(principal       , rate       , term       ) {
  const i = rate / 1200;
  return Math.round(i === 0 ? principal / term : (principal * i) / -Math.expm1(-term * Math.log1p(i)));
}
export function suggestedTerm(principal       , rate       , payment       ) {
  const i = rate / 1200;
  if (!principal || payment <= principal * i) return null;
  const n = i ? -Math.log1p((-principal * i) / payment) / Math.log1p(i) : principal / payment;
  return n <= 600 ? Math.max(1, Math.ceil(n - 1e-8)) : null;
}
export function monthlyDate(first       , n       ) {
  const d = parse(first);
  const s = iso(new Date(d.getFullYear(), d.getMonth() + n, 1));
  return s.slice(0, 8) + pad(Math.min(d.getDate(), parse(monthEnd(s)).getDate()));
}
export function termFromDates(first       ,last       ){
  if(!validDate(first)||!validDate(last)||last<first)return 0;
  const a=parse(first),b=parse(last);
  return 12*(b.getFullYear()-a.getFullYear())+b.getMonth()-a.getMonth()+1;
}
export function makeSchedule({ principal, rate, term, first, last }                                                                     , fixed = 0) {
  if (
    !amountOk(principal) ||
    !principal ||
    !Number.isFinite(rate) ||
    rate < 0 ||
    rate > 999 ||
    !Number.isInteger(term) ||
    term < 1 ||
    term > 600 ||
    !validDate(first) ||
    (last!=null && (termFromDates(first,last)!==term || last>end || (term===1 && first!==last))) ||
    monthlyDate(first, term - 1) > end
  )
    throw Error('Проверьте сумму, ставку, срок от 1 до 600 месяцев и первую дату.');
  const regular = fixed || installment(principal, rate, term);
  let debt = principal;
  const rows = [];
  for (let i = 0; i < term && debt > 0; i++) {
    const interest = Math.round((debt * rate) / 1200);
    const plan = i === term - 1 ? debt + interest : Math.min(debt + interest, regular);
    if (plan <= interest || !amountOk(plan))
      throw Error('Платёж должен покрывать проценты и часть долга. Измените сумму или срок.');
    debt -= plan - interest;
    rows.push({ date: i===term-1 && last ? last : monthlyDate(first, i), plan });
  }
  return rows;
}
export function outstanding(rows                , principal       , rate       ) {
  let balance = principal;
  for (const { plan } of rows) balance += Math.round((Math.max(0, balance) * rate) / 1200) - plan;
  return balance;
}
