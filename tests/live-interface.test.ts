import { capitalInsights } from '../lib/capital-insights';
import { normalizeRow } from '../lib/balta-model';
import test from 'node:test';
import assert from 'node:assert/strict';
import { motionLevel, liveSession, freshMarketRecord, nextMarketOpen, flowParticleCount, researchMotionState } from '../lib/live-interface';
import type { AiRun } from '../lib/balta-ai-dashboard';
const at = (time: string, date = '2026-12-08') => Date.parse(`${date}T${time}+09:00`);

test('motion preferences respect reduced motion and mobile limits', () => {
  assert.equal(motionLevel(null, false, false), 'HIGH');
  assert.equal(motionLevel(null, false, true), 'LOW');
  assert.equal(motionLevel('HIGH', false, true), 'LOW');
  assert.equal(motionLevel('HIGH', true, false), 'OFF');
  assert.equal(motionLevel('OFF', false, false), 'OFF');
  assert.equal(motionLevel('LOW', false, false), 'LOW');
});
test('themes follow KRX sessions, weekends, holidays and KST', () => {
  assert.equal(liveSession(at('08:59:59')).theme, 'preopen');
  assert.equal(liveSession(at('09:00:00')).theme, 'regular');
  assert.equal(liveSession(at('15:30:00')).theme, 'after');
  assert.equal(liveSession(at('20:00:00')).theme, 'closed');
  assert.equal(liveSession(at('10:00:00', '2026-12-12')).theme, 'closed');
  assert.equal(liveSession(at('10:00:00', '2026-12-25')).theme, 'closed');
  assert.equal(liveSession(at('10:00:00'), ['2026-12-08']).theme, 'closed');
  assert.equal(liveSession(at('07:00:00')).lighting, 'morning');
  assert.equal(liveSession(at('23:00:00')).lighting, 'night');
});
test('live decorations reject stale, future, previous-day and closed-market records', () => {
  assert.equal(freshMarketRecord('2026-12-08', '10:00', at('10:04:59')), true);
  assert.equal(freshMarketRecord('2026-12-08', '10:00', at('10:05:01')), false);
  assert.equal(freshMarketRecord('2026-12-08', '10:01', at('10:00:00')), false);
  assert.equal(freshMarketRecord('2026-12-07', '10:00', at('10:00:00')), false);
  assert.equal(freshMarketRecord('2026-12-08', '15:29', at('15:30:00')), false);
  assert.equal(freshMarketRecord('2026-12-08', '10:00', at('10:00:00'), ['2026-12-08']), false);
  assert.equal(freshMarketRecord('bad', '10:00', at('10:00:00')), false);
});
test('countdown skips closures and never guesses an unmaintained annual calendar', () => {
  assert.equal(nextMarketOpen(at('08:30:00')), at('09:00:00'));
  assert.equal(nextMarketOpen(at('16:00:00', '2026-12-11')), at('09:00:00', '2026-12-14'));
  assert.equal(nextMarketOpen(at('08:30:00'), ['2026-12-08']), at('09:00:00', '2026-12-09'));
  assert.equal(nextMarketOpen(at('09:00:00', '2026-12-31')), at('09:00:00', '2027-01-04'));
  assert.equal(nextMarketOpen(at('09:00:00', '2027-12-31')), null);
});
test('capital flow needs real nonzero data and uses at most one particle per lane on LOW', () => {
  assert.equal(flowParticleCount(null, 'HIGH'), 0);
  assert.equal(flowParticleCount(0, 'HIGH'), 0);
  assert.equal(flowParticleCount(Infinity, 'HIGH'), 0);
  assert.equal(flowParticleCount(10_000, 'LOW'), 1);
  assert.equal(flowParticleCount(0, 'LOW'), 0);
  assert.equal(flowParticleCount(10_000, 'OFF'), 0);
  assert.equal(flowParticleCount(10 ** 20, 'HIGH'), 7);
  assert.equal(flowParticleCount(-1000, 'HIGH'), flowParticleCount(1000, 'HIGH'));
});
test('AI motion requires an actual fresh start record and separates loading, failure and completion', () => {
  const run: AiRun = { trade_date: '2026-12-08', phase: 'morning', executed_at: new Date(at('08:30:00')).toISOString(), result: 'incomplete', details: { reason: 'EXECUTION_STARTED' } };
  assert.equal(researchMotionState([], at('08:31:00')), 'waiting');
  assert.equal(researchMotionState([run], at('08:31:00'), true), 'loading');
  assert.equal(researchMotionState([run], at('08:31:00')), 'scanning');
  assert.equal(researchMotionState([{ ...run, phase: 'close' }], at('08:31:00')), 'verifying');
  assert.equal(researchMotionState([run], at('08:41:00')), 'unknown');
  assert.equal(researchMotionState([run], at('08:29:00')), 'unknown');
  assert.equal(researchMotionState([{ ...run, details: { reason: 'SOURCE_FAILED' } }], at('08:31:00')), 'partial');
  assert.equal(researchMotionState([{ ...run, result: 'complete' }], at('08:31:00')), 'complete');
  assert.equal(researchMotionState([run], at('08:31:00'), false, true), 'unknown');
});

const flowMinute = (minute: number, foreign: number | null, inst=-2598, date='2026-12-08') => ({
  ...normalizeRow({time:'10:'+String(minute).padStart(2,'0')},date),
  date, time:'10:'+String(minute).padStart(2,'0'), minute:600+minute, session:'REGULAR' as const,
  flowSource:'LIVE', foreignFlow:foreign, instFlow:inst, indivFlow:4629,
});
test('flow summary separates cumulative side from a positive five-minute change', () => {
  const rows=[flowMinute(20,-6026,-3000),flowMinute(25,-6026)];
  const data=capitalInsights(rows,'combined');
  assert.equal(data.summary,'외국인·기관 동반 순매도, 개인 순매수');
  assert.equal(data.lanes[1].delta,402);
  assert.deepEqual(data.lanes[1].points,[-3000,null,null,null,null,-2598]);
  assert.equal(data.lanes[1].crossing,null);
});
test('zero crossings require consecutive known samples and remember the previous nonzero side', () => {
  const before=[flowMinute(20,-2),flowMinute(21,0),flowMinute(22,0),flowMinute(23,4)];
  assert.deepEqual(capitalInsights(before,'combined').lanes[0].crossing,{time:'10:23',minute:623,side:'순매수'});
  assert.equal(capitalInsights([before[0],before[3]],'combined').lanes[0].crossing,null);
  assert.equal(capitalInsights([before[0],flowMinute(21,null),flowMinute(22,2)],'combined').lanes[0].crossing,null);
  assert.equal(capitalInsights([before[0],{...flowMinute(21,8),flowSource:'FALLBACK'},flowMinute(22,2)],'combined').lanes[0].crossing,null);
  assert.equal(capitalInsights([flowMinute(20,1),flowMinute(21,0),flowMinute(22,2)],'combined').lanes[0].crossing,null);
});
test('five-minute detail respects selected market, date, session and unavailable endpoints', () => {
  const rows=[flowMinute(20,-30),flowMinute(25,12)];
  assert.equal(capitalInsights(rows,'kospi').lanes[0].delta,null);
  const marketRows=rows.map(r=>({...r,marketFlows:{kospi:{source:'LIVE',foreign:3,institution:0,individual:-3},kosdaq:{source:'EMPTY',foreign:null,institution:null,individual:null}}}));
  assert.equal(capitalInsights(marketRows,'kospi').lanes[0].delta,0);
  assert.equal(capitalInsights([rows[0],flowMinute(25,12,-15,'2026-12-09')],'combined').lanes[0].delta,null);
  assert.equal(capitalInsights([rows[0],{...rows[1],session:'KRX_AFTER_MARKET'}],'combined').lanes[0].delta,null);
  assert.equal(capitalInsights([{...rows[0],flowSource:'FALLBACK'},rows[1]],'combined').lanes[0].delta,null);
  assert.equal(capitalInsights([],'combined').summary,'수급 기록 대기');
});
