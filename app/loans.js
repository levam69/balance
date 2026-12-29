import {payoffPanel} from './early.js';
import {budget} from './budget.js';
import {
  $,
  state,
  ownerOf,
  person,
  today,
  escapeText as esc,
  money,
  dateText,
  through,
  amountOk,
  validDate,
  end,
} from './core.js';
import { form, modal, field, setCash,cashField, cents, dateField, whoField } from './controls.js';
import { monthlyDate, termFromDates, installment, suggestedTerm, makeSchedule, outstanding } from './schedule.js';

import {loanLedger} from './interest.js';
import { linked } from './cards.js';
import { debtLine, debt, setLoanBalance } from './creditTools.js';
const same = (a, b) => a.name === b.name && ownerOf(a) === ownerOf(b);
const total = (rows) => rows.reduce((s, r) => s + r.plan, 0);
const editable = (r) => r.date >= today() && r.fact === null;
export function groups(cards) {
  const scope=budget(state);
  const result = new Map();
  for (const r of state.records) {
    if (!scope.owned(r)||r.type !== 'loan' || r.history) continue;
    const key = JSON.stringify([ownerOf(r), r.name]);
    if (!result.has(key))
      result.set(key, {
        name: r.name,
        owner: ownerOf(r),
        rows: [],
        meta: (state.contracts || []).find((c) => same(c, r)),
      });
    result.get(key).rows.push(r);
  }
  for (const card of state.cards || []) {
    if(!scope.owned(card)) continue;
    const key=JSON.stringify([card.owner,card.name]);
    if(!result.has(key)) result.set(key,{name:card.name,owner:card.owner,rows:[]});
    const g=result.get(key);
    if(!g.meta) g.meta={rate:card.rate,principal:cards?.get(card.accountId)?.total??debt(g).amount};
  }
  for (const g of result.values()) g.rows.sort((a, b) => a.date.localeCompare(b.date));
  return [...result.values()];
}
export function pendingLoans() {
  const scope=budget(state);
  return state.records.map((r,i)=>({r,i,amount:r.plan-(r.fact || 0)}))
    .filter(x=>scope.record(x.r)&&x.amount>0 && !x.r.history && x.r.type==='loan')
    .sort((a,b)=>a.r.date.localeCompare(b.r.date));
}
export function loanPage(f) {
  const gs = groups(f.cards);
  const partsByLoan=gs.map(g=>f.cards?.get(linked(g)?.accountId)??loanLedger(g));
  const amounts=gs.map((g,i)=>debt(g,partsByLoan[i]));
  const dates=new Map(state.transfers.map(t=>[t.id,(t.incoming||t.out)?.date]));
  for(const g of gs)for(const r of g.rows)dates.set(r.id,r.date);
  const pending=pendingLoans();
  const approximate = amounts.some(x=>x.stale || !x.record);
  const known = amounts.filter(x=>x.amount !== null);
  $('loans').innerHTML =
    '<div class="row intro"><h1>Кредиты</h1><nav class="filters"><button data-action="newCard">＋ Кредитная карта</button><button data-action="contract">＋ Обычный кредит</button></nav></div>' +
    (gs.length ? '<div class="summary row filters"><div><small>' +
      (known.length < gs.length ? 'Известная часть долга' : 'Общий долг') +
      '</small><h2>' + (known.length ? (approximate ? '≈ ' : '') + money(known.reduce((sum,d)=>sum+d.amount,0)) : 'Остаток не указан') +
      '</h2></div><button class="primary" data-action="assistant">План погашения</button></div>' : '') +
    payoffPanel(f,gs,amounts)+'<div class="loanCards">' +
    gs
      .map(({ name, owner, rows, meta }, i) => {
        const credit=linked(gs[i]);
        const grace=f.grace.find(x=>x.c===credit);
        const parts=partsByLoan[i];
        const breakdown=[...parts.splits.entries()].reverse().map(([key,v])=>{
          const date=dates.get(key);
          return '<div class="activity"><small>'+(date?dateText(date,true):'Платёж')+(v.estimated?' · оценка':'')+'</small>'+
            '<b>В долг '+money(v.principal)+'</b><small>Проценты '+money(v.interest)+'</small></div>';
        }).join('');
        const due = rows.filter((r) => r.plan > (r.fact ?? 0));
        const next = due[0];
        if(credit){
          const id=state.accounts.findIndex(a=>a.id===credit.accountId);
          return '<section class="vault bankLoan"><button class="contract" data-action="cardSettings" data-id="'+i+'">'+
            '<div class="row"><h2>'+esc(name)+'</h2><span class="chev">›</span></div><small>Кредитная карта · '+esc(person({owner}))+' · '+credit.rate+'% годовых'+(credit.minimum?.percent?' · минимум '+credit.minimum.percent+'% от долга':'')+'</small>'+
            '<div class="row summary"><div><small>Доступно по карте</small><strong>'+money(parts.available)+'</strong></div><div><small>Долг</small><b>'+money(parts.total)+'</b></div></div>'+
            '<div class="row"><b>'+(next?(next.estimate?'Прогноз минимума':'Минимальный платёж'):'Указать платёж')+'</b><b>'+(next?money(next.plan-(next.fact||0)):'›')+'</b></div>'+
            '<small>'+(next?'До '+dateText(next.date,true)+' · ':'')+'Начисленные проценты '+money(parts.interest)+'</small>'+
            (parts.grace?'<small>Для льготы '+money(parts.grace)+' до '+dateText(credit.grace.due)+' · '+(grace?'учтено в бюджете':'справочно')+'</small>':'')+'</button>'+
            (parts.total?'<button class="wide primary" data-action="payCard" data-id="'+id+'">Внести платёж</button>':'')+
            (breakdown?'<details class="splitDetails"><summary>Куда ушли платежи</summary>'+breakdown+'</details>':'')+'</section>';
        }
        const amount = due.reduce((sum, r) => sum + r.plan - (r.fact ?? 0), 0);
        return (
          '<section class="vault"><button class="contract" data-action="' +
          (linked(gs[i]) && !meta?.first ? 'cardSettings' : 'contract') + '" data-id="' +
          i +
          '"><div class="row"><h2>' +
          esc(name) +
          '</h2><span class="chev">›</span></div><small>' +
          esc(person({ owner })) +
          ' · ' +
          (meta ? (meta.draft ? '≈ ' : '') + meta.rate + '% годовых' : 'Ставка не задана') +
          (due.length?' · Последний платёж '+dateText(due.at(-1).date,true):'') +
          '</small><div class="summary row"><div><small>' +
          (next ? 'Ближайший взнос' : 'График') +
          '</small><strong>' +
          (next ? money(next.plan - (next.fact ?? 0)) : (amounts[i].amount ? 'Указать взнос' : 'Выполнен')) +
          '</strong></div>' +
          (next
            ? '<span class="' +
              (next.date < today() ? 'warn' : '') +
              '">' +
              dateText(next.date, true) +
              '</span>'
            : '') +
          '</div><div class="row"><small>В плане · ' +
          due.length +
          '</small><b>' +
          money(amount) +
          '</b></div><small>' +
          (due.length ? 'График до '+dateText(due.at(-1).date,true) : 'Нет будущих платежей') +
          '</small></button>' +
          debtLine(amounts[i], i) +
          (grace?'<button class="wide" data-action="payCard" data-id="'+state.accounts.findIndex(a=>a.id===grace.c.accountId)+'">Для льготы до '+dateText(grace.due)+' · '+money(grace.remaining)+'</button>':'')+
          (breakdown?'<details class="splitDetails"><summary>Куда ушли платежи</summary>'+breakdown+'</details>':'')+
          '</section>'
        );
      })
      .join('') +
    '</div>' +
    (gs.length ? '' : '<section class="pane planStart"><h2>Пока нет кредитов</h2><p>Для кредита укажите остаток, ставку и даты платежей. Для кредитной карты укажите лимит и ближайший минимум. Платежи появятся в календаре.</p></section>') +
    '<div class="row filters" id="payments" tabindex="-1"><h2>График платежей</h2>' +
    (pending.some(x=>x.r.date>=today())?'<button data-action="calendarExport">Экспорт в календарь (.ics)</button></div><p class="muted" role="status" id="icsHelp">В календарь попадут только даты и напоминания.</p>':'</div>') +
    '<div class="pane payments">' +
    (pending.map(
        ({ i:index, amount:remaining, r:{date} }) =>
          '<button class="line" data-action="edit" data-id="' +
          index +
          '"><div>' +
          esc(state.records[index].name) + (state.records[index].estimate?' · прогноз':'') +
          '<small>' +
          dateText(date, true) +
          ' · ' +
          esc(person(state.records[index])) +
          '</small></div><b class="loan">' +
          money(remaining) +
          '</b></button>',
      )
      .join('') || 'Нет запланированных взносов') +
    '</div>';
}

export function loanEditor(id, openForm) {
  const gs = groups();
  const g = id === undefined ? null : gs[Number(id)];
  const old = g?.rows.filter(editable) || [];
  const locked = (g?.rows.length || 0) - old.length;
  const meta = g?.meta;
  const current = meta && old[0]?.date === meta.first;
  const first = old[0]?.date || today();
  const updated = g && debt(g);
  const base = updated?.amount ?? null;
  const rate = meta?.rate ?? 0;
  const term = current ? meta.term : old.length || 12;
  const textNumber = (key, n, min, max, step = 1) =>
    '<input type="number" name="' +
    key +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    n +
    '" required>';
  const name = esc(g?.name || '');
  openForm(
    g ? 'Настроить кредит' : 'Новый кредит',
    '<div class="loanFields">' +
      field(
        'Название',
        '<input name="creditName" maxlength="100" required placeholder="Например, автокредит" value="' +
          name +
          '">',
      ) +
      whoField(g || {}) +
      field('Остаток долга, ₽', cashField('principal', base, !g)) +
      field('Ставка, % годовых', textNumber('rate', rate, 0, 999, 0.001)) +
      field('Осталось месяцев', textNumber('term', term, 1, 600)) +
      field('Первый плановый взнос', dateField('first', first)) +
      field('Последний платёж', dateField('last',old.at(-1)?.date||monthlyDate(first,term-1))) +
      '<small>Укажите срок или дату последнего платежа. Оба месяца входят в расчёт.</small>' +
      '</div>' +
      (meta?.draft
        ? '<p>Исходные параметры приблизительные. Срок оценён по размеру взноса. Сверьте с договором.</p>'
        : '') +
      (locked
        ? '<p>Прошедшие и отмеченные платежи (' +
          locked +
          ') сохранят свои даты и суммы. Укажите остаток перед первым новым взносом.</p>'
        : '') +
      '<div class="summary" id="advice"></div>' +
      '<details id="fixedPlan"><summary>Задать свой ежемесячный платёж</summary>' +
      field('Регулярный взнос, ₽', cashField('fixed', old[0]?.plan ?? null, false)) +
      '<button type="button" id="useFixed">Подобрать срок и платежи</button><small id="fixedHint" role="status"></small></details>' +
      '<details id="loanSchedule"><summary>Изменить даты и суммы платежей</summary>' +
      '<div class="row"><h2 id="scheduleTitle"></h2><small id="count"></small></div>' +
      (g ? '<button type="button" id="original">Вернуть текущий график</button>' : '') +
      '<div id="scheduleRows"></div></details><div class="summary" id="loanTotals" aria-live="polite"></div><div id="loanError" class="warn" role="alert"></div>',
    commit,
    g ? 'Сохранить изменения' : 'Добавить в календарь',
  );
  modal.classList.add('loanDialog');
  const el = (k) => form.elements.namedItem(k);
  const values = () => ({
    principal: cents(el('principal').value),
    rate: Number(el('rate').value),
    term: Number(el('term').value),
    first: el('first').value,
    last: el('last').value,
  });
  let fixedPending=false;
  let prepared = '',
    calculated = false,
    changed = false;
  const problem = (m) => {
    $('loanError').textContent = m;
    if (m) $('loanError').scrollIntoView({ block: 'nearest' });
  };
  function rows() {
    return Array.from($('scheduleRows').children, (row, i) => ({
      date: el('when' + i).value,
      plan: cents(el('amount' + i).value),
    }));
  }
  function totals() {
    const r = rows();
    const v = values();
    const diff = v.principal ? outstanding(r, v.principal, v.rate) : 0;
    $('loanTotals').innerHTML =
      '<div class="row">Всего по графику <b>' +
      money(total(r)) +
      '</b></div>' +
      (v.principal
        ? '<div class="row"><small>' +
          (diff < 0 ? 'Сверх расчёта' : diff > 0 ? 'Остаток по модели' : 'Проценты по модели') +
          '</small><b>' +
          money(diff ? Math.abs(diff) : total(r) - v.principal) +
          '</b></div>'
        : '') +
      (r.at(-1)?.date > through()
        ? '<p>Часть платежей за пределами текущего прогноза.</p>'
        : '');
  }
  function advice() {
    const v = values();
    $('advice').innerHTML =
      v.principal && v.term > 0 && v.term <= 600 && v.rate >= 0 && v.rate <= 999
        ? '<div class="row">Предлагаемый взнос <strong>' +
          money(installment(v.principal, v.rate, v.term)) +
          ' / мес.</strong></div>'
        : 'Укажите остаток, годовую ставку и срок для расчёта.';
  }
  function show(list, auto) {
    if(!fixedPending){
      setCash(el('fixed'),list[0]?.plan);
      $('fixedHint').textContent='';
    }
    calculated = auto;
    changed = false;
    prepared = JSON.stringify(values());
    $('scheduleTitle').textContent = auto ? 'Предложенный график' : 'Текущий график';
    $('count').textContent = list.length + ' взн.';
    $('scheduleRows').innerHTML = list
      .map(
        (r, i) =>
          '<div><span>' +
          (i + 1) +
          '</span>' +
          dateField('when' + i, r.date).replace(
            '<input',
            '<input aria-label="Дата взноса ' + (i + 1) + '"',
          ) +
          cashField('amount' + i, r.plan).replace(
            '<input',
            '<input aria-label="Взнос ' + (i + 1) + ', ₽"',
          ) +
          '</div>',
      )
      .join('');
    totals();
    advice();
    problem('');
  }
  function calculate(fixed) {
    try {
      const v = values();
      if (fixed) {
        const picked = suggestedTerm(v.principal, v.rate, fixed);
        if (!picked) throw Error('Платёж слишком мал для погашения за 600 месяцев.');
        v.term = picked;
        v.last=monthlyDate(v.first,picked-1);
      }
      if (v.first < today()) throw Error('Выберите первую дату не раньше сегодняшнего дня.');
      const next = makeSchedule(v, fixed);
      if (changed && !confirm('Заменить ручные правки новым расчётом?')) return false;
      if(fixed){
        el('term').value=v.term;
        el('last').value=v.last;
        fixedPending=false;
      }
      show(next, true);
      if(fixed)$('fixedHint').textContent='Применено · '+next.length+' взн. до '+dateText(next.at(-1).date,true);
      return true;
    } catch (e) {
      problem(e.message);
      return false;
    }
  }
  $('useFixed').onclick = () => {
    const n = cents(el('fixed').value);
    if (!el('fixed').reportValidity())return;
    if (!n) return problem('Введите сумму взноса.');
    calculate(n);
  };
  if (g)
    $('original').onclick = () => {
      if (changed && !confirm('Сбросить ручные изменения графика?')) return;
      setCash(el('principal'),base);
      el('rate').value = rate;
      el('term').value = term;
      el('first').value = first;
      el('last').value=old.at(-1)?.date||monthlyDate(first,term-1);
      fixedPending=false;
      show(old, false);
    };
  form.oninput = (e) => {
    problem('');
    if ($('scheduleRows').contains(e.target)) {
      changed = true;
      const edited=rows();
      if(e.target.name==='when'+(edited.length-1)&&edited.at(-1)?.date&&prepared===JSON.stringify(values())){
        el('last').value=edited.at(-1).date;
        el('term').value=edited.length;
        prepared=JSON.stringify(values());
      }
      totals();
      return;
    }
    const key=e.target.name;
    if(key==='fixed'){
      fixedPending=!!el('fixed').value;
      $('fixedHint').textContent=fixedPending?'Нажмите «Подобрать срок и платежи», чтобы обновить график.':'';
      return;
    }
    if(key==='last'){
      const count=termFromDates(el('first').value,el('last').value);
      el('term').value=count||'';
      if(!count||count>600)return problem('Последний платёж должен быть не раньше первого, в пределах 600 месяцев.');
      if(count===1 && el('last').value!==el('first').value)return problem('Для единственного платежа укажите одну дату в обоих полях.');
    }
    if(['first','term'].includes(key)&&el('first').value&&el('term').checkValidity()&&Number(el('term').value)>0)
      el('last').value=monthlyDate(el('first').value,Number(el('term').value)-1);
    if (['principal', 'term', 'first', 'last', 'rate'].includes(key)) {
      advice();
      const v=values();
      if(v.principal && v.term>0 && v.term<=600 && v.first>=today() &&
         v.rate>=0 && v.rate<=999 && !changed && JSON.stringify(v)!==prepared) calculate(0);
      else if (JSON.stringify(v)!==prepared) $('loanTotals').textContent='График обновится при сохранении.';
    }
  };
  for(const id of ['loanSchedule','fixedPlan']){
    const panel=$(id);
    panel.addEventListener('invalid',()=>{panel.open=true;},true);
  }
  show(old, false);
  function commit(v) {
    const name = v.creditName.trim(),
      owner = v.owner;
    const params = values();
    const fail = (m) => {
      problem(m);
      return false;
    };
    if(!g && state.cards.some(c=>c.owner===owner&&(c.name===name||c.amount===params.principal)) &&
        !confirm('Есть кредитная карта с таким названием или долгом. Создать ещё один отдельный кредит?'))return false;
    if (!name || gs.some((x) => x !== g && same(x, { owner, name })))
      return fail('Нужно уникальное название кредита для этого владельца.');
    if(fixedPending){
      $('fixedPlan').open=true;
      $('fixedHint').textContent='Примените свой взнос или очистите поле, чтобы сохранить текущий график.';
      el('fixed').focus();
      return false;
    }
    if ((!g && !calculated) || prepared !== JSON.stringify(params))
      if (!calculate(0)) return false;
    const list = rows();
    if (
      list.some(
        (r, i) =>
          !r.plan ||
          !amountOk(r.plan) ||
          !validDate(r.date) ||
          r.date < today() ||
          r.date > end ||
          (i && r.date <= list[i - 1].date),
      )
    )
      return fail('Укажите положительные взносы и даты по возрастанию.');
    if (g?.rows.some((r) => !editable(r) && list.some((x) => x.date === r.date)))
      return fail('На выбранную дату уже есть отмеченный платёж.');
    if (old.slice(list.length).some((r) => r.comment))
      return fail('В сокращаемой части графика есть заметки. Сохраните их и очистите перед заменой.');
    if (
      g &&
      (calculated || changed) &&
      !confirm(
        'Заменить будущие взносы (' +
          old.length +
          ') новым графиком (' +
          list.length +
          ') на ' +
          money(total(list)) +
          '?',
      )
    )
      return false;
    // The form shows today's outstanding principal. A rename or date change
    // must keep the original basis so paid instalments are not deducted twice.
    const rebase = g && !linked(g) && (
      (params.principal !== base && (updated.record || g.rows.some(r=>r.fact>0))) ||
      (params.rate !== rate && g.rows.some(r=>r.fact>(updated.record?.paid?.[r.id]||0)))
    );
    if (rebase) setLoanBalance(g,params.principal,today(),null,true);
    if (g)
      for (const b of [...state.balances, ...(state.cards || [])])
        if (same(b, g)) {
          b.name = name;
          b.owner = owner;
        }
    const removed = new Set(old);
    state.records = state.records.filter((r) => !removed.has(r));
    for (const r of g?.rows || []) {
      r.name = name;
      r.owner = owner;
    }
    list.forEach((r, i) =>
      state.records.push({
        ...old[i],
        ...r,
        name,
        owner,
        id: old[i]?.id || crypto.randomUUID(),
        type: 'loan',
        fact: null,
        category: old[i]?.category || (g?.name === 'Рассрочка' ? 'Рассрочка' : 'Кредиты'),
      }),
    );
    state.contracts = (state.contracts || []).filter(
      (c) => !(g && same(g, c)) && !same({ name, owner }, c),
    );
    if(!meta && base==null && !v.principal)return;
    state.contracts.push({
      ...params,
      principal:!rebase&&params.principal===base&&meta ? meta.principal : params.principal,
      first: list[0]?.date || params.first,
      last:list.at(-1)?.date||params.last,term:list.length||params.term,
      owner,
      name,
      draft: Boolean(meta?.draft && !calculated && params.principal === base && params.rate === rate),
    });
  }
}
