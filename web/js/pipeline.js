// 转换主管线：无损封装 → 写配对/元数据 → 生成封面 → 校验 → 打包。
// 所有数据都在浏览器里处理，不发起任何上传。

import { analyzeSource, injectLivePhoto, inspectLivePhoto, parseIso6709, readMdtaTags, readMvhd, topBox } from './mp4.js';
import { buildExifApp1, insertExifIntoJpeg, readExifFromJpeg } from './exif.js';
import { zipStore } from './zip.js';
import { getFFmpeg, exec, readBinary, safeDelete, onProgress } from './ffmpeg.js';
import { probeCoverJpeg, ffmpegCoverJpeg } from './cover.js';

export function makeUuid() {
  if (crypto.randomUUID) return crypto.randomUUID().toUpperCase();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const pad = (n, l = 2) => String(n).padStart(l, '0');

// 把源视频里的拍摄时间拆成 EXIF 需要的形式：当地时间的 "YYYY:MM:DD HH:MM:SS" + 时区偏移
export function resolveCaptureTime(meta) {
  const raw = meta.creationRaw;
  if (raw) {
    const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?$/);
    if (m) {
      const dateTime = `${m[1]}:${m[2]}:${m[3]} ${m[4]}:${m[5]}:${m[6] || '00'}`;
      let off = m[7] || '';
      if (!off || off === 'Z') {
        const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || '00'}${off}`);
        if (!Number.isNaN(d.getTime())) return localParts(d);
      } else {
        if (off.length === 5) off = off.slice(0, 3) + ':' + off.slice(3);
        // localDate 只用于文件命名：按拍摄地点的墙上时间拼一个本地 Date
        const localDate = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] || '00'));
        return { dateTime, offset: off, localDate };
      }
    }
  }
  if (meta.creationDate) {
    const d = new Date(meta.creationDate);
    if (!Number.isNaN(d.getTime()) && d.getFullYear() > 1971) return localParts(d);
  }
  return null;
}

function localParts(d) {
  const dateTime = `${d.getFullYear()}:${pad(d.getMonth() + 1)}:${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const mins = -d.getTimezoneOffset();
  const sign = mins >= 0 ? '+' : '-';
  const abs = Math.abs(mins);
  return { dateTime, offset: `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`, localDate: d };
}

export function formatIso6709(gps) {
  if (!gps) return null;
  const f = (v, intDigits) => {
    const sign = v < 0 ? '-' : '+';
    const abs = Math.abs(v);
    const int = Math.floor(abs).toString().padStart(intDigits, '0');
    const frac = (abs - Math.floor(abs)).toFixed(5).slice(1); // ".12345"
    return sign + int + frac;
  };
  const alt = gps.alt == null ? '+000.000' : `${gps.alt < 0 ? '-' : '+'}${Math.abs(gps.alt).toFixed(3).padStart(7, '0')}`;
  return `${f(gps.lat, 2)}${f(gps.lon, 3)}${alt}/`;
}

// 在给定窗口里挑一个离用户起点最近、且不超出视频末尾的关键帧作为无损剪切的起点
export function resolveClip(analysis, desiredStart, desiredLength) {
  const duration = analysis.duration;
  const keys = (analysis.video && analysis.video.keyframes.length ? analysis.video.keyframes : [0]).slice().sort((a, b) => a - b);
  let length = Math.min(desiredLength, Math.max(0.5, duration));
  // 先把窗口挪进视频范围内
  let want = Math.max(0, Math.min(desiredStart, duration - length));
  const idx = keys.findIndex((k) => k > want + 1e-4);
  let k = idx === -1 ? keys[keys.length - 1] : idx === 0 ? keys[0] : keys[idx - 1];
  k = Math.max(0, k);
  if (k + length > duration) length = Math.max(0.3, duration - k);
  return { keyStart: k, length: Math.min(length, duration - k) };
}

const fmt = (t) => Number(t).toFixed(6);

function baseNameFromTime(capture, now) {
  const src = capture && capture.localDate ? capture.localDate : now;
  return `LivePhoto_${src.getFullYear()}${pad(src.getMonth() + 1)}${pad(src.getDate())}_${pad(src.getHours())}${pad(src.getMinutes())}${pad(src.getSeconds())}`;
}

/**
 * @param {object} o
 * @param {File} o.file           原始视频文件
 * @param {object} o.analysis     analyzeSource() 的结果
 * @param {number} o.keyStart     无损剪切起点（关键帧时间）
 * @param {number} o.length       片段时长
 * @param {number} o.coverTime    封面帧的绝对时间（源视频时间线）
 * @param {import('./cover.js').VideoProbe|null} o.probe  <video> 抽帧通道；传 null 则用 ffmpeg
 * @param {(p:{step:string, ratio?:number, label:string, detail?:string})=>void} o.onProgress
 */
export async function convert({ file, analysis, keyStart, length, coverTime, probe, onProgress }) {
  let currentStep = 'engine';
  const report = (step, label, ratio, detail) => {
    currentStep = step;
    onProgress?.({ step, label, ratio, detail });
  };
  const uuid = makeUuid();
  const now = new Date();
  const capture = resolveCaptureTime(analysis.metadata);
  const gps = parseIso6709(analysis.metadata.location || '');
  const baseName = baseNameFromTime(capture, now);
  const ext = (file.name.match(/\.[a-z0-9]+$/i) || ['.mp4'])[0].toLowerCase();
  const inputName = 'source' + ext;
  const tmp = ['source' + ext, 'clip.mov', 'final.mov', 'h_ref.bin', 'h_out.bin'];

  report('engine', '载入无损引擎', 0);
  const ff = await getFFmpeg((label, ratio) => report('engine', label, ratio));
  const offProgress = onProgress ? onProgress : null;
  const progressHandler = ({ progress }) => {
    // ffmpeg 的 progress 事件是全局的：进入自检后 hash 命令也会触发，不能把阶段标题拉回「无损转换」
    if (currentStep !== 'copy') return;
    if (progress >= 0 && progress <= 1) report('copy', '无损封装成 MOV（不重新编码）', progress);
  };
  ff.on('progress', progressHandler);

  try {
    report('copy', '无损封装成 MOV（不重新编码）', 0);
    const srcBuf = new Uint8Array(await file.arrayBuffer());
    await safeDelete(ff, inputName);
    await ff.writeFile(inputName, srcBuf);

    // 1. 流拷贝封装：只换容器，不动码流
    const metaArgs = ['-metadata', `com.apple.quicktime.content.identifier=${uuid}`];
    const locOut = analysis.metadata.location || (gps ? formatIso6709(gps) : null);
    if (locOut) metaArgs.push('-metadata', `com.apple.quicktime.location.ISO6709=${locOut}`);
    // 拍摄时间不通过 -metadata creation_time 传（会在 mdta 里写出重复键），
    // 而是在注入阶段直接改 mvhd 的创建/修改时间。
    const createDate = capture ? new Date(capture.dateTime.replace(/^(\d{4}):(\d{2}):(\d{2}) /, '$1-$2-$3T') + capture.offset) : null;
    const kArg = fmt(keyStart);
    const lArg = fmt(length);
    await exec(ff, [
      '-hide_banner', '-y',
      '-ss', kArg, '-i', inputName, '-t', lArg,
      '-map', '0:v:0', '-map', '0:a:0?',
      '-map_chapters', '-1',
      '-c', 'copy',
      '-movflags', '+use_metadata_tags',
      ...metaArgs,
      '-f', 'mov', 'clip.mov',
    ]);
    const clipRaw = await readBinary(ff, 'clip.mov');
    const clipInfo = inspectLivePhoto(clipRaw);

    // 2. 写入配对信息 + still-image-time 轨道
    report('meta', '写入配对编号和关键帧标记', null);
    const outDuration = clipInfo.durationSec || length;
    let stillTime = Math.max(0, Math.min(coverTime - keyStart, outDuration - 0.05));
    if (!(stillTime > 0)) stillTime = 0;
    let movBytes = injectLivePhoto(clipRaw, { stillTimeSec: stillTime, uuid, createTime: createDate && !Number.isNaN(createDate.getTime()) ? createDate : null });

    // 3. 封面
    report('cover', '生成封面帧（全分辨率）', null);
    let cover = null;
    let coverSource = 'video';
    if (probe) {
      try {
        cover = await probeCoverJpeg(probe, keyStart + stillTime);
      } catch {
        cover = null;
      }
    }
    if (!cover) {
      coverSource = 'ffmpeg';
      cover = await ffmpegCoverJpeg(ff, (f, args) => exec(f, args), (f, p) => readBinary(f, p), inputName, keyStart + stillTime);
    }

    // 4. 封面 EXIF：拍摄时间、GPS、Apple MakerNote 配对 UUID
    report('meta', '给封面写入拍摄时间、GPS 和配对编号', null);
    const app1 = buildExifApp1({
      uuid,
      dateTime: capture ? capture.dateTime : null,
      offset: capture ? capture.offset : null,
      gps,
      make: analysis.metadata.make || 'Apple',
      model: analysis.metadata.model || 'iPhone',
      software: 'livephoto',
      width: cover.width,
      height: cover.height,
    });
    const jpgBytes = insertExifIntoJpeg(cover.bytes, app1);

    // 5. 自检
    report('verify', '逐项自检', 0);
    const insp = inspectLivePhoto(movBytes);
    const outAnalysis = analyzeSource(movBytes);
    const exif = readExifFromJpeg(jpgBytes);
    const checks = [];
    checks.push({
      id: 'uuid',
      label: '图片和视频的配对编号一致',
      ok: insp.contentId === uuid && exif?.uuid === uuid,
      detail: `${uuid.slice(0, 8)}…${uuid.slice(-4)}`,
    });
    checks.push({
      id: 'still',
      label: '关键帧标记（still-image-time）已写入',
      ok: !!(insp.stillTrack && insp.stillTrack.sampleOk && insp.stillTrack.stillSec != null),
      detail: insp.stillTrack && insp.stillTrack.stillSec != null ? `封面落在片段第 ${insp.stillTrack.stillSec.toFixed(2)} 秒` : '缺失',
    });
    const codecOk = outAnalysis.video && analysis.video && outAnalysis.video.codec === analysis.video.codec && (!analysis.audio || (outAnalysis.audio && outAnalysis.audio.codec === analysis.audio.codec));
    checks.push({
      id: 'codec',
      label: '编码格式和源视频相同',
      ok: !!codecOk,
      detail: `${outAnalysis.video?.codec || '?'}${outAnalysis.audio ? ' + ' + outAnalysis.audio.codec : ''}`,
    });

    // 码流哈希：源视频剪出的片段 vs 输出 MOV（-c copy 不解码）
    report('verify', '比对码流哈希（视频 / 音频）', 0.3);
    await safeDelete(ff, 'final.mov');
    // 注意：writeFile 会把 ArrayBuffer 转移给 worker，原数组会被 detach，所以传一份拷贝
    await ff.writeFile('final.mov', movBytes.slice());
    const hashCmd = async (args) => {
      await safeDelete(ff, 'h_out.bin');
      await exec(ff, ['-hide_banner', ...args, '-f', 'hash', '-hash', 'sha256', 'h_out.bin']);
      const raw = await readTextSafe(ff, 'h_out.bin');
      await safeDelete(ff, 'h_out.bin');
      return raw.trim().replace(/^SHA256=/i, '').toLowerCase();
    };
    const refBase = ['-ss', kArg, '-i', inputName, '-t', lArg];
    const hRefV = await hashCmd([...refBase, '-map', '0:v:0', '-c', 'copy']);
    const hOutV = await hashCmd(['-i', 'final.mov', '-map', '0:v:0', '-c', 'copy']);
    checks.push({
      id: 'lossless',
      label: '视频码流和源视频逐字节一致',
      ok: !!hRefV && hRefV === hOutV,
      detail: hRefV ? `SHA-256 ${hOutV.slice(0, 12)}…` : '未取得',
    });
    if (analysis.audio) {
      const hRefA = await hashCmd([...refBase, '-map', '0:a:0', '-c', 'copy']);
      const hOutA = await hashCmd(['-i', 'final.mov', '-map', '0:a:0', '-c', 'copy']);
      checks.push({
        id: 'lossless-audio',
        label: '音频码流和源视频逐字节一致',
        ok: !!hRefA && hRefA === hOutA,
        detail: hRefA ? `SHA-256 ${hOutA.slice(0, 12)}…` : '未取得',
      });
    }
    if (analysis.metadata.location) {
      const locOutCheck = outAnalysis.metadata.location || '';
      checks.push({
        id: 'location',
        label: '拍摄地点已保留',
        ok: locOutCheck.trim() === analysis.metadata.location.trim(),
        detail: locOutCheck || '缺失',
      });
    }
    if (gps) {
      checks.push({
        id: 'gps-jpg',
        label: '封面 EXIF 里的 GPS 和视频一致',
        ok: !!exif?.gps && Math.abs(exif.gps.lat - gps.lat) < 0.0002 && Math.abs(exif.gps.lon - gps.lon) < 0.0002,
        detail: exif?.gps ? `${exif.gps.lat.toFixed(5)}, ${exif.gps.lon.toFixed(5)}` : '缺失',
      });
    }
    if (capture) {
      checks.push({
        id: 'time',
        label: '拍摄时间已保留',
        ok: exif?.dateTimeOriginal === capture.dateTime,
        detail: `${exif?.dateTimeOriginal || '缺失'} ${exif?.offset || ''}`.trim(),
      });
    }

    // 6. 打包：先做成 Apple 的 .pvt 实况照片包（目录里是同名 JPG + MOV + metadata.plist），再套一层 ZIP。
    // 只有以 .pvt 包整体导入，照片 App 才会把它认成一张实况照片；JPG 和 MOV 分开存只会得到一张图 + 一段视频。
    report('zip', '打包实况照片（.pvt.zip）', 0.9);
    const pvtDir = baseName + '.pvt';
    const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>PFVideoComplementMetadataVersionKey</key>
	<string>1</string>
</dict>
</plist>
`;
    const zipBytes = zipStore([
      { name: pvtDir + '/', data: new Uint8Array(0), dir: true },
      { name: `${pvtDir}/${baseName}.JPG`, data: jpgBytes },
      { name: `${pvtDir}/${baseName}.MOV`, data: movBytes },
      { name: `${pvtDir}/metadata.plist`, data: new TextEncoder().encode(plist) },
    ], now);

    report('done', '完成', 1);
    return {
      uuid, baseName, pvtName: pvtDir, zipName: baseName + '.pvt.zip', movBytes, jpgBytes, zipBytes, coverWidth: cover.width, coverHeight: cover.height,
      coverSource, coverTime: keyStart + stillTime, stillTime, outDuration, clipStart: keyStart, clipLength: length,
      checks, inspect: insp, outAnalysis, capture, gps,
    };
  } finally {
    ff.off('progress', progressHandler);
    for (const p of tmp) await safeDelete(ff, p);
  }
}

async function readTextSafe(ff, path) {
  const data = await ff.readFile(path, 'utf8');
  return typeof data === 'string' ? data : new TextDecoder().decode(data);
}