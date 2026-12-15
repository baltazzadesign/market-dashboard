'use client';
import {Correlations} from '@/components/visual/Research';
import { useEffect, useState } from 'react';
import { type Stock, useWatch, useDesk, request } from '@/components/desk/Personal';
import { type StockFlowResponse } from '@/lib/stock-flow-model';
import { type CashFlowResponse } from '@/lib/cash-flow-model';
import { compareStock } from '@/lib/strategy-report';
import { formatNumber as n } from '@/lib/balta-model';
import { Export } from '@/components/desk/Export';
import Link from 'next/link';
type Result = { code: string; flow?: StockFlowResponse; cash?: CashFlowResponse };
function detail(r: Result) {
  const { flow, cash } = r;
  const summary = compareStock(flow?.rows ?? []);
  const year = cash?.years.filter((v) => v.status === 'ok').sort((a, b) => b.year - a.year)[0];
  const amount = (v?: number | null) => (v == null ? '—' : n(v / 1e8, 1, true) + '억');
  return [
    flow?.rows.at(-1)?.date || '—',
    flow?.price == null ? '—' : n(flow.price) + '원',
    flow?.rate == null ? '—' : n(flow.rate, 2, true) + '%',
    summary.volume == null ? '—' : n(summary.volume, 2) + '배',
    summary.flowDate ? summary.flowDate + ' · ' + summary.count + '일' : '—',
    summary.foreign == null ? '—' : n(summary.foreign, 1, true) + '억',
    summary.institution == null ? '—' : n(summary.institution, 1, true) + '억',
    year ? year.year + ' · ' + year.basis : '—',
    amount(year?.operating),
    amount(year?.fcf),
    cash?.analysis?.score == null ? '—' : n(cash.analysis.score, 1),
    summary.mean == null ? '—' : n(summary.mean, 2, true) + '%',
  ];
}
const header = [
  '가격 기준일',
  '최근 가격',
  '등락률',
  '상대 거래량',
  '수급 기준일',
  '외국인 합계',
  '기관 합계',
  '결산 연도',
  '영업 현금흐름',
  '잉여 현금흐름',
  '현금흐름 점수',
  '유사일 이후 평균',
];
export default function Compare() {
  const { rows } = useWatch(),
    { options } = useDesk(),
    [group, choose] = useState(''),
    [query, search] = useState(''),
    [matches, show] = useState<Stock[]>([]),
    [codes, pick] = useState<Stock[]>([]),
    [results, set] = useState<Result[]>([]),
    [busy, lock] = useState(false),
    [msg, tell] = useState(''),
    [run, start] = useState(0);
  const folder = options.groups.find((g) => g.name === group);
  const suggestions = query.trim() ? matches : rows.filter((s) => !folder || folder.codes.includes(s.code));
  const update = (s: Stock) => {
    if (codes.some((x) => x.code === s.code) || codes.length >= 4) return;
    start(0);
    pick([...codes, s]);
    search('');
    show([]);
    tell('');
  };
  useEffect(() => {
    const code = new URLSearchParams(location.search).get('code') || '';
    if (/^\d{6}$/.test(code)) pick([{ code, name: code }]);
  }, []);
  useEffect(() => {
    const term = query.trim();
    if (!term) {
      show([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(
      () =>
        request<{ rows: Stock[] }>('/api/market/stocks?q=' + encodeURIComponent(term), undefined, ctrl.signal)
          .then((j) => show(j.rows.filter((x) => /^\d{6}$/.test(x.code)).slice(0, 8)))
          .catch(() => {
            if (!ctrl.signal.aborted) tell('종목 검색에 실패했습니다. 종목코드 6자리로 추가하세요.');
          }),
      300,
    );
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);
  const key = codes.map((s) => s.code).join(',');
  useEffect(() => {
    set([]);
    lock(false);
    if (!run || !key) return;
    const ctrl = new AbortController();
    async function load() {
      lock(true);
      for (const code of key.split(',')) {
        if (ctrl.signal.aborted) return;
        const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(52000)]);
        const [flow, cash] = await Promise.all([
          request<StockFlowResponse>('/api/market/stock-flow?range=3M&code=' + code, undefined, signal).catch(
            () => undefined,
          ),
          request<CashFlowResponse>('/api/market/cash-flow?code=' + code, undefined, signal).catch(
            () => undefined,
          ),
        ]);
        if (ctrl.signal.aborted) return;
        set((old) => [...old, { code, flow, cash }]);
      }
      lock(false);
    }
    void load();
    return () => ctrl.abort();
  }, [run, key]);
  const names = results.map((r) => r.flow?.name || r.cash?.name || r.code),
    values = results.map(detail);
  const table = header.map((v, i) => [v, ...values.map((row) => row[i])]);
  const title = '종목 비교',
    note =
      '일별 수급은 최근 확인된 최대 5거래일 합계입니다. 상대 거래량은 직전 20거래일 평균 대비입니다. 종목별 기준일과 결산 연도를 확인하세요.';
  return (
    <main className="ds ds-page">
      <div className="ds-line">
        <div>
          <small>STOCK COMPARISON</small>
          <h1>{title}</h1>
        </div>
        <Link href="/mypage#watchlist">관심종목 관리 ↗</Link>
      </div>
      <section className="ds-card ds-stack">
        <h2>
          비교할 종목 선택 <small>{codes.length} / 4</small>
        </h2>
        <form
          className="ds-options br-compare"
          onSubmit={(e) => {
            e.preventDefault();
            if (/^\d{6}$/.test(query.trim())) update({ code: query.trim(), name: query.trim() });
            else if (matches[0]) update(matches[0]);
          }}
        >
          <input
            type="search"
            placeholder="종목명 또는 6자리 코드"
            aria-label="종목 검색"
            value={query}
            onChange={(e) => {
              show([]);
              search(e.target.value);
            }}
          />
          <button disabled={!query || codes.length >= 4}>추가</button>
          <select
            aria-label="관심종목 폴더"
            value={group}
            onChange={(e) => {
              choose(e.target.value);
              search('');
            }}
          >
            <option value="">전체 관심종목</option>
            {options.groups.map((v) => (
              <option key={v.name}>{v.name}</option>
            ))}
          </select>
        </form>
        {msg && <p role="alert">{msg}</p>}
        <div className="ds-options br-picks">
          {suggestions.map((r) => (
            <button
              key={r.code}
              disabled={codes.length >= 4 || codes.some((x) => x.code === r.code)}
              onClick={() => update(r)}
            >
              ＋ {r.name}
            </button>
          ))}
        </div>
        <div className="ds-line">
          <div className="ds-options">
            {codes.map((x) => (
              <button
                key={x.code}
                aria-pressed="true"
                onClick={() => {
                  start(0);
                  pick(codes.filter((t) => x.code !== t.code));
                }}
              >
                {x.name} ×
              </button>
            ))}
            {!codes.length && <p>관심종목을 선택하거나 검색으로 추가하세요.</p>}
          </div>
          <button className="ds-gold" disabled={busy || !codes.length} onClick={() => start((v) => v + 1)}>
            {busy ? '자료 조회 중…' : run ? '다시 비교' : '비교 시작'}
          </button>
        </div>
      </section>
      {busy && (
        <div className="br-skeleton" role="status">
          {results.length + 1}번째 종목의 시세와 재무제표를 확인합니다.
        </div>
      )}
      {!!results.length && (
        <section className="ds-card ds-stack">
          <div className="ds-line">
            <h2>수급 · 거래량 · 재무</h2>
            {!busy && (
              <Export
                file={'compare-' + key}
                report={{
                  title,
                  subtitle: [note],
                  panels: [],
                  tables: [
                    {
                      title: '비교 지표',
                      subtitle: '주가 · 수급 · 연간 재무',
                      columns: ['종목', ...names].map((label) => ({ label })),
                      rows: table,
                    },
                  ],
                  notes: ['유사일 다음 거래일의 평균 등락률은 과거 관측값입니다.'],
                }}
              />
            )}
          </div>
          <div className="br-scroll">
            <table>
              <thead>
                <tr>
                  <th>종목</th>
                  {results.map((r, i) => (
                    <th key={r.code}>
                      <a href={'/stock-flow?code=' + r.code} className="br-stock">
                        {names[i]} ↗
                      </a>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.map(([label, ...row]) => (
                  <tr key={label}>
                    <td>{label}</td>
                    {row.map((v, j) => (
                      <td key={j}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>{note}</small>
          <h2>AI 유사 패턴</h2>
          {results.map((r, i) => {
            const model = compareStock(r.flow?.rows || []);
            return (
              <div className="ds-rule" key={r.code}>
                <strong>{names[i]}</strong>
                <p>
                  {model.mean == null
                    ? '분석에 필요한 표본이 부족합니다.'
                    : '최근 수급일과 유사한 과거 ' +
                      model.similar.length +
                      '일의 다음 거래일 평균은 ' +
                      n(model.mean, 2, true) +
                      '%입니다.'}
                </p>
                <small>
                  {model.similar.map((x) => x.date.slice(5) + ' ' + n(x.next, 2, true) + '%').join('　')}
                </small>
                {(!r.cash || !r.flow) && (
                  <p>
                    {!r.cash ? '재무 자료 미수신 ' : ''}
                    {!r.flow ? '시세 미수신' : ''}
                  </p>
                )}
                {r.flow?.warnings.map((w) => (
                  <small key={w}>{w} </small>
                ))}
              </div>
            );
          })}
          <small>
            최근 3개월의 외국인·기관 순매수, 로그 거래량, 종가 등락률을 표준화해 과거 10건 이상에서 가까운
            5일을 찾습니다. 이후 수익률은 이웃 선정에 사용하지 않습니다.
          </small>
        </section>
      )}
      {results.length>0&&<Correlations items={results.map((r,i)=>({name:names[i],rows:r.flow?.rows??[]}))}/>}
    </main>
  );
}
