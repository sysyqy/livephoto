import { analyzeSource, parseIso6709, targetSupport } from './mp4.js';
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
  stripEmpty: $('#stripEmpty'),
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
  coverHeroImg: $('#coverHeroImg'),
  coverHeroEmpty: $('#coverHeroEmpty'),
  coverHeroBadge: $('#coverHeroBadge'),
  btnConvert: $('#btnConvert'),
  engineHint: $('#engineHint'),
  convTitle: $('#convTitle'),
  convSub: $('#convSub'),
  convPct: $('#convPct'),
  convBar: $('#convBar'),
  convBarWrap: $('.bar'),
  convError: $('#convError'),
  convErrorText: $('#convErrorText'),
  btnRetry: $('#btnRetry'),
  btnBackTrim: $('#btnBackTrim'),
  rCover: $('#rCover'),
  resultCover: $('#resultCover'),
  btnPreview: $('#btnPreview'),
  previewBox: $('#previewBox'),
  previewNote: $('#previewNote'),
  rVideo: $('#rVideo'),
  rMeta: $('#rMeta'),
  rTitle: $('#rTitle'),
  rSub: $('#rSub'),
  rChecks: $('#rChecks'),
  rChecksSummary: $('#checksSummary'),
  savePanel: $('#savePanel'),
  btnSavePrimary: $('#btnSavePrimary'),
  btnSaveFallback: $('#btnSaveFallback'),
  saveStatus: $('#saveStatus'),
  guideTabs: $$('[data-guide]'),
  guidePanel: $('#guidePanel'),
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
  resultSponsorSlot: $('#resultSponsorSlot'),
  batchSponsorSlot: $('#batchSponsorSlot'),
  navSponsor: $('#navSponsor'),
  qrDialog: $('#qrDialog'),
  qrDialogClose: $('#qrDialogClose'),
  sponsorSheet: $('#sponsorSheet'),
  sponsorSheetClose: $('#sponsorSheetClose'),
  sponsorSheetLater: $('#sponsorSheetLater'),
  sponsorSheetQr: $('#sponsorSheetQr'),
  targetButtons: $$('[data-choose-target]'),
  targetNote: $('#targetNote'),
  installHint: $('#installHint'),
  installInApp: $('#installInApp'),
  btnInstall: $('#btnInstall'),
  updateBar: $('#updateBar'),
  btnReloadUpdate: $('#btnReloadUpdate'),
  offlineBar: $('#offlineBar'),
  cacheRow: $('.cache-row'),
  engineCacheState: $('#engineCacheState'),
  btnClearEngine: $('#btnClearEngine'),
  btnShare: $('#btnShare'),
  btnShareResult: $('#btnShareResult'),
  saveHint: $('#saveHint'),
  privacyDialog: $('#privacyDialog'),
  privacyDialogClose: $('#privacyDialogClose'),
  convErrorTip: $('#convErrorTip'),
  toast: $('#toast'),
};

const state = {
  file: null,
  analysis: null,
  probe: null,
  ff: null,
  inputInMemfs: false,
  target: 'apple',
  guide: null,
  desiredStart: 0,
  length: 3,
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
  autoDownloadTimer: 0,
  result: null,
  resultUrls: [],
  batchToken: 0,
  batchRunning: false,
  batchItems: [],
  progress: 0,
  stepRank: -1,
  trickleTimer: 0,
  resultPreview: { active: false, url: '', timer: 0 },
};

let engineCached = false;

// 仅本地开发 / ?debug=1 暴露诊断；不展示在界面、不做任何上传，也不记录文件名或完整路径。
const DIAG_ENABLED = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || (() => {
  try { return new URLSearchParams(location.search).has('debug'); } catch { return false; }
})();
const diagnostics = { enabled: DIAG_ENABLED, source: null, previewEngine: null, previewEvents: [], conversions: [], errors: [] };
function capPush(list, item, max = 240) {
  list.push(item);
  if (list.length > max) list.splice(0, list.length - max);
}
function diagEvent(entry) {
  const item = { ...entry, at: new Date().toISOString() };
  capPush(diagnostics.previewEvents, item);
  if (entry && entry.type === 'window-done' && entry.engine) diagnostics.previewEngine = entry.engine;
  if (DIAG_ENABLED) { try { console.debug('[LivePhoto]', entry); } catch { /* ignore */ } }
}
function diagError(stage, e) {
  const msg = e && e.message ? e.message : String(e);
  capPush(diagnostics.errors, { at: new Date().toISOString(), stage, error: msg });
  if (DIAG_ENABLED) { try { console.debug('[LivePhoto] error', stage, msg); } catch { /* ignore */ } }
}
if (DIAG_ENABLED) { try { window.__lpDiag = diagnostics; } catch { /* ignore */ } }

function recordSourceDiagnostics(info, file) {
  const v = info.video || {};
  const a = info.audio || null;
  diagnostics.source = {
    container: info.brand || null,
    videoCodec: v.codec || null,
    width: v.width || null,
    height: v.height || null,
    rotation: info.rotation ?? null,
    duration: info.duration ?? null,
    fps: v.fps ?? null,
    variableFrameRate: v.variableFrameRate ?? null,
    audioCodec: a ? a.codec : null,
    fileSize: file ? file.size : null,
  };
  if (DIAG_ENABLED) { try { console.debug('[LivePhoto] source', diagnostics.source); } catch { /* ignore */ } }
}

function recordConversionDiagnostics(res) {
  const failed = (res.checks || []).filter((c) => !c.ok).map((c) => c.id);
  capPush(diagnostics.conversions, {
    at: new Date().toISOString(),
    target: res.target,
    coverSource: res.coverSource,
    coverTime: res.coverTime,
    coverWidth: res.coverWidth,
    coverHeight: res.coverHeight,
    outDuration: res.outDuration,
    stillTime: res.stillTime,
    failedChecks: failed,
  });
  if (DIAG_ENABLED) { try { console.debug('[LivePhoto] convert', { target: res.target, coverSource: res.coverSource, failed }); } catch { /* ignore */ } }
}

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
  if (el.workbench) el.workbench.dataset.stage = name;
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

function isAndroidUA() {
  return /Android/i.test(navigator.userAgent);
}

function isInAppBrowser() {
  return /MicroMessenger|aweme|Instagram|FBAN|FBAV|Line\/|Weibo/i.test(navigator.userAgent);
}

function deviceKind() {
  if (isIOS()) return 'ios';
  if (isAndroidUA()) return 'android';
  return 'desktop';
}

function preferredTarget() {
  return isAndroidUA() ? 'android' : 'apple';
}

function syncTargetUI() {
  const t = state.target;
  el.targetButtons.forEach((b) => {
    const on = b.dataset.chooseTarget === t;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  if (el.targetNote) {
    const info = state.analysis;
    const support = info ? targetSupport(info, t) : null;
    if (support && !support.ok) {
      const other = t === 'android' ? 'apple' : 'android';
      const alt = targetSupport(info, other).ok;
      el.targetNote.textContent = alt
        ? `${support.reason}。当前选的是 ${t === 'android' ? 'Android 动态照片' : 'Apple 实况照片'}，这个视频请切到 ${other === 'android' ? 'Android 动态照片' : 'Apple 实况照片'}。`
        : `${support.reason}。两种输出都不接受这个编码，请先把视频导出成 H.264 / HEVC 的 MP4。`;
      el.targetNote.hidden = false;
    } else {
      el.targetNote.textContent = '';
      el.targetNote.hidden = true;
    }
  }
}

function initTarget() {
  state.target = preferredTarget();
  el.targetButtons.forEach((b) => {
    b.addEventListener('click', () => {
      if (state.converting || state.batchRunning) return;
      state.target = b.dataset.chooseTarget === 'android' ? 'android' : 'apple';
      syncTargetUI();
    });
  });
  syncTargetUI();
}

// ---------- 文件入口 ----------

function browserRuntimeIssue() {
  if (typeof WebAssembly !== 'object' || typeof WebAssembly.instantiate !== 'function' || typeof Worker !== 'function') {
    return '转换引擎需要 WebAssembly 和 Web Worker，当前浏览器不支持或已关闭。请换用最新版 Chrome、Edge、Safari 或 Firefox。';
  }
  return '';
}

function clearAutoDownloadTimer() {
  if (state.autoDownloadTimer) {
    clearTimeout(state.autoDownloadTimer);
    state.autoDownloadTimer = 0;
  }
}

function explainConvertError(e) {
  const msg = String((e && e.message) || e || '');
  if (/WebAssembly|Worker/i.test(msg)) {
    return '当前浏览器缺少转换引擎需要的 WebAssembly 或 Web Worker。换用最新版 Chrome、Edge、Safari 或 Firefox 再试；微信 / 抖音内置浏览器请点右上角菜单选「在浏览器打开」。';
  }
  if (/引擎脚本加载失败|下载 .* 失败|Failed to fetch|NetworkError|Load failed|fetch/i.test(msg)) {
    return '转换引擎下载或读取失败。检查网络后点「重试」；之前缓存过引擎的话，离线也能用。';
  }
  if (/out of memory|memory|Allocation failed|OOM|内存/i.test(msg)) {
    return '设备内存不够。换一个更短或更小的视频，或关掉其他标签页后再试。';
  }
  if (/QuotaExceeded|storage|配额/i.test(msg)) {
    return '浏览器存储空间不足。可以在页脚「隐私说明」里清除引擎缓存后再试。';
  }
  if (/NotReadable|EncodingError|decode/i.test(msg)) {
    return '浏览器解码这个视频时出错。先确认它能在本机播放器里正常播放，或换一个 H.264 / HEVC 的 MP4 再试。';
  }
  return '';
}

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
  hideSponsorSheet();
  showStage('analyzing');
  el.analyzingTitle.textContent = '正在读取视频';
  el.analyzingSub.textContent = '马上就好';

  if (file.size === 0) return showError('文件是空的', '这个文件没有任何数据，可能没传完整。', '重新选一个完整的视频。');
  if (file.size > 2 * 1024 * 1024 * 1024) return showError('文件超过 2 GB', '浏览器内存装不下这么大的文件，转换会失败。', '先用相册或剪辑软件裁短一点再拖进来。');
  const runtimeIssue = browserRuntimeIssue();
  if (runtimeIssue) return showError('当前浏览器跑不动转换引擎', runtimeIssue, '换用最新版 Chrome、Edge、Safari 或 Firefox；微信 / 抖音内置浏览器请点右上角菜单选「在浏览器打开」。');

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
      return showError('这是 WebM / MKV 文件，不是 MP4 / MOV', '实况照片要的 QuickTime 容器只有 MP4 / MOV（ISO BMFF）这一种，WebM 的 VP9、AV1 编码装不进去。', '要转的话，先在剪辑软件里按原分辨率导出成 H.264 或 HEVC 的 MP4——那一步会重新编码，这里不替你做转码，因为转完码流就变了，不再是原码流。');
    }
    return showError('这不是 MP4 / MOV 文件', '文件开头不是 ISO BMFF（ftyp/moov）结构，读不出视频轨。', '支持手机拍的 .mov、.mp4 和常见剪辑软件导出的 MP4。');
  }
  if (!(info.duration > 0.2)) {
    return showError('读不出视频时长', '文件里没有找到有效的视频轨或时长信息。', '换一个能正常播放的视频再试。');
  }
  const currentSupport = targetSupport(info, state.target);
  if (!currentSupport.ok) {
    const other = state.target === 'android' ? 'apple' : 'android';
    const alt = targetSupport(info, other).ok;
    return showError('这个视频装不进当前输出格式', currentSupport.reason || '不支持的编码。', alt
      ? `当前选的是 ${state.target === 'android' ? 'Android 动态照片' : 'Apple 实况照片'}，这个视频可以改用 ${other === 'android' ? 'Android 动态照片' : 'Apple 实况照片'}，切换输出格式后再选它。`
      : 'Apple 实况照片与 Android 动态照片都要求 H.264 / HEVC 视频轨。可以用剪辑软件先导出成 H.264 / HEVC 的 MP4——那一步会重新编码，这里不替你转码。');
  }

  state.file = file;
  state.analysis = info;
  recordSourceDiagnostics(info, file);
  syncTargetUI();

  // 尝试用 <video> 解画面（Safari 能硬解 HEVC，抽帧很快）
  el.analyzingTitle.textContent = '正在挑封面';
  el.analyzingSub.textContent = '选最清楚的一帧';
  try {
    const probe = new VideoProbe(file, (entry) => diagEvent({ via: 'probe', ...entry }));
    await probe.ready();
    state.probe = probe;
  } catch (e) {
    diagEvent({ type: 'probe-ready-fail', error: e && e.message ? e.message : String(e) });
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
  clearAutoDownloadTimer();
  stopResultPreview();
  revokeResultUrls();
  if (el.rCover) { el.rCover.removeAttribute('src'); el.rCover.style.aspectRatio = ''; }
  if (state.probe) { try { state.probe.destroy(); } catch { /* ignore */ } state.probe = null; }
  revokeThumbUrls(state.coverFrames);
  revokeThumbUrls(state.timelineFrames);
  el.stripThumbs.innerHTML = '';
  el.coverList.innerHTML = '';
  el.coverList.classList.remove('reloading');
  if (el.coverHeroImg) { el.coverHeroImg.hidden = true; el.coverHeroImg.removeAttribute('src'); }
  if (el.coverHeroEmpty) { el.coverHeroEmpty.hidden = false; el.coverHeroEmpty.textContent = '正在挑封面'; }
  if (el.coverHeroBadge) el.coverHeroBadge.hidden = true;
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
  state.length = Math.max(minLen, Math.min(3, maxLen));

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
  if (el.coverHeroImg) { el.coverHeroImg.hidden = true; el.coverHeroImg.removeAttribute('src'); }
  if (el.coverHeroEmpty) { el.coverHeroEmpty.hidden = false; el.coverHeroEmpty.textContent = '正在挑封面'; }
  if (el.coverHeroBadge) el.coverHeroBadge.hidden = true;
  el.coverHint.textContent = '正在挑最清楚的一帧';
  el.stripThumbs.innerHTML = '';
  el.strip.classList.remove('has-thumbs');
  el.strip.style.background = '';
  el.stripCover.style.opacity = '0';
  if (el.stripEmpty) el.stripEmpty.textContent = '正在自动挑封面，完成后直接转换';

  // 默认都走自动：留 3 秒 + 自动挑封面，挑完直接开转；动了任何控件就取消自动
  state.autoPending = true;

  showStage('trim');
  onWindowChanged(true);
}

function renderChips() { /* 不展示小标签，文件信息放在 #tMeta 一行里 */ }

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
    const kind = opts.kind || 'thumbs';
    if (state.probe) {
      try {
        const res = await probeWindow(state.probe, opts);
        diagEvent({ type: 'extract-done', engine: 'native', kind, count: res.frames?.length || 0, elapsedMs: res.elapsedMs, frameMs: res.frameMs });
        return res;
      } catch (e) {
        if (e && e.message === 'cancelled') throw e;
        diagEvent({ type: 'native-fallback', kind, error: e && e.message ? e.message : String(e) });
        if (state.probe) { try { state.probe.destroy(); } catch { /* ignore */ } }
        state.probe = null;
        opts = { ...opts, count: Math.min(opts.count, smallScreen() ? 4 : 8) };
      }
    }
    if (!state.file || opts.isCancelled?.()) throw new Error('cancelled');
    await ensureInputInFFmpeg();
    if (!state.file || opts.isCancelled?.()) throw new Error('cancelled');
    const t0 = performance.now();
    try {
      const res = await ffmpegThumbs(state.ff, exec, readBinary, inputName(), opts);
      diagEvent({ type: 'window-done', engine: 'ffmpeg', kind, start: opts.start, length: opts.length, count: res.frames?.length || 0, elapsedMs: res.elapsedMs, frameMs: res.frameMs, totalMs: Math.round(performance.now() - t0) });
      return res;
    } catch (e) {
      diagnostics.previewEngine = 'ffmpeg-failed';
      diagError('ffmpeg-thumbs', e);
      throw e;
    }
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
      kind: 'timeline',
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
    if (!shown) el.strip.style.background = 'var(--paper-2)';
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
  el.trimNote.textContent = `实际片段 ${clip.keyStart.toFixed(2)} 秒 → ${(clip.keyStart + clip.length).toFixed(2)} 秒。不重新编码，起点会对齐到最近的关键帧。`;
  paintRange(el.durRange);
  paintRange(el.startRange);

  clearTimeout(state.probeTimer);
  state.probeTimer = setTimeout(probeCoverCandidates, immediate ? 0 : 220);
}

function setCoverHeroPreview(src, isBest) {
  if (!el.coverHeroImg) return;
  if (src) {
    if (el.coverHeroImg.getAttribute('src') !== src) el.coverHeroImg.src = src;
    el.coverHeroImg.hidden = false;
    if (el.coverHeroEmpty) el.coverHeroEmpty.hidden = true;
  } else {
    el.coverHeroImg.hidden = true;
    if (el.coverHeroEmpty) el.coverHeroEmpty.hidden = false;
  }
  if (el.coverHeroBadge) el.coverHeroBadge.hidden = !isBest;
}

async function probeCoverCandidates() {
  const clip = state.clip;
  if (!clip) return;
  const token = ++state.probeToken;
  const coverCount = smallScreen() ? 4 : 6;
  const collected = [];
  let previewShown = false;
  state.coverPickTime = null;
  el.coverList.innerHTML = '';
  el.coverHint.textContent = '正在挑最清楚的一帧';
  if (el.coverHeroEmpty) { el.coverHeroEmpty.hidden = false; el.coverHeroEmpty.textContent = '正在挑封面'; }
  if (el.coverHeroBadge) el.coverHeroBadge.hidden = true;
  let res = null;
  try {
    res = await extractThumbs({
      start: clip.keyStart,
      length: clip.length,
      count: coverCount,
      thumbW: smallScreen() ? 150 : 176,
      kind: 'cover',
      isCancelled: () => token !== state.probeToken || !state.file,
      onFrame: ({ total, frame }) => {
        if (token !== state.probeToken) return;
        collected.push(frame);
        if (!previewShown) {
          previewShown = true;
          setCoverHeroPreview(frame.thumb, false);
        }
        el.coverHint.textContent = `正在挑最清楚的一帧 ${collected.length}/${total}`;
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
    el.coverHint.textContent = '预览帧没抽出来，转换时会自动取一帧';
    setCoverHeroPreview(null, false);
    if (el.coverHeroEmpty) el.coverHeroEmpty.textContent = '转换时自动取一帧';
    updateStripCover();
    maybeAutoConvert();
    if (!state.converting) scheduleTimeline();
    return;
  }
  state.coverFrames = res.frames;
  state.bestIndex = res.best;
  state.coverIndex = res.best;
  state.coverAuto = true;
  state.coverTime = res.frames[res.best].t;
  setCoverHeroPreview(state.coverFrames[res.best].thumb, true);
  renderCoverCandidates();
  updateStripCover();
  el.coverHint.textContent = '自动挑了最清晰的一帧，点别的可以换';
  maybeAutoConvert();
  if (!state.converting) scheduleTimeline();
}

function cancelAutoConvert() { state.autoPending = false; }

function navClearance() {
  const nav = document.querySelector('.nav-inner');
  if (!nav) return 76;
  return nav.getBoundingClientRect().bottom + 12;
}

function alignWorkbench(smooth = true) {
  if (!el.workbench) return;
  const wbDoc = window.scrollY + el.workbench.getBoundingClientRect().top;
  // 只要目标滚动位置超过阈值，导航就会切成收起态（桌面底边 56、手机 52），
  // 这里按收起态的底边算留白，避免滚动动画还没结束时量到旧高度、结果页多空 40px。
  const compact = window.matchMedia('(max-width: 640px)').matches ? 52 : 56;
  let top = Math.max(0, wbDoc - (compact + 12));
  if (top <= 36) top = Math.max(0, wbDoc - navClearance());
  if (Math.abs(window.scrollY - top) < 2) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  try { window.scrollTo({ top, behavior: smooth && !reduce ? 'smooth' : 'auto' }); } catch { window.scrollTo(0, top); }
}

function maybeAutoConvert() {
  if (!state.autoPending || state.converting || !state.file || !state.clip) return;
  state.autoPending = false;
  state.autoDone = true;
  alignWorkbench(true);
  startConvert();
}

function renderCoverCandidates() {
  el.coverList.innerHTML = '';
  state.coverFrames.forEach((f, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cover';
    b.setAttribute('aria-label', `用片段第 ${Math.max(0, f.t - state.clip.keyStart).toFixed(1)} 秒那一帧当封面`);
    const img = document.createElement('img');
    img.src = f.thumb;
    img.alt = '';
    img.draggable = false;
    b.appendChild(img);
    b.addEventListener('click', () => selectCover(i));
    el.coverList.appendChild(b);
  });
  syncCoverSelection();
}

function syncCoverSelection() {
  [...el.coverList.children].forEach((c, i) => c.classList.toggle('selected', i === state.coverIndex));
}

function selectCover(i) {
  cancelAutoConvert();
  state.coverIndex = i;
  state.coverTime = state.coverFrames[i].t;
  state.coverAuto = i === state.bestIndex;
  syncCoverSelection();
  setCoverHeroPreview(state.coverFrames[i].thumb, state.coverAuto);
  updateStripCover();
  el.coverHint.textContent = state.coverAuto ? '自动挑了最清晰的一帧，点别的可以换' : '已手动选帧';
}

function updateStripCover() {
  const a = state.analysis;
  if (!a || state.coverTime == null) return;
  el.stripCover.style.left = `${((state.coverTime / a.duration) * 100).toFixed(2)}%`;
  el.stripCover.style.opacity = '1';
}

// ---------- 转换 ----------

// ffmpeg 是单例，memfs 里的输入输出也共用同一组文件名；
// 单文件与批量排队执行，避免旧任务收尾时删掉新任务的输入。
let convertQueue = Promise.resolve();
function withConvertLock(task) {
  const run = convertQueue.then(task, task);
  convertQueue = run.catch(() => {});
  return run;
}

const STEP_TEXT = {
  engine: '正在准备转换引擎',
  copy: '正在重封装（不重编码）',
  meta: '正在写入元数据',
  cover: '正在生成封面',
  verify: '正在核对文件',
  zip: '正在整理文件',
  done: '完成',
};

function setBar(ratio) {
  const v = Math.max(0, Math.min(1, ratio));
  state.progress = Math.max(state.progress, v);
  el.convBar.style.transform = `scaleX(${Math.max(0.02, state.progress).toFixed(4)})`;
  if (el.convPct) el.convPct.textContent = `${Math.round(state.progress * 100)}%`;
  if (el.convBarWrap) el.convBarWrap.setAttribute('aria-valuenow', String(Math.round(state.progress * 100)));
}

function stopTrickle() {
  if (state.trickleTimer) { clearInterval(state.trickleTimer); state.trickleTimer = 0; }
}

function startTrickle() {
  stopTrickle();
  state.trickleTimer = setInterval(() => {
    if (!state.converting || state.progress >= 0.96) return;
    setBar(state.progress + Math.max(0.002, (0.96 - state.progress) * 0.015));
  }, 380);
}

function resetConvertingUI() {
  stopTrickle();
  state.progress = 0;
  state.stepRank = -1;
  el.convError.hidden = true;
  if (el.convErrorTip) el.convErrorTip.hidden = true;
  el.convTitle.textContent = '正在转换';
  el.convSub.textContent = state.file ? state.file.name : '';
  setBar(0.02);
}

function handleProgress(p) {
  if (!p) return;
  if (p.step === 'done') {
    stopTrickle();
    el.convTitle.textContent = '完成';
    setBar(1);
    return;
  }
  const base = { engine: 0.03, copy: 0.14, meta: 0.63, cover: 0.79, verify: 0.85, zip: 0.95 };
  const rankMap = { engine: 0, copy: 1, meta: 2, cover: 3, verify: 4, zip: 5 };
  let target = base[p.step] ?? state.progress;
  if (p.ratio != null && p.step === 'engine') target = 0.03 + Math.min(1, Math.max(0, p.ratio)) * 0.10;
  else if (p.ratio != null && p.step === 'copy') target = 0.14 + Math.min(1, Math.max(0, p.ratio)) * 0.45;
  else if (p.ratio != null && p.step === 'verify') target = 0.85 + Math.min(1, Math.max(0, p.ratio)) * 0.08;
  else if (p.ratio != null && p.step === 'zip') target = 0.95 + Math.min(1, Math.max(0, p.ratio)) * 0.02;
  else if (p.step === 'meta') target = state.progress < 0.63 ? 0.63 : Math.min(0.78, state.progress + 0.03);
  setBar(Math.min(0.97, target));
  const rank = rankMap[p.step];
  if (rank != null && rank >= state.stepRank) {
    state.stepRank = rank;
    el.convTitle.textContent = (p.step === 'engine' && p.ratio != null && p.ratio < 1) ? '正在准备转换引擎' : (STEP_TEXT[p.step] || '正在转换');
  }
  el.convSub.textContent = state.file ? state.file.name : '';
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
  alignWorkbench(true);
  startTrickle();
  try {
    // ffmpeg 回退路径不能和转换同时跑，等它收尾；<video> 路径靠取消标记马上让路
    if (state.probe === null) await thumbQueue.catch(() => {});
    const res = await withConvertLock(() => convert({
      file: state.file,
      analysis: state.analysis,
      keyStart: clip.keyStart,
      length: clip.length,
      coverTime,
      probe: state.probe,
      target: state.target,
      onProgress: handleProgress,
    }));
    stopTrickle();
    state.inputInMemfs = false;
    state.converting = false;
    el.btnConvert.disabled = false;
    refreshEngineCacheUI();
    recordConversionDiagnostics(res);
    showResult(res);
  } catch (e) {
    diagError('convert', e);
    stopTrickle();
    state.inputInMemfs = false;
    state.converting = false;
    el.btnConvert.disabled = false;
    el.convError.hidden = false;
    el.convErrorText.textContent = `转换失败：${e && e.message ? e.message : e}`;
    const tip = explainConvertError(e);
    if (el.convErrorTip) {
      el.convErrorTip.textContent = tip;
      el.convErrorTip.hidden = !tip;
    }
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
  hideSponsorSheet();
  showStage('batch');
  const token = ++state.batchToken;
  state.batchRunning = true;
  el.btnBatchReset.disabled = false;
  el.btnBatchReset.textContent = '取消剩余';
  el.fileInput.value = '';
  el.bTitle.textContent = `${files.length} 个视频`;
  el.bMeta.textContent = `每个默认取 3 秒、自动挑封面；输出${state.target === 'android' ? ' Android 动态照片（MP.jpg）' : ' Apple 实况照片（.pvt.zip）'}，转完一个就能下一个。`;
  const items = files.map((file, i) => createBatchItem(file, i));
  state.batchItems = items;
  alignWorkbench(true);
  runBatch(items, token);
}

async function convertOneForBatch(it, token) {
  const file = it.file;
  it.statusEl.textContent = '正在读视频信息…';
  const runtimeIssue = browserRuntimeIssue();
  if (runtimeIssue) throw new Error(runtimeIssue);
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
  const head = bytes.subarray(0, 4);
  const ebml = head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  bytes = null;
  if (!info.ok) {
    if (ebml) throw new Error('WebM / MKV 装不进实况照片，先导出成 H.264 / HEVC 的 MP4');
    throw new Error('不是 MP4 / MOV，读不出视频轨');
  }
  if (!(info.duration > 0.2)) throw new Error('读不出时长');
  const support = targetSupport(info, state.target);
  if (!support.ok) throw new Error(support.reason || '不支持的编码');

  const clip = resolveClip(info, 0, Math.min(3, info.duration));
  let probe = null;
  let coverTime = clip.keyStart + clip.length / 2;
  try {
    it.statusEl.textContent = '正在挑封面…';
    probe = new VideoProbe(file, (entry) => diagEvent({ via: 'batch-probe', ...entry }));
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
  if (token !== state.batchToken) {
    if (probe) { try { probe.destroy(); } catch { /* ignore */ } }
    throw new Error('cancelled');
  }
  try {
    it.statusEl.textContent = '正在转换…';
    const res = await withConvertLock(() => convert({
      file,
      analysis: info,
      keyStart: clip.keyStart,
      length: clip.length,
      coverTime,
      probe,
      target: state.target,
      onProgress: (p) => {
        if (p && p.label) {
          const pct = p.ratio != null && p.ratio >= 0 && p.ratio <= 1 ? ` ${Math.round(p.ratio * 100)}%` : '';
          it.statusEl.textContent = `${p.label}${pct}`;
        }
      },
    }));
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
      const res = await convertOneForBatch(it, token);
      if (token !== state.batchToken) return;
      okCount++;
      recordConversionDiagnostics(res);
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
      it.statusEl.textContent = `完成 · ${res.outDuration.toFixed(2)} 秒 · ${humanBytes(res.outBytes.length)}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn primary small';
      btn.textContent = '下载';
      btn.setAttribute('aria-label', `下载 ${res.outName}`);
      btn.addEventListener('click', () => downloadBlob(res.outBytes, res.outName, res.outMime));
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
    el.btnBatchReset.textContent = '换一批';
    engineCached = true;
    refreshEngineCacheUI();
    const saveHint = state.target === 'android' ? 'MP.jpg' : '.pvt.zip';
    el.bMeta.textContent = failCount
      ? `${okCount} 个转好了，${failCount} 个没成功。点右边的「下载」保存 ${saveHint}。`
      : `都转好了。点右边的「下载」保存 ${saveHint}。`;
    if (okCount > 0) maybeShowSponsorSheet('batch');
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

let resultShareBusy = false;

function setSaveStatus(msg, tone = '') {
  if (!el.saveStatus) return;
  el.saveStatus.textContent = msg || '';
  el.saveStatus.hidden = !msg;
  el.saveStatus.dataset.tone = tone;
}

function guideHtml(target, device, res) {
  const zipSize = res ? humanBytes(res.zipBytes?.length || 0) : '';
  if (target === 'apple') {
    if (device === 'ios') {
      const lead = state.pairPrimary
        ? '<p class="save-lead">「保存到相册」存进去如果是一张照片加一段视频，用下面 3 步。</p>'
        : '';
      const note = state.pairPrimary
        ? '看不到「存储到照片」时，把 ZIP 传到 Mac 用「照片」导入。'
        : '网页不能直接写 iPhone 相册，所以要经「文件」中转；看不到「存储到照片」时，把 ZIP 传到 Mac 用「照片」导入。';
      return `<h3>${state.pairPrimary ? '备用：存进「文件」再导入' : 'iPhone / iPad 保存步骤'}</h3>
${lead}<ol class="save-steps">
<li><span class="step-n num">1</span><span>点「保存实况照片包」，在分享面板选「存储到文件」。</span></li>
<li><span class="step-n num">2</span><span>打开「文件」→「下载项」，点一下 ZIP 解压。</span></li>
<li><span class="step-n num">3</span><span>点开解压出来的实况照片，点顶部名称，选「存储到照片」。</span></li>
</ol>
<p class="save-note">${note}</p>`;
    }
    if (device === 'android') {
      return `<h3>Android 设备说明</h3>
<ol class="save-steps">
<li><span class="step-n num">1</span><span>Apple 实况照片（<code>.pvt.zip</code>）是 iOS / Mac「照片」App 的格式，Android 相册不会把它识别成动态照片。</span></li>
<li><span class="step-n num">2</span><span>想在 Android 上用动态照片，请点「再转一个」，把格式切到「Android 动态照片」重新转换。</span></li>
<li><span class="step-n num">3</span><span>只想要静态封面或视频，可在下面「素材文件」里单独下载 JPG 和 MOV。</span></li>
</ol>`;
    }
    return `<h3>电脑（Windows / Mac）保存步骤</h3>
<ol class="save-steps">
<li><span class="step-n num">1</span><span>点「下载实况照片」保存 <code>${esc(res.zipName)}</code>（约 ${zipSize}，桌面浏览器也会自动下载一次）。</span></li>
<li><span class="step-n num">2</span><span>Mac：解压后把整个 <code>.pvt</code> 文件夹拖进「照片」App，或用「文件 → 导入」；不同 macOS 版本识别情况可能不同。</span></li>
<li><span class="step-n num">3</span><span>Windows：解压可查看 JPG、MOV 和 metadata.plist，系统相册不使用 Apple 实况照片格式；要导入请把 ZIP 传到 iPhone 或 Mac。</span></li>
</ol>`;
  }
  if (device === 'android') {
    return `<h3>Android 保存步骤</h3>
<ol class="save-steps">
<li><span class="step-n num">1</span><span>点上方「保存动态照片」，保存 <code>${esc(res.androidName)}</code> 单文件（约 ${res ? humanBytes(res.motionBytes.length) : ''}）。</span></li>
<li><span class="step-n num">2</span><span>到系统「文件 / 下载」确认文件已保存；如果相册没显示，把它移动到 <code>DCIM/Camera</code> 目录。</span></li>
<li><span class="step-n num">3</span><span>用 Google Photos 或系统相册打开，长按照片或点顶部「动态照片」标记播放。</span></li>
</ol>
<p class="save-note">Android 动态照片目前属实验支持：Google Photos / Pixel 是标准读取路径，Samsung Gallery 等品牌相册未做真机验证，不保证全部识别；不识别时可下载封面 JPG 兜底。</p>`;
  }
  if (device === 'ios') {
    return `<h3>iPhone / iPad 说明</h3>
<ol class="save-steps">
<li><span class="step-n num">1</span><span>Android 动态照片是 <code>MP.jpg</code> 单文件，iPhone「照片」不会把它当 Apple 实况照片播放。</span></li>
<li><span class="step-n num">2</span><span>要在 iPhone 上当实况照片用，请点「再转一个」，把格式切回「Apple 实况照片」重新转换。</span></li>
<li><span class="step-n num">3</span><span>当前文件在 iPhone 上只能作为静态图查看或分享。</span></li>
</ol>`;
  }
  return `<h3>电脑（Windows / Mac）说明</h3>
<ol class="save-steps">
<li><span class="step-n num">1</span><span>点「保存动态照片」保存 <code>${esc(res.androidName)}</code>（桌面浏览器也会自动下载一次）。</span></li>
<li><span class="step-n num">2</span><span>传到 Android 手机的「下载」或 <code>DCIM/Camera</code> 目录，再用 Google Photos / 系统相册打开。</span></li>
<li><span class="step-n num">3</span><span>Windows / macOS 自带相册不保证播放动态部分；可用支持 Motion Photo 的工具检查 XMP 与尾部 MP4。</span></li>
</ol>`;
}

function syncGuideTabs() {
  const r = state.result;
  if (!r || !el.guidePanel) return;
  const device = state.guide || deviceKind();
  el.guideTabs.forEach((b) => {
    const on = b.dataset.guide === device;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  el.guidePanel.innerHTML = guideHtml(r.target, device, r);
}

async function handleAppleShare(r) {
  const file = new File([r.zipBytes], r.zipName, { type: 'application/zip' });
  const data = { files: [file], title: 'Apple 实况照片', text: '由 LivePhoto 在本地生成的实况照片包' };
  let canShare = false;
  try { canShare = !!(navigator.canShare && navigator.share && navigator.canShare(data)); } catch { canShare = false; }
  if (!canShare) {
    downloadBlob(r.zipBytes, r.zipName, 'application/zip');
    setSaveStatus('当前浏览器打不开分享面板，已改为下载 .pvt.zip，按下面 3 步导入。', 'ok');
    return;
  }
  resultShareBusy = true;
  setSaveButtonsBusy(true);
  try {
    await navigator.share(data);
    setSaveStatus('已打开分享面板。选「存储到文件」存下 .pvt.zip，再按下面 3 步导入「照片」。', 'ok');
  } catch (e) {
    if (e && e.name === 'AbortError') {
      setSaveStatus('已取消分享，文件还在结果页，可以再点一次或下载到本机。', 'muted');
      return;
    }
    setSaveStatus('系统分享没完成，已改为下载 .pvt.zip。', 'warn');
    downloadBlob(r.zipBytes, r.zipName, 'application/zip');
  } finally {
    resultShareBusy = false;
    setSaveButtonsBusy(false);
    recheckSponsorSheet();
  }
}

// iPhone 主路径：把封面 JPG 和 MOV 两项一起交给系统分享面板，面板里选「存储 2 个项目」。
// 相册是否把两项配成一张实况照片没有真机验证；不支持或失败时回退到 .pvt.zip。
function setSaveButtonsBusy(on) {
  if (el.btnSavePrimary) el.btnSavePrimary.disabled = on;
  if (el.btnSaveFallback) el.btnSaveFallback.disabled = on;
}

// 能否两项分享：用两个 1 字节的占位文件问 canShare，不碰真实结果
function pairShareSupported() {
  try {
    if (!navigator.share || !navigator.canShare) return false;
    return !!navigator.canShare({ files: [
      new File([new Uint8Array(1)], 'probe.JPG', { type: 'image/jpeg' }),
      new File([new Uint8Array(1)], 'probe.MOV', { type: 'video/quicktime' }),
    ] });
  } catch { return false; }
}

// 微信、QQ、抖音等 App 内置浏览器常常没有系统分享面板
function inAppBrowserUA() {
  return /MicroMessenger|QQ\/|Weibo|BytedanceWebview|aweme|GoogleApp|GSA\/|FBAN|FBAV|Instagram|Line\/|AlipayClient|DingTalk/i.test(navigator.userAgent || '');
}

async function handleApplePairShare(r) {
  if (resultShareBusy) return;
  const data = {
    files: [
      new File([r.jpgBytes], `${r.baseName}.JPG`, { type: 'image/jpeg' }),
      new File([r.movBytes], `${r.baseName}.MOV`, { type: 'video/quicktime' }),
    ],
  };
  let canShare = false;
  try { canShare = !!(navigator.canShare && navigator.share && navigator.canShare(data)); } catch { canShare = false; }
  if (!canShare) {
    downloadBlob(r.zipBytes, r.zipName, 'application/zip');
    setSaveStatus('当前浏览器不能把两个文件一起交给系统，已改为下载 .pvt.zip，按下面 3 步导入。', 'warn');
    return;
  }
  resultShareBusy = true;
  setSaveButtonsBusy(true);
  // 提示要在 share() 之前同步写好：分享面板打开后页面进入后台，回来时已经来不及
  setSaveStatus('在分享面板里选「存储 2 个项目」，封面和视频会一起存进相册。', 'ok');
  try {
    await navigator.share(data);
    setSaveStatus('已交给系统。相册里如果是一张照片加一段视频，删掉它们，点「保存实况照片包」再存一次。', 'ok');
  } catch (e) {
    if (e && e.name === 'AbortError') {
      setSaveStatus('已取消。面板里没有「存储 2 个项目」的话，点「保存实况照片包」。', 'muted');
      return;
    }
    setSaveStatus('系统分享没完成，已改为下载 .pvt.zip。', 'warn');
    downloadBlob(r.zipBytes, r.zipName, 'application/zip');
  } finally {
    resultShareBusy = false;
    setSaveButtonsBusy(false);
    recheckSponsorSheet();
  }
}

function onSavePrimary() {
  const r = state.result;
  if (!r) return;
  clearAutoDownloadTimer();
  if (r.target === 'apple' && isIOS()) {
    if (state.pairPrimary) handleApplePairShare(r);
    else handleAppleShare(r);
    return;
  }
  downloadBlob(r.outBytes, r.outName, r.outMime);
  if (r.target === 'android') {
    setSaveStatus(`已开始下载 ${r.androidName}。到系统「下载」里找到它，再用 Google Photos 或系统相册打开。`, 'ok');
  } else if (isAndroidUA()) {
    setSaveStatus('已下载 .pvt.zip。当前是 Android 设备，这个包给 iPhone / Mac 的「照片」用；想在 Android 用动态照片请切到 Android 动态照片重新转换。', 'warn');
  } else {
    setSaveStatus(`已开始下载 ${r.zipName}。解压后按下面电脑步骤导入。`, 'ok');
  }
}

function previewSourceFor(res) {
  if (!res) return null;
  if (res.target === 'android') {
    if (!res.mp4Bytes) return null;
    return { bytes: res.mp4Bytes, mime: 'video/mp4' };
  }
  if (!res.movBytes) return null;
  return { bytes: res.movBytes, mime: 'video/quicktime' };
}

function setPreviewNote(msg) {
  if (!el.previewNote) return;
  el.previewNote.textContent = msg || '';
  el.previewNote.hidden = !msg;
}

// 退出试看：暂停并彻底断开视频源，释放用户点击后才创建的 Blob URL。
const PREVIEW_LOAD_TIMEOUT_MS = 7000;

function failResultPreview(reason) {
  if (!state.resultPreview.active) return;
  const target = state.result ? state.result.target : null;
  stopResultPreview({ keepNote: true });
  setPreviewNote('当前浏览器无法预览这段视频的编码，但文件已经生成，可以正常下载后用系统相册或播放器查看。');
  diagEvent({ type: 'preview-error', target, reason });
}

// 有些浏览器（例如没装 HEVC 解码器的 Chromium）解析完元数据后 0×0 也会报 readyState=4/canplay，但不触发 error。
// 这种情况不能把黑框当成功：尺寸为 0 或 7 秒内没有拿到可显示帧时，恢复封面并给出说明。
function armPreviewWatchdog() {
  if (state.resultPreview.timer) clearTimeout(state.resultPreview.timer);
  state.resultPreview.timer = setTimeout(() => {
    state.resultPreview.timer = 0;
    if (!state.resultPreview.active) return;
    const v = el.rVideo;
    if (!v) return;
    if (v.readyState < 2 || !v.videoWidth || !v.videoHeight) failResultPreview('preview-timeout');
  }, PREVIEW_LOAD_TIMEOUT_MS);
}

function onPreviewProgress() {
  if (!state.resultPreview.active) return;
  const v = el.rVideo;
  if (!v) return;
  if (v.error) { failResultPreview(`video-error-${v.error.code || 'unknown'}`); return; }
  if (v.readyState >= 1 && (!v.videoWidth || !v.videoHeight)) {
    if (v.readyState >= 2) failResultPreview('video-zero-dimensions');
    return;
  }
  if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
    if (state.resultPreview.timer) { clearTimeout(state.resultPreview.timer); state.resultPreview.timer = 0; }
  }
}

function stopResultPreview({ keepNote = false } = {}) {
  if (state.resultPreview.timer) { clearTimeout(state.resultPreview.timer); state.resultPreview.timer = 0; }
  const v = el.rVideo;
  if (state.resultPreview.active && v) {
    try { v.pause(); } catch { /* ignore */ }
  }
  if (v) {
    try { v.removeAttribute('src'); v.removeAttribute('poster'); v.load(); } catch { /* ignore */ }
  }
  if (state.resultPreview.url) {
    try { URL.revokeObjectURL(state.resultPreview.url); } catch { /* ignore */ }
    state.resultPreview.url = '';
  }
  state.resultPreview.active = false;
  if (el.previewBox) el.previewBox.hidden = true;
  if (el.resultCover) el.resultCover.hidden = false;
  if (el.btnPreview) {
    el.btnPreview.textContent = '试看动态画面';
    el.btnPreview.setAttribute('aria-pressed', 'false');
    el.btnPreview.disabled = !state.result;
  }
  if (!keepNote) setPreviewNote('');
}

// 默认只显示封面；只有用户主动点「试看动态画面」才创建视频 Blob URL，不自动播放、不自动解码。
function toggleResultPreview() {
  if (state.resultPreview.active) { stopResultPreview(); return; }
  const res = state.result;
  if (!res) return;
  const src = previewSourceFor(res);
  const v = el.rVideo;
  if (!src || !v) { setPreviewNote('当前结果里没有可预览的视频轨。'); return; }
  stopResultPreview();
  setPreviewNote('');
  const url = URL.createObjectURL(new Blob([src.bytes], { type: src.mime }));
  state.resultPreview.url = url;
  state.resultPreview.active = true;
  v.poster = el.rCover?.currentSrc || el.rCover?.src || '';
  v.muted = true;
  v.defaultMuted = true;
  try { v.setAttribute('muted', ''); } catch { /* ignore */ }
  v.src = url;
  try { v.load(); } catch { /* ignore */ }
  armPreviewWatchdog();
  if (el.resultCover) el.resultCover.hidden = true;
  if (el.previewBox) el.previewBox.hidden = false;
  if (el.btnPreview) {
    el.btnPreview.textContent = '退出试看';
    el.btnPreview.setAttribute('aria-pressed', 'true');
  }
  diagEvent({ type: 'preview-open', target: res.target, mime: src.mime, bytes: src.bytes.length });
}

function showResult(res) {
  stopResultPreview();
  hideSponsorSheet();
  state.result = res;
  revokeResultUrls();
  const jpgUrl = URL.createObjectURL(new Blob([res.jpgBytes], { type: 'image/jpeg' }));
  state.resultUrls.push(jpgUrl);
  el.rCover.alt = '封面预览';
  el.rCover.style.aspectRatio = `${res.coverWidth} / ${res.coverHeight}`;
  el.rCover.src = jpgUrl;
  if (el.btnPreview) {
    el.btnPreview.textContent = '试看动态画面';
    el.btnPreview.setAttribute('aria-pressed', 'false');
    el.btnPreview.disabled = false;
  }
  setPreviewNote('');

  if (res.target === 'android') {
    el.rMeta.textContent = `封面 ${res.coverWidth}×${res.coverHeight} · JPG ${humanBytes(res.jpgBytes.length)} · MP4 ${humanBytes(res.mp4Bytes.length)} · 动态照片 ${humanBytes(res.motionBytes.length)} · 片段 ${res.outDuration.toFixed(2)} 秒`;
  } else {
    el.rMeta.textContent = `封面 ${res.coverWidth}×${res.coverHeight} · JPG ${humanBytes(res.jpgBytes.length)} · MOV ${humanBytes(res.movBytes.length)} · 片段 ${res.outDuration.toFixed(2)} 秒`;
  }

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
  const android = isAndroidUA();
  el.rTitle.textContent = failed ? '转好了，但有检查没通过' : (res.target === 'android' ? 'Android 动态照片转好了' : 'Apple 实况照片转好了');
  const help = document.querySelector('.save-help');
  if (help) help.open = failed > 0;
  el.btnEditTrim.hidden = false;
  state.pairPrimary = false;
  if (el.saveHint) el.saveHint.hidden = true;
  if (res.target === 'android') {
    el.btnSavePrimary.textContent = '保存动态照片';
    el.btnSaveFallback.hidden = true;
    el.rSub.textContent = failed
      ? `有 ${failed} 项自检没通过，先展开下面的明细看看再决定要不要存。`
      : `文件 ${res.androidName}，${humanBytes(res.motionBytes.length)}。下载后按下面 Android 步骤用相册打开；不同品牌支持有差异，属实验支持。`;
    setSaveStatus('', '');
  } else {
    // 两项直存只在 iPhone 上有意义；自检没通过时不给出，避免用户存进一张坏图
    const pair = ios && !failed && pairShareSupported();
    state.pairPrimary = pair;
    if (pair) {
      el.btnSavePrimary.textContent = '保存到相册';
      el.btnSaveFallback.textContent = '保存实况照片包（.pvt.zip）';
      el.btnSaveFallback.hidden = false;
    } else {
      el.btnSavePrimary.textContent = ios ? '保存实况照片包（.pvt.zip）' : '下载实况照片（.pvt.zip）';
      el.btnSaveFallback.textContent = '直接下载 .pvt.zip';
      el.btnSaveFallback.hidden = !ios;
    }
    if (el.saveHint) {
      const hint = ios && !pair && inAppBrowserUA()
        ? '在微信等 App 里打不开系统分享面板：点右上角「⋯」→ 在浏览器打开，再用 Safari 打开本页。'
        : '';
      el.saveHint.textContent = hint;
      el.saveHint.hidden = !hint;
    }
    if (failed) {
      el.rSub.textContent = `有 ${failed} 项自检没通过，先展开下面的明细看看再决定要不要存。`;
    } else if (ios && pair) {
      el.rSub.textContent = '点「保存到相册」，在分享面板里选「存储 2 个项目」，封面和视频会一起交给系统。';
    } else if (ios) {
      el.rSub.textContent = `文件 ${res.zipName}，${humanBytes(res.zipBytes.length)}。先存进「文件」，再按页面下方的 3 步导入「照片」。`;
    } else if (android) {
      el.rSub.textContent = `文件 ${res.zipName}，${humanBytes(res.zipBytes.length)}。当前是 Android 设备，Apple 实况照片不能在 Android 相册原生识别；可在电脑上导入或切到 Android 动态照片重新转换。`;
    } else {
      el.rSub.textContent = `已开始下载 ${res.zipName}，${humanBytes(res.zipBytes.length)}。解压后按下面电脑步骤导入。`;
    }
    setSaveStatus('', '');
  }
  if (el.btnJpg) el.btnJpg.textContent = '单独下载封面 JPG';
  if (el.btnMov) el.btnMov.textContent = res.target === 'android' ? '单独下载 MP4 视频' : '单独下载 MOV 视频';

  // 教程默认按当前设备选，用户点标签可手动切换
  state.guide = deviceKind();
  syncGuideTabs();

  showStage('result');
  alignWorkbench(true);

  // 桌面只自动下载一次；手机等用户点主按钮，避免重复触发下载或打断系统分享手势。
  // 用户在 450ms 内主动点保存时，必须取消自动下载，避免同一文件下载两份。
  clearAutoDownloadTimer();
  if (!ios && !android) {
    state.autoDownloadTimer = setTimeout(() => {
      state.autoDownloadTimer = 0;
      if (state.result === res) downloadBlob(res.outBytes, res.outName, res.outMime);
    }, 450);
  }
  if (!failed) maybeShowSponsorSheet('single');
}

function resetToPick() {
  // 单文件转换在跑时不允许中途切走；批量可以随时「换一批」，旧任务靠 token 作废、转换队列串行收尾
  if (state.converting) return;
  state.batchToken++;
  state.batchRunning = false;
  el.btnBatchReset.textContent = '换一批';
  el.btnBatchReset.disabled = false;
  stopTrickle();
  cleanupBatch();
  cleanupFile();
  hideSponsorSheet();
  syncTargetUI();
  el.fileInput.value = '';
  showStage('pick');
  alignWorkbench(true);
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

// ---------- 赞赏码：首页作者区直接展示；点击可放大；转换成功后在结果区下方出现一次轻提示 ----------

const SPONSOR_KEY = 'lp-sponsor-auto-v3';
const SPONSOR_DELAY_MS = 1600;
let sponsorAutoTimer = 0;
let sponsorPending = false;

function sponsorSeen() {
  try { return sessionStorage.getItem(SPONSOR_KEY) === '1'; } catch { return false; }
}
function markSponsorSeen() {
  try { sessionStorage.setItem(SPONSOR_KEY, '1'); } catch { /* ignore */ }
}
function sponsorStageName() {
  const active = el.workbench?.querySelector('.stage.active');
  return active?.dataset.stage || '';
}
function sponsorStageReady() {
  const name = sponsorStageName();
  return name === 'result' || name === 'batch';
}
function placeSponsorSheet(stageName) {
  if (!el.sponsorSheet) return;
  const slot = stageName === 'batch' ? el.batchSponsorSlot : el.resultSponsorSlot;
  if (slot && el.sponsorSheet.parentElement !== slot) slot.appendChild(el.sponsorSheet);
}
function clearSponsorTimer() {
  if (sponsorAutoTimer) { clearTimeout(sponsorAutoTimer); sponsorAutoTimer = 0; }
}

// 隐藏/重置只取消本次提示，不写「已展示」标记；手动开关赞赏码不会影响结果阶段的那一次提示。
function hideSponsorSheet() {
  clearSponsorTimer();
  sponsorPending = false;
  if (!el.sponsorSheet) return;
  el.sponsorSheet.hidden = true;
  el.sponsorSheet.classList.remove('show');
}

function showSponsorSheet(focus = false) {
  if (!el.sponsorSheet) return;
  const stageName = sponsorStageName();
  if (stageName === 'result' || stageName === 'batch') placeSponsorSheet(stageName);
  clearSponsorTimer();
  sponsorPending = false;
  el.sponsorSheet.hidden = false;
  requestAnimationFrame(() => el.sponsorSheet?.classList.add('show'));
  markSponsorSeen();
  if (focus) el.sponsorSheetClose?.focus();
}

function scheduleSponsorAuto(delay = SPONSOR_DELAY_MS) {
  if (!el.sponsorSheet || !sponsorPending || sponsorSeen()) return;
  clearSponsorTimer();
  sponsorAutoTimer = setTimeout(() => {
    sponsorAutoTimer = 0;
    if (!sponsorPending || sponsorSeen()) return;
    if (!sponsorStageReady()) { sponsorPending = false; return; }
    if (document.hidden || resultShareBusy || (el.qrDialog && el.qrDialog.open)) {
      // 页面在后台、系统分享进行中或赞赏码弹窗打开时先不打扰，条件解除后由事件或下一次检查显示。
      scheduleSponsorAuto(900);
      return;
    }
    showSponsorSheet(false);
  }, Math.max(0, delay));
}

function maybeShowSponsorSheet() {
  if (!el.sponsorSheet || sponsorSeen() || sponsorPending) return;
  if (!sponsorStageReady()) return;
  sponsorPending = true;
  scheduleSponsorAuto(SPONSOR_DELAY_MS);
}

// 后台切回、分享结束、二维码弹窗关闭后重新检查；被阻塞时不会丢掉这次提示。
function recheckSponsorSheet() {
  if (!el.sponsorSheet || !sponsorPending || sponsorSeen()) return;
  if (!sponsorStageReady()) { sponsorPending = false; clearSponsorTimer(); return; }
  if (document.hidden || resultShareBusy || (el.qrDialog && el.qrDialog.open) || (el.privacyDialog && el.privacyDialog.open)) return;
  scheduleSponsorAuto(0);
}

function initGuides() {
  el.guideTabs.forEach((b) => {
    b.addEventListener('click', () => {
      state.guide = b.dataset.guide;
      syncGuideTabs();
    });
  });
}

function initSponsor() {
  const dialog = el.qrDialog;
  const openDialog = (trigger) => {
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    document.documentElement.classList.add('qr-open');
    el.qrDialogClose?.focus();
    if (trigger) dialog._returnFocus = trigger;
  };
  const closeDialog = () => {
    if (!dialog) return;
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else dialog.removeAttribute('open');
    document.documentElement.classList.remove('qr-open');
    if (dialog._returnFocus && typeof dialog._returnFocus.focus === 'function') dialog._returnFocus.focus();
    recheckSponsorSheet();
  };
  $$('[data-open-qr]').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    openDialog(b);
  }));
  // 非选片阶段 #support 不可见，导航「赞赏」直接打开赞赏码弹窗
  el.navSponsor?.addEventListener('click', (e) => {
    const stage = el.workbench?.dataset.stage;
    if (stage && stage !== 'pick') {
      e.preventDefault();
      openDialog(el.navSponsor);
    }
  });
  if (dialog) {
    dialog.addEventListener('click', (e) => { if (e.target === dialog) closeDialog(); });
    dialog.addEventListener('close', () => {
      document.documentElement.classList.remove('qr-open');
      recheckSponsorSheet();
    });
  }
  el.qrDialogClose?.addEventListener('click', closeDialog);
  el.sponsorSheetClose?.addEventListener('click', hideSponsorSheet);
  el.sponsorSheetLater?.addEventListener('click', hideSponsorSheet);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && el.sponsorSheet && !el.sponsorSheet.hidden) hideSponsorSheet();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) recheckSponsorSheet();
  });
  const markBroken = () => {
    if (el.sponsorSheetQr) el.sponsorSheetQr.hidden = true;
    const fb = $('#sponsorSheetFallback');
    if (fb) fb.hidden = false;
    if (dialog) {
      const img = dialog.querySelector('.qr-dialog-img');
      if (img) img.hidden = true;
      const dq = dialog.querySelector('.qr-dialog-quote');
      if (dq) dq.textContent = '赞赏码图片没加载出来，刷新页面再试。';
    }
  };
  [el.sponsorSheetQr, dialog?.querySelector('.qr-dialog-img')].filter(Boolean).forEach((img) => {
    img.addEventListener('error', markBroken);
    if (img.complete && img.naturalWidth === 0) markBroken();
  });
}

// ---------- 隐私说明弹窗 ----------

function restorePrivacyFocus() {
  const dialog = el.privacyDialog;
  const back = dialog && dialog._returnFocus;
  if (dialog) dialog._returnFocus = null;
  if (back && typeof back.focus === 'function') back.focus();
}

function openPrivacyDialog(trigger) {
  const dialog = el.privacyDialog;
  if (!dialog) return;
  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
  dialog._returnFocus = trigger || null;
  el.privacyDialogClose?.focus();
}

function closePrivacyDialog() {
  const dialog = el.privacyDialog;
  if (!dialog) return;
  if (typeof dialog.close === 'function' && dialog.open) dialog.close();
  else dialog.removeAttribute('open');
  restorePrivacyFocus();
}

function initPrivacy() {
  const dialog = el.privacyDialog;
  if (!dialog) return;
  $$('[data-open-privacy]').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    openPrivacyDialog(b);
  }));
  el.privacyDialogClose?.addEventListener('click', closePrivacyDialog);
  dialog.addEventListener('click', (e) => { if (e.target === dialog) closePrivacyDialog(); });
  dialog.addEventListener('close', restorePrivacyFocus);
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
el.drop.addEventListener('keydown', (e) => {
  if (e.target !== el.drop) return;
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  el.fileInput.click();
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());
window.addEventListener('beforeunload', (e) => {
  if (!state.converting && !state.batchRunning) return;
  e.preventDefault();
  e.returnValue = '';
});

el.btnErrorBack.addEventListener('click', resetToPick);
el.btnReset.addEventListener('click', resetToPick);
el.btnAgain.addEventListener('click', resetToPick);
el.btnBatchReset.addEventListener('click', resetToPick);
el.btnEditTrim.addEventListener('click', () => {
  if (state.converting || !state.analysis) return;
  stopResultPreview();
  hideSponsorSheet();
  state.autoDone = false;
  state.autoPending = false;
  if (el.stripEmpty) el.stripEmpty.textContent = '点封面可换帧，拖动滑块或时间轴选段';
  el.btnEditTrim.hidden = true;
  showStage('trim');
  if (state.coverFrames.length) {
    state.coverIndex = Math.max(0, Math.min(state.coverIndex, state.coverFrames.length - 1));
    setCoverHeroPreview(state.coverFrames[state.coverIndex].thumb, state.coverAuto);
    renderCoverCandidates();
    updateStripCover();
    el.coverHint.textContent = state.coverAuto ? '自动挑了最清晰的一帧，点别的可以换' : '已手动选帧';
  }
  alignWorkbench(true);
  updateEngineHint();
  scheduleTimeline();
});
el.btnBackTrim.addEventListener('click', () => {
  if (!state.converting) {
    showStage('trim');
    alignWorkbench(true);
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

el.btnPreview?.addEventListener('click', toggleResultPreview);
for (const evt of ['loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough']) el.rVideo?.addEventListener(evt, onPreviewProgress);
el.rVideo?.addEventListener('error', () => failResultPreview('video-error-event'));
el.btnSavePrimary?.addEventListener('click', onSavePrimary);
el.btnSaveFallback?.addEventListener('click', () => {
  const r = state.result;
  if (!r || r.target !== 'apple') return;
  clearAutoDownloadTimer();
  if (state.pairPrimary) {
    handleAppleShare(r);
    return;
  }
  downloadBlob(r.zipBytes, r.zipName, 'application/zip');
  setSaveStatus('已开始下载 .pvt.zip，按下面 3 步导入。', 'ok');
});
el.btnZip?.addEventListener('click', () => {
  const r = state.result;
  if (!r) return;
  clearAutoDownloadTimer();
  downloadBlob(r.outBytes, r.outName, r.outMime);
});
el.btnJpg?.addEventListener('click', () => {
  const r = state.result;
  if (r) downloadBlob(r.jpgBytes, r.target === 'android' ? r.baseName + '_cover.jpg' : r.baseName + '.JPG', 'image/jpeg');
});
el.btnMov?.addEventListener('click', () => {
  const r = state.result;
  if (!r) return;
  if (r.target === 'android') downloadBlob(r.mp4Bytes, r.baseName + '.mp4', 'video/mp4');
  else downloadBlob(r.movBytes, r.baseName + '.MOV', 'video/quicktime');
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
    if (hash === '#top') {
      e.preventDefault();
      try { history.replaceState(null, '', location.pathname + location.search); } catch { /* ignore */ }
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      try { window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); } catch { window.scrollTo(0, 0); }
      return;
    }
    const id = String(hash || '').replace(/^#/, '');
    const node = id ? document.getElementById(id) : null;
    if (!node) return;
    e.preventDefault();
    // 不在地址栏留下 #hash，避免下次打开页面时浏览器自动滚到折叠区
    try { history.replaceState(null, '', location.pathname + location.search); } catch { /* ignore */ }
    if (node.tagName === 'DETAILS') openFoldAnchor(hash, true);
    else {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      try { node.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); } catch { /* ignore */ }
    }
  });
});

// 页内只改地址栏 hash（已经在首页时把地址改成 #privacy）不会重新加载，启动时的处理不会重跑，所以单独挂 hashchange
function initHashPrivacy() {
  window.addEventListener('hashchange', () => {
    if (location.hash !== '#privacy') return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch { /* ignore */ }
    openPrivacyDialog(null);
  });
}

function bootLocation() {
  let opened = false;
  try {
    const params = new URLSearchParams(location.search);
    const to = params.get('to');
    if (to && !location.hash) {
      const node = document.getElementById(to);
      if (node && node.tagName === 'DETAILS') {
        try { history.replaceState(null, '', location.pathname); } catch { /* ignore */ }
        requestAnimationFrame(() => openFoldAnchor('#' + to, false));
        opened = true;
      } else if (to === 'privacy') {
        try { history.replaceState(null, '', location.pathname); } catch { /* ignore */ }
        openPrivacyDialog(null);
        opened = true;
      }
    }
  } catch { /* ignore */ }
  // 旧链接留下的 #howto / #privacy 等地址直接清掉，不自动往下滚；#privacy 改成打开弹窗
  if (location.hash) {
    const wantPrivacy = location.hash === '#privacy';
    try { history.replaceState(null, '', location.pathname + location.search); } catch { /* ignore */ }
    if (wantPrivacy) openPrivacyDialog(null);
  }
  if (!opened) {
    requestAnimationFrame(() => {
      if (window.scrollY !== 0) window.scrollTo(0, 0);
    });
  }
}

// 导航：固定定位。顶部比工作台宽，往下滑时向内收窄到与工作台完全同宽，
// 进入 36px、退出 14px 加滞回；只切一次状态，避免停在阈值附近来回抖动。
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
window.addEventListener('resize', onScroll, { passive: true });
syncNavState();

window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    try { window.scrollTo(0, 0); } catch { /* ignore */ }
    syncNavState();
  }
});

window.addEventListener('pagehide', () => {
  stopTrickle();
  cleanupFile();
  cleanupBatch();
});

// ---------- PWA：安装提示、离线状态、更新提示与 Service Worker ----------

function initPWA() {
  const syncOnline = () => {
    if (el.offlineBar) el.offlineBar.hidden = navigator.onLine;
  };
  window.addEventListener('online', syncOnline);
  window.addEventListener('offline', syncOnline);
  syncOnline();

  // 按设备给出安装说明；只有浏览器真的派发 beforeinstallprompt 时才显示安装按钮
  if (el.installInApp) {
    el.installInApp.hidden = !isInAppBrowser();
    el.installInApp.textContent = isInAppBrowser() ? '当前是内置浏览器（微信 / 抖音等），请点右上角菜单选「在浏览器打开」。' : '';
  }
  if (el.installHint) {
    if (isInAppBrowser()) {
      el.installHint.textContent = '用系统浏览器打开后：iPhone Safari 分享 → 「添加到主屏幕」；Android Chrome 菜单 ⋮ → 「安装应用」或「添加到主屏幕」。';
    } else if (isIOS()) {
      el.installHint.textContent = '添加到主屏幕：Safari 底部分享按钮 → 「添加到主屏幕」。';
    } else if (isAndroidUA()) {
      el.installHint.textContent = '安装 / 添加到主屏幕：Chrome 菜单 ⋮ → 「安装应用」或「添加到主屏幕」；其他浏览器看菜单里有没有同类入口。';
    } else {
      el.installHint.textContent = '电脑端：浏览器地址栏或菜单里的「安装」可把 LivePhoto 装成桌面应用；不安装也能直接用。';
    }
  }
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (el.btnInstall) el.btnInstall.hidden = false;
  });
  el.btnInstall?.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    el.btnInstall.hidden = true;
    try {
      promptEvent.prompt();
      await promptEvent.userChoice;
    } catch { /* 用户关掉安装提示就算了 */ }
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    if (el.btnInstall) el.btnInstall.hidden = true;
  });

  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  const hadController = !!navigator.serviceWorker.controller;
  let waitingWorker = null;
  let reloading = false;

  const showUpdate = (worker) => {
    waitingWorker = worker;
    if (el.updateBar) el.updateBar.hidden = false;
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) location.reload();
  });
  el.btnReloadUpdate?.addEventListener('click', () => {
    reloading = true;
    if (waitingWorker && typeof waitingWorker.postMessage === 'function') waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    else location.reload();
  });

  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      if (reg.waiting && hadController) showUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const sw = reg.installing;
        if (!sw) return;
        sw.addEventListener('statechange', () => {
          if (sw.state === 'installed' && navigator.serviceWorker.controller) showUpdate(sw);
        });
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
      const timer = setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
      window.addEventListener('pagehide', () => clearInterval(timer), { once: true });
    } catch { /* 不支持或被禁用时，在线转换主流程仍可用 */ }
  });
}

// 启动
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
initFolds();
initSponsor();
initPrivacy();
initHashPrivacy();
initGuides();
initTarget();
initPWA();
initShare(el.btnShare, el.toast);
initShare(el.btnShareResult, el.toast);
bootLocation();
refreshEngineCacheUI();
document.documentElement.classList.add('ready');