import { exchangeClosures } from '@/lib/futures-store';
import { monthClosedDates, parseAdditionalHolidays } from "@/lib/market-calendar";
import { readHistory } from "@/lib/market-history-data";
import { validMonth, shiftMonth, monthEnd } from "@/lib/market-history-model";
import { marketError, MarketDataError } from "@/lib/balta-data";
import { kstParts } from "@/lib/balta-model";
import { hasDashboardAccess } from "@/lib/balta-access";
import { readCalendarCloses } from "@/lib/calendar-closes";
export const dynamic="force-dynamic";
export async function GET(request:Request){
  if(!(await hasDashboardAccess(request)))return Response.json({ok:false,error:"로그인이 필요합니다."},{status:401});
  try{
    const query=new URL(request.url).searchParams,month=query.get("month")||kstParts().date.slice(0,7);
    if(!validMonth(month)||month>kstParts().date.slice(0,7))throw new MarketDataError("조회 월을 확인해 주세요.",400);
    const months=Number(query.get("months")??3);
    if(!Number.isInteger(months)||months<3||months>24)throw new MarketDataError("조회 기간은 3~24개월입니다.",400);
    const start=shiftMonth(month,-months)+"-01",end=monthEnd(month);
    const holidays = await exchangeClosures(parseAdditionalHolidays(process.env.MARKET_HOLIDAYS));
    if(query.get("view")==="closes")return Response.json(await readCalendarCloses(month,holidays),{headers:{"Cache-Control":"private, max-age=300"}});
    const [days, calendar] = await Promise.all([
      readHistory(start, end, request.signal),
      query.get("closes") === "1" ? readCalendarCloses(month, holidays) : undefined,
    ]);
    return Response.json({ok:true,month,start,end,days,calendar,closedDates:monthClosedDates(month,holidays),holidayCalendarYear:Number(month.slice(0,4)),asOf:kstParts().clock},{headers:{"Cache-Control":"private, no-store"}});
  }catch(error){return marketError(error);}
}
