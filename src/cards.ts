import type {Card,Ledger,Entry,Owned} from './model.js';
import {monthlyDate} from './schedule.js';
import {sides} from './movements.js';
import {who, state, today, amountOk,validDate} from './core.js';

export const linked=(g:Owned & {name:string},s=state)=>s.cards?.find(c=>c.name===g.name && c.owner===g.owner);
export const byAccount=(id:string|null|undefined,s=state)=>id && s.cards?.find(c=>c.accountId===id);
export function cardDebt(c:Card,s=state) {
  return cardBreakdown(c,s).total;
}
export function validateCards(s:Ledger,accounts:Map<string,unknown>){
  if(!Array.isArray(s.cards)) throw Error('Проверьте кредитные карты.');
  const used=new Set(), loans=new Set();
  for (const c of s.cards) {
    if(!c||!accounts.has(c.accountId)||used.has(c.accountId)||loans.has(JSON.stringify([c.name,c.owner]))||
      typeof c.name!=='string'||!c.name.trim()||c.name.length>100||!who.includes(c.owner)||
      !Number.isSafeInteger(c.baseline)||!amountOk(c.limit)||!c.limit||!amountOk(c.amount)||
      !Number.isFinite(c.rate)||c.rate<0||c.rate>999||!validDate(c.date))
      throw Error('Проверьте лимит и привязку кредитной карты.');
    if((c.interest!=null&&!amountOk(c.interest)) || (c.grace && (!validDate(c.grace.due)||
      !amountOk(c.grace.amount)||!Number.isSafeInteger(c.grace.paid)))) throw Error('Проверьте проценты и льготный период.');
    const p=c.minimum;
    if(p&&(!validDate(p.date)||!amountOk(p.amount)||(!p.amount&&!p.percent)||(p.percent!=null&&(!Number.isFinite(p.percent)||p.percent<=0||p.percent>100))||typeof p.id!=='string'||p.id.length>40||
      typeof p.repeat!=='boolean'))throw Error('Проверьте минимальный платёж и дату.');
    used.add(c.accountId);
    loans.add(JSON.stringify([c.name,c.owner]));
  }
}


type CardEvent={id:string;date:string;payment?:number;interest?:number;reported?:number};
type Activity={flow:number;events:CardEvent[]};

// One scan per ledger revision or preview. Never reuse across edits.
function scan(s:Ledger,cards:Card[]){
  const now=today();
  const byId=new Map<string,Activity>();
  const loans=new Map<string,Map<string,Activity>>();
  for(const c of cards){
    const activity:Activity={flow:0,events:[]};
    byId.set(c.accountId,activity);
    if(!loans.has(c.owner))loans.set(c.owner,new Map());
    loans.get(c.owner)!.set(c.name,activity);
  }
  for(const r of s.records){
    if(r.history||!r.fact||r.date>now)continue;
    const a=byId.get(r.accountId!);
    if(r.type==='loan'){
      const loan=loans.get(r.owner)?.get(r.name);
      if(loan){
        loan.flow-=r.fact;
        loan.events.push({id:r.id,date:r.date,payment:r.fact,reported:s.interestOverrides?.[r.id]});
        if(loan===a)continue;
      }
    }else if(a)a.flow+=r.type==='income'?-r.fact:r.fact;
    if(a&&r.type!=='income'&&r.category==='Проценты по кредиту')
      a.events.push({id:r.id,date:r.date,interest:r.fact});
  }
  for(const t of s.transfers||[]){
    for(const side of sides(t)){
      const a=byId.get(side.id);
      if(a&&side.date<=now)a.flow-=side.value;
    }
    const a=byId.get(t.to),row=t.incoming||t.out;
    if(!a||!t.credit||!row)continue;
    const reported=t.incoming?.interestPart??t.out?.interestPart;
    if(t.manualId){
      const e=a.events.find(e=>e.id===t.manualId);
      if(e&&reported!=null)e.reported=reported;
    }else if(row.date<=now)a.events.push({id:t.id,date:row.date,payment:row.fact??0,reported});
  }
  return byId;
}
export function cardActivity(c:Card,s=state){
  return scan(s,[c]).get(c.accountId)!;
}
export function cardSnapshot(s=state){
  const result=new Map<string,ReturnType<typeof cardBreakdown>>();
  if(!s.cards?.length)return result;
  const activity=scan(s,s.cards);
  for(const c of s.cards)result.set(c.accountId,cardBreakdown(c,s,activity.get(c.accountId)));
  return result;
}
export function cardBreakdown(c:Card,s=state,activity=cardActivity(c,s)){
  const events=activity.events.sort((a,b)=>a.date.localeCompare(b.date)||Number(!!b.interest)-Number(!!a.interest));
  let pending=c.interest||0,paid=0,unposted=0;
  const splits=new Map<string,{principal:number;interest:number}>();
  for(const e of events){
    paid+=e.payment||0;
    const change=(e.interest||e.payment||0)-(c.interestSnapshot?.[e.id]||0);
    if(e.interest){pending=Math.max(0,pending+change);continue;}
    const interest=Math.min(Math.max(0,change),e.reported??pending);
    unposted+=Math.max(0,interest-pending);
    pending=Math.max(0,pending-interest);
    if(change>0)splits.set(e.id,{interest,principal:change-interest});
  }
  const total=Math.max(0,c.amount+activity.flow-c.baseline+unposted);
  const fees=Math.min(total,pending),principal=total-fees;
  const grace=c.grace?Math.max(0,Math.min(total,c.grace.amount-Math.max(0,paid-c.grace.paid))):0;
  return {total,principal,interest:fees,available:Math.max(0,c.limit-principal),paid,grace,splits};
}
export function gracePlans(s=state,snapshot?:ReturnType<typeof cardSnapshot>){
  const list=[];
  let loans:Entry[]|undefined;
  for(const c of s.cards||[]){
    if(!c.grace || c.planGrace!==true)continue;
    const {grace}=snapshot?.get(c.accountId)??cardBreakdown(c,s);
    if(!grace)continue;
    const due=c.grace.due;
    loans??=s.records.filter(r=>!r.history&&r.type==='loan');
    const scheduled=loans.reduce((n,r)=>r.name===c.name&&r.owner===c.owner&&r.date<=due?
      n+Math.max(0,r.plan-(r.fact||0)):n,0);
    list.push({c,due,remaining:grace,extra:Math.max(0,grace-scheduled)});
  }
  return list;
}

// Projections are disposable. Confirmed payments retain their cycle ID so
// reloading, deleting a manual payment or undoing an import rebuilds the same plan.
export function withMinimums(s:Ledger,rows:Entry[],until:string,snapshot?:ReturnType<typeof cardSnapshot>){
  const result=rows.filter(r=>!r.id?.startsWith('minimum:'));
  const paid=new Map<string,number>();
  const targets=new Map<string,number>();
  function apply(id?:string,n=0,target?:number){
    if(!id?.startsWith('minimum:'))return;
    paid.set(id,(paid.get(id)||0)+n);
    if(target&&amountOk(target))targets.set(id,Math.max(target,targets.get(id)||0));
  }
  for(const x of Object.values(s.cardMatches||{}))apply(x.due,x.part,x.target);
  for(const t of s.transfers||[])apply(t.dueId,t.applied,t.dueTarget);
  for(const c of s.cards||[]){
    const p=c.minimum;
    if(!p)continue;
    const parts=snapshot?.get(c.accountId)??cardBreakdown(c,s);
    let balance=parts.total;
    let optional=c.planGrace&&c.grace&&c.grace.due>=today()?parts.grace:0;
    for(let i=0;balance>0 && i<(p.repeat?1200:1);i++){
      const date=monthlyDate(p.date,i);
      if(date>until)break;
      const id='minimum:'+p.id+':'+date;
      if(optional&&c.grace&&date>c.grace.due){
        balance=Math.max(0,balance-optional);
        optional=0;
      }
      const covered=paid.get(id)||0;
      if(i && !covered)balance+=Math.round(Math.max(0,balance-optional)*c.rate/1200);
      // Freeze a billed minimum after the first contribution, even after new purchases.
      const target=p.percent?(targets.get(id)??Math.max(1,Math.round(balance*p.percent/100))):p.amount;
      const plan=Math.min(balance,target-covered);
      if(plan<=0)continue;
      if(date>=s.openingTime.slice(0,10))result.push({id,date,plan,fact:null,type:'loan',name:c.name,
        owner:c.owner,ownerOverride:true,category:'Кредиты',estimate:i>0});
      balance-=plan;
      optional=Math.max(0,optional-plan);
    }
  }
  return result;
}
