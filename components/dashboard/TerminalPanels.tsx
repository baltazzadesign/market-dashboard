"use client";
import {flowMarketNames} from '@/lib/market-flow-selection';
import RankedStocks from './RankedStocks';
import Link from './MotionLink';
import { PulseHeartbeat, MotionValue } from './LiveEffects';
import { useEffect, useId, useState } from 'react';
import { formatNumber as n } from '@/lib/balta-model';
import type { MarketPulse } from '@/lib/market-pulse';
import type { NewsFeed, Quote, Ranking, StockDirectory } from '@/lib/terminal-model';
import { Icon } from './Icon';
import { useTerminalData } from './useTerminalData';

export function PulseDial({ pulse,delta }: { pulse: MarketPulse;delta?:number|null }) {
  const score = pulse.score == null ? null : Math.max(0, Math.min(100, pulse.score));
  const arc = useId();
  const path = "M28 91 A46 46 0 1 1 92 91";
  return <Link href="/pulse" className="terminal-panel terminal-pulse" aria-label="Market Pulse 상세 분석">
    <div className="terminal-dial">
      <div className="pulse-title">
        <h2>Market Pulse</h2>
        <small>{flowMarketNames[pulse.market ?? 'combined']}</small>
        <PulseHeartbeat pulse={pulse}/>
      </div>
      <svg viewBox="0 0 120 110" className="terminal-pulse-svg" role="img" aria-label={score == null ? '점수 산출 대기' : 'Market Pulse 종합 점수 ' + score}>
        <defs>
          <radialGradient id={arc+'-wash'}>
            <stop stopColor="var(--accent)" stopOpacity=".085"/>
            <stop offset="1" stopColor="var(--accent)" stopOpacity="0"/>
          </radialGradient>
          <linearGradient id={arc} x1="0" y1="1" x2="1" y2="0">
          <stop stopColor="#ad8956"/><stop offset=".67" stopColor="#ebcf9c"/><stop offset="1" stopColor="#fae6bf"/>
        </linearGradient></defs>
        <circle cx="60" cy="56" r="46" fill={'url(#'+arc+'-wash)'}/>
        <path d={path} fill="none" stroke="var(--border)" strokeWidth="4" strokeLinecap="round"/>
        {score != null && score > 0 && <path d={path} fill="none" stroke={'url(#' + arc + ')'} strokeWidth="4" strokeLinecap="round" pathLength="100" strokeDasharray={score + ' 100'}/>}
        {Array.from({length:41},(_,i)=><path key={i} d={i%10===0?'M60 1v6':i%2?'M60 5v2':'M60 3v4'}
          stroke={i%10?'var(--subtle)':'var(--accent)'} strokeWidth={i%10?1:1.6}
          opacity={i%2 ? .26 : i%10 ? .58 : .95} transform={'rotate('+(-136+i*6.8)+' 60 58)'}/>)} 
        {score!=null&&<circle cx="60" cy="12" r="3.5" stroke="var(--surface)" strokeWidth="1.1" fill="var(--accent)" transform={'rotate('+(-136+score*2.72)+' 60 58)'}/>}
        {delta!=null&&<text x="60" y="104" fontSize="11" fontWeight="600" textAnchor="middle" fill={delta>0?'var(--up)':delta<0?'var(--down)':'var(--muted)'}>5분 {n(delta,1,true)}p</text>}
        <text x="60" y="61" textAnchor="middle" className="terminal-dial-score">{score ?? '—'}</text>
        <text x="60" y="83" textAnchor="middle" className="terminal-dial-label">{pulse.regime}</text>
      </svg>
    </div>
    <dl className="terminal-pulse-factors">
      {pulse.factors.map(f => {
        const value = f.value == null ? null : 50 + f.value * 50;
        return <div key={f.name} title={f.detail}>
          <dt>{f.name.replace(/.* 방향$/, '지수 방향').replace('외국인·기관 수급', '외인·기관').replace('시장폭 확산', '시장폭').replace('장중 가속·변곡', '가속·변곡')}</dt>
          <dd>
            <span className="terminal-factor-bar" aria-hidden="true"><i style={{width: (value ?? 0) + '%'}}/></span>
            <MotionValue value={value == null ? '—' : n(value)} scope={pulse.date + (pulse.market ?? 'combined')}/>
          </dd>
        </div>;
      })}
    </dl>
  </Link>;
}
export function StockRanking({ expanded = false, initialQuery = '', onQuotes }: { expanded?: boolean; initialQuery?: string; onQuotes?: (rows: Quote[]) => void }) {
  const [sort, setSort] = useState('up'), [market, setMarket] = useState('all'), [query, setQuery] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery.trim());
  useEffect(() => { const timer = setTimeout(() => setDebounced(query.trim()), 300); return () => clearTimeout(timer); }, [query]);
  const searching = expanded && !!query.trim();
  const directory = useTerminalData<StockDirectory>(expanded && debounced ? '/api/market/stocks?' + new URLSearchParams({ q: debounced, market }) : null, 0);
  const feed = useTerminalData<Ranking>('/api/market/ranking?' + new URLSearchParams({ sort, market }));
  useEffect(() => { setQuery(initialQuery); }, [initialQuery]);
  useEffect(() => { onQuotes?.(feed.error ? [] : (feed.data?.rows.slice(0,12) ?? [])); }, [feed.data, feed.error, onQuotes]);
  const rows = feed.data?.rows ?? [];
  return <section className={'terminal-panel terminal-rank' + (expanded ? ' terminal-rank-expanded' : '')}><div className="terminal-panel-heading"><h2>{expanded ? '종목 스캐너' : '상위 등락 종목'}</h2>{!expanded && <Link href="/research?tab=scanner">전체보기 <Icon name="right" size={12}/></Link>}</div>
    <div className="terminal-segments">{[['up', '상승률'], ['down', '하락률'], ['turnover', '거래대금'], ['volume', '거래량']].map(([key, label]) => <button key={key} onClick={() => setSort(key)} className={sort === key ? 'active' : ''} aria-pressed={sort === key}>{label}</button>)}</div>
    {expanded && <div className="terminal-scanner-tools"><label><Icon name="search"/><input aria-label="종목 검색" value={query} onChange={e => setQuery(e.target.value)} placeholder="전체 종목명 또는 코드 검색" maxLength={60}/></label>{query && <button className="button small" onClick={() => setQuery('')}>검색 지우기</button>}<select value={market} aria-label="시장 선택" onChange={e => setMarket(e.target.value)}><option value="all">전체 시장</option><option value="kospi">KOSPI</option><option value="kosdaq">KOSDAQ</option></select></div>}
    {searching ? <div className="terminal-stock-table terminal-directory"><div className="terminal-table-header"><span>코드</span><span>종목명</span><span>시장</span><span>상세</span></div>{debounced !== query.trim() || directory.loading ? <div className="terminal-empty">종목 검색 중…</div> : directory.error ? <div className="terminal-empty" role="status"><span>{directory.error}</span><button onClick={directory.refresh}>다시 조회</button></div> : !directory.data?.rows.length ? <div className="terminal-empty">일치하는 종목이 없습니다.</div> : directory.data.rows.map(row => <a data-stock-code={row.code} className="terminal-stock-row" key={row.code} href={'https://finance.naver.com/item/main.naver?code=' + row.code} target="_blank" rel="noopener noreferrer"><span>{row.code}</span><strong>{row.name}</strong><span>{row.market.toUpperCase()}</span><span>퀵뷰 ↗</span></a>)}</div> : <div className="terminal-stock-table"><div className="terminal-table-header"><span>순위</span><span>종목명</span><span>현재가</span><span>{sort === 'volume' ? '거래량' : sort === 'turnover' ? '거래대금' : '등락률'}</span></div>
    {feed.loading && !feed.data ? <div className="terminal-empty br-skeleton">종목 조회 중…</div> : feed.error ? <div className="terminal-empty" role="status"><span>{feed.error}</span><button onClick={feed.refresh}>다시 조회</button></div> : !rows.length ? <div className="terminal-empty">{query ? '조회된 순위 내 일치하는 종목이 없습니다.' : '조회된 종목이 없습니다.'}</div> : feed.data && <RankedStocks key={market+sort} data={feed.data} sort={sort} expanded={expanded}/>}</div>
    }
    <p className="terminal-source">{searching ? 'KIS 전체 KOSPI·KOSDAQ 종목 목록 · 최대 30건 · 종목 퀵뷰' : 'KIS · KRX 순위 · 종목을 누르면 퀵뷰 열기'}</p>
  </section>;
}
export function NewsPanel({ expanded = false }: { expanded?: boolean }) {
  const feed = useTerminalData<NewsFeed>('/api/market/news', 300_000);
  const receivedAt = Date.parse(feed.data?.asOf || '');
  const usable = !!feed.data?.items.length && (!feed.error || (Number.isFinite(receivedAt) && Date.now() - receivedAt < 6 * 60 * 60 * 1000));
  const items = usable ? feed.data!.items : [];
  const searchLinks = items.some(item => item.linkKind === 'search');
  const sources = Array.from(new Set(items.map(item => item.source))).join(' · ');
  const stale = usable && (feed.data?.stale || !!feed.error);
  const allNewsUrl = searchLinks ? 'https://search.naver.com/search.naver?where=news&query=' + encodeURIComponent('증시')
    : items[0]?.source === '매일경제' ? 'https://www.mk.co.kr/news/stock/' : 'https://www.hankyung.com/finance';
  const timestamp = (value: string, withDate = false) => {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul',
      ...(withDate ? { month: 'numeric', day: 'numeric' } as const : {}), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms)) : '—';
  };
  return <section className="terminal-panel terminal-news">
    <div className="terminal-panel-heading"><h2>주요 뉴스</h2><a href={allNewsUrl} target="_blank" rel="noopener noreferrer">전체보기 <Icon name="right" size={12}/></a></div>
    {feed.loading && !usable ? <div className="terminal-empty">뉴스 조회 중…</div>
      : !usable ? <div className="terminal-empty" role="status"><span>{feed.error || '조회된 뉴스가 없습니다.'}</span><button onClick={feed.refresh}>다시 조회</button></div>
      : <ul>{items.slice(0, expanded ? 20 : 6).map(item => <li key={item.url}>
        <a href={item.url} target="_blank" rel="noopener noreferrer">
          <time dateTime={item.publishedAt} title={timestamp(item.publishedAt, true)}>{timestamp(item.publishedAt)}</time>
          <span title={item.title + ' · ' + item.source + (item.linkKind === 'search' ? ' · 관련 기사 검색' : ' · 원문 보기')}>{item.title}{item.linkKind === 'search' && <small> · 관련 기사 검색</small>}</span>
        </a>
      </li>)}</ul>}
    {usable && <p className="terminal-source" role={stale ? 'status' : undefined}>
      {stale && <>연결 지연 · {timestamp(feed.data?.asOf || '', true)} 수신 뉴스<br/></>}
      {searchLinks ? 'KIS 시황·공시 · 제목을 누르면 관련 기사 검색' : sources + ' · 제목을 누르면 원문으로 이동'}
    </p>}
  </section>;
}
export function IndicatorTable({ rows }: { rows: Quote[] }) {
  return <section className="terminal-panel terminal-indicators"><div className="terminal-panel-heading"><h2>주요 환율</h2></div><div className="terminal-indicator-head"><span>통화</span><span>현재값 (원)</span><span>전일대비</span><span>등락률</span></div>{rows.map(row => <div className="terminal-indicator-row" key={row.code}><span title={row.asOf ? row.name + ' · 기준 ' + row.asOf : row.name + ' · 수신 대기'}>{row.name}</span><strong><MotionValue value={n(row.price, 2)} scope={row.code}/></strong><span className={(row.change ?? 0) > 0 ? 'positive' : (row.change ?? 0) < 0 ? 'negative' : ''}>{n(row.change, 2, true)}</span><span className={(row.rate ?? 0) > 0 ? 'positive' : (row.rate ?? 0) < 0 ? 'negative' : ''}>{row.rate == null ? '—' : n(row.rate, 2, true) + '%'}</span></div>)}<p className="terminal-source">단위 원 · 엔은 100엔 · 달러 외 동일 날짜 교차환율</p></section>;
}
