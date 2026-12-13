'use client';
import { useMemo, useState } from 'react';
import { useTerminalData } from '../dashboard/useTerminalData';
import { aiStrategies, performance, type AiResearchPayload } from '@/lib/balta-ai-dashboard';
import { type Filter, labels, evaluateFilter } from '@/lib/strategy-report';
import { lossProfile } from '@/lib/desk-insights';
import { formatNumber as n } from '@/lib/balta-model';
import type { Ticket } from '@/lib/desk';
const pct = (x: number | null) => (x == null ? '—' : n(x, 2, true) + '%');
function Journal() {
  const { data, error } = useTerminalData<{ items: Ticket[] }>('/api/desk?view=journal', 0);
  const rows = (data?.items ?? []).filter((x) => x.exit != null && x.entry > 0);
  const groups = new Map<string, number[]>();
  for (const t of rows) {
    const rate = (t.exit! / t.entry - 1) * 100;
    for (const k of [
      t.minute < 600 ? '10시 이전' : t.minute < 720 ? '10~12시' : t.minute < 840 ? '12~14시' : '14시 이후',
      t.pattern && '전략 · ' + t.pattern,
      t.mistake && '기록한 실수 · ' + t.mistake,
    ].filter(Boolean)) {
      const list = groups.get(k) ?? [];
      list.push(rate);
      groups.set(k, list);
    }
  }
  const worst = [...groups]
    .filter(([, v]) => v.length >= 3)
    .map(([k, v]) => ({ k, n: v.length, count: v.filter((x) => x < 0).length, avg: performance(v).mean }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count / b.n - a.count / a.n)
    .slice(0, 6);
  return (
    <div className="ds-stack">
      <h3>내 매매일지 · 반복 손실 구간</h3>
      {worst.map((r) => (
        <div className="ds-row" key={r.k}>
          <b>{r.k}</b>
          <span>
            손실 {r.count}/{r.n}건 · 평균 {pct(r.avg)}
          </span>
        </div>
      ))}
      <small>
        {error ||
          '전체 청산 기록에서 3건 이상 있는 시간대·전략·실수만 비교합니다. 진입가 대비 단순 수익률이며 비용은 제외합니다.'}
      </small>
    </div>
  );
}
export function Matrix({ data, f }: { data: AiResearchPayload; f: Filter }) {
  const [open, set] = useState(false);
  const matrix = useMemo(
    () =>
      !open
        ? []
        : aiStrategies.map((strategy) => {
            const r = evaluateFilter(data, { ...f, strategy });
            const sessions = [...new Set(r.picks.map((x) => x.date))].sort();
            const split = sessions[Math.floor(sessions.length * 0.7)];
            const outcomes = (test: boolean) =>
              performance(
                r.picks.flatMap((x) =>
                  x.rate != null && (test ? x.date >= split : x.date < split && x.exit && x.exit < split)
                    ? [x.rate]
                    : [],
                ),
              );
            const gap = lossProfile(r.picks).find(
              (g) => g.yes.n >= 5 && g.no.n >= 5 && g.gap !== null && g.gap > 0,
            );
            return { strategy, r, early: outcomes(false), late: outcomes(true), gap, split };
          }),
    [data, f, open],
  );
  return (
    <section className="ds-card ds-stack">
      <div className="ds-line">
        <h2>전략 자동 비교 · 손실 패턴</h2>
        <button aria-expanded={open} onClick={() => set(!open)}>
          {open ? '접기' : '5개 전략 비교'}
        </button>
      </div>
      {open && (
        <>
          <small>
            실험실의 현재 조건 · D+{f.horizon} · 비용 {f.fee}%p 차감 · 전략별 신호일을 앞 70%와 뒤 30%로
            나눕니다. 경계를 넘는 앞 구간 거래는 구간 비교에서 제외합니다.
          </small>
          {matrix.map(({ strategy, r, early, late, gap, split }) => (
            <div key={strategy} className="ds-stack bt-strategy">
              <div className="ds-line">
                <b>{labels[strategy]}</b>
                <small>
                  평가 {r.observations} / 후보 {r.picks.length}
                </small>
              </div>
              <div className="bt-metrics">
                <span>승률 {r.winRate == null ? '—' : n(r.winRate, 1) + '%'}</span>
                <span>평균 {pct(r.mean)}</span>
                <span>
                  개별 최대 낙폭 {pct(r.worst)} ({r.coverage}건)
                </span>
              </div>
              <small>
                앞 구간 {pct(early.mean)} ({early.observations}건)　/　{split ?? '—'} 이후 {pct(late.mean)} (
                {late.observations}건)
              </small>
              <p>
                {gap
                  ? gap.label +
                    ' 그룹의 손실률이 비교군보다 ' +
                    n(gap.gap, 1) +
                    '%p 높았습니다. (' +
                    gap.yes.n +
                    '건 / ' +
                    gap.no.n +
                    '건)'
                  : '각 5건 이상인 두 그룹에서 두드러진 손실률 증가가 확인되지 않았습니다.'}
              </p>
            </div>
          ))}
          <small>
            기록된 후보와 청산 결과의 연관성입니다. 손실 원인을 확정하거나 미래 성과를 예측하지 않습니다.
          </small>
          <Journal />
        </>
      )}
    </section>
  );
}
