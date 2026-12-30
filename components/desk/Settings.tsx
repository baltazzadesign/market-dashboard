'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { FestivalScene } from './Festival';
import { seasons, themes, type Options } from '@/lib/desk-options';
import { useDesk, type Stock } from './Personal';
import { Modal } from '../dashboard/Modal';
export function DisplaySettings() {
  const { options, ready, update, error } = useDesk();
  const [msg, tell] = useState(''),
    [supported, set] = useState(false);
  useEffect(() => set(typeof navigator.vibrate === 'function'), []);
  async function edit(patch: Partial<Options>) {
    tell('저장 중…');
    try {
      await update(patch);
      tell('내 계정에 저장했습니다.');
    } catch {
      tell('설정을 저장하지 못했어요.');
    }
  }
  return (
    <div className="ds br-settings">
      <div className="ds-options">
        {themes.map((t, i) => (
          <button
            key={t}
            aria-pressed={options.theme === t}
            disabled={!ready}
            onClick={() => edit({ theme: t })}
          >
            <i className={'br-swatch s' + i} />
            {t}
          </button>
        ))}
      </div>
      <label>
        시즌 장식
        <select
          value={options.season}
          disabled={!ready}
          onChange={(e) => edit({ season: e.target.value as Options['season'] })}
        >
          {seasons.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <FestivalScene preview />
      {supported ? (
        <label>
          터치 진동 · 차트 탐색 및 새 중요 신호 포함
          <input
            type="checkbox"
            checked={options.haptic}
            onChange={(e) => edit({ haptic: e.target.checked })}
            disabled={!ready}
          />
        </label>
      ) : (
        <small>이 브라우저는 터치 진동을 지원하지 않습니다.</small>
      )}
      {(msg || error) && <small role="status">{error || msg}</small>}
    </div>
  );
}
export function Visit() {
  const path = usePathname(),
    { owner } = useDesk();
  useEffect(() => {
    if (!owner || path === '/login' || path === '/setup') return;
    try {
      const key = 'balta.visits.' + owner,
        list = JSON.parse(localStorage.getItem(key) || '[]');
      localStorage.setItem(key, JSON.stringify([path, ...(Array.isArray(list) ? list : [])].slice(0, 60)));
    } catch {}
  }, [owner, path]);
  return null;
}
type Shortcut={href:string;label:string};
export function RecentPages({links,favorites,close}:{links:Shortcut[];favorites:Shortcut[];close:()=>void}){
  const {owner}=useDesk(),path=usePathname();
  const [recent,set]=useState<string[]>([]);
  useEffect(()=>{
    set([]);
    if(!owner)return;
    try{
      const paths=JSON.parse(localStorage.getItem('balta.visits.'+owner)||'[]');
      if(Array.isArray(paths))set(paths.filter(v=>typeof v==='string'))
    }catch{}
  },[owner]);
  const pages=[...new Set(recent)].filter(p=>!favorites.some(l=>l.href===p)&&!['/history','/board','/updates','/alerts','/'].includes(p)).flatMap(p=>links.filter(l=>l.href===p&&p!==path).slice(0,1)).slice(0,4);
  const chips=(rows:Shortcut[])=>rows.map(x=><Link key={x.href} onClick={close} href={x.href}>{x.label}</Link>);
  return <section className="bt-recent"><h3>즐겨찾기 · 하단 메뉴</h3><div>{chips(favorites)}</div>
    {!!pages.length&&<><h3>최근 방문</h3><div>{chips(pages)}</div></>}
  </section>
}
export function Frequent({ links }: { links: { href: string; label: string }[] }) {
  const { owner } = useDesk(),
    [items, set] = useState<string[]>([]);
  useEffect(() => {
    try {
      const list = JSON.parse(localStorage.getItem('balta.visits.' + owner) || '[]');
      if (Array.isArray(list)) set(list);
    } catch {}
  }, [owner]);
  const by = new Map(links.map((x) => [x.href, x.label]));
  const count = (s: string) => items.filter((x) => x === s).length;
  const best = [...new Set(items)]
    .filter((x) => by.has(x) && x !== '/' && count(x) > 1)
    .sort((a, b) => count(b) - count(a))
    .slice(0, 3);
  return best.length ? (
    <div className="ds br-best">
      <small>자주 쓰는 메뉴</small>
      <div className="ds-options">
        {best.map((x) => (
          <Link key={x} href={x}>
            {by.get(x)} ↗
          </Link>
        ))}
      </div>
    </div>
  ) : null;
}
export function Folders({
  rows,
  filter,
  onFilter,
}: {
  rows: Stock[];
  filter: string;
  onFilter: (v: string) => void;
}) {
  const { options, update, ready } = useDesk(),
    [open, show] = useState(false),
    [name, edit] = useState(''),
    [codes, choose] = useState<string[]>([]),
    [index, pick] = useState(-1),
    [busy, set] = useState(false),
    [error, fail] = useState('');
  const groups = options.groups;
  function select(i: number) {
    pick(i);
    edit(groups[i]?.name || '');
    choose(groups[i]?.codes.filter((c) => rows.some((x) => x.code === c)) ?? []);
    fail('');
  }
  async function commit(remove = false) {
    const next = groups.slice(),
      key = name.trim();
    if (remove) next.splice(index, 1);
    else next[index < 0 ? next.length : index] = { name: key, codes };
    if (!remove && (!key || next.filter((g) => g.name === key).length > 1)) {
      fail('비어 있거나 중복된 이름입니다.');
      return;
    }
    set(true);
    try {
      await update({ groups: next });
      onFilter(remove ? '' : key);
      show(false);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      set(false);
    }
  }
  return (
    <>
      <div className="ds-options">
        <select aria-label="관심종목 폴더" value={filter} onChange={(e) => onFilter(e.target.value)}>
          <option value="">전체 관심종목</option>
          {groups.map((g) => (
            <option key={g.name}>{g.name}</option>
          ))}
        </select>
        <button
          disabled={!ready}
          onClick={() => {
            select(groups.findIndex((g) => g.name === filter));
            show(true);
          }}
        >
          폴더 관리
        </button>
      </div>
      <Modal open={open} title="관심종목 폴더" onClose={() => show(false)} className="ds-sheet">
        <div className="ds ds-stack">
          <div className="ds-options">
            <button aria-pressed={index < 0} onClick={() => select(-1)}>
              ＋ 새 폴더
            </button>
            {groups.map((g, i) => (
              <button aria-pressed={index === i} key={g.name} onClick={() => select(i)}>
                {g.name}
              </button>
            ))}
          </div>
          <input
            aria-label="폴더 이름"
            maxLength={14}
            placeholder="폴더 이름"
            value={name}
            onChange={(e) => edit(e.target.value)}
          />
          <div className="ds-log">
            {rows.map((x) => (
              <label className="ds-row" key={x.code}>
                {x.name} · {x.code}
                <input
                  type="checkbox"
                  checked={codes.includes(x.code)}
                  onChange={(e) =>
                    choose(e.target.checked ? [...codes, x.code] : codes.filter((c) => c !== x.code))
                  }
                />
              </label>
            ))}
          </div>
          <small>폴더는 최대 16개, 각 100종목까지 저장됩니다. 폴더를 삭제해도 관심종목은 유지됩니다.</small>
          {error && <p role="alert">{error}</p>}
          <div className="ds-line">
            {index >= 0 && (
              <button disabled={busy} onClick={() => commit(true)}>
                폴더 삭제
              </button>
            )}
            <button className="ds-gold" disabled={busy} onClick={() => commit()}>
              폴더 저장
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
