import { regularOpen, getKrxMarketStatus, maintainedCalendar, marketClosedReason } from './market-calendar';
import type { AiRun } from './balta-ai-dashboard';

export type MotionLevel = 'OFF' | 'LOW' | 'HIGH';
export const MOTION_KEY = 'balta.motion.v1';
export function motionLevel(preference: MotionLevel | null, reduced: boolean, mobile: boolean): MotionLevel {
  if (reduced || preference === 'OFF') return 'OFF';
  return mobile ? 'LOW' : preference ?? 'HIGH';
}
export function liveSession(now: number, holidays: readonly string[] = []) {
  const status = getKrxMarketStatus(new Date(now), holidays);
  const hour = Number(status.time.slice(0, 2));
  const lighting = hour >= 6 && hour < 10 ? 'morning' : hour >= 19 || hour < 6 ? 'night' : 'day';
  return { ...status, lighting, theme: status.closedReason ? 'closed' : status.session === 'REGULAR' ? 'regular' : status.session !== 'CLOSED' ? 'after' : status.time < regularOpen(status.tradeDate) ? 'preopen' : 'closed' };
}
export function freshMarketRecord(date: string, time: string, now: number, holidays: readonly string[] = []) {
  if (!now || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return false;
  const current = liveSession(now, holidays);
  const age = now - Date.parse(`${date}T${time}:00+09:00`);
  return current.session === 'REGULAR' && date === current.tradeDate && time >= regularOpen(date) && time < '15:30' && age >= 0 && age <= 5 * 60_000;
}
// Only promise an opening within the maintained annual exchange calendar.
export function nextMarketOpen(now: number, holidays: readonly string[] = []): number | null {
  const current = liveSession(now, holidays);
  if (!maintainedCalendar(current.tradeDate)) return null;
  const day = new Date(current.tradeDate + 'T00:00:00Z');
  for (let i = 0; i < 15; i++, day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    if (!maintainedCalendar(date)) return null;
    const opening = Date.parse(date + 'T' + regularOpen(date) + ':00+09:00');
    if (opening > now && !marketClosedReason(date, holidays)) return opening;
  }
  return null;
}
export function flowParticleCount(value: number | null | undefined, level: MotionLevel) {
  if (level === 'OFF' || value == null || !Number.isFinite(value) || value === 0) return 0;
  if (level === 'LOW') return 1;
  return Math.min(7, 1 + Math.floor(Math.log10(Math.abs(value) + 1)));
}
export type ResearchMotionState = 'loading' | 'scanning' | 'verifying' | 'complete' | 'partial' | 'waiting' | 'unknown';
export function researchMotionState(runs: readonly AiRun[], now: number, loading = false, error = false): ResearchMotionState {
  if (error) return 'unknown';
  if (loading) return 'loading';
  const run = [...runs].sort((a, b) => b.executed_at.localeCompare(a.executed_at))[0];
  if (!run) return 'waiting';
  const age = now - Date.parse(run.executed_at);
  if (run.result === 'incomplete' && run.details.reason === 'EXECUTION_STARTED') {
    // A start record is evidence of a start, not a perpetual heartbeat.
    if (age < 0 || age > 10 * 60_000 || !Number.isFinite(age)) return 'unknown';
    return run.phase === 'morning' ? 'scanning' : 'verifying';
  }
  if (run.result === 'complete') return 'complete';
  return run.result === 'incomplete' ? 'partial' : 'waiting';
}
