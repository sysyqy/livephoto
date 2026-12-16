# LivePhoto 技术记录

记录时间：2026-12-17（UTC+8）
对应版本：V3 提交 `6cee16b` 及后续补充提交（含 2026-12-17 反馈入口、分享、SEO 与移动端体验优化）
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
- 反馈入口：首页、原理页、海报页页脚统一加入「反馈问题」与「联系作者」；反馈指向 `https://github.com/sysyqy/livephoto/issues/new?template=bug_report.yml`，联系作者为 `mailto:zg1949q@qq.com`；新增 `.github/ISSUE_TEMPLATE/bug_report.yml`，只收集问题现象、设备和浏览器（可选）、平台格式（Apple / Android）、复现步骤（可选），顶部明确要求不要上传视频、照片、结果、EXIF、GPS 或路径截图，表单不自动附加任何用户数据。
- `web/js/share.js`、`paper.js`、`poster.js`：统一文案为一句客观介绍加链接（首页为「这个网页可以把视频转换成手机实况照片」）；优先 `navigator.share({title,text,url})`，用户取消 `AbortError` 静默结束，不支持或失败时复制「介绍 + URL」；结果页保存按钮下方新增轻量「分享这个工具」入口，页脚分享按钮与结果页共用逻辑。
- SEO：首页增加 `robots` 与图片 alt 元数据；`poster.html` 移除 `noindex` 改为 `index,follow,max-image-preview:large` 并补 keywords / Open Graph / Twitter 元数据；`sitemap.xml` 加入 `poster.html`；三个页面保留各自 canonical、title 与 description。
- 缓存：`web/sw.js` 的 `CACHE_VERSION` 升到 `livephoto-shell-v6-20261217`，引擎缓存 `livephoto-engine-v2` 不变；改后的 HTML / CSS / JS 文案同步重跑字体子集。

**验证结果**：本地 8127 端口（`staging_v6`）自动化回归（桌面 1440×900 与手机 390×844、320×568）：键盘 Enter 与 Space 均能打开文件选择；选文件与结果阶段 `beforeunload` 不触发，转换中触发；立即点击保存和等待自动下载时下载次数均为 1；结果页出现后立即「再转一个」等待后 `#sponsorSheet.hidden=true`，正常结果页仍只显示一次并可关闭；WebAssembly 被移除时标题显示「当前浏览器跑不动转换引擎」并给出浏览器建议；拦截引擎请求时显示「转换引擎下载或读取失败」与重试按钮；批量混合 1 个损坏 MP4 + 1 个正常 MP4 时，损坏项报「不是 MP4 / MOV，读不出视频轨」，正常项仍输出 `.pvt.zip`，批量中按钮为「取消剩余」，取消后回到选文件阶段、队列清空、按钮恢复「换一批」；390 宽度页脚 9 个链接高度均为 44px，作者链接 40px；320 宽度 `scrollWidth=320` 无横向溢出；三个页面 `robots`、canonical、og:image 与页脚反馈 / 邮箱链接检查通过；PWA 回归确认缓存键只有 `livephoto-shell-v6-20261217`、外壳 38 项，旧外壳 / 旧引擎缓存在激活时清除，离线首页、原理页与海报页均可打开；全部测试无控制台错误（海报页 GitHub 未登录 API 403 属预期回退，测试脚本单独过滤）。

**限制与后续**：未做真机验证（iPhone / Android 导入、PWA 安装、系统分享面板）；仓库 About 与 Topics 已通过 GitHub CLI 更新，GitHub 未提供 Social Preview 上传 API，需在仓库 Settings → Social preview 手动上传 `web/assets/og-cover.png`（1200×630）；分享卡的更换由各平台缓存决定。