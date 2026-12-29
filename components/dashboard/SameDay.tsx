import {useState,useEffect} from 'react';
import type {CalendarCloses} from '@/lib/calendar-presentation';
import {formatNumber,isValidDate} from '@/lib/balta-model';
type Result={date:string;pair?:CalendarCloses[string];note:string};
export function SameDay({date}:{date:string}){
 const [count,set]=useState(0),[rows,put]=useState<Result[]>([]);
 const cap=Number(date.slice(0,4))-1999;
 useEffect(()=>{
  if(!count||rows.length>=count)return;
  const prior=String(Number(date.slice(0,4))-rows.length)+date.slice(4);
  const c=new AbortController();
  async function run(){
   let r:Result={date:prior,note:'해당 날짜 없음'};
   if(isValidDate(prior)){
    try{
     const res=await fetch('/api/market/history?view=closes&month='+prior.slice(0,7),{signal:c.signal});
     if(!res.ok)throw Error();
     const data=await res.json();
     r={date:prior,pair:data.closes[prior],note:data.missing?.length?'일부 조회 실패':'휴장 또는 자료 없음'};
    }catch{r.note='조회 실패'}
   }
   if(!c.signal.aborted)put(old=>[...old,r]);
  }
  void run();return ()=>c.abort()
 },[count,rows.length,date]);
 return <details className="bt-anniversary" onToggle={e=>{if(e.currentTarget.open&&!count)set(Math.min(4,cap))}}>
 <summary>역대 같은 날짜 등락률 · {date.slice(5)}</summary>
 <p>정규장 종가 기준 · 휴장일은 다른 날짜로 대체하지 않습니다.</p>
 {rows.map(({date:d,pair,note})=><div key={d}><b>{d}</b>{pair?(['kospi','kosdaq'] as const).map(k=>{
  const v=pair[k]?.changePct;
  return <span key={k}>{k.toUpperCase()} <strong style={{color:!v?'inherit':v>0?'var(--up)':'var(--down)'}}>{v==null?'—':formatNumber(v,2,true)+'%'}</strong></span>
 }):<span>{note}</span>}</div>)}
 {rows.length<count?<p role="status">종가 조회 중…</p>:count<cap&&<button className="button small" onClick={()=>set(Math.min(cap,count+3))}>이전 연도 더 보기</button>}
 </details>
}