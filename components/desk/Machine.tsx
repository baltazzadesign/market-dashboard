'use client';
import { useMemo, useState, useEffect } from 'react';
import { useTerminalData } from '../dashboard/useTerminalData';
import { rotation, type SectorFrame } from '@/lib/atlas';
import { radarEvents, type Frame } from '@/lib/radar';
import { signalAsOf } from '@/lib/desk-insights';
import { indexReview, horizons, type Audit } from '@/lib/market-dna';
import { formatNumber as n, minuteLabel, timeToMinute, type MarketRow } from '@/lib/balta-model';

function PersonalSignals({
  date,
  minute,
  jump,
}: {
  date: string;
  minute: number;
  jump: (m: number) => void;
}) {
  const [open, set] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(location.search).get('audit') === '1') set(true);
  }, []);
  const { data, loading, error } = useTerminalData<{ items: Audit[] }>(
    open ? '/api/desk/dna?view=signals&date=' + date : null,
    0,
  );
  const rows = data?.items.filter((x) => x.trade_date === date && x.minute <= minute) ?? [];
  return (
    <div className="ds-stack dn-private">
      <div className="ds-line">
        <h3>내 AI 매매 신호</h3>
        <button aria-expanded={open} onClick={() => set(!open)}>
          {open ? '접기' : '신호 불러오기'}
        </button>
      </div>
      {open &&
        (error ? (
          <p role="alert">{error}</p>
        ) : loading ? (
          <small>확인 중…</small>
        ) : !rows.length ? (
          <small>선택 시각까지 내 신호가 없습니다.</small>
        ) : (
          <>
            <small>
              신호 시각을 누르면 해당 분으로 돌아갑니다. 이후 수익률은 재생 시각에 맞춰 공개됩니다.
            </small>
            <div className="ax-scroll">
              <table className="ax-flows">
                <thead>
                  <tr>
                    <th>시각 · 종목</th>
                    <th>기준가</th>
                    {horizons.map((h) => (
                      <th key={h}>+{h}분</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.minute + row.code}>
                      <th>
                        <button onClick={() => jump(row.minute)}>
                          {minuteLabel(row.minute)}　{row.code}
                        </button>
                      </th>
                      <td>{n(row.price)}원</td>
                      {horizons.map((h) => {
                        const mark = signalAsOf(row, h, minute);
                        return (
                          <td key={h}>
                            {mark !== null
                              ? n(mark, 2, true) + '%'
                              : row.minute + h > 930
                                ? '장 종료'
                                : minute < row.minute + h
                                  ? '대기'
                                  : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ))}
    </div>
  );
}
export function Machine({
  date,
  minute,
  rows,
  jump,
}: {
  date: string;
  minute: number;
  rows: MarketRow[];
  jump: (m: number) => void;
}) {
  const { data, error, loading } = useTerminalData<{ frames: SectorFrame[]; ranks: Frame[] }>(
    '/api/desk/atlas?replay=1&date=' + date,
    0,
  );
  const markets = useMemo(
    () => ['kospi', 'kosdaq'].map((m) => rotation((data?.frames || []).filter((f) => f.market === m))),
    [data],
  );
  const signals = useMemo(
    () => radarEvents(rows, data?.ranks || []).sort((a, b) => b.minute - a.minute),
    [rows, data],
  );
  const rank = data?.ranks.filter((x) => x.minute <= minute).at(-1);
  const observed = rows.filter((r) => r.minute <= minute),
    last = observed.at(-1);
  const available = signals.filter((x) => x.minute <= minute).slice(0, 4);
  return (
    <section className="ds ds-stack ds-card dn-machine">
      <div className="ds-line">
        <h2>{minuteLabel(minute)} 동시 관측</h2>
        <small>
          {loading ? '추가 기록 조회 중…' : error || '각 항목은 해당 시점까지의 마지막 기록입니다.'}
        </small>
      </div>
      {last && (
        <div className="dn-stats">
          {[
            ['코스피', last.kospi],
            ['코스닥', last.kosdaq],
            ['외국인', last.flowSource === 'LIVE' ? last.foreignFlow : null],
            ['기관', last.flowSource === 'LIVE' ? last.instFlow : null],
            ['개인', last.flowSource === 'LIVE' ? last.indivFlow : null],
            ['상승 − 하락', last.breadthSource === 'LIVE' ? last.diff : null],
          ].map(([label, v], i) => (
            <div key={label}>
              <small>
                {label} · {last.time}
              </small>
              <strong>
                {v == null ? '—' : n(+v, i < 2 ? 2 : 0, i >= 2) + (i >= 2 && i <= 4 ? '억' : '')}
              </strong>
            </div>
          ))}
        </div>
      )}
      <PersonalSignals key={date} date={date} minute={minute} jump={jump} />
      <div className="dn-machine-grid">
        <div>
          <h3>거래대금　{rank ? minuteLabel(rank.minute) : ''}</h3>
          {rank?.stocks.length ? (
            [...rank.stocks]
              .sort((a, b) => b.turnover - a.turnover)
              .slice(0, 5)
              .map((s, i) => (
                <div key={s.code} className="ds-row">
                  <span>
                    {i + 1}　{s.name}
                  </span>
                  <b>{n(s.turnover / 1e8)}억</b>
                </div>
              ))
          ) : (
            <small>이 시각까지 저장된 순위가 없습니다.</small>
          )}
        </div>
        {markets.map((list, i) => {
          const f = list.filter((x) => timeToMinute(x.time) <= minute).at(-1);
          return (
            <div key={i}>
              <h3>{i ? '코스닥' : '코스피'} 업종 순환</h3>
              <small>
                {f
                  ? (f.from ? f.from + '–' : '누적 · ') + f.time + ' 거래대금 비중'
                  : '저장된 구간이 없습니다.'}
              </small>
              {f?.rows.slice(0, 4).map((x) => (
                <div className="ds-row dn-bar" key={x.code}>
                  <i style={{ width: x.share + '%' }} />
                  <span>{x.name}</span>
                  <b>{n(x.share, 1)}%</b>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <div className="ds-line">
        <h3>급변 신호</h3>
        <small>발생 후 코스피 변화 · {horizons.join(' / ')}분</small>
      </div>
      {available.length ? (
        available.map((x) => (
          <div className="ds-line" key={x.id}>
            <button onClick={() => jump(x.minute)}>
              {x.time}　{x.label} · {x.message}
            </button>
            <small>
              {indexReview(observed, x.minute)
                .map((p) => (p == null ? '—' : n(p, 2, true) + '%'))
                .join('　/　')}
            </small>
          </div>
        ))
      ) : (
        <small>현재까지 급변 기록이 없습니다.</small>
      )}
    </section>
  );
}
