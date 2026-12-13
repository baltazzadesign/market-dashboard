import { schedule } from '@/lib/economic-events';
import { parseAdditionalHolidays } from '@/lib/market-calendar';
import Calendar from './Calendar';
export const dynamic = 'force-dynamic';
export default function Page() {
  return <Calendar events={schedule(parseAdditionalHolidays(process.env.MARKET_HOLIDAYS))} />;
}
