'use client';
import { useState, useEffect } from 'react';
import { usage, projection } from '@/lib/usage';
import { formatNumber as n } from '@/lib/balta-model';
import { useDevice } from '../desk/Device';
export function Usage({ samples }: { samples: { day: string; db_bytes: number }[] }) {
  const [rows, set] = useState<ReturnType<typeof usage>>([]);
  const [cap, save] = useDevice('capacity-warning', 500);
  useEffect(() => {
    const start = requestAnimationFrame(() => set(usage()));
    const timer = setInterval(() => set(usage()), 15000);
    return () => {
      cancelAnimationFrame(start);
      clearInterval(timer);
    };
  }, []);
  const p = projection(samples, cap);
  return (
    <section className="ds-card ds-stack">
      <h2>API 사용량 · 현재 탭</h2>
      <small>페이지를 연 뒤 관찰한 요청입니다. 조회 인자와 응답 내용은 저장하지 않습니다.</small>
      {rows.map((x) => (
        <div className="ds-row" key={x.path}>
          <b>{x.path}</b>
          <span>
            {x.count}회 · 평균 {n(x.mean)}ms · 최대 {n(x.max)}ms · 오류 {x.errors}건
          </span>
        </div>
      ))}
      {!rows.length && <small>집계 대기</small>}
      <h3>저장 용량 추세</h3>
      <label>
        관리 기준 (MB)
        <input type="number" value={cap || ''} min={1} onChange={(e) => save(Math.max(0, +e.target.value))} />
      </label>
      <p>
        {p
          ? '일평균 ' +
            n(p.daily, 2, true) +
            ' MB · ' +
            (p.remaining === null ? '증가 추세 없음' : '관리 기준까지 약 ' + p.remaining + '일')
          : '최소 3일 간격의 DB 기록과 관리 기준이 필요합니다.'}
      </p>
      <small>
        최근 관측 구간의 단순 선형 추정입니다. 관리 기준은 이 기기에 저장하며 과거 기록은 삭제하지 않습니다.
      </small>
    </section>
  );
}
