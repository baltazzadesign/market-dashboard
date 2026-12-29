import { db, requireMember, input, output, failure, throttle, MemberError } from '@/lib/member-store';
import { measure, release } from '@/lib/measure';
import { kstParts, moveDate, timeToMinute } from '@/lib/balta-model';
import { exchangeClosures } from '@/lib/futures-store';
import { openMinute, marketClosedReason, parseAdditionalHolidays } from '@/lib/market-calendar';

export async function POST(req: Request) {
  try {
    const { id } = await requireMember(req),
      body = await input(req);
    await throttle('usage:' + id, 10);
    const keys = ['request', 'browser', 'http'] as const;
    if (!body || keys.some((k) => !Number.isInteger(body[k]) || body[k] < 0 || body[k] > 5000))
      throw new MemberError('집계값을 확인하세요.');
    await Promise.all(keys.map((k) => measure(k, body[k])));
    return output({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
export async function GET(req: Request) {
  try {
    await requireMember(req, true);
    const now = kstParts(),
      holidays = await exchangeClosures(parseAdditionalHolidays(process.env.MARKET_HOLIDAYS));
    let day = now.minute < openMinute(now.date) ? moveDate(now.date, -1) : now.date;
    while (marketClosedReason(day, holidays)) day = moveDate(day, -1);
    const end = day === now.date ? Math.min(930, now.minute - 2) : 930;
    const [minute, radar, industry, edition, metrics, capacity] = await Promise.all([
      db<{ time: string }[]>(
        'logs?createdat=eq.' + day + '&time=gte.09:00&time=lte.15:30&select=time&order=time.asc',
      ),
      db<{ minute: number }[]>('balta_radar?trade_date=eq.' + day + '&select=minute&order=minute.asc'),
      db<{ market: string; time: string }[]>(
        'balta_sector_frames?trade_date=eq.' + day + '&select=market,time&order=time.desc',
      ),
      db<{ trade_date: string }[]>('balta_editions?select=trade_date&order=trade_date.desc&limit=1'),
      db<{ day: string; release: string; kind: string; hits: number }[]>(
        'balta_metrics?select=day,release,kind,hits&day=gte.' +
          now.date.slice(0, 8) +
          '01&order=day.desc&limit=1000',
      ),
      db<{ day: string; db_bytes: number; logs_bytes: number }[]>(
        'balta_capacity?select=day,db_bytes,logs_bytes&order=day.desc&limit=30',
      ).catch(() => []),
    ]);
    function check(title: string, values: number[], start: number, step: number) {
      const observed = new Set(values),
        missing = [];
      for (let i = start; i <= end; i += step) if (!observed.has(i)) missing.push(i);
      return { title, latest: values.at(-1), missing, received: observed.size };
    }
    const checks = [
      check(
        '정규장 분봉',
        minute.map((x) => timeToMinute(x.time)),
        openMinute(day),
        1,
      ),
    ];
    if (day >= '2026-12-14')
      checks.push(
        check(
          '거래대금 순위',
          radar.map((x) => x.minute),
          openMinute(day)+5,
          5,
        ),
      );
    return output({
      day,
      release,
      checks,
      metrics,
      capacity,
      sectors: ['kospi', 'kosdaq'].map((market) => {
        const group = industry.filter((row) => row.market === market);
        const latest = group[0]?.time;
        return {
          market,
          latest,
          count: group.length,
          stale: day >= '2026-12-14' && end >= openMinute(day)+15 && (!latest || end - timeToMinute(latest) > 12),
        };
      }),
      edition: edition[0]?.trade_date,
      now: now.clock,
    });
  } catch (e) {
    return failure(e);
  }
}
