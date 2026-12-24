'use client';
import { useCallback, useEffect, useState } from 'react';
import { useDesk } from './Personal';

export function useDevice<T>(name: string, initial: T) {
  const { owner } = useDesk();
  const key = owner ? 'balta.tool.' + owner + '.' + name : '';
  const [state, set] = useState<{ key: string; value: T } | null>(null);
  const [error, fail] = useState('');
  useEffect(() => {
    if (!key) return;
    function read() {
      try {
        const raw = localStorage.getItem(key);
        set(raw === null ? null : { key, value: JSON.parse(raw) });
      } catch {
        fail('이 기기의 저장 공간을 확인하세요.');
      }
    }
    const sync = (e: Event) => {
      if ((e as CustomEvent).detail === key || (e as StorageEvent).key === key) read();
    };
    read();
    window.addEventListener('balta-device', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('balta-device', sync);
      window.removeEventListener('storage', sync);
    };
  }, [key]);
  const write = useCallback(
    (value: T) => {
      if (!key) return;
      set({ key, value });
      try {
        localStorage.setItem(key, JSON.stringify(value));
        fail('');
        window.dispatchEvent(new CustomEvent('balta-device', { detail: key }));
      } catch {
        fail('이 기기에 저장되지 않았습니다.');
      }
    },
    [key],
  );
  return [state?.key === key ? state.value : initial, write, error] as const;
}
export const fields = {
  kospi: 'KOSPI',
  kosdaq: 'KOSDAQ',
  foreignFlow: '외국인 순매수',
  instFlow: '기관 순매수',
  indivFlow: '개인 순매수',
  diff: '시장폭',
};
export const stockCode = (s: string) => /^\d{6}$/.test(s);
export const pin = (code: string) => window.dispatchEvent(new CustomEvent('balta-pin', { detail: code }));
export const visit = (code: string) => window.dispatchEvent(new CustomEvent('balta-visit', { detail: code }));
export const valid = (v: string) => stockCode(v) || Object.hasOwn(fields, v);

// An explicit link takes precedence for this visit. Persist only deliberate changes.
export function useChoice<T>(key: string, initial: T, valid: (v: T) => boolean, link?: T) {
  const [stored, save] = useDevice<T>(key, initial);
  const [overridden, change] = useState<{ value: T } | null>(null);
  const value = overridden ? overridden.value : link ?? (valid(stored) ? stored : initial);
  function choose(update: T | ((old: T) => T)) {
    const next = typeof update === 'function' ? (update as (old: T) => T)(value) : update;
    if (!valid(next)) return;
    change({ value: next });
    save(next);
  }
  return [value, choose] as const;
}
export const isFlag = (v: boolean) => typeof v === 'boolean';
