type Metric = { path: string; count: number; total: number; max: number; errors: number };
const metrics = new Map<string, Metric>();
export function trackApi(path: string, duration: number, status: number) {
  if (!/^\/api\/[a-z/-]+$/.test(path) || !Number.isFinite(duration) || duration < 0) return;
  const m = metrics.get(path) ?? { path, count: 0, total: 0, max: 0, errors: 0 };
  m.count++;
  m.total += duration;
  m.max = Math.max(m.max, duration);
  if (status >= 400) m.errors++;
  metrics.set(path, m);
}
export function usage() {
  return Array.from(metrics.values(), (x) => ({ ...x, mean: x.total / x.count })).sort(
    (a, b) => b.total - a.total,
  );
}
export function projection(capacity: { day: string; db_bytes: number }[], maxMB: number) {
  const last = capacity[0],
    first = capacity.at(-1);
  if (!last || !first || !Number.isFinite(maxMB) || maxMB <= 0) return null;
  const elapsed = (Date.parse(last.day) - Date.parse(first.day)) / 86400000;
  if (!(elapsed >= 3)) return null;
  const daily = (last.db_bytes - first.db_bytes) / elapsed / 1e6;
  return {
    daily,
    remaining: daily > 0 ? Math.max(0, Math.floor((maxMB - last.db_bytes / 1e6) / daily)) : null,
  };
}
