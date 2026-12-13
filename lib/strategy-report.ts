import {
  type AiStrategy,
  type AiHorizon,
  type AiResearchPayload,
  makeOutcomeMap,
  performance,
  outcomeKey,
} from './balta-ai-dashboard';
import { classifyFrozenSignal } from './balta-ai-regime';
import { neighbours } from './radar';
import { type Ticket, stats } from './desk';
import { type StockFlowRow } from './stock-flow-model';
export type Filter = {
  strategy: AiStrategy;
  horizon: AiHorizon;
  market: string;
  regime: string;
  dual: boolean;
  minimum: number | null;
  limit: number;
  fee: number;
  foreign?:number|null; institution?:number|null; pension?:number|null; score?:number|null;
};
export const baseFilter: Filter = {
  strategy: 'FLOW_V1',
  horizon: 0,
  market: 'all',
  regime: 'all',
  dual: false,
  minimum: null,
  limit: 10,
  fee: 0,foreign:null,institution:null,pension:null,score:null,
};
export const labels: Record<AiStrategy, string> = {
  FLOW_V1: '기본 수급',
  FLOW_ACCEL_V1: '수급 가속',
  FLOW_PERSIST_V1: '연속 수급',
  FLOW_LIQUID_V1: '유동성',
  FLOW_CASH_V1: '현금흐름',
};
export function drawdown(entry: number, closes: number[]) {
  if (!closes.length || ![entry, ...closes].every((v) => Number.isFinite(v) && v > 0)) return null;
  let peak = entry,
    dd = 0;
  for (const val of closes) {
    peak = Math.max(val, peak);
    dd = Math.min(dd, 100 * (val / peak - 1));
  }
  return dd;
}
export function evaluateFilter(data: AiResearchPayload, f: Filter) {
  const by = makeOutcomeMap(data.outcomes);
  const bars = new Map(data.portfolioBars.map((b) => [b.trade_date + b.stock_code, b.close]));
  const sessions = [...new Set(data.portfolioSessions)].sort();
  const seen = new Set<string>();
  const picks = data.signals
    .filter(
      (s) =>
        s.strategy === f.strategy &&
        s.source_date < s.trade_date &&
        s.trade_date <= data.asOf &&
        (f.regime === 'all' || classifyFrozenSignal(s).regime === f.regime),
    )
    .flatMap((s) => {
      // The recorded order and inputs were fixed at selection time. Missing outcomes stay in the denominator.
      return s.picks
        .filter(
          (p) =>
            (f.market === 'all' || p.market.toLowerCase() === f.market) &&
            (['foreign','institution','pension','score'] as const).every(k=>f[k]==null||Number.isFinite(p[k])&&p[k]>=f[k]!)&&
            (!f.dual || (p.foreign > 0 && p.institution > 0)) &&
            (f.minimum === null ||
              (Number.isFinite(p.foreign) &&
                Number.isFinite(p.institution) &&
                p.foreign + p.institution >= f.minimum)),
        )
        .slice(0, f.limit)
        .flatMap((p) => {
          const key = outcomeKey(s.trade_date, s.strategy, p.code, f.horizon);
          if (seen.has(key)) return [];
          seen.add(key);
          const result = by.get(key);
          const done =
            result &&
            result.entry_date === s.trade_date &&
            result.exit_date >= s.trade_date &&
            result.exit_date <= data.asOf &&
            result.entry_open > 0 &&
            result.exit_close > 0
              ? result
              : null;
          const dates = done ? sessions.filter((d) => d >= done.entry_date && d <= done.exit_date) : [];
          const prices = dates.map((d) => bars.get(d + p.code) ?? NaN);
          const dd =
            done &&
            dates.length === f.horizon + 1 &&
            dates[0] === done.entry_date &&
            dates.at(-1) === done.exit_date &&
            prices.at(-1) === done.exit_close
              ? drawdown(done.entry_open, prices)
              : null;
          return [
            {
              key,
              flags:[Number.isFinite(p.foreign)&&Number.isFinite(p.institution)?p.foreign>0&&p.institution>0:null,Number.isFinite(p.pension)?p.pension<0:null,
              [p.prior_foreign,p.prior_institution,p.foreign,p.institution].every(Number.isFinite)?p.foreign+p.institution<p.prior_foreign!+p.prior_institution!:null,p.market.toLowerCase()==='kosdaq'],
              date: s.trade_date,
              name: p.name,
              code: p.code,
              rate: done ? done.return_pct - f.fee : null,
              dd,
              exit: done?.exit_date,
            },
          ];
        });
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  const valid = picks.flatMap((x) => (x.rate == null ? [] : [x.rate]));
  const dds = picks.flatMap((x) => (x.dd == null ? [] : [x.dd]));
  const daily = new Map<string, number[]>();
  for (const x of picks)
    if (x.rate != null) {
      const group = daily.get(x.date) ?? [];
      group.push(x.rate);
      daily.set(x.date, group);
    }
  return {
    picks,
    ...performance(valid),
    worst: dds.length ? Math.min(...dds) : null,
    coverage: dds.length,
    days: [...daily.entries()].reverse().map(([day, values]) => ({ day, rate: performance(values).mean! })),
  };
}
export function reviewMonth(tickets: Ticket[], month: string) {
  const closed = tickets
    .filter((x) => x.exit != null && x.closed.startsWith(month))
    .sort((a, b) => a.closed.localeCompare(b.closed) || a.closeMinute - b.closeMinute);
  const groups = new Map<string, Ticket[]>();
  for (const t of closed) {
    if (!t.mistake?.trim() || ['없음', '미분류', '해당 없음'].includes(t.mistake)) continue;
    const list = groups.get(t.mistake) ?? [];
    list.push(t);
    groups.set(t.mistake, list);
  }
  const common = [...groups]
    .filter(([, v]) => v.length > 1)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([name, list]) => ({ name, ...stats(list) }));
  const last = closed.at(-1);
  const pool = last
    ? tickets.filter(
        (t) =>
          t.exit != null && (t.closed < last.date || (t.closed === last.date && t.closeMinute < last.minute)),
      )
    : [];
  const vector = (t: Ticket) => [
    t.minute,
    Math.log1p(t.entry * t.quantity),
    Number(t.pattern === last?.pattern),
    Number(t.code === last?.code),
  ];
  const similar = last && pool.length >= 3 ? neighbours(vector(last), pool, vector, 5) : [];
  return { closed, common, last, similar, summary: stats(closed) };
}
export function compareStock(rows: StockFlowRow[]) {
  const data = rows.filter((x) => x.close > 0);
  const observations = data.flatMap((x, i) => {
    const old = data[i - 1],
      a = x.money.foreign,
      b = x.money.institution;
    if (!old || !x.volume || a == null || b == null) return [];
    return [
      {
        date: x.date,
        vector: [a, b, Math.log(x.volume), x.close / old.close - 1],
        next: data[i + 1] ? 100 * (data[i + 1].close / x.close - 1) : null,
      },
    ];
  });
  const target = observations.at(-1),
    training = observations.slice(0, -1);
  const similar =
    target && training.length >= 10 ? neighbours(target.vector, training, (r) => r.vector, 5) : [];
  const dates = data.filter((x) => x.money.foreign != null && x.money.institution != null).slice(-5);
  const vol = data.at(-1)?.volume,
    prior = data.slice(-21, -1).flatMap((x) => (x.volume == null ? [] : [x.volume])),
    sum = prior.reduce((s, v) => s + v, 0);
  return {
    count: dates.length,
    flowDate: dates.at(-1)?.date,
    foreign: dates.length ? dates.reduce((s, x) => s + x.money.foreign!, 0) : null,
    institution: dates.length ? dates.reduce((s, x) => s + x.money.institution!, 0) : null,
    volume: vol != null && prior.length === 20 && sum > 0 ? (vol * 20) / sum : null,
    similar,
    mean: performance(similar.flatMap((x) => (x.next == null ? [] : [x.next]))).mean,
  };
}
