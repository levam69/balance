import {currencyCode} from './currency.js';
import {rubles} from './fx.js';
import { bankDate, MAX_ROWS, MAX_COLUMNS, MAX_CELLS, MAX_TEXT } from './xlsx.js';
import { validDate, pad, amountOk } from './core.js';
export function parseCSV(raw, separator = 'auto') {
  if(raw.length>25000000)throw Error('Размер файла превышает 25 МБ.');
  if (separator === 'auto') {
    const first = raw.slice(0,65536).split(/\r?\n/,20);
    const score=(c)=>{
      let n=0,quoted=false;
      for(const line of first)for(const ch of line){
        if(ch==='"')quoted=!quoted;
        if(!quoted&&ch===c)n++;
      }
      return n;
    };
    separator = [';', ',', '\t', '|']
      .map((c) => [c, score(c)])
      .sort((a, b) => b[1] - a[1])[0][0];
  }
  const rows = [];
  let col=0,cells=0,quoted = false,
    cell = '',
    row = {};
  function push() {
    if(++col>MAX_COLUMNS||++cells>MAX_CELLS||rows.length>=MAX_ROWS&&cell.trim())
      throw Error('Слишком большая таблица. Разделите выписку на несколько файлов.');
    row['C' + col] = cell.trim();
    cell = '';
  }
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === '"') {
      if (quoted && raw[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && c === separator) push();
    else if (!quoted && (c === '\n' || c === '\r')) {
      push();
      if (Object.values(row).some(Boolean)) rows.push(row);
      row = {};
      col=0;
      if (c === '\r' && raw[i + 1] === '\n') i++;
    } else cell += c;
    if(cell.length>MAX_TEXT)throw Error('Слишком длинное значение в CSV.');
  }
  if (quoted) throw Error('Незакрытые кавычки в CSV.');
  push();
  if (Object.values(row).some(Boolean)) rows.push(row);
  return rows;
}
function stamp(raw, order) {
  if (/^\d{5}(\.\d+)?$/.test(raw)) return bankDate(raw);
  const m = raw.match(
    /^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})(?:[ T,]+(\d\d?):(\d\d)(?::\d\d(?:\.\d+)?)?)?Z?$/,
  );
  if (!m) return bankDate(raw);
  const [, a, b, c, h = '0', min = '0'] = m;
  const [y, mo, d] = a.length === 4 ? [a, b, c] : [c, order === 'mdy' ? a : b, order === 'mdy' ? b : a];
  const date = (y.length === 2 ? '20' + y : y) + '-' + pad(+mo) + '-' + pad(+d);
  if (!validDate(date) || +h > 23 || +min > 59) throw Error('Непонятная дата.');
  return date + 'T' + pad(+h) + ':' + pad(+min);
}
function amount(s) {
  if (!s) return 0;
  let v = s
    .replace(/\s|₽|руб\.?|RUB/gi, '')
    .replace(/−/g, '-')
    .replace(/^\((.*)\)$/, '-$1');
  if (v.includes('.') && v.includes(',')) {
    const sep = v.lastIndexOf('.') > v.lastIndexOf(',') ? ',' : '.';
    v = v.replaceAll(sep, '');
  }
  v = v.replace(',', '.');
  if (!/^[+-]?\d+(?:\.\d{1,2})?$/.test(v)) throw Error('Нужна сумма с точностью до двух знаков после запятой.');
  const result = Math.round(Number(v) * 100);
  if (!amountOk(Math.abs(result))) throw Error('Слишком большая сумма.');
  return result;
}
const norm = (v) =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replaceAll('ё', 'е');
const has = (csv, value) => (csv||'').split(';').map(norm).filter(Boolean).includes(norm(value));
export const fields = {
  date: 'Дата операции',
  time: 'Время отдельно',
  sum: 'Сумма / списание',
  credit: 'Зачисление отдельно',
  description: 'Описание / магазин',
  category: 'Категория',
  account: 'Счёт или карта',
  direction: 'Тип операции',
  status: 'Статус',
  currency: 'Валюта счёта',
  rate:'Курс операции, ₽ за единицу',
  reference: 'ID операции',
  interest: 'Из платежа в проценты, ₽',
  principal: 'Из платежа в основной долг, ₽',
  comment: 'Комментарий',
};
export function convertRows(rows, profile) {
  const { map, mode } = profile;
  const selected = Object.values(map).filter(Boolean);
  if (new Set(selected).size !== selected.length) throw Error('Один столбец назначен нескольким полям.');
  if (
    !map.date ||
    !map.sum ||
    (!map.account && !/^\d{1,6}$/.test(profile.mask)) ||
    (mode === 'split' && !map.credit) ||
    (mode === 'type' && (!map.direction || !profile.debit))
  )
    throw Error(
      'Выберите дату, сумму и счёт или введите окончание карты. Проверьте способ определения расхода.',
    );
  const purchases = [],
    errors = [];
  let excluded = 0;
  for (const [i, row] of rows.entries()) {
    const get = (k) => String(row[map[k]] ?? '').trim();
    try {
      if (map.status && (/^(?:отмен|отклон|ошиб|неуспеш|аннулир|не провед|в обработке|ожидан|заблокир|cancel|declin|fail|reject|pending|revers|error|void)/.test(norm(get('status'))) ||
          profile.allowed && !has(profile.allowed, get('status')))) {
        excluded++;
        continue;
      }
      if (has(profile.exclude, get('category')) || has(profile.exclude, get('direction'))) {
        excluded++;
        continue;
      }
      const currency=map.currency?currencyCode(get('currency')):'RUB';
      const rate=get('rate').replace(/\s/g,'').replace(',','.');
      if(rate&&currency!=='RUB')rubles(100,rate);
      let value = amount(get('sum')),
        type = 'expense';
      if (mode === 'split') {
        const credit = amount(get('credit'));
        if (credit && value) throw Error('Заполнены обе суммы.');
        if (credit) {
          value = credit;
          type = 'income';
        }
      } else if (mode === 'type') {
        if (has(profile.income, get('direction'))) type = 'income';
        else if (!has(profile.debit, get('direction'))) throw Error('Неизвестный тип операции.');
      } else if ((mode === 'signed' && value > 0) || (mode === 'reverse' && value < 0) || mode === 'income')
        type = 'income';
      if (!value) {
        excluded++;
        continue;
      }
      if(get('reference').length>200)throw Error('Слишком длинный идентификатор операции.');
      const mask = (map.account ? get('account') : profile.mask).replace(/\D/g, '').slice(-6);
      if (!mask) throw Error('Не указан счёт.');
      let when = get('date');
      if (get('time')) {
        let clock = get('time');
        if (/^0(?:\.\d+)?$/.test(clock)) {
          const minutes = Math.floor(Number(clock) * 1440 + 0.000001);
          clock = pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
        }
        if (/^\d{5}(\.\d+)?$/.test(when)) when = bankDate(when).slice(0, 10);
        when += ' ' + clock;
      }
      const posted = stamp(when, profile.order);
      const merchant =
        get('description') || get('category') || (type === 'income' ? 'Пополнение' : 'Покупка');
      if (merchant.length > 500) throw Error('Слишком длинное описание.');
      const interest = get('interest') ? Math.abs(amount(get('interest'))) : null;
      const principal = get('principal') ? Math.abs(amount(get('principal'))) : null;
      const fact = Math.abs(value);
      if(interest>fact||principal>fact||((interest||principal)&&interest!=null&&principal!=null&&interest+principal!==fact))
        throw Error('Проценты и основной долг не совпадают с суммой платежа.');
      const split=interest||principal||((interest===0||principal===0)&&/погаш|кредит/i.test(merchant));
      purchases.push({
        ...(currency!=='RUB'?{currency,...(rate?{rate}:{})}:{}),
        ...(split?{interestPart:interest??(fact-principal)}:{}),
        type,
        posted,
        mask,
        merchant,
        category: (get('category') || (type === 'income' ? 'Пополнения' : 'Прочее')).slice(0, 90),
        fact: Math.abs(value),
        comment: get('comment').slice(0, 800),
        reference: get('reference').slice(0, 200),
      });
    } catch (err) {
      errors.push('Строка ' + (i + Number(profile.header) + 1) + '. ' + err.message);
    }
  }
  if (errors.length)
    throw Error(errors.slice(0, 3).join(' ') + ' Ошибок — ' + errors.length + '. Загрузка отменена.');
  return { purchases, excluded };
}
