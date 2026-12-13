import { unstable_cache } from 'next/cache';
import { db, output, requireMember, failure } from '@/lib/member-store';
import { kstParts, moveDate } from '@/lib/balta-model';
import { parseAdditionalHolidays } from '@/lib/market-calendar';
import { sessions, type CloseDay, type Observation, type Audit } from '@/lib/market-dna';
const history = unstable_cache(
  async () => {
    const [archive, bars] = await Promise.all([
      db<CloseDay[]>('rpc/balta_dna_history', 'POST', {}),
      db<Observation[]>('rpc/balta_dna_prices', 'POST', {}),
    ]);
    return { days: sessions(archive, parseAdditionalHolidays(process.env.MARKET_HOLIDAYS)), bars };
  },
  ['balta-dna-v1'],
  { revalidate: 900 },
);
export async function GET(request: Request) {
  try {
    const { id } = await requireMember(request);
    const view = new URL(request.url).searchParams.get('view');
    if (view === 'signals') {
      const from = moveDate(kstParts().date, -30);
      return output({
        items: await db<Audit[]>(
          'balta_signal_audit?member_id=eq.' +
            id +
            '&trade_date=gte.' +
            from +
            '&select=trade_date,minute,code,price,p5,p15,p30,p60&order=trade_date.desc,minute.desc,code.asc&limit=200',
        ),
      });
    }
    return output(await history());
  } catch (e) {
    return failure(e);
  }
}
