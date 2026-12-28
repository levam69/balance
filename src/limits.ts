// Source for app/limits.js. Run node src/emit-limits.mjs after changes.
type Day = {date:string, confirmed:number, income:number, loan:number, extra:number, lock:number, expense:number};
// All amounts are integer kopecks. Before relying on the next planned
// receipt we must cover every earlier day and all outflows on its date.
export function solveLimit(days:Day[], opening:number, reserve:number, start=0) {
  function fits(limit:number) {
    let cash = opening;
    for (let i=start;i<days.length;i++) {
      const d=days[i];
      cash += d.confirmed - d.loan - d.extra - d.lock - Math.max(d.expense, limit);
      if (cash < reserve) return false;
      cash += d.income - d.confirmed;
    }
    return true;
  }
  if(start>=days.length)return 0;
  // Every prefix has to fund at least N daily allowances. If all planned
  // purchases fit this bound, it is the exact answer, with no binary search.
  let cash=opening-reserve,hi=Infinity,largest=0;
  for(let i=start;i<days.length;i++){
    const d=days[i];
    cash+=d.confirmed-d.loan-d.extra-d.lock;
    hi=Math.min(hi,Math.floor(cash/(i-start+1)));
    if(hi<=0)return 0;
    largest=Math.max(largest,d.expense);
    cash+=d.income-d.confirmed;
  }
  if(largest<=hi)return hi;
  let lo=0;
  while (lo < hi) {
    const mid = lo + Math.ceil((hi - lo) / 2);
    if (fits(mid)) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

// Replay the solver at its ceiling and one kopeck above it. The first failing
// date explains the ceiling even when a large planned purchase absorbs a day.
export function limitProof(days:Day[],opening:number,reserve:number,ceiling:number){
  let incoming=0,fixed=0,purchases=0,flex=0,usedDays=0;
  for(const d of days){
    fixed+=d.loan+d.extra+d.lock;
    incoming+=d.confirmed;
    if(d.expense>ceiling)purchases+=d.expense;
    else {flex+=ceiling;usedDays++;}
    const slack=opening+incoming-fixed-purchases-flex-reserve;
    if(slack<usedDays)return {date:d.date,opening,incoming,fixed,purchases,flex,usedDays,slack};
    incoming+=d.income-d.confirmed;
  }
  return null;
}


export function recommendation(ceiling:number,habit:number,cap?:number){
  return Math.min(ceiling,cap??Infinity,habit||Infinity);
}
