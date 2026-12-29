import { exchangeClosures } from './futures-store';
import { openMinute } from './market-calendar';
import { unstable_cache } from 'next/cache';
import { db } from './member-store';
import { marketClosedReason, parseAdditionalHolidays } from './market-calendar';
import type { Frame } from './radar';

// Read only confirmed market closes. Some historical holidays also have placeholder records.
const recentClose = unstable_cache(
  async (before: string) => {
    const dates = await db<{ createdat: string }[]>(
      'logs?time=eq.15:30&kospi=gt.0&kosdaq=gt.0&createdat=lt.' +
        before +
        '&order=createdat.desc&select=createdat&limit=24',
    );
    const holidays = await exchangeClosures(parseAdditionalHolidays(process.env.MARKET_HOLIDAYS));
    return dates.find((x) => !marketClosedReason(x.createdat, holidays))?.createdat ?? '';
  },
  ['desk-recent-close-v2'],
  { revalidate: 300 },
);
export async function marketDate(now: { date: string; minute: number }) {
  const closed = marketClosedReason(now.date, await exchangeClosures(parseAdditionalHolidays(process.env.MARKET_HOLIDAYS)));
  if (!closed && now.minute >= openMinute(now.date)) return now.date;
  return (await recentClose(now.date)) || now.date;
}
async function readFrames(date: string) {
  return db<Frame[]>('balta_radar?select=minute,stocks&trade_date=eq.' + date + '&order=minute.asc');
}
const pastRanks = unstable_cache(readFrames, ['desk-past-ranks'], { revalidate: 1800 });
export function ranksFor(date: string, today: string) {
  return date < today ? pastRanks(date) : readFrames(date);
}
