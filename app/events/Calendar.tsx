'use client';
import { useState, useEffect } from 'react';
import { kstParts, isValidDate } from '@/lib/balta-model';
import type { EconomicEvent } from '@/lib/economic-events';
import type { StockDisclosureResponse } from '@/lib/stock-disclosures';
import { moveDate } from '@/lib/balta-model';
import { useDevice } from '@/components/desk/Device';
import { useTerminalData } from '@/components/dashboard/useTerminalData';
import { useWatch } from '@/components/desk/Personal';
import Link from 'next/link';
export default function Calendar({ events }: { events: EconomicEvent[] }) {
  const [filter, choose] = useState('전체'),
    [month, set] = useState(''),
    [date, pick] = useState(''),
    [name, type] = useState(''),
    [today, now] = useState(''),
    [code, select] = useState('');
  const { rows } = useWatch();
  const [own, save, error] = useDevice<EconomicEvent[]>('earnings', []);
  useEffect(() => {
    const start = requestAnimationFrame(() => now(kstParts().date));
    return () => cancelAnimationFrame(start);
  }, []);
  const f = useTerminalData<StockDisclosureResponse>(
    today && /^\d{6}$/.test(code)
      ? '/api/market/disclosures?code=' + code + '&start=' + moveDate(today, -180) + '&end=' + today
      : null,
    0,
  );
  const all = [...own, ...events]
    .sort((a, b) => a.date.localeCompare(b.date))
    .filter((e) => (filter === '전체' || filter === e.source) && (!month || e.date.startsWith(month)));
  return (
    <main className="ds ds-page bt-page">
      <header className="ds-line">
        <div>
          <small>BALTA　/　CALENDAR</small>
          <h1>경제 이벤트</h1>
        </div>
        <Link href="/history">시장 캘린더 ↗</Link>
      </header>
      <div className="ds-options">
        {['전체', '한국은행', 'Fed', 'BLS', 'KRX', '기업 실적'].map((v) => (
          <button key={v} aria-pressed={v === filter} onClick={() => choose(v)}>
            {v}
          </button>
        ))}
        <input type="month" value={month} aria-label="월 선택" onChange={(e) => set(e.target.value)} />
        <button onClick={() => set('')}>전체 기간</button>
      </div>
      <small>
        2027년 공표 일정 · 2026년 12월 13일 기준. 미국 일정은 현지일, 국내 일정은 한국일입니다. 만기는 둘째
        목요일에서 휴장일을 앞당긴 예상일이며 변경 여부는 원문을 확인하세요.
      </small>
      <section className="ds-card ds-stack">
        <h2>기업 실적 · 발표 예정일 등록</h2>
        <div className="ds-options">
          <input placeholder="기업명" maxLength={40} value={name} onChange={(e) => type(e.target.value)} />
          <input type="date" aria-label="발표일" value={date} onChange={(e) => pick(e.target.value)} />
          <button
            disabled={
              !isValidDate(date) ||
              !name.trim() ||
              own.some((x) => x.date === date && x.label === name.trim()) ||
              own.length >= 100
            }
            onClick={() => {
              save([...own, { date, label: name.trim(), source: '기업 실적', href: '' }]);
              choose('기업 실적');
              set('');
              type('');
            }}
          >
            내 일정 추가
          </button>
        </div>
        <small>
          {error || '예정일은 직접 등록해 기기에 저장합니다. 아래 DART 공시는 실제 접수일 기준입니다.'}
        </small>
        <div className="ds-options">
          <input
            aria-label="실적 공시 종목"
            placeholder="공시 조회 · 6자리 코드"
            value={code}
            maxLength={6}
            onChange={(e) => select(e.target.value)}
          />
          {rows.slice(0, 5).map((s) => (
            <button
              key={s.code}
              onClick={() => {
                select(s.code);
                type(s.name);
              }}
            >
              {s.name}
            </button>
          ))}
        </div>
        {f.data && (
          <>
            <b>{f.data.name} · 최근 180일 실적 관련 공시</b>
            {f.data.items
              .filter((x) => /실적|분기보고서|반기보고서|사업보고서|손익구조/.test(x.name))
              .map((x) => (
                <a
                  href={'https://dart.fss.or.kr/dsaf001/main.do?rcpNo=' + x.receipt}
                  key={x.receipt}
                  target="_blank"
                  rel="noreferrer"
                >
                  {x.date} · {x.name} ↗
                </a>
              ))}
          </>
        )}
        {f.error && <small>{f.error}</small>}
      </section>
      <section className="ds-card">
        <h2>일정 {all.length}건</h2>
        {all.map((x) => (
          <div className="ds-row" key={x.date + x.source + x.label}>
            <small>
              {x.date}
              {x.date === today && x.source !== 'Fed' && x.source !== 'BLS' ? ' · 오늘' : ''}
            </small>
            <b>{x.label}</b>
            {x.href ? (
              <a href={x.href} rel="noreferrer" target="_blank">
                {x.source} ↗
              </a>
            ) : (
              <button onClick={() => save(own.filter((o) => o.date !== x.date || o.label !== x.label))}>
                내 일정 삭제
              </button>
            )}
          </div>
        ))}
      </section>
    </main>
  );
}
