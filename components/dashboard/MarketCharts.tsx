"use client";
import {usePanelVisible} from './PanelVisibility';
import {flowZones,buyingTurns} from '@/lib/visual-flow';
import {tap} from '../visual/Haptics';
import {useScrub} from '../desk/useScrub'
import {intervalText} from '@/lib/desk'
import { ChartLatestPoint } from './LiveEffects';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Area, AreaChart, Brush, ComposedChart, ResponsiveContainer, CartesianGrid, XAxis, YAxis, Tooltip, ReferenceLine, ReferenceDot, ReferenceArea } from "recharts";
import { type MarketRow, type MarketEvent, OPEN_MINUTE, REGULAR_CLOSE_MINUTE, CLOSE_MINUTE, minuteLabel, formatNumber, record, numeric, sourceLabel, breadthLabel } from "@/lib/balta-model";
import { Icon } from "./Icon";
import { breadthScoreDetails } from "@/lib/breadth-score";
import { chartColors as colors, chartNames, MIN_WINDOW, seriesMap, chartSeriesValue, fitDomain, zoomDomain, panDomain, observedDomain, comparisonBaseline, relativeIndexValue, chartTicks, type ChartKind, type Domain, type Series } from "./chart-model";
export type { ChartKind, Domain } from "./chart-model";
export { chartNames, fitDomain } from "./chart-model";
import {FlowMarketPicker,useFlowMarket} from './FlowMarketContext';
import {selectMarketRows,flowMarketNames} from '@/lib/market-flow-selection';
import type {InvestorMarket} from '@/lib/investor-flow';
import styles from "./MarketCharts.module.css";

function activeMinute(event: unknown) {
  const minute = numeric(record(event).activeLabel);
  return minute === null ? null : Math.round(Math.max(OPEN_MINUTE, Math.min(CLOSE_MINUTE, minute)));
}
function displayValue(row: MarketRow | undefined, series: Series) {
  const value = chartSeriesValue(row, series);
  return formatNumber(value, series.digits ?? 0, series.signed) + (value === null ? "" : series.unit ?? "");
}
function ChartTooltip({ active, payload, label, series, row, percent, baseline }: {
  active?: boolean; payload?: readonly unknown[]; label?: unknown; series: Series[];
  row?: MarketRow; percent: boolean; baseline?: MarketRow;
}) {
  if (!active || !payload?.length) return null;
  const breadth = series.some(item => item.key === "breadthScore") ? breadthScoreDetails(row) : null;
  return <div className="chart-tooltip"><strong className="num">{minuteLabel(Number(label))} KST</strong>
    {series.map(item => <div className="tooltip-row" key={item.key}>
      <span style={{ color: item.color }}>{item.name}</span>
      <strong className="num">{chartSeriesValue(row,item)===null?'미수집':displayValue(row, item)}{percent && relativeIndexValue(row, item, baseline) !== null && <small> · {formatNumber(relativeIndexValue(row, item, baseline), 2, true)}%</small>}</strong>
    </div>)}
    {series.some(item => ["foreignFlow", "instFlow", "indivFlow"].includes(item.key)) && row && row.flowSource !== "LIVE" && <div className={styles.sourceNote}>{sourceLabel(row.flowSource)}</div>}
    {breadth && <div className={styles.scoreExplanation}>상승 {formatNumber(breadth.upPercent, 1)}% − 하락 {formatNumber(breadth.downPercent, 1)}%<br/>전체 {formatNumber(breadth.total)}종목 · 보합 포함</div>}
    {series.some(item => ["diff", "accel", "marketScore", "breadthScore", "upRatio", "downRatio"].includes(item.key)) && row && row.breadthSource !== "LIVE" && <div className={styles.sourceNote}>{breadthLabel(row.breadthSource)}</div>}
  </div>;
}
type ChartProps = {
  previousClose?:number;
  flowMarketOverride?: InvestorMarket; flowOverlay?: boolean;
  rows: MarketRow[]; kind: ChartKind; domain: Domain; onDomainChange?: (domain: Domain) => void;
  selectedMinute?: number | null; events?: MarketEvent[]; showMarkers?: boolean; compact?: boolean; autoScale?: boolean; syncGroup?: string;
  hoverMinute?: number | null; onHoverMinute?: (minute: number | null) => void; onExpand?: () => void; onReset?: () => void; onLatest?: () => void;
  dataCaption?: string; refreshing?: boolean; hideMeta?: boolean; plotHeight?: number;
};
function MarketChart({ previousClose,rows:sourceRows, flowMarketOverride, flowOverlay, kind, domain, onDomainChange, selectedMinute, events = [], showMarkers = true, compact = false, autoScale = true, syncGroup = "balta-main", hoverMinute = null, onHoverMinute, onExpand, onReset, onLatest, dataCaption = "", refreshing = false, hideMeta = false, plotHeight }: ChartProps) {
  const panelVisible=usePanelVisible();
  const sharedMarket=useFlowMarket().market,market=flowMarketOverride??sharedMarket;
  const rows=useMemo(()=>['flow','breadth','ratio','score','accel'].includes(kind)?selectMarketRows(sourceRows,market):sourceRows,[sourceRows,kind,market]);
  const [overlay,setOverlay]=useState(true),[combinedIndex,setCombinedIndex]=useState<'kospi'|'kosdaq'>('kospi');
  const withIndex=kind==='flow'&&(flowOverlay??overlay),flowIndex=market==='combined'?combinedIndex:market;
  const id = useId().replace(/:/g, "");
  const plot = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [drag, setDrag] = useState<Domain | null>(null);
  const [dragMode, setDragMode] = useState<"zoom" | "pan">("zoom");
  const [localHover, setLocalHover] = useState<number | null>(null);
  const dragOrigin = useRef<Domain | null>(null);
  const dragBounds = useRef<{ left: number; width: number } | null>(null);
  const [plotWidth, setPlotWidth] = useState(500);
  const [indexMode, setIndexMode] = useState<"percent" | "raw">("percent");
  const allSeries=useMemo<Series[]>(()=>withIndex?[...seriesMap.flow,{...seriesMap[flowIndex][0],axis:'right'}]:seriesMap[kind],[kind,withIndex,flowIndex]);
  const visible = useMemo(() => allSeries.filter(series => !hidden.includes(series.key)), [allSeries, hidden]);
  const percent = kind === "index" && indexMode === "percent";
  const dualAxis = kind === "index" && !percent || withIndex;
  const baseline = useMemo(() => comparisonBaseline(rows), [rows]);
  const rowByMinute = useMemo(() => new Map(rows.map(row => [row.minute, row])), [rows]);
  const valueForPlot = useCallback((row: MarketRow | undefined, series: Series) => percent
    ? relativeIndexValue(row, series, baseline) : chartSeriesValue(row, series), [percent, baseline]);
  const axisFor = (series: Series) => percent ? "left" : series.axis ?? "left";
  // The dashboard already shows all three latest amounts above the plot.
  const overview = kind==='flow' && syncGroup==='terminal-overview' && compact;
  const rail=kind==='flow'&&!overview&&plotWidth>=455?59:0;
  const leftAxis = overview ? (plotWidth<400?46:52) : 62;
  const rightAxis = overview ? (plotWidth<400?38:44) : 52;
  const marginLeft = overview?0:4, marginRight=overview?(dualAxis?3:20):32+rail;
  const leftInset = marginLeft+leftAxis, rightInset = marginRight+(dualAxis?rightAxis:0);
  const zones=useMemo(()=>kind==='flow'&&showMarkers&&visible.some(s=>s.key==='foreignFlow')&&visible.some(s=>s.key==='instFlow')?flowZones(rows,...domain):[],[rows,kind,domain,showMarkers,visible]);
  const turns=useMemo(()=>kind==='flow'&&showMarkers?buyingTurns(rows,...domain):[],[rows,kind,domain,showMarkers]);
  const latest = rows.at(-1), fullDomain = domain[0] === OPEN_MINUTE && domain[1] === CLOSE_MINUTE;
  const width = domain[1] - domain[0];
  const allPoints = useMemo(() => {
    return Array.from({ length: CLOSE_MINUTE - OPEN_MINUTE + 1 }, (_, index) => {
      const minute = OPEN_MINUTE + index;
      const row = rowByMinute.get(minute);
      const point: Record<string, unknown> = { minute, time: minuteLabel(minute) };
      if (row) Object.assign(point, row);
      for (const series of allSeries) point[series.key] = valueForPlot(row, series);
      return point;
    });
  }, [rowByMinute, allSeries, valueForPlot]);
  const points = useMemo(() => allPoints.slice(domain[0] - OPEN_MINUTE, domain[1] - OPEN_MINUTE + 1), [allPoints, domain]);
  const scrub=useScrub(syncGroup==='terminal-overview')
  const inspectedMinute = scrub.locked??scrub.other??(onHoverMinute ? hoverMinute : localHover);
  const inspectedRow = inspectedMinute === null ? undefined : rowByMinute.get(inspectedMinute);
  const isInspecting = inspectedMinute !== null;
  const selectedInView = selectedMinute != null && selectedMinute >= domain[0] && selectedMinute <= domain[1] ? selectedMinute : null;
  const readoutRow = isInspecting ? inspectedRow : selectedInView !== null ? rowByMinute.get(selectedInView) : latest;
  const cross=visible[0]&&inspectedRow?valueForPlot(inspectedRow,visible[0]):null;
  const referenceMinute = inspectedMinute ?? selectedInView;
  const setHover = (minute: number | null) => { scrub.send(scrub.locked??minute);setLocalHover(minute); onHoverMinute?.(minute); };
  const reset = () => { setHover(null); if (onReset) onReset(); else onDomainChange?.(observedDomain(rows)); };
  const zoom = (factor: number, anchor?: number) => onDomainChange?.(zoomDomain(domain, factor, anchor));
  const pan = (direction: number) => onDomainChange?.(panDomain(domain, direction * Math.max(1, Math.round(width / 4))));

  // Native, non-passive wheel listener allows chart zoom without hijacking ordinary page scroll.
  useEffect(() => {
    const element = plot.current;
    if (!element || !onDomainChange) return;
    const wheel = (event: WheelEvent) => {
      if ((!event.ctrlKey && !event.metaKey) || !event.deltaY) return;
      event.preventDefault();
      const rect = element.getBoundingClientRect(), left = leftInset, right = rightInset;
      const fraction = Math.max(0, Math.min(1, (event.clientX - rect.left - left) / Math.max(1, rect.width - left - right)));
      onDomainChange(zoomDomain(domain, event.deltaY > 0 ? 1.25 : .8, domain[0] + fraction * (domain[1] - domain[0])));
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [domain, leftInset, rightInset, onDomainChange, panelVisible]);

  const fixedDomain = useMemo(() => {
    if (kind === "score") return [-110, 110];
    if (kind === "ratio") return [-3, 103];
    if (["index", "kospi", "kosdaq"].includes(kind) || autoScale) return ["auto", "auto"];
    const max = Math.max(kind === "flow" ? 1200 : 1800, ...rows.filter(row => row.minute >= domain[0] && row.minute <= domain[1]).flatMap(row => visible.filter(s => s.axis !== "right").map(s => Math.abs(chartSeriesValue(row, s) ?? 0))));
    return [-Math.ceil(max * 1.05), Math.ceil(max * 1.05)];
  }, [kind, autoScale, rows, domain, visible]);
  const ticks = chartTicks(domain, Math.max(120, plotWidth - leftInset - rightInset));
  const markerPoints = useMemo(() => {
    if (!showMarkers || !visible.length || kind === "ratio" || market!=="combined") return [];
    const turningType = /^(NET_CROSS|PIVOT_|BREADTH_REVERSAL_|FLOW_REVERSAL_|INDEX_FLOW_DIVERGENCE_|INTRADAY_(HIGH|LOW)_TURN)/;
    const gap = Math.max(3, Math.ceil(width / (compact ? 9 : 16)));
    const selected: { event: MarketEvent; y: number; series: Series }[] = [];
    for (const event of [...events].sort((a, b) => (a.level === "강" ? 0 : 1) - (b.level === "강" ? 0 : 1) || a.minute - b.minute)) {
      if(kind==="flow"&&event.type==="NET_CROSS"&&turns.some(t=>t.minute===event.minute))continue;
      if (event.minute < domain[0] || event.minute > domain[1]) continue;
      // Legacy score thresholds do not describe the new breadth-balance series.
      if (kind === "score" && event.type.startsWith("SCORE_")) continue;
      if (event.level !== "강" && !turningType.test(event.type)) continue;
      if (selected.some(point => Math.abs(point.event.minute - event.minute) < gap)) continue;
      const row = rowByMinute.get(event.minute);
      // Position every marker on an actually visible series, never on hidden flowPower.
      const series = event.type==='NET_CROSS'&&kind==='flow'?visible.find(item=>item.key===(event.label.startsWith('기관')?'instFlow':'foreignFlow')):visible.find(item => valueForPlot(row, item) !== null);
      if (!series) continue;
      const value = valueForPlot(row, series);
      if (value !== null) selected.push({ event, y: value, series });
    }
    return selected;
  }, [showMarkers, visible, kind, width, compact, events, domain, rowByMinute, valueForPlot,market,turns]);
  if(!panelVisible)return null;
  const hasData = points.some(point => visible.some(series => point[series.key] !== null && point[series.key] !== undefined));
  const unit = percent ? "%" : kind === "flow" ? "억원" : kind === "ratio" ? "%" : kind === "score" ? "점" : kind === "breadth" ? "개" : kind === "accel" ? "개" : "pt";
  const axisTick = (value: number) => Number(value).toLocaleString("ko-KR", { maximumFractionDigits: percent ? 3 : ["index", "kospi", "kosdaq"].includes(kind) ? 2 : 0 });
  const currentVisible = latest && latest.minute >= domain[0] && latest.minute <= domain[1];
  return <div className={styles.chart + " terminal-chart" + (compact ? " is-compact" : "")} data-chart-kind={kind} data-market={market} data-inspecting={isInspecting || undefined}>
    <div className="chart-readout">
      {["breadth","ratio","score","accel"].includes(kind)&&<div className={styles.flowTools+' bt-market-tools'}><FlowMarketPicker label="차트 시장 선택"/><span>{flowMarketNames[market]} 상승·하락 종목 기준 · 미수집 구간은 표시하지 않습니다.</span></div>}
      {kind==='flow'&&<div className={styles.flowTools+' bt-market-tools'}>{flowMarketOverride===undefined&&<FlowMarketPicker label="차트 수급 시장"/>}{flowOverlay===undefined&&(market==='combined'?
      <select className="filter-select bt-index-choice" aria-label="겹쳐 볼 지수" value={withIndex?combinedIndex:'off'} onChange={e=>{
        const next=e.target.value;
        setOverlay(next!=='off');
        if(next==='kospi'||next==='kosdaq')setCombinedIndex(next)
      }}>
        <option value="off">지수 끄기</option><option value="kospi">KOSPI 지수</option><option value="kosdaq">KOSDAQ 지수</option>
      </select>:<button className="button small" aria-pressed={withIndex} onClick={()=>setOverlay(v=>!v)}>지수 {withIndex?'켜짐':'꺼짐'}</button>)}<span>{flowMarketNames[market]} · 왼쪽 수급(억원){withIndex?' / 오른쪽 '+flowMarketNames[flowIndex]+' 지수(pt)':''}</span></div>}
    <div className={"chart-readout-meta" + (hideMeta ? " " + styles.hiddenMeta : "")}><span className="num">{isInspecting ? "커서 " + minuteLabel(inspectedMinute) : selectedInView !== null ? "선택 " + minuteLabel(selectedInView) : "최신 " + (latest?.time ?? "—")}{referenceMinute != null && !readoutRow ? " · 기록 없음" : " 기준"}</span><span>{refreshing ? "갱신 중…" : dataCaption}</span></div>
      <div className="chart-values" aria-label={isInspecting ? "커서 시각 수치 및 차트 항목 표시" : selectedInView !== null ? "선택 시각 수치 및 차트 항목 표시" : "최신 수치 및 차트 항목 표시"}>
        {allSeries.map(s => <button key={s.key} className="series-card" aria-pressed={!hidden.includes(s.key)} aria-label={s.name + " " + displayValue(readoutRow, s) + ", 그래프 " + (hidden.includes(s.key) ? "표시" : "숨기기")} onClick={() => setHidden(old => old.includes(s.key) ? old.filter(x => x !== s.key) : [...old, s.key])}>
          <span className="series-name"><i style={{ background: s.color }}/>{s.name}<span className="series-visibility">{hidden.includes(s.key) ? "숨김" : ""}</span></span>
          <strong className="num" style={{ color: s.color }}>{displayValue(readoutRow, s)}</strong>{percent && <small className={styles.changeValue}>{formatNumber(relativeIndexValue(readoutRow, s, baseline), 2, true)}{relativeIndexValue(readoutRow, s, baseline) === null ? "" : "%"}</small>}
        </button>)}
      </div>
      {kind === "score" && <div className={styles.scoreExplanation} title="(상승 종목 수 − 하락 종목 수) ÷ (상승 + 하락 + 보합 종목 수) × 100. Market Pulse 종합 점수와 다른 지표입니다.">상승 비율 − 하락 비율 · 0은 균형</div>}
      {kind === "flow" && readoutRow && readoutRow.flowSource !== "LIVE" && <div className="chart-source-note"><Icon name="warning" size={13}/>{sourceLabel(readoutRow.flowSource)}</div>}
      {["breadth", "ratio", "score", "accel"].includes(kind) && readoutRow && readoutRow.breadthSource !== "LIVE" && <div className="chart-source-note"><Icon name="warning" size={13}/>{breadthLabel(readoutRow.breadthSource)}</div>}
    </div>
    {kind === "index" && <div className={styles.comparisonTools}>
      <div className="segmented" aria-label="지수 비교 기준"><button className={percent ? "active" : ""} aria-pressed={percent} onClick={() => setIndexMode("percent")}>변화율</button><button className={!percent ? "active" : ""} aria-pressed={!percent} onClick={() => setIndexMode("raw")}>지수</button></div>
      <span>{percent ? baseline ? baseline.time + " = 0% · 전일 대비 아님" : "공통 기준 시각 없음" : "왼쪽 KOSPI · 오른쪽 KOSDAQ"}</span>
    </div>}
    <div className="chart-controls">
      <div className="chart-control-group"><button className="button ghost icon small" aria-label="차트 확대" title="확대 (+)" disabled={!onDomainChange || width <= MIN_WINDOW} onClick={() => zoom(.5)}>+</button><button className="button ghost icon small" aria-label="차트 축소" title="축소 (−)" disabled={!onDomainChange || fullDomain} onClick={() => zoom(2)}>−</button><span className="chart-zoom num">{((CLOSE_MINUTE - OPEN_MINUTE) / width).toFixed(1)}×</span><button className="button ghost icon small" aria-label="이전 시간대로 이동" disabled={!onDomainChange || domain[0] <= OPEN_MINUTE} onClick={() => pan(-1)}><Icon name="left" size={14}/></button><button className="button ghost icon small" aria-label="다음 시간대로 이동" disabled={!onDomainChange || domain[1] >= CLOSE_MINUTE} onClick={() => pan(1)}><Icon name="right" size={14}/></button></div>
      <div className="chart-control-group">{!compact && <button className="button ghost small" aria-pressed={dragMode === "pan"} onClick={() => setDragMode(old => old === "zoom" ? "pan" : "zoom")} title="드래그 동작 전환">{dragMode === "zoom" ? "드래그: 확대" : "드래그: 이동"}</button>}<button className="button ghost small" onClick={reset} disabled={!onDomainChange}>초기화</button>{!compact && <button className="button ghost small" disabled={!latest || !onDomainChange} onClick={() => { if (onLatest) onLatest(); else if (latest) onDomainChange?.(fitDomain(latest.minute - 60, latest.minute)); }}>최근 1시간</button>}{onExpand && <button className="button ghost icon small" aria-label={chartNames[kind] + " 화면 확대"} onClick={onExpand}><Icon name="expand" size={15}/></button>}</div>
    </div>
    <div className="chart-inspection" id={id + "-help"}><span className="num">{minuteLabel(domain[0])}–{minuteLabel(domain[1])}</span><span>{compact ? "시간축·커서 연동" : "드래그 확대 · Ctrl/⌘ + 휠 · 더블클릭 초기화"}</span></div>
    {!compact&&<div className="ds-range">{intervalText(rows,domain[0],domain[1])}</div>}
    {scrub.locked!=null&&<button className="button small" onClick={scrub.reset}>{minuteLabel(scrub.locked)} 고정 해제 ×</button>}
    <div ref={plot} onPointerDown={e=>{const box=e.currentTarget.getBoundingClientRect();scrub.down(e,x=>{const target=domain[0]+Math.max(0,Math.min(1,(x-box.left-leftInset)/Math.max(1,box.width-leftInset-rightInset)))*width;return rows.length?rows.reduce((a,b)=>Math.abs(b.minute-target)<Math.abs(a.minute-target)?b:a).minute:null})}} onPointerUp={scrub.cancel} onPointerCancel={scrub.cancel} style={plotHeight===undefined?undefined:{height:plotHeight,minHeight:plotHeight}} className={"chart-frame chart-plot" + (compact ? " compact" : "") + (dragMode === "pan" ? " pan-mode" : "")} role="group" tabIndex={0} aria-label={chartNames[kind] + " 차트. 플러스·마이너스 키로 확대·축소, 좌우 방향키로 시간 이동, Home 키로 초기화."} aria-describedby={id + "-help"}
      onMouseLeave={() => { setDrag(null); setHover(null); }}
      onDoubleClick={reset} onKeyDown={event => { if (event.target !== event.currentTarget || !onDomainChange) return; if (["+", "=", "-", "ArrowLeft", "ArrowRight", "Home", "Escape"].includes(event.key)) event.preventDefault(); if (["+", "="].includes(event.key)) zoom(.5); else if (event.key === "-") zoom(2); else if (event.key === "ArrowLeft") pan(-1); else if (event.key === "ArrowRight") pan(1); else if (event.key === "Home") reset(); else if (event.key === "Escape") { setDrag(null); setHover(null); } }}>
      <span className={styles.axisUnit} aria-hidden="true">{unit}</span>
      {!hasData && <div className={styles.emptyPlot}>{visible.length ? "이 구간에 표시할 기록이 없습니다" : "지표 이름을 눌러 그래프를 표시하세요"}</div>}
      {rail>0&&currentVisible&&<div className="bt-rail" data-narrow={!rail} hidden={isInspecting} aria-label="최신 순매수 금액">
        {visible.filter(s=>s.axis!=='right'&&chartSeriesValue(latest,s)!=null).sort((a,b)=>Number(chartSeriesValue(latest,b))-Number(chartSeriesValue(latest,a))).map(s=><span key={s.key} style={{color:s.color}}>{s.name}<b>{displayValue(latest,s)}</b></span>)}
      </div>}
      {syncGroup==='terminal-overview'&&isInspecting&&<div className="bt-cursor">{minuteLabel(inspectedMinute)} {visible.filter(s=>s.axis!=='right').map(s=><span key={s.key} style={{color:s.color}}>{s.name} {displayValue(inspectedRow,s)}</span>)}</div>}
      <ResponsiveContainer width="100%" height="100%" minWidth={0} onResize={value => setPlotWidth(value)}>
        <ComposedChart data={points} margin={{ top: 20, left: marginLeft, right: marginRight, bottom: overview?0:4 }} syncId={syncGroup} syncMethod="value" accessibilityLayer
          onMouseDown={event => { const m = activeMinute(event); if (onDomainChange && m !== null) { setDrag([m, m]); dragOrigin.current = [...domain]; const rect = plot.current?.getBoundingClientRect(); if (rect) dragBounds.current = { left: rect.left + leftInset, width: Math.max(1, rect.width - leftInset - rightInset) }; } }}
          onMouseMove={(event, mouse) => { const m = activeMinute(event); setHover(m); if (!drag || m === null) return; if (dragMode === "pan" && dragOrigin.current && dragBounds.current) { const fraction = (mouse.clientX - dragBounds.current.left) / dragBounds.current.width; const originMinute = dragOrigin.current[0] + fraction * (dragOrigin.current[1] - dragOrigin.current[0]); onDomainChange?.(panDomain(dragOrigin.current, drag[0] - originMinute)); } else setDrag([drag[0], m]); }}
          onMouseUp={event => { const m = activeMinute(event); if (drag && dragMode === "zoom" && onDomainChange) { const end = m ?? drag[1]; if (Math.abs(end - drag[0]) >= 2) onDomainChange(fitDomain(drag[0], end)); } setDrag(null); }}
          onMouseLeave={() => { setDrag(null); setHover(null); }}
          onTouchStart={event => {tap();setHover(activeMinute(event))}} onTouchMove={event => {const m=activeMinute(event);if(m!==null&&m!==inspectedMinute){scrub.cancel();tap()}setHover(m)}} onTouchEnd={() => setHover(null)}>
          <defs>{allSeries.map(s => <linearGradient key={s.key} id={id + s.key} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={s.color} stopOpacity={kind === "flow" || kind === "index" ? .065 : .18}/><stop offset="100%" stopColor={s.color} stopOpacity={.008}/></linearGradient>)}</defs>
          {domain[1]>REGULAR_CLOSE_MINUTE&&<ReferenceArea yAxisId="left" x1={Math.max(domain[0],REGULAR_CLOSE_MINUTE)} x2={domain[1]} fill="#8995c6" stroke="none" fillOpacity={.064}/>}
          {previousClose!=null&&<ReferenceLine yAxisId="left" y={previousClose} stroke="#aab6ca" strokeDasharray="5 5" ifOverflow="extendDomain" label={{value:'전일 '+previousClose.toFixed(2),fill:'#bdc6d5',position:'insideTopLeft',fontSize:11}}/>}
          {cross!=null&&<ReferenceLine yAxisId={axisFor(visible[0])} y={cross} stroke="#b5c0cf" strokeDasharray="3 4" strokeOpacity={.66}/>}
          {zones.map(z=><ReferenceArea key={z.start} yAxisId="left" x1={z.start} x2={z.end} fill={z.delta>0?'#ff7169':'#589fff'} stroke="none" fillOpacity={.085}/>)}
          <CartesianGrid vertical={false} stroke="var(--balta-grid,#495260)" strokeOpacity={.42} strokeDasharray="2 5"/>
          <XAxis dataKey="minute" type="number" domain={domain} ticks={ticks} tickFormatter={minuteLabel} tick={{ fill: "#b2bdca", fontSize: 12 }} tickLine={false} axisLine={{ stroke: "#33373e" }} minTickGap={18} height={overview?26:32} allowDataOverflow />
          <YAxis yAxisId="left" domain={fixedDomain} tick={{ fill: "#b2bdca", fontSize: overview&&plotWidth<400?11.5:12.5 }} tickFormatter={axisTick} ticks={kind === "score" ? [-100, -50, 0, 50, 100] : kind === "ratio" ? [0, 25, 50, 75, 100] : undefined} allowDecimals={percent || ["index", "kospi", "kosdaq"].includes(kind)} tickLine={false} axisLine={false} width={leftAxis} tickCount={5}/>
          {dualAxis && <YAxis yAxisId="right" orientation="right" domain={["auto", "auto"]} tick={{ fill: withIndex ? seriesMap[flowIndex][0].color : colors.violet, fontSize: overview&&plotWidth<400?11:12.5 }} tickLine={false} axisLine={false} width={rightAxis}/>}
          <Tooltip active={isInspecting} position={plotWidth < 500 ? { x: 8, y: 18 } : undefined} content={props => hideMeta ? null : <ChartTooltip active={props.active} payload={props.payload} label={props.label} series={visible} row={rowByMinute.get(Number(props.label))} percent={percent} baseline={baseline}/>} cursor={false} isAnimationActive={false} wrapperStyle={{ pointerEvents: "none", zIndex: 10 }}/>
          {domain[0] < REGULAR_CLOSE_MINUTE && domain[1] > REGULAR_CLOSE_MINUTE && <ReferenceLine yAxisId="left" x={REGULAR_CLOSE_MINUTE} stroke="#6f7782" strokeOpacity={.45} strokeDasharray="4 5" label={{ value: "정규장 마감", fill: "#8f98a6", fontSize: 10, position: "insideTopRight" }}/>}
          {(percent || !["index", "kospi", "kosdaq"].includes(kind)) && <ReferenceLine yAxisId="left" y={kind === "ratio" ? 50 : 0} stroke={kind === "accel" ? "#64d8ed" : "#717780"} strokeWidth={kind === "accel" ? 2.2 : 1} strokeOpacity={kind === "accel" ? .95 : .6} strokeDasharray={kind === "accel" ? undefined : "4 5"} ifOverflow={kind === "accel" ? "extendDomain" : "discard"} label={kind === "accel" ? { value: "0 기준", position: "insideTopRight", fill: "#8ce6f2", fontSize: 11 } : undefined}/>}
          {visible.map(s => <Area key={s.key} yAxisId={axisFor(s)} dataKey={s.key} name={s.name} type="linear" stroke={s.color} strokeWidth={s.axis==="right"?1.8:compact?2:2.3} strokeOpacity={s.axis === "right" ? 0.85 : 1} strokeLinejoin="round" strokeLinecap="round" fill={"url(#" + id + s.key + ")"} baseValue={!percent && (["index", "kospi", "kosdaq"].includes(kind)||s.axis==="right") ? "dataMin" : 0} dot={false} activeDot={isInspecting ? { r: 4, stroke: "#0d0f12", strokeWidth: 2 } : false} connectNulls={false} isAnimationActive={false}/>)}
          {!compact&&(kind==='kospi'||kind==='kosdaq')&&(['최고','최저'] as const).map((label,i)=>{
            const valid=rows.filter(r=>r.minute>=domain[0]&&r.minute<=domain[1]&&r[kind]!=null);if(valid.length<2||!visible[0])return null;
            const extreme=valid.reduce((a,b)=>(i?b[kind]!<a[kind]!:b[kind]!>a[kind]!)?b:a);
            const y=valueForPlot(extreme,visible[0]);if(y===null)return null
            return <ReferenceDot key={label} x={extreme.minute} y={y} yAxisId={axisFor(visible[0])} r={3} fill={i?'#4295ff':'#ff5364'} label={{value:label+' '+y.toFixed(2)+' · '+minuteLabel(extreme.minute),position:i?'bottom':'top',fontSize:10,fill:'#c6cad2'}}/>
          })}
          {turns.map(t=>{const s=visible.find(v=>v.key===t.key);return s?<ReferenceDot key={t.key+t.minute} x={t.minute} y={t.value} yAxisId="left" r={4} shape={p=><g><title>{t.time+' '+s.name+' 순매수 전환'}</title><path transform={'translate('+p.cx+','+p.cy+')'} d="M0 -5 L5 4 H-5 Z" stroke="#0c121b" fill={s.color}/></g>}/>:null})}
          {markerPoints.map(({ event, y, series }) => <ReferenceDot key={event.id} yAxisId={axisFor(series)} x={event.minute} y={y} r={3.5} fill={event.direction === "up" ? colors.red : event.direction === "down" ? colors.blue : colors.yellow} stroke="#0d0f12" strokeWidth={1.5}
            shape={props => <g><title>{event.time + " · " + event.label + " · " + event.message}</title><circle cx={props.cx} cy={props.cy} r={3.5} fill={props.fill} stroke="#0d0f12" strokeWidth={1.5}/></g>}/>)}
          {currentVisible&&!isInspecting&&(kind==='kospi'||kind==='kosdaq')&&latest[kind]!=null&&visible.length>0&&<ReferenceLine yAxisId="left" y={latest[kind]!} stroke={visible[0].color} strokeOpacity={.56} strokeDasharray="4 5" label={{value:latest[kind]!.toFixed(2),position:"insideRight",fill:visible[0].color,fontWeight:700,fontSize:12,stroke:'#10141a',strokeWidth:3,paintOrder:'stroke'}}/>}
          {currentVisible && <ReferenceLine yAxisId="left" x={latest.minute} stroke="#aeb4bf" strokeOpacity={.3} strokeDasharray="2 5"/>}
          {currentVisible && visible.map(s => { const value = valueForPlot(latest, s); return value === null ? null : <ReferenceDot key={s.key} yAxisId={axisFor(s)} x={latest.minute} y={value} r={3} fill={s.color} stroke="#0d0f12" strokeWidth={1.5} shape={props => <g>{s.axis === "right" && <circle cx={props.cx} cy={props.cy} r={5.5} fill={s.color} fillOpacity={0.18}/>}<ChartLatestPoint cx={props.cx} cy={props.cy} color={s.color} date={latest.date} time={latest.time} enabled={latest.session === "REGULAR" && (s.key.includes("Flow") ? latest.flowSource === "LIVE" : ["up", "down", "breadthScore", "diff", "upRatio", "downRatio"].includes(s.key) ? latest.breadthSource === "LIVE" : true)}/></g>}/>; })}
          {referenceMinute != null && referenceMinute >= domain[0] && referenceMinute <= domain[1] && <ReferenceLine yAxisId="left" x={referenceMinute} stroke="#ccd0d6" strokeDasharray="3 4" label={{ value: minuteLabel(referenceMinute), position: "insideTopRight", fill: "#dbe2ec", fontSize: 10 }}/>}
          {drag && dragMode === "zoom" && <ReferenceArea yAxisId="left" x1={Math.min(...drag)} x2={Math.max(...drag)} fill="#9caec7" fillOpacity={.15} stroke="#99a8bd" strokeOpacity={.45}/>}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
    {kind==='flow'&&showMarkers&&!compact&&<small className="bt-hint">▲ 주체별 최근 순매수 전환 최대 3회 · 음영은 정규장 10분 단위 외인·기관 합산 순매수 변화폭 상위 3구간 (빨강 증가 / 파랑 감소)</small>}
    {!compact && onDomainChange && <div className="chart-navigator"><div className="navigator-caption"><span>전체 장 탐색</span><span className="num">{minuteLabel(domain[0])}–{minuteLabel(domain[1])} · {width}분</span></div><div className="navigator-frame"><ResponsiveContainer width="100%" height="100%" minWidth={0}><ComposedChart data={allPoints} margin={{ top: 0, left: 0, right: 0, bottom: 0 }}><Brush dataKey="minute" height={40} y={0} travellerWidth={9} startIndex={domain[0] - OPEN_MINUTE} endIndex={domain[1] - OPEN_MINUTE} stroke="#636b77" fill="#101215" tickFormatter={minuteLabel} ariaLabel="조회 시간 범위. 양끝 핸들로 확대하고 선택 영역을 끌어 이동하세요." onChange={value => { if (value.startIndex != null && value.endIndex != null) onDomainChange(fitDomain(OPEN_MINUTE + value.startIndex, OPEN_MINUTE + value.endIndex)); }}><AreaChart data={allPoints}><Area dataKey={allSeries[0].key} stroke={allSeries[0].color} fill={allSeries[0].color} fillOpacity={.06} strokeWidth={1} isAnimationActive={false} connectNulls={false}/></AreaChart></Brush></ComposedChart></ResponsiveContainer></div><div className="navigator-inputs"><label>시작 <input type="range" min={OPEN_MINUTE} max={domain[1] - MIN_WINDOW} value={domain[0]} aria-label="차트 시작 시각" aria-valuetext={minuteLabel(domain[0])} onChange={e => onDomainChange([Number(e.target.value), domain[1]])}/></label><label>끝 <input type="range" min={domain[0] + MIN_WINDOW} max={CLOSE_MINUTE} value={domain[1]} aria-label="차트 종료 시각" aria-valuetext={minuteLabel(domain[1])} onChange={e => onDomainChange([domain[0], Number(e.target.value)])}/></label></div></div>}
  </div>;
}
export default memo(MarketChart);
