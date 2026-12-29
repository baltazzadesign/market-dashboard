import { openMinute } from './market-calendar';
import { kisTerminal, outputRows } from './kis-terminal';
import { kstParts, minuteLabel, timeToMinute } from './balta-model';
import { barsOf, assess, numberOf } from './intraday';
import type { MarketPulse } from './market-pulse';
const response = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
  });

export async function assessSymbol(
  code: string,
  now: ReturnType<typeof kstParts>,
  live: boolean,
  pulseData: Promise<MarketPulse | null>,
) {
  const date = now.date;
  const base = { FID_COND_MRKT_DIV_CODE: 'J', FID_INPUT_ISCD: code };
  const quote = (path: string, tr: string, p: Record<string, string> = base, field = 'output') =>
    kisTerminal('/uapi/domestic-stock/v1/quotations/' + path, tr, p, 30000)
      .then((b) => outputRows(b[field]))
      .catch(() => []);
  const end = Math.min(930, now.minute);
  const pages = [0, 30, 60]
    .filter((offset) => end - offset >= openMinute(date))
    .map((offset) =>
      quote(
        'inquire-time-itemchartprice',
        'FHKST03010200',
        {
          ...base,
          FID_INPUT_HOUR_1: minuteLabel(end - offset).replace(':', '') + '00',
          FID_PW_DATA_INCU_YN: 'N',
          FID_ETC_CLS_CODE: '',
        },
        'output2',
      ),
    );
  const [rows, book, ticks, flows, est, prog, pulse] = await Promise.all([
    Promise.all(pages),
    quote('inquire-asking-price-exp-ccn', 'FHKST01010200', base, 'output1'),
    quote('inquire-ccnl', 'FHKST01010300'),
    quote('inquire-investor', 'FHKST01010900'),
    quote('investor-trend-estimate', 'HHPTJ04160200', { MKSC_SHRN_ISCD: code }, 'output2'),
    quote('program-trade-by-stock', 'FHPPG04650101'),
    pulseData,
  ]);
  const bars = barsOf(rows.flat(), date, now.minute);
  if (!bars.length)
    return response(
      {
        error: '오늘의 확정 분봉이 없습니다. 장 시작 시각이나 시세 연결을 확인하세요.',
      },
      503,
    );
  const same = flows.find((r) => r.stck_bsop_date === date.replaceAll('-', ''));
  const estimate = est
    .filter((r) => numberOf(r.frgn_fake_ntby_qty) !== null && numberOf(r.orgn_fake_ntby_qty) !== null)
    .sort((a, b) => Number(b.bsop_hour_gb) - Number(a.bsop_hour_gb))[0];
  const fresh = (x: unknown) => {
    const t = String(x).replaceAll(':', '');
    if (!/^\d\d[0-5]\d(\d\d)?$/.test(t)) return false;
    const age = now.minute - Number(t.slice(0, 2)) * 60 - Number(t.slice(2, 4));
    return age >= 0 && age <= 2;
  };
  const f = {
    foreign: numberOf(estimate?.frgn_fake_ntby_qty ?? same?.frgn_ntby_qty),
    institution: numberOf(estimate?.orgn_fake_ntby_qty ?? same?.orgn_ntby_qty),
    personal: numberOf(same?.prsn_ntby_qty),
    strength: fresh(ticks[0]?.stck_cntg_hour) ? numberOf(ticks[0]?.tday_rltv) : null,
    program: fresh(prog[0]?.bsop_hour) ? numberOf(prog[0]?.whol_smtn_ntby_qty) : null,
    bid: fresh(book[0]?.aspr_acpt_hour) ? numberOf(book[0]?.total_bidp_rsqn) : null,
    ask: fresh(book[0]?.aspr_acpt_hour) ? numberOf(book[0]?.total_askp_rsqn) : null,
  };
  const market = {
    score: numberOf(pulse?.score),
    regime: String(pulse?.regime ?? '판정 대기'),
    time: pulse?.time,
    breadth: pulse?.factors?.[0]?.detail,
    fresh: pulse?.date === date && fresh(pulse.time) && timeToMinute(pulse.time) >= openMinute(date),
  };
  const result = assess(bars, f, market, now.minute);
  const contiguous=bars.length>=5&&bars.slice(-5).every((b,i)=>b.minute===now.minute-5+i);
  const paused=live&&(!contiguous||!market.fresh||!fresh(ticks[0]?.stck_cntg_hour)||!fresh(book[0]?.aspr_acpt_hour));
  const current = kstParts();
  const active = live && current.date === date && current.minute === now.minute;
  return response({
    code,
    date,
    live: active,
    clock: current.clock,
    bars,
    f,
    estimated: !!estimate,
    market,
    ...result,
    ...(paused?{candidate:false,reference:null,blocked:"시장·분봉·체결·호가 지연 또는 누락"}:{}),
    ...(!active
      ? {
          candidate: false,
          reference: null,
          blocked: live ? '분 전환 · 갱신 대기' : '정규장 종료',
        }
      : {}),
  });
}
