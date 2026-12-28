// In-memory fixture only; no bank data, no calls to the persistence bridge.
require('./harness.cjs')(async({p,ready,assert,errors})=>{
  await ready();
  const results=await p.evaluate(async()=>{
    const {today,offset,state,setStart}=await import('./core.js');
    const {run,planLedger}=await import('./finance.js');
    const {checkForecast}=await import('./health.js');
    const {generateSalary}=await import('./payroll.js');
    const {withMinimums}=await import('./cards.js');
    const day=today(),dates=Array.from({length:1500},(_,i)=>offset(day,-i));
    const accounts=['cash','a','b','c'].map(id=>({id,owner:'me'}));
    setStart(dates.at(-1));
    Object.assign(state,{openingTime:dates.at(-1)+'T00:00',opening:8000000000,usualDaily:320000,accounts:accounts.slice(0,1),
      records:Array.from({length:40000},(_,i)=>({id:String(i),type:'expense',date:dates[(i*131)%1500],name:'Магазин',category:'Продукты',accountId:'cash',owner:'me',fact:500+i%100,plan:0}))});
    const result=[];
    for(const mode of ['cash','cards']){
      if(mode==='cards'){
        state.accounts=accounts;
        state.cards=accounts.slice(1).map(({id})=>({accountId:id,name:id,owner:'me',limit:20000000,amount:0,baseline:0,rate:24,
          minimum:{id,date:offset(day,10),amount:1200000,repeat:true},planGrace:true,grace:{amount:4500000,due:offset(day,30),paid:0}}));
        state.records.forEach((r,i)=>r.accountId=accounts[i%4].id);
        state.salary={day:5,second:20,first:5000000,total:10000000,from:day,skip:[]};
      }
      const times=[],end=offset(day,365);
      let f,h;
      for(let i=0;i<27;i++){
        const a=performance.now();
        const planned=planLedger?.(state,end);
        state.records=planned?.records??withMinimums(state,generateSalary(state,end),end);
        const b=performance.now();
        f=run(null,day,state.deposits,state.records,undefined,planned?.cards);const c=performance.now();
        h=checkForecast(state,f);const d=performance.now();
        if(i>=6)times.push([b-a,c-b,d-c,d-b,d-a]);
      }
      const med=times[0].map((_,k)=>Math.round(times.map(row=>row[k]).sort((a,b)=>a-b)[10]*10)/10);
      result.push({mode,med,check:[h.difference,f.actual,f.limit,f.remaining,f.min,f.pending.length,f.grace.length]});
    }
    return result;
  });
  assert.deepEqual(errors,[]);
  for(const x of results)assert.equal(x.check[0],0);
  assert.deepEqual(results[0].check.slice(1,4),[7978020000,320000,306500]);
  console.log('ms [plans, forecast, reconciliation, forecast+reconciliation, total]',JSON.stringify(results));
});
