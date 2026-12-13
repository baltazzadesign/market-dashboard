import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detailScore,
  entries,
  matches,
  presets,
  rank,
  tradingDays,
  validScreens,
  type Detail,
} from '../lib/smart-money';
import type { FlowHistoryDay } from '../lib/investor-flow-history';

const dates = tradingDays('2026-12-11');
function sample(): FlowHistoryDay[] {
  return dates
    .slice(0, 6)
    .map((date) => ({
      date,
      version: 1,
      calendar: dates,
      stocks: { '005930': { name: '예시', market: 'kospi', net: [2, 5, 4, null, null, null, -9] } },
    }));
}
const row = rank(dates, sample())[0];
test('full streaks earn 60 and pension is not double counted', () => {
  assert.equal(row.score, 60);
  assert.deepEqual(row.parts, [25, 20, 15]);
  assert.equal(row.combined, 45);
  assert.equal(row.fr, 5);
  assert.equal(row.both, 5);
  assert.equal(row.pension, 10);
});
test('missing dates and missing observations never bridge a streak', () => {
  const days = sample();
  days[1].stocks['005930'].net[0] = null;
  assert.deepEqual(rank(dates, days), []);
  assert.deepEqual(
    rank(
      dates,
      sample().filter((_, i) => i !== 2),
    ),
    [],
  );
  assert.equal(tradingDays('2026-12-28')[1], '2026-12-24');
  assert.equal(tradingDays('2026-12-11', ['2026-12-10'])[1], '2026-12-09');
});
test('observed zero ends a run and negative flows earn no points', () => {
  const days = sample();
  days[1].stocks['005930'].net[1] = 0;
  days[2].stocks['005930'].net[2] = -30;
  const result = rank(dates, days)[0];
  assert.equal(result.fr, 1);
  assert.equal(result.parts[1], 0);
  assert.equal(result.delta, 5);
  assert.ok(!matches(result, presets[1]));
});
test('AND and OR respect market and numeric boundaries', () => {
  const screen = {
    ...presets[1],
    rules: [
      { field: 'score' as const, op: 'gte' as const, value: 60 },
      { field: 'retail' as const, op: 'lte' as const, value: -50 },
    ],
  };
  assert.equal(matches(row, screen), false);
  assert.ok(matches(row, { ...screen, mode: 'OR' }));
  assert.equal(matches(row, { ...screen, mode: 'OR', market: 'kosdaq' }), false);
  assert.ok(matches(row, presets[2]));
});
const saved = { ...presets[1], name: '동반', alert: true };
test('saved screen validation bounds and rejects malformed rules', () => {
  assert.ok(validScreens([saved]));
  assert.ok(validScreens([]));
  for (const rules of [
    [],
    Array(9).fill(saved.rules[0]),
    [null],
    [{ field: 'constructor', op: 'lte', value: 4 }],
    [{ field: 'fr', op: 'gte', value: NaN }],
  ]) {
    assert.equal(validScreens([{ ...saved, rules }]), false);
  }
  assert.equal(validScreens([saved, saved]), false);
  assert.equal(validScreens([null]), false);
});
test('only report fresh crossings with an observed previous window', () => {
  assert.equal(entries([row], [], [saved])[0].count, 0);
  assert.equal(entries([row], [row], [saved])[0].count, 0);
  assert.equal(entries([row], [{ ...row, fr: 0 }], [saved])[0].count, 1);
  assert.deepEqual(entries([row], [], [{ ...saved, alert: false }]), []);
});
test('detail aligns 5 returns and 20 prior sessions, excludes newer data and requires benchmark', () => {
  const detail: Detail = {
    date: dates[0],
    days: dates,
    total: 1,
    benchmark: { kospi: 1, kosdaq: null },
    row,
  };
  const bars = dates.map((date, i) => ({
    date,
    open: 100,
    low: 99,
    high: 110,
    close: i ? 100 : 102,
    volume: i ? 100 : 60,
  }));
  const result = detailScore(detail, [...bars, { ...bars[0], date: '2026-12-14', close: 500 }])!;
  assert.equal(result.volume, 60);
  assert.ok(Math.abs(result.relative! - 1) < 1e-8);
  assert.ok(result.total! <= 100 && result.total! > 60);
  assert.equal(detailScore(detail, bars.slice(0, 20)), null);
  assert.equal(detailScore({ ...detail, benchmark: { kospi: null, kosdaq: 0 } }, bars)?.total, null);
  bars[5].volume = 0;
  assert.equal(detailScore(detail, bars), null);
});
