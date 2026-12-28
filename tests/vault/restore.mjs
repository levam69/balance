// Windows x64, Node 22+. No WebView2 or access to the real application's data folder.
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,lstatSync,realpathSync,copyFileSync,mkdirSync,existsSync} from 'node:fs';
import {join,dirname,basename} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawnSync} from 'node:child_process';
import {normalize} from '../../app/accounts.js';
import {today} from '../../app/core.js';
import {balances} from '../../app/wallet.js';
globalThis.document={getElementById:()=>null};
globalThis.window={};
const {pack,unpack}=await import('../../app/backup.js');
assert.equal(process.platform,'win32','This test needs Windows DPAPI and winsqlite3.');
const root=fileURLToPath(new URL('../../',import.meta.url));
const parent=realpathSync(tmpdir());
const dir=mkdtempSync(join(parent,'balance-vault-'));
const exe=join(dir,'Fixture.exe');
const compiler=join(process.env.WINDIR,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
const invoke=(mode,input)=>execFileSync(exe,[mode],{cwd:dir,input,encoding:'utf8',windowsHide:true});
try {
  execFileSync(compiler,['/nologo','/platform:x64','/codepage:65001','/out:'+exe,
    '/r:System.Web.Extensions.dll','/r:System.Security.dll',join(root,'src','Ledger.cs'),
    join(root,'src','Vault.cs'),join(root,'tests','vault','Fixture.cs')],{cwd:dir,windowsHide:true,stdio:'inherit'});
  const date=today();
  const model=normalize({version:2,openingTime:date+'T00:00',opening:3500,reserve:100,limit:500,
    me:'Тест',partner:'Профиль Б',familyEnabled:true,
    accounts:[{id:'one',source:'Учебный банк',alias:'Личный',mask:'1111',owner:'me'},
              {id:'two',source:'Учебный банк',alias:'Второй',mask:'2222',owner:'partner'}],
    records:[{id:'income',owner:'partner',accountId:'two',type:'income',name:'Аванс',plan:0,fact:50000,date},
             {id:'purchase',owner:'me',accountId:'one',type:'expense',name:'Магазин',plan:0,fact:1250,date,comment:'Тест ₽ 🌿'},
             {id:'plan',owner:'me',type:'loan',name:'Рассрочка',plan:2400,fact:null,date}]});
  const source=normalize(JSON.parse(invoke('source',JSON.stringify(model))));
  assert.deepEqual(source,model);
  if(process.env.BALANCE_TEST_BUILD){
    // A real host executable in a new directory, without access to any real profile.
    for(const file of ['Balance.exe','WebView2Loader.dll','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'])
      copyFileSync(join(process.env.BALANCE_TEST_BUILD,file),join(dir,file));
    const slot=join(dir,'data','profile-2');
    mkdirSync(slot,{recursive:true});
    const db=join(slot,'balance.sqlite');
    const verify=(n)=>spawnSync(join(dir,'Balance.exe'),['--verify','--profile='+n],{cwd:dir,windowsHide:true,timeout:5000}).status;
    copyFileSync(join(dir,'private','balance.sqlite.private'),db+'.private');
    assert.equal(verify(2),1);
    assert(!existsSync(db),'Verification replaced a missing password-protected database');
    copyFileSync(join(dir,'private','missing.sqlite'),db);
    const original=readFileSync(db);
    assert.equal(verify(2),1);
    assert.equal(verify(1),0);
    assert.deepEqual(readFileSync(db),original);
    console.log('OK --verify leaves a locked slot and a missing protected DB untouched');
  }
  const pass=crypto.randomUUID();
  const payload=await pack(source,pass);
  invoke('portable',payload);
  const file=readFileSync(join(dir,'export.balance'),'utf8');
  assert.equal(file,payload);
  await assert.rejects(unpack(file,crypto.randomUUID()),/пароль/i);
  const broken=JSON.parse(file);
  broken.data=(broken.data[0]==='A'?'B':'A')+broken.data.slice(1);
  await assert.rejects(unpack(JSON.stringify(broken),pass),/повреждён/i);
  await assert.rejects(unpack(file.slice(0,-5),pass));
  const decoded=normalize(await unpack(file,pass));
  assert.deepEqual(decoded,model);
  const target=normalize(JSON.parse(invoke('destination',JSON.stringify(decoded))));
  assert.deepEqual(target,model);
  assert.deepEqual([...balances(target,date).values()],[-1250,50000,3500]);
  console.log('OK protected profiles, independent backup salts, password recovery checks, portable export, damaged files, DPAPI recovery, stale writes and clean second profile (same Windows user)');
} finally {
  if(dirname(dir)!==parent||!basename(dir).startsWith('balance-vault-')||lstatSync(dir).isSymbolicLink()||realpathSync(dir)!==dir)
    throw Error('Refusing to clean an unexpected test path');
  rmSync(dir,{recursive:true,maxRetries:3});
}
