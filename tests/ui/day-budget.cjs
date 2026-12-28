// No opening money, an expected receipt, a purchase plan and no habitual spending.
require('./harness.cjs')(async({assert,p,$,ready,go,close,size,fits,shot,errors})=>{
  await ready();
  const tomorrow=await p.evaluate(async()=>{
    const {today,offset,state}=await import('./core.js');
    const now=today(),next=offset(now,1);
    Object.assign(state,{opening:0,setupDone:true,capDaily:false,reserve:0,
      forecastMode:'fixed',through:offset(now,10),records:[
        {id:'bonus',date:now,type:'income',owner:'me',name:'Премия',plan:1000000,fact:null},
        {id:'food',date:next,type:'expense',owner:'me',name:'Продукты',plan:35000,fact:null}
      ]});
    return next;
  });
  await go('home');
  const summary=async()=>$('#detail .summary').innerText().then(s=>s.replace(/\s/g,''));
  assert.match(await summary(),/Можнопотратить0₽Подтвердитепоступление/);
  const day=$('.day[data-id="'+tomorrow+'"]');
  if(!await day.count())await go('next');
  await day.click();
  const text=await summary();
  assert.match(text,/Лимитнадень1000₽/);
  assert.match(text,/Запланировано[-−]350₽Можнопотратить650₽/);
  await shot('selected');
  await size(375);
  await fits('selected');
  await go('now');
  await go('budget');
  await fits('budget');
  await shot('budget');
  await $('#form details summary').click();
  await fits('proof');
  await close();
  assert.deepEqual(errors,[]);
  console.log('OK zero today, receipt and purchase plan tomorrow, compact breakdown');
});
