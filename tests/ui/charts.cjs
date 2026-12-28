require('./harness.cjs')(async ({assert,p,$,ready,go,size,shot,fits,errors})=>{
  await ready();
  await p.clock.setFixedTime(new Date('2032-05-10T12:00:00'));await p.reload();await ready();
  await size(1366,1000);
  await p.evaluate(async()=>{
    const {state,today}=await import('./core.js');
    state.opening=20000000;
    for(const [category,name,amount] of [
      ['Еда','Север',1200],['Супермаркеты','север ',300],['Еда','Север плюс',700],['Еда','Продукты 24',420],
      ['Рестораны','Пиццерия',810],['Кафе','Сад',620],['Рестораны','Булочная',170],
      ['Подписки','Кино',490],['Подписки','Музыка',219],['Авто','АЗС',540],
    ])state.records.push({id:crypto.randomUUID(),date:today(),owner:'me',type:'expense',category,name,fact:amount*100,plan:0});
    state.records.push({id:'scheduled',date:'2032-05-20',owner:'me',type:'extra',category:'Подписки',name:'Кино',fact:null,plan:49000});
  });
  await go('stats');
  const chart=$('[data-chart=fact]'),future=$('[data-chart=future]');
  const category=(label,root=chart)=>root.locator('button.slice').filter({hasText:label});
  const names=root=>root.locator('.place span').allInnerTexts();
  const food=category('Еда');
  await p.emulateMedia({reducedMotion:'no-preference'});
  await chart.evaluate(el=>el.scrollIntoView({block:'center'}));
  const bounds=await chart.locator('.ring').boundingBox();
  await p.mouse.move(bounds.x+bounds.width*.88,bounds.y+bounds.height/2);
  assert.equal(await food.getAttribute('aria-expanded'),'true');
  await p.waitForTimeout(330);
  await shot('shops');await fits('expanded');
  assert.equal(await chart.locator('.lift .splits path').count(),3);
  assert.notEqual(await chart.locator('.lift').evaluate(el=>getComputedStyle(el).transform),'none');
  assert.match((await chart.locator('.place').first().innerText()).replace(/\s/g,''),/Север×2.*1500₽/i);
  await category('Рестораны').hover();
  assert.deepEqual(await names(chart),['Пиццерия','Сад','Булочная']);
  await category('Подписки').click();await p.mouse.move(1,1);
  await food.hover();
  assert.deepEqual(await names(chart),['Кино','Музыка']);
  await p.keyboard.press('Escape');
  assert.equal(await chart.locator('.lift').count(),0);
  await p.keyboard.press('Shift+Tab');
  assert.equal(await category('Рестораны').getAttribute('aria-expanded'),'true');
  await category('Подписки',future).hover();
  assert.deepEqual(await names(future),['Кино','Оценка без конкретных покупок']);
  await food.hover();await chart.locator('button.place').first().click();
  assert.equal(await $('#results .line').count(),2);
  await $('#search').fill('Север');assert.equal(await $('#results .line').count(),3);
  await $('#privacy').click();await food.hover();
  assert.doesNotMatch(await chart.innerText(),/₽/);await $('#privacy').click();
  await size(375,780);await p.emulateMedia({reducedMotion:'reduce'});
  await category('Рестораны').click();
  assert.equal(await chart.locator('.place').first().evaluate(el=>getComputedStyle(el,'::after').animationName),'none');
  await chart.locator('.ring').scrollIntoViewIfNeeded();
  await fits('mobile category');await shot('mobile');
  await chart.locator('.unpin').click();assert.equal(await chart.locator('.lift').count(),0);
  await p.evaluate(async()=>{
    const {state,today}=await import('./core.js');
    state.records=Array.from({length:211},(_,i)=>({id:String(i),type:'expense',date:today(),owner:'me',
      name:i===210?'Последний':'Повтор',category:'Еда',fact:100,plan:0}));
  });
  await go('now');await go('stats');
  await $('#search').fill('');
  assert.equal(await chart.locator('.sectorHit').count(),1);
  await food.click();assert.equal(await chart.locator('.lift .splits path').count(),2);
  assert.match(await $('#found').innerText(),/211 записей · 211 ₽/);
  assert.equal(await $('#results .line').count(),100);
  await $('#results .wide').click();await $('#results .wide').click();
  assert.equal(await $('#results .line').count(),211);
  await $('#search').fill('Последний');
  assert.equal(await $('#results .line').count(),1);
  assert.deepEqual(errors,[]);
  console.log('OK animated sectors, merchants, forecast, pin, exact history, privacy and mobile');
});
