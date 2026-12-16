import { analyzeSource, parseIso6709 } from './mp4.js';
import { VideoProbe, probeWindow, ffmpegThumbs } from './cover.js';
import { convert, resolveClip, resolveCaptureTime } from './pipeline.js';
import { getFFmpeg, exec, readBinary, safeDelete, engineCacheInfo, clearEngineCache } from './ffmpeg.js';
import { initShare } from './share.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const el = {
  workbench: $('#workbench'),
  stages: $$('.stage'),
  fileInput: $('#fileInput'),
  drop: $('#drop'),
  analyzingTitle: $('#analyzingTitle'),
  analyzingSub: $('#analyzingSub'),
  errorTitle: $('#errorTitle'),
  errorText: $('#errorText'),
  errorTip: $('#errorTip'),
  btnErrorBack: $('#btnErrorBack'),
  tName: $('#tName'),
  tMeta: $('#tMeta'),
  tChips: $('#tChips'),
  btnReset: $('#btnReset'),
  strip: $('#strip'),
  stripThumbs: $('#stripThumbs'),
  stripWindow: $('#stripWindow'),
  stripCover: $('#stripCover'),
  clipHint: $('#clipHint'),
  durRange: $('#durRange'),
  startRange: $('#startRange'),
  durOut: $('#durOut'),
  startOut: $('#startOut'),
  trimNote: $('#trimNote'),
  coverHint: $('#coverHint'),
  coverList: $('#coverList'),
  btnConvert: $('#btnConvert'),
  engineHint: $('#engineHint'),
  convTitle: $('#convTitle'),
  convSub: $('#convSub'),
  convBar: $('#convBar'),
  convBarWrap: $('.bar'),
  convSteps: $$('#convSteps li'),
  convError: $('#convError'),
  convErrorText: $('#convErrorText'),
  btnRetry: $('#btnRetry'),
  btnBackTrim: $('#btnBackTrim'),
  rCover: $('#rCover'),
  rMeta: $('#rMeta'),
  rTitle: $('#rTitle'),
  rSub: $('#rSub'),
  rChecks: $('#rChecks'),
  rChecksSummary: $('#checksSummary'),
  saveIos: $('#saveIos'),
  saveIosNote: $('#saveIosNote'),
  saveDesktop: $('#saveDesktop'),
  btnZip: $('#btnZip'),
  btnJpg: $('#btnJpg'),
  btnMov: $('#btnMov'),
  btnEditTrim: $('#btnEditTrim'),
  btnAgain: $('#btnAgain'),
  bTitle: $('#bTitle'),
  bMeta: $('#bMeta'),
  batchList: $('#batchList'),
  batchNote: $('#batchNote'),
  btnBatchReset: $('#btnBatchReset'),
  support: $('#support'),
  supportQr: $('#supportQr'),
  cacheRow: $('.cache-row'),
  engineCacheState: $('#engineCacheState'),
  btnClearEngine: $('#btnClearEngine'),
  btnShare: $('#btnShare'),
  toast: $('#toast'),
};

const state = {
  file: null,
  analysis: null,
  probe: null,
  ff: null,
  inputInMemfs: false,
  desiredStart: 0,
  length: 4,
  clip: null,
  timelineFrames: [],
  coverFrames: [],
  bestIndex: 0,
  coverIndex: 0,
  coverTime: null,
  coverPickTime: null,
  coverAuto: true,
  probeToken: 0,
  timelineToken: 0,
  timelineStarted: false,
  probeTimer: 0,
  converting: false,
  autoPending: false,
  autoDone: false,
  result: null,
  resultUrls: [],
  batchToken: 0,
  batchRunning: false,
  batchItems: [],
};

let engineCached = false;

const ICON = {
  clock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  pin: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s6.5-5.6 6.5-10.5a6.5 6.5 0 1 0-13 0C5.5 15.4 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.2"/></svg>',
  film: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M8 5.5v13M16 5.5v13M3.5 10h4.5M16 10h4.5M3.5 14h4.5M16 14h4.5"/></svg>',
  sound: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4h3.5l4.5 4V6l-4.5 4H4z"/><path d="M15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10"/></svg>',
  mute: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4h3.5l4.5 4V6l-4.5 4H4z"/><path d="M16 10l4 4M20 10l-4 4"/></svg>',
  ok: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M8.3 12.3l2.6 2.6 4.8-5.4"/></svg>',
  info: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><path d="M12 7.5v.01"/></svg>',
};

const CODEC_NAMES = {
  hvc1: 'HEVC', hev1: 'HEVC', avc1: 'H.264', avc3: 'H.264', mp4a: 'AAC', alac: 'ALAC',
  'ac-3': 'AC-3', 'ec-3': 'E-AC-3', opus: 'Opus', 'fLaC': 'FLAC', 'sowt': 'PCM', lpcm: 'PCM', twos: 'PCM',
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function humanBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function showStage(name) {
  el.stages.forEach((s) => s.classList.toggle('active', s.dataset.stage === name));
}

function codecLabel(codec) {
  return CODEC_NAMES[codec] || codec || '未知';
}

function inputExt() {
  const m = (state.file?.name || '').toLowerCase().match(/\.(mp4|mov|m4v)$/);
  return m ? m[0] : '.mp4';
}
const inputName = () => 'source' + inputExt();

// 手机屏幕：回退路径要少抽几帧，单线程 wasm 逐帧解码很慢
function smallScreen() {
  return (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) <= 500) || window.matchMedia('(max-width: 640px)').matches;
}

function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

// ---------- 文件入口 ----------

function handleFiles(files) {
  const list = [...(files || [])].filter(Boolean);
  if (!list.length) return;
  if (state.converting || state.batchRunning) return;
  if (list.length === 1) handleFile(list[0]);
  else startBatch(list);
}

async function handleFile(file) {
  if (!file) return;
  if (state.converting || state.batchRunning) return;
  cleanupBatch();
  cleanupFile();
  showStage('analyzing');
  el.analyzingTitle.textContent = '正在读视频信息';
  el.analyzingSub.textContent = '解析编码、时长、关键帧和元数据';

  if (file.size === 0) return showError('文件是空的', '这个文件没有任何数据，可能没传完整。', '重新选一个完整的视频。');
  if (file.size > 2 * 1024 * 1024 * 1024) return showError('文件超过 2 GB', '浏览器内存装不下这么大的文件，转换会失败。', '先用相册或剪辑软件裁短一点再拖进来。');

  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch (e) {
    return showError('读取文件失败', '浏览器没拿到文件内容。', '如果是 iCloud 里的视频，先在文件 App 里下载到本机再试。');
  }

  const head = bytes.subarray(0, 4);
  const ebml = head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  let info;
  try {
    info = analyzeSource(bytes);
  } catch (e) {
    return showError('解析视频失败', `这个文件的内部结构读不出来：${e.message || e}`, '试试别的 MP4 / MOV 文件。');
  }
  bytes = null;

  if (!info.ok) {
    if (ebml) {
      return showError('这是 WebM / MKV 文件，不是 MP4 / MOV', '实况照片要的 QuickTime 容器只有 MP4 / MOV（ISO BMFF）这一种，WebM 的 VP9、AV1 编码装不进去。', '要转的话，先在剪辑软件里按原分辨率导出成 H.264 或 HEVC 的 MP4——那一步会重新编码，这里不替你做转码，因为转完就不是无损了。');
    }
    return showError('这不是 MP4 / MOV 文件', '文件开头不是 ISO BMFF（ftyp/moov）结构，读不出视频轨。', '支持手机拍的 .mov、.mp4 和常见剪辑软件导出的 MP4。');
  }
  if (!(info.duration > 0.2)) {
    return showError('读不出视频时长', '文件里没有找到有效的视频轨或时长信息。', '换一个能正常播放的视频再试。');
  }
  if (!info.compatible) {
    return showError('这个视频的编码装不进实况照片', info.reason || '不支持的编码。', 'QuickTime 只认 H.264 / HEVC 视频轨配 AAC 音频。可以用剪辑软件导出成 HEVC 或 H.264 的 MP4 再来这里转——那一步会重新编码，这里不替你转码。');
  }

  state.file = file;
  state.analysis = info;

  // 尝试用 <video> 解画面（Safari 能硬解 HEVC，抽帧很快）
  el.analyzingTitle.textContent = '正在确认能不能在本机解出画面';
  el.analyzingSub.textContent = '之后要用它挑封面帧、出缩略图';
  try {
    const probe = new VideoProbe(file);
    await probe.ready();
    state.probe = probe;
  } catch {
    if (state.probe) { try { state.probe.destroy(); } catch { /* ignore */ } }
    state.probe = null;
  }
  enterTrim();
}

function showError(title, text, tip) {
  el.errorTitle.textContent = title;
  el.errorText.textContent = text;
  el.errorTip.textContent = tip || '';
  el.errorTip.hidden = !tip;
  showStage('error');
}

function revokeThumbUrls(frames) {
  for (const f of frames || []) {
    if (f && f.thumb && f.thumb.startsWith('blob:')) { try { URL.revokeObjectURL(f.thumb); } catch { /* ignore */ } }
  }
}

function cleanupFile() {
  revokeResultUrls();
  if (state.probe) { try { state.probe.destroy(); } catch { /* ignore */ } state.probe = null; }
  revokeThumbUrls(state.coverFrames);
  revokeThumbUrls(state.timelineFrames);
  el.stripThumbs.innerHTML = '';
  el.coverList.innerHTML = '';
  el.coverList.classList.remove('reloading');
  el.strip.classList.remove('thumbs-loading', 'has-thumbs');
  el.strip.style.background = '';
  el.stripCover.style.opacity = '0';
  state.inputInMemfs = false;
  state.timelineFrames = [];
  state.coverFrames = [];
  state.coverTime = null;
  state.clip = null;
  state.result = null;
  state.analysis = null;
  state.file = null;
  state.autoPending = false;
  state.autoDone = false;
  state.timelineStarted = false;
  state.timelineToken++;
  clearTimeout(state.probeTimer);
  state.probeToken++;
}

// ---------- 引擎缓存 UI ----------

function updateEngineHint() {
  if (!el.engineHint) return;
  const cached = engineCached;
  if (state.probe) {
    el.engineHint.textContent = cached
      ? '本机已有处理引擎，转换时不用再下载'
      : '第一次转换会下载约 31 MB 的处理引擎，下载后缓存在本机';
  } else {
    el.engineHint.textContent = cached
      ? '当前浏览器解不了画面，封面由已缓存的本地引擎抽取'
      : '当前浏览器解不了画面，封面由本地引擎抽取；引擎约 31 MB，下载后缓存在本机';
  }
}

async function refreshEngineCacheUI() {
  if (!el.engineCacheState) return;
  let info = { supported: false, cached: false, bytes: 0 };
  try { info = await engineCacheInfo(); } catch { /* ignore */ }
  engineCached = !!info.cached;
  if (el.cacheRow) el.cacheRow.classList.toggle('cached', engineCached);
  if (!info.supported) {
    el.engineCacheState.textContent = '当前浏览器不支持持久缓存；每次打开页面都需要重新载入引擎。';
    el.btnClearEngine.hidden = true;
  } else if (engineCached) {
    const size = info.bytes ? `（约 ${humanBytes(info.bytes)}）` : '';
    el.engineCacheState.textContent = `处理引擎已缓存在本机${size}，下次打开不用再下载。`;
    el.btnClearEngine.hidden = false;
  } else {
    el.engineCacheState.textContent = '本机还没有缓存处理引擎；第一次转换时会下载约 31 MB。';
    el.btnClearEngine.hidden = true;
  }
  updateEngineHint();
}

// ---------- 截取 & 封面 ----------

function enterTrim() {
  const a = state.analysis;
  const dur = a.duration;
  state.desiredStart = 0;
  const maxLen = Math.max(0.3, Math.min(4.9, dur));
  const minLen = Math.min(1, dur);
  state.length = Math.max(minLen, Math.min(4, maxLen));

  state.timelineStarted = false;
  state.timelineToken++;
  state.coverFrames = [];
  state.coverTime = null;
  state.coverPickTime = null;
  state.coverAuto = true;

  el.tName.textContent = state.file.name;
  const v = a.video;
  const parts = [`${dur.toFixed(1)} 秒`, `${v.width}×${v.height}`, codecLabel(v.codec)];
  parts.push(a.audio ? codecLabel(a.audio.codec) : '无声音');
  el.tMeta.textContent = parts.join(' · ');
  renderChips();

  el.durRange.min = String(minLen);
  el.durRange.max = String(maxLen);
  el.durRange.step = '0.1';
  el.durRange.value = String(state.length);
  el.startRange.min = '0';
  el.startRange.max = String(Math.max(0, dur - state.length));
  el.startRange.step = '0.05';
  el.startRange.value = '0';
  paintRange(el.durRange);
  paintRange(el.startRange);

  updateEngineHint();
  el.coverList.innerHTML = '';
  el.coverList.classList.remove('reloading');
  el.coverHint.textContent = '正在挑封面…';
  el.stripThumbs.innerHTML = '';
  el.strip.classList.remove('has-thumbs');
  el.strip.style.background = '';
  el.stripCover.style.opacity = '0';

  // 手机默认 4 秒 + 自动封面，挑完封面就直接开转，省掉一次点击；碰了任何控件就取消
  state.autoPending = smallScreen();

  showStage('trim');
  onWindowChanged(true);
}

function renderChips() {
  const a = state.analysis;
  const m = a.metadata;
  const capture = resolveCaptureTime(m);
  const gps = parseIso6709(m.location || '');
  const chips = [];

  if (capture) {
    const nice = capture.dateTime.replace(/^(\d{4}):(\d{2}):(\d{2}) /, '$1-$2-$3 ');
    chips.push(`<li class="ok">${ICON.clock}<span>拍摄时间 ${esc(nice)}</span></li>`);
  } else {
    chips.push(`<li class="warn">${ICON.clock}<span>源文件没写拍摄时间，封面会用当前时间</span></li>`);
  }
  if (gps) {
    chips.push(`<li class="ok">${ICON.pin}<span>GPS ${gps.lat.toFixed(4)}, ${gps.lon.toFixed(4)}</span></li>`);
  } else if (m.location) {
    chips.push(`<li>${ICON.pin}<span>位置字段：${esc(String(m.location).slice(0, 32))}</span></li>`);
  } else {
    chips.push(`<li>${ICON.pin}<span>源文件没写 GPS</span></li>`);
  }
  chips.push(`<li>${ICON.film}<span>${esc(codecLabel(a.video.codec))} ${a.video.width}×${a.video.height} · ${a.video.keyframes.length || 1} 个关键帧</span></li>`);
  chips.push(a.audio ? `<li>${ICON.sound}<span>有声音 · ${esc(codecLabel(a.audio.codec))}</span></li>` : `<li>${ICON.mute}<span>无声音轨</span></li>`);
  el.tChips.innerHTML = chips.join('');
}

function paintRange(input) {
  const min = Number(input.min), max = Number(input.max), val = Number(input.value);
  const p = max > min ? ((val - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--p', `${p.toFixed(2)}%`);
}

async function ensureFFmpeg(onStatus) {
  if (state.ff) return state.ff;
  el.engineHint.textContent = '正在准备本地处理引擎…';
  const ff = await getFFmpeg((label, ratio) => {
    const pct = ratio != null ? ` ${Math.round(ratio * 100)}%` : '';
    el.engineHint.textContent = `${label}${pct}`;
    onStatus?.(label, ratio);
  });
  state.ff = ff;
  engineCached = true;
  refreshEngineCacheUI();
  el.engineHint.textContent = '本地处理引擎已就绪';
  return ff;
}

async function ensureInputInFFmpeg() {
  const ff = await ensureFFmpeg();
  if (state.inputInMemfs) return ff;
  const name = inputName();
  await safeDelete(ff, name);
  const buf = new Uint8Array(await state.file.arrayBuffer());
  await ff.writeFile(name, buf);
  state.inputInMemfs = true;
  return ff;
}

// 抽帧任务排队跑：<video> 和 ffmpeg.wasm 都经不住两路同时开工
let thumbQueue = Promise.resolve();
function withThumbLock(task) {
  const run = thumbQueue.then(task, task);
  thumbQueue = run.then(() => {}, () => {});
  return run;
}

// 优先用 <video> 抽帧；它解不了（比如没装 HEVC 解码器的桌面 Chromium）就换成本地引擎
async function extractThumbs(opts) {
  return withThumbLock(async () => {
    if (!state.file) throw new Error('cancelled');
    if (opts.isCancelled?.()) throw new Error('cancelled');
    if (state.probe) {
      try {
        return await probeWindow(state.probe, opts);
      } catch (e) {
        if (e && e.message === 'cancelled') throw e;
        if (state.probe) { try { state.probe.destroy(); } catch { /* ignore */ } }
        state.probe = null;
        opts = { ...opts, count: Math.min(opts.count, smallScreen() ? 4 : 8) };
      }
    }
    if (!state.file || opts.isCancelled?.()) throw new Error('cancelled');
    await ensureInputInFFmpeg();
    if (!state.file || opts.isCancelled?.()) throw new Error('cancelled');
    return ffmpegThumbs(state.ff, exec, readBinary, inputName(), opts);
  });
}

function scheduleTimeline() {
  if (state.timelineStarted || !state.analysis || !state.file) return;
  state.timelineStarted = true;
  loadTimeline().catch(() => {});
}

// 时间轴：抽一帧画一帧，从左边往右铺满；封面优先跑，不被它拖住
async function loadTimeline() {
  const a = state.analysis;
  if (!a) return;
  const token = ++state.timelineToken;
  const count = smallScreen() ? 8 : (state.probe ? 12 : 8);
  el.stripThumbs.innerHTML = '';
  el.strip.classList.remove('has-thumbs');
  el.strip.classList.add('thumbs-loading');
  let shown = 0;
  let total = count;
  try {
    const res = await extractThumbs({
      start: 0,
      length: a.duration,
      count,
      thumbW: 88,
      isCancelled: () => token !== state.timelineToken || !state.file,
      onFrame: ({ total: t, frame }) => {
        if (token !== state.timelineToken) return;
        if (t) total = t;
        const img = document.createElement('img');
        img.src = typeof frame.thumb === 'string' ? frame.thumb : '';
        img.alt = '';
        img.draggable = false;
        img.style.flex = `0 0 ${(100 / Math.max(1, total)).toFixed(3)}%`;
        el.stripThumbs.appendChild(img);
        shown++;
        if (shown === 1) {
          el.strip.classList.add('has-thumbs');
          el.strip.classList.remove('thumbs-loading');
        }
      },
    });
    if (token !== state.timelineToken) { revokeThumbUrls(res?.frames); return; }
    state.timelineFrames = res.frames;
  } catch (e) {
    if (token !== state.timelineToken) return;
    state.timelineFrames = [];
    if (!shown) el.strip.style.background = '#EFE7DA';
  } finally {
    if (token === state.timelineToken) el.strip.classList.remove('thumbs-loading');
  }
}

function onWindowChanged(immediate) {
  const a = state.analysis;
  if (!a) return;
  const clip = resolveClip(a, state.desiredStart, state.length);
  state.clip = clip;
  const dur = a.duration;
  el.stripWindow.style.left = `${((clip.keyStart / dur) * 100).toFixed(2)}%`;
  el.stripWindow.style.width = `${((clip.length / dur) * 100).toFixed(2)}%`;
  el.durOut.textContent = `${state.length.toFixed(1)} 秒`;
  el.startOut.textContent = `${clip.keyStart.toFixed(2)} 秒`;
  const snapped = state.desiredStart - clip.keyStart > 0.005;
  el.clipHint.textContent = snapped ? `已对齐到关键帧：从 ${clip.keyStart.toFixed(2)} 秒开始` : `从 ${clip.keyStart.toFixed(2)} 秒开始，共 ${clip.length.toFixed(2)} 秒`;
  el.trimNote.textContent = `实际片段：${clip.keyStart.toFixed(2)} 秒 → ${(clip.keyStart + clip.length).toFixed(2)} 秒。为了不重新编码，起点会落在滑块之前最近的关键帧上；流拷贝按整帧切，成片时长可能比滑块多出 0.1 秒左右。`;
  paintRange(el.durRange);
  paintRange(el.startRange);

  clearTimeout(state.probeTimer);
  state.probeTimer = setTimeout(probeCoverCandidates, immediate ? 0 : 150);
}

function setCoverPlaceholders(count) {
  el.coverList.innerHTML = '';
  for (let i = 0; i < count; i++) {
    const d = document.createElement('div');
    d.className = 'cover placeholder';
    el.coverList.appendChild(d);
  }
}

function fillCoverSlot(index, frame) {
  const slot = el.coverList.children[index];
  if (!slot || !slot.classList.contains('placeholder')) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cover' + (state.coverPickTime != null && Math.abs(state.coverPickTime - frame.t) < 1e-6 ? ' selected' : '');
  b.setAttribute('aria-label', `用这一帧当封面（片段第 ${Math.max(0, frame.t - (state.clip ? state.clip.keyStart : 0)).toFixed(1)} 秒）`);
  const img = document.createElement('img');
  img.src = frame.thumb;
  img.alt = '';
  img.draggable = false;
  b.appendChild(img);
  const t = document.createElement('span');
  t.className = 'cover-time';
  t.textContent = `${Math.max(0, frame.t - (state.clip ? state.clip.keyStart : 0)).toFixed(1)}s`;
  b.appendChild(t);
  // 还在抽帧时点某一帧，直接选它并取消手机端的自动转换
  b.addEventListener('click', () => {
    cancelAutoConvert();
    state.coverPickTime = frame.t;
    state.coverTime = frame.t;
    state.coverIndex = index;
    el.coverList.querySelectorAll('.cover').forEach((c) => c.classList.remove('selected'));
    b.classList.add('selected');
    updateStripCover();
    el.coverHint.textContent = '已选这一帧，其余帧还在抽';
  });
  slot.replaceWith(b);
}

async function probeCoverCandidates() {
  const clip = state.clip;
  if (!clip) return;
  const token = ++state.probeToken;
  const coverCount = smallScreen() ? 6 : 10;
  const collected = [];
  state.coverPickTime = null;
  setCoverPlaceholders(coverCount);
  el.coverHint.textContent = `正在挑封面 0/${coverCount}…`;
  let res = null;
  try {
    res = await extractThumbs({
      start: clip.keyStart,
      length: clip.length,
      count: coverCount,
      thumbW: smallScreen() ? 168 : 220,
      isCancelled: () => token !== state.probeToken || !state.file,
      onFrame: ({ index, total, frame }) => {
        if (token !== state.probeToken) return;
        collected.push(frame);
        fillCoverSlot(index, frame);
        el.coverHint.textContent = `正在挑封面 ${collected.length}/${total}…`;
      },
    });
  } catch (e) {
    if (e && e.message === 'cancelled') { revokeThumbUrls(collected); return; }
    res = null;
  }
  if (token !== state.probeToken) { revokeThumbUrls(res?.frames || collected); return; }
  revokeThumbUrls(state.coverFrames);
  if (!res || !res.frames.length) {
    state.coverFrames = [];
    state.coverTime = clip.keyStart + clip.length / 2;
    state.coverAuto = true;
    el.coverList.innerHTML = '';
    el.coverHint.textContent = '预览帧没抽出来，转换时会自动从片段中间取一帧';
    updateStripCover();
    maybeAutoConvert();
    if (!state.converting) scheduleTimeline();
    return;
  }
  state.coverFrames = res.frames;
  state.bestIndex = res.best;
  let pick = res.best;
  if (state.coverPickTime != null) {
    let bestDist = Infinity;
    res.frames.forEach((f, i) => {
      const d = Math.abs(f.t - state.coverPickTime);
      if (d < bestDist) { bestDist = d; pick = i; }
    });
  }
  state.coverIndex = pick;
  state.coverAuto = pick === res.best;
  state.coverTime = res.frames[pick].t;
  renderCoverCandidates();
  updateStripCover();
  el.coverHint.textContent = state.coverAuto ? '自动挑了最清晰的一帧，点别的可以换' : '已手动选帧';
  maybeAutoConvert();
  if (!state.converting) scheduleTimeline();
}

function cancelAutoConvert() { state.autoPending = false; }

function maybeAutoConvert() {
  if (!state.autoPending || state.converting || !state.file || !state.clip) return;
  state.autoPending = false;
  state.autoDone = true;
  try { el.workbench.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch { /* ignore */ }
  startConvert();
}

function renderCoverCandidates() {
  el.coverList.innerHTML = '';
  state.coverFrames.forEach((f, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cover' + (i === state.coverIndex ? ' selected' : '');
    b.setAttribute('aria-label', `用片段第 ${(f.t - state.clip.keyStart).toFixed(1)} 秒那一帧当封面`);
    const img = document.createElement('img');
    img.src = f.thumb;
    img.alt = '';
    img.draggable = false;
    b.appendChild(img);
    if (i === state.bestIndex) {
      const badge = document.createElement('span');
      badge.className = 'cover-badge';
      badge.textContent = '最清晰';
      b.appendChild(badge);
    }
    const t = document.createElement('span');
    t.className = 'cover-time';
    t.textContent = `${Math.max(0, f.t - state.clip.keyStart).toFixed(1)}s`;
    b.appendChild(t);
    b.addEventListener('click', () => {
      cancelAutoConvert();
      state.coverIndex = i;
      state.coverTime = f.t;
      state.coverAuto = i === state.bestIndex;
      renderCoverCandidates();
      updateStripCover();
      el.coverHint.textContent = state.coverAuto ? '自动挑了最清晰的一帧，点别的可以换' : '已手动选帧';
    });
    el.coverList.appendChild(b);
  });
}

function updateStripCover() {
  const a = state.analysis;
  if (!a || state.coverTime == null) return;
  el.stripCover.style.left = `${((state.coverTime / a.duration) * 100).toFixed(2)}%`;
  el.stripCover.style.opacity = '1';
}

// ---------- 转换 ----------

const STEP_KEYS = ['engine', 'copy', 'meta', 'cover', 'verify', 'zip'];

function setBar(ratio) {
  el.convBar.style.transform = `scaleX(${Math.max(0.02, Math.min(1, ratio)).toFixed(3)})`;
}

function resetConvertingUI() {
  el.convSteps.forEach((li) => { li.classList.remove('active', 'done'); li.querySelector('.step-detail').textContent = ''; });
  el.convError.hidden = true;
  el.convTitle.textContent = '正在转换';
  el.convSub.textContent = state.probe ? '别关页面，文件正在本机处理，不会上传' : '别关页面，文件正在本机处理。当前浏览器解不了画面，封面由本地引擎抽取，会慢一点';
  el.convBarWrap.classList.remove('indeterminate');
  setBar(0.02);
}

function handleProgress(p) {
  const idx = STEP_KEYS.indexOf(p.step);
  if (idx < 0) return;
  if (p.step === 'done') {
    el.convSteps.forEach((li) => { li.classList.remove('active'); li.classList.add('done'); });
    el.convBarWrap.classList.remove('indeterminate');
    setBar(1);
    return;
  }
  el.convSteps.forEach((li, i) => {
    li.classList.toggle('done', i < idx);
    li.classList.toggle('active', i === idx);
  });
  const li = el.convSteps[idx];
  if (li) {
    const detail = li.querySelector('.step-detail');
    if (p.ratio != null) detail.textContent = `${Math.round(p.ratio * 100)}%`;
    else if (p.detail) detail.textContent = p.detail;
  }
  if (p.label) el.convTitle.textContent = p.label;
  if (p.ratio != null && (p.step === 'engine' || p.step === 'copy')) {
    el.convBarWrap.classList.remove('indeterminate');
    setBar(p.ratio);
  } else if (p.step !== 'engine' && p.step !== 'copy') {
    el.convBarWrap.classList.add('indeterminate');
  }
}

async function startConvert() {
  if (state.converting || !state.clip) return;
  const clip = state.clip;
  const coverTime = state.coverTime != null ? state.coverTime : clip.keyStart + clip.length / 2;
  state.converting = true;
  state.autoPending = false;
  el.btnConvert.disabled = true;
  // 取消还在跑的封面 / 时间轴抽帧，转换优先
  state.probeToken++;
  state.timelineToken++;
  clearTimeout(state.probeTimer);
  resetConvertingUI();
  showStage('converting');
  try {
    // ffmpeg 回退路径不能和转换同时跑，等它收尾；<video> 路径靠取消标记马上让路
    if (state.probe === null) await thumbQueue.catch(() => {});
    const res = await convert({
      file: state.file,
      analysis: state.analysis,
      keyStart: clip.keyStart,
      length: clip.length,
      coverTime,
      probe: state.probe,
      onProgress: handleProgress,
    });
    state.inputInMemfs = false;
    state.converting = false;
    el.btnConvert.disabled = false;
    refreshEngineCacheUI();
    showResult(res);
  } catch (e) {
    state.inputInMemfs = false;
    state.converting = false;
    el.btnConvert.disabled = false;
    el.convError.hidden = false;
    el.convErrorText.textContent = `转换失败：${e && e.message ? e.message : e}`;
    el.convSteps.forEach((li) => li.classList.remove('active'));
    el.convBarWrap.classList.remove('indeterminate');
  }
}

// ---------- 批量转换（多选） ----------

function cleanupBatch() {
  for (const it of state.batchItems) {
    for (const u of it.urls || []) { try { URL.revokeObjectURL(u); } catch { /* ignore */ } }
  }
  state.batchItems = [];
  if (el.batchList) el.batchList.innerHTML = '';
}

function createBatchItem(file, i) {
  const li = document.createElement('li');
  li.className = 'batch-item';
  li.innerHTML = `<div class="batch-thumb"></div><div class="batch-info"><p class="batch-name"></p><p class="batch-status">等待中</p></div><div class="batch-act"><span class="batch-spin" hidden></span></div>`;
  li.querySelector('.batch-thumb').textContent = String(i + 1);
  li.querySelector('.batch-name').textContent = file.name;
  el.batchList.appendChild(li);
  return {
    file,
    li,
    thumbEl: li.querySelector('.batch-thumb'),
    statusEl: li.querySelector('.batch-status'),
    actEl: li.querySelector('.batch-act'),
    spin: li.querySelector('.batch-spin'),
    urls: [],
    result: null,
  };
}

function startBatch(files) {
  if (state.converting || state.batchRunning) return;
  cleanupBatch();
  cleanupFile();
  showStage('batch');
  const token = ++state.batchToken;
  state.batchRunning = true;
  el.btnBatchReset.disabled = true;
  el.fileInput.value = '';
  el.bTitle.textContent = `${files.length} 个视频`;
  el.bMeta.textContent = '每个默认取 4 秒、自动挑封面，转完一个就能下一个。';
  const items = files.map((file, i) => createBatchItem(file, i));
  state.batchItems = items;
  try { el.workbench.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch { /* ignore */ }
  runBatch(items, token);
}

async function convertOneForBatch(it) {
  const file = it.file;
  it.statusEl.textContent = '正在读视频信息…';
  if (file.size === 0) throw new Error('文件是空的');
  if (file.size > 2 * 1024 * 1024 * 1024) throw new Error('超过 2 GB');
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new Error('读不到文件内容');
  }
  let info;
  try {
    info = analyzeSource(bytes);
  } catch (e) {
    throw new Error(`解析失败：${e.message || e}`);
  }
  bytes = null;
  if (!info.ok) throw new Error('不是 MP4 / MOV');
  if (!(info.duration > 0.2)) throw new Error('读不出时长');
  if (!info.compatible) throw new Error(info.reason || '不支持的编码');

  const clip = resolveClip(info, 0, Math.min(4, info.duration));
  let probe = null;
  let coverTime = clip.keyStart + clip.length / 2;
  try {
    it.statusEl.textContent = '正在挑封面…';
    probe = new VideoProbe(file);
    await probe.ready();
    const pr = await probeWindow(probe, {
      start: clip.keyStart,
      length: clip.length,
      count: smallScreen() ? 4 : 6,
      thumbW: smallScreen() ? 168 : 200,
    });
    if (pr.frames.length) coverTime = pr.frames[pr.best].t;
  } catch {
    if (probe) { try { probe.destroy(); } catch { /* ignore */ } }
    probe = null;
  }
  try {
    it.statusEl.textContent = '正在转换…';
    const res = await convert({
      file,
      analysis: info,
      keyStart: clip.keyStart,
      length: clip.length,
      coverTime,
      probe,
      onProgress: (p) => {
        if (p && p.label) {
          const pct = p.ratio != null && p.ratio >= 0 && p.ratio <= 1 ? ` ${Math.round(p.ratio * 100)}%` : '';
          it.statusEl.textContent = `${p.label}${pct}`;
        }
      },
    });
    return res;
  } finally {
    if (probe) { try { probe.destroy(); } catch { /* ignore */ } }
  }
}

async function runBatch(items, token) {
  let okCount = 0;
  let failCount = 0;
  for (let i = 0; i < items.length; i++) {
    if (token !== state.batchToken) return;
    const it = items[i];
    it.spin.hidden = false;
    it.li.classList.add('active');
    it.statusEl.textContent = '正在读视频信息…';
    try {
      const res = await convertOneForBatch(it);
      if (token !== state.batchToken) return;
      okCount++;
      it.result = res;
      it.li.classList.remove('active');
      it.li.classList.add('done');
      it.spin.hidden = true;
      const jpgUrl = URL.createObjectURL(new Blob([res.jpgBytes], { type: 'image/jpeg' }));
      it.urls.push(jpgUrl);
      it.thumbEl.innerHTML = '';
      const img = document.createElement('img');
      img.src = jpgUrl;
      img.alt = '';
      it.thumbEl.appendChild(img);
      it.statusEl.textContent = `完成 · ${res.outDuration.toFixed(2)} 秒 · ${humanBytes(res.zipBytes.length)}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn primary small';
      btn.textContent = '下载';
      btn.addEventListener('click', () => downloadBlob(res.zipBytes, res.zipName, 'application/zip'));
      it.actEl.innerHTML = '';
      it.actEl.appendChild(btn);
    } catch (e) {
      if (token !== state.batchToken) return;
      failCount++;
      it.li.classList.remove('active');
      it.li.classList.add('failed');
      it.spin.hidden = true;
      const msg = e && e.message ? e.message : String(e);
      it.statusEl.textContent = msg === 'cancelled' ? '已跳过' : `没转成：${msg}`;
    }
  }
  if (token === state.batchToken) {
    state.batchRunning = false;
    el.btnBatchReset.disabled = false;
    engineCached = true;
    refreshEngineCacheUI();
    el.bMeta.textContent = failCount
      ? `${okCount} 个转好了，${failCount} 个没成功。点右边的「下载」保存 .pvt.zip。`
      : '都转好了。点右边的「下载」保存 .pvt.zip。';
  }
}

// ---------- 结果 ----------

function revokeResultUrls() {
  for (const u of state.resultUrls) { try { URL.revokeObjectURL(u); } catch { /* ignore */ } }
  state.resultUrls = [];
}

function downloadBlob(data, filename, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  // 大文件在手机上可能要下载一阵，5 分钟后再回收 blob URL
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 300000);
}

function showResult(res) {
  state.result = res;
  revokeResultUrls();
  const jpgUrl = URL.createObjectURL(new Blob([res.jpgBytes], { type: 'image/jpeg' }));
  state.resultUrls.push(jpgUrl);
  el.rCover.src = jpgUrl;

  el.rMeta.textContent = `封面 ${res.coverWidth}×${res.coverHeight} · JPG ${humanBytes(res.jpgBytes.length)} · MOV ${humanBytes(res.movBytes.length)} · 片段 ${res.outDuration.toFixed(2)} 秒`;

  const list = el.rChecks;
  list.innerHTML = '';
  for (const c of res.checks) {
    const li = document.createElement('li');
    li.className = c.ok ? 'ok' : 'fail';
    li.innerHTML = `<span class="chk-dot" aria-hidden="true"></span><span class="chk-text"><span class="chk-label">${esc(c.label)}</span><span class="chk-detail">${esc(c.detail || '')}</span></span>`;
    list.appendChild(li);
  }
  const failed = res.checks.filter((c) => !c.ok).length;
  el.rChecksSummary.textContent = failed ? `校验明细（${failed} 项没通过）` : `校验明细（${res.checks.length} 项）`;

  const ios = isIOS();
  el.rTitle.textContent = '转好了';
  $$('.pvt-name').forEach((n) => { n.textContent = res.pvtName; });
  el.saveIos.hidden = !ios;
  el.saveIosNote.hidden = !ios;
  el.saveDesktop.hidden = ios;
  el.btnEditTrim.hidden = !state.autoDone;
  el.rSub.textContent = ios
    ? '按下面三步存进相册。'
    : `ZIP（${humanBytes(res.zipBytes.length)}）已自动下载；没反应就点下面的按钮。`;
  el.btnZip.textContent = ios ? '下载实况照片' : '再下载一次';

  showStage('result');
  if (state.autoDone) {
    try { el.workbench.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch { /* ignore */ }
  }

  // 桌面自动下载；iPhone 上要用户自己点按钮，Safari 才肯把文件存进「文件」App
  if (!ios) {
    setTimeout(() => {
      if (state.result === res) downloadBlob(res.zipBytes, res.zipName, 'application/zip');
    }, 450);
  }
}

function resetToPick() {
  if (state.converting || state.batchRunning) return;
  state.batchToken++;
  state.batchRunning = false;
  cleanupBatch();
  cleanupFile();
  el.fileInput.value = '';
  showStage('pick');
}

// ---------- 折叠动画（可打断） ----------

function toggleFold(details, force) {
  const body = details.querySelector('.fold-body');
  if (!body) { details.open = force !== undefined ? !!force : !details.open; return; }
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wantOpen = force !== undefined ? !!force : !(details._wantOpen !== undefined ? details._wantOpen : details.open);
  if (reduce || typeof body.animate !== 'function') {
    details._wantOpen = undefined;
    details.classList.remove('animating');
    details.open = wantOpen;
    return;
  }
  const cur = body.getBoundingClientRect().height;
  if (details._anim) {
    try { details._anim.cancel(); } catch { /* ignore */ }
    details._anim = null;
  }
  details._wantOpen = wantOpen;
  details.classList.add('animating');
  const wasOpen = details.open;
  if (wantOpen) details.open = true;
  // 量出展开后的完整高度
  if (wantOpen || wasOpen) details.open = true;
  const full = body.scrollHeight;
  if (!wantOpen && !wasOpen) details.open = false;
  const anim = body.animate(
    [{ height: `${Math.max(0, cur)}px` }, { height: wantOpen ? `${full}px` : '0px' }],
    { duration: wantOpen ? 420 : 280, easing: wantOpen ? 'cubic-bezier(0.16, 1, 0.3, 1)' : 'cubic-bezier(0.4, 0, 0.2, 1)' },
  );
  details._anim = anim;
  anim.onfinish = () => {
    if (details._anim !== anim) return;
    details._anim = null;
    details._wantOpen = undefined;
    details.classList.remove('animating');
    if (!wantOpen) details.open = false;
  };
}

function setFoldOpen(details, open, instant) {
  if (!details) return;
  const want = !!open;
  if (instant) {
    if (details._anim) { try { details._anim.cancel(); } catch { /* ignore */ } details._anim = null; }
    details._wantOpen = undefined;
    details.classList.remove('animating');
    details.open = want;
    return;
  }
  // 已经是目标状态（包含正在展开/收起的动画）就不重新启动，避免导航点击时动画被打断重来
  const current = details._wantOpen !== undefined ? details._wantOpen : details.open;
  if (current === want) return;
  toggleFold(details, want);
}

// 折叠区：导航链条点过去时，把对应的那一块展开，并把位置对齐到固定导航下方
function openFold(hash, instant) {
  const id = String(hash || '').replace(/^#/, '');
  if (!id) return;
  const node = document.getElementById(id);
  if (node && node.tagName === 'DETAILS') setFoldOpen(node, true, instant);
}

function scrollFoldIntoPlace(node, smooth) {
  if (!node) return;
  let behavior = 'auto';
  if (smooth) behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  try { node.scrollIntoView({ behavior, block: 'start' }); } catch { /* ignore */ }
}

function openFoldAnchor(hash, smooth) {
  const id = String(hash || '').replace(/^#/, '');
  if (!id) return;
  const node = document.getElementById(id);
  if (!node || node.tagName !== 'DETAILS') {
    openFold(hash, false);
    return;
  }
  // 先同步展开再滚动，否则浏览器按展开前的页面高度算最大滚动位置，目标会被截在半路
  setFoldOpen(node, true, true);
  scrollFoldIntoPlace(node, smooth);
}

function initFolds() {
  $$('details.fold').forEach((d) => {
    const summary = d.querySelector('summary');
    if (!summary) return;
    summary.addEventListener('click', (e) => {
      e.preventDefault();
      toggleFold(d, !(d._wantOpen !== undefined ? d._wantOpen : d.open));
    });
  });
}

// ---------- 赞赏码：图片存在才显示 ----------

function initSponsor() {
  if (!el.support || !el.supportQr) return;
  const show = () => { el.support.hidden = false; };
  const hide = () => { el.support.hidden = true; };
  el.supportQr.addEventListener('load', show);
  el.supportQr.addEventListener('error', hide);
  if (el.supportQr.complete) {
    if (el.supportQr.naturalWidth > 0) show(); else hide();
  }
}

// ---------- 事件绑定 ----------

el.fileInput.addEventListener('change', (e) => {
  const files = [...(e.target.files || [])];
  e.target.value = '';
  handleFiles(files);
});

['dragenter', 'dragover'].forEach((ev) => {
  el.drop.addEventListener(ev, (e) => { e.preventDefault(); el.drop.classList.add('dragover'); });
});
['dragleave', 'drop'].forEach((ev) => {
  el.drop.addEventListener(ev, (e) => { e.preventDefault(); el.drop.classList.remove('dragover'); });
});
el.drop.addEventListener('drop', (e) => {
  const files = [...((e.dataTransfer && e.dataTransfer.files) || [])];
  if (files.length) handleFiles(files);
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

el.btnErrorBack.addEventListener('click', resetToPick);
el.btnReset.addEventListener('click', resetToPick);
el.btnAgain.addEventListener('click', resetToPick);
el.btnBatchReset.addEventListener('click', resetToPick);
el.btnEditTrim.addEventListener('click', () => {
  if (state.converting || !state.analysis) return;
  state.autoDone = false;
  state.autoPending = false;
  el.btnEditTrim.hidden = true;
  showStage('trim');
  updateEngineHint();
  scheduleTimeline();
});
el.btnBackTrim.addEventListener('click', () => {
  if (!state.converting) {
    showStage('trim');
    scheduleTimeline();
  }
});
el.btnRetry.addEventListener('click', startConvert);
el.btnConvert.addEventListener('click', startConvert);

el.durRange.addEventListener('input', () => {
  const a = state.analysis;
  if (!a) return;
  cancelAutoConvert();
  state.length = Number(el.durRange.value);
  const maxStart = Math.max(0, a.duration - state.length);
  el.startRange.max = String(maxStart);
  if (state.desiredStart > maxStart) state.desiredStart = maxStart;
  el.startRange.value = String(state.desiredStart);
  onWindowChanged(false);
});
el.durRange.addEventListener('change', () => {
  if (!state.analysis) return;
  el.startRange.value = String(state.clip ? state.clip.keyStart : state.desiredStart);
  if (state.clip) state.desiredStart = state.clip.keyStart;
  paintRange(el.startRange);
});
el.startRange.addEventListener('input', () => {
  if (!state.analysis) return;
  cancelAutoConvert();
  state.desiredStart = Number(el.startRange.value);
  onWindowChanged(false);
});
el.startRange.addEventListener('change', () => {
  if (!state.analysis || !state.clip) return;
  state.desiredStart = state.clip.keyStart;
  el.startRange.value = String(state.desiredStart);
  paintRange(el.startRange);
});

// 点时间轴：把窗口挪到点击的位置
el.strip.addEventListener('click', (e) => {
  const a = state.analysis;
  if (!a || !state.clip) return;
  cancelAutoConvert();
  const rect = el.strip.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  const t = ratio * a.duration;
  const maxStart = Math.max(0, a.duration - state.length);
  state.desiredStart = Math.max(0, Math.min(maxStart, t - state.length / 2));
  el.startRange.value = String(state.desiredStart);
  onWindowChanged(false);
});

el.btnZip.addEventListener('click', () => {
  const r = state.result;
  if (r) downloadBlob(r.zipBytes, r.zipName, 'application/zip');
});
el.btnJpg.addEventListener('click', () => {
  const r = state.result;
  if (r) downloadBlob(r.jpgBytes, r.baseName + '.JPG', 'image/jpeg');
});
el.btnMov.addEventListener('click', () => {
  const r = state.result;
  if (r) downloadBlob(r.movBytes, r.baseName + '.MOV', 'video/quicktime');
});

el.btnClearEngine?.addEventListener('click', async () => {
  if (!el.btnClearEngine) return;
  el.btnClearEngine.disabled = true;
  let ok = false;
  try { ok = await clearEngineCache(); } catch { ok = false; }
  el.btnClearEngine.disabled = false;
  await refreshEngineCacheUI();
  if (ok) {
    engineCached = false;
    el.cacheRow?.classList.remove('cached');
    el.engineCacheState.textContent = '已清除。下次打开页面转换时会重新下载约 31 MB 的引擎，下载后仍会缓存到本机。';
    el.btnClearEngine.hidden = true;
    updateEngineHint();
  }
});

window.addEventListener('hashchange', () => openFoldAnchor(location.hash, false));
document.querySelectorAll('a[href^="#"]').forEach((a) => {
  a.addEventListener('click', (e) => {
    const hash = a.getAttribute('href');
    const id = String(hash || '').replace(/^#/, '');
    const node = id ? document.getElementById(id) : null;
    if (!node || node.tagName !== 'DETAILS') { openFold(hash, false); return; }
    e.preventDefault();
    try { history.replaceState(null, '', hash); } catch { /* ignore */ }
    openFoldAnchor(hash, true);
  });
});

// 导航：固定在视口顶部，往下滑时只缩高度。每帧最多读一次 scrollY，
// 进入 36px、退出 14px 加滞回，避免停在阈值附近来回抖动。
let navScrolled = false;
let scrollQueued = false;
function syncNavState() {
  scrollQueued = false;
  const y = window.scrollY || window.pageYOffset || 0;
  const next = navScrolled ? y > 14 : y > 36;
  if (next !== navScrolled) {
    navScrolled = next;
    document.documentElement.classList.toggle('is-scrolled', next);
  }
}
function onScroll() {
  if (scrollQueued) return;
  scrollQueued = true;
  requestAnimationFrame(syncNavState);
}
window.addEventListener('scroll', onScroll, { passive: true });
syncNavState();

window.addEventListener('pagehide', () => {
  cleanupFile();
  cleanupBatch();
});

// 启动
initFolds();
initSponsor();
initShare(el.btnShare, el.toast);
openFoldAnchor(location.hash, false);
refreshEngineCacheUI();