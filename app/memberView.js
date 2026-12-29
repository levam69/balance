import {portfolio} from './portfolio.js';
import {$,state,people,accountTitle,today,money,escapeText as esc,categoryOf,dateText} from './core.js';
import {budget} from './budget.js';
import {byAccount,cardBreakdown} from './cards.js';
import {field,cashField,cents} from './controls.js';
import {incomeRows} from './income.js';

export function memberSettings(viewer,open){
  const settings=state.memberBudgets?.[viewer];
  open('Бюджет участника',field('Резерв, ₽',cashField('reserve',settings?.reserve||0))+
    field('Привычный расход в день, ₽',cashField('usual',settings?.usualDaily||null,false))+
    '<p>Пустое поле оставляет расчёт по истории. Эти настройки действуют только в обзоре участника. Для семейного бюджета задайте общий резерв отдельно.</p>',
    values=>{
      state.memberBudgets??={};
      state.memberBudgets[viewer]={reserve:cents(values.reserve),usualDaily:cents(values.usual)||0};
    });
}
export function drawMember(viewer,f){
  const scope=budget(state,viewer);
  const now=today(),month=now.slice(0,7);
  const accounts=f.health.sums;
  const rows=state.records.map((r,i)=>({r,i})).filter(({r})=>scope.record(r)&&r.fact>0&&r.date<=now)
    .sort((a,b)=>(b.r.posted||b.r.date).localeCompare(a.r.posted||a.r.date)||b.i-a.i);
  const categories=new Map();
  let spent=0,loans=0;
  for(const {r} of rows){
    if(!r.date.startsWith(month)||r.type==='income')continue;
    if(r.type==='loan'){loans+=r.fact;continue;}
    const name=categoryOf(r);
    categories.set(name,(categories.get(name)||0)+r.fact);spent+=r.fact;
  }
  const income=incomeRows(state).filter(r=>r.date.startsWith(month)&&(r.depositIndex==null?scope.record(r):scope.owned(r))).reduce((sum,r)=>sum+r.value,0);
  const row=(name,n)=>'<div class="row"><span>'+esc(name)+'</span><b>'+money(n)+'</b></div>';
  const op=(r,i,value)=>'<button class="line" data-action="edit" data-id="'+i+'"><span>'+esc(r.name)+'<small>'+dateText(r.date,true)+'</small></span><b>'+(r.type==='income'?'+':'−')+money(value)+'</b></button>';
  const tile=(title,body)=>'<section class="pane"><h2>'+title+'</h2>'+body+'</section>';
  const wallets=state.accounts.filter(scope.owned).map(a=>{
    const card=byAccount(a.id);
    return row(accountTitle(a)+(card?' · доступный кредит':''),card?(f.cards?.get(a.id)??cardBreakdown(card)).available:accounts.get(a.id));
  }).join('');
  const loose=accounts.get('');
  $('memberView').innerHTML='<div class="row intro"><h1>'+esc(people()[viewer])+'</h1><button data-action="memberSettings">Настроить бюджет</button></div>'+
    '<p>Расходы и пополнения по умолчанию относятся к этому участнику. Остальные разделы открывают семейный бюджет.</p>'+
    '<div class="memberGrid">'+
    '<section class="moneyTile"><span>Собственные деньги</span><h2>'+money(f.actual)+'</h2>'+
    row('Дневной лимит',f.limit)+(f.health.difference?'<b>Сверьте остатки на счетах</b>':row('Ещё сегодня',f.remaining))+row('Резерв и накопления',f.reserve)+
    (f.firstShort?'<p>Не хватит до резерва '+dateText(f.firstShort,true)+'</p>':'')+'</section>'+
    tile('За этот месяц',row('Поступления',income)+row('Покупки',spent)+row('Взносы',loans))+
    tile('Счета',wallets+row('Без счёта',loose)+row('На вкладах',f.locked)+row('Имущество',portfolio(state,viewer).total))+
    tile('Покупки по категориям',[...categories].sort((a,b)=>b[1]-a[1]).map(([k,n])=>row(k,n)).join('')||'<p>За месяц покупок пока нет.</p>')+
    tile('Ближайшие платежи',f.pending.slice(0,6).map(x=>op(state.records[x.index],x.index,x.remaining)).join('')||'<p>Взносов в прогнозе нет.</p>')+
    tile('Последние операции',rows.slice(0,8).map(({r,i})=>op(r,i,r.fact)).join('')||'<p>Нажмите «Расход» или «Пополнение» для первой записи.</p>')+'</div>';
}
