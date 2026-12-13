import { moveDate, type MarketRow } from './balta-model';
import { marketClosedReason } from './market-calendar';
import type { Frame } from './radar';
import type { Ticket } from './desk';
export type CloseDay = {
  d: string;
  k: number;
  q: number;
  up: number;
  down: number;
  flat: number;
  f: number | null;
  i: number | null;
  pct: number | null;
  state: string;
  money: number | null;
  leaders: string[] | null;
  concentration: number | null;
};
export type Observation = [
  string,
  string,
  string | null,
  'kospi' | 'kosdaq' | null,
  number,
  number | null,
  number | null,
];
export const rate = (price: number, start: number) => 100 * (price / start - 1);
export const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
export const known = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export function adjacent(a: string, b: string, holidays: readonly string[] = []) {
  let day = moveDate(a, 1);
  while (day < b && marketClosedReason(day, [...holidays])) day = moveDate(day, 1);
  return day === b;
}
export function describe(day: CloseDay, prev?: CloseDay) {
  const breadth = day.up + day.down + day.flat;
  const share = day.state.includes('BREADTH_LIVE') && breadth > 0 ? (100 * day.up) / breadth : null;
  const change = day.pct ?? (prev ? rate(day.k, prev.k) : null);
  const prior = prev?.leaders;
  const switched = day.leaders && prior ? day.leaders.filter((x) => !prior.includes(x)) : null;
  const flow = day.state.includes('FLOW_LIVE') && known(day.f) && known(day.i) ? day.f + day.i : null;
  const divergence = known(change) && known(share) && change > 0 && share < 40;
  const weakBounce = known(change) && known(share) && change > 0 && share < 45 && known(flow) && flow < 0;
  const type =
    !known(change) || !known(share)
      ? '자료 부족'
      : share <= 22 && change < 0
        ? '투매 장세'
        : share >= 68 && change > 0
          ? '전면 상승장'
          : divergence
            ? '대형주 독주 후보'
            : known(flow) && flow > 0 && Math.abs(change) < 0.55
              ? '수급 축적장'
              : change > 0 && known(prev?.pct) && prev.pct < 0 && share >= 50
                ? '반등 시도장'
                : switched && switched.length >= 2
                  ? '순환매 장세'
                  : '혼조장';
  return { ...day, share, change, switched, weakBounce, type, flow };
}
export function sessions(days: CloseDay[], holidays: readonly string[] = []) {
  const sorted = days
    .filter((x) => x.k > 0 && x.q > 0 && !marketClosedReason(x.d, [...holidays]))
    .sort((a, b) => a.d.localeCompare(b.d));
  const linked = sorted.map((d, i) => i > 0 && adjacent(sorted[i - 1].d, d.d, holidays));
  return sorted.map((d, i) => {
    function later(count: number) {
      if (i + count >= sorted.length || !linked.slice(i + 1, i + count + 1).every(Boolean)) return null;
      return rate(sorted[i + count].k, d.k);
    }
    return {
      ...describe(d, linked[i] ? sorted[i - 1] : undefined),
      connected: linked[i],
      next: later(1),
      week: later(5),
    };
  });
}
export type Session = ReturnType<typeof sessions>[number];
export function stockStudy(days: Session[], obs: Observation[]) {
  const last = days.at(-1);
  if (!last) return [];
  const symbols = new Map<string, Map<string, Observation>>();
  for (const o of obs) {
    if (!symbols.has(o[1])) symbols.set(o[1], new Map());
    if (o[4] > 0) symbols.get(o[1])!.set(o[0], o);
  }
  return [...symbols.entries()].flatMap(([code, map]) => {
    const newest = map.get(last.d);
    if (!newest || !newest[3]) return [];
    const market = newest[3],
      index = market === 'kospi' ? 'k' : 'q';
    const window = days.slice(-6),
      start = window[0],
      prior = window.at(-2),
      base = map.get(start.d),
      prev = prior && map.get(prior.d);
    const full = window.length === 6 && window.slice(1).every((x) => x.connected);
    const move = last.connected && prev ? rate(newest[4], prev[4]) : null;
    const rs = known(move) && prior ? move - rate(last[index], prior[index]) : null;
    const rs5 = full && base ? rate(newest[4], base[4]) - rate(last[index], start[index]) : null;
    const recent = window.slice(-5);
    const consecutive = recent.length === 5 && recent.slice(1).every((d) => d.connected);
    const five = recent.map((d) => map.get(d.d));
    const net = five.flatMap((o) => (o && known(o[5]) && known(o[6]) ? [o[5] + o[6]] : []));
    const prices = five.flatMap((o) => (o ? [o[4]] : []));
    const buying = net.reduce((a, b) => a + b, 0);
    const accumulation =
      consecutive &&
      net.length === 5 &&
      prices.length === 5 &&
      buying > 0 &&
      net.filter((n) => n > 0).length >= 4 &&
      Math.max(...prices) / Math.min(...prices) <= 1.05;
    // Thirty daily changes need the close before the first day as well.
    const downturns = days.slice(-31).flatMap((d, i, arr) => {
      const a = arr[i - 1];
      if (!a || !d.connected) return [];
      const from = map.get(a.d),
        to = map.get(d.d),
        m = rate(d[index], a[index]);
      return m <= -1 && from && to ? [rate(to[4], from[4]) - m] : [];
    });
    return [
      {
        code,
        market,
        name: newest[2] || code,
        price: newest[4],
        rs,
        rs5,
        move,
        accumulation,
        series: consecutive
          ? recent.map((d, idx) => {
              const o = five[idx];
              return {
                date: d.d,
                price: o?.[4] ?? null,
                foreign: o?.[5] ?? null,
                institution: o?.[6] ?? null,
              };
            })
          : [],
        buyDays: consecutive && net.length === 5 ? net.filter((x) => x > 0).length : null,
        range: consecutive && prices.length === 5 ? rate(Math.max(...prices), Math.min(...prices)) : null,
        buying: consecutive && net.length === 5 ? buying : null,
        defense: mean(downturns),
        sample: downturns.length,
      },
    ];
  });
}
export function dominance(frames: Frame[], marketEok: number | null) {
  const last = frames.at(-1);
  if (!last) return [];
  const total = last.stocks.reduce((sum, s) => sum + s.turnover, 0);
  return last.stocks.map((s, i) => ({
    ...s,
    rank: i + 1,
    pool: total ? (100 * s.turnover) / total : null,
    market:
      marketEok && marketEok > 0 && total <= marketEok * 1e8 ? (100 * s.turnover) / (marketEok * 1e8) : null,
  }));
}
export function rotations(frames: Frame[]) {
  return frames.flatMap((b, i) => {
    const a = frames[i - 1];
    if (!a || b.minute - a.minute !== 5) return [];
    const prev = a.stocks.slice(0, 5),
      next = b.stocks.slice(0, 5);
    if (prev.length !== 5 || next.length !== 5) return [];
    const enter = next.filter((x) => !prev.some((y) => y.code === x.code)),
      leave = prev.filter((x) => !next.some((y) => y.code === x.code));
    return enter.length ? [{ minute: b.minute, enter, leave }] : [];
  });
}
export function leaderSummary(date: string, frames: Frame[], total: number | null) {
  const top = dominance(frames, total).slice(0, 5);
  const share =
    top.length === 5 && top.every((x) => known(x.market)) ? top.reduce((sum, x) => sum + x.market!, 0) : null;
  const changes = rotations(frames)
    .slice(-5)
    .reverse()
    .map((x) => ({
      minute: x.minute,
      enter: x.enter.map((s) => s.name),
      leave: x.leave.map((s) => s.name),
    }));
  return { date, minute: frames.at(-1)?.minute ?? null, top, share, changes };
}
export const horizons = [5, 15, 30, 60] as const;
export type Audit = {
  trade_date: string;
  code: string;
  minute: number;
  price: number;
  p5: number | null;
  p15: number | null;
  p30: number | null;
  p60: number | null;
};
// The latest tape contains up to 30 bars, including the forming minute.
export function dueWindows(minute: number) {
  return horizons.flatMap((h) => {
    const from = Math.max(540, minute - h - 29),
      to = Math.min(930 - h, minute - h - 1);
    return from <= to ? [{ h, from, to }] : [];
  });
}
export function auditPatch(a: Audit, bars: { minute: number; close: number }[], now: number) {
  const update: Partial<Record<'p5' | 'p15' | 'p30' | 'p60', number>> = {};
  for (const h of horizons) {
    const due = a.minute + h;
    if (a[`p${h}`] != null || due >= now || due > 930) continue;
    const b = bars.find((x) => x.minute === due);
    if (b && b.close > 0 && Number.isFinite(b.close)) update[`p${h}`] = b.close;
  }
  return update;
}
export function indexReview(rows: MarketRow[], at: number) {
  const price = rows.find((r) => r.minute === at)?.kospi;
  return horizons.map((h) => {
    const v = rows.find((r) => r.minute === at + h && r.session === 'REGULAR')?.kospi;
    return v && price ? rate(v, price) : null;
  });
}
export function journalStudy(tickets: Ticket[], bars: Observation[], days: Session[]) {
  const prices = new Map(bars.map((x) => [x[1] + x[0], x[4]]));
  const closed = tickets
    .filter((t) => t.exit !== null)
    .sort((a, b) => a.closed.localeCompare(b.closed) || a.closeMinute - b.closeMinute);
  const trades = closed.map((t) => {
    const entry = days.findIndex((x) => x.d === t.date),
      exit = days.findIndex((x) => x.d === t.closed);
    const before = entry > 0 && days[entry].connected ? prices.get(t.code + days[entry - 1].d) : null;
    const after =
      exit >= 0 && days[exit + 3] && days.slice(exit + 1, exit + 4).every((x) => x.connected)
        ? prices.get(t.code + days[exit + 3].d)
        : null;
    const duration =
      (Date.parse(t.closed) - Date.parse(t.date)) / 86400000 + (t.closeMinute - t.minute) / 1440;
    return {
      pnl: (t.exit! - t.entry) * t.quantity,
      days: duration,
      change: rate(t.exit!, t.entry),
      chase: before ? rate(t.entry, before) >= 3 : null,
      early: after && t.exit! > t.entry ? rate(after, t.exit!) >= 3 : null,
      late: t.exit! < t.entry && duration >= 3,
    };
  });
  let balance = 0,
    peak = 0,
    drawdown = 0;
  for (const t of trades) {
    balance += t.pnl;
    peak = Math.max(peak, balance);
    drawdown = Math.min(drawdown, balance - peak);
  }
  const wins = trades.filter((t) => t.pnl > 0),
    losses = trades.filter((t) => t.pnl < 0);
  const profit = mean(wins.map((t) => t.pnl)),
    loss = mean(losses.map((t) => -t.pnl));
  return {
    trades,
    balance,
    drawdown,
    expectancy: mean(trades.map((t) => t.pnl)),
    hold: mean(trades.map((t) => t.days)),
    win: trades.length ? (100 * wins.length) / trades.length : null,
    payoff: profit && loss ? profit / loss : null,
  };
}
