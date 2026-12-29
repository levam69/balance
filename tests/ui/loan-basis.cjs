require('./harness.cjs')(async({assert,p,$,ready,go,field,submit,size,fits,snap,errors})=>{
  const edit=()=>$('[data-action=contract][data-id="0"]').click();
  const amount=async (expected,label)=>{
    const line=await $('.debtLine').innerText();
    assert.ok(line.replace(/\s/g,'').includes(expected+'₽'),line);
    if(label)assert.match(line,label);
    assert.equal((await snap()).actual,14000000);
  };
  await ready();await size(375);
  await go('accounts');await go('addAccount');await field('source','Банк');await field('mask','1234');
  await $('form button[type=submit]').click();await field('acct0','150000');await submit();
  const cash=(await snap()).accounts[0].id;
  await $('#debtsTab').click();await go('contract');await field('creditName','Рассрочка');
  await field('principal',120000);await field('rate',0);await field('term',12);
  await field('first',await p.evaluate(async()=>{const {today,offset}=await import('./core.js');return offset(today(),5)}));await fits('loan');await submit();
  await $('.payments [data-action=edit]').first().click();assert.equal(await $('[name=walletAccount]').inputValue(),cash);
  await $('#payToday').click();await submit();
  assert.equal(await p.evaluate(async id=>{
    const {state,today}=await import('./core.js'),{balances}=await import('./wallet.js');
    return balances(state,today()).get(id);
  },cash),14000000);
  await amount(110000);await edit();await field('creditName','Ремонт');await submit();await amount(110000);
  await p.reload();await ready();await $('#debtsTab').click();await edit();await submit();await amount(110000);
  await edit();await field('rate',12);await submit();await amount(110000,/Оценка/);
  await edit();await field('principal',105000);await submit();await amount(105000,/Оценка/);
  await go('debtAmount');await field('debt',103000);await field('quote',103200);await submit();await amount(103000,/Сверено/);
  await edit();await field('creditName','Кредит на ремонт');await submit();await amount(103000,/Сверено/);
  await edit();await field('principal',101000);await submit();await amount(101000,/Оценка/);
  await p.reload();await ready();await $('#debtsTab').click();await amount(101000,/Оценка/);
  await edit();await submit();await amount(101000,/Оценка/);
  assert.deepEqual(errors,[]);
  console.log('OK stable principal after payments, rename, rate change, reconciliation, correction and reload');
});
