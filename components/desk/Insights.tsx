'use client';
import {Thermometer} from '../visual/Market';
import {mapSectors} from '@/lib/sector-map-model'
import type {Sector} from '@/lib/market-research'
import type { RankingResponse } from '@/lib/investor-ranking';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Folders } from './Settings';
import { WatchNews } from './Return';
import { useDesk, useWatch } from './Personal';
import { useTerminalData } from '../dashboard/useTerminalData';
import { minuteLabel, formatNumber as n, type MarketRow, type MarketEvent } from '@/lib/balta-model';
import { pulseSeries, contributions, transitions } from '@/lib/desk';
import type { MarketPulse, PulseSectorSnapshot } from '@/lib/market-pulse';
import { selectMarketRows } from '@/lib/market-flow-selection';
import type { Quote } from '@/lib/terminal-model';
import type { Bar } from '@/lib/intraday';
export function Trace({ values }: { values: number[] }) {
  if (values.length < 2) return <small>추이 대기</small>;
  const min = Math.min(...values),
    span = Math.max(...values) - min;
  return (
    <svg
      className="ds-trace"
      preserveAspectRatio="none"
      viewBox="0 0 132 38"
      aria-label={'시작 ' + n(values[0]) + ' · 최근 ' + n(values.at(-1))}
    >
      <polyline
        points={values
          .map((v, i) => (132 * i) / (values.length - 1) + ',' + (span ? 35 - ((v - min) / span) * 32 : 19))
          .join(' ')}
        fill="none"
        stroke="currentColor"
        vectorEffect="non-scaling-stroke"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}
export function PulseHistory({
  rows,
  pulse,
  snapshot,
}: {
  rows: MarketRow[];
  pulse: MarketPulse;
  snapshot?: PulseSectorSnapshot | null;
}) {
  const series = useMemo(() => pulseSeries(rows, pulse.market, snapshot), [rows, pulse.market, snapshot]);
  const at = series.at(-1)?.minute ?? 0,
    prior = series.find((x) => x.minute === at - 5)?.pulse;
  const scores = series.flatMap((x) => (x.pulse.score === null ? [] : [x.pulse.score]));
  const delta = prior?.score != null && pulse.score != null ? pulse.score - prior.score : null;
  const before = prior ? contributions(prior) : [];
  const drivers = contributions(pulse)
    .flatMap((f, i) => {
      const old = before[i]?.points;
      if (f.points == null || old == null) return [];
      return [{ name: f.name, delta: f.points - old }];
    })
    .filter((x) => Math.abs(x.delta) >= 0.1)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 2);

  return (
    <div className="ds ds-stack ds-history">
      <div className="ds-line">
        <div>
          <small>5분 전 대비</small>
          <h2 className={delta ? (delta > 0 ? 'positive' : 'negative') : ''}>
            {delta == null ? '비교 대기' : n(delta, 0, true) + '점'}
          </h2>
        </div>
        <div>
          <small>최근 30분</small>
          <Trace
            values={series
              .filter((x) => x.minute >= at - 30)
              .flatMap((x) => (x.pulse.score === null ? [] : [x.pulse.score]))}
          />
        </div>
        <div>
          <small>당일 최고 / 최저</small>
          <h2>{scores.length ? Math.max(...scores) + ' / ' + Math.min(...scores) : '—'}</h2>
        </div>
      </div>
      <Thermometer rows={rows} series={series} pulse={pulse}/>
      {drivers.length > 0 && (
        <small>
          5분 기여도 변화　{drivers.map((x) => x.name + ' ' + n(x.delta, 1, true) + '점').join(' · ')}
        </small>
      )}
      <details>
        <summary>점수에 영향을 준 요인</summary>
        <div className="ds-row">
          <small>기준 50점</small>
          <small>현재 기여도　/　5분 변화</small>
        </div>
        {contributions(pulse).map(({ name, points }, i) => {
          const prev = before[i]?.points;
          return (
            <div key={name} className="ds-row">
              <span>{name}</span>
              <b>
                {points == null ? '—' : n(points, 1, true)}　/　
                {prev == null || points == null ? '—' : n(points - prev, 1, true)}
              </b>
            </div>
          );
        })}
        <small>
          정규장 수집 기록으로 재계산합니다. 당시 확인할 수 없는 섹터는 제외하고 가용 항목의 가중치를
          재조정하므로 실제 당시 표시값과 다를 수 있습니다.
        </small>
      </details>
    </div>
  );
}
export function Context({
  rows,
  pulse,
  snapshot,
}: {
  rows: MarketRow[];
  pulse: MarketPulse;
  snapshot: PulseSectorSnapshot | null;
}) {

  const recent = selectMarketRows(rows.slice(-1), pulse.market ?? 'combined').at(-1);
  return (
    <div className="ds ds-card ds-stack">
      <div className="ds-line">
        <h2>오늘의 시장</h2>
        <Link href="/pulse">Market Pulse ↗</Link>
      </div>
      <div>
        <div className="ds-regime" key={pulse.regime}>
          {pulse.regime} <span>{pulse.score ?? '—'}</span>
        </div>
        <p>{pulse.reasons[0]}</p>
        {recent && (
          <small>
            {recent.time} · 외인 {n(recent.foreignFlow, 0, true)}억　기관 {n(recent.instFlow, 0, true)}
            억　상승 {n(recent.up)}개　하락 {n(recent.down)}개
          </small>
        )}
      </div>
      <PulseHistory rows={rows} pulse={pulse} snapshot={snapshot} />
    </div>
  );
}

export function MarketEvents({events}: {events: MarketEvent[]}) {
  const [more, show] = useState(false);
  const list = useMemo(() => [...events].sort((a, b) => b.minute - a.minute), [events]);
  return (
    <div className="ds ds-card ds-stack ds-activity">
      <div className="ds-line">
        <h2>시장 이벤트 <small>전체 시장</small></h2>
        {list.length > 4 && (
          <button onClick={() => show(!more)}>{more ? '접기' : '전체 ' + list.length}</button>
        )}
      </div>
      {!list.length && <p>기록된 시장 이벤트가 없습니다.</p>}
      <div className="ds-log">
        {list.slice(0, more ? list.length : 4).map((x, i) => (
          <Link key={x.id + i} className="ds-row" href={'/replay?date=' + x.date + '&minute=' + x.minute}>
            <time dateTime={x.time}>{x.time}</time>
            <b>{x.label}</b>
            <span>{x.message} ↗</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
type Tape = { code: string; bars: Bar[] };
export function Watch() {
  const { rows: all, error } = useWatch(),
    { options } = useDesk(),
    [filter, change] = useState('');
  const group = options.groups.find((g) => g.name === filter);
  const rows = group ? all.filter((x) => group.codes.includes(x.code)) : all,
    [page, go] = useState(0),
    start = Math.min(page * 5, Math.floor(Math.max(0, rows.length - 1) / 5) * 5);
  const subset = rows.slice(start, start + 5);
  const directions=useTerminalData<{items:{code:string;f:number;i:number;estimate:boolean;date:string;time:string}[]}>(
    subset.length?'/api/desk/quotes?view=direction&codes='+subset.map(x=>x.code).join(','):null,120000
  );
  const feed = useTerminalData<{ items: Tape[] }>(
    subset.length ? '/api/desk/quotes?codes=' + subset.map((x) => x.code).join(',') : null,
    120000,
  );
  return (
    <div className="ds ds-card ds-stack">
      <div className="ds-line">
        <h2>관심 종목</h2>
        <div className="ds-options">
          {rows.length > 5 && (
            <>
              <button aria-label="이전 종목" disabled={!start} onClick={() => go(page - 1)}>
                ‹
              </button>
              <button aria-label="다음 종목" disabled={start + 5 >= rows.length} onClick={() => go(page + 1)}>
                ›
              </button>
            </>
          )}
          <Link href="/mypage#watchlist">목록 편집 ↗</Link>
        </div>
      </div>
      <Folders
        rows={all}
        filter={filter}
        onFilter={(v) => {
          change(v);
          go(0);
        }}
      />
      <WatchNews
        items={subset.flatMap((s) => {
          const bars = feed.data?.items.find((t) => t.code === s.code)?.bars ?? [],
            b = bars.at(-1);
          if (!b) return [];
          const old = bars.slice(-16, -1),
            avg = old.reduce((sum, r) => sum + r.volume, 0) / 15;
          return [
            {
              ...s,
              close: b.close,
              time: minuteLabel(b.minute),
              ratio: old.length === 15 && avg > 0 && b.minute - old[0].minute === 15 ? b.volume / avg : null,
            },
          ];
        })}
      />
      {!rows.length ? (
        <p>
          {error ||
            (group ? '이 폴더에는 종목이 없습니다.' : '관심 종목을 추가하면 장중 분봉과 가격이 표시됩니다.')}
        </p>
      ) : (
        <div className="ds-quotes">
          {subset.map((s) => {
            const flow=directions.data?.items.find(x=>x.code===s.code);
            const bars = feed.data?.items.find((t) => t.code === s.code)?.bars ?? [],
              b = bars.at(-1);
            return (
              <Link data-stock-code={s.code} href={'/stock-flow?code=' + s.code} key={s.code} className="ds-row">
                <strong>
                  {s.name} <small>{s.code}</small>
                  <small className="bt-watch-sign" title={flow?flow.date+' '+flow.time+' 조회 · 외인 '+n(flow.f,0,true)+'주 / 기관 '+n(flow.i,0,true)+'주':'수급 자료 없음'}>
                    {flow?<>{flow.estimate?'추정':'일별'} {(['f','i'] as const).map(k=><span key={k} style={{color:flow[k]>0?'var(--up)':flow[k]<0?'var(--down)':'inherit'}}>{k==='f'?'외인':'기관'}{flow[k]>0?'↑':flow[k]<0?'↓':'–'} </span>)}</>:'수급 대기'}
                  </small>
                </strong>
                <span className="bt-watch-trace" style={{color:!b||b.close===bars[0]?.close?'var(--muted)':b.close>bars[0].close?'var(--up)':'var(--down)'}}><Trace values={bars.map((b) => b.close)} /></span>
                <span>
                  {b ? <><b>{n(b.close)}원</b><small>{minuteLabel(b.minute)}</small></> : feed.loading ? '조회 중' : '분봉 대기'}
                </span>
              </Link>
            );
          })}
        </div>
      )}
      {rows.length > 0 && <small>{feed.error || '정규장 분봉 · 수량 기준 ↑ 순매수 ↓ 순매도 · 장중 추정, 2분마다 조회'}</small>}
    </div>
  );
}
export function Heat({ snapshot, stocks }: { snapshot: PulseSectorSnapshot | null; stocks: Quote[] }) {
  const [view, switchTo] = useState('업종'),
    stock = view === '순위 종목';
  const investor = view === '외인 수급' ? 'foreign' : view === '기관 수급' ? 'institution' : null;
  const feed = useTerminalData<RankingResponse>(
    investor ? '/api/market/investor-ranking?market=all&investor=' + investor : null,
    300000,
  );
  const group = feed.data?.group;
  const sectors = mapSectors((snapshot?.sectors ?? []) as Sector[])
    .filter((x) => x.industry && Number.isFinite(x.change))
    .map(x=>({...x,change:x.change!,turnoverRaw:x.turnoverRaw??0}))
    .sort((a, b) => b.turnoverRaw - a.turnoverRaw)
    .slice(0, 16);
  const items = investor
    ? [...(group?.buy.slice(0, 8) ?? []), ...(group?.sell.slice(0, 8) ?? [])].map((x) => ({
        label: x.name,
        value: x.net,
        amount: Math.abs(x.net),
        url: '/stock-flow?code=' + x.code,
      }))
    : stock
      ? stocks
          .filter((t) => t.rate != null)
          .map((t) => ({
            label: t.name,
            value: t.rate!,
            amount: t.volume ?? 0,
            url: '/stock-flow?code=' + t.code,
          }))
      : sectors.map((s) => ({
          market:s.sources.map(k=>k.toUpperCase()).join("·"),
          label: s.name,
          value: s.change,
          amount: s.turnoverRaw ?? 0,
          url: '/research',
        }));
  const total=items.reduce((sum,x)=>sum+x.amount,0);
  const max = Math.max(1, ...items.map((t) => t.amount));
  return (
    <div className="ds ds-stack ds-card">
      <div className="ds-line">
        <h2>시장 지도</h2><Link href="/atlas">히트맵과 업종 순환 ↗</Link>
        <div className="ds-options">
          {['업종', '순위 종목', '외인 수급', '기관 수급'].map((label) => (
            <button key={label} aria-pressed={label === view} onClick={() => switchTo(label)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {investor ? (
        <small>
          {feed.data?.date} · 순매수 상위 8개와 순매도 상위 8개 · 절대 금액이 클수록 넓고 진하게 표시됩니다.
        </small>
      ) : (
        <small>
          {stock ? '현재 순위 종목 · 거래량' : '상위 업종 · 거래대금 ' + (snapshot?.time ?? '')}에 따라 면적이
          달라집니다. 색의 농도는 등락률입니다.{!stock&&" 비중은 표시된 업종 거래대금 합계 기준입니다."}
        </small>
      )}
      {items.length ? (
        <div className="ds-heat">
          {items.map((t, i) => (
            <Link
              key={i}
              href={t.url}
              style={{
                flexGrow: 1 + 4 * Math.sqrt(Math.max(0, t.amount) / max),
                background:
                  'color-mix(in srgb, ' +
                  (t.value > 0 ? 'var(--up)' : t.value < 0 ? 'var(--down)' : 'var(--muted)') +
                  ' ' +
                  Math.min(70, 10 + Math.abs(t.value) * (investor ? 60 / max : 11)) +
                  '%, var(--surface))',
              }}
            >
              {'market' in t&&typeof t.market==='string'&&<small className="bt-exchange">{t.market}</small>}
              {t.label}
              <b>
                {n(t.value, 2, true)}
                {investor ? '억' : '%'}
              </b>
              {'market' in t&&<small className="bt-share">비중 {total&&t.amount?n(t.amount/total*100,1)+'%':'—'}</small>}
            </Link>
          ))}
        </div>
      ) : (
        <p>
          {investor
            ? feed.error || (feed.loading ? '매매 순위 조회 중…' : '현재 수급 순위가 없습니다.')
            : stock
              ? '종목 순위 카드에서 시세가 들어오면 표시됩니다.'
              : '업종 자료 수신 대기'}
        </p>
      )}
    </div>
  );
}
