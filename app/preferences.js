import {homeLayout,blockTitles} from './today.js';
import { escapeText as esc, $, state, today, statementStart, end, through, monthEnd, money, dateText } from './core.js';
import { field, select, form, cashField, cents } from './controls.js';
import { capActive, salaryIds } from './finance.js';
import { latestStart } from './wallet.js';
import { accountOptions } from './walletUI.js';
import { demo, slot, protectedProfile } from './storage.js';
import { cfg } from './reminders.js';

export function preferences(openForm, typical, until=through(), initial='budget') {
  let blocks=homeLayout(state.homeOrder,state.homeBlocks);
  const tabs = {budget:'Бюджет',alerts:'Уведомления',view:'Вид и ввод',start:'История'};
  const latest = latestStart(state);
  const first = statementStart();
  const group = (name,html) => '<section data-pane="'+name+'">'+html+'</section>';
  const labels = Object.entries(tabs).map(([id,title])=>
    '<button type="button" data-pref="'+id+'">'+title+'</button>').join('');
  openForm('Настройки',
    '<nav class="tabs prefTabs" aria-label="Раздел настроек">'+labels+'</nav>' +
    group('budget',
      '<p>Резерв и верхний предел трат сохраняются отдельно. Сейчас открыт '+(state.familyEnabled?'семейный':'личный')+' бюджет.</p>'+ 
      field('Неприкосновенный запас, ₽',cashField('reserve',state.reserve)) +
      field('Дневной лимит',select('limitMode',{auto:'Автоматически',pay:'Экономить до следующей зарплаты',cap:'Постоянный потолок'},capActive(state)?state.pauseUntilPay?'pay':'cap':'auto')) +
      field('Верхний предел в день, ₽',cashField('limit',state.limit)) +
      '<small id="limitNote"></small>'+
      field('Привычный расход, ₽ в день',cashField('usual',state.usualDaily||null,false).replace('<input','<input placeholder="Не задан"'))+
      field('Без заданной суммы',select('habit',{auto:'По истории покупок',off:'Только по прогнозу'},state.ignoreHabit?'off':'auto'))+
      '<small id="habitNote">'+(typical?'Среднее по истории · '+money(typical)+' в день.':'Пока используем прогноз. Для среднего нужны 28 дней истории и покупки хотя бы в 14 днях за последние 90 дней.')+'</small>'+
      field('Период для расчёта лимита',select('horizon',{rolling:'На 12 месяцев вперёд',fixed:'До выбранного месяца'},until!==through()||state.forecastMode==='fixed'?'fixed':'rolling'))+
      field('Прогноз включительно по','<input required type="month" name="until" min="'+today().slice(0,7)+'" max="'+end.slice(0,7)+'" value="'+until.slice(0,7)+'">') +
      '<p>Лимит учитывает резерв, цели и платежи до конца выбранного месяца. Проверьте, что на весь срок внесены доходы и кредиты.</p>') +
    group('alerts',
      field('Напоминать о взносах за сколько дней','<input required type="number" name="lead" min="0" max="60" value="'+cfg().days+'">') +
      field('Где напоминать',select('desktop',{no:'Только в приложении',yes:'В приложении и в Windows'},cfg().desktop?'yes':'no')) +
      field('Уведомлять о расходах за день от, ₽',cashField('spendAlert',state.spendAlert||null,false))+
      field('Подписки и аномалии',select('signalsMode',{yes:'Показывать в уведомлениях',no:'Только в планах'},state.quietSignals?'no':'yes')) +
      '<p>При значении 0 напоминание появится в день платежа. Windows показывает его, пока приложение открыто или свёрнуто. Для закрытого приложения выгрузите календарь из раздела «Кредиты».</p>') +
    group('view',
      field('Плотность',select('density',{regular:'Обычная',compact:'Компактная'},state.compact?'compact':'regular'))+
      '<details><summary>Что показывать на главной</summary>'+Object.entries(blockTitles).map(([id,title])=>
        '<label class="remember"><input type="checkbox" name="show_'+id+'" '+(state.hiddenTiles?.includes(id)?'':'checked')+'>'+title+'</label>').join('')+'</details>'+
      field('Любимые категории через запятую','<input maxlength="180" name="favorites" placeholder="Еда, Авто, Кафе" value="'+esc(state.favorites||'')+'">')+
      field('Под сводкой на главной',select('order',{classic:'Сначала счета',activity:'Сначала операции',plan:'Сначала ближайшие платежи',chart:'Сначала график остатка',custom:'Свой порядок'},state.homeOrder||'classic'))+
      '<ol id="homeBlocks" aria-label="Порядок блоков"></ol><span id="orderStatus" class="srOnly" role="status"></span>'+
      '<details><summary>Быстрые клавиши</summary>'+field('Команды с Alt',select('keys',{classic:'N / I / O — расход, доход, история',digits:'2 / 3 / 4 — расход, доход, история',off:'Выключить'},state.keys||'classic'))+'<p>Alt + H — скрыть суммы · Alt + 1 — сегодня</p></details>'+
      (demo?'':('<details><summary>Профили и демо · Баланс 2.2.2</summary><p>Открыт профиль '+slot+(protectedProfile?' · защищён паролем':' · доступен в этой учётной записи Windows')+'. Основной профиль — 1.</p>'+
      (protectedProfile?'<button type="button" class="wide" data-action="lockProfile">Закрыть защищённое окно</button>':'')+
      field('Профиль',select('slot',Object.fromEntries(Array.from({length:9},(_,i)=>[i+1,'Профиль '+(i+1)])),String(slot===2?3:2)))+
      field('Действие',select('profileMode',{open:'Открыть или создать обычный',secure:'Создать с паролем',clone:'Скопировать текущий под паролем'},'open'))+
      '<p id="secureHint" hidden>Выберите свободный номер. Пароль от 12 символов вводится в отдельном окне. Восстановить его нельзя. При копировании исходный профиль и его автокопии останутся доступны как раньше.</p>'+
      '<button class="wide" type="button" data-action="profileWindow">Открыть профиль</button>'+
      '<button class="wide" type="button" data-action="demo">Попробовать демо без сохранения</button></details>'))+
      field('Тема',select('theme',{auto:'Как в Windows',dark:'Тёмная',light:'Светлая'},state.theme||'auto')) +
      field('При запуске открывать',select('landing',{today:'Сегодня',calendar:'Календарь'},state.landing || 'today')) +
      field('Период графика по умолчанию',select('periodDays',{'30':'30 дней','90':'90 дней','365':'365 дней'},String(state.chartDays || 30))) +
      field('Счёт для новых покупок и пополнений',select('preferredAccount',accountOptions(),state.preferredAccount || '')) +
      '<button type="button" class="wide" data-action="rules">Правила категорий · '+state.merchantRules.length+' ›</button>') +
    group('start',
      '<div class="summary"><b>' + (first?'Выписки с '+dateText(first,true):'Выписок пока нет') + '</b><p>Начало истории определяется по самой ранней загруженной операции.</p>' +
      (first?'<button type="button" class="wide" data-action="earliest">К первой операции ›</button>':'') + '</div>' +
      '<details><summary>Исходные данные для расчёта остатка</summary><p>Операции до этой отметки уже учтены в исходной сумме и доступны в истории. Для обычной сверки используйте «Сегодня» → «Остатки на счетах».</p>' +
      field('Дата и время исходного остатка','<input name="begin" type="datetime-local" required min="2000-01-01T00:00" max="'+latest+'" value="'+state.openingTime+'">') +
      '<small>Самая поздняя дата · '+dateText(latest.slice(0,10),true)+' в '+latest.slice(11)+'. Начало не может быть позже первой учтённой операции или сверки.</small>' +
      field('Деньги на старте, ₽',cashField('opening',state.opening)) +
      (state.familyEnabled ? field('Дополнительно у партнёра на старте, ₽',cashField('second',state.second||0)) : '') +
      '<p>Изменения затронут остаток за весь период. Уже импортированная история сохранит свой режим учёта.</p></details>'),
    v => {
      const second=v.second==null?(state.second||0):cents(v.second);
      const initialChange = cents(v.opening) + second - state.opening - (state.second || 0);
      if (initialChange && !confirm('Изменение стартовых сумм сдвинет текущий остаток на '+money(initialChange)+'. Сохранить?')) return false;
      Object.assign(state,{
        openingTime:v.begin, opening:cents(v.opening), second,
        reserve:cents(v.reserve), usualDaily:cents(v.usual)||0, ignoreHabit:v.habit==='off', capDaily:v.limitMode!=='auto',
        pauseUntilPay:v.limitMode==='pay'?{since:today(),seen:salaryIds(state)}:null,
        limit:v.limit == null ? state.limit : cents(v.limit), manual:'', forecastMode:v.horizon, through:v.until?monthEnd(v.until):null,
        reminders:{days:Number(v.lead),desktop:v.desktop==='yes'}, quietSignals:v.signalsMode==='no',
        compact:v.density==='compact',keys:v.keys,favorites:v.favorites.trim(),spendAlert:cents(v.spendAlert),
        hiddenTiles:Object.keys(blockTitles).filter(id=>!v['show_'+id]),
        homeOrder:v.order,homeBlocks:blocks,landing:v.landing, theme:v.theme==='auto'?'':v.theme, chartDays:Number(v.periodDays),
        preferredAccount:v.preferredAccount
      });
    }, 'Сохранить настройки');
  const e = form.elements;
  if(e.profileMode)e.profileMode.onchange=()=>{
    $('secureHint').hidden=e.profileMode.value==='open';
    form.querySelector('[data-action=profileWindow]').textContent=e.profileMode.value==='open'?'Открыть профиль':'Создать защищённый профиль';
  };
  const list=$('homeBlocks');
  function layout(){
    list.hidden=e.order.value!=='custom';
    if(list.hidden){blocks=homeLayout(e.order.value);return;}
    list.innerHTML=blocks.map((key,i)=>{
      const name=blockTitles[key];
      const move=(step,label,arrow)=>'<button type="button" aria-label="'+label+' · '+name+'" data-position="'+i+'" data-step="'+step+'" '+(blocks[i+step]?'':'disabled')+'>'+arrow+'</button>';
      return '<li><span>'+(i+1)+'. '+name+'</span>'+move(-1,'Выше','↑')+move(1,'Ниже','↓')+'</li>';
    }).join('');
  }
  e.order.onchange=layout;
  layout();
  list.onclick=event=>{
    const button=event.target.closest('button');
    if(!button||button.disabled)return;
    const i=Number(button.dataset.position),step=Number(button.dataset.step),to=i+step;
    [blocks[i],blocks[to]]=[blocks[to],blocks[i]];
    layout();
    const row=list.children[to];
    (row.querySelector('[data-step="'+step+'"]:enabled')||row.querySelector('button:enabled')).focus({preventScroll:true});
    $('orderStatus').textContent=blockTitles[blocks[to]]+' · позиция '+(to+1)+' из '+blocks.length;
  };
  function show(id) {
    for (const pane of form.querySelectorAll('[data-pane]')) pane.hidden = pane.dataset.pane!==id;
    for (const b of form.querySelectorAll('[data-pref]')) {
      const active = b.dataset.pref===id;
      b.classList.toggle('on',active);
      b.setAttribute('aria-pressed',String(active));
    }
  }
  for (const b of form.querySelectorAll('[data-pref]')) b.onclick=()=>show(b.dataset.pref);
  form.querySelectorAll('input').forEach(input=>input.oninvalid=()=>{
    show(input.closest('[data-pane]').dataset.pane);
    const section=input.closest('details');
    if(section)section.open=true;
  });
  function mode() {
    const auto=e.limitMode.value==='auto';
    e.limit.disabled = e.limit.parentElement.hidden = auto;
    $('limitNote').hidden=auto;
    $('limitNote').textContent=Number(e.limit.value)===0?'При нулевом пределе тратить нельзя. Выберите автоматический режим, чтобы снять ограничение.':
      e.limitMode.value==='pay'?'До подтверждения зарплаты или аванса.':'Лимит не превысит эту сумму даже после пополнения.';
    e.habit.parentElement.hidden=Number(e.usual.value)>0;
    $('habitNote').hidden=e.habit.parentElement.hidden||e.habit.value==='off';
  }
  e.limit.oninput=e.usual.oninput=e.habit.onchange=mode;
  const horizon=()=>{ e.until.disabled=e.until.parentElement.hidden=e.horizon.value!=='fixed'; };
  e.horizon.onchange=horizon;
  horizon();
  e.limitMode.onchange=mode;
  mode();
  show(initial);
}
