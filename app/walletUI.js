import {currencyBalances,rubles} from './fx.js';
import {budget} from './budget.js';
import { $, state, today, dateText, money, person, people, escapeText as esc, accountTitle } from './core.js';
import { balances, stamp, cutoffs } from './wallet.js';
import { form, cents, cashField } from './controls.js';
import { byAccount } from './cards.js';
import { cardLine } from './cardUI.js';
import { run } from './finance.js';

export function accountOptions(all=false) {
  return Object.fromEntries([['','Без привязки к счёту'], ...state.accounts.filter(a=>all||budget(state).owned(a)).map(a=>[a.id, accountTitle(a)+' · '+(byAccount(a.id)?'кредитная · ':'')+person(a)])]);
}
 const signed = (name,n) => cashField(name,n).replace('min="0"', 'min="-1000000000"');
export function walletDialog(f,openForm) {
  const now = today(), loose={}, amounts = balances(state,now,loose), dates = cutoffs(state);
  const scope=budget(state);
  const foreign=currencyBalances(state,now);
  const accounts = state.accounts.filter(a=>scope.owned(a)&&!byAccount(a.id));
  const owners=scope.family?Object.keys(people()):['me'];
  const looseName=owner=>owner==='me'?'loose':'loose_'+owner;
  const first = accounts.some(a=>a.owner==='me') && !state.walletChecks.some(c=>c.id&&scope.account(c.id)) && loose.me > 0;
  const moneyInput = (name,title,sub,n) =>
    '<label class="walletLine"><span>'+esc(title)+'<small>'+esc(sub)+'</small></span>'+signed(name,n)+'</label>';
  const accountRows = accounts.map((a,i)=>{
    const at = dates.get(a.id);
    return moneyInput('acct'+i,accountTitle(a),person(a)+(at?' · сверено '+dateText(at.slice(0,10)):' · без сверки'),foreign.get(a.id)?.amount??amounts.get(a.id));
  }).join('');
  openForm('Остатки на счетах',
    '<div class="summary walletTotal" role="status" id="walletTotal"></div>' +
    '<p>Введите суммы на сегодня в валюте каждого счёта. Вклады и доступный кредитный лимит сюда не входят.</p>' +
    state.cards.filter(scope.owned).map(cardLine).join('') + accountRows +
    (first ? '<label class="remember"><input type="checkbox" name="allocate" checked>Распределять мои деньги без привязки по личным счетам</label>' : '') +
    owners.map(owner=>moneyInput(looseName(owner),'Без привязки к счёту',scope.family?person({owner}):'Наличные и остальные деньги',loose[owner])).join('') +
    '<p id="walletHint"></p><div class="walletTools"><button type="button" data-action="addAccount">＋ Счёт</button>' +
    '<button type="button" data-action="balanceInfo">Как сложился остаток</button></div>' +
    '<details><summary>Как учитывается сверка</summary><p>Сверка меняет остаток с сегодняшнего дня. В доходы и расходы разница не попадёт. Новые строки выписки до момента сверки изменённого счёта включительно попадут только в статистику.</p></details>',
    () => {
      if (today() !== now) { alert('Дата изменилась. Откройте остатки заново.'); return false; }
      const at = stamp();
      const changes = read();
      for (const c of changes) if (c.delta || c.nativeDelta || touched.has(c.id))
        state.walletChecks.push({...c,at});
    }, 'Сохранить остатки');
  const e = form.elements, touched = new Set();
  function read() {
    const list = accounts.map((a,i)=>{
      const entered=cents(e['acct'+i].value);
      const fx=foreign.get(a.id);
      if(!fx)return {id:a.id,delta:entered-amounts.get(a.id)};
      const value=Number.isSafeInteger(entered)?entered:fx.amount;
      return {id:a.id,nativeDelta:value-fx.amount,delta:rubles(value,state.fxRates[a.currency].rate)-amounts.get(a.id)};
    });
    const change = list.reduce((sum,c,i)=>sum+(accounts[i].owner==='me'?c.delta:0),0);
    if (e.allocate?.checked) setCash(e.loose,Math.max(0,loose.me-change));
    for(const owner of owners)list.push({id:'',owner,delta:cents(e[looseName(owner)].value)-loose[owner]});
    return list;
  }
  function update(event) {
    const name = event?.target.name || '';
    if (name==='allocate' && !e.allocate.checked) setCash(e.loose,loose.me);
    if (name==='loose' && e.allocate) e.allocate.checked=false;
    if (name.startsWith('acct')) touched.add(accounts[Number(name.slice(4))].id);
    const change = read().reduce((sum,c)=>sum+c.delta,0);
    const valid = form.checkValidity();
    const box = $('walletTotal');
    $('walletHint').textContent = e.allocate?.checked ?
      'Пока распределяете деньги, сумма без привязки уменьшается автоматически. Её можно исправить вручную.' :
      'Итого складывается из всех полей. Проверьте, что одни и те же деньги не указаны дважды.';
    if (!valid) { box.textContent='Укажите остаток в каждом поле, включая нулевые суммы.'; return; }
    const next = run({cashChange:change});
    box.innerHTML = '<div class="row"><b>Итого без вкладов</b><strong>'+money(next.actual)+'</strong></div>' +
      '<div class="row"><span>Изменение</span><b>'+(change>0?'+':'')+money(change)+'</b></div>' +
      '<div class="row"><span>Лимит в день</span><b>'+money(f.limit)+' → '+money(next.limit)+'</b></div>' +
      (next.firstShort?'<p class="warn">До резерва не хватит '+money(next.reserve-next.min)+' к '+dateText(next.lowDate)+'</p>':'');
    for (const b of form.querySelectorAll('.walletTools button,.cardLine button')) b.disabled = change!==0 || touched.size>0;
  }
  form.oninput=update;
  update();
}
