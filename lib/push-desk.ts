import type webpush from 'web-push';
import { db, digest, MemberError } from './member-store';
type Pair = { privateKey: string; publicKey: string };
export async function signingKeys() {
  const lookup = async () =>
    (await db<{ config: Pair }[]>('balta_dispatch?id=eq.vapid&select=config'))[0]?.config;
  let config = await lookup();
  if (!config) {
    const {default:webpush} = await import('web-push');
    await db('balta_dispatch', 'POST', { id: 'vapid', config: webpush.generateVAPIDKeys() }, 'ignore');
    config = await lookup();
  }
  if (!config) throw new MemberError('푸시 준비 중입니다.', 503);
  return config;
}
export function checkDevice(d: webpush.PushSubscription) {
  let u: URL;
  try {
    u = new URL(d.endpoint);
  } catch {
    throw new MemberError('기기 등록 주소를 확인하세요.');
  }
  if (
    u.protocol !== 'https:' ||
    u.port ||
    u.username ||
    u.password ||
    u.hash ||
    d.endpoint.length > 2048 ||
    !/^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/.test(
      u.hostname,
    ) ||
    !/^[-\w]{87}$/.test(d.keys?.p256dh) ||
    !/^[-\w]{22}$/.test(d.keys?.auth)
  )
    throw new MemberError('지원하지 않는 기기 구독입니다.');
  return digest(d.endpoint);
}
export async function deliver(id: string, count: number) {
  const devices = await db<{ id: string; subscription: webpush.PushSubscription }[]>(
    'balta_devices?member_id=eq.' + id + '&select=id,subscription&limit=10',
  );
  if (!devices.length) return;
  const keys = await signingKeys();
  const {default:webpush} = await import('web-push');
  await Promise.allSettled(
    devices.map(async (device) => {
      checkDevice(device.subscription);
      try {
        await webpush.sendNotification(device.subscription, JSON.stringify({ count }), {
          TTL: 180,
          timeout: 5000,
          vapidDetails: { subject: 'https://www.baltatool.com', ...keys },
        });
      } catch (e) {
        if ([404, 410].includes((e as { statusCode: number }).statusCode))
          await db('balta_devices?id=eq.' + device.id + '&member_id=eq.' + id, 'DELETE');
      }
    }),
  );
}
