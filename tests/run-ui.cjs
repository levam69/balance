const {execFileSync}=require('node:child_process');
const path=require('node:path');
for(const test of ["p0-review","auto-budget","advice","subscriptions","week","motion","charts","design","visual-review","dsg-audit","finqa-dialogs","flowqa-forms","yield","comfort","group-split","loan-basis","pay-cycle","entry-preview","day-budget","bank","card-percent","portfolio","exchange","accept","flow","more","transfers","couple-review","personal-review","family","portable","undo","purchase","start"]){
  console.log('UI',test);
  execFileSync(process.execPath,[path.join(__dirname,'ui',test+'.cjs')],{stdio:'inherit',windowsHide:true});
}
