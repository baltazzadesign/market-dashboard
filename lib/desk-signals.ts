import { minuteLabel, type MarketRow } from './balta-model';
import { type Rules, type Notice } from './desk';
import type { MarketPulse } from './market-pulse';
import type { Bar } from './intraday';
export type Tape = { bars: Bar[]; candidate?: boolean };
export type Inbox = { date: string; minute: number; active: string[]; items: Notice[] };
export function evaluate(
  r: Rules,
  previous: Inbox | undefined,
  now: { date: string; minute: number },
  rows: MarketRow[],
  pulse: MarketPulse,
  tapes: Map<string, Tape>,
) {
  const { date, minute } = now,
    active = new Set<string>(),
    fresh: Notice[] = [],
    prior = previous?.date === date ? previous.active : [];
  function condition(k: string, test: boolean | null, title: string, href: string) {
    if (test === null) {
      if (prior.includes(k)) active.add(k);
      return;
    }
    if (!test) return;
    active.add(k);
    if (!prior.includes(k))
      fresh.push({
        id: date + '-' + minute + '-' + k,
        stamp: date + ' ' + minuteLabel(minute),
        title,
        href,
      });
  }
  const latest = rows.at(-1),
    usable = !!latest && latest.date === date && minute - latest.minute <= 5 && minute >= latest.minute;
  const replay = '/replay?date=' + date + '&minute=' + (latest?.minute ?? minute);
  if (r.delay) condition('delay', !usable && minute >= 546, '시장 기록 5분 이상 지연', '/');
  if (r.pulse)
    condition(
      'pulse-' + r.pulse,
      usable && pulse.score != null && pulse.regime !== '판정 대기' ? pulse.score >= r.pulse : null,
      'Market Pulse ' + pulse.score + '점 · ' + r.pulse + '점 이상',
      '/pulse',
    );
  if (r.flow) {
    const valid = (x: MarketRow) => x.foreignFlow != null && x.instFlow != null && x.flowSource === 'LIVE';
    const both = (x: MarketRow) =>
      x.flowSource === 'LIVE' && (x.foreignFlow ?? 0) > 0 && (x.instFlow ?? 0) > 0;
    const old = rows.at(-2);
    condition(
      'flow',
      usable && !!old && valid(old) && valid(latest) && latest.minute - old.minute <= 5
        ? !both(old) && both(latest)
        : null,
      '외국인·기관 동반 순매수 전환',
      replay,
    );
  }
  for (const t of r.stocks) {
    const tape = tapes.get(t.code),
      b = tape?.bars.at(-1),
      freshBar = b && b.minute >= minute - 2 && b.minute < minute ? b : null;
    const url = '/stock-flow?code=' + t.code;
    if (t.target)
      condition(
        t.code + t.side + t.target,
        freshBar ? (t.side === 'above' ? freshBar.close >= t.target : freshBar.close <= t.target) : null,
        t.code +
          ' ' +
          freshBar?.close.toLocaleString('ko-KR') +
          '원 · 목표가 ' +
          (t.side === 'above' ? '이상' : '이하'),
        url,
      );
    const priorBars = tape?.bars.slice(-16, -1) ?? [],
      avg = priorBars.reduce((a, b) => a + b.volume, 0) / 15;
    const ratio =
      freshBar && avg && priorBars.length === 15 && freshBar.minute - priorBars[0].minute === 15
        ? freshBar.volume / avg
        : null;
    if (t.volume)
      condition(
        'vol' + t.code + '-' + t.volume,
        ratio === null ? null : ratio >= t.volume,
        t.code + ' 분 거래량 ' + ratio?.toFixed(1) + '배',
        url,
      );
    if (t.ai)
      condition(
        'ai' + t.code,
        usable && freshBar ? (tape?.candidate ?? null) : null,
        t.code + ' AI 진입 후보 포착',
        '/ai-trading?code=' + t.code,
      );
  }
  return {
    fresh,
    inbox: {
      date,
      minute,
      active: [...active],
      items: [...fresh, ...(previous?.items ?? [])].slice(0, 80),
    },
  };
}
export function pushNow(r:Rules,notice:Notice,minute:number){
 if(!r.enabled)return false
 const at=minuteLabel(minute),q=r.quiet
 if(q&&(q.start===q.end||(q.start<q.end?at>=q.start&&at<q.end:at>=q.start||at<q.end)))return false
 if(r.priority==='price')return /-\d{6}(above|below)\d+$/.test(notice.id)
 if(r.priority==='stock')return notice.id==='screen'||/^\/(stock-flow|ai-trading)\?code=/.test(notice.href)
 return true
}
