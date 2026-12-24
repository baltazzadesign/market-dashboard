import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import { buildRankingSnapshot, rankingInvestors, rankingObservation, type RankingObservation, type RankingSnapshot, type RankingStock } from '../lib/investor-ranking';
import { FLOW_HISTORY_INVESTORS, type FlowHistoryBundle } from '../lib/investor-flow-history';
import { emptyStockFlows } from '../lib/stock-flow-model';

export type Checkpoint={
  version:2;context:string;startedAt:string;rows:RankingObservation[];history:FlowHistoryBundle[];
  published?:{hash:string;at:string};
};
export function complete(row:RankingObservation){
  return rankingInvestors.every(k=>Number.isFinite(row.values?.[k]?.net));
}
export function mergeDays(old:FlowHistoryBundle|undefined,fresh:FlowHistoryBundle,dates:string[]){
  const allowed=new Set(dates);
  const days=new Map<string,(number|null)[]>();
  for(const day of [...(old?.days??[]),...fresh.days]){
    if(!allowed.has(day.date))continue;
    const was=days.get(day.date);
    days.set(day.date,FLOW_HISTORY_INVESTORS.map((_,i)=>Number.isFinite(day.net[i])?day.net[i]:was?.[i]??null));
  }
  return {code:fresh.code,days:[...days].sort(([a],[b])=>a.localeCompare(b)).map(([date,net])=>({date,net}))};
}
export function observationFromDays(stock:RankingStock,bundle:FlowHistoryBundle,dates:string[]){
  const flows=bundle.days.map(day=>{
    const money=emptyStockFlows();
    FLOW_HISTORY_INVESTORS.forEach((key,i)=>{if(Number.isFinite(day.net[i]))money[key]=day.net[i];});
    return {date:day.date,money,quantity:emptyStockFlows()};
  });
  const {code,name,market}=stock;
  return rankingObservation({code,name,market},flows,dates);
}

// Do not rebuild yesterday from today's universe. Require the original local
// checkpoint to reproduce the exact published groups and original calendar.
export function recoverPrevious(
  date:string,prior:RankingSnapshot,saved:Checkpoint,current:Map<string,FlowHistoryBundle>,
  todayStocks:RankingStock[],at:string
){
  const dates=prior.historyDates;
  if(saved.version!==2||prior.date!==date||dates.at(-1)!==date||dates.some(d=>d>date)
    ||'tracking' in prior||!Array.isArray(saved.rows)||!Array.isArray(saved.history))return;
  const stocks=saved.rows.map(({code,name,market})=>({code,name,market})).sort((a,b)=>a.code.localeCompare(b.code));
  if(stocks.length!==prior.groups['pension:all']?.expected||new Set(stocks.map(s=>s.code)).size!==stocks.length)return;
  const fingerprint=createHash('sha256').update(stocks.map(s=>s.code+':'+s.market).join(',')+'|'+dates.join(',')).digest('hex').slice(0,16);
  if(saved.context!==date+':after:'+fingerprint)return;
  const original=buildRankingSnapshot(stocks,saved.rows,dates,prior.startedAt,prior.collectedAt);
  if(!isDeepStrictEqual(prior.groups,original.groups))return;
  const known=new Map(saved.history.map(b=>[b.code,b]));
  const today=new Map(todayStocks.map(s=>[s.code,s]));
  let count=0;
  const rows=saved.rows.map(row=>{
    if(complete(row))return row;
    const same=today.get(row.code),exact=current.get(row.code)?.days.find(d=>d.date===date);
    if(!same||same.name!==row.name||same.market!==row.market||!exact)return row;
    const added=exact.net.map((n,i)=>Number.isFinite(row.values[FLOW_HISTORY_INVESTORS[i]]?.net)?null:n);
    if(!added.some(n=>Number.isFinite(n)))return row;
    const bundle=mergeDays(known.get(row.code),{code:row.code,days:[{date,net:added}]},dates);
    const fixed=observationFromDays(row,bundle,dates);
    for(const k of rankingInvestors)if(Number.isFinite(row.values[k].net))fixed.values[k]=row.values[k];
    if(!complete(fixed))return row;
    count++;
    return fixed;
  });
  if(!count)return;
  const improved=buildRankingSnapshot(stocks,rows,dates,prior.startedAt,at);
  return {snapshot:{...prior,groups:improved.groups,collectedAt:at},count};
}
