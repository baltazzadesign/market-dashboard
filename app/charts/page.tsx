'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Plot, fields, valid } from '@/components/desk/Plots';
import { useDevice, stockCode, visit } from '@/components/desk/Device';
import { useWatch, type Stock } from '@/components/desk/Personal';
const initial = { panes: 4, items: Object.keys(fields) };
function Panel({
  i,
  code,
  pick,
  watch,
}: {
  i: number;
  code: string;
  pick: (s: string) => void;
  watch: Stock[];
}) {
  const [query, set] = useState('');
  return (
    <section className="ds-card ds-stack dn-panel">
      <form
        className="dn-symbol"
        onSubmit={(e) => {
          e.preventDefault();
          if (stockCode(query)) {
            pick(query);
            set('');
          }
        }}
      >
        <small>0{i + 1}</small>
        <select aria-label={'차트 ' + (i + 1)} value={code} onChange={(e) => pick(e.target.value)}>
          {Object.entries(fields).map(([k, t]) => (
            <option key={k} value={k}>
              {t}
            </option>
          ))}
          {stockCode(code) && !watch.some((s) => s.code === code) && <option value={code}>{code}</option>}
          {watch.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </select>
        <input
          inputMode="numeric"
          maxLength={6}
          placeholder="종목코드"
          aria-label={'종목코드 ' + (i + 1)}
          value={query}
          onChange={(e) => set(e.target.value.replace(/\D/g, ''))}
        />
        <button disabled={!stockCode(query)}>적용</button>
      </form>
      <Plot code={code} />
    </section>
  );
}
export default function Charts() {
  const [layout, save, error] = useDevice('charts', initial);
  const { rows } = useWatch();
  const [override, set] = useState(0);
  useEffect(() => {
    const n = Number(new URLSearchParams(location.search).get('panes'));
    if ([2, 4, 6].includes(n)) set(n);
  }, []);
  const count = override || layout.panes;
  return (
    <main className="ds ds-page ds-stack dn-charts">
      <div className="ds-line">
        <div>
          <small>BALTA　/　CHARTS</small>
          <h1>멀티차트</h1>
        </div>
        <div className="ds-options">
          {[2, 4, 6].map((n) => (
            <button
              aria-pressed={count === n}
              key={n}
              onClick={() => {
                set(n);
                save({ ...layout, panes: n });
              }}
            >
              {n}분할
            </button>
          ))}
          <Link href="/glance">한눈에 보기 →</Link>
        </div>
      </div>
      <small>
        {error ||
          '지수·수급은 분 단위, 종목은 일별 종가입니다. 두 손가락으로 확대하세요. 구성과 표시(차트별 최근 40개)는 이 기기에 저장됩니다.'}
      </small>
      <div className="dn-panels" data-count={count}>
        {layout.items.slice(0, count).map((code, i) => (
          <Panel
            key={i}
            i={i}
            code={valid(code) ? code : initial.items[i]}
            watch={rows}
            pick={(v) => {
              const items = layout.items.slice();
              items[i] = v;
              save({ items, panes: count });
              if (stockCode(v)) visit(v);
            }}
          />
        ))}
      </div>
    </main>
  );
}
