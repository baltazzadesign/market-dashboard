"use client";

import {evaluationState} from '@/lib/balta-display';
import WorkspaceHeading from './WorkspaceHeading';
import Link from 'next/link';
import { MotionValue } from './LiveEffects';
import ResearchRadar, { ObservationCount } from './ResearchRadar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  aiStrategies,cohortPerformance,dailyPerformance,latestRunForPhase,
  makeOutcomeMap,outcomeKey,signalDays,type AiHorizon,type AiResearchPayload,type AiRun,type AiStrategy
} from '@/lib/balta-ai-dashboard';
import { matchedOutcomes,excessSummary,excessDaily,validBenchmarks,benchmarkKey } from '@/lib/balta-ai-benchmark';
import AiResearchInsights from './AiResearchInsights';
import AiResearchSimulator from './AiResearchSimulator';
import AiResearchDefensiveStudy from './AiResearchDefensiveStudy';
import AiResearchPortfolio from './AiResearchPortfolio';
import styles from './AiResearchWorkspace.module.css';

const periods=[7,30,60,90] as const;
const horizons:[AiHorizon,string][]=[[0,'당일 종가'],[1,'1거래일'],[3,'3거래일'],[5,'5거래일']];
const strategies:({value:'all'|AiStrategy;label:string})[]=[
  {value:'all',label:'전체 전략'},{value:'FLOW_V1',label:'동반 순매수'},{value:'FLOW_ACCEL_V1',label:'순매수 가속'},{value:'FLOW_PERSIST_V1',label:'5일 지속·상대 강도'},{value:'FLOW_LIQUID_V1',label:'거래대금 보정'},{value:'FLOW_CASH_V1',label:'수급 + 현금흐름'}
];
const strategyLabel=(value:string)=>value==='FLOW_V1'?'동반 순매수':value==='FLOW_ACCEL_V1'?'순매수 가속':value==='FLOW_PERSIST_V1'?'5일 지속·상대 강도':value==='FLOW_LIQUID_V1'?'거래대금 보정':value==='FLOW_CASH_V1'?'수급 + 현금흐름':value;
const nf=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:1});
function fixed(v:number|null,digits=2){
  return v===null||!Number.isFinite(v)?'—':v.toLocaleString('ko-KR',{minimumFractionDigits:digits,maximumFractionDigits:digits});
}
function pct(value:number|null,plus=true){
  return value===null?'—':(plus&&value>0?'+':'')+fixed(value)+'%';
}
const tone=(v:number|null)=>v===null?styles.unverified:v>0?styles.positive:v<0?styles.negative:'';
const runLabel=(run:AiRun|null)=>!run?'실행 기록 없음':run.result==='complete'?'실행 완료':run.result==='incomplete'?'일부 미완료':'실행 건너뜀';
function runInfo(run:AiRun|null){
  if(!run)return '예약 실행 후 기록이 표시됩니다.';
  const time=new Date(run.executed_at);
  const stamp=Number.isFinite(time.getTime())?time.toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}):run.trade_date;
  return stamp+' · '+run.trade_date+' 기준';
}

export default function AiResearchWorkspace(){
  const [panel,setPanel]=useState('선정 종목');
  const [fullTable,setFullTable]=useState(false);
  const [days,setDays]=useState<(typeof periods)[number]>(30);
  const [horizon,setHorizon]=useState<AiHorizon>(1);
  const [strategy,setStrategy]=useState<'all'|AiStrategy>('all');
  const [requestedDate,setRequestedDate]=useState('');
  const [refresh,setRefresh]=useState(0);
  const refreshResearch = useCallback(() => setRefresh(value => value+1), []);
  const [data,setData]=useState<AiResearchPayload|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');

  useEffect(()=>{
    const ctrl=new AbortController();
    setLoading(true);setError('');
    fetch('/api/ai-research?days='+days,{cache:'no-store',signal:ctrl.signal})
      .then(async r=>{
        const payload:unknown=await r.json();
        if(!r.ok)throw new Error(typeof payload==='object'&&payload!==null&&'error' in payload&&typeof payload.error==='string'?payload.error:'연구 기록을 불러오지 못했습니다.');
        return payload as AiResearchPayload;
      })
      .then(result=>{
        if(!Array.isArray(result.signals)||!Array.isArray(result.outcomes)||!Array.isArray(result.runs))
          throw new Error('연구 기록 형식이 올바르지 않습니다.');
        if (!ctrl.signal.aborted) setData(result);
      })
      .catch(e=>{if(!ctrl.signal.aborted)setError(e instanceof Error?e.message:'연구 기록 조회 실패');})
      .finally(()=>{if(!ctrl.signal.aborted)setLoading(false);});
    return ()=>ctrl.abort();
  },[days,refresh]);

  const signals=useMemo(()=>data?.signals??[],[data]);
  const outcomes=useMemo(()=>data?.outcomes??[],[data]);
  const benchmarks=useMemo(()=>data?.benchmarks??[],[data]);
  const runs=useMemo(()=>data?.runs??[],[data]);
  const dates=useMemo(()=>signalDays(signals),[signals]);
  const selectedDate=dates.includes(requestedDate)?requestedDate:dates[0]??'';
  const selected=useMemo(()=>signals.filter(s=>s.trade_date===selectedDate&&(strategy==='all'||s.strategy===strategy)),[signals,selectedDate,strategy]);
  const allFiltered=useMemo(()=>strategy==='all'?signals:signals.filter(s=>s.strategy===strategy),[signals,strategy]);
  const stats=useMemo(()=>cohortPerformance(allFiltered,outcomes,horizon),[allFiltered,outcomes,horizon]);
  const chartData=useMemo(()=>dailyPerformance(signals,outcomes,horizon).map(x=>({
    ...x,date:x.date.slice(5),
    baseline:x.baseline===null?null:Number(x.baseline.toFixed(2)),
    acceleration:x.acceleration===null?null:Number(x.acceleration.toFixed(2)),
    persistence:x.persistence===null?null:Number(x.persistence.toFixed(2)),
    liquidity:x.liquidity===null?null:Number(x.liquidity.toFixed(2)),
    cash:x.cash===null?null:Number(x.cash.toFixed(2))
  })),[signals,outcomes,horizon]);
  const outcomeMap=useMemo(()=>makeOutcomeMap(outcomes),[outcomes]);
  const benchmarkMap=useMemo(()=>validBenchmarks(benchmarks),[benchmarks]);
  const matched=useMemo(()=>matchedOutcomes(allFiltered,outcomes,benchmarks,horizon),[allFiltered,outcomes,benchmarks,horizon]);
  const alpha=useMemo(()=>excessSummary(matched),[matched]);
  const alphaChart=useMemo(()=>excessDaily(matched).map(v=>({
    date:v.date.slice(5),stock:v.stock===null?null:Number(v.stock.toFixed(3)),
    market:v.market===null?null:Number(v.market.toFixed(3)),
    excess:v.excess===null?null:Number(v.excess.toFixed(3))
  })),[matched]);
  const morning=useMemo(()=>latestRunForPhase(runs,'morning'),[runs]);
  const close=useMemo(()=>latestRunForPhase(runs,'close'),[runs]);
  const evaluation=useMemo(()=>[0,1,3,5].map(h=>({
    h,...evaluationState(selectedDate||'2000-01-03',h,new Date(data?.serverNow || 0),data?.additionalHolidays??[],runs)
  })),[selectedDate,data,runs]);
  const candidateCount=allFiltered.reduce((sum,s)=>sum+s.picks.length,0);
  const hasChart=chartData.some(x=>x.baseline!==null||x.acceleration!==null||x.cash!==null||x.persistence!==null||x.liquidity!==null);

  return <main className={'terminal-detail-page bt-lab '+styles.workspace} id="main-content">
    <WorkspaceHeading title="AI 종목 연구소" description="선정일별 후보와 모의 성과를 비교합니다.">
      <div className={styles.heroActions}>
        <span className={styles.labFlag}><span className={styles.dot}/>실거래 없음 · 연구 중</span>
        <button className={styles.refresh} onClick={()=>setRefresh(v=>v+1)} disabled={loading}>{loading?'조회 중…':'새로고침 ↻'}</button>
      </div>
    </WorkspaceHeading>

    <nav className="bt-lab-nav" aria-label="연구소 메뉴">
      {(['선정 종목','전략 성과','백테스트','위험관리','시스템'] as const).map(tab=>
        <button key={tab} aria-pressed={panel===tab} onClick={()=>setPanel(tab)}>{tab}</button>)}
    </nav>
    <div className={styles.controls}>
      <div className={styles.buttonGroup} aria-label="조회 기간">
        {periods.map(v=><button key={v} aria-pressed={days===v} className={days===v?styles.active:''} onClick={()=>setDays(v)}>{v}일</button>)}
      </div>
      <div className={styles.buttonGroup} aria-label="검증 기간">
        {horizons.map(([value,label])=><button key={value} aria-pressed={horizon===value} className={horizon===value?styles.active:''} onClick={()=>setHorizon(value)}>{label}</button>)}
      </div>
      <label className={styles.selectLabel}>전략 <select value={strategy} onChange={e=>setStrategy(e.target.value as 'all'|AiStrategy)}>
        {strategies.map(v=><option value={v.value} key={v.value}>{v.label}</option>)}
      </select></label>
    </div>

    {error&&<div className={styles.error} role="alert"><strong>데이터 조회 실패</strong><span>{error}</span><button onClick={()=>setRefresh(v=>v+1)}>다시 시도</button></div>}
    {loading&&<div className={styles.loading+' chart-skeleton'} role="status">발타 리서치 데이터를 불러오는 중입니다…</div>}
    {!loading&&!error&&!signals.length&&<div className={styles.emptyMain} role="status">
      <span className={styles.emptyGlyph}>◎</span>
      <strong>아직 저장된 AI 매수 후보가 없습니다.</strong>
    </div>}

    {panel==='선정 종목'&&!loading&&!error&&(
      <section className={styles.panel+' bt-candidates'} data-full={fullTable}>
        <div className={styles.panelHead}>
          <div><h2>선정 종목 및 사후 검증</h2><p>선정일의 당시 수급 근거와 0·1·3·5거래일별 결과를 분리 표시합니다.</p></div>
          <label className={styles.selectLabel}>선정일 <select value={selectedDate} disabled={!dates.length} onChange={e=>setRequestedDate(e.target.value)}>
            {!dates.length&&<option value="">데이터 없음</option>}
            {dates.map(d=><option key={d} value={d}>{d}</option>)}
          </select></label>
        </div>
        <div className="bt-candidate-switch">
          <span>{selected.reduce((count,row)=>count+row.picks.length,0)}건 · {horizon?horizon+'거래일':'당일 종가'} 검증</span>
          <button className="button small" aria-pressed={fullTable} onClick={()=>setFullTable(v=>!v)}>{fullTable?'요약 보기':'전체 열 보기'}</button>
        </div>
        <div className={styles.tableScroll}>
          <table className={styles.table}><thead><tr>
            <th>전략·순위</th><th>종목</th><th>외국인</th><th>기관</th><th>평가 점수</th>{evaluation.map(({h})=><th key={h} data-return={h===horizon} className={h===horizon?styles.focusColumn:undefined}>{h?h+'일':'당일'}</th>)}<th>시장 초과</th>
          </tr></thead><tbody>
            {selected.flatMap(s=>s.picks.map((p,i)=>{
              const result=(h:number)=>outcomeMap.get(outcomeKey(s.trade_date,s.strategy,p.code,h))?.return_pct??null;
              const stock=outcomeMap.get(outcomeKey(s.trade_date,s.strategy,p.code,horizon));
              const index=benchmarkMap.get(benchmarkKey(s.trade_date,p.market,horizon));
              const excess=stock&&index&&stock.entry_date===index.entry_date&&stock.exit_date===index.exit_date?
                stock.return_pct-index.return_pct:null;
              return <tr key={[s.trade_date,s.strategy,p.code].join(':')}>
                <td><small className={styles.strategy}>{strategyLabel(s.strategy)}</small><br/>#{i+1}</td>
                <td><Link data-stock-code={p.code} href={'/stock-flow?code='+encodeURIComponent(p.code)} className={styles.stockName}>{p.name}</Link><small className={styles.code}>{p.code} · {p.market.toUpperCase()}</small>{p.cash_score!==undefined&&<small className={styles.code}>현금흐름 {p.cash_score}/100 · {p.cash_year}년 {p.cash_basis} · 영업CF {fixed(p.cash_operating_eok??null,1)}억 · FCF {fixed(p.cash_fcf_eok??null,1)}억 · {p.cash_momentum==='improving'?'개선 중':'현금창출'}</small>}{p.net_to_turnover_pct!==undefined&&<small className={styles.code}>순매수/20일 거래대금 {fixed(p.net_to_turnover_pct,2)}% · 시총 {fixed(p.market_cap_eok??null,0)}억원</small>}{p.positive_sessions_5!==undefined&&<small className={styles.code}>동반매수 {p.positive_sessions_5}/5일 · 상대 {fixed(p.relative_flow_ratio??null,2)}배</small>}</td>
                <td className={styles.foreign}>{fixed(p.foreign,1)}</td>
                <td className={styles.institution}>{fixed(p.institution,1)}</td>
                <td>{fixed(p.score,1)}</td>
                {evaluation.map(({h,label,why})=><td key={h} data-return={h===horizon} className={[tone(result(h)),h===horizon?styles.focusColumn:''].join(' ')}>
                  {result(h)===null?<span title={why} aria-label={why}>{label}</span>:pct(result(h))}
                </td>)}
                <td className={tone(excess)}>{excess===null?'—':(excess>0?'+':'')+fixed(excess)+'%p'}</td>
              </tr>;
            }))}{!selected.some(s=>s.picks.length)&&<tr><td colSpan={10} className={styles.noRows}>선택한 날짜와 전략에 저장된 후보가 없습니다.</td></tr>}
          </tbody></table>
        </div>
        <div className={styles.tableNote}>{evaluation.filter(({h})=>selected.some(s=>s.picks.some(p=>!outcomeMap.has(outcomeKey(s.trade_date,s.strategy,p.code,h))))).map(({h,why})=><div key={h}>{h?h+'일':'당일'} · {why}</div>)}외국인·기관 순매수는 억원, 지속·상대 강도 점수는 무차원입니다. 5일 지속 전략은 종목 자체 5일 순매수로 정규화합니다. 거래대금 보정 전략은 사전 선정된 일부 종목만 KIS 20일 거래대금·조회 시점 시총으로 검증하며 전체 시장 스크리닝이 아닙니다. 수익률은 저장된 KIS 수정주가 기반 모의 평가이며, 대기·미확인·미평가 건은 성과 집계에서 제외합니다. 시장 초과는 위에서 선택한 보유 기간에 대한 값입니다.</div>
      </section>
    )}
    {panel==='전략 성과'&&<>
    <div className={styles.metricGrid} aria-label="연구 성과 지표">
      <div className={styles.metric}><span>수집된 후보 관측</span><strong><MotionValue scope={String(days)+strategy} value={error||loading?'—':nf.format(candidateCount)}/><small>건</small></strong><p>전략별 선택 종목의 누적 관측 건수 · {dates.length}거래일</p></div>
      <div className={styles.metric}><span>검증 완료</span><strong><ObservationCount scope={(data?.lookbackDays??days)+strategy+horizon} value={error||!data?null:stats.observations}/><small>건</small></strong><p>선택한 기간·전략·보유 기간의 평가 수</p></div>
      <div className={styles.metric}><span>평균 모의 수익률</span><strong className={tone(stats.mean)}>{error||loading?'—':pct(stats.mean)}</strong><p>당일 시가 진입 가정 · 비용 및 슬리피지 미반영</p></div>
      <div className={styles.metric}><span>관측 승률</span><strong>{error||loading?'—':stats.winRate===null?'—':fixed(stats.winRate,1)+'%'}</strong><p>수익률 0% 초과 비율 · 검증 표본 기준</p></div>
    </div>

    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <div><h2>전략별 일일 성과 비교</h2><p>선정일별 동일 보유 기간의 종목 평균 수익률 · 누적 복리수익률이 아닙니다.</p></div>
        <span className={styles.panelMeta}>선택 기간: {horizons.find(x=>x[0]===horizon)?.[1]}</span>
      </div>
      <div className={styles.chart}>
        {!hasChart||error||loading?<div className={styles.chartEmpty}>아직 이 기간의 검증 완료 성과가 없습니다.</div>:
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{top:22,right:24,left:2,bottom:3}}>
              <CartesianGrid vertical={false} stroke="#2c332c" strokeDasharray="2 5"/>
              <XAxis dataKey="date" stroke="#9ca697" fontSize={11} tickLine={false} axisLine={false} minTickGap={18}/>
              <YAxis stroke="#9ca697" fontSize={11} tickLine={false} axisLine={false} width={54} tickFormatter={v=>v+'%'}/>
              <Tooltip contentStyle={{background:'#101610',color:'#f0e3c1',border:'1px solid #5a4b31',borderRadius:7}}
                labelStyle={{color:'#e6c585'}} formatter={(value,name)=>{
                  const v=typeof value==='number'?value:Number(value);
                  return [Number.isFinite(v)?pct(v):'—',String(name)];
                }}/>
              <ReferenceLine y={0} stroke="#665d4a" strokeDasharray="3 5"/>
              <Line isAnimationActive={false} name="동반 순매수" type="monotone" dataKey="baseline" stroke="#d6b36c" strokeWidth={2} connectNulls={false} dot={{r:2}} activeDot={{r:5}}/>
              <Line isAnimationActive={false} name="순매수 가속" type="monotone" dataKey="acceleration" stroke="#76bdac" strokeWidth={2} connectNulls={false} dot={{r:2}} activeDot={{r:5}}/>
              <Line isAnimationActive={false} name="5일 지속·상대 강도" type="monotone" dataKey="persistence" stroke="#a9a4ff" strokeWidth={2} connectNulls={false} dot={{r:2}} activeDot={{r:5}}/>
              <Line isAnimationActive={false} name="거래대금 보정" type="monotone" dataKey="liquidity" stroke="#f0b278" strokeWidth={2} connectNulls={false} dot={{r:2}} activeDot={{r:5}}/>
              <Line isAnimationActive={false} name="수급 + 현금흐름" type="monotone" dataKey="cash" stroke="#b0dc9b" strokeWidth={2} connectNulls={false} dot={{r:2}} activeDot={{r:5}}/>
            </LineChart>
          </ResponsiveContainer>}
      </div>
      <div className={styles.legend}><span><i style={{background:'#d6b36c'}}/>동반 순매수 (FLOW_V1)</span><span><i style={{background:'#76bdac'}}/>순매수 가속 (FLOW_ACCEL_V1)</span><span><i style={{background:'#a9a4ff'}}/>5일 지속·상대 강도 (FLOW_PERSIST_V1)</span><span><i style={{background:'#f0b278'}}/>거래대금 보정 (FLOW_LIQUID_V1)</span><span><i style={{background:'#b0dc9b'}}/>수급 + 현금흐름 (FLOW_CASH_V1)</span><span>차트 공백 = 미검증</span></div>
    </section>

    <section className={styles.panel} style={{marginTop:17}}>
      <div className={styles.panelHead}>
        <div><h2>시장 대비 초과수익 검증</h2><p>같은 날 시가 진입·같은 거래일 종가 청산 · KOSPI 종목은 KOSPI, KOSDAQ 종목은 KOSDAQ 지수와 비교</p></div>
        <span className={styles.panelMeta}>{horizons.find(x=>x[0]===horizon)?.[1]} · 지수 매칭 {alpha.count}건</span>
      </div>
      <div className={styles.metricGrid} style={{padding:'16px 18px 0',marginBottom:0}}>
        <div className={styles.metric}><span>동일 표본 AI 평균</span><strong className={tone(alpha.meanStock)}>{pct(alpha.meanStock)}</strong><p>비교 가능한 종목에 한정</p></div>
        <div className={styles.metric}><span>대응 지수 평균</span><strong className={tone(alpha.meanBenchmark)}>{pct(alpha.meanBenchmark)}</strong><p>종목별 소속 시장에 맞춘 지수</p></div>
        <div className={styles.metric}><span>평균 초과수익</span><strong className={tone(alpha.meanExcess)}>{alpha.meanExcess===null?'—':(alpha.meanExcess>0?'+':'')+fixed(alpha.meanExcess)+'%p'}</strong><p>종목 수익률 − 대응 지수 수익률</p></div>
        <div className={styles.metric}><span>지수 초과 비율</span><strong>{alpha.beatRate===null?'—':fixed(alpha.beatRate,1)+'%'}</strong><p>초과수익 +인 종목 · 매칭 {alpha.count}건</p></div>
      </div>
      <div className={styles.chart}>
        {!alphaChart.length||loading||error?<div className={styles.chartEmpty}>동일 날짜에 확정된 지수·종목 수익률이 쌓이면 비교 차트가 표시됩니다.</div>:
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={alphaChart} margin={{top:22,right:24,left:2,bottom:3}}>
            <CartesianGrid vertical={false} stroke="#2c332c" strokeDasharray="2 5"/>
            <XAxis dataKey="date" stroke="#9ca697" fontSize={11} tickLine={false} axisLine={false} minTickGap={18}/>
            <YAxis stroke="#9ca697" fontSize={11} tickLine={false} axisLine={false} width={54} tickFormatter={v=>v+'%'}/>
            <Tooltip contentStyle={{background:'#101610',color:'#f0e3c1',border:'1px solid #5a4b31',borderRadius:7}} labelStyle={{color:'#e6c585'}} formatter={(value,name)=>{
              const v=typeof value==='number'?value:Number(value);
              return [Number.isFinite(v)?pct(v):'—',String(name)];
            }}/>
            <ReferenceLine y={0} stroke="#665d4a" strokeDasharray="3 5"/>
            <Line isAnimationActive={false} name="AI 선정 종목 평균" dataKey="stock" stroke="#d6b36c" type="monotone" strokeWidth={2} connectNulls={false} dot={{r:2}}/>
            <Line isAnimationActive={false} name="대응 시장 지수 평균" dataKey="market" stroke="#78aefe" type="monotone" strokeWidth={2} connectNulls={false} dot={{r:2}}/>
          </LineChart>
        </ResponsiveContainer>}
      </div>
      <div className={styles.legend}><span><i style={{background:'#d6b36c'}}/>AI 선정 종목</span><span><i style={{background:'#78aefe'}}/>동일 종목군 가중 지수</span><span>거래일별 평균 · 누적 복리 아님</span></div>
      <p className={styles.tableNote}>초과수익은 정확히 같은 진입일과 청산일을 가진 종목·지수 자료에서만 계산됩니다. 미수집·거래정지·미확정일은 제외하며 실거래 비용과 세금은 미반영입니다.</p>
    </section>
    {!loading&&!error&&data&&<AiResearchInsights section="regimes" data={data} horizon={horizon}/>}
        <section className={styles.panel}>
          <div className={styles.panelHead}><div><h2>전략별 검증 통계</h2><p>선택 보유 기간 · 실제 완료된 표본</p></div></div>
          <div className={styles.strategyCards}>
            {aiStrategies.map(s=>{
              const value=cohortPerformance(signals,outcomes,horizon,s);
              return <div key={s} className={styles.strategyCard}>
                <div><strong>{strategyLabel(s)}</strong><small>{s}</small></div>
                <div><span>검증 / 선정</span><b>{value.observations} / {signals.filter(x=>x.strategy===s).reduce((n,x)=>n+x.picks.length,0)}건</b></div>
                <div><span>평균 수익률</span><b className={tone(value.mean)}>{pct(value.mean)}</b></div>
                <div><span>승률</span><b>{value.winRate===null?'—':fixed(value.winRate,1)+'%'}</b></div>
              </div>;
            })}
          </div>
        </section>
    </>}
    <div hidden={panel!=='백테스트'}>
    {!loading&&!error&&data&&<AiResearchSimulator data={data} horizon={horizon} strategy={strategy}/>}
    {!loading&&!error&&data&&<AiResearchDefensiveStudy data={data} horizon={horizon} strategy={strategy}/>}
    </div>
    <div hidden={panel!=='위험관리'}>
    {!loading&&!error&&data&&<AiResearchPortfolio data={data}/>}
    </div>
    {panel==='시스템'&&<>
    <ResearchRadar data={data} loading={loading} error={!!error} observations={stats.observations} scope={(data?.lookbackDays??days)+strategy+horizon} onRefresh={refreshResearch}/>
        <section className={styles.panel}>
          <div className={styles.panelHead}><div><h2>수집·검증 실행 상태</h2><p>자동 실행 시스템에서 저장한 연구 기록</p></div></div>
          <div className={styles.runList}>
            {([{key:'morning',title:'오전 후보 선정',value:morning},{key:'close',title:'오후 성과 검증',value:close}] as const).map(v=>
              <div key={v.key} className={styles.run}><div><strong>{v.title}</strong><span>{runInfo(v.value)}</span></div>
                <b className={v.value?.result==='complete'?styles.runOk:v.value?.result==='incomplete'?styles.runWarn:styles.runNeutral}>{runLabel(v.value)}</b></div>)}
          </div>
          <p className={styles.sideNote}>실행 기록이 없다고 오류로 단정하지 않습니다. 자동 실행과 DB 저장 상태를 확인해야 합니다.</p>
        </section>
    {!loading&&!error&&data&&<AiResearchInsights section="health" data={data} horizon={horizon}/>}
    </>}

    <footer className={styles.disclaimer}>
      <strong>연구 자료 · 실거래 아님</strong>
      외국인·기관 수급 기반 후보를 매일 기록하는 실험입니다. 현금흐름 결합 전략은 해당일 오전까지 조회·봉인된 공시 기준의 신규 독립 실험이며, 누락 공시와 금융업은 임의 점수 없이 제외합니다. 5일 지속 전략에는 거래대금 필터가 없으며, 거래대금 보정 전략은 사전 선정된 상위 종목만 검증합니다. 시가 체결 가능성, 호가 잔량, 거래비용·세금·슬리피지, 지수 대비 초과수익은 반영하지 않았습니다. 과거 모의 성과는 미래 수익을 보장하지 않으며 매수 권유가 아닙니다.
    </footer>
  </main>;
}
