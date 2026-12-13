import { db, digest } from './member-store';
import { market } from './smart-book';
import { entries, tradingDays, validScreens, type Saved } from './smart-money';
import { pushNow } from './desk-signals';
import { parseAdditionalHolidays } from './market-calendar';
import { deliver } from './push-desk';
import type { Item } from './desk-server';
import type { Rules } from './desk';
import { kstParts } from './balta-model';
// Run only under the authenticated scheduler. Opting in to on-screen notices alone never sends a push.
export async function sendEntries(accounts: Item<Rules>[], date: string, minute: number) {
  const active = new Map(accounts.map((a) => [a.member_id, a.payload]));
  const subscriptions = (
    await db<Item<{ screens: Saved[] }>[]>(
      'balta_desk?slot=eq.smart-screens&select=member_id,payload&limit=1000',
    )
  ).filter(
    (a) =>
      active.has(a.member_id) &&
      validScreens(a.payload.screens) &&
      a.payload.screens.some((s) => s.alert && s.push),
  );
  if (!subscriptions.length) return;
  const { book, prior } = await market();
  if (
    !prior.length ||
    book.date !== tradingDays(date, parseAdditionalHolidays(process.env.MARKET_HOLIDAYS))[1]
  )
    return;
  for (const { member_id: id, payload } of subscriptions) {
    const now = kstParts();
    if (now.date !== date || now.minute > 547) return;
    const rules = active.get(id)!;
    if (
      !pushNow(rules, { id: 'screen', title: '', stamp: '', href: '/alerts' }, Math.max(minute, now.minute))
    )
      continue;
    const matches = entries(
      book.rows,
      prior,
      payload.screens.filter((s) => s.push),
    );
    const count = new Set(matches.flatMap((x) => x.hits.map((v) => v.code))).size;
    if (!count) continue;
    const lock = 'tick-' + date + '-screen-' + digest(id);
    const claim = await db<unknown[]>('balta_dispatch', 'POST', { id: lock, config: {} }, 'ignore');
    if (claim.length) await deliver(id, count);
  }
}
