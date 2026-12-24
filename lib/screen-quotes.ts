import { kisTerminal, outputRows } from './kis-terminal';
import { moveDate } from './balta-model';
import { parseAdditionalHolidays } from './market-calendar';
import { parseStockBars, stockNumber } from './stock-flow-model';
import { quoteStats } from './command';
import type { Stats } from './price-filter';
import { entries, matches, type Book, type Row, type Saved, type PricePairs } from './smart-money';

// Share price history only. A request never stores users, filter values or alert results.
export async function dayQuotes(code: string, date: string, live = false) {
  const body = await kisTerminal('/uapi/domestic-stock/v1/quotations/inquire-daily-itemchartprice',
    'FHKST03010100', {
      FID_COND_MRKT_DIV_CODE:'J', FID_INPUT_ISCD:code,
      FID_INPUT_DATE_1: moveDate(date, -54).replaceAll('-', ''),
      FID_INPUT_DATE_2: date.replaceAll('-', ''), FID_PERIOD_DIV_CODE:'D', FID_ORG_ADJ_PRC:'1',
    }, live ? 90000 : 900000);
  const head = outputRows(body.output1)[0] ?? {};
  const bars = parseStockBars(body.output2);
  if (bars.at(-1)?.date !== date || (head.stck_shrn_iscd && String(head.stck_shrn_iscd).trim() !== code))
    return null;
  return { bars, shares:stockNumber(head.lstn_stcn) };
}

const quotes = new Map<string, { until:number; value: [Stats, Stats] }>();
export async function screenEntries(book:Book, prior:Row[], screens:Saved[], deadline = Date.now()+18000) {
  const combined = screens.filter(s=>s.alert && s.price);
  const prices:PricePairs = new Map();
  if (!combined.length || !prior.length) return entries(book.rows, prior, screens);
  const old = new Map(prior.map(r=>[r.code,r]));
  const holidays = parseAdditionalHolidays(process.env.MARKET_HOLIDAYS);
  const newFlow:string[] = [], pending:string[] = [];
  for(const [key,q] of quotes) if(q.until <= Date.now()) quotes.delete(key);
  for(const r of book.rows) {
    const yesterday = old.get(r.code);
    if (!yesterday || yesterday.market!==r.market) continue;
    const matched = combined.filter(s=>matches(r,s));
    if (!matched.length) continue;
    const cached = quotes.get(book.date + ':' + r.code);
    if (cached) prices.set(r.code,cached.value);
    else if (matched.some(s=>!matches(yesterday,s))) newFlow.push(r.code);
    else pending.push(r.code);
  }
  // One KIS queue, with a deadline for the scheduler and a per-request load bound.
  // Prioritize new flow entrants. Unchecked stocks stay unknown until a later pass.
  for(const code of [...newFlow,...pending].slice(0,40)) {
    if(Date.now() >= deadline) break;
    const q = await dayQuotes(code,book.date).catch(()=>null);
    if(!q) continue;
    const value:[Stats,Stats] = [
      quoteStats(book.date,q.bars,q.shares,holidays),
      quoteStats(book.days[1],q.bars,q.shares,holidays),
    ];
    prices.set(code,value);
    quotes.set(book.date + ':' + code,{ value, until:Date.now()+900000 });
  }
  return entries(book.rows,prior,screens,prices);
}
