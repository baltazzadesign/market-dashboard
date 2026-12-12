'use client';
import { reviewMonth } from '@/lib/strategy-report';
import { stats, type Ticket } from '@/lib/desk';
import { formatNumber as n } from '@/lib/balta-model';
import { Export } from './Export';
export function Review({ tickets, month }: { tickets: Ticket[]; month: string }) {
  const { closed, last, summary, similar, common } = reviewMonth(tickets, month),
    previous = stats(similar);
  const result =
    '청산 ' +
    summary.count +
    '건 · 승률 ' +
    n(summary.win, 1) +
    '% · 실현 손익 ' +
    n(summary.amount, 0, true) +
    '원 · 매입액 대비 ' +
    n(summary.rate, 2, true) +
    '%';
  const insight = similar.length
    ? last?.name +
      ' 진입 전 확정된 유사 거래 ' +
      similar.length +
      '건의 매입액 대비 수익률은 ' +
      n(previous.rate, 2, true) +
      '%였습니다.'
    : '최근 청산 건의 진입 이전에 완료된 거래가 3건 이상 필요합니다.';
  const repeated = common.map((g) => g.name + ' ' + g.count + '회 · ' + n(g.amount, 0, true) + '원');
  if (!month || !closed.length) return null;
  return (
    <section className="ds-card ds-stack">
      <div className="ds-line">
        <h2>{month} 월간 복기</h2>
        <Export
          file={'review-' + month}
          report={{
            title: month + ' 월간 매매 리포트',
            subtitle: [result, insight],
            panels: [],
            tables: [
              {
                title: '청산 기록',
                subtitle: '최근 30건',
                columns: ['청산일', '종목', '수량', '진입가', '청산가', '손익'].map((label) => ({ label })),
                rows: closed
                  .slice(-30)
                  .reverse()
                  .map((t) => [
                    t.closed,
                    t.name || t.code,
                    n(t.quantity),
                    n(t.entry),
                    n(t.exit),
                    n((t.exit! - t.entry) * t.quantity, 0, true),
                  ]),
              },
            ],
            notes: ['매매일지 기준 · 수수료와 세금 제외', ...repeated],
          }}
        />
      </div>
      <div>
        <strong>{result}</strong>
        <p>{insight}</p>
      </div>
      <div className="ds-rule">
        <strong>반복해서 기록한 실수</strong>
        {repeated.length ? (
          repeated.map((v) => <p key={v}>{v}</p>)
        ) : (
          <p>같은 항목이 두 번 이상 기록되지 않았습니다.</p>
        )}
      </div>
      <details>
        <summary>AI 복기 근거</summary>
        <p>
          최근 청산 거래와 진입 시간, 투입 금액, 종목, 매매 유형이 비슷한 과거 거래를 최대 5건 찾습니다.
          수익률은 수수료와 세금 제외 기준입니다.
        </p>
        {similar.map((t) => (
          <div key={t.id} className="ds-row">
            {t.date} · {t.name || t.code}
            <b>{n(stats([t]).rate, 2, true)}%</b>
          </div>
        ))}
      </details>
    </section>
  );
}
