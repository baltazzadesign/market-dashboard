import { exchangeClosures } from '@/lib/futures-store';
import { openMinute } from '@/lib/market-calendar';
import {sendEntries} from '@/lib/screen-push';
import { after } from 'next/server';
import { settle, recordSignal } from '@/lib/desk-audit';
import { measure } from '@/lib/measure';
import { pushNow } from '@/lib/desk-signals';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { db, output, failure } from '@/lib/member-store';
import { readMarketDay } from '@/lib/balta-data';
import { calculateMarketPulse } from '@/lib/market-pulse';
import { kstParts } from '@/lib/balta-model';
import { marketClosedReason, parseAdditionalHolidays } from '@/lib/market-calendar';
import { getSectors, getOne, readTape, save, type Item } from '@/lib/desk-server';
import { evaluate, type Inbox, type Tape } from '@/lib/desk-signals';
import { type Rules, validRules, unique } from '@/lib/desk';
import { deliver } from '@/lib/push-desk';
import { assessSymbol } from '@/lib/desk-assessment';
export const maxDuration = 60;
export async function POST(request: Request) {
  const deny = () => output({ ok: false }, 403);
  const at = request.headers.get('x-balta-at') ?? '',
    proof = request.headers.get('x-balta-proof') ?? '';
  if (!/^\d{10}$/.test(at) || Math.abs(Date.now() / 1000 - Number(at)) > 55 || !/^[a-f0-9]{64}$/.test(proof))
    return deny();
  try {
    const [{ config }] = await db<{ config: { secret: string } }[]>(
      'balta_dispatch?select=config&id=eq.scheduler',
    );
    if (!timingSafeEqual(createHmac('sha256', config.secret).update(at).digest(), Buffer.from(proof, 'hex')))
      return deny();
    const now = kstParts(),
      { date, minute } = now;
    if (
      minute < openMinute(date) ||
      minute > 959 ||
      marketClosedReason(date, await exchangeClosures(parseAdditionalHolidays(process.env.MARKET_HOLIDAYS)))
    )
      return output({ ok: true });
    const lock = 'tick-' + date + '-' + minute;
    if (!(await db<unknown[]>('balta_dispatch', 'POST', { id: lock, config: {} }, 'ignore')).length)
      return output({ ok: true });
    const tapes = new Map<string, Tape>();
    let budget = 32;
    after(async () => {
      try {
        await settle(now, tapes, budget);
      } catch {
        await measure('server');
      }
    });
    // Post-close retries only settle missing marks. Do not evaluate or deliver alerts.
    if (minute > 931) return output({ ok: true });
    const accounts = (
      await db<Item<Rules>[]>(
        'balta_desk?slot=eq.alerts&payload->>enabled=eq.true&select=member_id,payload,balta_members!inner(status)&balta_members.status=eq.active',
      )
    ).filter((x) => validRules(x.payload) && x.payload.enabled);
    if (!accounts.length) return output({ ok: true });
    if(minute>=openMinute(date)+5&&minute<=openMinute(date)+7)after(async()=>{try{await sendEntries(accounts,date,minute)}catch{await measure('server')}});
    const [day, sector] = await Promise.all([
      readMarketDay(date).catch(() => []),
      getSectors(date).catch(() => null),
    ]);
    const rows = day.filter((r) => r.session === 'REGULAR' && r.minute <= minute),
      pulse = calculateMarketPulse(rows, sector);
    const stocks = accounts
      .flatMap((x) => x.payload.stocks)
      .filter((s) => s.ai || s.volume > 0 || s.target > 0);
    const codes = unique(stocks.map((s) => s.code));
    // Rotate a bounded number of jobs so subscription growth cannot exhaust the quote provider.

    const started = Date.now();
    for (let i = 0; i < codes.length && budget > 0; i++) {
      if (Date.now() - started > 27000) break;
      const code = codes[(minute + i) % codes.length];
      const ai = stocks.some((s) => s.code === code && s.ai);
      if (ai && budget < 9) continue;
      budget -= ai ? 9 : 1;
      try {
        const tape = ai
          ? await (await assessSymbol(code, now, minute < 930, Promise.resolve(pulse))).json()
          : await readTape(code);
        if (Array.isArray(tape.bars)) tapes.set(code, tape);
      } catch {
        /* Retain previous trigger state when a quote source is missing. */
      }
    }
    let updated = 0,
      failed = 0;
    for (let i = 0; i < accounts.length; i += 8)
      await Promise.allSettled(
        accounts.slice(i, i + 8).map(async ({ member_id: id, payload: rules }) => {
          const old = await getOne<Inbox>(id, 'inbox');
          if (old?.date === date && old.minute >= minute) return;
          const { fresh, inbox } = evaluate(rules, old, now, rows, pulse, tapes);
          if (!fresh.length && old?.date === date && String(inbox.active) === String(old.active)) return;
          await save(id, 'inbox', inbox);
          updated++;
          for (const item of rules.stocks) {
            const tape = tapes.get(item.code),
              latest = tape?.bars.at(-1);
            if (
              item.ai &&
              tape?.candidate &&
              latest?.minute === minute - 1 &&
              fresh.some((n) => n.id.endsWith('-ai' + item.code))
            )
              await recordSignal(id, item.code, date, latest.minute, latest.close, tape as Parameters<typeof recordSignal>[5]);
          }
          const planned = fresh.filter((n) => pushNow(rules, n, minute));
          if (planned.length) await deliver(id, planned.length);
        }),
      ).then((results) => {
        failed += results.filter((x) => x.status === 'rejected').length;
      });
    return output({ ok: failed === 0, updated, failed }, failed ? 502 : 200);
  } catch (e) {
    return failure(e);
  }
}
