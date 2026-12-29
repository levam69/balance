require('./harness.cjs')(async({assert,p,$,ready,go,field,select,submit,snap,size,fits,shot,errors})=>{
  await ready();await size(1280);
  await go('balance');await field('loose','150000');await submit();
  const before=await snap();
  const read=()=>p.evaluate(async()=>{
    const {state}=await import('./core.js');
    const {portfolio}=await import('./portfolio.js');
    const {capital}=await import('./today.js');
    const {run}=await import('./finance.js');
    return [portfolio(state).total,capital(run()).net,state.reports.at(-1)?.net];
  });
  await go('property');await go('newHolding');
  await field('quantity','1 000,50');await field('rate','90,50');await submit();
  assert.deepEqual(await read(),[9054525,24054525,24054525]);
  await go('newHolding');await select('assetKind','crypto');await field('assetName','BTC');
  await field('quantity','0,00000001');await field('price','100000');assert.match(await $('[name=price]').inputValue(),/100\s000/);await field('cost','1');await submit();
  await p.reload();await ready();await go('property');
  assert.deepEqual(await read(),[9054534,24054534,24054534]);
  await go('editRate');await field('rate',100);await submit();
  assert.deepEqual(await read(),[10005010,25005010,25005010]);
  assert.equal((await snap()).actual,before.actual);assert.equal((await snap()).limit,before.limit);
  await go('capital');await field('assets',5000);await submit();
  await go('convertHolding');await field('assetName','Велосипед');await field('price',4000);await submit();
  assert.deepEqual(await read(),[10505010,25505010,25505010]);
  await shot('portfolio');
  await go('privacy');assert.doesNotMatch(await $('#property').innerText(),/100\s*050|00000001/);await go('privacy');
  await $('#householdTab').click();await ready();await go('property');await go('newHolding');
  await select('assetKind','metal');await select('currency','RUB');await select('assetOwner','partner');
  await field('assetName','Золото');await field('quantity','2');await field('price','10000');await submit();
  assert.equal((await read())[0],12505010);
  await $('#personalTab').click();await ready();await go('property');
  assert.equal((await read())[0],10505010);
  assert.doesNotMatch(await $('#property').innerText(),/Золото/);
  for(const w of [960,820,701,480,375,320]){
    await size(w);await fits('portfolio '+w);
    if(w===375)await shot('mobile');
  }
  await go('editHolding');await fits('editor');await field('quantity','2');await submit();
  assert.equal((await read())[0],520010);
  await go('editHolding');await $('[name=remove]').check();await submit();
  assert.equal((await read())[0],120010);
  assert.deepEqual(errors,[]);console.log('OK assets, quotes, fractional amounts, reports, legacy split, scopes and reload');
});
