import type { quoteStats } from './command';

export const priceLabels = {
  cap: '시총 ≥ 억원',
  volume: '거래량 ≥ 주',
  rate: '등락률 ≤ %',
  ratio: '거래량 / 직전 20일 평균 ≤ %',
  gap: '20일선 이격률 ≥ %',
};
export const emptyPrice = { cap: '', volume: '', rate: '', ratio: '', gap: '', above: false };
export type PriceFilter = typeof emptyPrice;
export type Stats = ReturnType<typeof quoteStats>;
const fields = Object.keys(priceLabels) as (keyof typeof priceLabels)[];
export function validPrice(v: unknown): v is PriceFilter {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = v as PriceFilter;
  return typeof p.above === 'boolean' && Object.keys(p).length === fields.length + 1 &&
    fields.every(k => typeof p[k] === 'string' && (p[k] === '' ||
      (p[k].length <= 20 && /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(p[k]) &&
       Number.isFinite(Number(p[k])) && Math.abs(Number(p[k])) <= 1e12 &&
       (!['cap','volume','ratio'].includes(k) || Number(p[k]) >= 0))));
}
export const activePrice = (p: PriceFilter) => p.above || fields.some(k=>p[k] !== '');
// null denotes insufficient data. Never turn missing share count into a zero market cap.
export function pricePass(p: PriceFilter, s: Stats): boolean | null {
  if (!s || !validPrice(p)) return null;
  if (p.above && s.ma5 < s.ma20) return false;
  let known = true;
  for (const k of fields) {
    if (p[k] === '') continue;
    const v = s[k];
    if (v == null || !Number.isFinite(v)) { known = false; continue; }
    const delta = v - Number(p[k]);
    if ((k === 'rate' || k === 'ratio') ? delta > 1e-9 : delta < -1e-9) return false;
  }
  return known ? true : null;
}
