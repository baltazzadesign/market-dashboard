import { openMinute } from './market-calendar';
import { db, MemberError } from './member-store';
import { kstParts, minuteLabel } from './balta-model';
import { kisTerminal, outputRows } from './kis-terminal';
import { barsOf } from './intraday';
import type { PulseSectorSnapshot } from './market-pulse';
export type Item<T> = { member_id: string; slot: string; payload: T; updated_at: string };
export const owned = (id: string, slot: string) =>
  'balta_desk?member_id=eq.' + id + '&slot=eq.' + encodeURIComponent(slot);
export const getOne = async <T>(id: string, slot: string) =>
  (await db<Item<T>[]>(owned(id, slot)))[0]?.payload;
export async function save(id: string, slot: string, payload: object) {
  await db(
    'balta_desk?on_conflict=member_id,slot',
    'POST',
    { member_id: id, slot, payload, updated_at: new Date().toISOString() },
    'merge',
  );
}
export async function getSectors(date: string): Promise<PulseSectorSnapshot | null> {
  const rows = await db<{ market: string; time: string; sectors: Record<string, unknown>[] }[]>(
    'market_sector_daily?trade_date=eq.' + date + '&select=market,time,sectors',
  );
  return rows.length
    ? {
        date,
        time: rows.map((x) => x.market.toUpperCase() + ' ' + x.time).join(' / '),
        sectors: rows.flatMap((x) =>
          (Array.isArray(x.sectors) ? x.sectors : []).map((s) => ({
            ...s,
            market: String(s.market ?? x.market).toLowerCase(),
          })),
        ),
      }
    : null;
}
export async function readTape(code: string,through=930) {
  if (!/^\d{6}$/.test(code)) throw new MemberError('종목코드를 확인해 주세요.');
  const now = kstParts(),
    end = Math.min(930, now.minute,through);
  if (end <= openMinute(now.date)) return { code, date: now.date, bars: [] };
  const result = await kisTerminal(
    '/uapi/domestic-stock/v1/quotations/inquire-time-itemchartprice',
    'FHKST03010200',
    {
      FID_COND_MRKT_DIV_CODE: 'J',
      FID_INPUT_ISCD: code,
      FID_INPUT_HOUR_1: minuteLabel(end).replace(':', '') + '00',
      FID_PW_DATA_INCU_YN: 'N',
      FID_ETC_CLS_CODE: '',
    },
    60000,
  );
  return { code, date: now.date, bars: barsOf(outputRows(result.output2), now.date, now.minute) };
}
