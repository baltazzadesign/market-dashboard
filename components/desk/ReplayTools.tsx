'use client';
import { useEffect, useState } from 'react';
import { type MarketRow, minuteLabel, formatNumber as n } from '@/lib/balta-model';
import { type Bookmark, type Ticket } from '@/lib/desk';
import { request, store } from './Personal';
import Link from 'next/link';

export function ReplayTools({
  date,
  minute,
  jump,
  current,
  pause,
}: {
  date: string;
  minute: number;
  jump: (m: number) => void;
  current?: MarketRow;
  pause: () => void;
}) {
  const [marks, show] = useState<Bookmark[]>([]),
    [tickets, trades] = useState<Ticket[]>([]),
    [note, write] = useState(''),
    [status, tell] = useState(''),
    [busy, lock] = useState(false),
    [peers, compare] = useState<{ time: string; rows: MarketRow[] } | null>(null);
  useEffect(() => {
    const c = new AbortController();
    Promise.all(
      ['bookmark', 'journal'].map((view) =>
        request<{ items: (Bookmark | Ticket)[] }>('/api/desk?view=' + view, undefined, c.signal),
      ),
    )
      .then(([m, t]) => {
        if (c.signal.aborted) return;
        show((m.items as Bookmark[]).filter((x) => x.date === date));
        trades((t.items as Ticket[]).filter((x) => x.date === date || x.closed === date));
      })
      .catch(() => {
        if (!c.signal.aborted) tell('개인 기록을 읽을 수 없습니다.');
      });
    return () => c.abort();
  }, [date]);
  async function save(item: Bookmark, remove = false) {
    lock(true);
    tell('');
    try {
      await store('mark', item, remove);
      show((m) => (remove ? m.filter((a) => a.id !== item.id) : [...m, item]));
      if (!remove) write('');
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function similar() {
    pause();
    if (!current) return;
    lock(true);
    tell('');
    try {
      const { rows } = await request<{ rows: MarketRow[] }>(
        '/api/market/comparison?date=' + date + '&time=' + current.time,
      );
      const distance = (r: MarketRow) =>
        Math.abs(current.diff - r.diff) / 500 +
        Math.abs(current.foreignFlow! - r.foreignFlow!) / 3000 +
        Math.abs(current.instFlow! - r.instFlow!) / 3000;
      compare({
        time: current.time,
        rows: rows
          .filter((r) => valid(r) && r.minute === current.minute)
          .sort((a, b) => distance(a) - distance(b))
          .slice(0, 3),
      });
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  function valid(r?: MarketRow) {
    return (
      r &&
      r.breadthSource === 'LIVE' &&
      r.flowSource === 'LIVE' &&
      r.foreignFlow != null &&
      r.instFlow != null
    );
  }
  const times = tickets.flatMap((t) => [
    ...(t.date === date
      ? [{ id: t.id + 'i', minute: t.minute, note: (t.name || t.code) + ' 매수 ' + n(t.entry) + '원' }]
      : []),
    ...(t.closed === date
      ? [{ id: t.id + 'o', minute: t.closeMinute, note: (t.name || t.code) + ' 매도 ' + n(t.exit) + '원' }]
      : []),
  ]);
  return (
    <section className="ds ds-card ds-stack">
      <div className="ds-line">
        <h2>개인 북마크 · 매매 시점</h2>
        <Link href="/journal">매매일지 ↗</Link>
      </div>
      <form
        className="ds-line ds-bookmark"
        onSubmit={(e) => {
          e.preventDefault();
          pause();
          void save({ id: crypto.randomUUID(), minute, date, note: note.trim() || '북마크' });
        }}
      >
        <input
          aria-label="시점 메모"
          placeholder={minuteLabel(minute) + ' 시점에 남길 개인 메모'}
          value={note}
          maxLength={500}
          onFocus={pause}
          onChange={(e) => write(e.target.value)}
        />
        <button disabled={!date || busy} className="ds-gold">
          ＋ 저장
        </button>
      </form>
      {[...times, ...marks]
        .sort((a, b) => a.minute - b.minute)
        .map((x) => (
          <div className="ds-line" key={x.id}>
            <button aria-pressed={x.minute === minute} onClick={() => jump(x.minute)}>
              {minuteLabel(x.minute)}　{x.note}
            </button>
            {'date' in x && (
              <button disabled={busy} onClick={() => save({ ...x, date }, true)}>
                삭제
              </button>
            )}
          </div>
        ))}
      <div className="ds-line">
        <button disabled={busy || !valid(current) || current!.minute > 930} onClick={similar}>
          과거 유사 시점 비교
        </button>
        <small>최근 20거래일 내 같은 시각의 시장폭 및 외인·기관 수급 기준</small>
      </div>
      {peers?.time === current?.time && peers && (
        <div>
          {peers.rows.length ? (
            peers.rows.map((r) => (
              <a className="ds-row" key={r.date} href={'/replay?date=' + r.date + '&minute=' + r.minute}>
                <b>
                  {r.date} · {r.time}
                </b>
                <span>
                  시장폭 {n(r.diff)} · 외인 {n(r.foreignFlow)}억 · 기관 {n(r.instFlow)}억 ↗
                </span>
              </a>
            ))
          ) : (
            <p>비교할 기록이 없습니다.</p>
          )}
        </div>
      )}
      {status && <p role="alert">{status}</p>}
    </section>
  );
}
