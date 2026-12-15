import test from 'node:test';
import assert from 'node:assert/strict';
import {buckets,cashLinks,correlation,flowIntervals,heartbeat,miniOHLC,sessionProgress} from '../lib/visuals';
import type {MarketRow} from '../lib/balta-model';

const row=(minute:number)=>({date:'2026-12-15',minute,session:'REGULAR',flowSource:'LIVE',breadthSource:'LIVE',foreignFlow:minute,instFlow:minute,indivFlow:-2*minute,kospi:minute,upRatio:.6} as MarketRow);
test('정규장 이외와 누락 구간을 보간하지 않는다',()=>{
  const ticks=flowIntervals([row(540),row(545),{...row(550),flowSource:'FALLBACK'},row(555),row(960)],5);
  assert.deepEqual(ticks.map(t=>t.values[0]),[5,null,null]);
  assert.deepEqual(heartbeat([row(540),row(542)])[1].values,[null,null,null]);
  assert.equal(heartbeat([row(540),row(541)])[0].values[2],2);
});
test('수익률 구간과 비용 반영 후 0% 경계',()=>{
  assert.deepEqual(buckets([null,-6,-5,-3,-1,0,1,3,5,NaN]).map(b=>b.count),Array(8).fill(1));
});
test('기간을 일치시키고 표본이 부족하거나 종가가 일정하면 공란',()=>{
  const a=Array.from({length:15},(_,i)=>({date:String(11+i),close:i*i+1}));
  assert.equal(correlation(a,a).value,1);
  assert.equal(correlation(a,a.filter((_,i)=>i!==3)).n,12);
  assert.equal(correlation(a,a.slice(0,10)).value,null);
  assert.equal(correlation(a,a.map(x=>({...x,close:1}))).value,null);
});
test('현금흐름 합계 보전과 미수집 처리',()=>{
  for(const values of [[100,-20,-10],[-100,-20,10],[0,0,0]]){
    const [a,b]=cashLinks(values)!;
    assert.equal([...a,...b].reduce((sum,r)=>sum+r.v,0),0);
  }
  assert.equal(cashLinks([2,null,-3]),null);
});
test('요약 캔들과 마감 시간',()=>{
  assert.deepEqual(miniOHLC([3,1,4,2,3,2,null]),[{open:3,low:1,high:4,close:2},null]);
  assert.equal(sessionProgress('09:00').percent,0);
  assert.equal(sessionProgress('12:15').percent,50);
  assert.equal(sessionProgress('15:30').remaining,0);
});
