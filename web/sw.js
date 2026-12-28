// 서비스 워커: 여러 코어를 쓸 수 있게 응답에 허가를 붙이고, 한 번 연 웹앱은 인터넷 없이도 열리게 한다
const CACHE = 'gyeol-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
const apart = r => { if (!r || r.status === 0) return r; const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); };
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  if (u.pathname.includes('/voice/')) return e.respondWith(fetch(q).then(apart)); // 음원은 앱이 직접 보관한다
  e.respondWith((async () => {
    const c = await caches.open(CACHE), key = u.origin + u.pathname, big = u.pathname.includes('/ort/') || u.pathname.endsWith('.woff2'), old = await c.match(key); if (big && old) return apart(old); // 큰 파일은 이름에 버전이 있어 한 번만 받는다
    try { const r = await fetch(q.mode === 'navigate' ? q.url : q, { cache: 'no-cache' }); if (r.ok) { await c.put(key, r.clone()); if (big) for (const k of await c.keys()) if (k.url.includes('/ort/') && u.pathname.includes('/ort/') && k.url.split('/ort/')[1].split('/')[0] !== key.split('/ort/')[1].split('/')[0]) await c.delete(k); } return apart(r); }
    catch (x) { if (old) return apart(old); throw x; }
  })());
});
