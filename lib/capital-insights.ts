import type { MarketRow } from './balta-model';
import type { InvestorMarket } from './investor-flow';
import { selectMarketFlow } from './market-flow-selection';

export const investors = [
  { field: 'foreignFlow', name: '외국인' },
  { field: 'instFlow', name: '기관' },
  { field: 'indivFlow', name: '개인' },
] as const;
export type FlowField = typeof investors[number]['field'];
export type Crossing = { minute: number; time: string; side: '순매수' | '순매도' };
export function flowSide(value: number | null) {
  if (value === null) return '미수신';
  return value > 0 ? '순매수' : value < 0 ? '순매도' : '순매수 0';
}

export function capitalInsights(rows: readonly MarketRow[], market: InvestorMarket) {
  // The feed orders and deduplicates by minute. Keep session boundaries intact.
  const latest = rows.at(-1);
  const samples = rows.filter(row => row.date === latest?.date && row.session === latest.session)
    .map(row => selectMarketFlow(row, market));
  const last = samples.at(-1);
  const result = investors.map(({ field, name }) => {
    let crossing: Crossing | null = null;
    let priorSign = 0, priorMinute = -1;
    const recent = new Map<number, number>();
    for (const row of samples) {
      const value = row[field];
      if (row.minute !== priorMinute+1 || row.flowSource !== 'LIVE' || value == null || !Number.isFinite(value)) priorSign = 0;
      priorMinute = row.minute;
      if (row.flowSource !== 'LIVE' || value == null || !Number.isFinite(value)) continue;
      if (last && row.minute >= last.minute-5) recent.set(row.minute,value);
      const sign = Math.sign(value);
      if (sign && priorSign && sign !== priorSign) crossing = { minute:row.minute, time:row.time, side:sign > 0 ? '순매수' : '순매도' };
      if (sign) priorSign = sign;
    }
    const points = Array.from({length:6},(_,i) => last ? recent.get(last.minute-5+i) ?? null : null);
    const value = points[5];
    const delta = value !== null && points[0] !== null ? value - points[0] : null;
    return { field, name, value, side:flowSide(value), points, delta, crossing };
  });
  const groups = ['순매수','순매도','순매수 0','미수신'].map(side => {
    const names = result.filter(lane => lane.side === side).map(lane => lane.name);
    return { side, names };
  }).filter(group => group.names.length).sort((a,b) => b.names.length - a.names.length);
  const summary = groups[0].names.length === 3 && groups[0].side === '미수신' ? '수급 기록 대기' : groups.map(({side,names}) =>
    names.join('·') + (names.length > 1 && (side === '순매수' || side === '순매도') ? ' 동반 ' : ' ') + side
  ).join(', ');
  return { last, lanes:result, summary };
}
