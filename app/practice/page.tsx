'use client';
import Link from 'next/link';
import { useState, useEffect } from 'react';
import { aiStrategies, type AiResearchPayload, type AiStrategy } from '@/lib/balta-ai-dashboard';
import { formatNumber as n, kstParts, moveDate, isValidDate } from '@/lib/balta-model';
import { advance, emptyWallet, paper, type PaperPlan } from '@/lib/practice';
import type { StockFlowResponse, StockBar } from '@/lib/stock-flow-model';
import { labels } from '@/lib/strategy-report';
import { useTerminalData } from '@/components/dashboard/useTerminalData';
import { useDesk, useWatch } from '@/components/desk/Personal';

function Model({ owner, data }: { owner: string; data: AiResearchPayload }) {
  const key = 'balta.practice.' + owner;
  const min = moveDate(data.asOf, -29);
  const [p, set] = useState<PaperPlan>({ strategy: 'FLOW_V1', cash: 10000000, cost: 0, limit: 3, start: min });
  const [note, tell] = useState('');
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(key) || 'null');
      if (
        v &&
        isValidDate(v.start) &&
        aiStrategies.includes(v.strategy) &&
        v.limit >= 1 &&
        v.limit <= 10 &&
        v.cost >= 0 &&
        v.cost <= 10 &&
        v.cash > 0
      )
        set(v);
    } catch {}
  }, [key]);
  const ok =
    p.cash > 0 &&
    p.cash <= 1e11 &&
    Number.isInteger(p.cash) &&
    p.cost >= 0 &&
    p.cost <= 10 &&
    isValidDate(p.start) &&
    p.start >= min &&
    p.start <= data.asOf;
  const { balance, days } = paper(data, p);
  function change(v: Partial<PaperPlan>) {
    set({ ...p, ...v });
    tell('');
  }
  return (
    <>
      <section className="ds-card ds-stack">
        <h2>AI 가상 계좌</h2>
        <div className="ds-grid">
          <label>
            전략
            <select value={p.strategy} onChange={(e) => change({ strategy: e.target.value as AiStrategy })}>
              {aiStrategies.map((s) => (
                <option value={s} key={s}>
                  {labels[s]}
                </option>
              ))}
            </select>
          </label>
          <label>
            시작일
            <input
              type="date"
              value={p.start}
              min={min}
              max={data.asOf}
              onChange={(e) => change({ start: e.target.value })}
            />
          </label>
          <label>
            시작 자금 · 원
            <input
              type="number"
              value={p.cash || ''}
              min="1"
              onChange={(e) => change({ cash: +e.target.value })}
            />
          </label>
          <label>
            상위 종목 수
            <select value={p.limit} onChange={(e) => change({ limit: +e.target.value })}>
              {[1, 3, 5, 10].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            왕복 비용 · %
            <input
              type="number"
              value={p.cost}
              min={0}
              max={10}
              step=".01"
              onChange={(e) => change({ cost: +e.target.value })}
            />
          </label>
        </div>
        <small>
          최근 30일 내 장 시작 전 확정된 후보에 균등 배분합니다. 시가에 정수 주 매수, 종가에 전량 매도하고
          비용을 뺀 잔액을 다음 날에 사용합니다. 미평가 종목이 있으면 그날부터 정산을 보류합니다.
        </small>
        <div className="ds-options">
          <button
            disabled={!ok}
            onClick={() => {
              try {
                localStorage.setItem(key, JSON.stringify(p));
                tell('이 기기에 조건을 저장했습니다.');
              } catch {
                tell('설정 저장 실패');
              }
            }}
          >
            조건 저장
          </button>
          <button onClick={() => change({ start: min })}>최근 30일</button>
          {note}
        </div>
      </section>
      {ok ? (
        <section className="ds-card ds-stack ax-lead">
          <small>정산 잔액 · 매번 보관된 신호로 재계산</small>
          <h2>
            {n(balance)}원　{n((balance / p.cash - 1) * 100, 2, true)}%
          </h2>
          {!days.length && <p>해당 기간에 장전 확정된 후보가 없습니다.</p>}
          {days
            .slice()
            .reverse()
            .map((d) => (
              <details key={d.date}>
                <summary>
                  {d.date}　{d.pnl == null ? '평가 대기' : n(d.pnl, 0, true) + '원'}　/　{n(d.balance)}원
                </summary>
                {d.trades.map((t) => (
                  <div className="ds-row" key={t.name}>
                    <span>
                      {t.name}　{t.quantity != null ? t.quantity + '주' : ''}
                    </span>
                    <b>{t.pnl == null ? '대기' : n(t.pnl, 0, true) + '원'}</b>
                  </div>
                ))}
              </details>
            ))}
        </section>
      ) : (
        <p>최근 30일 안의 날짜와 자금, 비용을 확인하세요.</p>
      )}
    </>
  );
}
function Replay({ rows, label }: { rows: StockBar[]; label: string }) {
  const [index, step] = useState(9),
    [wallet, trade] = useState(emptyWallet);
  if (rows.length < 12) return <p>일봉이 12개 이상 있는 종목을 선택하세요.</p>;
  const shown = rows.slice(0, index + 1),
    last = shown.at(-1)!,
    end = index === rows.length - 1;
  const prices = shown.map((v) => v.close),
    lo = Math.min(...prices),
    span = Math.max(...prices) - lo || 1;
  function next(action: Parameters<typeof advance>[2]) {
    if (end) return;
    trade(advance(wallet, rows[index + 1], action));
    step(index + 1);
  }
  return (
    <section className="ds-card ds-stack ax-lead">
      <div className="ds-line">
        <h2>{end ? label + ' · 연습 종료' : '블라인드 일봉'}</h2>
        <small>
          {index + 1} / {rows.length}　{last.date}
        </small>
      </div>
      <svg className="ax-chart" viewBox="0 0 600 190" role="img" aria-label="현재 공개된 종가 추이">
        {[24, 94, 164].map((y) => (
          <path key={y} d={'M 8 ' + y + ' H592'} stroke="currentColor" opacity=".12" />
        ))}
        <polyline
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.7"
          points={prices
            .map((p, i) => 10 + (580 * i) / index + ',' + (164 - (140 * (p - lo)) / span))
            .join(' ')}
        />
      </svg>
      <div className="ds-row">
        <b>종가 {n(last.close)}원</b>
        <span>보유 {n(wallet.shares)}주</span>
      </div>
      <div className="ds-row">
        평가자산 <b>{n(wallet.cash + last.close * wallet.shares)}원</b>
      </div>
      <div className="ds-options">
        {!end && (
          <>
            <button disabled={!!wallet.shares} onClick={() => next('매수')}>
              다음 시가 매수
            </button>
            <button disabled={!wallet.shares} onClick={() => next('매도')}>
              다음 시가 매도
            </button>
            <button className="ds-gold" onClick={() => next('관망')}>
              하루 진행
            </button>
          </>
        )}
        <button
          onClick={() => {
            trade(emptyWallet);
            step(9);
          }}
        >
          처음부터
        </button>
      </div>
      <small>
        가상 1,000만원으로 시작합니다. 다음 일봉 시가에 전액 매수 또는 전량 매도합니다. 마지막 날 보유분은
        종가로 평가합니다. 비용·슬리피지·기업행동 제외.
      </small>
      {wallet.fills
        .slice()
        .reverse()
        .map((f) => (
          <div key={f.date} className="ds-row">
            <span>
              {f.date}　{f.side}
            </span>
            <span>
              {n(f.price)}원 · {n(f.quantity)}주
            </span>
          </div>
        ))}
    </section>
  );
}
function Blind() {
  const { rows } = useWatch();
  const [code, set] = useState('005930'),
    [chosen, choose] = useState('');
  const { data, error, loading } = useTerminalData<StockFlowResponse>(
    chosen ? '/api/market/stock-flow?range=3M&code=' + chosen : null,
    0,
  );
  const now = kstParts();
  return (
    <>
      <section className="ds-card ds-stack">
        <h2>연습 종목</h2>
        <div className="ds-options">
          <input
            aria-label="종목코드"
            value={code}
            inputMode="numeric"
            maxLength={6}
            onChange={(e) => set(e.target.value)}
          />
          <button disabled={!/^\d{6}$/.test(code)} onClick={() => choose(code)}>
            시작
          </button>
        </div>
        <div className="ds-options">
          {rows.slice(0, 6).map((r) => (
            <button
              key={r.code}
              onClick={() => {
                set(r.code);
                choose(r.code);
              }}
            >
              {r.name}
            </button>
          ))}
        </div>
        <small>최근 3개월의 첫 10개 일봉부터 시작합니다. 종목을 바꾸면 기록이 초기화됩니다.</small>
      </section>
      {error && <p>{error}</p>}
      {loading && <p>일봉 조회 중</p>}
      {data && (
        <Replay
          key={chosen}
          label={data.name}
          rows={data.rows.filter((x) => x.date < now.date || (x.date === now.date && now.minute > 930))}
        />
      )}
    </>
  );
}
export default function Practice() {
  const [blind, select] = useState(false),
    { owner } = useDesk();
  const { data, error } = useTerminalData<AiResearchPayload>(
    blind ? null : '/api/ai-research?days=30&view=score',
    300000,
  );
  return (
    <main className="ds ds-page ax-sensitive">
      <div className="ds-line">
        <div>
          <small>PAPER TRADING　/　실제 주문 없음</small>
          <h1>모의매매</h1>
        </div>
        <Link href="/lab">신호 성적표 ↗</Link>
      </div>
      <div className="ds-options">
        <button aria-pressed={!blind} onClick={() => select(false)}>
          AI 전략
        </button>
        <button aria-pressed={blind} onClick={() => select(true)}>
          블라인드 복기
        </button>
      </div>
      {blind ? (
        <Blind />
      ) : data && owner ? (
        <Model data={data} owner={owner} />
      ) : (
        <p>{error || '신호 기록 확인 중'}</p>
      )}
    </main>
  );
}
