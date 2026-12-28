import {$,state,today,money,dateText,accountTitle,escapeText as esc,person,categoryOf} from './core.js';
import {budget} from './budget.js';
import {run} from './finance.js';
import {withMinimums,cardSnapshot,byAccount,cardBreakdown,linked} from './cards.js';
import {field,form,cents,cashField,select} from './controls.js';

// Keep only the newest manual purchase and one candidate per category.
export function recentExpenses(viewer){
  const scope=budget(state,viewer),now=today(),categories=new Map();
  let last;
  state.records.forEach((r,i)=>{
    if(r.type!=='expense'||!r.fact||r.date>now||!scope.record(r))return;
    if(!r.bank&&!r.history&&(!last||last.date<=r.date))last=r;
    const name=categoryOf(r);
    if((categories.get(name)?.date||'')<=r.date)categories.set(name,{name,date:r.date,i});
  });
  const names=[...categories.values()].sort((a,b)=>b.date.localeCompare(a.date)||b.i-a.i).map(x=>x.name);
  return {last,names:[...new Set([...(state.favorites||'').split(',').map(s=>s.trim()).filter(Boolean),...names,'Еда','Авто','Рестораны','Транспорт','Дом и связь','Здоровье'])].slice(0,7)};
}
export function defaultWallet(recent=recentExpenses()){
  const scope=budget(state);
  if(state.preferredAccount&&scope.account(state.preferredAccount))return state.preferredAccount;
  const {last}=recent;
  const credit=last&&byAccount(last.accountId);
  if(last&&(!credit||cardBreakdown(credit).available>0))return last.accountId||'';
  const cash=state.accounts.filter(a=>scope.owned(a)&&!byAccount(a.id));
  return cash.length===1?cash[0].id:'';
}
const line=(key,val)=>'<div class="row"><small>'+key+'</small><strong>'+val+'</strong></div>';
export function purchaseDialog(current,openForm,enter){
  const cash=current.health.sums,scope=budget(state);
  const options=Object.fromEntries([['','Без привязки · '+money(cash.get(''))],...state.accounts.filter(scope.owned).map(a=>{
    const c=byAccount(a.id);
    return [a.id,accountTitle(a)+' · '+(c?'Кредитка':person(a))+' · '+money(c?current.cards.get(a.id).available:cash.get(a.id))];
  })]);
  openForm('Проверить покупку',
    '<p>Расчёт на сегодня. Операция появится в истории только после сохранения в форме расхода.</p>'+
    field('Стоимость, ₽',cashField('trial',null))+field('Откуда оплатить',select('payFrom',options,defaultWallet()))+
    '<div id="trialResult" role="status"></div><button class="primary wide" type="button" disabled id="useTrial">Перейти к оформлению расхода ›</button>');
  const e=form.elements,box=$('trialResult'),btn=$('useTrial');
  function update(){
    btn.disabled=true;
    const value=cents(e.trial.value),id=e.payFrom.value;
    if(!value||!e.trial.checkValidity()){box.textContent='Укажите положительную сумму покупки.';return;}
    if(current.health.difference!==0){box.textContent='Сначала сверьте баланс в разделе «Проверка прогноза».';return;}
    const card=byAccount(id),a=state.accounts.find(x=>x.id===id);
    const owner=scope.family&&state.purchaseOwner&&state.purchaseOwner!=='account'?state.purchaseOwner:a?.owner||'me';
    const item={type:'expense',fact:value,plan:0,name:'',date:today(),accountId:id||null,owner};
    const rows=[...state.records,item],s={...state,records:rows};
    const cards=card?cardSnapshot(s):current.cards;
    const modeled=withMinimums(s,rows,current.end,cards);
    const next=run(null,today(),state.deposits,modeled,current.end,cards);
    const steady=run({keepLimit:current.baseLimit,keepToday:current.limit},today(),state.deposits,modeled,current.end,cards);
    const left=(card?current.cards.get(id).available:cash.get(id))-value;
    const due=card&&next.pending.find(x=>linked(modeled[x.index])===card);
    const risk=next.firstNegative?'Без новых покупок не хватит денег с '+dateText(next.firstNegative,true):
      next.firstShort?'Резерв будет затронут с '+dateText(next.firstShort,true):
      steady.firstShort?'С прежним лимитом денег до резерва не хватит с '+dateText(steady.firstShort,true):'';
    const over=Math.max(0,value-current.remaining);
    const title=left<0?'На выбранном счёте не хватает '+money(-left):risk|| (over?'Сверх доступного сегодня на '+money(over):'В пределах сегодняшнего лимита');
    box.innerHTML='<div class="trialStatus '+(left<0||next.firstShort?'bad':risk||over?'care':'ok')+'">'+esc(title)+'</div>'+
      (left<0&&risk?'<p class="warn">'+esc(risk)+'</p>':'')+
      '<div class="summary">'+line('Свои деньги',money(current.actual)+' → '+money(next.actual))+
      line(card?'Доступный кредит':'Останется на счёте',money(left))+
      line('Лимит в день',money(current.limit)+' → '+money(next.limit))+
      line('Ещё сегодня',money(next.remaining))+
      line('Минимум до '+dateText(next.end,true),money(next.min))+'</div>'+
      (card?'<p>Покупка увеличит долг на '+money(value)+'. '+(due?'Ближайший платёж по плану '+money(due.remaining)+' · '+dateText(due.date,true)+'. Следующий минимум уточните в банке.':'Нет платежа в прогнозе. Уточните минимум и дату в банке.')+'</p>':'')+
      (next.pending.length?'<p>Ближайший взнос · '+dateText(next.pending[0].date,true)+' · '+money(next.pending[0].remaining)+'</p>':'')+
      '<small>Учитываются введённые доходы и платежи. Результат зависит от того, поступят ли деньги вовремя.</small>';
    btn.disabled=!!card&&left<0;
    btn.onclick=()=>enter(item);
  }
  form.oninput=update;update();e.trial.focus();
}
