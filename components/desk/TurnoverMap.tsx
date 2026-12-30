'use client';
import Link from 'next/link';
import {useState,useEffect,useRef} from 'react';
import {formatNumber as n} from '@/lib/balta-model';

type Tile={label:string;value:number;amount:number;url:string;market?:string};
const sum=(list:Tile[])=>list.reduce((v,t)=>v+t.amount,0);

// Split along the longer dimension near half the total weight.
export function TurnoverMap({items,mode}:{items:Tile[];mode:string}){
  const [selected,pick]=useState('');
  const container=useRef<HTMLDivElement>(null);
  const [narrow,setNarrow]=useState(false);
  useEffect(()=>{
    if(!container.current)return;
    const observer=new ResizeObserver(([entry])=>setNarrow(entry.contentRect.width<570));
    observer.observe(container.current);
    return ()=>observer.disconnect();
  },[]);
  const investor=mode.endsWith('수급');
  const sorted=items.filter(t=>t.amount>0).sort((a,b)=>b.amount-a.amount);
  const shown=narrow?sorted.slice(0,8):sorted;
  const rest=narrow?[...sorted.slice(8),...items.filter(t=>!t.amount)]:[];
  const total=sum(sorted), peak=sorted[0]?.amount||1;
  const key=(t:Tile)=>[t.url,t.market,t.label].join(':');
  const active=items.find(t=>key(t)===selected)??sorted[0]??items[0];
  const value=(t:Tile)=>n(t.value,2,true)+(investor?'억':'%');
  const share=(t:Tile)=>total?n(t.amount/total*100,1)+'%':'—';
  function draw(list:Tile[],ratio:number):React.ReactNode{
    if(!list.length)return null;
    if(list.length===1){
      const t=list[0];
      const ink=t.value>0?'var(--up)':t.value<0?'var(--down)':'var(--muted)';
      const weight=Math.min(68,13+Math.abs(t.value)*(investor?55/peak:10));
      const detail=[t.market,t.label,value(t),'비중 '+share(t)].filter(Boolean).join(' · ');
      return <div className="bt-leaf"><button type="button" title={detail} aria-label={detail}
        aria-pressed={t===active} onPointerEnter={e=>{if(e.pointerType==='mouse')pick(key(t))}}
        onFocus={()=>pick(key(t))} onClick={()=>pick(key(t))}
        style={{background:'color-mix(in srgb,'+ink+' '+weight+'%,#10161f)'}}>
        {t.market&&<small>{t.market}</small>}<span>{t.label}</span><b>{value(t)}</b>
        <small>비중 {share(t)}</small>
      </button></div>
    }
    const all=sum(list);
    let i=1,a=list[0].amount;
    while(i<list.length-1&&Math.abs(a+list[i].amount-all/2)<Math.abs(a-all/2))a+=list[i++].amount;
    const row=ratio>=1, f=a/all;
    return <div className="bt-split" style={{gridTemplateColumns:row?f+'fr '+(1-f)+'fr':'100%',gridTemplateRows:row?'100%':f+'fr '+(1-f)+'fr'}}>
      {draw(list.slice(0,i),row?ratio*f:ratio/f)}
      {draw(list.slice(i),row?ratio*(1-f):ratio/(1-f))}
    </div>
  }
  if(!active)return null;
  return <div className="bt-map" ref={container}>
    <div className="bt-map-read">
      <select aria-label="지도 상세 항목" value={key(active)} onChange={e=>pick(e.target.value)}>
        {items.map((t,i)=><option key={i} value={key(t)}>{t.label} {t.market}</option>)}
      </select>
      <strong>{value(active)}</strong>
      <span>{investor?'순매매 절대액':mode==='업종'?'거래대금':'거래량'} 비중 {share(active)}</span>
      <Link href={active.url}>{mode==='업종'?'업종 분석':'종목 수급'} ↗</Link>
    </div>
    {total>0?<div className="bt-map-body">{draw(shown,narrow ? .77 : 1.65)}</div>:<p>비중을 계산할 거래 자료가 없습니다.</p>}
    {rest.length>0&&<div className="bt-map-rest">
      <small>지도 상위 {shown.length}개 · 비중은 전체 {items.length}개 기준</small>
      {rest.map(t=><button key={key(t)} aria-pressed={active===t} onClick={()=>pick(key(t))}>
        <span>{t.label} <small>{t.market}</small></span><b style={{color:t.value>0?'var(--up)':t.value<0?'var(--down)':'var(--muted)'}}>{value(t)}</b><span>{share(t)}</span>
      </button>)}
    </div>}
  </div>
}