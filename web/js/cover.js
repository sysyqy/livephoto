// 封面帧：用 <video> + canvas 抽帧并给清晰度打分（Safari 能硬解 HEVC）；
// 如果浏览器解不了（比如部分桌面 Chromium），这里会抛错，由上层改用 ffmpeg.wasm 抽帧。

// 同一个 <video> 上不能同时跑两段 seek 序列，这里排队执行
let probeQueue = Promise.resolve();
function withProbeLock(task) {
  const run = probeQueue.then(task, task);
  probeQueue = run.then(() => {}, () => {});
  return run;
}

function waitEvent(target, okEvents, errEvents, timeoutMs) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      for (const e of okEvents) target.removeEventListener(e, onOk);
      for (const e of errEvents) target.removeEventListener(e, onErr);
      clearTimeout(timer);
    };
    const onOk = () => { cleanup(); resolve(); };
    const onErr = () => { cleanup(); reject(new Error('video-element-error')); };
    const timer = setTimeout(() => { cleanup(); reject(new Error('video-timeout')); }, timeoutMs);
    for (const e of okEvents) target.addEventListener(e, onOk, { once: true });
    for (const e of errEvents) target.addEventListener(e, onErr, { once: true });
  });
}

export class VideoProbe {
  constructor(file) {
    this.url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.src = this.url;
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
    document.body.appendChild(v);
    this.video = v;
    this.duration = 0;
    this.width = 0;
    this.height = 0;
  }

  async ready() {
    const v = this.video;
    if (v.readyState < 1) {
      await waitEvent(v, ['loadedmetadata'], ['error'], 8000);
    }
    this.duration = Number.isFinite(v.duration) ? v.duration : 0;
    this.width = v.videoWidth;
    this.height = v.videoHeight;
    if (!this.width || !this.height) throw new Error('video-element-error');
    // 有些浏览器要真正解出一帧后 seek 才可靠
    try {
      await this.seek(Math.min(0.05, this.duration / 2));
    } catch { /* 后面每帧自己会再试 */ }
    return this;
  }

  async seek(t) {
    const v = this.video;
    const target = Math.max(0, Math.min(t, Math.max(0, this.duration - 0.02)));
    if (Math.abs(v.currentTime - target) < 0.005 && v.readyState >= 2) return;
    const p = waitEvent(v, ['seeked'], ['error'], 6000);
    v.currentTime = target;
    await p;
    if (v.readyState < 2) await waitEvent(v, ['loadeddata'], ['error'], 3000);
  }

  grabCanvas(maxW) {
    const v = this.video;
    const sw = v.videoWidth, sh = v.videoHeight;
    if (!sw || !sh) throw new Error('video-element-error');
    const scale = Math.min(1, maxW / sw);
    const w = Math.max(2, Math.round(sw * scale));
    const h = Math.max(2, Math.round(sh * scale));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(v, 0, 0, w, h);
    return c;
  }

  destroy() {
    try { this.video.removeAttribute('src'); this.video.load(); } catch { /* ignore */ }
    this.video.remove();
    URL.revokeObjectURL(this.url);
  }
}

export function scorePixels(data, w, h) {
  const n = w * h;
  const luma = new Float32Array(n);
  let sum = 0, clipped = 0;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const y = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    luma[i] = y; sum += y;
    if (y < 8 || y > 247) clipped++;
  }
  const mean = sum / n;
  let energy = 0;
  let cnt = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = -luma[i - w - 1] - 2 * luma[i - 1] - luma[i + w - 1] + luma[i - w + 1] + 2 * luma[i + 1] + luma[i + w + 1];
      const gy = -luma[i - w - 1] - 2 * luma[i - w] - luma[i - w + 1] + luma[i + w - 1] + 2 * luma[i + w] + luma[i + w + 1];
      energy += gx * gx + gy * gy;
      cnt++;
    }
  }
  const sharpness = energy / Math.max(1, cnt);
  // 曝光权重：均值在 55~200 之间不罚；过暗或过曝线性扣分
  const darkPenalty = Math.max(0, 55 - mean) / 55;
  const brightPenalty = Math.max(0, mean - 200) / 55;
  const expFactor = Math.max(0.15, 1 - Math.max(darkPenalty, brightPenalty));
  const clipFactor = 1 - Math.min(0.9, clipped / n) * 0.85;
  const score = sharpness * expFactor * clipFactor;
  return { sharpness, mean, clipped: clipped / n, expFactor, clipFactor, score };
}

export function scoreCanvas(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return scorePixels(data, canvas.width, canvas.height);
}

// 用 <video> 在 [start, start+length] 里取 count 帧：评分 + 缩略图
export function probeWindow(probe, opts) {
  return withProbeLock(() => probeWindowInner(probe, opts));
}

async function probeWindowInner(probe, { start, length, count = 10, thumbW = 160 }) {
  const margin = Math.min(0.1, length * 0.05);
  const from = start + margin;
  const to = start + length - margin;
  const frames = [];
  let anyPixel = false;
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? start + length / 2 : from + ((to - from) * i) / (count - 1);
    await probe.seek(t);
    const c = probe.grabCanvas(thumbW);
    const s = scoreCanvas(c);
    if (s.mean > 0.5) anyPixel = true;
    frames.push({ t, thumb: c.toDataURL('image/jpeg', 0.62), ...s });
    c.width = 1; c.height = 1;
  }
  if (!anyPixel) throw new Error('video-element-black');
  let best = 0;
  for (let i = 1; i < frames.length; i++) if (frames[i].score > frames[best].score) best = i;
  return { frames, best };
}

// 用 <video> 在精确的 t 抽出全分辨率封面
export function probeCoverJpeg(probe, t, maxSide = 4096) {
  return withProbeLock(() => probeCoverInner(probe, t, maxSide));
}

async function probeCoverInner(probe, t, maxSide = 4096) {
  await probe.seek(t);
  let side = Math.max(probe.width, probe.height);
  const c = probe.grabCanvas(Math.min(maxSide, side));
  const blob = await new Promise((resolve, reject) => {
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('封面编码失败'))), 'image/jpeg', 0.96);
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const result = { bytes, width: c.width, height: c.height };
  c.width = 1; c.height = 1;
  return result;
}

// ---- ffmpeg.wasm 回退路径 ----

export async function ffmpegThumbs(ff, exec, readBinary, input, { start, length, count, thumbW }, onStep) {
  const { safeDelete } = await import('./ffmpeg.js');
  const frames = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? start + length / 2 : start + Math.min(0.1, length * 0.05) + ((length - 2 * Math.min(0.1, length * 0.05)) * i) / (count - 1);
    const name = `th${i}.jpg`;
    await safeDelete(ff, name);
    await exec(ff, ['-hide_banner', '-ss', t.toFixed(3), '-i', input, '-frames:v', '1', '-vf', `scale=${thumbW}:-2`, '-q:v', '5', name]);
    const bytes = await readBinary(ff, name);
    await safeDelete(ff, name);
    const blob = new Blob([bytes], { type: 'image/jpeg' });
    const img = await loadImage(blob);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    const s = scorePixels(data, c.width, c.height);
    frames.push({ t, thumb: URL.createObjectURL(blob), blob, ...s });
    onStep?.(i + 1, count);
  }
  let best = 0;
  for (let i = 1; i < frames.length; i++) if (frames[i].score > frames[best].score) best = i;
  return { frames, best };
}

export async function ffmpegCoverJpeg(ff, exec, readBinary, input, t) {
  const { safeDelete } = await import('./ffmpeg.js');
  const name = 'cover_full.jpg';
  await safeDelete(ff, name);
  await exec(ff, ['-hide_banner', '-ss', t.toFixed(3), '-i', input, '-frames:v', '1', '-q:v', '1', name]);
  const bytes = await readBinary(ff, name);
  await safeDelete(ff, name);
  const blob = new Blob([bytes], { type: 'image/jpeg' });
  const img = await loadImage(blob);
  return { bytes, width: img.naturalWidth, height: img.naturalHeight };
}

function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片解码失败')); };
    img.src = url;
  });
}