"use client";
import {tap} from '../visual/Haptics';
import {useScrub} from '../desk/useScrub';
import {timeToMinute as timeAt} from '@/lib/balta-model';
import { ChartLatestPoint } from './LiveEffects';
import { useId,useEffect, useRef, useState } from 'react';
import { formatNumber as n } from '@/lib/balta-model';
import type { PlotBar, FutureRange as ChartRange } from '@/lib/futures-model';
function axisLabel(time: string, range: ChartRange) {
  if (range === '1D') return time;
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(time);
  if (!date) return '—';
  return range === '1Y' ? `${date[1].slice(2)}.${date[2]}` : `${Number(date[2])}/${Number(date[3])}`;
}
export function CandlePlot({ previousClose,candles, line = false, height:baseHeight = 228, range = '1D', timeScale = false, priceDigits = 0, liveDate = '', liveTime = '' }: { previousClose?:number;candles: PlotBar[]; line?: boolean; height?: number; range?: ChartRange; timeScale?: boolean; priceDigits?: number; liveDate?: string; liveTime?: string }) {
  const shade=useId();
  const [measured,setMeasured]=useState(0);
  const height=measured||baseHeight;
  const scrub=useScrub(!!liveDate&&range==='1D'&&!timeScale);const [local, setHover] = useState<number | null>(null);
  const container = useRef<HTMLDivElement>(null), [width, setWidth] = useState(760);
  useEffect(() => {
    const node = container.current; if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(240, entry.contentRect.width));
      const svg=node.querySelector('svg.terminal-candles');
      const pixels=svg?.clientHeight??0;
      setMeasured(pixels>=180?pixels:0);
    });
    observer.observe(node); return () => observer.disconnect();
  }, [candles.length > 0]);
  if (!candles.length) return <div ref={container} className="terminal-empty terminal-price-empty">표시할 가격 기록이 없습니다.</div>;
  const left = 8, right = width < 450 ? 61 : 72, top = 20, bottom = 26;
  const volume = candles.some(c => c.volume != null && c.volume > 0), volumeHeight = volume ? 35 : 0;
  const max = Math.max(...candles.map(c => c.high)), min = Math.min(...candles.map(c => c.low));
  const spread = max - min || Math.max(1, max * .002), upper = max + spread * .12, lower = min - spread * .12;
  const graphHeight = height - top - bottom - volumeHeight, graphWidth = width - left - right;
  const y = (v: number) => top + (upper - v) / (upper - lower) * graphHeight;
  const timestamps = candles.map(c => Date.parse(c.timestamp ?? ''));
  const elapsed = timeScale && timestamps.every(Number.isFinite) && timestamps.at(-1)! > timestamps[0];
  const duration = elapsed ? timestamps.at(-1)! - timestamps[0] + 60000 : 1;
  const x = (i: number) => elapsed ? left + (timestamps[i] - timestamps[0] + 30000) / duration * graphWidth : left + (i + .5) * graphWidth / candles.length;
  const nearest = (px: number) => candles.reduce((best, _, i) => Math.abs(x(i)-px) < Math.abs(x(best)-px) ? i : best, 0);
  const groups: number[][] = [];
  candles.forEach((c,i) => { if(!i || c.breakBefore) groups.push([]); groups.at(-1)!.push(i); });
  const bar = Math.max(1.2, Math.min(11, (elapsed ? 60000 / duration * graphWidth : graphWidth / candles.length) * .73));
  const maxVolume = Math.max(1, ...candles.map(c => c.volume ?? 0));
  const tickCount = Math.min(candles.length, width < 450 ? 4 : 5);
  const tickIndices = Array.from({ length: tickCount }, (_, i) => Math.round(i * (candles.length - 1) / Math.max(1, tickCount - 1)));
  const m=scrub.locked??scrub.other
  const hover=m==null?local:candles.findIndex(c=>Math.floor(timeAt(c.time)/5)===Math.floor(m/5))
  const lastPrice=candles[candles.length-1].close;
  const after=range==='1D'&&!timeScale&&liveDate?candles.findIndex(c=>/^\d\d:\d\d$/.test(c.time)&&timeAt(c.time)>930):-1;
  const highAt=candles.findIndex(c=>c.high===max), lowAt=candles.findIndex(c=>c.low===min);
  const selected = hover == null || hover<0 ? null : candles[Math.min(hover, candles.length - 1)];
  return <div ref={container} className="terminal-candle-wrap"><svg className="terminal-candles" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="가격 차트" onPointerDown={e=>{const box=e.currentTarget.getBoundingClientRect();if(range==='1D')scrub.down(e,x=>{const m=timeAt(candles[nearest((x-box.left)/box.width*width)].time);return m>=0?m:null})}} onPointerUp={scrub.cancel} onPointerCancel={scrub.cancel} onPointerLeave={() => {setHover(null);scrub.send(scrub.locked)}} onPointerMove={event => { const rect = event.currentTarget.getBoundingClientRect(); const i=nearest((event.clientX - rect.left) / rect.width * width);if(event.pointerType==='touch'&&i!==local){scrub.cancel();tap()}setHover(i);if(!scrub.locked)scrub.send(timeAt(candles[i].time)); }}>
    {after>=0&&<g pointerEvents="none"><rect x={x(after)-bar/2} y={top} width={Math.max(0,width-right-x(after)+bar/2)} height={graphHeight} fill="#c3a36916"/><line x1={x(after)-bar/2} x2={x(after)-bar/2} y1={top} y2={height-bottom} stroke="#cfac67" strokeDasharray="3 4"/>{width-right-x(after)>40&&<text x={x(after)+3} y={14} fontSize="10" fill="#d3b57f">장후</text>}</g>}
    {groups.map((group,j) => {const first=candles[group[0]]; if(!first.session)return null; const a=x(group[0]),b=x(group.at(-1)!);return <g key={'session'+j}><rect x={Math.max(left,a-bar)} y={top} width={Math.max(bar*2,b-a+bar*2)} height={height-top-bottom} fill={first.session==='NIGHT'?'#8e76b313':'#dcb4630b'}/>{group.length>10&&<text x={a+5} y={top+10} fill={first.session==='NIGHT'?'#a69ab9':'#bba471'} fontSize="9">{first.session==='NIGHT'?'야간':'주간'}</text>}</g>;})}
    {Array.from({ length: 5 }, (_, i) => { const value = upper - (upper - lower) * i / 4, py = y(value); return <g key={i}><line x1={left} y1={py} x2={width - right} y2={py} stroke="#8896ae29"/><text x={width - right + 10} y={py + 4} opacity={Math.abs(py-y(lastPrice))<16?0:1} fill="#b9c2cf" fontSize="11.5">{n(value, priceDigits)}</text></g>; })}
    {tickIndices.map((index, i) => { const px = elapsed ? left + (i / Math.max(1,tickIndices.length-1)) * (graphWidth-bar) + bar/2 : x(index); const tickTime = elapsed ? timestamps[0] + (timestamps.at(-1)!-timestamps[0]) * i / Math.max(1,tickIndices.length-1) : candles[index].timestamp; return <g key={index}><line x1={px} y1={top} x2={px} y2={height - bottom} stroke="#8896ae29"/><text className="terminal-time-tick" x={px} y={height - 5} fill="#b2bdca" textAnchor={i === 0 ? 'start' : i === tickIndices.length - 1 ? 'end' : 'middle'} fontSize="10">{timeScale && candles[index].timestamp ? new Date(tickTime!).toLocaleString('en-GB',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).replace(',', '') : axisLabel(candles[index].time, range)}</text></g>; })}
    {previousClose!=null&&<g pointerEvents="none">
      {previousClose>=lower&&previousClose<=upper&&<line x1={left} x2={width-right} y1={y(previousClose)} y2={y(previousClose)} stroke="#a1b1c8" strokeDasharray="5 4" opacity=".65"/>}
      <text x={left+3} y={Math.min(top+graphHeight-4,Math.max(top+11,y(previousClose)-4))} fill="#b8c5d7" stroke="#111419" strokeWidth="2" paintOrder="stroke" fontSize="11">{previousClose<lower?'↓ ':previousClose>upper?'↑ ':''}전일 {n(previousClose,priceDigits)}</text>
    </g>}
    {line&&<defs><linearGradient id={shade} x2="0" y2="1"><stop stopColor="#e2c58b" stopOpacity=".21"/><stop offset="1" stopColor="#e2c58b" stopOpacity=".01"/></linearGradient></defs>}
    {line&&groups.map((g,j)=>g.length>1&&<polygon key={j} fill={'url(#'+shade+')'} points={[x(g[0])+','+(top+graphHeight),...g.map(i=>x(i)+','+y(candles[i].close)),x(g[g.length-1])+','+(top+graphHeight)].join(' ')}/>)}
    {line ? groups.map((group,j) => group.length===1 ? <circle key={j} cx={x(group[0])} cy={y(candles[group[0]].close)} r="2" fill="#e2be70"/> : <polyline key={j} fill="none" stroke="#e2be70" strokeWidth="2" vectorEffect="non-scaling-stroke" points={group.map(i => `${x(i)},${y(candles[i].close)}`).join(' ')}/>) : candles.map((c, i) => { const color = c.close >= c.open ? '#ff5364' : '#4295ff'; return <g key={c.time + i}><line x1={x(i)} x2={x(i)} y1={y(c.high)} y2={y(c.low)} stroke={color} strokeWidth={1.25}/><rect x={x(i) - bar / 2} y={Math.min(y(c.open), y(c.close))} width={bar} height={Math.max(1.5, Math.abs(y(c.open) - y(c.close)))} fill={color}/></g>; })}
    {volume && candles.map((c, i) => c.volume == null ? null : <rect key={i} x={x(i) - bar / 2} y={height - bottom - c.volume / maxVolume * (volumeHeight - 5)} width={bar} height={c.volume / maxVolume * (volumeHeight - 5)} fill={c.close >= c.open ? '#a74c3f' : '#2c7869'}/>)}
    <g pointerEvents="none">
      {width>=315&&max>min&&[[highAt,max],[lowAt,min]].map(([i,v],j)=><text key={j} x={Math.max(left+4,Math.min(width-right-4,x(i)))} y={y(v)+(j?15:-8)} textAnchor={x(i)>width/2?'end':'start'} fill={j?'#86baff':'#ff908b'} fontWeight="600" fontSize="11">{j?'저 ':'고 '}{n(v,priceDigits)}</text>)}
      <line x1={left} x2={width-right} y1={y(lastPrice)} y2={y(lastPrice)} stroke="#e5c585" strokeOpacity=".6" strokeDasharray="3 4"/>
      <rect x={width-right+1} y={y(lastPrice)-10} width={right-1} height={20} rx="4" fill="#e4c68a"/>
      <text x={width-right/2} y={y(lastPrice)+4} fontWeight="700" fontSize="11" textAnchor="middle" fill="#171611">{n(lastPrice,priceDigits)}</text>
    </g>
    {liveDate&&!timeScale&&range==='1D'&&candles.map((c,i)=>{
      const prev=candles[i-1];if(!prev||timeAt(c.time)-timeAt(prev.time)>5||prev.close<=0)return null;
      const pct=(c.close/prev.close-1)*100;
      if(Math.abs(pct)<.5)return null;
      return <g key={'move'+i} transform={'translate('+x(i)+','+y(c.close)+')'}><title>{c.time+' 5분봉 등락 '+n(pct,2,true)+'%'}</title><path d="M0 -5 L5 0 0 5 -5 0Z" stroke="#131821" fill={pct>0?'#ff867e':'#79b6ff'}/></g>
    })}
    {liveDate && <ChartLatestPoint cx={x(candles.length-1)} cy={y(candles.at(-1)!.close)} color="#e2be70" date={liveDate} time={liveTime}/>}
    {selected && hover != null && <><line x1={left} x2={width-right} y1={y(selected.close)} y2={y(selected.close)} stroke="#b7c0cd" strokeDasharray="3 4"/><line x1={x(hover)} x2={x(hover)} y1={top} y2={height - bottom} stroke="#d6ba77" strokeDasharray="3 4"/><circle cx={x(hover)} cy={y(selected.close)} r="3" fill="#e9c47a"/></>}
  </svg>{scrub.locked!=null&&<button className="button small" onClick={scrub.reset}>시각 고정 해제 ×</button>}{selected && <div className="terminal-candle-tooltip"><b>{m!=null&&!timeScale?String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')+' · 5분봉 ':''}{selected.timestamp ? new Date(selected.timestamp).toLocaleString('ko-KR', {timeZone:'Asia/Seoul'}) : selected.time}{selected.session ? ` · ${selected.session==='DAY'?'주간':'야간'}` : ''}{selected.contract_code ? ` · ${selected.contract_code}` : ''}</b><span>시 {n(selected.open, 2)} · 고 {n(selected.high, 2)} · 저 {n(selected.low, 2)} · 종 {n(selected.close, 2)}</span></div>}</div>;
}

