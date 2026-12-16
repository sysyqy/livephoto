# LivePhoto · 视频无损转实况照片

**免费 · 免登录 · 不上传 · 不重新编码 · 无水印 · Apple / Android 双格式 · 可安装为 PWA**

把 MP4 / MOV 视频放进来，自动留 3 秒、挑最清楚的封面，按设备转成 **Apple 实况照片**（`.pvt.zip`，内含同名 JPG + MOV + `metadata.plist`）或 **Android 动态照片**（`MP.jpg`，Motion Photo 1.0，实验支持）。觉得好用就分享给朋友，不用注册，打开网页就能用。

在线使用：<https://sysyqy.github.io/livephoto/>
转换原理：<https://sysyqy.github.io/livephoto/paper.html>
海报与素材：<https://sysyqy.github.io/livephoto/poster.html>
技术记录：[docs/technical-notes.md](docs/technical-notes.md) · Agent 经验：[docs/agent-notes.md](docs/agent-notes.md)

> English: A free, local, browser-based converter that turns MP4/MOV clips into Apple Live Photos (`.pvt.zip`: paired JPG + MOV + metadata.plist) or Android Motion Photo 1.0 files (`MP.jpg`: JPEG with XMP container directory plus a trailing MP4). Video and audio streams are copied without re-encoding and checked against the source with SHA-256. No upload, no login, no analytics, no watermark. Android Motion Photo support is experimental and has not been verified on physical Android devices.

![LivePhoto 视频无损转实况照片](web/assets/og-cover.png)

## 能做什么

- **两种格式分开处理。** Apple 实况照片保留配对 UUID、`still-image-time` 轨道和 `.pvt` 目录；Android 按 Motion Photo 1.0 在 JPEG 里写 XMP 目录并把 MP4 接在文件末尾。文件后缀、保存按钮和教程都不混用，不会把 `.pvt.zip` 改名成 `.jpg` 冒充动态照片。
- **码流不重新编码。** 视频轨和音频轨用 `-c copy` 搬进新容器，转换后用 SHA-256 与源片段逐字节比对；Apple 最多 8 项自检（配对编号、关键帧标记、编码、视频/音频哈希、位置、EXIF GPS、拍摄时间），Android 7 项（XMP 目录、尾部长度与 EOI 对齐、编码、视频/音频哈希、封面 GPS、拍摄时间）。
- **不伪造元数据。** 拍摄时间、GPS、厂商和机型都跟着源视频走；源文件没写厂商和机型时，封面 EXIF 保持为空，不再填 Apple / iPhone。封面统一是新生成的 SDR JPEG。
- **默认留 3 秒，自动挑封面。** 在片段里均匀取帧，用 Sobel 梯度清晰度和曝光评分挑最高分的一帧，再回源视频抽全分辨率封面；可调 0.5–4.9 秒，起点对齐关键帧。想换封面或改片段，点结果页的「调整片段 / 封面」。
- **按设备给保存路径。** iPhone 用「保存到手机（系统分享）」调用 Web Share，把 `.pvt.zip` 交给系统；浏览器不支持或分享失败时改为下载。Android 走「下载 Android 动态照片（.jpg）」。电脑自动下载一次，也能手动点。
- **批量转换。** 一次选多个视频，每个按当前格式和 3 秒自动处理，转好一个下载一个，单个失败不影响其他项。
- **可安装、可离线。** 提供 manifest、Service Worker 离线外壳、安装提示和版本更新条；首次转换下载约 31 MB 的 FFmpeg.wasm 引擎，之后从 Cache Storage 的 `livephoto-engine-v2` 读取，可在隐私说明里清除。
- **赞赏入口在首页作者区与导航。** 首页主工作区下方、页脚上方有紧凑的作者与赞赏区，直接显示真实微信赞赏码（点击可放大）；旁边是真实头像、`sysyqy` 和个人主页入口。转换成功后在结果区下方出现一次轻提示卡，每个会话最多一次，可关闭、不挡保存按钮。
- **没有账号和后端。** 没有统计脚本、广告、第三方字体或脚本 CDN；工具本身不收集也不发送使用数据。
- **作者与素材页。** 首页、原理页和海报页的页脚与海报页作者面板使用公开真实头像 `assets/author-avatar.jpg`，并提供公开邮箱 `zg1949q@qq.com`、个人主页 `https://sysyqy.github.io/` 与项目仓库入口。海报页提供三张宣传海报和一张读取 GitHub 公开数据的里程碑海报，可下载 PNG，不编造统计数字；赞赏码使用真实微信图片 `assets/sponsor-wechat.png`。

## 怎么用

**iPhone / iPad（Apple 实况照片）**

1. 默认输出格式就是「Apple 实况照片」。选视频，等自动挑封面并转换完成。
2. 点「保存到手机（系统分享）」；系统分享面板能选「照片」就直接选，找不到就选「存储到文件」，把 `.pvt.zip` 存进「文件」App。没有分享入口时点「下载文件到本机」。
3. 打开「文件」App →「下载项」，点一下 ZIP 解压出 `.pvt` 文件夹；长按 `.pvt` 或其中的配对文件，按当前 iOS 版本提供的「共享 / 存储到照片」入口导入。不同系统版本入口不同，**此流程尚未做真机验证**；系统不认时把 ZIP 传到 Mac，用「照片」App 的导入功能整理。

**Android（Android 动态照片）**

1. 页面默认选中「Android 动态照片」；没有选中就手动点一下。选视频，等自动转换完成。
2. 点「下载 Android 动态照片（.jpg）」，保存 `<时间名>MP.jpg` 单文件。
3. 到「文件 / 下载」确认文件存在，相册没显示就移到 `DCIM/Camera`，再用 Google Photos 或系统相册打开。**这只是实验支持**：Google Photos / Pixel 是规范的标准读取路径，但未做真机验证；Samsung Gallery 等品牌是否识别未知，不识别时可单独下载封面 JPG。

**Windows / macOS**

选视频后默认按 Apple 实况照片生成 `.pvt.zip`（也可以切 Android 输出 `MP.jpg`），桌面浏览器转完自动下载一次，也可手动点击下载。Mac 可尝试解压后把 `.pvt` 文件夹导入「照片」App；Windows 系统相册不使用 Apple 实况照片格式，可用压缩工具查看包内 JPG、MOV，或把文件传到手机。

## 格式与校验

**Apple 实况照片**

1. 解析源 MP4 / MOV 的盒子结构、关键帧、编码与元数据。
2. ffmpeg.wasm 用 `-c copy` 流拷贝成 MOV，并写入 `com.apple.quicktime.content.identifier` 与位置；`mp4.js` 再追加 `still-image-time` 元数据轨。
3. 生成全分辨率封面，写入 EXIF 时间、GPS 与带配对 UUID 的 Apple MakerNote；最后打包成不压缩的 `.pvt.zip`。

**Android Motion Photo 1.0**

1. 同一套流拷贝生成 MP4（`-movflags +faststart`，不写 Apple 配对字段）；源文件须为 H.264 / HEVC，音轨须为 AAC。
2. 生成带 EXIF 的 JPEG 封面，再插入 XMP APP1：`GCamera:MotionPhoto=1`、`MotionPhotoVersion=1`、`MotionPhotoPresentationTimestampUs`，以及 `Container:Directory` 里的 `Primary`（`image/jpeg`，`Length=0`，`Padding=0`）和 `MotionPhoto`（`video/mp4`，`Length=<MP4 字节数>`）。
3. 把 MP4 紧贴 JPEG 的 EOI 追加到文件末尾，输出文件名以 `MP.jpg` 结尾。解析时校验 `文件长度 − 视频长度 = EOI 起点`，并独立比对视频/音频哈希。

2026-12-17 在本机 Windows 11、Edge 无头模式、3.00 秒 1280×720 H.264 + AAC 样本上的检查结果：Apple 包 8 项自检通过，ExifTool 读到封面 EXIF 与 ContentIdentifier，ffprobe 读到 MOV 的配对编号、位置、H.264 + AAC + `mebx` 数据轨；Android 文件 7 项自检通过，ExifTool 读到 `XMP-GCamera` 字段，按 `Length` 切出的尾部 MP4 由 ffprobe 读出 H.264 + AAC、3.00 秒。完整记录见[技术笔记](https://sysyqy.github.io/livephoto/paper.html)。

## 限制与未验证项

- **未做手机真机验证。** 本轮只在桌面 Edge 无头模式（含 iPhone / Android UA 与 Web Share 桩）测试了页面、转换、文件结构和分享调用分支。不能把模拟当成真机。
- **iPhone 导入未真机验证。** 网页不能直接写入 iOS「照片」App；ZIP 在「文件」App 中如何解压、`.pvt` 在具体 iOS 版本上用什么入口导入、系统分享面板是否列出「照片」，都需按真机实测。页面只承诺把文件交给系统并给出步骤，不能确认是否已存进相册。
- **Android 相册兼容性未知。** Motion Photo 1.0 文件结构、XMP、字节长度与尾部视频已经用 ExifTool 和 ffprobe 读回验证，但 Google Photos / Pixel、Samsung Gallery、小米、OPPO、vivo 等相册均未真机实测；HDR / 10-bit 源在相册里的动态还原也未知。
- **PWA 真机安装未验证。** Service Worker、缓存命中、离线加载与更新流程在本地桌面 Edge 测试；iOS Safari「添加到主屏幕」和 Android Chrome 的真实安装表现需真机确认。
- **编码范围。** 源文件只接受 H.264 / HEVC 的 MP4、MOV；Android 路径要求 AAC 音轨；WebM、VP9、AV1、ProRes 会被直接拒绝，不会偷偷转码。
- **无损指码流。** 容器、索引、元数据轨、`metadata.plist` 和封面 JPEG 会重新生成；HDR / 10-bit 源的视频码流与色彩信息保留，但封面是 SDR JPEG，不带增益图。
- **其他。** 单文件上限 2 GB；不伪造运动传感器数据、vitality 评分或 live-photo-info，不保证锁屏动态壁纸；关键帧对齐会让实际起点/时长与滑块略有出入。

## 隐私说明

- 没有账号、后端、上传接口、统计脚本和广告；只处理你主动选择的视频。
- 视频全程停留在浏览器内存里，关闭页面即销毁，服务器上没有副本。
- 主工具页只从本站加载自托管字体、静态资源和 FFmpeg 引擎，没有第三方字体或脚本 CDN；Cache Storage 只存静态外壳与引擎，不存用户视频、封面或结果。海报素材页的里程碑海报会优先请求 GitHub 公开仓库 API（Stars、Forks、Watchers），接口不可用时显示 `web/data/milestone.json` 里由 GitHub API 读取的真实快照，不携带用户数据。
- iPhone 的系统分享由 Web Share API 交给操作系统，网页无法得知最终存到了哪里。
- 站点托管在 GitHub Pages，访问日志由 GitHub 按其常规规则记录；工具本身不接统计，不收集也不发送使用数据。
- 无痕窗口或禁用缓存的浏览器可能不保存缓存，但转换仍可用。

## 本地运行

纯静态站点，没有构建步骤：

```bash
git clone https://github.com/sysyqy/livephoto.git
cd livephoto/web
python -m http.server 8000
```

打开 <http://localhost:8000>。不要直接双击 `index.html`，ES module 和 Service Worker 在 `file://` 下不工作。修改页面文字后需要重新裁剪字体子集（`assets/fonts/*.woff2`），避免新字回退系统字体；海报页的 Canvas 文字也依赖同一套字体子集。发布通过 `.github/workflows/deploy.yml` 把 `web/` 部署到 GitHub Pages。`web/data/milestone.json` 是 GitHub API 的真实快照，需更新时用 `gh api repos/sysyqy/livephoto` 的最新返回重新生成 `stargazers_count`、`forks_count`、`subscribers_count`、`pushed_at` 与 `fetchedAt`，不要手写数字。

## 目录

```text
web/
  index.html               首页（工具页面）
  paper.html               转换原理 / 技术笔记
  poster.html              海报与素材页（作者信息、三张宣传海报、里程碑海报）
  styles.css               首页与共享页脚 / 导航样式
  paper.css                原理页样式
  poster.css               海报素材页样式
  manifest.webmanifest     PWA manifest
  sw.js                    Service Worker 离线外壳与缓存管理
  robots.txt               robots.txt
  sitemap.xml              sitemap.xml
  llms.txt                 站点说明（供 AI 搜索与摘要）
  LICENSE                  许可说明（保留所有权利）
  js/
    app.js                 首页状态、目标格式切换、抽帧调度、保存教程、批量与 PWA
    paper.js               原理页目录动态偏移、点击滚动、高亮同步、阅读进度与赞赏弹窗
    poster.js              海报 Canvas 绘制、PNG 下载、GitHub 公开数据读取与真实快照回退
    share.js               系统分享 / 复制链接
    pipeline.js            Apple / Android 双目标转换主管线
    motionphoto.js         Android Motion Photo 1.0 XMP 构造、拼接、解析与检查
    mp4.js                 MP4/MOV 盒子解析、关键帧、Apple 实况字段注入
    exif.js                封面 JPEG 的 EXIF / GPS / Apple MakerNote
    cover.js               抽帧与清晰度评分
    ffmpeg.js              ffmpeg.wasm 加载、调用与引擎缓存
    zip.js                 不压缩 ZIP 打包
  assets/
    logo.svg / favicon.svg 原创站点图标
    icon-192.png / icon-512.png / icon-maskable-512.png / apple-touch-icon.png
    og-cover.png           1200×630 分享图
    sponsor-wechat.png     微信赞赏码（真实图片）
    author-avatar.jpg      作者公开头像（GitHub 头像 240×240）
    fonts/                 四款自托管字体的 woff2 子集与 fonts.css
  data/
    milestone.json         GitHub API 读取的真实仓库数据快照（接口不可用时回退）
  vendor/ffmpeg/           ffmpeg.wasm 单线程引擎
docs/
  technical-notes.md       2026-12-17 技术问题与验证记录
  agent-notes.md           面向后续开发者的增量经验规则
```

## 许可

新版本为保留所有权利，详见根目录 `LICENSE` 与 `web/LICENSE`。早期版本曾按 MIT License 发布，仅适用于对应历史版本；自 2026-12-17 起的新版本不再沿用 MIT。项目内的 FFmpeg / ffmpeg.wasm 等第三方开源组件遵循各自许可。

设计与开发：sysyqy · <https://sysyqy.github.io/> · <https://github.com/sysyqy> · 联系邮箱：<zg1949q@qq.com>