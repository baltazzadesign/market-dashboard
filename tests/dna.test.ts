import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describe,
  sessions,
  stockStudy,
  rotations,
  dominance,
  journalStudy,
  auditPatch,
  indexReview,
  type Observation,
  type CloseDay,
} from '../lib/market-dna';
import { defaultRules, layoutOf, validRules, type Ticket } from '../lib/desk';
import { pushNow } from '../lib/desk-signals';
import { evaluateFilter, baseFilter } from '../lib/strategy-report';
import { shareable, singleFlight } from '../lib/terminal-cache';
import type { MarketRow } from '../lib/balta-model';
import type { AiResearchPayload } from '../lib/balta-ai-dashboard';

const dates = ['04', '07', '08', '09', '10', '11'].map((d) => '2026-12-' + d);
const days = dates.map((d, i): CloseDay => ({
  d,
  k: 110 - i * 2,
  q: 100,
  up: 20,
  down: 75,
  flat: 5,
  f: 5,
  i: -6,
  state: 'BREADTH_LIVE|FLOW_LIVE',
  pct: -2,
  leaders: null,
  money: null,
  concentration: null,
}));
const history = sessions(days);
const bars: Observation[] = dates.map((d, i) => [d, '005930', '삼성전자', 'kospi', 100 + i, 5, -1]);
test('market signature considers only observed breadth and flow', () => {
  assert.equal(history[0].type, '투매 장세');
  assert.equal(describe({ ...days[0], pct: 1 }).weakBounce, true);
  assert.equal(describe({ ...days[0], state: 'BREADTH_CACHED' }).type, '자료 부족');
  assert.equal(describe({ ...days[0], state: 'BREADTH_LIVE', pct: 1 }).weakBounce, false);
});
test('calendar links weekends but keeps missing sessions unknown', () => {
  assert.ok(history[0].week! < 0);
  assert.equal(sessions([days[0], days[2]])[0].next, null);
  assert.equal(sessions(days, [dates[1]]).length, 5);
  assert.equal(history.at(-1)?.next, null);
});
test('strength and accumulation require the correct prices and complete flow coverage', () => {
  const s = stockStudy(history, bars)[0];
  assert.equal(s.accumulation, true);
  assert.ok(s.rs! > 0 && s.rs5! > 0 && s.defense! > 0);
  assert.equal(s.sample, 5);
  assert.equal(
    stockStudy(
      history,
      bars.filter((_, i) => i !== 3),
    )[0].accumulation,
    false,
  );
  assert.equal(stockStudy(history, bars.slice(0, -1)).length, 0);
  assert.equal(stockStudy(history.slice(0, 3), bars)[0].price, 102);
});
test('five days of flows need five sessions, while five returns still need a prior close', () => {
  const five = stockStudy(sessions(days.slice(1)), bars.slice(1))[0];
  assert.equal(five.buying, 20);
  assert.equal(five.accumulation, true);
  assert.equal(five.rs5, null);
  const gap = stockStudy(sessions(days.filter((_, i) => i !== 2)), bars)[0];
  assert.equal(gap.buying, null);
  assert.equal(gap.accumulation, false);
});
test('the oldest day in the 30-session defense window counts only with its previous close', () => {
  const sample = Array.from({ length: 32 }, (_, i) => ({
    ...history[0],
    d: String(i),
    k: 200 - 3 * i,
    connected: i > 0,
  }));
  const prices: Observation[] = sample.map((d) => [d.d, '005930', '삼성전자', 'kospi', 100, 0, 0]);
  assert.equal(stockStudy(sample, prices)[0].sample, 30);
  assert.equal(stockStudy(sample, prices.slice(2))[0].sample, 29);
});
test('rank changes require contiguous five-minute frames and matching turnover units', () => {
  const frame = (minute: number, start: number) => ({
    minute,
    stocks: Array.from({ length: 5 }, (_, i) => ({
      code: String(start + i),
      name: '',
      turnover: 100000000,
      strength: null,
      volume: null,
      rate: null,
    })),
  });
  const a = frame(545, 1),
    b = frame(550, 2);
  assert.equal(rotations([a, b])[0].enter[0].code, '6');
  assert.deepEqual(rotations([a, frame(555, 2)]), []);
  assert.equal(dominance([b], 10)[0].market, 10);
  assert.equal(dominance([a], 4)[0].market, null);
});
test('intraday audit never substitutes a missing or forming close', () => {
  const a = {
    trade_date: dates[0],
    minute: 550,
    price: 5,
    code: '005930',
    p5: null,
    p15: null,
    p30: 10,
    p60: null,
  };
  const quotes = [555, 566, 580, 610].map((minute) => ({ minute, close: 31 }));
  assert.deepEqual(auditPatch(a, quotes, 555), {});
  assert.deepEqual(auditPatch(a, quotes, 611), { p5: 31, p60: 31 });
  assert.deepEqual(auditPatch({ ...a, minute: 928 }, [{ minute: 933, close: 30 }], 940), {});
  assert.deepEqual(indexReview([{ minute: 550, kospi: 100, session: 'REGULAR' } as MarketRow], 550), [
    null,
    null,
    null,
    null,
  ]);
});
test('journal counts closed trades only and does not assume a missing future close', () => {
  const t = {
    date: dates[1],
    closed: dates[1],
    minute: 540,
    closeMinute: 555,
    entry: 105,
    exit: 110,
    code: '005930',
    quantity: 2,
  } as Ticket;
  const r = journalStudy([t, { ...t, exit: null }, { ...t, exit: 90, closed: dates[5] }], bars, history);
  assert.equal(r.win, 50);
  assert.equal(r.drawdown, -30);
  assert.equal(r.expectancy, -10);
  assert.equal(r.payoff, 1 / 3);
  assert.equal(r.trades[0].chase, true);
  assert.equal(r.trades[1].late, true);
  assert.equal(journalStudy([{ ...t, closed: dates[5] }], bars, history).trades[0].early, null);
});
test('priority and overnight quiet hours filter only eligible outbound notifications', () => {
  const r = {
    ...defaultRules,
    enabled: true,
    priority: 'price' as const,
    quiet: { start: '22:00', end: '09:30' },
  };
  const item = {
    id: '2026-12-11-560-005930above90000',
    stamp: '',
    title: '',
    href: '/stock-flow?code=005930',
  };
  assert.ok(validRules(r));
  assert.equal(validRules({ ...r, quiet: { ...r.quiet, start: '25:00' } }), false);
  assert.equal(pushNow(r, item, 560), false);
  assert.equal(pushNow(r, item, 570), true);
  assert.equal(pushNow({ ...r, enabled: false }, item, 570), false);
  assert.equal(pushNow(r, item, 1330), false);
  assert.equal(pushNow(r, { ...item, id: 'other' }, 600), false);
});
test('public single flight collapses simultaneous reads, releases failures, and skips personal endpoints', async () => {
  const read = singleFlight<number>();
  let counter = 0;
  const issue = () => read('x', async () => ++counter);
  assert.deepEqual(await Promise.all([issue(), issue()]), [1, 1]);
  await assert.rejects(
    read('x', async () => {
      throw Error();
    }),
  );
  assert.equal(await issue(), 2);
  assert.ok(shareable('/api/desk/dna'));
  assert.ok(!shareable('/api/desk/dna?view=signals'));
  assert.ok(!shareable('/api/desk'));
});
test('saved workspaces sanitize unsupported widths without changing old layouts', () => {
  assert.deepEqual(layoutOf({ widths: { stats: 8, charts: 0 } }).widths, { stats: 8 });
  assert.equal(layoutOf().widths, undefined);
});
test('saved screens apply each lower bound to frozen inputs, including zero and missing values', () => {
  const p = { name: 'sample', code: '1', market: 'kospi', foreign: 2, institution: 1, pension: 0, score: 8 };
  const signal = {
    trade_date: dates[2],
    source_date: dates[1],
    strategy: 'FLOW_V1',
    picks: [p, { ...p, code: '2', pension: undefined }],
  };
  const data = {
    signals: [signal],
    outcomes: [],
    portfolioBars: [],
    portfolioSessions: [],
    asOf: dates[3],
  } as unknown as AiResearchPayload;
  const f = { ...baseFilter, foreign: 1, institution: 1, pension: 0, score: 8 };
  assert.equal(evaluateFilter(data, f).picks.length, 1);
  assert.equal(evaluateFilter(data, { ...f, score: 9 }).picks.length, 0);
});

import {
  capGroups,
  breadthShift,
  regimePath,
  signalStats,
  signalAsOf,
  lossProfile,
} from '../lib/desk-insights';
import { columns, resizeCard, moveCard } from '../lib/desk-layout';
import { dueWindows } from '../lib/market-dna';

test('capitalization groups distinguish a narrow gain from high turnover', () => {
  const groups = [0.8, 2, -1, 0].map((change, i) => ({
    code: '000' + (i + 1),
    change,
    turnoverRaw: [100, 75, 15, 8][i],
  }));
  assert.deepEqual(capGroups(groups.reverse()), {
    large: 2,
    mid: -1,
    small: 0,
    gap: 2.5,
    narrow: true,
    share: 75,
  });
  assert.equal(capGroups(groups.slice(1)), null);
  assert.equal(capGroups(groups.map((x) => ({ ...x, change: 1 })))?.narrow, false);
  assert.equal(capGroups(groups.map((x) => ({ ...x, turnoverRaw: 0 })))?.share, null);
});
test('deterioration only compares verified and consecutive observations', () => {
  const before = history[0],
    now = { ...history[1], share: 10, flow: -10, change: 1 };
  assert.deepEqual(breadthShift(now, before), { share: -10, flow: -9, fading: true });
  assert.equal(breadthShift({ ...now, connected: false }, before).fading, false);
  assert.equal(breadthShift(now, { ...before, flow: null }).fading, false);
});
test('history path censors outcomes after selection and stops across a gap', () => {
  const full = regimePath(history, 5, 'k');
  assert.deepEqual(
    full.points.map((p) => p.count),
    [5, 4, 3, 2, 1],
  );
  assert.equal(full.points[4].avg, history[0].week);
  assert.equal(regimePath(history, 5, 'q').points[4].avg, 0);
  assert.deepEqual(
    regimePath(history, 2, 'k').points.map((p) => p.count),
    [2, 1, 0, 0, 0],
  );
  assert.equal(
    regimePath(
      history.map((x, i) => (i === 3 ? { ...x, connected: false } : x)),
      5,
      'k',
    ).points[4].avg,
    null,
  );
  assert.equal(regimePath(history, 0, 'k').points[0].up, null);
});
test('stock evidence stops at selected date and distinguishes zero and missing observations', () => {
  const sheet = stockStudy(history.slice(0, 5), bars)[0];
  assert.equal(sheet.series.at(-1)?.date, dates[4]);
  assert.equal(sheet.buyDays, 5);
  const clipped = stockStudy(
    history,
    bars.filter((o) => o[0] !== dates[3]),
  )[0];
  assert.equal(clipped.series[2].price, null);
  assert.equal(clipped.buyDays, null);
});
test('audit denominators, minute boundary, and the final eligible close', () => {
  const a = {
    code: '005930',
    trade_date: dates[0],
    minute: 925,
    price: 100,
    p5: 101,
    p15: null,
    p30: null,
    p60: null,
  };
  const result = signalStats([a, { ...a, minute: 926, p5: null }, { ...a, minute: 600, p5: null }]);
  assert.deepEqual(
    result.map((x) => x.eligible),
    [2, 1, 1, 1],
  );
  assert.equal(result[0].win, 100);
  assert.equal(result[0].count, 1);
  assert.equal(result[1].win, null);
  assert.equal(signalAsOf(a, 5, 929), null);
  assert.equal(signalAsOf(a, 5, 930), result[0].avg);
  assert.equal(signalAsOf({ ...a, minute: 926 }, 5, 931), null);
});
test('job queries and retry window match for every regular session minute', () => {
  for (let time = 540; time <= 960; time++) {
    const windows = dueWindows(time);
    for (const h of [5, 15, 30, 60]) {
      const range = windows.find((w) => w.h === h);
      for (let start = 540; start < 930; start++) {
        const age = time - start - h;
        assert.equal(
          !!range && start >= range.from && start <= range.to,
          start + h <= 930 && age >= 1 && age <= 29,
        );
      }
    }
  }
});
test('loss comparison excludes unknown features and outstanding outcomes', () => {
  const groups = lossProfile([
    { rate: -3, flags: [true] },
    { rate: -2, flags: [null] },
    { rate: null, flags: [true] },
    { rate: 2, flags: [false] },
  ]);
  assert.equal(groups[0].gap, 100);
  assert.equal(groups[0].yes.n, 1);
  assert.equal(groups[0].no.n, 1);
  assert.equal(lossProfile([{ rate: 3, flags: [true] }])[0].gap, null);
});
test('inline edit changes a draft only and survives layout normalization', () => {
  const original = layoutOf();
  const result = layoutOf(resizeCard(moveCard(original, 'stats', 'charts'), 'stats', 6));
  assert.deepEqual(result.order.slice(0, 2), ['charts', 'stats']);
  assert.equal(columns(original, 'stats'), 12);
  assert.equal(columns(result, 'stats'), 6);
  assert.ok(result.half.includes('stats'));
  assert.equal(resizeCard(result, 'stats', 3), result);
  assert.ok(!resizeCard(result, 'stats', 8).half.includes('stats'));
});

import { leaderSummary } from '../lib/market-dna';
import { settle } from '../lib/desk-audit';
import { kstParts } from '../lib/balta-model';
test('DNA transfer includes the latest five and five changes without complete intraday tapes', () => {
  const frames = Array.from({ length: 78 }, (_, i) => ({
    minute: 545 + 5 * i,
    stocks: Array.from({ length: 30 }, (_, k) => ({
      name: 'stock ' + (i + k),
      code: String(100000 + i + k),
      rate: 1,
      volume: 1000,
      turnover: 1e8,
      strength: 100,
    })),
  }));
  const summary = leaderSummary(dates[0], frames, 100);
  assert.equal(summary.minute, 930);
  assert.equal(summary.top.length, 5);
  assert.equal(summary.share, 5);
  assert.equal(summary.changes.length, 5);
  assert.equal(summary.changes[0].enter[0], 'stock 81');
  assert.ok(JSON.stringify(summary).length < JSON.stringify(frames).length / 50);
  assert.equal(leaderSummary(dates[0], frames, null).share, null);
  assert.equal(leaderSummary(dates[0], [], null).minute, null);
});

test('screen-only close settlement reuses the observed tape and updates the correct owner', async (t) => {
  const before = process.env;
  process.env = { ...before, SUPABASE_URL: 'http://localhost:1', SUPABASE_SERVICE_ROLE_KEY: 'stub' };
  t.after(() => {
    process.env = before;
  });
  const date = kstParts().date;
  const requests: { path: string; method: string; body: unknown }[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push({
      path: url,
      method: init.method!,
      body: init.body ? JSON.parse(String(init.body)) : null,
    });
    return Response.json([
      {
        member_id: 'test-owner',
        code: '005930',
        minute: 925,
        trade_date: date,
        price: 90,
        p5: null,
        p15: null,
        p30: null,
        p60: null,
      },
    ]);
  });
  const tape = {
    bars: [{ minute: 930, open: 98, close: 100, high: 102, low: 96, volume: 1000, amount: null }],
  };
  await settle({ date, minute: 932 }, new Map([['005930', tape]]), 0);
  assert.equal(requests.length, 2);
  assert.ok(requests[0].path.includes('and(p5.is.null,minute.gte.898,minute.lte.925)'));
  assert.equal(requests[1].method, 'PATCH');
  assert.ok(requests[1].path.endsWith('member_id=eq.test-owner&minute=eq.925&code=eq.005930'));
  assert.deepEqual(requests[1].body, { p5: 100 });
});
