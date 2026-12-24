'use client';
import {useListReturn} from '@/components/desk/useListReturn';
import { useDevice } from '@/components/desk/Device';
import { activePrice, emptyPrice, validPrice, type PriceFilter } from '@/lib/price-filter';
import {PriceScan} from '@/components/suite/PriceScan';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTerminalData } from '@/components/dashboard/useTerminalData';
import { request } from '@/components/desk/Personal';
import { formatNumber as n } from '@/lib/balta-model';
import {
  fields,
  matches,
  presets,
  validScreens,
  type Field,
  type Rule,
  type Saved,
  type Book,
  type Screen,
} from '@/lib/smart-money';
import css from './money.module.css';

const api = '/api/desk/smart-money';
type Payload = { book: Book; saved: Saved[] };
const names = ['전체 순위', '동반 매수 2일+', '연기금 매수 · 개인 매도', '한 주체 5일 연속'];
function Trail({ values }: { values: number[] }) {
  const max = Math.max(1, ...values.map(Math.abs));
  return (
    <svg
      width="68"
      height="34"
      viewBox="0 0 68 34"
      role="img"
      aria-label={'외국인과 기관 합계, 과거부터 ' + values.slice().reverse().join(', ') + '억원'}
    >
      <path d="M0 17 H68" stroke="var(--border)" />
      {values.map((v, i) => {
        const h = v === 0 ? 0 : Math.max(1, (Math.abs(v) * 16) / max);
        return (
          <rect
            key={i}
            x={56 - i * 13}
            y={v > 0 ? 17 - h : 17}
            width="9"
            height={h}
            rx="1.5"
            fill={v > 0 ? 'var(--up)' : 'var(--down)'}
          >
            <title>{n(v, 2, true)}억</title>
          </rect>
        );
      })}
    </svg>
  );
}
function Results({ book, saved: initial, code, screen }: { code: string; screen: string } & Payload) {
  const selected = initial.find((s) => s.name === screen);
  const [localPrice,remember,priceError] = useDevice('quote-filter',emptyPrice);
  const [custom, setCustom] = useState<PriceFilter|null>(selected?.price ?? (selected ? emptyPrice : null));
  const price = custom ?? (validPrice(localPrice)?localPrice:emptyPrice);
  const [combined, combine] = useState(!!selected?.price);
  const attach = combined && activePrice(price);
  function changePrice(value:PriceFilter) {
    setCustom(value); if(validPrice(value)) remember(value); setConfirm(''); setNotice('');
  }
  const [saved, setSaved] = useState(initial),
    [draft, setDraft] = useState<Screen>(selected ?? presets[0]),
    [name, setName] = useState(selected?.name ?? ''),
    [push,setPush]=useState(selected?.push??false),[alert, setAlert] = useState(selected?.alert ?? false),
    [q, setQuery] = useState(code),
    [limit, setLimit] = useState(30),
    [sort, setSort] = useState<Field>('score'),
    [expanded, setExpanded] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [confirm, setConfirm] = useState('');
  useListReturn('money',{draft,q,limit,sort,name,expanded,combined,price,alert,push},v=>{
    setDraft(v.draft);setQuery(v.q);setLimit(v.limit);setSort(v.sort);setName(v.name);
    setExpanded(v.expanded);combine(v.combined);setCustom(v.price);setAlert(v.alert);setPush(v.push);
  },true,v=>validPrice(v.price)&&typeof v.q==='string'&&typeof v.name==='string'&&
    typeof v.alert==='boolean'&&typeof v.push==='boolean'&&typeof v.expanded==='boolean'&&typeof v.combined==='boolean'&&
    Object.hasOwn(fields,v.sort)&&Number.isSafeInteger(v.limit)&&v.limit>0&&Array.isArray(v.draft.rules)&&
    validScreens([{...v.draft,rules:v.draft.rules.length?v.draft.rules:presets[1].rules,name:'복원',alert:false}]));
  function edit(patch: Partial<Screen>) {
    setDraft({ ...draft, ...patch });
    setLimit(30);
    setConfirm('');
    setNotice('');
  }
  function apply(s: Screen & Pick<Saved,'price'>, title = '', notify = false,send=false) {
    edit({market:s.market,mode:s.mode,rules:s.rules});
    setCustom(s.price??(title ? emptyPrice : null)); combine(!!s.price);
    setName(title);
    setAlert(notify);setPush(send);
    setQuery('');
    setSort('score');
  }
  function rule(i: number, patch: Partial<Rule>) {
    edit({ rules: draft.rules.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
  }
  const invalid = draft.rules.some((r) => !Number.isFinite(r.value) || Math.abs(r.value) > 1e8);
  const existing = saved.find((x) => x.name === name.trim());
  async function persist(remove = false) {
    const item:Saved = { market:draft.market, rules:draft.rules, mode:draft.mode, ...(attach ? {price} : {}), name: name.trim(), alert,push:alert&&push };
    const rest = saved.filter((x) => x.name !== item.name);
    const next = remove ? rest : [...rest, item];
    if (!validScreens(next)) return setNotice('이름과 조건을 1개 이상 입력하세요. 최대 12개까지 저장됩니다.');
    const action = remove ? '삭제' : '덮어쓰기';
    if (existing && confirm !== action) {
      setConfirm(action);
      setNotice('「' + item.name + '」 ' + action + ' 버튼을 한 번 더 눌러 확정하세요.');
      return;
    }
    setBusy(true);
    try {
      await request(api, { screens: next });
      setSaved(next);
      setConfirm('');
      setName(remove ? '' : item.name);
      setNotice(remove ? '삭제했습니다.' : '계정에 저장했습니다.');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '저장 실패');
    } finally {
      setBusy(false);
    }
  }
  const extraFields = [...new Set([...draft.rules.map((r) => r.field), sort])].filter((k) =>
    ['delta', 'today', 'retail'].includes(k),
  );
  const rows = invalid
    ? []
    : book.rows
        .filter(
          (r) =>
            matches(r, draft) &&
            (r.code.includes(q.trim()) || r.name.toLowerCase().includes(q.trim().toLowerCase())),
        )
        .sort((a, b) => b[sort] - a[sort]);
  return (
    <>
      <header className={'ds-line ' + css.title}>
        <div>
          <small>BALTA　/　SMART MONEY</small>
          <h1>스마트머니</h1>
        </div>
        <div>
          <b>{book.date} 장후 수급</b>
          <br />
          <small>
            최근 5거래일 · {n(book.rows.length)} / {n(book.total)}종목 분석
          </small>
        </div>
      </header>
      <section className={'ds-card ds-stack ' + css.editor}>
        <div className="ds-line">
          <h2>복합 조건검색</h2>
          <div className="ds-options">
            {presets.map((p, i) => (
              <button
                key={i}
                aria-pressed={
                  JSON.stringify(draft.rules) === JSON.stringify(p.rules) &&
                  draft.mode === p.mode &&
                  draft.market === p.market
                }
                onClick={() => apply(p)}
              >
                {names[i]}
              </button>
            ))}
          </div>
        </div>
        {saved.length > 0 && (
          <div className="ds-options">
            <small>내 조건식</small>
            {saved.map((s) => (
              <button key={s.name} onClick={() => apply(s, s.name, s.alert,s.push)}>
                {s.name}
                {s.price ? ' · 가격 결합' : ''}{s.alert ? ' · 알림' : ''}
              </button>
            ))}
          </div>
        )}
        <div className="ds-line">
          <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? '편집 접기' : '조건 편집 · 저장'} {expanded ? '−' : '＋'}
          </button>
          <small>
            {draft.market === 'all' ? '전체 시장' : draft.market.toUpperCase()} ·{' '}
            {attach && '가격·거래량 결합 · '}{draft.rules.length
              ? draft.rules
                  .map(
                    (r) =>
                      fields[r.field] +
                      (r.op === 'gte' ? ' ≥ ' : ' ≤ ') +
                      (Number.isFinite(r.value) ? r.value : '—'),
                  )
                  .join(' ' + draft.mode + ' ')
              : '조건 없음'}
          </small>
        </div>
        {expanded && (
          <>
            <div className="ds-options">
              <select
                aria-label="시장"
                value={draft.market}
                onChange={(e) => edit({ market: e.target.value as Screen['market'] })}
              >
                <option value="all">전체 시장</option>
                <option value="kospi">KOSPI</option>
                <option value="kosdaq">KOSDAQ</option>
              </select>
              {(['AND', 'OR'] as const).map((mode) => (
                <button key={mode} aria-pressed={draft.mode === mode} onClick={() => edit({ mode })}>
                  {mode === 'AND' ? '모두 충족' : '하나 이상'} · {mode}
                </button>
              ))}
              <button
                disabled={draft.rules.length >= 8}
                onClick={() => edit({ rules: [...draft.rules, { field: 'score', op: 'gte', value: 40 }] })}
              >
                ＋ 조건 추가
              </button>
            </div>
            {draft.rules.map((r, i) => (
              <div key={i} className={css.rule}>
                <select
                  aria-label={'지표 ' + (i + 1)}
                  value={r.field}
                  onChange={(e) => rule(i, { field: e.target.value as Field })}
                >
                  {Object.entries(fields).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={'비교 ' + (i + 1)}
                  value={r.op}
                  onChange={(e) => rule(i, { op: e.target.value as Rule['op'] })}
                >
                  <option value="gte">≥ 이상</option>
                  <option value="lte">≤ 이하</option>
                </select>
                <input
                  aria-label={'기준값 ' + (i + 1)}
                  type="number"
                  step="any"
                  value={Number.isFinite(r.value) ? r.value : ''}
                  onChange={(e) => rule(i, { value: e.target.valueAsNumber })}
                />
                <button
                  aria-label={'조건 삭제 ' + (i + 1)}
                  onClick={() => edit({ rules: draft.rules.filter((_, k) => k !== i) })}
                >
                  ×
                </button>
              </div>
            ))}
            {invalid && <p role="alert">기준값에 ±1억 이내의 숫자를 입력하세요.</p>}
            <label className="ds-line"><span><input type="checkbox" checked={combined} onChange={e=>{combine(e.target.checked);setConfirm('');setNotice('')}}/> 가격·거래량도 함께 저장하고 알림에 적용</span></label>
            {combined && <small>장후 수급일 일봉 기준으로 두 거래일의 결합 조건을 비교합니다. 가격은 한 번에 최대 40종목씩 확인하며, 미확인 종목은 푸시에서 제외합니다. 알림센터에서 추가로 확인할 수 있습니다. 시총은 조회 시점의 상장주식수 기준입니다. {!attach && '아래에서 가격 조건을 먼저 지정하세요.'}</small>}
            <PriceScan rows={rows} prefs={price} save={changePrice} error={priceError} date={combined?book.date:''}/>
            <div className={css.saves}>
              <div className="ds-options">
                <input
                  aria-label="조건식 이름"
                  placeholder="조건식 이름"
                  maxLength={28}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setConfirm('');
                    setNotice('');
                  }}
                />
                <label>
                  <input
                    type="checkbox"
                    checked={alert}
                    onChange={(e) => {
                      setAlert(e.target.checked);if(!e.target.checked)setPush(false);
                      setConfirm('');
                    }}
                  />{' '}
                  신규 편입 알림
                </label>
                {alert&&<label><input type="checkbox" checked={push} onChange={e=>{setPush(e.target.checked);setConfirm('')}}/>다음 거래일 09:05 기기 푸시</label>}
                <button
                  disabled={busy || invalid || (combined && (!attach||!validPrice(price))) || !draft.rules.length || !name.trim()}
                  onClick={() => persist()}
                >
                  {existing ? '덮어쓰기' : '조건 저장'}
                </button>
                {existing && (
                  <button disabled={busy} onClick={() => persist(true)}>
                    삭제
                  </button>
                )}
                <Link href="/alerts">알림센터 ↗</Link>
              </div>
              <small role="status">
                {notice ||
                  '기기 푸시는 알림센터의 기기 등록과 장중 알림 활성화가 필요합니다. 방해 금지와 목표가 전용 설정을 따릅니다.'}
              </small>
            </div>
          </>
        )}{' '}
      </section>
      <section className="ds-stack">
        <div className="ds-line">
          <h2 aria-live="polite">
            수급 일치 <span className={css.gold}>{n(rows.length)}</span>
          </h2>
          <div className={'ds-options ' + css.search}>
            <input
              aria-label="결과 내 종목 검색"
              type="search"
              placeholder="종목명 또는 코드"
              value={q}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(30);
              }}
            />
            <select
              aria-label="내림차순 정렬"
              value={sort}
              onChange={(e) => setSort(e.target.value as Field)}
            >
              {Object.entries(fields).map(([k, v]) => (
                <option key={k} value={k}>
                  {v} ↓
                </option>
              ))}
            </select>
          </div>
        </div>
        {!expanded && <PriceScan rows={rows} prefs={price} save={changePrice} error={priceError} date={combined?book.date:''}/>}
        <div className={css.table}>
          <div className={css.line}>
            <span>종목</span>
            <span>수급 / 60</span>
            <span>외국인</span>
            <span>기관</span>
            <span>연기금</span>
            <span>합계 (억)</span>
            <span>5일 흐름</span>
          </div>
          {rows.slice(0, limit).map((r, i) => (
            <a key={r.code} data-stock-code={r.code} href={'/stock-flow?code=' + r.code} className={css.line}>
              <div className={css.stock}>
                <small>{i + 1}</small>
                <div>
                  <strong>{r.name}</strong>
                  <small>
                    {r.market.toUpperCase()} · {r.code}
                  </small>
                </div>
              </div>
              <div className={css.gold}>
                <strong>
                  {r.score}
                  <small className={css.mobile}>수급 / 60</small>
                </strong>
                <div className={css.track}>
                  <i style={{ width: (r.score / 60) * 100 + '%' }} />
                </div>
              </div>
              {[r.foreign, r.institution, r.pension, r.combined].map((v, j) => (
                <div key={j}>
                  <small className={css.mobile}>{['외국인', '기관', '연기금', '합계'][j]}</small>
                  <b style={{ color: v > 0 ? 'var(--up)' : v < 0 ? 'var(--down)' : 'inherit' }}>
                    {n(v, Math.abs(v) < 1 ? 2 : 1, true)}
                  </b>
                  <small>
                    {j === 0
                      ? r.fr + '일 연속'
                      : j === 1
                        ? r.ir + '일 연속'
                        : j === 3
                          ? '동반 ' + r.both + '일'
                          : ''}
                  </small>
                </div>
              ))}
              <Trail values={r.trail} />
              {extraFields.length > 0 && (
                <small className={css.extras}>
                  {extraFields.map((k) => fields[k] + ' ' + n(r[k], 2, true)).join('　·　')}
                </small>
              )}
            </a>
          ))}
          {!rows.length && (
            <div className="ds-card">
              {!book.rows.length
                ? '연속 5거래일 수급 자료가 부족합니다.'
                : invalid
                  ? '조건값을 확인해 주세요.'
                  : '일치하는 종목이 없습니다.'}{' '}
              <button onClick={() => apply(presets[0])}>초기화</button>
            </div>
          )}
        </div>
        {limit < rows.length && (
          <button onClick={() => setLimit(limit + 30)}>
            다음 {Math.min(30, rows.length - limit)}종목 더 보기
          </button>
        )}
      </section>
      <small>
        금액은 5일 누적 순매수(억원)입니다. 막대는 종목별 외인·기관 일별 합계이며 오른쪽이 최신입니다. 연속
        매수는 최대 5일입니다.
      </small>
      <details className="ds-card">
        <summary>점수 산식과 데이터 범위</summary>
        <p>
          외국인 25점, 기관 20점, 연기금 15점입니다. 각 주체의 누적 순매수가 양수이면 순매수 일수 비율과 누적
          순매수액 ÷ 일별 순매수 절댓값 합계의 평균에 배점을 곱해 반올림합니다. 나머지는 0점입니다. 동점은
          외인·기관 합계순입니다.
        </p>
        <p>
          연기금은 기관의 일부로 점수에는 별도 가중하고 합계에는 중복 가산하지 않습니다. 외인·기관·연기금·개인
          중 하루라도 누락된 종목은 제외합니다. 종목을 누르면 가격·거래량을 포함한 종합 점수를 확인할 수
          있습니다. 실제 매집이나 수익을 보장하는 신호가 아닙니다.
        </p>
      </details>
    </>
  );
}
function Workspace() {
  const params = useSearchParams();
  const { data, error, refresh } = useTerminalData<Payload>(
    api + '?context=' + encodeURIComponent(params.toString().slice(0, 100)),
    0,
  );
  return (
    <main className="ds ds-page">
      {error ? (
        <div role="alert">
          {error} <button onClick={refresh}>다시 조회</button>
        </div>
      ) : data ? (
        <Results
          key={params.toString()}
          {...data}
          code={params.get('code') || ''}
          screen={params.get('screen') || ''}
        />
      ) : (
        <div role="status">스마트머니 순위 계산 중…</div>
      )}
    </main>
  );
}
export default function Page() {
  return (
    <Suspense fallback={<main className="ds ds-page">수급 자료 준비 중…</main>}>
      <Workspace />
    </Suspense>
  );
}
