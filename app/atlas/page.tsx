'use client';
import {Race,Trails,Bubbles} from '@/components/visual/Atlas';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { anomalies, mosaic, narration, phases, rotation, type FlowLens, type SectorFrame } from '@/lib/atlas';
import { type Radar, type Sample } from '@/lib/radar';
import { formatNumber as n, minuteLabel, timeToMinute, kstParts } from '@/lib/balta-model';
import { sectorColor } from '@/lib/sector-map-model';
import { useTerminalData } from '@/components/dashboard/useTerminalData';
import Loading from '../loading';

const pct = (v: number | null) => (v == null ? '—' : n(v, 2, true) + '%');
function name(code: string, label: string) {
  return (
    <a data-stock-code={code} href={'/stock-flow?code=' + code}>
      {label} ↗
    </a>
  );
}
function MapBoard({ data }: { data: Radar }) {
  const [at, go] = useState(-1),
    [selected, pick] = useState('');
  const frames = data.frames,
    idx = at < 0 ? frames.length - 1 : Math.min(at, frames.length - 1);
  const current = frames[idx];
  const live = useTerminalData<{ asOf: string; rows: Sample[] }>(
    !current ? '/api/market/ranking?sort=turnover' : null,
    data.phase === '장중' ? 300000 : 0,
  );
  const [small, resize] = useState(false),
    [size, limit] = useState(0);
  useEffect(() => {
    const mq = matchMedia('(max-width:760px)');
    const adapt = () => resize(mq.matches);
    adapt();
    mq.addEventListener('change', adapt);
    return () => mq.removeEventListener('change', adapt);
  }, []);
  const capacity = size || (small ? 10 : 30);
  const rows = (current?.stocks || live.data?.rows || []).filter((x) => x.turnover > 0).slice(0, capacity);
  const width = small ? 400 : 1000,
    height = small ? 500 : 510;
  const total = rows.reduce((s, r) => s + r.turnover, 0);
  const active = rows.find((r) => r.code === selected) || rows[0];
  const leader = phases(frames.slice(0, idx + 1));
  return (
    <section className="ds-card ds-stack">
      <div className="ds-line">
        <h2>거래대금 히트맵</h2>
        <small>
          {current
            ? data.date + ' · ' + minuteLabel(current.minute)
            : 'KIS 현재 순위 · ' + (live.data ? kstParts(new Date(live.data.asOf)).clock + ' 조회' : '연결 중')}
        </small>
      </div>
      <div className="ds-line">
        <div className="ds-options">
          {[10, 20, 30].map((k) => (
            <button key={k} aria-pressed={capacity === k} onClick={() => limit(k)}>
              상위 {k}
            </button>
          ))}
        </div>
        {active && (
          <select aria-label="히트맵 종목 선택" value={active.code} onChange={(e) => pick(e.target.value)}>
            {rows.map((s, i) => (
              <option key={s.code} value={s.code}>
                {i + 1}. {s.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <small>
        상위 {rows.length}종목 · 면적은 누적 거래대금, 색은 등락률 · #은 순위입니다.　
        <span className="negative">하락</span>　<span className="positive">상승</span>
      </small>
      {rows.length ? (
        <div className="ax-map" aria-label="거래대금 순위 · 작은 칸의 #은 순위, 선택하면 아래에 전체 종목명 표시">
          {mosaic(
            rows.map((x) => x.turnover),
            width,
            height,
          ).map(({ x, y, w, h, index }) => {
            const s = rows[index];
            return (
              <button
                key={s.code}
                aria-label={s.name + ' ' + pct(s.rate)}
                title={s.name + ' ' + pct(s.rate)}
                aria-pressed={s === active}
                style={{
                  left: (x * 100) / width + '%',
                  top: (y * 100) / height + '%',
                  width: (w * 100) / width + '%',
                  height: (h * 100) / height + '%',
                  background: 'linear-gradient(155deg,#ffffff0b,#080e2044),'+sectorColor(s.rate),
                }}
                onFocus={() => pick(s.code)}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') pick(s.code);
                }}
                onClick={() => pick(s.code)}
              >
                <b>{w < (small?64:52) || h<29 ? '#'+(index+1) : s.name}</b>
                {(w >= (small?64:52) && h > 48) && <span>{pct(s.rate)}</span>}
              </button>
            );
          })}
        </div>
      ) : (
        <p>{live.error || '거래대금 자료 대기'}</p>
      )}
      {active && (
        <div className="ds-line">
          <strong>
            {name(active.code, active.name)}　{pct(active.rate)}
          </strong>
          <span>
            {n(active.turnover / 1e8, 1)}억 · 표시 종목 중 {n((active.turnover * 100) / total, 1)}%
          </span>
        </div>
      )}
      <Race frames={frames} at={idx} go={go}/>
      <details open>
        <summary>주도주 단계 · 5분 순위 변화</summary>
        <small>
          3계단 이상 상승·신규 진입은 부상, 3계단 이상 하락은 둔화, 상위 5위 유지는 강세입니다. 이탈은 수집
          목록에서 빠진 경우입니다.
        </small>
        {!leader.length ? (
          <p>연속된 두 시점의 순위가 쌓이면 표시합니다.</p>
        ) : (
          leader
            .filter((x) => x.phase !== '유지')
            .map((r) => (
              <div className="ds-row" key={r.code}>
                {name(r.code, r.name)}{' '}
                <span>
                  {r.a || '밖'} → {r.b || '밖'}위　<b>{r.phase}</b>
                </span>
              </div>
            ))
        )}
      </details>
    </section>
  );
}

function Rotation({ date }: { date: string }) {
  const [market, set] = useState('kospi');
  const { data, error } = useTerminalData<{ frames: SectorFrame[] }>('/api/desk/atlas?date=' + date, 300000);
  const history=rotation((data?.frames||[]).filter(f=>f.market===market));
  const [period,range]=useState(60),[offset,move]=useState(0),[count,fit]=useState(4);
  const [chosen,choose]=useState('');
  useEffect(()=>{
    const compact=()=>fit(innerWidth<620?4:innerWidth<1000?8:12);
    compact();window.addEventListener('resize',compact);return ()=>window.removeEventListener('resize',compact)
  },[]);
  const end=history.at(-1)?.time;
  const filtered=period&&end?history.filter(c=>timeToMinute(end)-timeToMinute(c.time)<period):history;
  const skip=Math.max(0,Math.min(offset,filtered.length-1));
  const stop=filtered.length-skip;
  const cols=filtered.slice(Math.max(0,stop-count),stop);
  function jump(n:number){move(Math.max(0,n));choose('')}
  const all = [
    ...new Set(
      cols
        .slice()
        .reverse()
        .flatMap((x) => x.rows.slice(0, 5).map((s) => s.name)),
    ),
  ];
  const slot = cols.find((x) => x.time === chosen) || cols.at(-1);
  return (
    <div className="ds-card ds-stack">
      <div className="ds-line">
        <h2>업종 순환 지도</h2>
        <div className="ds-options">
          {['kospi', 'kosdaq'].map((x) => (
            <button key={x} aria-pressed={x === market} onClick={() => {set(x);jump(0)}}>
              {x.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      <small>
        시점별 거래대금 비중이 큰 업종일수록 진하게 표시됩니다. 간격이 8분을 넘으면 누적 기준으로 다시
        시작합니다. 자금 순유입을 의미하지 않습니다.
      </small>
      {!!history.length&&<div className="bt-rotation-tools">
        <div className="ds-options">{[30,60,0].map(p=><button key={p} aria-pressed={period===p} onClick={()=>{range(p);jump(0)}}>{p?p+'분':'전체'}</button>)}</div>
        <div><button aria-label="이전 시간대" disabled={stop<=count} onClick={()=>jump(skip+count)}>‹</button>
        <span>{cols[0]?.time} – {cols.at(-1)?.time} · {Math.floor(skip/count)+1}/{Math.ceil(filtered.length/count)}</span>
        <button aria-label="다음 시간대" disabled={!skip} onClick={()=>jump(skip-count)}>›</button></div>
      </div>}
      {!!cols.length && (
        <div className="ax-scroll bt-rotation">
          <table className="ax-rotation">
            <thead>
              <tr>
                <th>업종 · %</th>
                {cols
                  .slice()
                  .reverse()
                  .map((t) => (
                    <th key={t.time}>
                      <button aria-pressed={slot === t} onClick={() => choose(t.time)}>
                        {t.time}
                        {!t.from ? '*' : ''}
                      </button>
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {all.map((a) => (
                <tr key={a}>
                  <th>{a}</th>
                  {cols
                    .slice()
                    .reverse()
                    .map((t) => {
                      const p = t.rows.find((x) => x.name === a)?.share;
                      return (
                        <td key={t.time}>
                          <button
                            aria-label={a+' '+t.time+' '+(p==null?'미수집':n(p,1)+'%')}
                            aria-pressed={slot===t}
                            onClick={() => choose(t.time)}
                            style={{
                              background:
                                p == null ? 'transparent' : 'rgba(219,167,82,' + Math.min(0.76, 0.045+Math.sqrt(p/100)*1.45) + ')',
                            }}
                          >
                            {p == null ? '—' : n(p, 1)}
                          </button>
                        </td>
                      );
                    })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3>
        {slot
          ? (slot.from ? slot.from + ' – ' + slot.time + ' 구간' : slot.time + ' 누적 *') + ' · 비중 상위 5개'
          : '기록 대기'}
      </h3>
      {slot?.rows.slice(0, 5).map((s, i) => (
        <div key={s.code} className="ds-row">
          <b>
            {i + 1}　{s.name}
          </b>
          <span>
            비중 {n(s.share, 1)}%　등락 {pct(s.rate)}
          </span>
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
      {slot && <Trails key={market} cols={history} slot={slot}/>}
      {history.length < 2 && <small>여러 시점이 기록되면 시간별 순환 지도가 열립니다.</small>}
    </div>
  );
}
function Flows() {
  const { data, error } = useTerminalData<FlowLens>('/api/desk/atlas?view=flows', 1200000);
  const [kind, set] = useState('동반 순매수'),
    [limit, more] = useState(12);
  const rows =
    data?.rows
      .filter((x) =>
        kind === '수급 괴리'
          ? x.divergence
          : kind === '외국인 연속'
            ? x.fr > 1
            : kind === '기관 연속'
              ? x.ir > 1
              : kind === '매수 전환'
                ? x.pivot
                : x.a > 0 && x.b > 0,
      )
      .slice(0, kind === '수급 괴리' ? data.coverage : 60) || [];
  return (
    <section className="ds-card ds-stack">
      <div className="ds-line">
        <h2>스마트머니</h2><Link href="/smart-money">5일 순위 · 조건검색 ↗</Link>
        <small>{data?.date} · 순매수 억원</small>
      </div>
      {data && <Bubbles data={data}/>}
      <div className="ds-options">
        {['동반 순매수', '외국인 연속', '기관 연속', '매수 전환', '수급 괴리'].map((v) => (
          <button
            key={v}
            onClick={() => {
              set(v);
              more(12);
            }}
            aria-pressed={kind === v}
          >
            {v}
          </button>
        ))}
      </div>
      <small>
        최근 {data?.days || 0}거래일 기준 · 외국인과 기관 합계가 큰 순서로 조건별 상위 60개까지 표시합니다.
        전환은 전일 합계가 0 이하에서 양수로 바뀐 경우입니다. 괴리는 종가가 내렸지만 합계가 양수이고 늘어난
        경우입니다. 종가 비교 가능 {data?.coverage || 0}종목.
      </small>
      {rows.length > 0 ? (
        <div className="ax-scroll">
          <table className="ax-flows">
            <thead>
              <tr>
                {['종목', '외국인', '연속', '기관', '연속', '합계 증감', '종가 등락'].map((k, i) => (
                  <th key={i}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((x) => (
                <tr key={x.code}>
                  <th>{name(x.code, x.name)}</th>
                  <td>{n(x.a, 1, true)}</td>
                  <td>{x.fr}일</td>
                  <td>{n(x.b, 1, true)}</td>
                  <td>{x.ir}일</td>
                  <td>{x.change == null ? '—' : n(x.change, 1, true)}</td>
                  <td>{pct(x.rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>{error || (data ? '해당 조건의 기록이 없습니다.' : '수급 기록을 확인하고 있습니다.')}</p>
      )}
      {rows.length > limit && <button onClick={() => more(limit + 20)}>더 보기</button>}
    </section>
  );
}
export default function Atlas() {
  const { data, error, refresh } = useTerminalData<Radar>('/api/desk/radar', 90000);
  const hits = anomalies(data?.rows || [])
    .reverse()
    .filter(
      (h, i, a) =>
        i === 0 ||
        a[i - 1].minute - h.minute >= 5 ||
        a[i - 1].message.replace(/[+\d.-]+/g, '') !== h.message.replace(/[+\d.-]+/g, ''),
    )
    .slice(0, 6);
  return (
    <main className="ds ds-page">
      <div className="ds-line">
        <div>
          <small>
            MARKET ATLAS　/　{data?.date}　{data?.phase}
          </small>
          <h1>시장 지도</h1>
        </div>
        <div className="ds-options">
          <Link href="/monitor">시장 관제 ↗</Link>
          <Link href="/close">결산 ↗</Link>
        </div>
      </div>
      {error && (
        <p>
          {error} <button onClick={refresh}>새로고침</button>
        </p>
      )}
      {!data && !error && <Loading />}
      {data && (
        <>
          <div className="ds-card ds-stack ax-lead">
            <h2>
              {data.phase === '장중' ? '장중 해설' : '마지막 관측'} · {data.rows.at(-1)?.time || '대기'}
            </h2>
            <p>{narration(data.rows)}</p>
            <small>
              직전 5분 수치 기반 자동 요약 · 수급 500억 변화·방향 전환, 상승 비율 5%p 변화, 지수·시장폭 역행을
              감지합니다.
            </small>
            <details>
              <summary>주요 변화 {hits.length}건 · 시점별 복기</summary>
              {hits.map((h) => (
                <Link
                  className="ds-row"
                  key={h.minute}
                  href={'/replay?date=' + data.date + '&minute=' + h.minute}
                >
                  <span>
                    {h.time}　{h.message}
                  </span>
                  ↗
                </Link>
              ))}
            </details>
          </div>
          <MapBoard key={data.date} data={data} />
          <Rotation date={data.date} />
        </>
      )}
      <Flows />
    </main>
  );
}
