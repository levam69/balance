require('./harness.cjs')(async ({assert,fs,path,dir,p,errors,$,field,select,go,close,shot,size,fits,ready,submit,snap})=>{
  const store=async()=>{await $('form button[type=submit].primary').click();await p.waitForFunction(()=>!document.body.inert && !document.querySelector('#form button[type=submit]')); await close();await ready()};
  try {
    await ready();
    await size(1280);
    assert.equal((await snap()).size,0);
    await go('accounts'); await go('addAccount'); await field('source','Банк Тест'); await field('mask','5555'); await field('alias','Основной'); await $('form button[type=submit]').click();await field('acct0','20000');await submit();
    const cash=(await snap()).accounts[0].id;
    assert.equal((await snap()).actual,2000000);
    await go('accounts');await go('addAccount');await field('source','Банк Тест');await field('mask','6666');await field('alias','Кредитка');await select('accountType','credit');await field('cardLimit','90000');await field('cardDebt','6000');await field('apr','25');await field('minimum','1000');
    await $('#graceFields summary').click();await field('charged','200');await field('graceAmount','5000')
    const today=(await snap()).today
    const due=await p.evaluate(async()=>{let {offset,today}=await import('./core.js');return offset(today(),25)})
    await field('graceDate',due);await $('input[name=planGrace]').check();await store();
    const parts=()=>p.evaluate(async()=>{
      const {state}=await import('./core.js'),{cardBreakdown}=await import('./cards.js'),{run}=await import('./finance.js');
      let {principal,interest,grace,available}=cardBreakdown(state.cards[0]);
      const f=run();return [principal,interest,grace,available,f.grace[0]?.extra,f.actual,state.transfers.length]
    })
    assert.deepEqual(await parts(),[580000,20000,500000,8420000,400000,2000000,0])
    const upload=async rows=>{
      await go('import');await field('source','Банк Тест');
      await $('#statement').setInputFiles({name:'demo.csv',mimeType:'text/csv',buffer:Buffer.from('Date;Amount;Merchant;Category;Account\n'+rows.map(x=>today+' 23:59;'+x).join('\n'))});
      await $('#mapTest').click();await $('#matches .summary').waitFor();
      console.log(await $('#matches .summary').innerText())
    }
    const add=async()=>{await $('#applyImport').click();await ready()}
    const both=['-1200;Погашение кредитной карты 6666;Кредиты;5555','1200;Внутренний перевод с 5555;Переводы;6666']
    await upload(both);await shot('proposal');await add();console.log(await parts())
    assert.deepEqual(await parts(),[480000,0,380000,8520000,380000,1880000,1])
    await upload([both[0],both[1].replace(';6666',';996666')]);assert.equal(await $('#applyImport').count(),0);await close()
    await go('now');await go('add');await field('title','Тест');await field('fact','10');await submit();
    await p.reload();await ready();
    const undo=async()=>{await go('import');await go('historyLog');await shot('journal');await go('undoImport');await ready()}
    await undo()
    assert.deepEqual(await parts(),[580000,20000,500000,8420000,400000,1999000,0])
    await upload([both[1]]);await add();console.log(await parts())
    await upload([both[0]]);await add()
    assert.deepEqual(await parts(),[480000,0,380000,8520000,380000,1879000,1])
    await undo();await undo()
    assert.deepEqual(await parts(),[580000,20000,500000,8420000,400000,1999000,0])
    await go('accounts');await go('payCard');await select('from',cash);await field('payment','1200');await submit();
    await upload(both);await add()
    assert.deepEqual(await parts(),[480000,0,380000,8520000,380000,1879000,1])
    await go('accounts');await shot('grace');await close()
    console.log("OK payment, undo after reload, manual match, double-sided import");
    assert.deepEqual(errors,[]);
    console.log('OK mobile/desktop widths, no uncaught errors');
  }catch(err){
    await shot('failure');
    console.error((await $('body').innerText()).slice(0,600));
    console.error((await $('dialog').innerText()).slice(0,700));
    throw err;
  }
});
