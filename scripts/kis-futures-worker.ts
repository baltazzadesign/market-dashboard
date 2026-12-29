// Dedicated read-only market-data process, following the existing after-market worker pattern.
// Run ONE instance: npm run futures:worker (Node 20.19+). Never invoked by existing cron.
import WebSocket from 'ws';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { FUTURES_KIS, resolveFront, minuteBars, dayQuote } from '../lib/kis-futures';
import { kisTerminal, outputRows } from '../lib/kis-terminal';
import { normalizedDate, type FutureContract, type FutureBar, type FutureQuote } from '../lib/futures-model';
import { addDate, configuredCalendar, contractTradable, kstParts, kstInstant, FUTURES_SESSION, sessionAt, type FutureCalendar } from '../lib/futures-session';
import { acquireFuturesLease, persistFutures, futuresDb, upsertFutures, storedCalendar } from '../lib/futures-store';
import { MinuteAggregator, parseFuturesFrame } from '../lib/futures-stream';
import { retryIO, transportIssue } from './collector-retry';
const owner=randomUUID(),aggregate=new MinuteAggregator();
const base=(process.env.KIS_BASE||'https://openapi.koreainvestment.com:9443').replace(/\/$/,'');
const wsUrl=process.env.KIS_FUTURES_WS_URL||'ws://ops.koreainvestment.com:21000/tryitout';
const spool=path.resolve(process.env.FUTURES_SPOOL_DIR||'.runtime/futures');
const wsEnabled=Boolean(process.env.KIS_FUTURES_WS_APPKEY&&process.env.KIS_FUTURES_WS_APPSECRET);
const flushMs=Math.max(5000,Number(process.env.FUTURES_FLUSH_MS)||10000);
let ws:WebSocket|null=null,connected=false,stopping=false,retryAt=0,attempt=0,lastFrame=0,lastTrade:string|null=null;
let contracts:FutureContract[]=[],subscriptionKey='',calendar:FutureCalendar={},lastCalendarDate='',nextResolve=0,calendarRetryAt=0;
const wsTimes=new Map<string,number>();
const repairJobs=new Map<string,{busy:boolean;at:number;failures:number;initial:boolean}>();
let generation=0;
const lease=()=>retryIO('futures:저장소 연결',()=>acquireFuturesLease(owner),()=>stopping);
let approval:{key:string;until:number}|null=null,lastError:string|null=null;
let pendingBars=new Map<string,FutureBar>(),pendingQuotes=new Map<string,FutureQuote>();
const frontSince=new Map<string,string>();
const barKey=(b:FutureBar)=>[b.product,b.contract_code,b.session,b.timestamp].join('|');
const quoteKey=(q:FutureQuote)=>[q.product,q.contract_code,q.session].join('|');
function report(context:string,error:unknown){lastError=context;console.error('[futures:'+context+']',transportIssue(error)??(error instanceof Error?error.message:'failed'));}
async function approvalKey(){
  if(approval&&approval.until>Date.now())return approval.key;
  const res=await fetch(base+'/oauth2/Approval',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({grant_type:'client_credentials',appkey:process.env.KIS_FUTURES_WS_APPKEY,secretkey:process.env.KIS_FUTURES_WS_APPSECRET}),signal:AbortSignal.timeout(10000)});
  const body=await res.json();if(!res.ok||typeof body.approval_key!=='string')throw Error('KIS WebSocket 접속키 발급 실패 ('+res.status+')');
  approval={key:body.approval_key,until:Date.now()+20*3600000};return approval.key;
}
function disconnect(){connected=false;aggregate.disconnect();const old=ws;ws=null;if(old)old.terminate();}
async function connect(session:'DAY'|'NIGHT'){
  const key=await approvalKey();
  if(stopping)return;
  const client=new WebSocket(wsUrl,{handshakeTimeout:10000});ws=client;lastFrame=Date.now();
  client.on('open',()=>{
    if(ws!==client)return client.terminate();connected=true;lastFrame=Date.now();
    for(const c of contracts)client.send(JSON.stringify({header:{approval_key:key,custtype:'P',tr_type:'1','content-type':'utf-8'},body:{input:{tr_id:session==='DAY'?FUTURES_KIS.dayTrade:FUTURES_KIS.nightTrade,tr_key:c.contract_code}}}));
    console.log('[futures] 실시간 구독 요청',session,contracts.map(c=>c.contract_code).join(','));
  });
  client.on('message',data=>{
    if(ws!==client)return;lastFrame=Date.now();const raw=data.toString();
    try {
      if(raw.startsWith('{')){
        const message=JSON.parse(raw);
        // Official sample responds with a WebSocket PONG control frame, not a text echo.
        if(message.header?.tr_id==='PINGPONG'){client.pong(raw);return;}
        if(message.body?.rt_cd!=null&&String(message.body.rt_cd)!=='0'){
          approval=null;throw Error('KIS 구독 오류 '+String(message.body?.msg_cd??''));
        }
        return;
      }
      const quotes=parseFuturesFrame(raw,contracts,new Date(),calendar);
      if(!quotes.length&&/^0\|(H0IFCNT0|H0MFCNT0)\|/.test(raw)){lastError='실시간 필드·종목·시간 검증 실패';return;}
      for(const q of quotes){const bar=aggregate.accept(q);if(!bar)continue;pendingBars.set(barKey(bar),bar);pendingQuotes.set(quoteKey(q),q);wsTimes.set(q.contract_code,Date.parse(q.observed_at));lastTrade=q.observed_at;lastError=null;attempt=0;}
    }catch(e){report('WebSocket 응답',e);disconnect();retryAt=Date.now()+Math.min(60000,1000*2**Math.min(++attempt,6))+Math.random()*1000;}
  });
  client.on('error',()=>{if(ws===client){lastError='WebSocket 연결 오류';client.terminate();}});
  client.on('close',()=>{if(ws!==client)return;ws=null;connected=false;aggregate.disconnect();retryAt=Date.now()+Math.min(60000,1000*2**Math.min(++attempt,6))+Math.random()*1000;});
}
async function diskCheckpoint(){
  await mkdir(spool,{recursive:true});const temporary=path.join(spool,'pending.tmp');
  await writeFile(temporary,JSON.stringify({bars:[...pendingBars.values()],quotes:[...pendingQuotes.values()]}));await rename(temporary,path.join(spool,'pending.json'));
}
async function flush(){
  // Snapshot + reference check avoids losing ticks arriving during the database request.
  const bars=[...pendingBars.entries()],quotes=[...pendingQuotes.entries()];
  if(bars.length||quotes.length){
    await diskCheckpoint();
    for(let i=0;i<bars.length||i===0;i+=300){
      const batch=bars.slice(i,i+300);
      await retryIO('futures:분봉 저장',()=>persistFutures(owner,batch.map(([,v])=>v),i===0?quotes.map(([,v])=>v):[]),()=>stopping);
      for(const [k,v] of batch)if(pendingBars.get(k)===v)pendingBars.delete(k);
      if(i===0)for(const [k,v] of quotes)if(pendingQuotes.get(k)===v)pendingQuotes.delete(k);
    }
    await diskCheckpoint();
  }
}
async function calendarRefresh(){
  const today=kstParts(new Date()).date;
  if(lastCalendarDate===today&&Date.now()<calendarRetryAt)return;
  lastCalendarDate=today;calendarRetryAt=Infinity;
  calendar=configuredCalendar(await storedCalendar().catch(()=>calendar));
  try{
    // Official guide asks for approximately one call/day. Only the worker calls this API.
    const b=await kisTerminal('/uapi/domestic-stock/v1/quotations/chk-holiday','CTCA0903R',{BASS_DT:today.replaceAll('-',''),CTX_AREA_FK:'',CTX_AREA_NK:''},86400000);
    const rows=outputRows(b.output).flatMap(r=>{const date=normalizedDate(r.bass_dt);return date&&['Y','N'].includes(String(r.opnd_yn))?[{date,open:r.opnd_yn==='Y',updated_at:new Date().toISOString()}]:[];});
    if(!rows.length)throw Error('영업일 응답이 비어 있습니다.');
    const covered=new Set(rows.map(r=>r.date));
    const missing=Array.from({length:7},(_,i)=>addDate(today,i)).filter(d=>!covered.has(d));
    if(missing.length){
      console.warn('[futures] KIS 영업일 누락, 기존 일정 유지:',missing.join(','));
      calendarRetryAt=Date.now()+3600000;
    }
    calendar=configuredCalendar({...calendar,...Object.fromEntries(rows.map(r=>[r.date,{open:r.open}]))});
    await retryIO('futures:영업일 저장',()=>upsertFutures('futures_calendar',rows,'date'),()=>stopping);
  }catch(e){
    // Keep the last verified calendar. Do not poll the holiday API on every tick.
    calendarRetryAt=Date.now()+3600000;
    report('영업일 갱신 · 기존 일정 유지, 1시간 후 재확인',e);
  }
}

// A slow KIS request must not hold up the WS flush or the 90-second DB lease.
// One in-flight job per contract. Ignore responses after rollover, session change
// or shutdown, and retry after the KIS client's 10-second negative cache expires.
function scheduleDayRepair(contract:FutureContract,date:string){
  const code=contract.contract_code,id=date+'|'+code,epoch=generation;
  const job=repairJobs.get(id)??{busy:false,at:0,failures:0,initial:true};
  if(stopping||job.busy||Date.now()<job.at)return;
  repairJobs.set(id,job);job.busy=true;
  const current=()=>{
    const now=new Date(),active=sessionAt(now,calendar,contract.expiry);
    return !stopping&&epoch===generation&&active.session==='DAY'&&active.openingDate===date;
  };
  const stale=()=>!connected||Date.now()-(wsTimes.get(code)??0)>30000;
  async function restore(){
    let issue:unknown;
    try{
      const bars=await minuteBars(contract,date,calendar,job.initial?5:1);
      if(!current())return;
      for(const bar of bars){
        if(bar.session!=='DAY'||bar.trading_date!==date||Date.parse(bar.timestamp)>=Math.floor(Date.now()/60000)*60000)continue;
        bar.is_front=bar.timestamp>=(frontSince.get(code)??new Date().toISOString());
        pendingBars.set(barKey(bar),bar);
      }
      if(bars.length)job.initial=false;
    }catch(e){issue=e;}
    // A failed minute lookup should not suppress a separate fallback quote.
    if(current()&&stale()){
      try{
        const q=await dayQuote(contract,calendar);
        if(q&&current()&&stale()&&q.session==='DAY'&&q.trading_date===date){
          const old=pendingQuotes.get(quoteKey(q));
          if(!old||old.observed_at<q.observed_at)pendingQuotes.set(quoteKey(q),q);
        }
      }catch(e){issue??=e;}
    }
    if(issue)throw issue;
    if(job.failures&&current()){
      if(lastError?.startsWith('주간 REST 복구 '+code+' · '))lastError=null;
      console.log('[futures] 주간 REST 재조회 성공',code);
    }
    job.failures=0;job.at=Date.now()+60000;
  }
  void restore().catch(e=>{
    if(stopping||epoch!==generation)return;
    job.failures++;
    const seconds=transportIssue(e)?Math.min(120,15*2**Math.min(3,job.failures-1)):60;
    job.at=Date.now()+seconds*1000;
    report('주간 REST 복구 '+code+' · '+seconds+'초 후 재시도',e);
  }).finally(()=>{job.busy=false;});
}

async function cycle(){
  if(!await lease()){disconnect();generation++;throw Error('다른 선물 수집기가 실행 중입니다.');}
  await calendarRefresh();
  const now=new Date(),active=sessionAt(now,calendar);
  // Allow closing-auction messages to arrive for one minute after the configured end.
  const previous=sessionAt(new Date(now.getTime()-60000),calendar);
  const state=active.session==='CLOSED'&&previous.session!=='CLOSED'?previous:active;
  const expiryAuctionGrace=contracts.some(c=>{const close=Date.parse(kstInstant(c.expiry,FUTURES_SESSION.expiryClose));return now.getTime()>=close&&now.getTime()<close+60000;});
  if(now.getTime()>=nextResolve&&active.session!=='CLOSED'&&!expiryAuctionGrace){
    const next:FutureContract[]=[];
    for(const product of ['kospi200','kosdaq150'] as const){
      try {const c=await resolveFront(product,now,true);next.push(c);if(!frontSince.has(c.contract_code))frontSince.set(c.contract_code,now.toISOString());}
      catch(e){
        report(product+' 최근월물',e);
        const prior=contracts.find(c=>c.product===product&&contractTradable(c.expiry,now)&&Date.parse(c.verified_at)>now.getTime()-86400000);
        if(prior)next.push(prior);
      }
    }
    contracts=next;nextResolve=now.getTime()+(next.length===2?300000:30000);
    if(next.length)await upsertFutures('futures_contracts',contracts,'product,contract_code').catch(e=>report('최근월물 저장',e));
  }
  const key=state.session+'|'+contracts.map(c=>c.contract_code).join('|');
  if(key!==subscriptionKey){disconnect();subscriptionKey=key;retryAt=0;generation++;repairJobs.clear();wsTimes.clear();}
  if(connected&&Date.now()-lastFrame>90000){lastError='실시간 수신 시간 초과';disconnect();retryAt=Date.now()+3000;}
  if(approval&&approval.until<Date.now()){approval=null;disconnect();}
  if(wsEnabled&&state.session!=='CLOSED'&&contracts.length&&!ws&&Date.now()>=retryAt){try{await connect(state.session);}catch(e){report('접속',e);retryAt=Date.now()+60000;}}
  if(!await lease()){disconnect();generation++;throw Error('선물 수집기 소유권을 잃었습니다.');}
  if(active.session==='DAY')for(const c of contracts)if(contractTradable(c.expiry,new Date()))scheduleDayRepair(c,active.openingDate);
  await flush();
  if(lastError==='수집 주기')lastError=null;
  await retryIO('futures:상태 저장',()=>futuresDb('futures_collector?id=eq.main&owner=eq.'+owner,{method:'PATCH',body:JSON.stringify({connected,last_message_at:lastTrade,last_error:lastError,updated_at:new Date().toISOString()})}),()=>stopping,[1000]);
}
async function main(){
  for(const key of ['KIS_APPKEY','KIS_APPSECRET','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY'])if(!process.env[key])throw Error(key+' 설정이 필요합니다.');
  if(Boolean(process.env.KIS_FUTURES_WS_APPKEY)!==Boolean(process.env.KIS_FUTURES_WS_APPSECRET))throw Error('선물 WS 앱키와 시크릿을 함께 설정하세요.');
  if(!wsEnabled){lastError='선물 전용 WS 키 설정 필요';console.warn('[futures] WS disabled: set KIS_FUTURES_WS_APPKEY / KIS_FUTURES_WS_APPSECRET. Existing WS connections are not touched.');}
  // Network may be unavailable right after boot. Never bypass a held lease.
  process.on('SIGINT',()=>{stopping=true;disconnect();});process.on('SIGTERM',()=>{stopping=true;disconnect();});
  while(!stopping){
    try{
      if(!await lease())throw Error('다른 선물 수집기가 실행 중입니다.');
      break;
    }catch(e){
      if(!transportIssue(e))throw e;
      report('초기 연결 · 30초 후 재시도',e);
      for(let i=0;i<30&&!stopping;i++)await new Promise(r=>setTimeout(r,1000));
    }
  }
  if(stopping)return;
  try{const saved=JSON.parse(await readFile(path.join(spool,'pending.json'),'utf8'));pendingBars=new Map((saved.bars??[]).map((b:FutureBar)=>[barKey(b),b]));pendingQuotes=new Map((saved.quotes??[]).map((q:FutureQuote)=>[quoteKey(q),q]));}
  catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  console.log('[futures] read-only collector started; flush interval',flushMs);
  while(!stopping){const start=Date.now();try{await cycle();}catch(e){report('수집 주기',e);try{await diskCheckpoint();}catch(d){report('복구 파일 저장',d);}}
    if(pendingBars.size>20000){disconnect();throw Error('미저장 분봉이 20,000개를 넘었습니다. 저장소 복구 후 재시작하세요.');}
    const until=Math.max(Date.now()+1000,start+flushMs);
    while(!stopping&&Date.now()<until)await new Promise(r=>setTimeout(r,Math.min(1000,until-Date.now())));
  }
  try{await flush();}catch(e){report('종료 저장',e);await diskCheckpoint();}
  await futuresDb('futures_collector?id=eq.main&owner=eq.'+owner,{method:'PATCH',body:JSON.stringify({connected:false,lease_until:new Date().toISOString(),updated_at:new Date().toISOString()})});
}
main().catch(e=>{report('시작/종료',e);disconnect();process.exitCode=1;});
