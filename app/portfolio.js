import {budget} from './budget.js';
import {validDate,who} from './core.js';

export const kinds={cash:'Валюта',crypto:'Криптовалюта',stock:'Акции',fund:'Фонды',bond:'Облигации',
  metal:'Металлы',home:'Недвижимость',car:'Транспорт',other:'Другое'};
export const currencies=['RUB','USD','EUR','CNY','GBP','CHF','JPY','AED','KZT','TRY','BYN','HKD','INR','AMD','GEL','THB'];

// Store decimal strings so fractional units and exchange rates survive a backup.
// Round only once, after conversion to kopecks.
const scale=100000000n;
function units(s){
  if(typeof s!=='string'||!/^\d{1,12}(?:\.\d{1,8})?$/.test(s))throw Error('Введите число с точностью до 8 знаков после запятой.');
  const [whole,fraction='']=s.split('.');
  return BigInt(whole)*scale+BigInt(fraction.padEnd(8,'0'));
}
export function valuation(item,rates){
  const qty=units(item.quantity),price=units(item.price);
  const fx=item.currency==='RUB'?scale:units(rates?.[item.currency]?.rate);
  if(!qty||!fx)throw Error('Количество и курс должны быть больше нуля.');
  const divisor=scale**3n;
  const cents=Number((qty*price*fx*100n+divisor/2n)/divisor);
  if(!Number.isSafeInteger(cents))throw Error('Слишком большая стоимость актива.');
  return cents;
}
export function validatePortfolio(s){
  const rows=s.holdings??[],rates=s.fxRates??{},ids=new Set();
  if(!Array.isArray(rows)||rows.length>2000||typeof rates!=='object'||Array.isArray(rates))throw Error('Проверьте список имущества.');
  for(const [code,x] of Object.entries(rates)){
    if(!currencies.includes(code)||code==='RUB'||!validDate(x?.date)||!units(x.rate))throw Error('Проверьте курсы валют.');
  }
  let sum=s.otherAssets||0;
  for(const a of rows){
    if(!a||typeof a.id!=='string'||!/^[a-zA-Z0-9-]{1,64}$/.test(a.id)||ids.has(a.id)||
      typeof a.name!=='string'||!a.name.trim()||a.name.length>80||typeof a.kind!=='string'||!Object.hasOwn(kinds,a.kind)||
      !currencies.includes(a.currency)||!who.includes(a.owner)||!validDate(a.date)||
      (a.cost!=null&&(!Number.isSafeInteger(a.cost)||a.cost<0||a.cost>1e11))||
      (a.kind==='cash'&&a.price!=='1'))throw Error('Проверьте данные имущества.');
    ids.add(a.id);
    sum+=valuation(a,rates);
    if(sum>1e15)throw Error('Общая оценка имущества слишком велика.');
  }
}
export function portfolio(s,viewer='me'){
  const scope=budget(s,viewer);
  const items=(s.holdings||[]).filter(scope.owned).map(a=>({...a,value:valuation(a,s.fxRates)}));
  const legacy=viewer==='me'?s.otherAssets||0:0;
  const total=items.reduce((sum,a)=>sum+a.value,legacy);
  return {items,total,legacy};
}
