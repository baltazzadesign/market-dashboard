import { formatNumber as n, type MarketRow, type MarketEvent } from './balta-model';
import type { PulseSectorSnapshot } from './market-pulse';
export type Sample = {
  code: string;
  name: string;
  rate: number | null;
  volume: number | null;
  turnover: number;
  strength: number | null;
};
export type Frame = { minute: number; stocks: Sample[] };
export type Radar = {
  date: string;
  rows: MarketRow[];
  frames: Frame[];
  marketEok?:number|null;
  sector: PulseSectorSnapshot | null;
  warning: string;
  phase: string;
};
export const heat = (score: number | null) =>
  score == null
    ? '판정 대기'
    : score >= 85
      ? '과열'
      : score >= 65
        ? '강세'
        : score >= 40
          ? '중립'
          : score >= 20
            ? '약세'
            : '공포';
export function leaders(frames: Frame[]) {
  const noon = frames.find((f) => f.minute === 720),
    last = frames.at(-1);
  const am = noon ?? frames.filter((f) => f.minute < 720).at(-1);
  const pm =
    !noon || !last || last.minute <= 720
      ? []
      : last.stocks
          .flatMap((x) => {
            const before = noon.stocks.find((y) => y.code === x.code);
            return before && x.turnover >= before.turnover
              ? [{ ...x, turnover: x.turnover - before.turnover }]
              : [];
          })
          .sort((a, b) => b.turnover - a.turnover);
  return { am, pm, last };
}
export function unusual(frames: Frame[]) {
  const rows = frames.slice(-8),
    last = rows.at(-1);
  return (last?.stocks ?? []).map((s) => {
    const points = rows.map((f) => f.stocks.find((v) => v.code === s.code));
    const before = points.at(-2);
    function jump(i: number, key: 'turnover' | 'volume') {
      const a = points[i - 1]?.[key],
        b = points[i]?.[key];
      return a != null && b != null && rows[i].minute - rows[i - 1].minute === 5 && b >= a ? b - a : null;
    }
    function multiple(key: 'turnover' | 'volume') {
      const recent = jump(rows.length - 1, key);
      const history = rows
        .slice(1, -1)
        .map((_, i) => jump(i + 1, key))
        .filter((x): x is number => x !== null);
      const sum = history.reduce((a, b) => a + b, 0);
      return recent != null && sum > 0 && history.length >= 3 ? (recent * history.length) / sum : null;
    }
    const v = multiple('volume'),
      t = multiple('turnover');
    const d =
      s.strength != null && before?.strength != null && last!.minute - rows.at(-2)!.minute === 5
        ? s.strength - before.strength
        : null;
    return { ...s, v, t, d, hot: (v ?? 0) >= 2 || (t ?? 0) >= 2 || (d ?? 0) >= 20 };
  });
}
export function radarEvents(rows: MarketRow[], frames: Frame[]) {
  const result: MarketEvent[] = [];
  const byMinute = new Map(rows.map((r) => [r.minute, r]));
  for (const b of rows) {
    const a = byMinute.get(b.minute - 5);
    if (!a) continue;
    for (const k of ['kospi', 'kosdaq'] as const) {
      if (!a[k] || !b[k]) continue;
      const delta = (b[k]! / a[k]! - 1) * 100;
      if (Math.abs(delta) >= 0.5)
        result.push({
          id: k + b.minute,
          date: b.date,
          time: b.time,
          minute: b.minute,
          label: k.toUpperCase() + ' 급변',
          message: '5분 ' + n(delta, 2, true) + '%',
          direction: delta > 0 ? 'up' : 'down',
          type: 'INDEX',
          level: '강',
          source: '차트 분석',
          diff: b.diff,
          marketScore: b.marketScore,
        });
    }
  }
  frames.forEach((f, i) => {
    const b = byMinute.get(f.minute);
    if (!b) return;
    for (const s of unusual(frames.slice(Math.max(0, i - 7), i + 1)).filter((v) => v.hot)) {
      result.push({
        id: s.code + '-turn-' + f.minute,
        date: b.date,
        time: b.time,
        minute: f.minute,
        label: s.name,
        message: [
          (s.v ?? 0) >= 2 ? '거래량 ' + n(s.v, 1) + '배' : '',
          (s.t ?? 0) >= 2 ? '거래대금 ' + n(s.t, 1) + '배' : '',
          (s.d ?? 0) >= 20 ? '체결강도 +' + n(s.d, 1) + 'p' : '',
        ]
          .filter(Boolean)
          .join(' · '),
        direction: 'neutral',
        type: 'SURGE',
        level: '강',
        source: '차트 분석',
        diff: b.diff,
        marketScore: b.marketScore,
      });
    }
  });
  return result;
}
// Standardized nearest neighbours, strictly earlier observations only.
export function neighbours<T>(point: number[], items: T[], features: (x: T) => number[], count = 5) {
  const matrix = items
    .map((item) => ({ item, vector: features(item) }))
    .filter((x) => x.vector.length === point.length && x.vector.every(Number.isFinite));
  if (!point.every(Number.isFinite) || !matrix.length) return [];
  const scales = point.map((_, i) => {
    const avg = matrix.reduce((s, r) => s + r.vector[i], 0) / matrix.length;
    return Math.sqrt(matrix.reduce((s, r) => s + (r.vector[i] - avg) ** 2, 0) / matrix.length) || 1;
  });
  return matrix
    .map((r) => ({
      item: r.item,
      distance: Math.sqrt(point.reduce((s, v, i) => s + ((v - r.vector[i]) / scales[i]) ** 2, 0)),
    }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, count)
    .map((x) => x.item);
}
export const marketVector = (r: MarketRow) => [r.upRatio, r.foreignFlow ?? NaN, r.instFlow ?? NaN];
