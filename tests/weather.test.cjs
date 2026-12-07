const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname,'..');
function load(file, overrides = {}, globals = {}, extra = '') {
  const code = ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8')+extra,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const module={exports:{}};
  const localRequire=id=>Object.hasOwn(overrides,id)?overrides[id]:require(id);
  new Function('require','module','exports',...Object.keys(globals),code)(localRequire,module,module.exports,...Object.values(globals));
  return module.exports;
}
const model=load('lib/weather-model.ts');
const kma=load('lib/weather-kma.ts',{'./weather-model':model});
const region=model.findWeatherRegion('seoul');
const now=Date.parse('2026-12-07T12:15:00+09:00');
function fixture(url, pty='3', temp='-2.5', rain='1.2') {
  return {response:{header:{resultCode:'00'},body:{items:{item:['PTY','T1H','RN1'].map((category,index)=>({category,obsrValue:[pty,temp,rain][index],baseDate:url.searchParams.get('base_date'),baseTime:url.searchParams.get('base_time'),nx:Number(url.searchParams.get('nx')),ny:Number(url.searchParams.get('ny'))}))}}}};
}
test('KMA projection matches Seoul, Busan and Jeju reference grids',()=>{
  assert.deepEqual(model.toKmaGrid(37.5665,126.978),{nx:60,ny:127});
  assert.deepEqual(model.toKmaGrid(35.1796,129.0756),{nx:98,ny:76});
  assert.deepEqual(model.toKmaGrid(33.4996,126.5312),{nx:53,ny:38});
  assert.throws(()=>model.toKmaGrid(NaN,126));assert.throws(()=>model.toKmaGrid(0,0));
});
test('all official PTY codes map without inferring clear skies or snow from temperature',()=>{
  assert.deepEqual(Array.from({length:8},(_,i)=>model.precipitationFromCode(i)),['none','rain','sleet','snow','rain','rain','sleet','snow']);
  for(const code of [-999,8,NaN,1.5])assert.equal(model.precipitationFromCode(code),null);
});
test('KST publication cutoff and year/day rollover',()=>{
  assert.deepEqual(model.kmaBaseTime(Date.parse('2027-01-01T00:09:59+09:00')),{baseDate:'20261231',baseTime:'2300'});
  assert.deepEqual(model.kmaBaseTime(Date.parse('2027-01-01T00:10:00+09:00')),{baseDate:'20270101',baseTime:'0000'});
});
test('approximate location requires trusted Korean headers; no arbitrary client coordinates',()=>{
  const h=new Headers({'x-vercel-ip-country':'KR','x-vercel-ip-latitude':'37.56','x-vercel-ip-longitude':'126.97'});
  assert.equal(model.detectWeatherRegion(h,true).id,'seoul');assert.equal(model.detectWeatherRegion(h,false),null);
  h.set('x-vercel-ip-country','US');assert.equal(model.detectWeatherRegion(h,true),null);
  h.set('x-vercel-ip-country','KR');h.delete('x-vercel-ip-latitude');assert.equal(model.detectWeatherRegion(h,true),null);
  h.set('x-vercel-ip-latitude','');assert.equal(model.detectWeatherRegion(h,true),null);
});
test('rainfall controls bounded density on mobile and desktop',()=>{
  assert.equal(model.weatherParticleCount(0,true),9);assert.equal(model.weatherParticleCount(20,true),24);
  assert.equal(model.weatherParticleCount(20,false),60);assert.equal(model.weatherIntensity(null),'light');
});
test('missing key makes no upstream call',async()=>{
  const result=await kma.loadKmaWeather(region,undefined,now,()=>{throw new Error('must not call');});
  assert.deepEqual(result,{status:'unavailable',reason:'not_configured'});
});
test('server request uses official HTTPS and encodes decoding key exactly once',async()=>{
  let requested;
  const result=await kma.loadKmaWeather(region,'fixture+/%=',now,async url=>{requested=url;return fixture(url);});
  assert.equal(requested.pathname,'/api/typ02/openApi/VilageFcstInfoService_2.0/getUltraSrtNcst');assert.equal(requested.origin,'https://apihub.kma.go.kr');assert.equal(requested.searchParams.get('authKey'),'fixture+/%=');
  assert.equal(result.status,'ok');assert.equal(result.observation.precipitation,'snow');assert.equal(result.observation.temperatureC,-2.5);
  assert.equal(JSON.stringify(result).includes('fixture'),false);assert.equal(model.isWeatherFresh(result.observation,now),true);
  assert.equal(model.isWeatherFresh(result.observation,now+600000),false);
});
test('all precipitation states parse independently of zero or subzero temperature',async()=>{
  for(let pty=0;pty<8;pty++) {
    const result=await kma.loadKmaWeather(region,'fixture',now,async url=>fixture(url,String(pty),'-3','0'));
    assert.equal(result.status,'ok');assert.equal(result.observation.precipitation,model.precipitationFromCode(pty));
  }
});
test('HTTP, timeout, XML/JSON, auth and quota errors fail closed without leaking details or retrying',async()=>{
  for(const transport of [async()=>{throw new Error('authKey=private');},async()=>'<xml>private</xml>',async()=>({response:{header:{resultCode:'30',resultMsg:'private'}}}),async()=>({response:{header:{resultCode:'22'}}}),async()=>null]){
    let count=0;const result=await kma.loadKmaWeather(region,'fixture',now,async url=>{count++;return transport(url);});
    assert.deepEqual(result,{status:'unavailable',reason:'upstream_error'});assert.equal(count,1);
  }
});
test('missing, duplicate, wrong-grid and sentinel observations never activate effects',async()=>{
  for(const mutate of [x=>{x.response.body.items.item=[];},x=>{x.response.body.items.item[0].obsrValue='999';},x=>{x.response.body.items.item[1].obsrValue='';},x=>{x.response.body.items.item[0].nx=1;},x=>{x.response.body.items.item.push(x.response.body.items.item[0]);}]){
    const result=await kma.loadKmaWeather(region,'fixture',now,async url=>{const x=fixture(url);mutate(x);return x;});assert.equal(result.status,'unavailable');
  }
  const result=await kma.loadKmaWeather(region,'fixture',now,async url=>fixture(url,'1','3','-999'));
  assert.equal(result.observation.precipitationMm,null);
});
test('publication delay allows exactly one fresh previous-hour fallback',async()=>{
  let calls=0;const result=await kma.loadKmaWeather(region,'fixture',now,async url=>++calls===1?{response:{header:{resultCode:'03'}}}:fixture(url));
  assert.equal(calls,2);assert.equal(result.status,'ok');assert.equal(result.observation.validUntil,new Date(Date.parse('2026-12-07T11:00:00+09:00')+80*60000).toISOString());
  calls=0;const old=await kma.loadKmaWeather(region,'fixture',now+15*60000,async()=>{calls++;return {response:{header:{resultCode:'03'}}};});
  assert.equal(calls,1);assert.equal(old.status,'unavailable');
});
test('freshness rejects expired, future, malformed and old observations',()=>{
  const obs={observedAt:new Date(now).toISOString(),fetchedAt:new Date(now).toISOString(),validUntil:new Date(now+600000).toISOString()};
  assert.equal(model.isWeatherFresh(obs,now+599999),true);assert.equal(model.isWeatherFresh(obs,now+600000),false);
  assert.equal(model.isWeatherFresh({...obs,observedAt:'invalid'},now),false);
  assert.equal(model.isWeatherFresh({...obs,observedAt:new Date(now+1).toISOString()},now),false);
  assert.equal(model.isWeatherFresh({...obs,observedAt:new Date(now-80*60000).toISOString()},now),false);
});
test('shared cache separates cities/buckets, deduplicates concurrency and caches failures',async()=>{
  let time=now,calls=0,fail=false;const cache=new Map();
  const server=load('lib/weather-server.ts',{
    'server-only':{},
    'next/cache':{unstable_cache:(fn,keys,options)=>{
      assert.equal(options.revalidate,600);
      return async(...args)=>{const key=JSON.stringify(args);assert(!key.includes('fixture'));if(!cache.has(key))cache.set(key,await fn(...args));return cache.get(key);};
    }},
    './weather-model':{...model,isWeatherFresh:obs=>model.isWeatherFresh(obs,time)},
    './weather-kma':{loadKmaWeather:async()=>{
      calls++;await new Promise(r=>setTimeout(r,5));
      return fail?{status:'unavailable',reason:'upstream_error'}:{status:'ok',observation:{observedAt:new Date(time-60000).toISOString(),fetchedAt:new Date(time).toISOString(),validUntil:new Date(time+600000).toISOString()}};
    }}
  },{Date:class extends Date{static now(){return time;}},process:{env:{KMA_API_KEY:'fixture'}}});
  await Promise.all(Array.from({length:30},()=>server.getWeather('seoul')));assert.equal(calls,1);
  await server.getWeather('seoul');assert.equal(calls,1);await server.getWeather('busan');assert.equal(calls,2);
  time+=600000;fail=true;assert.equal((await server.getWeather('seoul')).status,'unavailable');assert.equal(calls,3);
  await server.getWeather('seoul');assert.equal(calls,3);await server.getWeather('arbitrary');assert.equal(calls,3);
  const firstFailure=await server.getWeather('seoul');
  assert.equal(firstFailure.retryAt,time+60000);
  time+=59999;await server.getWeather('seoul');assert.equal(calls,3);
  time++;fail=false;
  const recovered=await Promise.all(Array.from({length:12},()=>server.getWeather('seoul')));
  assert(recovered.every(r=>r.status==='ok'));assert.equal(calls,4);
  time+=60000;await server.getWeather('seoul');assert.equal(calls,4);
  time+=600000;fail=true;await server.getWeather('seoul');time+=60000;
  const stillDown=await server.getWeather('seoul');
  assert.equal(stillDown.retryAt,(Math.floor(time/600000)+1)*600000);
  time+=60000;await server.getWeather('seoul');assert.equal(calls,6);
});
test('API validates location and returns private no-store, sanitized errors and correct region',async()=>{
  const route=load('app/api/weather/route.ts',{'@/lib/weather-model':model,'@/lib/weather-server':{getWeather:async()=>({status:'unavailable',reason:'not_configured'})}},{},'\nexport {handleWeatherRequest};');
  let calls=0;const get=async()=>{calls++;return {status:'unavailable',reason:'not_configured'};};
  const missing=await route.handleWeatherRequest(new Request('https://example.test/api/weather'),get,false);
  assert.equal((await missing.json()).reason,'location_required');assert.equal(calls,0);
  for(const query of ['?region=unknown','?region=','?region=seoul&region=busan'])assert.equal((await route.handleWeatherRequest(new Request('https://example.test/api/weather'+query),get,false)).status,400);
  const response=await route.handleWeatherRequest(new Request('https://example.test/api/weather?region=seoul'),get,false);
  assert.equal(response.status,503);assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.equal((await response.json()).region.id,'seoul');assert.equal(calls,1);
  const retry=await route.handleWeatherRequest(new Request('https://example.test/api/weather?region=seoul'),async()=>({status:'unavailable',reason:'upstream_error',retryAt:Date.now()+60000}),false);
  assert.equal(retry.headers.get('Retry-After'),'60');
  const failed=await route.handleWeatherRequest(new Request('https://example.test/api/weather?region=busan'),async()=>{throw new Error('private');},false);
  assert.equal((await failed.json()).reason,'upstream_error');
});
