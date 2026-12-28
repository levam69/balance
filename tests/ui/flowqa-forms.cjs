require('./harness.cjs')(async ({assert,p,$,ready,go,field,submit,size,errors,shot,close,select,fits})=>{
  await ready();await p.emulateMedia({reducedMotion:'reduce'});await size(375,710);
  await go('balance');await field('loose','40000');await submit();
  await go('settings');await $('[data-pref=alerts]').click();await field('spendAlert','200');await submit();
  await go('add');await field('title','Тестовая покупка');await field('fact','210');await submit();
  for(const name of ['notify','family','feed','incomePlan','backup','import','accounts','balance','settings']){
    await go(name);await $('#modal[open]').waitFor();await shot(name);
    if(name==='feed'){await $('#flowMore summary').click();await $('#flowChoose').click();}
    if(name==='family'){
      await field('net','90000');await select('count','two');await $('[name=familyOn]').check();
      await field('partner','Тест');await select('splitMode','custom');
    }
    await size(320,680);await fits(name);
    const bad=await p.evaluate(()=>Array.from(document.querySelectorAll('dialog button,dialog h2,dialog summary,dialog .row,dialog label')).filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>el.innerText.slice(0,40)));
    assert.deepEqual(bad,[],name);
    await size(375,710);await close();
  }
  await go('import');
  await $('#statement').setInputFiles({name:'demo.csv',mimeType:'text/csv',
    buffer:Buffer.from('Date;Amount;Merchant;Category;Account\n12.10.2024;-290.50;Superstore;Food;4444\n')});
  await $('#mapTest').click();assert.ok(await $('[name=source]').evaluate(x=>!x.validity.valid));
  await field('source','Банк тест');await $('#mapTest').click();
  await $('#matches .summary').waitFor();await close();
  await go('notify');assert.match(await $('#form').innerText(),/Расходы сегодня/);
  await go('feed');assert.equal(await $('#flowType').inputValue(),'expense');
  assert.equal(await $('.historyLine').count(),1);
  assert.equal(await $('#flowFrom').inputValue(),await $('#flowUntil').inputValue());
  assert.ok(await $('#flowFrom').inputValue());await close();
  await go('family');await field('net','90000');await select('count','two');
  await field('day','5');await field('second','5');
  await $('form [type=submit]').click();
  assert.ok(await $('[name=second]').evaluate(x=>document.activeElement===x));
  await field('second','20');await $('[name=familyOn]').check();
  await $('#familyOptions summary').click();await field('partnerNet','64000');await field('partnerDay','15');
  await field('partnerFirst','31000');await field('partnerSecond','15');
  await $('form [type=submit]').click();assert.match(await $('#partnerPreview').innerText(),/разные дни/);
  await field('partnerSecond','27');assert.match((await $('#partnerPreview').innerText()).replace(/\s/g,''),/33000/);
  await submit();await p.reload();await ready();await go('family');
  assert.equal(await $('[name=partnerSecond]').inputValue(),'27');await close();
  await go('backup');await $('#portable').click();
  await $('#backupStatus').waitFor();
  assert.ok(await $('#backupStatus').evaluate(x=>x.getBoundingClientRect().bottom<=document.querySelector('dialog').getBoundingClientRect().bottom+1));await close();
  assert.deepEqual(errors,[]);console.log('OK settings, alert, profile, accounts, backup, import and activity screens');
});
