"use client";
import WorkspaceHeading from './WorkspaceHeading';
import { MotionValue } from './LiveEffects';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { formatNumber as n, isValidDate, kstParts, type MarketRow } from '@/lib/balta-model';
import { useMarketFeed } from './useMarketFeed';
import {PulseHistory} from "../desk/Insights";
import MarketPulsePanel, { useMarketPulse } from './MarketPulse';
import { MarketSummary } from './Insights';
import { Icon } from './Icon';
import { observedDomain, type Domain } from './chart-model';
const Chart = dynamic(() => import('./MarketCharts'), { ssr: false, loading: () => <div className="terminal-empty">차트 준비 중…</div> });
export default function TerminalDetail({ view }: { view: 'pulse' | 'breadth' }) {
  const [date, setDate] = useState(''), [customDomain, setDomain] = useState<Domain | null>(null);
  useEffect(() => { const input = new URLSearchParams(window.location.search).get('date'); setDate(input && isValidDate(input) ? input : kstParts().date); }, []);
  const feed = useMarketFeed(date, false, true), last = feed.rows.at(-1), { pulse, sectorStatus,snapshot } = useMarketPulse(feed.rows, date, feed.fetchedAt);
  const domain = customDomain ?? observedDomain(feed.rows);
  return <main id="main-content" className="terminal-detail-page"><WorkspaceHeading title={view === 'pulse' ? 'Market Pulse' : '시장폭'} description={view === 'pulse' ? '시장폭·수급·지수·섹터·가속을 함께 읽습니다.' : '지수 너머, 상승과 하락의 확산을 확인합니다.'}><div className="toolbar"><input type="date" aria-label="조회 날짜" value={date} max={kstParts().date} onChange={e => { if (isValidDate(e.target.value) && e.target.value <= kstParts().date) { setDate(e.target.value); setDomain(null); } }}/><button className="button icon" onClick={() => void feed.refresh(true)} aria-label="새로고침"><Icon name="refresh"/></button></div></WorkspaceHeading>
    {(feed.error || feed.warning) && <div className="terminal-notice" role="alert">{feed.error || feed.warning}</div>}
    {view === 'breadth' && <div className="terminal-breadth-cards">{[['상승 종목', 'up', 'positive'], ['하락 종목', 'down', 'negative'], ['시장폭', 'diff', '']] .map(([name, key, color]) => <section className="terminal-panel" key={key}><h2>{name}</h2><strong className={color}><MotionValue value={n(last?.[key as keyof MarketRow] as number | undefined)} scope={date}/></strong></section>)}</div>}
    <div className="terminal-detail-grid">{view === 'pulse' ? <MarketPulsePanel pulse={pulse} sectorStatus={sectorStatus} warning={feed.warning}/> : <MarketSummary row={last}/>}<section className="terminal-panel pulse-detail-chart"><h2 className="panel-title">{view === 'pulse' ? '장중 시장폭 점수 · −100~+100' : '상승·하락 종목 수 추이'}</h2>{view === 'pulse' && <p className="panel-subtitle" style={{ padding: "4px 16px 8px" }}>종목 수 기준의 상승·하락 균형입니다. 왼쪽 Market Pulse는 수급·지수·섹터 등을 더한 0~100 종합 점수입니다.</p>}{feed.loading ? <div className="terminal-empty">시장 기록 조회 중…</div> : <Chart rows={feed.rows} kind={view === 'pulse' ? 'score' : 'breadth'} domain={domain} onDomainChange={setDomain} onReset={() => setDomain(null)}/>}</section></div>
  {view==="pulse"&&<section className="ds-card"><PulseHistory pulse={pulse} snapshot={snapshot} rows={feed.rows}/></section>}</main>;
}
