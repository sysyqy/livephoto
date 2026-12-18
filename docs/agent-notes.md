# LivePhoto 开发经验与 Agent 补充规则

本文件是 2026-12-17 在 V3 与后续补充任务中实际验证过的经验，供后续维护者参考。它不替代也不修改仓库外部或根目录的 `AGENTS.md`；如果规则冲突，以用户最新指令和项目根目录为准。

## 内容真实性

- 不伪造头像、二维码、下载量、用户数或使用统计。作者头像已有公开真实文件 `assets/author-avatar.jpg`（GitHub 头像）；赞赏码使用用户提供的真实微信图片 `assets/sponsor-wechat.png`，不要重新生成或修改二维码图案。只有真实文件都缺失时才用标明用途的文字占位。
- 站点没有后端、没有访问量或生成次数统计接口时，不要在页面、海报或文档里写估算值。里程碑类数据只使用真实公开接口（例如 GitHub REST API），并把数据来源、指标口径和读取时间写在成品上。未登录 GitHub API 有每小时 60 次限制，前端要准备清晰失败态；如果保留同源快照 JSON 作为回退，快照也必须由真实接口生成并明确标注「快照」和读取时间，不能伪装成实时数据。
- 公开仓库不写本机绝对路径、系统用户名、私人目录、非公开邮箱或密钥；过程记录、测试日志、截图和下载产物不提交。
- 不把 UA 模拟、桌面无头浏览器的 Web Share 桩或文件结构检查写成「真机已验证」。iOS 导入入口、Android 品牌相册兼容性、PWA 真机安装必须明确列为未验证。

## 格式与文件边界

- Apple 输出必须是同名 JPG + MOV + `metadata.plist` 的 `.pvt.zip`；Android 输出必须是文件名以 `MP.jpg` 结尾的单文件，XMP 用 Motion Photo 1.0 官方命名空间，MP4 紧跟 JPEG EOI。两者不能靠改后缀互换。
- 源视频没有厂商、机型、拍摄时间或 GPS 时，输出不补默认值。封面始终是 SDR JPEG；「无损」只指音视频码流不重新编码。
- Android 路径只接受 H.264 / HEVC + AAC；不兼容时直接拒绝，不偷偷转码。Android 动态照片是实验支持。官方 Motion Photo 1.0 规范允许 AV1，但本实现尚未通过 Media3 / 真实 Android 读取验证前不要把 `av01` 放回白名单；Apple 与 Android 的编码支持分别由 `targetSupport(info, target)` 判断，不要恢复单一全局 `compatible` 布尔值。
- 所有站点路径相对 `web/` 根写，确保 GitHub Pages 的 `/livephoto/` 子路径可用；Service Worker 只拦截同源 GET。

## 界面与交互

- 主工具页不做第三方请求；需要外部公开数据的页面（如海报素材页）在页面和隐私说明里写明请求对象和失败回退方式，且不携带用户数据。
- 首页作者赞赏区放在主工作区下方、页脚上方，直接展示真实赞赏码缩略图，旁边放真实头像、`sysyqy` 与个人主页入口；不增量营销文案，不把二维码藏进弹窗。点二维码才打开 `#qrDialog` 大图；导航与首页页脚「赞赏」指向 `#support`，不要绑定成弹窗。
- 转换成功后的赞赏提示必须留在正常文档流（`position: relative`），放进结果阶段保存按钮后的 `#resultSponsorSlot`（批量放 `#batchSponsorSlot`），宽度跟随结果列/工作区，不能再用 `position: fixed` 盖住保存按钮；每个会话最多一次，可关闭、不抢焦点。手动打开/关闭首页赞赏码不得写 `lp-sponsor-auto-v3`；只有结果/批量提示真正展示时才写。后台标签、系统分享进行中或二维码弹窗打开时要延后重排，并在 `visibilitychange`、分享 `finally`、dialog `close` 后调用 `recheckSponsorSheet()` 补调度。
- 页面级容器统一用 `--content-max: 920px` 与 `--content-gutter`（桌面 24px、≤640px 12px），由 `.workbench` / `.author-sponsor` / `.info` 共用 `width: calc(100% - var(--content-gutter) * 2); max-width: var(--content-max); margin-inline: auto; padding-inline: 0`；不要再写 `968px`、`920px`、`padding:24px` 互相抵消的魔法数字。
- 页面在 320 / 390 / 1440 宽度下必须无横向溢出；标题避免长概念堆叠和手机端孤字；删改标题时保留锚点 id 与摘要、目录结构。
- 锚点目录不要写死单一参考线（如 `180px`）。页面有固定导航或吸顶目录时，动态测量导航底部与吸顶目录高度，写入 CSS 变量并同时用于滚动定位和高亮参考线。
- 全局 `html { scroll-behavior: smooth }` 会让 `window.scrollTo(0, y)` 也走原生平滑；自己写逐帧缓动时必须用 `window.scrollTo({ top, behavior: 'instant' })`，否则滚动被二次平滑拖慢，快速连点与历史返回会错乱。目录点击要立即高亮并锁住 `lockId`，用可取消的 rAF 缓动并在滚动结束后释放；滚轮 / 触摸 / 翻页键要解除锁定。
- 目录点击用 `history.pushState` 写 hash，切走前用 `replaceState` 记录当前 `scrollY`；监听 `popstate` 与 `hashchange` 并合并到一帧，设置 `history.scrollRestoration = 'manual'` 防止浏览器恢复滚动覆盖定位。
- 滚动定位依赖 `getBoundingClientRect()` 时，不要在目标元素上用入场 `transform: translateY(...)`；用只改 `opacity` 的入场动画，避免 10px 级偏移。
- CSS 换主题要同时清理 CSS 变量、硬编码色值、Canvas 调色板、manifest、theme-color 与内联 SVG；位图图标与 OG 图必须重新渲染，旧版位图不能只靠改 CSS 变蓝。
- 海报类页面若用 Canvas 绘制，必须等待字体加载完成后再绘制，并确保下载按钮只在数据完整时启用。
- 结果页自动下载计时器（450ms）与手动保存会竞争：保存按钮点击前必须清理计时器，回调触发前再确认当前结果仍是同一个结果对象；`cleanupFile()` / 重转也要清理。任何延迟弹出的提示（赞赏轻提示）都要在切换阶段或关闭时清理计时器，并在回调里检查当前阶段，避免回到选文件页后补弹。
- 可点击区域如果实现为 `<label>` 或 `<div>`，必须补 `role="button"`、`tabindex="0"` 和 `aria-label`，并在 keydown 里处理 Enter / Space；只靠隐藏的 `<input type="file">` 会让键盘用户跳不过去。移动端页脚链接与关闭按钮触控高度至少 44px。
- `beforeunload` 只在真正进行转换或批量转换时注册拦截，选文件与结果阶段不能拦；批量进行中要提供「取消剩余」并恢复按钮文案与状态，单个文件失败只标记该项，不中止队列。
- 转换前先检查浏览器是否具备 `WebAssembly` 和 `Worker`，失败提示要写出可执行的下一步（换浏览器 / 从内置浏览器菜单打开）；把引擎下载、内存、配额、解码错误映射为用户能理解的话，不要只显示 `Failed to fetch`。
- 分享采用一句客观介绍加链接，不写营销话术；优先 `navigator.share`，`AbortError` 静默结束，不支持或失败才复制「介绍 + 链接」。复制链接从 canonical 取，去掉 hash，避免把临时锚点分享出去。
- 反馈入口用 GitHub Issue Form，不自动收集用户文件、EXIF、GPS、日志或路径；表单顶部先写明隐私要求。`poster.html` 这类公开素材页不应留 `noindex`，并要和首页 / 原理页一起进 sitemap。

## 缓存与发布

- 修改任意被 `web/sw.js` 预缓存的静态资源、字体子集或预缓存列表后，提升 `CACHE_VERSION`（当前 `livephoto-shell-v0.3.0-2-20261218`，预缓存 39 项），并同步 `web/paper.html` 中展示的版本号；修改 ffmpeg 引擎文件才提升 `ENGINE_CACHE`（当前 `livephoto-engine-v2`）。不要预缓存 31 MB 的 `ffmpeg-core.wasm`。
- 查询 Cache Storage 状态时先用 `caches.has()`，避免创建空缓存。
- 改页面文案后重跑字体子集脚本，覆盖新增的 HTML / CSS / JS 文件；新字缺字会回退系统字体。
- 提交前检查 `git status`、`git diff`、`git diff --check` 和隐私扫描；只暂存明确改动的文件，不用 `git add -A`，不强推、不改提交历史。提交信息用中性的 `feat:` / `fix:` / `chore:`，不写 AI 工具名或 `Co-Authored-By`。
- 部署后核对 GitHub Actions 最新运行、线上资源与本地一致，再更新 `PROGRESS.md`（本地忽略文件，不提交）。
- Playwright 等待原生 `filechooser` 时，先注册 `page.once('filechooser', ...)` 并用返回的 Promise 等键盘操作完成，不要在按键前一刻才调用 `page.waitForEvent('filechooser')`；后者在本机 Edge 无头模式下出现过间歇性超时。关闭上下文前处理掉已打开的 chooser，避免残留系统文件对话框干扰下一次测试。

## 预览可靠性、抽帧与兼容（2026-12-17 增量）

- 结果页默认只显示按真实比例完整呈现的封面（`object-fit: contain`，用 `coverWidth / coverHeight` 设 `aspect-ratio`）和「试看动态画面」按钮；未点击前不创建视频 Blob URL、不自动播放、不预先解码。点击后 Apple 播放 `res.movBytes`（`video/quicktime`），Android 播放 `res.mp4Bytes`（`video/mp4`）；绝不能把 Android 拼接后的 `res.motionBytes` / `MP.jpg` 整个当 MP4 播放。
- 退出试看、再转一个、换文件、`cleanupFile()`、`pagehide` 都必须暂停视频、移除 `src` 与 `poster`、调用 `load()` 清空解码资源并 `URL.revokeObjectURL()`；一次只保留一个预览播放器。
- 不要只用 `error` 事件判断预览失败：没有 HEVC 解码器的 Chromium 解析元数据后会给出 `readyState=4`、`videoWidth=0`、`videoHeight=0` 且不触发 `error`（2026-12-17 Edge headless 实测）。在 `loadeddata` / `canplay` / `canplaythrough` 检查 0×0，再加 7 秒 watchdog 检查 `readyState < 2 || !videoWidth || !videoHeight`；失败时调用统一回退：保留封面、隐藏预览框、撤销 URL、显示“当前浏览器无法预览这段视频的编码，但文件已经生成……”提示，不能显示空黑框或报成转换失败。
- 抽帧等待真实帧：在设置 `currentTime` **之前**注册 `requestVideoFrameCallback()`，检查 `metadata.mediaTime` 与目标时间在容差内（当前 0.25s）；不匹配就继续等下一帧，超时抛错并有限重试（2 次），不能把固定 160ms 超时当作帧已就绪。无 rVFC 的浏览器用 `seeked` + `readyState >= 2` + 双 RAF 回退；仍有空帧时重试一次，再失败就切 FFmpeg.wasm 抽帧。清晰度评分只在低分辨率缩略图上做，全分辨率封面只绘制一次并导出 JPEG。
- 诊断只在 localhost / `127.0.0.1` / `?debug=1` 记录到 `window.__lpDiag`，字段仅限编码、容器、尺寸、旋转、fps、VFR、音频、文件大小、seek 时间、引擎和失败项；不记录文件名、路径、EXIF、GPS、视频内容，不上传，不在生产界面显示技术日志。
- 改 XMP 前先生成 before/after，用至少两个独立读取器（本轮 ExifTool 13.61 + Pillow 13.0 + 自定义 XML）比较；没有实际 padding 字节时不要写 `Item:Padding="0"`。Motion Photo 的 MP4 必须紧贴 JPEG EOI 且位于文件末尾；验证 `JPEG 字节数 + Directory Length === 文件长度`，再对比尾部视频 SHA-256 未变。
- 改动画/排版后做 before/after 截图时，用 `git archive <基线提交> web` 解到临时目录并另起端口提供“before”，再截当前工作区“after”；同时核对 1440 / 390 / 320 三个宽度的无横向溢出与关键容器左右边缘 0px 差。`tests/` 下的测试样本、脚本与截图被 `.gitignore` 忽略，不提交到公开仓库。

## 页面壳对齐、iPhone 路径与专业相机样本（2026-12-17 增量）

- 页面级容器不只有 `.workbench` / `.author-sponsor` / `.info`：固定导航 `.nav-inner`、首屏 `.hero` 和页脚 `.footer-inner` 也必须共用 `--content-max` 与 `--content-gutter`，否则改主内容最大宽度后会出现“导航比内容宽、页脚比内容窄”的回归。改动后同时在 1440 / 900 / 390 / 320 及滚动后测量所有页面壳容器的 `left/right/width` 与 `scrollWidth`，并检查共享 `styles.css` 的原理页 / 海报页。
- iPhone 零安装网页无法直接写「照片」App；此前真机已确认系统分享 JPG+MOV 两项会被拆开，所以在拿到真机证明前不要改回两项分享或切到 `.livp`。保留 `.pvt.zip` 单文件路径，按钮文案要明确带 `.pvt.zip`，指引以「文件 App 解压 → 点开 `.pvt` → 顶部名称 / 更多菜单存储到照片」为主，只显示文件夹时再长按共享，Mac 导入作兜底。（2026-12-17 晚按用户要求把两项分享提为 iPhone 主按钮，见文末「直存提为主按钮」增量。）
- 专业相机 XAVC（如 C0141.MP4：4K 59.94fps HEVC Rext 10-bit 4:2:2 + PCM `twos`）能走 Apple 流拷贝不代表 Android 或 iPhone 相册兼容：Android Manifest 只写 AAC，必须拒绝并给出“转 AAC 或改用 Apple”的行动提示，不能悄悄转码；`targetSupport` 通过也不代表 iPhone GPU/解码器能播放 4:2:2 10-bit 或 PCM，报告时必须分开写“封装生成成功”“文件结构校验通过”“真机相册兼容未验证”。4K 60p HEVC 4:2:2 在 Edge headless 无原生解码时会走 FFmpeg.wasm 回退，抽 6 张封面实测 55–73 秒，属性能限制，不能写成“抽帧失败”。

## 自适应深色模式、头像保护与极简首页（2026-12-17 增量）

- iOS 27.3 / Safari 27.3 的 Adaptive Dark Mode 会把没有 `color-scheme: light dark` 声明的浅色网站自动变暗；对位图会按像素直方图反转简单黑白 logo，白底黑图案头像因此变成黑底白图案。WebKit 明确 JavaScript 读取不到变换后的颜色、也无法检测是否开启，不要用 JS 探测或全局 `filter` 对冲。按元素给头像、二维码等图片加 `color-scheme: light only`（Safari 27.3 beta 2+ 支持 `only` 关键字）可只豁免该图片、保留页面其余部分的自动深色；不要给包含文字的父容器加 `light only`，否则文字不参与适配会低对比。
- 首页首屏只留动作与必要格式：删除“默认按当前设备选”等解释性小字；正常状态不显示格式说明，只有 `targetSupport()` 判定不兼容时才取消 `#targetNote` 的 `hidden` 并显示警告；上传区合并成一行格式 / 多选 / 不上传；作者赞赏区只留头像、名字、个人主页和二维码，不放营销句。
- 删除 HTML 中的文案块后要同步清理对应 CSS 和移动端覆盖规则；改完用 Playwright 检查 `targetHint`、`targetNote.hidden`、`supportCopy` 等状态与 1440 / 390 / 320 的无溢出、对齐，不能只看截图。
- 纯网页无法直接写 iPhone「照片」是 iOS 沙盒边界，不是首页或转换 Bug；只有原生 App 通过 PhotoKit 创建配对资源才能一键入相册，不要把 UA 模拟或分享面板桩写成真机直存。
- 顶部导航是页面级导航：所有页面统一 `工具 / 原理 / 赞赏 / GitHub` 四个入口，当前页只用 `aria-current="page"` 做浅蓝底高亮。`赞赏` 是动作入口（首页跳到 `#support`，原理页 / 海报页打开二维码弹窗），不加选中底色或描边；首页不再把 `工具` 写成 `怎么用`，避免切回工具时标签变化。修改导航时同时核对首页、`paper.html`、`poster.html` 三处并加 `styles.css` 的 `aria-current` 规则。
## 首页极简、作者赞赏区与海报重绘（2026-12-17 增量）

- 首页从上到下只留：标题 → 平台选择 → 作者赞赏区 → 上传框 → 一行卖点 → 页脚；作者赞赏区必须在平台选择之后、上传框之前，且全站只保留一个 `.author-sponsor`，不要在其他页面或页脚重复放二维码。小高度手机（`max-width:640px` 且 `max-height:640px`）单独压缩标题、间距、头像和二维码，并隐藏上传图标，保证 320×568 首屏能同时看到二维码与「选择视频」按钮。
- 隐私文案不要用「不上传」「可多选 · 不上传」这类缩写，统一写「视频文件只在浏览器本地处理，不上传到转换服务器」；「免费 / 免登录 / 无广告 / 本地处理」四条卖点必须逐条能成立，页面仍会从本站加载静态资源与转换引擎，不能写成完全没有网络请求。
- 全站公开资源禁止出现邮箱地址或邮件链接：每次改动后对 `README.md`、`CHANGELOG.md`、`docs/`、`web/`、`.github/` 扫描邮箱与 `href` 邮件协议；历史文件用「当时提供过……后续已移除」说明，不重写 Git 历史。
- 原理页保留摘要和 10 节目录不动，只补小节与内容；新增小节用 `h3`，不把目录搞乱。必须明确区分四层结果：文件生成成功 / 浏览器下载成功 / iOS Photos 识别为 Live Photo / 相册实际播放动态效果；没有真机就只写前两层已验证。
- 海报不要用胶囊标签、圆角白卡、渐变、装饰圆环和电商营销话术；用衬线大标题、细线分隔、留白和纯文字层级。文案写完整句子，不写「视频不用上传」这类缩写；iPhone 与 Android 的格式和验证状态分开写。里程碑海报只用真实 API 或同源快照数字，读取失败时不显示任何统计数字。
- 首屏和原理页不要引入 `fadeUp` / `revealClip` / `stageIn` / `paperRise` 一类入场动画；需要动效时只做用户触发的轻量 opacity/transform，并保留 `prefers-reduced-motion`。
- 非选片阶段 `#support` 位于隐藏的 pick stage，导航「赞赏」必须拦截点击并直接打开二维码弹窗，不能让 `scrollIntoView` 滚到隐藏节点；首页选片阶段才走 `#support` 锚点滚动。
- 改完首页结构后检查 `.nav-inner` / `.hero` / `.workbench` / `.footer-inner` 左右边缘一致；用 Playwright 量 `.target-bar`、`.author-sponsor`、`.drop` 的坐标顺序，不要只看截图。
## 首页标题、使用说明与动效微调（2026-12-17 增量）

- 首页首屏标题只留「视频转实况照片」七个字的大号衬线标题，不放「把一段视频，变成手机里的动态照片」这类谁都知道的解释句；桌面 `clamp(44px,5.6vw,76px)`、≤640px `clamp(38px,10.5vw,48px)`、小高度手机 36px，320 宽度必须保持单行不溢出。海报里出现同一句也要同步删掉。
- 「怎么用」要像三步说明一样短：点「选择视频」→ 自动留 3 秒、挑封面并转换 → 按结果页提示保存。放在 `.workbench` 外、卖点行之前，页脚「使用说明」指向它；不要放回只存在于 pick 阶段的隐藏节点，否则在结果阶段点页脚链接没有反应。
- 「实况照片」的下划线用 `::after` 伪元素 + `scaleX` 画入和渐变 `background-position` 扫光；下划线本身不占布局高度。任何入场动效只改 transform / opacity，避免滚动定位和 CLS；改完检查 `getComputedStyle(el,'::after').animationName` 与 `prefers-reduced-motion` 下的最终可见状态。
- 写 Playwright 动效断言时，hover 后要等过渡完成（约 250–350ms）再读计算样式，否则读到的是过渡起点的单位矩阵；`<input type="file" hidden>` 不可见不算按钮不可见，要检查 `.drop-btn`。
- 手机视口模拟（iPhone UA 390×844、Android UA 320×568）可以验证布局、按钮顺序、下载文件名和转换不报错，但不能写成真机已验证；Safari「照片」导入、动态播放、深色头像与品牌相册识别要继续明确标为未验证。

## 里程碑快照、匿名限流与缓存（2026-12-17 增量）

- GitHub 匿名 REST API 限额是每小时 60 次/IP，HTTP 403 常是出口 IP 额度耗尽，不代表仓库数据不存在。前端降级文案不要拼原始状态码，也不要把「实时接口不可用」当报错展示；稳定做法是实时接口失败后中性说明已显示「部署时保存的 GitHub 公开快照」并附读取时间、最近推送时间与真实数字；双源都失败才进入错误态、禁用下载、不显示任何统计数字。
- 没有后端时，公开快照应在部署阶段用 `GITHUB_TOKEN` / `gh api` 在 upload Pages 产物前重新生成，再配合 `schedule` 定时部署保持时效；不要手写统计数字。GitHub Actions 的 job 级 `permissions` 会覆盖顶层 `permissions`，读取仓库 API 前要在 job 权限里保留 `contents: read`。
- 实时 API 尽量加短 TTL 的本机缓存（`localStorage`），减少同一浏览器刷新消耗匿名额度；手动「刷新数据」必须绕过缓存强制请求；缓存要保存 `savedAt` 与格式化后的字段，恢复时用保存时间而不是当前时间显示读取时间，避免把旧数据伪装成刚读取。
- 修改 `web/js/poster.js`、`web/poster.html`、`web/data/milestone.json` 等外壳资源后必须同步提升 `web/sw.js` 的 `CACHE_VERSION`（并同步 `web/paper.html` 版本号），否则已安装旧 Service Worker 的用户会继续使用缓存中的旧脚本和旧快照，线上修复看起来无效。
- 回归测试用 Playwright `page.route('https://api.github.com/**')` 分别模拟 200、403、快照 500：断言回退状态不含 HTTP 状态码与「不可用」、下载按钮可用；断言实时成功后重载命中本地缓存且 API 调用次数仍为 1；断言双源失败禁用下载且无统计数字。

## 标题曲线、隐私弹窗与两项分享实验入口（2026-12-17 增量）

- 标题下划线改曲线用内联 SVG：`<path pathLength="1">` + `stroke-dasharray: 1 1` + `stroke-dashoffset` 1→0；`curveDraw` 的 0% 关键帧要同时给 `opacity: 0`，否则圆头线帽会在起点先画出一个点；动画包在 `@media (prefers-reduced-motion: no-preference)` 里，基础样式写最终状态。曲线用 `width: 100%; height: auto` 靠 viewBox 比例随字号缩放，`bottom` 要落到字脚以下（实测 `-0.07em` 会压住字脚，`-0.2em` 合适）；不要用 `preserveAspectRatio="none"` + `vector-effect: non-scaling-stroke`，会和 `pathLength` 的虚线计算打架。
- 折叠块改成 `<dialog>` 弹窗时，要一起改：触发元素（`<button data-open-privacy>`）、滚动锁（`html:has(dialog[open]) { overflow: hidden }`）、`close` 事件里把焦点还给触发按钮、旧锚点（`#privacy` / `?to=privacy` 改为打开弹窗）、别处引用旧位置的文案（如错误提示里的「下方『隐私与设置』」）和其他会因弹窗打开而需要让路的逻辑（赞赏轻提示的阻塞判断）。
- iPhone 两项分享（JPG + MOV）：第三方站点称分享面板的「存储 2 个项目」会被相册配成实况照片，但项目内真机记录是两项被拆开。在拿到真机结果前只做次级入口，主路径仍是 `.pvt.zip`；提示必须在 `share()` 之前同步写好（面板打开后页面进后台），用 `resultShareBusy` 锁防重复点击，`canShare` 不支持或分享抛错时回退下载 `.pvt.zip`，取消只提示。（2026-12-17 晚改为主按钮，见文末增量。）
- 改文案后查字体子集覆盖：用 fontTools 读 `assets/fonts/*.woff2` 的 cmap 与页面文字求差集；`getBestCmap()` 返回的是码点整数，比较前要 `chr()`，否则会把所有字都判成缺字。缺字时优先换成已收录的同义字，不要等重新裁剪。这次「匿」「达」「律」三个字在海报页和原理页里是实际渲染文字。
- 写 Playwright 断言时，`page.goto` 到只差 hash 的 URL 属于同文档导航，前一个页面打开的弹窗会带到新 URL 上；需要重新加载时换新上下文。
- G: 盘上的仓库文件用 Edit / Write 工具会报 `I/O error`（重解析点），改文件用 Python 脚本做整段精确替换：每段原文必须恰好出现一次，否则整份文件跳过并报告，避免半改状态。
- 只改 hash 的跳转（`page.goto` 同文档导航、在首页把地址改成 `#privacy`）不会触发页面重新加载，启动阶段处理旧锚点的代码不会重跑；hash 深链要额外挂 `hashchange` 监听，打开后用 `history.replaceState` 清掉 hash（`replaceState` 不会再触发 `hashchange`，不会成环）。改 `app.js` 这类外壳资源后同样要提升 `CACHE_VERSION`。

## 直存提为主按钮、渐细笔触曲线与旧窗口排查（2026-12-17 晚增量）

- iPhone 两项分享（JPG + MOV）能不能提为主路径，先查「配对元数据是不是当时就有」：`git log -S"ContentIdentifier" -- web/js` 显示封面 MakerNote 0x0011 与 MOV `ContentIdentifier` / `still-image-time` 自初始提交就在，所以「真机拆开」不是元数据缺失造成的，更可能是入口问题：内置浏览器没有分享面板、两项分开保存、或面板里只存了其中一项。多个来源都强调「必须在同一次保存动作里导入两项」。能力探测用两个 1 字节占位文件问 `navigator.canShare`，不碰真实结果；不支持时主按钮回到 `.pvt.zip`，不隐藏功能。
- 微信等 App 内置浏览器（`MicroMessenger`、`QQ/`、`Weibo`、`BytedanceWebview`、`GSA/` 等）常常没有系统分享面板，用户会看到「保存失败」或被拆成两个文件。命中内置浏览器 UA 且不支持两项分享时，直接给一句「点右上角『⋯』→ 在浏览器打开，再用 Safari 打开本页」，比在结果页堆免责说明有用。
- 收尖的笔触不能靠 `stroke-width` 做：用闭合月牙路径填充 + `<mask>` 里的粗描边路径做 `stroke-dashoffset` 描线。遮罩描边的圆头在起点只会盖到厚度为 0 的笔尖，所以不需要再用 `opacity: 0` 藏起笔；两端都收尖时遮罩圆头也不会露出。
- 页面标题改过之后，用户看到的旧窗口标题来自没重新加载的旧标签页或早期安装的桌面应用：先 `git log -S"旧标题" -- web` 确认旧标题存在过，再 `Get-Process | Where-Object MainWindowTitle` 列当前窗口；本机没有该窗口时不要猜它是什么，直接说没找到并给出关闭办法。转换进行中页面会挂 `beforeunload` 守卫（`state.converting || state.batchRunning` 时弹离开确认），这是「标签页关不掉」的常见原因，不是 Bug。
- 宣传口径按用户拍板统一为「真无损」，同时必须在原理页和隐私海报中明确写清边界：仅指音频与视频压缩码流不重新编码，容器、元数据与封面 JPEG 会重新生成。

## 去掉封面挑选与起点滑块、原理页过场、字体预加载（2026-12-17 晚增量）

- 用户嫌「从哪里开始」滑块多余、时间轴已能选起点时，删滑块要连着删：`el` 里的节点引用、`enterTrim` 的初始化、`onWindowChanged` 的 `startOut` 同步、`durRange` 的 change 回调、时间轴 click 里的回写。删完用 `Select-String` 扫 `startRange|startOut|stripCover|coverList|coverHero|coverHint`，残留引用会在 `cleanupFile()` 里抛 TypeError。
- 去掉封面挑选引擎不是只删 UI：`probeWindow()` 的打分（`scorePixels` / `scoreCanvas` / `best`）是 `probeCoverCandidates()` 的核心，批量 `convertOneForBatch()` 也在跑。删掉打分后 `probeWindow` 仍然要给时间轴抽帧，所以保留 `grabCanvas` + `tinyMean` 判空 + `recover` 重抓，只是不再返回 `best`；`ffmpegThumbs` 同步去掉 `getImageData`。
- 封面改成「片段中间那一帧」后，`startConvert()` 用 `clip.keyStart + clip.length / 2`，转换结果里的 `stillTime` 应该等于片段时长的一半；用 `__lpDiag.conversions[].stillTime` 和 `outDuration` 对一下就知道有没有取错。
- 原理页的过场不要动章节自身的盒子：目录点击定位用的是 `section.getBoundingClientRect()`，动画期间位移会让定位偏。改成 `section > *` 做 opacity + translateY，章节盒子不动；进入阈值用 `rootMargin: '0px 0px -16% 0px'`，再挂一个全视口 observer 在章节完全离开视口时移除 `.in`，往返滚动都能看到过渡。子元素错峰用 `--reveal-delay` 自定义属性，不要写死在内联 style 里。
- 中文标题「先细后粗」的闪烁几乎都是 `font-display: swap` 加没 preload 中文字体：页面只 preload 了拉丁字体，中文字体要等 CSS 解析完、文本排版时才发起请求，首屏先用系统宋体。修法是四款字体全部 `<link rel="preload" as="font" crossorigin>` + `font-display: block`。验证方法：CDP `Network.setCacheDisabled` + `emulateNetworkConditions` 限速，`CSS.getPlatformFontsForNode` 读标题实际用的字体（要先 `DOM.enable` 再 `CSS.enable`）。
- 用 Playwright 测「点时间轴改起点」时，样本时长必须大于默认片段长度（3 秒），否则 `maxStart = duration - length = 0`，点了也不会动，测试会假失败。10 秒样本点 70% 处会得到「已对齐到关键帧：从 5.00 秒开始」。
- 时间轴是抽一帧画一帧，`.timeline.has-thumbs` 在第一帧就加上了，要等图片数量稳定后再断言帧数；直接 `waitForSelector('.timeline.has-thumbs')` 会数到 1–2 帧。
- 改完文案一定重跑字体子集核对：原理页新增的「预热解码器」「合计」「铺满」这类词里的字不一定在 woff2 子集里，缺字会回退到系统字体，视觉上就是「字体不统一」。

## 错误码、诊断信息与 v0.3.0 规范（2026-12-18 增量）

- 对外版本号统一采用语义化格式（如 `v0.3.0`），同步保持 `web/js/app.js` 的 `APP_VERSION`、`web/sw.js` 的 `CACHE_VERSION`（`livephoto-shell-v0.3.0-2-20261218`）与 `web/paper.html` 说明一致。
- 诊断信息复制（`buildDiagnostics()`）只记录错误码、阶段、应用版本、目标格式、文件类型/扩展名/大小、视频参数、UA 与缓存状态，严禁包含文件名、路径或文件内容。
- 系统分享优先携带 `assets/share-card.png`（`livephoto-share-card.png`），不支持带文件时自动降级为纯文本分享或剪贴板复制。
