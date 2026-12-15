'use client';
import {useState} from 'react';
import {stockInvestors,type StockFlowRow} from '@/lib/stock-flow-model';
import {formatNumber as n} from '@/lib/balta-model';
import {correlation,buckets,cashLinks,valid} from '@/lib/visuals';
import s from './Panel.module.css';

export function Correlations({items}:{items:{name:string;rows:StockFlowRow[]}[]}){
  const [detail,set]=useState(1);
  if(items.length<2)return <small>두 종목 이상 비교하면 일별 수익률 상관관계가 표시됩니다.</small>;
  const cells=items.flatMap((a,i)=>items.map((b,j)=>({...correlation(a.rows,b.rows),a:a.name,b:b.name,i,j})));
  const chosen=cells[detail]??cells[1];
  return <section className={s.panel}>
    <div className={s.head}>종목 상관관계<small>일간 수익률 · 최근 공통 구간 최대 60개</small></div>
    <div className={s.grid} style={{gridTemplateColumns:'minmax(0,1.4fr) repeat('+items.length+', minmax(0,1fr))'}}>
      <span/>{items.map((x,i)=><small key={i} style={{textAlign:'center'}}>{i+1}</small>)}
      {cells.map((v,k)=><div key={k} style={{display:'contents'}}>
        {!v.j&&<small>{v.i+1}. {v.a}</small>}
        <button className={s.cell} aria-label={v.a+' / '+v.b+' '+(v.value?.toFixed(2)??'산출 불가')} onClick={()=>set(k)} style={{
          background:v.value==null?'#ffffff08':'rgba('+(v.value>0?'229,105,102':'75,142,235')+','+(.08+.48*Math.abs(v.value))+')',
          borderColor:v===chosen?'#e4c386':'transparent'}}>{v.value==null?'—':v.value.toFixed(2)}</button>
      </div>)}
    </div>
    <div>{chosen.a} × {chosen.b} · {chosen.n}개 구간 · {chosen.value==null?'산출 불가':n(chosen.value,3,true)}</div>
    <small>같은 시작일과 종료일의 종가 수익률로 피어슨 계수를 계산합니다. 빨강은 양의 상관, 파랑은 음의 상관입니다. 표본 10개 미만이거나 변동이 없으면 제외합니다.</small>
  </section>
}

export function Distribution({values}:{values:(number|null)[]}){
  const bins=buckets(values),max=Math.max(...bins.map(x=>x.count),1);
  const total=values.filter(valid).length;
  return <section className={s.panel}>
    <div className={s.head}>전략 수익률 분포<small>평가 완료 {total}건 · 미평가 {values.length-total}건 제외</small></div>
    {total>0?<div className={s.steps}>{bins.map(({lo,hi,count})=><div key={hi} style={{display:'contents'}}>
      <span>{!valid(lo)?'−5 미만':!valid(hi)?'+5 이상':lo+' ~ '+hi}</span>
      <div className={s.track}><i style={{width:100*count/max+'%',background:hi<=0?'#69aaff':'#ef8179'}}/></div><b>{count}건</b></div>)}</div>:<small>평가된 개별 신호가 필요합니다.</small>}
    <small>현재 필터의 개별 신호 기준 · 단위 % · 구간 시작값 포함, 끝값 제외</small>
  </section>
}

export function FlowCalendar({rows}:{rows:StockFlowRow[]}){
  const months=[...new Set(rows.map(r=>r.date.slice(0,7)))].sort();
  const [selected,choose]=useState(''),[who,set]=useState('foreign'),[day,pick]=useState('');
  const month=months.includes(selected)?selected:months.at(-1);
  if(!month)return null;
  const key=stockInvestors.find(i=>i.key===who)!.key;
  const period=rows.filter(r=>r.date.startsWith(month));
  const map=new Map(period.map(r=>[Number(r.date.slice(-2)),r]));
  const current=period.find(r=>r.date===day)??period.at(-1)!;
  const peak=Math.max(.01,...period.map(r=>Math.abs(r.money[key]??0)));
  const offset=new Date(month+'-01T00:00:00Z').getUTCDay();
  const length=new Date(Date.UTC(+month.slice(0,4),+month.slice(-2),0)).getUTCDate();
  return <section className={s.panel}>
    <div className={s.head}>투자자별 수급 달력<div className={s.row}>
      <select value={month} aria-label="수급 월" onChange={e=>choose(e.target.value)}>{months.map(m=><option key={m}>{m}</option>)}</select>
      <select value={key} aria-label="달력 투자자" onChange={e=>set(e.target.value)}>{stockInvestors.map(i=><option key={i.key} value={i.key}>{i.label}</option>)}</select>
    </div></div>
    <div className={s.row}><b>{current.date}</b><span className={s.gold}>{current.money[key]==null?'미수집':n(current.money[key],2,true)+'억원'}</span><small>종가 {n(current.close)}원</small></div>
    <div className={s.grid} style={{gridTemplateColumns:'repeat(7,minmax(0,1fr))'}}>
      {[...'일월화수목금토'].map(d=><small key={d} style={{textAlign:'center'}}>{d}</small>)}
      {Array.from({length:offset},(_,i)=><span key={'e'+i}/>)}
      {Array.from({length},(_,i)=>{
        const row=map.get(i+1),v=row?.money[key],desc=v==null?'자료 없음':n(v,2,true)+'억원';
        return <button key={i} className={s.cell} style={{background:!valid(v)||!v?'#ffffff07':'rgba('+(v>0?'225,92,87':'70,139,236')+','+(.15+.6*Math.sqrt(Math.abs(v)/peak))+')',borderColor:row===current?'#f6d888':'transparent',gap:3}}
          disabled={!row} aria-label={month+'-'+(i+1)+' '+desc} title={desc} onClick={()=>row&&pick(row.date)}>{i+1}{valid(v)&&v!==0?(v>0?'+':'−'):''}</button>
      })}
    </div>
    <small>조회 범위 안의 일별 순매수 · 빨강 + / 파랑 − · 월간 최대 절댓값 {n(peak,2)}억원 기준 · 회색은 0 또는 자료 없음</small>
  </section>
}

type Period={display:string;period:string;operating:number|null;investing:number|null;financing:number|null};
export function CashRiver({rows}:{rows:Period[]}){
  const [period,set]=useState('');
  const row=rows.find(r=>r.period===period)??[...rows].sort((a,b)=>a.period.localeCompare(b.period)).at(-1);
  if(!row)return null;
  const links=cashLinks([row.operating,row.investing,row.financing]);
  const total=links?.[0].reduce((s,r)=>s+r.v,0)??0;
  const hues:Record<string,string>={'영업':'#72c6b0','투자':'#76a9eb','재무':'#bd9adf','순증가':'#e5bf7a','순감소':'#e5bf7a'};
  return <section className={s.panel}>
    <div className={s.head}>현금 유입과 사용<select aria-label="현금흐름 기준 기간" value={row.period} onChange={e=>set(e.target.value)}>{rows.map(r=><option value={r.period} key={r.period}>{r.display}</option>)}</select></div>
    {links&&total>0?<><div className={s.axis}><span>유입 · 순감소 보전</span><span>단위 억원</span><span>유출 · 순증가</span></div>
    <svg width="100%" height="170" viewBox="0 0 500 170" preserveAspectRatio="none" role="img" aria-label="활동별 순현금 유입과 사용 규모에 비례하는 흐름">
      {links.map((side,j)=>side.map((r,i)=>{
        const gap=13,h=Math.abs(r.v)/total*126,base=side.slice(0,i).reduce((s,t)=>s+Math.abs(t.v)/total*126,0);
        const mid=22+base,edge=mid+(i-(side.length-1)/2)*gap;
        return <g key={r.name} transform={j?'translate(500 0) scale(-1 1)':undefined}>
          <title>{r.name+' '+n(Math.abs(r.v)/1e8,2)+'억원'}</title>
          <path d={'M5 '+edge+' C130 '+edge+' 120 '+mid+' 250 '+mid+'v'+h+' C120 '+(mid+h)+' 130 '+(edge+h)+' 5 '+(edge+h)+'Z'} fill={hues[r.name]} opacity={.53}/>
          <rect y={edge} width="6" height={h} fill={hues[r.name]}/>
        </g>
      }))}
      <rect x={247} width="6" y="22" height="126" fill="#beb39e"/>
    </svg>
    <div className={s.grid} style={{gridTemplateColumns:'1fr 1fr'}}>{links.map((side,j)=><div key={j} style={{textAlign:j?'right':'left'}}>{side.map(r=><div key={r.name} style={{color:hues[r.name]}}>{r.name} {n(Math.abs(r.v)/1e8,2)}</div>)}</div>)}</div>
    <small>폭은 활동별 순현금의 절댓값에 비례합니다. 세 활동의 합계를 순증감으로 표시하며 환율 효과 등은 제외합니다. 개별 자금의 실제 사용처를 추적한 값은 아닙니다.</small></>:<small>{links?'세 활동의 순현금이 모두 0입니다.':'세 활동의 금액을 모두 확인할 수 있는 기간을 선택하세요.'}</small>}
  </section>
}
