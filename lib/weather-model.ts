export const WEATHER_REFRESH_MS = 10 * 60 * 1000;
export const WEATHER_RETRY_MS = 60 * 1000;
export const WEATHER_MAX_AGE_MS = 80 * 60 * 1000;
export type Precipitation = 'none' | 'rain' | 'snow' | 'sleet';
export type WeatherRegion = { id: string; label: string; lat: number; lon: number };
// Bounded representative cities keep the shared upstream cache within a useful quota budget.
// These are city-centre observations, never a claim of GPS-level local weather.
export const WEATHER_REGIONS: readonly WeatherRegion[] = [
  {id:'seoul',label:'서울',lat:37.5665,lon:126.978},
  {id:'incheon',label:'인천',lat:37.4563,lon:126.7052},
  {id:'suwon',label:'수원',lat:37.2636,lon:127.0286},
  {id:'uijeongbu',label:'의정부',lat:37.7381,lon:127.0337},
  {id:'chuncheon',label:'춘천',lat:37.8813,lon:127.73},
  {id:'wonju',label:'원주',lat:37.3422,lon:127.9202},
  {id:'gangneung',label:'강릉',lat:37.7519,lon:128.8761},
  {id:'sokcho',label:'속초',lat:38.207,lon:128.5918},
  {id:'daejeon',label:'대전',lat:36.3504,lon:127.3845},
  {id:'sejong',label:'세종',lat:36.4801,lon:127.289},
  {id:'cheongju',label:'청주',lat:36.6424,lon:127.489},
  {id:'chungju',label:'충주',lat:36.991,lon:127.926},
  {id:'cheonan',label:'천안',lat:36.8151,lon:127.1139},
  {id:'seosan',label:'서산',lat:36.7845,lon:126.4503},
  {id:'jeonju',label:'전주',lat:35.8242,lon:127.148},
  {id:'gunsan',label:'군산',lat:35.9677,lon:126.7366},
  {id:'gwangju',label:'광주',lat:35.1595,lon:126.8526},
  {id:'mokpo',label:'목포',lat:34.8118,lon:126.3922},
  {id:'yeosu',label:'여수',lat:34.7604,lon:127.6622},
  {id:'daegu',label:'대구',lat:35.8714,lon:128.6014},
  {id:'andong',label:'안동',lat:36.5684,lon:128.7294},
  {id:'pohang',label:'포항',lat:36.019,lon:129.3435},
  {id:'busan',label:'부산',lat:35.1796,lon:129.0756},
  {id:'ulsan',label:'울산',lat:35.5384,lon:129.3114},
  {id:'changwon',label:'창원',lat:35.228,lon:128.6811},
  {id:'jinju',label:'진주',lat:35.18,lon:128.1076},
  {id:'jeju',label:'제주',lat:33.4996,lon:126.5312},
  {id:'seogwipo',label:'서귀포',lat:33.2541,lon:126.56},
  {id:'ulleung',label:'울릉',lat:37.4845,lon:130.9057},
];
export function findWeatherRegion(id: string) { return WEATHER_REGIONS.find(region => region.id === id); }

// KMA's Lambert Conformal Conic DFS conversion (5 km, standard parallels 30/60).
export function toKmaGrid(lat: number, lon: number) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 31.65 || lat > 43.4 || lon < 123.3 || lon > 132.8) throw new Error('Unsupported coordinates');
  const rad = Math.PI / 180, re = 6371.00877 / 5;
  const slat1 = 30 * rad, slat2 = 60 * rad;
  const sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(Math.tan(Math.PI / 4 + slat2 / 2) / Math.tan(Math.PI / 4 + slat1 / 2));
  const sf = Math.pow(Math.tan(Math.PI / 4 + slat1 / 2), sn) * Math.cos(slat1) / sn;
  const ro = re * sf / Math.pow(Math.tan(Math.PI / 4 + 38 * rad / 2), sn);
  const ra = re * sf / Math.pow(Math.tan(Math.PI / 4 + lat * rad / 2), sn);
  const theta = (lon - 126) * rad * sn;
  return { nx: Math.floor(ra * Math.sin(theta) + 43 + 0.5), ny: Math.floor(ro - ra * Math.cos(theta) + 136 + 0.5) };
}

export function detectWeatherRegion(headers: Headers, trustedVercel: boolean) {
  if (!trustedVercel || headers.get('x-vercel-ip-country') !== 'KR') return null;
  const latText = headers.get('x-vercel-ip-latitude'), lonText = headers.get('x-vercel-ip-longitude');
  if (!latText?.trim() || !lonText?.trim()) return null;
  const lat = Number(latText), lon = Number(lonText);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 33 || lat > 38.7 || lon < 124.5 || lon > 132) return null;
  const distance = (r: WeatherRegion) => Math.hypot((lat - r.lat) * 111, (lon - r.lon) * 88);
  const nearest = WEATHER_REGIONS.reduce((a, b) => distance(a) < distance(b) ? a : b);
  return distance(nearest) <= 90 ? nearest : null;
}

export function precipitationFromCode(code: number): Precipitation | null {
  if (code === 0) return 'none';
  if ([1, 4, 5].includes(code)) return 'rain';
  if ([3, 7].includes(code)) return 'snow';
  if ([2, 6].includes(code)) return 'sleet';
  return null;
}
export const precipitationLabels: Record<Precipitation, string> = {none:'강수 없음',rain:'비',snow:'눈',sleet:'진눈깨비'};
export function weatherIntensity(mm: number | null): 'light' | 'moderate' | 'heavy' {
  return mm === null || mm < 3 ? 'light' : mm < 15 ? 'moderate' : 'heavy';
}
export function weatherParticleCount(mm: number | null, mobile: boolean) {
  const count = {light:18,moderate:36,heavy:60}[weatherIntensity(mm)];
  return mobile ? Math.min(24, Math.ceil(count / 2)) : count;
}
export function kmaBaseTime(now: number) {
  // Current hour is available after :10 KST. Hourly records are revised every ten minutes.
  const kst = new Date(now + 9 * 3600000 - 10 * 60000);
  return {baseDate:kst.toISOString().slice(0,10).replaceAll('-',''),baseTime:String(kst.getUTCHours()).padStart(2,'0')+'00'};
}
export type WeatherObservation = {
  precipitation: Precipitation; temperatureC: number; precipitationMm: number | null;
  observedAt: string; fetchedAt: string; validUntil: string;
};
export type WeatherFailure = 'not_configured' | 'upstream_error' | 'no_data' | 'stale';
export type WeatherResult = {status:'ok'; observation:WeatherObservation} | {status:'unavailable'; reason:WeatherFailure; retryAt?:number};
export type WeatherPayload = {
  region: {id:string; label:string; source:'manual'|'approximate'} | null;
  status: 'ok' | 'unavailable'; observation?: WeatherObservation;
  reason?: WeatherFailure | 'location_required' | 'invalid_region';
};
export function isWeatherFresh(observation: WeatherObservation, now = Date.now()) {
  const observed = Date.parse(observation.observedAt), fetched = Date.parse(observation.fetchedAt), expires = Date.parse(observation.validUntil);
  return Number.isFinite(observed) && Number.isFinite(fetched) && Number.isFinite(expires) &&
    observed <= now && fetched <= now + 60000 && now - observed < WEATHER_MAX_AGE_MS &&
    now - fetched < WEATHER_REFRESH_MS && now < expires;
}
