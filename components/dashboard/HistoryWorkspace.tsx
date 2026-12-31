"use client";
import CalendarAgenda, {AgendaSwitch, DayEvents, EventLabel} from "./CalendarAgenda";
import {calendarEvents, hasAgenda, LAST_MONTH, type CalendarEvent} from "@/lib/calendar-agenda";
import {SameDay} from './SameDay';
import {useChoice,isFlag} from '../desk/Device';
import {calendarPulse,calendarTone,calendarBackground,type CalendarCloses,type CalendarSelection} from "@/lib/calendar-presentation";
import CalendarCloseComparison, { type DateSlot } from "./CalendarCloseComparison";
import Link from "next/link";
import { marketClosedReason, maintainedCalendar, monthWeekdaySlots } from "@/lib/market-calendar";
import dynamic from "next/dynamic";
import {useEffect,useMemo,useRef,useState} from "react";
import {Brand,Icon} from "./Icon";
import {Modal} from "./Modal";
import MarketCalendarImageButton from "./MarketCalendarImageButton";
import {useMarketFeed} from "./useMarketFeed";
import {buildMarketEvents} from "@/lib/balta-signals";
import {kstParts,formatNumber as n,valueClass,isValidDate,OPEN_MINUTE,CLOSE_MINUTE,record} from "@/lib/balta-model";
import {shiftMonth,monthEnd,validMonth,monthlyReport,estimatePositions,investors,investorNames,type DailyMarket,type Market} from "@/lib/market-history-model";
import type {ChartKind,Domain} from "./chart-model";
const HistoryCharts=dynamic(()=>import("./HistoryCharts"),{ssr:false,loading:()=> <div className="chart-loading">차트 준비 중</div>});
const MarketChart=dynamic(()=>import("./MarketCharts"),{ssr:false,loading:()=> <div className="chart-loading">차트 준비 중</div>});
const weekdays = ['월', '화', '수', '목', '금'];
const colors={foreign:"#5294ff",institution:"#ff545f",individual:"#f2ce53"};
type Tab="calendar"|"review"|"positions";
const tabNames:Record<Tab,string>={calendar:"시장 캘린더",review:"월간 종합 평가",positions:"추정 포지션"};
function pct(value:number|null){return value===null?"—":n(value,2,true)+"%";}
function money(value:number|null){return value===null?"—":Math.abs(value)>=10000?n(value/10000,2,true)+"조":n(value,0,true)+"억";}
function Stat({label,value,detail,tone=""}:{label:string;value:string;detail?:string;tone?:string}){return <div className="history-stat"><span>{label}</span><strong className={"num "+tone}>{value}</strong>{detail&&<small>{detail}</small>}</div>;}
function eventIcon(k?:number|null,q?:number|null){
 const x=Math.max(k??0,q??0),y=Math.min(k??0,q??0);
 const label=x>=2&&y<=-2?'양 지수 엇갈림':x>=2?'2% 이상 상승':y<=-2?'2% 이상 하락':'';
 return label?<span title={label} aria-label={label} style={{color:x>=2&&y<=-2?'#efd391':x>=2?'#ff9a8e':'#89beff'}}> {x>=2&&y<=-2?'◆':x>=2?'▲':'▼'}</span>:null;
}
function DayDetail({date,onClose,agenda}:{date:string;onClose:()=>void;agenda:CalendarEvent[]}){
  const feed=useMarketFeed(date,false,false),[kind,setKind]=useState<ChartKind>("flow"),[domain,setDomain]=useState<Domain>([OPEN_MINUTE,CLOSE_MINUTE]);
  const events=useMemo(()=>buildMarketEvents(feed.rows),[feed.rows]);
  return <Modal open className="bt-date-sheet ds-sheet" onClose={onClose} title={date+" · 장중 상세"} wide><div className="history-detail">
    <div className="toolbar"><div className="segmented">{([['flow','투자자 수급'],['kospi','KOSPI'],['kosdaq','KOSDAQ'],['breadth','시장폭'],['score','시장폭 점수']] as [ChartKind,string][]).map(([key,label])=><button key={key} onClick={()=>setKind(key)} className={key===kind?"active":""} aria-pressed={key===kind}>{label}</button>)}</div><Link href={"/daily?date="+date} className="button small">일별 분석 열기</Link><Link href={"/daily?date="+date+"#closing-report"} className="button small">일일 리포트</Link><Link href={"/replay?date="+date} className="button small">복기 · 메모</Link><Link href={"/research?date="+date} className="button small">시장 리서치</Link></div>
    {agenda.length>0&&<details className="bt-compare"><summary>이날 일정 {agenda.length}건 · {agenda[0].title}</summary><DayEvents events={agenda}/></details>}
    <SameDay key={date} date={date}/>
    {feed.loading?<div className="chart-loading">장중 기록 조회 중</div>:feed.error?<div className="empty-state" role="alert"><strong>{feed.error}</strong><button className="button" onClick={()=>void feed.refresh(true)}>다시 시도</button></div>:!feed.rows.length?<div className="empty-state"><strong>저장된 장중 기록이 없습니다.</strong><p>해당 날짜가 휴장일인지 또는 수집이 누락되었는지 확인해 주세요.</p></div>:<MarketChart rows={feed.rows} kind={kind} domain={domain} onDomainChange={setDomain} events={events} showMarkers onReset={()=>setDomain([OPEN_MINUTE,CLOSE_MINUTE])} dataCaption="저장된 장중 기록"/>}
    <p className="history-footnote">장중 수급은 KOSPI·KOSDAQ 합계입니다. 월간 화면의 시장별 수급과 범위가 다릅니다.</p>
  </div></Modal>;
}
export default function HistoryWorkspace({ initialDate, initialTab, initialAgenda=false, initialMonth }: { initialDate: string; initialTab: Tab; initialAgenda?: boolean; initialMonth?:string }){
  const [cards,setCards]=useChoice<boolean>("calendar.mobileCards",false,isFlag);
  const calendarPanel=useRef<HTMLElement>(null);
  const [heat,setHeat]=useState<Market>('kospi');
  const gesture=useRef<{x:number;y:number}|null>(null);
  const [compact,setCompact]=useChoice<boolean>("calendar.compact",false,isFlag);
  const [closedDates,setClosedDates]=useState<Record<string,string>>({});
  const [today,setToday]=useState(initialDate),[month,setMonth]=useState(initialMonth??initialDate.slice(0,7)),[market,setMarket]=useState<Market>("kospi"),[tab,setTab]=useState<Tab>(initialTab);
  const [agenda,setAgenda]=useState(initialAgenda);
  const [agendaDate,setAgendaDate]=useState<string>();
  const currentMonth=today.slice(0,7);
  const limit=tab==="calendar"&&currentMonth<LAST_MONTH?LAST_MONTH:currentMonth;
  const showAgenda=tab==="calendar"&&agenda&&hasAgenda(month);
  const monthEvents=useMemo(()=>calendarEvents(month,closedDates),[month,closedDates]);
  const eventsOn=(date:string)=>monthEvents.filter(e=>e.date===date);
  const [lookback,setLookback]=useState(3),[days,setDays]=useState<DailyMarket[]>([]),[reload,setReload]=useState(0),[asOf,setAsOf]=useState("");
  const [detail,setDetail]=useState<string|null>(null);
  const [settled, setSettled] = useState({ key: '', error: '' });
  const rangeKey = [month, lookback, today].join('/');
  const [range, setRange] = useState({ key: '', start: '', end: '' });
  const start = range.key === rangeKey ? range.start : shiftMonth(month,1-lookback)+'-01';
  const end = range.key === rangeKey ? range.end : (monthEnd(month)<today ? monthEnd(month) : today);
  const setStart = (date: string) => setRange({ key: rangeKey, start: date, end });
  const setEnd = (date: string) => setRange({ key: rangeKey, start, end: date });
  const [closes, setCloses] = useState<CalendarCloses>({});
  const [loadedCalendarMonth, setLoadedCalendarMonth] = useState('');
  const [missingMarkets, setMissingMarkets] = useState<Market[]>([]);
  const [selection, setSelection] = useState<CalendarSelection>({ A: '', B: '' });
  const [picking, setPicking] = useState<DateSlot | null>(null);
  const includeCloses = tab === "calendar";
  const query = "/api/market/history?month="+month+"&months="+Math.max(3,lookback)+(includeCloses?"&closes=1":"");
  const requestKey = query + '/' + reload;
  const loading = !showAgenda && settled.key !== requestKey;
  const error = loading ? '' : settled.error;
  function selectDay(date: string) {
    if (!picking) { setDetail(date); return; }
    setSelection(current => ({ ...current, [picking]: date }));
    setPicking(picking === 'A' && !selection.B ? 'B' : picking === 'B' && !selection.A ? 'A' : null);
  }
  useEffect(()=>{
    if(showAgenda)return;
    const controller=new AbortController();let active=true;
    fetch(query,{cache:"no-store",signal:controller.signal}).then(async res=>{
      if(res.status===401){window.location.assign("/login");return;}
      const body=record(await res.json());if(!res.ok||body.ok!==true||!Array.isArray(body.days))throw new Error(String(body.error??"시장 기록을 조회하지 못했습니다."));
      if(active){setDays(body.days as DailyMarket[]);setClosedDates(record(body.closedDates) as Record<string,string>);setAsOf(String(body.asOf??""));}
      if (active && includeCloses) {
        setLoadedCalendarMonth(month);
        const calendar = record(body.calendar);
        const incoming = record(calendar.closes) as CalendarCloses;
        setCloses(previous => {
          const next = { ...previous };
          for (const [date, quotes] of Object.entries(incoming)) next[date] = { ...previous[date], ...quotes };
          return next;
        });
        setMissingMarkets(Array.isArray(calendar.missing) ? calendar.missing as Market[] : []);
      }
      if (active) setSettled({ key: requestKey, error: '' });
    }).catch(e=>{if(active)setSettled({ key: requestKey, error: e instanceof Error ? e.message : "조회 오류" });});
    return()=>{active=false;controller.abort();};
  },[month,query,requestKey,includeCloses,showAgenda]);
  useEffect(()=>{if(!month||month!==today.slice(0,7))return;const id=setInterval(()=>{if(!document.hidden){const d=kstParts().date;setToday(d);setReload(v=>v+1);}},60000);return()=>clearInterval(id);},[month,today]);
  const report=useMemo(()=>monthlyReport(days,month,market),[days,month,market]);
  const positions=useMemo(()=>estimatePositions(days,market,start,end),[days,market,start,end]);
  const byDate=useMemo(()=>new Map(report.days.map(d=>[d.date,d])),[report.days]);
  const dates=useMemo(()=>monthWeekdaySlots(month),[month]);
  const summary=report.current;
  const todayTarget=useRef<HTMLButtonElement>(null);
  const centered=useRef('');
  useEffect(()=>{
    if(showAgenda||tab!=='calendar'||cards||loadedCalendarMonth!==month||month!==today.slice(0,7)){centered.current='';return}
    const el=todayTarget.current;
    if(!el||!el.offsetWidth||centered.current===today||!matchMedia('(max-width:760px)').matches)return;
    centered.current=today;
    const box=el.getBoundingClientRect();
    if(box.bottom>innerHeight-80&&window.scrollY<100)window.scrollBy({top:box.bottom-innerHeight+90,behavior:'instant'})
  },[month,loadedCalendarMonth,today,cards,tab,loading,showAgenda]);
  function changeMonth(value:string){
    if(!validMonth(value)||value>limit||value<"2000-01")return;
    setAgendaDate(undefined);
    if(value>currentMonth)setAgenda(true);
    if(!hasAgenda(value))setAgenda(false);
    setMonth(value);
  }
  function openAgenda(date?:string){
    const target=date?.slice(0,7)??(hasAgenda(month)?month:hasAgenda(currentMonth)?currentMonth:LAST_MONTH);
    setMonth(target);setAgendaDate(date);setAgenda(true);setPicking(null);
  }
  function showMarket(){
    if(month>currentMonth)setMonth(currentMonth);
    setAgenda(false);setAgendaDate(undefined);
  }
  function changeTab(value:Tab){
    if(value!=="calendar")showMarket();
    setTab(value);
  }
  return <div className="workspace history-workspace">
    <a className="skip-link" href="#main-content">본문으로 이동</a>
    <aside className="sidebar" aria-label="주 메뉴"><Link href="/"><Brand/></Link><div className="workspace-label">MARKET</div><nav className="nav-list"><Link className="nav-link" href="/" title="시장 대시보드"><Icon name="grid"/><span className="nav-label">시장 대시보드</span></Link><Link className="nav-link" href="/daily" title="일별 분석"><Icon name="chart"/><span className="nav-label">일별 분석</span></Link>{(Object.keys(tabNames) as Tab[]).map(key=><button key={key} title={tabNames[key]} className={"nav-link"+(tab===key?" active":"")} aria-pressed={tab===key} onClick={()=>changeTab(key)}><Icon name={key==="calendar"?"calendar":key==="review"?"layers":"chart"}/><span className="nav-label">{tabNames[key]}</span></button>)}</nav><div className="workspace-label reading-label">BALTA ARCHIVE</div><nav className="nav-list reading-nav" aria-label="발타 아카이브"><a className="nav-link" href="/baltagyeong.html"><Icon name="book"/><span className="nav-label">발타경</span></a><Link className="nav-link" href="/balta-jungyong"><Icon name="balance"/><span className="nav-label">발타 중용</span></Link></nav><div className="sidebar-bottom"><div className="sidebar-note"><Icon name="layers"/><span><strong>KR MARKET</strong>KOSPI · KOSDAQ</span></div></div></aside>
    <header className="topbar"><div className="mobile-brand"><Link href="/"><Brand/></Link></div><div className="breadcrumb"><Icon name="layers" size={15}/><span>워크스페이스</span><Icon name="right" size={12}/><strong>{tabNames[tab]}</strong></div><div className="topbar-meta"><nav className="topbar-reading-links compact-reading-links" aria-label="발타 문서"><a className="reading-link" href="/baltagyeong.html"><Icon name="book" size={16}/>발타경</a><Link className="reading-link" href="/balta-jungyong"><Icon name="balance" size={16}/>발타 중용</Link></nav><span className="clock-label num">{asOf||"—"} KST</span><span className="tag">{loading?"조회 중":"저장 기록 분석"}</span></div></header>
    <main id="main-content" className="main-content">
      <div className="page-heading"><div><h1>{tabNames[tab]}</h1><Link href="/recap" style={{color:'#c5a566',display:'inline-block',padding:'8px 0',fontWeight:700}}>연간 결산 · 히트맵 ↗</Link><p>{tab==="calendar"?"지수와 수급, 공휴일과 주요 경제 일정을 함께 확인하세요.":tab==="review"?"수익률·시장폭·수급으로 살펴보는 시장의 체력.":"투자주체의 순매수 흐름을 지수 가격에 연결합니다."}</p></div><div className="toolbar"><button className="button icon" disabled={!month||month<="2000-01"} aria-label="이전 달" onClick={()=>changeMonth(shiftMonth(month,-1))}><Icon name="left"/></button><label className="date-control"><Icon name="calendar"/><span className="sr-only">조회 월</span><input type="month" value={month} min="2000-01" max={limit} onChange={e=>changeMonth(e.target.value)}/></label><button className="button icon" aria-label="다음 달" disabled={!month||month>=limit} onClick={()=>changeMonth(shiftMonth(month,1))}><Icon name="right"/></button>{!showAgenda&&<button className="button icon" disabled={loading} aria-label="시장 기록 새로고침" onClick={()=>setReload(v=>v+1)}><Icon name="refresh" className={loading?"spin":""}/></button>}</div></div>
      <div className="history-toolbar"><div className="segmented">{(Object.keys(tabNames) as Tab[]).map(key=><button key={key} className={tab===key?"active":""} aria-pressed={tab===key} onClick={()=>changeTab(key)}>{tabNames[key]}</button>)}</div>{tab!=="calendar"&&<div className="segmented" aria-label="분석 시장">{(["kospi","kosdaq"] as Market[]).map(key=><button key={key} onClick={()=>setMarket(key)} aria-pressed={market===key} className={market===key?"active":""}>{key.toUpperCase()}</button>)}</div>}</div>
      {month&&(!maintainedCalendar(month)||(tab==="positions"&&start&&!maintainedCalendar(start)))&&<div className="notice" role="status"><Icon name="calendar"/><span>2026~2027년 외의 기간은 주말·고정 휴일만 기본 반영됩니다. 대체·음력·임시 휴장일은 해당 연도 목록을 추가로 설정해야 합니다.</span></div>}
      {tab==="calendar"&&<AgendaSwitch month={month} today={today} agenda={showAgenda} events={monthEvents} open={openAgenda} market={showMarket} current={()=>changeMonth(currentMonth)}>
        <MarketCalendarImageButton panel={calendarPanel} agenda={showAgenda} disabled={!showAgenda&&(!!error||loadedCalendarMonth!==month)}
          month={month} today={today} days={report.days} closedDates={closedDates} asOf={asOf} closes={closes} selection={selection}/>
      </AgendaSwitch>}
      {showAgenda?<CalendarAgenda panelRef={calendarPanel} key={month} month={month} today={today} initialDay={agendaDate} events={monthEvents} closedDates={closedDates} detail={setDetail}/>:error?<div className="notice" role="alert"><Icon name="warning"/><span>{error}</span><button className="button small" onClick={()=>setReload(v=>v+1)}>다시 시도</button></div>:(includeCloses ? !month || loadedCalendarMonth !== month : loading)?<div className="chart-loading" role="status"><Icon name="refresh" className="spin"/>시장 기록을 불러오는 중</div>:<>
      {!days.length&&<div className="notice" role="status"><Icon name="calendar"/><span>조회 기간에 저장된 장중 기록이 없습니다.</span></div>}
      {tab === "calendar" && <section ref={calendarPanel} className="panel bt-calendar">
        <div className="panel-header">
          <div><h2 className="panel-title">{month.replace("-","년 ")}월</h2>
            <p className="panel-subtitle">{report.days.length}일 기록 · 날짜를 눌러 장중 그래프 확인</p></div>
          <div className="toolbar"><span className="tag">수급·시장폭: 양 시장 합계</span>
            <button className="button small bt-mobile" onClick={()=>setCards(!cards)}>{cards?'월간 보기':'카드 보기'}</button>
            <button className={'button small '+(!cards?'bt-desktop':'')} aria-pressed={compact} onClick={()=>setCompact(x=>!x)}>{compact?'상세 표시':'간략 표시'}</button>
          </div>
        </div>

          <details className="bt-compare" open={!!picking||!!selection.A||!!selection.B}>
          <summary>두 날짜 종가 비교</summary>
        <CalendarCloseComparison selection={selection} closes={closes} picking={picking} onPick={setPicking}
          onClear={() => { setSelection({ A: '', B: '' }); setPicking(null); }}/>
        </details>
        {missingMarkets.length > 0 && <p className="history-footnote" role="status">{missingMarkets.join(' · ').toUpperCase()} 종가 조회가 지연되고 있습니다. 잠시 후 새로고침해 주세요.</p>}
        {!cards&&<div className="bt-mobile bt-month">
          <div className="bt-choice">{(['kospi','kosdaq'] as const).map(k=><button key={k} aria-pressed={heat===k} onClick={()=>setHeat(k)}>{k.toUpperCase()}</button>)}<button className="bt-today" onClick={()=>{if(month!==today.slice(0,7))changeMonth(today.slice(0,7));else todayTarget.current?.scrollIntoView({block:'center'})}}>오늘</button><small>좌우로 월 이동</small></div>
          <div className="bt-days" onTouchStart={e=>{gesture.current=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null}}
            onTouchCancel={()=>gesture.current=null}
            onTouchEnd={e=>{const g=gesture.current;gesture.current=null;if(!g||e.touches.length||!e.changedTouches[0])return;
              const dx=e.changedTouches[0].clientX-g.x,dy=e.changedTouches[0].clientY-g.y;
              if(Math.abs(dx)>65&&Math.abs(dx)>Math.abs(dy)*2){e.preventDefault();changeMonth(shiftMonth(month,dx>0?-1:1))}}}>
            {weekdays.map(w=><b key={w}>{w}</b>)}
            {dates.map((d,j)=>{
              if(!d)return <span key={j}/>;
              const closed=closedDates[d]??marketClosedReason(d),q=closes[d],r=q?.[heat]?.changePct??byDate.get(d)?.[heat].changePct??null;
              const value=closed||d>today?null:r;
              const daily=eventsOn(d);
              const scheduleOnly=!!closed||d>today;
              const mark=selection.A===d?'A':selection.B===d?'B':'';
              return <button key={d} ref={d===today?todayTarget:undefined} aria-current={d===today?'date':undefined} aria-label={d+' '+(closed||pct(value))+' '+daily.map(e=>e.title).join(" ")} disabled={scheduleOnly?!!picking||!daily.length:!!picking&&!(q?.kospi||q?.kosdaq)}
                style={value?{background:'rgba('+(value>0?'240,81,103':'74,139,246')+','+(.095+Math.min(.48,Math.round(Math.abs(value)*2)*.066))+')'}:undefined}
                onClick={()=>scheduleOnly?openAgenda(d):selectDay(d)}><strong>{Number(d.slice(-2))}{mark||eventIcon(value)}<EventLabel events={daily} small/></strong><span>{closed?'휴장':pct(value)}</span></button>
            })}
          </div>
        </div>}
        <small className="bt-hint">▲ 2% 이상 상승　▼ 2% 이상 하락　◆ 양 지수 엇갈림(각 ±2% 이상)</small>
        <div className={'calendar-scroll '+(!cards?'bt-desktop':'')} data-compact={compact}><div className="market-calendar">
          <div className="calendar-week">{weekdays.map(d => <div key={d}>{d}</div>)}</div>
          <div className="calendar-days">{dates.map((date,i) => {
            if (!date) return <div className="calendar-blank" key={'blank'+i}/>;
            const closure = closedDates[date] ?? marketClosedReason(date);
            const future = date > today;
            const daily=eventsOn(date);
            const scheduleOnly=future||!!closure;
            const day = closure || future ? undefined : byDate.get(date);
            const quotes = closure || future ? undefined : closes[date];
            const hasQuote = Boolean(quotes?.kospi || quotes?.kosdaq);
            const pulse = calendarPulse(day?.pulse ?? null);
            const change = (market: Market) => quotes?.[market] ? quotes[market].changePct : day?.[market].changePct ?? null;
            const marked = (['A','B'] as const).filter(slot => selection[slot] === date).join('·');
            let status = closure ? '휴장' : future ? '예정' : '기록 없음';
            if (day) status = day.finalized ? '마감 기록' : day.time + ' 기록';
            if (hasQuote && !day) status = '종가';
            return <button key={date} type="button"
              style={day || hasQuote ? {background:calendarBackground[calendarTone(change('kospi'), change('kosdaq'))]} : undefined}
              className={['calendar-day', (day || hasQuote) && 'has-data', date === today && 'is-today', closure && 'is-closed', marked && 'compare-marked'].filter(Boolean).join(' ')}
              disabled={scheduleOnly?!!picking||!daily.length:!!picking&&!hasQuote} onClick={() => scheduleOnly?openAgenda(date):selectDay(date)}
              aria-label={date + (day||hasQuote? " 코스피 "+pct(change("kospi"))+" 코스닥 "+pct(change("kosdaq")):"") + (closure ? ' '+closure+' 휴장' : picking ? ' 선택 '+picking : day ? ' 시장 기록 상세' : ' 기록 조회') + (marked ? ' · '+marked : '')+' '+daily.map(e=>e.title).join(" ")}>
              <span className="calendar-date"><strong>{Number(date.slice(8))}{eventIcon(change("kospi"),change("kosdaq"))}<span className="calendar-weekday">{weekdays[i % 5]}</span>{marked && <span className="calendar-mark">{marked}</span>}</strong><small>{status}</small></span>
              {!closure&&<EventLabel events={daily}/>}
              {(day || hasQuote) && (['kospi','kosdaq'] as const).map(market =>
                <span className="calendar-index calendar-close-row" key={market}>
                  <span>{market.toUpperCase()}</span><strong aria-label="종가">{n(quotes?.[market]?.price,2)}</strong>
                  <b className={valueClass(change(market))}>{pct(change(market))}</b>
                </span>
              )}
              {day ? <>
                <span className="calendar-breadth"><span>상승 {n(day.up)} / 하락 {n(day.down)}</span><span>시장폭 <b className={valueClass(day.breadth)}>{n(day.breadth,0,true)}</b></span></span>
                <span className="calendar-flows">{investors.map(key => <span key={key}><i style={{color:colors[key]}}>{investorNames[key]}</i><b>{money(day.flows[key])}</b></span>)}</span>
                <span className="calendar-turnover">거래대금 <b>{money(day.turnover)}</b></span>
                <span className="calendar-pulse"><span>Pulse <b>{n(pulse,0,true)}</b></span><span className="calendar-pulse-scale"><span className="pulse-track" aria-hidden="true"><i style={{position:"absolute",left:(50+Math.min(0,pulse??0)/2)+"%",width:Math.abs(pulse??0)/2+"%",background:(pulse??0)>=0?"#ff545f":"#5294ff"}}/></span><span className="calendar-pulse-ticks"><span>−100</span><span>0</span><span>+100</span></span></span></span>
              </> : <span className="calendar-no-data">{closure ?? (future ? '—' : hasQuote ? '장중 기록 없음' : '미수집')}</span>}
            </button>;
          })}</div>
        </div></div>
        <p className="history-footnote">지수명 옆 숫자는 한국투자증권 일봉 종가입니다. 당일 종가는 16:00 KST부터 확인하며, 확인 전에는 종가를 —로 표시합니다. 등락률은 전일 대비이며 종가 확인 전에는 저장 시각 기준입니다. Pulse는 −100~+100이며, 배경은 두 지수 상승 시 빨강, 혼조 시 주황, 두 지수 하락 시 파랑입니다. 보합·결측은 기본 배경입니다.</p>
      </section>}
      {tab==="review"&&<>
        <div className="history-review-top"><section className="panel score-panel"><span className="history-eyebrow">MONTHLY MARKET SCORE</span><div className="score-number num">{n(summary.score)}<small>/ 100</small></div><strong>{summary.score===null?"평가 대기":summary.score>=70?"강한 시장 흐름":summary.score>=55?"상승 우위":summary.score>=45?"중립 구간":summary.score>=30?"약한 시장 흐름":"하락 압력 우위"}</strong><p>{summary.asOf??"마감 기록 없음"} 기준 · {month===today.slice(0,7)?"월중 잠정 평가":"저장 기록 기준 평가"}</p><div className="score-components">{summary.components.map(c=><div key={c.label}><span>{c.label}<small>{c.weight}%</small></span><span className="score-track"><i style={{width:(c.value??0)+"%"}}/></span><b className="num">{n(c.value)}</b></div>)}</div><p>평가 항목 확보 {summary.coverage}% · 결측 항목 제외 후 가중치 재조정</p></section>
        <div className="history-stat-grid"><Stat label={market.toUpperCase()+" 월 수익률"} value={pct(summary.monthReturn)} tone={valueClass(summary.monthReturn)} detail={summary.baselineDate?summary.baselineDate+" 마감 기록 대비":"전월 마감 기록 필요"}/><Stat label="상승일 / 하락일" value={summary.upDays+" / "+summary.downDays} detail={"보합 "+summary.flatDays+"일 · 등락 확인 "+summary.returnDays+"일"}/><Stat label="평균 시장폭" value={n(summary.averageBreadth,0,true)+"개"} detail={"양 시장 합계 · 평균 정규화 폭 "+pct(summary.breadth)}/><Stat label="일간 변동성" value={summary.volatility===null?"—":n(summary.volatility,2)+"%"} detail="일간 등락률의 표본 표준편차"/><Stat label="전월 대비 시장 체력" value={report.strengthDelta===null?"—":n(report.strengthDelta,1,true)+"점"} tone={valueClass(report.strengthDelta)} detail={"공통 항목 "+report.comparisonCoverage+"% 기준"}/><Stat label="평균 Market Pulse" value={n(summary.pulse,1)} detail={"마감 기록 "+summary.days+"일 · 미완료 제외 "+summary.provisional+"일"}/></div></div>
        <section className="panel"><div className="panel-header"><div><h2 className="panel-title">{market.toUpperCase()} 월 누적 수급</h2><p className="panel-subtitle">거래일별 마감 순매수 합계 · 유효 기록 {summary.flowDays}/{summary.days}일</p></div></div><div className="history-flow-grid">{investors.map(key=><Stat key={key} label={investorNames[key]} value={money(summary.flowTotals[key])} detail="부분 기록이면 관측된 날짜만 합산"/>)}</div></section>
        <div className="history-best-grid">{([{label:"최고 거래일",day:summary.best},{label:"최악 거래일",day:summary.worst}]).map(item=><section className="panel best-day" key={item.label}><div><span>{item.label}</span><strong className={"num "+valueClass(item.day?.[market].changePct)}>{pct(item.day?.[market].changePct??null)}</strong></div>{item.day?<button className="button" onClick={()=>setDetail(item.day!.date)}>{item.day.date}<Icon name="right"/></button>:<span>등락률 기록 필요</span>}</section>)}</div>
        <section className="panel"><div className="panel-header"><h2 className="panel-title">집계 기준</h2></div><div className="history-method"><p>월 수익률은 저장된 전월 마지막 마감 지수와 선택 월 마지막 마감 지수의 비율입니다. 수집이 중단된 경우 실제 월말 수익률과 다를 수 있습니다. 미완료 거래일은 월간 통계에서 제외합니다.</p><p>Market Score는 수익률 30%, 양 시장의 평균 시장폭 30%, 상승일 비율 15%, 선택 시장 외국인·기관 합산 순매수일 비율 15%, 안정성 10%를 합친 설명용 지표입니다. 전월 비교는 양쪽에 있는 항목만 동일 가중치로 비교하며, 월중에는 전월 전체 관측 기간과 비교합니다.</p><p>과거 기록에 시장별 수급·등락률·거래대금이 없으면 해당 지표는 계산하지 않습니다. 기록된 일수는 실제 거래일 전체가 아닐 수 있습니다.</p></div></section>
      </>}
      {tab==="positions"&&<>
        <div className="notice position-disclaimer"><Icon name="help"/><span><strong>실제 보유 원가가 아닌 지수 환산 추정치입니다.</strong> 시장별 순매수 금액을 해당 지수 가격으로 환산합니다. 종목별 매입가·실제 보유수량·확정 손익을 뜻하지 않습니다.</span></div>
        <div className="history-position-controls"><label>조회 범위 <select className="filter-select" value={lookback} onChange={e=>setLookback(Number(e.target.value))}>{[3,6,12,24].map(v=><option key={v} value={v}>{v}개월</option>)}</select></label><label>시작 <input type="date" value={start} min={month?shiftMonth(month,-lookback)+"-01":undefined} max={end} onChange={e=>{if(isValidDate(e.target.value)&&e.target.value<=end)setStart(e.target.value);}}/></label><label>종료 <input type="date" value={end} min={start} max={month&&monthEnd(month)<today?monthEnd(month):today} onChange={e=>{if(isValidDate(e.target.value)&&e.target.value>=start)setEnd(e.target.value);}}/></label><span>{market.toUpperCase()} {n(positions.currentPrice,2)} · {positions.priceDate??"가격 없음"} {positions.priceTime??""}</span></div>
        <div className="history-position-grid">{positions.positions.map(p=><section className="panel position-card" key={p.key} style={{borderTopColor:colors[p.key]}}><div className="position-heading"><h2 style={{color:colors[p.key]}}>{investorNames[p.key]}</h2><span className={"tag "+valueClass(p.pnlPct)}>{p.pnlPct===null?"계산 대기":p.pnlPct>0?"수익권":p.pnlPct<0?"손실권":"손익분기"}</span></div><span className="position-caption">추정 평균매입단가 · 지수 포인트</span><strong className="position-price num">{n(p.averageCost,2)}</strong><div className="position-pnl"><span>기준 지수 대비 추정 손익률</span><b className={valueClass(p.pnlPct)}>{pct(p.pnlPct)}</b></div><dl><div><dt>기간 누적 순매수</dt><dd>{money(p.net)}</dd></div><div><dt>추정 잔여 원금</dt><dd>{p.observations?money(p.cost):"—"}</dd></div><div><dt>유효 마감 기록</dt><dd>{p.observations}/{positions.closedDays}일</dd></div></dl>{p.unmatchedSell>0&&<p className="history-footnote">기간 이전 보유분으로 간주한 초과 매도 {money(p.unmatchedSell)}</p>}{p.observations===0&&<p className="history-footnote">시장별 정상 수급·가격 기록을 수집하면 계산합니다.</p>}</section>)}</div>
        <HistoryCharts result={positions}/>
        <details className="panel history-method"><summary>추정 방법과 데이터 범위</summary><p>조회 시작 보유량은 0입니다. 순매수일에는 금액 ÷ 당일 마감 지수로 환산 수량을 늘리고, 순매도일에는 같은 방식의 환산 수량을 기존 가격대에 비례해 차감합니다. 잔여 원금 ÷ 환산 수량이 추정 평단입니다. 잔여 수량이 없으면 평단과 손익률을 표시하지 않습니다.</p><p>매도액이 추정 보유분을 초과하면 잔여 포지션을 0으로 만들고 초과분은 기간 이전 보유분으로 간주합니다. 공매도 포지션을 만들지 않습니다. 양의 순매수만 누적한 실제 매수단가가 아니며, 거래대금 전체나 계좌 내역을 이용한 값도 아닙니다.</p><p>수급 출처와 지수 가격이 정상인 15:30 마감 기록만 사용합니다. 미완료 {positions.excludedDays}일은 포지션 증감에서 제외하고, 손익률 비교에는 선택 종료일 이내 최신 정상 지수를 사용합니다. 종료일을 과거로 지정하면 당시 기준으로 계산합니다.</p></details>
      </>}
      </>}
      <footer className="workspace-footer"><span>저장 시각 기준 · KST · 금액은 억원 · 추정 지표는 투자 결과를 보장하지 않습니다.</span><Link href="/">실시간 대시보드로<Icon name="right" size={13}/></Link></footer>
    </main>
    <nav className="mobile-nav" aria-label="모바일 메뉴"><Link href="/"><Icon name="grid"/><span>대시보드</span></Link>{(Object.keys(tabNames) as Tab[]).map(key=><button key={key} className={tab===key?"active":""} onClick={()=>changeTab(key)}><Icon name={key==="calendar"?"calendar":key==="review"?"layers":"chart"}/><span>{key==="calendar"?"캘린더":key==="review"?"월간 평가":"추정 포지션"}</span></button>)}</nav>
    {detail&&<DayDetail key={detail} date={detail} agenda={eventsOn(detail)} onClose={()=>setDetail(null)}/>}
  </div>;
}
