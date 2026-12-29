import {$,state,today,accountTitle} from './core.js';
import {form,field,select,cashField,cents,dateField} from './controls.js';
import {budget} from './budget.js';
import {byAccount} from './cards.js';
import {balances,stamp} from './wallet.js';
import {currencyBalances} from './fx.js';
import {nativeText,convertEntry} from './currency.js';

export function exchange(open){
  const scope=budget(state);
  const accounts=state.accounts.filter(a=>scope.owned(a)&&!byAccount(a.id));
  const cash=balances(state,today()),fx=currencyBalances(state,today());
  const available=a=>fx.get(a.id)?.amount??cash.get(a.id);
  const choices=list=>Object.fromEntries(list.map(a=>[a.id,accountTitle(a)+' · '+nativeText(available(a),a.currency)]));
  if(new Set(accounts.map(a=>a.currency||'RUB')).size<2){
    open('Обмен валют','<p>Добавьте два дебетовых счёта в разных валютах.</p><button type="button" class="wide" data-action="addAccount">Добавить счёт</button>');
    return;
  }
  open('Обмен валют',field('Откуда',select('from',choices(accounts)))+
    field('Куда',select('to',{}))+
    '<div class="pair">'+field('Отдаю',cashField('sold',null))+field('Получаю',cashField('bought',null))+'</div>'+
    field('Комиссия сверх суммы',cashField('fee',0))+field('Дата обмена',dateField('day',today(),undefined,today()))+
    '<small>Укажите фактически полученную сумму. Комиссия списывается дополнительно со счёта отправителя. Если она уже включена в курс, оставьте 0.</small>'+
    '<div id="fxPreview" class="summary" role="status"></div>',v=>{
      const data=preview();
      if(!data)return false;
      const {from,to,sold,bought,fee}=data;
      const id=crypto.randomUUID(),date=v.day,posted=date===today()?stamp():date+'T12:00';
      const row=(a,amount,type)=>convertEntry({id:crypto.randomUUID(),date,posted,accountId:a.id,owner:a.owner,
        name:'Обмен валют',fact:amount,plan:0,type,bank:'fx:'+id+':'+type},a.currency,state.fxRates?.[a.currency]?.rate);
      const out=row(from,sold,'expense'),incoming=row(to,bought,'income');
      if(fee){
        const charge=row(from,fee,'expense');
        delete charge.bank;
        Object.assign(charge,{name:'Комиссия за обмен',category:'Комиссии'});
        state.records.push(charge);
      }
      state.transfers.push({id,kind:'fx',manualMove:true,from:from.id,to:to.id,out,incoming,debit:true,credit:true});
    },'Записать обмен');
  const e=form.elements;
  function preview(event){
    const from=accounts.find(a=>a.id===e.from.value);
    const targets=accounts.filter(a=>a.currency!==from.currency);
    if(!e.to.value||event?.target===e.from)e.to.replaceChildren(...Object.entries(choices(targets)).map(([id,name])=>new Option(name,id)));
    const to=targets.find(a=>a.id===e.to.value);
    const sold=cents(e.sold.value),bought=cents(e.bought.value),fee=cents(e.fee.value);
    const src=from.currency||'RUB',dest=to.currency||'RUB';
    e.sold.parentNode.firstChild.textContent='Отдаю, '+src;
    e.bought.parentNode.firstChild.textContent='Получаю, '+dest;
    e.fee.parentNode.firstChild.textContent='Комиссия сверх суммы, '+src;
    const box=$('fxPreview');
    if(!(sold>0&&bought>0)){box.textContent='Введите обе суммы, чтобы увидеть курс.';return;}
    if(sold+fee>available(from)){box.textContent='Недостаточно денег с учётом комиссии.';return;}
    const [base,quote,rate]=src==='RUB'?[dest,src,sold/bought]:[src,dest,bought/sold];
    box.textContent='1 '+base+' = '+rate.toLocaleString('ru-RU',{maximumFractionDigits:8})+' '+quote+
      ' · После обмена '+nativeText(available(from)-sold-fee,src)+' и '+nativeText(available(to)+bought,dest);
    try{
      for(const [a,amount] of [[from,sold],[from,fee],[to,bought]])if(a.currency&&amount){
        const {fact}=convertEntry({fact:amount},a.currency,state.fxRates[a.currency].rate);
        if(fact>1e11)throw Error('Слишком большая сумма после пересчёта.');
      }
    }catch(err){box.textContent=err.message;return;}
    return {from,to,sold,bought,fee};
  }
  form.oninput=preview;
  preview();
}
