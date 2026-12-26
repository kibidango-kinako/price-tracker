const test=require('node:test'), assert=require('node:assert/strict');
const F=require('../assets/find.js');
const D=F.DAY, asOf=Date.parse('2026-12-20T01:00:00+09:00');
const fill=(from,to,price,perDay)=>{const out=[];for(let d=from;d<to;d++)for(let i=0;i<perDay;i++)out.push({t:asOf-d*D-(i+1)*3600000,p:price});return out;};
const settings={fee:8,shipping:240,extra:0,buyFees:0,targetProfit:2000,targetRoi:10};
test('a rise with faster trading is a signal; without it, only a rise',()=>{
 const s=F.surge([...fill(0,3,11000,4),...fill(3,10,10000,2)],asOf);
 assert.equal(s.kind,'signal'); assert.equal(s.change,10); assert.equal(s.ratio,2);
 assert.equal(F.surge([...fill(0,3,11000,2),...fill(3,10,10000,2)],asOf).kind,'rise');
});
test('20% or more is overheated, and a fall is reported',()=>{
 assert.equal(F.surge([...fill(0,3,12500,4),...fill(3,10,10000,2)],asOf).kind,'hot');
 assert.equal(F.surge([...fill(0,3,9000,4),...fill(3,10,10000,2)],asOf).kind,'fall');
});
test('trading pace is withheld when the week before was not collected',()=>{
 const t=[...fill(0,3,11000,4),...fill(3,10,10000,2)];
 const s=F.surge(t,asOf,{start:asOf-5*D}); assert.equal(s.ratio,null); assert.equal(s.kind,'rise');
 assert.equal(F.surge(t,asOf,{gaps:new Set([3,4,5,6,7])}).ratio,null);
 // 一部だけ欠けた週は、収集できた日どうしで比べる
 assert.equal(F.surge([...fill(0,3,11000,2),...fill(3,6,10000,2)],asOf,{gaps:new Set([6,7,8,9])}).ratio,1);
});
test('after a gap, older trades are used and never become a signal',()=>{
 const s=F.surge([...fill(0,1,13000,5),...fill(15,18,10000,4)],asOf);
 assert.equal(s.basis,'older'); assert.equal(s.kind,'rise'); assert.equal(s.change,30);
});
test('trades packed into three days are split to catch a fall',()=>{
 const s=F.surge([...fill(0,1,8000,6),...fill(1,2,10000,6)],asOf);
 assert.equal(s.basis,'short'); assert.equal(s.kind,'fall'); assert.equal(s.change,-20);
 assert.equal(F.surge(fill(0,1,8000,3),asOf).kind,null);
});
test('gap days are found from the market-wide count',()=>{
 const times=[...fill(0,2,1,10),...fill(6,30,1,10)].map(x=>x.t);
 assert.deepEqual([...F.gapDays(times,asOf)],[2,3,4,5]);
});
test('target price keeps both the minimum profit and the minimum rate',()=>{
 const cheap=F.target(10000,settings); assert.equal(cheap.price,6960); assert.equal(cheap.profit,2000);
 const high=F.target(100000,settings); assert.equal(high.price,83418); assert.ok(high.profit/high.price>=.1);
 assert.equal(F.target(2000,settings),null); assert.equal(F.target(null,settings),null);
});
test('chance counts reachable trades; while rising, only the last three days count',()=>{
 const t=[...fill(0,3,10000,2),...fill(3,7,6900,2)];
 assert.equal(F.chance(t,asOf,10000,settings).hits,8);
 const c=F.chance(t,asOf,10000,settings,{rising:true});
 assert.equal(c.hits,0); assert.equal(c.count,14); assert.equal(c.near.toFixed(1),'30.4'); assert.equal(F.inReach(c),false);
 assert.equal(F.chance(t,asOf,10000,settings,{rising:true,ask:6900}).near,0);
});
test('ordering puts signals first and reachable asks first',()=>{
 const l=[{kind:'hot',change:40,basis:'week'},{kind:'rise',change:30,basis:'older'},{kind:'rise',change:6,basis:'week'},{kind:'signal',ratio:2,change:6,basis:'week'}].sort(F.compareSurge);
 assert.deepEqual(l.map(x=>x.kind+x.change),['signal6','rise6','rise30','hot40']);
 const c=[{ask:null,price:5,share:.5,near:0},{ask:4,price:5,share:0,near:0},{ask:null,price:5,share:0,near:3}].sort(F.compareChance);
 assert.deepEqual(c.map(x=>x.share),[0,.5,0]); assert.equal(c[0].ask,4);
});
