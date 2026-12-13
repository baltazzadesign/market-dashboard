"use client";
import {Machine} from '../desk/Machine';
import {ReplayTools} from '../desk/ReplayTools';
import {transitions} from '@/lib/desk';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {useEffect,useMemo,useState,useRef} from 'react';
import {useMarketFeed} from './useMarketFeed';
import {kstParts,isValidDate,minuteLabel,formatNumber as f} from '@/lib/balta-model';
import {buildMarketEvents} from '@/lib/balta-signals';
import {type ChartKind,type Domain} from './chart-model';
const Chart=dynamic(()=>import('./MarketCharts'),{ssr:false});
function Notes({date}:{date:string}){
 const [body,setBody]=useState(''),[tags,setTags]=useState(''),[version,setVersion]=useState(0),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[dirty,setDirty]=useState(false),[message,setMessage]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{const c=new AbortController();setReady(false);fetch('/api/market/notes?date='+date,{signal:c.signal}).then(async r=>{const j=await r.json();if(!r.ok)throw Error(j.error);if(!c.signal.aborted){setBody(j.note?.body??'');setTags(j.note?.tags??'');setVersion(j.note?.version??0);setReady(true);setDirty(false);setMessage('');}}).catch(e=>{if(!c.signal.aborted)setMessage(e.message);});return()=>c.abort();},[date,retry]);
 useEffect(()=>{const h=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',h);return()=>window.removeEventListener('beforeunload',h);},[dirty]);
 async function save(){setBusy(true);try{const r=await fetch('/api/market/notes?date='+date,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({body,tags,version})});const j=await r.json();if(!r.ok)throw Error(j.error);setVersion(j.note.version);setDirty(false);setMessage('저장 완료');}catch(e){setMessage(e instanceof Error?e.message:'저장 실패');}finally{setBusy(false);}}
 return <section className="panel diagnostic-body"><h2 className="panel-title">{date} 복기 메모</h2><small>기존 공유 메모 기록입니다.</small><textarea aria-label="복기 메모" rows={8} maxLength={10000} value={body} disabled={!ready||busy} onChange={e=>{setBody(e.target.value);setDirty(true);}} style={{background:'#11151a',color:'#e0e5ee',padding:14,border:'1px solid #343b46',borderRadius:8}}/><input aria-label="메모 태그" placeholder="태그: 수급반전, 오후강세" maxLength={200} value={tags} disabled={!ready||busy} onChange={e=>{setTags(e.target.value);setDirty(true);}}/><div className="toolbar"><button className="button" disabled={!ready||busy||!dirty} onClick={()=>void save()}>{busy?'저장 중':'메모 저장'}</button><button className="button" disabled={busy} onClick={()=>{if(!dirty||confirm('저장하지 않은 내용을 버리고 다시 불러올까요?'))setRetry(v=>v+1);}}>다시 불러오기</button><span role="status">{dirty?'미저장 · ':''}{message}</span></div><small>날짜 이동 전 메모를 저장하세요. 저장 실패 시 입력 내용은 이 화면에 유지됩니다.</small></section>;
}
export default function ReplayWorkspace(){
 const [realtime,real]=useState(false);
 const [dual,pair]=useState(true),[eventsOnly,filter]=useState(false);
 const [date,setDate]=useState(''),[playing,setPlaying]=useState(false),[speed,setSpeed]=useState(5),[minute,setMinute]=useState(540),[kind,setKind]=useState<ChartKind>('flow'),[domain,setDomain]=useState<Domain>([540,930]);
 useEffect(()=>{const params=new URLSearchParams(location.search),requested=params.get('date'),at=Number(params.get('minute'));if(Number.isInteger(at)&&at>=540&&at<=1200){setMinute(at);if(at>930)setDomain([540,1200])}if(requested&&isValidDate(requested)){setDate(requested);return}const c=new AbortController();fetch('/api/desk/atlas?view=session',{signal:c.signal}).then(r=>r.json()).then(j=>{if(!c.signal.aborted)setDate(d=>d||j.date||kstParts().date)}).catch(()=>{if(!c.signal.aborted)setDate(d=>d||kstParts().date)});return ()=>c.abort();},[]);
 const feed=useMarketFeed(date,false,false),last=feed.rows.at(-1)?.minute??540;
 const moments=useMemo(()=>[...new Set([...buildMarketEvents(feed.rows).filter(e=>e.level!=='약'),...transitions(feed.rows)].map(e=>e.minute))].sort((a,b)=>a-b),[feed.rows]);
 function jump(n:number){setPlaying(false);setMinute(n);if(n<domain[0]||n>domain[1])setDomain([Math.min(540,n),Math.max(930,n,last)])}
 const unit=realtime?60000:1000;
 const clock=useRef({base:540,at:0});
 useEffect(()=>{
   if(!playing)return;
   clock.current={base:minute,at:performance.now()};
   const pause=()=>{if(document.hidden)setPlaying(false)};
   document.addEventListener('visibilitychange',pause);
   return ()=>document.removeEventListener('visibilitychange',pause);
 },[playing,speed,eventsOnly,date,unit]);
 useEffect(()=>{
   if(!playing)return;
   const next=eventsOnly?moments.find(t=>t>minute):minute+1;
   if(next===undefined||next>last){setPlaying(false);return}
   const {base,at}=clock.current;
   const delay=eventsOnly?1650:Math.max(0,at+(next-base)*unit/speed-performance.now());
   const timer=setTimeout(()=>{
     const reached=eventsOnly?next:Math.min(last,Math.max(next,base+Math.floor((performance.now()-at)*speed/unit)));
     setMinute(reached);if(reached>domain[1])setDomain([540,Math.max(930,last)])
   },delay);
   return ()=>clearTimeout(timer)
 },[playing,speed,last,eventsOnly,moments,minute,domain,unit]);
 const visible=useMemo(()=>feed.rows.filter(r=>r.minute<=minute),[feed.rows,minute]),events=useMemo(()=>[...buildMarketEvents(visible),...transitions(visible)].sort((a,b)=>b.minute-a.minute),[visible]),current=visible.at(-1);
 return <main className="replay-page"><div className="page-heading"><div><small>BALTA TIME MACHINE</small><h1>타임머신 · 시장 복기</h1><p>저장된 하루를 다시 읽고 기록하세요.</p></div><div className="toolbar"><a className="button" href="/">대시보드</a><a className="button" href="/history">캘린더</a><a className="button" href="/research">메모 검색 · 리서치</a><a className="button archive-button" href="/baltagyeong.html">발타경</a><a className="button archive-button" href="/balta-jungyong">발타 중용</a><input aria-label="복기 날짜" type="date" value={date} onChange={e=>{if(isValidDate(e.target.value))location.assign('/replay?date='+e.target.value);}}/></div></div>
 <section className="panel diagnostic-body"><div className="toolbar"><button className="button" disabled={!feed.rows.length} onClick={()=>{if(minute>=last)setMinute(540);setPlaying(v=>!v);}}>{playing?'일시정지':'재생'}</button><button className="button" onClick={()=>{setPlaying(false);setMinute(540);}}>처음으로</button><button className="button" aria-pressed={eventsOnly} onClick={()=>filter(v=>!v)}>주요 이벤트만 {eventsOnly?'켜짐':'꺼짐'}</button>
 <button className="button" aria-pressed={dual} onClick={()=>pair(v=>!v)}>동시 재생 {dual?'켜짐':'꺼짐'}</button>
 <button className="button" disabled={eventsOnly} aria-pressed={realtime} onClick={()=>real(!realtime)}>{realtime?'실제 시간':'압축 시간'}</button>
 <select disabled={eventsOnly} aria-label="재생 속도" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>{[1,5,10,20,60].map(s=><option key={s} value={s}>{s}배속</option>)}</select><strong>{minuteLabel(minute)}</strong><select aria-label="차트 지표" value={kind} onChange={e=>setKind(e.target.value as ChartKind)}><option value="flow">투자자 수급</option><option value="breadth">시장폭</option><option value="kospi">KOSPI</option><option value="kosdaq">KOSDAQ</option></select></div><small>{eventsOnly?'중간 이상 신호와 수급 전환 시각으로 이동합니다.':realtime?'실제 시간 1배속은 1분당 시장 시간 1분입니다.':'1배속은 1초당 시장 시간 1분입니다.'} 누락 분은 건너 채우지 않으며, 선택 시각 이후 기록과 신호는 숨깁니다.</small><div className="toolbar">{[-5,-1,1,5].map(v=><button className="button" key={v} disabled={minute+v<540||minute+v>last} onClick={()=>jump(minute+v)}>{v>0?'+':''}{v}분</button>)}
 <input aria-label="시각 지정" type="time" min="09:00" max={minuteLabel(last)} value={minuteLabel(minute)} onChange={e=>{const m=e.target.valueAsNumber/60000;if(Number.isInteger(m)&&m>=540&&m<=last)jump(m)}}/></div>
 <input aria-label="재생 시각" type="range" min={540} max={Math.max(541,last)} value={minute} onChange={e=>{setPlaying(false);setMinute(Number(e.target.value));}}/>
 {feed.loading?<p>기록 조회 중…</p>:feed.error?<p role="alert">{feed.error}<button className="button" onClick={()=>void feed.refresh(true)}>다시 조회</button></p>:!feed.rows.length?<p>해당 날짜에 저장 기록이 없습니다.</p>:<><p>마지막 관측 {current?.time??'없음'} {current&&current.minute!==minute?'· 선택 분 기록 누락':''} · KOSPI {f(current?.kospi,2)} · 시장폭 {f(current?.diff,0,true)}</p><div className={dual?'ds-twin':''}><Chart rows={visible} events={events} kind={kind} domain={domain} onDomainChange={setDomain} showMarkers onReset={()=>setDomain([540,Math.max(930,last)])}/>{dual&&<Chart rows={visible} events={events} kind={kind==='flow'?'kospi':'flow'} domain={domain} onDomainChange={setDomain} showMarkers onReset={()=>setDomain([540,Math.max(930,last)])}/>}</div><details open><summary>현재까지 신호 {events.length}건</summary>{events.slice(0,10).map(e=><p key={e.id}>{e.time} · {e.label}</p>)}</details></>}
 </section>{date&&feed.date===date&&<Machine jump={jump} date={date} minute={minute} rows={feed.rows}/>}<ReplayTools key={date} date={date} minute={minute} jump={jump} pause={()=>setPlaying(false)} current={current}/><section className="panel diagnostic-body"><h2>시장의 생각을 나누세요</h2><Link href="/board">게시판 열기 →</Link></section><p><Link href={'/daily?date='+date}>해당 날짜 전체 분석</Link></p></main>;
}
