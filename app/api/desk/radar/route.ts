import {measure} from '@/lib/measure'
import { createHmac, timingSafeEqual } from 'node:crypto';
import { db, requireMember, output, failure } from '@/lib/member-store';
import { getSectors } from '@/lib/desk-server';
import { rankingFeed } from '@/lib/ranking-feed';
import { kisTerminal, outputRows } from '@/lib/kis-terminal';
import { numberOf } from '@/lib/intraday';
import {readRawMarketDay} from '@/lib/balta-data'
import {unstable_cache} from 'next/cache'
import {normalizeRows} from '@/lib/balta-model'
import { kstParts, isValidDate } from '@/lib/balta-model';
import { parseAdditionalHolidays, marketClosedReason } from '@/lib/market-calendar';
import type { Frame } from '@/lib/radar';
export const maxDuration = 55;
export async function POST(request: Request) {
  const ts = request.headers.get('x-balta-at') || '',
    proof = request.headers.get('x-balta-proof') || '';
  const deny = () => output({ ok: false }, 403);
  if (!/^\d{10}$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 50 || !/^[a-f0-9]{64}$/.test(proof))
    return deny();
  try {
    const [row] = await db<{ config: { secret: string } }[]>('balta_dispatch?select=config&id=eq.scheduler');
    if (
      !timingSafeEqual(
        createHmac('sha256', row.config.secret)
          .update('radar:' + ts)
          .digest(),
        Buffer.from(proof, 'hex'),
      )
    )
      return deny();
    const { date, minute } = kstParts();
    if (
      minute < 545 ||
      minute > 930 ||
      minute % 5 ||
      marketClosedReason(date, parseAdditionalHolidays(process.env.MARKET_HOLIDAYS))
    )
      return output({ skipped: true });
    if (
      (await db<unknown[]>('balta_radar?trade_date=eq.' + date + '&minute=eq.' + minute + '&select=minute'))
        .length
    )
      return output({ skipped: true });
    const collect=async()=>{
      const data=await rankingFeed('0000','turnover')
      if(!data.rows.some(x=>x.turnover&&x.turnover>0))throw Error('empty ranking')
      return data
    }
    const ranking=await collect().catch(async()=>{
      await measure('retry')
      await new Promise(resolve=>setTimeout(resolve,1200))
      if(kstParts().minute!==minute)throw Error('capture expired')
      return collect()
    });
    if (kstParts().minute !== minute) return output({ ok: false }, 503);
    const stocks = await Promise.all(
      ranking.rows
        .filter((r) => /^\d{6}$/.test(r.code) && r.turnover != null && r.turnover > 0)
        .slice(0, 30)
        .map(async ({ code, name, rate, turnover, volume }, i) => {
          let strength: number | null = null;
          if (i < 5)
            try {
              const result = await kisTerminal(
                '/uapi/domestic-stock/v1/quotations/inquire-ccnl',
                'FHKST01010300',
                { FID_COND_MRKT_DIV_CODE: 'J', FID_INPUT_ISCD: code },
                30000,
              );
              const tick = outputRows(result.output)[0],
                t = String(tick?.stck_cntg_hour);
              const age = minute - (Number(t.slice(0, 2)) * 60 + Number(t.slice(2, 4)));
              if (/^\d{6}$/.test(t) && age >= 0 && age <= 2) strength = numberOf(tick.tday_rltv);
            } catch {
              /* Keep missing ticks distinct from zero. */
            }
          return { code, name, rate, turnover, volume, strength };
        }),
    );
    if (!stocks.length) return output({ ok: false }, 503);
    await db(
      'balta_radar',
      'POST',
      { trade_date: date, minute, stocks, captured_at: ranking.asOf },
      'ignore',
    );
    await measure('radar')
    return output({ ok: true, count: stocks.length });
  } catch (e) {
    await measure("server")
    return failure(e);
  }
}
// The cache contains only market snapshots. Authentication always runs outside it.
async function market(date:string){
 const [raw,sector,frames]=await Promise.all([readRawMarketDay(date),getSectors(date).catch(()=>null),db<Frame[]>('balta_radar?select=minute,stocks&trade_date=eq.'+date+'&order=minute.asc').catch(()=>null)])
 const day=normalizeRows(raw,date).filter(r=>r.session==='REGULAR').map(r=>({...r,investorFlows:undefined}))
 const at=day.find(r=>r.minute===frames?.at(-1)?.minute)
 const value=at&&raw.find(x=>(x as {id:number}).id===at.id) as {market_data?:Record<string,{turnover?:number}>}|undefined
 const a=value?.market_data?.kospi?.turnover,b=value?.market_data?.kosdaq?.turnover
 return {day,sector,frames,marketEok:a&&b&&a>0&&b>0?a+b:null}
}
const latest=unstable_cache(market,['desk-regular'],{revalidate:30})
const archive=unstable_cache(market,['desk-history'],{revalidate:1800})
export async function GET(request: Request) {
  try {
    await requireMember(request);
    const now = kstParts(),
      selected = new URL(request.url).searchParams.get('date');
    if (selected && (!isValidDate(selected) || selected > now.date))
      return output({ error: '날짜를 확인하세요.' }, 400);
    const closed = marketClosedReason(now.date, parseAdditionalHolidays(process.env.MARKET_HOLIDAYS));
    let date = selected || now.date;
    if (!selected && (closed || now.minute < 540)) {
      const [recent] = await db<{ createdat: string }[]>(
        'logs?select=createdat&createdat=lt.' + now.date + '&time=eq.15:30&order=createdat.desc&limit=1',
      );
      if (recent) date = recent.createdat;
    }
    const {day,sector,frames,marketEok}=await (date===now.date?latest:archive)(date);
    const rows = day
      .filter((r) => r.session === 'REGULAR' && (date !== now.date || r.minute <= now.minute))
      .map((r) => ({ ...r, investorFlows: undefined }));
    return output({
      date,
      rows,
      sector,
      marketEok,
      frames: frames ?? [],
      warning: frames === null ? '거래대금 기록에 연결할 수 없습니다.' : '',
      phase: selected
        ? '기록'
        : closed
          ? '휴장'
          : now.minute < 540
            ? '장전'
            : now.minute < 930
              ? '장중'
              : '장마감',
    });
  } catch (e) {
    return failure(e);
  }
}
