import 'server-only';
import { unstable_cache } from 'next/cache';
import { findWeatherRegion, isWeatherFresh, WEATHER_REFRESH_MS, WEATHER_RETRY_MS, type WeatherResult } from './weather-model';
import { loadKmaWeather } from './weather-kma';

// The key is read only inside server execution; it is never a cache argument or value.
// Time buckets ensure a failed refresh cannot serve a previous successful bucket via SWR.
const cachedWeather = unstable_cache(async (regionId: string, bucket: number, attempt: 'initial' | 'retry'): Promise<WeatherResult> => {
  const region = findWeatherRegion(regionId);
  if (!region) return {status:'unavailable',reason:'no_data'};
  const result = await loadKmaWeather(region, process.env.KMA_API_KEY);
  if (result.status === 'ok') return result;
  const nextBucket = (bucket + 1) * WEATHER_REFRESH_MS;
  const retrySoon = attempt === 'initial' && result.reason !== 'not_configured';
  return {...result, retryAt: retrySoon ? Math.min(Date.now() + WEATHER_RETRY_MS, nextBucket) : nextBucket};
}, ['balta-kma-hub-weather-v3'], {revalidate:600});
const pending = new Map<string, Promise<WeatherResult>>();
export async function getWeather(regionId: string): Promise<WeatherResult> {
  if (!findWeatherRegion(regionId)) return {status:'unavailable',reason:'no_data'};
  const bucket = Math.floor(Date.now() / WEATHER_REFRESH_MS), cacheKey = `${regionId}:${bucket}`;
  let task = pending.get(cacheKey);
  if (!task) {
    task = cachedWeather(regionId, bucket, 'initial').then(result => {
      const now = Date.now();
      if (result.status === 'unavailable' && result.retryAt !== undefined &&
          now >= result.retryAt && now < (bucket + 1) * WEATHER_REFRESH_MS) {
        return cachedWeather(regionId, bucket, 'retry');
      }
      return result;
    }).catch((): WeatherResult => ({status:'unavailable',reason:'upstream_error'}));
    pending.set(cacheKey, task);
    void task.finally(() => pending.delete(cacheKey));
  }
  const result = await task;
  if (result.status === 'ok' && !isWeatherFresh(result.observation)) return {status:'unavailable',reason:'stale'};
  return result;
}
