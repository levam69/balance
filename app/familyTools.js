import { state, today, people, accountTitle, escapeText as esc, money, start } from './core.js';
import { field, cents, cashField, select, dateField } from './controls.js';
import {balances,stamp} from './wallet.js';
import {byAccount} from './cards.js';

export function participants(open){
  const members=Object.entries(state.members||{});
  const input=(key,name)=>field('Имя','<input required maxlength="48" name="'+key+'" value="'+esc(name)+'">');
  open('Участники семьи','<p>Для каждого участника можно назначать счета, покупки, планы и цели. В разделе «Общие расходы» выберите участников для взаиморасчётов за месяц. Зарплатный график доступен для основной пары.</p>'+
    members.map(([k,n])=>input(k,n)).join('')+
    (members.length<8?field('Добавить участника','<input name="extraName" maxlength="48" placeholder="Имя">'):''),
    v=>{
      const next=Object.fromEntries(members.map(([key])=>[key,v[key].trim()]));
      if(v.extraName?.trim()){
        const key=Array.from({length:8},(_,i)=>'member'+(i+1)).find(k=>!next[k]);
        next[key]=v.extraName.trim();
      }
      const names=[people().me,people().partner,people().shared,...Object.values(next)].map(n=>n.trim().toLowerCase());
      if(names.includes('')||new Set(names).size!==names.length){alert('Укажите разные непустые имена участников.');return false;}
      state.members=next;
    });
}
export function personSummary(open,current='partner'){
  const {me,shared,...options}=people();
  open('Личный обзор',field('Участник',select('viewer',options,current||'partner'))+
    '<button type="button" class="wide primary" data-action="openMember">Открыть бюджет участника</button>'+ 
    '<p>Личные счета, операции и платежи с отдельным резервом и дневным лимитом.</p>'+
    '<button type="button" class="wide" data-action="members">Участники семьи ›</button>');
}
export function moveMoney(open){
  const amounts=balances(state,today());
  const accounts=state.accounts.filter(a=>!a.currency&&!byAccount(a.id));
  if(accounts.length<2)return open('Перевод','<p>Для перевода нужны два некредитных счёта.</p><button type="button" class="wide" data-action="addAccount">Добавить счёт ›</button>');
  const options=Object.fromEntries(accounts.map(a=>[a.id,accountTitle(a)+' · '+people()[a.owner]+' · '+money(amounts.get(a.id))]));
  const from=accounts.find(a=>a.owner==='me')||accounts[0];
  const to=accounts.find(a=>a.owner==='shared'&&a!==from)||accounts.find(a=>a!==from);
  open('Перевод между счетами',field('Откуда',select('source',options,from.id))+field('Куда',select('destination',options,to.id))+
    field('Сумма, ₽',cashField('value',null))+field('Дата',dateField('day',today(),start,today()))+
    '<label class="remember"><input type="checkbox" name="settle">Учесть во взаиморасчётах за месяц перевода</label><p>Записывается уже выполненный перевод. Доходы и расходы не изменятся.</p>',v=>{
      const fact=cents(v.value),from=v.source,to=v.destination;
      if(from===to||!fact||amounts.get(from)<fact){alert('Выберите разные счета и проверьте доступную сумму.');return false;}
      if(v.settle){
        const weights=state.monthlyGroups?.[v.day.slice(0,7)]?.weights;
        const eligible=weights?Object.keys(weights):['me','partner'];
        const payers=accounts.filter(a=>[from,to].includes(a.id)).map(a=>a.owner);
        if(new Set(payers).size!==2||payers.some(id=>!eligible.includes(id))){
          alert('Выберите личные счета двух участников. Состав на месяц перевода можно изменить в разделе «Общие расходы».');return false;
        }
      }
      const id=crypto.randomUUID();
      state.transfers.push({id,kind:'own',from,to,debit:true,credit:true,manualMove:true,settlement:!!v.settle,
        out:{id,bank:'manual:'+id,type:'expense',date:v.day,posted:v.day===today()?stamp():v.day+'T12:00',name:'Перевод между счетами',accountId:from,fact}});
    },'Записать перевод');
}
