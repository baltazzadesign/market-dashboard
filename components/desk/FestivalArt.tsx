import styles from './Festival.module.css';
import type { seasonOn } from '@/lib/desk-options';

export type Holiday = Exclude<ReturnType<typeof seasonOn>, '기본'>;
const gold = '#ffda81';
const red = '#ef4546';
const ivory = '#fff9e9';

function Star() {
  return <path fill={gold} d="M0-10 3-3 10-3 4 2 6 9 0 5-6 9-4 2-10-3-3-3Z"/>;
}

function Tree() {
  return <>
    <path fill="#87462d" d="M-5 63H5V82H-5z"/>
    {[2,1,0].map(i => <g key={i} transform={`translate(0 ${i*17}) scale(${1+i*.24})`}>
      <path fill={['#399b74','#217e62','#125d50'][i]} d="M0-2Q-8 14-21 24Q0 31 21 24Q7 12 0-2"/>
      <path fill="#dbf6ff" d="M-21 24Q-10 14 0-2Q2 4 9 11L1 8Q-4 15-10 14Z"/>
      <path fill="none" stroke={gold} strokeWidth="1.4" d="M-13 16Q-2 24 15 17"/>
      <circle cx="-8" cy="20" r="2.6" fill={red}/><circle cx="6" cy="15" r="2.3" fill={ivory}/>
      <circle cx="11" cy="22" r="2.1" fill={gold}/>
    </g>)}
    <g className={styles.glint}><Star/></g>
  </>;
}

function Hat() {
  return <>
    <path d="M-23 0Q-22-18 1-22Q19-26 30-9L19-10 24 2Z" fill="#bf2536"/>
    <path d="M-23 0Q-21-19 7-23L-1-17Q13-17 17 0Z" fill={red}/>
    <rect x="-25" y="-5" width="50" height="12" rx="6" fill={ivory}/>
    <circle cx="29" cy="-7" r="7" fill={ivory}/>
  </>;
}

function Gift({ color }: { color: string }) {
  return <>
    <rect width="24" height="20" rx="2" fill={color}/>
    <path d="M-1 5H25" stroke="#260a2244" strokeWidth="2"/>
    <path d="M12 0V20" stroke={gold} strokeWidth="4"/>
    <path d="M12 1Q-2-1 5-6Q9-8 12 1Q15-9 20-6Q24-1 12 1" fill="none" stroke={gold} strokeWidth="2"/>
  </>;
}

function Christmas({ right }: { right: boolean }) {
  return right ? <>
    <g transform="translate(119 21) scale(.88)"><Tree/></g>
    <g transform="translate(62 48)">
      <path stroke="#a96737" strokeWidth="3" d="M-11 27-37 10M-31 14l-1-10M15 24 36 6m-6 6 1-11"/>
      <ellipse cy="26" rx="25" ry="22" fill="#c3e2f0"/>
      <ellipse cx="-3" cy="23" rx="22" ry="20" fill="#f4fcff"/>
      <circle r="18" fill="#f5fbff"/>
      <path fill="#152437" d="M-22-9v-5h8v-19h27v19h9v5Z"/>
      <path d="M-14-17H13" stroke={red} strokeWidth="6"/>
      <path d="M-17 12Q-3 17 16 10L18 17Q1 23-18 19Z M6 16l10-2 5 21-9 2Z" fill={red}/>
      <path d="M12 28l8-2" stroke={gold} strokeWidth="3"/>
      <g fill="#1a3445"><circle cx="-9" cy="-2" r="2"/><circle cx="3" cy="-2" r="2"/><circle cy="26" r="2.5"/><circle cy="36" r="2.5"/></g>
      <path d="M-5 0-21 5-4 5Z" fill="#ff8629"/><circle cx="10" cy="4" r="3" fill="#f4a7a0"/>
    </g>
    <g transform="translate(96 75)"><Gift color={red}/></g>
  </> : <>
    <g transform="translate(42 14)"><Tree/></g>
    <g transform="translate(98 43)">
      <path fill={red} d="M-31 52Q-37 2 0 10Q34 3 33 52Z"/>
      <path fill="#341e28" d="M-31 37H32V46H-31Z"/>
      <rect x="-6" y="37" width="13" height="10" stroke={gold} strokeWidth="3" fill="none"/>
      <path fill="#d3e7ec" d="M-22-4Q-37 4-23 21Q-21 35 0 39Q19 35 23 22Q36 6 22-4Z"/>
      <ellipse rx="20" ry="17" fill="#ffbf8a"/>
      <path fill={ivory} d="M-25 8Q-19 16-12 13Q0 7 11 13Q18 17 25 8Q26 28 0 36Q-26 28-25 8"/>
      <path d="M-13 7q3-5 6 0M6 7q3-5 6 0" stroke="#49262a" strokeWidth="2.3" fill="none"/>
      <ellipse cy="11" rx="5" ry="4" fill="#f87c59"/><path d="M-5 19Q0 27 5 19" fill="#ac4140"/>
      <g transform="translate(0 -8) rotate(-6)"><Hat/></g>
      <path d="M20 32Q36 32 41 7" stroke={red} strokeWidth="13" fill="none"/>
      <path d="M30 15l16 4" stroke={ivory} strokeWidth="7"/>
      <path d="M36 13Q22 1 35 4Q37-13 46-6Q51 0 44 14Z" fill={red}/>
    </g>
    <g transform="translate(43 73)"><Gift color="#d23638"/></g>
    <g transform="translate(24 80) scale(.8)"><Gift color="#528f97"/></g>
  </>;
}

function Plum() {
  return <>
    {[0,72,144,216,288].map(a=><ellipse key={a} cy="-6" rx="5" ry="6" transform={`rotate(${a})`} fill="currentColor"/>)}
    <circle r="4" fill="#c64452"/><circle r="2.2" fill={gold}/>
  </>;
}

function Lantern() {
  return <>
    <path stroke={gold} strokeWidth="2" d="M0-55V42"/>
    <rect x="-18" y="-19" width="36" height="39" rx="14" fill="#de3e38"/>
    <path fill="#265e90" d="M-18 0H18Q19 20 5 20H-5Q-19 20-18 0"/>
    <ellipse rx="10" ry="20" stroke={gold} fill="none" opacity=".65"/>
    <path d="M-9-20H9M-9 20H9M0 28V40" stroke={gold} strokeWidth="5"/>
  </>;
}

function Lunar({ right }: { right: boolean }) {
  return right ? <>
    <path d="M164 6Q128 22 99 14L65 22M119 17 97 33" fill="none" stroke="#643335" strokeWidth="4"/>
    <g color="#ffaca7" transform="translate(100 16)"><Plum/></g>
    <g color="#fff3d4" transform="translate(124 14) scale(.72)"><Plum/></g>
    <path fill="#458e8e" d="M76 48Q58 72 74 91H133Q146 61 123 46L130 28L115 34L106 26L93 36L73 31Z"/>
    <path fill="#b4213b" d="M44 41 34 15 52 23 63 10 75 22 92 16 81 41Q119 92 74 95H50Q9 90 44 41"/>
    <path fill={red} d="M45 41Q14 88 63 91Q99 88 76 41Z"/>
    <path stroke={gold} strokeWidth="4" fill="none" d="M40 39H84M75 40Q94 40 93 69M93 69v12"/>
    <circle cx="61" cy="66" r="20" fill="#991c32" stroke={gold} strokeWidth="2"/>
    <text x="61" y="75" fill="#ffe5a4" fontSize="25" textAnchor="middle" fontFamily="serif" fontWeight="bold">福</text>
  </> : <>
    <circle cx="57" cy="50" r="37" fill="#ffb25d" opacity=".85"/>
    <path fill="#253844" d="M0 88 26 59 57 75 99 48 146 96H0Z"/>
    <path d="M25 91V65H93V91" fill="#a43b36" stroke="#ffc684" strokeWidth="3"/>
    <path d="M37 90V69H50V90M68 90V69H81V90" fill="#ffe098"/>
    <path d="M59 30Q41 52 9 45Q25 58 59 57Q94 58 110 45Q72 51 59 30Z M59 45Q37 64 4 57Q19 74 59 67Q98 74 114 57Q85 62 59 45Z" fill="#225357" stroke="#ffdf9f" strokeWidth="2"/>
    <g transform="translate(126 40)"><Lantern/></g>
    <g transform="translate(18 23) scale(.64)"><Lantern/></g>
  </>;
}

function Maple() {
  return <path fill="currentColor" d="M0-16 4-5 11-9 9-1 16-2 11 5 13 8 2 7 1 15-1 15-2 7-13 8-11 5-16-2-9-1-11-9-4-5Z"/>;
}

function Rice() {
  return <>
    <path fill="none" stroke={gold} strokeWidth="2" d="M0 0Q-1-57-26-68"/>
    {[0,1,2,3,4].map(i=><g key={i} transform={`translate(${-23+5*i} ${-66+7*i}) rotate(-30)`}>
      <ellipse cx="-4" rx="2.5" ry="6" transform="rotate(-37)" fill="#ed9634"/>
      <ellipse cx="4" rx="2.5" ry="6" transform="rotate(37)" fill={gold}/>
    </g>)}
  </>;
}

function Harvest({ right }: { right: boolean }) {
  return right ? <>
    <g transform="translate(121 94)"><Rice/></g>
    <g transform="translate(136 95) scale(-.77 .8)"><Rice/></g>
    <g transform="translate(81 50)">
      <ellipse cx="7" cy="25" rx="24" ry="21" fill="#ffedc9"/>
      <circle cx="29" cy="33" r="10" fill={ivory}/>
      {[-8,10].map(x=><g key={x} transform={`translate(${x} -15) rotate(${x*1.4})`}>
        <ellipse cy="-10" rx="7" ry="20" fill={ivory}/><ellipse cy="-11" rx="3" ry="14" fill="#ffbb9e"/>
      </g>)}
      <ellipse cy="2" rx="23" ry="19" fill={ivory}/>
      <circle cx="-12" r="2.4" fill="#392939"/><circle cx="5" r="2.4" fill="#392939"/>
      <path d="M-7 4h6l-3 3Z" fill="#994e3b"/><circle cx="12" cy="5" r="4" fill="#ffc7ae"/>
    </g>
    <path fill="#cc8460" d="M11 84H86L76 94H22Z"/>
    {['#9ebc7e','#fff5db','#fea693'].map((c,i)=><path key={c} transform={`translate(${15+i*22} 84)`} fill={c} d="M0 0C-2-17 22-17 23 0Q13 4 0 0"/>)}
  </> : <>
    <circle cx="85" cy="50" r="49" fill="#ffc460" opacity=".16"/>
    <circle cx="85" cy="50" r="39" fill="#ffdb80"/>
    <path d="M38 44H78Q90 44 90 39T81 34H66M100 63H139Q151 63 151 58T142 53H125" stroke={ivory} strokeWidth="3" fill="none" strokeLinecap="round"/>
    <path d="M0 86 44 59 84 78 107 66 160 100H0" fill="#9e5036"/>
    <path d="M0 96Q49 71 75 85Q96 77 160 96V100H0" fill="#5f3441"/>
    <g transform="translate(39 95)"><Rice/></g>
    <g transform="translate(49 95) scale(.72)"><Rice/></g>
    <g transform="translate(132 26) rotate(25)" color="#f77337"><Maple/></g>
  </>;
}

function Burst() {
  return <g className={styles.burst}>
    {Array.from({length:24},(_,i)=><path key={i} stroke={i%3 ? 'currentColor' : ivory}
      strokeLinecap="round" strokeWidth={i%2 ? 2 : 2.7}
      d={i%2 ? 'M0-7V-22M0-28v-1' : 'M0-14V-33M0-39v-2'} transform={`rotate(${i*15})`}/>)}
  </g>;
}

function NewYear({ right }: { right: boolean }) {
  return <>
    <g transform={right ? 'translate(79 46)' : 'translate(51 44)'} color={gold}><Burst/></g>
    <g transform={right ? 'translate(133 30) scale(.58)' : 'translate(120 30) scale(.65)'} color={right ? '#ff9ab2' : '#87dafa'}><Burst/></g>
    {right ? <g transform="translate(64 57)">
      <circle r="38" fill="#172034" stroke="#d59047" strokeWidth="4"/>
      <circle r="34" fill="none" stroke={gold}/>
      {Array.from({length:12},(_,i)=><path key={i} d="M0-30v5" transform={`rotate(${i*30})`} stroke={gold} strokeWidth="3"/>)}
      <path d="M-7-18 0 0V-27" fill="none" stroke={ivory} strokeWidth="3" strokeLinecap="round"/>
      <circle r="4" fill={gold}/>
    </g> : <g fill="#10172a" stroke="#cf994f" strokeWidth="1">
      {[28,19,37,24,17,32,48,27,21,13].map((h,i)=><g key={i} transform={`translate(${i*16} ${100-h})`}>
        <rect width="16" height={h}/><path stroke={gold} strokeWidth="3" strokeDasharray="2 4" d={`M5 6v${h-8}M11 6v${h-10}`}/>
      </g>)}
      <path d="M96 52 104 39 112 52M104 39V25"/>
    </g>}
  </>;
}

export const illustrations = { 크리스마스: Christmas, 설날: Lunar, 추석: Harvest, 새해: NewYear };

export function Pin({ festival }: { festival: Holiday }) {
  switch(festival) {
    case '크리스마스': return <g transform="translate(28 39) rotate(-18)"><Hat/></g>;
    case '설날': return <g color="#ff9999" transform="translate(32 32) scale(2.4)"><Plum/></g>;
    case '추석': return <g color="#ff9142" transform="translate(32 32) rotate(22) scale(1.9)"><Maple/></g>;
    case '새해': return <g color={gold} transform="translate(32 32) scale(.75)"><Burst/></g>;
  }
}
