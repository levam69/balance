require('./harness.cjs')(async({assert,p,$,ready,go,field,select,submit,size,fits,close,shot,snap,errors})=>{
  await ready();await size(1280);await $('#householdTab').click();await ready();
  await $('#personTab').click();await go('members');await field('extraName','Аня');await submit();
  for(const [i,role] of ['me','partner','member1'].entries()){
    await go('accounts');await go('addAccount');await field('source','Банк');await field('mask','111'+i);
    await field('alias','Карта '+i);await select('owner',role);await $('form [type=submit]').click();
    await field('acct'+i,5000);await submit();
  }
  const ids=(await snap()).accounts.map(a=>a.id);
  await go('add');await field('title','Продукты на всех');await field('fact',300);
  await select('walletAccount',ids[2]);await select('owner','shared');await submit();
  const before=await snap();
  await go('split');await select('allocation','group');await select('groupMode','weights');await field('weight_member1',2);
  await size(375);await fits('weights');await submit();await p.reload();await ready();
  await go('split');assert.equal(await $('[name=allocation]').inputValue(),'group');
  assert.match(await $('#splitResult').innerText(),/→ Аня\s*75/);await fits('debts');await close();
  await size(1280);
  for(const i of [0,1]){
    await go('moveMoney');await select('source',ids[i]);await select('destination',ids[2]);
    await field('value',75);await $('[name=settle]').check();await submit();
  }
  await p.reload();await ready();await go('split');
  assert.match(await $('#splitResult').innerText(),/Все рассчитались/);
  await field('period','2020-01');assert.equal(await $('[name=allocation]').inputValue(),'pair');
  await close();const after=await snap();
  for(const key of ['actual','income','expense'])assert.equal(after[key],before[key]);
  await go('home');await size(375);await fits('calendar with transfers');
  const today=$('#body [aria-current=date]');
  assert.match(await today.getAttribute('aria-label'),/переводов 2/);
  assert.equal(await $('#detail .movement').count(),2);
  await go('list');
  assert.equal(await $('#body .movement').count(),2);
  assert.match(await $('#body .movement').first().innerText(),/Ручной перевод · учтён во взаиморасчётах/);
  await size(1280);await go('calendar');await go('now');
  await p.evaluate(async()=>{
    const {state,today,offset}=await import('./core.js');
    for(const [owner,days] of [['me',1],['member1',2]])state.records.push({
      type:'income',owner,name:'Зарплата '+owner,date:offset(today(),days),plan:100000,fact:null,id:'salary-'+owner
    });
  });
  await $('#personTab').click();await select('viewer','member1');await go('openMember');await ready();await p.emulateMedia({reducedMotion:'reduce'});
  assert.match(await $('#memberView .moneyTile').innerText(),/Зарплата member1/);
  await p.evaluate(async()=>{
    const {state}=await import('./core.js');
    state.records=state.records.filter(r=>!r.id.startsWith('salary-'));
  });
  for(const width of [320,1280]){
    await size(width);await fits('member');
    const spacing=await p.evaluate(()=>Array.from(document.querySelectorAll('.memberGrid,.memberGrid>section,.memberGrid .row')).flatMap(el=>{
      const css=getComputedStyle(el);
      return ['paddingTop','paddingLeft','paddingRight','paddingBottom','rowGap','columnGap'].filter(key=>parseFloat(css[key])%8);
    }));
    assert.deepEqual(spacing,[]);
    await shot('member'+width);
  }
  assert.match(await $('#memberView').innerText(),/4\s*850 ₽/);
  await go('memberSettings');await field('reserve',500);await field('usual',150);await submit();
  await $('#addTab').click();assert.equal(await $('[name=owner]').inputValue(),'member1');
  assert.equal(await $('[name=walletAccount]').inputValue(),ids[2]);
  await field('fact',50);await field('title','Аня, тест');await submit();
  assert.match(await $('#memberView').innerText(),/4\s*800 ₽/);
  await $('#householdTab').click();await ready();assert.equal((await snap()).actual,after.actual-5000);
  await $('#personalTab').click();await ready();assert.equal((await snap()).actual,492500);
  await go('home');await go('list');
  assert.equal(await $('#body .movement').count(),1);
  assert.doesNotMatch(await $('#body .movement').innerText(),/Карта 2/);
  const personal=await snap();
  assert.deepEqual([personal.actual,personal.income,personal.expense],[492500,0,0]);
  assert.deepEqual(errors,[]);console.log('OK household of three, monthly shares, transfers and persistence');
});
