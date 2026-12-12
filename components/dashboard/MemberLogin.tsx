"use client";

import { useState, type FormEvent } from 'react';
import { Icon } from './Icon';
import { useMarketClock,useMotion } from './LiveInterface';
import s from '@/app/login/login.module.css';

const seoulTime = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
});

function MarketClock() {
  const { now } = useMarketClock();
  return <span className={s.clock}><Icon name="clock" size={15}/>서울 <time>{now ? seoulTime.format(now) : '--:--'}</time> KST</span>;
}

export default function MemberLogin({ setup = false }: { setup?: boolean }) {
  const { level }=useMotion();
  const [leaving, setLeaving] = useState(false);
  const [visible, setVisible] = useState(false);
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const creating = register || setup;
  const title = setup ? '관리자 초기 설정' : register ? '회원가입' : '로그인';

  function switchMode() {
    setRegister(!register);
    setVisible(false);
    setError('');
    setMessage('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || leaving) return;
    setError('');
    setMessage('');
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (creating && data.password !== data.confirm) {
      setError('비밀번호 확인이 일치하지 않습니다.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/auth/' + (setup ? 'setup' : register ? 'register' : 'login'), {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || '입력한 정보를 확인해 주세요.');
      if (register) {
        switchMode();
        setMessage('가입했습니다. 아이디와 비밀번호로 로그인하세요.');
      } else if (setup) {
        location.assign('/login');
      } else {
        try { sessionStorage.setItem('balta.login-ready', '1'); } catch {}
        setLeaving(true);
        if (level!=='OFF'&&!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          await new Promise(resolve => setTimeout(resolve, 260));
        }
        location.assign('/');
      }
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof SyntaxError) ? cause.message : '연결을 확인해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  return <main className={s.shell} onPointerMove={e=>{
      if(e.pointerType!=='mouse'||document.documentElement.dataset.motion!=='HIGH')return
      e.currentTarget.style.setProperty('--beam',Math.round(e.clientX/innerWidth*100)+'%')
      e.currentTarget.style.setProperty('--drift',Math.round((e.clientX/innerWidth-.5)*14)+'px')
    }} data-leaving={leaving} data-creating={creating}>
    <header className={s.header}>
      <a href="/" className={s.brand}><img src="/assets/balta-logo-v2.webp" alt="발타툴 홈" width="1000" height="305"/></a>
      <MarketClock/>
    </header>
    <div className={s.stage}>
      <aside className={s.visual} aria-label="발타툴 시장 분석">
        <div className={s.landscape} aria-hidden="true"><i/><b/>
          <svg className={s.stream} viewBox="0 0 1000 130" preserveAspectRatio="none">
            <defs><linearGradient id="gold-tide"><stop stopColor="#b78232" stopOpacity="0"/><stop offset=".45" stopColor="#edb862"/><stop offset=".62" stopColor="#fff1b3"/><stop offset="1" stopColor="#da9d43" stopOpacity="0"/></linearGradient></defs>
            {Array.from({length:17},(_,i)=><path key={i} fill="none" stroke="url(#gold-tide)" opacity={i===8?.94:.35} strokeWidth={i===8?1.6:.65} d={'M0 80 C260 '+(i*6)+' 302 '+(115-i*3)+' 440 '+(66+i*1.8)+' S640 '+(i*7-30)+' 755 '+(48+i*3.4)+' S908 '+(115-i*5)+' 1000 14'}/>)}
          </svg>
        </div>
        <div className={s.signature}>
          <p>시장의 흐름을 한눈에.</p>
          <span>MARKET INTELLIGENCE</span>
        </div>
      </aside>
      <form key={title} className={s.card} data-failed={!!error} onSubmit={submit} aria-busy={busy} aria-labelledby="login-title">
        <h1 id="login-title">{title}</h1>
        <p className={s.description}>{setup ? 'KLTbaltatool 계정의 비밀번호를 설정하세요.' : register ? '대시보드와 게시판에서 사용할 계정을 만드세요.' : '발타툴 계정으로 시장 대시보드를 여세요.'}</p>
        <fieldset className={s.fields} disabled={busy || leaving}>
          {setup ? <label>초기 설정 키
            <span className={s.field}><Icon name="shield"/><input name="token" type="password" required autoComplete="off" placeholder="초기 설정 키를 입력하세요"/></span>
          </label> : <label>아이디
            <span className={s.field}><Icon name="user"/><input name="username" required pattern="[A-Za-z0-9_]{4,24}" minLength={4} maxLength={24} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder={register ? '영문, 숫자, 밑줄 4~24자' : '아이디를 입력하세요'}/></span>
          </label>}
          {register && <label>닉네임
            <span className={s.field}><Icon name="user"/><input name="nickname" required maxLength={24} autoComplete="nickname" placeholder="게시판에서 사용할 이름"/></span>
          </label>}
          <div>
            <label htmlFor="member-password">비밀번호</label>
            <div className={s.field}>
              <Icon name="lock" size={17}/>
              <input id="member-password" name="password" type={visible ? 'text' : 'password'} required minLength={creating ? 12 : 1} maxLength={128} autoComplete={creating ? 'new-password' : 'current-password'} placeholder={creating ? '12자 이상 입력하세요' : '비밀번호를 입력하세요'}/>
              <button className={s.visibility} type="button" aria-label={visible ? '비밀번호 숨기기' : '비밀번호 표시'} aria-pressed={visible} onClick={() => setVisible(v => !v)}><Icon name={visible ? 'eyeOff' : 'eye'}/></button>
            </div>
          </div>
          {creating && <label>비밀번호 확인
            <span className={s.field}><Icon name="lock" size={17}/><input name="confirm" type="password" required minLength={12} maxLength={128} autoComplete="new-password" placeholder="비밀번호를 다시 입력하세요"/></span>
          </label>}
        </fieldset>
        {error && <p className={s.error} role="alert">{error}</p>}
        {message && <p className={s.message} role="status">{message}</p>}
        <button type="submit" className={s.submit} disabled={busy || leaving}>
          {leaving ? '대시보드로 이동 중…' : busy ? '확인 중…' : setup ? '관리자 활성화' : title}
          {leaving?<span aria-hidden="true">✓</span>:<Icon name="arrow" size={20}/>}
        </button>
        <p className={s.note}><Icon name="shield" size={15}/>{setup ? '설정 키는 한 번 사용하면 폐기됩니다.' : register ? '신규 회원은 훈련병으로 시작합니다.' : '이 브라우저에서 24시간 동안 로그인이 유지됩니다.'}</p>
        {!setup && <div className={s.switchMode}>
          {register ? '이미 계정이 있으신가요?' : '발타툴이 처음이신가요?'}
          <button type="button" disabled={busy || leaving} onClick={switchMode}>{register ? '로그인' : '회원가입'}<Icon name="right" size={14}/></button>
        </div>}
      </form>
    </div>
    <footer className={s.footer}>© {new Date().getFullYear()} BALTATOOL</footer>
  </main>;
}
