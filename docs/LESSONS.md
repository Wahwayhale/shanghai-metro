# 教训记录

本轮追加验证：342项单测和车体浏览器回归通过；真实/调试推进已合流，反向值乘也允许折返回正向。资源释放继续覆盖AI退役与重复切线，维护记录04记录最终通过结果。

金标准审阅：先验证力的质量加权守恒、全车制动、停车收敛、任务往返和累计能耗，再审阅旧基线与实际17站输出。旧基线在本轮前已失配；当前模型三线路最大误差0.0239/0.0239/0.0237m，均无漏站且停站分100。按维护记录04中的对照表显式更新三份基线，仍保留1e-3容差并补充发车延误比较；未用基线更新代替修复。

更新：2026-11-20。本文必须随每次维护更新，不是一次性的分析报告。

编号与 [解决方法](SOLUTIONS.md) 一一对应。状态只能是：`待修复`、`待验证`、`已解决`、`规则已落地`。有方案不等于已修复，单测通过不等于组合正确。

## L001 综合加速度不能重复施加外力

- 状态：已解决
- 更新：2026-11-20
- 优先级：高。
- 现象：20‰ 上坡、10 m/s、无牵引无制动时，单质点计算为 -0.2257 m/s²，组合车链后的平均值为 -0.4219 m/s²，额外多出 -0.1962 m/s²。
- 根因：`58_dynamics.js` 已计算坡道；`72_physics.js` 把综合加速度与坡度一起交给 `56_bodies.js`，后者再次施加坡道，并按动拖比缩放综合加速度。
- 教训：纯函数分别通过测试，不能保证它们的单位、物理含义和组合方式正确。每种力必须有唯一的计算责任。
- 防复发：补充平坡、上下坡、牵引、制动与编组总加速度的跨模块不变量测试。
- 本轮处理：已拆分牵引、制动、阻力和坡度分量，按质量归一分配牵引与全车制动；坡度只计一次，能耗使用实际编组质量。平坡/正负20‰、不同质量、牵引/制动的组合守恒单测及车体浏览器回归通过。

## L002 丢弃场景引用不等于释放渲染资源

- 状态：已解决
- 更新：2026-11-20
- 优先级：高。
- 现象：受控重复建造相同线路，Renderer geometry 计数从 672 到 1146，texture 从 97 到 114；监听到旧场景 geometry 的 dispose 数为 0，旧 Bloom Pass 未执行 dispose。
- 根因：`71_scene.js` 直接替换场景；`70_core.js` 主要销毁 composer 或截短 Pass 数组，没有完整的场景和后期资源所有权管理。
- 教训：移除对象、清空数组与 JavaScript 垃圾回收，不能代替显式管理固定依赖版本要求释放的资源。
- 防复发：新增场景或 Pass 时同时设计销毁路径，资源共享必须有明确边界，重复切线与切画质纳入验收。
- 本轮处理：场景与AI退役显式释放专有几何、材质、纹理、实例和阴影；后期链逐一释放Pass，保留缓存与菜单资源。重复切线geometry624→620→621、texture64→64→64，旧场景清空，旧Bloom与三次画质切换均触发释放；未做真实显卡显存压力测试。

## L003 新交路维度必须进入所有生命周期入口

- 状态：已解决
- 更新：2026-11-20
- 优先级：高。
- 现象：选择 2 号线 `short_gl` 反向小交路时有 19 个站点定义，存档只留下 `full2`，按现有恢复参数变成标准正向全线 31 个站点定义。
- 根因：变体只在初次构建时传递；运营日数据与存档缺少完整任务身份，切段、恢复没有传递变体和初始方向。
- 教训：增加 `variantId` 不是只修改菜单；开始、折返、交班、保存和恢复都需要统一协议。
- 防复发：对大交路、小交路、大站车和正反向建立身份往返矩阵，验证站表、终点、停站方案一致。
- 本轮处理：schema 2保存基础交路、变体、初始方向和停站方案，切段/恢复/双向折返沿用身份；坏索引、无效事件及停站方案漂移拒绝加载。反向小交路三次读档及转正向、大站车往返、运营日完整流程通过。schema 1明确迁移标准交路并提示不可恢复的历史身份。

## L004 存档要保存累计量而非只保存显示结果

- 状态：已解决
- 更新：2026-11-20
- 优先级：高。
- 现象：恢复净能耗 100 后，牵引累计和再生累计仍为 0；按物理帧公式重算，净能耗变成 0。
- 根因：`66_session_game.js` 的快照保存了 `energy`，没有保存 `energyTraction`、`regen`；`72_physics.js` 每帧基于后两者重算。
- 教训：恢复瞬间 HUD 正确不代表状态可继续演化；应验证恢复后的下一帧和最终结算。
- 防复发：持久化原始累计量，旧存档有明确迁移策略，检查能耗与评分的连续性。
- 本轮处理：保存牵引和再生原始累计量，并保留违规、紧急制动、车钩峰值、速度记录、发车位置与限速状态；恢复G.regen后派生净能耗。浏览器120牵引/20回馈/100净能耗在下一帧及段结算连续，旧净能耗迁移测试通过。

## L005 测试输入、基线和真实控制语义必须同步

- 状态：已解决
- 更新：2026-11-20
- 优先级：中。
- 现象：原 9 组单元测试 320 项断言通过，但 `regress_bodies.js` 在全牵引阶段速度为 0，`npm test` 因此中断。另行执行金标准时，三个案例都有差异。
- 根因：测试只修改 `G.lever`，分档模式却从 `G.notch` 重新生成手柄值；调试 `setLever()` 也未统一语义。
- 进一步证据：仅在内存同步挡位后可加速到 7.32 m/s，但停车漂移约 0.00856 m，仍超过 0.002 m 的断言，不能把整项失败都归咎于测试过时。
- 教训：测试应使用与玩家一致的控制入口；金标准改变可能来自改进，也可能来自模型错误，不能盲目刷新。
- 防复发：补充真实输入到速度的集成验证，先解释行为差异，再审阅数值基线。
- 本轮处理：真实与调试手柄入口统一，真实/调试推进共用最大1/120秒模拟链；停车保持先于位置积分。车体原断言通过，停车漂移0；17站金标准已审阅后更新，数值容差仍为1e-3，完整默认回归通过，三条金标准差异均为零，未放宽数值容差。

## L006 模拟步长限幅不能污染性能测量

- 状态：已解决
- 更新：2026-11-20
- 优先级：中。
- 现象：`70_core.js` 将帧间隔限为 0.06 s 后传入 FPS 采样；真实 200 ms 的帧可能只按 60 ms 统计。
- 根因：物理防大步长与性能观测共用同一个经过处理的时间值。
- 教训：观测数据必须保留原始含义，否则诊断和自适应策略都会偏离实际。
- 防复发：原始帧时间和模拟推进时间使用不同变量，覆盖低 FPS、切后台、恢复前台场景。
- 本轮处理：原始rawDt用于帧率，受控dt用于物理；后台不推进，前后台切换重置时钟采样并暂停/恢复报站。200ms对应5FPS且物理仍限60ms的组合测试通过。

## L007 没有 CDN 不等于完整体验只有一个文件

- 状态：已解决
- 更新：2026-11-30
- 优先级：中。
- 现象：HTML 可以运行基础模拟，但报站通过 `pa_audio/` 加载；1117 个音频共 370828744 字节。旧部署说明却声称除文档外零请求。
- 根因：新增音频资源后没有同步交付契约；`build2.js` 的复制回退仅在目标目录不存在时执行，目标已存在时可能不再同步。
- 教训：资源清单、打包目录、文档承诺必须共同更新；本地 junction 不是可直接上传的实体资源包。
- 防复发：区分代码单文件和完整离线包，验证清单资产、相对路径与更新后的目标文件。
- 本轮处理：既有实体音频目录可靠更新，清单与SHA-256核验同步，错误junction或缺资源导致失败；运行时缺音频保留字幕并提示。实体目录/junction单测、缺音频浏览器回归、双版本构建、发布目录及1120条目ZIP的CRC验证通过；测试ZIP已清理，1117段源音频保留。
- 2026-11-30普通版HTML打包复核（MAINT-20261130-34）：按当前PA_DATA去重清单交付1123段原声，禁止使用会生成可读版的旧package:deploy/package:upma。HTML、相对音频路径和ZIP实体字节须共同验收；本轮未改游戏业务源码；两端正式构建均通过，ZIP共1125条目（HTML、说明及1123段原声），完整CRC与全部解压文件SHA通过。从该ZIP解压的file://入口确认21线路/39交路、二级选择、驾驶渲染及1/11/16线原声实际加载和播放推进，无控制台/请求错误或外链请求；这不代表全部1123段逐段听音或真实iOS验收，既有crossover/golden协议超时仍保留。

## L008 清理与持续维护需要可执行规则

- 状态：规则已落地
- 更新：2026-11-20
- 优先级：中。
- 现象：根目录堆有两个大型旧发布包、四份历史计划，测试目录留下 213 张 PNG，另有废弃构建器和无人消费的中间文件。
- 根因：源码、生成物、历史证据与工具数据缺少清理边界；单靠“以后记得更新文档”无法发现后续漂移。
- 教训：文件没有 import 或没有 npm 命令不能作为删除依据；Git 忽略的音频同样可能是不可替代的实际资产。
- 防复发：活跃文档与历史计划分开；截图定点忽略；构建停止生成 `entry.js`；源码与文档使用内容哈希核对，标准构建、全量测试和打包入口执行检查。
- 本轮处理：清理清单与恢复入口见 [文件生命周期](FILE_LAYOUT.md)。新增根协作规则、工程规范、维护检查脚本与对应单测；14 项维护机制测试、原 320 项单测、双版本构建及报站回归通过。全量链仍在原车体用例失败，未隐瞒或删除该用例；详细证据写入 [维护记录](MAINTENANCE.md)。

## L009 美术模型必须可复现并遵守离线与资源边界

- 状态：已解决
- 更新：2026-11-20
- 现象：车站结构原先全由运行时基础形体拼装，缺少可编辑Blender源资产；直接加载外部模型会破坏现有离线交付约定。
- 根因：美术生成、坐标单位、构件预算与共享资源生命周期没有统一契约。
- 教训：不能把JavaScript程序几何称为Blender建模，也不能只交付GLB而遗漏源文件与生成方式。
- 防复发：保留真实.blend、生成器、GLB与内联JSON，构建核验哈希及网格预算；新增共享几何加入场景保护集合。
- 本轮处理：Blender5.1.1后台生成柱身、四座候车椅和吊顶吸音构件；基础柱身替换，座椅与吊顶实例化。资产总2052三角，哈希、双构建、浏览器实例计数与重复切线全量回归通过；站台截图复核，柱体、座椅、导向、屏蔽门与盲道可见且保持净空。没有将程序网格冒充真实车站测绘数据。

## L010 运营联锁不能由调度快进或显示刷新替代

- 状态：已解决
- 更新：2026-11-20
- 现象：旧AI关门由停站倒计时直接映射，`go`可将停站计时快进至发车；扣车超时后可能一直闭门等待。每个120Hz物理子步还重复更新车体矩阵。
- 根因：办客、警示、关门、闭锁与发车许可没有独立阶段；追踪检测写死正向、玩家车长及固定420米范围。
- 教训：安全决策与可视更新需要不同执行预算；调度命令不能绕过最短办客和车门联锁。
- 防复发：阶段状态机、反应距离制动曲线、方向与实际车长判断；`go`只解除扣车；只合并显示更新、不减少安全子步。门动画浮点插值端点按1e-9校验，不使用严格等于1掩盖或误报联动行为。
- 本轮处理：增加端点和换乘站办客下限、闭锁稳定、PSD闭合许可、扣车重开门、异常位移保护。11组新单测、原AI/运行图检查和完整默认回归均通过；改动前4列AI推进0.1秒执行48次决策和48次车体更新，优化后保持48次决策、仅4次车体更新。首次单测揭示门控阶段重复叠加最短办客，修正时间口径并保留恢复正点断言；理论晚点公式含扣车解除后的6.5秒门控周期，未放宽15%容差。真实PSD联动、正反向追踪和金标准全回归通过；指标均来自软件渲染，不作为真实GPU帧率结论。

## 后续更新要求

每次维护更新相关条目和同编号解决方法，必要时新增 `L009` 等编号；不要删除旧证据，也不要仅为通过哈希检查修改日期。将问题改为已解决之前，必须补上修复位置、回归命令和实际通过结果。

## L011 下车后的候车屏与列车接续必须共用真实调度状态

- 状态：已解决
- 更新：2026-11-20
- 现象：乘客离开列车后站台没有下一班车，PIS仍显示本务车的信息或显示与AI实际位置不一致的估时。
- 根因：接续列车延迟到AI接管或玩家列车离站后才安排；PIS用玩家目标站和玩家里程估算，而非乘客所在站台及下一列实际停站距离。
- 教训：乘客模式、运营调度与PIS不能各自维护互不关联的列车状态；只显示倒计时却没有对应真实AI列车会制造虚假运营信息。
- 防复发：进入站台步行态即安排/复用真实接续AI列车；每秒更新其停站距离、速度、调度等待和本务车清站等待；PIS使用同一车次并以MM:SS显示，未安排成功时明确显示“调度中”。浏览器专项实测下车即安排0211次AI列车；倒计时从01:56随3秒模拟推进降至01:50，到站切换“已到站”，无合格车次显示“调度中”。测试通过公共模拟时钟和PIS实际绘制数据观测；场景构建完成后冻结 rAF。跨浏览器回归若验证按键监听，直接向已绑定窗口派发 keydown/keyup，避免 Puppeteer 页焦点竞争；独立专项已加入默认全量回归。

## L012 按实际站距调度并原位移交驾驶权

- 状态：已解决
- 更新：2026-12-04
- 现象：候车逻辑把远处列车移进当前站；接管只复制车号并把本务强制换到正向，步行仍显示驾驶仪表。
- 根因：把按秒编排的运行图当作空间车距；候车、站台屏和车体所有权分别维护，方向与股道未随选车传给动力学。
- 防复发：双向使用实际停车标度量站距；只从端点补发，不因玩家下车或换时段挪动在途车辆；上下车和接管以同一开门列车实例为准。反向驾驶必须经过负向运动、停站、门控的组合验证。 始发站外的备车等待泊位净空后，以始发站为停车目标驶入办客。核验读档位置时，以重建线路的停车标和存档中的停车偏差为准。
- 证据：专项浏览器回归通过连续两班真实 AI 到站、车厢/站台接管、正反向车号与编组身份、反向牵引制动；站距断言按真实站索引检查平峰 3–4 站和高峰 1–2 站。
- 防复发补充（2026-12-04）：接管移交瞬间必须按可见补刷路径强制同步一次被接管列车的车体与车门镜像（`AiTrain.syncVisual(true)`），再标记原 AI 对象失效；离屏 AI 的显示镜像按 `_visualDirty` 延迟同步（见 L078），否则接管后司机室相机与车门状态落在旧位姿。
- 回归（2026-12-04）：L078 把离屏 AI 的车体同步改为惰性后，`regress_passenger_dispatch.js` 的「keeps the train physically in place」失败；同一断言在 HEAD `ce52c0d` 通过，属未提交改动引入的回归。修复后车厢内 F、站台 F 与公开车队对向接管三类移交全部通过（`errors: []`）；最终双端构建后完整默认链 `npm test` 退出 0，含 `full1/full4/full16` 严格金标准 `diffs: []`。


## L013 屏蔽门动画死区不得阻断端值闭锁，候车屏与步行栏须显式区分倒计时与当前时刻

- 状态：已解决
- 更新：2026-11-22
- 优先级：高。
- 现象：玩家下车后 AI 接管开走本务，站台屏显示 `14:12` 且页面无当前模拟时间；长时间等待两侧仍无车来，接管面板也显示列车不再运动。
- 根因：
  1. `PSDGroup.setOpen(t)` 对 `|t - this.t| < 0.0015` 节流跳过，而 `AiTrain.update` 要求闭锁时 `psd.t <= 0.001`。真实浏览器帧间隔（如 `0.016s` 拆成 `0.008s` 子步，`step/3.5 ≈ 0.002286`）使倒数第二帧停在 `0.001143`，下一帧归 `0` 时被 `0.0015` 死区跳过，`psd.t` 永远卡在 `0.001143 > 0.001`，全线双向 AI 首次停站关门后永久锁死；而 `1s` 固定步进测试（`1/420 ≈ 0.002381`）恰好绕过了该区间，导致回归漏测。
  2. 步行态隐藏了驾驶顶栏时钟 `#hudTime`，`#walkHudBar` 与 PIS 也未显示当前模拟时刻；PIS 的 `MM:SS` 倒计时缺少“距到站 (分:秒)”语义提示且冻结下一直未递减，容易被误认为“14:12 时刻到站”。
  3. 始发站待发放行等待未计入后续站台 `estimatePassengerTrainEta()`，且托管本务 `atoCommand()` 未在 `G.aiTakeover` 时叠加前车追踪限速，接管面板也未区分 `originQueue`/`turnback`/`停站待发` 与反方向车头里程。
- 教训：
  1. 渲染节流死区绝不能吞掉状态机安全联锁依赖的精确端值（`0` 和 `1`）；浏览器回归必须同时覆盖真实可变帧步长（如 `0.016s`）而不只依赖整数秒推进。
  2. 乘客视角下仍需展示当前模拟时刻，并把倒计时与预计到达时刻拆开标注。
- 防复发：在 `PSDGroup.setOpen` 强制放行端值 `0` 和 `1`；在 `regress_operations.js` 补充端值对齐与 `0.016s` 步长双向发车验证，在 `regress_passenger_pis.js` 验证当前时刻、倒计时标题与预计到达时刻显示。

## L014 乘车视角下车站剔除、音频与报站必须绑定当前乘坐列车，且终点折返与始发放行须向乘客在车AI让位

- 状态：已解决
- 更新：2026-11-22
- 优先级：高。
- 现象：玩家以乘客身份登上 AI 列车后，进站时站台与车站外壳消失（仅见外部天空/地面底面穿模），出站进入隧道后模型恢复；列车静止等待始发前或停车时却持续播报旧车已开行的下一站/到站语音与提示。
- 根因：
  1. `40_world.js` 在地下站 `[st.s - 74, st.s + 74]` 挖空隧道并由车站整组几何封闭空间；但 `70_core.js` 的 `updateStationCulling()`、`frameAt(G.s)`、阴影跟随、站台/隧道照明、站台客流及 `46_weather.js` 全都锚定原玩家列车 `G.s`，`clampWalk()` 乘车时不更新 `G.walk.station`，且 `camD` 只在 `G.freeCam` 生效，导致所乘 AI 列车驶离旧车超过 420 m 后进入的所有车站整组被隐藏穿模。
  2. `72_physics.js` 无条件对原玩家列车触发 `AUDIO.playStationPA`、门音、活塞风、随机故障与司机 toast；同时被乘 AI 列车缺乏自身报站与开关门音、`#hud.passenger` 隐藏 `#hudPa`、`#wbTimer` 仅显示“已就座/站立中”而不说明 `entryGap` 始发待发原因，`AUDIO.update` 也仍在播放旧车速度的 VVVF 电机声。
  3. 乘客乘坐 AI 至终点折返时，`dispatchAiAtOrigin(-dir)` 与 `originQueue` 未让出反向始发泊位，容易将乘客在车 AI 堵死在 `turnback`；`aiEntryReady` 与 `estimateOriginReleaseWait` 未排除 `originQueue` 备车，长首区间上备车可能误阻塞始发车发车。
- 教训：
  1. 视景剔除、照明、音频环境与 PA 广播必须以「当前观察者 / 当前乘坐实体」为唯一锚点，不能硬编码为原玩家本务 `G.s`。
  2. 多车并发运营时，未乘坐的原车只能静音推进后台物理与运行图，不能把司机提示与广播推给车外或它车乘客；始发待发与折返状态必须在乘客栏如实可见，同时严守 `L012` 的真实 `entryGap` 站距约束。
  3. 编写运行区间报站断言时，不可在整个区间仅凭 `v < 3.5` 判断“未发车”（进站末段减速 `v` 也会低于 `3.5 m/s`），必须区分首次触发离站加速与进站制动减速。
- 防复发：统一由 `activeRideTrain()` / `activeObserverS()` 驱动剔除、照明、音频与 PIS；在 `regress_passenger_dispatch.js` 增加乘车静默待发、发车第 1 秒与触发瞬间满足 `v >= 3.5 && moved >= 16` 才报下一站、跨站 >420 m 不剔除车站、下车静默及终点折返不饥饿的端到端断言。

## L015 运营日乘客态隔离、门控联锁与玩法数值及司机室/隧道/人物表现失衡

- 状态：已解决
- 更新：2026-11-23
- 优先级：高。
- 现象：
  1. 乘客态运营日与门控多处失真：运营日下车在站台或乘上它车时，原无人本务驶抵终点会强行弹出交班/结算面板且步行栏无结束入口；无人本务 AI 接管清障会白送 `legFaultsFixed` 记账，司机的故障 `KeyL` 提示也会泄露给站台或它车乘客；按 `E`/`X` 上下车在 `warning`/`closing` 关门警示阶段仍可穿过关闭中车门且上车瞬间直接居中、满座车厢无空位仍兜底就座穿模；自动扶梯使用 `performance.now()` 导致 `advance()` 推进与倍速失效；切换驾驶接管后司机台控制台屏幕未及时刷新，存在黑屏帧风险。
  2. 玩法机制与视觉细节有待完善：单趟及运营日对全程 ATO 与手动控车缺乏分数区分，难度档位物理差异不够明确，`KeyL` 排故无回零/停稳门槛且反扣 6 分，单趟随机故障不可按种子复现；AC 车型缺少第 3 块独立 TCMS 屏幕材质及构造期预绘制；车厢内始终固定少量静坐乘客且不随早晚高峰或大客流波动；隧道模糊斑块、地下站吊顶质感、站台低模胶囊人及腰胯接缝与 HUD 排版均影响沉浸感。
- 根因：
  1. `72_physics.js` 与 `66_session_game.js` 未区分「驾驶或乘坐本务」与「站台或乘它车」，`aiTakeover` 直接调用 `clearFault()` 累加 `legFaultsFixed`；`clearFault()` 硬编码 `G.penalties += 6` 且缺 `KeyL` 前置约束；`73_flow.js` 仅检查 `doorT > 0.25` 放行上下车、乘梯读系统时钟、`enterTrainCar` 未做门区步入过渡、无空座时兜底直落座位；`takeOverTrain` 与 `resetService` 未在关闭 `rAF` 或首帧强制刷新 `CabDisplay`。
  2. `58_dynamics.js` / `65_session.js` 未建立 ATO 封顶、难度物理系数表及基于 `runSeed` 的确定性故障随机源；`50_train.js` `CabDisplay` 第三屏复用 `scrMat2` 且构造期未预绘制，`ensureFullInterior` 缺少 `opts = {}` 默认参且未接入动态载客刷新；`30_materials.js` / `40_world.js` / `44_crowd.js` / `00_head.html` 在纹理与 `LatheGeometry` 腰胯衔接收口、HUD 透明与列表高度裁切上未闭环验证。
- 教训：
  1. 乘客态站台观演与乘它车属于自由体验流，不能被原无人车终点交班或后台 AI 清障干扰，但必须提供可主动收口的「结束运营日」控制；上下车门槛与乘梯物理必须对齐门相状态与模拟时钟。
  2. 驾驶界面与视觉重制应通过自动化端到端断言加无遮挡渲染截图双轨验证，及时发现如 `ensureFullInterior` 默认参缺失、立姿低模腰胯间隙、时刻表底行裁切，以及 `playStationPA` 打开 `#hudPa` 时又由 `playerCabToast` 在 `.toast-area` 触发同义「下一站」导致顶部居中双胶囊叠层等隐蔽问题；难度物理调整须在对应露天高架区间实测 `slip` 与制动距离曲线。
- 防复发：补充 `tests/unit/dynamics.test.js`、`tests/unit/session.test.js` 与 `tests/regress_quality.js` 覆盖运营日乘客隔离、故障零惩罚及 AI 清障记账、`warning`/`closing` 门控拦截与满座防穿模、乘梯模拟时钟、三屏首帧及接管非黑、高峰/大客流动态载客、精简模式 `#hudPa` 无重复吐司、16 号线雨天露天三档滑行/制动分化、ATO 78/B 封顶与单趟种子复现。

## L016 全网 39 线路（含方案 A+B：1/2/3/4/16/浦江线）物理信号音效视效全面重构与性能/回归收敛

- 状态：已解决
- 更新：2026-11-24
- 现象：全网重构前存在全局状态散落、WGS-84 线网曲线与越行线不足、多线共用单一动力曲线、3D 驾驶台交互与故障处置较浅、单一 PWM 音色孤立失真、车站模板单一且未作 Draw Call 深度合批（优化前 1/4 号线分别达 737/1727 Draw Calls），叠加 GIS 里程与编组动力学更新引发黄金基线（`full1`/`full4`/`full16`）旧期望漂移。
- 根因：缺乏统一 Store 契约与 ES 隔离构建检查；`mergeStationBoxes` 原先按 `zHalf` 双拆桶且跳过全部静态 `InstancedMesh`，世界 `EXTRUDE_CHUNK`/`WORLD_MERGE_CELL` 粒度过细叠加 `camera.far=5200` 导致 4 号线环线对侧与远距地面块大量入锥；`60_audio.js` `_triggerTtsFallback` 在无 `speechSpec` 回退终态时覆盖 `meta.src = 'none'` 而丢失 `'mp3-error'` 状态；此外还存在 `toggleATO` 在 AI 接管时未锁定 `manual_master`、`alightPassengerTrain` 缺 `so` 局部变量、切线换乘时 `clampWalk` 未判空的边界缺陷。
- 教训：大型跨模块重构应同步完善静态契约、资产三角形预算与稳态 Draw Call 预算监控；在修改世界/车站合批策略时须显式保护业务动画网格（PSD 滑门框、状态灯、扶梯/直梯及测试检索命名）；黄金基线变更必须逐站逐指标核实物理/GIS 成因后才可刷新。
- 防复发：建立 `05_store.js` v2 契约与 `scripts/typecheck.js`（115 文件 / 220 字段）；遵守 `build2.js` 字面量 `module.exports = { ... }` 约定、Blender `station-kit.json` 三角面 `<= 2200` 上限（实测 1300）及地下站 `station-kit:*` 四件套约束；`mergeStationBoxes` 取消 `zHalf` 并合批静态非命名非动画 `InstancedMesh`（保留 `station-kit:`/`kit-`、PSD 活动门框与状态灯）；补充 `tests/unit/audio.test.js`、`tests/unit/fuzz.test.js` 与 Phase 3–7 端到端/Soak/黄金回归校验。

## L017 视觉渲染遮挡/过曝收敛、AI 始发时刻对齐与全网长跑稳定性治理

- 状态：已解决
- 更新：2026-11-24
- 现象：全网重构后实拍视觉审计及专项回归暴露多项隐蔽问题：（1）天空盒球径 `4200` 超出相机 `far=2900` 致昼/暮天空全黑；（2）主驾仪表台 `podGroup` 子网格旋转轴不一致引发交叉撕裂与高眩光遮挡，雨刷停靠偏角斜插前窗，外罩 `noseCabMasks` 与未同步相机的 `window.__sim.advance` 使 `AC03` 视角呈窄缝，`bullet_crhc` 鼻锥与抛光 `MAT.rail` 导向条在暮色下产生底部白三角眩光，GoA4 短节车厢乘客 `z1` 上限越过 `eyePos` 造成左前乘客穿模，站台/隧道点光源及头灯双帧覆写致端墙与洞壁泛白；（3）选路/简报/引导 UI 存在暗字低对比、静态编组文案、简报底部快捷键裁切、全屏模糊遮罩、`120 km/h` 封顶速度盘、Chrome `scrollbar-width` 禁用自定义滚动条、`.door-ind` 关闭态 `0.2s` 过渡残留粉底以及 `80_ui.js` `#brStops` 误改格式（「19 站 · 途经 18 区间」）破坏 `regress_pa.js` 停站区间契约（「18 站」）；（4）`57_timetable.js` 对 `>120 km/h`（如磁浮/市域）改用三段加速估算后，`72_physics.js` `atoCommand` 仍以恒定 `1.3 m/s²` `ttSolveCruiseFrom` 反解巡航速度导致磁浮 ATO 被误压速至 `278–309 km/h` 进而超时；`52_ai.js` 始发待避后未平移运行图且 `aiServiceFor` 按无曲线直线估算运行时分，在 `54_aibody.js` 同步接入 `tailClearStaticLimit` 后使 4 号线海伦路—中潭路弯道区段 AI `aiP95` 由 `<=8s` 升至 `9s`；`49_cbtc.js` 站端防冲撞靶点未在反向（`dir < 0`）扣除 `trainLen` 致反向进站提前降速；`72_physics.js` NRM 模式误置 `atpWarn`、`73_flow.js` 换乘站到站未弹面板及 `60_audio.js` 缺少 `whineGain` 别名等。
- 根因：视觉参数分散在构建器与每帧同步（`50_train.js` `syncCabControls` 每帧重设 `720/1180` 覆盖 `70_core.js` 自适应调光；`42_stations.js` 缺 4 座地标主题与站台柱面特征；`40_world.js` 磁浮导向条沿用镜面钢轨材质）；测试脚手架 `advance()` 未调用 `updateCamera(0, true)`；`54_aibody.js` 原先仅查车头前瞻 `atpLimit` 而未衔接 `tailClearStaticLimit`，且 `52_ai.js` `aiServiceFor` 未把路线 `LIM` 弯道与车尾出清减速计入 AI 运行图时分；`49_cbtc.js` 站端靶点未对 `dir < 0` 扣减 `trainLen`，且 `atoCommand` 对 `path.vmax > 120` 高速非线性动力曲线误套用恒定 `1.3 m/s²` `ttSolveCruiseFrom` 压低巡航上限；简报 `#brStops` 文案未保持 `'N 站'` 契约。
- 教训：所有 3D 视效与 UI 改动除数值单测外必须经过多线路（地下/高架/GoA4/磁浮/地标站）无遮挡真实截图审计与像素射线定位；同一光源或状态量禁止跨文件双端互相覆写；测试辅助步进器若移动车辆必须同步更新相机；UI 文本改动必须核验既有 DOM 契约（如 `#brStops` 的 `'N 站'`）；AI 运行图排表时分必须与 AI 实际执行的曲线及车尾出清物理约束同源（前后双向速度包络积分 `aiEstimateLegTime`），才能同时保证接管安全与正晚点准点。
- 防复发：保留 `50_train.js` `noseCabMasks` 驾驶位隐藏集合、GoA4/有驾室按车长计算的 `z1`/`eyePos` 安全边界及水平贴窗台停靠雨刷；头灯与站台/隧道照明统一由 `70_core.js` 控制（含进出洞自动曝光过渡）；`00_head.html` 移除 `.door-ind .ic` 慢过渡以杜绝闭门残红，`80_ui.js` 保持 `#brStops` `'N 站'` 契约；`49_cbtc.js` 站端靶点按 `dir < 0 ? st.stopS - trainLen : st.stopS` 统一（附 `cbtc.test.js` 反向进站单测），`54_aibody.js` 叠加 `tailClearStaticLimit` 且 `52_ai.js` 使用 `aiEstimateLegTime`（直接采样 `route.LIM` 与 `tailClearStaticLimit` 做加减速双向积分，避免叠加 `atpLimit` 重复制动虚高与冗余裕量干扰 `golden.js` 4 号线前车追踪）排定 AI 运行图，`72_physics.js` `atoCommand` 仅在 `path.vmax <= 120` 启用 `ttSolveCruiseFrom` 按图压速；补充 12 部件 Blender 车站套件、全网 14 座地标主题、`tests/unit/fuzz_timestep.test.js` 及 `tests/perf_gpu_soak.js` 15 线切换 WebGL2 长跑压测。

## L018 屏蔽门高度/结构比例失真、门洞立柱误插、站端声屏障侵入与司机室相机过近遮挡车载屏幕

- 状态：已解决
- 更新：2026-11-25
- 现象：用户反馈屏蔽门高度与结构比例异常、司机视角距离前风挡过近且转动视角无法看清车载屏幕与驾驶台，以及地面 8 节编组站（如 1 号线莘庄）屏蔽门靠车头部分被一长块黑色挡板挡住。逐站无遮挡截图与三维坐标实测证实多处叠加缺陷：（1）`42_stations.js` `PSDGroup` 在半高安全门（名义 `1.50 m`）上方仍通长铺设上横梁、圆润扶手与跨门洞的凸出灰色驱动箱及灯舱，使总高飙升至 `1.92 m`（高过站台 `1.55–1.72 m` 站立乘客头顶），且开门时横梁与驱动箱横亘门洞正上方；（2）`PSDGroup` 沿站台每 `2.5 m` 盲插立柱未跳过门洞区间，导致黑色钢柱直接竖立在多道开门洞中央；门扇边框 `setOpen` 误将 `f[4]=0.09` 赋给 `scale.z` 致上下横框退化为 `9 cm` 短截且未随 `leafW` 缩放；地下全高屏蔽门（`psdH=2.05` + `headH=1.28` + 厚重深灰混凝土上墙至顶板）门楣外挂驱动箱与线路色带、导向灯箱及状态灯发生层叠穿插，高架全高门 `psdH=2.2` 偏高，且宽体磁浮（`3.7 m`）与市域动车（`3.3 m`）车体侵入标准 `PSD_X=4.06` / `PLAT_HALF=4.0` 站台限界；（3）高架站 `column_cap`（顶帽大构件）错置在 `pt+2.15` 齐眼高度，高架站 PIDS（`y=2.95` 底缘仅距站台 `1.50 m`）与站名牌在 `z=16` 重叠、导向牌与站名牌在 `z=-28` 重叠；（4）`50_train.js` `eyePos` 被前推至 `z=(goa4?9.76:9.48)+dz`（距 `podGroup` 屏幕仅 `0.11–0.21 m`、俯角 `-67°~-78°`），叠加 `75_view.js` 俯仰限位过窄（`pitch∈[-0.55, 0.35]`，`yaw∈[-1.25, 1.25]`），导致直视与最大低头均无法看全 ATP/HMI/TCMS 屏幕与 3D 按键；同时传统司机室左侧（`+hw`）为无窗实墙、GoA4 前扶手横杆（`y=2.15`）在低头看屏时横切仪表屏下缘；（5）`40_world.js` `buildAtGradeCorridors` 的车站排除区硬编码为 `s.s ± 76 m`，而 1/2/14 号线等 8 节编组站台半长为 `96 m`（`endRibZ=100 m`），导致地面站站头 `z∈[76, 96]` 与站尾 `z∈[-96, -76]` 生成长达 20 m、高 `3.14 m` 的暗色弧形声屏障与路基边墙（`x=±7.36..±7.62`）直接切入并完全遮挡车头/车尾屏蔽门（`x=±7.38`）。
- 根因：`PSDGroup` 未将半高门与全高门的顶梁/驱动机构/灯舱严格分流且缺少对门洞区间的立柱避让；门扇外框矩阵维度写错；高架柱帽与导向悬挂标高未按站台净空（`>=2.25 m`）和 Z 向排布校核；车站平台半宽与屏蔽门 X 坐标未按 `spec.carW > 3.0` 预留限界；`L017` 为规避 GoA4 乘客穿模将 `eyePos` 前移过多而未校核仪表屏视锥夹角、侧窗对称开孔与 GoA4 扶手标高；`40_world.js` `buildAtGradeCorridors` 遗漏了与 `tunnelRanges` 一致的动态 `route.platHalf` 站台长度适配。
- 教训：所有车站人因构件（半高/全高屏蔽门、门洞立柱、吊挂 PIDS/站名牌/导向牌、立柱装饰环与柱帽）以及沿线世界挤出构件（隧道、地面声屏障、路基边墙）必须统一以 `route.platHalf`/`st.platformLen`、站台面 `pt=1.06`、站立人高 `1.65–1.72 m`、列车门顶 `3.06 m` 及车宽 `spec.carW` 为基准校核净空、互斥与排除区间，且视觉巡检必须覆盖站台首尾端头（`±ph`）而不能只拍中段；调整司机室 `eyePos` 时必须同步验算直视、最大低头与左右转头三种视角下的屏幕/按钮视锥与侧窗、护栏遮挡。
- 防复发：半高安全门总高锁定 `1.48 m`（严格低于乘客头顶）且顶部横梁/扶手/色条仅建于固定玻璃段、门洞上方 100% 敞空、状态灯紧贴右侧固定门柱顶端；全高屏蔽门净高统一 `2.00 m`（平齐列车门顶 `3.06 m`），门楣内嵌驱动结构并垂直分离色带/导向灯箱/顶沿状态灯，地下门楣上方改用透明玻璃气窗加纤细竖挺；立柱仅布置于门洞两侧门框与固定玻璃段内部；门扇四边外框全宽按 `leafW` 生成；`carW > 3.0` 宽体车型自动内收岛式站台与外扩侧式站台 `extraHalfW`；`40_world.js` `buildAtGradeCorridors` 车站排除半长动态取 `Math.max(route.platHalf || PLATFORM_HALF, (s.platformLen || 0) * 0.5) + 6`（确保超出 `endRibZ = ph + 4`）；传统司机室退回 `eyePos=(-0.38*wScale, 2.32, 8.54+dz)` 并设左右双侧对齐外车窗的透明侧窗，GoA4 设为 `(0, 2.34, 8.96+dz)` 配合齐台面（`y=1.74`）低剖面扶手，`75_view.js` 视角限位放宽至 `yaw∈[-1.65, 1.65]`、`pitch∈[-0.95, 0.45]`。

## L019 跨模块系统性审计治理：UI/移动端防叠、评分散乱与硬核手感、整体道床/避雨/乘客穿模及工程规范收敛

- 状态：已解决
- 更新：2026-11-25
- 现象：对全库源码、文档与历史截图做系统性审查时发现四类横切质量缺口：（1）**UI/UX 冲突**：`67_onboard.js` 在沙盒、步行态仍可能弹出引导且 GoA4/ATO 场景仍硬提示“按 W”；`00_head.html` 在 `844×390` 触控横屏下长站名折行溢出、`#atsBtn` 压在底部牵引滑条或右上时钟框上、右下 `#atoBtn` 与触控盘重复、`#results .modal-actions` 粘性底栏盖住站间明细表；`76_ats.js` 在 28 站长线上竖排站名堆叠且邻近车次号挤成一串。（2）**玩法与评分口径不一**：`58_dynamics.js` 与 `65_session.js` 的 S 级门槛分别为 93 与 94 且结算未展示规则说明与能耗基准；长运营日 `penalties / n` 随趟数稀释扣分；`66_session_game.js` 越站仅折算 `5 m` 误差；`65_session.js` 注释与高速能耗公式对 `430 km/h` 磁浮失准；`73_flow.js` `drawSpeedChart` 对反向运行里程递减会画空；`72_physics.js` 硬核难度在地下段未调整黏着与制动握力，且 `physics()` 单函数膨胀至 385 行。（3）**3D 基础观感缺陷**：`40_world.js` 地下隧道与高架桥面统一铺设碎石道砟加轨枕且轨枕底面 `-0.33` 悬空于道床顶面 `-0.36` 上方 3 cm；`46_weather.js` 仅按 `y > -2` 判雨，高架/地面站台顶棚下与隧道口内穿棚落雨，且 `30_materials.js` `texRainGlass` 与 `50_train.js` `updateRainDrops` 使用加亮大圆点使前挡风玻璃雨滴像雪花球；`44_crowd.js` 站台乘客缺少颈部过渡且手臂距肩缘外浮 2.2 cm，`50_train.js` 车内坐姿乘客大腿底面 `yF+0.446` 穿入座垫顶面 `yF+0.4875`；`42_stations.js` 停车标单面双显导致背面出现镜像字。（4）**工程与文档卫生**：17 组单测直接刷出大段 JSON 难以一眼判绿；`docs/MAINTENANCE.md` 中 `MAINT-20261120-14` 排在 `-13` 之前；`README.md` 产物大小与 ATP 说明过期；重构后缺少阶段性本地 Git 检查点。
- 根因：多轮快速功能叠加时未在 UI/评分/3D 基础构件间建立单一事实源（统一评级函数、动态能耗基准、按高程分流道床与顶棚空间剔除），也未把移动端横屏与反向结算纳入常态视觉核验清单。
- 教训：新增模式或赛道必须共用单一评级门槛并在结算页自解释权重与基准；高程敏感的 3D 基础设施（整体道床 vs 有砟道床、隧道口与站棚避雨、停车标双面正向）必须显式建模物理边界而非全局一刀切；大型编排函数（如 `physics()`）应按职责拆为子步骤以维持可读性与零回归风险；全套单测应提供简洁聚合汇总入口。
- 防复发：统一导出 `gradeFromScore(score)`（`94/85/74/60`）与 `ruleSummary`，长运营日扣分下限锁定 `Math.max(penalties/n, penalties*0.5)`，越站记 `12 m` 误差与 `missedStops * 18` 满意度扣分，高速能耗改用 `<=120 / >120` 分段基准，并在 `dynamics.test.js` / `session.test.js` 固化断言；`72_physics.js` 硬核地下段启用 `0.80` 黏着与 `0.90` 握力修正（保持 `normal/easy` 标定基线零偏移以守住 `golden.js`）并拆出 `stepPhysicsAtp`/`stepPhysicsMotion`/`stepPhysicsStationAndPa`/`stepPhysicsDoorsAndDriveHud`；`40_world.js` 按 `y < -1.7 || y > 3.2` 分流混凝土整体道床（含承轨台与排水沟）与地面有砟道床（抬至 `-0.27` 埋置轨枕），`46_weather.js` 对站台雨棚与隧道口做逐粒子剔除与速度斜向雨丝，`30_materials.js`/`50_train.js` 取消加亮圆点改用透明竖椭水珠与细水痕，`44_crowd.js`/`50_train.js` 补全颈部、贴肩手臂与零穿模坐姿，`42_stations.js` 停车标改用双面正向贴图与背板；新增 `scripts/run-unit-tests.js` 聚合运行 17 组单测并接入 `package.json`。

## L020 站台乘客穿模（电梯/立柱/长椅/垃圾桶/楼梯井）及侧式换乘站客流与换乘走廊侵入正线轨行区

- 状态：已解决
- 更新：2026-11-25
- 现象：用户反馈乘客穿模且在轨道上行走。逐行核查 `44_crowd.js`、`43_stationx.js`、`42_stations.js` 与 `73_flow.js` 定位到五重叠加缺陷：（1）`44_crowd.js` 换乘客流（`tr_to_hall`/`tr_to_plat`）完全无视 `side`/`double_island` 拓扑，直接在 `x∈[-3.6,+3.6], z∈[ph-16, ph+28]` 的正线铁轨区间生成并往返 14 名换乘乘客（1 号线莘庄、3 号线金沙江路/中山公园等侧式换乘站开门或前视即见成群乘客踩轨行走），且侧式站下车转换乘乘客从 `x=-9.0` 径直斜穿列车/屏蔽门踩轨走向 `x=+1.25`；（2）`43_stationx.js` `buildTransferPassage` 在侧式站仍于双轨中央 `x=0` 建廊，且岛式换乘大厅宽 `W2=11.4 m`（`±5.7 m`）与侧向 `E`/`W` 支通道（伸至 `±10.3 m`）直接横穿双正线钢轨（`±5.72 m`）及列车包络（`±4.22 m`），同时中央导向立柱 `pz=96.6` 与 `44_crowd.js` `p.tz=97.2` 均硬编码为 6 节编组坐标；（3）`44_crowd.js` 未接入宽体车（磁浮/市域）动态 `platHalfW`/`sidePsdX`/`outerCx`，且 `startExchange()`/`startBoarding()` 固定向 `-X` 单侧登车而未按实际开门侧分流；（4）站台未向客流提供实体障碍物表，且扶梯避让中心误写为 `z=±44`（实际 `z=±47`）并忽略侧式站 `x=±9.32` 楼梯井、中央圆形电梯、立柱、排椅、垃圾桶（原 `z=±33` 紧贴 `z=±34` 立柱底座形成 20 cm 夹缝）、紧急柱与 `gantry_arm` 立柱，导致乘客原地或行走时频繁穿模；（5）`73_flow.js` `clampWalk()` 在侧式换乘站越过 `z>ph-1` 时把玩家从 `x=±9.1` 强行 `clamp` 至 `[-3, +3]` 瞬移落轨。
- 根因：换乘走廊建筑、客流状态机与玩家步行约束各自维护硬编码横纵坐标，未共享车站实际拓扑（`outerPlat`/`platHalfW`/`sidePsdX`/`outerCx`/`trPass`）和实体构件障碍物表，也未对移动路径做实时可行走区硬约束与侧向避障推离。
- 教训：所有位于车站范围内的建筑延伸（换乘通道、分流大厅、侧向门龛）、NPC 客流和玩家步行边界必须共享同一份由 `buildStation` 产出的站台包络与障碍物清单；任何建筑和人员不得落入正线列车限界（`±4.22 m` 以内为岛式安全芯，`±sidePsdX` 以外为侧式安全带）；向 `parts/*.js` 新增 `module.exports` 供 Node 单测直接导入时，必须把所有外部消费的符号（如 `StationCrowd`）一并导出以免 `build2.js` 隔离封装后外部不可见。
- 防复发：`43_stationx.js` 为侧式/双岛换乘站新增 `buildOuterTransferPassage`（严格沿 `-outerCx` 外侧站台延伸，轨行区 `x∈[-7.4,+7.4]` 零侵占），岛式站收敛 `W<=6.4`、`W2<=7.4`、侧向门改浅进深内嵌门龛（`|x|<=4.08 < 4.22`）并动态锚定 `pz=zM+5.6`；`42_stations.js` 将垃圾桶移至 `z=±31.5` 消除立柱夹缝并统一构建 `obstacles` 障碍物表（电梯/扶梯/楼梯井/立柱/长椅/垃圾桶/紧急柱/门架立柱/换乘护栏与中柱）；`44_crowd.js` 导出纯几何 `crowdWalkableXBounds` 与 4 轮侧向优先 `crowdResolvePoint`（连同 `StationCrowd` 一并导出），按 `70_core.js` 传入的真实开门侧分流上下客、让侧式换乘/离站走中线两侧净空道（`±0.86 m`）且每帧硬夹紧可行走区；`73_flow.js` `clampWalk` 同步改用 `so.trPass` 与 `crowdResolvePoint` 防玩家瞬移落轨或穿设施；新增 `tests/unit/crowd.test.js`（15 项断言）接入 `scripts/run-unit-tests.js`。

## L021 游戏接入小黑盒工坊小程序时打包链路与宿主约束冲突

- 状态：已解决
- 更新：2026-11-25
- 现象：把 `shanghai-metro` 接入 `@heybox/hb-sdk` 工坊小程序时连续出现四类阻断：（1）`hb-sdk build` 报 `UNRESOLVED_IMPORT: Could not resolve './05_store.js'`，因为 `parts/` 依赖 `build2.js` 的 `__metroDefine` 伪 CommonJS 隔离，直接拼接会残留 `require('./05_store.js')`；（2）产物校验报「构建产物必须包含入口 dist/index.html」，实际是 `00_head.html` 里的 `<link rel="icon" href="data:image/svg+xml,...">` 被 SDK 的 HTML 策略拒绝，错误信息被掩盖；（3）驾驶流程报 `STATION_KIT_DATA is not defined`，因为 `build2.js` 会把 `scripts/station-assets.js` 校验后的 `station-kit.json` 内联成全局；（4）运行期 `FXAAShader is not defined`，因为 `build2.js` 把 8 个 jsm 符号注入成全局，而 `parts/10_data.js` 只显式 import 了其中 7 个。
- 根因：`parts/` 是按 `build2.js` 的私有约定（排序拼接 + 伪模块注册表 + 全局注入）编写的源码，并非标准 ESM；新增第二条打包链路时只做了「拼接」，没有复刻它的模块边界、全局注入与产物策略约束。
- 教训：为同一份 `parts/` 增加第二种打包器时，必须逐条对照原打包器的隐含契约：模块判定与 `module.exports` 提升、`require` 解析、`STATION_KIT_DATA` 等注入的全局、以及宿主额外的 HTML/CSP 策略；新链路只能是「同步 + 复刻」，不能改写业务分片。宿主错误信息可能与真实原因不符（如缺 index.html 实为 favicon 策略拒绝），排查要按 HTML 策略与产物目录逐项二分。
- 防复发：新增 `miniapp/scripts/sync-parts.mjs` 作为唯一转换入口，复刻 `build2.js` 的模块判定（`module.exports` / 顶层 `export`）与 `__partDefine/__partRequire` 伪注册表、注入 `STATION_KIT_DATA`（走 `station-assets.readStationKit` 哈希校验）、显式补齐 `FXAAShader` 导入，并在生成入口页时剥离 `rel="icon"`；`parts/` 与 `build2.js` 保持零改动，两条产物同源。

## L022 移动端触屏事件穿透、键盘独占操作缺失、横竖屏布局重叠与小黑盒原生横屏适配

- 状态：已解决
- 更新：2026-11-25
- 现象：将游戏面向手机端（含小黑盒小程序与独立移动浏览器）横竖屏适配并做自动化点击命中与 9 场景截图审计时，发现七类实质缺陷：（1）`#hud` 设为 `pointer-events: none`，而 `#touch` 漏设 `pointer-events: auto`，在真机上点击底部触屏按键与滑条会直接穿透到 `<canvas>`（旧 `regress_p4.js` 通过 JS 合成 `.click()` / `dispatchEvent` 绕过了 CSS 命中检测）；（2）手机端缺少暂停（`Escape`）、视角切换（`C`）、下车步行（`F`）、步行移动（`WASD`）、故障处置/退行/指差/回正（`L/B/Y/R`）、环绕缩放（`wheel`）等全部非手柄操作入口，且 `#tEb` 漏挂 `.eb` 样式类、`#tNotch` 滞后一帧刷新；（3）横屏主菜单沿用单列堆叠导致选线列表与开始按钮掉出首屏，且紧凑设置条会硬截断 `#menuModeGroup`；竖屏主菜单 `#pickerStock` 带 `white-space: nowrap` 造成 `390 px` 横向溢出，且竖屏驾驶相机沿用横屏 `62°` 竖向 FOV 形成窄缝视野；（4）`00_head.html` 在 `@media (max-height:480px)` 中误用 `.hud-left .hud-sub:nth-of-type(n+3)`（实际计数所有 `<div>` 子节点），将 `目标距离 MA` 与 `门安全回路` 整批误隐藏；ATS 横屏抽屉中 `.ats-sub` 缺 `flex-shrink:0` 被压扁、`#atsList` 被压成 `0px`、`.ats-mid span` 误把内嵌 `.ats-tag` 撑成整行块级条、画布图例 `y=30` 与错行车次标签重叠；（5）对 WebGL `<canvas>` 上方叠层的 `.touch-tools button`、`.touch-card`、`#ats` 叠加 `backdrop-filter: blur()` 在 Chromium/SwiftShader 合成时触发整块按钮/卡片绘制丢失（退化成纯黑无字直角块）；（6）竖屏置顶 `#orientHint` 若不通过 `body.orient-hint-on` 为 `#menu`/`.hud-top`/`.hud-left` 预留顶部独立安全带，会直接压在 `.line-pill` 或底部 `.settings` 上；（7）小黑盒小程序尚未接入 `viewport.setDisplay`、`viewport.getWindowInfo`、`viewport_change`/`display_change`、`setNavigationBarStyle` 与前后台生命周期，且移动端默认 `quality: 'high'` 与 3× DPR 会给移动 GPU 带来过高片元负担。
- 根因：移动端触控最初仅按 `844×390` 横屏演示补了底部手柄原型，未做真实 `elementFromPoint` 命中校验、全键盘交互对等映射、安全区（`env(safe-area-inset-*)` + 小黑盒 `safeArea`）贯穿、竖屏兜底与横屏弹窗/抽屉逐屏视觉审查；同时缺少对 `backdrop-filter` 叠层 WebGL 合成与 CSS `:nth-of-type()` 语义的边界防范。
- 教训：
  1. 触控回归绝不能只靠合成 DOM `.click()`，必须对所有交互控件执行 `getComputedStyle(...).pointerEvents` 与 `document.elementFromPoint(cx, cy)` 真实命中校验，以及多分辨率（`844×390`、`667×375`、`390×844`）含安全区模拟的矩形重叠断言加无遮挡截图逐屏复核。
  2. 在全屏 WebGL `<canvas>` 上叠加高频切换/侧滑交互面板时，避免对子按钮与底部触控卡片重复施加 `backdrop-filter`，优先用高对比度不透明暗底 + `transform: translateZ(0)` 兼顾移动端帧率与合成稳定性。
  3. 接入小黑盒 `viewport.setDisplay` 必须按官方规范同时兼容 `0.9.x` 返回 `{ supported: boolean }` 与 `1.0.0` 计划迁移的 `Promise<void>`（加 `try/catch`、不直接解构、不把 `undefined` 当失败、退出横屏全屏时同时传 `{ orientation: 'portrait', fullscreen: false }`），并订阅 `display_change`/`viewport_change` 同步宿主退出按钮与安全区变化。
- 防复发：在 `00_head.html`、`70_core.js`、`74_hud.js`、`75_view.js`、`76_ats.js`、`80_ui.js` 补全 `pointer-events: auto`、安全区变量（`--safe-*`）、横屏一屏主菜单/紧凑 HUD/单行步行栏/可滚 ATS 抽屉、顶部快捷工具栏（视角/下车/ATS/横屏/暂停）、情境操作胶囊、步行虚拟摇杆（动态 `maxR`）、多指触控/双指缩放、竖屏独立安全带 `#orientHint` 与竖屏 FOV 补偿，以及移动端默认 `medium` 画质与 `<=2×` DPR 限幅；在 `miniapp/src/main.js` 接入小黑盒环境探测、浅色导航前景、安全区同步、自动/手动原生横屏切换与 `hide/show` 生命周期，并将 `miniapp/package.json` 平台声明扩展至五平台；新增 `shanghai-metro/tests/regress_mobile.js`（`npm run test:mobile`）固化真实命中、安全区、零重叠、摇杆步行、ATS 列表高度与宿主桥回归。

## L023 移动端 WebGL 卡顿且发糊（桌面后期管线与 DRS 叠加伤画质）与小黑盒赞赏码接入

- 状态：已解决
- 更新：2026-11-25
- 现象：用户真机实测手机端“又卡还不清晰”，并已在小黑盒开放平台开通微信赞赏码需要接入。逐项排查 `70_core.js`、`71_scene.js`、`30_materials.js`、`40_world.js`、`47_city_proto.js` 与 `50_train.js` 定位到手机端既卡又糊的四重叠加根因：（1）`initRenderer()` 默认开启 `logarithmicDepthBuffer: true` 且关闭 `antialias`，在手机 Tile-Based GPU（Apple GPU / Adreno / Mali）上逐片元写入 `gl_FragDepth` 会禁用硬件 Early-Z / HSR 引发 4–8× 过度绘制；（2）移动端默认 `medium` 档仍走桌面 14-pass `HalfFloatType` `EffectComposer` + 5 级 `UnrealBloomPass` + `OutputPass` + `FXAA`，造成高带宽离屏回写拖垮帧率，且 `FXAA` 会糊掉 3D 站名牌、PIS 与司机室文字；（3）帧率跌破 `DRS_SLOW = 20.5 ms` 后，`tuneDRS()` 将 `G.renderScale` 一路压至桌面下限 `0.62`，在 3× 屏手机上叠加拉伸造成严重模糊；（4）移动端仍保留 1024² `PCFSoftShadowMap`、`far = 2900`、8× 各向异性过滤、高密度远景城市/车站/AI 剔除距离，以及主菜单 `buildHero()` 90 栋未合批远景楼 + 60 fps 背景渲染。此外，小黑盒实验性 `hbSDK.user.showAppreciation()` 必须满足零参数、直接用户点击触发、仅 Android/iOS 显示、且按 `REQUEST_UNSUPPORTED`/`METHOD_NOT_FOUND` 隐藏入口而非硬报错。
- 根因：移动端与桌面核显（780M）直接共用了同一套深度缓冲、后期合成、阴影与 DRS 参数，忽略了移动 TBDR 架构“片上原生 MSAA 直出极快且锐利、多 pass HalfFloat 离屏极慢、Early-Z 禁用代价极高”的硬件特性；且横竖屏切换时仅读 `window.innerWidth/Height` 而未对齐 `<canvas>` 实际 CSS 盒尺寸。
- 教训：
  1. 移动端 3D 优化必须走“原生硬件 MSAA 直出 + 恢复 Early-Z（关闭 `logarithmicDepthBuffer` 并收敛 `near/far`）+ 保底锐利分辨率”的减 pass 路线，而不能靠 `0.62×` 激进降分辨率 + `FXAA` 掩盖高开销后期链路——后者只会同时把帧率和清晰度一起拖垮。
  2. 移动端 GPU / 触控环境识别绝不能仅用 `hasTouch && min(w,h) < 900`，否则带触摸屏的 Windows 笔记本在 `1280×720` 桌面窗口（`maxTouchPoints > 0`、`minDim = 720`）会被误判为手机而跳过桌面后期管线（触发 `regress_repairs.js` 的 `composer.passes` 空引用）。
  3. 接入平台实验性能力（如 `hbSDK.user.showAppreciation()`）须严格核对最新 Canonical 文档与本地 DevTools 宿主实现：不声明多余权限、不传参、直接绑定点击手势、区分不可用（自动隐藏入口）与瞬时失败（可重试提示）、不得将 resolve 误解为已打赏或已保存图片；`hb-sdk dev` 的 Chrome 浏览器预览宿主（`browser-dev-host`）未实现 `presentation.showAppreciation` 会返回 `REQUEST_UNSUPPORTED`，仅真实小黑盒 Android/iOS 客户端支持弹窗；同时全局 `#toastArea` 不可嵌套在 `#hud`（`opacity:0 / z-index:20`）内部，否则在主菜单、暂停、结算等非驾驶层触发的提示全部不可见，会造成“点击无反应”的假象。
- 防复发：在 `70_core.js` 引入 `IS_MOBILE_GPU`、`detectMobileGpu()`（依次判定宿主 `isMobileHost`、移动 UA、`(pointer: coarse)` 及 `hasTouch && maxDim < 980 && minDim < 540`，并同步复用于 `75_view.js` 与 `80_ui.js` 杜绝触屏笔记本误判）、`usePostComposer()` 与 `viewportSize()`，移动端启用 `antialias: true`、`logarithmicDepthBuffer: false`、`near=0.22/far=1600`、`PCFShadowMap`，`low`/`medium`（默认）跳过 `EffectComposer`/`Bloom`/`FXAA` 走硬件 MSAA 直出（仅用户手动选「精细」才启用后期），移动端按档位设清晰 DPR 上限（`low 1.5 / medium 2.0 / high 3.0`）并将 DRS 收敛为 `slow=29ms / minScale=0.80`；同步收敛移动端 512² `±38 m` 阴影、4× 各向异性、`190/310 m` 车站与 `0.68×` 城市 LOD 剔除、`200 ms` 驾驶台屏刷新、主菜单 36 栋楼与 `~22 fps` 节流；将 `00_head.html` 的 `#toastArea` 移至 `#app` 顶层（`z-index: 75; pointer-events: none`）并去除 `.toast` 的 `backdrop-filter` 与 `opacity: 0` 首帧延迟，保障主菜单/弹窗/赞赏反馈即时清晰可见；在 `00_head.html`、`80_ui.js` 与 `miniapp/src/main.js` 接入三处默认隐藏的 `[data-support="1"]` 赞赏入口并按 `REQUEST_UNSUPPORTED`（区分浏览器预览器与真机客户端）及错误码降级提示，并在 `tests/regress_mobile.js` 固化移动端直出 MSAA、清晰 DPR、主菜单 Toast 可见性与赞赏入口断言。
## L024 小黑盒赞赏入口在浏览器预览器中完全不可见

- 状态：已解决
- 更新：2026-11-25
- 现象：用户在 `hb-sdk dev` 预览入口中找不到「♥ 赞赏作者」按钮，平台后台「开启打赏」已打开。
- 根因：入口可见性门禁写成 `APPRECIATION_OS.has(osName)`（仅 `android`/`ios`），而浏览器预览宿主 `browser-dev-host` 的 `environmentInfo.operatingSystem.name` 在未显式传参时为 `unknown`，判定为 false 后入口被永久隐藏，用户没有任何反馈。
- 教训：平台能力可用性不能只靠「平台枚举白名单」正判；宿主可能返回 `unknown`。默认可见、按明确不支持清单隐藏，并把失败原因通过可见 Toast 说明，比静默隐藏更可诊断。
- 防复发：改为 `NON_APPRECIATION_OS`（windows / macos / ohos / linux）黑名单隐藏，`unknown` 保留入口；`openAppreciation()` 捕获 `REQUEST_UNSUPPORTED`/`METHOD_NOT_FOUND` 时按运行模式给出区分提示（浏览器预览器 / 真机客户端），并打印 `appreciation gate` 诊断日志；`regress_mobile.js` 保持入口默认隐藏与点击触发断言。

## L025 隧道右侧空间逼仄、信号灯侵限穿模及箱涵过渡与明挖洞口切片失真

- 状态：已解决
- 更新：2026-11-26
- 优先级：高。
- 现象：用户反馈「建议调整一下隧道比例，第一时间看信号灯总感觉穿模了，隧道右边是不是有点太靠近铁轨了」。结合三维几何计算与 10 组基线截图审计定位到六重叠加根因：（1）`48_signals.js` 地面信号机直接置于 `lat = ±(TRACK_LAT + 1.55)`（距轨中仅 `1.55 m`），且灯箱宽 `0.52 m`（内缘落至 `1.29 m`），直接侵入 `3.0 m` A 型车（半宽 `1.50 m`）车体 `21 cm` 及 `3.3 m` 市域动车（半宽 `1.65 m`）车体 `36 cm`，且圆洞内采用直立落地立柱斜插下弧暗缝，在侧式/双岛站台还落入 `7.38 m` 屏蔽门与站台板；（2）`40_world.js` 整体道床 `slabProfile` 顶面在 `±5.90 m` 即开始下坡并在 `±6.60 m` 截断（而外轨中心在 `6.44 m`、承轨台外缘达 `6.64 m`），有砟道床 `bedProfile` 顶宽 `±5.90 m` 也短于外侧轨枕 `6.97 m`，造成左侧道床宽达 `4.45 m` 而右侧仅余 `16 cm` 随即坠入暗沟，极大放大「隧道右边太靠近铁轨」的压迫感；（3）盾构圆洞 `boreR = 3.05 m` 且下弧在 `y = +0.92 m` 被提前切直连向 `±1.89 m`、照明仅靠左侧浮空 LED 带与设于 `lat = 0, y = 7.4 m`（两洞之外！）的 `tunnelLights`，使右侧管片一片漆黑紧贴外轨，同时宽体 CRHC（`3.3 m`）未动态扩径，地下吊弦 `6.00 m` 刺穿 `5.60 m` 拱顶；（4）`42_stations.js` 地下岛式站台端墙外翼墙（`SIDE - TRACK_LAT - 1.4`）内伸至 `±7.12 m`（距轨中仅 `1.40 m`），直接侵入 A 型车 `10 cm` 与 CRHC `25 cm`；（5）`40_world.js` `extrudeAlongChunk` 误用 `Math.floor((i1 - i0) / step) + 1` 导致奇数跨度少画末端一环，`buildTunnels` 箱涵（`±8.8 m`）切换至双洞圆形盾构缺少混凝土始发隔墙，疏散标牌在箱涵段悬空，且 `buildPortals` 未区分地下站端头与明挖出入洞口，在明挖洞口 U 型槽下坡段又被 `buildGround` 的 `y = -0.05 m` 地面平面横切掩埋轨道与下部洞门；（6）`71_scene.js` 地下始发站首帧 `sun.intensity` 沿用日照满强，导致黄昏斜阳穿透隧道壁形成橙棕斑带。
- 根因：轨道道床、盾构圆洞/明挖箱涵、车站端墙、明挖洞门地面开洞、信号灯安装与动态隧道照明各自硬编码横向/竖向常量，未建立以 `TRACK_LAT` 与 `route.spec.carW`（及曲线最大超高 `0.08 rad`）为基准的统一限界事实源与自动化净空单测。
- 教训：
  1. 隧道与轨旁设备（信号灯、道床肩宽、疏散平台、电缆台座、站端洞口、明挖声屏障与 U 型槽）必须共用单一几何限界函数，并同时按最大车宽 `carW` 与最大曲线超高 `0.08 rad` 做静态和动态包络校核；盾构圆洞内的信号灯应采用紧贴管片右壁的短壁挂悬臂（而非远伸长臂或直插底缝的落地杆）。
  2. `buildPortals` 与地面开洞必须显式区分「真正出地面明挖洞口（邻点 `y >= -1.7`）」与「地下车站端头（邻点 `y < -1.7`）」，且地面开洞须沿洞内下坡持续至隧道顶板完全沉入地面以下（`y + boxH < -0.25`），否则 `y = -0.05` 地面平面会在门洞处横切轨道。
  3. 视觉问题修复必须经首人称驾驶位、车外限界 FreeCam 与跨车型无遮挡截图多轮盲审闭环，避免只凭数值想象认为「已远离车体」。
- 防复发：在 `40_world.js` 引入统一 `tunnelGeometrySpec(route)`、`isDaylightPortalEnd`、`isTunnelBoxAtS`、`tunnelContextAt` 与 `collectPortalGroundCutouts`，将标准/CRHC 盾构半径扩至 `3.55 / 3.76 m`（完整圆弧落底 + 墙到墙满铺混凝土仰拱底板 + 双侧贴壁导光带与右侧电缆台座/托架）、明挖箱涵扩至 `±9.65 / ±9.86 m × 6.45 m` 并补齐缓存式双洞混凝土始发隔墙与明挖洞门/地面开洞；加宽整体道床至 `±7.24 m`、有砟道床至 `±7.05 m`、地面声屏障至 `±8.50..8.86 m` 并收短地下吊弦至 `0.85 m`；在 `48_signals.js` 引入紧凑灯箱（`0.38 × 1.12 × 0.22 m`）与 `signalPlacementFor`（圆洞短壁挂悬臂贴右壁 `boreR - 0.50`、箱涵/岛式站外侧立柱、侧式/双岛站台退避至双线中央立柱）；在 `42_stations.js` 拓宽地下站端墙外门柱至 `TRACK_LAT + 2.80 + extraHalfW`；在 `70_core.js` 将 `tunnelLights` 移入当前股道单洞拱顶并在 `71_scene.js` 地下始发首帧预降日照；新增 `tests/unit/tunnel_clearance.test.js`（78 项多车型限界与洞口开洞断言）接入 `scripts/run-unit-tests.js`。

## L026 小黑盒小程序随包真声报站压缩、64 字节上传 Key 与 COS 远端路径校验约束

- 状态：已解决
- 更新：2026-11-26
- 优先级：中。
- 现象：根目录 `pa_audio/` 共 1,117 段真声报站（353.65 MiB）远超小黑盒小程序 Web 产物 `100 MiB` 总大小上限，导致小程序此前只能降级离线门音 + TTS；若直接将中文文件名原样放入 `miniapp/dist/`，还会触发 `@heybox/hb-sdk/miniapp-publish` 的 `ACTIVITY_UPLOAD_KEY_MAX_LENGTH = 64` UTF-8 字节路径长度校验失败（前缀 `/u/<alias>/<10位session>/` 已占约 22–30 B）。此外，实际执行 `hb-sdk remote deploy` 线上上传时，即便本地 `miniapp-publish` 校验通过，小黑盒远端 CDN 上传接口 `/bbs/app/api/qcloud/cos/upload/info/v2`（`scope=activity`）也会在首批文件直接拒绝 `pa/<LL>/<NNN>.m4a` 并返回 `msg=错误的文件路径`；同时 Windows 下小写盘符 `e:\` 调用 `hb-sdk build` 会与 Vite 规范化的大写 `E:\` `outDir` 触发大小写不匹配报错。
- 根因：原声素材全部为 `44.1 kHz / 纯立体声（Stereo）/ 128 kbps CBR MP3`，地铁单声道人声播报被双声道冗余占去约一半码率，且包含当前未开放游玩的 21/22 号线（74 段 / 18.66 MiB）；`60_audio.js` 原先直接按中文相对路径拼接 `pa_audio/<encoded>`，缺少面向小程序短路径的只读映射层；而小黑盒 `scope=activity` 远端 COS 路径校验不接受 `.m4a` / `pa/<LL>/` 形态，须采用标准 `.mp3` 与 `assets/` 路径形态。
- 教训：
  1. 面向小黑盒打包静态音频资产前必须同时通过本地双门禁（`validateUploadTotalSize` 精确 `100 MiB`、`validateMiniappUploadPathLengths` 完整 Key `<= 64` UTF-8 字节）与远端 CDN `/bbs/app/api/qcloud/cos/upload/info/v2` 路径/扩展名验收，不能仅凭本地预检通过就认定远端可上传。
  2. 为语音类资产瘦身并兼顾小黑盒 COS 路径校验与五端原生 `<audio>` 兼容时，优先采用标准 MP3 单声道（`libmp3lame`，`24 kHz / 32 kbps / highpass=80Hz`）并输出至单层 `assets/pa<LL>-<NNN>.mp3`（19 B），不仅避免 `.m4a` 被 COS 拒绝，体积还比 AAC 32k 更省约 6.1 MiB（83.95 MiB），同时严格保留根目录 `pa_audio/` 128k 原声不动保障桌面离线版体验；Windows 下执行 `hb-sdk build` / `remote deploy` 须统一使用大写盘符 `E:\...` 作为 `cwd`。
- 防复发：新增并更新 `miniapp/scripts/build-pa-audio.mjs` 仅将可玩 1–18 号线（1,043 段）增量压制为短 ASCII 路径 `miniapp/public/assets/pa<LL>-<NNN>.mp3`（19 B，总计 `83.95 MiB`，整包 `86.19 MiB / 100 MiB`，内置 `95 MiB` 预算、`28 B` 路径门禁与旧 `public/pa/` 自动清理）并输出 `src/pa-map.generated.json`；在 `59_audio_synth.js` / `60_audio.js` 新增纯函数 `resolvePaAudioUrl`（优先本地挂载目录 → 小程序 `window.__PA_AUDIO_URL_MAP__` → 桌面默认 `pa_audio/`），并在 `sync-parts.mjs` 自动内联映射表；补充 `tests/unit/audio.test.js` 映射优先级断言并将 `public/assets/pa*.mp3` 纳入 `miniapp/.gitignore`。

## L027 移动端天空球被远裁剪面裁黑与小黑盒加载完成 OOM 闪退

- 状态：已解决
- 更新：2026-11-26
- 优先级：高。
- 现象：用户实机反馈两个问题：（1）手机横屏驾驶 1 号线驶向外环路等高架/地面区段时，前风挡与侧窗大片天空区域出现巨型黑色块，仅屏幕最左/最右边缘透出蓝天；（2）小黑盒小程序部分设备进入线路加载到 100% 完成瞬间即直接闪退回宿主 App。
- 根因：
  1. **天空球远裁剪面冲突（回归 L018）**：移动端在 `70_core.js` 将 `camera.far` 收窄为 `1600`，但 `30_materials.js` `createSky` 天空球半径仍硬编码为 `2200`（`2200 > 1600`），导致视锥中央 `|θ| < 43.3°` 的天空球全部落于远裁剪面之外被硬件裁黑，仅宽屏最左右边缘满足 `2200·cosθ < 1600` 才显示蓝天。
  2. **加载收尾 1.0–1.5 GB 内存峰值触发移动端 WebView OOM/Jetsam 强杀**：实测 1 号线（28 站）加载后几何缓冲达 `710.5 MB`（2,313 万顶点）、258 张 2D `<canvas>` 贴图占 `215.1 MB`（含 Mipmap `285.8 MB`）、JS 堆 `800 MB`；11 号线（38 站）更达几何 `960.4 MB` + 2D Canvas `292 MB` + JS 堆 `1.07 GB`，主要来自四处隐蔽膨胀：
     - `42_stations.js` `mergeStationBoxes` 把每个原本只需 1 次 draw call 的 `InstancedMesh` 按实例数逐个克隆展开成非索引顶点数组（单站 `14.7 MB`，28 站暴涨 `440 MB`）；
     - `50_train.js` `mergeLocalBoxes` 对单网格桶也执行 `toNonIndexed()/clone()`，且 136 节车厢（16 列 AI 车 + 玩家车）的转向架（`45.8 MB`）、鼓形侧墙（`13.6 MB`）、车顶/空调/受电弓（`25+ MB`）及 7 节同构中车客室均未共享缓存（合计 `145.8 MB`）；
     - `40_world.js` `mergeWorldStatics` 对 `extrudeAlong` 索引条带强行调用 `toNonIndexed()` 将顶点缓冲放大 3.5–4 倍（`103.8 MB`）；
     - 28–38 座车站的全部 2D `<canvas>` 站名牌/门楣/侧墙牌/换乘牌/PIS 均以桌面 2K 分辨率常驻（`215–292 MB`）且跨线不清理，叠加移动端缺少 `webglcontextlost` 保护与菜单 `hero` 场景未释放。
- 教训：
  1. 调整 `camera.far` 或天空盒尺寸时必须用单元测试锁定 `skyRadius < min(mobileFar, desktopFar)`，防止桌面/移动分档再次引入远裁剪面裁黑。
  2. 几何合批函数（车站/世界/车厢）严禁把已硬件实例化的 `InstancedMesh` 反向展开成顶点副本，严禁对单网格桶克隆共享 `SHAPE_CACHE` 几何，并须按索引态分桶保留 `index` 缓冲；移动端程序化 2D Canvas 纹理须按设备缩放并随切线释放，控制整线内存远离 WebView 强杀阈值。
- 防复发：将 `createSky` 球径收窄至 `900`；在 `30_materials.js` / `43_stationx.js` 新增移动端 0.5× 逻辑坐标画布缩放 `cv2dScaled` 与按贴图引用双向清理 `MAT._sub`/`MAT_CACHE` 子材质的 `evictRouteCaches`（杜绝切线后遗留指向已清零画布的空材质）；在 `31_shapes.js` 将移动端 `RBOX` 圆角分段收敛至 `1` 并将 `42_stations.js` 站台排椅接入 `addFacilityInstances`；重构 `mergeStationBoxes`、`mergeWorldStatics`、`mergeLocalBoxes` 与 `pushGeo`/`flushGeoBuckets` 保留 `InstancedMesh`、单网格共享与索引几何；在 `50_train.js` 对侧墙、车顶、空调罩、转向架、受电弓、车门与同构客室实施 `SHAPE_CACHE` 共享；在 `70_core.js` / `71_scene.js` / `80_ui.js` / `05_store.js` 补齐 `webglcontextlost` 恢复、移动端进线释放 `hero` 场景与安全重建；在 `tests/unit/repairs.test.js` 固化 4 组自动化断言。

## L028 鸿蒙/移动端小程序随包报站无声（同源 `sm_settings` 持久化 `voice:'off'` 致「静音字幕」、`<audio>` 手势拦截与 COS `octet-stream`）

- 状态：待验证
- 说明：已根据用户真机反馈「报站字幕告诉我静音字幕」锁定直接根因为同源 `localStorage['sm_settings']` 持久化了 `voice:'off'`（`!AUDIO.voiceOn` 导致 `playStationPA` 直接提前返回且暂停菜单无开关），已完成迁移与交互修复待真机最终确认。
- 更新：2026-11-26
- 优先级：高。
- 现象：真机进入驾驶后，顶部报站字幕条亮起并显示标签「**静音字幕**」，列车电机与门音正常出声，但全程无报站语音。
- 根因：直接根因 + 底层兼容隐患叠加：
  1. **直接根因（`AUDIO.voiceOn === false` 提前返回）**：全仓仅 `60_audio.js` 在 `!this.voiceOn` 时将 `#hudPaTag` 渲染为「静音字幕」，并在 `playStationPA` 直接 `return meta` 跳过一切音频加载与播放。小黑盒跨版本升级共享同一 `activity.xiaoheihe.cn` 的 `localStorage['sm_settings']`；用户在旧版 `1.0.0`（无随包原声）关闭语音或在手机横屏窄横向滚动 `.settings` 栏（右侧渐隐遮罩紧邻「开始值乘」）误触「关闭」后，`voice:'off'` 被永久持久化；而驾驶中「暂停」弹窗（`#pause`）仅有音量/画质/震动而**没有语音报站开关**，出乘简报仍显示「真声 MP3：全程原声」，且顶部「静音字幕」不可点击，导致玩家误判为报站坏掉且无法在局内开启。
  2. **移动端 WebView 音频管线隐患（已于 `1.1.1` 同步根治）**：旧版在 `requestAnimationFrame` 新建 `new Audio(url)` 易触发鸿蒙 ArkWeb / Android / iOS `NotAllowedError` 且被静默吞掉；小黑盒 COS 对 `.mp3` 返回 `Content-Type: application/octet-stream`；`hide/show` 与 `visibilitychange` 曾存在 `_paPaused` 未对称复位问题。
- 教训：
  1. 排查「有字幕无声音」时必须先核对字幕左侧状态标签（`静音字幕` / `离线TTS` / `下站预告`），`静音字幕` 直接证明 `AUDIO.voiceOn === false`；任何会影响核心体验的持久化开关（如 `voice:'off'`）必须在局内暂停菜单可见可调、在简报与 HUD 明确提示，并在新增重大能力（如 v1.1 首次随包原声）时像 `qualityManual` 一样仅保留带显式 `voiceManual` 标记的手动关闭。
  2. 移动端小黑盒小程序随包报站继续走标准 `.js` 按需分块 + 已激活 Web Audio `AudioContext.decodeAudioData()` 直出，确保开启语音后在五端均零手势拦截、零 MIME 拒播。
- 防复发：在 `80_ui.js` 比照 `qualityManual` 引入 `voiceManual`（清理无显式标记的历史遗留 `voice:'off'`）、新增 `setVoiceSetting` 同步主菜单 `#voiceGroup` 与暂停弹窗新增的 `#pVoiceGroup`（`00_head.html`）、支持直接点击顶部琥珀色「静音字幕 · 点此开启」胶囊即时开启并调用 `AUDIO.replayLastMutedPA()` 补播当前站广播、在出乘简报提示静音状态；在 `66_session_game.js` 补齐「继续运营日」音频解锁；移除 `60_audio.js` 临时字幕后缀，保留 Web Audio JS 分块直出并在 `tests/unit/audio.test.js` 与 `tests/regress_mobile.js` 固化断言。

## L029 16号线大站车提速、乘客乘降死锁、ATO 130%加力、退行授权按钮缺失、倍速与2026.12票价系统

- 状态：已解决
- 更新：2026-11-27
- 优先级：高。
- 现象：玩家集中反馈 6 项问题：（1）16 号线大站车发车为 `05:50` 且龙阳路—新场开成约 30 分钟“龟爬”；（2）部分乘客在站台柱椅/门洞前一直不上车，关门还扣 2 分；（3）ATO 出现 `130%` 越界牵引（被误以为「加力模式」）；（4）找不到申请退行的 `B` 键按钮，冲标后被迫硬开成越站车；（5）缺少仿真倍速；（6）希望加入上海地铁 2026 年 12 月 1 日起施行的最新票价体系。
- 根因：
  1. **16 号线大站车沿用普通车时刻与时分**：`62_services.js` `full16` 的 `express` 变体未覆盖 `start: '07:00:00'` 与快车专属 `runTimes`，沿用普通车 `05:50` 发车和全站站停 1,764s 区间总时分，`atoCommand` 的 `ttSolveCruiseFrom` 按图反解后故意把 120 km/h 列车压到 ~50 km/h；`10_data.js` / `15_official.js` 的 `l16e` 也存在同样问题。
  2. **乘客上下车目标点与门洞穿模死锁**：`44_crowd.js` `startExchange()` 未用 `crowdResolvePoint` 校验下车终点 `(tx, tz)` 且 `board` 乘客直线斜插穿障并与 `|z - tz| < 0.95` 门洞窗口互斥，遇到柱椅反复顶回永久卡在 `remaining > 0`，又因 `closeDoors()` 仅看 `!cs.done` 而每站误扣 2 分。
  3. **ATO 越界出力**：`72_physics.js:769` `atoCommand()` 返回上限误写为 `1.3`，且 `58_dynamics.js` `splitTraction()` 未对正反手柄截断至 `[0, 1]`，导致 HUD 与触屏均显示 `牵引 130%`。
  4. **退行按钮条件写反**：`75_view.js:316` 误用 `if (G.respotNeeded)`（仅欠标前移为真）而非 `G.stopStatus === 'overshoot_auth'`，导致触屏冲标时退行按钮从不出现，桌面端也无醒目点击入口；`75_view.js` 触屏级位标签曾读取上一帧未刷新的 `G.drive.label`，导致点击 `+` 后瞬时仍显 `'N'`。
- 教训：
  1. 交路大站车/跳停变体必须显式配置独立的 `start` 与跳停区间 `runTimes`，不能直接继承站站停 `OFFICIAL_RUN_NETWORK`；`splitTraction()` 与 HUD/触屏读数须统一钳制手柄在 `[-1, 1]` 并基于实时 `G.notch` 渲染级位。
  2. 站台 NPC 寻路除碰撞推离外，还须对目标终点做可站立校验，并配备两段式过道绕障与卡死超时收口；触屏/桌面情境动作的条件与文案须直接锚定状态机终值（`overshoot_auth` vs `short`）。
  3. 高倍速仿真须保留默认 `1×` 固定子步路径零漂移（保障金标准基线），并在手动驾驶近站对标时自动降回 `1×`。
- 防复发：完成 `05_store.js`、`16_fare.js`、`10_data.js`、`15_official.js`、`44_crowd.js`、`58_dynamics.js`、`62_services.js`、`70_core.js`、`72_physics.js`、`73_flow.js`、`74_hud.js`、`75_view.js`、`80_ui.js`、`00_head.html` 修复，新增 `tests/unit/fare.test.js`、`tests/regress_feedback.js` 并扩展 `crowd`/`dynamics`/`timetable` 单测，三端构建、金标准校核与全链路回归均已通过。

## L030 驾驶领薪与乘客购票/月票核销经济闭环、跨月余额保护与防重发约束

- 状态：已解决
- 更新：2026-11-27
- 优先级：中。
- 现象：在已有 2026.12 票价体系基础上，玩家缺少通过驾驶执勤赚取工资、购买单程票/月票/日票/电子计次票、以及当乘客在站厅自助售票机（TVM）或步行态随时购票并在出站时自动核销的闭环。
- 根因：原 `16_fare.js` 仅记录自然月内刷卡消费额 `spent` 与节省额 `saved`，且跨月读取时直接整对象丢弃重建；`finishService()` 与 `sessionCommitLeg()` 未计算并发放驾驶薪酬；`#fareModal` 只有查询和记账演示功能；站厅 3D TVM 未接入 `nav` 交互锚点。
- 教训：
  1. **跨自然月状态与经济数据必须分离重置**：自然月翻篇只可归零 `spent` / `saved`（月累计满 90 元 9 折门槛），玩家的钱包余额 `balance`、已购有效月票/日票/计次卡及未核销单程票库存必须跨月永久保留，且 UI「重置月累计」需传入 `keepEconomy: true` 防止误清玩家资产。
  2. **薪酬发放必须幂等与沙盒隔离**：`sandbox` 练习模式与零停站中断不发放薪酬，单趟 `G.dutyPaid` 与运营日 `s.phase` 须保证重复调用 `finishService()` / 切换结算界面不重复入账。
  3. **乘客核销与回归兼容**：出站结算应严格遵循「全段覆盖月票/日票 > 双向单程票 > 电子计次票扣次 > 钱包余额（含月满 90 元 9 折）」优先级；余额不足时采用体验放行并提示欠额，既不阻断既有无票乘车测试也不破坏 `regress_mobile.js` 主菜单布局（复用既有 `#fareQueryBtn` 展示实时余额）。
- 防复发：在 `16_fare.js` 实现 `calcDriverEarnings`、`creditDriverPay`、`PASS_CATALOG`、`buySingleTicket`、`buyTransitPass`、`settlePassengerTrip`、`mergeImportedFareWallet` 与节点端内存降级状态；在 `05_store.js` / `types/metro.d.ts` 双边声明 `dutyPaid` / `lastDutyPay`；在 `tests/unit/fare.test.js` 与 `tests/regress_feedback.js` 固化防重发、跨月留存、购票/月票优先核销与 HUD/Escape 全链路断言。

## L031 上车买票门禁、¥100 赊账免除与负余额开车抵消规则及跨阶段测试隔离

- 状态：已解决
- 更新：2026-11-27
- 优先级：中。
- 现象：仅在出站结算扣费无法阻止“有钱不买票直接上车”；同时未买票且余额不足的玩家需要允许在限额内免除并记为负余额、上限 100 元、挣钱后自动抵消。此外，上线后首次全量复跑 `tests/regress_quality.js` 时，`step1` 磁浮运营日发薪写入了 `localStorage` 正余额，导致紧随其后的 `step2` 在未购票态按新规则被正确拦截在 AI 车门外。
- 根因：`enterTrainCar` 原先无前置检票，且 `normalizeFareWallet` 使用 `Math.max(0, balRaw)` 截断了负余额、初始启动金为 ¥20；多步骤端到端测试（如 `regress_quality.js`）若在同一浏览器上下文跨阶段复用，前一阶段产生的驾驶薪酬会使后续无票上车场景命中“有钱不买票禁止进车厢”规则。
- 教训：
  1. 进车厢前置检票须严格区分三种经济状态：**持票/有效票卡直接放行**、**有钱（`>= minFare`）但未购票禁止进车厢并弹出购票提示**、**没钱在 `-MAX_OVERDRAFT_LIMIT`（`-100`）内免除并提醒出站记负，超限严格禁止进站与赊账买票**。
  2. 负余额状态须在 `localStorage` 持久化并跨自然月保留（不可翻月逃债），同时随 `creditDriverPay` 自动优先抵消欠款。
  3. 包含多个独立测试阶段的浏览器端到端回归，须在阶段切换处清理 `sm_fare_wallet` 以免阶段 1 发薪污染阶段 2 初始态。
- 防复发：在 `16_fare.js` 设 `DEFAULT_START_BALANCE = 0`、`MAX_OVERDRAFT_LIMIT = 100`，新增 `lineMinBoardingFare` / `canBoardTrainWithTicket`，支持单程票赊账/超程补差、负余额持久化与薪酬抵消；在 `73_flow.js` `enterTrainCar` 与 `clampWalk` 步行进门处拦截无票人员并在按 `E` 键时自动呼出带 `#fareGateNotice` 的售票中心；在 `00_head.html` / `74_hud.js` / `80_ui.js` 同步欠款红字提示；在 `regress_quality.js`、`fare.test.js`（77 项）与 `regress_feedback.js` 完成隔离与全链路验证。

## L032 小黑盒小程序缺少隔离本地/账号云端持久化及移动端 WebView 文件导出受限

- 状态：已解决
- 更新：2026-11-27
- 优先级：中。
- 现象：小黑盒小程序此前仅写入浏览器 `localStorage`，虽可在单机保留部分进度，但在清理 App 缓存或换机重装后容易丢档，且未接入 `hbSDK.cloud.storage` 跨设备云存档；同时菜单「导出/导入存档」在手机端依赖 `<a download>` 文件流而无法方便保存与迁移。
- 根因：`miniapp/package.json` 仅声明 `storage` 未声明 `cloud_storage` 与 `clipboard`，`miniapp/src/main.js` 未同步 `sm_career`/`sm_fare_wallet`/`sm_settings`/`sm_session_v1`；原 `mergeImportedFareWallet` 采用 `Math.max(cur.balance, imp.balance)` 会在新设备空白钱包（`balance=0`）合并云端负余额时抹掉欠款；`hbSDK.cloud.storage` 单 key 有 `16 KB UTF-8` 上限。
- 教训：
  1. **水合期禁止反向回写与负余额防抹除**：宿主水合调用 `applyExternalSaveSnapshot()` 时须加 `_hostSaveSuppressed` 开关防止触发 `markDirty` 循环；新设备空白钱包 `isPristineFareWallet` 须完整继承远端负余额欠款与票卡。
  2. **云端 16 KB 预算自适应裁流水**：`buildCompactSavePayload({ maxBytes })` 在超出预算时仅依次裁剪 `incomeLog` / `trips` 等历史展示流水，优先完整保留成绩、钱包余额、有效月票/单程票与偏好设置。
  3. **多级容错**：云存储遇到 `UNAUTHORIZED` 静默降级至 `hbSDK.storage` + `localStorage`（并在切回前台时重检），遇 `VERSION_CONFLICT` 自动先拉再合并重试，切后台 `hide`/`visibilitychange` 立即强制落盘；移动端小程序「导出/导入」切换为 `hbSDK.device.setClipboard` + `#saveCodeModal` 存档码弹窗，桌面端继续保留原文件导入导出。
- 防复发：声明 `miniapp/package.json` `cloud_storage`/`clipboard`；在 `16_fare.js`、`66_session_game.js`、`67_onboard.js`、`75_view.js`、`80_ui.js`、`00_head.html`、`miniapp/src/main.js` 实现宿主存储桥与存档码 UI；在 `fare.test.js`（78 项）与 `regress_feedback.js` 固化负余额迁移、`15.2 KB` 压缩与 `#saveCodeModal` 闭环回归；`v1.3.0` 已连同 `L029`～`L032` 通过 `hb-sdk remote deploy` 提交小黑盒审核（见 `MAINT-20261127-06`）。

## L033 新增每日签到（每天领取 ¥10）需防同日重领并接入负余额抵消与云端合并

- 状态：已解决
- 更新：2026-11-27
- 优先级：低（体验/经济补充功能）。
- 现象：除驾驶值乘领薪外，玩家需要每日登录签到直接领取 ¥10 乘车金，既可用于购买单程票/月票，也能帮初期或欠款玩家加快抵消负余额。
- 根因：若签到仅做前端点击加钱或按 `totalEarned` 判定，会出现同日反复刷钱、换设备云同步后重新可领、仅签过到却被误判为空白钱包 (`hasMeaningfulLocalProgress` / `isPristineFareWallet`) 而被覆盖或漏同步，以及签到日历未统一按本地 `YYYY-MM-DD` 对齐等问题。
- 教训：
  1. **纯函数按本地日历防重与连签**：在 `parts/16_fare.js` 提供 `fareDayKey` / `getDailyCheckInStatus` / `claimDailyCheckIn`，按本地 `YYYY-MM-DD` 校验 `lastCheckInDate`，同日返回 `alreadyClaimed: true`；连签仅承接昨日 `fareYesterdayKey`，断签重置连签但保留累计签到 `totalCheckIns`。
  2. **接入负余额抵消与跨月留存**：每日 +¥10 直接计入 `balance`（天然先抵消负欠款并返回 `debtOffset` / `debtAfter`），跨自然月与 `keepEconomy` 清理月满 90 元累计时完整保留 `lastCheckInDate`、`checkInStreak`、`totalCheckIns`。
  3. **多端存档/云同步单调合并**：`mergeImportedFareWallet()`、`isPristineFareWallet()` 与 `miniapp/src/main.js` `hasMeaningfulLocalProgress()` 均识别签到字段并取较晚日期/最大累计值，避免云同步丢签到或同日二次领取。
- 防复发：在 `fare.test.js`（共 88 项）覆盖同日防重、跨月连签、断签重置、负余额抵消与云合并，并在 `regress_feedback.js` 验证 `#dailyCheckInBtn` 与 `#fareCheckInBtn` UI 闭环及 `test:mobile` 布局零溢出。

## L034 站台与高架/地面站缺少实体 3D 自助售票机网格导致玩家找不到售票机

- 状态：已解决
- 更新：2026-11-27
- 优先级：高（核心交互可达性与 3D 场景一致性问题）。
- 现象：玩家下车在站台或高架站行走时完全看不到 3D 自助售票机，必须猜站厅角落或通过顶部/菜单按钮打开购票窗口。
- 根因：
  1. `parts/42_stations.js` 仅在 `if (underground)` 的站厅 `-SIDE` 侧墙放置了 6 个无文字贴图的灰箱体，高架侧式/双岛天桥与地面出入口站厅虽向 `nav.tvms` 注册了坐标却完全没有构建任何 3D 网格；
  2. 全网所有车站的站台层均未摆放 3D 自助售票机；
  3. `parts/73_flow.js` 将 `walkNearestTvm` 与 `walkFacilityInteract` 限制为仅 `level === 'concourse'` 才触发提示与交互。
- 教训：
  1. **逻辑锚点与 3D 实体必须同源生成**：凡向 `nav.tvms` 推送交互锚点的区域（地下站厅、高架天桥、地面出入口亭与所有站台），必须由统一建造函数同步实例化 3D 售票机并写入 `obstacles` 避障表；
  2. **显著辨识度与即时视野可达**：玩家下车默认落在站台端头附近，应在站台上下车视距内及中央电梯区设置带「自助售票机 / TICKETS · TVM」绿白灯箱、触摸屏线路图和扫码口的独立售票亭（支持正反双面门头贴图），并在地下站厅扶梯口外加设正对人流的售票机排阵；
  3. **楼层区分交互**：`walkNearestTvm` 按 `level` 与楼层高度差筛选，同时放开站台与站厅的 `E` 键提示与售票中心唤起。
- 防复发：在 `regress_feedback.js` 校验地下站（`滴水湖`）与高架站（`龙阳路`）均渲染 `userData.facility === 'tvm'` 实例化网格、具备 `platform`/`concourse` 锚点且走近可触发 `#hudAction` 与 `KeyE` 弹窗，并经 `TVM Visual Auditor` 截图复核通过（`VISUAL_PASS`）。

## L035 3D 自助售票机尺寸偏大且布置侵占站厅出入口与站台通行动线

- 状态：已解决
- 更新：2026-11-27
- 优先级：高（3D 步行可达性与碰撞防穿模问题）。
- 现象：用户反馈站厅出入口区域的 3D 自助售票机「这么大块，挡乘客走路」；实测首轮视觉复核同时暴露高架出入口地面亭机柜紧逼连廊与玻璃幕墙、站台中央电梯门前方置亭，以及地下岛式站台 `0.98×0.68m` 宽机柜在扶梯栏杆正后方偏紧并发生擦碰、`clampConcourseWalk` 缺少站厅售票机固体碰撞推离等问题。
- 根因：
  1. 初版机柜尺寸过大（`0.98×0.68×2.09m`）且在地面亭放于连廊/楼梯直对通道附近、在站台放于中央电梯门前（`z = ±5.4`）与楼梯栏杆贴脸处；
  2. 地下站厅端排距扶梯到达口过近，侧式站台站中机柜占去 3.76m 站台中央一半宽度；
  3. 站厅仅夹紧矩形边界 `nav.areas` 而无实体盒碰撞，导致玩家可直穿机柜；若朴素四向推离遇到贴墙机柜，则会先把人推向墙外再被 `area` 夹回机柜内部。
- 教训：
  1. **瘦身尺寸与靠墙/梯背死角法则**：自助售票机统一收窄为 `0.74×0.44×1.86m`，与楼扶梯/楼梯到达口、电梯门及连廊口保持 `>= 2.5m` 通行净空；地面亭居中贴北侧背墙（`px ± 0.45, z = 4.05`）、高架天桥放中跨护栏边（`±0.45, 49.18`）、地下站厅退至远端端墙与侧墙，站台仅置于楼扶梯背侧留隙处（`54.2` / `52.4`）或侧式外墙边，取消电梯前中央挡路亭。
  2. **贴墙实体防穿模推离**：`clampConcourseWalk` 对 `nav.solids` 碰撞推离时，仅允许推向仍处于 `[area.xMin..xMax, area.zMin..zMax]` 内的开口方向（禁用推向墙后方向），防止 `clamp` 把玩家拉回机柜内部。
- 防复发：在 `regress_feedback.js` 固化双端站台/站厅最小净空 `>= 2.5m`、`liftDoorBlock === 0`、站厅 `nav.solids` 推离测试，并用 `TVM Visual Auditor` 复核 `tvm_platform_verify.png` 与 `tvm_concourse_verify.png` 双图达到 `VISUAL_PASS`。

## L036 侧式与双岛站台楼梯井居中过宽堵塞通行动线且踏步与站台板共面闪烁

- 状态：已解决
- 更新：2026-11-27
- 优先级：高（站台步行与乘客乘降堵路 + Z-fighting 渲染缺陷）。
- 现象：用户截图中 1 号线 `莘庄` 侧式站台 `↑ 站厅·出入口` 楼梯井横向居中且占满半个站台，护栏紧压黄色盲道导致无路可走；同时楼梯入口门架正下方地板存在明显锯齿状黑斑（Z-fighting 闪烁）。
- 根因：
  1. `parts/42_stations.js` 对 `outerPlat` 将楼梯井统一放在站台正中线 `sx = ±9.32` 且宽度达 `wellW = 2.1m`（护栏覆盖 `|x| ∈ [8.27..10.37]`，障碍盒 `[8.14..10.50]`），而侧式站台 `hw` 仅 `1.88m`（`[7.44..11.20]`，盲道在 `[7.97..8.39]`），两侧分别只剩 `0.18m` 与 `0.08m`，双岛站台同样挤占双侧盲道；
  2. 原先用循环 `for (k=0..6)` 在 `pt - 0.08` 处铺设楼梯台阶，第 0 级台阶顶面高度恰等于连续站台板顶面 `pt`，造成共面深度冲突闪烁。
- 教训：
  1. **站台楼梯井按拓扑分寸并贴外墙避让**：侧式站台楼梯井缩窄至 `1.16m` 并贴外墙布置（`sx = ±(outerCx + 1.24)`，即 `±10.56`），内侧至屏蔽门留出 `2.52m` 以上完整通道且彻底避开盲道，同步加宽跨线天桥至 `22.6m`（`nav.areas` `±11.0`）并对齐 `nav.escalators` 入口；双岛站台收窄至 `1.10m` 让出双侧盲道通道；`obstacles` 按实际 `stairWellW/L` 同步更新。
  2. **踏步略高于站台板消除 Z-fighting**：以高于 `pt` 9–20mm 的黑色梯底垫层 + 警示踏条 + 6 级分明踏步替代埋入站台板的共面方块。
- 防复发：在 `regress_feedback.js` 加载 1 号线 `莘庄` 校验 `stairs` 障碍盒至 `sidePsdX` 净空 `>= 2.2m`（实测 `2.52m`），并拍摄 `xinzhuang_stairs_verify.png` 经视觉审查子代理确认无堵路、无共面闪烁及无穿模（`VISUAL_PASS`）。



## L037 售票中心依赖 `<datalist>` 且全网图遗漏支线车站导致无法全网自由选站算价

- 状态：已解决
- 更新：2026-11-27
- 优先级：高（核心购票查价交互与全网支线覆盖缺陷）。
- 现象：玩家打开 `#fareModal` 购票或查价时无法直接浏览与点选上海地铁全网各线任意车站并查看对应票价，输入框默认填死「人民广场 / 陆家嘴」且 `<datalist>` 在不手动清空或于移动端 / 小程序 WebView 内无法展开全网车站；同时 10 号线（`航中路`、`紫藤路`、`龙柏新村`）与 11 号线（`嘉定北`、`嘉定西`、`白银路`）支线车站未进入全网计费图。
- 根因：
  1. `parts/16_fare.js` 的 `buildFareGraph()` 仅通过 `byName` 为每条 `l.name` 保留单一最长 `LINES` 定义，丢弃 `LINES` 同名支线及 `ROUTES` 中挂载的支线站点与邻接边，且未输出全网规范线路列表（亦未剔除合成 `3/4号线`）和站名别名归一化解析（如「浦东机场」「黄陂南路」「人民广场站」）；
  2. `parts/00_head.html` 与 `parts/80_ui.js` 仅提供 `<input list="fareStationList">` 与 6 枚固定预设按钮 `#fareQuick`，缺少按线路点选全网 21 线 / 416 站并实时显示单站票价的交互选站器；
  3. 弹窗早期采用整体 `overflow-y: auto` 搭配 `.modal-actions` 的 `position: sticky`，在 720p 视口下导致底部 `关闭` 按钮悬浮遮挡结果卡片、或超出 `92dvh` 折线隐藏，横向单行线路栏亦将 10 号线之后线路折叠在视口外。
- 教训：
  1. **主干与支线同源并图**：`buildFareGraph(linesArr, routesArr)` 必须同步并入所有次级同名线路段与 `ROUTES` 支线，以边去重键防环网重复入边，并生成排除合成 `3/4号线` 的全网 21 条实际线路排序索引 `lineList`（覆盖全网 416 座车站、0 孤立不可达点）。
  2. **输入兼容俗称且点选即见票价**：`resolveFareStation()` 与 `searchFareStations()` 统一支持去「站」后缀、符号归一化及常用俗称映射；`#farePickerBox` 提供「选进站 / 选出站」自动流转、21 线自适应胶囊栏、车站网格实时计算显示 `¥X` 票价与网格自动定位，兼顾桌面端与移动端/小程序 WebView。
  3. **固定头尾只滚内容区**：`#fareModal .modal` 设 `overflow: hidden` 并将 `#fareModal .modal-actions`（`#fareClose`）设为 `position: static` 固定于底部，中间 `.fare-panel` 独立滚动，确保在 720p 下标题栏、算价结果、购票按钮与关闭按钮均完整可见且互不遮挡。
- 防复发：在 `fare.test.js`（共 93 项）检验 416 站、21 条线路、`航中路 → 嘉定北` 等支线跨线算价与「浦东机场 / 人民广场站 / 黄陂南路」别名检索，在 `regress_feedback.js` 验证全流程交互点击、`buyVisibleInModal`/`closeVisibleInModal`/`noCloseOverlap`/`jdbVisibleInGrid` 几何边界并经 `TVM Visual Auditor` 复核 `fare_picker_verify.png` 达到 `VISUAL_PASS`。

## L039 外部 openBVE 列车资源包移植必须复刻其坐标与指令语义，且车门等未建模部件不得伪造动画

- 状态：已解决
- 更新：2026-11-27
- 优先级：中（11 号线列车外观资源移植）。
- 现象：用户要求把 openBVE 格式的「上海地铁11号线列车」资源包（`train.dat` / `extensions.cfg` / `csv\*.csv` / 26 张 BMP 贴图）原封不动移植到本项目 11 号线。首次转换后车体 z 范围落在 `[11, 34]` 而不是以原点为中心；独立场景渲染时车体近乎全黑无法核对贴图。
- 根因：
  1. openBVE CSV 的 `Translateall` / `Rotateall` 按**文本出现顺序**作用于当前几何（先平移 +11.25 再绕 Y 转 180°），而首版转换器按「先旋转再平移」实现，导致整节车偏移 22.5 m；
  2. 本项目是夜间场景，主要照明来自 `scene.environment`，独立验证场景若只克隆 `scene.children` 里的灯光会丢失环境贴图；
  3. 资源包里车门与车窗是侧墙贴图（`side*.bmp`）的一部分，没有独立门叶网格，也没有 `DOOR_\*` 条件部件，与 15 号线 sh15_pth（有 `dol/dor/dil/dir` 门叶）结构不同。
- 教训：
  1. 移植第三方模型时必须逐条复刻原格式的指令语义（面绕向、UV 原点、`SetDecalTransparentColor`、`AddFace2` 双面、`SetColor` 第 4 参数 alpha、`Cube/Cylinder`、全局变换的文本顺序），并用**包围盒核对**而非只看「能加载」；
  2. 资源包未建模的部件（此处为车门叶片）不得伪造动画；`doorSets` 保留接口但 `updateDoorSet` 对 L11 直接返回，门灯由项目内饰系统负责；
  3. 视觉验证必须在**继承 `scene.environment` 且带明亮白光**的独立场景里同步 `readPixels` 读帧，否则会被游戏主循环覆盖或因夜间光照全黑；贴图核对用像素统计（源 BMP 与内嵌 PNG 颜色分布逐项一致）。
  4. **贴图化的部件不能凭空变成可动件**：openBVE 把车门画在侧墙贴图里，没有门叶网格。要在这种模型上实现开合，必须先把门洞从侧墙几何里切掉，再按贴图 UV 生成独立门叶；只叠一层门叶会让原贴图的门与可动门重复。切洞时要按 z 分段重建墙体（门洞区间跳过、门洞上下保留横条），并保持原 UV 映射，否则贴图会错位。
  8. **UV 映射的方向与端点必须从数据反查，不能按常识假设**：侧墙 `y→v` 实际是 `y=0.82→v=0.995`、`y=1.08→v=0.935`、`y=3.37→v=0.005`（v 随 y 增大而**减小**，下沿是 0.995 而非 0.935）。首版按「y 增大 v 增大、下沿 0.935」写死，挖洞后每个墙段都取到贴图边缘一条窄带，整列车身出现横贯全屏的深色色带（用户截图 `#22221d`、y=347~418、全宽）。修复方式：从该四边形自身的 (y,v) 极值点做线性插值，不硬编码端点；门叶 v 同样按侧墙映射换算。
  6. **门洞位置必须从贴图反算，不能估算**：首版按肉眼估算把门中心放在 z=-9.7/-4.9/0.1/5.0（4 组），实际贴图里有 5 组、中心在 z=9.30/4.67/-0.01/-4.63/-9.25、每组宽 1.31 m。估算值偏移 0.3~0.45 m，门叶 UV 正好取到门框柱，渲染出门板上出现突兀的灰色矩形块。
  7. **门状态初始化与「差值提前返回」会互相锁死**：`setDoorT` 原有 `if (Math.abs(t - this.doorT) < 0.003) return;`，而 `buildCarL11` 早期版本推入 doorSet 后从未调用 `updateDoorSet`，门叶停在建模位置；游戏侧 `stepPhysicsDoorsAndDriveHud` 又只在 `G.doorT !== target` 时才调 `setDoorT`，结果门永远不动。修复必须同时做两件事：建车时按当前 doorT 初始化门叶，并去掉那个短路返回。
  5. **BufferAttribute 的分量数必须与语义一致**：首版把 UV 按 `push(u, v, 0)` 写入，导致 `itemSize` 推断为 3 而顶点实际按 2 分量语义配对，u/v 整体错位到相邻顶点，整张 `side*.bmp` 被采样成横贯车身的条纹色带（用户截图即此现象）。修正为每顶点 2 分量后，隔离渲染的行剖面从多处整行突变收敛到仅 2 处（车身顶部轮廓），颜色唯一数由 2658 升至 18762。教训：自定义几何组装必须核对 `attributes.uv.count` 与 `position.count` 相等，且 `push` 的参数个数等于该属性的分量语义。
- 防复发：转换器 `scripts/convert-l11.js` 唯一入口生成 `parts/51_l11_data.js`（`勿手改` 头注释）；新增外部列车资源包必须复用该模式（独立 `51_*_data.js` + `51_*.js` 运行时 + `50_train.js` 按 `line.model` 分流），不改动 `parts/` 的排序拼接与共享作用域约定。
- 本轮处理：转换 6 节 6A 编组（423 个 mesh、6354 三角、26 张 2560×321 等贴图，输出 2.9 MB）；`10_data.js` / `12_network.js` 的 11 号线 `model` 由 `AC06` 改为 `L11`；`50_train.js` 新增 `buildCarL11`、`updateDoorSet` 与 `ensureFullInterior` 分流、`CAB_CFG.L11` 沿用 AC06 配色；真实启动 `full11` 交路验证玩家车 6 节、71 张车壳贴图全部加载、`errors: []`。贴图本身是作者实拍的银灰/黑色涂装（`side1.bmp` 主色 `#a5a6aa` / `#484848`），不是线路标识色，按「原封不动」要求未改色。

## L038 纯振荡器平滑升频与单正弦接头音缺乏真实地铁磁励阶梯与钢轨冲击质感

- 状态：已解决
- 更新：2026-11-27
- 优先级：中（核心牵引 VVVF 与轮轨声学拟真度升级）。
- 现象：原 `parts/59_audio_synth.js` / `60_audio.js` 的 VVVF 主载波/边带 gain 极低（`0.02–0.032`）且只做平滑升频，缺乏真实西门子 GTO / 阿尔斯通 ONIX 脉冲档位切换阶梯；钢轨碰撞每 300 m 才响一次且用单一 `115 → 34 Hz` 正弦脉冲，高架伸缩缝、道岔辙叉金属撞击与隧道轮轨声缺乏临场质感。
- 根因：
  1. 仅用 3 个连续振荡器查表，缺少异步感应电机定转子磁链与瞬时电磁转矩脉动（`dTe/dt`）产生的“磁励音”偶合包络与同步严格锁相；
  2. 钢轨接头未使用实录瞬态脉冲或宽带多阶共振模型，且 `70_core.js` 未区分高架桥（`30 m` 伸缩缝）、地下隧道（`90 m` + 多抽头早反射）与磁浮（免钢轨碰撞）声学环境。
- 教训：
  1. **混合声学架构兼顾离线体积与真实质感**：牵引端采用标量内联 RK4 `dq` 轴三相异步电机物理引擎（`V=220, Rs=0.45, Rr=0.38, Ls=Lr=0.012, Lm=0.011, Np=2`，优先 `AudioWorkletNode` 线程并兼容 `ScriptProcessorNode` 回退）结合 `VvvfGeeks/YAML-Files` 脉冲调制表（覆盖 1 号线 `SIEMENS_GTO`、4/11 号线 `SIEMENS_IGBT`、2/3/8/10 号线 `ALSTOM_ONIX`、7/9/12 号线 `BOMBARDIER_MITRAC` 与 14–18/市域/磁浮 `CRRC_PM`），从 `dTe/dt` 与 4 阶斜齿轮啮合直接生声；
  2. **公共领域真实钢轨采样极轻量内联**：经 [build-rail-samples.js](../shanghai-metro/scripts/build-rail-samples.js) 从 Wikimedia Commons Public Domain 实录（`Rail Joint sound OER MSE.ogg` / `HiSE.ogg`, Cassiopeia sweet）提取 6 段 `180 ms` 去直流瞬态压缩成 `24 kHz` 8-bit μ-law Base64 模块 [59b_rail_samples.js](../shanghai-metro/parts/59b_rail_samples.js)（仅 `35.9 KB`），按多转向架/相邻车厢轴距四拍+道岔尖轨辙叉重击与高架 74 Hz 箱梁低鸣实时调度播放；
  3. **静态 Mock 兼容护栏**：`AudioContext` 替代桩可能未实现 `BiquadFilterNode.gain`、`playbackRate` 或 `AudioWorkletNode`，须做属性守卫并保留遥测节点更新，同时不篡改 `05_store.js` 未声明字段（如使用 `G.camMode`）。
- 防复发：在 [audio.test.js](../shanghai-metro/tests/unit/audio.test.js)（23 项）校验 5 类 VVVF 模型、`resolveLineVvvfProfile`、`dq` 电机 RK4 全工况无 NaN 与惰行灭磁衰减、`59b_rail_samples` 6 段采样无损解码及 `bogieClack` 道岔/接头调度，并通过 `typecheck`、全套浏览器回归与三端构建验证。

## L040 11号线迪士尼/上海赛车场半埋 `y=-2.8` 致全局地面横切“横条”与5门车型全链路对齐

- 状态：已解决
- 更新：2026-11-28
- 优先级：高（11 号线站台/世界地面遮挡、真实站型还原与车型-屏蔽门-内饰全链路同步）。
- 现象：进入 11 号线迪士尼站漫游模式后，视口中央出现一条贯通全屏宽度的深褐灰色实心“横条”遮挡屏蔽门、立柱、乘客与端门（中间端门处还能看到露天树影与天空）；同时上海赛车场站存在同样横条、车门/屏蔽门/内饰位置错位 1.65–2.59 m、单扇门叶宽翻倍且贴图镜像、中间/尾车未挖门洞以及旧交路 `l11a`/`l11b` 存在无效换乘入口。
- 根因：
  1. **横条直因（`y=-2.8` 站台叠加近裁剪面与未开洞全局地面）**：[build_gis.js](../shanghai-metro/official/build_gis.js) 为 `迪士尼` 与 `上海赛车场` 设定 `elevType='at_grade', y=-2.8`，而 [73_flow.js](../shanghai-metro/parts/73_flow.js) `enterWalk()` 把眼位放在 `st.y + 2.76 = -0.04 m`（仅高出 [40_world.js](../shanghai-metro/parts/40_world.js) `y=-0.05` 全局 `ShapeGeometry` 地面 `1 cm`），且 `collectPortalGroundCutouts()` 仅给隧道洞口开洞、未对浅埋/下沉站台开洞；平视以上不碰地面（形成平直上缘）、微俯视在 `0.13–1.3 m` 命中地面（遮住站内全部物体）、大俯角因 `distance < camera.near` 被近裁剪（露出下方盲道地砖形成平直下缘），在视口精确投影成一条实心水平横条（移动端 `near=0.22` 与窄视口尤为明显）。
  2. **站型与世界边界错位**：[build_gis.js](../shanghai-metro/official/build_gis.js) 把实为**浅埋地下一层岛式全高门**的 `迪士尼` 归入 `at_grade`，又使 `y=-2.8 < -2` 触发了地下双柱廊模板（站厅楼板飘在 `+8.2 m` 空中）；`skipHalf = platHalf + 4` 超过端墙 `ph + 4` 并对齐 `ds=4` 网格后在迪士尼与上海赛车场站端露出 3 m 露天缺口；`buildCatenary` 仅按 `y < -2.2` 跳过隧道导致 3 处支柱立进 `-2.2..-1.7 m` 隧道段。
  3. **L11 5 门配置、车壳内壁、司机室穿模与 openBVE 左右手系镜像**：[51_l11.js](../shanghai-metro/parts/51_l11.js) 实际是 **5 门/侧**（`±9.30, ±4.65, 0`），而 [10_data.js](../shanghai-metro/parts/10_data.js)、[build_network.js](../shanghai-metro/official/build_network.js)、[12_network.js](../shanghai-metro/parts/12_network.js) 与 `doorOffsetsOf` 均按 4 门生成屏蔽门与内饰；`l11IsMainSideWall` 正则 `^side1` 漏掉了中车与尾车；单扇门叶宽错写成 `1.291 m`；[build_network.js](../shanghai-metro/official/build_network.js) 仍写 `model: 'AC06'`。此外实机视觉审计先后暴露：`buildCatenary` 未避让 `isOpenCutStation` 且 `y < 0` 钳位致支柱半空悬插站台，[32_stationkit.js](../shanghai-metro/parts/32_stationkit.js) `kit-arch-rib` 对 `open_cut_sunken` 生成黑色跨天穹肋；`L11` 原生 `front1.bmp` 全不透明却在外视角渲染了 `cab.group` 与高顶通用内壁刺穿头车鼻部；且 openBVE 左手系（`+Z` 前、`+X` 右）原样导入右手系 Three.js 时未做镜像变换，导致全部 6 节车侧墙与车门在两侧视角 `u` 从右向左映射、车号字体左右镜像（如 `111362` 变为 `Ƨ6Ɛ111`）。
- 教训：
  1. **任何位于 `y < 0.25` 的敞开/浅埋站体、引道及下沉切土站必须在 `buildGround()` 阶段打通连续地面开洞多边形**，否则 `y=-0.05` 全局平面会在 `eyeY ≈ 0` 时与近裁剪面叠加出“横贯视口横条”。
  2. **按真实工程站型分流建模**：`迪士尼` 还原为 `underground_shallow`（`y=-13.0`, 岛式全高屏蔽门），`上海赛车场` 还原为专用的下沉式露天切土侧式站模板 `open_cut_sunken`（`y=-2.8, topology='side', halfPsd=true`，中央双线露天无拱顶、站台侧单边分段雨棚避让 `z=47` 天桥、禁用跨线黑色 `kit-arch-rib`、挂牌吊杆齐平 `H=5.4`、站内零接触网支柱且 U 型槽引道支柱落底于轨面高程）。
  3. **手改生成产物是隐患，必须先修生成器；第三方左手系资产必须转为右手系并隔离头车内外视角**：`L11` `5 门` 与 `model/doors` 先落生成器 [build_gis.js](../shanghai-metro/official/build_gis.js)、[build_network.js](../shanghai-metro/official/build_network.js)，`51_l11.js` 通过 `l11EnsureRightHanded()` 对 `L11_DATA` 执行一次幂等的 `x = -x` 与面绕向反转（等效 `MirrorZ + RotateY(180°)` 保持车头朝 `+Z` 且两侧 `u` 均左→右正向），并由 [50_train.js](../shanghai-metro/parts/50_train.js) 与 [75_view.js](../shanghai-metro/parts/75_view.js) 对头车通用内壁裁齐到 `[1.08, 3.30]×[-11.05, zHi]` 且按 `camMode===0` 互斥切换 `cab.group` 与 `l11ExtInt`。
- 防复发：在 [routes.test.js](../shanghai-metro/tests/unit/routes.test.js) 固化迪士尼地下浅埋岛式、上海赛车场下沉露天侧式 `open_cut_sunken` 与半高安全门、F11/L11/生成器同源 `model='L11'/doors=5`、5 门坐标对齐、`l11a`/`l11b` 无无效换乘及嘉定北大小交路官方时分全覆盖、以及 `51_l11.js` 全 6 节车侧墙、`0.68 m` 门宽与左右侧 `u` 方向无镜像断言；`康恒路` 缺实录广播 MP3 仍走离线 TTS 兜底（不在本轮音频范围）。

## L041 MTR/Blockbench 市域列车移植必须沿用 parts 语义与门偏移同源，且隔离渲染取景要按包围盒长轴自适应

- 状态：已解决
- 更新：2026-11-28
- 优先级：中（市域机场线列车外观资源移植）。
- 现象：用户要求把「上海机场联络线追加包」的 shal_crh3a_a（MTR/NTE 资源包，.bbmodel + model_properties JSON + 2048² 内联贴图）原封不动移植到本项目市域机场线（F51）。首轮游戏内截图相机停在站台视角拍不到车体；隔离渲染首版按固定 Z 轴取景，而 full51 列车沿世界 X 轴排布，99 m 编组只看到 8 m 端面。
- 根因：
  1. 游戏内环绕相机在深埋站走 underground 固定机位，且镜头跟随的是车头锚点，站台广告牌遮挡车体；验证外观必须用 L039 的隔离场景 + readPixels 方案。
  2. 隔离渲染脚本从 l11_shell_shot.js 抄了「列车沿 Z」的假设；线路走向不同（full11 沿 Z、full51 沿 X），机位必须按包围盒长轴自适应。
  3. 门中心若沿用旧 Suburban-CRHC 的 ±6.8 m，与模型门中心 ±128 u（×SZ/16 ≈ ±8.08 m）错位 1.28 m，屏蔽门/乘降/内饰全部对不上。
- 教训：
  1. MTR 资源包移植优先复用 convert-sh15.js 的「bbmodel 方块 + 分组旋转链 + 面 UV + parts 白/黑名单」管线；贴图已是 2048² 时直接内联不重采样，保持原封不动。
  2. 门偏移必须与运行时几何同源：doorOffsetsOf 对 CRH3A 返回 [-8.08, 0, 8.08]，与 51_crh3a.js 的 DOOR_Z = 128×SZ/16 一致；先于 carLen>=24.2 的旧市域分支判断。
  3. 隔离渲染取景先算包围盒长轴（x/z 取大者），侧视垂直长轴、车头沿长轴；开门对比镜头对克隆门叶按 dir×slide 平移即可复现动画，不必进游戏。
  4. 头灯/尾灯部件（light_h/light_t）在 MTR 里挂 car 1 的 mirror 上，运行时须按 k===1 / k===n 分流，否则两端都亮头灯。
- 教训 5（动态显示移植，2026-11-28 追加）：MTR 的 GraphicsTexture 电气显示不是贴图，而是运行时把 OBJ 的 UV 映射到 2048² 的固定区域（train_number 224,0；car_number 0,0；lcd_out_number 0,64）。移植时必须按「区域重映射」而不是「整图贴」：`u = (vt.u*2048 - rx)/rw`，v 轴要用 `yTop = (1-vt.v)*2048` 再取 `(ry+rh-yTop)/rh`（OBJ 的 v 原点在下，画布 y 原点在上，写成 `1-(ry+rh-v*2048)/rh` 会整体翻到区域外，片子渲染成纯灰块）。画布内容验证不能看 `getImageData` 的 alpha（未被清除的区域 alpha=0 也会被误算成空白/满屏）；把 canvas 合成到白底再数「非白且不透明」的像素才是墨迹量。
- 教训 6（车门「只开半扇/不开」，2026-11-28 追加）：MTR 的门叶分组是一条贯穿全车 16 m 的整板几何（`m`/`m2` 各含 3 道门的门板），不是每道门一块。若把整组当成一个 mesh 平移，只有居中的那道门看起来在动，两侧门留在原地，用户看到的就是「有的门只开半扇、有的门都没开」。必须在建几何时按 `CRH3A_DOOR_Z`（= doorOffsetsOf 的 [-8.08, 0, 8.08]）把每块立方体归到最近门位，每道门各自成组、各自平移；超出 `CRH3A_LEAF_HALF` 的碎块直接丢弃。（本条末尾原写「`door_in_left/door_in_right` 是车内门套，不能进 `LEAF_PARTS`」——该判断错误，已在教训 9 修正：door_in_* 是带 door_offset 的车内侧门板，必须滑动；静态门框是 `m_door_in`。）
- 教训 7（乘客穿模/坐空，2026-11-28 追加）：模型专有车厢不能沿用项目通用「沿墙两排长凳」的乘客布局。CRH3A 的 `seat` 组按不对称布置且只覆盖 z≈2.6~7.2，坐垫顶面 y≈0.50（不是通用布局假设的 1.64 相对基准），通用布局会在整节车长出空气座椅、乘客同时悬空并插进模型座椅。正确做法：模型自带座椅的车厢跳过通用坐姿，只在通道内排站客（`|x| ≤ 0.42` 且避开座椅区段 z 2.2~7.6）；若确需坐姿，必须从模型立方体反推坐垫锚点而不是估一个 seatBodyX。
- 教训 8（端车单侧无门、+X 侧门叶互换，2026-11-28 追加）：用户反馈市域线列车「问题很大」，对照原包 `shal_crh3a_a.bbmodel/.json` 复核后确认两处叠加缺陷，MAINT-20261128-06 中「头车与尾车模型本身只带单侧门叶，此为原包结构，不是缺陷」的结论是错的。（a）端车另一侧门叶 `dlh2/drh2` 是包里唯一带 x 偏移 `positions` 的门叶部件，其分组旋转 (180,0,180) 已经把方块放到车体另一侧的正确门位；运行时再叠加 `positions` 平移与镜像 rotY(π)，方块落到 x≈4.5 m 的车外，被 `|x|>1.80` 过滤器静默删除，于是头车只剩 +X 侧 2 门、尾车只剩 -X 侧 2 门；侧式站台（中春路/景洪路/三林南，doorSide=-1）头车 3 道屏蔽门、岛式站台尾车 3 道屏蔽门对着实心车侧，而屏蔽门/客流/下车全部按 `doorOffsetsOf` 3 门/侧排布。模型自带的「车内门套」`door_in_*` 在端车两侧都有，证明原设计是双侧有门。（b）滑动方向 `dir` 直接取自 `door_offset` 名称，既未抵消 G 的 180° 翻转也未抵消镜像 rotY（sh15 的公式是 `d×(mirror?-1:1)×-1`），+X 侧两片叶关门时各在门心一侧、开门却互相滑过对方，门永远打不开；-X 侧碰巧正确。进一步逐方块追踪发现该包的名称与落点并不一致（`dlm2` 名为 RIGHT_NEGATIVE，分组旋转后却落在 +X 侧门心 +z 半边），方向不能再依赖名称。正确做法：对带 x 偏移的端车门叶部件只用分组旋转（尾车再绕车中心转 180°），忽略 `positions` 与镜像 rotY；所有门叶的侧别与方向一律按变换后的几何位置判定（x 符号定侧；占据门心哪一侧，开门就往那一侧滑）。
- 教训 9（修复后门仍「打不开」：静态内侧门板挡死门洞，2026-11-28 追加）：教训 8 修复后用户仍报「门没有打开」，隔离渲染与几何断言却全部通过。真因：`door_in_left/door_in_right` 不是静态门套，而是带 door_offset 的车内侧门板（同 sh15 的 dil/dir），被错误留在静态内饰里，永远挡在门洞上——外叶滑动正确、门灯切换正确，但站台与车内两个方向看门都是关的。判定方法：车壳门洞覆盖检查只能证明「壳有洞」，不能证明「洞后无遮挡」；必须对门洞做可见性判定（关/开两个门叶状态下门心是否被任何 mesh 遮挡）。防复发约束：门叶白名单 = 外叶 + 内侧板（`dlm/drm/dlh/drh + door_in_left/right`），静态门框是 `m_door_in`（不带 door_offset）；内侧板用 int 材质、随 crh3aAttachInterior 挂进 built.leaves，与外叶同循环滑动；单测断言每门位每侧 4 片叶（外 2 + 内 2）。另外：read 查看器对游戏截图的门开闭判读两次误报「关」（亮内饰被误读成门板、深色门玻璃被误读成门洞），门开关的视觉结论必须用数值像素差（门心像素 开=亮内饰 / 关=门叶+深色门玻璃）或 raycast 佐证。
- 防复发：转换器 scripts/convert-crh3a.js 唯一入口生成 parts/51_crh3a_data.js（勿手改头注释）；routes.test.js 固化 F51 model='CRH3A'/doors=3、doorOffsetsOf 三门坐标与 CRH3A_DATA 部件覆盖断言、门叶白名单不含 door_in_*、门位切片与 doorOffsetsOf 同源、CRH3A 跳过通用坐姿且站客限通道；tests/crh3a_shell_shot.js 保留隔离渲染与开门对比镜头供人工复核；tests/crh3a_displays.js 把车号/电显画布放大合成导出并统计墨迹像素，用于回归"电显是不是画的同一张空白"；tests/crh3a_door_shift.js 直接量 doorT 0→1 的叶片位移，tests/crh3a_interior.js / crh3a_cabin_close.js 供车内目视复核；tests/unit/crh3a_doors.test.js 不进浏览器、用 Node 的 three 直接跑 crh3aCarGeos，断言 4 节车每侧每个门位恰有 NEG/POS 两片叶、关门对称居于门心 ±0.41 m、方向朝外、开门后门心露空、无叶落在车外（148 项，接入 run-unit-tests.js）；tests/crh3a_door_side_shot.js 按车厢自身坐标系从车外垂直正拍中间车 +X / 头车 -X / 尾车 +X 的关门-开门对比图供人工复核。
- 本轮处理：转换 927 方块 / 24 部件 / 64 parts 配置，输出 3.5 MB（贴图 base64 3.4 MB）；F51 model 由 AC05 改 CRH3A、doors 2→3（生成器 build_network.js 先改再重跑）；50_train.js 增 buildCarCRH3A/updateDoorSet/ensureFullInterior 分流与 CAB_CFG.CRH3A；实测 4 节车壳包围盒 x±1.69 / z±12.26（24.5 m）/ 高 3.79 m，4 贴图全加载，errors: []；隔离渲染确认白底蓝带涂装、流线车头、转向架与 3 门/侧，开门镜头门叶滑移正常。未移植项：main.js 车号/电显动态贴图、lcd_out.js、MTR 声音包与粉色涂装变体（后续按需）。

## L042 2号线西延新站独立真声切分并退役国家会展中心→徐泾东旧别名

- 状态：已解决
- 更新：2026-11-30
- 优先级：中（补充 2 号线西延首站实声并解除历史站名代用）。
- 现象：原 `PA_DATA['2']` 缺失 `蟠祥路·国家会计学院` 实声（依赖离线 TTS），且 `PA_LINE_ALIASES['2']` 将 `国家会展中心` 重定向至 `徐泾东` 旧站广播，导致站点报站与新西延段术语（国家会计学院、换乘 17 号线、往浦东1号2号航站楼）不一致。
- 根因：切分清单早期基于徐泾东时代语料生成，尚未切分新录制的 2 号线西延 `蟠祥路·国家会计学院` 与更名后 `国家会展中心` 四段报站音频。
- 教训：
  1. 人工音轨切分必须先用 `silencedetect` 获取静音槽并保留约 `0.2 s` 头余量与 `0.35–0.44 s` 尾余量，按源规格 `44100 Hz / stereo / 128 kbps` 切分，避免吞字并兼容既有音频验证；
  2. 为已别名站补录独立真声时，须同步清除 `PA_LINE_ALIASES` 中的旧映射（保留既有 `pa_audio/` 历史文件与 `PA_DATA` 条目以免破坏既有引用），并重建 `deploy/pa_audio/` 与小程序 `pa02-*.js` 分块，在 `pa.test.js` 和 `regress_pa.js` 固化独立命中断言与正反向 `30/30` 全覆盖率。
- 防复发：`PA_DATA['2']` 新增 `062`–`065` 四段条目并在 `build_pa_manifest.py`、`61_pa_manifest.js`、`pa.test.js`（条目数 `1121` 与 `full2` 正反双程 `30/30`）及 `regress_pa.js`（校验 `062`/`064` 双站独立加载并输出 `l2WestNeccFile` / `l2WestSnaiFile`）同步验证。
- 本次维护（2026-11-30）：将用户提供的 62 段全线新版音轨按既有 `02号线/` 规范替换（保留 `061_广兰路_下一站_往广兰路.mp3` 小交路专用片段），并以附件实测时长更新 `PA_DATA['2']`；桌面 `deploy/pa_audio/` 与小程序 PA 分块必须由双端构建重新生成。
- 验证结果（2026-11-30）：`npm run test:pa`、`npm run typecheck`、`npm run test:unit`（36/36 套件、12628 项断言）、普通版 `npm run build`（1123 段音频校验）和 `miniapp/npm run build`（1049 段 PA 同步）均通过；后续独立 11 号线工作区变更使当前维护基线再次待同步，不归因于本次 2 号线音频替换。

## L043 15号线全线中间站实声均录为紫竹高新区方向且景洪路需解除华泾西别名

- 状态：已解决
- 更新：2026-11-28
- 优先级：高（修复 15 号线往顾村公园方向全线误报「终点站紫竹高新区」及景洪路旧站名报站）。
- 现象：用户反馈 15 号线开往顾村公园方向时沿途各站一直播报「本次列车终点站，紫竹高新区」，且景洪路语音未更新仍在播报旧站名「华泾西」。
- 根因：
  1. `15号线/` 全部 28 条原有中间站 `下一站` MP3（`003_锦秋路`–`057_永德路`）以及新上传的 `060_景洪路_下一站.mp3` 实际均在「往紫竹高新区」下行车上录制（先响叮咚，再说「本次列车终点站，紫竹高新区」，第 3 处静音间隙约 `6.0–7.2 s` 后才是方向中立的「下一站，[站名]……」）；其中 `003_锦秋路` 与 `005_丰翔路` 还被清单误标为 `dir="顾村公园"`。而 `full15` 默认正向交路恰为 `紫竹高新区 → 顾村公园`，导致上行方向全程播报错误终点。
  2. `PA_LINE_ALIASES['15']` 仍把 `'景洪路'` 映射为 `'华泾西'`，尚未接入景洪路独立真声。
- 教训：
  1. **核对音频须听实际语音与静音分槽，不可仅信清单 `dir` 标签**：同站仅有单向母带且母带前导含错误终点词时，可在不膨胀小程序包体（已近 `95 MiB` 音频上限）的前提下，利用第 3 个静音槽记下方向中立正文起点 `bodyStart`，运行时两段无缝拼接既有方向前导（复用 `001_顾村公园_下一站.mp3` `[0, 5.82 s]` 作顾村公园前导、`[0, 1.75 s]` 作小交路纯叮咚前导）+ 原 MP3 `[bodyStart, end]`。
  2. `<audio>` 跳播正文起点时必须先静音 `muted=true`，待 `loadedmetadata` + `seeked` 后再放开声音，并使用高频定时器（`40 ms`）在静音槽内精准截断前导终点句，杜绝漏出旧终点残音。
- 防复发：保留 `pa_audio/15号线/045_华泾西` 与 `046_华泾西`，新增 `060_景洪路_下一站.mp3` / `061_景洪路_到站.mp3` 并撤销 `'景洪路': '华泾西'` 别名（同时从清单同步退役用户已删除的 `02号线/001`–`002_徐泾东` 旧条目，总数保持 `1121`）；在 `61_pa_manifest.js` 与 `build_pa_manifest.py` 修正 `锦秋路`/`丰翔路` `dir` 并维护 `PA_LINE_DIR_INTROS` 与 29 站 `bodyStart`；在 `pa.test.js`（条目 `1121` 及全线 28 中间站往顾村公园 100% 拼接断言）、`audio.test.js`（WebAudio 两段拼接+暂停续播）与 `regress_pa.js` 场景 D 固化验证。

## L044 小黑盒严苛 CSP 下迁移报站至 Opus 14k + Base91 + 纯 JS 兜底解码（93 MiB → ~54 MiB）

- 状态：已解决
- 更新：2026-11-28
- 优先级：高（大幅压缩小程序随包音频体积以预留新线扩张空间，同时保持不失真与五端兼容）。
- 现象：原 `miniapp` 采用 `MP3 24 kbps + Base64` 方案，1–18 号线 `1,047` 段 PA 音频已占 `84.25 MiB`（`dist/` 总计 `93.0 MiB`），距 `95 MiB` 音频预算及 `100 MiB` 平台上限仅余 `7.0 MiB`，后续难以继续扩充新线实声；直接切换 WASM Opus 解码器（如 `opus-decoder` / `opusscript` WASM）会在小黑盒平台触发 CSP 拦截。
- 根因：
  1. 小黑盒宿主注入严格安全头：`default-src 'none'; connect-src 'none'; script-src 'self' 'unsafe-inline'; worker-src 'none'`——明确禁用 `WebAssembly.instantiate()`（缺 `'unsafe-eval'` / `'wasm-unsafe-eval'`）、`eval()`、`new Function()`、`fetch()` 与 `Worker`。
  2. 原生 Emscripten `asm.js` 导出产物 `opusscript_native_nasm.js`（libopus 1.4）内嵌的 embind `craftInvokerFunction zb()` 会调用 `Function(...)` 动态编译绑定壳，在严苛 CSP 下首帧即抛 `EvalError`；同时其 `_decode` 向 `HEAPU16` 写小端字节流，必须按 `outPtr = _malloc(MAX_SAMPLES * 4)`、每样本拼接两槽读出有符号 16-bit PCM。
  3. Ogg Opus 在 iOS WKWebView / 部分鸿蒙 WebView 下不被 `AudioContext.decodeAudioData()` 原生支持，须按需懒加载纯 JS 解码器兜底。
- 教训：
  1. **严苛 CSP 下的音频软件解码必须用纯静态 JS（零 `eval` / `Function` / `WASM` / `Worker`）**：可在构建期静态将 Emscripten `zb()` 替换为纯闭环参数绑定并断言零 `Function`/`eval` 残留，按需懒加载 `opus-dec.js`（仅约 580 KB），Android/桌面浏览器继续走 0 开销的原生 `decodeAudioData` 快路径，不支持宿主自动平滑回落纯 JS 解码。
  2. **Opus 14 kbps VBR (`voip`) + Base91 兼顾清晰度与极致体积**：相比 MP3 24k + Base64（133% 文本膨胀），Base91 安全字符集（剔除 `"`/`'`/`\`，可安全放进 JSON/JS 字符串）仅约 123% 体积；`build-opus-decoder.mjs`、`build-pa-audio.mjs` 与 `59_audio_synth.js` 共用单一 Base91 实现与 `parseOggOpus`（含 `preSkip` 与 `granulePos` 精确尾裁）。
- 防复发：保留根目录 `pa_audio/`（128k 原始 MP3）零改动；`59_audio_synth.js` 新增并单测 `encodePaBytesToBase91` / `decodePaBase91ToBytes` / `decodePaPayloadToBytes`；`60_audio.js` 实现原生优先 + `__PA_OPUS_DECODER_URL__` 按需纯 JS Ogg Opus 解码；`miniapp/scripts/build-opus-decoder.mjs` 在构建期强制断言无动态代码生成调用；在 `audio.test.js` 与小黑盒真严苛 CSP 无头浏览器实测中同时校验原生与强退兜底双路径（`errors: []`）。

## L045 GTA SA 模组（DFF/TXD）列车移植必须按 librw 布局逐层解码、减面与门叶拆分

- 状态：已解决
- 更新：2026-11-28
- 优先级：高（3 号线车壳由参数化 AC03 换成用户提供的 GTA SA 模组 freight/freibox/freiflat，涉及二进制模型、贴图解码、坐标系与车门系统）。
- 现象：用户要求把 `ShanghaiMetroLine3` 模组（`freight/freibox/freiflat.dff` + 同名 `.txd`）移植替换 3 号线列车。首次尝试按猜测的几何布局解析：包围盒出现 `±1e38`、法线全零、三角索引越界；DXT1 贴图解码全黑；直接输出 105 万顶点 / 62 MB，远超浏览器预算。
- 根因：
  1. **RenderWare 几何布局不是「位置优先」的猜法**：GTA SA（`0x1803FFFF`）几何 Struct = 标头(16) → 预亮色(4v，仅 PRELIT) → 多组 UV(8v × texCoordSets) → 三角(8T) → 逐 morph：包围球(16) + hasVertices(4) + hasNormals(4) + 顶点(12v) + 法线(12v)。必须照 librw `Geometry::streamRead` 逐层读，任何「猜偏移」都会在第一次碰到不同 flags 的几何时崩掉。
  2. **帧层级用行向量矩阵**：`v_world = v · R · Rp + t · Rp + tp`（rotation 的 9 个 float 是 right/up/at 三行）。按列向量会把车体零件甩到几十米外。
  3. **TXD 是 D3D9 原生贴图**：Struct = platform(4) + filterAddressing(4) + name(32) + mask(32) + format(4) + d3dformat(4) + w/h/depth/numLevels/type/flags，再逐 mip 读 size+data；DXT1 四色模式仅在 `c0 > c1` 时成立，`c0 <= c1` 是三色 + 透明；32 位 ARGB 的字节序是 BGRA。
  4. **左手系 → 右手系必须反转绕向**：GTA 是 X宽/Y长/Z高左手系，映射到项目 `(x, z, y)` 行列式为 -1，不反转三角顺序会让所有面背面朝外。
  5. **原始模组面数不可直接上线**：3 辆车合计 35 万三角、105 万顶点，必须按部件预算用 Blender Decimate 减面，并给小件设 24 三角下限。
- 教训：
  1. **二进制格式移植先取权威布局再写代码**：直接抓 librw 源码对照 `streamRead`，比逐字节试探快一个数量级，也避免「某一类 flags 碰巧能读」的假通过。
  2. **转换器只做数据，运行时只做装配**：`scripts/convert-l3.js` + `scripts/dff_decode.py` + `scripts/dff_simplify.py` 生成 `parts/51_l3_data.js`（带 `勿手改` 头注释），运行时 `parts/51_l3.js` 只合并材质与驱动门叶，与 L11/CRH3A 的既有分层保持一致。
  3. **车门按模型实测拆分**：`dveri` 部件是 8 扇门合集，按实测门中心（GTA y = -7.52 / -2.755 / 2.005 / 6.765）归类并对半拆成两片对开门叶，门组整体平移 0.3775 m 让门位居中，才能与 `doorOffsetsOf` 的 4 门/侧对齐。
  4. **模型自带内饰时禁止叠加通用内饰**：座椅、地板、顶板、司机台都在模型里，`ensureFullInterior` 对 L3 空实现、乘客跳过通用长凳，否则双层座椅与穿模（同 L041 教训 7）。
- 防复发：一次性排查脚本（`.l3_*` 探针、`l3_probe.js`、`l3_door_dbg.js`、`l3_leaf_dbg.js`、`l3_door_shot.js`）用完即删，只保留 `l3_shell_shot.js` / `l3_door_geom.js` / `l3_ingame.js` / `l3_cars_dbg.js` 这类可复用诊断；转换器唯一入口 `scripts/convert-l3.js`（`勿手改` 数据头注释）；`tests/unit/l3_train.test.js` 固化 3 种车、包围盒、8 门/侧 × 2 叶、门距 5.2 m、贴图内联、绕向与法线同向率 > 0.9、三角总量 < 6 万；`tests/l3_shell_shot.js` 隔离渲染与 `tests/l3_door_geom.js` 门叶几何自检保留供人工复核；`routes.test.js` 固化 `model='L3'` 与运行时分流。



## L046 移植列车「一进去全黑」= 非贴图材质 NaN 颜色 + 模型内饰无光源 + 单面外壳

- 状态：已解决
- 更新：2026-11-28
- 复核说明（2026-11-28）：以下保留首轮诊断与亮度记录；其中 NaN 归因已由 L047 更正，当时检查未覆盖颜色往返、重复 LOD 与司机台默认隐藏。颜色链路复核见 L047；后续凭用户仰头/低头线索定位的侧墙整块遮挡与验收见 L048，不能沿用 NaN 归因。
- 优先级：高（3 号线换用 GTA SA 模组车壳后，玩家一进入驾驶即全黑，无法游玩）。
- 现象：进入 3 号线驾驶模式后画面几乎纯黑（离屏渲染均值 9.0/255、暗像素 79%），1 号线同机位均值 56.6；页面无 JS 错误，隔离渲染车壳正常。
- 根因（三处叠加）：
  1. **材质颜色 NaN**：DFF 材质里未贴图的项 color 字段可能缺失，转换器 `(mat.color >>> 0)` 得到 NaN，`new THREE.Color(NaN,...)` 让该材质颜色与自发光全为 NaN，渲染成纯黑（运行时读到 `color: 000NaN` 是直接证据）。
  2. **模型内饰没有任何光源**：GTA SA 模组把座椅/地板/顶棚/司机室都做成几何，没有灯；隧道与夜间只有环境光，几乎全黑。项目自带车型有内饰灯带与自发光，移植车必须补。
  3. **单面外壳从车内看是「透」的**：模型外壳是 FrontSide，相机在车内时朝外的面被剔除，看到的是背景（黑）。
- 教训：
  1. **二进制模型材质字段必须逐项校验有限性**：颜色/alpha/UV 任一项为 NaN 都会静默渲染成黑且不报错；转换器用 `Number.isFinite` 兜底，单测断言「非贴图材质颜色全部有限」。
  2. **移植车壳必须显式补光**：内饰材质加自发光（贴图用 emissiveMap，纯色用 emissive=color），并按车厢布置点光（客室 2 盏 + 司机室 1 盏）；强度要按对照车型标定（首版 0.9/26 时均值 202，是 1 号线 3.6 倍，最终收敛到 0.08/1.6~2.2，实测 137.9）。
  3. **车内视角必须用双面材质**：`side: THREE.DoubleSide`，否则单面外壳在车内看到的是背景。
  4. **无头截图不能作为亮度证据**：headless 的 page.screenshot 在 composer + rAF 节流下会拿到旧帧（强制 composer/direct 渲染截出的字节一致，却与离屏 readPixels 相差 15 倍）。亮度判定用「离屏渲染 + readPixels 统计均值/暗像素占比」，并与已知正常线路对照。
- 防复发：`scripts/convert-l3.js` 材质颜色有限性兜底；`parts/51_l3.js` 内饰自发光 + 双面 + 车内点光；`tests/unit/l3_train.test.js` 新增两条断言（颜色无 NaN、含 emissiveIntensity/PointLight/DoubleSide）；`tests/l3_bright_check.js` 离屏对照 1/3 号线亮度，作为可复跑门禁。

## L047 3 号线车体泛白、窗框黑斑与透明贴图黑底：颜色往返失真且重复导入 GTA 远景车壳

- 状态：已解决
- 更新：2026-11-28
- 优先级：高（用户站台截图出现车体与内饰泛白、窗边黑斑，并反馈大块黑面遮挡）。
- 现象：实车站台视角可复现配色丢失；真实 Three.js 装配后所有纯色均为 `e5e5e5`。侧向射线在同一距离命中精细 `skin` 与 `chassis_vlo` 车壳；全线场景累计 216 盏点光。
- 根因：
  1. `l3CarGeos` 将 RGB 数组 `join(',')` 后写入材质键，再原样作为字符串传给 `l3Mat`；数组检查失败，全部回落 `[200,200,200]`。纯色还被误作线性 RGB，与 sRGB 贴图不一致。
  2. DFF 转换未排除 `chassis_vlo#m0/#m1`：GTA 用于远景的简化车壳与精细模型共面绘制，造成深度冲突；这不是增加亮度能解决的问题。
  3. 贴图 alpha 裁切错误依赖材质的独立 alpha 字段；`invalid/dont` 等透明贴图在材质 alpha 为 null 时被当成不透明黑底。
  4. `RwRGBA` 经小端 uint32 读入后为 AABBGGRR，转换器按 AARRGGBB 拆色导致红蓝对调。
  5. `l3BuildCar` 忽略 `withInterior`，每列轻量 AI 都创建 13 盏局部灯；L3 缓存也未列入场景释放白名单。
  6. 项目司机室已隐藏，但模型司机台默认也被跳过；恢复模型后又发现旧眼位在司机椅背后，须按实测座椅/操纵台位置修正。
- 更正 L046 的局限：`undefined >>> 0` 得到 0，不会得到 NaN；首轮把灰白兜底当成 NaN 修复证据并不成立。平均亮度和无 JS 报错不能证明原配色、透明度、LOD、上车与切线正确。保留旧记录的历史数值，不能将其作为本轮视觉验收。
- 防复发：单测执行真实材质与几何装配，检查 RGB 往返、sRGB、贴图裁切、玻璃、LOD 排除、灯数与门叶、模型司机台保留；`npm run test:l3` 覆盖 AI 上车/接管、重复切线/画质、共享缓存与三种视角直接读像素。截图须目视复核；不能仅凭平均亮度声称已逐像素复现大黑面。后续黑面按用户补充的俯仰线索完成局部射线与同机位对照，见 L048。
- 本轮验证：3 号线 29 项单测通过；完整 `npm test` 通过（含 21 套单元、维护机制、所有默认浏览器回归及 1/4/16 号线金标准，三条金标准差异均为空）；普通/可读版构建通过。最终站台/驾驶室/客室图已目视复核，三档 DRS 也通过。首轮对未定位的大黑面保留“待验证”；MAINT-20261128-19 根据新截图确定其为广告背板挡住图面，并完成局部射线、同机位前后对照和六俯仰视图验收，闭环见 L048。前述 757 断言为首轮历史结果，本轮为 758。

## L048 站台齐眼大黑面随抬低头退出视野：侧墙标牌图面埋在背板外侧

- 状态：已解决
- 更新：2026-11-28
- 优先级：高（上海南站侧站台平视时大块黑面遮挡）。
- 现象与证据：按用户补充的仰头/低头线索进入 full3 上海南站实际场景；默认步行落点局部坐标 (-9.32, 2.76, 60)。截图黑区的三条射线先命中无贴图金属背板 x=-11.46，再命中广告图面 x=-11.625，相差 0.165 m，重现侧墙黑板。
- 根因：广告背板中心为 SIDE-0.16、半厚 0.08，朝站台表面为 SIDE-0.24；图面却在 SIDE-0.075，落在背板外侧。出口牌同样把图面放在 SIDE-0.055，而朝内表面为 SIDE-0.16。正常侧站台边界 |x|<=10.76，与背板仍隔 0.70 m，不能将其描述成玩家穿进背板。
- 防复发：按中心、半厚度和朝向计算图面位置，在朝观察者表面前留 5 mm；射线必须先命中图面而非其机壳。验证左右站台、全部标牌、站台旋转/平移与合批前后；浏览器必须复测近墙平视和上下俯仰，平均全图亮度不能替代局部遮挡检查。默认构建交付固定包含小黑盒小程序和普通版，可读版不再生成（L049）。桌面构建不会自动重生 miniapp/src/parts.bundle.js 或 miniapp/dist。
- 最终验证：真实几何单测先红后绿，repairs.test.js 13 项通过；两侧 12 块标牌第一命中贴图（广告 0.695 m、出口 0.775 m），六张近墙低头/平视/仰头图及同机位前后对照已目视复核，两侧平视中央纯黑像素均为 0%。普通/可读版构建、完整 npm test（21/21 套件，758 计数断言，三条金标准 diffs=[]）通过，页面错误为空。
- 小程序同步（MAINT-20261128-20）：用户指出遗漏后，以 miniapp 的 npm run build 执行既有 sync 链并重建 dist，52 分片与 1047 段报站映射同步，SDK 校验 1052 个待上传文件、60.3 MiB。实际 dist 在 844×390、DPR=2 的移动浏览器模拟中通过 39 交路菜单、SDK/存储桥、步行与两侧 12 块标牌射线；平视中央纯黑占比为 0%，概览及三俯仰截图已目视复核，页面与资源错误均为空。
- 范围边界：射线标牌检查针对普通网格，跳过设施实例；俯仰图采用人工复核，自动局部黑像素断言只用于平视。既有默认落点与长椅重合未改。小程序本地构建已验证，未上传提审；实机 GPU 和真实宿主联调未执行。

## L049 用户调整构建范围后须同步活跃规范与间接入口说明

- 状态：规则已落地
- 更新：2026-11-28
- 优先级：中。
- 现象：用户明确要求以后不再构建可读版，但协作规则仍要求普通版与可读版双构建，部署说明仍优先推荐可读版，L048 还保留三端强制同步表述。
- 根因：可读版原为静态托管兼容选项，逐渐被写成日常交付必做步骤；`package:deploy`、`package:upma` 又会间接构建可读版，仅跳过显式命令不能避免误触发。
- 防复发：默认必须构建小黑盒小程序和普通版，两端均完成才算构建交付完成；不以是否修改共享 parts 为小程序构建的前提。可读版不再生成，直接与间接构建入口均不执行，缺失不补建；不改写历史结果，不擅自删除历史脚本和用户文件。
- 实际处理：先按 MAINT-20261128-21 移除双桌面版本的例行要求；用户进一步明确后，MAINT-20261128-22 将活跃规则统一为默认构建小黑盒小程序和普通版、可读版不再生成。沿用两端既有构建入口，不修改业务源码或构建脚本。
- 上轮验证（MAINT-20261128-21）：维护机制测试 14/14、文档门禁与普通版构建通过，校验 1121 个音频；可读版根 HTML 保持缺失，既有可读版部署 HTML 哈希不变。
- 本轮验证（MAINT-20261128-22）：维护机制测试 14/14、文档门禁及小黑盒小程序和普通版构建均通过。小程序同步 52 分片、1047 段 PA，生成 1052 文件 / 60.3 MiB 本地包；普通版 14670 KB、1121 音频校验通过。可读版根 HTML 仍不存在，既有可读版部署 HTML 哈希不变；小程序保留非阻断的大 chunk 警告，未上传提审。

## L050 ATO 进站控制曲线不连续导致制动与牵引反复切换

- 状态：已解决
- 更新：2026-11-28
- 优先级：高（自动驾驶乘坐平顺性与站停稳定性）。
- 现象与证据：同一套 `72_physics.js` ATO 控制器用于各线路，但普通线进站在制动命令稍减后立即重新给牵引；真实 `atoCommand → splitTraction → driveResponse → accelFromTraction → BodyChain → physics` 组合测试的旧逻辑，600m 进站记录到 82 次制动后转牵引，20‰ 上坡记录到 176 次。16m 分段探针还出现 `+1` 牵引切到 `-0.42` 制动。
- 根因：普通线以 `req > 0.42 m/s²` 启动制动，却按 `0.95 m/s²` 速度包络判断可重新牵引，两个门槛不一致；牵引/制动分别有 0.55/0.85s 建立和 0.70s 释放滞后，逐个 1/120s 子步切换指令会使两侧执行器交叠。近站 16m 单独改曲线且有低速固定牵引分支，既造成边界跳变，也可能超过低速 ATP 许可。
- 防复发：回归必须调用实际 ATO 与 ATP、执行器响应及多质点车链；覆盖正反方向、坡度、难度、16m 边界、低速许可及城市/市域/高速磁浮限速。评估每子步 P/B 命令交替、ATP SBI/EB、车门联锁、停车误差和运行时分。制动触发与减速曲线必须匹配，且保留执行器建立时间；制动余量既不能恢复牵引/制动抖动，也不能造成过晚制动。普通线过高门槛在真实线路可能导致错过停车，测试不得仅用人造短区间替代实际线路。禁止通过放宽金标准或关闭 ATP 掩盖问题。最终采用连续减速度积分与同源动力反馈，已在116520个真实子步中测得零P/B/P/B振荡及零ATP/EB；磁浮过冲0.669m造成终到失败和一处弯道SBI均由真实状态定位并恢复通过。金标准必须逐站审阅时分/能耗/误差并独立复核后才可更新，保留1e-3容差。MAINT-20261128-29/30经独立复核后由原工具生成新快照；同时补强下坡下降限速与包含16m内的全距离指令交替断言，105项实际车链回归通过。
- 后续独立复核（MAINT-20261128-31）：原磁浮终到失败由过冲导致门联锁未释放，当前连续近站曲线通过未改动的运营日结算断言。重新从当前 parts 构建后，完整 regress_quality.js 与不带 --update 的 golden.js 均退出 0，full1/full4/full16 的 diffs 全为空，仍按 1e-3 比较；105 项车链、83 项动力学、35 项 ATP 单测通过。该核查阶段未修改三份快照或控制器；后续真实磁浮限速补强见L052。MAINT-20261128-32最终完整默认链与双端构建均已通过，三份快照保持该阶段SHA-256不变。

## L051 3 号线靠近车头与进站闪黑：零法线生成 NaN 并经 Bloom 扩散

- 状态：已解决
- 更新：2026-11-28
- 优先级：高（运动中整屏或近整屏瞬时黑屏）。
- 现象与证据：用户反馈靠近车头仍黑屏、列车进站会闪黑；与 L048 已修复的固定广告背板遮挡是不同根因。真实 full3 初始站，头车局部机位 (3.5,2.76,16) 看向 (0,2.6,9.5)，直接渲染均值 46.82，后期输出却均值 0、纯黑占比 100%，无页面报错。源 960×540 HalfFloat 有 594 个 NaN 颜色分量，Bloom 480×270 输出 388800 个 RGB 分量全部 NaN。
- 根因：移植头车 c6bc8d 面板的两个顶点法线为零，四个有效三角面引用它们，射线定位到 face 326/346；模型还含退化面零法线。Three.js 顶点 shader 的 normalize(0) 结果未定义，坏像素随视角/运动出现，经多级辉光卷积扩散成黑屏。旧单测只检查三点法线总和，旧浏览器测试多为直接渲染或司机室静帧，未覆盖这个机位的后期 HDR。
- 防复发：导入几何缓存前逐顶点检查有限性与零长度，只恢复异常法线，不重算全车平滑边；无有效邻面的顶点使用有限单位兜底。头车/中间车/镜像尾车及门叶、缓存、幂等与有效法线保持原值均需验证。浏览器同时检查源 HDR、Bloom 非有限分量和最终画面，覆盖两侧车头及玩家/轻量 AI 进站位姿采样；不把 dt=0 位姿采样声称为连续物理时间推进。不得以关 Bloom、提亮材质或平均亮度代替根因修复。
- 已验证：异常法线单测修复前 2 项失败、修复后 37/37；原黑机位源 HDR/Bloom 的 NaN 均降至 0，后期均值 39.73、纯黑占比 7.8%。桌面两侧车头与玩家/AI 进站 18 个位姿采样均无非有限分量，既有上车/接管/共享缓存/DRS/侧墙回归通过；移动实际 dist 的精细后期 12 样本和标准 MSAA 1 样本均通过，代表截图已目视复核。普通版与 miniapp 既有同步构建均通过，未生成可读版、未上传提审。
- 历史验收边界（MAINT-20261128-24）：该轮仅解决图形黑屏，默认链还曾出现磁浮终到结算失败及数值金标准差异，未宣称整仓全绿；旧失败保留原记录。后续 ATO 修复与数值审阅见 L050，MAINT-20261128-31 已从当前源码独立复测原品质/磁浮断言和严格金标准均恢复通过，MAINT-20261128-32最终完整默认链已退出0，含原L3后期回归、磁浮结算和严格金标准。设备实机 GPU 与真实小黑盒宿主仍未验证。

## L052 高速与下降临时限速预告不完整导致磁浮反复依赖 ATP

- 状态：已解决
- 更新：2026-11-28
- 优先级：高（真实磁浮车型的自动驾驶控制完整性）。
- 现象与证据：L050 的连续控制已恢复原磁浮终到结算，但实际 miniapp/dist 在 fullCF 运营日仍记录7次SBI、0次EB。逐120Hz子步确认第二段beginDriving后计数从0开始，首次介入前/后车速271.2768→271.2612km/h、许可269.2784→269.2534km/h；7次原因均static，许可每子步降0.025km/h，正好对应临时限速3km/h/s的时间坡度，不能误归因于图形或空间曲线。
- 根因：ATO预测0.65s后的车速，却使用当前时刻的下降限速目标，且静态原因的时间限速没有减速度前馈；另外CBTC固定900m空间预告不覆盖高速制动距离，纯函数反例与8项新增回归可复现远方曲线/车/信号/站/道岔未监督。两者是分别验证的缺口，不将真实CF事件错误归因为900m。
- 实际修复：ATP与ATO共用slowzoneSpeedAt时间曲线；ATO预测到min(now+0.65,until)，按当前主导限速至未来限速的差分前馈，覆盖宽限/封底/到期/主导权交叉；空间、时间与站停前馈取更强制动而非相加，坡道由现有effort-coast补偿一次。空间预告按实际车速、aSafe和反应距离扩展，保留900m最低值，扫描限于真实线路前方；未改ATP触发阈值或联锁容差。
- 防复发：CBTC新增正反/下坡及远方各类目标和时间曲线兼容边界；真实车链覆盖下降临时限速、下坡、宽限/封底/提前到期、空间与时间限速主导权切换。fixture安全计数初始化0并严格===0，避免undefined++变NaN后被!counter假通过。原磁浮终到断言保留，追加真实车型零ATP/EB要求。
- 最终验证（MAINT-20261128-32）：普通版npm run build && npm test完整退出0，维护机制14/14、其余21/21套单元835计数断言，CBTC49/车链118/动力学83均通过；实际116520子步无控制振荡、ATP/EB均0。桌面强化品质专项和实际移动包fullCF均正常结算：388模拟秒、results/intermission、logLen1、停车偏差+0.095396m、门回路导通，ATP/EB均0、事件列表空、页面/资源错误0。full1/full4/full16严格比较diffs全空，保留1e-3容差，三份快照SHA-256不变。普通版与miniapp既有sync构建均完成，独立只读审查无阻断；未生成可读版、未上传或部署。

## L053 16A02资源移植必须保留原尺寸、动态LCD原绘图和同源采样语义

- MAINT-11验收结果：106/106音频单测、fixture语法、正式test:l16:miniapp和202文件/228字段静态契约（无tsc）均exit0。真实暂停恢复绿例在1530.1ms墙钟推进.621333s音频后通过，正式追加为.6s音频/598.9ms墙钟；两者真实原采样active且1声源、暂停后0声源/active=false，motor/legacy=0、errors/bad=[]。恒.05增益负例在.621333s音频后仍按原互斥断言exit1，证明不是等待数值变绿或放宽阈值；首败缺失当次时钟数据的限制保留。
- P4追加验收发现的夹具时钟问题（MAINT-20261130-11，验证中）：完整默认链和移动输入已退出0后，L16 miniapp首跑报原采样/合成叠音，首败缺少增益与音频时钟值，不能精确还原当次原因。两次不改断言的诊断复跑通过，但记录约250/313ms墙钟时音频时钟仅10.7ms、legacy增益仍.808；WebAudio自动化不能以600ms墙钟等同600ms音频时间。真实AudioContext暂停900ms的原夹具探针稳定exit1（音频仅.12s、legacy=.0907558），证明等待假设会误判。只改测试按真实音频时钟等满.6s，保持原.001阈值、40×120+600=5400ms墙钟预算，停滞明确失败；不改60/59c业务音频、PA/原Vorbis或P4产物。暂停恢复绿例、真实增益恒.05反例和正式追加正在验证，首败保留。
- 状态：已解决
- 更新：2026-11-30
- 优先级：中（16号线原版车辆资源移植）。
- 现象：用户提供shLCD-16A02-16号线完整MTR资源包，要求原封不动接入既有16号线。原包包含545个方块、93个分组、118条parts配置、三款4096²涂装、原动态LCD及四款字体、54段Vorbis加减速采样；只换一张贴图不能称为完整移植。
- 根因风险：项目旧车型长22.8m、门位±7.6m，原properties长24m、门位±8.125m；按旧车长缩放会扭曲外形并使门/屏蔽门/乘降错位。Java AWT绘图不能直接在Canvas执行，原屏幕槽位是倾斜面；需保留drawScreen绘图主体并适配坐标、字体、状态和轮播，不能自创简版。
- 防复发：源包只读，全78文件原字节归档并逐文件SHA-256核对；转换器从仓库来源目录再生成内联数据，不写个人路径、不降采样、不重绘、不合并掉门语义。模型、LCD、声音分别验证后再跑真实游戏和双端构建。
- 资源与兼容：原4096²纹理按实际涂装懒加载并共享；四款原字体仅16车型首次需要时加载；每列左右两张LCD纹理随列车销毁，不进入全局模型缓存。原Vorbis不支持时明确回退项目合成，不把Opus兜底冒称Vorbis解码；资源包未含ac19门音，不伪称移植。
- 审阅闭环：实体前端与线路dir不可重复翻转；原part.display的62个目的地/下一站实例必须独立于atlas合并且消费padding；LCD停站必须以当前服务served为权威（含Set/空计划），不能只看页面变体。普通AI真实接管前后13站→6站错误已复现并修正。
- 新发现的完整链回归：full16旧金标准能耗37.467变为36.858，四站depDelay各增加0.008s；full1/full4未变。原16A02模型迁移后可见乘客由旧AC16负载布局的[10,14,15,11,12,14]（76人）变为门厅视觉样本[2,3,3,2,2,3]（15人），同一passengerCount又直接参与物理总质量，质量232712→228930kg，能耗变化几乎按质量比例缩放。不是ATO/ATP直接改动，也不是已批准的新载客模型。
- 修复（MAINT-20261129-02）：新增纯函数 `parts/65_train_load.js` 固定旧AC16 22.8×3m、±7.6m座站布局及既有座站率散列，只为16A02产生独立operationalPaxCount；`passengerCount`仍只代表可见人物，不伪报视觉人数。载荷只由开局/运营客流事件刷新，重绘/接管不变；运营日存档追加可选六车快照，严格校验和恢复，无快照的旧v2档沿用重建时的旧兼容规则。
- 最终验证（MAINT-20261129-02）：纯载荷策略8/8；`npm run test:unit`26/26套、1029可计数断言；静态契约172文件/228字段（本机无tsc）；限定改动范围`git diff --check`通过。正式普通版39165KB/1121音频与miniapp sync双端构建均退出0；miniapp 844×390/DPR2专项通过、errors/bad/warnings=[]、gateUnchanged=true（桌面Chrome Android仿真，不代表真实Heybox宿主）。最新`npm test`全链退出0，默认链25/25套、1015可计数断言；full1/full4/full16严格`diffs=[]`，full16能耗37.467kWh回到原快照。未更新任何golden或容差。宿主设备/GPU及远程部署未执行。原上游在途终点文案quirk保留，不擅自优化。

## L054 16A02驾驶室视角、仪表台与客室LCD深度隔离

- 状态：已解决
- 更新：2026-11-29
- 现象：16号线驾驶室视角出现黑色车体/反向灯片与遮挡，原有通用仪表台按旧车型位置布置且被L16整体隐藏；客室LCD Canvas内容正常，但车内实际屏面出现黑色噪点。
- 根因：16A02原司机室只提供地板、后隔断和侧墙，没有可用驾驶台；L16复用的通用驾驶台不在原24m车体的驾驶室坐标契约内。原车头和灯片含重合的内外面，双面材质会把外部贴图带入驾驶室。客室动态LCD与原始倾斜槽位共面，DoubleSide加polygonOffset不足以消除深度竞争。
- 防复发：L16驾驶设备必须以原驾驶室边界和车体坐标为基准单独构造，驾驶/漫游/外视角显隐由实际相机状态统一切换；外部灯片只保留朝外面，驾驶室反向面使用中性内衬；动态LCD沿真实法线留出物理间距并只渲染朝客室面。视觉回归必须同时检查屏幕视锥、中心射线、车头内外面与实际相机同步器，不能只检查Canvas有无像素。
- 验证范围：模型2611/0、LCD66/0、载荷8/0、静态契约172文件/228字段；真实Puppeteer正视/低头三屏可读、外视角隐藏且页面错误为空。普通版39171KB与miniapp 1052文件/84.2MiB双端构建通过；`npm run test:l16`、`npm run test:l16:miniapp`及完整`npm test`均通过，full1/full4/full16严格`diffs=[]`。真实设备GPU仍不在本地验证范围。

## L055 全网车站外部资源接入必须按线路—站点与站型规则覆盖，并保持导航和门位同源

- P4本地验收收尾（MAINT-20261130-10/11）：完整源门体与两端26服务/532站、生命周期/回退、100图既有逐图证据、默认与移动追加、正式双构建均已完成，详见L058与L053；本条全网接入仍保持待验证，剩余P5完整124服务方向/真实GPU/Heybox/p95及公开授权不因P4结案而视为完成。
- 状态：待验证
- 更新：2026-11-30
- 现象：用户要求将上海地铁装饰模组接入计划应用到全部上海线路车站；原JAR的模型/贴图不直接兼容现有station-kit，且主线数组遗漏支线专有站的风险不能用少量截图排除。
- 根因风险：Minecraft block JSON继承、贴图别名、box UV与Java行为需要独立适配；同名换乘站/共线服务/交路变体不能只按站名缓存，替换设备时还可能改变门位、碰撞或动态信息。
- 防复发：以当前LINES及ROUTES.stations并集生成覆盖清单；按站点覆盖→线路/站型→通用默认选择，保持doorOffsetsOf、PSDGroup.setOpen、导航/客流/票务接口。来源、授权、缺失材质、预算、共享/专有资源分别记录；阶段完成要求全网自动遍历与双端最新构建验证。
- 前期处理：形成[全网接入计划](SHMETRO_INTEGRATION_PLAN.md)，核得21类线路、27线路记录、39交路、416去重站名、532线路—车站组合，包含支线及3/4共线。
- P0/P1实施（MAINT-20261129-05，验证中）：新增从实际交路/服务规则再生的覆盖矩阵、来源转换与校验管线、按需实例化共享缓存和旧外观回退。动态文字按装配实例持有，不与静态资源缓存混放；通用场景销毁主动释放装配，保留共享几何/材质/纹理。P1默认保持既有站景，P2—P5和公开分发授权仍未完成。
- 回退复验：多个贴图依次失败曾重复销毁已回退的旧外观；现仅对assembled装配执行首次回退。真实Three双贴图、捕获式legacy节点与原场景销毁组合验证保留旧节点，禁用组也不被其他组失败重建。
- 本轮已验证：改动前单测26/26套、1031可计数断言；新增覆盖矩阵184项、runtime/profile 36项、独立几何/纹理负例39项、维护规则15项通过；既有交路43项和报站50项通过。冻结后完整单测30/30套、1326可计数断言通过；真实6代表资产1962三角/18批/10贴图/107484原PNG字节通过独立校验。原station-kit、新来源/再生成/派生回执及全网门禁均通过；静态契约185文件/228字段通过（无tsc）。普通版39831KB/1121音频与miniapp sync后1052文件/84.8MiB均正式构建退出0；SHMETRO普通版专项退出0；小程序首跑出现单次首款GL1282、保留失败报告，无代码/产物变更的诊断与正式复跑通过，根因未定位不标修复。原材质六件实渲染/十轮缓存/私有释放/回退已验证，TVM另补正面同原图核对未镜像。最终npm test及追加test:mobile/test:l16:miniapp串行退出0；full1/full4/full16严格diffs=[]且原金标准SHA未变。P0/P1本地实现/构建/回归已完成；未定位偶发GL、真实GPU/宿主、公开授权与P2—P5保持上述边界，不冒称稳定首跑全过。

- P2续作（MAINT-20261129-10，浏览器验收前）：标牌/墙地/TVM已接buildStation，独立规则覆盖532分线站点，P3/P4仍保留原系统。修复相邻非整数米砖面的连续UV相位、倾斜贴面的完整仿射变换、同步/异步失败回退及实例缓冲/原Canvas所有权；新站景16组和原P1runtime36项通过。完整业务单测33/33套通过（1409可计数断言，含532文字及配置检查）；原网络生成器只更新42来源SHA，覆盖/服务矩阵不变。P1与GL夹具用独立library保留冷缓存/十轮释放/拒清活动资源，正式双构建和实际全站浏览器结果待回填。

- P2浏览器门禁修正（MAINT-20261129-11，验证中）：普通版和miniapp正式双构建通过后，P2首跑在configuration检查误把Node聚合的hasErrors当成页面snapshot字段，visited=0即退出1；保留原失败报告。checkpoint改为页面采原生codes/errorCount，再从attachGlDiagnostics.snapshot合并driverErrorCount/hasErrors，仍严格要求false，不把undefined转为无错误。此为新增测试缺陷，不归咎模型或GL驱动。续跑实建511组合/478站通过后，定位高架亭BFS把stairs.to和地坪差1.52m误用设备层1.2m筛除；游戏原walkLevelAt明确接受该落点并在concourse clamp落到地坪。测试改用原生楼层判定和实际clamp后的落点，不扩大碰撞/可达容差、不移动锚点；80仅公开既有classifier。原生正反例单测加入后站景17组通过，残余平台入口定点复验与全网重跑待回填。

- P2原生入口续验（MAINT-20261129-12，本地最终验收完成）：江杨北路/5号线莘庄的nav没有楼扶梯而有站台TVM，旧回归仅从垂直交通起步必然假报不可达；定点原报告证实公共购票入口可用。73将原enterWalk坐标计算原样抽为无副作用walkPlatformSpawnLocal并共用，80公开；测试以当前服务方向的原生入口经真实clamp后作为补充种子，不从任意空地或TVM倒推起点。原设施种子、BFS步距/碰撞/容差和设施优先区不变，原生种子不套楼梯半径偏移。先红后绿单测覆盖三站型/双向/窄站台/指定zLand/无设施及隔断和入口封堵反例；最终原生网格连接按.05m逐段clear防近墙跳种；station18/18及业务33/33套通过，正式双端重建、两端各532组合/26服务/21类线路原生输入/10轮释放/两类回退、P1两端与完整npm test及mobile/L16-miniapp均退出0，三golden严格diffs=[]且原SHA未变。主代理实际读取两端代表图，并补齐被柱遮挡的TVM正面与open_cut_sunken模板；不把绘制回调当可见证据或把同交路多模板误当已有全部截图。P2本地最终验收完成，P3—P5及真实GPU/宿主/足量p95和公开授权仍未验收。

- P3开工（MAINT-20261129-13，实施中）：闸机/安检/监视器外壳/AED按实际站厅边界接入；标准0.55m通道小于玩家0.60m碰撞直径，必须验证0.90m宽通道和原楼扶梯/TVM/换乘连通。新增实体碰撞与可见几何同源，无合适站厅时记录保留原因，不挤占站台或迁移既有导航锚点；静态开放外观不隐含新检票/扣费或安检玩法。资产18件/7364三角及原预算门禁、49来源/118几何负例和完整业务34/34套已通过；实际源BB inflate和原PNG保留，监视器仅暗屏外壳。原side保留偏置原点后fit，监视器/AED的源-Z正面须+PI/2朝厅内-X，不能以只看bbox或拍背面代替朝向复核。正式双构建已完成；首轮普通版实际532组合中531通过，罗山路同站普通/快车的新增换乘探针失败，续MAINT-20261129-14。该站P3明确保留且无设备；ph>75时原中线z86有立柱，原44客流走xOff±.86双通道，新探针不能只试一条中线便假报不可达。修正须消费原通道并保留实际碰撞、夹紧与完整封堵反例；移动端/十轮/三代与完整默认链仍待验收。

- 续验结果（MAINT-20261129-15）：普通版与miniapp P3均完成532/532站点、26/26服务，10轮资源生命周期、3种闸机代际和2类回退通过，failures=[]；普通版P1 184/49/118/36单测及浏览器专项通过，miniapp P1与GL/产物保护通过；默认npm test、test:mobile、test:l16:miniapp均退出0，严格full1/full4/full16均diffs=[]且金标准SHA未变。WebGL两端各23阶段通过、browserErrors/GL errors为空。后续仅需最终双端构建与文档/差异复核；P4/P5、真实GPU/宿主、足量p95和公开授权仍不在本轮范围。

## L056 偶发GL错误必须按阶段与真实驱动消息取证，软件兼容规避不能冒称全平台根治

- 状态：待验证
- 更新：2026-11-29
- 历史：MAINT-20261129-05首款sign_exit后首次读到1282；MAINT-06至08补齐分阶段累计、原时序/隔离与trace门禁，但未复现运行时根因。历史报告和失败事实保留。
- 本轮真实复现：MAINT-20261129-09在未重建的旧miniapp产物上，原时序8轮第2轮、追加12轮第1/2轮读到1282。console与CDP同报glBlitFramebuffer读写同一帧缓冲的反馈环；追加两次失败的全程被动原生计数均显示应用blitFramebuffer=0（各76次纹理上传），表明该blit来自浏览器/驱动内部，不能归因首款sign_exit或业务显式blit。
- 已证测试缺陷：首款之后才取错会错归因；普通驱动warning原先只保存、不影响专项通过；滚动消息可能覆盖早期错误。旧资源测试切画质不完整绘制后期；新增缩放测试首版在autoDRS=false时未实际缩放，经审阅改为逐档断言真实绘图目标宽高递增并还原状态。
- 兼容处理：复用同为high-performance的启动检测上下文，仅SwiftShader/llvmpipe/softpipe/Software Rasterizer/Microsoft Basic Render Driver关闭原生MSAA；实际硬件与未知后端保留旧移动MSAA配置，桌面仍按旧配置。软件直出边缘不再有原生MSAA；该处理是有范围的规避，不是修复浏览器内部实现。
- 验证边界：关闭MSAA与CPU Canvas两组单变量实验各6轮均通过，不能据此区分二者的因果；四组最小GL例共600帧/300次上传均未复现。驱动内部精确触发与真实GPU/Heybox宿主仍待验证，不把状态改为已解决。
- 防复发：driverErrorCount独立单调累计，hasErrors同时覆盖原生错误和真实GL错误warning，普通ReadPixels性能提示不判故障；最早错误不随之后150条普通warning丢失。新增后端策略16项和诊断25项单测；默认npm test接入普通版/miniapp各23阶段完整绘制、A→B→A切线、真实缩放和实际装配/动态面/清缓存重建。原时序冷启动保留逐轮报告，不用追踪或隔离通过替代它。
- 最终验证：静态契约189文件/228字段通过（本机无tsc）；维护检查、31/31套业务单测/1354计数断言、完整npm test及追加test:mobile/test:l16:miniapp均退出0。正式双端构建通过；新软件context实际antialias=false，两端各23阶段累计原生/驱动错误0，真实缩放宽高递增；两端SHMETRO六资产/十轮缓存门禁通过。新产物默认context-policy的12轮原时序冷启动全部GL0；三金标准diffs=[]、原SHA不变。实际读取驾驶/资源及两端绘制截图，详细结果与有限验证边界见MAINT-20261129-09。

## L057 几何源码CRLF新增行被Git判为行尾空白

- 状态：已解决
- 更新：2026-11-29
- 现象与根因：31_shapes.js整体使用143个CRLF换行，新增5行的CR被git diff --check按尾空白报告，历史维护为保护已有修改一直未处理。
- 实际处理：31_shapes.js的CRLF规范为LF，未改变注释、表达式、几何参数或移动端倒角上限。全仓diff随后定位普通版HTML中原LCD函数的CRLF、独立CR、5个JSDoc尾空格和5个空白行。build2统一输出HTML换行；convert-l16-lcd只规范译出代码的换行、JSDoc尾空格和纯空白行，再由原生成器更新51_l16_lcd_data.js。归档原字节、字体/纹理和显示逻辑不变，未手改生成物。
- 防复发与验证：按字节检查确认除换行外内容一致；限定31_shapes.js的git diff --check退出0，repairs.test.js扩充为14/14，直接执行真实build2输出表达式并比较CRLF/独立CR/LF模板及转义文本语义；LCD67/67含再生字节一致、无尾空白及字符串内容不变；最终全仓git diff --check退出0，普通版/miniapp正式构建与完整默认链、移动专项均通过；生成产物走普通版build2与miniapp既有sync链，来源与三金标准原值保留。

## L058 P4全高PSD候选面板与半高门源模型必须分流

- 最终本地验收（MAINT-20261130-10/11，已完成）：原生RoutePath/服务停站、Java六面UV、首中尾两侧五开度、侧别端帽和完整全高源装配已闭环。普通版maint09终态与当前构建SHA核对一致，miniapp maint10本轮exit0；两端各26/26服务、532/532站、24全高源审计及half-only/APM分支、3实时联锁/1双岛、10轮逐对象释放/缓存平台、3回退/恢复、GL/driver0、产物保护全部通过。两端各50图已有逐图审查，本轮核对100图清单/同源报告与普通版50张原审查SHA并抽查，不冒称本轮重做全部目视。完整npm test、mobile通过；L16追加首败保留，按L053修正夹具音频时钟后正式追加与真实暂停恢复/恒增益故障反例通过。最终双构建exit0，完整HTML/dist树和三golden SHA保持受测值，P4本地范围/L058结案。原端帽极外缘局部文字覆盖、半高block源/APM保留、字体与实时文字适配及P5/真实GPU/Heybox/p95/公开授权边界继续单列。
- 接续核验（MAINT-20261130-10，验收中）：不能用对话截图的过程数字覆盖已落盘终态。当前普通版maint09-final已complete/passed=true，26服务/532站、10轮逐对象释放、3回退/恢复、3联锁/1双岛及GL0通过，HTML SHA与当前fbf06803...一致；miniapp旧报告仅7服务/233站、无最终GL/产物收尾且无存活测试进程，须保留并独立重跑。两端各50图已有完整逐图审查，明确原端帽极外缘局部文字遮盖与NPC隔离范围；当前仍须完成miniapp全网、完整默认链、移动追加和两端最终构建后才能结案。
- MAINT-09实际红绿：新增真实raw cap两个Main particle角点经实际header placement测物理外侧的2方向×2端独立断言，先18过/1败，+1/minZ偏内[.07125,.285]m、+1/maxZ[-.285,-.07125]m；-1无违例。只改+1两端选型后full19/19、station31/31、typecheck202/228（无tsc）退出0。主代理已读原左右cap/multipart与新断言，source geometry/UV/ref/Top quad及门位未变；新正式产物及双端验收待续。
- 端帽源审（MAINT-20261130-09）：50+50实际采集和逐图审查发现末侧白色端帽压邻接字形，原cap字节/完整Java渲染核对后确认两种情况：当前全局首leftEnd/尾rightEnd在inward=+1把cap朝内，属项目装配错误；inward=-1已向外。原left cap Z[.625,1]、right Z[0,.375]，facing=west无额外旋转，须按站台侧选物理外端，不改源几何/fit/ref/quad或门位。另原cap横跨source plane、前凸.11815625m且原Top没有AIR suppression，可产生外边徽号局部覆盖，必须作为源可读性边界单列，不一概隐藏端帽。旧50图review是源审前快照，不可据0confirmed外推全P4通过。
- MAINT-08夹具修正完成：按实际Z升序选择首中尾，保留原openingIndex并独立记录openingRank；以门洞中心匹配真实leaf indices，selectedOpening含邻位/物理排序/源角色，sourceInstances按匹配叶集合校核。端/中类型来自实际fullLayout moving roles，移除index*2假设，原base20相机与所有源/行程/恢复断言不变。只读独立核对确认业务端门就是物理首尾（full11 raw0为rank25→叶50/51；物理首尾raw25/raw4→叶0/1、58/59），没有业务门位缺陷。新语法/双端50计划/原532计划通过，实际新图和全网默认待执行。
- 五帧续验（MAINT-20261130-08）：新正式双构建后targeted真实exit0，express两侧variant/next罗山路及实际runin服务副本正确，十轮逐实例/共享释放与平台、3回退/恢复、GL0和产物不变通过（首轮3137私有/164共享，P4实例缓冲1904）。随后ordinary visual first断言失败：p.openings原序index0对应真实叶indices50/51，不能把两种原序当openingIndex*2。42以openings排序副本生成leaves/固定段，38full按该叶序确定物理端部；新序列必须按实际Z首中尾及门洞中心匹配叶索引，不改原门位或放宽相机/源断言。首败14张/0序列报告保留，mini视觉和全网/default未因依赖链而启动，不能记50张通过。
- MAINT-07夹具收紧：释放以真实mesh对象→P2 watcher稳定index绑定，逐root/live layout/每材质批及动态实例要求一次dispose，完整full移动/端/固定/header/灯与half左右按适用源核对；缺源从真实full1 layout选moving及half右源，删除/原对象恢复并分别严格要求full-height-source-unavailable/asset-unavailable。正常遍历不再从实际r.fallbackReason自证允许回退，只有APM/显式注入才能回退；全高/半高必须assembled。native def身份oracle明确非空且精确匹配。语法/数值计划/双端50图计划通过，不代替浏览器。
- MAINT-07显示修复实测：只改38full与full单测，真实new RoutePath/buildEffectiveRouteDef的原生载体测试先15通过/3失败（routeId=null、express下一站错报华夏中路、服务缓存carrier丢失）；修后18/18、station31/31与typecheck202/228（无tsc）通过。runin只对绘制输入副本筛服务停站并标project-live-served-stops-runin-only，原Canvas主体/sourceStations/railmap全序、原路径served/stopS保留；缓存覆盖def/两层身份/计划引用及内容，50次同态零重绘/零矩阵写和版本稳定。完整业务单测35/35套/12591可计数项已退出0；正式双端/targeted仍待执行。
- 正式新失败（MAINT-20261130-07，修复中）：MAINT-05普通版全26服务/532站后exit1，快车门楣variantId从RoutePath缺失顶层字段回退std，而有效身份在path.def；runin元数据和原绘制也误取相邻跳停站。显示适配必须同时支持原生RoutePath.def与plain route，按原served/stopPlan派生服务邻站、保留source/railmap原序，并把身份/计划纳入服务缓存，不用玩家G污染AI。十轮释放夹具仍硬要旧候选psd_glass_bottom_single而fatal；真实watcher私有/共享处置已过，不据此宣称产品泄漏。新夹具须绑定实际root/实例对象与watcher索引逐个确认一次释放，不能靠重名或删旧断言转绿。旧失败报告保留，两端重建/targeted/全网/默认待真实结果。
- 验收补齐（MAINT-20261130-06）：真实72/74片段的新setService记录测试已通过station31/31、full15/15：run未来目标0写，stop/dwell×左右/内外8组合每次仅实际门组写，玩家与同轨/对向AI保持独立line/route/direction/destination，切target/股道释放旧锁。原mock未提供setService会被typeof跳过，直接在浏览器逐组调用setService不代表真实占用桥已验收；新增用例保留全部原物理/矩阵断言。visual-only已实装20基础图+首中尾/两侧五开度30图，源实例/互斥灯/门楣视锥/状态与矩阵恢复均有严格检查；两端plan-only退出0、50张计划非实际目视通过。原数据没有实际站台号，destination的platform.name显式缺省/留空，不伪造现场编号。
- UV根因与约束（MAINT-20261130-05）：ModelSingleCube为Java Y-down，通用block faceUV为Y-up，先套用block角点再Rx180会使四侧U/V同时反向；顶/底还涉及独立角点和反向V矩形。必须逐六面按原ModelBox/TexturedQuad顶点→(U2,V1)/(U1,V1)/(U1,V2)/(U2,V2)对应关系再转V-up，不能翻改PNG或共享block faceUV。独立六面位置→UV与非对称箱体测试先52通过/2失败，修复后54/54；16份真实Java叶/灯源和原22资产冻结检查均通过。新派生hash为ce5a22d21b0ede18ba40059f3701ef74ff8f4488e1690bc1e5f8e494dafa8057，69资产/9224三角/137批/56纹理/1447795原PNG字节未变。新产物目视与双端全链仍待验收。
- 新续验（MAINT-20261130-05，进行中）：本轮无存活后台作业；maint04-ordinary回执passed/complete=false、lifecycle=[]且无最终GL收尾，访问532站和failures=[]不等于完整通过。定点full15/15、station30/30、runtime36/36及check:shmetro已退出0。主代理实际读取全高开/闭图及原top-left PNG，发现移动叶黄色警示文字倒置而原图正向，正在按ModelSingleCube顶点/UV约定独立核对；不得直接翻改原PNG或以相机绘制回调冒充可见正确。原visual-only仍只采20张0/1图，测试索引所称中/端五帧尚未实现，本轮补齐后须用新目录实际双端采集、逐图审查及完整全网/默认验收。

- 状态：已解决
- 更新：2026-11-30
- 接续验证与修复（MAINT-20261130-02）：首轮真实P4浏览器回归的full11特写失败于夹具要求全站所有源根/互斥灯态都在单一近门相机回调；已分离门位目标源，并把此前只定义未调用的fullSourceAudit接入真实站点；完整读模型必须使用运行时保存的layoutInputs，不能以估计顶板高度/不存在的预算字段或错误的原始mount方向冒充源验收。另独立字节码/真实布局计算确认端部门layer1/layer2法线侧顺序反转，只交换两层depthOffset，保持全行程/半行程及宽度偏移；短暂Canvas失败后setService重试成功现立即恢复上次合法门位，不等待下一次物理门动画。专项full15/15、station30/30、runtime36/36、repairs14/14及资产/网络/typecheck门禁已通过；双端完整浏览器、连续动画视觉、默认回归和正式构建仍待本轮跑完，不以中断报告或旧产物签收P4。历史失败/回执和golden均保留。
- MAINT-04实测：正式普通版P4已走完26条路线、访问532/532站且基础stationPassed=532，GL错误0；25路线被fullSourceAudit附加断言判失败，不能记P4通过。首批报告显示source bounds中心而非matrix[12]才是层深比较依据，middle-fixed与end-fixed源方向不同；l34共享3/4线的9个服务站均是half-height，缺少full-source合法。审计夹具已修正并保持旧报告备份，新ordinary/miniapp回归仍待运行，P4不结案。
- 当前续验（MAINT-20261130-03）：源码/定点测试和资产/网络门禁已经通过；双端P4浏览器、完整默认链和新产物正式构建尚未在最后一次层位与oracle修正后重跑，故L058/P4不结案。旧MAINT-23只适用于被冻结候选门体，不作为本轮完整source验收。
- 新续作（MAINT-20261130-01，实施中）：用户明确指出全高端部/中部、destination/railmap及原包动态渲染尚未完成。本轮以归档RenderShanghaiPSDDoor/Top字节码和真实blockstate为依据补齐，旧候选/半高/API及此前失败记录保留；新增服务信息只写实际占用门组，不改变门位、停车、导航或票务。尚未完成的新转换/全高运行时、双端构建与回归不得计通过。
- 本轮来源防复发（MAINT-20261130-01）：真实bytecode表明门叶平移在local-X（LEFT正/RIGHT负），灯从开度追加前的副本矩阵排队且仅upper画，不能沿用早期审计的局部Z口误。完整Top投影必须与source multipart的canonical轴和unit-block参考一致，不可把独立端帽的宽轴当整个门楣宽轴。新接上游依赖还须区分mtr/shmetro真实命名空间及纹理ID，不得用无条件同名别名覆盖原raw或旧候选材质；发现即保留候选、修正再生后重验。
- 现象与根因：原归档的全高PSD玻璃块模型是静态block模型，真实动态门叶由Java自定义渲染器生成；半高安全门的静态左右erailing_glass模型与erailing_door.bbmodel动态源并存，须区分本轮已适配的静态源与未移植的动态渲染。若把全高bottom/top玻璃按高度缩放到半高门，会得到尺寸看似合理但来源、材质、侧别和开门轴均错误的门体。
- 本轮处理：MAINT-20261129-16先交付全高bottom/top候选与半高/APM回退；续作MAINT-20261129-17将convert-shmetro.js升级为p4-v2，加入erailing_glass_bottom_left/right两个各220三角的原block源及各自纹理（来自erailing_glass_1左右lower state，未移植erailing_door.bbmodel）。half-single按原门叶dir分配左右实例，full-split保留上下候选，APM继续显式保留原门体；门位拟合覆盖只改变面板矩阵，原门洞/门叶锚点不移动。动态闭锁复用实时doorEnable、速度及PSDGroup.setOpen，拒绝继续开门但允许关门；纹理失败恢复原门叶。
- 防复发：不能把全高候选面板写成原包动态PSD完整还原；top面板仍有4个源材质缺失并使用项目显式映射，psd_door_* blockstate仍为空。半高必须单独验证左右源/纹理、source X→运行时Z轴和内外侧；不得用旧的半高回退断言冒充新门叶验收。完整P4仍需端部/中部/destination/railmap变体及全网双端证据。
- 续作验证：站景28/28、资产49/49、convert-shmetro.js check通过（713来源文件、22资产、派生hash 21764db73c4907fe934de48c77d1859f5a01b183b16f647726708548e70cb855）；静态契约198文件/228字段通过，tsc未运行。MAINT-17文档门禁和首轮正式双端构建通过，默认链34/34套/12586可计数断言后继续浏览器回归。MAINT-18专项首轮暴露实时夹具与共享闭锁问题，前述双构建仅对应修复前版本，不计最新最终验收。
- 跨模块根因与处理（MAINT-20261129-18）：72把玩家doorEnable/速度广播到同站全部PSD，而74的AI共享同一门组；换target只关门、不清旧锁，导致对向AI或后续AI无法开门。新增玩家单门组所有权同步，切站/切股道释放前组，69销毁含该门叶的根时清除锁与引用；显式全站管理API保留。真实72前缀+74.updateAiPsd组合单测先重现对向AI被锁，再验证单侧、旧站释放、后续AI原位移开门及定向销毁，29/29通过；repairs14/14与198/228契约通过。
- 新验收约束：公共advance可能在v>0.5时实际离站并推进target，浏览器夹具必须记录target/stopState、检查当前侧和旧侧释放，不能把旧站全部侧门锁定当作安全要求；初败报告和中断事实保留。MAINT-18修复后普通版前6/26服务、202站与全/半高实时探针均通过；因MAINT-19复核发现同向前车残留，主动中断并保存报告，不计完整通过。
- 占用阶段补充（MAINT-20261129-19）：G.targetIdx是未来目标，不代表玩家已占用该站台；只缩小为单侧仍会在区间误锁同向前车。72认领条件改用现有onStopped/onDeparture的stop/dwell阶段，run传null释放；门动画也只写同一activePsd，列车自身关闭动画照常。实际72整段门动画+74 AI组合测试分别先复现同目标run误锁、run旧门动画写未来PSD，再验证同向前车原行程开门、列车继续关门且目标PSD不被写入。站景29/29、repairs14/14、198/228静态契约通过；MAINT-19已重建双端并开始串行全网/默认验收，最终结果待回填。
- 视觉证据补充（MAINT-20261129-20）：借用P3整站相机时nav.areas[0]可能是站厅或天桥；人工读取首次全/半高图分别只见闸机站厅和桥顶，没有PSD，不能据此签收门体外观。数值全网与相机证据分开：保留原整站相机作生命周期平台期，另按实际leafX/baseY/height/inward和门洞位置取平台侧开/闭门近景，记录真实绘制源与机位，并用独立visual-only补验。MAINT-20普通版已采集20张，实际读取全高四图与半高左两图可见完整开闭，半高右两图有前景NPC遮挡，不能记无遮挡通过。MAINT-21只在视觉夹具中临时隐藏并恢复StationCrowd.group，全部门体、固定结构及光照保留；隔离原因进入机位契约，新图用visual-clear前缀保留首轮原图，重新采集/复核后再签收，不以隐藏真实构件掩盖门洞障碍。
- 稳态显示热路径（MAINT-20261129-22）：两端P4全网均通过后，默认链在乘客调度的CDP Runtime.callFunctionOn调用出现240秒协议超时，不能当全量通过。静态调用链证实advanceSimulation每120Hz子步执行AI→updateAiPsd→PSDGroup.setOpen；同一t仍调用P4管理器，重复拟合全部门叶并setMatrixAt/needsUpdate。确定性新单测先以200次相同闭门触发2800写入为红；修复仅缓存已成功应用的不变开度，仍逐次检查装配、有限输入、锁定、批次及实例数；首次/开度变化/错误恢复强制写，所有失败路径失效缓存。全/半高与内外方向、稳定版本、锁拒开、损坏批/NaN/异步纹理失败及恢复组合30/30通过，repairs14/14和198/228静态契约通过。未降低物理/AI/安全计算频率或放宽协议超时；不据此认定首轮超时的唯一根因。最新正式双构建后，原regress_passenger_dispatch.js在SHA及240s参数均未变下退出0，实际两班后车分别585/369模拟秒到站，反向接管、始发待发/放行与PA均通过；首败保留，最新完整P4/默认/移动链继续复验。
- 接续约束（MAINT-20261129-23）：接续时宿主job列表为空，系统进程也无regress_/npm test；最新普通版12/26服务、383/532站及miniapp7/26服务、233/532站回执均passed/complete=false且failures/errors为空，没有最终GL/产物收尾。无活进程的过程回执不能计作正在运行或通过；先按实际SHA复制保留，再从原参数重验，不推测中断原因。双端正式产物指纹仍与MAINT-22一致，接续时完整默认/移动及40图重新采集比较尚待完成，冻结续验结果见下。
- 冻结版结果（MAINT-20261129-23）：普通版/miniapp P4均退出0，各532/532站点、26/26服务、3实时门控、1双岛所有权、10轮生命周期、3回退与恢复通过；原npm test退出0，维护15/15、业务34/34套/12586断言、静态198文件/228字段（无tsc）、两端各23阶段WebGL及三golden diffs=[]通过；test:mobile与test:l16:miniapp均退出0。两端重新采集各20张后再次正式构建，普通版/deploy与miniapp入口和主包SHA保持受测值，未改业务源码/测试/数值容差。
- 图像验收约束（MAINT-23）：40组新旧图的机位、门叶锚点、来源、实际绘制计数及恢复契约逐字段完全一致，但PNG与解码像素均非严格相同，不能写成逐像素一致。全40对最大平均绝对RGB差0.459390914/255、单通道最大80；现有texPlatformFloor/noiseFill与texAd使用Math.random产生地砖/噪点与广告圆斑，已在地面及APM背景广告区域核对差异来源，不以改golden或放宽容差抹平。miniapp20张由独立代理逐张目视通过；普通版审查代理中途失败后，主代理直接读取并复核完整20/20当前图，不将部分代理进度当作签收。合计40/40静态近景未见目标门叶缺失、开口残叶或NPC遮挡，门体结构与开闭目视通过；原采集报告visualReview=false不改写，独立审查记录另存，严格位图一致0/40的事实保留。L058整体仍待验证，未完成变体不因本轮回归通过而结案。

## L059 更新线路报站必须同步原声、可再生成清单与双端短路径映射

- 状态：已解决
- 更新：2026-11-30
- 现象：用户提供11号线新一批人声分离录音，共86段（下一站/到站各43段），包含原清单缺少的康恒路。旧版84段按旧序号命名，若只覆盖同序号文件会错配康恒路之后的站点，三林/罗山路清客与嘉定新城双支线也可能被混用。
- 根因：原清单生成器只从旧全线CSV读取，缺少独立线路更新的持久覆盖层；普通版直接读根pa_audio，而小程序按清单另行压制并生成短路径，更新任一端不会自动更新另一端。
- 防复发：按站名、类型和方向配对，整包解码并记录实际时长与SHA256，保留已验证门侧并不推定新站门侧；缺配对、丢失原站点/方向、损坏音频或哈希不符必须拒绝。单线更新只修改PA_DATA该线，保留其他线路、别名、拼接逻辑与旧原声；全线CSV再生成必须重新叠加已交付覆盖层。两端正式构建后验证86段实际加载，小程序另验严苛CSP下原生及纯JS Opus兜底。
- 本轮关联：MAINT-20261130-13/14；导入器11项负例/再生成回归、PA72项与音频27项单测已通过，两端正式构建、各86段实际加载及移动严苛CSP下2段纯JS兜底已通过。浏览器测试必须等MP3网络空闲且就绪再stop，不能将夹具主动截断下载的ERR_ABORTED记为资源损坏；完整默认链在未改动的普通L16电机互斥检查退出1，其余短路后11个命令已全部补跑通过，不记全量通过。原L028真实宿主待验证等既有边界不因此结案。
- 行尾补验（MAINT-20261130-15，复用L057）：Windows下Python默认文本写入会将新增源码/文档/回执转为CRLF，而仓库`* -text`会把CR视为行尾空白。本轮恢复所改文件原LF，并为覆盖层及完整清单生成显式指定LF；导入器测试加入回执和再生成产物无CR断言，PA72项与git diff --check重新通过。
- 计数补验（MAINT-20261130-16）：覆盖层可改变条目数，生成器完成叠加后必须重算最终clips，不能仍打印旧CSV计数。既有再生成测试加入3条最终清单的日志断言；隔离导入测试禁写字节码缓存，避免将工具产物带入源码交付。

- 最终验收：本次11号线素材接入范围已完成。两端各86段真实加载、2段移动纯JS兜底、72项PA/27项音频检查及11项导入器测试通过；完整默认链唯一失败为普通L16增益0.0010849209502339363超过0.001，未修复、未放宽；后续11命令均退出0，full1/full4/full16金标准diffs=[]。真实宿主/听音/上传未执行。
- 最终记录：MAINT-20261130-18汇总11号线完整交付与全量回归边界，独立2号线17号记录保留；本次未修复的普通L16增益断言失败已显式保留。

## L060 外部轨道重复单元接入须保留沿线姿态、UV与双端细节预算

- 状态：已解决
- 更新：2026-11-30
- 现象：用户提供 MTC2 1435 轨道包，希望改善地面混凝土轨枕与近距扣件；整段模型重复 32 次，逐方块原样铺设会显著增加几何与绘制开销。
- 根因：外部 Bedrock 的旋转/镜像面 UV、逻辑贴图尺寸、轨心和枕体包络不同于项目；轨枕与钢轨、扣件混在同一重复单元，不能把资源名称当作统一适配契约。
- 防复发：固定原包与原始消费文件哈希，证明 32 单元归一一致后提取一份；保留原连续钢轨/道床、现有轨距与姿态。主线/侧线同步验证，地下/高架及 APM/磁浮不套用横枕；分块保持 1.75m 采样相位。原生距离 LOD 与即时画质变化兼容，移动端明确简化而非伪称原样还原。
- 本次处理：新增转换器、源账本/原字节、内联数据与场景所有的 LOD 运行时；桌面近距轨枕/扣件 108+432 三角，移动 36+48，远距/低画质 12 三角。23 项源/UV/包络/曲线超高/侧线/质量切换/5 轮释放单测已通过；双端构建、浏览器与完整默认/移动追加均已通过；状态仅指本轮本地接入范围。
- 边界：仅本地开发接入；原包公开再分发许可未确认，真实手机/Heybox GPU 性能待验。检修轨、桥、电梯及地下承轨台外观不在本轮接入范围。
- 首轮浏览器取证：普通版55个地面分块/5984实例、实际近远绘制差58080三角、质量/距离与5轮切线逐资源释放已通过；首轮报告在末尾误读浏览器侧snapshot的driverErrorCount（该字段在Node聚合器），使整体失败。改用attachGlDiagnostics返回的聚合snapshot，并增加真实实例缓冲逐次释放检查，保留首败报告。
- 修正版双端专项通过：两端各55分块/5984实例，真实质量按钮近远切换、5轮切线、5份新资源与165实例缓冲逐一一次释放，GL/driver均0；暖态普通317几何/100纹理、小程序195/83稳定。实绘增量普通58080、移动7920三角，已检查源材质/轨枕/扣件近景；性能数值仅软件单场景同步绘制，不外推帧率。

- 最终本地验收：完整 npm test 退出0，维护15项、36/36套单测/12636计数、内置208文件/228字段契约、全部默认浏览器与两端各23阶段WebGL、三金标准diffs=[]通过；test:mobile与test:l16:miniapp追加退出0。原图/UV保留并适配Three.js PBR材质，四张近景对照已实际查看；原始字节由既有.gitattributes的* -text保护。历史L16音频波动本轮未复现，未改音频或声称其根治。

## L061 线路入口和交路身份、参考运营时间与游戏调度必须分开

- 状态：待验证
- 更新：2026-12-04
- 现象：用户要求一级仅21线路、支线/小交路在二级选择，并用所给运营图纠正游戏时间；原菜单混列39交路，通用排车没有分线首末班和班距，5/11号线标准路径、16号线大站车时分及磁浮上限存在偏差。
- 理解偏差：初版将供图嵌入游戏，用户明确纠正后已移除图片入口、图片分片、缩放与图像生成链。21原图与SHA只作为official开发来源，不进入游戏包，不以展示资料冒充修改实际规则。
- 根因：菜单直接遍历ROUTES、分支行被当连续主线；运行图和空间布车没有统一运营窗口；首轮修正又把备车预留与实际始发共用门禁，导致首班前30秒找不到真实接续列车。
- 防复发：21物理组保留39基础ID；大小交路和变体使用原任务身份及存档语义。首末班区分方向/出发到达/跨午夜，运行图与AI共同使用数值规则；备车可提前预留，实际始发继续检查班槽/PSD/前车安全，实发才推进班槽，在途车不因末班消失。
- 实际处理：13_operations纯数值和14_operations纯函数接入20_route/57_timetable/62_services/71_scene/52_ai；默认工作日，不读系统日期改变旧存档，无新G字段/schema。班距范围用中值、跨区段取瓶颈，是受来源约束的模拟估算，不冒充逐班实车图。
- 路径与速度：5号线std为15站主线、双向各14时分，支线独立；11号线std迪士尼—嘉定北，新增罗山路—花桥变体；16号线六站大站车按表列发车，07:00→07:46，直达班次不混入。车辆上限按用户要求为16线120、11/17线100、其余编号线/浦江80、机场160、磁浮431 km/h。
- 首班备车与跨模块覆盖：52_ai在既有40秒准备窗口预留唯一实体，保留不早发/不重复/末班后不再生成的断言；73_flow的乘客ETA包含等班时间。mobile/day改为真实点击CF线路卡并核对fullCF，保留触控/运营日/保存恢复断言。bodies/crossover仅增失败阶段和异常清理，不改步长、预算或断言。
- 本轮证据：37/37套单元测试、12656断言通过；双端线路专项各27项、移动端、运营日、乘客PIS/调度及L16-miniapp已有通过回执。126服务方向运营窗口/班距有效，21来源SHA与数值生成检查通过。正式普通版与miniapp经sync双构建本轮均退出0，产物逐文件与已测版本一致；247初始文件无缺失、其他原parts和三份数值golden不变。
- 完整回归：本轮完整 npm test 退出1，停在tests/regress_bodies.js 的 select-route（Runtime.callFunctionOn 协议超时）；需求改动与双端构建已完成，完整默认回归未通过，L061继续待验证。 27号crossover、28号bodies/补跑golden、29号crossover:select-route曾CDP超时；独立或诊断版通过不能覆盖原失败，也不作环境归因，不放宽超时或刷新金标准。详细命令/结果见MAINT-20261130-23—30。
- 边界：参考图没有统一生效日期；目前无运营日期选择，周五/周末仅支持显式规则参数。真实手机GPU/Heybox、充分p95、完整tsc及上传/提审/发布未验收；保留既有静态类型回退/大chunk提示，无可读版构建。
- 后续（2026-12-04）：完整默认链已在 MAINT-20261204-05 以原断言通过（`npm test` 退出 0），但当年 bodies/crossover 的 CDP 超时根因仍未定位，本条保持待验证。16 号线大站车速度断言与运营表的冲突、以及双岛站台售票机净空不足，改由 L082 / MAINT-20261204-06 处理。

## L062 iOS重进线路须控制加载峰值并保留可恢复的启动回执

- 状态：待验证
- 更新：2026-11-30
- 现象与证据边界：用户反馈iOS首次可玩，重进小程序选线转圈又回到首页；无实机崩溃日志，未确认WebKit/Jetsam根因，不套用L027的已解决结论。本条本地修复与双端构建/专项已完成，真实iOS/Heybox回访待验证。
- 已确认的代码风险：探测WebGL context未主动释放；旧high设置在移动端启用HalfFloat/Bloom，旧render target和已销毁场景持有者拖到新线路构建后段才清理。开始可重入，音频同步异常在原try外，失败只让用户刷新；宿主备份/外部恢复又用sm_session_v1，与游戏实际sm_session错位。
- 实际修正：iOS始终直出，正常2.1MP、异常中断后0.9MP封顶，下一次兼容context关闭原生MSAA，高档阴影512；建路前释放旧后期链/renderLists并及时清空已销毁场景持有者；探测context在finally主动释放。禁止重复开始，失败提供兼容重试/返回选线，无自动刷新循环；保留用户画质选择、成绩、钱包和运营日。
- 启动回执契约：06_startup_recovery的sm_startup_recovery_v1只属本机图形诊断，不进入G/schema或云档。buildService标pending，正常驾驶实际渲染至少3帧且跨3秒才清pending；中断或context loss进入兼容模式，存储异常不阻止游戏。不能把建路返回、菜单首帧或后台/丢失帧视为成功。
- 存档契约：__sim.sessionStorageKey公开唯一sm_session，miniapp和外部恢复遵循同一键；仅当前槽缺失时迁移校验有效的旧槽，复制成功再退役别名，当前槽优先，坏备份/容量失败保留原件，显式discard清两槽防复活。无进度schema变更。
- 诊断误报及修正：32号MTC/两端WebGL零错误检查把主动退役探测context的预期37442计为错误。这是本轮引入的诊断适配问题，已由33号修正；仅明确标记且id不为scene的context在显式loseContext后分列预期loss，退役前错误/自发丢失/其他错误与游戏context仍累计失败，原生getError语义和原零错误断言不变。
- 当前实测：独立全单元39/39套、12713计数通过（startup_recovery28、webgl_diagnostics39）；普通/miniapp正式构建均0。两端iOS分支各11项、MTC各5轮、WebGL各23检查点均通过，错误为空；正常2099035像素、兼容898380像素，实际保存/恢复后下一模拟帧、重复点击、context loss/restore、错误返回与重试均覆盖。已查看新版错误页和恢复驾驶截图。
- 完整链与补验：原始 npm test 退出1：crossover:select-route 的 Runtime.callFunctionOn 协议超时；该类失败在L061/32号已出现，原因未确认，本轮未修复，不能称全量通过。 顺序补验结果：supplement-bodies33=0，supplement-pa33=0，supplement-repairs33=0，supplement-operations33=0，supplement-line_picker33=0，supplement-passenger_pis33=0，supplement-passenger_dispatch33=0，supplement-quality33=0，golden33=1，mobile33=0，day33=0，l16-miniapp33=0；本轮golden33以Runtime.callFunctionOn协议超时退出1，未输出三份严格比较结果；32号历史比较通过不能替代本轮。原金标准SHA未变，未删断言/放宽阈值或刷新golden。
- 防复发与未执行项：资源变更必须双端反复切线、切画质并核对逐资源释放；不能靠清空用户数据、屏蔽游戏GL错误、刷新golden或放宽预算遮盖失败。Chromium iPhone UA/SwiftShader只验证所选运行分支，不等于WebKit设备复现；真实iOS/Heybox、设备进程日志、提审/上传/发布均未执行。

## L063 手机与桌面性能优化须消除重复显示工作并证明品质不变

- 状态：待验证
- 更新：2026-11-30
- 现象：普通列车在车门开度不变时仍逐叶重写实例矩阵；每次车辆姿态刷新还递归更新整车内部子对象，渲染阶段再次遍历。双端1号线/16辆AI的修改前采样均在50次车辆刷新中触发382500次updateMatrix与239400次updateMatrixWorld。
- 根因：Train.setDoorT为保护自建模型延迟就绪而无条件分发，但通用实例门批也承担了相同重写；Train.update提前递归计算仅渲染需要的内饰、门、轮等后代世界矩阵。
- 防复发：只在通用实例门批缓存已成功应用的精确开度/侧别/车宽/列表与缓冲身份和版本；自建模型先分发，首写、开度细微变化、侧别变化、内饰或缓冲替换及外部dirty写入必须刷新，失败先使缓存失效。车厢与祖先姿态即时更新，后代由原Three.js渲染链刷新；不冻结场景、不跳过物理/安全子步、不降低分辨率、LOD、乘客、贴图、后期或音质。
- 取证与状态：已新增10项通用门/缓冲失败/自建模型延迟分发/双向相机上下车与渲染姿态单测并通过。浏览器前后对照、双端正式构建与完整默认链待本轮实际执行后回填；既有L061/L062中的协议超时与真实手机验收缺口不因此标已解决。

- 35号第一轮对照：普通版5场景已精确匹配修改前的门矩阵、画质/像素、几何纹理、绘制与车厢/模拟状态，1号线稳态实例写入198400→0；当前100样本CPU median 5.7→2.3ms。截图发现直接buildService的测试夹具未隐藏菜单，补齐真实驾驶态菜单隐藏与每场景GL checkpoint；此为证据夹具修正，不能把菜单覆盖截图冒称完整车体视觉验收。

- 36号正式结果：双端5场景精确数值/资源/绘制和物理状态对照通过，稳态门198400次写入归零、变换382500→27200；最终1号线CPU median普通5.7→2.2ms、移动模拟5.5→2.1ms。40/40单元和正式双构建通过。默认完整链仍在bodies:select-route出现历史同类协议超时，后续原始阶段另行补验；因完整链及真实手机/GPU未完成，L063继续待验证，不夸称端到端FPS或所有设备通过。

## L065 导入车壳隐藏可视乘客时，空座判断必须保留独立逻辑载荷

- 状态：已解决
- 更新：2026-12-01
- 现象：本轮完整 `npm test` 在 `regress_quality.js` 的满座禁止穿模检查失败；运行时原RTM车壳只显示模型内饰，客流人数留在独立逻辑载荷，`passengerCount`的可视采样可能只有站客，无法代表动力学/逻辑座位占用。
- 根因：移植接入保留了逐节总逻辑人数用于质量，却未将旧乘客构建器返回的seated/standing分量一起保存；步行就座的既有守卫只读可视`passengerCount.seated`。本轮新增整车款导致既有浏览器检查执行路径跨入这个真实差异，不能将其归为原有协议超时。
- 防复发：导入模型的显示客流、逻辑座位分量与物理总质量必须独立且一致追溯；就座容量守卫综合读取逻辑seated与可视采样，仍保留占座/门控断言。正向集成夹具显式构造“可视座位为零、逻辑座位非零”，不得移除断言、随机依赖人数或修改金标准。
- 当前处理：`Train.refreshOperationalPassengerLoad`保留旧载荷每节`seated/standing/total`，`walkInteractE`在找不到可见座位时回退检查逻辑座位；10项RTM单测、普通/小程序RTM浏览器检查、重新构建后的`npm run test:quality`均通过，完整默认链日志亦到达golden终段且无差异。首轮触发并已修复的新缺陷不再作为待办。
- 已知边界：真实手机/Heybox宿主仍未验证；AC-03缺图、未移植原声、L061/L062/L063既有协议限制是独立事项。

## L064 RTM列车移植须核对缺失依赖、源门绑定与独立物理载荷

- 状态：已解决
- 更新：2026-12-01
- 现象：v1.51含8种上海列车，但AC-03引用的车身与方向幕PNG均缺失；7款完整模型有5门/侧，项目旧通用模型为4门。直接采用显示人数会改变1/4号线质量，源零法线可能污染后期。
- 根因：RTM的JSON绑定会跨车型复用OBJ和不同PNG，不能仅按文件名匹配；门组坐标、镜像侧别和渲染客流不是既有物理模板。旧P2门位预期还把通用24.2m车型分支排在RTM显式门位前，导致新车型被错误按双门校验。
- 防复发：归档原字节、哈希和缺口，缺图保留已有模型；使用源门组及尾车世界侧授权，不叠加通用内饰。几何有限非零法线、显式量化精度与同步解压；缓存进入共享根，人数逐车型/时段与真实旧buildCarPassengers对照，不刷新golden。浏览器独立门位预期先读取源车型profile的门中心，再运行精确开口公式；非RTM车型保留既有独立启发式断言。
- 当前验证（截至MAINT-20261201-08）：miniapp与普通版正式构建均exit0；miniapp既有sync后1054文件/99.7MiB。`npm run test:rtm`的10项单测及普通/miniapp各8个配置检查通过；P4屏蔽门普通/miniapp各532/532配置、27条路线、10轮释放生命周期通过，GL错误0、产物哈希不变。运营日保存恢复、运营交互、质量回归及严格golden均通过；完整npm test日志到达最后golden、3项无diff/error（日志未记录shell退出码）。
- 已知边界：AC-03缺图；未移植原声脚本、未发布，无实机GPU；L061/L062/L063既有CDP超时未修复。

- MAINT-20261201-01构建补记：首次普通build成功；首次miniapp的sync/Vite成功但hb-sdk因总包超过100MB拒绝。改用同精度的按轴差分与DEFLATE，复用Three 0.160.1内MIT许可fflate同步解压，将内联数据23786362→11082202字节，原PNG和量化精度不变；10项单元重跑通过。待正式双端复建，未把首次拒绝列为构建成功。文档状态已纠正为门禁支持的“待验证”。

- MAINT-20261201-03实际浏览器发现全网当前线路ID为F1/F2等，旧样本L1命名不能作选择键；profile改用lineNo规范到L前缀，缺lineNo才保留原ID兼容。单元追加7个真实F编号与3号线保留断言。此前浏览器因Stock mismatch full1退出1，是本轮选择器缺陷，未列作历史失败。完整41/41单元先前通过仍不能替代真实线路测试。

- MAINT-20261201-04目视修正：七车型已实际加载、门/人数/AI检查均通过，但驾驶截图发现车窗黑色遮挡。原PNG车窗alpha111/255等中间值被opaque材质强制不透明，源眼位适配又低于仪表台上缘；现以互补alpha区间分离原不透明/透明两材质通道，保留PNG与几何，透明层不写深度，眼高适配为原地板+1.62m。新增真实材质/着色器与眼位断言；该问题为本轮引入，待目视复验。此前普通回归最终artifact快照失败是同时重建miniapp造成，七车检查本身通过；以后两端产物验证串行，保留原失败。

- MAINT-20261201-05兼容性复核：原包实际AC-09bMC配置文件名含小写b，Windows大小写不敏感会掩盖再生缺陷；转换器按目录实际唯一大小写匹配打开原文件，保留原字节命名并拒绝歧义。新增真实文件名断言；只改再生工具，不改运行时内容，重生成输出SHA须保持一致。04号普通七车型/重复切线/未映射3与16回归已exit0，GL/driver均0，最终结果待移动与默认链。

- 05号视觉夹具补充：首批真实场景外部机位在2/9/12/13号线被站墙挡住，数值通过不等于外观已目视验收。回归改为克隆实际已构建车厢、继承原scene.environment与灯光的隔离外观机位，另采原门打开状态，驾驶图仍用实际线路场景；不移动车站、不改游戏相机/运行时。七款外观/开门/驾驶图待重采和目视复核，旧遮挡图保留。

## L066 到站广播不能只按录音长度使用固定提前距离

- 状态：待验证
- 更新：2026-12-01
- 现象：9号线距停车标160米时，即使静止或低速运行也可能播“站到了”；驾驶与乘坐AI两条路径都有该问题，短到站录音与长录音触发距离又不同。
- 根因：驾驶和乘客路径各自以`clamp(录音秒数×7.5+32,130,260)`缓存固定距离，驾驶不检查接近速度、乘客只排除≤0.5m/s；低速接近/候信号仍消耗到站事件，且缓存不会随近站降速改变。字幕也立即写“站到了”，故不是单纯音频延迟。
- 防复发：两条路径共用纯函数`paArrivalLeadDistance`，按当前沿运行方向速度逐次计算4–8秒行驶距离，最多100米，无130米下限；≤0.5m/s及退行不预报。保留真实停稳补报和去重，不为提前播完整段而牺牲到站时机。该策略不新增G字段，旧announced.arrLead缓存忽略；arr/next标记及既有开始/发车/越站重置仍由原生命周期拥有，不改存档schema、原声或线路清单。
- 回归：新`pa_timing.test.js`直接执行真实72/73分片与9号线清单；修改前47组中37失败，修改后47/47通过（含纯函数边界组）。原audio27/PA74项通过。双端正式构建、浏览器连续乘车和默认全量链待执行，尚不声明交付完成。
- 双端补验：miniapp经既有sync正式构建exit0（1054文件/99.7MiB），普通build2构建exit0（1123段音频校验）；test:pa-timing exit0，47项单测与两端各40个浏览器检查通过，实际松江体育中心到站音频分别18.843991/18.844秒，资源/浏览器错误为空。默认全量链待验。
- 完整链首次运行发现既有bodychain虚拟机夹具只注入动力学/时刻表，缺少新增共享PA依赖，40/41单元后exit1；这是本轮依赖接入的回归遗漏，非既有游戏失败。夹具改为注入真实纯函数，原118项全部通过，不在运行时复制/回退旧时机公式。

## L067 单站报站重切必须按完整中英文事件边界切分

- 状态：已解决
- 更新：2026-12-01
- 现象：9号线醉白池的“下一站”32.15秒切片夹带中文、英文到站广播；“到站”8.59秒切片只剩上下车安全提示。此问题独立于L066到站触发时机。
- 根因：原CSV将44.78–76.93秒整体归入下一站，76.93–85.52秒归入到站，误把英文到站结束当作事件起点。实际下一站英文提示约66.18秒结束，到站提示音约66.77秒开始，66.50秒位于事件间静音。
- 防复发：从原录音按完整中英文段及提示音核对边界；本站使用44.78–66.50秒next、66.50–85.52秒arr，并保留安全提示。以源SHA/区间/成品SHA回执再生，不手改生成清单，不用播放时截断掩盖错误。单站覆盖需显式scope=stations，CSV重建和局部应用均保留其他站；旧11号线整线覆盖语义不变。
- 验证进展：本地原声解码和Whisper复核显示next仅含预告、英文开门与文明乘车提示，arr包含中文/英文到站、开门及完整安全提示；站名等自动转写错字仅作边界证据，不作为字幕。新片解码21.72/19.02秒，只有醉白池PA_DATA变化，清单运行时代码不变。PA84项与导入/重切18项、audio27项、时机47项通过；双端构建和相关浏览器结果见最终验收；完整链与黄金补验超时未通过。原声、旧错误片段与既有未提交源码均保留。
- 最终验收：本站混切与双端播放修复已完成，范围仅限L067。普通与miniapp原sync构建、新双端各2段原生/移动2段JS回退、PA84/Python18/audio27/时机47项及41/41默认单元均通过；另补跑双端各40项时机、原PA和乘客调度通过。完整npm test因crossover:select-route的Runtime.callFunctionOn超时exit1，独立golden也同类超时exit1，均未修复或放宽；三份golden及其余parts/全部已测产物SHA不变，不声称全量通过。无真机听音或发布。


## L068 小黑盒发版必须核对远端版本、正式包体与实际审核回执

- 状态：规则已落地
- 更新：2026-12-03
- 现象：用户要求提交1.4.0；开工远端1.3.0已发布，本地新功能尚未上传，最近正式小程序包接近100MiB上限。只改版本或完成本地构建不能代表提交成功。
- 根因：版本信息分别存在package.json、锁文件与SDK构建manifest，普通版与小程序使用不同构建链；平台上传、提审及审核后发布是独立阶段。历史完整回归还存在协议超时，须保留实际失败。
- 防复发：同步版本与锁文件，保留用户源码；默认构建普通版及miniapp原sync链，不生成可读版。核对manifest、SDK正式体积/路径门禁、相关浏览器回归和完整测试结果，使用既有SDK上传/提审后查询远端状态。记录autoPublish，不把审核中写成已上线，不以放宽断言或刷新golden消除失败。
- 本轮验证：仅版本/锁文件升至1.4.0并同步维护文档；78个parts/golden开工SHA不变，两端构建exit0，正式manifest为1.4.0/SDK0.9.9。官方校验1054待上传文件、104502240字节（99.6611MiB，余355360字节），sizeError/pathError=null；SDK提审时再建的1055个本地文件全部与受测文件逐字节相同，普通HTML与deploy一致。
- 实际回执：2026-12-01 14:12:19（Asia/Shanghai），SDK上传1054文件并提交审核成功；remote versions与remote info确认1.4.0 auditing、autoPublish=true、无驳回/发布错误，线上当前仍为1.3.0。规则落地仅指本轮提交核验闭环，平台审核结果尚待返回。
- 测试与边界：维护15/15、静态225文件/228字段、41/41单元（12775统计断言），默认smoke/ATO/modules/L3和小程序选线27检查、L16原声/模型、醉白池、PA时机40检查、移动横竖屏均通过。完整npm test在未改源码的L16音频互斥断言失败（motor=0、legacy=0.004341298248618841）；独立golden复现Runtime.callFunctionOn协议超时，三线比较未完成。均未修复/放宽；无本地tsc、真实手机/Heybox/GPU验收，不声称稳定版全量通过。详见MAINT-20261201-13。
- 1.4.1 续发核验（MAINT-20261201-22）：将 `miniapp/package.json` 与 `miniapp/package-lock.json` 升至 `1.4.1`（保持 `@heybox/hb-sdk@0.9.9`）；普通版与 `miniapp` 双构建均 exit0（`miniapp/dist/manifest.json` 为 `1.4.1`/`0.9.9`，待上传 `1054` 文件 / `99.67 MiB`）。于 `E:\project\2026-10-18-08-53-46\miniapp` 执行 `remote deploy --auto-publish --json` 上传并提交审核成功；`remote versions` 与 `remote info` 独立回执确认 `1.4.1` 当前为 `auditing`、`autoPublish=true`、`pendingVersion.version="1.4.1"`、`rejectReason` 与 `lastPublishError` 为空，线上当前版本为 `1.4.0`（`released`），待平台审核通过后自动发布。
- 1.5.0 图标替换与提审核验（MAINT-20261203-03）：依据用户提供的新图标生成 `200×200` RGBA PNG 永久替换 `miniapp/assets/icon.png`（SHA-256 `93c648b5aef0b4b2adbb2ed4fa3aba70287ad39abb1f0c2e315019b76de55d5c`，`94206 B`，经 Pillow 与 `sharp` 校验通过），同步 `miniapp/package.json` 与 `miniapp/package-lock.json` 至 `1.5.0`（`@heybox/hb-sdk@0.9.9` 不变），77 份 `parts/` 与 3 份 `golden/` 保持 `MAINT-20261203-02` SHA 不变。双端正式构建均 exit0（普通版 `55056 KB` / `1123` 音频；小程序 `dist/manifest.json` `1.5.0`/`0.9.9`、`icon: _hb/basic-info/icon.93c648b5aef0.png`、`1064` 文件 / `96.3 MiB`）；`maintenance.test.js`（15/15）、`regress_miniapp_handshake.js`（首包 `226,479 B`、`artifactsUnchanged: true`）与 `regress_stair_transition.js --miniapp`（`gl.errorCount: 0`、`progs: 49` 恒定）全部通过。于 `E:\project\2026-10-18-08-53-46\miniapp` 执行 `remote deploy --auto-publish --json`（首轮 `pa04-038.js` 遇代理连接超时 `127.0.0.1:7890 ETIMEDOUT`，恢复会话重试上传 833 文件 / 39.25 MiB 后提交审核成功）；`remote versions` 与 `remote info` 确认 `1.5.0` `status="auditing"`、`autoPublish=true`、`pendingVersion.iconUrl` 指向 `_hb/basic-info/icon.93c648b5aef0.png`、驳回与发布错误均为空，线上当前版本为 `1.4.1`（`published`）。

## L069 独立 Android APK 须保留双端唯一源码、完整原声和可升级签名

- 状态：待验证
- 更新：2026-12-02
- 现象：用户要求独立APK，仓库原先只有普通网页和小黑盒构建；1123段MP3为406963186字节，缺少Android宿主与可升级签名链。Windows aapt2对中文资产路径失败；javac缺少lambda编译stub，而JDK21不再支持source/target7。
- 根因：小程序SDK承担横屏和生命周期，普通HTML不能直接当作APK；SDK/JDK工具版本与Windows路径需要实际构建验证。只改扩展名、file://套壳、漏音频或换临时密钥均不能满足离线和覆盖升级要求。
- 防复发：保留parts/build2唯一来源与miniapp原sync/default双构建；APK专用ASCII清单由共享androidAudioEntries纯函数派生。1049段复用现有14k Opus原字节，74段原MP3保留，全1123段记录源/成品SHA，不改原声或golden；编译采用source8匿名接口+D8 API26，不需要lambda stub。持久私钥/输出/缓存隔离且不进Git。
- 实际处理：增加本地HTTPS流式资源、音频Range/HEAD、原生横竖屏/返回/60Hz请求、失焦/后台暂停/清键/挂起AudioContext。仅MetroAndroid标记启用宿主分支，既有触控/像素/物理/安全步长保留，应用图标复用miniapp原图。
- 已验证：普通和miniapp正式构建exit0；APK93771326字节（89.427MiB），v2/v3签名与zipalign通过，1123段资源SHA与原声逐项核对，音频406963186→59043872字节（85.49%节省）。host11组、真实LocalAssets JVM61检查、正式封包浏览器10检查全部通过；醉白池两段Ogg真实播放21.7265/19.0265秒，后台模拟冻结/清键/挂音频、点击恢复与跨reload运营日存档后下一物理帧通过，errors/failedRequests=[]。
- 状态边界：本轮完整npm test exit1，复现L16音频互斥断言（motor=0、legacy=0.05923457816243172），其后含golden的阶段短路未执行，不以历史结果代替；真实Android设备未连接、无WebView真机/温升/FPS验收，故继续待验证。14k是既有小程序压缩质量，不宣称相对MP3无损；无公开上传/商店发布或素材许可新授权。详见MAINT-20261201-14至17。

- 后续反馈：1.4.0用户报告音频与卡顿，兼容加载/解码及DRS修复转L070与MAINT-20261201-18；此前封包/桌面测试通过不代表真机故障已解决。

- 重新封包（MAINT-20261201-23，2026-12-01）：当前20—22号的并行维护已正式登记，用户再次要求打包。此次直接使用当前parts（含已落地的隧道反光/性能优化），只升独立APK至1.4.2/10402与对应UA，保留同签名/包名/origin、旧APK及小程序1.4.1版本；不再以此前1.4.1的冻结源码冒充当前源码。双构建、原声/decoder、签名和APK回归须重新验证；真机与既有完整链限制继续保留。

- 23号实际结果：当前76份parts逐SHA全未改动，普通/miniapp原sync双构建通过；独立APK1.4.2/10402共93988479字节（89.63MiB），同证书v2/v3与zipalign、1123原声和decoder/82构建源SHA验证通过。45/45单元12821断言、静态233文件/228字段与host12/engine13/JVM61/正式APK浏览器13检查通过。两份旧APK逐SHA未变，小程序仍1.4.1，本轮未上传发布；完整默认链/golden与真机未执行，状态仍待真机验证。

- 2026-12-02重新封包（MAINT-20261202-11）：用户要求将当前源码再次打包，开工维护基线10号检查无差异。不得用昨天的1.4.2安装包或历史源码快照充当新构建；仅升级独立APK至1.4.3/10403及UA，保留全部当前parts、miniapp版本、原声、存档schema、签名和旧APK。依原双构建链重建，音频/兼容解码/暂停/存档、签名与逐资源校验需本轮重跑，未完成前不记通过；真机限制不变。

- 2026-12-02封包验收（11号）：当前77份parts逐SHA不变，miniapp原sync及普通版双构建通过；独立APK1.4.3/10403为94017151字节（89.66MiB），与1.4.2同证书，v2/v3/zipalign通过。45/45单元16268断言、静态237文件/228字段、host12/engine13/JVM61/正式APK13项及小程序握手回归通过；1123原声/Opus兜底/83构建源SHA、旧包保护均核验。此次不额外修改游戏逻辑或miniapp1.4.1版本，未上传发布；未重跑完整默认链/golden，ADB无设备，状态仍待真机验证。

## L070 APK报站兼容解码与移动DRS阈值必须按真实失败路径验证

- 状态：待验证
- 更新：2026-12-01
- 现象：1.4.0用户反馈找不到音频并卡顿；旧包在模拟仅媒体请求失败、fetch仍可用时复现“未找到原声”，但不能据此确认用户手机底层原因。
- 根因：所有HTML媒体错误被误报文件不存在；APK只封Ogg未封现有纯JS Opus兜底。移动DRS下限0.80而自动降档检查0.62，且最后0.82→0.80的小步被0.04死区拒绝，无法进入降档条件；APK精细档还启用HalfFloat/Bloom多重后期。
- 防复发：APK音频字节读取/原生与纯JS解码均须测到真实PCM播放，资源存在性不能代替播放验收；原生/assets/相对路径与CSP纳入测试，故意禁用直接媒体和原生Opus验证兜底。取消/暂停/缓存边界跨模块验证；仅APK的DRS调整与降档共用实际下限，边界剩余步不受死区阻塞；用户明确要求不波及其他端，普通/小程序保留原阈值、死区和JS音频方法，不能借APK修复扩大范围。
- 实际处理：1.4.1/10401沿用包名/密钥/origin；APK fetch+WebAudio并封入opus-dec.js，12秒加载超时、stop取消和token隔离、3段/12MiB缓存；失败说明加载/解码原因。APK采用65/105/160万像素直出，硬件抗锯齿和1/120秒物理安全步不变，接受后期/分辨率的画质取舍。
- 验证：旧包失败路径已实测；初版host12组、真实AudioEngine/core12组、双构建/签名及APK浏览器13检查通过；按用户隔离要求改为APK独立路径后，引擎单测扩至13组通过，小程序JS方法与旧包源码逐字相同（SHA a460258755e6bb6f69fa7510f7b291129d3aa55d7492519a7a9eb2c10b24ca2d）。最终隔离版双构建/签名、host12组、engine13组、JVM61检查和正式APK浏览器13检查均通过；普通/miniapp实际PA、移动与画质回归通过。64组非APK旧/新core对照共11520步的状态与渲染调用一致，封包时其他73个parts逐SHA未变。MAINT-19记录最终包与全量边界。真机WebView、具体机型FPS/温升和用户原错误的底层原因尚未确认，不承诺彻底解决所有手机卡顿。

- 范围补充（MAINT-20261201-19）：为遵守用户“不波及小程序和普通版”，仅修APK的DRS边界和自动降档；两端已知原阈值问题继续保留，不称为全端已解决。

- 最终边界：默认完整链本次L16通过，随后crossover:select-route发生Runtime.callFunctionOn协议超时而exit1，不归因为已确认的新功能缺陷，也不声称全量通过。封包后工作区另有并行源码变化，最终docs:record复用19号被正确拒绝，未覆盖或代录其他工作；最终APK及其82份精确SHA源码输入另存android/releases/source-1.4.1。真机验收仍待完成。

## L071 隧道行驶全车型驾驶室反光闪烁与无损渲染/CPU 性能优化

- 状态：待验证
- 更新：2026-12-01
- 现象：所有列车在地下隧道内驾驶时，司机室挡风玻璃、操纵台和内饰持续出现周期性高光反光闪烁；同时在 8/16 辆编组与复杂地下区间运行时仍存在可消除的重复 CPU 与 GPU 着色开销。
- 根因：
  1. `70_core.js` 将 3 盏不投射阴影的 `tunnelLights` 中位灯直接置在 `obsS`（司机室正上方仅 ~2.5 m 处，强度 105），且位置更新被 `G._lightT >= 0.1` 节流至 10 Hz：列车高速运行时光源先滞后扫过玻璃与控制台再每秒向前瞬移 10 次，产生强烈穿透顶棚的 10 Hz 频闪反光，并在进出站时与 4 盏 `stationLights` 叠加；
  2. `scene.environment` 在地下隧道内仍保持室外带太阳圆斑的高亮天空 PMREM，并叠加隧道自动曝光（1.38–1.45×），曲线与颠簸时在玻璃及亮面反复扫出刺眼高光；
  3. 司机室全屏挡风玻璃与侧窗/盖板（`50_train.js`、`51_l16.js`）采用高镜面 `MeshPhysicalMaterial`（`roughness: 0.03–0.04`、`envMapIntensity: 1.1–1.2`、开启 `depthWrite`），放大点光源与环境贴图尖峰并消耗多余片元着色；
  4. 多处每帧可零损耗省去的工作：3 盏隧道灯增高全场景 `NUM_POINT_LIGHTS`、`RoutePath.frameAt`/`poseAt` 与 `updateGame` 重复构造向量、`rtmShanghaiUpdateDoors`/`l3UpdateDoors` 稳态重复写矩阵、`Train.update` 对静止列车重复跑车链/不可见车厢风挡重建、`syncCabDisplay`/`syncCabControls` 在隐蔽驾驶室或稳态下重复重绘上传、以及 `updateCamera`/`updateHUD` 稳态重复刷新投影矩阵和 DOM。
- 防复发：隧道跟随灯禁止置于驾驶室顶棚正上方，须采用每帧平滑更新且远离驾驶室（≥18 m）的 `computeTunnelLightPlan` 并只在地下切换至同格式 `CubeUVReflectionMapping` 暗中性 `envTextureUnderground()`（零着色器重编译）；驾驶室透光玻璃采用防眩 `MeshStandardMaterial`（`depthWrite: false`、`envMapIntensity <= 0.4`）；无损优化严格遵守 L063 契约，不降低物理步长、分辨率、LOD、乘客、音效或后期管线，保留精确门/车厢矩阵与所有有效动画样本。
- 验证结果（MAINT-20261201-20）：`typecheck` 0 错误、45/45 单元（12821 断言）通过；普通版与 `miniapp` 双构建均 exit0；双端 `regress_tunnel_cab_reflection.js` 均 exit0（1/10/16 号线隧道灯光距车头 18.68–20.64 m、帧间相对位移 <0.002 m、画面亮度稳定无过曝，16 号线进出洞预热后切换零着色器重编译，0 GL 错误）；`test:train-performance` 双端通过，单跑对比修改前 5 场景精确门/车厢/像素/draw.calls/triangles 完全不变、textures +1（缓存 `envTextureUnderground`），CPU median：full1 2.40→1.50 ms、full3 2.10→1.10 ms、full11 7.70→3.30 ms（p95 22.70→5.10 ms）、full16 0.60→0.30 ms、二次 full1 5.50→1.80 ms（p95 64.80→3.40 ms）。`test:rtm`（8+8）、`test:webgl`（23+23）、`smoke`、`regress_l3`、`regress_l16` 通过；`perf_cab_display.js` 在既有 `beginDriving()` 预置 `lastSpeed=0` 下报告 `stableRedraws.speed=0` 失败（与本次无关）；视觉子代理核验 1/10/16 号线隧道驾驶截图确认挡风玻璃、操纵台及 3D 屏幕清晰无眩光。


## L072 全站型真站厅连通、斜坡扶梯与付费区闸机检票闭环

- 状态：已解决
- 更新：2026-12-01
- 现象与根因：此前站厅楼板存在开洞不对齐、地下楼梯口与桥下区域实心穿越（缺少真立体坡道步行/乘梯、电梯跨向单一）、高架站（`st.y >= 8.0`）缺少真桥下站厅、站厅内缺乏收费/非收费区物理围合（玻璃围栏/骑跨式客服中心/三级申通导视牌/全网票价图/真实首末班车时刻牌/1–4 号口真实路名/商业立面）以及进出站闸机检票闭环与扶梯“左行右立”共享合批客流。
- 防复发与设计边界：
  1. 新增 `parts/41_concourse.js`（位于 `40_world.js` 与 `42_stations.js` 之间），纯逻辑函数（零 DOM / 零 THREE）统一规划全站型垂直连接与站厅分区：`underground_hall`、`elevated_under_hall`（`st.y >= 8.0` 桥下二层真站厅 `hallSlabY = -5.60` / 净高 `3.48 m`，`40_world.js` 高架箱梁开洞让出井道）与 `overhead_bridge`（`at_grade`/`open_cut` 天桥）；
  2. 所有站台顶板、单拱、高架站台板与站厅楼板均通过 `concEmitSlabWithHoles` 按真实井道与电梯井严格开洞并纳入 `p2.captureSurface('floor', ...)`，消除实心穿模；
  3. 仅对从站厅闸机刷卡进站建立 `G.fareTrip.fromGate = true` 行程延后至出站闸机结算，保留既有的 `fromGate: false` 直上站台乘车回归契约；
  4. `44_crowd.js` 将 `performance.now()` 替换为仿真时钟 `this._simT += dt` 并共享既有 7 批 `InstancedMesh` 增加站厅与扶梯右立客流（0 新增 draw call）；
  5. P2/P3 `G.paused === true` 检验期间禁用自动斜坡抓捕与闸机推离，保持既往 532/532 站景可达性与几何净空契约；`resolveStationConcourseLayout` 中 `areas[0].xMin` 必须与 0.90 m 宽道闸机中心 `-3.63` 按 `0.30 m` BFS 网格步距对齐（如 `SIDE=9.9/11.7/15.6` 分别取 `-9.63/-11.43/-15.33`），避免 `-(SIDE-0.4)` 与闸机两侧机柜（宽 `0.30 m`）产生 5 mm 网格错位而阻断 BFS 穿闸到达非付费区 TVM；双岛高架站（`isDoubleIsland && concourseKind === 'hall'`）站台端头 `platTvmZ` 须取 `±52.0`（避开 `(+9.32, -55.0)` 分类垃圾桶与 `-56.0` 立柱）；同时 P3 禁用预算对比截帧 `fixedStationRender` 须在 `loadRoute` 后、`realInteraction`（移动端会短时解除暂停触发日光重定位）前采集以与启用态对称。
- 验证进度：已全部通过 `typecheck`（0 错误）、`check:assets`、`check:shmetro`、`node scripts/run-unit-tests.js --no-maintenance`（45/45 套件 / 12833 断言）、`shanghai-metro/`（55003 KB）与 `miniapp/`（1054 文件 / 99.7 MiB）正式双构建（未生成可读版）、双端 `regress_concourse.js`（9 视角图通过视觉子代理复核）、`test:shmetro:p2` & `:miniapp`（532/532 全通）、`test:shmetro:p3` & `:miniapp`（532/532 全通，522 适用 + 10 跳过，`budget.delta: 3 <= 8`）、`test:shmetro:p4` & `:miniapp`（532/532 全通）、`test:mobile`、`test:golden`（严格 `diffs: []`）与完整 `npm test`（退出码 0）。另说明：`tests/regress_feedback.js` L201 因既有 L061 16 号线大站车正线排点最高速度 `80.7 < 95` 存在既有已知失败，与本次站厅改造无关且未改动断言。


## L073 站厅服务台近景玻璃过绘、RBOX 退化面数与提示条毛玻璃卡顿治理

- 状态：已解决
- 更新：2026-12-02
- 现象与根因：步行靠近站厅服务台（`x=5.55, z=±47`）时出现明显突卡。实测消融（人民广场 `1280×720 high`，`gl.finish()`）表明：
  1. **近景多层 `MAT.psdGlass` 过绘（~31% 单帧 GPU 耗时）**：服务台端头 2 个整圈 `2π` `ARC_GLASS` + 正面 3 块平玻璃 + 两侧付费区玻璃围栏全部共用带 `normalMap` 且 `DoubleSide` 的 `MAT.psdGlass`，贴脸后全屏叠加 6–10 层切线法线 PBR 着色（`16.9 ms` → 仅去 `normalMap` 改单面降为 `11.7 ms`）；
  2. **提示条 `.hud-action` `backdrop-filter: blur(10px)`**：走近 `2.6 m` 交互半径瞬间在 WebGL 画布上叠出毛玻璃弹窗触发浏览器合成器逐帧回读模糊；
  3. **`RBOX(..., 0)` 面数膨胀与站厅运行时多余开销**：`31_shapes.js` `RBOX` 在 `r = 0` 时未短路为 12 三角 `BoxGeometry` 而输出 300 三角 `RoundedBoxGeometry`；`70_core.js` 在站厅层仍给楼板下方 AI 车升级完整内饰（`ensureFullInterior`）、将浅埋地下站厅（`pos.y > -1.0`）误判为室外、且 `stationLights` 误读 `ns.concourseLayout`（应读 `stationObj.concourseLayout`）；`74_hud.js` `updatePassengerHud` 每帧解析 `localStorage` 钱包并重算全网票价。
- 防复发与设计边界：
  1. 在 `40_world.js` 新增轻量 `MAT.concourseGlass`（无 `normalMap`、`FrontSide` 单面渲染，不动 `MAT.psdGlass` 以保留列车驾驶窗与站台屏蔽门既有法线纹理），所有站厅 3D 玻璃栏板、围栏、挡烟垂壁及服务台平板改用 `MAT.concourseGlass`；服务台端头 `ARC_GLASS` 改为仅包外侧半圆 `Math.PI` 并复用无 `normalMap` 的 `MAT.pavilionGlass`；
  2. `31_shapes.js` `RBOX` 在 `r <= 1e-4` 时直接返回并缓存 `THREE.BoxGeometry`（12 三角），动态闸机翼门使用 1 段倒角；
  3. 移除 `00_head.html` `.hud-action` 的 `backdrop-filter`，改用 `rgba(9,15,20,.94)` 实底；
  4. `70_core.js` 限定仅 `inTrain || level === 'platform'` 时升级 AI 车完整内饰，修正 `walkInUndergroundConc` 室内阴影/环境判断与 `nsObj.concourseLayout` 点光源定位；`74_hud.js` `updatePassengerHud` 对钱包与票价查询做状态键 + `250 ms` 节流缓存。
- 验证进度：已全部通过 `typecheck`（0 错误）、`check:assets`、`check:shmetro`、`node scripts/run-unit-tests.js --no-maintenance`（45/45 套件 / 12836 断言）、`shanghai-metro/`（55005 KB）与 `miniapp/`（1054 文件 / 99.7 MiB）正式双构建；人民广场服务台（`1280×720 high`）近景面数减少 ~6.3 万，5 m 接近/贴脸/斜看 GPU 耗时分别从 `18.8 / 16.1 / 17.9 ms` 降至 `13.1 / 12.8 / 13.1 ms`（-20%～-30%），`.hud-action` `backdrop-filter` 实测 `none`，`stationLights` 已定位至 `localY = 12.97 m`，AI 车内饰误升级保持 `0`；且通过 `regress_concourse.js`（双端）、`test:mobile`、`test:golden`（严格 `diffs: []`）、`test:webgl`（双端各 23 阶段 0 错误）、`test:shmetro:p2`（532/532 全通）及 `test:shmetro:p3` / `:miniapp`（532/532 全通，`budget.delta: 3 <= 8`）。


## L074 全线站台与站厅无损渲染优化（RTM 透明面 SAT 过滤、车站合批去重与地下/分楼层帧内遮挡剔除）

- 状态：已解决
- 更新：2026-12-02
- 优先级：高（全网高架/地下/双岛/侧式站台与站厅帧率与 draw call 深度优化，且严格保持零视觉损失）。
- 现象与根因：对代表站（`full1 人民广场` 地下单拱岛式、`full2 南京东路` 地下换乘岛式、`full16 罗山路` 高架双岛桥下站厅、`full1 汶水路` 高架侧式桥下站厅）实测审计发现五大瓶颈：
  1. **地下封闭空间仍全量绘制地上世界与天空（零视觉贡献）**：地下站内地上城市/道路/地面/高架等与铁路同挂根 `worldGroup`，导致地下站台/站厅每帧多绘制 ~54–101 次 world 调用与 12–27 万三角；地下站 AI 车剔除半径仍沿用地上 `760/820 m`，且步行模式未对远距玩家列车做距离剔除；
  2. **RTM 列车主透光壳层（`rtm-source-alpha`）全量重绘双倍几何**：7 款上海 RTM 实车图谱纹理中，转向架 `def.bogies` 半透明像素为 `0` 仍挂透明双 pass（每列 8 车浪费 16 个 draw call / 22–26 万三角），车体 `def.body`/`def.moving` 仅 ~10–15% 网格覆盖半透明窗洞却提交 100% 三角进入透明 pass（每列高达 84.8 万三角 / 112–221 次 draw call）；
  3. **车站静态合批碎片化与材质重复**：`mergeStationBoxes` 因 `I`/`N` 索引标志拆分同材质桶，且常规网格与 `shmetroSurfaceOriginal` 网格同桶直接放弃合并；`buildOverheadSignBox` 每次创建独立材质导致同站导视纹理出现十余个单网格桶；
  4. **高架/天桥/换乘非 PSD 玻璃与小倒角面数膨胀**：换乘栏杆/梯井扶手/露天挡墙/电梯井玻璃仍用带 `normalMap` 的 `MAT.psdGlass`；半高门灯座/高架雨棚斜撑/栏杆使用 `seg=2` 300 三角 `RBOX`；扶梯/站厅/出入口亭玻璃栏板与宽闸门翼门分散提交；
  5. **跨楼层不可见构件整帧提交**：地下站厅下方的换乘通道与轨道、地下/桥下站台期顶层闸机/围栏、桥下站厅中心区正上方站台面设施在对应视角完全被实心楼板遮挡，仍参与渲染与排序；且不能永久修改场景节点 `.visible` 以免破坏 `fixedStationRender` 等 P2/P3/P4 回归契约。
- 防复发与设计边界：
  1. **RTM 透明 pass 无损精确裁剪（`51_rtm.js`）**：转向架跳过 `rtm-source-alpha`；为车体与动门图谱构建基于 2D 前缀和（`satSemi`、`satLow`、`satHi`）+ mipmap 级 4 px 外扩的精确保守透明/锐边三角索引缓存（保留 `1 < alpha < 252` 与跨 `a=0`/`a=255` 锐利边缘抗锯齿及远距掠射 mipmap 采样三角，共享原始顶点属性并存回 `RTM_SHANGHAI.geometries` 随共享缓存受保护）；
  2. **世界地面/轨行层隔离与帧内对称括号遮挡（`71_scene.js`、`70_core.js`）**：拆分 `surfaceWorldGroup` 与 `trackWorldGroup`；`loop()` 使用 `beginRenderOcclusion()` / `endRenderOcclusion()` `try/finally` 帧内临时隐藏与恢复，对外任何离屏/固定机位 `renderer.render` 零污染；`evaluateSealedUnderground` 严格排除 `open_cut_sunken`、隧道洞口与地下 3 号口楼梯，仅在全封闭地下期间隐藏天空/地上世界及跳过 `updateCityLOD`；地下站厅仅在远离开口区（`|z| < 28 || |z| > 51`）时隐藏 `trackWorldGroup`，站台梯口仰视区（`|z| ∈ [28, 62]`）豁免当前站 `concourseItems` 隐藏；桥下站厅仅隐藏真实站台层 `platform` 设施，高频门体仅在 `|z| < 26 m`（远离开口）时隐藏；
  3. **车站合并与实例合批（`42_stations.js`、`41_concourse.js`、`43_stationx.js`）**：保持 `normStationGeo(..EOF)` 切片与 `stationTemplateOf` 不变；`mergeStationBoxes` 按 `SURF/REG` 隔离分桶并自动为同桶非索引几何补顺序索引保留索引压缩；导视牌按站私有 `matCache` 去重；扶梯玻璃、天桥/亭玻璃、宽闸门翼门、换乘箭头全量接入 `InstancedMesh`；小倒角 `RBOX` 统一用 `seg=1`、非 PSD 玻璃改用无 `normalMap` 的 `MAT.concourseGlass`/`pavilionGlass`；同步再生 `network-baseline.json`。
- 验证进度：已全部完成终验：
  - `node scripts/run-unit-tests.js --no-maintenance` **45/45 套件、12843 断言全过**（含 `concourse.test.js` 36/36、`repairs.test.js` 14/14、`rtm_shanghai.test.js` 11/11、`tunnel_lighting.test.js` 6/6）；`typecheck`、`check:assets`、`check:shmetro` 与双端正式构建（`上海地铁模拟驾驶.html` 55024 KB；`miniapp/dist/` 1054 文件 / 99.7 MiB）均通过。
  - **12 视角 A/B 逐像素零偏差核验**：全 12/12 视角（人民广场站台/站厅/梯口俯视、汶水路站台/站厅、南京东路站台含 RTM 透光与站厅/梯口、罗山路站台/站厅中心/梯口）均达到 **`diffPx = 0, maxCh = 0`**，且只读视觉审查子代理逐张确认无破面、无缺件、无透光异物。
  - **4 站代表视角基准（`1280×720 high`，`gl.finish()` 中位数）优化前 → 优化后**：
    - `full1 人民广场`：站厅 `394–502 calls / 615k–1.23M tris / 14.7–19.9 ms → 286 calls / 323,266 tris / 9.3 ms`；站台 `~500 calls / 1.0–1.18M tris / 11.2–19.3 ms → 338–351 calls / 456k–544k tris / 9.7–10.6 ms`；
    - `full2 南京东路`：站台（含玩家+AI RTM 车）`592–605 calls / 1.50–1.75M tris / 16.1–19.8 ms → 439 calls / 858,088 tris / 15.5 ms`；站厅（近站 1 AI 车）`453–613 calls / 920k–1.75M tris / 21.8–30.4 ms → 415 calls / 743,888 tris / 13.4 ms`；
    - `full16 罗山路`：桥下站厅中心 `471–765 calls / 551,488 tris / 19.0–30.6 ms → 188 calls / 400,382 tris / 5.8 ms`（梯口 `438 calls / 508,784 tris / 9.0 ms`）；站台 `469 calls / 537,990 tris / 9.7 ms`；
    - `full1 汶水路`：站台 `230 calls / 487,676 tris / 8.0 ms`，桥下站厅 `259 calls / 540,838 tris → 222 calls / 471,740 tris / 8.1 ms`（清理 48,000 面高细分灯座）。
  - 全套浏览器回归：`regress_concourse.js`（双端）、`regress_rtm_shanghai.js`（双端各 8 路）、`regress_tunnel_cab_reflection.js`、`test:golden`（`diffs: []`）、`test:mobile`、`test:webgl`（双端各 23 阶段）、`test:shmetro:p2`（532/532）、`test:shmetro:p3` & `:miniapp`（532/532，`budget.delta: 3 <= 8`）及 `test:shmetro:p4`（532/532）全部通过。


## L075 站厅全 5 通道闸机碰撞/动效修复与服务台邻近 3 号口/轨行区剔除抖动治理

- 状态：已解决
- 更新：2026-12-02
- 现象与根因：
  1. **5 组闸机仅宽通道（第 5 道）可通行**：`73_flow.js` `clampConcourseWalk` 使用统一半径 `r = 0.30 m` 夹紧，4 组标准 0.55 m 窄通道（机柜中心距 0.81 m、碰撞盒宽 0.30 m、净空 0.51 m）被左右两侧各外扩 0.30 m 完全堵死；且 `41_concourse.js` `createConcourseGateController` 对 4 个窄通道采用静态红翼门、仅在宽通道 center 创建开关动画与单颗 LED；
  2. **靠近站厅客服中心（`x=3.98..7.12, z=±47`）仍出现突卡**：`70_core.js` `evaluateSealedUnderground` 的 `nearExit3` 条件（`walkLocalX > SIDE - 3.5 && walkLocalZ > 43`）与客服中心东侧重叠，走到 `x > 6.4` 即解除地下封闭剔除、瞬间恢复 `surfaceWorldGroup`（32.4 万三角）与 `760 m` 城郊 LOD；`beginRenderOcclusion` 原仅凭粗 Z 段隐藏 `trackWorldGroup` 而未精准判别梯井、且未及时收敛浅埋阴影过渡；`00_head.html` `.walk-bar` 仍开启 `backdrop-filter: blur(10px)` 触发合成器逐帧回读（+3.6 ms GPU 耗时），服务台端头 `ARC_GLASS` 优先使用 `MAT.pavilionGlass`（双面 `DoubleSide`）而非 `MAT.concourseGlass`（单面 `FrontSide`），且 `74_hud.js` `updatePassengerHud` 每帧重复写 7 处步行栏按钮 DOM 属性。
- 防复发与设计边界：
  1. `73_flow.js` `clampConcourseWalk` 对 `b.tag === 'shmetro-p3-gate'` 采用 `rx = 0.14, rz = 0.22`，保留 6 组机柜实体不穿模并释放全部 5 个闸机通道可步行进出；`clampWalk` 向 `trigger` 与新建 `approach` 传入真实 `local.x` 实现行人近闸提前自动预开；`41_concourse.js` 为 4 个窄通道与 1 个宽通道分别登记每通道翼门与指示灯，`narrowMat` 改用绿松石半透玻璃且保持 `2 InstancedMesh` 与 `_occlNodes.length === 4` 结构契约；按新需求同步更新 `tests/unit/shmetro_facilities.test.js`、`tests/lib/shmetro-p3.js` 与 `tests/README.md`；
  2. `70_core.js` 将 `nearExit3` 收紧至 `walkLocalX > (side - 1.8) && walkLocalZ > 46.5 && walkLocalZ < 50.5`（保留 3 号口 `x=8.2, z=48.0` 地上可见同时让客服中心保持全封闭），新增 `isNearConcourseWell` 在远离梯井时精准隐藏楼板下 `trackWorldGroup` 与列车组，并在地下站厅/车站瞬时收敛 `sun.intensity = 0.03` 与 `darkUnderground`；`41_concourse.js` 客服中心端头 `ARC_GLASS` 改用 `MAT.concourseGlass` 优先；`00_head.html` 移除 `.walk-bar` `backdrop-filter` 改实底；`74_hud.js` 为 `updatePassengerHud` 增加 DOM 缓存；并在 `tests/unit/concourse.test.js` 补充单测回归。
- 验证进度：已完成。专项核验（20/20 闸机通行与全 5 道开合动效、18/18 服务台邻近点剔除与 5/5 视角 A/B 严格 `diffPx=0`）与重编后回归全部通过：`node scripts/run-unit-tests.js --no-maintenance`（45/45 套件、16268 断言、0 失败）、`typecheck`/`check:assets`/`check:shmetro`、`node tests/regress_shmetro_p3.js --miniapp`（532/532 站、27 条交路、10 轮生命周期、3 代闸机、预算内通过）、`node tests/regress_concourse.js --miniapp`（`ok: true`）、`node tests/regress_mobile.js`、`node tests/regress_line_picker.js --miniapp`、`node tests/regress_shmetro_miniapp.js` 与 `npm run test:golden`（`full1/full4/full16` 均 `diffs: []`）。


## L076 小黑盒小程序 55 MB 单体入口分片按需加载与全屏主菜单布局/滚动链修复

- 状态：已解决
- 更新：2026-12-02
- 现象与根因：
  1. **小黑盒小程序冷启动"进不去"**：`miniapp/scripts/sync-parts.mjs` 将 9 份静态大数据（`33_shmetro_data.js`、`39_mtc_track_data.js`、`51_rtm_data.js`、`51_l16_data.js`、`51_l16_lcd_data.js`、`59c_l16_audio_data.js`、`51_l3_data.js`、`51_l11_data.js`、`51_crh3a_data.js`，合计 ~51.5 MB）同步内联进单一入口 `dist/assets/index-*.js`（55.23 MB / 34.1 MB gzip），小黑盒 WebView / iOS Wasm/JS 引擎冷启动下载与同步编译易超时黑屏或 OOM 失败，且旧报错文案内硬编码已不存在的 `cdn.jsdelivr.net`；
  2. **全屏/中小视口主菜单找不到"开始"按钮且不能往下滑**：`00_head.html` 在 `@media (max-width:1180px)` 下将 `.menu-grid` 粗暴折叠为单列 `1fr`，且缺少 `max-height:760px` 横屏紧凑档与竖屏粘底栏，导致全屏窗口与笔记本/平板常见分辨率（如 `960×600`、`1024×600`、`1097×617`、`1180×680`、`390×844`）将 `#startBtn` 推出首屏；同时 `.route-list` 使用 `overscroll-behavior: contain`，在指针落在交路列表上方滚动到底后阻断滚动链向外层 `#menu` 传递，表现为"卡住不能往下滑"。
- 防复发与设计边界：
  1. `miniapp/scripts/sync-parts.mjs` 保持 `shanghai-metro/build2.js` 单文件离线 HTML 原样内联不变，仅在小程序侧将上述 9 份静态数据拆出为独立 IIFE 经典脚本分片写入 `miniapp/public/assets/data-*.js`（通过 `window.__METRO_DATA_RX__` / `window.__METRO_ENSURE_DATA__` `<script async src>` 加载，兼容小黑盒 CSP `script-src 'self'` 与 Safari 12/Chrome 64 且无 `fetch`）；`71_scene.js` `buildService()` 在解算路线前调用 `ensureRouteDataLoaded(line)` 按需只拉取本站站景与当前车型分片；`34_shmetro_assets.js`、`35_shmetro_profiles.js` 与 `37_shmetro_facilities.js` 对未载入时 `SHMETRO_DATA === null` 做安全空值防护，`tests/lib/shmetro-p2.js`、`tests/lib/shmetro-p3.js` 与 `tests/regress_shmetro_p4.js` 的 `configurationCoverage()` 在选线期静态 532 站审计前调用 `window.__METRO_ENSURE_DATA__(['SHMETRO_DATA'])` 预载站景目录；`50_train.js`、`51_rtm.js`、`59c_l16_audio.js` 保护选线背景 `buildHero()` 在未进局前优雅使用轻量程序化车厢且保持 `if (model === 'L16') return l16BuildCab(this);` 契约；`miniapp/src/main.js` 先初始化 `@heybox/hb-sdk` 再导入运行分片；`00_head.html` 与 `80_ui.js` 新增首屏 `#bootSplash`、WebGL 探针无属性回退、`rebuildHero()` `try/catch` 降级与干净错误重载按钮；
  2. `00_head.html` 将 `.route-list` 改为 `overscroll-behavior: auto` 恢复滚轮与触控滚动链；`@media (max-width:1180px)` 保持紧凑两列布局并新增 `max-height:760px` 紧凑横屏档、`orientation:portrait` / `max-width:760px` `.menu-bottom` 粘底锁定以及 `max-height:520px/430px` 超矮屏优化（同时确保 844×390 安全区下 `.route-list` 高度 `>= 104 px` 与 `#startBtn` 全入视口）；并在 `70_core.js` `loop()` 菜单模态打开期间（`#briefing`/`#fareModal`/`#saveCodeModal`）暂停背后 `hero` 场景逐帧重绘，避免高倍分辨率 + `backdrop-filter` 抢占主线程。
- 验证进度：已完成。普通版 `build2.js`（`55035 KB`）与小程序 `npm run build`（`dist/` 1063 文件 `96.2 MiB <= 100 MiB`，主入口 `dist/assets/index-BUwXc81s.js` 由 `55.23 MB` 降至 `2,845.71 kB` / gzip `863.05 kB`，9 份 `data-*.js` 拆分就位）双端构建完成；45/45 单测与 `typecheck`/`check:assets`/`check:shmetro` 通过；选线期 12 视口+全屏+滚动链传递实测与重编后 `regress_shmetro_p3.js --miniapp`（532/532）、`regress_concourse.js --miniapp`、`regress_mobile.js`（`routeListHeight: 195`, `startInView: true`）、`regress_line_picker.js --miniapp`、`regress_shmetro_miniapp.js`（`gl.errorCount: 0`）及 `npm run test:golden` 均已通过（未生成可读版）。


## L077 小黑盒小程序入口与 3D 模拟引擎解耦，防止下载解析与同步初始化阻塞 SDK 握手超时

- 状态：已解决
- 更新：2026-12-02
- 现象与根因：
  1. 已上线版本曾打包 `55.23 MB` 单体入口 `dist/assets/index-*.js`；即便将 9 份静态大数据拆分为 `data-*.js` 按需加载后，`miniapp/src/main.js` 仍静态 `import './parts.bundle.js'`，导致 `@heybox/hb-sdk` 与 `three`（646 KB）+ 76 份核心引擎代码仍在同一 `2.85 MB` 入口中：网络较慢时下载解析耗尽宿主 `DEFAULT_TIMEOUT = 10000 ms` 握手窗口，且 `sdk.handshake` 刚发出即被同步评估 `parts.bundle.js` + `boot()`（WebGL 探针、渲染器、材质、选线卡片与首帧编译）堵死主线程，无法及时回包完成握手；
  2. Vite 默认 `modulePreload` 会在旧版 WebView 触发基于 `fetch()` 的预加载回退，与小程序生产 CSP `connect-src 'none'` 冲突。
- 防复发与设计边界：
  1. `miniapp/vite.config.js` 设置 `build.modulePreload: false` 禁用 preloading polyfill；
  2. `miniapp/src/main.js` 移除顶层静态 `import './parts.bundle.js'`，保留 `getSessionLocalKey()` 内 `const SESSION_LOCAL_KEY = ...` 延迟求值契约，使首包 `dist/assets/index-*.js` 仅包含 `@heybox/hb-sdk` 握手与宿主桥接代码（实测 `225.65 kB` / gzip `64.37 kB`，`< 300 KB` 且零 `WebGLRenderer`/`__METRO_DATA_RX__`/`rel="modulepreload"`），并通过 `hbSDK.onHandshakeStateChange` 在握手 `ready` / `failed`（或等待上限 `HANDSHAKE_WAIT_MS = 2500 ms` 兜底）后通过 `setTimeout(..., 0)` 让出主线程再动态 `import('./parts.bundle.js')`；用 `gameReadyPromise` 保护 `hydrateHostSaves()` 等待 `window.__sim.applyExternalSaveSnapshot` 就绪，待引擎加载完毕后再同步 `setSupportEntriesVisible()` 与 `setTouchMode(true)`。
- 验证进度：已完成。重编双端后，[regress_miniapp_handshake.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/regress_miniapp_handshake.js) 在 `parts.bundle-DCMBeZ0K.js`（`2,621.54 kB` / gzip `799.72 kB`）被人为延迟 `2500 ms` 下于 `22 ms` 响应门控、`135 ms` 完成 `sdk.handshake`、`138 ms` 收到宿主窗口信息（引擎 `2686 ms` 抵达后于 `4345.9 ms` 安全读取存档），零 CSP 违规与零控制台报错；45/45 单元测试（16268 断言）、`typecheck`/`check:assets`/`check:shmetro`、`regress_shmetro_miniapp.js`、`regress_mobile.js`、`regress_concourse.js --miniapp`、`regress_line_picker.js --miniapp`、`regress_ios_reentry.js --miniapp` 与 `regress_webgl_lifecycle.js --miniapp`（23 阶段）全部通过。


## L078 全网 21 条线路与全站渲染/CPU 帧率系统性根治（分块剔除、合批实例化、AI 降频与动态光源减半）

- 状态：已解决
- 更新：2026-12-04
- 现象与根因：
  1. **CPU 步进卡顿**：40 列 AI 车在 `120 Hz` 物理子步内全量执行离屏 `Train.update()` 与矩阵同步，触发全网交路 CPU 耗时尖峰；
  2. **全线 `track-world` / 城景 draw call 与三角膨胀**：`40_world.js`（`WORLD_MERGE_CELL=1600`、`EXTRUDE_CHUNK=720`）与 `48_signals.js`（`SIG_CHUNK=16`）合批粒度过大导致视锥外无法剔除；`47_city_proto.js` 每块 16 个实例化原型且缺乏 `computeBoundingSphere()`；
  3. **车型与乘客/车站开销过高**：`paxMats()` 与 `44_crowd.js` 乘客高细分占用数十万三角；`50_train.js` 双动态 `SpotLight` 叠加 `71_scene.js` 4 盏站台光与 `51_l3.js` 多节车内点光使全场景光源高达 12～25 盏；`51_l3.js`（385 门扇）与 `51_l11.js`（120 门扇）门叶未分桶合批且部分开启阴影；地下站厅壳体未独立打组受遮挡剔除，移动端 HUD 未跳过桌面仪表盘与时刻表绘制。
- 防复发与设计边界：
  1. [70_core.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/70_core.js) 与 [52_ai.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/52_ai.js)：AI 步进解耦为约 30 Hz（`aiAcc >= 0.032`），离屏 AI 跳过视觉同步并用 `_visualDirty` 惰性补刷，加密地下区间 AI 可见半径，驾驶舱视角剔除后车厢与远处 AI 乘客/RTM 玻璃，并实现 `buildTrackWorldCullIndex`/`updateTrackWorldCulling` 按距剔除（显式跳过 `mtc-track-*`）；合并 `headSpotHigh` 至单盏 `headSpot`（保留 `{ intensity: 0, isMergedStub: true }` 占位），移动端 DRS 保持 `drsMinScale = 0.8` 契约（保护 APK `0.8` / 普通版 `0.82` 下限）并优化冷却与触发阈值；
  2. [40_world.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/40_world.js)、[48_signals.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/48_signals.js) 与 [47_city_proto.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/47_city_proto.js)：细化世界/信号分块粒度；城景近景全原型带顶点色合批（`CITY_PROTO_CACHE['vmat|city']` 单材质同步主题参数防泄漏）+ 远景单盒体 `InstancedMesh`（`CITY_FAR_GEO_CACHE['far_unit_box']` 受 `sharedRenderRoots()` 保护）并补齐 `computeBoundingSphere()`；
  3. [50_train.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/50_train.js)、[51_l3.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/51_l3.js)、[51_l11.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/51_l11.js)、[51_rtm.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/51_rtm.js)、[44_crowd.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/44_crowd.js)、[42_stations.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/42_stations.js)、[71_scene.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/71_scene.js) 与 [74_hud.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/74_hud.js)：低模化乘客；L3 移动端仅头车点光（桌面保留全车 13 盏内灯兼容 `regress_l3.js` 契约）+ 按门组材质合批；L11 缓存门材质与同侧同向 5 扇合并且将 `L11` 纳入 `sharedRenderRoots()`；地下站厅分组 `noMerge`+先自合批再交由 `concourseItems` 剔除、同步再生 `network-baseline.json`；移动端减半站台光与跳过桌面表盘。
  4. **契约变更（2026-12-04，用户决定保留 30Hz）**：AI 决策约 30Hz 节拍与离屏视觉惰性同步正式成为契约，不回退 120Hz；`docs/ENGINEERING.md` 第 11 节、`shanghai-metro/tests/README.md` 的 `test:operations` 行与 `tests/regress_operations.js` 的调用预算断言同步对齐。`parts/` 不变，性能不回退；原「120Hz×12 次决策、每列每轮一次车体同步」断言属旧契约，已废止。
- 契约对齐验证（2026-12-04）：`node tests/regress_operations.js` 退出 0（0.1 秒推进 = 12 子步、每 4 子步一次决策，14 列 AI 共 42 次决策；离屏列车车体同步 0 次且全部 `_visualDirty`；读取离屏车门镜像前以 `syncVisual(true)` 补刷）；`node scripts/run-unit-tests.js --no-maintenance` 46/46 套件 16275 断言 0 失败；`npm run typecheck` 240 文件 0 错误；未改 `tests/golden/`。默认链仍在 `regress_passenger_dispatch.js` 失败（接管位姿，L012 范畴），未在本条处理。
- 验证进度：已完成。双端正式构建后实测全网 27 条代表性线路记录（覆盖全部 21 条运营线路）：draw calls 降至 `72–295`、三角降至 `136,695–230,723`（较优化前 `1,292k–1,916k` 下降 85%–90%）、活跃光源降至 `4–8` 盏、CPU 均步进 `0.16–3.38 ms`（p95 `0.4–6.7 ms`），`gl.errorCount: 0`；47/47 单元测试（含 `perf_ui_budget.test.js`）、`test:golden`、`regress_l3.js`、`regress_rtm_shanghai.js`、`regress_mtc_track.js`、`regress_tunnel_cab_reflection.js`、`regress_train_performance.js`（双端）、`regress_concourse.js`（双端）、`regress_webgl_lifecycle.js --miniapp`（23 阶段 0 泄漏）与 `regress_shmetro_p3.js --miniapp`（532/532 站）全部通过。




## L079 多机型手机屏幕比例适配与「UI 偏下」系统性修复

- 状态：已解决
- 更新：2026-12-02
- 现象与根因：
  1. **WebView 可见高度与 `100dvh` 失配**：`00_head.html` 使用 `100dvh` 与固定 `90dvh..95dvh`，在小黑盒小程序原生地带/工具栏压缩可视区但 `dvh` 未同步收缩时，底部菜单与操纵台落入不可见底部（「UI 偏下」）；宿主 `safeArea` 异常超大值时亦会挤压界面；
  2. **移动端布局粘底重叠与横竖屏小屏边界缺陷**：`max-width:760px` / `portrait` 将 `.menu-bottom` 设为 `position:sticky;bottom:0`，既粘贴底缘又遮挡 `.route-list`，且 `540–760px` 宽横屏机型（如 `667×375`）被竖屏 `flex-direction:column` 覆盖；横屏 `max-height:480px` 未覆盖 481–560 px 手机，`.route-list` `220px` 限高与 `space-between` 把底栏推到底部；横屏步行栏 `#walkHudBar` 右侧按钮溢出裁切；竖屏 `#hudPa`/`.toast-area`/`#stationBanner` 与 `.hud-left` 重叠且 `#touch` 贴近底边。
- 防复发与设计边界：
  1. [miniapp/src/main.js](file:///e:/project/2026-10-18-08-53-46/miniapp/src/main.js) `applyWindowInfo()` 写入 `window.__METRO_HOST_WINDOW__`、对上下/左右安全区做比例上限钳制（`<= 16% / <= 14%`）并同步更新 `--app-h`（校验同横竖屏方向防转屏污染）；
  2. [shanghai-metro/parts/75_view.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/75_view.js) 新增 `syncAppViewportMetrics()`（计算 `--app-h` 与短边比例 `--mob-scale = clamp(shortSide/390, 0.86, 1.12)`），并在 `syncViewportClasses()`、`visualViewport.resize` 与 [80_ui.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/80_ui.js) `boot()` 中调用；
  3. [shanghai-metro/parts/00_head.html](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/00_head.html) 将 `#app` 与全部弹窗改用 `--app-h`；移除菜单 `.menu-bottom` 粘底、竖屏 `.menu-grid` 用 `flex:1 0 auto` 防超小屏压缩并改水平滚动 `.settings`、`540–760px` 横屏显式恢复 `display:grid` 2 列；扩大横屏断点至 `max-height:560px and orientation:landscape` 接入 `--mob-scale`、`--touch-bottom-land`/`--touch-bottom-port` 与紧凑单行无裁切 `#walkHudBar`；将竖屏 `#hudPa`/`.toast-area`/`#stationBanner` 避让 `.hud-left` 零重叠。
- 验证进度：已完成。[regress_perf_all_lines_and_phones.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/regress_perf_all_lines_and_phones.js) 12 机型（`320×568`～`430×932` 竖屏、`667×375`～`932×430` 横屏及 `390×756` 小程序宿主视口失配）普通版与 `--miniapp` 全部通过（底边距实测横屏 `12–25 px`、竖屏 `20–46 px`、`390×756` 严格锁定 `appH=756`）；`regress_mobile.js`、`regress_miniapp_handshake.js`、`regress_line_picker.js`（双端）与 `regress_ios_reentry.js --miniapp` 全绿；独立只读视觉复核子代理对全部修复后截图判定 **`VISUAL_PASS`**。


## L080 加速奔跑踏出楼梯/扶梯口进入站厅时的瞬间卡顿与回拽定位根治

- 状态：已解决
- 更新：2026-12-03
- 现象与根因：
  1. **离开梯井边界触发全场景 27 份着色器同步重编译（1.88–3.17 s 冻结）**：踏出地下站厅梯口离开 `isNearConcourseWell` 范围时，`70_core.js` `beginRenderOcclusion()` 对 `train.group` 与 `ai.train.group` 直接执行 `hideForRender()`（`visible = false`），顺带隐藏了车组内的 `headSpot`（`SpotLight`）与 `cabLampLight`（`PointLight`），改变场景活跃聚光/点光数量（`progs: 48 → 75`），迫使 Three.js 主线程同步重编译站厅全部材质着色器；
  2. **站厅首次入视野同步上传高分纹理（1.02 s 尖峰）**：行人接近站厅前 `concourseItems` 全程隐藏，走到梯口（`|z| >= 28`）瞬间全部显现，触发 ~15 张 Canvas2D 站厅纹理同帧同步上传；
  3. **封闭地下步行 AI 车剔除过宽 + 梯顶 `rawT >= 1.02` 硬重写位置回拽**：站台/楼梯步行沿用 240/280 m AI 距离使上梯三角高达 104 万；`41_concourse.js` `stepRampMovement` 在 `rawT >= 1.02` 后硬设为 `zTop + dirSign * 0.45`，高速奔跑时造成体感回拽与顿挫。
- 防复发与设计边界：
  1. [70_core.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/70_core.js)：新增 `subtreeHasLights()` 与 `hideGroupKeepLights()` 递归隐藏非灯网格而保留所有 `THREE.Light` 可见；`updateStationCulling()` 对玩家车/含灯 AI 车改用 `_culledByDist` 交由 `hideGroupKeepLights()` 剔除（不改顶层 `visible`），并收紧封闭地下步行期 AI 距离为 `140/160 m`；新增 `warmStationConcourseTextures(walkSo, 2)` 仅在 `G.walk.active && !G.walk.inTrain` 时按每帧 2 张分帧 `renderer.initTexture()` 预热站厅纹理；
  2. [41_concourse.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/41_concourse.js)：将 `stepRampMovement` 退出判定收紧为 `rawT <= -0.005 / >= 1.005` 并保留前冲坐标（`dirSign > 0 ? Math.max(nextZ, minExitZ) : Math.min(nextZ, minExitZ)`），消除梯顶回拽。
- 验证进度：已完成。普通版（`55056 KB`）与小黑盒小程序（`1064` 文件 `96.2 MiB`）双端构建完成；[regress_stair_transition.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/regress_stair_transition.js) 普通版与 `--miniapp` 全通：`full2`/`full1`/`full3` 全程 `progs` 零重编译增长（普通版 `45→45`、小程序 `49→49`）、`SpotLight=1` 与 `PointLight=4` 恒定，踏出梯井帧渲染耗时由原 `1882–3171 ms` 降至 `14.1–75.7 ms`（离开井口处 `14.8 / 15.7 ms`），梯顶冲刺位移单调（`minSignedDz >= 0`）；47/47 单元测试（含 `concourse.test.js` 43 项）、`test:golden` 与全套关联浏览器回归全部通过。


## L081 RTM 原车壳的可视座位网格为空使通用内饰乘车断言失效

- 状态：已解决
- 更新：2026-12-04
- 现象：`tests/regress_ride.js`（`npm run test:ride`）在 full1 上失败 `carHasSeatedPassengers`（`seats: 0, seated: 0`）与 `seated`；同一脚本在 HEAD `ce52c0d` 通过。
- 根因：1/2/4/7/9/12/13 号线已换成 RTM 原车壳（`rtmShanghaiProfile` 命中 7 个车型）。`50_train.js` `buildCarPassengers` 对 RTM/L3/L16/CRH3A 跳过通用长凳（`if (isCRH3A || isL3 || isL16) break`），`seatSpots` 恒为空；原车壳模型自带座椅，且其 `seatPos`（16 座/车，源配置）与可视座位网格未接入。`walkInteractE` 找不到可视空位时按 L065 逻辑载荷拒绝就座（实测 `operationalPassengerCount={seated:9,standing:2,total:11}`），玩家在 RTM 车上一律无法就座。
- 证据（2026-12-04 实测）：full1 玩家车 `car1.seats=0`、`passengerCount={seated:0,standing:1,total:1}`、`operationalPassengerCount={seated:9,standing:2,total:11}`、`_rtmProfile` 为 `AC-01`；原包 `ModelTrain_AC-01M.json` 的 `seatPos` 为 16 个座位点，`x=±0.75 m`、`z=[-6.34,-4.93,-2.46,-1.06,1.55,2.96,5.28,6.69]`（换算到 22.8 m 车长后），模型自带绿色长凳与座椅靠背在 1/2/4/7/9/12/13 号线车壳内可见。
- 防复发：
  1. 导入车壳的座位必须来自源 `seatPos` 并换算到运行时坐标，接入 `seatSpots` 与可视占座；不得只保留逻辑载荷而让玩家无法就座。
  2. 通用内饰断言（`regress_ride.js` 等）必须显式固定在通用车壳线路夹具上，并在脚本内断言车壳类型，避免车型更换后静默改变断言语义。
  3. 就座守卫同时读取逻辑 `operationalPassengerCount` 与可视占座；两类来源都为空时才允许兜底就座。
- 第一步（MAINT-20261204-03）：把 `tests/regress_ride.js` 夹具固定到 6 号线通用车壳并新增 `genericShellFixture` 断言，恢复通用内饰乘车流程的回归能力。
- 第二步修复（MAINT-20261204-04）：
  1. 转换器 `scripts/convert-rtm-shanghai.js` 用与车体相同的 transform 把源 `seatPos` 换算为运行时座位 `[x, z, side, 座垫顶面 y, 过道侧 |x|, 墙侧 |x|]`，并从原包几何实测车厢地板 `deck` 与每张座垫（顶面高度、过道侧/墙侧边缘）；座位与地板随 `roles[]` 写入生成的 `51_rtm_data.js`。
  2. `51_rtm.js` `rtmShanghaiBuildCar` 返回 `deck` 与 `seats`，尾车整车翻转时座位 x/z/side 同步取反。
  3. `50_train.js` 新增 `buildCarPassengersRTM`：空位写入 `seatSpots`（带 `bodyX`/`top`），占座按与通用车壳相同的哈希与 `seatRate` 绘制坐姿乘客，坐姿按实测座垫顶面下沉，站客以实测 `deck` 为地面并限制在通道与座位区段内。
  4. `73_flow.js` 车厢内步行/就座高度改用 `trainDeckY()`（RTM 取该节实测 `deck`，其余仍 1.15），就座使用座位自带的躯干位置与座垫顶面。
  5. `tests/unit/rtm_shanghai.test.js` 增加座位网格与地板来源用例；`tests/regress_rtm_shanghai.js` 每条线路断言「空位 + 已占座 = 源座位数」并实际执行玩家下车、进车厢、就座、站起。
- 验证（2026-12-04）：`npm run check:assets` 与 `npm run check:rtm` 通过；`npm run typecheck` 240 文件 0 错误；单元 46/46 套件 16275 断言 0 失败；`regress_rtm_shanghai.js` 普通版与 `--miniapp` 均 `passed: true`（每条线路 `walked/entered/sat/stood` 全为 true）；`regress_ride.js`、`regress_quality.js`、`regress_passenger.js`、`regress_passenger_dispatch.js` 退出 0；截图复核坐姿乘客不穿模、玩家就座高度正确。结果见 MAINT-20261204-04。
- 已知边界：RTM 的逻辑载荷 `operationalPassengerCount` 仍按旧通用模板计算，与新的可视占座不再逐一对应；物理总质量仍以逻辑载荷为准。
- 后续：完整 `npm test` 已在 MAINT-20261204-05 重跑并退出 0；`regress_feedback.js` 的两项既有失败（L201 大站车速度判据、L815 双岛站台售票机净空）改由 MAINT-20261204-06 / L082 处理；上传/提审/发布与真机验收未执行。


## L082 16号线大站车速度断言与运营表冲突、双岛站台售票机净空不足 2.5m

- 状态：已解决
- 更新：2026-12-04
- 现象：`tests/regress_feedback.js`（不在默认链内）长期在 L201 失败 `16号线大站车最高速度偏低: 80.7`；按用户批准把判据改成按图运行后，脚本继续执行并在 L815 失败 `地下站售票机距楼扶梯/电梯抵达口净空不足 2.5m: 1.8`（16 号线唯一地下站滴水湖，双岛站台）。两项都不是 MAINT-20261204-04/05 引入的。
- 根因：
  1. 大站车运行图已由用户运营表生成（`official/operating-tables/service-rules.json` 的 `rules['16'].special.express` → `official/build_operations.js` → `13_operations.js` 的 `OPERATION_RUN_TIMES['full16:express'] = [167,167,174,174,173,173,227,227,332,331,331,180]`），`62_services.js` 里 L029 校准的 `express.runTimes` 被它覆盖；`atoCommand` 按图反解巡航速度（龙阳路→罗山路 334 s、罗山路→新场 694 s），实测峰值 80.7 km/h、17.76 min，与表定 07:18 到新场一致。L201 的 `vMax >= 95` 是 L029 旧运行图（15.83 min / 100.7 km/h）的产物。
  2. `42_stations.js` 双岛站厅站台 `platTvmZ = 52.0`（MAINT-20261201-28 为避让 `-55` 垃圾桶与 `-56` 立柱从 54.4 下调），而梯口锚点 `zAnchorPlat = 50.2`，中心距只有 1.8 m；当时的 L815 断言被 L201 挡住，冲突一直没被发现。
- 处理（用户逐项批准）：
  1. `tests/regress_feedback.js` L201 判据改为「按图运行」：各停站到站偏差 ±20 s 内、巡航峰值 75–120 km/h；其余断言、容差与金标准未改。
  2. `42_stations.js`：双岛站台售票机 `platTvmZ` 改为 `53.0`（中心距 2.8 m、机身距锚点 2.56 m），双岛站台 `-55` 垃圾桶改到 `-61.5`（渲染与 `obstacles` 同步）；其余拓扑不变。
- 防复发：
  1. 断言引用运行图数值时必须写明来源（用户运营表 vs 代码内校准值），运行图来源变更要同步复核断言；不得用旧校准值断言新运行图。
  2. 站台设施与梯口锚点的净空要在同一轮里同时验证「机柜对锚点」与「正面站立点对垃圾桶/立柱」，避免为修一项把另一项压到阈值以下。
  3. `tests/regress_feedback.js` 第 10 步（1 号线莘庄侧式站台）在 `await buildService` 前补 `G.mode = 'loading'`：原夹具在 `G.mode` 仍为 `driving` 时重建，`buildService` 释放旧场景期间 `train` 为空，渲染循环继续跑物理，`stepPhysicsDoorsAndDriveHud` 读 `train.destination` 抛 `pageerror`（27 次 `destination`、9 次 `setLever`）。所有生产入口（`80_ui.js` `startSelectedService`、`73_flow.js` 换乘/折返、`66_session_game.js` 续程）都在 `await buildService` 前先置 `loading`，属测试夹具缺口，不是产品缺陷。
- 验证（2026-12-04，重建后的双端产物）：`node tests/regress_feedback.js` 退出 0（`passed: true`、`errors: []`、`xinzhuangCheck` `topo='side'`/`minWalkway=2.42`）；`regress_concourse.js` 双端 `ok: true`（`shots: 9, cases: 4`）；`npm run test:shmetro:p2` 与 `:miniapp` 均退出 0（`failures: []`、`lifecycle: 10`、`fallbacks: 2`）；滴水湖站台售票机距梯口锚点由 1.8 m 变为 2.8 m。
- 网络基线：`42_stations.js` 的内容哈希被 `scripts/shmetro-network.js` 记入 `assets/shmetro-source/network-baseline.json`；布局改动后首次 `npm test` 在 `shmetro_network.test.js` 报 `baseline-drift`，用既有生成器 `node scripts/shmetro-network.js generate` 重新生成，`git diff` 只有 `parts/42_stations.js` 的 `sha256` 一行变化，随后 186/186 与 `npm run check:shmetro` 通过。防复发：改 `42_stations.js` 后必须重跑该生成器并确认差异仅为源哈希。
- 未执行：上传/提审/发布、真机验收。


## L083 提交整理：本地缓存不入库、第三方源入库、金标准随源码入库

- 状态：已解决
- 更新：2026-12-04
- 现象：工作树累积 230 项未提交改动，混有 578 MB 临时目录、11 MB 回归截图、157 MB 第三方源与 45 MB 生成数据，无法判断哪些该入库。
- 根因：多轮维护只更新源码与文档基线，没有把「本地缓存 / 第三方源 / 生成数据 / 构建产物」的入库边界写进忽略规则与文档。
- 处理（用户逐项批准）：
  1. `.gitignore` 增加 `shanghai-metro/tests/shots/`、`__pycache__/`、`*.pyc`、`/.tmp/`、`/.dsh-ops/`、`/.dsh-vision-router/`、`/sfx_demo/`、`/stgj-mirror-raw/`。
  2. 第三方源（`assets/rtm-shanghai-source`、`assets/l16-source`、`assets/shmetro-source`、`assets/mtc-track-source`、`assets/pa-overrides`、`official/operating-tables`）全部入库：默认链单测与 `check:assets` 读取它们，不入库则 clone 后无法复现。
  3. 生成数据（`parts/51_*_data.js`、`parts/33_shmetro_data.js`）随源码入库；`miniapp/dist`、`miniapp/public`、`android/build`、`android/releases` 不入库。
  4. 金标准 `full1/full4/full16` 的 48 行数值改动照现状入库（与当前源码一致，`golden.js` diffs 为空）。
  5. 合并 `origin/main`（零冲突，只删 `.workbuddy/memory` 两份记录），分 3 批本地提交；未推送。
  6. 用户决定只保留 `上海地铁模拟驾驶.html`（普通版单文件产物，54.0 MB，与 `deploy/index.html` 字节一致），`上海地铁模拟驾驶-可读版.html` 从版本库移除；随后推送 `origin/master`（提交 `f7676be`）。
- 防复发：改 `42_stations.js` 后必须重跑 `node scripts/shmetro-network.js generate`；提交前跑 `npm run check:docs`；截图、探针与缓存一律留在忽略目录。
- 未执行：上传/提审/发布；真机验收。
