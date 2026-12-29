import {useMemo,useState} from 'react';
import {lens} from '@/lib/stock-lens';
import type {StockFlowRow} from '@/lib/stock-flow-model';
const won=(x:number)=>Math.round(x).toLocaleString('ko-KR');
export function StockLens({rows}:{rows:StockFlowRow[]}){
 const {buyers,days,bins,total}=useMemo(()=>lens(rows),[rows]);
 const [focus,select]=useState<number|null>(null);
 const last=days[focus??days.length-1]??days.at(-1)!;
 const peak=Math.max(...bins.map(b=>b.volume));
 return <section className="bt-lens">
 <div className="bt-buyers"><strong>수급 구간 분석</strong>{buyers.map((b,i)=><span key={b.key}>{i?'기관':'외인'} <b>{b.streak==null?'미수집':b.streak?b.streak+'일 순매수':'연속 없음'}</b> · 추정 단가 {b.price?won(b.price)+'원':'—'}</span>)}</div>
 <div className="bt-strip">
 {(['both','gap'] as const).map(key=><div key={key}><span>{key==='both'?'동시 매수':'주가 괴리'}</span><svg viewBox={'0 0 '+days.length+' 1'} preserveAspectRatio="none" aria-hidden="true">
 {days.map((day,i)=><rect key={day.date} x={i} width={.95} height="1" opacity={focus==null||i===focus?1:.6} fill={day[key]==null?'#121720':!day[key]?'#303743':key==='both'?'#e7c482':day.gap===1?'#ff7e78':'#69a7ec'}/>)}</svg></div>)}
 <input type="range" min="0" max={days.length-1} value={focus??days.length-1} onChange={e=>select(+e.target.value)} aria-label="분석 날짜" aria-valuetext={last.date}/>
 <p>{last.date} · {last.both==null?'수급 미수집':last.both?'동시 순매수':'동시 매수 없음'} · {last.gap==null?'괴리 비교 불가':last.gap===1?'주가 하락 / 합산 순매수':last.gap===-1?'주가 상승 / 합산 순매도':'괴리 없음'}</p>
 </div>
 <details><summary>추정 매물대 · 산출 기준</summary>
 <p>선택 기간 내 외인·기관 순매수 수량 기준입니다. 금색은 동시 순매수, 빨강은 종가 하락 중 합산 순매수, 파랑은 상승 중 합산 순매도입니다. 미수집일은 연속 일수에서 끊습니다.</p>
 <p>추정 단가는 순매수일 종가를 순매수 수량으로 가중한 평균입니다. 실제 보유 원가와 다릅니다. 매물대는 각 일봉의 거래량을 저가~고가에 균등 배분한 추정치입니다.</p>
 {total?bins.map(b=><div className="bt-bin" key={b.lo}><span>{won(b.lo)}–{won(b.hi)}원</span><i><b style={{width:100*b.volume/peak+'%'}}/></i>{(100*b.volume/total).toFixed(1)}%</div>):<p>거래량 자료 없음</p>}
 </details></section>
}