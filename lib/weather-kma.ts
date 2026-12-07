import { get } from 'node:https';
import { kmaBaseTime, toKmaGrid, precipitationFromCode, WEATHER_MAX_AGE_MS, WEATHER_REFRESH_MS, type WeatherRegion, type WeatherResult } from './weather-model';

type KmaItem = {baseDate?:unknown; baseTime?:unknown; nx?:unknown; ny?:unknown; category?:unknown; obsrValue?:unknown};
type KmaBody = {response?:{header?:{resultCode?:unknown};body?:{items?:{item?:KmaItem[]}}}};
export type KmaTransport = (url: URL) => Promise<unknown>;

// Native HTTPS avoids Next's fetch URL tracing/caching a URL containing authKey.
// Never log/rethrow the raw request, upstream body or error (all may contain credentials).
export const requestKma: KmaTransport = url => new Promise((resolve, reject) => {
  const request = get(url, {headers:{Accept:'application/json'}}, response => {
    let body = '';
    if (response.statusCode !== 200) { console.warn("KMA weather HTTP status", response.statusCode); response.resume(); reject(new Error('KMA unavailable')); return; }
    response.setEncoding('utf8');
    response.on('data', (chunk: string) => { body += chunk; if (body.length > 100000) request.destroy(new Error('KMA unavailable')); });
    response.on('end', () => { try { resolve(JSON.parse(body)); } catch { reject(new Error('KMA unavailable')); } });
    response.on('error', () => reject(new Error('KMA unavailable')));
  });
  const timer = setTimeout(() => request.destroy(new Error('KMA unavailable')), 5000);
  request.on('close', () => clearTimeout(timer));
  request.on('error', () => reject(new Error('KMA unavailable')));
});

function numeric(value: unknown) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const result = Number(value);
  return Number.isFinite(result) && Math.abs(result) < 900 ? result : null;
}
function parse(data: unknown, base: ReturnType<typeof kmaBaseTime>, grid: ReturnType<typeof toKmaGrid>, now: number): WeatherResult {
  const response = (data as KmaBody | null)?.response;
  if (String(response?.header?.resultCode) === '03') return {status:'unavailable',reason:'no_data'};
  if (String(response?.header?.resultCode) !== '00') {
    const code = String(response?.header?.resultCode);
    console.warn('KMA weather result', /^[0-9]{2}$/.test(code) ? code : 'unexpected_format');
    return {status:'unavailable',reason:'upstream_error'};
  }
  const items = response?.body?.items?.item;
  if (!Array.isArray(items) || !items.length) return {status:'unavailable',reason:'no_data'};
  const matching = items.filter(i => i.baseDate === base.baseDate && i.baseTime === base.baseTime && Number(i.nx) === grid.nx && Number(i.ny) === grid.ny);
  const value = (category: string) => {const entries = matching.filter(i => i.category === category); return entries.length === 1 ? numeric(entries[0].obsrValue) : null;};
  const temperatureC = value('T1H'), pty = value('PTY'), rn1 = value('RN1');
  const precipitation = pty === null ? null : precipitationFromCode(pty);
  if (temperatureC === null || temperatureC < -60 || temperatureC > 60 || precipitation === null) return {status:'unavailable',reason:'no_data'};
  const date = base.baseDate, time = base.baseTime;
  const observed = Date.parse(`${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6,8)}T${time.slice(0,2)}:00:00+09:00`);
  if (!Number.isFinite(observed) || observed > now || now - observed >= WEATHER_MAX_AGE_MS) return {status:'unavailable',reason:'stale'};
  return {status:'ok',observation:{temperatureC,precipitation,precipitationMm:rn1 !== null && rn1 >= 0 ? rn1 : null,
    observedAt:new Date(observed).toISOString(),fetchedAt:new Date(now).toISOString(),
    validUntil:new Date(Math.min(now + WEATHER_REFRESH_MS, observed + WEATHER_MAX_AGE_MS)).toISOString()}};
}

export async function loadKmaWeather(region: WeatherRegion, key: string | undefined, now = Date.now(), transport: KmaTransport = requestKma): Promise<WeatherResult> {
  if (!key?.trim()) return {status:'unavailable',reason:'not_configured'};
  const grid = toKmaGrid(region.lat, region.lon);
  // At most one previous-hour fallback, only when the current observation has not arrived.
  for (let attempt = 0; attempt < 2; attempt++) {
    const base = kmaBaseTime(now - attempt * 3600000);
    const url = new URL('https://apihub.kma.go.kr/api/typ02/openApi/VilageFcstInfoService_2.0/getUltraSrtNcst');
    url.search = new URLSearchParams({authKey:key.trim(),pageNo:'1',numOfRows:'20',dataType:'JSON',base_date:base.baseDate,base_time:base.baseTime,nx:String(grid.nx),ny:String(grid.ny)}).toString();
    try {
      const result = parse(await transport(url), base, grid, now);
      if (result.status === 'ok' || result.reason !== 'no_data' || attempt === 1) return result;
      // Never request a fallback already too old to display.
      const previous = kmaBaseTime(now - 3600000);
      const stamp = Date.parse(`${previous.baseDate.slice(0,4)}-${previous.baseDate.slice(4,6)}-${previous.baseDate.slice(6,8)}T${previous.baseTime.slice(0,2)}:00:00+09:00`);
      if (now - stamp >= WEATHER_MAX_AGE_MS) return result;
    } catch { return {status:'unavailable',reason:'upstream_error'}; }
  }
  return {status:'unavailable',reason:'no_data'};
}
