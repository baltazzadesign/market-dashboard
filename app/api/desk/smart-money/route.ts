import { db, failure, requireMember, output, input, throttle, MemberError } from '@/lib/member-store';
import { getOne, save } from '@/lib/desk-server';
import { parseAdditionalHolidays } from '@/lib/market-calendar';
import { isValidDate, kstParts } from '@/lib/balta-model';
import type { FlowHistoryDay } from '@/lib/investor-flow-history';
import { rank, tradingDays, entries, validScreens, type Saved, type Book } from '@/lib/smart-money';

type Close = { createdat: string; kospi: number; kosdaq: number };
async function load() {
  const history = (
    await db<{ snapshot: FlowHistoryDay }[]>(
      'investor_flow_history?select=snapshot&date=lte.' + kstParts().date + '&order=date.desc&limit=6',
    )
  ).map((x) => x.snapshot);
  const latest = history[0];
  if (!latest || !isValidDate(latest.date) || latest.version !== 1)
    throw new MemberError('수급 기록을 기다리고 있습니다.', 503);
  const date = latest.date,
    days = tradingDays(date, parseAdditionalHolidays(process.env.MARKET_HOLIDAYS));
  if (days[0] !== date || days.length < 6) throw new MemberError('거래일을 확인할 수 없습니다.', 503);
  const closes = await db<Close[]>(
    'logs?select=createdat,kospi,kosdaq&time=eq.15:30&createdat=in.(' +
      date +
      ',' +
      days[5] +
      ')&order=id.desc',
  ).catch(() => []);
  const change = (m: 'kospi' | 'kosdaq') => {
    const a = Number(closes.find((x) => x.createdat === date)?.[m]),
      b = Number(closes.find((x) => x.createdat === days[5])?.[m]);
    return a > 0 && b > 0 ? 100 * (a / b - 1) : null;
  };
  const book: Book = {
    date,
    days,
    total: Object.keys(latest.stocks).length,
    rows: rank(days, history),
    benchmark: { kospi: change('kospi'), kosdaq: change('kosdaq') },
  };
  return { book, prior: rank(days.slice(1), history) };
}
// Short per-instance cache for market data only. Do not retain failed lookups, sessions or screens.
let cache: { until: number; pending: ReturnType<typeof load> } | undefined;
function market() {
  if (!cache || Date.now() >= cache.until) {
    const pending = load();
    cache = { until: Date.now() + 600000, pending };
    pending.catch(() => {
      if (cache?.pending === pending) cache = undefined;
    });
  }
  return cache.pending;
}
export async function GET(request: Request) {
  try {
    const { id } = await requireMember(request);
    const params = new URL(request.url).searchParams;
    const code = params.get('code');
    if (code !== null && !/^\d{6}$/.test(code)) throw new MemberError('종목코드를 확인하세요.');
    if (code !== null) {
      const {
        book: { rows, ...meta },
      } = await market();
      return output({ ...meta, row: rows.find((r) => r.code === code) ?? null });
    }
    const saved = (await getOne<{ screens: Saved[] }>(id, 'smart-screens'))?.screens ?? [];
    if (!validScreens(saved)) throw new MemberError('저장된 조건식을 확인하세요.');
    if (params.get('view') === 'alerts') {
      if (!saved.some((s) => s.alert)) return output({ date: '', items: [] });
      const { book, prior } = await market();
      return output({ date: book.date, items: entries(book.rows, prior, saved) });
    }
    return output({ book: (await market()).book, saved });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    const { id } = await requireMember(request);
    const screens = (await input(request))?.screens;
    if (!validScreens(screens))
      throw new MemberError('조건식 이름과 기준값을 확인하세요. 최대 12개까지 저장됩니다.');
    await throttle('smart-screens:' + id, 90);
    await save(id, 'smart-screens', {
      screens: screens.map(({ name, market, mode, rules, alert }) => ({
        name,
        market,
        mode,
        alert,
        rules: rules.map(({ field, op, value }) => ({ field, op, value })),
      })),
    });
    return output({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
