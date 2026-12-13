'use client';
import Link from 'next/link';
import { useTerminalData } from '@/components/dashboard/useTerminalData';
import { Spark } from '@/components/desk/Plots';
import { Recent } from '@/components/desk/WorkTools';
import { formatNumber as n, minuteLabel } from '@/lib/balta-model';
import type { Radar } from '@/lib/radar';
export default function Glance() {
  const { data, error, refresh, loading } = useTerminalData<Radar>('/api/desk/radar');
  const rows = data?.rows || [],
    r = rows.at(-1),
    rank = data?.frames.at(-1);
  return (
    <main className="ds ds-page ds-stack dn-glance">
      <div className="ds-line">
        <div>
          <small>BALTA　/　{data?.phase || 'GLANCE'}</small>
          <h1>한눈에 보기</h1>
        </div>
        <button disabled={loading} onClick={refresh}>
          {loading ? '조회 중…' : '새로고침'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {r ? (
        <section className="ds-card ds-stack ax-lead">
          <small>
            정규장　{data?.date}　{r.time}
          </small>
          <div className="dn-gauges">
            {(['kospi', 'kosdaq'] as const).map((k) => (
              <div key={k}>
                <small>{k.toUpperCase()}</small>
                <h2>{n(r[k], 2)}</h2>
                <Spark values={rows.flatMap((x) => (x[k] ? [x[k]!] : []))} />
              </div>
            ))}
          </div>
          <div className="ds-line">
            <b>상승　{n(r.up)}</b>
            <small>보합 {n(r.flat)}</small>
            <b>하락　{n(r.down)}</b>
          </div>
          <div className="dn-breadth">
            <i style={{ flex: r.up }} />
            <i style={{ flex: r.flat }} />
            <i style={{ flex: r.down }} />
          </div>
          <div className="dn-stats">
            {[r.foreignFlow, r.instFlow, r.indivFlow].map((v, i) => (
              <div key={i}>
                <small>{['외국인', '기관', '개인'][i]}</small>
                <strong>{v == null ? '—' : n(v, 0, true) + '억'}</strong>
              </div>
            ))}
          </div>
        </section>
      ) : (
        !loading && !error && <p>정규장 기록 대기 중</p>
      )}
      <div className="ds-options">
        {[
          ['/', '대시보드'],
          ['/dna', '시장 DNA'],
          ['/charts', '멀티차트'],
          ['/replay', '타임머신'],
        ].map(([url, t]) => (
          <Link href={url} key={url}>
            {t}
          </Link>
        ))}
      </div>
      {rank && (
        <section className="ds-card">
          <div className="ds-line">
            <h3>거래대금 상위</h3>
            <small>{minuteLabel(rank.minute)}</small>
          </div>
          {[...rank.stocks]
            .sort((a, b) => b.turnover - a.turnover)
            .slice(0, 4)
            .map((s) => (
              <div key={s.code} className="ds-row">
                <Link data-stock-code={s.code} href={'/stock-flow?code=' + s.code}>
                  {s.name}
                </Link>
                <span>{n(s.turnover / 1e8)}억</span>
                <b>{s.rate == null ? '—' : n(s.rate, 2, true) + '%'}</b>
              </div>
            ))}
        </section>
      )}
      <Recent />
      <small>브라우저에서 이 페이지를 북마크하거나 홈 화면에 추가해 빠르게 열 수 있습니다.</small>
    </main>
  );
}
