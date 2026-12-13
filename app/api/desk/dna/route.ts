import { unstable_cache } from 'next/cache';
import { db, output, requireMember, failure } from '@/lib/member-store';
import { capGroups } from '@/lib/desk-insights';
import { isValidDate, kstParts, moveDate } from '@/lib/balta-model';
import { parseAdditionalHolidays } from '@/lib/market-calendar';
import { sessions, type CloseDay, type Observation, type Audit } from '@/lib/market-dna';
const history = unstable_cache(
  async () => {
    const [archive, bars, sizes] = await Promise.all([
      db<CloseDay[]>('rpc/balta_dna_history', 'POST', {}),
      db<Observation[]>('rpc/balta_dna_prices', 'POST', {}),
      db<{ trade_date: string; sectors: Parameters<typeof capGroups>[0] }[]>(
        'market_sector_daily?market=eq.kospi&time=eq.15:30&select=trade_date,sectors&order=trade_date.desc&limit=100',
      ).catch(() => []),
    ]);
    return {
      days: sessions(archive, parseAdditionalHolidays(process.env.MARKET_HOLIDAYS)),
      bars,
      sizes: Object.fromEntries(sizes.map((x) => [x.trade_date, capGroups(x.sectors)])),
    };
  },
  ['balta-dna-v2'],
  { revalidate: 900 },
);
export async function GET(request: Request) {
  try {
    const { id } = await requireMember(request);
    const view = new URL(request.url).searchParams.get('view');
    if (view === 'signals') {
      const today = kstParts().date;
      const date = new URL(request.url).searchParams.get('date');
      if (date !== null && (!isValidDate(date) || date > today))
        return output({ error: '날짜를 확인하세요.' }, 400);
      const scope = date ? 'eq.' + date : 'gte.' + moveDate(today, -29);
      return output({
        items: await db<Audit[]>(
          'balta_signal_audit?member_id=eq.' +
            id +
            '&trade_date=' +
            scope +
            '&select=trade_date,minute,code,price,p5,p15,p30,p60&order=trade_date.desc,minute.desc,code.asc&limit=' +
            (date ? 1000 : 200),
        ),
      });
    }
    return output(await history());
  } catch (e) {
    return failure(e);
  }
}
