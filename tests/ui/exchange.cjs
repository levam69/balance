require('./harness.cjs')(async({assert,p,$,ready,go,field,select,submit,snap,size,fits,shot,close,errors})=>{
  await ready();await size(1280);
  for(const [i,code] of ['RUB','USD'].entries()){
    await go('accounts');await go('addAccount');await field('source','Банк');await field('mask','1111');
    await field('alias',code);await select('currency',code);
    if(i)await field('accountRate','90');
    await $('form button[type=submit]').click();await field('acct'+i,i?'0':'20000');await submit();
  }
  const {today,accounts}=await snap();
  const read=()=>p.evaluate(async()=>{
    const {state,today}=await import('./core.js'),{run}=await import('./finance.js');
    const {currencyBalances}=await import('./fx.js'),{balances}=await import('./wallet.js');
    const f=run(),day=f.days[today()];
    return [f.actual,...balances(state,today()).values(),...[...currencyBalances(state,today()).values()].map(x=>x.amount),
      day.spent,day.confirmed,state.transfers.length,state.records.filter(x=>x.fact).length];
  });
  await go('accounts');await go('exchange');await field('sold','9000');await field('bought','100');await field('fee','50');
  await shot('exchange');await size(320);await fits('exchange');await submit();await size(1280);
  const initial=[1995000,1095000,900000,0,10000,5000,0,1,1];
  assert.deepEqual(await read(),initial);
  await p.reload();await ready();assert.deepEqual(await read(),initial);
  await go('add');await select('walletAccount',accounts[1].id);await field('fact','10');await field('title','Coffee');await submit();
  const after=[1905000,1095000,810000,0,9000,95000,0,1,2];
  assert.deepEqual(await read(),after);
  const upload=async rows=>{
    await go('import');await field('source','Банк');
    await $('#statement').setInputFiles({name:'demo.csv',mimeType:'text/csv',buffer:Buffer.from('Date;Amount;Merchant;Account;Currency;Rate\n'+rows.map(x=>today+' 23:59;'+x).join('\n'))});
    await $('#mapTest').click();await $('#matches .summary').waitFor();
  };
  const rows=['-9000;Обмен валют;1111;RUB;','100;Обмен валют;1111;USD;90','-50;Комиссия;1111;RUB;','-10;Coffee;1111;USD;90'];
  await upload(rows);await shot('import');await $('#applyImport').click();await ready();
  assert.deepEqual(await read(),after);
  await go('accounts');await go('editRate');await field('rate','100');await submit();await p.reload();await ready();
  assert.deepEqual(await read(),[1995000,1095000,900000,0,9000,95000,0,1,2]);
  await upload(rows.slice().reverse());assert.match(await $('#matches .summary').innerText(),/Новые операции: 0/);await close();
  const pair=['-5000;Конвертация;1111;RUB;','50;Конвертация;1111;USD;100','-2;Food;1111;USD;95'];
  await upload(pair);await $('#applyImport').click();await ready();
  assert.deepEqual(await read(),[1975000,595000,1380000,0,13800,114000,0,2,3]);
  await upload(pair);assert.match(await $('#matches .summary').innerText(),/Новые операции: 0/);await close();
  await go('stats');
  const metrics=()=>p.locator('#analytics .cards strong').allTextContents();
  assert.deepEqual((await metrics()).slice(0,2).map(x=>x.replace(/\s/g,'')),['1140₽','0₽']);
  const income=['20;Salary;2222;EUR;105'];
  await upload(income);await $('#applyImport').click();await ready();await p.reload();await ready();
  await upload(income);assert.match(await $('#matches .summary').innerText(),/Новые операции: 0/);await close();
  await go('stats');assert.deepEqual((await metrics()).slice(0,2).map(x=>x.replace(/\s/g,'')),['1140₽','2100₽']);
  assert.equal((await snap()).actual,2185000);
  await go('accounts');await go('exchange');
  await select('from',accounts[1].id);await select('to',(await snap()).accounts[2].id);
  await field('sold','20');await field('bought','18');await field('fee','1');await submit();
  await p.reload();await ready();
  assert.deepEqual(await read(),[2164000,595000,1170000,399000,0,11700,3800,124000,210000,3,5]);
  await go('stats');
  assert.deepEqual((await metrics()).slice(0,2).map(x=>x.replace(/\s/g,'')),['1240₽','2100₽']);
  await go('accounts');await go('balance');await field('acct1','120');await submit();
  assert.equal((await snap()).actual,2194000);
  await go('accounts');await go('editRate');await field('rate','95');await submit();
  assert.equal((await snap()).actual,2134000);
  await go('stats');assert.deepEqual((await metrics()).slice(0,2).map(x=>x.replace(/\s/g,'')),['1240₽','2100₽']);
  assert.deepEqual(errors,[]);console.log('OK native accounts, conversions and fees, manual matching, repeat import after revaluation');
});
