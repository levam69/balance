require('./harness.cjs')(async({assert,p,errors,$,field,go,close,shot,size,fits,ready,submit,snap})=>{
  const upload=async (dates,price='350.00')=>{
    await go('import');await field('source','Банк Тест');
    await $('#statement').setInputFiles({name:'music.csv',mimeType:'text/csv',
      buffer:Buffer.from('Date;Amount;Merchant;Category;Account\n'+dates.map(date=>date+';-'+price+';Music;Media;4444').join('\n'))});
    await $('#mapTest').click();await $('#matches .summary').waitFor();
  };
  const day=async date=>{
    await p.clock.setFixedTime(new Date(date+'T12:00:00'));
    await p.reload();await ready();
  };
  await p.emulateMedia({reducedMotion:'reduce'});await ready();await day('2030-03-10');
  await go('balance');await go('addAccount');await field('source','Банк Тест');
  await field('mask','4444');await field('alias','Карта');await $('form button[type=submit]').click();
  await field('acct0','20000');await submit();
  await upload(['10.12.2029','10.01.2030','10.02.2030']);
  await $('#applyImport').click();await ready();
  await $('#subscriptionHint').click();
  await size(375);await fits('signals');await go('addSeries');await fits('proposal');
  assert.equal(await $('[name=next]').inputValue(),'2030-03-10');
  await field('count',3);await shot('proposal');await submit();
  assert.equal(await $('[data-action=addSeries]').count(),0);
  await day('2030-03-11');
  await upload(['11.03.2030']);
  assert.match(await $('[name=merge0]').inputValue(),/^row/);
  await $('#applyImport').click();await ready();await p.reload();await ready();
  assert.equal((await snap()).actual,1965000);
  const items=await p.evaluate(async()=>(await import('./core.js')).state.records.filter(r=>r.seriesId));
  assert.equal(items.length,3);assert.equal(items.filter(r=>r.fact===null).length,2);
  assert.ok(items.some(r=>r.date==='2030-03-11'&&r.bank&&r.fact===35000&&r.type==='extra'));
  await upload(['11.03.2030']);assert.equal(await $('#applyImport').count(),0);await close();
  assert.equal((await snap()).actual,1965000);
  await day('2030-04-10');
  await upload(['10.04.2030'],'390.00');
  const match=$('[name=merge0]');
  assert.equal(await match.inputValue(),'');
  await match.selectOption(await match.locator('option[value^=row]').first().getAttribute('value'));
  await $('#applyImport').click();await ready();
  assert.equal((await snap()).actual,1926000);
  await go('home');await go('calendar');
  const active=$('#body [aria-current=date]');
  assert.match(await active.getAttribute('aria-label'),/подписки 390 ₽/);
  assert.equal(await active.locator('.subscription').count(),1);
  await $('#privacy').click();
  assert.doesNotMatch(await active.getAttribute('title'),/390|₽/);
  await $('#privacy').click();
  assert.deepEqual(errors,[]);
  console.log('OK CSV history, proposal, plan replacement, shifted date, persisted series and repeat import');
});
