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
    const revise=async amount=>{
      await $('.recentLine [data-action=edit]').first().click();await field('fact',amount);
      const forecast=(await $('#impactPreview .row').filter({hasText:'Лимит в день'}).locator('b').innerText()).split('→').at(-1).replace(/\s/g,'');
      await submit();await p.reload();await ready();
      const actual=await p.evaluate(async()=>{
        const {money}=await import('./core.js'),{run}=await import('./finance.js');
        return money(run().limit).replace(/\s/g,'');
      });
      assert.equal(forecast,actual);
    };
    await revise(4500);
    const partial=await result();assert.equal(partial[5],450000);assert.equal(partial[8],due);
    await revise(9000);assert.deepEqual(await result(),after);
    const metrics=()=>p.evaluate(async()=>{
      const {state,today}=await import('./core.js');
      const {run}=await import('./finance.js');
      const f=run(),day=f.days[today()];
      return {day:day.expense,spent:day.spent,actual:f.actual,limit:f.limit,remaining:f.remaining,low:day.low,
        owner:state.familyEnabled,plans:state.records.filter(r=>r.type==='income'&&r.owner==='partner'&&!r.fact).length}
    })
    const before=await metrics();
    assert.equal(before.owner,false);
    await go('add');assert.equal(await $('form [name=owner]:visible').count(),0);
    await field('title','Покупка');await field('category','Еда');await field('fact','6000');await select('walletAccount',(await snap()).accounts[1].id);
    assert.match(await $('#impactPreview').innerText(),/Ближайший минимум/);await submit();
    const spent=await metrics();
    console.log("Before and after spending",before,spent);
    assert.deepEqual((await result()).slice(0,8),[900000,12000000,0,0,0,900000,12000000,1])
    assert.equal(spent.day,600000);assert.equal(spent.spent,600000);
    assert.equal(spent.remaining,Math.max(0,spent.limit-600000));
    assert.equal(spent.low,900000-Math.max(0,spent.limit-600000));
    await go('stats');
    assert.equal(await $('#analytics [name=ownerFilter]').count(),0);
    assert.match((await $('#analytics .cards').innerText()).replace(/\s/g,''),/Расходы6000₽/);
    await go('family');await $('input[name=familyOn]').check();
    await field('partner','Второй');await field('sharedName','Вместе');
    await select('purchaseOwner','shared');await select('splitMode','custom');await field('splitShare','35');
    await $('#familyOptions summary').click();await field('partnerNet','64000');await field('partnerDay','12');
    await field('partnerFirst','31000');await field('partnerSecond','27');await submit();
    await p.reload();await ready();await go('now');
    assert.ok((await metrics()).plans>=23);
    await go('add');assert.equal(await $('form [name=walletAccount]').inputValue(),cash);assert.equal(await $('form [name=owner]').inputValue(),'shared');await field('fact','1000');await $('#quickCats button').first().click();await submit();
    await go('split');assert.match(await $('#splitResult').innerText(),/350/);
    await $('form details summary').click();await field('part0','25');assert.match(await $('#splitResult').innerText(),/250/);await submit();
    await go('deposit');await field('title','Премия');await field('fact','5000.25');await select('owner','partner');await submit();
    await go('stats');await $('#analytics [name=ownerFilter]').selectOption('partner');
    await go('exportIncome');assert.match((await $('#reportStatus').innerText()).replace(/\s/g,''),/5000,25/);
    await $('#saveIncome').click();await p.waitForFunction(()=>document.querySelector('#reportStatus').textContent.includes('Сохранено'));
    const csv=fs.readFileSync(path.join(dir,'test.csv'),'utf8');
    assert.equal(csv.charCodeAt(0),0xfeff);assert.equal(csv.trim().split('\n').length,2);
    assert.ok(csv.includes('Второй')&&csv.includes('5000,25')&&!csv.includes('Покупка'));await close();
    await go('family');await $('input[name=familyOn]').uncheck();await submit();
    await p.reload();await ready();await go('now');
    assert.equal(await $('[data-action=split]:visible').count(),0);
    assert.equal((await metrics()).plans,0);assert.equal((await metrics()).actual,800000);
    await go('family');await $('input[name=familyOn]').check();await submit();assert.ok((await metrics()).plans>=23);
    assert.equal((await metrics()).actual,1300025);
    await go('split');assert.match(await $('#splitResult').innerText(),/250/);await close();
    for(const w of [375,1280]){
      await size(w);await fits('bank');await go('family');await fits('profile');await close();
      await go('stats');await fits('analytics');await go('exportIncome');await fits('income');await close();await go('now');
    }
    await go('deposit');await field('title','Подработка');await field('fact','850');await submit();
    await $('#feedTab').click();await $('#flowType').selectOption('income');
    await $('#flowMore summary').click();await $('#flowMax').fill('900');
    await $('#searchActivity').fill('Подработка');
    assert.equal(await $('#flowRows .bankRow').count(),1);
    await $('#incomeCSV').click();
    assert.match(await $('#reportStatus').innerText(),/Поступлений · 1\s*\/\s*850 ₽/);
    await $('#saveIncome').click();await p.waitForFunction(()=>document.querySelector('#reportStatus').textContent.includes('Сохранено'));
    const subset=fs.readFileSync(path.join(dir,'test.csv'),'utf8');
    assert.equal(subset.trim().split('\n').length,2);
    assert.ok(subset.includes('Подработка')&&!subset.includes('Премия'));await close();
    console.log('OK card reuse, single expense, family switch and split, two salaries and filtered CSV export');
    assert.deepEqual(errors,[]);
    console.log('OK mobile/desktop widths, no uncaught errors');
  }catch(err){
    await shot('failure');
    console.error((await $('body').innerText()).slice(0,600));
    console.error((await $('dialog').innerText()).slice(0,700));
    throw err;
  }
});
