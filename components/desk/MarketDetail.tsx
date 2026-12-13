'use client';
import { useState } from 'react';
import Link from 'next/link';
import { formatNumber as n, valueClass } from '@/lib/balta-model';
import { breadthShift, regimePath, type Sizes } from '@/lib/desk-insights';
import { known, type Session, type stockStudy } from '@/lib/market-dna';

const signed = (v: number | null, unit = '%', digits = 2) => (known(v) ? n(v, digits, true) + unit : '—');
export function MarketEvidence({ days, at, sizes }: { days: Session[]; at: number; sizes: Sizes }) {
  const day = days[at],
    caps = sizes[day.d],
    delta = breadthShift(day, days[at - 1]);
  const group = caps ? [caps.large, caps.mid, caps.small] : [];
  const max = Math.max(0.1, ...group.map(Math.abs));
  return (
    <div className="dn-evidence">
      <div className="ds-stack">
        <h3>시장 내부 변화</h3>
        <div className="ds-row">
          <span>상승 종목 비율 변화</span>
          <b className={valueClass(delta.share)}>{signed(delta.share, '%p', 1)}</b>
        </div>
        <div className="ds-row">
          <span>외국인·기관 순매수 증감</span>
          <b className={valueClass(delta.flow)}>{signed(delta.flow, '억', 0)}</b>
        </div>
        <small>
          {delta.fading
            ? '반등 주의 · 코스피가 올랐지만 상승 종목 비율과 합산 수급이 모두 전일보다 약해졌습니다.'
            : '직전 거래일과 비교합니다. 연속된 기록이 없으면 비교를 생략합니다.'}
        </small>
      </div>
      <div className="ds-stack">
        <div className="ds-line">
          <h3>코스피 규모별 등락</h3>
          {caps?.narrow && <span className="dn-tag">대형주만 상승</span>}
        </div>
        {caps ? (
          <>
            {group.map((v, i) => (
              <div className="dn-cap" key={i}>
                <span>{['대형주', '중형주', '소형주'][i]}</span>
                <span aria-hidden="true">
                  <i
                    style={{
                      width: (Math.abs(v) / max) * 50 + '%',
                      left: (v < 0 ? 50 + (v / max) * 50 : 50) + '%',
                      background: v >= 0 ? 'var(--up)' : 'var(--down)',
                    }}
                  />
                </span>
                <b className={valueClass(v)}>{signed(v)}</b>
              </div>
            ))}
            <small>
              대형주와 중·소형주 평균 격차 {signed(caps.gap, '%p')}　·　코스피 거래대금 중 대형주{' '}
              {known(caps.share) ? n(caps.share, 1) + '%' : '—'}
            </small>
          </>
        ) : (
          <small>이날의 규모별 마감 지수는 보관되지 않았습니다.</small>
        )}
      </div>
    </div>
  );
}
export function HistoryPath({ days, at, pick }: { days: Session[]; at: number; pick: (d: string) => void }) {
  const [market, set] = useState<'k' | 'q'>('k');
  const { samples, points } = regimePath(days, at, market);
  const [h, select] = useState(0);
  const current = points[h];
  return (
    <section className="ds-card ds-stack">
      <div className="ds-line">
        <div>
          <small>
            같은 장세 {samples.length}일　/　{days[at].type}
          </small>
          <h2>이후 5거래일 흐름</h2>
        </div>
        <div className="ds-options">
          {(['k', 'q'] as const).map((m) => (
            <button key={m} aria-pressed={m === market} onClick={() => set(m)}>
              {m === 'k' ? '코스피' : '코스닥'}
            </button>
          ))}
        </div>
      </div>
      {samples.length ? (
        <>
          <div className="dn-returns">
            {points.map((p, j) => (
              <button key={j} aria-pressed={h === j} onClick={() => select(j)}>
                <small>D+{p.day}</small>
                <b className={valueClass(p.avg)}>{signed(p.avg)}</b>
                <small>{p.count}건</small>
              </button>
            ))}
          </div>
          <div className="ds-line" aria-live="polite">
            <strong>
              D+{h + 1}　상승 비율 {known(current.up) ? n(current.up, 1) + '%' : '—'}
            </strong>
            <span>
              최저 {signed(current.min)}　/　최고 {signed(current.max)}
            </span>
          </div>
          <small>
            같은 유형이 나온 날의 종가 대비 평균 등락률입니다. 선택한 기준일까지 종가가 연속으로 남은 사례만
            기간별로 집계합니다.
          </small>
          <details>
            <summary>사례별 결과와 복기</summary>
            {samples
              .slice()
              .reverse()
              .map((row) => (
                <div key={row.d} className="ds-row">
                  <button onClick={() => pick(row.d)}>{row.d}</button>
                  <b className={valueClass(row.path[h])}>{signed(row.path[h])}</b>
                  <Link prefetch={false} href={'/replay?date=' + row.d + '&minute=930'}>
                    복기 ↗
                  </Link>
                </div>
              ))}
          </details>
        </>
      ) : (
        <p>선택한 기준일 이전에 비교할 수 있는 동일 유형이 없습니다.</p>
      )}
    </section>
  );
}

export function StockEvidence({ stock: s }: { stock: ReturnType<typeof stockStudy>[number] }) {
  return (
    <div className="dn-stock-evidence ds-stack">
      <div className="ds-line">
        <strong>
          {s.name}　·　{s.market.toUpperCase()}
        </strong>
        <Link prefetch={false} href={'/charts?code=' + s.code + '&panes=2&index=' + s.market}>
          종목·지수 차트 ↗
        </Link>
      </div>
      <small>
        최근 5거래일　/　외국인·기관 합산 순매수 {s.buyDays == null ? '—' : s.buyDays + '일'}　·　최저 종가
        대비 최고 종가 차이 {s.range == null ? '—' : n(s.range, 2) + '%'}
      </small>
      {s.series.length ? (
        <div className="dn-flow-strip">
          {s.series.map((day) => (
            <div className="ds-stack" key={day.date}>
              <small>{day.date.slice(5)}</small>
              <b>{day.price ? n(day.price) + '원' : '—'}</b>
              <span>외인　{signed(day.foreign, '억', 1)}</span>
              <span>기관　{signed(day.institution, '억', 1)}</span>
            </div>
          ))}
        </div>
      ) : (
        <small>거래일 기록이 연속되지 않아 일별 비교를 생략합니다.</small>
      )}
    </div>
  );
}
