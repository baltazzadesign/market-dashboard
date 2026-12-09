import type { TestContext } from 'node:test';
import { createHash } from 'node:crypto';

const token = 'a'.repeat(64);
const tokenHash = createHash('sha256').update(token).digest('hex');

export function memberSession(t: TestContext, marketFetch?: typeof fetch) {
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const originalFetch = globalThis.fetch;
  process.env.SUPABASE_URL = 'https://member-fixture.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture';
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
  });
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin === process.env.SUPABASE_URL) {
      if (url.pathname === '/rest/v1/balta_sessions') {
        return Response.json(url.searchParams.get('token_hash') === 'eq.' + tokenHash ? [{ member_id: 'fixture' }] : []);
      }
      if (url.pathname === '/rest/v1/balta_members' && url.searchParams.get('id') === 'eq.fixture') {
        return Response.json([{ id: 'fixture', status: 'active', role: 'member', rank: 1, auto_rank: false }]);
      }
    }
    if (marketFetch) return marketFetch(input, init);
    throw new Error('Unexpected data request in validation test');
  };
  return { cookie: 'balta_session=' + token };
}
