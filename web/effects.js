// GOACALOID · 실시간과 WAV가 같은 트랙 그래프를 사용한다. 모든 신호 처리는 이 탭 안에서 끝난다.
(()=>{
"use strict";
const catalog={
 radio:["라디오",100,["저역 컷","Hz",120,1100,10,420],["고역 컷","Hz",1500,6500,50,3800]],
 phone:["전화기",100,["저역 컷","Hz",160,1100,10,320],["고역 컷","Hz",1400,5000,50,3000]],
 eq:["3밴드 EQ",100,["저음","dB",-12,12,.5,0],["중음","dB",-12,12,.5,2],["고음","dB",-12,12,.5,0]],
 comp:["컴프레서",100,["문턱","dB",-48,0,1,-22],["비율",":1",1,16,1,4]],
 limit:["리미터",100,["천장","dB",-18,0,.5,-3]],
 gate:["노이즈 게이트",100,["문턱","dB",-70,-10,1,-38],["해제","ms",30,500,10,110]],
 reverb:["리버브",27,["잔향","s",.2,4,.1,1.6],["고역 컷","Hz",900,15000,100,6500]],
 delay:["딜레이",32,["간격","ms",10,900,5,250],["피드백","%",0,65,1,27]],
 ping:["핑퐁 딜레이",35,["간격","ms",10,900,5,225],["피드백","%",0,65,1,40]],
 chorus:["코러스",38,["속도","Hz",.1,8,.1,1.6],["깊이","%",0,100,1,64]],
 phaser:["페이저",45,["속도","Hz",.1,6,.1,.6],["기준","Hz",120,1200,10,380]],
 tremolo:["트레몰로",70,["속도","Hz",.2,15,.1,4],["깊이","%",0,100,1,54]],
 vibrato:["비브라토",75,["속도","Hz",1,10,.1,5],["깊이","%",0,100,1,22]],
 drive:["디스토션",44,["드라이브","×",1,24,.5,4]],
 crush:["비트크러셔",60,["해상도","bit",2,12,1,5]],
 auto:["오토 필터",60,["속도","Hz",.1,9,.1,1],["기준","Hz",120,1200,10,380]],
 wah:["오토 와우",60,["감도","dB",-60,0,1,-27],["기준","Hz",60,750,10,160]],
 pan:["오토 팬",70,["속도","Hz",.1,9,.1,.8],["깊이","%",0,100,1,85]],
 width:["스테레오 폭",100,["폭","%",0,100,1,70]],
 freq:["주파수 이동",55,["이동","Hz",-500,500,1,30]],
 pitch:["피치 이동",100,["이동","반음",-12,12,1,3],["윈도","ms",35,160,5,90]]
};
const clamp=(a,l,h,d)=>Number.isFinite(a)?Math.max(l,Math.min(h,a)):d;
function clean(items){
 if(!Array.isArray(items))return [];
 return items.slice(0,8).filter(f=>f && typeof f.id==="string" && Object.hasOwn(catalog,f.id)).map(f=>{
   const [,wet,...params]=catalog[f.id];
   return {id:f.id,off:f.off===true,wet:clamp(f.wet,0,100,wet),v:params.map(([,u,a,b,s,d],i)=>Math.round(clamp(f.v?.[i],a,b,d)/s)*s)};
 });
}
const active=track=>clean(track.fx).filter(f=>!f.off&&f.wet>0);
function tail(tracks){let max=0;
 for(const t of tracks){
   let len=0;
   for(const {id,v:[a,b]} of active(t)){
     if(id==="reverb")len+=a+.04;
     else if(id==="delay"||id==="ping")len+=a/1000*(b?Math.ceil(Math.log(.001)/Math.log(b/100)):1)+.04;
     else if(id==="pitch")len+=.42;
     else len+=.08;
   }
   max=Math.max(max,len);
 }
 return Math.min(32,max);
}
// 재생/내보내기마다 같은 초기값으로 만든 짧은 스테레오 임펄스 응답. 다운로드하는 샘플은 없다.
async function impulse(rate,seconds,hz){
 const n=Math.ceil(rate*seconds),e=new OfflineAudioContext(2,n,rate),b=e.createBuffer(2,n,rate);
 let seed=74379;
 for(let k=0;k<2;k++){
   const a=b.getChannelData(k);
   for(let i=Math.ceil(rate*.013);i<n;i++){
     seed=(1664525*seed+1013904223)>>>0;
     a[i]=(seed/2147483648-1)*Math.pow(1-i/n,3);
   }
 }
 const x=new AudioBufferSourceNode(e,{buffer:b});
 x.connect(new BiquadFilterNode(e,{frequency:hz,type:"lowpass",Q:-1})).connect(e.destination);
 x.start();return e.startRendering();
}
const wrappers=new WeakMap();
function tone(c){
 if(!wrappers.has(c))wrappers.set(c,c instanceof OfflineAudioContext?new Tone.OfflineContext(c):new Tone.Context({context:c,clockSource:"timeout",lookAhead:0}));
 return wrappers.get(c);
}
function graph(c,src,target,chain){
 const nodes=[],units=[],promises=[];
 const keep=n=>(nodes.push(n),n),gain=g=>keep(new GainNode(c,{gain:g}));
 const filter=(type,frequency,gain=0,Q=.7)=>keep(new BiquadFilterNode(c,{type,frequency,gain,Q}));
 const shape=fn=>keep(new WaveShaperNode(c,{curve:Float32Array.from({length:32769},(_,i)=>fn(i/16384-1))}));
 const release=()=>{src.disconnect();for(const n of nodes)n.disconnect();for(const u of units)try{u.dispose()}catch{}};
 let prev=src;
 try{
  for(const {id,wet,v:[a,b,d]} of chain){
   const f=wet/100,output=gain(1),w=gain(f);
   if(f!==1)prev.connect(gain(1-f)).connect(output);
   w.connect(output);
   switch(id){
    case "phone":case "radio":{
     let high=prev.connect(filter("highpass",a)).connect(filter("highpass",a));
     if(id==="radio")high=high.connect(shape(x=>.57*Math.tanh(2.2*x)));
     high.connect(filter("peaking",id==="phone"?1550:2100,3,1)).connect(filter("lowpass",b)).connect(filter("lowpass",b)).connect(w);break;
    }
    case "eq":prev.connect(filter("lowshelf",180,a)).connect(filter("peaking",1100,b)).connect(filter("highshelf",5200,d)).connect(w);break;
    case "comp":prev.connect(keep(new DynamicsCompressorNode(c,{threshold:a,ratio:b,knee:6,attack:.005,release:.16}))).connect(w);break;
    case "limit":{const peak=10**(a/20);prev.connect(shape(x=>Math.max(-peak,Math.min(peak,x)))).connect(w);break}
    case "reverb":{
     const conv=keep(new ConvolverNode(c));
     promises.push(impulse(c.sampleRate,a,b).then(buf=>{conv.buffer=buf}));
     prev.connect(conv).connect(w);break;
    }
    case "delay":case "ping":{
     // 순환 회로에서는 일부 브라우저가 반복마다 128샘플을 더한다. -60 dB까지 유한 탭으로 구현한다.
     const ping=id==="ping",count=b?Math.ceil(Math.log(.001)/Math.log(b/100)):1;
     let tap=prev,out=w;
     if(ping){
       tap=prev.connect(keep(new GainNode(c,{channelCount:1,channelCountMode:"explicit"})));
       out=keep(new ChannelMergerNode(c,{numberOfInputs:2}));out.connect(w);
     }
     for(let k=0;k<count;k++){
       tap=tap.connect(keep(new DelayNode(c,{maxDelayTime:1,delayTime:a/1000})));
       tap.connect(out,0,ping?k%2:0);
       if(k+1<count)tap=tap.connect(gain(b/100));
     }
     break;
    }
    case "drive":prev.connect(shape(x=>Math.tanh(a*x)/Math.tanh(a))).connect(w);break;
    case "crush":{const q=2**(a-1)-1;prev.connect(shape(x=>Math.round(q*x)/q)).connect(w);break}
    default:{
     const context=tone(c),opt={context,wet:1},mod={...opt,frequency:a,depth:b/100};
     const unit=({
       gate:()=>new Tone.Gate({context,threshold:a,smoothing:b/1000}),
       chorus:()=>new Tone.Chorus({...mod,delayTime:4,spread:140}),
       phaser:()=>new Tone.Phaser({...opt,frequency:a,baseFrequency:b,octaves:3,stages:6}),
       tremolo:()=>new Tone.Tremolo({...mod,spread:0}),
       vibrato:()=>new Tone.Vibrato({...mod,maxDelay:.008}),
       auto:()=>new Tone.AutoFilter({...opt,frequency:a,baseFrequency:b,octaves:3.2}),
       wah:()=>new Tone.AutoWah({...opt,sensitivity:a,baseFrequency:b,octaves:3,Q:3,gain:3}),
       pan:()=>new Tone.AutoPanner(mod),
       width:()=>new Tone.StereoWidener({...opt,width:a/100}),
       pitch:()=>new Tone.PitchShift({...opt,pitch:a,windowSize:b/1000,feedback:0,delayTime:0}),
       freq:()=>new Tone.FrequencyShifter({...opt,frequency:a})
     })[id]();
     units.push(unit);unit.start?.(context.currentTime);
     Tone.connect(prev,unit);Tone.connect(unit,w);
    }
   }
   prev=output;
  }
  prev.connect(target);
  return {ready:Promise.all(promises),release};
 }catch(e){release();throw e}
}
function reset(bus){bus.chain?.release();bus.p.disconnect();bus.chain=null;bus.sig=null;bus.pending=null}
function sync(c,bus,track,dest,audible){
 const list=audible?active(track):[],sig=JSON.stringify(list);
 if(bus.sig===sig)return;
 reset(bus);
 if(!list.length){bus.p.connect(dest);bus.sig=sig;return}
 try{
   const chain=bus.chain=graph(c,bus.p,dest,list);
   bus.sig=sig;
   bus.pending=chain.ready.then(()=>true,()=>bus.chain!==chain);
 }catch{bus.pending=Promise.resolve(false)}
}
async function ready(buses){
 const wait=[...buses.values()].filter(b=>b.pending);
 return (await Promise.all(wait.map(b=>b.pending))).every(Boolean);
}
async function render(tracks,segments,length,master,allowed,solo,encode,depth){
 const selected=tracks.filter(t=>solo?t.id===solo:allowed(t)), byId=new Map(selected.map(t=>[t.id,t]));
 const used=[...new Set(segments.filter(s=>s.buf&&byId.has(s.tr)).map(s=>byId.get(s.tr)))];
 const extra=tail(used),c=new OfflineAudioContext(2,Math.ceil((length+extra)*44100),44100);
 const sum=new GainNode(c,{gain:.9}),inputs=new Map(),chains=[];
 if(extra)sum.connect(new DynamicsCompressorNode(c,master)).connect(c.destination);else sum.connect(c.destination);
 try{
   for(const t of used){
     const g=new GainNode(c,{gain:10**(t.mix.gain/20)}),pan=new StereoPannerNode(c,{pan:t.mix.pan});
     inputs.set(t.id,g);g.connect(pan);
     const chain=graph(c,pan,sum,active(t));chains.push(chain);await chain.ready;
   }
   for(const {tr,buf,t0} of segments)if(buf&&inputs.has(tr)){
     const x=new AudioBufferSourceNode(c,{buffer:buf});x.connect(inputs.get(tr));x.start(Math.max(0,t0),Math.max(0,-t0));
   }
   const data=await c.startRendering(), channels=[data.getChannelData(0),data.getChannelData(1)];
   let peak=0;
   for(const ch of channels)for(let i=0;i<ch.length;i++){if(!Number.isFinite(ch[i]))throw Error("효과 출력 오류");peak=Math.max(peak,Math.abs(ch[i]))}
   if(peak>.98&&(extra||depth!==32))for(const ch of channels)for(let i=0;i<ch.length;i++)ch[i]*=.98/peak;
   return encode(channels,44100,depth);
 }finally{
   for(const g of chains)g.release();
   wrappers.get(c)?.dispose();
 }
}
function install(api){
 const button=document.createElement("button");
 button.id="fx-menu";button.type="button";button.setAttribute("role","menuitem");button.textContent="믹서 FX";button.title="트랙별 효과와 순서 편집";
 document.querySelector("#menus").append(button);
 const panel=document.createElement("dialog");panel.id="fx-panel";panel.setAttribute("aria-labelledby","fx-title");
 panel.innerHTML='<header><h2 id="fx-title">트랙 효과</h2><select id="fx-track" aria-label="편집할 트랙"></select></header><section id="fx-tools"><select id="fx-type" aria-label="추가할 효과"></select><button id="fx-add">＋ 추가</button><button id="fx-radio">라디오 추가</button><button id="fx-phone">전화기 추가</button><button id="fx-all">모두 끄기</button></section><div id="fx-list"></div><p id="fx-hint" role="status"></p><footer><span>이 기기에서 처리 · Tone.js 15.1.22</span><button id="fx-cancel">취소</button><button id="fx-apply">적용</button></footer>';
 document.body.append(panel);
 const el=name=>panel.querySelector("#fx-"+name),list=el("list"),picker=el("track"),type=el("type");
 for(const [id,[label]] of Object.entries(catalog))type.add(new Option(label,id));
 type.value="reverb";
 let tracks,drafts;
 const current=()=>drafts[picker.selectedIndex];
 function add(id){const a=current();if(a.length>=8)return;a.push(clean([{id}])[0]);draw();list.scrollTop=list.scrollHeight}
 function draw(){
   const a=current();list.replaceChildren();
   const disabled=a.every(f=>f.off);
   el("all").textContent=disabled&&a.length?"모두 켜기":"모두 끄기";el("all").disabled=!a.length;
   for(const id of ["add","radio","phone"])el(id).disabled=a.length>=8;
   if(!a.length)list.textContent="효과를 추가하면 위에서 아래 순서로 소리에 적용됩니다.";
   a.forEach((fx,i)=>{
    const [title,,...params]=catalog[fx.id];
    const row=document.createElement("article");row.className=fx.off?"off":"";
    const head=document.createElement("div"),name=document.createElement("strong");name.textContent=(i+1)+"  "+title;head.append(name);row.append(head);list.append(row);
    function action(label,cmd,fn,lock=false){
     const b=document.createElement("button");b.textContent=label;b.dataset.action=cmd;b.disabled=lock;
     b.setAttribute("aria-label",title+" "+({up:"위로",down:"아래로"}[cmd]||label));
     b.onclick=()=>{fn();draw();list.querySelectorAll("article")[Math.min(i,a.length-1)]?.querySelector("button:enabled")?.focus()};head.append(b);
    }
    action(fx.off?"꺼짐":"켜짐","off",()=>fx.off=!fx.off);head.lastChild.setAttribute("aria-pressed",String(!fx.off));
    action("↑","up",()=>a.splice(i-1,0,...a.splice(i,1)),!i);
    action("↓","down",()=>a.splice(i+1,0,...a.splice(i,1)),i===a.length-1);
    action("삭제","remove",()=>a.splice(i,1));
    const sliders=document.createElement("section");row.append(sliders);
    [["효과량","%",0,100,1],...params].forEach(([label,unit,min,max,step],j)=>{
      const l=document.createElement("label"),x=document.createElement("input"),v=document.createElement("output");
      x.type="range";x.min=min;x.max=max;x.step=step;x.value=j?fx.v[j-1]:fx.wet;x.setAttribute("aria-label",label);
      const show=()=>v.textContent=x.value+unit;show();
      x.oninput=()=>{if(j)fx.v[j-1]=+x.value;else fx.wet=+x.value;show();hint()};
      l.append(label,v,x);sliders.append(l);
    });
   });
   hint();
 }
 function hint(){
   const secs=tail([{fx:current()}]);
   el("hint").textContent=current().length+" / 8개 · 적용 후 재생과 WAV에 반영됩니다."+(secs?"  여유 길이 "+secs.toFixed(2)+"초"+(secs===32?" (상한)":""):"");
 }
 button.onclick=e=>{
   e.stopPropagation();
   tracks=api.S.pr.tracks.slice();if(!tracks.length)return;
   drafts=tracks.map(t=>clean(t.fx));picker.replaceChildren();
   tracks.forEach((t,i)=>picker.add(new Option((i+1)+" · "+t.name,i)));
   picker.selectedIndex=Math.max(0,tracks.findIndex(t=>t.id===api.S.cur));draw();panel.showModal();
 };
 picker.onchange=draw;
 el("add").onclick=()=>add(type.value);
 for(const k of ["radio","phone"])el(k).onclick=()=>add(k);
 el("all").onclick=()=>{const a=current(),off=!a.every(f=>f.off);a.forEach(f=>f.off=off);draw()};
 panel.onkeydown=e=>e.stopPropagation();
 el("cancel").onclick=()=>panel.close();
 el("apply").onclick=()=>{
   const edits=tracks.filter((t,i)=>api.S.pr.tracks.includes(t)&&JSON.stringify(clean(t.fx))!==JSON.stringify(drafts[i]));
   panel.close();
   if(edits.length)api.edit(()=>{for(const t of edits){const a=drafts[tracks.indexOf(t)];if(a.length)t.fx=clean(a);else delete t.fx}});
 };
}
window.GOAFX={install,reset,sync,ready,render,tail,clean};
})();
