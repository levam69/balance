import {balances} from './wallet.js';
import {$,state,person,people,masked,money,today,dateText,escapeText as esc} from './core.js';
import {form,field,select,cashField,cents,groupMoney,rawMoney} from './controls.js';
import {portfolio,kinds,currencies,valuation,validatePortfolio} from './portfolio.js';

const display=v=>masked?'••••':groupMoney(v);
const numeric=(name,value)=>'<input name="'+name+'" class="unitInput" inputmode="decimal" maxlength="24" required value="'+groupMoney(value)+'">';
const change=n=>(n>0&&!masked?'+':'')+money(n);
export function drawPortfolio(capital){
  const {items,total,legacy}=portfolio(state);
  const groups=new Map();
  for(const a of items){
    if(!groups.has(a.kind))groups.set(a.kind,{amount:0,rows:[]});
    const group=groups.get(a.kind);
    group.amount+=a.value;
    group.rows.push(a);
  }
  const sorted=[...groups].sort((a,b)=>b[1].amount-a[1].amount);
  const fx=[...new Set(items.map(a=>a.currency).filter(c=>c!=='RUB'))];
  const row=a=>{
    const unit=a.kind==='metal'?' г':'';
    const quote=a.kind==='cash'?display(a.quantity)+' '+a.currency:
      display(a.quantity)+unit+' × '+display(a.price)+' '+a.currency;
    return '<button class="holding" data-action="editHolding" data-id="'+a.id+'"><span><b>'+esc(a.name)+'</b><small>'+
      quote+(state.familyEnabled?' · '+esc(person(a)):'')+' · '+dateText(a.date,true)+'</small></span><span><b>'+money(a.value)+
      '</b>'+(a.cost!=null?'<small>Изменение '+change(a.value-a.cost)+'</small>':'')+'</span></button>';
  };
  $('property').innerHTML='<div class="row"><h1>Имущество</h1><button class="primary" data-action="newHolding">＋ Добавить актив</button></div>'+
    '<div class="portfolioSummary"><div><span>Оценка имущества</span><strong>'+money(total)+'</strong><small>Вне дневного бюджета</small></div>'+
    '<button data-action="capital">Чистый капитал ›<strong>'+capital.value+'</strong><small>Со счетами, вкладами и долгами</small></button></div>'+
    (legacy?'<button class="holding" data-action="convertHolding"><span><b>Прочие активы</b><small>Разобрать общую сумму по позициям ›</small></span><b>'+money(legacy)+'</b></button>':'')+
    (fx.length?'<div class="quotes"><b>Курсы в ₽</b>'+fx.map(code=>'<button data-action="editRate" data-id="'+code+'">'+code+' · '+display(state.fxRates[code].rate)+'<small>'+dateText(state.fxRates[code].date,true)+'</small></button>').join('')+'</div>':'')+
    (!items.length?'<section><h2>Что у вас есть?</h2><p>Добавьте валюту, ценные бумаги, криптовалюту, металлы, квартиру или автомобиль. Счета и вклады уже входят в капитал.</p><div class="quotes">'+Object.entries(kinds).map(([k,v])=>'<button data-action="newHolding" data-id="'+k+'">'+v+'</button>').join('')+'</div></section>':'')+
    sorted.map(([kind,g])=>'<section><div class="row"><h2>'+kinds[kind]+'</h2><b>'+money(g.amount)+'</b></div>'+
      (!masked&&total?'<progress aria-label="Доля — '+kinds[kind]+'" value="'+g.amount+'" max="'+total+'"></progress>':'')+
      g.rows.sort((a,b)=>b.value-a.value).map(row).join('')+'</section>').join('')+
    '<p>Цены и курсы обновляются вручную. Изменение стоимости не создаёт доход или расход.</p>';
}

export function editRate(code,open){
  const old=state.fxRates[code];
  open('Курс '+code,field('Рублей за 1 '+code,numeric('rate',old.rate))+
    '<p>Курс изменится для счетов и активов в '+code+', включая семейные. Прошлые месяцы сохранят прежние оценки.</p>'+
    '<div class="summary" id="rateResult" role="status"></div>',v=>{
      const rates=update(v.rate);
      if(!rates)return false;
      state.fxRates=rates;
    });
  function update(raw){
    const rates={...state.fxRates,[code]:{date:today(),rate:rawMoney(raw)}};
    try{
      const draft={...state,fxRates:rates};
      validatePortfolio(draft);
      $('rateResult').textContent='На счетах и наличными · '+money([...balances(draft,today()).values()].reduce((a,b)=>a+b,0))+' · Имущество · '+money(portfolio(draft).total);
      return rates;
    }catch(e){$('rateResult').textContent=e.message;}
  }
  form.oninput=()=>update(form.elements.rate.value);
  form.oninput();
}

export function editHolding(action,id,open){
  const old=action==='editHolding'?state.holdings.find(a=>a.id===id):null;
  const convert=action==='convertHolding';
  const key=old?.id||crypto.randomUUID();
  const kind=old?.kind||(convert?'other':id||'cash');
  const current=old?.currency||(kind==='cash'?'USD':'RUB');
  const owners=state.familyEnabled?people():{me:people().me};
  open(old?'Изменить актив':convert?'Разобрать прочие активы':'Добавить актив',
    field('Вид',select('assetKind',kinds,kind))+
    field('Название','<input name="assetName" maxlength="80" placeholder="Например, наличные или тикер" value="'+esc(old?.name||'')+'">')+
    (state.familyEnabled?field('Владелец',select('assetOwner',owners,old?.owner||'me')):'')+
    '<div class="pair">'+field('Количество',numeric('quantity',old?.quantity??(kind==='cash'?'':'1')))+
    field('Валюта цены',select('currency',Object.fromEntries(currencies.map(x=>[x,x])),current))+'</div>'+
    field('Цена за единицу',numeric('price',old?.price??(convert?String(state.otherAssets/100):'')))+
    field('Курс в рублях',numeric('rate',''))+'<small id="rateHint"></small>'+
    field('Общие затраты на покупку, ₽ · необязательно',cashField('cost',old?.cost,false))+
    (convert?'<p>Стоимость позиции будет вычтена из общей суммы '+money(state.otherAssets)+'. Капитал останется прежним.</p>':'')+
    '<div id="holdingValue" role="status" class="summary"></div>'+
    (old?'<label class="remember"><input type="checkbox" name="remove"> Удалить из имущества</label>':''),
    ()=>{
      if(e.remove?.checked){
        if(!confirm('Убрать актив из капитала?'))return false;
        state.holdings=state.holdings.filter(x=>x.id!==key);
        return;
      }
      const result=preview();
      if(!result)return false;
      Object.assign(state,result);
    });
  const e=form.elements;
  function preview(){
    const code=e.currency.value,kind=e.assetKind.value,cash=kind==='cash';
    const fx=state.fxRates?.[code];
    const remove=!!e.remove?.checked;
    e.cost.disabled=remove;
    e.quantity.parentNode.firstChild.textContent=cash?'Сумма':kind==='metal'?'Вес, г':'Количество';
    e.price.parentNode.hidden=e.price.disabled=cash||remove;
    e.rate.parentNode.hidden=e.rate.disabled=code==='RUB'||!!fx||remove;
    e.quantity.disabled=remove;
    $('rateHint').textContent=fx?'Курс '+code+' · '+display(fx.rate)+' ₽ на '+dateText(fx.date,true)+'. Изменить можно в разделе «Имущество».':'';
    const box=$('holdingValue');
    if(remove){box.textContent='Средства на счетах не изменятся.';return;}
    const rates={...state.fxRates};
    if(!e.rate.disabled)rates[code]={date:today(),rate:rawMoney(e.rate.value)};
    const a={id:key,name:e.assetName.value.trim()||(cash?code:kinds[kind]),kind,currency:code,owner:e.assetOwner?.value||'me',
      price:cash?'1':rawMoney(e.price.value),quantity:rawMoney(e.quantity.value),cost:e.cost.value?cents(e.cost.value):null,date:today()};
    if(old&&['quantity','price','currency','kind'].every(k=>old[k]===a[k]))a.date=old.date;
    try{
      const value=valuation(a,rates);
      if(convert&&(!value||value>state.otherAssets))throw Error('Стоимость должна быть в пределах общей суммы.');
      const holdings=old?state.holdings.map(x=>x.id===key?a:x):[...(state.holdings||[]),a];
      const result={holdings,fxRates:rates,otherAssets:(state.otherAssets||0)-(convert?value:0)};
      validatePortfolio(result);
      box.textContent='Оценка · '+money(value)+(a.cost!=null?' · изменение '+change(value-a.cost):'');
      return result;
    }catch(err){box.textContent=(!a.quantity||!a.price||(!e.rate.disabled&&!e.rate.value))?'Введите данные для оценки.':err.message;}
  }
  form.oninput=ev=>{
    if(ev.target===e.currency)e.rate.value='';
    if(ev.target===e.assetKind&&e.assetKind.value!=='cash'&&e.quantity.value==='')e.quantity.value='1';
    preview();
  };
  preview();
}
