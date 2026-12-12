import type { AiResearchPayload, AiStrategy } from './balta-ai-dashboard';
import type { StockBar } from './stock-flow-model';
import { kstParts } from './balta-model';

export function reliability(wins: number, count: number) {
  if (!Number.isSafeInteger(count) || !Number.isInteger(wins) || count < 1 || wins < 0 || wins > count)
    return null;
  const p = wins / count,
    z = 1.96,
    k = 1 + (z * z) / count;
  const center = (p + (z * z) / (2 * count)) / k,
    margin = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * count)) / count)) / k;
  return [Math.max(0, (center - margin) * 100), Math.min(100, (center + margin) * 100)];
}
export function strategyTrend(days: { day: string; rate: number }[]) {
  const avg = (set: typeof days) => set.reduce((a, b) => a + b.rate, 0) / set.length;
  if (days.length < 10) return null;
  const recent = avg(days.slice(-5)),
    prior = avg(days.slice(-15, -5)),
    delta = recent - prior;
  return { recent, prior, delta, span: Math.min(10, days.length - 5) };
}
export type PaperPlan = { start: string; cash: number; strategy: AiStrategy; limit: number; cost: number };
export function paper(data: AiResearchPayload, p: PaperPlan) {
  let balance = p.cash;
  const seen = new Set<string>();
  const sessions = data.signals
    .filter(
      (s) =>
        s.strategy === p.strategy &&
        s.trade_date >= p.start &&
        s.trade_date <= data.asOf &&
        s.source_date < s.trade_date,
    )
    .sort((a, b) => a.trade_date.localeCompare(b.trade_date));
  const byKey = new Map(
    data.outcomes
      .filter(
        (o) =>
          o.strategy === p.strategy &&
          o.horizon === 0 &&
          o.entry_date === o.trade_date &&
          o.exit_date === o.trade_date &&
          o.entry_open > 0 &&
          o.exit_close > 0,
      )
      .map((o) => [o.trade_date + o.stock_code, o]),
  );
  const days = [];
  for (const s of sessions) {
    const stamp = new Date(s.generated_at);
    if (!Number.isFinite(stamp.getTime()) || seen.has(s.trade_date)) continue;
    const at = kstParts(stamp);
    if (at.date > s.trade_date || (at.date === s.trade_date && at.minute >= 540)) continue;
    seen.add(s.trade_date);
    const picks = s.picks.slice(0, p.limit);
    if (!picks.length) continue;
    const allocation = balance / picks.length;
    const trades = picks.map((v) => {
      const row = byKey.get(s.trade_date + v.code);
      if (!row) return { name: v.name, quantity: null, pnl: null };
      const quantity = Math.floor(allocation / row.entry_open);
      return {
        name: v.name,
        quantity,
        pnl: Math.round(quantity * (row.exit_close - row.entry_open - (row.entry_open * p.cost) / 100)),
      };
    });
    const pending = trades.some((t) => t.pnl === null);
    const pnl = pending ? null : trades.reduce((sum, t) => sum + (t.pnl ?? 0), 0);
    if (pnl != null) balance += pnl;
    days.push({ date: s.trade_date, trades, pnl, balance });
    if (pending) break;
  }
  return { days, balance };
}
export type Wallet = {
  cash: number;
  shares: number;
  fills: { side: string; date: string; price: number; quantity: number }[];
};
export const emptyWallet: Wallet = { cash: 10000000, shares: 0, fills: [] };
// Orders at a known close can only execute on the next observed open.
export function advance(wallet: Wallet, next: StockBar, action: '매수' | '매도' | '관망'): Wallet {
  if (!Number.isFinite(next.open) || next.open <= 0 || action === '관망') return wallet;
  const buy = action === '매수';
  const quantity = buy ? Math.floor(wallet.cash / next.open) : wallet.shares;
  if (!quantity || (buy && wallet.shares > 0)) return wallet;
  return {
    cash: wallet.cash + quantity * next.open * (buy ? -1 : 1),
    shares: buy ? quantity : 0,
    fills: [...wallet.fills, { side: action, date: next.date, price: next.open, quantity }],
  };
}
export function afterClose(rows: StockBar[], date: string, price: number) {
  const at = rows.findIndex((x) => x.date === date);
  if (at < 0 || price <= 0) return [];
  return [1, 3, 5].map((i) => ({
    day: i,
    rate: rows[at + i]?.close > 0 ? (rows[at + i].close / price - 1) * 100 : null,
  }));
}
