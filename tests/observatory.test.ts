import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unusual, leaders, neighbours, heat, radarEvents, type Frame } from '../lib/radar';
import { baseFilter, drawdown, evaluateFilter, reviewMonth, compareStock } from '../lib/strategy-report';
import { defaults, validOptions, seasonOn } from '../lib/desk-options';
import { sheetPDF } from '../lib/report-pdf';
import { normalizeRow } from '../lib/balta-model';
import type { AiResearchPayload } from '../lib/balta-ai-dashboard';
import type { Ticket } from '../lib/desk';
import type { StockFlowRow } from '../lib/stock-flow-model';
const frames: Frame[] = Array.from({ length: 5 }, (_, i) => ({
  minute: 705 + i * 5,
  stocks: [
    {
      code: '005930',
      name: 'A',
      volume: 10 * i + (i === 4 ? 20 : 0),
      strength: i === 4 ? 121 : 100,
      turnover: 100 * i,
      rate: 1,
    },
  ],
}));
test('afternoon subtracts noon and never treats missing codes as zero', () => {
  const data = structuredClone(frames);
  data[4].stocks.push({ ...data[4].stocks[0], code: '000005' });
  assert.deepEqual(
    leaders(data).pm.map((s) => s.turnover),
    [100],
  );
  assert.equal(leaders(data.filter((f) => f.minute !== 720)).pm.length, 0);
});
test('surges use incremental volume and require regular cadence', () => {
  const [x] = unusual(frames);
  assert.deepEqual([x.hot, x.v, x.d, x.t], [true, 3, 21, 1]);
  assert.equal(unusual(frames.slice(1))[0].v, null);
  const missing = structuredClone(frames);
  missing[4].minute += 5;
  assert.equal(unusual(missing)[0].hot, false);
});
test('missing samples and reset counters are not unusual trades', () => {
  const data = structuredClone(frames);
  data[4].stocks[0].volume = 0;
  data[4].stocks[0].strength = null;
  assert.equal(unusual(data)[0].hot, false);
  assert.equal(heat(null), '판정 대기');
});
test('index event compares actual five-minute timestamps', () => {
  const a = normalizeRow({ time: '09:00', kospi: 2500 }, '2026-12-11');
  const b = normalizeRow({ time: '09:05', kospi: 2530 }, '2026-12-11');
  assert.equal(radarEvents([a, b], []).length, 1);
  assert.equal(radarEvents([a, { ...b, minute: 547 }], []).length, 0);
});
test('feature scale and missing data in neighbour search', () => {
  assert.deepEqual(
    neighbours(
      [1, 90],
      [
        [1, 100],
        [1, NaN],
        [0, 90],
        [0, 200],
      ],
      (x) => x,
      1,
    ),
    [[1, 100]],
  );
  assert.deepEqual(
    neighbours([NaN], [2, 3], (x) => [x]),
    [],
  );
});
test('drawdown includes entry and every subsequent peak', () => {
  assert.ok(Math.abs(drawdown(100, [120, 90, 110])! + 25) < 1e-8);
  assert.equal(drawdown(100, [101, 102]), 0);
  assert.equal(drawdown(100, [NaN]), null);
});
const date = '2026-12-11';
const signal = {
  strategy: 'FLOW_V1',
  trade_date: date,
  source_date: '2026-12-10',
  picks: [
    { name: 'A', code: '1', market: 'kospi', foreign: 80, institution: 30 },
    { name: 'B', code: '2', market: 'kosdaq', foreign: -1, institution: 99 },
  ],
};
const outcome = {
  strategy: 'FLOW_V1',
  horizon: 0,
  trade_date: date,
  entry_date: date,
  stock_code: '1',
  exit_date: date,
  entry_open: 100,
  exit_close: 103,
  return_pct: 3,
};
const data = {
  signals: [signal, signal],
  outcomes: [outcome],
  portfolioBars: [{ trade_date: date, stock_code: '1', close: 103 }],
  portfolioSessions: [date],
  asOf: date,
} as unknown as AiResearchPayload;
test('scorecard counts each immutable signal once and retains pending outcomes', () => {
  const r = evaluateFilter(data, { ...baseFilter, fee: 0.2 });
  assert.equal(r.picks.length, 2);
  assert.equal(r.observations, 1);
  assert.equal(r.mean, 2.8);
  assert.equal(r.coverage, 1);
  assert.equal(evaluateFilter(data, { ...baseFilter, dual: true }).picks.length, 1);
  assert.equal(evaluateFilter(data, { ...baseFilter, minimum: 200 }).picks.length, 0);
});
test('unavailable or inconsistent price history never creates a zero drawdown', () => {
  assert.equal(evaluateFilter({ ...data, portfolioBars: [] }, baseFilter).worst, null);
  assert.equal(
    evaluateFilter({ ...data, outcomes: [{ ...data.outcomes[0], exit_date: '2026-12-23' }] }, baseFilter)
      .mean,
    null,
  );
});
test('journal review excludes entries still open when last trade began', () => {
  const rows = Array.from({ length: 6 }, (_, i) => ({
    id: String(i),
    entry: 100,
    quantity: 5,
    exit: i === 5 ? null : 102,
    minute: 550,
    closeMinute: 640,
    pattern: 'a',
    mistake: 'b',
    date: '2026-12-0' + (i + 1),
    closed: '2026-12-0' + (i + 2),
  })) as Ticket[];
  const r = reviewMonth(rows, '2026-12');
  assert.equal(r.closed.length, 5);
  assert.equal(r.common[0].count, 5);
  assert.deepEqual(
    r.similar.map((x) => x.id),
    ['0', '1', '2'],
  );
});
test('comparison excludes current volume from average and returns missing for sparse data', () => {
  const rows = Array.from({ length: 21 }, (_, i) => ({
    date: String(i),
    close: 100,
    volume: i === 20 ? 300 : 100,
    money: { foreign: 20, institution: 10 },
  })) as StockFlowRow[];
  const r = compareStock(rows);
  assert.equal(r.volume, 3);
  assert.equal(r.foreign, 100);
  assert.equal(r.mean, 0);
  assert.equal(compareStock([]).mean, null);
});
test('personal settings reject duplicate folders and invalid chart options', () => {
  const g = { name: '반도체', codes: ['005930'] };
  assert.ok(validOptions({ ...defaults, groups: [g] }));
  assert.ok(!validOptions({ ...defaults, groups: [g, g] }));
  assert.ok(!validOptions({ ...defaults, range: 'any' }));
  assert.equal(seasonOn('2026-12-24', '자동'), '크리스마스');
  assert.equal(seasonOn('2027-02-06', '기본'), '기본');
});
test('PDF cross reference offsets point to objects even with binary content', async () => {
  const b = sheetPDF(new Blob([Uint8Array.of(255, 216, 0, 255, 217)]), 800, 600);
  const s = Buffer.from(await b.arrayBuffer()).toString('latin1');
  const offset = Number(s.split('startxref\n')[1].split('\n')[0]);
  assert.equal(s.slice(offset, offset + 4), 'xref');
  const pos = s.slice(offset).split('\n').slice(3, 8);
  pos.forEach((v, i) => assert.ok(s.slice(Number(v.slice(0, 10))).startsWith(i + 1 + ' 0 obj')));
});
