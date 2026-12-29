import {bankSource,maskKey,nativeText} from './currency.js';
import {rawMoney} from './controls.js';
import {rubles} from './fx.js';
import {budget} from './budget.js';
import {routeFields,syncRoutes,selection} from './movementUI.js';
import { balances } from './wallet.js';
import { learn, rememberBox } from './rules.js';
import { $, field, select, form, modal } from './controls.js';
import {
  state,
  person,
  people,
  ownerOf,
  mapping,
  categoryOf,
  accountTitle,
  sourceKey,
  escapeText,
  money,
  sumRows,
  today,
  setOwner,
} from './core.js';
import { setupMapping } from './mappingUI.js';
import { createAccount, previewRows, commitImport } from './accounts.js';
import { replaceState } from './storage.js';

function accountList(entries, allowKnown) {
  const amounts = allowKnown ? balances(state,today()) : null;
  const rows = entries
    .map(({ account, count, total, matches=[] }, i) => {
      const checked = allowKnown || !account.owner;
      const choose = checked
        ? select('assign' + i, { '': 'Выберите', ...Object.fromEntries(matches.map(a=>['use:'+a.id,'Мой счёт · '+accountTitle(a)+' · '+person(a)])), ...(state.familyEnabled?people():{me:'Новый счёт'}) }, matches.length===1 && matches[0].source.trim().toLowerCase()===account.source.trim().toLowerCase()?'use:'+matches[0].id:(account.owner||(!state.familyEnabled&&!matches.length?'me':'')))
        : '<span class="tag">' + escapeText(person(account)) + '</span>';
      return (
        '<div class="binding"><input aria-label="Выбрать счёт ' +
        escapeText(accountTitle(account)) +
        '" type="checkbox" class="pick" value="' +
        i +
        '" ' +
        (checked ? '' : 'disabled') +
        '><div><b>' +
        escapeText(accountTitle(account)) +
        '</b><small>' +
        (allowKnown ? 'Остаток ' + money(amounts.get(account.id)) + ' · ' + count + ' записей' :
          count + ' записей · сумма операций ' + nativeText(total,account.currency)) +
        '</small></div>' +
        choose +
        '</div>'
      );
    })
    .join('');
  return (
    '<div class="bindings"><div class="batch"><label><input id="allMasks" type="checkbox"> Все</label>' +
    select('groupOwner', { '': 'Назначить выбранным', ...(state.familyEnabled?people():{me:'Мой счёт'}) }, '') +
    '</div>' +
    rows +
    '</div>'
  );
}
function wireBatch(container) {
  const available = Array.from(container.querySelectorAll('.pick:not(:disabled)'));
  const all = $('allMasks');
  container.querySelector('.batch').hidden = !available.length;
  all.onchange = () => available.forEach((box) => (box.checked = all.checked));
  for(const box of available)box.onchange=()=>{
    const count=available.filter(x=>x.checked).length;
    all.checked=count===available.length;
    all.indeterminate=count>0&&count<available.length;
  };
  const choose = container.querySelector('[name="groupOwner"]');
  choose.onchange = () => {
    const marked = available.filter((box) => box.checked);
    if (!marked.length) {
      alert('Отметьте нужные счета галочками.');
      choose.value = '';
      return;
    }
    if (!choose.value) return;
    for (const box of marked) {
      container.querySelector('[name="assign' + box.value + '"]').value = choose.value;
      box.checked = false;
    }
    all.indeterminate=all.checked=false;
    choose.value = '';
  };
}

export function manageAccounts(openForm) {
  const scope=budget(state);
  const entries = state.accounts.filter(scope.owned).map((account) => {
    const rows = state.records.filter((r) => scope.record(r)&&r.accountId === account.id);
    return { account, count: rows.length, total: sumRows(rows) };
  });
  openForm(
    'Владельцы счетов',
    '<button type="button" class="wide" data-action="balance">Изменить остатки или добавить счёт ›</button><p>Привязка применяется к прошлым и новым покупкам. Индивидуальные отметки на покупках сохраняются.</p>' +
      (entries.length ? accountList(entries, true) : '<p>Добавьте счёт вручную или импортируйте выписку.</p>') +
      '<p>Выберите владельца для каждого счёта или отметьте несколько галочками и назначьте вместе.</p>',
    (v) => {
      if (entries.some((a, i) => !v['assign' + i])) {
        alert('Назначьте владельцев всем счетам.');
        return false;
      }
      for(const [i,{account}] of entries.entries()){
        const c=state.cards.find(x=>x.accountId===account.id);
        const owner=v['assign'+i];
        if(c&&c.owner!==owner&&(state.records.some(r=>r.type==='loan'&&r.owner===owner&&r.name===c.name)||
          state.cards.some(x=>x.name===c.name&&x.owner===owner))){
          alert('У этого владельца уже есть долг с таким названием. Сначала переименуйте карту.');return false;
        }
      }
      entries.forEach(({ account }, i) => setOwner(state, account.id, v['assign' + i]));
    },
  );
  if (entries.length) wireBatch(form);
}

export function editImported(id, openForm) {
  const r = state.records[id];
  const account = state.accounts.find((a) => a.id === r.accountId);
  const choices =
    r.type === 'income'
      ? { history: 'Только статистика', income: 'В баланс' }
      : { history: 'Только статистика', expense: 'В дневном бюджете', extra: 'Сверх бюджета' };
  if (r.posted <= state.openingTime || r.date > today()) {
    delete choices.expense;
    delete choices.extra;
    delete choices.income;
  }
  const categories = new Set([...Object.keys(mapping), ...state.records.filter(budget(state).record).map(categoryOf)]);
  openForm(
    'Операция из выписки',
    (r.fx?'<p>'+nativeText(r.fx.amount,account.currency)+' · курс '+escapeText(r.fx.rate)+' ₽</p>':'')+
    '<b>' +
      escapeText(r.name) +
      '</b><p>' +
      escapeText(r.posted.replace('T', ' ')) +
      ' · ' +
      money(r.fact) +
      '<br>' +
      escapeText(accountTitle(account)) +
      ' · ' +
      escapeText(r.originalCategory || r.category) +
      '</p>' +
      field(
        'Чья операция',
        select(
          'owner',
          { auto: 'Как у счёта (' + person(account) + ')', ...people() },
          r.ownerOverride ? ownerOf(r) : 'auto',
        ),
      ) +
      field(
        'Категория',
        '<input name="category" list="categoryNames" required maxlength="90" value="' +
          escapeText(categoryOf(r)) +
          '"><datalist id="categoryNames">' +
          [...categories].map((n) => '<option>' + escapeText(n) + '</option>').join('') +
          '</datalist>',
      ) +
      field(
        'Комментарий',
        '<textarea name="comment" maxlength="800" rows="3">' + escapeText(r.comment || '') + '</textarea>',
      ) +
      (r.type !== 'income' ? rememberBox : '') +
      field('Влияние на баланс', select('impact', choices, r.history ? 'history' : r.type)),
    (v) => {
      r.ownerOverride = v.owner !== 'auto';
      r.owner = r.ownerOverride ? v.owner : account.owner;
      r.category = v.category.trim() || 'Прочее';
      if (v.remember) learn(state, r.name, r.category);
      r.comment = v.comment.trim();
      r.history = v.impact === 'history';
      if (r.type !== 'income') r.type = r.history ? 'expense' : v.impact;
    },
  );
}

export function importDialog(openForm, afterImport) {
  const scope=budget(state);
  const sources = new Set(state.accounts.filter(scope.owned).map((a) => a.currency?a.source.slice(0,-6):a.source));
  openForm(
    'Выписка по счетам',
    '<button type="button" class="wide" data-action="historyLog">История изменений и отмена импорта ›</button><h2 class="spaced">1. Файл и формат</h2><p>Выберите готовый шаблон или сопоставьте столбцы файла. Для одного счёта всегда используйте тот же источник. При совпадении масок у разных людей задайте разные источники.</p>' +
      field(
        'Банк или источник',
        '<input name="source" required placeholder="Название банка…" list="sources" maxlength="60"><datalist id="sources">' +
          [...sources].map((n) => '<option>' + escapeText(n) + '</option>').join('') +
          '</datalist>',
      ) +
      '<div id="templateMenu"></div>' +
      field('Выписка Excel или CSV', '<input id="statement" type="file" accept=".xlsx,.csv,.tsv,.txt">') +
      '<div id="mapping"></div><p role="status" id="mapInfo"></p><div id="preview"></div>',
  );
  const source = form.elements.source;
  const preview = $('preview');
  modal.classList.add('loanDialog');
  setupMapping(source, ({ purchases, excluded, bindings, skippedAccounts=0 }) => {
    if (!preview.isConnected) return;
    if (purchases.some((r) => r.posted.slice(0, 10) > today()))
      throw Error('Есть операции из будущего. Проверьте дату.');
    if (!purchases.length) {
      preview.textContent = 'В файле нет подходящих операций.';
      return;
    }
    const groups = new Map();
    for (const p of purchases) {
      const key=maskKey(p.mask,p.currency);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(p);
    }
    if(groups.size>256)throw Error('Слишком много счетов. Проверьте столбец номера счёта или разделите файл.');
    function assign() {
      if (!source.value.trim()) {
        preview.textContent = 'Укажите название источника.';
        return;
      }
      if([...groups.values()].some(([r])=>bankSource(source.value,r.currency).length>60)){
        preview.textContent='Сократите название банка до 54 символов.';return;
      }
      const entries = [...groups].map(([binding, rows]) => {
        const {mask,currency}=rows[0];
        const bank=bankSource(source.value,currency);
        const make=(owner,alias)=>({...createAccount(bank,mask,owner,alias),...(currency?{currency}:{})});
        if(bindings){
          const b=bindings.get(binding);
          return {account:b.account||make(b.owner,b.alias),count:rows.length,total:sumRows(rows),matches:[]};
        }
        const key = sourceKey(bank, mask);
        const saved = state.accounts.find((a) => sourceKey(a.source, a.mask) === key);
        return {
          account: saved || make(''),
          matches:saved?[]:state.accounts.filter(a=>scope.owned(a)&&a.currency===currency&&Math.min(a.mask.length,mask.length)>=4 &&
            (a.mask.endsWith(mask)||mask.endsWith(a.mask))&&!(groups.has(a.mask)&&mask!==a.mask)),
          count: rows.length,
          total: sumRows(rows),
        };
      });
      if(entries.some(({account})=>account.owner&&!scope.owned(account) ||
        !account.owner&&state.accounts.some(a=>!scope.owned(a)&&a.source.trim().toLowerCase()===account.source.trim().toLowerCase()&&
        Math.min(a.mask.length,account.mask.length)>=4&&(a.mask.endsWith(account.mask)||account.mask.endsWith(a.mask))))){
        preview.textContent='В файле есть счёт второго участника или общий счёт. Переключитесь на «Семейный» и загрузите файл там, чтобы не создавать дубликаты.';
        return;
      }
      const codes=[...new Set(purchases.map(p=>p.currency).filter(Boolean))];
      const rates=codes.map(code=>{
        const current=state.fxRates?.[code]?.rate;
        const suggested=current||purchases.find(r=>r.currency===code&&r.rate)?.rate||'';
        return field('Курс '+code+' в ₽ для строк без курса','<input class="unitInput" inputmode="decimal" name="fx_'+code+'" value="'+suggested+'" '+(current?'readonly':'')+'>');
      }).join('');
      preview.innerHTML =
        '<h2>2. Счета и владельцы</h2>'+accountList(entries, false) +rates+
        '<p>Проверьте найденные счета. При совпадении последних цифр можно выбрать уже добавленную карту. Создавайте новый счёт, только если его ещё нет в списке.</p><div id="matches"></div>';
      wireBatch(preview);
      preview.scrollIntoView({block:'nearest'});
      function show() {
        const links = new Map();
        const matches = $('matches');
        for (const [i, { account }] of entries.entries()) {
          const binding=maskKey(account.mask,account.currency);
          const owner = account.owner || form.elements['assign' + i].value;
          if(owner.startsWith('use:')){
            const saved=entries[i].matches.find(a=>'use:'+a.id===owner);
            if(!saved||[...links.values()].some(a=>a.id===saved.id)){
              matches.textContent='Выберите отдельный счёт для каждого номера выписки.';return;
            }
            links.set(binding,saved);continue;
          }
          if (!owner) {
            matches.textContent = 'Для каждого нового счёта выберите владельца.';
            return;
          }
          links.set(binding, { ...account, owner });
        }
        let fresh;
        try {
          for(const [key,a] of links)if(a.currency){
            const rate=rawMoney(form.elements['fx_'+a.currency].value);
            if(!rate)throw Error('Укажите курс '+a.currency+' для оценки счёта.');
            rubles(100,rate);
            links.set(key,{...a,importRate:rate});
          }
          fresh = previewRows(purchases, links, state); }
        catch(err){ matches.textContent=err.message; return; }
        matches.innerHTML =
          '<h2>3. Проверьте результат</h2><div class="summary">Новые операции: ' +
          fresh.length +
          '<br><span id="routeTotals"></span>' +
          '<br>Уже учтено: ' +
          (purchases.length - fresh.length) +
          '<br>Пропущено: ' +
          (excluded-skippedAccounts) +
          ' (статусы, фильтры и нулевые строки)'+(skippedAccounts?'<br>Не выбраны счета · '+skippedAccounts+' строк':'')+'</div>'+
          (fresh.some(f=>f.record.posted.endsWith('T00:00'))?
            '<p>Операции без времени считаются проведёнными в начале дня. За день сверки они могут попасть только в историю. Проверьте сумму перед добавлением.</p>':'');
        if (!fresh.length) return;
        const current = new Set(fresh.filter((m) => !m.record.history).map((m) => m.record.accountId));
        const impact = [...links.values()]
          .map((a, i) =>
            current.has(a.id)
              ? field(
                  escapeText(accountTitle(a) + ' · ' + person(a)),
                  select(
                    'impact' + i,
                    { auto: 'Статистика и общий баланс', history: 'Только статистика' },
                    'auto',
                  ),
                )
              : '',
          )
          .join('');
        const codesById=new Map([...links.values()].map(a=>[a.id,a.currency]));
        const pairs = fresh
          .map(({ existing, record, merge, reviewPlan }, i) => {
            if (!existing.length) return '';
            const choices = Object.fromEntries(
              existing.map(({ r, index }) => [
                'row' + index,
                (r.fact==null?'Зачесть в план · ':'')+r.date + ' · ' + r.name + ' · ' + money(r.fact ?? r.plan),
              ]),
            );
            return field(
              escapeText(
                record.date + ' · ' + record.name + ' · ' + money(record.fact) + ' · ' + person(record),
              ),
              select('merge' + i, { ...(reviewPlan?{'':record.fx?'Сверьте валютную операцию':record.type==='income'?'Сверьте проценты перед импортом':'Сверьте совпадение перед импортом'}:{}),new: 'Отдельная операция', ...choices }, merge||(reviewPlan?'':'new')),
            );
          })
          .join('');
        matches.innerHTML +=
          '<p>До ' +
          escapeText(state.openingTime.replace('T', ' ')) +
          ' включительно операции меняют только историю. Для сверенных счетов также исключены новые списания и доходы до минуты последней сверки.</p>' +
          routeFields(fresh,links) +
          (impact
            ? '<h3>Как учитывать новые операции</h3><p>Если деньги на счёте не входят в общий остаток, выберите «Только статистика». При сверке с ручной записью сохранится её режим учёта.</p>' +
              impact
            : '') +
          (pairs
            ? '<h3>Сверить ручные записи</h3><p>Однозначные совпадения выбраны заранее. «Зачесть в план» заменяет ожидаемую сумму фактической. Для подписок на привязанном счёте допускается сдвиг до двух дней.</p>' +
              pairs
            : '') +
          '<details><summary>Посмотреть операции и исключить лишние</summary><p>Снимите отметки у строк, которые не нужно учитывать.</p>' +
          fresh
            .map(
              ({ record: r }, i) =>
                '<label class="importRow"><input type="checkbox" checked name="take' +
                i +
                '"><span>' +
                r.date +
                ' · ' +
                escapeText(person(r)) +
                ' · ' +
                escapeText(r.name) +
                ' · ' +
                escapeText(r.category) +
                (r.history ? ' · только статистика' : '') +
                ' · ' +
                (r.type === 'income' ? '+' : '−') +
                (r.fx?nativeText(r.fx.amount,codesById.get(r.accountId))+' · ':'')+money(r.fact) +
                '</span></label>',
            )
            .join('') +
          '</details><p id="chosenCount"></p><button type="button" class="primary wide" id="applyImport">Добавить операции</button>';
        const recount = (event) => {
          syncRoutes(fresh,event);
          const chosen=selection(fresh,new FormData(form));
          $('chosenCount').textContent='Выбрано '+chosen.count+' из '+fresh.length+' · '+chosen.text;
          $('routeTotals').textContent=chosen.text;
          $('applyImport').disabled=!chosen.count;
        };
        matches.onchange = recount;
        recount();
        $('applyImport').onclick = () => {
          try {
            const fields = new FormData(form);
            fresh.forEach((_, i) => {
              if (!fields.has('take' + i)) fields.set('merge' + i, 'skip');
            });
            const statsOnly = new Set(
              [...links.values()].filter((a, i) => fields.get('impact' + i) === 'history').map((a) => a.id),
            );
            const unresolved=fresh.findIndex((f,i)=>f.reviewPlan&&!fields.get('merge'+i)&&(!fields.get('route'+i)||fields.get('route'+i)==='normal'));
            if(unresolved>=0){
              form.elements['merge'+unresolved].focus();
              throw Error('Укажите совпадающую запись или выберите отдельную операцию.');
            }
            const imported = commitImport(state, links, fresh, fields, statsOnly);
            if(bindings){
              const names=new Map((imported.statementNames||[]).map(b=>[b.key,b.id]));
              for(const [mask,b] of bindings)names.set(b.key,links.get(mask).id);
              imported.statementNames=Array.from(names,([key,id])=>({key,id}));
            }
            replaceState(imported);
            modal.close();
            afterImport({kind:'import',title:'Импорт · '+source.value.trim(),count:selection(fresh,fields).count});
          } catch (err) {
            alert(err.message);
          }
        };
      }
      for(const code of codes)form.elements['fx_'+code].oninput=show;
      preview.querySelector('.bindings').addEventListener('change', (e) => {
        if (e.target.tagName === 'SELECT') show();
      });
      show();
    }
    source.oninput = assign;
    assign();
  });
}
