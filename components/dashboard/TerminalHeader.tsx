"use client";
import { FestivalScene, FestivalPin } from '../desk/Festival';
import {WorkTools,ToolSettings} from '../desk/WorkTools'
import {Studio,DisplayTools} from '../desk/Studio'
import {StockDrawer} from '../desk/Detail'
import {RecentPages,DisplaySettings,Frequent,Visit} from '../desk/Settings'
import { Command,useMobileNav } from '../desk/Command';
import PredictionNotifications from './PredictionNotifications';
import WeatherWidget from './WeatherWidget';
import { MotionSettings } from './LiveInterface';
import { MarketSessionStrip, MemberCelebration } from './LiveEffects';
import Link from './MotionLink';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Brand, Icon, type IconName } from './Icon';
import { Modal } from './Modal';
import OnlinePresence from './OnlinePresence';
import MemberHeaderStatus from './MemberHeaderStatus';
import type {Member} from '@/lib/member-ranks';
import styles from './TerminalHeader.module.css';

type NavigationLink = { href: string; label: string; icon?: IconName };
type NavigationGroup = {
  id: string;
  label: string;
  sections: { title?: string; links: NavigationLink[] }[];
};

const groups: NavigationGroup[] = [
  { id: 'market', label: '시장 분석', sections: [
    {title:'시장 흐름',links:[
      {href:'/glance',label:'한눈에 보기',icon:'grid'},
      {href:'/command',label:'시장 위험도 · 동기화 차트',icon:'activity'},
      {href:'/monitor',label:'실시간 시장 이벤트',icon:'radar'},
      {href:'/dna',label:'시장 DNA',icon:'activity'},
      {href:'/atlas',label:'시장 지도 · 업종 순환',icon:'layers'},
      {href:'/breadth',label:'시장폭',icon:'chart'},
      {href:'/pulse',label:'Market Pulse',icon:'activity'},
    ]},
    {title:'장전부터 복기까지',links:[
      {href:'/events',label:'경제 이벤트',icon:'calendar'},
      {href:'/premarket',label:'장전 체크',icon:'check'},
      {href:'/briefing',label:'시장 브리핑',icon:'book'},
      {href:'/close',label:'BALTA DAILY',icon:'book'},
      {href:'/daily',label:'일별 분석',icon:'calendar'},
      {href:'/replay',label:'타임머신 · 시장 복기',icon:'clock'},
      {href:'/predictions',label:'오늘의 지수 맞히기',icon:'balance'},
    ]},
  ]},
  {id:'flow',label:'수급 분석',sections:[{links:[
    {href:'/flow',label:'시장 수급',icon:'activity'},
    {href:'/stock-flow',label:'종목 수급 분석',icon:'chart'},
    {href:'/smart-money',label:'스마트머니 · 조건검색',icon:'search'},
    {href:'/investor-ranking',label:'투자자 매매 순위',icon:'table'},
  ]}]},
  {id:'stock',label:'종목 분석',sections:[
    {title:'차트 · 기업',links:[
      {href:'/equity',label:'종목 종합 분석',icon:'search'},
      {href:'/charts',label:'멀티차트',icon:'chart'},
      {href:'/compare',label:'종목 비교',icon:'compare'},
      {href:'/cash-flow',label:'기업 현금흐름',icon:'chart'},
    ]},
    {title:'AI · 매매 검증',links:[
      {href:'/ai-trading',label:'AI 매매',icon:'activity'},
      {href:'/ai-research',label:'AI 종목 연구소',icon:'layers'},
      {href:'/lab',label:'AI 성적표 · 전략 실험실',icon:'lab'},
      {href:'/practice',label:'모의매매',icon:'chart'},
      {href:'/journal',label:'매매일지',icon:'book'},
    ]},
  ]},
  { id: 'research', label: '리서치', sections: [{ links: [
    { href: '/research', label: '시장리서치', icon: 'grid' },
    { href: '/balta-research', label: '발타리서치', icon: 'book' },
  ] }] },
];
const quickLinks: NavigationLink[] = [
  { href: '/', label: '대시보드' },
  { href: '/history', label: '캘린더' },
  { href: '/board', label: '게시판' },
];
const utilityLinks: NavigationLink[] = [
  {href:'/updates',label:'업데이트 내역'}, {href:'/journal',label:'매매일지'}, {href:'/alerts',label:'알림센터'},
  {href:'/mypage',label:'마이페이지'}, {href:'/mypage#watchlist',label:'관심 종목'},
  { href: '/glance', label: '한눈에 보기' },
  { href: '/baltagyeong.html', label: '발타경' }, { href: '/balta-jungyong', label: '발타 중용' },
  { href: '/disclaimer', label: '책임면책 고지' },
];
function isCurrent(path: string, href: string) {
  return path === href || (href !== '/' && path.startsWith(href + '/'));
}

export default function TerminalHeader() {
  const path = usePathname();
  const [slim,shrink]=useState(false),[dockHidden,hideDock]=useState(false);
  useEffect(()=>{
    let last=scrollY;
    hideDock(false);
    const sync=()=>{
      const y=Math.max(0,scrollY);
      if(y>100)shrink(true);else if(y<38)shrink(false);
      if(y<90||y+innerHeight>=document.documentElement.scrollHeight-20)hideDock(false);
      else if(Math.abs(y-last)>14)hideDock(y>last);
      if(Math.abs(y-last)>14)last=y;
    };
    sync();window.addEventListener('scroll',sync,{passive:true});
    return ()=>window.removeEventListener('scroll',sync)
  },[path]);
  const [quick,showQuick]=useState(false);
  useEffect(()=>showQuick(false),[path]);
  const [command,openCommand]=useState(false)
 const mobile=useMobileNav(['/login','/setup'].includes(path))
 function launch(){setMenu(null);setExpanded(null);openCommand(true)}
  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (['/login','/setup'].includes(path)|| event.defaultPrevented || !(event.key==='/'||(event.key.toLowerCase()==='k'&&(event.metaKey||event.ctrlKey))))return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select, dialog'))) return;
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      launch();
    }
    document.addEventListener('keydown', focusSearch);
    return () => document.removeEventListener('keydown', focusSearch);
  }, [path]);
  const navRef=useRef<HTMLElement>(null)
  useEffect(()=>{
    const nav=navRef.current;if(!nav)return
    function position(){
     if(!nav)return
     const item=nav.querySelector<HTMLElement>('[aria-current]')
     const box=nav.getBoundingClientRect()
     const rect=item?.getBoundingClientRect()
     if(!rect||!box.width){nav.style.setProperty('--line-width','0px');return}
     nav.style.setProperty('--line-left',rect.left-box.left+7+'px')
     nav.style.setProperty('--line-width',Math.max(0,rect.width-14)+'px')
    }
    const obs=new ResizeObserver(position);obs.observe(nav);position()
    return ()=>obs.disconnect()
  },[path])
  const triggers = useRef<Record<string, HTMLButtonElement | null>>({});
  const [menu, setMenu] = useState<'account' | 'all' | null>(null), [expanded, setExpanded] = useState<string | null>(null);
  const [soft, setSoft] = useState(false), [message, setMessage] = useState('');
  const [weatherSettingsOpen, setWeatherSettingsOpen] = useState(false);
  const activeGroup = groups.find(group => group.sections.some(section => section.links.some(link => isCurrent(path, link.href))));

  useEffect(() => { try { const value = localStorage.getItem('balta.soft-dark') === '1'; setSoft(value); document.documentElement.dataset.terminalContrast = value ? 'soft' : 'black'; } catch {} }, []);
  useEffect(() => {
    setMenu(null); setExpanded(null);
  }, [path]);
  useEffect(() => {
    if (!expanded) return;
    function dismissOutside(event: Event) {
      if (event.target instanceof Node && !triggers.current[expanded!]?.parentElement?.contains(event.target)) setExpanded(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') { setExpanded(null); triggers.current[expanded!]?.focus(); }
    }
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('focusin', dismissOutside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('focusin', dismissOutside);
      document.removeEventListener('keydown', escape);
    };
  }, [expanded]);

  const [member,setMember]=useState<Member|null>(null);
  const memberRole=member?.role??'';
  useEffect(()=>{if(path==='/login'||path==='/setup'){setMember(null);return;}const controller=new AbortController();const refresh=()=>{fetch('/api/auth/me',{cache:'no-store',signal:controller.signal}).then(r=>r.ok?r.json():null).then(j=>{if(!controller.signal.aborted)setMember(j?.member??null);}).catch(()=>{if(!controller.signal.aborted)setMember(null);});};refresh();window.addEventListener('focus',refresh);window.addEventListener('balta:member-updated',refresh);return()=>{controller.abort();window.removeEventListener('focus',refresh);window.removeEventListener('balta:member-updated',refresh);};},[path]);
  const accountLinks = memberRole==='owner'||memberRole==='admin'?[...utilityLinks,{href:'/admin',label:'회원 관리'},{href:'/admin/system',label:'시스템 상태'}]:utilityLinks;
  if (path === '/setup' || path === '/login' || path.startsWith('/balta-jungyong')) return null;
  function closeNavigation() { setMenu(null); setExpanded(null); }
  function theme() { const next = !soft; setSoft(next); document.documentElement.dataset.terminalContrast = next ? 'soft' : 'black'; try { localStorage.setItem('balta.soft-dark', next ? '1' : '0'); } catch {} }
  async function logout() { try { const response = await fetch('/api/auth/logout', { method: 'POST' }); if (!response.ok) throw new Error(); window.location.assign('/login'); } catch { setMessage('로그아웃하지 못했습니다. 다시 시도해 주세요.'); } }
  function pageLink(link: NavigationLink) {
    const current = isCurrent(path, link.href);
    return <Link prefetch={false} key={link.href} href={link.href} aria-current={current ? 'page' : undefined} onClick={closeNavigation}>
      {link.icon && <Icon name={link.icon} size={17}/>} {link.label}
    </Link>;
  }

  function sections(group: NavigationGroup) {
    return group.sections.map((section, index) => <div key={section.title ?? index} className={styles.section}>
      {section.title && <h3>{section.title}</h3>}
      {section.links.map(pageLink)}
    </div>);
  }

  function openMenu(mode: 'account' | 'all') {
    setExpanded(null);
    setMenu(mode);
  }

  function accountTools() {
    return <div className={styles.accountTools}>
      {member && <MemberHeaderStatus member={member}/>}
      <Frequent links={[...quickLinks,...accountLinks,...groups.flatMap(g=>g.sections.flatMap(s=>s.links))]}/>
      <nav aria-label="개인 도구 및 더보기" className={styles.accountLinks}>
        {accountLinks.map(link => link.href.endsWith('.html') ? <a key={link.href} href={link.href}>{link.label}</a> : pageLink(link))}
      </nav>
      <div className={styles.settings}>
        <ToolSettings/><MotionSettings/><DisplaySettings/><DisplayTools close={()=>setMenu(null)}/>
        <details className="ds"><summary>홈 화면에 앱 추가</summary><p>아이폰은 Safari의 공유 메뉴에서 ‘홈 화면에 추가’를 선택하세요. 안드로이드는 Chrome 메뉴에서 앱 설치 또는 홈 화면에 추가를 누르세요.</p><p>앱에서도 로그인과 네트워크 연결이 필요합니다.</p></details>
        <button type="button" aria-pressed={soft} onClick={theme}><Icon name="settings"/>부드러운 다크 모드</button>
        <button type="button" onClick={()=>{setMenu(null);setWeatherSettingsOpen(true);}}><Icon name="settings"/>날씨 설정</button>
        <button type="button" onClick={logout}><Icon name="logout"/>로그아웃</button>
      </div>
      {message && <p role="alert">{message}</p>}
    </div>;
  }

  return <>
    <Visit/><StockDrawer/><Studio/><WorkTools/>
    <header data-slim={slim} className={'terminal-header ' + styles.header}>
      <div className={'terminal-header-inner ' + styles.frame}>
        <Link href="/" className="terminal-brand-link" aria-label="발타툴 대시보드" onClick={closeNavigation}><Brand /><FestivalPin /></Link>
        <nav ref={navRef} className={styles.navigation} aria-label="주요 메뉴">
          {pageLink(quickLinks[0])}
          {groups.map(group => <div key={group.id} className={styles.group}>
            <button ref={node => { triggers.current[group.id] = node; }} type="button"
              aria-expanded={expanded === group.id} aria-controls={'nav-panel-' + group.id}
              aria-current={activeGroup?.id === group.id ? 'true' : undefined}
              onClick={() => setExpanded(current => current === group.id ? null : group.id)}>
              <span className="bt-nav-icon"><Icon name={group.id==='market'?'activity':group.id==='flow'?'compare':group.id==='stock'?'radar':'lab'} size={15}/></span>{group.label}<span className={styles.chevron} aria-hidden="true"/>
            </button>
            <div id={'nav-panel-' + group.id} className={styles.dropdown} hidden={expanded !== group.id}>
              {sections(group)}
            </div>
          </div>)}
          {quickLinks.slice(1).map(pageLink)}
        </nav>
        <button className="terminal-search ds-trigger" aria-label="통합 검색" aria-keyshortcuts="/ Meta+k Control+k" onClick={launch}><Icon name="search" size={16}/>종목 · 메뉴 검색<kbd>Ctrl K</kbd></button>
        <div className="terminal-header-actions">
          <OnlinePresence/><Link href="/alerts" aria-label="알림센터" className="terminal-icon-button ds-bell" onClick={closeNavigation}><Icon name="bell" size={20}/></Link>
          <button className="terminal-icon-button terminal-mobile-search" aria-label="통합 검색" onClick={launch}><Icon name="search"/></button>
          <button className={'terminal-icon-button ' + styles.profileButton} onClick={() => openMenu('account')} aria-label="프로필 및 설정" aria-haspopup="dialog" aria-expanded={menu === 'account'}>
            <Icon name="user" size={20}/>
          </button>
          <button className={'terminal-icon-button ' + styles.mobileButton} onClick={() => openMenu('all')} aria-label="전체 메뉴 및 계정" aria-haspopup="dialog" aria-expanded={menu === 'all'}>
            <Icon name="menu" size={20}/>
          </button>
        </div>
      </div>
    </header>
    {!menu && <nav className={styles.dock} data-away={dockHidden} onFocus={()=>hideDock(false)} aria-label="모바일 바로가기">
      {mobile.map(([href,label,icon])=>
        <Link key={href} href={href} aria-current={path===href?'page':undefined}><Icon name={icon} size={18}/>{label}</Link>)}
      <button type="button" className="bt-quick" aria-haspopup="dialog" onClick={()=>showQuick(true)}><Icon name="grid" size={18}/>빠른 메뉴</button>
    </nav>}
    <Modal open={quick} onClose={()=>showQuick(false)} title="빠른 메뉴" className="ds-sheet bt-quick-sheet">
      <div className="bt-actions">
      <button onClick={()=>{showQuick(false);launch()}}>통합 검색</button>
      <button onClick={()=>{showQuick(false);openMenu('all')}}>전체 메뉴</button>
      {mobile.map(([href,label])=><Link key={href} href={href} onClick={()=>showQuick(false)}>{label}</Link>)}
      <button className="bt-tape-toggle" onClick={()=>{showQuick(false);window.dispatchEvent(new Event('bt-tape'))}}>시장 소식 열기·닫기</button>
      {!mobile.some(([url])=>url==='/history')&&<Link href="/history" onClick={()=>showQuick(false)}>캘린더 열기</Link>}
      <button onClick={()=>{showQuick(false);openMenu('account')}}>화면 설정</button>
      {path==='/'?<button onClick={()=>{showQuick(false);window.dispatchEvent(new Event('bt-edit-board'))}}>하단 메뉴 · 카드 편집</button>:<Link href="/?editDock=1">하단 메뉴 · 카드 편집</Link>}
      </div>
    </Modal>
    <Command open={command} close={()=>openCommand(false)} settings={()=>openMenu('account')} all={[...quickLinks,...accountLinks,...groups.flatMap(g=>g.sections.flatMap(s=>s.links))]}/>
    <div className={styles.conditions+' ax-conditions'}>
      <MarketSessionStrip/>
      <WeatherWidget settingsOpen={weatherSettingsOpen} onOpenSettings={()=>{setExpanded(null);setWeatherSettingsOpen(true);}} onCloseSettings={()=>setWeatherSettingsOpen(false)}/>
    </div>
    <FestivalScene />
    <Modal open={menu !== null} onClose={() => setMenu(null)} title={menu === 'all' ? '전체 메뉴' : '프로필 및 설정'} className={styles.menuDialog+' ds-sheet'}>
      <div className={styles.menuContent}>
        {menu === 'all' && <>
          <button className="terminal-search" aria-label="메뉴와 종목 통합 검색" onClick={launch}><Icon name="search"/> 종목 · 메뉴 · 날짜 검색</button>
          <nav aria-label="전체 메뉴">
            <div className={styles.quickLinks+' bt-shortcuts'}>{[...quickLinks.filter(q=>!mobile.some(([href])=>href===q.href)),...utilityLinks.filter(x=>(x.href==='/updates'||x.href==='/alerts')&&!mobile.some(([href])=>href===x.href))].map(pageLink)}</div>
            {groups.map(group => <details key={group.id} className={styles.accordion} open={activeGroup?.id === group.id}>
              <summary><Icon name={group.id==='market'?'activity':group.id==='flow'?'compare':group.id==='stock'?'radar':'lab'} size={16}/>{group.label}<span className={styles.chevron} aria-hidden="true"/></summary>
              <div>{sections(group)}</div>
            </details>)}
          </nav>
          <RecentPages favorites={mobile.map(([href,label])=>({href,label}))} links={[...quickLinks,...utilityLinks,...accountLinks,...groups.flatMap(g=>g.sections.flatMap(s=>s.links))]} close={closeNavigation}/>
        </>}
        {menu === 'all' ? <details className={styles.accordion}>
          <summary>내 정보 · 더보기<span className={styles.chevron} aria-hidden="true"/></summary>
          {accountTools()}
        </details> : accountTools()}
      </div>
    </Modal>
    {member && <><PredictionNotifications key={member.id}/><MemberCelebration member={member}/></>}
  </>;
}
