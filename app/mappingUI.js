import { $, escapeText as esc, state, money } from './core.js';
import { form, field, select } from './controls.js';
import { parseCSV, fields, convertRows } from './mapping.js';
import {namedStatement,chooseNamed} from './namedStatement.js';
import { workbook, originalRows } from './xlsx.js';
import { persist } from './storage.js';

const input = (key, v = '', max = 120) =>
  '<input name="' + key + '" maxlength="' + max + '" value="' + esc(v) + '">';
const names = {
  date: /^дата|^date/i,
  sum: /сумма|amount|дебет|debit/i,
  description: /описание|магазин|description|merchant/i,
  category: /категор|category/i,
  interest: /^(сумма процентов|проценты по кредиту|interest)$/i,
  principal: /^(основной долг|погашение основного долга|principal)$/i,
  account: /карта|номер карт|номер сч|account|card/i,
  reference: /^(?:id операции|идентификатор операции|transaction id|operation id)$/i,
  status: /статус|состояние|status/i,
  direction: /тип операции|^type/i,
  currency: /^(валюта( сч[её]та)?|account currency|currency)$/i,
  rate:/^(курс( операции)?|exchange rate|rate)$/i,
};
const read = (n) => form.elements.namedItem(n)?.value.trim() || '';
export function setupMapping(source, display) {
  const host = $('mapping'),
    fileInput = $('statement'),
    preview = $('preview');
  let book,
    raw,
    rows = [],
    file,
    version = 0;
  let suggestedSource=false;
  source.addEventListener('input',()=>{
    suggestedSource=false;
    source.setCustomValidity('');
  });
  function suggestSource(name){
    if(source.value.trim()&&!suggestedSource)return;
    source.value=name;
    source.setCustomValidity('');
    suggestedSource=true;
  }
  function invalidate() {
    source.oninput = null;
    preview.replaceChildren();
    $('mapInfo').textContent = '';
  }
  function menu() {
    const selected = read('template');
    $('templateMenu').innerHTML = field(
      'Шаблон',
      select(
        'template',
        {
          default: 'Автоопределение XLSX',
          custom: '＋ Настроить столбцы',
          ...Object.fromEntries(state.templates.map((t, i) => ['t' + i, t.name])),
        },
        selected || 'default',
      ),
    );
    form.elements.template.onchange = () => {
      load();
    };
  }
  menu();
  const template = () => state.templates[Number(read('template').slice(1))];
  fileInput.onchange = async () => {
    const token = ++version;
    invalidate();
    host.innerHTML = '';
    book = null;
    raw = null;
    file = fileInput.files[0];
    if (!file) return;
    try {
      if (file.size > 25000000) throw Error('Размер файла превышает 25 МБ.');
      if (/\.xlsx$/i.test(file.name)) {
        const doc = await workbook(file);
        if (token !== version) return;
        book = doc;
      } else if (/\.(csv|txt|tsv)$/i.test(file.name)) {
        const bytes = await file.arrayBuffer();
        if (token !== version) return;
        try {
          raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch {
          raw = new TextDecoder('windows-1251').decode(bytes);
        }
        if (read('template') === 'default') form.elements.template.value = 'custom';
      } else throw Error('Выберите XLSX или CSV.');
      await load();
    } catch (err) {
      $('mapInfo').textContent = err.message;
    }
  };
  async function load() {
    invalidate();
    host.oninput=null;
    host.innerHTML = '';
    const preset = template();
    if(preset){
      source.value=preset.source;
      source.setCustomValidity('');
      suggestedSource=true;
    }else if(suggestedSource)suggestSource('');
    if (!file || (!book && raw === null)) return;
    const token = ++version;
    try {
      rows = book
        ? await book.read(Number(preset?.sheet || 0))
        : parseCSV(raw, preset?.sep === 'tab' ? '\t' : preset?.sep || 'auto');
      if (token !== version || !host.isConnected) return;
      if (read('template') === 'default') {
        const named=namedStatement(rows);
        if(named){
          suggestSource('Т-Банк');
          chooseNamed(named,state,source,host,preview,display);
          return;
        }
        try {
          const original=originalRows(rows);
          suggestSource('Сбер');
          display(original);
          return;
        } catch {
          form.elements.template.value = 'custom';
        }
      }
      customize(preset);
    } catch (err) {
      $('mapInfo').textContent = 'Не удалось прочитать лист. ' + err.message;
    }
  }
  function customize(t = {}) {
    host.innerHTML =
      '<div class="loanFields">' +
      field('Название шаблона', input('profileName', t.name, 60)) +
      field(
        'Строка заголовков · 0 без них',
        '<input type="number" name="header" min="0" max="500" value="' + Number(t.header ?? 1) + '">',
      ) +
      (book
        ? field(
            'Лист Excel',
            select(
              'sheet',
              Object.fromEntries(book.sheets.map((v, i) => [i, 'Лист ' + (i + 1)])),
              String(t.sheet || 0),
            ),
          )
        : field(
            'Разделитель CSV',
            select(
              'sep',
              {
                auto: 'Авто',
                ';': 'Точка с запятой',
                ',': 'Запятая',
                tab: 'Табуляция',
                '|': 'Вертикальная черта',
              },
              t.sep || 'auto',
            ),
          )) +
      field(
        'Формат даты',
        select('order', { dmy: 'День, месяц, год / ISO', mdy: 'Месяц, день, год / ISO' }, t.order || 'dmy'),
      ) +
      '</div><div id="mapFields"></div>' +
      field(
        'Как отличить расход',
        select(
          'mode',
          {
            signed: 'Минус — расход, плюс — доход',
            reverse: 'Плюс — расход, минус — доход',
            expense: 'Все строки — расходы',
            income: 'Все строки — доходы',
            split: 'Списание и зачисление отдельно',
            type: 'Значение в столбце типа',
          },
          t.mode || 'signed',
        ),
      ) +
      '<div class="loanFields">' +
      field('Окончание счёта, если нет столбца', input('mask', t.mask, 6)) +
      field('Допустимые статусы через ;', input('allowed', t.allowed)) +
      field('Значения расхода через ;', input('debit', t.debit || 'Расход;Расходы;Debit')) +
      field('Значения дохода через ;', input('income', t.income || 'Доход;Доходы;Credit')) +
      '</div>' +
      field(
        'Пропустить категории и типы через ;',
        input('exclude', t.exclude ?? ''),
      ) +
      (/перевод|кредит|transfer|погаш/i.test(t.exclude||'')?'<p>Этот шаблон исключает часть переводов или платежей. Чтобы распознавать их, уберите исключения из списка выше. <button type="button" id="allowMoves">Включить переводы и погашения</button></p>':'')+
      '<p>Выберите сумму и валюту счёта. Без столбца валюты используется RUB. Курс — рублей за единицу на дату операции. Если столбца курса нет, укажите общий курс при проверке. Если указан столбец статуса, известные статусы отмены, отказа и ожидания исключаются. Укажите допустимые статусы для своего банка. Строки без времени относятся к 00:00. Для повторных выписок укажите ID операции, если он есть.</p>' +
      '<div class="loanTools"><button type="button" class="primary" id="mapTest">Проверить строки</button><button type="button" id="saveMap">Сохранить шаблон</button>' +
      (t.name ? '<button type="button" class="danger" id="deleteMap">Удалить шаблон</button>' : '') +
      '</div>';
    if($('allowMoves'))$('allowMoves').onclick=()=>{
      form.elements.exclude.value=read('exclude').split(';').filter(x=>!/перевод|кредит|transfer|погаш/i.test(x)).join(';');
      $('allowMoves').parentElement.hidden=true;
      invalidate();
    };
    function columns(useSaved) {
      invalidate();
      const number = Number(read('header')),
        header = rows[number - 1] || {},
        sample = rows[number] || {};
      const cols = [...new Set([...Object.keys(header), ...Object.keys(sample)])];
      const options = {
        '': 'Не использовать',
        ...Object.fromEntries(
          cols.map((c) => [
            c,
            c + ' · ' + String(header[c] || '').slice(0, 40) + '  ' + String(sample[c] || '').slice(0, 25),
          ]),
        ),
      };
      let mismatch = false;
      $('mapFields').innerHTML =
        '<h3>Поля и пример первой операции</h3><div class="loanFields">' +
        Object.entries(fields)
          .map(([k, label]) => {
            const preferred=k==='currency'?/^(валюта сч[её]та|account currency)$/i:k==='sum'?/^(сумма в валюте сч[её]та|account amount)$/i:null;
            let key = (preferred&&cols.find(c=>preferred.test(header[c])))||cols.find((c) => names[k]?.test(header[c] || '')) || '';
            if (useSaved && t.map) {
              key = t.map[k] || '';
              if (key && number && t.headers[k] !== header[key]) {
                const same = cols.filter((c) => t.headers[k] === header[c]);
                if (same.length === 1) key = same[0];
                else {
                  key = '';
                  mismatch = true;
                }
              }
            }
            return field(label, select('map_' + k, options, key));
          })
          .join('') +
        '</div>';
      if (mismatch) $('mapInfo').textContent = 'Заголовки изменились. Проверьте незаполненные поля.';
    }
    columns(true);
    host.oninput = invalidate;
    source.oninput = invalidate;
    host.onchange = async (e) => {
      invalidate();
      if (['header', 'sheet', 'sep'].includes(e.target.name)) {
        try {
          rows = book
            ? await book.read(Number(read('sheet')))
            : parseCSV(raw, read('sep') === 'tab' ? '\t' : read('sep'));
          columns(false);
        } catch (err) {
          $('mapInfo').textContent = err.message;
        }
      }
    };
    const config = () => {
      const props = Object.fromEntries(
        ['sheet', 'header', 'sep', 'mode', 'order', 'mask', 'allowed', 'debit', 'income', 'exclude'].map(
          (k) => [k, read(k)],
        ),
      );
      const map = Object.fromEntries(Object.keys(fields).map((k) => [k, read('map_' + k)]));
      return {
        ...props,
        map,
        name: read('profileName'),
        source: source.value.trim(),
        headers: Object.fromEntries(
          Object.keys(fields).map((k) => [k, rows[Number(props.header) - 1]?.[map[k]] || '']),
        ),
      };
    };
    function test() {
      invalidate();
      try {
        const cfg = config();
        if(!cfg.source){
          source.setCustomValidity('Укажите название банка или другой источник.');
          source.reportValidity();
          return;
        }
        if (
          !read('header') ||
          !form.elements.header.validity.valid ||
          +cfg.header >= rows.length
        )
          throw Error('Проверьте номер строки заголовков.');
        const result = convertRows(rows.slice(+cfg.header), cfg);
        if (!result.purchases.length) throw Error('После фильтров нет операций.');
        display(result);
        const out = result.purchases.filter((r) => r.type === 'expense').reduce((n, r) => n + r.fact, 0);
        const inc = result.purchases.filter((r) => r.type === 'income').reduce((n, r) => n + r.fact, 0);
        $('mapInfo').textContent = 'По файлу · списано ' + money(out) + ' · зачислено ' + money(inc);
        if(!cfg.name||document.activeElement?.id==='mapTest')preview.scrollIntoView({block:'start'});
        return cfg;
      } catch (err) {
        $('mapInfo').textContent = err.message;
      }
    }
    $('mapTest').onclick = test;
    $('saveMap').onclick = async () => {
      const cfg = test();
      if (!cfg) return;
      if (!cfg.name) {
        $('mapInfo').textContent = 'Задайте название шаблона.';
        return;
      }
      const idx = state.templates.findIndex((p) => p.name === cfg.name);
      if (idx >= 0 && !confirm('Заменить шаблон «' + cfg.name + '»?')) return;
      state.templates[idx < 0 ? state.templates.length : idx] = cfg;
      try {
        await persist();
        menu();
        form.elements.template.value = 't' + state.templates.findIndex((p) => p.name === cfg.name);
        await load();
        $('mapInfo').textContent = 'Шаблон сохранён. Проверьте строки перед добавлением.';
      } catch (err) {
        $('mapInfo').textContent = err.message;
      }
    };
    if ($('deleteMap'))
      $('deleteMap').onclick = async () => {
        if (!confirm('Удалить только этот шаблон?')) return;
        state.templates.splice(Number(read('template').slice(1)), 1);
        try {
          await persist();
          menu();
          form.elements.template.value = 'custom';
          await load();
        } catch (e) {
          $('mapInfo').textContent = e.message;
        }
      };
  }
}
