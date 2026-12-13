'use client';
import {Usage} from '@/components/suite/Usage';
import { useState, useEffect } from 'react';
import { formatNumber as n, minuteLabel } from '@/lib/balta-model';
import { useTerminalData } from '@/components/dashboard/useTerminalData';
import { useDesk } from '@/components/desk/Personal';
type Health = {
  day: string;
  now: string;
  release: string;
  capacity: { day: string; db_bytes: number; logs_bytes: number }[];
  checks: { title: string; latest?: number; missing: number[]; received: number }[];
  edition?: string;
  sectors?: { market: string; latest?: string; count: number; stale: boolean }[];
  metrics: { day: string; release: string; kind: string; hits: number }[];
};
export default function System() {
  const { data, error, refresh } = useTerminalData<Health>('/api/desk/health', 60000);
  const { owner } = useDesk();
  const [budget, edit] = useState(['', '', '']);
  useEffect(() => {
    if (owner)
      try {
        const v = JSON.parse(localStorage.getItem('balta.budget.' + owner) || 'null');
        if (Array.isArray(v) && v.length === 3) edit(v);
      } catch {}
  }, [owner]);
  if (!data) return <main className="ds ds-page">{error || '운영 상태 확인 중'}</main>;
  const sum = (kind: string, version?: string) =>
    data.metrics
      .filter((x) => x.kind === kind && (!version || version === x.release))
      .reduce((s, x) => s + x.hits, 0);
  const count = sum('request'),
    cost = Number(budget[0]) + (count * Number(budget[1])) / 10000;
  const latest = data.capacity?.[0],
    baseline = data.capacity?.at(-1);
  const mb = latest ? latest.db_bytes / 1e6 : 0;
  const errors = sum('server', data.release) + sum('browser', data.release) + sum('http', data.release);
  return (
    <main className="ds ds-page">
      <div className="ds-line">
        <div>
          <small>OPERATIONS　/　{data.now} KST</small>
          <h1>시스템 상태</h1>
        </div>
        <button onClick={refresh}>다시 확인</button>
      </div>
      <Usage samples={data.capacity}/>
      {latest && (
        <section className="ds-card ds-stack">
          <div className="ds-line">
            <h2>DB 사용량</h2>
            <small>{latest.day} · 일별 관측</small>
          </div>
          <strong>
            {n(mb, 1)} MB / 500 MB　{n(mb / 5, 1)}%
          </strong>
          <progress
            max="500"
            value={mb}
            aria-label="DB 사용량"
            style={{ width: '100%', accentColor: mb >= 400 ? 'var(--up)' : 'var(--accent)' }}
          />
          {mb >= 400 && (
            <p role="alert">
              저장 용량이 무료 기준의 80%에 도달했습니다. 다음 수집 전에 사용량을 확인하세요.
            </p>
          )}
          <small>
            시장 기록 테이블 {n(latest.logs_bytes / 1e6, 1)} MB ·{' '}
            {baseline && baseline.day !== latest.day
              ? baseline.day + ' 이후 ' + n((latest.db_bytes - baseline.db_bytes) / 1e6, 2, true) + ' MB'
              : '두 번째 기록부터 증감 표시'}{' '}
            · DB 크기 기준이며 파일 저장소와 전송량은 별도입니다.
          </small>
          <details>
            <summary>최근 30일 내역</summary>
            {data.capacity.map((x) => (
              <div className="ds-row" key={x.day}>
                {x.day}
                <b>{n(x.db_bytes / 1e6, 2)} MB</b>
              </div>
            ))}
          </details>
        </section>
      )}
      {error && <p role="alert">갱신 실패 · 직전 확인 결과입니다.</p>}
      <section className="ds-card ds-stack">
        <h2>수집 상태 · {data.day}</h2>
        {data.checks.map((x) => (
          <details key={x.title}>
            <summary>
              {x.title}　{x.latest ? minuteLabel(x.latest) : '대기'}　{x.received}건　
              <b className={x.missing.length ? 'positive' : ''}>
                {x.missing.length ? '누락 ' + x.missing.length + '건' : '누락 없음'}
              </b>
            </summary>
            <p>{x.missing.map(minuteLabel).join(' · ') || '확인된 빈 구간이 없습니다.'}</p>
          </details>
        ))}
        {data.sectors?.map((v) => (
          <div className="ds-row" key={v.market}>
            <span>{v.market.toUpperCase()} 업종</span>
            <b>
              {v.latest || '대기'} · {v.count}건
            </b>
            {v.stale && <span role="alert">업종 기록 지연</span>}
          </div>
        ))}
        <small>
          업종은 09시 15분 이후 마지막 관측 공백이 12분을 넘으면 지연으로 표시합니다. 최근 결산{' '}
          {data.edition || '대기'}
        </small>
        <small>장중에는 2분 유예 후 누락 판정 · 순위 수집 실패 시 같은 분 안에 한 번 재시도</small>
      </section>
      <section className="ds-card ds-stack">
        <h2>현재 배포 · {data.release}</h2>
        <b className={errors ? 'positive' : ''}>오류 관측 {errors}건</b>
        {Object.entries({
          request: '브라우저 API 요청',
          http: 'API 5xx',
          browser: '화면 오류',
          server: '서버 오류',
          radar: '순위 저장',
          retry: '순위 재시도',
        }).map(([k, label]) => (
          <div className="ds-row" key={k}>
            <span>{label}</span>
            <span>
              현재 버전 {n(sum(k, data.release))}　/　월 누적 {n(sum(k))}
            </span>
          </div>
        ))}
        <small>
          이번 달 관측치 · 로그인 화면 이후 브라우저 집계는 전송 누락 및 중복이 가능하며 전체 서버 호출 수와
          다릅니다.
        </small>
      </section>
      <section className="ds-card ds-stack">
        <h2>서버 비용 추정 · USD</h2>
        <div className="ds-grid">
          {['월 고정비', '관측 1만 건당 단가', '월 예산'].map((v, i) => (
            <label key={v}>
              {v}
              <input
                type="number"
                min="0"
                step="any"
                value={budget[i]}
                onChange={(e) => {
                  const next = budget.map((x, j) => (i === j ? e.target.value : x));
                  edit(next);
                  try {
                    localStorage.setItem('balta.budget.' + owner, JSON.stringify(next));
                  } catch {}
                }}
              />
            </label>
          ))}
        </div>
        <p>
          {budget.slice(0, 2).every((v) => v !== '' && +v >= 0)
            ? '예상 비용 $' +
              n(cost, 2) +
              (+budget[2] > 0 ? ' · 예산 ' + n((cost * 100) / +budget[2], 1) + '%' : '')
            : '계약 단가와 고정비를 입력하세요.'}
        </p>
        {budget.slice(0, 2).every((v) => v !== '' && +v >= 0) &&
          +budget[2] > 0 &&
          cost >= +budget[2] * 0.8 && <p role="alert">관측 비용이 입력한 월 예산의 80% 이상입니다.</p>}
        <small>
          이 기기에 저장한 입력값과 관측 API 건수 기준입니다. 실제 청구액은 공급자에서 확인하세요.
        </small>
        <div className="ds-options">
          <a href="https://vercel.com/baltazzadesign-5436s-projects/~/usage" target="_blank" rel="noreferrer">
            Vercel 사용량 ↗
          </a>
          <a
            href="https://supabase.com/dashboard/project/okkwfjqxtvhcxcgbzngl"
            target="_blank"
            rel="noreferrer"
          >
            Supabase ↗
          </a>
        </div>
      </section>
    </main>
  );
}
