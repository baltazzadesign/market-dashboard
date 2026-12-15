'use client';
import {useMemo,useState} from 'react';
import {type MarketRow,minuteLabel,formatNumber as n} from '@/lib/balta-model';
import {type MarketPulse} from '@/lib/market-pulse';
import {contributions} from '@/lib/desk';
import {valid,heartbeat,flowIntervals,miniOHLC} from '@/lib/visuals';
import {tap} from './Haptics';
import s from './Panel.module.css';

export function MiniCandles({values,className}:{values:(number|null)[];className:string}){
  const bins=miniOHLC(values);
  const good=bins.flatMap(x=>x?[x.low,x.high]:[]);
  if(!good.length)return null;
  const lo=Math.min(...good),hi=Math.max(...good);
  const y=(v:number)=>hi===lo?27:51-48*(v-lo)/(hi-lo);
  return <svg className={className} viewBox="0 0 110 54" preserveAspectRatio="none" aria-hidden="true">
    {bins.map((b,i)=>b&&<g key={i} transform={'translate('+(106-7.2*(bins.length-1-i))+' 0)'} color={b.close===b.open?'#c8c3b8':b.close>b.open?'#ff7573':'#6aaaff'}>
      <path stroke="currentColor" d={'M0 '+y(b.high)+'V'+y(b.low)}/>
      <rect x={-2.2} y={y(Math.max(b.open,b.close))} width={4.4} height={Math.max(1.2,Math.abs(y(b.close)-y(b.open)))} fill="currentColor"/>
    </g>)}
  </svg>
}

type Tick={minute:number;values:(number|null)[]};
function Lanes({ticks,labels,units,bars=false}:{ticks:Tick[];labels:string[];units:string[];bars?:boolean}){
  const [minute,choose]=useState<number|null>(null);
  if(!ticks.length)return <small>정규장 연속 기록 대기 중</small>;
  const found=ticks.findIndex(t=>t.minute===minute),at=found<0?ticks.length-1:found;
  const current=ticks[at];
  const select=(i:number)=>{choose(ticks[i]?.minute??null);if(at!==i)tap()};
  const x=(i:number)=>600*(i+.5)/ticks.length;
  return <div style={{display:'grid',gap:8}}>
    <div className={s.row}><b className={s.gold}>{minuteLabel(current.minute)} 기준</b><button disabled={minute==null} onClick={()=>choose(null)}>최신</button></div>
    {labels.map((name,k)=>{
      const v=current.values[k],values=ticks.map(t=>t.values[k]);
      const peak=Math.max(0,...values.map(v=>valid(v)?Math.abs(v):0));
      const y=(v:number)=>30-26*v/(peak||1);
      const ink=['#d9ba76','#72acff','#75cdb5'][k];
      return <div key={name}>
        <div className={s.head}><small>{name}</small><b style={{color:ink}}>{valid(v)?n(v,units[k]==='억'?1:2,true)+units[k]:'—'}</b></div>
        <svg viewBox="0 0 600 60" width="100%" height="55" preserveAspectRatio="none" role="img" aria-label={name+' '+minuteLabel(current.minute)+' '+(v??'미수집')+units[k]}
          onClick={e=>{const b=e.currentTarget.getBoundingClientRect();select(Math.min(ticks.length-1,Math.floor((e.clientX-b.left)*ticks.length/b.width)))}}>
          <path d="M0 30H600" stroke="#ffffff30"/>
          {!bars&&<path d={values.map((v,i)=>valid(v)?(i&&valid(values[i-1])?'L':'M')+x(i)+' '+y(v):'').join(' ')} fill="none" stroke={ink} strokeWidth={1.7} vectorEffect="non-scaling-stroke"/>}
          {values.map((v,i)=>!valid(v)?<rect key={i} x={x(i)-285/ticks.length} width={570/ticks.length} height={60} fill="#ffffff08"/>:
            bars?<rect key={i} x={x(i)-220/ticks.length} width={440/ticks.length} y={Math.min(30,y(v))} height={Math.max(1,Math.abs(y(v)-30))} fill={v>0?'#fa797a':v<0?'#639ee9':'#aaa'}><title>{minuteLabel(ticks[i].minute)+' '+n(v,1,true)+'억'}</title></rect>:
            <circle key={i} cx={x(i)} cy={y(v)} r={i===at?4:1.6} fill={ink}/>)}
          <path d={'M'+x(at)+' 0V60'} stroke="#e2c582" strokeOpacity=".68"/>
        </svg>
        <div className={s.axis}><span>{minuteLabel(ticks[0].minute)}</span><span>0 기준 · ±{n(peak,2)}{units[k]}</span><span>{minuteLabel(ticks.at(-1)!.minute)}</span></div>
      </div>
    })}
    <input type="range" aria-label="관측 시각" aria-valuetext={minuteLabel(current.minute)} value={at} min={0} max={ticks.length-1} onChange={e=>select(+e.target.value)}/>
  </div>
}

export function FlowBars({rows}:{rows:MarketRow[]}){
  const [step,set]=useState(15);
  const ticks=useMemo(()=>flowIntervals(rows,step),[rows,step]);
  return <section className={s.panel}><div className={s.head}>수급 강도 히스토그램<div className={s.row}>{[5,15,30].map(m=><button key={m} aria-pressed={step===m} onClick={()=>set(m)}>{m}분</button>)}</div></div>
    <small>양 시장 합산 · {step}분간 누적 순매수 증감 · 빨강은 매수 우위, 파랑은 매도 우위 · 각 행 별도 축</small>
    <Lanes key={step} ticks={ticks} labels={['외국인','기관','개인']} units={['억','억','억']} bars/>
    <small>09:00 기준으로 끝난 구간만 집계합니다. 양 끝의 정상 수급 기록이 없으면 비워 둡니다.</small>
  </section>
}

export function Thermometer({series,pulse,rows}:{series:{minute:number;pulse:MarketPulse}[];pulse:MarketPulse;rows:MarketRow[]}){
  const [look,seek]=useState<number|null>(null);
  const ticks=useMemo(()=>heartbeat(rows),[rows]);
  const byTime=new Map(series.map(r=>[r.minute,r.pulse]));
  const end=series.at(-1)?.minute??540;
  const at=look==null?end:Math.min(end,look);
  const picked=byTime.get(at);
  const factors=contributions(pulse);
  let sum=50;
  return <section className={s.panel}>
    <div className={s.head}>시장 온도 <span className={s.gold}>{minuteLabel(at)} · {picked?.score??'—'}{picked?.score!=null?'점':''}</span></div>
    <svg width="100%" height="26" viewBox="0 0 391 26" preserveAspectRatio="none" role="img" aria-label="정규장 분 단위 Market Pulse"
      style={{background:'#252831',borderRadius:4,cursor:'crosshair'}} onClick={e=>{const b=e.currentTarget.getBoundingClientRect();seek(Math.min(end,540+Math.floor(391*(e.clientX-b.left)/b.width)));tap()}}>
      {series.map(({minute,pulse:p})=>p.score!=null&&<rect key={minute} x={minute-540} width={1.04} height="26" fill={p.score>=65?'#f47872':p.score>=55?'#bc7366':p.score>=45?'#b2a482':p.score>=35?'#587db3':'#5096f0'}><title>{minuteLabel(minute)+' · '+p.score+'점'}</title></rect>)}
      <rect x={at-540} width={1.5} height={26} fill="#fff"/>
    </svg>
    <div className={s.axis}><span>09:00</span><span>12:15</span><span>15:30</span></div>
    <small>Pulse 재계산 · 파랑 45점 미만 / 금색 45~54 / 빨강 55 이상 · 공백은 미관측</small>
    <div className={s.row}><input style={{flex:1}} aria-label="온도 시각" type="range" min={540} max={end} value={at} aria-valuetext={minuteLabel(at)} onChange={e=>{seek(+e.target.value);tap()}}/><button onClick={()=>seek(null)}>최신</button></div>
    <details><summary>시장 심전도 · 최근 90분</summary>
      <small>전체 시장 · 1분 변화 · 행별 독립 축</small>
      <Lanes ticks={ticks} labels={['KOSPI','상승 종목 비율','외국인 + 기관']} units={['%','%p','억']}/>
    </details>
    <details><summary>점수 기여도 · 50 → {pulse.score??'—'}점</summary>
      <div className={s.steps}>
        {factors.map(({points,name})=>{
          const start=sum;sum+=points??0;
          return <div style={{display:'contents'}} key={name}><span>{name}</span><div className={s.track}>
            <i style={{left:'50%',width:1,background:'#ffffff33'}}/>
            {points!=null&&<i style={{left:Math.min(start,sum)+'%',width:Math.abs(points)+'%',background:points<0?'#72acff':'#f08078'}}/>}
          </div><b>{points==null?'—':n(points,1,true)}</b></div>
        })}
        <span>현재 점수</span><div className={s.track}><i style={{width:(pulse.score??0)+'%',background:'#dabb7a'}}/></div><b>{pulse.score??'—'}</b>
      </div>
      <small>0~100점 · 중립 50점에서 항목별 기여도를 순서대로 더한 뒤 반올림합니다.</small>
    </details>
  </section>
}
