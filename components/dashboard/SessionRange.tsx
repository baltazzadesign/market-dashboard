'use client';
import {useState,useEffect} from 'react';
import {formatNumber as n,type MarketRow} from '@/lib/balta-model';
type Prior={date:string;values:Record<number,MarketRow['turnoverByMarket']>};
export function usePrior(day:string){
 const [saved,put]=useState<{day:string;data:Prior}|null>(null);
 useEffect(()=>{
   if(!day)return;
   const c=new AbortController();
   fetch('/api/market/daily?view=prior-turnover&date='+day,{signal:c.signal})
   .then(r=>r.ok?r.json():null).then(data=>{if(!c.signal.aborted&&data?.values)put({day,data})}).catch(()=>{});
   return ()=>c.abort()
 },[day]);
 return saved?.day===day?saved.data:null
}
export function SessionRange({rows,market,prior}:{rows:MarketRow[];market:'kospi'|'kosdaq';prior:Prior|null}){
 const session=rows.filter(r=>r.session==='REGULAR');
 const prices=rows.map(r=>r[market]).filter((v):v is number=>v!=null&&v>0);
 const last=session.at(-1);
 if(!prices.length||!last)return null;
 const lo=Math.min(...prices),hi=Math.max(...prices),pos=hi===lo?50:100*(prices.at(-1)!-lo)/(hi-lo);
 const a=last.turnoverByMarket?.[market],b=prior?.values[last.minute]?.[market];
 const delta=a!=null&&a>0&&b!=null&&b>0?100*(a/b-1):null;
 return <span className="bt-range" title={'당일 관측 저가 · 마지막 값 · 고가 / '+(prior?.date??'전 거래일')+' '+last.time+' 거래대금 대비'}>
 <span>저 {n(lo,2)}<span>고 {n(hi,2)}</span></span>
 <i><b style={{left:pos+'%'}}/></i>
 <span>{last.time} 거래대금 전일 대비 <strong style={{color:delta==null||!delta?'inherit':delta>0?'var(--up)':'var(--down)'}}>{delta==null?'—':n(delta,1,true)+'%'}</strong></span></span>
}
