// 给封面 JPEG 写入 EXIF：拍摄时间、GPS、Apple MakerNote 里的 assetIdentifier（和 MOV 共享的 UUID）。
// 自己拼 TIFF 结构，大端（MM）。

import { cat, ascii, u16, u32, td } from './mp4.js';

const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 };

function serializeIfd(entries, ifdStart) {
  const list = entries.slice().sort((a, b) => a.tag - b.tag);
  const n = list.length;
  const headerLen = 2 + n * 12 + 4;
  const table = [];
  const extra = [];
  let cursor = ifdStart + headerLen;
  for (const e of list) {
    const count = e.data.length / TYPE_SIZE[e.type];
    let valueField;
    if (e.data.length <= 4) {
      const pad = new Uint8Array(4);
      pad.set(e.data);
      valueField = pad;
    } else {
      valueField = u32(cursor);
      const padded = e.data.length % 2 === 1 ? cat(e.data, new Uint8Array(1)) : e.data;
      extra.push(padded);
      cursor += padded.length;
    }
    table.push(cat(u16(e.tag), u16(e.type), u32(count), valueField));
  }
  return cat(u16(n), ...table, u32(0), ...extra);
}

function dmsRationals(deg) {
  const abs = Math.abs(deg);
  let d = Math.floor(abs);
  const mFull = (abs - d) * 60;
  let m = Math.floor(mFull);
  let sNum = Math.round((mFull - m) * 60 * 10000);
  if (sNum >= 600000) { sNum = 0; m += 1; }
  if (m >= 60) { m = 0; d += 1; }
  return [cat(u32(d), u32(1)), cat(u32(m), u32(1)), cat(u32(sNum), u32(10000))];
}

function buildAppleMakerNote(uuid) {
  // 头部 14 字节：Apple iOS\0 + 0x0001 + MM；随后是一个相对 MakerNote 起点寻址的大端 IFD。
  const idBytes = ascii(uuid + '\0');
  const header = cat(ascii('Apple iOS'), new Uint8Array([0x00, 0x00, 0x01]), ascii('MM'));
  const valueOffset = header.length + 2 + 12 + 4;
  const entry = cat(u16(0x0011), u16(2), u32(idBytes.length), u32(valueOffset));
  return cat(header, u16(1), entry, u32(0), idBytes);
}

/**
 * @param {object} o
 * @param {string} [o.uuid]
 * @param {string} [o.dateTime]  "YYYY:MM:DD HH:MM:SS"（源视频拍摄地当地时间）
 * @param {string} [o.offset]    "+08:00"
 * @param {{lat:number,lon:number,alt?:number|null}} [o.gps]
 * @param {string} [o.make] @param {string} [o.model] @param {string} [o.software]
 * @param {number} [o.width] @param {number} [o.height]
 * @returns {Uint8Array} 完整的 APP1 段（含 FF E1 与长度）
 */
export function buildExifApp1(o) {
  const dt = o.dateTime ? ascii(o.dateTime + '\0') : null;
  const off = o.offset ? ascii(o.offset + '\0') : null;
  const makerNote = o.uuid ? buildAppleMakerNote(o.uuid) : null;
  const gps = o.gps && Number.isFinite(o.gps.lat) && Number.isFinite(o.gps.lon) ? o.gps : null;
  const dateStamp = o.dateTime ? ascii(o.dateTime.slice(0, 10).replace(/-/g, ':') + '\0') : null;

  const makeIfd0 = (exifStart, gpsStart) => {
    const list = [];
    // 设备厂商和机型只在源视频确实写了时才写入，不伪造 Apple / iPhone。
    if (o.make) list.push({ tag: 0x010f, type: 2, data: ascii(String(o.make) + '\0') });
    if (o.model) list.push({ tag: 0x0110, type: 2, data: ascii(String(o.model) + '\0') });
    list.push({ tag: 0x0112, type: 3, data: u16(1) });
    list.push({ tag: 0x0131, type: 2, data: ascii((o.software || 'LivePhoto') + '\0') });
    list.push({ tag: 0x8769, type: 4, data: u32(exifStart) });
    if (dt) list.push({ tag: 0x0132, type: 2, data: dt });
    if (gps) list.push({ tag: 0x8825, type: 4, data: u32(gpsStart) });
    return list;
  };

  const exifEntries = () => {
    const list = [
      { tag: 0x9000, type: 7, data: ascii('0232') },
      { tag: 0xa001, type: 3, data: u16(1) },
    ];
    if (dt) {
      list.push({ tag: 0x9003, type: 2, data: dt });
      list.push({ tag: 0x9004, type: 2, data: dt });
    }
    if (off) {
      list.push({ tag: 0x9010, type: 2, data: off });
      list.push({ tag: 0x9011, type: 2, data: off });
      list.push({ tag: 0x9012, type: 2, data: off });
    }
    if (makerNote) list.push({ tag: 0x927c, type: 7, data: makerNote });
    if (o.width) list.push({ tag: 0xa002, type: 4, data: u32(Math.round(o.width)) });
    if (o.height) list.push({ tag: 0xa003, type: 4, data: u32(Math.round(o.height)) });
    return list;
  };

  const gpsEntries = () => {
    const latR = dmsRationals(gps.lat);
    const lonR = dmsRationals(gps.lon);
    const alt = Number.isFinite(gps.alt) ? gps.alt : null;
    const list = [
      { tag: 0x0000, type: 1, data: new Uint8Array([2, 3, 0, 0]) },
      { tag: 0x0001, type: 2, data: ascii(gps.lat >= 0 ? 'N\0' : 'S\0') },
      { tag: 0x0002, type: 5, data: cat(...latR) },
      { tag: 0x0003, type: 2, data: ascii(gps.lon >= 0 ? 'E\0' : 'W\0') },
      { tag: 0x0004, type: 5, data: cat(...lonR) },
    ];
    if (alt !== null) {
      list.push({ tag: 0x0005, type: 1, data: new Uint8Array([alt < 0 ? 1 : 0]) });
      list.push({ tag: 0x0006, type: 5, data: cat(u32(Math.round(Math.abs(alt) * 100)), u32(100)) });
    }
    if (dateStamp) list.push({ tag: 0x001d, type: 2, data: dateStamp });
    return list;
  };

  const ifd0Start = 8;
  const size0 = serializeIfd(makeIfd0(0, 0), ifd0Start).length;
  const exifStart = ifd0Start + size0;
  const size1 = serializeIfd(exifEntries(), exifStart).length;
  const gpsStart = exifStart + size1;
  const size2 = gps ? serializeIfd(gpsEntries(), gpsStart).length : 0;

  const ifd0 = serializeIfd(makeIfd0(exifStart, gpsStart), ifd0Start);
  const exifIfd = serializeIfd(exifEntries(), exifStart);
  const gpsIfd = gps ? serializeIfd(gpsEntries(), gpsStart) : new Uint8Array(0);
  if (ifd0.length !== size0 || exifIfd.length !== size1 || gpsIfd.length !== size2) {
    throw new Error('EXIF 指针布局不一致');
  }
  const tiff = cat(ascii('MM'), u16(0x002a), u32(8), ifd0, exifIfd, gpsIfd);
  const payload = cat(ascii('Exif\0\0'), tiff);
  return cat(new Uint8Array([0xff, 0xe1]), u16(payload.length + 2), payload);
}

// 把 APP1 插到 JPEG 里（APP0 之后；若已有 Exif APP1 则替换）
export function insertExifIntoJpeg(jpegBytes, app1) {
  if (jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) throw new Error('不是 JPEG 数据');
  let off = 2;
  let insertAt = 2;
  while (off + 4 <= jpegBytes.length) {
    if (jpegBytes[off] !== 0xff) break;
    const marker = jpegBytes[off + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const segLen = (jpegBytes[off + 2] << 8) | jpegBytes[off + 3];
    const segEnd = off + 2 + segLen;
    if (marker === 0xe0) insertAt = segEnd;
    if (marker === 0xe1) {
      const isExif = jpegBytes[off + 4] === 0x45 && jpegBytes[off + 5] === 0x78 && jpegBytes[off + 6] === 0x69 && jpegBytes[off + 7] === 0x66;
      if (isExif) return cat(jpegBytes.subarray(0, off), app1, jpegBytes.subarray(segEnd));
    }
    off = segEnd;
  }
  return cat(jpegBytes.subarray(0, insertAt), app1, jpegBytes.subarray(insertAt));
}

function parseTiff(view, tiff) {
  if (view.getUint16(tiff) !== 0x4d4d) return null;
  const u16 = (o) => view.getUint16(o);
  const u32 = (o) => view.getUint32(o);
  const ifd = tiff + u32(tiff + 4);
  const findTag = (ifdStart, tag) => {
    const n = u16(ifdStart);
    for (let i = 0; i < n; i++) {
      const e = ifdStart + 2 + i * 12;
      if (u16(e) === tag) return { type: u16(e + 2), count: u32(e + 4), valueOffset: e + 8 };
    }
    return null;
  };
  const readAscii = (t) => {
    if (!t) return null;
    const o = t.count > 4 ? tiff + u32(t.valueOffset) : t.valueOffset;
    return td.decode(new Uint8Array(view.buffer, view.byteOffset + o, t.count)).replace(/\0+$/, '');
  };
  const exifPtr = findTag(ifd, 0x8769);
  if (!exifPtr) return null;
  const exifIfd = tiff + u32(exifPtr.valueOffset);
  const out = { dateTimeOriginal: readAscii(findTag(exifIfd, 0x9003)), offset: readAscii(findTag(exifIfd, 0x9010)), uuid: null, gps: null, make: readAscii(findTag(ifd, 0x010f)), model: readAscii(findTag(ifd, 0x0110)) };
  const mn = findTag(exifIfd, 0x927c);
  if (mn) {
    const mnStart = tiff + u32(mn.valueOffset);
    const head = td.decode(new Uint8Array(view.buffer, view.byteOffset + mnStart, 9));
    if (head === 'Apple iOS') {
      const mIfd = mnStart + 14;
      const n = u16(mIfd);
      for (let i = 0; i < n; i++) {
        const e = mIfd + 2 + i * 12;
        if (u16(e) !== 0x0011) continue;
        const count = u32(e + 4);
        const valOff = mnStart + u32(e + 8);
        out.uuid = td.decode(new Uint8Array(view.buffer, view.byteOffset + valOff, count)).replace(/\0+$/, '');
      }
    }
  }
  const gpsPtr = findTag(ifd, 0x8825);
  if (gpsPtr) {
    const g = tiff + u32(gpsPtr.valueOffset);
    const readRat = (t) => {
      if (!t) return null;
      const o = tiff + u32(t.valueOffset);
      const n = t.count;
      const parts = [];
      for (let i = 0; i < n; i++) {
        const num = u32(o + i * 8), den = u32(o + i * 8 + 4);
        parts.push(den ? num / den : 0);
      }
      return parts;
    };
    const latP = readRat(findTag(g, 0x0002));
    const lonP = readRat(findTag(g, 0x0004));
    const latRef = readAscii(findTag(g, 0x0001));
    const lonRef = readAscii(findTag(g, 0x0003));
    if (latP && lonP) {
      const lat = latP[0] + latP[1] / 60 + latP[2] / 3600;
      const lon = lonP[0] + lonP[1] / 60 + lonP[2] / 3600;
      out.gps = { lat: latRef === 'S' ? -lat : lat, lon: lonRef === 'W' ? -lon : lon };
    }
  }
  return out;
}

// 从最终 JPEG 里把 EXIF 读回来，自检用
export function readExifFromJpeg(jpegBytes) {
  const view = new DataView(jpegBytes.buffer, jpegBytes.byteOffset, jpegBytes.byteLength);
  let off = 2;
  while (off + 4 <= jpegBytes.length) {
    if (jpegBytes[off] !== 0xff) break;
    const marker = jpegBytes[off + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const segLen = view.getUint16(off + 2);
    const segEnd = off + 2 + segLen;
    if (marker === 0xe1) {
      const isExif = jpegBytes[off + 4] === 0x45 && jpegBytes[off + 5] === 0x78 && jpegBytes[off + 6] === 0x69 && jpegBytes[off + 7] === 0x66;
      if (isExif) return parseTiff(view, off + 10);
    }
    off = segEnd;
  }
  return null;
}