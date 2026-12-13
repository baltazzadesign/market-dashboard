'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { kstParts } from '@/lib/balta-model';
type Release = { sha: string; date: string };
export function RecordRelease({ sha }: { sha: string }) {
  useEffect(() => {
    if (!/^[0-9a-f]{8}$/.test(sha)) return;
    const key = 'balta.versions';
    try {
      const old = JSON.parse(localStorage.getItem(key) ?? '[]') as Release[];
      if (!Array.isArray(old) || old.some((x) => x.sha === sha)) return;
      localStorage.setItem(key, JSON.stringify([{ sha, date: kstParts().date }, ...old.slice(0, 11)]));
      window.dispatchEvent(new Event('balta-versions'));
    } catch {
      /* Private browsing may disable storage. */
    }
  }, [sha]);
  return null;
}
function subscribe(cb: () => void) {
  window.addEventListener('balta-versions', cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener('balta-versions', cb);
    window.removeEventListener('storage', cb);
  };
}
function versions() {
  try {
    return localStorage.getItem('balta.versions');
  } catch {
    return null;
  }
}
export function Releases() {
  const raw = useSyncExternalStore(subscribe, versions, () => null);
  let rows: Release[];
  try {
    const parsed = JSON.parse(raw ?? '[]');
    rows = Array.isArray(parsed)
      ? parsed
          .filter(
            (x) => typeof x?.sha === 'string' && /^[0-9a-f]{8}$/.test(x.sha) && typeof x.date === 'string',
          )
          .slice(0, 12)
      : [];
  } catch {
    return null;
  }
  if (!rows.length) return null;
  return (
    <details className="ds-card">
      <summary>이 브라우저에서 확인한 배포 기록</summary>
      <small>각 버전을 처음 연 날짜를 한국 시간으로 표시합니다. 최근 12개까지 자동으로 기록됩니다.</small>
      {rows.map((x) => (
        <div className="ds-line" key={x.sha}>
          <time>{x.date}</time>
          <code>{x.sha}</code>
        </div>
      ))}
    </details>
  );
}
