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
- Android 路径只接受 H.264 / HEVC + AAC；不兼容时直接拒绝，不偷偷转码。Android 动态照片是实验支持。
- 所有站点路径相对 `web/` 根写，确保 GitHub Pages 的 `/livephoto/` 子路径可用；Service Worker 只拦截同源 GET。

## 界面与交互

- 主工具页不做第三方请求；需要外部公开数据的页面（如海报素材页）在页面和隐私说明里写明请求对象和失败回退方式，且不携带用户数据。
- 首页作者赞赏区放在主工作区下方、页脚上方，直接展示真实赞赏码缩略图，旁边放真实头像、`sysyqy` 与个人主页入口；不增量营销文案，不把二维码藏进弹窗。点二维码才打开 `#qrDialog` 大图；导航与首页页脚「赞赏」指向 `#support`，不要绑定成弹窗。
- 转换成功后的赞赏提示必须留在正常文档流（`position: relative`，宽度对齐工作区），不能再用 `position: fixed` 盖住保存按钮；每个会话最多一次，可关闭、不抢焦点。`.author-sponsor` 用 `max-width: 968px; padding: 0 24px` 才能和 920px 主工作区对齐。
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

- 修改任意被 `web/sw.js` 预缓存的静态资源、字体子集或预缓存列表后，提升 `CACHE_VERSION`（当前 `livephoto-shell-v6-20261217`，预缓存 38 项）；修改 ffmpeg 引擎文件才提升 `ENGINE_CACHE`（当前 `livephoto-engine-v2`）。不要预缓存 31 MB 的 `ffmpeg-core.wasm`。
- 查询 Cache Storage 状态时先用 `caches.has()`，避免创建空缓存。
- 改页面文案后重跑字体子集脚本，覆盖新增的 HTML / CSS / JS 文件；新字缺字会回退系统字体。
- 提交前检查 `git status`、`git diff`、`git diff --check` 和隐私扫描；只暂存明确改动的文件，不用 `git add -A`，不强推、不改提交历史。提交信息用中性的 `feat:` / `fix:` / `chore:`，不写 AI 工具名或 `Co-Authored-By`。
- 部署后核对 GitHub Actions 最新运行、线上资源与本地一致，再更新 `PROGRESS.md`（本地忽略文件，不提交）。
- Playwright 等待原生 `filechooser` 时，先注册 `page.once('filechooser', ...)` 并用返回的 Promise 等键盘操作完成，不要在按键前一刻才调用 `page.waitForEvent('filechooser')`；后者在本机 Edge 无头模式下出现过间歇性超时。关闭上下文前处理掉已打开的 chooser，避免残留系统文件对话框干扰下一次测试。