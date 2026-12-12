// Never cache member pages or trading data. Display only a count on lock screens.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate' || event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="background:#090a0c;color:#edcd92;padding:3rem;font:16px system-ui"><h1>발타툴</h1>네트워크 연결을 확인하세요.<p><a style="color:white" href="/">다시 연결</a></p></body></html>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
        ),
    ),
  );
});
self.addEventListener('push', (event) => {
  const count = Number(event.data?.json()?.count) || 1;
  event.waitUntil(
    self.registration.showNotification('발타툴', {
      body: '새 시장 알림 ' + count + '건을 확인하세요.',
      icon: '/assets/crown-192.png',
      tag: 'balta-alerts',
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/alerts'));
});
