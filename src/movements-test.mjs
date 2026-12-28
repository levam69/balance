import assert from 'node:assert/strict';
import {today,offset,setStart,state} from '../app/core.js';
import {createAccount,normalize,previewRows,commitImport} from '../app/accounts.js';
import {cardBreakdown,gracePlans} from '../app/cards.js';
import {balances} from '../app/wallet.js';
import {loanLedger} from '../app/interest.js';
import {recordChanges,undoImport} from '../app/journal.js';
import {convertRows} from '../app/mapping.js';
import {simulate} from '../app/repayMath.js';

const day=today(), openingTime=offset(day,-5)+'T00:00';
setStart(openingTime);
const [a,b,c]=['1111','2222','3333'].map(m=>createAccount('Bank',m,'me'));
const links=new Map([a,b,c].map(x=>[x.mask,x]));
const base=normalize({version:2,openingTime,opening:0,limit:0,reserve:0,accounts:[a,b,c],
  records:[{id:'min',type:'loan',date:offset(day,5),name:'Карта',owner:'me',plan:100000,fact:null}],
  cards:[{accountId:c.id,owner:'me',name:'Карта',amount:600000,limit:9000000,baseline:0,rate:25,
    date:day,interest:20000,planGrace:true,grace:{amount:500000,due:offset(day,20),paid:0}}]});
const row=(x,type,merchant)=>({mask:x.mask,posted:day+'T12:00',fact:120000,merchant,type,category:'Прочее'});
const add=(s,rows,only=new Set())=>{
  const fresh=previewRows(rows,links,s);
  const next=commitImport(s,links,fresh,new Map(),only);
  recordChanges(s,next,{kind:'import',count:fresh.length});
  return next;
};
const undo=s=>{
  const {id}=s.journal.find(e=>e.undo);
  const next=normalize(undoImport(s,id));
  recordChanges(s,next,{kind:'undo',id});return next;
};
const parts=s=>cardBreakdown(s.cards[0],s);
const out=row(a,'expense','Погашение кредитной карты 3333');
const into=row(c,'income','Пополнение карты');
assert.deepEqual(gracePlans({...base,cards:[{...base.cards[0],planGrace:false}]}),[]);
assert.equal(gracePlans(base)[0].extra,400000);
for(const s of [add(base,[out,into]),add(add(base,[out]),[into]),add(add(base,[into]),[out])]){
  assert.equal(s.transfers.length,1);
  assert.equal(s.records.length,1);
  assert.equal(s.records[0].plan,0);
  assert.equal(balances(s,day).get(a.id),-120000);
  assert.equal(parts(s).total,480000);
  assert.equal(parts(s).available,8520000);
  assert.equal(parts(s).grace,380000);
  assert.deepEqual([...parts(s).splits.values()],[{interest:20000,principal:100000}]);
  assert.equal(previewRows([out,into],links,s).length,0);
  let prev=undo(s);
  if(prev.transfers.length)prev=undo(prev);
  assert.equal(parts(prev).total,600000);
  assert.equal(prev.records[0].plan,100000);
}
assert.equal(balances(add(base,[into]),day).get(a.id),0);
assert.equal(parts(add(base,[out,into],new Set([a.id,c.id]))).total,600000);
const partial=add(base,[{...out,fact:35000}]);
assert.equal(partial.records[0].plan,65000);
assert.equal(gracePlans(partial)[0].extra,400000);
const send=row(a,'expense','Перевод между своими счетами 2222');
const receive=row(b,'income','Перевод себе 1111');
for(const s of [add(base,[send,receive]),add(add(base,[send]),[receive]),add(add(base,[receive]),[send])]){
  const cash=balances(s,day);
  assert.equal(cash.get(a.id),-120000);assert.equal(cash.get(b.id),120000);
  assert.equal(s.records.length,1);assert.equal(s.transfers.length,1);
  assert.equal(parts(s).total,600000);
}
const different=add(base,[row(a,'expense','Кафе'),row(b,'income','Зарплата'),row(c,'income','Возврат покупки')]);
assert.equal(different.transfers.length,0);
assert.equal(different.records.length,4);
const conflict=structuredClone(different);
conflict.records[1].comment='сохранить';
recordChanges(different,conflict);
assert.throws(()=>undoImport(conflict,different.journal[0].id));
const profile={mask:a.mask,exclude:'',mode:'signed',header:1,map:{date:'A',sum:'B',description:'C',interest:'D',principal:'E'}};
const raw={A:day,B:'-1200',C:out.merchant,D:'300',E:'900'};
assert.throws(()=>convertRows([{...raw,D:'350'}],profile));
const exact=convertRows([raw],profile).purchases;
assert.equal(exact[0].interestPart,30000);
const paid=add(base,exact);
assert.equal(parts(paid).total,490000);
assert.deepEqual([...parts(paid).splits.values()],[{interest:30000,principal:90000}]);
const g={owner:'me',name:'Автозайм',principal:1000000,rate:12,term:10,first:day};
const credit=add({...base,contracts:[g]},[{...exact[0],merchant:'Погашение Автозайм'}]);
const group={...g,meta:g};
assert.equal(credit.transfers[0].kind,'loan');
assert.equal(loanLedger(group,credit.records,credit).principal,910000);
assert.equal(loanLedger(group,credit.records,{...credit,transfers:[]}).principal,890000);
assert.equal(balances(credit,day).get(a.id),-120000);
assert.equal(undo(credit).records.length,1);
const branch={...out,merchant:'BRANCH KARTA-CREDIT RUS',category:'Кредиты'};
const planned={...base,records:[...base.records,{id:'term',owner:'me',type:'loan',name:'Заём',date:day,plan:120000,fact:null}]};
assert.equal(previewRows([branch],links,base)[0].route.target,'skip');
assert.equal(add(planned,[branch]).transfers[0].kind,'loan');
assert.equal(add(planned,[branch]).records[1].plan,0);
const scenario={amount:90000,rate:24,payment:30000,grace:90000,graceMonths:3};
assert.equal(simulate([scenario],0,'term').interest,0);
assert.ok(simulate([{...scenario,graceMonths:1}],0,'term').interest>0);
console.log('OK — both import orders, matching, grace, exact interest, loans, undo, history and conflicts');
