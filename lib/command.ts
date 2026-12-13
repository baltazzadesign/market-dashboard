import { kstParts, type MarketRow, formatNumber as n } from './balta-model';
import { anomalies } from './atlas';
import { radarEvents, type Frame } from './radar';
import { buildMarketEvents } from './balta-signals';
import type { FutureQuote, PlotBar } from './futures-model';
import type { StockFlowRow } from './stock-flow-model';
import { stockDate, stockNumber } from './stock-flow-model';
import { marketClosedReason } from './market-calendar';
import { tradingDays } from './smart-money';

export const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const scale = (x: number) => Math.max(0, Math.min(1, x));
export function basis(q?: FutureQuote | null) {
  if (!q || q.session !== 'DAY' || !finite(q.basis) || !(q.price > 0) || q.price <= q.basis) return null;
  const spot = q.price - q.basis;
  return { spot, premium: (100 * q.basis) / spot, spread: q.basis };
}
export function joined(rows: MarketRow[], bars: PlotBar[]) {
  const byMinute = new Map<number, number>();
  const date = rows[0]?.date;
  for (const b of bars) {
    if (
      b.partial ||
      b.session !== 'DAY' ||
      !b.timestamp ||
      !Number.isFinite(Date.parse(b.timestamp)) ||
      !(b.close > 0)
    )
      continue;
    const t = kstParts(new Date(b.timestamp));
    if (t.date === date) byMinute.set(t.minute, b.close);
  }
  return rows
    .filter((r) => r.date === date && r.session === 'REGULAR')
    .map((r) => ({
      minute: r.minute,
      time: r.time,
      kospi: r.kospi,
      kosdaq: r.kosdaq,
      future: byMinute.get(r.minute) ?? null,
      foreign: r.flowSource === 'LIVE' ? r.foreignFlow : null,
      breadth:
        r.breadthSource === 'LIVE' && r.up + r.down + r.flat > 0
          ? (100 * r.up) / (r.up + r.down + r.flat)
          : null,
    }));
}
function slice5(rows: MarketRow[], i: number) {
  const a = rows[i - 5],
    b = rows[i];
  if (
    !a ||
    !b ||
    !rows
      .slice(i - 5, i + 1)
      .every((r, k) => r.minute === a.minute + k && r.date === b.date && r.session === 'REGULAR')
  )
    return null;
  const counts = (r: MarketRow) =>
    r.breadthSource === 'LIVE' && r.up + r.down + r.flat > 0 ? (100 * r.up) / (r.up + r.down + r.flat) : null;
  const share = counts(b),
    prior = counts(a);
  const flow =
    a.flowSource === 'LIVE' && b.flowSource === 'LIVE' && finite(b.foreignFlow) && finite(a.foreignFlow)
      ? b.foreignFlow - a.foreignFlow
      : null;
  const change = a.kospi && b.kospi ? 100 * (b.kospi / a.kospi - 1) : null;
  return { share, flow, change, delta: share != null && prior != null ? share - prior : null };
}
export function risk(rows: MarketRow[], fx: number | null, future: number | null) {
  const i = rows.length - 1,
    v = slice5(rows, i),
    p = slice5(rows, i - 5);
  const prices = rows.slice(-6).map((r) => r.kospi);
  const swing =
    v && prices.every((x): x is number => finite(x) && x > 0)
      ? 100 * (Math.max(...prices) / Math.min(...prices) - 1)
      : null;
  const factors: {
    label: string;
    weight: number;
    value: number | null;
    unit: string;
    ratio: number | null;
  }[] = [];
  function add(
    label: string,
    weight: number,
    value: number | null,
    unit: string,
    start: number,
    end: number,
  ) {
    factors.push({
      label,
      weight,
      value,
      unit,
      ratio: finite(value) ? scale((value - start) / (end - start)) : null,
    });
  }
  add('상승 비율 변화', 20, v?.delta ?? null, '%p', 0, -8);
  add(
    '외국인 매수 증감의 변화',
    20,
    finite(v?.flow) && finite(p?.flow) ? v.flow - p.flow : null,
    '억',
    0,
    -500,
  );
  add('원/달러 전일비', 10, fx, '%', 0, 1.5);
  add('선물 5분 변동', 15, future, '%', 0, -0.8);
  add('상승 종목 비율', 20, v?.share ?? null, '%', 50, 15);
  add('코스피 5분 범위', 15, swing, '%', 0.1, 1);
  const coverage = factors.reduce((s, x) => s + (x.ratio === null ? 0 : x.weight), 0);
  const score =
    coverage >= 60 && v && v.share !== null
      ? Math.round((100 * factors.reduce((s, x) => s + (x.ratio ?? 0) * x.weight, 0)) / coverage)
      : null;
  return { factors, score, coverage };
}
// Nearest past intraday blocks with fully observed outcomes. Never look beyond the cursor.
export function neighbours5(rows: MarketRow[]) {
  function vector(i: number) {
    const v = slice5(rows, i);
    if (!v || !finite(v.change) || !finite(v.share) || !finite(v.delta) || !finite(v.flow)) return null;
    return [v.change / 0.5, v.share / 20, v.delta / 5, v.flow / 500];
  }
  const end = rows.length - 1,
    now = vector(end);
  if (!now) return null;
  const candidates: { distance: number; change: number; at: number }[] = [];
  for (let i = 5; i <= end - 10; i++) {
    const x = vector(i),
      later = slice5(rows, i + 5);
    if (!x || !finite(later?.change)) continue;
    const distance = Math.hypot(...x.map((v, k) => v - now[k]));
    if (distance <= 1.5) candidates.push({ distance, change: later.change, at: i });
  }
  const picked: typeof candidates = [];
  for (const x of candidates.sort((a, b) => a.distance - b.distance)) {
    if (picked.every((y) => Math.abs(y.at - x.at) >= 10)) picked.push(x);
    if (picked.length === 5) break;
  }
  if (picked.length < 3) return null;
  return {
    count: picked.length,
    mean: picked.reduce((s, v) => s + v.change, 0) / picked.length,
    up: picked.filter((v) => v.change > 0).length,
  };
}
export function blackbox(rows: MarketRow[], frames: Frame[]) {
  const events = [
    ...anomalies(rows).map((x) => ({ ...x, label: '수급·시장폭' })),
    ...radarEvents(rows, frames),
    ...buildMarketEvents(rows),
  ];
  const extra: { minute: number; label: string; message: string }[] = [];
  for (let i = 5; i < rows.length; i++) {
    const v = slice5(rows, i);
    if (!v) continue;
    const minute = rows[i].minute;
    if (
      finite(v.change) &&
      v.change > 0 &&
      finite(v.share) &&
      v.share < 35 &&
      finite(v.delta) &&
      v.delta < -2
    )
      extra.push({
        minute,
        label: '상승 쏠림',
        message: '코스피 상승 중 상승 종목 ' + n(v.share, 1) + '% · 5분 ' + n(v.delta, 1, true) + '%p',
      });
    if (finite(v.flow) && v.flow < -300 && finite(v.change) && v.change > 0)
      extra.push({
        minute,
        label: '수급 역행',
        message: '코스피 상승 중 외국인 5분 ' + n(v.flow, 0, true) + '억',
      });
  }
  return [...new Map([...events, ...extra].map((e) => [e.minute + e.label + e.message, e])).values()].sort(
    (a, b) => b.minute - a.minute,
  );
}
export function cost(rows: StockFlowRow[], k: 'foreign' | 'institution' | 'pension') {
  let qty = 0,
    money = 0,
    count = 0,
    missing = 0;
  for (const r of rows) {
    const q = r.quantity[k],
      m = r.money[k];
    if (!finite(q) || !finite(m)) {
      missing++;
      continue;
    }
    if (q <= 0 || m <= 0) continue;
    const unit = (m * 1e8) / q;
    if (unit < r.low || unit > r.high) {
      missing++;
      continue;
    }
    qty += q;
    money += m * 1e8;
    count++;
  }
  return { price: qty ? money / qty : null, count, missing };
}
export function pressure(short: Record<string, unknown>[], loans: Record<string, unknown>[]) {
  const unique = <T extends { date: string }>(items: T[]) =>
    [...new Map(items.map((x) => [x.date, x])).values()]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 20);
  return {
    short: unique(
      short.flatMap((r) => {
        const date = stockDate(r.stck_bsop_date),
          qty = stockNumber(r.ssts_cntg_qty),
          ratio = stockNumber(r.ssts_vol_rlim);
        return date && qty !== null && qty >= 0
          ? [{ date, qty, ratio: ratio != null && ratio >= 0 && ratio <= 100 ? ratio : null }]
          : [];
      }),
    ),
    loans: unique(
      loans.flatMap((r) => {
        const date = stockDate(r.bsop_date),
          qty = stockNumber(r.rmnd_stcn);
        return date && qty !== null && qty >= 0 ? [{ date, qty, change: stockNumber(r.prdy_rmnd_vrss) }] : [];
      }),
    ),
  };
}
export function quoteStats(
  date: string,
  rows: { date: string; volume: number | null; close: number }[],
  shares: number | null,
  holidays: string[] = [],
) {
  const days = tradingDays(date, holidays);
  const by = new Map(rows.map((r) => [r.date, r]));
  const prices = days.map((d) => by.get(d));
  if (
    days[0] !== date ||
    prices.length !== 21 ||
    !prices.every((p) => p && p.close > 0 && finite(p.volume) && p.volume > 0)
  )
    return null;
  const price = prices[0]!.close;
  const avg = (len: number) => prices.slice(0, len).reduce((s, x) => s + x!.close, 0) / len;
  return {
    price,
    cap: shares && shares > 0 ? (shares * price) / 1e8 : null,
    rate: 100 * (price / prices[1]!.close - 1),
    volume: prices[0]!.volume!,
    ratio: (2000 * prices[0]!.volume!) / prices.slice(1).reduce((s, x) => s + x!.volume!, 0),
    ma5: avg(5),
    ma20: avg(20),
    gap: 100 * (price / avg(20) - 1),
  };
}
export function phaseAt(date: string, minute: number, holidays: string[] = []) {
  if (
    minute < 360 &&
    !marketClosedReason(
      new Date(Date.parse(date + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10),
      holidays,
    )
  )
    return '야간선물';
  return marketClosedReason(date, holidays)
    ? '휴장'
    : minute < 540
      ? '장전'
      : minute < 930
        ? '장중'
        : minute < 1080
          ? '장마감'
          : '야간선물';
}
