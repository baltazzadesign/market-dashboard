"use client";
import {FlowBars} from '../visual/Market';
import CapitalFlow from './CapitalFlow';
import { MotionValue } from './LiveEffects';
import InvestorFlowPanel from "./InvestorFlowPanel";
import MarketChartImageButton from "./MarketChartImageButton";
import Link from './MotionLink';
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Brand, Icon } from "./Icon";
import MarketChart from "./MarketCharts";
import { useMarketFeed } from "./useMarketFeed";
import { buildMarketEvents } from "@/lib/balta-signals";
import { CLOSE_MINUTE, OPEN_MINUTE, formatNumber, kstParts, minuteLabel, moveDate, type MarketRow } from "@/lib/balta-model";
import { observedDomain, chartColors, type Domain } from "./chart-model";
import { BaltaJungyongHeaderLink } from "./BaltaJungyongHeaderLink";

type SpeedRow={minute:number;foreign:number;inst:number;indiv:number};
type HourRow={hour:string;foreign:number;inst:number;indiv:number};
const fmt=(v:number|null|undefined,d=0,signed=false)=>formatNumber(v,d,signed);
function sign(v:number|null|undefined){return (v??0)>0?"positive":(v??0)<0?"negative":"";}

function velocity(rows:MarketRow[],step=5){
  const byMinute=new Map(rows.map(r=>[r.minute,r]));
  return rows.map(row=>{
    const prev=byMinute.get(row.minute-step);
    return {minute:row.minute,foreign:(row.foreignFlow??0)-(prev?.foreignFlow??row.foreignFlow??0),inst:(row.instFlow??0)-(prev?.instFlow??row.instFlow??0),indiv:(row.indivFlow??0)-(prev?.indivFlow??row.indivFlow??0)} as SpeedRow;
  });
}
function hourly(rows:MarketRow[]){
  const groups=new Map<number,MarketRow[]>();
  rows.forEach(r=>{const h=Math.floor(r.minute/60);groups.set(h,[...(groups.get(h)??[]),r]);});
  return [...groups.entries()].sort((a,b)=>a[0]-b[0]).map(([h,list])=>{
    const first=list[0],last=list.at(-1)!;
    const delta=(key:"foreignFlow"|"instFlow"|"indivFlow")=>(last[key]??0)-(first[key]??0);
    return {hour:String(h).padStart(2,"0")+"시",foreign:delta("foreignFlow"),inst:delta("instFlow"),indiv:delta("indivFlow")} as HourRow;
  });
}
function axis(v:number){const a=Math.abs(v);return a>=10000?(v/1000).toFixed(1)+"k":Math.round(v).toLocaleString("ko-KR");}
function MiniTooltip({active,payload,label}:{active?:boolean;payload?:Array<{name?:string;value?:number;color?:string}>;label?:number|string}){
  if(!active||!payload?.length)return null;
  return <div className="flow-tooltip"><strong>{typeof label==="number"?minuteLabel(label):label}</strong>{payload.map((p,i)=><span key={(p.name??"")+i}><i style={{background:p.color}}/>{p.name}<b>{fmt(p.value,0,true)}</b></span>)}</div>;
}
function FlowTrace({rows,series}:{rows:MarketRow[];series:'foreignFlow'|'instFlow'|'indivFlow'|'combined'}){
  const path=useMemo(()=>{
    const points=rows.map(row=>series==='combined'?
      row.foreignFlow==null||row.instFlow==null?null:row.foreignFlow+row.instFlow:row[series]);
    const values=points.filter((v):v is number=>v!=null&&Number.isFinite(v));
    if(values.length<2)return '';
    const lo=Math.min(...values),hi=Math.max(...values),span=rows[rows.length-1].minute-rows[0].minute;
    if(span<=0)return '';
    return points.map((v,i)=>{
      if(v==null||!Number.isFinite(v))return '';
      const continuous=i>0&&points[i-1]!=null&&rows[i].minute===rows[i-1].minute+1&&rows[i].session===rows[i-1].session;
      const x=2+108*(rows[i].minute-rows[0].minute)/span;
      const y=hi===lo?22:40-36*(v-lo)/(hi-lo);
      return (continuous?'L':'M')+x.toFixed(2)+' '+y.toFixed(2);
    }).join(' ');
  },[rows,series]);
  return path?<svg className="flow-stat-spark" aria-hidden="true" viewBox="0 0 112 44" preserveAspectRatio="none">
    <path d={path} stroke="currentColor" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" vectorEffect="non-scaling-stroke"/>
  </svg>:null;
}
function SpeedChart({data,extent}:{data:SpeedRow[];extent:Domain}){
  return <div className="flow-mini-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={data} margin={{top:8,right:8,left:0,bottom:0}}><CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 5"/><XAxis dataKey="minute" type="number" domain={extent} minTickGap={22} tickFormatter={minuteLabel} tick={{fill:"var(--subtle)",fontSize:11}} axisLine={{stroke:"var(--border)"}} tickLine={false}/><YAxis width={42} tickFormatter={axis} tick={{fill:"var(--subtle)",fontSize:11}} axisLine={false} tickLine={false}/><Tooltip content={<MiniTooltip/>}/><ReferenceLine y={0} stroke="var(--subtle)" strokeOpacity={.5}/><Bar dataKey="foreign" name="외국인" fill={chartColors.blue} isAnimationActive={false}/><Bar dataKey="inst" name="기관" fill={chartColors.red} isAnimationActive={false}/><Bar dataKey="indiv" name="개인" fill={chartColors.yellow} isAnimationActive={false}/></BarChart></ResponsiveContainer></div>;
}
function SpreadChart({rows,extent}:{rows:MarketRow[];extent:Domain}){
  const data=rows.map(r=>({minute:r.minute,spread:(r.foreignFlow??0)-(r.instFlow??0)}));
  return <div className="flow-mini-chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={data} margin={{top:8,right:8,left:0,bottom:0}}><CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 5"/><XAxis dataKey="minute" type="number" domain={extent} minTickGap={22} tickFormatter={minuteLabel} tick={{fill:"var(--subtle)",fontSize:11}} axisLine={{stroke:"var(--border)"}} tickLine={false}/><YAxis width={42} tickFormatter={axis} tick={{fill:"var(--subtle)",fontSize:11}} axisLine={false} tickLine={false}/><Tooltip content={<MiniTooltip/>}/><ReferenceLine y={0} stroke="var(--subtle)" strokeOpacity={.5}/><Line dataKey="spread" name="외국인-기관" stroke="#b677ff" strokeWidth={2} dot={false} isAnimationActive={false}/></ComposedChart></ResponsiveContainer></div>;
}
function PressureChart({rows,extent}:{rows:MarketRow[];extent:Domain}){
  const speeds=velocity(rows,5); const data=speeds.map((r,i)=>({minute:r.minute,power:(r.foreign+r.inst),breadth:rows[i]?.diff??0}));
  return <div className="flow-mini-chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={data} margin={{top:8,right:8,left:0,bottom:0}}><CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 5"/><XAxis dataKey="minute" type="number" domain={extent} minTickGap={22} tickFormatter={minuteLabel} tick={{fill:"var(--subtle)",fontSize:11}} axisLine={{stroke:"var(--border)"}} tickLine={false}/><YAxis width={42} tickFormatter={axis} tick={{fill:"var(--subtle)",fontSize:11}} axisLine={false} tickLine={false}/><Tooltip content={<MiniTooltip/>}/><ReferenceLine y={0} stroke="var(--subtle)" strokeOpacity={.5}/><Line dataKey="power" name="외인+기관 5분 변화" stroke="var(--accent)" strokeWidth={1.8} dot={false} isAnimationActive={false}/></ComposedChart></ResponsiveContainer></div>;
}
function HourChart({data}:{data:HourRow[]}){
  return <div className="flow-bottom-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={data} margin={{top:8,right:8,left:0,bottom:0}}><CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 5"/><XAxis dataKey="hour" tick={{fill:"var(--subtle)",fontSize:11}} axisLine={{stroke:"var(--border)"}} tickLine={false}/><YAxis width={44} tickFormatter={axis} tick={{fill:"var(--subtle)",fontSize:11}} axisLine={false} tickLine={false}/><Tooltip content={<MiniTooltip/>}/><ReferenceLine y={0} stroke="var(--subtle)" strokeOpacity={.5}/><Bar dataKey="foreign" name="외국인" fill={chartColors.blue} isAnimationActive={false}/><Bar dataKey="inst" name="기관" fill={chartColors.red} isAnimationActive={false}/><Bar dataKey="indiv" name="개인" fill={chartColors.yellow} isAnimationActive={false}/></BarChart></ResponsiveContainer></div>;
}

export default function MarketFlowWorkspace(){
  const [date,setDate]=useState(""); const [today,setToday]=useState(""); const [manual,setDomain]=useState<Domain|null>(null);
  useEffect(()=>{const p=kstParts();setToday(p.date);setDate(p.date);},[]);
  const feed=useMarketFeed(date,!!date&&date===today,true); const rows=feed.rows; const last=rows.at(-1); const events=useMemo(()=>buildMarketEvents(rows.filter(r=>r.session==="REGULAR")),[rows]);
  const extent=useMemo(()=>observedDomain(rows),[rows]);
  const domain=manual??extent;
  useEffect(()=>setDomain(null),[date]);
  const speed=useMemo(()=>velocity(rows),[rows]); const byHour=useMemo(()=>hourly(rows),[rows]);
  const combined=last?.foreignFlow!=null&&last.instFlow!=null?last.foreignFlow+last.instFlow:null;

  const five=last?rows.find(x=>x.minute===last.minute-5&&x.session===last.session):undefined;
  const delta=(k:'foreignFlow'|'instFlow'|'indivFlow')=>last?.[k]!=null&&five?.[k]!=null?last[k]!-five[k]!:null;
  const f5=delta('foreignFlow'),i5=delta('instFlow');
  const switches=useMemo(()=>{const out:{time:string;label:string;tone:string}[]=[];let prev:number|null=null;for(const row of rows){const v=row.flowPower;if(v==null)continue;if(prev!==null&&Math.sign(prev)!==Math.sign(v)&&Math.abs(prev-v)>20)out.push({time:row.time,label:v>=0?"외인+기관 순매수 전환":"외인+기관 순매도 전환",tone:v>=0?"positive":"negative"});prev=v;}return out.slice(-4).reverse();},[rows]);
  const chartProps={rows,kind:"flow" as const,domain,selectedMinute:null,events,showMarkers:true,autoScale:true,onDomainChange:setDomain,onReset:()=>setDomain(null),onLatest:()=>{const end=last?.minute??CLOSE_MINUTE;setDomain([Math.max(OPEN_MINUTE,end-60),end]);},refreshing:feed.refreshing,dataCaption:feed.warning||"5분까지 확대 · 저장 시각 기준"};
  const cards=[
    {series:"foreignFlow",name:"외국인",value:last?.foreignFlow,color:chartColors.blue,delta:f5},
    {series:"instFlow",name:"기관",value:last?.instFlow,color:chartColors.red,delta:i5},
    {series:"indivFlow",name:"개인",value:last?.indivFlow,color:chartColors.yellow,delta:delta("indivFlow")},
    {series:"combined",name:"외국인 + 기관",value:combined,color:"#61a6ff",delta:f5!=null&&i5!=null?f5+i5:null},
  ] as const;
  return <div className="flow-page-shell">
    <header className="flow-topbar">
      <Link href="/" className="topnav-brand"><Brand/></Link>
      <nav className="flow-topnav" aria-label="주요 메뉴"><Link href="/">대시보드</Link><Link href="/flow" className="active">시장 수급</Link><Link href="/?chart=breadth">시장폭</Link><Link href="/#market-pulse">Market Pulse</Link><Link href="/research">섹터 분석</Link><Link href="/research">종목 스캐너</Link><Link href="/history">캘린더</Link></nav>
      <div className="flow-top-actions"><Link className="topnav-search" href="/research"><Icon name="search" size={14}/><span>종목명 또는 코드 검색...</span></Link><a href="/baltagyeong.html" className="reading-link"><Icon name="book" size={15}/>발타경</a><BaltaJungyongHeaderLink/></div>
    </header>
    <main className="flow-page-main bt-market-flow">
      <section className="bt-flow-top"><h1>시장 수급</h1><div className="flow-date-tools"><button aria-label="이전 날짜" onClick={()=>setDate(d=>moveDate(d,-1))}><Icon name="left"/></button><label><Icon name="calendar"/><input type="date" aria-label="조회 날짜" value={date} max={today||undefined} onChange={e=>setDate(e.target.value)}/></label><button aria-label="다음 날짜" disabled={!date||date>=today} onClick={()=>setDate(d=>moveDate(d,1))}><Icon name="right"/></button><button aria-label="데이터 새로고침" onClick={()=>void feed.refresh(true)}><Icon name="refresh" className={feed.refreshing?"spin":""}/></button></div></section>
      {feed.error&&<div className="flow-notice"><Icon name="warning"/>{feed.error}</div>}
      <div className="bt-flow-source"><span>{last? last.time+' 기준 · '+(last.session==='REGULAR'?'정규장':'장후 포함')+' · 양 시장 합산':'기록 대기'}</span><div className="toolbar"><MarketChartImageButton rows={rows} date={date} domain={domain} events={events} loading={feed.loading} warning={feed.error||feed.warning}/></div></div>
      <section className="flow-stat-grid">{cards.map(card=><article key={card.name} className="flow-stat" style={{"--flow-color":card.color} as CSSProperties}><span>{card.name}</span><strong style={{color:card.color}}><MotionValue value={fmt(card.value,0,true)} scope={date}/><small>억원</small></strong><p>최근 5분 <b className={sign(card.delta)}>{fmt(card.delta,0,true)}</b></p><FlowTrace rows={rows} series={card.series}/></article>)}</section>

      <section className="flow-primary-grid">
        <article className="flow-panel flow-cumulative bt-plot-first"><div className="flow-panel-head"><div><h2>투자주체별 누적 수급 <small>(억원)</small></h2></div><button type="button" className="bt-auto-fit" aria-pressed={!manual} onClick={()=>setDomain(null)}>기록 맞춤</button><button className="bt-auto-fit" type="button" aria-pressed={!!manual&&manual[0]===OPEN_MINUTE&&manual[1]===CLOSE_MINUTE} onClick={()=>setDomain([OPEN_MINUTE,CLOSE_MINUTE])}>하루 전체</button></div>{rows.length?<MarketChart {...chartProps}/>:<div className="flow-empty">{feed.loading?'수급 기록을 불러오는 중입니다.':'선택한 날짜에 표시할 기록이 없습니다.'}</div>}</article>
        <aside className="flow-side-stack"><article className="flow-panel"><div className="flow-panel-head"><div><h2>순매수 속도 <small>(5분 변화)</small></h2><p>누적 수급의 단기 가속을 비교합니다.</p></div></div><SpeedChart data={speed} extent={extent}/></article><article className="flow-panel"><div className="flow-panel-head"><div><h2>수급 압력 <small>(외인+기관)</small></h2><p>체결강도가 아닌 저장된 수급 변화 기반 지표입니다.</p></div><b className={sign(f5!=null&&i5!=null?f5+i5:null)}>{fmt(f5!=null&&i5!=null?f5+i5:null,0,true)}</b></div><PressureChart rows={rows} extent={extent}/></article></aside>
      </section>
      <details className="bt-secondary"><summary>투자자별 자금 이동 도식 · 상세</summary><CapitalFlow rows={rows}/></details>
      <div className="bt-hint">수급 강도 · 정규장 구간별 증감</div>
      <FlowBars rows={rows}/>
      <InvestorFlowPanel rows={rows} date={date} loading={feed.loading}/>
      <section className="flow-secondary-grid"><article className="flow-panel"><div className="flow-panel-head"><h2>시간대별 수급 비교 <small>(억원)</small></h2></div><HourChart data={byHour}/></article><article className="flow-panel"><div className="flow-panel-head"><div><h2>외국인 vs 기관 스프레드</h2><p>누적 순매수 차이</p></div><b>{fmt((last?.foreignFlow??0)-(last?.instFlow??0),0,true)}</b></div><SpreadChart rows={rows} extent={extent}/></article><article className="flow-panel flow-switch-panel"><div className="flow-panel-head"><div><h2>수급 전환 시점</h2><p>외국인+기관 합산 수급의 0선 전환</p></div></div><div className="flow-switch-list">{switches.length?switches.map((item,i)=><div key={item.time+i}><span className="num">{item.time}</span><strong className={item.tone}>{item.label}</strong></div>):<p>오늘 감지된 주요 전환이 없습니다.</p>}</div></article></section>
      <section className="flow-bottom-grid"><article className="flow-panel flow-kpi-table"><h2>주요 지표 · {last?.time??"—"} 기준</h2><div><span>KOSPI</span><b>{fmt(last?.kospi,2)}</b></div><div><span>KOSDAQ</span><b>{fmt(last?.kosdaq,2)}</b></div><div><span>시장폭</span><b className={sign(last?.diff)}>{fmt(last?.diff,0,true)}</b></div><div><span>외인+기관</span><b className={sign(combined)}>{fmt(combined,0,true)}</b></div></article><article className="flow-panel flow-signal-list"><h2>오늘의 핵심 신호</h2>{events.slice(-4).reverse().map(e=><div key={e.id}><span className="num">{e.time}</span><strong>{e.label}</strong><em>{e.level}</em></div>)}{!events.length&&<p>현재 표시할 신호가 없습니다.</p>}</article><article className="flow-panel flow-cta"><div><Icon name="chart" size={30}/><h2>차트 전체보기</h2><p>더 다양한 수급 차트를 확인하세요.</p></div><Link href="/daily">상세 차트 보기 <Icon name="right" size={14}/></Link></article></section>
      <footer className="flow-footer"><Brand/><span>GOOD DATA. BETTER DECISIONS.</span><nav><Link href="/disclaimer">책임면책고지</Link><Link href="/history">시장 캘린더</Link><Link href="/research">시장 리서치</Link></nav></footer>
    </main>
  </div>;
}
