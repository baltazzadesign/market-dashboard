'use client';
import {useState,useEffect,useRef} from 'react';
import {performance as stats,finite,type Recap} from '@/lib/annual';
import {sheetPDF} from '@/lib/report-pdf';
import s from './year.module.css';
const fmt=(x:number|null,unit='%',digits=2)=>finite(x)?(x>0?'+':'')+x.toLocaleString('ko-KR',{minimumFractionDigits:digits,maximumFractionDigits:digits})+unit:'—';
const pct=(x:number|null)=>finite(x)?x.toFixed(1)+'%':'—';
const color=(x:number|null)=>!x?'#c1c9d4':x>0?'#ff9086':'#88baff';
const kst=()=>new Date(Date.now()+32400000).getUTCFullYear();
function Trend({days}:{days:Recap['summary']['days']}){
 if(days.length<2)return null;
 const tracks=(['k','q'] as const).map(key=>days.map(day=>100*(day[key]/days[0][key]-1)));
 const lo=Math.min(0,...tracks.flat()),hi=Math.max(0,...tracks.flat()),y=(v:number)=>9+108*(hi-v)/(hi-lo||1);
 return <figure className={s.trend}>
 <figcaption>첫 관측 종가 대비 누적 수익률</figcaption>
 <div>{tracks.map((a,i)=><span key={i} style={{color:i?'#8cc3fc':'#e7c88a'}}>{i?'KOSDAQ':'KOSPI'} {fmt(a[a.length-1])}</span>)}</div>
 <svg viewBox="0 0 660 126" preserveAspectRatio="none" width="100%" height="126" role="img" aria-label="첫 관측일 0% 기준 누적 등락률. 미수집 구간은 연결하지 않습니다.">
 {[0,hi,lo].map((v,i)=><line key={i} x1="0" x2="660" y1={y(v)} y2={y(v)} stroke={i?'#8191a532':'#8191a599'} strokeDasharray="4 4"/>)}
 {tracks.map((a,i)=><path key={i} stroke={i?'#8cc3fc':'#e7c88a'} strokeWidth="1.9" vectorEffect="non-scaling-stroke" fill="none" d={a.map((v,j)=>(j&&days[j].continuous?'L':'M')+(j*660/(days.length-1)).toFixed(2)+' '+y(v).toFixed(2)).join(' ')}/>)}
 </svg><div><span>{days[0].d}</span><span>관측일 순서</span><span>{days[days.length-1].d}</span></div></figure>
}
function MonthBars({months,index,pick}:{months:Recap['months'];index:'k'|'q';pick:(m:number)=>void}){
 const peak=Math.max(1,...months.flatMap(m=>[Math.abs(m.f??0),Math.abs(m.i??0)]));
 const price=Math.max(1,...months.map(m=>Math.abs(m[index]??0)));
 function bar(x:number|null,max:number,ink:string,unit:string){
  const size=Math.abs(x??0)*50/max;
  return <span><i><em style={{background:ink,left:(x&&x<0?50-size:50)+'%',width:size+'%'}}/></i>{fmt(x,unit,unit?2:0)}</span>
 }
 return <section className="bt-bars"><h2>월별 수익률과 누적 순매수</h2>
 <p>가운데가 0입니다. 좌측은 하락·순매도, 우측은 상승·순매수입니다. 금액 단위는 억원입니다.</p>
 <div><b>월</b><b>{index==='k'?'KOSPI':'KOSDAQ'}</b><b>외국인</b><b>기관</b></div>
 {months.map((m,i)=><button key={m.prefix} onClick={()=>pick(i+1)} title={'유효 수급 '+m.flowDays+'일'}><b>{i+1}</b>
 {bar(m[index],price,color(m[index]),'%')}{bar(m.f,peak,'#78adfa','')}{bar(m.i,peak,'#f78e80','')}</button>)}
 </section>
}
export default function RecapPage(){
 const [year,setYear]=useState(0),[data,set]=useState<Recap|null>(null),[err,error]=useState(''),[retry,again]=useState(0);
 const [month,pick]=useState(0);
 const [index,choose]=useState<'k'|'q'>('k'),[cost,fee]=useState(0),[filter,rule]=useState('전체'),[busy,working]=useState(false),[notice,msg]=useState('');
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>setYear(kst()),[]);
 useEffect(()=>{
 if(!year)return;
 const ctrl=new AbortController();
 set(null);pick(0);error('');rule('전체');msg('');
 fetch('/api/recap?year='+year,{signal:ctrl.signal,cache:'no-store'}).then(async r=>{
 if(!r.ok)throw Error(r.status===401?'로그인 후 확인해 주세요.':'자료를 불러오지 못했습니다.');
 const result=await r.json();if(!ctrl.signal.aborted)set(result);
 }).catch(e=>{if(!ctrl.signal.aborted)error(e.message)});
 return ()=>ctrl.abort();
 },[year,retry]);
 async function save(pdf:boolean){
 if(!ref.current||busy)return;
 working(true);msg('');
 try{
 const {toCanvas}=await import('html-to-image');
 await document.fonts.ready;
 const canvas=await toCanvas(ref.current,{pixelRatio:2,backgroundColor:'#10151d',skipFonts:true,filter:node=>!(node instanceof HTMLElement&&node.dataset.skip==='yes')});
 const image=await new Promise<Blob>((ok,no)=>canvas.toBlob(x=>x?ok(x):no(),pdf?'image/jpeg':'image/png',.96));
 const link=document.createElement('a');
 link.href=URL.createObjectURL(pdf?sheetPDF(image,canvas.width,canvas.height):image);
 link.download='BALTA-'+year+'-'+index+'.'+(pdf?'pdf':'png');link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 }catch{msg('저장하지 못했습니다. 다시 시도해 주세요.')}finally{working(false)}
 }
 const r=data?.summary;
 const signals=data?.signals??[];
 const reasons=[...new Set(signals.flatMap(x=>x.conditions?.reasons??[]))];
 const selected=signals.filter(x=>filter==='전체'||(filter==='강도 120 이상'?(x.conditions?.f?.strength??0)>=120:filter==='Pulse 65 이상'?(x.conditions?.market?.score??0)>=65:x.conditions?.reasons?.includes(filter)));
 return <main className={s.page}><div className={s.wrap}>
 <nav><a href="/history">← 시장 캘린더</a><div><select aria-label="결산 연도" value={year} onChange={e=>setYear(+e.target.value)}>{year>0&&Array.from({length:kst()-2025},(_,j)=><option key={j}>{kst()-j}</option>)}</select>
 {['PNG','PDF'].map(x=><button key={x} disabled={busy||!r?.n} onClick={()=>save(x==='PDF')}>{x} 저장</button>)}</div></nav>
 {notice&&<p role="alert">{notice}</p>}
 {err?<p role="alert">{err} <button onClick={()=>again(retry+1)}>재시도</button></p>:!data||!r?<p role="status">거래일과 마감 기록을 대조하고 있습니다…</p>:<>
 <div className={s.sheet} ref={ref}>
 <small>BALTA TOOL　 /　 MARKET RECAP</small><h1>{year} 시장 결산</h1>
 <p>{r.n?r.from+' — '+r.to:'마감 자료 대기'}　·　정규장 15:30 관측 {r.n} / {r.total}일</p>
 {!!data.missing.length&&<p className={s.gold}>미수집 {data.missing.length}일 제외 · 수익률은 확인 가능한 기간 기준입니다.</p>}
 <div className={s.cards}>{([['KOSPI',r.k,'%'],['KOSDAQ',r.q,'%'],['외국인',r.f,'억'],['기관',r.i,'억']] as const).map(([title,val,u])=><div key={title}>{title}<b style={{color:color(val)}}>{fmt(val,u,u==='%'?2:0)}</b></div>)}</div>
 <p>수급 유효 {r.flowDays}일 합계 · 평균 상승 종목 비율 {pct(r.breadth)}</p>
 <Trend days={r.days}/>
 <div className={s.row}><h2>월별 수익률　{index==='k'?'KOSPI':'KOSDAQ'}</h2><div data-skip="yes">{(['k','q'] as const).map(v=><button key={v} aria-pressed={index===v} onClick={()=>choose(v)}>{v==='k'?'코스피':'코스닥'}</button>)}</div></div>
 <div className={s.grid}>{data.months.map((m,j)=>{
 const x=m[index];return <button type="button" key={m.prefix} onClick={()=>pick(j+1)} aria-pressed={month===j+1} style={{background:finite(x)?'rgba('+(x>=0?'210,78,66':'51,112,200')+','+(.12+Math.min(.42,Math.abs(x)/24))+')':'#171f2a'}}>
 {j+1}월 <b style={{color:color(x)}}>{fmt(x)}</b><span>{m.total?m.n+'/'+m.total+'일':'집계 전'}</span></button>})}</div>
 <p>첫 관측일 전일 종가 대비 마지막 종가 · 전일 기준이 없으면 첫 관측 종가부터 계산 · — 산출 불가</p>
 <div className={s.cards}>{[data.best,data.worst].map((x,i)=><div key={i}>코스피 {i?'최저':'최고'} 등락일<b style={{color:color(x?.kp??null)}}>{fmt(x?.kp??null)}</b>{x?.d??'—'}</div>)}</div>
 <h2>외국인 매수 상위권 등장 일수</h2><p>순매수 순위 {data.rankDays}일 기준</p>
 <ol className={s.leaders}>{data.leaders.map((x,j)=><li key={x.code}><span>{j+1}</span><strong>{x.label}</strong><i><em style={{width:100*x.n/Math.max(1,data.rankDays)+'%'}}/></i><span>{x.n}일</span></li>)}</ol>
 <h2>AI 종목 연구소</h2>
 <div className={s.lab}><div className={s.columns}><span>전략 · 평가일</span><span>표본</span><span>승률</span><span>평균</span></div>{data.lab.map(x=><div key={x.strategy+x.horizon}><span>{x.strategy==='FLOW_ACCEL_V1'?'수급 가속':x.strategy==='FLOW_V1'?'수급':x.strategy} · D+{x.horizon}</span><span>{x.n}건</span><span>{pct(x.win)}</span><strong style={{color:color(x.avg)}}>{fmt(x.avg)}</strong></div>)}</div>
 <p>{data.lab.length?'표본 수 · 승률 · 평균 수익률 순서 / 진입일 시가 → 평가일 종가, 비용 제외':'평가 자료 없음'} · 모의 성과</p>
 </div>
 <MonthBars months={data.months} index={index} pick={pick}/>
 <section><h2>일별 수익률 · {month||Number(r.to?.slice(5,7))||1}월</h2><p>위에서 월을 선택하세요. 각 칸은 관측일과 {index==='k'?'코스피':'코스닥'}의 일간 등락률입니다.</p>
 <div className={s.daily}>{data.months[(month||Number(r.to?.slice(5,7))||1)-1].days.map(d=>{const x=index==='k'?d.kp:d.qp;return <div key={d.d} style={{background:finite(x)?'rgba('+(x>0?'210,78,66':'51,112,200')+','+(.1+Math.min(.5,Math.abs(x)/6))+')':'#171f2a'}}>{d.d.slice(-2)}일<br/>{fmt(x)}</div>})}</div>
 {!data.months[(month||Number(r.to?.slice(5,7))||1)-1].n&&<p>수집된 마감 자료가 없습니다.</p>}</section>
 <details><summary>마감 자료 누락일 {data.missing.length}일</summary><p>{data.missing.join(' · ')||'집계 대상 중 누락 없음'}</p></details>
 <section><h2>업종별 거래대금 비중 변화</h2>
 <p>코스피 업종 표본 · 최근 5개 관측일과 직전 5개 관측일의 평균 비중 차이입니다. 실제 순매수나 업종 간 송금액을 뜻하지 않습니다.</p>
 {data.rotation.length?<><p>{data.sectorDates[0]} ~ {data.sectorDates[4]}　→　{data.sectorDates[5]} ~ {data.sectorDates[9]}</p>
 {data.rotation.map(x=><div className={s.bar} key={x.label}><span>{x.label}</span><div><i style={{background:color(x.delta),left:x.delta<0?'auto':'50%',right:x.delta<0?'50%':'auto',width:48*Math.abs(x.delta)/Math.max(.001,...data.rotation.map(a=>Math.abs(a.delta)))+'%'}}/></div><span>{pct(x.before)} → {pct(x.after)}</span><strong style={{color:color(x.delta)}}>{fmt(x.delta,'%p')}</strong></div>)}</>:<p>공통 업종 자료 10일 필요</p>}</section>
 <section><h2>유사 거래일　·　{r.to??'대기'}</h2><p>코스피·코스닥 등락률 1%p와 상승 종목 비율 10%p를 같은 거리로 계산한 연내 가까운 5일입니다. 이후 5거래일이 모두 확인된 과거 사례만 비교합니다.</p>
 <div className={s.matches}>{data.matches.map(x=><article key={x.d}><strong>{x.d}</strong><p>코스피 {fmt(x.kp)} · 코스닥 {fmt(x.qp)} · 상승 {pct(x.breadth)}</p>
 <div>{x.next.map((v,i)=><span key={i}>+{[1,3,5][i]}일 <b style={{color:color(v)}}>{fmt(v)}</b></span>)}</div></article>)}</div>
 <div className={s.scroll}><table><thead><tr>{['거래일','코스피','코스닥','상승 비율','+1일','+3일','+5일'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{data.matches.map(x=><tr key={x.d}><td>{x.d}</td><td>{fmt(x.kp)}</td><td>{fmt(x.qp)}</td><td>{pct(x.breadth)}</td>{x.next.map((v,j)=><td style={{color:color(v)}} key={j}>{fmt(v)}</td>)}</tr>)}</tbody></table></div>
 <p>{data.matches.length?'이후 수익률은 해당일 코스피 종가 기준이며 예측값이 아닙니다.':'비교할 자료가 부족합니다.'}</p></section>
 <section id="signals"><h2>내 AI 매매 신호 검증</h2>
 <p>신호 기준가 대비 해당 분봉 종가를 비교합니다. 장 마감 이후 목표와 미수집 가격은 승률에서 제외합니다. {data.limited?'최근 1,000건 기준':''}</p>
 <div className={s.row}><label>조건 <select value={filter} onChange={e=>rule(e.target.value)}>{['전체','강도 120 이상','Pulse 65 이상',...reasons].map(x=><option key={x}>{x}</option>)}</select></label>
 <label>왕복 비용 <input type="number" min="0" max="10" step=".01" value={cost} onChange={e=>fee(Math.min(10,Math.max(0,+e.target.value)))}/>%</label></div>
 {data.signalError?<p>신호 조회 실패</p>:!selected.length?<p>해당 신호 0건 · 승률 미검증</p>:<table><thead><tr><th>평가</th><th>완료 / 대상</th><th>승률</th><th>평균</th></tr></thead><tbody>{stats(selected,cost).map(x=><tr key={x.h}><td>{x.h}분</td><td>{x.n} / {x.due}</td><td>{pct(x.win)}</td><td>{fmt(x.avg)}</td></tr>)}</tbody></table>}</section>
 </>}
 </div></main>
}
