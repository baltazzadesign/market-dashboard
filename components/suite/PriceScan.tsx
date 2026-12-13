'use client';
import { useRef, useState, useEffect } from 'react';
import { useDevice } from '../desk/Device';
import { request } from '../desk/Personal';
import type { Row } from '@/lib/smart-money';
import { finite, type quoteStats } from '@/lib/command';
import { formatNumber as n } from '@/lib/balta-model';
type Price = NonNullable<ReturnType<typeof quoteStats>>;
type Quote = { date: string; live: boolean; stats: Price | null; at: string };
const labels = {
  cap: '시총 ≥ 억원',
  volume: '거래량 ≥ 주',
  rate: '등락률 ≤ %',
  ratio: '거래량 / 직전 20일 평균 ≤ %',
  gap: '20일선 이격률 ≥ %',
};
const defaults = { cap: '', volume: '', rate: '', ratio: '', gap: '', above: false };
export function PriceScan({ rows }: { rows: Row[] }) {
  const [prefs, save, error] = useDevice('quote-filter', defaults);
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
    key = batch.map((x) => x.code).join(',');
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
        '/api/desk/equity?mode=price&code=' + row.code,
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
  const hits = items.filter(({ q }) => {
    const s = q?.stats;
    return (
      !!s &&
      (!prefs.above || s.ma5 >= s.ma20) &&
      keys.every(
        (k) =>
          prefs[k] === '' ||
          (finite(s[k]) &&
            (['rate', 'ratio'].includes(k) ? s[k]! <= Number(prefs[k]) : s[k]! >= Number(prefs[k]))),
      )
    );
  });
  return (
    <details className="ds-card bt-scan">
      <summary>가격·거래량 추가 검색　/　수급 결과에서 조회</summary>
      <div className="ds-stack">
        <p>
          현재 순서에서 선택한 구간만 KIS로 조회합니다. 조건은 모두 충족해야 하며 이 기기에 저장됩니다. 장중
          거래량은 누적 잠정치입니다.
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
            <button disabled={!batch.length} onClick={scan}>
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
              items.filter((x) => !x.q?.stats).length +
              ' · 기기 푸시는 저장한 수급 조건만 적용됩니다.'}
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
