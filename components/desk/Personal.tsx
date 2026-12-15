'use client';
import {tap} from '../visual/Haptics';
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
      <Appearance options={options}>{children}</Appearance>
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

const Festival = createContext<ReturnType<typeof seasonOn>>('기본');
export const useFestival = () => useContext(Festival);

function Appearance({ options, children }: { options: Options; children: ReactNode }) {
  const { ready } = useDesk();
  const { now } = useMarketClock(),
    day = now ? kstParts(new Date(now)).date : '';
  const festival = ready && day ? seasonOn(day, options.season) : '기본';
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.palette = options.theme;
    root.dataset.festival = festival;
    root.dataset.haptic=options.haptic?'on':'off';
    if (!options.haptic || !navigator.vibrate) return;
    const click = (e: PointerEvent) => {
      if (
        e.pointerType === 'touch' &&
        e.target instanceof Element &&
        e.target.closest('button:not(:disabled),[role=tab],.ds-dock a')
      )
        tap();
    };
    window.addEventListener('pointerup', click, { passive: true });
    return () => window.removeEventListener('pointerup', click);
  }, [options, festival]);
  return <Festival.Provider value={festival}>{children}</Festival.Provider>;
}
