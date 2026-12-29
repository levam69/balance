import { $, state, today, accountTitle, mapping, categoryOf, ownerOf, people, money, dateText, escapeText as esc } from './core.js';
import { modal, field, select, cents } from './controls.js';
import { activity } from './today.js';
import { budget } from './budget.js';
import { byAccount } from './cards.js';
import { exportIncome } from './incomeUI.js';

const kinds={'':'Все операции',expense:'Расходы',income:'Доходы',payment:'Погашения',transfer:'Переводы и возвраты'};
const norm=s=>s.toLowerCase().replaceAll('ё','е').trim();
const fee='Проценты по кредиту';
const button=(id,label,style='')=>'<button type="button" class="'+style+'" id="'+id+'">'+label+'</button>';
const eligible=r=>r?.type==='expense' && r.fact>0 && !(byAccount(r.accountId)&&categoryOf(r)===fee);

// Keep the ledger index for opening a single row. Bulk actions use stable IDs,
// never a position in the filtered/sorted view.
function entries(){
  const scope=budget(state);
  const owners=new Map(state.accounts.filter(scope.owned).map(a=>[a.id,ownerOf(a)]));
  return activity().map(x=>{
    const r=x.action==='edit'?state.records[x.i]:x.action==='saving'?state.deposits[x.i]:null;
    const t=x.transfer;
    const accounts=t?[t.from,t.to].filter(id=>owners.has(id)):[x.action==='saving'?'savings':r?.accountId||'none'];
    const users=t?accounts.map(id=>owners.get(id)):[ownerOf(r)];
    const comment=(r?.comment||r?.note||'').trim();
    const tags=[x.cat,x.account,comment,r?.history?'Только история':''].filter(Boolean);
    const search=norm([x.title,x.date,...tags].join(' '));
    return {...x,accounts,users,tags,search,purchase:eligible(r)?r:null};
  });
}
function line(x,bulk,picked){
  const sign={expense:'−',income:'+',payment:'↗',transfer:'↔'}[x.kind];
  const id=x.purchase?.id;
  const pick=bulk&&id?'<label class="historyCheck"><input type="checkbox" data-pick="'+esc(id)+'" aria-label="Выбрать '+esc(x.title)+'" '+(picked.has(id)?'checked':'')+'></label>':'';
  return '<div class="historyLine">'+pick+
    '<button type="button" class="bankRow" data-action="'+x.action+'" data-id="'+esc(String(x.i))+'">'+
    '<i class="badge '+x.kind+'">'+sign+'</i><span><b>'+esc(x.title)+'</b><small>'+esc(x.tags.join(' · '))+'</small></span>'+
    '<span><b class="'+(x.kind==='income'?'plus':'')+'">'+(['expense','income'].includes(x.kind)?sign:'')+money(x.amount)+'</b>'+
    '<small>'+dateText(x.date,x.date.slice(0,4)!==today().slice(0,4))+'</small></span></button>'+
    (!bulk&&id?'<button type="button" class="historyRepeat" title="Повторить покупку" aria-label="Повторить '+esc(x.title)+'" data-action="repeatExpense" data-id="'+x.i+'">↻</button>':'')+'</div>';
}
export function activityDialog(openForm,filter,save){
  const todayOnly=filter==='today-expense';
  if(todayOnly)filter='expense';
  const list=entries(),scope=budget(state);
  const accounts={'':'Все счета',none:'Без привязки',savings:'Вклады'};
  for(const a of state.accounts.filter(scope.owned))accounts[a.id]=accountTitle(a);
  const categories=[...new Set(list.map(x=>x.cat))].sort((a,b)=>a.localeCompare(b,'ru'));
  const suggestions=[...new Set([...Object.keys(mapping),...list.filter(x=>x.purchase).map(x=>x.cat)])];
  const input=(key,label,type)=>field(label,'<input type="'+type+'" id="'+key+'" '+(type==='number'?'inputmode="decimal" min="0" step="0.01"':'')+'>');
  openForm('История операций',
    '<section id="historyPanel"><div id="flowFilters">'+
    '<input type="search" id="searchActivity" aria-label="Найти операцию" placeholder="Поиск по операциям…" title="Название, комментарий, категория или счёт">'+
    '<div class="historyPair">'+field('Тип',select('flowType',kinds,filter||'').replace('<select','<select id="flowType"'))+
    field('Месяц','<input type="month" id="flowMonth" value="'+(filter?today().slice(0,7):'')+'">')+'</div>'+
    ($('undoTab').disabled?'':'<button type="button" data-action="undoLast">Отменить последнее изменение</button>')+
    '<details id="flowMore"><summary>Фильтры <span id="flowFilterCount"></span></summary>'+
    '<div class="historyPair">'+input('flowFrom','С даты','date')+input('flowUntil','По дату','date')+
    field('Категория',select('flowCategory',Object.fromEntries([['','Все категории'],...categories.map(c=>[c,c])]),''))+
    field('Счёт',select('flowAccount',accounts,''))+
    input('flowMin','От, ₽','number')+input('flowMax','До, ₽','number')+
    (scope.family?field('Участник',select('flowOwner',{'':'Все участники',...people()},'')):'')+'</div></details></div>'+
    '<div class="historyActions">'+button('flowClear','Сбросить','subtle')+
    button('incomeCSV','Выгрузить найденные доходы')+
    button('flowChoose','Выбрать покупки')+'</div>'+
    '<section id="flowEditor" hidden><label class="historyCheck"><input type="checkbox" id="flowAll">Все покупки по фильтру</label>'+
    '<div class="historyPair">'+field('Новая категория','<input list="flowNames" id="flowNewCategory" maxlength="90" placeholder="Не менять">')+
    field('Заменить комментарий','<input id="flowComment" maxlength="800" placeholder="Не менять">')+'</div>'+
    '<datalist id="flowNames">'+suggestions.map(v=>'<option value="'+esc(v)+'"></option>').join('')+'</datalist>'+
    '<div class="historyActions"><span id="flowPicked" aria-live="polite"></span>'+button('flowApply','Применить','primary')+'</div>'+
    '<small>Суммы, счета и привязки выписки сохранятся. При изменении фильтров выбор сбросится.</small>'+
    '<div id="flowProblem" role="alert" class="warn"></div></section>'+
    '<div id="flowCount" role="status" aria-live="polite"></div><div id="flowRows"></div></section>');
  modal.classList.add('loanDialog');
  const filters=$('flowFilters'),picked=new Set();
  const val=k=>filters.querySelector('#'+k+',[name="'+k+'"]')?.value||'';
  if(todayOnly){
    $('flowMonth').value='';
    $('flowMore').open=true;
    $('flowFrom').value=$('flowUntil').value=today();
  }
  let rows=[],purchases=[],bulk=false,limit=100;
  function update(){
    const n=picked.size;
    $('flowAll').checked=n>0&&n===purchases.length;
    $('flowAll').indeterminate=n>0&&n<purchases.length;
    $('flowAll').disabled=!purchases.length;
    $('flowPicked').textContent='Выбрано '+n+' из '+purchases.length;
    $('flowApply').disabled=!n||!($('flowNewCategory').value.trim()||$('flowComment').value.trim());
    $('flowProblem').textContent='';
  }
  function paint(){
    const totals=new Map();
    for(const x of rows)totals.set(x.kind,(totals.get(x.kind)||0)+x.amount);
    $('flowCount').textContent=['Найдено операций · '+rows.length,...Array.from(totals,([kind,n])=>kinds[kind]+' '+money(n))].join(' · ');
    $('flowRows').innerHTML=rows.slice(0,limit).map(x=>line(x,bulk,picked)).join('')+
      (rows.length>limit?button('moreRows','Показать ещё','wide'):rows.length?'':'<p class="bankEmpty">Нет операций по выбранным условиям.</p>');
    if($('moreRows'))$('moreRows').onclick=()=>{limit+=100;paint();};
    $('flowEditor').hidden=!bulk;
    $('flowChoose').hidden=!bulk&&!purchases.length;
    $('flowChoose').textContent=bulk?'Отменить выбор':'Выбрать покупки';
    update();
  }
  function draw(event){
    if(event?.target===$('flowMonth'))$('flowFrom').value=$('flowUntil').value='';
    if(event?.target===$('flowFrom')||event?.target===$('flowUntil'))$('flowMonth').value='';
    picked.clear();limit=100;
    const term=norm(val('searchActivity')),type=val('flowType'),month=val('flowMonth'),from=val('flowFrom'),until=val('flowUntil');
    const cat=val('flowCategory'),account=val('flowAccount'),owner=val('flowOwner');
    const min=cents(val('flowMin')),max=val('flowMax')?cents(val('flowMax')):Infinity;
    const n=Array.from($('flowMore').querySelectorAll('input,select')).filter(el=>el.value).length;
    $('flowFilterCount').textContent=n?'· '+n:'';
    $('incomeCSV').hidden=type!=='income';
    const invalid=!!(from&&until&&from>until)||min>max||!!filters.querySelector(':invalid');
    rows=invalid?[]:list.filter(x=>(!type||x.kind===type)&&x.date.startsWith(month)&&x.date>=from&&(!until||x.date<=until)&&
      (!cat||cat===x.cat)&&(!account||x.accounts.includes(account))&&(!owner||x.users.includes(owner))&&
      x.amount>=min&&x.amount<=max&&x.search.includes(term));
    purchases=rows.map(x=>x.purchase).filter(Boolean);
    $('incomeCSV').disabled=!rows.length;
    paint();
    if(invalid)$('flowCount').textContent='Проверьте даты и диапазон сумм.';
  }
  filters.oninput=draw;
  $('incomeCSV').onclick=()=>{
    const selection=new Set(rows.filter(x=>x.kind==='income').map(x=>x.action+':'+x.i));
    if(selection.size)exportIncome(openForm,'','',selection);
  };
  $('flowClear').onclick=()=>{for(const el of filters.querySelectorAll('input,select'))el.value='';draw();};
  $('flowChoose').onclick=()=>{
    bulk=!bulk;picked.clear();
    $('flowNewCategory').value=$('flowComment').value='';
    paint();
  };
  $('flowRows').onchange=e=>{
    const id=e.target.dataset.pick;
    if(!id)return;
    if(e.target.checked)picked.add(id);else picked.delete(id);
    update();
  };
  $('flowAll').onchange=e=>{
    picked.clear();
    if(e.target.checked)for(const r of purchases)picked.add(r.id);
    paint();
  };
  $('flowNewCategory').oninput=$('flowComment').oninput=update;
  $('flowApply').onclick=async()=>{
    const changes=purchases.filter(r=>picked.has(r.id));
    const cat=$('flowNewCategory').value.trim(),comment=$('flowComment').value.trim();
    if(!changes.length||!cat&&!comment)return;
    const current=new Map(state.records.map(r=>[r.id,r])),visible=budget(state).record;
    if(changes.length!==picked.size||changes.some(r=>current.get(r.id)!==r||!eligible(r)||!visible(r))){
      $('flowProblem').textContent='Список изменился. Откройте историю заново.';return;
    }
    if(cat===fee&&changes.some(r=>byAccount(r.accountId))){
      $('flowProblem').textContent='Проценты меняют расчёт долга. Измените эту операцию отдельно.';return;
    }
    const category=cat?categoryOf({category:cat}):'';
    const summary=['Изменить покупки ('+changes.length+')?',category&&'Категория — '+category,comment&&'Заменить комментарии на «'+comment+'»'].filter(Boolean);
    if(!confirm(summary.join('\n')))return;
    for(const r of changes){
      if(category)r.category=category;
      if(comment)r.comment=comment;
    }
    modal.close();
    await save({title:'Правка покупок · '+changes.length});
  };
  draw();
}
