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

const FRAME_TIMEOUT_MS = 2400;
const SEEK_TIMEOUT_MS = 4500;
const SEEK_ATTEMPTS = 2;
const FRAME_TARGET_TOLERANCE = 0.25;

function doubleRaf() {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

// 等 requestVideoFrameCallback 报告的新帧真正呈现，并核对 metadata.mediaTime 是否为目标时间。
// 超时不再被当成成功：抛错交给上层重试或切换 FFmpeg 抽帧，避免把旧帧 / 空帧当封面。
function waitRvfcFrame(video, target, timeoutMs = FRAME_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    let done = false;
    let handle = null;
    let timer = 0;
    const cleanup = () => {
      clearTimeout(timer);
      if (handle != null && typeof video.cancelVideoFrameCallback === 'function') {
        try { video.cancelVideoFrameCallback(handle); } catch { /* ignore */ }
      }
    };
    const finish = (meta) => {
      if (done) return;
      done = true;
      cleanup();
      resolve({ ...meta, waitedMs: Math.round(performance.now() - started), frameCallback: true });
    };
    const fail = (code) => {
      if (done) return;
      done = true;
      cleanup();
      reject(new Error(code));
    };
    const onFrame = (_now, meta) => {
      if (done) return;
      const mediaTime = meta && typeof meta.mediaTime === 'number' ? meta.mediaTime : null;
      if (mediaTime != null && Math.abs(mediaTime - target) <= FRAME_TARGET_TOLERANCE) {
        finish({
          target,
          mediaTime,
          presentedFrames: meta.presentedFrames ?? null,
          processingDuration: meta.processingDuration ?? null,
        });
        return;
      }
      // 确实有帧回调，但呈现的还是旧帧：继续等下一帧，直到匹配目标时间或超时。
      try { handle = video.requestVideoFrameCallback(onFrame); } catch { fail('video-frame-timeout'); }
    };
    try { handle = video.requestVideoFrameCallback(onFrame); } catch { fail('video-frame-timeout'); return; }
    timer = setTimeout(() => fail('video-frame-mismatch'), timeoutMs);
  });
}

// 不支持 rVFC 的浏览器：seeked + HAVE_CURRENT_DATA + 双 RAF 确认，带超时上限。
function waitFallbackFrame(video, target, timeoutMs = FRAME_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      reject(new Error('video-frame-timeout'));
    }, timeoutMs);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (video.readyState < 2) { reject(new Error('video-not-ready')); return; }
      resolve({
        target,
        mediaTime: video.currentTime,
        presentedFrames: null,
        processingDuration: null,
        waitedMs: Math.round(performance.now() - started),
        frameCallback: false,
      });
    }));
  });
}

export class VideoProbe {
  constructor(file, onDiag) {
    this.url = URL.createObjectURL(file);
    this.onDiag = typeof onDiag === 'function' ? onDiag : null;
    this.records = [];
    const v = document.createElement('video');
    v.src = this.url;
    v.muted = true;
    v.defaultMuted = true;
    v.volume = 0;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    // iOS 对 display:none 或移出屏幕的视频不肯解码画面，所以放在视口角落，缩成 2×2、几乎透明
    v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1';
    document.body.appendChild(v);
    this.video = v;
    this.duration = 0;
    this.width = 0;
    this.height = 0;
    this.warmed = false;
    this.hasFrame = false;
    this.lastFrame = null;
  }

  record(entry) {
    const item = { ...entry, at: Math.round(performance.now()) };
    this.records.push(item);
    if (this.records.length > 160) this.records.shift();
    try { this.onDiag?.(item); } catch { /* ignore */ }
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
    await this.warmUp();
    // 有些浏览器要真正解出一帧后 seek 才可靠
    try {
      await this.seek(Math.min(0.05, this.duration / 2));
    } catch { /* 后面每帧自己会再试 */ }
    return this;
  }

  // 先 muted 播放一下再暂停：iOS 上这样才会启动硬解，之后的 seek 和 drawImage 才拿得到画面
  async warmUp() {
    if (this.warmed) return;
    this.warmed = true;
    const v = this.video;
    try {
      const p = v.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
      await waitEvent(v, ['playing', 'timeupdate'], ['error'], 1500).catch(() => {});
      try { v.pause(); } catch { /* ignore */ }
      if (v.currentTime > 0.001) {
        const q = waitEvent(v, ['seeked'], ['error'], 1500).catch(() => {});
        try { v.currentTime = 0; } catch { /* ignore */ }
        await q;
      }
      if (typeof v.requestVideoFrameCallback === 'function') {
        await new Promise((resolve) => {
          let done = false;
          const timer = setTimeout(() => { if (!done) { done = true; resolve(); } }, 700);
          try {
            v.requestVideoFrameCallback(() => { if (!done) { done = true; clearTimeout(timer); resolve(); } });
          } catch { clearTimeout(timer); resolve(); }
        });
      } else {
        await doubleRaf();
      }
    } catch { /* 预热失败不致命，后面每帧还会重试 */ }
  }

  async seek(t) {
    const v = this.video;
    const target = Math.max(0, Math.min(t, Math.max(0, this.duration - 0.02)));
    if (this.hasFrame && Math.abs(v.currentTime - target) < 0.005 && v.readyState >= 2 && !v.seeking) {
      return { ...(this.lastFrame || {}), target, cached: true };
    }
    if (v.seeking) {
      // 上一次 seek 还没落地就直接改时间点，Safari 容易再也不发 seeked
      await waitEvent(v, ['seeked'], ['error'], 2000).catch(() => {});
    }
    let lastErr = null;
    for (let attempt = 1; attempt <= SEEK_ATTEMPTS; attempt++) {
      const started = performance.now();
      const useRvfc = typeof v.requestVideoFrameCallback === 'function';
      // 必须在改 currentTime 前注册 rVFC：有些浏览器在 seeked 后目标帧已提交，晚注册会错过它。
      const framePromise = useRvfc ? waitRvfcFrame(v, target) : null;
      if (framePromise) framePromise.catch(() => {});
      const seekedPromise = waitEvent(v, ['seeked'], ['error'], SEEK_TIMEOUT_MS);
      try { v.currentTime = target; } catch (e) { lastErr = e; }
      try {
        await seekedPromise;
        if (v.readyState < 2) await waitEvent(v, ['loadeddata'], ['error'], 2500);
        const meta = useRvfc ? await framePromise : await waitFallbackFrame(v, target);
        if (v.readyState < 2) throw new Error('video-not-ready');
        this.hasFrame = true;
        this.lastFrame = { ...meta, attempt, seekMs: Math.round(performance.now() - started) };
        this.record({ type: 'seek', ...this.lastFrame });
        return this.lastFrame;
      } catch (e) {
        lastErr = e;
        this.record({ type: 'seek-fail', target, attempt, error: e && e.message ? e.message : String(e), ms: Math.round(performance.now() - started) });
        if (e && e.message === 'video-element-error') throw e;
        if (attempt < SEEK_ATTEMPTS) await new Promise((r) => setTimeout(r, 60));
      }
    }
    throw new Error(`video-frame-mismatch:${lastErr && lastErr.message ? lastErr.message : lastErr}`);
  }

  // 抽到的画面是空的时候用：真播一下把解码器叫醒，再回到同一时间点重抓
  async recover(t) {
    const v = this.video;
    try {
      const p = v.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
      await waitEvent(v, ['playing', 'timeupdate'], ['error'], 700).catch(() => {});
      try { v.pause(); } catch { /* ignore */ }
    } catch { /* ignore */ }
    await new Promise((r) => setTimeout(r, 80));
    this.hasFrame = false;
    await this.seek(t);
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

// seek 到 t、抓一帧、打分；抓出来是空画布就 recover 一次再抓，仍为空则报错交给上层回退。
async function grabScored(probe, t, maxW) {
  const meta = await probe.seek(t);
  let c = probe.grabCanvas(maxW);
  let s = scoreCanvas(c);
  if (s.mean <= 0.5) {
    c.width = 1; c.height = 1;
    probe.record({ type: 'blank-retry', target: t, engine: 'native' });
    await probe.recover(t);
    c = probe.grabCanvas(maxW);
    s = scoreCanvas(c);
    if (s.mean <= 0.5) { c.width = 1; c.height = 1; throw new Error('video-element-black'); }
  }
  return { c, s, meta };
}

// 用 <video> 在 [start, start+length] 里取 count 帧：评分 + 缩略图
export function probeWindow(probe, opts) {
  return withProbeLock(() => probeWindowInner(probe, opts));
}

async function probeWindowInner(probe, { start, length, count = 10, thumbW = 160, onFrame, isCancelled }) {
  const margin = Math.min(0.1, length * 0.05);
  const from = start + margin;
  const to = start + length - margin;
  const frames = [];
  const frameMs = [];
  const started = performance.now();
  let anyPixel = false;
  let blankRun = 0;
  probe.record({ type: 'window-start', engine: 'native', start, length, count, thumbW });
  for (let i = 0; i < count; i++) {
    if (isCancelled?.()) throw new Error('cancelled');
    const t = count === 1 ? start + length / 2 : from + ((to - from) * i) / (count - 1);
    const f0 = performance.now();
    const { c, s } = await grabScored(probe, t, thumbW);
    frameMs.push(Math.round(performance.now() - f0));
    if (s.mean > 0.5) { anyPixel = true; blankRun = 0; } else blankRun++;
    // 连续几帧都是空的就别一帧帧耗下去了，直接交给上层换 ffmpeg
    if (!anyPixel && blankRun >= 3) { c.width = 1; c.height = 1; probe.record({ type: 'window-fail', engine: 'native', error: 'video-element-black' }); throw new Error('video-element-black'); }
    const frame = { t, thumb: c.toDataURL('image/jpeg', 0.62), ...s };
    frames.push(frame);
    c.width = 1; c.height = 1;
    // 抽出一帧就交给界面显示，不等整批抽完
    try { onFrame?.({ index: i, count, total: count, frame }); } catch { /* ignore */ }
    if (isCancelled?.()) throw new Error('cancelled');
    await new Promise((r) => setTimeout(r, 0));
  }
  if (!anyPixel) throw new Error('video-element-black');
  let best = 0;
  for (let i = 1; i < frames.length; i++) if (frames[i].score > frames[best].score) best = i;
  const elapsedMs = Math.round(performance.now() - started);
  probe.record({ type: 'window-done', engine: 'native', start, length, count, elapsedMs, frameMs });
  return { frames, best, elapsedMs, frameMs, engine: 'native' };
}

// 用 <video> 在精确的 t 抽出全分辨率封面
export function probeCoverJpeg(probe, t, maxSide = 4096) {
  return withProbeLock(() => probeCoverInner(probe, t, maxSide));
}

// 全分辨率封面只取一帧并编码；不在 4K 大图上做多轮 getImageData 清晰度评分，只用 16px 小样本判空。
function tinyMean(canvas) {
  const s = document.createElement('canvas');
  const w = 16;
  const h = Math.max(2, Math.round((16 * canvas.height) / Math.max(1, canvas.width)));
  s.width = w; s.height = h;
  const ctx = s.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  const mean = sum / Math.max(1, w * h);
  s.width = 1; s.height = 1;
  return mean;
}

async function probeCoverInner(probe, t, maxSide = 4096) {
  const side = Math.min(maxSide, Math.max(probe.width, probe.height));
  const started = performance.now();
  await probe.seek(t);
  let c = probe.grabCanvas(side);
  if (tinyMean(c) <= 0.5) {
    c.width = 1; c.height = 1;
    probe.record({ type: 'blank-retry', target: t, engine: 'native', cover: true });
    await probe.recover(t);
    c = probe.grabCanvas(side);
    if (tinyMean(c) <= 0.5) { c.width = 1; c.height = 1; throw new Error('video-element-black'); }
  }
  const blob = await new Promise((resolve, reject) => {
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('封面编码失败'))), 'image/jpeg', 0.96);
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const result = { bytes, width: c.width, height: c.height };
  c.width = 1; c.height = 1;
  probe.record({ type: 'cover-jpeg', target: t, width: result.width, height: result.height, elapsedMs: Math.round(performance.now() - started) });
  return result;
}

// ---- ffmpeg.wasm 回退路径 ----

// 一次解码出一串缩略图（fps 滤镜按固定间隔吐帧），比每帧单独 -ss 快得多
export async function ffmpegThumbs(ff, exec, readBinary, input, { start, length, count, thumbW, onFrame, isCancelled }, onStep) {
  const { safeDelete } = await import('./ffmpeg.js');
  if (isCancelled?.()) throw new Error('cancelled');
  const startedAll = performance.now();
  const span = Math.max(0.1, length);
  const n = Math.max(1, Math.round(count));
  const fps = n / span;
  const frameMs = [];
  const files = [];
  for (let i = 0; i < n + 2; i++) files.push(`th${String(i + 1).padStart(2, '0')}.jpg`);
  for (const f of files) await safeDelete(ff, f);
  await exec(ff, [
    '-hide_banner', '-y',
    '-ss', start.toFixed(3), '-t', span.toFixed(3), '-i', input,
    '-vf', `fps=${fps.toFixed(4)},scale=${thumbW}:-2`,
    '-q:v', '5', 'th%02d.jpg',
  ]);
  const frames = [];
  try {
    for (let i = 0; i < files.length; i++) {
      if (isCancelled?.()) throw new Error('cancelled');
      const f0 = performance.now();
      let bytes;
      try { bytes = await readBinary(ff, files[i]); } catch { break; }
      await safeDelete(ff, files[i]);
      if (!bytes || !bytes.length) break;
      const blob = new Blob([bytes], { type: 'image/jpeg' });
      const img = await loadImage(blob);
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, c.width, c.height);
      const s = scorePixels(data, c.width, c.height);
      const t = start + (i + 0.5) / fps;
      const frame = { t, thumb: URL.createObjectURL(blob), blob, ...s };
      frames.push(frame);
      frameMs.push(Math.round(performance.now() - f0));
      onStep?.(i + 1, files.length);
      try { onFrame?.({ index: i, count: n, total: n, frame }); } catch { /* ignore */ }
      if (i + 1 >= n) break; // 只要 n 帧，尾部多出的不要
    }
  } catch (e) {
    for (const f of frames) { if (f.thumb && f.thumb.startsWith('blob:')) { try { URL.revokeObjectURL(f.thumb); } catch { /* ignore */ } } }
    for (const f of files) await safeDelete(ff, f);
    throw e;
  }
  for (const f of files) await safeDelete(ff, f);
  if (!frames.length) throw new Error('本地引擎没抽出画面');
  let best = 0;
  for (let i = 1; i < frames.length; i++) if (frames[i].score > frames[best].score) best = i;
  return { frames, best, elapsedMs: Math.round(performance.now() - startedAll), frameMs, engine: 'ffmpeg' };
}

export async function ffmpegCoverJpeg(ff, exec, readBinary, input, t) {
  const { safeDelete } = await import('./ffmpeg.js');
  // 这个 ffmpeg.wasm 构建里 mjpeg 编码大图会崩（memory access out of bounds），
  // 所以让 ffmpeg 出 PNG，再用浏览器自己的 JPEG 编码器压回 JPG。
  const name = 'cover_full.png';
  await safeDelete(ff, name);
  await exec(ff, ['-hide_banner', '-y', '-ss', t.toFixed(3), '-i', input, '-frames:v', '1', name]);
  const bytes = await readBinary(ff, name);
  await safeDelete(ff, name);
  const blob = new Blob([bytes], { type: 'image/png' });
  const img = await loadImage(blob);
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  c.getContext('2d').drawImage(img, 0, 0);
  const jpg = await new Promise((resolve, reject) => {
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('封面编码失败'))), 'image/jpeg', 0.95);
  });
  const out = new Uint8Array(await jpg.arrayBuffer());
  const result = { bytes: out, width: c.width, height: c.height };
  c.width = 1; c.height = 1;
  return result;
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