'use client';
import { useChoice, isFlag } from '../desk/Device';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatNumber as n } from '@/lib/balta-model';
import {
  FUTURE_PRODUCTS,
  type FutureProduct,
  type FuturesResponse,
  type FutureRange,
  type FutureSeries,
} from '@/lib/futures-model';
import { groupMinutes, type Minutes, type Viewport } from '@/lib/futures-chart';
import type { SessionMode } from '@/lib/futures-session';
import { useTerminalData } from './useTerminalData';
import { FuturesPlot } from './FuturesPlot';
import { Icon } from './Icon';
import { Modal } from './Modal';
import s from './FuturesChart.module.css';

const ranges: FutureRange[] = ['1D', '1W', '1M', '3M', '1Y'];
const modes: Record<SessionMode, string> = { DAY: '주간', NIGHT: '야간', ALL: '통합' };
const dateTime = (stamp: string) =>
  new Date(stamp).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

export function FuturesPriceChart({
  product,
  initialMode = 'DAY',
}: {
  product: FutureProduct;
  initialMode?: SessionMode;
}) {
  const [mode, setMode] = useState<SessionMode>(initialMode);
  const [range, setRange] = useChoice<FutureRange>('futures.'+product+'.range','1D',v=>ranges.includes(v));
  const [series, setSeries] = useChoice<FutureSeries>('futures.'+product+'.series','current',v=>v==='current'||v==='continuous');
  const [line, setLine] = useChoice<boolean>('futures.'+product+'.line',false,isFlag),
    [expanded, setExpanded] = useState(false);
  const [minutes, setMinutes] = useChoice<Minutes>('futures.'+product+'.minutes',5,v=>[1,3,5,15].includes(v));
  const [view, setView] = useState<Viewport & { key?: string }>({});
  const url = '/api/market/futures?' + new URLSearchParams({ product, session: mode, range, series });
  const key = url + '#' + minutes;
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!box.current || !('IntersectionObserver' in window)) {setVisible(true);return;}
    const observer = new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting),{rootMargin:'180px'});
    observer.observe(box.current);
    return ()=>observer.disconnect();
  },[]);
  const feed = useTerminalData<FuturesResponse>(url, 10000, visible || expanded),
    data = feed.data,
    q = data?.quote;
  const intraday = range === '1D';
  const bars = useMemo(
    () => (intraday ? groupMinutes(data?.candles ?? [], minutes) : (data?.candles ?? [])),
    [data, intraday, minutes],
  );
  const name = FUTURE_PRODUCTS[product];
  const status = feed.error
    ? data ? '이전 수신 자료' : '조회 실패'
    : !data
      ? feed.loading
        ? '조회 중'
        : '조회 실패'
      : data.status === 'CLOSED'
        ? '장 마감'
        : data.live
          ? modes[data.status] + ' 실시간'
          : mode !== 'ALL' && mode !== data.status
            ? modes[mode] + ' 종료'
            : modes[data.status] + ' · 수신 확인 중';
  const chart = (wide: boolean) => (
    <div className={s.chart} data-wide={wide}>
      <div className={s.heading}>
        {!wide && <span>{name}</span>}
        <span role="status" className={data?.live && !feed.error ? s.live : ''}>
          {status}
        </span>
        <select
          aria-label="선물 이력 기준"
          value={series}
          onChange={(e) => setSeries(e.target.value as FutureSeries)}
        >
          <option value="current">현재월물</option>
          <option value="continuous">수집 연속선물</option>
        </select>
      </div>
      <div className={s.quote}>
        <strong>{n(q?.price, 2)}</strong>
        {q?.rate != null && (
          <b className={q.rate >= 0 ? 'positive' : 'negative'}>
            {n(q.change, 2, true)} ({n(q.rate, 2, true)}%)
          </b>
        )}
        <span>{data?.contract && `${data.contract.contract_code} · 만기 ${data.contract.expiry}`}</span>
      </div>
      {q && (
        <div className={s.observed}>
          {modes[q.session]} {q.eventTimeKnown ? '체결' : 'REST 조회'} {dateTime(q.observed_at)} KST
          {q.contract_code !== data?.contract?.contract_code ? ` · ${q.contract_code} 마지막 수신` : ''}
          {!q.eventTimeKnown ? ' · 체결 시각 미제공' : ''}
        </div>
      )}
      <div className={s.tools}>
        <div className={s.group} role="group" aria-label="선물 세션">
          {(Object.keys(modes) as SessionMode[]).map((v) => (
            <button key={v} aria-pressed={mode === v} onClick={() => setMode(v)}>
              {modes[v]}
            </button>
          ))}
        </div>
        <div className={s.group} role="group" aria-label="선물 기간">
          {ranges.map((v) => (
            <button key={v} aria-pressed={range === v} onClick={() => setRange(v)}>
              {v}
            </button>
          ))}
        </div>
        <div className={s.group} role="group" aria-label="선물 분봉">
          {intraday ? (
            ([1, 3, 5, 15] as const).map((v) => (
              <button key={v} aria-pressed={minutes === v} onClick={() => setMinutes(v)}>
                {v}분
              </button>
            ))
          ) : (
            <span>{mode === 'ALL' ? '세션별 일봉' : '일봉'}</span>
          )}
        </div>
        <div className={s.actions}>
          <select
            aria-label="선물 차트 표시 방식"
            value={line ? 'line' : 'candle'}
            onChange={(e) => setLine(e.target.value === 'line')}
          >
            <option value="candle">캔들</option>
            <option value="line">라인</option>
          </select>
          {!wide && (
            <button aria-label="선물 차트 확대" onClick={() => setExpanded(true)}>
              <Icon name="expand" size={18} />
            </button>
          )}
        </div>
      </div>
      {feed.error && (
        <div className={s.warning} role="alert">
          {feed.error} {data ? '마지막 조회 기록을 표시합니다.' : ''}
          <button onClick={feed.refresh}>다시 조회</button>
        </div>
      )}
      {!bars.length ? (
        <div className={s.empty} role="status">
          {feed.loading
            ? '선물 시세 조회 중…'
            : feed.error
              ? '선물 데이터를 조회하지 못했습니다.'
              : '아직 표시할 선물 기록이 없습니다.'}
        </div>
      ) : (
        <FuturesPlot
          key={key}
          bars={bars}
          line={line}
          intraday={intraday}
          view={view.key === key ? view : intraday ? {} : { count: Infinity }}
          change={(v) => setView({ ...v, key })}
        />
      )}
      {mode === 'NIGHT' && data?.status !== 'NIGHT' && data?.nightEnd && (
        <p className={s.observed}>
          최근 야간장 종료 {dateTime(data.nightEnd)} ·{' '}
          {q ? '마지막 관측가 ' + n(q.price, 2) : '수신 기록 없음'}
        </p>
      )}
      <details className={s.notes}>
        <summary>시세 상세 · 미결제약정 · 베이시스</summary>
        <dl className={s.metrics}>
          {[
            ['시가', q?.open],
            ['고가', q?.high],
            ['저가', q?.low],
            ['거래량', q?.volume],
            ['거래대금', q?.turnover],
            ['미결제약정', q?.openInterest],
            ['Basis (KIS)', q?.basis],
            ['괴리율', q?.divergence],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <dt>{label}</dt>
              <dd>
                {n(
                  value as number | null | undefined,
                  label === '거래량' || label === '미결제약정' || label === '거래대금' ? 0 : 2,
                )}
                {label === '괴리율' && value != null ? '%' : ''}
              </dd>
            </div>
          ))}
        </dl>
      </details>
      {data && (
        <details className={s.notes}>
          <summary>데이터 안내{data.warnings.length ? ' · ' + data.warnings.length : ''}</summary>
          <p>
            {data.caption}
            {intraday
              ? ` → ${minutes}분봉 · 봉의 첫 관측 시각 기준 · 수집 공백·세션·월물 변경은 같은 시간 구간 안에서도 봉을 분리하며, 가까운 경계의 점선은 간략 표시합니다.`
              : ''}
          </p>
          <p>
            금색 가격표는 선택한 봉 또는 화면 오른쪽 끝 봉의 종가입니다. 보라색 배경은 야간 세션입니다. 고점과
            저점은 화면에 보이는 봉을 기준으로 표시합니다.
          </p>
          {data.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </details>
      )}
    </div>
  );
  return (
    <div ref={box} className={s.root}>
      {chart(false)}
      <Modal open={expanded} onClose={() => setExpanded(false)} title={name} className={s.modal} wide>
        {expanded && chart(true)}
      </Modal>
    </div>
  );
}
