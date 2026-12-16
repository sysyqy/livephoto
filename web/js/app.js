import { analyzeSource, parseIso6709 } from './mp4.js';
import { VideoProbe, probeWindow, ffmpegThumbs } from './cover.js';
import { convert, resolveClip, resolveCaptureTime } from './pipeline.js';
import { getFFmpeg, exec, readBinary, safeDelete } from './ffmpeg.js';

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
  s2zip: $('#s2zip'),
  btnZip: $('#btnZip'),
  btnJpg: $('#btnJpg'),
  btnMov: $('#btnMov'),
  btnEditTrim: $('#btnEditTrim'),
  btnAgain: $('#btnAgain'),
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
  coverAuto: true,
  probeToken: 0,
  probeTimer: 0,
  converting: false,
  autoPending: false,
  autoDone: false,
  result: null,
  resultUrls: [],
};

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

// ---------- 文件入口 ----------

async function handleFile(file) {
  if (!file) return;
  if (state.converting) return;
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

function cleanupFile() {
  revokeResultUrls();
  if (state.probe) { try { state.probe.destroy(); } catch { /* ignore */ } state.probe = null; }
  $$('#stripThumbs img').forEach(() => {});
  el.stripThumbs.innerHTML = '';
  el.coverList.innerHTML = '';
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
  clearTimeout(state.probeTimer);
  state.probeToken++;
}

// ---------- 截取 & 封面 ----------

function enterTrim() {
  const a = state.analysis;
  const dur = a.duration;
  state.desiredStart = 0;
  const maxLen = Math.max(0.3, Math.min(4.9, dur));
  const minLen = Math.min(1, dur);
  state.length = Math.max(minLen, Math.min(4, maxLen));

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

  el.engineHint.textContent = state.probe ? '首次会下载约 31 MB 的处理引擎，之后就快了' : '这个浏览器解不了该视频的画面，缩略图改由本地引擎抽取（首次下载约 31 MB）';
  el.coverList.innerHTML = '';
  el.coverHint.textContent = '正在挑封面…';

  // 手机默认 4 秒 + 自动封面，挑完封面就直接开转，省掉一次点击；碰了任何控件就取消
  state.autoPending = smallScreen();

  showStage('trim');
  onWindowChanged(true);
  loadTimeline();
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

// 手机屏幕：解不了画面的回退路径要少抽几帧，单线程 wasm 逐帧解码很慢
function smallScreen() {
  return (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) <= 500) || window.matchMedia('(max-width: 640px)').matches;
}

function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

// 优先用 <video> 抽帧；它解不了（比如没装 HEVC 解码器的桌面 Chromium）就换成本地引擎
async function extractThumbs(opts) {
  return withThumbLock(async () => {
    if (!state.file) throw new Error('cancelled');
    if (state.probe) {
      try {
        return await probeWindow(state.probe, opts);
      } catch {
        if (state.probe) { try { state.probe.destroy(); } catch { /* ignore */ } }
        state.probe = null;
        opts = { ...opts, count: Math.min(opts.count, smallScreen() ? 4 : 10) };
      }
    }
    if (!state.file) throw new Error('cancelled');
    await ensureInputInFFmpeg();
    return ffmpegThumbs(state.ff, exec, readBinary, inputName(), opts);
  });
}

function revokeThumbUrls(frames) {
  for (const f of frames || []) {
    if (f.thumb && f.thumb.startsWith('blob:')) { try { URL.revokeObjectURL(f.thumb); } catch { /* ignore */ } }
  }
}

async function loadTimeline() {
  const a = state.analysis;
  el.strip.classList.add('thumbs-loading');
  let frames = [];
  try {
    const res = await extractThumbs({ start: 0, length: a.duration, count: state.probe ? 14 : 10, thumbW: 96 });
    frames = res.frames;
  } catch (e) {
    frames = [];
  }
  if (!state.analysis || state.file === null) return;
  state.timelineFrames = frames;
  el.stripThumbs.innerHTML = '';
  for (const f of frames) {
    const img = document.createElement('img');
    img.src = typeof f.thumb === 'string' ? f.thumb : '';
    img.alt = '';
    img.draggable = false;
    el.stripThumbs.appendChild(img);
  }
  el.strip.classList.remove('thumbs-loading');
  if (!frames.length) el.strip.style.background = '#e8e8ed';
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
  state.probeTimer = setTimeout(probeCoverCandidates, immediate ? 0 : 160);
}

function setCoverPlaceholders() {
  el.coverList.innerHTML = '';
  for (let i = 0; i < 10; i++) {
    const d = document.createElement('div');
    d.className = 'cover placeholder';
    el.coverList.appendChild(d);
  }
}

async function probeCoverCandidates() {
  const clip = state.clip;
  if (!clip) return;
  const token = ++state.probeToken;
  setCoverPlaceholders();
  let res = null;
  try {
    res = await extractThumbs({ start: clip.keyStart, length: clip.length, count: 10, thumbW: 220 });
  } catch (e) {
    res = null;
  }
  if (token !== state.probeToken) { revokeThumbUrls(res?.frames); return; }
  revokeThumbUrls(state.coverFrames);
  if (!res || !res.frames.length) {
    state.coverFrames = [];
    state.coverTime = clip.keyStart + clip.length / 2;
    state.coverAuto = true;
    el.coverList.innerHTML = '';
    el.coverHint.textContent = '预览帧没抽出来，转换时会自动从片段中间取一帧';
    updateStripCover();
    maybeAutoConvert();
    return;
  }
  state.coverFrames = res.frames;
  state.bestIndex = res.best;
  state.coverIndex = res.best;
  state.coverAuto = true;
  state.coverTime = res.frames[res.best].t;
  renderCoverCandidates();
  updateStripCover();
  el.coverHint.textContent = '自动挑了最清晰的一帧，点别的可以换';
  maybeAutoConvert();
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
  el.btnConvert.disabled = true;
  resetConvertingUI();
  showStage('converting');
  try {
    await thumbQueue.catch(() => {});
    if (state.probe === null) {
      el.convSub.textContent = '别关页面，文件正在本机处理。当前浏览器解不了画面，封面由本地引擎抽取，会慢一点';
    }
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
  el.rChecksSummary.textContent = failed ? `自检明细（${failed} 项没通过）` : `自检明细（${res.checks.length} 项）`;

  const ios = isIOS();
  el.rTitle.textContent = '转好了';
  el.s2zip.textContent = res.zipName;
  $$('.pvt-name').forEach((n) => { n.textContent = res.pvtName; });
  el.saveIos.hidden = !ios;
  el.saveIosNote.hidden = !ios;
  el.saveDesktop.hidden = ios;
  el.btnEditTrim.hidden = !state.autoDone;
  el.rSub.textContent = ios
    ? '文件只在本机，按下面三步存进相册。'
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
  if (state.converting) return;
  cleanupFile();
  el.fileInput.value = '';
  el.coverList.innerHTML = '';
  el.stripThumbs.innerHTML = '';
  el.strip.classList.remove('thumbs-loading');
  showStage('pick');
}

// ---------- 事件绑定 ----------

el.fileInput.addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (f) handleFile(f);
});

['dragenter', 'dragover'].forEach((ev) => {
  el.drop.addEventListener(ev, (e) => { e.preventDefault(); el.drop.classList.add('dragover'); });
});
['dragleave', 'drop'].forEach((ev) => {
  el.drop.addEventListener(ev, (e) => { e.preventDefault(); el.drop.classList.remove('dragover'); });
});
el.drop.addEventListener('drop', (e) => {
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) handleFile(f);
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

el.btnErrorBack.addEventListener('click', resetToPick);
el.btnReset.addEventListener('click', resetToPick);
el.btnAgain.addEventListener('click', resetToPick);
el.btnEditTrim.addEventListener('click', () => {
  if (state.converting || !state.analysis) return;
  state.autoDone = false;
  state.autoPending = false;
  el.btnEditTrim.hidden = true;
  showStage('trim');
});
el.btnBackTrim.addEventListener('click', () => { if (!state.converting) showStage('trim'); });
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

// 折叠区：导航链条点过去时，把对应的那一块展开
function openFold(hash) {
  const id = String(hash || '').replace(/^#/, '');
  if (!id) return;
  const node = document.getElementById(id);
  if (node && node.tagName === 'DETAILS') node.open = true;
}
window.addEventListener('hashchange', () => openFold(location.hash));
document.querySelectorAll('a[href^="#"]').forEach((a) => {
  a.addEventListener('click', () => openFold(a.getAttribute('href')));
});
openFold(location.hash);

// 导航：往下滑就收窄变矮（液态玻璃胶囊收缩）
function onScroll() {
  document.documentElement.classList.toggle('is-scrolled', window.scrollY > 24);
}
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

window.addEventListener('pagehide', () => {
  cleanupFile();
  if (state.probe) { try { state.probe.destroy(); } catch { /* ignore */ } }
});