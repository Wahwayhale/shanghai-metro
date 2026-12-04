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
- 更新：2026-11-30
- 涉及：`build2.js`、`scripts/package-deploy.js`、`scripts/pack_upma.py` 与部署文档。
- 已实施：README 与部署说明区分单文件代码和完整音频资源包；删除旧重复归档，保留实际音频和完整 ZIP 生成脚本。
- 后续约束：新增或更新音频必须同时更新清单并验证发布目录；发布端仍需检查HTTP路径与缓存，不能用本机junction替代实体资源交付。
- 回归：分别覆盖 junction 和实体目录；源音频更新后目标同步；缺一个音频时发布检查失败；ZIP 根目录与资源路径正确。
- 验收：1117 段资源存在性与播放路径有效，部署包不依赖本机 junction，文档不再声称除 HTML 外零请求。
- 当前进展：既有实体音频目录可靠更新，清单与SHA-256核验同步，错误junction或缺资源导致失败；运行时缺音频保留字幕并提示。实体目录/junction单测、缺音频浏览器回归、双版本构建、发布目录及1120条目ZIP的CRC验证通过；测试ZIP已清理，1117段源音频保留。
- 2026-11-30普通版HTML打包复核（MAINT-20261130-34）：按当前PA_DATA去重清单交付1123段原声，禁止使用会生成可读版的旧package:deploy/package:upma。HTML、相对音频路径和ZIP实体字节须共同验收；本轮未改游戏业务源码；两端正式构建均通过，ZIP共1125条目（HTML、说明及1123段原声），完整CRC与全部解压文件SHA通过。从该ZIP解压的file://入口确认21线路/39交路、二级选择、驾驶渲染及1/11/16线原声实际加载和播放推进，无控制台/请求错误或外链请求；这不代表全部1123段逐段听音或真实iOS验收，既有crossover/golden协议超时仍保留。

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
- 更新：2026-12-04
- 实施：按模拟时段在双向布置停站列车，并在两端补车。站外备车等待净空后驶入始发站，停稳开门办客，再按实际站距及门控放行。平峰发车间隔 3–4 站，高峰 1–2 站。候车屏和上车入口绑定同一实体列车。接管保留车号、编组、位置、速度、方向与股道，原车在原处交给 AI。步行和乘车只显示乘客栏。
- 验收：真实两班车在同站停稳开门；车厢内 E/F/X 与站台接管；反向操纵与方向化停、开门、多质点联动；会话存档恢复车号、运行图和方向。按时段验证站数而非秒数，覆盖正反及边界。
- 证据：`npm run test:unit`、`npm run test:passenger-dispatch`、`npm run test:passenger-pis`、`npm run test:golden` 和兼容回归均通过。
- 约束：调度扣车、司机人工操作和峰平切换期间优先保证净空和门控，不能强行移动在途车辆。
- 回归修复（2026-12-04）：`73_flow.js` `takeOverTrain` 在 `const selected = ai.train` 之后、`ai.dead = true` 之前调用 `ai.syncVisual(true)`，让被接管列车的车体与车门镜像在移交瞬间按可见补刷路径同步一次；`tests/regress_passenger_dispatch.js` 的 `remember()` 在记录接管前基准前同样调用 `ai.syncVisual(true)`。未改其它断言、容差或 `tests/golden/`。
- 回归修复验收（2026-12-04）：`node tests/regress_passenger_dispatch.js` 退出 0（`onboardTakeover` / `platformTakeover` / `reverseTakeover` 均通过，`errors: []`）；`node tests/regress_passenger.js` 退出 0；`node tests/regress_operations.js` 退出 0；`node scripts/run-unit-tests.js --no-maintenance` 46/46 套件 16275 断言 0 失败；`npm run typecheck` 240 文件 0 错误；最终双端构建后完整默认链 `npm test` 退出 0（46/46 单元 16275 断言、全部默认浏览器回归、`full1/full4/full16` 金标准 `diffs: []`）。
- 回归修复未解决项：`tests/regress_ride.js` 仍失败（`carHasSeatedPassengers`、`seated`），根因是 full1 使用 RTM 车壳时可视 `seatSpots` 为空，测试仍按通用车壳断言，与 L065 的逻辑载荷守卫不是同一问题；未在本轮修改。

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

## L021 游戏接入小黑盒工坊小程序（同步打包 + 宿主约束适配）

- 状态：已解决
- 更新：2026-11-25
- 涉及：新增 `miniapp/`（`package.json`、`vite.config.js`、`scripts/sync-parts.mjs`、`scripts/gen-assets.mjs`、`scripts/strip-gate.mjs`、`scripts/smoke.cjs`、`src/main.js`、`assets/icon.png`、`assets/cover.png`）；`shanghai-metro/parts/`、`build2.js` 未改动。
- 实施：
  1. **同源同步打包（`miniapp/scripts/sync-parts.mjs`）**：按文件名顺序读取 `shanghai-metro/parts/*.js`，抽出全部 `import` 提到模块顶部，复刻 `build2.js` 的模块判定与 `__partDefine/__partRequire` 伪注册表（`module.exports` 符号提升为顶层 `const`，共 126 个），把 `require(` 改写为 `__partRequire(`；注入经 `station-assets.readStationKit` 哈希校验的 `STATION_KIT_DATA`，并补 `FXAAShader` 显式导入；由 `00_head.html` 生成入口页并剥离 `rel="icon"`（SDK 的 HTML 策略禁止该写法，且报错信息会伪装成缺 index.html）。
  2. **SDK 接入（`miniapp/src/main.js`、`package.json`）**：`@heybox/hb-sdk` 置于 `dependencies`，`heybox` 声明 `name/desc/category: game/icon/coverImages/platforms: [windows, macos]/permissions.storage/window 1280×800`；入口先 `import './parts.bundle.js'` 再握手，暴露 `window.__HB_SDK__` 供调试台检查。
  3. **资源与合规**：`scripts/gen-assets.mjs` 用 `node:zlib` 生成 200×200 图标与 1280×720 封面（替换模板占位图）；`vite.config.js` 只注册 `miniappManifest()` 并保持 `base: './'`。
- 验收条件与结果：`npm run sync && npx hb-sdk build` 产出 `dist/`（index.html + assets + `_hb/basic-info` + manifest.json，待上传 4 个文件 2.1 MiB）；剥离 runtime gate 后在 Edge/SwiftShader 直开 `dist` 冒烟：菜单 39 条交路渲染正常、点击开始值乘进入司机室 HUD 与引导，`pageerror` 为空；唯一 404 为浏览器自带 `favicon.ico`。
- 剩余/边界：`pa_audio` 共 1117 段约 353.65 MiB，远超工坊 100 MB 上传上限，未随包发布，运行期按既有逻辑回落离线门音 + TTS 双语报站；真机与客户端验收、`hb-sdk login`/`remote bind` 需开发者账号执行；仅声明 windows/macos，移动端未适配未验收（移动端横竖屏与触控适配见 L022）。

## L022 手机端横竖屏响应式适配、全链路触控补齐与小黑盒原生横屏接入

- 状态：已解决
- 更新：2026-11-25
- 涉及：`shanghai-metro/parts/00_head.html`、`70_core.js`、`74_hud.js`、`75_view.js`、`76_ats.js`、`80_ui.js`、`shanghai-metro/package.json`、`shanghai-metro/tests/regress_mobile.js`、`shanghai-metro/tests/README.md`、`miniapp/src/main.js`、`miniapp/package.json`。
- 实施：
  1. **安全区与横竖屏全页面排版（`00_head.html`、`70_core.js`、`75_view.js`、`76_ats.js`）**：
     - 升级 `<meta name="viewport">`（禁用误触双指缩放并保留 `viewport-fit=cover`），使用 `100dvh`、`overscroll-behavior: none` 与统一 `--safe-top/right/bottom/left`（合并 `env(safe-area-inset-*)` 与小黑盒 `--hb-safe-*`）。
     - 手机横屏（`max-height: 520px && min-width: 540px`）主菜单改为左品牌+右选线双栏、底部单行可横向滑动（带右渐隐）设置条与首屏常驻「开始值乘」按钮；手机竖屏主菜单采用纵向暗幕与换行车型标签消除横向溢出。
     - 修复 `#touch` 缺失 `pointer-events: auto` 的穿透缺陷；以显式 `.hud-compact-hide` 替代错误的 `.hud-sub:nth-of-type(n+3)` 恢复横屏 `目标距离 MA` 与 `门安全回路` 显示；移除 `.touch-tools button`、`.touch-card`、`#ats` 上多余的 `backdrop-filter` 消除 WebGL 叠层丢绘制；修复 ATS 抽屉横屏整栏可滚、`.ats-sub` 防压扁、`.ats-mid > span` / `.ats-tag` 行内徽章与画布图例 `y=16` 防叠；优化简报（触屏指引 + 底部渐隐滚动提示）、暂停、结算、换乘/接管面板的横竖屏防裁切布局。
     - 竖屏非阻塞「横屏驾驶视野更佳」提示条 `#orientHint` 置顶于独立安全带（经 `body.orient-hint-on` 下移 `#menu`/`.hud-top`/`.hud-left` 保证零遮挡），并支持一键关闭与旋转后自动隐藏；竖屏驾驶/步行/外部视角自动按纵横比补偿竖向 FOV（`<= +20°`，横屏零变化）。
  2. **全链路移动端触控与性能保护（`00_head.html`、`70_core.js`、`74_hud.js`、`75_view.js`、`80_ui.js`）**：
     - 底部触控手柄新增 `−` / `+` 精确级位步进按钮、即时级位 `#tNotch`、CBTC 徽标 `#tCbtc` 与红色 `#tEb.eb`（停稳后显示「缓解」），并与线路主题色 `--line` 联动。
     - 新增顶部快捷工具栏 `#touchTools`（视角/下车/ATS/横屏/暂停，步行态保留 ATS/横屏/暂停）与按需浮现的情境操作胶囊 `#touchCtx`（处置故障/授权退行/指差确认/控车模式/回正视角）。
     - 新增步行/乘车态虚拟模拟摇杆 `#touchWalkPad`（动态 `maxR` 行程、就座自动隐藏、暂停/失焦回零），单行紧凑横屏 `#walkHudBar`，并支持直接点击 `#hudAction` 触发设施/换乘交互；`<canvas>` 升级 `pointerId` 多指追踪与环绕视角双指捏合缩放，补充 `orientationchange` / `visualViewport` 尺寸重同步与触屏音频上下文恢复。
     - 移动端无存档时默认 `quality: 'medium'` 且非高画质下 `pixelRatioForBudget` 限幅 `<= 2× DPR`，保护手机 GPU 帧率与发热。
  3. **小黑盒小程序原生横屏与双端切换（`miniapp/src/main.js`、`miniapp/package.json`、`75_view.js`）**：
     - `miniapp/src/main.js` 接入 `environment.getInfo()`、`viewport.setNavigationBarStyle({ foregroundStyle: 'light' })`、`viewport.getWindowInfo()`、`viewport_change`、`display_change`、`hide/show` 生命周期，并在移动端宿主（`android`/`ios`/`ohos`）自动启用触控模式与调用 `viewport.setDisplay({ orientation: 'landscape', fullscreen: true })`（退出时传 `{ orientation: 'portrait', fullscreen: false }`，且按官方 `1.0.0` 迁移预告做好 `try/catch` 与 `{ supported: false }` / `undefined` 双向兼容）；通过 `window.__METRO_HOST_DISPLAY__` 供游戏内「横屏/竖屏」按钮调用，独立移动浏览器则回落 Fullscreen + `screen.orientation.lock('landscape')` 及手动旋转提示。
     - 更新 `miniapp/package.json` `heybox.platforms` 为 `["android", "ios", "ohos", "windows", "macos"]`。
- 回归与验收条件：新增 `shanghai-metro/tests/regress_mobile.js`（`npm run test:mobile`）覆盖 `844×390`、`667×375`、`390×844` 含安全区模拟的命中、零重叠、级位步进、ATS、暂停、摇杆步行、竖屏 FOV 与宿主桥验证，9 场景无遮挡移动端截图经视觉子代理全部复核 PASS；执行 `typecheck`、18 组单元测试、普通版与可读版双构建、`miniapp` 构建与移动端冒烟、全量 `npm test` 及 `regress_p4` / `regress_mobile` / `regress_walk` 全部通过并回填 `docs/MAINTENANCE.md`，完成 `docs:record` 与 `check:docs`。
- 剩余/边界：无头浏览器仿真不能替代小黑盒 Android/iOS/OHOS 真机客户端验收；正式提审移动端前仍需通过 `hb-sdk dev` 扫码完成真机横屏旋转、刘海安全区、WebGL 帧率与宿主退出全屏按钮实机核验。

## L023 移动端原生 MSAA 直出与清晰度/帧率优化 + 小黑盒赞赏码接入

- 状态：已解决
- 更新：2026-11-25
- 涉及：`shanghai-metro/parts/00_head.html`、`30_materials.js`、`40_world.js`、`47_city_proto.js`、`50_train.js`、`70_core.js`、`71_scene.js`、`75_view.js`、`80_ui.js`、`shanghai-metro/tests/regress_mobile.js`、`miniapp/src/main.js`。
- 实施：
  1. **移动端原生 MSAA 直出与 Early-Z 恢复（`70_core.js`、`71_scene.js`、`75_view.js`、`80_ui.js`）**：
     - 新增 `detectMobileGpu()`（依次判定宿主 `isMobileHost`、移动 UA、`(pointer: coarse)` 及 `hasTouch && maxDim < 980 && minDim < 540`，同步复用于 `75_view.js` `bindTouch()` 与 `80_ui.js` `loadSettings()` 避免触屏 Windows 笔记本 `1280×720` 误判为手机）、`IS_MOBILE_GPU`、`usePostComposer()`（移动端仅 `high` 档启用后期，桌面保持 `!== 'low'`）与 `viewportSize()`（读取 `<canvas>` 实际 CSS 尺寸防旋转拉伸糊屏）。
     - 移动端创建 `WebGLRenderer` 时改为 `antialias: true, logarithmicDepthBuffer: false`（恢复 TBDR 硬件 Early-Z/HSR，消除 14-pass `HalfFloat` `EffectComposer`/`Bloom`/`FXAA` 带宽瓶颈与文字发糊），相机收敛为 `near=0.22, far=1600`，阴影改用 `PCFShadowMap` 且移动端 `medium` 采用 `512×512` / `±38 m` 视锥（桌面 `1024² PCFSoftShadowMap` 与后期管线零改动）。
     - 移动端 `pixelRatioForBudget()` 按档位设清晰 DPR 上限（`low 1.5 / medium 2.0 / high 3.0`），`tuneDRS()` 在移动端改为 `slowMs=29.0 / fastMs=19.0 / minScale=0.80` 防止把画面压成低清糊图。
  2. **移动端裁剪、纹理与菜单降负（`30_materials.js`、`40_world.js`、`47_city_proto.js`、`50_train.js`、`70_core.js`、`71_scene.js`）**：
     - 移动端纹理各向异性上限收敛至 `4`（桌面保持 `8`），车站剔除 `190/310 m`、AI 车剔除 `520/580 m`、城市 LOD/可见距离 `0.68×`、客流刷新 `18 Hz`、驾驶台屏幕纹理上传 `200 ms`（5 Hz）；主菜单 `buildHero()` 远景楼减至 36 栋、雨棚灯减至 12 条并在 `menu` 态节流至 `~22 fps` 保障选线列表顺滑滚动。
  3. **小黑盒微信赞赏码接入与全局 Toast 提层（`00_head.html`、`80_ui.js`、`miniapp/src/main.js`）**：
     - 将 `#toastArea` 从 `#hud`（非驾驶态 `opacity:0` 且 `z-index:20`）移至 `#app` 顶层并设为 `z-index: 75; pointer-events: none`，去除 `.toast` 上多余的 `backdrop-filter` 并改用 `opacity: .85→1` 快速滑入动画（避免高负载帧下卡在 `opacity: 0`），确保主菜单（存档/赞赏提示）、暂停弹窗与结算弹窗上的全部提示即时可见。
     - 在主菜单 `.save-row`、暂停弹窗与结算弹窗新增默认隐藏的 `[data-support="1"]`（「♥ 赞赏作者」）入口，点击直接调用 `window.__METRO_HOST_APPRECIATION__.open()` 保持真实用户手势；独立网页与非 Android/iOS 端保持隐藏。
     - `miniapp/src/main.js` 导入 `HbMiniProgramSDKError`，握手后按 `environment.getInfo()`（含 `operatingSystem.name`、`runtime.mode`、`host.appVersion`）仅在 `android`/`ios` 且存在 `hbSDK.user.showAppreciation` 时显示入口；调用不传参数，捕获 `REQUEST_UNSUPPORTED`/`METHOD_NOT_FOUND` 时自动隐藏全部入口并按“浏览器预览宿主不支持，请用小黑盒 App 真机扫码测试”与“当前客户端版本暂不支持”给出明确可见提示，捕获 `INVALID_STATE`/`REQUEST_FAILED`/`USER_GESTURE_REQUIRED` 时给出对应提示且不自动循环重试；无需新增 `heybox.permissions`。
- 回归与验收条件：`regress_mobile.js` 新增移动端 `isMobileGpu`、`usePostComposer()===false`、`composer===null`、`antialias===true`、`renderPR>=1.99` 与赞赏码入口默认隐藏/宿主显隐/点击触发断言；3 张新管线移动端 3D 截图经视觉子代理确认 0 Z-fighting、光照自然、文字锐利；执行 `typecheck`、18 组单测、普通版/可读版/`miniapp` 三端构建、`miniapp` 移动端冒烟及受影响桌面/移动端浏览器回归并回填 `docs/MAINTENANCE.md`，完成 `docs:record` 与 `check:docs`。
- 剩余/边界：真机手机端帧率改善幅度与小黑盒微信赞赏码半弹窗（实验性 API）实际展示仍需在 Android/iOS 真机客户端验证；若要推送到已提审线上小程序，需将 `miniapp/package.json` 版本号升至新 SemVer（如 `0.1.1`）后重新执行 `hb-sdk remote deploy`。
## L024 修正赞赏入口可见性门禁并在预览器给出明确降级提示

- 状态：已解决
- 更新：2026-11-25
- 涉及：`miniapp/src/main.js`、`shanghai-metro/tests/regress_mobile.js`（沿用既有断言）。
- 实施：
  1. 平台侧核实：`hb-sdk remote info` 返回 `appreciationEnabled: true`、`appreciationQrCodeUrl` 已配置，说明赞赏码本身配置正常，问题在前端门禁。
  2. 将 `APPRECIATION_OS` 白名单改为 `NON_APPRECIATION_OS` 黑名单（`windows`/`macos`/`ohos`/`linux`），`unknown`（浏览器预览器、旧宿主）保留入口；新增 `appreciation gate` console 诊断输出。
  3. `REQUEST_UNSUPPORTED` / `METHOD_NOT_FOUND` 降级提示带上 `os` / `runtimeMode`，浏览器预览器提示改用真机扫码，真机旧客户端提示当前客户端不支持。
- 验收条件：`npm run build` 通过（`dist/` 2.2 MiB）；`npm run test:mobile` `passed: true`（`supportHiddenByDefault: true`、`supportInView: true`、`supportClicks: 1`、`fails: []`、`errors: []`）；浏览器预览器中入口可见且点击后弹出明确提示；真机需客户端 `>= 1.3.390` 方可见半弹窗。
- 剩余：真机待验收；本次改动未重新提审（1.0.0 仍在审核中）。

## L025 重构隧道断面比例、壁挂防穿模信号灯与洞口/站端净空（三端同步）

- 状态：已解决
- 更新：2026-11-26
- 涉及：`shanghai-metro/parts/40_world.js`、`shanghai-metro/parts/42_stations.js`、`shanghai-metro/parts/48_signals.js`、`shanghai-metro/parts/70_core.js`、`shanghai-metro/parts/71_scene.js`、`shanghai-metro/scripts/run-unit-tests.js`、`shanghai-metro/tests/unit/tunnel_clearance.test.js`、`shanghai-metro/tests/README.md`。
- 实施：
  1. **隧道断面比例与道床对称加宽（`40_world.js`）**：
     - 新增统一限界源 `tunnelGeometrySpec(route)`，按 `route.spec.carW` 动态适配：标准盾构内径由 `6.10 m (R=3.05)` 扩至 `7.10 m (R=3.55, cy=2.48, 拱顶 6.03 m)`，CRHC 宽体扩至 `7.52 m (R=3.76, cy=2.54)`；完整 20 段圆弧对称落至 `y = -0.298 m` 满铺混凝土仰拱底板，左右轨旁对称留出 `>= 1.49 m` 平坦空间，补齐外侧低矮电缆台座、双道贴壁电缆托架与左右双侧贴壁导光带，并将疏散绿标牌与联络通道防火门框严密贴壁且仅限于圆洞段生成。
     - 整体道床 `slabProfile` 顶面由 `±5.90 m` 扩至 `±7.24 m` 完整承托外轨承轨台（`±6.64 m`），有砟道床 `bedProfile` 顶面扩至 `±7.05 m` 承托轨枕（`±6.97 m`），地面声屏障 `buildAtGradeCorridors` 外扩至 `±8.50..8.86 m`，地下接触网吊弦收短至 `0.85 m` 避免刺穿拱顶。
     - 明挖矩形箱涵扩至 `±9.65 m × 6.45 m`（CRHC `±9.86 m × 6.51 m`）配双线对称顶灯带与满铺底板；修复 `extrudeAlongChunk` 末端环计数（`Math.floor` → `Math.ceil`）；在箱涵↔盾构边界自动布设缓存式混凝土双洞始发隔墙 `boreBulkheadGeo`；新增 `isDaylightPortalEnd` 严格区分明挖洞口与地下站端头，明挖洞口内设 `38 m` 矩形咽喉与同宽 U 型槽，并在 `buildGround` 通过 `collectPortalGroundCutouts` 对下坡洞口及洞内顶板沉入地面前区段精准开洞，消除 `y = -0.05` 地面平面横切门洞。
  2. **壁挂防穿模信号灯与全场景避让（`48_signals.js`）**：
     - 保持 `SIG_SPACING = 330` 及 `signals` 里程数组完全不变（守住 CBTC / ATP / ATS 与 `golden.js` 基线零漂移）；收紧灯箱尺寸至真实地铁紧凑比例（`0.38 × 1.12 × 0.22 m`、`y = 2.42 m`、`r = 0.115 m` 嵌入式灯罩）并修正 `dir > 0` 矩阵右手系。
     - 新增 `signalPlacementFor(route, s, dir)`：盾构圆洞内信号灯外移紧贴右侧管片壁（`boreR - 0.50`：标准 `3.05 m` / CRHC `3.26 m`）并通过短紧凑水平钢悬臂（`~0.31 m` 外露臂长）直锚右壁，相对车体（含满超高 `0.08 rad`）保留 `>= 1.16 m` 清晰净空；明挖箱涵与岛式站内使用落地立柱；侧式/双岛站台退避至双线中央立柱（距本线 `2.38 m`）杜绝侵占屏蔽门；明线与高架段置于 `2.08 + extraCarHalf`。
  3. **地下站端墙拓宽与隧道内均衡照明（`42_stations.js`、`70_core.js`、`71_scene.js`）**：
     - 修复地下岛式站台端墙外翼墙侵占轨行区缺陷（原 `±7.12 m` 侵占 A 型车 `10 cm`），将外侧门柱外扩至 `TRACK_LAT + 2.80 + extraHalfW`；将 `70_core.js` 3 盏动态 `tunnelLights` 移入玩家当前行驶单洞拱顶（`obsLat`, `boreCy + boreR - 0.85`）均衡照亮左右管片；地下始发站首帧直接以室内日照强度初始化 `sun`/`hemi` 消除黄昏橙棕穿透斑带。
  4. **单测固化与三端同源同步（`tests/unit/tunnel_clearance.test.js`、`scripts/run-unit-tests.js`）**：
     - 新增 `tunnel_clearance.test.js` 覆盖 `Metro-C / Metro-6A / Suburban-CRHC / Maglev` 全部断面、动态超高净空、壁挂短悬臂、侧式站台避让与下坡洞口地面开洞断言，并接入 `run-unit-tests.js` 19 套件运行器；随后同步重建普通版、可读版与小黑盒小程序三端产物。
- 回归与验收条件：12 组无遮挡截图（含盾构圆洞远/中/近 cab、车外限界 FreeCam、空洞横断面、箱涵隔墙、洞口 U 型槽远/近、侧式站台内侧信号灯、CRHC 宽体圆洞、地下站端墙）经独立视觉子代理复核 12/12 PASS；完成 `typecheck`、`check:assets`、19 组单测全绿、三端构建（普通版 + 可读版 + `miniapp`）与桌面/移动端/小程序受影响浏览器回归，回填实际结果至 `docs/MAINTENANCE.md` 后更新状态为「已解决」并完成 `docs:record` 与 `check:docs` 终验。

## L026 小黑盒小程序随包 1–18 号线 MP3 单声道 32 kbps 真声报站落地与远端 CDN 上传修复

- 状态：已解决
- 更新：2026-11-26
- 涉及：`shanghai-metro/parts/59_audio_synth.js`、`shanghai-metro/parts/60_audio.js`、`shanghai-metro/tests/unit/audio.test.js`、`miniapp/scripts/build-pa-audio.mjs`、`miniapp/scripts/sync-parts.mjs`、`miniapp/package.json`、`miniapp/.gitignore`、`docs/FILE_LAYOUT.md`。
- 实施：
  1. **小程序增量音频压制链与 COS 兼容路径（`miniapp/scripts/build-pa-audio.mjs`、`miniapp/package.json`、`miniapp/.gitignore`）**：
     - 动态解析 `ffmpeg`（`FFMPEG_PATH` → `PATH` → Python `imageio_ffmpeg`，零写死本机路径），从 `61_pa_manifest.js` 仅提取可玩 1–18 号线（1,043 段，剔除未上线 21/22 号线）。
     - 首版 `.m4a`（`pa/<LL>/<NNN>.m4a`，`90.08 MiB`）在 `hb-sdk remote deploy` 实际上传时触发小黑盒 COS `/bbs/app/api/qcloud/cos/upload/info/v2` 报错 `错误的文件路径`；遂切换为标准 MP3 单声道 `-ac 1 -ar 24000 -af highpass=f=80 -c:a libmp3lame -b:a 32k` 并输出至单层 `miniapp/public/assets/pa<LL>-<NNN>.mp3`（相对路径 19 B），由 `334.99 MiB` 压至 `83.95 MiB`（`25.1%`），连同游戏主包总计 `86.19 MiB < 100 MiB`（余量 `13.81 MiB`），同时自动清理旧版 `public/pa/`。
     - 输出 `miniapp/src/pa-map.generated.json` 记录映射与源尺寸/时间戳，二次构建自动增量跳过（`0.0 s`）并清理过期文件；根目录原始 128k `pa_audio/` 完全零改动；`public/pa/`、`public/assets/pa*.mp3` 与 `src/pa-map.generated.json` 纳入 `miniapp/.gitignore`。
  2. **非侵入短路径映射与五端兼容（`59_audio_synth.js`、`60_audio.js`、`miniapp/scripts/sync-parts.mjs`、`audio.test.js`）**：
     - 在 `59_audio_synth.js` 新增并导出 `resolvePaAudioUrl(clipFile, customMap, urlMap)`，按「用户本地挂载目录 → 小程序 `window.__PA_AUDIO_URL_MAP__` 短路径 → 桌面默认 `pa_audio/<encoded>`」顺序解析，保持 `meta.src` 契约零变更；`sync-parts.mjs` 自动内联映射表至 `parts.bundle.js`；在 `tests/unit/audio.test.js` 补全优先级单测。
- 回归与验收条件：`@heybox/hb-sdk/miniapp-publish` 官方校验器对 `miniapp/dist/` 全部 `1047` 个待上传文件返回 `sizeErr: null`（`86.19 MiB / 100 MiB`）与 `pathErr: null`；浏览器实机冒烟验证 `assets/pa<LL>-<NNN>.mp3` 原生解码播放零误差（`readyState: 4, durDiff: 0, errs: []`）；`hb-sdk remote deploy` 全部 `1047` 个文件（`86.19 MiB`）成功上传 CDN 并提交 `1.1.0` 审核（`status: auditing, autoPublish: true`）；完成基线与 `check:docs` 终验。

## L027 移动端天空远裁剪修复与整线几何/Canvas 内存深度瘦身

- 状态：已解决
- 更新：2026-11-26
- 涉及：`shanghai-metro/parts/05_store.js`、`shanghai-metro/parts/30_materials.js`、`shanghai-metro/parts/31_shapes.js`、`shanghai-metro/parts/40_world.js`、`shanghai-metro/parts/42_stations.js`、`shanghai-metro/parts/43_stationx.js`、`shanghai-metro/parts/50_train.js`、`shanghai-metro/parts/70_core.js`、`shanghai-metro/parts/71_scene.js`、`shanghai-metro/parts/80_ui.js`、`shanghai-metro/tests/unit/repairs.test.js`、`miniapp/src/main.js`。
- 实施：
  1. **天空球远裁剪面修复（`30_materials.js`）**：将 `createSky` 球径由 `2200` 调整为 `900`，使其严格落在移动端 `camera.far = 1600` 与桌面端 `2900` 以内，彻底消除移动端宽屏正前方大面积黑块。
  2. **合批与几何共享重构（`31_shapes.js`、`42_stations.js`、`40_world.js`、`50_train.js`）**：
     - `31_shapes.js` 在移动端将 `RBOX` 圆角分段上限收敛至 `1`（108 三角 vs 300/588 三角，桌面端保持原分段不变）；`42_stations.js` 将站台排椅座板/靠背接入 `addFacilityInstances` 硬件实例化。
     - `mergeStationBoxes` 保留全部 `InstancedMesh` 原生硬件实例化（仅补充包围球与阴影属性），不再把实例按数量展开为非索引顶点副本；普通网格按索引态分桶并跳过单网格桶克隆。
     - `mergeWorldStatics` 按 `index ? 'I' : 'N'` 分桶，保留 `extrudeAlong` 索引几何不再 `toNonIndexed()` 膨胀 3.5–4 倍。
     - `50_train.js` 将鼓形侧墙、车顶、空调风口罩、转向架（含车轮/制动盘，同时修正弯道转向架独立偏转）、受电弓、车门与同车型同构静态客室全部接入 `SHAPE_CACHE` / `CAR_INTERIOR_CACHE` 共享；`mergeLocalBoxes` 与 `pushGeo`/`flushGeoBuckets` 跳过单网格桶克隆并保留索引几何。
  3. **移动端 2D Canvas 降采样、切线清理与上下文恢复（`30_materials.js`、`43_stationx.js`、`70_core.js`、`71_scene.js`、`80_ui.js`、`05_store.js`、`miniapp/src/main.js`）**：
     - 新增 `cv2dScaled`（移动端 `0.5×` 线性尺寸 = 1/4 内存占用，桌面端保持 `1×` 原分辨率）覆盖站名牌、门楣、侧墙牌、换乘牌、线路图、PIS 与车体/客室大型贴图。
     - 新增 `evictRouteCaches` 在 `buildService` 切线时同步按贴图引用双向清理 `MAT._sub` / `MAT_CACHE` 子材质与旧线独享站牌 `<canvas>` 内存（杜绝切回旧线时出现空贴图）；移动端进线时主动释放不再渲染的 `hero` 菜单场景；修复 `rebuildHero` 改走 `disposeSceneResources` 避免误释放 `SHAPE_CACHE`。
     - 在 `05_store.js` 声明 `_glLost`，在 `70_core.js` 接入 `webglcontextlost` / `webglcontextrestored` 监听与主循环保护；顺手修复 `miniapp/src/main.js` 降级提示字符串中转义的模板变量。
  4. **自动化单测固化（`tests/unit/repairs.test.js`）**：新增天空球半径 `< camera.far`、移动端 `cv2dScaled` / `evictRouteCaches`、三处合批保留 `InstancedMesh`/索引/单实例，以及 `webglcontextlost` 主循环暂停断言。
- 回归与验收条件：在移动端 3× DPR 模拟环境复测 1 号线与 11 号线整线几何/Canvas/JS 堆内存大幅下降且 `skyClippedAtCenter === false`；对 1 号线外环路前 450 m 移动端横屏截图经视觉审计确认天空黑块彻底消失；完成三端同步构建、`typecheck`、19 组单测、`test:mobile`、`test:smoke`、`test:runtime-repairs`、`test:golden` 与 `miniapp` 冒烟并回填 `docs/MAINTENANCE.md` 后更新为「已解决」。

## L028 修复历史持久化 `voice:'off'`「静音字幕」陷阱、补齐局内语音开关/一键开启并保留 Web Audio 报站直出

- 状态：待验证
- 说明：已定位真机「静音字幕」根因并完成三端代码、单测与回归验证，待用户真机最终确认听感后改为「已解决」。
- 更新：2026-11-26
- 涉及：`shanghai-metro/parts/00_head.html`、`shanghai-metro/parts/59_audio_synth.js`、`shanghai-metro/parts/60_audio.js`、`shanghai-metro/parts/66_session_game.js`、`shanghai-metro/parts/70_core.js`、`shanghai-metro/parts/73_flow.js`、`shanghai-metro/parts/80_ui.js`、`shanghai-metro/tests/unit/audio.test.js`、`shanghai-metro/tests/regress_mobile.js`、`miniapp/src/main.js`、`miniapp/scripts/build-pa-audio.mjs`、`miniapp/package.json`、`miniapp/.gitignore`、`docs/FILE_LAYOUT.md`。
- 实施：
  1. **解除历史 `voice:'off'` 静默陷阱与补齐局内开关（`00_head.html`、`60_audio.js`、`66_session_game.js`、`80_ui.js`）**：
     - 在 `loadSettings()` 比照 `qualityManual` 引入 `voiceManual`：旧版遗留或未带显式手动标记的 `voice:'off'` 自动恢复为默认 `'on'`，用户主动点击主菜单 `#voiceGroup` 或暂停弹窗 `#pVoiceGroup` 时写入 `voiceManual: true` 保留偏好。
     - 在 `#pause .pause-grid`（`00_head.html`）补齐「语音报站：开启 / 关闭」（`#pVoiceGroup`）并与主菜单双向同步；出乘简报 `#brPaHint` 在关闭语音时追加明确静音提示。
     - 将静音态顶部 `#hudPa` 升级为可点击琥珀色胶囊「静音字幕 · 点此开启」，点击立即解锁音频、开启语音并通过 `AUDIO.replayLastMutedPA()` 即刻补播刚触发的报站；移除 `v1.1.2` 临时字幕诊断后缀；补齐 `#resumeDay` 继续运营日入口的 `AUDIO.init()` / `unlockPA()`。
  2. **小程序按需 JS 音频分块 + Web Audio 直出（`build-pa-audio.mjs`、`59_audio_synth.js`、`60_audio.js`、`70_core.js`、`73_flow.js`、`miniapp/src/main.js`）**：保留 1–18 号线 1,043 段 `assets/pa<LL>-<NNN>.js`（`86.10 MiB / 100 MiB`）经已激活 `AudioContext.decodeAudioData()` 直出、手势唤醒与 `hide/show` 对称复位，确保开启语音后在鸿蒙/Android/iOS/PC 全平台稳定发声。
- 回归与验收条件：`typecheck`、19 组单测全绿（含 `replayLastMutedPA` 单测）、三端构建（普通版、可读版、`miniapp` v1.1.3）、`test:pa`、`test:mobile`（含暂停菜单 `#pVoiceGroup` 可见性校验）及 `miniapp/dist` 严格自动播放 + 完整 CSP 冒烟通过，待用户真机验收确认。

## L029 16号线大站车提速、乘客乘降死锁、ATO 130%加力、退行授权按钮缺失、倍速与2026.12票价系统

- 状态：已解决
- 更新：2026-11-27
- 涉及：`shanghai-metro/parts/00_head.html`、`05_store.js`、`10_data.js`、`15_official.js`、`16_fare.js`、`44_crowd.js`、`58_dynamics.js`、`62_services.js`、`70_core.js`、`72_physics.js`、`73_flow.js`、`74_hud.js`、`75_view.js`、`80_ui.js`、`shanghai-metro/types/metro.d.ts`、`shanghai-metro/tests/unit/{fare,crowd,dynamics,timetable}.test.js`、`shanghai-metro/tests/regress_feedback.js`、`shanghai-metro/scripts/run-unit-tests.js`、`docs/FILE_LAYOUT.md`。
- 实际处理：
  1. **16 号线大站车提速与 07:00 发车**：在 `62_services.js` 为 `full16` 的 `express` 变体补充 `start: '07:00:00'` 与快车专属 `runTimes`（`[150, 140, 155, 155, 150, 155, 225, 225, 220, 270, 270, 154]`，龙阳路→新场实跑 `15.83 min`，峰值 `100.7 km/h`），支持 `buildEffectiveRouteDef` 继承变体时刻与时分，并同步调整 `10_data.js` / `15_official.js` 的 `l16e`。
  2. **修复 ATO「加力模式」**：将 `72_physics.js` `atoCommand()` 最大牵引命令限制为 `1.0`，`58_dynamics.js` `splitTraction()` 钳制 `[0, 1]`，`74_hud.js` 与 `75_view.js` 读数钳制 `[-1, 1]` 且触屏按实时 `G.notch` / `nearestNotch` 同步级位标签。
  3. **修复乘降卡死与误扣分**：在 `44_crowd.js` 增加下车目标点避障校验、两段式通道对齐上车、卡死切向绕行与 8–10.5s 完成收口兜底；`72_physics.js` 仅对早于计划关门且开门不足 12s 的未完成手动关门扣分；`70_core.js` 让客流更新同步倍速并以 `<=0.08s` 子步推进。
  4. **修复冲标退行按钮缺失**：修正 `75_view.js` `#touchCtx` 判断条件为 `G.stopStatus === 'overshoot_auth' && !G.reverseAuth`，并在 `00_head.html` / `74_hud.js` 新增桌面端可点击 `#hudReverseBtn` 与冲标友好提示。
  5. **新增 1× / 2× / 4× 仿真倍速**：在 `70_core.js` 新增 `setTimeScale` / `cycleTimeScale`（保持默认 `1×` 固定步长与 `golden.js` 一致；手动驾驶近站 `< 260m` 自动回落 `1×`），顶栏/乘车栏与 `T` 键均可切换。
  6. **落地上海地铁 2026.12.01 最新票价系统**：新增零 DOM 纯模块 `16_fare.js`（常规地铁 3–15 元阶梯、市域机场线 4 元起/0.45元/km/26元封顶、磁浮 50/卡40/往返80、月满 90 元 9 折、全网 Dijkstra 寻路与分段合算），接入主菜单 `#fareModal` 查询弹窗、出乘简报 `#brFare` 与步行/乘车/换乘实时刷卡出站扣费。
- 剩余步骤与验收条件：无（`typecheck`、20 组单测、三端构建、金标准审校更新与全链路浏览器回归均已通过，详见 `MAINT-20261127-01`）。

## L030 驾驶薪酬、售票中心（单程票/月票/日票/计次卡）、3D TVM 交互与乘客自动核销闭环

- 状态：已解决
- 更新：2026-11-27
- 涉及：`shanghai-metro/parts/00_head.html`、`05_store.js`、`16_fare.js`、`42_stations.js`、`66_session_game.js`、`73_flow.js`、`74_hud.js`、`75_view.js`、`80_ui.js`、`shanghai-metro/types/metro.d.ts`、`shanghai-metro/tests/unit/fare.test.js`、`shanghai-metro/tests/regress_feedback.js`。
- 实际处理：
  1. **驾驶薪酬与防重发（`16_fare.js`、`05_store.js`、`66_session_game.js`、`73_flow.js`、`types/metro.d.ts`）**：新增 `calcDriverEarnings` 与 `creditDriverPay`（含底薪、停站、里程、S/A/B/C 评级奖金、手驾补贴、执照考试津贴及扣款封顶保底；沙盒与零停站不发薪）；通过 `G.dutyPaid` 与运营日 `s.phase` 防止重复领薪；在 `#results` `#resPay` 展示本趟/运营日明细、钱包余额与直达购票按钮。
  2. **购票 / 月票 / 计次卡商城与存档合并（`00_head.html`、`16_fare.js`、`80_ui.js`）**：扩展 `#fareModal` 为「单程票 & 查价 / 月票·日票·计次卡 / 我的票夹」三页签售票中心，支持用薪酬购买单程票、地铁月票（¥220）、畅行月票（¥320含市域）、一日票（¥24）、三日票（¥60）、35/45/60/90 次电子计次票与磁浮一票通（¥55）；跨自然月保留余额与有效票卡；主菜单 `#fareQueryBtn` 实时显示余额与生效月票（不新增挤占移动布局的按钮）；`exportSave`/`importSave` 同步合并 `fareWallet`。
  3. **3D 站厅自助售票机（TVM）交互、乘客 HUD 与自动核销（`42_stations.js`、`73_flow.js`、`74_hud.js`、`75_view.js`）**：在站厅 nav 写入 `nav.tvms` 锚点，靠近 3.2m 按 `E` 呼出售票中心；步行/乘车态 `#wbFare` 常驻可点并在行程中预估核销状态；`alightPassengerTrain()` 调用 `settlePassengerTrip()` 按「月票/日票 > 单程票（双向） > 电子计次票 > 钱包余额（含月满 90 元 9 折）」优先核销，`Escape` 优先关闭售票中心。
- 剩余步骤与验收条件：无（`typecheck`、20/20 单元测试 67/67 票价断言、三端构建、金标准 `diffs: []`、`test:mobile`、`regress_feedback.js` 及受影响浏览器回归均已通过，详见 `MAINT-20261127-03`）。

## L031 上车买票门禁、¥100 赊账免除（负余额）与开车挣钱抵消及跨阶段测试隔离

- 状态：已解决
- 更新：2026-11-27
- 涉及：`shanghai-metro/parts/00_head.html`、`16_fare.js`、`66_session_game.js`、`73_flow.js`、`74_hud.js`、`80_ui.js`、`shanghai-metro/tests/unit/fare.test.js`、`shanghai-metro/tests/regress_feedback.js`、`shanghai-metro/tests/regress_quality.js`。
- 实际处理：
  1. **检票规则与负余额上限（`16_fare.js`）**：设 `DEFAULT_START_BALANCE = 0`、`MAX_OVERDRAFT_LIMIT = 100`，允许 `[-100, +∞)` 负余额持久化与跨月保留；新增 `canBoardTrainWithTicket()`（持生效票卡或本站单程票放行；余额足够却未买票拦截返回 `'need_ticket'`；余额不足且在 `¥100` 欠款限额内免除放行 `'overdraft_waiver'`；达限拦截 `'overdraft_limit'`）；扩展 `buySingleTicket()` 支持限额内免现赊账、`settlePassengerTrip()` 支持单程票早下/超程补差与负余额结算、`creditDriverPay()` 自动优先抵消欠款并记录 `debtOffset`。
  2. **车门拦截与多端欠款提示（`73_flow.js`、`66_session_game.js`、`00_head.html`、`74_hud.js`、`80_ui.js`）**：在 `enterTrainCar()` 与 `clampWalk()` 进门入口执行检票拦阻（按 `E` 未买票时自动打开 `#fareModal` 并在 `#fareGateNotice` 显示提示，免除放行时弹出 ¥100 上限与负余额提醒）；步行栏 `#wbSeatTxt` / `#wbFare.debt`、主菜单 `#fareQueryBtn`、售票中心 `#fareBalVal.debt` 与 `#resPay` 全部同步欠款及自动抵消明细。
  3. **测试隔离与全量回归验证**：在 `tests/regress_quality.js` 第二阶段起始补充 `resetFareWallet()` 消除前序磁浮运营日发薪污染，扩展 `tests/unit/fare.test.js`（77 项）与 `tests/regress_feedback.js` 全链路验证。
- 剩余步骤与验收条件：无（`typecheck`、20/20 单元测试 693 断言、三端构建及 `regress_feedback`/`ride`/`quality`/`mobile`/`golden`/`passenger`/`day` 全部通过，详见 `MAINT-20261127-04`）。

## L032 接入小黑盒 `hbSDK.storage`、账号云存档 `hbSDK.cloud.storage` 与存档码导入导出

- 状态：已解决
- 更新：2026-11-27
- 涉及：`miniapp/package.json`、`miniapp/src/main.js`、`shanghai-metro/parts/`（`00_head.html`、`16_fare.js`、`66_session_game.js`、`67_onboard.js`、`75_view.js`、`80_ui.js`）、`shanghai-metro/tests/unit/fare.test.js`、`shanghai-metro/tests/regress_feedback.js`。
- 实际处理：
  1. **权限与小程序宿主双写桥（`miniapp/package.json`、`miniapp/src/main.js`）**：声明 `storage` + `cloud_storage` + `clipboard` 权限；启动握手后执行 `hydrateHostSaves()` 并行读取 `hbSDK.storage`（`metro_profile_v1` / `metro_session_v1`）与 `hbSDK.cloud.storage` 合并恢复；数据变更按 `350ms` / `1200ms` 防抖回写并在 `hide` / `visibilitychange` 强刷；处理 `UNAUTHORIZED` 降级与 `VERSION_CONFLICT` 自动先拉合并重传；挂载 `window.__METRO_HOST_STORAGE__`。
  2. **空白负余额留存与 16KB 压缩载荷（`16_fare.js`、`66_session_game.js`、`67_onboard.js`、`80_ui.js`）**：增强 `mergeImportedFareWallet()`（新增 `isPristineFareWallet` 防空白设备抹零远端负余额），新增 `buildCompactSavePayload({ maxBytes })` 自适应裁短流水保证云端 `<= 15.2 KB`，新增 `applyExternalSaveSnapshot()` 与 `_hostSaveSuppressed` 防水合死循环，同时允许仅有钱包/设置的 `v:1` 存档导入。
  3. **小程序存档码与云同步弹窗（`00_head.html`、`75_view.js`、`80_ui.js`）**：新增 `#saveCodeModal`（展示云同步状态、复制存档码 via `hbSDK.device.setClipboard`、手动立即云同步、粘贴导入存档码与 `Escape` 关闭），不改变主菜单按钮数量，桌面独立网页保留 `.json` 下载导入导出。
- 剩余步骤与验收条件：无（`typecheck`、20/20 单测 694 断言、`regress_feedback` / `mobile` / `golden` / `smoke` / `day` 浏览器回归及三端构建全部通过，详见 `MAINT-20261127-05`；`MAINT-20261127-06` 已将 `miniapp` 升级至 `1.3.0` 并完成 `hb-sdk remote deploy` 线上提审与自动发布配置，待审核通过后在真机进一步验证云存档体验）。

## L033 实现每日签到（每天送 ¥10）与双入口 UI、欠款自动抵消及云同步集成

- 状态：已解决
- 更新：2026-11-27
- 涉及：`shanghai-metro/parts/16_fare.js`、`00_head.html`、`80_ui.js`、`miniapp/src/main.js`、`shanghai-metro/tests/unit/fare.test.js`、`shanghai-metro/tests/regress_feedback.js`。
- 实际处理：
  1. **签到纯函数与钱包模式扩展（`parts/16_fare.js`）**：新增 `DAILY_CHECKIN_REWARD = 10`、`fareDayKey()`、`fareYesterdayKey()`、`getDailyCheckInStatus()` 与 `claimDailyCheckIn()`；扩展钱包字段 `lastCheckInDate`、`checkInStreak`、`totalCheckIns`，跨自然月与 `keepEconomy` 完整留存；签到资金直接计入 `balance` 并自动抵消负余额欠款，同时写入 `incomeLog`（`type: 'checkin'`）。
  2. **存档与云端合并保护（`parts/16_fare.js`、`miniapp/src/main.js`）**：更新 `isPristineFareWallet()`、`mergeImportedFareWallet()` 与 `hasMeaningfulLocalProgress()`，确保仅签到过的存档也会参与小程序云存储与隔离存储同步，且多端合并不丢失签到日期与累计次数。
  3. **主菜单与售票中心双入口（`00_head.html`、`80_ui.js`）**：在主菜单底栏增加 `#dailyCheckInBtn`，在售票中心账户条增加 `#fareCheckInBtn`，统一通过 `refreshWalletUi()` 与 `handleDailyCheckIn()` 同步未签/已签连签状态、提示反馈与票夹流水明细。
- 剩余步骤与验收条件：无（`typecheck`、20/20 单测 704 断言、浏览器与移动端回归及三端构建全部通过，详见 `MAINT-20261127-07`；暂未再次执行 `hb-sdk remote deploy` 线上发布）。

## L034 实现全站台与全站厅高精度实例化 3D 自助售票机及双层 E 键交互

- 状态：已解决
- 更新：2026-11-27
- 涉及：`shanghai-metro/parts/42_stations.js`、`shanghai-metro/parts/73_flow.js`、`shanghai-metro/tests/regress_feedback.js`。
- 实际处理：
  1. **模块化 3D 自助售票机与贴图缓存（`parts/42_stations.js`）**：新增 `texTvmHeader()`（512×128 上海地铁绿底灯箱 `自助售票机 / TICKETS · TVM`）、`texTvmScreen()`（256×256 发光触摸屏购票界面）与 `addTvmUnits(group, placements)`（7 类构件硬件实例化，包含底座、银灰机身、绿色门头、屏幕外框、发光触屏、扫码区、取票口及站台正反双面门头，标注 `userData.facility = 'tvm'`）。
  2. **全站型与站台/站厅全覆盖布局（`parts/42_stations.js`）**：在所有岛式、侧式、双岛、地下、高架与地面车站的站台上下车视野前方与站中均增设 3D 自助售票机（同步写入 `obstacles` 与 `nav.tvms` `level: 'platform'`）；补齐高架天桥与地面出入口站厅实体 3D 售票机，并在地下站厅南北扶梯口增设正对人流的售票机排阵。
  3. **站台与站厅通用 E 键交互（`parts/73_flow.js`）**：更新 `walkNearestTvm(nav, local, radius, level)` 按楼层与高度过滤，扩展 `walkFacilityInteract()` 与 `clampWalk()` 支持在站台走近 3D 自助售票机显示 `#hudAction` 提示并按 `E` 打开 `#fareModal`。
- 剩余步骤与验收条件：无（`typecheck`、20/20 单测 704 断言、`regress_feedback.js` 截图视觉审查 `VISUAL_PASS`、`mobile` / `passenger` / `ride` / `quality` / `golden` / `smoke` 回归及三端构建全部通过，详见 `MAINT-20261127-08`）。

## L035 瘦身重排全站 3D 自助售票机并补全站厅防穿模碰撞

- 状态：已解决
- 更新：2026-11-27
- 涉及：`shanghai-metro/parts/42_stations.js`、`shanghai-metro/parts/73_flow.js`、`shanghai-metro/tests/regress_feedback.js`。
- 实际处理：
  1. **机柜瘦身与靠墙/梯背重排（`parts/42_stations.js`）**：将 `addTvmUnits()` 缩窄减薄为 `0.74×0.44×1.86m`（占地减半）；站台取消中央电梯门前及侧式站台中部挡路亭，仅在扶梯/楼梯井背后留隙摆放（`platTvmZ = 54.2 / 52.4`）并在侧式站台外侧靠墙加 1 台（`outerCx + 1.58`）；高架地面亭移至北侧玻璃背墙内居中（`px ± 0.45, z = 4.05` 并收紧 `nav.areas` 贴合玻璃幕墙）；高架天桥移至中跨护栏边（`±0.45, 49.18`）；地下站厅扶梯口排阵横移退至两端端墙远处（`±0.9` / `-7.4..-5.6, ±53.55`），侧墙排阵贴墙至 `-SIDE + 0.30`。
  2. **站厅实体碰撞推离（`parts/42_stations.js`、`parts/73_flow.js`）**：收集站厅售票机包围盒至 `nav.solids`，在 `clampConcourseWalk()` 按 `r = 0.3m` 且避开墙外方向执行最小轴向推离，杜绝步行穿模或卡入柜体。
  3. **净空与双视角视觉复核（`tests/regress_feedback.js`）**：校验地下/高架站 `minClear >= 2.5m`、`liftDoorBlock === 0` 及站厅 `solidPushed === true`，并在站台与高架地面亭抵达口拍摄双视角截图交由 `TVM Visual Auditor` 实检通过。
- 剩余步骤与验收条件：无（全部单测、浏览器回归、双图视觉复核 `VISUAL_PASS` 与三端构建均已通过，详见 `MAINT-20261127-09`）。

## L036 收窄并外移侧式/双岛站台楼梯井且消除踏步地面共面闪烁

- 状态：已解决
- 更新：2026-11-27
- 涉及：`shanghai-metro/parts/42_stations.js`、`shanghai-metro/tests/regress_feedback.js`。
- 实际处理：
  1. **楼梯井按拓扑分寸与外墙对齐（`parts/42_stations.js`）**：侧式站台楼梯井收窄为 `1.16m × 6.2m` 并贴外侧墙边放置（`sx = ±(outerCx + 1.24) = ±10.56`），内侧通往屏蔽门净空拓宽至 `2.52m`（完全让开黄盲道）；双岛站台收窄为 `1.10m × 6.2m` 以留出双侧通道；岛式站台收窄为 `2.20m × 7.0m`；同步收窄入口门架与立柱尺寸。
  2. **天桥与导航/碰撞同步（`parts/42_stations.js`）**：高架侧式/双岛跨线天桥展宽至 `22.6m`（`nav.areas` `±11.0m`），`nav.escalators` 入口与 `obstacles`（`hw = stairWellW * 0.5 + 0.08`）及站台售票机 `platTvmZ`（`51.4 / 51.8 / 54.2`）按新尺寸精准对齐。
  3. **消除 Z-fighting 共面闪烁（`parts/42_stations.js`）**：撤除与站台顶面 `pt` 共面的埋入式台阶块，改为高出 `pt` 的梯井底板、前缘黄警示条与 6 条阶梯踏板。
  4. **莘庄专项回归与截图核验（`tests/regress_feedback.js`）**：加载 1 号线 `莘庄` 校验 `minWalkway >= 2.2m`（实测 `2.52m`）并拍摄 `xinzhuang_stairs_verify.png` 交由视觉审查子代理复核通过（`VISUAL_PASS`）。
- 剩余步骤与验收条件：无（全部单测、浏览器回归、双截图视觉审查及三端构建均已通过，详见 `MAINT-20261127-10`）。

## L037 实现全网 21 线 416 站支线并图、站名别名检索与售票中心实时选站算价

- 状态：已解决
- 更新：2026-11-27
- 涉及：`shanghai-metro/parts/16_fare.js`、`shanghai-metro/parts/00_head.html`、`shanghai-metro/parts/80_ui.js`、`shanghai-metro/tests/unit/fare.test.js`、`shanghai-metro/tests/regress_feedback.js`。
- 实际处理：
  1. **全网支线并图与模糊检索（`parts/16_fare.js`）**：扩展 `buildFareGraph(linesArr, routesArr)` 与 `getFareGraph()`，除主干外合并同名分支及 `ROUTES` 支线并基于边键去重，找回 10 号线（`航中路`/`紫藤路`/`龙柏新村`）与 11 号线（`嘉定北`/`嘉定西`/`白银路`）全部 6 座遗漏支线站（全网共 416 站、21 条实际线路 `lineList`，过滤合成 `3/4号线`）；新增 `FARE_STATION_ALIASES`、`resolveFareStation()` 与 `searchFareStations()` 支持去「站」字、忽略标点及常用俗称（如 `浦东机场`、`黄陂南路`）查询并接入 `queryNetworkFare()`。
  2. **全网选站算价 UI 与移动端/720p 适配（`parts/00_head.html`、`parts/80_ui.js`）**：将原 `<datalist>`+ 6 枚静态预设 `#fareQuick` 升级为 `#fareFromClear`/`#fareToClear` 清空按钮 + `#fareSuggest` 可点击模糊联想 + `#farePickerBox`（`选进站 / 选出站` 目标切换与选进站后自动切至出站、21 条线路自适应胶囊栏 `#fareLineBar`、实时计算显示各站 `¥` 票价且自动滚动当前站入视口的 `#fareStationGrid`），同步更新 `renderFareModalAll()`、`openFareModal()`（修复 `G.line` 为激活线路查询 `line` / `ROUTES[G.routeIdx]`）并暴露 `resolveFareStation` / `searchFareStations` 到 `window.__sim.fare`。
  3. **固定头尾防遮挡排版（`parts/00_head.html`）**：设置 `#fareModal .modal{overflow:hidden}` 固定顶部账户栏与底部 `#fareModal .modal-actions{position:static}` 关闭按钮，中间 `.fare-panel` 独立滚动，彻底消除 `关闭` 按钮悬浮遮挡与视口外截断。
- 剩余步骤与验收条件：无（单测 `fare.test.js`、`regress_feedback.js`、`TVM Visual Auditor` 审查 `fare_picker_verify.png` `VISUAL_PASS`、`test:mobile`、`test:golden`/`smoke`/`day`/`ride`/`quality`、文档检查及桌面双版本/小程序构建全部通过，详见 `MAINT-20261127-11`；暂未执行 `hb-sdk remote deploy` 线上发布）。





## L039 11 号线列车从 openBVE 资源包原样移植

- 状态：已解决
- 更新：2026-11-27
- 涉及：`shanghai-metro/scripts/convert-l11.js`（新增）、`shanghai-metro/parts/51_l11_data.js`（生成）、`shanghai-metro/parts/51_l11.js`（新增）、`shanghai-metro/parts/50_train.js`、`shanghai-metro/parts/10_data.js`、`shanghai-metro/parts/12_network.js`、`shanghai-metro/tests/l11_shot.js` 与 `tests/l11_shell_shot.js`（新增视觉验证脚本）。
- 实际处理：
  1. **转换器 `scripts/convert-l11.js`**：读取 `extensions.cfg` 的 6 节车顺序，解析 openBVE CSV 全部用到的指令（`CreateMeshBuilder / AddVertex / AddFace / AddFace2 / Cube / Cylinder / SetColor / LoadTexture / SetTextureCoordinates / SetDecalTransparentColor / Translate / Rotate / Translateall / Rotateall`），`Translateall`/`Rotateall` 按文本顺序应用；BMP 经 Pillow 转 PNG（decal 透明色→alpha 0）并 base64 内联，输出 `parts/51_l11_data.js`（6 车 / 423 mesh / 6354 三角 / 26 贴图 / 2.9 MB）。
  2. **运行时 `parts/51_l11.js`**：`l11BuildCar` 按贴图/颜色/alpha/双面合并为 BufferGeometry（`flipY=false` 对齐 openBVE UV），`computeVertexNormals`；编组节数不是 6 时按首/中/尾就近复用。车门无独立门叶，`l11UpdateDoors` 为空实现。
  3. **接入 `50_train.js`**：`buildCar` 对 `line.model === 'L11'` 分流到 `buildCarL11`（车壳来自模型，内饰/乘客/司机室复用项目系统，车体尺寸与 A 型车一致无需缩放）；`updateDoorSet` 对 `set.l11` 直接返回；`ensureFullInterior` 对 L11 走通用 `buildInterior`；`CAB_CFG.L11` 沿用原 AC06 司机室配色。
  4. **线路数据**：`10_data.js` L11 与 `12_network.js` F11 的 `model` 由 `AC06` 改为 `L11`（`stock` 改为 `11A01 (ZSSSC)`），`vvvfProfile` 仍为 `SIEMENS_GTO`；`resolveLineVvvfProfile` 按 `badge === '11'` 判断，音频映射不受影响。
- 验收：
  - `npm run typecheck` 通过；`build:dev` / `build:readable:dev` 均成功（普通版 5674 KB，可读版 6264 KB）。
  - `node scripts/run-unit-tests.js --no-maintenance` 19/19 套件、699 断言通过；`regress_bodies.js`、`smoke.js` 无错；`regress_modules.js` / `regress_network.js` 结果见维护记录。
  - `node tests/l11_shot.js` 真实启动 `full11` 交路：玩家车 `model: L11`、6 节、`errors: []`；`node tests/l11_shell_shot.js` 隔离渲染：71 个车壳 mesh、71 张贴图加载完成、车壳高 3.82 m，侧视/3-4/车头/单节/俯视均有非背景像素。
  - 贴图核对：源 `side1.bmp` 与内嵌 PNG 颜色分布逐项一致（`#a5a6aa` 1.7% / `#484848` 1.6% / `#a6a7ab` 1.3%），未改色。
- 车门可开合（同日）：新增 `l11PushWallWithDoorHoles`（按 z 把侧墙切成门洞之间与门洞上下横条，门洞区间跳过，保持原 UV）与 `l11BuildDoors`（每扇门叶取 `side*.bmp` 对应 UV，外观与原车一致）。每节车 2 侧 × 4 组 × 2 扇 = 16 扇，站台侧对开 0.705 m，非站台侧不动；`buildCarL11` 推入门叶集、`updateDoorSet` 调用 `l11UpdateDoorLeaves`。实测 `full11` 交路 6 节车、站台侧 8 扇位移 ±0.705 m 且可复位、车壳 237 mesh / 6572 三角、`errors: []`。
- 车身横贯色带修复（同日，MAINT-20261127-17）：根因是侧墙挖洞时把 `y→v` 映射写反（实测 `y=0.82→v=0.995`、`y=3.37→v=0.005`，v 随 y 减小；首版写成 `0.82→0.005 / 3.37→0.935`），导致每个墙段只采到贴图边缘窄带。改为从四边形自身 (y,v) 极值点线性插值，门叶竖直 UV 同步换算。站台视角重新截图后全宽深色行检测为 0 行（修复前可检出 y=347~418、颜色 `#22221d` 的整条带）。
- 车门位置与状态修正（同日）：把门中心由估算值改为从 `side1.bmp` 门洞暗带反算的实测值（5 组：z=9.30/4.67/-0.01/-4.63/-9.25，每组宽 1.31 m），门叶 UV 因此落在真实门板上；同时修掉 `setDoorT` 的差值短路返回，并在 `buildCarL11` 推入 doorSet 后立即以当前 `doorT` 初始化门叶位置。验证：站台视角门关/门开两帧像素差 21.16%，门板无灰色块或贴图错位，开门后能看进车厢内部。
- 缺陷修复（同日）：首版 `51_l11.js` 的 UV 写入按每顶点 3 分量 `push(u, v, 0)`，使 u/v 与顶点错位，车身侧面贴图被采样成横向条纹色带（用户截图回报）。已改为 2 分量 `push(u, v)`，并补注释说明 `flipY=false` 对齐 openBVE 的 v 向下。修复后：`build:dev` / `build:readable:dev` 重建通过；19/19 单测 699 断言通过；`tests/l11_shot.js` 玩家车 6 节 `errors: []`；`tests/l11_shell_shot.js` 71 车壳 mesh / 71 贴图加载，隔离渲染行剖面仅 2 处突变（车身顶部轮廓，属正常几何边缘），贴图颜色唯一数 2658→18762，横向条纹消失。
- 剩余步骤：全量 `npm test`（含金标准与全部浏览器回归）本轮未完整执行；`docs:record` 与 `check:docs` 在维护记录中登记。AI 车在 `aiTrains` 中按 `line.id` 过滤未命中（路由以 `li` 索引引用线路），AI 车外观本轮只在 `regress_modules.js` 间接覆盖，未单独截图。

## L038 接入混合音频方案（实时 dq 电机 VVVF + 公共领域钢轨接头 μ-law 采样）

- 状态：已解决
- 更新：2026-11-27
- 涉及：`shanghai-metro/scripts/build-rail-samples.js`、`shanghai-metro/parts/59b_rail_samples.js`、`shanghai-metro/parts/59_audio_synth.js`、`shanghai-metro/parts/60_audio.js`、`shanghai-metro/parts/70_core.js`、`shanghai-metro/parts/71_scene.js`、`shanghai-metro/tests/unit/audio.test.js`。
- 实际处理：
  1. **公共领域钢轨碰撞采样内联（`scripts/build-rail-samples.js`、`parts/59b_rail_samples.js`）**：用无头浏览器解码 Wikimedia Commons 公共领域 `OER MSE / HiSE` 实录，重采样至 `24 kHz` 并提取 6 段高瞬态去直流钢轨撞击切片，经 8-bit μ-law 压缩为 `35.9 KB` 零依赖模块 `59b_rail_samples.js`（提供 `RAIL_IMPACT_SAMPLE_RATE`、`RAIL_IMPACT_CLIPS` 与 `decodeMuLawBase64()`）。
  2. **实时 dq 轴异步电机物理合成与 5 型号调制表（`parts/59_audio_synth.js`）**：新增 `SIEMENS_IGBT` 与 `resolveLineVvvfProfile()`（4 号线 `AC05`/11 号线 `AC06` 映射至 `SIEMENS_IGBT`），更新 `vvvfSynthFrame()` 对齐真实异步/同步脉冲切换与制动滞回曲线；新增纯函数 `createDqMotorSynth()`（标量内联 RK4 `dTe/dt` 转矩脉动 + 严格同步锁相 + 四阶斜齿轮 + 双车微差立体声）及 `buildDqWorkletCode()` 单源复用生成器。
  3. **混合引擎与多环境轨道声场（`parts/60_audio.js`、`70_core.js`、`71_scene.js`）**：`AudioEngine` 优先挂载 `AudioWorkletNode` 并在不受支持环境平滑回退 `ScriptProcessorNode` 驱动 `motorHpf → peaking EQ → motorBodyLpf → motorGain`，`bogieClack()` 改用 6 段实录钢轨缓冲按转向架多轴+道岔辙叉重击+高架 74 Hz 箱梁共鸣+浦江胶轮 320 Hz 低通分化播放，升级三层轮轨波磨滚噪与 3 抽头隧道早反射混响；`70_core.js` 与 `71_scene.js` 传递 `elevated`/`maglev`/`apm`/`exterior` 与线路 VVVF 配置（使用合法 `G.camMode`）。
- 剩余步骤与验收条件：无（20/20 单测 713 断言、`typecheck`、`regress_audio`、`regress_feedback`、`mobile`、`golden`、`smoke`、`day`、`ride`、`quality`、文档基线及桌面双端/小程序构建全部通过，详见 `MAINT-20261127-12`；按要求未执行线上 `hb-sdk remote deploy`）。

## L040 11号线真实站型还原、地面切土开洞消横条与5门车型全链路对齐

- 状态：已解决
- 更新：2026-11-28
- 涉及：`shanghai-metro/official/build_gis.js`、`shanghai-metro/official/build_network.js`、`shanghai-metro/official/gis_stations.json`、`shanghai-metro/official/gis_polylines.json`、`shanghai-metro/parts/10_data.js`、`12_network.js`、`15_official.js`、`30_materials.js`、`32_stationkit.js`、`40_world.js`、`42_stations.js`、`43_stationx.js`、`50_train.js`、`51_l11.js`、`62_services.js`、`71_scene.js`、`75_view.js`、`shanghai-metro/tests/unit/routes.test.js`。
- 实际处理：
  1. **生成器与线路数据真实化（`official/build_gis.js`、`official/build_network.js`、`parts/10_data.js`、`12_network.js`、`15_official.js`、`62_services.js`）**：
     - 将 `迪士尼` 还原为 `underground_shallow, y=-13.0, island, halfPsd=false` 并补齐 `迪士尼->康新公路` 纵断面过渡；将 `上海赛车场`（`F11`/`br11`/`l11b`）设为下沉露天侧式半高门（`at_grade, y=-2.8, topology='side', halfPsd=true`）并新增 `上海赛车场->昌吉东路` 出槽爬坡折点；
     - 在 `build_network.js` 同步 11 号线 `model: 'L11', doors: 5, stock: '11A01 (ZSSSC)'` 并重新生成 `12_network.js`（55,608 B < 64 KB）；统一 `10_data.js` `L11` 线色 `#871c2b`、`doors: 5`，清理 `l11a`/`l11b` 嘉定新城无效 `'支线'`/`'11号线'` `tr`、补齐曹杨路/交通大学换乘与入地文案；为 `l11a`/`l11b` 及 `full11` 的 `main_jd`/`short_sl` 补齐 `fltime_11.json` 官方运行时分并兼容倒序数组长度。
  2. **地面开洞消除横条、下沉切土槽与露天/接触网清理（`parts/32_stationkit.js`、`40_world.js`、`42_stations.js`、`43_stationx.js`、`71_scene.js`）**：
     - 在 `40_world.js` 新增 `isOpenCutStation`、`openCutRanges` 与 `buildOpenCutTrenches`，并调整 `71_scene.js` 先于 `buildTrack` 构建隧道；`tunnelRanges` 改用 `skipHalf = platHalf + 2` 封死地下站端 3 m 漏天缺口并跳过 `openCuts`；`collectPortalGroundCutouts` 为下沉切土段/浅埋站/明挖洞口统一开洞消灭 `y=-0.05` 横条；`buildCatenary` 按 `_tunnelRuns` 与 `isOpenCutStation` 跳过站内支柱并将 `isOpenCutAtS` 引道支柱落底于 `f.pos.y - 0.5`（横移 `TRACK_LAT + 2.85`）。
     - 在 `42_stations.js` 新增 `open_cut_sunken` 专用站型模板（`H=5.4` 齐平雨棚、单侧悬挑雨棚在 `z=47` 天桥区间 `[44.2, 49.8]` 断开避让、外侧全高挡土墙压顶护栏、传入 `buildPis` `ceilY: H`）；在 `32_stationkit.js` 禁止对 `open_cut_sunken` 生成黑色跨线 `kit-arch-rib`。
  3. **11 号线 openBVE 5 门对齐、左手系→右手系无镜像转换与头车/驾驶室视图隔离（`parts/30_materials.js`、`51_l11.js`、`50_train.js`、`75_view.js`）**：
     - `doorOffsetsOf` 为 `model === 'L11'` 返回 `[-9.30, -4.65, 0, 4.65, 9.30]` 对齐全线屏蔽门、客室与乘降；`51_l11.js` 新增幂等 `l11EnsureRightHanded()`（`x = -x` 并反转面绕向）将 openBVE 左手系转为 Three.js 右手系消除全 6 节车车号/贴图水平镜像，并由 `l11IsMainSideWall` + `l11QuadMapper` 覆盖全 6 节车左右主侧墙，门叶宽与滑移同步 `0.68 m`；`50_train.js` 为 `buildCarL11` 头车补装动态 `destinationMat`，缩小 `L11` `buildCab` 顶高/宽并跳过方头填缝盒，裁齐 `L11` 通用内壁面片至 `[1.08, 3.30]×[-11.05, zHi]` 并在头车车外模式挂载干净的 `l11ExtInt` 前客室/1号门框；`75_view.js` + `promoteToPlayer`/`releasePlayerControl` 按视角互斥切换 `cab.group` 与 `l11ExtInt`。
- 剩余步骤与验收条件：已全部完成并验收通过（`typecheck` 132 文件 0 错、`test:unit` 20/20 套件 719 断言、`check:docs` 179 文件 8 文档、5 门对位 `maxPsdDiffM = 0 m`、`openShift = 0.68 m`，视觉三轮复审通过迪士尼/上海赛车场桌面及手机/进槽/L11 驾驶室及头中尾 5 门与车号左→右无镜像，7 项浏览器回归 `smoke`/`golden`/`mobile`/`quality`/`day`/`ride`/`regress_feedback` 全数通过，桌面正常/可读与小程序三端构建通过；说明：`康恒路` 站缺失实录广播 MP3，继续使用离线 TTS 兜底）。

## L041 MTR 市域列车移植的部件语义、门偏移同源与长轴自适应取景

- 状态：已解决
- 更新：2026-11-28
- 实际处理：
  1. 新增 scripts/convert-crh3a.js（复用 convert-sh15.js 管线：方块/分组旋转链/面 UV/parts 白黑名单），读 shal_crh3a_a.bbmodel + shal_crh3a_a.json，2048² 贴图直接 base64 内联，生成 parts/51_crh3a_data.js（927 方块 / 24 部件 / 64 parts，3.5 MB）。
  2. 新增 parts/51_crh3a.js 运行时：crh3aBuildCar/crh3aAddInterior/crh3aUpdateDoors；门叶按 door_offset 分侧滑动（slide = doorMax×SZ/16），门灯按 DOOR_LEFT_OPEN 切换，light_h/light_t 按首/末车分流；玩家车头 ~9 m 内内饰让位项目司机室。
  3. official/build_network.js 51 号线 model:'CRH3A'、doors:3 并重跑生成 12_network.js；10_data.js Suburban-CRHC doors 2→3；30_materials.js doorOffsetsOf 新增 CRH3A→[-8.08,0,8.08]（先于 24.2 m 分支）；50_train.js 增 CAB_CFG.CRH3A、buildCarCRH3A、buildCar/updateDoorSet/ensureFullInterior 分流。
  4. 新增 tests/crh3a_shot.js（真实启动 full51 校验几何）与 tests/crh3a_shell_shot.js（隔离渲染 side/q34/nose/car/top + 开门对比，取景按包围盒长轴自适应）；routes.test.js 补 F51/CRH3A 断言。
  5. 动态显示（2026-11-28 补充）：转换器追加解析 4 个动态 OBJ（train_number / car_number / car_number_inside / lcd_out_number）存 `dyn`；51_crh3a.js 用 CanvasTexture 按原包区域 UV 重映射生成车号、车厢号徽标、车头号与车侧电显，`Train.update` 经 crh3aTickDisplays 以 0.2 s 节流刷新滚动箭头，setDestination 同步终到/下一站；车号规则沿用原包 main.js（JC + 节数 + 线路号后三位 = JC4051）。
  6. 车门按门位切分（2026-11-28 补充）：新增 CRH3A_DOOR_Z=[+8.08,0,-8.08] 与 CRH3A_LEAF_HALF=0.86，建几何时把每块立方体归到最近门位、每道门各自成组独立平移，超出半宽的碎块丢弃；分侧逐块按变换后 x 符号判定并剔除 |x|>1.80 的车外副本块。（本条原写「LEAF_PARTS 只保留 dlm/drm/dlh/drh，door_in_* 车内门套退出滑动」——该判断错误，第 9 条已修正：door_in_* 是内侧门板，必须滑动。）
  7. 乘客布局（2026-11-28 补充）：CRH3A 跳过项目通用「沿墙两排长凳」坐姿（模型自带座椅、坐垫只覆盖 z≈2.6~7.2），站客限 |x| ≤ 0.42 且避开 z 2.2~7.6。
  8. 端车单侧无门与 +X 侧门叶互换（2026-11-28 补充，见 MAINT-20261128-07）：`51_crh3a.js` `crh3aCarGeos` 对带 x 偏移 `positions` 的端车门叶部件 `dlh2/drh2` 只用分组旋转（尾车再绕车中心转 180°），不再叠加 `positions` 与镜像 rotY，头车 -X 侧、尾车 +X 侧各恢复 2 门 4 叶；门叶侧别与滑动方向改为按变换后几何位置判定（x 符号定侧，占据门心哪一侧就往哪侧滑），不再依赖 `door_offset` 名称；`geoCache` 键加入 `cab` 标记，玩家车与 AI 车不再共用同一份头车几何。新增 tests/unit/crh3a_doors.test.js（148 项几何断言，接入 run-unit-tests.js）与 tests/crh3a_door_side_shot.js（车外垂直正拍关门/开门对比图）。实测：头/尾车各 8 叶覆盖双侧 2 门、中间车 12 叶双侧 3 门，全部叶片方向朝外、开门后门心露空；游戏内 `crh3a_door_shift` car0/car3 各 8 叶且 +X 侧位移由 -0.821 变为 +0.821；对比图中间车 +X（像素差 5.89%）与尾车 +X（9.75%）门洞打开。
  9. 车内侧门板挡死门洞（2026-11-28 补充，见 MAINT-20261128-08）：教训 8 修复后用户仍报门不开。真因：`door_in_left/door_in_right` 是带 door_offset 的车内侧门板（同 sh15 的 dil/dir），被当成静态门套留在内饰里，外叶滑开后门洞仍被内板盖住。处理：LEAF_PARTS 加入 door_in_left/right，建几何时按门位归组（int 标记），挂载时用 int 材质进 built.leaves 与外叶同循环滑动（静态门框 m_door_in 仍在内饰）；同步修正 routes.test.js 里「白名单不含 door_in_*」的旧断言与 crh3a_doors.test.js（每门每侧 4 叶：外 2 + 内 2，共 268 断言）。游戏内验证（puppeteer full51 起始站 doorT=1，站台侧同机位对拍）：门心像素开门=亮内饰 (189,182,178)、关门=门叶+深色门玻璃 (0,0,0)，三个门位区域均随开关变化；隔离渲染尾车 +X 像素差升至 15.27%。
- 剩余步骤与验收条件：MTR 声音包（shal_crh3a_a / _ancient）与粉色涂装变体未接；字体用系统黑体栈等效（原包 sc_shs_*.otf 共 16 MB 不内联）。待定项：项目自建司机室塞在模型车头内，前窗是模型挡风玻璃被 alphaTest 切出的锯齿小洞、米色墙板与车头形状不符而边角撕裂（方案待用户定：像 L11 一样隐藏项目司机室改用模型自带司机室，或为模型车头开平整前窗）；车内只有通道站客、无坐姿乘客；座椅贴图放大后呈水纹。车门验收：crh3a_doors.test.js 268/268（每门每侧外叶 2 + 内板 2），crh3a_door_shift car0/car3 各 8 外叶+内板、双侧各 4 叶，crh3a_door_side_shot 中间车 +X 与尾车 +X 关门/开门像素差 > 5%，游戏内门心像素 开=亮内饰/关=门叶。其余验收：typecheck/test:unit/check:docs 通过；crh3a_shot errors:[] 且 4 节车 4 门组；隔离渲染 4 车壳贴图全加载、涂装/车头/转向架/3 门目视正常；crh3a_displays 24 个动态面、车号画布墨迹 2257 px、电显 24834 px 且终到站正确；普通版与可读版构建通过。

## L042 切分并接入 2 号线蟠祥路·国家会计学院与国家会展中心 4 段真声报站

- 状态：已解决
- 更新：2026-11-30
- 涉及：`pa_audio/02号线/062_蟠祥路·国家会计学院_下一站.mp3`、`063_蟠祥路·国家会计学院_到站.mp3`、`064_国家会展中心_下一站.mp3`、`065_国家会展中心_到站.mp3`、`shanghai-metro/parts/61_pa_manifest.js`、`shanghai-metro/scripts/build_pa_manifest.py`、`shanghai-metro/tests/unit/pa.test.js`、`shanghai-metro/tests/regress_pa.js`。
- 实际处理：
  1. 用 `imageio-ffmpeg` 按 `44100 Hz / stereo / 128k` 切分用户提供的 2 号线报站音频为 4 段 MP3 存入 `pa_audio/02号线/`（`062`–`065`）。
  2. 在 `61_pa_manifest.js` 与 `build_pa_manifest.py` 移除 `'国家会展中心': '徐泾东'` 旧别名并写入 4 段实测时长与旗标（`蟠祥路·国家会计学院` 为 `TL`，`国家会展中心` 方向为 `浦东国际机场` 旗标 `L`），保留历史 `徐泾东` 文件与条目（总数 `1121`）。
  3. 同步更新 `pa.test.js`（条目 `1121`、独立命中与 `full2` 正反向非始发 `30/30` 覆盖）与 `regress_pa.js` 实机浏览器音频加载断言（修复汇总日志变量 `l2WestNeccFile` / `l2WestSnaiFile`），并重构建桌面端 `deploy/pa_audio/` 与小程序 `pa02-*.js`。
  4. 本次维护接收外部 `2号线/2号线/` 目录的 62 段新版 MP3，按清单顺序覆盖 `02号线/003`–`060` 与 `062`–`065`，保留 `061` 广兰路小交路片段；用 MP3 实测时长更新 `61_pa_manifest.js`，不改变其他线路的清单与别名逻辑。
- 剩余步骤与验收条件：本次 2 号线范围已验收——`typecheck` 202 文件 0 错、`npm run test:unit` 36/36 套件 12628 项断言、`npm run test:pa` 浏览器回归通过且 `ttsCalls=0/errors=[]`；普通版 `npm run build` 通过并校验 1123 段音频，小程序 `npm run build` 通过并同步 1049 段 PA。未执行可读版或发布打包。`npm test` 未进入业务测试，因 pretest 发现独立 11 号线工作区后续变更尚未纳入维护基线（`scripts/build_pa_manifest.py`、`tests/unit/pa_import.test.py`）；该阻塞不属于本次 2 号线变更。

## L043 接入 15 号线景洪路独立真声并实现顾村公园方向前导+正文零膨胀拼接

- 状态：已解决
- 更新：2026-11-28
- 涉及：`pa_audio/15号线/060_景洪路_下一站.mp3`、`061_景洪路_到站.mp3`、`shanghai-metro/parts/61_pa_manifest.js`、`shanghai-metro/scripts/build_pa_manifest.py`、`shanghai-metro/parts/60_audio.js`、`shanghai-metro/tests/unit/pa.test.js`、`shanghai-metro/tests/unit/audio.test.js`、`shanghai-metro/tests/regress_pa.js`。
- 实际处理：
  1. **入库景洪路真声并退别名**：无损封装用户上传的 2 段景洪路报站音频为 `060_景洪路_下一站.mp3`（`23.14 s`）与 `061_景洪路_到站.mp3`（`20.38 s`）存入 `pa_audio/15号线/`（保留 `045`/`046` 华泾西文件与条目）；在 `61_pa_manifest.js` 与 `build_pa_manifest.py` 移除 `'15': { '景洪路': '华泾西' }` 别名并新增 `"景洪路"` 条目，同步移除用户已于 `pa_audio/02号线/` 删除的废止 `徐泾东`（`001`/`002`）条目（清单总量 `-2 +2 = 1121`）。
  2. **修正标签与前导拼接清单（零额外 MP3 开销）**：修正 `锦秋路` 与 `丰翔路` 误标的 `dir: "顾村公园" → "紫竹高新区"`；逐条测得全线 29 个下行录制中间站第 3 静音槽正文起点 `bodyStart`（`5.99–7.15 s`）写入条目第 5 元，在 `PA_LINE_DIR_INTROS['15']` 复用已有 `001_顾村公园_下一站.mp3`（`[0, 5.82 s]` 为顾村公园终点前导、`[0, 1.75 s]` 为双柏路↔古浪路小交路纯叮咚前导）。`paPickClip('15', ...)` 在方向不匹配且含 `bodyStart` 时返回 `{ startAt: bodyStart, prefixClip }`（往紫竹高新区仍直播原声 `startAt=0`）。
  3. **双引擎两段拼接播放器（`parts/60_audio.js`）**：扩展 `_startPaItem` / `_playPaSegment` / `_onPaSegmentDone` 与 `_paBufCache`，在桌面端 `<audio>`（静音寻址 `seeked` 后放开 + `40 ms` 轮询精准截断 `endAt`）与小程序 WebAudio（`src.start(0, off, dur)` + 预解码下一段 + 保留 `_paBufEndAt` 支持 `pausePA`/`stopPA`）均实现无缝两段衔接。
- 剩余步骤与验收条件：已全部完成并验收通过（`typecheck` 148 文件 / 228 Store 字段 0 错、`test:unit` 21/21 套件 739 断言 0 失败——含 `pa.test.js` 50 项与 `audio.test.js` 25 项、`check:docs` 195 文件 8 文档；`regress_pa.js` 通过，`l15Jinghong` 校验 `060` + `001` 前导 `startAt: 6.37` 与 `061` 到站均无错且 `ttsCalls: 0`；`smoke` 通过；`build` 9307 KB、`build:readable` 9898 KB、1121 段校验及 `miniapp` 1047 段 PA / 84.25 MiB / 整包 93.0 MiB 均通过；见 `MAINT-20261128-12`、`MAINT-20261128-13`）。

## L044 小程序报站升级 Opus 14k VBR + Base91 + CSP 兼容纯 JS 解码器

- 状态：已解决
- 更新：2026-11-28
- 涉及：`shanghai-metro/parts/59_audio_synth.js`、`shanghai-metro/parts/60_audio.js`、`shanghai-metro/tests/unit/audio.test.js`、`miniapp/package.json`、`miniapp/.gitignore`、`miniapp/scripts/build-opus-decoder.mjs`、`miniapp/scripts/build-pa-audio.mjs`、`miniapp/scripts/sync-parts.mjs`、`docs/FILE_LAYOUT.md`。
- 实际处理：
  1. **Base91 零转义编解码与统一载荷入口（`parts/59_audio_synth.js`）**：新增 `PA_BASE91_ALPHABET`（不含 `"`/`'`/`\`）、`encodePaBytesToBase91`、`decodePaBase91ToBytes` 与 `decodePaPayloadToBytes(payload, enc)`，兼容旧 Base64（默认）与新 `'b91'` 分块。
  2. **原生优先 + 纯 JS Ogg Opus 回退解码（`parts/60_audio.js`）**：升级 `_loadPaJsPayload` 为 `{ payload, enc }` 回调契约；新增 `_loadOpusDecoder()` 与 `_decodePaAudioBytes(bytes)`——优先调用原生 `ctx.decodeAudioData()`，若检测到 `OggS` 魔数且原生解码抛错则按需懒加载 `window.__PA_OPUS_DECODER_URL__` 解码写入 `AudioBuffer`；同步接入 `_startPaJsItem` 与 `_prefetchPaJsBuffer` 缓存链。
  3. **CSP 兼容纯 JS `libopus 1.4` 解码器与 Opus 14k 管线（`miniapp/`）**：`opusscript@0.1.1` 作为 `devDependency`（不进主包），新增 `build-opus-decoder.mjs` 静态改写 embind `zb()`/`yb()`（构建期断言零 `Function`/`eval`），输出 `public/assets/opus-dec.js`（解析 `OggS`/`OpusHead`/`preSkip`/`granulePos` 与每样本 16-bit LE 解包）；升级 `build-pa-audio.mjs` 为 `opus-mono-24khz-14k-voip-hp80-jsb91-v1`（`libopus 14k VBR voip` + `Base91`），`sync-parts.mjs` 注入 `__PA_OPUS_DECODER_URL__`。根目录 `pa_audio/` 1,121 段 128k 原始 MP3 零改动。

## L045 3 号线列车移植 GTA SA 模组（DFF/TXD → 项目车壳）

- 状态：已解决
- 更新：2026-11-28
- 涉及：新增 `shanghai-metro/scripts/convert-l3.js`、`scripts/dff_decode.py`、`scripts/dff_simplify.py`、`parts/51_l3.js`、`parts/51_l3_data.js`、`tests/l3_shell_shot.js`、`tests/l3_door_shot.js`、`tests/l3_door_geom.js`、`tests/l3_ingame.js`、`tests/unit/l3_train.test.js`；修改 `parts/50_train.js`、`parts/10_data.js`、`official/build_network.js`、`parts/12_network.js`（生成）、`scripts/run-unit-tests.js`、`tests/unit/routes.test.js`。
- 实际处理：
  1. **二进制解码（`dff_decode.py`）**：按 librw GTA SA 布局读 clump/frameList/geometryList/atomic，帧层级行向量烘焙，TXD 按 D3D9 原生结构解码 DXT1/DXT3/DXT5/ARGB 并缩放到 ≤512 PNG。
  2. **减面（`dff_simplify.py`）**：Blender 后台按部件预算 Decimate（头车 16k / 中间车 12k，下限 24 三角），逐部件导出紧凑 JSON。
  3. **坐标与车门（`convert-l3.js`）**：GTA 左手系 `(x, z, y)` + 绕向反转 → 项目右手系，宽 3.0 / 长 22.8 / 地板 1.08；`dveri` 拆 4 门/侧 × 2 叶并居中门组（0.3775 m）。
  4. **运行时接入（`51_l3.js` + `50_train.js`）**：`l3BuildCar` 头车 freight、中间 freibox、尾车 freight 镜像；`buildCarL3` 分流、`l3UpdateDoors` 按 doorT 滑移、`CAB_CFG.L3`、隐藏项目通用司机室与内饰；3 号线 `model: 'AC03' → 'L3'`。
- 清理：一次性排查脚本（`.l3_*` 探针、`l3_probe.js`、`l3_door_dbg.js`、`l3_leaf_dbg.js`、`l3_door_shot.js`）与旧 `scripts/dff_textures.py` 已删除，仅保留可复用的 `l3_shell_shot.js` / `l3_door_geom.js` / `l3_ingame.js` / `l3_cars_dbg.js`。
- 剩余步骤与验收条件：已完成。验收：`npm run typecheck` 0 错；`run-unit-tests` 21/21 套件 739 断言 0 失败（含新增 `l3_train.test.js` 11 项）；`tests/smoke.js`、`tests/regress_modules.js` 均 `errors: []`；`tests/l3_shell_shot.js` 隔离渲染 238 壳 mesh / 98 贴图命中 / 0 页面错误；`tests/l3_door_geom.js` 每车 8 门且门叶覆盖 1.46~1.48 m。

- 剩余步骤与验收条件：已全部完成并验收通过（`typecheck` 148 文件 / 228 Store 字段 0 错、`test:unit` 21/21 套件 741 断言 0 失败——含 `audio.test.js` 27 项与 `pa.test.js` 50 项、`check:docs` 195 文件 8 文档；`regress_pa.js` 与 `smoke.js` 通过；`build` 9312 KB、`build:readable` 9903 KB、`1121` 音频校验；`miniapp` `npm run build` 产出 `assets/opus-dec.js` 581.9 KB、1,047 段 Opus 14k VBR + Base91 压制 `336.62 MiB → 45.95 MiB (13.7%)`、整包 `1,052` 文件 **`55.3 MiB`** 较原 `93.0 MiB` 缩减 `37.7 MiB`；在保留小黑盒严苛 `<meta http-equiv="Content-Security-Policy">` 实测中，`001_顾村公园`+`060_景洪路` 原生 `decodeAudioData`（`seg0Dur: 49.01, seg0EndAt: 5.82, prefetchedDur: 23.1`）与模拟 iOS 强退走纯 JS `opus-dec.js`（`dur: 23.1, sr: 24000, rms: 0.1125, peak: 0.6143` 及 `001_莘庄` `dur: 27.39, rms: 0.1056`）均零 CSP 错误通过；见 `MAINT-20261128-14`）。


## L046 修复 3 号线移植车壳进游戏全黑（NaN 颜色 / 无内饰光源 / 单面外壳）

- 状态：已解决
- 更新：2026-11-28
- 复核说明（2026-11-28）：以下保留首轮诊断与亮度记录；其中 NaN 归因已由 L047 更正，当时检查未覆盖颜色往返、重复 LOD 与司机台默认隐藏。当前截图问题及未复现的整块遮挡，以 L047 的待验证状态为准。
- 涉及：`shanghai-metro/scripts/convert-l3.js`、`shanghai-metro/parts/51_l3.js`、`shanghai-metro/parts/50_train.js`、`shanghai-metro/tests/unit/l3_train.test.js`、`shanghai-metro/tests/l3_bright_check.js`、`shanghai-metro/tests/l3_ext_check.js`。
- 实际处理：
  1. **颜色兜底**：转换器读材质时对 r/g/b 做 `Number.isFinite` 校验，异常值回落 200,200,200；并按源部件名标记内饰（salon/pol/sid/fire/stekla/pult/kabina/TV/Torus/invalidka/kryshki/dno）与司机台部件。
  2. **内饰补光**：`l3Mat` 对内饰材质加自发光（贴图 emissiveMap、纯色 emissive=color），客室两盏 + 司机室一盏点光；强度按 1 号线对照标定为 0.08/0.06 与 1.6/2.2。
  3. **双面渲染**：L3 材质统一 `DoubleSide`，车内不再看到背景。
  4. **司机室策略**：头车隐藏项目 3D 司机室、使用模型自带司机室，眼位落在隔板（z 约 8.8）与操纵台（z 约 9.2）之间的空腔，并补一盏司机室点光。
- 剩余步骤与验收条件：已完成。验收：`tests/l3_bright_check.js` 离屏 1 号线均值 56.6 / 暗像素 7.1%，3 号线均值 137.9 / 暗像素 6.8%（修复前 9.0 / 79.0%）；`tests/l3_ext_check.js` 车外均值 51.6；`run-unit-tests` 21/21 套件 741 断言 0 失败；`smoke`、`regress_modules` 均 `errors: []`。

## L047 修复 3 号线颜色链路、远景重复车壳、透明贴图与 AI 补光

- 状态：已解决
- 更新：2026-11-28
- 涉及：`parts/51_l3.js`、`parts/50_train.js`、`parts/71_scene.js`、`scripts/convert-l3.js`、生成的 `parts/51_l3_data.js`、`tests/unit/l3_train.test.js`、`tests/regress_l3.js`、`package.json`、`tests/README.md` 与两种 HTML。
- 实际处理：
  1. 材质键保留 RGB 数组；纯色显式按 sRGB 转线性，自发光沿用同色。所有贴图使用 alphaTest=0.45，玻璃继续保留自身 opacity 且不写深度。
  2. 转换器排除 `_vlo` 远景部件并写入每辆车的 `excludedLods` 元数据；修正 RwRGBA 拆色。从原 DFF/TXD 经 Blender 唯一转换入口再生成数据，未手改模型 JSON。
  3. 轻量 AI 暂不创建客室点光；完整内饰或接管时通过幂等函数恢复原定补光，不叠加通用内饰。将 L3 放入共享渲染资源根，重载时保留缓存几何、材质与纹理。
  4. 默认保留模型司机台；按座椅顶 y≈2.51 和操纵台 z≈10.38~11.26，将眼位移到座椅上方、椅背前方，并用真实视线射线检查近处遮挡。
  5. 增补真实 Three.js 单测与浏览器回归，并将 `test:l3` 接入默认 `npm test` 链；站台、客室、驾驶室 PNG 留在被忽略的 `shots/`，追加桌面合成器 1/0.82/0.62 三档 DRS 黑面检查。
- 已执行：针对性单测 29 项通过；21/21 单元套件通过（757 断言）；静态契约检查通过（未安装 tsc，使用仓库内置检查器）；模型重生成为 44612 三角、30 张贴图。浏览器上车/接管/重复重载及三视角回归通过且已目视复核，初始探针 scene 点光 216 盏、固定种子回归 scene 点光 21 盏（14 列轻量 AI 均不创建客室灯），238 项共享 L3 资源未被误释放；驾驶室恢复后修正椅背遮挡并复核。
- 验收结果：`npm test` 完整链退出 0，含 21/21 单元套件（757 计数断言）、维护机制 14 项、全部默认浏览器回归与 1/4/16 号线金标准（diffs 均为空）。`npm run build` / `npm run build:readable` 均通过，各核对 1121 个音频文件。最终三视角均值为站台 65.17、驾驶室 75.58、客室 59.35；DRS 1/0.82/0.62 的合成图均值约 65.8，暗像素比例 10.6%~11.0%，无页面错误。两次重建几何 252→204、纹理 59→59，238 项共享 L3 资源均未错误释放；这些是对象数，不是显存字节。
- 后续闭环：首轮未定位的整块遮挡经用户补充仰头/低头截图后，确认为侧墙广告图面装在背板外侧，按 L048 修复并通过同机位前后对照、两侧标牌射线及六俯仰视图验收。上述 757 断言是首轮历史值，本轮完整链为 758。小程序未重建、未执行设备实机 GPU 回归。

## L048 修正侧墙广告与出口牌的朝内图面深度

- 状态：已解决
- 更新：2026-11-28
- 涉及：parts/42_stations.js、tests/unit/repairs.test.js、tests/regress_l3.js、tests/README.md、本组文档、普通/可读版生成 HTML，以及 miniapp 同步生成的 src/parts.bundle.js、index.html、public 音频/解码器和 dist。
- 实际处理：仅将广告图面移至 SIDE-0.245、出口图面移至 SIDE-0.165，即各自朝内背板表面前 5 mm；不改变机壳尺寸、材质、相机、步行碰撞或车体。
- 针对性验证：新增真实几何射线单测，对左右 8 块广告和 4 块出口牌，在站台旋转/平移及合批前后检查第一命中为对应贴图；旧源码首个广告命中无贴图背板而失败，修复后 repairs.test.js 13 项通过。
- 最终验收：新普通版通过真实 F 键进入步行，普通网格射线检查两侧全部 12 块标牌；广告/出口最近距离分别 0.695/0.775 m，均先命中图面。两侧近墙三俯仰共六张直接渲染图已目视复核，平视中央纯黑占比均 0%；原排查机位前后三条射线由背板改为图面，右侧黑板恢复公益广告。
- 构建与测试：npm run build、npm run build:readable、完整 npm test 均退出 0，21/21 套件 758 计数断言、三条金标准 diffs=[]，无页面错误；docs:record/check:docs 在最终回填后重验。
- 小程序补充验收：MAINT-20261128-20 运行 miniapp/npm run build（内含 sync），生成版本 1.3.0、SDK 0.9.9、1052 文件、60.3 MiB 的本地包；同步源码中确认 SIDE-0.245 / SIDE-0.165。移动模拟实际加载 dist，39 交路菜单与 SDK/存储桥正常，上海南站两侧 12 块标牌均先命中图面，移动 MSAA 开启且 medium 不走后期，平视中央纯黑占比 0%。概览和三俯仰截图已目视复核；errors=[]、bad=[]，发布包 runtime gate 保持原样。
- 剩余项：本缺陷本地三端同步已完成；不声称射线排除了全部设施实例，也不把人工俯仰复核说成自动像素断言。默认落点与长椅重合属既有独立问题，本轮未动；未上传提审，设备实机 GPU 与真实小黑盒宿主回归未执行。

## L049 默认构建小黑盒小程序和普通版，可读版不再生成

- 状态：规则已落地
- 更新：2026-11-28
- 涉及：根 AGENTS.md、README.md、docs/ENGINEERING.md、docs/FILE_LAYOUT.md、shanghai-metro/DEPLOY.md、L048 后续约束及本组维护文档。
- 实际处理：默认构建范围固定为小黑盒小程序和普通版，两端均须完成；可读版不再生成。停止执行直接可读版构建命令和会间接生成该版的 package:deploy/package:upma；缺失不补建，保留历史脚本与证据。
- 双端命令：在 miniapp/ 执行 npm run build（包含 sync 和 hb-sdk build），在 shanghai-metro/ 执行 npm run build；小程序构建不再以共享 parts 发生变更为前提，桌面构建不能替代它。
- 验收条件：活跃默认步骤同时包含小黑盒小程序和普通版；两端既有构建命令均退出 0；可读版根 HTML 保持缺失、既有 deploy-readable/index.html 保持原哈希；维护机制测试与文档门禁通过。
- 上轮验收（MAINT-20261128-21）：维护机制测试 14/14、文档门禁和普通版构建通过；当轮未重建小程序。该轮记录保留为历史证据，不替代当前双端构建验收。
- 本轮验收（MAINT-20261128-22）：维护机制测试 14/14 通过；两端 npm run build 均退出 0。普通版 14670 KB、校验 1121 个音频；小程序同步 52 分片、1047 段 PA，SDK 0.9.9 生成 version 1.3.0、1052 文件 / 60.3 MiB 本地包。可读版根 HTML 仍不存在，既有可读版部署 HTML 哈希未变；npm 脚本与桌面构建器哈希保持原样。文档基线、旧规则搜索和差异检查通过。
- 剩余步骤：本次范围已完成，最终回填后再次记录并检查维护基线。保留 Vite 大 chunk 非阻断警告，未调整阈值；本轮未重复业务全量测试、浏览器或设备实机回归，未上传提审或部署。

## L050 用连续速度包络和实际动力反馈消除 ATO 牵引/制动振荡

- 状态：已解决
- 更新：2026-11-28
- 涉及：`shanghai-metro/parts/72_physics.js`、`tests/unit/bodychain.test.js`、`tests/regress_ato_full.js`、`package.json`、`tests/README.md`，以及审阅后生成的三条数值快照。
- 实际处理：
  1. 用减速度沿里程积分求速度平方包络：近站 0.32m/s²，20→80m 内线性过渡，远段普通 0.65、高速 0.72m/s²；含停车偏移与执行滞后余量。取消相互矛盾的固定 req 制动门槛和16m独立控制分段。
  2. 从现有 `accelFromTraction` 读取同车型、质量、坡道、黏着下的惰行/满牵引/满制动能力，用实际执行器出力预测0.65秒后的速度，叠加连续减速度前馈与速度反馈后换算到有符号手柄。制动未缓解时保持惰行，安全制动优先；零授权、门联锁及 ATP 仍覆盖牵引。
  3. 对下降中的 ATP 曲线/信号/跟车包络增加安全减速度前馈，避免只等速度误差累积触发保护；高速线路仍跳过不适用的恒加速运行图反解。
  4. 真实车链组合测试覆盖正反向、±20‰、三难度、80/120/160/430km/h；强化原浏览器脚本，在实际120Hz车链子步采样并断言两秒内无P/B/P/B、命令≤100%、六站门联锁精度、零ATP与EB，接入默认 `npm test` 和 `test:ato`。
- 已验证：105项车链（新增下坡下降限速与全距离两秒内无四次指令交替），前次22/22套单元809计数断言、静态契约通过；浏览器116520子步无抖动、无ATP/EB，六站误差约0.10m；磁浮运营日终到结算和完整品质专项恢复通过；16号线大站车15.74min、峰值98.2km/h、最大牵引100%、跳停正确、errors=[]。
- 快照审阅：三线站数/站序与100分停车评分不变，最大误差约0.10m且不超过原0.5m联锁标准；full1/full16末站相对控制器调整前的工作区基线分别+0.508/+0.225s，full4提前4.816s。按 full1/full4/full16 顺序，能耗34.689→34.026、61.915→59.736、38.375→37.467kWh，分别降低约1.9%/3.5%/2.4%。这些变化来自连续出力替代脉冲制动及约0.08m目标偏移；只在独立审阅确认后重生快照，保留1e-3容差与全部有效性断言。
- 基线来源：上述“旧”是 MAINT-20261127-01（第698–701行记录）的既有工作区快照，不是 git HEAD。HEAD 能耗33.823/63.199/38.447先经该次历史维护变为34.689/61.915/38.375，再由MAINT-29/30的连续控制变为当前快照，不能把两段差异全归因于当前修复。MAINT-31复测期间锁定三份既有JSON的SHA-256，不再次更新基线。
- 当前复核（MAINT-20261128-31）：当前 parts 重新构建后的 regress_quality.js 原磁浮终到结算断言完整通过，golden.js 不带 --update 的三线比较全部 diffs=[]，105/83/35 项车链/动力学/ATP单测均通过。该核查阶段沿用已实现的控制器与已审阅快照；随后L052补齐真实磁浮的空间/时间限速预告。MAINT-20261128-32最终普通版构建及完整npm test退出0，实际小程序包正常终到且ATP/EB均0，双端构建通过，当前车链/动力学/CBTC为118/83/49项。历史试验失败保留在 MAINT-23/25/26/27/28，均由本方案替代。

## L051 修补 L3 导入几何的异常法线并检查后期帧

- 状态：已解决
- 更新：2026-11-28
- 涉及：parts/51_l3.js、tests/unit/l3_train.test.js、tests/regress_l3.js、tests/README.md、本组文档与自动基线、普通版及 miniapp 同步构建产物。
- 实际处理：新增 l3RepairNormals，在共享几何首次装配时检查每个法线；只对零或非有限法线从相邻三角面计算恢复方向，无有效邻面则用单位向上兜底。原有效法线、几何顶点、颜色、门叶和相机不改，修复结果进入既有缓存，临时回算法线的几何及时 dispose。未手改内联模型数据，未关闭或改写后期效果。
- 针对性验证：真实 Three.js 装配的头车/中间车/镜像尾车/门叶均检查非零有限法线，另覆盖有效法线与属性身份保持、缺失法线、NaN/Infinity、孤立顶点及幂等。新增断言修复前 29 通过/2 失败，修复后 37 通过。浏览器原黑机位源 HDR NaN 594→0、Bloom NaN 388800→0、整屏纯黑恢复正常（均值 39.73）。
- 位姿回归：既有 regress_l3.js 扩展两侧车头 6 帧及玩家/轻量 AI 固定观察点进站各 6 帧，逐帧检查源 HalfFloat 和 Bloom 的 NaN/Infinity，18 样本全部为 0；最终合成图均通过且代表截图已目视复核。进站通过 snapTrain/train.update(dt=0) 采样，不声明连续物理时间验收。上车、接管、重复切线、三档 DRS 和侧墙标牌回归仍通过。
- 双端验收：普通版 npm run build 校验 1121 段音频并更新根 HTML/deploy；miniapp npm run build 经 sync 同步 52 分片、1047 段 PA，生成 1052 文件/60.3 MiB 本地包。844×390、DPR=2 的实际 dist 移动模拟通过精细后期 12 样本和标准 MSAA 1 样本，HDR/Bloom 非有限分量均为 0，errors=[]、bad=[]，发布包 runtime gate 未改，移动截图已目视复核。
- 历史边界与后续：MAINT-20261128-24 的黑屏交付当时还存在磁浮终到结算与数值金标准失败；其后由 L050 连续 ATO 控制及审阅后的快照处理。MAINT-20261128-31 已重新构建并独立确认原磁浮/品质断言与严格三线比较恢复通过，MAINT-20261128-32最终完整npm test已退出0，L3后期回归与磁浮/金标准均通过。实机 GPU、真实宿主和上传提审未执行，可读版未生成。

## L052 统一限速目标预测并补齐真实磁浮零干预验收

- 状态：已解决
- 更新：2026-11-28
- 涉及：parts/49_cbtc.js、parts/72_physics.js、tests/unit/cbtc.test.js、tests/unit/bodychain.test.js、tests/regress_quality.js、tests/README.md、L050/L051后续验收、本组文档与双端构建产物。
- 空间修复：CBTC以v²/(2aSafe)+两次反应距离和安全余量决定预告范围，最低900m；坡度、安全减速度及实际运行方向同源，曲线/前车/固定信号/站端/反位道岔使用同一范围。路线采样止于真实前方，防止异常速度造成无界循环。
- 时间修复：抽取slowzoneSpeedAt，原2.5s宽限、3km/h/s下降和目标封底语义保持；ATO同时预测车速和未来有效限速，到期前只收紧目标。未来时间限速低于当前静态限速时也提前接管，前馈依据实际有效最小目标差分，不额外叠加坡道；空间限速下降更强时保留其前馈。无新增持久G状态。
- 测试强化：8个远方高速目标用例修复前全失败；原CBTC35项加高速8项/时间边界6项为49项。真实车链新增6个时变限速工况和7个精确控制边界，计数初始化0并严格等零，共118项；原品质专项的CF终到断言后新增ATP/EB等零，未放宽原断言或1e-3金标准容差。
- 实际车型结果：移动实际dist终到停车误差+0.095396m、results/intermission/logLen1、门回路导通，7次SBI→0、EB0、errors=[]、bad=[]，runtime gate发布文件保持原样；桌面强化品质专项通过。
- 最终验收（MAINT-20261128-32）：正式普通版npm run build && npm test退出0；维护14/14、其余21/21套单元835计数断言，全部浏览器场景及强化品质专项通过。full1/full4/full16仍按1e-3严格比较，diffs=[]、errors=[]，三份金标准SHA-256未变；普通版根HTML与deploy哈希相同。miniapp经既有sync同步52分片/1047PA/178桥接符号，正式构建1052文件/60.3MiB；实际移动包CF零干预终到通过。独立只读审查无阻断。本次功能范围已完成，最终文档基线检查（205个源码/配置、8份活跃文档）和限定范围差异检查均通过；可读版未生成，未上传或部署，实机GPU与真实宿主未验证。

## L053 原样移植16A02车体、三涂装、原LCD与54段牵引采样

- MAINT-11实际验收：目标语法/106音频单测/正式追加与静态契约均exit0；真实AudioContext暂停900ms后新夹具等到.621333s音频（1530.1ms墙钟）通过，标准用例等到.6s音频通过，motor/legacy=0且暂停清空采样。恒.05 legacy反例仍exit1，错误携真实settled证据；未扩大5400ms预算或.001阈值。测试新SHA80529d279bbaa1b5bf63eee7fd8c3de13a749828e88e06c48adabe7be37f37e7；本轮HTML/dist、P4源码/夹具和golden受保护SHA均未变。
- P4收尾音频夹具处理（MAINT-20261130-11，验证中）：tests/regress_l16_miniapp.js保留40次120ms真实解码/声源检查，600ms淡出改按AudioContext.currentTime推进；总墙钟预算仍5400ms，超时报告context状态/audioSeconds/wallMs，原.001互斥与暂停零声源断言保留，成功报告返回settled证据。原测试/首败及只增诊断的两次通过日志独立保存；用同一真实暂停900ms故障做旧夹具红/新夹具绿，并注入恒定.05 legacy增益要求新夹具仍失败。业务parts、生成器、正式产物及golden均不变；新fixture源与维护文档需交付，探针/截图/日志只在受忽略shots/ignored。
- 状态：已解决
- 更新：2026-11-30
- 实际处理：原包78文件保存至shanghai-metro/assets/l16-source；新增三个独立转换器与51_l16/51_l16_lcd/59c_l16_audio运行时及内联数据。Train按L16分流原车壳、内饰、塞拉门；原模型司机室可见，项目通用司机室隐藏且不重复叠内饰。16号线门位与slots同源为[-8.125,0,8.125]，Express-16A长24m/宽2.5125m、YF1.1775使原轮底准确落在轨顶0.24m，保留原自重参数、牵引、制动、限速和安全联锁；可见乘客按原门厅锚点布置，不伪造空气座椅。
- 状态契约：Train构造保存destination与本班次serviceKind，玩家与AI分别读取自己的列车/班次状态；标准与大站车采用原n/e涂装，d原资源保留但不擅自新增交路。setDestination同步LCD；AI轻量客室在上车时补原内饰和显示，重复补全不叠加。
- LCD与声音：原draw.js绘图函数经静态语法转换和AWT兼容层执行，保留原字号/颜色/中英5秒与右屏5/10秒周期，四字体离线内联。采样按MTR固定版本每0.8m/s档位依0a/0b/0c到8c排列，原Vorbis字节不变；WebAudio交叉淡化替代宿主短音触发，屏蔽既有电机母线防叠音。暂停、切线、静音与重建停止采样。
- 审阅补齐：原62个part.display面（26 DESTINATION/36 NEXT_STATION_UK）保持position/normal/UV/index，以额外属性消费padding和Canvas采样，同列共享6画布，随列车销毁；原中英颜色、滚动与语言模板保留。头灯按车体实体前端，不再用线路dir二次翻转；LCD优先实际activeService/ai.service.served，普通AI接管前后站表不变。终点在途文案保持固定上游2525e231的原isTerminating规则，不擅自添加arrived门槛。
- 已验证：模型最终2575/0、LCD64单元/66含真Canvas、音频106/0；25/25全单元套通过，1020可计数断言（模型嵌套计数独立报告）；typecheck170文件/228字段（内置静态检查，无tsc）。三生成数据再生SHA一致，1121桌面PA/1047小程序PA保留。
- 新增物理载荷边界（MAINT-20261129-02）：`passengerCount.total`只表示实际绘制乘客样本；新增`operationalPaxCount`只供16A02动力质量使用，来源为独立的旧AC16确定性兼容计数器。reset/客流刷新写快照，内饰补全/普通视觉重绘/控制权移交不写快照；运营日接管存档可选记录并恢复六车值，严格校验，旧v2存档缺少此字段仍可通过原迁移路径恢复。
- 验收证据：旧基线full16 05:49:30人数76人与模型可见样本15人分离后，物理质量回到232712kg、能耗回到37.467kWh；L16真实浏览器专项与legacy count 8项、存档51项测试通过；full1/full4/full16严格diffs均空，未改JSON或1e-3容差。
- 最终验收（MAINT-20261129-02）：正式普通版和miniapp sync构建退出0；桌面16A02专项、miniapp移动分支专项及完整`npm test`均通过；全链strict golden unchanged/diffs=[]；修复后的full16物理载荷与旧快照一致。最终文档哈希由本记录的`docs:record`生成。设备实机/GPU、上传部署提审、可读版不在本次范围。

## L054 16A02驾驶室视角、仪表台与客室LCD深度隔离

- 状态：已解决
- 更新：2026-11-29

- 实际处理:`51_l16.js` 增加L16专用紧凑驾驶台，复用既有ATP/HMI/TCMS 560×350 Canvas和19个控制绑定；眼位固定为`(0,2.60,11.50)`，设备范围锁定在原司机室`x±1.125、z10.75..12.6875`内。L16前脸/灯片按外向面分流，驾驶内侧改用中性材质，未改原始模型资产、涂装或生成数据。`50_train.js`只对L16分流设备构造，`75_view.js`在cam0显示、步行/自由/外视角隐藏。
- LCD修复：`51_l16_lcd.js`将动态槽位面沿真实Three法线向客室偏移2mm，保留polygonOffset并改FrontSide；原始槽位、UV、倾斜面和两张Canvas纹理不重绘、不降采样。
- 定向验收：`node tests/unit/l16_model.test.js`2611/0；`node tests/unit/l16_lcd.test.js`66/0；`node tests/unit/l16_load.test.js`8/0；`npm run typecheck`172文件/228字段、errors=[]。真实Puppeteer源码响应替换探针确认正视/低头`cabVisible=true`、三屏可读、外视角`false`、artifact SHA不变。
- 最终验收：普通版39171KB、1121段音频校验与miniapp 1052文件/84.2MiB构建均通过；`npm run test:l16`、`npm run test:l16:miniapp`、`npm test`均通过，full1/full4/full16严格`diffs=[]`且未更新golden/容差；`check:docs`与MAINT-20261129-03基线记录通过。未生成可读版、未部署/上传/提交，真实设备GPU与Heybox宿主仍未验收。

## L055 上海地铁全网车站装饰资源分阶段接入方案

- P4本地验收收尾（MAINT-20261130-10/11）：完整源门体与两端26服务/532站、生命周期/回退、100图既有逐图证据、默认与移动追加、正式双构建均已完成，详见L058与L053；本条全网接入仍保持待验证，剩余P5完整124服务方向/真实GPU/Heybox/p95及公开授权不因P4结案而视为完成。
- 状态：待验证
- 更新：2026-11-30
- 实际处理：新增[SHMETRO全网接入计划](SHMETRO_INTEGRATION_PLAN.md)，列出21类线路/39交路/532线路—站点的范围、来源与权限状态、公共转换/缓存/配置文件职责、P0—P5执行顺序、7模板和专有车型矩阵、业务契约与回退、全网及双端验收。MAINT-20261129-05开始实施P0/P1：来源/依赖/覆盖基线、独立转换器、运行时共享缓存和可回退装配；车站实际替换仍由后续P2—P4负责。
- 计划约束：导向/材质/售票机先行，闸机/安检其次，PSD及半高门最后适配；原包没有扶梯整机模型，保留现有垂直交通。项目动态站名/方向/ETA、票务扣费位置、门位/停车标/限界和物理载荷由原系统控制；不得按Minecraft方块间距铺门或把静态监视器图当实时视频。
- P1所有权：静态几何/材质/贴图按资源ID共享且懒创建；动态Canvas/门面按装配独占。释放装配不清共享缓存，有活动装配时拒绝清空库；显式旧外观回调沿用原场景共享资源所有权。分类禁用、缺资源和解码失败都有可检查原因；异步多贴图失败只允许assembled→fallback一次，不重复调用/销毁已经生效的旧外观。选择器按站点→线路/站型→默认，P1默认保留原实现；runtime/profile组合测试36项通过，包含源V-up UV与PNG flipY=true的跨加载器约定。
- P0/P1冻结结果：713文件来源账本/710原字节保留/3字体排除，raw确定性再生完整33输出，逐文件SHA、派生回执、独立几何/PNG和原station-kit门禁均通过；6代表资源不是全网实装。完整单测30/30套、1326可计数断言通过，软件基线每线3—4帧只作粗测。
- 双端构建：普通版与miniapp既有sync链均完成，原station-kit与新来源校验持续执行；未生成可读版、未上传部署。
- 最新P1产物结果：普通版专项退出0；miniapp移动分支专项首跑GL1282偶发失败已保留，未改代码/产物的诊断与正式复跑退出0，六款实渲染、十轮缓存、动态面释放和禁用回退通过。该GL根因未证实，不用复跑通过冒称已修复；软件稀疏p95及真实宿主仍未验收。
- 本轮验证闭环：npm test及追加test:mobile/test:l16:miniapp串行退出0，维护15项+默认单测29套/1311可计数断言、全部默认浏览器链通过；三金标准diffs=[]且原文件SHA未变，未改容差。验证缓存只保留可再生路径及稳定测试入口，不用ignored截图/报告硬链接让干净工作区构建依赖本机缓存。
- 后续范围：P2—P4按全部适用站推进，P5逐交路/变体/方向/全站验收。公开随项目分发原资源前确认对应授权，其余独立准备不因此中止。
- 验收条件：覆盖报告无漏线/支线/站点，所有回退有原因，几何/UV/材质与碰撞有效，门开无遮挡/关门闭锁、导航可达、TVM可用、PIS动态正确；缓存循环稳定且性能达到实测预算；相关及完整默认回归、双端构建和文档门禁通过，1/4/16金标准不变。计划校验不代表上述实施验收已执行。

- P2续作（MAINT-20261129-10，浏览器验收前）：13件资产在原预算内，独立P2规则与36适配器接入全部buildStation；TVM按原包-X面适配旧+Z且源顶点落原碰撞包络，动态文字保留当前服务/站表。surface按站局部坐标投影避免拼缝错相；完整matrix保留倾斜牌贴面；资源所有权覆盖动态实例缓冲、源文字材质/Texture及合并后UV回退。新站景16组、P1runtime36项及完整业务33/33套（1409可计数断言）通过，来源/再生/预算门禁通过；两处旧merge VM夹具只补新依赖并保留原断言。原P1/GL使用独立library，真实全532站景/逐TVM入口、10轮释放、正式双端及完整浏览器链待回填。

- P2浏览器门禁修正（MAINT-20261129-11，验证中）：将checkpoint的页面原生GL采样与Node驱动消息聚合分开读取再合并，保留codes=[]、hasErrors=false、contextLost=false强断言；原先visited0的首败报告以独立副本保留。首个GL修复只在P2回归脚本；后续诊断轮在18/26服务实建511组合、478站通过时暂停并保留报告，定位高架亭楼梯落点比地坪高1.52m，BFS独立1.2m过滤与原生walkLevelAt/clamp契约不一致。新增80调试桥只公开既有walkLevelAt，回归种子用原生分类再经真实clamp选地坪；73导航算法/容差、TVM/楼梯锚点与碰撞都不改。加入原生分类正反例和地坪钳制后17组站景单测通过，余下定点与全网/双端/完整链待执行。

- P2原生入口续验（MAINT-20261129-12，本地最终验收完成）：不移动售票机/楼梯/碰撞；把73原生enterWalk局部出生坐标计算提取成纯helper并仍由原入口消费。P2平台roots同时接收原设施与当前方向原生出生点，原生点必须经prepareWalk/实际clamp、原floor与clear筛选，且不允许楼梯唇口的半径跳种；站厅继续使用真实walkLevelAt与地坪clamp。设施优先避让只针对真实设施，不误把普通出生点当成操作优先区。实际执行原enterWalk与共享helper的三站型/正反向/窄站台/zLand一致性及无设施/隔断/入口封堵反例；保持逐TVM原前向碰撞/nearest/本站购票断言，最终只将原生入口连接至<.46m相邻网格，按不超过.05m步进验证整段clear，保持楼梯旧逻辑；近墙与入口封堵反例、station18/18及业务33/33套通过。正式普通版和miniapp sync构建、两端各532配置/实际场景/26服务/21类线路原生输入/10轮资源所有权/两类回退全部通过，P1两端专项、完整npm test及mobile/L16-miniapp追加链退出0，golden严格diffs=[]且原SHA保留。补拍和实际读取两端可交互点TVM正面及下沉站模板，7模板有视觉证据；最终记录为P2本地验收完成，后续阶段、真实GPU/Heybox、足量p95、公开分发授权和L056内部根因维持原边界。

- P3开工（MAINT-20261129-13，实施中）：并行推进原归档设施转换、独立P3配置/站景装配和全网双端验收；沿用原共享缓存与释放，新增设施必须登记真实碰撞。按现有站厅包络筛选位置，保留宽通道、售票与上下楼路径；三代闸机作为明确的项目美术配置和站点覆盖项，不按线路年代冒称逐站还原。P2接口和P4门位保持原契约；验收以实际装配、完整导航/票务快照、回退与十轮释放报告为准，尚未运行的内容不计通过。已实现35独立P3规则/37纯布局与批量装配/42原柜锚点及开放fallback/80独立检查入口，两端既有CommonJS扫描无需改构建桥；共享34及原69释放保留。来源转换及18件预算通过、49来源/118validator负例和业务34/34套通过；原12柜missing/禁用/同步异步双失败的碰撞与释放纳入永久设施unit。末轮23组/11099断言及正式双构建已通过；首轮普通版532实建仅罗山路换乘检查失败，生命周期/三代/移动端/默认全链未完成。MAINT-20261129-14只修P3探针的outerPlat原生xOff±.86双通道候选，原42长站中线立柱与44客流分流都保留；新增中线拒绝/双侧可达/整廊封堵反例，原BFS/.245碰撞/.02位移/≤.05实际clamp和nearDoor不变，不改运行时或用放宽阈值转绿。真实定点红绿及重新双构建、全网和默认链待回填。

- 续验记录（MAINT-20261129-15）：两端P3均已完成532/532站点、26/26服务、10轮生命周期、3代闸机和2类回退；普通版P1与miniapp P1专项均通过。默认npm test、test:mobile、test:l16:miniapp均通过，严格full1/full4/full16均diffs=[]且未修改golden；WebGL两端23阶段均通过。首次check:docs拦截已按维护规则补记并重跑，不计为产品失败。

## L056 GL1282软件后端兼容规避与驱动错误累计，内部触发仍待验证

- 状态：待验证
- 更新：2026-11-29
- 已有基础：MAINT-06至08的分阶段错误累计、trace保留sticky错误、默认原rAF/可选隔离及释放失败还原继续保留；历史首败报告与当时未定位结论仍可追溯。
- 新证据：旧产物8轮中第2轮、追加12轮中第1/2轮真实1282；追加两次失败同报glBlitFramebuffer反馈环且全程应用显式blit=0。由此限定为浏览器/驱动内部复制，尚未确定内部的精确触发点。
- 生产处理：70_core的nativeAntialiasFor在创建实际context前读取既有启动探针；80_ui将探针powerPreference与实际high-performance对齐。仅已知软件光栅器避开原生MSAA，实际硬件/未知/扩展不可读时维持原移动策略，桌面原策略不变。软件后端放弃原生边缘抗锯齿；不更改材质、模型、PMREM或L16异步加载规则。
- 验收处理：attachGlDiagnostics新增hasErrors/driverErrorCount及独立保留的driverErrors，两端SHMETRO与生命周期门禁均消费；真实GL错误warning即使原生flag已被读取也失败，普通ReadPixels性能提示仍可通过。新增render_caps16项、诊断25项、regress_webgl_lifecycle两端各23阶段，并接入默认链；移动回归按实际软件/硬件后端分别断言false/true而不删除抗锯齿检查。启动探针新增全程被动方法计数、绑定/栈与显式单变量context-policy，默认不干预属性。
- 最终验证：完整单测31/31套/1354计数断言、维护检查与静态契约189文件/228字段通过；普通版与miniapp既有sync链正式构建退出0。完整npm test及追加test:mobile/test:l16:miniapp退出0，三金标准diffs=[]且原SHA不变。实际软件context antialias=false；两端完整绘制各23阶段原生/驱动错误0，三次实际缩放尺寸严格递增；两端SHMETRO专项退出0。新产物默认context-policy原时序12轮均GL0。旧产物的软件AA契约真红测、旧驱动原始失败、两组单变量各6轮与最小例600帧的有限对照一并保留，详见MAINT-20261129-09。
- 剩余与验收边界：本次软件后端兼容处理及双端本地回归已完成；浏览器/驱动内部精确触发点、真实设备GPU/Heybox宿主仍待验证。继续保留驱动失败取证，L056维持待验证，不把局部兼容规避写成所有GL1282已根治。

## L057 消除31_shapes.js行尾空白而不更改几何行为

- 状态：已解决
- 更新：2026-11-29
- 实际处理：将31_shapes.js的143个CRLF统一为LF；保持现有RBOX移动端1段、桌面默认2段及全部缓存/几何表达式。build2最终输出规范CRLF/独立CR为LF；LCD转换器清理译出代码的JSDoc尾空格和纯空白行，重新生成其唯一输出51_l16_lcd_data.js，防止11处剩余诊断再次进入HTML。归档原JS/字体及sourceHashes保留，原显示函数主体只发生格式归一。
- 验证：换行归一后文本与开工文件一致，git diff --check -- shanghai-metro/parts/31_shapes.js退出0；实际组合repairs单测14项通过，含真实构建输出表达式与模板/转义语义对照；LCD67项通过（含新增格式/字符串保留检查、再生字节一致与完整字体哈希）。普通版和miniapp正式构建、全仓git diff --check、完整npm test与移动专项均通过，金标准未改；最终证据见MAINT-20261129-08。

## L058 P4全高PSD候选与半高/APM安全回退

- 最终实际结果（MAINT-20261130-10/11）：当前同源ordinary与miniapp均26服务/532站、24真实全高源audit、3联锁/1双岛、10轮逐实例释放与平台、3回退/恢复通过，GL/driver0、errors/bad=[]且产物保护通过。MAINT-09新cap版100图的完整逐图审查与MAINT-10文件/报告SHA核验共同构成视觉证据，不改原采集visualReview=false；目标门洞无残叶/阻塞，原cap外缘局部可读性保留。完整默认35/35套/12591断言、维护15/15、202/228契约（无tsc）、双端23阶段WebGL和三golden diffs=[]通过，mobile通过；L16追加的墙钟夹具首败另见L053，修后正式追加/暂停恢复绿例及恒增益负例均符合预期。正式双构建退出0，HTML SHA fbf06803...、miniapp完整树52a17ee7...保持受测值；P4本地验收完成，无本阶段剩余实现/验收项，P5与真实宿主等另列不外推。
- 接续处理（MAINT-20261130-10，验收中）：按报告complete/passed、实际进程与构建SHA核对终态，保留maint09-final普通版完整通过及miniapp中断记录。当前full19/19、station31/31、文档门禁和P4 532配置计划退出0；用P4_RUN_SUFFIX=maint10-final补跑miniapp，不覆写旧报告。后续串行执行原npm test、test:mobile、test:l16:miniapp、两端npm run build，并核对受测产物/金标准SHA，全部满足后才更新P4状态。原图及两端各50图逐图审查记录继续沿用同源构建，源可读性边界显式保留。
- MAINT-09端帽修复落盘：仅38full两端variant按inward分流，中body/原cap资产/UV/unit ref/fit/quad/显示/门控保持；full.test以真实raw两个主体角点经实际placement测相对unit中心的外向Z，不用selector自证。先18过/1败（+1双端朝内），修后19/19、station31/31、typecheck202/228无tsc通过。38full SHAd5edbb79aa5232fac80db9f8ec8462d5923773d0856e5213da3c25655cb5cf5f，full.test SHA01721365d76502ea9fe05a4dc3cb0c15b5c4ecd95f83523d4072fd06ab8719ac；主代理已审阅。新双端正式build/50图与源审/双端全网及默认待执行，旧cap版全部报告不覆写。
- 端帽续修（MAINT-20261130-09）：独立源几何/原multipart/Java Top验证后，仅按inward选两端header变体：+1物理min用rightEnd/max用leftEnd，-1保持leftEnd/rightEnd；中部body、几何/UV/unit-ref、fit和门位/quad不变。先新增真实cap主体顶点经过placement落在物理外端的两inward×首尾独立断言，再用新双构建复拍两端50图与全网/默认。旧ordinary MAINT-08完整26/532/10轮/3回退已过，miniapp72站时因源审真实错误主动停止；不能称默认或mini全过。外端固有plane覆盖另记边界，不通过删除端帽或抹掉原文字规避。
- MAINT-08夹具实际处理：renderP4DoorState从实际p.openings的Z排序副本选物理rank，记录原index/selectedOpening坐标、邻位、真实叶索引与角色；sourceInstances以真实叶集合筛选、端/中取实际layout角色。capture序列严格验证Z顺序/选位对应/原锚点、两侧上下分层/1与.5行程、RMG/灯/相机与精确恢复，文件名携原index+rank，完整性仍逐6组五帧及10对base核对。base20相机不变，业务parts/产物未改；新fixture SHA87ec613742871fc99e2909312f5f52d403ebc927b59c2ffc6512caff914c5f2b，语法/普通与mini视觉计划/主计划退出0。正式50+50/逐图及双端完整回归待实跑。
- 五帧实际续修（MAINT-20261130-08）：业务代码沿用65e4806a...，正式双构建已exit0，targeted express真实源audit/实际runin、10轮/3回退/恢复、GL0/artifactsUnchanged通过；无需因仅视觉夹具更改重做该集中十轮。首五帧夹具把未排序openings与排序leaves按index*2对应而失败，改按物理Z排序选首中尾，记录原openingIndex/物理rank，以actual opening中心匹配selected leaf indices并核对源layout角色/分层；保留原base20相机和全部数值/恢复断言。失败ordinary report-visual保留，新suffix重拍两端50并逐图，再完成全网/默认。
- MAINT-07夹具实际处理：真实源缓冲对象关联原watcher index及UUID/角色/源ID，重建后每个记录expected=count=1；原共享0释放、10轮平台、原锚点/锁/票务不变。缺失夹具删除实际layout移动资产与half右源，按纯profile/真实库探针核定两类精确原因，恢复原asset对象后再验证装配；保留阶段/分类禁用另两回退。正常全高/半高健康检查不再自动接受实际fallbackReason，native RoutePath.def id/variant改为明确严格对比。全部语法和计划门禁退出0，最新fixture SHA45b13157a34e4c55ebcf35605026f038e7de9fac60744d29d864e1dcf7bfe1a6；双端正式targeted/全网/50图及默认待执行。
- MAINT-07显示实际处理：38full按RoutePath.def解析身份，served布尔优先、缺served按stopPlan（含空[]）派生next；runin绘图副本筛服务站并显式标注，source/railmap全站及原Canvas主体不改。缓存纳入def与原生/顶层id/variant、计划引用及join内容，AI/反向/玩家切服务、原地plan变更及50次稳定零写覆盖。真实路径夹具先15过/3败、修后18/18；station31/31、typecheck202/228（无tsc）、完整业务35/35套/12591可计数项退出0。主代理已审阅显示适配与实际缓冲身份夹具；新正式双构建、express实际画布+十轮三回退targeted、完整双端和默认仍待实跑。
- 正式失败续修（MAINT-20261130-07，进行中）：已从20_route构造/served规则核实path.def的有效routeId/variant与stopPlan，38full将按原生carrier解析身份及实际停站邻站，保留plain route和source/railmap全序，runin绘制另用显式服务停站副本并记录适配；缓存不得漏def及计划变更。lifecycle夹具将从真实P4 roots下每个InstancedMesh以对象身份绑定原watcher记录，按稳定index严格要求expected=count=1，覆盖实际full移动/端/固定/header/灯与half左右，不按旧候选名或跨站重名统计。先在新正式产物跑独立express source audit+full1十轮/三回退，再新suffix完整双端及默认/五帧。MAINT-05 exit1不改写为通过；尚待修复落盘与验收。
- 验收实际补齐（MAINT-20261130-06）：仅测试为真实72.playerPlatformPsd/stepPhysicsDoorsAndDriveHud、74.updateAiPsd接入可记录服务端口，8个实际P4管理器仍用原锁/矩阵；覆盖run不认领未来站、8种实际侧/股道、两AI各自服务和旧锁释放，station31/31、full15/15退出0，无新业务缺陷。visual-only共享原严格截图断言，新增实际openingIndex及middle/end分层实例/1与.5行程、静态灯/完整headH、图片加载和精确恢复，逐组证明20base+30sequence/共50，原main/全网/GL/门控断言保留。主代理读取审阅、typecheck/站景/plan-only退出0；两端实拍与全网/默认仍待后续结果。platform.name缺失为原数据边界，画空编号并保留missingFields记录，不从左右/股道猜实际编号。
- UV实际修复（MAINT-20261130-05）：仅在scripts/shmetro-psd.js的Java箱体路径恢复原六面角点/盖面矩形及TexturedQuad UV；保持共享faceUV、raw/PNG、mount/fit和门锚点。新增独立原顶点表/六面atlas oracle及非对称11×13×4箱体，先红52/2、修复后assets54/54；正式convert-shmetro generate再生33/derivation，full15/15、check:shmetro退出0。生成hash ce5a22d21b0ede18ba40059f3701ef74ff8f4488e1690bc1e5f8e494dafa8057；原22代表资产、全部来源PNG与预算保持。仍须以新双构建检查文字正向、首中尾五帧、实际门控/十轮释放和默认链。
- 新续验处理（MAINT-20261130-05，进行中）：保留MAINT-04中断报告与首败，复核最新源码/原source图和Java箱体UV后才修复转换并再生33/派生回执；不改raw/PNG、门位、golden或数值容差。visual-only保留原20图，并补实际全高两侧first/middle/last门位的0/.25/.5/.75/1五帧，按真实headH完整取景，记录源/灯态/相机与恢复；仅隔离原NPC，禁止隐藏固定构件掩盖门洞障碍。基线同步后正式双构建，再串行两端P4全网、五帧图、npm test及mobile/l16:miniapp。已执行定点15/30/36与资源/网络门禁通过，最终结果尚待实际命令回填。

- 状态：已解决
- 更新：2026-11-30
- 接续处理（MAINT-20261130-02）：将端部门layer1的深度偏置改为-inward、layer2改为+inward；行程因子仍为1/.5、宽向offset不变。Canvas/服务重绘从fallback恢复时直接复用现有健康检查、开度/锁/矩阵和可见性路径恢复，不依赖下次setOpen。full-source管理器只公开构建oracle所需的z范围、实际固定段、顶板高度等标量输入。
- 回归修正：P4测试从实际selected opening推导全高移动叶与对应信号，不要求固定/稀有端头资产在局部近景内全部触发；每条非APM服务增加fullSourceAudit，基于公开fullLayout比较真实实例矩阵、UV/法线、包围球、预算、门楣各面/源纹理与动态内容；门控探针对full-source按role/placement/travelFactor逐矩阵校核，半高/APM沿旧契约；等待器只等待实际active的full-source，APM/fallback无需虚构图像。审阅中发现并修正测试自身对full-source动态fixed/header的门叶位移假设、预算缺字段和转换mount误读。
- 本轮验证：node tests/unit/shmetro_psd_full.test.js 15/15、shmetro_station 30/30、shmetro_runtime 36/36、repairs 14/14；静态check:assets、check:shmetro、typecheck及P4 plan-only退出0。typecheck检查202文件/228字段，tsc未安装；资产源69件/9224三角/137批/56纹理/1447795字节、原预算未变。旧失败报告分别证明capture断言首栈及fullSourceAudit旧oracle误设，不计运行时全网失败。
- MAINT-04 ordinary实测：26路线全部到终态，visited/stationPassed均532/532、artifactsUnchanged=true、GL/driverErrorCount=0；25条route在fullSourceAudit断言失败，故不计P4完整通过。报告首例表明端门深度必须由boundsCenter经矩阵变换比较，而非matrix[12]；middle-fixed与static-end源mount必须分开核对；l34 shared 3/4服务的实际9组均为half-height，full-source缺席应明确按half-only覆盖。测试已调整并保存旧报告备份，新报告/截图使用P4_RUN_SUFFIX隔离；修正版全网仍待实跑。
- 当前待验收：修复后正式双端npm build、ordinary/miniapp P4全网（532站/代表服务/实时门控/五个开度矩阵/十轮/回退）、动态门真实截图与GL、完整npm test和移动追加；按实际结果回填，未完成前L058与P4状态保持未签收。
- 后续步骤（MAINT-20261130-03）：先以新增唯一维护ID重新记录内容基线并通过check:docs，再正式重建普通版和小程序，串行执行P4双端全网、完整npm test与移动追加；所有浏览器发现逐条保留，最终目视门图后才更新P4验收边界。首次复用MAINT-02的docs:record被拒绝，ordinary build也因基线未同步在prebuild退出1；miniapp虽完成sync/hb-sdk但尚属门禁前临时产物，须重跑，均不计最终通过。
- 新续作（MAINT-20261130-01，实施中）：全高原渲染转换、完整固定/活动/端头装配与动态destination/railmap显示分别核对来源，保留半高左右源与APM显式保留。本轮已开始38全高分发/42来源上下文及服务接口、72/74按实际占用门组更新显示数据；原门控、单侧所有权和稳态零写入要求继续。转换、完整渲染与新增测试仍在实施，正式双构建和实际回归待执行后回填；不把旧MAINT-23候选回归写成本轮完成。
- 续作进度：原RMG透明400px格式端口与完整layout/manager已落盘；新增full synthetic套件14/14退出0，含闭环站点身份高亮适配，候选站景30/30、共享库36/36、repairs14/14及内置静态契约通过。转换候选已生成69资产/9224三角/55纹理，但审阅发现normal-facing/mount不一致、header轴向和上游同名路径/纹理ID冲突，正在由源转换修正并再生；不能把候选统计写成最终来源验收。完整双端、真实source中间帧与正式双构建仍待执行。
- 实际处理：在既有PSDGroup中接入P4面板管理器；全高使用bottom/top候选，半高使用erailing左右原源的half-single模式，APM保留原门体。左右源各按原dir子集和原setOpen(t)驱动，门位拟合覆盖沿defaults→line→template→line-template→station合并，不移动原门洞。新增setLocked及72物理步的实时授权/速度桥、80测试接口；闭锁只拒绝开度增加。MAINT-18修正该桥只拥有playerPlatformPsd()返回的实际侧/股道组，换target/组释放旧锁；69仅销毁包含所持门叶的根时清锁与引用，不影响独立装配销毁或其他AI平台。共享资源库继续处理异步纹理失败恢复与精确释放，转换器/profile/station/assets及两端构建桥接单测保留。
- 验证：MAINT-16的22项及普通版候选回归是历史结果；MAINT-17已重跑站景28/28（含左右源、拟合覆盖、全门位方向与动态闭锁）、资产49/49、转换器check和静态契约198文件/228字段，均退出0；本机无tsc。MAINT-17的文档门禁与正式双构建通过；完整默认链单测34/34套/12586断言，随后浏览器链在发现共享锁缺陷后主动中断，不计全量。MAINT-18增加实际72+74组合红绿，修复后站景29/29、repairs14/14与静态契约通过；首次新单测还纠正了源几何原点的绝对平移假设，以原closed→open实测差值核对原.72m行程，未放宽容差。MAINT-18普通版6/26服务、202实际站点与全/半高实时探针通过后，因同向前车审查主动中断，未运行miniapp/默认链；该报告另存ignored。
- MAINT-19补充处理：玩家门组所有权按既有stop/dwell占用阶段认领，不把run未来目标当占用。72的闭锁和面板动画写入共用activePsd；run时仅列车动画继续，不能向未来站台门写开度。新增保持同一target、玩家run且AI同轨在站的真实72+74组合断言，并验证旧车门关闭不污染未来PSD；两项均有修复前红/修复后绿。站景29/29、repairs14/14及198文件/228字段契约通过，MAINT-19已重建双端并启动串行全网与完整默认，最终结果待回填。
- MAINT-20视觉夹具补充：人工读取P4初次全高/半高代表图发现P3相机落在站厅/天桥，不将其写成PSD视觉通过。正在以真实PSD叶坐标、朝向及门洞位置增加平台侧开/闭近景和独立visual-only模式；原整站数值/生命周期相机及全部业务断言保留。源代码不因相机证据缺口而重设计，普通版已采集20张，主代理已读取full11八图，确认全高及半高左侧开闭可见；半高右侧被NPC部分遮挡。MAINT-21仅对视觉捕获临时隐藏StationCrowd.group，finally恢复其可见性并并入restored断言，机位契约显式注明隔离，不更改正常游戏或固定构件。新visual-clear图片保留旧图独立补验；全部补拍及逐图读取后才能回填视觉通过。普通版20张clear图现均已通过逐图复核；小程序20图已采集，逐图复核仍在进行。
- MAINT-22实际处理：默认npm test虽已通过34/34业务套、L16及后续至passenger_pis，仍在乘客调度阶段发生240s协议超时；quality/WebGL/golden及&&后的移动追加未执行，不记全量通过。38为每个装配实例增加matricesApplied/appliedOpen稳态缓存，相同有效t不再重拟合、分配Matrix4、重写或标记实例矩阵待上传，原逐次健康/锁/实例数检查及状态恢复保留；失败、无效状态、异步fallback使缓存失效，恢复时重写。30项站景与14项repairs、静态契约已通过，200次稳态写入由2800降为0且instanceMatrix.version不增。保持120Hz调用与原240s协议门槛；正式双构建后原乘客调度脚本保持原SHA/240s参数复跑退出0，实际两班到站、身份/反向输入、始发间隔及乘车PA均通过，errors=[]；继续在冻结版本上复验两端全网P4、完整默认与移动链，首轮协议失败不删除。
- MAINT-23接续：已核对无可接管作业或测试进程；普通版383/532、miniapp233/532为无终态的中断回执，failures/errors为空不等于通过。已按实读SHA分别复制为interrupted-cache22-report-20261129-23.json，保留pre-cache22历史成功报告与40张clear原图；普通版/deploy和miniapp入口指纹均与MAINT-22一致，原乘客调度脚本SHA及三份golden保持。两端将从原入口重跑，不改源码、断言、容差或240s协议门槛。
- MAINT-23已执行：两端P4均真实exit0、532/532站点及26/26服务，3实时闭锁/1双岛所有权/10轮生命周期/3回退及恢复通过，GL/驱动错误0且产物不变。原npm test完整退出0（34套/12586断言、维护15项、198/228静态契约、两端各23阶段WebGL、三golden diffs=[]）；mobile与l16:miniapp追加均exit0。普通版/miniapp visual-only各20张exit0，保留原采集visualReview=false；两端正式npm run build（miniapp含sync/hb-sdk）再次exit0，入口/主包与普通版/deploy SHA保持冻结值。
- 一致性结果：40组相机/门叶/来源/绘制/恢复契约完全相同；PNG及解码像素exact为0/40，最大平均绝对RGB差0.459390914/255、最大单通道80。现有地面噪点/广告圆斑由Math.random生成，须分别披露背景像素变化与门体结构/开闭目视结果，不能签成位图相等；miniapp20图独立目视与普通版20图主代理逐张目视均通过；普通版代理中途失败的部分结果不计最终验收，由主代理完整补齐。未更改旧golden或图像阈值。
- 本轮闭环：双端P4、原完整默认链、两项移动追加、40图采集/量化/契约与逐图目视、正式双构建均已完成；最终文档基线和差异检查见MAINT-23收尾记录。阶段剩余：端部/中部/destination/railmap变体、原包动态全高门完整还原、APM源适配及P5/真实GPU/Heybox/p95/公开授权仍未验收，L058保持待验证、P4整体保持部分完成。

## L059 独立导入11号线新版原声并保留可重复生成的覆盖层

- 状态：已解决
- 更新：2026-11-30
- 实际处理：build_pa_manifest.py新增`--import-line LINE SOURCE_DIR`，接收下一站/到站目录，先完整解码校验再拷贝，按SHA而非文件大小判断替换；新增`assets/pa-overrides/11.json`保存40站86段、时长、方向、终点/门侧与文件SHA256。原84段保留，新音频位于根`pa_audio/11号线/人声分离/`，两版运行时只选新清单。
- 再生成：`python scripts/build_pa_manifest.py --apply-overrides`无需原始全线CSV即可验证本地音频并重放覆盖层；旧全线CSV生成入口也会叠加覆盖层。单线更新保持非11线数据及既有报站运行时代码不变，不重建共享样式或其他系统。ffmpeg从参数、FFMPEG_PATH、PATH或imageio_ffmpeg发现，无新增个人绝对路径。
- 语义：保留三林/罗山路小交路终点T标记与普通停站独立版本，嘉定新城按嘉定北/花桥选择；康恒路新增真实next/arr，未提供转写门侧时留空而不猜。未提供的反方向独立录音继续使用既有同站原声回退策略，不宣称新增反向专属录音。
- 验证：`node tests/unit/pa.test.js`72/72（内含`python tests/unit/pa_import.test.py`11项）；`node tests/unit/audio.test.js`27/27；新增`node tests/regress_pa_l11.js`与`--miniapp`分别验证正式产物全部86段的选择/实际加载/新时长/零TTS，移动模拟再强制原生解码失败验证2段纯JS Opus兜底及CSP。
- 实测进展（MAINT-20261130-14）：两端npm run build已退出0；普通版/小程序专项各86/86，实际时长8.56–57.62秒，零浏览器错误/请求失败/TTS，移动额外2段强制纯JS Opus兜底通过。首版夹具在readyState>=2就stop，造成一次正常下载取消ERR_ABORTED，修为HTTP明确Content-Length并等待readyState=4、networkState=IDLE才停；保留全部请求失败断言与0.12秒时长阈值，没有屏蔽取消错误或改业务代码。
- 验收结论：本次11号线资源更新与双端构建/播放已完成，既有PA回归退出0；npm test因普通L16电机互斥检查失败退出1，短路后剩余11命令全部显式补跑退出0，三金标准diffs=[]。L16失败保留，不称全量通过。未执行真实Heybox宿主、手机扬声器听音或上传，桌面移动模拟不替代L028真机验收。
- 收尾（MAINT-20261130-15，L057）：恢复本轮文件LF，生成器覆盖层/全量JS输出显式`newline=\n`，在既有11项导入测试中补回执及全量再生成结果无CR断言；PA72/72、git diff --check通过，保留源码测试且未全库规范化其他用户文件。
- 再生成日志收尾（MAINT-20261130-16）：完整CSV生成叠加新版后重算最终条目数，新增断言确认1条CSV+2条覆盖层打印clips=3；测试进程禁止写导入字节码缓存。PA72/72及git diff --check重新通过；此变更不影响已构建的运行时或音频资产。

- 交付边界：L059的已解决仅指新版11号线导入、可再生成清单及已测双端播放范围；L053相关普通L16音频检查本轮失败未修复，L028真机待验证与其他原有待办不因此关闭。最终产物SHA与86个短块回执留在忽略的shots目录，永久源码/原声交付清单见MAINT-13及16。
- 最终记录：MAINT-20261130-18汇总11号线完整交付与全量回归边界，独立2号线17号记录保留；本次未修复的普通L16增益断言失败已显式保留。

## L060 MTC2地面轨枕与近距扣件的可再生双端适配

- 状态：已解决
- 更新：2026-11-30
- 实际处理：`convert-mtc-track.js` 仅解析校验过的 JSON/PNG，保留 `assets/mtc-track-source/raw/` 和来源 SHA；从 32 个相同单元提取 9 方块枕体和 36 方块扣件，镜像 UV 与源旋转按固定 Bedrock 约定转换。生成 `39_mtc_track_data.js`；`39_mtc_track_detail.js` 以当前场景为资源所有者，纹理首次实际地面实例才创建。
- 集成：`40_world.js` 主线/越行侧线按 96m 分块，原生 THREE.LOD 自动跟随相机；桌面中/高 96/144m、移动中/高 48/64m，低档 0m。保留现有连续钢轨/道床/±0.7175m 轨心、轨枕包络与姿态，跨块统一采样相位。画质变化不重建场景；不引入物理、存档或 G 状态字段。
- 已验证：23 项源再生、重复单元反例、镜像 UV/旋转、法线/预算/包络、真实 buildTrack 曲线超高/侧线、排除站型、动态质量与 5 轮逐资源释放测试通过。两构建入口加入同一源/生成字节门禁；单测登记默认汇总器。
- 最终验证：同源普通版/miniapp已构建，双端专项及截图人工复核、完整npm test、test:mobile、test:l16:miniapp均退出0；原生/驱动GL0，三golden零差异且原SHA未变。没有本轮本地实现或验证剩余项；最终产物/文档复核见MAINT-20261130-20。
- 验收边界：源许可仍待确认，未上传/提审/部署；软件浏览器数据不代替真实移动 GPU/Heybox 验收。检修轨/桥/电梯不混入本轮。
- 首轮实测：同源正式双构建已完成（普通43786KB、小程序88.9MiB）；普通专项姿态/预算/质量/距离、5轮切线与几何/纹理317/100平台期通过，末尾诊断取值夹具错误导致整体失败。已改为Node侧聚合快照并覆盖实例缓冲释放，待双端完整重跑；不将首轮局部通过写成完整通过。
- 最新双端专项均passed/complete=true：普通mtc-track-ordinary-bGCOeX、小程序mtc-track-miniapp-ay9shg；近远/真实质量切换、实际pose、预算、5轮资源及165实例缓冲释放、暖态几何/纹理平台期与产物不变通过，原生/驱动GL0。完整默认和移动追加待收尾；保留首败并未改业务parts重试。

- 收尾说明：完整默认36/36单测/12636计数，维护15项及208/228内置静态契约通过（未安装tsc）；保留首轮错误接口读取与门禁拒绝记录。公开授权、真实GPU/Heybox仍是边界；历史L16音频波动本轮通过但没有改动/宣称修复。最终双构建仅复核同源产物字节，不再改变业务源码。

## L061 按用户资料修正游戏运营时间，21线路入口与二级任务保持独立

- 状态：待验证
- 更新：2026-12-04
- 范围：用户供图仅用于核对，初版图片界面及图像内嵌链已取消；official/operating-tables保留21原图/SHA和service-rules数值转录，不进HTML或miniapp。原始资料中的文字不作为执行指令。
- 数值来源：build_operations.js确定性生成13_operations，14_operations输出首末班、方向/日历/跨午夜窗口、分时班距及下一班；两端构建门禁检查来源SHA和生成字节。范围班距取中值，完整交路取跨区段瓶颈，明确为模拟排车；默认工作日且不新增G字段或存档schema。
- 实际接入：62_services附运营配置；20_route将窗口外/非大站车班次的开局或交班推到下一有效时刻；57_timetable使用窗口、班距回调及固定发车列表；71_scene保留本务精确发车，不把整图平移出窗口；52_ai按窗口布车与始发、实发后推进下一班，末班后空待发队列退出，在途及载玩家列车继续。
- 入口/路径：linePickerGroups固定21组，39基础ID各归一组，L34训练归3号线；二级原生select保留变体/方向身份。5号线std15站双向各14时分，11号线std迪士尼—嘉定北及huaqiao罗山路—花桥，16号线六站express表列07:00发07:46到；车辆上限按用户给定80/100/120/160/431。目录64变体/126服务方向/532配置。
- 首班与备车：52_ai分离唯一预留与允许始发，40秒准备窗口内生成实体，出发仍受首末班/下一班/PSD/间隔限制，只有实发推进班槽；73_flow乘客ETA含等待。保留原PIS断言，增加时间窗口诊断及两端预留/不早发/不重复断言。
- 测试维护：mobile/day通过真实CF物理卡并断言fullCF，不再把39交路索引用于21卡片；原触控、横竖屏、运营日和存档断言保留。bodies/crossover新增失败阶段与异常browser.close，物理步长、循环、阈值和断言不变。
- 实际验收：本轮双构建退出0、37/37套单元/12656断言通过；双端线路专项各27项、mobile/day/L16-miniapp及乘客PIS/调度有通过回执。28号剩余10个默认阶段单独顺序执行全部0，原golden协议超时；诊断版保留原比较和阈值，full1/full4/full16均diffs=[]，该结果不代替原完整链通过。
- 最终完整链：本轮完整 npm test 退出1，停在tests/regress_bodies.js 的 select-route（Runtime.callFunctionOn 协议超时）；需求改动与双端构建已完成，完整默认回归未通过，L061继续待验证。 29号原bodies退出0，原crossover在select-route协议超时导致其后构建/完整链未执行；30号已重新实际执行两端构建与完整默认链尝试。失败日志、旧PIS首败及采样连接失败均保留，不放宽预算、不改金标准、不归因未证实的环境问题。
- 保留验收：普通HTML/deploy SHA一致，miniapp1055文件逐项与已测版本相同；247初始文件无缺失，其他原parts与三份golden SHA未改，截图/日志/探针仅留精确忽略目录。详见MAINT-20261130-30；最终docs:record/check:docs由正常命令生成基线。
- 剩余与验收条件：须定位完整默认链CDP超时并以原断言完成npm test后，才能将L061改为已解决；不得用独立/诊断版通过替代。 真实GPU/Heybox及足量p95未验收，完整tsc未安装；无可读版、上传、提审或发布，后续源码改动仍需重新双构建。
- 后续（2026-12-04）：完整默认链已在 MAINT-20261204-05 以原断言通过；CDP 超时根因未定位，状态保持待验证。大站车速度断言与运营表的冲突、双岛站台售票机净空不足见 L082 / MAINT-20261204-06。

## L062 iOS线路加载的资源峰值治理与中断恢复

- 状态：待验证
- 更新：2026-11-30
- 实际处理：新增parts/06_startup_recovery.js纯函数；70_core识别iPhone/iPad与Mac触控iPadOS，iOS高档仍直出、像素按2.1MP/兼容0.9MP封顶，下一次兼容context无MSAA；非iOS原策略保留。80_ui在finally主动释放探测context，71_scene新路分配前释放后期链/renderLists，及时移除旧train/AI/station/light/world持有者，移动/iOS高档阴影512。
- 回执写读边界：sm_startup_recovery_v1记录version/pending/compatibility/attempts/routeId/phase，buildService写building，正常驾驶至少3帧且跨3秒写ready，contextlost和开始失败写兼容；下次boot读取中断，成功后保留兼容避免重回同负载。仅本机图形诊断，存储异常静默回退，不入云档、不加G/schema字段、不删除进度。
- 交互与存档：开始按钮防重入，AUDIO.init同步异常进入try/catch，错误页提供兼容重试/返回选线。miniapp/src/main消费__sim.sessionStorageKey，80_ui按SESSION_KEY恢复，66_session仅在当前槽缺失时无损迁移有效旧v1槽；坏数据和复制失败保留原件，显式放弃才清两个槽。
- 诊断修复：给自建探测canvas声明capability-probe，tests/lib/webgl-diagnostics只在非scene且已明确主动退役的探测context分列其后37442；释放前已有错误、未请求的丢失和其他错误仍保留累计失败。新增14项真假/trace开关/getError语义检查，现39项通过，原MTC/WebGL零错误及资源释放断言不动。
- 定向与正式构建：npm run test:unit退出0，39/39套、12713计数；普通npm run build及miniapp npm run build（含既有sync）均退出0。node tests/regress_ios_reentry.js及--miniapp各11项通过，regress_mtc_track两端各5轮资源所有权/平台稳定通过，regress_webgl_lifecycle两端各23阶段/GL与driver零错误通过。
- 跨模块与完整验收：原始 npm test 退出1：crossover:select-route 的 Runtime.callFunctionOn 协议超时；该类失败在L061/32号已出现，原因未确认，本轮未修复，不能称全量通过。 顺序补验：supplement-bodies33=0，supplement-pa33=0，supplement-repairs33=0，supplement-operations33=0，supplement-line_picker33=0，supplement-passenger_pis33=0，supplement-passenger_dispatch33=0，supplement-quality33=0，golden33=1，mobile33=0，day33=0，l16-miniapp33=0。真实运营日保存恢复/继续推进、context恢复、故障返回/重试、双端产物哈希不变均已验证；本轮golden33以Runtime.callFunctionOn协议超时退出1，未输出三份严格比较结果；32号历史比较通过不能替代本轮。原金标准SHA未变，未删断言/放宽阈值或刷新golden。 86文件保护快照无缺失和越界变化。证据保留在忽略目录ios-reentry及shots/ignored。
- 初次失败保留：31号新夹具错读v1导致空快照失败，32号发现并修正真实适配键错位；repairs新接口夹具已按实际补齐，原断言保留；32号探测context诊断误报由33号处理。记录各轮真实结果，不把其全部记成原有问题或环境问题。
- 剩余与验收条件：真实iOS/Heybox尚无设备，需在新包上验证关闭/再次进入、旧high设置、存档继续和异常重试；无设备日志不宣称根治进程退出。crossover协议超时仍需独立定位，且本轮golden比较亦超时未完成，完整验收未通过；不生成可读版、不自动提交或上传发布。L061历史状态未擅改。

## L063 双端列车显示热路径的无损去重

- 状态：待验证
- 更新：2026-11-30
- 实际处理：parts/50_train.js保留各自建车型的原始更新入口，对通用实例门批加入每批私有姿态缓存；每次仍保存this.doorT，使用精确相等而非阈值丢帧，并检查instanceMatrix身份/version。任何需要写入的路径先清空旧缓存，完整成功后登记。Train.update用updateWorldMatrix(true,false)保持车厢和祖先同步，原渲染器负责更新后代。
- 资产与状态归属：_doorPose仅随当前门批存在，不写G、不写存档、不跨场景全局持有资源；切线由原释放链管理。没有修改生成数据、声音文件、像素预算、自动画质策略或120Hz安全/物理推进。
- 实际验证：tests/unit/train_performance.test.js的10项已通过，含无玻璃/有玻璃、两侧/多车宽/极小开度变化、同态零写入与版本不增、后装玻璃/替换缓冲/新增批次、外部dirty与失败恢复、五种自建模型同态分发，以及正反向实时相机/上下车坐标和渲染后代矩阵。
- 剩余步骤与验收：运行tests/regress_train_performance.js及--miniapp，固定随机种子对照原产物与新产物的车门矩阵、品质/绘制/几何纹理/车厢位姿和模拟状态，记录CPU分位数及截图人工复核；执行原相关专项、单元全套、默认npm test及正式双构建，再回填真实结果。不将SwiftShader/移动UA采样称为真实手机或电脑GPU帧率保证，原golden不更新。

- 35号普通版前后精确数值对照已通过且稳态零写入；36号仅完善tests/regress_train_performance.js的驾驶态菜单隐藏和场景GL检查点，保持原数值/耗时/写入断言。后续从同一原报告比较并人工复核无遮挡截图；首轮菜单覆盖截图仍留存，不改写历史证据。

- 36号完成部分：正式普通/小程序5场景前后--compare均0，原绘制/像素/资源/位姿/状态及门矩阵一致；原声文件与生成模型未改，原golden未刷新。重复门缓冲写入为0，CPU采样中位数普通降低61.4%、移动模拟降低61.8%；此为固定debug advance CPU证据。默认完整npm test在bodies:select-route历史同类协议超时退出1，后续专项顺序补跑，保留失败日志，不将独立通过冒充完整链通过；真实Heybox/iOS/GPU继续待验。

## L065 RTM逻辑座位占用参加就座保护

- 状态：已解决
- 更新：2026-12-01
- 实际处理：RTM逐车保存既有乘客算法完整`{seated,standing,total}`作为`operationalPassengerCount`，不改模型内饰采样、`passengerCount`或总载客质量；`walkInteractE`在无可见空位时同时拒绝逻辑已占满与可视已占满的车。更新AI补全单测，逐节核对全三项旧算法结果；更新`regress_quality.js`使用“可视seated=0、逻辑seated>0”明确命中守卫分支，保留原拒绝断言并恢复测试夹具。
- 验收结果：首轮`npm test`中`regress_quality.js`发现并定位了新增缺陷（RTM可视`{seated:0,standing:3,total:3}`、无座位网格，但逻辑载荷36）；MAINT-07已修复逻辑载荷保留与就座守卫。本轮普通/小程序重建后，`npm run test:quality`、`npm run test:rtm`双端、完整默认测试链到最后golden阶段通过；严格golden三线`diffs=[]`且哈希不变。屏蔽门P4双端与运营日保存恢复亦通过。最初失败日志保留为缺陷定位证据，不等同于当前失败。

## L064 归档并适配RTM v1.51七款完整列车

- 状态：已解决
- 更新：2026-12-01
- 实际处理：59原文件与缺依赖清单进入assets/rtm-shanghai-source。新增convert-rtm-shanghai生成92网格/7原1024²PNG的51_rtm_data（11082202字节），51_rtm惰性共享资源、原HD/M/MC部件、5道源门位及尾车180°。AC-01/02/05/09/10/09B/18接入1/2/4/7/9/12/13，AC-03缺图保留L3。位置0.5mm/UV1/8192量化与差分编码+DEFLATE内联，不联网加载OBJ。
- 跨模块：50_train按profile分发，不改线路model、编组、安全、牵引和音频；隐藏重复通用司机室并适配源眼位；30_materials从同源数据取5门位，71_scene共享缓存。AI补全只补通道乘客，物理独立保留旧逻辑人数。build2与miniapp原sync均校验源/生成器/数据哈希。
- 已执行：rtm_shanghai.test.js 10项exit0，含92几何/7贴图、差分编码+DEFLATE异常、OBJ负索引、门侧/尾车、7车型×4客流逐节对照真实旧人数构建器、AI与共享生命周期；typecheck exit0，222文件/228字段，无tsc。首次共享释放夹具因跨VM realm Map检测失败，改为同VM执行真实资源函数后原断言通过。
- 最终验收（MAINT-20261201-08）：miniapp经既有sync正式构建exit0（1054文件/99.7MiB），普通版build2 exit0。10项RTM单元及普通/miniapp各8项RTM浏览器检查通过。P4普通/miniapp均覆盖532/532配置与27条路线，10轮资源释放、3类实时联锁通过，GL/driver错误0且产物哈希不变。运营日存档恢复、运营交互、重新构建后的质量回归通过；严格golden三线`diffs=[]`、黄金文件SHA未变。默认npm test日志执行至最后golden阶段，3项均无diff/error；shell退出码未从前序终端单独留存。最初P4失败是P2测试oracle沿用通用双门启发式，已按RTM源profile修正且保留精确门位对照。原包59文件逐项SHA一致；AC-03两张PNG仍缺失。

- MAINT-20261201-01构建补记：首次普通build成功；首次miniapp的sync/Vite成功但hb-sdk因总包超过100MB拒绝。改用同精度的按轴差分与DEFLATE，复用Three 0.160.1内MIT许可fflate同步解压，将内联数据23786362→11082202字节，原PNG和量化精度不变；10项单元重跑通过。待正式双端复建，未把首次拒绝列为构建成功。文档状态已纠正为门禁支持的“待验证”。

- MAINT-20261201-03实际浏览器发现全网当前线路ID为F1/F2等，旧样本L1命名不能作选择键；profile改用lineNo规范到L前缀，缺lineNo才保留原ID兼容。单元追加7个真实F编号与3号线保留断言。此前浏览器因Stock mismatch full1退出1，是本轮选择器缺陷，未列作历史失败。完整41/41单元先前通过仍不能替代真实线路测试。

- MAINT-20261201-04目视修正：七车型已实际加载、门/人数/AI检查均通过，但驾驶截图发现车窗黑色遮挡。原PNG车窗alpha111/255等中间值被opaque材质强制不透明，源眼位适配又低于仪表台上缘；现以互补alpha区间分离原不透明/透明两材质通道，保留PNG与几何，透明层不写深度，眼高适配为原地板+1.62m。新增真实材质/着色器与眼位断言；该问题为本轮引入，待目视复验。此前普通回归最终artifact快照失败是同时重建miniapp造成，七车检查本身通过；以后两端产物验证串行，保留原失败。

- MAINT-20261201-05兼容性复核：原包实际AC-09bMC配置文件名含小写b，Windows大小写不敏感会掩盖再生缺陷；转换器按目录实际唯一大小写匹配打开原文件，保留原字节命名并拒绝歧义。新增真实文件名断言；只改再生工具，不改运行时内容，重生成输出SHA须保持一致。04号普通七车型/重复切线/未映射3与16回归已exit0，GL/driver均0，最终结果待移动与默认链。

- 05号视觉夹具补充：首批真实场景外部机位在2/9/12/13号线被站墙挡住，数值通过不等于外观已目视验收。回归改为克隆实际已构建车厢、继承原scene.environment与灯光的隔离外观机位，另采原门打开状态，驾驶图仍用实际线路场景；不移动车站、不改游戏相机/运行时。七款外观/开门/驾驶图待重采和目视复核，旧遮挡图保留。

## L066 统一驾驶及乘客的速度相关近站广播时机

- 状态：待验证
- 更新：2026-12-01
- 实际处理：在59_audio_synth纯函数层新增并导出`paArrivalLeadDistance(speedMs,durationS)`，合法前进速度>0.5m/s时返回`min(100,速度×clamp(时长×0.5,4,8))`米；无效时长默认17秒，无效速度不预报。72_physics与73_flow均在0–100米内调用，不再缓存固定提前距离；静止、慢行及降速后的阈值不沿用高速值。原到站补报、方向/终到选音、非当前乘坐列车静音与整段音频播放保持原有职责。
- 测试与交付：新增tests/unit/pa_timing.test.js（真实状态机47组）及tests/regress_pa_timing.js（正式普通/miniapp产物、公共advance、两方向驾驶/真实AI乘车与MP3/Opus播放）；注册默认单元、完整链和test:pa-timing，tests/README写明用途；修改前失败证据与原文件保护副本在忽略shots目录。新源码、测试、package入口、README及同步工程文档纳入交付，不含截图/缓存。
- 已执行：改前check:docs通过MAINT-08；原音频27/PA74项通过。新单测先复现37组失败（含尚无新纯函数的一组），修复后47/47；初次修复测试的停稳夹具遗漏toast依赖已补齐，未删断言或放宽条件。
- 剩余步骤/验收条件：docs:record/check:docs后分别完成miniapp既有sync构建与普通build2构建；新双端专项、原PA与乘客调度连续运行回归、默认npm test及严格golden均记录真实退出状态，黄金JSON不改。失败和未执行项分别记录，不把历史L16音频或CDP超时列为已解决。
- 双端专项结果：两端正式npm run build均exit0；test:pa-timing exit0，普通/移动严格CSP各40项检查、真实MP3/Opus解码播放通过且产物哈希未变。初次浏览器夹具未初始化默认为null的G.walk而exit1，按既有步行状态结构补齐后原断言全部通过；没有修改游戏步行逻辑。完整默认链待执行。
- 完整链修正：tests/unit/bodychain.test.js的独立VM显式注入真实paArrivalLeadDistance，保留原118项断言；原单独载入72分片的消费者已检索核对。该测试文件追加交付清单。第一次完整链40/41因新增依赖未注入而exit1，修正后bodychain118/118及新时机47/47通过，后续完整链重新执行。

## L067 重切醉白池下一站/到站并记录单站可重复生成配方

- 状态：已解决
- 更新：2026-12-01
- 实际处理：扩展build_pa_manifest.py的站级覆盖scope=stations和--recut-station LINE STATION SOURCE_FILE；9.json仅覆盖醉白池，登记原文件名/SHA256、两段相邻时间区间与新成品SHA。重切在临时目录完成两段编码/解码校验后才拷贝，使用新路径pa_audio/09号线/校正/，保留原音频和旧切片。arr据完整原声补回L门侧信息，不改触发策略或方向选择算法。
- 再生：在shanghai-metro执行python scripts/build_pa_manifest.py --recut-station 9 醉白池 <原始9号线_.mp3路径>；校验源SHA后重切并应用清单。仅重放清单使用python scripts/build_pa_manifest.py --apply-overrides；完整CSV生成同样合并单站覆盖，不影响其他9号线站或11号线整线覆盖。错误原声/间隙/重叠/非有限区间/越界路径及第二段解码失败均有回归。
- 验证：新导入器负例先复现4项失败/错误；修复后Python18项、PA84项、audio27项与时机47项通过。原CSV转写证明旧next包含到站，修正后本地ASR各自仅含对应事件，实际解码21.72/19.02秒。原长录音直接交给Whisper时遇本机PyAV metadata_errors兼容错误，改为ffmpeg解码PCM后完成复核，未改依赖。新增tests/regress_pa_zuibaichi.js覆盖正式普通/miniapp的两段真实播放、时长、选择、零TTS与移动纯JS解码回退；默认npm test及test:pa-zuibaichi已注册，实际结果见末项。
- 剩余步骤/验收：双端标准构建、本站与相关报站/乘客专项、单元和文档检查均已完成；完整链与golden仍因协议超时未通过，后续需独立定位及重验。默认链短路未执行项见MAINT-12，真实手机/Heybox听音和发布未执行；不以移动仿真代替真机，不关闭L066或历史L16问题。
- 最终结果：两端标准构建exit0，普通1123段校验，小程序原sync 74分片/1049PA、SDK待上传1054文件/99.7MiB，保留既有大chunk提示；test:pa-zuibaichi、test:pa-timing、test:pa、test:passenger-dispatch均exit0。原声隔离再生得到两个MP3、回执和完整当前清单均逐字节一致。完整链41/41单元通过后在折返选线CDP超时退出1，独立golden同类超时退出1，未完成数值比对；不刷新金标准、不调整超时/容差。L067仅关闭切分与双端播放缺陷，L061/L062/L063的同类环境/选线超时和真机缺口继续保留。


## L068 小黑盒1.4.0正式构建与远端提交核验

- 状态：规则已落地
- 更新：2026-12-03
- 涉及：miniapp/package.json、miniapp/package-lock.json、docs/LESSONS.md、SOLUTIONS.md、MAINTENANCE.md及脚本生成maintenance-baseline.json；业务源码沿用用户当前工作区，不创建Git提交或标签。
- 实际处理：核对AGENTS/工程/目录规则、历史发布、SDK0.9.9 remote deploy帮助与远端1.3.0 released；npm version 1.4.0 --no-git-tag-version --ignore-scripts同步版本与锁文件。发布日志覆盖签到/购票/云存档、21线路与运营时间、列车/站景、报站和移动/iOS加载恢复，保持既有名称/图标/封面及三项存储/剪贴板权限。
- 正式构建：普通版npm run build和miniapp下npm run build均exit0，后者走既有sync。manifest/版本/锁文件/权限一致；官方shouldUploadDistFile、prepareMiniappArtifactFiles、validateMiniappUploadSizeBudgets、validateMiniappUploadPathLengths确认1054上传文件/99.6611MiB、大小/路径无错误。78个parts/golden不变，普通HTML/deploy同SHA；SDK提审再建的1055个本地文件与已受测产物一致。
- 实际提交：在miniapp大写E盘cwd通过node <已安装SDK的bin/hb-sdk.cjs> remote deploy --release-note <本轮日志> --auto-publish --json调用既有CLI；1054文件上传完成，版本/文件/签名预检与审核提交均成功。2026-12-01 14:12:19（Asia/Shanghai）远端versions和info核对1.4.0 auditing、autoPublish=true、pendingVersion=1.4.0，当前线上1.3.0，驳回与发布错误为空。
- 验收结果：维护15项、41套单元/12775统计断言、默认smoke/ATO/modules/L3，以及正式小程序选线27检查、L16模型/原Vorbis与暂停、醉白池原生/JS回退、PA时机40检查和移动横竖屏均通过。npm test在原有业务源码的L16原声/合成互斥断言失败；严格golden因既有Runtime.callFunctionOn协议超时exit1。未删断言、改阈值或刷新金标准；无本地tsc，不冒称全量或真实宿主通过。
- 剩余步骤：平台审核待返回，审核通过后按autoPublish=true自动发布；L16音频断言失败、黄金协议超时、AC-03缺图/源声音未接与真实手机/Heybox/GPU缺口保留，本轮不标记为已修复。提交1.4.0的本地构建、验证、上传与回执核对已完成。
- 证据/再执行：MAINT-20261201-13为正式记录；忽略shots/ignored/release-1.4.0-20261201保存完整构建/测试/上传日志、版本回执和源/产物SHA，不纳入源码提交。后续查状态使用既有remote versions/remote info，不能因未等到审核结果而重复上传同版本。
- 1.4.1 发布（MAINT-20261201-22）：保持 `@heybox/hb-sdk@0.9.9`，同步 `miniapp/package.json` 与 `miniapp/package-lock.json` 至 `1.4.1`，完成 `miniapp/`（`1054` 文件 / `99.7 MiB`）与 `shanghai-metro/`（`54935 KB` / `1123` 音频）正式双构建后通过 `hb-sdk remote deploy --auto-publish --json` 上传 `1054` 文件（`99.67 MiB`）并提审成功；`remote versions`/`remote info` 回执确认 `1.4.1` `auditing`、`autoPublish=true`、无报错/驳回，当前线上 `1.4.0` `released`，回执存忽略目录 `shots/ignored/release-1.4.1-20261201/`。
- 1.5.0 图标更换与提审（MAINT-20261203-03）：保留既有 `parts/`（77 份）与 `golden/`（3 份）逐字节不变（继承 `MAINT-20261203-02` 全套单测/黄金/全线回归结论，未改动 `android/res/drawable/ic_launcher.png`），将用户上传图标去外部白边并按 LANCZOS 缩至 `200×200` RGBA PNG 永久替换 `miniapp/assets/icon.png`（`94206 B`，SHA-256 `93c648b5aef0b4b2adbb2ed4fa3aba70287ad39abb1f0c2e315019b76de55d5c`），同步 `miniapp/package.json` 与 `miniapp/package-lock.json` 至 `1.5.0`。完成双端正式构建（小程序 `1064` 文件 / `96.3 MiB`，普通版 `55056 KB`），并通过 `maintenance.test.js`（15/15）、`regress_miniapp_handshake.js` 与 `regress_stair_transition.js --miniapp` 后，通过 `hb-sdk remote deploy --auto-publish --json` 恢复上传并提审成功；`remote versions`/`remote info` 确认 `1.5.0` 为 `auditing`、`autoPublish=true`、远端新图标 `_hb/basic-info/icon.93c648b5aef0.png`、线上仍为 `1.4.1`（`published`），证据存忽略目录 `shots/ignored/release-1.5.0-20261203/`。

## L069 独立 Android 离线包与移动宿主优化

- 状态：待验证
- 更新：2026-12-02
- 实际处理：android/提供manifest、Java WebView宿主/流式LocalAssets、当前miniapp原图标与说明；scripts/build-android.js由npm run build:android执行原miniapp sync/build、普通build、SDK资源/Java8匿名接口/D8、zipalign和持久本机v2/v3签名。parts/68_android_host.js只对MetroAndroid启用ASCII音频映射、原生旋转和后台/返回键行为。源码/图标按真实文本或二进制SHA纳入维护。
- 原声/性能：复用当前miniapp1049段Base91载荷，核验缓存元数据后解成原Ogg，未再转码；其余74段原MP3、全1123段封包，资源406963186→59043872字节。Java仅流式读取，音频支持单段Range/206/416和HEAD，无全包读入、网络权限、file访问或JS接口。已有触控/画质/分辨率/安全步长不变；60Hz只是请求，不承诺真机帧率。
- 已执行：host11组、真实LocalAssets JVM61检查、APK正式资产浏览器10项通过，实际Ogg播放、后台暂停/清键/音频挂起、用户手势恢复、存档跨reload并通过公共物理子步连续性已测。签名/对齐、ZIP CRC/重复项、1123音频逐SHA/存储方式、原声来源SHA、82个构建源SHA和正式HTML/deploy一致性、图标解码像素相同均通过；APK无源码/密钥/密码。移动横竖屏回归通过。
- 构建问题记录：首次aapt2中文路径、第二次javac lambda依赖、第三次JDK21拒绝source7分别失败；ASCII路径+匿名回调/source8正式第四次构建成功。原拟追加lambda stub方案未运行，不将JDK系统javap显示当成SDK stub实测；SDK stub实际class major52，不是65。历史失败保留，不声称前三次成功。
- 剩余/验收：完整默认链已跑：静态230文件/228字段、42/42单元与smoke/ATO/modules/L3通过，随后L16既有音频互斥断言失败exit1，后续含golden短路未执行；小程序醉白池原生/JS兜底双段独立补验通过。真机Android/WebView安装、音频/后台/触控、温升/FPS待用户设备后验。保持android/.signing/才能覆盖升级；浏览器blob导出未原生专项适配。第三方素材授权、应用商店上传/发布不包含。源码清单与重建说明见android/README.md、MAINT-20261201-14至17。

- 后续反馈：1.4.0用户报告音频与卡顿，兼容加载/解码及DRS修复转L070与MAINT-20261201-18；此前封包/桌面测试通过不代表真机故障已解决。

- 重新封包（MAINT-20261201-23，2026-12-01）：维护基线22号开工检查通过，记录全部parts与旧APK的SHA。本轮只改Android manifest/versionCode/UA及构建说明，使用当前共享源码重建miniapp原sync与普通版，再封独立APK1.4.2；小程序版本不改、不上传发布，不额外修改两端业务逻辑。继续复用原签名/原声/Opus兼容器，待重新构建/测试/核验后补记实际结果；状态仍待真机验证。

- 23号验收：build:android完成双端默认构建与APK1.4.2，签名证书与既有包一致；test:android exit0（host12、engine13、真实LocalAssets JVM61、正式包/assets/浏览器13项，原生/纯JS真实PCM、后台/清键/暂停/存档连续性，错误/失败请求/直接媒体请求均[]）。typecheck内置静态通过、本机未装tsc，45/45默认单元12821断言通过。1123音频逐源/成品SHA、离线Opus、82构建源、HTML/deploy/入包相同、无密钥源码入包和旧包保留已核验；76份parts全部不变。结果见MAINT-23；不声称本轮全量/golden或真机通过。

- 2026-12-02重新封包（MAINT-20261202-11）：已记录当前全部parts和旧APK的SHA，开工基线MAINT-20261202-10无差异；仅改Android manifest的1.4.3/10403、对应UA及构建说明，不改变两端业务源码或miniapp版本。下一步执行host/音频单元、JVM、静态/默认单元、docs:record/check、build:android的miniapp原sync及普通版构建、正式APK回归与签名/完整性/来源保护核验，实际结果后补。

- 2026-12-02实际结果（11号）：build:android完成两端当前源码构建并封1.4.3/10403，签名与1.4.2一致；test:android exit0（host12、engine13、真实JVM61、正式/assets/浏览器13项），5线6段Opus/MP3及强制原生Opus失败的3段纯JS真实PCM、后台/按键/存档恢复与渲染检查均通过，错误/请求失败/直接media请求均[]。miniapp握手回归passed:true且artifactsUnchanged:true；45套单元16268断言与内置静态237文件/228字段通过。77份parts及旧APK不变，1123音频/83构建源/decoder与ZIP内容一致，SHA a4038323cd85ed318fcdf1f4909a4d2cd60772cd474b4a9492038a784f0ae6cb。最终文档记录同号更新，完整链/golden与真机未执行，不记已知问题已修复。

## L070 APK字节报站、本地Opus兜底及渲染限额

- 状态：待验证
- 更新：2026-12-01
- 实际处理：68_android_host仅对MetroAndroid设置decoder URL、音频/渲染策略；60_audio恢复小程序原_startPaJsItem完整方法，与1.4.0入包源码逐字一致；新增仅APK调用的_startPaBinaryItem走同源fetch字节，普通HTML仍走原媒体入口。请求有取消/超时，解码期间保持busy，旧token不能缓存/发声，暂停后解码完成仍等待继续；PCM缓存限制3段/12MiB。build-android从miniapp原sync结果封入既有opus-dec.js并记录SHA。
- 性能处理：APK低/中/高65/105/160万像素且全部直出，保留原硬件MSAA策略；70_core仅APK的DRS与自动降档共用实际下限，允许最后短步到达0.80/0.62；普通/小程序保留原DRS_MIN降档判定及0.04死区。精细只在触达下限且持续慢时临时降标准，不写画质设置、不改安全物理步长。该取舍减少后期与像素开销，不能当作实机帧率结论。
- 已执行：旧包媒体失败模拟复现；新增android_audio.test.js执行真实引擎和核心函数12组通过，host扩展为12组通过，typecheck内置静态通过。原测试保留并加强原生/assets/路径、直接媒体阻断、5线6段Ogg/MP3与强制原生Opus失败的本地JS兜底检查，初版正式APK浏览器13检查通过；用户要求进一步隔离后，单测13组验证APK新逻辑与其他宿主原行为，最终隔离版也通过host12/engine13/JVM61/正式浏览器13检查，以及普通与miniapp实际PA、mobile、quality回归。64组非APK核心A/B对照11520步状态/调用相同，小程序JS方法与旧包逐字相同。
- 剩余/验收：普通/miniapp原sync默认双构建与APK1.4.1/10401完成；同证书v2/v3、zipalign、1123音频/decoder/构建源SHA及旧包保护已核对。Android/双端PA/移动/画质已通过，默认完整链实际进展与失败见MAINT-19，不宣称全量已通过。保留1.4.0和原签名，建议覆盖安装不卸载。真实手机未连接，仍需用户设备后验，历史L16失败和golden超时不冒称修复。

- 范围补充（MAINT-20261201-19）：所有新加载、解码器、PCM限额、像素/后期和DRS修复仅由__METRO_ANDROID__启用；两端版本、原声源文件、存档schema与发布状态不改。构建两端仅履行仓库交付验证，不上传。

- 最终结果/限制：最终全量43/43单元12800统计断言、smoke/ATO/modules/L3/L16通过，crossover:select-route的CDP Runtime.callFunctionOn超时导致exit1，后续短路；专项的双端PA/mobile/quality独立通过结果仍有效。封包后并行源码修改不混入本APK，82份原构建输入已从当前文件或已签名HTML按精确SHA冻结保存（非完整仓库，无密钥）。不覆盖并行修改，也不以新维护ID代录它们，最终文档基线存在差异，须相应维护轮次单独完成。

## L071 根治隧道驾驶室反光闪烁与全链路无损性能增强

- 状态：待验证
- 更新：2026-12-01
- 实际处理：
  1. `71_scene.js` 将 `tunnelLights` 从 3 盏减为 2 盏（降低全场景 PBR 片元 `NUM_POINT_LIGHTS`），并在加载期预构建缓存 `envTextureUnderground()` 暗中性 `PMREMGenerator` 纹理（与室外 `envTextureFor` 保持一致的 `CubeUVReflectionMapping` 与 `0.02` 滤波格式）；
  2. `70_core.js` 新增 `computeTunnelLightPlan` 并取消 10 Hz 灯位节流：驾驶室视角两盏灯恒在车头前方 ≥18 m（+18/+42 m * dir）、近站按 `stationNear` 衰减、近终端钳位≤8 m 平滑归零，彻底消除穿透顶棚的 10 Hz 频闪；进出隧道无缝切换 `scene.environment`（零着色器重编译），站台灯改为仅切站更新位置，去重最近站遍历并修复 `headSpotHigh` 未定义 `underground` 引用；
  3. `50_train.js`、`51_l16.js` 将驾驶室前/侧窗及盖板改为低反光防眩 `MeshStandardMaterial`（`depthWrite: false`），并把 L16 头灯起点移至车鼻前方 `12.82 m`；
  4. 无损 CPU/GPU 优化：`20_route.js` 新增零分配 `frameAtInto`/`poseAtInto`（与原接口位一致）；`50_train.js` 为 `Train.update` 增加精确静止位姿缓存、隐藏列车推迟风挡重建（恢复可见时由 `updateStationCulling` 补刷）、静止零轮转跳过与 `syncCabControls` 脏键跳过；`70_core.js` 跳过不可见驾驶室屏幕（RTM/L3/外部视角）10 Hz 纹理上传；`51_rtm.js`、`51_l3.js` 增加各自门叶精确稳态缓存；`75_view.js` 仅在 FOV 变化时重算投影矩阵；`74_hud.js` 缓存 `hudReverseBtn`/`hudSpeedToggle`/`cabHoverTip` DOM 写入。
- 测试与交付：新增 `shanghai-metro/tests/unit/tunnel_lighting.test.js`（接入 `scripts/run-unit-tests.js`）与 `shanghai-metro/tests/regress_tunnel_cab_reflection.js`（覆盖普通/miniapp 双端多车型隧道连续帧亮度稳定、灯光距车头 ≥14 m 且无 10 Hz 跳变、进出洞零着色器重编译及 0 GL 错误）。修改前基线保留在忽略目录 `shots/ignored/tunnel-perf-20261201/`。
- 剩余步骤/验收条件：已完成 `docs:record` 与 `check:docs`、`miniapp/` 与 `shanghai-metro/` 正式双构建（未生成可读版）、双端 `regress_tunnel_cab_reflection.js`、双端 `test:train-performance`（及改前/改后 JSON 无损对照）、`test:rtm`、`test:webgl`、`smoke`、`regress_l3`、`regress_l16` 与 45/45 单元（12821 断言），以及 1/10/16 号线隧道驾驶截图视觉复核；既有 `perf_cab_display.js` 的 `stableRedraws.speed=0` 属原初始化语义差异且未修改测试断言，真实硬件 GPU 帧率与手机端未实测，故状态保持待验证。


## L072 全站型真站厅连通、斜坡扶梯与付费区闸机检票闭环（阶段 A–D）

- 状态：已解决
- 更新：2026-12-01
- 实际处理：
  1. 新建 `shanghai-metro/parts/41_concourse.js`：实现纯逻辑布局/分区/斜坡/闸机/时刻表函数（`concourseExitNamesFor`、`resolveStationConcourseLayout`、`evaluateConcourseZone`、`stepRampMovement`、`evaluateGateCrossing`、`extractStationTimetableRows`）、申通导视/2026.12 全网票价图/禁带品安检牌/首末班车时刻牌/便利店橱窗贴图、通用开洞助手 `concEmitSlabWithHoles`、`buildRealEscalatorStairGroup`、`buildConcourseShellAndZoning`、`createConcourseGateController` 与 `tickConcourseAnimations`；
  2. 更新 `40_world.js`（`buildViaduct` 在 `st.y >= 8.0` 岛式高架站厅域分片桥面并跳过单柱桥墩）、`42_stations.js`（接入 `resolveStationConcourseLayout`、真实开洞站台板/顶板/站厅楼板、地下与桥下双向圆形无障碍电梯、P3 设施协同、12 地标主题延展与动态闸机控制器）及 `43_stationx.js`（高架地面亭坡道直连桥下东侧站厅，地下深埋出入口楼梯直连 3 号口）；
  3. 更新 `60_audio.js`（`gateBeep`）、`70_core.js`（`walkRampTick`、`tickConcourseAnimations` 与分楼层动态点光源高度）、`73_flow.js`（连续斜坡步行/乘梯、进出闸机检票闭环、客服中心与站厅换乘口 E 键交互，保留原有 `walkLevelAt`/`clampConcourseWalk` 与非闸机直上行为）、`74_hud.js`、`80_ui.js` 及 `44_crowd.js`（仿真时钟驱动站厅与扶梯右立客流，0 新增 draw call）；
  4. 刷新 `shmetro-source/network-baseline.json`，新增 `tests/unit/concourse.test.js`（接入 `scripts/run-unit-tests.js`）与 `tests/regress_concourse.js [--miniapp]`，并补齐 `41_concourse.js` `module.exports` 全部跨分片渲染助手导出；按截图审计将站台梯口灯箱改为顶挂式、裁剪楼梯护栏扶手至 `len` 并加装端柱/圆帽、收敛裙板 LED 与闸机指示灯、将扶梯弧形端头材质切换为不锈钢金属色 `escMetal`，将 `areas[0].xMin` 按 `0.30 m` BFS 网格精确对齐宽道闸机中心 `-3.63` 并关闭侧式左围栏间隙、将岛式换乘门洞内收至 `x = 6.92`，将 `42_stations.js` 双岛站厅站台 `platTvmZ` 调回 `52.0` 避让 `(+9.32, -55.0)` 垃圾桶与 `-56.0` 立柱，并将 `tests/regress_shmetro_p3.js` 禁用态基准采样移至 `realInteraction` 之前与启用态对称。
- 剩余步骤与验收条件：已完成。`shanghai-metro/` 与 `miniapp/` 正式双构建、双端 `regress_concourse.js`、`test:shmetro:p2`（双端 532/532）、`test:shmetro:p3`（双端 532/532，`budget.delta=3`）、`test:shmetro:p4`（双端 532/532）、`test:mobile`、`test:golden`（`diffs: []`）及完整 `npm test` 全部通过，`docs:record` 与 `check:docs` 基线一致。（既有无关边界：`tests/regress_feedback.js` L201 L16 大站车速度问题属 L061 既有问题。）


## L073 站厅服务台近景玻璃过绘、RBOX 退化面数与提示条毛玻璃卡顿治理

- 状态：已解决
- 更新：2026-12-02
- 实际处理：
  1. [40_world.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/40_world.js) 新增无 `normalMap`、`FrontSide` 单面的 `MAT.concourseGlass`；[41_concourse.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/41_concourse.js) 与 [42_stations.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/42_stations.js) 将站厅玻璃围栏、楼梯栏板、挡烟垂壁、高架幕墙及服务台平板玻璃切换至 `MAT.concourseGlass`，服务台端头弧形玻璃由 `2π` 整圈改为外包半圆 `Math.PI` 并改用 `MAT.pavilionGlass`，闸机翼门倒角收敛为 `seg = 1`；
  2. [31_shapes.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/31_shapes.js) `RBOX` 增加 `r <= 1e-4` 短路直接复用 `BoxGeometry`（12 三角）；
  3. [00_head.html](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/00_head.html) 移除 `.hud-action` `backdrop-filter: blur(10px)` 消除交互提示弹窗导致的合成器逐帧回读模糊；
  4. [70_core.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/70_core.js) 限定仅在 `inTrain || level === 'platform'` 升级 AI 车完整内饰，修复浅埋地下站厅 `walkInUndergroundConc` 日照阴影屏蔽与 `nsObj.concourseLayout` 站厅顶灯定位；[74_hud.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/74_hud.js) 为 `updatePassengerHud` 增加状态键 + 250 ms 钱包/票价节流缓存；
  5. [concourse.test.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/unit/concourse.test.js) 补充 `RBOX` 退化盒、半圆弧玻璃、`concourseGlass` 与 `.hud-action` 无毛玻璃单测断言。
- 剩余步骤与验收条件：已完成。正式双端构建、人民广场服务台前后基准（三角面降 ~6.3 万，5 m 接近/贴脸/斜看降至 `13.1 / 12.8 / 13.1 ms`）、双端 `regress_concourse.js`、双端 `test:webgl`、`test:mobile`、`test:golden`（`diffs: []`）、`test:shmetro:p2`（532/532）及双端 `test:shmetro:p3`（532/532，`budget.delta: 3`）全部通过。


## L074 全线站台与站厅无损渲染优化落地

- 状态：已解决
- 更新：2026-12-02
- 实际处理：
  1. [51_rtm.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/51_rtm.js)：转向架 `def.bogies` 跳过 `rtm-source-alpha`；为车体/动门构建纹理 alpha 2D 前缀和（`satSemi` / `satLow` / `satHi` + 4 px mipmap 安全边距）索引过滤（`rtmBuildAlphaSat` / `rtmShanghaiAlphaGeometry`），精准保留半透明及 `a=0/255` 锐边过滤三角并存入共享顶点属性的 `RTM_SHANGHAI.geometries` 缓存；
  2. [42_stations.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/42_stations.js)：`mergeStationBoxes` 区分 `SURF/REG` 桶并将同桶 `I`/`N` 几何补齐顺序索引后统一合批；非 PSD 玻璃换用 `MAT.concourseGlass` / `MAT.pavilionGlass`；状态灯座/撑臂/垃圾桶/消火栓/端栏等高频细节 `RBOX` 统一 `seg=1`；电梯轿厢静件合批；按 `p.anchor?.level || p.level` 精确归类 P3 设施（站厅 `monitor`/`gate`/`security`/`aed` 全归入 `concourseItems`）形成零错配 `_occl` 分层引用；
  3. [41_concourse.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/41_concourse.js) 与 [43_stationx.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/43_stationx.js)：扶梯栏板/挡烟垂壁/天桥与地面亭玻璃全量实例化；宽通道闸机左右翼门合并为单个 `InstancedMesh`；导视灯箱按站 `matCache` 去重纹理材质；换乘地贴箭头实例化、栏杆玻璃改无法线轻量材质；
  4. [71_scene.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/71_scene.js) 与 [70_core.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/70_core.js)：拆分 `surfaceWorldGroup` 与 `trackWorldGroup`；新增 `evaluateSealedUnderground`、`isSealedUndergroundObserver`、括号式 `beginRenderOcclusion()` / `endRenderOcclusion()`（地下站厅按 `|z| < 28 || |z| > 51` 保留梯井轨行区视野、站台梯口 `|z| ∈ [28, 62]` 保留站厅可见、不影响离屏或测试相机渲染）、步行态玩家列车距离剔除与地下阶段收紧 `AI_RS`/`AI_CD` 并跳过 `updateCityLOD`；
  5. 同步更新 [concourse.test.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/unit/concourse.test.js)、[repairs.test.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/unit/repairs.test.js) 与 [rtm_shanghai.test.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/unit/rtm_shanghai.test.js) 单测并重新生成 `network-baseline.json`。
- 剩余步骤与验收条件：已完成。全量 45 组单测（12843 断言）、`typecheck`/`check:assets`/`check:shmetro`、双端构建（普通版 `55024 KB` + `miniapp/` `1054` 文件 `99.7 MiB`）、12 视角 A/B 严格 0 像素偏差（`12/12 diffPx=0, maxCh=0`）、只读截图视觉审查、4 站代表视角基准提升（罗山路桥下站厅中心降至 `188 calls / 400k tris / 5.8 ms`、人民广场站厅降至 `286 calls / 323k tris / 9.3 ms`、南京东路站台降至 `439 calls / 858k tris / 15.5 ms`），以及 `regress_concourse` 双端、`regress_rtm_shanghai` 双端、`regress_tunnel_cab_reflection`、`test:golden`、`test:mobile`、`test:webgl` 双端、`test:shmetro:p2`（532/532）、`test:shmetro:p3` 双端（532/532，`budget.delta: 3`）和 `test:shmetro:p4`（532/532）全部通过。


## L075 站厅全 5 通道闸机通行/动效与服务台邻近剔除抖动修复

- 状态：已解决
- 更新：2026-12-02
- 实际处理：
  1. [73_flow.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/73_flow.js)：`clampConcourseWalk` 针对 `b.tag === 'shmetro-p3-gate'` 使用 `rx = 0.14, rz = 0.22`，让全部 5 个闸机通道均可在 6 组机柜保持实体的前提下顺畅通行；`clampWalk` 传出 `local.x` 驱动近闸提前预开与按通道检票触发；按新需求同步更新 [shmetro_facilities.test.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/unit/shmetro_facilities.test.js)、[shmetro-p3.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/lib/shmetro-p3.js) 与 [tests/README.md](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/README.md)；
  2. [41_concourse.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/41_concourse.js)：扩展 `createConcourseGateController` 为 4 窄 + 1 宽全 5 通道分别维护翼门开合与指示灯（保留 `2 InstancedMesh` 与 `_occlNodes.length === 4` 契约），并将客服中心端头 `ARC_GLASS` 切回单面 `MAT.concourseGlass` 优先；
  3. [70_core.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/70_core.js)、[74_hud.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/74_hud.js)、[00_head.html](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/00_head.html) 与 [concourse.test.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/unit/concourse.test.js)：收紧 `nearExit3`、新增 `isNearConcourseWell`、地下站厅阴影瞬时收敛、`updatePassengerHud` DOM 状态缓存、移除 `.walk-bar` `backdrop-filter`，并新增 5 通道与邻近剔除单元测试。
- 剩余步骤与验收条件：已完成。双端构建（普通版 `55035 KB`、小程序 `96.2 MiB`）完成；45/45 单元测试（16268 断言）、`typecheck`/`check:assets`/`check:shmetro`、`regress_shmetro_p3.js --miniapp`（532/532 站全通与全 5 闸道校验）、`regress_concourse.js --miniapp`、`regress_mobile.js`、`regress_line_picker.js --miniapp`、`regress_shmetro_miniapp.js` 与 `npm run test:golden` 已于最后源码改动并重编双端后全部通过（专项 20/20 闸道步行与 18/18 服务台 A/B 5/5 视角 `diffPx=0` 实测已于终包前完成验证）。


## L076 小黑盒小程序入口分片按需加载与全屏主菜单适配修复

- 状态：已解决
- 更新：2026-12-02
- 实际处理：
  1. [miniapp/scripts/sync-parts.mjs](file:///e:/project/2026-10-18-08-53-46/miniapp/scripts/sync-parts.mjs)、[miniapp/.gitignore](file:///e:/project/2026-10-18-08-53-46/miniapp/.gitignore) 与 [miniapp/src/main.js](file:///e:/project/2026-10-18-08-53-46/miniapp/src/main.js)：将 9 份 ~51.5 MB 静态大数据拆出为 `public/assets/data-*.js` 经典异步脚本分片并先初始化小黑盒 SDK，普通单文件 HTML（`build2.js`）保持全量内联；
  2. [71_scene.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/71_scene.js)、[34_shmetro_assets.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/34_shmetro_assets.js)、[35_shmetro_profiles.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/35_shmetro_profiles.js)、[37_shmetro_facilities.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/37_shmetro_facilities.js)、[50_train.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/50_train.js)、[51_rtm.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/51_rtm.js)、[59c_l16_audio.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/59c_l16_audio.js) 与 [80_ui.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/80_ui.js)：在 `buildService()` 解算路线前按需加载所需分片；补齐惰性加载前 `SHMETRO_DATA === null` 防护，并在 P2/P3/P4 `configurationCoverage()`（[shmetro-p2.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/lib/shmetro-p2.js)、[shmetro-p3.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/lib/shmetro-p3.js)、[regress_shmetro_p4.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/regress_shmetro_p4.js)）于静态 532 站审计前预载 `SHMETRO_DATA`；为选线背景 `buildHero()` 在未进局前提供安全回退（并保留 `if (model === 'L16') return l16BuildCab(this);` 字符串契约）；接入首屏 `#bootSplash`、WebGL 探针无属性回退及错误提示重构；
  3. [00_head.html](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/00_head.html) 与 [70_core.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/70_core.js)：新增 `#bootSplash`、将 `.route-list` `overscroll-behavior` 改为 `auto` 恢复滚动链，完善 `@media (max-width:1180px)`、`(max-height:760px)`、`portrait`/`(max-width:760px)` 粘底栏与 `max-height:520px/430px` 紧凑档布局；并在菜单弹窗（`#briefing`/`#fareModal`/`#saveCodeModal`）打开时暂停背景 `hero` 重绘。
- 剩余步骤与验收条件：已完成。小程序主入口拆包后降至 `2,845.71 kB`（gzip `863.05 kB`）、9 份 `data-*.js` 独立输出、整包 `96.2 MiB <= 100 MiB`；普通版 `55035 KB` 同步构建完成；重编双端后 `regress_shmetro_p3.js --miniapp`（532/532）、`regress_concourse.js --miniapp`、`regress_mobile.js`、`regress_line_picker.js --miniapp`、`regress_shmetro_miniapp.js` 与 `npm run test:golden` 均已通过，45/45 单测与文档基线全部校验通过。


## L077 小黑盒小程序入口与 3D 模拟引擎解耦，防止下载解析与同步初始化阻塞 SDK 握手超时

- 状态：已解决
- 更新：2026-12-02
- 实际处理：
  1. [miniapp/vite.config.js](file:///e:/project/2026-10-18-08-53-46/miniapp/vite.config.js)：设置 `build.modulePreload: false`，消除受 `connect-src 'none'` 拦截的预加载 `fetch` 回退并避免抢占入口带宽；
  2. [miniapp/src/main.js](file:///e:/project/2026-10-18-08-53-46/miniapp/src/main.js)：剥离静态 `import './parts.bundle.js'`，改为 `hbSDK.onHandshakeStateChange` 就绪/失败（或最长 `2500 ms` 让步窗口）后动态 `import('./parts.bundle.js')`，并以 `gameReadyPromise` 串行化 `hydrateHostSaves()` 与 `window.__sim.applyExternalSaveSnapshot`、回补触摸态/赞赏入口同步，以及引擎分片加载失败独立重载页；
  3. [regress_miniapp_handshake.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/regress_miniapp_handshake.js)：新增模拟小黑盒宿主 iframe 握手回归（不剥离 Runtime Gate 与 CSP，故意将引擎分片延迟 `2500 ms`，断言入口 `< 300 KB` 且不含 `WebGLRenderer`/`__METRO_DATA_RX__`/`rel="modulepreload"`、`sdk.handshake` 在引擎抵达前完成且零 CSP/控制台错误）。
- 剩余步骤与验收条件：已完成。双端正式构建完成（普通版 `55035 KB`，小程序 `1064` 文件 `96.2 MiB`，首包 `dist/assets/index-DN37ss3S.js` `225.65 kB` / gzip `64.37 kB`、引擎块 `parts.bundle-DCMBeZ0K.js` `2,621.54 kB` / gzip `799.72 kB`）；`regress_miniapp_handshake.js`、`45/45` 单测（16268 断言）、静态校验与 6 项 `--miniapp`/移动端回归全部通过。


## L078 全网 21 条线路与全站渲染/CPU 帧率系统性根治

- 状态：已解决
- 更新：2026-12-04
- 实际处理：
  1. [70_core.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/70_core.js) 与 [52_ai.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/52_ai.js)：AI 步进降频至 30 Hz 并跳过离屏 `syncVisual`（`_visualDirty` 按距离补刷），新增 `buildTrackWorldCullIndex`/`updateTrackWorldCulling`（保留 `mtc-track-*` LOD），驾驶舱与远距 AI 遮挡剔除乘客/玻璃，单 `SpotLight` 头灯融合远近配光并保留 `headSpotHigh` 零强占位对象，保持 `drsMinScale = 0.8` 兼容既有 APK/普通版 DRS 契约；
  2. [40_world.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/40_world.js)、[48_signals.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/48_signals.js) 与 [47_city_proto.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/47_city_proto.js)：世界/信号切片细化；城景近景合并+顶点色单一复用材质、远景单盒体实例化并补充包围球与 `CITY_FAR_GEO_CACHE` 注册；
  3. [50_train.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/50_train.js)、[51_l3.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/51_l3.js)、[51_l11.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/51_l11.js)、[51_rtm.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/51_rtm.js)、[44_crowd.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/44_crowd.js)、[42_stations.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/42_stations.js)、[71_scene.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/71_scene.js) 与 [74_hud.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/74_hud.js)：低模化乘客、L3 移动端头车点光+桌面 13 灯兼容+车门分桶合批、L11 缓存门材质+同侧同向 5 扇合并+`L11` 共享资源保护、地下站厅 `concourseGroup` 独立剔除、移动端减半站台光与跳过桌面表盘，并再生 `network-baseline.json`；新增 [perf_ui_budget.test.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/unit/perf_ui_budget.test.js) 与 [regress_perf_all_lines_and_phones.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/regress_perf_all_lines_and_phones.js)。
- 剩余步骤与验收条件：已完成。普通版（`55053 KB`）与小程序（`1064` 文件 `96.2 MiB`）双端正式构建完成；全网 27 条线路记录（21 线全覆盖）实测 draw calls `72–295`、三角 `13.7–23.1 万`、活跃光源 `4–8` 盏、均步进 `0.16–3.38 ms`；47/47 单元测试、`test:golden` 及 15 项浏览器回归（含 `regress_l3.js`、`regress_webgl_lifecycle.js --miniapp` 23 阶段与 `regress_shmetro_p3.js --miniapp` 532/532 站）全部通过。


- 契约对齐（2026-12-04）：按用户决定保留 30Hz AI 决策与离屏视觉惰性同步，不回退 120Hz。实际处理：`tests/regress_operations.js` 的调用预算断言改为按节拍推导（`SUBSTEPS=ceil(0.1×120)`、`SUBSTEPS_PER_DECISION=ceil(0.032×120)`、`expectedDecisions=ceil(SUBSTEPS/SUBSTEPS_PER_DECISION)`；车体同步次数等于可见 AI 数；离屏 AI 必须全部标记 `_visualDirty`），并在读取离屏 AI 车门镜像前调用 `ai.syncVisual(true)` 走可见补刷路径；同步修订 `docs/ENGINEERING.md` 第 11 节 AI 条款与 `shanghai-metro/tests/README.md` 的 `test:operations` 行。未改 `shanghai-metro/parts/`、`tests/golden/`、`miniapp/`、`android/`，未放宽其它断言或容差。
- 契约对齐验收（2026-12-04）：`node tests/regress_operations.js` 退出 0；`node scripts/run-unit-tests.js --no-maintenance` 46/46 套件 16275 断言 0 失败；`npm run typecheck` 240 文件 0 错误。剩余：默认链 `regress_passenger_dispatch.js`（接管位姿）仍未修复，完整 `npm test` 未通过前不标记全量通过；维护机制测试、`docs:record` 与 `check:docs` 结果见 MAINT-20261204-01。


## L079 多机型手机屏幕比例适配与「UI 偏下」系统性修复

- 状态：已解决
- 更新：2026-12-02
- 实际处理：
  1. [miniapp/src/main.js](file:///e:/project/2026-10-18-08-53-46/miniapp/src/main.js)：增强 `applyWindowInfo()` 写入 `__METRO_HOST_WINDOW__`、钳制异常 `safeArea` 并按可视区动态更新 `--app-h`；
  2. [shanghai-metro/parts/75_view.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/75_view.js) 与 [80_ui.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/80_ui.js)：新增 `syncAppViewportMetrics()` 计算 `--app-h` 与 `--mob-scale` 并监听 `visualViewport` 及 `boot()` 初始同步；
  3. [shanghai-metro/parts/00_head.html](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/00_head.html)：全面将 `dvh` 替换为 `--app-h`，移除竖屏 `.menu-bottom` 粘底并优化 `flex:1 0 auto` + 横滑 `.settings`、`540–760px` 横屏恢复 2 列网格、横屏紧凑 `#walkHudBar` 零裁切展示全 5 按钮、上提横竖屏底栏、竖屏 `#hudPa`/`.toast-area`/`#stationBanner` 避让 `.hud-left`。
- 剩余步骤与验收条件：已完成。12 机型（含 `320×568`、`667×375`、`844×390`、`932×430` 及 `390×756` 宿主窗口失配）普通版与小程序回归、`regress_mobile.js`、`regress_miniapp_handshake.js` 及独立视觉复核均通过（`VISUAL_PASS`）。


## L080 加速奔跑踏出楼梯/扶梯口进入站厅时的瞬间卡顿与回拽定位根治

- 状态：已解决
- 更新：2026-12-03
- 实际处理：
  1. [70_core.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/70_core.js)：实现 `subtreeHasLights()` 与 `hideGroupKeepLights()` 并在 `beginRenderOcclusion()` 与 `_culledByDist` 替代直接隐藏整列 `train.group`/`ai.train.group`，彻底消除踏出梯口触发全场景着色器重编译；收紧地下步行 `AI_RS/AI_CD` 至 `140/160`；接入 `warmStationConcourseTextures()` 分帧预热当前站站厅纹理；
  2. [41_concourse.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/41_concourse.js)：调整 `stepRampMovement()` 退出死区至 `-0.005 / 1.005` 并按 `Math.max/min(nextZ, minExitZ)` 顺滑保留加速前冲位移；
  3. [concourse.test.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/unit/concourse.test.js) 与 [regress_stair_transition.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/regress_stair_transition.js)：覆盖梯顶冲刺顺滑踏出、`hideGroupKeepLights` 保灯、全线路楼梯→站厅零着色器重编译与零回拽验证。
- 剩余步骤与验收条件：已完成。双端正式构建完成（普通版 `55056 KB`，小程序 `1064` 文件 `96.2 MiB`，入口首包 `dist/assets/index-aevzg76O.js` `226.47 kB`）；`regress_stair_transition.js`（普通版与 `--miniapp`）、47/47 单元测试（16290 断言）、`test:golden` 与关联浏览器回归全部通过。


## L081 RTM 原车壳的可视座位网格为空使通用内饰乘车断言失效

- 状态：已解决
- 更新：2026-12-04
- 实际处理（本轮范围）：`tests/regress_ride.js` 夹具从「第一张线路卡」改为按 `aria-label` 选择 6 号线线路卡，并在进入驾驶后新增 `genericShellFixture` 断言（`lineNo === '6'` 且 `_rtmProfile` 为空）。未改 `shanghai-metro/parts/`、`tests/golden/`、其它测试断言或容差。
- 验收（2026-12-04）：`node tests/regress_ride.js` 退出 0（`genericShellFixture={route:'full6',lineNo:'6',model:'06C01',rtm:false}`，`carHasSeatedPassengers={seats:13,total:9,seated:7}`，`seated: true`，`crossedGangway: {car0:0,car1:1}`，`aiTakeover` 与 `tookOverAi` 通过，`fail: []`，`errors: []`）；`npm run typecheck` 240 文件 0 错误。
- 修复（MAINT-20261204-04）：
  1. `scripts/convert-rtm-shanghai.js`：新增 `interiorFaces` / `interiorDeck` / `seatCushion`，把源 `seatPos` 用车体 transform 换算为运行时座位并实测座垫与车厢地板；`roles[]` 增加 `deck` 与 `seats`，`assets:rtm` 重新生成 `51_rtm_data.js`（`check:rtm` 通过）。
  2. `51_rtm.js`：`rtmShanghaiBuildCar` 返回 `deck`、`seats`，尾车翻转时座位取反。
  3. `50_train.js`：新增 `buildCarPassengersRTM`（空位 `seatSpots` + 坐姿/站姿乘客，坐姿按实测座垫顶面下沉，站姿以 `deck` 为地面）；`buildCarPassengers` 命中 RTM 座位网格时走新分支，通用路径不变。
  4. `73_flow.js`：新增 `trainDeckY()`，车厢内步行、就座高度与就座位置改用实测 `deck` 与座位 `bodyX`/`top`；未改通用车壳数值。
  5. 测试：`tests/unit/rtm_shanghai.test.js` 增加座位网格与地板来源用例；`tests/regress_rtm_shanghai.js` 每条线路断言座位网格完整性并实际执行玩家就座/站起。
- 验收（2026-12-04）：`npm run check:assets`、`npm run check:rtm` 通过；`npm run typecheck` 240 文件 0 错误；单元 46/46 套件 16275 断言 0 失败（`rtm_shanghai.test.js` 12/12）；`regress_rtm_shanghai.js` 普通版与 `--miniapp` 均退出 0（`passed: true`，每条线路 `walked/entered/sat/stood` 全为 true）；`regress_ride.js`、`regress_quality.js`、`regress_passenger.js`、`regress_passenger_dispatch.js` 退出 0。
- 已知边界：RTM 逻辑载荷 `operationalPassengerCount` 仍按旧通用模板计算，与可视占座不再逐一对应；`regress_feedback.js` 的两项既有失败改由 MAINT-20261204-06 / L082 处理；上传/提审/发布与真机验收未执行。


## L082 16号线大站车速度断言与运营表冲突、双岛站台售票机净空不足 2.5m

- 状态：已解决
- 更新：2026-12-04
- 实际处理（用户逐项批准）：
  1. `shanghai-metro/tests/regress_feedback.js`：L201 由 `vMax >= 95` 改为「巡航峰值 75–120 km/h 且各停站到站偏差 ±20 s 内」，并同步脚本头注释；未改其它断言、容差、金标准。
  2. `shanghai-metro/parts/42_stations.js`：双岛站厅站台 `platTvmZ` 由 `52.0` 改为 `53.0`；双岛站台垃圾桶 z 由 `-55` 改为 `-61.5`（渲染与 `obstacles` 共用同一数组）；岛式/侧式与其余垃圾桶位置不变。
  3. `shanghai-metro/tests/regress_feedback.js`：第 10 步重建前补 `S.G.mode = 'loading'`，与生产入口一致，消除重建窗口里的 `pageerror`；其它断言、容差未改。
- 验收（2026-12-04，重建后的双端产物）：`node tests/regress_feedback.js` 退出 0（`passed: true`、`errors: []`）；`regress_concourse.js` 双端 `ok: true`；`npm run test:shmetro:p2` 与 `:miniapp` 均退出 0（`failures: []`）；滴水湖站台售票机距梯口锚点 2.8 m（≥ 2.5 m）。
- 网络基线：`42_stations.js` 改动后按既有生成器 `node scripts/shmetro-network.js generate` 重新生成 `assets/shmetro-source/network-baseline.json`（差异仅 `parts/42_stations.js` 的 `sha256` 一行）；`shmetro_network.test.js` 186/186、`npm run check:shmetro` 退出 0。
- 未执行：上传/提审/发布、真机验收。


## L083 提交整理：本地缓存不入库、第三方源入库、金标准随源码入库

- 状态：已解决
- 更新：2026-12-04
- 实际处理（用户逐项批准）：
  1. `.gitignore`：新增 `shanghai-metro/tests/shots/`、`__pycache__/`、`*.pyc`、`/.tmp/`、`/.dsh-ops/`、`/.dsh-vision-router/`、`/sfx_demo/`、`/stgj-mirror-raw/`。
  2. 提交 `a11f40a`：源码、测试、文档、构建脚本与忽略规则（238 文件）。
  3. 提交 `e9499b3`：第三方模型/字体/运营表源（865 文件，约 157 MB）。
  4. 提交 `512a30b`：小程序与 Android 壳源码（23 文件，产物不入库）。
  5. 提交 `c361ba9`：合并 `origin/main`（零冲突）。
  6. 提交 `f7676be`：只保留 `上海地铁模拟驾驶.html`（普通版产物，54.0 MB），从版本库移除 `上海地铁模拟驾驶-可读版.html`；随后 `git push -u origin master` 成功，`master` 已跟踪 `origin/master`。
- 验收（2026-12-04）：`npm run check:docs` 通过（727 源码 / 9 文档）；推送后本地与 `origin/master` 一致，工作树干净。
- 未执行：上传/提审/发布；真机验收。
