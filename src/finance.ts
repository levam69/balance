import {currencyBalances} from './fx.js';
import type {Ledger,Projection,Scenario,Mix} from './model.js';
import {estimate} from './savings.js';
import {unusedWeek} from './week.js';
import {generateSalary,salaryReceipt} from './payroll.js';
import {budget} from './budget.js';
import {sides} from './movements.js';
import { byAccount,gracePlans,cardDebt,cardSnapshot,withMinimums } from './cards.js';
import { state, start, through, monthEnd, today, offset, parse, iso, categoryOf, ownerOf, historyStart } from './core.js';
import {solveLimit,limitProof,recommendation} from './limits.js';
export {solveLimit,limitProof};
export function salaryIds(s:Ledger,day=today()){
  const scope=budget(s);
  const now=today();
  return s.records.filter(r=>scope.record(r)&&!r.history&&r.date>=day&&r.date<=now&&r.type==='income'&&(r.fact??0)>0&&
    salaryReceipt(s,r))
    .map(r=>r.id||[r.date,r.name,r.fact].join('|'));
}
export function capActive(s:Ledger){
  if(!s.capDaily||!s.pauseUntilPay)return !!s.capDaily;
  const {since,seen}=s.pauseUntilPay;
  return !salaryIds(s,since).some(id=>!seen.includes(id));
}
// Planned rows have no actual payments. The same receipt snapshot is valid
// for the generated minimums, the forecast and the independent account check.
export function planLedger(s:Ledger,until:string){
  const cards=cardSnapshot(s);
  const records=withMinimums(s,generateSalary(s,until),until,cards);
  return {cards,records};
}
// Living already includes ordinary purchases, including credit card purchases.
// Fixed obligations have already reduced the allowance in solveLimit.
export function remainingFor(day:Projection) {
  return Math.max(0, day.living - day.expense);
}
export function run(
  scenario?:Scenario|null,
  selected = today(),
  deposits = state.deposits || [],
  records = state.records,
  end = through(),
  cards?:ReturnType<typeof cardSnapshot>,
) {
  const scope=budget(state,scenario?.viewer);
  const goals=(state.goals||[]).filter(scope.owned);
  const goalMoney = goals.reduce((sum, g) => sum + g.saved, 0);
  const personal=scenario?.viewer?state.memberBudgets?.[scenario.viewer]:undefined;
  const reserve = (scenario?.viewer?(personal?.reserve??0):state.reserve) + goalMoney + (scenario?.additionalReserve || 0);
  const now = today(),
    days:Record<string,Projection> = {};
  const addDay = (d:string) => {
    days[d] = {
      date: d,
      living:0,income: 0,
      expense: 0,
      extra: 0,
      loan: 0,
      confirmed: 0,
      spent: 0,
      lock: 0,
      events: [],
      items: [],
    };
  };
  function addRange(first:string,last:string){
    const cursor=parse(first);
    for(let d=first;d<=last;d=iso(cursor)){
      addDay(d);
      cursor.setDate(cursor.getDate()+1);
    }
  }
  addRange(start,end);
  if(selected>end)addRange(selected.slice(0,7)+'-01',monthEnd(selected));
  let actual = scope.opening,
    late = 0,
    missed = 0;
  const pending:{date:string;remaining:number;index:number}[] = [];
  const since=offset(now,-90),spentDates=new Set<string>(),paydays=new Set<string>();
  let firstSpend=now,recentTotal=0;
  const cardAccounts=new Set((state.cards||[]).map(c=>c.accountId));
  records.forEach((r, index) => {
    if (!scope.record(r)) return;
    // Imported history informs the habit but is already in the opening balance.
    if(r.type==='expense'&&r.fact&&r.date>=since&&r.date<now){
      recentTotal+=r.fact;
      spentDates.add(r.date);
      if(r.date<firstSpend)firstSpend=r.date;
    }
    if(r.history)return;
    if(r.type==='income'&&r.fact==null&&r.plan>0&&salaryReceipt(state,r))paydays.add(r.date);
    const day = days[r.date],
      sign = r.type === 'income' ? 1 : -1;
    if (!day) return;
    day.items.push(index);
    // A credit purchase increases debt. Count it towards today's spending, but only
    // the repayment leaves a cash account. Keep planned outflows conservative.
    if (r.type!=='loan' && cardAccounts.size && r.accountId && cardAccounts.has(r.accountId) && r.fact!=null && r.date<=now) {
      if(r.type==='expense') {
        day.cardSpent=(day.cardSpent||0)+r.fact;
        day.spent+=r.fact;
      }else if(r.type==='extra') day.cardExtra=(day.cardExtra||0)+r.fact;
      return;
    }
    if (r.fact !== null && r.date <= now) actual += sign * r.fact;
    const replaced =
      scenario?.date &&
      r.type === 'loan' &&
      r.name === scenario.name &&
      ownerOf(r) === scenario.owner &&
      r.date >= scenario.date;
    let value = r.fact ?? r.plan;
    if (r.type === 'loan') value = replaced ? (r.fact ?? 0) : Math.max(value, r.plan);
    if (r.type === 'income' && r.date < now && r.fact === null) {
      missed += r.plan;
      value = 0;
    }
    day[r.type] += value;
    if (r.type === 'income' && r.fact !== null && r.date <= now) day.confirmed += r.fact;
    if (r.type === 'expense' && r.fact !== null && r.date <= now) day.spent += r.fact;
    if (r.type === 'loan' && !replaced && r.plan > (r.fact ?? 0)) {
      const remaining = r.plan - (r.fact ?? 0);
      pending.push({ date: r.date, remaining, index });
      if (r.date < now) late += remaining;
    }
  });
  if (scenario?.date) days[scenario.date].loan += scenario.price??0;
  pending.sort((a, b) => a.date.localeCompare(b.date));
  let locked = 0, capitalized=0;
  for (const [index, d] of deposits.entries()) {
    // Money was either transferred from this ledger or it was already set aside.
    if(!scope.owned(d))continue;
    const funded = d.source === 'balance';
    if (funded && !d.planned && d.open <= now) actual -= d.principal;
    if (!d.closed && !d.planned && d.open <= now) {
      locked+=d.principal;
    }
    if(!d.closed&&!d.planned&&(d.mode==='monthly'||d.mode==='compound')){
      for(const row of estimate(d,end).rows){
        if(!row.complete||!row.gain)continue;
        if(d.mode==='compound'&&row.date<=now)capitalized+=row.gain;
        if(!days[row.date]||d.receipts?.[row.date])continue;
        days[row.date].events.push({index,kind:d.mode,date:row.date,gain:row.gain});
      }
    }
    if (days[d.open] && funded) {
      days[d.open].lock += d.principal;
      days[d.open].events.push({ index, kind: 'open' });
    }
    if (d.closed) {
      if (d.closed <= now) actual += d.paid;
      if (days[d.closed]) {
        days[d.closed].confirmed += d.paid;
        days[d.closed].income += d.paid;
        days[d.closed].events.push({ index, kind: 'paid' });
      }
    } else if (days[d.due]) days[d.due].events.push({ index, kind: 'due' });
  }
  // Apply corrections on their effective day, without inflating spending or earnings.
  let adjusted = 0;
  for (const c of state.walletChecks || []) {
    if(!scope.check(c))continue;
    const date = c.at.slice(0,10);
    if (byAccount(c.id) || date > now || !days[date]) continue;
    adjusted += c.delta;
    days[date].adjustment = (days[date].adjustment || 0) + c.delta;
  }
  for(const [id,x] of currencyBalances(state,now,records)){
    if(!scope.account(id)||!x.adjustment)continue;
    adjusted+=x.adjustment;
    days[now].adjustment=(days[now].adjustment||0)+x.adjustment;
  }
  let moved=0;
  for(const t of state.transfers||[]) for(const side of sides(t)){
    if(!scope.account(side.id))continue;
    const d=days[side.date];
    if(!d||byAccount(side.id)||side.date>now)continue;
    moved+=side.value;
    d.adjustment=(d.adjustment||0)+side.value;
  }
  const grace=gracePlans({...state,records},cards).filter(x=>scope.owned(x.c));
  for(const item of grace){
    if(!item.extra || item.due<now || item.due>end)continue;
    if(scenario?.date&&scenario.date<=item.due && scenario.name===item.c.name && scenario.owner===item.c.owner)continue;
    const day=days[item.due];
    day.loan+=item.extra;
    day.grace=(day.grace||0)+item.extra;
  }
  const previewDelta = scenario?.cashChange || 0;
  actual += adjusted + previewDelta + moved;
  let cash = scope.opening;
  const future = [],calendar=Object.values(days);
  for (const d of calendar) {
    cash += d.adjustment || 0;
    if (d.date === now) cash += previewDelta;
    d.living = d.expense;
    if (d.date < now) {
      cash += d.income - d.expense - d.extra - d.loan - d.lock;
      d.balance = cash;
    } else if (d.date <= end) future.push(d);
    else d.balance = null;
  }
  let plannedSavings=0;
  for(const g of goals){
    const rest=g.target-g.saved-(g===scenario?.goal?(scenario.additionalReserve||0):0);
    if(g.protect===false || !(rest>0) || !g.date || g.date<now)continue;
    const date=g.date>end?end:g.date;
    const portion=(Date.parse(date)-Date.parse(now)+86400000)/(Date.parse(g.date)-Date.parse(now)+86400000);
    const value=Math.ceil(rest*portion);
    days[date].lock+=value;
    days[date].saving=(days[date].saving||0)+value;
    plannedSavings+=value;
  }
  const ceiling = solveLimit(future, cash, reserve);
  const proof=limitProof(future,cash,reserve,ceiling);
  const manual=!scenario?.viewer&&capActive({...state,records});
  const span=(Date.parse(now)-Date.parse(firstSpend))/86400000;
  const typical=span>=28&&spentDates.size>=14?Math.round(recentTotal/span):0;
  const usual=scenario?.viewer?(personal?.usualDaily||typical):state.usualDaily || (state.ignoreHabit?0:typical);
  const normal = scenario?.keepLimit ?? recommendation(ceiling,usual,manual?state.limit:undefined);
  const unused=scenario?.viewer||scenario?.keepLimit!=null?0:unusedWeek(state,days,now);
  const blocked=unused>0&&(late>0||goals.some(g=>g.protect!==false&&g.saved<g.target&&(!g.date||g.date<now||g.date>end))||
    (state.cards||[]).some(c=>scope.owned(c)&&!(c.minimum&&c.minimum.date>end)&&
      !grace.some(x=>x.c===c&&x.extra&&x.due>=now&&x.due<=end)&&
      (cards?.get(c.accountId)?.total??cardDebt(c,{...state,records}))>0&&
      !pending.some(p=>records[p.index].name===c.name&&ownerOf(records[p.index])===c.owner)));
  // With no spending preference the solver would spread yesterday's saving
  // over the entire horizon. Keep at least the previously planned daily pace.
  const scheduled=state.weekLimits?.find(x=>x.date===now&&x.family===!!state.familyEnabled)?.base??normal;
  const baseLimit=unused&&!blocked&&!manual&&normal>scheduled?
    Math.max(scheduled,solveLimit(future,cash-unused,reserve)):normal;
  let allowance=baseLimit;
  let temporary=manual&&state.pauseUntilPay;
  const target=recommendation(Infinity,usual,manual&&!state.pauseUntilPay?state.limit:undefined);
  let review=false;
  let min = Infinity,
    lowDate = '',
    firstShort = '',
    closeBalance,
    firstNegative = '',
    manualMin = Infinity,
    manualCash = cash,
    manualDate = '';
  for (const [index,d] of future.entries()) {
    const fixed = d.loan + d.extra + d.lock;
    // Credit spending uses today's allowance, but leaves the cash account only
    // through repayments. Never turn freed cash into additional spending today.
    const onCard=d.cardSpent||0;
    if(review)allowance=Math.min(target,solveLimit(future,cash,reserve,index));
    // Once the preferred pace fits the whole horizon, another scan cannot raise it.
    const payday=paydays.has(d.date);
    if(payday)temporary=false;
    review=!!(scenario?.keepLimit==null&&allowance<target&&!temporary&&
      (payday||d.saving||(allowance===0&&d.income>d.confirmed)));
    d.allowance=allowance;
    d.living = Math.max(d.expense + onCard, allowance);
    d.low = cash + d.confirmed - fixed - (d.living-onCard);
    cash = d.low + d.income - d.confirmed;
    d.balance = cash;
    if (d.low < min) {
      min = d.low;
      lowDate = d.date;
    }
    if (!firstShort && d.low < reserve) firstShort = d.date;
    if (!firstNegative && d.low < 0) firstNegative = d.date;
    if (scenario && d.date === scenario.date) closeBalance = cash;
    manualCash += d.confirmed - fixed - Math.max(d.expense, state.limit-onCard);
    if (manualCash < manualMin) {
      manualMin = manualCash;
      manualDate = d.date;
    }
    manualCash += d.income - d.confirmed;
  }
  for(const d of calendar){
    d.expense+=d.cardSpent||0;
    d.extra+=d.cardExtra||0;
  }
  const current=days[now];
  const consumed=Math.max(0,current.expense-baseLimit);
  const room=Math.max(0,Math.min(min,actual)-reserve);
  const cap=manual?Math.max(0,state.limit-baseLimit):Infinity;
  const carry=scenario?.keepToday!=null?Math.max(0,scenario.keepToday-baseLimit):
    blocked||firstShort?0:Math.min(unused,cap,consumed+room);
  const limit=baseLimit+carry;
  current.allowance=limit;
  // Amounts already spent above the base (including credit) are already in
  // the forecast. Only the still spendable part lowers every future balance.
  const extra=Math.max(0,carry-consumed);
  if(extra){
    current.living+=extra;
    min-=extra;
    if(closeBalance!=null)closeBalance-=extra;
    for(const d of future){
      d.low!-=extra;
      d.balance!-=extra;
      if(!firstShort&&d.low!<reserve)firstShort=d.date;
      if(!firstNegative&&d.low!<0)firstNegative=d.date;
    }
  }
  const remaining = remainingFor(current);
  return {
    days,cards,
    reserve,
    goalMoney, plannedSavings, manual, usual, typical,
    end,
    actual,
    adjusted,
    moved,
    grace,
    locked:locked+capitalized,capitalized,
    ceiling,baseLimit,carry,unused,blocked,
    proof,
    limit,
    remaining,
    manualDate,
    manualMin,
    firstNegative,
    min,
    lowDate,
    firstShort,
    closeBalance,
    late,
    missed,
    pending,
    free: Math.max(0, Math.min(actual, min) - reserve),
  };
}

// Do not treat time before the first available record as days with zero spending.
export function historyMix(s:Ledger, now:string) {
  const month=now.slice(0,7)+'-01', first=parse(month);
  const windowStart = iso(new Date(first.getFullYear(), first.getMonth() - 3, 1));
  const available = historyStart(s);
  const since = available > windowStart ? available : windowStart;
  const scope=budget(s);
  const previous:Ledger['records']=[],current:Ledger['records']=[];
  for(const r of s.records){
    if(!r.fact||r.date>now||r.date<since&&r.date<month||!scope.record(r))continue;
    if(r.type==='expense'||r.type==='extra')(r.date<month?previous:current).push(r);
  }
  const sample=previous.length?previous:current;
  const total = sample.reduce((n, r) => n + (r.fact??0), 0);
  const days = Math.max(1,(Date.parse(previous.length?month:offset(now,1)) - Date.parse(previous.length||since>month?since:month)) / 86400000);
  const months = previous.length && since === windowStart ? 3 : days / 30.4375;
  const weights = new Map<string,number>();
  for (const r of sample) {
    const pair = JSON.stringify([ownerOf(r), categoryOf(r)]);
    weights.set(pair, (weights.get(pair) || 0) + (r.fact??0));
  }
  if (!weights.size) weights.set(JSON.stringify([s.familyEnabled?'shared':'me','Прочее']),1);
  return {
    since: previous.length || since > month ? since : month,
    until: previous.length ? offset(month, -1) : now,
    count: sample.length,
    monthly: Math.round(total / months),
    daily: Math.round(total / days),
    buckets: [...weights].map(([key, weight]) => {
      const [owner, category] = JSON.parse(key);
      return { owner, category, weight };
    }),
  };
}

// Distribute only the part of the limit not already used by named purchases.
// Rounding by cumulative weight keeps family and category sums equal to the penny.
export function allocate(amount:number, mix:Mix) {
  const total = mix.buckets.reduce((n, r) => n + r.weight, 0);
  let used = 0,
    cumulative = 0;
  return mix.buckets
    .map(({ owner, category, weight }) => {
      cumulative += weight;
      const upto = Math.round(amount * (cumulative / total));
      const value = upto - used;
      used = upto;
      return { owner, category, value };
    })
    .filter((r) => r.value > 0);
}
export function budgetSplit(days:Record<string,Projection>, mix:Mix, period:string, now:string) {
  const totals = new Map<string,number>();
  for (const day of Object.values(days)) {
    if (day.date < now || !day.date.startsWith(period)) continue;
    const month = day.date.slice(0, 7);
    totals.set(month, (totals.get(month) || 0) + remainingFor(day));
  }
  return [...totals.values()].flatMap((n) => allocate(n, mix));
}
