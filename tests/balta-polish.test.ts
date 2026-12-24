import {test} from 'node:test';
import assert from 'node:assert/strict';
import {entries, validScreens, type Row, type Saved} from '../lib/smart-money';
import {pricePass, emptyPrice, type Stats} from '../lib/price-filter';
import {journalLink, signalDraft} from '../lib/journal-link';
import {changeNote,evaluationState} from '../lib/balta-display';
import {assess} from '../lib/intraday';
import {pollingInterval, shareable, singleFlight} from '../lib/terminal-cache';
import {mergeDays} from '../scripts/ranking-recovery';
import {retryIO} from '../scripts/collector-retry';

const row:Row={code:'005930',name:'테스트',market:'kospi',score:50,foreign:100,institution:0,pension:2,retail:-1,combined:100,fr:3,ir:0,both:0,today:10,delta:20,parts:[],trail:[]};
const s:Saved={name:'하락',alert:true,market:'all',mode:'AND',rules:[{field:'score',op:'gte',value:40}],push:true};
const p={...emptyPrice,cap:'10000',rate:'-3',ratio:'60'};
const stats:Stats={cap:10000,rate:-2.999999999999999,ratio:60,volume:100,price:9100,ma5:100,ma20:105,gap:-5};
test('existing saved screens remain valid, malformed filters are rejected',()=>{
  assert.ok(validScreens([s]));
  assert.ok(validScreens([{...s,price:p}]));
  for (const bad of [null,{},emptyPrice,{...p,cap:'-1'},{...p,ratio:'NaN'},{...p,gap:'1e999'},{...p,extra:1}])
    assert.equal(validScreens([{...s,price:bad}]),false);
});
test('zero and missing market cap are distinct, price and volume limits are inclusive',()=>{
  assert.equal(pricePass(p,stats),true);
  assert.equal(pricePass(p,{...stats,cap:null}),null);
  assert.equal(pricePass(p,{...stats,cap:0}),false);
  assert.equal(pricePass(p,{...stats,ratio:60.001}),false);
  assert.equal(pricePass({...p,above:true},stats),false);
});
test('price crossover counts even when flow persists, no duplicate on the next day',()=>{
  const f={...s,price:p};
  assert.equal(entries([row],[row],[f],new Map([[row.code,[stats,{...stats,ratio:61}]]]))[0].count,1);
  assert.equal(entries([row],[row],[f],new Map([[row.code,[stats,stats]]]))[0].count,0);
  assert.equal(entries([row],[row],[f])[0].missing,1);
  assert.equal(entries([row],[row],[f],new Map([[row.code,[stats,null]]]))[0].count,0);
  assert.equal(entries([row],[{...row,score:30}],[f],new Map([[row.code,[stats,null]]]))[0].count,1);
  assert.equal(entries([row],[{...row,score:30}],[s])[0].count,1);
  assert.equal(entries([row],[],[f])[0].count,0);
});
test('draft has signal time and price, manual recording and invalid input do not invent either',()=>{
  const link=journalLink(row,{date:'2026-12-18',minute:612,price:80000});
  const q=new URL(link,'https://example.org').searchParams;
  assert.equal(signalDraft(q,'2026-12-22').entry,80000);
  assert.equal(signalDraft(q,'2026-12-22').minute,612);
  assert.deepEqual(signalDraft(q,'2026-12-17'),{});
  q.set('minute','NaN');
  assert.deepEqual(signalDraft(q,'2026-12-22'),{});
  assert.deepEqual(signalDraft(new URLSearchParams(),'2026-12-22'),{});
});
test('nine votes distinguish missing from failed without changing the buy rule',()=>{
  const v=assess([],{foreign:null,institution:0,personal:null,program:0,bid:4,ask:2,strength:110},
    {fresh:true,score:60,regime:'중립'},600);
  assert.equal(v.checks.length,9);
  assert.equal(v.checks[2].passed,null);assert.equal(v.checks[3].passed,false);
  assert.equal(v.checks[4].passed,true);assert.equal(v.candidate,false);
});
test('an incomplete run is never inferred from a future or closed session',()=>{
  const n=new Date('2026-12-21T16:00:00+09:00');
  assert.equal(evaluationState('2026-12-18',1,n,['2026-12-21'],[]).label,'대기');
  assert.equal(evaluationState('2026-12-18',1,n,[],[]).label,'미확인');
  assert.match(evaluationState('2026-12-18',1,n,[],[{phase:'close',result:'incomplete',trade_date:'2026-12-21',executed_at:'',details:{}}]).why,/미완료/);
  assert.match(changeNote(null,1,'전년'),/부족/);assert.match(changeNote(0,0,'전년'),/동일/);
});
test('closed-market pacing does not throttle night futures or leak personal settings',async()=>{
  const now=new Date('2026-12-20T20:00:00+09:00');
  assert.equal(pollingInterval('/api/market/ranking?sort=volume',60000,[],now),900000);
  assert.equal(pollingInterval('/api/market/futures?product=K200',10000,[],now),10000);
  assert.equal(shareable('/api/desk?view=journal'),false);
  assert.equal(shareable('/api/desk/smart-money?view=alerts'),false);
  const join=singleFlight<number>();let hits=0;
  const load=async()=>++hits;
  assert.deepEqual(await Promise.all([join('same',load),join('same',load)]),[1,1]);
  assert.equal(await join('same',load),2);
});
test('collector retries transient errors only and keeps verified zeros on partial responses',async()=>{
  let runs=0;
  const value=await retryIO('fixture',async()=>{if(!runs++)throw Error('fetch failed');return 42},()=>false,[0],async()=>{});
  assert.equal(value,42);assert.equal(runs,2);
  await assert.rejects(retryIO('fixture',async()=>{runs++;throw Error('invalid record')},()=>false,[0]),/invalid record/);
  assert.equal(runs,3);
  const d='2026-12-16';
  const out=mergeDays({code:row.code,days:[{date:d,net:[0,43,null]}]},{code:row.code,days:[{date:d,net:[null,null,0]}]},[d]);
  assert.deepEqual(out.days[0].net.slice(0,4),[0,43,0,null]);
});
