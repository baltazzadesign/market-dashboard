'use client';

import {Trace} from '../desk/Insights'
import {useTerminalData} from './useTerminalData'
import {useEffect,useState,useLayoutEffect, useRef } from 'react';
import { formatNumber as n, kstParts } from '@/lib/balta-model';
import type { Ranking } from '@/lib/terminal-model';
import { MotionValue } from './LiveEffects';
import { useMotion, useMotionTarget } from './LiveInterface';

type Snapshot = { day: string; stamp: number; ranks: Map<string,number> };

export default function RankedStocks({ data, sort, expanded }: { data: Ranking; sort: string; expanded: boolean }) {
  const { ref, active, inView } = useMotionTarget<HTMLDivElement>();
  const { level, visible } = useMotion();
  const [stable,hold]=useState('')
  const codes=data.rows.slice(0,5).map(t=>t.code).filter(code=>/^\d{6}$/.test(code)).join(',')
  useEffect(()=>{const timeout=setTimeout(()=>hold(codes),800);return ()=>clearTimeout(timeout)},[codes])
  const tapes=useTerminalData<{items:{code:string,bars:{close:number}[]}[]}>(inView&&stable?'/api/desk/quotes?codes='+stable:null,180000)
  const previous = useRef<Snapshot | null>(null);
  useLayoutEffect(() => {
    const group = ref.current;
    if (!group) return;
    const stamp = Date.parse(data.asOf);
    if (!Number.isFinite(stamp)) { previous.current=null; return; }
    const day = kstParts(new Date(stamp)).date;
    const before = previous.current;
    const ranks = new Map(data.rows.map((row,index)=>[row.code,index+1]));
    previous.current = { day,stamp,ranks };
    if (!visible || !inView || !before || before.day!==day || stamp<=before.stamp) return;
    const animations: Animation[] = [];
    const badges: HTMLElement[] = [];
    for (const row of group.querySelectorAll<HTMLElement>('[data-stock-code]')) {
      const code = row.dataset.stockCode!;
      const oldRank = before.ranks.get(code), rank = ranks.get(code);
      if (!oldRank || !rank || oldRank===rank) continue;
      const rect = row.getBoundingClientRect();
      if (rect.bottom<=0 || rect.top>=window.innerHeight) continue;
      const change = oldRank-rank;
      const badge = row.querySelector<HTMLElement>('.rank-change')!;
      badge.textContent = (change>0?'↑':'↓')+Math.abs(change);
      badge.dataset.direction = change>0?'up':'down';
      badge.hidden = false;
      badges.push(badge);
      // Each ranking row has the same responsive height. Only travel from positions that were rendered.
      if (active && oldRank<=group.childElementCount) {
        const move = row.animate([{transform:'translateY('+(change*rect.height)+'px)'},{transform:'none'}],{duration:level==='HIGH'?380:200,easing:'cubic-bezier(.2,.7,.2,1)'});
        move.id='balta-rank-move';
        animations.push(move);
      }
    }
    const clear = () => { badges.forEach(badge=>{badge.hidden=true;}); animations.forEach(animation=>animation.cancel()); };
    if (!badges.length) return;
    const timer = window.setTimeout(clear,2800);
    return () => { clearTimeout(timer); clear(); };
  }, [data,active,inView,visible,level,ref]);
  return <div ref={ref} className="ranked-stock-rows">{data.rows.slice(0,expanded?30:5).map((row,index)=>{
    const values=tapes.data?.items?.find(item=>item.code===row.code)?.bars.map(b=>b.close)??[];
    const metric = sort==='volume' ? n(row.volume) : sort==='turnover' ? (row.turnover==null?'—':n(row.turnover/1e8,1)+'억') : (row.rate==null?'—':n(row.rate,2,true)+'%');
    const tone = sort==='volume' || sort==='turnover' || !row.rate ? '' : row.rate>0?'positive':'negative';
    return <a key={row.code} data-stock-code={row.code} className="terminal-stock-row" href={'https://finance.naver.com/item/main.naver?code='+encodeURIComponent(row.code)} target="_blank" rel="noopener noreferrer" aria-label={row.name+' '+(index+1)+'위 · 종목 정보 새 창'}>
      <span className="rank-position">{index+1}<em className="rank-change" hidden/></span>
      <strong>{row.name}{values.length>=2&&<span className="ds-rank-trace" title="최근 확정 분봉"><Trace values={values}/></span>}{expanded && <small>{row.code}</small>}</strong>
      <span><MotionValue scope={row.code} value={n(row.price)}/></span>
      <b className={tone}><MotionValue scope={row.code+sort} value={metric}/></b>
    </a>;
  })}</div>;
}
