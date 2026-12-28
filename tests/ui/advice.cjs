require('./harness.cjs')(async({assert,p,$,ready,go,field,submit,size,shot,errors,close,fits})=>{
  await ready();await p.emulateMedia({reducedMotion:'reduce'});
  await p.clock.setFixedTime(new Date('2030-01-31T12:00:00'));await p.reload();await ready();
  await go('balance');await field('loose','150000');await submit();
  await go('add');await $('#subPreset').click();await field('plan',450);await field('title','Музыка');await field('repeat','2030-03');await submit();
  await p.reload();await ready();
  const series=()=>p.evaluate(async()=>{
    const {state}=await import('./core.js');
    return state.records.filter(r=>r.category==='Подписки').map(r=>[r.type,r.date,r.plan]).sort();
  });
  assert.deepEqual(await series(),['2030-01-31','2030-02-28','2030-03-31'].map(d=>['extra',d,45000]));
  await go('home');await $('#calendar').click();
  assert.equal(await $('.day .subscription').count(),1);
  await size(375);await fits('calendar');await $('.day .subscription').scrollIntoViewIfNeeded();await shot('yellow');
  await p.evaluate(async()=>{
    const {state,today}=await import('./core.js');
    state.records.push({type:'income',owner:'me',date:today(),plan:100000,fact:null,name:'Зарплата'});
    document.documentElement.dataset.theme='dark';
  });
  await go('notify');await fits('notifications');await shot('notifications');await close();
  await $('#detail [data-action=edit]').first().click();await $('[name=stopSeries]').check({timeout:1000});await submit();
  assert.equal((await series()).length,1);
  const choice=await p.evaluate(async()=>{
    const {state,today}=await import('./core.js');
    const {makeSchedule,monthlyDate}=await import('./schedule.js');
    const {advice}=await import('./early.js');
    const f={health:{issues:[]},end:monthlyDate(today(),12),free:500000,min:750000,reserve:250000};
    const debts=[12,30].map(rate=>({amount:1000000,g:{name:'Кредит '+rate,owner:'me',meta:{rate},rows:makeSchedule({rate,principal:1000000,term:10,first:monthlyDate(today(),1)})}}));
    const a=advice(f,debts);
    state.cards=[{name:'Card',accountId:'cc',owner:'me',rate:12,minimum:{repeat:true,amount:500000}}];
    f.cards=new Map([['cc',{total:1000000,grace:0}]]);
    const card=[{amount:1000000,g:{name:'Card',owner:'me',rows:[{date:today(),plan:500000}]}}];
    const savings=advice(f,card)[0].saved;
    f.cards.get('cc').grace=500000;
    const skip=advice(f,card).length;
    state.goals=[{owner:'me',target:100000,saved:0,date:monthlyDate(today(),13)}];
    const guarded=advice(f,debts).length;
    state.goals=[];
    return [savings,skip,guarded,a.map(x=>x.g.name),a[0].min,a[0].saved>a[1].saved,advice({...f,late:1},debts).length,advice({...f,free:0},debts).length];
  });
  assert.deepEqual(choice,[5050,0,0,['Кредит 30','Кредит 12'],250000,true,0,0]);
  assert.deepEqual(errors,[]);console.log('OK subscriptions, calendar, cancellation, interest ranking and reserve');
});
