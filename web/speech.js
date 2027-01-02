// GOAROSA 말하기 실험. 입력은 이 탭의 기존 발음 사전과 로그인 후 준비된 가창 워커만 사용한다.
const allowed={ko:/^[가-힣]+$/u,ja:/^[ぁ-ゖァ-ヺー一-龯々]+$/u,en:/^[A-Za-z]+(?:['’][A-Za-z]+)*$/};
const stop=/^[,.!?，。！？、\n]+$/u;
const frame=512/44100;
function fail(msg){throw new Error(msg)}
function parse(text,lang,units){
 const s=text.normalize("NFC").trim();
 if(!s||s.length>120||!Object.hasOwn(allowed,lang))fail("짧은 문장을 입력하세요.");
 const chunks=[];let group=[],space=false;
 function end(mark){
   if(group.length)chunks.push({group,mark});
   group=[];space=false;
 }
 for(const token of s.split(/([,.!?，。！？、\n]+|[^\S\n]+)/u).filter(Boolean)){
   if(stop.test(token)){end(token);continue}
   if(!token.trim()){space=true;continue}
   if(!allowed[lang].test(token))fail("선택한 언어의 글자와 쉼표, 마침표, 물음표, 느낌표만 입력하세요.");
   let parts;
   try{parts=units(token,lang)}catch{}
   if(!parts?.length)fail("발음을 찾지 못했습니다. 소리 나는 대로 바꿔 주세요.");
   parts.forEach((phones,i)=>group.push({phones,gap:space&&i===0&&group.length>0,first:i===0}));
   space=false;
 }
 end(".");
 if(!chunks.length)fail("읽을 글자가 없습니다.");
 return chunks;
}
function plan(chunks,lang,rate,amount,info){
 if(info?.id!=="goaloid"||info?.name!=="GOAROSA"||info.sampleRate!==44100||info.hop!==512||!info.langs?.includes(lang))fail("GOAROSA 음원 준비 후 다시 시도하세요.");
 const words=[],notes=[],tones=[],arcs=[];let pos=0;
 function add(raw,frames){
   const rest=!raw,n=rest?-1:tones.length,s=pos;
   const toks=(raw||[{p:"SP",vowel:true}]).map(({p,vowel},k)=>{
      const ph=rest?"SP":lang+"/"+p;
      if(!Object.hasOwn(info.phonemes,ph)||!Object.hasOwn(info.variancePhonemes??info.phonemes,ph))fail("지원하지 않는 발음입니다. 다른 표기로 시도하세요.");
      return {ph,n,k,flex:vowel,c:1};
   });
   const goalFrames=toks.map(t=>{
     if(t.flex)return 0;
     const p=t.ph.split("/")[1];
     const base=/^(cl)$/.test(p)?8:/^(s|sh|ch|ss|jj|kk|tt|pp|t|k|p|f|th|ts)$/.test(p)?5:/^(w|y|r)$/.test(p)?2:4;
     return Math.max(1,Math.round(base/Math.sqrt(rate)));
   });
   const vowel=toks.filter(t=>t.flex).length;
   const fixed=goalFrames.reduce((s,v)=>s+v,0);
   const voiced=Math.max(7*vowel,frames-fixed);
   if(vowel){
     let slot=0;
     toks.forEach((t,i)=>{if(t.flex)goalFrames[i]=Math.floor(voiced*(slot+1)/vowel)-Math.floor(voiced*slot++/vowel)});
   }else if(lang!=="ja"||toks.length!==1||toks[0].ph!=="ja/cl")fail("모음이 없는 발음입니다. 표기를 바꿔 주세요.");
   const count=goalFrames.reduce((s,v)=>s+v,0);
   words.push({t:s,toks,goalFrames});pos+=count*frame;
   notes.push({s,e:pos,tone:49,rest});
   if(!rest)tones.push(49);
 }
 add(null,10);
 chunks.forEach(({group,mark},j)=>{
   const start=pos;
   group.forEach(({phones,gap,first},i)=>{
     if(gap)add(null,Math.max(3,Math.round((lang==="en"?4:6)/rate)));
     const last=i+1===group.length,closed=phones.length>1&&!phones.at(-1).vowel;
     const base=lang==="en"?17:lang==="ja"?13:14;
     const frames=Math.round((base+(closed?3:0)+(first?1:0)+(last?5:0)+(phones.length>=4?2:0))/rate);
     add(phones,frames)
   });
   arcs.push({start,end:pos,q:/[?？]/.test(mark),emph:/[!！]/.test(mark),comma:/[,，、]/.test(mark)});
   add(null,j===chunks.length-1?17:/[,，、]/.test(mark)?14:26);
 });
 if(pos>7||tones.length>32)fail("한 번에 7초 이내로 읽습니다. 문장을 줄이거나 속도를 올려 주세요.");
 const n=Math.ceil(pos/.005)+1,rule=new Float32Array(n),ease=t=>t*t*(3-2*t);
 // 문장 초의 억양, 중간의 단어 강세, 어미의 하강·상승을 반음으로 합산한다.
 let j=0,w=0;
 for(let i=0;i<n;i++){
   const sec=i*.005;
   while(j<arcs.length-1&&arcs[j+1].start<=sec)j++;
   while(w<notes.length-1&&notes[w+1].s<=sec)w++;
   const {start,end,q,emph,comma}=arcs[j],local=notes[w];
   const t=Math.min(1,Math.max(0,(sec-start)/(end-start))),u=Math.min(1,Math.max(0,(sec-local.s)/(local.e-local.s)));
   const accent=local.rest?0:(w%3===1?.82:.39)*Math.sin(Math.PI*u);
   const onset=1.65*Math.sin(Math.PI*Math.min(1,t*3.3)),body=1.8*Math.exp(-((t-.39)**2)/.009);
   const ending=(q?7.4:comma?2.8:emph?-3.3:-2.1)*ease(Math.max(0,(t-.73)/.27));
   rule[i]=48.8+amount*(accent+onset+body+(emph?1:0)-2.25*t+ending);
 }
 return {id:crypto.randomUUID(),words,notes,tones,n,dur:pos,rule,ai:false,params:{}};
}
function wav(a){
 const b=new Uint8Array(44+a.length*2),d=new DataView(b.buffer);
 const text=(offset,s)=>b.set(new TextEncoder().encode(s),offset);
 text(0,"RIFF");d.setUint32(4,b.length-8,true);text(8,"WAVEfmt ");d.setUint32(16,16,true);
 d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,44100,true);
 d.setUint32(28,88200,true);d.setUint16(32,2,true);d.setUint16(34,16,true);text(36,"data");
 d.setUint32(40,a.length*2,true);
 a.forEach((x,i)=>d.setInt16(44+2*i,Math.round(32767*x),true));return b;
}
export function install(api){
 const btn=document.createElement("button");
 btn.id="speak";btn.type="button";btn.setAttribute("role","menuitem");btn.textContent="말하기";btn.title="GOAROSA 음성 합성 실험";
 document.getElementById("menus").append(btn);
 const box=document.createElement("dialog");box.id="speech";box.setAttribute("aria-labelledby","say-title");
 box.innerHTML='<header><h2 id="say-title">GOAROSA 말하기</h2><span>실험 기능</span><button id="say-close">닫기</button></header><p>가창 음원으로 짧은 문장을 읽습니다. 말끝이 늘어지거나 발음이 뭉개질 수 있습니다. 합성에 시간이 걸리며, 피아노 롤에는 추가되지 않습니다.</p><label>언어 <select id="say-lang"><option value="ko">한국어</option><option value="ja">日本語</option><option value="en">English</option></select></label><textarea id="say-text" maxlength="120" autocomplete="off" spellcheck="false" aria-label="읽을 문장" rows="3" placeholder="지금 시작할까요?"></textarea><section><label>속도 <output id="say-x"></output><input id="say-rate" type="range" min="75" max="135" step="5" value="100"></label><label>억양 <output id="say-y"></output><input id="say-mod" type="range" min="30" max="150" step="5" value="100"></label></section><div id="say-state" role="status"></div><footer><button id="say-make">합성</button><button id="say-play" disabled>듣기</button><button id="say-save" disabled>WAV 저장</button></footer>';
 document.body.append(box);
 const el=k=>box.querySelector("#say-"+k),message=s=>el("state").textContent=s;
 let sound,source,busy=false,version=0;
 function halt(){if(source){source.onended=null;source.stop();source.disconnect();source=null}el("play").textContent="듣기"}
 function invalidate(){
   version++;halt();sound=null;el("play").disabled=el("save").disabled=true;
   el("x").value=(+el("rate").value/100).toFixed(2)+"×";el("y").value=el("mod").value+"%";
   message(busy?"이전 작업이 끝나면 다시 합성할 수 있습니다.":"최대 7초 · 쉼표와 문장 부호로 쉬는 길이와 억양을 조절하세요.");
 }
 btn.onclick=e=>{e.stopPropagation();if(api.S.playing)api.A.stop();invalidate();box.showModal();el("text").focus()};
 box.onkeydown=e=>e.stopPropagation();
 box.onclose=()=>{el("text").value="";invalidate()};
 el("close").onclick=()=>box.close();
 for(const k of ["text","lang","rate","mod"])el(k).oninput=invalidate;
 el("make").onclick=async()=>{
   if(busy)return;
   invalidate();const id=version;
   busy=true;el("make").disabled=true;
   try{
     const lang=el("lang").value;
     const chunks=parse(el("text").value,lang,api.speechUnits);
     const state=(await window.native.voiceState()).ok;
     if(id!==version)return;
     if(state?.phase!=="ready")fail("음원이 아직 준비되지 않았습니다. 잠시 후 다시 시도하세요.");
     const job=plan(chunks,lang,+el("rate").value/100,+el("mod").value/100,state.info);
     message("GOAROSA 합성 중 · 입력을 바꾸거나 창을 닫으면 결과를 버립니다.");
     const {ok}=await window.native.sing(job);
     if(id!==version)return;
     const a=ok?.audio;
     if(!(a instanceof Float32Array)||!a.length||a.length>8*44100||a.some(x=>!Number.isFinite(x))||!a.some(x=>Math.abs(x)>.0001))fail("합성에 실패했습니다. 짧은 문장으로 다시 시도하세요.");
     sound=a.map(x=>Math.max(-.98,Math.min(.98,x)));
     el("play").disabled=el("save").disabled=false;message("완료 · "+(a.length/44100).toFixed(2)+"초 · 이 창을 닫으면 문장과 결과가 지워집니다.");
   }catch(e){if(id===version)message(e instanceof Error&&/^[가-힣]/.test(e.message)?e.message:"합성 중 오류가 발생했습니다. 다시 시도하세요.")}
   finally{busy=false;el("make").disabled=false;if(id!==version)message("다시 합성할 수 있습니다.")}
 };
 el("play").onclick=async()=>{
   if(source)return halt();const id=version,c=api.A.ctx;
   try{
     await c.resume();if(id!==version||!sound||source)return;
     const b=c.createBuffer(1,sound.length,44100);b.copyToChannel(sound,0);
     const player=source=new AudioBufferSourceNode(c,{buffer:b});player.connect(c.destination);
     player.onended=()=>{if(source===player){source=null;player.disconnect();el("play").textContent="듣기"}};
     player.start();el("play").textContent="정지";
   }catch{message("재생할 수 없습니다. 브라우저의 오디오 권한을 확인하세요.")}
 };
 el("save").onclick=async()=>{
   if(!sound)return;
   const id=version,r=await window.native.export("GOAROSA-speech","wav","WAV",wav(sound));
   if(r?.error&&id===version)message("저장하지 못했습니다. 다운로드 권한을 확인하세요.");
 };
}

