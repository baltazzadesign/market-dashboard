'use client';
import { useState } from 'react';
import { useTerminalData } from '../dashboard/useTerminalData';
import type { StockFlowResponse } from '@/lib/stock-flow-model';
import type { Ticket } from '@/lib/desk';
import { afterClose } from '@/lib/practice';
import { formatNumber as n, kstParts } from '@/lib/balta-model';

export function AfterTrade({ ticket: t }: { ticket: Ticket }) {
  const [active, set] = useState(false);
  const { data, error, loading } = useTerminalData<StockFlowResponse>(
    active ? '/api/market/stock-flow?range=1Y&code=' + t.code : null,
    0,
  );
  const now = kstParts();
  const bars = (data?.rows || []).filter((b) => b.date < now.date || (b.date === now.date && now.minute > 930));
  const parts = [
    { date: t.date, label: '매수', price: t.entry },
    ...(t.exit ? [{ date: t.closed, label: '매도', price: t.exit }] : []),
  ];
  return (
    <details onToggle={(e) => set(e.currentTarget.open)}>
      <summary>매매 복기 · 이후 주가</summary>
      {loading || error ? (
        <p>{error || '종가 조회 중'}</p>
      ) : (
        parts.map((a) => {
          const values = afterClose(bars, a.date, a.price),
            five = values.at(-1)?.rate;
          return (
            <div key={a.label} className="ds-rule">
              <strong>{a.label} 가격 대비</strong>
              <p>
                {values.length
                  ? values
                      .map((v) => 'D+' + v.day + ' ' + (v.rate == null ? '대기' : n(v.rate, 2, true) + '%'))
                      .join('　')
                  : '해당 거래일 가격 기록 없음'}
              </p>
              {five != null && (
                <small>
                  {a.label} 5거래일 뒤 종가는 기록한 가격보다{' '}
                  {five === 0
                    ? '변동이 없었습니다.'
                    : n(Math.abs(five), 2) + '% ' + (five > 0 ? '높았습니다.' : '낮았습니다.')}
                </small>
              )}
            </div>
          );
        })
      )}
      <small>최근 1년간 관측 일봉 기준 · 수수료와 기업행동 미반영</small>
    </details>
  );
}
