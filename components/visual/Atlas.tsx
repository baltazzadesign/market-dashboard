'use client';
import {useEffect,useState} from 'react';
import type {Frame} from '@/lib/radar';
import type {rotation,FlowLens} from '@/lib/atlas';
import {minuteLabel,formatNumber as n} from '@/lib/balta-model';
import {valid} from '@/lib/visuals';
import {tap} from './Haptics';
import s from './Panel.module.css';

export function Race({frames,at,go}:{frames:Frame[];at:number;go:(v:number)=>void}){
  const [code,pick]=useState('');
  const [playing,play]=useState(false);
  useEffect(()=>{
    if(!playing)return;
    const id=setTimeout(()=>{
      if(at>=frames.length-1){play(false);go(-1)}
      else go(at+1);
    },850);
    return ()=>clearTimeout(id);
  },[at,frames.length,playing,go]);
  const sample=frames.slice(Math.max(0,at-12),at+1);
  const last=sample.at(-1),first=sample[0];
  if(!last||frames.length<2)return <small>순위 레이스 · 두 시점의 기록이 필요합니다.</small>;
  const stocks=last.stocks.filter(r=>r.turnover>0).slice(0,6);
  const focus=stocks.find(r=>r.code===code)??stocks[0];
  if(!focus)return <button onClick={()=>{play(false);go(-1)}}>이 시각의 거래대금 기록 없음 · 최신으로</button>;
  const rank=(f:Frame,c:string)=>f.stocks.findIndex(x=>x.code===c)+1;
  const x=(m:number)=>5+390*(m-first.minute)/Math.max(1,last.minute-first.minute);
  const prev=sample.at(-2)??last;
  const change=prev.minute+5===last.minute;
  const lost=change?prev.stocks.slice(0,6).filter(r=>!stocks.some(t=>t.code===r.code)):[];
  const before=rank(first,focus.code);
  return <section className={s.panel} aria-label="주도주 순위 레이스">
    <div className={s.head}>주도주 순위 레이스<small>누적 거래대금 · 상위 6위</small></div>
    <div className={s.row}><b>{focus.name}</b><span className={s.gold}>{before?before+'위':'순위 밖'} → {rank(last,focus.code)}위</span><small>{n(focus.turnover/1e8,1)}억원</small></div>
    <div className={s.race}><div>{[1,2,3,4,5,6].map(k=><small key={k}>{k}위</small>)}</div>
      <svg viewBox="0 0 400 240" preserveAspectRatio="none" width="100%" height="240" role="img" aria-label={focus.name+' 순위 '+sample.map(f=>minuteLabel(f.minute)+' '+(rank(f,focus.code)||'기록 밖')).join(', ')}>
        {stocks.map((r,i)=><path key={i} stroke="#ffffff12" d={'M0 '+(20+40*i)+'h400'}/>)}
        {[...stocks].sort((a,b)=>Number(a===focus)-Number(b===focus)).map(r=>{
          const active=r===focus;
          const points=sample.map(f=>({x:x(f.minute),k:rank(f,r.code),minute:f.minute})).map(p=>({...p,y:p.k*40-20}));
          let d='';
          return <g key={r.code} opacity={active?1:.54} color={active?'#edce8d':['#7badde','#80c0bc','#a99ac7','#a8c68a','#d88e8d','#8f9fb6'][stocks.indexOf(r)]}>
            {points.map((p,i)=>{
              if(!p.k||p.k>6)return null;
              const a=points[i-1],m=a?(a.x+p.x)/2:0;
              d+=a&&a.k>0&&a.k<=6&&p.minute-a.minute===5?' C'+m+' '+a.y+' '+m+' '+p.y+' '+p.x+' '+p.y:' M'+p.x+' '+p.y;
              return <circle key={p.minute} cx={p.x} cy={p.y} r={active?4:2.8} fill="currentColor"><title>{r.name+' '+minuteLabel(p.minute)+' '+p.k+'위'}</title></circle>
            })}
            <path d={d} stroke="currentColor" fill="none" strokeWidth={active?3:1.5} vectorEffect="non-scaling-stroke"/>
          </g>
        })}
      </svg>
      <div>{stocks.map(r=><button key={r.code} title={r.name} aria-pressed={r===focus} onClick={()=>{pick(r.code);tap()}}>{change&&(!rank(prev,r.code)||rank(prev,r.code)>6)?'↑ ':''}{r.name}</button>)}</div>
    </div>
    <div className={s.axis}><span>{minuteLabel(first.minute)}</span><span>{minuteLabel(last.minute)}</span></div>
    <div style={{display:'grid',gridTemplateColumns:'auto minmax(0,1fr) auto',alignItems:'center',gap:9}}>
      <button onClick={()=>{if(at===frames.length-1&&!playing)go(0);play(!playing)}}>{playing?'정지':'재생'}</button>
      <input type="range" aria-label="레이스 종료 시각" aria-valuetext={minuteLabel(last.minute)} min={0} max={frames.length-1} value={at} onChange={e=>{play(false);go(+e.target.value);tap()}}/>
      <button onClick={()=>{play(false);go(-1)}}>최신</button>
    </div>
    <small>히트맵과 시각 연동 · 최근 최대 13회 · 5분 간격만 연결 · ↑ 상위 6위 진입{lost.length?' · 이탈 '+lost.map(x=>x.name).join(', '):''}</small>
  </section>
}

type Column=ReturnType<typeof rotation>[number];
export function Trails({cols,slot}:{cols:Column[];slot:Column}){
  const [code,pick]=useState('');
  const history=cols.slice(0,cols.indexOf(slot)+1).slice(-8);
  const series=history.map(c=>{
    const rates=c.rows.filter(r=>valid(r.rate));
    const mean=rates.reduce((s,r)=>s+r.rate!,0)/rates.length;
    return new Map(rates.map(r=>[r.code,r.rate!-mean]));
  });
  const tracks=slot.rows.flatMap(r=>{
    const path:{a:number;b:number}[]=[];
    for(let i=history.length-1;i>0;i--){
      const a=series[i].get(r.code),prior=series[i-1].get(r.code);
      if(!valid(a)||!valid(prior)||history[i].from!==history[i-1].time)break;
      path.unshift({a,b:a-prior});
    }
    return path.length?[{...r,path}]:[];
  });
  const current=tracks.find(r=>r.code===code)??tracks[0];
  if(!current)return <small>순환 궤적 · 연속된 업종 관측 대기</small>;
  return <Scatter title="업종 순환 궤적" items={tracks} code={current.code} pick={pick}
    axis={['평균 대비 등락률','직전 대비 변화']} unit="%p"
    note={slot.time+' · 업종 단순평균 대비 강도와 그 변화 · 최대 7구간 · 큰 점이 최신 시점'}/>
}

export function Bubbles({data}:{data:FlowLens}){
  const [code,pick]=useState('');
  const [all,show]=useState(false);
  const ranked=data.rows.filter(r=>valid(r.turnover)&&r.turnover>0);
  const sized=ranked.length>0&&!all;
  const pool=sized?ranked:[...data.rows].sort((a,b)=>Math.abs(b.a)+Math.abs(b.b)-Math.abs(a.a)-Math.abs(a.b)).slice(0,60);
  const peak=Math.max(1,...pool.map(r=>r.turnover??0));
  const items=pool.map(r=>({...r,path:[{a:r.a,b:r.b}],radius:sized?Math.sqrt((r.turnover??0)/peak)*21:5}));
  if(!items.length)return null;
  const current=items.find(x=>x.code===code)??items[0];
  return <Scatter title="수급 버블맵" axis={['외국인','기관']} unit="억" items={items} pick={pick} code={current.code}
    action={ranked.length?<button onClick={()=>show(!all)}>{sized?'수급 상위 보기':'거래대금 크기 적용'}</button>:null}
    note={data.date+' · '+(sized?'동일 일자 순위 기록 '+(data.rankMinute!=null?minuteLabel(data.rankMinute):'')+' · 면적은 누적 거래대금':'양 주체 순매수 절댓값 합계 상위 최대 60개 · 동일 크기')+' · '+items.length+'종목'}
    extra={<a className={s.gold} href={'/stock-flow?code='+current.code}>{sized?n(current.turnover!/1e8,1)+'억원 · ':''}종목 수급 ↗</a>}/>
}

type Dot={code:string;name:string;path:{a:number;b:number}[];radius?:number};
function Scatter({title,items,code,pick,axis,unit,note,extra,action}:{title:string;items:Dot[];code:string;pick:(v:string)=>void;axis:string[];unit:string;note:string;extra?:React.ReactNode;action?:React.ReactNode}){
  const points=items.flatMap(x=>x.path),max=(key:'a'|'b')=>Math.max(.01,...points.map(p=>Math.abs(p[key])));
  const mx=max('a'),my=max('b'),x=(a:number)=>200+173*a/mx,y=(b:number)=>125-99*b/my;
  const current=items.find(r=>r.code===code)!,p=current.path.at(-1)!;
  const label=(v:number)=>n(v,unit==='억'?1:2,true)+unit;
  return <section className={s.panel}>
    <div className={s.head}>{title}{action}</div>
    <div className={s.row}><select aria-label={title+' 선택'} value={code} onChange={e=>{pick(e.target.value);tap()}}>{items.map(r=><option key={r.code} value={r.code}>{r.name}</option>)}</select>
    <span>{axis[0]} {label(p.a)}</span><span>{axis[1]} {label(p.b)}</span>{extra}</div>
    <div className={s.axis}><span>↑ {axis[1]} {label(my)}</span><span>{unit==='억'?'동반 매수':'강도 상승'} (+,+)</span></div>
    <svg className={s.map} viewBox="0 0 400 250" role="img" aria-label={title+' · '+current.name+' '+label(p.a)+' / '+label(p.b)}>
      <path d="M200 0H400V125H200Z" fill="#ff817a0b"/><path d="M0 125H200V250H0Z" fill="#66a8ff0d"/>
      <path d="M0 125H400M200 0V250" stroke="#ffffff42"/>
      <path d="M0 62.5H400M0 187.5H400M100 0V250M300 0V250" stroke="#ffffff0d"/>
      {[...items].sort((a,b)=>Number(a.code===code)-Number(b.code===code)).map(r=>{
        const end=r.path.at(-1)!,active=r.code===code;
        const ink=active?'#e8c383':end.a>0&&end.b>0?'#ff8782':end.a<0&&end.b<0?'#72acff':'#81c8bf';
        return <g key={r.code} style={{cursor:'pointer'}} onClick={()=>{pick(r.code);tap()}}>
          <title>{r.name+' · '+label(end.a)+' / '+label(end.b)}</title>
          <polyline points={r.path.map(v=>x(v.a)+','+y(v.b)).join(' ')} stroke={ink} strokeWidth={active?2.4:1} opacity={active?1:.24} fill="none"/>
          {active&&r.path.slice(0,-1).map((v,i)=><circle key={i} cx={x(v.a)} cy={y(v.b)} r={2.4} fill={ink}/>)}
          <circle cx={x(end.a)} cy={y(end.b)} r={r.radius??5} stroke={ink} strokeWidth={active?2:1} fill={ink} fillOpacity={active?.83:.33}/>
          {active&&<circle cx={x(end.a)} cy={y(end.b)} r={(r.radius??5)+4} stroke={ink} fill="none"/>}
        </g>
      })}
    </svg>
    <div className={s.axis}><span>{label(-mx)}</span><span>0</span><span>{axis[0]} {label(mx)} →</span></div>
    <small>{note}</small>
  </section>
}
