import assert from 'node:assert/strict';
import {generateSalary} from '../app/payroll.js';
import {simulate,toDeadline} from '../app/repayMath.js';
import {cardDebt} from '../app/cards.js';
import {statementStart} from '../app/core.js';
const profile={openingTime:'2024-01-01T10:00',records:[],salary:{
  first:2500000,total:6000000,day:5,second:31,from:'2024-02-01',account:'',skip:[]}};
const pay=generateSalary(profile,'2024-02-29');
assert.deepEqual(pay.map(r=>[r.date,r.plan]),[['2024-02-05',2500000],['2024-02-29',3500000]]);
assert.equal(generateSalary({...profile,records:pay},'2024-02-29').length,2);
assert.equal(statementStart({records:[{bank:'a',date:'2024-02-29'},{bank:'b',date:'2020-04-04'}]}),'2020-04-04');
const loans=[{amount:200000,rate:15,payment:10000},{amount:100000,rate:25,payment:20000}];
const result=simulate(loans,90000,'term');
assert.deepEqual(result.order.map(x=>x.add),[80000,10000]);
assert.equal(result.schedule[0].total,120000);
assert.equal(toDeadline(loans,1,'term').extra,270000);
for(const mode of ['term','payment']){
  const plan=toDeadline(loans,5,mode);
  assert(plan.months<=5);
  assert.equal(simulate(loans,plan.extra-1,mode,5),null);
}
const c={accountId:'x',owner:'me',name:'card',amount:500000,baseline:0};
const records=[{type:'expense',accountId:'x',date:'2024-01-01',fact:12000},
  {type:'loan',name:'card',owner:'me',date:'2024-01-02',fact:30000}];
assert.equal(cardDebt(c,{records}),482000);
console.log('OK — payroll, credit limits, payment allocation and deadline');
