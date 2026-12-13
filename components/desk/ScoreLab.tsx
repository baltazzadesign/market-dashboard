'use client';
import { useMemo, useState } from 'react';
import { useDesk } from './Personal';
import { useTerminalData } from '../dashboard/useTerminalData';
import { formatNumber as n, minuteLabel } from '@/lib/balta-model';
import { aiStrategies, type AiResearchPayload } from '@/lib/balta-ai-dashboard';
import { regimeTypes, regimeLabels } from '@/lib/balta-ai-regime';
import { baseFilter, evaluateFilter, labels, type Filter } from '@/lib/strategy-report';
import {
  rate,
  horizons,
  mean,
  known,
  journalStudy,
  type Audit,
  type Observation,
  type Session,
} from '@/lib/market-dna';
import type { Ticket } from '@/lib/desk';
const pct = (v: number | null) => (known(v) ? n(v, 2, true) + '%' : '—');
export function Scan({ value: f, edit }: { value: Filter; edit: (f: Partial<Filter>) => void }) {
  const { owner } = useDesk(),
    [message, say] = useState('');
  const key = 'balta.screen.' + owner;
  return (
    <details className="ds-rule">
      <summary>조건검색식 편집 · 모두 충족</summary>
      <div className="br-filter">
        {(['foreign', 'institution', 'pension', 'score'] as const).map((v, i) => (
          <label key={v}>
            {
              ['외국인 순매수 하한 · 억', '기관 순매수 하한 · 억', '연기금 순매수 하한 · 억', '전략 점수 하한'][
                i
              ]
            }
            <input
              type="number"
              step="any"
              placeholder="제한 없음"
              value={f[v] ?? ''}
              onChange={(e) => {
                edit({ [v]: e.target.value === '' ? null : +e.target.value });
                say('');
              }}
            />
          </label>
        ))}
      </div>
      <div className="ds-options">
        <button
          disabled={!owner}
          onClick={() => {
            try {
              localStorage.setItem(key, JSON.stringify(f));
              say('이 기기에 현재 검색식을 저장했습니다.');
            } catch {
              say('저장할 수 없습니다.');
            }
          }}
        >
          검색식 저장
        </button>
        <button
          disabled={!owner}
          onClick={() => {
            try {
              const v = JSON.parse(localStorage.getItem(key) || 'null');
              if (
                !v ||
                !aiStrategies.includes(v.strategy) ||
                ![0, 1, 3, 5].includes(v.horizon) ||
                !Number.isFinite(v.fee) ||
                !Number.isInteger(v.limit)
              )
                throw Error();
              edit({ ...baseFilter, ...v });
              say('저장한 검색식을 적용했습니다.');
            } catch {
              say('저장된 검색식이 없습니다.');
            }
          }}
        >
          불러오기
        </button>
      </div>
      <small>
        {message ||
          '기존 연구 전략이 선정한 후보에서만 필터링합니다. 수치가 없는 후보는 해당 조건을 켰을 때 제외됩니다.'}
      </small>
    </details>
  );
}
export function Compare({
  data,
  f,
  edit,
}: {
  data: AiResearchPayload;
  f: Filter;
  edit: (f: Partial<Filter>) => void;
}) {
  const results = useMemo(
    () =>
      regimeTypes.map((regime) => ({
        regime,
        all: aiStrategies
          .flatMap((strategy) => {
            if (!data.signals.some((s) => s.strategy === strategy)) return [];
            const report = evaluateFilter(data, { ...f, strategy, regime });
            return report.observations
              ? [{ strategy, avg: report.mean!, wins: report.winRate, n: report.observations }]
              : [];
          })
          .sort((a, b) => b.avg - a.avg),
      })),
    [data, f],
  );
  const report = useMemo(() => evaluateFilter(data, f), [data, f]);
  const done = report.picks.filter((x) => x.rate != null),
    losses = done.filter((x) => x.rate! < 0);
  const buckets = ['외인·기관 동반 순매수', '연기금 순매도', '전일 대비 합산 수급 둔화', '코스닥'];
  const profile = buckets
    .flatMap((label, j) => {
      const observed = done.filter((x) => x.flags[j] != null);
      const matched = observed.filter((x) => x.flags[j]);
      if (!matched.length) return [];
      const failed = matched.filter((x) => x.rate! < 0).length;
      return [{ label, failed, total: matched.length, p: (failed * 100) / matched.length }];
    })
    .sort((a, b) => b.p - a.p);
  return (
    <section className="ds-card ds-stack">
      <h2>장세별 전략 비교</h2>
      <small>
        전일 장세별로 같은 조건과 비용을 적용해 평균 수익률 순으로 정렬합니다. 평가 자료가 있는 전략만
        표시합니다.
      </small>
      {results
        .filter((x) => x.all.length)
        .map((x) => (
          <div key={x.regime} className="ds-rule">
            <h3>{regimeLabels[x.regime]}</h3>
            {x.all.map((v) => (
              <button
                className="ds-row dn-wide"
                key={v.strategy}
                onClick={() => edit({ regime: x.regime, strategy: v.strategy })}
              >
                <b>{labels[v.strategy]}</b>
                <span>
                  평균 {pct(v.avg)}　승률 {n(v.wins, 1)}% · {v.n}건
                </span>
              </button>
            ))}
          </div>
        ))}
      {!done.length && <p>현재 조건에서 평가가 끝난 사례가 없습니다.</p>}
      <h2>손실 후보의 공통점</h2>
      <small>
        {labels[f.strategy]} · 조건 내 손실 {losses.length} / {done.length}건 · 특성별 손실 비율이며 인과관계는
        확인되지 않습니다.
      </small>
      {profile.map((x) => (
        <div className="ds-row" key={x.label}>
          <span>{x.label}</span>
          <b>
            {n(x.p, 1)}%　{x.failed} / {x.total}건
          </b>
        </div>
      ))}
    </section>
  );
}
export function AuditTable() {
  const { data, error } = useTerminalData<{ items: Audit[] }>('/api/desk/dna?view=signals', 180000);
  const rows = data?.items || [];
  return (
    <section className="ds-card ds-stack dn-private">
      <h2>AI 매매 · 분 단위 사후평가</h2>
      <small>
        본인 화면과 알림에서 관측한 진입 후보 · 최근 30일 최대 200건 · 신호 확정 분봉 종가 대비 수익률입니다.
        비용 제외, 누락·장 종료·대기 구간은 집계에서 제외합니다.
      </small>
      {rows.length ? (
        <div className="ax-scroll">
          <table className="ax-flows">
            <thead>
              <tr>
                <th>신호</th>
                {horizons.map((h) => (
                  <th key={h}>+{h}분</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>평균</th>
                {horizons.map((h) => {
                  const values = rows.flatMap((x) => {
                    const close = x[`p${h}`];
                    return close ? [rate(close, x.price)] : [];
                  });
                  return (
                    <td key={h}>
                      {pct(mean(values))} · {values.length}건
                    </td>
                  );
                })}
              </tr>
              {rows.map((x) => (
                <tr key={x.trade_date + x.code + x.minute}>
                  <th>
                    <a data-stock-code={x.code} href={'/stock-flow?code=' + x.code}>
                      {x.trade_date.slice(5)}　{minuteLabel(x.minute)}　{x.code}
                    </a>
                  </th>
                  {horizons.map((h) => {
                    const close = x[`p${h}`];
                    return (
                      <td key={h}>
                        {close ? pct(rate(close, x.price)) : x.minute + h > 930 ? '장 종료' : '—'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>{error || '신규 후보가 기록되면 평가가 시작됩니다.'}</p>
      )}
    </section>
  );
}
export function Habit({ tickets }: { tickets: Ticket[] }) {
  const [open, set] = useState(false);
  const { data, error } = useTerminalData<{ bars: Observation[]; days: Session[] }>(
    open ? '/api/desk/dna' : null,
    0,
  );
  const report = journalStudy(tickets, data?.bars || [], data?.days || []);
  if (!report.trades.length) return null;
  const won = (v: number | null) => (v == null ? '—' : n(v) + '원');
  return (
    <section className="ds-card ds-stack">
      <h2>개인 투자 성적표</h2>
      <div className="dn-stats">
        {[
          ['승률', report.win == null ? '—' : n(report.win, 1) + '%'],
          ['손익비', report.payoff == null ? '—' : n(report.payoff, 2) + '배'],
          ['거래당 기대손익', won(report.expectancy)],
          ['실현 최대낙폭', won(report.drawdown)],
          ['평균 보유기간', n(report.hold, 2) + '일'],
          ['청산', report.trades.length + '건'],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <small>
        선택 기간의 청산 거래 기준 · 낙폭은 누적 실현손익의 고점 대비 최대 하락액, 손익비는 평균 이익과 평균
        손실 절댓값의 비율입니다.
      </small>
      <details onToggle={(e) => set(e.currentTarget.open)}>
        <summary>매매 습관 진단</summary>
        {data ? (
          <>
            {(['chase', 'early', 'late'] as const).map((k, j) => {
              const items = report.trades.filter((x) => x[k] != null),
                count = items.filter((x) => x[k]).length;
              return (
                <div className="ds-row" key={k}>
                  <span>
                    {
                      [
                        '추격 진입 후보 · 전일 종가보다 3% 이상 높게 매수',
                        '조기 익절 후보 · 익절 3거래일 뒤 3% 이상 추가 상승',
                        '장기 손실 보유 · 72시간 이상 보유 후 손실 청산',
                      ][j]
                    }
                  </span>
                  <strong>{items.length ? count + ' / ' + items.length + '건' : '비교 자료 없음'}</strong>
                </div>
              );
            })}
            <small>
              연구용 보관 종가와 일치하는 날에 비교합니다. 개인의 매매 의도나 손절 기준을 추정하지 않습니다.
            </small>
          </>
        ) : (
          <p>{error || '자료 확인 중'}</p>
        )}
      </details>
    </section>
  );
}
