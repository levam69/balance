import {stripTypeScriptTypes} from 'node:module';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
const root=new URL('.',import.meta.url);
for(const source of readdirSync(root).filter(n=>n.endsWith('.ts')&&!n.endsWith('.d.ts'))){
  const path=new URL('../app/'+source.replace(/\.ts$/,'.js'),root);
  const ts=readFileSync(new URL(source,root),'utf8').replaceAll('\r','');
  const js='// Generated from src/'+source+' by node src/emit-limits.mjs\n'+
    stripTypeScriptTypes(ts).replace(/ +$/gm,'').trim()+'\n';
  if(process.argv.includes('--check')){
    if(readFileSync(path,'utf8').replaceAll('\r','')!==js)throw Error('Regenerate '+source+' using node src/emit-limits.mjs');
  }else writeFileSync(path,js);
}
