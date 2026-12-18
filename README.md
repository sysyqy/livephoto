# LivePhoto · 视频转实况照片

免费、免登录、无广告。视频文件只在浏览器本地处理，不上传到转换服务器；把 MP4 / MOV 转成 Apple 实况照片（`.pvt.zip`）或 Android 动态照片（`MP.jpg`），音频和视频码流只换容器、不重新编码。

**在线使用：<https://sysyqy.github.io/livephoto/>** · 转换原理：<https://sysyqy.github.io/livephoto/paper.html> · 海报素材：<https://sysyqy.github.io/livephoto/poster.html>

- **核心支持平台**：Apple 实况照片（iPhone / iPad 保存，Windows / macOS 也可生成 `.pvt.zip`）；Android 动态照片（Motion Photo 1.0，`MP.jpg`，实验支持，未真机验证）；桌面与手机浏览器（Chrome / Edge / Safari / Firefox），可安装为 PWA。
- **最短使用方法**：打开在线页面 → 选择「Apple 实况照片」或「Android 动态照片」→ 选一段 MP4 / MOV，等自动转换完成 → 点保存按钮保存对应文件。
- **反馈问题**：<https://github.com/sysyqy/livephoto/issues/new?template=bug_report.yml>（不需要 GitHub 账号也能使用转换工具；反馈只是可选渠道，不提供邮箱入口）

![实际页面流程：选择视频，自动转换，保存结果](docs/assets/livephoto-flow.gif)

*实际网页录制（桌面 Edge 无头模式，1280×800 视口）：选择视频 → 自动留 3 秒并转换（封面固定取片段中间一帧）→ 保存结果。*

> English: A free, no-login, ad-free browser converter that turns MP4/MOV clips into Apple Live Photos (`.pvt.zip`: paired JPG + MOV + metadata.plist) or Android Motion Photo 1.0 files (`MP.jpg`: JPEG with XMP container directory plus a trailing MP4). Video files are processed locally in the browser and are not uploaded to a conversion server. Video and audio streams are copied without re-encoding and checked against the source with SHA-256. No analytics, no watermark.

## 能做什么

- **Apple 与 Android 分开处理。** Apple 实况照片保留配对 UUID、`still-image-time` 轨道和 `.pvt` 目录；Android 按 Motion Photo 1.0 在 JPEG 里写 XMP 目录，并把 MP4 接在 EOI 之后。后缀、保存按钮和教程不混用，不会把 `.pvt.zip` 改名成 `.jpg` 冒充动态照片。
- **真无损（音视频码流不重新编码）。** 视频轨和音频轨用 `-c copy` 搬进新容器，再用 SHA-256 与源片段逐字节比对；封面统一是新生成的 SDR JPEG，封装容器与元数据会重新生成。Apple 最多 8 项自检，Android 7 项自检。
- **不伪造元数据。** 拍摄时间、GPS、厂商和机型跟着源视频走；源文件没写厂商和机型时，封面 EXIF 保持为空，不再填 Apple / iPhone。
- **默认留 3 秒，封面取片段中间一帧。** 选完视频直接进入转换，封面回到源视频抽一张全分辨率 JPEG；可调 0.5–4.9 秒，起点对齐关键帧。想改片段，点结果页的「调整片段」，在时间轴上点选起点、拖滑块改长度。关键照片可以在手机相册里随时换。
- **按设备给保存路径。** iPhone 主按钮是「保存到相册」：把同名封面 JPG 和 MOV 两项一起交给系统分享面板，面板里选「存储 2 个项目」；浏览器不支持两项分享时主按钮回到「保存实况照片包（.pvt.zip）」，把 ZIP 交给系统存进「文件」，再按 3 步导入「照片」。Android 用「保存动态照片」下载 `.jpg` 单文件。电脑自动下载一次，也能手动点。两项分享是否被相册配成一张实况照片没有真机验证。
- **批量转换。** 一次选多个视频，每个按当前格式和 3 秒自动处理，转好一个下载一个，单个失败不影响其他项。
- **可安装、可离线。** 提供 manifest、Service Worker 离线外壳、安装提示和版本更新条；首次转换下载约 31 MB 的 FFmpeg.wasm 引擎，之后从 Cache Storage 的 `livephoto-engine-v2` 读取，可在页脚「隐私说明」里清除。
- **反馈与分享都是可选入口。** 结果页保存按钮附近和首页页脚都有「分享这个工具」，优先调用系统分享并附带分享卡片（`assets/share-card.png`），不支持时复制一句介绍加网站链接；页脚「反馈问题」打开 GitHub Bug Report 模板。不会强制登录、分享或赞赏。
- **没有账号和后端。** 没有统计脚本、广告、第三方字体或脚本 CDN；不公开邮箱，不提供 mailto 入口；工具本身不收集也不发送使用数据。
- **作者与素材页。** 首页在平台选择与上传框之间放唯一的作者赞赏区：真实头像 `assets/author-avatar.jpg`、`sysyqy`、个人主页 `https://sysyqy.github.io/` 和真实微信赞赏码 `assets/sponsor-wechat.png`；原理页与海报页页脚只保留精简导航，不再重复二维码。海报页提供作者信息面板，以及三张宣传海报和一张读取 GitHub 公开数据的里程碑海报；快照由部署流程自动刷新，不编造统计数字。

## 怎么用

**iPhone / iPad（Apple 实况照片）**

1. 先确认平台选择为 iPhone，再选视频，等自动转换完成。
2. 点「保存到相册」，在分享面板里选「存储 2 个项目」，封面和视频会一起交给系统。**这条路没有真机验证。**
3. 相册里如果是一张照片加一段视频，删掉它们，点「保存实况照片包（.pvt.zip）」，在分享面板选「存储到文件」。浏览器不支持分享时点「直接下载 .pvt.zip」。
4. 打开「文件」App →「下载项」，点一下 ZIP 解压；点开解压出来的实况照片，点顶部名称选「存储到照片」。不同系统版本入口不同，**此流程尚未做真机验证**；系统不认时把 ZIP 传到 Mac，用「照片」App 的导入功能整理。

**Android（Android 动态照片）**

1. 先选 Android，再选视频，等自动转换完成。
2. 点「保存动态照片」，保存 `<时间名>MP.jpg` 单文件。
3. 到「文件 / 下载」确认文件存在，相册没显示就移到 `DCIM/Camera`，再用 Google Photos 或系统相册打开。**这只是实验支持**：Google Photos / Pixel 是规范的标准读取路径，但未做真机验证；Samsung Gallery 等品牌是否识别未知，不识别时可单独下载封面 JPG。

**Windows / macOS**

选视频后默认按 Apple 实况照片生成 `.pvt.zip`（也可以切 Android 输出 `MP.jpg`），桌面浏览器转完自动下载一次，也可手动点击下载。Mac 可尝试解压后把 `.pvt` 文件夹导入「照片」App；Windows 系统相册不使用 Apple 实况照片格式，可用压缩工具查看包内 JPG、MOV，或把文件传到手机。

## 格式与校验

**Apple 实况照片**：解析源 MP4 / MOV 的盒子结构、关键帧、编码与元数据；ffmpeg.wasm 用 `-c copy` 流拷贝成 MOV 并写入 `com.apple.quicktime.content.identifier` 与位置；`mp4.js` 追加 `still-image-time` 元数据轨；生成带配对 UUID 的 EXIF 封面，最后打包成不压缩的 `.pvt.zip`。

**Android Motion Photo 1.0**：同一套流拷贝生成 MP4（`-movflags +faststart`）；生成带 EXIF 的 JPEG 封面，插入 XMP APP1（`GCamera:MotionPhoto=1`、`MotionPhotoVersion=1`、`MotionPhotoPresentationTimestampUs` 与 `Container:Directory` 的 `Primary` / `MotionPhoto` 项）；MP4 紧贴 JPEG EOI 追加，输出文件名以 `MP.jpg` 结尾。解析时校验 `文件长度 − 视频长度 = EOI 起点`，并独立比对视频 / 音频哈希。

完整字段、样本字节数和校验记录放在[转换原理页](https://sysyqy.github.io/livephoto/paper.html)与[技术记录](docs/technical-notes.md)；2026-12-17 在 Windows 11、Edge 无头模式、3.00 秒 1280×720 H.264 + AAC 样本上，Apple 包 8 项自检通过，ExifTool 与 ffprobe 读回配对字段、位置、H.264 + AAC 与 `mebx` 数据轨；Android 文件 7 项自检通过，ExifTool 读出 `XMP-GCamera` 字段，按 `Length` 切出的尾部 MP4 为 H.264 + AAC、3.00 秒。

## 反馈问题与联系作者

- **报告 Bug**：打开 [新建 Bug Report](https://github.com/sysyqy/livephoto/issues/new?template=bug_report.yml)。模板只问问题现象、使用设备和浏览器（可选）、选择的平台格式（Apple / Android）和复现步骤（可选），不会自动附加视频、照片、转换结果、EXIF、GPS、文件名或日志。
- **反馈入口**：首页、原理页、海报页页脚都保留「反馈问题」，指向 GitHub Bug Report 模板；首页页脚另有「联系作者」（个人主页）和「分享这个工具」（优先系统分享，不支持时复制一句介绍加链接）。转换失败时错误页会多一个「反馈这个问题」，点开就是同一个 Bug Report 模板，标题预填错误标题，不带文件名、路径或日志。全站不公开邮箱，也不提供 mailto 入口。
- 反馈时请描述现象和操作步骤，**不要上传**包含个人内容的视频、照片、转换结果，或带完整文件路径、查询参数的截图。
- 报错页、转换失败和批量失败旁边都有「复制诊断信息」，点一下把错误码、文件类型与大小、视频参数、浏览器环境复制到剪贴板，粘贴进 Issue 即可定位；诊断信息不含文件名、路径和文件内容。
- 错误码：E101 文件是空的 · E102 文件超过 2 GB · E103 浏览器跑不动转换引擎 · E104 读取文件失败 · E105 解析视频失败 · E106 WebM / MKV · E107 不是 MP4 / MOV · E108 读不出时长 · E109 装不进当前输出格式 · E201 转换失败 · E202 批量未归类失败。
- 仓库的分享预览图用 `docs/assets/repo-social-preview.png`（1280×640），在仓库 Settings → General → Social preview 里上传；GitHub 没有提供上传它的 API。

## 限制与未验证项

- **未做手机真机验证。** 本轮只在桌面 Edge 无头模式（含 iPhone / Android UA 与 Web Share 桩）测试了页面、转换、文件结构和分享调用分支。不能把模拟当成真机。
- **iPhone 导入未真机验证。** 网页不能直接写入 iOS「照片」App；两项分享的「存储 2 个项目」是否被相册配成一张实况照片、ZIP 在「文件」App 中如何解压、`.pvt` 在具体 iOS 版本上用什么入口导入，都需按真机实测。页面只承诺把文件交给系统并给出步骤，不能确认是否已存进相册。
- **Android 相册兼容性未知。** Motion Photo 1.0 文件结构、XMP、字节长度与尾部视频已经用 ExifTool 和 ffprobe 读回验证，但 Google Photos / Pixel、Samsung Gallery、小米、OPPO、vivo 等相册均未真机实测；HDR / 10-bit 源在相册里的动态还原也未知。
- **PWA 真机安装未验证。** Service Worker、缓存命中、离线加载与更新流程在本地桌面 Edge 测试；iOS Safari「添加到主屏幕」和 Android Chrome 的真实安装表现需真机确认。
- **编码范围。** 源文件只接受 H.264 / HEVC 的 MP4、MOV；Android 路径要求 AAC 音轨；WebM、VP9、AV1、ProRes 会被直接拒绝，不会偷偷转码。
- **真无损的技术边界。** 「真无损」指音频和视频压缩码流不重新编码；容器、索引、元数据轨、`metadata.plist` 和封面 JPEG 会重新生成。HDR / 10-bit 源的视频码流与色彩信息保留，但封面是 SDR JPEG，不带增益图。
- **其他。** 单文件上限 2 GB；不伪造运动传感器数据、vitality 评分或 live-photo-info，不保证锁屏动态壁纸；关键帧对齐会让实际起点 / 时长与滑块略有出入。

## 隐私说明

- 没有账号、后端、上传接口、统计脚本和广告；视频文件只在浏览器本地处理，不上传到转换服务器，只处理你主动选择的视频。
- 视频全程停留在浏览器内存里，关闭页面即销毁，服务器上没有副本；页面仍会从本站加载静态资源、字体和转换引擎。
- 主工具页只从本站加载自托管字体、静态资源和 FFmpeg 引擎，没有第三方字体或脚本 CDN；Cache Storage 只存静态外壳与引擎，不存用户视频、封面或结果。海报素材页的里程碑海报会优先请求 GitHub 公开仓库 API（Stars、Forks、Watchers），同一浏览器 5 分钟内复用本机缓存；接口限流或不可达时显示 `web/data/milestone.json` 里由 GitHub API 读取的真实快照（每次部署与每 6 小时定时部署由 Actions 刷新），不携带用户数据。
- iPhone 的系统分享由 Web Share API 交给操作系统，网页无法得知最终存到了哪里；分享面板显示文件不等于已经识别为实况照片。
- 站点托管在 GitHub Pages，访问日志由 GitHub 按其常规规则记录；工具本身不接统计，不收集也不发送使用数据。
- 无痕窗口或禁用缓存的浏览器可能不保存缓存，但转换仍可用。

## 本地运行

纯静态站点，没有构建步骤：

```bash
git clone https://github.com/sysyqy/livephoto.git
cd livephoto/web
python -m http.server 8000
```

打开 <http://localhost:8000>。不要直接双击 `index.html`，ES module 和 Service Worker 在 `file://` 下不工作。修改页面文字后需要重新裁剪字体子集（`assets/fonts/*.woff2`），避免新字回退系统字体；海报页的 Canvas 文字也依赖同一套字体子集。发布通过 `.github/workflows/deploy.yml` 把 `web/` 部署到 GitHub Pages；部署 workflow 会在上传 Pages 产物前用内置 `GITHUB_TOKEN` 调用 GitHub API 重新生成 `web/data/milestone.json`（包含 `stargazers_count`、`forks_count`、`subscribers_count`、`pushed_at` 与 `fetchedAt`），推送与每 6 小时定时部署都会刷新。本地开发需手动更新时用 `gh api repos/sysyqy/livephoto` 的真实返回生成，不要手写数字。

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
  robots.txt / sitemap.xml / llms.txt
  LICENSE                  许可说明（保留所有权利）
  js/
    app.js                 首页状态、格式切换、抽帧调度、保存教程、批量与 PWA
    paper.js               原理页目录滚动、高亮同步、阅读进度与赞赏弹窗
    poster.js              海报 Canvas 绘制、PNG 下载、GitHub 公开数据与真实快照回退
    share.js               系统分享 / 复制链接与一句客观介绍
    pipeline.js            Apple / Android 双目标转换主管线
    motionphoto.js         Android Motion Photo 1.0 XMP 构造、拼接、解析与检查
    mp4.js                 MP4/MOV 盒子解析、关键帧、Apple 实况字段注入
    exif.js                封面 JPEG 的 EXIF / GPS / Apple MakerNote
    cover.js               抽帧（时间轴缩略图与封面取帧）
    ffmpeg.js              ffmpeg.wasm 加载、调用与引擎缓存
    zip.js                 不压缩 ZIP 打包
  assets/
    logo.svg / favicon.svg 原创站点图标
    icon-192.png / icon-512.png / icon-maskable-512.png / apple-touch-icon.png
    og-cover.png           1200×630 分享图
    share-card.png         1200×900 分享卡片（随系统分享发送）
    sponsor-wechat.png     微信赞赏码（真实图片）
    author-avatar.jpg      作者公开头像（GitHub 头像 240×240）
    fonts/                 四款自托管字体的 woff2 子集与 fonts.css
  data/
    milestone.json         GitHub API 读取的真实仓库数据快照（部署与定时部署时刷新，接口限流/不可达时回退）
  vendor/ffmpeg/           ffmpeg.wasm 单线程引擎
docs/
  assets/livephoto-flow.gif 实际页面流程 GIF（README 使用）
  technical-notes.md       技术问题与验证记录
  agent-notes.md           面向后续开发者的增量经验规则
.github/
  ISSUE_TEMPLATE/bug_report.yml 简短 Bug Report 表单
  workflows/deploy.yml           GitHub Pages 部署
```

## 许可

新版本为保留所有权利，详见根目录 `LICENSE` 与 `web/LICENSE`。早期版本曾按 MIT License 发布，仅适用于对应历史版本；自 2026-12-17 起的新版本不再沿用 MIT。项目内的 FFmpeg / ffmpeg.wasm 等第三方开源组件遵循各自许可。

设计与开发：sysyqy · <https://sysyqy.github.io/> · <https://github.com/sysyqy> · 反馈：<https://github.com/sysyqy/livephoto/issues/new?template=bug_report.yml>