'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Plot, fields, valid } from '@/components/desk/Plots';
import { useDevice, stockCode, visit } from '@/components/desk/Device';
import { useTerminalData } from '@/components/dashboard/useTerminalData';
import { useDesk, useWatch, type Stock } from '@/components/desk/Personal';
const initial = { panes: 4, items: Object.keys(fields) };
function Panel({
  i,
  monitor,
  code,
  pick,
  watch,
}: {
  i: number;
  monitor: boolean;
  code: string;
  pick: (s: string) => void;
  watch: Stock[];
}) {
  const [query, set] = useState('');
  const [term, search] = useState('');
  const q = query.trim();
  useEffect(() => {
    if (!q || stockCode(q)) return;
    const timer = window.setTimeout(() => search(q), 300);
    return () => clearTimeout(timer);
  }, [q]);
  const { data, loading, error } = useTerminalData<{ rows: Stock[] }>(
    term && term === q && !stockCode(q) ? '/api/market/stocks?q=' + encodeURIComponent(term) : null,
    0,
  );
  const matches = (data?.rows || []).filter((x) => stockCode(x.code)).slice(0, 6);
  const codeToPick = stockCode(q)
    ? q
    : matches.find((s) => s.name === q)?.code || (matches.length === 1 ? matches[0].code : '');
  const apply = (v: string) => {
    pick(v);
    set('');
    search('');
  };
  return (
    <section className="ds-card ds-stack dn-panel" tabIndex={-1} data-pane={i}>
      <form
        className="dn-symbol"
        onSubmit={(e) => {
          e.preventDefault();
          if (codeToPick) apply(codeToPick);
        }}
      >
        <small>0{i + 1}</small>
        <select aria-label={'차트 ' + (i + 1)} value={code} onChange={(e) => apply(e.target.value)}>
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
          type="search"
          autoComplete="off"
          maxLength={40}
          placeholder="종목 검색"
          aria-label={'종목명 또는 코드 ' + (i + 1)}
          value={query}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') set('');
          }}
        />
        <button disabled={!codeToPick}>적용</button>
      </form>
      {!monitor && q && !stockCode(q) && (
        <div className="ds-options" role="group" aria-label="검색 결과">
          {matches.length ? (
            matches.map((s) => (
              <button key={s.code} onClick={() => apply(s.code)}>
                {s.name} · {s.code}
              </button>
            ))
          ) : (
            <small role="status">
              {loading || term !== q ? '검색 중…' : error || '일치하는 종목이 없습니다.'}
            </small>
          )}
        </div>
      )}
      <Plot code={code} monitor={monitor} />
    </section>
  );
}
export default function Charts() {
  const { owner } = useDesk();
  const [layout, save, error] = useDevice('charts', initial);
  const { rows } = useWatch();
  const [monitor, setMonitor] = useState(true);
  const [override, set] = useState(0);
  const [pair, preview] = useState<string[] | null>(null);
  const [slot, choose] = useState('장전');
  const [screens, store, issue] = useDevice<Record<string, typeof initial>>('screens', {});
  const [feedback, tell] = useState('');
  const items = initial.items.map((v, i) => pair?.[i] ?? (valid(layout?.items?.[i]) ? layout.items[i] : v));
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const n = Number(params.get('panes')),
      code = params.get('code') || '';
    if (stockCode(code)) preview([code, params.get('index') === 'kosdaq' ? 'kosdaq' : 'kospi']);
    if ([2, 4, 6].includes(n)) set(n);
  }, []);
  const count = override || ([2, 4, 6].includes(layout?.panes) ? layout.panes : 4);
  useEffect(() => {
    let index = -1;
    function cycle(event: Event) {
      const dir = (event as CustomEvent).detail;
      const current = document.activeElement?.closest<HTMLElement>('[data-pane]');
      index = current ? Number(current.dataset.pane) : index;
      if (index === -1 && dir < 0) index = 0;
      index = (index + dir + count) % count;
      const card = document.querySelector<HTMLElement>('[data-pane="' + index + '"]');
      card?.focus({ preventScroll: true });
      card?.scrollIntoView({ block: 'center' });
    }
    window.addEventListener('balta-chart-cycle', cycle);
    return () => window.removeEventListener('balta-chart-cycle', cycle);
  }, [count]);
  function commit(next: typeof initial) {
    preview(null);
    set(next.panes);
    save(next);
    tell('');
    if (location.search) window.history.replaceState(null, '', '/charts');
  }
  return (
    <main className="ds ds-page ds-stack dn-charts" data-monitor={monitor}><div className="ds-options bt-editor"><a href="/command?view=chart">선물·지수 동기화와 드로잉 ↗</a><a href={'/charts?panes='+count+(pair?'&code='+encodeURIComponent(pair[0])+'&index='+encodeURIComponent(pair[1]):'')} target="_blank" rel="noopener noreferrer">멀티차트 새 창 ↗</a></div>
      <div className="ds-line bt-multi-head">
        <div>
          <h1>멀티차트</h1>
        </div>
        <div className="ds-options">
          {[2, 4, 6].map((n) => (
            <button
              aria-pressed={count === n}
              key={n}
              onClick={() => {
                commit({ items, panes: n });
              }}
            >
              {n}분할
            </button>
          ))}
          <button className="bt-mode" onClick={()=>setMonitor(v=>!v)}>{monitor?'편집 · 그리기':'감시 모드'}</button>
          {!monitor&&<Link href="/glance">한눈에 보기 →</Link>}
        </div>
      </div>
      <small className={issue||error?undefined:"bt-editor"}>
        {issue ||
          error ||
          '지수·수급은 분 단위, 종목은 일별 종가입니다. 두 손가락으로 확대하세요. 구성과 표시(차트별 최근 40개)는 이 기기에 저장됩니다.'}
      </small>
      {pair && (
        <div className="ds-line ds-rule">
          <small>종목과 지수를 최신 자료로 열었습니다. 구성을 바꾸면 현재 배치가 저장됩니다.</small>
          <button
            onClick={() => {
              preview(null);
              set(0);
              window.history.replaceState(null, '', '/charts');
            }}
          >
            내 배치로 돌아가기
          </button>
        </div>
      )}
      <div className="ds-line bt-editor">
        <div className="ds-options">
          <select
            aria-label="차트 작업 시간대"
            style={{ width: 'auto' }}
            value={slot}
            onChange={(e) => {
              choose(e.target.value);
              tell('');
            }}
          >
            {['장전', '장중', '장마감'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <button
            disabled={!owner}
            onClick={() => {
              store({ ...screens, [slot]: { items, panes: count } });
              tell(slot + ' 차트 구성을 기기에 저장했습니다.');
            }}
          >
            구성 저장
          </button>
          <button
            disabled={!screens[slot]}
            onClick={() => {
              const v = screens[slot];
              if (v && [2, 4, 6].includes(v.panes) && v.items?.length === 6 && v.items.every(valid)) {
                commit(v);
                tell(slot + ' 차트를 불러왔습니다.');
              } else tell('저장한 구성을 확인하세요.');
            }}
          >
            불러오기
          </button>
        </div>
        <small role="status">
          {issue || feedback || '프로필 설정에서 이전·다음 차트 단축키를 지정할 수 있습니다.'}
        </small>
      </div>
      <div className="dn-panels" data-count={count}>
        {items.slice(0, count).map((code, i) => (
          <Panel
            monitor={monitor}
            key={i}
            i={i}
            code={valid(code) ? code : initial.items[i]}
            watch={rows}
            pick={(v) => {
              const next = items.slice();
              next[i] = v;
              commit({ items: next, panes: count });
              if (stockCode(v)) visit(v);
            }}
          />
        ))}
      </div>
    </main>
  );
}
