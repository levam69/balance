import assert from 'node:assert/strict';
import { estimate, simulateTopUps } from '../app/savings.js';

const d = { open:'2024-01-31', due:'2024-04-30', principal:10000000, rate:12, mode:'end' };
const simple = simulateTopUps(d,1000000);
assert.equal(simple.count,2);
assert.equal(simple.first,'2024-02-29');
assert.equal(simple.invested,12000000);
assert.equal(simple.gain,Math.round((10000000*90+1000000*(61+30))*0.12/366));
assert.equal(simple.extra,simple.gain-estimate(d).gain);
assert.equal(simulateTopUps(d,1000000,'2024-03-01').count,1);
assert.equal(simulateTopUps(d,1000000,'2024-03-31').count,0);
assert.equal(simulateTopUps({...d,rate:0},1000000).extra,0);
assert.equal(simulateTopUps({...d,due:'2024-02-29'},1000000).count,0);
assert.equal(simulateTopUps({...d,due:'2024-03-01'},1000000).count,1);
assert.throws(()=>simulateTopUps({...d,due:d.open},1000000));
for (const mode of ['end','compound']) {
  const t = {...d,mode};
  assert.equal(simulateTopUps(t,0).balance,estimate(t).balance);
  const f = simulateTopUps(t,1000000);
  assert.equal(f.balance,f.invested+f.gain);
  assert.equal(f.extra,f.gain-estimate(t).gain);
}
const monthly={...d,mode:'monthly'};
const streamed=estimate(monthly);
assert.equal(streamed.balance,d.principal);
assert.equal(streamed.gain,streamed.rows.reduce((a,r)=>a+Math.round(d.principal*0.12*({'2024-02-29':29,'2024-03-31':31,'2024-04-30':30}[r.date])/366),0));
assert.equal(simulateTopUps(monthly,0).balance,d.principal+streamed.gain);
assert.equal(estimate({...d,mode:'compound'},'2024-02-28').capitalized,0);
assert.equal(estimate({...d,mode:'compound'},'2024-03-30').capitalized,streamed.rows[0].gain);
const compounded = simulateTopUps({...d,mode:'compound'},1000000);
assert.ok(compounded.extra>simple.extra);
console.log('OK — deposit simulation, leap days, partial terms, future contributions and compounding');
