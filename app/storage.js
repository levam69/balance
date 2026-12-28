import { recordChanges } from './journal.js';
import { generated } from './payroll.js';
import { state, setStart,today,offset } from './core.js';
import { normalize,normalizeOwned } from './accounts.js';

const bridge = window.chrome?.webview;
let revision;
export let slot=1,protectedProfile=false;
export let demo=false;
export function beginDemo(){
  const now=today();
  const records=['Продукты','Авто','Рестораны','Дом'].map((category,i)=>({
    type:'expense',date:offset(now,-i),category,name:category,plan:0,fact:[54000,145000,97000,238000][i],owner:'me'
  }));
  records.push({type:'loan',name:'Кредит на ремонт',date:offset(now,6),owner:'me',plan:870000,fact:null});
  const sample=normalize({version:2,openingTime:offset(now,-10)+'T00:00',opening:6800000,limit:0,reserve:1000000,accounts:[],records,
    salary:{from:now,day:5,second:20,total:10000000,first:5000000,account:'',skip:[]},
    goals:[{name:'Путешествие',owner:'me',saved:500000,target:4000000,date:offset(now,80)}]});
  demo=true;
  committed=sample;
  replaceState(structuredClone(sample));
}
let busy = false;

export function request(action, data = {}) {
  if(demo)return Promise.reject(Error('В демо доступен только временный бюджет.'));
  if (!bridge) throw Error('Откройте Balance.exe из распакованной папки.');
  if (busy) throw Error('Подождите завершения сохранения.');
  busy = true;
  document.body.inert = true;
  return new Promise((resolve, reject) => {
    function onResponse(e) {
      bridge.removeEventListener('message', onResponse);
      busy = false;
      document.body.inert = false;
      if (e.data.error) reject(Error(e.data.error));
      else resolve(e.data);
    }
    bridge.addEventListener('message', onResponse);
    try {
      bridge.postMessage({ action, ...data });
    } catch (err) {
      onResponse({ data: { error: err.message } });
    }
  });
}
let committed;
export function replaceState(value) {
  if(Object.hasOwn(value,'__proto__'))throw Error('Недопустимые поля профиля.');
  setStart(value.openingTime);
  for (const prop of Object.keys(state)) delete state[prop];
  Object.assign(state, value);
}
export async function initialize() {
  const data = await request('load');
  slot=Number(data.slot)||1;
  protectedProfile=data.protectedProfile===true;
  revision = data.revision;
  committed = normalizeOwned(data.state);
  replaceState(structuredClone(committed));
}
export async function persist(event={},prepare) {
  try {
    const draft=normalizeOwned({...state,records:state.records.filter(r=>!generated(r))});
    if(!demo&&event.kind!=='checkpoint')recordChanges(committed,draft,event,revision);
    if(prepare&&!demo){
      setStart(draft.openingTime);
      prepare(draft);
    }
    // Keep exactly one detached snapshot for rollback and change tracking.
    const snapshot=structuredClone(draft);
    if(!demo){
      const reply=await request('save',{revision,state:snapshot});
      revision=reply.revision;
    }
    committed=snapshot;
    replaceState(draft);
  } catch (err) {
    replaceState(structuredClone(committed));
    throw err;
  }
}
export function lastAction(){
  const action=committed?.journal?.[0], point=action?.point;
  if(!point || !Number.isSafeInteger(point.revision) || point.revision<1 ||
    point.revision>=revision || revision-point.revision>30 || point.family!==!!state.familyEnabled)return null;
  return action;
}
export async function previousVersion(action){
  if(action!==lastAction())throw Error('Данные изменились. Проверьте последнее действие.');
  const {point}=action;
  const {names}=await request('copies');
  // Switching budgets saves preferences without creating a new journal entry.
  // Never assume that the first snapshot is the one preceding the change.
  for(const name of names){
    const result=await request('readCopy',{name});
    if(result.revision!==point.revision)continue;
    const before=normalizeOwned(result.state);
    if((before.journal[0]?.id||'')===point.prior && before.familyEnabled===point.priorFamily &&
       action===lastAction())return before;
  }
  throw Error('Копия до изменения недоступна. Данные сохранены без изменений.');
}
