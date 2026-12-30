'use client';
import { useEffect, useState, useRef, type CSSProperties, type ReactNode } from 'react';
import {tap} from '../visual/Haptics';
import { columns, moveCard, resizeCard, widths } from '@/lib/desk-layout';
import { useDesk } from './Personal';
import { panels, modes, preset, layoutOf, type Panel, type Layout } from '@/lib/desk';
import { mobileLinks } from './Command';
import { Modal } from '../dashboard/Modal';
import { Icon } from '../dashboard/Icon';
export function LayoutButton({ start, arranging }: { start: (x: Layout) => void; arranging: boolean }) {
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
  useEffect(()=>{
    if(!ready||arranging)return;
    const edit=()=>{change(layout);tell('');requestAnimationFrame(()=>document.getElementById('bt-dock-edit')?.scrollIntoView({block:'center'}))};
    window.addEventListener('bt-edit-board',edit);
    const url=new URL(location.href);
    if(url.searchParams.get('editDock')==='1'){
      url.searchParams.delete('editDock');
      window.history.replaceState(window.history.state,'',url);
      edit()
    }
    return ()=>window.removeEventListener('bt-edit-board',edit)
  },[layout,ready,arranging]);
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
        disabled={arranging}
        aria-label="대시보드 편집"
        title={"대시보드 편집 · " + layout.mode}
        className="ds-edit"
        onClick={() => {
          change(layout);
          tell('');
        }}
      >
        <Icon name="settings" size={18} />
        <span>화면 편집</span>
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
            <div className="ds-line">
              <h3>카드 순서와 너비</h3>
              <button
                disabled={!ready || saving}
                onClick={() => {
                  start(draft);
                  change(null);
                }}
              >
                화면에서 직접 배치
              </button>
            </div>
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
                      change(resizeCard(draft, k, Number(e.target.value)));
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
            <h3 id="bt-dock-edit">모바일 하단 메뉴</h3><p>다섯 칸을 선택하세요. 중복 선택하면 두 메뉴가 서로 바뀝니다.</p>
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
export function Board({
  trading=false,
  cards,
  activity,
  draft,
  arrange,
}: {
  trading?: boolean;
  cards: Record<Panel, ReactNode>;
  activity: ReactNode;
  draft: Layout | null;
  arrange: (x: Layout | null) => void;
}) {
  const { layout: stored, save } = useDesk();
  const layout = draft ?? stored;
  const normal=layout.order.filter((k)=>!layout.hidden.includes(k));
  const visible:Panel[]=trading&&!draft?['charts',...normal.filter(k=>k!=='charts')]:normal;
  const [busy, lock] = useState(false);
  const [note, tell] = useState('');
  const [target, aim] = useState<Panel | null>(null);
  const editing = !!draft;
  const strip = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const action = useRef<{ panel: Panel; id: number; start: number; size: number; resize: boolean } | null>(
    null,
  );
  useEffect(() => {
    if (!editing) return;
    strip.current?.scrollIntoView({ block: 'center' });
    strip.current?.focus({ preventScroll: true });
    return () => {
      action.current = null;
    };
  }, [editing]);
  function end() {
    action.current = null;
    aim(null);
  }
  function grip(k: Panel, resize: boolean) {
    return {
      onPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
        if (busy || !e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        action.current = { panel: k, id: e.pointerId, start: e.clientX, size: columns(layout, k), resize };
      },
      onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
        const a = action.current;
        if (!a || e.pointerId !== a.id || !grid.current || busy) return;
        if (a.resize) {
          const wanted = a.size + (12 * (e.clientX - a.start)) / grid.current.clientWidth;
          const w = widths.reduce((best, v) => (Math.abs(wanted - v) < Math.abs(wanted - best) ? v : best));
          if (columns(layout, k) !== w) arrange(resizeCard(layout, k, w));
          return;
        }
        if (e.clientY < 95 || e.clientY > innerHeight - 70) window.scrollBy(0, e.clientY < 95 ? -24 : 24);
        const panel = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-card]')
          ?.dataset.card as Panel | undefined;
        aim(panel && visible.includes(panel) && panel !== k ? panel : null);
      },
      onPointerUp(e: React.PointerEvent<HTMLButtonElement>) {
        if (action.current?.id !== e.pointerId) return;
        if (!busy && !resize && target) {tap();arrange(moveCard(layout, k, target));}
        end();
      },
      onLostPointerCapture: end,
      onPointerCancel: end,
    };
  }

  const [folded,fold]=useState<Panel[]>([]);
  useEffect(()=>{
    const desktop=matchMedia('(min-width:761px)');
    const reset=()=>{if(desktop.matches)fold([])};
    desktop.addEventListener('change',reset);
    return ()=>desktop.removeEventListener('change',reset);
  },[]);
  const [focus, zoom] = useState<Panel | null>(null);
  // Keep the event list with the market summary for custom widths, editing and fullscreen.
  const pair = visible.indexOf('context');
  const pairWatch = !editing && !focus && pair >= 0 && visible[pair + 1] === 'watch'
    && columns(layout,'context') === 6 && columns(layout,'watch') === 6
    && visible.slice(0,pair).every(k => columns(layout,k) === 12);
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
      {draft && (
        <div className="ds ds-card ds-line dn-arrange" ref={strip} tabIndex={-1}>
          <div>
            <h3>화면 배치 편집</h3>
            <small role="status">
              {note || '이동 손잡이로 끌거나 화살표로 옮기세요. 너비는 PC 화면에 적용됩니다.'}
            </small>
          </div>
          <div className="ds-options">
            <button
              disabled={busy}
              onClick={() => {
                end();
                tell('');
                arrange(null);
              }}
            >
              취소
            </button>
            <button
              className="ds-gold"
              disabled={busy}
              onClick={async () => {
                lock(true);
                end();
                try {
                  await save(draft);
                  tell('');
                  arrange(null);
                } catch {
                  tell('저장에 실패했습니다. 다시 시도하세요.');
                } finally {
                  lock(false);
                }
              }}
            >
              {busy ? '저장 중…' : '변경 저장'}
            </button>
          </div>
        </div>
      )}
      <div ref={grid} className="terminal-board ds-board" data-edit={editing}>
        {visible.map((k, i) => (
          <section
            key={k}
            aria-label={panels[k]}
            style={{ '--dn-cols': columns(layout, k) } as CSSProperties}
            data-expanded={focus === k}
            data-card={k}
            data-target={editing && target === k}
            className={'ds-slot ' + (layout.half.includes(k) ? 'ds-half' : '')}
          >
            {draft && (
              <div className="ds ds-line dn-card-tools">
                <button
                  {...grip(k, false)}
                  aria-label={panels[k] + ' 이동'}
                  className="dn-grip" style={{touchAction:"none"}} title="끌어서 순서 변경"
                  disabled={busy}
                >
                  ⠿　{panels[k]}
                </button>
                <div className="ds-options">
                  <button
                    aria-label={panels[k] + ' 앞으로'}
                    disabled={busy || !i}
                    onClick={() => arrange(moveCard(layout, k, visible[i - 1]))}
                  >
                    ↑
                  </button>
                  <button
                    aria-label={panels[k] + ' 뒤로'}
                    disabled={busy || i === visible.length - 1}
                    onClick={() => arrange(moveCard(layout, k, visible[i + 1]))}
                  >
                    ↓
                  </button>
                  <select
                    disabled={busy}
                    aria-label={panels[k] + ' 너비'}
                    value={columns(layout, k)}
                    onChange={(e) => arrange(resizeCard(layout, k, +e.target.value))}
                  >
                    {widths.map((w, j) => (
                      <option key={w} value={w}>
                        {['1/3', '반폭', '2/3', '전체'][j]}
                      </option>
                    ))}
                  </select>
                  <button
                    disabled={busy}
                    aria-label={panels[k] + ' 너비 조절'}
                    className="dn-resize"
                    {...grip(k, true)}
                  >
                    ↔
                  </button>
                </div>
              </div>
            )}
            {!draft && !['stats', 'links', 'charts'].includes(k) && (
              <div className={(focus !== k && ['capital','flows','ranks'].includes(k) ? 'br-section-label' : 'br-zoom')+(!focus?' bt-section-tools':'')}>
                {focus!==k&&<span className={['capital','flows','ranks'].includes(k)?'':'bt-mobile-heading'}>{panels[k]}</span>}
                {!focus&&<button type="button" className="bt-fold" aria-expanded={!folded.includes(k)} aria-label={panels[k]+(folded.includes(k)?' 펼치기':' 접기')} onClick={()=>fold(xs=>xs.includes(k)?xs.filter(x=>x!==k):[...xs,k])}>{folded.includes(k)?'펼치기 ＋':'접기 −'}</button>}
                <button
                  className="br-expand"
                  aria-label={panels[k] + (focus === k ? ' 축소' : ' 전체화면')}
                  aria-pressed={focus === k}
                  onClick={() => zoom(focus === k ? null : k)}
                >
                  <Icon name={focus === k ? 'close' : 'expand'} size={15} />
                </button>
              </div>
            )}
            {(draft||focus||!folded.includes(k))&&cards[k]}
            {(draft||focus||!folded.includes(k))&&k === (pairWatch ? 'watch' : 'context') && activity}
          </section>
        ))}
      </div>
    </>
  );
}
