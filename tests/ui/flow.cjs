require('./harness.cjs')(async ({assert,fs,path,dir,p,errors,$,field,select,go,close,shot,size,fits,ready,submit,snap})=>{
  const store=async()=>{await $('form button[type=submit].primary').click();await p.waitForFunction(()=>!document.body.inert && !document.querySelector('#form button[type=submit]')); await close();await ready()};
  const card=()=>p.evaluate(async()=>{
    const {state}=await import('./core.js');
    const {cardDebt}=await import('./cards.js');
    const {groups}=await import('./loans.js');
    const {debt}=await import('./creditTools.js');
    const c=state.cards[0];
    const {capital}=await import('./today.js');
    const {run}=await import('./finance.js');
    const net=capital(run());
    return {due:cardDebt(c),available:c.limit-cardDebt(c),debts:groups().map(g=>debt(g).amount),total:net.total,net:net.value};
  });
  const calendar=async()=>{
    await go('home'); await go('pickMonth'); await $('#jumpYear').fill('2031'); await $('[data-id="2031-02-01"][data-action=jump]').click();
    await ready();
    assert.match(await $('#pickMonth').innerText(),/2031/);
    const rows=await p.evaluate(async()=>{
      const {state}=await import('./core.js');
      return state.records.filter(r=>r.type==='income' && r.date.startsWith('2031-02')).map(r=>[r.date,r.plan]); });
    assert.deepEqual(rows,[['2031-02-05',3630000],['2031-02-28',5470000]]);
    await shot('future'); await go('now');
  };
  try {
    await ready();
    await size(1280);
    assert.equal((await snap()).size,0);
    await go('accounts'); await go('addAccount'); await field('source','Банк Тест'); await field('mask','5555'); await field('alias','Основной'); await $('form button[type=submit]').click();await field('acct0','20000');await submit();
    const cash=(await snap()).accounts[0].id;
    assert.equal((await snap()).actual,2000000);
    await go('family'); await field('me','Пользователь');await field('net','91000');await select('count','two');await field('day','5');await field('second','31');await field('first','36300');await select('salaryAccount',cash);await shot('salary');await submit();
    await calendar();
    console.log('OK dashboard, profile with 2 salaries and February 2031');
    await go('accounts');await go('addAccount');await field('source','Банк Тест');await field('mask','6666');await field('alias','Кредитка');await select('accountType','credit');await field('cardLimit','90000');await field('cardDebt','6000');await field('apr','25');await shot('creation');await store();
    assert.equal((await snap()).actual,2000000);
    const credit=(await snap()).accounts.find(a=>a.mask==='6666').id;
    console.log('Card at creation:',await card());
    assert.equal((await card()).total,600000);
    assert.equal((await card()).net.replace(/\s/g,''),'14000₽');
    await go('add');await select('walletAccount',credit);await field('title','Тест');await field('fact','1250');await submit();
    assert.equal((await snap()).actual,2000000);
    assert.equal((await card()).due,725000);assert.equal((await card()).available,8275000);
    console.log('Card after purchase:',await card());
    assert.equal((await card()).total,725000);
    assert.equal((await card()).net.replace(/\s/g,''),'12750₽');
    await go('debts');await go('cardSettings');
    if(!await $('[name=minimum]').isVisible())await $('#cardDue summary').click();
    await field('minimum','1000');await store();await go('assistant');await field('extra','500');await $('#repayResult .repayRow').first().waitFor();
    assert.equal(await $('#repayResult .repayRow').count(),1);
    console.log('Repayment plan:',await $('#repayResult').innerText());
    assert.match((await $('#repayResult .repayRow').innerText()).replace(/\s/g,''),/1500₽/);
    await shot('plan');await select('goal','target');assert.equal(await $('#repayResult .repayRow').count(),1);await shot('target');
    await close();await go('now');
    await go('accounts');await go('payCard');await select('from',cash);await field('payment','3000');await shot('pay');await submit();
    assert.equal((await snap()).actual,1700000);
    assert.equal((await card()).due,425000);assert.equal((await card()).available,8575000);
    assert.deepEqual((await card()).debts,[425000]);
    console.log('Card after repayment:',await card());
    assert.equal((await card()).total,425000);
    assert.equal((await card()).net.replace(/\s/g,''),'12750₽');
    await go('accounts');await $('form .cardLine [data-action=editAccount]').click();await field('alias','Переименованная');await store();
    await p.reload();await ready();
    const result=await snap();
    assert.equal(result.accounts.find(a=>a.id===credit).alias,'Переименованная');
    assert.equal(result.actual,1700000);assert.equal((await card()).due,425000);
    await calendar();
    console.log('OK cash/debt after purchase, payment, rename and reload');
    for(const w of [375,1280]){
      await size(w); await fits('home');
      for(const k of ['family','accounts','balance','settings','notify']){
        await go(k);await fits(k);await close();
      }
      await go('accounts');await go('payCard');await fits('payCard');await close();
      await go('accounts');await $('form .cardLine [data-action=editAccount]').click();await fits('editAccount');await close();
    }
    assert.deepEqual(errors,[]);
    console.log('OK mobile/desktop widths, no uncaught errors');
  }catch(err){
    await shot('failure');
    console.error((await $('body').innerText()).slice(0,600));
    console.error((await $('dialog').innerText()).slice(0,700));
    throw err;
  }
});
