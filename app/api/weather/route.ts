import { detectWeatherRegion, findWeatherRegion, type WeatherPayload, type WeatherResult } from '@/lib/weather-model';
import { getWeather } from '@/lib/weather-server';

export const runtime = 'nodejs';
export const preferredRegion = 'icn1';
export const maxDuration = 15;

export async function GET(request: Request) {
  return handleWeatherRequest(request, getWeather, process.env.VERCEL === '1');
}

async function handleWeatherRequest(request: Request, load: (id: string) => Promise<WeatherResult>, trustedVercel: boolean) {
  const url = new URL(request.url), selected = url.searchParams.get('region');
  const region = selected ? findWeatherRegion(selected) : detectWeatherRegion(request.headers, trustedVercel);
  const headers = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
  if (selected !== null && (!selected || !region || url.searchParams.getAll('region').length !== 1)) return Response.json({status:'unavailable',reason:'invalid_region',region:null}, {status:400,headers});
  if (!region) return Response.json({status:'unavailable',reason:'location_required',region:null}, {headers});
  let result: WeatherResult;
  try { result = await load(region.id); } catch { result = {status:'unavailable',reason:'upstream_error'}; }
  if (result.status === 'unavailable' && result.retryAt !== undefined) {
    Object.assign(headers, {'Retry-After': String(Math.max(1, Math.ceil((result.retryAt - Date.now()) / 1000)))});
  }
  const body: WeatherPayload = {...result,region:{id:region.id,label:region.label,source:selected?'manual':'approximate'}};
  return Response.json(body, {status:result.status === 'ok' ? 200 : 503,headers});
}
