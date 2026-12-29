import { openMinute } from './market-calendar';
import { db } from './member-store';
import { readTape } from './desk-server';
import type { Tape } from './desk-signals';
import { auditPatch, dueWindows, type Audit } from './market-dna';
import { measure } from './measure';
import { kstParts } from './balta-model';
export async function recordSignal(id: string, code: string, date: string, minute: number, price: number, snapshot?: {reasons?:string[];checks?:unknown;f?:unknown;market?:unknown;ratio?:number|null; estimated?:boolean}) {
  if (!price || price <= 0 || !Number.isFinite(price) || minute < openMinute(date) || minute >= 930) return;
  try {
    await db(
      'balta_signal_audit',
      'POST',
      { member_id: id, trade_date: date, minute, code, price, conditions:snapshot?{reasons:snapshot.reasons,checks:snapshot.checks,f:snapshot.f,market:snapshot.market,ratio:snapshot.ratio,estimated:snapshot.estimated}:null },
      'ignore',
    );
  } catch {
    await measure('server');
  }
}
// Only settle the exact later completed minute. Missing samples stay unknown.
export async function settle(
  now: { date: string; minute: number },
  known: Map<string, Tape>,
  budget: number,
) {
  const { date, minute } = now;
  if (minute < openMinute(date) + 6) return;
  // Revisit older unresolved marks after the close. The provider only returns the 30 bars up to the requested time.
  const recovery = budget > 0 && minute >= 935 && minute % 3 === 2;
  const ranges = dueWindows(minute).map((r) => (recovery ? { ...r, from: openMinute(date) } : r));
  if (!ranges.length) return;
  const filter = ranges
    .map(({ h, from, to }) => `and(p${h}.is.null,minute.gte.${from},minute.lte.${to})`)
    .join(',');
  const dueRows = await db<(Audit & { member_id: string })[]>(
    'balta_signal_audit?trade_date=eq.' + date + '&or=(' + filter + ')&order=minute.asc,code.asc&limit=500',
  );
  const codes = [...new Set(dueRows.map((x) => x.code).filter((code) => !known.has(code)))];
  const limit = Math.min(2, budget, codes.length);
  for (let i = 0; i < limit; i++) {
    const code = codes[(minute + i) % codes.length];
    const targets = dueRows
      .filter((x) => x.code === code)
      .flatMap((x) =>
        ranges.flatMap(({ h }) =>
          x[`p${h}`] == null && x.minute + h <= 930 && x.minute + h < minute ? [x.minute + h] : [],
        ),
      );
    const through = recovery && targets.length ? Math.min(930, Math.min(...targets) + 29) : 930;
    const tape = await readTape(code, through).catch(() => null);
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
