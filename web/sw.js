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

// 현재 페이지에서 시작한 로그인만 인정한다. 토큰과 계정 정보는 디스크에 쓰지 않는다.
import { config } from "./settings.js";
import { verifyGoogle } from "./verify.js?v=0.4.7";
const challenges = new Map(), passes = new Map();
const nonce = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2,'0')).join('');
const digest = async data => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(data))));
function reserve(event, map, key, value, ms) {
  // 확인 창이나 탭이 닫히면 만료한다. 워커가 중단되면 재로그인이 필요하다.
  if (map.size >= 32) throw Error();
  let resolve;
  const done = new Promise(r => resolve = r);
  const finish = () => { clearTimeout(timer); map.delete(key); resolve(); };
  const timer = setTimeout(finish, ms);
  map.set(key, { value, finish });
  event.waitUntil(done);
}
function take(map, key) {
  const item = map.get(key);
  if (!item) throw Error();
  item.finish();
  return item.value;
}
async function processLogin(event) {
  const { source, data } = event, url = new URL(source.url);
  if (!isSecureContext || url.origin !== config.origin || self.location.origin !== config.origin ||
      source.type !== "window" || source.frameType !== "top-level" ||
      !["/gyeol/", "/GOALOID/"].includes(new URL(self.registration.scope).pathname)) throw Error();
  const root = new URL(self.registration.scope).pathname;
  if (data.action === "redeem") {
    if (url.pathname !== root + "studio.html") throw Error();
    const pass = take(passes, data.id);
    if (Date.now() >= pass.until || Date.now() < pass.at) throw Error();
    return pass;
  }
  if (url.pathname !== root && url.pathname !== root + "index.html") throw Error();
  if (data.action === "begin") {
    challenges.get(source.id)?.finish();
    const id = nonce();
    reserve(event, challenges, source.id, { id, at: Date.now() }, 300000);
    return id;
  }
  if (data.action !== "confirm") throw Error();
  const challenge = take(challenges, source.id);
  const p = await verifyGoogle(data.credential, challenge.id, config.clientId);
  const at = Date.now(), until = Math.min(at + 120000, p.exp * 1000);
  if (at < challenge.at || at - challenge.at >= 300000 || until <= at) throw Error();
  const pass = { at, until };
  if (typeof data.salt === "string" && /^[a-f0-9]{64}$/.test(data.salt)) {
    const ctx = [data.salt, config.origin, root, config.clientId, p.sub];
    // 저장용 가명과 암호화 추가 인증 데이터는 별도로 계산한다.
    pass.salt = data.salt;
    pass.tag = Array.from(await digest(["visit47", ...ctx]), b=>b.toString(16).padStart(2,"0")).join("");
    pass.binding = await digest(["bind47", ...ctx]);
  }
  const id = nonce();
  reserve(event, passes, id, pass, until - at);
  return id;
}
self.addEventListener("message", event => {
  if (event.data?.protocol !== "goacaloid-47" || !event.ports[0]) return;
  const reply = event.ports[0];
  event.waitUntil(processLogin(event).then(result => reply.postMessage(result), () => reply.postMessage(null)));
});
