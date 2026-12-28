import {budget} from './budget.js';
import { estimate } from './savings.js';
import { $, state, start, escapeText as esc, today, offset, dateText, money } from './core.js';
import { request } from './storage.js';
import { groups, pendingLoans as all } from './loans.js';
import { debt } from './creditTools.js';
import { findPatterns } from './patterns.js';

function issues(f) {
  const list = [],scope=budget(state);
  for(const g of f.grace) list.push(['payCard',state.accounts.findIndex(a=>a.id===g.c.accountId),
    g.c.name+' · '+money(g.remaining),(g.due<today()?'Срок льготы прошёл · ':'Сохранить льготу до ')+dateText(g.due,true)]);
  if (f.firstShort) list.unshift(['budget','',f.firstNegative?'Не хватит денег':'Резерв под угрозой',
    'С '+dateText(f.firstNegative||f.firstShort,true)+' · '+(f.firstNegative?'дефицит до '+money(-f.min):'до резерва не хватает '+money(f.reserve-f.min))]);
  const d=f.days[today()];
  const plans=f.health.issues.find(x=>x.id==='unconfirmed');
  if(plans)list.push([plans.action,'',plans.label+' · '+f.health.unconfirmed.length,plans.detail]);
  if(state.spendAlert>0&&d.spent>=state.spendAlert)list.push(['feed','today-expense','Расходы сегодня · '+money(d.spent),'Достигнут порог '+money(state.spendAlert)]);
  if(d.spent>f.limit)list.push(['budget','','Покупки выше лимита на '+money(d.spent-f.limit),'Открыть расчёт на сегодня']);
  if(f.health.issues.some(x=>['mismatch','card','opening'].includes(x.id)))list.push(['health','','Проверить исходные данные',f.health.issues.filter(x=>['mismatch','card','opening'].includes(x.id)).map(x=>x.label).join(' · ')]);
  state.records.forEach((r,i)=>{
    if(!scope.record(r))return;
    if (!r.history && r.type==='income' && r.date<=today() && r.fact==null && r.plan)
      list.push(['edit',i,r.name+' · '+money(r.plan),(r.date===today()?'Ожидается сегодня':'Не подтверждено · '+dateText(r.date,true))]);
  });
  state.deposits.forEach((d,i)=>{
    if(!scope.owned(d))return;
    if(d.mode==='monthly'&&!d.planned&&!d.closed){
      const row=estimate(d,today()).rows.find(x=>x.complete&&x.gain&&x.date>=start&&!d.receipts?.[x.date]);
      if(row)list.push(['savings','','Проверить проценты · '+d.name,dateText(row.date,true)+' · ≈ '+money(row.gain)]);
    }
    if (!d.closed && d.planned && d.open<=today()) list.push(['saving',i,d.name,'Проверить открытие вклада']);
    if (!d.closed && !d.planned && d.due<=today()) list.push(['redeem',i,d.name,'Подтвердить возврат вклада']);
  });
  const unsynced = groups().filter(g => {
    const d = debt(g);
    return !d.record || d.stale;
  }).length;
  if (unsynced) list.push(['debts','','Сверить остатки долгов · '+unsynced,'Открыть карточки кредитов']);
  const signals = findPatterns(state.records,today(),scope.record).filter(s=>!state.dismissed.includes(s.key));
  const subscriptions=signals.filter(s=>s.subscription);
  if(!state.quietSignals&&subscriptions.length)list.push(['signals','subscriptions','Возможные подписки · '+subscriptions.length,'Проверить и добавить в регулярные платежи']);
  const other=signals.filter(s=>!s.subscription);
  if (!state.quietSignals && other.length) list.push(['signals','','Проверить операции · '+other.length, [...new Set(other.map(s=>s.kind))].join(' · ')]);
  return list;
}
export const cfg = () => state.reminders || { days: 3, desktop: false };
const due = () => all().filter(({ r }) => r.date <= offset(today(), cfg().days));
let notified = '';
export function remind(f) {
  const items = due(),
    first = items[0],
    badge = $('notifyCount');
  const notices=issues(f);
  const count = Number(items.length > 0) + notices.length;
  const panel=$('analytics');
  if(!panel.hidden){
    $('subscriptionHint')?.remove();
    const hint=notices.find(([action,id])=>action==='signals'&&id==='subscriptions');
    if(hint)panel.insertAdjacentHTML('afterbegin','<button class="wide row" id="subscriptionHint" data-action="signals">'+esc(hint[2])+' · Проверить и добавить ›</button>');
  }
  badge.hidden = !count;
  badge.textContent = count;
  $('notifyTab').setAttribute('aria-label', 'Центр уведомлений · ' + count);
  $('dueNow').innerHTML = first
    ? '<button class="wide row" data-action="notify"><b>' +
      (first.r.date < today()
        ? 'Проверьте платёж'
        : first.r.date === today()
          ? 'Оплата сегодня'
          : 'Скоро платёж') +
      ' · ' +
      esc(first.r.name) +
      ' · ' +
      dateText(first.r.date) +
      '</b><span>' +
      money(first.amount) +
      ' ›</span></button>'
    : '';
  const grace=f.grace.filter(g=>g.due<=offset(today(),cfg().days));
  const key = today()+':'+grace.map(g=>g.c.accountId).join(',')+':' + items.map((x) => x.r.id).join(',');
  if ((first||grace.length) && cfg().desktop && notified !== key) {
    notified = key;
    request('notify').catch(() => {
      notified = '';
    });
  }
}
function ics(items) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Balance//Payment reminders//RU',
    'CALSCALE:GREGORIAN',
  ];
  const stamp = new Date()
    .toISOString()
    .replaceAll('-', '')
    .replaceAll(':', '')
    .replace(/\.\d+Z/, 'Z');
  for (const { r } of items) {
    const id = encodeURIComponent(r.id);
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + id + '@balance.local',
      'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + r.date.replaceAll('-', ''),
      'DTEND;VALUE=DATE:' + offset(r.date, 1).replaceAll('-', ''),
      'SUMMARY:Проверить кредитный платёж',
      'CLASS:PRIVATE',
    );
    for (const days of new Set([0, cfg().days]))
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'DESCRIPTION:Проверить платёж',
        'TRIGGER:' + (days ? '-P' + days + 'D' : 'PT0S'),
        'END:VALARM',
      );
    lines.push('END:VEVENT');
  }
  return lines.concat('END:VCALENDAR', '').join('\r\n');
}
export function reminderDialog(openForm,f) {
  const list=issues(f);
  const group=(title,keys)=>{
    const rows=list.filter(([action])=>keys.includes(action));
    if(!rows.length)return '';
    const html=rows.map(([action,id,name,note])=>
      '<button class="line" type="button" data-action="'+action+'" data-id="'+id+'"><div><b>'+esc(name)+
      '</b><small>'+esc(note)+'</small></div><b>›</b></button>');
    return '<section class="attentionGroup"><h3>'+title+' · '+rows.length+'</h3>'+html.slice(0,4).join('')+
      (rows.length>4?'<details><summary>Ещё '+(rows.length-4)+'</summary>'+html.slice(4).join('')+'</details>':'')+'</section>';
  };
  const near = due();
  const urgent = near.filter(x=>x.r.date<today()).length;
  const message = urgent ? 'Проверьте прошедшие платежи · '+urgent :
    near.length ? 'Ближайшие платежи · '+near.length : 'Срочных платежей нет';
  openForm('Центр уведомлений',
    '<button type="button" class="line" data-action="payments"><div><b>'+message+'</b>' +
    '<small>График платежей в разделе «Кредиты»</small></div><b>›</b></button>' +
    group('Деньги и риски',['budget','health','payCard','debts','feed','reviewPlans'])+
    group('Проверить поступления',['edit','redeem','saving','savings'])+
    group('Необычные расходы и подписки',['signals'])+
    (!list.length&&!near.length?'<p>Сейчас нет предупреждений по внесённым операциям.</p>':'')+
    '<button type="button" class="wide" data-action="alertSettings">Настроить уведомления</button>');
}

export async function exportCalendar() {
  const future = all().filter(x=>x.r.date>=today());
  if (!future.length) {
    $('icsHelp').textContent = 'Нет будущих взносов.';
    return;
  }
  try {
    const r = await request('calendar',{payload:ics(future)});
    $('icsHelp').textContent = r.saved
      ? 'Файл сохранён. Импортируйте его в личный календарь.'
      : 'Сохранение отменено.';
  } catch (err) {
    $('icsHelp').textContent = err.message;
  }
}
