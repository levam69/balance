import assert from 'node:assert/strict';
import {previewRows} from '../app/accounts.js';
import {offset,today} from '../app/core.js';

const now=today();
const dates=Array.from({length:2500},(_,i)=>offset(now,-i));
const accounts=['a','b'].map((id,i)=>({id,owner:'me',source:'QA',mask:String(1111+i)}));
const links=new Map(accounts.map(a=>[a.mask,a]));
const state={accounts,openingTime:now+'T00:00',transfers:[],cards:[],merchantRules:[],records:[]};
const row=(date,merchant='Проезд')=>({mask:'1111',posted:date+'T12:00',type:'expense',fact:5000,merchant,category:'Транспорт'});
// One fare per day, in reverse order. Dates over two days apart cannot match.
state.records=dates.map((date,i)=>({id:'m'+i,date,name:'Проезд',type:'expense',accountId:'a',owner:'me',fact:5000,plan:0}));
const preview=previewRows(dates.map(date=>row(date)),links,state);
assert.equal(preview.length,dates.length);
for(const [i,p] of preview.entries()){
  assert.equal(p.merge,'row'+i);
  assert.deepEqual(p.existing.map(x=>x.index),[i-2,i-1,i,i+1,i+2].filter(j=>j>=0&&j<dates.length));
}
state.records=[
  {...state.records[0],type:'extra',accountId:null},
  {...state.records[1],type:'income'},
  {...state.records[2],accountId:'b'},
];
const repeated=previewRows([row(now),row(now)],links,state);
assert.deepEqual(repeated.map(p=>p.existing.map(x=>x.index)),[[0],[0]]);
assert.ok(repeated.every(p=>!p.merge));
state.records=[];
state.transfers=[{id:'m',kind:'own',manualMove:true,from:'a',to:'b',out:{id:'out',date:now,type:'expense',accountId:'a',fact:5000,name:'Перевод'}}];
const result=previewRows([row(now),row(now,'Перевод'),{...row(now,'Перевод'),mask:'1112',type:'income'}],links,state);
assert.equal(result[0].route,undefined);
assert.deepEqual(result.slice(1).map(p=>p.route.target),['skip','skip']);
console.log('OK indexed import: recurring fares, stable ledger order, two-day window, duplicates and both transfer directions');
