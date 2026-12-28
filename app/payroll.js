// Generated from src/payroll.ts by node src/emit-limits.mjs
import { today, iso, parse, monthEnd, amountOk, validDate, pad } from './core.js';

export function validatePayroll(s       , accounts                    ) {
  for(const p of [s.salary,s.partnerSalary]){
  if (!p) continue;
  if (!validDate(p.from) || !amountOk(p.total) || !p.total ||
      !amountOk(p.first) || !p.first || p.first>p.total ||
      ![p.day,p.second].every(n=>Number.isInteger(n)&&n>=1&&n<=31) ||
      (p.first<p.total && p.second===p.day) ||
      (p.account && (!accounts.has(p.account)||s.cards?.some(c=>c.accountId===p.account))) ||
      !Array.isArray(p.skip) || !p.skip.every(validDate)) throw Error('Проверьте даты, счёт и суммы в профиле.');
  }
}
export const generated = (r      ) => (r.id?.startsWith('salary:') || r.id?.startsWith('minimum:')) && r.fact==null && !r.bank;

// Projections are rebuilt on demand. Only actual payments and explicit exceptions persist.
export function generateSalary(s       ,until       ,now=today()) {
  let rows=s.records.filter(r=>!generated(r));
  if(s.salary)rows=addSalary(rows,s,until,s.salary,'me');
  if(s.familyEnabled&&s.partnerSalary)rows=addSalary(rows,s,until,s.partnerSalary,'partner');
  return rows;
}
function belongsTo(s       ,r      ,p       ,owner       ){
  return r.owner===owner || (!!p.account&&r.accountId===p.account&&r.owner==='shared'&&
    (!s.familyEnabled||s.salary?.account!==s.partnerSalary?.account));
}
function amountsForMonth(p       ,first       ){
  const last=Number(monthEnd(first).slice(8));
  const amounts=new Map               ();
  for(const [day,amount] of [[p.day,p.first],[p.second,p.total-p.first]]) if(amount){
    const date=first.slice(0,8)+pad(Math.min(day,last));
    amounts.set(date,(amounts.get(date)||0)+amount);
  }
  return amounts;
}
export function salaryReceipt(s       ,r      ){
  if(r.history||r.type!=='income')return false;
  if(r.id?.startsWith('salary:'))return true;
  const text=[r.category,r.name].join(' ');
  if(/возврат|возмещ|отмен|сторно|refund/i.test(text))return false;
  if(/(?:^|[^а-яё])(?:зарплат[аы]?|заработная плата|аванс)(?=$|[^а-яё])/i.test(text))return true;
  for(const owner of ['me','partner']){
    const p=owner==='me'?s.salary:s.partnerSalary;
    if(!p?.from||r.date<p.from||p.skip?.includes(r.date)||!belongsTo(s,r,p,owner))continue;
    if(p.account&&r.accountId&&r.accountId!==p.account)continue;
    if(amountsForMonth(p,r.date).get(r.date)===(r.fact??r.plan))return true;
  }
  return false;
}
function addSalary(rows        ,s       ,until       ,p       ,owner       ){
  const seen=new Set(p.skip);
  for(const r of rows) if(belongsTo(s,r,p,owner)&&salaryReceipt(s,r))seen.add(r.date);
  const start=parse(p.from), result        =[];
  for(let m=0;m<1300;m++) {
    const first=iso(new Date(start.getFullYear(),start.getMonth()+m,1));
    if(first>until) break;
    for(const [date,plan] of amountsForMonth(p,first)) {
      if(date<p.from || date>until || date<s.openingTime.slice(0,10) || seen.has(date)) continue;
      result.push({id:'salary:'+(owner==='me'?'':'partner:')+date,date,plan,fact:null,type:'income',owner,ownerOverride:true,
        accountId:p.account||null,name:owner==='me'?'Зарплата':'Зарплата · '+(s.partner||'Партнёр'),category:'Зарплата',comment:''});
    }
  }
  return rows.concat(result);
}
export function skipSalary(s       ,r      ) {
  const p=r.owner==='partner'?s.partnerSalary:s.salary;
  if(r.id?.startsWith('salary:') && generated(r) && p && !p.skip.includes(r.date)) p.skip.push(r.date);
}
