"use client";
import {isFlag,useChoice,useDevice} from '../desk/Device';
import {SessionRange,usePrior} from './SessionRange';
import {MiniCandles} from '../visual/Market';
import {ReturnStrip} from '../desk/Return'
import {LayoutButton,Board} from '../desk/Board';
import {Watch,Heat,Context,MarketEvents} from '../desk/Insights';
import {pulseSeries,transitions,type Layout} from '@/lib/desk';
import styles from './Overview.module.css';
import {useFlowMarket} from './FlowMarketContext';
import {selectMarketFlow,flowMarketNames} from '@/lib/market-flow-selection';
import CapitalFlow from './CapitalFlow';
import { MotionValue, QuoteTicker, ImportantSignal } from './LiveEffects';
import InvestorFlowPanel from "./InvestorFlowPanel";
import MarketChartImageButton from "./MarketChartImageButton";
import Link from './MotionLink';
import dynamic from 'next/dynamic';
import { useEffect, useId, useMemo, useState } from 'react';
import { kstParts, formatNumber as n, dataStatus, OPEN_MINUTE, CLOSE_MINUTE, minuteLabel, type MarketRow } from '@/lib/balta-model';
import { buildMarketEvents } from '@/lib/balta-signals';
import type { Quote, TerminalSnapshot } from '@/lib/terminal-model';
import { emptyFxIndicators } from '@/lib/terminal-fx';
import { seriesMap, chartNames, observedDomain, fitDomain, type ChartKind, type Domain } from './chart-model';
import chartStyles from './MarketCharts.module.css';
import { Brand, Icon, type IconName } from './Icon';
import { useMarketFeed } from './useMarketFeed';
import { useMarketPulse } from './MarketPulse';
import { useTerminalData } from './useTerminalData';
import { PulseDial, StockRanking, IndicatorTable, NewsPanel } from './TerminalPanels';
import TerminalPriceChart from './TerminalPriceChart';
import InvestmentDisclaimer from './InvestmentDisclaimer';
import { Modal } from './Modal';
const MarketChart = dynamic(() => import('./MarketCharts'), { ssr: false, loading: () => <div className="terminal-empty chart-skeleton" role="status">차트 준비 중…</div> });

function Spark({ values, color }: { values: (number | null)[]; color: string }) {
  const gradient = useId();
  const valid = values.filter((v): v is number => v != null);
  if (valid.length < 2) return null;
  const min = Math.min(...valid), spread = Math.max(...valid) - min;
  const y = (v: number) => spread ? 44 - (v - min) / spread * 38 : 24;
  const points = valid.map((v, i) => `${i / (valid.length - 1) * 110},${y(v)}`).join(' ');
  return <svg viewBox="-1 0 116 54" preserveAspectRatio="none" aria-hidden="true" className={styles.spark} style={{ color }}>
    <defs><linearGradient id={gradient} x2="0" y2="1">
      <stop stopColor="currentColor" stopOpacity=".32"/>
      <stop offset="1" stopColor="currentColor" stopOpacity="0"/>
    </linearGradient></defs>
    <line x1="0" x2="110" y1={y(valid[0])} y2={y(valid[0])} stroke="currentColor" strokeOpacity=".32" strokeDasharray="2 3"/>
    <polygon points={'0,54 ' + points + ' 110,54'} fill={'url(#' + gradient + ')'}/>
    <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
    {spread>0&&[min,Math.max(...valid)].map((v,i)=><circle key={i} cx={valid.indexOf(v)*110/(valid.length-1)} cy={y(v)} r="2.35" fill={i?'#ff988c':'#8dbfff'} stroke="var(--surface)" strokeWidth=".9"/>)}
    <circle cx="110" cy={y(valid[valid.length - 1])} r="2.45" fill="currentColor"/>
  </svg>;
}

function IndexCard({ details,candles, quote, label, fallback, rows, onClick }: { details?:React.ReactNode; candles?: boolean; quote?: Quote; label: string; fallback?: number | null; rows?: (number | null)[]; onClick: () => void }) {
  const rate = quote?.rate;
  const color = rate == null || rate === 0 ? 'var(--muted)' : rate > 0 ? 'var(--up)' : 'var(--down)';
  const change = quote?.change;
  const asOf = quote?.asOf && Number.isFinite(Date.parse(quote.asOf)) ? kstParts(new Date(quote.asOf)) : null;
  return <button className={styles.index + (rows ? '' : ' ' + styles.future)} onClick={onClick} aria-haspopup="dialog">
    <span className={styles.label}><span title={quote?.name}>{quote?.name || label}</span>{asOf&&<time title={asOf.date+' '+asOf.clock+' KST 조회'} dateTime={quote?.asOf}>조회 {asOf.time}</time>}<Icon name="northeast" size={16}/></span>
    <strong><MotionValue value={n(quote?.price ?? fallback, 2)} scope={label}/></strong>
    <span className={styles.change} style={{ color }}>
      {rate == null ? '시세 수신 대기' : <>
        <b><MotionValue value={n(rate,2,true)+"%"} scope={label}/></b>
        {change != null && <span>{n(change, 2, true)}</span>}
      </>}
    </span>
    {rows ? candles?<MiniCandles values={rows} className={styles.spark}/>:<Spark values={rows} color={color}/> : quote?.volume != null &&
      <span className={styles.volume}><span>거래량</span><b>{n(quote.volume)}<small> 계약</small></b></span>}
    {details}
  </button>;
}

export default function TerminalDashboard() {
  const [focused,focus]=useState(false);
  useEffect(()=>{
    const sync=()=>focus(document.documentElement.dataset.focus==='true');
    const observer=new MutationObserver(sync);
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-focus']});
    sync();return ()=>observer.disconnect()
  },[]);
  const [savedHeight,saveHeight,saveError]=useDevice('plot-height',0);
  const [dragHeight,setDragHeight]=useState<number|null>(null);
  const height=dragHeight??(Number.isInteger(savedHeight)&&savedHeight>=250&&savedHeight<=800?savedHeight:0);
  const [largeFlow,setLargeFlow]=useChoice<boolean>('dashboard-flow-large',false,isFlag);
  const [draft,arrange]=useState<Layout|null>(null);
  const [date, setDate] = useState(''), [now, setNow] = useState<Date | null>(null), [modal, setModal] = useState<'chart' | 'board' | 'future' | null>(null), [kind, setKind] = useState<ChartKind>('kospi');
  const [domain, setDomain] = useState<Domain>([540, 930]);
  const [boardRange, setBoardRange] = useState('data'), [boardColumns, setBoardColumns] = useState<2 | 3>(3);
  const [boardMarkers, setBoardMarkers] = useState(false), [hoverMinute, setHoverMinute] = useState<number | null>(null);
  const [boardInvestors, setBoardInvestors] = useState(false);
  const [returnToBoard, setReturnToBoard] = useState(false);
  useEffect(() => { const tick = () => { const time = new Date(); setDate(kstParts(time).date); setNow(time); }; tick(); const timer = setInterval(tick, 30000); return () => clearInterval(timer); }, []);
  const feed = useMarketFeed(date, false, true), rows = feed.rows, last = rows.at(-1);
  const {market:flowMarket}=useFlowMarket(),flowLast=last?selectMarketFlow(last,flowMarket):undefined;
  const prior=usePrior(last?.date??'');
  const previous=rows.at(-2);
  const prevFlow=previous&&previous.session===last?.session&&previous.minute+1===last.minute?selectMarketFlow(previous,flowMarket):undefined;
  const overlay = seriesMap[flowMarket === 'kosdaq' ? 'kosdaq' : 'kospi'][0];
  const [rankedQuotes, setRankedQuotes] = useState<Quote[]>([]);
  const snapshot = useTerminalData<TerminalSnapshot>('/api/market/terminal');
  const { pulse,snapshot:sectors } = useMarketPulse(rows, date, feed.fetchedAt);
  const delta=useMemo(()=>{
    const series=pulseSeries(rows,pulse.market,sectors);
    const prior=series.find(r=>r.minute===(series.at(-1)?.minute??0)-5)?.pulse.score;
    return prior!=null&&pulse.score!=null?pulse.score-prior:null
  },[rows,pulse.market,pulse.score,sectors]);
  const events = useMemo(() => [...buildMarketEvents(rows.filter(r => r.session === 'REGULAR')),...transitions(rows)], [rows]);
  const quotes = snapshot.data?.quotes ?? [];
  const status = dataStatus(last, date, feed.error, now ?? new Date(0));
  const chartDomain = useMemo(() => observedDomain(rows), [rows]);
  const boardDomain = useMemo<Domain>(() => boardRange === 'custom' ? domain : boardRange === 'data' ? chartDomain : boardRange === 'all' ? [OPEN_MINUTE, CLOSE_MINUTE] : fitDomain((last?.minute ?? OPEN_MINUTE) - Number(boardRange), last?.minute ?? OPEN_MINUTE), [boardRange, domain, chartDomain, last?.minute]);
  function changeBoardDomain(value: Domain) { setBoardRange('custom'); setDomain(fitDomain(...value)); }
  function resetBoard() { setBoardRange('data'); setHoverMinute(null); }
  useEffect(() => { setBoardRange('data'); setHoverMinute(null); }, [date]);
  const indicators = emptyFxIndicators().map(q => snapshot.data?.indicators.find(r => r.code === q.code) ?? q);
  function expand(next: ChartKind) { setKind(next); setReturnToBoard(modal === 'board'); setDomain(modal === 'board' ? boardDomain : chartDomain); setHoverMinute(null); setModal('chart'); }
  const shortcuts: { title: string; description: string; icon: IconName; href?: string; click?: () => void; art: string }[] = [
    { title: '시장 캘린더', description: '날짜별 종가와 수급', icon: 'calendar', href: '/history', art: 'calendar' },
    { title: '시장리서치', description: '주도 섹터와 종목 순위', icon: 'layers', href: '/research', art: 'sector' },
    { title: '게시판', description: '회원 게시글과 토론', icon: 'book', href: '/board', art: 'notes' },
    { title: '차트 전체보기', description: '장중 차트 비교 · 확대', icon: 'chart', click: () => { setHoverMinute(null); setModal('board'); }, art: 'charts' },
  ];
  const [candles,change]=useState(false);
  useEffect(()=>{try{change(localStorage.getItem('balta.candles')==='1')}catch{}},[]);
  const [screen,detach]=useState<ChartKind|null>(null)
  useEffect(()=>{const k=new URLSearchParams(location.search).get('screen');if(k&&['kospi','kosdaq','flow','breadth'].includes(k))detach(k as ChartKind)},[])
  const [windowRange,resize]=useState<Domain|null>(null)
  const miniButton=<button className={styles.miniToggle} aria-pressed={candles} title="지수 미니 차트 · 관측값 6개씩 묶은 요약 캔들" onClick={()=>{change(!candles);try{localStorage.setItem('balta.candles',candles?'0':'1')}catch{}}}>{candles?'미니 선 보기':'미니 캔들 보기'}</button>;
  const prevClose=(k:string)=>{
    const q=quotes.find(q=>q.code===(k==='kospi'?'0001':'1001'));
    return (k==='kospi'||k==='kosdaq')&&q?.price!=null&&q.change!=null&&q.asOf&&Number.isFinite(Date.parse(q.asOf))&&kstParts(new Date(q.asOf)).date===last?.date?q.price-q.change:undefined;
  }
  if(screen)return <main className="ds ds-page ds-screen"><div className="ds-line"><h1>{chartNames[screen]}</h1><a href="/">대시보드 ↗</a></div><p>{date} · {status.label}</p>{rows.length?<MarketChart rows={rows} kind={screen} previousClose={prevClose(screen)} domain={windowRange??chartDomain} events={events} onDomainChange={resize} onReset={()=>resize(null)}/>:<p>{feed.error||'시장 기록 대기'}</p>}</main>
  return <main className="terminal-dashboard" id="main-content" data-climate={pulse.score==null?'':pulse.score>=65?'warm':pulse.score<=35?'cool':'neutral'}>
    <header className={styles.overview}>
      <h1>시장 대시보드</h1>
      <div className={styles.tools}>{miniButton}<LayoutButton start={arrange} arranging={!!draft}/>
        <button className={styles.refresh} disabled={feed.refreshing||snapshot.loading} onClick={() => { void feed.refresh(true); snapshot.refresh(); }} aria-label="데이터 새로고침" aria-busy={feed.refreshing||snapshot.loading}>
          <Icon name="refresh" size={17}/>
        </button>
        <MarketChartImageButton rows={rows} date={date} domain={chartDomain} loading={feed.loading} warning={feed.error||feed.warning}/>
      </div>
      <details className={styles.timing}>
        <summary>
          <time dateTime={date}>{date}</time>
          <span role="status" data-tone={status.tone}>{feed.loading ? '시장 기록 조회 중' : status.label==='데이터 지연' ? status.detail+' · 지연' : status.label}{last ? ' · ' + last.time + ' 기준' : ''}</span>
          <span className={styles.more}>갱신 시각</span><Icon name="right" size={14}/>
        </summary>
        <div className={styles.sources}>
          <b>데이터별 갱신 시각 · KST</b>{miniButton}
          <span>시장 수급 {last?.time || '—'} · {feed.error?'이전 기록':feed.warning?'일부 지연':last?'저장 기준':'미수신'}</span><span>Market Pulse {pulse.time || '—'}</span>
          {quotes.map(q => <span key={q.code}>{q.name} 조회 {q.asOf && Number.isFinite(Date.parse(q.asOf)) ? kstParts(new Date(q.asOf)).clock : '—'}</span>)}
        </div>
      </details>
    </header>
    <div className={styles.briefing}>
    <div className="bt-desk-controls">
      <button disabled={!!draft} aria-pressed={focused} title="트레이딩 집중 모드" onClick={()=>{window.dispatchEvent(new Event(focused?'balta-unfocus':'balta-focus'));window.scrollTo({top:0,behavior:'instant'})}}>{focused?'일반 모드':'집중 모드'}</button>
      <button className="bt-jump" onClick={()=>{const el=document.querySelector('.terminal-chart-row .terminal-price-panel');if(el)el.scrollIntoView({block:'start'});else expand('kospi')}}>지수·선물 ↓</button>
      <button className="bt-jump" onClick={()=>{const el=document.querySelector('.terminal-chart-row .terminal-flow-panel');if(el)el.scrollIntoView({block:'start'});else expand('flow')}}>수급 ↓</button>
    </div>
    <div className="bt-notices">
      {date >= '2026-12-29' && date <= '2027-01-04' && <details>
        <summary><Icon name="calendar" size={14}/><span>1월 4일 개장</span> 선물 09:45 · 주식 10:00 <Icon name="right" size={12}/></summary>
        <p>12월 30일 마지막 거래일 · 12월 31일~1월 3일 휴장</p>
      </details>}
      <a href="/recap">연간 결산 <Icon name="northeast" size={13}/></a>
    </div>
    <ReturnStrip last={last} score={pulse.score}><ImportantSignal events={events}/></ReturnStrip>
    </div>
    {(feed.error || feed.warning) && <div className="terminal-notice" role="alert">{feed.error || feed.warning}{rows.length > 0 && ' · 마지막 조회 기록을 표시합니다.'}</div>}
    <Board trading={focused} activity={<MarketEvents events={events}/>} draft={draft} arrange={arrange} cards={{stats:<div className={styles.quotes} data-quotes="market"><IndexCard details={<SessionRange rows={rows} market="kospi" prior={prior}/>} candles={candles} label="KOSPI" quote={quotes.find(q => q.code === '0001')} fallback={last?.kospi} rows={rows.map(r => r.kospi)} onClick={() => expand('kospi')}/><IndexCard details={<SessionRange rows={rows} market="kosdaq" prior={prior}/>} candles={candles} label="KOSDAQ" quote={quotes.find(q => q.code === '1001')} fallback={last?.kosdaq} rows={rows.map(r => r.kosdaq)} onClick={() => expand('kosdaq')}/><IndexCard label="최근월 선물" quote={quotes.find(q => !['0001', '1001'].includes(q.code))} onClick={() => setModal('future')}/><PulseDial pulse={pulse} delta={delta}/></div>
      ,charts: <div className="terminal-chart-row" data-large-flow={largeFlow} data-resized={!!height} style={height?{'--plot':height+'px'} as React.CSSProperties:undefined}>
        <div className="bt-chart-float" role="group" aria-label="차트 빠른 도구">
          <button onClick={()=>{saveHeight(0);setLargeFlow(v=>!v)}} aria-pressed={largeFlow}>{largeFlow?'기본':'확대'}</button>
          <button onClick={()=>expand('flow')}>수급 상세</button>
          <button onClick={()=>{setHoverMinute(null);setModal('board')}}>비교</button>
        </div>
        <TerminalPriceChart rows={rows} quotes={quotes} date={date} onExpand={expand}/>
        <section className={'terminal-panel terminal-flow-panel ' + styles.flow}>
          <div className="terminal-panel-heading">
            <h2>{flowMarketNames[flowMarket]} 누적 수급 <small className={styles.unit}>억원</small></h2>
            <span className={styles.axis}><i style={{background:overlay.color}}/>{overlay.name} · 우측</span>
            <button className="terminal-icon-button" onClick={() => expand('flow')} aria-label="수급 차트 확대"><Icon name="expand" size={16}/></button>
          </div>
          <div className={styles.investors}>
            {seriesMap.flow.map(item => {
              const a=flowLast?.[item.key as keyof MarketRow];
              const b=prevFlow?.[item.key as keyof MarketRow];
              const diff=typeof a==='number'&&typeof b==='number'?a-b:null;
              return <span key={item.key}>
                <span><i style={{background:item.color}}/>{item.name==='외인'?'외국인':item.name}
                  {diff!=null&&<small className={styles.delta} title={'직전 1분 대비 '+n(diff,0,true)+'억'} aria-label={'직전 1분 대비 '+n(diff,0,true)+'억'}>
                    <span>1분 </span>{diff>0?'↑':diff<0?'↓':'–'}<span> {n(Math.abs(diff),0)}</span>
                  </small>}
                </span>
                <b style={{color:item.color}}><MotionValue value={n(a as number | null,0,true)} scope={date+flowMarket}/></b>
              </span>;
            })}
          </div>
          {rows.length
            ? <MarketChart rows={rows} kind="flow" domain={chartDomain} compact events={events} syncGroup="terminal-overview" onExpand={() => expand('flow')}/>
            : <div className={'terminal-empty terminal-price-empty' + (feed.loading ? ' chart-skeleton' : '')}>{feed.loading ? '수급 기록 조회 중…' : '저장된 수급 기록이 없습니다.'}</div>}
          <div className="terminal-chart-caption bt-flow-footer">
            <span>{last ? last.time+' 기준' : '수급 기록 대기'}</span>
            <button type="button" aria-pressed={largeFlow} onClick={()=>{saveHeight(0);setLargeFlow(v=>!v)}}>{largeFlow?'기본 크기':'크게 보기'}</button>
            <Link href="/flow">수급 상세 <Icon name="right" size={12}/></Link>
          </div>
        </section>
        <div className="bt-resize" role="group" aria-label="차트 크기와 새 창">
          <label>차트 높이 <input aria-label="차트 높이" type="range" min={250} max={800} step={10} value={height||(largeFlow?480:360)}
            onChange={e=>{const h=Number(e.target.value);setDragHeight(h);saveHeight(h)}}
            onBlur={()=>setDragHeight(null)} onPointerUp={()=>setDragHeight(null)} onPointerCancel={()=>setDragHeight(null)}/>
            <output>{height?height+'px':'자동'}</output>
          </label>
          <button title="차트 높이 자동 맞춤" onClick={()=>{setDragHeight(null);saveHeight(0);setLargeFlow(false)}}>초기화</button>
          <details className="bt-detach">
            <summary>새 창 ↗</summary>
            <div>{(['kospi','kosdaq','flow','breadth'] as const).map(k=><a key={k} href={'/?screen='+k} target="_blank" rel="noopener noreferrer" aria-label={chartNames[k]+' 차트 새 창'}>{chartNames[k]} ↗</a>)}</div>
          </details>
          {saveError&&<small>{saveError}</small>}
        </div>
      </div>
      ,context:<Context rows={rows} pulse={pulse} snapshot={sectors}/>,watch:<Watch/>,heat:<Heat snapshot={sectors} stocks={rankedQuotes}/>,capital:<CapitalFlow rows={rows} market={flowMarket} rate={flowMarket === 'combined' ? null : quotes.find(q => q.code === (flowMarket === 'kospi' ? '0001' : '1001'))?.rate}/>
      ,flows:<InvestorFlowPanel rows={rows} date={date} loading={feed.loading}/>
      ,ranks:<div className="terminal-summary-row"><IndicatorTable rows={indicators}/><StockRanking onQuotes={setRankedQuotes}/><NewsPanel/></div>
      ,links:<section className="terminal-shortcuts" aria-label="빠른 메뉴">{shortcuts.map(item => { const contents = <><Icon name={item.icon} size={29}/><div><strong>{item.title}</strong><p>{item.description}</p></div><span className="terminal-shortcut-arrow"><Icon name="right" size={14}/></span></>; return item.href ? <Link key={item.title} href={item.href} className={'terminal-shortcut ' + item.art}>{contents}</Link> : <button key={item.title} onClick={item.click} className={'terminal-shortcut ' + item.art}>{contents}</button>; })}</section>
    }}/>{(snapshot.error || snapshot.data?.warnings.length) ? <p className="terminal-source" role="status">{snapshot.error || snapshot.data?.warnings.join(' · ')} · 미수신 시세는 —로 표시합니다.</p> : null}<QuoteTicker quotes={[...quotes,...rankedQuotes.slice(0,5)]}/><footer className="terminal-footer"><Link href="/" aria-label="발타툴 홈"><Brand/></Link><small>GOOD DATA. BETTER DECISIONS.</small><nav><a href="/baltagyeong.html">발타경</a><Link href="/balta-jungyong">발타 중용</Link><Link href="/disclaimer">책임면책고지</Link></nav></footer><InvestmentDisclaimer/>
    <Modal open={modal === 'chart'} onClose={() => { setModal(returnToBoard ? 'board' : null); setReturnToBoard(false); setHoverMinute(null); }} title="차트 상세" wide className="bt-chart-dialog"><div className="terminal-expanded-chart bt-plot-first"><div className="terminal-segments">{(['kospi', 'kosdaq', 'flow', 'breadth'] as ChartKind[]).map(v => <button key={v} className={kind === v ? 'active' : ''} onClick={() => setKind(v)}>{v === 'flow' ? '수급' : v === 'breadth' ? '시장폭' : v.toUpperCase()}</button>)}</div><MarketChart rows={rows} kind={kind} previousClose={prevClose(kind)} domain={domain} onDomainChange={value => { setDomain(value); if (returnToBoard) setBoardRange("custom"); }} events={events} showMarkers={returnToBoard ? boardMarkers : true} onReset={() => setDomain(chartDomain)}/></div></Modal>
    <Modal open={modal === 'board'} onClose={() => setModal(null)} title={"차트 전체보기 · " + date} full>
      <div className="segmented" aria-label="차트 보드 종류"><button aria-pressed={!boardInvestors} className={!boardInvestors?"active":""} onClick={()=>{setBoardInvestors(false);setHoverMinute(null);}}>기본 차트</button><button aria-pressed={boardInvestors} className={boardInvestors?"active":""} onClick={()=>{setBoardInvestors(true);setHoverMinute(null);}}>세부 수급</button></div>
      <div className={chartStyles.boardToolbar}><div className={chartStyles.boardActions}><div className="segmented" aria-label="차트 시간 범위">{[{value:'data',label:'수집 구간'},{value:'60',label:'1시간'},{value:'30',label:'30분'},{value:'all',label:'전체 장'}].map(item=><button key={item.value} className={boardRange===item.value?'active':''} aria-pressed={boardRange===item.value} onClick={()=>{setBoardRange(item.value);setHoverMinute(null);}}>{item.label}</button>)}</div><button className="button small" onClick={resetBoard}>초기화</button><MarketChartImageButton rows={rows} date={date} domain={boardDomain} events={events} markers={boardMarkers} loading={feed.loading} warning={feed.error||feed.warning}/></div><div className={chartStyles.boardActions} style={boardInvestors?{display:"none"}:undefined}><button className="button small" aria-pressed={boardMarkers} onClick={()=>setBoardMarkers(value=>!value)}>신호 {boardMarkers?'켜짐':'꺼짐'}</button><div className={'segmented '+chartStyles.columnPicker} aria-label="전체보기 열 수">{([2,3] as const).map(value=><button key={value} className={boardColumns===value?'active':''} aria-pressed={boardColumns===value} onClick={()=>setBoardColumns(value)}>{value}열</button>)}</div></div></div>
      <div className={chartStyles.boardStatus}><span><strong>{hoverMinute!==null?'커서 '+minuteLabel(hoverMinute):'최신 '+(last?.time??'—')}</strong> · {minuteLabel(boardDomain[0])}–{minuteLabel(boardDomain[1])} · {rows.length}개 기록</span><span className={feed.error||feed.warning?chartStyles.warning:''}>{feed.error||feed.warning||(feed.refreshing?'갱신 중…':'60초 자동 갱신')}<span className={chartStyles.boardHint}> · 시간축·커서 연동</span></span></div>
      {feed.loading?<div className="chart-loading">시장 기록을 불러오는 중</div>:!rows.length?<div className="empty-state"><strong>{feed.error||'선택한 날짜의 기록이 없습니다.'}</strong><button className="button" onClick={()=>void feed.refresh(true)}>다시 조회</button></div>:boardInvestors?<InvestorFlowPanel rows={rows} date={date} domain={boardDomain}/>:<div className={'chart-board-grid columns-'+boardColumns+' '+chartStyles.boardGrid}>{(['flow','breadth','ratio','kospi','kosdaq','score','index','accel'] as ChartKind[]).map(value=><section className={'panel'+(value==='index'?' '+chartStyles.comparisonCard:'')} key={value}><div className="panel-header"><h3 className="panel-title">{chartNames[value]}</h3><button className="button icon small" aria-label={chartNames[value]+' 크게 보기'} onClick={()=>expand(value)}><Icon name="expand" size={14}/></button></div><MarketChart rows={rows} kind={value} domain={boardDomain} onDomainChange={changeBoardDomain} events={events} showMarkers={boardMarkers} compact hideMeta hoverMinute={hoverMinute} onHoverMinute={setHoverMinute} onReset={resetBoard} syncGroup="terminal-board"/></section>)}</div>}
    </Modal>
    <Modal open={modal === 'future'} onClose={() => setModal(null)} title="최근월 선물"><div className="terminal-menu-content">{quotes.filter(q => !['0001', '1001'].includes(q.code)).map(q => <div key={q.code}><h3>{q.name}</h3><p className="terminal-future-price">{n(q.price, 2)}</p><p>전일 대비 {n(q.change, 2, true)} ({n(q.rate, 2, true)}%)</p><p>거래량 {n(q.volume)} · {q.code}</p></div>)}{!quotes.some(q => !['0001', '1001'].includes(q.code)) && <p>선물 시세를 받지 못했습니다. 잠시 후 다시 조회해 주세요.</p>}<p className="terminal-source">KIS 선물전광판 · 잔존 일수가 가장 짧은 제공 계약</p><button className="button" onClick={snapshot.refresh}>다시 조회</button></div></Modal>
  </main>;
}
