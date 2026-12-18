// 分享：优先系统分享面板；不可用时复制「一句介绍 + 链接」并给出提示。
// 能带文件时把分享卡片（logo + 卖点）一起分享出去，iOS 分享面板会显示图片缩略图，而不是浏览器图标。

let logoFile = null;
let logoStarted = false;

async function preloadLogo(url) {
  try {
    const res = await fetch(url, { cache: 'force-cache' });
    if (!res.ok) return;
    const blob = await res.blob();
    logoFile = new File([blob], 'livephoto-share-card.png', { type: 'image/png' });
  } catch { logoFile = null; }
}

export async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function initShare(button, toast, opts = {}) {
  if (!button) return;
  const title = opts.title || '视频转实况照片 · LivePhoto';
  const text = opts.text || '视频转实况照片：免登录、无广告、真无损、免费使用，本地处理不上传服务器，三步搞定，iPhone 和安卓都能用。';
  const copiedMsg = opts.copiedMsg || '链接和介绍已复制，可以发给朋友了';
  const logoUrl = opts.logo || 'assets/share-card.png';
  if (!logoStarted) { logoStarted = true; preloadLogo(logoUrl); }
  let timer = 0;
  const show = (msg) => {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => toast.classList.remove('show'), 2400);
  };
  button.addEventListener('click', async () => {
    const canonical = document.querySelector('link[rel="canonical"]')?.href || '';
    const url = opts.url || (canonical ? canonical.split('#')[0] : location.href.split('#')[0]);
    if (typeof navigator.share === 'function') {
      // 带 logo 文件时把链接并进文字，避免部分应用只收图片、丢掉链接
      const withLogo = logoFile && navigator.canShare && navigator.canShare({ files: [logoFile] })
        ? { title, text: `${text} ${url}`, files: [logoFile] }
        : null;
      try {
        await navigator.share(withLogo || { title, text, url });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        if (withLogo) {
          try {
            await navigator.share({ title, text, url });
            return;
          } catch (e2) {
            if (e2 && e2.name === 'AbortError') return;
          }
        }
      }
    }
    const ok = await copyText(`${text} ${url}`);
    show(ok ? copiedMsg : '复制失败，请手动复制地址栏链接');
  });
}
