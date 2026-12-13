import { db, failure, requireMember, output, input, throttle, MemberError, uuid } from '@/lib/member-store';
import { readMarketDay } from '@/lib/balta-data';
import { calculateMarketPulse } from '@/lib/market-pulse';
import {
  defaultRules,
  layoutOf,
  validTime,
  validTrade,
  validRules,
  summarize,
  type Ticket,
  type Bookmark,
  type Notice,
} from '@/lib/desk';
import { getOne, getSectors, save, owned, type Item } from '@/lib/desk-server';
import {defaults,validOptions} from '@/lib/desk-options'
import { kstParts } from '@/lib/balta-model';

export async function GET(request: Request) {
  try {
    const { id } = await requireMember(request),
      view = new URL(request.url).searchParams.get('view');
    if (view === 'journal' || view === 'bookmark') {
      const prefix = view === 'journal' ? 'trade' : 'mark';
      const result: unknown[] = [];
      for (let offset = 0; ; offset += 500) {
        const items = await db<Item<Ticket | Bookmark>[]>(
          'balta_desk?member_id=eq.' +
            id +
            '&slot=like.' +
            prefix +
            '-*&select=payload&order=slot.asc&limit=500&offset=' +
            offset,
        );
        result.push(...items.map((t) => t.payload));
        if (items.length < 500) break;
      }
      return output({ items: result });
    }
    if (view === 'alerts') {
      const [rules, inbox] = await Promise.all([
        getOne(id, 'alerts'),
        getOne<{ items: Notice[] }>(id, 'inbox'),
      ]);
      return output({ rules: rules ?? defaultRules, items: inbox?.items ?? [] });
    }
    const [layout,options]=await Promise.all([getOne(id,'layout'),getOne(id,'options')])
    return output({ layout:layoutOf(layout as Parameters<typeof layoutOf>[0]), options:options??defaults, owner:id });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    const { id } = await requireMember(request),
      { kind, value, remove } = await input(request);
    await throttle('desk:' + id, 180);
    if (kind === 'layout') await save(id, 'layout', layoutOf(value));
    else if(kind==='options'&&validOptions(value)){
      const {theme,season,haptic,groups,range,line,index}=value
      await save(id,'options',{theme,season,haptic,groups:groups.map(({name,codes}:{name:string;codes:string[]})=>({name,codes})),range,line,index})
    }
    else if (kind === 'alerts' && validRules(value)) {
      const rules = {
        enabled: value.enabled,
        priority:value.priority??'all',
        quiet:value.quiet?{start:value.quiet.start,end:value.quiet.end}:undefined,
        flow: value.flow,
        delay: value.delay,
        pulse: value.pulse,
        stocks: value.stocks.map(({ code, target, side, ai, volume }) => ({
          code,
          target,
          side,
          ai,
          volume,
        })),
      };
      await save(id, 'alerts', rules);
    } else if (kind === 'trade' || kind === 'mark') {
      const slot = kind + '-' + uuid(value?.id);
      if (remove) {
        await db(owned(id, slot), 'DELETE');
        return output({ ok: true });
      }
      if (kind === 'mark' && validTime(value) && value.minute >= 540 && value.minute <= 1200) {
        await save(id, slot, { id: value.id, date: value.date, minute: value.minute, note: value.note });
      } else if (kind === 'trade' && validTrade(value)) {
        const {
          id: key,
          date,
          minute,
          code,
          name,
          quantity,
          entry,
          exit,
          closed,
          closeMinute,
          pattern,
          mistake,
          note,
        } = value;
        const now = kstParts();
        if (
          date > now.date ||
          (date === now.date && minute > now.minute) ||
          (exit !== null && (closed > now.date || (closed === now.date && closeMinute > now.minute)))
        )
          throw new MemberError('미래 시각은 기록할 수 없습니다.');
        const old = await getOne<Ticket>(id, slot);
        let context = old?.date === date && old.minute === minute ? old.context : '';
        if (!context || context.startsWith('기록 없음')) {
          const [day, sector] = await Promise.all([
            readMarketDay(date, request.signal).catch(() => []),
            getSectors(date).catch(() => null),
          ]);
          const rows = day.filter((r) => r.minute <= minute);
          const last = rows.at(-1);
          context =
            last && minute - last.minute <= 5
              ? summarize(rows, calculateMarketPulse(rows, sector)) + ' · 저장 자료 재산출'
              : '기록 없음 · 진입 전 5분 내 수집 자료 없음';
        }
        await save(id, slot, {
          id: key,
          date,
          minute,
          code,
          name,
          quantity,
          entry,
          exit,
          closed: exit ? closed : '',
          closeMinute: exit ? closeMinute : 0,
          pattern,
          mistake,
          note,
          context,
        });
      } else throw new MemberError('종목코드, 진입·청산 시각과 수량, 가격을 확인하세요.');
    } else throw new MemberError('저장할 설정을 확인하세요.');
    return output({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
