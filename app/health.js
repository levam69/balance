import {budget} from './budget.js';
import {balances} from './wallet.js';
import {byAccount,cardDebt} from './cards.js';
import {today,money,dateText,person,escapeText as esc} from './core.js';

// Compare two independently accumulated totals, never "fix" either ledger automatically.
export function checkForecast(s,f,now=today(),viewer){
  const scope=budget(s,viewer), sums=balances(s,now,null,viewer);
  const total=[...sums.values()].reduce((a,b)=>a+b,0);
  const exact=Number.isSafeInteger(total)&&Number.isSafeInteger(f.actual);
  const difference=exact?total-f.actual:null;
  const issues=[];
  const add=(id,label,detail,action,cta)=>issues.push({id,label,detail,action,cta});
  if(difference!==0)add('mismatch','Проверьте расхождение в балансе',
    exact?'Сумма счетов и наличных отличается от баланса на '+money(Math.abs(difference))+'. Сверьте операции и начальные суммы.':
      'Сумму невозможно сверить с точностью до копейки. Проверьте счета и суммы.', 'balance','Проверить остатки');
  let hasActual=false,hasIncome=false,hasBills=false;
  const loans=[],unconfirmed=[];
  for(const r of s.records){
    if(r.history)continue;
    const paid=r.fact!=null&&r.date<=now;
    if(paid&&hasActual&&r.type!=='loan')continue;
    if(!scope.record(r))continue;
    if(paid)hasActual=true;
    if(r.date>f.end)continue;
    if(r.type==='loan'){
      if(r.plan>(r.fact??0))loans.push(r);
    }else if(r.date<now&&r.fact==null&&r.plan>0&&(r.type==='expense'||r.type==='extra')){
      unconfirmed.push(r);
    }else if(r.date>=now&&!paid&&(r.fact??r.plan)>0){
      if(r.type!=='income')hasBills=true;
      else if(!byAccount(r.accountId,s))hasIncome=true;
    }
  }
  const missing=(s.cards||[]).filter(c=>scope.owned(c)&&!loans.some(r=>r.owner===c.owner&&r.name===c.name)&&
    !(c.minimum?.date>f.end)&&!f.grace?.some(x=>x.c===c&&x.extra&&x.due>=now&&x.due<=f.end)&&
    (f.cards?.get(c.accountId)?.total??cardDebt(c,s))>0);
  if(missing.length)add('card','Не указан ближайший платёж по карте',
    missing.map(c=>c.name).join(', ')+'. Проверьте сумму и дату по выписке. Без них лимит может быть завышен.','accounts','Открыть карты');
  if(f.firstShort&&f.plannedSavings)add('goals','Проверьте сроки накоплений','С учётом целей до резерва не хватит '+money(f.reserve-f.min)+'. Проверьте сумму и дату цели, затем обязательные платежи.','plans','Проверить цели');
  if(f.late)add('late','Прошли даты платежей','Не подтверждено '+money(f.late)+'. В прогнозе эта сумма уже вычтена.','debts','Сверить платежи');
  if(unconfirmed.length)add('unconfirmed','Проверьте прошлые расходы',
    'В прогнозе зарезервировано '+money(unconfirmed.reduce((sum,r)=>sum+r.plan,0))+'. На счетах эти расходы пока не списаны.',
    'reviewPlans','Проверить списания');
  if(f.missed)add('missed','Есть неподтверждённые доходы','Из прогноза исключено '+money(f.missed)+' за прошлые дни.','incomePlan','Проверить поступления');
  const checks=(s.walletChecks||[]).filter(scope.check);
  const verified=new Set(checks.map(c=>c.id));
  const unchecked=s.accounts.filter(a=>scope.owned(a)&&!byAccount(a.id,s)&&!verified.has(a.id));
  if(unchecked.length||(!checks.length&&!scope.opening&&!hasActual))
    add('opening','Проверьте исходные остатки',unchecked.length?'Счетов без сверки — '+unchecked.length+'. Остаток до первой операции может быть не учтён.':'Задайте текущие суммы. История из выписки сама по себе не подтверждает остаток.','balance','Сверить с банком');
  if(!hasIncome)
    add('income','Нет будущих доходов','До '+dateText(f.end,true)+' запланированных поступлений нет. Расчёт опирается на имеющиеся деньги.','family','Указать зарплату');
  else if(![s.salary,scope.family&&s.partnerSalary].some(p=>p?.total&&scope.account(p.account)))
    add('salary','Зарплата не настроена','Учтены только введённые поступления. Если доход нерегулярный, вносите его по датам.','family','Настроить профиль');
  const key=scope.family?'family':'personal';
  if(!missing.length&&!loans.length&&!hasBills&&
      s.noBills?.[key]!==now.slice(0,7))
    add('bills','Нет плановых расходов','Проверьте аренду, кредиты, подписки и другие обязательные платежи. Укажите сумму и дату.','planExpense','Запланировать расход');
  return {total,difference,issues,key,sums,unconfirmed};
}

export function reviewPlans(s,h,openForm){
  const pending=new Set(h.unconfirmed);
  const rows=s.records.map((r,i)=>({r,i})).filter(({r})=>pending.has(r))
    .sort((a,b)=>a.r.date.localeCompare(b.r.date));
  openForm('Проверить списания',
    '<p>Суммы уже учтены в прогнозе. Если покупка состоялась, откройте её и укажите факт. Если она перенесена, измените дату. Отменённую покупку можно удалить.</p>'+
    rows.map(({r,i})=>'<button type="button" class="line" data-action="edit" data-id="'+i+'"><div>'+esc(r.name)+
      '<small>'+dateText(r.date,true)+(s.familyEnabled?' · '+esc(person(r)):'')+'</small></div><b>'+money(r.plan)+' ›</b></button>').join(''));
}
export function healthDetails(h,f,openForm){
  const valid=h.difference===0;
  const amount=n=>Number.isSafeInteger(n)?money(n):'Проверьте сумму';
  openForm('Проверка прогноза',
    '<div class="summary"><div class="row"><span>Счета и наличные</span><b>'+amount(h.total)+'</b></div>'+
    '<div class="row"><span>Баланс по операциям</span><b>'+amount(f.actual)+'</b></div>'+
    '<p class="'+(valid?'plus':'warn')+'">'+(valid?'Суммы совпадают':'Есть расхождение')+'</p></div>'+
    '<p>Проверка сравнивает записи приложения. Кредитный лимит и вклады в доступные деньги не входят. Остатки в банке нужно сверять отдельно.</p>'+
    h.issues.map(x=>'<section class="summary"><b>'+esc(x.label)+'</b><p>'+esc(x.detail)+'</p>'+
      '<button type="button" class="wide" data-action="'+x.action+'">'+esc(x.cta)+' ›</button>'+
      (x.id==='bills'?'<button type="button" class="wide subtle" data-action="noBills">Пропустить напоминание до конца месяца</button>':'')+'</section>').join('')+
    '<button type="button" class="wide" data-action="balanceInfo">Как сложился остаток ›</button>');
}
