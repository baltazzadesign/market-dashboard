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
  assert.equal(nextMarketOpen(at('09:00:00', '2026-12-31')), null);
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
