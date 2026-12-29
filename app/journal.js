import {generated} from './payroll.js';
import {stamp} from './wallet.js';
import {money} from './core.js';

const sections=['records','transfers','accounts'];
const byId=arr=>new Map((arr||[]).filter(r=>!generated(r)).map(r=>[r.id,r]));
// SQLite omits optional nulls and can return fields in a different order.
function same(a,b){
  if(a===b||a==null&&b==null)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  if(Array.isArray(a))return Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>same(v,b[i]));
  if(Array.isArray(b))return false;
  for(const key of Object.keys(a))if(!same(a[key],b[key]))return false;
  for(const key of Object.keys(b))if(b[key]!=null&&!Object.hasOwn(a,key))return false;
  return true;
}
const labels={holdings:'Имущество',fxRates:'Курсы валют',records:'Операции',transfers:'Переводы',accounts:'Счета',cards:'Кредитные карты',balances:'Сверка долгов',
  walletChecks:'Сверка счетов',salary:'Зарплата',deposits:'Вклады',goals:'Цели',budgets:'Бюджеты',
  contracts:'Кредиты',templates:'Шаблоны банка',merchantRules:'Правила категорий',reminders:'Уведомления',
  me:'Профиль',partner:'Профиль',partnerSalary:'Зарплата второго участника',familyEnabled:'Семейный режим',categoryShares:'Доли по категориям',theme:'Тема',splitMode:'Семейный бюджет',interestOverrides:'Проценты'};

function changes(old,next){
  const delta={},details=[];
  for(const key of sections){
    const was=byId(old[key]),after=byId(next[key]);
    const added=[],before=[],edited=[],removed=[];
    for(const [id,r] of after){
      if(!was.has(id)) added.push(id);
      else if(!same(was.get(id),r)) {before.push(was.get(id));edited.push(id);}
    }
    for(const [id,r] of was) if(!after.has(id)){before.push(r);removed.push(id);}
    if(!added.length&&!before.length) continue;
    delta[key]={added,before};
    details.push(labels[key]+' · '+[added.length?'добавлено '+added.length:'',
      edited.length?'изменено '+edited.length:'',removed.length?'удалено '+removed.length:''].filter(Boolean).join(', '));
    if(key==='records' && added.length+before.length<=4) {
      for(const id of [...added,...edited,...removed]){
        const a=was.get(id),b=after.get(id);
        const line=r=>r.date+' · '+r.name+' · '+money(r.fact??r.plan);
        details.push([a&&line(a),b&&line(b)].filter(Boolean).join(' → '));
      }
    }
  }
  const settings=Object.keys({...old,...next}).filter(k=>!sections.includes(k)&&k!=='journal'&&!same(old[k],next[k]));
  if(settings.length)details.push([...new Set(settings.map(k=>labels[k]||'Настройки'))].join(', '));
  return {delta,details};
}
export function recordChanges(old,next,event={},revision) {
  if(event.kind==='scope')return;
  if(event.kind==='revertLast'){
    const action=old.journal[0];
    next.journal=[{id:crypto.randomUUID(),at:stamp(),title:'Отменено · '+action.title,
      details:['Изменение от '+action.at.replace('T',' '),...action.details.filter(d=>d!==action.title)]},
      ...next.journal].slice(0,100);
    return;
  }
  if(event.kind==='restore') {
    next.journal=[{id:crypto.randomUUID(),at:stamp(),title:'Восстановление копии',details:[]},...(next.journal||[])].slice(0,100);
    return;
  }
  const {delta,details}=changes(old,next);
  if(!details.length && !event.kind) return;
  const list=next.journal||[];
  const item={id:crypto.randomUUID(),at:stamp(),title:event.title||details[0]||'Изменение данных',details};
  // The host atomically keeps the previous encrypted image on save. Remember
  // its revision, not a second (potentially very large) copy of the user's data.
  if(Number.isSafeInteger(revision)) item.point={revision,prior:old.journal?.[0]?.id||'',
    family:!!next.familyEnabled,priorFamily:!!old.familyEnabled};
  if(event.kind==='import') {
    item.undo=delta;
    item.kind='import';
    item.details.unshift('Загружено строк · '+event.count);
  }
  if(event.kind==='undo'){
    const original=list.find(x=>x.id===event.id);
    if(original){delete original.undo; original.undone=true;}
  }
  // An import can be reversed independently as long as its rows have not
  // subsequently been edited. Later imports can be unwound in reverse order.
  for(const k of ['records','transfers']) {
    const changed=new Set(delta[k]?.before.map(r=>r.id)||[]);
    if(changed.size && !event.kind) for(const entry of list) {
      const d=entry.undo?.[k];
      if(d && [...d.added,...d.before.map(x=>x.id)].some(id=>changed.has(id))) {
        entry.conflict=true; delete entry.undo;
      }
    }
  }
  next.journal=[item,...list].slice(0,100);
  let kept=0;
  for(const row of next.journal) if(row.undo && ++kept>10)delete row.undo;
}
export function undoImport(s,id){
  const active=s.journal?.find(e=>e.kind==='import'&&!e.undone);
  if(!active?.undo || active.id!==id)throw Error('Эту загрузку больше нельзя отменить отдельно.');
  const result=structuredClone(s);
  for(const k of sections){
    const d=active.undo[k];if(!d)continue;
    const created=new Set(d.added), prior=byId(d.before);
    const current=byId(result[k]);
    if([...created].some(x=>!current.has(x)))throw Error('Данные загрузки изменились.');
    for(const key of created){
      if(k==='accounts' && (result.records.some(r=>r.accountId===key) ||
        result.cards.some(c=>c.accountId===key) || result.transfers.some(t=>t.from===key||t.to===key) ||
        result.walletChecks.some(c=>c.id===key)||result.preferredAccount===key||
        result.salary?.account===key||result.partnerSalary?.account===key||current.get(key).alias))continue;
      current.delete(key);
    }
    for(const [key,r] of prior)current.set(key,structuredClone(r));
    result[k]=[...current.values()];
  }
  return result;
}
export function validateJournal(s){
  s.journal??=[];
  if(!Array.isArray(s.journal)||s.journal.length>100||s.journal.some(e=>!e||typeof e.id!=='string'||
    typeof e.title!=='string'||typeof e.at!=='string'||!Array.isArray(e.details)||
    (e.undo&&sections.some(k=>e.undo[k]&&(!Array.isArray(e.undo[k].added)||!Array.isArray(e.undo[k].before))))))
    throw Error('Некорректный журнал изменений.');
}
