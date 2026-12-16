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

function syncNav() {
  const y = window.scrollY || window.pageYOffset || 0;
  const next = navScrolled ? y > 14 : y > 36;
  if (next !== navScrolled) {
    navScrolled = next;
    document.documentElement.classList.toggle('is-scrolled', next);
  }
}

function updateReading() {
  const doc = document.documentElement;
  const max = Math.max(1, doc.scrollHeight - window.innerHeight);
  const y = Math.min(Math.max(window.scrollY || 0, 0), max);
  const ratio = y / max;
  if (readBar) readBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
  if (tocPercent) tocPercent.textContent = `${Math.round(ratio * 100)}%`;

  // 当前阅读到的小节：取最后一个已经越过顶部参考线的章节
  // 滚动对齐后章节顶部约在 166px（scroll-padding 84 + scroll-margin 92），参考线取 180 避免停在上一节
  const line = 180;
  let current = sections[0];
  for (const s of sections) {
    if (s.getBoundingClientRect().top <= line) current = s;
  }
  // 滑到底部时高亮最后一节
  if (y >= max - 2 && sections.length) current = sections[sections.length - 1];
  if (!current) return;
  const id = current.id;
  if (id === activeId) return;
  activeId = id;
  for (const a of tocLinks) {
    const on = a.getAttribute('href') === `#${id}`;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  }
  // 手机端横向目录：把当前项滚到容器正中（按元素实际位置算，不受容器 padding 影响）
  if (tocNav && tocNav.scrollWidth > tocNav.clientWidth + 4) {
    const link = tocLinks.find((a) => a.getAttribute('href') === `#${id}`);
    if (link) {
      const navRect = tocNav.getBoundingClientRect();
      const linkRect = link.getBoundingClientRect();
      const target = tocNav.scrollLeft + (linkRect.left - navRect.left) - (tocNav.clientWidth - linkRect.width) / 2;
      tocNav.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
    }
  }
}

function onScroll() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    syncNav();
    updateReading();
  });
}

window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll, { passive: true });
syncNav();
updateReading();

// 段落入场：只对还没出现的章节做一次轻量上浮
function initReveal() {
  const body = $('.paper-body');
  if (!body) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) return;
  body.classList.add('reveal-on');
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      }
    }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.04 });
  for (const s of body.querySelectorAll('section')) {
    const top = s.getBoundingClientRect().top;
    if (top < window.innerHeight * 0.9) s.classList.add('in');
    else io.observe(s);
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
  text: 'Apple Live Photo 与 Android Motion Photo 1.0 的格式、封装与校验：',
  copiedMsg: '原理页链接已复制，可以发给朋友了',
});