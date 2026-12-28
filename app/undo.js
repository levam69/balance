import {lastAction,previousVersion,replaceState} from './storage.js';
import {modal} from './controls.js';

export function refreshUndo(){
  const action=lastAction();
  for(const button of document.querySelectorAll('[data-action="undoLast"]')){
    button.disabled=!action;
    const label=action?'Отменить последнее изменение · '+action.title:'Нет изменений для отмены в этом бюджете';
    button.setAttribute('aria-label',label);
    button.title=label;
  }
}

export async function undoLast(save){
  const action=lastAction();
  if(!action)return;
  const mode=action.point.family?'Семейный бюджет':'Личный бюджет';
  const lines=[action.title,...action.details.filter(d=>d!==action.title)].slice(0,5);
  const scope=action.point.family===action.point.priorFamily?'':'\nВернётся предыдущий режим бюджета.';
  if(!confirm(mode+' · '+action.at.replace('T',' ')+'\n\n'+lines.join('\n')+
    '\n\nОтменить это изменение вместе со связанными записями?'+scope+
    '\nТекущее состояние сохранится в автокопии.'))return;
  try{
    const before=await previousVersion(action);
    if(modal.open)modal.close();
    replaceState(before);
    await save({kind:'revertLast'});
  }catch(err){
    alert(err.message);
  }
}
