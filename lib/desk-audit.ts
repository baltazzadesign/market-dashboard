import { db } from './member-store';
import { readTape } from './desk-server';
import type { Tape } from './desk-signals';
import { auditPatch, horizons, type Audit } from './market-dna';
import { measure } from './measure';
import { kstParts } from './balta-model';
export async function recordSignal(id: string, code: string, date: string, minute: number, price: number) {
  if (!price || price <= 0 || !Number.isFinite(price) || minute < 540 || minute >= 930) return;
  try {
    await db('balta_signal_audit', 'POST', { member_id: id, trade_date: date, minute, code, price }, 'ignore');
  } catch {
    await measure('server');
  }
}
// Only settle the exact later completed minute. Missing samples stay unknown.
export async function settle(now: { date: string; minute: number }, known: Map<string, Tape>, budget: number) {
  const { date, minute } = now;
  if (minute < 546) return;
  const due = await db<(Audit & { member_id: string })[]>(
    'balta_signal_audit?trade_date=eq.' +
      date +
      '&minute=lte.' +
      (minute - 6) +
      '&minute=gte.' +
      (minute - 89) +
      '&or=(p5.is.null,p15.is.null,p30.is.null,p60.is.null)&order=minute.asc&limit=500',
  );
  const dueRows = due.filter((a) =>
    horizons.some(
      (h) => a[`p${h}`] == null && a.minute + h <= 930 && a.minute + h < minute && minute - a.minute - h <= 29,
    ),
  );
  const codes = [...new Set(dueRows.map((x) => x.code).filter((code) => !known.has(code)))];
  const limit = Math.min(2, budget, codes.length);
  for (let i = 0; i < limit; i++) {
    const code = codes[(minute + i) % codes.length];
    const tape = await readTape(code).catch(() => null);
    if (tape?.date === date) known.set(code, tape);
  }
  if (kstParts().date !== date) return;
  for (let i = 0; i < dueRows.length; i += 10)
    await Promise.all(
      dueRows.slice(i, i + 10).map(async (a) => {
        const set = auditPatch(a, known.get(a.code)?.bars ?? [], minute);
        if (!Object.keys(set).length) return;
        await db(
          'balta_signal_audit?trade_date=eq.' +
            date +
            '&member_id=eq.' +
            a.member_id +
            '&minute=eq.' +
            a.minute +
            '&code=eq.' +
            a.code,
          'PATCH',
          set,
        );
      }),
    );
}
