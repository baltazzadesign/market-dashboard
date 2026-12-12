import { currentMember } from "@/lib/member-store";
import { kisTerminal, outputRows } from "@/lib/kis-terminal";
import { kstParts, minuteLabel, timeToMinute } from "@/lib/balta-model";
import {
  marketClosedReason,
  parseAdditionalHolidays,
} from "@/lib/market-calendar";
import { barsOf, assess, numberOf } from "@/lib/intraday";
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
    parseAdditionalHolidays(process.env.MARKET_HOLIDAYS),
  );
  const live = !closed && now.minute >= 540 && now.minute < 930;
  if (closed || now.minute < 540)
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
  const base = { FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: code };
  const quote = (
    path: string,
    tr: string,
    p: Record<string, string> = base,
    field = "output",
  ) =>
    kisTerminal("/uapi/domestic-stock/v1/quotations/" + path, tr, p, 30000)
      .then((b) => outputRows(b[field]))
      .catch(() => []);
  const end = Math.min(930, now.minute);
  const pages = [0, 30, 60]
    .filter((offset) => end - offset >= 540)
    .map((offset) =>
      quote(
        "inquire-time-itemchartprice",
        "FHKST03010200",
        {
          ...base,
          FID_INPUT_HOUR_1: minuteLabel(end - offset).replace(":", "") + "00",
          FID_PW_DATA_INCU_YN: "N",
          FID_ETC_CLS_CODE: "",
        },
        "output2",
      ),
    );
  const [rows, book, ticks, flows, est, prog, pulse] = await Promise.all([
    Promise.all(pages),
    quote("inquire-asking-price-exp-ccn", "FHKST01010200", base, "output1"),
    quote("inquire-ccnl", "FHKST01010300"),
    quote("inquire-investor", "FHKST01010900"),
    quote(
      "investor-trend-estimate",
      "HHPTJ04160200",
      { MKSC_SHRN_ISCD: code },
      "output2",
    ),
    quote("program-trade-by-stock", "FHPPG04650101"),
    pulseRoute(
      new Request(new URL("/api/market/pulse?date=" + date, request.url), {
        headers: request.headers,
        signal: request.signal,
      }),
    )
      .then((r) => r.json())
      .then((j) => j.pulse)
      .catch(() => null),
  ]);
  const bars = barsOf(rows.flat(), date, now.minute);
  if (!bars.length)
    return response(
      {
        error:
          "오늘의 확정 분봉이 없습니다. 장 시작 시각이나 시세 연결을 확인하세요.",
      },
      503,
    );
  const same = flows.find((r) => r.stck_bsop_date === date.replaceAll("-", ""));
  const estimate = est
    .filter(
      (r) =>
        numberOf(r.frgn_fake_ntby_qty) !== null &&
        numberOf(r.orgn_fake_ntby_qty) !== null,
    )
    .sort((a, b) => Number(b.bsop_hour_gb) - Number(a.bsop_hour_gb))[0];
  const fresh = (x: unknown) => {
    const t = String(x).replaceAll(":", "");
    if (!/^\d\d[0-5]\d(\d\d)?$/.test(t)) return false;
    const age = now.minute - Number(t.slice(0, 2)) * 60 - Number(t.slice(2, 4));
    return age >= 0 && age <= 2;
  };
  const f = {
    foreign: numberOf(estimate?.frgn_fake_ntby_qty ?? same?.frgn_ntby_qty),
    institution: numberOf(estimate?.orgn_fake_ntby_qty ?? same?.orgn_ntby_qty),
    personal: numberOf(same?.prsn_ntby_qty),
    strength: fresh(ticks[0]?.stck_cntg_hour)
      ? numberOf(ticks[0]?.tday_rltv)
      : null,
    program: fresh(prog[0]?.bsop_hour)
      ? numberOf(prog[0]?.whol_smtn_ntby_qty)
      : null,
    bid: fresh(book[0]?.aspr_acpt_hour)
      ? numberOf(book[0]?.total_bidp_rsqn)
      : null,
    ask: fresh(book[0]?.aspr_acpt_hour)
      ? numberOf(book[0]?.total_askp_rsqn)
      : null,
  };
  const market = {
    score: numberOf(pulse?.score),
    regime: String(pulse?.regime ?? "판정 대기"),
    time: pulse?.time,
    breadth: pulse?.factors?.[0]?.detail,
    fresh:
      pulse?.date === date &&
      fresh(pulse.time) &&
      timeToMinute(pulse.time) >= 540,
  };
  const result = assess(bars, f, market, now.minute);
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
    ...(!active
      ? {
          candidate: false,
          reference: null,
          blocked: live ? "분 전환 · 갱신 대기" : "정규장 종료",
        }
      : {}),
  });
}
