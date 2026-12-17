import { initShare } from './share.js';

const C = {
  paper: '#F2F5FA',
  paper2: '#E8EEF7',
  card: '#FBFCFE',
  ink: '#111A2A',
  ink2: '#5B6B82',
  ink3: '#3A4A60',
  line: '#D8E2EF',
  accent: '#2563D9',
  accent2: '#1C4FB8',
  accentInk: '#17429B',
  accentPale: '#E7EFFC',
  red: '#B5413A',
};

const FONT_SERIF = '"Source Serif 4", "Noto Serif SC", "Songti SC", "SimSun", Georgia, serif';
const FONT_SANS = '"Source Sans 3", "Noto Sans SC", -apple-system, "Segoe UI", sans-serif';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

function setup(canvas, bg = C.paper) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = 'alphabetic';
  return ctx;
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function setFont(ctx, size, weight = 600, family = FONT_SANS) {
  ctx.font = `${weight} ${size}px ${family}`;
}

function text(ctx, str, x, y, opts = {}) {
  const { size = 28, weight = 600, family = FONT_SANS, color = C.ink, align = 'left' } = opts;
  setFont(ctx, size, weight, family);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

function wrapLines(ctx, str, maxWidth) {
  const lines = [];
  const noStart = '，。！？；：、）》」』”’·%.,!?;:';
  let line = '';
  for (const ch of str) {
    if (ch === '\n') {
      lines.push(line);
      line = '';
      continue;
    }
    if (line && ctx.measureText(line + ch).width > maxWidth) {
      if (noStart.includes(ch)) {
        lines.push(line + ch);
        line = '';
      } else {
        lines.push(line);
        line = ch;
      }
    } else {
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function block(ctx, str, x, y, opts = {}) {
  const { size = 26, weight = 500, family = FONT_SANS, color = C.ink2, align = 'left', maxWidth = 800, lineHeight = Math.round(size * 1.5) } = opts;
  setFont(ctx, size, weight, family);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  const lines = wrapLines(ctx, str, maxWidth);
  lines.forEach((line, i) => ctx.fillText(line, x, y + i * lineHeight));
  return y + (lines.length - 1) * lineHeight;
}

function pill(ctx, x, y, str, opts = {}) {
  const { align = 'left', size = 23, padX = 22, height = 54, bg = C.accentPale, color = C.accentInk, border = 'rgba(37,99,217,0.22)' } = opts;
  setFont(ctx, size, 700, FONT_SANS);
  const width = Math.ceil(ctx.measureText(str).width) + padX * 2;
  const left = align === 'right' ? x - width : x;
  ctx.fillStyle = bg;
  roundRect(ctx, left, y, width, height, height / 2);
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, left + width / 2, y + height / 2 + 1);
  ctx.textBaseline = 'alphabetic';
  return width;
}

function drawBrand(ctx, x, y, logo, scale = 1) {
  const size = 54 * scale;
  if (logo) {
    ctx.drawImage(logo, x, y, size, size);
  } else {
    ctx.fillStyle = C.accentPale;
    roundRect(ctx, x, y, size, size, 13 * scale);
    ctx.fill();
    text(ctx, 'L', x + size / 2, y + size * 0.72, { size: 34 * scale, weight: 800, family: FONT_SERIF, color: C.accentInk, align: 'center' });
  }
  text(ctx, 'LivePhoto', x + size + 14 * scale, y + size * 0.7, { size: 38 * scale, weight: 800, family: FONT_SERIF, color: C.ink });
}

// 统一的细线分隔，海报只用横线、留白和字号层级，不用胶囊标签和营销卡片。
function rule(ctx, x1, y, x2, color = C.line, width = 2) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
}

function drawIntro(canvas, logo) {
  const ctx = setup(canvas);
  const W = canvas.width;
  const M = 100;

  drawBrand(ctx, M, 78, logo, 1.06);
  text(ctx, '视频转实况照片', W - M, 122, { size: 25, weight: 500, color: C.ink2, align: 'right' });
  rule(ctx, M, 194, W - M);

  text(ctx, '视频转', M, 404, { size: 128, weight: 800, family: FONT_SERIF, color: C.ink });
  setFont(ctx, 128, 800, FONT_SERIF);
  const firstW = ctx.measureText('视频转').width;
  text(ctx, '实况照片', M + firstW + 4, 404, { size: 128, weight: 800, family: FONT_SERIF, color: C.accent2 });
  rule(ctx, M, 486, W - M);

  const colW = (W - M * 2) / 3;
  const items = [
    { no: '01', title: '选平台与视频', lines: ['先选 iPhone 或 Android，', '再选 MP4 / MOV；可以一次选多个。'] },
    { no: '02', title: '自动转换', lines: ['自动留 3 秒、挑最清楚的封面；', '音视频码流不重新编码。'] },
    { no: '03', title: '保存到手机', lines: ['按结果页步骤保存。', 'iPhone 用 .pvt.zip，Android 用 MP.jpg（实验）。'] },
  ];
  items.forEach((item, i) => {
    const x = M + i * colW;
    if (i > 0) {
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 26, 570);
      ctx.lineTo(x - 26, 792);
      ctx.stroke();
    }
    text(ctx, item.no, x, 610, { size: 24, weight: 700, color: C.accent2 });
    text(ctx, item.title, x, 682, { size: 44, weight: 800, family: FONT_SERIF, color: C.ink });
    item.lines.forEach((line, j) => text(ctx, line, x, 742 + j * 36, { size: 24, weight: 500, color: C.ink2 }));
  });

  rule(ctx, M, 858, W - M);
  text(ctx, '免费使用 · 免登录 · 无广告 · 本地处理', M, 938, { size: 31, weight: 700, color: C.accentInk });
  text(ctx, '视频文件只在浏览器本地处理，不上传转换服务器。', M, 992, { size: 25, weight: 500, color: C.ink2 });

  rule(ctx, M, 1052, W - M);
  text(ctx, 'LivePhoto · sysyqy', M, 1124, { size: 31, weight: 800, family: FONT_SERIF, color: C.ink });
  text(ctx, 'sysyqy.github.io/livephoto', W - M, 1124, { size: 24, weight: 500, color: C.ink2, align: 'right' });
}

function drawSteps(canvas, logo) {
  const ctx = setup(canvas);
  const W = canvas.width;
  const M = 80;

  drawBrand(ctx, M, 66, logo, 1);
  text(ctx, '使用步骤', W - M, 104, { size: 24, weight: 600, color: C.accentInk, align: 'right' });
  rule(ctx, M, 168, W - M);

  text(ctx, '视频怎么变成', M, 316, { size: 88, weight: 800, family: FONT_SERIF, color: C.ink });
  text(ctx, '实况照片？', M, 422, { size: 88, weight: 800, family: FONT_SERIF, color: C.accent2 });
  text(ctx, '选一段 MP4 / MOV，剩下的交给页面。', M + 2, 494, { size: 28, weight: 500, color: C.ink2 });
  rule(ctx, M, 552, W - M);

  const steps = [
    { no: '01', title: '选择平台与视频', body: '先选 iPhone 或 Android，再点「选择视频」；MP4 / MOV 可以一次选多个，也可以直接拖进去。' },
    { no: '02', title: '自动转换', body: '页面自动留 3 秒、挑最清楚的封面；音视频码流不重新编码。想改片段或封面，点「调整片段 / 封面」。' },
    { no: '03', title: '按设备提示保存', body: 'iPhone：系统分享或下载 .pvt.zip，再按页面步骤导入「照片」。Android：保存 MP.jpg（实验支持）。' },
  ];
  let y = 552;
  steps.forEach((item) => {
    y += 42;
    text(ctx, item.no, M, y + 102, { size: 64, weight: 800, family: FONT_SERIF, color: C.accent2 });
    text(ctx, item.title, M + 176, y + 58, { size: 44, weight: 800, family: FONT_SERIF, color: C.ink });
    const last = block(ctx, item.body, M + 176, y + 112, { size: 25, weight: 500, color: C.ink2, maxWidth: W - M * 2 - 176, lineHeight: 38 });
    y = last + 36;
    rule(ctx, M, y, W - M);
  });

  // 边界说明用左侧细线，不做圆角卡片。
  const noteY = y + 44;
  ctx.fillStyle = C.accent2;
  ctx.fillRect(M, noteY, 4, 104);
  text(ctx, '说明', M + 24, noteY + 30, { size: 24, weight: 700, color: C.ink });
  text(ctx, '网页不能直接写入 iPhone「照片」App；系统分享面板只负责交付文件。', M + 24, noteY + 68, { size: 22, weight: 500, color: C.ink2 });
  text(ctx, 'Android 动态照片属实验支持，不同品牌相册是否识别未做真机验证。', M + 24, noteY + 102, { size: 22, weight: 500, color: C.ink2 });

  rule(ctx, M, 1502, W - M);
  text(ctx, 'LivePhoto · sysyqy', M, 1558, { size: 30, weight: 800, family: FONT_SERIF, color: C.ink });
  text(ctx, 'sysyqy.github.io/livephoto', W - M, 1558, { size: 22, weight: 500, color: C.ink2, align: 'right' });
}

function drawPrivacy(canvas, logo) {
  const ctx = setup(canvas);
  const W = canvas.width;
  const M = 72;

  drawBrand(ctx, M, 64, logo, 0.95);
  text(ctx, '隐私与技术说明', W - M, 102, { size: 22, weight: 600, color: C.ink2, align: 'right' });
  rule(ctx, M, 156, W - M);

  text(ctx, '视频文件只在', M, 300, { size: 80, weight: 800, family: FONT_SERIF, color: C.ink });
  text(ctx, '浏览器里处理', M, 398, { size: 80, weight: 800, family: FONT_SERIF, color: C.accent2 });
  text(ctx, '不上传到转换服务器，也不需要登录。', M + 2, 474, { size: 28, weight: 500, color: C.ink2 });
  rule(ctx, M, 528, W - M);

  const rows = [
    { no: '01', title: '只在本地处理', desc: '视频、封面、EXIF、GPS 和转换结果都在浏览器内存里流转，关掉页面即销毁。' },
    { no: '02', title: '码流不重新编码', desc: '只重封装容器；视频轨和音频轨分别做 SHA-256，与源片段逐字节比对。' },
    { no: '03', title: '元数据不编造', desc: '拍摄时间、GPS、厂商和机型只在源文件确实包含时按映射写入，没有就留空。' },
  ];
  let y = 528;
  rows.forEach((row) => {
    y += 40;
    text(ctx, row.no, M, y + 48, { size: 24, weight: 700, color: C.accent2 });
    text(ctx, row.title, M + 72, y + 46, { size: 38, weight: 800, family: FONT_SERIF, color: C.ink });
    const last = block(ctx, row.desc, M + 72, y + 94, { size: 24, weight: 500, color: C.ink2, maxWidth: W - M * 2 - 72, lineHeight: 36 });
    y = last + 28;
    rule(ctx, M, y, W - M);
  });

  const noteY = y + 38;
  ctx.fillStyle = C.accent2;
  ctx.fillRect(M, noteY, 4, 134);
  text(ctx, '“无损”的边界', M + 24, noteY + 30, { size: 24, weight: 700, color: C.ink });
  text(ctx, '只指音视频压缩码流不重新编码；容器、元数据轨和封面 JPEG 会重新生成，', M + 24, noteY + 68, { size: 22, weight: 500, color: C.ink2 });
  text(ctx, '不承诺整文件无损。iPhone 端不能直接写入「照片」App，需经 .pvt.zip 中转。', M + 24, noteY + 102, { size: 22, weight: 500, color: C.ink2 });

  rule(ctx, M, 1214, W - M);
  text(ctx, 'LivePhoto · sysyqy', M, 1276, { size: 30, weight: 800, family: FONT_SERIF, color: C.ink });
  text(ctx, 'sysyqy.github.io/livephoto', W - M, 1276, { size: 22, weight: 500, color: C.ink2, align: 'right' });
}

function formatBeijing(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}`;
}

function drawMilestone(canvas, logo, state) {
  const ctx = setup(canvas);
  const W = canvas.width;
  const M = 72;
  const snapshot = !!(state && state.data && state.data.mode === 'snapshot');
  const failedState = !!(state && state.error);

  drawBrand(ctx, M, 64, logo, 0.95);
  text(ctx, failedState ? '读取失败' : (snapshot ? 'GitHub 公开快照' : 'GitHub 公开数据'), W - M, 102, { size: 22, weight: 600, color: failedState ? C.red : C.ink2, align: 'right' });
  rule(ctx, M, 156, W - M);

  text(ctx, '里程碑', M, 240, { size: 26, weight: 700, color: C.accentInk });
  text(ctx, 'LivePhoto 里程碑', M, 348, { size: 76, weight: 800, family: FONT_SERIF, color: C.ink });
  text(ctx, failedState ? '实时接口与部署快照都未读取成功' : (snapshot ? '部署时从 GitHub API 读取的真实数据' : '来自 GitHub 公开接口的真实数据'), M + 2, 414, { size: 26, weight: 500, color: C.ink2 });
  rule(ctx, M, 470, W - M);

  if (state && state.data) {
    const { stars, forks, watchers, readAt, pushedAt } = state.data;
    const cols = [
      { value: stars, label: 'GitHub Stars' },
      { value: forks, label: 'Forks' },
      { value: watchers, label: 'Watchers' },
    ];
    const centers = [220, 528, 836];
    cols.forEach((col, i) => {
      text(ctx, String(col.value), centers[i], 630, { size: 104, weight: 800, family: FONT_SERIF, color: C.accent2, align: 'center' });
      text(ctx, col.label, centers[i], 688, { size: 24, weight: 600, color: C.ink2, align: 'center' });
      if (i > 0) {
        ctx.strokeStyle = C.line;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(M + i * 312, 520);
        ctx.lineTo(M + i * 312, 706);
        ctx.stroke();
      }
    });

    rule(ctx, M, 748, W - M);
    text(ctx, snapshot ? '数据口径与快照说明' : '数据口径与边界', M, 816, { size: 26, weight: 800, family: FONT_SERIF, color: C.ink });
    text(ctx, '来源：GitHub REST API · repos/sysyqy/livephoto', M, 868, { size: 23, weight: 500, color: C.ink2 });
    text(ctx, `${snapshot ? '快照读取' : '读取时间'}：${readAt}（UTC+8）`, M, 914, { size: 23, weight: 500, color: C.ink2 });
    text(ctx, `最近推送：${pushedAt}（UTC+8）`, M, 960, { size: 23, weight: 500, color: C.ink2 });
    text(ctx, '本站不收集访问量和生成次数，不展示这两类数字。', M, 1006, { size: 23, weight: 500, color: C.ink3 });
    if (snapshot) {
      text(ctx, '当前为部署时保存的真实快照；点「刷新数据」可重新尝试实时接口。', M, 1050, { size: 21, weight: 600, color: C.accentInk });
    }
  } else {
    const failed = state && state.error;
    rule(ctx, M, 620, W - M);
    text(ctx, failed ? '接口读取失败' : '正在读取数据…', W / 2, 760, { size: 44, weight: 800, family: FONT_SERIF, color: failed ? C.red : C.ink3, align: 'center' });
    text(ctx, failed ? '没有拿到真实接口数据，这张海报不显示任何统计数字。' : '正在请求 GitHub 公开仓库 API', W / 2, 824, { size: 25, weight: 500, color: C.ink2, align: 'center' });
    text(ctx, failed ? '可以点击「刷新数据」重试。' : '请稍候，读取完成后会自动绘制。', W / 2, 872, { size: 23, weight: 500, color: C.ink2, align: 'center' });
    rule(ctx, M, 960, W - M);
  }

  rule(ctx, M, 1180, W - M);
  text(ctx, 'LivePhoto · sysyqy', M, 1242, { size: 32, weight: 800, family: FONT_SERIF, color: C.ink });
  text(ctx, 'sysyqy.github.io/livephoto', W - M, 1242, { size: 22, weight: 500, color: C.ink2, align: 'right' });
  text(ctx, '只展示真实公开数据 · 不写估算值', M, 1290, { size: 22, weight: 600, color: C.accentInk });
}

function loadLogo() {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = 'assets/logo.svg';
  });
}

async function loadFonts() {
  if (!document.fonts) return;
  try { await document.fonts.ready; } catch {}
  const sample = '视频转实况照片 使用步骤 隐私与技术说明 里程碑 LivePhoto sysyqy 0123456789';
  const specs = [
    '800 120px "Source Serif 4"',
    '800 120px "Noto Serif SC"',
    '600 40px "Source Sans 3"',
    '600 40px "Noto Sans SC"',
  ];
  await Promise.all(specs.map((spec) => document.fonts.load(spec, sample).catch(() => {})));
}

function initQrDialog() {
  const dialog = $('#qrDialog');
  if (!dialog) return;
  const closeBtn = $('#qrDialogClose');
  const close = () => {
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else dialog.removeAttribute('open');
    document.documentElement.classList.remove('qr-open');
  };
  $$('[data-open-qr]').forEach((btn) => btn.addEventListener('click', (e) => {
    e.preventDefault();
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    document.documentElement.classList.add('qr-open');
    closeBtn?.focus();
  }));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  dialog.addEventListener('close', () => document.documentElement.classList.remove('qr-open'));
  closeBtn?.addEventListener('click', close);
}

function initNav() {
  let scrolled = window.scrollY > 36;
  document.documentElement.classList.toggle('is-scrolled', scrolled);
  window.addEventListener('scroll', () => {
    const next = window.scrollY > 36;
    if (next !== scrolled) {
      scrolled = next;
      document.documentElement.classList.toggle('is-scrolled', next);
    }
  }, { passive: true });
}

function showToast(msg) {
  const toast = $('#toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 2400);
}

async function downloadCanvas(canvas, filename) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) {
    showToast('PNG 生成失败，请刷新页面重试');
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  showToast('PNG 已生成，开始下载');
}

const FILES = {
  intro: 'LivePhoto-intro-4x3.png',
  steps: 'LivePhoto-steps-3x4.png',
  privacy: 'LivePhoto-privacy-4x5.png',
  milestone: 'LivePhoto-milestone-4x5.png',
};

const MILESTONE_CACHE_KEY = 'livephoto-milestone-live-v1';
const MILESTONE_CACHE_TTL = 5 * 60 * 1000;

async function boot() {
  initNav();
  initQrDialog();
  initShare($('#btnShare'), $('#toast'), {
    title: '海报与素材 · LivePhoto',
    text: 'LivePhoto 的宣传海报和素材页。',
    copiedMsg: '素材页链接和介绍已复制',
  });

  const logo = await loadLogo();
  await loadFonts();

  const canvases = {
    intro: $('#posterIntro'),
    steps: $('#posterSteps'),
    privacy: $('#posterPrivacy'),
    milestone: $('#posterMilestone'),
  };
  if (!canvases.intro || !canvases.steps || !canvases.privacy || !canvases.milestone) return;

  drawIntro(canvases.intro, logo);
  drawSteps(canvases.steps, logo);
  drawPrivacy(canvases.privacy, logo);
  drawMilestone(canvases.milestone, logo, { loading: true });

  $$('[data-download]').forEach((btn) => btn.addEventListener('click', async () => {
    const key = btn.dataset.download;
    if (!canvases[key]) return;
    await downloadCanvas(canvases[key], FILES[key]);
  }));

  const btnMilestone = $('#btnDownloadMilestone');
  const btnRefresh = $('#btnRefreshMilestone');
  const statusEl = $('#milestoneStatus');
  const sourceEl = $('#milestoneSource');

  btnMilestone?.addEventListener('click', async () => {
    if (btnMilestone.disabled) return;
    await downloadCanvas(canvases.milestone, FILES.milestone);
  });

  function normalizeMilestone(raw, mode) {
    const stars = Number(raw.stargazers_count);
    const forks = Number(raw.forks_count);
    const watchers = Number(raw.subscribers_count);
    if (![stars, forks, watchers].every(Number.isFinite)) throw new Error('接口字段不完整');
    return {
      mode,
      stars,
      forks,
      watchers,
      readAt: formatBeijing(mode === 'live' ? undefined : raw.fetchedAt),
      pushedAt: formatBeijing(raw.pushed_at),
    };
  }

  function readLiveCache() {
    try {
      const cached = JSON.parse(localStorage.getItem(MILESTONE_CACHE_KEY) || 'null');
      if (!cached || !Number.isFinite(cached.savedAt) || Date.now() - cached.savedAt > MILESTONE_CACHE_TTL) return null;
      if (![cached.stars, cached.forks, cached.watchers].every(Number.isFinite)) return null;
      return {
        mode: 'live',
        stars: cached.stars,
        forks: cached.forks,
        watchers: cached.watchers,
        readAt: formatBeijing(new Date(cached.savedAt).toISOString()),
        pushedAt: typeof cached.pushedAt === 'string' ? cached.pushedAt : '—',
      };
    } catch {
      return null;
    }
  }

  function writeLiveCache(data) {
    try {
      localStorage.setItem(MILESTONE_CACHE_KEY, JSON.stringify({
        savedAt: Date.now(),
        stars: data.stars,
        forks: data.forks,
        watchers: data.watchers,
        pushedAt: data.pushedAt,
      }));
    } catch {}
  }

  async function fetchLive() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch('https://api.github.com/repos/sysyqy/livephoto', {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = normalizeMilestone(await res.json(), 'live');
      writeLiveCache(data);
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchSnapshot() {
    const res = await fetch('./data/milestone.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`快照 HTTP ${res.status}`);
    return normalizeMilestone(await res.json(), 'snapshot');
  }

  function renderLive(data, fromCache) {
    drawMilestone(canvases.milestone, logo, { data });
    if (btnMilestone) btnMilestone.disabled = false;
    if (sourceEl) sourceEl.textContent = `GitHub 公开数据 · 读取于 ${data.readAt}（UTC+8）`;
    if (statusEl) {
      const prefix = fromCache ? '已读取实时数据（本机 5 分钟内缓存）' : '已读取实时数据';
      statusEl.textContent = `${prefix}：Stars ${data.stars} · Forks ${data.forks} · Watchers ${data.watchers}。读取于 ${data.readAt}（UTC+8），最近推送 ${data.pushedAt}（UTC+8）。`;
    }
  }

  async function refreshMilestone(force = false) {
    if (btnRefresh) btnRefresh.disabled = true;
    if (btnMilestone) btnMilestone.disabled = true;
    try {
      if (statusEl) {
        statusEl.classList.remove('is-error');
        statusEl.textContent = '正在请求 GitHub 公开数据…';
      }
      if (sourceEl) sourceEl.textContent = '正在读取 GitHub 公开数据…';

      if (!force) {
        const cached = readLiveCache();
        if (cached) {
          renderLive(cached, true);
          return;
        }
      }

      drawMilestone(canvases.milestone, logo, { loading: true });

      try {
        const data = await fetchLive();
        renderLive(data, false);
        return;
      } catch {}

      try {
        const data = await fetchSnapshot();
        drawMilestone(canvases.milestone, logo, { data });
        if (btnMilestone) btnMilestone.disabled = false;
        if (sourceEl) sourceEl.textContent = `GitHub 公开快照 · 读取于 ${data.readAt}（UTC+8）`;
        if (statusEl) {
          statusEl.textContent = `已显示部署时保存的 GitHub 公开快照：Stars ${data.stars} · Forks ${data.forks} · Watchers ${data.watchers}。快照读取于 ${data.readAt}（UTC+8），最近推送 ${data.pushedAt}（UTC+8）。点「刷新数据」可重试实时接口。`;
        }
        return;
      } catch {
        drawMilestone(canvases.milestone, logo, { error: true });
        if (btnMilestone) btnMilestone.disabled = true;
        if (sourceEl) sourceEl.textContent = '数据读取失败，未生成里程碑海报';
        if (statusEl) {
          statusEl.classList.add('is-error');
          statusEl.textContent = '读取失败：实时接口和部署快照都没有读取成功，未显示任何统计数字。可以点「刷新数据」重试。';
        }
      }
    } finally {
      if (btnRefresh) btnRefresh.disabled = false;
    }
  }

  btnRefresh?.addEventListener('click', () => refreshMilestone(true));
  await refreshMilestone(false);
}

boot();
