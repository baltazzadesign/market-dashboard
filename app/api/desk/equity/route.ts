import { requireMember, failure, output, MemberError, throttle } from '@/lib/member-store';
import { kisTerminal, outputRows } from '@/lib/kis-terminal';
import { kstParts, moveDate } from '@/lib/balta-model';
import { marketClosedReason, parseAdditionalHolidays } from '@/lib/market-calendar';
import { stockNumber, parseStockBars } from '@/lib/stock-flow-model';
import { pressure, quoteStats } from '@/lib/command';
export const maxDuration = 45;
const path = '/uapi/domestic-stock/v1/quotations/';
export async function GET(request: Request) {
  try {
    const { id } = await requireMember(request);
    const p = new URL(request.url).searchParams,
      code = p.get('code') ?? '',
      mode = p.get('mode') ?? 'short';
    if (!/^\d{6}$/.test(code) || !['short', 'price', 'live'].includes(mode))
      throw new MemberError('종목코드와 조회 구분을 확인하세요.');
    const now = kstParts(),
      today = now.date.replaceAll('-', ''),
      holidays = parseAdditionalHolidays(process.env.MARKET_HOLIDAYS);
    const params = { FID_COND_MRKT_DIV_CODE: 'J', FID_INPUT_ISCD: code };
    const live = !marketClosedReason(now.date, holidays) && now.minute >= 540 && now.minute < 930;
    if (mode === 'live') {
      if (!live) return output({ live: false });
      await throttle('intraday-flow:' + id, 90);
      const body = await kisTerminal(
        path + 'investor-trend-estimate',
        'HHPTJ04160200',
        { MKSC_SHRN_ISCD: code },
        60000,
      );
      const data = outputRows(body.output2)
        .map((r) => ({
          slot: String(r.bsop_hour_gb ?? ''),
          foreign: stockNumber(r.frgn_fake_ntby_qty),
          institution: stockNumber(r.orgn_fake_ntby_qty),
        }))
        .filter((r) => /^\d+$/.test(r.slot) && r.foreign !== null && r.institution !== null)
        .sort((a, b) => Number(b.slot) - Number(a.slot));
      return output({ live: true, at: now.time, items: data.slice(0, 2) });
    }
    if (mode === 'price') {
      await throttle('advanced-screen:' + id, 240);
      const body = await kisTerminal(
        path + 'inquire-daily-itemchartprice',
        'FHKST03010100',
        {
          ...params,
          FID_INPUT_DATE_1: moveDate(now.date, -54).replaceAll('-', ''),
          FID_INPUT_DATE_2: today,
          FID_PERIOD_DIV_CODE: 'D',
          FID_ORG_ADJ_PRC: '1',
        },
        live ? 90000 : 900000,
      );
      const head = outputRows(body.output1)[0] ?? {},
        bars = parseStockBars(body.output2);
      const date = bars.at(-1)?.date;
      let expected = now.date;
      if (now.minute < 540) expected = moveDate(expected, -1);
      while (marketClosedReason(expected, holidays)) expected = moveDate(expected, -1);
      if (!date || date !== expected || (head.stck_shrn_iscd && String(head.stck_shrn_iscd).trim() !== code))
        throw new MemberError('최신 거래일의 가격이 없습니다.', 503);
      return output({
        code,
        date,
        live,
        at: now.time,
        stats: quoteStats(date, bars, stockNumber(head.lstn_stcn), holidays),
      });
    }
    await throttle('short-loan:' + id, 60);
    const [short, loans] = await Promise.all([
      kisTerminal(path + 'daily-short-sale', 'FHPST04830000', params, 900000)
        .then((x) => outputRows(x.output2))
        .catch(() => null),
      kisTerminal(
        path + 'daily-loan-trans',
        'HHPST074500C0',
        {
          MRKT_DIV_CLS_CODE: '3',
          MKSC_SHRN_ISCD: code,
          START_DATE: moveDate(now.date, -40).replaceAll('-', ''),
          END_DATE: today,
        },
        900000,
      )
        .then((x) => outputRows(x.output1))
        .catch(() => null),
    ]);
    if (!short && !loans) throw new MemberError('공매도·대차 정보를 받지 못했습니다.', 503);
    return output(pressure(short ?? [], loans ?? []));
  } catch (e) {
    return failure(e);
  }
}
