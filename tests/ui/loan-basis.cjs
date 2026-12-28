require('./harness.cjs')(async({assert,p,$,ready,go,field,submit,size,fits,snap,errors})=>{
  const edit=()=>$('[data-action=contract][data-id="0"]').click();
  const amount=async (expected,label)=>{
    const line=await $('.debtLine').innerText();
    assert.ok(line.replace(/\s/g,'').includes(expected+'₽'),line);
    if(label)assert.match(line,label);
    assert.equal((await snap()).actual,14000000);
  };
  await ready();await size(375);
  await go('balance');await field('loose','150000');await submit();
  await $('#debtsTab').click();await go('contract');await field('creditName','Рассрочка');
  await field('principal',120000);await field('rate',0);await field('term',12);await fits('loan');await submit();
  await $('.payments [data-action=edit]').first().click();await field('fact',10000);await submit();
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
