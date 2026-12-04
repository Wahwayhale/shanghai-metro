# 目录与文件生命周期

更新：2026-11-30。清理原则：先确认用途和消费者，再删除可再生成的冗余；无引用不等于无用。

## 当前结构

```text
项目根目录/
  AGENTS.md                         自动化助手的持续维护要求
  README.md                         玩家与开发入口
  docs/
    ENGINEERING.md                  工程规范
    FILE_LAYOUT.md                  本清单
    SHMETRO_INTEGRATION_PLAN.md      全网车站MTR装饰接入计划，P0/P1/P2/P3/P4本地验收完成，P4最终结果见MAINT-10/11，P5待实施（L055/L058）
    LESSONS.md                      教训、证据与问题状态
    SOLUTIONS.md                    同编号处理方案与验收
    MAINTENANCE.md                  每轮实际维护记录
    maintenance-baseline.json       维护检查脚本生成的内容指纹
    history/                        四份历史计划与还原记录
  shanghai-metro/
    parts/                          游戏源码、内联模型和生成数据
      06_startup_recovery.js         iOS加载中断回执/兼容策略与探测上下文释放（L062），不进入进度云档
      16_fare.js                    上海地铁 2026.12 最新票价体系纯函数引擎（零 DOM）
      51_l11_data.js                由 convert-l11.js 生成的 11 号线 openBVE 网格与内联贴图，勿手改（L039）
      51_l11.js                     11 号线车壳运行时构建：按材质合并 BufferGeometry，无独立门叶（L039）
      51_l3_data.js                 由 convert-l3.js 生成的 3 号线 GTA SA 车壳网格与内联贴图，勿手改（L045）
      51_l3.js                      3 号线车壳运行时：按材质合并几何、模型自带 8 扇对开门叶随 doorT 滑移（L045）
      51_l16.js / 51_l16_data.js     16A02原始方块/分组/UV/三涂装与门叶运行时（L053）
      51_l16_lcd*.js                原shLCD绘图适配、槽位与四原字体内联数据（L053）
      59c_l16_audio*.js             54段原Vorbis采样、MTR速度分档与离线播放（L053）
      65_train_load.js               旧AC16确定性座站占用的纯逻辑载荷兼容策略（L053）
      69_resources.js               场景专有资源与后期Pass释放，共享缓存保留
    official/                       线路来源数据及生成器
      operating-tables/              用户21张运营参考原图/SHA、service-rules数值转录；只作核对，不进入游戏包
      build_operations.js           首末班/班距、5号线双向与16号线大站车时分生成/检查
    parts/13_operations.js           纯数值生成数据，无图片/编码；与12_network按排序初始化，两端共用
    parts/14_operations.js           运营窗口/工作日周末及方向班距、跨午夜和下一班纯函数
    assets/station-kit/              Blender构件库、GLB、内联网格JSON及来源哈希，不是临时文件
    assets/shmetro-source/           P0/P1原资源字节/许可/依赖/覆盖及性能基线，本地开发素材非公开授权
      network-baseline.json          shmetro-network.js从当前源码生成的全网/交路/服务方向矩阵
      performance-baseline.json      显式baseline:shmetro采集的修改前软件渲染基线，不自动刷新
    parts/33_shmetro_data.js          convert-shmetro生成的P1/P2/P3/P4资源几何/UV/内联贴图及mount/铺面/全高与半高左右源契约，勿手改
    assets/shmetro-source/upstream-mtr-3.json  固定MTR兼容提交的原始父模型/PNG/许可字节与双哈希；不改原raw账本
    parts/38_shmetro_psd_canvas.js    原RMG透明400px格式Canvas端口，当前服务文字与字体/分辨率适配显式记录
    parts/38_shmetro_psd_full.js      P4完整全高源渲染/端中分段/私有服务显示/侧别端帽（P4本地验收完成，双端最终结果见MAINT-10/11）
    parts/34_shmetro_assets.js        惰性共享缓存、实例化/动态面所有权、失败与禁用回退
    parts/35_shmetro_profiles.js      P1兼容选择器、P2全网规则与分线/共线身份
    parts/36_shmetro_station.js       P2标牌/墙地/TVM装配、源坐标适配与场景检查记录
    parts/37_shmetro_facilities.js    P3闸机/安检/附属设施的站厅布局、碰撞和独立检查入口
    parts/38_shmetro_psd.js           P4全高候选/半高左右门叶、拟合覆盖、动态闭锁与回退
    assets/l16-source/               用户提供的16A02原包78文件及SHA-256来源清单；字体许可证一并保留，不是缓存
    scripts/                        转换、发布与维护工具
      convert-l16*.js               从assets/l16-source再生成16A02模型/LCD/原音频；npm run assets:l16（L053）
      convert-l11.js                openBVE 列车资源包 → parts/51_l11_data.js（11 号线车壳，L039）
      convert-l3.js                 GTA SA 模组 → parts/51_l3_data.js（3 号线车壳：解码+减面+坐标/门叶，L045）
      dff_decode.py                 RenderWare DFF/TXD 二进制解码器（librw 布局、DXT1/3/5、ARGB，L045）
      dff_simplify.py               Blender 后台按三角预算 Decimate 逐部件减面（L045）
      audio-assets.js               音频清单路径、实体目录同步与内容校验
      build-station-kit.py          Blender后台生成器，npm run assets:station
      station-assets.js             模型来源、网格预算和完整性校验
      shmetro-network.js            当前线路/交路/服务变体→P0确定性覆盖基线
      convert-shmetro.js            原始JSON/BB模型→P1—P4几何UV材质数据及派生回执，不发布JAR
      shmetro-assets.js             来源字节哈希、归档再生一致性与标准资产门禁
      shmetro-validation.js         独立几何/UV/法线/绕序/PNG/预算校验；负例单测
      shmetro-psd.js                原Java六面UV/端叶/灯与原multipart门楣来源派生，接convert-shmetro唯一生成链
    tests/unit/shmetro_psd_full.test.js  原生RoutePath服务/实际runin/首尾端帽外向/全高门源布局、缓存与恢复
    tests/regress_shmetro_p4.js      双端532站/26服务、真实逐实例释放/回退、50图含首中尾五帧验收
    tests/                          单测、集成回归和视觉脚本
      golden/                       必须保留的数值基线
      unit/                         纯逻辑及维护机制测试（含 fare.test.js）
    shots/                          可清空的测试截图，运行测试时自动创建
    build2.js                       唯一构建实现
    package.json / package-lock.json
    DEPLOY.md
    node_modules/                   本机依赖，不属于源码交付
  上海地铁模拟驾驶.html               普通版生成产物，保留现有直接游玩入口
  上海地铁模拟驾驶-可读版.html          已停用的历史产物，不再生成或补建
  pa_audio/                         完整原声资源，不能当作缓存删除
  deploy/                          普通版构建同步的默认部署目录
  deploy-readable/                 历史可读版目录，不再更新，既有文件不擅自删除
```

## 必须保留

| 路径 | 原因 |
|---|---|
| `shanghai-metro/parts/` | 排序拼接的真实输入；包括没有 import 的全局依赖 |
| `parts/51_sh15_data.js` | 已内联的模型资产，原资源包不保证仍在本机 |
| `parts/61_pa_manifest.js`、`parts/62_services.js` | 音频与交路功能输入，不能因尚未跟踪而删除 |
| `shanghai-metro/official/` | 数据来源、处理链路与可追溯性 |
| `pa_audio/` | 1117 段原声；Git 忽略不代表可以删除，克隆后需另行提供 |
| `shanghai-metro/tests/golden/` | 比对预期，不是运行输出 |
| `tests/*shot*.js`、`tests/perf_*.js`、手工回归脚本 | 仍有视觉检查和专项诊断价值；不以 npm 是否引用来判断无用 |
| `scripts/convert-sh15.js`、音频清单生成器与打包脚本 | 再生成与发布工具 |
| `.workbuddy/memory/`、`.codeartsdoer/` | 历史记忆、设计计划、配置与编辑快照；本次不擅自抹除 |
| `.git/` 与用户未提交改动 | 版本历史与正在进行的工作 |

`.arts/` 等工具配置保留并忽略；工具索引、记忆与快照不参与游戏构建。未知内容需要另行审阅，不归入默认清理。

## 可以清理与再生成

| 对象 | 清理条件 | 恢复方式 |
|---|---|---|
| `shanghai-metro/shots/*.png` | 已确认全部是测试输出，无人工唯一资产 | 重新执行相应截图/回归脚本；公共测试环境会创建目录 |
| 旧发布 ZIP/RAR | 仅包含已保留的发布页面、配置和音频，没有唯一源码 | 不默认重建旧包；旧 `package:upma` 会生成可读版，已停用；不承诺重现旧包的字节 |
| `entry.js`、`dist.js`、`dist.mjs` | 确认没有消费者的旧中间产物 | 当前构建不需要；若新工具确实需要，应重新说明用途 |
| `deploy/index.html` | 确认源分片和依赖齐全 | `npm run build` |
| 可读版 HTML 与 `deploy-readable/index.html` | 已停用，不再生成或补建，也不因此删除既有文件 | 不再执行可读版构建及其兼容打包入口 |
| `node_modules/` | 仅在需要重装依赖时清理，不作为日常整理 | `npm ci`；没有网络或依赖缓存时不要先删除 |

禁止默认递归删除 `deploy*/`：当前两个目录的 `pa_audio` 是指向根音频目录的 junction。先核对链接类型与最终路径，避免误删资产。

## 2026-11-20 整理清单

- 删除 213 张调试 PNG、`deploy.rar`、旧 `上海地铁模拟驾驶.zip` 和旧 `entry.js`，合计 216 个文件、800719186 字节，约 763.63 MiB。
- 删除无 npm 消费者、依赖个人绝对路径的旧 `shanghai-metro/build.js`，1306 字节；`build2.js` 不再生成无用途的 `entry.js`。
- 四份根目录历史文档原样移动到 `docs/history/`：`v2.0迭代计划.md`、`上海地铁模拟驾驶-还原路线图.md`、`升级计划-2026-10.md`、`建模打磨升级计划-2026-10.md`。
- 保留所有游戏源分片、音频、模型、专项测试、测试基线、工具记忆和两份可运行 HTML。
- 旧 ZIP 核对到 1117 个音频文件，全部在根 `pa_audio/` 中存在；RAR 目录仅含发布页及音频，不含独立源码。
- 移除全局 `*.png` 忽略，避免未来真正的图片资产被静默漏交；截图仍按专用目录忽略，ZIP/RAR 和工具缓存单独忽略。

## 新文件准入

每个新增文件必须能回答：谁读取它、是否是唯一来源、能否再生成、应该提交还是只留本机、失效后如何删除。无法回答时先放系统临时目录，不把一次性产物堆到根目录。

活跃规范见 [工程规范](ENGINEERING.md)，本轮验证与后续更新见 [维护记录](MAINTENANCE.md)。

## 小程序工程（miniapp/）

| 路径 | 用途 |
|---|---|
| `miniapp/scripts/build-opus-decoder.mjs` | 将 `opusscript` asm.js（libopus 1.4）静态改写为无 `eval`/`Function`/`WASM` 的 `public/assets/opus-dec.js`，兼容小黑盒严苛 CSP（iOS/鸿蒙不支持原生 Opus 解码时兜底） |
| `miniapp/scripts/build-pa-audio.mjs` | 小程序专用真声报站压制入口：仅 1–18 号线原声压为 Opus 单声道 24 kHz / 14 kbps VBR 并经 Base91 封为按需 JS 数据块（`public/assets/pa<LL>-<NNN>.js`），优先经 Web Audio `decodeAudioData` 原生解码并在不支持宿主回落纯 JS 解码（支持增量缓存，不改根目录 `pa_audio/`） |
| `miniapp/scripts/sync-parts.mjs` | 唯一转换入口：`parts/` + `src/pa-map.generated.json` → `src/parts.bundle.js` + `index.html` |
| `miniapp/src/main.js` | 小程序入口，加载分片并接 `@heybox/hb-sdk` 握手 |
| `miniapp/scripts/gen-assets.mjs` | 生成 200×200 图标与 1280×720 封面 |
| `miniapp/scripts/strip-gate.mjs` / `smoke.cjs` / `smoke-drive.cjs` | 本地冒烟：剥离 runtime gate 后用浏览器直开 dist |
| `miniapp/dist/`、`public/pa/`、`public/assets/pa*.mp3`、`public/assets/pa*.js`、`public/assets/opus-dec.js`、`src/pa-map.generated.json`、`src/parts.bundle.js`、`index.html` | 生成物，已忽略，不手改 |

`parts/` 与根目录 `pa_audio/` 仍是唯一业务与原声来源；小黑盒小程序是默认构建交付之一，在 `miniapp/` 执行 `npm run build` 即包含 `sync` 并生成 `dist/`。另一默认交付为 `shanghai-metro/` 下构建的普通版，可读版不再生成。

## 线路新版报站覆盖层（2026-11-30）

- `shanghai-metro/assets/pa-overrides/<线路号>.json`：应交付的原声清单覆盖层与SHA256回执；被`build_pa_manifest.py`及PA单测读取，不能仅因是JSON而删掉。11.json包含40站86段用户新版录音。
- `pa_audio/11号线/人声分离/{下一站,到站}/`：普通版实际读取的新MP3原声，共86段；由`python scripts/build_pa_manifest.py --import-line 11 <素材目录>`复制并登记，不改变其他线路与旧11线资产。根音频仍按既有规则忽略，需要随离线交付提供。
- `python scripts/build_pa_manifest.py --apply-overrides`：以本地回执与原声校验并重放PA_DATA覆盖层，无需旧全线CSV；完整CSV生成同样叠加覆盖层，不能手改生成清单代替来源修复。
- `tests/unit/pa_import.test.py`：独立临时目录中的导入器负例/再生成测试，由`pa.test.js`同时调用；`tests/regress_pa_l11.js [--miniapp]`验证已正式构建的双端实际音频加载，移动端剥离门禁仅在HTTP测试响应发生，不写回产物。

## MTC2 地面轨枕/扣件（2026-11-30，L060）

- `assets/mtc-track-source/{raw/,source-manifest.json,README.md}`：用户原始模型/PNG/绑定/清单与来源哈希；转换器和双端构建读取，须交付，不能当作缓存删除；公开再分发许可待确认。
- `scripts/convert-mtc-track.js`：校验原包导入、归一重复单元、保留旋转/镜像 UV、米制适配和确定性再生；`npm run assets:mtc-track` 无需用户下载目录。
- `parts/39_mtc_track_data.js`：上述原字节生成的桌面/移动网格与内联 PNG，不手改；`parts/39_mtc_track_detail.js`：场景专有资源、实例化和原生距离/画质 LOD；由 `40_world.js` 的地面主线与越行侧线消费。
- `tests/unit/mtc_track.test.js`、`tests/regress_mtc_track.js`：源/适配/姿态/所有权单测与双端实渲染、质量/距离/切线/性能/截图回归；报告和 PNG 留在忽略的 `shots/`。

## 双端无损性能回归（2026-11-30，L063）

- `tests/unit/train_performance.test.js`：读取实际Train源码，用Three.js验证精确门位、同态零写入、缓冲替换/失败与自建模型晚就绪、双向相机/上下车/后代渲染姿态；单元运行器消费，须交付。
- `tests/regress_train_performance.js`：读取正式普通HTML或实际miniapp/dist，固定种子运行1/3/11/16号线及重复切线；核对实例写入、渲染后代与GL，并可用`--capture`/`--compare`对照原产物数值/绘制与CPU采样，不更新golden。由`npm run test:train-performance`消费，须交付。
- `shots/ignored/perf-quality-20261130/`及`shots/ignored/train-performance-*/`：本机前后报告、原源码保护副本、CPU采样和PNG；已由shots规则忽略，不进入源码交付。

## RTM上海列车v1.51（2026-12-01，L064）

- assets/rtm-shanghai-source/raw及source-manifest.json：59原字节与缺依赖清单，非缓存，不假定公开许可。
- scripts/convert-rtm-shanghai.js → parts/51_rtm_data.js和generated-manifest.json；assets:rtm无需下载目录，check:rtm由双构建消费。
- parts/51_rtm.js：7线外观、差分编码+DEFLATE、共享网格/PNG、原门/尾车、旧逻辑载荷；50_train/30_materials/71_scene消费。
- tests/unit/rtm_shanghai.test.js与tests/regress_rtm_shanghai.js须交付；shots/ignored/rtm-*为忽略证据。AC-03缺图保留L3，原声音未接入。

## 醉白池单站报站重切（2026-12-01，L067）

- assets/pa-overrides/9.json仅覆盖醉白池，scope=stations保留其他9号线站；记录原长音频SHA、相邻切分区间及两个新MP3的SHA。11.json仍是整线覆盖，不改变其语义。
- scripts/build_pa_manifest.py --recut-station 9 醉白池 <原始9号线_.mp3路径>校验原声后再生两段；--apply-overrides与全CSV构建均重放站级覆盖。原长录音由用户素材目录保留，源文件名与SHA在回执内，无个人绝对路径写入源码。
- pa_audio/09号线/校正/003_醉白池_下一站.mp3及004_醉白池_到站.mp3是当前实际原声资源，须随普通版/小程序构建链交付；旧错误切片不删除、不再引用。
- tests/regress_pa_zuibaichi.js [--miniapp]验证正式双端原声选择/播放/时长与移动解码回退，由npm test和test:pa-zuibaichi读取；tests/unit/pa_import.test.py、pa.test.js核对重切/覆盖再生与SHA，不依赖ASR模型。忽略shots/ignored/pa-zuibaichi-20261201仅存本轮探针/副本/证据。

## Android独立安装包（2026-12-01，L069）

- android/{AndroidManifest.xml,src/,res/,README.md}：应交付的原生离线宿主/图标/构建说明，维护指纹明确覆盖；不依赖小黑盒SDK。
- shanghai-metro/scripts/build-android.js：唯一APK入口，npm run build:android执行双端默认构建、原Opus字节解包、SDK编译/DEX/zipalign/apksigner。
- parts/68_android_host.js：仅MetroAndroid标记启用的地图/横屏/暂停/清键/音频生命周期，普通和miniapp沿用原分支。
- tests/unit/android_host.test.js、tests/android_native.js、tests/regress_android.js：须交付的JS/JVM/浏览器回归。
- android/build/、android/releases/、android/.signing/分别为可再生中间产物、安装包/校验回执和不可随意删除的本机私钥；均忽略。重建安装包须保留私钥以便覆盖升级；不得清理原pa_audio。

## Android音频兼容及DRS验证（2026-12-01，L070）

- tests/unit/android_audio.test.js：VM运行真实AudioEngine与core函数，覆盖字节读取/解码/取消/暂停/超时/缓存，以及仅APK的DRS到下限/自动降档和其他宿主原行为保护；默认单元和test:android均消费，须交付。
- tests/regress_android.js：正式APK资产只在/assets/前缀服务，禁止直接媒体URL，测五线六段原声真实PCM和原生Opus禁用时的包内JS兜底，再测前后台/输入/存档连续性；shots/ignored/android-audio-fix-20261201/仅存忽略证据。
- android/build/work/assets/opus-dec.js来自miniapp原sync生成的public/assets/opus-dec.js，随APK封包并记录SHA；不手改decoder产物，源码仍是miniapp既有生成链。

## 隧道驾驶室反光治理与无损性能增强（2026-12-01，L071）

- `tests/unit/tunnel_lighting.test.js`：验证 `computeTunnelLightPlan` 前方 ≥18 m 防穿顶布局与零 10 Hz 跳变、`RoutePath.frameAtInto`/`poseAtInto` 位一致性、RTM/L3 门叶稳态缓存、`Train.update` 静止位姿复用与隐蔽风挡延迟刷新、以及防眩 `MeshStandardMaterial` 驾驶室玻璃。默认单元运行器消费，须交付。
- `tests/regress_tunnel_cab_reflection.js`：在正式普通版与 `miniapp/dist` 实际隧道驾驶视角验证灯光距离与连续帧平滑度、隧道内外 PMREM 切换零着色器重编译、画面亮度无闪烁及 0 GL 错误，须交付；截图与 JSON 报告留在忽略目录 `shots/ignored/`。


## 全站型站厅与垂直交通模块（2026-12-01，L072）

- `shanghai-metro/parts/41_concourse.js`：全站型站厅布局解析（`underground_hall` / `elevated_under_hall` / `overhead_bridge`）、斜坡步进与闸机检票状态机、申通导视/全网票价图/首末班时刻牌生成、真实楼扶梯组、付费区围栏/弧形客服中心/安检门/商业立面装配与动态闸机控制器。
- `shanghai-metro/tests/unit/concourse.test.js`：站厅规划、斜坡移动、闸机闭环与 `StationCrowd` 仿真时钟单测，接入 `scripts/run-unit-tests.js`。
- `shanghai-metro/tests/regress_concourse.js`：支持普通版与 `--miniapp` 的多站型（地下标准/单拱、高架岛式/侧式、下沉露天）站厅连通、斜坡上下行与闸机核销浏览器回归及截图取证（截图存入 `shots/ignored/concourse-verify*`）。
