import {config} from "./settings.js";
import {request, salt, clearDevice, transit} from "./device.js?v=0.4.7";
const el=id=>document.getElementById(id);
const message2=msg=>el("status").textContent=msg;
const permitted=window.top===window&&isSecureContext&&location.origin===config.origin&&/^\/(?:gyeol|GOALOID)\/(?:index\.html)?$/.test(location.pathname);
let nonce, used=false;
async function callback(response) {
  if (used||!permitted||!nonce) return;
  used=true;el("widget").hidden=true;
  message2("Google 로그인 확인 중…");
  try {
    const id=await request("confirm",{credential:response?.credential,salt:salt()});
    if(!/^[a-f0-9]{64}$/.test(id))throw Error();
    sessionStorage.setItem(transit,id);
    location.replace("./studio.html");
  } catch {
    message2("로그인을 확인하지 못했습니다. 다시 시도하세요.");
    el("retry").hidden=false;
  }
}
el("retry").onclick=()=>location.reload();
el("forget").onclick=async()=>{
  try {
    await clearDevice();
    message2("이 브라우저에서 모든 계정의 로그인 기억과 방문 기록을 지웠습니다.");
  } catch { message2("삭제를 확인할 수 없습니다. 브라우저에서 이 사이트의 데이터를 지우세요."); }
};
if (!permitted || !config.clientId) {
  message2(
    "\uB85C\uADF8\uC778 \uC124\uC815\uC774 \uD544\uC694\uD569\uB2C8\uB2E4. \uB4F1\uB85D\uD55C \uC8FC\uC18C\uC640 \uACF5\uAC1C \uD074\uB77C\uC774\uC5B8\uD2B8 ID\uB97C \uD655\uC778\uD558\uC138\uC694."
  );
  el("start").disabled = true;
} else {
  try {
    sessionStorage.removeItem(transit);
    sessionStorage.removeItem("goacaloid.enter.v1");
  } catch {
  }
  if (location.hash === "#expired")
    message2("\uC785\uB825 \uC2DC\uAC04\uC774 \uC9C0\uB0AC\uC2B5\uB2C8\uB2E4. \uB2E4\uC2DC \uB85C\uADF8\uC778\uD558\uC138\uC694.");
  if (location.hash === "#error")
    message2("\uD3B8\uC9D1\uAE30\uB97C \uC5F4\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4. \uC2E4\uD589 \uCC3D\uACFC \uBE0C\uB77C\uC6B0\uC800\uB97C \uD655\uC778\uD558\uC138\uC694.");
  if (location.hash === "#out") message2("\uC774 \uD0ED\uC5D0\uC11C \uB85C\uADF8\uC544\uC6C3\uD588\uC2B5\uB2C8\uB2E4.");
  if (location.hash === "#deleted")
    message2("\uB85C\uADF8\uC544\uC6C3\uD558\uACE0 \uC774 \uBE0C\uB77C\uC6B0\uC800\uC758 \uBC29\uBB38 \uAE30\uB85D\uC744 \uC9C0\uC6E0\uC2B5\uB2C8\uB2E4.");
  let registered = false;
  if ("serviceWorker" in navigator) {
    try {
      const oldController = navigator.serviceWorker.controller;
      const reg = await navigator.serviceWorker.register("./sw.js", {
        type: "module", updateViaCache: "none"
      });
      const pending = reg.installing || reg.waiting;
      if (pending) {
        await new Promise((resolve,reject)=>{
          const t = setTimeout(reject,12000);
          const check=()=>{
            if (pending.state!=="activated" && pending.state!=="redundant") return;
            clearTimeout(t);
            pending.removeEventListener("statechange",check);
            pending.state==="activated"?resolve():reject();
          };
          pending.addEventListener("statechange",check);
          check();
        });
      }
      registered=!!reg.active;
      if (crossOriginIsolated && oldController) {
        if (navigator.serviceWorker.controller === oldController)
          await Promise.race([
            new Promise(
              (ok) => navigator.serviceWorker.addEventListener("controllerchange", ok, {
                once: true
              })
            ),
            new Promise((ok) => setTimeout(ok, 4500))
          ]);
        if (navigator.serviceWorker.controller !== oldController)
          location.reload();
        else {
          message2("\uC5C5\uB370\uC774\uD2B8 \uC911\uC785\uB2C8\uB2E4. \uC0C8\uB85C\uACE0\uCE68\uD574 \uC8FC\uC138\uC694.");
          el("retry").hidden = false;
        }
      }
    } catch {
    }
  }
  const canStart = registered && !crossOriginIsolated;
  el("start").disabled = !canStart;
  if (!canStart) {
    el("retry").hidden=false;
    message2("로그인 확인 모듈을 준비하지 못했습니다. 최신 Chrome 또는 Edge에서 사이트 저장소를 허용한 뒤 다시 시도하세요.");
  }
  el("start").onclick = async () => {
    el("start").disabled = true;
    message2("\uB85C\uADF8\uC778 \uBC84\uD2BC \uC900\uBE44 \uC911\u2026");
    try {
      await new Promise((resolve, reject) => {
        const tag2 = document.createElement("script");
        tag2.src = "https://accounts.google.com/gsi/client";
        const timeout = setTimeout(() => reject(Error()), 12e3);
        tag2.onerror = reject;
        tag2.onload = () => {
          clearTimeout(timeout);
          resolve();
        };
        document.head.append(tag2);
      });
      nonce = await request("begin");
      const id = window.google.accounts.id;
      id.initialize({
        client_id: config.clientId,
        nonce,
        callback,
        auto_select: false,
        ux_mode: "popup"
      });
      id.renderButton(el("widget"), {
        theme: "outline",
        type: "standard",
        size: "large",
        shape: "rectangular",
        locale: "ko",
        text: "signin_with",
        width: 290
      });
      el("start").hidden = true;
      message2("Google \uBC84\uD2BC\uC744 \uB20C\uB7EC \uC0AC\uC6A9\uD560 \uACC4\uC815\uC744 \uC120\uD0DD\uD558\uC138\uC694.");
      el("retry").hidden = false;
    } catch (error) {
      if (error.message==="AUTH") {message2("로그인 확인 모듈을 준비하지 못했습니다. 새로고침 후 다시 시도하세요.");el("retry").hidden=false;return;}
      message2(
        "\uB85C\uADF8\uC778 \uBAA8\uB4C8\uC744 \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4. \uB124\uD2B8\uC6CC\uD06C \uB610\uB294 \uD31D\uC5C5 \uC124\uC815\uC744 \uD655\uC778\uD558\uC138\uC694."
      );
      el("retry").hidden = false;
    }
  };
}
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
