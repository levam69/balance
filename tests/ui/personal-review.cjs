require('./harness.cjs')(async ({assert,fs,path,dir,p,errors,$,field,select,go,close,shot,size,fits,ready,submit,snap})=>{
  try{
    await ready();await size(1280)
    await go('family');await $('input[name=familyOn]').check();await field('partner','Вера');await submit();
    const acs=[];
    for(const [role,n,alias,initial] of [['me','1111','Личный',10000],['partner','2222','Карта Веры',50000],['shared','3333','Общее',30000]]){
      await go('accounts');await go('addAccount');await select('owner',role);await field('alias',alias);await field('source','Банк Тест');await field('mask',n);
      await $('form button[type=submit]').click();await field('acct'+acs.length,initial);await submit();
      acs.push((await snap()).accounts.at(-1).id)
    }
    for(const [a,amount,name] of [[0,1000,'Моя'],[1,2000,'Чужая'],[2,3000,'Общая']]){
      await go('deposit');await field('title',name+' премия');await select('walletAccount',acs[a]);await field('fact',amount);await submit();
      await go('add');await field('title',name+' покупка');await select('walletAccount',acs[a]);await field('fact',amount/10);await submit();
    }
    const report=async n=>{
      const s=await snap(),solo=n==='personal';
      assert.deepEqual([s.actual,s.income,s.expense],solo?[1090000,100000,10000]:[9540000,600000,60000]);
      assert.equal(s.amounts.reduce((x,y)=>x+y,0),s.actual);
      assert.equal(await $(solo?'#personalTab':'#householdTab').getAttribute('aria-pressed'),'true');
      if(solo)assert.doesNotMatch(await $('#todayView').innerText(),/Веры|Чужая|Общая/);
      console.log(n,s.actual,s.income,s.expense,s.limit);await shot(n);
      await go('stats');console.log('stats', await $('#analytics .cards').innerText());
      await go('exportIncome');assert.match((await $('#reportStatus').innerText()).replace(/\s/g,''),solo?/1000/:/6000/);await close();await go('now');
      await go('add');assert.equal(await $('form [name=walletAccount] option').count(),solo?2:4);await close();
      await go('balance');console.log('balance',await $('#walletTotal').innerText());await close()
    }
    await report('family');const joint=await snap();
    await go('family');await $('input[name=familyOn]').uncheck();await submit();
    await p.reload();await ready();await report('personal');
    await $('#forecastCheck').click();
    assert.match(await $('dialog').innerText(),/Проверка прогноза/);
    assert.match(await $('dialog').innerText(),/Суммы совпадают/);
    await close();
    const mine=await snap();assert.ok(mine.limit<joint.limit);
    for(const w of [375,768,1024,1280]){await size(w);await fits('home '+w);if(w===375)await shot('personal-mobile')}
    const choose=async id=>{await $(id).click();await p.waitForSelector(id+'[aria-pressed=true]');await ready()};
    await choose('#householdTab');await p.reload();await ready();
    assert.deepEqual(await snap(),joint);
    await go('stats');await $('[name=ownerFilter]').selectOption('partner');await choose('#personalTab');
    assert.equal(await $('[name=ownerFilter]').count(),0);
    await go('now');assert.deepEqual(await snap(),mine);
    await choose('#householdTab');await go('balance');
    await field('loose_partner',8000);await field('loose_shared',2000);await submit();
    assert.equal((await snap()).actual,10540000);
    await choose('#personalTab');await p.reload();await ready();assert.deepEqual(await snap(),mine);
    await choose('#householdTab');assert.equal((await snap()).actual,10540000);
    assert.deepEqual(errors,[]);console.log('OK personal and household cash, reporting, filters, daily allowance, loose money, resize and persistence');
  } catch(e){await shot('failure');console.log(await $('body').innerText());throw e}
});
