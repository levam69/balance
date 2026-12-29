import {portfolio} from './portfolio.js';
import {advice,benefit} from './early.js';
import {cycle,receipts} from './cycle.js';
import {budget} from './budget.js';
import {depositIncome} from './income.js';
import {byAccount,cardBreakdown,linked} from './cards.js';
import {cutoffs} from './wallet.js';
import {accountTitle,categoryOf,masked} from './core.js';
import { $, today, dateText, offset, money, state, person, escapeText as esc } from './core.js';
import { field, cashField, cents, categoryGradient, categoryColor } from './controls.js';
import { run } from './finance.js';
import { groups } from './loans.js';
import { debt } from './creditTools.js';
import { shares } from './household.js';

export function capital(f) {
  const debts = groups(f.cards).map(g => ({g, ...debt(g,f.cards?.get(linked(g)?.accountId))}));
  const unknown = debts.some(d=>d.amount == null);
  const assets=portfolio(state);
  const approx = assets.items.length>0||debts.some(d=>!d.record || d.stale);
  const total = debts.reduce((a,d)=>a+(d.amount ?? 0),0);
  const net = f.actual + f.locked + assets.total - total;
  return {debts, approx:!!f.capitalized||approx, total, net, value:unknown ? 'Нужны данные' : (approx||f.capitalized ? '≈ ' : '') + money(net)};
}
export function netDialog(f, openForm) {
  const c = capital(f);
  const family=!!state.familyEnabled;
  const reports=(state.reports||[]).filter(r=>r.family===family);
  const ready=!c.debts.some(d=>d.amount==null)&&f.health.difference===0;
  const line = (name,value) => '<div class="row"><span>' + name + '</span><b>' + value + '</b></div>';
  openForm('Чистый капитал',
    '<div class="summary">' + line('Вне вкладов',money(f.actual)) + line(f.capitalized?'Вклады с капитализацией ≈':'Вклады',money(f.locked)) +
    line('Имущество',money(portfolio(state).total)) + line('Известный долг',money(c.total)) +
    line('Итого', c.value) + '</div>' +
    '<p>Цели и резерв уже входят в остаток. Долги берём из последней сверки или из параметров кредита. Сверяйте основной долг после каждого платежа.</p>' +
    c.debts.map(({g,label,amount},i)=>'<button type="button" class="line" data-action="debtAmount" data-id="' + i +
      '"><div>' + esc(g.name) + '<small>' + esc(person(g)) + ' · ' + esc(label) + '</small></div><b>' +
      (amount == null ? 'Указать' : money(amount)) + ' ›</b></button>').join('') +
    (reports.length?'<details open><summary>Капитал и долг по месяцам</summary>'+reports.slice().reverse().map(r=>
      '<p>'+dateText(r.date,true)+' · капитал '+(r.approx?'≈ ':'')+money(r.net)+' · долг '+money(r.debt)+'</p>').join('')+'</details>':'')+
    '<p>'+(ready?'Оценка за текущий месяц обновляется автоматически.':'Автосохранение оценки приостановлено. Сверьте счета и остатки долгов.')+'</p>'+
    '<button type="button" class="wide" data-action="property">Имущество и курсы валют ›</button>'+
    field('Прочие активы, ₽', cashField('assets',state.otherAssets || 0)) +
    '<p>Укажите только то, что ещё не внесено в «Имущество». Эта сумма не увеличит лимит расходов.</p>',
    v=>{state.otherAssets=cents(v.assets);});
}

let period = 30, lastDefault;
function projection(f) {
  if (lastDefault !== (state.chartDays || 30)) period = lastDefault = state.chartDays || 30;
  const now = today(), last = offset(now,period-1);
  const more = last > f.end;
  const forecast = more ? run({keepLimit:f.baseLimit,keepToday:f.limit},now,state.deposits,state.records,last) : f;
  const days = Array.from({length:period},(_,i)=>forecast.days[offset(now,i)]);
  const values = days.map(d=>d.balance);
  const hi = Math.max(...values,f.reserve,1), lo = Math.min(0,...values);
  const y = n => 153-142*(n-lo)/(hi-lo), x = i=>i*600/(period-1);
  const path = values.map((v,i)=>(i?'L':'M')+x(i).toFixed(2)+' '+y(v).toFixed(2)).join('');
  const cut = days.findIndex(d=>d.date > f.end);
  const mark = (v,stroke) => '<path d="M0 '+y(v)+'h600" stroke="var(--'+stroke+')" stroke-dasharray="5 4"/>';
  $('trace').innerHTML = '<div class="row"><h2>Остаток к концу дня</h2><nav class="tabs">' +
    [30,90,365].map(n=>'<button aria-pressed="'+(period===n)+'" class="'+(period===n?'on':'')+
      '" data-span="'+n+'">'+n+' дн.</button>').join('') + '</nav></div>' +
    '<div class="row readout"><b id="traceValue"></b><button class="subtle" id="traceDate" data-action="day"></button></div>' +
    '<div class="plot"><svg aria-hidden="true" viewBox="0 0 600 164" preserveAspectRatio="none">' +
    '<defs><linearGradient id="wash" x1="0%" y1="0%" x2="0%" y2="100%"><stop stop-color="var(--accent)" stop-opacity=".24"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".02"/></linearGradient></defs>' +
    '<path d="'+path+' L600 164 H0 Z" fill="url(#wash)"/>' + mark(0,'red') + mark(f.reserve,'amber') +
    '<path d="'+path+'" stroke="var(--accent)" stroke-width="2.4" vector-effect="non-scaling-stroke" fill="none" stroke-linejoin="round"/>' +
    (more ? '<rect x="'+x(cut)+'" width="'+(600-x(cut))+'" height="164" fill="var(--muted)" opacity=".15"/>' : '') +
    '</svg><span id="cursor"><i></i></span><input aria-label="День прогноза" id="scrub" type="range" min="0" max="'+(period-1)+'"></div>' +
    '<div class="row"><small>'+dateText(now)+'</small><small class="reserveKey">Резерв '+money(f.reserve)+'</small><small>'+dateText(last)+'</small></div>' +
    '<small id="traceNote"></small>' +
    (more?'<button class="wide subtle" data-action="extendChart" data-id="'+last+'">После '+dateText(f.end,true)+
      ' — только внесённые операции и текущий лимит. Продлить прогноз ›</button>':'');
  const range = $('scrub');
  function point(i) {
    const d = days[i];
    range.value = i;
    range.setAttribute('aria-valuetext',dateText(d.date,true)+' · '+money(d.balance));
    $('traceValue').textContent = money(d.balance);
    $('traceValue').classList.toggle('warn',d.balance < f.reserve);
    $('traceDate').textContent = dateText(d.date, true)+' ›';
    $('traceDate').dataset.id = d.date;
    $('cursor').style.left = x(i)/6+'%';
    $('cursor').firstChild.style.top = y(d.balance)/1.64+'%';
    $('traceNote').textContent = 'До плановых доходов '+money(d.low)+' · кредиты '+money(d.loan)+' · на день '+money(d.allowance)+(d.saving?' · на цели '+money(d.saving):'');
    $('traceNote').classList.toggle('warn',d.low < f.reserve);
  }
  range.oninput = () => point(+range.value);
  range.onpointermove = ev=>{
    if (ev.pointerType!=='mouse' || ev.buttons) return;
    const rect = range.getBoundingClientRect();
    point(Math.min(period-1,Math.max(0,Math.round((ev.clientX-rect.left)/rect.width*(period-1)))));
  };
  $('trace').querySelectorAll('[data-span]').forEach(b=>b.onclick=()=>{
    period=+b.dataset.span;
    projection(f);
    $('trace').querySelector('.on').focus({preventScroll:true});
  });
  point(period-1);
}

export function nearestBills(f){
  const next=f.pending[0];
  const due=f.pending.filter(p=>p.date===next?.date);
  return {next,count:due.length,dueSum:due.reduce((sum,p)=>sum+p.remaining,0)};
}

export function cashTile(f,viewer){
  const day=f.days[today()],p=cycle(f,receipts(f.end,viewer));
  const {next,count,dueSum}=nearestBills(f),issue=f.health.difference!==0;
  const why=issue?'Проверьте остатки на счетах':!f.remaining?(f.firstShort?'Средства нужны для обязательств':f.limit?'Лимит дня исчерпан':'Свободных денег по плану нет'):'';
  const info=viewer?'memberInfo':'budget';
  const title=p.pay?'До зарплаты':'На покупки';
  const warning=f.health.difference!==0?'Нужна сверка':f.firstShort?'Риск дефицита':f.health.issues.some(x=>x.id==='card')?'Уточните минимум':null;
  const over=Math.max(0,day.spent-f.limit);
  const used=Math.min(100,100*day.expense/Math.max(1,f.limit));
  const before=$('todayView').querySelector('.cashBudget i i')?.style.getPropertyValue('--used');
  const change=before && before!==used+'%' ? ' class="changed" style="--before:'+before+';--used:'+used+'%"' : ' style="--used:'+used+'%"';
  return '<section class="moneyTile">'+
    '<button data-action="'+(issue&&!viewer?'balance':info)+'" class="cashBudget"><span>'+(f.health.difference!==0?'Сначала сверьте баланс':f.firstShort?'Резерв под угрозой':'Можно потратить сегодня')+'</span><b>'+(f.health.difference!==0?'—':money(f.remaining))+'</b>'+
    '<i class="'+(over?'over':'')+'"><i'+change+'></i></i><span>'+(day.expense>day.spent?'Покупки и планы ':'Покупки сегодня ')+money(day.expense)+'</span><span>Лимит '+money(f.limit)+'</span></button>'+(over?'<div class="cardSpendNote">Сверх лимита '+money(over)+'</div>':'')+(day.cardSpent?'<div class="cardSpendNote">Покупки с кредитки '+money(day.cardSpent)+' · учтено один раз</div>':'')+
    (f.carry&&f.health.difference===0?'<span class="cardSpendNote">В лимите сегодня · +'+money(f.carry)+' с начала недели</span>':'')+
    (why?'<span class="cardSpendNote">'+why+'</span>':'')+
    (next?'<button class="limitSettings bill" data-action="'+(count>1?'day':'edit')+'" data-id="'+(count>1?next.date:next.index)+'"><span>'+(next.date<today()?'Просрочено':count>1?'Взносы':'Взнос')+' · '+dateText(next.date)+'</span><span>−'+money(dueSum)+' ›</span></button>':'')+
    '<button class="limitSettings" data-action="'+(viewer?info:'cycle')+'"><span>'+title+' · '+dateText(p.until)+'</span><span>'+(warning||money(p.left))+' ›</span></button>'+
    '<button class="limitSettings" data-action="'+(viewer?info:'incomePlan')+'"><span>'+(p.next?esc(p.next.r.name)+' · '+dateText(p.next.r.date):viewer?'Поступлений в плане нет':'Доходы · добавить план')+'</span><span>'+(p.next?'+'+money(p.next.r.plan):viewer?'Расчёт':'Настроить')+' ›</span></button>'+
    '<button class="cashTitle" data-action="'+(viewer?info:'balance')+'"><span>'+(viewer?'Свои деньги':state.familyEnabled?'Деньги семьи':'Мои деньги')+'</span><strong>'+money(f.actual)+'</strong><span>'+(viewer?'Расчёт':'Изменить')+' ›</span></button>'+
    (viewer?'<button class="testSpend" data-action="add">Записать расход</button>':'<button type="button" class="testSpend" data-action="checkPurchase">Проверить покупку <span aria-hidden="true">→</span></button>')+'</section>';
}
function accounts(f){
  const cash=f.health.sums;
  const scope=budget(state);
  const dates=cutoffs(state);
  const verified=id=>{
    const at=dates.get(id);
    if(!at)return 'Без сверки';
    const day=at.slice(0,10), label=day===today()?'сегодня':dateText(day,day.slice(0,4)!==today().slice(0,4));
    return 'Сверено '+label+' в '+at.slice(11,16);
  };
  const rows=state.accounts.map((a,i)=>{
    if(!scope.owned(a))return '';
    const card=byAccount(a.id);
    const parts=card&&(f.cards?.get(a.id)??cardBreakdown(card));
    const due=card&&f.pending.find(x=>linked(state.records[x.index])===card);
    return '<div class="bankAccount"><button class="bankRow" data-action="editAccount" data-id="'+i+'">'+
      '<i class="plastic '+(card?'borrow':'')+'" data-color="'+esc(state.accountLooks?.[a.id]?.color||'')+'">'+esc(state.accountLooks?.[a.id]?.icon||'')+'</i><span><b>'+esc(a.alias||a.source)+'</b><small>'+(card?'Кредитная · '+esc(person(a)):a.owner==='shared'?'Общий счёт':a.owner==='partner'?'Счёт партнёра':'Личный счёт')+' · •• '+esc(a.mask)+'</small><small class="verified">'+esc(verified(a.id))+'</small></span>'+
      '<span><b>'+money(card?parts.available:cash.get(a.id))+'</b><small>'+(card?'Доступно из '+money(card.limit):esc(person(a)))+'</small></span></button>'+
      (card?'<div class="cardBill"><div><b>Долг '+money(parts.total)+'</b><small>'+
        (due?(state.records[due.index].estimate?'Прогноз минимума ':'Минимум ')+money(due.remaining)+' до '+dateText(due.date):parts.total?'Укажите минимум в настройках':'Платежей нет')+
        '</small></div>'+(parts.total?'<button data-action="payCard" data-id="'+i+'">Внести</button>':'')+'</div>':'')+'</div>';
  });
  if(cash.get(''))rows.push('<button class="bankRow" data-action="balance"><i class="plastic notes"></i><span>Без счёта</span><b>'+money(cash.get(''))+'</b></button>');
  return '<section class="pane bankAccounts"><div class="row"><h2>Счета и карты</h2><button class="subtle" data-action="addAccount">＋ Добавить</button></div>'+
    (rows.join('')||'<div class="emptyAction"><p>Добавьте счёт или карту, чтобы видеть остатки отдельно.</p><button data-action="addAccount">Добавить первый счёт</button></div>')+
    (state.cards.some(scope.owned)?'<small>Кредитный лимит доступен отдельно от своих денег.</small>':'')+'</section>';
}
function monthTile(rows){
  const month=today().slice(0,7);
  const current=rows.filter(x=>x.date.startsWith(month));
  const total=kind=>current.filter(x=>x.kind===kind).reduce((a,r)=>a+r.amount,0);
  const income=total('income'),spent=total('expense'),paid=total('payment');
  const cats=new Map();
  for(const x of current)if(x.kind==='expense')cats.set(x.cat,(cats.get(x.cat)||0)+x.amount);
  const sorted=[...cats].sort((a,b)=>b[1]-a[1]);
  const top=sorted.slice(0,sorted.length===4?4:3);
  if(sorted.length>4)top.push(['Ещё '+(sorted.length-3),sorted.slice(3).reduce((n,x)=>n+x[1],0)]);
  return '<section class="pane monthTile"><div class="row"><h2>За этот месяц</h2><button class="subtle" data-action="stats">Аналитика ›</button></div>'+
    '<div class="monthValues"><button data-action="feed" data-id="income"><small>Доходы</small><b class="plus">'+money(income)+'</b></button>'+
    '<button data-action="feed" data-id="expense"><small>Расходы</small><b>'+money(spent)+'</b></button></div>'+
    (spent?'<div class="distribution"><div class="categoryRing" aria-hidden="true" style="background:'+categoryGradient(top,spent)+'"></div>':'')+
    '<div class="categoryKey">'+(top.map(([name,value])=>'<small><i style="background:'+categoryColor(name)+'"></i><span>'+esc(name)+'</span><em>'+(masked?'':Math.round(value/spent*100)+'%')+'</em><b>'+money(value)+'</b></small>').join('')||'<div class="emptyAction"><p>Покупок в этом месяце пока нет.</p><button data-action="add">Добавить покупку</button></div>')+'</div>'+(spent?'</div>':'')+
    (paid?'<button class="paymentSum" data-action="feed" data-id="payment">Погашения отдельно · '+money(paid)+' ›</button>':'')+'</section>';
}
export function activity(summary=false){
  const scope=budget(state),now=today(),month=now.slice(0,7);
  const rows=[],previous=[];
  const titles=new Map(state.accounts.map(a=>[a.id,accountTitle(a)]));
  const name=id=>scope.account(id)?titles.get(id)||'':'Другой счёт';
  function append(r,i){
    const cardIncome=r.type==='income'&&byAccount(r.accountId);
    const kind=r.type==='loan'?'payment':cardIncome?'transfer':r.type==='income'?'income':'expense';
    const cat=kind==='payment'?'Погашение':cardIncome?'Возврат на карту':categoryOf(r);
    rows.push({date:r.date,posted:r.posted||r.date+'T23:59',kind,amount:r.fact,title:r.name,cat,account:[name(r.accountId),state.familyEnabled?person(r):''].filter(Boolean).join(' · '),action:'edit',i});
  }
  state.records.forEach((r,i)=>{
    if(!r.fact||r.date>now||!scope.record(r))return;
    if(!summary||r.date.startsWith(month)){append(r,i);return;}
    // Only the five newest older purchases can reach the home feed.
    if(rows.length>=5||previous.length===5&&r.date<state.records[previous[4]].date)return;
    const time=x=>x.posted||x.date+'T23:59';
    const pos=previous.findIndex(j=>time(state.records[j])<=time(r));
    previous.splice(pos<0?previous.length:pos,0,i);
    if(previous.length>5)previous.pop();
  });
  for(const i of previous.slice(0,Math.max(0,5-rows.length)).reverse())append(state.records[i],i);
  for(const r of depositIncome(state,scope,now))
    rows.push({date:r.date,posted:r.date,kind:'income',amount:r.value,title:r.name,cat:r.category,account:r.accountId?name(r.accountId):'Вклад',action:'saving',i:r.depositIndex});
  for(const t of state.transfers||[]){
    if(!scope.transfer(t)||t.loanId||t.manualId)continue;
    const r=t.out||t.incoming;
    rows.push({date:r.date,posted:r.posted,kind:t.kind==='card'?'payment':'transfer',amount:r.fact,
      title:t.refund?'Возврат покупки':t.kind==='card'?'Платёж по карте':'Между счетами',cat:t.refund?'Возврат':'Перевод',account:[name(t.from),name(t.to)].filter(Boolean).join(' → '),action:'day',i:r.date,transfer:t});
  }
  return rows.reverse().sort((a,b)=>b.posted.localeCompare(a.posted));
}
const icons=new Map(Object.entries({
  Еда:'M3 4h3l3 12h10l2-9H7 M11 20h.1 M18 20h.1',
  Авто:'M4 10l2-5h12l2 5M3 17v-6h18v6zM5 17v2m14-2v2M6 14h2m8 0h2',
  Рестораны:'M4 3v6q3 4 6 0V3M7 3v18M19 3q-5 3-5 11h5m0-11v18',
  Дом:'M3 10l9-7 9 7v10H15v-7H9v7H3z',
  Здоровье:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  income:'M18 6L6 18M6 8v10h10',
  expense:'M5 7h14l1 14H4zM9 10V6a3 3 0 016 0v4',
  payment:'M6 18L18 6M8 6h10v10',
  transfer:'M3 8h17l-4-4M21 16H4l4 4'
}));
function feedRows(rows){
  return rows.map(x=>{
    const sign={expense:'−',income:'+',payment:'↗',transfer:'↔'}[x.kind];
    const icon=(x.kind==='expense'&&icons.get(x.cat))||icons.get(x.kind);
    const line='<button type="button" class="bankRow" data-action="'+x.action+'" data-id="'+x.i+'"><i class="badge '+x.kind+'"><svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icon+'"/></svg></i><span><b>'+esc(x.title)+'</b>'+
      '<small>'+esc([x.cat===x.title?'':x.cat,x.account].filter(Boolean).join(' · '))+'</small></span>'+
      '<span><b class="'+(x.kind==='income'?'plus':'')+'">'+(x.kind==='income'||x.kind==='expense'?sign:'')+money(x.amount)+'</b><small>'+dateText(x.date,x.date.slice(0,4)!==today().slice(0,4))+'</small></span></button>';
    const repeat=x.action==='edit'&&x.kind==='expense'&&state.records[x.i].type==='expense';
    return '<div class="recentLine">'+line+(repeat?'<button type="button" class="repeatBuy" data-action="repeatExpense" data-id="'+x.i+'" title="Повторить покупку" aria-label="Повторить покупку '+esc(x.title)+'"><span aria-hidden="true">↻</span></button>':'')+'</div>';
  }).join('')||'<div class="emptyAction"><p>Здесь появятся покупки и пополнения.</p><button data-action="add">Внести расход</button> <button data-action="import">Загрузить выписку</button></div>';
}
export const blockTitles={accounts:'Счета и карты',activity:'Последние операции',plan:'По плану',chart:'График остатка'};
export function homeLayout(order,custom){
  const standard=Object.keys(blockTitles);
  if(order==='custom'&&Array.isArray(custom)&&custom.length===standard.length&&standard.every(key=>custom.includes(key)))return [...custom];
  if(order==='activity'||order==='plan'||order==='chart')return [order,...standard.filter(key=>key!==order)];
  return standard;
}
export function drawToday(f) {
  const now=today(), a=state.familyEnabled&&shares(now.slice(0,7)), list=activity(true);
  const scope=budget(state);
  const salary=(scope.account(state.salary?.account)?state.salary?.total||0:0)+(scope.family?(state.partnerSalary?.total||0):0);
  const next=[];
  state.records.forEach((r,i)=>{
    if(r.history||r.plan<=(r.fact??0)||!scope.record(r))return;
    if(r.type==='loan'||(r.fact==null&&r.date>=now))next.push({r,i,amount:r.plan-(r.fact??0)});
  });
  next.sort((a,b)=>a.r.date.localeCompare(b.r.date));
  const items=next.slice(0,4).map(({r,i,amount})=>'<button class="line" data-action="edit" data-id="'+i+'"><div>'+esc(r.name)+
    '<small class="'+(r.date<now?'warn':'')+'">'+(r.date===now?'Сегодня':dateText(r.date))+(r.estimate?' · прогноз':linked(r)&&r.type==='loan'?' · минимум':'')+'</small></div>'+
    '<b class="'+(r.type==='income'?'plus':'')+'">'+(r.type==='income'?'+':'−')+money(amount)+'</b></button>').join('');
  const blocks={
    accounts:accounts(f),
    plan:'<section class="pane agenda"><div class="row"><h2>По плану</h2><button data-action="home" class="subtle">Календарь ›</button></div>'+
      (items||'<div class="emptyAction"><p>Ближайших платежей нет.</p><button data-action="home">Запланировать в календаре</button></div>')+'</section>',
    activity:'<section class="pane recentActivity"><div class="row"><h2>Последние операции</h2><button class="subtle" data-action="feed">Все ›</button></div>'+feedRows(list.slice(0,5))+'</section>',
    chart:'<section class="pane" id="trace"></section>',
  };
  const net=capital(f);
  const opportunity=advice(f,net.debts)[0];
  const candidate=!opportunity&&f.health.difference===0&&!f.firstShort&&f.days[today()].confirmed>0&&
    net.debts.find(x=>!linked(x.g)&&x.amount>0&&x.amount<=f.actual-f.reserve&&
      (!x.record?.quote||x.stale||x.record.date!==today())&&x.g.rows.some(r=>r.plan>(r.fact??0)));
  const tiles=homeLayout(state.homeOrder,state.homeBlocks).filter(key=>!state.hiddenTiles?.includes(key));
  $('todayView').classList.toggle('paired',tiles.slice(0,3).join()==='accounts,activity,plan');
  $('todayView').innerHTML=cashTile(f)+monthTile(list)+tiles.map(key=>blocks[key]).join('')+
    (opportunity?'<button class="salaryNudge" data-action="debts">'+esc(opportunity.g.name)+' · внести '+money(opportunity.amount)+'<span>'+benefit(opportunity)+' ›</span></button>':candidate?'<button class="salaryNudge" data-action="debtAmount" data-id="'+net.debts.indexOf(candidate)+'">После пополнения · '+esc(candidate.g.name)+'<span>Введите сумму закрытия из банка, чтобы проверить экономию ›</span></button>':'')+
    '<div class="shortcuts"><button data-action="capital"><b>Чистый капитал · '+net.value+' ›</b><small>Активы за вычетом долгов</small></button>'+
    '<button data-action="compare"><b>Погасить или вложить ›</b><small>Сравнить доход и экономию</small></button>'+
    (a?'<button data-action="moveMoney"><b>Перевод между счетами ›</b><small>Пополнить общий счёт или вернуть долг</small></button>':'')+
    (a?'<button data-action="split"><b>Общие расходы · '+money(a.total)+' ›</b><small>Ваша часть '+money(a.mine)+'</small></button>':'')+
    '<button data-action="family"><b>Профиль и зарплата ›</b><small>'+(salary?money(salary)+' в месяц':'Указать сумму и дни выплат')+'</small></button></div>'+
    '<button type="button" class="subtle guideRestart" data-action="setup" data-id="start">Пошаговая настройка бюджета ›</button>';
  if($('trace'))projection(f);
}
