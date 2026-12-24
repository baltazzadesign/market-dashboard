'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { liveSession, motionLevel, MOTION_KEY, type MotionLevel } from '@/lib/live-interface';

type MotionContext = { preference: MotionLevel | null; level: MotionLevel; reduced: boolean; visible: boolean; setPreference: (value: MotionLevel) => void };
const Motion = createContext<MotionContext>({ preference: null, level: 'OFF', reduced: false, visible: false, setPreference: () => {} });
const Holidays = createContext<readonly string[]>([]);
export const useHolidays = () => useContext(Holidays);
const Clock = createContext<{ now: number; holidays: string[] }>({ now: 0, holidays: [] });
export const useMotion = () => useContext(Motion);
export const useMarketClock = () => useContext(Clock);

// One observer is shared by the small, explicitly marked animation surfaces.
let observer: IntersectionObserver | undefined;
const listeners = new Map<Element, (visible: boolean) => void>();
export function useMotionTarget<T extends Element>() {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  const { level, visible } = useMotion();
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    observer ??= new IntersectionObserver(entries => entries.forEach(entry => listeners.get(entry.target)?.(entry.isIntersecting)), { threshold: 0 });
    listeners.set(node, setInView); observer.observe(node);
    return () => { observer?.unobserve(node); listeners.delete(node); if (!listeners.size) { observer?.disconnect(); observer = undefined; } };
  }, []);
  return { ref, active: inView && visible && level !== 'OFF', inView };
}

export default function LiveInterface({ children, holidays }: { children: ReactNode; holidays: string[] }) {
  const path = usePathname();
  const [preference, setPreference] = useState<MotionLevel | null>(null);
  const [reduced, setReduced] = useState(false), [mobile, setMobile] = useState(true), [visible, setVisible] = useState(false);
  const [now, setNow] = useState(0);
  const level = motionLevel(preference, reduced, mobile);
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)'), narrow = matchMedia('(max-width: 767px), (pointer: coarse)');
    const media = () => { setReduced(motion.matches); setMobile(narrow.matches); };
    const read = () => { try { const value = localStorage.getItem(MOTION_KEY); setPreference(value === 'OFF' || value === 'LOW' || value === 'HIGH' ? value : null); } catch {} };
    let timer: ReturnType<typeof setInterval> | undefined;
    const visibility = () => {
      setVisible(!document.hidden); if (timer) clearInterval(timer);
      if (!document.hidden) { setNow(Date.now()); timer = setInterval(() => setNow(Date.now()), 30_000); }
    };
    read(); media(); visibility();
    window.addEventListener('storage', read); document.addEventListener('visibilitychange', visibility);
    motion.addEventListener('change', media); narrow.addEventListener('change', media);
    return () => { if (timer) clearInterval(timer); window.removeEventListener('storage', read); document.removeEventListener('visibilitychange', visibility); motion.removeEventListener('change', media); narrow.removeEventListener('change', media); };
  }, []);
  useEffect(() => { document.documentElement.dataset.motion = level; document.documentElement.dataset.motionPaused = String(!visible); }, [level, visible]);
  useEffect(() => {
    if (!now) return;
    const session = liveSession(now, holidays);
    document.documentElement.dataset.marketSession = session.theme;
    document.documentElement.dataset.daylight = session.lighting;
    const hour=Number(session.time.slice(0,2)),minute=hour*60+Number(session.time.slice(3,5));
    document.documentElement.dataset.landscape=session.closedReason?'mist':minute<330||minute>=1140?'night':minute<540?'dawn':minute<930?'day':'bronze';
  }, [now, holidays]);
  useEffect(() => {
    // Keep existing page markup and component identity: navigation never remounts data hooks.
    if (level === 'OFF' || !visible) return;
    const main = document.querySelector('main');
    const animation = main?.animate([{ opacity: .45, transform: level==='HIGH'?'translateY(9px)':'none' }, { opacity: 1, transform: 'none' }], { duration: level === 'HIGH' ? 240 : 120, easing: 'ease-out' });
    if (animation) animation.id = 'balta-route-enter';
    return () => animation?.cancel();
  }, [path, level, visible]);
  useEffect(() => {
    const selector = '.terminal-panel, .panel, .ds-card, .brand, [data-motion-scope], .breadth-bar';
    const tracked = new Set<Element>();
    const visibility = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => target.setAttribute('data-motion-in-view', String(isIntersecting))));
    const add = (root: Element) => { for (const node of [root, ...root.querySelectorAll(selector)]) if (node.matches(selector) && !tracked.has(node)) { tracked.add(node); node.setAttribute('data-motion-in-view', 'false'); visibility.observe(node); } };
    const mutations = new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) if (node instanceof Element) add(node);
      for (const node of tracked) if (!node.isConnected) { visibility.unobserve(node); tracked.delete(node); }
    });
    // Let streamed React boundaries hydrate before adding DOM-only motion attributes.
    const start=window.setTimeout(()=>{
      add(document.body);
      mutations.observe(document.body, { childList: true, subtree: true });
    },900);
    return () => { window.clearTimeout(start); mutations.disconnect(); visibility.disconnect(); tracked.clear(); };
  }, []);
  useEffect(() => {
    if (level !== 'HIGH' || !visible) return;
    let frame = 0, current: HTMLElement | null = null;
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>('.terminal-panel, .panel, .ds-card') : null;
      if (current !== target) { current?.style.removeProperty('--balta-hover'); current = target; }
      cancelAnimationFrame(frame);
      if (target) frame = requestAnimationFrame(() => { const box = target.getBoundingClientRect(); target.style.setProperty('--balta-hover', `radial-gradient(240px circle at ${event.clientX - box.left}px ${event.clientY - box.top}px, color-mix(in srgb, var(--accent) 8%, transparent), transparent 75%)`); });
    };
    const leave = () => { cancelAnimationFrame(frame); current?.style.removeProperty('--balta-hover'); current = null; };
    document.addEventListener('pointermove', move, { passive: true }); document.addEventListener('pointerleave', leave);
    return () => { leave(); document.removeEventListener('pointermove', move); document.removeEventListener('pointerleave', leave); };
  }, [level, visible]);
  const context = useMemo(() => ({ preference, level, reduced, visible, setPreference: (value: MotionLevel) => { setPreference(value); try { localStorage.setItem(MOTION_KEY, value); } catch {} } }), [preference, level, reduced, visible]);
  const clock = useMemo(() => ({ now, holidays }), [now, holidays]);
  return <Motion.Provider value={context}><Clock.Provider value={clock}><Holidays.Provider value={holidays}>{children}</Holidays.Provider>{path !== '/setup' && <Ambient/>}</Clock.Provider></Motion.Provider>;
}

function Ambient() {
  const { level, visible } = useMotion();
  if (level !== 'HIGH' || !visible) return null;
  return <div className="balta-ambient" aria-hidden="true" data-export-ignore="true" data-html2canvas-ignore="true"><div className="balta-sunlight"/>{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ left: `${(i * 43 + 7) % 100}%`, top: `${(i * 31 + 13) % 100}%`, animationDelay: `${-i * 1.7}s`, animationDuration: `${13 + i % 7}s` }}/>)}</div>;
}

export function MotionSettings() {
  const { preference, level, reduced, setPreference } = useMotion();
  return <fieldset className="balta-motion-settings"><legend>애니메이션</legend><div role="group" aria-label="애니메이션 강도">{(['OFF', 'LOW', 'HIGH'] as const).map(value => <button type="button" key={value} aria-pressed={(preference ?? level) === value} onClick={() => setPreference(value)}>{value}</button>)}</div><p>{reduced ? '기기의 동작 줄이기 설정에 따라 OFF로 표시합니다.' : `현재 ${level} · 모바일에서는 LOW 이하로 표시합니다.`} 설정은 이 브라우저에 저장됩니다.</p></fieldset>;
}
