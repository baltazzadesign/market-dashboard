export const release = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || 'local';
export async function measure(
  category: 'request' | 'browser' | 'http' | 'server' | 'radar' | 'retry',
  amount = 1,
) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY,
    url = process.env.SUPABASE_URL?.replace(/(\/rest\/v1)?\/?$/, '');
  if (!key || !url || process.env.VERCEL_ENV !== 'production' || amount <= 0) return;
  try {
    const r = await fetch(url + '/rest/v1/rpc/balta_count', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + key },
      body: JSON.stringify({ build: release, category, amount }),
      signal: AbortSignal.timeout(2500),
      cache: 'no-store',
    });
    if (!r.ok) console.warn('metric unavailable', r.status);
  } catch {
    /* Metrics cannot block the underlying feature. */
  }
}
