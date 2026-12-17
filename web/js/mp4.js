// 极简 ISO BMFF（MP4 / MOV）盒子读写工具。
// 只做这件事需要的东西：读取源视频的编码 / 关键帧 / 元数据，并在 ffmpeg 输出 MOV 之后
// 写入 live photo 配对信息与 still-image-time 元数据轨道。

export const te = new TextEncoder();
export const td = new TextDecoder();

export function u8(...v) { return Uint8Array.from(v); }
export function u16(n) { return new Uint8Array([(n >>> 8) & 255, n & 255]); }
export function u32(n) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0); return b; }
export function i32(n) { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, n | 0); return b; }
export function u64(n) { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n)); return b; }
export function ascii(s) { return te.encode(s); }

export function cat(...parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

function typeBytes(type) {
  if (typeof type === 'string') return ascii(type);
  return type; // Uint8Array，比如数字形式的 local_key_id
}

export function box(type, ...parts) {
  const body = cat(...parts);
  return cat(u32(body.length + 8), typeBytes(type), body);
}

export function fullbox(type, version, flags, ...parts) {
  return box(type, u32((((version & 255) << 24) | (flags & 0xffffff)) >>> 0), ...parts);
}

export function readBoxes(bytes, start = 0, end = bytes.length) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = [];
  let off = start;
  while (off + 8 <= end) {
    let size = view.getUint32(off);
    const type = String.fromCharCode(bytes[off + 4], bytes[off + 5], bytes[off + 6], bytes[off + 7]);
    let header = 8;
    if (size === 1) { size = Number(view.getBigUint64(off + 8)); header = 16; }
    else if (size === 0) size = end - off;
    if (size < 8 || off + size > end) break;
    out.push({ type, start: off, end: off + size, payloadStart: off + header });
    off += size;
  }
  return out;
}

export function children(bytes, b) { return readBoxes(bytes, b.payloadStart, b.end); }
export function topBox(bytes, type) { return readBoxes(bytes).find((b) => b.type === type) || null; }
export function childOf(bytes, b, type) { return children(bytes, b).find((x) => x.type === type) || null; }
export function slice(bytes, b, from = b.start) { return bytes.subarray(from, b.end); }

function viewOf(bytes) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); }

// ---------------------------------------------------------------------------
// 读取 moov 级 mdta 元数据（keys + ilst），兼容 moov/meta 与 moov/udta/meta 两种位置
// ---------------------------------------------------------------------------

function parseMetaBox(bytes, meta) {
  // ISO 的 meta 是 FullBox（前 4 字节 version/flags），QuickTime 的 meta 不是；
  // 判断 payload 开头能否读出合法的子盒子。
  const looksBox = (off) => {
    if (off + 8 > meta.end) return false;
    const view = viewOf(bytes);
    const size = view.getUint32(off);
    if (size < 8 || off + size > meta.end) return false;
    for (let i = 4; i < 8; i++) { const c = bytes[off + i]; if (c < 0x20 || c > 0x7e) return false; }
    return true;
  };
  let ps = meta.payloadStart;
  if (!looksBox(ps) && looksBox(ps + 4)) ps = ps + 4;
  const kids = readBoxes(bytes, ps, meta.end);
  const out = {};
  const keysBox = kids.find((k) => k.type === 'keys');
  const ilstBox = kids.find((k) => k.type === 'ilst');
  if (!keysBox || !ilstBox) return out;
  const view = viewOf(bytes);
  const keys = [];
  let off = keysBox.payloadStart + 8;
  while (off + 8 <= keysBox.end) {
    const size = view.getUint32(off);
    if (size < 8 || off + size > keysBox.end) break;
    keys.push(td.decode(bytes.subarray(off + 8, off + size)));
    off += size;
  }
  for (const item of readBoxes(bytes, ilstBox.payloadStart, ilstBox.end)) {
    const index = view.getUint32(item.start + 4);
    const key = keys[index - 1];
    if (!key) continue;
    const data = readBoxes(bytes, item.payloadStart, item.end).find((x) => x.type === 'data');
    if (!data) continue;
    const typeIndicator = view.getUint32(data.payloadStart) & 0xffffff;
    const raw = bytes.subarray(data.payloadStart + 8, data.end);
    out[key] = typeIndicator === 1 ? td.decode(raw) : raw;
  }
  return out;
}

export function readMdtaTags(bytes, moov) {
  const kids = children(bytes, moov);
  let meta = kids.find((b) => b.type === 'meta');
  if (!meta) {
    const udta = kids.find((b) => b.type === 'udta');
    if (udta) meta = children(bytes, udta).find((b) => b.type === 'meta');
  }
  return meta ? parseMetaBox(bytes, meta) : {};
}

export function readMvhd(bytes, moov) {
  const mvhd = childOf(bytes, moov, 'mvhd');
  if (!mvhd) return null;
  const view = viewOf(bytes);
  const p = mvhd.payloadStart;
  const version = bytes[p];
  let creation, timescale, duration;
  if (version === 1) {
    creation = Number(view.getBigUint64(p + 4));
    timescale = view.getUint32(p + 20);
    duration = Number(view.getBigUint64(p + 24));
  } else {
    creation = view.getUint32(p + 4);
    timescale = view.getUint32(p + 12);
    duration = view.getUint32(p + 16);
  }
  const nextTrackId = view.getUint32(mvhd.end - 4);
  return { box: mvhd, version, creation, timescale, duration, nextTrackId, durationSec: duration / timescale };
}

// Mac/QuickTime 纪元：1904-01-01 UTC
const MAC_EPOCH_OFFSET = 2082844800; // 1904 -> 1970 的秒数

export function macToDate(macSeconds) {
  if (!macSeconds) return null;
  return new Date((macSeconds - MAC_EPOCH_OFFSET) * 1000);
}

export function dateToMac(date) {
  return Math.round(date.getTime() / 1000) + MAC_EPOCH_OFFSET;
}

// ---------------------------------------------------------------------------
// 源视频分析
// ---------------------------------------------------------------------------

// 容器能解析不代表某个输出目标支持该编码；兼容性按目标格式分别判断。
export const APPLE_VIDEO_CODECS = new Set(['hvc1', 'hev1', 'avc1', 'avc3']);
export const APPLE_AUDIO_CODECS = new Set(['mp4a', 'alac', 'sowt', 'twos', 'in24', 'in32', 'fl32', 'fl64', 'ulaw', 'alaw', 'lpcm', '.mp3', 'ac-3', 'ec-3']);
// Android Motion Photo 1.0 规范允许 AV1，但本实现尚未用真实 AV1 样本通过 Media3 / Android 读取验证，
// 因此暂不把 av01 放入可转换白名单；等独立验证通过后再启用，避免解析层与转换层判断不一致。
export const ANDROID_VIDEO_CODECS = new Set(['avc1', 'avc3', 'hvc1', 'hev1']);
export const ANDROID_AUDIO_CODECS = new Set(['mp4a']);

export function targetSupport(info, target = 'apple') {
  const video = info && info.video;
  const audio = info && info.audio;
  if (!video) return { ok: false, reason: '没有找到视频轨道' };
  if (target === 'android') {
    if (!ANDROID_VIDEO_CODECS.has(video.codec)) {
      return { ok: false, reason: `Android Motion Photo 1.0 当前只支持 H.264 / HEVC 视频轨（AV1 尚未通过独立验证，暂不启用），当前视频编码是 ${video.codec || '未知'}` };
    }
    if (audio && !ANDROID_AUDIO_CODECS.has(audio.codec)) {
      const pcm = new Set(['twos', 'sowt', 'lpcm', 'in24', 'in32', 'fl32', 'fl64']);
      const label = pcm.has(audio.codec) ? `PCM（${audio.codec}）` : (audio.codec || '未知');
      return { ok: false, reason: `Android 动态照片规范只写了 AAC 音频，当前音轨是 ${label}；需要先用外部工具把音频转成 AAC 再试，或改用 Apple 实况照片（.pvt.zip）` };
    }
    return { ok: true, reason: '' };
  }
  if (!APPLE_VIDEO_CODECS.has(video.codec)) {
    return { ok: false, reason: `视频编码 ${video.codec || '未知'} 装不进 QuickTime（只支持 H.264 / HEVC）` };
  }
  if (audio && !APPLE_AUDIO_CODECS.has(audio.codec)) {
    return { ok: false, reason: `音频编码 ${audio.codec || '未知'} 装不进 QuickTime（只支持 AAC 等）` };
  }
  return { ok: true, reason: '' };
}

function readTrak(bytes, trak) {
  const view = viewOf(bytes);
  const kids = children(bytes, trak);
  const tkhd = kids.find((b) => b.type === 'tkhd');
  const mdia = kids.find((b) => b.type === 'mdia');
  if (!tkhd || !mdia) return null;
  const mdiaKids = children(bytes, mdia);
  const mdhd = mdiaKids.find((b) => b.type === 'mdhd');
  const hdlr = mdiaKids.find((b) => b.type === 'hdlr');
  const minf = mdiaKids.find((b) => b.type === 'minf');
  if (!hdlr || !minf) return null;
  const handler = String.fromCharCode(bytes[hdlr.payloadStart + 8], bytes[hdlr.payloadStart + 9], bytes[hdlr.payloadStart + 10], bytes[hdlr.payloadStart + 11]);

  const tkhdP = tkhd.payloadStart;
  const tver = bytes[tkhdP];
  const trackId = view.getUint32(tkhdP + (tver === 1 ? 20 : 12));
  const matrixOff = tkhdP + (tver === 1 ? 48 : 40);
  const m = [];
  for (let i = 0; i < 9; i++) m.push(view.getInt32(matrixOff + i * 4));
  const width = view.getUint32(tkhd.end - 8) / 65536;
  const height = view.getUint32(tkhd.end - 4) / 65536;

  let timescale = 0, duration = 0;
  if (mdhd) {
    const p = mdhd.payloadStart;
    if (bytes[p] === 1) { timescale = view.getUint32(p + 20); duration = Number(view.getBigUint64(p + 24)); }
    else { timescale = view.getUint32(p + 12); duration = view.getUint32(p + 16); }
  }

  const minfKids = children(bytes, minf);
  const stbl = minfKids.find((b) => b.type === 'stbl');
  const result = { trackId, handler, width, height, matrix: m, timescale, duration, codec: null, keyframes: [], sampleCount: 0, syncAll: true, fps: null, variableFrameRate: null };
  if (!stbl) return result;
  const st = children(bytes, stbl);
  const stsd = st.find((b) => b.type === 'stsd');
  if (stsd) {
    const entries = readBoxes(bytes, stsd.payloadStart + 8, stsd.end);
    if (entries[0]) result.codec = entries[0].type;
  }
  // 关键帧
  const stts = st.find((b) => b.type === 'stts');
  const stss = st.find((b) => b.type === 'stss');
  const stsz = st.find((b) => b.type === 'stsz');
  if (stsz) result.sampleCount = view.getUint32(stsz.payloadStart + 8);
  const pts = [];
  if (stts) {
    const count = view.getUint32(stts.payloadStart + 4);
    let t = 0, idx = 0;
    let uniform = true;
    let firstDelta = null;
    for (let i = 0; i < count && i < 100000; i++) {
      const c = view.getUint32(stts.payloadStart + 8 + i * 8);
      const d = view.getUint32(stts.payloadStart + 12 + i * 8);
      if (c > 0) {
        if (firstDelta == null) firstDelta = d;
        else if (d !== firstDelta) uniform = false;
      }
      for (let j = 0; j < c && idx < result.sampleCount; j++, idx++) { pts.push(t); t += d; }
    }
    if (timescale && result.sampleCount > 0) {
      const durSec = duration > 0 ? duration / timescale : (pts.length ? (pts[pts.length - 1] + (firstDelta || 0)) / timescale : 0);
      if (durSec > 0) result.fps = Math.round((result.sampleCount / durSec) * 1000) / 1000;
      if (firstDelta != null) result.variableFrameRate = !uniform;
    }
  }
  if (stss && timescale) {
    const count = view.getUint32(stss.payloadStart + 4);
    for (let i = 0; i < count; i++) {
      const sampleNo = view.getUint32(stss.payloadStart + 8 + i * 4); // 1-based
      const p = pts[sampleNo - 1];
      if (p !== undefined) result.keyframes.push(p / timescale);
    }
    result.syncAll = false;
  } else if (pts.length && timescale) {
    // 没有 stss 表示所有帧都是同步帧
    result.keyframes = [0];
    result.syncAll = true;
  }
  return result;
}

function readMatrixRotation(m) {
  const toFixed = (x) => x / 65536;
  const a = toFixed(m[0]), b = toFixed(m[1]);
  let deg = Math.round(Math.atan2(b, a) * 180 / Math.PI);
  deg = ((deg % 360) + 360) % 360;
  return deg;
}

// ISO6709 坐标串转 {lat, lon, alt}
export function parseIso6709(input) {
  if (!input || typeof input !== 'string') return null;
  const s = input.trim().replace(/^\/+|\/+$/g, '').replace(/\//g, '');
  const m = s.match(/^([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)?(?:\+?CF|CRS.*)?$/i);
  if (!m) return null;
  const conv = (raw, isLat) => {
    const sign = raw[0] === '-' ? -1 : 1;
    const body = raw.slice(1);
    const dot = body.indexOf('.');
    const intPart = dot >= 0 ? body.slice(0, dot) : body;
    const frac = dot >= 0 ? Number('0' + body.slice(dot)) : 0;
    if (isLat) {
      if (intPart.length === 2) return sign * (Number(body));
      if (intPart.length === 4) { const d = Number(intPart.slice(0, 2)); const mm = Number(intPart.slice(2)) + frac; return sign * (d + mm / 60); }
      if (intPart.length === 6) { const d = Number(intPart.slice(0, 2)); const mi = Number(intPart.slice(2, 4)); const sec = Number(intPart.slice(4)) + frac; return sign * (d + mi / 60 + sec / 3600); }
    } else {
      if (intPart.length === 3) return sign * (Number(body));
      if (intPart.length === 5) { const d = Number(intPart.slice(0, 3)); const mm = Number(intPart.slice(3)) + frac; return sign * (d + mm / 60); }
      if (intPart.length === 7) { const d = Number(intPart.slice(0, 3)); const mi = Number(intPart.slice(3, 5)); const sec = Number(intPart.slice(5)) + frac; return sign * (d + mi / 60 + sec / 3600); }
    }
    return sign * Number(body);
  };
  const lat = conv(m[1], true);
  const lon = conv(m[2], false);
  let alt = null;
  if (m[3]) alt = Number(m[3]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon, alt };
}

function findUdtaXyz(bytes, moov) {
  // ©xyz 文本：ISO6709 坐标，Android / 部分相机写在 udta 里
  const visit = (parent) => {
    for (const b of children(bytes, parent)) {
      if (b.type === '\u00a9xyz' || b.type === 'xyz ') {
        const raw = bytes.subarray(b.payloadStart + 4, b.end); // 2 字节长度 + 2 字节语言
        const text = td.decode(raw).replace(/\0+$/, '');
        if (text) return text;
      }
    }
    return null;
  };
  const kids = children(bytes, moov);
  for (const k of kids) {
    if (k.type === 'udta') { const r = visit(k); if (r) return r; }
    if (k.type === 'trak') {
      const udta = children(bytes, k).find((x) => x.type === 'udta');
      if (udta) { const r = visit(udta); if (r) return r; }
    }
  }
  return null;
}

export function analyzeSource(bytes) {
  const top = readBoxes(bytes);
  const ftyp = top.find((b) => b.type === 'ftyp');
  const moov = top.find((b) => b.type === 'moov');
  if (!ftyp || !moov) return { ok: false, reason: 'not-bmff' };
  const major = String.fromCharCode(bytes[ftyp.payloadStart], bytes[ftyp.payloadStart + 1], bytes[ftyp.payloadStart + 2], bytes[ftyp.payloadStart + 3]);
  const mvhd = readMvhd(bytes, moov);
  const traks = children(bytes, moov).filter((b) => b.type === 'trak').map((t) => readTrak(bytes, t)).filter(Boolean);
  const video = traks.find((t) => t.handler === 'vide') || null;
  const audio = traks.find((t) => t.handler === 'soun') || null;

  const tags = readMdtaTags(bytes, moov);
  const qt = (k) => (typeof tags['com.apple.quicktime.' + k] === 'string' ? tags['com.apple.quicktime.' + k] : null);
  let location = qt('location.ISO6709') || null;
  if (!location) location = findUdtaXyz(bytes, moov);
  let created = qt('creationdate') || null;
  let make = qt('make') || null;
  let model = qt('model') || null;
  let software = qt('software') || null;
  // ©mak / ©mod / ©swr 之类再看一眼 udta
  const udta = children(bytes, moov).find((b) => b.type === 'udta');
  if (udta) {
    for (const b of children(bytes, udta)) {
      const name = b.type;
      const text = () => td.decode(bytes.subarray(b.payloadStart + 4, b.end)).replace(/\0+$/, '');
      if (name === '\u00a9mak' && !make) make = text();
      if (name === '\u00a9mod' && !model) model = text();
      if (name === '\u00a9swr' && !software) software = text();
      if (name === '\u00a9day' && !created) created = text();
    }
  }
  let creationDate = null;
  if (mvhd && mvhd.creation) {
    const d = macToDate(mvhd.creation);
    if (d && d.getTime() > 0) creationDate = d.toISOString();
  }
  if (created && !creationDate) {
    const t = new Date(created.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
    if (!Number.isNaN(t.getTime())) creationDate = t.toISOString();
  }

  const appleSupport = targetSupport({ video, audio }, 'apple');
  const androidSupport = targetSupport({ video, audio }, 'android');

  return {
    ok: true,
    brand: major,
    duration: mvhd ? mvhd.durationSec : 0,
    timescale: mvhd ? mvhd.timescale : 1000,
    mvhd,
    video,
    audio,
    traks,
    rotation: video ? readMatrixRotation(video.matrix) : 0,
    targets: { apple: appleSupport, android: androidSupport },
    // compatible / reason 保留为 Apple 兼容字段，供旧调用方过渡；新代码按 targets 或 targetSupport() 判断。
    compatible: appleSupport.ok,
    reason: appleSupport.reason,
    metadata: { creationDate, creationRaw: created || null, location, make, model, software, tags },
  };
}

// ---------------------------------------------------------------------------
// 写入 live photo 元数据
// ---------------------------------------------------------------------------

const STILL_KEY = 'com.apple.quicktime.still-image-time';
const STILL_DATATYPE = 'com.apple.metadata.datatype.int8';
const STILL_SAMPLE = cat(u32(9), u32(1), u8(0xff));

export function buildMetaBox(entries, hdlrHandler = 'mdta') {
  // entries: [{key, value}]，value 为字符串。用于没有现成 meta 时的兜底。
  const keys = [];
  const items = [];
  entries.forEach((e, i) => {
    const keyBytes = ascii(e.key);
    keys.push(u32(8 + 4 + keyBytes.length), ascii('mdta'), keyBytes);
    const val = ascii(e.value);
    const dataBox = box('data', u32(1), u32(0), val); // type 1 = UTF-8
    items.push(cat(u32(dataBox.length + 8), u32(i + 1), dataBox));
  });
  const keysBox = fullbox('keys', 0, 0, u32(entries.length), ...keys);
  const ilstBox = box('ilst', ...items);
  const hdlr = fullbox('hdlr', 0, 0, u32(0), ascii(hdlrHandler), u32(0), u32(0), u32(0), u8(0));
  return fullbox('meta', 0, 0, hdlr, keysBox, ilstBox);
}

// 从 meta 盒里删掉指定的 mdta 键（重建 keys 与 ilst，保留其它条目的原始字节）
function rebuildMetaWithout(bytes, meta, dropSet) {
  if (!meta) return null;
  const looksBox = (off) => {
    if (off + 8 > meta.end) return false;
    const view = viewOf(bytes);
    const size = view.getUint32(off);
    if (size < 8 || off + size > meta.end) return false;
    for (let i = 4; i < 8; i++) { const c = bytes[off + i]; if (c < 0x20 || c > 0x7e) return false; }
    return true;
  };
  let ps = meta.payloadStart;
  if (!looksBox(ps) && looksBox(ps + 4)) ps = ps + 4;
  const kids = readBoxes(bytes, ps, meta.end);
  const hdlr = kids.find((k) => k.type === 'hdlr');
  const keysBox = kids.find((k) => k.type === 'keys');
  const ilstBox = kids.find((k) => k.type === 'ilst');
  if (!keysBox || !ilstBox) return null;
  const view = viewOf(bytes);
  const names = [];
  const rawKeyEntries = [];
  let off = keysBox.payloadStart + 8;
  while (off + 8 <= keysBox.end) {
    const size = view.getUint32(off);
    if (size < 8 || off + size > keysBox.end) break;
    rawKeyEntries.push(bytes.subarray(off, off + size));
    names.push(td.decode(bytes.subarray(off + 8, off + size)));
    off += size;
  }
  const remap = new Map();
  const keptEntries = [];
  names.forEach((name, i) => {
    if (dropSet.has(name)) return;
    remap.set(i + 1, keptEntries.length + 1);
    keptEntries.push(rawKeyEntries[i]);
  });
  const keptItems = [];
  for (const item of readBoxes(bytes, ilstBox.payloadStart, ilstBox.end)) {
    const oldIdx = view.getUint32(item.start + 4);
    const nIdx = remap.get(oldIdx);
    if (!nIdx) continue;
    const raw = bytes.slice(item.start, item.end);
    new DataView(raw.buffer).setUint32(4, nIdx);
    keptItems.push(raw);
  }
  const keysNew = fullbox('keys', 0, 0, u32(keptEntries.length), ...keptEntries);
  const ilstNew = box('ilst', ...keptItems);
  // hdlr 要带上盒子头，不能只塞 payload
  const hdlrBox = hdlr ? box('hdlr', bytes.subarray(hdlr.payloadStart, hdlr.end)) : box('hdlr', u32(0), ascii('mdta'), u32(0), u32(0), u32(0), u8(0));
  return fullbox('meta', 0, 0, hdlrBox, keysNew, ilstNew);
}

function buildStillTrack({ trackId, videoTrackId, timescale, duration, stillTicks, creationTime, chunkOffset }) {
  const matrix = cat(u32(0x00010000), u32(0), u32(0), u32(0), u32(0x00010000), u32(0), u32(0), u32(0), u32(0x40000000));
  const tkhd = fullbox('tkhd', 0, 0x000007,
    u32(creationTime), u32(creationTime), u32(trackId), u32(0), u32(duration),
    u32(0), u32(0), u16(0), u16(0), u16(0x0100), u16(0),
    matrix, u32(0), u32(0));

  const edits = [];
  const t = Math.max(0, Math.min(stillTicks, duration - 1));
  if (stillTicks > 0 && duration > 0) {
    edits.push(u32(t), i32(-1), u32(0x00010000));
    edits.push(u32(Math.max(0, duration - t)), u32(0), u32(0x00010000));
  } else {
    edits.push(u32(duration), u32(0), u32(0x00010000));
  }
  const elst = fullbox('elst', 0, 0, u32(edits.length / 3), ...edits);
  const edts = box('edts', elst);

  const tref = box('tref', box('cdsc', u32(videoTrackId)), box('cdep', u32(videoTrackId)));

  const mdhd = fullbox('mdhd', 0, 0, u32(creationTime), u32(creationTime), u32(timescale), u32(duration), u16(0x55c4), u16(0));
  const handlerName = 'Core Media Metadata';
  const hdlr = fullbox('hdlr', 0, 0, ascii('mhlr'), ascii('meta'), ascii('appl'), u32(0), u32(0), u8(handlerName.length), ascii(handlerName));

  // gmin：版本 0 + 3 字节标志 + 图形模式 64（ditherCopy） + 3 个 0x8000 的 opColor + balance 0 + 2 字节保留
  const gmin = box('gmin', u8(0), u8(0, 0, 0), u16(64), u16(0x8000), u16(0x8000), u16(0x8000), u16(0), u16(0));
  const gmhd = box('gmhd', gmin);
  const dinf = box('dinf', fullbox('dref', 0, 0, u32(1), fullbox('url ', 0, 1)));

  const keyd = box('keyd', ascii('mdta'), ascii(STILL_KEY));
  const dtyp = box('dtyp', u32(1), ascii(STILL_DATATYPE));
  const keyAtom = cat(u32(8 + keyd.length + dtyp.length), u32(1), keyd, dtyp); // 类型就是 local_key_id = 1
  const keysBox = box('keys', keyAtom);
  const mebx = box('mebx', new Uint8Array(6), u16(1), keysBox);

  const stsd = fullbox('stsd', 0, 0, u32(1), mebx);
  const stts = fullbox('stts', 0, 0, u32(1), u32(1), u32(duration));
  const stsc = fullbox('stsc', 0, 0, u32(1), u32(1), u32(1), u32(1));
  const stsz = fullbox('stsz', 0, 0, u32(STILL_SAMPLE.length), u32(1));
  const stco = fullbox('stco', 0, 0, u32(1), u32(chunkOffset));
  const stbl = box('stbl', stsd, stts, stsc, stsz, stco);
  const minf = box('minf', gmhd, dinf, stbl);
  const mdia = box('mdia', mdhd, hdlr, minf);
  return box('trak', tkhd, edts, tref, mdia);
}

/**
 * 在 ffmpeg 输出的 MOV（moov 在文件末尾）里：
 *  - 把 udta/meta 挪到 moov/meta（Apple 自己的位置）
 *  - 追加一条 mebx still-image-time 元数据轨道（edts 空编辑定位到封面帧时间）
 *  - 文件尾部追加一个 mdat 存 9 字节样本
 */
export function injectLivePhoto(movBytes, { stillTimeSec = 0, uuid = '', createTime = null } = {}) {
  const top = readBoxes(movBytes);
  const moov = top.find((b) => b.type === 'moov');
  if (!moov) throw new Error('MOV 里没有 moov');
  if (moov.end !== movBytes.length) throw new Error('moov 不在文件末尾，无法安全注入');
  const createMac = createTime ? dateToMac(createTime) : 0;

  const mvhd = readMvhd(movBytes, moov);
  const { timescale, duration, nextTrackId } = mvhd;
  const kids = children(movBytes, moov);
  const traks = kids.filter((b) => b.type === 'trak');
  const trakInfos = traks.map((t) => readTrak(movBytes, t)).filter(Boolean);
  const videoTrak = trakInfos.find((t) => t.handler === 'vide');
  if (!videoTrak) throw new Error('MOV 里没有视频轨');
  let maxTrackId = 0;
  for (const t of trakInfos) maxTrackId = Math.max(maxTrackId, t.trackId);
  const newTrackId = Math.max(maxTrackId + 1, nextTrackId || 0);

  // 处理 meta：从 udta 里拿出来
  let metaBoxBytes = null;
  const udta = kids.find((b) => b.type === 'udta');
  if (udta) {
    for (const m of children(movBytes, udta)) {
      if (m.type === 'meta') { metaBoxBytes = movBytes.slice(m.start, m.end); break; }
    }
  }
  if (!metaBoxBytes) {
    const m = kids.find((b) => b.type === 'meta');
    if (m) metaBoxBytes = movBytes.slice(m.start, m.end);
  }
  if (!metaBoxBytes && uuid) {
    metaBoxBytes = buildMetaBox([{ key: 'com.apple.quicktime.content.identifier', value: uuid }]);
  }
  if (metaBoxBytes) {
    // ffmpeg 会把源容器的 major_brand 等字段也写进 mdta，这里清掉，免得和 ftyp 里的品牌混在一起
    try {
      const mb = readBoxes(metaBoxBytes)[0];
      const rebuilt = rebuildMetaWithout(metaBoxBytes, mb, new Set(['major_brand', 'minor_version', 'compatible_brands']));
      if (rebuilt) metaBoxBytes = rebuilt;
    } catch { /* 过滤失败就保持原样 */ }
  }

  const stillTicks = Math.round(Math.max(0, stillTimeSec) * timescale);
  const creationTime = mvhd.creation || 0;
  const prefix = movBytes.subarray(0, moov.start);

  const assemble = (chunkOffset) => {
    const newTrak = buildStillTrack({
      trackId: newTrackId, videoTrackId: videoTrak.trackId, timescale, duration,
      stillTicks, creationTime, chunkOffset,
    });
    const outKids = [];
    let trakInserted = false;
    for (const k of kids) {
      if (k.type === 'meta') continue;
      if (k.type === 'udta') {
        const rest = children(movBytes, k).filter((c) => c.type !== 'meta');
        if (!trakInserted) { outKids.push(newTrak); trakInserted = true; }
        if (rest.length) {
          outKids.push(box('udta', ...rest.map((c) => movBytes.subarray(c.start, c.end))));
        }
        continue;
      }
      if (k.type === 'trak') {
        outKids.push(movBytes.subarray(k.start, k.end));
        continue;
      }
      if (k.type === 'mvhd') {
        const mv = movBytes.slice(k.start, k.end);
        const mvView = new DataView(mv.buffer);
        mvView.setUint32(mv.length - 4, newTrackId + 1);
        if (createMac) {
          // 把 mvhd 的创建/修改时间改成拍摄时间（Mac 纪元，UTC 秒）
          const p = k.payloadStart - k.start;
          if (mv[p] === 1) {
            mvView.setBigUint64(p + 4, BigInt(createMac));
            mvView.setBigUint64(p + 12, BigInt(createMac));
          } else {
            mvView.setUint32(p + 4, createMac >>> 0);
            mvView.setUint32(p + 8, createMac >>> 0);
          }
        }
        outKids.push(mv);
        continue;
      }
      outKids.push(movBytes.subarray(k.start, k.end));
    }
    if (!trakInserted) outKids.push(newTrak);
    if (metaBoxBytes) outKids.push(metaBoxBytes);
    return box('moov', ...outKids);
  };

  const draft = assemble(0);
  const chunkOffset = prefix.length + draft.length + 8;
  const moovBytes = assemble(chunkOffset);
  if (moovBytes.length !== draft.length) throw new Error('moov 体积不一致');
  const sampleMdat = box('mdat', STILL_SAMPLE);
  return cat(prefix, moovBytes, sampleMdat);
}

// ---------------------------------------------------------------------------
// 读取 / 自检：把结果重新解析一遍
// ---------------------------------------------------------------------------

export function inspectLivePhoto(bytes) {
  const top = readBoxes(bytes);
  const moov = top.find((b) => b.type === 'moov');
  const res = { hasMoov: !!moov, contentId: null, metaAtMoov: false, stillTrack: null, videoCodec: null, timescale: 0, durationSec: 0 };
  if (!moov) return res;
  const mvhd = readMvhd(bytes, moov);
  res.timescale = mvhd.timescale;
  res.durationSec = mvhd.durationSec;
  const kids = children(bytes, moov);
  const meta = kids.find((b) => b.type === 'meta');
  res.metaAtMoov = !!meta;
  const tags = readMdtaTags(bytes, moov);
  if (typeof tags['com.apple.quicktime.content.identifier'] === 'string') res.contentId = tags['com.apple.quicktime.content.identifier'];

  const view = viewOf(bytes);
  for (const trak of kids.filter((k) => k.type === 'trak')) {
    const info = readTrak(bytes, trak);
    if (!info) continue;
    if (info.handler === 'vide' && !res.videoCodec) res.videoCodec = info.codec;
    if (info.handler !== 'meta') continue;
    const raw = td.decode(bytes.subarray(trak.payloadStart, trak.end));
    if (!raw.includes(STILL_KEY)) continue;
    // 读样本
    const mdia = childOf(bytes, trak, 'mdia');
    const minf = mdia ? childOf(bytes, mdia, 'minf') : null;
    const stbl = minf ? childOf(bytes, minf, 'stbl') : null;
    let sample = null;
    let sampleHeaderWord = 0, sampleKeyId = 0;
    if (stbl) {
      const stco = childOf(bytes, stbl, 'stco');
      const stsz = childOf(bytes, stbl, 'stsz');
      if (stco && stsz) {
        const sampleOffset = view.getUint32(stco.payloadStart + 8);
        const sampleSize = view.getUint32(stsz.payloadStart + 4);
        sample = bytes.subarray(sampleOffset, sampleOffset + sampleSize);
        if (sample && sample.length >= 8) {
          const dv = new DataView(sample.buffer, sample.byteOffset, sample.length);
          sampleHeaderWord = dv.getUint32(0);
          sampleKeyId = dv.getUint32(4);
        }
      }
    }
    // 由 elst 推封面时间
    let stillSec = null;
    const edts = childOf(bytes, trak, 'edts');
    if (edts) {
      const elst = childOf(bytes, edts, 'elst');
      if (elst) {
        const count = view.getUint32(elst.payloadStart + 4);
        let empty = 0;
        for (let i = 0; i < count; i++) {
          const seg = view.getUint32(elst.payloadStart + 8 + i * 12);
          const mediaTime = view.getInt32(elst.payloadStart + 12 + i * 12);
          if (mediaTime === -1) { empty += seg; continue; }
          stillSec = (empty + 0 - mediaTime) / mvhd.timescale;
          break;
        }
      }
    }
    res.stillTrack = {
      found: true,
      hasKey: raw.includes(STILL_KEY),
      sampleSize: sample ? sample.length : 0,
      sampleKeyId,
      sampleHeaderOk: sampleHeaderWord === 9,
      sampleValue: sample && sample.length >= 9 ? sample[8] : null,
      sampleOk: !!sample && sample.length === 9 && sampleHeaderWord === 9 && sampleKeyId === 1 && sample[8] === 0xff,
      stillSec,
    };
  }
  return res;
}