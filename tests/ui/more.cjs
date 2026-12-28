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
    await go('debts')
    for(const [name,principal,rate] of [['Займ 1','120000','24'],['Займ 2','30000','35']]){
      await go('contract');await field('creditName',name);await field('principal',principal);await field('rate',rate);await field('term',24);await submit()
    }
    await go('assistant');await field('extra','7000')
    assert.match(await $('#repayResult .repayRow').first().innerText(),/Займ 2/)
    assert.equal(await $('#repayResult .repayRow').count(),2)
    await select('goal','target');assert.equal(await $('#repayResult .repayRow').count(),2)
    console.log('Target:',(await $('#repayResult').innerText()).slice(0,480))
    await close()
    await go('savings');await $('[name=simAdd]').fill('0'); const zero=await $('#simOutput').innerText()
    await $('[name=simAdd]').fill('5000');assert.notEqual(await $('#simOutput').innerText(),zero)
    console.log('Deposit:',(await $('#simOutput').innerText()).slice(0,260))
    await go('accounts'); await go('addAccount')
    await field('source','Банк');await field('mask','6677');await select('accountType','credit');await select('link','0');await field('cardLimit','250000')
    await $('form [type=submit]').click();await $('form .cardLine').waitFor();await close();await go('debts')
    assert.equal(await $('#loans .vault').count(),2)
    await go('accounts');await go('payCard');await field('payment','3000');await submit()
    console.log(await p.evaluate(async()=>{let {groups}=await import('./loans.js'),{debt}=await import('./creditTools.js');return groups().map(g=>[g.name,debt(g).amount])}))
    await go('now')
    assert.deepEqual(errors,[]);
    console.log('OK mobile/desktop widths, no uncaught errors');
  }catch(err){
    await shot('failure');
    console.error((await $('body').innerText()).slice(0,600));
    console.error((await $('dialog').innerText()).slice(0,700));
    throw err;
  }
});
