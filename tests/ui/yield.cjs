require('./harness.cjs')(async({assert,p,errors,$,field,select,go,close,shot,size,fits,ready,submit,snap})=>{
  await ready();await p.emulateMedia({reducedMotion:'reduce'});
  const day=async date=>{
    await p.clock.setFixedTime(new Date(date+'T12:00:00'));
    await p.reload();await ready();
  };
  await day('2030-01-31');
  await go('balance');await go('addAccount');await field('source','Банк Тест');
  await field('mask','4444');await field('alias','Карта');await $('form button[type=submit]').click();
  await field('acct0','20000');await field('loose','40000');await submit();
  const acct=(await snap()).accounts[0].id;
  const summary=()=>p.evaluate(async()=>{
    const {state,today}=await import('./core.js');
    const {run}=await import('./finance.js');
    const {incomeRows}=await import('./income.js');
    const {capital}=await import('./today.js');
    const f=run();
    return [f.actual,f.locked,capital(f).net,incomeRows(state).reduce((a,r)=>a+r.value,0),state.deposits.length];
  });
  await go('savings');
  for(const mode of ['compound','monthly','end']){
    await go('saving');await field('principal',10000);await field('rate',12);
    await select('mode',mode);if(mode==='monthly')await select('payoutAccount',acct);
    if(mode==='end')await select('fundAccount',acct);
    await $('[data-months="3"]').click();await size(320);await fits('open '+mode);
    await submit();await fits('page '+mode);
  }
  assert.deepEqual(await summary(),[3000000,3000000,6000000,0,3]);
  await day('2030-02-27');
  assert.deepEqual(await summary(),[3000000,3000000,6000000,0,3]);
  await day('2030-02-28');await size(1280);await go('savings');await shot('interest');
  assert.deepEqual(await summary(),[3000000,3009205,6009205,0,3]);
  await go('depositInterest');await field('amount','92');await submit();
  assert.deepEqual(await summary(),[3009200,3009205,6018405,9200,3]);
  assert.equal((await snap()).amounts[0],1009200);
  await day('2030-03-31');
  await go('import');await field('source','Банк Тест');
  await $('#statement').setInputFiles({name:'interest.csv',mimeType:'text/csv',
    buffer:Buffer.from('Date;Amount;Merchant;Category;Account\n31.03.2030;101;Interest;Bank;4444')});
  await $('#mapTest').click();await $('#matches .summary').waitFor();
  await $('#applyImport').click();await ready();
  const before=await summary();assert.equal(before[0],3019300);
  await go('savings');await go('depositInterest');await size(320);await fits('payment');
  await select('match','row0');await submit();assert.deepEqual(await summary(),before);
  await p.reload();await ready();await go('savings');assert.equal(await $('[data-action=depositInterest]').count(),0);
  await $('.vault').nth(1).locator('[data-action=redeem]').click();await field('paid',10000);await submit();
  assert.equal((await summary())[3],19300);assert.equal((await snap()).amounts[0],2019300);
  await p.reload();await ready();assert.equal((await summary())[0],4019300);
  assert.deepEqual(errors,[]);
  console.log('OK interest: monthly payout, statement reconciliation, capital, return and next month');
});
