# Android 离线 APK

本工程是独立 Android WebView 宿主，无需小黑盒客户端、联网或存储权限。业务源码仍来自 shanghai-metro/parts/，普通 HTML 经唯一 build2.js 生成后原字节封入 APK；没有另一套游戏实现。

## 构建

依赖 JDK 17+、Android SDK platform android-36、build-tools 36.0.0，以及现有普通版/miniapp 的 npm 依赖。通过 JAVA_HOME、ANDROID_SDK_ROOT 或 ANDROID_HOME 选择工具；SDK 的系统默认目录也可自动发现。无需额外 Gradle 或 Maven 下载。

在 shanghai-metro/ 执行：

```powershell
npm run test:android
npm run build:android
```

首次没有 Android 构建资产时先运行 build:android，再执行完整 test:android；host 与 native 两项测试可以在构建前独立运行。build:android 强制文档门禁，并先执行 miniapp 的原 sync/build 链及普通版 npm run build，不生成可读版、不上传、不提审。

产物位于 android/releases/ShanghaiMetro-1.4.3-android.apk，同目录包含 SHA-256 校验文件和 build-report.json。支持 Android 8.0/API26+、OpenGL ES3；系统 Android System WebView 需要支持当前 Three.js/WebGL。通用 APK 无原生 ABI 限制。构建完成不等于真机性能验收。

## 已做的移动端适配

- 启动为传感器横屏和沉浸全屏，现有横竖屏按钮通过专用导航协议请求原生旋转；保留触控 HUD、DRS 和原有画质设置；APK 专用低/中/高像素预算为65/105/160万，均直出，省去HalfFloat/Bloom后期；保留既有硬件原生抗锯齿策略。这是画质/性能取舍，不保证所有手机达到固定帧率。屏幕刷新率请求 60Hz，系统最终决定实际模式，不承诺设备 FPS。
- 前后台、失焦和 pagehide 共用暂停/清键/暂停报站/挂起 AudioContext；返回时保持暂停，点继续后恢复，避免后台偷偷运行、长帧跃迁和音频占用。Android 返回键首先暂停驾驶，在菜单/暂停态再次返回弹出退出确认。
- 本地 HTTPS origin 仅返回 APK 资产；无 file:// 访问、无混合内容、无 JavaScriptInterface、无网络权限。音频 MIME、HEAD、单段 Range/206/416 完整处理，流式读取且不整包读入 Java 内存。
- 1—18 号线的1049段原声复用现有14k Opus压缩缓存，Base91 解包为原 Ogg 字节，不做二次有损压制，运行时无需 Base91/JS 音频载荷解析；其他74段保留原 MP3，全部1123段随包。根 pa_audio/ 原声零修改。APK 的压缩声音与小程序同一编码质量，不宣称相对原 MP3 无损。
- APK 报站通过同源fetch读取包内Ogg/MP3字节，经WebAudio解码播放，不依赖WebView对媒体URL的拦截。原生Opus解码失败时懒加载同包opus-dec.js纯JS兼容器；最后可尝试blob播放。加载12秒超时、stop取消请求/旧token隔离、暂停期间不发声；PCM缓存最多3段且总计12MiB，当前在播长段不强行截断。加载/解码错误报告原因，不再一概提示文件丢失。
- 仅APK的DRS使用实际下限判断自动降档，最后不足0.04的边界步也可到达下限；普通版/小程序保留原DRS阈值与边界策略；仅本次临时从精细降到标准，保留手动画质/自动开关，不降低物理和安全计算频率。
- 本机 localStorage 使用固定 origin 持久化设置、钱包和运营存档。升级需同包名同签名；卸载会删除本机数据，请先在游戏内保存/备份。导入文件使用系统文件选择器；浏览器 blob 下载式导出尚未做 Android 专项适配，优先使用游戏的存档码功能。

## 签名

首次构建生成本机专用 RSA3072/PKCS12 密钥与随机密码，位于 android/.signing/，不进入源码交付。后续构建复用该密钥；务必自行安全备份此目录，否则将无法覆盖升级现有安装。可用 ANDROID_KEYSTORE、ANDROID_KEYSTORE_PASSWORD_FILE、ANDROID_KEY_ALIAS 指向既有签名。仅输出已通过 apksigner v2/v3 和 zipalign 验证的 APK；不自动发布到任何应用商店。

## 验证和交付边界

- tests/unit/android_host.test.js：实际 PA 映射、宿主隔离、暂停/恢复/返回与维护指纹。
- tests/unit/android_audio.test.js：执行真实AudioEngine/core函数，覆盖加载/解码/暂停/取消/超时/错误/缓存、APK不同GPU分类的DRS下限、普通/小程序原阈值与音频行为隔离。
- tests/android_native.js：使用 Android API 最小替身在 JVM 执行真实 LocalAssets.java，核对 URI、防越界、MIME、GET/HEAD、完整/部分音频和错误范围；不冒称真实 WebView 测试。
- tests/regress_android.js：以正式封包资产、Android UA/触控视口验证实建线路、五线Ogg/MP3字节解码/PCM播放与强制禁用原生Opus时的包内JS兜底、后台暂停、输入释放、恢复和存档跨模块行为，截图/报告在忽略 shots/。桌面 Chromium 仿真不等于 Android 真机。
- android/src、res、manifest、README、build-android.js、68_android_host.js、测试和维护文档是源码交付清单；build/、releases/ 和 .signing/ 为忽略的本机构建输出/密钥。
- 外部模型/字体/原声的再分发许可沿用现有来源记录。此 APK 为本地安装交付，不证明第三方素材已获公开商用/商店分发授权。
