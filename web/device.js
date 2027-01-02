// 계정별 기억은 이 브라우저에서만 유효하다. Google 로그인 검증은 서비스 워커가 담당한다.
export const transit = "goacaloid.pass.v2";
const saltName = "goacaloid.salt.v2", dbName = "goacaloid.access.v2";
export function salt() {
  try {
    localStorage.removeItem("goacaloid.visits.v1");
    let value = localStorage.getItem(saltName);
    if (!/^[a-f0-9]{64}$/.test(value || "")) {
      value = Array.from(crypto.getRandomValues(new Uint8Array(32)), b=>b.toString(16).padStart(2,"0")).join("");
      localStorage.setItem(saltName, value);
    }
    return value;
  } catch { return null; }
}
export function request(action, data = {}) {
  return new Promise((resolve,reject) => {
    const {port1,port2} = new MessageChannel();
    const timer = setTimeout(()=>finish(null), 14000);
    function finish(value) {
      clearTimeout(timer);
      port1.close();
      value ? resolve(value) : reject(Error("AUTH"));
    }
    port1.onmessage = ev => finish(ev.data);
    navigator.serviceWorker.ready.then(reg => {
      if (reg.scope !== new URL("./", location.href).href || !reg.active) throw Error();
      reg.active.postMessage({protocol:"goacaloid-47", action, ...data}, [port2]);
    }).catch(()=>finish(null));
  });
}
function entries(edit) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    let stopped = false, active;
    const timer = setTimeout(()=>{ stopped = true; try { active?.abort(); } catch {} reject(Error("storage")); }, 3500);
    const fail=()=>{stopped=true;clearTimeout(timer);reject(Error("storage"))};
    req.onupgradeneeded = ()=>req.result.createObjectStore("access");
    req.onerror = req.onblocked = fail;
    req.onsuccess = () => {
      const db = req.result;
      if (stopped) { db.close(); return; }
      let result;
      try {
        const tx=db.transaction("access", edit ? "readwrite" : "readonly");
        active=tx;
        tx.oncomplete=()=>{clearTimeout(timer);resolve(result)};
        tx.onabort=fail;
        const store=tx.objectStore("access"), q=store.get("accounts");
        q.onsuccess=()=>{
          try {
            const rows=Array.isArray(q.result)?q.result.slice(0,16):[];
            if (edit) { result=edit(rows); store.clear(); if(result.length)store.put(result,"accounts"); }
            else result=rows;
          } catch { tx.abort(); }
        };
      } catch { fail(); } finally { db.close(); }
    };
  });
}
export async function clearDevice() {
  let failed = false;
  try {
    localStorage.removeItem(saltName);
    localStorage.removeItem("goacaloid.visits.v1");
  } catch { failed = true; }
  try { await entries(()=>[]); } catch { failed=true; }
  if (failed) throw Error("storage");
}
export function available(pass) {
  try {
    return !!pass?.binding && !!pass.tag && pass.salt === localStorage.getItem(saltName) &&
      Date.now() >= pass.at && Date.now() < pass.until && !!indexedDB;
  } catch { return false; }
}
const aad = (pass,version)=>new TextEncoder().encode(JSON.stringify(["GOACALOID/remember/2",...pass.binding,pass.tag,version]));
export async function save(pass,version,secret) {
  if (!available(pass)) return false;
  const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const sealed=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(pass,version)},key,secret);
  const tag=pass.tag;
  await entries(rows=>{
    if (!available(pass)) throw Error();
    return [{tag,version,key,iv,sealed},...rows.filter(r=>r?.tag!==tag&&r?.version===version)].slice(0,16);
  });
  return true;
}
export async function recall(pass,version) {
  if (!available(pass)) return null;
  const record=(await entries()).find(r=>r?.tag===pass.tag&&r?.version===version);
  if (!record || !available(pass)) return null;
  const {key,iv,sealed}=record;
  if (!(key instanceof CryptoKey) || key.extractable || key.type!=="secret" ||
      key.algorithm.name!=="AES-GCM" || key.algorithm.length!==256 ||
      !(iv instanceof Uint8Array) || iv.length!==12 || !(sealed instanceof ArrayBuffer) || sealed.byteLength!==48)
    throw Error("invalid record");
  const secret=await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:aad(pass,version)},key,sealed);
  return new Uint8Array(secret);
}
