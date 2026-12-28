require('./harness.cjs')(async({assert,p,$,ready,go,field,submit,errors})=>{
  await ready();
  const day=async date=>{
    await p.clock.setFixedTime(new Date(date+'T12:00:00'));
    await p.reload();await ready();
  };
  const read=()=>p.evaluate(async()=>{
    const {state,today}=await import('./core.js');
    const {run}=await import('./finance.js');
    return {now:today(),reports:state.reports,carry:run().carry};
  });
  await day('2030-01-31');
  await go('balance');await field('loose','150000');await submit();
  assert.equal((await read()).reports[0].net,15000000);
  await go('add');await field('fact','350');await submit();
  assert.deepEqual((await read()).reports.map(x=>x.net),[14965000]);
  await day('2030-02-01');
  assert.deepEqual((await read()).reports.map(x=>x.date),['2030-01-31','2030-02-01']);
  assert.ok((await read()).carry>0);
  await $('#householdTab').click();await ready();
  await p.reload();await ready();
  assert.deepEqual((await read()).reports.map(x=>x.family),[false,false,true]);
  assert.equal((await read()).carry,0);
  assert.deepEqual(errors,[]);
  console.log('OK automatic capital history and weekly limits after reload');
});
