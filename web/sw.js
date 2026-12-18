// LivePhoto Service Worker：缓存站点静态文件；FFmpeg.wasm 的 31 MB 文件由 js/ffmpeg.js 单独按需缓存。
// 所有路径都相对脚本位置解析，兼容 GitHub Pages 的 /livephoto/ 子路径。
// 更新 vendor/ffmpeg 或静态资源时，必须同步提升 CACHE_VERSION 与 js/ffmpeg.js 的引擎缓存名。

const CACHE_VERSION = 'livephoto-shell-v0.3.0-2-20261218';
const ENGINE_CACHE = 'livephoto-engine-v2';
const SHELL_PREFIX = 'livephoto-shell-';
const ENGINE_PREFIX = 'livephoto-engine-';

// 不预缓存 ffmpeg-core.wasm：它 32 MB，只在用户第一次转换时按需下载，由 ffmpeg.js 写入 Cache Storage。
const SHELL = [
  './',
  './index.html',
  './paper.html',
  './poster.html',
  './styles.css',
  './paper.css',
  './poster.css',
  './data/milestone.json',
  './manifest.webmanifest',
  './LICENSE',
  './js/app.js',
  './js/share.js',
  './js/paper.js',
  './js/poster.js',
  './js/mp4.js',
  './js/exif.js',
  './js/motionphoto.js',
  './js/zip.js',
  './js/ffmpeg.js',
  './js/cover.js',
  './js/pipeline.js',
  './assets/logo.svg',
  './assets/favicon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png',
  './assets/og-cover.png',
  './assets/share-card.png',
  './assets/sponsor-wechat.png',
  './assets/author-avatar.jpg',
  './assets/fonts/fonts.css',
  './assets/fonts/source-serif-4.woff2',
  './assets/fonts/source-sans-3.woff2',
  './assets/fonts/noto-serif-sc.woff2',
  './assets/fonts/noto-sans-sc.woff2',
  './vendor/ffmpeg/ffmpeg.js',
  './vendor/ffmpeg/814.ffmpeg.js',
  './vendor/ffmpeg/ffmpeg-core.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await Promise.all(SHELL.map(async (url) => {
      const req = new Request(url, { cache: 'reload' });
      const res = await fetch(req);
      if (!res || !res.ok) throw new Error(`precache failed: ${url} ${res ? res.status : ''}`);
      await cache.put(url, res);
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => {
      if (key.startsWith(SHELL_PREFIX) && key !== CACHE_VERSION) return caches.delete(key);
      if (key.startsWith(ENGINE_PREFIX) && key !== ENGINE_CACHE) return caches.delete(key);
      return null;
    }));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf(new URL(self.registration.scope).pathname) !== 0) return;
  // 不拦截 wasm：ffmpeg.js 用 Cache Storage 按引擎版本管理，避免和 SW 缓存重复。
  if (url.pathname.endsWith('/vendor/ffmpeg/ffmpeg-core.wasm')) return;

  // 页面导航：联网优先，离线回退到缓存的对应页面或首页。
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        return await fetch(req);
      } catch {
        const cache = await caches.open(CACHE_VERSION);
        const hit = await cache.match(req, { ignoreSearch: true });
        if (hit) return hit;
        return (await cache.match(new URL('./index.html', self.location.href)))
          || (await cache.match(new URL('./', self.location.href)))
          || new Response('<!doctype html><meta charset="utf-8"><title>离线</title><p>当前离线，页面还没缓存。联网后再打开一次 LivePhoto。</p>', {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
      }
    })());
    return;
  }

  // 静态资源：缓存优先；未命中时取网络并写入当前版本缓存。不缓存用户视频或输出文件。
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const hit = await cache.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok && res.type === 'basic') {
        // 只写同源静态资源，跳过 Range 响应
        if (res.status === 200) cache.put(req, res.clone()).catch(() => {});
      }
      return res;
    } catch {
      return new Response('', { status: 504, statusText: 'Offline' });
    }
  })());
});
