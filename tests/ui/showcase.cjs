// README images. Run only through the isolated UI harness.
require('./harness.cjs')(async({p,$,ready,go,shot,size,fits,assert,errors})=>{
  await ready();
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.clock.setFixedTime(new Date('2030-06-18T12:00:00'));await p.reload();await ready();
  await size(1366,940);
  await $('#settingsTab').click();await $('[data-pref=view]').click();
  await $('details:has([name=slot]) summary').click();await go('demo');await ready();
  await p.evaluate(async()=>{
    const {state}=await import('./core.js');
    state.records.push({id:'demo-pay',date:'2030-06-10',name:'Зарплата',type:'income',owner:'me',fact:5200000,plan:0,category:'Зарплата'});
    state.deposits=['compound','monthly','end'].map((mode,i)=>({
      id:'demo'+i,name:['Путешествие','Резерв','На ремонт'][i],owner:'me',mode,open:'2030-04-18',due:'2030-10-18',
      source:'external',principal:[8000000,12000000,6000000][i],rate:[10,11,9][i]
    }));
  });
  const capture=async (action,name)=>{
    await go(action);await p.mouse.move(1,1);await fits(name);await shot(name);
  };
  if(await p.evaluate(()=>document.documentElement.dataset.theme)==='dark')await $('#themeTab').click();
  await capture('now','today');await capture('stats','analytics');
  await $('#themeTab').click();await ready();await capture('savings','deposits');
  assert.deepEqual(errors,[]);
});
