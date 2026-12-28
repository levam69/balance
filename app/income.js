// Generated from src/income.ts by node src/emit-limits.mjs
import {budget} from './budget.js';
import {ownerOf,categoryOf,accountTitle,today} from './core.js';
import {byAccount} from './cards.js';

// A deposit returns capital as well as interest. Only the latter is income.
export function incomeRows(s       ,until=today()){
  const scope=budget(s);
  const rows                                                                                                                                                                            =[];
  s.records.forEach((r,i)=>{
    if(!scope.record(r)||r.type!=='income'||!r.fact||r.date>until||byAccount(r.accountId,s))return;
    rows.push({...r,i,category:categoryOf(r),value:r.fact});
  });
  rows.push(...depositIncome(s,scope,until));
  return rows.sort((a,b)=>(b.posted||b.date).localeCompare(a.posted||a.date));
}
export function csvCell(value        ){
  const v=String(value??'').replace(/[\r\n\t]+/g,' ');
  const safe=/^\s*[=+@-]/.test(v)?"'"+v:v;
  return '"'+safe.replaceAll('"','""')+'"';
}
export function incomeReport(s       ,{from='',until=today(),owner='',account=''}={},selection                     ){
  const accounts=new Map(s.accounts.map(a=>[a.id,accountTitle(a)]));
  const names                      ={me:s.me||'Я',partner:s.partner||'Партнёр',shared:s.sharedName||'Общее',...s.members};
  const rows=incomeRows(s,until>today()?today():until).filter(r=>r.date>=from&&(!owner||ownerOf(r)===owner)&&
    (!account||(r.accountId||'none')===account)&&
    (!selection||selection.has(r.depositIndex!=null?'saving:'+r.depositIndex:'edit:'+r.i)));
  const header=['Дата','Сумма в рублях','Категория','Описание','Счёт',...(s.familyEnabled?['Владелец']:[]),'Комментарий','Учёт'];
  const lines=rows.map(r=>[r.date,(r.value/100).toFixed(2).replace('.',','),r.category,r.name,
    accounts.get(r.accountId||'')||(r.depositIndex!=null?'Вклад':'Без привязки'),
    ...(s.familyEnabled?[names[ownerOf(r)]]:[]),r.comment,r.history?'Только история':'В балансе']);
  return {count:rows.length,total:rows.reduce((n,r)=>n+r.value,0),
    csv:[header,...lines].map(row=>row.map(csvCell).join(';')).join('\r\n')+'\r\n'};
}
export function depositIncome(s       ,scope=budget(s),until=today()){
  const rows=[];
  for(const [depositIndex,d] of (s.deposits||[]).entries()){
    if(!scope.owned(d)||!d.closed||d.closed>until||d.paid<=d.principal)continue;
    rows.push({owner:d.owner,accountId:d.returnAccount,depositIndex,date:d.closed,value:d.paid-d.principal,name:d.name,
      category:'Проценты по вкладам',comment:d.note});
  }
  return rows;
}
