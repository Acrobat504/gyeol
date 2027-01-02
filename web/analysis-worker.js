"use strict";
(() => {
  // src/analysis.ts
  var RATE = 12e3;
  var HOP = 0.01;
  var clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  function quantile(x, p = 0.5) {
    const a = x.slice().sort((i, j) => i - j);
    return a[Math.floor((a.length - 1) * p)] ?? 0;
  }
  var mean = (a) => a.reduce((sum, x) => sum + x, 0) / Math.max(a.length, 1);
  var span = 420;
  var minLag = 11;
  var maxLag = 171;
  var step = HOP * RATE;
  function estimate(x, start, d) {
    let sum = 0, best = minLag;
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      let sq = 0;
      for (let i = start; i < start + span; i++) {
        const v = x[i] - x[i + lag];
        sq += v * v;
      }
      sum += sq;
      d[lag] = sum > 1e-15 ? sq * lag / sum : 1;
      if (lag > minLag && lag <= maxLag && d[lag] < d[best]) best = lag;
      if (lag > minLag && d[lag - 1] < 0.15 && d[lag] >= d[lag - 1]) {
        best = lag - 1;
        break;
      }
    }
    const a = d[best - 1], b = d[best], c = d[best + 1];
    const offset = clamp(0.5 * (a - c) / (a - 2 * b + c || 1), -0.5, 0.5);
    return {
      midi: 69 + 12 * Math.log2(RATE / ((best + offset) * 440)),
      confidence: clamp(1 - b, 0, 1)
    };
  }
  function vibrato(frames, start, end) {
    const none = { rate: 5.6, depth: 0, delay: 0.3 };
    if (end - start < 0.55) return none;
    const samples = frames.slice(5, -4);
    const avg = mean(samples.map((f) => f.midi)), tm = mean(samples.map((f) => f.sec));
    const slope = samples.reduce((s, f) => s + (f.midi - avg) * (f.sec - tm), 0) / samples.reduce((s, f) => s + (f.sec - tm) ** 2, 0);
    const residual = samples.map((f) => f.midi - avg - slope * (f.sec - tm));
    const energy = mean(residual.map((x) => x * x));
    let rate = 0, depth = 0, phase = 0;
    for (let k = 40; k <= 80; k++) {
      let a = 0, b = 0;
      samples.forEach((f, i) => {
        const angle = 2 * Math.PI * (k / 10) * (f.sec - start);
        a += residual[i] * Math.sin(angle);
        b += residual[i] * Math.cos(angle);
      });
      const amplitude = 2 * Math.hypot(a, b) / samples.length;
      if (amplitude > depth) {
        depth = amplitude;
        rate = k / 10;
        phase = Math.atan2(b, a);
      }
    }
    if (depth < 0.075 || depth > 0.95 || depth * depth < energy * 1.15 || samples.some((f,i)=>i&&f.sec-samples[i-1].sec>.031))
      return none;
    const delay = (1 - phase / (2 * Math.PI)) % 1 / rate;
    return end - start - delay > 0.4 ? { rate, depth, delay } : none;
  }
  // 음표 경계 탐색용 추세와 실제 노래의 빠른 흔들림을 분리한다.
  function cleanF0(group, mode) {
    const raw = group.map(f=>f.midi), repaired=raw.slice();
    // 양쪽 모두 원래 음정으로 이어지는 짧은 섬만 보간한다.
    for(let i=1;i<raw.length-1;i++){
      const left=raw[i-1],jump=Math.abs(raw[i]-left);
      if(jump<1.45)continue;
      const oct=Math.abs(jump-12)<1||Math.abs(jump-24)<1;
      for(let j=i+1;j<raw.length && group[j].sec-group[i].sec<(oct?.051:.031);j++){
        if(Math.abs(raw[j]-left)>.72)continue;
        for(let k=i;k<j;k++){
          const expect=left+(raw[j]-left)*(group[k].sec-group[i-1].sec)/(group[j].sec-group[i-1].sec);
          const fold=raw[k]-12*Math.round((raw[k]-expect)/12);
          repaired[k]=oct&&Math.abs(fold-expect)<.45?fold:expect;
        }
        i=j;break;
      }
    }
    const mid=repaired.map((v,i)=>{
      const a=repaired.slice(Math.max(0,i-2),i+3),m=quantile(a);
      if(Math.abs(v-m)>1.7 && (i<2||i>=raw.length-2||group[i].confidence<.9))return m;
      return v;
    });
    const radius=mode==="smooth"?4:2;
    return group.map((f,i)=>{
      let sum=0,weight=0;
      for(let j=Math.max(0,i-radius);j<=Math.min(raw.length-1,i+radius);j++){
        const diff=Math.abs(mid[j]-mid[i]);
        if(diff>.72||Math.abs(group[j].sec-f.sec)>(radius+.1)*HOP)continue;
        const w=(1-Math.abs(j-i)/(radius+1))*Math.max(.08,group[j].confidence-.74);
        sum+=mid[j]*w;weight+=w;
      }
      return {...f,midi:sum/weight};
    });
  }

  function segment(group, notes, duration, minDuration, mode) {
    if (group.length < 6) return;
    group=cleanF0(group,mode);
    const local = group.map(
      (f, i) => quantile(group.slice(Math.max(0, i - 2), i + 3).map((x) => x.midi))
    );
    const smooth=local.map((x,i)=>{const area=local.slice(Math.max(0,i-6),i+7);return Math.max(...area)-Math.min(...area)>1.65?x:mean(area)});
    let a = 0;
    const flush = (b) => {
      const frames = group.slice(a, b);
      const start = Math.max(0, frames[0].sec - 5e-3), end = Math.min(duration, frames.at(-1).sec + 5e-3);
      if (end - start < minDuration - 1e-3) return;
      const midi = Math.round(quantile(frames.map((x) => x.midi)));
      const accent = clamp(
        quantile(
          frames.slice(0, 9).map((f) => f.db),
          0.8
        ) - quantile(frames.map((f) => f.db)),
        0,
        9
      );
      notes.push({
        start,
        end,
        midi,
        frames,
        accent,
        ...vibrato(frames, start, end)
      });
    };
    const hold = Math.round(minDuration / HOP);
    for (let i = hold; i <= group.length - hold; i++) {
      const base = quantile(smooth.slice(Math.max(a, i - 25), i));
      const next = smooth.slice(i, i + hold);
      const change = Math.abs(quantile(next) - base) > 0.78 && Math.abs(smooth[i] - base) > 0.57;
      const attack = group[i].db - group[i - 2].db > 5 && group[i - 2].db < group[i - 5].db - 5 && group[i + 3].db > group[i - 2].db + 5;
      if (change || attack) {
        flush(i);
        a = i;
        i += hold - 1;
      }
    }
    flush(group.length);
  }
  function analyze(source, minDuration = 0.09, progress = (v) => {
  }) {
    const mode=arguments[3];
    if (source.length < RATE * 0.12 || source.length > RATE * 600 || !Number.isFinite(minDuration) || minDuration < 0.06 || minDuration > 0.4)
      throw Error("0.12초 이상 10분 이하인 녹음을 선택하세요.");
    const x = new Float32Array(source.length + 600);
    for (let i = 0; i < source.length; i++) {
      if (!Number.isFinite(source[i]))
        throw Error("오디오에 유효하지 않은 값이 있습니다.");
      x[i + 270] = source[i] - (source[i - 1] ?? 0) + 0.97 * x[i + 269];
    }
    const duration = source.length / RATE;
    const levels = [];
    for (let t = 0; t < source.length; t += step) {
      let power = 0;
      for (let i = t + 180; i < t + 360; i++) power += x[i] ** 2;
      levels.push(10 * Math.log10(power / 180 + 1e-12));
    }
    const high = quantile(levels, 0.94), floor = quantile(levels, 0.12);
    const gate = Math.max(-69, high - 38, Math.min(floor + 8, high - 19));
    const d = new Float64Array(maxLag + 2), notes = [];
    let group = [];
    for (let i = 0; i < levels.length; i++) {
      if (i % 150 === 0) progress(i / levels.length);
      const db2 = levels[i];
      if (db2 < gate) continue;
      const f = estimate(x, i * step, d);
      if (f.confidence < 0.83 || (db2 < gate + 4 && f.confidence < .94) || f.midi < 24 || f.midi > 108) continue;
      const sec = i * HOP;
      if (group.length && sec - group.at(-1).sec > 0.045) {
        segment(group, notes, duration, minDuration, mode);
        group = [];
      }
      group.push({ ...f, sec, db: db2, noise: 1 - f.confidence });
    }
    segment(group, notes, duration, minDuration, mode);
    if (!notes.length)
      throw Error(
        "일정한 음높이의 구간이 없습니다. 독창 녹음 또는 더 짧은 최소 음표를 시도하세요."
      );
    const frames = notes.flatMap((n) => n.frames), db = frames.map((f) => f.db);
    const phrases = notes.filter(
      (n, i) => !i || n.start - notes[i - 1].end >= 0.25
    ).length;
    return {
      notes,
      duration,
      phrases,
      voiced: notes.reduce((s, n) => s + n.end - n.start, 0),
      center: quantile(db),
      range: quantile(db, 0.9) - quantile(db, 0.1),
      confidence: mean(frames.map((f) => f.confidence))
    };
  }

  // src/separate.ts
  function fft(re, im, inverse = false) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let k = n >> 1;
      for (; j & k; k >>= 1) j ^= k;
      j ^= k;
      if (i < j) {
        const a = re[i], b = im[i];
        re[i] = re[j];
        im[i] = im[j];
        re[j] = a;
        im[j] = b;
      }
    }
    for (let size = 2; size <= n; size *= 2) {
      const theta = (inverse ? 2 : -2) * Math.PI / size, cs = Math.cos(theta), sn = Math.sin(theta);
      for (let block = 0; block < n; block += size) {
        let u = 1, v = 0;
        for (let i = block; i < block + size / 2; i++) {
          const j = i + size / 2, a = u * re[j] - v * im[j], b = v * re[j] + u * im[j];
          re[j] = re[i] - a;
          im[j] = im[i] - b;
          re[i] += a;
          im[i] += b;
          const w = u * cs - v * sn;
          v = v * cs + u * sn;
          u = w;
        }
      }
    }
  }
  function separate(left, right) {
    if (left.length !== right.length) throw Error("채널 길이가 다릅니다.");
    const n = 1024, hop = n / 2;
    const window = Float64Array.from(
      { length: n },
      (_, i) => Math.sin(Math.PI * (i + 0.5) / n)
    );
    const out = new Float32Array(left.length);
    const [mid, side, mi, si] = Array.from(
      { length: 4 },
      () => new Float64Array(n)
    );
    for (let t = -hop; t < out.length; t += hop) {
      for (let i = 0; i < n; i++) {
        const l = left[t + i] ?? 0, r = right[t + i] ?? 0;
        mid[i] = (l + r) * 0.5 * window[i];
        side[i] = (l - r) * 0.5 * window[i];
        mi[i] = si[i] = 0;
      }
      fft(mid, mi);
      fft(side, si);
      for (let i = 0; i < n; i++) {
        const m = mid[i] ** 2 + mi[i] ** 2, s = side[i] ** 2 + si[i] ** 2;
        const gain = m / (m + 5 * s + 1e-16);
        mid[i] *= gain;
        mi[i] *= gain;
      }
      fft(mid, mi, true);
      for (let i = Math.max(0, -t); i < n && i + t < out.length; i++)
        out[i + t] += mid[i] * window[i] / n;
    }
    return out;
  }

  // src/worker.ts
  self.onmessage = ({ data }) => {
    try {
      const { left, right, minDuration } = data;
      const stem = right ? separate(left, right) : void 0;
      const analysis = analyze(
        stem ?? left,
        minDuration,
        (progress) => self.postMessage({ progress }), data.contour
      );
      self.postMessage(
        { analysis, stem },
        { transfer: stem ? [stem.buffer] : [] }
      );
    } catch (e) {
      self.postMessage({ error: e.message });
    }
  };
})();
