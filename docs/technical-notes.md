# LivePhoto 技术记录

记录时间：2026-12-17（UTC+8）
对应版本：V3 提交 `6cee16b` 及后续补充提交（含 2026-12-17 反馈入口、分享、SEO、预览可靠性、页面壳对齐与 C0141 实测）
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
- `web/sw.js`：`CACHE_VERSION` 在 V5 时为 `livephoto-shell-v5-20261217`，第 9 节反馈与增长优化后升为 `livephoto-shell-v6-20261217`；`ENGINE_CACHE` 仍为 `livephoto-engine-v2`；`SHELL` 预缓存页面、样式、脚本、字体、图标、作者头像、赞赏码与 OG 图，不预缓存 `ffmpeg-core.wasm`；`activate` 时删除旧 `livephoto-shell-*` 与旧 `livephoto-engine-*`。
- `web/js/ffmpeg.js`：`readCachedWasm()`、`writeCachedWasm()` 与 `engineCacheInfo()` 通过 `caches.has()` 先确认缓存存在，避免状态查询创建空缓存；`ffmpeg.js` 与 `sw.js` 都使用 `livephoto-engine-v2`。

**验证结果**：本地 8126 端口测试（2026-12-17）：SW activated，缓存键只有 `livephoto-shell-v5-20261217`，外壳预缓存 38 项（含 `assets/author-avatar.jpg`、`poster.html`、`poster.css`、`js/poster.js` 与 `data/milestone.json`）；首页联网请求只到同源，无第三方请求；离线首页、原理页与海报页均可打开，海报页离线时自动回退到同源真实快照；旧 `livephoto-shell-v3-old` / `livephoto-engine-v1` 在激活时被删。此前 V3 在 8124 / 8125 测试中已验证第二次转换 wasm 请求数为 0、清除缓存后 `livephoto-engine-v2` 被删除。

**限制与后续**：GitHub Pages 不能设置 COOP / COEP，所以只能用单线程 ffmpeg.wasm；iOS Safari 与 Android Chrome 的真实 PWA 安装未做真机验证。以后改静态资源要同步提升 `CACHE_VERSION`，改引擎文件才提升 `ENGINE_CACHE`。

## 5. 首页作者赞赏区与一次性轻提示

**问题**：首页只放「赞赏作者」按钮不够直接；旧版结果提示是 `position: fixed` 面板，会盖在结果页底部；导航「赞赏」只弹大图，不能带用户找到作者信息。

**原因**：旧实现把赞赏码藏在 `#qrDialog` 里，首页看不到二维码；`sponsor-sheet` 固定在视口底部，高度较大，手机端整条覆盖页面；导航绑定 `data-open-qr` 后只会开弹窗。

**处理方式**：
- 首页主工作区下方、页脚上方新增紧凑的 `#support` 作者与赞赏区：左侧为真实头像（`assets/author-avatar.jpg`，46px 圆形）、`sysyqy` 和指向 `https://sysyqy.github.io/` 的个人主页入口；右侧直接显示真实微信赞赏码 `assets/sponsor-wechat.png`（桌面 92px、手机 84px，320 宽度 76px），点二维码仍可打开 `#qrDialog` 大图；没有新增营销文案。
- 导航「赞赏」和首页页脚「赞赏」改为指向 `#support`，`initSponsor()` 只给 `[data-open-qr]` 绑定弹窗。
- `#sponsorSheet` 移到主工作区后面的正常文档流，宽度对齐工作区（桌面最大 920px，手机 12px 边距），`position: relative`，不再是固定底部浮层；转换成功后仍由 `maybeShowSponsorSheet()` 显示一次，`sessionStorage` 键仍为 `lp-sponsor-auto-v3`，开始新转换 / 重选文件会隐藏；关闭按钮、不抢焦点、不遮挡保存按钮。
- 首页、原理页、海报页的页脚作者卡片和海报页作者面板统一换成真实头像，并链接个人主页、邮箱和项目仓库。

**验证结果**：桌面 1440 / 手机 390 / 320 宽度无横向溢出；作者区在 1440 宽度位于 y=775（主工作区底部 757、页脚顶部 1139），首页首屏即可看到；`#support` 内二维码 `naturalWidth=510`、头像 `naturalWidth=240`；点击二维码打开 `#qrDialog`，关闭后恢复；点击导航「赞赏」只滚动到 `#support`，不弹窗；真实 Android 转换完成后桌面与手机端提示面板 `position: relative`，手机 390 宽度下面板矩形为 top 1119–1237，保存按钮为 474–526，无重叠，`document.activeElement` 为 `BODY`，关闭后 `hidden=true`；同一会话第二次转换不再显示。

**限制与后续**：二维码只展示用户提供的真实微信赞赏码图片，本环境没有扫码解码能力，未做实际付款验证；`sessionStorage` 被禁用时会在当前页面生命周期内重复尝试，不阻塞转换。

## 6. 海报素材页：Canvas 导出与真实数据

**问题**：需要三张可下载的宣传海报和一张里程碑海报，但项目没有后端和访问次数统计，不能伪造统计数字；作者头像和赞赏码也必须来自真实文件。

**原因**：项目是纯静态 GitHub Pages，没有访问量或生成次数接口；早期版本用文字占位代替头像。若写死 Stars / 下载数或生成假二维码，会直接违背真实性要求。

**处理方式**：
- `web/poster.html` + `web/poster.css` + `web/js/poster.js`：用 Canvas 2D 按固定像素尺寸绘制三张宣传海报（1600×1200、1200×1600、1080×1350），下载按钮通过 `canvas.toBlob()` 与临时 `<a download>` 导出 PNG；`drawIntro()`、`drawSteps()`、`drawPrivacy()` 中的文案与当前功能及未验证声明一致。
- 里程碑海报 `drawMilestone()` / `refreshMilestone()`：打开页面时先请求 `https://api.github.com/repos/sysyqy/livephoto`，使用 `stargazers_count`、`forks_count`、`subscribers_count`（Watchers；不用与 Stars 同值的 `watchers_count`）和 `pushed_at`，并标注读取时间（UTC+8）。2026-12-17 本轮测试时本机出口 IP 再次触发 GitHub 未登录 API 限流（HTTP 403），同源回退 `web/data/milestone.json` 为 `gh api repos/sysyqy/livephoto` 的真实返回（Stars 1、Forks 0、Watchers 0，快照读取于 2026-12-17 03:40 UTC+8）。实时接口失败时，海报上方与数据框明确标注「真实快照 · 非实时」和快照时间；实时与快照都失败时不显示任何统计数字，禁用下载，允许点「刷新数据」重试。Canvas 调色板同步为站点浅蓝白配色。
- 作者信息使用公开真实头像 `assets/author-avatar.jpg`（GitHub 头像 240×240，来源 `https://github.com/sysyqy.png?size=240`）与用户提供的真实微信赞赏码 `assets/sponsor-wechat.png`（510×510），不再使用文字占位或假二维码；作者面板与页脚链接 `https://sysyqy.github.io/`、GitHub 与公开邮箱。

**验证结果**：桌面 Edge 无头模式实测（2026-12-17）：海报页 1440 / 390 / 320 宽度 `scrollWidth` 等于视口宽度，无横向溢出；四张 Canvas 尺寸为 1600×1200、1200×1600、1080×1350、1080×1350；作者面板头像 `naturalWidth=240`、显示 72px，页脚头像加载正常；实时 API 返回 403 时自动回退真实快照，里程碑海报下载 PNG 为 1080×1350，页面明确标注「真实快照 · 非实时」；离线重载海报页仍可读取缓存快照。原理页与首页页脚作者信息、邮箱、个人主页、GitHub 链接和「海报素材」入口可点击，主工具页没有第三方请求。

**限制与后续**：海报页会直接访问 GitHub 公开 API，未登录请求限制为每小时 60 次，超限时回退到快照并标明非实时；访问量与生成次数统计仍缺失，不写估算值。用户另提供的海报图片生成提示词与成图尚未到达，当前 Canvas 海报作为可用基线，后续按新提示词替换或新增版本。

## 7. 原理页标题整理与目录跳转修复

**问题**：原理页主标题和多个章节标题过长，手机端首屏出现孤字与拥挤换行；目录点击后高亮不同步、切到 02 后跳到别处或停在上一节，移动端当前项不居中，刷新 / 前进后退 / 快速连点表现不稳定。

**原因**：
- 旧 `paper.js` 把高亮参考线写死成 `const line = 180`，依赖 `html { scroll-padding-top: 84px }` 加章节 `scroll-margin-top: 92px` 的原生锚点定位；移动端还叠加吸顶横向目录，实际偏移会随视口和导航收缩变化，固定 180 不可靠。
- 点击目录后浏览器先执行原生平滑滚动，下一帧 `updateReading` 会把高亮改回上一节；连续快速点击时多次原生 animate 互相抢占。
- 全局 `html { scroll-behavior: smooth }` 会让自定义逐帧 `window.scrollTo(0, y)` 也被浏览器二次平滑，导致滚动滞后、历史返回位置错乱。
- 章节入场动画使用 `transform: translateY(10px)`，动画结束前后 `getBoundingClientRect().top` 差 10px，影响目标滚动位置。
- 浏览历史默认恢复滚动位置，会和 `popstate` / `hashchange` 的处理互相覆盖。

**处理方式**：
- 保留摘要与 10 节目录结构、全部正文与锚点 id 不变，只整理标题层级（主标题「转换原理」、副标题与 10 个短章节标题，见 V4 修订）。
- `paper.css`：原理页 `html { scroll-padding-top: 0 }`，章节 `scroll-margin-top` 改用 `--paper-anchor-offset` 变量；入场动画改为只淡入、不做位移。
- `paper.js`：`anchorOffset()` 动态测量滚动后导航高度（57px 含边框）与移动端吸顶目录 `top + offsetHeight`，写入 `--paper-anchor-offset`（桌面实测 79px，移动端 123px），高亮参考线取 `offset + 12`。
- 点击目录 `preventDefault()`，立即 `setActive(id)` 并把目录项居中，使用自带 rAF 缓动 `animateScrollTo()`（280–700ms，`behavior: 'instant'` 绕开全局 CSS 平滑），新点击会取消上一次动画；滚动期间用 `lockId` 锁住高亮，结束后按动态参考线接管；滚轮、触摸或翻页键会立即解除锁定。
- 用 `history.pushState` 写入 `#id`，在离开当前历史项前用 `replaceState` 记录 `lpScrollY`；设置 `history.scrollRestoration = 'manual'`，监听 `popstate` 与 `hashchange` 并合并到一帧处理；初始 hash 在字体加载与 `load` 后按实际偏移重新对齐。
- 保留阅读进度条 `#readBar`、`#tocPercent`、入场动画、赞赏弹窗与分享按钮。

**验证结果**：桌面 Edge 无头模式 1440 宽度：依次点击 01–10 共 10 项目录，全部高亮对应项，前 9 项章节顶部实测 79px（与动态偏移一致），第 10 项因页面底部限制停在可滚动最大值；点击 02 后 250ms 正在滚动时已高亮 02，1.05s 停在顶部 79px 且仍为 02；快速连续点击 03 / 05 / 02 后最终高亮 02、hash `#formats`、顶部 79px；浏览器后退回到 `#android-format` 并高亮 05（顶部 79px），前进回到 02（顶部 79px）；带 `#formats` 刷新与直接打开 `#apple-meta` 均定位准确并正确高亮；手动滚动越过高亮参考线时高亮切换，进度条百分比更新。手机 390 宽度：点击 02 / 05 / 08 后章节顶部 123px，05 与 08 的目录项中心与容器中心偏差 0px（02 靠最左受边界限制 `scrollLeft=0`）；手机 320 宽度点击 09 顶部 123px，`scrollWidth` 等于 320px；`prefers-reduced-motion: reduce` 下点击 03 后 80ms 即定位到 79px 并高亮 03；全程无控制台错误，标题、摘要、目录文字与论文正文未改。

**限制与后续**：手机会话中横向目录居中在两端条目（01、02、09、10）受滚动边界限制只能尽量靠边；原理页目录只在同页锚点生效，不提供跨页滚动。

## 8. 恢复浅蓝白主题与静态图片资源同步

**问题**：上一版把首页、原理页、海报页整体改成暖米白 / 陶土橙，首页说明文字重复、首屏内容过杂；只替换 CSS 变量会留下多处硬编码暖色，图标、Logo、OG 分享图也是暖色位图，站点会出现一半蓝一半暖。

**原因**：暖色值既写在 `styles.css` 的 CSS 变量里，也散落在 `paper.css`、`poster.css`、`poster.js` 的 Canvas 调色板、`manifest.webmanifest`、`theme-color` 与内联 SVG 里；`icon-*.png`、`apple-touch-icon.png`、`og-cover.png` 是位图，必须重新渲染。旧蓝白 OG 图是早期文案，不能直接复用。

**处理方式**：
- 以 V3 之前的蓝白变量为基准（`--paper:#F2F5FA`、`--accent:#2563D9`、`--ink:#111A2A` 等），清理全部硬编码暖色，并同步 `manifest.webmanifest`、三页 `theme-color`、`logo.svg`、`favicon.svg`、`paper.css`、`poster.css`、`poster.js` Canvas 配色。
- 首页删除重复的 eyebrow、长说明、`pick-note`、首页内嵌的转换原理折叠与独立引擎缓存行；保留短说明、格式选择、上传区、结果页保存步骤；安装入口与引擎缓存并入「隐私与设置」折叠。
- 用 Edge 无头模式按 512×512 透明背景重新渲染蓝白 SVG 图标，再生成 192px、maskable 512px（浅蓝底居中 360px 徽标）与 180px apple-touch-icon；用 1200×630 HTML 模板配当前文案重新渲染 `og-cover.png`。

**验证结果**：首页、原理页、海报页 1440 / 390 / 320 宽度均无横向溢出（`scrollWidth` 等于 `innerWidth`）；页面主色、Logo、favicon、manifest 主题色、PNG 图标与 OG 图均为浅蓝白；新 OG 图包含当前 Apple `.pvt.zip` 与 Android `MP.jpg` 文案；`og-cover.png` 1200×630、`icon-192.png` 192×192、`icon-512.png` 512×512、`icon-maskable-512.png` 512×512、`apple-touch-icon.png` 180×180；首页正文与样式重新跑字体子集。

**限制与后续**：分享卡缓存由各平台决定，更新 OG 后旧分享可能仍显示旧图；`og-cover.png` 的字体依赖本机已安装或自托管的字体子集，后续改文案需重新渲染。

## 9. 反馈入口、分享、SEO 与真实体验小 Bug 修复

**问题**：完整走查首页、原理页和海报页时复现了 4 个用户可感知问题，同时缺少正常网站的反馈入口与搜索呈现配置：
- 转换完成后桌面端 450ms 自动下载与用户立即点击保存叠加，同一结果文件下载 2 次；
- 结果页出现后 1.6s 赞赏轻提示计时器未随「再转一个」清理，返回选文件阶段后仍弹出 `#sponsorSheet`；
- 键盘用户按 Tab 无法聚焦上传区（`#drop` 没有 `tabindex` 与按钮语义，`#fileInput` 为 `hidden`）；
- 手机 390px 宽页脚下链接高度仅 22px、分享按钮 36px，赞助关闭按钮 34px，触控区域偏小；
- 旧版转换失败只显示 `Failed to fetch` 等原始错误，没有可执行下一步；批量转换没有取消剩余入口；`poster.html` 仍带 `noindex,follow` 且未进入 sitemap。

**处理方式**：
- `web/js/app.js`：`showResult()` 的自动下载计时器存入 `state.autoDownloadTimer`，`clearAutoDownloadTimer()` 在手动保存、批量 ZIP 下载、`cleanupFile()` 与重新转换时清理；450ms 回调触发前再检查 `state.result === res`。`hideSponsorSheet()` 清理 `sponsorAutoTimer`，弹出回调要求当前阶段是 `result` 或 `batch`。
- 键盘与状态：`#drop` 增加 `role="button" tabindex="0"` 与 `aria-label`，Enter / Space 触发文件选择；转换中 `beforeunload` 才提示离开，选文件 / 结果页不拦；批量进行中按钮改为「取消剩余」，取消后恢复「换一批」并截断剩余队列；批量下载按钮增加 `aria-label="下载 <outName>"`。
- 错误提示：新增 `browserRuntimeIssue()` 前置检查 `WebAssembly` / `Worker`，不可用时给出更换浏览器或从内置浏览器菜单打开的说明；`explainConvertError()` 按引擎下载 / 内存 / 配额 / 解码失败映射可读提示，写入 `#convErrorTip`。
- `web/styles.css`：页脚链接与按钮统一 `inline-flex` 最小高度 36px（移动端 44px），作者链接移动端 40px，赞助关闭按钮移动端 44×44，`.batch-status` 增加 `overflow-wrap:anywhere`，上传区 `:focus-visible` 有清楚焦点样式。
- 反馈入口：首页、原理页、海报页页脚统一加入「反馈问题」与「联系作者」；反馈指向 `https://github.com/sysyqy/livephoto/issues/new?template=bug_report.yml`，当时还提供过「联系作者」邮箱入口（后续已移除）；新增 `.github/ISSUE_TEMPLATE/bug_report.yml`，只收集问题现象、设备和浏览器（可选）、平台格式（Apple / Android）、复现步骤（可选），顶部明确要求不要上传视频、照片、结果、EXIF、GPS 或路径截图，表单不自动附加任何用户数据。
- `web/js/share.js`、`paper.js`、`poster.js`：统一文案为一句客观介绍加链接（首页为「这个网页可以把视频转换成手机实况照片」）；优先 `navigator.share({title,text,url})`，用户取消 `AbortError` 静默结束，不支持或失败时复制「介绍 + URL」；结果页保存按钮下方新增轻量「分享这个工具」入口，页脚分享按钮与结果页共用逻辑。
- SEO：首页增加 `robots` 与图片 alt 元数据；`poster.html` 移除 `noindex` 改为 `index,follow,max-image-preview:large` 并补 keywords / Open Graph / Twitter 元数据；`sitemap.xml` 加入 `poster.html`；三个页面保留各自 canonical、title 与 description。
- 缓存：`web/sw.js` 的 `CACHE_VERSION` 升到 `livephoto-shell-v6-20261217`，引擎缓存 `livephoto-engine-v2` 不变；改后的 HTML / CSS / JS 文案同步重跑字体子集。

**验证结果**：本地 8127 端口（`staging_v6`）自动化回归（桌面 1440×900 与手机 390×844、320×568）：键盘 Enter 与 Space 均能打开文件选择；选文件与结果阶段 `beforeunload` 不触发，转换中触发；立即点击保存和等待自动下载时下载次数均为 1；结果页出现后立即「再转一个」等待后 `#sponsorSheet.hidden=true`，正常结果页仍只显示一次并可关闭；WebAssembly 被移除时标题显示「当前浏览器跑不动转换引擎」并给出浏览器建议；拦截引擎请求时显示「转换引擎下载或读取失败」与重试按钮；批量混合 1 个损坏 MP4 + 1 个正常 MP4 时，损坏项报「不是 MP4 / MOV，读不出视频轨」，正常项仍输出 `.pvt.zip`，批量中按钮为「取消剩余」，取消后回到选文件阶段、队列清空、按钮恢复「换一批」；390 宽度页脚 9 个链接高度均为 44px，作者链接 40px；320 宽度 `scrollWidth=320` 无横向溢出；三个页面 `robots`、canonical、og:image 与页脚反馈 / 邮箱链接检查通过；PWA 回归确认缓存键只有 `livephoto-shell-v6-20261217`、外壳 38 项，旧外壳 / 旧引擎缓存在激活时清除，离线首页、原理页与海报页均可打开；全部测试无控制台错误（海报页 GitHub 未登录 API 403 属预期回退，测试脚本单独过滤）。

**限制与后续**：未做真机验证（iPhone / Android 导入、PWA 安装、系统分享面板）；仓库 About 与 Topics 已通过 GitHub CLI 更新，GitHub 未提供 Social Preview 上传 API，需在仓库 Settings → Social preview 手动上传 `web/assets/og-cover.png`（1200×630）；分享卡的更换由各平台缓存决定。

## 10. 预览可靠性、成功提示、对齐与目标兼容专项修复（2026-12-17）

**问题**：本轮专项围绕五类用户可感知问题：
- 页面横向容器用 `968px`、`920px`、`padding: 24px` 互相抵消，`.info` 折叠区实际只有 872px，比 920px 工作区窄 48px，作者赞赏区与折叠区边缘错位；
- 首页手动打开/关闭赞赏码与结果页自动赞赏提示共用 `sessionStorage` 键 `lp-sponsor-auto-v3`，看过大图后结果提示被误抑制；结果提示的 1.6 秒定时器遇到后台标签、系统分享进行中或二维码弹窗打开会直接丢掉，不补调度；提示面板原先在 `#workbench` 外，结果页滚动后可能看不到；
- 结果页只有静态封面，CSS 把封面固定成 `aspect-ratio: 16 / 10; object-fit: cover` 裁切竖屏/其他比例；没有动态试看；
- `cover.js` 的 `nextFrame()` 用 `setTimeout(finish, 160)` 与 `requestVideoFrameCallback()` 竞速，慢设备、HEVC 或长 GOP 下 160ms 先 resolve，可能把旧帧/空帧当成功；全分辨率封面还要做多轮 `getImageData()` 评分；
- `mp4.js` 的全局 `compatible` 只看 Apple 编码；`pipeline.js` 的 Android 白名单却含 `av01`，导致 AV1 没走到目标判断就被拒绝；`motionphoto.js` 给没有实际填充的 Primary 项写了 `Item:Padding="0"`。

**根因**：
- 对齐：`.workbench` 最大 920px 无左右 padding；`.author-sponsor` 最大 968px + 24px padding 得 920px；`.info` 最大 920px + 24px padding 只得 872px。三套互相抵消的魔法数字没有单一来源。
- 赞赏状态：`closeDialog()` 与 dialog `close` 都调用 `markSponsorSeen()`；`maybeShowSponsorSheet()` 的 tick 遇阻塞直接 `return`；没有 `visibilitychange`、分享 `finally` 或弹窗关闭后的补调度。
- 预览：`#rVideo` 元素不存在；`showResult()` 只创建 JPG Blob URL；封面 CSS 固定 16:10 裁切。
- 抽帧：`Promise.race` 式 160ms 超时把“超时”当成“新帧已呈现”；`probeCoverInner` 在多帧全分辨率 Canvas 上反复 `getImageData`。
- 兼容与 XMP：目标差异被压进单一布尔值；XMP Primary 项 `Item:Padding="0"` 没有对应 padding 字节，规范只定义可选正整数 Padding。

**短研究记录与路线选择**：
- Android Motion Photo 1.0 官方说明（`https://developer.android.com/media/platform/motion-photo-format`）：JPEG/HEIC/AVIF 静态图在前、MP4 追加在文件末尾；`Camera:MotionPhoto` / `MotionPhotoVersion` / `MotionPhotoPresentationTimestampUs` 与 `Container`/`Directory` XMP；主视频允许 AVC / HEVC / AV1，可选音频为 AAC；主项 Padding 是可选正数字节数。该规范支持 AV1，但“规范允许”不等于“本实现已验证可交付”。
- Apple 官方 Live Photo 文档（`https://developer.apple.com/documentation/avfoundation/capturing-and-saving-live-photos`、`https://developer.apple.com/documentation/avfoundation/avcapturephotosettings/livephotomoviemetadata`、`https://developer.apple.com/documentation/avfoundation/avcapturephotosettings/livephotomoviefileurl`）：一个 Live Photo 是 still image 与 paired movie 两份资源，paired movie 的 `com.apple.quicktime.content.identifier` 要与静态图配对标识一致；本项目继续保留 `.pvt.zip`（同名 JPG + MOV + metadata.plist）和 still-image-time 轨道。
- 浏览器预览：MDN `requestVideoFrameCallback()`（`https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback`）说明回调在新帧提交给 compositor 时触发，`metadata` 提供 `mediaTime`、`presentedFrames`、`processingDuration`；MDN `VideoDecoder`（`https://developer.mozilla.org/en-US/docs/Web/API/VideoDecoder`）与 ffmpeg.wasm 性能页（`https://github.com/ffmpegwasm/ffmpeg.wasm/blob/main/apps/website/docs/performance.md`）说明 WebCodecs/wasm 的兼容和性能边界。选择：默认只显示完整比例封面；用户点击才用原生 `<video controls playsinline preload="none">` 加载已生成的 MOV / MP4；不使用 WebCodecs + MP4Box 新依赖，也不用 ffmpeg.wasm 连续播放。
- 社区与 Android 读取参考：`https://github.com/Alexandr-Kravchuk/live-photo`（Apple 结构实践）、`https://developer.android.com/reference/androidx/media3/extractor/metadata/MotionPhotoMetadata`（Media3 独立 Reader 的 photo/video offset、size、presentation timestamp 字段）。本机没有 Java / Android SDK，Media3 读取未执行；因此 AV1 保持不启用，直到用 Media3 或真实 Android 读取验证。
- 拒绝的路线：重写转换主链路；自动转码后仍标“无损”；默认使用 WebCodecs/ffmpeg.wasm 连续预览；未做 before/after 就改 XMP 结构；用单个 `compatible` 布尔值继续混合描述 Apple/Android。

**修改文件与根因对应**：
- `web/js/mp4.js`：导出 `APPLE_VIDEO_CODECS`、`APPLE_AUDIO_CODECS`、`ANDROID_VIDEO_CODECS`、`ANDROID_AUDIO_CODECS` 与 `targetSupport(info, target)`；`analyzeSource()` 返回 `targets:{apple,android}`，保留 `compatible/reason` 为 Apple 过渡字段；`readTrak()` 读 `stts` 计算 `fps` / `variableFrameRate`。`ANDROID_VIDEO_CODECS` 暂不含 `av01`，理由写入注释和拒绝提示；`ANDROID_AUDIO_CODECS` 仅 `mp4a`。
- `web/js/pipeline.js`：删除重复的 Android 白名单常量；`convert()` 统一用 `targetSupport()`，失败抛出带目标的具体原因并提示切换输出或先用外部工具导出 H.264/HEVC；不偷偷转码。
- `web/js/motionphoto.js`：移除 Primary item 的 `Item:Padding="0"`。
- `web/js/cover.js`：删除 160ms `nextFrame()` 竞速；`seek()` 在设置 `currentTime` 前注册 `requestVideoFrameCallback()`，按 `metadata.mediaTime` 与目标容差 0.25s 判断真实新帧，超时抛 `video-frame-mismatch`，最多 2 次尝试；无 rVFC 时走双 RAF + `readyState >= 2` 回退，不把超时当成功；空帧重试一次后抛错并触发 FFmpeg fallback；`VideoProbe` 支持本地诊断记录（`seek`、`seek-fail`、`window-done`、`blank-retry`）；封面只在小缩略图上评分，全分辨率只绘制一次并导出 JPEG（0.96）。
- `web/js/app.js`：本地诊断 `__lpDiag` 仅在 `localhost` / `127.0.0.1` / `?debug=1` 启用，只记录编码、尺寸、旋转、fps、VFR、音频、文件大小、seek 时间、引擎与失败项，不记录文件名/路径且不上传；`syncTargetUI()` / `handleFile()` / 批量改用 `targetSupport()`；结果页新增 `previewSourceFor()`、`toggleResultPreview()`、`stopResultPreview()`，默认不创建视频 Blob URL，Apple 用 `res.movBytes`（`video/quicktime`）、Android 用 `res.mp4Bytes`（`video/mp4`），绝不播放 `motionBytes`；`error`、`loadeddata`/`canplay` 的 0×0 尺寸（例如无 HEVC 解码器的 Chromium）与 7 秒 watchdog 都走失败回退，保留封面并显示说明；退出、换文件、再转、`pagehide` 均暂停、移除 `src`/`poster`、`load()` 清空并撤销 Blob URL；赞赏状态只用 `showSponsorSheet()` 写 `lp-sponsor-auto-v3`，手动弹窗不写；新增 `resultSponsorSlot` / `batchSponsorSlot` 动态放置，阻塞时 900ms 重排，`visibilitychange`、分享 `finally`、二维码 dialog `close` 均调用 `recheckSponsorSheet()`。
- `web/index.html`：结果媒体改为 `figure.result-cover` + `<figcaption>封面预览</figcaption>`，新增 `#previewBox/#rVideo/#btnPreview/#previewNote`；`#sponsorSheet` 移入结果右列保存区后的 `#resultSponsorSlot`，批量阶段新增 `#batchSponsorSlot`，全页保留单个 `#sponsorSheet`。
- `web/styles.css`：新增 `--content-max: 920px` 与 `--content-gutter: 24px`（≤640px 时 12px）；`.workbench`、`.info`、`.author-sponsor` 共用 `width: calc(100% - var(--content-gutter) * 2); max-width: var(--content-max); margin-left/right:auto; padding-left/right:0`；结果封面去掉 16:10 与 `object-fit: cover`，改 `width:100%; height:auto; max-height:60vh; object-fit:contain`；新增试看区与说明样式；`.sponsor-sheet` 在 slot 内宽 100%，批量 slot 有单独上间距。
- `web/sw.js` 与 `web/paper.html`：外壳缓存版本升到 `livephoto-shell-v8-20261217`；引擎缓存仍为 `livephoto-engine-v2`；重新裁剪并更新 Noto 两个中文字体子集（Noto Sans SC 222.1 KB、Noto Serif SC 282.4 KB，覆盖新增提示字形），Source Sans（36.3 KB）与 Source Serif（150.7 KB）字节未变。
- `docs/technical-notes.md`、`docs/agent-notes.md`、`CHANGELOG.md`：记录本轮问题、路线、矩阵与经验；未改动 `AGENTS.md`。

**兼容矩阵（自动化与结构检查范围）**：

| 项目 | 当前结论 | 证据类型 |
|---|---|---|
| Apple 输出编码 | H.264 / HEVC 视频 + Apple 音频白名单；`.pvt.zip` 内同名 JPG + MOV + metadata.plist | 代码、自检、ffprobe/全解码 |
| Android 输出编码 | H.264 / HEVC 视频 + 仅 `mp4a` 音频（或无音轨）；输出 `*MP.jpg` | 代码、自检、ExifTool/Pillow、ffmpeg |
| Android AV1 | 官方规范允许，但本实现暂不启用；UI 与管线都明确拒绝 | 规范 + FFmpeg remux 仅作参考；缺 Media3/真机 |
| Edge headless 原生预览 | H.264 720p/1080p/4K、竖屏 rotation、60fps、长 GOP、无音轨均可用；HEVC 在 Edge headless 不可解码，走说明回退 | Playwright 自动化 |
| Safari / Firefox 预览 | 未验证 | 无 macOS Safari/Firefox 实测 |
| iPhone / Android 真机相册导入 | 未验证 | 无真机；自动化、UA 模拟、文件结构检查都不算真机证据 |
| PWA 真机安装、系统分享面板 | 未验证 | 无真机 |

**自动化测试与结构验证（2026-12-17，Edge headless + ffprobe 9.1 + ExifTool 13.61 + Pillow 13.0）**：
- 容器对齐：320 / 390 / 640 / 820 / 1024 / 1440 / 1920 七个视口 `scrollWidth === innerWidth`；`.workbench`、`.author-sponsor-inner`、`.info-card` 左右边缘差 0px；内容宽依次 296 / 296 / 616 / 772 / 920 / 920 / 920px；作者头像 46×46 不压扁，二维码无裁切；无 console / pageerror。
- 赞赏调度（Playwright 7 组场景全部通过）：先开/关首页二维码后转换，`seen` 仍为 `null`，结果 1.6s 后提示显示于 `resultSponsorSlot`；结果出现时页面隐藏 2.2s 内不显示，恢复可见 300ms 内显示；结果期间二维码弹窗打开 2.3s 内不显示，关闭 350ms 内显示；iOS UA + 桩 `navigator.share` 挂起 3s 期间不显示，分享 `finally` 后显示；关闭结果提示后本次会话不再显示，再转一个也不显示；快速“再转一个”清掉 pending，下一次转换仍只显示一次；批量两项成功后只在 `batchSponsorSlot` 显示一次，换一批后隐藏。
- 试看与失败回退：H.264 结果初始 `#rVideo.src=null`、`previewBox.hidden=true`；点击后 Blob URL 为 `video/quicktime`（Apple）或 `video/mp4` 且大小等于 Android 独立 MP4 1,120,178 字节（不是 motionBytes 1,209,081 字节）；退出后 `src` 清除、URL 撤销；再转/换文件所有图片 JPG 与视频 Blob 都撤销；`pagehide` 后视频 `src` 清空；无效视频 URL 与 HEVC 0×0 情况都在 `loadeddata`/`canplay` 被识别（`video-zero-dimensions`）并显示「当前浏览器无法预览这段视频的编码，但文件已经生成……」，封面恢复、预览框隐藏、按钮恢复「试看动态画面」、Blob URL 已撤销；H.264 试看停留超过 watchdog 7 秒（共 8 秒）仍保持正常，不误判。
- 多格式样本（Edge headless，桌面 1440×900；样本位于被 `.gitignore` 忽略的 `tests/fixtures/reg_20261217/`，不提交）：
  - `src_h264.mp4` 1280×720 H.264/AAC 3s：原生 probe；封面 2.90s、1280×720；Apple 自检 8 项全过；输出 MOV 3.000s、90 帧、全解码 exit 0；原生试看 1280×720；Android 输出文件名 `LivePhoto_20261210_153000MP.jpg`，7 项自检全过（视频 SHA-256 `e5ea989984ee…`、音频 `5445a5130a99…`）。
  - `src_1080p.mp4` 1920×1080 H.264/AAC 12s：原生 probe；封面 2.90s、1920×1080；输出 MOV 视频 92 帧 3.066667s / 容器 3.100s，全解码 exit 0；原生预览 1920×1080。
  - `portrait_rot90.mp4` 1280×720 + rotation 90：解析得到 `rotation:270`（按显示器旋转换算）；封面 720×1280；输出 MOV 1280×720 保留 rotation 90 side_data，JPG 720×1280；浏览器预览 `videoWidth=720`、`videoHeight=1280`；封面截图色条横置、十字标记方向正常；全解码 exit 0。
  - `fps60.mp4` 640×360 60fps H.264/AAC：解析 `fps:60,variableFrameRate:false`；输出 60fps、180 帧、3.000s，全解码 exit 0；原生预览正常。
  - `longgop_noaudio.mp4` 640×360 30fps 5s、单关键帧、无音轨：解析 `audioCodec:null`；封面 2.90s，截图左上角测试图案时间码显示 `00:00:02.900`、帧号 87，确认不是旧帧；输出 3.000s、90 帧、全解码 exit 0；原生预览正常。
  - `noaudio.mp4` 640×360 30fps 3s 无音轨：输出 3.000s、90 帧、全解码 exit 0；原生预览正常。
  - `uhd4k.mp4` 3840×2160 30fps H.264/AAC 2s（7.97 MB）：原生 probe；封面抽取 1415ms（逐帧 243/183/160/221/280/315ms，全分辨率 JPEG 195ms）、封面 1.90s 3840×2160；输出 2.000s、60 帧、全解码 exit 0；原生预览 3840×2160；整次转换 7.7s。
  - `src_hevc.mp4` 1280×720 HEVC Main/AAC 3s：原生 probe 失败 `video-element-error`，FFmpeg fallback 抽封面 623ms、封面 2.75s、1280×720，Apple 5 项自检全过；输出 MOV 3.000s、90 帧、全解码 exit 0。Edge headless 试看失败为 `video-zero-dimensions` 并回退说明，不显示空黑框。
  - `av1_remux.mp4` / `av1_aac.mp4` 320×180 AV1/AAC：FFmpeg stream-copy 重封装与 `ffmpeg -v error -i ... -f null -` 通过，但只作为样本可行性验证，**不代表 Android 支持**；浏览器选择 Apple 或 Android 后都会在进入 trim/转换前拒绝，Android 提示为“Android Motion Photo 1.0 当前只支持 H.264 / HEVC 视频轨（AV1 尚未通过独立验证，暂不启用），当前视频编码是 av01”，Apple 提示为“视频编码 av01 装不进 QuickTime（只支持 H.264 / HEVC）”。
- 输出结构与元数据：8 个含 HEVC/4K 在内的 Apple 样本 `.pvt.zip` 内 MOV `ffprobe` 识别为 h264/hevc、帧数与时长合理，`ffmpeg -v error -i <mov> -f null -` 全部 exit 0、无错误输出；JPG 尺寸与 `coverWidth×coverHeight` 一致。`h264_720` 的 JPG `ContentIdentifier` 为 `6B0CEC15-FA9D-453F-8E9C-4D7628700BA6`，MOV 二进制中同一 UUID、含 `com.apple.quicktime.still-image-time` 键，页面自检 8 项全过。Android `android_ui_currentMP.jpg`（由当前页面输出）1,209,081 字节：JPEG 88,903 字节 + 尾部 MP4 1,120,178 字节，JPEG EOI 与 MP4 起始严格相接，MP4 起始 `ftyp` box；ExifTool 13.61 读到 `MotionPhoto=1`、`MotionPhotoVersion=1`、`MotionPhotoPresentationTimestampUs=2900000`、`DirectoryItemMime=image/jpeg, video/mp4`、`DirectoryItemSemantic=Primary, MotionPhoto`、`DirectoryItemLength=0, 1120178`，无 `DirectoryItemPadding`；Pillow `getxmp()` 同样读到相同字段、Primary Item 无 `Padding`；自定义 XML 对比 before/after 尾部视频字节 SHA-256 相同（仅少 17 字节 XMP 文本）。
- 修改前后截图（`tests/out_reg/shots/`，被 `.gitignore` 忽略）：桌面 1440×900、手机 390×844、小屏 320×640 的首页顶部、整页、作者赞赏区与结果页；before 取自 `299a363` 的 `git archive`，after 为当前工作区。目检确认改前作者区比 `.info` 宽 48px，改后两者及工作台左右边缘对齐；结果页改前封面为 16:10 裁切且无试看按钮，改后按 `coverWidth / coverHeight` 完整显示（`object-fit: contain`）、带“封面预览”说明与“试看动态画面”按钮；390/320 无横向溢出。
- 诊断与隐私：仅 `?debug=1` 或 localhost 挂载 `window.__lpDiag`，记录字段不含文件名、路径、EXIF、GPS、视频字节；生产界面不展示技术日志，不上传任何数据。`git diff --check` 与隐私扫描在提交前执行（结果见 `PROGRESS.md`）。

**真实设备测试**：本机没有 iPhone / iOS Safari、Android 真机（Google Photos / 系统相册）、macOS Safari、正式版桌面 Chrome 和 Java/Android SDK，**以上项目均未测试**。Playwright 的 `navigator.share` 桩、iPhone UA 模拟、Edge headless 播放以及文件结构检查只属于自动化验证，不能写成真机兼容或真实分享面板验证。尤其 Apple `.pvt.zip` 写入 iPhone「照片」、Android `MP.jpg` 被各品牌相册识别、Safari HEVC 预览、Android 系统分享均待真机确认。

**未解决问题与需要的样本**：
- 用户描述的“缩略图乱码 / 旧帧 / 卡顿”没有原始视频样本，本轮用自制 H.264/HEVC/旋转/60fps/长 GOP/无音轨/4K 样本未复现花屏或绿屏；若仍出现，需要一段 **3–5 秒、去除私人画面后仍能复现** 的原始视频（不要转码或截屏转发，保留原始容器），并注明设备型号、浏览器、发生位置（时间轴 / 封面候选 / 大封面 / 结果封面 / 导出的 MOV 或 MP4）和出现频率。若涉及隐私，可只提供相同编码参数、相同封装方式与相似 GOP 结构的测试片段，并确认仍能复现。
- Android AV1：官方规范允许，但缺 Media3（`MotionPhotoMetadata`）或真实 Android 读取验证；本机无 Java/Android SDK，保持不启用。
- Android XMP 的 `Item:Padding` 移除已由 ExifTool + Pillow + 自定义 XML 三种读取一致确认，但 Media3/真机读取仍未验证；若后续能提供 Android 环境，应优先用 Media3 读取 `android_ui_currentMP.jpg` 与 AV1 样本。
- 真机导入、PWA 安装、系统分享面板、GitHub Social Preview 手动上传（GitHub 无 API）仍待完成。

## 11. 页面壳对齐修正、iPhone 保存路径澄清与 C0141 实测（2026-12-17）

**问题**：上一轮把 `.workbench` / `.author-sponsor` / `.info` 统一到 920px 后，桌面顶部导航仍是 1080px、滚动后 960px，页面底部在 900px 视口和手机端又比主内容窄 2–8px；另用用户提供的 `C0141.MP4` 测试并复核 iPhone 是否仍必须用 ZIP。

**原因**：页面级容器各自维护宽度与内边距：`.nav-inner` 仍写 `max-width:1080px` / `html.is-scrolled .nav-inner{max-width:960px}`；`.footer` 仍用 `padding:26px 20px`（≤640px 为 14px），`.footer-inner` 只有 `max-width:920px` 没有减去 `--content-gutter`；`.hero` 仍是 960px 上限加 20px 内边距。C0141 是 Sony XAVC 3840×2160、59.94fps、HEVC Rext（`hvc1`，10-bit 4:2:2 `yuv422p10le`）+ PCM `twos` 48kHz 双声道的 10.01 秒视频，总大小 268,586,507 字节；Android Motion Photo 1.0 只写 AAC，故被 `targetSupport()` 拒绝。iPhone 方面，iOS Safari 没有写入「照片」App 的 Web API，此前真机已确认分享 JPG+MOV 两项会被系统拆开，因此 `.pvt.zip` 仍是唯一不依赖安装 App 的交付方式；社区提到的 `.livp` 或两项分享没有本机真机验证，不能直接替换。

**处理方式**：
- `web/styles.css`：`.nav` 去掉左右 16px padding，`.nav-inner` 改为 `width: calc(100% - var(--content-gutter) * 2); max-width: var(--content-max)`，`html.is-scrolled .nav-inner` 只保留高度 56px；`.hero` 同样使用统一内容列和 `padding-inline: 0`；`.footer` 去掉左右 padding，`.footer-inner` 使用统一宽度公式；删除 ≤640px 下 `.nav` 12px 与 `.footer` 14px 的单独内边距覆盖。
- `web/js/app.js`：iPhone 结果页主按钮改为「保存实况照片包（.pvt.zip）」，副按钮改为「直接下载 .pvt.zip」；iOS 指引重写为「分享面板选存储到文件 → 文件 App 点 ZIP 解压出 .pvt → 点开预览从顶部名称 / 更多菜单选存储到照片（只显示文件夹时长按共享，仍不识别则 Mac 照片导入）」，底部说明直接写明仍要经 `.pvt.zip` 中转；不支持的通用标题改为「这个视频装不进当前输出格式」。
- `web/js/mp4.js`：Android 音频拒绝文案把 `twos` 等 PCM 编码显示为「PCM（twos）」，并提示先用外部工具转 AAC 或改用 Apple 输出。
- `web/index.html`：iOS 备用按钮默认文案改为「直接下载 .pvt.zip」。
- 重跑字体子集（`web` 全量静态文本 963 字符、868 非 ASCII；Source Serif 4 150.7 KB、Source Sans 3 36.3 KB、Noto Serif SC 282.4 KB、Noto Sans SC 222.1 KB）并提升 Service Worker 外壳缓存到 `livephoto-shell-v9-20261217`。

**验证结果**：
- 对齐：1440 / 900 / 390 / 320 四个宽度下 `.nav-inner`、`.hero`、`.workbench`、`.author-sponsor`、`.author-sponsor-inner`、`.info`、`.info-card`、`.footer-inner` 左右边缘与宽度全部一致（1440：260–1180 / 920；900：24–876 / 852；390：12–378 / 366；320：12–308 / 296），`scrollWidth === clientWidth`；1440 滚动后导航 260–1180 宽 920 高 56，390 滚动后 12–378 宽 366 高 56；原理页与海报页共享同一套导航与页脚也对齐。
- 模拟 iPhone（Playwright iPhone UA + `navigator.canShare/share` 桩，390×844）：结果页主按钮文案、副按钮文案、三步指引、保存说明均正确；点击主按钮传给系统的是单个 `LivePhoto_20261210_153000.pvt.zip`（`application/zip`，1,210,589 字节）；点击副按钮下载同名 ZIP；零 pageerror。注意这仍不是 iOS 真机分享面板验证。
- C0141 分析：`analyzeSource()` 23ms 返回 `brand=XAVC`、`duration=10.01`、Apple `ok:true`、Android `ok:false`（当前音轨是 PCM（twos）…）；Android 目标在页面加载后 352ms 直接进入错误态并显示上述提示，不启动抽帧或转换。
- C0141 Apple 路径（Edge headless，`?debug=1`，最终代码复跑）：原生 `<video>` 探测失败后走 FFmpeg 回退，抽 6 张封面本轮 `window-done elapsedMs=55,663`（前一轮 73,258ms；帧耗时 9/5/4/3/3/2ms，瓶颈在 4K 60fps HEVC 4:2:2 解码而不是缩略图编码），整次页面测试 75.6 秒；自动转换输出 `LivePhoto_20261107_115621.pvt.zip` 80,592,111 字节，解包后 JPG 1,964,502 字节（3840×2160，`ContentIdentifier=5A98AA2F-5E58-4F07-9D6B-EDE62520F1A4`），MOV 78,626,643 字节（HEVC Rext 3840×2160 `yuv422p10le`、59.94fps、182 帧、3.019683 秒，音频 PCM `twos` 3.003 秒，`ffmpeg -v error -i ... -f null -` exit 0），`inspectLivePhoto()` 读到 moov 内 `meta`、`still-image-time` 轨与 ContentIdentifier；结果页 6 项自检通过（`failedChecks:[]`）；该 MOV 再分析仍是 Apple ok / Android 拒绝 PCM。
- 回归边界：C0141 在 Windows Edge 无头下能完成转换，但 4:2:2 10-bit HEVC + PCM 在 iPhone「照片」能否导入和播放没有真机证据，不能写成兼容；268 MB 源文件在移动端浏览器内存中的表现也未测。

**限制与后续**：网页端无法绕过 iOS 沙盒直接把 Live Photo 写入「照片」，所以 iPhone 仍需 `.pvt.zip` 中转；如果以后要做真正一键保存，只能做原生 App 或提供经真机验证的替代格式（`.livp` / 两项分享）后再切换，当前不擅自改主路径。C0141 这类专业相机 XAVC 素材不属于 Android 动态照片可直接流拷贝的输入：需要外部工具转成 AAC 音频（以及手机可解码的 4:2:0 H.264/HEVC 视频）才能走 Android 路径；本工具按“无损”定位不做隐式转码。

## 12. Safari 27.3 自适应深色模式头像反色与首页极简（2026-12-17）

**问题**：用户在 iPhone 深色模式下看到首页整体变暗，但作者头像变成黑底白笑脸（原图是白底黑笑脸），同时首页小字说明过多（例如「默认按当前设备选，可以手动切换」、上传区两行说明与赞赏区营销文案）。

**原因**：Safari 27.3（iOS 27.3）加入 Adaptive Dark Mode：当用户开启且系统为深色时，会对未声明深色支持的浅色网页自动做保留色相的明度变换；对位图会分析像素直方图并反转简单黑白 logo（见 WebKit `https://webkit.org/blog/18541/introducing-adaptive-dark-mode/`）。本站没有自定义 `prefers-color-scheme` 样式，`author-avatar.jpg` 是白底黑线的简单图像，于是被当作 logo 反色。该问题不是站点 CSS `filter` 或深色样式造成的；WebKit 同时说明网站脚本无法检测是否启用了 Adaptive Dark Mode。

**处理方式**：
- `web/styles.css`：给 `.author-card-avatar`、`.author-avatar`、`.support-qr-btn img`、`.qr-dialog-img`、`.sponsor-sheet-qr` 加 `color-scheme: light only`，对头像和二维码做元素级豁免，避免被深色适配反色；不写全局 `light only`，不阻止页面其余部分的自动深色，也不给带文字的父容器加该属性。
- 首页极简：删除 `.target-hint`；`#targetNote` 默认 `hidden`，`syncTargetUI()` 在正常状态清空并隐藏，仅在 `targetSupport()` 判定格式不兼容时显示警告；上传区删除 `.drop-sub` 长说明与 `.drop-meta`，合并为一行「MP4 / MOV · 可多选 · 不上传」；作者赞赏区移除 `.support-copy` 营销句、箭头与分隔线，改为头像 + `sysyqy` + 个人主页 + 76px 二维码（≤640px 72px、≤380px 68px）的紧凑单行条。同步删除不再使用的 CSS 规则。
- `web/sw.js` 外壳缓存升至 `livephoto-shell-v10-20261217`，并同步 `web/paper.html` 中显示的版本号。

**验证结果**：
- Playwright Edge headless 1440×900 / 390×844 / 320×568：`targetHint` 不存在、`#targetNote` 为 hidden 且文本为空、`.drop-meta` 与 `.support-copy` 不存在；头像与二维码 `naturalWidth > 0`，`getComputedStyle(...).colorScheme` 为 `light only`，`document.styleSheets` 含该规则；三视口均无横向溢出，`.nav-inner` / `.hero` / `.workbench` / `.author-sponsor-inner` / `.info` / `.footer-inner` 宽度与左右边缘分别对齐 920 / 366 / 296；零 console/pageerror。
- 回归：`_test_final_reg_v10.cjs` 通过（SW v10 38 项、离线、诊断隐私、预览 URL 释放、批量混合成功/失败与赞赏槽位）；`_test_ios_copy_v9.cjs` 通过（iPhone 保存按钮/指引/单个 `.pvt.zip` 分享桩）；`_test_sponsor_partial.cjs` 7 组通过；`_test_c0141_android_reject.cjs` 429ms 进入错误态且提示 PCM 原因。

**限制**：本机为 Windows，没有 iPhone / iOS 27.3 Safari，无法真机复现 Adaptive Dark Mode 或验证 `color-scheme: light only` 对位图的反色豁免；该做法依据 WebKit 官方文档，部署后需在 iPhone 深色模式下复核。若个别 iOS 版本仍反色，可把整页改为 `<meta name="color-scheme" content="light only">` / `:root { color-scheme: light only }`（放弃自动深色）或换成非纯黑白头像资源。iPhone 不能由网页直接写入「照片」App 的边界见第 11 节。
## 13. 顶部导航语义与选中态统一（2026-12-17）

**问题**：从首页点击「原理」进入原理页后，用户看到「赞赏」变成蓝底描边，以为当前选中的是赞赏；切回首页时第一项从「工具」变成「怎么用」，顶部导航没有明确的当前页状态。

**原因**：三页导航顺序为「工具 / 原理 / 赞赏 / GitHub」，但首页第一项写成指向 `#howto` 的「怎么用」。`web/styles.css` 只把 `.nav-sponsor` 渲染成蓝底描边；由于 `.nav-links a` 的选择器优先级高于 `.nav-sponsor`，首页的 `<a class="nav-sponsor">` 仍为透明，而原理页与海报页的 `<button class="nav-sponsor">` 命中蓝底规则，所以跨页后看起来像赞赏被选中。`paper.html` 的 `aria-current="page"` 没有对应 CSS。

**处理方式**：
- `web/index.html`：顶部第一项改为 `<a href="#top" aria-current="page">工具</a>`，与原理页 / 海报页一致。
- `web/styles.css`：把 `.nav-links a`、`.nav-links button`、`.nav-sponsor` 统一为中性文字按钮，移除 `.nav-sponsor` 的蓝底、描边和额外边距；新增 `.nav-links a[aria-current="page"]` 浅蓝底（`--accent-pale`）与 `--accent-ink` 文字作为唯一当前页高亮。
- 三页导航统一为「工具 / 原理 / 赞赏 / GitHub」：首页 `工具` 当前页；原理页 `原理` 当前页；海报页不在顶部导航中，不高亮任何项。`赞赏` 仅作为动作（首页跳 `#support`，原理页 / 海报页打开二维码弹窗）。
- `web/sw.js` 外壳缓存升到 `livephoto-shell-v11-20261217`，同步 `web/paper.html` 的版本说明。

**验证结果**：Playwright Edge headless 在本地 `127.0.0.1:8126` 核对首页、原理页、海报页的导航文本与计算样式：首页当前项为 `工具`，原理页当前项为 `原理`，两页的 `赞赏` 背景均为透明、文字色与普通导航项一致；`aria-current` 只出现在当前页项。交互流程 首页点击「原理」→ 原理页高亮「原理」并保持「赞赏」中性；点击「工具」→ 回到首页高亮「工具」，导航中不再出现「怎么用」。1440 / 390 / 320 无横向溢出，零 console/pageerror。

**限制**：仅验证本地静态服务与 Chromium/Edge 渲染；Safari 真机视觉未测。
## 14. 首页极简、作者赞赏区前移与海报/原理页同步（2026-12-17 15:06 UTC+8）

**问题**：
1. 首页文案与模块过多：卖点、三步教程、隐私承诺、信息折叠分散在首屏下方；作者赞赏区位于工作区下方，首屏看不到。
2. 上传区写「可多选 · 不上传」容易被读成「可多选但不能上传」，隐私表述有歧义；全站页脚、README、原理页、海报页仍残留公开邮箱与邮件链接。
3. 原理页缺少 EXIF 定义、JPEG/EXIF 结构示意、容器与编码区别、Android `MicroVideo` / `Item:Padding` 说明，也未明确区分“文件生成 / 下载 / Photos 识别 / 动态播放”四种结果。
4. 三套宣传海报与里程碑海报使用圆角白卡、胶囊标签、装饰圆环，接近电商营销图；海报文案含「视频不用上传」「无广告 · 浏览器本地处理」等缩写，边界表达不完整。
5. 首屏存在 `fadeUp` / `revealClip` / `stageIn` / `paperRise` 入场动画、`body` 渐变背景和 `hero-em::after` 装饰下划线，属于潜在闪烁来源。

**处理方式**：
- `web/index.html`：首屏改为品牌/标题 → 平台选择 → 作者赞赏区（平台选择之后、上传框正上方）→ 上传框 → 一行卖点 → 页脚；删除原 `.info` 折叠区、上传区下方重复作者卡；页脚只保留「使用说明 / 转换原理 / 隐私说明 / 反馈问题」、版权行和两个 `<details>`（使用说明、隐私说明），安装与引擎缓存控件保留在隐私折叠内；删除全部公开邮箱与邮件链接。
- `web/styles.css`：`body`/`.drop` 改纯色背景；删除 hero 与 stage 入场动画、`.hero-em::after`；新增 `.hero-sell`、`.footer-fold` 与内嵌 `.workbench .author-sponsor` 样式；头像 40px、二维码 72px（≤640px 68px、≤380px 64px、小高度手机 60px）；新增 `@media (max-width:640px) and (max-height:640px)` 压缩首屏间距并隐藏上传图标，保证 320×568 下作者赞赏区与「选择视频」按钮都在首屏。
- `web/paper.css`：删除 `paperRise` 入场动画与 keyframes。
- `web/js/app.js`：Android 主按钮改为「保存动态照片」，同步桌面与手机三步教程；非选片阶段点击导航「赞赏」打开二维码弹窗，不再滚向隐藏的 `#support`。
- `web/paper.html`：保留摘要与 10 节目录；在 §02 增加“容器与编码不是一回事”对照表（H.264/HEVC/AV1、音轨、旋转矩阵、时间戳、关键帧）；§04 增加“EXIF 是什么”“JPEG / EXIF 结构”与四种结果边界提示；§05 补充 `MicroVideo` 旧字段与 `Item:Padding` 现状；§09 注明真机验证边界并链接 PhotoKit 可行性报告；页脚改为精简导航。
- `web/poster.html` / `web/js/poster.js`：三套宣传海报改为细线分隔、衬线大标题、纯文字信息层级，删除胶囊标签、装饰圆环与白色圆角卡片；文案写清“视频文件只在浏览器本地处理，不上传转换服务器”“码流不重新编码，容器/元数据/封面重新生成”，并标注 iPhone 需 `.pvt.zip` 中转、Android 为实验支持；里程碑海报保留 GitHub API / 同源快照的真实数据与读取时间，不再使用胶囊状态标签；海报页作者面板与页脚移除邮箱。
- 全仓公开资源清理：`README.md`、`web/llms.txt`、`web/manifest.webmanifest`、`web/paper.html`、`web/poster.html`、`CHANGELOG.md`、`docs/technical-notes.md` 中移除公开邮箱地址与邮件链接；未重写 Git 历史，旧提交中仍可能保留历史邮箱。
- 新增 `docs/ios-photokit-bridge-feasibility.md`：记录 Apple 官方 PhotoKit 依据、Share Extension / WKWebView / 纯网页 / 完整原生四种方案对比、最小 Demo 计划、权限与签名分发成本、待用户决策点。
- `web/sw.js` 外壳缓存升至 `livephoto-shell-v12-20261217`，同步 `paper.html` 与 `docs/agent-notes.md`；重新裁剪四款字体子集（总字符 986、非 ASCII 891；Source Serif 150.7 KB、Source Sans 36.3 KB、Noto Serif SC 289.7 KB、Noto Sans SC 227.5 KB）。

**验证结果**：
- Playwright Edge headless 1440×900 / 1024×768 / 390×844 / 375×667 / 320×568：首页无横向溢出；导航 / 首屏 / 工作台 / 页脚容器左右边缘与宽度全部一致（920 / 366 / 351 / 296）；`.target-bar` → `.author-sponsor` → `.drop` DOM 顺序与坐标顺序均成立；作者赞赏区首屏可见，二维码与头像 `naturalWidth` 分别为 510 / 240；全页 `.author-sponsor` 仅 1 个；CLS 最大 0.0002；零 console / pageerror；`h1` 动画为 `none`，`body` 无渐变。
- 320×568 小高度规则生效后，作者赞赏区 348–424、上传框 432–572、「选择视频」按钮 447–499，均在首屏内；375×667 与 390×844 按钮也在首屏内。
- 原理页 1440 / 390 / 320：无横向溢出，10 个目录项保留，EXIF/JPEG 结构/容器编码/四种结果/MicroVideo/Padding 关键词均存在，无邮箱，版本显示 v12，零页面错误。
- 海报页 1440 / 390：无横向溢出、无邮箱、零页面错误；四张 canvas 全部绘制完成且可下载：`posterIntro` 1600×1200、`posterSteps` 1200×1600、`posterPrivacy` 1080×1350、`posterMilestone` 1080×1350，里程碑按钮已启用并显示真实公开数据（Stars 1 / Forks 0 / Watchers 0）。
- 回归：Service Worker `livephoto-shell-v12-20261217` 38 项、不预缓存 wasm、离线首页可打开；Apple 路径转换成功（单次下载 `.pvt.zip`），保存面板在赞助槽位之前、`sponsorSheet` 位于 `resultSponsorSlot`、诊断未泄漏文件名/路径；结果阶段点击导航「赞赏」打开二维码弹窗；Android 模拟 UA 下主按钮为「保存动态照片」，点击后下载 `LivePhoto_20261210_153000MP.jpg`，三步教程文案一致；批量混合 `src_h264.mp4` 成功、`src_vp9.webm` 失败且失败隔离。
- 限制：仍为 Windows Edge headless，无 iPhone / Android 真机；iOS Adaptive Dark Mode 头像反色豁免、Photos 识别与动态播放、Android 各品牌相册识别均需真机复核；未执行 git 历史重写，旧提交中可能残留邮箱。
## 15. 首页标题字号、下划线动效与简明使用说明（2026-12-17 15:51 UTC+8）

**问题**：上一轮极简保留了 `.hero-lead` 句子「把一段视频，变成手机里的动态照片。」，用户认为这句话多余；同时移除入场动画后，「实况照片」下面的横线下划动效消失，首页也看不到使用说明，只能在页脚折叠里找。

**处理方式**：
- `web/index.html`：删除 `.hero-lead` 整句，标题只保留「视频转实况照片」；新增常驻 `<section class="howto" id="howto">`，放在工作台之后、卖点行之前，三步为「点「选择视频」，选一段 MP4 或 MOV」「自动留 3 秒、挑封面并转换」「按结果页提示保存到手机」；页脚链接 `#howto` 指向这一常驻区，删除重复的 `details#howto`，保留 `details#privacy`。
- `web/styles.css`：`.hero h1` 放大为 `clamp(44px, 5.6vw, 76px)`（≤640px 为 `clamp(38px, 10.5vw, 48px)`，小高度手机 36px），衬线字重 700、行高 1.08；`.hero-em` 恢复渐变下划线 `::after`，用 `underlineIn` 从左画入、`underlineGlow` 缓慢扫光；恢复标题和工作台的 `fadeUp`、阶段切换 `stageIn`，增加目标按钮 / 主按钮 / 上传图标 / 作者箭头 / 二维码按钮的位移与按压反馈、二维码弹窗 `dialogIn` 与 `backdropIn`；全部只改 transform / opacity，不产生布局位移，并保留 `prefers-reduced-motion` 降级。
- `web/js/poster.js`：工具介绍海报同步删除同一句说明，重排分隔线与三栏位置，避免海报保留已被否定的文案。
- `web/sw.js` 与 `web/paper.html`：外壳缓存升到 `livephoto-shell-v13-20261217`（38 项，不预缓存 wasm）；字体子集重跑后大小不变（Source Serif 150.7 KB、Source Sans 36.3 KB、Noto Serif SC 289.7 KB、Noto Sans SC 227.5 KB）。

**验证结果**：
- Playwright Edge headless 1440×900 / 1024×768 / 390×844 / 375×667 / 320×568：首页无横向溢出；h1 单行 76 / 57.3 / 41 / 39.4 / 36px，无 `.hero-lead`，全页无「把一段视频」；`::after` 计算存在且 `animationName` 包含 `underlineIn, underlineGlow`；`.workbench → .howto → .hero-sell → .footer` 坐标顺序成立，导航 / 工作台 / howto / 页脚左右边缘一致；CLS 为 0；零 pageerror / console error。页脚「使用说明」可滚动到常驻 howto 区。
- 交互动效：二维码弹窗 `dialogIn` 播放且 Esc 可关闭；hover 上传区图标 translateY(-2px)、作者箭头位移、目标按钮切换后 `aria-pressed` 正确；reduced-motion 下动画与过渡压到 0.001ms，下划线保持可见。
- 移动端模拟：Edge 分别使用 iPhone 18 Safari UA（390×844）与 Android 14 Pixel 8 UA（320×568）实际完成 Apple `.pvt.zip` 与 Android `MP.jpg` 转换；结果阶段无溢出，主保存按钮可见，保存面板在赞赏提示之前，howto 在结果阶段仍可跳转，零 pageerror。
- 海报页 1440：四张 canvas 正常绘制，里程碑按钮启用，无邮箱。限制：以上为 Windows Edge 模拟，不等于 iPhone / Android 真机；Safari 27.3 深色头像、iOS「照片」导入与动态播放、Android 品牌相册识别仍需真机复核。

## 16. 里程碑海报匿名 API 限流降级、部署时快照刷新与本机缓存（2026-12-17 16:12 UTC+8）

**问题**：海报页里程碑区域出现 `实时接口不可用（HTTP 403），已显示 GitHub API 真实快照：Stars 1 · Forks 0 · Watchers 0。快照读取于 2026-12-17 03:40（UTC+8），最近推送 2026-12-17 03:25（UTC+8）。` 这段文案，其中既有原始 HTTP 状态码，又把快照时间显示成数小时前的旧数据。

**原因**：
- 浏览器匿名请求 `https://api.github.com/repos/sysyqy/livephoto` 受每个 IP 每小时 60 次额度限制；用户出口 IP 触发限流时返回 403。403/429/5xx 并非仓库或快照数据错误，但 `poster.js` 把 `HTTP ${res.status}` 拼进状态栏，并固定写「实时接口不可用」。
- `web/data/milestone.json` 是部署时随仓库提交的静态文件，`.github/workflows/deploy.yml` 只有 checkout、configure-pages、upload、deploy，没有在部署前刷新快照；因此仓库快照长期停在 2026-12-16T19:40:22Z，最近推送也停在 19:25:58Z，与 GitHub 当前的 `pushed_at=2026-12-17T08:02:59Z` 不一致。
- 页面每次打开都直接请求匿名 API，没有本机缓存，重复刷新会加速消耗 60 次/小时额度；海报 Canvas 内也写着「实时接口当前不可用」，让正常降级看起来像故障。

**处理方式**：
- `web/js/poster.js`：实时请求成功时写入 `localStorage` 键 `livephoto-milestone-live-v1`（保存 `savedAt`、Stars、Forks、Watchers、格式化后的 `pushedAt`），有效期为 5 分钟；页面加载且未强制刷新时直接复用缓存，手动点「刷新数据」传入 `force=true` 重新请求。所有流程用 `try/finally` 恢复刷新按钮状态。
- 实时失败后读取同源快照，状态栏改为中性的「已显示部署时保存的 GitHub 公开快照：Stars … · Forks … · Watchers …。快照读取于 …，最近推送 …。点「刷新数据」可重试实时接口。」，不再输出 `HTTP 403` 或「实时接口不可用」；即使两种来源都失败，也只显示中文失败说明并禁用里程碑下载，不显示任何数字。Canvas 标注改为「GitHub 公开快照」「部署时从 GitHub API 读取的真实数据」。
- `.github/workflows/deploy.yml`：在 `actions/checkout@v7` 之后、`configure-pages`/`upload-pages-artifact` 之前新增 `Refresh GitHub milestone snapshot` 步骤，使用 `GH_TOKEN: ${{ github.token }}` 和 `REPOSITORY: ${{ github.repository }}` 执行 `gh api "repos/$REPOSITORY"`，用 Node 校验三个数值均为有限数字后写入 `web/data/milestone.json`（保留真实 `source`/`repository`/`fetchedAt`/`pushed_at`）。job 级权限保留 `contents: read`、`pages: write`、`id-token: write`；新增 `schedule: cron: '23 */6 * * *'`，每 6 小时自动部署刷新一次，同时保留 `workflow_dispatch`。没有手写任何统计数字。
- `web/poster.html` 同步更新快照来源、刷新频率与 5 分钟本机缓存说明；更新 `web/data/milestone.json` 为 2026-12-17 16:11 UTC+8 从 GitHub API 读取的真实值（Stars 1 / Forks 0 / Watchers 0，`pushed_at=2026-12-17T08:02:59Z`）。
- `web/sw.js` 的 `CACHE_VERSION` 升到 `livephoto-shell-v14-20261217`，`web/paper.html` 同步版本号；否则已安装 v13 Service Worker 的用户会继续拿缓存里的旧 `poster.js` 与旧 `milestone.json`，前端修复和快照刷新都不会生效。

**验证结果**：
- Playwright Edge headless 在本地 `http://127.0.0.1:8126/poster.html` 用 `page.route` 拦截三类路径：
  1. GitHub API 403 + 本地真实快照：状态栏显示「已显示部署时保存的 GitHub 公开快照：Stars 1 · Forks 0 · Watchers 0。快照读取于 2026-12-17 16:11（UTC+8），最近推送 2026-12-17 16:02（UTC+8）」，不含 `403`、「不可用」「失败」，来源标注「GitHub 公开快照」，下载与刷新按钮可用，未写缓存。
  2. GitHub API 200 返回测试值 Stars 7 / Forks 2 / Watchers 3：状态栏与来源为实时数据，下载可用；同一页面重载后命中「本机 5 分钟内缓存」，拦截计数 `apiCalls === 1`。
  3. GitHub API 403 且快照请求 500：状态栏显示「读取失败：实时接口和部署快照都没有读取成功，未显示任何统计数字」，下载按钮禁用，刷新按钮可用。
- `node --check web/js/poster.js` 通过；Python PyYAML 解析 workflow 得到 `push` / `schedule` / `workflow_dispatch` 三个触发与 5 个 step；用本地 `gh api` 返回演练快照脚本输出字段完整。
- 限制：用户出口 IP 的匿名 GitHub API 额度由 GitHub 控制，页面仍会在首次打开或 5 分钟缓存过期后尝试实时接口；失败时显示的是最近一次成功部署所保存的真实快照（推送部署或每 6 小时定时部署成功时刷新；连续定时失败时会停留在更早的快照），并明确标注「GitHub 公开快照」，不是实时值。线上部署与定时 workflow 的实际结果需在推送后核对。

## 17. 标题曲线描边、隐私说明弹窗、iPhone 两项分享实验入口与文案清理（2026-12-17 17:20 UTC+8）

**问题**：
- 首页「实况照片」下面的下划线是一条 `0.11em` 粗的直线（`.hero-em::after` + 渐变扫光），用户要求改成类似苹果开机 logo 那样「画一条曲线」的描线效果。
- 隐私说明是页脚版权行下面的 `<details>`，用户认为位置不对。
- 原理页 dek 以「先说结论：」开头，正文有「不写的东西同样明确」「需要如实说明两处边界。第一……第二……」这类模板句；iPhone 结果页说明和保存指引每步都是长句。
- 用户希望 iPhone 也是「选视频 → 等待处理 → 保存到相册」三步。纯网页无法直接写 iOS 相册；第三方站点称分享面板的「存储 2 个项目」能把封面 JPG + MOV 配成实况照片，而项目内此前真机记录是「两项被拆开」。

**处理方式**：
- `web/index.html` / `web/styles.css`：删除 `.hero-em::after` 与 `underlineIn` / `underlineGlow`，改为内联 SVG `<path pathLength="1">`，用 `stroke-dasharray: 1 1` + `stroke-dashoffset: 1 → 0` 描线；`curveDraw` 的 0% 关键帧同时设 `opacity: 0`，避免圆头线帽在起点留下一个点；动画包在 `@media (prefers-reduced-motion: no-preference)` 里，基础样式就是最终状态；曲线绝对定位在 `.hero-em` 内，`width: 100%; height: auto` 靠 viewBox 比例随字号缩放，`bottom: -0.2em` 放到字脚以下（`-0.07em` 实测会压住字脚）。
- 隐私说明从页脚 `<details>` 改成 `<dialog id="privacyDialog">`，页脚链接改成 `<button data-open-privacy>`；安装提示与引擎缓存控件移入弹窗；`html:has(dialog[open]) { overflow: hidden }` 做滚动锁；`#privacy` 与 `?to=privacy` 旧链接改为直接打开弹窗；错误文案「下方『隐私与设置』」改为「页脚『隐私说明』」；赞赏轻提示的阻塞判断加上隐私弹窗。
- `web/js/app.js`：iPhone 结果页新增次级入口「试试直接存相册」，用 `navigator.share({ files: [JPG, MOV] })` 把同名封面与视频一起交给系统；分享前同步写入提示「在分享面板里选『存储 2 个项目』」，成功后提示相册里若是一张照片加一段视频该怎样回到 `.pvt.zip`；`canShare` 不支持或分享出错时回退为下载 `.pvt.zip`，取消只提示；`resultShareBusy` 锁防重复点击；自检未通过或非 iPhone 时隐藏该入口。`.pvt.zip` 仍是主路径，按钮文案不变。
- 文案：原理页 dek 去掉「先说结论：」，第 04 节与第 08 节改写为直述；iPhone 指引压成三步短句，结果页说明改为「先存进『文件』，再按页面下方的 3 步导入『照片』」；分享成功与回退提示同步缩短；`web/js/pipeline.js` 里「只有以 .pvt 包整体导入才会被认成实况照片」的注释改成未验证口径。
- 字体子集：本次没有重新裁剪，改动后用 fontTools 读四款 woff2 的 cmap 核对页面用字，发现「匿」「达」「律」三个字不在子集里（海报页「匿名额度」「不可达」、原理页「一律」），已改成已收录的「接口额度」「不可用」「都不写」，现在页面用字全部命中子集。

**验证结果**：
- Playwright Edge headless 1440 / 390 / 320：曲线存在，`::after` 为 `none`，`stroke-dashoffset` 从 `1px` 走到 `0px`，动画名 `curveDraw`；reduced-motion 下 `dashoffset: 0px`、`animation: none`；无横向溢出，零 pageerror。
- 隐私弹窗：按钮打开、Esc 关闭、点遮罩关闭、关闭后焦点回到「隐私说明」按钮；打开时 `html` 为 `overflow: hidden`；390 宽度弹窗 359px、无溢出；`#privacy` 与 `?to=privacy` 直接打开弹窗且地址栏不留 hash。
- iPhone UA（390×844）实际转换 `src_h264.mp4` 后：主按钮分享 1 个 `.pvt.zip`；「试试直接存相册」分享 `LivePhoto_….JPG`（image/jpeg）与 `LivePhoto_….MOV`（video/quicktime）两项，且 `share()` 调用前提示已显示；取消分享显示「已取消，文件还在结果页。」；`canShare` 返回 false 时回退下载 `.pvt.zip` 并显示 warn。Android UA 与桌面下该入口隐藏，Android 下载 `MP.jpg`、桌面自动下载 `.pvt.zip` 均正常。
- 限制：全部为 Windows Edge headless 与 UA / Web Share 桩；iPhone「存储 2 个项目」是否配成实况照片、Android 相册识别、PWA 真机安装仍未验证。

## 18. 渐细笔触曲线、iPhone 直存提为主按钮与内置浏览器提示（2026-12-17 18:20 UTC+8）

**问题**：用户反馈上一版等宽波浪线不够像「画一条曲线」，要苹果开机 logo 那种一笔画完的质感；iPhone 保存实况照片步骤麻烦，用户都想直接存进相册；旧窗口标题「视频无损转实况」还在。

**取证**：
- 曲线：等宽 `stroke` 只能做均匀线条，收尖要靠填充形状 + 遮罩。用一条闭合月牙路径（上缘 `M4 22 C 70 13, 170 10, 296 13`，下缘 `C 172 15, 72 20, 4 22 Z`）做填充，再让 `<mask>` 里一条 14 单位粗的描边路径按 `pathLength="1"` 做 `stroke-dashoffset` 1 → 0。遮罩圆头在起点只会盖到厚度为 0 的笔尖，不会露出圆点，所以关键帧不再需要靠 `opacity` 藏起笔。
- iPhone 直存：dev.to 2026-12-10（AnimatePicture 作者）称 iPhone Safari `navigator.share({ files: [jpg, mov] })` 后选「Save 2 Items」，照片按 ContentIdentifier 自动配对；内置 WebView（Google App、社交 App）常缺「Save 2 Items」，要同时给 ZIP 兜底按钮。freeimgenai.com 与 animatephoto.io 描述「文件 App 里同时选中 JPG 和 MOV → 分享 → Save 2 Items → LIVE 角标」，并强调必须在同一次保存动作里导入两项。项目内 2026-12-17 的真机记录是「两项被拆开」，当时配对元数据（封面 MakerNote 0x0011、MOV `ContentIdentifier` 与 `still-image-time`）自初始提交起就已写入，代码没变，差异更可能来自入口（内置浏览器没有分享面板、分开保存、只存了其中一项）。
- 旧窗口：当前 `<title>` 与 manifest 名称里没有「无损」；`61c5a55^` 与初始提交 `b4f60bf` 的标题是「LivePhoto — 视频无损转 iPhone 实况照片」。本机当前没有标题含该字样的窗口。

**改动**：
- `web/index.html`、`web/styles.css`：月牙笔触 + 遮罩描线，缓动 `cubic-bezier(0.5, 0, 0.15, 1)`、1.6 秒、延迟 0.25 秒；首屏加 `.hero-tag`；底部卖点行去重；`#btnSavePair` 链接删除，新增 `#saveHint`。
- `web/js/app.js`：`pairShareSupported()` 用两个 1 字节占位文件探测 `canShare`；`inAppBrowserUA()` 识别内置浏览器；`state.pairPrimary` 决定主按钮走两项分享还是 ZIP；`setSaveButtonsBusy()` 统一禁用两个按钮；备用按钮在直存可用时改为 ZIP 分享；指引与提示文案按 `state.pairPrimary` 分叉。
- `web/sw.js`、`web/paper.html`：外壳缓存升到 `livephoto-shell-v17-20261217`。

**验证**：Edge headless 1440 / 390 / 320 描线与终态、reduced-motion、无溢出；iPhone UA 实际转换后主按钮分享 JPG + MOV、备用按钮分享 `.pvt.zip`、取消与 `canShare` 回退；微信 UA 显示内置浏览器提示且主按钮回到 ZIP；Android UA、桌面回归；零 pageerror。

**限制**：iPhone 真机「存储 2 个项目」是否配成实况照片仍未验证；遮罩描线只在 Chromium 内核下实测，Safari 未测。

## 19. 去掉封面挑选与起点滑块、原理页过场、字体预加载（2026-12-17 18:40 UTC+8）

**问题**：
- 用户反馈「从哪里开始」滑块多余（时间轴已能选起点），封面挑选引擎加载慢、换封面卡顿。
- 首屏宣传语没写「免费使用 · 本地处理，不上传服务器」，底部那行又是灰色小字。
- 原理页向下滚动时看不到过场动画；侧边目录选中项的字体和正文一样，看不出选中。
- 刷新页面时「视频转实况照片」标题字体会先细后粗闪一下。

**取证**：
- 封面挑选 = `web/js/cover.js` 的 `probeWindow()`：在片段窗口里 seek `count` 帧，每帧 `grabCanvas` + `scoreCanvas`（BT.601 亮度 + 3×3 Sobel 梯度能量 × 曝光因子 × 截断因子）打分，返回 `best`；`web/js/app.js` 的 `probeCoverCandidates()` 抽 4（手机）/ 6（电脑）帧候选并自动选最高分。窗口一变（拖滑块 / 点时间轴）就 220ms 防抖重跑，所以换封面会卡。
- 字体闪烁：四款 `@font-face` 全是 `font-display: swap`，而 `index.html` / `paper.html` 只 preload 了 Source Serif 4（150.7 KB）与 Source Sans 3（36.3 KB），没有 preload 两款中文字体（289.7 KB / 227.5 KB）。Windows 上中文字体未到时先落到 SimSun（细），再换成 Noto Serif SC 800/900（粗）。

**改动**：
- `web/index.html` / `web/styles.css`：删除 `#startRange` / `#startOut`、`.strip-cover`、`.cover-area` 整块与底部 `.hero-sell`；`.hero-tag` 改成「免登录 · 无广告 · 码流无损 · 免费使用 · 本地处理，不上传服务器」并用正文墨色；`.trim-controls` 改单列。
- `web/js/app.js`：删除 `setCoverHeroPreview` / `probeCoverCandidates` / `renderCoverCandidates` / `syncCoverSelection` / `selectCover` / `updateStripCover` 与相关 state；`onWindowChanged()` 不再排 220ms 防抖的封面探测，直接 `maybeAutoConvert()`；`startConvert()` 固定 `coverTime = clip.keyStart + clip.length / 2`；批量 `convertOneForBatch()` 只保留 `VideoProbe` + `ready()`，不再跑 `probeWindow`。
- `web/js/cover.js`：删除 `scorePixels` / `scoreCanvas` / `grabScored`，新增 `grabFrame()`（seek → 抓帧 → `tinyMean` 判空 → 必要时 `recover` 重抓），`probeWindow` / `ffmpegThumbs` 不再返回 `best`，`ffmpegThumbs` 不再做 `getImageData` 打分。
- `web/paper.css` / `web/js/paper.js`：过场改为 `section > *` 的 opacity + translateY(18px)，`--reveal-delay` 按子元素序号错峰 55ms；进入用 `rootMargin: '0px 0px -16% 0px'`、`threshold: 0.05`，另挂一个全视口 observer 在章节完全离开视口时移除 `.in`；首屏内章节直接加 `.in`；reduced-motion 下不加 `reveal-on`。目录选中项改 `var(--font-serif)`、14px、700。
- `web/assets/fonts/fonts.css` 与两个 HTML：四款字体全部 preload，`font-display: swap` → `block`。
- `web/paper.html`：第 06 节按新流程重写（标题保持「封面与抽帧」，目录不动），第 07 节换成当前流程的实测耗时并保留上一轮对照表，摘要「封面挑选」改「封面抽帧」，限制一节同步 iPhone 保存现状，外壳版本号改 v18。

**验证结果**：
- Playwright Edge headless 1440 / 390 / 320：宣传语文案与颜色（`rgb(17, 26, 42)`）、底部卖点行已移除、起点滑块与封面区已移除、曲线终态 `stroke-dashoffset: 0px`、无横向溢出、四款字体 preload、中文字体已载入、零 pageerror。
- 桌面单文件：阶段顺序 `analyzing > converting > result`（没有停在截取页），`previewEvents` 里没有 `kind: 'cover'`，转换前没有时间轴抽帧，8 项自检全过，`stillTime` 1.5 = 片段 3.00 秒的一半，`coverSource: video`。
- 10 秒样本的截取页：时间轴抽满 12 帧、只剩「片段长度」一个滑块、点时间轴后提示变为「已对齐到关键帧：从 5.00 秒开始」、改起点后时间轴不重抽、重新转换成功且零失败自检。
- iPhone UA：主按钮「保存到相册」、备用按钮「保存实况照片包（.pvt.zip）」、指引标题「备用：存进『文件』再导入」。Android UA：下载 `LivePhoto_20261210_153000MP.jpg`。批量两项都完成，说明文案不再写挑封面，没有封面候选抽帧。
- 原理页：首屏章节直接可见、首屏以下章节初始隐藏、滚到底后末章进场且上方章节复位、滚回顶部后首章重新进场、子元素错峰延迟 0 / 55 / 110 / 165ms、目录选中项 `Source Serif 4` + 700 + 14px、零 pageerror。
- 字体：限速 450 KB/s、禁用缓存下，350ms 时标题区为空（block 期不显示系统宋体），加载完成后 `CSS.getPlatformFontsForNode` 报告标题只用 `Noto Serif SC`，没有 SimSun / Microsoft YaHei。
- 耗时：3.00 秒 1280×720 样本选完视频 → 开始转换 0.85 秒、转换 → 出结果 0.66 秒、合计 1.51 秒；10.0 秒 640×360 样本合计 2.16 秒（电脑）/ 2.37 秒（手机 390×844）；点「调整片段」后抽时间轴 0.80 秒（电脑 12 帧，首帧 0.08 秒）/ 0.48 秒（手机 8 帧，首帧 0.16 秒）。

**限制**：全部在 Windows Edge 无头模式与 UA 模拟下完成；iPhone 真机「存储 2 个项目」是否配成实况照片、Android 相册识别、PWA 真机安装仍未验证。`font-display: block` 只保证 3 秒内不显示回退字体，极慢网络下超过 3 秒仍会先显示系统字体再换成网页字体。

## 20. 反馈入口、错误码与分享卡片（2026-12-17 UTC+8）

**问题**：
- 错误页和转换失败页缺少一键反馈问题和快速定位故障的机制。
- iOS 分享面板只传纯链接时，系统常显示浏览器默认图标，缺少带卖点的预览卡片。

**改动**：
- `web/index.html`、`web/js/app.js`：新增 11 个稳定错误码（`E101`–`E109`、`E201`、`E202`）与「复制诊断信息」（`buildDiagnostics()` / `copyDiagnostics()` / `batchErrorCode()`），包含错误码、阶段、应用版本、目标格式、文件类型与大小、视频参数、UA、在线与 SW 状态、引擎缓存与最近 6 条错误，不包含文件名、路径或文件内容；报错页和转换失败页提供「反馈这个问题」并预填 `[Bug] E107 ...` 标题。
- `web/assets/share-card.png`、`web/js/share.js`、`web/sw.js`：新增 1200×900 分享卡片并纳入 Service Worker 预缓存，分享时优先通过 `navigator.share` 附带 `livephoto-share-card.png` 与卖点文案，不支持时退回纯文本分享或复制。
- `web/paper.html`、`web/poster.html`、`web/sitemap.xml`：补齐三页页脚「联系作者」与首页「分享这个工具」，更新 `sitemap.xml` 与 `article:modified_time`。

**限制**：iPhone 分享面板实际缩略图样式与真机保存配对仍待真机验证。

## 21. v0.3.0 收尾微调、宣传素材与文档补齐（2026-12-18 UTC+8）

**问题**：
- 诊断信息里 `APP_VERSION` 仍停留在旧版本字符串；首页 Apple 格式按钮副标只写 `.pvt.zip`，容易让用户误以为 iPhone 只能下载压缩包。
- 宣传口径需按用户确认统一为「真无损」，同时在技术与隐私说明中保留「音视频码流不重新编码、容器与封面重新生成」的真实边界；`docs/assets/livephoto-flow.gif` 仍停留在旧版封面挑选流程。

**改动**：
- `web/index.html`、`web/js/share.js`、`web/js/poster.js`：宣传语与海报统一改为「真无损」；Apple 按钮副标改为 `iPhone / iPad · 直存 / .pvt.zip`；介绍海报与步骤海报同步体现 iPhone 相册直存与 `.pvt.zip` 备用路径。
- `web/js/app.js`、`web/sw.js`、`web/paper.html`、`web/sitemap.xml`：`APP_VERSION` 更新为 `v0.3.0`；Service Worker 外壳缓存升至 `livephoto-shell-v0.3.0-5-20261229` 并同步 `paper.html` 与 `sitemap.xml`；原理页同步改为逐块内容过场（`.reveal-item`）与左侧目录平滑滑块（`.toc-indicator`），并补齐 `scrollbar-gutter: stable`、去掉工作台内作者赞赏条嵌套描边、校准 4px 间距层级、增强导航与弹窗轻玻璃质感及原理页 `tabular-nums`。
- `web/assets/share-card.png`、`web/assets/og-cover.png`、`docs/assets/repo-social-preview.png`、`docs/assets/livephoto-flow.gif`：沿用蓝白视觉与月牙曲线重绘三张预览图，并按新版流程重录 GIF。

**验证结果**：Playwright Edge headless 1440 / 390 / 320 无横向溢出、字形检查无缺字回退、桌面 / iPhone UA / Android UA 转换与分享载荷、错误码 `E107` 诊断版本号 `v0.3.0`、海报页与 Service Worker 缓存全部通过；线上推送与 Actions 部署后复核通过。仍无 iPhone / Android 真机实测。
