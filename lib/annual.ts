import {marketClosedReason} from './market-calendar';
export type Day={d:string;k:number;q:number;kp:number|null;qp:number|null;breadth:number|null;f:number|null;i:number|null;sectors:Record<string,number>|null};
export type Signal={trade_date:string;minute:number;price:number;p5:number|null;p15:number|null;p30:number|null;p60:number|null;conditions?:{reasons?:string[];market?:{score?:number};f?:{strength?:number};ratio?:number}|null};
export type Archive={days:Day[]|null;leaders:{label:string;code:string;n:number}[]|null;rankDays:number;lab:{strategy:string;horizon:number;n:number;avg:number;win:number}[]|null};
export const mean=(a:number[])=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
export const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const change=(end:number,start:number)=>100*(end/start-1);
function shift(d:string,n:number){return new Date(Date.parse(d+'T00:00:00Z')+86400000*n).toISOString().slice(0,10)}
export function annual(raw:Archive,year:number,until:string,extra:string[]){
 const open=(d:string)=>!marketClosedReason(d,extra);
 const all=(raw.days??[]).filter(x=>x.d<=until&&open(x.d)&&x.k>0&&x.q>0);
 const prev=(d:string)=>{let p=shift(d,-1);while(!open(p))p=shift(p,-1);return p};
 const map=new Map(all.map(x=>[x.d,x]));
 const first=year+'-01-01',expected:string[]=[];
 for(let d=first;d<=until&&d<=year+'-12-31';d=shift(d,1))if(open(d))expected.push(d);
 const missing=expected.filter(d=>!map.has(d));
 const days=all.filter(x=>x.d>=first).map(x=>{
   const p=map.get(prev(x.d));
   return {...x,kp:x.kp??(p?change(x.k,p.k):null),qp:x.qp??(p?change(x.q,p.q):null)}
 });
 function period(prefix:string){
   const list=days.filter(x=>x.d.startsWith(prefix)), start=list[0],end=list.at(-1);
   const slots=expected.filter(d=>d.startsWith(prefix)),base=start&&map.get(prev(start.d));
   const rate=(key:'k'|'q',pct:'kp'|'qp')=>{
     if(!end)return null;
     const initial=base?.[key]??(finite(start[pct])&&start[pct]>-100?start[key]/(1+start[pct]/100):null);
     return initial?change(end[key],initial):list.length>1?change(end[key],start[key]):null;
   };
   const flows=list.filter(x=>finite(x.f)&&finite(x.i));
   return {prefix,firstClose:!!start&&!base&&(!finite(start.kp)||!finite(start.qp)),n:list.length,total:slots.length,from:start?.d,to:end?.d,k:rate('k','kp'),q:rate('q','qp'),
    f:flows.length?flows.reduce((s,x)=>s+x.f!,0):null,i:flows.length?flows.reduce((s,x)=>s+x.i!,0):null,flowDays:flows.length,
    breadth:mean(list.map(x=>x.breadth).filter(finite)),days:list.map(({d,kp,qp,k,q})=>({d,kp,qp,k,q,continuous:map.has(prev(d))}))};
 }
 const sorted=days.filter(x=>finite(x.kp)).sort((a,b)=>a.kp!-b.kp!);
 const latest=days.at(-1);
 const matches=days.flatMap((x,j)=>{
   if(!latest||j+5>=days.length-1||![x.kp,x.qp,x.breadth,latest.kp,latest.qp,latest.breadth].every(finite))return [];
   for(let t=1;t<=5;t++)if(prev(days[j+t].d)!==days[j+t-1].d)return [];
   const distance=Math.hypot(x.kp!-latest.kp!,x.qp!-latest.qp!,(x.breadth!-latest.breadth!)/10);
   return [{d:x.d,distance,kp:x.kp,qp:x.qp,breadth:x.breadth,next:[1,3,5].map(h=>change(days[j+h].k,x.k))}];
 }).sort((a,b)=>a.distance-b.distance).slice(0,5);
 const sec=days.filter(x=>x.sectors).slice(-10);
 const names=Object.keys(sec.at(-1)?.sectors??{});
 const rotation=sec.length<10?[]:names.flatMap(label=>{
   const weights=sec.map(x=>100*x.sectors![label]/Object.values(x.sectors!).reduce((a,b)=>a+b,0));
   if(!weights.every(finite))return [];
   const before=mean(weights.slice(0,5))!,after=mean(weights.slice(5))!;
   return [{label,before,after,delta:after-before}];
 }).sort((a,b)=>b.delta-a.delta);
 const edge=(x?:Day)=>x?{d:x.d,kp:x.kp}:null;
 return {year,until,missing,summary:period(String(year)),months:Array.from({length:12},(_,i)=>period(year+'-'+String(i+1).padStart(2,'0'))),
 best:edge(sorted.at(-1)),worst:edge(sorted[0]),matches,rotation,sectorDates:sec.map(x=>x.d),lab:raw.lab??[],leaders:raw.leaders??[],rankDays:raw.rankDays};
}
export type Recap=ReturnType<typeof annual>&{signals:Signal[];limited:boolean;signalError:boolean};
export function performance(rows:Signal[],cost:number){
 return ([5,15,30,60] as const).map(h=>{
 const eligible=rows.filter(x=>x.price>0&&x.minute+h<=930);
 const returns=eligible.flatMap(x=>{const p=x[`p${h}`];return finite(p)&&p>0?[change(p,x.price)-cost]:[]});
 return {h,n:returns.length,due:eligible.length,avg:mean(returns),win:returns.length?100*returns.filter(v=>v>1e-9).length/returns.length:null};
 });
}
