'use client';
import { useEffect, useRef, useState } from 'react';
import { useDesk } from './Personal';
import Link from 'next/link';
import { formatNumber as n, type MarketRow } from '@/lib/balta-model';
import { heat } from '@/lib/radar';
import { Icon } from '../dashboard/Icon';
type Point = Pick<
  MarketRow,
  'date' | 'time' | 'kospi' | 'kosdaq' | 'foreignFlow' | 'instFlow' | 'flowSource'
>;
export function ReturnStrip({ last, score, children }: { last?: MarketRow; score: number | null; children: React.ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const { owner } = useDesk(),
    [before, was] = useState<Point>(),
    read = useRef('');
  useEffect(() => {
    if (!owner || !last || !last.kospi) return;
    const key = 'balta.last.market.' + owner;
    const { date, time, kospi, kosdaq, foreignFlow, instFlow, flowSource } = last;
    try {
      if (read.current !== key) {
        const old = JSON.parse(localStorage.getItem(key) || 'null');
        if (old && old.date + old.time <= date + time) was(old);
        read.current = key;
      }
      localStorage.setItem(
        key,
        JSON.stringify({ date, time, kospi, kosdaq, foreignFlow, instFlow, flowSource }),
      );
    } catch {}
  }, [owner, last]);
  const old = before && last && before.date + before.time < last.date + last.time ? before : null;
  const details =
    old && last
      ? (['kospi', 'kosdaq', 'foreignFlow', 'instFlow'] as const).flatMap((key, i) => {
          const a = old[key],
            b = last[key];
          if (
            a == null ||
            b == null ||
            (i < 2 && !a) ||
            (i >= 2 && (last.date !== old.date || old.flowSource !== 'LIVE' || last.flowSource !== 'LIVE'))
          )
            return [];
          return [
            ['KOSPI', 'KOSDAQ', '외인', '기관'][i] +
              ' ' +
              (i < 2 ? n((b / a - 1) * 100, 2, true) + '%' : n(b - a, 0, true) + '억'),
          ];
        })
      : [];
  return (
    <div className="br-market-line">
      <Link href="/monitor">
        <Icon name="activity" size={17} />
        시장 이벤트 <b>{heat(score)}</b>
      </Link>
      {children}
      <button type="button" aria-label="바로가기 및 방문 이후 변화" aria-expanded={expanded} aria-controls="market-shortcuts" onClick={()=>setExpanded(!expanded)}>
        <Icon name={expanded ? 'close' : 'grid'} size={15}/><span>바로가기</span>
      </button>
      <nav aria-label="분석 바로가기" id="market-shortcuts">
        {old && details.length>0 && <small>{old.date.slice(5)} {old.time} 방문 이후　{details.join('　')}</small>}
        <Link href="/compare">종목 비교</Link>
        <Link href="/lab">AI 성적표</Link>
        <Link href="/dna">시장 DNA</Link><Link href="/charts">멀티차트</Link><Link href="/glance">요약</Link><Link href="/atlas">시장 지도</Link>
        <Link href="/close">장 마감</Link>
        <Link href="/updates">업데이트</Link>
      </nav>
    </div>
  );
}
export function WatchNews({
  items,
}: {
  items: { code: string; name: string; close: number; time: string; ratio: number | null }[];
}) {
  const { owner } = useDesk(),
    [notes, show] = useState<string[]>([]),
    prior = useRef(new Map<string, number>());
  const signature = JSON.stringify(items);
  useEffect(() => {
    if (!owner) return;
    const found: string[] = [];
    try {
      for (const x of JSON.parse(signature) as typeof items) {
        const key = 'balta.last.watch.' + owner + '.' + x.code;
        if (!prior.current.has(key)) prior.current.set(key, Number(localStorage.getItem(key)) || x.close);
        const old = prior.current.get(key)!;
        localStorage.setItem(key, String(x.close));
        const rate = 100 * (x.close / old - 1);
        if (Math.abs(rate) >= 0.5 || Number(x.ratio) >= 2)
          found.push(
            x.name +
              ' ' +
              (Math.abs(rate) >= 0.5 ? '이전 조회 대비 ' + n(rate, 2, true) + '% ' : '') +
              (Number(x.ratio) >= 2 ? '분 거래량 ' + n(x.ratio, 1) + '배' : ''),
          );
      }
    } catch {}
    show(found);
  }, [signature, owner]);
  return notes.length ? (
    <div className="ds-rule">
      <h3>관심종목 변화</h3>
      {notes.map((t) => (
        <p key={t}>{t}</p>
      ))}
      <small>현재 목록 · 가격 ±0.5% 또는 직전 15분 평균 대비 거래량 2배 이상</small>
    </div>
  ) : null;
}
