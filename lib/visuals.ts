import type { MarketRow } from './balta-model';
import type { StockBar } from './stock-flow-model';

export const valid = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export function correlation(a: Pick<StockBar,'date'|'close'>[], b: Pick<StockBar,'date'|'close'>[]) {
  function changes(rows: typeof a) {
    const map = new Map<string,number>();
    rows.slice(1).forEach((r,i)=>{
      const prev = rows[i];
      if(prev.close>0 && r.close>0 && prev.date<r.date)
        map.set(prev.date+'/'+r.date,r.close/prev.close-1);
    });
    return map;
  }
  const right=changes(b);
  const pairs=[...changes(a)].flatMap(([day,x])=>{
    const y=right.get(day);
    return valid(y) && valid(x)?[{x,y}]:[];
  }).slice(-60);
  const n=pairs.length;
  if(n<10)return {n,value:null};
  const mx=pairs.reduce((s,p)=>s+p.x,0)/n, my=pairs.reduce((s,p)=>s+p.y,0)/n;
  let xx=0,yy=0,xy=0;
  for(const p of pairs){const x=p.x-mx,y=p.y-my;xx+=x*x;yy+=y*y;xy+=x*y}
  const d=Math.sqrt(xx*yy);
  return {n,value:d>1e-16?Math.max(-1,Math.min(1,xy/d)):null};
}

export function flowIntervals(rows:MarketRow[],step:number){
  const regular=rows.filter(r=>r.session==='REGULAR' && r.minute>=540 && r.minute<=930);
  const byMinute=new Map(regular.map(r=>[r.minute,r]));
  const end=regular.at(-1)?.minute??540;
  return Array.from({length:Math.floor((end-540)/step)},(_,i)=>{
    const minute=540+(i+1)*step,a=byMinute.get(minute-step),b=byMinute.get(minute);
    const delta=(key:'foreignFlow'|'instFlow'|'indivFlow')=>
      a?.flowSource==='LIVE'&&b?.flowSource==='LIVE'&&a.date===b.date&&valid(a[key])&&valid(b[key]) ? b[key]-a[key] : null;
    return {minute,values:[delta('foreignFlow'),delta('instFlow'),delta('indivFlow')]};
  });
}
export function heartbeat(rows:MarketRow[]){
  const regular=rows.filter(r=>r.session==='REGULAR');
  const lookup=new Map(regular.map(r=>[r.minute,r]));
  const end=regular.at(-1)?.minute??540;
  return Array.from({length:Math.min(90,Math.max(0,end-540))},(_,i)=>{
    const minute=Math.max(540,end-90)+i+1,a=lookup.get(minute-1),b=lookup.get(minute);
    if(!a||!b||a.date!==b.date)return {minute,values:[null,null,null]};
    return {minute,values:[
      valid(a.kospi)&&a.kospi>0&&valid(b.kospi)&&b.kospi>0&&![a,b].some(r=>/FALLBACK|ERROR|EMPTY/.test(r.priceSources?.kospi??''))?100*(b.kospi/a.kospi-1):null,
      a.breadthSource==='LIVE'&&b.breadthSource==='LIVE'?100*(b.upRatio-a.upRatio):null,
      a.flowSource==='LIVE'&&b.flowSource==='LIVE'&&valid(a.foreignFlow)&&valid(b.foreignFlow)&&valid(a.instFlow)&&valid(b.instFlow)?b.foreignFlow+b.instFlow-a.foreignFlow-a.instFlow:null
    ]};
  });
}
export function buckets(values:(number|null)[]){
  const edges=[-Infinity,-5,-3,-1,0,1,3,5,Infinity];
  return edges.slice(1).map((hi,i)=>({lo:edges[i],hi,count:values.filter(x=>valid(x)&&x>=edges[i]&&x<hi).length}));
}
export function cashLinks(values:(number|null)[]){
  if (!values.every(valid)) return null;
  const names=['영업','투자','재무'];
  const net=values.reduce((a,b)=>a+b,0);
  const items=values.map((v,i)=>({name:names[i],v}));
  if(net)items.push({name:net>0?'순증가':'순감소',v:-net});
  return [items.filter(x=>x.v>0),items.filter(x=>x.v<0)];
}
export function miniOHLC(rows:(number|null)[]){
  const start=Math.max(0,rows.length-90);
  const chunks=rows.slice(start);
  return Array.from({length:Math.ceil(chunks.length/6)},(_,i)=>{
    const part=chunks.slice(i*6,i*6+6);
    if(!part.every(valid))return null;
    return {open:part[0],close:part[part.length-1],high:Math.max(...part),low:Math.min(...part)};
  });
}
export function sessionProgress(time:string){
  const [h,m]=time.split(':').map(Number);
  const elapsed=Math.max(0,Math.min(390,h*60+m-540));
  return {elapsed,remaining:390-elapsed,percent:Math.floor(elapsed*100/390)};
}
