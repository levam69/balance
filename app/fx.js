// Generated from src/fx.ts by node src/emit-limits.mjs
export function rubles(amount       ,rate       ){
  if(!Number.isSafeInteger(amount)||!/^\d{1,12}(?:\.\d{1,8})?$/.test(rate))throw Error('Проверьте сумму и курс валюты.');
  const [whole,fraction='']=rate.split('.');
  const scale=100000000n;
  const price=BigInt(whole)*scale+BigInt(fraction.padEnd(8,'0'));
  const result=Math.sign(amount)*Number((BigInt(Math.abs(amount))*price+scale/2n)/scale);
  if(!price||!Number.isSafeInteger(result))throw Error('Проверьте курс валюты.');
  return result;
}
export function localAmount(r      ){
  return r.fx?.amount??r.fact;
}
// Only the revaluation difference is added to cash. Posted amounts remain
// at their original rates in the transaction ledger and spending reports.
export function currencyBalances(s       ,now       ,records=s.records){
  const accounts=new Map                                                                      ();
  for(const a of s.accounts||[])if(a.currency)accounts.set(a.id,{currency:a.currency,amount:0,book:0,adjustment:0});
  if(!accounts.size)return accounts;
  function post(id       ,amount       ,book       ){
    const row=accounts.get(id);
    if(!row)return;
    row.book+=book;
    row.amount+=amount;
  }
  for(const c of s.walletChecks||[])if(c.at.slice(0,10)<=now)post(c.id,c.nativeDelta??0,c.delta);
  for(const r of records){
    if(!r.accountId||!r.fx||r.history||r.date>now||r.fact==null)continue;
    const sign=r.type==='income'?1:-1;
    post(r.accountId,sign*r.fx.amount,sign*r.fact);
  }
  for(const t of s.transfers||[]){
    if(t.manualId||t.loanId)continue;
    if(t.debit&&t.out?.fx&&t.out.date<=now)post(t.from,-t.out.fx.amount,-(t.out.fact||0));
    if(t.credit&&t.incoming?.fx&&t.incoming.date<=now)post(t.to,t.incoming.fx.amount,t.incoming.fact||0);
  }
  for(const row of accounts.values())row.adjustment=rubles(row.amount,s.fxRates?.[row.currency]?.rate||'')-row.book;
  return accounts;
}
