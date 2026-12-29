// Generated from src/wallet.ts by node src/emit-limits.mjs
import {currencyBalances} from './fx.js';

import {budget} from './budget.js';
import { sides } from './movements.js';
import { byAccount } from './cards.js';
import { who, iso, pad, validDate, today } from './core.js';

export function stamp() {
  const d = new Date();
  return iso(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

// A reconciliation is a dated change in cash, never an income or purchase.
export function checkWallet(s       , accounts                    ) {
  s.walletChecks ??= [];
  const valid = (c      ) => c && typeof c.at === 'string' && validDate(c.at.slice(0,10)) &&
    /^T([01]\d|2[0-3]):[0-5]\d$/.test(c.at.slice(10)) &&
    c.at >= s.openingTime && c.at.slice(0,10) <= today() &&
    (c.id === '' || accounts.has(c.id)) && (!c.owner||who.includes(c.owner)) && Number.isSafeInteger(c.delta) && Math.abs(c.delta) <= 1e13;
  if (!Array.isArray(s.walletChecks) || !s.walletChecks.every(valid) ||
      (s.preferredAccount && !accounts.has(s.preferredAccount)))
    throw Error('Проверьте счета и даты сверки.');
}
export function cutoffs(s       ) {
  const dates = new Map               ();
  for (const c of s.walletChecks || []) {
    if (c.at >= (dates.get(c.id) || s.openingTime)) dates.set(c.id,c.at);
  }
  return dates;
}
export function balances(s       , now       , loose                           =null, viewer='me') {
  const scope=budget(s,viewer);
  const amounts = new Map(s.accounts.filter(scope.owned).map(a=>[a.id,0]));
  amounts.set('',scope.opening);
  if(loose)Object.assign(loose,Object.fromEntries(who.map(k=>[k,0])),{me:s.opening||0,partner:scope.family?(s.second||0):0,shared:0});
  const add = (id       ,n       ,owner='me') => {
    amounts.set(id,(amounts.get(id)??0)+n);
    if(loose&&!id)loose[owner||'me']+=n;
  };
  const credit=new Set((s.cards||[]).map(c=>c.accountId));
  for (const r of s.records) {
    if (!r.history && r.fact!=null && r.date<=now && scope.record(r) &&
        !(credit.size && r.accountId && credit.has(r.accountId)))
      add(r.accountId || '', r.type === 'income' ? r.fact : -r.fact,r.owner);
  }
  for(const t of s.transfers||[]) for(const side of sides(t)){
    if(scope.account(side.id)&&side.date<=now && !byAccount(side.id,s)) add(side.id,side.value);
  }
  for (const d of s.deposits || []) {
    if (!scope.owned(d)) continue;
    if (!d.planned && d.open <= now && d.source === 'balance') add(d.fundAccount||'',-d.principal,d.owner);
    if (d.closed && d.closed <= now) add(d.returnAccount||'',d.paid,d.owner);
  }
  for (const c of s.walletChecks || []) if (scope.check(c)&&!byAccount(c.id,s) && c.at.slice(0,10) <= now) add(c.id,c.delta,c.owner);
  for(const [id,x] of currencyBalances(s,now))if(scope.account(id))add(id,x.adjustment);
  return amounts;
}
export function latestStart(s       ) {
  let latest = stamp();
  const cap = (at       ) => { if (at && at < latest) latest = at; };
  for (const r of s.records) if (!r.history) cap(r.posted?.slice(0,16) || r.date+'T23:59');
  for (const c of s.walletChecks || []) cap(c.at);
  for (const t of s.transfers||[])for(const side of sides(t))cap(side.date+'T23:59');
  for (const d of s.deposits || []) {
    if (d.source === 'balance') cap(d.open+'T23:59');
    if (d.closed) cap(d.closed+'T23:59');
  }
  return latest;
}
