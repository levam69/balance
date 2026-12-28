import {monthlyDate} from './schedule.js';
import {monthlySaving} from './household.js';
import {budget} from './budget.js';
import { $,
  state,
  categoryOf,
  ownerOf,
  people,
  person,
  escapeText as esc,
  today, offset,
  dateText,
  money,
  mapping,
  end } from './core.js';
import { field, form, cents, cashField, dateField, select, modal } from './controls.js';
import { findPatterns, merchantKey } from './patterns.js';
let tab = 'budget',
  month = '',
  viewer = 'all',
  signals = [];
const btn = (a, t, id = '', cls = '') =>
  '<button type="button" class="' +
  cls +
  '" data-action="' +
  a +
  '"'+(a==='planTab'?' aria-pressed="'+(cls==='on')+'"':'')+' data-id="' +
  id +
  '">' +
  t +
  '</button>';
const progress = (v, max) =>
  '<progress aria-label="Выполнение" max="' + max + '" value="' + Math.min(v, max) + '"></progress>';
const sum = (list, fn) => list.reduce((v, r) => v + fn(r), 0);
const currency = (t, v) => '<div class="row"><small>' + t + '</small><b>' + money(v) + '</b></div>';
const roles = () => ({ all: state.familyEnabled?'Вся семья':'Все расходы', ...people() });
function budgets() {
  const scope=budget(state);
  const list = state.budgets
    .map((b, i) => ({ ...b, i }))
    .filter((b) => (scope.owned(b)||(b.owner==='all'&&!b.familyOnly))&&(viewer === 'all' || viewer === b.owner));
  const rows = state.records.filter(
    (r) => scope.record(r)&&r.date.startsWith(month) && ['expense', 'extra'].includes(r.type),
  );
  const data = list
    .map((b) => {
      const relevant = rows.filter(
        (r) => categoryOf(r) === b.category && (!scope.family || b.owner === 'all' || ownerOf(r) === b.owner),
      );
      const spent = sum(relevant, (r) => r.fact || 0);
      const planned = sum(relevant, (r) => (r.fact === null ? r.plan : 0));
      const available = b.amount - spent - planned;
      return btn(
        'editBudget',
        '<div class="row"><h2>' +
          esc(b.category) +
          '</h2><span class="tag">' +
          esc(roles()[b.owner]) +
          '</span></div>' +
          progress(spent + planned, b.amount) +
          currency('На месяц', b.amount) +
          currency('Факт', spent) +
          currency('План', planned) +
          '<div class="row"><strong>' +
          (available < 0 ? 'Превышение' : 'Осталось') +
          '</strong><b class="' +
          (available < 0 ? 'warn' : 'plus') +
          '">' +
          money(Math.abs(available)) +
          '</b></div>',
        b.i,
        'contract',
      );
    })
    .join('');
  return (
    '<div class="row filters"><label>Месяц<input type="month" id="budgetMonth" value="' +
    month +
    '" max="' +
    end.slice(0, 7) +
    '"></label>' +
    (data?btn('editBudget', '＋ Бюджет', '', 'primary'):'') +
    '</div>'+(data?'<p class="muted hint">В остатке учтены покупки и планы. Лимиты повторяются каждый месяц.</p>':'')+'<div class="loanCards">' +
    (data || '<section class="pane planStart"><h2>Сколько выделить на месяц?</h2><p>Выберите категорию, например продукты или кафе. Здесь будет видно, сколько уже потрачено и сколько осталось с учётом планов.</p>'+btn('editBudget','Задать лимит','','primary')+'</section>') +
    '</div>'
  );
}
function goals(f) {
  const scope=budget(state);
  return (
    '<div class="row filters"><h2>Отложено · ' +
    money(sum(state.goals.filter(g =>scope.owned(g)&&(viewer === 'all' || viewer === g.owner)), g => g.saved)) +
    '</h2>' +
    btn('editGoal', '＋ Цель', '', 'primary') +
    '</div><p class="muted hint">Суммы, отложенные вне вкладов, защищены от повседневных трат. Перед покупкой снимите резерв цели.</p><div class="loanCards">' +
    (state.goals
      .map((g, i) => {
        if (!scope.owned(g)||(viewer !== 'all' && viewer !== g.owner)) return '';
        const left = Math.max(0, g.target - g.saved);
        return '<div class="goalTile">' + btn(
          'editGoal',
          '<div class="row"><h2>' +
            esc(g.name) +
            '</h2><span class="tag">' +
            esc(person(g)) +
            '</span></div>' +
            progress(g.saved, g.target) +
            currency('Накоплено', g.saved) +
            currency('Цель', g.target) +
            currency('Осталось', left) +
            '<p class="muted">' +
            (left
              ? g.date < today()
                ? 'Срок прошёл'
                : 'По ' + money(monthlySaving(g)) + ' в месяц до ' + dateText(g.date, true)
              : 'Цель достигнута') +
            '</p>',
          i,
          'contract',
        ) + (left ? btn('contribute', 'Пополнить цель', i, 'wide') : '') + '</div>';
      })
      .join('') || '<section class="pane planStart"><h2>Пока нет целей</h2><p>Добавьте сумму и дату. Баланс покажет, сколько откладывать каждый месяц.</p></section>') +
    '</div>'
  );
}
function insights() {
  signals = findPatterns(state.records, today(),budget(state).record).filter(
    (s) => !state.dismissed.includes(s.key) && (viewer === 'all' || viewer === ownerOf(s.r)),
  );
  const render = (sub) =>
    signals
      .map((s, i) =>
        Boolean(s.subscription) !== sub
          ? ''
          : '<section class="pane signal"><div class="row"><span class="tag">' +
            s.kind +
            '</span><b>' +
            money(s.r.fact) +
            '</b></div><h2>' +
            esc(s.r.name) +
            '</h2><small>' +
            esc(person(s.r)) +
            ' · ' +
            dateText(s.r.date, true) +
            ' · ' +
            esc(categoryOf(s.r)) +
            '</small><p>' +
            esc(s.note) +
            (s.next ? ' · ожидаемая дата ' + dateText(s.next, true) : '') +
            '</p><div class="row">' +
            (sub?btn('addSeries','В регулярные платежи',i,'primary'):'')+
            btn('signal', 'Проверить', i) +
            btn('ignore', 'Скрыть', i, 'subtle') +
            '</div></section>',
      )
      .join('') || '<p class="muted">Нет совпадений</p>';
  return (
    '<p class="muted hint">Проверьте совпадения. В календарь попадут только те подписки, которые вы добавите.</p><details><summary>Как работает поиск</summary><p>За год ищем три похожих списания с интервалами 6–8 или 25–35 дней и разбросом суммы до 12%. Учитываем категорию подписок. За 90 дней отмечаем близкие повторы и траты от трёх медиан категории с превышением минимум на 1 000 ₽ при пяти прошлых покупках.</p></details><h2>Подписки и повторы</h2><div class="loanCards">' +
    render(true) +
    '</div><h2>Необычные расходы</h2><div class="loanCards">' +
    render(false) +
    '</div>' +
    (state.dismissed.length ? btn('unhide', 'Вернуть скрытые · ' + state.dismissed.length) : '')
  );
}
export function resetPlanningScope(){viewer='all';signals=[];}
export function planning(f, render) {
  if(!state.familyEnabled)viewer='all';
  month = month || today().slice(0, 7);
  $('planning').innerHTML =
    '<div class="row filters"><h1>Планирование</h1>' +
    field('Участник', select('viewer', roles(), viewer)) +
    '</div><nav class="tabs planTabs">' +
    Object.entries({ budget: 'Бюджеты', goals: 'Цели', signals: 'Подписки и аномалии' })
      .map(([k, t]) => btn('planTab', t, k, k === tab ? 'on' : ''))
      .join('') +
    '</nav>' +
    (tab === 'budget' ? budgets() : tab === 'goals' ? goals(f) : insights());
  $('planning').querySelector('[name=viewer]').onchange = (e) => {
    viewer = e.target.value;
    render();
  };
  if ($('budgetMonth'))
    $('budgetMonth').onchange = (e) => {
      if (e.target.value) month = e.target.value;
      render();
    };
}
export function planAction(action, id, { openForm, render, save, entry, all = false }) {
  if (action === 'planTab') {
    if (all) viewer = 'all';
    tab = id;
    render();
    return;
  }
  if(action==='addSeries'){
    const s=signals[id],r=s.r;
    const account=state.accounts.find(a=>a.id===r.accountId);
    const existing=new Set(state.records.filter(x=>['expense','extra'].includes(x.type)&&ownerOf(x)===ownerOf(r)&&
      (!x.accountId||!r.accountId||x.accountId===r.accountId)&&merchantKey(x.name)===merchantKey(r.name)).map(x=>x.date));
    const datesFor=v=>Array.from({length:Number(v.count)},(_,i)=>v.period==='week'?offset(v.next,7*i):
      s.period==='month'&&s.next===v.next?monthlyDate(s.anchor,s.step+i):monthlyDate(v.next,i)).filter(date=>!existing.has(date));
    openForm('Добавить в регулярные платежи',
      '<h3>'+esc(r.name)+'</h3><p>'+esc(person(r))+(account?' · '+esc(account.alias||account.source)+' • '+esc(account.mask):'')+'</p>'+
      '<details><summary>По истории списаний · '+s.ref.length+'</summary>'+s.ref.map(i=>entry(i)).join('')+'</details>'+
      field('Сумма списания, ₽',cashField('price',r.fact))+
      field('Следующее списание',dateField('next',s.next,today()))+
      '<div class="pair">'+field('Повторять',select('period',{month:'Ежемесячно',week:'Еженедельно'},s.period))+
      field('Число списаний','<input required type="number" min="1" max="120" name="count" value="'+(s.period==='week'?52:12)+'">')+'</div>'+
      '<div class="summary seriesPreview" role="status" id="seriesPreview"></div>'+
      '<p>Подписка будет выделена жёлтым. Деньги резервируются сверх дневного лимита. Прошлые покупки останутся без изменений.</p>',
      v=>{
        const plan=cents(v.price),seriesId=crypto.randomUUID();
        if(!plan){alert('Укажите сумму больше нуля.');return false;}
        const dates=datesFor(v);
        if(dates.at(-1)>end){alert('Сократите период повторения.');return false;}
        if(!dates.length){alert('Все эти даты уже есть в календаре.');return false;}
        const rows=dates.map(date=>({id:crypto.randomUUID(),seriesId,name:r.name,accountId:r.accountId||null,
          owner:ownerOf(r),ownerOverride:!!r.ownerOverride,date,type:'extra',category:'Подписки',plan,fact:null}));
        state.records.push(...rows);
      },'Добавить в календарь');
    const e=form.elements;
    const preview=()=>{
      const out=$('seriesPreview');
      if(!form.checkValidity()||!cents(e.price.value)){out.textContent='Укажите сумму, дату и число списаний.';return;}
      const dates=datesFor(Object.fromEntries(new FormData(form)));
      const skipped=Number(e.count.value)-dates.length;
      out.textContent=dates.length?'Добавим '+dates.length+' на '+money(dates.length*cents(e.price.value))+
        ' · последнее списание '+dateText(dates.at(-1),true)+(skipped?' · пропустим совпадения ('+skipped+')':''):'Все эти даты уже в календаре.';
    };
    let defaultCount=true,defaultDate=true;
    form.oninput=event=>{
      if(event.target===e.count)defaultCount=false;
      if(event.target===e.next)defaultDate=false;
      if(event.target===e.period){
        const weekly=e.period.value==='week';
        if(defaultCount)e.count.value=weekly?52:12;
        if(defaultDate){
          let n=1;
          const next=()=>weekly?offset(r.date,n*7):monthlyDate(r.date,n);
          while(next()<today())n++;
          e.next.value=e.period.value===s.period?s.next:next();
        }
      }
      preview();
    };
    preview();
    return;
  }
  if (action === 'signal') {
    const s = signals[id];
    openForm(s.kind, '<p>' + esc(s.note) + '</p>' + s.ref.map((i) => entry(i)).join(''));
    return;
  }
  if (action === 'ignore') {
    state.dismissed.push(signals[id].key);
    save();
    return;
  }
  if (action === 'unhide') {
    state.dismissed = [];
    save();
    return;
  }
  const goal = action === 'editGoal';
  const items = goal ? state.goals : state.budgets;
  const current = items[id];
  const g = current || {
    owner: !state.familyEnabled?'me':viewer === 'all' && goal ? 'shared' : viewer,
    name: '',
    date: today(),
    saved: 0,
  };
  const choices = [
    ...new Set([
      ...Object.keys(mapping),
      ...state.records.filter(budget(state).record).filter((r) => ['expense', 'extra'].includes(r.type)).map(categoryOf),
      ...state.budgets.filter(b=>b.owner==='all'||budget(state).owned(b)).map((b) => b.category),
    ]),
  ];
  openForm(
    goal ? 'Финансовая цель' : 'Месячный бюджет',
    goal
      ? field('Название', '<input required name="title" maxlength="80" value="' + esc(g.name) + '">') +
          field('Для кого', select('owner', people(), g.owner)) +
          field('Нужно накопить, ₽', cashField('target', g.target)) +
          field('Уже отложено, ₽', cashField('saved', g.saved)) +
          field('Срок', dateField('day', g.date)) +
          field('Как учитывать цель',select('protect',{yes:'Копить к сроку',no:'Только отслеживать'},g.protect===false?'no':'yes'))+
          '<p>В режиме накопления остаток цели учитывается в прогнозе до её срока. Уже отложенные деньги защищены в обоих режимах.</p>'
      : field('Чей бюджет', select('owner', roles(), g.owner)) +
          field(
            'Категория',
            '<input required name="category" list="available" maxlength="90" value="' +
              esc(g.category || '') +
              '"><datalist id="available">' +
              choices.map((n) => '<option>' + esc(n) + '</option>').join('') +
              '</datalist>',
          ) +
          field('На месяц, ₽', cashField('amount', g.amount)),
    (v) => {
      const item = goal
        ? {
            owner: v.owner,
            name: v.title.trim(),
            date: v.day,
            target: cents(v.target),
            saved: cents(v.saved), protect:v.protect==='yes',
          }
        : {
            owner: v.owner,
            familyOnly:state.familyEnabled&&v.owner==='all',
            category: categoryOf({ category: v.category.trim() }),
            amount: cents(v.amount),
          };
      const invalid=(name,message)=>{
        const input=form.elements[name];
        input.setCustomValidity(message);
        input.reportValidity();
        return false;
      };
      if(goal){
        if(!item.name)return invalid('title','Укажите название цели.');
        if(!item.target)return invalid('target','Сумма цели должна быть больше нуля.');
        if(item.saved>item.target)return invalid('saved','Уже отложено больше суммы цели. Уточните одну из сумм.');
      }else{
        if(!v.category.trim())return invalid('category','Укажите категорию расходов.');
        if(!item.amount)return invalid('amount','Лимит должен быть больше нуля.');
        if(items.some(x=>x!==current&&x.category===item.category&&
          (x.owner===item.owner||!state.familyEnabled&&['all','me'].includes(x.owner)&&!x.familyOnly)))
          return invalid('category','Лимит для этой категории уже задан. Откройте его, чтобы изменить сумму.');
      }
      items[current ? Number(id) : items.length] = item;
    },
  );
  form.oninput=()=>{for(const el of form.querySelectorAll('input:invalid'))el.setCustomValidity('');};
  if (current) {
    form.insertAdjacentHTML(
      'beforeend',
      btn('removePlan', goal ? 'Удалить цель и освободить сумму' : 'Удалить лимит', id, 'danger wide'),
    );
    form.lastElementChild.onclick = () => {
      if (confirm('Удалить запись? Операции сохранятся.')) {
        items.splice(Number(id), 1);
        modal.close();
        save();
      }
    };
  }
}
