import {currencies} from './portfolio.js';
import {bankSource,nativeText} from './currency.js';
import {currencyBalances,rubles} from './fx.js';
import {rawMoney} from './controls.js';
import {budget} from './budget.js';
import { $,state,people,person,today,money,accountTitle,escapeText as esc,sourceKey,setOwner,offset,dateText } from './core.js';
import { field,setCash,cashField,form,select,cents,dateField } from './controls.js';
import { byAccount,linked,cardActivity,cardBreakdown } from './cards.js';
import { createAccount } from './accounts.js';
import { balances,stamp } from './wallet.js';
import { debt } from './creditTools.js';
import { groups } from './loans.js';

export function cardLine(c) {
  const account=state.accounts.find(a=>a.id===c.accountId);
  const i=state.accounts.indexOf(account);
  const parts=cardBreakdown(c),n=parts.total;
  const due=nextDue(c);
  return '<div class="cardLine"><button type="button" class="line" data-action="editAccount" data-id="'+i+'"><div>'+
    esc(accountTitle(account))+'<small>Долг '+money(n)+' из '+money(c.limit)+'</small></div><b>'+
    (parts.principal>c.limit?'Сверх лимита '+money(parts.principal-c.limit):'Доступно '+money(parts.available))+' ›</b></button>'+
    '<small>Основной долг '+money(parts.principal)+' · проценты '+money(parts.interest)+'</small>'+
    (c.grace?'<p class="'+(parts.grace&&c.grace.due<today()?'warn':'')+'">'+
      (!parts.grace?'Платёж для льготы внесён':(c.grace.due<today()?'Льготный срок прошёл · ':'Для льготы '+(c.planGrace?'в плане':'вне бюджета')+' до '+dateText(c.grace.due,true)+' · ')+money(parts.grace))+'</p>':'')+
    (due?'<small>К '+dateText(due.date,true)+' · '+money(due.plan-(due.fact||0))+'</small>':'')+
    (n?'<button type="button" class="wide" data-action="payCard" data-id="'+i+'">Внести платёж</button>':'')+'</div>';
}
export function accountsView(openForm){
  const foreign=currencyBalances(state,today());
  const cash=balances(state,today()),scope=budget(state);
  openForm(scope.family?'Счета семьи':'Мои счета',
    '<div class="walletTools"><button type="button" class="primary" data-action="addAccount">＋ Счёт</button>'+
    '<button type="button" data-action="balance">Изменить остатки</button><button type="button" data-action="exchange">Обмен валют</button></div>'+
    [...new Set([...foreign].filter(([id])=>scope.account(id)).map(([,v])=>v.currency))].map(code=>'<button type="button" data-action="editRate" data-id="'+code+'">Курс '+code+' · '+esc(state.fxRates[code].rate)+' ₽</button>').join('')+
    (state.accounts.some(scope.owned)?'<p>Нажмите на счёт, чтобы изменить название или тип.</p>':'<p>Добавьте счёт вручную или загрузите выписку.</p>')+
    state.accounts.map((a,i)=>!scope.owned(a)?'':byAccount(a.id)?cardLine(byAccount(a.id)):
      '<button type="button" class="line" data-action="editAccount" data-id="'+i+'"><div>'+esc(accountTitle(a))+
      '<small>'+esc(person(a))+' · '+(a.currency?nativeText(foreign.get(a.id).amount,a.currency):'дебетовый счёт')+'</small></div><b>'+money(cash.get(a.id))+' ›</b></button>').join('')+
    (state.familyEnabled&&state.accounts.length?'<button type="button" class="wide" data-action="assignOwners">Владельцы счетов</button>':''));
}

const nextDue = c=>state.records.filter(r=>!r.history && r.type==='loan' && linked(r)===c && r.plan>(r.fact||0)).sort((a,b)=>a.date.localeCompare(b.date))[0];
export function editAccount(i,openForm,after) {
  const a=state.accounts[i], current=a&&byAccount(a.id);
  const gs=groups();
  const options={new:'Новая карта'};
  gs.forEach((g,index)=>{if(!linked(g)) options[index]=g.name+' · '+person(g);});
  const oldCash=a?balances(state,today()).get(a.id):0;
  const g=current && gs.find(x=>linked(x)===current);
  const breakdown=current?cardBreakdown(current):null;
  const existingDue=current && nextDue(current);
  const percent=current?.minimum?.percent;
  const dueValue=existingDue?existingDue.plan-(existingDue.fact||0):null;
  openForm(a?'Настройки счёта':'Новый счёт',
    field('Название','<input name="alias" maxlength="60" placeholder="Например, Основной" value="'+esc(a?.alias||'')+'">')+
    (a?'<p>'+esc(a.source)+' · •• '+esc(a.mask)+'</p>':
      '<div class="pair">'+field('Банк или источник','<input required name="source" maxlength="60" placeholder="Банк">')+
      field('Последние цифры','<input required name="mask" inputmode="numeric" pattern="[0-9]{1,6}" maxlength="6" placeholder="Как в выписке">')+'</div>')+
    field('Владелец',select('owner',people(),a?.owner||'me'))+
    '<details><summary>Вид на главной</summary><div class="pair">'+
      field('Цвет',select('color',{'':'Авто',blue:'Синий',rose:'Бордовый',gold:'Золотой',pine:'Зелёный'},state.accountLooks?.[a?.id]?.color||''))+
      field('Значок',select('icon',{'':'Карта','★':'★','◆':'◆','₽':'₽','♥':'♥'},state.accountLooks?.[a?.id]?.icon||''))+'</div></details>'+
    (current?'<p>Кредитная карта · '+esc(current.name)+'</p>':field('Тип счёта',select('accountType',{cash:'Свои деньги',credit:'Кредитная карта'},'cash')))+
    (!a?field('Валюта счёта',select('currency',Object.fromEntries(currencies.map(x=>[x,x])),'RUB'))+
      field('Курс за единицу, ₽','<input name="accountRate" inputmode="decimal" class="unitInput" maxlength="24" required>'):'')+
    '<div id="cardFields"><small>Из выписки нужны лимит, долг и ближайший минимум. Начисленные проценты уже входят в долг.</small>'+
    (current?'':(Object.keys(options).length>1?field('Если долг уже добавлен, выберите его',select('link',options,'new')):'<input type="hidden" name="link" value="new">'))+
    '<div class="pair">'+field('Лимит, ₽',cashField('cardLimit',current?.limit))+
    field('Общий долг, ₽',cashField('cardDebt',breakdown?.total??0))+'</div>'+
    '<div class="pair">'+field('Ставка, % годовых','<input name="apr" type="number" step="0.001" min="0" max="999" value="'+(g?.meta?.rate??current?.rate??0)+'" required>')+
    field('Проценты в долге, ₽',cashField('charged',breakdown?.interest||0,false))+'</div>'+
    '<div class="summary" id="cardHint"></div>'+ 
    '<div id="cardDue"><div class="pair">'+
      field('Минимум, % от долга','<input type="number" step="0.01" min="0.01" max="100" name="minPercent" placeholder="Например, 5" value="'+(percent??'')+'">')+
      field('Или фиксированно, ₽',cashField('minimum',percent?null:dueValue,false))+'</div>'+
      field('Внести до',dateField('due',existingDue?.date||offset(today(),20),existingDue?.date<today()?existingDue.date:today()))+
    '<label class="remember"><input name="repeatMin" type="checkbox" '+(current?.minimum?.repeat===false?'':'checked')+'>Повторять минимум каждый месяц</label>'+
    '<small>Будущие суммы ориентировочные. Обновляйте минимум по выписке.</small></div>'+
    '<details id="graceFields" '+(current?.grace?'open':'')+'><summary>Льготный период · по желанию</summary>'+
    '<div class="pair">'+field('Осталось для льготы, ₽',cashField('graceAmount',current?.grace?breakdown.grace:null,false))+
    field('Внести до','<input type="date" name="graceDate" value="'+(current?.grace?.due||'')+'">')+'</div>'+
    '<label class="remember"><input type="checkbox" name="planGrace" '+(current?.planGrace?'checked':'')+'>Зарезервировать деньги для сохранения льготы</label>'+
    '<p>По умолчанию в бюджете только минимум. При включении добавится разница до суммы для льготы.</p></details>'+
    '<div id="minPreview" class="summary" aria-live="polite"></div></div>',
    v=>{
      const account=a||createAccount(v.source,v.mask,v.owner,v.alias);
      const alias=v.alias.trim();
      if(!a&&v.currency&&v.currency!=='RUB'){
        account.currency=v.currency;
        account.source=bankSource(account.source,v.currency);
        if(account.source.length>60){alert('Сократите название банка до 54 символов.');return false;}
      }
      if(!account.source||(!a&&state.accounts.some(x=>sourceKey(x.source,x.mask)===sourceKey(account.source,account.mask)))){
        alert('Проверьте банк и последние цифры. Такой счёт уже может существовать.');return false;
      }
      const credit=current||v.accountType==='credit';
      if(credit&&account.currency){alert('Для кредитной карты нужен отдельный рублёвый счёт.');return false;}
      if(!a&&account.currency&&!state.fxRates?.[account.currency]){
        const rate=rawMoney(v.accountRate);
        try{rubles(100,rate);}catch(err){alert(err.message);return false;}
        state.fxRates={...state.fxRates,[account.currency]:{rate,date:today()}};
      }
      if(credit){
        if(state.salary?.account===account.id||state.partnerSalary?.account===account.id){alert('Сначала измените счёт для зарплаты в профиле.');return false;}
        const loan=current?g:gs[v.link];
        const name=current&&!g?.meta?.first ? alias||accountTitle({...account,alias}) : current?.name||loan?.name||alias||accountTitle(account);
        const owner=v.owner;
        const pct=Number(v.minPercent);
        const minimum=pct?Math.round(cents(v.cardDebt)*pct/100):cents(v.minimum||0);
        if(!current && state.cards.some(x=>{
          const other=state.accounts.find(acc=>acc.id===x.accountId);
          return other&&x.owner===owner&&other.mask.slice(-4)===account.mask.slice(-4);
        })&&!confirm('Уже есть кредитка с таким окончанием. Это другая карта? Если карта та же, отмените добавление и откройте существующий счёт.'))return false;
        if(!cents(v.cardLimit)||gs.some(x=>x!==loan&&x.name===name&&x.owner===owner)){
          alert('Укажите лимит и выберите существующий кредит, если он уже заведён.');return false;
        }
        if(!current && a && !confirm('Этот счёт будет исключён из собственных денег. Его текущий вклад в остаток '+money(oldCash)+'. Проверьте сумму долга по банку.'))return false;
        const interest=cents(v.charged||0), grace=cents(v.graceAmount||0);
        if(minimum>cents(v.cardDebt)){alert('Минимум превышает текущий долг. Проверьте сумму.');return false;}
        if(interest>cents(v.cardDebt)||grace>cents(v.cardDebt)|| (grace&&!v.graceDate)|| (v.planGrace&&(!grace||v.graceDate<today()))){
          $('graceFields').open=true;
          alert('Проверьте проценты, срок и сумму для льготы. Сумма не должна превышать текущий долг.');return false;
        }
        const c={accountId:account.id,name,owner,amount:cents(v.cardDebt),limit:cents(v.cardLimit),date:today(),rate:+v.apr};
        const oldSchedule=(loan?.rows||[]).filter(r=>!r.id.startsWith('minimum:')&&r.plan>(r.fact||0));
        if(oldSchedule.length&&!confirm('Заменить прежний график кредитки минимальным платежом? Выполненные операции сохранятся.'))return false;
        if(loan){
          for(const r of loan.rows){
            r.name=name;r.owner=owner;r.ownerOverride=true;
            if(r.fact)r.plan=r.fact;
          }
          state.records=state.records.filter(r=>!loan.rows.includes(r)||r.fact);
          state.contracts=(state.contracts||[]).filter(x=>x.owner!==loan.owner||x.name!==loan.name);
          state.balances=state.balances.filter(x=>x.owner!==loan.owner||x.name!==loan.name);
        }
        c.minimum=minimum||pct?{...(pct?{percent:pct}:{}),id:crypto.randomUUID(),date:v.due,amount:minimum,repeat:!!v.repeatMin}:null;
        if(current?.minimum && (pct?percent===pct:!percent&&minimum===dueValue) && existingDue?.date===v.due && current.minimum.repeat===!!v.repeatMin)c.minimum=current.minimum;
        c.planGrace=!!v.planGrace;
        const {flow,events:snapshot}=cardActivity(c);
        c.baseline=flow;
        c.interest=interest;
        c.interestSnapshot=Object.fromEntries(snapshot.map(e=>[e.id,e.payment||e.interest]));
        if(current && breakdown.interest===interest && breakdown.total===c.amount){
          c.amount=current.amount;
          c.baseline=current.baseline;
          c.interest=current.interest||0;
          c.interestSnapshot=current.interestSnapshot||{};
        }
        c.grace=grace?{amount:grace,due:v.graceDate,paid:snapshot.reduce((s,e)=>s+(e.payment||0),0)}:null;
        if(current?.grace && v.graceDate===current.grace.due && grace===breakdown.grace && v.graceAmount!=='') c.grace=current.grace;
        if(!current || cents(v.cardDebt)!==breakdown.total) state.walletChecks.push({id:account.id,at:stamp(),delta:0});
        if(current) Object.assign(current,c); else state.cards.push(c);
        state.balances=state.balances.filter(b=>!(b.name===c.name&&b.owner===c.owner));
      }
      if(!a)state.accounts.push(account);
      account.alias=alias;
      state.accountLooks={...state.accountLooks,[account.id]:{color:v.color,icon:v.icon}};
      setOwner(state,account.id,v.owner);
      after(!credit&&!a);
      return false;
    },a?'Сохранить':'Добавить счёт');
  const e=form.elements;
  function refresh(ev){
    const show=current||e.accountType.value==='credit';
    if(!a){
      e.currency.parentNode.hidden=e.currency.disabled=!!show;
      e.accountRate.parentNode.hidden=e.accountRate.disabled=!!show||e.currency.value==='RUB'||!!state.fxRates?.[e.currency.value];
    }
    $('cardFields').hidden=!show;
    $('heading').textContent=show?(a?'Настройки кредитной карты':'Новая кредитная карта'):(a?'Настройки счёта':'Новый счёт');
    if(!a)form.querySelector('[type=submit]').textContent=show?'Добавить карту':'Добавить счёт';
    const loan=current?g:gs[e.link.value];
    if(ev?.target===e.link && !current){
      setCash(e.cardDebt,loan?debt(loan).amount??0:0);
      e.apr.value=loan?.meta?.rate||0;
      if(loan)e.owner.value=loan.owner;
      const next=loan?.rows.find(r=>r.plan>(r.fact||0));
      setCash(e.minimum,next?next.plan-(next.fact||0):null);
      if(next)e.due.value=next.date<today()?today():next.date;
    }
    for(const input of $('cardFields').querySelectorAll('input,select'))input.disabled=!show;
    if(ev?.target===e.minimum&&e.minimum.value)e.minPercent.value='';
    if(ev?.target===e.minPercent&&e.minPercent.value)setCash(e.minimum,null);
    if(ev?.target===e.link)e.minPercent.value='';
    const min=e.minPercent.value?Math.round(cents(e.cardDebt.value)*Number(e.minPercent.value)/100):cents(e.minimum.value||0);
    const fee=Math.min(min,cents(e.charged.value||0));
    const extra=e.planGrace.checked?Math.max(0,cents(e.graceAmount.value||0)-(e.graceDate.value>=e.due.value?min:0)):0;
    $('minPreview').textContent=min||extra?'На ближайший платёж из своих денег '+money(min)+' · проценты '+money(fee)+' · вернётся в лимит '+money(min-fee)+(extra?' · дополнительно для льготы '+money(extra):''):'Без суммы минимума платёж не попадёт в бюджет.';
    const left=cents(e.cardLimit.value)-Math.max(0,cents(e.cardDebt.value)-cents(e.charged.value));
    $('cardHint').textContent=left>=0?'Доступно для покупок · '+money(left):'Сверх лимита · '+money(-left);
  }
  form.oninput=refresh;
  refresh();
}
export function paymentSource(owner,cash=balances(state,today())){
  const scope=budget(state);
  const own=state.accounts.filter(a=>scope.owned(a)&&a.owner===owner&&!a.currency&&!byAccount(a.id));
  return own.find(a=>a.id===state.preferredAccount)?.id||
    own.sort((a,b)=>cash.get(b.id)-cash.get(a.id))[0]?.id||'';
}
export function payCard(index,openForm){
  const c=byAccount(state.accounts[index].id);
  const parts=cardBreakdown(c),owing=parts.total;
  const cash=balances(state,today());
  const sources={'':'Без привязки к счёту · '+money(cash.get(''))};
  for(const a of state.accounts.filter(budget(state).owned)) if(!a.currency&&!byAccount(a.id)) sources[a.id]=accountTitle(a)+' · '+money(cash.get(a.id));
  const pending=state.records.filter(r=>!r.history && r.type==='loan' && linked(r)===c && r.plan>(r.fact||0)).sort((a,b)=>a.date.localeCompare(b.date))[0];
  const rest=pending?pending.plan-(pending.fact||0):0;
  openForm('Платёж по кредитке',
    '<p>'+esc(c.name)+' · долг '+money(owing)+'</p>'+
    field('Откуда списать',select('from',sources,paymentSource(c.owner,cash)))+
    '<div class="pair">'+field('Внести, ₽',cashField('payment',rest?Math.min(rest,owing):null))+
    field('Из них проценты, ₽',cashField('fee',Math.min(rest,parts.interest),false))+'</div>'+
    '<small>Укажите проценты по выписке. Только остаток платежа вернётся в лимит.</small>'+
    (pending?'<label class="remember"><input name="countDue" type="checkbox" checked>Зачесть в ближайший взнос до '+dateText(pending.date,true)+' · '+money(rest)+'</label>':'')+
    '<div class="summary" id="afterCard"></div><p>Запись в приложении. Деньги через банк не переводятся.</p><button class="wide" type="button" data-action="editAccount" data-id="'+index+'">Изменить минимум и дату</button>',
    v=>{
      const amount=cents(v.payment);
      const fee=cents(v.fee||0);
      if(!amount||fee>amount||amount>owing+Math.max(0,fee-parts.interest)){alert('Проверьте сумму платежа и проценты.');return false;}
      const id=crypto.randomUUID();
      state.interestOverrides??={};
      state.interestOverrides[id]=fee;
      if(v.countDue) {
        const part=Math.min(rest,amount);
        pending.plan-=part;
        state.cardMatches??={};
        state.cardMatches[id]={due:pending.id,part,...(c.minimum?.percent?{target:rest}:{})};
      }
      state.records.push({id,date:today(),type:'loan',name:c.name,owner:c.owner,ownerOverride:true,accountId:v.from||null,plan:0,fact:amount,category:'Кредиты'});
    },'Записать погашение');
  let changedFee=false;
  form.oninput=ev=>{
    if(ev?.target===form.elements.fee)changedFee=true;
    const n=cents(form.elements.payment.value);
    const source=cash.get(form.elements.from.value);
    if(!changedFee)setCash(form.elements.fee,Math.min(n,parts.interest));
    const interest=cents(form.elements.fee.value||0);
    const after=owing-n+Math.max(0,interest-parts.interest);
    $('afterCard').innerHTML=interest>n||after<0?'Проверьте сумму и проценты':
      '<div class="row"><span>Счёт списания</span><b class="'+(n>source?'warn':'')+'">'+money(source)+' → '+money(source-n)+'</b></div>'+
      '<div class="row"><span>В проценты</span><b>'+money(interest)+'</b></div>'+
      '<div class="row"><span>В основной долг</span><b>'+money(n-interest)+'</b></div>'+
      (c.planGrace&&c.grace?'<div class="row"><span>Останется для льготы</span><b>'+money(Math.max(0,parts.grace-n))+'</b></div>':'')+
      '<div class="row"><span>Остаток долга</span><b>'+money(after)+'</b></div>'+
      '<div class="row"><span>Доступно по карте</span><b>'+money(Math.min(c.limit,Math.max(0,c.limit-parts.principal+n-interest)))+'</b></div>';
  };
  form.oninput();
}
