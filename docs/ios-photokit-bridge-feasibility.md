# iOS PhotoKit 保存桥接可行性报告

日期：2026-12-17
范围：只评估“网页继续负责转换，极薄 iOS 原生端只负责把配对照片 + 视频写入系统相册”的可行性。当前不开发完整 App，不修改现有网页主流程。

## 结论

1. iOS Safari 普通网页和 PWA 没有向「照片」App 直接创建 Live Photo 的 Web API。网页只能把 JPG、MOV 或 `.pvt.zip` 交给系统分享面板或下载到「文件」App，不能保证系统把它识别为 Live Photo。
2. PhotoKit 提供了创建 Live Photo 资源组的官方接口：`PHAssetCreationRequest` 可以把一张静态图和一段配对视频作为 `.photo` 与 `.pairedVideo` 两个资源写入同一个 `PHAsset`。因此，原生保存桥接在技术上可行。
3. 最小可行范围是“转换留在网页，原生只收最终配对文件并保存”。需要决定接收方式：Share Extension 接收 `.pvt.zip`，或 WKWebView 包装网页并注入原生保存接口。两种方案都要申请照片库写入权限，也都需要真机验证。
4. 在没有 iPhone 真机测试前，不能把这条路径写成“已完成一键保存”，也不能承诺所有 iOS 版本和相册场景都能识别并播放动态效果。

## 官方依据

- Apple 文档《Capturing and saving Live Photos》：https://developer.apple.com/documentation/avfoundation/capturing-and-saving-live-photos
  - Live Photo 由一张主静态图和一段配对影片（paired video）组成。
  - 保存示例使用 `PHAssetCreationRequest.forAsset()` 创建请求，先调用 `requestAuthorization` 请求相册权限，再分别以 `.photo` 和 `.pairedVideo` 添加两个资源，并设置 `PHAssetResourceCreationOptions.shouldMoveFile = true` 让系统移动文件而不是复制。
- `PHAssetCreationRequest`：https://developer.apple.com/documentation/photokit/phassetcreationrequest
- `PHAssetResourceType`（包含 `.photo`、`.pairedVideo`、`.fullSizePhoto` 等）：https://developer.apple.com/documentation/photokit/phassetresourcetype
- Photos 框架：https://developer.apple.com/documentation/photos

## 方案对比

| 方案 | 用户流程 | 优点 | 主要成本与风险 |
| --- | --- | --- | --- |
| A. Share Extension 接收 `.pvt.zip` | 网页下载或分享 `.pvt.zip` → 系统分享面板选择本 App → 扩展解包并调用 PhotoKit 保存配对资源 | 网页不用改；原生代码最少；多个来源的 `.pvt.zip` 都能用 | 需要处理分享面板入口、解包校验、权限、后台执行时间限制；用户仍要多选一次目标 App |
| B. WKWebView 包装网页 | App 内打开现有网页 → 网页检测到桥接后把 JPG、MOV 字节通过 `WKScriptMessageHandler` 或临时目录交给原生 → PhotoKit 保存 | 体验最接近“一键保存”；可以复用网页全部转换逻辑 | 需要维护 App 壳、网页注入脚本、版本兼容、跨域与缓存策略；App Store 审核会检查是否只是包装网站；调试成本更高 |
| C. 纯网页 / PWA | 继续走 Web Share 或下载 `.pvt.zip` | 零安装、零签名成本，已经可用 | iOS 沙盒限制，无法直接写相册；分享面板只交付文件，不等于 Live Photo 已入库 |
| D. 完整原生 App 内重写转换 | 原生内完成解析、流拷贝、封面和保存 | 不依赖浏览器，体验可完全控制 | 工程量最大，要重做 MP4/HEVC/EXIF/XMP/ffmpeg 或 VideoToolbox 管线，不符合“极薄桥接”的范围 |

建议优先验证方案 A；如果用户明确要求 App 内一键完成，再评估方案 B。方案 C 保持现状作为所有用户的默认路径。

## 最小 Demo 计划（方案 A）

1. 新建独立 iOS 工程，最低系统版本先定为 iOS 17 或当前主流版本，只做一个 Share Extension 和一个极简主界面说明。
2. Share Extension 只接受 `.pvt.zip`（`UTType.zip`）或包含 `*.JPG` 与 `*.MOV` 的目录包；入口处校验文件结构：
   - 必须有同名 JPG 与 MOV，或 `metadata.plist` 描述的配对文件；
   - JPG 的 EXIF 中存在与 MOV 的 `com.apple.quicktime.content.identifier` 一致的配对 UUID；
   - 限制单包大小和超时，拒绝未知压缩包，防止路径穿越和内存膨胀。
3. 解包到 App 临时目录后读取 JPG 数据与 MOV 文件 URL，调用 `PHPhotoLibrary.requestAuthorization(for: .addOnly)` 请求仅添加权限。
4. 使用 `PHAssetCreationRequest.forAsset()`：
   - `addResource(with: .photo, data: stillImageData, options: nil)`
   - `addResource(with: .pairedVideo, fileURL: movieURL, options: options)`，设置 `shouldMoveFile = true`
   - 在 `performChanges` 完成回调里区分“写入成功”“权限被拒”“文件不合法”“系统存储失败”，不把写入成功直接等同于相册一定播放动态效果。
5. 真机验证矩阵：不同 iOS 版本、从 Safari 下载/分享进入、从「文件」App 分享进入、锁屏/后台状态、重复导入、iCloud Photos 开启与关闭；逐项记录“文件结构正确 / 相册生成 Live Photo 条目 / 长按照片有动态效果”三个结果。
6. Demo 通过后再决定是否上架或仅自用分发。Demo 不接入现有网页转换代码，不改变主站行为。

## 权限、签名与分发成本

- 照片库写入权限：Info.plist 必须提供 `NSPhotoLibraryAddUsageDescription` 文案，运行时调用 `PHPhotoLibrary.requestAuthorization(for: .addOnly)`。用户拒绝后只提示去系统设置开启，不循环弹窗。
- Apple Developer Program：真机签名、TestFlight 分发和 App Store 上架需要有效会员资格；具体年费以 Apple 官方当地页面为准。
- 签名与分发：真机安装需要开发证书与描述文件；TestFlight 有构建有效期；App Store 上架需要 App Privacy 声明、隐私政策链接、审核说明。若只做自用，可用免费个人团队签名，但证书有效期短、设备数量有限、需要定期重签。
- App Store 审核风险：仅包装网页的 App 可能被按“最低功能”规则拒绝；方案 A 因为提供系统分享扩展的相册保存能力，功能边界更清晰，但仍需在审核说明里解释为什么网页无法完成该操作。
- 维护成本：iOS 系统升级、PhotoKit 行为变化、Share Extension 内存限制、`.pvt.zip` 格式升级都要跟随维护。

## 决策点

1. 是否接受“网页下载/分享 `.pvt.zip` → 系统分享面板选择保存 App”的两步流程？如果必须 App 内一键，则转方案 B。
2. 是否愿意承担 Apple Developer Program、真机测试与后续签名维护？
3. Demo 先只支持本项目的 `.pvt.zip`，还是同时支持用户自己整理的 JPG + MOV 配对文件？
4. 分发范围：只自用、TestFlight 小范围，还是公开上架 App Store？

在上述问题确认前，继续保留纯网页路径：网页转换完成后立即显示保存按钮；iPhone 用 `.pvt.zip` 与最短导入说明，Android 用 `MP.jpg` 并标注实验支持。