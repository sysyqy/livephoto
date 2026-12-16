# LivePhoto · 视频无损转实况照片

**免费 · 免登录 · 不上传 · 不重新编码 · 无水印 · 支持批量 · 不用装 App**

把 MP4 / MOV 视频拖进浏览器，自动截取 4 秒、挑最清楚的封面，直接生成 iPhone「照片」App 认得的实况照片（Live Photo）。觉得好用就分享给朋友，不用注册，打开网页就能用。

在线使用：<https://sysyqy.github.io/livephoto/>
技术论文与原理：<https://sysyqy.github.io/livephoto/paper.html>

> English: A free, browser-based lossless video-to-Live-Photo converter for MP4/MOV files. It remuxes the original video and audio streams into a QuickTime container without re-encoding, preserves capture time, GPS, audio, codec and color space, auto-picks the sharpest cover frame, supports batch conversion, and runs entirely on your device with no login, no upload, no analytics, and no watermark.

![LivePhoto 视频无损转实况照片](web/assets/og-cover.png)

## 为什么做这个

手机想存实况照片，绕不开几个麻烦：App Store 里的工具大多要付费或订阅，导出带水印、限制次数，还得先装 App；在线网站要先把视频传到别人服务器，排队、看广告，转完画质还被重新压了一遍；自己用 ffmpeg 改文件，要懂容器、配对 UUID、EXIF 和 `still-image-time`，一般人根本折腾不来。

LivePhoto 把这些活放进浏览器里干完了：

| 常见做法 | 麻烦在哪 | LivePhoto 怎么做 |
| --- | --- | --- |
| App Store 转换 App | 收费、订阅、内购、水印、导出限制，还得装 App；开发者还要交 99 美元年费 | 网页打开就用，免费、无水印、不限次数，不用装 App |
| 在线转换网站 | 视频要先上传到服务器，隐私没法保证，很多会重新编码导致画质变差 | 全程在浏览器内存里处理，不上传；只换容器不重新编码 |
| 手动改文件 | 要会 ffmpeg，手写配对 UUID、EXIF 时间/GPS 和元数据轨 | 拖进视频自动完成，转完逐项自检 |
| 单张慢慢处理 | 一次只能弄一个，重复点 | 支持一次多选批量转换，转好一个下载一个 |

## 功能特点

- **真无损，不是高码率重压。** 视频轨和音频轨用 `-c copy` 原样搬进 MOV，转换后分别计算 SHA-256 与源片段逐字节比对；自检按源文件实际带有的信息生成 3 到 8 项（配对编号、关键帧标记、编码、视频/音频哈希、位置、EXIF GPS、拍摄时间），有没通过的项目会在结果页直接摊开标出。编码格式、声音、色彩空间跟着源文件走，不重新编码。
- **拍摄信息保留。** 拍摄时间、GPS 位置、厂商和机型写进 MOV；封面 JPEG 写入相同的拍摄时间、GPS 和配对编号。源文件没写厂商机型时回退 Apple / iPhone；拍摄时间和 GPS 没有就不写，不伪造。
- **自动挑最清楚的封面。** 在片段里均匀取帧，用梯度清晰度加曝光评分挑最高分，再回源视频抽全分辨率封面；也可以手动点选任意一帧。
- **批量转换。** 一次可以选多个视频，每个按 4 秒自动挑封面处理，转好一个就能下载一个 `.pvt.zip`；不支持的文件单独提示原因，不影响其他项。
- **不用登录、没有账号。** 打开网页，选视频，完成。
- **不上传、不接统计。** 没有后端、没有统计脚本、没有第三方字体或脚本 CDN；工具本身不收集也不发送任何使用数据。
- **下载不绕弯。** 桌面浏览器转完自动下载 `.pvt.zip`；手机点一下「下载实况照片」。
- **处理引擎可缓存、可清除。** 首次转换下载约 31 MB 引擎，之后从本机缓存读取，不再重复下载；隐私说明里有清除按钮。
- **快。** 封面抽到第一帧就先放大显示，挑完封面直接进入转换，不等全部缩略图和时间轴。
- **开源。** MIT 许可证，页面和转换代码全部公开。

## 怎么用（三步）

1. **选视频。** 打开 [在线工具](https://sysyqy.github.io/livephoto/)，把 MP4 / MOV 拖进去，手机上点一下从相册选，可一次选多个。
2. **自动转。** 电脑和手机都是选完自动截 4 秒、自动挑封面并直接开始转换；想改片段（0.5 到 4.9 秒）或换封面，点结果页的「改片段」。第一次转换会下载约 31 MB 处理引擎，之后存在本机。
3. **存进相册（iPhone）。** 点「下载实况照片」→ 打开「文件」App 的「下载」→ 点一下 ZIP 解压出 `.pvt` → 点开 `.pvt`，再点顶部文件名，选「存储到照片」。不会新建相册，照片在照片 App 的「最近项目」（有的版本显示「最近保存」）里，长按会动。Mac 解压后双击 `.pvt` 即可导入。

> 不要把 JPG 和 MOV 用分享面板分开存，系统只会存成一张照片和一段视频。iPhone 网页没有直接写相册的权限，最后几步需要自己点。

## 它怎么做到无损

实况照片并没有要求一种特殊的新编码：只要一个 QuickTime MOV、一张同名 JPEG、相同的配对 UUID，以及告诉系统封面停在哪一秒的 `still-image-time` 轨道，再放进一个 `.pvt` 包，相册就会把它当实况照片。

1. **流拷贝进 MOV。** 用 ffmpeg.wasm 的 `-c copy` 把选中的片段搬进 MOV，不经过解码和编码器；剪切点吸附到关键帧，所以不重新编码也能切。
2. **写实况字段。** 直接改 MP4 盒子结构：修改 `mvhd` 拍摄时间，写入 `com.apple.quicktime.content.identifier` 和 ISO 6709 位置，追加一条 `still-image-time` 元数据轨。
3. **生成封面与 EXIF。** 按清晰度和曝光评分挑帧，抽全分辨率 JPEG，写入 `DateTimeOriginal`、时区、GPS 和 Apple MakerNote 配对编号。
4. **自检与打包。** 校验配对编号、关键帧标记、编码、视频/音频 SHA-256、位置与时间，最后打成不压缩的 `.pvt.zip`（内含 `LivePhoto_xxx.pvt/` 文件夹和 `metadata.plist`）。

更完整的格式字段、评分公式、性能实测和隐私边界写在 [技术论文](https://sysyqy.github.io/livephoto/paper.html) 里。

## 常见问题

**真的完全免费吗？**
是。没有广告、没有会员、没有登录、没有水印、没有次数限制，源码采用 MIT 许可证。

**「无损」到底指什么？**
视频压缩码流和音频压缩码流一个字节都不动，转换后拿 SHA-256 与源视频片段比对。MOV 容器、元数据、索引和封面 JPEG 是新写的，不属于码流。源视频是 HDR / 10-bit 时，MOV 里的画面和色彩信息原样保留，封面这一帧是 SDR JPEG。

**视频会被上传吗？在哪里处理？**
不上传。所有解析、封装、抽帧、写元数据、哈希比对和打包都在浏览器的内存里完成，关掉页面就没了。页面只向本站请求字体文件（约 600 KB）和首次转换时的 ffmpeg 引擎（约 31 MB）。网站托管在 GitHub Pages，访问日志由 GitHub 按其常规规则记录。

**要登录或注册吗？**
不用，打开就能用。

**支持哪些视频格式？**
H.264 和 HEVC 编码的 MP4、MOV（`.m4v` 也可以试）。WebM、VP9、AV1、ProRes 装不进 QuickTime 容器，页面会直接说转不了，不会偷偷转码。文件超过 2 GB 会被拒绝，长视频建议先裁短。

**能批量转换吗？**
能。一次选多个视频就进入批量模式，每个按默认 4 秒自动挑封面、自动转换，完成后逐项下载 `.pvt.zip`。想自己挑片段或封面，一次只选一个视频。

**为什么不做 App、不上 App Store？**
浏览器现在能直接在本地完成整套无损管线，不用安装，也不用支付每年 99 美元的 Apple 开发者费用，这样工具才能一直免费。唯一没办法绕过的是 iOS 的相册导入限制：网页不能直接往「照片」App 写实况照片，最后一步要在「文件」App 里解压 `.pvt` 再选「存储到照片」。

**封面挑了哪一帧？能自己换吗？**
自动挑清晰度最高、曝光正常的一帧。电脑上取 6 帧、手机上取 4 帧参与评分；抽到第一帧就先放大预览，全部抽完后自动选最高分的一帧，并直接进入转换。自动流程里页面不会停下来等点选；想换封面或改片段，点结果页的「改片段」回到截取页，点下方小图可以换帧，拖动时长、起点滑块会停在手动模式。

**为什么照片存进去没有新建相册？**
系统把实况照片当成普通照片存进图库，不会新建相册或文件夹。打开照片 App 的「最近项目」就能看到。

**能不能设置成锁屏动态壁纸？**
不保证。真机拍的原片带有运动传感器数据和 vitality 评分，这里不伪造，所以它适合作为相册里的实况照片使用。

## 隐私说明

- 没有账号、没有后端、没有上传接口、没有统计脚本、没有广告，也不会上传你的视频。
- 不读取你相册、文件或通讯录里的其他内容，只处理你主动选中的视频。
- 视频全程停留在浏览器内存里，关掉页面即销毁，服务器上没有副本。
- 只从本站加载自托管字体与 ffmpeg 引擎，没有第三方字体或脚本 CDN；引擎缓存在浏览器 Cache Storage 中，可在页面「隐私说明」里一键清除。
- 页面托管在 GitHub Pages，访问日志由 GitHub 按其常规规则记录；工具本身不接统计，不收集也不发送使用数据。
- 无痕窗口或禁用缓存的浏览器不会保存引擎，但转换照常可用。

## 本地运行

纯静态站点，没有构建步骤：

```bash
git clone https://github.com/sysyqy/livephoto.git
cd livephoto/web
python -m http.server 8000
```

打开 <http://localhost:8000>。不要直接双击 `index.html`，ES module 和 worker 在 `file://` 下不工作。页面文字改过之后需要重新裁剪字体子集，避免新字回退到系统字体。

## 目录

```text
web/
  index.html            首页（工具页面）
  paper.html            技术论文 / 原理说明
  styles.css            全站样式
  paper.css             论文页样式
  robots.txt            robots.txt
  sitemap.xml           sitemap.xml
  llms.txt              给 AI 搜索与摘要用的站点说明
  js/
    app.js              首页状态、抽帧调度、批量与交互
    paper.js            论文页目录高亮、阅读进度、入场动画
    share.js            系统分享 / 复制链接
    pipeline.js         无损转换主管线
    mp4.js              MP4/MOV 盒子解析、关键帧、实况字段注入
    exif.js             封面 JPEG 的 EXIF / GPS / Apple MakerNote
    cover.js            抽帧与清晰度评分
    ffmpeg.js           ffmpeg.wasm 加载、调用与缓存
    zip.js              不压缩 ZIP 打包
  assets/favicon.svg    站点图标
  assets/og-cover.png   分享封面图
  assets/fonts/         四款自托管字体的 woff2 子集与 fonts.css
  vendor/ffmpeg/        ffmpeg.wasm 单线程引擎
```

## 已知情况

- 桌面 Edge / Chromium 跑过完整流程：H.264、HEVC、超长视频截取、WebM 拒绝、多选批量、引擎缓存与清除、`.pvt.zip` 结构与自检（按源文件字段最多 8 项）。
- 10-bit HDR HEVC 样片（yuv420p10le、bt2020 / PQ）实测：输出 MOV 保持 Main 10、bt2020nc / smpte2084 与源片段一致，码流校验通过；封面这一帧是 SDR JPEG。
- 首页全站已改为蓝色主题（浅蓝底 `#F2F5FA`、主色 `#2563D9`），论文页、favicon 与分享图同步；工作台默认「选视频 → 自动转换 → 保存」，布局在多视口下无横向溢出。
- 顶部导航比工作台宽一圈，往下滑时高度变扁、左右同时向内收窄到与工作台完全同宽；导航背景和模糊保持恒定，只过渡几何尺寸，阈值带滞回，不闪白也不把正文顶来顶去。页面打开默认回到顶部，旧 `#howto` 之类地址不会自动往下跳。
- iPhone 流程用模拟的 iPhone UA 验证过：选完自动转换、改片段、4 帧封面、三步保存指引、点按钮下载 `.pvt.zip`。
- 真 iPhone 上还没复测：`.pvt` 在「文件」App 里解压后「存储到照片」的完整路径，以及真机 Safari 的抽帧速度。本地性能数据来自 1920×1080 H.264 样片 + 模拟 iPhone 视口，真机表现以实际设备为准。

## 支持与署名

设计与开发：sysyqy · <https://github.com/sysyqy>

页面底部的赞赏区目前是预留位（赞赏码还没放上来）；放上微信赞赏码后可以用微信扫码随意赞赏（金额随意，不影响任何功能）。不想赞赏也没关系，把链接分享给需要的人就是最好的支持。

## License

MIT