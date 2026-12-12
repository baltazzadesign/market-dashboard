import test from 'node:test';
import assert from 'node:assert/strict';
import { mosaic, smartFlows, rotation, phases, anomalies, narration } from '../lib/atlas';
import { advance, emptyWallet, afterClose, paper, reliability, strategyTrend } from '../lib/practice';
import { normalizeRow } from '../lib/balta-model';
import type { FlowHistoryDay } from '../lib/investor-flow-history';
import type { AiResearchPayload } from '../lib/balta-ai-dashboard';
import { layoutOf } from '../lib/desk';

test('map partitions the available area without negative and missing trades', () => {
  const values = [75, 0, 10, -1, 5, 10, NaN],
    boxes = mosaic(values, 100, 100);
  assert.equal(boxes.length, 4);
  for (const b of boxes) {
    assert.ok(Math.abs(b.w * b.h - values[b.index] * 100) < 1e-6);
    for (const c of boxes)
      if (b !== c) assert.ok(b.x + b.w <= c.x || c.x + c.w <= b.x || b.y + b.h <= c.y || c.y + c.h <= b.y);
  }
});
const sample = (code: string) => ({ code, name: code, rate: 1, volume: 2, turnover: 500, strength: null });
test('rank stages include departures without bridging a missing sample', () => {
  const a = { minute: 545, stocks: ['a', 'b', 'c', 'd'].map(sample) },
    b = { minute: 550, stocks: ['d', 'b', 'e', 'a'].map(sample) };
  assert.deepEqual(
    phases([a, b]).map((x) => x.phase),
    ['부상', '강세', '부상', '둔화', '이탈'],
  );
  assert.deepEqual(phases([a, { ...b, minute: 555 }]), []);
});
function sector(time: string, t: number) {
  return {
    time,
    market: 'kospi',
    sectors: [
      { code: '0008', name: '화학', change: 1, market: 'kospi' as const, price: 20, turnoverRaw: t },
      { code: '5000', name: '인버스', change: 12, market: 'kospi' as const, price: 250, turnoverRaw: 5000 },
    ],
  };
}
test('industry interval excludes inverse indices and cumulative reset', () => {
  const cols = rotation([sector('09:05', 10), sector('09:10', 40), sector('09:15', 1), sector('09:45', 30)]);
  assert.equal(cols[1].rows[0].amount, 30);
  assert.equal(cols[1].rows.length, 1);
  assert.equal(cols[2].rows.length, 0);
  assert.equal(cols[3].from, undefined);
});
const day = (date: string, a: number | null, b: number): FlowHistoryDay => ({
  version: 1,
  date,
  calendar: [],
  stocks: { '000001': { name: 'S', market: 'kospi', net: [0, a, b] } },
});
test('flow reversal and divergence require both dates and prices', () => {
  const rows = [day('2026-12-09', 5, 1), day('2026-12-08', 1, -4), day('2026-12-07', null, 1)];
  const [v] = smartFlows(
    rows,
    rows.map((r, i) => ({ trade_date: r.date, stock_code: '000001', close: 100 + i })),
  );
  assert.ok(v.pivot && v.divergence);
  assert.equal(v.fr, 2);
  assert.equal(v.ir, 1);
  assert.equal(smartFlows(rows, [])[0].divergence, false);
  assert.equal(smartFlows([rows[0], rows[2]], [])[0].pivot, false);
});
const snap = (time: string, up: number, foreign: number) =>
  normalizeRow(
    {
      time,
      up,
      down: 100 - up,
      flat: 0,
      kospi: 5000,
      foreignflow: foreign,
      instflow: 4,
      marketstate: 'FLOW_LIVE|BREADTH_LIVE',
    },
    '2026-12-11',
  );
test('only verified 5-minute changes become events', () => {
  const a = snap('11:00', 12, -1),
    b = snap('11:05', 35, 3);
  assert.match(anomalies([a, b])[0].message, /순매수 전환/);
  assert.deepEqual(anomalies([a, { ...b, flowSource: 'EMPTY', breadthSource: 'EMPTY' }]), []);
  assert.match(narration([a]), /기다립니다/);
});
test('new dock destinations survive validation', () => {
  const dock = ['/atlas', '/practice', '/close', '/flow', '/monitor'];
  assert.deepEqual(layoutOf({ dock }).dock, dock);
});
const bar = (date: string, open: number, close: number) => ({
  date,
  open,
  close,
  high: close,
  low: open,
  volume: 300,
});
test('blind fills use next open and never borrow cash or short', () => {
  const bought = advance(emptyWallet, bar('t1', 300, 900), '매수');
  assert.equal(bought.shares, 33333);
  assert.equal(bought.cash, 100);
  assert.equal(advance(bought, bar('t2', 100, 100), '매수'), bought);
  assert.equal(advance(emptyWallet, bar('t1', 300, 900), '매도'), emptyWallet);
  const sold = advance(bought, bar('t2', 400, 900), '매도');
  assert.equal(sold.cash, 13333300);
  assert.equal(sold.shares, 0);
});
test('trade review does not invent absent future prices', () => {
  const r = afterClose([bar('t1', 100, 102), bar('t2', 100, 120)], 't1', 100);
  assert.deepEqual(
    r.map((x) => (x.rate == null ? null : Math.round(x.rate))),
    [20, null, null],
  );
});
test('small samples and reliability boundaries', () => {
  assert.equal(reliability(1, 0), null);
  assert.equal(reliability(4, 3), null);
  assert.ok(reliability(10, 10)![0] < 80);
  assert.equal(strategyTrend([]), null);
  assert.equal(
    strategyTrend(Array.from({ length: 10 }, (_, i) => ({ day: String(i), rate: i < 5 ? 1 : -1 })))!.delta,
    -2,
  );
});
const plan = { strategy: 'FLOW_V1' as const, cash: 10000, limit: 3, start: '2026-12-01', cost: 1 };
const signal = {
  source_date: '2026-12-03',
  trade_date: '2026-12-04',
  strategy: plan.strategy,
  picks: [{ code: '000001', name: 'A' }],
  generated_at: '2026-12-04T08:55:00+09:00',
};
const outcome = {
  stock_code: '000001',
  strategy: plan.strategy,
  horizon: 0,
  trade_date: signal.trade_date,
  entry_date: signal.trade_date,
  exit_date: signal.trade_date,
  entry_open: 100,
  exit_close: 110,
};
const model = (s = signal, done = true) =>
  paper(
    { signals: [s], outcomes: done ? [outcome] : [], asOf: '2026-12-11' } as unknown as AiResearchPayload,
    plan,
  );
test('pre-open entries deduct fees once and reject late picks', () => {
  assert.equal(model().balance, 10900);
  assert.equal(model({ ...signal, generated_at: '2026-12-04T09:00:00+09:00' }).days.length, 0);
});
test('unresolved outcomes suspend the whole settlement', () => {
  const result = model({ ...signal, picks: [...signal.picks, { code: '000002', name: 'B' }] });
  assert.equal(result.days[0].pnl, null);
  assert.equal(result.balance, plan.cash);
});
