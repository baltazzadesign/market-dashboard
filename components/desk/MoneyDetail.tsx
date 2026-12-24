'use client';
import Link from 'next/link';
import { useTerminalData } from '../dashboard/useTerminalData';
import { formatNumber as n } from '@/lib/balta-model';
import type { StockBar } from '@/lib/stock-flow-model';
import { type Detail, type Alerts, detailScore } from '@/lib/smart-money';
const api = '/api/desk/smart-money';
export function MoneyDetail({ code, bars }: { code: string; bars: StockBar[] }) {
  const { data, error, refresh } = useTerminalData<Detail>(api + '?code=' + code, 0);
  if (error)
    return (
      <small>
        스마트머니 조회 실패 <button onClick={refresh}>재시도</button>
      </small>
    );
  if (!data) return <small>5일 수급 확인 중…</small>;
  const row = data.row;
  if (!row) return <small>{data.date} 기준 5거래일 수급 자료가 부족합니다.</small>;
  const extra = detailScore(data, bars);
  return (
    <section className="ds-card ds-stack">
      <div className="ds-line">
        <Link href={'/smart-money?code=' + code}>SMART MONEY ↗</Link>
        <small>{data.date} 기준</small>
      </div>
      <div className="ds-line">
        <h3>수급 {row.score} / 60</h3>
        <strong>종합 {extra?.total == null ? '산출 대기' : extra.total + ' / 100'}</strong>
      </div>
      <div className="ds-line">
        {['외국인', '기관', '연기금'].map((v, i) => (
          <div key={v}>
            <small>
              {v} {row.parts[i]}점
            </small>
            <br />
            <b>{n([row.foreign, row.institution, row.pension][i], 1, true)}억</b>
          </div>
        ))}
      </div>
      <small>
        최근 5일 중 동반 순매수 {row.both}일 · 외국인 {row.fr}일 / 기관 {row.ir}일 연속
      </small>
      {extra ? (
        <>
          <div className="ds-line">
            <small>5일 등락 {n(extra.rate, 2, true)}%</small>
            <small>직전 20일 평균 대비 거래량 {n(extra.volume, 1)}%</small>
            <small>
              {row.market.toUpperCase()} 대비{' '}
              {extra.relative == null ? '자료 대기' : n(extra.relative, 2, true) + '%p'}
            </small>
          </div>
          <details>
            <summary>종합 점수 근거</summary>
            <p>
              수급 {row.score}점에 주가 대비 동반 매수 {extra.pressure}/15, 가격·거래량 안정성 {extra.calm}
              /15, 시장 대비 강도 {extra.strength ?? '—'}/10을 합산합니다.
            </p>
            <small>
              동반 순매수 일수에 따라 가점하고 5일 상승률이 0~10%일 때 가점을 비례 차감합니다. 5일간 종가
              범위가 작고 거래량이 낮을수록 안정성 점수가 높습니다. 초과 등락률 −5~+5%p를 0~10점으로
              환산합니다. 실제 매집 여부는 알 수 없습니다.
            </small>
          </details>
        </>
      ) : (
        <small>기준일까지 연속 21거래일의 종가와 거래량이 필요합니다.</small>
      )}
    </section>
  );
}
export function MoneyAlerts() {
  const { data, error, refresh } = useTerminalData<Alerts>(api + '?view=alerts', 600000);
  if (error)
    return (
      <div role="alert">
        조건검색 알림 조회 실패 <button onClick={refresh}>재시도</button>
      </div>
    );
  if (!data?.items.length) return null;
  return (
    <section className="ds-card ds-stack">
      <div className="ds-line">
        <h2>조건검색 신규 편입</h2>
        <small>{data.date} · 장후 수급 기준</small>
      </div>
      {data.items.map((x) => (
        <div key={x.name} className="ds-stack">
          <div className="ds-line">
            <Link href={'/smart-money?screen=' + encodeURIComponent(x.name)}>{x.name} ↗</Link>
            <span>
              {x.compared
                ? x.count + '종목 · ' + (x.examples.join(', ') || (x.missing ? '확인한 범위만 집계' : '신규 편입 없음'))
                : '비교 자료 부족'}
            </span>
          </div>
          {!!x.missing && <small role="status">가격 미확인 {x.missing}종목 제외 · 일부 결과 <button onClick={refresh}>추가 확인</button></small>}
          {x.count > 0 && (
            <details>
              <summary>신규 편입 종목 보기</summary>
              <div className="ds-log">
                {x.hits.map((r) => (
                  <a
                    className="ds-row"
                    data-stock-code={r.code}
                    key={r.code}
                    href={'/stock-flow?code=' + r.code}
                  >
                    {r.name} · {r.code} ↗
                  </a>
                ))}
              </div>
            </details>
          )}
        </div>
      ))}
      <small>두 거래일 모두 평가 가능한 종목 중 직전 거래일에 조건을 충족하지 않았던 종목입니다.</small>
    </section>
  );
}
