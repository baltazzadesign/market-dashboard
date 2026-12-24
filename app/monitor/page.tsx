'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { type Radar, unusual, heat, marketVector, neighbours, leaders, radarEvents } from '@/lib/radar';
import { type MarketRow, formatNumber as n, minuteLabel, kstParts } from '@/lib/balta-model';
import { buildMarketEvents } from '@/lib/balta-signals';
import { calculateMarketPulse } from '@/lib/market-pulse';
import { transitions, summarize, intervalText } from '@/lib/desk';
import { type RankingResponse, rankingAmount } from '@/lib/investor-ranking';
import type { MorningQuote } from '@/lib/premarket-model';
import { useTerminalData } from '@/components/dashboard/useTerminalData';
import { useMarketClock } from '@/components/dashboard/LiveInterface';
import { Export } from '@/components/desk/Export';
import { MotionValue } from '@/components/dashboard/LiveEffects';
import Loading from '../loading';

function Money({ data }: { data: Radar }) {
  const [view, pick] = useState('업종');
  const feed = useTerminalData<RankingResponse>(
    view === '업종'
      ? null
      : '/api/market/investor-ranking?market=all&investor=' +
          (view === '외국인' ? 'foreign' : 'institution') +
          '&date=' +
          data.date,
    300000,
  );
  const group = feed.data?.group;
  const rows =
    view === '업종'
      ? (data.sector?.sectors ?? [])
          .map((s) => s as { code: string; market: string; name: string; turnoverRaw: number; change: number })
          .filter((s) => s.turnoverRaw > 0)
          .sort((a, b) => b.turnoverRaw - a.turnoverRaw)
          .slice(0, 8)
          .map((s) => ({
            name: s.name,
            code: '',
            number: s.turnoverRaw,
            display:
              n(
                (100 * s.turnoverRaw) /
                  Math.max(
                    ...(data.sector?.sectors || []).map(
                      (x) => Number((x as { turnoverRaw: number }).turnoverRaw) || 0,
                    ),
                    1,
                  ),
                1,
              ) + '%',
            sub: s.market.toUpperCase() + ' · ' + n(s.change, 2, true) + '%',
          }))
      : [...(group?.buy.slice(0, 4) ?? []), ...(group?.sell.slice(0, 4) ?? [])].map((s) => ({
          code: s.code,
          name: s.name,
          number: s.net,
          display: rankingAmount(s.net) + '억',
          sub: s.market.toUpperCase(),
        }));
  const max = Math.max(...rows.map((r) => Math.abs(r.number)), 1);
  return (
    <section className="ds-card ds-stack">
      <div className="ds-line">
        <h2>자금 흐름</h2>
        <div className="ds-options">
          {['업종', '외국인', '기관'].map((v) => (
            <button aria-pressed={v === view} key={v} onClick={() => pick(v)}>
              {v}
            </button>
          ))}
        </div>
      </div>
      <small>
        {view === '업종'
          ? '누적 거래대금 · 1위 대비 · ' + (data.sector?.time || '미수신')
          : '순매수·순매도 상위 · ' +
            (feed.data?.collectedAt ? kstParts(new Date(feed.data.collectedAt)).time : '집계 대기')}
      </small>
      <div>
        {rows.map((r, i) => (
          <div key={i} className="br-fund">
            <div>
              {r.code ? (
                <a href={'/stock-flow?code=' + r.code} className="br-stock">
                  {r.name}
                </a>
              ) : (
                <strong>{r.name}</strong>
              )}
              <small>{r.sub}</small>
            </div>
            <div>
              <i
                style={{
                  width: (100 * Math.abs(r.number)) / max + '%',
                  background: r.code ? (r.number >= 0 ? 'var(--up)' : 'var(--down)') : 'var(--accent)',
                }}
              />
            </div>
            <b>{r.display}</b>
          </div>
        ))}
        {!rows.length && (
          <p>{feed.loading ? '확인 중…' : feed.error || '해당 거래일의 집계 자료가 없습니다.'}</p>
        )}
      </div>
      <Link href={view === '업종' ? '/research' : '/investor-ranking'}>전체 순위 보기 ↗</Link>
    </section>
  );
}
function Desk({ data }: { data: Radar }) {
  const { date, rows, phase, frames } = data,
    last = rows.at(-1),
    { now } = useMarketClock();
  const [mode, select] = useState('전체'),
    [sort, pick] = useState('전체');
  const pulse = useMemo(() => calculateMarketPulse(rows, data.sector), [rows, data.sector]);
  const events = useMemo(
    () =>
      [...buildMarketEvents(rows), ...transitions(rows), ...radarEvents(rows, frames)].sort(
        (a, b) => b.minute - a.minute,
      ),
    [rows, frames],
  );
  const list = events.filter(
    (x) =>
      mode === '전체' ||
      (mode === '수급'
        ? x.type === 'NET_CROSS' || /수급|기관|외인/.test(x.label)
        : mode === '급변'
          ? ['INDEX', 'SURGE'].includes(x.type)
          : x.level === '강'),
  );
  const { am, pm, last: current } = leaders(frames),
    signals = unusual(frames);
  const past = useTerminalData<{ rows: (MarketRow & { after?: number | null })[] }>(
    last ? '/api/market/comparison?review=1&date=' + date + '&time=' + last.time.slice(0, 5) : null,
    0,
  );
  const pre = useTerminalData<{ rows: MorningQuote[] }>(
    phase === '장전' ? '/api/market/premarket?group=global' : null,
    300000,
  );
  const nearby =
    last && last.flowSource === 'LIVE' && last.breadthSource === 'LIVE'
      ? neighbours(
          marketVector(last),
          (past.data?.rows || []).filter(
            (x) => x.date < date && x.flowSource === 'LIVE' && x.breadthSource === 'LIVE',
          ),
          (x) => marketVector(x),
          3,
        )
      : [];
  const changes = pre.data?.rows
    .filter((v) => v.rate != null && ['SPX', 'COMP', 'SOX', 'FX@KRW', 'VIX'].includes(v.id))
    .map((v) => v.name + ' ' + n(v.rate, 2, true) + '% (' + v.date + ')')
    .join(' · ');
  const score = pulse.regime === '판정 대기' ? null : pulse.score;
  const minute = now ? kstParts(new Date(now)).minute : 0;
  function status(m?: number) {
    if (!m) return '수신 대기';
    if (phase !== '장중') return minuteLabel(m) + ' 기록';
    const age = minute - m;
    return (
      minuteLabel(m) + (age > 5 ? ' · ' + age + '분 지연' : age >= 0 ? ' · ' + age + '분 전' : ' · 시각 확인')
    );
  }
  const text = [
    changes || '',
    last ? summarize(rows, pulse) : '정규장 기록 대기',
    last ? intervalText(rows, phase === '장중' ? last.minute - 30 : 540, last.minute) : '',
    pulse.reasons[0],
    nearby.length === 3
      ? '수급과 상승 비율이 비슷한 과거 세 거래일의 평균 상승 종목 비율은 ' +
        n((nearby.reduce((s, r) => s + r.upRatio, 0) * 100) / 3, 1) +
        '%입니다.'
      : '',
    current ? '누적 거래대금 1위는 ' + current.stocks[0]?.name + '입니다.' : '',
  ].filter(Boolean);
  return (
    <>
      <section className="ds-card br-lead">
        <div className="br-dial">
          <small>시장 온도 · Market Pulse</small>
          <div>
            <MotionValue scope={date} value={score == null ? '—' : String(score)} />
            <b>{heat(score)}</b>
          </div>
          <div className="br-scale">{score != null && <i style={{ left: score + '%' }} />}</div>
          <div className="ds-line">
            <small>공포</small>
            <small>중립</small>
            <small>과열</small>
          </div>
          <Link href="/pulse">산출 근거 ↗</Link>
        </div>
        <div className="ds-stack">
          <div className="ds-line">
            <div>
              <small>{date} · 정규장 기준</small>
              <h2>{phase === '휴장' ? '최근 거래일' : phase} 브리핑</h2>
            </div>
            <Export
              file={'brief-' + date}
              report={{
                title: '실시간 시장 이벤트 · ' + phase,
                subtitle: [date + ' · ' + status(last?.minute)],
                panels: [],
                notes: ['공개 시세 및 저장된 시장 기록 · KST'],
                briefing: {
                  title: '시장 요약',
                  headline: text[0],
                  subtitle: [],
                  sections: text.slice(1).map((t, i) => ({ title: '0' + (i + 1), text: t })),
                  notes: [],
                },
                tables: list.length
                  ? [
                      {
                        title: '최근 이벤트',
                        subtitle: mode + ' · 최근 10건',
                        columns: [
                          { label: '시각' },
                          { label: '변화', weight: 2 },
                          { label: '요약', weight: 4 },
                        ],
                        rows: list.slice(0, 10).map((x) => [x.time, x.label, x.message]),
                      },
                    ]
                  : [],
              }}
            />
          </div>
          <div>
            {text.map((x, i) => (
              <p key={i}>{x}</p>
            ))}
            {phase === '장전' && (
              <small>
                {pre.error || (!changes ? '해외 시장 자료 확인 중 · ' : '')}국내 시장은 이전 거래일 기준입니다.
              </small>
            )}
          </div>
          <div className="br-status">
            <span>시장 {status(last?.minute)}</span>
            <span>순위 {status(current?.minute)}</span>
          </div>
          {!!nearby.length && (
            <details>
              <summary>AI 유사 거래일</summary>
              <p>과거 같은 시각의 상승 비율과 외인·기관 수급을 표준화해 가장 가까운 사례를 찾습니다.</p>
              {nearby.map((x) => (
                <Link key={x.date} className="ds-row" href={'/replay?date=' + x.date + '&minute=' + x.minute}>
                  {x.date} · 상승 {n(x.upRatio * 100, 1)}% · 외인 {n(x.foreignFlow, 0, true)}억　
                  {'after' in x && typeof x.after === 'number'
                    ? (x.minute <= 900 ? '이후 30분 코스피 ' : '다음 거래일 종가까지 코스피 ') +
                      n(x.after, 2, true) +
                      '%'
                    : '후속 기록 없음'}{' '}
                  ↗
                </Link>
              ))}
            </details>
          )}
        </div>
      </section>
      {data.warning && <p role="alert">{data.warning}</p>}
      <div className="ds-columns">
        <section className="ds-card ds-stack">
          <div className="ds-line">
            <h2>이벤트 타임라인</h2>
            <small>{list.length}건</small>
          </div>
          <div className="ds-options">
            {['전체', '급변', '수급', '강한 신호'].map((v) => (
              <button key={v} aria-pressed={mode === v} onClick={() => select(v)}>
                {v}
              </button>
            ))}
          </div>
          <div className="br-timeline">
            {list.map((e, i) => (
              <Link
                href={'/replay?date=' + date + '&minute=' + e.minute}
                key={e.id + i}
                data-tone={e.direction}
              >
                <time>{e.time}</time>
                <div>
                  <strong>{e.label}</strong>
                  <small>{e.message}</small>
                </div>
              </Link>
            ))}
            {!list.length && <p>선택한 조건의 이벤트가 없습니다.</p>}
          </div>
          <small>시각을 누르면 해당 분의 복기 화면으로 열립니다. 지수 급변은 5분간 ±0.5%가 기준입니다.</small>
        </section>
        <Money data={data} />
      </div>
      <section className="ds-card ds-stack">
        <div className="ds-line">
          <h2>이상 거래 레이더</h2>
          <div className="ds-options">
            {['전체', '급증'].map((v) => (
              <button key={v} aria-pressed={sort === v} onClick={() => pick(v)}>
                {v}
              </button>
            ))}
          </div>
        </div>
        <small>
          거래대금 상위 30종목 · 직전 3~6개 구간의 평균 대비 최근 5분 거래량 또는 거래대금 2배 이상, 혹은
          체결강도 20p 이상 상승. 체결강도는 상위 5종목만 확인합니다.
        </small>
        {signals.some((x) => sort === '전체' || x.hot) ? (
          <div className="br-scroll">
            <table>
              <thead>
                <tr>
                  {['종목', '등락률', '거래량', '거래대금', '체결강도', '5분 변화'].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {signals
                  .filter((x) => sort === '전체' || x.hot)
                  .map((s) => (
                    <tr key={s.code}>
                      <td>
                        <a className="br-stock" href={'/stock-flow?code=' + s.code}>
                          {s.hot ? '● ' : ''}
                          {s.name}
                        </a>
                      </td>
                      <td>{s.rate == null ? '—' : n(s.rate, 2, true) + '%'}</td>
                      <td>{s.v == null ? '—' : n(s.v, 2) + '배'}</td>
                      <td>{s.t == null ? '—' : n(s.t, 2) + '배'}</td>
                      <td>{n(s.strength, 1)}</td>
                      <td>{n(s.d, 1, true)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>
            {frames.length
              ? '해당 조건을 충족한 종목이 없습니다.'
              : '수집된 순위가 없습니다. 거래일 09시 05분부터 5분마다 기록합니다.'}
          </p>
        )}
      </section>
      <section className="ds-card ds-stack">
        <h2>주도주 교체</h2>
        <small>
          오전은 정오까지의 누적 거래대금, 오후는 정오와 최신 상위 목록에 모두 있는 종목의 거래대금
          증가분입니다.
        </small>
        <div className="ds-grid">
          {[am?.stocks ?? [], pm].map((stocks, i) => (
            <div key={i}>
              <h3>
                {i ? '오후' : '오전'}{' '}
                <small>
                  {i
                    ? '12:00 — ' + (current && current.minute > 720 ? minuteLabel(current.minute) : '대기')
                    : am
                      ? minuteLabel(am.minute) + ' 기준'
                      : '대기'}
                </small>
              </h3>
              {stocks.slice(0, 5).map((s, j) => (
                <a key={s.code} className="br-stock ds-row" href={'/stock-flow?code=' + s.code}>
                  <strong>
                    {j + 1}　{s.name}
                  </strong>
                  <span>{n(s.turnover / 1e8, 1)}억</span>
                </a>
              ))}
              {!stocks.length && <p>{i ? '정오와 오후의 동일 종목 기록이 필요합니다.' : '오전 자료 대기'}</p>}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
export default function Monitor() {
  const [date, pick] = useState('');
  const { data, error, loading, refresh } = useTerminalData<Radar>(
    '/api/desk/radar' + (date ? '?date=' + date : ''),
    date ? 0 : 60000,
  );
  return (
    <main className="ds ds-page"><Link href="/command">위험도 · 동기화 차트 · 블랙박스 ↗</Link>
      <div className="ds-line">
        <div>
          <small>MARKET MONITOR</small>
          <h1>실시간 시장 이벤트</h1>
          <Link href="/atlas">히트맵 · 스마트머니 ↗</Link>
        </div>
        <div className="ds-options br-date">
          <input
            aria-label="관제 날짜"
            type="date"
            max={kstParts().date}
            value={date || data?.date || ''}
            onChange={(e) => pick(e.target.value)}
          />
          <button
            onClick={() => {
              pick('');
              if (!date) refresh();
            }}
          >
            최신
          </button>
        </div>
      </div>
      {error && (
        <p role="alert">
          {error} {data && '이전 조회 기록입니다.'} <button onClick={refresh}>다시 조회</button>
        </p>
      )}
      {loading && !data && <Loading />}
      {data && <Desk data={data} />}
    </main>
  );
}
