'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useDesk, useWatch } from './Personal';
import { Modal } from '../dashboard/Modal';
import { stockCode, useDevice } from './Device';
import { valid } from './Device';
const MiniPlot = dynamic(() => import('./Plots').then((m) => m.Plot), { ssr: false });
const shortcuts = [
  ['/', '대시보드'],
  ['/charts', '멀티차트'],
  ['/dna', '시장 DNA'],
  ['/lab', '전략 실험실'],
  ['/replay', '타임머신'],
  ['/glance', '한눈에 보기'],
];
const actions = [...shortcuts, ['prev', '이전 차트'], ['next', '다음 차트']];
const defaults = {
  hand: false,
  economy: false,
  hover: true,
  pull: true,
  recent: true,
  keys: ['1', '2', '3', '4', '5', '6', '', ''],
};
const selector = 'a[data-stock-code],a.br-stock,a[href^="/stock-flow?code="]';
function symbol(el: Element | null) {
  const link = el?.closest<HTMLAnchorElement>(selector);
  return link?.dataset.stockCode || (link?.href ? new URL(link.href).searchParams.get('code') : '') || '';
}
export function Recent({ close }: { close?: () => void }) {
  const [recent, save] = useDevice<string[]>('recent', []);
  const [prefs] = useDevice('controls', defaults);
  const { rows } = useWatch(!!recent.length && prefs.recent);
  if (!prefs.recent || !recent.length) return null;
  return (
    <section className="ds-stack dn-private">
      <div className="ds-line">
        <h3>최근 본 종목</h3>
        <button onClick={() => save([])}>기록 지우기</button>
      </div>
      <div className="ds-options">
        {recent.filter(stockCode).map((c) => (
          <Link href={'/stock-flow?code=' + c} key={c} onClick={close}>
            {rows.find((s) => s.code === c)?.name || c}
          </Link>
        ))}
      </div>
    </section>
  );
}
export function ToolSettings() {
  const [prefs, save, error] = useDevice('controls', defaults);
  const [, clear] = useDevice<string[]>('recent', []);
  return (
    <details className="ds dn-control">
      <summary>한 손 모드 · 성능 · 단축키</summary>
      <div className="ds-stack">
        {(['hand', 'pull', 'hover', 'recent', 'economy'] as const).map((k, i) => (
          <label key={k} className="ds-check">
            <input
              type="checkbox"
              checked={prefs[k]}
              onChange={(e) => {
                save({ ...prefs, [k]: e.target.checked });
                if (k === 'recent' && !e.target.checked) clear([]);
              }}
            />
            {
              [
                '한 손 모드 · 하단 빠른 메뉴',
                '당겨서 새로고침',
                '종목에 마우스를 올려 미리보기',
                '최근 종목 10개 기억',
                '절전 모드 · 동작과 조회 줄이기',
              ][i]
            }
          </label>
        ))}
        <small>이 기기에서 Alt와 지정한 키를 함께 누르세요. 키가 겹치면 서로 바뀝니다.</small>
        {actions.map(([path, label], i) => (
          <label className="ds-line" key={path}>
            {label}
            <select
              aria-label={label + ' 단축키'}
              value={prefs.keys[i] ?? ''}
              onChange={(e) => {
                const keys = actions.map((_, j) => prefs.keys[j] ?? ''),
                  key = e.target.value,
                  j = keys.indexOf(key);
                if (key && j >= 0) keys[j] = keys[i];
                keys[i] = key;
                save({ ...prefs, keys });
              }}
            >
              <option value="">끔</option>
              {Array.from('1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ').map((k) => (
                <option key={k} value={k}>
                  Alt + {k}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button onClick={() => save(defaults)}>조작 설정 초기화</button>
        {error && <small role="alert">{error}</small>}
      </div>
    </details>
  );
}
export function WorkTools() {
  const { owner } = useDesk(),
    path = usePathname(),
    router = useRouter();
  const [prefs] = useDevice('controls', defaults);
  const [pinned, pin, err] = useDevice('pin', '');
  const [recent, save] = useDevice<string[]>('recent', []);
  const [closed, fold] = useState(false),
    [open, sheet] = useState(false),
    [tip, show] = useState<{ x: number; y: number; code: string }>(),
    [pull, tell] = useState('');
  const last = useRef(recent);
  useEffect(() => {
    last.current = recent;
  }, [recent]);
  useEffect(() => {
    sheet(false);
    show(undefined);
  }, [path]);
  useEffect(() => {
    if (!owner) return;
    const root = document.documentElement;
    root.dataset.economy = String(prefs.economy);
    function remember(c: string) {
      if (!prefs.recent || !stockCode(c) || last.current[0] === c) return;
      last.current = [c, ...last.current.filter((x) => x !== c)].slice(0, 10);
      save(last.current);
    }
    function key(e: KeyboardEvent) {
      if (
        !e.altKey ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.defaultPrevented ||
        document.querySelector('dialog[open]') ||
        (e.target instanceof Element && e.target.closest('input,select,textarea,[contenteditable]'))
      )
        return;
      const k = e.code.replace(/^(Digit|Key)/, ''),
        target = actions[prefs.keys.indexOf(k)];
      if (target) {
        if (target[0] === 'prev' || target[0] === 'next') {
          if (path !== '/charts') return;
          e.preventDefault();
          window.dispatchEvent(
            new CustomEvent('balta-chart-cycle', { detail: target[0] === 'next' ? 1 : -1 }),
          );
          return;
        }
        e.preventDefault();
        router.push(target[0]);
      }
    }
    function track(e: Event) {
      remember((e as CustomEvent).detail);
    }
    function click(e: MouseEvent) {
      if (e.target instanceof Element) remember(symbol(e.target));
    }
    function fixed(e: Event) {
      const v = (e as CustomEvent).detail;
      if (typeof v === 'string' && valid(v)) {
        pin(v);
        remember(v);
        fold(false);
      }
    }
    let timer = 0;
    function cancel() {
      clearTimeout(timer);
      show(undefined);
    }
    function hover(e: PointerEvent) {
      if (
        e.pointerType !== 'mouse' ||
        !(e.target instanceof Element) ||
        path === '/replay' ||
        prefs.economy ||
        !prefs.hover ||
        document.querySelector('dialog[open]')
      )
        return;
      const el = e.target.closest(selector),
        c = symbol(el);
      if (!el || !stockCode(c) || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return;
      cancel();
      timer = window.setTimeout(() => {
        if (el.matches(':hover'))
          show({
            code: c,
            x: Math.max(6, Math.min(innerWidth - 282, e.clientX + 14)),
            y: e.clientY + 210 > innerHeight ? Math.max(4, e.clientY - 205) : e.clientY + 18,
          });
      }, 550);
    }
    function out(e: PointerEvent) {
      if (
        e.target instanceof Element &&
        e.target.closest(selector) &&
        (!(e.relatedTarget instanceof Element) ||
          e.relatedTarget.closest(selector) !== e.target.closest(selector))
      )
        cancel();
    }
    window.addEventListener('keydown', key);
    window.addEventListener('click', click, true);
    window.addEventListener('balta-pin', fixed);
    window.addEventListener('balta-stock', track);
    window.addEventListener('balta-visit', track);
    document.addEventListener('pointerover', hover);
    document.addEventListener('pointerout', out);
    document.addEventListener('scroll', cancel, true);
    return () => {
      delete root.dataset.economy;
      clearTimeout(timer);
      window.removeEventListener('click', click, true);
      window.removeEventListener('keydown', key);
      window.removeEventListener('balta-pin', fixed);
      window.removeEventListener('balta-stock', track);
      window.removeEventListener('balta-visit', track);
      document.removeEventListener('pointerover', hover);
      document.removeEventListener('pointerout', out);
      document.removeEventListener('scroll', cancel, true);
    };
  }, [owner, prefs, pin, save, path, router]);
  useEffect(() => {
    if (
      !owner ||
      !prefs.pull ||
      ![
        '/',
        '/glance',
        '/charts',
        '/dna',
        '/atlas',
        '/monitor',
        '/lab',
        '/close',
        '/flow',
        '/breadth',
        '/pulse',
      ].includes(path)
    )
      return;
    let origin: Touch | undefined,
      armed = false,
      timeout = 0;
    function start(e: TouchEvent) {
      armed = false;
      origin = undefined;
      if (
        scrollY > 0 ||
        e.touches.length !== 1 ||
        document.querySelector('dialog[open]') ||
        !(e.target instanceof Element) ||
        e.target.closest(
          'input,select,textarea,button,svg,canvas,a,table,header,[role=slider],[contenteditable]',
        )
      )
        return;
      origin = e.touches[0];
    }
    function reset() {
      origin = undefined;
      armed = false;
      tell('');
    }
    function move(e: TouchEvent) {
      if (!origin) return;
      if (e.touches.length !== 1 || scrollY > 0 || Math.abs(e.touches[0].clientX - origin.clientX) > 45)
        return reset();
      const gap = e.touches[0].clientY - origin.clientY;
      if (gap < 0) return reset();
      if (e.cancelable && gap > 4) e.preventDefault();
      armed = gap > 90;
      tell(armed ? '놓으면 새로고침' : gap > 22 ? '아래로 더 당기세요' : '');
    }
    function end() {
      if (armed) {
        window.dispatchEvent(new Event('balta-refresh'));
        tell('새로고침 요청됨');
        clearTimeout(timeout);
        timeout = window.setTimeout(() => tell(''), 1200);
      } else tell('');
      origin = undefined;
      armed = false;
    }
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', reset);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', reset);
    };
  }, [path, owner, prefs.pull]);
  if (!owner) return null;
  return (
    <>
      {pull && (
        <div role="status" className="dn-pull">
          {pull}
        </div>
      )}
      {tip && (
        <aside className="dn-tip ds ds-card" style={{ left: tip.x, top: tip.y }}>
          <MiniPlot code={tip.code} mini preview />
        </aside>
      )}
      {pinned && valid(pinned) && path !== '/replay' && (
        <aside className="dn-pin ds ds-card dn-private" aria-label="고정 차트">
          <div className="ds-line">
            <Link href={stockCode(pinned) ? '/stock-flow?code=' + pinned : '/charts'}>
              {stockCode(pinned) ? pinned : '멀티차트'} ↗
            </Link>
            <div className="ds-options">
              <button aria-label={closed ? '차트 펼치기' : '차트 접기'} onClick={() => fold(!closed)}>
                {closed ? '＋' : '−'}
              </button>
              <button aria-label="고정 해제" onClick={() => pin('')}>
                ×
              </button>
            </div>
          </div>
          {!closed && <MiniPlot code={pinned} mini />}
          {err && <small>{err}</small>}
        </aside>
      )}
      {prefs.hand && (
        <button aria-label="한 손 메뉴" className="dn-hand" onClick={() => sheet(true)}>
          메뉴
        </button>
      )}
      <Modal open={open} onClose={() => sheet(false)} className="ds-sheet dn-sheet" title="한 손 메뉴">
        <div className="ds ds-stack">
          <div className="dn-jump">
            {[...shortcuts, ['/journal', '매매일지'], ['/alerts', '알림센터'], ['/monitor', '시장 관제']].map(
              ([url, t]) => (
                <Link href={url} key={url} onClick={() => sheet(false)}>
                  {t}
                </Link>
              ),
            )}
          </div>
          {open && <Recent close={() => sheet(false)} />}
        </div>
      </Modal>
    </>
  );
}
