import type { PlotBar } from './futures-model';

export type Minutes = 1 | 3 | 5 | 15;

// The API supplies sorted 1-minute observations. Use the first observed
// timestamp for each bucket, never synthesize a price across a missing minute.
export function groupMinutes(bars: PlotBar[], minutes: Minutes): PlotBar[] {
  if (minutes === 1) return bars;
  const result: PlotBar[] = [];
  let bucket = NaN,
    lastTime = NaN;
  for (const bar of bars) {
    const time = Date.parse(bar.timestamp ?? '');
    const next = Math.floor((time + 9 * 3600000) / (minutes * 60000));
    const prev = result.at(-1);
    const split =
      !!prev &&
      (bar.breakBefore ||
        bar.session !== prev.session ||
        bar.contract_code !== prev.contract_code ||
        !(time > lastTime && time - lastTime <= 90000));
    if (!prev || split || next !== bucket) {
      result.push({ ...bar, breakBefore: split });
    } else {
      prev.high = Math.max(prev.high, bar.high);
      prev.low = Math.min(prev.low, bar.low);
      prev.close = bar.close;
      prev.partial ||= bar.partial;
      prev.volume = prev.volume == null || bar.volume == null ? null : prev.volume + bar.volume;
    }
    bucket = next;
    lastTime = time;
  }
  return result;
}

export type Viewport = { count?: number; end?: string };
export function barKey(bar: PlotBar) {
  return [bar.timestamp ?? bar.time, bar.contract_code, bar.session].join('|');
}

// Keep a historical selection stable when another bar arrives. Without an
// explicit end the rightmost candle follows the latest available observation.
export function chartWindow(bars: PlotBar[], width: number, view: Viewport) {
  const count = Math.min(bars.length, view.count ?? Math.max(24, Math.floor(width / 6)));
  const anchor = view.end ? bars.findIndex((b) => barKey(b) === view.end) : -1;
  const end = anchor < 0 ? bars.length : Math.max(count, anchor + 1);
  return { start: end - count, end, count };
}
