import {budget} from './budget.js';
import {state,$,today,monthEnd,money,accountTitle,people} from './core.js';
import {field,form,select} from './controls.js';
import {byAccount} from './cards.js';
import {request} from './storage.js';
import {incomeReport} from './income.js';

export function exportIncome(openForm,month,owner,selection){
  const fallback=today().slice(0,7);
  const m=month??fallback;
  const from=m?m+'-01':'';
  const until=m?monthEnd(m):today();
  const accounts={'':'Все счета',none:'Без привязки'};
  for(const a of state.accounts.filter(budget(state).owned))if(!byAccount(a.id))accounts[a.id]=accountTitle(a);
  openForm('Выгрузка доходов',
    (selection?'<p>Только поступления, найденные в истории. Учтены все фильтры и поиск, включая строки за пределами первой страницы.</p>':
    '<div class="pair">'+field('С даты','<input type="date" name="from" value="'+from+'">')+
      field('По дату','<input type="date" name="until" value="'+(until>today()?today():until)+'">')+'</div>'+
    '<button type="button" class="subtle" id="incomeAll">За всё время</button>'+
    field('Счёт',select('source',accounts,''))+
    (state.familyEnabled?field('Чьи доходы',select('person',{'':'Все участники',...people()},owner||'')):''))+
    '<div id="reportStatus" class="summary" role="status"></div>'+
    '<p>Фактические поступления из истории и полученные проценты по вкладам. Переводы между счетами, возврат суммы вклада, пополнения кредиток и будущие доходы исключены.</p>'+
    '<p>CSV для Excel содержит названия счетов и комментарии. Файл сохраняется без шифрования.</p>'+
    '<button type="button" class="primary wide" id="saveIncome">Сохранить CSV</button>');
  const e=form.elements,btn=$('saveIncome'),box=$('reportStatus');
  function update(){
    const a=e.from?.value||'',b=e.until?.value||today();
    if(a>b||!form.checkValidity()){btn.disabled=true;box.textContent='Проверьте даты периода.';return;}
    const r=incomeReport(state,{from:a,until:b,account:e.source?.value,owner:e.person?.value},selection);
    box.textContent='Поступлений · '+r.count+'  /  '+money(r.total);
    btn.disabled=!r.count;
    return r;
  }
  if(!selection)$('incomeAll').onclick=()=>{e.from.value='';e.until.value=today();update();};
  btn.onclick=async()=>{
    const r=update();if(!r?.count)return;
    try{
      const answer=await request('incomeCsv',{payload:r.csv});
      if(answer.saved)box.textContent='Сохранено · '+r.count+' поступлений на '+money(r.total);
    }catch(error){box.textContent=error.message;}
  };
  form.oninput=update;update();
}
