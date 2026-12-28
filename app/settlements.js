// Generated from src/settlements.ts by node src/emit-limits.mjs
import {today,ownerOf,categoryOf} from './core.js';
import {incomeRows} from './income.js';

export function validateSettlements(s       ){
  if(s.monthlyGroups==null)return;
  const invalid=()=>{throw Error('Проверьте месяц, участников и доли общих расходов.');};
  if(typeof s.monthlyGroups!=='object'||Array.isArray(s.monthlyGroups))invalid();
  const allowed=['me','partner',...Object.keys(s.members||{})];
  for(const [month,g] of Object.entries(s.monthlyGroups)){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!g||!['equal','income','weights'].includes(g.mode)||
       typeof g.bills!=='boolean'||!g.weights||typeof g.weights!=='object'||Array.isArray(g.weights)||
       Object.keys(g.weights).length<2||Object.entries(g.weights).some(([id,w])=>
       !allowed.includes(id)||!Number.isInteger(w)||w<1||w>10000))invalid();
  }
}

// Largest-remainder allocation. Ties follow the saved member order.
export function allocate(amount       ,weights         ){
  const total=weights.reduce((sum,w)=>sum+BigInt(w),0n);
  const parts=weights.map(w=>BigInt(amount)*BigInt(w));
  const result=parts.map(p=>Number(p/total));
  const rest=amount-result.reduce((sum,v)=>sum+v,0);
  const rank=parts.map((p,i)=>({i,rem:p%total})).sort((a,b)=>Number(b.rem-a.rem));
  for(let i=0;i<rest;i++)result[rank[i].i]++;
  return result;
}

export function groupShares(s       ,month       ,g      ,now=today()){
  const owners=new Map(s.accounts.map(a=>[a.id,a.owner]));
  const ids=Object.keys(g.weights);
  const income=new Map               (),paid=new Map               (),returns=new Map               ();
  const add=(m                   ,key       ,value       )=>m.set(key,(m.get(key)||0)+value);
  if(g.mode==='income')for(const r of incomeRows(s,now)){
    if(r.date.startsWith(month))add(income,r.owner,r.value);
  }
  let total=0,planned=0,unassigned=0,excludedTransfers=0;
  for(const r of s.records){
    if(!r.date.startsWith(month)||r.owner!=='shared'||
       !['expense','extra'].includes(r.type)&&!(g.bills&&r.type==='loan'))continue;
    const fact=r.date<=now?r.fact||0:0;
    total+=fact;
    const payer=owners.get(r.accountId||'')||'';
    if(ids.includes(payer))add(paid,payer,fact);
    else unassigned+=fact;
    if(!r.history)planned+=r.type==='loan'?Math.max(0,r.plan-fact):r.fact==null?r.plan:0;
  }
  for(const t of s.transfers||[]){
    if(!t.settlement||!t.out?.date.startsWith(month)||t.out.date>now)continue;
    const from=owners.get(t.from)||'',to=owners.get(t.to)||'';
    if(!ids.includes(from)||!ids.includes(to)){excludedTransfers+=(t.out.fact??0);continue;}
    add(returns,from,(t.out.fact??0));
    add(returns,to,-(t.out.fact??0));
  }
  const weights=ids.map(id=>g.mode==='weights'?g.weights[id]:g.mode==='income'?income.get(id)||0:1);
  const fallback=weights.every(w=>!w);
  if(fallback)weights.fill(1);
  const weightSum=weights.reduce((a,b)=>a+b,0);
  const actual=allocate(total,weights);
  const personal=allocate(total-unassigned,weights);
  const plan=allocate(planned,weights);
  const members=ids.map((id,i)=>({
    id,ratio:weights[i]/weightSum,fact:actual[i],planned:plan[i],paid:paid.get(id)||0,
    returned:returns.get(id)||0,net:(paid.get(id)||0)+(returns.get(id)||0)-personal[i]
  }));
  const debtors=members.filter(r=>r.net<0).map(r=>({...r}));
  const creditors=members.filter(r=>r.net>0).map(r=>({...r}));
  const payments=[];
  for(const debtor of debtors)for(const creditor of creditors){
    const value=Math.min(-debtor.net,creditor.net);
    if(!value)continue;
    debtor.net+=value;
    creditor.net-=value;
    payments.push({from:debtor.id,to:creditor.id,value});
  }
  const me=members.find(x=>x.id==='me');
  return {total,planned,unassigned,excludedTransfers,members,payments,fallback,mine:me?.fact||0,myPlan:me?.planned||0,net:me?.net||0};
}

export function pairShares(state       ,month       ,mode       ,custom       ,special                             ,includeBills        ){
  const sums=new Map               (),now=today();
  for(const r of incomeRows(state)){
    if(!r.date.startsWith(month))continue;
    if(r.owner==='me')sums.set('me',(sums.get('me')||0)+r.value);
    if(r.owner==='partner')sums.set('partner',(sums.get('partner')||0)+r.value);
  }
  const split=new Map(special.map(x=>[x.name,x.share/100]));
  let floating=0,paidMe=0,paidPartner=0,owe=0,unassigned=0;
  const owners=new Map(state.accounts.map(a=>[a.id,a.owner]));
  let fixed=0,fixedPlan=0,portion=0,portionPlan=0;
  let total = 0, planned = 0, me = sums.get('me')||0, partner = sums.get('partner')||0;
  for (const r of state.records) {
    if (!r.date.startsWith(month)) continue;
    const owner = ownerOf(r);
    const confirmed = r.fact != null && r.date <= now;
    if (owner !== 'shared' || !['expense', 'extra'].includes(r.type)&&!(includeBills&&r.type==='loan')) continue;
    const customRatio=split.get(categoryOf(r));
    if (confirmed) {
      const payer=owners.get(r.accountId||'');
      if(payer==='me')paidMe+=(r.fact??0);
      else if(payer==='partner')paidPartner+=(r.fact??0);
      else unassigned+=(r.fact??0);
      if(payer==='me'||payer==='partner'){if(customRatio==null)floating+=(r.fact??0);else owe+=(r.fact??0)*customRatio;}
      total+=(r.fact??0);
      if(customRatio!=null){fixed+=(r.fact??0);portion+=(r.fact??0)*customRatio;}
    }
    const balance=r.type==='loan'?Math.max(0,r.plan-(r.fact||0)):r.fact==null?r.plan:0;
    if(!r.history && balance){
      planned+=balance;
      if(customRatio!=null){fixedPlan+=balance;portionPlan+=balance*customRatio;}
    }
  }
  const fallback = mode === 'income' && !me && !partner;
  const ratio = mode === 'income' ? (fallback ? 0.5 : me / (me + partner)) :
    (mode === 'custom' ? custom : Number(mode)) / 100;
  const mine = Math.round(portion+(total-fixed)*ratio), myPlan = Math.round(portionPlan+(planned-fixedPlan)*ratio);
  for(const t of state.transfers||[]){
    if(!t.settlement||!t.out?.date.startsWith(month))continue;
    if(owners.get(t.from)==='me'&&owners.get(t.to)==='partner')owe-=(t.out.fact??0);
    if(owners.get(t.from)==='partner'&&owners.get(t.to)==='me')owe+=(t.out.fact??0);
  }
  return {paidMe,paidPartner,unassigned,net:paidMe-Math.round(owe+floating*ratio),total, planned, me, partner, ratio, fallback, mine, myPlan};
}
