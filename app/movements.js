import {budget} from './budget.js';
import { validDate, amountOk, offset, ownerOf } from './core.js';

// A movement keeps both pieces of bank evidence. It is not a purchase or salary.
export function movementDate(t){return (t.out||t.incoming).date;}
export function sides(t) {
  const legs=[];
  if(t.manualId || t.loanId) return legs;
  const r=t.out || t.incoming;
  if(t.from!=null && t.debit) legs.push({id:t.from,date:(t.out||r).date,value:-r.fact});
  if(t.to && t.credit) legs.push({id:t.to,date:(t.incoming||r).date,value:(t.incoming||r).fact});
  return legs;
}
export function checkTransfers(s,accounts,keys){
  s.transfers??=[];
  if(!Array.isArray(s.transfers))throw Error('Неверный список переводов.');
  const ids=new Set();
  for(const t of s.transfers){
    if(!t||typeof t.id!=='string'||!t.id||ids.has(t.id)||(!t.out&&!t.incoming)||
      !['own','card','loan','fx'].includes(t.kind)||
      (t.from && !accounts.has(t.from))||(t.to&&!accounts.has(t.to))||
      (t.to&&t.to===t.from)|| (t.kind==='fx'?(!t.out||!t.incoming||!t.from||!t.to):(t.out&&t.incoming&&t.out.fact!==t.incoming.fact)))
      throw Error('Проверьте счета и суммы переводов.');
    if((t.refund&&(t.kind!=='own'||t.from!=null||t.out||!t.incoming||t.debit||s.cards.some(c=>c.accountId===t.to)))||
       (t.out && (t.out.type!=='expense'||t.out.accountId!==t.from))||
       (t.incoming && (t.incoming.type!=='income'||t.incoming.accountId!==t.to))||
       (t.kind==='loan'&&(!t.out||!t.loanId&&!t.manualId)))throw Error('Проверьте направление перевода.');
    ids.add(t.id);
    for(const r of [t.out,t.incoming].filter(Boolean)){
      if(typeof r.bank!=='string'||!r.bank || keys.has(r.bank)||!amountOk(r.fact)||!r.fact||!validDate(r.date)||
        (r.interestPart!=null&&(!amountOk(r.interestPart)||r.interestPart>r.fact))||!accounts.has(r.accountId) || typeof r.posted!=='string' || typeof r.name!=='string')
        throw Error('Ошибка или повтор операции перевода.');
      keys.add(r.bank);
    }
  }
}
export const describe=r=>[r.name,r.originalCategory,r.comment].join(' ').toLowerCase().replaceAll('ё','е');
const repayment=/погашен|погасить|возврат (?:кредит|долга|задолженност)|платеж (?:по|за|в счет|на) (?:кредит|карт|займ)|оплата кредита|кредитн\S* карт|credit card payment|repayment|card payment received/;
const own=/между (?:своими|моими|собственными)|себе|на сво[йюеии]|своих счет|собственн\S* (?:счет|карт)|с мо[ей]|own account|internal transfer|между счетами/;
const transfer=/перевод|перечисл|сбп|пополнен|transfer|зачисление|payment received/;
const refund=/возврат(?:\s+(?!долга|кредит|задолженност|вклад|депозит|займа)|$)|к[еэ]шб[еэ]к|refund|отмена|cashback|сторно/;
const deposit=/(?:перевод|пополнен|возврат|открыт|закрыт|зачислен|вывод|взнос|сняти|перечисл|выплат).{0,80}(?:вклад|депозит)|(?:вклад|депозит).{0,40}(?:пополнен|закрыт|открыт)|(?:to|from) (?:a )?(?:term |fixed )?deposit/;
const charge=/процент.*(?:кредит|долг|пользован|займ)|начисле\S* процент|списан\S* процент|interest charge|^проценты(?:\s|$)/;
const diff=(a,b)=>Math.abs(Date.parse(a.date)-Date.parse(b.date))/86400000;
export function transferHints(r){return hintsFor(r,describe(r));}
function hintsFor(r,txt){
  return {own:own.test(txt),pay:repayment.test(txt),transfer:transfer.test(txt),
    deposit:deposit.test(txt),refund:refund.test(txt),charge:charge.test(txt),credit:/^кредиты?$/.test((r.originalCategory||'').trim().toLowerCase())||/karta-credit/.test(txt)};
}
function reference(r){
  if(!r.bank?.startsWith('["id"'))return '';
  try{return JSON.parse(r.bank.slice(0,r.bank.lastIndexOf('#')))[2]||'';}catch{return '';}
}
const leg=r=>r.type==='income'?'incoming':'out';
const other=r=>r.type==='income'?'out':'incoming';
function pairable(a,b,cards){
  if(a.accountId===b.accountId || a.fact!==b.fact || leg(a)===leg(b) || diff(a,b)>1)return false;
  const debit=a.type==='income'?b:a, credit=a.type==='income'?a:b;
  if(cards.has(debit.accountId))return false;
  const d=transferHints(debit), c=transferHints(credit);
  if(d.deposit||c.deposit||d.refund||c.refund||d.charge||c.charge||/комисси|service fee|transfer fee/.test(describe(a)+describe(b)))return false;
  const identified=d.pay||c.pay||d.own||c.own;
  const linkedText=(d.transfer||d.credit||d.own||d.pay)&&(c.transfer||c.pay||c.own);
  const sameRef=!!reference(a)&&reference(a)===reference(b);
  return (sameRef&&(identified||linkedText)) || (linkedText && (identified||cards.has(credit.accountId)||
    (a.posted===b.posted&&!a.posted.endsWith('T00:00'))));
}
export function paymentTargets(s){
  const list=[...(s.contracts||[])];
  const known=new Set(list.map(x=>JSON.stringify([x.name,x.owner])));
  for(const r of s.records){
    if(r.history||r.type!=='loan')continue;
    const owner=ownerOf(r), key=JSON.stringify([r.name,owner]);
    if(!known.has(key)){known.add(key);list.push({name:r.name,owner});}
  }
  return list;
}
export function analyzeMovements(s,accounts,fresh){
  const scope=budget(s);
  const cards=new Map((s.cards||[]).map(c=>[c.accountId,c]));
  const targets=paymentTargets(s);
  const known=targets.map((g,j)=>({g,j,label:g.name.toLowerCase().replaceAll('ё','е')})).filter(({g})=>
    ![...cards.values()].some(c=>g.name===c.name&&g.owner===c.owner));
  const dues=new Map();
  for(const x of s.records){
    if(x.type!=='loan'||x.history||!(x.plan>(x.fact||0)||x.fact))continue;
    for(const amount of new Set([x.plan-(x.fact||0),x.fact])){
      if(!amount)continue;
      if(!dues.has(amount))dues.set(amount,[]);
      dues.get(amount).push(x);
    }
  }
  const manual=new Set();
  const transferKey=(r,side,id)=>r.date+'|'+r.fact+'|'+side+'|'+id;
  const accountsById=new Map(accounts.map(a=>[a.id,a]));
  const cashAccounts=accounts.filter(a=>!cards.has(a.id));
  const destinations=accounts.filter(a=>cards.has(a.id));
  const buckets=new Map();
  const amounts={incoming:new Set(),out:new Set()};
  const add=(r,item)=>{
    amounts[leg(r)].add(r.fact);
    const k=r.fact+'|'+leg(r)+'|'+r.date;
    if(!buckets.has(k))buckets.set(k,[]);
    buckets.get(k).push({r,...item});
  };
  fresh.forEach(({record:r,timeAmbiguous},i)=>{if(!timeAmbiguous)add(r,{i});});
  for(const t of s.transfers||[]){
    if(t.kind==='fx')continue;
    if(t.manualMove&&t.out){
      manual.add(transferKey(t.out,'out',t.from));
      manual.add(transferKey(t.out,'incoming',t.to));
    }
    if(t.kind!=='loan'&&(!t.out||!t.incoming))add(t.out||t.incoming,{t});
  }
  for(const r of s.records) if(r.bank && !r.plan && ['income','expense'].includes(r.type))add(r,{old:r.id});
  const candidates=fresh.map(({record:r,timeAmbiguous})=>{
    if(timeAmbiguous||!amounts[other(r)].has(r.fact))return [];
    const nearby=[];
    for(const date of [offset(r.date,-1),r.date,offset(r.date,1)]){
      const group=buckets.get(r.fact+'|'+other(r)+'|'+date);
      if(!group)continue;
      if(nearby.length+group.length>50)return [];
      nearby.push(...group);
    }
    return nearby.filter(({r:b,t})=>{
      if(t && t[leg(r)==='out'?'from':'to'] && t[leg(r)==='out'?'from':'to']!==r.accountId)return false;
      if(t && r.accountId===b.accountId)return false;
      return !r.fx&&!b.fx&&pairable(r,b,cards);
    });
  });
  const count=new Map();
  for(const list of candidates)for(const m of list)count.set(m.r.id,(count.get(m.r.id)||0)+1);
  fresh.forEach((f,i)=>{
    const r=f.record, text=describe(r), h=hintsFor(r,text), isIn=r.type==='income', card=cards.get(r.accountId);
    if((h.transfer||h.own)&&manual.has(transferKey(r,leg(r),r.accountId))){
      f.route={target:'skip',reason:'Похож на ранее введённый перевод. Сверьте сумму, дату и счёт.'};
      return;
    }
    if(f.timeAmbiguous){
      f.route={target:'skip',reason:'Возможный повтор. В одной выписке нет точного времени. Сверьте операцию перед добавлением.'};
      return;
    }
    if(h.deposit){
      f.route={target:'skip',reason:'Проверьте операцию во «Вкладах». Перевод уже мог быть учтён при открытии или закрытии вклада.'};
      return;
    }
    if(isIn&&h.refund&&!card&&!/к[еэ]шб[еэ]к|cashback/.test(text)){
      f.route={target:'refund',reason:'Возврат увеличит остаток. Суммы доходов и первоначальных покупок не изменятся.'};
      return;
    }
    if(r.fx){
      if(transfer.test(r.name.toLowerCase())||h.own||h.pay||r.review)f.route={target:'skip',reason:'Валютный перевод. Сверьте обе стороны перед загрузкой.'};
      return;
    }
    if(h.charge && card && !isIn){r.category='Проценты по кредиту';return;}
    if(h.refund||(!isIn&&card)||/комисси|service fee|transfer fee/.test(text))return;
    const matches=candidates[i];
    const m=matches.length===1&&count.get(matches[0].r.id)===1?matches[0]:null;
    const sources=(isIn?cashAccounts:accounts).filter(a=>!a.currency);
    const digits=text.match(/\d{4,}/g);
    const explicit=digits?sources.filter(a=>a.id!==r.accountId&&digits.some(n=>n.endsWith(a.mask)||a.mask.endsWith(n))):[];
    const possible=h.own?sources.filter(a=>a.id!==r.accountId):[];
    const named=explicit.length===1?explicit[0]:null;
    const hint=h.own||h.pay||h.transfer||h.credit||r.interestPart!=null;
    const cardText=/карт|кредитк|card/i.test(text) && !/karta-credit/i.test(text);
    const scheduled=new Set();
    if(!isIn && (h.credit||h.pay||r.interestPart!=null)){
      for(const x of dues.get(r.fact)||[]){
        if(diff(x,r)>1)continue;
        const cc=[...cards.values()].find(c=>c.name===x.name&&c.owner===ownerOf(x));
        const loan=known.find(({g})=>g.name===x.name&&g.owner===ownerOf(x));
        if(cc)scheduled.add(cc.accountId);
        else if(loan&&!cardText)scheduled.add('loan:'+loan.j);
      }
    }
    const namedLoan=known.filter(({g,label})=>g.name.length>=4&&text.includes(label));
    const isCardPayment=card && isIn && hint && !/зарплат|заработн|дивиденд|премия|salary/.test(text);
    const candidate=m?.r.accountId||named?.id||[...scheduled][0];
    const hiddenLoan=typeof candidate==='string'&&candidate.startsWith('loan:')&&!scope.owned(targets[Number(candidate.slice(5))])||
      !named&&!m&&namedLoan.some(({g})=>!scope.owned(g));
    if(hiddenLoan||(accountsById.has(candidate)&&!scope.owned(accountsById.get(candidate)))||
       (!isIn&&h.pay&&!candidate&&destinations.some(a=>!scope.owned(a)))){
      f.route={target:'skip',reason:'Для сверки с другими счетами загрузите в семейном бюджете'};
    }else if(m && (m.i==null || candidates[m.i].length===1)){
      const otherAccount=accountsById.get(m.r.accountId);
      f.route={target:otherAccount.id,pair:m.i,prior:m.t?.id,old:m.old,reason:'Совпали сумма, направление и признаки перевода'};
    }else if(!matches.length && hint && named){
      f.route={target:named.id,reason:'Нашли окончание счёта в описании'};
    }else if(!isIn && !matches.length && hint && namedLoan.length===1 && !cardText) {
      f.route={target:'loan:'+namedLoan[0].j,reason:'Найдено название кредита'};
    }else if(!matches.length && scheduled.size===1){
      f.route={target:[...scheduled][0],reason:'Совпали сумма и дата платежа по графику'};
    }else if(!matches.length && !scheduled.size && !isIn && h.pay && destinations.length===1 &&
       (cardText || (!known.length && !/погашение (?:займа|ипотеки)/.test(text)))){
      f.route={target:destinations[0].id,reason:'Погашение кредитки, найдена одна карта'};
    }else if(!matches.length && isCardPayment){
      f.route={target:'external',reason:'Зачисление на кредитку, счёт списания неизвестен'};
    }else if(!matches.length && h.own && possible.length===1 && scope.owned(possible[0])&&!cards.has(possible[0].id)){
      f.route={target:possible[0].id,reason:'Перевод между своими счетами'};
    }else if(r.review || hint || matches.length || card&&isIn){
      f.route={target:h.credit||h.own||h.pay||matches.length||r.review||r.interestPart!=null?'skip':'normal',
        reason:'Проверьте направление и назначение'};
    }
    if(f.route) f.route.card=isIn?!!card:cards.has(f.route.target);
  });
}
export function samePayment(s,c,r,from,used){
  const matches=s.records.filter(x=>x.type==='loan'&&!x.bank&&!x.history&&x.fact===r.fact &&
    x.name===c.name&&x.owner===c.owner && (!from||!x.accountId||x.accountId===from) &&
    diff(x,r)<=1 && !used.has(x.id));
  return matches.length===1?matches[0]:null;
}
export function registerPayment(s,m,c,used){
  const r=m.out||m.incoming;
  if(m.manualId||m.settled||!m.credit)return;
  const existing=samePayment(s,c,r,m.from,used);
  if(existing){m.manualId=existing.id;used.add(existing.id);return;}
  const candidates=s.records.filter(x=>x.type==='loan'&&!x.history&&x.name===c.name&&x.owner===c.owner &&
    x.plan>(x.fact||0) && x.date>=offset(r.date,-35)).sort((a,b)=>a.date.localeCompare(b.date));
  const due=candidates.find(x=>diff(x,r)<=1&&x.plan-(x.fact||0)===r.fact)||candidates[0];
  if(due){
    const part=Math.min(r.fact,due.plan-(due.fact||0));
    if(c.minimum?.percent)m.dueTarget=due.plan-(due.fact||0);
    due.plan-=part;
    m.dueId=due.id;
    m.applied=part;
  }
  m.settled=true;
}
export function routeChoice(f,i,fields) {
  if(fields.get('merge'+i)==='skip')return 'skip';
  return fields.get('route'+i) || f.route?.target || 'normal';
}
export function collectTransfers(s,fresh,choices,statsOnly,checks){
  s.transfers??=[];
  s.cards??=[];
  const targets=paymentTargets(s);
  const reserved=new Set(s.transfers.flatMap(t=>[t.manualId,t.loanId]).filter(Boolean));
  const consumed=new Set(), remove=new Set();
  const take=i=>{
    const r=fresh[i].record;
    return {...r,history:statsOnly.has(r.accountId) || (r.history && !choices.has('recent'+i))};
  };
  const enabled=(id,r,fall)=>r?!r.history:!!id&&!fall.history&&!statsOnly.has(id)&&
    fall.posted.slice(0,16)>(checks.get(id)||s.openingTime);
  const items=fresh.map((f,i)=>i).sort((a,b)=>fresh[a].record.posted.localeCompare(fresh[b].record.posted));
  for (const i of items){
    const f=fresh[i], h=f.route;
    const dest=routeChoice(f,i,choices);
    if(consumed.has(i)||dest==='normal'||dest==='skip')continue;
    const r=take(i);
    const incoming=r.type==='income';
    if(dest==='fxMatch'){
      const transfer=s.transfers.find(t=>t.kind==='fx'&&t.id===h.id);
      if(!transfer?.[h.side]?.bank.startsWith('fx:'))throw Error('Обмен уже сверен.');
      transfer[h.side]={...r,fact:transfer[h.side].fact,fx:transfer[h.side].fx};
      consumed.add(i);
      continue;
    }
    if(dest==='refund'){
      if(!incoming||s.cards.some(c=>c.accountId===r.accountId))throw Error('Проверьте счёт возврата.');
      s.transfers.push({id:crypto.randomUUID(),kind:'own',refund:true,from:null,to:r.accountId,
        incoming:r,credit:!r.history,debit:false});
      consumed.add(i);
      continue;
    }
    if(dest.startsWith('loan:')){
      const loan=targets[Number(dest.slice(5))];
      if(!loan||incoming||s.cards.some(c=>loan.owner===c.owner&&loan.name===c.name))throw Error('Проверьте выбранный кредит.');
      const t={id:crypto.randomUUID(),kind:'loan',out:r,from:r.accountId,to:null,credit:!r.history,debit:!r.history};
      registerPayment(s,t,loan,reserved);
      if(!t.manualId) {
        t.loanId=crypto.randomUUID();
        s.records.push({id:t.loanId,name:loan.name,owner:loan.owner,ownerOverride:true,accountId:r.accountId,
          type:'loan',category:'Кредиты',fact:r.fact,plan:0,date:r.date,history:r.history,comment:r.comment||''});
      }
      s.transfers.push(t);
      consumed.add(i);
      continue;
    }
    const target=dest==='external'?null:dest;
    const from=incoming?target:r.accountId, to=incoming?r.accountId:target;
    const card=s.cards.find(c=>c.accountId===to);
    if(!to||from===to||s.cards.some(c=>c.accountId===from)||(!from&&!card))
      throw Error('Проверьте счета перевода.');
    const foreign=s.accounts.some(a=>a.currency&&(a.id===from||a.id===to));
    if(foreign&&(!h?.fx||h.target!==dest||routeChoice(fresh[h.pair],h.pair,choices)!==r.accountId))
      throw Error('Для обмена нужны обе стороны. Выберите обе строки или исключите их.');
    const legName=leg(r), matched=h && h.target===dest;
    let m=matched&&h.prior?s.transfers.find(t=>t.id===h.prior):null;
    if(m&&m[legName])throw Error('Это движение уже связано. Проверьте совпадение.');
    if(!m){
      m={id:crypto.randomUUID(),kind:foreign?'fx':card?'card':'own',from,to};
      s.transfers.push(m);
    }
    m[legName]=r;
    m.from=from; m.to=to;
    consumed.add(i);
    if(matched&&h.pair!=null){
      const j=h.pair, pairedChoice=routeChoice(fresh[j],j,choices);
      if(pairedChoice!=='skip'){
        if(pairedChoice!==r.accountId||consumed.has(j)) throw Error('Укажите одно направление для обеих строк перевода.');
        m[other(r)]=take(j);
        consumed.add(j);
      }
    } else if(matched&&h.old) {
      const earlier=s.records.find(x=>x.id===h.old);
      if(!earlier||remove.has(h.old))throw Error('Проверьте повторное совпадение перевода.');
      m[other(r)]=earlier;
      remove.add(h.old);
    }
    m.debit=enabled(from,m.out,r);
    m.credit=enabled(to,m.incoming,r);
    if(m.incoming?.interestPart!=null&&m.out?.interestPart!=null&&m.incoming.interestPart!==m.out.interestPart)
      throw Error('Для одного перевода указаны разные суммы процентов. Проверьте столбцы выписки.');
    if(card) registerPayment(s,m,card,reserved);
  }
  return {consumed,remove};
}
