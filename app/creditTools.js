import { escapeText as esc, person, state, today, dateText, money, offset } from './core.js';
import { field, cashField, cents, dateField, form } from './controls.js';
import { loanLedger } from './interest.js';
import { linked,cardBreakdown } from './cards.js';
const same = (a, b) => a.name === b.name && a.owner === b.owner;
function paid(g) {
  return Object.fromEntries(g.rows.filter((r) => r.fact > 0).map((r) => [r.id, r.fact]));
}
export function setLoanBalance(g,amount,date,quote=null,estimated=false) {
  state.balances = state.balances.filter((b) => !same(g,b));
  state.balances.push({
    name:g.name, owner:g.owner, date, amount, quote, paid:paid(g),
    ...(estimated?{estimated:true}:{})
  });
}
export function debt(g,parts) {
  const card=linked(g);
  if(card) {
    const {total:amount,available}=parts??cardBreakdown(card);
    return {amount,record:card,stale:card.date<offset(today(),-30),
      label:'Карта · доступно '+money(available)};
  }
  const record = state.balances.find((b) => same(g, b));
  const payments = paid(g);
  const stale =
    record &&
    (record.estimated===true ||
      Object.keys(payments).length !== Object.keys(record.paid).length ||
      Object.keys(payments).some((k) => payments[k] !== record.paid[k]) ||
      record.date < offset(today(), -30));
  return {
    amount: (parts??loanLedger(g)).principal,
    record,
    stale,
    label: record
      ? (record.estimated ? 'Оценка · нужна сверка' : stale ? 'Сверить заново' : 'Сверено') + ' · ' + dateText(record.date, true)
      : 'Оценка · нужна сверка',
  };
}
export function debtLine(d, i) {
  return (
    '<button class="debtLine" data-action="debtAmount" data-id="' +
    i +
    '"><div><small>' +
    esc(d.label) +
    '</small><strong>' +
    (d.amount === null ? 'Указать остаток' : (d.record && !d.stale ? '' : '≈ ') + money(d.amount)) +
    '</strong></div><b>Сверить ›</b></button>'
  );
}
export function reconcile(g, openForm) {
  const info = debt(g);
  openForm(
    'Сверка с банком',
    '<h2>' +
      esc(g.name) +
      ' · ' +
      esc(person(g)) +
      '</h2><p>' +
      esc(info.label) +
      '</p>' +
      field('Дата остатка', dateField('day', today(), undefined, today())) +
      field('Текущая задолженность в банке, ₽', cashField('debt', info.amount)) +
      field(
        'Сумма полного закрытия сегодня, ₽ · необязательно',
        cashField('quote', !info.stale && info.record?.date === today() ? info.record.quote : null, false),
      ) +
      '<p>Введите значения из банка после учтённых платежей. При изменении платежей или через 30 дней появится просьба сверить остаток снова. График и деньги не меняются.</p><p>Если кредит погашен, также отметьте платежи и обновите будущий график.</p>',
    (v) => {
      setLoanBalance(g,cents(v.debt),v.day,v.day===today()&&v.quote?cents(v.quote):null);
    },
  );
  const {day,quote}=form.elements;
  day.oninput=()=>{quote.disabled=quote.parentElement.hidden=day.value!==today();};
}
