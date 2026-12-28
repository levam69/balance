import assert from 'node:assert/strict';
import {today,offset,state,setStart} from '../app/core.js';
import {createAccount,normalize,previewRows,commitImport} from '../app/accounts.js';
import {incomeReport} from '../app/income.js';
import {originalRows} from '../app/xlsx.js';
import {cardBreakdown,withMinimums} from '../app/cards.js';
import {generateSalary} from '../app/payroll.js';
import {run,budgetSplit,historyMix} from '../app/finance.js';
import {balances} from '../app/wallet.js';
const now=today(),yesterday=offset(now,-1);
const [a,b]=['1111','2222'].map(mask=>createAccount('Bank',mask,'me'));
const base=normalize({version:2,accounts:[a,b],opening:1800000,openingTime:yesterday+'T00:00',reserve:0,limit:0,
  records:[{id:'payment',type:'loan',name:'Карта',date:now,fact:900000,plan:0,owner:'me',accountId:a.id}],
  cards:[{accountId:b.id,name:'Карта',limit:12000000,amount:12300000,interest:300000,rate:18,date:now,
  baseline:0,owner:'me',minimum:{amount:900000,date:offset(now,30),repeat:true,id:'cycle'}}]});
assert.equal(base.familyEnabled,false);
const r={id:'manual',name:'Магазин',date:now,type:'expense',accountId:b.id,owner:'shared',ownerOverride:true,plan:0,fact:600000,category:'Еда'};
base.records.push(r);
const file=[{posted:now+'T14:00',type:'expense',merchant:'Магазин',category:'Прочее',fact:600000,mask:b.mask}];
const links=new Map([[b.mask,b]]);
const fresh=previewRows(file,links,base);
assert.equal(fresh[0].merge,'row1');
const imported=commitImport(base,links,fresh,new Map());
assert.equal(imported.records.length,2);
assert.equal(imported.records[1].owner,'shared');
assert.equal(previewRows(file,links,imported).length,0);
assert.ok(previewRows([file[0],file[0]],links,base).every(f=>!f.merge));
assert.equal(cardBreakdown(imported.cards[0],imported).available,0);
Object.assign(state,imported);
setStart(state.openingTime);
state.records=withMinimums(state,state.records,offset(now,90));
const f=run(null,now,[],state.records,offset(now,60));
assert.equal(f.days[now].expense,600000);
assert.equal(f.actual,900000);
assert.equal(f.days[now].balance,900000);
assert.equal(f.days[now].spent,600000);
assert.equal(f.pending[0].remaining,900000);
assert.ok(budgetSplit(f.days,historyMix(state,now),now.slice(0,7),now).every(x=>x.value>=0));
assert.equal([...balances(state,now).values()].reduce((s,n)=>s+n,0),900000);
const paid={type:'income',date:now,owner:'me',fact:10123,accountId:a.id,name:'=one;"test"',comment:' +cmd'};
const data={...base,records:[...base.records,paid,{...paid,accountId:b.id},{...paid,fact:null,plan:100},
  {...paid,owner:'partner',date:yesterday,history:true}],deposits:[{closed:now,owner:'me',principal:10000,paid:10500,name:'Вклад'}]};
const report=incomeReport(data);
assert.equal(report.count,2);assert.equal(report.total,10623);
const joint={...data,familyEnabled:true};
assert.equal(incomeReport(joint).count,3);assert.equal(incomeReport(joint).total,20746);
assert.ok(report.csv.includes("'=one;")&&report.csv.includes("' +cmd")&&report.csv.includes('101,23'));
assert.equal(incomeReport(data,{owner:'me',account:a.id,from:now}).total,10123);
assert.equal(incomeReport(data,{until:yesterday}).total,0);
assert.equal(incomeReport(joint,{until:yesterday}).total,10123);
assert.equal(incomeReport(data,{},new Set(['saving:0'])).total,500);
assert.equal(incomeReport(data,{},new Set()).count,0);
const input=originalRows([{A:'Дата',B:'Тип операции',C:'Категория',D:'Сумма в рублях',E:'Описание',F:'Состояние',G:'Номер счёта/карты зачисления'},
 {A:'01.01.2025 13:15',B:'Доходы',C:'Зарплата',D:'5000',E:'Аванс',F:'Активная',G:'1111'}]);
assert.equal(input.purchases[0].type,'income');
assert.equal(input.purchases[0].mask,'1111');
console.log('OK credit reuse, duplicate statement match, nonnegative forecast, income-only reports and filters');
