import { config } from "./settings.js";
import { unlock } from "./unlock.js?v=0.4.7";
import { transit, request, available, clearDevice } from "./device.js?v=0.4.7";

const el=id=>document.getElementById(id);
const box=el("pw"),go=el("enter"),notice=el("feedback"),remember=el("remember");
let pass, closed=false, timer;
const valid=()=>!closed && pass && Date.now()>=pass.at && Date.now()<pass.until;
function drop() {
  pass?.binding?.fill(0);
  pass=null;
  clearTimeout(timer);
  box.value="";
}
function exit(hash="out") {
  closed=true;
  drop();
  location.replace("./#"+hash);
}
async function erase() {
  const status=el("access-status")||notice;
  if (!el("forget-device")) go.disabled=true;
  try {
    await clearDevice();
    status.textContent="로그인 기억 해제됨";
    if (el("forget-device")) el("forget-device").disabled=true;
    else exit("deleted");
  } catch {
    if (!el("forget-device")) go.disabled=false;
    status.textContent="브라우저에서 이 사이트의 데이터를 지우세요.";
  }
}
async function openEditor(result) {
  if (!valid()) return exit("expired");
  const greeting=result.saved?"이 기기에서 기억 중":remember.checked?"저장 불가 · 이번 탭만 사용":"이번 탭만 사용";
  drop();
  try {
    const {start}=await import("./native.js?v=0.5.1");
    start(result.handle);
    result.handle=null;
    for (const name of ["kanji.js","tone.js","effects.js","app.js","lab.js"])
      await new Promise((ok,no)=>{
        const script=document.createElement("script");
        script.src=name+"?v=0.5.1";
        script.onload=ok;
        script.onerror=no;
        document.body.append(script);
      });
    el("gate").remove();
    const out=document.createElement("button");
    out.id="signout";out.textContent="로그아웃";out.onclick=()=>exit();
    const status=document.createElement("span");
    status.id="access-status";status.className="accessDetail";status.textContent=greeting;
    const forget=document.createElement("button");
    forget.id="forget-device";forget.textContent="이 기기에서 로그인 기억 해제";
    forget.title="이 브라우저에 저장된 모든 계정의 기억을 지웁니다. 현재 작업은 계속할 수 있습니다.";
    forget.onclick=erase;
    el("foot").append(status,forget,out);
    window.GOAFX.install(window.__gyeol);
    try { (await import("./speech.js?v=0.5.1")).install(window.__gyeol); }
    catch { status.textContent="말하기 기능 로드 실패 · 새로고침해 주세요."; }
    try { (await import("./harmony.js?v=0.5.1")).install(window.__gyeol); }
    catch { status.textContent="화음 기능 로드 실패 · 새로고침해 주세요."; }
  } catch { exit("error"); }
}
async function begin() {
  if (!isSecureContext || self!==top || location.origin!==config.origin || !config.clientId ||
      !["/gyeol/studio.html","/GOALOID/studio.html"].includes(location.pathname)) throw Error();
  const id=sessionStorage.getItem(transit);
  sessionStorage.removeItem(transit);
  if (!/^[a-f0-9]{64}$/.test(id||"")) throw Error();
  pass=await request("redeem",{id});
  if (!valid() || pass.until-pass.at>120000) throw Error();
  timer=setTimeout(()=>exit("expired"),Math.max(0,pass.until-Date.now()));
  el("back").onclick=()=>exit();
  el("erase").onclick=erase;
  el("welcome").textContent="로그인을 확인했습니다";
  el("checking").hidden=false;
  el("gate").hidden=false;
  let problem=false;
  if (available(pass)) {
    try {
      const result=await unlock(null,config.pin,pass);
      if(result && valid() && available(pass)) return openEditor(result);
    } catch { problem=true; }
  }
  if(!valid()) return exit("expired");
  el("checking").hidden=true;
  el("manual").hidden=false;
  remember.checked=available(pass);
  remember.disabled=!remember.checked;
  if (problem) notice.textContent="저장된 정보를 확인하지 못했습니다. 사이트 비밀번호로 다시 열어 주세요.";
  if (remember.disabled) notice.textContent="기억 기능을 사용할 수 없어 이번 탭에서만 열립니다.";
  box.focus();
  box.onkeydown=e=>{
    if(e.key==="Enter"&&!e.isComposing&&e.keyCode!==229){e.preventDefault();go.click()}
  };
  go.onclick=async()=>{
    if(!valid())return exit("expired");
    go.disabled=true;
    remember.disabled=true;
    notice.textContent="음원 잠금 확인 중…";
    try {
      const work=unlock(box.value,config.pin,pass,remember.checked);
      box.value="";
      const result=await work;
      if (!result) throw Error();
      return openEditor(result);
    } catch (err) {
      if(!valid())return exit("expired");
      notice.textContent=err.message==="VOICE_NETWORK"
        ?"공식 음원 목록을 읽지 못했습니다. 연결을 확인하세요."
        :"잠금을 열지 못했습니다. 사이트 비밀번호 또는 음원 설정을 확인하세요.";
      go.disabled=false;
      remember.disabled=!available(pass);
      box.focus();
    }
  };
}
window.addEventListener("pagehide",()=>{closed=true;drop();document.documentElement.style.visibility="hidden"});
window.addEventListener("pageshow",e=>{if(e.persisted)exit()});
begin().catch(()=>{drop();location.replace("./")});
