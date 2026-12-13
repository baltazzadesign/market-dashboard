'use client';
import Link from 'next/link';
import { Fragment, useMemo, useState } from 'react';
import { useTerminalData } from '@/components/dashboard/useTerminalData';
import { formatNumber as n, minuteLabel } from '@/lib/balta-model';
import { known, stockStudy, type leaderSummary, type Observation, type Session } from '@/lib/market-dna';
import { MarketEvidence, HistoryPath, StockEvidence } from '@/components/desk/MarketDetail';
import type { Sizes } from '@/lib/desk-insights';
import Loading from '../loading';

const pct = (v: number | null | undefined) => (known(v) ? n(v, 2, true) + '%' : '—');
function Gauge({ value, label }: { value: number | null; label: string }) {
  return (
    <div className="dn-gauge">
      <svg viewBox="0 0 120 82" aria-hidden>
        <path
          d="M10 70 A51 51 0 1 1 110 70"
          pathLength="100"
          fill="none"
          stroke="var(--border)"
          strokeWidth="7"
        />
        <path
          d="M10 70 A51 51 0 1 1 110 70"
          pathLength="100"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={(value ?? 0) + ' 100'}
        />
        <text x="60" y="63" textAnchor="middle" fill="currentColor" fontSize="18" fontWeight="650">
          {value === null ? '—' : n(value, 1) + '%'}
        </text>
      </svg>
      <small>{label}</small>
    </div>
  );
}
type Archive = { days: Session[]; bars: Observation[]; sizes?: Sizes };
function Regime({ days, bars, sizes = {} }: Archive) {
  const [expanded, expand] = useState('');
  const [market, choose] = useState('all');
  const [date, pick] = useState('');
  const at = days.findIndex((x) => x.d === date),
    i = at < 0 ? days.length - 1 : at;
  const current = days[i];
  const stocks = useMemo(() => stockStudy(days.slice(0, i + 1), bars), [i, days, bars]);
  const [tab, go] = useState('1일 RS');
  const metric = (x: (typeof stocks)[number]) =>
    tab === '1일 RS'
      ? x.rs
      : tab === '5일 RS'
        ? x.rs5
        : tab === '하락장 방어력'
          ? x.defense
          : x.accumulation
            ? x.buying
            : null;
  const ranked = stocks
    .filter((s) => (market === 'all' || s.market === market) && known(metric(s)))
    .sort((a, b) => metric(b)! - metric(a)!);
  return (
    <>
      <div className="ds-line">
        <div>
          <small>MARKET DNA　 /　 정규장 마감 기준</small>
          <h1>시장 DNA</h1>
        </div>
        <select aria-label="분석 기준일" value={current.d} onChange={(e) => pick(e.target.value)}>
          {days
            .slice()
            .reverse()
            .map((s) => (
              <option key={s.d}>{s.d}</option>
            ))}
        </select>
      </div>
      <section className="ds-card ds-stack ax-lead">
        <div className="dn-hero">
          <div className="ds-stack">
            <small>
              코스피　{n(current.k, 2)}　{pct(current.change)}
            </small>
            <h2>{current.type}</h2>
            <p>
              {current.flow == null
                ? '합산 수급 확인 불가'
                : '외국인·기관 순매수 ' + n(current.flow, 0, true) + '억'}
              　/　상승 {n(current.up)} · 하락 {n(current.down)}
            </p>
            {current.weakBounce && (
              <strong className="negative">
                반등 주의 · 지수가 올랐지만 상승 종목은 45% 미만이고 외국인·기관 합계는 순매도입니다.
              </strong>
            )}
            <div className="ds-options">
              {current.leaders?.map((l) => (
                <span className="dn-tag" key={l}>
                  {l}
                  {current.switched?.includes(l) ? ' ↑' : ''}
                </span>
              ))}
            </div>
          </div>
          <div className="dn-gauges">
            <Gauge label="전체 상승 비율" value={current.share} />
            <Gauge label="상위 3업종 집중도" value={current.concentration} />
          </div>
        </div>
        <MarketEvidence days={days} at={i} sizes={sizes} />
        <div className="dn-timeline">
          {days.slice(-40).map((x) => (
            <button
              key={x.d}
              title={x.d + ' ' + x.type}
              aria-label={x.d + ' ' + x.type}
              aria-pressed={x === current}
              onClick={() => pick(x.d)}
              style={{
                background:
                  x.share == null
                    ? 'var(--border)'
                    : x.share > 55
                      ? 'var(--up)'
                      : x.share < 45
                        ? 'var(--down)'
                        : 'var(--accent)',
                height: Math.min(60, Math.abs(x.change ?? 0) * 9 + 12),
              }}
            />
          ))}
        </div>
        <small>최근 40거래일 · 막대를 눌러 이동 · 높이는 절대 등락률, 색은 상승 종목 비율</small>
        <details>
          <summary>시장 유형 산출 기준</summary>
          <p>
            상승 비율 22% 이하에 지수 하락이면 투매, 68% 이상에 상승이면 전면 상승, 40% 미만에 지수 상승이면
            대형주 독주 후보로 표시합니다. 등락률 ±0.55% 이내에 합산 순매수면 수급 축적, 전일 하락 후 지수
            상승과 상승 비율 50% 이상이면 반등 시도, 상위 업종 2개 이상 교체 시 순환매 순으로 판정합니다. 그
            외에는 혼조입니다.
          </p>
          <p>
            집중도는 관측한 코스피 업종별 거래대금 합계 중 상위 3개 비율입니다. ↑는 전 거래일 대비 새로 진입한
            업종입니다. 동일 유형의 이후 수치는 기준일까지 종가가 확인된 연속 거래일만 사용합니다.
          </p>
        </details>
      </section>
      <HistoryPath days={days} at={i} pick={pick} />
      <section className="ds-card ds-stack">
        <div className="ds-line">
          <h2>종목 강도</h2>
          <select aria-label="종목 시장" value={market} onChange={(e) => choose(e.target.value)}>
            <option value="all">전체 시장</option>
            <option value="kospi">코스피</option>
            <option value="kosdaq">코스닥</option>
          </select>
          <small>
            {current.d} · 가격 보관 {stocks.length}종목
          </small>
        </div>
        <div className="ds-options">
          {['1일 RS', '5일 RS', '매집 후보', '하락장 방어력'].map((k) => (
            <button key={k} onClick={() => go(k)} aria-pressed={k === tab}>
              {k}
            </button>
          ))}
        </div>
        <small>
          {tab === '매집 후보'
            ? '최근 5거래일 종가 범위 5% 이내, 외국인·기관 합계 4일 이상 순매수 및 누적 순매수입니다. 실제 매집 여부는 확인되지 않습니다.'
            : tab === '하락장 방어력'
              ? '최근 30거래일 중 소속 지수가 1% 이상 내린 날의 평균 초과 등락률입니다. 표본 수를 함께 확인하세요.'
              : '종목 등락률에서 같은 기간 소속 시장 지수 등락률을 뺀 값입니다.'}{' '}
          보관 종목만 비교하며 기업행동은 보정하지 않습니다. 근거를 누르면 일별 종가와 수급을 볼 수 있습니다.
        </small>
        {!stocks.length ? (
          <p>이날의 종가와 소속 시장을 함께 확인할 수 있는 종목이 없습니다.</p>
        ) : !ranked.length ? (
          <p>해당 일자에 조건을 충족하는 관측 종목이 없습니다.</p>
        ) : (
          <div className="ax-scroll">
            <table className="ax-flows">
              <thead>
                <tr>
                  {['종목', '종가', '당일', '1일 RS', '5일 RS', '5일 합산', '방어력 · 표본'].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ranked.map((s, i) => (
                  <Fragment key={s.code}>
                    <tr>
                      <th>
                        <button
                          aria-label={s.name + ' 분석 근거'}
                          aria-expanded={expanded === s.code}
                          onClick={() => expand(expanded === s.code ? '' : s.code)}
                        >
                          근거 {expanded === s.code ? '−' : '＋'}
                        </button>
                        　{i + 1}　
                        <a data-stock-code={s.code} href={'/stock-flow?code=' + s.code}>
                          {s.name}
                        </a>
                      </th>
                      <td>{n(s.price)}원</td>
                      <td>{pct(s.move)}</td>
                      {[s.rs, s.rs5].map((v, j) => (
                        <td key={j}>{known(v) ? n(v, 2, true) + '%p' : '—'}</td>
                      ))}
                      <td>{known(s.buying) ? n(s.buying, 1, true) + '억' : '—'}</td>
                      <td>{known(s.defense) ? n(s.defense, 2, true) + '%p · ' + s.sample + '일' : '—'}</td>
                    </tr>
                    {expanded === s.code && (
                      <tr>
                        <td colSpan={7}>
                          <StockEvidence stock={s} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <Leaders key={current.d} date={current.d} />
    </>
  );
}
function Leaders({ date }: { date: string }) {
  const [latest, setLatest] = useState(false);
  const { data, error, loading } = useTerminalData<ReturnType<typeof leaderSummary>>(
    latest ? '/api/desk/radar?view=leaders' : '/api/desk/radar?view=leaders&date=' + date,
    latest ? 180000 : 0,
  );
  const { top = [], share = null, changes = [] } = data ?? {};
  return (
    <div className="ds-card ds-stack">
      <div className="ds-line">
        <h2>거래대금 쏠림 · 주도주 교체</h2>
        <Link href="/atlas">지도 ↗</Link>
      </div>
      <div className="ds-options">
        <button aria-pressed={!latest} onClick={() => setLatest(false)}>
          분석 기준일
        </button>
        <button aria-pressed={latest} onClick={() => setLatest(true)}>
          최근 순위
        </button>
      </div>
      <small>
        {data?.date || (latest ? '' : date)} {data?.minute ? minuteLabel(data.minute) : ''} · 순위 집계 시각과
        같은 분의 양 시장 합산 거래대금 대비 비율입니다. 분모가 확인되지 않으면 순위 내 비중만 표시합니다.
      </small>
      {!!top.length && error && <small role="alert">갱신에 실패해 직전 순위를 표시합니다.</small>}
      {!top.length && (
        <p role="status">
          {error || (loading ? '순위 조회 중…' : '해당 거래일에 저장된 5분 순위가 없습니다.')}
        </p>
      )}
      {known(share) && (
        <div className="ds-row">
          <strong>상위 5종목의 시장 거래대금 점유율</strong>
          <b>{n(share, 2)}%</b>
        </div>
      )}
      {top.map((x) => (
        <div className="ds-row" key={x.code}>
          <a data-stock-code={x.code} href={'/stock-flow?code=' + x.code}>
            {x.rank}　{x.name}
          </a>
          <span>
            시장 {known(x.market) ? n(x.market, 2) + '%' : '—'}　순위 내 {n(x.pool, 1)}%
          </span>
        </div>
      ))}
      {changes.map((x) => (
        <Link key={x.minute} className="ds-row" href={'/replay?date=' + data?.date + '&minute=' + x.minute}>
          {minuteLabel(x.minute)}　상위 5위 진입 {x.enter.join(', ')}　/　이탈 {x.leave.join(', ')}
        </Link>
      ))}
    </div>
  );
}
export default function DNA() {
  const { data, error, refresh } = useTerminalData<Archive>('/api/desk/dna', 900000);
  return (
    <main className="ds ds-page dn-dna">
      {data?.days.length ? (
        <Regime {...data} />
      ) : error || data ? (
        <p>
          {error || '마감 기록 대기'} <button onClick={refresh}>다시 조회</button>
        </p>
      ) : (
        <Loading />
      )}
    </main>
  );
}
