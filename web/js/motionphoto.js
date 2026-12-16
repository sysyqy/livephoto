// Android Motion Photo Format 1.0：JPEG（EXIF + XMP）后面直接追加 MP4。
// 规范：https://developer.android.com/media/platform/motion-photo-format

import { analyzeSource, ascii, cat, td } from './mp4.js';

const XMP_MAGIC = 'http://ns.adobe.com/xap/1.0/\0';
const CAMERA_NS = 'http://ns.google.com/photos/1.0/camera/';
const CONTAINER_NS = 'http://ns.google.com/photos/1.0/container/';
const ITEM_NS = 'http://ns.google.com/photos/1.0/container/item/';

export function buildMotionPhotoXmp({ videoLength, presentationTimestampUs = -1 }) {
  const len = Math.round(Number(videoLength));
  if (!Number.isFinite(len) || len <= 0) throw new Error('Motion Photo 视频长度无效');
  const ts = Number.isFinite(presentationTimestampUs) ? Math.max(-1, Math.round(presentationTimestampUs)) : -1;
  return `<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="LivePhoto">
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about=""
  xmlns:GCamera="${CAMERA_NS}"
  xmlns:Container="${CONTAINER_NS}"
  xmlns:Item="${ITEM_NS}"
  GCamera:MotionPhoto="1"
  GCamera:MotionPhotoVersion="1"
  GCamera:MotionPhotoPresentationTimestampUs="${ts}">
<Container:Directory>
<rdf:Seq>
<rdf:li rdf:parseType="Resource">
<Container:Item Item:Mime="image/jpeg" Item:Semantic="Primary" Item:Length="0" Item:Padding="0"/>
</rdf:li>
<rdf:li rdf:parseType="Resource">
<Container:Item Item:Mime="video/mp4" Item:Semantic="MotionPhoto" Item:Length="${len}"/>
</rdf:li>
</rdf:Seq>
</Container:Directory>
</rdf:Description>
</rdf:RDF>
</x:xmpmeta>`;
}

function xmpSegment(xml) {
  const payload = cat(ascii(XMP_MAGIC), new TextEncoder().encode(xml));
  if (payload.length + 2 > 0xffff) throw new Error('XMP 元数据超过 JPEG APP1 上限');
  const head = new Uint8Array([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]);
  return cat(head, payload);
}

/** 把 XMP APP1 插进 JPEG；已有 XMP APP1 就替换，不碰原有 EXIF。 */
export function insertXmpIntoJpeg(jpegBytes, xml) {
  if (jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) throw new Error('不是 JPEG 数据');
  const seg = xmpSegment(xml);
  let off = 2;
  let insertAt = 2;
  while (off + 4 <= jpegBytes.length) {
    if (jpegBytes[off] !== 0xff) break;
    const marker = jpegBytes[off + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const segLen = (jpegBytes[off + 2] << 8) | jpegBytes[off + 3];
    const segEnd = off + 2 + segLen;
    if (marker === 0xe0 || marker === 0xe1) insertAt = segEnd;
    if (marker === 0xe1) {
      const start = off + 4;
      const magic = td.decode(jpegBytes.subarray(start, Math.min(start + XMP_MAGIC.length, segEnd)));
      if (magic === XMP_MAGIC) return cat(jpegBytes.subarray(0, off), seg, jpegBytes.subarray(segEnd));
    }
    off = segEnd;
  }
  // 插在现有 APP0/APP1 之后、其它段之前；不要放到 EOI 后面
  return cat(jpegBytes.subarray(0, insertAt), seg, jpegBytes.subarray(insertAt));
}

/** 从 JPEG 头部段里读出 XMP 文本（跳过 EXIF 等 APP1）。 */
export function readXmpFromJpeg(jpegBytes) {
  let off = 2;
  while (off + 4 <= jpegBytes.length) {
    if (jpegBytes[off] !== 0xff) break;
    const marker = jpegBytes[off + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const segLen = (jpegBytes[off + 2] << 8) | jpegBytes[off + 3];
    const segEnd = off + 2 + segLen;
    if (marker === 0xe1) {
      const start = off + 4;
      const magic = td.decode(jpegBytes.subarray(start, Math.min(start + XMP_MAGIC.length, segEnd)));
      if (magic === XMP_MAGIC) {
        return td.decode(jpegBytes.subarray(start + XMP_MAGIC.length, segEnd));
      }
    }
    off = segEnd;
  }
  return null;
}


export function parseMotionPhotoXmp(xml) {
  if (!xml) return null;
  const one = (name) => {
    const m = xml.match(new RegExp(`(?:[A-Za-z0-9_]+:)?${name}\\s*=\\s*"([^"]*)"`));
    return m ? m[1] : null;
  };
  const items = [];
  const re = /<(?:Container:)?Item\b([^>]*)\/?>/g;
  let m;
  while ((m = re.exec(xml))) {
    const b = m[1];
    const mi = b.match(/\bItem:Mime\s*=\s*"([^"]*)"/);
    const se = b.match(/\bItem:Semantic\s*=\s*"([^"]*)"/);
    const le = b.match(/\bItem:Length\s*=\s*"([^"]*)"/);
    const pa = b.match(/\bItem:Padding\s*=\s*"([^"]*)"/);
    items.push({
      mime: mi ? mi[1] : null,
      semantic: se ? se[1] : null,
      length: le ? Number(le[1]) : null,
      padding: pa ? Number(pa[1]) : 0,
    });
  }
  const motion = one('MotionPhoto');
  const version = one('MotionPhotoVersion');
  const ts = one('MotionPhotoPresentationTimestampUs');
  const dirOk = /<(?:Container:)?Directory\b/.test(xml) && /<rdf:Seq\b/.test(xml);
  return {
    motionPhoto: motion,
    version: version != null ? Number(version) : null,
    presentationTimestampUs: ts != null ? Number(ts) : null,
    hasDirectory: dirOk,
    items,
  };
}

function findJpegEnd(jpegBytes) {
  // 从 SOI 逐段走到 SOS，再在熵编码数据里找未转义的 FFD9。
  if (jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) return -1;
  let off = 2;
  while (off + 4 <= jpegBytes.length) {
    if (jpegBytes[off] !== 0xff) return -1;
    const marker = jpegBytes[off + 1];
    if (marker === 0xd9) return off + 2;
    if (marker === 0xda) {
      off += 2;
      break;
    }
    const segLen = (jpegBytes[off + 2] << 8) | jpegBytes[off + 3];
    if (segLen < 2) return -1;
    off += 2 + segLen;
  }
  for (; off + 1 < jpegBytes.length; off++) {
    if (jpegBytes[off] === 0xff && jpegBytes[off + 1] === 0xd9) return off + 2;
    if (jpegBytes[off] === 0xff && jpegBytes[off + 1] === 0x00) off++;
  }
  return -1;
}

/** 检查一个 .jpg 是否真的是 Motion Photo 1.0，返回 XMP、JPEG 与尾部 MP4。 */
export function inspectMotionPhoto(bytes) {
  if (!bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return { ok: false, reason: 'not-jpeg' };
  }
  const xml = readXmpFromJpeg(bytes);
  const meta = parseMotionPhotoXmp(xml);
  if (!meta) return { ok: false, reason: 'no-xmp' };
  if (meta.motionPhoto !== '1') return { ok: false, reason: 'not-motion-photo' };
  if (meta.version !== 1) return { ok: false, reason: 'bad-version' };
  const items = meta.items || [];
  const primary = items[0];
  const motion = items[items.length - 1];
  if (!primary || primary.semantic !== 'Primary' || primary.mime !== 'image/jpeg') return { ok: false, reason: 'bad-primary' };
  if (!motion || motion.semantic !== 'MotionPhoto' || motion.mime !== 'video/mp4') return { ok: false, reason: 'bad-motion-item' };
  if (!(motion.length > 0)) return { ok: false, reason: 'bad-length' };
  const videoStart = bytes.length - motion.length;
  if (videoStart <= 2) return { ok: false, reason: 'length-out-of-range' };
  const primaryBytes = bytes.subarray(0, videoStart);
  const videoBytes = bytes.subarray(videoStart);
  const jpegEnd = findJpegEnd(primaryBytes);
  if (jpegEnd !== primaryBytes.length) return { ok: false, reason: 'jpeg-end-mismatch', jpegEnd, videoStart };
  const videoAnalysis = analyzeSource(videoBytes);
  if (!videoAnalysis.ok || !videoAnalysis.video) return { ok: false, reason: 'bad-video' };
  return {
    ok: true,
    xmpXml: xml,
    xmp: meta,
    primaryBytes,
    videoBytes,
    videoStart,
    videoLength: motion.length,
    videoAnalysis,
    presentationTimestampUs: meta.presentationTimestampUs,
  };
}

/** 把带 XMP 的 JPEG 和 MP4 拼成 Motion Photo。 */
export function buildMotionPhoto({ jpegBytes, mp4Bytes, presentationTimestampUs = -1 }) {
  if (!mp4Bytes || !mp4Bytes.length) throw new Error('缺少 MP4 视频数据');
  const xmpXml = buildMotionPhotoXmp({ videoLength: mp4Bytes.length, presentationTimestampUs });
  const primary = insertXmpIntoJpeg(jpegBytes, xmpXml);
  const bytes = cat(primary, mp4Bytes);
  return { bytes, xmpXml };
}