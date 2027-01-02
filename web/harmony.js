// 음표 길이와 동시음을 반영한 조성·화음 추정, 최소 비용 성부 진행. 외부 통신은 없다.
const mod=n=>((n%12)+12)%12;
const names="C C♯ D E♭ E F F♯ G A♭ A B♭ B".split(" ");
const major=[0,2,4,5,7,9,11], minor=[0,2,3,5,7,8,10];
const pitchName=t=>names[mod(t)]+(Math.floor(t/12)-1);
const keyName=i=>names[i%12]+(i>=12?" 단조":" 장조");
const breath=n=>/^(?:br|breath|숨|息)$/i.test(n.lyric?.trim())||["AP","SP"].includes(n.goPhones?.parts?.[0]);
const hold=n=>/^[-ー―~+]$/.test(n.lyric?.trim());
const end=n=>n.tick+n.dur;
const scaleOf=i=>(i>=12?minor:major).map(p=>mod(p+i));
const sounding=n=>!n.rap&&!breath(n)&&n.dur>0&&Number.isInteger(n.tone);
const error=msg=>{throw Error(msg)};

function chooseKey(notes,others){
  const hist=Array(12).fill(0);
  for(const [list,w] of [[notes,1],[others,.62]])for(const n of list)
    hist[mod(n.tone)]+=Math.min(n.dur,1920)*w;
  let best=0,score=-Infinity;
  for(let k=0;k<24;k++){
    const scale=scaleOf(k);
    let value=0;
    for(let pc=0;pc<12;pc++){
      const i=scale.indexOf(pc);
      value+=hist[pc]*(i<0?-2.5:[1.25,.25,.76,.31,.9,.36,.18][i]);
    }
    if(mod(notes.at(-1).tone)===k%12)value+=Math.min(700,notes.at(-1).dur);
    if(mod(notes[0].tone)===k%12)value+=Math.min(310,notes[0].dur)*.6;
    if(value>score){score=value;best=k}
  }
  return best;
}
// 각 노트와 이웃의 소리를 바탕으로 가장 잘 맞는 온음계 3화음을 찾는다.
function localChord(scale,notes,i,active) {
  const n=notes[i], histogram=Array(12).fill(0);
  histogram[mod(n.tone)]=3;
  for(let j=Math.max(0,i-2);j<=Math.min(notes.length-1,i+2);j++){
    if(j===i)continue;
    const m=notes[j],distance=Math.max(0,m.tick-end(n),n.tick-end(m));
    if(distance<960)histogram[mod(m.tone)]+=Math.min(1,m.dur/480)*.9/(1+distance/240);
  }
  for(const m of active){
    const overlap=Math.min(end(n),end(m))-Math.max(n.tick,m.tick);
    histogram[mod(m.tone)]+=2.4*overlap/n.dur;
  }
  let best,score=-Infinity;
  for(let k=0;k<7;k++){
    const chord=[scale[k],scale[(k+2)%7],scale[(k+4)%7]];
    const v=histogram[chord[0]]*1.04+histogram[chord[1]]+histogram[chord[2]]+(k===0?.06:0);
    if(v>score){score=v;best=chord}
  }
  return best;
}
export function harmony(project,source,selection,side,range,key=-1,force=false){
  if(source?.type!=="vocal"||!selection?.size)error("피아노 롤에서 노래 음표를 선택하세요.");
  const picked=source.notes.filter(n=>selection.has(n.id)).sort((a,b)=>a.tick-b.tick);
  if(picked.some(n=>n.rap))error("랩은 음높이가 고정되지 않습니다. 노래 구간만 선택하세요.");
  const notes=picked.filter(sounding);
  if(!notes.length)error("숨이나 쉼이 아닌 노래 음표를 선택하세요.");
  if(picked.length>4096)error("한 번에 4,096개 이하의 음표를 선택하세요.");
  if(picked.some((n,i)=>i&&end(picked[i-1])>n.tick))error("선택한 음표의 겹침을 먼저 정리하세요.");
  for(let i=0;i<picked.length;i++){
    const n=picked[i],prev=picked[i-1];
    if(hold(n)&&(!prev||breath(prev)||source.notes[source.notes.indexOf(n)-1]!==prev))
      error("이어 부르는 음표 앞의 가사도 함께 선택하세요.");
  }
  const [lo,hi]=range;
  if(!Number.isInteger(lo)||!Number.isInteger(hi)||lo<0||hi>127||lo>=hi||![1,-1].includes(side))error("음역 설정을 확인하세요.");
  const a=notes[0].tick,b=end(notes.at(-1));
  const others=project.tracks.filter(t=>t!==source&&t.type==="vocal"&&!t.mix?.mute)
    .flatMap(t=>t.notes.filter(n=>sounding(n)&&end(n)>a&&n.tick<b)).sort((m,n)=>m.tick-n.tick);
  if(key===-1)key=chooseKey(notes,others);
  if(!Number.isInteger(key)||key<0||key>=24)error("조성을 확인하세요.");
  const scale=scaleOf(key),rows=[];let fallback=0,conflicts=0,outside=0;
  let active=[],cursor=0;
  for(let i=0;i<notes.length;i++){
    const n=notes[i],prev=notes[i-1];
    active=active.filter(m=>end(m)>n.tick);
    while(cursor<others.length&&others[cursor].tick<end(n)){
      const m=others[cursor++];if(end(m)>n.tick)active.push(m);
    }
    const chord=localChord(scale,notes,i,active),row=[];
    for(let tone=lo;tone<=hi;tone++){
      const gap=(tone-n.tone)*side,interval=mod(gap),pc=mod(tone);
      if(gap<3||gap>24||![3,4,7,8,9,0].includes(interval))continue;
      const clash=active.some(m=>[1,2,6,10,11].includes(mod(tone-m.tone))||tone===m.tone);
      if(clash)continue;
      const vertical=(scale.includes(pc)?0:6)+(chord.includes(pc)?0:1.45)
        +(interval===0?5:interval===7?2.3:interval>=8?.96:0)
        +Math.max(0,gap-9)*.4+Math.abs(tone-(lo+hi)/2)*.045;
      const cell={tone,cost:vertical,from:null};
      if(i){
        cell.cost=Infinity;
        for(const before of rows[i-1]){
          const dx=n.tone-prev.tone,dy=tone-before.tone,step=Math.abs(dy);
          const parallel=dx*dy>0&&[7,0].includes(interval)&&interval===mod((before.tone-prev.tone)*side);
          const motion=step*.2+Math.max(0,step-4)*.74+(parallel?4:0)
            +(dx===0&&dy!==0?1.15:0)+(dx*dy<0?-.18:0)
            +((tone-prev.tone)*side<=0||(before.tone-n.tone)*side<=0?.85:0);
          const cost=before.cost+vertical+(n.tick-end(prev)>=480?0:motion);
          if(cost<cell.cost){cell.cost=cost;cell.from=before}
        }
      }
      row.push(cell);
    }
    if(!row.length&&force&&side===1){
      let best;
      for(let tone=Math.max(24,n.tone+1);tone<=Math.min(108,n.tone+24);tone++){
        const d=tone-n.tone,pc=mod(tone);
        const clash=active.some(m=>[1,2,6,10,11].includes(mod(tone-m.tone))||tone===m.tone);
        const dissonant=![3,4,7,8,9,0].includes(mod(d));
        const extra=clash||dissonant;
        const penalty=(extra?30:0)+(scale.includes(pc)?0:3)+(chord.includes(pc)?0:1.5)+Math.abs(d-3)*.8+Math.max(0,tone-hi,lo-tone)*.4;
        const previous=i?rows[i-1]:[null];
        for(const from of previous){
          const cost=penalty+(from?from.cost+.28*Math.abs(tone-from.tone):0);
          if(!best||cost<best.cost)best={cost,tone,from,extra};
        }
      }
      if(best){row.push(best);fallback++;conflicts+=Number(best.extra);outside+=Number(best.tone>hi||best.tone<lo)}
    }
    if(!row.length)error(pitchName(n.tone)+"에서 음역과 다른 성부를 함께 만족하는 "+(side===1?"위":"아래")+" 화음을 찾지 못했습니다. 반대 방향이나 짧은 구간을 선택하세요.");
    rows.push(row);
  }
  let last=rows.at(-1).reduce((m,n)=>m.cost<n.cost?m:n);
  const tones=new Map();
  for(let i=notes.length-1;i>=0;i--){tones.set(notes[i].id,last.tone);last=last.from}
  let previous=tones.get(notes[0].id);
  const result=picked.map(n=>{
    previous=tones.get(n.id)??previous;
    return {...structuredClone(n),tone:previous};
  });
  return {key,notes:result,count:notes.length,fallback,conflicts,outside};
}

function limits(s,source){
  const range=source?.voice==="goaloid"?s.voice?.best:s.banks?.get(source?.voice)?.best;
  if(Array.isArray(range)&&range.length===2)return range.slice();
  return source?.voice==="goaloid"?[45,60]:source?.voice==="guide-m"?[45,72]:[55,81];
}
export function install(api) {
  const menu=document.getElementById("menus");
  if(!api||!menu||document.getElementById("harmonize"))return;
  const btn=document.createElement("button");
  btn.id="harmonize";btn.type="button";btn.setAttribute("role","menuitem");btn.textContent="화음";
  btn.title="선택한 음표에서 화음 트랙 만들기";menu.append(btn);
  const dialog=document.createElement("dialog");dialog.id="harmony-panel";dialog.setAttribute("aria-labelledby","harmony-title");
  dialog.innerHTML='<h2 id="harmony-title">화음 트랙 만들기</h2><p id="harmony-source"></p><div class="harmony-grid"><label>방향<select id="harmony-side"><option value="1">위 화음</option><option value="-1">아래 화음</option></select></label><label>조성<select id="harmony-key"><option value="-1">자동 감지</option></select></label></div><label class="force49"><input type="checkbox" id="harmony-force"> 위 화음 강제 생성 · 권장 음역 초과 허용</label><p id="harmony-result" role="status"></p><p class="harmony-help">선택한 선율과 다른 보컬 트랙의 동시음을 분석해 부드럽게 이어지는 화음을 제안합니다. 원본과 별개로 편집할 수 있습니다.</p><footer><button id="harmony-cancel">취소</button><button id="harmony-apply">새 트랙 만들기</button></footer>';
  document.body.append(dialog);
  const $=id=>dialog.querySelector("#harmony-"+id);
  for(let i=0;i<24;i++)$("key").add(new Option(keyName(i),String(i)));
  function plan(){
    const s=api.S,t=s.pr.tracks.find(t=>t.id===s.cur),rng=limits(s,t);
    $("source").textContent=(t?.name||"트랙")+"  ·  "+s.sel.size+"개 선택  ·  "+pitchName(rng[0])+" – "+pitchName(rng[1]);
    $("force").disabled=$("side").value!=="1";
    try {
      const result=harmony(s.pr,t,s.sel,Number($("side").value),rng,Number($("key").value),$("force").checked);
      const tones=result.notes.map(n=>n.tone);
      $("result").textContent=keyName(result.key)+"  ·  "+result.count+"개 가창 음표  ·  "+pitchName(Math.min(...tones))+" – "+pitchName(Math.max(...tones));
      if(result.fallback)$("result").textContent+=" · 주의: 대체 "+result.fallback+"음 / 음역 밖 "+result.outside+"음 / 충돌 가능 "+result.conflicts+"음";
      $("apply").disabled=false;
      return {t,s,result};
    } catch(e) {
      $("result").textContent=e.message;
      $("apply").disabled=true;
    }
  }
  btn.onclick=()=>{
    $("force").checked=false;$("key").value="-1";$("side").value="1";
    if(!plan()){$("side").value="-1";plan()}
    dialog.showModal();
  };
  $("force").onchange=$("side").onchange=$("key").onchange=plan;
  $("cancel").onclick=()=>dialog.close();
  dialog.addEventListener("keydown",event=>event.stopPropagation());
  $("apply").onclick=()=>{
    const ready=plan();if(!ready)return;
    const {s,t,result}=ready;
    const notes=result.notes.map(n=>({...n,id:crypto.randomUUID()}));
    const track={id:crypto.randomUUID(),type:"vocal",name:t.name+" · "+($("side").value==="1"?"위":"아래")+" 화음",
      hue:((t.hue||0)+1)%6,voice:t.voice,lang:t.lang,attr:structuredClone(t.attr),mix:{...t.mix,gain:Math.max(-48,(t.mix?.gain||0)-5),mute:false,solo:false},notes,curves:{}};
    if(t.ai)track.ai=structuredClone(t.ai);
    dialog.close();
    api.edit(()=>{
      s.pr.tracks.splice(s.pr.tracks.indexOf(t)+1,0,track);
      s.cur=track.id;s.sel.clear();for(const n of notes)s.sel.add(n.id);
    });
  };
}
