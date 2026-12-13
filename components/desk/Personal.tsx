'use client';
import { createContext, useEffect, useState, useContext, useRef, useCallback, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { defaults, seasonOn, validOptions, type Options } from '@/lib/desk-options';
import { useMarketClock } from '../dashboard/LiveInterface';
import { singleFlight } from '@/lib/terminal-cache';
import { kstParts } from '@/lib/balta-model';
import { layoutOf, type Layout } from '@/lib/desk';

export async function request<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const r = await fetch(path, {
    cache: 'no-store',
    signal,
    ...(body
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      : {}),
  });
  const j = await r.json();
  if (!r.ok) throw Error(j.error || '연결을 확인하세요.');
  return j;
}
export const store = (kind: string, value: unknown, remove = false) =>
  request('/api/desk', { kind, value, remove });
const Personal = createContext({
  options: defaults,
  update: async (patch: Partial<Options>) => {
    void patch;
  },
  layout: layoutOf(),
  owner: '',
  save: async (x: Layout) => {
    void x;
  },
  ready: false,
  error: '',
});
export const useDesk = () => useContext(Personal);
export default function PersonalProvider({ children }: { children: ReactNode }) {
  const path = usePathname(),
    enabled = !['/login', '/setup'].includes(path);
  const [layout, setLayout] = useState(layoutOf()),
    [owner, setOwner] = useState(''),
    [error, fail] = useState(''),
    [ready, set] = useState(false);
  const [options, change] = useState(defaults),
    current = useRef(defaults);
  const pending = useRef(Promise.resolve());
  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/balta-sw.js').catch(() => {});
    if (!enabled) {
      setOwner('');
      current.current = defaults;
      change(defaults);
      setLayout(layoutOf());
      set(false);
      return;
    }
    const ctrl = new AbortController();
    request<{ layout: Layout; owner: string; options: Options }>('/api/desk', undefined, ctrl.signal)
      .then((j) => {
        if (!ctrl.signal.aborted) {
          setLayout(layoutOf(j.layout));
          setOwner(j.owner);
          current.current = validOptions(j.options) ? j.options : defaults;
          change(current.current);
          fail('');
          set(true);
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail('개인 설정에 연결할 수 없습니다.');
      });
    return () => ctrl.abort();
  }, [enabled]);
  const save = useCallback(
    async (x: Layout) => {
      if (!ready) throw Error('개인 설정을 불러오는 중입니다.');
      const next = layoutOf(x);
      const saving = pending.current.then(async () => {
        await store('layout', next);
        setLayout(next);
      });
      pending.current = saving.catch(() => {});
      return saving;
    },
    [ready],
  );
  const update = useCallback(
    async (patch: Partial<Options>) => {
      if (!ready) throw Error('개인 설정을 불러오는 중입니다.');
      const saving = pending.current.then(async () => {
        const next = { ...current.current, ...patch };
        if (!validOptions(next)) throw Error('폴더명과 종목 수를 확인해 주세요.');
        await store('options', next);
        current.current = next;
        change(next);
      });
      pending.current = saving.catch(() => {});
      return saving;
    },
    [ready],
  );
  return (
    <Personal.Provider value={{ owner, layout, save, ready, error, options, update }}>
      <Appearance options={options} />
      {children}
    </Personal.Provider>
  );
}
export type Stock = { code: string; name: string };
// A single browser tab can show the same watchlist in the dock, drawer and charts.
const watchRead = singleFlight<{ rows: Stock[] }>();
export function useWatch(open = true) {
  const {owner}=useDesk();
  const [rows, set] = useState<Stock[]>([]),
    [error, fail] = useState('');
  useEffect(() => {
    if (!open||!owner) return;
    let dead = false;
    let version=0;
    function refresh() {
      const current=++version
      watchRead(owner+':'+current,()=>request<{ rows: Stock[] }>('/api/watchlist'))
        .then((j) => {
          if (!dead&&current===version) {
            set(j.rows);
            fail('');
          }
        })
        .catch(() => {
          if (!dead) fail('관심 종목 조회 실패');
        });
    }
    refresh();
    window.addEventListener('balta:watchlist-updated', refresh);
    return () => {
      dead = true;
      window.removeEventListener('balta:watchlist-updated', refresh);
    };
  }, [open,owner]);
  return { rows:owner?rows:[], error };
}

function Appearance({ options }: { options: Options }) {
  const { now } = useMarketClock(),
    day = now ? kstParts(new Date(now)).date : '';
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.palette = options.theme;
    root.dataset.festival = day ? seasonOn(day, options.season) : '기본';
    if (!options.haptic || !navigator.vibrate) return;
    const click = (e: PointerEvent) => {
      if (
        e.pointerType === 'touch' &&
        e.target instanceof Element &&
        e.target.closest('button:not(:disabled),[role=tab],.ds-dock a')
      )
        navigator.vibrate(9);
    };
    window.addEventListener('pointerup', click, { passive: true });
    return () => window.removeEventListener('pointerup', click);
  }, [options, day]);
  return (
    <svg
      className="br-season"
      aria-hidden="true"
      viewBox="0 0 300 150"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    >
      <g className="winter">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path
            key={i}
            d="M211 74V13 M211 37l16-17 M211 37l-16-17 M211 56l22-19 M211 56l-22-19"
            transform={'rotate(' + i * 60 + ' 211 74)'}
          />
        ))}
      </g>
      <g className="year">
        {Array.from({ length: 18 }, (_, i) => (
          <path key={i} d={i % 2 ? 'M202 31v18' : 'M202 12v28'} transform={'rotate(' + i * 20 + ' 202 78)'} />
        ))}
      </g>
      <g className="lunar">
        {[0, 1, 2, 3].map((i) => (
          <rect
            key={i}
            x="164"
            y="24"
            width="105"
            height="105"
            rx="32"
            transform={'rotate(' + i * 22.5 + ' 216 76)'}
          />
        ))}
      </g>
      <g className="harvest">
        <circle cx="216" cy="66" r="51" fill="currentColor" />
        <path d="M5 106q45-38 96 0t96 0t96 0 M5 119q45-38 96 0t96 0t96 0" />
      </g>
    </svg>
  );
}
