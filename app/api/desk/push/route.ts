import { db, requireMember, input, output, failure, throttle, MemberError } from '@/lib/member-store';
import { checkDevice, signingKeys } from '@/lib/push-desk';
export async function GET(request: Request) {
  try {
    await requireMember(request);
    return output({ key: (await signingKeys()).publicKey });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    const member = await requireMember(request),
      { device, action } = await input(request);
    const id = checkDevice(device),
      own = 'balta_devices?id=eq.' + id + '&member_id=eq.' + member.id;
    if (action === 'status')
      return output({ active: (await db<unknown[]>(own + '&select=id')).length > 0 });
    await throttle('push:' + member.id, 30);
    if (action === 'disable') await db(own, 'DELETE');
    else if (action === 'enable') {
      const ids = await db<{ id: string }[]>('balta_devices?member_id=eq.' + member.id + '&select=id');
      if (ids.length >= 10 && !ids.some((x) => x.id === id))
        throw new MemberError('기기는 최대 10대까지 등록할 수 있습니다.');
      await db(
        'balta_devices',
        'POST',
        {
          id,
          member_id: member.id,
          updated_at: new Date().toISOString(),
          subscription: {
            endpoint: device.endpoint,
            keys: { auth: device.keys.auth, p256dh: device.keys.p256dh },
          },
        },
        'merge',
      );
    } else throw new MemberError('기기 설정을 확인하세요.');
    return output({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
