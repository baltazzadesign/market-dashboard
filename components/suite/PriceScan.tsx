'use client';
import { useRef, useState, useEffect } from 'react';
import { pricePass, priceLabels as labels, emptyPrice as defaults, validPrice, type PriceFilter } from '@/lib/price-filter';
import { request } from '../desk/Personal';
import type { Row } from '@/lib/smart-money';
import { type quoteStats } from '@/lib/command';
import { formatNumber as n } from '@/lib/balta-model';
type Price = NonNullable<ReturnType<typeof quoteStats>>;
type Quote = { date: string; live: boolean; stats: Price | null; at: string };
export function PriceScan({rows, prefs, save, date, error}: {
  rows:Row[]; prefs:PriceFilter; save:(value:PriceFilter)=>void; date:string; error:string;
}) {
  const [run, set] = useState<{ key: string; items: { row: Row; q: Quote | null }[]; busy: boolean }>({
    key: '',
    items: [],
    busy: false,
  });
  const [limit, choose] = useState(10),
    [offset, page] = useState(0);
  const all = rows.map((x) => x.code).join(',');
  const start = offset >= rows.length ? 0 : offset;
  const batch = rows.slice(start, start + limit),
    key = date + ':' + batch.map((x) => x.code).join(',');
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => () => ctrl.current?.abort(), [key]);
  useEffect(() => {
    const start = requestAnimationFrame(() => page(0));
    return () => cancelAnimationFrame(start);
  }, [all, limit]);
  async function scan() {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    set({ key, items: [], busy: true });
    for (const row of batch) {
      if (c.signal.aborted) return;
      const q = await request<Quote>(
        '/api/desk/equity?mode=price&code=' + row.code + (date ? '&asOf='+date : ''),
        undefined,
        c.signal,
      ).catch(() => null);
      if (c.signal.aborted) return;
      set((old) => ({ ...old, items: [...old.items, { row, q }] }));
    }
    set((old) => ({ ...old, busy: false }));
  }
  const active = key === run.key,
    items = active ? run.items : [];
  const keys = Object.keys(labels) as (keyof typeof labels)[];
  const hits = items.filter(({q})=>pricePass(prefs,q?.stats ?? null)===true);
  return (
    <details className="ds-card bt-scan">
      <summary>가격·거래량 조건과 구간별 조회</summary>
      <div className="ds-stack">
        <p>
          {date ? date+' 장후 수급 기준일 일봉' : '최신 일봉 · 장중 거래량은 잠정치'} · 아래에서 선택한 구간만 조회합니다. 모든 가격 조건을 충족해야 합니다.
        </p>
        <div className="bt-metrics">
          {keys.map((k) => (
            <label key={k}>
              {labels[k]}
              <input
                type="number"
                step="any"
                value={prefs[k]}
                placeholder="제한 없음"
                onChange={(e) => save({ ...prefs, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <div className="ds-options">
          <button aria-pressed={prefs.above} onClick={() => save({ ...prefs, above: !prefs.above })}>
            5일선 ≥ 20일선
          </button>
          {[60, 80].map((v) => (
            <button key={v} onClick={() => save({ ...defaults, cap: '10000', rate: '-3', ratio: String(v) })}>
              1조 · −3% 이하 · 거래량 {v}% 이하
            </button>
          ))}
          <button onClick={() => save(defaults)}>초기화</button>
        </div>
        <div className="ds-options">
          <button disabled={!start} onClick={() => page(Math.max(0, start - limit))}>
            이전
          </button>
          <span>
            {rows.length ? start + 1 : 0}~{start + batch.length}위
          </span>
          <button disabled={start + limit >= rows.length} onClick={() => page(start + limit)}>
            다음
          </button>
          <select aria-label="가격 조회 단위" value={limit} onChange={(e) => choose(+e.target.value)}>
            {[5, 10, 20, 30].map((v) => (
              <option key={v} value={v}>
                {v}개씩
              </option>
            ))}
          </select>
          {active && run.busy ? (
            <button
              onClick={() => {
                ctrl.current?.abort();
                set({ ...run, busy: false });
              }}
            >
              조회 중지
            </button>
          ) : (
            <button disabled={!batch.length||!validPrice(prefs)} onClick={scan}>
              조회 시작
            </button>
          )}
        </div>
        <small>
          {error ||
            '확인 ' +
              items.length +
              ' / ' +
              batch.length +
              ' · 일치 ' +
              hits.length +
              ' · 자료 부족 ' +
              items.filter(x=>pricePass(prefs,x.q?.stats??null)===null).length +
              (validPrice(prefs)?'':' · 조건값을 확인하세요.')}
        </small>
        {hits.map(({ row, q }) => {
          const s = q!.stats!;
          return (
            <div key={row.code} className="ds-row">
              <a data-stock-code={row.code} href={'/stock-flow?code=' + row.code}>
                {row.name} ↗
              </a>
              <small>
                {q!.date} {q!.live ? '장중' : '일봉'} · {q!.at} 조회
              </small>
              <span>
                {n(s.price)}원 · {n(s.rate, 2, true)}% · 시총 {n(s.cap)}억
              </span>
              <small>
                거래량 {n(s.volume)}주 ({n(s.ratio, 1)}%) · 5일선 {n(s.ma5)} / 20일선 {n(s.ma20)} · 이격{' '}
                {n(s.gap, 2, true)}%
              </small>
            </div>
          );
        })}
      </div>
    </details>
  );
}
