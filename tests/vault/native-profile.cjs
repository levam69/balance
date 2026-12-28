// Run with BALANCE_TEST_BUILD pointing at a clean build on a Windows desktop.
const {execFileSync}=require('node:child_process');
const {randomUUID}=require('node:crypto');
require('../ui/harness.cjs')(async({assert,p,ready,go,field,submit,dir,path,fs,$,errors})=>{
  const framework=path.join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319');
  const helper=path.join(dir,'NativeDialog.exe');
  execFileSync(path.join(framework,'csc.exe'),['/nologo','/target:exe','/codepage:65001','/out:'+helper,
    ...['UIAutomationClient','UIAutomationTypes','WindowsBase'].map(lib=>'/r:'+path.join(framework,'WPF',lib+'.dll')),
    path.join(__dirname,'NativeDialog.cs')],{cwd:dir,windowsHide:true,stdio:'inherit'});
  const pass=randomUUID();
  const handle=action=>execFileSync(helper,[action],{input:pass,timeout:18000,cwd:dir,windowsHide:true}).toString().trim();
  const request=(page,key,args)=>page.evaluate(async([key,args])=>(await import('./storage.js')).request(key,args),[key,args]);
  const settings=async page=>{
    await page.locator('#settingsTab').click();
    await page.locator('[data-pref=view]').click();
    await page.locator('details:has([name=slot]) summary').click();
  };
  await ready();await go('balance');await field('loose','15000');await submit();
  await settings(p);
  await $('[name=slot]').selectOption('2');
  await $('[name=profileMode]').selectOption('clone');
  await go('profileWindow');
  handle('create');
  const browser=p.context().browser();
  const pages=()=>browser.contexts().flatMap(c=>c.pages()).filter(page=>page.url().startsWith('https://balance.local/'));
  const pid=handle('unlock');
  console.log('OK native password entry, masked controls and confirmation');
  await ready();
  for(let i=0;i<100&&pages().length<2;i++)await p.waitForTimeout(100);
  const second=pages().find(page=>page!==p);
  assert(second,'Protected profile never opened');
  await second.waitForSelector('body.ready');
  const opened=await request(second,'load');
  assert.equal(opened.slot,2);assert.equal(opened.protectedProfile,true);
  assert.equal(opened.state.opening,(await request(p,'load')).state.opening);
  opened.state.me='Protected QA';
  await request(second,'save',{revision:opened.revision,state:opened.state});
  const hiddenCopy=(await request(second,'copies')).names[0];
  const closed=second.waitForEvent('close',{timeout:9000});
  await settings(second);
  await second.locator('[data-action=lockProfile]').click().catch(e=>{if(!second.isClosed())throw e;});
  await closed;
  assert.equal(pages().length,1);
  assert.notEqual((await request(p,'load',{slot:2})).state.me,'Protected QA');
  await assert.rejects(request(p,'readCopy',{slot:2,name:hiddenCopy}),/Копия не найдена/);
  await assert.rejects(request(p,'profile',{slot:2,secure:true,clone:true}),/занят/);
  const path2=path.join(dir,'data','profile-2','balance.sqlite');
  const snapshot=fs.readFileSync(path2);
  await request(p,'profile',{slot:2});
  assert.notEqual(handle('cancel'),pid);
  assert.equal(pages().length,1);
  assert.deepEqual(fs.readFileSync(path2),snapshot);
  assert.deepEqual(errors,[]);
  console.log('OK secure clone, lock, cancelled unlock, ordinary window cannot read or overwrite the protected profile');
});
