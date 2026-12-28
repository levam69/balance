// Generated from src/interest.ts by node src/emit-limits.mjs
import {state,today} from './core.js';
import {linked,cardBreakdown} from './cards.js';

// Bank-supplied interest takes precedence. Otherwise model one monthly
// interest accrual per instalment month, never one per partial payment.
export function loanLedger(g         ,rows=g.rows,s=state){
  const c=linked(g,s);
  if(c)return cardBreakdown(c,s);
  const record=s.balances.find(b=>b.owner===g.owner&&b.name===g.name);
  let principal=record?.amount??g.meta?.principal??null;
  const splits=new Map                                                             ();
  if(principal==null)return {principal,splits};
  const reported=new Map((s.transfers||[]).filter(t=>t.kind==='loan').map(t=>[t.loanId||t.manualId,t.out?.interestPart]));
  let cycle='',due=0;
  for(const r of rows.filter(r=>!r.history && (r.fact??0)>0 && r.date<=today()).sort((a,b)=>a.date.localeCompare(b.date))){
    if(record?.date && r.date<record.date && !record.paid?.[r.id])continue;
    const amount=(r.fact??0)-(record?.paid?.[r.id]||0);
    if(amount<=0)continue;
    if(cycle!==r.date.slice(0,7)){
      cycle=r.date.slice(0,7);
      due+=Math.round(principal*(g.meta?.rate||0)/1200);
    }
    const exact=reported.get(r.id)??s.interestOverrides?.[r.id];
    const interest=Math.min(amount,exact??due);
    due=exact==null?Math.max(0,due-interest):0;
    const body=Math.min(principal,amount-interest);
    principal-=body;
    splits.set(r.id,{principal:body,interest,estimated:exact==null});
  }
  return {principal,splits};
}
