# 解决方法与验收清单

本轮追加验证：双版本构建均验证1117段音频；车体回归恢复有效输入并通过原断言。新增浏览器修复专项，覆盖身份恢复、下一帧能耗与结算、重复切线及后期资源；结果见维护记录04。

基线处理：已独立审阅1/4/16号线17站的误差、停站分、相对到达和发车时刻、能耗与速度；新的基线对应明确的外力分解和1/120秒公共模拟链。金标准默认缺失时失败，不再偷偷生成；更新前增加停站数量、0.5m精度和正能耗不变量保护。完整默认回归已通过，三条金标准差异为零，结果见维护记录04。

更新：2026-11-20。与 [教训记录](LESSONS.md) 使用相同编号、状态和日期。步骤与验收条件长期保留，实际完成状态以每项当前进展和维护记录为准。

## L001 明确动力学力与加速度的接口

- 状态：已解决
- 更新：2026-11-20
- 涉及：`parts/58_dynamics.js`、`parts/56_bodies.js`、`parts/72_physics.js`。
- 步骤：分别输出牵引、制动、运行阻力与坡道作用；只对牵引按动拖比分配；确定单质点和多质点各自积分职责，不要只在某处减去重复项而留下其他重复分配。
- 回归：新建组合测试，对 0、+20‰、-20‰，不同车速和牵引/制动指令检查质量加权平均加速度；保留原单测。
- 验收：无重复坡道项，外力总和与列车总质量对应；正常游戏与固定步进的到站表现可解释；经审阅后再决定是否更新金标准。
- 当前进展：已拆分牵引、制动、阻力和坡度分量，按质量归一分配牵引与全车制动；坡度只计一次，能耗使用实际编组质量。平坡/正负20‰、不同质量、牵引/制动的组合守恒单测及车体浏览器回归通过。

## L002 建立显式场景和后期资源销毁

- 状态：已解决
- 更新：2026-11-20
- 涉及：`parts/71_scene.js`、`parts/70_core.js`、材质缓存和列车/车站资源。
- 步骤：列出资源所有权；实现统一场景卸载；对专属 geometry、material、texture、render target 和 Pass 逐类释放；停止旧计时器、监听和音频；共享资产保留或引用计数。
- 回归：同一线路反复进入、运营日切段、换乘和画质切换；分别统计对象资源数，等待资源初始化稳定后比较趋势。
- 验收：旧专属资源确实触发释放，连续多轮后资源数不再线性增长，共享资源不会被提前销毁，画面与音频无回归。
- 当前进展：场景与AI退役显式释放专有几何、材质、纹理、实例和阴影；后期链逐一释放Pass，保留缓存与菜单资源。重复切线geometry624→620→621、texture64→64→64，旧场景清空，旧Bloom与三次画质切换均触发释放；未做真实显卡显存压力测试。

## L003 保存并传递完整任务身份

- 状态：已解决
- 更新：2026-11-20
- 涉及：`parts/62_services.js`、`parts/65_session.js`、`parts/66_session_game.js` 及所有 `buildService()` 调用。
- 步骤：定义包含 routeId、variantId、初始方向及停站方案的任务选择对象；初次进入、下一段、折返、恢复共用解析；保存版本化对象并处理旧存档默认行为。
- 回归：2 号线反向小交路保存恢复仍为广兰路到淞虹路；大站车停站方案不改变；首段反向的运营日后续方向正确交替；旧存档恢复或拒绝时有明确提示。
- 验收：保存前后交路身份、站表、终点、方向和停站方案一致，快照目标索引仍属于同一站表。
- 当前进展：schema 2保存基础交路、变体、初始方向和停站方案，切段/恢复/双向折返沿用身份；坏索引、无效事件及停站方案漂移拒绝加载。反向小交路三次读档及转正向、大站车往返、运营日完整流程通过。schema 1明确迁移标准交路并提示不可恢复的历史身份。

## L004 恢复原始累计能耗与统计状态

- 状态：已解决
- 更新：2026-11-20
- 涉及：`parts/66_session_game.js` 中快照与恢复，`parts/72_physics.js` 的能耗累计。
- 步骤：保存牵引累计和再生累计；由二者派生净能耗；检查其他累计统计是否存在同类遗漏；对旧版只有净能耗的快照定义迁移而非静默归零。
- 回归：运行到非零累计量，保存、重建、恢复并推进一帧，再继续至段结算，核对能耗与评分连续性。
- 验收：读档前后的累计量一致，下一帧仅增加该帧的能耗，不丢失已发生的历史量。
- 当前进展：保存牵引和再生原始累计量，并保留违规、紧急制动、车钩峰值、速度记录、发车位置与限速状态；恢复G.regen后派生净能耗。浏览器120牵引/20回馈/100净能耗在下一帧及段结算连续，旧净能耗迁移测试通过。

## L005 统一控制入口并审阅失败基线

- 状态：已解决
- 更新：2026-11-20
- 涉及：`parts/70_core.js`、`parts/72_physics.js`、`parts/80_ui.js`、`tests/regress_bodies.js`、`tests/golden.js`。
- 步骤：为手柄/挡位定义公共命令，真实键盘、触屏、手柄和调试接口共用；更新测试调用而不是直接写不再生效的字段；独立分析停车漂移，不通过放宽容差掩盖。
- 回归：全牵引确实加速、全制动确实停车，正常帧和固定步进一致；对三个金标准案例逐项解释误差、能耗、速度与到发差异。
- 验收：车体回归在有效输入下通过，所有基线变化有可审阅原因；不能仅因为停车误差变小就直接更新全部基线。
- 当前进展：真实与调试手柄入口统一，真实/调试推进共用最大1/120秒模拟链；停车保持先于位置积分。车体原断言通过，停车漂移0；17站金标准已审阅后更新，数值容差仍为1e-3，完整默认回归通过，三条金标准差异均为零，未放宽数值容差。

## L006 分离原始帧时间和模拟推进时间

- 状态：已解决
- 更新：2026-11-20
- 涉及：`parts/70_core.js` 的 `loop()`、`sampleFrame()` 和 DRS。
- 步骤：保留 rawDt 用于真实性能采样；另行得到受控 simDt 用于模拟；定义切后台后的暂停或追帧策略，不把后台停顿当作持续低性能。
- 回归：模拟 16.7、33.3、60、200 ms 的帧间隔，核对显示 FPS 与 DRS 输入；验证暂停、后台与恢复。
- 验收：200 ms 对应约 5 FPS，而不是 16.7 FPS；物理仍受安全步长约束，性能观测不因物理限幅失真。
- 当前进展：原始rawDt用于帧率，受控dt用于物理；后台不推进，前后台切换重置时钟采样并暂停/恢复报站。200ms对应5FPS且物理仍限60ms的组合测试通过。

## L007 对齐完整离线包与资源同步

- 状态：已解决
- 更新：2026-11-20
- 涉及：`build2.js`、`scripts/package-deploy.js`、`scripts/pack_upma.py` 与部署文档。
- 已实施：README 与部署说明区分单文件代码和完整音频资源包；删除旧重复归档，保留实际音频和完整 ZIP 生成脚本。
- 后续约束：新增或更新音频必须同时更新清单并验证发布目录；发布端仍需检查HTTP路径与缓存，不能用本机junction替代实体资源交付。
- 回归：分别覆盖 junction 和实体目录；源音频更新后目标同步；缺一个音频时发布检查失败；ZIP 根目录与资源路径正确。
- 验收：1117 段资源存在性与播放路径有效，部署包不依赖本机 junction，文档不再声称除 HTML 外零请求。
- 当前进展：既有实体音频目录可靠更新，清单与SHA-256核验同步，错误junction或缺资源导致失败；运行时缺音频保留字幕并提示。实体目录/junction单测、缺音频浏览器回归、双版本构建、发布目录及1120条目ZIP的CRC验证通过；测试ZIP已清理，1117段源音频保留。

## L008 让整理与文档更新成为维护流程

- 状态：规则已落地
- 更新：2026-11-20
- 已实施：四份历史文档归档；213 张截图、两份旧包、中间文件和旧构建器删除；源码、模型、音频、基线和工具记忆保留；构建不再写 `entry.js`；测试环境自动创建截图目录。
- 机制：根 `AGENTS.md` 约束后续助手；工程规范明确责任；内容哈希检查新增、修改和删除；新源码基线要求教训、解决办法及新维护记录同步更新。
- 日常步骤：运行相关单测；更新两份同编号文档及维护记录；执行 `npm run docs:record -- --entry <记录ID>`；执行 `npm run check:docs`；构建与回归后补记实际结果并再次记录。
- 验收：源码变化且未记录时检查失败；只改教训但不改解决方法时拒绝记录；同步更新后通过；相同内容的 CRLF/LF 转换不产生误报；源文件删除可检测。
- 约束：检查只验证内容变化与记录结构，不理解自然语言是否真实；不能绕过检查或只改日期以假装维护。
- 当前进展：14 项维护机制测试通过，已验证拒绝失同步、单边更新文档、复用旧 ID 和源文件删除；上一轮纯整理时双版本与原产物哈希相同；本轮修复已重新构建，构建不再生成 `entry.js`。实际命令、既有失败及未执行项统一记录在 [维护记录](MAINTENANCE.md)。
# L009–L010 本轮新增方案

## L009 Blender构件生成、内联和资源保护

- 状态：已解决
- 更新：2026-11-20
- 实施：`npm run assets:station`调用真实Blender，生成`assets/station-kit/`中的源文件、GLB、Y向上米制网格JSON及SHA-256清单。柱身108、座面864、框架972、吊顶108三角。
- 集成：`32_stationkit.js`缓存四种BufferGeometry；座椅4组由两批实例绘制、地下吊顶40组由一批实例绘制。`42_stations.js`保留原有站台、门位、步行与垂直交通结构，替换地下柱身并添加设施。
- 防复发：`station-assets.js`在每次构建校验源脚本和二进制资产；维护哈希覆盖assets与.blend/.glb；`sharedRenderRoots`保护模型缓存。
- 验收：资产核验、双构建和完整默认浏览器回归通过；地下每站10柱身、4组座面/框架、40吊顶构件，站台截图复核通过，候车椅、结构柱及屏蔽门未移动车站导航锚点。构件缓存纳入共享资源集合，重复构建与全回归通过；源码库含二进制源资产，不可作为临时产物清理。

## L010 AI门控、追踪与显示预算

- 状态：已解决
- 更新：2026-11-20
- 实施：`54_aibody.js`独立门阶段状态机；最短办客与计划发车共同约束，取消提前等待300秒封顶；扣车期间继续办客，关门时扣车重新开门；闭锁1秒且屏蔽门闭合后方可发车。
- 追踪：全距离基于反应与制动距离的保守速度上限；正反向查找前车并采用实际车长。安全余量越界初态触发位移保护，但不把瞬时保护当成真实CBTC模型。
- 性能：公共推进保留120Hz决策与PSD更新，`AiTrain.syncVisual()`将车体更新合并至每次推进一次。直接调用AI update仍默认同步显示，兼容既有测试和调试。
- 参数：`AiTrain`的`opts.operationPolicy`可覆盖模拟时间常量；运行时clock和PSD许可由运行层提供，不允许外部配置绕过。端点/换乘参数与真实上海运营规章区分，详见工程规范第11节。真实PSD动画得到0.999999999999997是浮点端点误差，联动断言使用1e-9，仍严格要求列车门状态、停站和发车顺序。
- 验收：完整单元和默认回归链通过。反向前车净距61.45米、后方玩家/AI不误识别、`go`不快进停站；真实扣车→开门→解除→警示→关门→闭锁→发车时序及PSD联动通过。0.1秒48次决策对应4次车体更新。截图CSS导致的首测空图已修复，最终截图复核通过。full1/full4/full16金标准`diffs`均为空，基线未刷新。

## L011 下车后的候车屏与列车接续必须共用真实调度状态

- 状态：已解决
- 更新：2026-11-20
- 涉及：`parts/73_flow.js`、`parts/74_hud.js`、`parts/43_stationx.js`、`parts/80_ui.js`、`tests/regress_passenger.js`、`tests/regress_passenger_pis.js`。
- 步骤：在进入站台步行态时调用既有接续车调度；筛选同向、未跳停且运行图确实停靠本站的AI车；用AI停车标方向距离更新估时，并纳入本务车占用站台与接管等待；乘客站台PIS明确优先于驾驶目标站并按秒刷新，ETA统一为MM:SS。
- 回归：从可复现的中途站下车，断言立即存在下一车次及正ETA；拦截站台屏绘制数据检查倒计时格式；等待数秒检查ETA递减；继续验证AI接管、接管下一列车及无控制台异常。
- 验收：屏幕候车车次与实际AI对象一致，停站方案不服务本站的列车不参与候选；没有可安排列车时显示“调度中”而不伪造固定班距。此ETA是游戏模拟估算，不代表真实运营承诺。
- 当前进展：立即接续调度、运行图停站筛选、清站等待估时、PIS/HUD MM:SS及“已到站/调度中”均完成。PIS专项先完成场景构建再冻结 rAF，只由公共模拟步进更新 ETA，保留严格递减断言；报站暂停回归改为向应用 window 派发 Escape 事件，避免跨用例页面焦点竞争，同时保留 MP3 pause/resume 断言；完整默认回归最终通过。ETA为模拟估算，不代表真实运营时刻。

## L012 按实际站距调度并原位移交驾驶权

- 状态：已解决
- 更新：2026-11-20
- 实施：按模拟时段在双向布置停站列车，并在两端补车。站外备车等待净空后驶入始发站，停稳开门办客，再按实际站距及门控放行。平峰发车间隔 3–4 站，高峰 1–2 站。候车屏和上车入口绑定同一实体列车。接管保留车号、编组、位置、速度、方向与股道，原车在原处交给 AI。步行和乘车只显示乘客栏。
- 验收：真实两班车在同站停稳开门；车厢内 E/F/X 与站台接管；反向操纵与方向化停、开门、多质点联动；会话存档恢复车号、运行图和方向。按时段验证站数而非秒数，覆盖正反及边界。
- 证据：`npm run test:unit`、`npm run test:passenger-dispatch`、`npm run test:passenger-pis`、`npm run test:golden` 和兼容回归均通过。
- 约束：调度扣车、司机人工操作和峰平切换期间优先保证净空和门控，不能强行移动在途车辆。

## L013 放行屏蔽门闭锁端值、补全乘客时钟与始发待发估时

- 状态：已解决
- 更新：2026-11-22
- 涉及：`parts/42_stations.js`、`parts/43_stationx.js`、`parts/00_head.html`、`parts/72_physics.js`、`parts/73_flow.js`、`parts/74_hud.js`、`tests/regress_operations.js`、`tests/regress_passenger_pis.js`。
- 实施：
  1. `PSDGroup.setOpen(t)` 先钳位 `[0, 1]`，仅当 `0 < t < 1` 且变化小于 `0.0015` 时节流，确保 `t === 0` 和 `t === 1` 端值必达；
  2. `atoCommand()` 仅在 `G.aiTakeover` 时叠加 `aiSafeSpeed` 前车安全包络，常规 ATO 与金标准不受影响；
  3. 步行栏新增 `#wbClock`、3D PIS 底部右侧显示 `当前 HH:MM:SS`，倒计时上方增加 `距到站 (分:秒)` 并在副标显示 `车次 · 约HH:MM到`；
  4. `estimateOriginReleaseWait(ai)` 为待发中的非本站次车计入站距放行等待时间，`showTakeoverPanel()` 修正反方向站位及 `站外待发`/`停站待发`/`折返中` 标签。
- 回归：`test:unit`、`test:operations`、`test:passenger-pis`、`test:passenger-dispatch`、`test:passenger`、`test:golden`、全量 `npm test` 及双版本构建全部通过。
- 验收：`0.016s` 帧步长下 `l2e` 11 列 AI 无锁死且双向（上行 5 列、下行 6 列）正常发车；PIS/步行栏实时显示当前模拟时刻与“距到站”倒计时及预计到达钟点；三条金标准 `diffs: []`。

## L014 统一乘客乘车锚点、隔离旧车广播、补全被乘AI报站与终点折返让位

- 状态：已解决
- 更新：2026-11-22
- 涉及：`parts/70_core.js`、`parts/46_weather.js`、`parts/52_ai.js`、`parts/72_physics.js`、`parts/73_flow.js`、`parts/74_hud.js`、`parts/00_head.html`、`parts/80_ui.js`、`tests/regress_passenger_dispatch.js`。
- 实施：
  1. 在 `70_core.js` 引入 `activeRideTrain()` 与 `activeObserverS()`，驱动 `updateStationCulling()`（放开 `camD` 并按观察者里程及当前所乘车厢同步车站可见性）、光照、阴影、雨雪、人群动画、内饰升级与 `AUDIO.update()`；
  2. 在 `72_physics.js` 按 `activeRideTrain()?.isPlayerStock` 与 `!G.walk?.active` 隔离旧车 PA、门音、活塞风、随机故障与司机 toast，保留 `G.announced[...]` 状态与动力学逻辑零改动；
  3. 在 `73_flow.js` 新增 `updateRiddenAiPa()` 与门音联动（仅在 `state === 'run'`、`v >= 3.5`、`moved >= 16` 且未逼近进站时触发下一站 PA，进站前触发到站 PA，绝不在静止或停站待发时误报），并在 `clampWalk()` 实时同步 `w.station`/`w.direction`，对环线合成终到站下车归一化为 `0`；
  4. 在 `52_ai.js` 采样 `_audioAcc`、`turnback` 完成清零 `carLag`、`aiEntryReady` 跳过 `originQueue`，并在 `dispatchAiAtOrigin` / `originQueue` 为乘客在车 AI 让出折返泊位；
  5. 在 `00_head.html` 与 `74_hud.js` 为乘车态添加 `#hud.riding` 以显示 `#hudPa` 字幕条，并在 `#wbTimer` 如实显示始发待发/关门/停站/车速/折返状态与同步站台 PIS。
- 回归与验收条件：`test:unit`、`test:passenger-dispatch`（含乘车静默、首发时刻速度/位移门槛、跨站 >420 m 不剔除车站及终点折返）、`test:passenger-pis`、`test:ride`、`test:passenger`、`test:pa`、`test:operations`、`test:golden`（三条基线 `diffs: []`）、全量 `npm test` 及双版本构建全部通过。

## L015 统一乘客运营日隔离、门控物理、玩法数值体系与司机室/隧道/人物及 HUD 优化

- 状态：已解决
- 更新：2026-11-23
- 涉及：`parts/00_head.html`、`parts/30_materials.js`、`parts/40_world.js`、`parts/44_crowd.js`、`parts/50_train.js`、`parts/58_dynamics.js`、`parts/65_session.js`、`parts/66_session_game.js`、`parts/70_core.js`、`parts/72_physics.js`、`parts/73_flow.js`、`parts/74_hud.js`、`parts/80_ui.js`、`package.json`、`tests/unit/dynamics.test.js`、`tests/unit/session.test.js`、`tests/regress_quality.js`。
- 实施：
  1. **乘客态运营日、门控与乘梯同步**：`72_physics.js` 与 `66_session_game.js` 仅在驾驶或乘坐本务到站时触发交班结算，站台候车或乘它车不强制打断，并在 `#walkHudBar` 暴露 `#wbEndSession`（「结束运营日」）；`canBoardOrAlightTrain` / `isDoorClosingAtStation` 限定 `opening`/`boarding`（`doorT > 0.45 && v <= 0.15`）放行上下车，`warning`/`closing` 阶段禁用并提示；`enterTrainCar` 与 `stepWalkBoard`（0.32s）平滑步入且满座禁止兜底穿模就座；`walkRideTick` 改用模拟时钟完成乘梯；`takeOverTrain` 同步故障、方向与控制台刷新。
  2. **玩法评分、难度差异与故障机制**：`58_dynamics.js` 与 `65_session.js` 落地 `DIFF_MODIFIERS`（维持 `normal` 与三条金标准严格一致；`hard` `muScale: 0.76`、`brakeTauScale: 1.28`、`easy` `brakeTauScale: 0.78`、`minMu: 0.24`）、`stopPrecisionScore`、`calcSingleRunScore`（全自动 ATO 封顶 78/B）及运营日扣分与透明明细；`aiAutoClearFault()` 清障不赠 `legFaultsFixed`；`KeyL` 手动排故要求车门低速停稳或牵引制动回零，彻底取消修好反扣 6 分；单趟以 `G.runSeed` + `mulberry32` 驱动随机故障并支持 `#resReplaySeed` 同种子重跑；移除 `72_physics.js` 出站播报与 `#hudPa` 重叠的「下一站」吐司并在精简模式下抑制非关键站间提醒。
  3. **司机室三屏、动态客流与场景人物视觉**：`50_train.js` 为 `CabDisplay` 补全独立第 3 块 TCMS 屏幕材质并在构造期预绘制，补齐 `ensureFullInterior(opts = {})` 参数，并新增 `carLoadProfile` 与 `refreshTrainPassengerLoads` 按时段及 `crowd` 大客流刷新客流（避让门区）；`44_crowd.js` 与 `50_train.js` 用 `LatheGeometry` 塑形人体并消除站姿腰胯间隙；`30_materials.js` / `40_world.js` 新增盾构管片纹理、穿孔铝板吊顶并清理模糊黑斑；`00_head.html` 与 `74_hud.js` 优化暗玻璃 HUD、列表底部渐隐裁切与持久化 `#hudMinimalToggle`。
- 回归与验收条件：`test:unit`、`test:quality`、`test:operations`、`test:passenger`、`test:ride`、`test:passenger-pis`、`test:passenger-dispatch`、`test:day`、`test:p4`、`test:golden`（三条基线 `diffs: []`）、`check:assets`、`check:docs`、全量 `npm test` 及普通/可读双版本构建全部通过，且零控制台/页面错误。

## L016 全网 39 线路（含方案 A+B：1/2/3/4/16/浦江线）物理信号音效视效全面重构与性能/回归收敛

- 状态：已解决
- 更新：2026-11-24
- 涉及：`parts/00_head.html`、`parts/05_store.js`、`parts/10_data.js`、`parts/12_network.js`、`parts/20_route.js`、`parts/32_stationkit.js`、`parts/40_world.js`、`parts/42_stations.js`、`parts/47_city_proto.js`、`parts/48_signals.js`、`parts/49_cbtc.js`、`parts/49_interlock.js`、`parts/50_train.js`、`parts/57_timetable.js`、`parts/58_dynamics.js`、`parts/59_audio_synth.js`、`parts/60_audio.js`、`parts/65_session.js`、`parts/66_session_game.js`、`parts/70_core.js`、`parts/71_scene.js`、`parts/72_physics.js`、`parts/73_flow.js`、`parts/74_hud.js`、`parts/75_view.js`、`parts/76_ats.js`、`parts/80_ui.js`、`build2.js`、`scripts/build-station-kit.py`、`scripts/station-assets.js`、`scripts/typecheck.js`、`package.json`、`tests/unit/audio.test.js`、`tests/unit/fuzz.test.js`、`tests/golden.json`。
- 实施：
  1. **架构、线网与连续 CBTC 信号（Phase 0–3）**：落地 `05_store.js` v2 状态契约与 `build2.js` ES 隔离构建；重构 39 线路 WGS-84 GIS 缓和曲线与越行线、7 类编组动力包、GoA4 自动驾驶前端视角、`49_cbtc.js` 连续 ATP 包络、`InstancedMesh` 信号机、`76_ats.js` 渡线/越行联锁及 `±0.50m/±0.30m` 车门联锁。
  2. **驾驶台交互、TCMS 与双轨运营（Phase 4）**：完善 3D 可点击驾驶台、4 页签 TCMS、多步故障隔离、双轨计分、值乘/沙盒分离与跨线换乘；修复 `72_physics.js` `toggleATO` `manual_master` 锁定及 `73_flow.js` `alightPassengerTrain`/`clampWalk` 边界空引用。
  3. **多谱声学与 3 级离线 PA（Phase 5）**：新建 `59_audio_synth.js`（字面量 `module.exports` 导出）并重写 `60_audio.js`，实现 5 种 VVVF PWM 调频、转向架 4 拍轨缝、R<400m 轮缘啸叫、会车多普勒与 `pa_audio/` MP3 → 门铃+双语 `speechSynthesis` → UI `#paMountBtn` 目录挂载三级播报，并在无 `speechSpec` 回退终态时按 `fromMp3Error` 保留 `'mp3-error'` 状态（满足 `regress_repairs.js` 缺音频门禁）。
  4. **Blender 套件、地标桥梁与 Draw Call 深度合批（Phase 6）**：Blender 5.1.1 生成 8 部件 `1300` 三角面车站套件，新增 6 类结构模板、12 座地标主题、4 座黄浦江跨江大桥（杨浦/南浦/卢浦/徐浦）、双光束头灯及制动盘热辉光；结合 `70_core.js` AI 远距剔除、`42_stations.js` 去 `zHalf` 与静态非命名 `InstancedMesh` 合批、`40_world.js`/`47_city_proto.js`/`70_core.js` 网格与远裁面调优，使 L1/L4/L16 稳态 Draw Calls 收敛至 194–200 / 247–248 / 245。
  5. **Fuzz/Soak 压测与黄金基线审校（Phase 7）**：新增 6 场景 3120 tick `tests/unit/fuzz.test.js` 与 5 轮跨线切换 WebGL Soak 验证（几何体/纹理零泄漏）；审校确认 `tests/golden.js`（1/4/16 号线）差异源自 Phase 1–3 GIS 里程、编组动力学与 CBTC 曲率标定，全站 100 分停车（`maxErr <= 0.0646m`）且零错误后执行 `--update` 并复跑 `diffs: []`。
- 回归与验收条件：完成 `npm run check:assets`、`npm run build`、`npm run build:readable`、`npm test`、Phase 3–7 端到端回归及维护基线最终校验（`docs:record` + `check:docs`），全部实测结果回填至 `docs/MAINTENANCE.md`。

## L017 视觉渲染、Blender 套件扩展、物理调度回归收敛与长跑压测完成

- 状态：已解决
- 更新：2026-11-24
- 涉及：`shanghai-metro/parts/00_head.html`、`05_store.js`、`30_materials.js`、`32_stationkit.js`、`40_world.js`、`42_stations.js`、`50_train.js`、`52_ai.js`、`57_timetable.js`、`60_audio.js`、`66_session_game.js`、`67_onboard.js`、`70_core.js`、`71_scene.js`、`72_physics.js`、`73_flow.js`、`74_hud.js`、`75_view.js`、`80_ui.js`、`shanghai-metro/scripts/build-station-kit.py`、`audio-assets.js`、`shanghai-metro/package.json`、`shanghai-metro/tests/unit/fuzz_timestep.test.js`、`tests/perf_gpu_soak.js`、`tests/regress_rain.js`、`tests/regress_transfer.js`、`tests/regress_passenger.js`。
- 实施：
  1. **3D 天空、驾驶室、照明与磁浮/地标建筑**：将 `30_materials.js` 天空球半径由 `4200` 调为 `2200` 纳入 `far=2900` 视锥并新增 `contrastInk` 对比度计算；重构 `50_train.js` `podGroup` 仪表台倾角、收低防眩遮光罩、水平贴台停放 `wipers`/`noseWipers`、扩大前窗开孔、将 GoA4 `eyePos` 前移且按 `halfL` 约束前室座椅/乘客 `z1`，移除 `syncCabControls` 对 `headSpot` 的 `720/1180` 覆写并将鼻锥/外罩纳入 `noseCabMasks`（驾驶位隐藏）；`70_core.js` 增加 `inTunnel`/`_portalFlash` 自动曝光并下调站台/隧道点光源及头灯至物理衰减，配合 `40_world.js` 磁浮 `MAT.maglevGuide` 消光导向条与 `75_view.js` 追尾机位及 `80_ui.js` `advance()` 同步 `updateCamera` 彻底消除白曝、三角形眩光、雨棚遮挡与窄缝视角。
  2. **UI 对比度与信息架构修复**：修正 `00_head.html`、`67_onboard.js`、`74_hud.js` 与 `80_ui.js` 中的深红/深蓝对比度变量、选路列表 Chrome 滚动条、动态车型定员与最高限速文案、简报弹窗防底部裁切、非阻塞顶部引导卡片、磁浮 `440 km/h` 动态刻度表盘、`.keys-hint` 护眼衬底、`.tt-row` 自动滚动高亮与吐司去重，移除 `.door-ind .ic` 关闭态 `0.2s` 过渡避免 `#hudDoorR` 残留红色渐变，并将 `80_ui.js` `#brStops` 恢复为 `(eff.def.stopPlan ? eff.def.stopPlan.length - 1 : (st.length - 1 + (eff.def.loop ? 1 : 0))) + ' 站'` 以严格匹配 `停站区间` 标签与 `regress_pa.js` 契约。
  3. **资产、物理回归与压测收敛**：在 `build-station-kit.py` + `32_stationkit.js` 中用 Blender 5.1.1 生成并实例化 `psd_half_post`/`rigid_catenary`/`gantry_arm`/`tvm_kiosk`（全 12 件套通过三角面与资产校验）；在 `42_stations.js` 补全 `一大会址·黄陂南路`（红砖石库门墙柱）、`上海科技馆`、`汉中路`、`豫园` 地标主题；修复 `49_cbtc.js` 反向进站 `computeAtpEnvelope` 站端靶点扣除 `trainLen`（附 `cbtc.test.js` 单测）、`54_aibody.js` 为带 `LIM` 线路叠加 `tailClearStaticLimit`、`52_ai.js` 新增 `aiEstimateLegTime` 直接采样 `route.LIM` 与 `tailClearStaticLimit` 计算 AI 运行图时分（同时使 4 号线弯道 AI 全部收敛至 `<= 6 s` 并维持 `golden.js` 三线 `diffs: []`）、`72_physics.js` `atoCommand` 限定 `path.vmax <= 120` 才调用常加速度 `ttSolveCruiseFrom` 消除 430 km/h 磁浮误降速延误；同时保留 `57_timetable.js` 高速段 `ttEstimateRun`、`52_ai.js` 始发出清运行图平移、`60_audio.js` `whineGain` 别名、`66_session_game.js` 慢速限速保留、`72_physics.js` NRM `atpWarn` 解除、`73_flow.js` 换乘枢纽自动弹面板、`audio-assets.js` Windows 盘符大小写校验；新增 `tests/unit/fuzz_timestep.test.js` 与 `tests/perf_gpu_soak.js` 并接入 `package.json`。
- 回归与验收条件：经 `capture_verified.js`（9 场景截图）视觉终审确认 0 严重/0 重要/0 中等视觉缺陷；执行 `check:docs`、`check:assets`、`typecheck`、`test:unit`、`npm run build`、`npm run build:readable`、全量 `npm test`、专项浏览器回归与 `GPU_HW=1 node tests/perf_gpu_soak.js`，并将真实测量值回填 `docs/MAINTENANCE.md` 后复核 `docs:record` 与 `check:docs`。

## L018 屏蔽门高度结构重塑、站台净空修正、站端声屏障避让与司机室视角及屏幕可视性优化

- 状态：已解决
- 更新：2026-11-25
- 涉及：`shanghai-metro/parts/40_world.js`、`shanghai-metro/parts/42_stations.js`、`shanghai-metro/parts/32_stationkit.js`、`shanghai-metro/parts/43_stationx.js`、`shanghai-metro/parts/50_train.js`、`shanghai-metro/parts/75_view.js`。
- 实施：
  1. **屏蔽门高度、结构分流与门洞净空修复（`42_stations.js`、`32_stationkit.js`）**：
     - 半高安全门总高调为 `1.48 m`（低于 `1.55–1.72 m` 站立乘客头顶），取消跨越门洞的连续上横梁、圆润扶手与外挂驱动顶箱，仅在固定玻璃段顶部设置横梁/不锈钢扶手/线路色条，令滑动门洞上方 100% 敞空，并将放大后的状态灯座紧贴右侧固定门柱顶端。
     - 全高屏蔽门统一净高 `2.00 m`（与列车门顶 `3.06 m` 齐平），移除与门楣标志冲突的外挂方盒，按竖向严格分离线路色带（`+0.13 m`）、导向灯箱（`+0.35/+0.42 m`）与顶沿放大状态指示灯（`+headH+0.062 m`），地下站门楣上方以透明玻璃气窗+纤细竖挺替代厚重深灰混凝土墙。
     - 修复 `PSDGroup` 立柱仅生成于门洞两侧门框与固定玻璃段内部（彻底清除站立在开门洞正中的误插立柱）；修复 `setOpen` 门扇四边外框全宽按 `leafW` 缩放。
     - 为宽体车型（`carW > 3.0`，如 `3.7 m` 磁浮与 `3.3 m` 市域动车）按 `extraHalfW` 自动调整岛式/侧式站台板、`PSDGroup`、`plat_curb`、候车标线与停车标 X 坐标，确保 `0.16 m` 安全间隙无穿模。
  2. **地面长编组车站声屏障避让（`40_world.js`）**：
     - 将 `buildAtGradeCorridors` 的车站排除半长由硬编码 `76 m` 改为 `Math.max(route.platHalf || PLATFORM_HALF, (s.platformLen || 0) * 0.5) + 6`，彻底消除 1 号线莘庄/外环路/莲花路/锦江乐园与 2 号线浦东机场等 8 节编组地面站（`platHalf = 96 m`）站头与站尾 20 m 区间内暗色声屏障及路基边墙切入遮挡屏蔽门的问题。
  3. **高架柱帽与吊挂导向/PIDS 净空去重（`42_stations.js`、`43_stationx.js`）**：
     - 高架站 `column_cap` 恢复至柱顶 `H - 0.22`，柱身 `pt + 2.15` 改用纤细色环 `colRing`；抬升站名牌（高架 `4.22`）、线路图（`4.08/3.92`）、导向牌（`4.05/3.92` 并移至 `z=±36`）及 PIDS（`3.86/3.74` 保持 `z=±16`），使所有吊挂件底缘距站台面 `>= 2.27 m` 且 Z 向互不碰撞。
  4. **司机室眼位、双侧窗、GoA4 低剖面护栏与自由转头限位（`50_train.js`、`75_view.js`）**：
     - 传统司机室 `eyePos` 后移至 `(-0.38 * wScale, 2.32, 8.54 + dz)`，GoA4 设为 `(0, 2.34, 8.96 + dz)`（避开首排乘客与 SH15 外壳），同步将 `podGroup` 微抬至 `y=1.92`、倾角调为 `0.38 rad` 面向眼位；传统司机室左右双侧（`±hw`）均开设对齐外车窗的透明侧窗并将对讲机移至实墙段 `z=8.15+dz`；GoA4 前防倾扶手降为齐台面 `y=1.74` 低剖面结构消除低头遮挡；`75_view.js` 放宽司机室视角转动至 `yaw∈[-1.65, 1.65]`、`pitch∈[-0.95, 0.45]`。
- 回归与验收条件：通过多车型/多站型及 8 节编组地面站首尾端头无遮挡截图子代理终审（0 缺陷）；执行 `typecheck`、`check:assets`、普通版与可读版双构建、受影响回归与全量 `npm test` 并回填 `docs/MAINTENANCE.md` 后完成 `docs:record` 与 `check:docs` 验收。

## L019 全面修复 UI/移动端叠层、评分与硬核地下手感、3D 基础道床/避雨/乘客比例及单测与文档工程卫生

- 状态：已解决
- 更新：2026-11-25
- 涉及：`shanghai-metro/parts/00_head.html`、`30_materials.js`、`40_world.js`、`42_stations.js`、`44_crowd.js`、`46_weather.js`、`50_train.js`、`58_dynamics.js`、`65_session.js`、`66_session_game.js`、`67_onboard.js`、`72_physics.js`、`73_flow.js`、`76_ats.js`、`shanghai-metro/scripts/run-unit-tests.js`、`shanghai-metro/package.json`、`shanghai-metro/tests/unit/dynamics.test.js`、`shanghai-metro/tests/unit/session.test.js`、`docs/MAINTENANCE.md`、`README.md`。
- 实施：
  1. **UI/UX 与移动端横屏布局（`00_head.html`、`67_onboard.js`、`73_flow.js`、`76_ats.js`）**：
     - 沙盒模式与步行态自动禁止/关闭 `#onboard` 引导；引导文案按 GoA4、ATO、触控与当前难度停站容差动态生成；移除 `#onboard .modal` 行内宽度，使桌面端（`420px`）与 `844×390` 触控端（`330px`）均与左右 HUD/ATS 零重叠。
     - `body.touch-mode` 隐藏重复 `#atoBtn`，将 `#atsBtn` 移至右上角时钟左侧（`top: 8px; right: 132px`），左卡片单行截断长站名并收起次要行；`#results .modal` 改用 flex 布局固定底部操作栏，彻底消除按钮覆盖站间明细表。
     - `ATS.draw()` 改为 `-0.62 rad` 斜排站名与稠密步进避让，按股道 X 排序做三层错行车次标签与起点左侧留白，杜绝 28 站长线挤字与起点叠字。
  2. **玩法评分统一、反向曲线与硬核地下手感（`58_dynamics.js`、`65_session.js`、`66_session_game.js`、`72_physics.js`、`73_flow.js`）**：
     - 统一 `gradeFromScore(score)`（`S>=94 / A>=85 / B>=74 / C>=60`）与 `ruleSummary` 并在单趟/运营日结算展示单耗 `kWh/km` 与参考基准；运营日扣分改为 `Math.min(45, Math.max(penalties / n, penalties * 0.5))` 防长运营日稀释，越站折算 `12 m` 误差并按 `missedStops * 18` 扣减满意度；高速能耗改为 `<=120 / >120` 分段公式修正 `430 km/h` 磁浮基准（`15.3 kWh/km`）。
     - `drawSpeedChart()` 扫描 `[sMin, sMax]` 支持反向递减里程曲线并在数据不足时提示“暂无足够速度采样”，`finishService()` 补推终态采样点。
     - `72_physics.js` 为硬核难度地下铁轨加入 `0.80` 黏着与 `0.90` 握力系数（`easy/normal` 与磁浮维持原标定基线，`golden.js` 零漂移），并将 385 行 `physics(dt)` 重构拆分为 `stepPhysicsAtp`、`stepPhysicsMotion`、`stepPhysicsStationAndPa`、`stepPhysicsDoorsAndDriveHud` 四个高内聚子函数。
  3. **3D 基础观感打磨（`40_world.js`、`42_stations.js`、`44_crowd.js`、`46_weather.js`、`30_materials.js`、`50_train.js`）**：
     - `buildTrack` 按 `y < -1.7 || y > 3.2` 分段挤出地下/高架混凝土整体道床（含中排水沟与随曲线超高倾斜的双排承轨台），地面有砟道床顶面抬至 `-0.27` 埋置轨枕 6 cm 消除悬空。
     - `updateWeather` 对露天站台雨棚投影盒与隧道口实施逐粒子剔除，并按车速叠加斜向雨丝；重绘 `texRainGlass()` 与 `updateRainDrops()` 取消加亮雪球圆点，改为透明竖椭水珠与细水痕。
     - 为站台与车厢乘客补充颈部造型，站台手臂内收至 `0.212 m` 贴合肩线，车厢坐姿乘客大腿抬至 `yF+0.555`（底面 `0.491 > 0.4875` 座垫顶面）且小腿前移出座垫前缘 6.5 cm 实现零穿模；停车标改用双面正向 `FrontSide` 贴图加金属背板消除背面镜像字。
  4. **单测汇总、文档与仓库检查点（`scripts/run-unit-tests.js`、`package.json`、`tests/unit/*.test.js`、`docs/MAINTENANCE.md`、`README.md`）**：
     - 新增 `scripts/run-unit-tests.js` 顺序执行 17 组单测并输出单行汇总表（失败时打印完整详情）；补充 `dynamics.test.js` 与 `session.test.js` 专项断言；校正 `docs/MAINTENANCE.md` 中 `MAINT-20261120-13/-14` 顺序，更新 `README.md` 构建大小与 CBTC ATP 说明，并在全量验证通过后建立本地 Git 检查点提交。
- 回归与验收条件：9 场景无遮挡视觉截图经子代理全审 9/9 PASS；执行 `check:docs`、`check:assets`、`typecheck`、`test:unit`、普通版与可读版双构建、全量 `npm test` 及受影响专项回归（`test:p4`、`regress_rain`、`test:day`、`test:ride`、`test:passenger`、`regress_psd`）全部通过，回填真实结果至 `docs/MAINTENANCE.md` 并复核 `docs:record` 与 `check:docs`。

## L020 根治站台乘客穿模、换乘走廊侵占轨行区及乘客/步行上轨问题

- 状态：已解决
- 更新：2026-11-25
- 涉及：`shanghai-metro/parts/42_stations.js`、`43_stationx.js`、`44_crowd.js`、`70_core.js`、`73_flow.js`、`shanghai-metro/tests/unit/crowd.test.js`、`shanghai-metro/scripts/run-unit-tests.js`。
- 实施：
  1. **换乘通道建筑退离双正线限界（`43_stationx.js`、`42_stations.js`）**：
     - 新增 `buildOuterTransferPassage` 专供侧式/双岛换乘站沿 `-outerCx`（`-9.32 m`）站台端头外侧延伸，彻底清空双正线区间（`x∈[-7.4,+7.4]`）内的一切换乘建筑。
     - 岛式站换乘长廊收敛至 `W<=6.4 m`、大厅收敛至 `W2<=7.4 m`（严格小于 `±4.22 m` 列车包络），侧向 `E`/`W` 换乘门改为 `0.32 m` 浅进深内嵌门龛不再横穿钢轨，大厅中央导向立柱改按 `pz = zM + 5.6` 动态定位适配 4/6/8 节编组。
  2. **统一站台障碍物清单与垃圾桶防夹缝微调（`42_stations.js`）**：
     - 将垃圾桶由 `z=±33` 移至 `z=±31.5` 避开 `z=±34` 立柱底座 20 cm 夹缝；汇总圆形电梯、扶梯/楼梯井、立柱、排椅、垃圾桶、紧急柱、`gantry_arm` 立柱及换乘分流护栏/中柱生成 `obstacles` 共享给 `StationCrowd` 与 `clampWalk`。
  3. **拓扑感知防上轨客流与四轮侧向避障（`44_crowd.js`、`70_core.js`）**：
     - 导出 `StationCrowd` 及纯函数 `crowdWalkableXBounds` / `crowdPointHitsObstacle` / `crowdResolvePoint`（4 轮侧向优先推离 + 每帧可行走区硬约束 + 宽体站台适配）；侧式站换乘/离站客流严格锁定在 `-X` 站台与外侧换乘廊并沿中线两侧净空步行道（`±0.86 m`）行进；`70_core.js` 传入真实开门侧 `activeSide`，上下客仅在开门同侧进行，`gone` 结束立即 `zeroInstance` 清零矩阵。
  4. **步行防瞬移落轨与单测固化（`73_flow.js`、`tests/unit/crowd.test.js`、`scripts/run-unit-tests.js`）**：
     - `enterWalk` 与 `clampWalk` 共享车站 `platHalfW`/`sidePsdX`/`outerCx`/`trPass`/`obstacles`，侧式站仅允许从 `-X` 站台步入 `-X` 外侧换乘廊并防穿电梯/立柱/座椅；新增 `tests/unit/crowd.test.js` 15 项边界与避障单测接入 18 套件汇总运行器。
- 回归与验收条件：42 站 1,374 名活跃乘客动态乘降/换乘全量坐标审计 `onTrack: 0`、`hitObs: 0`；5 场景无遮挡视觉截图经子代理全审 5/5 PASS；执行 `typecheck`、18 组单元测试、普通版与可读版双构建、全量 `npm test` 及 `regress_transfer`/`regress_walk`/`regress_ride`/`regress_passenger`/`regress_psd` 全部通过并回填 `docs/MAINTENANCE.md` 后完成 `docs:record` 与 `check:docs`。
