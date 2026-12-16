# LivePhoto · 视频无损转 iPhone 实况照片

在线用：<https://sysyqy.github.io/livephoto/>

把一段或几段视频丢进浏览器，得到一个能存进 iPhone「照片」App 的实况照片（Live Photo）。转换全程在本机完成，不上传、不登录、不收费，源码也就这几个文件。

它干的事很窄：只换容器，不重新编码。视频轨和音频轨原样搬进 MOV，再补上实况照片需要的几个字段；封面从片段里挑一帧最清楚的，存成同名 JPG。

和 Apple 没关系，Live Photo / 实况照片只是苹果对这种照片加短视频配对的叫法。

## 转出来是什么

每次转换给你一个 `LivePhoto_YYYYMMDD_HHmmss.pvt.zip`。解开它，里面是一个 Apple 的实况照片包 `.pvt`（一个文件夹）：

```text
LivePhoto_20261215_090500.pvt/
  LivePhoto_20261215_090500.MOV
  LivePhoto_20261215_090500.JPG
  metadata.plist
```

| 文件 | 里面有什么 |
| --- | --- |
| `LivePhoto_20261215_090500.MOV` | 源视频的视频轨、音频轨（`-c copy`，逐字节不动）；`com.apple.quicktime.content.identifier` 配对编号；`still-image-time` 元数据轨，告诉系统封面停在哪一秒；源视频自带的拍摄时间、GPS、机型、厂商 |
| `LivePhoto_20261215_090500.JPG` | 自动挑出的最清晰一帧，全分辨率；EXIF 里写拍摄时间（带时区偏移）和 GPS；Apple MakerNote 里写和 MOV 相同的配对编号 |
| `metadata.plist` | `PFVideoComplementMetadataVersionKey = 1`，Apple 的 `.pvt` 包都要这一个 |

三个文件靠 JPG 和 MOV 里那串配对编号认彼此，所以文件名改掉不影响配对，但必须作为整个 `.pvt` 包一起导入。文件名按拍摄时间生成，源视频没写拍摄时间就用转换时的本地时间。

## 怎么用

1. 打开 <https://sysyqy.github.io/livephoto/>，把视频拖进去，手机上从相册选；可以一次选多个。
2. 手机上不用挑：默认截 4 秒、自动挑最清晰的封面，挑完直接开始转换；想改片段或封面，点结果页的「改片段」回来调。电脑上自己调片段、封面，再点「开始无损转换」。片段最短 0.5 秒、最长 4.9 秒，起点滑块会吸到关键帧上，不重新编码就只能从关键帧切。
3. 一次选了多个视频会排成队列，每个都按 4 秒、自动挑封面处理，转好一个就能单独下载，不打包成一个文件；失败的项会写明原因，不影响其它项。想自己挑片段，一次选一个视频。
4. 封面会在片段里均匀取帧：电脑 10 帧，手机 6 帧；浏览器解不了画面时改用 ffmpeg 抽帧，电脑 8 帧、手机 4 帧。算清晰度、扣掉过暗过曝的，挑最高分那帧；想换就点别的帧。
5. 转换完成后，桌面浏览器自动下载 `.pvt.zip`；iPhone 上点「下载实况照片」。
6. 存进相册：
   - iPhone / iPad 用 Safari：点「下载实况照片」后，ZIP 会进「文件」App 的「下载」。打开「文件」→「下载」，点一下 ZIP 解压出 `.pvt`，点开它预览，再点顶部的文件名，选「存储到照片」。照片 App 里不会新建相册，存好的实况照片在「最近项目」（有的版本显示为「最近保存」）里，长按会动。不要用分享面板把 JPG 和 MOV 分开存，那样只会得到一张照片和一段视频。
   - Mac：解压 ZIP，双击 `.pvt`，或者把它拖进「照片」App。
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
- 浏览器不能直接往相册里写文件。iPhone 上要把 `.pvt.zip` 解压成 `.pvt`，在「文件」App 里预览后点「存储到照片」；把 JPG 和 MOV 分开存进相册（包括分享面板的「存储 2 项」）不会合并，Apple 只有在两个文件作为一个整体到达时才认。
- 全程在浏览器内存里跑。几百 MB 的片子没问题，几个 GB 的长视频先在相册或剪辑软件里裁短。超过 2 GB 的文件会被拒绝。

## 隐私

这个站点没有后端，没有上传接口，没有统计脚本，没有字体或脚本 CDN，页面运行时不会向别的域名发请求，也不会去读你相册、文件或通讯录里的其它内容。你选中的视频只在浏览器内存里用来完成这次转换，不上传，服务器上没有副本（因为没有服务器）。页面只从本站取两种东西：字体文件（四个 woff2 子集，合计约 550 KB），以及第一次转换时的 ffmpeg.wasm 引擎（约 31 MB，存在浏览器的 Cache Storage 里，下次打开直接用，不再重新下载）。隐私说明底部有「清除引擎缓存」按钮，点了就删掉；换浏览器、无痕窗口或清了站点数据也会没有。

## 字体与设计

标题和正文用四款自托管可变字体的子集：Source Serif 4 配 Noto Serif SC 做衬线标题，Source Sans 3 配 Noto Sans SC 做界面文字，数字跟着 Source Sans 3，代码用系统等宽字体兜底。标题字参考了 Copernicus 那类人文衬线的笔形，界面字参考 Styrene B，挑的开源字体是字形最接近的两对；中文没有现成配套，用思源宋体、思源黑体接上。四个字体文件放在 `web/assets/fonts/`，页面不请求外部字体服务。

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

字体是裁剪后的 woff2 子集，改了页面文字要重跑裁剪脚本补字，不然新字会回退到系统字体。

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
    ffmpeg.js           ffmpeg.wasm 加载、调用与缓存
    zip.js              不压缩的 ZIP 打包
  assets/favicon.svg    站点图标
  assets/fonts/         四款自托管字体的 woff2 子集和 fonts.css
  vendor/ffmpeg/        ffmpeg.wasm 单线程引擎
```

## 已知情况

桌面上的 Edge 和 Chromium 跑过完整流程：普通 H.264、HEVC、超长视频截取、WebM 拒绝、多选批量、引擎缓存与清除、`.pvt.zip` 结构（目录项、同名 JPG/MOV、metadata.plist）校验。iPhone 的界面和保存步骤用模拟的 iPhone UA 跑过（选完视频自动转换出结果、「改片段」可回到调整页、不自动下载、显示 .pvt 三步指引、点按钮下载 `.pvt.zip`）。

本地实测（1920×1080 的 30fps 片，模拟 iPhone 视口）：从选中到截取页 0.8 秒，第一张封面出来 1.3 秒左右，全部 6 张封面约 2.4 秒，自动转出结果约 3.4 秒。上一版对应是 6.2 秒、6.2 秒、7.3 秒。真机速度会因机型和视频编码不同有出入。

真机上还没复测的两处：

- 保存路径：`.pvt` 是 Apple 实况照片包的标准结构（AirDrop 传实况照片、makelive 导出的都是这个），在「文件」App 里点 ZIP 解压、点 `.pvt` 预览、「存储到照片」这条流程来自同类网页工具 10015.io 的公开说明，本站没在真 iPhone 上走完过。
- 抽帧：上一版在真机上出现过抽帧失败、回退到 ffmpeg.wasm 后极慢。现在封面和时长抽帧改成边抽边显示，手机上封面只抽 6 帧，时间轴等进入调整页再抽；转换开始时如果还有抽帧在跑会直接取消。真机上的速度待测。

## 设计与开发

sysyqy · <https://github.com/sysyqy>

## License

MIT