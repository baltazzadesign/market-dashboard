// Only use on idempotent collector operations. Never log request headers or URLs.
export function transportIssue(error:unknown):string|null {
  const e=error as {name?:string;message?:string;code?:string;cause?:{code?:string}};
  const code=e?.cause?.code||e?.code||'';
  if(e?.name==='TimeoutError'||e?.name==='AbortError'||/timeout|timed out/i.test(e?.message??''))return '응답 시간 초과';
  if(/^(ECONNRESET|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|ENETUNREACH|EHOSTUNREACH|EPIPE|UND_ERR_(?:CONNECT_TIMEOUT|SOCKET|HEADERS_TIMEOUT|BODY_TIMEOUT))$/.test(code))return '네트워크 오류 '+code;
  if(e?.message==='fetch failed')return '네트워크 연결 실패';
  const status=e?.message?.match(/\b(408|429|500|502|503|504)\b/);
  return status?'일시적인 서버 오류 '+status[1]:null;
}

export async function retryIO<T>(
  label:string,work:()=>Promise<T>,stopping:()=>boolean,
  waits:readonly number[]=[1000,3000],
  sleep:(ms:number)=>Promise<void>=ms=>new Promise(resolve=>setTimeout(resolve,ms))
):Promise<T>{
  for(let i=0;;i++){
    try{return await work();}
    catch(e){
      const cause=transportIssue(e);
      if(!cause||i>=waits.length||stopping())throw e;
      console.warn('['+label+'] '+cause+' · '+waits[i]/1000+'초 후 재시도 ('+(i+1)+'/'+waits.length+')');
      await sleep(waits[i]);
      if(stopping())throw e;
    }
  }
}
