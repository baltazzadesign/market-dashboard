'use client';
import {LiveMoney} from '../suite/LiveMoney';
import {MoneyDetail} from './MoneyDetail';
import Link from 'next/link';
import {useWatch} from './Personal'
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Modal } from '../dashboard/Modal';
import { useTerminalData } from '../dashboard/useTerminalData';
import type { StockFlowResponse, StockFlowRow } from '@/lib/stock-flow-model';
import { formatNumber as n } from '@/lib/balta-model';
import type { Ticket } from '@/lib/desk';
export function Positions({
  rows,
  code,
  expanded = false,
}: {
  rows: StockFlowRow[];
  code: string;
  expanded?: boolean;
}) {
  const [show, toggle] = useState(expanded);
  const feed = useTerminalData<{ items: Ticket[] }>(show ? '/api/desk?view=journal' : null, 0);
  const data = (feed.data?.items || []).filter((t) => t.code === code);
  const marks = data
    .flatMap((t) => [
      { day: t.date, side: '매수', value: t.entry },
      ...(t.exit != null ? [{ day: t.closed, side: '매도', value: t.exit }] : []),
    ])
    .map((m) => ({ ...m, i: rows.findIndex((r) => r.date === m.day) }))
    .filter((m) => m.i >= 0)
    .sort((a, b) => a.i - b.i);
  const prices = rows.map((r) => r.close).concat(marks.map((m) => m.value)),
    min = Math.min(...prices),
    span = Math.max(...prices) - min || 1;
  const x = (i: number) => 26 + (i * 448) / Math.max(1, rows.length - 1),
    y = (v: number) => 146 - ((v - min) * 118) / span;
  if (!rows.length) return null;
  return (
    <div className="ds br-positions">
      {!expanded && (
        <button onClick={() => toggle(!show)} aria-expanded={show}>
          내 매수·매도 차트 {show ? '접기' : '보기'}
        </button>
      )}
      {show && (
        <>
          <div className="ds-line">
            <small>
              {rows[0].date} — {rows.at(-1)?.date} · 종가
            </small>
            <Link href="/journal">매매일지 ↗</Link>
          </div>
          <svg
            className="br-prices"
            viewBox="0 0 500 177"
            role="img"
            aria-label="일별 종가 및 매매일지 진입 청산 가격"
          >
            {[30, 88, 146].map((h) => (
              <path key={h} d={'M 15 ' + h + ' h470'} stroke="currentColor" opacity=".12" />
            ))}
            <polyline
              points={rows.map((r, i) => x(i) + ',' + y(r.close)).join(' ')}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2"
            />
            {marks.map((m, k) => (
              <g key={k} transform={'translate(' + x(m.i) + ' ' + y(m.value) + ')'}>
                <title>{m.day + ' ' + m.side + ' ' + n(m.value)}</title>
                <path
                  d={m.side === '매수' ? 'M0 0L-7 13H7Z' : 'M0 0L-7 -13H7Z'}
                  stroke="var(--surface)"
                  strokeWidth="1.4"
                  fill={m.side === '매수' ? 'var(--up)' : 'var(--down)'}
                />
              </g>
            ))}
          </svg>
          {marks.length > 0 && (
            <div className="ds-options br-legend">
              <span>▲ 매수</span>
              <span>▼ 매도</span>
              <small>일지 기준 · {marks.length}건</small>
            </div>
          )}
          <div className="ds-log">
            {marks.map((m, i) => (
              <div className="ds-row" key={i}>
                <small>{m.day}</small>
                <b>
                  {m.side} {n(m.value)}원
                </b>
              </div>
            ))}
          </div>
          {!marks.length && (
            <small>
              {feed.error || (feed.loading ? '일지 확인 중' : '표시 기간에 기록한 거래가 없습니다.')}
            </small>
          )}
        </>
      )}
    </div>
  );
}
function Sheet({ code, flow }: { code: string; flow?: string }) {
  const { data, loading, error, refresh } = useTerminalData<StockFlowResponse>(
    '/api/market/stock-flow?range=3M&code=' + code,
    0,
  );
  const row = data?.rows.filter((x) => x.money.foreign != null || x.money.institution != null).at(-1);
  return (
    <div className="ds ds-stack br-sheet">
      <div className="ds-line">
        <h2>{data?.name || code}</h2>
        <button onClick={e=>{window.dispatchEvent(new CustomEvent('balta-pin',{detail:code}));e.currentTarget.closest('dialog')?.close()}}>미니차트 고정</button>
        <small>
          {data?.market} {code}
        </small>
      </div>
      <div className="ds-line"><Link href={'/equity?code='+code}>종목 종합 분석 · 공매도 · 대차 ↗</Link></div>
      <LiveMoney code={code}/>
      <MoneyDetail code={code} bars={data?.rows ?? []}/>
      {loading ? (
        <div className="br-skeleton" role="status">
          주가와 수급 조회 중
        </div>
      ) : error ? (
        <p role="alert">
          {error} <button onClick={refresh}>다시 조회</button>
        </p>
      ) : (
        data && (
          <>
            <div className="ds-regime">
              {n(data.price)}원 <span>{data.rate == null ? '—' : n(data.rate, 2, true) + '%'}</span>
            </div>
            <Positions rows={data.rows} code={code} expanded />
            <h3>
              투자자 순매수 <small>{row?.date ?? '자료 대기'} · 억원</small>
            </h3>
            {(['foreign', 'institution', 'individual'] as const).map((k, i) => {
              const v = row?.money[k];
              return (
                <div className="ds-row" key={k}>
                  {['외국인', '기관', '개인'][i]}
                  <b>{v == null ? '—' : n(v, 1, true)}</b>
                </div>
              );
            })}
            {data.warnings?.map((x) => (
              <small key={x}>{x}</small>
            ))}
          </>
        )
      )}
      <div className="ds-options">
        {[
          ['/stock-flow', '수급 상세'],
          ['/compare', '종목 비교'],
          ['/cash-flow', '현금흐름'],
          ['/ai-trading', 'AI 매매'],
        ].map(([url, title]) => (
          <Link key={url} href={url === '/stock-flow' && flow ? flow : url + '?code=' + code}>
            {title} ↗
          </Link>
        ))}
        <a
          href={'https://finance.naver.com/item/main.naver?code=' + code}
          target="_blank"
          rel="noopener noreferrer"
        >
          네이버 증권 ↗
        </a>
      </div>
    </div>
  );
}
export function StockDrawer() {
  const [flow, keep] = useState('');
  const [code, set] = useState(''),
    path = usePathname();
  useEffect(() => {
    set('');
  }, [path]);
  useEffect(() => {
    function click(e: MouseEvent) {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        e.button ||
        !(e.target instanceof Element)
      )
        return;
      const link = e.target.closest<HTMLAnchorElement>(
        'a[data-stock-code],.ds-board a[href^="/stock-flow?code="],.br-stock',
      );
      if (!link || link.closest('dialog')) return;
      const value = link.dataset.stockCode || new URL(link.href).searchParams.get('code');
      if (!value || !/^\d{6}$/.test(value)) return;
      e.preventDefault();
      e.stopPropagation();
      const target = new URL(link.href);
      keep(target.pathname === '/stock-flow' && target.searchParams.get('code') === value ? target.pathname + target.search : '');
      set(value);
    }
    const open=(e:Event)=>{const c=(e as CustomEvent).detail;if(/^\d{6}$/.test(c)){keep('');set(c)}}
    window.addEventListener('balta-stock',open)
    document.addEventListener('click', click, true);
    return () => {document.removeEventListener('click', click, true);window.removeEventListener('balta-stock',open)};
  }, []);
  const {rows}=useWatch(!!code),start=useRef([0,0])
  const index=rows.findIndex(x=>x.code===code)
  function shift(d:number){keep('');if(rows.length)set(rows[(Math.max(0,index)+d+rows.length)%rows.length].code)}
  return (
    <Modal title="종목 퀵뷰" open={!!code} onClose={() => set('')} className="br-drawer ds-sheet">
      {code && <div className="ds-stack" onClick={e=>{if(e.target instanceof Element&&e.target.closest('a[href^="/"]')&&!e.ctrlKey&&!e.metaKey)set('')}} onTouchStart={e=>{start.current=[e.touches[0].clientX,e.touches[0].clientY]}} onTouchEnd={e=>{const dx=e.changedTouches[0].clientX-start.current[0],dy=e.changedTouches[0].clientY-start.current[1];if(Math.abs(dx)>65&&Math.abs(dx)>2*Math.abs(dy)&&index>=0&&rows.length>1)shift(dx<0?1:-1)}}>
      {index>=0&&rows.length>1&&<div className="ds ds-line"><button onClick={()=>shift(-1)}>‹ 이전</button><small>관심종목 {index+1} / {rows.length}</small><button onClick={()=>shift(1)}>다음 ›</button></div>}
      <Sheet key={code} code={code} flow={flow} /></div>}
    </Modal>
  );
}
