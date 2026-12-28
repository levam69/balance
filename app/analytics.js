import {budget} from './budget.js';
import {incomeRows} from './income.js';
import { state,
  historyStart,monthEnd,offset,
  statementStart,
  money,
  person,
  ownerOf,
  categoryOf,
  escapeText,
  today,
  sumRows,
  monthLabel,
  people,
  dateText } from './core.js';
import { linked, byAccount } from './cards.js';
import { historyMix, budgetSplit } from './finance.js';
import { $, select, card } from './controls.js';
import {categoryChart} from './categoryChart.js';
import {merchantKey} from './patterns.js';
export function createAnalytics(entry, pickMonth) {
  let mix,
    allocation = [];
  let statsMonth = today().slice(0, 7),
    categoryFilter = '',
    query = '',
    exactName = false,
    ownerFilter = '',
    byOwner = false,
    historyMode = 'fact',
    withLoans = false;
  function aggregate(rows, key) {
    const sums = new Map();
    for (const r of rows) sums.set(key(r), (sums.get(key(r)) || 0) + r.value);
    return [...sums].sort((a, b) => b[1] - a[1]);
  }
  function statsRows(kind,period=statsMonth,since='') {
    const now=today();
    if(kind==='income')return incomeRows(state).filter(r=>r.date.startsWith(period)&&(!ownerFilter||ownerOf(r)===ownerFilter));
    const rows = [];
    const scope=budget(state);
    state.records.forEach((r, i) => {
      if(since&&(r.date<since||r.date.slice(0,7)>=statsMonth))return;
      if(!scope.record(r))return;
      if ((ownerFilter && ownerOf(r) !== ownerFilter) || !r.date.startsWith(period)) return;
      const credit = r.type === 'loan',
        income = r.type === 'income';
      // Card purchases are the expense. Paying that balance transfers principal.
      if ((credit && linked(r) && r.fact != null && kind!=='future') ||
          (income && byAccount(r.accountId))) return;
      if (income !== (kind === 'income') || (credit && !withLoans)) return;
      let value = 0;
      if (kind === 'future') {
        if (r.date < now || r.date > forecast.end) return;
        value = credit ? Math.max(0, r.plan - (r.fact || 0)) : r.fact === null ? r.plan : 0;
      } else if (r.date <= now) value = r.fact || 0;
      if (value > 0) rows.push({ ...r, i, category: categoryOf(r), value });
    });
    if(since)return rows;
    return rows.sort((a, b) =>
      kind === 'future'
        ? a.date.localeCompare(b.date)
        : (b.posted || b.date).localeCompare(a.posted || a.date),
    );
  }
  function remainingBudget() {
    return sumRows(allocation);
  }
  function splitByCategory(rows, kind) {
    return aggregate(kind === 'future' ? [...rows, ...allocation] : rows, (r) => r.category);
  }
  function predictionTable(future) {
    const entries = splitByCategory(future, 'future');
    const label = mix.count
      ? 'По ' + mix.count + ' операциям с ' + dateText(mix.since) + ' по ' + dateText(mix.until) + '.'
      : 'Нет истории покупок. Свободный лимит отнесён к категории «Прочее».';
    const total = sumRows(future) + remainingBudget();
    const split = byOwner && !ownerFilter;
    const owners = Object.keys(people());
    const amounts = new Map();
    for (const r of [...future, ...allocation]) {
      const name = r.category;
      if (!amounts.has(name)) amounts.set(name, { ...Object.fromEntries(owners.map(k=>[k,0])), estimate: 0 });
      const group = amounts.get(name);
      group[ownerOf(r)] += r.value;
      if (r.i === undefined) group.estimate += r.value;
    }
    const headers = split ? Object.values(people()) : ['В плане', 'Оценка'];
    const columns = (xs) => xs.map((x) => '<span>' + escapeText(x) + '</span>').join('');
    const mode = state.familyEnabled && !ownerFilter
      ? '<nav class="tabs"><button class="' +
        (!split ? 'on' : '') +
        '" id="showPlan">План и оценка</button><button class="' +
        (split ? 'on' : '') +
        '" id="showPeople">По владельцам</button></nav>'
      : '';
    const totalByOwner = owners.map((k) => money([...amounts.values()].reduce((s, row) => s + row[k], 0)));
    return (
      '<section class="pane estimates' +
      (split ? ' byOwner' : '') +
      '"><div class="row filters"><h2>Прогноз по категориям</h2>' +
      mode +
      '<strong>' +
      money(total) +
      '</strong></div>' +
      '<p class="muted">' +
      label +
      ' Неиспользованная часть лимита каждого дня распределяется по долям прошлых расходов. Покупки сверх лимита' +
      (withLoans ? ' и взносы по кредитам' : '') +
      ' добавлены отдельно.' +
      (ownerFilter && !mix.buckets.some((r) => r.owner === ownerFilter)
        ? ' Для этого владельца пока нет истории за период расчёта. Показаны только внесённые планы.'
        : '') +
      '</p>' +
      '<div class="breakdown heading"><span>Категория</span>' +
      columns(headers) +
      '<span>Итого</span></div>' +
      entries
        .map(([name, value], i) => {
          const row = amounts.get(name);
          const values = split ? owners.map((k) => row[k]) : [value - row.estimate, row.estimate];
          return (
            '<button class="breakdown" data-action="slice" data-kind="future" data-id="' +
            i +
            '"><span>' +
            escapeText(name) +
            '</span>' +
            columns(values.map(money)) +
            '<strong>' +
            money(value) +
            '</strong></button>'
          );
        })
        .join('') +
      (entries.length
        ? '<div class="breakdown heading"><span>Итого</span>' +
          columns(split ? totalByOwner : [money(sumRows(future)), money(remainingBudget())]) +
          '<strong>' +
          money(total) +
          '</strong></div>'
        : '<p class="muted">Нет платежей в пределах прогноза до ' +
          dateText(forecast.end, true) +
          '.</p>') +
      '</section>'
    );
  }
  function donut(rows,kind,title) {
    const total=sumRows(rows)+(kind==='future'?remainingBudget():0);
    return '<section class="pane categoryChart" data-chart="'+kind+'"><h2>'+title+'</h2>'+
      '<div class="ringarea"><div class="ring" data-kind="'+kind+'">'+
      '<svg viewBox="-105 -105 210 210" aria-hidden="true"><circle r="81"/></svg>'+
      '<div><strong>'+money(total)+'</strong><small>'+(kind==='future'?'в прогнозе':'по факту')+'</small></div></div>'+
      '<div class="legendlist"><p class="muted">За период нет операций</p></div></div>'+
      (total?'<small class="chartHint">Наведите на категорию для детализации. Нажмите, чтобы закрепить.</small><button type="button" class="unpin subtle" hidden>Открепить категорию ×</button>':'')+
      '<div class="places" id="places-'+kind+'" hidden></div></section>';
  }
  function drawHistory(source) {
    const term=merchantKey(query);
    const rows=source.filter(r=>{
      if(categoryFilter&&r.category!==categoryFilter)return false;
      if(!term)return true;
      if(exactName)return merchantKey(r.name)===term;
      return merchantKey([r.name,r.comment,r.category,r.date,person(r)].join(' ')).includes(term);
    });
    const allowance =
      historyMode === 'future' && !query
        ? sumRows(allocation.filter((r) => !categoryFilter || categoryFilter === r.category))
        : 0;
    $('found').textContent =
      rows.length +
      ' записей · ' +
      money(sumRows(rows)) +
      (allowance ? ' + ' + money(allowance) + ' по структуре прошлых расходов' : '');
    const results=$('results');
    results.replaceChildren();
    results.scrollTop=0;
    if(!rows.length){
      results.innerHTML='<p class="emptytext">'+(allowance
        ? 'По этой категории пока есть только оценка. Добавьте покупку в план для уточнения.'
        : 'Нет совпадений')+'</p>';
      return;
    }
    const more=document.createElement('button');
    more.type='button';
    more.className='wide';
    let index=0;
    function page(){
      const items=rows.slice(index,index+100);
      const html=items.map(r=>
          r.depositIndex === undefined
            ? entry(r.i, historyMode === 'future' ? r.value : null)
            : '<button class="line" data-action="saving" data-id="' +
              r.depositIndex +
              '"><div>' +
              escapeText(r.name) +
              '<small>Проценты · ' +
              dateText(r.date, true) +
              '</small></div><b class="plus">+' +
              money(r.value) +
              '</b></button>',
        )
        .join('');
      results.insertAdjacentHTML('beforeend',html);
      index+=items.length;
      if(index<rows.length){
        more.textContent='Показать ещё · осталось '+(rows.length-index);
        results.append(more);
      }else more.remove();
    }
    more.onclick=()=>{
      const first=index;
      page();
      results.children[first].focus({preventScroll:true});
    };
    page();
  }
  function comparison(fact,received) {
    if(!statsMonth)return '';
    const now=today(),end=monthEnd(statsMonth),balance=forecast.days[end]?.balance;
    const projected=!ownerFilter&&end>=now&&balance!=null?
      '<div class="reportValue">Прогноз на конец месяца без вкладов<b>'+money(balance)+'</b></div>':'';
    if(statsMonth>now.slice(0,7))return projected;
    const start=historyStart(),periods=[];
    const spent=sumRows(fact.filter(r=>r.type!=='loan'));
    const summary='<section class="pane reportNote"><h2>Итоги · '+monthLabel(statsMonth)+'</h2>'+
      '<div class="reportTotals"><div class="reportValue">Доходы за вычетом покупок<b class="'+(received<spent?'minus':'plus')+'">'+money(received-spent)+'</b></div>'+projected+'</div>'+
      '<small>Без погашений и переводов. Покупки с кредитки учтены в день покупки.</small>';
    if(start>=statsMonth+'-01')return summary+'</section>';
    const history=statsRows('fact','',offset(statsMonth+'-01',-93));
    const months=new Map();
    for(const r of history){
      const key=r.date.slice(0,7);
      if(!months.has(key))months.set(key,[]);
      months.get(key).push(r);
    }
    let date=statsMonth+'-01';
    for(let i=0;i<3;i++){
      const last=offset(date,-1);
      date=last.slice(0,7)+'-01';
      if(date<start)break;
      const until=statsMonth===now.slice(0,7)?Math.min(+now.slice(-2),+last.slice(-2)):31;
      periods.push((months.get(date.slice(0,7))||[]).filter(r=>+r.date.slice(-2)<=until));
    }
    if(!periods.length)return summary+'</section>';
    const sums=periods.map(sumRows),delta=sumRows(fact)-sums[0];
    const previous=new Map(aggregate(periods[0],categoryOf));
    const rises=aggregate(fact,categoryOf).map(([k,n])=>[k,n-(previous.get(k)||0)]).sort((a,b)=>b[1]-a[1]);
    return summary+'<p><b>'+(delta===0?'Как в прошлом месяце':(delta>0?'Больше':'Меньше')+' на '+money(Math.abs(delta))+' к прошлому месяцу')+'</b></p>'+
      '<small>'+(statsMonth===now.slice(0,7)?'С начала месяца по '+Number(now.slice(-2))+' число':'Полные месяцы')+' · по внесённым операциям'+
      (sums.length===3?' · среднее за 3 месяца '+money(Math.round(sums.reduce((a,b)=>a+b)/3)):'')+'</small>'+
      (rises[0]?.[1]>0?'<p>Самый большой рост · '+escapeText(rises[0][0])+' +'+money(rises[0][1])+'</p>':'')+'</section>';
  }
  function drawStats() {
    if(!state.familyEnabled){ownerFilter='';byOwner=false;}
    const days = forecast.days;
    mix = historyMix(state, today());
    allocation = budgetSplit(days, mix, statsMonth, today()).filter(
      (r) => !ownerFilter || r.owner === ownerFilter,
    );
    const earliest = statementStart();
    const fact = statsRows('fact'),
      future = statsRows('future'),
      income = statsRows('income');
    const reports={fact,future,income};
    const cats = splitByCategory(reports[historyMode],historyMode);
    if (!cats.some(([c]) => c === categoryFilter)) {
      categoryFilter = '';
      if(exactName){query='';exactName=false;}
    }
    const spent = sumRows(fact),
      received = sumRows(income),
      spare = remainingBudget();
    const area = $('analytics');
    area.innerHTML =
      '<div class="row filters"><div><h1>Аналитика</h1><small>' +
      (earliest ? 'Выписки с ' + dateText(earliest,true) : dateText(today(), true)) +
      '</small></div><nav class="filters">' +
      '<button data-action="exportIncome" data-id="'+statsMonth+'" data-owner="'+ownerFilter+'">Выгрузить доходы</button>'+
      '<button id="periodFilter" aria-haspopup="dialog" title="Месяц отчёта">'+(statsMonth?monthLabel(statsMonth):'Все месяцы')+' ▾</button>' +
      (state.familyEnabled?select('ownerFilter', { '': 'Вся семья', ...people() }, ownerFilter):'') +
      select('loansFilter', { yes: 'С кредитами', no: 'Только на жизнь' }, withLoans ? 'yes' : 'no') +
      '</nav></div>' +
      '<div class="cards">' +
      card(withLoans?'Расходы со взносами по кредитам':'Расходы', money(spent), fact.length + ' операций') +
      card('Доходы', money(received), 'По записям доходов') +
      card('Запланировано', money(sumRows(future)), 'Платежи и покупки по датам') +
      card('Будущие расходы', money(spare + sumRows(future)), 'План и оценка без уже оплаченного') +
      '</div>' +
      comparison(fact,received)+'<div class="charts">' +
      donut(fact, 'fact', 'Фактические расходы') +
      donut(future, 'future', 'Будущие расходы') +
      '</div>' +
      '<section class="pane"><h2>Как читать прогноз</h2><div class="forecastParts">'+
      '<div>Уже оплачено<strong>'+money(spent)+'</strong><small>За выбранный месяц. В будущие расходы не входит.</small></div>'+
      '<div>По датам<strong>'+money(sumRows(future))+'</strong><small>Неоплаченные планы'+(withLoans?' и платежи по графику, включая расчётные минимумы карт':' без кредитов')+'.</small></div>'+
      '<div>Оценка<strong>'+money(spare)+'</strong><small>Остаток дневных лимитов по долям категорий. Это не обязательный платёж.</small></div></div>'+
      '<p class="muted">До конца выбранного периода по плану и оценке осталось '+money(sumRows(future)+spare)+'. '+(withLoans?'Оплата долга по карте резервируется в прогнозе. В фактические расходы входят покупки с карты.':'')+'</p></section>'+
      predictionTable(future) +
      '<div class="charts">' +
      (received ? donut(income, 'income', 'Пополнения по категориям') : '') +
      (state.familyEnabled?'<section class="pane"><h2>Кто сколько потратил</h2>' +
      Object.entries(people())
        .filter(([k]) => !ownerFilter || ownerFilter === k)
        .map(
          ([key, name]) =>
            '<div class="line"><span>' +
            escapeText(name) +
            '</span><b>' +
            money(sumRows(fact.filter((r) => ownerOf(r) === key))) +
            '</b></div>',
        )
        .join('') +
      '</section>':'')+'</div>' +
      '<p class="muted expl">Выберите категорию на диаграмме, чтобы открыть операции. Прогноз с сегодняшнего дня до ' +
      dateText(forecast.end, true) +
      '. Доходы и кредитные платежи отмечайте вручную.</p>' +
      '<section class="pane" id="history"><div class="row filters">' +
      select('historyMode', { fact: 'Расходы', future: 'Планы', income: 'Пополнения' }, historyMode) +
      '<input placeholder="Поиск по названию или заметке" id="search" aria-label="Поиск по названию или заметке" value="' +
      escapeText(query) +
      '">' +
      select(
        'catFilter',
        { '': 'Все категории', ...Object.fromEntries(cats.map(([c]) => [c, c])) },
        categoryFilter,
      ) +
      '</div><small id="found"></small><div id="results"></div></section>';
    if ($('showPlan')) {
      $('showPlan').onclick = () => {
        byOwner = false;
        drawStats();
      };
      $('showPeople').onclick = () => {
        byOwner = true;
        drawStats();
      };
    }
    for(const chart of area.querySelectorAll('.categoryChart')){
      const kind=chart.dataset.chart,rows=reports[kind];
      categoryChart(chart,splitByCategory(rows,kind),rows,kind==='future'?allocation:[],openCategory);
    }
    const control = (name) => area.querySelector('[name="' + name + '"]');
    $('periodFilter').onclick = () => {
      const scope=budget(state);
      const last=state.records.reduce((d,r)=>scope.record(r)&&r.date>d?r.date:d,forecast.end);
      pickMonth(statsMonth, date=>{
        statsMonth=date.slice(0,7);
        categoryFilter='';
        drawStats();
        $('periodFilter').focus({preventScroll:true});
      }, historyStart(), last);
    };
    if(control('ownerFilter'))control('ownerFilter').onchange = (e) => {
      ownerFilter = e.target.value;
      categoryFilter = '';
      drawStats();
    };
    control('loansFilter').onchange = (e) => {
      withLoans = e.target.value === 'yes';
      drawStats();
    };
    control('historyMode').onchange = (e) => {
      historyMode = e.target.value;
      categoryFilter = '';
      drawStats();
    };
    control('catFilter').onchange = (e) => {
      if(exactName){exactName=false;query=$('search').value='';}
      categoryFilter = e.target.value;
      drawHistory(reports[historyMode]);
    };
    $('search').oninput = (e) => {
      exactName=false;
      query = e.target.value;
      drawHistory(reports[historyMode]);
    };
    drawHistory(reports[historyMode]);
  }

  function openCategory(kind,name,shop=''){
    historyMode=kind;
    categoryFilter=name;
    query=shop;
    exactName=!!shop;
    drawStats();
    $('history').scrollIntoView();
    $('search').focus({preventScroll:true});
  }
  let forecast;
  return {
    draw(f) {
      forecast = f;
      drawStats();
    },
    resetScope(){ownerFilter='';categoryFilter='';query='';exactName=false;byOwner=false;},
    get owner() {
      return ownerFilter || 'me';
    },
    updateDate(from, to) {
      if (statsMonth === from.slice(0, 7)) statsMonth = to.slice(0, 7);
    },
    showItem(item) {
      ownerFilter = '';
      statsMonth = item ? item.date.slice(0, 7) : '';
      historyMode = !item
        ? 'fact'
        : item.type === 'income'
          ? 'income'
          : item.fact === null
            ? 'future'
            : 'fact';
      categoryFilter = '';
      query = '';exactName=false;
    },
    focusCategory(kind, index) {
      openCategory(kind,splitByCategory(statsRows(kind),kind)[index][0]);
    },
  };
}
