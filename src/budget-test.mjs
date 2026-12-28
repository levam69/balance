import assert from 'node:assert/strict';
import {today,offset,state,setStart} from '../app/core.js';
import {budget,switchBudget} from '../app/budget.js';
import {incomeReport} from '../app/income.js';
import {run,historyMix} from '../app/finance.js';
import {balances} from '../app/wallet.js';
import {generateSalary} from '../app/payroll.js';

const day=today(), next=offset(day,1), at=day+'T00:00';
const row=(owner,accountId,type,fact,name)=>({owner,accountId,type,fact,name,date:day,plan:0});
Object.assign(state,{
  familyEnabled:false,openingTime:at,opening:100000,second:50000,preferredAccount:'a',
  limit:0,capDaily:false,reserve:10000,
  accounts:[{id:'b',owner:'partner'},{id:'c',owner:'shared'},{id:'a',owner:'me'}],
  cards:[],goals:[{owner:'partner',saved:20000},{owner:'me',saved:10000}],
  deposits:[{open:day,due:next,source:'balance',principal:10000,owner:'shared'}],
  walletChecks:[{id:'a',at,delta:200000},{id:'b',at,delta:300000},{id:'c',at,delta:100000},
    {id:'',at,delta:50000,owner:'partner'}],
  transfers:[{kind:'own',from:'a',to:'c',debit:true,credit:true,out:{date:day,fact:25000}},
    {kind:'own',from:'b',to:'a',debit:true,credit:true,out:{date:day,fact:10000}},
    {kind:'own',from:'b',to:'c',debit:true,credit:true,out:{date:day,fact:6000}}],
  records:[
    row('partner','b','income',10000,'Partner'),
    row('shared','c','income',5000,'Common'),
    row('me','a','income',30000,'My bonus'),
    row('partner',null,'expense',2000,'Cash'),
    row('shared','a','expense',3000,'Food'),
    row('me','c','expense',5000,'Tickets'),
    {...row('partner','b','loan',null,'Other loan'),date:next,plan:70000},
    {...row('shared','a','expense',null,'Plan'),date:next,plan:2000},
  ]
});
setStart(at);
const ledger=structuredClone(state);
function totals(){
  const f=run(null,day,state.deposits,state.records,offset(day,9)),loose={};
  const sums=balances(state,day,loose);
  assert.equal(f.actual,[...sums.values()].reduce((x,y)=>x+y,0));
  assert.equal(sums.get(''),Object.values(loose).reduce((x,y)=>x+y,0));
  assert.equal(f.days[day].income,incomeReport(state).total);
  assert.equal(f.days[day].balance,f.actual-f.remaining);
  return f;
}
const personal=totals();
assert.equal(personal.actual,312000);
assert.equal(personal.moved,-15000);
assert.equal(personal.reserve,20000);
assert.deepEqual(personal.days[day].items,[2,4]);
assert.equal(personal.days[next].loan+personal.days[next].expense,0);
assert.deepEqual(state.transfers.filter(budget(state).transfer),state.transfers.slice(0,2));
assert.doesNotMatch(incomeReport(state).csv,/Partner|Common/);
assert.equal(historyMix(state,day).count,1);
switchBudget(state,true);
const joint=totals();
assert.equal(joint.actual,825000);
assert.equal(joint.moved,0);
assert.equal(joint.reserve,40000);
assert.equal(joint.days[day].spent,10000);
assert.equal(joint.days[next].loan,70000);
assert.equal(joint.days[next].expense,2000);
assert.equal(historyMix(state,day).count,3);
assert.ok(joint.limit>personal.limit);
assert.match(incomeReport(state).csv,/Partner/);
Object.assign(state,{reserve:25000,capDaily:true,limit:5000,preferredAccount:'b'});
for(let i=0;i<5;i++){
  switchBudget(state,false);
  assert.deepEqual(totals(),personal);
  assert.equal(state.preferredAccount,'a');
  switchBudget(state,true);
  assert.equal(totals().limit,5000);
  assert.equal(state.reserve,25000);
  assert.equal(state.preferredAccount,'b');
}
for(const key of ['records','walletChecks','accounts','transfers','goals','deposits'])assert.deepEqual(state[key],ledger[key]);
const payroll={from:next,first:120000,total:120000,day:Number(next.slice(8)),second:1,skip:[]};
state.salary={...payroll,account:'a'};
state.partnerSalary={...payroll,account:'b'};
for(const family of [true,false,true]){
  switchBudget(state,family);
  const rows=generateSalary(state,next);
  assert.equal(run(null,day,state.deposits,rows,next).days[next].income,family?240000:120000);
}
console.log('OK personal and household accounts, commitments, cash, transfers, savings, CSV, salary, settings and stable ledger');
