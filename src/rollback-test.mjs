import assert from 'node:assert/strict';
import {today,state} from '../app/core.js';
let receive,refuse=false,saves=0;
const webview={
  addEventListener(_,fn){receive=fn},
  removeEventListener(){receive=null},
  postMessage({action,revision}){
    if(action==='load')return receive({data:{revision:1,state:{version:2,openingTime:today()+'T00:00',opening:500000,accounts:[],records:[],limit:0,reserve:0}}});
    assert.equal(action,'save');
    assert.equal(revision,saves+1);
    receive({data:refuse?{error:'test failure'}:{revision:++saves+1}});
  }
};
globalThis.window={chrome:{webview}};
globalThis.document={body:{}};
const {initialize,persist}=await import('../app/storage.js');
await initialize();
state.records.push({type:'expense',date:today(),fact:500,plan:0,name:'Магазин',owner:'me'});
await persist();
const saved=structuredClone(state);
state.records[0].fact=45;
state.journal[0].details.push('несохранённая правка');
refuse=true;
await assert.rejects(persist(),/test failure/);
assert.deepEqual(state,saved);
state.records[0].date='2026-02-31';
await assert.rejects(persist());
assert.deepEqual(state,saved);
refuse=false;
state.records[0].fact=700;
await persist();
assert.equal(state.records[0].fact,700);
assert.equal(saves,2);
assert.equal(document.body.inert,false);
console.log('OK validation errors, rejected save, rollback of nested changes and retry');
