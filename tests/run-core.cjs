const {execFileSync}=require('node:child_process');
const path=require('node:path');
const src=path.resolve(__dirname,'../src');
execFileSync(process.execPath,[path.join(src,'emit-limits.mjs'),'--check'],{stdio:'inherit'});
for(const test of ['check','portfolio-test','limits-test','week-test','settlements-test', 'universal-test','deposit-test','movements-test','family-test','budget-test','health-test','import-regression-test','import-index-test','subscriptions-test','rollback-test']){
  execFileSync(process.execPath,[path.join(src,test+'.mjs')],{cwd:path.dirname(src),stdio:'inherit',windowsHide:true});
}
