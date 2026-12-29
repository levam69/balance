require('./harness.cjs')(async ({assert,fs,path,dir,p,errors,$,field,select,go,close,shot,size,fits,ready,submit,snap})=>{
  const store=async()=>{await $('form button[type=submit].primary').click();await p.waitForFunction(()=>!document.body.inert && !document.querySelector('#form button[type=submit]')); await close();await ready()};
  try {
    await ready();
    await size(1280);
    assert.equal((await snap()).size,0);
    await go('accounts'); await go('addAccount'); await field('source','Банк Тест'); await field('mask','5555'); await field('alias','Основной'); await $('form button[type=submit]').click();await field('acct0','18000');await submit();
    const cash=(await snap()).accounts[0].id;
    assert.equal((await snap()).actual,1800000);
    await go('debts');await go('newCard');await field('source','Банк Тест');await field('mask','6666');await field('alias','Кредитка');await field('cardLimit','120000');await field('cardDebt','123000');await field('apr','18');await field('minimum','9000');await field('charged','3000');
    const due=await p.evaluate(async()=>{let {offset,today}=await import('./core.js');return offset(today(),5)})
    await field('due',due);await $('#graceFields summary').click();await field('graceAmount','30000');await field('graceDate',due);await store();
    await go('now');
    await go('family');await field('me','Пользователь');await field('net','91000');await select('count','two');await field('day','5');await field('second','20');await field('first','45500');await select('salaryAccount',cash);await submit();
    const result=()=>p.evaluate(async()=>{
      const {state,today}=await import('./core.js'),{cardBreakdown}=await import('./cards.js'),{run}=await import('./finance.js');
      const {capital}=await import('./today.js');
      const c=state.cards[0],parts=cardBreakdown(c),f=run();
      return [f.actual,parts.total,parts.available,parts.interest,f.grace.length,f.pending[0]?.remaining,capital(f).total,state.cards.length,f.pending[0]?.date,parts.grace]
    })
    let start=await result();console.log(start)
    assert.deepEqual(start,[1800000,12300000,0,300000,0,900000,12300000,1,due,3000000]);
    assert.ok((await snap()).limit>0);
    await shot('before');
    await $('.cardBill button').click();
    assert.equal(await $('form [name=payment]').inputValue(),'9\u00a0000');
    assert.equal(await $('form [name=fee]').inputValue(),'3\u00a0000');
    await shot('payment');await submit();
    const after=await result();console.log(after);
    assert.deepEqual(after.slice(0,8),[900000,11400000,600000,0,0,900000,11400000,1]);
    assert.ok(after[8]>due);assert.equal(after[9],2100000);
    await p.reload();await ready();assert.deepEqual(await result(),after);
    await go('add');await field('title','Продукты');await field('category','Продукты');await field('fact','820');await select('walletAccount',(await snap()).accounts[1].id);await submit();
    await go('deposit');await field('title','Аванс');await field('fact','36000');await select('walletAccount',cash);await submit();
    await go('add');await field('title','Кофейня');await $('#quickCats button').nth(2).click();await field('fact','320');await select('walletAccount',cash);await submit();
    assert.deepEqual((await result()).slice(0,3),[4468000,11482000,518000]);await shot('after');
    await $('button[data-action=feed][data-id=expense]').click();assert.equal(await $('#flowRows .bankRow').count(),2);await $('#searchActivity').fill('Кофе');assert.equal(await $('#flowRows .bankRow').count(),1);await close();
    await go('theme');await ready();await shot('light');
    for(const w of [375,820,1280]){
      await size(w);await fits('bank');await shot('bank'+w);
      await go('debts');await fits('loans');assert.equal(await $('.bankLoan').count(),1);await go('now');
    }
    console.log("OK minimum, principal, fee, renewal, no duplicate debts, home activity and search");
    assert.deepEqual(errors,[]);
    console.log('OK mobile/desktop widths, no uncaught errors');
  }catch(err){
    await shot('failure');
    console.error((await $('body').innerText()).slice(0,600));
    console.error((await $('dialog').innerText()).slice(0,700));
    throw err;
  }
});
