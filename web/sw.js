// 로그인 창은 격리하지 않는다. 편집기와 워커에만 멀티스레드 헤더를 붙이고 어떤 파일도 캐시하지 않는다.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || !req.url.startsWith(self.registration.scope))
    return;
  const url = new URL(req.url);
  const file = url.pathname.split("/").at(-1);
  if (
    !["studio.html", "voice.js", "worker.js", "analysis-worker.js"].includes(
      file,
    ) &&
    req.destination !== "worker"
  )
    return;
  e.respondWith(
    fetch(req).then((r) => {
      if (!r.ok || r.redirected) return r;
      const h = new Headers(r.headers);
      h.set("Cross-Origin-Opener-Policy", "same-origin");
      h.set("Cross-Origin-Embedder-Policy", "require-corp");
      h.set("Cross-Origin-Resource-Policy", "same-origin");
      return new Response(r.body, { status: r.status, headers: h });
    }),
  );
});
