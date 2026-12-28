import { $, state, escapeText as esc, people, categoryOf, mapping, today, money, person } from './core.js';
import { field, select, cashField, form, cents } from './controls.js';
import {groupShares,pairShares} from './settlements.js';

import { run } from './finance.js';

export function shares(month, mode = state.splitMode || '50', custom = state.splitShare ?? 50, special=state.categoryShares||[],includeBills=state.splitBills) {
  if(arguments.length===1 && state.monthlyGroups?.[month])return groupShares(state,month,state.monthlyGroups[month]);
  return pairShares(state,month,mode,custom,special,includeBills);
}
const pct = r => (r * 100).toLocaleString('ru-RU', {maximumFractionDigits: 2}) + '%';
export function splitDialog(openForm) {
  const names=people();
  const ids=Object.keys(names).filter(k=>k!=='shared');
  const groupUI=ids.length>2;
  const groupFields=groupUI?
    field('Кто делит расходы в этом месяце',select('allocation',{pair:'Основная пара',group:'Выбрать участников'},'pair'))+
    '<section id="groupFields" hidden>'+field('Пропорция',select('groupMode',{equal:'Поровну',income:'По личным доходам',weights:'Задать доли'},'equal'))+
    '<small id="weightsHelp">Например, при долях 2, 1 и 1 первый участник берёт половину.</small>'+
    ids.map(id=>'<div class="row"><label class="remember"><input name="join_'+id+'" type="checkbox">'+esc(names[id])+'</label>'+
      '<label>Долей<input type="number" step="1" min="1" max="10000" required name="weight_'+id+'" aria-label="Долей · '+esc(names[id])+'"></label></div>').join('')+
    '<p>Выбор действует только для указанного месяца и заменяет правила пары для всех категорий.</p></section>':'';
  const categories=[...new Set([...Object.keys(mapping),...state.records.filter(r=>r.owner==='shared').map(categoryOf),...(state.categoryShares||[]).map(r=>r.name)])];
  const parts=new Map((state.categoryShares||[]).map(r=>[r.name,r.share]));
  const rules=()=>categories.flatMap((name,i)=>{
    const value=form.elements['part'+i].value;
    return value===''?[]:[{name,share:Number(value)}];
  });
  openForm('Общие расходы',
    field('За месяц', '<input required name="period" type="month" value="' + today().slice(0,7) + '">') +
    groupFields+'<section id="pairFields">'+
    field('Доли пары для всех месяцев', select('split', {
      '50':'50 / 50', '60':'60 / 40', income:'По личным доходам', custom:'Своя пропорция'
    }, state.splitMode || '50')) +
    field('Ваша доля, %', '<input required type="number" min="0" max="100" step="0.01" name="share" value="' + (state.splitShare ?? 50) + '">') +

    '<details><summary>Исключения по категориям</summary><p>Введите свою долю от 0 до 100%. Пустое поле оставляет общую пропорцию.</p><div class="loanFields">'+
      categories.map((name,i)=>field(esc(name)+' · %','<input type="number" step="0.01" min="0" max="100" name="part'+i+'" value="'+(parts.get(name)??'')+'">')).join('')+'</div></details>'+
    '</section><label class="remember"><input name="splitBills" type="checkbox" '+(state.splitBills?'checked':'')+'>Включить общие кредитные взносы в доли</label>'+
    '<div class="summary" id="splitResult" aria-live="polite"></div>' +
    '<p>Здесь операции с общим владельцем, включая историю выписок. Взносы включайте, если сами покупки по ним не учтены. Разбивка не меняет баланс и не создаёт переводы.</p>',
    v => {
      if(groupUI&&v.allocation==='group'){
        const config=readGroup();
        if(Object.keys(config.weights).length<2){alert('Выберите минимум двух участников.');return false;}
        state.monthlyGroups={...state.monthlyGroups,[v.period]:config};
        return;
      }
      if(state.monthlyGroups)delete state.monthlyGroups[v.period];
      state.splitBills=!!v.splitBills;
      state.splitMode = v.split;
      state.categoryShares=rules();
      if (v.share) state.splitShare = Number(v.share);
    });
  const e=form.elements;
  const readGroup=()=>({
    mode:e.groupMode.value,bills:e.splitBills.checked,
    weights:Object.fromEntries(ids.filter(id=>e['join_'+id].checked).map(id=>[id,e.groupMode.value==='weights'?Number(e['weight_'+id].value):1]))
  });
  const restore=()=>{
    const saved=state.monthlyGroups?.[e.period.value];
    e.allocation.value=saved?'group':'pair';
    e.groupMode.value=saved?.mode||'equal';
    e.splitBills.checked=saved?.bills??!!state.splitBills;
    for(const id of ids){
      e['join_'+id].checked=!saved||!!saved.weights[id];
      e['weight_'+id].value=saved?.weights[id]||1;
    }
  };
  if(groupUI)restore();
  const update = event => {
    const {period, split, share} = form.elements;
    if(groupUI&&event?.target===period)restore();
    if(groupUI&&event?.target===e.allocation)e.splitBills.checked=e.allocation.value==='pair'?!!state.splitBills:state.monthlyGroups?.[period.value]?.bills??!!state.splitBills;
    const multi=groupUI&&e.allocation.value==='group';
    $('pairFields').hidden=multi;
    if(groupUI){
      $('groupFields').hidden=!multi;
      $('weightsHelp').hidden=e.groupMode.value!=='weights';
      for(const field of $('pairFields').querySelectorAll('input,select'))field.disabled=multi;
      for(const id of ids){
        const w=e['weight_'+id];
        w.parentElement.hidden=w.disabled=!multi||e.groupMode.value!=='weights'||!e['join_'+id].checked;
      }
      if(multi){
        const config=readGroup();
        if(!period.value||Object.keys(config.weights).length<2||ids.some(id=>!e['weight_'+id].validity.valid&&!e['weight_'+id].disabled)){
          $('splitResult').textContent='Выберите месяц, минимум двух участников и целые доли от 1 до 10 000.';
          return;
        }
        const a=groupShares(state,period.value,config);
        const saved=JSON.stringify(config)===JSON.stringify(state.monthlyGroups?.[period.value]);
        $('splitResult').innerHTML='<strong>Потрачено вместе · '+money(a.total)+'</strong>'+
          (a.fallback?'<p>Личных доходов за месяц пока нет. Делим поровну.</p>':'')+
          a.members.map(m=>'<div class="row"><span>'+esc(names[m.id])+' · '+pct(m.ratio)+'</span><b>'+money(m.fact)+'</b></div>'+
            '<small>С личного счёта '+money(m.paid)+' · в плане '+money(m.planned)+(m.returned?' · переводы за вычетом полученных '+money(m.returned):'')+'</small>').join('')+
          '<h3>Взаиморасчёты за месяц</h3>'+
          (a.payments.map(p=>'<div class="row"><span>'+esc(names[p.from])+' → '+esc(names[p.to])+'</span><b>'+money(p.value)+'</b></div>').join('')||'<p>Все рассчитались.</p>')+
          '<p>В долях учтены все общие траты. Во взаиморасчётах учитываем только личные счета выбранных участников. Исключено '+money(a.unassigned)+'.</p>'+
          (a.excludedTransfers?'<p>Переводы за пределами группы · '+money(a.excludedTransfers)+'</p>':'')+
          (saved?'<button type="button" class="wide" data-action="moveMoney">Записать перевод ›</button>':'<p>Сохраните выбор для этого месяца перед записью перевода.</p>');
        return;
      }
    }
    share.disabled = share.parentElement.hidden = split.value !== 'custom';
    if (!period.value || (!share.disabled && !share.validity.valid)) { $('splitResult').textContent = 'Проверьте месяц и долю.'; return; }
    const a = shares(period.value, split.value, Number(share.value),rules(),form.elements.splitBills.checked);
    const effective=a.total?a.mine/a.total:a.ratio;
    const row = (name, part, fact, plan) => '<div class="row"><span>' + esc(name) + ' · ' + pct(part) +
      '</span><b>' + money(fact) + '</b></div><small>В плане ещё ' + money(plan) + '</small>';
    $('splitResult').innerHTML = '<strong>Потрачено вместе · ' + money(a.total) + '</strong>' +
      '<div class="ratio"><i style="width:' + effective*100 + '%"></i></div>' +
      row(people().me, effective, a.mine, a.myPlan) +
      row(people().partner, 1-effective, a.total-a.mine, a.planned-a.myPlan) +
      '<h3>Взаиморасчёты за месяц</h3><p>Оплатили со своих счетов · '+esc(people().me)+' '+money(a.paidMe)+' · '+esc(people().partner)+' '+money(a.paidPartner)+'</p>'+
      '<b>'+(a.net?esc(a.net>0?people().partner:people().me)+' → '+esc(a.net>0?people().me:people().partner)+' · '+money(Math.abs(a.net)):'Долгов друг перед другом нет')+'</b>'+
      '<p>Общий счёт, другие участники и покупки без счёта исключены из взаиморасчётов · '+money(a.unassigned)+'</p>'+
      '<button type="button" class="wide" data-action="moveMoney">Записать перевод ›</button>'+
      (split.value !== 'income' ? '' : a.fallback ? '<p>Нет подтверждённых доходов за месяц. Пока делим поровну.</p>' :
        '<p>Личные доходы за месяц · ' + money(a.me) + ' и ' + money(a.partner) + '. Доли обновляются при пополнениях.</p>');
  };
  form.oninput = update;
  update();
}
export function rulesDialog(openForm) {
  const rules = state.merchantRules;
  openForm('Правила категорий',
    '<p>Отметьте «Запомнить категорию» в покупке. Новые покупки с таким же названием получат эту категорию при вводе и импорте. Для удаления отметьте правила ниже.</p>' +
    (rules.map((r,i) => '<label class="remember wide"><input type="checkbox" name="forget' + i + '">' +
      esc(r.name) + ' → ' + esc(r.category) + '</label>').join('') || '<p>Сохранённых правил пока нет.</p>'),
    rules.length ? v => { state.merchantRules = rules.filter((r,i) => !v['forget'+i]); } : null,
    'Удалить отмеченные');
}
export function monthlySaving(g,now=today()){
  const index=d=>Number(d.slice(0,4))*12+Number(d.slice(5,7));
  return Math.ceil(Math.max(0,g.target-g.saved)/Math.max(1,index(g.date)-index(now)+1));
}
export function suggestedSaving(g,f,allocated=0){
  if(f.health.difference!==0||f.firstShort||f.health.issues.some(x=>x.id==='card'))return 0;
  let room=f.free;
  // A protected goal already consumes cash on its deadline. Moving that
  // reserve forward only changes balances strictly before the deadline.
  if(g.protect!==false&&g.date>=today()&&g.date<=f.end){
    room=f.actual-f.reserve;
    for(const d of Object.values(f.days))if(d.low!=null&&d.date<g.date)room=Math.min(room,d.low-f.reserve);
  }
  return Math.max(0,Math.min(monthlySaving(g),room-allocated));
}
export function contribute(i, f, openForm, suggestion) {
  const g = state.goals[i], left = g.target - g.saved;
  const available = Math.max(0, f.actual - f.reserve);
  openForm('Пополнить цель',
    '<b>' + esc(g.name) + ' · ' + esc(person(g)) + '</b><p>До цели ' + money(left) +
    '. Вне резерва сейчас ' + money(available) + '.</p>' +
    field('Отложить из остатка, ₽', cashField('addGoal', (suggestion??suggestedSaving(g,f))||null)) +
    '<div id="goalPreview" class="summary" role="status"></div><p>Сумма останется в балансе и будет защищена от трат. Банковского перевода не будет.</p>',
    v => {
      const n = cents(v.addGoal);
      if (!n || n > left || n > available || project(n).firstShort) {
        alert('Проверьте сумму и запас на платежи.'); return false;
      }
      g.saved += n;
    }, 'Отложить');
  function project(n) {
    return run({additionalReserve:n,goal:g});
  }
  form.oninput = () => {
    const n = cents(form.elements.addGoal.value);
    const invalid = !n || n > left || n > available || !form.elements.addGoal.validity.valid;
    const after = invalid ? null : project(n);
    $('goalPreview').textContent = invalid ? 'Можно указать до ' + money(Math.min(available, left)) :
      after.firstShort ? 'Не хватит до резерва · ' + money(after.reserve-after.min) :
      'Лимит в день · ' + money(f.limit) + ' → ' + money(after.limit);
    form.querySelector('[type=submit]').disabled = invalid || !!after.firstShort;
  };
  form.oninput();
}
