// 转换主管线：无损封装 → 写配对/元数据 → 生成封面 → 校验 → 输出。
// 支持两条独立路径：Apple Live Photo（.pvt / .pvt.zip）与 Android Motion Photo 1.0（.jpg）。
// 所有数据都在浏览器里处理，不发起任何上传。

import { analyzeSource, injectLivePhoto, inspectLivePhoto, parseIso6709 } from './mp4.js';
import { buildExifApp1, insertExifIntoJpeg, readExifFromJpeg } from './exif.js';
import { buildMotionPhoto, inspectMotionPhoto } from './motionphoto.js';
import { zipStore } from './zip.js';
import { getFFmpeg, exec, readBinary, safeDelete } from './ffmpeg.js';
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
const ANDROID_VIDEO_CODECS = new Set(['avc1', 'avc3', 'hvc1', 'hev1', 'av01']);

function baseNameFromTime(capture, now) {
  const src = capture && capture.localDate ? capture.localDate : now;
  return `LivePhoto_${src.getFullYear()}${pad(src.getMonth() + 1)}${pad(src.getDate())}_${pad(src.getHours())}${pad(src.getMinutes())}${pad(src.getSeconds())}`;
}

function pvtZip(baseName, jpgBytes, movBytes, when) {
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
  return zipStore([
    { name: pvtDir + '/', data: new Uint8Array(0), dir: true },
    { name: `${pvtDir}/${baseName}.JPG`, data: jpgBytes },
    { name: `${pvtDir}/${baseName}.MOV`, data: movBytes },
    { name: `${pvtDir}/metadata.plist`, data: new TextEncoder().encode(plist) },
  ], when);
}

/**
 * @param {object} o
 * @param {File} o.file           原始视频文件
 * @param {object} o.analysis     analyzeSource() 的结果
 * @param {number} o.keyStart     无损剪切起点（关键帧时间）
 * @param {number} o.length       片段时长
 * @param {number} o.coverTime    封面帧的绝对时间（源视频时间线）
 * @param {'apple'|'android'} [o.target] 输出目标，默认 Apple
 * @param {import('./cover.js').VideoProbe|null} o.probe  <video> 抽帧通道；传 null 则用 ffmpeg
 * @param {(p:{step:string, ratio?:number, label:string, detail?:string})=>void} o.onProgress
 */
export async function convert({ file, analysis, keyStart, length, coverTime, probe, target = 'apple', onProgress }) {
  const isAndroid = target === 'android';
  if (target !== 'apple' && !isAndroid) throw new Error(`未知输出格式：${target}`);
  if (isAndroid && analysis.video && !ANDROID_VIDEO_CODECS.has(analysis.video.codec)) {
    throw new Error(`Android Motion Photo 1.0 的主视频轨只支持 H.264 / HEVC / AV1，当前视频编码是 ${analysis.video.codec}。请选 Apple 实况照片，或先把视频转成 H.264 再试。`);
  }
  if (isAndroid && analysis.audio && analysis.audio.codec !== 'mp4a') {
    throw new Error(`Android 动态照片规范只写了 AAC 音频，当前音轨是 ${analysis.audio.codec}。请选 Apple 实况照片，或先把视频转成 AAC 再试。`);
  }

  let currentStep = 'engine';
  const report = (step, label, ratio, detail) => {
    currentStep = step;
    onProgress?.({ step, label, ratio, detail });
  };
  const uuid = isAndroid ? null : makeUuid();
  const now = new Date();
  const capture = resolveCaptureTime(analysis.metadata);
  const gps = parseIso6709(analysis.metadata.location || '');
  const baseName = baseNameFromTime(capture, now);
  const ext = (file.name.match(/\.[a-z0-9]+$/i) || ['.mp4'])[0].toLowerCase();
  const inputName = 'source' + ext;
  const clipName = isAndroid ? 'clip.mp4' : 'clip.mov';
  const finalName = isAndroid ? 'final.mp4' : 'final.mov';
  const tmp = ['source' + ext, 'clip.mov', 'clip.mp4', 'final.mov', 'final.mp4', 'h_ref.bin', 'h_out.bin'];

  report('engine', '载入无损引擎', 0);
  const ff = await getFFmpeg((label, ratio) => report('engine', label, ratio));
  const progressHandler = ({ progress }) => {
    // ffmpeg 的 progress 事件是全局的：进入自检后 hash 命令也会触发，不能把阶段标题拉回「无损转换」
    if (currentStep !== 'copy') return;
    if (progress >= 0 && progress <= 1) report('copy', '无损封装视频（不重新编码）', progress);
  };
  ff.on('progress', progressHandler);

  try {
    report('copy', '无损封装视频（不重新编码）', 0);
    const srcBuf = new Uint8Array(await file.arrayBuffer());
    await safeDelete(ff, inputName);
    await ff.writeFile(inputName, srcBuf);

    const kArg = fmt(keyStart);
    const lArg = fmt(length);
    const createDate = capture ? new Date(capture.dateTime.replace(/^(\d{4}):(\d{2}):(\d{2}) /, '$1-$2-$3T') + capture.offset) : null;

    // 1. 流拷贝封装：只换容器，不动码流
    if (!isAndroid) {
      const metaArgs = ['-metadata', `com.apple.quicktime.content.identifier=${uuid}`];
      const locOut = analysis.metadata.location || (gps ? formatIso6709(gps) : null);
      if (locOut) metaArgs.push('-metadata', `com.apple.quicktime.location.ISO6709=${locOut}`);
      await exec(ff, [
        '-hide_banner', '-y',
        '-ss', kArg, '-i', inputName, '-t', lArg,
        '-map', '0:v:0', '-map', '0:a:0?',
        '-map_chapters', '-1',
        '-c', 'copy',
        '-movflags', '+use_metadata_tags',
        ...metaArgs,
        '-f', 'mov', clipName,
      ]);
    } else {
      await exec(ff, [
        '-hide_banner', '-y',
        '-ss', kArg, '-i', inputName, '-t', lArg,
        '-map', '0:v:0', '-map', '0:a:0?',
        '-map_chapters', '-1',
        '-c', 'copy',
        '-movflags', '+faststart',
        '-f', 'mp4', clipName,
      ]);
    }
    const clipRaw = await readBinary(ff, clipName);
    const clipInfo = analyzeSource(clipRaw);
    const outDuration = clipInfo.duration || clipInfo.durationSec || length;
    let stillTime = Math.max(0, Math.min(coverTime - keyStart, outDuration - 0.05));
    if (!(stillTime > 0)) stillTime = 0;

    // 2. 写入配对信息（Apple）或 MP4 准备（Android）
    let movBytes = null;
    if (!isAndroid) {
      report('meta', '写入配对编号和关键帧标记', null);
      movBytes = injectLivePhoto(clipRaw, { stillTimeSec: stillTime, uuid, createTime: createDate && !Number.isNaN(createDate.getTime()) ? createDate : null });
    }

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

    // 4. 封面 EXIF：拍摄时间、GPS；厂商/机型只在源视频确实写了时保留，不伪造。
    //    Apple 额外写 MakerNote 配对 UUID；Android 不写 Apple 的 UUID。
    report('meta', '给封面写入拍摄时间、GPS 和元数据', null);
    const app1 = buildExifApp1({
      uuid: uuid || null,
      dateTime: capture ? capture.dateTime : null,
      offset: capture ? capture.offset : null,
      gps,
      make: analysis.metadata.make || null,
      model: analysis.metadata.model || null,
      software: 'LivePhoto',
      width: cover.width,
      height: cover.height,
    });
    const jpgBytes = insertExifIntoJpeg(cover.bytes, app1);

    // Android：把带 XMP 的 JPEG 和 MP4 拼成一个文件
    let motionBytes = null;
    let motionInfo = null;
    const presentationTimestampUs = Math.max(0, Math.round(stillTime * 1_000_000));
    if (isAndroid) {
      report('meta', '写入 Android Motion Photo 目录', null);
      const built = buildMotionPhoto({ jpegBytes: jpgBytes, mp4Bytes: clipRaw, presentationTimestampUs });
      motionBytes = built.bytes;
      motionInfo = inspectMotionPhoto(motionBytes);
    }

    // 5. 自检
    report('verify', '逐项自检', 0);
    const insp = isAndroid ? motionInfo : inspectLivePhoto(movBytes);
    const outAnalysis = isAndroid ? analyzeSource(motionInfo.ok ? motionInfo.videoBytes : clipRaw) : analyzeSource(movBytes);
    const exif = readExifFromJpeg(jpgBytes);
    const checks = [];

    if (!isAndroid) {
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
    } else {
      const items = motionInfo.xmp ? motionInfo.xmp.items : [];
      checks.push({
        id: 'motion-xmp',
        label: 'Motion Photo 1.0 的 XMP 目录正确',
        ok: !!(motionInfo.ok && motionInfo.xmp.motionPhoto === '1' && motionInfo.xmp.version === 1
          && motionInfo.xmp.presentationTimestampUs === presentationTimestampUs
          && motionInfo.xmp.hasDirectory && items.length === 2
          && items[0].semantic === 'Primary' && items[1].semantic === 'MotionPhoto'),
        detail: motionInfo.ok
          ? `Primary + MotionPhoto · 封面时间 ${(presentationTimestampUs / 1e6).toFixed(2)} 秒`
          : motionInfo.reason || '缺失',
      });
      checks.push({
        id: 'motion-tail',
        label: '视频从文件末尾按 Length 精确读取',
        ok: !!(motionInfo.ok && motionInfo.videoLength === clipRaw.length && motionInfo.videoStart + motionInfo.videoLength === motionBytes.length
          && motionInfo.videoBytes.length === clipRaw.length && motionInfo.primaryBytes[0] === 0xff && motionInfo.primaryBytes[1] === 0xd8),
        detail: motionInfo.ok ? `尾部 ${motionInfo.videoLength} 字节 · JPEG ${motionInfo.primaryBytes.length} 字节` : '位置不符',
      });
    }

    const codecOk = outAnalysis.video && analysis.video && outAnalysis.video.codec === analysis.video.codec && (!analysis.audio || (outAnalysis.audio && outAnalysis.audio.codec === analysis.audio.codec));
    checks.push({
      id: 'codec',
      label: '编码格式和源视频相同',
      ok: !!codecOk,
      detail: `${outAnalysis.video?.codec || '?'}${outAnalysis.audio ? ' + ' + outAnalysis.audio.codec : ''}`,
    });

    // 码流哈希：源视频剪出的片段 vs 输出容器里的视频/音频（-c copy 不解码）
    report('verify', '比对码流哈希（视频 / 音频）', 0.3);
    await safeDelete(ff, finalName);
    // 注意：writeFile 会把 ArrayBuffer 转移给 worker，原数组会被 detach，所以传一份拷贝
    const finalBuffer = isAndroid ? motionInfo.videoBytes : movBytes;
    await ff.writeFile(finalName, finalBuffer.slice());
    const hashCmd = async (args) => {
      await safeDelete(ff, 'h_out.bin');
      await exec(ff, ['-hide_banner', ...args, '-f', 'hash', '-hash', 'sha256', 'h_out.bin']);
      const raw = await readTextSafe(ff, 'h_out.bin');
      await safeDelete(ff, 'h_out.bin');
      return raw.trim().replace(/^SHA256=/i, '').toLowerCase();
    };
    const refBase = ['-ss', kArg, '-i', inputName, '-t', lArg];
    const hRefV = await hashCmd([...refBase, '-map', '0:v:0', '-c', 'copy']);
    const hOutV = await hashCmd(['-i', finalName, '-map', '0:v:0', '-c', 'copy']);
    checks.push({
      id: 'lossless',
      label: '视频码流和源视频逐字节一致',
      ok: !!hRefV && hRefV === hOutV,
      detail: hRefV ? `SHA-256 ${hOutV.slice(0, 12)}…` : '未取得',
    });
    if (analysis.audio) {
      const hRefA = await hashCmd([...refBase, '-map', '0:a:0', '-c', 'copy']);
      const hOutA = await hashCmd(['-i', finalName, '-map', '0:a:0', '-c', 'copy']);
      checks.push({
        id: 'lossless-audio',
        label: '音频码流和源视频逐字节一致',
        ok: !!hRefA && hRefA === hOutA,
        detail: hRefA ? `SHA-256 ${hOutA.slice(0, 12)}…` : '未取得',
      });
    }
    if (analysis.metadata.location && !isAndroid) {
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
        label: isAndroid ? '拍摄地点已写入封面 GPS' : '封面 EXIF 里的 GPS 和视频一致',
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

    if (!isAndroid) {
      // 6. Apple 打包：.pvt 目录（同名 JPG + MOV + metadata.plist）再套 ZIP。
      // 只有以 .pvt 包整体导入，照片 App 才会把它认成一张实况照片；JPG 和 MOV 分开存只会得到一张图 + 一段视频。
      report('zip', '打包实况照片（.pvt.zip）', 0.9);
      const zipBytes = pvtZip(baseName, jpgBytes, movBytes, now);
      report('done', '完成', 1);
      const zipName = baseName + '.pvt.zip';
      return {
        target: 'apple', uuid, baseName, pvtName: baseName + '.pvt', zipName,
        movBytes, jpgBytes, zipBytes,
        androidName: null, motionBytes: null, mp4Bytes: null,
        outName: zipName, outMime: 'application/zip', outBytes: zipBytes,
        coverWidth: cover.width, coverHeight: cover.height,
        coverSource, coverTime: keyStart + stillTime, stillTime, outDuration, clipStart: keyStart, clipLength: length,
        checks, inspect: insp, outAnalysis, capture, gps,
      };
    }

    // 6. Android 文件名按规范以 MP.jpg 结尾；两个后缀字符都必须存在。
    report('zip', '整理 Android 动态照片文件', 0.95);
    const androidName = baseName + 'MP.jpg';
    report('done', '完成', 1);
    return {
      target: 'android', uuid: null, baseName, pvtName: null, zipName: null,
      movBytes: null, jpgBytes, zipBytes: null,
      androidName, motionBytes, mp4Bytes: clipRaw,
      outName: androidName, outMime: 'image/jpeg', outBytes: motionBytes,
      xmpXml: motionInfo.xmpXml, motionInspect: motionInfo,
      coverWidth: cover.width, coverHeight: cover.height,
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