import { initShare } from './share.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const readBar = $('#readBar');
const tocPercent = $('#tocPercent');
const tocNav = $('#tocNav');
const tocLinks = tocNav ? [...tocNav.querySelectorAll('a')] : [];
const sections = tocLinks
  .map((a) => document.querySelector(a.getAttribute('href')))
  .filter(Boolean);

let navScrolled = false;
let queued = false;
let activeId = '';
let lockId = '';
let settleTimer = 0;
let lastOffset = 0;
let locationQueued = false;
let scrollAnim = null;

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

function cancelScrollAnim() {
  if (scrollAnim) {
    cancelAnimationFrame(scrollAnim.raf);
    scrollAnim = null;
  }
}

function maxScrollY() {
  return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}

// 全局 CSS 设置了 scroll-behavior: smooth，这里必须显式 instant，避免每帧调用又被浏览器二次平滑拖慢
function setScrollY(y) {
  window.scrollTo({ top: y, left: 0, behavior: 'instant' });
}

// 自带可取消的缓动滚动：比浏览器原生 smooth 更可控，快速连点时后一次立即接管，不受距离影响
function animateScrollTo(targetTop, onDone) {
  cancelScrollAnim();
  const startY = window.scrollY || 0;
  const to = Math.min(maxScrollY(), Math.max(0, Math.round(targetTop)));
  const dist = Math.abs(to - startY);
  if (dist < 2) {
    setScrollY(to);
    onDone?.();
    return;
  }
  const duration = Math.min(700, Math.max(280, 260 + dist * 0.08));
  const start = performance.now();
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const step = (now) => {
    const p = Math.min(1, (now - start) / duration);
    setScrollY(startY + (to - startY) * ease(p));
    if (p < 1) {
      scrollAnim.raf = requestAnimationFrame(step);
    } else {
      scrollAnim = null;
      setScrollY(to);
      onDone?.();
    }
  };
  scrollAnim = { to, raf: requestAnimationFrame(step) };
}

function syncNav() {
  const y = window.scrollY || window.pageYOffset || 0;
  const next = navScrolled ? y > 14 : y > 36;
  if (next !== navScrolled) {
    navScrolled = next;
    document.documentElement.classList.toggle('is-scrolled', next);
  }
}

// 动态测量固定导航（滚动后 56px 高 + 1px 边框）和移动端吸顶目录的实际高度
function anchorOffset() {
  const toc = $('.paper-toc');
  const horizontal = !!(tocNav && getComputedStyle(tocNav).flexDirection === 'row');
  const navBottom = 57;
  let bottom = navBottom;
  if (toc && horizontal && getComputedStyle(toc).position === 'sticky') {
    const top = parseFloat(getComputedStyle(toc).top) || navBottom;
    bottom = Math.max(navBottom, top + toc.offsetHeight);
  }
  const value = Math.round(bottom + (horizontal ? 14 : 22));
  if (value !== lastOffset) {
    lastOffset = value;
    document.documentElement.style.setProperty('--paper-anchor-offset', `${value}px`);
  }
  return value;
}

function centerTocLink(id, behavior) {
  if (!tocNav || tocNav.scrollWidth <= tocNav.clientWidth + 4) return;
  const link = tocLinks.find((a) => a.getAttribute('href') === `#${id}`);
  if (!link) return;
  const navRect = tocNav.getBoundingClientRect();
  const linkRect = link.getBoundingClientRect();
  const maxLeft = Math.max(0, tocNav.scrollWidth - tocNav.clientWidth);
  const raw = tocNav.scrollLeft + (linkRect.left - navRect.left) - (tocNav.clientWidth - linkRect.width) / 2;
  tocNav.scrollTo({ left: Math.min(maxLeft, Math.max(0, raw)), behavior: reduceMotion() ? 'auto' : behavior });
}

function setActive(id, options = {}) {
  const changed = id !== activeId;
  activeId = id;
  for (const a of tocLinks) {
    const on = a.getAttribute('href') === `#${id}`;
    if (on) {
      if (changed) a.classList.add('active');
      else a.classList.add('active');
      a.setAttribute('aria-current', 'true');
    } else {
      a.classList.remove('active');
      a.removeAttribute('aria-current');
    }
  }
  if (options.center) centerTocLink(id, options.behavior || 'smooth');
}

function armSettle(delay = 180) {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    lockId = '';
    updateReading();
  }, delay);
}

function scrollToId(id, animate = true) {
  const target = document.getElementById(id);
  if (!target) return false;
  const offset = anchorOffset();
  const top = target.getBoundingClientRect().top + (window.scrollY || 0) - offset;
  clearTimeout(settleTimer);
  lockId = id;
  setActive(id, { center: true, behavior: animate ? 'smooth' : 'auto' });
  if (!animate || reduceMotion()) {
    cancelScrollAnim();
    setScrollY(Math.min(maxScrollY(), Math.max(0, Math.round(top))));
    requestAnimationFrame(() => {
      if (lockId !== id) return;
      lockId = '';
      updateReading();
    });
  } else {
    animateScrollTo(top, () => {
      if (lockId !== id) return;
      lockId = '';
      updateReading();
    });
  }
  return true;
}

function updateReading() {
  const doc = document.documentElement;
  const max = Math.max(1, doc.scrollHeight - window.innerHeight);
  const y = Math.min(Math.max(window.scrollY || 0, 0), max);
  const ratio = y / max;
  if (readBar) readBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
  if (tocPercent) tocPercent.textContent = `${Math.round(ratio * 100)}%`;

  if (lockId) return;
  if (!sections.length) return;

  // 当前阅读到的小节：动态参考线取固定导航底部，移动端再加上吸顶目录高度
  const offset = anchorOffset();
  const line = offset + 12;
  let current = sections[0];
  for (const s of sections) {
    if (s.getBoundingClientRect().top <= line) current = s;
  }
  // 滑到底部时高亮最后一节
  if (y >= max - 2) current = sections[sections.length - 1];
  const id = current.id;
  const changed = id !== activeId;
  if (!changed) return;
  setActive(id, { center: true, behavior: 'smooth' });
}

function onScroll() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    syncNav();
    updateReading();
    if (lockId) armSettle(160);
  });
}

function hashTargetId(hash) {
  if (!hash || hash === '#') return '';
  let id = '';
  try { id = decodeURIComponent(hash.slice(1)); } catch { id = hash.slice(1); }
  return document.getElementById(id) ? id : '';
}

function applyHashTarget(id) {
  const target = document.getElementById(id);
  if (!target) return;
  const top = Math.min(maxScrollY(), Math.max(0, Math.round(target.getBoundingClientRect().top + (window.scrollY || 0) - anchorOffset())));
  cancelScrollAnim();
  clearTimeout(settleTimer);
  lockId = id;
  setActive(id, { center: true, behavior: 'auto' });
  setScrollY(top);
  requestAnimationFrame(() => {
    if (lockId !== id) return;
    lockId = '';
    updateReading();
  });
}

// 处理初始 hash、浏览器前进/后退与手动修改 hash；popstate 和 hashchange 可能同时触发，合并到一帧
function handleLocationChange() {
  if (locationQueued) return;
  locationQueued = true;
  requestAnimationFrame(() => {
    locationQueued = false;
    const state = history.state || {};
    const id = hashTargetId(location.hash);
    if (id) {
      applyHashTarget(id);
    } else {
      cancelScrollAnim();
      clearTimeout(settleTimer);
      lockId = '';
      if (typeof state.lpScrollY === 'number') {
        setScrollY(Math.min(maxScrollY(), Math.max(0, state.lpScrollY)));
        requestAnimationFrame(() => { updateReading(); });
      } else {
        updateReading();
      }
    }
  });
}

// 目录点击：阻止原生锚点瞬间跳转，自己按动态偏移滚动并立即高亮当前项
tocLinks.forEach((a) => {
  a.addEventListener('click', (e) => {
    const href = a.getAttribute('href') || '';
    if (!href.startsWith('#') || href.length < 2) return;
    const id = href.slice(1);
    if (!document.getElementById(id)) return;
    e.preventDefault();
    const hash = `#${id}`;
    if (location.hash !== hash) {
      try {
        history.replaceState({ ...(history.state || {}), lpScrollY: Math.round(window.scrollY || 0) }, '');
        history.pushState({ lpHash: id }, '', hash);
      } catch { location.hash = hash; return; }
    }
    scrollToId(id, true);
  });
});

window.addEventListener('popstate', handleLocationChange);
window.addEventListener('hashchange', handleLocationChange);

// 用户主动滚轮、触摸或键盘翻页时立即解除目录点击锁定，避免高亮停在旧小节
window.addEventListener('wheel', () => { if (lockId) { cancelScrollAnim(); clearTimeout(settleTimer); lockId = ''; updateReading(); } }, { passive: true });
window.addEventListener('touchstart', () => { if (lockId) { cancelScrollAnim(); clearTimeout(settleTimer); lockId = ''; updateReading(); } }, { passive: true });
window.addEventListener('keydown', (e) => {
  if (!lockId) return;
  if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key)) {
    cancelScrollAnim();
    clearTimeout(settleTimer);
    lockId = '';
    updateReading();
  }
});

window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', () => {
  anchorOffset();
  onScroll();
}, { passive: true });
syncNav();
anchorOffset();
updateReading();

// 初始带 hash 打开或刷新：布局与字体稳定后再次按实际偏移定位
const initialHash = location.hash;
if (initialHash && hashTargetId(initialHash)) {
  const alignInitial = () => handleLocationChange();
  requestAnimationFrame(alignInitial);
  if (document.readyState === 'complete') {
    setTimeout(alignInitial, 60);
  } else {
    window.addEventListener('load', () => {
      alignInitial();
      setTimeout(alignInitial, 80);
    }, { once: true });
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => alignInitial());
}

// 段落过场：进入视口时子元素淡入并上浮，完全离开视口后复位。
// 只动子元素，章节盒子不动，目录点击定位不受动画影响。
function initReveal() {
  const body = $('.paper-body');
  if (!body) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) return;
  body.classList.add('reveal-on');
  const sections = [...body.querySelectorAll('section')];
  for (const s of sections) {
    [...s.children].forEach((child, i) => {
      child.style.setProperty('--reveal-delay', `${Math.min(i, 6) * 55}ms`);
    });
  }
  // 进入：越过视口底部 16% 的参考线才算进场，避免内容才露头就播完动画
  const enter = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) entry.target.classList.add('in');
    }
  }, { rootMargin: '0px 0px -16% 0px', threshold: 0.05 });
  // 离开：整个章节滚出视口后复位，往回滚时会重新播一次进场
  const leave = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) entry.target.classList.remove('in');
    }
  }, { threshold: 0 });
  const vh = window.innerHeight;
  for (const s of sections) {
    if (s.getBoundingClientRect().top < vh * 0.84) s.classList.add('in');
    enter.observe(s);
    leave.observe(s);
  }
}

initReveal();

// 赞赏码弹窗：导航与页脚入口都可打开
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
initQrDialog();

initShare($('#btnShare'), $('#toast'), {
  title: '转换原理：视频怎么变成实况照片 · LivePhoto',
  text: '这个页面讲 LivePhoto 的转换原理和格式边界。',
  copiedMsg: '原理页链接和介绍已复制',
});