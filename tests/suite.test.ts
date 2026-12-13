import test from 'node:test';
import assert from 'node:assert/strict';
import {
  basis,
  joined,
  risk,
  neighbours5,
  blackbox,
  cost,
  pressure,
  quoteStats,
  phaseAt,
} from '../lib/command';
import { tradingDays, presets, validScreens } from '../lib/smart-money';
import { minuteLabel, normalizeRow, type MarketRow } from '../lib/balta-model';
import type { PlotBar, FutureQuote } from '../lib/futures-model';
import type { StockFlowRow } from '../lib/stock-flow-model';
import { schedule } from '../lib/economic-events';
import { projection, trackApi, usage } from '../lib/usage';
import { pushNow } from '../lib/desk-signals';
import { defaultRules } from '../lib/desk';
const date = '2026-12-11';
const rows = Array.from(
  { length: 51 },
  (_, k) =>
    ({
      ...normalizeRow({ time: minuteLabel(540 + k) }, date),
      date,
      minute: 540 + k,
      time: minuteLabel(540 + k),
      session: 'REGULAR',
      up: 50,
      down: 50,
      flat: 0,
      upRatio: 0.5,
      breadthSource: 'LIVE',
      flowSource: 'LIVE',
      foreignFlow: 100,
      instFlow: 30,
      kospi: 2000,
      kosdaq: 900,
      signals: [],
    }) as MarketRow,
);
test('basis uses only official day values, including zero', () => {
  const q = { session: 'DAY', price: 400, basis: 0 } as FutureQuote;
  assert.equal(basis(q)?.premium, 0);
  assert.equal(basis({ ...q, basis: 2 })?.spot, 398);
  assert.equal(basis({ ...q, basis: null }), null);
  assert.equal(basis({ ...q, session: 'NIGHT' }), null);
});
test('join exact KST dates and confirmed minutes only', () => {
  const bars = ['11', '10', '11', '11'].map(
    (d, i) =>
      ({
        timestamp: '2026-12-' + d + 'T00:0' + i + ':00Z',
        session: i === 2 ? 'NIGHT' : 'DAY',
        partial: i === 3,
        close: 300,
      }) as PlotBar,
  );
  assert.deepEqual(
    joined(rows.slice(0, 4), bars).map((x) => x.future),
    [300, null, null, null],
  );
});
test('insufficient risk coverage and gaps fail closed', () => {
  assert.equal(risk(rows, null, null).score, 0);
  assert.equal(risk(rows.slice(-4), 0, -1).score, null);
  assert.equal(
    risk(
      rows.filter((x) => x.minute !== 589),
      0,
      0,
    ).score,
    null,
  );
  assert.equal(
    risk(
      rows.map((x) => ({ ...x, breadthSource: 'MISSING' })),
      0,
      0,
    ).score,
    null,
  );
  const weak = rows.map((r, i) =>
    i === 50 ? { ...r, foreignFlow: -1000, up: 10, down: 90, kospi: 1900 } : r,
  );
  assert.equal(risk(weak, 2, -1).score, 100);
});
test('similarity uses only completed disjoint blocks and never manufactures sparse outcomes', () => {
  assert.equal(neighbours5(rows.slice(0, 20)), null);
  assert.equal(neighbours5(rows)?.mean, 0);
  assert.ok(neighbours5(rows)!.count >= 3);
  assert.equal(neighbours5(rows.map((x) => ({ ...x, foreignFlow: null }))), null);
});
test('record opposing moves with a replay minute', () => {
  const weak = rows.map((r, i) => (i === 50 ? { ...r, up: 20, down: 80, kospi: 2010 } : r));
  assert.ok(blackbox(weak, []).some((x) => x.label === '상승 쏠림' && x.minute === 590));
});
test('net cost ignores sales and implied prices outside daily range', () => {
  const row = (q: number, m: number) =>
    ({ money: { foreign: m }, quantity: { foreign: q }, low: 9000, high: 12000 }) as StockFlowRow;
  const result = cost([row(10000, 1), row(-500, -1), row(1, 2), row(10000, 1.1)], 'foreign');
  assert.equal(result.count, 2);
  assert.equal(result.missing, 1);
  assert.equal(result.price, 10500);
});
test('loan and short data retain separate observation dates and true zeros', () => {
  const v = pressure(
    [{ stck_bsop_date: '20261211', ssts_cntg_qty: '0', ssts_vol_rlim: '0' }],
    [{ bsop_date: '20261210', rmnd_stcn: '1,250', prdy_rmnd_vrss: '-10' }],
  );
  assert.equal(v.short[0].ratio, 0);
  assert.equal(v.loans[0].qty, 1250);
  assert.equal(v.loans[0].date, '2026-12-10');
});
test('trailing volume excludes the current bar, MA includes it, missing sessions block evaluation', () => {
  const data = tradingDays(date).map((d, i) => ({ date: d, volume: i ? 100 : 60, close: i ? 100 : 105 }));
  const s = quoteStats(date, data, 1e8)!;
  assert.equal(s.ratio, 60);
  assert.equal(s.cap, 105);
  assert.equal(s.ma5, 101);
  assert.equal(s.ma20, 100.25);
  assert.equal(quoteStats(date, data.slice(0, 20), 1000), null);
});
test('session switches over weekend and pre-open', () => {
  assert.equal(phaseAt('2026-12-12', 60), '야간선물');
  assert.equal(phaseAt('2026-12-13', 60), '휴장');
  assert.equal(phaseAt('2026-12-14', 480), '장전');
});
test('scheduled events and expiry roll back', () => {
  const events = schedule(['2027-01-14']);
  assert.equal(events.length, 40);
  assert.ok(events.some((e) => e.source === 'KRX' && e.date === '2027-01-13'));
  assert.equal(events.filter((e) => e.source === 'BLS').length, 12);
});
test('screen push opt-in requires on-screen alerts and respects quiet hours and priority', () => {
  const s = { ...presets[1], name: 'test', push: true };
  assert.equal(validScreens([{ ...s, alert: false }]), false);
  assert.equal(validScreens([{ ...s, alert: true }]), true);
  const r = { ...defaultRules, enabled: true },
    notice = { id: 'screen', stamp: '', title: '', href: '/alerts' };
  assert.ok(pushNow({ ...r, priority: 'stock' }, notice, 545));
  assert.equal(pushNow({ ...r, priority: 'price' }, notice, 545), false);
  assert.equal(pushNow({ ...r, quiet: { start: '09:00', end: '10:00' } }, notice, 545), false);
});
test('capacity uses elapsed days and API tracking does not retain parameters', () => {
  const data = [
    { day: '2026-12-10', db_bytes: 450e6 },
    { day: '2026-12-05', db_bytes: 400e6 },
  ];
  assert.equal(projection(data, 500)?.remaining, 5);
  assert.equal(projection(data.slice(0, 1), 500), null);
  trackApi('/api/desk/equity?code=005930', 100, 200);
  trackApi('/api/desk/equity', 200, 500);
  assert.equal(usage().length, 1);
  assert.equal(usage()[0].errors, 1);
});
