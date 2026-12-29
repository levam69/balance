import {cashAccounts,payoutSchedule} from './depositPayouts.js';
import {budget} from './budget.js';
import { $, escapeText as esc, today, dateText, money, state, start, person } from './core.js';
import { form, field, select, setCash,cashField, dateField, whoField, cents, modal, card } from './controls.js';
import { validateDeposit, estimate, simulateTopUps } from './savings.js';
import { monthlyDate } from './schedule.js';
import { run } from './finance.js';

const row = (label, n) =>
  '<div class="row"><small>' + label + '</small><strong>' + money(n) + '</strong></div>';
const status = (d) =>
  d.closed
    ? 'Закрыт'
    : d.planned || d.open > today()
      ? 'Запланирован'
      : d.due <= today()
        ? 'Проверить возврат'
        : 'Открыт';
export function savingLine({ index, kind, date, gain }) {
  const d = state.deposits[index];
  if(kind==='monthly'||kind==='compound'){
    const payable=kind==='monthly'&&date<=today()&&date>=start;
    return '<button class="line" data-action="'+(payable?'depositInterest':'saving')+'" data-id="'+index+'" data-date="'+date+'"><div>'+
      esc(d.name)+'<small>'+(payable?'Подтвердить проценты':kind==='monthly'?'Ожидается на счёт':'Капитализация на вкладе')+
      '</small></div><b>≈ '+money(gain)+'</b></button>';
  }
  const text = {
    open: d.planned ? 'План перевода на вклад' : 'Перевод на вклад',
    paid: d.mode==='monthly'?'Возврат вклада':'Возврат с процентами',
    due: 'Срок возврата · ожидается',
  }[kind];
  const value = kind === 'open' ? d.principal : kind === 'paid' ? d.paid : estimate(d).balance;
  return (
    '<button class="line" data-action="saving" data-id="' +
    index +
    '"><div>' +
    esc(d.name) +
    '<small>' +
    text +
    '</small></div><b class="' +
    (kind === 'paid' ? 'plus' : 'loan') +
    '">' +
    (kind === 'open' ? '−' : kind === 'paid' ? '+' : '≈ ') +
    money(value) +
    '</b></button>'
  );
}
const methods = { end: 'В конце срока вместе со вкладом', compound: 'На вклад каждый месяц', monthly: 'На счёт каждый месяц' };
const rateField = (name, value) => field('Ставка, % годовых',
  '<input required name="' + name + '" type="number" step="0.001" min="0" max="100" value="' + value + '">');
function simulator() {
  const inputs = [
    field('Начальная сумма, ₽', cashField('simBase',10000000)),
    field('Каждый месяц, ₽', cashField('simAdd',500000)),
    rateField('simRate',12),
    field('Срок, мес.', '<input name="simTerm" type="number" min="1" max="600" required value="12">'),
  ];
  return '<section class="pane depositCalc" id="depositCalc">' +
    '<div class="simInputs"><h2>Что дадут пополнения</h2>' +
    '<small id="simOrigin">Пример расчёта · суммы можно изменить</small>' +
    '<div class="depositGrid">' + inputs.join('') + '</div>' +
    '<details id="simDetails"><summary>Точные даты и проценты</summary>' +
    '<div class="depositGrid">' +
    field('Открытие',dateField('simOpen',today(),'1900-01-01')) +
    field('Возврат',dateField('simDue',monthlyDate(today(),12),'1900-01-01')) +
    '</div>' + field('Начисление', select('simMode',methods,'compound')) +
    '</details></div>' +
    '<div class="simOutput" id="simOutput" role="status"></div>' +
    '<small class="simNote">Оценка до налогов. Расчёт не создаёт вклад и не списывает деньги.</small></section>';
}
function wireSimulator() {
  const root = $('depositCalc');
  const input = k => root.querySelector('[name="sim'+k+'"]');
  const open = input('Open'), due = input('Due'), term = input('Term');
  const output = $('simOutput');
  function update(event) {
    if (event) $('simOrigin').textContent = 'Ваш расчёт';
    const changed = event?.target;
    if (changed === due) {
      term.value = '';
      term.required = false;
      term.placeholder = 'По датам';
    } else if (changed === term || (changed === open && term.value)) {
      term.required = true;
      if (open.value && term.value && term.validity.valid)
        due.value = monthlyDate(open.value, +term.value);
    }
    if (root.querySelector(':invalid') || (!term.value && term.required)) {
      output.textContent = 'Укажите суммы, ставку и срок от 1 до 600 месяцев или точную дату возврата.';
      return;
    }
    const deposit = {open:open.value,due:due.value,mode:input('Mode').value,
      principal:cents(input('Base').value),rate:Number(input('Rate').value)};
    try {
      const topUp = cents(input('Add').value);
      const result = simulateTopUps(deposit,topUp,today());
      const {gain, baseline, extra, balance, count, first, invested} = result;
      const comparison = (name, amount) =>
        '<div class="simCompare">' + row(name, amount) +
        '<progress aria-label="'+name+'" max="'+Math.max(gain,1)+'" value="'+amount+'"></progress></div>';
      output.innerHTML = '<small>Дополнительный доход за срок</small>' +
        '<strong class="plus">+' + money(extra) + '</strong>' +
        comparison('Проценты без пополнений',baseline) + comparison('С пополнениями',gain) +
        row('Всего внесено',invested) + row(deposit.mode==='monthly'?'Вклад и все выплаты':'К возврату · '+dateText(due.value,true),balance) +
        '<small>' + (count ? 'Первый взнос ' + dateText(first,true) + ' · всего ' +
          count + ' × ' + money(topUp) : topUp ? 'До возврата нет дат для пополнений.' : 'Пополнений нет.') +
        '</small>';
    } catch (error) { output.textContent = error.message; }
  }
  root.oninput = update;
  for (const button of $('savings').querySelectorAll('[data-model]')) {
    button.onclick = () => {
      const d = state.deposits[button.dataset.model];
      setCash(input('Base'),d.principal);
      input('Rate').value = d.rate;
      input('Mode').value = d.mode;
      open.value = d.open;
      due.value = d.due;
      $('simDetails').open = true;
      update({target:due});
      $('simOrigin').textContent = d.name + ' · будущие взносы';
      root.scrollIntoView({block:'center'});
      input('Add').focus({preventScroll:true});
      input('Add').select();
    };
  }
  update();
}
export function depositsPage(f) {
  const scope=budget(state);
  const records=new Map(state.records.map(r=>[r.id,r]));
  let earned=0,accruing=0;
  const list=[];
  state.deposits.forEach((d,i)=>{
    if(!scope.owned(d))return;
    const paid=Object.values(d.receipts||{}).reduce((sum,id)=>sum+(records.get(id)?.fact||0),0);
    const projection=estimate(d);
    const now=estimate(d,today());
    const pending=d.mode==='monthly'?now.rows.filter(r=>!r.complete||r.date>=start&&!d.receipts?.[r.date]).reduce((n,r)=>n+r.gain,0):now.gain-now.capitalized;
    if(!d.closed&&!d.planned&&d.open<=today())accruing+=pending;
    earned+=paid+(d.closed?d.paid-d.principal:0);
    list.push({d,i,projection,now,paid,pending});
  });
  list.sort((a,b)=>Number(!!a.d.closed)-Number(!!b.d.closed)||a.d.due.localeCompare(b.d.due));
  $('savings').innerHTML =
    '<div class="row intro"><h1>Вклады</h1><button class="primary" data-action="saving">＋ Добавить вклад</button></div>' +
    (list.length ? '<div class="cards">' +
    card('На вкладах',money(f.locked),f.capitalized?'В том числе капитализация ≈ '+money(f.capitalized):'Основная сумма') +
    card('Ожидает зачисления ≈',money(accruing),'Проценты вне баланса') +
    card('Получено',money(earned),'Доход по факту') +
    card('Доступные деньги', money(f.actual), 'Без вкладов', f.actual < 0) +
    '</div>' : '') +
    (list.length
      ? '<div class="loanCards">' +
        list
          .map(({ d,i,projection,now,paid,pending })=>{
            const monthly=d.mode==='monthly';
            const next=projection.rows.find(r=>r.date>today());
            const destination=monthly?cashAccounts(d.owner)[d.payoutAccount||'']:null;
            const value = d.closed ? d.paid : projection.balance;
            return (
              '<section class="vault"><button class="contract" data-action="saving" data-id="' +
              i +
              '"><div class="row"><h2>' +
              esc(d.name) +
              '</h2><span class="tag">' +
              status(d) +
              '</span></div><small>' +
              esc(person(d)) +
              ' · ' +
              d.rate +
              '% годовых · ' +
              esc(methods[d.mode])+(monthly?' · '+esc(destination):'') +
              '</small><div class="summary">' +
              row('Внесено',d.principal)+
              (d.closed?row('Итоговый доход',paid+value-d.principal):
                (d.mode==='compound'?row('Уже на вкладе ≈',d.principal+now.capitalized):'')+
                (monthly?row('Выплачено на счёт',paid):'')+
                (!d.planned&&pending?row('Ожидается ≈',pending):'')+
                (next?row('Проценты · '+dateText(next.date)+' ≈',next.gain):'')+
                (projection.rows.length>1?row('Доход по договору ≈',projection.gain):''))+
              row(d.closed?'Возврат':monthly?'Возврат без процентов':'К возврату ≈',value)+
              '</div><small>' +
              dateText(d.open, true) +
              ' — ' +
              dateText(d.closed || d.due, true) +
              '</small></button>' +
              payoutSchedule(d,i,projection.rows,records)+
              (!d.closed && d.due > today() ? '<button class="wide" data-model="'+i+'">Посчитать пополнения</button>' : '') +
              (d.planned && d.open <= today()
                ? '<button class="wide" data-action="fund" data-id="' +
                  i +
                  '">Подтвердить открытие</button>'
                : !d.closed && d.open <= today()
                  ? '<button class="wide" data-action="redeem" data-id="' +
                    i +
                    '">' +
                    (d.due <= today() ? 'Подтвердить возврат' : 'Закрыть досрочно') +
                    '</button>'
                  : '') +
              '</section>'
            );
          })
          .join('') +
        '</div>'
      : '<p class="muted">Добавьте реальный вклад, чтобы видеть его в капитале и календаре.</p>')+simulator();
  wireSimulator();
}
export function depositEditor(id, openForm, save) {
  const current = state.deposits[id],
    now = today();
  const d = current || {
    id: crypto.randomUUID(),
    name: '',
    owner: 'me',
    source: 'balance',
    open: now,
    due: monthlyDate(now, 6),
    principal: null,
    rate: 0,
    mode: 'compound',
  };
  const put = (item) => {
    const copy = state.deposits.slice();
    if (current) copy[id] = item;
    else copy.push(item);
    return copy;
  };
  if (d.closed) {
    openForm(
      'Закрытый вклад',
      '<h2>' +
        esc(d.name) +
        '</h2><p>' +
        esc(person(d)) +
        ' · ' +
        dateText(d.closed, true) +
        '</p><div class="summary">' +
        row('Сумма', d.principal) +
        row('Фактический возврат', d.paid) +
        row('Результат закрытия', d.paid - d.principal) +
        '<small>'+esc(cashAccounts(d.owner)[d.returnAccount||''])+'</small>'+
        '</div><p>' +
        esc(d.note || '') +
        '</p><button type="button" class="wide" id="undoReturn">Отменить отметку о возврате</button>',
    );
    $('undoReturn').onclick = () => {
      if (confirm('Убрать возврат из остатка и снова открыть вклад в учёте?')) {
        delete d.closed;
        delete d.paid;
        delete d.returnAccount;
        modal.close();
        save();
      }
    };
    return;
  }
  const min = '1900-01-01';
  openForm(
    current ? 'Изменить вклад' : 'Добавить вклад',
    '<div class="depositGrid">' +
      field('Сумма, ₽', cashField('principal', d.principal)) +
      rateField('rate',current ? d.rate : '') +
      field('Дата открытия', dateField('open', d.open, min)) +
      field('Дата возврата', dateField('due', d.due, min)) +
      '</div>' +
      '<div class="quickTerm">' +
      [1, 3, 6, 12, 24]
        .map((n) => '<button type="button" data-months="' + n + '">' + n + ' мес.</button>')
        .join('') +
      '</div>' +
      field('Куда поступают проценты',select('mode',methods,d.mode))+
      field('Счёт для ежемесячных выплат',select('payoutAccount',cashAccounts(d.owner),d.payoutAccount||''))+
      '<p id="interestHint"></p>'+
      field(
        'Источник суммы',
        select(
          'source',
          { balance: 'Перевести из остатка', external: 'Уже на вкладе' },
          d.source,
        ),
      ) +
      field('Откуда переведены деньги',select('fundAccount',cashAccounts(d.owner),d.fundAccount||''))+
      '<p id="fundHint"></p><div id="savingPreview" class="summary" aria-live="polite"></div>' +
      '<details class="depositExtras"' + (current ? ' open' : '') + '><summary>Название, владелец и заметка</summary>' +
      field('Название', '<input name="title" maxlength="100" placeholder="Вклад" value="' + esc(d.name) + '">') +
      whoField(d) +
      field(
        'Заметка',
        '<textarea name="note" rows="2" maxlength="800">' + esc(d.note || '') + '</textarea>',
      ) + '</details>' +
      (current
        ? '<button type="button" class="danger wide" id="removeSaving">Удалить запись о вкладе</button>'
        : ''),
    () => {
      const item = preview();
      if (!item) return false;
      if (
        item.source === 'balance' &&
        item.open > today() &&
        !confirm(
          'Зарезервировать сумму на дату открытия? Для фактического списания подтвердите открытие во «Вкладах».',
        )
      )
        return false;
      state.deposits = put(item);
    },
    current ? 'Сохранить' : 'Добавить вклад',
  );
  function preview() {
    const v = Object.fromEntries(new FormData(form));
    const account=form.elements.payoutAccount;
    const funding=form.elements.fundAccount;
    if(account.dataset.owner!==v.owner){
      const options=cashAccounts(v.owner);
      for(const field of [account,funding]){
        field.replaceChildren(...Object.entries(options).map(([id,name])=>new Option(name,id)));
        field.value=Object.hasOwn(options,v[field.name])?v[field.name]:'';
      }
      account.dataset.owner=v.owner;
    }
    funding.parentElement.hidden=v.source!=='balance'||funding.options.length===1;
    account.parentElement.hidden=v.mode!=='monthly';
    $('interestHint').textContent=v.mode==='compound'?'Проценты увеличивают вклад и капитал. На покупки они станут доступны после возврата.':
      v.mode==='monthly'?'После выплаты подтвердите зачисление или выберите поступление из выписки. До этого доступные деньги не изменятся.':'Банк вернёт сумму и проценты вместе в конце срока.';
    const item = {
      id: d.id,
      ...(v.mode==='monthly'?{payoutAccount:account.value,receipts:d.receipts||{}}:{}),
      name: v.title.trim() || 'Вклад',
      principal: cents(v.principal),
      rate: Number(v.rate),
      owner: v.owner,
      open: v.open,
      due: v.due,
      mode: v.mode,
      source: v.source,
      fundAccount:v.source==='balance'?funding.value:'',
      note: v.note.trim(),
    };
    item.planned = item.open > today() || Boolean(current?.planned && item.source === 'balance');
    const preview = $('savingPreview');
    for (const button of form.querySelectorAll('[data-months]')) {
      button.setAttribute('aria-pressed',String(!!v.open && v.due === monthlyDate(v.open,+button.dataset.months)));
    }
    $('fundHint').textContent =
      v.source === 'balance'
        ? 'Перевод уменьшает доступные деньги в день открытия.'
        : 'Повторного списания с остатка не будет.';
    try {
      if (!item.principal || !v.rate) throw Error('Для расчёта введите сумму и ставку.');
      if (item.open < start && item.source === 'balance')
        throw Error('Для старого вклада выберите источник вне общего остатка.');
      if(Object.keys(d.receipts||{}).length&&(d.mode!==item.mode||item.owner!==d.owner||item.open!==d.open||item.due!==d.due))
        throw Error('У вклада есть выплаты. Сохраните прежние даты, способ начисления и владельца.');
      validateDeposit(item);
      const { gain, balance, rows } = estimate(item);
      const next = run(null, today(), put(item));
      preview.innerHTML =
        row('Проценты до налогов ≈', gain) +
        row(item.mode==='monthly'?'К возврату без процентов':'К возврату ≈', balance) +
        row('Лимит в день', next.limit) +
        row('Доступно сейчас', next.actual) +
        (next.firstShort
          ? '<p class="warn">До резерва не хватит ' +
            money(next.reserve - next.min) +
            ' к ' +
            dateText(next.lowDate, true) +
            '.</p>'
          : '') +
        (item.open > next.end ? '<p>Открытие за пределами прогноза.</p>' : '') +
        (rows.length > 1
          ? '<details><summary>Начисления по месяцам</summary>' +
            rows.map((r) => row(dateText(r.date, true), r.gain)).join('') +
            '</details>'
          : '');
      return item;
    } catch (err) {
      preview.textContent = err.message;
      return null;
    }
  }
  for (const button of form.querySelectorAll('[data-months]'))
    button.onclick = () => {
      const el = form.elements;
      if (el.namedItem('open').value)
        el.due.value = monthlyDate(el.namedItem('open').value, +button.dataset.months);
      preview();
    };
  if (current)
    $('removeSaving').onclick = () => {
      if (
        confirm(
          'Удалить вклад из учёта и отменить связанное списание? Для фактического возврата используйте закрытие вклада.',
        )
      ) {
        state.deposits.splice(Number(id), 1);
        modal.close();
        save();
      }
    };
  form.oninput = preview;
  preview();
}
export function redeem(id, openForm) {
  const d = state.deposits[id];
  if (!d || d.closed || d.planned || d.open > today()) return;
  const last=Object.keys(d.receipts||{}).sort().at(-1);
  const min=[last||'',start,d.open].sort().at(-1);
  openForm(
    'Фактический возврат',
    '<h2>' +
      esc(d.name) +
      '</h2><p>'+(d.mode==='monthly'?'Укажите только сумму последнего возврата. Ранее полученные проценты повторно не добавляйте.':'Введите общую сумму возврата с процентами.')+' Подтверждение увеличит баланс. Отдельное пополнение не нужно.</p>'+
      field('Куда вернулись деньги',select('returnAccount',cashAccounts(d.owner),d.payoutAccount||d.fundAccount||''))+
      field('Дата зачисления',dateField('closed',today(),min,today()))+
      field('Получено, ₽', cashField('paid', null)) +
      '<div class="summary" id="net"></div>',
    (v) => {
      const paid = cents(v.paid);
      if (paid < d.principal && !confirm('Возврат меньше вложенной суммы. Записать разницу как убыток?'))
        return false;
      Object.assign(d, { closed: v.closed, paid,returnAccount:v.returnAccount });
    },
    'Подтвердить возврат',
  );
  form.oninput = () => {
    $('net').textContent = form.elements.paid.value
      ? 'Финансовый результат · ' + money(cents(form.elements.paid.value) - d.principal)
      : 'Вложено ' + money(d.principal);
  };
  form.oninput();
}
export function confirmFunding(id, save) {
  const d = state.deposits[id];
  if (
    d?.planned &&
    d.open <= today() &&
    confirm(
      'Подтвердить перевод ' +
        money(d.principal) +
        ' на вклад ' +
        d.name +
        ' за ' +
        dateText(d.open, true) +
        '?',
    )
  ) {
    d.planned = false;
    save();
  }
}
