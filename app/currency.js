import {currencies} from './portfolio.js';
import {rubles,localAmount} from './fx.js';
import {masked,num,amountOk} from './core.js';

export function currencyCode(value){
  const code=String(value||'').trim().toUpperCase();
  const result=({'₽':'RUB','РУБ':'RUB','РУБ.':'RUB',RUR:'RUB',643:'RUB',840:'USD',978:'EUR',156:'CNY','€':'EUR','$':'USD'})[code]||code;
  if(!currencies.includes(result))throw Error('Неизвестная валюта счёта. Укажите код, например USD.');
  return result;
}
export const nativeText=(amount,code)=>masked?'••••':num(amount)+' '+(code||'₽');
export const bankSource=(source,code)=>code&&code!=='RUB'?source.trim()+' · '+code:source.trim();
export const maskKey=(mask,code)=>code&&code!=='RUB'?mask+':'+code:mask;

export function convertEntry(r,code,rate){
  if(!code||code==='RUB')return r;
  const amount=r.fact;
  if(amount!=null){
    r.fx={amount,rate};
    r.fact=rubles(amount,rate);
    if(amount&&!r.fact)throw Error('Сумма после пересчёта меньше копейки.');
  }
  if(r.plan)r.plan=rubles(r.plan,rate);
  return r;
}

// The native host stores fixed account and operation columns. Their optional
// currency fields travel with the profile, keyed by stable IDs.
export function hydrateCurrencies(s){
  const codes=Object.create(null),entries=Object.create(null);
  for(const a of s.accounts){
    const code=a.currency||s.fxAccounts?.[a.id];
    if(!code)continue;
    if(!currencies.includes(code)||code==='RUB'||!s.fxRates?.[code]||s.cards?.some(c=>c.accountId===a.id))
      throw Error('Проверьте валюту и курс дебетового счёта.');
    codes[a.id]=a.currency=code;
  }
  function restore(r,stored){
    const fx=r.fx===undefined?stored:r.fx;
    if(!fx)return;
    if(!codes[r.accountId]||!amountOk(fx.amount)||typeof fx.rate!=='string'||rubles(fx.amount,fx.rate)!==r.fact)
      throw Error('Проверьте валютную сумму операции.');
    r.fx=fx;
  }
  for(const r of s.records){
    restore(r,s.fxEntries?.[r.id]);
    if(r.fx)entries[r.id]=r.fx;
  }
  for(const t of s.transfers||[]){
    if(t.out)restore(t.out);
    if(t.incoming)restore(t.incoming);
  }
  for(const c of s.walletChecks||[])if(codes[c.id]&&!Number.isSafeInteger(c.nativeDelta))
    throw Error('Проверьте остаток валютного счёта.');
  if(s.fxAccounts||Object.keys(codes).length)s.fxAccounts=codes;
  if(s.fxEntries||Object.keys(entries).length)s.fxEntries=entries;
}

const exchange=/обмен|конвертац|валютн(?:ая|ый)|(?:покупка|продажа) (?:иностранной )?валют|conversion|\bfx\b|exchange/i;
const fee=/комисси|\bfee\b|commission/i;
export function matchExchanges(s,fresh,accounts){
  const codes=new Map(accounts.map(a=>[a.id,a.currency||'RUB']));
  const key=r=>[r.date,r.accountId,r.type,localAmount(r)].join('|');
  const manual=new Map(), buckets=new Map();
  function add(map,k,v){if(!map.has(k))map.set(k,[]);map.get(k).push(v);}
  for(const t of s.transfers||[])if(t.kind==='fx'&&t.manualMove){
    for(const side of ['out','incoming']){
      const r=t[side];
      if(r.bank.startsWith('fx:'))add(manual,key(r),{id:t.id,side});
    }
  }
  if(![...codes.values()].some(code=>code!=='RUB'))return;
  const claims=new Set();
  for(const [i,f] of fresh.entries()){
    if(f.timeAmbiguous)continue;
    const r=f.record,text=r.name+' '+r.originalCategory;
    if(fee.test(text)){
      const matches=f.existing.filter(x=>x.r.category==='Комиссии'&&x.r.accountId===r.accountId&&x.r.date===r.date);
      if(matches.length===1){f.merge='row'+matches[0].index;delete f.route;}
      continue;
    }
    const matches=manual.get(key(r));
    if(matches?.length&&(exchange.test(text)||/перевод|transfer/i.test(text))){
      const m=matches[0],tag=m.id+m.side;
      if(matches.length===1&&!claims.has(tag)){
        claims.add(tag);
        f.route={target:'fxMatch',...m,reason:'Сверить с записанным обменом без повторного списания'};
      }else f.route={target:'skip',reason:'Несколько совпадений с обменом. Проверьте вручную.'};
      continue;
    }
    if(!exchange.test(text))continue;
    const group=r.date;
    add(buckets,group,i);
    f.route={target:'skip',reason:'Возможный обмен без однозначной пары. Запишите обмен в «Счетах» или выберите обычную операцию.'};
  }
  for(const list of buckets.values()){
    const times=new Map();
    for(const i of list)add(times,list.length===2?'day':fresh[i].record.posted,i);
    for(const pair of times.values()){
      if(pair.length!==2)continue;
      const [i,j]=pair;
      const a=fresh[i].record,b=fresh[j].record;
      if(a.type===b.type||codes.get(a.accountId)===codes.get(b.accountId))continue;
      const reason='Обмен валют между своими счетами. В доходы и расходы не входит.';
      fresh[i].route={target:b.accountId,pair:j,fx:true,reason};
      fresh[j].route={target:a.accountId,pair:i,fx:true,reason};
    }
  }
}
