import { exchangeClosures } from '@/lib/futures-store';
import { openMinute } from '@/lib/market-calendar';
import {after} from 'next/server'
import {recordSignal} from '@/lib/desk-audit'
import { currentMember } from "@/lib/member-store";
import {assessSymbol} from "@/lib/desk-assessment";
import { kstParts } from "@/lib/balta-model";
import {
  marketClosedReason,
  parseAdditionalHolidays,
} from "@/lib/market-calendar";

import { GET as pulseRoute } from "../pulse/route";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const response = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
const limits = new Map<string, number[]>();
export async function GET(request: Request) {
  const member = await currentMember(request).catch(() => null);
  if (!member) return response({ error: "로그인이 필요합니다." }, 401);
  const code = new URL(request.url).searchParams.get("code") ?? "";
  if (!/^\d{6}$/.test(code))
    return response({ error: "종목코드 6자리를 확인하세요." }, 400);
  const now = kstParts(),
    date = now.date;
  const closed = marketClosedReason(
    date,
    await exchangeClosures(parseAdditionalHolidays(process.env.MARKET_HOLIDAYS)),
  );
  const live = !closed && now.minute >= openMinute(date) && now.minute < 930;
  if (closed || now.minute < openMinute(date))
    return response({
      date,
      code,
      live: false,
      notice: closed || "정규장 시작 전",
    });
  const id = String(member.id),
    stamp = Date.now();
  for (const [key, t] of limits)
    if (t.at(-1)! < stamp - 60000) limits.delete(key);
  const hits = (limits.get(id) ?? []).filter((x) => x > stamp - 60000);
  if (hits.length >= 6)
    return response({ error: "조회가 많습니다. 1분 후 다시 시도하세요." }, 429);
  limits.set(id, [...hits, stamp]);
  const res=await assessSymbol(code,now,live,
    pulseRoute(
      new Request(new URL("/api/market/pulse?date=" + date, request.url), {
        headers: request.headers,
        signal: request.signal,
      }),
    )
      .then((r) => r.json())
      .then((j) => j.pulse)
      .catch(() => null),
  )
  if(live&&res.ok&&new URL(request.url).searchParams.get("view")!=="summary"){
    const snap=await res.clone().json()
    if(snap.live&&snap.candidate&&snap.reference)after(()=>recordSignal(id,code,date,now.minute-1,snap.reference,snap))
  }
  return res
}
