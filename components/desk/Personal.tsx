'use client';
import { createContext, useEffect, useState, useContext, useRef, useCallback, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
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
  const pending = useRef(Promise.resolve());
  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/balta-sw.js').catch(() => {});
    if (!enabled) {
      setOwner('');
      setLayout(layoutOf());
      set(false);
      return;
    }
    const ctrl = new AbortController();
    request<{ layout: Layout; owner: string }>('/api/desk', undefined, ctrl.signal)
      .then((j) => {
        if (!ctrl.signal.aborted) {
          setLayout(layoutOf(j.layout));
          setOwner(j.owner);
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
  return <Personal.Provider value={{ owner, layout, save, ready, error }}>{children}</Personal.Provider>;
}
export type Stock = { code: string; name: string };
export function useWatch(open = true) {
  const [rows, set] = useState<Stock[]>([]),
    [error, fail] = useState('');
  useEffect(() => {
    if (!open) return;
    let dead = false;
    function refresh() {
      request<{ rows: Stock[] }>('/api/watchlist')
        .then((j) => {
          if (!dead) {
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
  }, [open]);
  return { rows, error };
}
