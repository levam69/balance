require('./harness.cjs')(async ({assert,fs,path,dir,p,errors,$,field,select,go,close,shot,size,fits,ready,submit,snap})=>{
  const csv=async(date,repeat=false)=>{
    await go('import');
    await field('source','Банк Тест');
    await $('#statement').setInputFiles({name:'demo.csv',mimeType:'text/csv',
      buffer:Buffer.from('Date;Amount;Merchant;Category;Account\n'+date+';-290.50;Superstore;Food;4444\n')});
    await $('#mapTest').click();
    await $('#matches .summary').waitFor();
    if(repeat){
      assert.match(await $('#matches').innerText(),/Уже учтено:\s*1/);
      assert.equal(await $('#applyImport').count(),0);
      await close();
    } else await $('#applyImport').click();
    await ready();
  };
  try {
    await ready();
    await size(1280);
    const blank=await snap();
    assert.equal(blank.accounts.length,0);
    assert.equal(blank.size,0);
    assert.equal(blank.actual,0);
    await shot('blank');
    await go('balance');
    await go('addAccount');
    await field('source','Банк Тест');
    await field('mask','4444');
    await field('alias','Расходы');
    await $('form button[type=submit]').click();
    await field('acct0','9200.65');
    await submit();
    assert.equal((await snap()).actual,920065);
    console.log('OK blank profile, new bank account, cash');
    await csv('12.10.2024');
    assert.equal((await snap()).start,'2024-10-12');
    await csv('05.03.2023');
    await csv('12.10.2024',true);
    const older=await snap();
    assert.equal(older.start,'2023-03-05');
    assert.equal(older.actual,920065);
    assert.equal(older.fromFile,2);
    console.log('OK unordered history, duplicate protection, cash unaffected');
    await go('now');
    await go('add');
    await field('title','Тест покупки');
    await field('fact','123.55');
    await select('walletAccount',older.accounts[0].id);
    await submit();
    const spent=await snap();
    assert.equal(spent.actual,907710);
    assert.equal(spent.amounts[0],907710);
    await p.reload();
    await ready();
    assert.deepEqual(await snap(),spent);
    console.log('OK purchase and reload');
    await go('notify');
    assert.equal(await $('#form [data-action=edit]').count(),0);
    await go('payments');
    await $('#payments').waitFor();
    console.log('OK notification opens loan schedule');
    await go('now');
    for (const w of [375,1280]){
      await size(w);
      await fits('dashboard');
      for(const k of ['settings','balance','accounts','add','notify']){
        await go(k);
        await fits(k);
        await close();
      }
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
