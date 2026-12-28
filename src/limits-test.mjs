import assert from 'node:assert/strict';
import {today,offset,state,setStart} from '../app/core.js';
import {run,salaryIds} from '../app/finance.js';
import {makeSchedule,termFromDates} from '../app/schedule.js';
import {normalize} from '../app/accounts.js';
const now=today(),next=offset(now,1),end=offset(now,10);
const salary={date:now,id:'salary:1',owner:'me',type:'income',plan:4200000,fact:null,name:'Зарплата'};
const gift={name:'Велосипед',owner:'me',target:1000000,saved:200000,date:next};
Object.assign(state,normalize({version:2,openingTime:now+'T00:00',opening:1300000,limit:55000,usualDaily:280000,capDaily:true,
  pauseUntilPay:{since:now,seen:[]},reserve:100000,accounts:[],goals:[gift],records:[salary,
  {date:offset(now,4),type:'loan',name:'Кредит',owner:'me',plan:900000,fact:null}]}));
setStart(state.openingTime);
const model=(scenario)=>run(scenario,now,[],state.records,end);
assert.equal(model().limit,55000);
assert.equal(model().days[next].allowance,280000);
assert.equal(model().actual,1300000);
assert.equal(model().plannedSavings,800000);
assert.equal(model({goal:state.goals[0],additionalReserve:100000}).plannedSavings,700000);
state.records[0].fact=4200000;
assert.equal(model().limit,280000);
assert.equal(model().actual,5500000);
assert.equal(model().firstShort,'');
state.records.push({type:'expense',date:now,owner:'me',fact:70000,plan:0});
assert.equal(model().remaining,210000);
state.pauseUntilPay.seen=salaryIds(state);
assert.equal(model().limit,55000);
state.capDaily=false;
state.records[1].plan=3800000;
assert.ok(model().limit<280000);
assert.equal(model().firstShort,'');
// No habit or spare money today. Tomorrow can use the expected receipt.
Object.assign(state,{opening:0,usualDaily:0,reserve:0,goals:[],records:[
  {...salary,fact:null,plan:1000000},
  {type:'expense',date:next,plan:35000,fact:null,owner:'me'},
]});
const zero=model();
assert.equal(zero.remaining,0);
assert.equal(zero.days[next].allowance,100000);
assert.equal(zero.days[next].living-zero.days[next].expense,65000);
assert.equal(zero.days[end].balance,0);
assert.equal(model({keepLimit:0}).days[next].allowance,0);
state.records[0].name='Премия';
state.records[0].id='bonus';
assert.equal(model().days[next].allowance,100000);
state.capDaily=true;
state.limit=0;
state.pauseUntilPay=null;
assert.equal(model().days[next].allowance,0);
const first='2031-12-31',last='2032-03-19';
assert.equal(termFromDates(first,last),4);
assert.equal(termFromDates(last,first),0);
assert.deepEqual(makeSchedule({first,last,term:4,rate:15,principal:1000000}).map(r=>r.date),[first,'2032-01-31','2032-02-29',last]);
assert.throws(()=>makeSchedule({first,last,term:3,rate:15,principal:1000000}));
console.log('OK pay cycle, goal, salary confirmation, spending, credit, inclusive dates and leap year');
