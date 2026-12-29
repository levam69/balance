import { $, escapeText, start, end, people, ownerOf } from './core.js';
const field = (label, control) => '<label>' + label + control + '</label>';
const cashField = (name, amount, required = true) =>
  '<input type="text" class="cashInput" min="0" max="1000000000" inputmode="decimal" name="' +
  name +
  '" value="' +
  (amount == null ? '' : groupMoney(String(amount / 100))) +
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
export function rawMoney(value) {
  return String(value??'').replace(/\s/g,'').replace(',','.');
}
export function groupMoney(value) {
  const [whole,fraction]=value.split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+(fraction==null?'':','+fraction);
}
const cents = (v) => Math.round(Number(rawMoney(v)) * 100);
export function setCash(el,amount) {
  el.value=amount==null?'':String(amount/100);
  formatCash(el);
}
function formatCash(el) {
  const raw=rawMoney(el.value);
  const valid=/^-?\d+(?:\.\d{0,2})?$/.test(raw);
  el.setCustomValidity(!el.value||valid&&Number(raw)>=Number(el.min)&&Number(raw)<=Number(el.max)
    ?'':'Проверьте сумму и укажите не больше двух знаков после запятой.');
  if(valid&&raw.length<=16)groupInput(el,raw);
}
function groupInput(el,raw){
  const before=rawMoney(el.value.slice(0,el.selectionStart)).length;
  const formatted=groupMoney(raw);
  if(el.value===formatted)return;
  el.value=formatted;
  let pos=0;
  while(pos<formatted.length&&rawMoney(formatted.slice(0,pos)).length<before)pos++;
  el.setSelectionRange(pos,pos);
}

const form = $('form'),
  modal = $('modal');
if(form?.addEventListener){
  form.addEventListener('input',({target})=>{
    if(target.classList.contains('cashInput'))formatCash(target);
    if(target.classList.contains('unitInput')){
      const raw=rawMoney(target.value);
      if(/^\d{1,12}(?:\.\d{0,8})?$/.test(raw))groupInput(target,raw);
    }
  });
  form.addEventListener('formdata',({formData})=>{
    for(const input of form.querySelectorAll('.cashInput:enabled')){
      if(formData.has(input.name))formData.set(input.name,rawMoney(input.value));
    }
  });
  form.addEventListener('beforeinput',e=>{
    const el=e.target;
    if(!el.matches('.cashInput,.unitInput')||el.selectionStart!==el.selectionEnd)return;
    const pos=el.selectionStart;
    if(e.inputType==='deleteContentBackward'&&el.value[pos-1]==='\u00a0')el.setSelectionRange(pos-1,pos-1);
    if(e.inputType==='deleteContentForward'&&el.value[pos]==='\u00a0')el.setSelectionRange(pos+1,pos+1);
  });
  form.addEventListener('keydown',e=>{
    const el=e.target;
    if(!el.classList.contains('cashInput')||!['ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();
    const n=cents(el.value);
    if(!Number.isFinite(n))return;
    const step=e.altKey?1:e.shiftKey?10000:100;
    el.value=Math.max(Number(el.min),Math.min(Number(el.max),(n+(e.key==='ArrowUp'?step:-step))/100));
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
}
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
