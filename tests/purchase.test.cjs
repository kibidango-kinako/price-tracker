const {test} = require('node:test');
const assert = require('node:assert/strict');
const P = require('../assets/purchase.js');
const now = Date.parse('2026-10-16T08:00:00+09:00');
const row = {med7:30000, mn7:20000, cnt7:25, last_tx:'2026-10-16 07:00', trendScore:5};
test('fees, shipping, acquisition fees and ROI share the same cost basis', () => {
 const c = P.calculate(30000,20000,{buyFees:1000});
 assert.equal(c.net,27360); assert.equal(c.profit,6360); assert.equal(c.roi,6360/21000*100);
});
test('purchase limit is the breakeven price: profit is zero or more at the limit and negative one yen above',()=>{
 for (const settings of [{}, {buyFees:1500,targetProfit:8000}, {fee:10,shipping:160,targetRoi:20}, {fee:7,extra:120}]) {
  const s = {...P.defaults,...settings}, c=P.calculate(30000,null,s), at=P.calculate(30000,c.limit,s), next=P.calculate(30000,c.limit+1,s);
  assert.ok(at.profit >= 0 && at.profit < 1); assert.ok(next.profit < 0);
 }
 assert.equal(P.calculate(20600,null,{}).limit,18712);           // 20,600×0.92−240
 assert.equal(P.calculate(20600,null,{fee:7}).limit,18918);
 // 利益目標を変えても上限は動かない
 assert.equal(P.calculate(30000,null,{targetProfit:9000,targetRoi:50}).limit,P.calculate(30000,null,{targetProfit:0,targetRoi:0}).limit);
 assert.equal(P.calculate(200,null,{}).limit,0);
});
test('the sale basis from market data replaces the 7-day median when present',()=>{
 assert.equal(P.saleBase({med7:30000}),30000); assert.equal(P.saleBase({med7:30000,saleBase:28000}),28000);
 assert.equal(P.saleBase({med7:30000,saleBase:null}),30000);
 const a=P.assess({...row,saleBase:28000},{},20000,now);
 assert.equal(a.net,28000*0.92-240); assert.equal(a.limit,25520);
});
test('missing or invalid costs never produce an actual profit',()=>{
 for(const n of [null,undefined,0,-10,NaN,Infinity]) assert.equal(P.calculate(30000,n,{}).profit,null);
 assert.equal(P.calculate(null,100,{}).limit,null);
});
test('stale or absent trades cannot become candidates despite an upward trend',()=>{
 for(const patch of [{last_tx:'2026-10-01 00:00'},{cnt7:0,med7:null},{cnt7:1},{last_tx:null}]) {
  const a=P.assess({...row,...patch},{},1000,now); assert.equal(a.eligible,false);assert.equal(a.label,'データ不足');
 }
});
test('historic low is a reference candidate; only an entered price can meet conditions',()=>{
 assert.equal(P.assess(row,{},null,now).label,'参考候補');
 assert.equal(P.assess(row,{},20000,now).label,'条件達成');
 assert.equal(P.assess(row,{},30000,now).label,'見送り');
 assert.equal(P.assess(row,{budget:19000},20000,now).eligible,false);
 assert.equal(P.assess({...row,trendScore:1},{},20000,now).eligible,false);
});
test('Japan timestamps do not depend on the viewer timezone',()=>{
 assert.equal(P.timestamp('2026-10-16 08:00'), now);
 assert.equal(P.timestamp('2026-10-15T23:00:00Z'),now);
});
test('lower selling prices reduce profit by their fee-adjusted amount',()=>{
 const a=P.calculate(30000,20000,{}), b=P.calculate(27000,20000,{});
 assert.ok(Math.abs((a.profit-b.profit)-2760)<1e-6);
});
test('ambiguous product variants cannot become candidates',()=>{
 const a=P.assess({...row,identityUncertain:true},{},1000,now);
 assert.equal(a.label,'データ不足'); assert.equal(a.eligible,false);
});
test('budget includes acquisition fees',()=>{
 assert.equal(P.assess(row,{budget:20000,buyFees:1000},19500,now).eligible,false);
});
test('sorting puts missing values last in both directions and keeps zero and negative profit',()=>{
 const rows=[{v:null},{v:0},{v:-100},{v:200},{v:NaN}];
 assert.deepEqual([...rows].sort((a,b)=>P.compareRows(a,b,'v',1)).map(r=>r.v),[-100,0,200,null,NaN]);
 assert.deepEqual([...rows].sort((a,b)=>P.compareRows(a,b,'v',-1)).map(r=>r.v),[200,0,-100,null,NaN]);
});
test('card-name sorting supports Japanese and natural numeric order',()=>{
 assert.ok(P.compareRows({name:'カード2'},{name:'カード10'},'name',1)<0);
 assert.ok(P.compareRows({v:20},{v:10},'v',-1)<0);
});
test('unknown rank zero follows ranked cards',()=>{
 assert.ok(P.compareRows({rank:0},{rank:1},'rank',1)>0);
 assert.ok(P.compareRows({rank:0},{rank:1},'rank',-1)>0);
});
test('displayed trends sort in market order, with withheld trends last in both directions',()=>{
 const rows=[5,1,3,4,2,0].map(trendScore=>P.assess({...row,trendScore},{},20000,now));
 rows.push(P.assess({...row,cnt7:1},{},20000,now));
 for(const dir of [1,-1]) {
  const values=[...rows].sort((a,b)=>P.compareRows(a,b,'trendOrder',dir)).map(a=>a.trendOrder);
  assert.deepEqual(values,dir===1?[1,2,3,4,5,null,null]:[5,4,3,2,1,null,null]);
 }
});
test('recommendations distinguish real cost, targets, falling markets, losses and budget',()=>{
 const score=(patch={},settings={},cost=20000)=>P.assess({...row,...patch},settings,cost,now).recommendationScore;
 assert.equal(score(),5);
 assert.equal(score({}, {}, null),4);
 assert.equal(score({trendScore:3}),4);
 assert.equal(score({}, {}, 25000),3);
 assert.equal(score({trendScore:1}),2);
 assert.equal(score({}, {}, 30000),1);
 assert.equal(score({}, {budget:19000}),1);
 assert.equal(score({last_tx:'2026-10-14 07:00'}),4);
 for(const patch of [{cnt7:1},{identityUncertain:true},{last_tx:null},{trendScore:0},{med7:null}]) assert.equal(score(patch),null);
});
test('recommendations recalculate with settings and stay sortable with pending ratings last',()=>{
 const a=P.assess(row,{},20000,now), b=P.assess(row,{targetProfit:10000},20000,now);
 assert.equal(a.recommendationScore,5);assert.equal(b.recommendationScore,3);
 for(const dir of [1,-1]) assert.ok(P.compareRows({recommendationScore:null},b,'recommendationScore',dir)>0);
});
test('market search links encode the keyword and drop bracket marks', () => {
 const links = P.marketSearches('構築デッキ「メガゲンガー 230/193」');
 assert.deepEqual(links.map(m => m.label), ['メルカリ','Yahoo!フリマ','ヤフオク']);
 for (const m of links) assert.ok(m.url.endsWith(encodeURIComponent('構築デッキ メガゲンガー 230/193')));
 assert.deepEqual(P.marketSearches('  '), []);
});
test('saved settings still on an old default SNKRDUNK fee move to the new default; chosen fees are kept',()=>{
 assert.equal(P.defaults.fee,8); assert.equal(P.venueFees.snkr.fee,8);
 assert.equal(P.migrate({venue:'snkr',fee:9.3,targetProfit:5000}).fee,8); assert.equal(P.migrate({venue:'snkr',fee:9.5}).fee,8);
 assert.equal(P.migrate({venue:'snkr',fee:9.3,targetProfit:5000}).targetProfit,5000);
 assert.equal(P.migrate({venue:'snkr',fee:7}).fee,7); assert.equal(P.migrate({venue:'mercari',fee:10}).fee,10); assert.equal(P.migrate({venue:'custom',fee:9.5}).fee,9.5);
 assert.equal(P.migrate(null),null);
});
test('a cost that meets the profit goal is not called a pass when only the trend is unknown',()=>{
  const now=Date.parse('2026-12-26T00:00:00+09:00'), row={med7:40000,mn7:30000,cnt7:20,last_tx:'2026-12-25 12:00'};
  assert.equal(P.assess({...row,trendScore:0},{},15000,now).label,'利益は達成・相場は未確認');
  assert.equal(P.assess({...row,trendScore:1},{},15000,now).label,'利益は達成・下落に注意');
  assert.equal(P.assess({...row,trendScore:0},{},36500,now).label,'見送り');
});
