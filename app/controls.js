import { $, escapeText, start, end, people, ownerOf } from './core.js';
const field = (label, control) => '<label>' + label + control + '</label>';
const cashField = (name, amount, required = true) =>
  '<input type="number" step="0.01" min="0" max="1000000000" inputmode="decimal" name="' +
  name +
  '" value="' +
  (amount == null ? '' : amount / 100) +
  '" ' +
  (required ? 'required' : '') +
  '>';
const dateField = (name, date, min = start, max = end) =>
  '<input type="date" name="' +
  name +
  '" required min="' +
  min +
  '" max="' +
  max +
  '" value="' +
  date +
  '">';
const labels = {
  ownerFilter: 'Владелец',
  loansFilter: 'Учёт кредитов',
  historyMode: 'Тип операций',
  catFilter: 'Категория операций',
  groupOwner: 'Владелец выбранных счетов',
};
function accessibleName(name) {
  const label =
    labels[name] || (/^assign\d+$/.test(name) ? 'Владелец счёта ' + (Number(name.slice(6)) + 1) : '');
  return label ? ' aria-label="' + label + '"' : '';
}
const select = (name, options, current) =>
  '<select' +
  accessibleName(name) +
  ' name="' +
  name +
  '">' +
  Object.entries(options)
    .map(
      ([v, t]) =>
        '<option value="' +
        escapeText(v) +
        '" ' +
        (current === v ? 'selected' : '') +
        '>' +
        escapeText(t) +
        '</option>',
    )
    .join('') +
  '</select>';
const whoField = (r) => field('Для кого', select('owner', people(), ownerOf(r)));
const cents = (v) => Math.round(Number(v) * 100);
const form = $('form'),
  modal = $('modal');
function card(title, value, sub, bad = false) {
  return (
    '<div class="card"><small>' +
    title +
    '</small><strong class="' +
    (bad ? 'warn' : '') +
    '">' +
    value +
    '</strong><small>' +
    sub +
    '</small></div>'
  );
}

export { $, field, cashField, dateField, select, whoField, cents, form, modal, card };

const palette = [
  '#14967d',
  '#8291df',
  '#e69632',
  '#d58196',
  '#dc6677',
  '#3899c4',
  '#9d704b',
  '#639042',
  '#8c9bbb',
  '#29518a',
  '#0f766e',
  '#c94a26',
  '#ae5a9e',
  '#ccac28',
  '#525872',
  '#548cab',
  '#bd4d65',
  '#216f3f',
  '#7c52a8',
  '#835838',
];
const categoryColors = new Map();
export function categoryColor(label) {
  if (!categoryColors.has(label)) {
    const i = categoryColors.size;
    categoryColors.set(label, palette[i] || 'hsl(' + ((i * 137) % 360) + ' 54% 46%)');
  }
  return categoryColors.get(label);
}

export function categoryGradient(parts,total) {
  if (!total) return 'var(--soft)';
  let cursor=0;
  const segments=parts.map(([category,value])=>{
    const start=cursor;
    cursor+=100*value/total;
    return categoryColor(category)+' '+start+'% '+cursor+'%';
  });
  return 'conic-gradient('+segments.join(',')+')';
}
