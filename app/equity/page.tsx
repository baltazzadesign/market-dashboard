'use client';
import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useTerminalData } from '@/components/dashboard/useTerminalData';
import { useWatch } from '@/components/desk/Personal';
import { MoneyDetail } from '@/components/desk/MoneyDetail';
import { LiveMoney } from '@/components/suite/LiveMoney';
import { Trace } from '@/components/suite/Trace';
import { cost, type pressure } from '@/lib/command';
import { kstParts, moveDate, formatNumber as n } from '@/lib/balta-model';
import type { StockFlowResponse } from '@/lib/stock-flow-model';
import type { CashFlowResponse } from '@/lib/cash-flow-model';
import type { StockDisclosureResponse } from '@/lib/stock-disclosures';
import type { NewsFeed, StockDirectory } from '@/lib/terminal-model';
function History({ code }: { code: string }) {
  const { data, error, refresh } = useTerminalData<ReturnType<typeof pressure>>(
    '/api/desk/equity?code=' + code,
    0,
  );
  const [i, pick] = useState(-1);
  if (!data)
    return (
      <p>
        {error || '공매도·대차 조회 중'} {error && <button onClick={refresh}>다시 조회</button>}
      </p>
    );
  const dates = [...new Set([...data.short, ...data.loans].map((x) => x.date))].sort();
  if (!dates.length) return <small>확인된 공매도와 대차 기록이 없습니다.</small>;
  const at = i < 0 ? dates.length - 1 : Math.min(dates.length - 1, i);
  const shorts = dates.map((d) => data.short.find((x) => x.date === d)),
    loans = dates.map((d) => data.loans.find((x) => x.date === d));
  return (
    <section className="ds-card ds-stack">
      <div className="ds-line">
        <h2>공매도 · 대차잔고</h2>
        <small>KIS · 최근 최대 20일</small>
      </div>
      <div className="ds-grid">
        <Trace
          title="공매도 거래량 비중 (%)"
          values={shorts.map((x) => x?.ratio ?? null)}
          labels={dates}
          scope={code + '.short'}
          cursor={at}
          onMove={pick}
        />
        <Trace
          title="대차잔고 (주)"
          values={loans.map((x) => x?.qty ?? null)}
          labels={dates}
          scope={code + '.loans'}
          cursor={at}
          onMove={pick}
        />
      </div>
      <input
        aria-label="공매도 기준일"
        type="range"
        min={0}
        max={dates.length - 1}
        value={at}
        onChange={(e) => pick(+e.target.value)}
      />
      <div className="ds-line">
        <b>{dates[at]}</b>
        <span>공매도 {n(shorts[at]?.qty)}주</span>
        <span>대차 증감 {n(loans[at]?.change, 0, true)}주</span>
      </div>
      <small>
        대차잔고는 빌린 주식 중 미상환 수량입니다. 공매도 이외 용도도 포함됩니다. 자료가 없는 날짜는 —로
        표시합니다.
      </small>
    </section>
  );
}
function Report({ code }: { code: string }) {
  const today = kstParts().date;
  const stock = useTerminalData<StockFlowResponse>('/api/market/stock-flow?range=3M&code=' + code, 0);
  const cash = useTerminalData<CashFlowResponse>('/api/market/cash-flow?code=' + code, 0);
  const news = useTerminalData<NewsFeed>('/api/market/news', 300000);
  const filings = useTerminalData<StockDisclosureResponse>(
    '/api/market/disclosures?code=' + code + '&start=' + moveDate(today, -90) + '&end=' + today,
    0,
  );
  const ai = useTerminalData<{
    live: boolean;
    candidate?: boolean;
    notice?: string;
    blocked?: string;
    reasons?: string[];
    date: string;
    clock?: string;
  }>('/api/market/ai-trading?view=summary&code=' + code, 60000);
  const [i, pick] = useState(-1),
    [days, period] = useState(20);
  const rows = stock.data?.rows ?? [],
    cursor = i < 0 ? rows.length - 1 : Math.min(i, rows.length - 1);
  const name = stock.data?.name || cash.data?.name || code;
  const items = news.data?.items.filter((x) => x.title.includes(name)) || [];
  const slice = rows.filter((x) => x.date <= (stock.data?.flowAsOf ?? '')).slice(-days);
  const point = rows[cursor];
  return (
    <>
      <div className="ds-line">
        <h2>
          {name}　{code}
        </h2>
        <div className="ds-options">
          <button
            onClick={() =>
              window.open('/equity?code=' + code, '_blank', 'popup,width=980,height=820,noopener')
            }
          >
            새 창 ↗
          </button>
          <Link href={'/stock-flow?code=' + code}>수급 상세</Link>
          <Link href={'/ai-trading?code=' + code}>AI 매매</Link>
        </div>
      </div>
      <div className="ds-columns">
        <section className="ds-card ds-stack">
          {stock.error ? (
            <p>
              {stock.error} <button onClick={stock.refresh}>다시 조회</button>
            </p>
          ) : (
            <>
              <div className="ds-regime">
                {n(stock.data?.price)}원 <span>{n(stock.data?.rate, 2, true)}%</span>
              </div>
              <Trace
                scope={'daily.' + code}
                title="3개월 종가 (원)"
                values={rows.map((r) => r.close)}
                labels={rows.map((r) => r.date)}
                cursor={cursor}
                onMove={pick}
                draw
              />
              {point && (
                <>
                  <input
                    type="range"
                    aria-label="종목 조회일"
                    min={0}
                    max={rows.length - 1}
                    value={cursor}
                    onChange={(e) => pick(+e.target.value)}
                  />
                  <small>
                    {point.date} · 거래량 {n(point.volume)}주
                  </small>
                  <div className="ds-line">
                    <b>외인 {n(point.money.foreign, 1, true)}억</b>
                    <b>기관 {n(point.money.institution, 1, true)}억</b>
                    <b>개인 {n(point.money.individual, 1, true)}억</b>
                  </div>
                </>
              )}
              {stock.data?.warnings.map((w) => (
                <small key={w}>{w}</small>
              ))}
            </>
          )}
        </section>
        <div className="ds-stack">
          <MoneyDetail code={code} bars={rows} />
          <section className="ds-card ds-stack">
            <LiveMoney code={code} />
            <h3>장중 AI 분석 · {ai.data?.clock}</h3>
            <p>
              {ai.error ||
                ai.data?.notice ||
                ai.data?.blocked ||
                (ai.data?.live ? (ai.data.candidate ? '진입 후보' : '관찰 중') : '판정 대기')}
            </p>
            <small>{ai.data?.reasons?.join(' · ')}</small>
          </section>
        </div>
      </div>
      <section className="ds-card ds-stack">
        <div className="ds-line">
          <h2>주체별 추정 매집 단가</h2>
          <div className="ds-options">
            {[5, 20, 60].map((v) => (
              <button key={v} aria-pressed={v === days} onClick={() => period(v)}>
                {v}일
              </button>
            ))}
          </div>
        </div>
        <div className="bt-metrics">
          {(['foreign', 'institution', 'pension'] as const).map((k, j) => {
            const x = cost(slice, k);
            return (
              <div key={k}>
                <small>{['외국인', '기관', '연기금'][j]}</small>
                <b>{x.price ? n(x.price, 0) + '원' : '—'}</b>
                <small>
                  반영 {x.count}일 · 누락/범위 밖 {x.missing}일
                </small>
              </div>
            );
          })}
        </div>
        <small>
          {slice[0]?.date} ~ {slice.at(-1)?.date} · 관측 {slice.length}일 중 순매수 금액과 수량이 모두
          양수이고 환산 단가가 일중 저가~고가 안인 날짜만 합산합니다. 순매수액 합계 ÷ 순매수량 합계로 추정하며
          실제 보유 평단과 다릅니다.
        </small>
      </section>
      <History code={code} />
      <div className="ds-grid">
        <section className="ds-card ds-stack">
          <div className="ds-line">
            <h2>재무 · 현금흐름</h2>
            <Link href={'/cash-flow?code=' + code}>상세 ↗</Link>
          </div>
          {cash.data ? (
            <>
              <b>현금흐름 점수 {cash.data.analysis.score ?? '—'} / 100</b>
              {[...cash.data.years]
                .sort((a, b) => b.year - a.year)
                .slice(0, 3)
                .map((r) => (
                  <div className="ds-row" key={r.year}>
                    <b>{r.year}</b>
                    <span>순이익 {r.netIncome == null ? '—' : n(r.netIncome / 1e8)}억</span>
                    <span>FCF {r.fcf == null ? '—' : n(r.fcf / 1e8)}억</span>
                  </div>
                ))}
              <small>{cash.data.analysis.summary[0]}</small>
            </>
          ) : (
            <small>{cash.error || '재무 정보 조회 중'}</small>
          )}
        </section>
        <section className="ds-card ds-stack">
          <h2>최근 공시 · 관련 뉴스</h2>
          {filings.data?.items.slice(0, 4).map((x) => (
            <a
              key={x.receipt}
              target="_blank"
              rel="noreferrer"
              href={'https://dart.fss.or.kr/dsaf001/main.do?rcpNo=' + x.receipt}
            >
              {x.date}　{x.name}
            </a>
          ))}
          {filings.error && <small>{filings.error}</small>}
          {items.slice(0, 4).map((x) => (
            <a key={x.url + x.title} target="_blank" rel="noreferrer" href={x.url}>
              {x.title} · {x.source}
            </a>
          ))}
          {!items.length && <small>{news.error || '최근 시장 뉴스에 일치하는 종목명이 없습니다.'}</small>}
        </section>
      </div>
    </>
  );
}
function Equity() {
  const params = useSearchParams(),
    { rows } = useWatch();
  const [q, set] = useState(''),
    [term, search] = useState('');
  useEffect(() => {
    const t = setTimeout(() => search(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const code = params.get('code') ?? '';
  const stocks = useTerminalData<StockDirectory>(
    term ? '/api/market/stocks?q=' + encodeURIComponent(term) : null,
    0,
  );
  return (
    <main className="ds ds-page bt-page">
      <header>
        <small>BALTA　/　EQUITY</small>
        <h1>종목 종합 분석</h1>
      </header>
      <input
        aria-label="종목명 또는 코드"
        placeholder="종목명 또는 6자리 코드"
        type="search"
        value={q}
        maxLength={50}
        onChange={(e) => set(e.target.value)}
      />
      <div className="ds-options">
        {/^\d{6}$/.test(q.trim()) && (
          <Link href={'/equity?code=' + q.trim()} onClick={() => set('')}>
            {q.trim()} 바로 조회
          </Link>
        )}
        {(term ? (stocks.data?.rows ?? []) : rows).slice(0, 10).map((r) => (
          <Link key={r.code} className="bt-chip" href={'/equity?code=' + r.code} onClick={() => set('')}>
            {r.name} · {r.code}
          </Link>
        ))}
      </div>
      {term && (
        <small>
          {stocks.error || (stocks.loading ? '검색 중' : !stocks.data?.rows.length ? '검색 결과 없음' : '')}
        </small>
      )}
      {/^\d{6}$/.test(code) ? (
        <Report code={code} key={code} />
      ) : (
        <p>검색 결과나 관심종목을 선택하면 수급·재무·공매도·대차·AI 분석을 함께 볼 수 있습니다.</p>
      )}
    </main>
  );
}
export default function Page() {
  return (
    <Suspense>
      <Equity />
    </Suspense>
  );
}
