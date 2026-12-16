// 分享：优先系统分享面板；不可用时复制「一句介绍 + 链接」并给出提示。
export function initShare(button, toast, opts = {}) {
  if (!button) return;
  const title = opts.title || '视频转实况照片 · LivePhoto';
  const text = opts.text || '这个网页可以把视频转换成手机实况照片';
  const copiedMsg = opts.copiedMsg || '链接和介绍已复制，可以发给朋友了';
  let timer = 0;
  const show = (msg) => {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => toast.classList.remove('show'), 2400);
  };
  const copy = async (value) => {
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
  };
  button.addEventListener('click', async () => {
    const canonical = document.querySelector('link[rel="canonical"]')?.href || '';
    const url = opts.url || (canonical ? canonical.split('#')[0] : location.href.split('#')[0]);
    const payload = { title, text, url };
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share(payload);
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    const ok = await copy(`${text} ${url}`);
    show(ok ? copiedMsg : '复制失败，请手动复制地址栏链接');
  });
}