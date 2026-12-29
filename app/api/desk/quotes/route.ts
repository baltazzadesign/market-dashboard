import { failure, requireMember, output, throttle } from '@/lib/member-store';
import {kisTerminal,outputRows} from '@/lib/kis-terminal';
import {numberOf} from '@/lib/intraday';
import {kstParts} from '@/lib/balta-model';
import {marketClosedReason,openMinute,parseAdditionalHolidays} from '@/lib/market-calendar';
import { readTape } from '@/lib/desk-server';
async function direction(code:string,now:ReturnType<typeof kstParts>){
  const estimate=now.minute<930;
  if(now.minute<openMinute(now.date)||marketClosedReason(now.date,parseAdditionalHolidays(process.env.MARKET_HOLIDAYS)))return null;
  const day=now.date.replaceAll('-','');
  const result=estimate
    ?await kisTerminal('/uapi/domestic-stock/v1/quotations/investor-trend-estimate','HHPTJ04160200',{MKSC_SHRN_ISCD:code},90000)
    :await kisTerminal('/uapi/domestic-stock/v1/quotations/inquire-investor','FHKST01010900',{FID_COND_MRKT_DIV_CODE:'J',FID_INPUT_ISCD:code},300000);
  const row=estimate?outputRows(result.output2).filter(x=>(!x.stck_bsop_date||x.stck_bsop_date===day)&&numberOf(x.frgn_fake_ntby_qty)!=null&&numberOf(x.orgn_fake_ntby_qty)!=null).sort((a,b)=>Number(b.bsop_hour_gb)-Number(a.bsop_hour_gb))[0]:outputRows(result.output).find(x=>x.stck_bsop_date===day);
  if(!row)return null;
  const f=numberOf(estimate?row.frgn_fake_ntby_qty:row.frgn_ntby_qty);
  const i=numberOf(estimate?row.orgn_fake_ntby_qty:row.orgn_ntby_qty);
  return f==null||i==null?null:{f,i,estimate,date:now.date,time:now.time}
}
export async function GET(request: Request) {
  try {
    const { id } = await requireMember(request);
    const codes = [
      ...new Set(
        (new URL(request.url).searchParams.get('codes') ?? '').split(',').filter((c) => /^\d{6}$/.test(c)),
      ),
    ].slice(0, 5);
    await throttle('desk-tape:' + id, 75);
    const items = [];
    const now=kstParts(),flowOnly=new URL(request.url).searchParams.get('view')==='direction';
    for (const code of codes) {
      if (request.signal.aborted) break;
      if(flowOnly){
        const value=await direction(code,now).catch(()=>null);
        if(value)items.push({code,...value});
        continue
      }
      items.push(await readTape(code).catch(() => ({ code, bars: [] })));
    }
    return output({ items });
  } catch (e) {
    return failure(e);
  }
}
