import type {MarketRow} from './balta-model';
export function flowZones(rows:MarketRow[],from:number,to:number){
 const blocks=new Map<number,MarketRow[]>();
 for(const r of rows){
   if(r.minute<from||r.minute>to||r.session!=='REGULAR'||r.flowSource!=='LIVE')continue;
   const slot=Math.floor(r.minute/10);
   if(!blocks.has(slot))blocks.set(slot,[]);
   blocks.get(slot)!.push(r);
 }
 const ranges=Array.from(blocks.values()).flatMap(group=>{
   const a=group[0],b=group.at(-1)!;
   if(group.length!==10||group.some(r=>r.foreignFlow==null||r.instFlow==null))return [];
   const delta=(b.foreignFlow!-a.foreignFlow!)+(b.instFlow!-a.instFlow!);
   return delta?[{start:a.minute,end:b.minute,delta}]:[];
 });
 return ranges.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)).slice(0,3)
}
export function buyingTurns(rows:MarketRow[],from:number,to:number){
 return (['foreignFlow','instFlow'] as const).flatMap(key=>rows.flatMap((r,i)=>{
   const p=rows[i-1];
   return p&&r.minute>=from&&r.minute<=to&&p.minute+1===r.minute&&p.session===r.session&&
   r.flowSource==='LIVE'&&p.flowSource==='LIVE'&&p[key]!=null&&p[key]<=0&&r[key]!=null&&r[key]>0
   ?[{minute:r.minute,key,value:r[key],time:r.time}]:[];
 }).slice(-3))
}
