require('./harness.cjs')(async ({assert,fs,path,dir,p,errors,$,field,select,go,close,shot,size,fits,ready,submit,snap})=>{
  try{
    await ready();await size(1280);
    await go('family');await field('me','Иван');await $('input[name=familyOn]').check();await field('partner','Ольга');await field('sharedName','Вместе');await select('splitMode','custom');await field('splitShare','40');await submit();
    for(const [index,name,role,cash] of [[0,'Личная','me',10000],[1,'Вторая','partner',20000],[2,'Совместная','shared',30000]]){
      await go('accounts');await go('addAccount');await field('source','Банк');await field('mask','111'+index);await field('alias',name);await select('owner',role);await $('form [type=submit]').click();await field('acct'+index,cash);await submit();
    }
    const ids=(await snap()).accounts.map(a=>a.id);
    await go('family');await field('net','90000');await select('salaryAccount',ids[0]);await field('day','5');await $('#familyOptions summary').click();await field('partnerNet','60000');await field('partnerDay','20');await select('partnerAccount',ids[1]);await shot('salary');await submit();
    for(const [id,kind,role,sum,name] of [[1,'deposit','partner',1000,'Премия Ольге'],[1,'add','partner',500,'Соло Ольга'],[0,'add','shared',2000,'Продукты вдвоём'],[2,'add','shared',1000,'Общие билеты']]){
      await go(kind);await field('title',name);await field('fact',sum);await select('walletAccount',ids[id]);await select('owner',role);await submit();
    }
    await go('split');console.log('Shared breakdown',await $('#splitResult').innerText());await close();
    const inspect=async name=>{const s=await snap();const solo=name==='solo';
      assert.deepEqual([s.actual,s.income,s.expense],solo?[800000,0,200000]:[5750000,100000,350000]);
      assert.equal(s.amounts.reduce((a,b)=>a+b),s.actual);
      console.log(name,s.actual,s.limit);await shot(name)};
    await inspect('family');const joint=await snap();await go('family');await $('input[name=familyOn]').uncheck();await submit();await inspect('solo');
    await go('add');console.log('Solo accounts',await $('[name=walletAccount]').innerText());await close();
    await go('stats');console.log('Solo stats',await $('#analytics .cards').innerText());await go('exportIncome');console.log('Solo income export',await $('#reportStatus').innerText());await close();
    await go('family');await $('input[name=familyOn]').check();await submit();await go('now');await inspect('restored');assert.deepEqual(await snap(),joint);
    const net=()=>p.evaluate(async()=>{const {shares}=await import('./household.js');const {today}=await import('./core.js');return shares(today().slice(0,7)).net;});
    assert.equal(await net(),120000);
    await go('moveMoney');await select('source',ids[1]);await select('destination',ids[0]);await field('value',1200);await $('[name=settle]').check();await submit();
    await p.reload();await ready();assert.equal(await net(),0);
    const moved=await snap();assert.equal(moved.actual,joint.actual);assert.equal(moved.income,joint.income);assert.equal(moved.expense,joint.expense);
    assert.equal(moved.amounts[0],joint.amounts[0]+120000);
    await go('moveMoney');await field('value',300);await submit();
    const shared=await snap();assert.equal(shared.amounts[2],joint.amounts[2]+30000);assert.equal(shared.actual,joint.actual);
    assert.deepEqual(errors,[]);console.log('OK two salaries, shared purchase paid in full from my account, family restored');
  }catch(err){
    await shot('failure');
    console.error((await $('body').innerText()).slice(0,600));
    console.error((await $('dialog').innerText()).slice(0,700));
    throw err;
  }
});
