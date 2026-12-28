// Run with Node.js 22+ from the root of the portable folder: node src/check.mjs
import assert from 'node:assert/strict';
import { makeSchedule, installment, outstanding, suggestedTerm } from '../app/schedule.js';
import { categoryOf, sumRows, setOwner, today } from '../app/core.js';
import { createAccount, previewRows, commitImport } from '../app/accounts.js';
import { allocate } from '../app/finance.js';
const p = 12000000;
assert.equal(installment(p, 0, 12), 1000000);
assert.equal(installment(p, 24, 12), 1134715);
assert.equal(suggestedTerm(1120000, 0, 500000), 3);
assert.equal(suggestedTerm(p, 24, 200000), null);
for (const term of [1, 6, 12, 24, 48, 120, 360]) {
  for (const rate of [0, 0.01, 8, 19.5, 35]) {
    const list = makeSchedule({ principal: p, rate, term, first: '2028-01-31' });
    assert.equal(outstanding(list, p, rate), 0);
    if (term >= 3) {
      assert.equal(list[1].date, '2028-02-29');
      assert.equal(list[2].date, '2028-03-31');
    }
  }
}
const data = {
  version: 2,
  openingTime: today() + 'T00:00',
  opening: 0,
  limit: 0,
  reserve: 0,
  records: [],
  accounts: [],
};
const links = new Map(
  ['me', 'partner', 'shared'].map((owner, i) => [String(i), createAccount('Bank', String(i), owner)]),
);
const rows = [...links.values()].map(({ mask }) => ({
  posted: today() + 'T13:00',
  mask,
  merchant: 'Test',
  category: 'АЗС',
  fact: 50000,
}));
rows.push({ ...rows[0] });
const posted = commitImport(
  data,
  links,
  previewRows(rows, links, data),
  new Map(),
  new Set([links.get('1').id]),
);
assert.equal(posted.records.length, 4);
assert.equal(previewRows(rows, links, posted).length, 0);
assert.equal(posted.records[1].history, true);
assert.equal(categoryOf(posted.records[0]), 'Авто');
posted.records[3].ownerOverride = true;
setOwner(posted, posted.accounts[0].id, 'partner');
assert.equal(posted.records[0].owner, 'partner');
assert.equal(posted.records[3].owner, 'me');
assert.equal(sumRows(allocate(30005, { buckets: [{ weight: 3 }, { weight: 8 }, { weight: 9 }] })), 30005);
// Check maximality against an independent enumeration of small everyday budgets.
import { solveLimit } from '../app/finance.js';
import { estimate } from '../app/savings.js';
let seed = 113;
function rand(n) {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed % n;
}
for (let trial = 0; trial < 500; trial++) {
  const opening = rand(250),
    reserve = rand(80);
  const days = Array.from({ length: rand(15) + 1 }, (_, i) => {
    const income = rand(200);
    return {
      income,
      confirmed: i ? 0 : rand(income + 1),
      extra: rand(30),
      loan: rand(60),
      lock: rand(35),
      expense: rand(25),
    };
  });
  let best = 0;
  for (let value = 0; value <= opening + days[0].confirmed; value++) {
    let cash = opening,
      works = true;
    for (const d of days) {
      cash += d.confirmed;
      cash -= d.extra + d.loan + d.lock + d.expense + Math.max(0, value - d.expense);
      if (cash < reserve) {
        works = false;
        break;
      }
      cash += d.income - d.confirmed;
    }
    if (works) best = value;
  }
  assert.equal(solveLimit(days, opening, reserve), best);
}
const day = { income: 10000, confirmed: 0, extra: 0, loan: 2000, lock: 0, expense: 0 };
assert.equal(solveLimit([day], 1500, 0), 0);
assert.equal(solveLimit([{ ...day, confirmed: 10000 }], 1500, 0), 9500);
const account = { open: '2027-12-31', due: '2028-12-31', principal: 1000000, rate: 14, mode: 'end' };
assert.equal(estimate(account).gain, 140000);
assert.equal(
  estimate({ ...account, open: '2026-12-20', due: '2027-12-20', mode: 'compound' }).gain,
  149342,
);
assert.equal(
  estimate({ ...account, open: '2028-02-28', due: '2028-03-01' }).gain,
  Math.round((140000 * 2) / 366),
);
assert.equal(estimate({ ...account, rate: 0 }).gain, 0);
assert.equal(
  estimate({ ...account, open: '2027-12-30', due: '2028-01-01' }).gain,
  Math.round(140000 / 365 + 140000 / 366),
);
console.log('OK — schedules, imports, owners, 500 daily budget scenarios, interest and leap years');

import { parseCSV, convertRows } from '../app/mapping.js';
import { findPatterns } from '../app/patterns.js';
const testRows = parseCSV('Date;Debit;Credit;Text\n18.12.2026;120,45;;"Store; 1"\n21.12.2026;;1500;Refund');
const profile = {
  map: { date: 'C1', sum: 'C2', credit: 'C3', description: 'C4' },
  mode: 'split',
  mask: '9991',
  header: '1',
  exclude: '',
};
const mixed = convertRows(testRows.slice(1), profile).purchases;
assert.equal(mixed[0].merchant, 'Store; 1');
assert.equal(mixed[0].fact, 12045);
assert.equal(mixed[1].type, 'income');
assert.throws(() => convertRows([{ C1: '18.12.2026', C2: '124', C3: '50' }], profile));
assert.equal(
  convertRows([{ C1: '46000', C2: '10', C3: '', C5: '0.5' }], {
    ...profile,
    map: { ...profile.map, time: 'C5' },
  }).purchases[0].posted.slice(-5),
  '12:00',
);
const repeat = ['2026-10-10', '2026-11-10', '2026-12-10'].map((date, i) => ({
  name: 'Music',
  date,
  id: 'x' + i,
  owner: 'me',
  type: 'expense',
  fact: 50000,
}));
assert(findPatterns(repeat, '2026-12-20').some((x) => x.subscription));
assert(
  !findPatterns(
    repeat.map((r, i) => (i === 1 ? { ...r, owner: 'partner' } : r)),
    '2026-12-20',
  ).length,
);
console.log('OK — templates, split columns, import errors, recurring expenses');

import { comparePayments } from '../app/comparison.js';
import { learn } from '../app/rules.js';
const rulesData = structuredClone(data);
learn(rulesData, ' TEST ', 'Ремонт');
learn(rulesData, 'test', 'Личные покупки');
assert.equal(rulesData.merchantRules.length, 1);
const [newExpense, newIncome] = previewRows([rows[0], {...rows[0],type:'income'}], links, rulesData);
assert.equal(newExpense.record.category, 'Личные покупки');
assert.equal(newExpense.record.originalCategory, 'АЗС');
assert.notEqual(newIncome.record.category, 'Личные покупки');
assert.equal(previewRows(rows, links, {...posted,merchantRules:rulesData.merchantRules}).length, 0);
assert.deepEqual(comparePayments(10000000,1000000,24,12,1),
  {saved:20000,reinvested:0,interest:10000,advantage:10000});
assert.equal(comparePayments(10000000,10000000,0,0,12).advantage,0);
assert.ok(comparePayments(10000000,1000000,0,12,24).advantage < 0);
assert.ok(comparePayments(10000000,1000000,35,12,24).advantage > 0);
assert.ok(Math.abs(comparePayments(10000000,1000000,12,12,12).advantage) <= 10);
console.log('OK — merchant rules, equal-horizon loan and deposit scenarios');
