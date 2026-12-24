import { kstParts, moveDate } from './balta-model';
import { marketClosedReason } from './market-calendar';
import type { AiRun } from './balta-ai-dashboard';

export function evaluationState(day:string, horizon:number, now:Date, holidays:string[], runs:AiRun[]) {
  let due=day;
  for(let n=0, i=0; n<horizon && i<60; i++) {
    due=moveDate(due,1);
    if (!marketClosedReason(due,holidays)) n++;
  }
  const {date,minute}=kstParts(now);
  if (due>date || (due===date && minute<930)) return {label:'대기',why:due+' 종가 확인 전'};
  const run=runs.find(r=>r.trade_date===due && r.phase==='close');
  if (!run) return {label:'미확인',why:due+' 오후 실행 기록 미확인'};
  const why=run.result==='skipped'?'오후 평가 건너뜀':run.result==='incomplete'?'오후 평가 일부 미완료':'종목별 평가값 미확인';
  return {label:'미평가',why:due+' '+why};
}

export function changeNote(current:number|null, previous:number|null, base:string) {
  if (current===null || previous===null || !Number.isFinite(current) || !Number.isFinite(previous))
    return base+' 비교 자료 부족';
  const diff = current - previous;
  if (!diff) return base+'과 동일';
  const size = Math.abs(diff)/1e8;
  const amount = size < 0.1 ? '0.1억 원 미만' : size.toLocaleString('ko-KR',{maximumFractionDigits:1})+'억 원';
  return base+' 대비 '+amount+' '+(diff>0?'증가':'감소');
}
