import type {StockFlowRow} from './stock-flow-model';
export function lens(rows:StockFlowRow[]){
 const buyers=(['foreign','institution'] as const).map(key=>{
   let streak=0,total=0,weighted=0;
   for(const row of rows){
     const q=row.quantity[key];
     if(q!=null&&q>0){total+=q;weighted+=q*row.close;streak++}
     else streak=0;
   }
   return {key,streak:rows.at(-1)?.quantity[key]==null?null:streak,price:total?weighted/total:null}
 });
 const days=rows.map((r,i)=>{
   const {foreign:f,institution:a}=r.quantity;
   const net=f==null||a==null?null:f+a;
   const delta=i?r.close-rows[i-1].close:0;
   return {date:r.date,both:net==null?null:f!>0&&a!>0,gap:!i||net==null?null:delta*net<0?Math.sign(net):0};
 });
 const low=Math.min(...rows.map(r=>r.low)), high=Math.max(...rows.map(r=>r.high));
 const count=high>low?Math.min(8,high-low+1):1;
 const step=(high-low+1)/count;
 const bins=Array.from({length:count},(_,i)=>({lo:Math.ceil(low+i*step),hi:Math.ceil(low+(i+1)*step)-1,volume:0}));
 let total=0;
 for(const r of rows){
   if(!r.volume)continue;
   total+=r.volume;
   for(const b of bins){
     const overlap=Math.max(0,Math.min(b.hi,r.high)-Math.max(b.lo,r.low)+1);
     b.volume+=r.volume*overlap/(r.high-r.low+1);
   }
 }
 return {buyers,days,bins:bins.reverse(),total}
}