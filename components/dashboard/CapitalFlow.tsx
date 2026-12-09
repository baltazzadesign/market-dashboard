'use client';

import { formatNumber, type MarketRow } from '@/lib/balta-model';
import type { InvestorMarket } from '@/lib/investor-flow';
import { flowParticleCount, freshMarketRecord } from '@/lib/live-interface';
import { useMarketClock, useMotion, useMotionTarget } from './LiveInterface';

const lanes = [
  { field: 'foreignFlow', name: '외국인', y: 31 },
  { field: 'instFlow', name: '기관', y: 85 },
  { field: 'indivFlow', name: '개인', y: 139 },
] as const;

export default function CapitalFlow({ row, market = 'combined', rate }: { row?: MarketRow; market?: InvestorMarket; rate?: number | null }) {
  const { level } = useMotion();
  const { now, holidays } = useMarketClock();
  const { ref, active } = useMotionTarget<HTMLElement>();
  const live = !!row && row.session === 'REGULAR' && row.flowSource === 'LIVE' && freshMarketRecord(row.date, row.time, now, holidays);
  const marketName = market === 'combined' ? 'KRX 합산' : market.toUpperCase();
  return <section ref={ref} className="balta-capital" data-motion-scope aria-label="투자주체별 수급 흐름">
    <header><h2>투자주체별 수급 흐름</h2><span>{row ? row.time + (live ? ' · 실시간' : ' · 저장 기록') : '수신 대기'}</span></header>
    <svg viewBox="0 0 450 170" role="img" aria-label={marketName+' 누적 순매수, 억원. '+lanes.map(lane=>lane.name+' '+formatNumber(row?.[lane.field],0,true)).join(', ')}>
      {lanes.map(({ field, name, y }) => {
        const value = row?.[field];
        const direction = value == null || value === 0 ? 'flat' : value > 0 ? 'in' : 'out';
        const curve = 'M114 '+y+' C210 '+y+' 230 85 322 85';
        const count = live && active ? flowParticleCount(value, level) : 0;
        return <g key={field} data-flow-direction={direction}>
          <path d={curve} className="capital-band"/><path d={curve} className="capital-trace"/>
          {Array.from({length:count},(_,i)=><circle key={i} className="capital-particle" r={i%3===0?3:2} data-export-ignore="true">
            <animateMotion path={curve} dur="3.8s" begin={(-3.8*i/count)+'s'} repeatCount="indefinite" calcMode="linear" keyPoints={direction==='out'?'1;0':'0;1'} keyTimes="0;1"/>
          </circle>)}
          <rect x="3" y={y-21} width="111" height="42" rx="6" className="capital-label"/>
          <text x="15" y={y-4} className="capital-name">{name}</text>
          <text x="15" y={y+13} className="capital-amount">{formatNumber(value,0,true)}{value!=null && '억'}</text>
        </g>;
      })}
      <circle cx="371" cy="85" r="51" className="capital-halo"/><circle cx="371" cy="85" r="46" className="capital-hub"/>
      <text x="371" y="81" textAnchor="middle" className="capital-market">{marketName}</text>
      <text x="371" y="103" textAnchor="middle" className="capital-detail" data-flow-direction={rate==null||rate===0?'flat':rate>0?'in':'out'}>{rate!=null ? formatNumber(rate,2,true)+'%' : market==='combined'?'코스피 + 코스닥':'누적 수급'}</text>
    </svg>
  </section>;
}
