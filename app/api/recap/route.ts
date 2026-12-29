import {unstable_cache} from 'next/cache';
import {db,requireMember,output,failure} from '@/lib/member-store';
import {kstParts,moveDate} from '@/lib/balta-model';
import {parseAdditionalHolidays} from '@/lib/market-calendar';
import {exchangeClosures} from '@/lib/futures-store';
import {annual,type Signal,type Archive} from '@/lib/annual';
const archive=unstable_cache(async(y:number)=>db<Archive>('rpc/balta_recap','POST',{y}),['recap-v1'],{revalidate:300});
export async function GET(request:Request){
 try{
 const {id}=await requireMember(request),now=kstParts(),current=Number(now.date.slice(0,4));
 const year=Number(new URL(request.url).searchParams.get('year')||current);
 if(!Number.isInteger(year)||year<2026||year>current)return output({error:'조회 연도를 확인하세요.'},400);
 const until=year<current?year+'-12-31':now.minute<930?moveDate(now.date,-1):now.date;
 const [raw,extra,rows]=await Promise.all([archive(year),exchangeClosures(parseAdditionalHolidays(process.env.MARKET_HOLIDAYS)),
 db<Signal[]>('balta_signal_audit?member_id=eq.'+id+'&trade_date=gte.'+year+'-01-01&trade_date=lte.'+year+'-12-31&select=trade_date,minute,price,p5,p15,p30,p60,conditions&order=trade_date.desc,minute.desc,code&limit=1000').catch(()=>null)]);
 return output({...annual(raw,year,until,extra),signals:rows??[],limited:rows?.length===1000,signalError:!rows});
 }catch(err){return failure(err)}
}