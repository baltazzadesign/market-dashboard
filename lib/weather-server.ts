import 'server-only';
import { unstable_cache } from 'next/cache';
import { findWeatherRegion, isWeatherFresh, WEATHER_REFRESH_MS, type WeatherResult } from './weather-model';
import { loadKmaWeather } from './weather-kma';

// The key is read only inside server execution; it is never a cache argument or value.
// Time buckets ensure a failed refresh cannot serve a previous successful bucket via SWR.
const cachedWeather = unstable_cache(async (regionId: string, bucket: number): Promise<WeatherResult> => {
  void bucket;
  const region = findWeatherRegion(regionId);
  if (!region) return {status:'unavailable',reason:'no_data'};
  return loadKmaWeather(region, process.env.KMA_API_KEY);
}, ['balta-kma-hub-weather-v2'], {revalidate:600});
const pending = new Map<string, Promise<WeatherResult>>();
export async function getWeather(regionId: string): Promise<WeatherResult> {
  if (!findWeatherRegion(regionId)) return {status:'unavailable',reason:'no_data'};
  const bucket = Math.floor(Date.now() / WEATHER_REFRESH_MS), cacheKey = `${regionId}:${bucket}`;
  let task = pending.get(cacheKey);
  if (!task) {
    task = cachedWeather(regionId, bucket).catch((): WeatherResult => ({status:'unavailable',reason:'upstream_error'}));
    pending.set(cacheKey, task);
    void task.finally(() => pending.delete(cacheKey));
  }
  const result = await task;
  if (result.status === 'ok' && !isWeatherFresh(result.observation)) return {status:'unavailable',reason:'stale'};
  return result;
}
