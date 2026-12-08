'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { MarketPulse } from '@/lib/market-pulse';
import type { MarketRow, MarketEvent } from '@/lib/balta-model';
import type { Quote } from '@/lib/terminal-model';
import type { AiRun } from '@/lib/balta-ai-dashboard';
import { RANKS, membershipRank, type Member } from '@/lib/member-ranks';
import { flowParticleCount, freshMarketRecord, liveSession, nextMarketOpen, researchMotionState } from '@/lib/live-interface';
import { useMarketClock, useMotion, useMotionTarget } from './LiveInterface';
import { RankIcon } from './RankBadge';
import { Brand } from './Icon';

export function MotionValue({ value, scope = '' }: { value: string; scope?: string }) {
  const { ref, active } = useMotionTarget<HTMLSpanElement>();
  const current = useRef<HTMLSpanElement>(null);
  const outgoing = useRef<HTMLSpanElement>(null);
  const previous = useRef({ value, scope });
  const { level } = useMotion();
  useEffect(() => {
    const before = previous.current; previous.current = { value, scope };
    if (!active || before.scope !== scope || before.value === value || before.value === '—' || value === '—') return;
    const high = level === 'HIGH';
    const options = { duration: high ? 360 : 180, easing: 'ease-out' };
    const old = outgoing.current;
    const enter = current.current?.animate([{ opacity: .45, transform: high ? 'translateY(90%)' : 'none', color: '#e9cc85' }, { opacity: 1, transform: 'none' }], options);
    const leave = high && old ? old.animate([{ transform: 'none', opacity: .7 }, { transform: 'translateY(-100%)', opacity: 0 }], options) : null;
    if (leave && old) {
      old.textContent = before.value;
      leave.onfinish = () => { old.textContent = ''; };
    }
    return () => { enter?.cancel(); leave?.cancel(); if (old) old.textContent = ''; };
  }, [value, scope, active, level]);
  return <span ref={ref} className="balta-roll"><span className="balta-value" ref={current}>{value}</span><span className="balta-roll-old" ref={outgoing} aria-hidden="true" data-export-ignore="true"/></span>;
}

export function PulseHeartbeat({ pulse }: { pulse: MarketPulse }) {
  const { now, holidays } = useMarketClock();
  const { ref, active } = useMotionTarget<HTMLDivElement>();
  const fresh = freshMarketRecord(pulse.date, pulse.time, now, holidays) && pulse.score !== null && pulse.regime !== '판정 대기';
  const weak = (pulse.score ?? 50) < 40;
  return <div ref={ref} className="balta-heartbeat" data-motion-scope data-running={active && fresh} data-tone={weak ? 'weak' : 'gold'} style={{ '--beat-duration': `${weak ? 3.4 : (pulse.score ?? 50) >= 65 ? 1.8 : 2.6}s` } as CSSProperties} aria-label={fresh ? '현재 시장 강도' : '정규장 기록 · 파동 대기'}><svg viewBox="0 0 240 20" aria-hidden="true"><path d="M0 11H62L70 8L77 13L84 2L92 18L99 7L106 11H240"/></svg><span>{fresh ? 'MARKET PULSE' : 'SAVED PULSE'}</span></div>;
}

export function FlowParticles({ value, row, label }: { value: number | null | undefined; row?: MarketRow; label: string }) {
  const { level } = useMotion(), { now, holidays } = useMarketClock();
  const { ref, active } = useMotionTarget<HTMLSpanElement>();
  const running = active && !!row && row.flowSource === 'LIVE' && row.session === 'REGULAR' && freshMarketRecord(row.date, row.time, now, holidays);
  const count = running ? flowParticleCount(value, level) : 0;
  return <span ref={ref} className="balta-flow-track" data-motion-scope data-flow-direction={value == null || value === 0 ? 'none' : value > 0 ? 'in' : 'out'} aria-label={`${label} ${value == null ? '미수신' : value === 0 ? '중립' : value > 0 ? '순매수' : '순매도'}`}><span className="balta-flow-line"/>{Array.from({ length: count }, (_, i) => <i key={i} style={{ animationDelay: `${-i * .47}s` }}/>)}</span>;
}

export function MarketSessionStrip() {
  const { now, holidays } = useMarketClock(), { visible } = useMotion();
  const { ref, inView } = useMotionTarget<HTMLDivElement>();
  const [tick, setTick] = useState(0);
  const currentTime = Math.max(now, tick);
  const status = now ? liveSession(currentTime, holidays) : null;
  const opening = now ? nextMarketOpen(currentTime, holidays) : null;
  const nearOpen = !!opening && opening - now <= 60 * 60_000;
  useEffect(() => {
    if (!visible || !inView || !nearOpen) return;
    const timer = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [visible, inView, nearOpen]);
  const remaining = opening ? Math.max(0, Math.ceil((opening - Math.max(now, tick)) / 1000)) : 0;
  const countdown = `${String(Math.floor(remaining / 3600)).padStart(2, '0')}:${String(Math.floor(remaining / 60) % 60).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
  return <div className="balta-session-strip" ref={ref} data-motion-scope><span><i/>{status ? status.closedReason || (status.theme === 'preopen' ? '개장 준비' : status.label) : '시장 세션 확인 중'}</span><span>{status?.theme === 'preopen' && opening ? `정규장 개장까지 ${countdown}` : status?.session === 'REGULAR' ? 'KRX 정규장 · 09:00–15:30' : opening ? `다음 정규장 ${new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' }).format(opening)} 09:00` : '거래일 일정 확인 필요'} · KST</span></div>;
}

export function QuoteTicker({ quotes }: { quotes: Quote[] }) {
  const { ref, active } = useMotionTarget<HTMLDivElement>(), { level } = useMotion();
  const usable = quotes.filter(q => q.price !== null && Number.isFinite(q.price));
  if (!usable.length) return <div ref={ref} className="balta-ticker-empty">시세 전광판 · 수신 대기</div>;
  const items = usable.map(q => <span className="balta-ticker-quote" key={q.code}><b>{q.name}</b><MotionValue scope={q.code} value={q.price!.toLocaleString('ko-KR', { maximumFractionDigits: 2 })}/><em className={(q.rate ?? 0) < 0 ? 'negative' : 'positive'}>{q.rate == null ? '—' : `${q.rate > 0 ? '+' : ''}${q.rate.toFixed(2)}%`}</em><small>{q.asOf ? q.asOf.replace('T', ' ').slice(0, 16) : '기준시각 미수신'}</small></span>);
  return <div ref={ref} className="balta-ticker" tabIndex={0} role="region" aria-label="수신 시세 전광판. 마우스를 올리거나 포커스하면 정지합니다." data-motion-scope data-running={active && level === 'HIGH'}><div className="balta-ticker-track"><div>{items}</div><div aria-hidden="true" className="balta-ticker-copy">{items}</div></div></div>;
}

export function ResearchRadar({ runs, loading, error, observations }: { runs: AiRun[]; loading: boolean; error: boolean; observations: number }) {
  const { now } = useMarketClock();
  const { ref, active } = useMotionTarget<HTMLDivElement>();
  const state = researchMotionState(runs, now, loading, error);
  const labels = { loading: '연구 기록 조회 중', scanning: '후보 탐색 시작 기록 확인', verifying: '성과 검증 시작 기록 확인', complete: '최근 실행 완료', partial: '일부 미완료 · 기록 확인 필요', waiting: '실행 대기', unknown: '현재 실행 상태 미확인' };
  return <div ref={ref} className="balta-research-status" data-motion-scope data-state={state} data-running={active && ['scanning', 'verifying'].includes(state)}><span className="balta-radar" aria-hidden="true"><i/>{state === 'complete' && <b>✓</b>}</span><div><strong>{labels[state]}</strong><p>{state === 'loading' ? '저장된 결과를 불러오고 있습니다.' : `검증 표본 ${observations.toLocaleString()}건 · 마지막 조회 기록 기준`}</p></div>{state === 'verifying' && <span className="balta-verification-flow" aria-hidden="true">··· › ··· ›</span>}</div>;
}

export function MemberCelebration({ member }: { member: Member }) {
  const { now } = useMarketClock(), { level, visible } = useMotion();
  const [promotion, setPromotion] = useState<number | null>(null), [welcome, setWelcome] = useState(false);
  const rank = membershipRank(member, now);
  useEffect(() => {
    if (!visible || !now) return;
    const frame = requestAnimationFrame(() => {
      try {
        const key = `balta.rank.v1.${member.id}`, raw = localStorage.getItem(key), previous = raw === null ? null : Number(raw);
        if (previous !== null && Number.isFinite(previous) && rank > previous) setPromotion(rank);
        localStorage.setItem(key, String(rank));
        if (sessionStorage.getItem('balta.login-ready') === '1') { sessionStorage.removeItem('balta.login-ready'); setWelcome(true); }
      } catch {}
    });
    const timeout = setTimeout(() => { setPromotion(null); setWelcome(false); }, 4000);
    return () => { cancelAnimationFrame(frame); clearTimeout(timeout); };
  }, [member.id, rank, visible, now]);
  if (!visible || (promotion === null && !welcome)) return null;
  return <div className="balta-celebration" role="status" data-motion-scope data-running={level !== 'OFF'} data-export-ignore="true"><span aria-hidden="true">{promotion !== null ? <RankIcon rank={promotion}/> : <Brand/>}</span><div><strong>{promotion !== null ? `${RANKS[promotion]} 진급` : 'BALTA TOOL · 시스템 준비 완료'}</strong><p>{promotion !== null ? '새로운 계급을 달성했습니다.' : `${member.nickname}님, 대시보드를 열었습니다.`}</p></div>{level === 'HIGH' && Array.from({ length: 8 }, (_, i) => <i aria-hidden="true" key={i} style={{ '--ray': `${i * 45}deg` } as CSSProperties}/>)}</div>;
}

export function ImportantSignal({ events }: { events: MarketEvent[] }) {
  const { now, holidays } = useMarketClock();
  const { ref, active } = useMotionTarget<HTMLDivElement>();
  const event = events.find(e => e.level === '강');
  const fresh = !!event && freshMarketRecord(event.date, event.time, now, holidays);
  return <div ref={ref} hidden={!event} className="balta-important-signal" data-motion-scope data-running={active && fresh}><span aria-hidden="true">◇</span><strong>{event?.label}</strong><span>{event?.time} · {fresh ? '중요 신호' : '저장된 신호'}</span></div>;
}

export function ChartLatestPoint({ cx, cy, color, date, time, enabled = true }: { cx?: number; cy?: number; color: string; date: string; time: string; enabled?: boolean }) {
  const { now, holidays } = useMarketClock();
  const { ref, active } = useMotionTarget<SVGGElement>();
  const running = enabled && active && freshMarketRecord(date, time, now, holidays);
  return <g ref={ref} data-motion-scope><circle cx={cx} cy={cy} r={3} fill={color}/>{running && <circle cx={cx} cy={cy} r={4} fill="none" stroke={color} className="balta-chart-wave" data-image-exclude="true" data-export-ignore="true"/>}</g>;
}
