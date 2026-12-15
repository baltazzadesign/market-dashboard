'use client';
import {Distribution} from '@/components/visual/Research';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { reliability, strategyTrend } from '@/lib/practice';
import { type AiResearchPayload, aiStrategies } from '@/lib/balta-ai-dashboard';
import { baseFilter, labels, type Filter, evaluateFilter } from '@/lib/strategy-report';
import { regimeLabels } from '@/lib/balta-ai-regime';
import { useTerminalData } from '@/components/dashboard/useTerminalData';
import { formatNumber as n } from '@/lib/balta-model';
import { Export } from '@/components/desk/Export';
import {Scan,Compare,AuditTable} from '@/components/desk/ScoreLab'
import {Matrix} from '@/components/suite/Compare';
import Loading from '../loading';
const pct = (v: number | null) => (v == null ? '—' : n(v, 2, true) + '%');
function Results({ data }: { data: AiResearchPayload }) {
  const [f, set] = useState(baseFilter),
    [page, go] = useState(0);
  const edit = (patch: Partial<Filter>) => {
    go(0);
    set({ ...f, ...patch });
  };
  const report = useMemo(() => evaluateFilter(data, f), [data, f]);
  const benchmark = useMemo(
    () =>
      evaluateFilter(data, {
        ...baseFilter,
        strategy: f.strategy,
        horizon: f.horizon,
        limit: 1000,
        fee: f.fee,
      }),
    [data, f.strategy, f.horizon, f.fee],
  );
  const maximum = Math.max(0.1, ...report.days.map((x) => Math.abs(x.rate)));
  const label =
    labels[f.strategy] +
    ' · ' +
    (f.horizon ? 'D+' + f.horizon : '당일') +
    ' · ' +
    (f.market === 'all' ? '전체' : f.market.toUpperCase()) +
    ' · ' +
    (f.regime === 'all' ? '모든 장세' : regimeLabels[f.regime as keyof typeof regimeLabels]) +
    ' · ' +
    (f.dual ? '동반 순매수 · ' : '') +
    (f.minimum == null ? '' : '합산 ' + f.minimum + '억 이상 · ') +
    (['foreign','institution','pension','score'] as const).map((key,i)=>f[key]!=null?['외인','기관','연기금','점수'][i]+' ≥ '+f[key]+' · ':'').join('')+
    '일 최대 ' +
    f.limit +
    '개 · 비용 ' +
    f.fee +
    '%p';
  const trend = strategyTrend(report.days),
    band = reliability(report.wins, report.observations);
  const metrics = [
    ['평가 / 선정', report.observations + ' / ' + report.picks.length],
    ['평균 수익률', pct(report.mean)],
    ['승률', report.winRate == null ? '—' : n(report.winRate, 1) + '%'],
    ['최대 낙폭', pct(report.worst)],
  ];
  const diff = report.mean == null || benchmark.mean == null ? null : report.mean - benchmark.mean;
  const names = ['선정일', '종목', '청산일', '수익률', '낙폭'];
  const note = '신호일 시가부터 지정일 종가까지 · 종목별 단순 평균 · 수익률에서 왕복 비용을 한 번 차감';
  return (
    <>
      <Matrix data={data} f={f}/>
      <section className="ds-card ds-stack ax-lead">
        <h2>전략 건강도 · {labels[f.strategy]}</h2>
        <p>
          {trend
            ? '최근 5일 평균 ' +
              pct(trend.recent) +
              ' · 직전 ' +
              trend.span +
              '일 ' +
              pct(trend.prior) +
              ' · ' +
              n(trend.delta, 2, true) +
              '%p ' +
              (trend.delta > 0 ? '개선' : trend.delta < 0 ? '둔화' : '유지')
            : '평가일 10일 이상부터 추세를 표시합니다.'}
        </p>
        <p>
          {band
            ? '조건별 적중 ' +
              report.wins +
              ' / ' +
              report.observations +
              '건 · 승률 95% 신뢰구간 ' +
              n(band[0], 1) +
              '~' +
              n(band[1], 1) +
              '%'
            : '평가 표본 대기'}
        </p>
        <small>
          선택한 조건의 평가일별 단순 평균입니다. 신뢰구간은 과거 양의 수익 비율에 윌슨 방식을 적용한
          참고치입니다. 같은 날·같은 종목의 결과는 서로 연관될 수 있습니다.
        </small>
      </section>
      <section className="ds-card ds-stack">
        <div className="ds-line">
          <h2>전략 실험실</h2>
          <button onClick={() => edit(baseFilter)}>조건 초기화</button>
        </div>
        <div className="ds-options">
          {aiStrategies.map((s) => (
            <button key={s} onClick={() => edit({ strategy: s })} aria-pressed={f.strategy === s}>
              {labels[s]}
            </button>
          ))}
        </div>
        <Scan value={f} edit={edit}/>
        <div className="br-filter">
          <label>
            평가 시점
            <select value={f.horizon} onChange={(e) => edit({ horizon: +e.target.value as Filter['horizon'] })}>
              {[0, 1, 3, 5].map((k) => (
                <option key={k} value={k}>
                  {k ? 'D+' + k + ' 종가' : '당일 종가'}
                </option>
              ))}
            </select>
          </label>
          <label>
            시장
            <select value={f.market} onChange={(e) => edit({ market: e.target.value })}>
              <option value="all">전체</option>
              <option value="kospi">KOSPI</option>
              <option value="kosdaq">KOSDAQ</option>
            </select>
          </label>
          <label>
            전일 장세
            <select value={f.regime} onChange={(e) => edit({ regime: e.target.value })}>
              <option value="all">전체</option>
              {Object.entries(regimeLabels).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            합산 순매수 하한 (억)
            <input
              type="number"
              placeholder="제한 없음"
              value={f.minimum ?? ''}
              onChange={(e) => edit({ minimum: e.target.value === '' ? null : +e.target.value })}
            />
          </label>
          <label>
            하루 최대 종목 수
            <select value={f.limit} onChange={(e) => edit({ limit: +e.target.value })}>
              {[1, 3, 5, 10, 20, 30].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            왕복 비용 (%p)
            <input
              type="number"
              min="0"
              max="5"
              step="0.05"
              value={f.fee}
              onChange={(e) => edit({ fee: Math.max(0, Math.min(5, +e.target.value)) })}
            />
          </label>
        </div>
        <label className="ds-check">
          <input type="checkbox" checked={f.dual} onChange={(e) => edit({ dual: e.target.checked })} />
          외국인·기관 모두 순매수한 종목만
        </label>
      </section>
      <section className="ds-card ds-stack">
        <div className="ds-line">
          <h2>AI 신호 성적표</h2>
          {report.picks.length > 0 && (
            <Export
              file={'strategy-' + data.asOf}
              report={{
                title: 'AI 신호 성적표',
                subtitle: [data.asOf + ' 기준 · ' + label, metrics.map((t) => t.join(' ')).join('   /   ')],
                panels: [],
                tables: [
                  {
                    title: '최근 신호',
                    subtitle: '최대 30건',
                    columns: names.map((label) => ({ label })),
                    rows: report.picks
                      .slice(0, 30)
                      .map((x) => [x.date, x.name, x.exit || '미평가', pct(x.rate), pct(x.dd)]),
                  },
                ],
                notes: [note, '일별 종가 기준 최대 낙폭 · 과거 기록은 미래의 성과를 보장하지 않습니다.'],
              }}
            />
          )}
        </div>
        <div className="br-metrics">
          {metrics.map(([name, v]) => (
            <div key={name}>
              <small>{name}</small>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        {report.days.length > 0 ? (
          <>
            <div className="br-bars" role="img" aria-label="선정일별 평균 수익률">
              {report.days.map((d) => (
                <div key={d.day} title={d.day + ' ' + pct(d.rate)}>
                  <i
                    style={{
                      height: Math.max(1, (48 * Math.abs(d.rate)) / maximum) + '%',
                      ...(d.rate >= 0
                        ? { bottom: '50%', background: 'var(--up)' }
                        : { top: '50%', background: 'var(--down)' }),
                    }}
                  />
                </div>
              ))}
            </div>
            <div className="ds-line">
              <small>{report.days[0].day}</small>
              <small>선정일별 평균</small>
              <small>{report.days.at(-1)?.day}</small>
            </div>
          </>
        ) : (
          <p>현재 조건에서 평가가 끝난 신호가 없습니다.</p>
        )}
        <div className="ds-rule">
          <strong>
            같은 전략 전체 평균 {pct(benchmark.mean)}{' '}
            {diff != null && ' · 조건 적용 시 ' + n(diff, 2, true) + '%p'}
          </strong>
          <p>
            {report.observations < 30 ? '평가 표본이 30건 미만입니다. 결과 해석에 유의하세요. ' : ''}미평가{' '}
            {report.picks.length - report.observations}건은 평균에서 제외했습니다.
          </p>
        </div>
        <small>
          {note}. 낙폭은 종목별 진입 시가와 이후 일별 종가의 고점 대비 최대 하락률 중 최저값입니다. 일봉이 모두
          확인된 {report.coverage}건을 사용하며 장중 저가와 비용은 반영하지 않습니다.
        </small>
      </section>
      <Distribution values={report.picks.map(r=>r.rate)}/>
      <Compare data={data} f={f} edit={edit}/>
      <section className="ds-card ds-stack">
        <div className="ds-line">
          <h2>개별 신호</h2>
          <small>{label}</small>
        </div>
        <div className="br-scroll">
          <table>
            <thead>
              <tr>
                {names.map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.picks.slice(page * 15, page * 15 + 15).map((x) => (
                <tr key={x.key}>
                  <td>{x.date}</td>
                  <td>
                    <a className="br-stock" href={'/stock-flow?code=' + x.code}>
                      {x.name}
                    </a>
                  </td>
                  <td>{x.exit || '미평가'}</td>
                  <td>{pct(x.rate)}</td>
                  <td>{pct(x.dd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {report.picks.length > 15 && (
          <div className="ds-options">
            <button disabled={!page} onClick={() => go(page - 1)}>
              이전
            </button>
            {page + 1} / {Math.ceil(report.picks.length / 15)}
            <button disabled={(page + 1) * 15 >= report.picks.length} onClick={() => go(page + 1)}>
              다음
            </button>
          </div>
        )}
        <small>
          AI 종목 연구소가 저장한 최근 30일의 선정 순서와 당시 수급 자료를 사용합니다. 실제 주문이나 계좌 손익과
          차이가 있습니다.
        </small>
      </section>
    </>
  );
}
export default function Lab() {
  const { data, loading, error, refresh } = useTerminalData<AiResearchPayload>(
    '/api/ai-research?days=30&view=score',
    0,
  );
  return (
    <main className="ds ds-page">
      <div className="ds-line">
        <div>
          <small>STRATEGY LAB</small>
          <h1>AI 신호 성적표</h1>
        </div>
        <div className="ds-options">
          <Link href="/practice">모의매매 ↗</Link>
          <Link href="/ai-research">AI 종목 연구소 ↗</Link>
        </div>
      </div>
      {loading && !data && <Loading />}
      {error && (
        <p role="alert">
          {error} <button onClick={refresh}>다시 조회</button>
        </p>
      )}
      <AuditTable/>
      {data && <Results data={data} />}
    </main>
  );
}
