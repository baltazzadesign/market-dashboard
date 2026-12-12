import { failure, requireMember, output, throttle } from '@/lib/member-store';
import { readTape } from '@/lib/desk-server';
export async function GET(request: Request) {
  try {
    const { id } = await requireMember(request);
    const codes = [
      ...new Set(
        (new URL(request.url).searchParams.get('codes') ?? '').split(',').filter((c) => /^\d{6}$/.test(c)),
      ),
    ].slice(0, 5);
    await throttle('desk-tape:' + id, 75);
    const items = [];
    for (const code of codes) {
      if (request.signal.aborted) break;
      items.push(await readTape(code).catch(() => ({ code, bars: [] })));
    }
    return output({ items });
  } catch (e) {
    return failure(e);
  }
}
