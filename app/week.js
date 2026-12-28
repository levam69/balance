// Generated from src/week.ts by node src/emit-limits.mjs
import {offset,parse} from './core.js';

export function monday(date       ){
  return offset(date,-((parse(date).getDay()+6)%7));
}

// Only base allowances accrue. Re-read purchases so late entries and refunds
// affect the carry without adding yesterday's bonus a second time.
export function unusedWeek(s       ,days                          ,now       ){
  const first=monday(now);
  let unused=0;
  for(const item of s.weekLimits||[]){
    if(item.family!==!!s.familyEnabled||item.date<first||item.date>=now)continue;
    const d=days[item.date];
    if(d)unused=Math.max(0,unused+item.base-d.expense-(d.cardSpent||0));
  }
  return unused;
}

// Include forecast days up to Sunday so a closed app need not run at midnight.
export function weekSnapshot(s       ,days                          ,now       ,base       ){
  const first=monday(now),last=offset(first,6),family=!!s.familyEnabled;
  const rows=(s.weekLimits||[]).filter(r=>r.date>=first&&r.date<=last&&(r.family!==family||r.date<now));
  for(let date=now;date<=last;date=offset(date,1)){
    const value=date===now?base:days[date]?.allowance;
    if(value!=null)rows.push({date,family,base:value});
  }
  return rows.sort((a,b)=>a.date.localeCompare(b.date)||Number(a.family)-Number(b.family));
}
