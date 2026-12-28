import { categoryOf, ownerOf, offset } from './core.js';
import { monthlyDate } from './schedule.js';
export const merchantKey=name=>String(name||'').trim().toLowerCase().replace(/\s+/g,' ');
export const subscription=r=>['expense','extra'].includes(r.type)&&/^подписк[аи]$/i.test(categoryOf(r));
export const plannedSubscription=r=>r.fact==null&&r.plan>0&&(subscription(r)||r.seriesId&&['expense','extra'].includes(r.type));
const groupKey=(r,account=r.accountId)=>JSON.stringify([ownerOf(r),account||'',merchantKey(r.name)]);
const median = (a) => {
  const x = a.slice().sort((a, b) => a - b);
  return (x[Math.floor(x.length / 2)] + x[Math.floor((x.length - 1) / 2)]) / 2;
};
export function findPatterns(records, now, visible=()=>true) {
  const groups = new Map(),
    categories = new Map(),
    signals = [];
  const active=new Set();
  for(const r of records)if(visible(r)&&plannedSubscription(r)&&r.date>=now)active.add(groupKey(r));
  const rows = records
    .map((r, i) => ({ ...r, i }))
    .filter(
      (r) =>
        visible(r)&&['expense', 'extra'].includes(r.type) && r.fact > 0 && r.date <= now && r.date >= offset(now, -365),
    )
    .sort((a, b) => (a.posted || a.date).localeCompare(b.posted || b.date));
  for (const r of rows) {
    const key=groupKey(r);
    if (!groups.has(key)) groups.set(key, []);
    const list = groups.get(key);
    const prev = list.at(-1);
    function add(kind, note, ref = [r.i]) {
      signals.push({ kind, note, ref, r, key: kind + ':' + r.id });
    }
    const category = JSON.stringify([ownerOf(r), categoryOf(r)]);
    if (!categories.has(category)) categories.set(category, []);
    const sample = categories.get(category);
    if (r.date >= offset(now, -90)) {
      if (
        prev &&
        prev.date === r.date &&
        prev.fact === r.fact &&
        (prev.posted && r.posted
          ? Math.abs(Date.parse(prev.posted) - Date.parse(r.posted)) <= 1800000
          : true)
      )
        add('Возможный дубль', 'Та же сумма и продавец в один день', [prev.i, r.i]);
      if (sample.length >= 5) {
        const med = median(sample.slice(-30));
        if (r.fact >= med * 3 && r.fact - med >= 100000)
          add('Крупная покупка', 'В ' + (r.fact / med).toFixed(1) + ' раза больше медианы категории');
      }
    }
    list.push(r);
    sample.push(r.fact);
  }
  for (const [key, list] of groups) {
    const r = list.at(-1);
    if (r.date < offset(now, -65)||active.has(key)||active.has(groupKey(r,''))) continue;
    const similar = list.filter((x) => Math.abs(x.fact - r.fact) <= r.fact * 0.12);
    const last = similar.slice(-3);
    const intervals = last
      .slice(1)
      .map((v, i) => (Date.parse(v.date) - Date.parse(last[i].date)) / 86400000);
    const monthly = intervals.length === 2 && intervals.every((x) => x >= 25 && x <= 35);
    const weekly = intervals.length === 2 && intervals.every((x) => x >= 6 && x <= 8);
    const tagged = subscription(r);
    if (!weekly && !monthly && !tagged) continue;
    const period=weekly?'week':'month';
    // Keep the original day for short months (31 Jan, 28 Feb, 31 Mar).
    const anchor=monthly&&last.every((x,i)=>monthlyDate(last[0].date,i)===x.date)?last[0].date:r.date;
    let n=anchor===r.date?1:last.length;
    const nextDate=()=>weekly?offset(anchor,7*n):monthlyDate(anchor,n);
    while(nextDate()<now)n++;
    signals.push({
      period,
      kind: monthly || weekly ? 'Регулярное списание' : 'Возможная подписка',
      r,
      key: 'sub:' + key,
      note: monthly ? 'Примерно каждый месяц' : weekly ? 'Примерно каждую неделю' : 'По категории банка',
      ref: last.map((x) => x.i),
      subscription: true,
      next: nextDate(),anchor,step:n,
    });
  }
  return signals.sort((a, b) => b.r.date.localeCompare(a.r.date));
}
