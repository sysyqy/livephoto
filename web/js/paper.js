import { initShare } from './share.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const readBar = $('#readBar');
const tocPercent = $('#tocPercent');
const tocNav = $('#tocNav');
const tocLinks = tocNav ? [...tocNav.querySelectorAll('a')] : [];
let tocIndicator = null;
if (tocNav && tocLinks.length) {
  tocIndicator = document.createElement('span');
  tocIndicator.className = 'toc-indicator';
  tocIndicator.setAttribute('aria-hidden', 'true');
  tocNav.prepend(tocIndicator);
}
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

function syncTocIndicator(id = activeId) {
  if (!tocNav || !tocIndicator) return;
  const horizontal = getComputedStyle(tocNav).flexDirection === 'row';
  if (horizontal) {
    tocNav.classList.remove('has-indicator');
    tocIndicator.style.opacity = '0';
    return;
  }
  tocNav.classList.add('has-indicator');
  const link = tocLinks.find((a) => a.getAttribute('href') === `#${id}`) || tocLinks[0];
  if (!link) return;
  tocIndicator.style.transform = `translateY(${link.offsetTop}px)`;
  tocIndicator.style.height = `${link.offsetHeight}px`;
  tocIndicator.style.opacity = '1';
}

function setActive(id, options = {}) {
  activeId = id;
  for (const a of tocLinks) {
    const on = a.getAttribute('href') === `#${id}`;
    if (on) {
      a.classList.add('active');
      a.setAttribute('aria-current', 'true');
    } else {
      a.classList.remove('active');
      a.removeAttribute('aria-current');
    }
  }
  syncTocIndicator(id);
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
      syncVisibleReveals();
    });
  } else {
    animateScrollTo(top, () => {
      if (lockId !== id) return;
      lockId = '';
      updateReading();
      syncVisibleReveals();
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

  // 当前阅读到的小节：触发线设在视口中上部（不低于固定导航与吸顶目录下方）
  const offset = anchorOffset();
  const line = Math.max(offset + 24, Math.round(window.innerHeight * 0.28));
  let current = sections[0];
  if (y <= 16) {
    current = sections[0];
  } else if (y >= max - 2) {
    current = sections[sections.length - 1];
  } else {
    for (const s of sections) {
      if (s.getBoundingClientRect().top <= line) current = s;
    }
  }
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
    syncVisibleReveals();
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
window.addEventListener('pointerdown', (e) => {
  if (lockId && (!tocNav || !tocNav.contains(e.target))) {
    cancelScrollAnim();
    clearTimeout(settleTimer);
    lockId = '';
    updateReading();
  }
}, { passive: true });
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
  syncTocIndicator(activeId);
  onScroll();
}, { passive: true });
syncNav();
anchorOffset();
updateReading();
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => syncTocIndicator(activeId));
}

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

let revealItems = [];
let revealIdleTimer = 0;

function syncVisibleReveals() {
  if (!revealItems.length) return;
  const vh = window.innerHeight;
  let batchIdx = 0;
  for (const el of revealItems) {
    const r = el.getBoundingClientRect();
    if (r.top < vh * 0.94 && r.bottom > 0) {
      if (!el.classList.contains('in')) {
        el.style.setProperty('--reveal-delay', `${Math.min(batchIdx, 5) * 45}ms`);
        el.classList.add('in');
        batchIdx++;
      }
    }
  }
}

// 段落过场：逐块观察章节直系内容块，进入视口时淡入上浮，离开视口后复位。
// 只动内容块，章节盒子不动，目录点击定位不受动画影响。
function initReveal() {
  const body = $('.paper-body');
  if (!body) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) return;
  revealItems = [...body.querySelectorAll('section > *')];
  for (const el of revealItems) el.classList.add('reveal-item');
  body.classList.add('reveal-on');

  const vh = window.innerHeight;
  let initIdx = 0;
  for (const el of revealItems) {
    const r = el.getBoundingClientRect();
    if (r.top < vh * 0.94 && r.bottom > 0) {
      el.style.setProperty('--reveal-delay', `${Math.min(initIdx, 5) * 45}ms`);
      el.classList.add('in');
      initIdx++;
    }
  }

  const enter = new IntersectionObserver((entries) => {
    let batchIdx = 0;
    for (const entry of entries) {
      if (entry.isIntersecting && !entry.target.classList.contains('in')) {
        entry.target.style.setProperty('--reveal-delay', `${Math.min(batchIdx, 5) * 45}ms`);
        entry.target.classList.add('in');
        batchIdx++;
      }
    }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.01 });

  const leave = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) {
        entry.target.classList.remove('in');
        entry.target.style.setProperty('--reveal-delay', '0ms');
      }
    }
  }, { threshold: 0 });

  for (const el of revealItems) {
    enter.observe(el);
    leave.observe(el);
  }

  window.addEventListener('scroll', () => {
    clearTimeout(revealIdleTimer);
    revealIdleTimer = setTimeout(syncVisibleReveals, 140);
  }, { passive: true });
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