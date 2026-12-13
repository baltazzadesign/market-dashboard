'use client';
import { useEffect, useState } from 'react';
import {MoneyAlerts} from '@/components/desk/MoneyDetail';
import Link from 'next/link';
import { defaultRules, type Rules, type Notice, type SignalRule } from '@/lib/desk';
import { useWatch, store, request } from '@/components/desk/Personal';
function Device() {
  const [busy, set] = useState(false),
    [message, tell] = useState(''),
    [active, show] = useState(false);
  const supported = () =>
    'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window;
  useEffect(() => {
    if (!supported()) {
      tell('푸시 미지원 환경입니다. 아이폰에서는 Safari 공유 → 홈 화면에 추가 후 앱을 열어주세요.');
      return;
    }
    navigator.serviceWorker.ready
      .then((s) => s.pushManager.getSubscription())
      .then(async (device) => {
        if (device)
          show((await request<{ active: boolean }>('/api/desk/push', { device, action: 'status' })).active);
      })
      .catch(() => tell('기기 설정을 확인해 주세요.'));
  }, []);
  useEffect(()=>{
    if(!supported())return
    function receipt(e:MessageEvent){if(e.data?.type==='balta:test-received')tell('✓ 이 기기에서 테스트 푸시 수신을 확인했어요.')}
    navigator.serviceWorker.addEventListener('message',receipt)
    return ()=>navigator.serviceWorker.removeEventListener('message',receipt)
  },[])
  async function test(){
    set(true);tell('발송 요청 중…')
    try{
      const device=await (await navigator.serviceWorker.ready).pushManager.getSubscription()
      if(!device)throw Error('기기 연결 상태를 확인하세요.')
      await request('/api/desk/push',{device,action:'test'})
      tell(old=>old.startsWith('✓')?old:'발송 요청이 접수됐어요. 기기 수신 확인을 기다립니다.')
    }catch(e){tell((e as Error).message)}finally{set(false)}
  }
  async function change() {
    if (!supported()) {
      tell('푸시 미지원 환경입니다. 홈 화면에 추가 후 다시 시도하세요.');
      return;
    }
    set(true);
    tell('');
    try {
      if (!active && (await Notification.requestPermission()) !== 'granted')
        throw Error('기기 알림 권한이 필요합니다.');
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg || !reg.active) throw Error('홈 화면 앱을 다시 열어주세요.');
      let device = await reg.pushManager.getSubscription();
      if (!active) {
        const { key } = await request<{ key: string }>('/api/desk/push');
        const bytes = Uint8Array.from(
          atob(
            key
              .replace(/-/g, '+')
              .replace(/_/g, '/')
              .padEnd(Math.ceil(key.length / 4) * 4, '='),
          ),
          (c) => c.charCodeAt(0),
        );
        if (!device)
          device = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
      }
      if (device) await request('/api/desk/push', { device, action: active ? 'disable' : 'enable' });
      if (active && device) await device.unsubscribe();
      show(!active);
      tell(
        active ? '이 기기의 푸시를 해제했습니다.' : '기기 등록 완료 · 아래 장중 알림을 켜고 저장하세요.',
      );
    } catch (e) {
      tell((e as Error).message);
    } finally {
      set(false);
    }
  }
  return (
    <div className="ds-stack">
      <div className="ds-line">
        <h2>이 기기의 웹 푸시</h2>
            {active&&<button disabled={busy} onClick={test}>테스트 발송</button>}
        <button disabled={busy || message.startsWith('푸시 미지원')} onClick={change}>
          {active ? '기기 연결 해제' : '푸시 받기'}
        </button>
      </div>
      <small>
        {active?'기기 연결됨 · ':''}잠금 화면에는 건수만 표시합니다. 로그아웃 후에도 알림이 도착하므로 공용 기기에서는 연결을
        해제하세요.
      </small>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
export default function Alerts() {
  const { rows } = useWatch(),
    [r, set] = useState<Rules>(defaultRules),
    [list, show] = useState<Notice[]>([]),
    [message, tell] = useState(''),
    [busy, lock] = useState(false),
    [ready, load] = useState(false);
  useEffect(() => {
    let dead = false,
      loaded = false;
    async function update() {
      if (document.hidden) return;
      try {
        const j = await request<{ rules: Rules; items: Notice[] }>('/api/desk?view=alerts');
        if (dead) return;
        if (!loaded) {
          set(j.rules);
          load(true);
          loaded = true;
        }
        show(j.items);
      } catch {
        if (!dead) tell('알림을 불러오지 못했습니다. 새로고침해 주세요.');
      }
    }
    void update();
    const timer = setInterval(update, 60000);
    document.addEventListener('visibilitychange', update);
    return () => {
      dead = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  function edit(i: number, p: Partial<SignalRule>) {
    set({ ...r, stocks: r.stocks.map((t, k) => (k === i ? { ...t, ...p } : t)) });
  }
  return (
    <main className="ds ds-page">
      <div className="ds-line">
        <h1>알림센터</h1>
        <Link href="/mypage#watchlist">관심 종목 관리 ↗</Link>
      </div>
      <MoneyAlerts/>
      <div className="ds-columns">
        <div className="ds-stack">
          <form
            className="ds-card ds-stack"
            onChange={() => tell('')}
            onSubmit={async (e) => {
              e.preventDefault();
              if (new Set(r.stocks.map((t) => t.code)).size !== r.stocks.length) {
                tell('같은 종목은 한 줄에 설정하세요.');
                return;
              }
              lock(true);
              try {
                await store('alerts', r);
                tell(r.enabled ? '✓ 장중 알림 설정을 저장했습니다.' : '✓ 장중 알림을 껐습니다.');
              } catch (e) {
                tell((e as Error).message);
              } finally {
                lock(false);
              }
            }}
          >
            <fieldset disabled={!ready || busy} className="ds-stack">
              <div className="ds-line">
                <h2>장중 알림</h2>
                <label className="ds-check">
                  <input
                    type="checkbox"
                    checked={r.enabled}
                    onChange={(e) => set({ ...r, enabled: e.target.checked })}
                  />
                  사용
                </label>
              </div>
              <small>
                정규장 중 1분 단위로 확인하고, 같은 조건이 유지될 때는 반복하지 않습니다. 종목이 많으면 순차
                조회하며 0은 해당 조건을 끕니다.
              </small>
              <label>푸시 중요도
                <select value={r.priority??'all'} onChange={e=>set({...r,priority:e.target.value as Rules['priority']})}>
                 <option value="all">전체 알림</option><option value="stock">종목 조건만</option><option value="price">목표가 도달만</option>
                </select>
              </label>
              <label className="ds-check"><input type="checkbox" checked={!!r.quiet} onChange={e=>set({...r,quiet:e.target.checked?{start:'12:00',end:'13:00'}:undefined})}/>방해금지 시간 · 한국 시간</label>
              {r.quiet&&<div className="ds-grid">{(['start','end'] as const).map(k=><label key={k}>{k==='start'?'시작':'종료'}<input type="time" required value={r.quiet![k]} onChange={e=>set({...r,quiet:{...r.quiet!,[k]:e.target.value}})}/></label>)}</div>}
              <small>푸시를 제한해도 알림센터에는 기록됩니다. 시작과 종료가 같으면 하루 종일 푸시가 꺼집니다.</small>
              <label>
                Market Pulse 이상
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={r.pulse || ''}
                  placeholder="0"
                  onChange={(e) => set({ ...r, pulse: +e.target.value })}
                />
              </label>
              {(
                [
                  ['flow', '외국인·기관 동반 순매수 전환'],
                  ['delay', '시장 기록 5분 이상 지연'],
                ] as const
              ).map(([k, label]) => (
                <label className="ds-check" key={k}>
                  <input
                    type="checkbox"
                    checked={r[k]}
                    onChange={(e) => set({ ...r, [k]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
              <div className="ds-line">
                <h3>종목별 조건 · {r.stocks.length}/5</h3>
                <button
                  type="button"
                  disabled={r.stocks.length >= 5}
                  onClick={() =>
                    set({
                      ...r,
                      stocks: [
                        ...r.stocks,
                        {
                          code: rows.find((x) => !r.stocks.some((t) => t.code === x.code))?.code || '',
                          side: 'above',
                          target: 0,
                          volume: 0,
                          ai: false,
                        },
                      ],
                    })
                  }
                >
                  ＋ 종목
                </button>
              </div>
              <datalist id="favorites">
                {rows.map((x) => (
                  <option key={x.code} value={x.code}>
                    {x.name}
                  </option>
                ))}
              </datalist>
              {r.stocks.map((t, i) => (
                <div key={i} className="ds-rule ds-stack">
                  <div className="ds-grid">
                    <label>
                      종목코드 {rows.find((x) => x.code === t.code)?.name}
                      <input
                        list="favorites"
                        required
                        pattern="[0-9]{6}"
                        maxLength={6}
                        placeholder="005930"
                        value={t.code}
                        onChange={(e) => edit(i, { code: e.target.value })}
                      />
                    </label>
                    <label>
                      목표가 (원)
                      <input
                        type="number"
                        min="0"
                        value={t.target || ''}
                        placeholder="0"
                        onChange={(e) => edit(i, { target: +e.target.value })}
                      />
                    </label>
                    <label>
                      목표가 조건
                      <select
                        value={t.side}
                        onChange={(e) => edit(i, { side: e.target.value as SignalRule['side'] })}
                      >
                        <option value="above">이상</option>
                        <option value="below">이하</option>
                      </select>
                    </label>
                    <label>
                      거래량 배수
                      <input
                        type="number"
                        min="0"
                        max="1000"
                        step="0.1"
                        placeholder="0"
                        value={t.volume || ''}
                        onChange={(e) => edit(i, { volume: +e.target.value })}
                      />
                    </label>
                  </div>
                  <div className="ds-line">
                    <label className="ds-check">
                      <input
                        type="checkbox"
                        checked={t.ai}
                        onChange={(e) => edit(i, { ai: e.target.checked })}
                      />
                      AI 진입 후보
                    </label>
                    <button
                      type="button"
                      onClick={() => set({ ...r, stocks: r.stocks.filter((_, k) => k !== i) })}
                    >
                      제거
                    </button>
                  </div>
                </div>
              ))}
              <small>
                최근 확정 분봉의 종가와 직전 15분 평균 대비 거래량을 사용합니다. 자동 주문은 실행되지
                않습니다.
              </small>
              <button className="ds-gold" type="submit" style={{ marginBottom: 6 }}>
                {busy ? '저장 중…' : '알림 설정 저장'}
              </button>
            </fieldset>
            <p role="status">{message}</p>
          </form>
        </div>
        <div className="ds-stack">
          <section className="ds-card">
            <Device />
          </section>
          <section className="ds-card ds-stack">
            <h2>최근 알림</h2>
            {!list.length && <p>설정한 조건을 충족하면 이곳에 기록됩니다.</p>}
            {list.map((t) => (
              <Link key={t.id} href={t.href} className="ds-row">
                <small>{t.stamp}</small>
                <b>{t.title} ↗</b>
              </Link>
            ))}
          </section>
        </div>
      </div>
    </main>
  );
}
