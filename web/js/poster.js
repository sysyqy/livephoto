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

function drawIntro(canvas, logo) {
  const ctx = setup(canvas);
  const W = canvas.width;

  // 右上轻装饰圆环，不影响文字区
  ctx.save();
  ctx.strokeStyle = 'rgba(37, 99, 217, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W - 130, 176, 236, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W - 130, 176, 166, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  drawBrand(ctx, 100, 86, logo, 1.12);
  pill(ctx, W - 100, 88, '免费 · 免登录 · 无广告', { align: 'right', size: 24, height: 56 });

  ctx.fillStyle = C.accent2;
  roundRect(ctx, 100, 282, 78, 8, 4);
  ctx.fill();

  const titleSize = 132;
  text(ctx, '视频转', 100, 438, { size: titleSize, weight: 800, family: FONT_SERIF, color: C.ink });
  setFont(ctx, titleSize, 800, FONT_SERIF);
  const firstW = ctx.measureText('视频转').width;
  text(ctx, '实况照片', 100 + firstW + 4, 438, { size: titleSize, weight: 800, family: FONT_SERIF, color: C.accent2 });
  text(ctx, '一个免费、免登录的实用小工具', 104, 520, { size: 42, weight: 500, family: FONT_SANS, color: C.ink3 });

  const cardX = 100;
  const cardY = 602;
  const cardW = W - 200;
  const cardH = 350;
  ctx.fillStyle = C.card;
  roundRect(ctx, cardX, cardY, cardW, cardH, 26);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  ctx.stroke();

  const items = [
    { no: '01', title: '选择视频', l1: '选一段 MP4 或 MOV', l2: '可以一次选多个' },
    { no: '02', title: '自动转换', l1: '自动留 3 秒、挑封面', l2: '音视频码流不重新编码' },
    { no: '03', title: '保存到手机', l1: '按设备生成对应文件', l2: '按页面步骤保存' },
  ];
  const colW = cardW / 3;
  items.forEach((item, i) => {
    const x = cardX + i * colW;
    if (i > 0) {
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, cardY + 54);
      ctx.lineTo(x, cardY + cardH - 54);
      ctx.stroke();
    }
    text(ctx, item.no, x + 44, cardY + 76, { size: 25, weight: 700, family: FONT_SANS, color: C.accent2 });
    text(ctx, item.title, x + 44, cardY + 164, { size: 52, weight: 800, family: FONT_SERIF, color: C.ink });
    text(ctx, item.l1, x + 44, cardY + 232, { size: 25, weight: 500, family: FONT_SANS, color: C.ink2 });
    text(ctx, item.l2, x + 44, cardY + 274, { size: 25, weight: 500, family: FONT_SANS, color: C.ink2 });
  });

  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(100, 1018);
  ctx.lineTo(W - 100, 1018);
  ctx.stroke();

  text(ctx, 'LivePhoto · sysyqy', 100, 1086, { size: 32, weight: 800, family: FONT_SERIF, color: C.ink });
  text(ctx, '无广告 · 浏览器本地处理', 100, 1134, { size: 24, weight: 500, family: FONT_SANS, color: C.ink2 });
  text(ctx, 'sysyqy.github.io/livephoto', W - 100, 1086, { size: 24, weight: 500, family: FONT_SANS, color: C.ink2, align: 'right' });
}

function drawSteps(canvas, logo) {
  const ctx = setup(canvas);
  const W = canvas.width;

  drawBrand(ctx, 72, 64, logo, 1);
  text(ctx, 'LivePhoto 使用攻略 · 3 步完成', 80, 192, { size: 26, weight: 700, family: FONT_SANS, color: C.accentInk });
  text(ctx, '视频怎么变成', 80, 302, { size: 84, weight: 800, family: FONT_SERIF, color: C.ink });
  text(ctx, '实况照片？', 80, 396, { size: 84, weight: 800, family: FONT_SERIF, color: C.accent2 });
  text(ctx, '选一段 MP4 / MOV，剩下的交给页面。', 82, 472, { size: 28, weight: 500, family: FONT_SANS, color: C.ink2 });

  const cardX = 80;
  const cardW = W - 160;
  const cardH = 252;
  const gap = 18;
  const steps = [
    { no: '01', title: '选择视频', l1: '打开网页，选一段 MP4 / MOV。', l2: '点「选择视频」，可以一次选多个。' },
    { no: '02', title: '自动转换', l1: '自动留 3 秒，挑最清楚的封面。', l2: '按设备生成 Apple 或 Android 文件。' },
    { no: '03', title: '按设备提示保存', l1: 'iPhone：系统分享或下载 .pvt.zip 后导入。', l2: 'Android：保存 MP.jpg（实验支持）。' },
  ];
  steps.forEach((item, i) => {
    const y = 520 + i * (cardH + gap);
    ctx.fillStyle = C.card;
    roundRect(ctx, cardX, y, cardW, cardH, 22);
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 2;
    ctx.stroke();

    text(ctx, item.no, 118, y + 156, { size: 72, weight: 800, family: FONT_SERIF, color: C.accent2 });
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(260, y + 42);
    ctx.lineTo(260, y + cardH - 42);
    ctx.stroke();

    text(ctx, item.title, 292, y + 88, { size: 44, weight: 800, family: FONT_SERIF, color: C.ink });
    text(ctx, item.l1, 292, y + 152, { size: 25, weight: 500, family: FONT_SANS, color: C.ink2 });
    text(ctx, item.l2, 292, y + 196, { size: 25, weight: 500, family: FONT_SANS, color: C.ink2 });
  });

  const boxX = 80;
  const boxY = 1340;
  const boxW = W - 160;
  const boxH = 108;
  ctx.fillStyle = C.accentPale;
  roundRect(ctx, boxX, boxY, boxW, boxH, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(37, 99, 217, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, '说明：iPhone 与 Android 均未做真机验证，导入入口以页面步骤为准；', 112, 1384, { size: 22, weight: 500, family: FONT_SANS, color: C.accentInk });
  text(ctx, 'Android 动态照片属实验支持，不保证所有品牌相册识别。', 112, 1418, { size: 22, weight: 500, family: FONT_SANS, color: C.accentInk });

  text(ctx, '免费 · 免登录 · 无广告', 80, 1508, { size: 25, weight: 700, family: FONT_SANS, color: C.accentInk });
  text(ctx, 'LivePhoto · sysyqy', W - 80, 1508, { size: 30, weight: 800, family: FONT_SERIF, color: C.ink, align: 'right' });
  text(ctx, 'sysyqy.github.io/livephoto', 80, 1550, { size: 22, weight: 500, family: FONT_SANS, color: C.ink2 });
  text(ctx, '本地转换 · 不上传', W - 80, 1550, { size: 22, weight: 500, family: FONT_SANS, color: C.ink2, align: 'right' });
}

function drawPrivacy(canvas, logo) {
  const ctx = setup(canvas);
  const W = canvas.width;

  drawBrand(ctx, 72, 64, logo, 0.95);
  pill(ctx, W - 72, 68, '隐私与技术说明', { align: 'right', size: 21, height: 50 });

  text(ctx, '视频不用上传，', 72, 318, { size: 86, weight: 800, family: FONT_SERIF, color: C.ink });
  text(ctx, '也能转换', 72, 416, { size: 86, weight: 800, family: FONT_SERIF, color: C.accent2 });
  text(ctx, '音视频码流保持原样，文件留在你的浏览器里。', 76, 482, { size: 27, weight: 500, family: FONT_SANS, color: C.ink2 });

  const rows = [
    { title: '在浏览器本地处理', desc: '视频、封面和转换结果都在内存里流转，关掉页面即销毁。' },
    { title: '音视频码流不重新编码', desc: '只换容器；视频轨和音频轨分别做 SHA-256 与源片段比对。' },
    { title: '保留可读取的拍摄信息', desc: '拍摄时间、GPS、厂商机型有就写，没有不编造。' },
  ];
  rows.forEach((row, i) => {
    const base = 588 + i * 156;
    ctx.fillStyle = C.accent2;
    roundRect(ctx, 74, base - 38, 10, 46, 5);
    ctx.fill();
    text(ctx, row.title, 112, base, { size: 40, weight: 800, family: FONT_SERIF, color: C.ink });
    block(ctx, row.desc, 112, base + 48, { size: 24.5, weight: 500, family: FONT_SANS, color: C.ink2, maxWidth: 860, lineHeight: 36 });
  });

  const boxX = 72;
  const boxY = 1020;
  const boxW = W - 144;
  const boxH = 150;
  ctx.fillStyle = C.paper2;
  roundRect(ctx, boxX, boxY, boxW, boxH, 20);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, '“无损”只指音视频码流不重新编码。封面 JPEG、', 104, 1082, { size: 24, weight: 600, family: FONT_SANS, color: C.ink3 });
  text(ctx, '容器和元数据会重新生成，所以不承诺整文件完全无损。', 104, 1124, { size: 24, weight: 600, family: FONT_SANS, color: C.ink3 });

  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, 1214);
  ctx.lineTo(W - 72, 1214);
  ctx.stroke();
  text(ctx, 'LivePhoto · sysyqy', 72, 1272, { size: 32, weight: 800, family: FONT_SERIF, color: C.ink });
  text(ctx, 'sysyqy.github.io/livephoto', W - 72, 1272, { size: 22, weight: 500, family: FONT_SANS, color: C.ink2, align: 'right' });
  text(ctx, '免费 · 免登录 · 无广告', 72, 1318, { size: 23, weight: 700, family: FONT_SANS, color: C.accentInk });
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
  const snapshot = !!(state && state.data && state.data.mode === 'snapshot');
  const failedState = !!(state && state.error);

  drawBrand(ctx, 72, 64, logo, 0.95);
  pill(ctx, W - 72, 68, failedState ? '读取失败' : (snapshot ? '真实快照 · 非实时' : 'GitHub 公开数据'), { align: 'right', size: 21, height: 50 });

  text(ctx, '里程碑 · MILESTONE', 74, 190, { size: 24, weight: 700, family: FONT_SANS, color: C.accentInk });
  text(ctx, 'LivePhoto 里程碑', 72, 294, { size: 80, weight: 800, family: FONT_SERIF, color: C.ink });
  text(ctx, failedState ? '实时接口与本地快照都未读取成功' : (snapshot ? 'GitHub 公开接口快照（实时接口当前不可用）' : '来自 GitHub 公开接口的真实数据'), 76, 358, { size: 27, weight: 500, family: FONT_SANS, color: C.ink2 });

  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, 414);
  ctx.lineTo(W - 72, 414);
  ctx.stroke();

  if (state && state.data) {
    const { stars, forks, watchers, readAt, pushedAt } = state.data;
    const cols = [
      { value: stars, label: 'GitHub Stars' },
      { value: forks, label: 'Forks' },
      { value: watchers, label: 'Watchers' },
    ];
    const centers = [228, 540, 852];
    cols.forEach((col, i) => {
      text(ctx, String(col.value), centers[i], 594, { size: 108, weight: 800, family: FONT_SERIF, color: C.accent2, align: 'center' });
      text(ctx, col.label, centers[i], 650, { size: 24, weight: 600, family: FONT_SANS, color: C.ink2, align: 'center' });
      if (i > 0) {
        ctx.strokeStyle = C.line;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(72 + i * 312, 468);
        ctx.lineTo(72 + i * 312, 676);
        ctx.stroke();
      }
    });

    ctx.strokeStyle = C.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(72, 718);
    ctx.lineTo(W - 72, 718);
    ctx.stroke();

    ctx.fillStyle = C.card;
    roundRect(ctx, 72, 756, W - 144, snapshot ? 342 : 304, 22);
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 2;
    ctx.stroke();

    text(ctx, snapshot ? '数据口径与快照说明' : '数据口径与边界', 104, 814, { size: 26, weight: 800, family: FONT_SERIF, color: C.ink });
    text(ctx, '来源：GitHub REST API · repos/sysyqy/livephoto', 104, 868, { size: 23, weight: 500, family: FONT_SANS, color: C.ink2 });
    text(ctx, `${snapshot ? '快照读取' : '读取时间'}：${readAt}（UTC+8）`, 104, 914, { size: 23, weight: 500, family: FONT_SANS, color: C.ink2 });
    text(ctx, `最近推送：${pushedAt}（UTC+8）`, 104, 960, { size: 23, weight: 500, family: FONT_SANS, color: C.ink2 });
    text(ctx, '本站不收集访问量和生成次数，不展示这两类数字。', 104, 1008, { size: 23, weight: 500, family: FONT_SANS, color: C.ink3 });
    if (snapshot) {
      text(ctx, '当前为部署时保存的真实快照；点「刷新数据」可重新尝试实时接口。', 104, 1052, { size: 21, weight: 600, family: FONT_SANS, color: C.accentInk });
    }
  } else {
    ctx.fillStyle = C.card;
    roundRect(ctx, 72, 480, W - 144, 530, 24);
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 2;
    ctx.stroke();
    const failed = state && state.error;
    text(ctx, failed ? '接口读取失败' : '正在读取数据…', W / 2, 718, { size: 42, weight: 800, family: FONT_SERIF, color: failed ? C.red : C.ink3, align: 'center' });
    text(ctx, failed ? '没有拿到真实接口数据，这张海报不显示任何统计数字。' : '正在请求 GitHub 公开仓库 API', W / 2, 778, { size: 25, weight: 500, family: FONT_SANS, color: C.ink2, align: 'center' });
    text(ctx, failed ? '可以点击右侧「刷新数据」重试。' : '请稍候，读取完成后会自动绘制。', W / 2, 824, { size: 23, weight: 500, family: FONT_SANS, color: C.ink2, align: 'center' });
  }

  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, 1180);
  ctx.lineTo(W - 72, 1180);
  ctx.stroke();
  text(ctx, 'LivePhoto · sysyqy', 72, 1242, { size: 32, weight: 800, family: FONT_SERIF, color: C.ink });
  text(ctx, 'sysyqy.github.io/livephoto', W - 72, 1242, { size: 22, weight: 500, family: FONT_SANS, color: C.ink2, align: 'right' });
  text(ctx, '只展示真实公开数据 · 不写估算值', 72, 1290, { size: 22, weight: 600, family: FONT_SANS, color: C.accentInk });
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
  const sample = '视频转实况照片 转换原理 里程碑 LivePhoto 0123456789';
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

async function boot() {
  initNav();
  initQrDialog();
  initShare($('#btnShare'), $('#toast'), {
    title: '海报与素材 · LivePhoto',
    text: '三张宣传海报与真实数据里程碑海报：',
    copiedMsg: '素材页链接已复制，可以发给朋友了',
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
      return normalizeMilestone(await res.json(), 'live');
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchSnapshot() {
    const res = await fetch('./data/milestone.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`快照 HTTP ${res.status}`);
    return normalizeMilestone(await res.json(), 'snapshot');
  }

  async function refreshMilestone() {
    if (btnRefresh) btnRefresh.disabled = true;
    if (btnMilestone) btnMilestone.disabled = true;
    if (statusEl) {
      statusEl.classList.remove('is-error');
      statusEl.textContent = '正在请求 GitHub API…';
    }
    if (sourceEl) sourceEl.textContent = '正在读取 GitHub 公开数据…';
    drawMilestone(canvases.milestone, logo, { loading: true });

    let liveErr = null;
    try {
      const data = await fetchLive();
      drawMilestone(canvases.milestone, logo, { data });
      if (btnMilestone) btnMilestone.disabled = false;
      if (sourceEl) sourceEl.textContent = `GitHub 公开数据 · 读取于 ${data.readAt}（UTC+8）`;
      if (statusEl) {
        statusEl.textContent = `已读取实时数据：Stars ${data.stars} · Forks ${data.forks} · Watchers ${data.watchers}。读取于 ${data.readAt}（UTC+8），最近推送 ${data.pushedAt}（UTC+8）。`;
      }
      if (btnRefresh) btnRefresh.disabled = false;
      return;
    } catch (err) {
      liveErr = err;
    }

    try {
      const data = await fetchSnapshot();
      drawMilestone(canvases.milestone, logo, { data });
      if (btnMilestone) btnMilestone.disabled = false;
      if (sourceEl) sourceEl.textContent = `GitHub 真实快照 · 读取于 ${data.readAt}（UTC+8）`;
      if (statusEl) {
        const reason = liveErr && liveErr.name === 'AbortError' ? '请求超时' : (liveErr && liveErr.message ? liveErr.message : '网络错误');
        statusEl.textContent = `实时接口不可用（${reason}），已显示 GitHub API 真实快照：Stars ${data.stars} · Forks ${data.forks} · Watchers ${data.watchers}。快照读取于 ${data.readAt}（UTC+8），最近推送 ${data.pushedAt}（UTC+8）。`;
      }
      return;
    } catch {
      drawMilestone(canvases.milestone, logo, { error: true });
      if (btnMilestone) btnMilestone.disabled = true;
      if (sourceEl) sourceEl.textContent = '数据读取失败，未生成里程碑海报';
      if (statusEl) {
        statusEl.classList.add('is-error');
        statusEl.textContent = '读取失败：实时接口和本地快照都没有读取成功。未显示任何统计数字，可以点「刷新数据」重试。';
      }
    } finally {
      if (btnRefresh) btnRefresh.disabled = false;
    }
  }

  btnRefresh?.addEventListener('click', refreshMilestone);
  await refreshMilestone();
}

boot();