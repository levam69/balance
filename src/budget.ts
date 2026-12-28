import type {Ledger,Owned,Entry,Transfer,Check} from './model.js';
// Scope is a read filter. Never remove hidden rows from the saved ledger.
// Receipt ownership matters even if a default account was assigned by an older UI.
// Purchases paid from a personal account affect that account in full.
export function budget(s:Ledger,viewer='me'){
  const family=s.familyEnabled===true&&viewer==='me';
  const mine=new Set((s.accounts||[]).filter(a=>(a.owner||'me')===viewer).map(a=>a.id));
  const owned=(x:Owned)=>family||(x.owner||'me')===viewer;
  const account=(id?:string|null)=>family||!id||mine.has(id);
  const record=(r:Entry)=>{
    if(family)return true;
    if(!r.accountId)return owned(r);
    if(!account(r.accountId))return false;
    if(r.type==='income'||r.fact==null)return owned(r);
    return true;
  };
  const transfer=(t:Transfer)=>family||mine.has(t.from)||mine.has(t.to);
  const opening=viewer!=='me'?(viewer==='partner'?s.second||0:0):(s.opening||0)+(family?(s.second||0):0);
  const check=(c:Check)=>c.id?account(c.id):owned(c);
  return {family,account,record,owned,transfer,opening,check};
}
export function switchBudget(s:Ledger,family:boolean){
  if(!!s.familyEnabled===family)return;
  // Keep the spending cap, reserve and default payment account separate.
  const current={usualDaily:s.usualDaily||0,ignoreHabit:!!s.ignoreHabit,pauseUntilPay:s.pauseUntilPay||null,limit:s.limit,capDaily:!!s.capDaily,reserve:s.reserve,preferredAccount:s.preferredAccount||''};
  const next=s.otherBudget;
  s.otherBudget=current;
  s.familyEnabled=family;
  s.usualDaily=next?.usualDaily||0;
  s.ignoreHabit=!!next?.ignoreHabit;
  s.pauseUntilPay=next?.pauseUntilPay||null;
  if(!next)s.capDaily=false;
  if(next){
    s.limit=next.limit;
    s.capDaily=!!next.capDaily;
    s.reserve=next.reserve;
    s.preferredAccount=next.preferredAccount;
  }
  if(!s.accounts.some(a=>a.id===s.preferredAccount&&budget(s).owned(a)))s.preferredAccount='';
}
