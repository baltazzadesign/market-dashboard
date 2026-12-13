import { horizons, known, mean, rate, type Audit, type Session } from './market-dna';

type SizeRow = { code: string; change: number | null; turnoverRaw: number | null };
export function capGroups(rows: SizeRow[]) {
  const parts = ['0001', '0002', '0003', '0004'].map((code) => rows.find((r) => r.code === code));
  const [index, large, mid, small] = parts;
  if (!index || !large || !mid || !small || parts.some((x) => !known(x?.change))) return null;
  const total = index.turnoverRaw,
    big = large.turnoverRaw;
  const share =
    known(total) && total > 0 && known(big) && big >= 0 && big <= total ? (100 * big) / total : null;
  const gap = large.change! - (mid.change! + small.change!) / 2;
  return {
    large: large.change!,
    mid: mid.change!,
    small: small.change!,
    share,
    gap,
    narrow: index.change! > 0 && large.change! > 0 && mid.change! <= 0 && small.change! <= 0,
  };
}
export type Sizes = Record<string, ReturnType<typeof capGroups>>;
export function breadthShift(day: Session, before?: Session) {
  const share = day.connected && known(day.share) && known(before?.share) ? day.share - before.share : null;
  const flow = day.connected && known(day.flow) && known(before?.flow) ? day.flow - before.flow : null;
  return {
    share,
    flow,
    fading: known(day.change) && day.change > 0 && known(share) && share < 0 && known(flow) && flow < 0,
  };
}

// Apply the date boundary before collecting forward returns, including historical selections.
export function regimePath(days: Session[], at: number, market: 'k' | 'q') {
  const asOf = days[at];
  const past = days.slice(0, at + 1);
  const samples = past.flatMap((s, i) => {
    if (i === at || s.type === '자료 부족' || s.type !== asOf.type) return [];
    let linked = true;
    const path = Array.from({ length: 5 }, (_, j) => {
      const target = past[i + j + 1];
      linked = linked && !!target?.connected;
      return linked ? rate(target[market], s[market]) : null;
    });
    return [{ d: s.d, path }];
  });
  const points = Array.from({ length: 5 }, (_, j) => {
    const v = samples.map((s) => s.path[j]).filter(known);
    return {
      day: j + 1,
      avg: mean(v),
      count: v.length,
      up: v.length ? (100 * v.filter((x) => x > 0).length) / v.length : null,
      min: v.length ? Math.min(...v) : null,
      max: v.length ? Math.max(...v) : null,
    };
  });
  return { points, samples };
}

export function signalStats(rows: Audit[]) {
  return horizons.map((h) => {
    const eligible = rows.filter((x) => x.minute + h <= 930 && x.price > 0);
    const values = eligible.flatMap((x) => {
      const p = x[`p${h}`];
      return known(p) && p > 0 ? [rate(p, x.price)] : [];
    });
    return {
      h,
      count: values.length,
      eligible: eligible.length,
      avg: mean(values),
      win: values.length ? (100 * values.filter((x) => x > 0).length) / values.length : null,
      worst: values.length ? Math.min(...values) : null,
    };
  });
}
export function signalAsOf(row: Audit, h: (typeof horizons)[number], minute: number) {
  const mark = row.minute + h,
    price = row[`p${h}`];
  return mark <= 930 && mark <= minute && known(price) && price > 0 && row.price > 0
    ? rate(price, row.price)
    : null;
}
export function lossProfile(picks: { rate: number | null; flags: (boolean | null)[] }[]) {
  const labels = ['외인·기관 동반 순매수', '연기금 순매도', '전일 대비 합산 수급 둔화', '코스닥'];
  return labels
    .flatMap((label, j) => {
      const observed = picks.filter((x) => known(x.rate) && typeof x.flags[j] === 'boolean');
      const compare = (match: boolean) => {
        const group = observed.filter((x) => x.flags[j] === match);
        const failed = group.filter((x) => x.rate! < 0).length;
        return { failed, n: group.length, p: group.length ? (100 * failed) / group.length : null };
      };
      const yes = compare(true),
        no = compare(false);
      if (!yes.n) return [];
      return [{ label, yes, no, gap: known(yes.p) && known(no.p) ? yes.p - no.p : null }];
    })
    .sort((a, b) => (b.gap ?? -101) - (a.gap ?? -101));
}
