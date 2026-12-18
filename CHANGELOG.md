# 更新记录

## v0.3.0（2026-12-18）

- **分享卡片与文案**：新增 `web/assets/share-card.png`（1200×900），系统分享时随卡片一并发送（`livephoto-share-card.png`），分享文案更新为「免登录 · 无广告 · 真无损 · 免费使用」。
- **口径与按钮微调**：首页首屏宣传语、分享文案、海报页与 Open Graph / Social preview 图统一采用「真无损」（技术说明保留音视频码流不重新编码、容器与封面 JPEG 重新生成的边界）；首页 Apple 平台按钮副标调整为 `iPhone / iPad · 直存 / .pvt.zip`，体现 iPhone 相册直存主路径与 `.pvt.zip` 备用路径。
- **版本号与缓存同步**：诊断信息应用版本更新为 `v0.3.0`；Service Worker 外壳缓存升至 `livephoto-shell-v0.3.0-20261218`（39 项，含 `assets/share-card.png`，不预缓存 wasm），同步更新 `web/paper.html` 与 `web/sitemap.xml`。
- **素材与文档补齐**：按无封面打分的新流程重录 `docs/assets/livephoto-flow.gif`；补齐 `docs/technical-notes.md` 第 20–21 节、`docs/agent-notes.md`、`README.md` 与 `web/llms.txt`。
- **验证**：Playwright Edge headless 多视口（1440 / 390 / 320）无横向溢出、字形零缺字、桌面 / iPhone UA / Android UA 转换与分享卡片载荷、错误码 `E107` 诊断版本号 `v0.3.0`、海报页 4 张 Canvas 与 Service Worker 缓存键全部通过；仍无 iPhone / Android 真机实测。

## 2026-12-17（反馈入口、页脚分享与联系作者、收录、错误码与诊断信息）

- 错误页新增「反馈这个问题」：点开就是 GitHub Bug Report 模板，标题预填错误码与错误标题，不带文件名、路径或日志。
- 首页页脚新增「分享这个工具」（优先系统分享面板，不支持时复制一句介绍加链接）和「联系作者」（个人主页）；原理页、海报页页脚新增「联系作者」。
- 分享时带上 logo 文件：iOS 分享面板显示图片缩略图而不是浏览器图标；带文件时把链接并进文字，避免部分应用只收图片丢掉链接；系统分享失败时先退回不带文件的分享，再退回复制。
- 全部报错都有稳定错误码：E101 文件是空的 · E102 文件超过 2 GB · E103 浏览器跑不动转换引擎 · E104 读取文件失败 · E105 解析视频失败 · E106 WebM / MKV · E107 不是 MP4 / MOV · E108 读不出时长 · E109 装不进当前输出格式 · E201 转换失败 · E202 批量未归类失败。
- 报错页、转换失败、批量失败旁新增「复制诊断信息」：内容含错误码、错误详情、阶段、时间、页面、应用版本、目标格式、文件类型与大小、视频参数、浏览器 UA、在线与 Service Worker 状态、最近 6 条错误；不含文件名、路径和文件内容。
- 分享预览图：重新生成 `web/assets/og-cover.png`（1200×630），删掉已下线的说明句；新增 `docs/assets/repo-social-preview.png`（1280×640）供仓库 Social preview 手动上传。
- 仓库 Topics 去掉 `lossless`（与「码流无损」口径冲突）与 `progressive-web-app`（与 `pwa` 重复），新增 `live-photo-converter`、`motion-photo-converter`。
- 收录：`sitemap.xml` 三条 URL 的 lastmod 改为精确时间；首页 JSON-LD 补「支持批量转换多个视频」；原理页补 `article:modified_time`。
- 验证：本地 Playwright 19/19（错误码、诊断信息内容与隐私、分享带 logo、批量失败错误码、桌面与 iPhone 转换回归）；线上 12/12 加原理页、海报页页脚核对。仍无 iPhone / Android 真机。

## 2026-12-17（去掉封面挑选与起点滑块、原理页过场、字体预加载）

- 首页删除「从哪里开始」滑块和候选封面区：起点改由时间轴点选，时间轴只在点「调整片段」后按需抽帧（电脑 12 帧 / 手机 8 帧），转换前不再抽任何缩略图。封面固定取片段中间那一帧，回源视频抽全分辨率 JPEG；手机相册里可以再换关键照片。
- 抽帧模块去掉清晰度打分：`web/js/cover.js` 删除 `scorePixels` / `scoreCanvas` 与 `best` 字段，保留 16 像素小样本判空与 ffmpeg 回退；批量转换也不再跑封面候选扫描。
- 首屏宣传语并入「免费使用 · 本地处理，不上传服务器」，整行用正文墨色，底部重复的卖点行删除；「怎么用」第 2 步改为「自动留 3 秒并转换」，结果页按钮改为「调整片段」。
- 原理页滚动过场改为对章节子元素做淡入 + 上浮，进入视口底部 16% 参考线才触发，完全离开视口后复位，往返滚动都能看到过渡；章节自身的盒子不动，目录点击定位不受影响；目录选中项改用衬线字体、700 字重。
- 修复刷新时标题字体由细变粗：四款字体全部加 `<link rel="preload">`，`font-display` 由 `swap` 改为 `block`，避免中文字体未到时先落到系统宋体再换成网页字体。
- 原理页第 06 节按新流程重写，第 07 节换成当前流程的实测耗时并保留上一轮对照表，限制与未验证一节同步 iPhone「保存到相册」为主按钮的现状；Service Worker 外壳缓存升到 `livephoto-shell-v18-20261217`；`README.md`、`web/llms.txt`、海报文案同步。
- 验证：Playwright Edge headless 1440 / 390 / 320 首屏、曲线、宣传语、无溢出；桌面 / iPhone / Android 单文件转换、10 秒样本的截取页改起点、批量两项全部通过，零 pageerror；原理页过场与目录字体、限速 450 KB/s 下的字体加载通过。仍无 iPhone / Android 真机。

## 2026-12-17（渐细笔触曲线、iPhone 直存提为主按钮、宣传语与教学）

- 标题「实况照片」下面的曲线改成两端收尖的弧形笔触：等宽波浪线换成一条填充的月牙路径（中间约 4.5 单位粗、两端为 0），用 `<mask>` 里的粗描边路径做 `stroke-dashoffset` 1 → 0 的描线，缓动 `cubic-bezier(0.5, 0, 0.15, 1)`、1.6 秒、延迟 0.25 秒；`prefers-reduced-motion` 下直接显示终态。描线过程中遮罩圆头只会落在笔触为零的起点，看不到起笔圆点。
- iPhone 结果页主按钮改为「保存到相册」：把同名封面 JPG 和 MOV 两项一起交给系统分享面板，面板里选「存储 2 个项目」；原「保存实况照片包（.pvt.zip）」降为备用按钮，失败或不支持时回退下载 ZIP。能力用两个 1 字节占位文件探测 `navigator.canShare`，非 iPhone、自检未通过或不支持两项分享时主按钮回到 ZIP 路径。取消分享时提示「面板里没有『存储 2 个项目』的话，点『保存实况照片包』」。
- iPhone 指引在直存可用时改标题为「备用：存进『文件』再导入」，并加一句「存进去如果是一张照片加一段视频，用下面 3 步」；ZIP 为主路径时文案不变。
- 新增内置浏览器提示：iPhone UA 命中微信、QQ、微博、抖音、Google App、Instagram、Line、支付宝、钉钉等内置浏览器且不支持两项分享时，结果页提示「点右上角『⋯』→ 在浏览器打开，再用 Safari 打开本页」。
- 首页首屏标题下新增一行「免登录 · 无广告 · 码流无损」；底部卖点行改为「免费使用 · 本地处理，不上传服务器」，去掉与首屏重复的「免登录 · 无广告」；「怎么用」第 3 步改为「按结果页提示存进手机相册」。没有采用「真无损」字样：原理页与海报都写明不承诺整文件无损。
- Service Worker 外壳缓存升到 `livephoto-shell-v17-20261217`，同步 `web/paper.html`；`README.md`、`web/llms.txt` 同步。
- 验证：Playwright Edge headless 1440 / 390 / 320 曲线描线与终态、reduced-motion、无横向溢出；iPhone UA 实际转换后主按钮两项分享、备用按钮 ZIP 分享、取消与回退；`canShare` 不支持时主按钮回到 ZIP；微信 UA 显示内置浏览器提示；Android UA 与桌面回归；零 pageerror。仍无 iPhone / Android 真机。

## 2026-12-17（标题曲线描边、隐私说明弹窗、iPhone 两项直存实验入口与文案清理）

- 首页「实况照片」下面的直线下划线改成 SVG 曲线描边：删除 `.hero-em::after` 与 `underlineIn` / `underlineGlow`，新增 `curveDraw`（`stroke-dashoffset` 1 → 0，约 1.25 秒画完），`prefers-reduced-motion` 下直接显示最终状态。
- 隐私说明从页脚版权行下方的折叠块改为弹窗：页脚「隐私说明」按钮打开 `<dialog>`，安装提示与引擎缓存控件移入弹窗，打开时锁定页面滚动；`#privacy` 与 `?to=privacy` 旧链接改为直接打开弹窗；错误提示里的「下方『隐私与设置』」改为「页脚『隐私说明』」。
- iPhone 结果页新增次级入口「试试直接存相册」：把同名封面 JPG 与 MOV 两项一起交给系统分享面板，分享前提示选「存储 2 个项目」；不支持或失败时回退下载 `.pvt.zip`，取消只提示；非 iPhone 与自检未通过时不显示。`.pvt.zip` 仍是主路径；两项是否被相册配成实况照片没有真机验证。
- 文案：原理页去掉「先说结论：」「不写的东西同样明确」「需要如实说明两处边界」等模板句，摘要与 10 节目录结构不变；iPhone 保存指引压成三步短句，结果页说明与分享提示同步缩短。
- 字体子集核对：页面用字全部命中四款 woff2 子集；海报页「匿名额度」「不可达」与原理页「一律」缺字，已换成「接口额度」「不可用」「都不写」。
- Service Worker 外壳缓存升到 `livephoto-shell-v15-20261217`，同步 `web/paper.html`；`README.md`、`web/llms.txt`、`docs/technical-notes.md` 第 17 节、`docs/agent-notes.md` 同步更新。
- 验证：Playwright Edge headless 1440 / 390 / 320 曲线动画与无溢出；隐私弹窗打开、Esc、遮罩、焦点归还与旧链接；iPhone UA 实际转换后主路径与两项分享的调用、提示、取消与回退；Android UA 与桌面回归；零 pageerror。仍无 iPhone / Android 真机。
- 线上复核时发现：已经在首页上只改地址栏 hash 不会重新加载，`#privacy` 在页内改地址时打不开弹窗；新增 `hashchange` 监听，旧地址与页内改地址都能打开。`app.js` 属于外壳资源，Service Worker 外壳缓存升到 `livephoto-shell-v16-20261217`（同步 `web/paper.html`）。
## 2026-12-17（里程碑快照、限流降级与部署刷新）

- 修复 GitHub 匿名 API 返回 HTTP 403 时里程碑页把「实时接口不可用（HTTP 403）」直接显示给用户的问题：实时接口失败后改为中性显示「已显示部署时保存的 GitHub 公开快照」并附快照读取时间、最近推送时间与真实 Stars / Forks / Watchers；只有实时接口和部署快照都读取失败时才显示读取失败并禁用下载，仍不显示任何编造数字。
- `.github/workflows/deploy.yml` 增加部署前快照刷新步骤：使用 Actions 内置 `GITHUB_TOKEN` 调用 `gh api repos/$REPOSITORY` 生成 `web/data/milestone.json`，上传 Pages 产物前写入真实的 `stargazers_count`、`forks_count`、`subscribers_count`、`pushed_at` 与 `fetchedAt`；新增每 6 小时一次的 `schedule` 定时部署，并在 job 权限中保留 `contents: read`。
- `web/js/poster.js` 增加 5 分钟本机实时数据缓存（`localStorage`）：同一浏览器重复打开海报页不重复消耗匿名 API 的每小时 60 次额度；点「刷新数据」强制绕过缓存重新请求。海报上的「真实快照 · 非实时」「实时接口当前不可用」改为「GitHub 公开快照」「部署时从 GitHub API 读取的真实数据」。
- 更新 `web/data/milestone.json` 为 2026-12-17 16:11（UTC+8）从 GitHub API 读取的真实快照（Stars 1 / Forks 0 / Watchers 0，最近推送 2026-12-17 16:02 UTC+8）；`web/poster.html` 同步说明；Service Worker 外壳缓存升到 `livephoto-shell-v14-20261217`，同步 `web/paper.html`。
- 验证：Playwright 模拟 GitHub API 403 回退（无 `HTTP 403`、无「不可用」、下载可用）、实时接口 200 并命中本地缓存（刷新页面不再请求 API）、双源失败错误态（禁用下载、零统计数字）三条路径全部通过；YAML 解析与快照脚本本地演练通过；线上部署与定时工作流结果在实际推送后核对。
## 2026-12-17（首页标题、使用说明与动效微调）

- 首页删除「把一段视频，变成手机里的动态照片」说明句，只保留大号衬线标题「视频转实况照片」；标题放大至 44–76px，恢复「实况照片」下面的蓝色渐变横线下划动效（画入 + 缓慢扫光），保留 `prefers-reduced-motion` 降级。
- 首页工作台下方重新展示常驻「怎么用」三步：点「选择视频」选 MP4 / MOV → 自动留 3 秒、挑封面并转换 → 按结果页提示保存；页脚「使用说明」改为跳到该区域，删除重复的使用说明折叠块。
- 优化动效：恢复标题/工作台 `fadeUp` 和阶段 `stageIn`，补充按钮、上传图标、作者箭头、二维码按钮与二维码弹窗的位移/按压反馈，全部只改 transform 与 opacity，不造成布局位移。
- 工具介绍海报同步删掉同一句说明并重排；Service Worker 外壳缓存升到 `livephoto-shell-v13-20261217`。
- 验证：1440 / 1024 / 390 / 375 / 320 无横向溢出、CLS 0、零页面错误；手机视口模拟实际完成 Apple 与 Android 转换流程，结果页与 howto 正常；仍无 iPhone / Android 真机，相册识别与动态播放未验证。
## 2026-12-17（首页极简与准确文案）

- 首页按「标题 → 平台选择 → 作者赞赏区 → 上传框 → 一行卖点 → 简洁页脚」重排，作者赞赏区移到上传框正上方且全站只保留一处；删除原信息折叠区、重复作者卡与页脚多余链接，页脚只保留使用说明、转换原理、隐私说明、反馈问题。
- 文案去歧义：上传区改为「MP4 / MOV · 可多选 · 本机处理，不上传服务器」，全站统一为「视频文件只在浏览器本地处理，不上传到转换服务器」；Android 主按钮改为「保存动态照片」，同步三步教程。
- 移除全站公开邮箱与邮件链接（HTML、README、llms.txt、CHANGELOG、技术记录等）；未重写 Git 历史。
- 原理页保留摘要和 10 节目录，补充 EXIF 定义、JPEG/EXIF 结构、容器与编码、Android `MicroVideo` / `Item:Padding`、四种结果边界与 PhotoKit 可行性报告链接。
- 三套宣传海报与里程碑海报改为细线分隔的编辑排版，删除胶囊标签、装饰圆环与白色圆角卡片；里程碑只展示 GitHub 公开数据或同源真实快照。
- 移除首页与原理页入场动画和背景渐变，新增小高度手机首屏压缩规则；Service Worker 外壳缓存升到 `livephoto-shell-v12-20261217`，重新裁剪字体子集。
- 新增 `docs/ios-photokit-bridge-feasibility.md`；Playwright 多视口、CLS、离线、Apple / Android 转换与批量混合回归通过；仍无手机真机验证。

## 2026-12-17

- 顶部导航语义统一：上栏明确为页面导航 `工具 / 原理 / 赞赏 / GitHub`。`赞赏` 去掉蓝底描边，只作为动作入口，不再看起来像当前选中；当前页改用唯一的 `aria-current="page"` 浅蓝底高亮（首页为 `工具`，原理页为 `原理`，海报页不在顶部导航中不高亮）。首页不再显示 `怎么用`，切回工具时标签与高亮保持一致。同步提升 Service Worker 外壳缓存到 `livephoto-shell-v11-20261217`，未改转换逻辑。

- 首页极简与 Safari 27.3 深色适配：删除「默认按当前设备选，可以手动切换」提示，正常状态不再显示格式长说明（`#targetNote` 默认隐藏，仅在编码不兼容时显示警告），上传区合并为一行「MP4 / MOV · 可多选 · 不上传」，作者赞赏区去掉营销文案和分隔线，压成头像 + `sysyqy` + 个人主页 + 76px 可点开放大二维码的单行条。Safari 27.3 的 Adaptive Dark Mode 会把白底黑图案头像当黑白 logo 反色；给头像与二维码图片加 `color-scheme: light only` 局部豁免，页面其余部分仍可自动深色。`color-scheme: light only` 依赖 Safari 27.3 beta 2+，真机深色显示待 iPhone 复核。

- 页面壳对齐修正：上一轮主内容收到 920px 后，桌面导航仍停在 1080px（滚动后 960px），移动端与 900px 视口页脚又因 20px/14px 内边距比主内容窄 2–8px。本轮把 `.nav-inner`、`.hero`、`.footer-inner` 全部改用 `--content-max: 920px` 与 `--content-gutter`（桌面 24px、≤640px 12px），滚动只缩小导航高度不再改宽度；1440 / 900 / 390 / 320 与滚动态左右边缘全部一致，无横向溢出。
- iPhone 保存说明与文案：保留 `.pvt.zip` 单文件路径（iOS Safari 没有写入「照片」的 Web API，此前真机分享 JPG+MOV 两项会被系统拆开）；按钮改为「保存实况照片包（.pvt.zip）」并保留「直接下载 .pvt.zip」，三步指引改为在「文件」解压后点开 `.pvt` 预览、从顶部名称 / 更多菜单选「存储到照片」，只显示文件夹时再用长按共享尝试，最后保留 Mac「照片」导入兜底；不再暗示网页能直接保存到相册。
- Android 拒绝提示：对 PCM 音轨（`twos`/`sowt`/`lpcm` 等）明确写出「当前音轨是 PCM（twos）」和可执行下一步（外部转 AAC 或改用 Apple 输出），不支持的通用标题由「编码装不进」改为「装不进当前输出格式」。
- C0141.MP4 实测（不提交到仓库）：Sony XAVC 3840×2160 59.94fps HEVC Rext 10-bit 4:2:2 + PCM 48kHz 双声道，268,586,507 字节。Apple 路径在 Edge headless 通过 FFmpeg 回退抽 6 张封面（55.7–73.3 秒，随负载波动）、输出 80,592,111 字节 `.pvt.zip`（JPG 1,964,502 字节、MOV 78,626,643 字节，MOV 全解码 exit 0，ContentIdentifier 配对）；Android 路径因音轨是 PCM 被规范守卫拒绝；该视频在 iPhone 真机的相册导入与 4:2:2 10-bit 播放仍未验证。
- Service Worker 外壳缓存升到 `livephoto-shell-v9-20261217`；重新裁剪字体子集（963 字符 / 868 非 ASCII，四款 woff2 大小 150.7 / 36.3 / 282.4 / 222.1 KB 不变）。记录写入 `docs/technical-notes.md` 第 11 节与 `docs/agent-notes.md`；未改动 `AGENTS.md`。
- 预览与排版专项：页面主工作区、作者赞赏区与信息折叠区统一使用 `--content-max: 920px` / `--content-gutter`，7 个视口左右边缘差 0px；结果页封面按 `coverWidth / coverHeight` 完整显示（`object-fit: contain`），新增“封面预览”说明与按需“试看动态画面”（Apple 用 `movBytes`，Android 用独立 `mp4Bytes`，默认不创建视频 Blob URL，退出/再转/换文件/pagehide 全部释放）；检测 HEVC 等 0×0 不可解码预览并回退说明、保留封面。
- 抽帧与诊断：删除 `nextFrame()` 160ms 超时竞速，改为等待 `requestVideoFrameCallback` 真实帧并校验 `mediaTime`，超时抛错有限重试/FFmpeg fallback（无 rVFC 时双 RAF 回退）；全分辨率封面只导出一次；本地 `?debug=1` 诊断记录编码、fps/VFR、seek 耗时、引擎与失败项，不含文件名/路径且不上传。
- 赞赏提示状态分离：手动打开/关闭首页二维码不再写 `lp-sponsor-auto-v3`；结果提示放入保存按钮后的 `resultSponsorSlot`（批量放 `batchSponsorSlot`），后台标签、分享进行中、二维码弹窗打开时不丢调度，恢复后显示；每会话最多一次、可关闭。
- 兼容与规范：`targetSupport(info, target)` 分别判断 Apple / Android 编码与音频限制；Android AV1 规范允许但未通过 Media3/真机读取前仍不启用，UI 与管线一致拒绝；Android XMP 移除无填充字节的 `Item:Padding="0"`，ExifTool 13.61 + Pillow 13.0 + 自定义 XML 对比通过，尾部 MP4 字节 SHA-256 不变。
- 回归与发布：H.264 720p/1080p、竖屏 rotation、60fps、长 GOP 无音轨、无音轨、4K、HEVC、AV1 样本在 Edge headless/ffprobe/全解码回归；Service Worker 外壳缓存升到 `livephoto-shell-v8-20261217`（引擎缓存仍 `livephoto-engine-v2`），更新 Noto 中文字体子集（覆盖新增提示字形）并同步 `paper.html` 与文档。
- 修复用户可复现的小问题：立即点保存不再触发重复下载；转换结果后点「再转一个」不会延迟弹出赞赏提示；上传区可用 Tab 聚焦并用 Enter / Space 打开；移动端页脚链接与关闭按钮触控区增大到 40–44px；转换前检查 WebAssembly / Worker，引擎下载或解码失败显示可执行提示；转换中离开页面才提示；批量转换新增「取消剩余」入口。
- 新增反馈与分享入口：首页、原理页、海报页页脚统一增加「反馈问题」（GitHub Bug Report 模板；当时还提供过「联系作者」邮箱入口，后续已移除）；结果页保存按钮附近增加轻量「分享这个工具」；分享内容改为一句客观介绍加网站链接，优先 Web Share，不支持时复制。
- 新增 `.github/ISSUE_TEMPLATE/bug_report.yml` 简短表单，不自动收集用户视频、照片、结果、EXIF、GPS 或路径。
- SEO 与仓库门面：`poster.html` 移除 `noindex` 并加入 `sitemap.xml`，三个页面补齐 robots / 图片 alt / Open Graph 元数据；README 重写顶部介绍与最短使用方法并加入实际页面流程 GIF `docs/assets/livephoto-flow.gif`；优化 GitHub About 简介与 Topics。Social Preview 因 GitHub 未提供上传 API、当前浏览器没有 GitHub 网页登录态，需在仓库 Settings → Social preview 手动上传 `web/assets/og-cover.png`。
- 记录本轮真实问题与验证到 `docs/technical-notes.md` 第 9 节与 `docs/agent-notes.md`；Service Worker 外壳缓存升到 `livephoto-shell-v6-20261217`，引擎缓存仍为 `livephoto-engine-v2`。

- 首页、原理页、海报页恢复原来的浅蓝白配色，清理硬编码暖色，重新渲染蓝白 Logo、图标与 `og-cover.png` 分享图；首页删减重复说明和首页内嵌原理折叠，安装入口与引擎缓存并入「隐私与设置」。
- 首页主工作区下方新增紧凑的作者与赞赏区：直接展示真实微信赞赏码（点击可放大）、真实头像、`sysyqy` 与个人主页入口；转换成功提示改为主工作区下方的流式轻提示卡，每会话一次、可关闭、不挡保存。
- 原理页目录修复：动态测量导航与移动端吸顶目录高度，点击立即高亮并按动态偏移滚动，支持目录项居中、hash 同步、刷新/前进后退、快速连点与 `prefers-reduced-motion`；保留摘要、10 节目录与论文正文。
- 页脚与海报页作者面板换成真实头像，补齐邮箱、个人主页和项目仓库入口；`docs/technical-notes.md` 与 `docs/agent-notes.md` 增量记录本轮问题；Service Worker 外壳缓存升到 `livephoto-shell-v5-20261217`（38 项）。

- 加了 Android 动态照片导出：按 Motion Photo 1.0 生成 `MP.jpg`，JPEG 里写 XMP 目录，尾部紧贴 JPEG 结束标记追加 MP4。目前是实验支持，没有真机相册验证。
- 输出格式可以手动切换：默认按设备选 Apple 实况照片或 Android 动态照片，结果页分别给文件后缀、保存按钮和分设备教程。
- iPhone 的保存按钮改为调用系统分享（Web Share API）；浏览器不支持或分享失败时改为下载 `.pvt.zip`，分享取消后可以再点一次。
- 默认片段从 4 秒改为 3 秒，批量转换也按 3 秒处理。
- 封面不再伪造厂商和机型；源视频没写就留空。Apple 与 Android 都保留源视频自带的拍摄时间、GPS 和音频。
- 赞赏码入口移到顶部导航栏，随时能点开大图；转换成功后再出现一次小型提示卡，每个会话一次，可关闭，不挡保存按钮。
- 换成暖白主题和原创 Logo，补了应用图标、分享图、manifest 与 Service Worker 离线外壳；引擎缓存版本升到 `livephoto-engine-v2`。
- 技术笔记页同步暖白主题，拆开写 Apple `.pvt` 与 Android Motion Photo 1.0 的格式和校验；许可改为保留所有权利，历史版本仍按 MIT 许可发布。
- 首页、原理页与海报页页脚加入作者信息：统一的圆形头像展示位（当前文字占位，待提供真实头像）、公开邮箱（后续已移除）、GitHub 个人主页与项目仓库入口。
- 新增海报与素材页 `poster.html`：三张可下载 PNG 的宣传海报（工具介绍 4:3、三步攻略 3:4、隐私说明 4:5），以及一张读取 GitHub 公开 API 的实时数据里程碑海报；接口不可用时回退到 `web/data/milestone.json` 真实快照并明确标注，不伪造头像、二维码、访问量或生成次数。
- 原理页主标题改为「转换原理」，章节标题与目录精简为短标题，保留摘要、10 节目录和全部正文；顺手修正目录高亮参考线，滚动到章节开头时高亮不再停留在上一节。
- 新增 `docs/technical-notes.md` 技术记录与 `docs/agent-notes.md` 增量经验；未改动 `AGENTS.md`。Service Worker 外壳缓存升到 `livephoto-shell-v4-20261217` 并预缓存海报页资源。