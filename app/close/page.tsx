'use client';
import { useRef, useState } from 'react';
import { useTerminalData } from '@/components/dashboard/useTerminalData';
import { formatNumber as n } from '@/lib/balta-model';
import type { Edition } from '@/lib/atlas';

function Card({ day }: { day: Edition }) {
  const ref = useRef<HTMLDivElement>(null),
    [busy, set] = useState(false),
    [error, tell] = useState('');
  async function save() {
    if (!ref.current || busy) return;
    set(true);
    tell('');
    try {
      const { toBlob } = await import('html-to-image');
      await document.fonts.ready;
      const blob = await toBlob(ref.current, {
        width: 540,
        height: 675,
        style: { padding: '30px', fontSize: '15px', gap: '5px' },
        pixelRatio: 2,
        skipAutoScale: true,
      });
      if (!blob) throw Error();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'BALTA-DAILY-' + day.date + '.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch {
      tell('저장에 실패했습니다. 이미지와 글꼴 로딩 후 다시 시도하세요.');
    } finally {
      set(false);
    }
  }
  const money = (v: number | null) => (v == null ? '미확인' : n(v, 0, true) + '억');
  return (
    <>
      <div ref={ref} className="ax-print">
        <div className="ax-sign">
          <img src="/assets/balta-logo-v2.webp" alt="발타툴" width="116" height="35" />
          <span>{day.date}　KST</span>
        </div>
        <div className="ax-paper-title">BALTA DAILY</div>
        <div className="ax-score">
          <div>
            정규장 시장 점수<strong>{day.score == null ? '—' : n(day.score, 0, true)}</strong>
          </div>
          <div>
            상승 {n(day.up)}　하락 {n(day.down)}
            <br />
            KOSPI　{n(day.kospi, 2)}
            <br />
            KOSDAQ　{n(day.kosdaq, 2)}
          </div>
        </div>
        <div className="ax-sign">
          <span>외국인　{money(day.foreign)}</span>
          <span>기관　{money(day.institution)}</span>
        </div>
        <h3>등락률 상위 업종</h3>
        {day.sectors.map((s) => (
          <div className="ax-sign" key={s.label + s.market}>
            <span>
              {s.label}　<em>{s.market.toUpperCase()}</em>
            </span>
            <b style={{ color: s.rate > 0 ? '#ffa897' : s.rate < 0 ? '#93c4ff' : 'inherit' }}>
              {n(s.rate, 2, true)}%
            </b>
          </div>
        ))}
        {!day.sectors.length && <p>종가 집계 대기</p>}
        <h3>코스피 변동이 컸던 순간</h3>
        {day.events.map((e) => (
          <div className="ax-sign" key={e.time}>
            <span>{e.time}</span>
            <span>1분간 {n(e.delta, 2, true)}p</span>
          </div>
        ))}
        {!day.events.length && <p>연속 분봉 없음</p>}
        <h3>AI 기본 수급 · 당일 시가 → 종가</h3>
        <p>
          {day.ai.count
            ? day.ai.count + '건 중 ' + day.ai.wins + '건 상승　평균 ' + n(day.ai.mean, 2, true) + '%'
            : '평가 대기'}
        </p>
        <footer>연구용 모의 성과 · 비용 제외　　 BALTATOOL.COM</footer>
      </div>
      <button className="ds-gold" disabled={busy} onClick={save}>
        {busy ? '이미지 만드는 중…' : '세로 이미지 저장 · PNG'}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
export default function Daily() {
  const { data, error, refresh } = useTerminalData<{ items: Edition[] }>('/api/desk/atlas?view=daily', 300000);
  const [date, choose] = useState(''),
    day = data?.items.find((d) => d.date === date) || data?.items[0];
  return (
    <main className="ds ds-page ax-edition">
      <div className="ds-line">
        <h1>장 마감 결산</h1>
        <select aria-label="결산일" value={day?.date || ''} onChange={(e) => choose(e.target.value)}>
          {data?.items.map((x) => (
            <option key={x.date}>{x.date}</option>
          ))}
        </select>
      </div>
      {day ? (
        <Card key={day.date} day={day} />
      ) : (
        <p>
          {error || '결산 확인 중'} <button onClick={refresh}>새로고침</button>
        </p>
      )}
      <small>
        15시 30분 지수 기록이 있는 날에 자동 생성됩니다. 늦게 도착한 평가와 업종 기록은 22시 38분까지 매시간
        반영합니다.
      </small>
    </main>
  );
}
