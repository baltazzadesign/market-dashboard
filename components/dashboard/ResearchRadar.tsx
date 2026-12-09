'use client';

import { useEffect, useRef, useState } from 'react';
import type { AiResearchPayload } from '@/lib/balta-ai-dashboard';
import { researchMotionState } from '@/lib/live-interface';
import { useMarketClock, useMotion, useMotionTarget } from './LiveInterface';

export function ObservationCount({ value, scope }: { value: number | null; scope: string }) {
  const { ref, active } = useMotionTarget<HTMLSpanElement>();
  const digits = useRef<HTMLSpanElement>(null);
  const previous = useRef<{ value: number; scope: string } | null>(null);
  useEffect(() => {
    const node = digits.current;
    if (!node) return;
    node.textContent = value === null ? '—' : value.toLocaleString('ko-KR');
    if (value === null) return;
    const prior = previous.current;
    previous.current = { value, scope };
    if (!active || !prior || prior.scope !== scope || prior.value >= value) return;
    let frame = 0;
    const start = performance.now();
    node.textContent = prior.value.toLocaleString('ko-KR');
    const tick = (time: number) => {
      const t = Math.min(1, (time-start)/650);
      node.textContent = Math.round(prior.value+(value-prior.value)*(1-(1-t)**2)).toLocaleString('ko-KR');
      if (t<1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); node.textContent = value.toLocaleString('ko-KR'); };
  }, [active, value, scope]);
  const label = value === null ? '—' : value.toLocaleString('ko-KR');
  return <span ref={ref} className="research-count"><span className="research-sr">{label}</span><span aria-hidden="true" ref={digits}>{label}</span></span>;
}

const labels = { loading:'연구 기록 조회 중', scanning:'후보 탐색 중', verifying:'성과 검증 중', complete:'최근 실행 완료', partial:'일부 미완료', waiting:'실행 대기', unknown:'실행 상태 미확인' };
export default function ResearchRadar({ data, loading, error, observations, scope, onRefresh }: {
  data: AiResearchPayload | null; loading: boolean; error: boolean; observations: number; scope: string; onRefresh: () => void;
}) {
  const { now } = useMarketClock();
  const { ref, active, inView } = useMotionTarget<HTMLDivElement>();
  const { visible } = useMotion();
  const state = researchMotionState(data?.runs ?? [], now, loading && !data, error);
  const working = state === 'scanning' || state === 'verifying';
  const seen = useRef<{ day: string; keys: Set<string> } | null>(null);
  const [discovery, setDiscovery] = useState<{ keys: Set<string>; names: string[] } | null>(null);
  // Only an observed, still-current worker start warrants another lookup.
  useEffect(() => {
    if (!working || !inView || loading || !data || !visible) return;
    const timer = window.setTimeout(() => { if (!document.hidden) onRefresh(); }, 45000);
    return () => clearTimeout(timer);
  }, [working, inView, data, loading, onRefresh, visible]);
  useEffect(() => {
    if (!data) return;
    const prior = seen.current;
    const keys = prior?.day === data.asOf ? new Set(prior.keys) : new Set<string>();
    const additions = new Map<string,string>();
    const received = Date.parse(data.serverNow);
    for (const signal of data.signals) {
      if (signal.trade_date !== data.asOf) continue;
      const age = received-Date.parse(signal.generated_at);
      for (const pick of signal.picks) {
        const key = pick.code;
        if (prior?.day === data.asOf && !keys.has(key) && age >= 0 && age <= 600000) additions.set(key,pick.name);
        keys.add(key);
      }
    }
    seen.current = { day:data.asOf, keys };
    if (!active || !additions.size) return;
    const frame = requestAnimationFrame(() => setDiscovery({keys:new Set(additions.keys()),names:[...additions.values()]}));
    return () => cancelAnimationFrame(frame);
  }, [data, active]);
  useEffect(() => {
    if (!discovery) return;
    const timer = setTimeout(() => setDiscovery(null),2200);
    return () => clearTimeout(timer);
  }, [discovery]);

  const picks = new Map<string,string>();
  for (const signal of data?.signals ?? []) if (signal.trade_date === data?.asOf) for (const pick of signal.picks) picks.set(pick.code,pick.name);
  const targets = [...picks].sort(([a],[b])=>Number(discovery?.keys.has(b)??false)-Number(discovery?.keys.has(a)??false)).slice(0,10);
  return <div ref={ref} className="balta-research-status research-engine" data-motion-scope data-state={state} data-running={active && working}>
    <div className="engine-copy"><small>RESEARCH ENGINE</small><h2>BALTA AI 레이더</h2><strong>{labels[state]}</strong>
      <p>{discovery && active ? '새 후보 · '+discovery.names.slice(0,3).join(', ') : '최근 조회한 연구 실행 기록 기준'}</p>
    </div>
    <svg viewBox="0 0 220 220" className="engine-scope" aria-label={'연구 레이더 · '+labels[state]} role="img">
      <circle cx="110" cy="110" r="105" className="engine-outer"/><circle cx="110" cy="110" r="83" className="engine-orbit"/><circle cx="110" cy="110" r="58" className="engine-orbit"/>
      {working && <g className="engine-sweep"><path d="M110 110 L110 6 A104 104 0 0 1 210.5 83 Z"/><path d="M110 110 L210.5 83" className="engine-ray"/></g>}
      {targets.map(([code,name],i)=>{
        const angle=(i*137.5-54)*Math.PI/180, radius=69+(i%3)*10;
        return <g key={code} data-candidate={code} className={active && discovery?.keys.has(code)?'engine-target discovered':'engine-target'} transform={'translate('+(110+Math.cos(angle)*radius)+' '+(110+Math.sin(angle)*radius)+')'}><title>{name}</title><circle r="7" className="target-glow"/><circle r="2.8"/></g>;
      })}
      <circle cx="110" cy="110" r="37" className="engine-center"/>
      <text x="110" y="108" className="engine-brand">BALTA</text><text x="110" y="128" className="engine-ai">AI</text>
      {state==='complete' && <g className="engine-check"><circle cx="141" cy="135" r="11"/><path d="m136 135 3 3 6-7"/></g>}
    </svg>
    <div className="engine-validation"><small>VALIDATION</small><p>검증 표본</p><strong><ObservationCount value={error||!data?null:observations} scope={scope}/>건</strong>
      {state==='verifying' && <div className="engine-transfer" aria-label="검증 데이터 전송"><i/><i/><i/></div>}
    </div>
  </div>;
}
