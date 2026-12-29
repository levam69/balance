import {hydrateCurrencies,convertEntry,matchExchanges,maskKey} from './currency.js';
import {localAmount} from './fx.js';
import {validatePortfolio} from './portfolio.js';
import {merchantKey,plannedSubscription} from './patterns.js';
import {validateSettlements} from './settlements.js';
import {budget} from './budget.js';
import {validateJournal} from './journal.js';
import {checkTransfers,analyzeMovements,collectTransfers,routeChoice} from './movements.js';
import { validateCards } from './cards.js';
import { validatePayroll } from './payroll.js';
import { checkWallet, cutoffs, latestStart } from './wallet.js';
import { categoryRule } from './rules.js';
import {
  state,
  today,
  who,
  validDate,
  monthEnd,
  end,
  amountOk,
  types,
  ownerOf,
  categoryOf,
  sourceKey,
  setOwner,
} from './core.js';

import { validateDeposit, estimate } from './savings.js';
export const uniqueId = () => crypto.randomUUID();

export function createAccount(source, mask, owner, alias = '') {
  return { id: uniqueId(), source: source.trim(), mask, owner, alias: alias.trim() };
}

function keyFor(posted, fact, merchant, id) {
  return JSON.stringify([posted, fact, merchant.trim().toLowerCase().replace(/\s+/g, ' '), id]);
}
// Public validation preserves callers' objects. The host response and an
// import transaction already have private copies and can be normalized in place.
export function normalize(raw,previous=state){
  return normalizeOwned(structuredClone(raw),previous);
}
export function normalizeOwned(s,previous=state){
  if (!s || ![1, 2].includes(s.version) || !Array.isArray(s.records) || s.records.length > 50000)
    throw Error('Файл данных не поддерживается.');
  if(s.members!=null&&(typeof s.members!=='object'||Array.isArray(s.members)||Object.entries(s.members).some(([k,v])=>!/^member[1-8]$/.test(k)||typeof v!=='string'||!v.trim()||v.length>48)))throw Error('Проверьте участников семьи.');
  validateSettlements(s);
  validatePortfolio(s);
  if(s.memberBudgets!=null&&(typeof s.memberBudgets!=='object'||Array.isArray(s.memberBudgets)||
    Object.entries(s.memberBudgets).some(([k,p])=>!['partner',...Object.keys(s.members||{})].includes(k)||!p||!amountOk(p.reserve)||!amountOk(p.usualDaily))))
    throw Error('Проверьте резервы участников.');
  for(const p of [s,s.otherBudget].filter(Boolean)){
    const q=p.pauseUntilPay;
    if((p.usualDaily!=null&&!amountOk(p.usualDaily))||(q&&(!validDate(q.since)||!Array.isArray(q.seen)||q.seen.some(x=>typeof x!=='string'))))throw Error('Проверьте настройки дневного бюджета.');
  }
  if(s.statementNames!=null&&(!Array.isArray(s.statementNames)||s.statementNames.some(b=>!b||typeof b.key!=='string'||typeof b.id!=='string')))
    throw Error('Проверьте привязки счетов в выписке.');
  s.familyEnabled=s.familyEnabled===true;
  if(s.otherBudget&&(!amountOk(s.otherBudget.limit)||!amountOk(s.otherBudget.reserve)||
    typeof s.otherBudget.capDaily!=='boolean'||typeof s.otherBudget.preferredAccount!=='string'))
    throw Error('Проверьте настройки второго бюджета.');
  if((s.sharedName!=null&&(typeof s.sharedName!=='string'||s.sharedName.length>30))||
    (s.purchaseOwner!=null&&!['account',...who].includes(s.purchaseOwner))||
    (s.categoryShares!=null&&(!Array.isArray(s.categoryShares)||s.categoryShares.some(x=>
      !x||typeof x.name!=='string'||!x.name.trim()||x.name.length>90||!Number.isFinite(x.share)||x.share<0||x.share>100))))
    throw Error('Проверьте семейные настройки.');
  for (const key of ['templates', 'goals', 'budgets', 'balances', 'dismissed', 'merchantRules']) {
    s[key] ??= [];
    if (!Array.isArray(s[key])) throw Error('Проверьте раздел ' + key);
  }
  if ((s.otherAssets != null && !amountOk(s.otherAssets)) ||
      (s.splitMode != null && !['50','60','income','custom'].includes(s.splitMode)) ||
      (s.splitShare != null && (!Number.isFinite(s.splitShare) || s.splitShare < 0 || s.splitShare > 100)) ||
      s.merchantRules.some(r => !r || typeof r.name !== 'string' || typeof r.category !== 'string' ||
          !r.name.trim() || !r.category.trim() || r.name.length > 100 || r.category.length > 90))
    throw Error('Проверьте активы, доли и правила категорий.');
  if ((s.favorites!=null&&(typeof s.favorites!=='string'||s.favorites.length>180))||
      (s.hiddenTiles!=null&&!Array.isArray(s.hiddenTiles))||
      (s.spendAlert!=null&&!amountOk(s.spendAlert)))throw Error('Проверьте настройки главного экрана.');
  if(s.weekLimits!=null){
    const keys=new Set();
    if(!Array.isArray(s.weekLimits)||s.weekLimits.length>14||s.weekLimits.some(d=>{
      if(!d||!validDate(d.date)||typeof d.family!=='boolean'||!Number.isSafeInteger(d.base)||d.base<0)return true;
      keys.add(d.date+':'+d.family);
      return false;
    })||keys.size!==s.weekLimits.length)throw Error('Проверьте недельные лимиты.');
    s.weekLimits.sort((a,b)=>a.date.localeCompare(b.date)||Number(a.family)-Number(b.family));
  }
  if(s.reports!=null&&(!Array.isArray(s.reports)||s.reports.some(r=>!r||!validDate(r.date)||typeof r.family!=='boolean'||!Number.isSafeInteger(r.net)||!Number.isSafeInteger(r.debt))))throw Error('Проверьте историю капитала.');
  if (s.chartDays != null && ![30,90,365].includes(s.chartDays)) throw Error('Проверьте период графика.');
  if (s.reminders && (!Number.isInteger(s.reminders.days) || s.reminders.days < 0 || s.reminders.days > 60))
    throw Error('Проверьте напоминания.');
  if (
    s.goals.some(
      (g) =>
        !g ||
        !amountOk(g.target) ||
        !g.target ||
        !amountOk(g.saved) ||
        typeof g.name !== 'string' ||
        !who.includes(g.owner) ||
        !validDate(g.date),
    ) ||
    s.budgets.some(
      (b) =>
        !b ||
        !amountOk(b.amount) ||
        (b.quote != null && !amountOk(b.quote)) ||
        !b.amount ||
        typeof b.category !== 'string' ||
        (b.owner !== 'all' && !who.includes(b.owner)),
    ) ||
    s.balances.some(
      (b) =>
        !b ||
        !amountOk(b.amount) ||
        !who.includes(b.owner) ||
        typeof b.name !== 'string' ||
        !validDate(b.date) ||
        !b.paid ||
        typeof b.paid !== 'object' ||
        !Object.values(b.paid).every(amountOk),
    ) ||
    s.dismissed.some((v) => typeof v !== 'string')
  )
    throw Error('Проверьте бюджеты, остатки и цели.');
  if (
    s.templates.some(
      (t) => !t || typeof t.name !== 'string' || !t.map || !t.headers || typeof t.source !== 'string',
    )
  )
    throw Error('Некорректный шаблон.');
  if (s.capDaily != null && typeof s.capDaily !== 'boolean') throw Error('Некорректный режим лимита.');
  s.deposits ??= [];
  if (!Array.isArray(s.deposits) || s.deposits.length > 1000) throw Error('Некорректный список вкладов.');
  const depositIds = new Set();
  for (const d of s.deposits) {
    validateDeposit(d, String(s.openingTime).slice(0, 10));
    estimate(d);
    if (depositIds.has(d.id)) throw Error('Вклад повторяется.');
    depositIds.add(d.id);
  }
  if (s.through && (!validDate(s.through) || s.through !== monthEnd(s.through) || s.through > end))
    throw Error('Проверьте срок прогноза.');
  if (
    s.contracts &&
    (!Array.isArray(s.contracts) ||
      s.contracts.some(
        (c) =>
          !c ||
          typeof c.name !== 'string' ||
          !who.includes(c.owner) ||
          !amountOk(c.principal) ||
          !Number.isFinite(c.rate) ||
          c.rate < 0 ||
          c.rate > 999 ||
          !Number.isInteger(c.term) ||
          c.term < 1 ||
          c.term > 600 ||
          !validDate(c.first),
      ))
  )
    throw Error('Некорректные параметры кредита.');
  if (!s.openingTime && s.version === 1) s.openingTime = latestStart(s).slice(0,10) + 'T00:00';
  const beginning = String(s.openingTime).slice(0, 10);
  if (
    typeof s.openingTime !== 'string' ||
    !validDate(beginning) ||
    beginning < '2000-01-01' ||
    beginning > today() ||
    !/T(?:[01]\d|2[0-3]):[0-5]\d$/.test(s.openingTime.slice(10)) ||
    s.openingTime.length !== 16
  )
    throw Error('Некорректная дата начального баланса.');
  if (s.version === 1) {
    s.accounts = [];
    for (const r of s.records) {
      if (!r.bank) continue;
      const split = r.bank.lastIndexOf('#');
      const [stamp, fact, merchant, last] = JSON.parse(r.bank.slice(0, split));
      const matches = (previous.accounts || []).filter((a) => a.source === 'Сбер' && a.mask.endsWith(last));
      const mask = matches.length === 1 ? matches[0].mask : last;
      let a = s.accounts.find((a) => a.mask === mask);
      if (!a) {
        a = matches.length === 1 ? { ...matches[0] } : createAccount('Сбер', mask, ownerOf(r));
        s.accounts.push(a);
      }
      r.accountId = a.id;
      r.ownerOverride = ownerOf(r) !== a.owner;
      r.bank = keyFor(stamp, fact, merchant, a.id) + r.bank.slice(split);
      r.originalCategory = r.category;
    }
    s.version = 2;
  }
  if (!Array.isArray(s.accounts) || ![s.opening, s.limit, s.reserve, s.second ?? 0].every(amountOk))
    throw Error('Некорректные остатки или счета.');
  const accounts = new Map(),
    sources = new Set(),
    ids = new Set(),
    keys = new Set();
  const text = (v, max) => typeof v === 'string' && v.length <= max && !v.includes('\0');
  if (!text(s.me ?? '', 30) || !text(s.partner ?? '', 30)) throw Error('Проверьте имена членов семьи.');
  for (const a of s.accounts) {
    if (
      !text(a.id, 80) ||
      !a.id ||
      !text(a.mask, 6) ||
      !/^\d+$/.test(a.mask) ||
      !text(a.source, 60) ||
      !a.source.trim() ||
      !who.includes(a.owner) ||
      !text(a.alias, 60)
    )
      throw Error('Некорректная привязка счёта.');
    const key = sourceKey(a.source, a.mask);
    if (accounts.has(a.id) || sources.has(key)) throw Error('Счёт в копии повторяется.');
    sources.add(key);
    accounts.set(a.id, a);
  }
  s.cards ??= [];
  hydrateCurrencies(s);
  validateCards(s,accounts);
  validatePayroll(s,accounts);
  checkWallet(s,accounts);
  // SQLite's original operations table has no bankMatch column. Keep natural
  // keys in profile metadata too, so a later export without IDs still matches.
  const dates=new Set();
  const priorKeys=s.importKeys||{};
  s.importKeys={};
  const priorSeries=s.seriesKeys||{};
  s.seriesKeys={};
  for (const r of s.records) {
    r.id ||= uniqueId();
    if (!text(r.id, 80) || ids.has(r.id)) throw Error('Операция в копии повторяется.');
    ids.add(r.id);
    const series=r.seriesId??(Object.hasOwn(priorSeries,r.id)?priorSeries[r.id]:undefined);
    if(series!=null){
      if(!text(series,80)||r.id==='__proto__')throw Error('Проверьте серию регулярных платежей.');
      s.seriesKeys[r.id]=r.seriesId=series;
    }
    r.ownerOverride = Boolean(r.ownerOverride);
    r.history = Boolean(r.history);
    r.owner = ownerOf(r);
    if (
      (!dates.has(r.date)&&!validDate(r.date)) ||
      (!r.history && (r.date < beginning || r.date > end)) ||
      !Object.hasOwn(types, r.type) ||
      !text(r.name, 100) ||
      !text(r.comment ?? '', 800) ||
      !text(r.category ?? '', 90) ||
      !amountOk(r.plan) ||
      (r.fact !== null && !amountOk(r.fact))
    )
      throw Error('Проверьте значения операций в копии.');
    dates.add(r.date);
    if (r.accountId) {
      const account = accounts.get(r.accountId);
      if (!account) throw Error('Операция ссылается на отсутствующий счёт.');
      if (!r.ownerOverride) r.owner = account.owner;
    }
    if (r.bank) {
      if (
        !r.accountId ||
        !text(r.bank, 5000) ||
        !text(r.posted, 25) ||
        keys.has(r.bank) ||
        r.fact === null ||
        !['expense', 'extra', 'income'].includes(r.type) ||
        !text(r.originalCategory ?? '', 90) ||
        !r.posted.startsWith(r.date + 'T')
      )
        throw Error('Неверный или повторный идентификатор банковской строки.');
      if(r.bank.startsWith('["id",')){
        const key=r.bankMatch??(Object.hasOwn(priorKeys,r.id)?priorKeys[r.id]:undefined);
        if(key!=null){
          if(!text(key,5000)||r.id==='__proto__')throw Error('Повреждён ключ сверки операции.');
          s.importKeys[r.id]=r.bankMatch=key;
        }
      }
      keys.add(r.bank);
    }
  }
  const receiptIds=new Set();
  const incomes=s.deposits.some(d=>d.receipts)?new Map(s.records.filter(r=>r.type==='income'&&r.fact>0).map(r=>[r.id,r])):null;
  for(const d of s.deposits){
    for(const key of ['payoutAccount','returnAccount','fundAccount']){
      const id=d[key];
      if(id&&(accounts.get(id)?.owner!==d.owner||s.cards.some(c=>c.accountId===id)))
        throw Error('Для вклада выберите дебетовый счёт того же владельца.');
    }
    if(!d.receipts)continue;
    if(d.mode!=='monthly'||typeof d.receipts!=='object'||Array.isArray(d.receipts))
      throw Error('Проверьте выплаты процентов.');
    const dates=new Set(estimate(d).rows.map(r=>r.date));
    for(const [date,id] of Object.entries(d.receipts)){
      const r=incomes.get(id);
      if(!r){delete d.receipts[date];continue;}
      if(!dates.has(date)||date>today()||receiptIds.has(id)||r.owner!==d.owner)
        throw Error('Проверьте дату и владельца выплаты процентов по вкладу.');
      receiptIds.add(id);
    }
  }
  checkTransfers(s,accounts,keys);
  validateJournal(s);
  if(s.interestOverrides && (typeof s.interestOverrides!=='object' || !Object.values(s.interestOverrides).every(amountOk)))
    throw Error('Проверьте проценты по платежам.');
  return s;
}

export function previewRows(purchases, links, s) {
  // A second export may omit the time. Hold ambiguous date-only matches for
  // review instead of turning the same purchase into another expense.
  const dayKeys=new Map();
  const dayKey=(posted,value,name,id)=>keyFor(posted.slice(0,10),value,name.slice(0,100),id);
  const seen=new Map(), storedCounts=new Map(), anonymousCounts=new Map(), batchIds=new Map();
  const bump=(map,key)=>map.set(key,(map.get(key)||0)+1);
  function remember(r){
    if(!r?.bank||r.bank.startsWith('fx:'))return;
    seen.set(r.bank,r);
    // Count anonymous rows separately. A known ID must never consume the
    // anonymous match required by another line when the file is re-sorted.
    const identified=r.bank.startsWith('["id",');
    const natural=identified?(r.bankMatch||keyFor(r.posted,r.type==='income'?-localAmount(r):localAmount(r),r.name,r.accountId)):
      r.bank.slice(0,r.bank.lastIndexOf('#'));
    const key=dayKey(r.posted,r.type==='income'?-localAmount(r):localAmount(r),r.name,r.accountId);
    const bucket=dayKeys.get(key)||{anonymous:0,identified:0};
    bucket[identified?'identified':'anonymous']|=r.posted.endsWith('T00:00')?1:2;
    dayKeys.set(key,bucket);
    bump(storedCounts,natural);
    if(!identified)bump(anonymousCounts,natural);
  }
  for(const r of s.records)remember(r);
  for(const t of s.transfers||[]){remember(t.out);remember(t.incoming);}
  const counts = new Map();
  const checks = cutoffs(s);
  const fresh = [];
  const scope=budget(s);
  // Keep the five-day reconciliation window bounded even for recurring fares.
  // Restore ledger order after looking up each date so the UI choices are stable.
  const manual = new Map(), subscriptions=new Map();
  const key=(amount,income,day)=>amount+'|'+(income?'in':'out')+'|'+day;
  const dayNumber=date=>Date.parse(date)/86400000;
  let compared=0, reviewOptions=0;
  for (const [index, r] of s.records.entries()) {
    if (!scope.record(r)||r.bank || !['expense', 'extra', 'income'].includes(r.type)) continue;
    const k=key(localAmount(r)??r.plan,r.type==='income',dayNumber(r.date));
    if(!manual.has(k))manual.set(k,[]);
    const entry={index,r};
    manual.get(k).push(entry);
    if(plannedSubscription(r)){
      const sk=dayNumber(r.date)+'|'+merchantKey(r.name);
      if(!subscriptions.has(sk))subscriptions.set(sk,[]);
      subscriptions.get(sk).push(entry);
    }
  }
  for (const row of purchases) {
    const a = links.get(maskKey(row.mask,row.currency))||links.get(row.mask);
    if (!a || !who.includes(a.owner)) throw Error('Для каждого счёта выберите владельца.');
    if((a.currency||'RUB')!==(row.currency||'RUB'))throw Error('Валюта строки не совпадает с валютой счёта.');
    const type = row.type === 'income' ? 'income' : 'expense';
    const natural = keyFor(row.posted, type === 'income' ? -row.fact : row.fact, row.merchant, a.id);
    const base = row.reference ? JSON.stringify(['id', a.id, row.reference, type]) : natural;
    if(row.reference){
      const prior=seen.get(base+'#1')||batchIds.get(base);
      if(prior&&localAmount(prior)!==row.fact)
        throw Error('Разные суммы для одного ID операции. Сверьте строки с выпиской.');
      if(prior)continue;
      batchIds.set(base,row);
      if(anonymousCounts.get(natural)>0){
        anonymousCounts.set(natural,anonymousCounts.get(natural)-1);
        continue;
      }
    }
    counts.set(base, (counts.get(base) || 0) + 1);
    const bank = base + '#' + counts.get(base);
    if(seen.has(bank)||!row.reference&&counts.get(natural)<=(storedCounts.get(natural)||0))continue;
    const date = row.posted.slice(0, 10);
    const existing=[];
    if(manual.size){
      const day=dayNumber(date);
      for(let d=-2;d<=2;d++){
        const byAmount=manual.get(key(row.fact,type==='income',day+d))||[];
        const byName=type==='expense'&&subscriptions.size?subscriptions.get((day+d)+'|'+merchantKey(row.merchant?.slice(0,100))):null;
        const group=byName?[...byAmount,...byName.filter(x=>x.r.plan!==row.fact)]:byAmount;
        if(!group.length)continue;
        compared+=group.length;
        if(compared>5000000)throw Error('Слишком много совпадений по сумме. Разделите выписку по датам.');
        for(const candidate of group){
          const r=candidate.r;
          if(r.accountId&&r.accountId!==a.id)continue;
          if(ownerOf(r)===a.owner||(r.accountId===a.id&&r.ownerOverride))existing.push(candidate);
        }
      }
      if(existing.length>1)existing.sort((a,b)=>a.index-b.index);
    }
    reviewOptions+=existing.length;
    if(reviewOptions>50000)throw Error('Слишком много совпадений с ручными записями. Разделите выписку по датам.');
    const record = {
      id: uniqueId(),
      date,
      posted: row.posted,
      bank,
      ...(row.reference?{bankMatch:natural}:{}),
      accountId: a.id,
      owner: a.owner,
      name: (row.merchant || row.category).slice(0, 100),
      plan: 0,
      fact: row.fact,
      type,
      comment: row.comment || '',
      category: (type === 'expense' && categoryRule(s, row.merchant?.slice(0, 100))) || categoryOf(row),
      originalCategory: row.category,
      ownerOverride: false,
      history: row.posted.slice(0,16) <= (checks.get(a.id) || s.openingTime) ||
        date < s.openingTime.slice(0,10) || date > end,
    };
    if(a.currency)convertEntry(record,a.currency,row.rate||a.importRate||s.fxRates?.[a.currency]?.rate);
    if(row.review) record.review=true;
    if(row.interestPart!=null)record.interestPart=row.interestPart;
    const prior=dayKeys.get(dayKey(row.posted,type==='income'?-row.fact:row.fact,record.name,a.id));
    const timeAmbiguous=!!(prior&&((prior.anonymous|(row.reference?0:prior.identified))&
      (row.posted.endsWith('T00:00')?2:1)));
    fresh.push({ record, existing, timeAmbiguous });
  }
  const all=[...new Map([...s.accounts,...links.values()].map(a=>[a.id,a])).values()];
  analyzeMovements(s,all,fresh);
  matchExchanges(s,fresh,all);
  // Only preselect a one-to-one match. Similar amounts alone are not proof.
  const payoutIds=new Set((s.deposits||[]).flatMap(d=>Object.values(d.receipts||{})));
  const hits=new Map();
  for(const f of fresh){
    if(f.route && f.route.target!=='normal')continue;
    const r=f.record;
    if(f.merge){hits.set(f.merge,(hits.get(f.merge)||0)+1);continue;}
    const name=merchantKey(r.name);
    const exact=f.existing.filter(({r:x})=>{
      if(!name||merchantKey(x.name)!==name)return false;
      if(plannedSubscription(x))return x.plan===r.fact&&(!!x.accountId||x.date===r.date)&&!r.review&&!f.timeAmbiguous;
      return x.accountId===r.accountId&&x.date===r.date&&localAmount(x)===localAmount(r);
    });
    if(exact.length===1){
      f.merge='row'+exact[0].index;
      hits.set(f.merge,(hits.get(f.merge)||0)+1);
    }
  }
  for(const f of fresh){
    if(f.merge&&hits.get(f.merge)!==1){
      delete f.merge;
      if(f.record.fx||f.existing.some(x=>x.r.category==='Комиссии'))f.reviewPlan=true;
    }
    if(f.record.fx&&!f.merge&&f.existing.some(x=>x.r.accountId===f.record.accountId&&x.r.date===f.record.date))f.reviewPlan=true;
    if(f.route&&f.route.target!=='normal')continue;
    if(!f.merge&&f.existing.some(x=>plannedSubscription(x.r)||payoutIds.has(x.r.id)))f.reviewPlan=true;
  }
  return fresh;
}

export function commitImport(s, links, fresh, choices, statsOnly = new Set()) {
  const next = structuredClone(s);
  const used = new Set();
  for(const a of links.values())if(a.currency&&a.importRate){
    next.fxRates={...next.fxRates,[a.currency]:{rate:a.importRate,date:today()}};
  }
  for (const account of links.values()) {
    const bound = next.accounts.find((a) => a.id === account.id);
    if (!bound) {const copy={...account};delete copy.importRate;next.accounts.push(copy);}
    else if (bound.owner !== account.owner) setOwner(next, bound.id, account.owner);
  }
  const {consumed,remove}=collectTransfers(next,fresh,choices,statsOnly,cutoffs(next));
  for (const [i, { record, existing }] of fresh.entries()) {
    if(consumed.has(i)||routeChoice(fresh[i],i,choices)==='skip')continue;
    const choice = choices.get('merge' + i)??fresh[i].merge;
    if (choice === 'skip') continue;
    if(fresh[i].reviewPlan&&!choice)throw Error((record.type==='income'?'Сверьте выплату «':'Сверьте подписку «')+record.name+'» за '+record.date+' или выберите отдельную операцию.');
    if (!choice || choice === 'new') {
      next.records.push({ ...record, history: statsOnly.has(record.accountId) || (record.history && !choices.has('recent'+i)) });
      continue;
    }
    const match = existing.find((m) => 'row' + m.index === choice);
    if (!match || used.has(choice))
      throw Error('Проверьте совпадения. Каждую ручную запись можно использовать один раз.');
    used.add(choice);
    const old = match.r;
    next.records[match.index] = {
      ...record,
      id: old.id,
      ...(old.fx&&old.fx.amount===record.fx?.amount?{fx:old.fx,fact:old.fact}:{}),
      owner: old.ownerOverride?old.owner:record.owner,
      ownerOverride:!!old.ownerOverride,
      comment: old.comment || record.comment || '',
      category: old.category || record.category,
      name: old.name,
      type: old.type,
      history: Boolean(old.history || (record.history && (old.fact == null || record.date < s.openingTime.slice(0,10)))),
      plan: old.plan,
    };
  }
  next.records=next.records.filter(r=>!remove.has(r.id));
  return normalizeOwned(next);
}
