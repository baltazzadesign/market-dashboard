import { marketDate, ranksFor } from '@/lib/desk-market';
import { unstable_cache } from 'next/cache';
import { db, requireMember, output, failure, MemberError } from '@/lib/member-store';
import { smartFlows, anomalies, rotation, type FlowBar, type SectorFrame, type Edition } from '@/lib/atlas';
import {
  isValidDate,
  timeToMinute,
  normalizeRows,
  kstParts,
  minuteLabel,
  formatNumber as n,
} from '@/lib/balta-model';
import { marketClosedReason, parseAdditionalHolidays } from '@/lib/market-calendar';
import { radarEvents, type Frame } from '@/lib/radar';
import type { FlowHistoryDay } from '@/lib/investor-flow-history';

const flows = unstable_cache(
  async () => {
    const history = await db<{ snapshot: FlowHistoryDay }[]>(
      'investor_flow_history?select=snapshot&order=date.desc&limit=5',
    );
    const days = history.map((x) => x.snapshot).filter((x) => x.version === 1);
    if (!days.length) return { rows: [], days: 0, date: '', coverage: 0 };
    const calendar = days[0].calendar
      .filter((d) => d <= days[0].date)
      .sort()
      .reverse();
    const gap = days.findIndex((d, i) => d.date !== calendar[i]);
    const source = days.slice(0, gap < 0 ? days.length : Math.max(1, gap));
    const bars = await db<FlowBar[]>(
      'balta_ai_portfolio_bars?select=trade_date,stock_code,close&trade_date=in.(' +
        source
          .slice(0, 2)
          .map((d) => d.date)
          .join(',') +
        ')',
    );
    const list = smartFlows(source, bars);
    // Keep turnover and investor flows on the same trade date. Ranking is optional.
    const [rank] = await db<Frame[]>('balta_radar?trade_date=eq.' + days[0].date +
      '&select=minute,stocks&order=minute.desc&limit=1').catch(()=>[] as Frame[]);
    const amounts=new Map(rank?.stocks?.map(r=>[r.code,r.turnover]));
    const pool = [
      ...list.filter(x=>amounts.has(x.code)),
      ...list.slice(-60),
      ...list.filter((x) => x.divergence),
      ...list.filter((x) => x.a > 0 && x.b > 0).slice(0, 60),
      ...list.filter((x) => x.pivot).slice(0, 60),
      ...list.filter((x) => x.fr >= 2).slice(0, 60),
      ...list.filter((x) => x.ir >= 2).slice(0, 60),
      ...list.slice(0, 60),
    ];
    return {
      date: days[0].date,
      days: source.length,
      coverage: list.filter((x) => x.rate != null).length,
      rankMinute: rank?.minute ?? null,
      rows: [...new Map(pool.map((x) => [x.code, x])).values()].map(x=>({...x,turnover:amounts.get(x.code)??null})).sort((a, b) => b.sum - a.sum),
    };
  },
  ['flow-lens-v2'],
  { revalidate: 1200 },
);

const wire = unstable_cache(
  async (date: string, phase: string) => {
    const [values, ranked, history] = await Promise.all([
      db<unknown[]>(
        'logs?createdat=eq.' +
          date +
          '&time=gte.09:00&time=lte.15:30&order=time.desc&limit=35&select=id,time,kospi,kosdaq,up,down,flat,foreignflow,instflow,marketstate',
      ),
      db<Frame[]>('balta_radar?trade_date=eq.' + date + '&select=minute,stocks&order=minute.desc&limit=9'),
      db<SectorFrame[]>(
        'balta_sector_frames?trade_date=eq.' + date + '&select=market,time,sectors&order=time.desc&limit=14',
      ).catch(() => []),
    ]);
    const rows = normalizeRows(values, date),
      frames = ranked.reverse(),
      last = rows.at(-1);
    const events = [
      ...anomalies(rows),
      ...radarEvents(rows, frames).map((e) => ({ minute: e.minute, message: e.label + ' ' + e.message })),
    ];
    for (const market of ['kospi', 'kosdaq']) {
      const columns = rotation(history.filter((f) => f.market === market));
      const latest = columns.at(-1);
      if (!latest?.from) continue;
      for (const s of latest.rows.slice(0, 5)) {
        const values = columns
          .slice(0, -1)
          .filter((x) => x.from)
          .map((x) => x.rows.find((y) => y.code === s.code)?.amount)
          .filter((v): v is number => v != null);
        const total = values.reduce((a, b) => a + b, 0);
        const ratio = total > 0 ? (s.amount * values.length) / total : 0;
        if (values.length >= 3 && ratio >= 2)
          events.push({
            minute: timeToMinute(latest.time),
            message: market.toUpperCase() + ' ' + s.name + ' 구간 거래대금 ' + n(ratio, 1) + '배',
          });
      }
    }
    if (last && last.kospi)
      events.push({
        minute: last.minute,
        message: 'KOSPI ' + n(last.kospi, 2) + '　KOSDAQ ' + n(last.kosdaq, 2),
      });
    return {
      date,
      phase,
      time: last?.time,
      minute: last?.minute,
      radar: frames.at(-1)?.minute,
      items: events
        .sort((a, b) => b.minute - a.minute)
        .slice(0, 10)
        .map((e) => ({ ...e, time: minuteLabel(e.minute) })),
    };
  },
  ['balta-wire-1'],
  { revalidate: 45 },
);

export async function GET(req: Request) {
  try {
    await requireMember(req);
    const q = new URL(req.url).searchParams,
      view = q.get('view'),
      now = kstParts();
    if (view === 'session') return output({ date: await marketDate(now) });
    if (view === 'flows') return output(await flows());
    if (view === 'daily') {
      const all = await db<{ payload: Edition }[]>(
        'balta_editions?select=payload&order=trade_date.desc&limit=30',
      );
      return output({ items: all.map((x) => x.payload) });
    }
    if (view === 'wire') {
      const closed = marketClosedReason(now.date, parseAdditionalHolidays(process.env.MARKET_HOLIDAYS));
      const phase = closed ? '휴장' : now.minute < 540 ? '장전' : now.minute <= 930 ? '장중' : '장마감';
      const date = await marketDate(now);
      return output(date ? await wire(date, phase) : { date: '', phase, items: [] });
    }
    const date = q.get('date') || '';
    if (!isValidDate(date) || date > now.date) throw new MemberError('기준일을 확인하세요.');
    const [frames, latest, ranks] = await Promise.all([
      db<SectorFrame[]>(
        'balta_sector_frames?trade_date=eq.' + date + '&select=market,time,sectors&order=time.asc',
      ),
      db<SectorFrame[]>('market_sector_daily?trade_date=eq.' + date + '&select=market,time,sectors'),
      q.get('replay') === '1' ? ranksFor(date, now.date) : undefined,
    ]);
    const unique = new Map(
      [...frames, ...latest].filter((x) => x.time <= '15:30').map((x) => [x.market + x.time, x]),
    );
    return output({ frames: [...unique.values()], ranks });
  } catch (e) {
    return failure(e);
  }
}
