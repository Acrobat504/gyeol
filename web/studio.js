import { config } from "./settings.js";
import { unlock } from "./unlock.js";
const el = (id) => document.getElementById(id);
const key = "goacaloid.enter.v1";
let ticket;
try {
  ticket = JSON.parse(sessionStorage.getItem(key));
  sessionStorage.removeItem(key);
} catch {}
const valid = () =>
  isSecureContext &&
  self === top &&
  location.origin === config.origin &&
  config.clientId &&
  ["/gyeol/studio.html", "/GOALOID/studio.html"].includes(location.pathname) &&
  Array.isArray(ticket) &&
  Number.isSafeInteger(ticket[0]) &&
  Date.now() >= ticket[0] &&
  Date.now() - ticket[0] < 120000 &&
  ["first", "return", "private"].includes(ticket[1]);
function exit(erase = false) {
  let hash = "#out";
  if (erase)
    try {
      localStorage.removeItem("goacaloid.visits.v1");
      hash = "#deleted";
    } catch {
      alert("기록을 삭제하지 못했습니다. 브라우저 설정을 확인하세요.");
    }
  location.replace("./" + hash);
}
if (!valid()) {
  location.replace("./");
} else {
  const greeting = {
    first: "처음 오셨네요",
    return: "다시 오셨네요",
    private: "로그인을 확인했습니다",
  }[ticket[1]];
  el("welcome").textContent = greeting;
  el("gate").hidden = false;
  el("back").onclick = () => exit();
  el("erase").onclick = () => exit(true);
  const box = el("pw"),
    go = el("enter"),
    notice = el("feedback");
  box.focus();
  box.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      go.click();
    }
  };
  go.onclick = async () => {
    if (!valid()) {
      location.replace("./#expired");
      return;
    }
    go.disabled = true;
    notice.textContent = "음원 잠금 확인 중…";
    let handle;
    try {
      const work = unlock(box.value, config.pin);
      box.value = "";
      handle = await work;
    } catch (error) {
      notice.textContent =
        error.message === "VOICE_NETWORK"
          ? "공식 음원 목록을 읽지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요."
          : "잠금을 열지 못했습니다. 사이트 비밀번호 또는 음원 설정을 확인하세요.";
      go.disabled = false;
      box.focus();
      return;
    }
    ticket = null;
    try {
      const { start } = await import("./native.js?v=0.4.6");
      start(handle);
      handle = null;
      for (const src of ["kanji.js", "app.js", "lab.js"])
        await new Promise((ok, no) => {
          const script = document.createElement("script");
          script.src = src + "?v=0.4.6";
          script.onload = ok;
          script.onerror = no;
          document.body.append(script);
        });
      el("gate").remove();
      const out = document.createElement("button");
      out.id = "signout";
      out.textContent = "로그아웃";
      out.onclick = () => exit();
      const status = document.createElement("span");
      status.className = "accessDetail";
      status.textContent = greeting;
      el("foot").append(status, out);
    } catch {
      location.replace("./#error");
    }
  };
}
window.addEventListener("pagehide", () => {
  document.documentElement.style.visibility = "hidden";
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted) exit();
});
