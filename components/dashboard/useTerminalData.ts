'use client';
import { useState, useEffect } from 'react';
import { useHolidays } from './LiveInterface';
import { singleFlight, shareable, pollingInterval } from '@/lib/terminal-cache';
const join = singleFlight<unknown>();
async function read(url: string, signal?: AbortSignal) {
  const response = await fetch(url, {
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
  });
  if (response.status === 401) {
    window.location.assign('/login');
    throw Error('로그인이 필요합니다.');
  }
  const body = await response.json();
  if (!response.ok || body.ok === false) throw Error(body.error || '데이터를 불러오지 못했습니다.');
  return body;
}
export function useTerminalData<T>(url: string | null, interval = 60000, visible = true) {
  const holidays=useHolidays();
  const [state, setState] = useState<{ url: string | null; data: T | null; error: string; loading: boolean }>({
    url,
    data: null,
    error: '',
    loading: !!url,
  });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!url || !visible) return;
    const ctrl = new AbortController();
    let busy = false,
      last = 0;
    setState((old) => ({ url, data: old.url === url ? old.data : null, error: '', loading: true }));
    async function load(force = false) {
      if (
        !url ||
        document.hidden ||
        busy ||
        ctrl.signal.aborted ||
        (!force &&
          last &&
          (!interval ||
            Date.now() - last < pollingInterval(url,interval,holidays) * (document.documentElement.dataset.economy === 'true' ? 2 : 1) - 500))
      )
        return;
      busy = true;
      try {
        const data = shareable(url) ? await join(url, () => read(url)) : await read(url, ctrl.signal);
        if (!ctrl.signal.aborted) setState({ url, data: data as T, error: '', loading: false });
      } catch (e) {
        if (!ctrl.signal.aborted)
          setState((old) => ({
            url,
            data: old.url === url ? old.data : null,
            error: e instanceof Error ? e.message : '조회 오류',
            loading: false,
          }));
      } finally {
        busy = false;
        last = Date.now();
      }
    }
    const check = () => void load();
    const conserve=()=>document.documentElement.dataset.economy==='true'||(navigator as Navigator & {connection?:{saveData?:boolean}}).connection?.saveData;
    const auto=()=>{
      const wait=pollingInterval(url,interval,holidays);
      if(!last || (wait===interval && !conserve()) || Date.now()-last >= wait*(conserve()?1.5:1)-500) void load(true);
    };
    const refresh = () => void load(true);
    check();
    const timer = interval
      ? window.setInterval(auto, interval)
      : null;
    document.addEventListener('visibilitychange', check);
    window.addEventListener('balta-refresh', refresh);
    return () => {
      ctrl.abort();
      if (timer) clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('balta-refresh', refresh);
    };
  }, [url, interval, nonce, holidays, visible]);
  return {
    data: state.url === url ? state.data : null,
    error: state.url === url ? state.error : '',
    loading: !!url && (state.url !== url || state.loading),
    refresh: () => setNonce((v) => v + 1),
  };
}
