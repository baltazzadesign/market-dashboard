'use client';
import { useEffect, useState, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Modal } from '../dashboard/Modal';
import { isValidDate } from '@/lib/balta-model';
import { useWatch, useDesk, type Stock, request } from './Personal';
import { type IconName } from '../dashboard/Icon';
export const mobileLinks: [string, string, IconName][] = [
  ['/', '홈', 'grid'],
  ['/flow', '수급', 'chart'],
  ['/ai-trading', 'AI 매매', 'activity'],
  ['/stock-flow', '종목', 'search'],
  ['/pulse', 'Pulse', 'layers'],
  ['/command','위험도','activity'],['/equity','종합분석','search'],['/events','일정','calendar'],['/smart-money','조건검색','search'],['/dna','DNA','activity'],['/charts','차트','chart'],['/glance','요약','grid'],
  ['/atlas','지도','layers'],['/practice','모의','chart'],['/close','결산','book'],
  ['/monitor','시장 이벤트','activity'],['/lab','실험실','chart'],['/compare','비교','layers'],
  ['/journal', '일지', 'book'],
  ['/alerts', '알림', 'activity'],
  ['/replay', '복기', 'clock'],
  ['/history', '캘린더', 'calendar'],
  ['/research', '리서치', 'layers'],
  ['/daily', '일별', 'chart'],
  ['/ai-research', '연구소', 'search'],
  ['/board', '게시판', 'book'],
  ['/mypage', '내 정보', 'user'],
];
export function useMobileNav(disabled: boolean) {
  const router = useRouter(),
    path = usePathname(),
    { layout } = useDesk();
  const links = layout.dock
    .map((url) => mobileLinks.find((x) => x[0] === url))
    .filter((x): x is [string, string, IconName] => !!x);
  useEffect(() => {
    if (disabled) return;
    const root = document.documentElement;
    let last = scrollY,
      point: Touch | undefined;
    function scroll() {
      if (Math.abs(scrollY - last) < 10 && scrollY > 60) return;
      // Layout changes during collapse can move the scroll anchor by the height delta.
      if (scrollY>96) root.dataset.compact='true'
      else if(scrollY<46) root.dataset.compact='false'
      last = scrollY;
    }
    function start(e: TouchEvent) {
      point = undefined;
      if (
        e.touches.length !== 1 ||
        innerWidth > 780 ||
        e.touches[0].clientX < 28 ||
        e.touches[0].clientX > innerWidth - 28 ||
        !(e.target instanceof HTMLElement) ||
        e.target.closest(
          'svg,dialog,input,textarea,select,button,a,table,[role=slider],canvas,.chart-plot,.terminal-candle-wrap,[contenteditable]',
        )
      )
        return;
      for (let el: HTMLElement | null = e.target; el; el = el.parentElement)
        if (el.scrollWidth > el.clientWidth + 3 && /auto|scroll/.test(getComputedStyle(el).overflowX))
          return;
      point = e.touches[0];
    }
    function end(e: TouchEvent) {
      if (
        !point ||
        window.getSelection()?.toString() ||
        document.querySelector('dialog[open]') ||
        path === '/journal' ||
        path === '/alerts' ||
        path === '/replay'
      )
        return;
      const dx = e.changedTouches[0].clientX - point.clientX,
        dy = e.changedTouches[0].clientY - point.clientY;
      point = undefined;
      const index = layout.dock.indexOf(path);
      if (index < 0 || Math.abs(dx) < 100 || Math.abs(dy) > 40) return;
      const url = layout.dock[index - Math.sign(dx)];
      if (url) router.push(url);
    }
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchend', end, { passive: true });
    return () => {
      delete root.dataset.compact;
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('touchstart', start);
      window.removeEventListener('touchend', end);
    };
  }, [path, layout, disabled, router]);
  return links;
}
type Entry = { href: string; label: string };
export function Command({
  open,
  close,
  all,
  settings,
}: {
  open: boolean;
  close: () => void;
  all: Entry[];
  settings: () => void;
}) {
  const { rows } = useWatch(open),
    { owner } = useDesk(),
    router = useRouter();
  const [q, query] = useState(''),
    [stocks, set] = useState<Stock[]>([]),
    [recent, history] = useState<Entry[]>([]),
    [selected, pick] = useState(0),
    [status, tell] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const key = 'balta.visited.' + owner;
  useEffect(() => {
    if (open) {
      const timer = requestAnimationFrame(() => field.current?.focus());
      try {
        const cache = JSON.parse(localStorage.getItem(key) || '[]');
        history(
          Array.isArray(cache)
            ? cache.filter((t) => typeof t?.label === 'string' && typeof t.href === 'string')
            : [],
        );
      } catch {
        history([]);
      }
      return () => cancelAnimationFrame(timer);
    }
    query('');
    pick(0);
    set([]);
  }, [open, key]);
  const term = q.toLowerCase().trim(),
    date = term.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  useEffect(() => {
    pick(0);
    set([]);
    tell('');
    if (!term || !open || isValidDate(date)) return;
    const ctrl = new AbortController();
    const handle = setTimeout(() => {
      tell('검색 중…');
      request<{ rows: Stock[] }>('/api/market/stocks?q=' + encodeURIComponent(term), undefined, ctrl.signal)
        .then((j) => {
          if (!ctrl.signal.aborted) {
            set(j.rows.slice(0, 8));
            tell('');
          }
        })
        .catch(() => {
          if (!ctrl.signal.aborted) tell('종목 조회 실패');
        });
    }, 260);
    return () => {
      ctrl.abort();
      clearTimeout(handle);
    };
  }, [term, open, date]);
  const options: ({ group: string } & Entry)[] = [];
  function add(item: Entry, group: string) {
    if (!options.some((x) => x.href === item.href)) options.push({ ...item, group });
  }
  const stock = (s: Stock) => ({
    label: s.name + ' · ' + s.code,
    href: '/stock-flow?code=' + s.code + '&q=' + encodeURIComponent(s.name),
  });
  if (isValidDate(date)) {
    add({ href: '/daily?date=' + date, label: date + ' 일별 분석' }, '날짜');
    add({ href: '/replay?date=' + date, label: date + ' 시장 복기' }, '날짜');
  }
  if (!term && owner)
    recent
      .filter((x) => /^\/(?!\/)[\w?=&%#.-]*$/.test(x.href))
      .slice(0, 4)
      .forEach((x) => add(x, '최근'));
  if (term) stocks.forEach((s) => add(stock(s), '종목'));
  rows
    .filter((r) => r.name.toLowerCase().includes(term) || r.code.includes(term))
    .slice(0, 5)
    .forEach((s) => add(stock(s), '관심'));
  all
    .concat([{ label: '설정 · 프로필', href: '#profile' }])
    .filter((x) => x.label.toLowerCase().includes(term) || (x.href==='/command' && '시장 관제실 동기화 차트'.includes(term)) || (x.href==='/monitor' && '실시간 시장 관제'.includes(term)))
    .forEach((x) => add(x, '메뉴'));
  function go(x: Entry) {
    close();
    if (x.href === '#profile') {
      settings();
      return;
    }
    if (owner)
      try {
        localStorage.setItem(
          key,
          JSON.stringify(
            [{ href: x.href, label: x.label }, ...recent.filter((r) => r.href !== x.href)].slice(0, 6),
          ),
        );
      } catch {}
    const stockMatch = x.href.match(/^\/stock-flow\?code=(\d{6})(?:&q=|$)/);
    if (stockMatch) {
      window.dispatchEvent(new CustomEvent('balta-stock', { detail: stockMatch[1] }));
      return;
    }
    if (x.href.endsWith('.html')) location.assign(x.href);
    else if (location.pathname === x.href.split('?')[0] && x.href.includes('?')) location.assign(x.href);
    else router.push(x.href);
  }
  return (
    <Modal open={open} onClose={close} title="통합 검색" className="ds-search">
      <div className="ds">
        <input
          ref={field}
          value={q}
          type="search"
          autoComplete="off"
          aria-label="종목·메뉴·날짜 검색"
          placeholder="종목, 메뉴 또는 날짜 20261211"
          onChange={(e) => query(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              close();
              return;
            }
            if (e.key === 'Enter' && options[selected]) {
              e.preventDefault();
              go(options[selected]);
            }
            if (['ArrowDown', 'ArrowUp'].includes(e.key) && options.length) {
              e.preventDefault();
              const next = (selected + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
              pick(next);
              document.getElementById('result-' + next)?.scrollIntoView({ block: 'nearest' });
            }
          }}
        />
        <div className="ds-results">
          {options.map((x, i) => (
            <button
              type="button"
              key={x.href}
              id={'result-' + i}
              data-picked={i === selected}
              onClick={() => go(x)}
            >
              <small>{x.group}</small>
              {x.label}
              <span>↗</span>
            </button>
          ))}
          {(!options.length || status) && <p>{status || '검색 결과가 없습니다.'}</p>}
        </div>
        <div className="ds-line">
          <small>↑ ↓ 선택　Enter 이동　Esc 닫기</small>
          {recent.length > 0 && (
            <button
              onClick={() => {
                history([]);
                try {
                  localStorage.removeItem(key);
                } catch {}
              }}
            >
              최근 기록 삭제
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
