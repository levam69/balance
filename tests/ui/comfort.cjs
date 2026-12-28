require('./harness.cjs')(async({assert,p,$,ready,go,field,submit,size,fits,close,snap,errors,select})=>{
  await ready();await size(375);
  await $('#settingsTab').click();await field('usual',2800);await select('limitMode','pay');await field('limit',550);await $('[data-pref=view]').click();await select('order','activity');await submit();
  await p.reload();await ready();assert.equal(await $('#todayView > .recentActivity:nth-child(3)').count(),1);
  await $('#settingsTab').click();await $('[data-pref=view]').click();await $('details:has([name=slot]) summary').click();await select('profileMode','secure');assert.equal(await $('#secureHint').isVisible(),true);await fits('protect');await go('demo');await ready();
  assert.ok((await snap()).actual>0);
  await fits('demo');await $('#privacy').click();assert.match(await $('.cashTitle').innerText(),/••/);
  await $('#privacy').click();await $('#exitDemo').click();await p.waitForFunction(()=>document.querySelector('#exitDemo')?.hidden);await ready();
  assert.equal((await snap()).actual,0);
  await $('#householdTab').click();await ready();await $('#personTab').click();await go('members');await field('extraName','Аня');await submit();
  await $('#personTab').click();await select('viewer','member1');await fits('member');await close();
  await $('#debtsTab').click();await go('contract');await field('creditName','Тест');await field('principal',200000);await field('rate',20);
  await field('first','2030-12-31');await field('last','2032-02-29');
  assert.equal(await $('[name=term]').inputValue(),'15');await submit();await p.reload();await ready();
  await $('#debtsTab').click();await $('[data-action=contract][data-id="0"]').click();
  assert.equal(await $('[name=last]').inputValue(),'2032-02-29');await close();
  assert.deepEqual(errors,[]);console.log('OK demo isolation, privacy, member overview, exact last payment after reopening');
});
