require('./harness.cjs')(async({assert,p,$,ready,go,size,fits,shot,errors,close})=>{
  await ready();
  await p.emulateMedia({reducedMotion:'reduce'});
  await size(1366,920);
  await $('#settingsTab').click();await $('[data-pref=view]').click();
  await $('details:has([name=slot]) summary').click();await go('demo');await ready();
  await p.mouse.move(1,1);
  for(const mode of ['light','dark']){
    if(await p.evaluate(()=>document.documentElement.dataset.theme)!==mode)await $('#themeTab').click();
    await ready();
    for(const action of ['now','stats','plans','home','debts','savings']){
      await go(action);await p.mouse.move(1,1);await fits(action);
      if(action==='now'||action==='plans'||action==='stats')await shot(mode+'-'+action);
      const issues=await p.evaluate(()=>{
        const shown=el=>el.checkVisibility({visibilityProperty:true})&&el.clientWidth;
        const buttons=[...document.querySelectorAll('button')].filter(shown);
        return buttons.filter(b=>!b.innerText.trim()&&!b.getAttribute('aria-label')&&!b.title).map(b=>b.outerHTML.slice(0,90));
      });
      assert.deepEqual(issues,[],action);
    }
    await go('now');await size(375,844);await fits(mode+' phone');
    await go('notify');await fits(mode+' alerts');await shot(mode+'-alerts');await close();
    await size(1366,920);
  }
  await $('#nowTab').focus();await p.keyboard.press('Tab');
  assert.equal(await p.evaluate(()=>document.activeElement.id),'homeTab');
  assert.ok(await $('#homeTab').evaluate(b=>b.matches(':focus-visible')&&getComputedStyle(b).outlineStyle!=='none'));
  assert.deepEqual(errors,[]);
  console.log('OK menu focus, button names, light and dark views');
});
