// ffmpeg.wasm（单线程 core）加载与调用封装。文件全部走本站自托管，不依赖第三方 CDN。

let instance = null;
let loading = null;

function vendorUrl(name) {
  return new URL('vendor/ffmpeg/' + name, document.baseURI).href;
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('引擎脚本加载失败：' + src));
    document.head.appendChild(s);
  });
}

async function fetchBuffer(url, onProgress) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`下载 ${url} 失败：HTTP ${resp.status}`);
  const total = Number(resp.headers.get('content-length')) || 0;
  if (!resp.body || !total) return resp.arrayBuffer();
  const reader = resp.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress?.(loaded / total, loaded, total);
  }
  const out = new Uint8Array(loaded);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out.buffer;
}

/**
 * 首次调用会下载 31 MB 的 ffmpeg-core.wasm（之后浏览器会缓存）。
 * @param {(label:string, ratio?:number)=>void} [onStatus]
 */
export async function getFFmpeg(onStatus) {
  if (instance) return instance;
  if (loading) return loading;
  loading = (async () => {
    if (!window.FFmpegWASM) {
      onStatus?.('载入引擎脚本', 0);
      await loadScript(vendorUrl('ffmpeg.js'));
    }
    const ff = new window.FFmpegWASM.FFmpeg();
    onStatus?.('下载无损引擎（约 31 MB，仅首次）', 0);
    const wasmBuf = await fetchBuffer(vendorUrl('ffmpeg-core.wasm'), (ratio) => onStatus?.('下载无损引擎（约 31 MB，仅首次）', ratio));
    const wasmURL = URL.createObjectURL(new Blob([wasmBuf], { type: 'application/wasm' }));
    const coreURL = vendorUrl('ffmpeg-core.js');
    await ff.load({ coreURL, wasmURL });
    instance = ff;
    return ff;
  })();
  try {
    return await loading;
  } finally {
    loading = null;
  }
}

export function onProgress(ff, handler) {
  const listener = ({ progress }) => handler(Math.max(0, Math.min(1, progress)));
  ff.on('progress', listener);
  return () => ff.off('progress', listener);
}

export async function readBinary(ff, path) {
  const data = await ff.readFile(path);
  return data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
}

export async function readText(ff, path) {
  const data = await ff.readFile(path, 'utf8');
  return typeof data === 'string' ? data : new TextDecoder().decode(data);
}

export async function safeDelete(ff, path) {
  try { await ff.deleteFile(path); } catch { /* 文件不存在就算了 */ }
}

// 跑一次 ffmpeg，失败时把最后几行日志带出来
export async function exec(ff, args) {
  const logs = [];
  const listener = ({ message }) => { logs.push(message); if (logs.length > 40) logs.shift(); };
  ff.on('log', listener);
  const tail = () => logs.filter((l) => l && !l.startsWith('frame=') && !l.startsWith('size=')).slice(-3).join(' / ');
  try {
    let code;
    try {
      code = await ff.exec(args);
    } catch (e) {
      throw new Error(`${e && e.message ? e.message : e}${tail() ? '：' + tail() : ''}`);
    }
    if (code !== 0) {
      throw new Error(tail() || `ffmpeg 退出码 ${code}`);
    }
  } finally {
    ff.off('log', listener);
  }
}

// 计算某个轨道的码流哈希（-c copy，不解码）
export async function streamHash(ff, input, map, outPath, extraBefore = []) {
  await safeDelete(ff, outPath);
  await exec(ff, ['-hide_banner', ...extraBefore, '-i', input, '-map', map, '-c', 'copy', '-f', 'hash', '-hash', 'sha256', outPath]);
  const text = (await readText(ff, outPath)).trim();
  await safeDelete(ff, outPath);
  return text.replace(/^SHA256=/i, '').toLowerCase();
}