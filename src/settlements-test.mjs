import assert from 'node:assert/strict';
import {allocate,groupShares,validateSettlements} from '../app/settlements.js';
const date='2026-03-16',month=date.slice(0,7);
const group={mode:'equal',weights:{me:1,partner:1,member1:1},bills:false};
const row=(accountId,fact,props={})=>({date,name:'Тест',type:'expense',accountId,fact,owner:'shared',plan:0,...props});
const s={familyEnabled:true,members:{member1:'Анна'},monthlyGroups:{[month]:group},cards:[],
  accounts:['me','partner','member1','shared'].map(owner=>({owner,id:owner})),
  records:[row('me',30001),row('member1',60001),row('shared',9000),row('',1000),
    row('partner',null,{plan:6000}),row('partner',1000,{type:'loan',plan:7000}),
    row('partner',null,{plan:9000,history:true}),row('me',9000,{owner:'me'})]};
validateSettlements(s);
const calc=(g=group)=>groupShares(s,month,g,date);
assert.deepEqual(calc().members.map(m=>m.net),[0,-30001,30001]);
assert.deepEqual(calc().payments,[{from:'partner',to:'member1',value:30001}]);
assert.equal(calc().unassigned,10000);
assert.equal(calc().planned,6000);
assert.equal(calc({...group,bills:true}).planned,12000);
assert.equal(calc({...group,bills:true}).total,101002);
assert.equal(calc({...group,mode:'income'}).fallback,true);
s.transfers=[{from:'partner',to:'member1',settlement:true,out:{date,fact:30001}}];
assert.equal(calc().payments.length,0);
assert.equal(calc({...group,weights:{me:1,partner:1}}).excludedTransfers,30001);
s.records.push(row('me',10000,{owner:'me',type:'income'}),row('partner',30000,{owner:'partner',type:'income'}));
assert.deepEqual(calc({...group,mode:'income'}).members.map(m=>m.ratio),[.25,.75,0]);
assert.deepEqual(calc({...group,mode:'weights',weights:{me:2,partner:1,member1:1}}).members.map(m=>m.planned),[3000,1500,1500]);
for(const weights of [{me:1},{partner:1,guest:1},{partner:0,me:1},{me:1,partner:1.5}]){
  assert.throws(()=>validateSettlements({...s,monthlyGroups:{[month]:{...group,weights}}}));
}
for(let n=2;n<=10;n++)for(const amount of [0,1,7,1001,39999999999999]){
  const values=allocate(amount,Array.from({length:n},(_,i)=>10000-i));
  assert.equal(values.reduce((sum,v)=>sum+v,0),amount);
}
console.log('OK monthly household groups, exact allocation, weights, shared bills, income and settlements');
