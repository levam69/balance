import {nativeText} from './currency.js';
import {budget} from './budget.js';
import { $, state, accountTitle, escapeText as esc, money, dateText } from './core.js';
import {form,field,select,modal} from './controls.js';
import {byAccount,cardBreakdown} from './cards.js';
import {movementDate,routeChoice,samePayment,paymentTargets} from './movements.js';
import {undoImport} from './journal.js';
import {normalize} from './accounts.js';
import {replaceState} from './storage.js';

function title(id,accounts=state.accounts){
  if(!budget(state).account(id)&&state.accounts.some(a=>a.id===id))return 'Другой счёт';
  const a=accounts.find(a=>a.id===id);
  return a?accountTitle(a):'Источник не указан';
}
export function movementLine(t){
  const r=t.out||t.incoming;
  const c=budget(state).account(t.to)&&byAccount(t.to);
  const split=c&&cardBreakdown(c).splits.get(t.manualId||t.id);
  const loan=t.kind==='loan'&&state.records.find(x=>x.id===(t.loanId||t.manualId));
  const label=t.kind==='fx'?'Обмен валют':t.refund?'Возврат покупки':loan?'Платёж · '+esc(loan.name):t.kind==='card'?'Погашение кредитки':'Между счетами';
  const leg=row=>row.fx?nativeText(row.fx.amount,state.accounts.find(a=>a.id===row.accountId)?.currency):money(row.fact);
  const amount=t.kind==='fx'?leg(t.out)+' → '+leg(t.incoming):money(r.fact);
  return '<div class="movement"><div class="row"><b>'+label+'</b><b>'+amount+'</b></div>'+
    '<small>'+dateText(movementDate(t),true)+' · '+esc(title(t.from))+(loan?'':' → '+esc(title(t.to)))+'</small>'+
    (split?'<small>В основной долг '+money(split.principal)+' · проценты '+money(split.interest)+'</small>':'')+
    '<small>'+(t.manualMove?(t.settlement?'Ручной перевод · учтён во взаиморасчётах':'Ручной перевод'):t.manualId?'Совпало с ручным платежом':!t.credit&&!t.debit?'Только история':
      (t.out&&t.incoming?'Обе стороны подтверждены':t.from?'Одна строка выписки':'Учтено только зачисление'))+'</small></div>';
}
export function routeFields(fresh,links){
  const scope=budget(state);
  const accounts=[...new Map([...state.accounts.filter(scope.owned),...links.values()].map(a=>[a.id,a])).values()];
  const targets=paymentTargets(state);
  const used=new Set(state.transfers.map(t=>t.manualId));
  const skipped=[],review=[],external=[];
  const active=fresh.map(({record:r,route:h},i)=>{
    if(!h)return '';
    const incoming=r.type==='income';
    const options={normal:incoming?'Обычное зачисление':'Обычный расход',skip:'Пропустить'};
    if(h.target==='fxMatch')options.fxMatch='Уже записанный обмен';
    if(incoming&&!byAccount(r.accountId)) options.refund='Возврат покупки';
    if(incoming && byAccount(r.accountId)) options.external='Погашение · только зачисление';
    for(const a of accounts) {
      if((r.fx||a.currency)&&(!h.fx||a.id!==h.target))continue;
      if(a.id===r.accountId||incoming&&byAccount(a.id))continue;
      options[a.id]=(incoming?(byAccount(r.accountId)?'Погашение со счёта ':'Перевод со счёта '):
        (byAccount(a.id)?'Погашение кредитки ':'Перевод на счёт '))+accountTitle(a);
    }
    if(!incoming&&!r.fx) targets.forEach((g,j)=>{
      if(scope.owned(g)&&!state.cards.some(c=>c.name===g.name&&c.owner===g.owner)) options['loan:'+j]='Кредит · '+g.name;
    });
    const card=byAccount(incoming?r.accountId:h.target);
    const manual=card&&samePayment(state,card,r,incoming?h.target:r.accountId,used);
    const recent=r.history&&r.date>=state.openingTime.slice(0,10)?
      '<label class="remember"><input type="checkbox" name="recent'+i+'">Операция прошла после сверки, учесть в остатке</label>':'';
    const line='<div class="moveChoice">'+field(esc(r.date+' · '+title(r.accountId,accounts)+' · '+(incoming?'+':'−')+money(r.fact)+' · '+r.name),
      select('route'+i,options,h.target))+'<small>'+esc(h.reason)+
      (h.prior||h.old?' · вторая сторона уже загружена':h.pair!=null?' · обе стороны в файле':'')+
      (r.interestPart!=null?' · проценты '+money(r.interestPart):'')+(manual?' · уже внесено вручную':'')+(r.history?' · только история':'')+'</small>'+recent+'</div>';
    if(h.target==='skip'){
      const bucket=r.originalCategory==='Переводы людям'?skipped:r.originalCategory==='Переводы'&&!h.reason.includes('повтор')?external:review;
      bucket.push(line);return '';
    }
    return line;
  }).join('');
  const fold=(rows,label)=>rows.length?'<details class="splitDetails"><summary>'+label+' · '+rows.length+'</summary>'+rows.join('')+'</details>':'';
  const html=(fresh.some(f=>f.route?.reason.includes('Вкладах'))?'<p class="warn">Найдены движения по вкладам. Проверьте раздел «Вклады». Эти строки пока пропущены.</p>':'')+
    fold(review,'Нужно выбрать назначение, пока пропущены')+fold(skipped,'Переводы людям, пока пропущены')+fold(external,'Переводы без подтверждённой пары, пока пропущены')+
    (active.length>9000?'<details class="splitDetails"><summary>Проверить найденные операции</summary>'+active+'</details>':active);
  return html?'<h3>Переводы и погашения</h3><p>Проверьте счета. У связанных строк один перевод. Если счёт списания неизвестен, меняется только долг по карте.</p>'+html:'';
}
export function syncRoutes(fresh,event){
  const match=event?.target?.name?.match(/^route(\d+)$/);
  if(!match)return;
  const i=+match[1], h=fresh[i].route;
  if(h.pair==null)return;
  const j=h.pair;
  form.elements['route'+j].value=event.target.value===h.target?fresh[i].record.accountId:
    event.target.value==='normal'?'normal':'skip';
}
export function selection(fresh,fields) {
  let income=0,expense=0,count=0,transfers=0,repayments=0,refunds=0;
  const paired=new Set();
  for(const [i,f] of fresh.entries()){
    if(!fields.has('take'+i))continue;
    const dest=routeChoice(f,i,fields);
    if(dest==='skip')continue;
    count++;
    if(dest==='fxMatch')continue;
    if(dest==='refund'){refunds+=f.record.fact;continue;}
    if(dest!=='normal'){
      if(paired.has(i))continue;
      if(f.route?.pair!=null&&dest===f.route.target)paired.add(f.route.pair);
      if(dest.startsWith('loan:')||byAccount(f.record.type==='income'?f.record.accountId:dest))repayments++;
      else transfers++;
    }else if(f.record.type==='income')income+=f.record.fact;
    else expense+=f.record.fact;
  }
  return {count,text:'Расходы '+money(expense)+' · доходы '+money(income)+' · переводов '+transfers+' · погашений '+repayments+(refunds?' · возвраты '+money(refunds):'')};
}

export function historyDialog(openForm){
  const transfers=state.transfers.filter(budget(state).transfer);
  const next=state.journal.find(x=>x.kind==='import'&&!x.undone);
  const lines=state.journal.map((e,i)=>
    '<div class="activity"><small>'+esc(e.at.replace('T',' '))+'</small><b>'+esc(e.title)+'</b>'+
    e.details.filter(d=>d!==e.title).map(d=>'<small>'+esc(d)+'</small>').join('')+
    (e.undone?'<small>Загрузка отменена</small>':e.conflict?'<small>Связанные записи отредактированы. Для восстановления доступна резервная копия.</small>':
      next===e&&e.undo?'<button type="button" class="wide" data-action="undoImport" data-id="'+i+'">Отменить этот импорт</button>':'')+
    '</div>').join('');
  openForm('История изменений',
    '<nav class="tabs prefTabs"><button type="button" class="on" id="showLog">Изменения</button>'+
    '<button type="button" id="showMoves">Переводы · '+transfers.length+'</button></nav>'+
    '<div id="changeList"><p>Журнал и отмена импорта относятся ко всей базе, включая семейные записи.</p>'+(lines||'<p>Здесь появятся следующие сохранённые изменения.</p>')+'</div>'+
    '<div id="moveList" hidden></div>');
  function choose(moves){
    $('showLog').classList.toggle('on',!moves);
    $('showMoves').classList.toggle('on',moves);
    $('changeList').hidden=moves;
    $('moveList').hidden=!moves;
    if(moves)$('moveList').innerHTML=transfers.slice().sort((a,b)=>movementDate(b).localeCompare(movementDate(a))).map(movementLine).join('')||'<p>Переводов пока нет.</p>';
  }
  $('showLog').onclick=()=>choose(false);
  $('showMoves').onclick=()=>choose(true);
}
export async function revertImport(i,save){
  const entry=state.journal[i];
  try{
    const result=normalize(undoImport(state,entry.id));
    if(!confirm('Отменить загрузку «'+entry.title+'»? Вернутся прежние совпавшие операции и планы платежей. Остальные записи сохранятся.'))return;
    replaceState(result);
    modal.close();
    await save({kind:'undo',id:entry.id,title:'Отмена · '+entry.title});
  }catch(err){alert(err.message);}
}
