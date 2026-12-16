// 分享：优先系统分享面板，不可用时复制链接并给出提示。
export function initShare(button, toast) {
  if (!button) return;
  let timer = 0;
  const show = (msg) => {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => toast.classList.remove('show'), 2400);
  };
  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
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
    const url = location.href.split('#')[0];
    const payload = {
      title: '视频无损转实况照片 · LivePhoto',
      text: '免费、免登录、不上传，把视频无损转成实况照片：',
      url,
    };
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share(payload);
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    const ok = await copy(url);
    show(ok ? '链接已复制，可以发给朋友了' : '复制失败，请手动复制地址栏链接');
  });
}