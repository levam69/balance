require('./harness.cjs')(async({assert,p,$,ready,go,size,fits,shot,errors,close,field,submit})=>{
  await ready();await p.emulateMedia({reducedMotion:'reduce'});
  await size(1280);await go('settings');await $('[data-pref=view]').click();
  await $('details:has([name=slot]) summary').click();await go('demo');await ready();
  assert.deepEqual(await p.evaluate(async()=>{
    const {nearestBills}=await import('./today.js');
    const {count,dueSum}=nearestBills({pending:[{date:'2030-01-01',remaining:700},{date:'2030-01-01',remaining:450},{date:'2030-01-02',remaining:300}]});
    return [count,dueSum];
  }),[2,1150]);
  for(const mode of ['light','dark']){
    if(await p.evaluate(()=>document.documentElement.dataset.theme)!==mode)await go('theme');
    await ready();
    for(const [w,z=1] of [[1440],[1280],[1024,1.25],[853,1.5],[768],[375],[320]]){
      await size(w,w<400?640:Math.round(900/z),z);
      await go('now');await fits(mode+w);
      const box=await $('#todayView .cashBudget b').boundingBox();
      assert(box&&box.y+box.height<640,mode+w+' daily');
      assert.equal(await $('#todayView').evaluate(el=>getComputedStyle(el).gap),'16px');
      if(w===1440||w===375){await p.mouse.move(0,0);await shot(mode+w)}
      await go('home');await fits('calendar'+w);
      if(w<=740){
        const date=await $('.dateGroup:visible').first().boundingBox();
        assert(date&&date.y+date.height<=640,'first date '+w+' '+JSON.stringify(date));
      }
      if(w===375)await shot(mode+'calendar');
      await go('add');await fits('expense'+w);
      assert(!await $('#entryDetails').evaluate(el=>el.open));
      const save=await $('#form button.primary[type=submit]').boundingBox();
      assert(save.y+save.height<=await p.evaluate(()=>innerHeight),'save '+w);
      if(w===375)await shot(mode+'entry');
      await close();
    }
    await size(1280);await $('#householdTab').click();await ready();
    await $('#personTab').click();await go('openMember');await ready();
    for(const w of [1280,768,375,320]){
      await size(w);await fits('member'+w);await go('memberInfo');await fits('limit'+w);await close();
    }
    await size(1280);await $('#personalTab').click();await ready();
  }
  await go('add');await field('title','Тест');
  await $('#form button.primary[type=submit]').click();
  assert.equal(await $('#entryError').innerText(),'Введите сумму');
  assert.equal(await $('[name=title]').inputValue(),'Тест');
  await field('fact',350);await p.keyboard.press('Enter');await ready();
  assert.match(await $('#toast').innerText(),/Сохранено|расхождение/);
  assert.deepEqual(errors,[]);
  console.log('OK dashboard, calendar, quick expense, participant, themes and scaling');
})
