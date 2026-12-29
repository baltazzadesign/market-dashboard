import { openMinute } from './market-calendar';
export const periods = [1, 3, 5, 15, 60] as const;
export type Bar = {
  minute: number;
  open: number;
  close: number;
  high: number;
  low: number;
  volume: number;
  amount: number | null;
};
export type Factors = {
  foreign: number | null;
  institution: number | null;
  personal: number | null;
  program: number | null;
  strength: number | null;
  bid: number | null;
  ask: number | null;
};
export function numberOf(x: unknown) {
  if ((typeof x !== "number" && typeof x !== "string") || !String(x).trim())
    return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
}
export function barsOf(
  rows: Record<string, unknown>[],
  date: string,
  before: number,
) {
  const map = new Map<number, Bar>();
  for (const r of rows) {
    const t = String(r.stck_cntg_hour);
    if (
      r.stck_bsop_date !== date.replaceAll("-", "") ||
      !/^\d\d[0-5]\d[0-5]\d$/.test(t)
    )
      continue;
    const minute = Number(t.slice(0, 2)) * 60 + Number(t.slice(2, 4));
    const [open, close, high, low, volume] = [
      r.stck_oprc,
      r.stck_prpr,
      r.stck_hgpr,
      r.stck_lwpr,
      r.cntg_vol,
    ].map((x) => numberOf(x) ?? NaN);
    if (
      minute < openMinute(date) ||
      minute >= Math.min(before, 931) ||
      !(
        volume > 0 &&
        low > 0 &&
        low <= Math.min(open, close) &&
        high >= Math.max(open, close)
      )
    )
      continue;
    map.set(minute, {
      minute,
      open,
      close,
      high,
      low,
      volume,
      amount: numberOf(r.acml_tr_pbmn),
    });
  }
  return [...map.values()].sort((a, b) => a.minute - b.minute);
}
// Rolling windows ending at the most recent completed minute. Gaps invalidate the window.
export function windowBar(bars: Bar[], n: number) {
  const slice = bars.slice(-n),
    last = slice.at(-1);
  if (!last || slice.length !== n || last.minute - slice[0].minute !== n - 1)
    return null;
  const open = slice[0].open;
  return {
    ...last,
    open,
    high: Math.max(...slice.map((b) => b.high)),
    low: Math.min(...slice.map((b) => b.low)),
    volume: slice.reduce((s, b) => s + b.volume, 0),
    rate: 100 * (last.close / open - 1),
  };
}
export function assess(
  bars: Bar[],
  f: Factors,
  market: { fresh: boolean; score: number | null; regime: string },
  minute: number,
) {
  const frames = periods.map((n) => windowBar(bars, n));
  const last = bars.at(-1),
    prior = windowBar(bars.slice(0, -1), 15),
    price = last?.close;
  const ratio = prior && last ? (last.volume * 15) / prior.volume : null;
  const flowing =
    f.foreign !== null &&
    f.institution !== null &&
    f.foreign + f.institution > 0;
  const pressure =
    f.strength !== null &&
    f.strength >= 100 &&
    f.bid !== null &&
    f.bid > 0 &&
    f.ask !== null &&
    f.ask > 0 &&
    f.bid >= f.ask;
  const rising = frames.slice(1, 4).every((b) => b && b.rate > 0);
  const breakout = !!prior && !!price && price > prior.high;
  const pullback =
    !!prior &&
    !!price &&
    price > prior.open &&
    price < prior.high &&
    (frames[0]?.rate ?? 0) > 0;
  const reversal =
    !!prior &&
    !!price &&
    prior.close < prior.open &&
    price > prior.close &&
    flowing;
  const votes = [
    ["추세", rising],
    [
      "거래량·대금 증가",
      (ratio ?? 0) >= 1.5 &&
        !!last?.amount &&
        !!prior?.amount &&
        last.amount > prior.amount,
    ],
    ["외인·기관 순매수", flowing],
    ["프로그램 매수", (f.program ?? 0) > 0],
    ["체결·호가 우위", pressure],
    ["돌파", breakout],
    ["눌림 반등", pullback],
    ["하락 후 수급 반전", reversal],
    ["개인 매도 흡수", flowing && (f.personal ?? 0) < 0],
  ] as const;
  const reasons = votes.filter((v) => v[1]).map((v) => v[0]);
  const blocked =
    !last || last.minute !== minute - 1 || !prior
      ? "분봉 지연 또는 부족"
      : !market.fresh || market.regime === "판정 대기" || market.score === null
        ? "시장 데이터 확인 필요"
        : ["위험", "투매"].includes(market.regime) || market.score <= 35
          ? "시장 위험"
          : Object.entries(f).some(
                ([k, v]) => k !== "personal" && v === null,
              ) ||
              !f.bid ||
              !f.ask
            ? "수급·호가 확인 필요"
            : null;
  const candidate =
    !blocked &&
    flowing &&
    pressure &&
    reasons.length >= 5 &&
    (breakout || pullback || reversal);
  return {
    checks: votes.map(([label, passed], index) => {
      const flowKnown = f.foreign !== null && f.institution !== null;
      const known = [
        frames.slice(1,4).every(Boolean), ratio !== null && last?.amount != null && prior?.amount != null,
        flowKnown, f.program !== null, f.strength !== null && !!f.bid && !!f.ask,
        !!prior && !!price, !!prior && !!price, !!prior && !!price && flowKnown,
        flowKnown && f.personal !== null,
      ][index];
      return { label, passed: known ? passed : null };
    }),
    frames,
    ratio,
    reasons,
    blocked,
    candidate,
    reference: candidate ? price : null,
  };
}
