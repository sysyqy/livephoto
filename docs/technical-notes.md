# LivePhoto 技术记录

记录时间：2026-12-17（UTC+8）
对应版本：V3 提交 `6cee16b` 及随后的作者信息 / 海报素材 / 原理页标题补充提交
测试环境：Windows 11，桌面 Microsoft Edge 无头模式（Playwright 驱动），Node.js v22.23.2，ExifTool 13.61，ffprobe 9.1-full_build；无 iPhone / Android 真机。

本文只记录本轮实际定位并解决的问题，按「问题 / 原因 / 处理方式 / 验证结果 / 限制与后续」展开。所有数值来自本机转换产物或公开接口，不把 UA 模拟写成真机通过。

## 1. Apple 实况照片输出与 iPhone 保存路径

**问题**：旧版结果页只给单个下载按钮，iPhone 上既不能把结果直接写进「照片」App，也不清楚该保存哪些文件。

**原因**：iOS Safari 没有向「照片」App 写入 Live Photo 的 Web API；Apple 实况照片要求同名 JPG、MOV 与配对 UUID 同时存在，单发一张图片或一个 MOV 都不成立。

**处理方式**：
- `web/js/pipeline.js` 的 `convert()` 生成同名 JPG + MOV + `metadata.plist`，`pvtZip()` 用不压缩 ZIP 打包输出 `.pvt.zip`，避免二次压缩大视频。
- `web/js/mp4.js` 的 `injectLivePhoto()` 在 MOV 里写入 `com.apple.quicktime.content.identifier`、位置及 `still-image-time` 元数据轨；`web/js/exif.js` 的 `buildExifApp1()` 在封面写同一 UUID。
- `web/js/app.js` 的 `handleAppleShare()` 先探测 `navigator.canShare({ files })`：支持就调用 `navigator.share()` 把 ZIP 交给系统；用户取消（`AbortError`）只提示、不自动另存；不支持或失败时回退 `downloadBlob()` 下载 `.pvt.zip`。

**验证结果**：桌面 Edge 无头模式生成 `.pvt.zip`；ExifTool 读到封面 MakerNote 的 ContentIdentifier，ffprobe 读到 MOV 的配对 UUID、位置字段、H.264 + AAC 和 `mebx` 数据轨；8 项自检通过。用 iPhone UA 和 Web Share 桩验证了支持、取消、失败、不支持四条分支。

**限制与后续**：没有 iOS 真机；`.pvt.zip` 在「文件」App 解压后用什么入口导入「照片」、系统分享面板是否直接列出「照片」，取决于 iOS 版本和浏览器，仍需真机实测。页面文案只能写「把文件交给系统」，不能写「已保存到相册」。

## 2. Android Motion Photo 1.0 文件构造与编码守卫

**问题**：需要输出一个 Android 规范认得的单文件动态照片，同时不能在源视频编码不兼容时偷偷转码。

**原因**：Motion Photo 1.0 是「带 XMP 目录的 JPEG + 紧贴 EOI 的尾部 MP4」；XMP 必须声明 `Primary` 与 `MotionPhoto` 两项和视频字节长度。Android 路径还要求 AAC 音轨、H.264 / HEVC 视频；源文件是其他编码时流拷贝会失败或产生不能播放的文件。

**处理方式**：
- `web/js/motionphoto.js`：`buildMotionPhotoXmp()` 生成包含官方 GCamera / Container / Item 命名空间的 XMP；`insertXmpIntoJpeg()` 在 JPEG EXIF 后插入 APP1（已有 XMP 则替换）；`buildMotionPhoto()` 在 EOI 后追加 MP4 并计算 `Item:Length`；`inspectMotionPhoto()` 反向解析并校验 `文件长度 − 视频长度 = EOI 起点`。
- `web/js/pipeline.js`：Android 分支流拷贝 MP4 时用 `-movflags +faststart`，不写 Apple 配对字段；输出文件名以 `MP.jpg` 结尾。
- `web/js/app.js`：`ANDROID_VIDEO_CODECS` 校验视频编码，非 H.264 / HEVC 直接给出 `badVideo` 提示；Android 路径不伪造 Apple UUID，也不生成 `.pvt`。

**验证结果**：3.00 秒、1280×720、H.264 + AAC 样本输出 `MP.jpg` 共 1,209,098 字节，其中 JPEG 88,920 字节、尾部 MP4 1,120,178 字节、XMP 836 字节，XMP 时间戳 2,900,000 微秒；ExifTool 13.61 读出 `XMP-GCamera` 的 `MotionPhoto=1` 与 `MotionPhotoVersion=1`；按 `Length` 切出的尾部 MP4 经 ffprobe 读为 H.264 + AAC、3.00 秒；7 项自检通过。WebM / VP9 样本被直接拒绝，没有发生转码。

**限制与后续**：Google Photos / Pixel 是规范的标准读取路径，但没有 Android 真机验证；Samsung Gallery、小米、OPPO、vivo 等品牌相册是否识别未知。Android 动态照片在页面和海报中都标注为实验支持。

## 3. 不伪造 EXIF 与视频元数据

**问题**：旧逻辑在源视频没有厂商 / 机型字段时，会给封面补上 Apple / iPhone，属于编造。

**原因**：EXIF 默认值和真实源文件元数据混在一起，下载后无法分辨哪些字段是文件本来有的。

**处理方式**：`web/js/pipeline.js` 的 `resolveCaptureTime()` 按源视频时间解析，源文件没有拍摄时间时不写 EXIF 拍摄时间；`web/js/exif.js` 的 `buildExifApp1()` 在源视频缺 make / model 时保持字段为空；GPS 只在源视频带 ISO 6709 坐标时写入；不生成运动传感器轨、vitality 评分或 `live-photo-info`。

**验证结果**：无元数据样本 `src_nometa.mp4` 转换后，封面 EXIF 不含 Apple / iPhone 默认值，也没有伪造的拍摄时间和 GPS。

**限制与后续**：源视频自身写错元数据时工具会原样保留，不做真实性判定；HDR / 10-bit 源保留视频码流，但封面始终是 SDR JPEG，不含 HDR 增益图。

## 4. PWA 离线外壳与引擎缓存分离

**问题**：首次转换要下载约 31 MB 的 ffmpeg.wasm；Service Worker 如果缓存过宽或缓存版本混用，会重复占空间或把引擎误删。

**原因**：wasm 文件大，不适合放进预缓存外壳；旧版本 Service Worker 升级后需要清理旧外壳与旧引擎缓存，但查询缓存状态时也不能凭空创建空缓存。

**处理方式**：
- `web/sw.js`：`CACHE_VERSION` 当前为 `livephoto-shell-v4-20261217`，`ENGINE_CACHE` 为 `livephoto-engine-v2`；`SHELL` 预缓存页面、样式、脚本、字体、图标与 OG 图，不预缓存 `ffmpeg-core.wasm`；`activate` 时删除旧 `livephoto-shell-*` 与旧 `livephoto-engine-*`。
- `web/js/ffmpeg.js`：`readCachedWasm()`、`writeCachedWasm()` 与 `engineCacheInfo()` 通过 `caches.has()` 先确认缓存存在，避免状态查询创建空缓存；`ffmpeg.js` 与 `sw.js` 都使用 `livephoto-engine-v2`。

**验证结果**：本地 8126 端口测试（2026-12-17）：SW activated，外壳预缓存 37 项（含 `poster.html`、`poster.css`、`js/poster.js` 与 `data/milestone.json`）；首页联网请求只到同源，无第三方请求；离线首页、原理页与海报页均可打开，海报页离线时自动回退到同源真实快照；旧 `livephoto-shell-v3-old` / `livephoto-engine-v1` 在激活时被删。此前 V3 在 8124 / 8125 测试中已验证第二次转换 wasm 请求数为 0、清除缓存后 `livephoto-engine-v2` 被删除。

**限制与后续**：GitHub Pages 不能设置 COOP / COEP，所以只能用单线程 ffmpeg.wasm；iOS Safari 与 Android Chrome 的真实 PWA 安装未做真机验证。以后改静态资源要同步提升 `CACHE_VERSION`，改引擎文件才提升 `ENGINE_CACHE`。

## 5. 赞赏入口与一次性提示面板

**问题**：首页顶部赞赏按钮一度不显示 / 点击无反应；转换完成后的小提示面板会提前消耗「每会话一次」的显示机会。

**原因**：`app.js` 有过一个多余的大括号导致模块初始化中断；`hideSponsorSheet()` 里误调用了 `markSponsorSeen()`，转换开始前清理界面时就把本次会话标记成已展示。

**处理方式**：修复语法错误；`showSponsorSheet()` 负责写入 `sessionStorage` 的 `lp-sponsor-auto-v3`，`hideSponsorSheet()` 只隐藏面板、不改标记；`maybeShowSponsorSheet()` 在转换成功 1.6 秒后检查会话状态、分享中、页面隐藏与弹窗状态再决定是否显示。

**验证结果**：首页与原理页点击顶部「赞赏」都能打开 `#qrDialog` 大图；转换成功后桌面右下角 / 手机底部出现一次小面板；同一会话第二次转换不再弹出；关闭和「稍后」都不影响主保存按钮。

**限制与后续**：`sessionStorage` 被禁用时会在当前页面生命周期内重复尝试，不阻塞转换；没有跨会话持久化，这是有意设计。

## 6. 海报素材页：Canvas 导出与真实数据

**问题**：需要三张可下载的宣传海报和一张里程碑海报，但不能伪造头像、二维码或使用量；站点没有后端和统计脚本。

**原因**：项目是纯静态 GitHub Pages，没有访问量或生成次数接口；作者真实头像和「扫码可验证」的二维码生成 / 解码工具在本轮环境也不具备。若写死 Stars / 下载数或生成假二维码，会直接违背真实性要求。

**处理方式**：
- `web/poster.html` + `web/poster.css` + `web/js/poster.js`：用 Canvas 2D 按固定像素尺寸绘制三张宣传海报（1600×1200、1200×1600、1080×1350），下载按钮通过 `canvas.toBlob()` 与临时 `<a download>` 导出 PNG；`drawIntro()`、`drawSteps()`、`drawPrivacy()` 中的文案与当前功能及未验证声明一致。
- 里程碑海报 `drawMilestone()` / `refreshMilestone()`：打开页面时先请求 `https://api.github.com/repos/sysyqy/livephoto`，使用 `stargazers_count`、`forks_count`、`subscribers_count`（Watchers；不用与 Stars 同值的 `watchers_count`）和 `pushed_at`，并标注读取时间（UTC+8）。测试时本机出口 IP 触发 GitHub 未登录 API 限流（HTTP 403，60 次/小时已用尽），因此增加同源回退 `web/data/milestone.json`：该文件由 `gh api repos/sysyqy/livephoto` 的真实返回生成（Stars 1、Forks 0、Watchers 0，快照读取于 2026-12-17 03:40 UTC+8）。实时接口失败时，海报上方与数据框明确标注「真实快照 · 非实时」和快照时间；实时与快照都失败时不显示任何统计数字，禁用下载，允许点「刷新数据」重试。
- 作者头像统一用圆形文字占位，不采用随机图或 AI 人脸；联系邮箱与 GitHub 个人主页作为公开入口。海报不生成二维码，只保留可读网址；等有真实扫码验证条件后再补。

**验证结果**：桌面 Edge 无头模式实测（2026-12-17）：海报页 1440 / 390 / 320 宽度 `scrollWidth` 等于视口宽度，无横向溢出；四张 Canvas 尺寸为 1600×1200、1200×1600、1080×1350、1080×1350；三张宣传海报与里程碑海报下载的 PNG 实际尺寸与 Canvas 一致。实时 API 在测试环境返回 403 时自动回退真实快照，下载按钮可用；用真实仓库数值构造的 200 响应验证了实时成功分支（状态栏「已读取实时数据」，刷新按钮恢复可用）；同时中止 API 与快照请求时进入失败态，不绘制数字且下载按钮禁用；离线重载海报页可读取缓存快照。原理页与首页页脚作者信息、邮箱、GitHub 链接和「海报素材」入口可点击，主工具页没有第三方请求。

**限制与后续**：海报页会直接访问 GitHub 公开 API，未登录请求限制为每小时 60 次，超限时回退到快照并标明非实时；访问量与生成次数统计仍缺失，等有真实统计接口再接，不写估算值。真实头像和 AI 生成海报提示词尚未提供，当前 Canvas 海报作为可用基线，后续可直接替换或新增版本。

## 7. 原理页标题整理

**问题**：原理页主标题和多个章节标题过长，一个标题里塞了两个以上概念，手机端首屏出现孤字与拥挤换行。

**处理方式**：保留摘要和 10 节目录结构，只重写标题文案：主标题改为「转换原理」，副标题「视频怎么变成手机认得的动态照片」；章节标题统一为短标签，目录同步。正文、公式、表格与结论不改。另外把 `web/js/paper.js` 的目录高亮参考线从 150 调整到 180：章节滚动对齐后顶部约在 166px（`scroll-padding-top: 84px` 加 `scroll-margin-top: 92px`），原参考线会把当前章节误判成上一节。

**验证结果**：桌面 1440 与手机 390 / 320 宽度下标题不再出现孤字，目录高亮和阅读进度正常；滚动到「02 两种动态照片」时目录高亮同步切到 02；锚点 id 不变，旧链接仍可跳到对应章节；离线打开原理页时标题、摘要与 10 项目录完整。