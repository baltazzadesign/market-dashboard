'use client';
import {trackApi} from '@/lib/usage';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {Recent} from './WorkTools'
import { usePathname } from 'next/navigation';
import { useDesk, useWatch } from './Personal';
import { Modal } from '../dashboard/Modal';
import { useTerminalData } from '../dashboard/useTerminalData';
import { kstParts } from '@/lib/balta-model';

const initial = { density: '표준', size:'표준', pen:'표준', privacy: false, ticker: true, sync: true };
function useDisplay() {
  const [prefs, set] = useState(initial);
  useEffect(() => {
    function read() {
      try {
        set({ ...initial, ...JSON.parse(localStorage.getItem('balta.display') || '{}') });
      } catch {}
    }
    const apply = (e: Event) => set((e as CustomEvent).detail);
    read();
    window.addEventListener('balta-display', apply);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener('balta-display', apply);
      window.removeEventListener('storage', read);
    };
  }, []);
  return {
    prefs,
    update: (patch: Partial<typeof initial>) => {
      const value = { ...prefs, ...patch };
      try {
        localStorage.setItem('balta.display', JSON.stringify(value));
      } catch {}
      window.dispatchEvent(new CustomEvent('balta-display', { detail: value }));
    },
  };
}
export function DisplayTools({ close }: { close: () => void }) {
  const { prefs, update } = useDisplay();
  return (
    <div className="ds ds-stack ax-options">
      <h3>이 기기의 화면 설정</h3>
      <div className="ds-options">
        {['여유롭게', '표준', '고밀도'].map((d) => (
          <button key={d} aria-pressed={prefs.density === d} onClick={() => update({ density: d })}>
            {d==='고밀도'?'컴팩트':d}
          </button>
        ))}
      </div>
      {(['size','pen'] as const).map(k=><div key={k} className="ds-row"><span>{k==='size'?'글자 크기':'차트 선'}</span><div className="ds-options">
        {(k==='size'?['작게','표준','크게']:['얇게','표준','굵게']).map(v=><button key={v} aria-pressed={prefs[k]===v} onClick={()=>update({[k]:v})}>{v}</button>)}
      </div></div>)}
      {(['privacy', 'ticker', 'sync'] as const).map((k, i) => (
        <label key={k} className="ds-row">
          {['매매일지·모의 계좌 숨기기', 'BALTA LIVE 표시', '분봉 차트 시점 연결'][i]}
          <input type="checkbox" checked={prefs[k]} onChange={() => update({ [k]: !prefs[k] })} />
        </label>
      ))}
      <button
        onClick={() => {
          close();
          window.dispatchEvent(new Event('balta-focus'));
        }}
      >
        집중 모드 열기
      </button>
    </div>
  );
}
type Wire = {
  date: string;
  phase: string;
  time?: string;
  minute?: number;
  radar?: number;
  items: { minute: number; time: string; message: string }[];
};
function Strip({ open }: { open: () => void }) {
  const [folded,fold]=useState(false);
  const [reveal,display]=useState(false);
  useEffect(()=>{
    const toggle=()=>{display(v=>!v);fold(false)};
    window.addEventListener('bt-tape',toggle);
    return ()=>window.removeEventListener('bt-tape',toggle);
  },[]);
  const route=usePathname();
  useEffect(()=>{
    fold(false);display(false);
    let anchor=window.scrollY;
    const scroll=()=>{
      const y=Math.max(0,window.scrollY);
      if(y<70||y<anchor-12){fold(false);anchor=y}
      else if(y>anchor+24){fold(true);display(false);anchor=y}
    };
    window.addEventListener('scroll',scroll,{passive:true});
    return ()=>window.removeEventListener('scroll',scroll);
  },[route]);
  const [delay, setDelay] = useState(60000);
  const { data, error, refresh } = useTerminalData<Wire>('/api/desk/atlas?view=wire', delay);
  const [page, go] = useState(0),
    [paused, pause] = useState(false),
    [hover, over] = useState(false);
  const { rows: watched } = useWatch();
  const items = data?.items || [],
    size = items.length;
  useEffect(() => {
    const now = kstParts();
    setDelay(error || data?.phase === '장중' || (now.minute > 530 && now.minute < 935) ? 60000 : 300000);
  }, [data, error]);
  useEffect(() => {
    if (
      paused ||
      hover ||
      size < 2 ||
      document.documentElement.dataset.motion === 'OFF' ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const id = setInterval(() => {
      if (!document.hidden) go((v) => v + 1);
    }, 6500);
    return () => clearInterval(id);
  }, [size, paused, hover]);
  const event = items[page % size],
    age = data?.minute ? kstParts().minute - data.minute : null;
  const live = data?.phase === '장중',
    state = error
      ? '연결 실패'
      : !data
        ? '연결 중'
        : live
          ? age == null
            ? '수신 대기'
            : age > 3
              ? age + '분 지연'
              : '장중'
          : (String(data.phase)==='장마감'?'정규장 마감':data.phase) + ' · ' + data.date.slice(5);
  return (
    <div
      className="ax-tape" data-open={reveal} data-folded={folded}
      onMouseEnter={() => over(true)}
      onMouseLeave={() => over(false)}
      onFocus={() => over(true)}
      onBlur={() => over(false)}
    >
      <button className="bt-tape-close" aria-label="시장 소식 접기" onClick={()=>display(false)}>×</button>
      <Link href="/atlas" className="ax-brand">
        {live?"BALTA LIVE":"BALTA 기록"}<small>{state}</small>
      </Link>
      {event ? (
        <Link
          key={event.time + event.message}
          className="ax-message"
          href={'/replay?date=' + data?.date + '&minute=' + event.minute}
          title={event.message}
        >
          {event.time}　{watched.some((w) => event.message.startsWith(w.name + ' ')) ? '★ 관심　' : ''}
          {event.message}
        </Link>
      ) : (
        <button className="ax-message" onClick={refresh}>
          {error ? '다시 연결' : '시장 기록 대기'}
        </button>
      )}
      <button aria-label={paused ? '자동 전환 시작' : '자동 전환 중지'} onClick={() => pause(!paused)}>
        {paused ? '▶' : 'Ⅱ'}
      </button>
      <button aria-label="다음 시장 소식" onClick={() => go((i) => i + 1)}>
        ›
      </button>
      <button className="ax-star" aria-label="관심종목 빠른 이동" onClick={open}>
        ☆
      </button>
    </div>
  );
}

function Mini({ open, close }: { open: boolean; close: () => void }) {
  const { rows, error } = useWatch(open);
  const { options } = useDesk();
  const [group, select] = useState('');
  const codes = options.groups.find((g) => g.name === group)?.codes;
  return (
    <Modal title="빠른 이동 · 관심종목" open={open} onClose={close} className="ds-sheet">
      <div className="ds ds-stack ax-mini">
        <div className="ds-options">
          {[
            ['/atlas', '시장 지도'],
            ['/practice', '모의매매'],
            ['/close', '결산'],
            ['/monitor', '시장 이벤트'],
            ['/compare', '비교'],
          ].map(([url, t]) => (
            <Link key={url} href={url} onClick={close}>
              {t}
            </Link>
          ))}
        </div>
        {open&&<Recent close={close}/>}
        {options.groups.length > 0 && (
          <select value={group} onChange={(e) => select(e.target.value)} aria-label="관심 폴더">
            <option value="">전체 관심종목</option>
            {options.groups.map((g) => (
              <option key={g.name}>{g.name}</option>
            ))}
          </select>
        )}
        {!rows.length && <p>{error || '관심종목을 등록하면 여기에서 바로 볼 수 있습니다.'}</p>}
        {rows
          .filter((r) => !codes || codes.includes(r.code))
          .map((r) => (
            <button
              className="ds-row"
              key={r.code}
              onClick={() => {
                close();
                window.dispatchEvent(new CustomEvent('balta-stock', { detail: r.code }));
              }}
            >
              <b>{r.name}</b>
              {r.code} ↗
            </button>
          ))}
      </div>
    </Modal>
  );
}
function useMetrics(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    let request = 0,
      http = 0,
      browser = 0;
    const count = () => {
      browser++;
    };
    const observer =
      typeof PerformanceObserver === 'undefined'
        ? null
        : new PerformanceObserver((list) => {
            for (const item of list.getEntries()) {
              const u = new URL(item.name);
              if (
                u.origin !== location.origin ||
                !u.pathname.startsWith('/api/') ||
                u.pathname === '/api/desk/health'
              )
                continue;
              request++;
              trackApi(u.pathname,item.duration,(item as PerformanceResourceTiming).responseStatus);
              if ((item as PerformanceResourceTiming).responseStatus >= 500) http++;
            }
          });
    try {
      observer?.observe({ type: 'resource' });
    } catch {}
    function flush() {
      if (!(request + http + browser)) return;
      const body = JSON.stringify({
        request: Math.min(request, 5000),
        http: Math.min(http, 5000),
        browser: Math.min(browser, 5000),
      });
      request = http = browser = 0;
      fetch('/api/desk/health', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {});
    }
    const id = setInterval(flush, 180000);
    window.addEventListener('pagehide', flush);
    window.addEventListener('error', count);
    window.addEventListener('unhandledrejection', count);
    window.addEventListener('balta-ui-error', count);
    return () => {
      observer?.disconnect();
      clearInterval(id);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('error', count);
      window.removeEventListener('unhandledrejection', count);
      window.removeEventListener('balta-ui-error', count);
    };
  }, [ready]);
}
export function Studio() {
  const path = usePathname(),
    { ready } = useDesk();
  const { prefs, update } = useDisplay();
  const [focus, set] = useState(false),
    [mini, show] = useState(false);
  useMetrics(ready);
  useEffect(() => {
    const r = document.documentElement;
    r.dataset.density = prefs.density;
    r.dataset.fontSize=prefs.size;
    r.dataset.pen=prefs.pen;
    r.dataset.private = String(prefs.privacy);
    r.dataset.sync = String(prefs.sync);
    r.dataset.focus = String(focus);
    return () => {
      delete r.dataset.focus;
      delete r.dataset.private;
      delete r.dataset.density;delete r.dataset.fontSize;delete r.dataset.pen;
      delete r.dataset.sync;
    };
  }, [prefs, focus]);
  useEffect(() => {
    set(false);
    show(false);
  }, [path]);
  useEffect(() => {
    const open = () => set(true);
    const exit = () => set(false);
    window.addEventListener('balta-unfocus',exit);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) set(false);
    };
    let timer: number | undefined,
      x = 0,
      y = 0,
      block = 0;
    const cancel = () => clearTimeout(timer);
    function hold(e: PointerEvent) {
      cancel();
      if (!(e.target instanceof Element) || !e.target.closest('[aria-label="모바일 바로가기"] a')) return;
      x = e.clientX;
      y = e.clientY;
      timer = window.setTimeout(() => {
        block = Date.now() + 800;
        show(true);
      }, 490);
    }
    function move(e: PointerEvent) {
      if (Math.hypot(e.clientX - x, e.clientY - y) > 10) cancel();
    }
    function prevent(e: MouseEvent) {
      if (
        Date.now() < block &&
        e.target instanceof Element &&
        e.target.closest('[aria-label="모바일 바로가기"]')
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    window.addEventListener('balta-focus', open);
    window.addEventListener('keydown', key);
    document.addEventListener('pointerdown', hold);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', cancel);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('click', prevent, true);
    return () => {
      cancel();
      window.removeEventListener('balta-focus', open);
      window.removeEventListener('balta-unfocus',exit);
      window.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', hold);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', cancel);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('click', prevent, true);
    };
  }, []);
  return (
    <>
      {!focus && path!=='/replay' && prefs.ticker && ready && <Strip open={() => show(true)} />}
      <div className="ax-float ds">
        {focus ? (
          <button onClick={() => set(false)}>집중 종료</button>
        ) : (
          <>
            {prefs.privacy && <button onClick={() => update({ privacy: false })}>가림 해제</button>}
            {(!prefs.ticker || !ready) && (
              <button aria-label="관심종목 빠른 이동" onClick={() => show(true)}>
                ☆
              </button>
            )}
          </>
        )}
      </div>
      <Mini open={mini} close={() => show(false)} />
    </>
  );
}
