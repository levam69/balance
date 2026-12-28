import {$,state,today,money,dateText} from './core.js';
import {budget} from './budget.js';

// The guide launches the regular editors. No second balance or parallel loan
// schedule is created. The user can freely navigate away and return.
let active = null;
const steps=['Деньги','Доходы','Кредиты','Итог'];
const button=(action,label,id='',cls='')=>
  '<button type="button" class="'+cls+'" data-action="'+action+'"'+(id?' data-id="'+id+'"':'')+'>'+label+'</button>';
const stepButton=(step,label,cls='')=>button('setup',label,String(step),cls);

export function drawOnboarding(f,showBrief){
  const first=$('onboard'), panel=$('setupProgress');
  first.hidden=panel.hidden=true;
  if(!showBrief)return;
  // A populated profile should not see the wizard simply because the currently
  // selected budget has no money or a zero balance.
  const blank=!state.setupDone&&!state.accounts.length&&!state.records.length&&
    !state.walletChecks.length&&!state.deposits.length&&!state.salary&&!state.partnerSalary&&
    !state.opening&&!state.second&&!state.goals.length;
  if(!blank&&!active)return;
  const scope=budget(state);
  const balance=state.walletChecks.some(scope.check)||scope.opening!==0||f.actual!==0;
  const pay=(scope.account(state.salary?.account)?state.salary?.total||0:0)+(scope.family?state.partnerSalary?.total||0:0);
  const payDay=state.records.filter(r=>scope.record(r)&&r.type==='income'&&!r.history&&
    r.date>=today()&&r.fact===null&&r.plan).sort((a,b)=>a.date.localeCompare(b.date))[0];
  const next=f.pending[0];
  const done=[balance,!!(pay||payDay),!!next];
  const step=active?.step||0;
  const target=blank?first:panel;
  target.hidden=false;
  (blank?panel:first).replaceChildren();

  const progress=steps.map((label,i)=>
    '<button type="button" data-action="setup" data-id="'+i+'"'+(i===step?' aria-current="step"':'')+'>'+
    '<span>'+(done[i]&&i!==step?'✓':i+1)+'</span>'+label+'</button>').join('');
  const summary=next?money(next.remaining)+' до '+dateText(next.date,true):'Нет платежей в прогнозе';
  const actions=[
    button('balance',balance?'Изменить остаток':'Задать остаток','','primary')+button('addAccount','Добавить счёт')+button('import','Загрузить выписку'),
    button('family',pay?'Изменить зарплату':'Добавить зарплату','','primary')+button('deposit','Разовое пополнение'),
    button('contract','Кредит или рассрочка','','primary')+button('newCard','Кредитная карта'),
    button('budget','Как рассчитан лимит')+(f.health.issues.length?button('health','Проверить прогноз · '+f.health.issues.length):'')
  ];
  const title=['Сколько денег у вас сегодня?','Когда приходят деньги?','Какие платежи предстоят?','Ваш первый прогноз'][step];
  const details=[
    balance?'Сейчас доступно '+money(f.actual)+'. Остатки можно распределить по счетам.':
      'Укажите свои деньги на картах и наличные. Кредитный лимит и вклады учитываются отдельно.',
    pay?'В месяц '+money(pay)+'.'+(payDay?' Ближайшее пополнение '+dateText(payDay.date,true)+'.':''):
      'Укажите зарплату после налогов и даты выплат. Нерегулярный доход можно вносить по мере получения.',
    next?'Ближайший взнос · '+summary+'. Если есть другие кредиты, добавьте их отдельно.':
      'Добавьте ежемесячные взносы. Для кредитки нужен минимальный платёж и его дата.',
    'По введённым данным до '+dateText(f.end,true)+'.'+(f.health.issues.length?' Проверьте полноту данных перед покупками.':'')
  ][step];
  const result=step===3?'<div class="guideResult">'+[
    ['Свои деньги',money(f.actual)],['Ближайший взнос',summary],['Ещё сегодня',f.health.difference!==0?'Нужна сверка':money(f.remaining)]
  ].map(([label,value])=>'<div><small>'+label+'</small><b>'+value+'</b></div>').join('')+'</div>':'';
  target.innerHTML='<div class="guideHeader"><span>Настройка бюджета · '+(step+1)+' из 4</span>'+
    button('setup','Закрыть настройку','finish','subtle')+'</div>'+
    '<nav aria-label="Шаги настройки">'+progress+'</nav>'+
    '<div class="guideBody"><div><h2 tabindex="-1">'+title+'</h2><p>'+details+'</p></div>'+
    result+'<div class="guideActions">'+actions[step]+'</div></div>'+
    '<footer>'+(step?stepButton(step-1,'← Назад','subtle'):button('backup','Восстановить из копии','', 'subtle'))+
    (step===3?button('setup','Готово','finish','primary'):stepButton(step+1,done[step]?'Дальше →':step===2?'Нет кредитов →':'Пропустить →'))+'</footer>';
  target.onclick=e=>{
    const action=e.target.closest('button')?.dataset.action;
    if(action&&action!=='setup'&&action!=='backup')active={step};
  };
}

export async function setupAction(id,f,render,save){
  if(id==='finish'){
    active=null;
    state.setupDone=true;
    await save({kind:'scope'});
  }else{
    active={step:id==='start'?0:Math.min(3,Math.max(0,Number(id)||0))};
    render();
  }
  window.scrollTo(0,0);
  if(active)document.querySelector('.guide:not([hidden]) h2')?.focus({preventScroll:true});
}
