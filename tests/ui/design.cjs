require('./harness.cjs')(async({assert,$,ready,go,size,fits,shot,errors})=>{
  await ready();
  await size(1280);
  await shot('start');
  await $('#settingsTab').click();
  await $('[data-pref=view]').click();
  await $('details:has([name=slot]) summary').click();
  await go('demo');
  await ready();
  for(const width of [1536,1280,1051,820,375,320]){
    await size(width);
    await fits('overview '+width);
    await shot('overview'+width);
  }
  await go('home');
  await go('pickMonth');
  await fits('month');
  await shot('month');
  assert.ok((await $('#modal').boundingBox()).width<=390);
  await $('#jumpYear').fill('2031');
  await $('[data-id="2031-02-01"][data-action=jump]').click();
  await size(1280);
  await $('#themeTab').click();
  await ready();
  for(const name of ['home','stats','debts','plans','savings']){
    await go(name);
    await fits(name);
    await shot(name);
    await size(320);
    await fits(name+' narrow');
    await size(1280);
    if(name==='stats'){
      await $('#periodFilter').click();
      await $('#monthChooser [data-id=""]').click();
      assert.match(await $('#periodFilter').innerText(),/Все месяцы/);
    }
  }
  await go('now');
  await shot('dark');
  assert.deepEqual(errors,[]);
  console.log('OK dashboard widths, themes, sections, calendar and analytics period picker');
});
