'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { MotionSettings, useMotion } from './LiveInterface';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { isWeatherFresh, precipitationLabels, WEATHER_REFRESH_MS, WEATHER_RETRY_MS, WEATHER_REGIONS, weatherParticleCount, type WeatherObservation, type WeatherPayload } from '@/lib/weather-model';
import styles from './WeatherWidget.module.css';

const STORAGE_KEY = 'balta.weather.v1';
type Preferences = {enabled:boolean; region:string};
const defaults: Preferences = {enabled:true,region:'auto'};
type Props = {settingsOpen:boolean;onOpenSettings:()=>void;onCloseSettings:()=>void};
const subscribeHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;
function readPreferences(): Preferences {
  try {
    const saved=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');
    if(saved&&typeof saved.enabled==='boolean'&&(saved.region==='auto'||WEATHER_REGIONS.some(r=>r.id===saved.region)))return {enabled:saved.enabled,region:saved.region};
  } catch {}
  return defaults;
}
function subscribeMotion(callback:()=>void) {const media=window.matchMedia('(prefers-reduced-motion: reduce)');media.addEventListener('change',callback);return ()=>media.removeEventListener('change',callback);}
const motionSnapshot=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
type Particle = {x:number;y:number;speed:number;size:number;phase:number;rain:boolean};

function glassDroplet() {
  const sprite = document.createElement('canvas');
  sprite.width = 32; sprite.height = 48;
  const ctx = sprite.getContext('2d');
  if (!ctx) return sprite;
  const glass = ctx.createLinearGradient(5,5,25,43);
  glass.addColorStop(0,'rgba(225,237,235,.51)');
  glass.addColorStop(.23,'rgba(196,219,227,.09)');
  glass.addColorStop(.65,'rgba(5,12,17,.21)');
  glass.addColorStop(1,'rgba(220,231,224,.49)');
  ctx.beginPath(); ctx.moveTo(17,3);
  ctx.bezierCurveTo(14,17,5,25,5,33);
  ctx.bezierCurveTo(5,47,27,47,27,32);
  ctx.bezierCurveTo(27,23,20,13,17,3);
  ctx.fillStyle = glass; ctx.fill();
  ctx.strokeStyle = 'rgba(207,219,218,.34)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(11,30,1.5,4,.32,0,Math.PI*2);
  ctx.fillStyle = 'rgba(244,245,228,.66)'; ctx.fill();
  return sprite;
}

function WeatherCanvas({observation,low}:{observation:WeatherObservation;low:boolean}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current, context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0, height = 0, particles: Particle[] = [], frame = 0, previous = 0, printing = false;
    const glass = observation.precipitation === 'rain' || observation.precipitation === 'sleet' ? glassDroplet() : null;
    let droplets: Particle[] = [];
    const clear = () => context.clearRect(0,0,width,height);
    const stop = () => {cancelAnimationFrame(frame);frame=0;previous=0;clear();canvas.dataset.running='false';};
    const allowed = () => !document.hidden && document.documentElement.dataset.economy!=='true' && !motion.matches && !printing && isWeatherFresh(observation);
    const draw = (time: number) => {
      if (!allowed()) {stop();return;}
      frame=requestAnimationFrame(draw);
      if (previous && time-previous < 1000/30) return;
      const dt=previous?Math.min((time-previous)/1000,0.08):1/30;previous=time;
      clear();
      if (glass) for (const drop of droplets) {
        const slip = Math.max(0, Math.sin(time/2300 + drop.phase));
        drop.y += drop.speed * slip ** 5 * dt;
        if (drop.y > height + 24) { drop.y = -24; drop.x = Math.random()*width; }
        context.drawImage(glass,drop.x,drop.y,drop.size,drop.size*1.5);
      }
      for(const p of particles) {
        p.y += p.speed*dt;p.x += (p.rain?12:Math.sin(time/1400+p.phase)*9)*dt;
        if(p.y>height+15){p.y=-15;p.x=Math.random()*width;}
        if(p.x>width+5)p.x=-5;if(p.x < -5)p.x=width+5;
        context.beginPath();
        if(p.rain){context.strokeStyle='rgba(181,197,214,0.22)';context.lineWidth=0.8;context.moveTo(p.x,p.y);context.lineTo(p.x-2,p.y-9-p.size*2);context.stroke();}
        else{context.fillStyle='rgba(242,236,217,0.42)';context.arc(p.x,p.y,p.size,0,Math.PI*2);context.fill();}
      }
    };
    const start = () => {stop();if(allowed()){canvas.dataset.running='true';frame=requestAnimationFrame(draw);}};
    const resize = () => {
      width=window.innerWidth;height=window.innerHeight;
      const dpr=Math.min(window.devicePixelRatio||1,low ? 1 : 1.5);
      canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);context.setTransform(dpr,0,0,dpr,0,0);
      particles=Array.from({length:weatherParticleCount(observation.precipitationMm,low||width<=640)},(_,i)=>{
        const rain=observation.precipitation==='rain'||(observation.precipitation==='sleet'&&i%2===0);
        return {x:Math.random()*width,y:Math.random()*height,speed:rain?210+Math.random()*90:18+Math.random()*20,size:0.7+Math.random()*1.5,phase:Math.random()*Math.PI*2,rain};
      });
      const beadCount = glass ? Math.min(low ? 6 : 18, Math.ceil(particles.length / 5)) : 0;
      droplets = particles.splice(0,beadCount).map(p => ({...p, size:(low?5:7)+Math.random()*5, speed:8+Math.random()*14}));
      canvas.dataset.glassDrops=String(beadCount);
      canvas.dataset.particles=String(particles.length+droplets.length);start();
    };
    const beforePrint=()=>{printing=true;stop();},afterPrint=()=>{printing=false;start();};
    resize();
    const power=new MutationObserver(start);power.observe(document.documentElement,{attributes:true,attributeFilter:['data-economy']});
    const expiry=setTimeout(stop,Math.max(0,Date.parse(observation.validUntil)-Date.now()));
    document.addEventListener('visibilitychange',start);motion.addEventListener('change',start);window.addEventListener('resize',resize);
    window.addEventListener('beforeprint',beforePrint);window.addEventListener('afterprint',afterPrint);
    return ()=>{power.disconnect();stop();clearTimeout(expiry);document.removeEventListener('visibilitychange',start);motion.removeEventListener('change',start);window.removeEventListener('resize',resize);window.removeEventListener('beforeprint',beforePrint);window.removeEventListener('afterprint',afterPrint);};
  },[observation,low]);
  return createPortal(<canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" data-weather-overlay="true" data-html2canvas-ignore="true" data-export-ignore="true"/>,document.body);
}

export default function WeatherWidget(props:Props) {
  const ready=useSyncExternalStore(subscribeHydration,clientSnapshot,serverSnapshot);
  return ready?<ReadyWeatherWidget {...props}/>:<div className={styles.strip}/>;
}

function ReadyWeatherWidget({settingsOpen,onOpenSettings,onCloseSettings}:Props) {
  const {level,visible}=useMotion();
  const [preferences,setPreferences]=useState<Preferences>(readPreferences);
  const [payload,setPayload]=useState<WeatherPayload|null>(null),[loading,setLoading]=useState(true),[expired,setExpired]=useState(false);
  const reduced=useSyncExternalStore(subscribeMotion,motionSnapshot,serverSnapshot);
  const requestVersion=useRef(0);
  useEffect(()=>{try{localStorage.setItem(STORAGE_KEY,JSON.stringify(preferences));}catch{}},[preferences]);
  useEffect(()=>{
    let disposed=false,timer:ReturnType<typeof setTimeout>|undefined,controller:AbortController|undefined,inFlight=false,nextAttempt=0;
    const version=++requestVersion.current;
    const refresh=async()=>{
      if(disposed||document.hidden||inFlight)return;
      if(timer)clearTimeout(timer);
      if(Date.now()<nextAttempt){timer=setTimeout(refresh,nextAttempt-Date.now());return;}
      inFlight=true;controller=new AbortController();
      let delay=WEATHER_RETRY_MS;
      const timeout=setTimeout(()=>controller?.abort(),12000);
      try{
        const response=await fetch('/api/weather'+(preferences.region==='auto'?'':'?region='+encodeURIComponent(preferences.region)),{cache:'no-store',signal:controller.signal});
        const next=await response.json() as WeatherPayload;
        if(response.ok && next.status==='ok' && next.observation && isWeatherFresh(next.observation)){
          delay=Math.min(WEATHER_REFRESH_MS,Date.parse(next.observation.validUntil)-Date.now());
        }else if(next.reason==='location_required'){
          delay=WEATHER_REFRESH_MS;
        }else{
          const retrySeconds=Number(response.headers.get('Retry-After'));
          if(Number.isFinite(retrySeconds) && retrySeconds>0)delay=Math.min(WEATHER_REFRESH_MS,retrySeconds*1000);
        }
        if(!disposed&&version===requestVersion.current){
          if(response.ok&&next.status==='ok'&&next.observation&&isWeatherFresh(next.observation)){setPayload(next);setExpired(false);}
          else {setPayload({status:'unavailable',region:next.region??null,reason:next.reason??'upstream_error'});setExpired(false);}
        }
      }catch{if(!disposed&&version===requestVersion.current)setPayload({status:'unavailable',region:null,reason:'upstream_error'});}
      finally{clearTimeout(timeout);inFlight=false;if(!disposed){setLoading(false);nextAttempt=Date.now()+Math.max(1000,delay);if(!document.hidden)timer=setTimeout(refresh,Math.max(1000,delay));}}
    };
    const visibility=()=>{
      if(document.hidden){if(timer)clearTimeout(timer);return;}
      if(timer)clearTimeout(timer);
      const remaining=nextAttempt-Date.now();
      if(remaining<=0)void refresh();else timer=setTimeout(refresh,remaining);
    };
    void refresh();document.addEventListener('visibilitychange',visibility);
    return ()=>{disposed=true;controller?.abort();if(timer)clearTimeout(timer);document.removeEventListener('visibilitychange',visibility);};
  },[preferences.region]);
  useEffect(()=>{
    if(payload?.status!=='ok'||!payload.observation)return;
    const expiry=Date.parse(payload.observation.validUntil)-Date.now();
    const timer=setTimeout(()=>setExpired(true),Math.max(0,expiry));
    return ()=>clearTimeout(timer);
  },[payload]);

  const observation=payload?.status==='ok'&&!expired?payload.observation:undefined;
  const fresh=observation&&isWeatherFresh(observation);
  const regionLabel=payload?.region?payload.region.label+(payload.region.source==='approximate'?' 인근':''):'';
  const status=loading?'날씨 확인 중':fresh?`${regionLabel} · ${precipitationLabels[observation.precipitation]} · ${observation.temperatureC.toFixed(1)}°C`:payload?.reason==='location_required'?'날씨 · 지역 선택':payload?.reason==='not_configured'?'날씨 확인 불가':([regionLabel,'날씨 갱신 대기'].filter(Boolean).join(' · '));
  const changeRegion=(region:string)=>{requestVersion.current++;setPayload(null);setExpired(false);setLoading(true);setPreferences(p=>({...p,region}));};
  return <>
    <div className={styles.strip} data-weather-status="true" data-export-ignore="true">
      <button type="button" onClick={onOpenSettings} aria-label={'날씨 설정: '+status} className={styles.badge}>
        <Icon name="weather" size={17}/><span aria-live="polite">{status}</span><Icon name="right" size={13}/>
      </button>
    </div>
    {preferences.enabled&&level!=='OFF'&&visible&&!reduced&&fresh&&observation.precipitation!=='none'&&<WeatherCanvas observation={observation} low={level==='LOW'}/>}
    <Modal open={settingsOpen} onClose={onCloseSettings} title="날씨 설정">
      <div className={styles.settings}>
        <p className={styles.summary}>{status}</p><MotionSettings/>
        <label className={styles.toggle}><span>날씨 효과</span><input type="checkbox" checked={preferences.enabled} onChange={e=>setPreferences(p=>({...p,enabled:e.target.checked}))}/><strong>{preferences.enabled?'ON':'OFF'}</strong></label>
        <label className={styles.region}>날씨 지역<select value={preferences.region} onChange={e=>changeRegion(e.target.value)}><option value="auto">자동 · 접속 지역 인근</option>{WEATHER_REGIONS.map(r=><option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
        <p>자동 선택은 IP 기반의 대략적인 위치를 사용합니다. 정밀 위치 권한은 요청하지 않습니다. 실제 위치와 다르면 지역을 직접 선택해 주세요.</p>
        <p>선택한 도시 중심의 관측값이며, 같은 지역 안에서도 날씨가 다를 수 있습니다. 10분마다 확인합니다.</p>
        {fresh&&<p className={styles.observation}>관측 {new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(observation.observedAt))} KST<br/>1시간 강수량 {observation.precipitationMm===null?'확인 불가':`${observation.precipitationMm} mm`}</p>}
        {reduced&&<p>기기의 동작 줄이기 설정에 따라 애니메이션을 표시하지 않습니다.</p>}
        {!fresh&&!loading&&<p role="status">{payload?.reason==='location_required'?'날씨를 보려면 지역을 선택해 주세요.':'최신 관측값을 받으면 날씨 효과가 자동으로 다시 시작됩니다.'}</p>}
        <a href="https://apihub.kma.go.kr/apiList.do?seqApi=10" target="_blank" rel="noreferrer">자료: 기상청 초단기실황</a>
      </div>
    </Modal>
  </>;
}
