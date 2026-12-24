import {marketClosedReason} from './market-calendar';
import {kstParts} from './balta-model';
// Only coalesce concurrent read-only public-market requests. Never retain user payloads.
export function singleFlight<T>() {
  const active = new Map<string, Promise<T>>();
  return function run(url: string, load: () => Promise<T>) {
    const old = active.get(url);
    if (old) return old;
    const next = load().finally(() => active.delete(url));
    active.set(url, next);
    return next;
  };
}
export const shareable = (url: string) =>
  /^\/api\/(desk\/(radar|atlas)|market\/(index-candles|stock-flow|comparison|sectors|ranking|futures|terminal|news|cash-flow|disclosures)|ai-research)(\?|$)/.test(url) ||
  url === '/api/desk/dna';

// Only slow cash-market feeds outside their session. Futures, FX and news keep their own clocks.
export function pollingInterval(url:string, interval:number, holidays:readonly string[], now=new Date()) {
  if (!interval || !/^\/api\/(market\/(ranking|index-candles|sectors)|desk\/(radar|atlas|quotes))(\?|$)/.test(url)) return interval;
  const {date,minute}=kstParts(now);
  return marketClosedReason(date,holidays) || minute<530 || minute>=1205 ? Math.max(interval,900000) : interval;
}
