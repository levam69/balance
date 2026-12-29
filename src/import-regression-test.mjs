import {namedStatement} from '../app/namedStatement.js';
import assert from 'node:assert/strict';
import {today,offset,setStart} from '../app/core.js';
import {balances} from '../app/wallet.js';
import {incomeReport} from '../app/income.js';
import {cardBreakdown} from '../app/cards.js';
import {createAccount,normalize,previewRows,commitImport} from '../app/accounts.js';
import {parseCSV,convertRows} from '../app/mapping.js';
import {workbook,originalRows,MAX_ROWS,MAX_TEXT,MAX_COLUMNS} from '../app/xlsx.js';

// Generated samples only. No account data or statement files required.
const now=today(), date=now.split('-').reverse().join('.'), openingTime=offset(now,-5)+'T00:00';
setStart(openingTime);
const headers={A:'Имя счёта',B:'Номер карты',C:'Дата операции',F:'Сумма в валюте счёта',G:'Валюта счёта',
 H:'Статус',I:'Категория по-умолчанию',L:'Описание',N:'Округление',Q:'Учёт в аналитике'};
const example={A:'Личный',B:'*1000',C:date,F:'-19.30',G:'RUB',H:'Ок',I:'Еда',L:'Кафе',N:'0.70',Q:'Да'};
const multi=namedStatement([headers,example,{...example,B:'*2000'},{...example,B:'',I:'Переводы',Q:'Нет'},
 {...example,A:'Совместный счёт',F:'100'},{...example,H:'Ошибка'}]);
assert.equal(multi.excluded,1);assert.equal(multi.groups.length,2);
assert.equal(multi.groups[0].cards.size,2);
assert.equal(multi.groups[0].rows[2].review,true);
assert.equal(multi.groups[0].rows[0].fact,1930);
assert.equal(multi.groups[1].rows[0].type,'income');
assert.equal(namedStatement([{A:'Другая таблица'}]),null);
const a=createAccount('Example','1111','me'), b=createAccount('Example','2222','partner'),
  c=createAccount('Example','3333','me'), d=createAccount('Example','4444','shared');
const links=new Map([a,b,c,d].map(account=>[account.mask,account]));
const s=normalize({version:2,openingTime,opening:0,limit:0,reserve:0,familyEnabled:true,accounts:[a,b,c,d],
  records:[{id:'min',type:'loan',date:offset(now,3),name:'Карта',owner:'me',plan:50000,fact:null}],
  cards:[{accountId:c.id,owner:'me',name:'Карта',amount:100000,limit:500000,interest:5000,baseline:0,rate:20,date:now}]});
const add=(state,rows)=>commitImport(state,links,previewRows(rows,links,state),new Map());
const signed={mode:'signed',header:1,map:{date:'C1',account:'C2',status:'C3',sum:'C4',currency:'C5',description:'C6',reference:'C7'}};
const read=csv=>convertRows(parseCSV(csv),signed);
const coffee=id=>[date,'*1111','OK','-120,15','RUB','"Кофе, американо; кофе"',id].join(';');
const first=read([coffee('1'),coffee('2'),coffee('2'),...['Отменено','Отклонена','В обработке','FAILED','REVERSED','CANCELLED','PENDING'].map(v=>coffee('3').replace('OK',v))].join('\r\n'));
assert.equal(first.excluded,7);
assert.equal(first.purchases[0].posted,now+'T00:00');
const batch=add(s,first.purchases);
assert.equal(balances(batch,now).get(a.id),-24030);
const later=read([coffee('2'),coffee('1'),coffee('4')].join('\n'));
const next=add(batch,later.purchases);
assert.equal(balances(next,now).get(a.id),-36045);
assert.equal(previewRows(later.purchases,links,next).length,0);
assert.equal(previewRows(later.purchases.map(r=>({...r,reference:''})),links,next).length,0);
const unidentified=later.purchases.map(r=>({...r,reference:''}));
const mixed=add(add(s,unidentified.slice(0,1)),later.purchases);
assert.equal(previewRows(unidentified,links,mixed).length,0);
assert.equal(previewRows([...later.purchases].reverse(),links,mixed).length,0);
assert.throws(()=>previewRows([{...later.purchases[0],fact:1}],links,next),/ID/);
assert.equal(read(coffee('5').replace('RUB','USD')).purchases[0].currency,'USD');
assert.throws(()=>read(coffee('5').replace('RUB','XYZ')),/валюта/);
const split=convertRows(parseCSV(now+'\t1 200,50\t\tМагазин\n'+now+'\t\t4560\tОплата труда'),
  {mode:'split',mask:'1111',header:0,map:{date:'C1',sum:'C2',credit:'C3',description:'C4'}});
assert.equal(balances(add(s,split.purchases),now).get(a.id),335950);
const original=originalRows([{A:'Дата',B:'Тип операции',C:'Категория',D:'Сумма в рублях',
  E:'Описание',F:'Состояние',G:'Номер счета/карты списания'},...['Активная','Отменена'].map(F=>
    ({A:date,B:'Расход',C:'Еда',D:'15',E:'Магазин',F,G:'1111'}))]);
assert.equal(original.purchases.length,1);
assert.equal(original.purchases[0].posted,now+'T00:00');
const row=(account,type,merchant)=>({mask:account.mask,posted:now+'T00:00',fact:50000,category:'Прочее',type,merchant});
for(const dest of [b,d,c]){
  const out=row(a,'expense','Перевод между своими счетами '+dest.mask);
  const incoming=row(dest,'income','Перевод себе 1111');
  for(const v of [add(s,[out,incoming]),add(add(s,[out]),[incoming,out]),add(add(s,[incoming]),[out,incoming])]){
    assert.equal(v.transfers.length,1);
    assert.equal(v.records.length,1);
    assert.equal(incomeReport(v).total,0);
    assert.equal(balances(v,now).get(a.id),-50000);
    if(dest===c){
      assert.equal(cardBreakdown(v.cards[0],v).total,50000);
      assert.equal(v.records[0].plan,0);
    }else{
      assert.equal(balances(v,now).get(dest.id),50000);
      assert.equal(balances({...v,familyEnabled:false},now).has(dest.id),false);
    }
    assert.equal(previewRows([out,incoming],links,v).length,0);
  }
}
const timed={...row(a,'expense','Тест времени'),posted:now+'T13:02'};
const dateOnly={...timed,posted:now+'T00:00'};
for(const [x,y] of [[timed,dateOnly],[dateOnly,timed]]){
  const one=add(s,[x]);
  const review=previewRows([y],links,one);
  assert.equal(review[0].route.target,'skip');
  assert.equal(add(one,[y]).records.length,one.records.length);
  assert.equal(commitImport(one,links,review,new Map([['route0','normal']])).records.length,one.records.length+1);
}
assert.equal(add(add(s,[timed]),[{...timed,posted:now+'T14:00'}]).records.length,s.records.length+2);
const refunds=[a,c].map(x=>row(x,'income','Возврат покупки'));
const credited=add(s,refunds);
assert.equal(incomeReport(credited).total,0);
assert.equal(balances(credited,now).get(a.id),50000);
assert.equal(credited.transfers[0].refund,true);
assert.equal(credited.records[0].plan,50000);
const parts=cardBreakdown(credited.cards[0],credited);
assert.equal(parts.paid,0);
assert.equal(parts.total,50000);
assert.equal(parts.interest,5000);
assert.equal(previewRows(refunds,links,credited).length,0);
const deposits=[row(a,'expense','Перевод на вклад'),row(a,'income','Возврат вклада')];
assert.ok(previewRows(deposits,links,s).every(f=>f.route.target==='skip'));
assert.deepEqual(add(s,deposits),s);
assert.throws(()=>parseCSV('1;'.repeat(MAX_COLUMNS)),/таблица/);
assert.throws(()=>parseCSV('1\n'.repeat(MAX_ROWS+1)),/таблица/);
assert.throws(()=>parseCSV('x'.repeat(MAX_TEXT+1)),/длинное/);
const malformed=new Uint8Array(22);
malformed.set([80,75,5,6]);
malformed[11]=9;
await assert.rejects(workbook(new File([malformed],'sample.xlsx')),/архива/);
await assert.rejects(workbook({name:'sample.xlsx',size:26000000+999999}),/25/);
console.log('OK signed, split and original formats, date-only rows, cancelled transactions, overlapping files, refunds, family transfers, deposits and input bounds');

{
  const dollars={...createAccount('Example · USD','1111','me'),currency:'USD'};
  const wallets=new Map([['1111',a],['1111:USD',dollars]]);
  const rows=read([coffee('1'),coffee('1').replace('RUB','USD'),coffee('2').replace('RUB','USD')].join('\n')).purchases;
  const start=normalize({...s,accounts:[...s.accounts,dollars],fxRates:{USD:{rate:'90',date:now}}});
  const imported=commitImport(start,wallets,previewRows(rows,wallets,start),new Map());
  assert.equal(balances(imported,now).get(dollars.id),-2162700);
  imported.fxRates.USD.rate='100';
  assert.equal(balances(imported,now).get(dollars.id),-2403000);
  assert.equal(previewRows(rows.reverse(),wallets,imported).length,0);
  assert.equal(previewRows(rows.map(r=>({...r,reference:''})),wallets,imported).length,0);
  assert.equal(namedStatement([headers,example,{...example,G:'USD'}]).groups.length,2);
  const old=rows.map(r=>({...r,posted:offset(now,-10)+'T11:00',reference:'old'+r.reference}));
  const historical=commitImport(imported,wallets,previewRows(old,wallets,imported),new Map());
  assert.equal(balances(historical,now).get(dollars.id),-2403000);
  console.log('OK currency-specific references, identical purchases, missing IDs and historical balances');
}
