import { screenEntries } from '@/lib/screen-quotes';
export const maxDuration = 60;
import { failure, requireMember, output, input, throttle, MemberError } from '@/lib/member-store';
import { getOne, save } from '@/lib/desk-server';
import { market } from '@/lib/smart-book';
import { validScreens, type Saved } from '@/lib/smart-money';
export async function GET(request: Request) {
  try {
    const { id } = await requireMember(request);
    const params = new URL(request.url).searchParams;
    const code = params.get('code');
    if (code !== null && !/^\d{6}$/.test(code)) throw new MemberError('종목코드를 확인하세요.');
    if (code !== null) {
      const {
        book: { rows, ...meta },
      } = await market();
      return output({ ...meta, row: rows.find((r) => r.code === code) ?? null });
    }
    const saved = (await getOne<{ screens: Saved[] }>(id, 'smart-screens'))?.screens ?? [];
    if (!validScreens(saved)) throw new MemberError('저장된 조건식을 확인하세요.');
    if (params.get('view') === 'alerts') {
      if (!saved.some((s) => s.alert)) return output({ date: '', items: [] });
      if (saved.some(s=>s.alert && s.price)) await throttle('screen-prices:'+id, 6);
      const { book, prior } = await market();
      return output({ date: book.date, items: await screenEntries(book,prior,saved) });
    }
    return output({ book: (await market()).book, saved });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    const { id } = await requireMember(request);
    const screens = (await input(request))?.screens;
    if (!validScreens(screens))
      throw new MemberError('조건식 이름과 기준값을 확인하세요. 최대 12개까지 저장됩니다.');
    await throttle('smart-screens:' + id, 90);
    await save(id, 'smart-screens', {
      screens: screens.map(({ name, market, mode, rules, alert, push, price }) => ({
        name,
        market,
        mode,
        alert,
        push: push === true,
        ...(price ? { price } : {}),
        rules: rules.map(({ field, op, value }) => ({ field, op, value })),
      })),
    });
    return output({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
