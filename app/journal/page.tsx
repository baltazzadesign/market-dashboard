'use client';
import {signalDraft} from '@/lib/journal-link';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { kstParts, formatNumber as n, minuteLabel, timeToMinute, moveDate } from '@/lib/balta-model';
import { stats, type Ticket, unique } from '@/lib/desk';
import {Habit} from '@/components/desk/ScoreLab'
import {AfterTrade} from '@/components/desk/AfterTrade'
import {Review} from '@/components/desk/Review'
import { Modal } from '@/components/dashboard/Modal';
import { request, store, useWatch } from '@/components/desk/Personal';
function Summary({ data }: { data: Ticket[] }) {
  const s = stats(data);
  return (
    <div className="ds-stats">
      {[
        ['실현손익', n(s.amount) + '원'],
        ['투입액 대비', s.rate === null ? '—' : n(s.rate, 2, true) + '%'],
        ['승률', s.win === null ? '—' : n(s.win, 1) + '%'],
        ['청산 / 보유', s.count + ' / ' + (data.length - s.count)],
      ].map(([x, v], i) => (
        <div key={x}>
          <small>{x}</small>
          <b className={i < 2 ? (s.amount > 0 ? 'positive' : s.amount < 0 ? 'negative' : '') : ''}>{v}</b>
        </div>
      ))}
    </div>
  );
}
function Calendar({
  items,
  month,
  day,
  pick,
}: {
  items: Ticket[];
  month: string;
  day: string;
  pick: (x: string) => void;
}) {
  const start = month + '-01',
    first = new Date(start + 'T00:00:00Z').getUTCDay(),
    len = new Date(Date.UTC(+month.slice(0, 4), +month.slice(-2), 0)).getUTCDate();
  return (
    <div className="ds-calendar">
      {'일월화수목금토'.split('').map((d) => (
        <small key={d}>{d}</small>
      ))}
      {Array.from({ length: first }, (_, i) => (
        <span key={i} />
      ))}
      {Array.from({ length: len }, (_, i) => {
        const date = moveDate(start, i),
          s = stats(items.filter((t) => t.closed === date));
        return (
          <button
            key={date}
            type="button"
            aria-pressed={day === date}
            onClick={() => pick(date === day ? '' : date)}
          >
            <small>{i + 1}</small>
            <strong className={s.amount > 0 ? 'positive' : s.amount < 0 ? 'negative' : ''}>
              {s.rate === null ? '' : n(s.rate, 1, true) + '%'}
            </strong>
          </button>
        );
      })}
    </div>
  );
}
export default function Journal() {
  const [data, set] = useState<Ticket[]>([]),
    [msg, tell] = useState(''),
    [month, go] = useState(''),
    [day, pick] = useState(''),
    [draft, edit] = useState<Ticket | null>(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [all, scope] = useState(false);
  const { rows } = useWatch();
  async function load() {
    try {
      const j = await request<{ items: Ticket[] }>('/api/desk?view=journal');
      set(j.items.sort((a, b) => b.date.localeCompare(a.date) || b.minute - a.minute));
      tell('');
    } catch {
      tell('일지를 불러오지 못했습니다. 다시 시도해 주세요.');
    }
  }
  useEffect(() => {
    go(kstParts().date.slice(0, 7));
    void load();
    if (/^\d{6}$/.test(new URLSearchParams(location.search).get('code') ?? '')) add(true);
  }, []);
  function add(fromLink=false) {
    const now = kstParts(),
      date = day || now.date;
    const s = new URLSearchParams(fromLink?location.search:'');
    edit({
      id: crypto.randomUUID(),
      date,
      minute: now.minute,
      code: s.get('code') || '',
      name: (s.get('name')??'').slice(0,50),
      entry: 0,
      quantity: 1,
      exit: null,
      closed: now.date,
      closeMinute: now.minute,
      pattern: '',
      mistake: '',
      note: '',
      ...signalDraft(s,now.date),
    });
    fail('');
  }
  function change(p: Partial<Ticket>) {
    if (draft) edit({ ...draft, ...p });
  }
  async function save(remove = false) {
    if (!draft || busy) return;
    if (remove && !confirm('이 매매 기록을 삭제할까요?')) return;
    wait(true);
    try {
      await store('trade', draft, remove);
      edit(null);
      await load();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const shown = data.filter((x) => all || (x.exit===null ? x.date : x.closed).startsWith(day || month));
  return (
    <main className="ds ds-page ax-sensitive">
      <div className="ds-line">
        <div>
          <small>PRIVATE JOURNAL</small>
          <h1>매매일지</h1>
        </div>
        <button className="ds-gold" onClick={()=>add()}>
          ＋ 매매 기록
        </button>
      </div>
      {msg && (
        <p role="alert">
          {msg} <button onClick={load}>재시도</button>
        </p>
      )}
      <div className="ds-line">
        <input
          aria-label="분석 월"
          type="month"
          min="1900-01"
          max="9999-12"
          value={month}
          onChange={(e) => {
            if (/^\d{4}-(0[1-9]|1[012])$/.test(e.target.value)) {
              go(e.target.value);
              pick('');
              scope(false);
            }
          }}
        />
        <button
          aria-pressed={all}
          onClick={() => {
            scope(!all);
            pick('');
          }}
        >
          {all ? '월별로 보기' : '전체 기간'}
        </button>
      </div>
      <Summary data={shown} /><Habit tickets={shown}/>
      {!all&&!day&&<Review tickets={data} month={month}/>}
      <div className="ds-columns">
        <section className="ds-card ds-stack">
          <div className="ds-line">
            <h2>수익률 캘린더</h2>
            <small>청산일 기준</small>
          </div>
          {month && (
            <Calendar
              items={data}
              month={month}
              day={day}
              pick={(x) => {
                scope(false);
                pick(x);
              }}
            />
          )}
          <small>
            선택한 날짜를 다시 누르면 월 전체를 봅니다. 수익률은 실현손익을 청산한 거래의 매입액 합계로 나눈
            값입니다. 수수료·세금은 제외합니다.
          </small>
        </section>
        <section className="ds-card ds-stack">
          {(['pattern', 'mistake'] as const).map((k) => (
            <div className="ds-stack" key={k}>
              <h2>{k === 'pattern' ? '매매 패턴별 승률' : '반복 실수'}</h2>
              {!shown.some((t) => t[k]) && (
                <p>기록에 {k === 'pattern' ? '패턴을' : '실수 유형을'} 입력하면 여기에 집계됩니다.</p>
              )}
              {unique(shown.map((t) => t[k]).filter(Boolean)).map((label) => {
                const list = shown.filter((x) => x[k] === label),
                  s = stats(list);
                return (
                  <div className="ds-row" key={label}>
                    <b>{label}</b>
                    <span>
                      {list.length}건 ·{' '}
                      {s.win === null ? '청산 전' : n(s.win, 1) + '% · ' + n(s.amount, 0, true) + '원'}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </section>
      </div>
      <section className="ds-card ds-stack">
        <h2>{all ? '전체' : day || month} 기록</h2>
        {!shown.length && !msg && (
          <p>매매 기록이 없습니다. 매수가와 수량을 먼저 적고 청산 후 수정할 수 있어요.</p>
        )}
        {shown.map((t) => (
          <article key={t.id} className="ds-rule ds-stack">
            <div className="ds-line">
              <b>
                {t.name} {t.code}　{n(t.quantity)}주
              </b>
              <span>
                {n(t.entry)}원 →{' '}
                {t.exit ? n(t.exit) + '원 · ' + n(stats([t]).amount, 0, true) + '원' : '보유 중'}
              </span>
            </div>
            <small>
              {t.date} {minuteLabel(t.minute)} 진입　
              {t.exit ? t.closed + ' ' + minuteLabel(t.closeMinute) + ' 청산' : ''}
            </small>
            <p>{t.context}</p><AfterTrade ticket={t}/>
            <p>{[t.pattern, t.mistake, t.note].filter(Boolean).join(' · ')}</p>
            <div className="ds-line">
              <Link href={'/replay?date=' + t.date + '&minute=' + t.minute}>진입 시점 복기 ↗</Link>
              <button
                onClick={() => {
                  fail('');
                  edit({
                    ...t,
                    closed: t.closed || kstParts().date,
                    closeMinute: t.exit ? t.closeMinute : kstParts().minute,
                  });
                }}
              >
                수정 · 청산
              </button>
            </div>
          </article>
        ))}
      </section>
      <Modal
        title="개인 매매 기록"
        open={!!draft}
        onClose={() => {
          if (!busy) edit(null);
        }}
        className="ds-sheet"
      >
        {draft && (
          <form
            className="ds-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {draft.note.startsWith('AI 매매 후보 기준') && <p role="status">후보 신호의 분봉 시각과 기준가를 불러왔어요. 실제 체결 내역에 맞게 수정한 뒤 저장하세요.</p>}
            <fieldset className="ds-grid" disabled={busy}>
              <label>
                종목코드
                <input
                  required
                  list="symbols"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  value={draft.code}
                  onChange={(e) => {
                    const code = e.target.value;
                    change({ code, name: rows.find((r) => r.code === code)?.name || '' });
                  }}
                  placeholder="005930"
                />
              </label>
              <datalist id="symbols">
                {rows.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name}
                  </option>
                ))}
              </datalist>
              <label>
                종목명
                <input
                  maxLength={50}
                  value={draft.name}
                  onChange={(e) => change({ name: e.target.value })}
                />
              </label>
              {(
                [
                  'date',
                  'minute',
                  'entry',
                  'quantity',
                  'exit',
                  'closed',
                  'closeMinute',
                  'pattern',
                  'mistake',
                ] as const
              ).map((k, i) => {
                const isTime = k === 'minute' || k === 'closeMinute';
                if (!draft.exit && (k === 'closed' || k === 'closeMinute')) return null;
                return (
                  <label key={k}>
                    {
                      [
                        '진입일',
                        '진입 시각',
                        '매수가 (원)',
                        '수량 (주)',
                        '매도가 (보유 시 비움)',
                        '청산일',
                        '청산 시각',
                        '패턴',
                        '실수 유형',
                      ][i]
                    }
                    <input
                      type={
                        isTime
                          ? 'time'
                          : k === 'closed' || k === 'date'
                            ? 'date'
                            : i < 5
                              ? 'number'
                              : 'text'
                      }
                      min={i >= 2 && i <= 4 ? 1 : undefined}
                      required={i !== 4 && i < 7}
                      maxLength={50}
                      placeholder={i === 7 ? '예) 돌파' : i === 8 ? '예) 추격 진입' : ''}
                      value={isTime ? (draft[k] < 0 ? '' : minuteLabel(draft[k])) : draft[k] || ''}
                      onChange={(e) => {
                        const v = e.target.value;
                        change({
                          [k]: isTime
                            ? v
                              ? timeToMinute(v)
                              : -1
                            : i >= 2 && i <= 4
                              ? v
                                ? +v
                                : i === 4
                                  ? null
                                  : 0
                              : v,
                        });
                      }}
                    />
                  </label>
                );
              })}
            </fieldset>
            <label>
              복기 메모
              <textarea
                rows={3}
                maxLength={1500}
                value={draft.note}
                onChange={(e) => change({ note: e.target.value })}
              />
            </label>
            <small>이 계정에만 저장합니다. 진입 시각까지의 시장 기록과 Pulse를 함께 남깁니다.</small>
            {error && <p role="alert">{error}</p>}
            <div className="ds-line">
              {data.some((t) => t.id === draft.id) && (
                <button type="button" disabled={busy} onClick={() => save(true)}>
                  삭제
                </button>
              )}
              <button className="ds-gold" disabled={busy}>
                {busy ? '저장 중…' : '일지 저장'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </main>
  );
}
