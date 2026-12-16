# LivePhoto · 视频无损转 iPhone 实况照片

在线用：<https://sysyqy.github.io/livephoto/>

把一段视频丢进浏览器，得到一个能存进 iPhone「照片」App 的实况照片（Live Photo）。转换全程在本机完成，不上传、不登录、不收费，源码也就这几个文件。

它干的事很窄：只换容器，不重新编码。视频轨和音频轨原样搬进 MOV，再补上实况照片需要的几个字段；封面从片段里挑一帧最清楚的，存成同名 JPG。

和 Apple 没关系，Live Photo / 实况照片只是苹果对这种照片加短视频配对的叫法。

## 转出来是什么

每次转换给你一个 ZIP，里面两个文件，文件名一样，后缀不同：

| 文件 | 里面有什么 |
| --- | --- |
| `LivePhoto_20261215_090500.MOV` | 源视频的视频轨、音频轨（`-c copy`，逐字节不动）；`com.apple.quicktime.content.identifier` 配对编号；`still-image-time` 元数据轨，告诉系统封面停在哪一秒；源视频自带的拍摄时间、GPS、机型、厂商 |
| `LivePhoto_20261215_090500.JPG` | 自动挑出的最清晰一帧，全分辨率；EXIF 里写拍摄时间（带时区偏移）和 GPS；Apple MakerNote 里写和 MOV 相同的配对编号 |

两个文件靠这串配对编号认彼此，所以文件名改掉不影响配对，但不能只存其中一个。文件名按拍摄时间生成，源视频没写拍摄时间就用转换时的本地时间。

## 怎么用

1. 打开 <https://sysyqy.github.io/livephoto/>，把视频拖进去，手机上从相册选。
2. 调片段。默认 4 秒，最短 0.5 秒、最长 4.9 秒。起点滑块会吸到关键帧上，不重新编码就只能从关键帧切。
3. 看封面。会在片段里均匀取十帧，算清晰度、扣掉过暗过曝的，挑最高分那帧；想换就点别的帧。
4. 点「开始无损转换」。完成后页面上逐项列出自检结果，桌面浏览器会自动下载 ZIP。
5. 存进相册：
   - iPhone / iPad 用 Safari：转完页面会直接试一下拉起系统分享面板，没弹出来就点「存进相册（分享）」。在面板里选「存储 2 项」，或者「存储图像」「存储视频」各点一次。回到照片 App，「最近项目」里按住封面就会动。这条路径是主按钮，iPhone 上不再自动往「文件」里丢 ZIP。
   - Mac：解压 ZIP，把同名 JPG 和 MOV 一起拖进「照片」App。
   - 安卓和 Windows 没法直接用实况照片，可以拿 JPG 当普通图片，MOV 当普通视频。

## 什么算无损

无损说的是视频和音频码流一个字节都没动。转换完会拿源视频剪出的片段和输出 MOV 分别算视频轨、音频轨的 SHA-256，两边一致才显示通过。没有转码，所以编码格式和色彩空间自然跟着源文件走。

跟着源视频搬过去的信息：

- 拍摄时间：MOV 的创建时间、`com.apple.quicktime.creationdate`，封面写进 EXIF 的 DateTimeOriginal 和时区偏移
- 拍摄地点：`com.apple.quicktime.location.ISO6709`，封面写进 EXIF 的 GPS
- 厂商和机型：`com.apple.quicktime.make` / `model`
- 声音：音频轨流拷贝，AAC 还是 AAC

不写或者不保证的东西：

- 运动传感器数据（vitality、live-photo-info）。只有真机拍的原片里才有，这里不伪造，所以它是一张正常的相册实况照片，设成锁屏动态壁纸能不能动不保证。
- 剪辑软件写进源视频的其它自定义标签，不保证全带过去。
- 封面会被写成 JPEG，不带 ICC 配置文件，按 sRGB 解读。和源视频的 HDR、10-bit 色彩空间不是一回事：MOV 里的画面没变，封面这一帧是浏览器或 ffmpeg 解出来的 SDR 画面。

## 转不了的情况

- WebM、MKV、AVI，以及 VP9、AV1、ProRes 这些编码。QuickTime 容器装不进去，页面会直接说转不了，不会偷偷转码。想在剪辑软件里先导出成 H.264 或 HEVC 的 MP4 可以，但那是重新编码，转出来就不算无损了。
- 剪切点对齐到关键帧，实际起点可能比滑块早一点；`-c copy` 按整帧切，成片时长可能比滑块多 0.1 秒左右。
- 浏览器不能直接往相册里写文件，这一步绕不开系统分享面板或者解压后拖进「照片」。
- 全程在浏览器内存里跑。几百 MB 的片子没问题，几个 GB 的长视频先在相册或剪辑软件里裁短。超过 2 GB 的文件会被拒绝。

## 隐私

这个站点没有后端，没有上传接口，没有统计脚本，没有字体或脚本 CDN，页面运行时不会向别的域名发请求。唯一要下载的东西是本站自己托管的 ffmpeg.wasm 引擎，大约 31 MB，第一次转换时取，之后走浏览器缓存。

## 桌面浏览器

- Chrome、Edge 能直接解 H.264，抽帧和封面预览很快。
- 遇到 HEVC（或者没装 HEVC 解码器的浏览器），`<video>` 解不出画面时会自动改用本地 ffmpeg 抽帧，慢一点，结果一样。
- 单线程 ffmpeg.wasm：GitHub Pages 不能自定义响应头，多线程版要的 SharedArrayBuffer 用不了，所以引擎只放了单线程 core。

## 自己跑

纯静态站点，没有构建步骤：

```bash
git clone https://github.com/sysyqy/livephoto.git
cd livephoto/web
python -m http.server 8000
```

打开 <http://localhost:8000>。不要直接双击 `index.html`，ES module 和 worker 在 `file://` 下不工作。

## 目录

```text
web/
  index.html            页面
  styles.css            样式
  js/
    app.js              界面状态和交互
    pipeline.js         转换主管线：流拷贝、写元数据、封面、自检、打包
    mp4.js              MP4/MOV 盒子解析、关键帧、注入实况照片字段
    exif.js             封面 JPEG 的 EXIF / GPS / Apple MakerNote
    cover.js            抽帧、清晰度打分
    ffmpeg.js           ffmpeg.wasm 加载和调用
    zip.js              不压缩的 ZIP 打包
  vendor/ffmpeg/        ffmpeg.wasm 单线程引擎
```

## 已知情况

桌面上的 Edge 和 Chromium 跑过完整流程：普通 H.264、HEVC、超长视频截取、WebM 拒绝；iPhone Safari 的分享路径用模拟的 UA 和 Playwright 里的假 `navigator.share` 跑过一遍（自动弹面板、文件列表、不自动下 ZIP 都按预期）。真机上的系统分享面板还没实测，Safari 的面板行为和桌面不同。转完没自动弹面板也正常：点一下「存进相册（分享）」就行。存不进去的话用 ZIP 备用方案：存到「文件」App 解压，两个文件一起导入「照片」。

## License

MIT