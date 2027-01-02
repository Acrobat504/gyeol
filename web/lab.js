"use strict";
(() => {
  // src/studio.ts
  var el = (id) => document.getElementById(id);
  var icon = (path) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>';
  var redraw = () => window.dispatchEvent(new Event("goacaloid-view"));
  function notes(editor) {
    const s = editor.S;
    const current = s.pr.tracks.find((t) => t.id === s.cur);
    return current?.notes ?? [];
  }
  function frame(editor, all) {
    const s = editor.S, roll = el("roll"), list = notes(editor);
    const height = roll.clientHeight - 26 - 62, width = roll.clientWidth - 64;
    if (!list.length || height <= 0 || width <= 0) return;
    const start2 = Math.max(0, list[0].tick - 180);
    let end = start2;
    for (const note of list) end = Math.max(end, note.tick + note.dur);
    s.x = start2;
    s.kx = Math.max(
      all ? 0.012 : 0.108,
      Math.min(all ? 0.4 : 0.18, (width - 34) / (end - start2 + 60))
    );
    let lo = 128, hi = 0;
    for (const note of list) {
      if ((note.tick - start2) * s.kx > width) break;
      lo = Math.min(lo, note.tone);
      hi = Math.max(hi, note.tone);
    }
    if (lo <= hi) {
      s.ky = Math.max(9, Math.min(31, Math.floor((height - 28) / (hi - lo + 1))));
      s.y = Math.max(
        23 + Math.min(80, height / s.ky),
        Math.min(109, (lo + hi - 1 + height / s.ky) / 2)
      );
    }
    redraw();
  }
  function inspector(editor) {
    const panel = el("side"), nav = document.createElement("nav");
    nav.id = "inspector";
    nav.setAttribute("aria-label", "속성 전환");
    nav.innerHTML = '<button id="track-settings">트랙 설정</button><button id="note-settings">음표 속성</button>';
    const buttons = [...nav.querySelectorAll("button")];
    let active = 0, previous = "", selected = false;
    function show(index, reset) {
      const groups = panel.querySelectorAll(":scope > section");
      active = index < groups.length ? index : 0;
      groups.forEach((section, i) => {
        section.hidden = i !== active;
        section.id = "studio-group-" + i;
        buttons[i]?.setAttribute("aria-controls", section.id);
        buttons[i]?.setAttribute("aria-pressed", String(i === active));
      });
      if (reset) panel.scrollTop = 0;
    }
    buttons.forEach((b, i) => b.onclick = () => show(i, true));
    function refresh() {
      if (nav.parentNode === panel) return;
      const groups = panel.querySelectorAll(":scope > section");
      if (!groups.length) {
        previous = "";
        selected = false;
        return;
      }
      const id = editor.S.cur, hasSelection = editor.S.sel.size > 0;
      const reset = id !== previous || hasSelection !== selected;
      previous = id;
      selected = hasSelection;
      nav.hidden = groups.length === 1;
      panel.prepend(nav);
      const heading = groups[0].querySelector("h2");
      if (heading)
        heading.textContent = groups.length === 1 ? "반주 트랙" : "보컬 트랙";
      if (editor.S.sel.size === 1 && groups.length === 2) {
        const note = notes(editor).find((n) => editor.S.sel.has(n.id));
        if (note) {
          const tone = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][note.tone % 12] + (Math.floor(note.tone / 12) - 1);
          const meta = document.createElement("small");
          meta.textContent = tone + "   ·   " + note.dur + " ticks";
          groups[1].querySelector("h2")?.append(meta);
        }
      }
      show(reset ? Number(selected) : active, reset);
    }
    new MutationObserver(refresh).observe(panel, { childList: true });
    refresh();
  }
  function mountStudio(base) {
    const editor = base;
    const top = document.createElement("div");
    top.id = "studio-top";
    top.innerHTML = '<button id="identity" data-action="about" title="GOACALOID 정보"><img src="small.png" width="32" height="32" alt=""><img src="wordmark.svg" width="117" height="13" alt="GOACALOID"></button><div id="commands"><button data-action="new">새 프로젝트</button><button data-action="open">열기</button><button data-action="save">저장</button></div><span id="doc-title"></span><div id="view-tools"><button id="fit-notes" title="현재 트랙의 음표를 화면에 맞추기">' + icon("M3 9V4h6m6 0h6v5m0 6v5h-6m-6 0H3v-5m3-2h5v-3h7") + '화면 맞춤</button><button id="large-type" title="화면 글자 크기 전환">' + icon("M2 19 8 5h1l6 14M4 14h9m1-4h8m-4 0v9") + '큰 글자</button><i></i><button data-action="undo" aria-label="실행 취소" title="실행 취소 (Ctrl+Z)">' + icon("M9 5 3 11l6 6M4 11h10a6 6 0 0 1 6 6v2") + '</button><button data-action="redo" aria-label="다시 실행" title="다시 실행 (Ctrl+Y)">' + icon("M15 5l6 6-6 6m5-6H10a6 6 0 0 0-6 6v2") + "</button></div>";
    el("bar").before(top);
    const menu = el("menus");
    if (menu) el("commands").replaceWith(menu);
    for (const b of top.querySelectorAll("[data-action]"))
      b.onclick = () => editor.run(b.dataset.action);
    function title() {
      const s = editor.S, name = s.path?.split(/[\\/]/).at(-1)?.replace(/\.gyeol$/i, "") || s.pr.name;
      const label = el("doc-title");
      label.textContent = name;
      label.title = name + (s.dirty ? " · 저장 안 됨" : "");
      label.classList.toggle("dirty", s.dirty);
    }
    title();
    window.addEventListener("goacaloid-state", title);
    function reading(on) {
      document.body.classList.toggle("reading", on);
      el("large-type").setAttribute("aria-pressed", String(on));
      redraw();
    }
    let large = false;
    try {
      large = localStorage.getItem("studio-large") === "1";
    } catch {
    }
    reading(large);
    el("large-type").onclick = () => {
      large = !large;
      reading(large);
      try {
        localStorage.setItem("studio-large", large ? "1" : "0");
      } catch {
      }
    };
    el("fit-notes").onclick = () => frame(editor, true);
    const heads = el("heads");
    function captions() {
      for (const label of heads.querySelectorAll(".head b")) {
        const detail = label.querySelector("small");
        if (!detail) continue;
        label.setAttribute(
          "title",
          label.firstChild?.textContent + " · " + detail.textContent
        );
        if (detail.textContent?.startsWith("GOAROSA ("))
          detail.textContent = "GOAROSA · 임시 음성";
      }
      el("fit-notes").disabled = !notes(editor).length;
    }
    new MutationObserver(captions).observe(heads, { childList: true });
    captions();
    inspector(editor);
    window.addEventListener("goacaloid-open", () => frame(editor, false));
    if (!document.body.hasAttribute("data-resumed")) frame(editor, false);
  }

  // src/analysis.ts
  var RATE = 12e3;
  var HOP = 0.01;
  var clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  var step = HOP * RATE;
  function vibratoAt(n, sec) {
    const t = sec - n.start - n.delay;
    return t <= 0 ? 0 : n.depth * Math.min(1, t / 0.04) * clamp((n.end - sec) / 0.08, 0, 1) * Math.sin(2 * Math.PI * n.rate * t);
  }

  // src/project.ts
  function ticksAt(tempos) {
    if (!tempos.length || tempos[0].tick !== 0 || tempos.some(
      (t, i) => !Number.isFinite(t.bpm) || t.bpm < 1 || t.bpm > 1e3 || !Number.isSafeInteger(t.tick) || i > 0 && t.tick <= tempos[i - 1].tick
    ))
      throw Error("프로젝트 템포를 확인하세요.");
    let sec = 0;
    const map = tempos.map(({ tick, bpm }, i) => {
      if (i) sec += (tick - tempos[i - 1].tick) / (8 * tempos[i - 1].bpm);
      return { tick, sec, scale: bpm * 8 };
    });
    return (time) => {
      let lo = 0, hi = map.length;
      while (hi - lo > 1) {
        const mid = lo + hi >> 1;
        if (map[mid].sec <= time) lo = mid;
        else hi = mid;
      }
      const t = map[lo];
      return Math.round(t.tick + (time - t.sec) * t.scale);
    };
  }
  function tokenize(text) {
    const bits = text.normalize("NFC").match(/[a-zA-Z]+(?:['’][a-zA-Z]+)*|[+~\-]|\p{L}/gu) ?? [];
    const out = [];
    for (const b of bits) {
      if (/[ゃゅょぁぃぅぇぉャュョァィゥェォ]/.test(b) && /[ぁ-ヿ]$/.test(out.at(-1) ?? ""))
        out[out.length - 1] += b;
      else out.push(b.replace("’", "'"));
    }
    return out;
  }
  function alignLyrics(text, notes2, lang) {
    const lyrics = notes2.map(
      () => ({ ko: "아", ja: "あ", en: "ah" })[lang]
    );
    let index = 0, used = 0, extra = 0;
    const ranges = text.split(/\r?\n/).map((line) => {
      const stamp = line.match(/^\s*\[(\d+):(\d{1,2}(?:\.\d+)?)\]/);
      const tokens = tokenize(line.slice(stamp?.[0].length ?? 0));
      if (!stamp) return { tokens };
      const sec = Number(stamp[1]) * 60 + Number(stamp[2]);
      const at2 = notes2.reduce(
        (j, n, i) => Math.abs(n.start - sec) < Math.abs(notes2[j].start - sec) ? i : j,
        0
      );
      return { tokens, at: at2 };
    });
    for (const line of ranges) {
      if (line.at !== void 0) {
        if (line.at < index) throw Error("가사 시간표가 앞줄의 음표와 겹칩니다.");
        index = line.at;
      }
      for (const token of line.tokens) {
        if (index >= lyrics.length) {
          extra++;
          continue;
        }
        lyrics[index++] = token;
        used++;
      }
    }
    return { lyrics, extra, used };
  }
  var round = (v) => Math.round(v * 100) / 100 || 0;
  function addPoint(curve, tick, value) {
    const prev = curve.t.at(-1);
    if (prev !== void 0 && prev >= tick) {
      curve.v[curve.v.length - 1] = round(value);
      return;
    }
    curve.t.push(tick);
    curve.v.push(round(value));
  }
  var empty = () => ({ t: [], v: [] });
  var uid = () => crypto.randomUUID();
  function makeTrack(project, data, opt) {
    if (project.format !== "gyeol" || project.version !== 1 || !data.notes.length)
      throw Error("이 프로젝트 형식은 지원되지 않습니다.");
    if (!Number.isFinite(opt.start) || opt.start < 0 || !Number.isFinite(opt.amount) || opt.amount < 0 || opt.amount > 1.5)
      throw Error("시작 시각과 표현량을 확인하세요.");
    const convert = ticksAt(project.tempos), tick = (sec) => convert(sec + opt.start);
    const { lyrics, extra } = alignLyrics(opt.text, data.notes, opt.lang);
    if (extra)
      throw Error(
        "음표보다 가사 단위가 " + extra + "개 많습니다. 가사를 줄여 주세요."
      );
    const curves = {
      pitch: empty(),
      loud: empty(),
      tension: empty(),
      breath: empty()
    };
    const amount = opt.amount;
    const notes2 = data.notes.map((n, i) => {
      const t = tick(n.start), end = tick(n.end), prev = data.notes[i - 1], next = data.notes[i + 1];
      if (!prev || n.start - prev.end > 0.06) {
        const before = Math.max(0, t - 1);
        if (before < t)
          Object.values(curves).forEach((c) => addPoint(c, before, 0));
      }
      for (let j = 0; j < n.frames.length; j += 2) {
        const f = n.frames[j], x = clamp(tick(f.sec), t, end - 1);
        const onset = n.accent * Math.exp(-(f.sec - n.start) / 0.065);
        const db = f.db - data.center;
        const air = Math.sqrt(f.noise) * 75;
        addPoint(
          curves.pitch,
          x,
          clamp(
            (f.midi - n.midi - vibratoAt(n, f.sec)) * 100 * amount,
            -300,
            300
          )
        );
        addPoint(
          curves.loud,
          x,
          clamp((db * 0.72 + onset * 0.23) * amount, -24, 12)
        );
        addPoint(
          curves.tension,
          x,
          clamp((db * 2 + onset * 3.8) * amount, -100, 100)
        );
        addPoint(
          curves.breath,
          x,
          clamp((air + Math.max(0, -db - 5) * 1.25) * amount, 0, 100)
        );
      }
      if (!next || next.start - n.end > 0.06)
        Object.values(curves).forEach((c) => addPoint(c, end, 0));
      return {
        id: uid(),
        tick: t,
        dur: Math.max(1, end - t),
        tone: n.midi,
        lyric: lyrics[i],
        attr: {
          vibStart: n.delay,
          vibEase: 0.04,
          vibDepth: n.depth * amount,
          vibRate: n.rate
        }
      };
    });
    return {
      type: "vocal",
      id: uid(),
      name: opt.name.trim().slice(0, 48) || "녹음 분석",
      hue: project.tracks.length % 6,
      mix: { gain: 0, pan: 0, mute: false, solo: opt.solo },
      voice: "goaloid",
      lang: opt.lang,
      ai: { pitch: false, expr: 1 },
      attr: {
        tLeft: 0.04,
        tRight: 0.04,
        dLeft: 0,
        dRight: 0,
        vibStart: 0.3,
        vibEase: 0.04,
        vibDepth: 0,
        vibRate: 5.6,
        consonant: 1
      },
      notes: notes2,
      curves
    };
  }
  function insertTrack(editor, data, opt) {
    const { S, A } = editor;
    const track = makeTrack(S.pr, data, opt), first = track.notes[0];
    A.stop();
    editor.edit(() => {
      S.pr.tracks.push(track);
      S.cur = track.id;
      S.x = Math.max(0, first.tick - 240);
      S.y = first.tone + 7;
      S.sel.clear();
      S.sel.add(first.id);
    });
    A.seek(opt.start);
    return track;
  }

  // src/transfer.ts
  function timeOf(tempos, tick) {
    let elapsed = 0;
    for (let i = 0; i < tempos.length && tempos[i].tick < tick; i++) {
      const t = tempos[i];
      elapsed += (Math.min(tick, tempos[i + 1]?.tick ?? tick) - t.tick) / (8 * t.bpm);
    }
    return elapsed;
  }
  function lower(x, t) {
    let lo = 0, hi = x.length;
    while (lo < hi) {
      const m = lo + hi >>> 1;
      if (x[m] < t) lo = m + 1;
      else hi = m;
    }
    return lo;
  }
  function at(c, x) {
    if (!c.t.length) return 0;
    const i = lower(c.t, x);
    if (i === 0) return c.v[0];
    if (i === c.t.length) return c.v[i - 1];
    return c.v[i - 1] + (c.v[i] - c.v[i - 1]) * (x - c.t[i - 1]) / (c.t[i] - c.t[i - 1]);
  }
  function spliceLane(old = { t: [], v: [] }, incoming, notes2) {
    const points = /* @__PURE__ */ new Map();
    let index = 0;
    for (const n of notes2) {
      const start2 = n.tick, end = start2 + n.dur;
      while (index < old.t.length && old.t[index] < start2) {
        points.set(old.t[index], old.v[index]);
        index++;
      }
      while (index < old.t.length && old.t[index] < end) index++;
      if (start2 > 0 && !points.has(start2 - 1))
        points.set(start2 - 1, at(old, start2 - 1));
      points.set(start2, at(incoming, start2));
      for (let i = lower(incoming.t, start2); i < incoming.t.length && incoming.t[i] < end; i++)
        points.set(incoming.t[i], incoming.v[i]);
      points.set(end - 1, at(incoming, end - 1));
      points.set(end, at(old, end));
    }
    for (; index < old.t.length; index++) points.set(old.t[index], old.v[index]);
    const t = [...points.keys()].sort((a, b) => a - b);
    return { t, v: t.map((x) => points.get(x)) };
  }
  function selection(editor, count) {
    const { S } = editor;
    const target = S.pr.tracks.find(
      (t) => t.id === S.cur && t.type === "vocal"
    );
    const notes2 = target?.notes.filter((n) => S.sel.has(n.id)) ?? [];
    if (!target || !notes2.length || count !== notes2.length)
      throw Error(
        "녹음과 선택한 음표 수가 같아야 합니다. 현재 선택 " + notes2.length + "개, 분석 " + count + "개."
      );
    if (notes2.some((n) => n.rap || n.dur < 2))
      throw Error("랩 또는 너무 짧은 음표는 표현 복사에서 제외해 주세요.");
    if (target.notes.some(
      (n, i, a) => i > 0 && a[i - 1].tick + a[i - 1].dur > n.tick && (S.sel.has(n.id) || S.sel.has(a[i - 1].id))
    ))
      throw Error("선택한 구간의 겹친 음표를 먼저 정리하세요.");
    return { target, notes: notes2 };
  }
  function transferReason(editor, count) {
    try {
      selection(editor, count);
      return "";
    } catch (e) {
      return e.message;
    }
  }
  function transfer(editor, a, amount) {
    const { target, notes: notes2 } = selection(editor, a.notes.length);
    const sec = (t) => timeOf(editor.S.pr.tempos, t);
    const mapped = a.notes.map((n, i) => {
      const { tick, dur } = notes2[i], start2 = sec(tick), end = sec(tick + dur);
      const scale = (end - start2) / (n.end - n.start);
      const rate = n.rate / scale, delay = n.delay * scale;
      const fit = rate >= 3 && rate <= 9 && end - start2 - delay > 0.4;
      return {
        ...n,
        start: start2,
        end,
        delay: fit ? delay : 0.3,
        rate: fit ? rate : 5.6,
        depth: fit ? n.depth : 0,
        frames: n.frames.map((f) => ({
          ...f,
          sec: start2 + (f.sec - n.start) * scale
        }))
      };
    });
    const ref = makeTrack(
      editor.S.pr,
      { ...a, notes: mapped },
      { amount, start: 0, text: "", lang: "ko", name: "", solo: false }
    );
    const curves = { ...target.curves };
    for (const [lane, c] of Object.entries(ref.curves))
      curves[lane] = spliceLane(curves[lane], c, notes2);
    const attrs = notes2.map((n, i) => ({ ...n.attr, ...ref.notes[i].attr }));
    editor.A.stop();
    editor.edit(() => {
      target.curves = curves;
      notes2.forEach((n, i) => {
        n.attr = attrs[i];
      });
    });
  }

  // src/ui.ts
  function start() {
    const editor = window.__gyeol;
    if (!editor) {
      setTimeout(start, 40);
      return;
    }
    const button = document.createElement("button");
    button.id = "analyse";
    button.title = "내 녹음에서 음표와 표현 가져오기";
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 9v6m4-9v12m4-16v20m4-14v8m4-11v14m4-10v6"/></svg>녹음 분석';
    button.onclick = () => openLab(editor);
    document.querySelector("#bar > div:last-child").prepend(button);
    mountStudio(editor);
  }
  start();
  function openLab(editor) {
    const dialog = document.querySelector("#dlg");
    if (dialog.open) return;
    editor.A.stop();
    dialog.className = "lab";
    dialog.innerHTML = `
 <div class="lab-head"><div><h2>녹음에서 보컬 가져오기</h2>
 <p>직접 녹음했거나 사용 허가를 받은 독창 파일을 선택하세요. 오디오와 가사는 이 기기에서만 분석합니다.</p></div><b>GOACALOID</b></div>
 <section class="source">
   <label class="choose">파일 선택<input id="recording" type="file" accept=".wav,.mp3,.flac,audio/wav,audio/mpeg,audio/flac"></label>
   <span id="filename">WAV · MP3 · FLAC　최대 10분</span>
   <label>분석 대상 <select id="method"><option value="mono">보컬 원음</option><option value="center">스테레오 중앙 분리</option></select></label>
   <label>피치 <select id="contour"><option value="natural">자연스럽게</option><option value="smooth">부드럽게</option></select></label>
   <label>최소 음표 <select id="length"><option value="0.06">60 ms</option><option value="0.09" selected>90 ms</option><option value="0.16">160 ms</option></select></label>
 </section>
 <div class="result"><canvas id="plot" width="1560" height="252" aria-label="추정 음표와 피치, 강약"></canvas>
 <div class="listen"><button id="listen" disabled>▶ 분석음 듣기</button><output id="stats" aria-live="polite">녹음을 선택하면 음높이와 강약을 표시합니다.</output></div></div>
 <div id="suggest" aria-live="polite">중앙 분리는 좌우에 공통으로 담긴 소리를 강조합니다. 중앙의 악기도 남을 수 있습니다.</div>
 <div class="lab-row"><label>적용 대상 <select id="destination"><option value="new">새 보컬 트랙</option><option value="selected">선택 음표에 표현만</option></select></label><label>기본 언어 <select id="language"><option value="ko">한국어</option><option value="en">English</option><option value="ja">日本語</option></select></label>
 <label>시작 <select id="offset"><option value="0">곡 처음</option><option value="cursor">재생 위치</option></select></label>
 <label>표현량 <input id="amount" type="range" min="0" max="150" step="5" value="100"><output id="level">100%</output></label>
 <label><input id="solo" type="checkbox" checked> 새 트랙 솔로</label></div>
 <textarea id="words" maxlength="20000" aria-label="녹음 가사" placeholder="가사를 직접 입력하세요. 한글·가나는 음절별, 영어는 단어별로 배치합니다. 앞 소리를 끌 때는 -, 다음 영어 음절에는 +를 입력하세요. 줄 앞에 [00:03.50]처럼 시작 시각을 적을 수 있습니다."></textarea>
 <p id="match">비워 둔 음표는 언어에 따라 아 / ah / あ 로 채웁니다. 음성 인식 기능은 없습니다.</p>
 <div class="acts"><span id="scope">새 트랙을 추가합니다. Ctrl+Z로 취소할 수 있습니다.</span><button id="discard">취소</button><button class="go" id="apply" disabled>새 보컬 트랙에 적용</button></div>`;
    const get = (id) => dialog.querySelector("#" + id);
    const set = (id, s) => get(id).textContent = s;
    const file = get("recording"), method = get("method"), min = get("length");
    const lang = () => get("language").value, text = () => get("words").value;
    const apply = get("apply"), listen = get("listen");
    let context, audio, playback;
    let worker, analysis, revision = 0;
    const stop = () => {
      if (playback) {
        playback.onended = null;
        playback.stop();
        playback.disconnect();
        playback = void 0;
      }
      set("listen", "▶ 분석음 듣기");
    };
    listen.onclick = () => {
      if (playback) {
        stop();
        return;
      }
      if (!audio || !context) return;
      void context.resume();
      playback = context.createBufferSource();
      playback.buffer = audio;
      playback.connect(context.destination);
      playback.onended = stop;
      playback.start();
      set("listen", "■ 정지");
    };
    const selected = () => get("destination").value === "selected";
    function update() {
      const existing = selected();
      for (const id of ["language", "offset", "solo", "words"])
        get(id).disabled = existing;
      set(
        "scope",
        existing ? "선택 구간의 피치·음량·긴장도·숨소리·비브라토를 교체합니다. Ctrl+Z로 취소할 수 있습니다." : "새 트랙을 추가합니다. Ctrl+Z로 취소할 수 있습니다."
      );
      set("apply", existing ? "선택 음표에 적용" : "새 보컬 트랙에 적용");
      apply.disabled = true;
      set("level", get("amount").value + "%");
      if (!analysis) return;
      if (existing) {
        const reason = transferReason(editor, analysis.notes.length);
        set(
          "match",
          reason || "선택한 " + analysis.notes.length + "음에 순서대로 맞춥니다. 기존 가사, 음정, 길이, AI 설정은 유지합니다."
        );
        apply.disabled = !!reason;
        return;
      }
      try {
        const { lyrics, used, extra } = alignLyrics(
          text(),
          analysis.notes,
          lang()
        );
        set(
          "match",
          extra ? "가사가 " + extra + "개 더 많습니다. 줄여서 다시 확인하세요." : "배치 " + used + " / " + lyrics.length + "　" + lyrics.slice(0, 16).join(" · ") + (lyrics.length > 16 ? " …" : "")
        );
        apply.disabled = !!extra;
      } catch (e) {
        set("match", e.message);
      }
    }
    function reset() {
      revision++;
      stop();
      worker?.terminate();
      worker = void 0;
      analysis = void 0;
      audio = void 0;
      apply.disabled = listen.disabled = true;
      draw(get("plot"));
      set(
        "match",
        "가사는 입력한 순서대로 배치하고, 비워 둔 음표는 모음으로 채웁니다."
      );
      set(
        "suggest",
        method.value === "center" ? "스테레오 중앙의 악기도 남을 수 있습니다. 분리한 소리를 먼저 확인하세요." : "반주와 화음이 섞이면 악기 음높이를 잘못 잡을 수 있습니다."
      );
    }
    function fail(s) {
      reset();
      set("stats", s);
    }
    async function load() {
      reset();
      const f = file.files?.[0], job = revision;
      if (!f) return;
      set("filename", f.name);
      if (f.size > 220 * 1024 * 1024)
        return fail("220 MB 이하 파일을 선택하세요.");
      set("stats", "오디오를 읽고 있습니다…");
      try {
        context ??= new AudioContext({ sampleRate: RATE });
        const bytes = await f.arrayBuffer();
        if (job !== revision) return;
        const decoded = await context.decodeAudioData(bytes);
        if (job !== revision) return;
        if (decoded.duration > 600 || decoded.numberOfChannels > 2)
          return fail("10분 이내 모노 또는 스테레오 녹음을 선택하세요.");
        if (method.value === "center" && decoded.numberOfChannels !== 2)
          return fail("모노 파일은 보컬 원음으로 분석하세요.");
        const left = decoded.getChannelData(0).slice();
        let right;
        if (decoded.numberOfChannels === 2) {
          const r = decoded.getChannelData(1);
          if (method.value === "center") right = r.slice();
          else
            for (let i = 0; i < left.length; i++)
              left[i] = (left[i] + r[i]) * 0.5;
        }
        audio = context.createBuffer(1, left.length, RATE);
        audio.copyToChannel(left, 0);
        worker = new Worker("analysis-worker.js?v=0.4.9");
        worker.onerror = () => {
          if (job === revision)
            fail("분석기를 실행하지 못했습니다. 앱을 다시 열어 주세요.");
        };
        worker.onmessage = ({ data }) => {
          if (job !== revision) return;
          if (data.error) return fail(data.error);
          if ("progress" in data) {
            set(
              "stats",
              "음표를 찾고 있습니다… " + Math.round(data.progress * 100) + "%"
            );
            return;
          }
          worker?.terminate();
          worker = void 0;
          if (data.stem) audio.copyToChannel(data.stem, 0);
          const a = data.analysis;
          analysis = a;
          listen.disabled = false;
          const vibrato = a.notes.filter((n) => n.depth > 0).length, attacks = a.notes.filter((n) => n.accent >= 3).length;
          set(
            "stats",
            a.duration.toFixed(1) + "초 중 유성 " + a.voiced.toFixed(1) + "초　·　" + a.notes.length + "음　·　" + a.phrases + "구절　·　평균 주기성 " + Math.round(a.confidence * 100) + "%"
          );
          const idea = a.range > 10 || attacks > a.notes.length * 0.35 ? "강세가 뚜렷한 표현" : vibrato ? "여운이 있는 표현" : "고르게 이어지는 표현";
          set(
            "suggest",
            "표현 제안　" + idea + "　/　강약 폭 " + a.range.toFixed(1) + " dB · 강한 시작 " + attacks + "음 · 비브라토 " + vibrato + "음　 감정의 확정 판단은 아닙니다."
          );
          draw(get("plot"), a);
          update();
        };
        set("stats", right ? "중앙 성분 분리 중…" : "음표 분석 중…");
        worker.postMessage(
          { left, right, contour:get("contour").value, minDuration: Number(min.value) },
          right ? [left.buffer, right.buffer] : [left.buffer]
        );
      } catch (e) {
        if (job === revision)
          fail("녹음을 열지 못했습니다. " + e.message);
      }
    }
    get("contour").onchange = file.onchange = method.onchange = min.onchange = load;
    get("destination").onchange = get("language").onchange = get("words").oninput = get("amount").oninput = update;
    get("discard").onclick = () => dialog.close();
    apply.onclick = () => {
      if (!analysis) return;
      try {
        if (selected())
          transfer(editor, analysis, Number(get("amount").value) / 100);
        else {
          insertTrack(editor, analysis, {
            text: text(),
            lang: lang(),
            start: get("offset").value === "0" ? 0 : editor.S.pos,
            name: file.files[0].name.replace(/\.[^.]+$/, ""),
            solo: get("solo").checked,
            amount: Number(get("amount").value) / 100
          });
          window.dispatchEvent(new Event("goacaloid-open"));
        }
        dialog.close();
      } catch (e) {
        set("match", e.message);
      }
    };
    dialog.onclose = () => {
      reset();
      void context?.close();
      dialog.onclose = null;
      dialog.replaceChildren();
      dialog.className = "";
    };
    draw(get("plot"));
    dialog.showModal();
  }
  function draw(canvas, a) {
    const c = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
    c.clearRect(0, 0, w, h);
    c.strokeStyle = "#30343c";
    c.lineWidth = 1;
    for (let x2 = 0; x2 < w; x2 += w / 12) {
      c.beginPath();
      c.moveTo(x2, 0);
      c.lineTo(x2, h);
      c.stroke();
    }
    for (let y2 = 0; y2 < h; y2 += 42) {
      c.beginPath();
      c.moveTo(0, y2);
      c.lineTo(w, y2);
      c.stroke();
    }
    if (!a) return;
    const tones = a.notes.map((n) => n.midi);
    const low = Math.min(...tones) - 2, high = Math.max(...tones) + 2;
    const x = (s) => w * s / a.duration, y = (m) => 14 + 152 * (high - m) / (high - low);
    for (const n of a.notes) {
      c.fillStyle = "#34548b";
      c.fillRect(
        x(n.start),
        y(n.midi) - 8,
        Math.max(1, x(n.end - n.start) - 2),
        16
      );
      c.fillStyle = "#4b9798";
      c.beginPath();
      for (const f of n.frames) {
        const level = Math.min(60, Math.max(2, 32 + (f.db - a.center) * 1.9));
        c.fillRect(x(f.sec), h - level, Math.max(1, x(0.01)), level);
        c.lineTo(x(f.sec), y(f.midi));
      }
      c.strokeStyle = "#afd5ff";
      c.lineWidth = 2;
      c.stroke();
    }
  }
})();
