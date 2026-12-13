'use client';
import { useEffect, useState, useRef, type CSSProperties, type ReactNode } from 'react';
import { useDesk } from './Personal';
import { panels, modes, preset, layoutOf, type Panel, type Layout } from '@/lib/desk';
import { mobileLinks } from './Command';
import { Modal } from '../dashboard/Modal';
import { Icon } from '../dashboard/Icon';
export function LayoutButton() {
  const { layout, save, ready, error, owner } = useDesk();
  const [slot, select] = useState('장전');
  function workspace(write: boolean) {
    if (!owner || !draft) return;
    try {
      const key = 'balta.layout.' + owner + '.' + slot;
      if (write) {
        localStorage.setItem(key, JSON.stringify(draft));
        tell(slot + ' 배치를 이 기기에 저장했습니다.');
        return;
      }
      const raw = localStorage.getItem(key);
      if (!raw) {
        tell('먼저 ' + slot + ' 배치를 기기에 저장하세요.');
        return;
      }
      change(layoutOf(JSON.parse(raw)));
      tell(slot + ' 배치를 불러왔습니다. 배치 저장을 눌러 적용하세요.');
    } catch {
      tell('이 기기의 저장 공간을 확인하세요.');
    }
  }
  const [draft, change] = useState<Layout | null>(null),
    [message, tell] = useState(''),
    [saving, busy] = useState(false);
  const dragged = useRef<Panel | null>(null);
  function move(k: Panel, to: number) {
    if (!draft || to < 0 || to >= draft.order.length) return;
    const order = draft.order.filter((t) => t !== k);
    order.splice(to, 0, k);
    change({ ...draft, order });
  }
  function toggle(k: Panel, key: 'hidden' | 'half') {
    if (!draft) return;
    const a = draft[key];
    if (key === 'hidden' && !a.includes(k) && a.length === draft.order.length - 1) {
      tell('카드를 하나 이상 표시하세요.');
      return;
    }
    tell('');
    change({ ...draft, [key]: a.includes(k) ? a.filter((x) => x !== k) : [...a, k] });
  }
  return (
    <>
      <button
        aria-label="대시보드 편집"
        title="대시보드 편집"
        className="ds-edit"
        onClick={() => {
          change(layout);
          tell('');
        }}
      >
        <Icon name="settings" size={18} />
        <span>{layout.mode}</span>
      </button>
      <Modal open={!!draft} onClose={() => change(null)} title="대시보드 편집" className="ds-sheet">
        {draft && (
          <div className="ds ds-stack">
            <small>모드를 선택하면 기본 배치로 바뀝니다. 저장 전까지 기존 화면은 유지됩니다.</small>
            <div className="ds-options">
              {modes.map((m) => (
                <button
                  key={m}
                  aria-pressed={draft.mode === m}
                  onClick={() => change({ ...preset(m), dock: draft.dock })}
                >
                  {m}
                </button>
              ))}
            </div>
            <h3>즐겨찾는 작업 화면</h3>
            <div className="ds-options">
              <select
                aria-label="작업 시간대"
                value={slot}
                onChange={(e) => {
                  select(e.target.value);
                  tell('');
                }}
              >
                {['장전', '장중', '장마감'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <button disabled={!owner} onClick={() => workspace(true)}>
                기기에 저장
              </button>
              <button disabled={!owner} onClick={() => workspace(false)}>
                불러오기
              </button>
            </div>
            {message && <small role="status">{message}</small>}
            <h3>카드 순서와 너비</h3>
            <small>끌어 놓거나 화살표로 이동하세요. 좁은 화면은 한 열로 표시됩니다.</small>
            <div>
              {draft.order.map((k, i) => (
                <div
                  key={k}
                  className="ds-order"
                  draggable
                  onDragStart={(e) => {
                    dragged.current = k;
                    e.dataTransfer.setData('text/plain', k);
                  }}
                  onDragEnd={() => (dragged.current = null)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragged.current) move(dragged.current, i);
                  }}
                >
                  <label className="ds-check">
                    <input
                      type="checkbox"
                      checked={!draft.hidden.includes(k)}
                      onChange={() => toggle(k, 'hidden')}
                    />
                    {panels[k]}
                  </label>
                  <select
                    aria-label={panels[k] + ' 너비'}
                    value={draft.widths?.[k] ?? (draft.half.includes(k) ? 6 : 12)}
                    onChange={(e) => {
                      const w = Number(e.target.value);
                      change({
                        ...draft,
                        half: [...draft.half.filter((a) => a !== k), ...(w === 6 ? [k] : [])],
                        widths: { ...draft.widths, [k]: w },
                      });
                    }}
                  >
                    <option value={4}>1/3</option>
                    <option value={6}>반폭</option>
                    <option value={8}>2/3</option>
                    <option value={12}>전체</option>
                  </select>
                  <button aria-label={panels[k] + ' 위로'} disabled={!i} onClick={() => move(k, i - 1)}>
                    ↑
                  </button>
                  <button
                    aria-label={panels[k] + ' 아래로'}
                    disabled={i === draft.order.length - 1}
                    onClick={() => move(k, i + 1)}
                  >
                    ↓
                  </button>
                </div>
              ))}
            </div>
            <h3>모바일 하단 메뉴</h3>
            <div className="ds-docks">
              {draft.dock.map((v, i) => (
                <select
                  key={i}
                  aria-label={'바로가기 ' + (i + 1)}
                  value={v}
                  onChange={(e) => {
                    const dock = draft.dock.slice(),
                      j = dock.indexOf(e.target.value);
                    if (j !== -1) dock[j] = v;
                    dock[i] = e.target.value;
                    change({ ...draft, dock });
                  }}
                >
                  {mobileLinks.map(([url, label]) => (
                    <option key={url} value={url}>
                      {label}
                    </option>
                  ))}
                </select>
              ))}
            </div>
            {error && <p role="alert">{error}</p>}
            <div className="ds-line ds-sticky">
              <button onClick={() => change(preset('기본'))}>초기화</button>
              <button
                className="ds-gold"
                disabled={!ready || saving}
                onClick={async () => {
                  busy(true);
                  try {
                    await save(draft);
                    change(null);
                  } catch (e) {
                    tell((e as Error).message);
                  } finally {
                    busy(false);
                  }
                }}
              >
                {saving ? '저장 중…' : '배치 저장'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
export function Board({ cards }: { cards: Record<Panel, ReactNode> }) {
  const { layout } = useDesk();
  const [focus, zoom] = useState<Panel | null>(null);
  useEffect(() => {
    if (!focus) return;
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) zoom(null);
    };
    const prior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onEscape);
    return () => {
      document.body.style.overflow = prior;
      document.removeEventListener('keydown', onEscape);
    };
  }, [focus]);
  useEffect(() => {
    document.documentElement.dataset.desk = layout.mode;
    return () => {
      delete document.documentElement.dataset.desk;
    };
  }, [layout.mode]);
  return (
    <>
      {layout.mode === '멀티 모니터' && (
        <div className="ds ds-options ds-monitors">
          <strong>독립 창 열기</strong>
          {[
            ['kospi', 'KOSPI'],
            ['kosdaq', 'KOSDAQ'],
            ['flow', '수급'],
            ['breadth', '시장폭'],
          ].map(([k, label]) => (
            <a key={k} href={'/?screen=' + k} target="_blank" rel="noopener noreferrer">
              {label} ↗
            </a>
          ))}
        </div>
      )}
      <div className="terminal-board ds-board">
        {layout.order
          .filter((k) => !layout.hidden.includes(k))
          .map((k) => (
            <section
              key={k}
              aria-label={panels[k]}
              style={{ '--dn-cols': layout.widths?.[k] ?? (layout.half.includes(k) ? 6 : 12) } as CSSProperties}
              data-expanded={focus === k}
              className={'ds-slot ' + (layout.half.includes(k) ? 'ds-half' : '')}
            >
              {!['stats', 'links', 'charts'].includes(k) && (
                <button
                  className="br-expand"
                  aria-label={panels[k] + (focus === k ? ' 축소' : ' 전체화면')}
                  aria-pressed={focus === k}
                  onClick={() => zoom(focus === k ? null : k)}
                >
                  <Icon name={focus === k ? 'close' : 'expand'} size={15} />
                </button>
              )}
              {cards[k]}
            </section>
          ))}
      </div>
    </>
  );
}
