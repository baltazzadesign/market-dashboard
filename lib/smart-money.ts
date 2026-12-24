import { pricePass, validPrice, activePrice, type PriceFilter, type Stats } from './price-filter';
import type { FlowHistoryDay } from './investor-flow-history';
import type { StockBar } from './stock-flow-model';
import { marketClosedReason } from './market-calendar';
import { moveDate } from './balta-model';

export const fields = {
  score: '수급 점수 / 60',
  foreign: '외국인 5일 (억)',
  institution: '기관 5일 (억)',
  pension: '연기금 5일 (억)',
  retail: '개인 5일 (억)',
  combined: '외인+기관 5일 (억)',
  fr: '외국인 연속 (일)',
  ir: '기관 연속 (일)',
  both: '동반 순매수 (일)',
  today: '당일 외인+기관 (억)',
  delta: '전일 대비 순매수 증감 (억)',
};
export type Field = keyof typeof fields;
export type Rule = { field: Field; op: 'gte' | 'lte'; value: number };
export type Screen = { market: 'all' | 'kospi' | 'kosdaq'; mode: 'AND' | 'OR'; rules: Rule[] };
export type Saved = Screen & { name: string; alert: boolean; push?: boolean; price?: PriceFilter };
export type Row = {
  code: string;
  name: string;
  market: 'kospi' | 'kosdaq';
  parts: number[];
  trail: number[];
} & Record<Field, number>;
export type Book = {
  date: string;
  days: string[];
  total: number;
  rows: Row[];
  benchmark: Record<Row['market'], number | null>;
};
export type Detail = Omit<Book, 'rows'> & { row: Row | null };
export type EntryAlert = {
  name: string;
  count: number;
  examples: string[];
  hits: { code: string; name: string }[];
  compared: number;
  missing?: number;
};
export type Alerts = { date: string; items: EntryAlert[] };
export const presets: Screen[] = [
  { market: 'all', mode: 'AND', rules: [] },
  {
    market: 'all',
    mode: 'AND',
    rules: [
      { field: 'fr', op: 'gte', value: 2 },
      { field: 'ir', op: 'gte', value: 2 },
    ],
  },
  {
    market: 'all',
    mode: 'AND',
    rules: [
      { field: 'pension', op: 'gte', value: 10 },
      { field: 'retail', op: 'lte', value: -10 },
    ],
  },
  {
    market: 'all',
    mode: 'OR',
    rules: [
      { field: 'fr', op: 'gte', value: 5 },
      { field: 'ir', op: 'gte', value: 5 },
    ],
  },
];
export function validScreens(value: unknown): value is Saved[] {
  return (
    Array.isArray(value) &&
    value.length <= 12 &&
    value.every(
      (s, i) =>
        s &&
        typeof s.name === 'string' &&
        s.name.trim() === s.name &&
        s.name.length > 0 &&
        s.name.length <= 28 &&
        !value.slice(0, i).some((x) => x.name === s.name) &&
        (s.price === undefined || (validPrice(s.price) && activePrice(s.price))) &&
        typeof s.alert === 'boolean' && (s.push===undefined||s.push===false||(s.push===true&&s.alert)) &&
        ['all', 'kospi', 'kosdaq'].includes(s.market) &&
        ['AND', 'OR'].includes(s.mode) &&
        Array.isArray(s.rules) &&
        s.rules.length >= 1 &&
        s.rules.length <= 8 &&
        s.rules.every(
          (r: Rule) =>
            r &&
            typeof r.field === 'string' &&
            Object.hasOwn(fields, r.field) &&
            ['gte', 'lte'].includes(r.op) &&
            Number.isFinite(r.value) &&
            Math.abs(r.value) <= 1e8,
        ),
    )
  );
}
export function matches(row: Row, s: Screen) {
  if (s.market !== 'all' && s.market !== row.market) return false;
  const test = (r: Rule) => (r.op === 'gte' ? row[r.field] >= r.value : row[r.field] <= r.value);
  return !s.rules.length || (s.mode === 'AND' ? s.rules.every(test) : s.rules.some(test));
}
export type PricePairs = Map<string, [Stats, Stats]>;
export function entries(now: Row[], before: Row[], screens: Saved[], prices: PricePairs = new Map()) {
  const prior = new Map(before.map((r) => [r.code, r]));
  return screens
    .filter((s) => s.alert)
    .map((s) => {
      let compared = 0, missing = 0;
      const hits = now.filter((r) => {
        const old = prior.get(r.code);
        if (!old || old.market !== r.market || (s.market !== 'all' && r.market !== s.market)) return false;
        const current = matches(r, s), previous = matches(old, s);
        if (!s.price || !current) {
          compared++;
          return current && !previous;
        }
        const pair = prices.get(r.code);
        const today = pricePass(s.price, pair?.[0] ?? null);
        const yesterday = previous ? pricePass(s.price, pair?.[1] ?? null) : false;
        if (today === null || (today && yesterday === null)) { missing++; return false; }
        compared++;
        return today && !yesterday;
      });
      return {
        name: s.name,
        hits: hits.map(({ name, code }) => ({ name, code })),
        count: hits.length,
        examples: hits.slice(0, 3).map((r) => r.name),
        compared,
        ...(missing ? { missing } : {}),
      };
    });
}
export function tradingDays(date: string, holidays: string[] = []) {
  const result: string[] = [];
  for (let i = 0; i < 90 && result.length < 21; i++, date = moveDate(date, -1))
    if (!marketClosedReason(date, holidays)) result.push(date);
  return result;
}
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const round = (v: number) => Math.round(v * 100) / 100;
const clip = (v: number) => Math.max(0, Math.min(1, v));
function points(values: number[], cap: number) {
  const gross = sum(values.map(Math.abs));
  if (!gross || round(sum(values)) <= 0) return 0;
  return Math.round((cap * (clip(sum(values) / gross) + values.filter((v) => v > 0).length / 5)) / 2);
}
// Most recent session first. Never compress a missing day or count pensions twice in the combined flow.
export function rank(days: string[], history: FlowHistoryDay[]): Row[] {
  const source = days.slice(0, 5).map((d) => history.find((h) => h.version === 1 && h.date === d));
  if (source.length !== 5 || source.some((x) => !x)) return [];
  const rows: Row[] = [];
  for (const [code, stock] of Object.entries(source[0]!.stocks)) {
    if (!/^\d{6}$/.test(code) || !['kospi', 'kosdaq'].includes(stock.market)) continue;
    const series = source.map((d) => d!.stocks[code]);
    if (
      series.some((x) => x?.market !== stock.market || ![0, 1, 2, 6].every((i) => Number.isFinite(x.net[i])))
    )
      continue;
    const [p, f, i, r] = [0, 1, 2, 6].map((index) => series.map((x) => x.net[index]!));
    const streak = (v: number[]) => {
      const stop = v.findIndex((x) => x <= 0);
      return stop < 0 ? 5 : stop;
    };
    const parts = [points(f, 25), points(i, 20), points(p, 15)];
    const trail = f.map((v, k) => round(v + i[k]));
    rows.push({
      code,
      name: stock.name,
      market: stock.market,
      score: sum(parts),
      parts,
      trail,
      foreign: round(sum(f)),
      institution: round(sum(i)),
      pension: round(sum(p)),
      retail: round(sum(r)),
      combined: round(sum(trail)),
      fr: streak(f),
      ir: streak(i),
      both: f.filter((v, k) => v > 0 && i[k] > 0).length,
      today: trail[0],
      delta: round(trail[0] - trail[1]),
    });
  }
  return rows.sort((a, b) => b.score - a.score || b.combined - a.combined || a.code.localeCompare(b.code));
}
export function detailScore(detail: Detail, bars: StockBar[]) {
  const { days, row, benchmark } = detail;
  if (!row || days.length < 21) return null;
  const byDate = new Map(bars.map((x) => [x.date, x]));
  const sample = days.slice(0, 21).map((d) => byDate.get(d));
  const index = benchmark[row.market];
  if (
    sample.some(
      (x) =>
        !x || !Number.isFinite(x.volume) || !(x.volume! > 0) || !Number.isFinite(x.close) || x.close <= 0,
    )
  )
    return null;
  const prices = sample.slice(0, 6).map((x) => x!.close);
  const rate = (prices[0] / prices[5] - 1) * 100;
  const relative = index == null ? null : rate - index;
  const volume = (100 * sample[0]!.volume!) / (sum(sample.slice(1).map((x) => x!.volume!)) / 20);
  const range = 100 * (Math.max(...prices) / Math.min(...prices) - 1);
  const pressure = row.combined > 0 ? Math.round(15 * (row.both / 5) * clip(1 - Math.max(0, rate) / 10)) : 0;
  const calm = Math.round(15 * clip(1 - range / 10) * clip(1.5 - volume / 200));
  const strength = relative == null ? null : Math.round(10 * clip((relative + 5) / 10));
  return {
    rate,
    volume,
    relative,
    pressure,
    calm,
    strength,
    total: strength == null ? null : row.score + pressure + calm + strength,
  };
}
