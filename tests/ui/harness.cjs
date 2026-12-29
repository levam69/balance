// Isolated regression test: never launch the user's executable, copy a data file or use a live profile.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { chromium } = require(require.resolve('playwright-core',{paths:[__dirname,path.dirname(process.execPath)]}));
const root = path.resolve(__dirname,'../..');
const name=path.basename(process.argv[1],'.cjs');
const build=path.resolve(process.env.BALANCE_TEST_BUILD||path.join(root,'dist','Balance'));
const dir = fs.mkdtempSync(path.join(__dirname, 'run-'));
console.log('QA profile:',dir);
for (const file of ['WebView2Loader.dll','Microsoft.Web.WebView2.WinForms.dll','Microsoft.Web.WebView2.Core.dll','Balance.exe']) {
  fs.copyFileSync(path.join(build,file),path.join(dir,file));
}
fs.cpSync(path.join(build,'app'),path.join(dir,'app'),{recursive:true,filter:f=>!fs.lstatSync(f).isSymbolicLink()&&(/\.(js|html|css)$/.test(f)||fs.statSync(f).isDirectory())});
assert(!fs.existsSync(path.join(dir,'data')));
const nativeChooser=name==='family'||name==='portable';
const testHost=process.env.GITHUB_ACTIONS==='true'||process.env.BALANCE_TEST_HOST==='1';
if(nativeChooser||testHost){
fs.mkdirSync(path.join(dir,'src'));
for(const file of ['Ledger.cs','Window.cs','Vault.cs'])fs.copyFileSync(path.join(root,'src',file),path.join(dir,'src',file));
if(nativeChooser){
// Exercise the real WebView bridge, replacing only the native file chooser in the disposable host.
const host=path.join(dir,'src','Window.cs');
const readHost=fs.readFileSync(host,'utf8');
const chooser=name==='family'?'report':'dialog';
const output=name==='family'?'test.csv':'portable.balance';
const match=new RegExp('if\\s*\\('+chooser+'\\.ShowDialog\\(this\\)\\s*==\\s*DialogResult.OK\\)');
assert(match.test(readHost));
fs.writeFileSync(host,readHost.replace(match,chooser+'.FileName=Path.Combine(Application.StartupPath,"'+output+'"); if(true)'));
}
execFileSync(path.join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319/csc.exe'), [
  ...(testHost?['/define:BALANCE_UI_TEST']:[]),
  '/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001','/out:Balance.exe',
  '/r:System.Security.dll','/r:System.Web.Extensions.dll','/r:Microsoft.Web.WebView2.Core.dll',
  '/r:Microsoft.Web.WebView2.WinForms.dll',...['Ledger.cs','Window.cs','Vault.cs'].map(f=>path.join('src',f))
], {cwd:dir,windowsHide:true,stdio:'inherit'});
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let app;
async function test(run){
  const profile=path.join(dir,'wv-test');
  const activePort=path.join(profile,'EBWebView','DevToolsActivePort');
  app=spawn(path.join(dir,'Balance.exe'),[],{
    cwd:dir,windowsHide:process.env.GITHUB_ACTIONS!=='true',
    env:testHost?process.env:{...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port=0 --disable-background-networking',
      WEBVIEW2_USER_DATA_FOLDER:profile}
  });
  let browser,p;
  for(let i=0;i<100;i++){
    if(app.exitCode!=null) throw Error('Host closed: '+app.exitCode);
    try {
      if(!browser){
        const [port,endpoint]=fs.readFileSync(activePort,'utf8').trim().split(/\r?\n/);
        if(!/^\d+$/.test(port)||!endpoint?.startsWith('/devtools/browser/'))throw Error('Waiting for DevTools');
        browser=await chromium.connectOverCDP('ws://127.0.0.1:'+port+endpoint,{timeout:5000});
      }
      p=browser.contexts().flatMap(c=>c.pages()).find(x=>x.url().startsWith('https://balance.local/'));
      if(p)break;
    } catch (err) { if(i===12 || i===50)console.log(err.message.slice(0,300));browser=null; }
    await sleep(250);
  }
  assert(p,fs.existsSync(activePort)?'WebView2 did not load balance.local':'WebView2 did not open the isolated test profile');
  p.setDefaultTimeout(9000);
  const errors=[];
  p.on('pageerror',err=>{errors.push(err.message); console.error(err.message)});
  p.on('dialog',async d=>{if(d.type()==='confirm'&&!['flow','accept'].includes(name)&&(name!=='more'||d.message().startsWith('Заменить прежний график кредитки')))return d.accept(); errors.push(d.message());await d.dismiss()});
  const session=await p.context().newCDPSession(p);
  const $=sel=>p.locator(sel);
  const control=async k=>{
    const el=$('form [name="'+k+'"]');
    if(await el.locator('xpath=ancestor::details[@id="entryDetails" and not(@open)]').count())await $('#entryDetails>summary').click();
    return el;
  };
  const field=async(k,v)=>(await control(k)).fill(String(v));
  const select=async(k,v)=>(await control(k)).selectOption(String(v));
  const go=async k=>{
    const selector='[data-action="'+k+'"]';
    if(['add','deposit'].includes(k)&&!await $('dialog[open]').count()&&await $('#quickEntry').isVisible())await $('#quickEntry').click();
    const target=$((await $('dialog[open]').count()?'dialog ':'')+selector+':visible').first();
    if(!await target.count()&&await $('#rail '+selector).count()&&await $('#moreTab').isVisible())await $('#moreTab').click();
    await target.click();
  };
  const close=()=>$('dialog .close').click();
  const shot=n=>p.screenshot({path:path.join(dir,n+'.png')});
  const size=async(width,height=820,deviceScaleFactor=1)=>{
    await session.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor,mobile:false});
    await sleep(100);
  };
  const fits=async key=>{
    const d=await p.evaluate(()=>[innerWidth,document.documentElement.scrollWidth,
      document.querySelector('dialog').clientWidth,document.querySelector('dialog').scrollWidth]);
    assert(d[0]>=d[1] && d[2]>=d[3],key+': overflow '+JSON.stringify(d));
  };
  const ready=async()=>{
    await p.waitForFunction(()=>document.body.classList.contains('ready')&&!document.body.inert&&!document.querySelector('dialog').open);
    assert.equal(await $('#storage').innerText(),'');
  };
  const submit=async()=>{await $('form button[type=submit].primary').click();await ready()};
  const snap=()=>p.evaluate(async()=>{
    const {state,statementStart,today}=await import('./core.js');
    const {run}=await import('./finance.js');
    const {balances}=await import('./wallet.js');
    const f=run();
    return {start:statementStart(),today:today(),size:state.records.length,accounts:state.accounts,
      income:f.days[today()].confirmed,expense:f.days[today()].spent,actual:f.actual,limit:f.limit,end:f.end,amounts:[...balances(state,today()).values()],
      fromFile:state.records.filter(x=>x.bank).length};
  });
  // The host window can start below the compact navigation breakpoint on CI.
  await size(1280);
  await run({assert,fs,path,dir,p,errors,$,field,select,go,close,shot,size,fits,ready,submit,snap});
}
module.exports=run=>test(run).then(()=>{app?.kill();process.exit(0)}).catch(e=>{console.error(e);app?.kill();process.exit(1)});
