'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatNumber, minuteLabel, type MarketRow } from '@/lib/balta-model';
import type { InvestorMarket } from '@/lib/investor-flow';
import { capitalInsights, type FlowField } from '@/lib/capital-insights';
import { flowParticleCount, freshMarketRecord } from '@/lib/live-interface';
import { useMarketClock, useMotion, useMotionTarget } from './LiveInterface';

function FiveMinuteChart({ points }: { points: (number | null)[] }) {
  const valid = points.filter((value): value is number => value !== null);
  if (!valid.length) return null;
  const min = Math.min(...valid), max = Math.max(...valid);
  const dots = points.flatMap((value,i) => value === null ? [] : [{
    x:5+i*46, y:max===min ? 19 : 32-(value-min)/(max-min)*26, start:i===0 || points[i-1]===null,
  }]);
  const path = dots.map(({x,y,start})=>(start?'M':'L')+x+' '+y).join(' ');
  return <svg viewBox="0 0 240 40" className="capital-spark" aria-label="최근 5분간 분별 누적 순매수" role="img">
    <title>{points.map(value=>value===null?'미수신':formatNumber(value)+'억원').join(', ')}</title>
    <path d={path} fill="none" stroke="currentColor" strokeWidth="1.7"/>{dots.map(dot=><circle key={dot.x} cx={dot.x} cy={dot.y} r={2.5}/>)}
  </svg>;
}

export default function CapitalFlow({ rows, market = 'combined', rate }: { rows: MarketRow[]; market?: InvestorMarket; rate?: number | null }) {
  const { last, lanes, summary } = useMemo(() => capitalInsights(rows,market), [rows,market]);
  const { level, visible } = useMotion();
  const { now, holidays } = useMarketClock();
  const { ref, active, inView } = useMotionTarget<HTMLElement>();
  const [selected,setSelected] = useState<FlowField | null>(null);
  const [notice,setNotice] = useState<{scope:string; text:string} | null>(null);
  const previous = useRef<{scope:string; minute:number} | null>(null);
  const detailId = useId();
  const live = !!last && last.session==='REGULAR' && last.flowSource==='LIVE' && freshMarketRecord(last.date,last.time,now,holidays);
  const selection = lanes.find(lane=>lane.field===selected);
  const marketName = market === 'combined' ? 'KRX 합산' : market.toUpperCase();
  const scope = market+(last?.date ?? '')+(last?.session ?? '');
  useEffect(() => {
    const before = previous.current;
    previous.current = last ? {scope,minute:last.minute} : null;
    if (!last || !before || before.scope!==scope || !live || !visible || !inView || last.minute<=before.minute) return;
    const turns = lanes.flatMap(({name,crossing}) => crossing && crossing.minute>before.minute && last.minute-crossing.minute<=1 ? [crossing.time+' '+name+' '+crossing.side+' 전환'] : []);
    if (!turns.length) return;
    const frame = requestAnimationFrame(()=>setNotice({scope,text:turns.join(' · ')}));
    return () => cancelAnimationFrame(frame);
  }, [last,lanes,scope,live,visible,inView]);
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(()=>setNotice(null),3600);
    return ()=>clearTimeout(timeout);
  }, [notice]);
  return <section ref={ref} className="balta-capital" data-motion-scope aria-label="투자주체별 수급 흐름">
    <header className="capital-heading"><h2>투자주체별 수급 흐름</h2>
      <p className="capital-summary">{summary}</p>
      <small>{last ? last.date+' '+last.time+' 기준 · '+(live?'장중 누적':'저장된 누적') : '수신 대기'} · {market==='combined'?'코스피 + 코스닥':marketName}</small>
      <div className="capital-notice" role="status">{visible && inView && live && notice?.scope===scope && notice.text}</div>
    </header>
    <div className="capital-visual">
      <div className="capital-buttons">{lanes.map(lane=><button type="button" key={lane.field} data-field={lane.field} data-side={lane.side}
        disabled={!last} aria-label={lane.name+' '+lane.side+' '+formatNumber(lane.value)+'억원 · 최근 5분 변화'} aria-expanded={selected===lane.field} aria-controls={detailId}
        onClick={()=>setSelected(selected===lane.field ? null : lane.field)}>
        <span><strong>{lane.name}</strong><small>{lane.side}</small></span>
        <b>{formatNumber(lane.value,0,true)}{lane.value!==null && <em>억</em>}</b><i aria-hidden="true">⌄</i>
      </button>)}</div>
      <svg viewBox="0 0 300 180" preserveAspectRatio="none" className="capital-paths" aria-hidden="true">
        {lanes.map((lane,index)=>{
          const y = 30+index*60, mid = (90+y)/2;
          const curve = 'M0 '+y+' C65 '+y+' 100 '+mid+' 150 '+mid+' S236 90 300 90';
          const count = live && active ? flowParticleCount(lane.value,level) : 0;
          const direction = lane.side==='순매수'?'in':lane.side==='순매도'?'out':'flat';
          return <g key={scope+lane.field} data-flow-direction={direction}>
            <path d={curve} className="capital-band"/><path d={curve} className="capital-trace"/>
            {direction!=='flat' && <g transform={'translate(150 '+mid+')'}><path className="capital-arrow" d="m-5 -4 8 4 -8 4"/></g>}
            {Array.from({length:count},(_,i)=><circle key={i} className="capital-particle" r={i%3===0?3:2} data-export-ignore="true">
              <animateMotion path={curve} dur="3.8s" begin={(-3.8*i/count)+'s'} repeatCount="indefinite" calcMode="linear" keyPoints={direction==='out'?'1;0':'0;1'} keyTimes="0;1"/>
            </circle>)}
          </g>;
        })}
      </svg>
      <div className="capital-hub"><b>{marketName}</b><span>{rate!=null?formatNumber(rate,2,true)+'%':market==='combined'?'코스피 + 코스닥':'누적 수급'}</span></div>
    </div>
    <div id={detailId} hidden={!selection} className="capital-inspect">
      {selection && last && <div key={scope+selection.field} className="capital-inspect-inner">
        <div><strong>{selection.name} · 최근 5분 변화</strong><b data-sign={Math.sign(selection.delta??0)}>{selection.delta===null?'비교 자료 부족':formatNumber(selection.delta,0,true)+'억원'}</b>
          <small>{minuteLabel(last.minute-5)}–{last.time} · 누적 순매수 차이</small></div>
        <FiveMinuteChart points={selection.points}/>
        <span>{selection.crossing ? '최근 전환 · '+selection.crossing.time+' '+selection.crossing.side : '이 세션에서 확인된 전환 없음'}</span>
      </div>}
    </div>
  </section>;
}
