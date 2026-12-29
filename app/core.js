import {budget} from './budget.js';
const $ = (id) => document.getElementById(id);
// Balance anchor only. Imported history has an independent lower bound.
let start;
export function setStart(openingTime) {
  start = openingTime.slice(0, 10);
}
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
start = iso(new Date());
export function statementStart(s = state) {
  const scope=budget(s);
  let first = '';
  for (const r of s.records) if (scope.record(r)&&r.bank && (!first || r.date < first)) first = r.date;
  for(const t of s.transfers||[])if(!t.manualMove&&scope.transfer(t))for(const r of [t.out,t.incoming])if(r&&(!first||r.date<first))first=r.date;
  return first;
}
export function historyStart(s = state) {
  // Manual transactions before the first statement must also remain reachable.
  const first = statementStart(s) || s.openingTime?.slice(0,10) || today();
  const scope=budget(s);
  return s.records.reduce((d,r)=>scope.record(r)&&r.date < d ? r.date : d, first);
}
const parse = (s) => new Date(s + 'T12:00:00');
const offset = (s, n) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
const dateText = (s, year = false) =>
  parse(s).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    ...(year ? { year: 'numeric' } : {}),
  });
const escapeText = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const num = (n) =>
  (n / 100).toLocaleString('ru-RU', { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 });
export let masked=false;
export function toggleMask(){masked=!masked;}
const money = (n) => masked?'••••':num(n) + ' ₽';
const compact = (n) => masked?'••••':Math.round(n / 100).toLocaleString('ru-RU');
const types = { expense: 'Расход', extra: 'Сверх бюджета', income: 'Доход', loan: 'Кредит' };
function horizon() {
  const n = new Date();
  return iso(new Date(n.getFullYear() + 51, 11, 31));
}
let end = horizon();
function renewHorizon() {
  end = horizon();
}
function monthEnd(month) {
  const d = parse(month.slice(0, 7) + '-01');
  return iso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}
function through() {
  const now = today();
  if (state.forecastMode==='fixed' && state.through && state.through >= now) return state.through;
  const d = parse(now);
  return iso(new Date(d.getFullYear(), d.getMonth() + 13, 0));
}

const today = () => iso(new Date());
const validDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && iso(parse(d)) === d;
const amountOk = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 100000000000;
const who = ['me','partner','shared',...Array.from({length:8},(_,i)=>'member'+(i+1))];
const state = {};
const people = () => ({ me: state.me || 'Я', partner: state.partner || 'Партнёр', shared: state.sharedName || 'Общее',...state.members });
const ownerOf = (r) => (who.includes(r.owner) ? r.owner : 'me');
const person = (r) => people()[ownerOf(r)];
const sumRows = (rows) => rows.reduce((s, r) => s + (r.value ?? r.fact), 0);
const monthLabel = (month) =>
  parse(month + '-01')
    .toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })
    .replace(' г.', '');
const mapping = {
  Еда: ['Продукты', 'Супермаркеты', 'Продуктовые магазины', 'Продукты питания'],
  Авто: ['Автомобиль', 'АЗС', 'Автоуслуги', 'Топливо', 'Заправки', 'Парковки', 'Бензин'],
  Рестораны: [
    'Кафе, рестораны, фастфуд',
    'Кафе',
    'Фастфуд',
    'Рестораны и кафе',
    'Доставка еды',
    'Ресторан',
  ],
  Транспорт: ['Такси и каршеринг', 'Общественный транспорт'],
  'Дом и связь': ['ЖКХ, связь, интернет', 'Жильё', 'Интернет', 'ЖКХ', 'Товары для дома', 'Бытовые услуги'],
  Здоровье: ['Аптеки', 'Медицина'],
  Питомцы: ['Зоотовары', 'Животные'],
  Развлечения: ['Хобби и развлечения', 'Кино и театр', 'Лотереи, казино и азартные игры'],
  Покупки: [
    'Маркетплейсы',
    'Одежда и обувь',
    'Электроника и бытовая техника',
    'Парфюмерия и косметика',
    'Товары для детей',
  ],
  Подписки: [],
  Прочее: [],
};
const aliases = new Map();
for (const [group, bankNames] of Object.entries(mapping)) {
  for (const label of [group, ...bankNames]) aliases.set(label.toLowerCase(), group);
}
function categoryOf(r) {
  if (r.category) return aliases.get(r.category.trim().toLowerCase()) || r.category.trim();
  if (r.type === 'loan') return r.name === 'Рассрочка' ? 'Рассрочка' : 'Кредиты';
  if (r.type === 'income') return r.name.includes('Зарплата') ? 'Зарплата' : 'Пополнения';
  return 'Прочее';
}
function accountTitle(a) {
  return (a.alias || a.source) + ' •• ' + a.mask+(a.currency&&a.alias&&a.alias!==a.currency?' · '+a.currency:'');
}
const sourceKey = (source, mask) => JSON.stringify([source.trim().toLowerCase(), mask]);
function setOwner(s, id, owner) {
  const account = s.accounts.find((a) => a.id === id);
  if (!account || !who.includes(owner)) throw Error('Проверьте счёт и владельца.');
  const card=s.cards?.find(c=>c.accountId===id);
  if(card&&card.owner!==owner){
    const same=x=>x.name===card.name&&x.owner===card.owner;
    for(const r of s.records)if(r.type==='loan'&&same(r)){r.owner=owner;r.ownerOverride=true;}
    for(const x of [...(s.contracts||[]),...(s.balances||[])])if(same(x))x.owner=owner;
    card.owner=owner;
  }
  account.owner = owner;
  for (const r of s.records) {
    if (r.accountId === id && !r.ownerOverride && r.type!=='loan') r.owner = owner;
  }
}
export {
  $,
  pad,
  parse,
  iso,
  offset,
  dateText,
  escapeText,
  num,
  money,
  compact,
  types,
  start,
  end,
  today,
  renewHorizon,
  through,
  monthEnd,
  validDate,
  amountOk,
  who,
  state,
  people,
  ownerOf,
  person,
  sumRows,
  monthLabel,
  mapping,
  categoryOf,
  accountTitle,
  sourceKey,
  setOwner,
};
