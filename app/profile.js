import {switchBudget} from './budget.js';
import { state, $, today, escapeText as esc, money, dateText, offset, end } from './core.js';
import {form,field,select,cents,setCash,cashField,dateField} from './controls.js';
import {accountOptions} from './walletUI.js';
import {generateSalary,generated} from './payroll.js';

export function profile(openForm) {
  const p=state.salary,second=state.partnerSalary;
  let share=p && p.first<p.total?p.first/p.total:0.5;
  const day=(name,n)=>'<input type="number" name="'+name+'" min="1" max="31" required value="'+n+'">';
  const options=accountOptions(true);
  for(const a of state.accounts)if(a.currency)delete options[a.id];
  for (const c of state.cards) delete options[c.accountId];
  const salary=()=> {
    const v=Object.fromEntries(new FormData(form));
    const total=cents(v.net);
    return {total,day:+v.day,first:v.count==='two'?cents(v.first):total,second:+v.second||1,
      from:v.from,account:v.salaryAccount||'',skip:p?.skip||[]};
  };
  openForm('Профиль',
    field('Ваше имя','<input name="me" maxlength="30" value="'+esc(state.me||'')+'" placeholder="Я">')+
    field('Зарплата на руки за месяц, ₽',cashField('net',p?.total,false).replace('min="0"','min="0.01"'))+
    '<div id="payFields">'+
    field('Выплаты',select('count',{one:'Раз в месяц',two:'Дважды в месяц'},p && p.first<p.total?'two':'one'))+
    '<div class="pair">'+field('День первой выплаты',day('day',p?.day||1))+
    field('День второй выплаты',day('second',p?.second||15))+'</div>'+
    field('Первая выплата, ₽',cashField('first',p?.first<p?.total?p.first:null))+
    field('Начать с',dateField('from',p?.from||today(),p?.from||today(),end))+
    field('Куда зачислять',select('salaryAccount',options,p?.account||''))+
    '<div id="payPreview" class="summary" role="status"></div></div>'+
    '<p>Зарплата попадает в план. Подтвердите её в календаре или сопоставьте с выпиской. Пустая сумма отключает расписание. Ручные записи сохраняются.</p>'+
    '<section class="familyPanel"><label class="remember"><input name="familyOn" type="checkbox" '+(state.familyEnabled?'checked':'')+'>Семейный бюджет</label>'+
    '<small>Переключайте бюджеты в шапке. В личном учитываются ваши счета и личные деньги без счёта. В семейном добавляются второй участник и общие счета. Данные сохраняются при переключении.</small>'+
    '<div id="familyOptions"><div class="pair">'+
      field('Второй участник','<input name="partner" maxlength="30" value="'+esc(state.partner||'')+'" placeholder="Партнёр">')+
      field('Общие покупки','<input name="sharedName" maxlength="30" value="'+esc(state.sharedName||'')+'" placeholder="Общее">')+'</div>'+
    field('Новые расходы',select('purchaseOwner',{account:'По владельцу счёта',me:'Мои',partner:'Второго участника',shared:'Общие',...state.members},state.purchaseOwner||'account'))+
    field('Как делить общие траты',select('splitMode',{'50':'Поровну','60':'60 / 40',income:'По фактическим доходам',custom:'Своя пропорция'},state.splitMode||'50'))+
    field('Моя доля, %','<input type="number" step="0.01" required min="0" max="100" name="splitShare" value="'+(state.splitShare??50)+'">')+
    '<p>Для отдельных категорий можно задать другие доли в «Сегодня» → «Общие расходы».</p>'+
    '<details '+(second?'open':'')+'><summary>Зарплата второго участника</summary>'+
    field('За месяц на руки, ₽',cashField('partnerNet',second?.total,false))+
    '<div id="secondPay"><div class="pair">'+field('День выплаты',day('partnerDay',second?.day||1))+
    field('Начать с',dateField('partnerFrom',second?.from||today(),second?.from||today(),end))+'</div>'+
    field('Счёт зачисления',select('partnerAccount',options,second?.account||''))+
    '<div class="pair">'+field('Первая часть, ₽',cashField('partnerFirst',second&&second.first<second.total?second.first:null,false))+
    field('День второй части',day('partnerSecond',second?.second||15))+'</div>'+
    '<small>При одной выплате оставьте первую часть пустой.</small><p id="partnerPreview" role="status"></p></div></details></div></section>',
    v=>{
      if(!preview()){
        const invalid=form.querySelector('[aria-invalid="true"]');
        if(invalid?.closest('details'))invalid.closest('details').open=true;
        invalid?.focus();
        return false;
      }
      if(v.net && e.from.value<state.openingTime.slice(0,10)) {alert('Для зарплаты выберите дату не раньше исходного остатка.');return false;}
      if(v.familyOn){
        const total=cents(v.partnerNet||0),first=v.partnerFirst?cents(v.partnerFirst):total;
        state.partnerSalary=total?{total,first,day:+v.partnerDay,second:+v.partnerSecond||15,from:v.partnerFrom,account:v.partnerAccount||'',skip:second?.skip||[]}:null;
        state.partner=v.partner.trim()||'Партнёр';
        state.sharedName=v.sharedName.trim()||'Общее';
        state.purchaseOwner=v.purchaseOwner;
        state.splitMode=v.splitMode;
        if(v.splitShare)state.splitShare=Number(v.splitShare);
      }
      switchBudget(state,!!v.familyOn);
      state.me=v.me.trim()||'Я';
      state.salary=v.net?salary():null;
    },'Сохранить профиль');
  const e=form.elements;
  function preview(event) {
    for(const input of form.querySelectorAll('[aria-invalid]'))input.removeAttribute('aria-invalid');
    const family=e.familyOn.checked;
    for(const opt of e.salaryAccount.options){
      const a=state.accounts.find(x=>x.id===opt.value);
      opt.hidden=!family&&!!a&&a.owner!=='me'&&!opt.selected;
    }
    $('familyOptions').hidden=!family;
    for(const input of $('familyOptions').querySelectorAll('input,select'))input.disabled=!family;
    e.splitShare.parentElement.hidden=e.splitShare.disabled=!family||e.splitMode.value!=='custom';
    $('secondPay').hidden=!family||!cents(e.partnerNet.value);
    for(const input of $('secondPay').querySelectorAll('input,select'))input.disabled=$('secondPay').hidden;
    const total=cents(e.partnerNet.value),part=cents(e.partnerFirst.value);
    const split=!!e.partnerFirst.value&&part<total;
    e.partnerSecond.parentElement.hidden=e.partnerSecond.disabled=$('secondPay').hidden||!split;
    let problem='';
    if(family&&total){
      if(e.partnerFirst.value&&(!part||part>total)){
        problem='Первая часть должна быть больше нуля и не больше зарплаты.';
        e.partnerFirst.setAttribute('aria-invalid','true');
      }else if(split&&e.partnerDay.value===e.partnerSecond.value){
        problem='Выберите разные дни выплат второго участника.';
        e.partnerSecond.setAttribute('aria-invalid','true');
      }
    }
    const note=$('partnerPreview');
    note.textContent=problem||(split?'Вторая выплата · '+money(total-part):'');
    note.classList.toggle('warn',!!problem);
    const off=!e.net.value;
    $('payFields').hidden=off;
    const twice=e.count.value==='two';
    for (const k of ['first','second']) e[k].parentElement.hidden=!twice;
    for (const input of $('payFields').querySelectorAll('input,select'))
      input.disabled=off||(!twice && ['first','second'].includes(input.name));
    if(off) return !problem;
    if(twice && (event?.target===e.net || !e.first.value && event?.target===e.count))
      setCash(e.first,Math.round(cents(e.net.value)*share));
    const q=salary(), box=$('payPreview');
    if(!e.net.validity.valid||$('payFields').querySelector(':invalid')){
      box.textContent='Проверьте сумму и дату выплаты.';
      return false;
    }
    if(twice&&(!q.first||q.first>=q.total||q.second===q.day)){
      const same=q.second===q.day;
      (same?e.second:e.first).setAttribute('aria-invalid','true');
      box.textContent=same?'Выберите разные дни выплат.':'Первая выплата должна быть больше нуля и меньше зарплаты.';
      return false;
    }
    if(event?.target===e.first) share=q.first/q.total;
    if(!family&&q.account&&state.accounts.some(a=>a.id===q.account&&a.owner!=='me')){
      box.textContent='Зарплата на этот счёт входит только в семейный бюджет. Для личного бюджета выберите свой счёт или зачисление без привязки.';
      return !problem;
    }
    const next=generateSalary({...state,salary:q,familyEnabled:family},offset(q.from>today()?q.from:today(),400))
      .filter(r=>generated(r)&&r.owner==='me'&&r.date>=today()).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,3);
    box.innerHTML=(twice?'<p>'+q.day+'-го · '+money(q.first)+'<br>'+q.second+'-го · '+money(q.total-q.first)+'</p>':'')+
      '<b>Ближайшие новые выплаты</b>'+next.map(r=>'<div class="row"><span>'+dateText(r.date,true)+'</span><b>'+money(r.plan)+'</b></div>').join('')+
      '<p>Совпадающие выплаты пропускаются. Если числа нет в месяце, выплата переносится на последний день.</p>';
    return !problem;
  }
  form.oninput=preview;
  preview();
}
