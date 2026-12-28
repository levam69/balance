require('./harness.cjs')(async({assert,p,$,ready,go,field,select,submit,snap,close,errors})=>{
  const day=async d=>{await p.clock.setFixedTime(new Date(d+'T12:00:00'));await p.reload();await ready()};
  const preview=async()=>{
    const row=$('#impactPreview .row').filter({hasText:'Лимит в день'});
    assert.equal(await row.count(),1,await $('#impactPreview').innerText());
    return (await row.locator('b').innerText()).split('→').at(-1).replace(/\s/g,'');
  };
  const limit=()=>p.evaluate(async()=>{
    const {money}=await import('./core.js');
    const {run}=await import('./finance.js');
    return money(run().limit).replace(/\s/g,'');
  });
  await ready();await day('2031-02-05');
  await go('balance');await field('loose','30000');await submit();
  await go('health');await go('planExpense');assert.ok(await $('[name=plan]').isVisible());await close();
  await $('#familyTab').click();await field('net',60000);await field('day',10);await submit();
  const before=await limit();
  await go('incomePlan');await go('edit');await field('plan',100);
  const changed=await preview();
  assert.notEqual(changed,before,'Editing one planned salary must change the preview');
  await close();await p.reload();await ready();assert.equal(await limit(),before);
  await go('incomePlan');await go('edit');await field('plan',100);await submit();
  assert.equal(await limit(),changed);
  await go('add');await $('#subPreset').click();await field('title','Тестовый сервис');await field('plan',2400);await field('repeat','2031-04');
  const recurring=await preview();
  await submit();await p.reload();await ready();assert.equal(await limit(),recurring);
  assert.equal((await snap()).actual,3000000);
  await day('2031-02-06');
  await go('notify');await go('reviewPlans');await go('edit');await $('#samePlan').click();await submit();
  assert.equal((await snap()).actual,2760000);
  await go('notify');assert.equal(await $('#modal [data-action=reviewPlans]').count(),0);await close();
  await go('add');await select('kind','income');assert.equal(await $('#actualMode').innerText(),'Получено');
  await close();assert.deepEqual(errors,[]);
  console.log('OK planned salary, recurring payment preview, overdue charges and confirmation');
});
