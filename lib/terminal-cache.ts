// Only coalesce concurrent read-only public-market requests. Never retain user payloads.
export function singleFlight<T>() {
  const active = new Map<string, Promise<T>>();
  return function run(url: string, load: () => Promise<T>) {
    const old = active.get(url);
    if (old) return old;
    const next = load().finally(() => active.delete(url));
    active.set(url, next);
    return next;
  };
}
export const shareable = (url: string) =>
  /^\/api\/(desk\/(radar|atlas)|market\/(stock-flow|comparison|sectors|ranking|futures|terminal|news|cash-flow|disclosures)|ai-research)(\?|$)/.test(url) ||
  url === '/api/desk/dna';
