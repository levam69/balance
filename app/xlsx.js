import { iso, parse, pad, amountOk } from './core.js';
export const MAX_ROWS=20000, MAX_COLUMNS=256, MAX_CELLS=300000, MAX_TEXT=8192;
const limitMessage='Слишком большая таблица. Разделите выписку на несколько файлов.';
export async function workbook(file) {
  if (!file.name.toLowerCase().endsWith('.xlsx') || file.size > 25 * 1024 * 1024)
    throw Error('Выберите выписку XLSX до 25 МБ.');
  const bytes = new Uint8Array(await file.arrayBuffer()),
    view = new DataView(bytes.buffer);
  const word = (p) => view.getUint16(p, true),
    dword = (p) => view.getUint32(p, true);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let footer = bytes.length - 22;
  while (footer >= 0 && footer >= bytes.length - 65557 && dword(footer) !== 0x06054b50) footer--;
  if (footer < 0 || footer < bytes.length - 65557) throw Error('Файл повреждён или защищён паролем.');
  const parts = new Map();
  let p = dword(footer + 16), expanded=0;
  if(word(footer+10)>2048||p+dword(footer+12)!==footer)throw Error('Проверьте структуру архива Excel.');
  for (let i = 0; i < word(footer + 10); i++) {
    if (p+46>footer||dword(p) !== 0x02014b50) throw Error('Повреждён архив Excel.');
    const len = word(p + 28);
    expanded+=dword(p+24);
    if(expanded>64000000||len>1024)throw Error(limitMessage);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + len));
    if(parts.has(name)||word(p+8)&1) throw Error('Повторяющийся или зашифрованный компонент Excel.');
    parts.set(name, {
      pos: dword(p + 42),
      size: dword(p + 20),
      length: dword(p + 24),
      method: word(p + 10),
    });
    p += 46 + len + word(p + 30) + word(p + 32);
  }
  async function xml(name) {
    const part = parts.get(name);
    if (!part) throw Error('Не найдена таблица операций.');
    const { pos, size, length, method } = part;
    const head = pos + 30 + word(pos + 26) + word(pos + 28);
    if (dword(pos) !== 0x04034b50 || length > 16000000 || head + size > dword(footer+16) ||
        method!==word(pos+8) || (method===0&&size!==length))
      throw Error('Проверьте размер и формат таблицы.');
    let content = bytes.subarray(head, head + size);
    if (method === 8) {
      const reader = new Blob([content])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'))
        .getReader();
      content = new Uint8Array(length);
      let index = 0;
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        if(index+chunk.value.length>length){await reader.cancel();throw Error('Неверный размер листа.');}
        content.set(chunk.value, index);
        index += chunk.value.length;
      }
      if (index !== length) throw Error('Архив повреждён.');
    } else if (method !== 0) throw Error('Формат сжатия не поддерживается.');
    const raw = decoder.decode(content);
    if (/<!DOCTYPE|<!ENTITY/i.test(raw)) throw Error('Недопустимый формат XML.');
    let tags=0;
    for(let i=0;i<raw.length;i++)if(raw[i]==='<'&&++tags>1400000)throw Error(limitMessage);
    const doc = new DOMParser().parseFromString(raw, 'application/xml');
    if (doc.querySelector('parsererror')) throw Error('Ошибка чтения листа.');
    return doc;
  }
  const strings=[];
  if(parts.has('xl/sharedStrings.xml'))for(const el of (await xml('xl/sharedStrings.xml')).querySelectorAll('si')){
    if(strings.length>=MAX_CELLS||el.textContent.length>MAX_TEXT)throw Error(limitMessage);
    strings.push(el.textContent);
  }
  const sheets = [...parts.keys()]
    .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!sheets.length) throw Error('Нет листов Excel.');
  return {
    sheets,
    async read(index = 0) {
      const sheet = await xml(sheets[index]);
      const result = [];
      const rows=sheet.querySelectorAll('row');
      if(rows.length>MAX_ROWS)throw Error(limitMessage);
      let totalCells=0,chars=0;
      for (const row of rows) {
        const cols = {};
        const cells=row.querySelectorAll('c');
        totalCells+=cells.length;
        if(cells.length>MAX_COLUMNS||totalCells>MAX_CELLS)throw Error(limitMessage);
        for (const cell of cells) {
          const ref = /^([A-Z]{1,3})\d+$/.exec(cell.getAttribute('r'))?.[1];
          if(!ref||Object.hasOwn(cols,ref))throw Error('Проверьте адреса ячеек Excel.');
          const kind = cell.getAttribute('t');
          const raw = cell.querySelector('v')?.textContent ?? '';
          if(kind==='s'&&(!/^\d+$/.test(raw)||+raw>=strings.length))throw Error('Нет текста ячейки Excel.');
          cols[ref] = String(
            kind === 's'
              ? (strings[Number(raw)] ?? '')
              : kind === 'inlineStr'
                ? (cell.querySelector('is')?.textContent ?? '')
                : raw,
          ).trim();
          chars+=cols[ref].length;
          if(cols[ref].length>MAX_TEXT||chars>25000000)throw Error(limitMessage);
        }
        if (Object.values(cols).some(Boolean)) result.push(cols);
      }
      return result;
    },
  };
}
export function originalRows(result) {
  result = result.slice();
  const titles = [
    'Дата',
    'Тип операции',
    'Категория',
    'Сумма в рублях',
    'Описание',
    'Состояние',
    'Номер счета/карты списания',
  ];
  const head = result.shift();
  const keys = titles.map((t) =>
    Object.keys(head || {}).find((k) => head[k].toLowerCase().replaceAll('ё', 'е') === t.toLowerCase()),
  );
  const recipient=Object.keys(head||{}).find(k=>/^номер счета\/карты (зачисления|пополнения|получателя)$/.test(head[k].trim().toLowerCase().replaceAll('ё','е')));
  if (keys.slice(0,6).includes(undefined) || (!keys[6]&&!recipient)|| !result.length)
    throw Error('Заголовки не совпали с шаблоном. Выберите «Настроить столбцы».');
  const purchases = [];
  let excluded = 0;
  for (const row of result) {
    const [stamp, kind, category, value, name, status, source] = keys.map((k) => row[k] || '');
    const account=kind.startsWith('Доход')&&recipient ? row[recipient]||source : source;
    if (!['Расходы','Доходы','Расход','Доход'].includes(kind) || status !== 'Активная') {
      excluded++;
      continue;
    }
    const amount = Number(value.replace(/\s/g, '').replace(',', '.'));
    if (!value || !stamp || !category || !Number.isFinite(amount) || amount < 0)
      throw Error('Проверьте дату и сумму в строке ' + stamp);
    if (!amount) {
      excluded++;
      continue;
    }
    const digits = account.replace(/\D/g, '');
    if (!digits) throw Error('Не указан счёт операции за ' + stamp + '. Проверьте столбец счёта.');
    const fact = Math.round(amount * 100);
    if (!amountOk(fact)||!fact||name.length>500) throw Error('Проверьте сумму и описание в строке ' + stamp);
    purchases.push({
      posted: bankDate(stamp),
      type: kind.startsWith('Доход') ? 'income' : 'expense',
      review: ['Переводы людям','Кредиты'].includes(category),
      category: category.slice(0, 90),
      fact,
      merchant: name,
      mask: digits.slice(-6),
    });
  }
  return { purchases, excluded };
}
export function bankDate(stamp) {
  if (/^\d{5}(\.\d+)?$/.test(stamp))
    return new Date(Math.round(Number(stamp) * 1440) * 60000 - 2209161600000).toISOString().slice(0, 16);
  const match = stamp
    .toLowerCase()
    .match(/^(\d{1,2})[.\s]+([а-яё]+|\d{1,2})[.\s]+(\d{4})[г.,\s]*(?:(\d{1,2}):(\d{2})(?::[0-5]\d)?)?$/u);
  if (!match) throw Error('Не удалось прочитать дату ' + stamp);
  const [, d, m, y, h='0', min='00'] = match;
  const month =
    Number(m) ||
    ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'].indexOf(
      m.slice(0, 3),
    ) + 1;
  const date = y + '-' + pad(month) + '-' + pad(d);
  if (iso(parse(date)) !== date || +h > 23 || +min > 59) throw Error('Некорректная дата операции.');
  return date + 'T' + pad(h) + ':' + min;
}
