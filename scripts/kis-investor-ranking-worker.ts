// Read-only KIS collector. Run on the existing collector PC, never inside a page request.
import { mkdir, open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { kstParts } from '../lib/balta-model';
import { marketClosedReason, parseAdditionalHolidays } from '../lib/market-calendar';
import { loadReversalUniverse } from '../lib/reversal-data';
import { loadRankingBundle } from '../lib/investor-ranking-data';
import { buildRankingSnapshot, type RankingObservation, type RankingStock } from '../lib/investor-ranking';
import { writeRankingSnapshot, readRankingSnapshot } from '../lib/investor-ranking-store';
import { buildFlowHistoryDays, type FlowHistoryBundle } from '../lib/investor-flow-history';
import { verifyFlowHistoryStore, writeFlowHistoryDays } from '../lib/investor-flow-watch-data';
import { rankingCollectionSlot } from '../lib/investor-ranking-schedule';

import { createHash } from 'node:crypto';
import { retryIO, transportIssue } from './collector-retry';
import { complete, mergeDays, observationFromDays, recoverPrevious, type Checkpoint } from './ranking-recovery';

const directory=path.resolve('.runtime/investor-ranking'),lockPath=path.join(directory,'collector.lock');
const watch=process.argv.includes('--watch'),refresh=process.argv.includes('--refresh');
const delay=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
let stopping=false,locked=false;
const log=(message:string)=>console.log('[investor-ranking]',message);
async function acquireLock(){
  await mkdir(directory,{recursive:true});
  try{const handle=await open(lockPath,'wx');await handle.writeFile(String(process.pid));await handle.close();locked=true;}
  catch(error){
    if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;
    const pid=Number(await readFile(lockPath,'utf8'));let alive=true;
    try{if(!Number.isInteger(pid)||pid<=0)throw Error('invalid lock');process.kill(pid,0);}
    catch(e){if((e as NodeJS.ErrnoException).code==='ESRCH')alive=false;}
    if(alive)throw Error('매매 순위 수집기가 이미 실행 중이거나 잠금 파일 확인이 필요합니다.');
    await unlink(lockPath);await acquireLock();
  }
}
const io=<T>(task:string,fn:()=>Promise<T>)=>retryIO('investor-ranking:'+task,fn,()=>stopping);
let repairedFor='';
async function checkPrevious(
  dates:string[],history:Map<string,FlowHistoryBundle>,stocks:RankingStock[]
){
  const date=dates.at(-2),target=dates.at(-1);
  if(!date||!target||target===repairedFor||stopping)return;
  try{
    const oldFile=path.join(directory,date+'.json');
    const saved:Checkpoint=JSON.parse(await readFile(oldFile,'utf8'));
    const prior=await io('전 거래일 확인',()=>readRankingSnapshot(date));
    if(!prior||Object.values(prior.groups).every(g=>g.covered===g.expected)){repairedFor=target;return;}
    const repair=recoverPrevious(date,prior,saved,history,stocks,new Date().toISOString());
    if(!repair){log(date+' · 전 거래일 보충 조건 미충족, 기존 자료 유지');return;}
    // Skip if another publisher replaced the snapshot while this job ran.
    if((await readRankingSnapshot(date))?.collectedAt!==prior.collectedAt)return;
    await io('전 거래일 보충',()=>writeRankingSnapshot(repair.snapshot));
    if((await io('보충 결과 확인',()=>readRankingSnapshot(date)))?.collectedAt!==repair.snapshot.collectedAt)
      throw Error('보충 결과를 확인하지 못했습니다.');
    repairedFor=target;
    log(date+' · 이후 이력에서 해당 날짜의 수급을 확인한 '+repair.count+'종목 보충');
  }catch(error){
    if((error as NodeJS.ErrnoException).code==='ENOENT'){repairedFor=target;return;}
    log(date+' · 전 거래일 보충 보류 · '+(transportIssue(error)??'원본 또는 저장소 확인 필요'));
  }
}
async function collect(){
  const now=kstParts(),closed=marketClosedReason(now.date,parseAdditionalHolidays(process.env.MARKET_HOLIDAYS));
  if(!closed&&now.time<'16:30')throw Error('당일 순위 수집은 한국시간 16:30 이후 실행해 주세요.');
  const universe=await retryIO('investor-ranking:종목 목록',()=>loadReversalUniverse(),()=>stopping,[12000]);
  const prior=await io('순위 읽기',()=>readRankingSnapshot(universe.date));
  await io('이력 확인',verifyFlowHistoryStore);
  const file=path.join(directory,universe.date+'.json');
  const rows=new Map<string,RankingObservation>(),history=new Map<string,FlowHistoryBundle>();
  let startedAt=new Date().toISOString(),published:Checkpoint['published'];
  if(!refresh){
    try{
      const saved:Checkpoint=JSON.parse(await readFile(file,'utf8'));
      if(saved.version===2&&saved.context===universe.context&&Array.isArray(saved.rows)&&Array.isArray(saved.history)){
        for(const bundle of saved.history)if(Array.isArray(bundle.days))history.set(bundle.code,bundle);
        for(const row of saved.rows)if(row.values&&history.has(row.code))rows.set(row.code,row);
        if(typeof saved.startedAt==='string')startedAt=saved.startedAt;
        published=saved.published;
      }
    }catch(error){
      if((error as NodeJS.ErrnoException).code!=='ENOENT')throw Error('복구 파일을 읽지 못했습니다. 원본을 보존하고 중단합니다.');
    }
  }
  function state():Checkpoint{return {version:2,context:universe.context,startedAt,rows:[...rows.values()],history:[...history.values()],published};}
  async function checkpoint(){
    const temp=file+'.tmp';await writeFile(temp,JSON.stringify(state()));await rename(temp,file);
  }
  const todo=universe.rows.filter(s=>{const row=rows.get(s.code);return !row||!complete(row);});
  log(`${universe.date} · 대상 ${universe.rows.length}종목 · 확인 완료 ${universe.rows.length-todo.length}종목 · 이번 조회 ${todo.length}종목`);
  let consecutiveFailures=0,processed=0,failed=0;
  for(const stock of todo){
    if(stopping)break;
    try{
      let bundle:Awaited<ReturnType<typeof loadRankingBundle>>;
      try{bundle=await loadRankingBundle(stock,universe.dates);}
      catch{
        // The shared KIS client caches rejected requests for 10 seconds.
        for(let i=0;i<12&&!stopping;i++)await delay(1000);
        if(stopping)break;
        bundle=await loadRankingBundle(stock,universe.dates);
      }
      const merged=mergeDays(history.get(stock.code),bundle.history,universe.dates);
      history.set(stock.code,merged);
      rows.set(stock.code,observationFromDays(stock,merged,universe.dates));
      consecutiveFailures=0;
    }catch(e){
      consecutiveFailures++;failed++;
      if(consecutiveFailures<=3)log(stock.code+' 조회 실패 · '+(transportIssue(e)??'원천 응답 확인 필요'));
    }
    processed++;
    if(processed%25===0){await checkpoint();log(`이번 조회 ${processed}/${todo.length} · 모든 주체 금액 확인 ${[...rows.values()].filter(complete).length}/${universe.rows.length}`);}
    if(consecutiveFailures>=15){log('15종목 연속 실패 · 진행 상황을 저장하고 조회를 보류합니다.');break;}
    await delay(500);
  }
  await checkpoint();
  if(stopping){log('중단 위치 저장 완료 · 다음 실행에서 이어서 수집합니다.');return false;}
  const snapshot=buildRankingSnapshot(universe.rows,[...rows.values()],universe.dates,startedAt,new Date().toISOString());
  if(!Object.values(snapshot.groups).some(g=>g.covered>0))throw Error('기준일에 확인된 수급 금액이 없습니다. 원천 데이터 갱신 후 다시 실행해 주세요.');
  const full=Object.values(snapshot.groups).every(g=>g.covered===g.expected);
  const hash=createHash('sha256').update(JSON.stringify([universe.context,[...rows.values()],[...history.values()]])).digest('hex');
  if(published&&prior&&published.at===prior.collectedAt&&published.hash===hash){
    log('확인한 값에 변동이 없어 순위와 이력 재저장을 생략합니다.');
  }else{
    await io('순위 저장',()=>writeRankingSnapshot(snapshot));
    const saved=await io('순위 검증',()=>readRankingSnapshot(universe.date));
    if(saved?.collectedAt!==snapshot.collectedAt)throw Error('순위 저장을 확인하지 못했습니다. 기존 저장본과 복구 파일을 보존합니다.');
    log('거래일별 수급 이력을 저장합니다.');
    const days=buildFlowHistoryDays(universe.rows,[...history.values()],universe.dates,now.date,snapshot.collectedAt);
    for(const day of days){
      if(stopping)return false;
      await io('이력 저장 '+day.date,()=>writeFlowHistoryDays([day]));
    }
    published={hash,at:snapshot.collectedAt};
    await checkpoint();
  }
  if(stopping)return false;
  await checkPrevious(universe.dates,history,universe.rows);
  if(full){
    await unlink(file);
    log('수집 완료 · 순위 저장 확인 및 이력 저장 완료');
  }else{
    const pending=universe.rows.filter(s=>{const r=rows.get(s.code);return !r||!complete(r);});
    const noDate=pending.filter(s=>history.has(s.code)&&!history.get(s.code)?.days.some(d=>d.date===universe.date)).length;
    const fields=pending.filter(s=>history.get(s.code)?.days.some(d=>d.date===universe.date)).length;
    log(`확인 ${universe.rows.length-pending.length}/${universe.rows.length} · 기준일 행 없음 ${noDate} · 일부 금액 미확인 ${fields} · 응답 미확보 ${pending.length-noDate-fields} · 이번 조회 실패 ${failed} · 미시도 ${todo.length-processed}`);
    log('미확인 값은 0으로 바꾸지 않습니다. 다음 조회에서는 미확인 종목만 확인합니다.');
  }
  return full;
}
async function main(){
  if(process.argv.some(arg=>arg==='--help')){console.log('node --env-file=.env.local --import tsx scripts/kis-investor-ranking-worker.ts [--watch] [--refresh]\n기본: 장후 1회, --watch: 영업일 16:30·18:00 이후 실행, --refresh: 중단 복구 대신 전체 재조회');return;}
  for(const key of ['KIS_APPKEY','KIS_APPSECRET','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY'])if(!process.env[key])throw Error(key+' 설정이 필요합니다.');
  await acquireLock();process.on('SIGINT',()=>{stopping=true;});process.on('SIGTERM',()=>{stopping=true;});
  if(!watch){if(!await collect())process.exitCode=2;return;}
  log('장후 자동 수집 대기 · KST 16:30 / 18:00 · 종료 Ctrl+C');
  let lastSlot='',retrySlot='',retryAfter=0;
  while(!stopping){
    const slot=rankingCollectionSlot(new Date(),parseAdditionalHolidays(process.env.MARKET_HOLIDAYS));
    if(slot&&slot!==lastSlot&&(slot!==retrySlot||Date.now()>=retryAfter)){
      let full=false;
      try{full=await collect();}
      catch(error){console.error('[investor-ranking]',transportIssue(error)??(error instanceof Error?error.message:'수집 실패'));}
      if(full)lastSlot=slot;
      else if(!stopping){
        retrySlot=slot;
        retryAfter=Date.now()+30*60000;
        const due=kstParts(new Date(retryAfter)),current=kstParts();
        if(due.date!==current.date)log('오늘 재조회 종료 · 다음 거래일에 전 거래일 자료를 확인합니다.');
        else log('재시도 예정 · KST '+(slot.endsWith(':16:30')&&due.time>='18:00'?'18:00':due.time));
      }
    }
    for(let i=0;i<30&&!stopping;i++)await delay(1000);
  }
}
main().catch(error=>{console.error('[investor-ranking]',error instanceof Error?error.message:'수집 실패');process.exitCode=1;})
  .finally(async()=>{if(locked)await unlink(lockPath).catch(()=>{});});
