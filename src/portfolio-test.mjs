import assert from 'node:assert/strict';
import {valuation,validatePortfolio,portfolio} from '../app/portfolio.js';
const date='2026-03-01';
const base={id:'cash',owner:'me',kind:'cash',name:'USD',currency:'USD',date,quantity:'100',price:'1'};
const fxRates={USD:{date,rate:'91.50'}};
const holdings=[base,{...base,id:'coin',kind:'crypto',quantity:'0.00000001',price:'100000',owner:'partner'},
  {...base,id:'joint',kind:'stock',currency:'RUB',quantity:'3',price:'0.005',owner:'shared'}];
const s={holdings,fxRates,otherAssets:500};
validatePortfolio(s);
assert.equal(valuation(holdings[2],fxRates),2);
assert.equal(portfolio(s).total,915500);
assert.equal(portfolio(s,'partner').total,9);
assert.equal(portfolio({...s,familyEnabled:true}).total,915511);
assert.equal(portfolio({otherAssets:1000}).total,1000);
assert.throws(()=>validatePortfolio({...s,fxRates:{}}));
assert.throws(()=>validatePortfolio({...s,holdings:[base,base]}));
for(const quantity of ['0','-1','1e8','0.000000001','1 000',NaN,{},'9999999999999']){
  assert.throws(()=>validatePortfolio({...s,holdings:[{...base,quantity}]}));
}
for(const rate of ['0','-1','1.2.3','<img>']){
  assert.throws(()=>validatePortfolio({...s,fxRates:{USD:{date,rate}}}));
}
assert.throws(()=>valuation({...base,quantity:'999999999999',price:'999999999999'},fxRates));
console.log('OK decimal valuation, single rounding, currency validation and household scopes');
