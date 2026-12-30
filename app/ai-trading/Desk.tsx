"use client";
import { openMinute } from '@/lib/market-calendar';
import { marketClosedReason } from '@/lib/market-calendar';
import { useHolidays } from '@/components/dashboard/LiveInterface';
import { journalLink } from "@/lib/journal-link";
import { useEffect, useRef, useState } from "react";
import { periods, type Bar, type Factors, type assess } from "@/lib/intraday";
import { kstParts, minuteLabel } from "@/lib/balta-model";
import s from "./desk.module.css";
type Stock = { code: string; name: string; rate?: number };
type Snapshot = ReturnType<typeof assess> & {
  date: string;
  code: string;
  clock: string;
  live: boolean;
  bars: Bar[];
  estimated: boolean;
  f: Factors;
  market: {
    score: number | null;
    regime: string;
    time: string;
    breadth: string;
  };
};
type Entry = Stock & {
  barMinute?: number;
  date: string;
  time: string;
  price: number;
  reasons: string[];
  close?: number;
};
const fmt = (x?: number | null) =>
  x == null ? "—" : x.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
const pct = (x: number) => (x > 0 ? "+" : "") + x.toFixed(2) + "%";
async function read(url: string, signal?: AbortSignal) {
  const r = await fetch(url, { signal, cache: "no-store" }),
    j = await r.json();
  if (!r.ok) throw Error(j.error || "데이터 조회 실패");
  return j;
}
function Chart({ bars, entry, signal }: { bars: Bar[]; entry:number; signal?:{price:number;minute:number} }) {
  const base=entry>0&&Number.isFinite(entry)?entry:signal?.price;
  const levels=base?[
    {name:entry>0?'모의 진입':'후보 기준',price:base,color:'#e5c484'},
    {name:'익절 +3%',price:base*1.03,color:'#ff8b81'},
    {name:'손절 −2%',price:base*.98,color:'#75b3ff'}
  ]:[];
  const marker=bars.findIndex(r=>r.minute===signal?.minute);
  const lo = Math.min(...bars.map((b) => b.low)),
    hi = Math.max(...bars.map((b) => b.high)),
    vol = Math.max(1,...bars.map((b) => b.volume));
  const floor=Math.min(lo,...levels.map(x=>x.price)),ceiling=Math.max(hi,...levels.map(x=>x.price));
  const y = (p: number) => 142 - ((p - floor) * 130) / (ceiling - floor || 1),
    step = 700 / Math.max(20, bars.length);
  return (
    <>
      <svg
        className={s.chart}
        viewBox="0 0 700 200"
        aria-label="분봉 가격과 거래량"
        role="img"
      >
        {[12, 77, 142, 198].map((h) => (
          <path key={h} d={"M0 " + h + "h700"} stroke="#ffffff17" />
        ))}
        {levels.slice(1).map((v,i)=><rect key={v.name} x={0} width={700} y={i?y(v.price):0} height={i?150-y(v.price):y(v.price)} fill={v.color} opacity={.12}/>)}
        {bars.map((b, i) => (
          <g
            key={b.minute}
            transform={"translate(" + (i + 0.5) * step + " 0)"}
            color={b.close >= b.open ? "#ef8379" : "#6cafff"}
          >
            <title>{minuteLabel(b.minute)+' · 종가 '+fmt(b.close)+' · 거래량 '+fmt(b.volume)}</title>
            <path
              d={"M0 " + y(b.high) + "V" + y(b.low)}
              stroke="currentColor"
            />
            <rect
              x={-step * 0.32}
              y={y(Math.max(b.open, b.close))}
              width={step * 0.64}
              height={Math.max(1, Math.abs(y(b.open) - y(b.close)))}
              fill="currentColor"
            />
            <rect
              x={-step * 0.32}
              width={step * 0.64}
              height={(41 * b.volume) / vol}
              y={198 - (41 * b.volume) / vol}
              fill="currentColor"
              opacity=".5"
            />
          </g>
        ))}
        {levels.map(v=><path key={v.name} d={'M0 '+y(v.price)+'H700'} stroke={v.color} strokeWidth={1.3} strokeDasharray="7 4"/>)}
        {marker>=0&&signal&&<g transform={'translate('+((marker+.5)*step)+' '+y(signal.price)+')'}>
          <title>{minuteLabel(signal.minute)+' 매수 후보 '+fmt(signal.price)+'원'}</title>
          <path d="M0 3l-7 12h14Z" fill="#f2d18e" stroke="#3e3014"/>
          <circle r={3.4} fill="#f2d18e"/>
        </g>}
      </svg>
      {base&&<div style={{display:'flex',gap:'5px 14px',flexWrap:'wrap',fontSize:13}}>
        {levels.map(v=><span style={{color:v.color}} key={v.name}>{v.name} {fmt(v.price)}원</span>)}
        {signal&&marker>=0&&<span>▲ {minuteLabel(signal.minute)} 매수 후보</span>}
      </div>}
      <div className={s.row}>
        <small>{minuteLabel(bars[0].minute)}</small>
        <small>
          저가 {fmt(lo)} · 고가 {fmt(hi)}
        </small>
        <small>{minuteLabel(bars.at(-1)!.minute)}</small>
      </div>
    </>
  );
}
function Journal({ stock, data, report }: { stock: Stock; data: Snapshot | null; report:(item:Entry|undefined)=>void }) {
  const [entries, set] = useState<Entry[]>([]),
    [key, setKey] = useState(""),
    [msg, message] = useState("");
  useEffect(() => {
    read("/api/auth/me")
      .then((j) => {
        if (!j.member?.id) return;
        const k = "balta.paper.v1." + j.member.id;
        const e = JSON.parse(localStorage.getItem(k) || "[]");
        if (Array.isArray(e)) {
          set(e);
          setKey(k);
        }
      })
      .catch(() => message("이 브라우저에서 기록을 열 수 없습니다."));
  }, []);
  useEffect(() => {
    if (!key || !data?.candidate || !data.reference || data.code !== stock.code)
      return;
    const price = data.reference;
    set((old) =>
      old.some((e) => e.date === data.date && e.code === stock.code)
        ? old
        : [
            {
              ...stock,
              date: data.date,
              time: data.clock,
              barMinute: data.bars.at(-1)?.minute,
              price,
              reasons: data.reasons,
            },
            ...old,
          ].slice(0, 50),
    );
  }, [key, data, stock]);
  useEffect(() => {
    if (key)
      try {
        localStorage.setItem(key, JSON.stringify(entries));
      } catch {
        message("저장 공간이 부족합니다.");
      }
  }, [entries, key]);
  useEffect(()=>{
    report(entries.find(e=>e.date===data?.date&&e.code===stock.code&&e.barMinute!=null));
  },[entries,stock.code,data?.date,report]);
  const [busy, working] = useState(false);
  async function review() {
    working(true);
    try {
      const now = kstParts(),
        due = entries.filter(
          (e) =>
            !e.close &&
            (e.date < now.date || (e.date === now.date && now.minute >= 990)),
        );
      let found = 0;
      for (const code of [...new Set(due.map((e) => e.code))].slice(0, 10)) {
        try {
          const j = await read("/api/market/stock-flow?range=3M&code=" + code);
          for (const item of due.filter((e) => e.code === code)) {
            const close = j.rows?.find(
              (r: { date: string }) => r.date === item.date,
            )?.close;
            if (close > 0) {
              set((old) => old.map((e) => (e === item ? { ...e, close } : e)));
              found++;
            }
          }
        } catch {
          continue;
        }
      }
      message(
        due.length
          ? "종가 확인 " + found + "건 · 대기 " + (due.length - found) + "건"
          : "평가할 기록이 없습니다. 당일 종가는 16:30 이후 조회하세요.",
      );
    } finally {
      working(false);
    }
  }
  const returns = entries.flatMap((e) =>
    e.close ? [100 * (e.close / e.price - 1)] : [],
  );
  return (
    <section className={s.panel}>
      <div className={s.row}>
        <h2>장 마감 복기</h2><a href="/lab">연구소 신호 성적표 ↗</a>
        <button disabled={busy} onClick={review}>
          {busy ? "확인 중…" : "종가 확인"}
        </button>
      </div>
      <p>
        이 브라우저에서 관찰한 종목별 첫 진입 후보를 하루 한 번 기록합니다.
        기준가 대비 종가 등락률이며 비용은 제외합니다.
      </p>
      {returns.length > 0 && (
        <p>
          평가 {returns.length}건 · 상승 {returns.filter((n) => n > 0).length}건
          · 평균 {pct(returns.reduce((a, b) => a + b, 0) / returns.length)}
        </p>
      )}
      {msg && <p role="status">{msg}</p>}
      {entries.length === 0 ? (
        <small>저장된 진입 후보가 없습니다.</small>
      ) : (
        entries.map((e) => (
          <details key={e.date + e.code}>
            <summary>
              {e.date} {e.time} · {e.name} ·{" "}
              {e.close ? pct((e.close / e.price - 1) * 100) : "미평가"}
            </summary>
            <p>
              기준 {fmt(e.price)} → 종가 {fmt(e.close)} ·{" "}
              {e.reasons.join(" / ")}
            </p>
            {e.barMinute != null && <a className="ds-logtrade" href={journalLink(e,{date:e.date,minute:e.barMinute,price:e.price})}>후보 기준으로 일지 작성 ↗</a>}
            {e.close && e.close < e.price && (
              <p>
                복기 항목 ·{" "}
                {e.reasons.includes("돌파")
                  ? "돌파 이후 가격 유지 실패 여부"
                  : "반등 이후 재하락 여부"}
                와 장중 수급 반전을 확인하세요. 종가만으로 원인을 확정할 수
                없습니다.
              </p>
            )}
          </details>
        ))
      )}
    </section>
  );
}
export default function Desk() {
  const holidays=useHolidays();
  const [saved,report]=useState<Entry>();
  const [stock, select] = useState<Stock>({ code: "005930", name: "삼성전자" }),
    [query, search] = useState(""),
    [list, stocks] = useState<Stock[]>([]),
    [notice, tell] = useState(""),
    [error, warn] = useState(""),
    [request, setRequest] = useState<'loading'|'ready'|'failed'>('loading'),
    [snap, show] = useState<Snapshot | null>(null),
    [entry, setEntry] = useState(""),
    [version, reload] = useState(0),
    [time, asOf] = useState("");
  useEffect(()=>{const code=new URLSearchParams(location.search).get('code');if(code&&/^\d{6}$/.test(code)){select({code,name:code});search(code)}},[])
  useEffect(() => {
    const ctrl = new AbortController();
    function load() {
      if (document.hidden) return;
      read(
        query.trim()
          ? "/api/market/stocks?q=" + encodeURIComponent(query.trim())
          : "/api/market/ranking?sort=turnover",
        ctrl.signal,
      )
        .then((j) => {
          if (!ctrl.signal.aborted) {
            const match = j.rows.find((x: Stock)=>x.code===query.trim())
            if(match)select(old=>old.code===match.code&&old.name===old.code?match:old)
            stocks(
              j.rows.filter((x: Stock) => /^\d{6}$/.test(x.code)).slice(0, 10),
            );
            asOf(kstParts(new Date(j.asOf)).clock);
            tell(j.rows.length ? "" : "검색 결과가 없습니다.");
          }
        })
        .catch(() => {
          if (!ctrl.signal.aborted) {
            stocks([]);
            tell("목록을 가져오지 못했습니다.");
          }
        });
    }
    stocks([]);
    tell("조회 중…");
    const t = setTimeout(load, 250),
      i = query.trim()
        ? undefined
        : setInterval(() => {
            const t = kstParts();
            if (!marketClosedReason(t.date,holidays) && t.minute >= openMinute(t.date) && t.minute <= 930) load();
          }, 60000);
    return () => {
      clearInterval(i);
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, version, holidays]);
  useEffect(() => {
    let done = false,
      timer: number,
      ctrl: AbortController;
    async function load() {
      clearTimeout(timer);
      ctrl?.abort();
      if (document.hidden) return;
      const current = (ctrl = new AbortController());
      setRequest("loading");
      warn("조회 중…");
      let delay = 0;
      try {
        const j = await read(
          "/api/market/ai-trading?code=" + stock.code,
          current.signal,
        );
        if (done || current.signal.aborted) return;
        if (!j.live && (j.notice || j.blocked === "정규장 종료")) {
          const t=kstParts();
          delay = marketClosedReason(t.date,holidays)||t.minute>=930 ? 900000 :
            Math.min(300000,Math.max(10000,(openMinute(t.date)-t.minute)*60000-Date.now()%60000+2000));
        }
        setRequest("ready");
        show(j.bars?.length ? j : null);
        warn(
          j.notice
            ? j.date + " · " + j.notice + " · 정규장에 신호가 표시됩니다."
            : "",
        );
      } catch (e) {
        if (!done && !current.signal.aborted) {
          setRequest("failed");
          show(null);
          warn(e instanceof Error ? e.message : "조회 실패");
        }
      } finally {
        if (!done && !current.signal.aborted)
          timer = window.setTimeout(
            load,
            delay || 62000 - (Date.now() % 60000),
          );
      }
    }
    load();
    document.addEventListener("visibilitychange", load);
    return () => {
      done = true;
      clearTimeout(timer);
      ctrl?.abort();
      document.removeEventListener("visibilitychange", load);
    };
  }, [stock.code, version, holidays]);
  const rail=useRef<HTMLDivElement>(null);
  function slide(by:number){
    const el=rail.current;
    if(el)el.scrollBy({left:by*Math.max(96,el.clientWidth*.74),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  }
  useEffect(()=>{if(rail.current)rail.current.scrollLeft=0},[query]);
  const d = snap?.code === stock.code ? snap : null,
    b = d?.bars.at(-1);
  const gain =
    b && Number(entry) > 0 ? 100 * (b.close / Number(entry) - 1) : null;
  function choose(x: Stock) {
    if (x.code !== stock.code) {
      setEntry("");
      show(null);
      window.history.replaceState(null,'','/ai-trading?code='+x.code);
      select(x);
    }
  }
  return (
    <main className={s.desk}>
      <div className={s.row}>
        <div>
          
          <h1>AI 매매</h1>
        </div>
        <button onClick={() => reload((v) => v + 1)}>새로고침 ↻</button>
      </div>
      <p>
        정규장 1분 간격 · 규칙 기반 모의 신호 · 주문 전송 없음
      </p>
      <div className={s.layout}>
        <section className={s.panel+" bt-ai-picker"}>
          <div className={s.row}><h2>{query ? "종목 검색" : "거래대금 상위"}</h2>
          {list.length>1&&<div className={s.arrows}><button aria-label="이전 종목 목록" onClick={()=>slide(-1)}>‹</button><button aria-label="다음 종목 목록" onClick={()=>slide(1)}>›</button></div>}</div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (list[0]) choose(list[0]);
            }}
          >
            <input
              type="search"
              aria-label="종목명 또는 코드"
              placeholder="종목명 또는 코드"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </form>
          <small>{notice || "조회 " + time + " KST"}</small>
          <div ref={rail} className={s.list}>
            {list.map((x) => (
              <button
                key={x.code}
                aria-pressed={x.code === stock.code}
                onClick={() => choose(x)}
              >
                <span>{x.name}</span>
                <small>{x.rate == null ? x.code : pct(x.rate)}</small>
              </button>
            ))}
          </div>
        </section>
        <div className={s.stack}>
          <section className={s.panel}>
            <div className={s.row}>
              <h2>
                {stock.name} <small>{stock.code}</small>
              </h2>
              {d&&b && <strong className={s.readPrice}>{fmt(b.close)}원<small>{d.date.slice(5)} · {minuteLabel(b.minute)} 분봉 종가</small></strong>}
            </div>
            {error && request!=='loading' && <p role="status">{error}</p>}
            <div className={s.verdict} data-signal={!!d?.live&&!!d.candidate&&!error}>
              <strong role="status">{request==='loading'?(d?'갱신 중':'조회 중'):request==='failed'?'조회 오류':!d?'자료 대기':!d.live?'저장 기록':d.candidate?'매매 후보':d.blocked?'판단 보류':'관망'}</strong>
              <span>{request==='loading'?'분봉 확인 중':request==='failed'?'다시 조회해 주세요':d?.blocked??(d?.live?'정규장 · 1분 단위':'실시간 판단 대기')}</span>
            </div>
            <div className="ds-stage" aria-label="분석 진행 상황">
             <span data-lit={!!b}>분봉 수집</span>
             <span data-lit={!!d&&!!b&&!d.blocked}>조건 검증</span>
             <span data-lit={!!d?.candidate}>{d?.candidate?'후보 발견':d?.blocked?'판단 보류':d?'관망':'수신 대기'}</span>
            </div>
            <div className={s.journal}><a className="ds-logtrade" href={journalLink(stock,!error && d?.live && d.candidate && d.reference && b ?
              {date:d.date,minute:b.minute,price:d.reference}:undefined)}>매매일지에 기록 ↗</a><a href="/recap#signals">신호 성과 ↗</a></div>
            {d && b && (
              <>
                <small>
                  {d.date}　분봉 {minuteLabel(b.minute)}　조회 {d.clock.slice(0,5)} KST
                </small>
                <Chart bars={d.bars} entry={Number(entry)} signal={
                  saved?.code===d.code&&saved.date===d.date&&saved.barMinute!=null
                  ?{price:saved.price,minute:saved.barMinute}
                  :d.candidate&&d.reference?{price:d.reference,minute:b.minute}:undefined
                }/>
                <div className={s.frames}>
                  {periods.map((n, i) => (
                    <div key={n} data-dir={!d.frames[i]?.rate?'flat':d.frames[i]!.rate>0?'up':'down'}>
                      {n}분<b>{d.frames[i] ? pct(d.frames[i]!.rate) : "—"}</b>
                    </div>
                  ))}
                </div>
                <p>최근 확정 분봉 기준 구간 수익률 · 구간 내 누락 시 미표시</p>
                <div className={s.call}>
                  <strong>
                    {d.blocked ??
                      (d.candidate
                        ? "진입 후보 · 기준 " + fmt(d.reference) + "원"
                        : "관망")}
                  </strong>
                  <p>충족 {d.reasons.length} / 9 · 외인·기관 합산 순매수와 체결·호가 우위 필수</p>
                  <ul className={s.checks} aria-label="판단 조건별 확인 결과">
                    {d.checks?.map(x=><li key={x.label} data-pass={String(x.passed)}>
                      <span>{x.label}</span><b>{x.passed===null?'미확인':x.passed?'충족':'미충족'}</b>
                    </li>)}
                  </ul>
                </div>
                <label>
                  모의 보유 평균가 (원)
                  <input
                    type="number"
                    min="1"
                    placeholder="직접 입력"
                    value={entry}
                    onChange={(e) => setEntry(e.target.value)}
                  />
                </label>
                {gain !== null && (
                  <p>
                    {pct(gain)} ·{" "}
                    {!d.live
                      ? "실시간 판단 중지"
                      : (d.blocked ??
                        (gain <= -2
                          ? "손절선 도달"
                          : gain >= 3
                            ? "익절선 도달"
                            : "보유 관찰"))}{" "}
                    · 모의 기준 −2% / +3%
                  </p>
                )}
                <details>
                  <summary>신호 계산 기준</summary>
                  <p>
                    최근 15분 고점 돌파, 눌림 반등, 하락 후 반전 중 하나와
                    외인·기관 합산 순매수, 체결강도 100 이상, 매수 잔량 우위
                    또는 균형이 필요합니다. 거래량 1.5배 및 누적 거래대금 증가,
                    프로그램 매수 등 총 9개 조건 중 5개 이상 충족 시 표시합니다.
                    시장 위험·투매, 자료 지연, 필수 수급 누락 시 보류합니다.
                    임계값은 실험용입니다.
                  </p>
                </details>
              </>
            )}
          </section>
          {d && b && (
            <section className={s.panel}>
              <div className={s.row}>
                <h2>시장과 수급</h2>
                <small>
                  Pulse {fmt(d.market.score)} · {d.market.regime}
                </small>
              </div>
              <p>
                시장폭 {d.market.breadth || "—"} ·{" "}
                {d.market.time || "시각 미확인"}
              </p>
              <div className={s.metrics}>
                {[
                  ["외국인", d.f.foreign],
                  ["기관", d.f.institution],
                  ["개인", d.f.personal],
                  ["프로그램", d.f.program],
                  ["매수 잔량", d.f.bid],
                  ["매도 잔량", d.f.ask],
                  ["체결강도 (%)", d.f.strength],
                  ["거래량 (배)", d.ratio],
                  [
                    "누적 거래대금 (억)",
                    b.amount == null ? null : b.amount / 1e8,
                  ],
                ].map(([name, v]) => (
                  <div key={name}>
                    {name}
                    <b>{fmt(v as number | null)}</b>
                  </div>
                ))}
              </div>
              <p>
                수량 단위는 주입니다.{" "}
                {d.estimated ? "외국인·기관은 KIS 가집계입니다. " : ""}투자자별
                집계는 분봉보다 늦을 수 있으며 미제공 값은 —로 표시합니다.
              </p>
            </section>
          )}
          <Journal stock={stock} data={d} report={report} />
        </div>
      </div>
    </main>
  );
}
