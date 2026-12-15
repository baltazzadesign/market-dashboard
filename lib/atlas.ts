import type { Frame } from './radar';
import type { FlowHistoryDay } from './investor-flow-history';
import { mapSectors } from './sector-map-model';
import type { Sector } from './market-research';
import { timeToMinute, type MarketRow, formatNumber as n } from './balta-model';

export type Edition = {
  date: string;
  kospi: number;
  kosdaq: number;
  score: number | null;
  up: number;
  down: number;
  foreign: number | null;
  institution: number | null;
  sectors: { market: string; label: string; rate: number }[];
  events: { time: string; delta: number }[];
  ai: { wins: number; count: number; mean: number | null };
};
export type SectorFrame = { market: string; time: string; sectors: Sector[] };
export type FlowBar = { trade_date: string; stock_code: string; close: number };
export function smartFlows(days: FlowHistoryDay[], bars: FlowBar[]) {
  const price = new Map(bars.map((b) => [b.stock_code + b.trade_date, b.close]));
  if (!days.length) return [];
  return Object.entries(days[0].stocks)
    .flatMap(([code, stock]) => {
      const flows = days.map((d) => d.stocks[code]?.net);
      const a = flows[0]?.[1],
        b = flows[0]?.[2];
      if (a == null || b == null) return [];
      const total = flows.map((v) => (v?.[1] != null && v?.[2] != null ? v[1] + v[2] : null));
      const run = (i: number) => {
        const stop = flows.findIndex((v) => !(v?.[i] != null && v[i]! > 0));
        return stop < 0 ? flows.length : stop;
      };
      const prev = total[1],
        change = prev == null ? null : a + b - prev;
      const start = days[1] && price.get(code + days[1].date),
        end = price.get(code + days[0].date);
      const rate = start && end && start > 0 && end > 0 ? (end / start - 1) * 100 : null;
      return [
        {
          code,
          name: stock.name,
          a,
          b,
          sum: a + b,
          change,
          rate,
          fr: run(1),
          ir: run(2),
          pivot: prev != null && prev <= 0 && a + b > 0,
          divergence: rate != null && rate < 0 && change != null && change > 0 && a + b > 0,
        },
      ];
    })
    .sort((a, b) => b.sum - a.sum);
}
export type FlowLens = { date: string; days: number; coverage: number; rankMinute?:number|null; rows: (ReturnType<typeof smartFlows>[number] & {turnover?:number|null})[] };
export function rotation(frames: SectorFrame[]) {
  const times = [...frames].sort((a, b) => a.time.localeCompare(b.time));
  return times.map((f, i) => {
    const before = times[i - 1],
      elapsed = before ? timeToMinute(f.time) - timeToMinute(before.time) : 0;
    const base = elapsed > 0 && elapsed <= 8 && before.market === f.market ? before : null;
    const prev = new Map(base?.sectors.map((s) => [s.code, s.turnoverRaw]));
    const rows = mapSectors(f.sectors)
      .flatMap((s) => {
        if (
          !s.industry ||
          s.turnoverRaw == null ||
          s.turnoverRaw <= 0 ||
          (f.market === 'kospi' ? +s.code < 5 || +s.code > 30 : +s.code < 1010 || +s.code > 1041)
        )
          return [];
        const a = prev.get(s.code);
        if (base && (a == null || a > s.turnoverRaw)) return [];
        return [{ name: s.name, code: s.code, rate: s.change, amount: s.turnoverRaw - (a ?? 0) }];
      })
      .sort((a, b) => b.amount - a.amount);
    const total = rows.reduce((sum, r) => sum + r.amount, 0);
    return {
      time: f.time,
      from: base?.time,
      rows: rows.map((r) => ({ ...r, share: total ? (r.amount * 100) / total : 0 })),
    };
  });
}
// Weighted binary treemap. Preserve turnover areas, including narrow tiles.
export function mosaic(values: number[], width = 1000, height = 510) {
  const boxes: { x: number; y: number; w: number; h: number; index: number }[] = [];
  const items = values
    .map((v, index) => ({ v, index }))
    .filter((x) => Number.isFinite(x.v) && x.v > 0)
    .sort((a, b) => b.v - a.v);
  function split(list: typeof items, x: number, y: number, w: number, h: number) {
    if (!list.length) return;
    if (list.length === 1) {
      boxes.push({ x, y, w, h, index: list[0].index });
      return;
    }
    const sum = list.reduce((s, a) => s + a.v, 0);
    let cut = 1,
      v = list[0].v;
    while (cut < list.length - 1 && Math.abs(sum / 2 - v - list[cut].v) < Math.abs(sum / 2 - v))
      v += list[cut++].v;
    const k = v / sum;
    split(list.slice(0, cut), x, y, w >= h ? w * k : w, w >= h ? h : h * k);
    split(
      list.slice(cut),
      w >= h ? x + w * k : x,
      w >= h ? y : y + h * k,
      w >= h ? w * (1 - k) : w,
      w >= h ? h : h * (1 - k),
    );
  }
  split(items, 0, 0, width, height);
  return boxes;
}
export function phases(frames: Frame[]) {
  const last = frames.at(-1),
    old = frames.at(-2);
  if (!last || !old || last.minute - old.minute !== 5) return [];
  const rank = (f: Frame, code: string) => f.stocks.findIndex((r) => r.code === code) + 1;
  return Array.from(new Map([...old.stocks, ...last.stocks].map((v) => [v.code, v])).values())
    .flatMap((v) => {
      const a = rank(old, v.code),
        b = rank(last, v.code);
      if (!b && !a) return [];
      const phase = !b ? '이탈' : !a || a - b >= 3 ? '부상' : b - a >= 3 ? '둔화' : b <= 5 ? '강세' : '유지';
      return [{ ...v, a, b, phase }];
    })
    .sort((x, y) => (x.b || 99) - (y.b || 99));
}
export function anomalies(rows: MarketRow[]) {
  const by = new Map(rows.map((x) => [x.minute, x]));
  return rows.flatMap((b) => {
    const a = by.get(b.minute - 5);
    if (!a) return [];
    const hits: string[] = [];
    const delta = (b.upRatio - a.upRatio) * 100;
    if (a.breadthSource === 'LIVE' && b.breadthSource === 'LIVE' && Math.abs(delta) >= 5)
      hits.push('상승 종목 비율 ' + n(delta, 1, true) + '%p');
    if (a.flowSource === 'LIVE' && b.flowSource === 'LIVE')
      for (const k of ['foreignFlow', 'instFlow'] as const) {
        const p = a[k],
          q = b[k];
        if (p == null || q == null) continue;
        const who = k === 'foreignFlow' ? '외국인' : '기관';
        if ((p <= 0 && q > 0) || (p >= 0 && q < 0)) hits.push(who + (q > 0 ? ' 순매수 전환' : ' 순매도 전환'));
        else if (Math.abs(q - p) >= 500) hits.push(who + ' ' + n(q - p, 0, true) + '억');
      }
    if (a.kospi && b.kospi && a.breadthSource === 'LIVE' && b.breadthSource === 'LIVE') {
      const r = (b.kospi / a.kospi - 1) * 100;
      if (Math.abs(r) >= 0.25 && Math.abs(delta) >= 3 && r * delta < 0) hits.push('코스피와 시장폭 역행');
    }
    return hits.length ? [{ minute: b.minute, time: b.time, message: hits.join(' · ') }] : [];
  });
}
export function narration(rows: MarketRow[]) {
  const last = rows.at(-1),
    a = last && rows.find((x) => x.minute === last.minute - 5);
  if (!last || !a) return '연속된 5분 자료를 기다립니다.';
  const messages: string[] = [];
  if (last.kospi && a.kospi) messages.push('코스피 ' + n((last.kospi / a.kospi - 1) * 100, 2, true) + '%');
  if (last.breadthSource === 'LIVE' && a.breadthSource === 'LIVE')
    messages.push('상승 종목 비율 ' + n(100 * (last.upRatio - a.upRatio), 1, true) + '%p');
  if (
    last.flowSource === 'LIVE' &&
    a.flowSource === 'LIVE' &&
    last.foreignFlow != null &&
    last.instFlow != null &&
    a.foreignFlow != null &&
    a.instFlow != null
  ) {
    const f = last.foreignFlow - a.foreignFlow,
      i = last.instFlow - a.instFlow;
    messages.push('외국인 ' + n(f, 0, true) + '억, 기관 ' + n(i, 0, true) + '억');
    if (f * i < 0) messages.push('두 주체의 매매 방향이 엇갈렸습니다.');
    else if (f * i > 0) messages.push('두 주체 모두 ' + (f > 0 ? '매수' : '매도') + ' 우위였습니다.');
  }
  return messages.length ? messages.join(' · ') : '비교 가능한 수치를 기다립니다.';
}
