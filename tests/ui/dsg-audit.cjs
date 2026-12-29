require('./harness.cjs')(async({assert,p,$,ready,go,size,fits,shot,errors,close})=>{
  await ready();await p.emulateMedia({reducedMotion:'reduce'});await size(1320,900);
  await go('backup');await fits('backup');await size(320,800);await fits('backup narrow');await close();await size(1320,900);
  await go('settings');await $('[data-pref=view]').click();
  await $('details:has([name=slot]) summary').click();await go('demo');await ready();
  const issues=[];
  let views=0;
  const inspect=async name=>{
    await p.mouse.move(1,1);
    const bad=await p.evaluate(()=>{
      const base=document.querySelector('dialog[open]')||document.body;
      const nodes=Array.from(base.querySelectorAll('button,span,div,label,small,b,section,strong,nav,h2'));
      // The plot thumb intentionally crosses its track at the ends. Long
      // amounts in calendar cells use ellipsis and open a full daily view.
      return nodes.filter(el=>!el.closest('.plot,.day')&&el.checkVisibility({visibilityProperty:true})&&el.clientWidth>0&&el.scrollWidth>el.clientWidth+3).map(el=>[el.id||el.className||el.tagName,el.clientWidth,el.scrollWidth,el.innerText.slice(0,20)]);
    });
    if(bad.length){console.log(name,JSON.stringify(bad.slice(0,5)));issues.push(name)}
    try{await fits(name)}catch(e){console.log(e.message);issues.push(name)}
    if(bad.length||process.env.BALANCE_CAPTURE_UI)await shot(name);
    views++;
  };
  for(const mode of ['light','dark']){
    if(await p.evaluate(()=>document.documentElement.dataset.theme)!==mode)await go('theme');
    await ready();
    for(const width of [1280,320]){
      await size(width,848);
      for(const [section,actions] of Object.entries({
        now:['notify','settings','family','balance','accounts','feed','incomePlan','add','deposit','budget','cycle','checkPurchase','capital','compare','import'],
        home:['pickMonth'],stats:['exportIncome'],debts:['contract','newCard','debtAmount','assistant'],plans:['editBudget'],goals:['editGoal'],signals:[],property:['newHolding'],savings:['saving']
      })){
        if(section==='goals'||section==='signals')await $('[data-action=planTab][data-id='+section+']').click();
        else await go(section);
        if(section==='plans')await $('[data-action=planTab][data-id=budget]').click();
        await inspect(mode+width+section);
        for(const action of actions){
          if(!['add','deposit'].includes(action)&&!await $('[data-action='+action+']:visible,#rail [data-action='+action+']').count())continue;
          await go(action);
          if(!await $('dialog[open]').count())continue;
          await inspect(mode+width+action);
          if(action==='settings')for(const tab of await $('[data-pref]').all()){
            const key=await tab.getAttribute('data-pref');
            await tab.click();await inspect(mode+width+action+key);
          }
          await close();
        }
      }
    }
  }
  await p.evaluate(async()=>{
    const {state}=await import('./core.js');
    state.opening=12874200990;
    state.records[0].name='МАГАЗИН'.repeat(13);
    state.records[0].category='СПОРТИВНЫЕТОВАРЫ'.repeat(5);
    state.records[0].fact=158736975;
    Object.assign(state.records.find(r=>r.type==='loan'),{name:'АВТОБАНК'.repeat(11),plan:13249560});
  });
  for(const width of [320,660,1051]){
    await size(width,848);
    for(const action of ['now','feed','home','stats','debts']){
      await go(action);await inspect('long'+width+action);
      if(action==='feed')await close();
    }
  }
  assert.deepEqual(issues,[]);
  assert.deepEqual(errors,[]);
  console.log('OK layout in '+views+' views, dialogs, narrow widths and long labels');
})
