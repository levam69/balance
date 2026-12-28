// No persistence: synthetic ledger in the test window only.
require('./harness.cjs')(async({p,ready,assert,errors})=>{
  await ready();
  const result=await p.evaluate(async()=>{
    const {today,offset,state,setStart}=await import('./core.js');
    const {run}=await import('./finance.js');
    const {drawToday}=await import('./today.js');
    const {checkForecast}=await import('./health.js');
    const day=today(),start=offset(day,-1499);
    const dates=Array.from({length:1500},(_,i)=>offset(day,-i));
    setStart(start);
    Object.assign(state,{openingTime:start+'T00:00',opening:8000000000,usualDaily:320000,accounts:[{id:'one',owner:'me',alias:'Счёт',source:'Банк',mask:'1111'}],
      records:Array.from({length:40000},(_,i)=>({id:String(i),type:'expense',date:dates[(i*131)%1500],name:'Магазин',category:'Продукты',accountId:'one',owner:'me',fact:500+i%100,plan:0}))});
    const calc=[],view=[];
    const {recordChanges}=await import('./journal.js');
    const changed=structuredClone(state);
    changed.records[20000].fact++;
    const journal=[];
    let f;
    for(let i=0;i<9;i++){
      const a=performance.now();
      f=run();f.health=checkForecast(state,f);
      const b=performance.now();drawToday(f);const c=performance.now();
      if(i>=2){calc.push(b-a);view.push(c-b);}
    }
    for(let i=0;i<5;i++){
      const a=performance.now();recordChanges(state,changed,{},i+1);
      journal.push(performance.now()-a);
    }
    const median=t=>Math.round(t.sort((a,b)=>a-b)[Math.floor(t.length/2)]*10)/10;
    return {journal:median(journal),calc:median(calc),home:median(view),cash:f.actual,limit:f.limit,remaining:f.remaining,
      month:document.querySelector('.monthValues').innerText,recent:document.querySelector('.recentActivity').innerText};
  });
  assert.equal(result.cash,7978020000);assert.equal(result.limit,320000);assert.deepEqual(errors,[]);
  console.log(JSON.stringify(result));
});
