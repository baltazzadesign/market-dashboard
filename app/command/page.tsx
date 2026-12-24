'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useTerminalData } from '@/components/dashboard/useTerminalData';
import { Trace } from '@/components/suite/Trace';
import { useDevice } from '@/components/desk/Device';
import { formatNumber as n, isValidDate, kstParts, minuteLabel } from '@/lib/balta-model';
import { basis, joined, risk, phaseAt, neighbours5, blackbox, finite } from '@/lib/command';
import type { Radar } from '@/lib/radar';
import type { FuturesResponse } from '@/lib/futures-model';
import type { TerminalSnapshot } from '@/lib/terminal-model';
import { rotation, narration, type SectorFrame } from '@/lib/atlas';
const views = ['risk', 'chart', 'rotation', 'replay', 'night'];
const tabs = ['시장 위험', '차트 동기화', '자금 이동', '블랙박스', '야간선물'];
function Rotation({ date }: { date: string }) {
  const { data, error } = useTerminalData<{ frames: SectorFrame[] }>('/api/desk/atlas?date=' + date, 300000);
  const [market, select] = useState('kospi'),
    [at, move] = useState(-1),
    [play, set] = useState(false);
  const cols = useMemo(
    () => rotation((data?.frames || []).filter((x) => x.market === market)),
    [data, market],
  );
  const idx = at < 0 ? cols.length - 1 : Math.min(at, cols.length - 1),
    col = cols[idx],
    prior = cols[idx - 1];
  useEffect(() => {
    if (!play || cols.length < 3) return;
    const t = setInterval(() => move((i) => (i < 1 || i >= cols.length - 1 ? 1 : i + 1)), 1800);
    return () => clearInterval(t);
  }, [play, cols.length]);
  return (
    <section className="ds-card ds-stack">
      <div className="ds-line">
        <h2>업종 거래대금 이동</h2>
        <div className="ds-options">
          {['kospi', 'kosdaq'].map((m) => (
            <button
              key={m}
              aria-pressed={market === m}
              onClick={() => {
                select(m);
                move(-1);
              }}
            >
              {m.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      {cols.length < 2 ? (
        <small>{error || '연속된 업종 기록을 기다립니다.'}</small>
      ) : (
        <>
          <div className="ds-line">
            <strong>
              {col.from ?? '구간 누락'} → {col.time}
            </strong>
            <button onClick={() => set(!play)} disabled={cols.length < 3}>
              {play ? '정지' : '구간 재생'}
            </button>
          </div>
          <input
            aria-label="업종 시간"
            type="range"
            min={1}
            max={cols.length - 1}
            value={Math.max(idx, 1)}
            onChange={(e) => {
              set(false);
              move(+e.target.value);
            }}
          />
          {col.from && col.rows.length ? (
            col.rows.slice(0, 10).map((r) => {
              const prev =
                prior?.from && prior.time === col.from ? prior.rows.find((x) => x.code === r.code) : null;
              return (
                <div key={r.code} className="bt-rotation">
                  <strong>{r.name}</strong>
                  <div>
                    <i style={{ width: r.share + '%' }} />
                  </div>
                  <span>{n(r.share, 1)}%</span>
                  <small>{prev ? n(r.share - prev.share, 1, true) + '%p' : '—'}</small>
                </div>
              );
            })
          ) : (
            <small>연속 관측된 구간이 없습니다.</small>
          )}
        </>
      )}
      <small>
        관측 업종의 구간 거래대금 비중과 직전 구간 대비 변화입니다. 개별 자금의 이동 경로는 확인할 수
        없습니다.
      </small>
    </section>
  );
}
function BasisView({ data }: { data: FuturesResponse }) {
  const q = data.quote,
    b = basis(q);
  const [history, set] = useState<
    { key: string; stamp: string; value: number; price: number; spot: number }[]
  >([]);
  useEffect(() => {
    const b = basis(q);
    if (!q || !b || !q.eventTimeKnown) return;
    const key = q.product + q.contract_code + q.trading_date;
    const handle = requestAnimationFrame(() =>
      set((old) => {
        const before = old.filter((p) => p.key === key);
        return (before.at(-1)?.stamp ?? '') >= q.observed_at
          ? old
          : [
              ...before.slice(-89),
              { key, stamp: q.observed_at, value: b.spread, price: q.price, spot: b.spot },
            ];
      }),
    );
    return () => cancelAnimationFrame(handle);
  }, [q]);
  const prev = history.at(history.at(-1)?.stamp === q?.observed_at ? -2 : -1);
  const compare =
    q &&
    prev &&
    q.eventTimeKnown &&
    q.observed_at > prev.stamp &&
    prev.key === q.product + q.contract_code + q.trading_date &&
    Date.parse(q.observed_at) - Date.parse(prev.stamp) <= 180000
      ? prev
      : null;
  return (
    <section className="ds-card ds-stack">
      <div className="ds-line">
        <h2>{data.product === 'kospi200' ? 'KOSPI200' : 'KOSDAQ150'} 선물</h2>
        <small>
          {data.live ? '실시간' : '최근 기록'} · {q?.contract_code}
        </small>
      </div>
      {q ? (
        <>
          <div className="ds-line">
            <strong className="ds-regime">{n(q.price, 2)}</strong>
            <span>{q.rate == null ? '—' : n(q.rate, 2, true) + '%'}</span>
          </div>
          <small>
            {kstParts(new Date(q.observed_at)).date} {kstParts(new Date(q.observed_at)).clock} ·{' '}
            {q.eventTimeKnown ? '체결' : '조회'} 기준
          </small>
          {b ? (
            <>
              <div className="bt-metrics">
                {[
                  ['베이시스', n(b.spread, 2, true) + 'p'],
                  ['현물 환산', n(b.spot, 2)],
                  ['현물 대비', n(b.premium, 3, true) + '%'],
                  ['KIS 괴리율', q.divergence == null ? '—' : n(q.divergence, 2, true) + '%'],
                ].map(([label, v]) => (
                  <div key={label}>
                    <small>{label}</small>
                    <b>{v}</b>
                  </div>
                ))}
              </div>
              <small>현물 환산값은 선물가에서 KIS 시장 베이시스를 뺀 값입니다.</small>
              {compare ? (
                <p>
                  직전 관측 대비 베이시스 {n(b.spread - compare.value, 2, true)}p · 선물{' '}
                  {n(q.price - compare.price, 2, true)}p / 현물 {n(b.spot - compare.spot, 2, true)}p
                </p>
              ) : (
                <small>연속 주간 체결 수신 시 간격 변화를 표시합니다.</small>
              )}
            </>
          ) : (
            <small>
              {q.session === 'NIGHT' ? '야간에는 동시점 현물 비교를 중지합니다.' : '공식 베이시스 미수신'}
            </small>
          )}
        </>
      ) : (
        <small>시세 대기</small>
      )}
      {data.warnings.slice(0, 2).map((w) => (
        <small key={w}>{w}</small>
      ))}
    </section>
  );
}
function Charts({
  radar,
  futures,
  product,
}: {
  radar: Radar;
  futures?: FuturesResponse | null;
  product: string;
}) {
  const [at, move] = useState(-1);
  const points = useMemo(() => joined(radar.rows, futures?.candles ?? []), [radar, futures]);
  const cursor = at < 0 ? points.length - 1 : Math.min(at, points.length - 1);
  if (!points.length) return <p>정규장 기록 대기</p>;
  return (
    <section className="ds-stack">
      <div className="ds-line">
        <strong>{points[cursor].time} · 정규장</strong>
        <button onClick={() => move(-1)}>최신 시점</button>
      </div>
      <input
        aria-label="공통 차트 시각"
        type="range"
        min={0}
        max={points.length - 1}
        value={cursor}
        onChange={(e) => move(+e.target.value)}
      />
      <div className="ds-grid">
        {([product === 'kospi200' ? 'kospi' : 'kosdaq', 'future', 'foreign', 'breadth'] as const).map((k) => (
          <div key={k} className="ds-card">
            <Trace
              title={
                {
                  kospi: 'KOSPI 종합',
                  kosdaq: 'KOSDAQ 종합',
                  future: product.toUpperCase() + ' 선물',
                  foreign: '외국인 누적 · 억원',
                  breadth: '상승 종목 비율 · %',
                }[k]
              }
              labels={points.map((p) => p.time)}
              values={points.map((p) => p[k])}
              cursor={cursor}
              onMove={move}
              scope={radar.date + product + k}
              draw
            />
          </div>
        ))}
      </div>
      <small>
        종합지수와 선물의 방향 비교용입니다. 같은 날 같은 분의 확정 선물만 표시하며 베이시스 계산에는
        종합지수를 사용하지 않습니다.
      </small>
    </section>
  );
}
function Risk({
  radar,
  futures,
  snapshot,
}: {
  radar: Radar;
  futures?: FuturesResponse | null;
  snapshot?: TerminalSnapshot | null;
}) {
  const rows = radar.rows,
    last = rows.at(-1),
    t = kstParts();
  const aged =
    radar.phase === '장중' &&
    (!last || radar.date !== t.date || t.minute - last.minute > 3 || last.minute > t.minute);
  const points = useMemo(() => joined(rows, futures?.candles ?? []), [rows, futures]);
  const a = points.find((p) => p.minute === (last?.minute ?? 0) - 6)?.future,
    b = points.find((p) => p.minute === (last?.minute ?? 0) - 1)?.future;
  const fx = snapshot?.indicators.find((x) => x.code === 'fx');
  const fxTime = fx?.asOf && Number.isFinite(Date.parse(fx.asOf)) ? kstParts(new Date(fx.asOf)) : null;
  const check = risk(
    rows,
    radar.phase === '장중' &&
      fx &&
      fxTime &&
      fxTime.date === t.date &&
      t.minute >= fxTime.minute &&
      t.minute - fxTime.minute < 6
      ? fx.rate
      : null,
    a && b ? (b / a - 1) * 100 : null,
  );
  const context = aged ? null : neighbours5(rows),
    score = aged ? null : check.score;
  return (
    <section className="ds-card ds-stack">
      <div className="ds-line">
        <h2>시장 위험도</h2>
        <small>
          {last?.time} · 자료 충족 {check.coverage}%
        </small>
      </div>
      <div className="ds-regime" aria-live="polite" key={score}>
        {score == null ? '판정 보류' : score + ' / 100'}{' '}
        <span>
          {aged
            ? '기록 지연'
            : score == null
              ? '자료 부족'
              : score >= 70
                ? '높음'
                : score >= 40
                  ? '주의'
                  : '낮음'}
        </span>
      </div>
      <div className="bt-meter">
        <i style={{ width: (score ?? 0) + '%' }} />
      </div>
      <div className="bt-metrics">
        {check.factors.map((x) => (
          <div key={x.label}>
            <small>{x.label}</small>
            <b>{finite(x.value) ? n(x.value, 2, true) + x.unit : '—'}</b>
          </div>
        ))}
      </div>
      <details>
        <summary>위험도 산식</summary>
        <p>
          5분간 상승 비율 하락 8%p와 외인 순매수 둔화 500억에 각각 20점, 상승 종목 비율 15% 이하 20점, 선물
          0.8% 하락과 코스피 변동폭 1%에 각각 15점, 환율 1.5% 상승에 10점입니다. 각 항목은 선형 환산하며 관측
          배점 60점 미만, 시장폭 누락, 장중 지연 시 보류합니다. 손실 확률을 뜻하지 않습니다.
        </p>
      </details>
      <h3>AI 시장 해설 · 유사 구간 분석</h3>
      <p>{aged ? '시장 기록이 늦어 분석을 중지했습니다.' : narration(rows)}</p>
      <small>
        {context
          ? '해당 거래일에 가장 비슷했던 ' +
            context.count +
            '개 구간에서 이후 5분간 코스피는 평균 ' +
            n(context.mean, 2, true) +
            '%, 상승 ' +
            context.up +
            '회였습니다.'
          : '비교 가능한 과거 구간이 3개 이상일 때 유사 구간 결과를 표시합니다.'}{' '}
        지수·시장폭·수급의 최근접 이웃 분석입니다.
      </small>
    </section>
  );
}
function Board({ radar, tab, product }: { radar: Radar; tab: string; product: string }) {
  const night = tab === '야간선물',
    enabled = night || tab === '차트 동기화' || tab === '시장 위험';
  const path = enabled
    ? '/api/market/futures?product=' + product + '&session=' + (night ? 'NIGHT' : 'DAY') + '&range=1D'
    : null;
  const f = useTerminalData<FuturesResponse>(path, night || radar.phase === '장중' ? 30000 : 300000);
  const fx = useTerminalData<TerminalSnapshot>(
    tab === '시장 위험' && radar.phase === '장중' ? '/api/market/terminal' : null,
    300000,
  );
  const list = useMemo(() => blackbox(radar.rows, radar.frames), [radar]);
  const [term, filter] = useState('');
  if (tab === '자금 이동') return <Rotation date={radar.date} />;
  if (tab === '블랙박스')
    return (
      <section className="ds-card ds-stack">
        <h2>시장 블랙박스 · {list.length}건</h2>
        <input
          type="search"
          placeholder="외국인, 급변, 시장폭 등"
          aria-label="이벤트 검색"
          value={term}
          onChange={(e) => filter(e.target.value)}
        />
        {list
          .filter((e) => (e.label + e.message).includes(term.trim()))
          .map((e, i) => (
            <Link key={i} className="ds-row" href={'/replay?date=' + radar.date + '&minute=' + e.minute}>
              <b>
                {minuteLabel(e.minute)}　{e.label}
              </b>
              <span>{e.message} ↗</span>
            </Link>
          ))}
        {!list.length && <small>현재 기록에서 감지된 이벤트가 없습니다.</small>}
      </section>
    );
  return (
    <>
      {f.error && (
        <small>
          {f.error} <button onClick={f.refresh}>재시도</button>
        </small>
      )}
      {tab === '차트 동기화' ? (
        <Charts radar={radar} futures={f.data} product={product} />
      ) : (
        <div className={night ? 'ds-stack' : 'ds-columns'}>
          {!night && (
            <Risk radar={radar} futures={f.error ? null : f.data} snapshot={fx.error ? null : fx.data} />
          )}
          <div className="ds-stack">
            {!f.error && (f.data ? <BasisView data={f.data} /> : <small>선물 데이터 확인 중</small>)}
            {night && f.data && <Night data={f.data} />}
            {!night && (
              <section className="ds-card ds-stack">
                <h2>최근 이상 징후</h2>
                {list.slice(0, 4).map((e, i) => (
                  <Link key={i} href={'/replay?date=' + radar.date + '&minute=' + e.minute}>
                    {minuteLabel(e.minute)}　{e.label} · {e.message}
                  </Link>
                ))}
                {!list.length && <small>이벤트 대기</small>}
              </section>
            )}
          </div>
        </div>
      )}
    </>
  );
}
function Night({ data }: { data: FuturesResponse }) {
  const [i, pick] = useState(-1),
    bars = data.candles;
  return (
    <section className="ds-card">
      <Trace
        scope={'night.' + data.product + data.tradingDate}
        draw
        values={bars.map((b) => (b.partial ? null : b.close))}
        labels={bars.map((b) => b.time)}
        cursor={i < 0 ? bars.length - 1 : Math.min(i, bars.length - 1)}
        onMove={pick}
        title="야간 선물 확정 분봉"
      />
    </section>
  );
}
export default function Command() {
  const ref = useRef<HTMLElement>(null);
  const [selected, set] = useState('자동'),
    [date, day] = useState(''),
    [clock, tick] = useState(''),
    [full, expand] = useState(false);
  const [product, choose] = useDevice('command.product', 'kospi200');
  useEffect(() => {
    const update = () => {
      const t = kstParts();
      tick(phaseAt(t.date, t.minute));
    };
    const start = requestAnimationFrame(() => {
      update();
      const params = new URLSearchParams(location.search);
      const view = tabs[views.indexOf(params.get('view') ?? '')];
      const date = params.get('date') ?? '';
      if (view) set(view);
      if ((!view || view === '블랙박스') && isValidDate(date)) day(date);
    });
    const timer = setInterval(update, 30000);
    const exit = (e: KeyboardEvent) => {
      if (e.key === 'Escape') expand(false);
    };
    window.addEventListener('keydown', exit);
    return () => {
      cancelAnimationFrame(start);
      window.removeEventListener('keydown', exit);
      clearInterval(timer);
    };
  }, []);
  const tab =
    selected !== '자동'
      ? selected
      : date
        ? '블랙박스'
        : clock === '야간선물'
          ? clock
          : clock === '장마감' || clock === '휴장'
            ? '블랙박스'
            : clock === '장전'
              ? '장전'
              : '시장 위험';
  const radar = useTerminalData<Radar>(
    '/api/desk/radar' + (date ? '?date=' + date : ''),
    date ? 0 : clock === '장중' ? 60000 : 300000,
  );
  return (
    <main ref={ref} className={'ds ds-page bt-page ' + (full ? 'bt-full' : '')}>
      <header className="ds-line">
        <div>
          <small>BALTA　/　COMMAND</small>
          <h1>시장 위험도 · 동기화 차트</h1>
        </div>
        <div className="ds-options">
          <button onClick={() => expand(!full)}>{full ? '전체 화면 닫기' : '전체 화면'}</button>
          <button
            onClick={() => {
              const url = new URL('/command', location.origin);
              const view = views[tabs.indexOf(selected)];
              if (view) url.searchParams.set('view', view);
              if (date) url.searchParams.set('date', date);
              window.open(url.href, '_blank', 'popup,width=1280,height=840,noopener');
            }}
          >
            새 창 ↗
          </button>
          <Link href="/events">경제 일정</Link>
        </div>
      </header>
      <div className="ds-line">
        <div className="ds-options">
          {['자동', ...tabs].map((t) => (
            <button
              key={t}
              aria-pressed={selected === t}
              onClick={() => {
                if (t !== '블랙박스') day('');
                set(t);
              }}
            >
              {t === '자동' ? '자동 · ' + clock : t}
            </button>
          ))}
        </div>
        <div className="ds-options">
          <select aria-label="선물 상품" value={product} onChange={(e) => choose(e.target.value)}>
            <option value="kospi200">KOSPI200</option>
            <option value="kosdaq150">KOSDAQ150</option>
          </select>
        </div>
      </div>
      {tab === '장전' ? (
        <section className="ds-card ds-stack">
          <h2>장전 체크</h2>
          <Link href="/premarket">장전 시세와 주요 일정 ↗</Link>
          <Link href="/smart-money">전일 스마트머니 확인 ↗</Link>
        </section>
      ) : null}
      {tab === '블랙박스' && (
        <div className="ds-options">
          <input type="date" aria-label="복기 날짜" value={date} onChange={(e) => day(e.target.value)} />
          <button onClick={() => day('')}>최신 기록</button>
        </div>
      )}
      <small>
        {radar.data?.date} · {radar.data?.phase}　{radar.data?.warning}
      </small>
      {radar.error ? (
        <p role="alert">
          {radar.error} <button onClick={radar.refresh}>재시도</button>
        </p>
      ) : radar.data ? (
        <Board
          key={tab + product + radar.data.date}
          radar={radar.data}
          tab={tab === '장전' ? '블랙박스' : tab}
          product={product}
        />
      ) : (
        <p>시장 기록 조회 중…</p>
      )}
    </main>
  );
}
