import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultRules,
  layoutOf,
  modes,
  panels,
  preset,
  validRules,
  validTrade,
  stats,
  intervalText,
  transitions,
  pulseSeries,
  contributions,
  type Ticket,
} from '../lib/desk';
import { evaluate } from '../lib/desk-signals';
import { calculateMarketPulse } from '../lib/market-pulse';
import { normalizeRow, minuteLabel } from '../lib/balta-model';
import { checkDevice } from '../lib/push-desk';
const date = '2026-12-11';
const market = Array.from({ length: 36 }, (_, i) =>
  normalizeRow(
    {
      time: minuteLabel(540 + i),
      up: 500 + i,
      down: 450 - i,
      flat: 50,
      flowSource: 'LIVE',
      breadthSource: 'LIVE',
      foreignFlow: 100 * i - 3450,
      instFlow: 400,
      kospi: 2780 + i,
      kosdaq: 880 + i,
      session: 'REGULAR',
    },
    date,
  ),
);
const rules = {
  ...defaultRules,
  enabled: true,
  pulse: 0,
  stocks: [{ code: '005930', target: 400, volume: 2, ai: true, side: 'above' as const }],
};
const pulse = calculateMarketPulse(market);
const bars = Array.from({ length: 16 }, (_, i) => ({
  open: 410,
  close: 402,
  high: 410,
  low: 399,
  volume: i === 15 ? 400 : 100,
  amount: 100000,
  minute: 560 + i,
}));
const tape = new Map([['005930', { bars, candidate: true }]]);
const now = { date, minute: 576 };
test('All modes are reversible, including custom widget visibility and order', () => {
  for (const mode of modes) {
    const x = preset(mode);
    assert.equal(x.order.length, Object.keys(panels).length);
    assert.deepEqual(layoutOf(x), x);
  }
  const l = layoutOf({ order: ['stats', 'stats'], hidden: preset('기본').order, dock: ['//invalid'] });
  assert.equal(l.order.length, Object.keys(panels).length);
  assert.ok(l.hidden.length < l.order.length);
  assert.equal(l.dock.length, 5);
});
test('Simultaneous crossing, price, volume and AI notify once per condition, even across quote gaps', () => {
  const first = evaluate(rules, undefined, now, market, pulse, tape);
  assert.equal(first.fresh.length, 4);
  const second = evaluate(rules, first.inbox, { ...now, minute: 577 }, market, pulse, new Map());
  assert.equal(second.fresh.length, 0);
  assert.equal(evaluate(rules, second.inbox, now, market, pulse, tape).fresh.length, 0);
});
test('Missing feed, gaps and false AI candidates do not trigger trades', () => {
  const msg = evaluate(rules, undefined, { date, minute: 612 }, market, pulse, tape);
  assert.deepEqual(
    msg.fresh.map((r) => r.title),
    ['시장 기록 5분 이상 지연'],
  );
  assert.equal(
    evaluate(
      { ...rules, flow: false },
      undefined,
      now,
      market,
      pulse,
      new Map([['005930', { bars: bars.slice(2), candidate: false }]]),
    ).fresh.length,
    1,
  );
  assert.equal(transitions(market).length, 1);
  assert.match(intervalText(market, 540, 575), /외인/);
});
test('Rule validation rejects negative, duplicate and invalid symbols', () => {
  assert.ok(validRules(rules));
  assert.ok(!validRules({ ...rules, pulse: 101 }));
  assert.ok(!validRules({ ...rules, stocks: [...rules.stocks, ...rules.stocks] }));
  assert.ok(!validRules({ ...rules, stocks: [{ ...rules.stocks[0], code: '123' }] }));
});
test('Pulse replay only consumes information through the selected bar', () => {
  const all = pulseSeries(market);
  for (const i of [0, 8, 20, 35]) {
    const p = all[i].pulse;
    assert.equal(p.score, calculateMarketPulse(market.slice(0, i + 1)).score);
    if (p.score != null)
      assert.equal(Math.round(50 + contributions(p).reduce((sum, v) => sum + (v.points ?? 0), 0)), p.score);
  }
});
test('Only realized trades count. Returns use closed cost and loss denominators', () => {
  const x: Ticket = {
    id: '00000000-0000-4000-a000-000000000000',
    code: '005930',
    date,
    closed: date,
    minute: 541,
    closeMinute: 600,
    entry: 100,
    exit: 115,
    quantity: 10,
    note: '',
    pattern: '',
    mistake: '',
    name: '',
  };
  assert.ok(validTrade(x));
  assert.equal(validTrade({ ...x, closeMinute: 540 }), false);
  assert.equal(validTrade({ ...x, quantity: 0 }), false);
  const y = stats([x, { ...x, exit: 95 }, { ...x, exit: null }]);
  assert.equal(y.win, 50);
  assert.equal(y.rate, 5);
  assert.equal(y.amount, 100);
});
test('Push subscriptions are restricted to browser push services', () => {
  const keys = { auth: 'x'.repeat(22), p256dh: 'x'.repeat(87) };
  assert.throws(() => checkDevice({ endpoint: 'https://unrelated.example/path', keys }));
  assert.equal(checkDevice({ endpoint: 'https://web.push.apple.com/abc', keys }).length, 64);
});
