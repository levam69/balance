import {budget} from './budget.js';
import { $, state, person, dateText, money } from './core.js';
import { debt } from './creditTools.js';
import { groups } from './loans.js';
import { field, select, form, cashField, cents } from './controls.js';
import { comparePayments } from './comparison.js';

export function compareDialog(f, openForm) {
  const loans = groups().filter(g => debt(g).amount !== 0);
  const options = Object.fromEntries(loans.map((g,i) => [i, g.name + ' · ' + person(g)]));
  options.example = 'Свой пример';
  const rate = (name, value) => '<input required name="' + name + '" type="number" step="0.001" min="0" max="999" value="' + value + '">';
  openForm('Погашение или вклад',
    field('Кредит', select('which', options, loans.length ? '0' : 'example')) +
    '<div class="comparisonGrid">' +
    field('Основной долг, ₽', cashField('principal', null)) +
    field('Сумма для сравнения, ₽', cashField('amount', 1000000)) +
    field('Осталось месяцев', '<input required type="number" name="months" min="1" max="600">') +
    field('Кредит, % годовых', rate('apr', 0)) +
    field('Вклад, % годовых', rate('yieldRate', state.deposits.filter(budget(state).owned).find(d=>!d.closed)?.rate ?? 12)) +
    '</div><p id="compareBasis"></p><div class="summary" id="compareResult" aria-live="polite"></div>' +
    '<p>Модель на один срок. Погашение сегодня снижает аннуитетный платёж. Разницу ежемесячно откладываем под ставку вклада. Капитализация ежемесячная, без налогов и комиссий. Для кредиток и нестандартных графиков это приближение. Проверьте подставленные ставки и срок.</p>' +
    '<button type="button" class="wide" data-action="close">Закрыть расчёт</button>');
  const e = form.elements;
  function refresh() {
    const g = loans[e.which.value];
    const d = g && debt(g);
    e.principal.value = g ? (d.amount == null ? '' : d.amount/100) : 100000;
    e.apr.value = g ? g.meta?.rate ?? '' : 25;
    e.months.value = g ? Math.max(1,(g.meta?.term || g.rows.length) - g.rows.filter(r=>r.plan && r.fact >= r.plan).length) : 12;
    $('compareBasis').textContent = (d ? d.label : 'Пример с условными ставками') + '. Расчёт не меняет календарь.';
  }
  function calculate() {
    const box = $('compareResult');
    const principal = cents(e.principal.value), amount = cents(e.amount.value);
    if (!form.checkValidity() || !amount || amount > principal) {
      box.textContent = 'Заполните поля. Сумма должна быть положительной и не превышать долг.'; return;
    }
    try {
      const r = comparePayments(principal, amount, +e.apr.value, +e.yieldRate.value, +e.months.value);
      const line = (name,n) => '<div class="row"><span>' + name + '</span><b>' + money(n) + '</b></div>';
      box.innerHTML = line('Экономия процентов',r.saved) + line('Доход от разницы платежей',r.reinvested) +
        line('Доход от вклада всей суммы',r.interest) +
        '<strong>' + (Math.abs(r.advantage)<100 ? 'Разница меньше 1 ₽' :
          (r.advantage>0 ? 'Преимущество погашения' : 'Преимущество вклада') + ' · ' + money(Math.abs(r.advantage))) + '</strong>' +
        '<p class="' + (amount > f.free ? 'warn' : '') + '">' +
        (amount > f.free ? 'Сумма превышает свободный остаток. ' : '') +
        'Без изменения лимита и графика свободно ' + money(f.free) + ' до ' + dateText(f.end,true) + '</p>';
    } catch (err) { box.textContent = err.message; }
  }
  form.oninput = ev => { if (ev.target === e.which) refresh(); calculate(); };
  refresh();
  calculate();
}
