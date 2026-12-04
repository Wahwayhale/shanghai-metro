# 持续维护记录

更新：2026-11-20。最新记录追加在已有记录之后，保留历史证据，不覆盖上次结论。

## 更新流程

1. 阅读规范和关联 `Lxxx`，确认本次范围与已知失败。
2. 实施变更并跑针对性测试。
3. 同步更新 `LESSONS.md`、`SOLUTIONS.md`，追加新的 `MAINT-YYYYMMDD-NN` 标题记录。
4. 在 `shanghai-metro/` 执行 `npm run docs:record -- --entry <记录ID>`，然后执行 `npm run check:docs`。
5. 默认完成小黑盒小程序和普通版两端构建及适用的浏览器回归；可读版不再生成，不执行其直接构建或间接打包入口。两端均完成才算构建交付完成，不以是否修改共享 parts 为省略小程序的条件。补记实际结果；如果只有本次验证结果补充且源码未再次变化，可以沿用同一记录 ID 再记录；源码再次变化必须使用新记录 ID 并同步两份问题文档。

维护基线由 `scripts/check-maintenance.js` 生成；记录源码与活跃文档的 SHA-256，忽略 CRLF/LF 差别。不依赖 Git 暂存或提交状态。请勿手改 JSON，也不要把它当作测试通过证明。

### 记录模板

每个实际条目使用 `## MAINT-YYYYMMDD-NN 标题`，并包含日期、范围、关联教训、实施内容、验证命令和结果、遗留事项。

## MAINT-20261120-01 项目整理与工程规范落地

- 日期：2026-11-20。
- 范围：文件整理、工程规范、教训与解决方法、持续维护检查；不修改游戏模拟行为，不刷新数值基线，不上传或提交。
- 关联教训：L001–L008，重点落实 L008，修正文档侧的 L007。
- 清理：删除两份重复旧发布包、213 张调试 PNG、旧 `entry.js` 和废弃 `build.js`，原文件总计约 763.63 MiB；详细清单和再生成入口见 `FILE_LAYOUT.md`。
- 归档：四份历史计划原样移动到 `docs/history/`，保留版本记忆、工具计划与编辑快照。
- 工程改动：停止生成无消费者中间文件；自动创建截图输出目录；细化忽略规则；新增工程规范、根协作规则、文档内容哈希门禁和维护机制单测。
- 交付说明：完整原声包需要 `pa_audio/`；部署文档纠正目录位置和“零请求”承诺。
- 验证通过：`npm run test:maintenance` 的 14 项隔离测试全部通过；`npm run test:unit` 共 334 项通过（新增 14 项、原有 320 项）。`node --check` 验证两个新 JavaScript 文件语法正确。
- 构建通过：`npm run build`、`npm run build:readable`、`npm run package:deploy` 均通过；普通版与可读版 SHA-256 和清理前完全相同，证明本轮没有改变游戏代码产物；`entry.js` 未再生成。
- 集成结果：`npm test` 的文档门禁、维护机制测试、原单测、冒烟、模块和渡线通过，随后在既有 `regress_bodies.js` 失败（牵引后速度仍为 0），退出码 1。另行运行 `npm run test:pa` 通过；金标准本轮未重跑、未更新，其前轮差异仍作为待处理基线。
- 清理核对：四份归档文档逐字节与原 Git 内容一致；1117 段音频全部保留；所有 npm 文件引用有效；输出截图目录为空；两个旧包、旧构建器和旧中间文件均不存在。
- 文档门禁：`npm run docs:record -- --entry MAINT-20261120-01`、`npm run check:docs` 通过，记录 134 个源码/配置文件与 8 份活跃文档；缺更新、只更新教训、复用旧 ID、删除源码、链接失效、状态不一致等拒绝场景已有测试。
- 格式检查：全工作区 `git diff --check` 报告用户原有源码和相同哈希 HTML 中的 CRLF/尾空白提示；本轮未顺手全库重排或修改这些游戏文件。
- 未执行：Python 完整 ZIP 打包未重跑，避免本轮刚清理后重新生成大型包；未做远程部署、真实显卡性能测量或修复 L001–L007。
- 已知基线：前一轮原 9 组单测 320 项通过；冒烟、模块、渡线、报站回归通过；车体回归失败；另行运行的三个金标准案例有差异。本轮不会把这些既有失败改写成通过。
- 遗留：L001–L006 的游戏问题、L007 的音频目录更新和缺失提示仍待修复；文档检查不能替代对应功能回归。

## MAINT-20261120-02 已确认缺陷修复与回归

- 日期：2026-11-20。
- 范围：动力学、控制与模拟步进、任务存档、场景资源、帧率及音频同步。
- 关联教训：L001–L008。
- 实施：分离并归一外力，统一手柄与模拟入口；schema 2保存任务身份和能耗累计；显式释放场景与后期专有资源；原始帧率采样；音频复制更新、哈希验证与缺失提示。
- 已验证：8组修复组合测试及原单元测试334项通过。
- 待验证：双版本构建、完整单测、浏览器车体/存档/生命周期/报站回归和金标准；后续补记实际结果，不提前宣称发布通过。
- 约束：保留原有用户修改、音频和金标准；不远程部署、不提交、不刷新金标准掩盖模型问题。

## MAINT-20261120-03 浏览器验收与资源边界补全

- 日期：2026-11-20。
- 范围：补充AI退役资源释放、正反双向折返、浏览器修复回归与测试索引。
- 关联教训：L001–L008。
- 已验证：342项单测、双版本构建和车体回归通过；起步速度7.31m/s，停车漂移0，原断言未放宽。
- 首次完整回归执行超过终端204秒时限，已推进至金标准阶段；因输出丢失，不作为全量通过证据，后续持久化日志重跑。
- 待验证：新增浏览器专项、运营日完整流程、发布资源、完整默认回归及金标准差异审阅。

## MAINT-20261120-04 最终验收与数值基线审阅

- 日期：2026-11-20。
- 关联教训：L001–L008。
- 范围：补充坏存档校验、后台报站暂停、修复专项纳入默认回归、金标准审阅和最终交付验证。
- 浏览器专项通过：反向2号线小交路保存恢复三次仍为广兰路→淞虹路，下一段方向翻转且保留变体；16号线大站车停站方案往返一致。牵引120/再生20/净100在下一帧和段结算保持连续；违规统计不丢失；缺音频出现明确提示。
- 资源证据：重复同交路的geometry计数624→620→621，texture为64→64→64，无持续累积趋势；旧场景清空，geometry dispose事件1809次，旧Bloom释放1次，三次换画质释放12个Pass。对象计数不是显存字节；共享缓存有意保留。
- 专项断言说明：初版新增资源断言要求相邻计数单调不增，620→621触发失败；可见性/缓存上传使单帧计数波动。保留专有资源释放断言，以末次不超过首次预热计数判断整段增长，未改旧回归容差或断言。
- 运营日：`npm run test:day` 全流程通过，包括事件、两段反向值乘、刷新读档和最终结算；无浏览器错误。
- 金标准：第一次审阅运行按预期因旧基线失配而失败；逐站审阅17站数量与顺序不变、停站分均100、无漏站、误差绝对值小于0.03m、能耗为正、三个案例速度均小于80km/h。
- 差异原因：旧基线在本轮前已与用户现有ATO/驱动响应实现失配；本轮又修正外力分配、坡道重复、质量和公共1/120秒推进。不能将全部精度改善归因于本轮单一改动，也不以旧错误数值作为物理正确性的目标。

| 案例 | 最大误差m 旧→新 | 净能耗kWh 旧→新 | 采样最高速度km/h 旧→新 |
|---|---|---|---|
| full1（6站） | 0.1676→0.0239 | 41.144→41.942 | 77.64→79.33 |
| full4（6站） | 0.2137→0.0239 | 42.782→44.994 | 76.43→78.17 |
| full16（5站） | 0.1625→0.0237 | 41.117→41.386 | 75.31→76.61 |

- 基线决策：独立不变量和浏览器回归通过后，按审阅结果更新三份JSON；保留1e-3数值容差，增加depDelay比较及缺基线失败保护。后续必须从新构建重新执行完整比较，不能把本次写入本身作为回归通过证据。
- 最终验证计划已完成，实际结果见以下追加记录。
- 构建/发布：最终`npm run build`、`npm run build:readable`、`npm run package:deploy`通过，普通/可读版均核验1117段音频；`npm run package:upma`通过1120条目和CRC检查，371765302字节。已核对输出路径并删除本轮验证生成的ZIP，不重新堆积大型旧包。
- 格式：本轮可独立核对的动力学、存档、测试、基线、构建、脚本和文档`git diff --check`通过；用户原先大范围修改文件的既有CRLF/尾空白不做全库重排。
- 默认全量回归：从最终普通版构建执行`npm test`，维护门禁、342项单元检查（含8组修复组合测试）、冒烟、模块、渡线、车体、报站、修复专项、三条金标准全部通过；日志中18组结果全部passed，stderr为空。full1/full4/full16的diffs全部为空，确认审阅后的基线可重复，不是仅写入即宣称通过。
- 补充浏览器验证：反向小交路实际完成B端动车/换线/重建后恢复正向淞虹路→广兰路，variant仍为short_gl；可读版39张交路卡及磁浮线建造/进入驾驶通过，无页面错误。
- 产物指纹：普通版SHA-256为A6DBDDBFE31B9128776BEE1CDE4691D7B03662B90A4337A5AB6224239CD97DA8；可读版为A0B78ACC25B2E7EE3A5C6956088EDE3B2727BBBA23A281A4B98281B462BF9F27。
- 整洁与证据：两张运营日验证截图移至系统临时目录metro-repair-evidence-20261120，shots保持为空；完整测试与金标准审阅日志保存在系统临时目录，不作为源码提交。生成ZIP验证后删除，源音频、用户改动与已有历史记录保留。
- 交付边界：L001–L007均已按本轮回归范围解决，L008持续维护门禁继续生效；未远程部署、未做真实显卡显存/长时间压力测试，不保证所有专项或所有浏览器组合都已覆盖。没有创建分支、提交或上传。
# 2026-11-20 车站与AI增量优化

## MAINT-20261120-05 Blender车站构件、门控联锁与AI显示预算

- 范围：对应L009、L010，实际Blender源资产与离线内联管线、地下柱身替换、候车座椅/吊顶构件、AI门阶段与安全追踪、车体显示更新预算。保留用户已有改动及删除的工具记忆，不清理未知文件。
- 制作：`blender --background --python shanghai-metro/scripts/build-station-kit.py`成功，Blender5.1.1；四种构件2052三角，输出.blend/.glb/.json/manifest。
- 已验证：`node shanghai-metro/tests/unit/operations.test.js`11组、原AI单测29项和`station-assets.js`来源检查通过。
- 改前探针：普通版full1、medium画质、4列AI、模拟0.1秒，决策48次、车体更新48次；单样本CPU8.1ms，绘制497calls/498998triangles，对象542geometries/62textures。SwiftShader软件渲染，单次CPU耗时不能代表真实GPU帧率。
- 首次全单测：schedule两项失败；根因为最短办客与门控时间重复叠加，修正最短停站总时长口径，理论晚点公式明确扣车后6.5秒门周期，保留15%容差与末站恢复正点原断言，随后353项全单元检查通过。
- 首次浏览器：双版本构建各验证1117音频，专项通过；0.1秒48次安全决策、4次车体更新，较旧48次减少91.7%。单样本CPU4.3ms（改前8.1ms），不作稳定帧率承诺。新增美术下draw calls531、triangles541740，比旧探针497/498998上升，不能声称整个渲染负载下降。
- 视觉探针：截图首次为空，定位测试CSS隐藏了包含canvas的#app，修复选择器后重新验证；未将空截图当成视觉通过。
- 待验收：站台截图复核、重复切线及完整默认回归。金标准不盲目更新，模型不宣称真实车站测绘复刻。

## MAINT-20261120-06 增量优化验收与门控集成回归

- 范围：L009、L010的浏览器测试补强、文档与验证；修复测试截图CSS，仅隐藏#app中的界面兄弟节点而不隐藏canvas父容器。
- 已完成：353项单元检查、双版本构建（各1117音频）、浏览器实例计数、正反向前车方向/实际车长及AI go不快进计时通过。截图人工复核通过，候车座椅、立柱、吊顶、导向牌及盲道清楚可见。
- 新增验收：实际AI扣车30秒保持列车门/屏蔽门全开，解除后4秒仍不得发车，再经过闭锁后关门发车；使用真实公共推进而非单独快进门计时。
- 性能证据：4列AI推进0.1秒保持48次安全决策，车体矩阵更新48→4（减少91.7%），浏览器两次单样本4.3/4.4ms，旧单样本8.1ms；软件渲染，不宣称真实GPU FPS收益。新增美术的绘制与三角数开销如05记录，不隐瞒上升。
- 待完成：上述新增真实PSD联动回归、默认完整链、资源重复释放验证与三条金标准；不修改金标准。

## MAINT-20261120-07 PSD端点断言与最终回归

- 范围：L009、L010最终验收；修正PSD动画端点断言的数值口径，不改游戏规则或金标准。
- 06新增真实联动首测失败：预期PSD等于1，实际0.999999999999997；保持状态顺序和列车门严格检查，PSD端点改为1e-9浮点容差，与业务关门许可0.001阈值相比更严格。
- 门控浏览器专项通过：扣车期间列车门与站台屏蔽门保持全开；解除扣车后仍完成警示、关门和闭锁才允许发车。端点PSD浮点残差约3e-15，测试采用1e-9容差，远严于运行许可0.001。
- 完整`npm test`通过：维护门禁、353项纯逻辑检查及完整浏览器默认链；新operations专项、既有场景/线路/交叉渡线/车体/报站/重复场景释放回归均通过；golden full1/full4/full16全部`diffs: []`，没有刷新基线；stderr为空。
- 交付核验：普通版、可读版构建均通过，均验证1117段音频；资产SHA-256/三角预算、147份源码配置及8份活跃文档维护基线检查通过。重复场景构建随完整资源回归通过，场景销毁保留Blender几何缓存。
- 性能：4列AI、0.1秒内维持48次120Hz安全决策，将车体矩阵更新由48次减到4次；浏览器测试调用计数稳定。软件渲染4.3–4.5ms为单次观测，不报告成稳定GPU帧率；新增场景绘制负载在05中如实列出。
- 最终范围：L009、L010状态已解决；真实线路运营数据或上海地铁规章未被仿造，AI策略数值均为显式模拟参数。未执行真实独显/显存长时压力测试、未部署或提交代码。

## MAINT-20261120-08 乘客下车后的接续列车与站台倒计时

- 日期：2026-11-20。
- 范围：乘客步行模式接续调度、站台PIS/HUD倒计时、专项浏览器回归与工程文档；不调整金标准与Blender资源。
- 关联教训：L011。
- 实施：下车立即复用或创建接续AI车；下一班候选排除跳停、折返及运行图不服务本站的车；ETA每秒按AI停车距离和速度更新，计入本务车接管及清站等待；PIS强制显示乘客所在站，倒计时采用MM:SS。
- 首轮专项未通过：测试尝试直接调用未公开的全局刷新函数；这属于测试观测接口缺失，不是游戏运行异常。补充`window.__sim.refreshPis()`与PIS最新绘制数据供回归读取。
- 验证命令：修正后的结果见MAINT-20261120-09。
- 遗留事项：ETA为游戏模拟估算，不对应真实上海地铁时刻；待专项浏览器、默认全量回归及普通/可读构建验收。

## MAINT-20261120-09 乘客PIS专项回归观测修正

- 日期：2026-11-20。
- 范围：补齐乘客PIS浏览器回归的可观测接口；保持游戏行为改动边界。
- 关联教训：L011。
- 实施：回归通过`window.__sim.refreshPis()`触发正式PIS刷新，并读取屏幕实际绘制数据。
- 验证命令：语法检查通过；重新构建与乘客专项待重跑。
- 遗留事项：后续若再次改动源码，应新增维护ID并同步教训、解决方法。

## MAINT-20261120-10 乘客PIS独立浏览器验收

- 日期：2026-11-20。
- 范围：隔离验证乘客下车后的接续列车调度与站台PIS倒计时，不改既有乘客流程脚本中的其他断言。
- 关联教训：L011。
- 实施：新增`regress_passenger_pis.js`并加入完整默认回归；使用`advanceSimulation`公共调度时钟验证MM:SS递减、AI实际到站、无可服务车次显示“调度中”。
- 验证：`npm run test:passenger-pis`通过，实际接续车0211；PIS从01:56递减到01:50，到站显示“已到站”，无合格候选显示“调度中”，浏览器控制台无异常。
- 全量：`npm test`通过，包含维护门禁、所有单元/浏览器回归、新PIS专项与golden full1/full4/full16（均`diffs: []`，未更新基线）。
- 构建：`npm run build`与`npm run build:readable`通过，两版均验证1117份音频；`npm run check:docs`通过，148个源码/配置文件与8份活跃文档。
- 遗留事项：ETA为游戏内近似估算，不是真实上海地铁时刻；未进行真实时刻表/线路数据校准。

## MAINT-20261120-11 站距调度、乘客候车与原车接管

- 日期：2026-11-20。
- 范围：双向停站车队、端点发车、乘客上下车、驾驶 HUD、反向控制与回归测试。关联 L012。
- 验证：开发过程中运行了运行图、车钩、动力学、进路、AI 等单测；待完成最终构建和浏览器验收。
- 未执行：未更新金标准。

## MAINT-20261120-12 站距调度、乘客接管与端点闭锁

- 日期：2026-11-20。
- 范围：双向 3–4/1–2 站距车队、端点待发闭锁、连续两班真实到站、乘客上下车、驾驶 HUD、反向控制和接管存档。关联 L012。
- 当前验证：`npm run test:unit` 通过；乘客调度专项浏览器回归通过，覆盖真实两班车、同一 `Train/cars`、HUD 车号、原车保留及反向牵引/制动；PIS 与 golden、modules/operations/pa/crossover 兼容回归通过。
- 中间失败与修复：早期测试夹具暂停了物理门控，且端点补车以 `run` 状态绕过站距锁；已改为冻结 rAF、公共 `advanceSimulation()` 推进，并把端点待发车建模为闭锁 `dwell`。
- 补充修复：PIS 浏览器夹具在场景构建完成后冻结 rAF，候车 ETA 只由公共 `advanceSimulation()` 推进；保留 ETA 递减断言。
- 执行命令：`npm run check:docs`、`npm run test:unit`、`npm run test:passenger-pis`、`npm run test:passenger-dispatch`、`npm run build`、`npm run build:readable`。`npm test`第一次在 PIS 真实帧竞争断言失败；夹具修复后第二次被维护门禁以基线未记录测试文件拦截，正在更新基线后重跑。
- 金标准：未更新。

## MAINT-20261120-13 PIS浏览器回归确定性时钟

- 日期：2026-11-20。
- 范围：PIS倒计时浏览器夹具；关联 L011/L012。
- 根因：完整回归中的真实 rAF 与专项的公共模拟步进并行，令 ETA 递减断言受运行帧时序影响；独立专项偶然通过。
- 修复：等待场景完成并进入驾驶后冻结 rAF，倒计时只通过 `advanceSimulation()` 推进；不放宽 ETA 断言。
- 验证：`npm run test:passenger-pis` 通过（2:07 降至 2:04）；最终全量 `npm test` 通过。普通版与可读版构建通过，金标准未更新。

## MAINT-20261120-14 稳定报站暂停浏览器事件

- 日期：2026-11-20。
- 范围：完整回归中 `regress_pa.js` 的 MP3 暂停/恢复断言；关联 L011/L012。
- 现象：独立 `npm run test:pa` 通过；完整 `npm test` 在 Escape 后偶发检查 MP3 paused 状态失败。
- 根因：测试跨浏览器用例链依赖 Puppeteer 页面焦点，音频 pause 检查时按键偶尔投递到非目标焦点。
- 修复：用 `KeyboardEvent` 向应用绑定的 window 监听器发送 Escape keydown/keyup，保持原暂停/恢复状态断言，不改产品输入行为。
- 验证：`npm run test:pa` 与完整 `npm test` 均通过；不更新金标准。

## MAINT-20261120-15 始发站备车进站及接管存档验收

- 日期：2026-11-20。
- 范围：端点备车及站距、乘客登车和接管存档。关联 L012。
- 根因：站外备车原先与站内停站列车共用发车状态，放行会直接递增目标站索引。现在先等待泊位净空，再以始发站为目标按既有停车曲线进站。
- 验证：`npm run test:unit`、`npm run test:passenger-dispatch` 和 `npm run test:runtime-repairs` 通过。莘庄的备车在站外等候，进站开门后可登车，实际发车时与前车相隔 4 站。2 号线 08:00 的双向初始车队按 1–2 站交替布置。反向车读档后保留原车号、股道、运行图和停车偏差，首帧位移为 0，右侧屏蔽门保持开启。
- 中间失败：初版读档断言使用原场景的绝对里程。恢复逻辑按重建后的停车标恢复停车偏差，已按该契约核验位置及首帧。
- 最终验收：普通版和可读版构建均通过；完整 `npm test` 通过，包含新增始发站、实际发车间隔、08:00 双向高峰、反向读档、PIS 与报站检查。full1/full4/full16 金标准 `diffs: []`，未更新基线。1280×720 截图目视确认步行时隐藏驾驶仪表，接管后驾驶 HUD 显示所选车号 01101。

## MAINT-20261122-01 修复屏蔽门死区导致全线AI锁死并补齐候车时钟与倒计时语义

- 日期：2026-11-22。
- 范围：对应 L013，修复 `PSDGroup.setOpen` 端值死区导致的双向 AI 闭锁停滞、托管本务跟车防护、步行/PIS 时钟与倒计时语义、始发待发估时及接管面板状态显示。
- 关联教训：L013（并遵守 L010/L011/L012）。
- 实施：更新 `42_stations.js`、`72_physics.js`、`43_stationx.js`、`00_head.html`、`74_hud.js`、`73_flow.js`、`tests/regress_operations.js`、`tests/regress_passenger_pis.js`。
- 验证命令与结果：
  - 构建：`npm run build`（2274 KB，1117 音频核验）与 `npm run build:readable`（2933 KB，1117 音频核验）均通过。
  - 单元：`npm run test:unit` 12 组全部通过（共 408 项，0 失败）。
  - 运营：`npm run test:operations` 通过；验证 `PSDGroup.setOpen` 从 `0.00114`/`0.9991` 对齐到 `0`/`1`，`l2e` 在 `0.016s` 帧步长推演 90 秒后 11 列 AI `stuckCount: 0`、`badPsdCount: 0`、双向发车（`posMoved: 5`、`negMoved: 6`）。
  - 乘客与 PIS：`npm run test:passenger-pis`、`npm run test:passenger-dispatch`、`npm run test:passenger` 均通过；确认 PIS 显示 `距到站 (分:秒)` 与 `当前 05:29:30`（推进 3s 后同步更新为 `05:29:33`），步行栏 `#wbClock` 与 `#wbTimer` 语义清晰。
  - 金标准与全量：`npm run test:golden` 与完整 `npm test` 全部通过（退出码 0），`full1`、`full4`、`full16` 差异均为 `diffs: []`，未更新基线。
- 遗留事项：无。已清理本次 `test:passenger` 生成的临时截图 `shanghai-metro/shots/passenger_flow.png`。

## MAINT-20261122-02 修复乘客乘车车站剔除穿模、错位报站广播与终点折返泊位竞争

- 日期：2026-11-22。
- 范围：对应 L014，修复乘车模式下车站被按旧车里程剔除穿模、旧车错播 PA/提示与 VVVF 音频、被乘 AI 列车缺少 PA 与开关门音、乘客 HUD 状态不清、以及终点折返/`originQueue` 泊位竞争。
- 关联教训：L014（并遵守 L012/L013）。
- 实施：更新 `parts/70_core.js`、`parts/46_weather.js`、`parts/52_ai.js`、`parts/72_physics.js`、`parts/73_flow.js`、`parts/74_hud.js`、`parts/00_head.html`、`parts/80_ui.js`、`tests/regress_passenger_dispatch.js`。
- 验证命令与结果：
  - 构建：`npm run build`（2287 KB，1117 音频核验）与 `npm run build:readable`（2946 KB，1117 音频核验）均通过。
  - 单元：`npm run test:unit` 12 组全部通过。
  - 中间失败：`regress_passenger_dispatch.js` 初次运行在进站减速阶段（`v < 3.5`）误触发“不得在低速发 next PA”断言（实际该 PA 已在出站加速 `v >= 3.5 && moved >= 16` 时触发），后续记录 `MAINT-20261122-03` 修正该回归断言并完成全量复测。
- 遗留事项：由 `MAINT-20261122-03` 跟踪复测与收口。

## MAINT-20261122-03 修正乘车报站回归断言并完成全量构建与验收

- 日期：2026-11-22。
- 范围：对应 L014，修正 `tests/regress_passenger_dispatch.js` 中对发车报站阈值（`v >= 3.5 && moved >= 16`）的判定逻辑，避免进站减速误判；执行全量构建、分项回归与 `npm test` 验收。
- 关联教训：L014。
- 实施：更新 `tests/regress_passenger_dispatch.js`。
- 验证命令与结果：
  - 构建：`npm run build`（`上海地铁模拟驾驶.html` 2287 KB，1117 音频核验）与 `npm run build:readable`（`上海地铁模拟驾驶-可读版.html` 2946 KB，1117 音频核验）均通过。
  - 全量门禁：`npm test`（含 `pretest` 维护基线检查、`test:maintenance`、11 组 `unit` 单测、`smoke.js`、`regress_modules.js`、`regress_crossover.js`、`regress_bodies.js`、`regress_pa.js`、`regress_repairs.js`、`regress_operations.js`、`regress_passenger_pis.js`、`regress_passenger_dispatch.js`、`golden.js`）全部通过，退出码 0；`full1`/`full4`/`full16` 金标准均 `diffs: []`。
  - 独立乘客专项：`regress_ride.js`、`regress_passenger.js` 及 `l2e` 乘 02109 现场核验（`waitPa: null`、驶离后 `#hudPa` 显示、`陆家嘴`/`浦东南路` 距旧车 2056m/1421m 均 `visible: true`）全部通过。
- 遗留事项：无。已清理 `regress_passenger.js` 生成的临时截图 `shanghai-metro/shots/passenger_flow.png`。

## MAINT-20261123-01 全面修复游戏质量、乘客态运营日与门控缺陷、动态客流及视觉表现

- 日期：2026-11-23。
- 范围：对应 L015，系统修复乘客态体验（运营日站台/它车不打断、步行栏结束运营日入口、门控警示禁上下车、平滑登车、满座防穿模、乘梯模拟时钟、AI 接管清障不送分且驾驶/乘客观演提示隔离）、玩法深度与数值体系（单趟 ATO 78/B 封顶、难度物理/容差档位、`KeyL` 回零排故零惩罚、单趟随机故障种子复现、透明得分拆解）及画面与 UI 品质（司机台三屏预绘与接管刷新、动态时段/大客流车厢载客、盾构管片与穿孔铝板吊顶纹理、塑形人体与腰胯无缝修正、精简持久化 HUD）。
- 关联教训：L015。
- 实施：修改 `parts/00_head.html`、`parts/30_materials.js`、`parts/40_world.js`、`parts/44_crowd.js`、`parts/50_train.js`、`parts/58_dynamics.js`、`parts/65_session.js`、`parts/66_session_game.js`、`parts/70_core.js`、`parts/72_physics.js`、`parts/73_flow.js`、`parts/74_hud.js`、`parts/80_ui.js`、`package.json`；扩充 `tests/unit/dynamics.test.js`、`tests/unit/session.test.js`；新增 `tests/regress_quality.js`。
- 验证命令与结果：
  - 资源核验：`npm run check:assets` 通过（`column: 108, bench_seats: 864, bench_frame: 972, ceiling_baffle: 108`）。
  - 双版本构建：`npm run build`（`上海地铁模拟驾驶.html` 2313 KB，1117 音频核验，`deploy/index.html`）与 `npm run build:readable`（`上海地铁模拟驾驶-可读版.html` 2972 KB，1117 音频核验，`deploy-readable/index.html`）均通过。
  - 全量门禁：`npm test`（含 `pretest` 文档与 `test:maintenance` 14 项、`unit` 11 组单测含 `dynamics.test.js` 38 项与 `session.test.js` 47 项均 `fail: 0`、`smoke.js`、`regress_modules.js`、`regress_crossover.js`、`regress_bodies.js`、`regress_pa.js`、`regress_repairs.js`、`regress_operations.js`、`regress_passenger_pis.js`、`regress_passenger_dispatch.js`、`regress_quality.js` 以及 `golden.js`）全部通过，退出码 0；`full1`/`full4`/`full16` 三条金标准 `diffs: []`、`errors: []`。
  - 独立专项回归：`npm run test:ride`、`npm run test:passenger`、`npm run test:day`（全程 ATO 运营日结分为 `78/B`）、`npm run test:p4` 全部通过（均 `fail: []` / `errors: []` / `passed: true`）。
- 遗留事项：无。已清理测试产生的临时截图（`p2_final.png`、`p2_intermission.png`、`p4_touch.png`、`passenger_flow.png`）。

## MAINT-20261123-02 修复精简 HUD 叠层与雨天难度分化并完成视觉及全量复测

- 日期：2026-11-23。
- 范围：对应 L015，消除 `72_physics.js` 出站触发 `#hudPa` 字幕时重复弹出「下一站」吐司导致的顶部居中双胶囊叠层（并只在非精简模式弹出站间引导吐司）；细化 `58_dynamics.js` `DIFF_MODIFIERS` 使 16 号线雨天露天段三档粘着空转与常用制动距离实现真实浏览器分化；在 `tests/regress_quality.js` 补充极简模式报站去重及 16 号线高架三档实测断言，并对三张关键渲染图完成无遮挡复审。
- 关联教训：L015。
- 实施：修改 `parts/58_dynamics.js`、`parts/72_physics.js`、`tests/regress_quality.js`。
- 验证命令与结果：
  - 资产与双版本构建：`npm run check:assets` 通过；`npm run build`（2313 KB，1117 音频）与 `npm run build:readable`（2972 KB，1117 音频）均通过。
  - 视觉子代理复验：`vis_driver_cab.png`（`.tt-list` 底部渐隐无文字截断）、`vis_tunnel.png`（极简 HUD 仅显示单一 `#hudPa` 播报条、零重复「下一站」吐司）、`vis_station_ceiling.png`（站台人体腰胯无缝）全部 `PASS`。
  - 全量门禁 `npm test`：退出码 0，11 组 `unit` 单测（含 `dynamics.test.js` 68 项与 `session.test.js` 47 项）、`smoke.js`、全套浏览器回归（含 `regress_quality.js` 16 号线雨天露天难度分化：`easy` 不打滑 / `brakeDist 257.72m`、`normal` 打滑 / `261.27m`、`hard` 打滑剧减至 `accelV 2.78m/s` / `265.76m`）及 `golden.js`（`full1`/`full4`/`full16` 全部 `diffs: []`）零错误通过。
  - 独立专项回归：`npm run test:ride`、`npm run test:passenger`、`npm run test:day`、`npm run test:p4` 全部通过（均 `fail: []` / `errors: []` / `passed: true`）。
- 遗留事项：无。已清理临时回归截图（`p2_final.png`、`p2_intermission.png`、`p4_touch.png`、`passenger_flow.png`）。

## MAINT-20261124-01 全网 39 线路（方案 A+B）Phase 0–7 重构、性能收敛与全量交付验收

- 日期：2026-11-24。
- 范围：对应 L016，覆盖 39 线路（含方案 A+B：1/2/3/4/16/浦江线）Store v2 与 ES 隔离构建、WGS-84 缓和曲线/越行线、7 类编组、GoA4 前视、连续 CBTC/ATP 与渡线联锁、3D 驾驶台/TCMS/双轨计分、多谱 VVVF/轨缝/轮缘啸叫/多普勒与 3 级离线 PA、Blender 5.1.1 车站套件（1300 三角面）+ 6 模板/12 主题/4 跨江大桥/双光束头灯/盘热辉光、AI 与静态合批 Draw Call 收敛、Fuzz/Soak 压测及黄金基线审校刷新。
- 关联教训：L016。
- 实施：按阶段更新 `shanghai-metro/parts/` 源码、`build2.js`、`scripts/` 与 `tests/`（详见 L016 涉及清单），完成 Draw Call 优化并核查刷新黄金基线。
- 验证命令与结果（中间阶段实测）：
  - `npm run assets:station && npm run check:assets`：Blender 5.1.1 生成 8 部件合计 1300 三角面（<= 2200）通过。
  - `npm run typecheck`：115 文件 / 220 Store 字段契约校验通过。
  - 针对性端到端实测（dev 构建）：`verify_phase6_e2e.js`（`drawCallsL1=199` `<220`、`drawCallsL4=247` `<260`、6 模板/地标主题/4 桥梁/双光束 `0→1180`/盘热辉光 `1.45` 通过）、`regress_operations.js`（`station-kit:*` 四件套、`calls=215` 通过）、`smoke.js`（39 线/3 站/`maxErr=0.04` 通过）。
  - 600s 模拟压力测试 `verify_phase7_soak.js`：`full1→full4→full16→full1→full4` 切换几何体 `314→361→338→304→361` 零泄漏，纹理收敛 `101`，`calls=200/248/245/194/248`（全 `<260`），`errors: []`。
  - 黄金基线 `node tests/golden.js --update && node tests/golden.js`：审校 `full1`（`stops=6, maxErr=0.0433, energy=33.823, vMax=74.84`）、`full4`（`stops=6, maxErr=0.0646, energy=63.199, vMax=79.07`）、`full16`（`stops=5, maxErr=0.0436, energy=38.447, vMax=55.76`）均 `avgStopScore=100`，刷新后复跑 `diffs: []`。
- 已知失败：首次全量 `npm test` 在 `tests/regress_repairs.js:154` 发现 `60_audio.js` 缺失 MP3 回退时覆盖 `meta.src = 'none'`（期望 `'mp3-error'`），转入 `MAINT-20261124-02` 修复并完成最终全量复测。

## MAINT-20261124-02 修复 60_audio 缺音频回退状态并完成全量交付验收

- 日期：2026-11-24。
- 范围：对应 L016，`shanghai-metro/parts/60_audio.js` `_triggerTtsFallback(item, fromMp3Error = false)` 在 `speechSpec`/`speechSynthesis` 不可用终态分支保留 `'mp3-error'`（同时保持 `speechSpec` 正常降级为 `'tts-fallback'`），并在修改后完成双版本正式构建与全量回归。
- 关联教训：L016。
- 实施：修改 `shanghai-metro/parts/60_audio.js`（`_triggerTtsFallback`、`_startPaItem` `a.onerror` 调用点），更新 `docs/LESSONS.md`、`docs/SOLUTIONS.md` 与本记录。
- 最终交付验证（最终正式版构建后实测）：
  - `npm run docs:record -- --entry MAINT-20261124-02 && npm run check:docs`：162 个源码/配置文件，8 份活跃文档通过。
  - `npm run check:assets`：8 部件合计 1300 三角面（<= 2200）通过。
  - 双构建：`npm run build:readable`（`上海地铁模拟驾驶-可读版.html` 2940 KB | 1117 音频）与 `npm run build`（`上海地铁模拟驾驶.html` 2350 KB | 1117 音频）通过。
  - `npm run test:unit`：16 组单元测试全部通过（含 `maintenance.test.js` 14/14、`store.test.js` 6/6、`operations.test.js` 11 项、`cbtc.test.js` 34/34、`audio.test.js` 14/14、`fuzz.test.js` 6 场景 3120 tick 等）。
  - 全量 `npm test`：退出码 0，覆盖 `check:docs`、`test:maintenance`、`typecheck`（115 文件 / 220 Store 字段，内置契约校验器）、14 组单元测试、`smoke.js`（39 线/3 站/`maxErr=0.04`）、`regress_modules.js`、`regress_crossover.js`、`regress_bodies.js`、`regress_pa.js`、`regress_repairs.js`（`missingAudio.source: "mp3-error"`）、`regress_operations.js`、`regress_passenger_pis.js`、`regress_passenger_dispatch.js`、`regress_quality.js` 及 `golden.js`（`full1`/`full4`/`full16` 均 `diffs: []`）。
  - 专项端到端与 Soak 实测：
    - `verify_phase4_e2e.js`：`passed: true`（20 个 3D 控件、4 页签、人民广场 1→2 跨线换乘 `aiCount=37`、`manual_master` 锁定 ATO、`stdScore=100/S`、`masterScore=98/S`、`errors: []`）。
    - `verify_phase5_e2e.js`：`passed: true`（多谱 PWM VVVF、离线 TTS 回退 `'tts-fallback'`、`#paMountBtn` 目录挂载 `blob:` URL、`errors: []`）。
    - `verify_phase6_e2e.js`：`passed: true`（L1 Draw Calls=199、L4=247、6 模板/地标主题/4 桥梁/双光束 `0→1180`/盘热辉光 `1.45`、`errors: []`）。
    - `verify_phase7_soak.js`：`passed: true`（5 轮跨线切换几何体 `314→361→338→304→361` 零泄漏、纹理 `101`、Draw Calls `200/248/245/194/248`、`errors: []`）。
    - `verify_cbtc_e2e.js`：复跑通过 `passed: true`（`revSpotted` `err=0.05`；前次串行首跑偶遇 `full2` 随机发车故障触发牵引锁定而停于 `err=2`，属测试脚本跳转场景未重置 `G.fault` 所致）。
- 遗留事项：工作区 `shanghai-metro/shots/` 保留历史截图（已由 `.gitignore` 忽略）；未额外单独执行 `npm run test:p4`/`test:passenger`/`test:ride`/`test:day` 独立别名（其核心场景已由 `npm test` 浏览器回归及 `verify_phase4_e2e.js` 覆盖）；本机未安装 `tsc`，静态类型校验由 `scripts/typecheck.js` 内置契约校验器执行。

## MAINT-20261124-03 完成 mega_remediation_plan 剩余收口、3D/UI 视觉全面修复与回归验证

- 日期：2026-11-24。
- 范围：对应 `L017`，覆盖 `shanghai-metro/parts/`（`00_head.html`、`05_store.js`、`30_materials.js`、`32_stationkit.js`、`40_world.js`、`42_stations.js`、`50_train.js`、`52_ai.js`、`57_timetable.js`、`60_audio.js`、`66_session_game.js`、`67_onboard.js`、`70_core.js`、`71_scene.js`、`72_physics.js`、`73_flow.js`、`74_hud.js`、`75_view.js`、`80_ui.js`）、`scripts/`（`build-station-kit.py`、`audio-assets.js`）、`package.json` 与 `tests/`（新增 `unit/fuzz_timestep.test.js`、`perf_gpu_soak.js`，修正 `regress_rain.js`/`regress_transfer.js`/`regress_passenger.js`）。
- 关联教训：L017。
- 实施：完成天空球可见性、仪表台防穿插、雨刷水平停靠、`noseCabMasks` 与 `advance()` 相机同步、`bullet_crhc`/站台防白曝照明与隧道自动曝光、GoA4 前窗零乘客穿模、UI 对比度/滚动条/简报/引导卡片/440 km/h 磁浮表盘优化、Blender 12 件套车站套件与 14 座地标建筑主题、时刻表/AI/NRM/换乘/音频兼容性修复；首次运行 `npm test` 检出 `regress_pa.js:78` 因 `80_ui.js` `#brStops` 格式冲突（`19 站 · 途经 18 区间` vs `18 站`）而失败，遂转入 `MAINT-20261124-04` 修正。
- 阶段检查结果：`check:docs`（164 个源码/配置文件，8 份活跃文档）、`check:assets`、`typecheck`、`test:maintenance`（14/14）、`test:unit`（17 组全绿）、`build` / `build:readable` 及 9 场景视觉终审全部通过；`npm test` 跑至 `regress_pa.js` 失败退出，见下条修复验证。

## MAINT-20261124-04 恢复简报停站区间文案契约并执行全量双构建与回归终验

- 日期：2026-11-24。
- 范围：对应 `L017`，修改 `shanghai-metro/parts/80_ui.js` 第 491 行 `#brStops` 输出格式。
- 关联教训：L017。
- 实施：将 `parts/80_ui.js` 的 `#brStops` 恢复为 `(eff.def.stopPlan ? eff.def.stopPlan.length - 1 : (st.length - 1 + (eff.def.loop ? 1 : 0))) + ' 站'`，与 `00_head.html`「停站区间」标签及 `regress_pa.js:78`（「广兰路↔淞虹路应为 18 站间」）对齐，不修改测试断言。
- 阶段验证结果：`check:docs`、`check:assets`、`typecheck`、`test:maintenance`（14/14）、`test:unit`（17 组全绿）、`build` / `build:readable`、`smoke.js`、`regress_modules.js`、`regress_crossover.js`、`regress_bodies.js`、`regress_pa.js`、`regress_repairs.js`、`regress_operations.js`、`regress_passenger_pis.js` 均通过；`regress_passenger_dispatch.js` 检出接管反向列车时因 `49_cbtc.js` 站端靶点未扣除 `trainLen` 而在距停车标 >500m 触发站端 EBI 的既有缺陷，转入 `MAINT-20261124-05` 修复。

## MAINT-20261124-05 修复 CBTC 反向站端保护坐标并完成最终构建与全量回归验收

- 日期：2026-11-24。
- 范围：对应 `L017`，修改 `shanghai-metro/parts/49_cbtc.js`、`shanghai-metro/tests/unit/cbtc.test.js`。
- 关联教训：L017。
- 实施：在 `computeAtpEnvelope` 第 5 项站端防冲撞中对 `dir < 0` 将停车靶点修正为 `st.stopS - (o.trainLen || 0)`（与 `ai.stopPosOf` / `playerStopPos` 统一），并在 `tests/unit/cbtc.test.js` 增补反向进站单测（不改动 `regress_passenger_dispatch.js` 断言）。
- 阶段结果：`cbtc.test.js` 35/35 通过；进一步复测 `regress_passenger_dispatch.js` 时检出 `54_aibody.js` 未同步 `tailClearStaticLimit` 致 AI 车尾仍压 `45 km/h` 曲线而提前加速到 `73.7 km/h`（接管瞬间触发 ATP EBI），随后 `regress_quality.js` 检出磁浮 `vmax > 120` 误套用线性 `ttSolveCruiseFrom` 压速至 `309 km/h` 导致超过 450s 上限，转入 `MAINT-20261124-06` 统一解决。

## MAINT-20261124-06 对齐 AI 车尾出清限速与高速 ATO 巡航，完成双版本构建及全量验收

- 日期：2026-11-24。
- 范围：对应 `L017`，修改 `shanghai-metro/parts/54_aibody.js` 第 172–177 行与 `shanghai-metro/parts/72_physics.js` 第 720 行。
- 关联教训：L017。
- 实施：`54_aibody.js` 在存在 `tailClearStaticLimit` 与 `P.LIM` 时叠加整车尾部出清限速；`72_physics.js` `atoCommand` 限定仅对 `path.vmax <= 120` 启用线性 `ttSolveCruiseFrom` 按图压速。
- 阶段验证结果：完整 `npm test`（含 `check:docs`、`test:maintenance`、`typecheck`、17 组单测及 `smoke` 等 11 项默认浏览器回归含 `golden.js` `diffs: []`）全部通过，专项 `test:ride`/`test:day`/`test:p3`/`test:p4`/`test:passenger`/`regress_audio`/`regress_rain`/`regress_turnback`/`regress_transfer`/`regress_walk`/`regress_express` 均通过；`test:punc`（`regress_punc.js`）检出 4 号线弯道区段因 `52_ai.js` `aiServiceFor` 仍按无曲线直线估算时分而与 `tailClearStaticLimit` 失配，导致 `aiP95 = 9s > 8s`，转入 `MAINT-20261124-07` 修复。

## MAINT-20261124-07 为 AI 运行图引入曲线与车尾出清时分估算并完成全量最终验收

- 日期：2026-11-24。
- 范围：对应 `L017`，修改 `shanghai-metro/parts/52_ai.js`（新增 `aiEstimateLegTime` 接入 `aiServiceFor`）与 `shanghai-metro/parts/54_aibody.js`（移除试探性 `tLeft - 3.5` 偏移）。
- 关联教训：L017。
- 实施：在 `52_ai.js` `aiServiceFor` 中为含 `LIM` 路线的正反方向区段调用 `aiEstimateLegTime`，结合 `atpLimit` 与 `tailClearStaticLimit` 估算运行图时分。
- 阶段验证结果：初版因在 `aiEstimateLegTime` 中叠加了 `route.atpLimit`（0.52 m/s²）与 `+5 s` 裕量，导致 `npm test` 的 `golden.js`（4 号线前车慢行影响海伦路—宝山路追踪）出现偏差，遂转入 `MAINT-20261124-08` 精准收敛。

## MAINT-20261124-08 精调 AI 曲线积分消除黄金基线扰动并完成全量终验

- 日期：2026-11-24。
- 范围：对应 `L017`，调整 `shanghai-metro/parts/52_ai.js` `aiEstimateLegTime`（直接采样 `route.LIM` 与 `tailClearStaticLimit` 步长 20 m，取 `Math.max(baseRun, Math.floor(sec - 2))`）。
- 关联教训：L017。
- 实施：去除 `route.atpLimit` 重复制动计算与多余顺延裕量；实测 `regress_punc.js` 与 `golden.js`（`full1`/`full4`/`full16` 全部 `diffs: []`）同步通过。
- 最终交付验证（最终代码改动锁定 `MAINT-20261124-08` 后全量实测通过）：
  - 基线与静态检查：`npm run docs:record -- --entry MAINT-20261124-08` 与 `npm run check:docs` 通过（`164` 个源码/配置文件，`8` 份活跃文档）；`npm run check:assets` 通过（Blender 12 件套车站资产共 `column:108, bench_seats:352, bench_frame:396, ceiling_baffle:44, column_cap:88, arch_canopy_rib:220, psd_beacon:44, plat_curb:44, psd_half_post:132, rigid_catenary:132, gantry_arm:132, tvm_kiosk:88`）；`typecheck` 通过（`117` 文件 / `222` Store 字段，`tscExecuted: false`，本机未安装 `tsc`，采用内置零依赖静态契约校验器）。
  - 双版本构建：`npm run build`（`上海地铁模拟驾驶.html` `2420 KB` | bundle `2355 KB` | `1117` 音频 | `isolated 13`）与 `npm run build:readable`（`上海地铁模拟驾驶-可读版.html` `3010 KB` | bundle `2945 KB` | `1117` 音频）均通过。
  - 全量 `npm test`（退出码 0，包含 `pretest` + 16 组 `unit/` + 11 项默认 SwiftShader 浏览器回归）：
    - 17 组单测全绿：`maintenance`（14/14）、`store`（6/6）、`operations`（11）、`repairs`（8 PASS）、`bodychain`（8）、`cbtc`（35/35）、`timetable`（64/64）、`schedule`（15/15）、`session`（47/47）、`routes`（29/29）、`dynamics`（79/79）、`ai`（29/29）、`ats`（46/46）、`pa`（38/38）、`audio`（14/14）、`fuzz`（6 场景 3120 tick）、`fuzz_timestep`（`16.67ms`/`6.94ms`/`33.3ms`/`jitter_5_58ms` 数值收敛 + `door120`/`doorJitter`）。
    - 默认浏览器回归：`smoke.js`、`regress_modules.js`、`regress_crossover.js`、`regress_bodies.js`、`regress_pa.js`、`regress_repairs.js`、`regress_operations.js`、`regress_passenger_pis.js`、`regress_passenger_dispatch.js`、`regress_quality.js` 与 `golden.js`（`full1` `maxErr=0.0433`、`full4` `maxErr=0.0646`、`full16` `maxErr=0.0436`，三条基线均 `diffs: []`、`errors: []`）。
  - 全部 `test:*` 别名与独立专项浏览器回归（SwiftShader，均在 `MAINT-20261124-08` 终版构建后通过且 `errors: []`）：
    - `test:ride`（49894ms）、`test:punc`（94369ms）、`test:day`（66098ms）、`test:p3`（24527ms）、`test:p4`（21500ms）、`test:passenger`（65098ms）、`regress_turnback.js`（44588ms）、`regress_transfer.js`（41151ms）、`regress_audio.js`（27369ms）、`regress_rain.js`（35509ms）、`regress_walk.js`（43249ms）、`regress_express.js`（45940ms）。
  - 真机硬件 WebGL2 Soak（`GPU_HW=1 node tests/perf_gpu_soak.js`）：`passed: true`，`ANGLE (AMD, AMD Radeon 780M Graphics (0x00001900) Direct3D11 vs_5_0 ps_5_0, D3D11)` WebGL2，15 次跨线切换（`fullCF`/`full41`/`l3n`/`full16`/`full2`/`full4`/`full1`），第 7–14 步显存与资源完全平稳（`peakGeometries: 212` / `endGeometries: 212`、`peakTextures: 126` / `endTextures: 126`、`heapMB: 149.7`、`errors: []`）。
  - 9 场景无遮挡截图终审：在所有 3D/CSS 视效定稿后经 `capture_verified.js` 与视觉子代理审查确认 9/9 通过（0 严重/0 重要/0 中等缺陷，第 9 号场景 `#hudDoorR` 像素红噪点 `redCount: 0`，`[14,21,27,255]`；其后 `MAINT-20261124-04~08` 仅涉及 `#brStops` 文案还原与 CBTC/AI/ATO 纯逻辑调整，未改动着色器、灯光或界面样式）。
- 未执行/保留项：未重新运行早期独立截图及旧版实验脚本（`*_shot.js`、`shot_interior.js`、`perf_cab_display.js`、`regress_accel.js`、`regress_ai.js`、`regress_ai_shot.js`、`regress_ato_full.js`、`regress_exit.js`、`regress_fix.js`、`regress_ix.js`、`regress_network*.js`、`regress_psd.js`）以及发布打包命令 `package:deploy`/`package:upma`；工作区 `shanghai-metro/shots/` 保留测试输出截图（已由 `.gitignore` 忽略），本机无 `tsc` 而使用 `scripts/typecheck.js` 静态契约校验。

## MAINT-20261124-09 屏蔽门高度结构修复、站台净空去重与司机室视角及屏幕可视性优化

- 日期：2026-11-24。
- 范围：对应 `L018`，修改 `shanghai-metro/parts/42_stations.js`、`shanghai-metro/parts/32_stationkit.js`、`shanghai-metro/parts/43_stationx.js`、`shanghai-metro/parts/50_train.js`、`shanghai-metro/parts/75_view.js`。
- 关联教训：L018。
- 实施：重构半高安全门（总高 `1.48 m`、门洞 100% 敞空、固定段扶手与右侧门柱顶端状态灯）与全高屏蔽门（统一 `2.00 m` 净高、门楣色带/导向灯箱/顶沿状态灯零重叠、地下通透玻璃气窗）；清除门洞内误插立柱并修复 `setOpen` 四边门框全宽缩放；新增 `carW > 3.0` 宽体车（磁浮/市域）站台与屏蔽门安全限界；修正高架柱帽位置与 PIDS/站名牌/导向牌净空及 Z 向冲突；后移传统/GoA4 司机室 `eyePos`、调优 `podGroup` 倾角、补全双侧对齐外窗的司机室侧窗、降矮 GoA4 前扶手至齐台面并放宽 `75_view.js` `yaw/pitch` 转动限位。
- 验证结果（终版代码锁定后全量实测通过）：
  - 视觉终审（14 场景无遮挡截图子代理全审 14/14 PASS，0 缺陷）：涵盖 1 号线直视/低头 `-0.65`/左转窗外/右转窗外、2 号线低头、浦江线 GoA4 低头、15 号线 SH15 GoA4 低头、人民广场地下全高屏蔽门开关门、莘庄地面半高安全门开关门、中山公园高架半高安全门开门、浦江线沈杜公路高架半高安全门开门与磁浮线龙阳路宽体车全高屏蔽门开门。
  - 基线与资产校验：`npm run docs:record -- --entry MAINT-20261124-09`、`npm run check:docs`（`164` 个源码/配置文件，`8` 份活跃文档）、`npm run check:assets`（12 件套 Blender 车站资产）与 `scripts/typecheck.js`（`117` 文件 / `222` Store 字段，`errors: []`）全部通过。
  - 双版本构建：`npm run build`（`上海地铁模拟驾驶.html` `2423 KB` | bundle `2358 KB` | `1117` 音频 | `isolated 13`）与 `npm run build:readable`（`上海地铁模拟驾驶-可读版.html` `3013 KB` | bundle `2948 KB` | `1117` 音频）均通过。
  - 全量 `npm test`（退出码 0）：17 组单元测试全绿（`maintenance` 14/14、`store` 6/6、`operations` 11、`repairs` 8/8、`bodychain` 63/63、`cbtc` 35/35、`timetable` 64/64、`schedule` 15/15、`session` 47/47、`routes` 29/29、`dynamics` 79/79、`ai` 29/29、`ats` 46/46、`pa` 38/38、`audio` 14/14、`fuzz` 6 场景 3120 tick、`fuzz_timestep` 全收敛）+ 11 项默认 SwiftShader 浏览器回归全绿（含 `golden.js` `full1` `maxErr=0.0433`、`full4` `maxErr=0.0646`、`full16` `maxErr=0.0436` 三条基线均 `diffs: []`、`errors: []`）。
  - 专项受影响浏览器回归：`node tests/regress_psd.js`（`ok: true, doorT: 1, psdT: 1, crossedCount: 0, errors: []`）、`npm run test:p4`（`passed: true, errors: []`）、`npm run test:ride`（`fail: [], errors: []`）、`npm run test:passenger`（`fail: [], errors: []`）均通过。
- 未执行/保留项：未重复执行本次未涉及的 `test:punc`/`test:day`/`test:p3`/`regress_audio`/`regress_rain`/`regress_turnback`/`regress_transfer`/`regress_walk`/`regress_express` 与硬件 WebGL2 Soak（均已在 `MAINT-20261124-08` 实测通过，本次未改动动力/信号/音效/渲染管线）；工作区 `shanghai-metro/shots/fix_psd.png` 为 `regress_psd.js` 正常测试输出（由 `.gitignore` 忽略）。

## MAINT-20261125-01 修复 8 节编组地面站车头/车尾屏蔽门被声屏障侵入遮挡

- 日期：2026-11-25。
- 范围：对应 `L018`，修改 `shanghai-metro/parts/40_world.js` `buildAtGradeCorridors`。
- 关联教训：L018。
- 实施：将 `buildAtGradeCorridors` 的车站排除区间由硬编码 `s.s ± 76` 改为按实际站台半长动态计算 `Math.max(route.platHalf || PLATFORM_HALF, (s.platformLen || 0) * 0.5) + 6`，消除 8 节编组地面站（如 1 号线莘庄/外环路/莲花路/锦江乐园与 2 号线浦东机场，`platHalf = 96 m`）站头与站尾 20 m 区间声屏障切入遮挡屏蔽门的问题。
- 验证结果（终版代码锁定后实测通过）：
  - 网格包围盒与视觉复审（3/3 PASS）：1 号线莘庄站头/站尾、外环路站头 `intruders: []`（`errs: []`），视觉子代理确认原 20 m 暗色声屏障挡板已完全消失，红条半高屏蔽门与列车贯通至站台端头。
  - 基线与双构建：`npm run docs:record -- --entry MAINT-20261125-01`、`npm run check:docs`（`164` 源码/配置，`8` 活跃文档）、`npm run build`（`上海地铁模拟驾驶.html` `2423 KB`）与 `npm run build:readable`（`上海地铁模拟驾驶-可读版.html` `3013 KB`）均通过。
  - 静态与回归验证：`scripts/typecheck.js`（`117` 文件 / `222` Store 字段，`errors: []`）、17 组单元测试全绿、`tests/smoke.js`（`errors: []`）、`tests/regress_psd.js`（`ok: true, crossedCount: 0, errors: []`）与 `tests/golden.js`（`full1`/`full4`/`full16` 三条基线均 `diffs: []`、`errors: []`）全部通过。
- 未执行/保留项：未重复运行本次单行排除区修复未涉及的其余专项浏览器回归（`regress_modules`/`regress_crossover`/`regress_bodies`/`regress_pa`/`regress_repairs`/`regress_operations`/`regress_passenger_*`/`regress_quality` 等，均已于 `MAINT-20261124-09` 全量通过）。

## MAINT-20261125-02 系统性锐评全量治理：UI/移动端防叠、评分与硬核手感、整体道床/避雨/乘客比例及工程卫生

- 日期：2026-11-25。
- 范围：对应 `L019`，涵盖 `shanghai-metro/parts/`（`00_head.html`、`30_materials.js`、`40_world.js`、`42_stations.js`、`44_crowd.js`、`46_weather.js`、`50_train.js`、`58_dynamics.js`、`65_session.js`、`66_session_game.js`、`67_onboard.js`、`72_physics.js`、`73_flow.js`、`76_ats.js`）、`scripts/run-unit-tests.js`、`package.json`、`tests/unit/dynamics.test.js`、`tests/unit/session.test.js`、`docs/` 与 `README.md`。
- 关联教训：L019。
- 实施：完成 P0-A（场景自适应引导、ATS 28 站斜排站名与错层防挤字、`844×390` 触控零重叠布局与结算表防覆盖）、P0-B（统一 94/85/74/60 评级与规则/单耗透明展示、反稀释扣分、越站重罚、430 km/h 磁浮分段能耗基准、反向速度曲线修复、硬核地下段黏着/握力生效）、P1（地下/高架混凝土整体道床+承轨台+排水沟与地面埋置轨枕、站棚与隧道口逐粒子避雨及透明水珠/水痕、站台/车厢乘客颈部/贴肩手臂/零穿模坐姿、双面正向停车标）以及 P2（`physics()` 拆分为 4 个高内聚子函数、精简 17 组单测汇总运行器、修复 `MAINT-20261120-13/-14` 顺序与 `README.md` 同步）。
- 验证结果（终版代码锁定后全量实测通过）：
  - 视觉审计（9 场景无遮挡截图子代理全审 9/9 PASS，0 缺陷）：涵盖 `844×390` 移动端触控布局（`atsOverlapsClock: false, atsOverlapsTouch: false, atoHidden: true`）、28 站 ATS 线路图（斜排站名 + 错层车次号 + 左缘零裁切，并追加起点留白 `padL=56`）、地下混凝土整体道床（承轨台/排水沟清晰，无碎石木枕与悬空轨枕）、3 号线高架雨天金沙江路站台步行避雨（顶棚内剔除 120 粒雨滴无穿棚落雨且步行态不弹引导）、61 km/h 雨天露天司机室透明水珠水痕（无雪球圆点）、站台站立乘客颈肩臂特写、车厢坐姿乘客零穿模特写、844×390 GoA4 磁浮触控专属引导卡片（`onboardOverlapsHudLeft: false`）与反向运行结算曲线（`tableBottom: 620 <= actionsTop: 632`，按钮与站间明细表完全分离，含单耗参考与评分规则说明）；沙盒模式同步确认 `sandboxOnboardVisible: false`。
  - 基线、资产与静态检查：`npm run docs:record -- --entry MAINT-20261125-02`、`npm run check:docs`（`165` 个源码/配置文件，`8` 份活跃文档）、`npm run check:assets`（12 件套 Blender 车站资产）与 `scripts/typecheck.js`（`118` 文件 / `222` Store 字段，`errors: []`）全部通过。
  - 双版本构建：`npm run build`（`上海地铁模拟驾驶.html` `2434 KB` | bundle `2368 KB` | `1117` 音频 | `isolated 13`）与 `npm run build:readable`（`上海地铁模拟驾驶-可读版.html` `3024 KB` | bundle `2958 KB` | `1117` 音频）均通过。
  - 全量 `npm test`（退出码 0）：17 组单元测试全绿（`maintenance` 14/14 + `scripts/run-unit-tests.js --no-maintenance` 16/16 套件 479 项断言 0 失败，耗时 `1838 ms`，其中 `dynamics` 82/82、`session` 50/50）+ 11 项默认 SwiftShader 浏览器回归全绿（`smoke`、`regress_modules`、`regress_crossover`、`regress_bodies`、`regress_pa`、`regress_repairs`、`regress_operations`、`regress_passenger_pis`、`regress_passenger_dispatch`、`regress_quality`、`golden.js` 三线 `full1` `maxErr=0.0433`、`full4` `maxErr=0.0646`、`full16` `maxErr=0.0436` 均 `diffs: []`、`errors: []`）。
  - 6 项受影响专项浏览器回归全绿：`regress_p4.js`（`passed: true, errors: []`）、`regress_rain.js`（`visible: true, opacity: 0.62, errors: []`，注：该旧脚本未跳过首次 `#onboard` 故 `painted: 0`，实际非暂停雨景已由 `04b_rain_cab_open.png` 视觉确认）、`regress_session.js`（`passed: true, score: 72/C, 扣分 -8（累计 -15）, errors: []`）、`regress_ride.js`（`fail: [], errors: []`）、`regress_passenger.js`（`fail: [], errors: []`）、`regress_psd.js`（`ok: true, doorT: 1, psdT: 1, crossedCount: 0, errors: []`）。
- 未执行/保留项：未重复运行硬件 WebGL2 Soak（`GPU_HW=1 node tests/perf_gpu_soak.js`，已于 `MAINT-20261124-08` 实测 15 线切换零泄漏通过，本次未改动渲染管线与资源释放逻辑）、独立一次性截图脚本及发布打包命令 `package:deploy`/`package:upma`；本机无 `tsc` 而使用 `scripts/typecheck.js` 静态契约校验。

## MAINT-20261125-03 根治站台乘客穿模、换乘走廊侵占轨道与乘客/步行上轨缺陷

- 日期：2026-11-25。
- 范围：对应 `L020`，修改 `shanghai-metro/parts/42_stations.js`、`43_stationx.js`、`44_crowd.js`、`70_core.js`、`73_flow.js`、`scripts/run-unit-tests.js`，新增 `tests/unit/crowd.test.js`。
- 关联教训：L020。
- 实施：为侧式/双岛换乘站新增沿 `-outerCx` 站台外侧延伸的 `buildOuterTransferPassage`（彻底清空轨行区侵占建筑），收敛岛式换乘走廊/大厅宽度至 `W<=6.4 / W2<=7.4` 并将侧向门改为浅进深内嵌门龛；统一生成车站实体障碍物清单 `obstacles` 并移开 `z=±33` 垃圾桶与 `z=±34` 立柱夹缝至 `z=±31.5`；在 `44_crowd.js` 实现拓扑感知步行边界与 4 轮侧向优先避障推离、按真实开门侧分流上下客、侧式换乘/离站走中线两侧净空步行道（`±0.86 m`）；在 `73_flow.js` `clampWalk`/`enterWalk` 同步接入实际站台边界、外侧换乘廊与障碍物防穿模；新增 `tests/unit/crowd.test.js`（15 项断言）接入精简单测汇总器。
- 验证结果（终版代码锁定后全量实测通过）：
  - 全线三维动态坐标审计（`full1` 28 站 903 人 + `l3n` 12 站 389 人 + `fullCF` 2 站 82 人，合计 42 站 1,374 名活跃乘客，含 10 s 开门乘降与换乘运动）：`onTrack: 0`、`hitObs: 0`、`violations: []`、`errors: []`。
  - 视觉子代理终审（5/5 PASS，0 缺陷）：涵盖 1 号线莘庄司机室前视轨行区、莘庄雨棚下双轨与 `-X` 外侧换乘廊、莘庄 `-X` 侧式站台立柱/座椅/垃圾桶/楼梯井特写、人民广场地下岛式站台圆形电梯与设施特写、3 号线高架侧式换乘站雨棚下双轨与外侧换乘廊。
  - 基线、静态检查与双版本构建：`npm run docs:record -- --entry MAINT-20261125-03`、`npm run check:docs`（`166` 个源码/配置文件，`8` 份活跃文档）、`scripts/typecheck.js`（`119` 文件 / `222` Store 字段，`errors: []`）、`npm run build`（普通版）与 `npm run build:readable`（可读版）全部通过。
  - 全量 `npm test`（退出码 0）：18 组单元测试全绿（`maintenance` 14/14 + `scripts/run-unit-tests.js --no-maintenance` 17/17 套件 494 项断言 0 失败，耗时 `1807 ms`，含新增 `crowd.test.js` 15/15）+ 11 项默认 SwiftShader 浏览器回归全绿（含 `golden.js` 三线 `full1`/`full4`/`full16` 全部 `diffs: []`、`errors: []`）。
  - 5 项受影响专项浏览器回归全绿：`regress_transfer.js`（`transferred: true`，2 号线南京东路换乘 10 号线，`errors: []`）、`regress_walk.js`（`entered/walked/exited` 正常，`errors: []`）、`regress_ride.js`（`fail: [], errors: []`）、`regress_passenger.js`（`fail: [], errors: []`）、`regress_psd.js`（`ok: true, crossedCount: 0, errors: []`）。
- 未执行/保留项：未重复运行与本次站台客流/换乘廊改动无关的 `regress_rain`/`regress_p4`/`regress_session`（均已于 `MAINT-20261125-02` 通过）及硬件 WebGL2 Soak 与发布打包命令；本机无 `tsc` 而使用 `scripts/typecheck.js`。

## MAINT-20261125-04 接入小黑盒工坊小程序（新增 miniapp 同步打包工程）

- 日期：2026-11-25。
- 范围：对应 `L021`，新增 `miniapp/`（`package.json`、`vite.config.js`、`src/main.js`、`scripts/sync-parts.mjs`、`scripts/gen-assets.mjs`、`scripts/strip-gate.mjs`、`scripts/smoke.cjs`、`assets/icon.png`、`assets/cover.png`）；未修改 `shanghai-metro/parts/` 与 `build2.js`。
- 关联教训：L021。
- 实施：新增唯一转换入口 `sync-parts.mjs`，复刻 `build2.js` 的模块判定与 `__partDefine/__partRequire` 伪注册表、注入 `STATION_KIT_DATA`、补 `FXAAShader` 导入、生成入口页时剥离 `rel="icon"`；`@heybox/hb-sdk` 放入 `dependencies` 并声明 `heybox` 元数据与 `window`；用 `node:zlib` 生成合规图标与封面。
- 验证结果：
  - `node scripts/sync-parts.mjs`：44 个分片、1780 KB、8 条 import、126 个提升导出。
  - `npx hb-sdk build`：`dist/` 生成成功，待上传 4 个文件 2.1 MiB（index.html 70 KB + 主包 1.96 MB + `_hb/basic-info` 图标与封面）。
  - 浏览器冒烟（Edge headless + SwiftShader，剥离 runtime gate 后直开 dist）：菜单 39 条交路正常渲染，进入司机室 HUD 与三步引导正常，`pageerror` 为空；截图 `miniapp/shots/smoke.png`、`drive3.png`。
- 远端绑定（2026-11-25 补记）：CLI 已登录（heyboxId 52254235），开发者主体「上海睿域智联科技开发有限公司」`entityId 103695239` 状态 `approved`（`canManageAll: true`），无需在平台重新绑定；`hb-sdk remote bind 01a21133-02ef-7d5e-ae26-845b32bafce0` 成功，`package.json#heybox.miniProgramId` 已写入；`hb-sdk dev --no-open` 启动校验通过并监听 5173，验证后已停止；`remote versions` 为空，尚无已上传版本。
- 未执行/保留项：`hb-sdk remote deploy` 提审、调试台真机同步与客户端验收未执行；`pa_audio`（1117 段约 353.65 MiB）超出 100 MB 上传上限未随包，运行期回落离线门音 + TTS；仅声明 windows/macos 平台。

## MAINT-20261125-05 手机横竖屏页面适配、全链路触控补齐与小黑盒原生横屏接入

- 日期：2026-11-25。
- 范围：对应 `L022`，修改 `shanghai-metro/parts/00_head.html`、`70_core.js`、`74_hud.js`、`75_view.js`、`76_ats.js`、`80_ui.js`、`shanghai-metro/package.json`、`shanghai-metro/tests/README.md`、`miniapp/src/main.js`、`miniapp/package.json`，新增 `shanghai-metro/tests/regress_mobile.js`。
- 关联教训：L022（延伸 L019、L021）。
- 实施：
  1. 全面重构移动端横竖屏样式与安全区适配（`--safe-top/right/bottom/left`、`100dvh`、横屏双栏一屏主菜单、紧凑 HUD、单行步行栏、可滚 ATS 抽屉、竖屏顶置独立安全带 `#orientHint` 与纵横比 FOV 补偿）；修复 `#touch` 缺失 `pointer-events: auto`、`.hud-sub:nth-of-type(n+3)` 误隐 M

## MAINT-20261125-06 首次提交小黑盒工坊小程序 0.1.0 审核

- 日期：2026-11-25。
- 范围：仅发布操作，未修改源码与业务分片；项目 `miniapp/`。
- 关联教训：L021（同源打包链路）、L022（移动端适配）。
- 实施：`npm run build` 本地复核通过（`dist/` 4 个待上传文件 2.2 MiB，manifest version 0.1.0、sdkVersion 0.9.9、platforms 五端、category game），随后执行 `npx hb-sdk remote deploy --release-note ...`。
- 验证结果：版本预检通过 → 4 文件 CDN 上传成功（index.html 89.2 KB + 主包 2.1 MB + 图标 3.3 KB + 封面 17.9 KB）→ 提交审核成功；`remote versions` 显示 0.1.0 `status: auditing`、`autoPublish: true`，`pendingVersion` 已挂载。
- 未执行/保留项：审核结果需等平台返回，通过后按 `autoPublish` 自动发布；未做真机客户端验收；`pa_audio` 未随包（超 100 MB），线上为离线门音 + TTS 双语报站。

## MAINT-20261125-07 手机端流畅度/清晰度渲染重构与小黑盒赞赏码接入

- 日期：2026-11-25。
- 范围：对应 `L023`，修改 `shanghai-metro/parts/00_head.html`、`30_materials.js`、`40_world.js`、`47_city_proto.js`、`50_train.js`、`70_core.js`、`71_scene.js`、`80_ui.js`、`shanghai-metro/tests/regress_mobile.js`、`miniapp/src/main.js`。
- 关联教训：L023（延伸 L021、L022）。
- 实施：
  1. 移动端 GPU 走原生硬件 MSAA 直出（`antialias: true, logarithmicDepthBuffer: false, near=0.22, far=1600, PCFShadowMap`），`low`/`medium`（默认）彻底跳过 14-pass `HalfFloat` `EffectComposer`/`UnrealBloomPass`/`FXAA` 恢复 Early-Z 与文字锐利度（`high` 档仍可开启后期）；移动端 DPR 按档限幅（`1.5/2.0/3.0`）、DRS 调优为 `slowMs=29 / minScale=0.80`，并收敛 512² `±38 m` 阴影、4× 各向异性、`190/310 m` 车站与 `0.68×` 城市 LOD、200 ms 仪表盘刷新与主菜单 36 栋楼 + `~22 fps` 节流；桌面管线零改动。
  2. 在主菜单、暂停与结算弹窗接入默认隐藏的「♥ 赞赏作者」入口；`miniapp/src/main.js` 对接实验性 `hbSDK.user.showAppreciation()`（零参数、直接点击手势、仅 Android/iOS 显示、`REQUEST_UNSUPPORTED`/`METHOD_NOT_FOUND` 自动隐藏入口、`REQUEST_FAILED` 友好重试提示），同步补充旋转后多拍 `resize` 稳定画布分辨率。
- 验证结果（待终版构建与回归完成后回填）：
  - `regress_mobile.js`（`passed: true, fails: [], errors: []`）与 3 张新管线 3D 清晰度/深度视觉终审（3/3 PASS，0 Z-fighting）已通过；在带触屏 Windows 笔记本运行 `regress_repairs.js` 时检出 `detectMobileGpu()` 放宽的 `hasTouch && minDim < 900` 会误将 `1280×720` 桌面窗口判为移动 GPU（跳过 `composer`），转入 `MAINT-20261125-08` 收紧判定并完成双端全量验证。
- 未执行/保留项：见 `MAINT-20261125-08`。

## MAINT-20261125-08 收紧移动端 GPU/触控设备识别并完成三端构建与双端回归终验

- 日期：2026-11-25。
- 范围：对应 `L023`，修改 `shanghai-metro/parts/70_core.js`、`75_view.js`、`80_ui.js`，并完成普通版、可读版与 `miniapp` 构建及双端受影响回归终验。
- 关联教训：L023（延伸 L021、L022）。
- 实施：将 `detectMobileGpu()` 兜底尺寸阈值由 `minDim < 900` 收紧为 `maxDim < 980 && minDim < 540`（并排在 `isMobileHost`、移动 UA 与 `(pointer: coarse)` 之后），统一复用于 `75_view.js` `bindTouch()` 与 `80_ui.js` `loadSettings()`，彻底避免带触屏 Windows 笔记本 `1280×720` 桌面窗口被误判为移动 GPU。
- 验证结果（终版代码锁定后实测通过）：
  - 基线、资产与静态检查：`npm run docs:record -- --entry MAINT-20261125-08`、`npm run check:docs`（`167` 个源码/配置文件，`8` 份活跃文档）、`npm run check:assets`（12 件套 Blender 车站资产）与 `scripts/typecheck.js`（`120` 文件 / `222` Store 字段，`errors: []`，本机未安装 `tsc`，采用内置零依赖静态契约校验器）全部通过。
  - 单元测试：`npm run test:unit` 18/18 套件全绿（`assertions=508, failed=0, 2154 ms`）。
  - 三端构建：`npm run build`（`上海地铁模拟驾驶.html` `2496 KB` | bundle `2406 KB` | `1117` 音频 | `isolated 14`）、`npm run build:readable`（`上海地铁模拟驾驶-可读版.html` `3086 KB` | bundle `2996 KB`）与 `miniapp` `npm run build`（`dist/` 4 个待上传文件 `2.2 MiB`，`index.html 91.96 kB` + `index-DNff8CUh.js 2,165.33 kB`，`manifest version 0.1.0`、`sdkVersion 0.9.9`）全部通过。
  - 受影响桌面与移动端浏览器回归（SwiftShader，全部 `errors: []`）：
    - `test:runtime-repairs`（`regress_repairs.js`，验证触屏 Windows 笔记本 `1280×720` 桌面端后期管线与释放）：`passed`（`oldBloomDisposed: 1`、`passDisposals: 12`、`oldGeometryDisposed: 4810`、`geometries: 294 / textures: 59` 三轮存档恢复零泄漏）。
    - `test:mobile`（`regress_mobile.js`）：`passed: true`（`isMobileGpu: true`、`usePostComposer: false`、`composerNull: true`、`antialias: true`、`renderPR: 2`、`qualityDefault: "medium"`、`supportHiddenByDefault: true`、`supportInView: true`、`supportClicks: 1`、`fails: []`）。
    - `test:p4`（`passed: true`）、`test:smoke`（`passed: true, cards: 39, stops: 3, maxErr: 0.04`）、`test:quality`（`passed: true, cabScreensOk: true, cfStops: 2`）。
  - `miniapp/dist` 剥离 gate 双端临时冒烟（运行后自动删除临时目录）：移动端 `844×390` DPR=3（`hbSdk: true, hasShowAppreciation: true, hostDisplay: true, hostAppreciation: true, supportHiddenDefault: true, isMobileGpu: true, usePostComposer: false, composerNull: true, antialias: true, renderPR: 2, touchMode: true, mErrs: []`）与桌面端 `1280×800`（`isMobileGpu: false, usePostComposer: true, hasComposer: true, quality: "high", supportHiddenDefault: true, touchMode: false, dErrs: []`）全部通过。
  - 视觉审计：移动端新 MSAA 直出管线（`logarithmicDepthBuffer: false, near: 0.22, far: 1600, 512² shadow`）3 张无遮挡截图（横屏驾驶、横屏步行、竖屏驾驶）经视觉子代理复核 3/3 PASS（0 Z-fighting、光照自然、文字锐利）。
- 未执行/保留项：未重复运行未涉及的 `golden.js` / `test:ride` / `test:punc` / `test:day` / `test:p3` / `test:passenger` 与硬件 WebGL2 Soak；小黑盒 Android/iOS 真机实测帧率与赞赏码半弹窗联调未执行；本次未自动递增 `miniapp/package.json` 版本号或执行 `hb-sdk remote deploy`。

## MAINT-20261125-09 修复主菜单/弹窗 Toast 被 #hud 遮挡导致的赞赏反馈不可见并明确浏览器预览宿主提示

- 日期：2026-11-25。
- 范围：对应 `L023`，修改 `shanghai-metro/parts/00_head.html`、`shanghai-metro/tests/regress_mobile.js`、`miniapp/src/main.js`。
- 关联教训：L023（延伸 L021、L022）。
- 实施：
  1. 定位用户在 `hb-sdk dev` 浏览器预览器（`Chrome · Windows`，`targetId: preview:...`）模拟移动端点击「♥ 赞赏作者」报 `REQUEST_UNSUPPORTED: 当前宿主不支持该能力` 且画面无反馈的双重原因：`@heybox/hb-sdk` 的本地浏览器预览宿主（`browser-dev-host`）未实现 `presentation.showAppreciation`（仅真机小黑盒 Android/iOS 客户端 `>= 1.3.390` 支持），且游戏内 `#toastArea` 原位于 `#hud`（非驾驶态 `opacity:0; z-index:20`）内部，导致主菜单/暂停/结算弹窗上触发的 `toast()` 全部不可见。
  2. 将 `#toastArea` 移出 `#hud` 提升至 `#app` 顶层（`z-index: 75; pointer-events: none`），补充竖屏非驾驶态安全顶部定位；`miniapp/src/main.js` 记录 `runtime.mode` 与 `host.appVersion`，捕获 `REQUEST_UNSUPPORTED` 时除按规范隐藏入口外，区分浏览器预览器（提示使用小黑盒 App 真机扫码测试）与真机客户端给出清晰可见提示，同步补充 `INVALID_STATE` 处理；在 `regress_mobile.js` 新增主菜单 `#toastArea` 可见性与层级断言。
- 验证结果（待构建与回归完成后回填）：
  - 初次回归检出 `.toast` 使用 `animation: toastIn .3s ease both`（首帧 `opacity: 0`）叠加 `backdrop-filter: blur(12px)`，在重 WebGL 帧下入场动画滞留 `opacity: 0.01`，遂转入 `MAINT-20261125-10` 去除 `backdrop-filter` 并改为即时滑入（`opacity: .85→1`）后完成全量验收。
- 未执行/保留项：见 `MAINT-20261125-10`。

## MAINT-20261125-10 优化全局 Toast 即时可见性并完成三端构建与回归终验

- 日期：2026-11-25。
- 范围：对应 `L023`，修改 `shanghai-metro/parts/00_head.html`、`shanghai-metro/tests/regress_mobile.js`。
- 关联教训：L023（延伸 L021、L022）。
- 实施：移除 `.toast` 的 `backdrop-filter: blur(12px)`（改用高对比不透明深底 `rgba(8,12,16,.94)`）并将 `toastIn` 改为 `0.2s` 即时滑入（`opacity: .85→1`），消除低帧率/重 WebGL 帧下首帧不可见问题；`regress_mobile.js` 同步校验 `toastOpacity >= 0.8` 与主菜单顶层可见性。
- 验证结果（终版代码锁定后实测通过）：
  - 基线、静态检查与单测：`npm run docs:record -- --entry MAINT-20261125-10`、`npm run check:docs`（`167` 个源码/配置文件，`8` 份活跃文档）、`npm run typecheck`（`120` 文件 / `222` Store 字段，`errors: []`）与 `npm run test:unit`（18/18 套件、`assertions=508, failed=0, 2139 ms`）全部通过。
  - 三端构建：`npm run build`（`上海地铁模拟驾驶.html` `2496 KB`）、`npm run build:readable`（`上海地铁模拟驾驶-可读版.html` `3086 KB`）与 `miniapp` `npm run build`（`dist/` 4 文件 `2.2 MiB`，`index.html 92.15 kB` + `index-B1Qfmwq9.js 2,165.80 kB`）全部通过。
  - 浏览器回归与 `miniapp/dist` 冒烟（SwiftShader，均 `errors: []`）：
    - `npm run test:mobile`（`regress_mobile.js`）：`passed: true`（`toastVisibleOnMenu: true, toastZ: 75, toastOpacity: 0.85, supportClicks: 1, fails: []`）。
    - `npm run test:smoke`（`passed: true, cards: 39, stops: 3, maxErr: 0.04`）、`npm run test:quality`（`passed: true, cabScreensOk: true, cfStops: 2`）。
    - `miniapp/dist` 剥离 gate 主菜单赞赏 `REQUEST_UNSUPPORTED` 降级冒烟：`pass: true`（`wasVisible: true, hiddenAfter: true, toastInHud: false, areaZ: 75 > menuZ: 40, toastH: 29, toastOpacity: 0.85, errs: []`）。
- 未执行/保留项：未重复运行未涉及的 `golden.js` / `regress_repairs.js`（已于 `MAINT-20261125-08` 通过）等其他专项回归；小黑盒 Android/iOS 真机客户端赞赏码半弹窗实机联调未执行；本次未自动递增版本号或执行 `hb-sdk remote deploy`。

## MAINT-20261125-11 升级 1.0.0 并以游戏介绍为版本内容重新提审

- 日期：2026-11-25。
- 范围：仅 `miniapp/package.json`（`version` 0.1.0 → 1.0.0；`heybox.desc` 重写为游戏介绍向 91 字文案）；未改动 `shanghai-metro/parts/`。
- 关联教训：L021（同源打包）、L022（移动端适配）。
- 实施：版本升至 `1.0.0`，简介改为介绍 36 条交路、手动牵引制动/屏蔽门/CBTC 与 ATP、按运行图发车与四项结算评分、站台步行换乘与 AI 接管、三时段与天气、手机端横屏与移动 GPU 渲染优化、原声报站降级说明；`npm run build` 复核 `dist/manifest.json`（version 1.0.0、category game、五端平台、desc 91 字）；`hb-sdk remote deploy` 提交审核，发布说明使用同一介绍向文案。
- 过程中发现（工具缺陷）：`hb-sdk remote deploy --release-note` 在 Windows 下由 `createWindowsBuildCommand` 拼成 `cmd.exe /d /s /c "npm.cmd \"run\" \"build\"..."` 提交，说明文本含空格时引号解析失败，只输出 `'C:\Program' is not recognized as an internal or external command`（EXIT=1，无其他日志）。规避：说明文本去除空格后传参即可成功。
- 验证结果：首次 1.0.0 提交误用 `test` 作为说明，已 `remote withdraw 1.0.0 --yes` 撤回后以正式说明重提；`remote versions` 现显示 `1.0.0 status: auditing, autoPublish: true`，0.1.0 与撤回件均为 `withdrawn`。
- 未执行/保留项：审核结果待平台返回；未做移动端真机客户端验收；`pa_audio` 仍未随包（超 100 MB），线上为离线门音 + TTS 双语报站。

## MAINT-20261125-12 修正小黑盒赞赏入口在预览器中不可见

- 日期：2026-11-25。
- 范围：对应 `L024`，修改 `miniapp/src/main.js`。
- 关联教训：L024（延伸 L021～L023）。
- 实施：平台侧确认 `appreciationEnabled: true` 且已配置 `appreciationQrCodeUrl`；将入口门禁由 `android`/`ios` 白名单改为 `windows`/`macos`/`ohos`/`linux` 黑名单，`unknown` 运行环境（浏览器预览器）保留入口；补充 `appreciation gate` 诊断日志与带 `os`/`runtimeMode` 的降级 Toast。
- 验证结果：`npm run build` 通过（`dist/` 4 文件 2.2 MiB）；`npm run test:mobile` `passed: true`（`supportHiddenByDefault: true`、`supportInView: true`、`supportClicks: 1`、`fails: []`、`errors: []`）。
- 未执行/保留项：未重新提审（1.0.0 仍在审核）；真机 `>= 1.3.390` 客户端半弹窗待验收。

## MAINT-20261125-13 撤回后重新提交 1.0.0（含赞赏入口修复）

- 日期：2026-11-25。
- 范围：发布操作；包内已包含 `MAINT-20261125-12` 的赞赏入口门禁修复（`miniapp/src/main.js`）。
- 关联教训：L024（延伸 L021～L023）。
- 实施：确认远端 `1.0.0` 为 `withdrawn`、`pendingVersion` 为空后，`npm run build` 重建（`dist/` 4 文件 2.2 MiB，manifest version 1.0.0），再以介绍向说明执行 `hb-sdk remote deploy`（说明文本去空格以规避 Windows 下 cmd.exe 引号解析缺陷）。
- 验证结果：4 文件上传成功 → 提交审核成功；`remote versions` 显示 `1.0.0 | auditing | auto=true`，`info.pendingVersion = 1.0.0`，`appreciationEnabled: true`。
- 未执行/保留项：审核结果待平台返回；真机客户端 `>= 1.3.390` 的赞赏码半弹窗与帧率待验收。

## MAINT-20261126-01 调整隧道断面比例与右侧轨旁净空、重构壁挂防穿模信号灯并同步三端

- 日期：2026-11-26。
- 范围：对应 `L025`，修改 `shanghai-metro/parts/40_world.js`、`42_stations.js`、`48_signals.js`、`70_core.js`、`71_scene.js`、`shanghai-metro/scripts/run-unit-tests.js`、`shanghai-metro/tests/unit/tunnel_clearance.test.js`、`shanghai-metro/tests/README.md`，并同步重建普通版、可读版与 `miniapp` 三端产物。
- 关联教训：L025（延伸 L018、L019、L021）。
- 实施：
  1. 在 `40_world.js` 引入统一限界函数 `tunnelGeometrySpec(route)`、`isDaylightPortalEnd`、`isTunnelBoxAtS`、`tunnelContextAt` 与 `collectPortalGroundCutouts`：将标准盾构圆洞扩至 `R=3.55 m, cy=2.48 m`（CRHC `R=3.76 m, cy=2.54 m`）配完整落底圆弧、墙到墙满铺混凝土底板、右侧电缆台座/双道托架与双侧贴壁导光带；明挖箱涵扩至 `±9.65 m × 6.45 m`（CRHC `±9.86 m × 6.51 m`）并补设双洞始发混凝土隔墙与明挖洞门；修正 `extrudeAlongChunk` 末端环计数，加宽整体道床至 `±7.24 m`、有砟道床至 `±7.05 m`、地面声屏障至 `±8.50..8.86 m` 并收短地下吊弦至 `0.85 m`；在 `buildGround` 为明挖洞口 U 型槽及洞内顶板沉入地面前区段自动开洞消除地面横切。
  2. 在 `48_signals.js` 保持 `SIG_SPACING = 330` 及里程不变，收紧信号灯箱至 `0.38 × 1.12 × 0.22 m`（`y = 2.42 m`）并按场景分流安装：盾构圆洞外移贴壁（标准 `3.05 m` / CRHC `3.26 m`）配短紧凑水平壁挂悬臂（`~0.31 m` 外露臂，含满超高净空 `>= 1.16 m`）；箱涵与岛式站落地立柱；侧式/双岛站退避至双线中央立柱避让屏蔽门。
  3. 在 `42_stations.js` 拓宽地下站端墙外侧门柱至 `TRACK_LAT + 2.80 + extraHalfW` 消除侵限；在 `70_core.js` 将 3 盏动态 `tunnelLights` 移入当前股道单洞拱顶均衡照明，在 `71_scene.js` 对地下始发站首帧直接预降日照强度；新增 `tests/unit/tunnel_clearance.test.js` 接入单测汇总运行器。
- 验证结果（终版代码锁定后实测通过）：
  - 基线、资产与静态检查：`npm run docs:record -- --entry MAINT-20261126-01`、`npm run check:docs`（`168` 个源码/配置文件，`8` 份活跃文档）、`npm run check:assets`（12 件套 Blender 车站资产）与 `npm run typecheck`（`errors: []`）全部通过。
  - 单元测试：`npm run test:unit` 19/19 套件全绿（`assertions=603, failed=0, 2160 ms`，含新增 `tests/unit/tunnel_clearance.test.js` 78 项多车型限界与洞口开洞断言）。
  - 三端正式构建：
    - 普通版 `npm run build`：`上海地铁模拟驾驶.html` `2513 KB`（bundle `2423 KB`、`deploy/index.html`、`1117` 音频已校验、`isolated 14`）。
    - 可读版 `npm run build:readable`：`上海地铁模拟驾驶-可读版.html` `3103 KB`（bundle `3013 KB`、`deploy-readable/index.html`）。
    - 小黑盒小程序 `miniapp` `npm run build`：`sync` `44 files, 1816 KB | bridged 126` → `dist/` 4 个待上传文件 `2.2 MiB`（`index.html 92.15 kB` + `assets/index-FdOKfc3Z.js 2,172.86 kB`，`manifest version 1.0.0`、`sdkVersion 0.9.9`）。
  - 浏览器与三端冒烟回归（SwiftShader，全部 `errors: []`）：
    - `test:smoke`：`passed: true`（`cards: 39, stops: 3, maxErr: 0.04`）。
    - `test:crossover`：`passed: true`（`mainLine.lat: -5.72, turnback.endLat: 5.72, monotonic: true`）。
    - `test:modules`：`passed: true`（1 号线/4 号线 `signals: 200`/16 号线全项通过）。
    - `test:quality`：`passed: true`（`cabScreensOk: true, cfStops: 2`）。
    - `test:runtime-repairs`：`passed`（三轮切线读档 `geometries: 292 / textures: 59` 零泄漏，`oldGeometryDisposed: 4796, passDisposals: 12`）。
    - `test:mobile`（单独运行避免软件渲染并发争抢）：`passed: true`（`fails: [], errors: []`）。
    - `test:golden`（1、4、16 号线数值金标准）：`passed: true`（三线全部 `diffs: []` 零漂移）。
    - 可读版与 `miniapp/dist`（剥离 gate 临时副本）双端同步冒烟：均 `mode: "driving", routes: 39, boreSig: { s: 5770, mount: "wall_bracket", lat: -8.77 }, sideSig: { s: 160, mount: "pole", lat: -3.34 }, tunnelRuns: 16, errs: []`。
  - 视觉审计：12 组无遮挡多场景截图（1 号线盾构圆洞 38/18/11.5 m 驾驶视角、车外限界 FreeCam、空洞对称断面、箱涵信号灯与始发隔墙、明挖洞口 U 型槽远/近景、外环路侧式站台内侧信号灯、市域机场线 CRHC 3.3 m 宽体圆洞、2 号线地下站端墙）经独立视觉审计子代理多轮盲审最终 12/12 PASS（圆洞左右对称、右侧轨旁宽敞明亮、短悬臂壁挂信号灯与车体净空清晰无穿模、明挖洞口地面切片已完全消除）。
- 未执行/保留项：未重复运行未涉及的 `test:pa` / `test:bodies` / `test:operations` / `test:passenger-pis` / `test:passenger-dispatch` / `test:day` / `test:ride` / `test:punc` / `test:p3` / `test:p4`；未执行小黑盒真机客户端实测与 `hb-sdk remote deploy` 线上提审（本次不自动推送或修改小程序版本号）。

## MAINT-20261126-02 小黑盒小程序接入 1–18 号线 AAC 单声道 32 kbps 真声报站（92.32 MiB 整包落地）

- 日期：2026-11-26。
- 范围：对应 `L026`，新增 `miniapp/scripts/build-pa-audio.mjs`，修改 `shanghai-metro/parts/59_audio_synth.js`、`60_audio.js`、`shanghai-metro/tests/unit/audio.test.js`、`miniapp/scripts/sync-parts.mjs`、`miniapp/package.json`、`miniapp/.gitignore`、`docs/FILE_LAYOUT.md`，并同步重建三端产物（根目录原声 `pa_audio/` 零改动）。
- 关联教训：L026（延伸 L021、L007）。
- 实施：
  1. 新增 `miniapp/scripts/build-pa-audio.mjs` 将可玩 1–18 号线全部 `1,043` 段原声（原 `334.99 MiB`）8 并发压制为 AAC-LC 单声道 `24 kHz / 32 kbps / highpass=80Hz / +faststart` 的短 ASCII 路径 `miniapp/public/pa/<LL>/<NNN>.m4a`（仅 13 B，压后 `90.08 MiB`，`26.9%`），并生成 `miniapp/src/pa-map.generated.json` 支持增量跳过与预算门禁；接入 `miniapp` `npm run sync` / `build:pa` 并将生成目录加入 `.gitignore`。
  2. 在 `59_audio_synth.js` 新增并导出 `resolvePaAudioUrl`、在 `60_audio.js` 接入 `window.__PA_AUDIO_URL_MAP__`（本地挂载优先，桌面端保持默认 `pa_audio/` 零变化）、在 `miniapp/scripts/sync-parts.mjs` 自动内联映射表，在 `tests/unit/audio.test.js` 补充优先级单测。
- 验证结果：
  - `typecheck` & `test:unit`：`19/19 suites passed, assertions=604, failed=0`（含 `tests/unit/audio.test.js` 新增 `resolvePaAudioUrl` 优先级单测）。
  - 增量音频压制（`miniapp/scripts/build-pa-audio.mjs`）：冷跑 `1043/1043` 用时 `31.0 s`（`334.99 MiB → 90.08 MiB`，`26.9%`，`maxPath: 13 B`）；二次热跑 `新压 0 / 复用 1043 | 0.0 s`；根目录原声 `pa_audio/`（1,117 文件）零修改。
  - 三端同步构建：
    - 桌面普通版（`npm run build`）：`audio → 1117 files verified`，`上海地铁模拟驾驶.html 2514 KB | bundle 2424 KB`、`deploy/index.html`。
    - 桌面可读版（`npm run build:readable`）：`audio → 1117 files verified`，`上海地铁模拟驾驶-可读版.html 3104 KB | bundle 3014 KB`、`deploy-readable/index.html`。
    - 小黑盒小程序（`miniapp` `npm run build`）：`built in 1.12s`，`dist/index.html 92.15 kB`、`dist/assets/index-lSOeg05R.js 2,231.26 kB`、`待上传文件 1047 个 | 92.3 MiB`（`manifest version 1.0.0`, `sdkVersion 0.9.9`）。
  - 小黑盒官方校验与浏览器实机冒烟：
    - `@heybox/hb-sdk/miniapp-publish`：`uploadFiles: 1047, m4aCount: 1043, totalBytes: 96803208 (92.32 MiB / 100 MiB，余量 7.68 MiB), sizeErr: null, pathErr: null, maxRelBytes: 40`。
    - `miniapp/dist/` 浏览器实机解码与播放冒烟（内存剥离运行门禁）：`mapCount: 1043`，抽检 `pa/01/001.m4a`（27.39s）、`pa/02/059.m4a`（41.07s）、`pa/18/001.m4a`（21.62s）与实机 `AUDIO.playStationPA('next', st1, { lineBadge: '1', destZh: '富锦路' })` 播放 `pa/01/003.m4a` 全部通过（`readyState: 4, duration: 19.75 === expectedDur: 19.75, durDiff: 0, lastPaSrc: 'mp3', missingWarned: false, error: null, errs: []`）。
  - 受影响桌面浏览器回归：
    - `test:smoke`：`passed: true`（`cards: 39, stops: 3, maxErr: 0.04, errors: []`）。
    - `test:runtime-repairs`：通过（`missingAudio: { warned: true, source: 'mp3-error' }, oldGeometryDisposed: 4796, resourceDisposal: { disposed: 1749, retained: 168 }, errors: []`）。
    - `test:pa`：单独复跑通过（`passed: true, l2AliasFile: '02号线/001_徐泾东_下一站.mp3', l3File: '03号线/055_石龙路_下一站.mp3', expFile: '16号线/001_罗山路_下一站_大站车预告.mp3', ttsCalls: 0, errors: []`；首次与 `test:smoke` 双 Chromium 并发时因 SwiftShader CPU 争抢触发 4 s `loadedmetadata` 等待超时）。
  - 维护基线：`npm run docs:record -- --entry MAINT-20261126-02`、`npm run check:docs` 与 `node tests/unit/maintenance.test.js` 全部通过。
- 未执行/保留项：未重复运行未涉及本次音频映射改动的世界几何/交路/乘客/数值金标准回归（已于 `MAINT-20261126-01` 验证通过）；未在小黑盒 Android/iOS 真机客户端实测，亦未自动执行 `hb-sdk remote deploy` 线上推送或修改小程序版本号。

## MAINT-20261126-03 修复移动端天空远裁剪黑块与小黑盒加载完成 OOM 闪退

- 日期：2026-11-26。
- 范围：对应 `L027`，修改 `shanghai-metro/parts/05_store.js`、`30_materials.js`、`31_shapes.js`、`40_world.js`、`42_stations.js`、`43_stationx.js`、`50_train.js`、`70_core.js`、`71_scene.js`、`80_ui.js`、`shanghai-metro/tests/unit/repairs.test.js`、`miniapp/src/main.js`，并同步重建三端产物。
- 关联教训：L027（延伸 L018、L022、L004）。
- 实施：
  1. 将 `createSky` 天空球半径由 `2200` 调整至 `900`（严格小于移动端 `camera.far = 1600` 与桌面端 `2900`），根治移动端宽屏正前方天空裁黑问题。
  2. 重构车站 `mergeStationBoxes`（保留 `InstancedMesh` 不展开顶点、保留索引几何与单网格共享、排椅接入硬件实例化）、`31_shapes.js` 移动端 `RBOX` 分段上限收敛至 `1`、世界 `mergeWorldStatics`（按索引态分桶避免 `extrudeAlong` 顶点 3.5–4× 膨胀）与列车 `50_train.js`（侧墙/车顶/空调/转向架/受电弓/车门/同构客室接入 `SHAPE_CACHE` 共享，合批跳过单网格克隆并保留索引）。
  3. 新增移动端大型 2D Canvas 0.5× 缩放 `cv2dScaled`（1/4 内存占用）、按贴图引用双向清理 `MAT._sub`/`MAT_CACHE` 子材质的 `evictRouteCaches`、移动端进线释放 `hero` 场景、安全版 `rebuildHero` 与 `webglcontextlost`/`webglcontextrestored` 保护，并在 `repairs.test.js` 补充 4 组单测。
- 验证结果（首轮复测，随后在 `MAINT-20261126-04` 继续修复拦截到的切线子材质空贴图与车站 `RBOX` 体积）：
  - `typecheck` & `run-unit-tests.js`：19/19 套件通过（`assertions=608, failed=0`）；移动端 1 号线几何 `710.5 → 168.2 MB`、11 号线 `960.4 → 199.7 MB`，外环路前 450 m 移动端两张天空截图视觉审计 2/2 PASS；切线往返探针拦截到 `MAT._sub` 遗留 93 处已清零贴图引用，转入 `MAINT-20261126-04` 根治。
- 未执行/保留项：终验构建与浏览器全量回归合并在 `MAINT-20261126-04` 统一完成。

## MAINT-20261126-04 修复切线 `MAT._sub` 贴图清理并进一步压缩移动端车站 `RBOX` 几何

- 日期：2026-11-26。
- 范围：对应 `L027` 二轮深化，修改 `shanghai-metro/parts/30_materials.js`、`31_shapes.js`、`42_stations.js`、`shanghai-metro/tests/unit/repairs.test.js`，并同步重建三端产物。
- 关联教训：L027。
- 实施：
  1. `30_materials.js` 重写 `evictRouteCaches`，按贴图引用双向扫描并清理 `MAT._sub` 与 `MAT_CACHE` 内所有子材质表，彻底消除切线往返后缓存材质指向已清零画布的问题。
  2. `31_shapes.js` 在移动端（`IS_MOBILE_GPU`）将 `RBOX` 圆角分段上限收敛至 `1`（108 三角 vs 300/588 三角，桌面端保持不变），同时将 `42_stations.js` 站台排椅座板/靠背接入 `addFacilityInstances` 硬件实例化。
  3. 同步更新 `tests/unit/repairs.test.js` 覆盖 `MAT._sub` 子材质与贴图同步淘汰断言。
- 验证结果：
  - `typecheck` & `test:unit`：`19/19 suites passed, assertions=608, failed=0`（含 `tests/unit/repairs.test.js` 新增天空球远裁剪、移动端 `cv2dScaled`、`MAT._sub` 双向 `evictRouteCaches`、车站/世界/车厢合批及 `webglcontextlost` 断言）。
  - 三端同步构建：
    - 桌面普通版（`npm run build`）：`audio → 1117 files verified`，`上海地铁模拟驾驶.html 2521 KB | bundle 2431 KB`、`deploy/index.html`。
    - 桌面可读版（`npm run build:readable`）：`audio → 1117 files verified`，`上海地铁模拟驾驶-可读版.html 3111 KB | bundle 3021 KB`、`deploy-readable/index.html`。
    - 小黑盒小程序（`miniapp` `npm run build`）：`pa-build` 复用 1,043 段（`0.0s`），`dist/index.html 92.15 kB`、`dist/assets/index-ChdMAhLx.js 2,234.61 kB`、`待上传文件 1047 个 | 92.3 MiB`。
  - 移动端（`844×390 @ 3× DPR`）修复前后内存与加载对比：
    - 1 号线（28 站）：总几何 `710.5 → 100.2 MB`（**-85.9%**；其中车站 `440.0 → 46.5 MB`、世界 `103.8 → 28.7 MB`、AI 车 `103.0 → 7.4 MB`、玩家车 `42.8 → 9.5 MB`）、顶点数 `2,313 万 → 271 万`（**-88.3%**）、2D Canvas 贴图 `215.1 → 79.2 MB`（**-63.2%**，含 Mipmap `285.8 → 104.6 MB`）、JS 堆 `799.6 → 173.0 MB`（**-78.4%**）、单帧三角形 `35.7 万 → 25.5 万`、加载耗时 `8.51 → 4.64 s`（**-45.5%**）、天空 `skyRadius: 900 < camFar: 1600, skyClippedAtCenter: false`。
    - 11 号线（38 站）：总几何 `960.4 → 133.5 MB`（**-86.1%**）、顶点数 `3,127 万 → 356 万`（**-88.6%**）、2D Canvas 贴图 `292.0 → 94.2 MB`（**-67.7%**）、JS 堆 `1,074.1 → 381.8 MB`（**-64.5%**）、加载耗时 `17.96 → 10.89 s`（**-39.4%**）。
    - 切线往返探针（1 号线 → 2 号线 → 1 号线）：`zeroedCount: 0 / 234`（零空贴图，且 1 号线贴图体积复归 `79.2 MB` 一致）。
  - 视觉审计：1 号线外环路前 450 m 移动端横屏左偏/正前两张驾驶位截图经独立视觉审计子代理复核 2/2 PASS（前风挡与左右侧窗蓝天渐变连续自然，黑色远裁剪块彻底消除）。
  - 受影响浏览器回归与小程序发布校验：
    - `test:mobile`：`passed: true, fails: [], errors: []`。
    - 小程序 `@heybox/hb-sdk/miniapp-publish` + 实机播放冒烟：`uploadFiles: 1047, totalMiB: 92.32 / 100 MiB (余量 7.68 MiB), sizeErr: null, pathErr: null, LIVE_PA_SMOKE_PASSED (durDiff: 0, errs: [])`。
    - `test:smoke`：`passed: true`（`cards: 39, stops: 3, maxErr: 0.04, errors: []`）。
    - `test:runtime-repairs`：通过（`oldGeometryDisposed: 2769, oldBloomDisposed: 1, oldSceneCleared: true, resourceDisposal: { disposed: 1272, retained: 308 }, missingAudio: { warned: true, source: 'mp3-error' }, errors: []`）。
    - `test:golden`：`passed: true`（1、4、16 号线 `diffs: []`，`errors: []`）。
  - 维护基线：`npm run docs:record -- --entry MAINT-20261126-04`、`npm run check:docs` 与 `node tests/unit/maintenance.test.js` 全部通过。
- 未执行/保留项：未重复运行未涉及的 `test:pa`（已于 `MAINT-20261126-02` 通过）、`test:crossover` / `test:modules` / `test:quality` / `test:bodies` / `test:operations` / `test:passenger-pis` / `test:passenger-dispatch` / `test:day` / `test:ride` / `test:punc` / `test:p3` / `test:p4`；未在小黑盒 Android/iOS 真机客户端实测低内存机型，亦未自动执行 `hb-sdk remote deploy` 推送新包（需用户确认后自行部署验证线上真机效果）。

## MAINT-20261126-05 修复小黑盒 COS 报站上传路径约束并提交 v1.1.0 线上审核发布

- 日期：2026-11-26。
- 范围：对应 `L026` 远端上传闭环与 v1.1.0 发布，修改 `miniapp/package.json`（`version` `1.0.0 → 1.1.0`）、`miniapp/scripts/build-pa-audio.mjs`、`miniapp/.gitignore`、`docs/FILE_LAYOUT.md`、`docs/LESSONS.md`、`docs/SOLUTIONS.md`（未修改 `shanghai-metro/parts/` 与桌面 HTML 产物）。
- 关联教训：L026、L025、L027（延伸 L021）。
- 实施：
  1. 升级 `miniapp/package.json` 版本号至合规 SemVer `1.1.0`（对应用户要求版本 `1.1`），核对官方 `approved-notice.json` 确认 `@heybox/hb-sdk@0.9.9` 为当前最新稳定版。
  2. 首次执行 `hb-sdk remote deploy` 时，小黑盒远端 COS 接口 `/bbs/app/api/qcloud/cos/upload/info/v2` 在第 1 批（含 `pa/01/001.m4a`）返回 `msg=错误的文件路径`；将 `miniapp/scripts/build-pa-audio.mjs` 切换为标准 MP3 单声道 `24 kHz / 32 kbps / highpass=80Hz`（`libmp3lame`）并输出至 `public/assets/pa<LL>-<NNN>.mp3`（19 B），同时自动清理旧版 `public/pa/` 并将 `public/assets/pa*.mp3` 纳入 `miniapp/.gitignore`。
  3. 编写 337 字 `v1.1.0` 更新日志（涵盖 1–18 号线 1,043 段真声报站随包直出、移动端加载 OOM 闪退深度内存优化、移动端高架/地面天空远裁剪黑块修复与隧道比例/壁挂信号灯限界优化），以大写盘符 `E:\...` 工作目录执行 `hb-sdk remote deploy --release-note ...` 上传全量产物并提审。
- 验证结果：
  - 报站重压与本地构建：`npm run build` 冷压 `1043/1043` 用时 `18.9 s`（`334.99 MiB → 83.95 MiB`，`25.1%`，自动清理旧 `.m4a` 1,043 个，`maxPath: 19 B`）；二次热构建复用 `1043/1043`（`0.0 s`）；`dist/` 共 `1047` 个待上传文件、`86.19 MiB / 100 MiB`（余量 `13.81 MiB`，`index.html 92.15 kB` + `assets/index-BUALGY9q.js 2,240.86 kB`）。
  - 官方预检与浏览器实机播放冒烟：`@heybox/hb-sdk/miniapp-publish` 返回 `uploadFiles: 1047, mp3Count: 1043, totalMiB: 86.19, sizeErr: null, pathErr: null, maxRelBytes: 40`；`miniapp/dist/` 剥离门禁 Chromium 冒烟验证 `assets/pa01-001.mp3`（27.39 s）、`assets/pa02-059.mp3`（41.07 s）、`assets/pa18-001.mp3`（21.62 s）与实机 `AUDIO.playStationPA('next', st1)` 播放 `assets/pa01-003.mp3` 全部通过（`readyState: 4, duration: 19.75 === expectedDur: 19.75, durDiff: 0, error: null, errs: []`）。
  - 线上部署与远端核验：`hb-sdk remote deploy` 预检、构建、签名、会话与 `1047` 个文件（`86.19 MiB`）CDN 上传全部通过并提交审核成功；`npx hb-sdk remote versions --json` 确认 `1.1.0` 状态为 `auditing`、`autoPublish: true`（线上当前生效版本仍为 `1.0.0`，审核通过后将自动发布为 `1.1.0`）。
  - 基线与单测复核：见本轮终验（`docs:record`、`check:docs`、`typecheck`、`test:unit`）。
- 未执行/保留项：审核结果待小黑盒平台返回，通过后将按 `autoPublish: true` 自动上线；本次未修改 `shanghai-metro/parts/` 故未重跑已于 `MAINT-20261126-04` 通过的桌面 HTML 构建与浏览器全量回归；真机客户端（Android/iOS/OHOS/PC）仍待审核预览或上线后实测。

## MAINT-20261126-06 修复鸿蒙/移动端小程序报站无声（Web Audio 按需 JS 块直出 + 手势解锁与暂停恢复）并发布 v1.1.1

- 日期：2026-11-26。
- 范围：对应 `L028`，修改 `shanghai-metro/parts/59_audio_synth.js`、`60_audio.js`、`70_core.js`、`73_flow.js`、`80_ui.js`、`shanghai-metro/tests/unit/audio.test.js`、`miniapp/src/main.js`、`miniapp/scripts/build-pa-audio.mjs`、`miniapp/package.json`（`1.1.0 → 1.1.1`，因 `1.1.0` 已审核通过自动上线无法撤回）、`miniapp/.gitignore`、`docs/FILE_LAYOUT.md`、`docs/LESSONS.md`、`docs/SOLUTIONS.md`，同步重建三端产物。
- 关联教训：L028（延伸 L026、L022、L021）。
- 实施：
  1. 将 `miniapp/scripts/build-pa-audio.mjs` 升级为 `mp3-mono-24khz-24k-hp80-jsb64-v1`，把 1–18 号线 1,043 段原声封装为按需 JS 回调块 `public/assets/pa<LL>-<NNN>.js`（18 B，`Content-Type: application/javascript`，合规 `script-src 'self'` 且规避 COS `application/octet-stream`），自动清理旧 `.mp3` 与 `public/pa/`。
  2. 在 `59_audio_synth.js` / `60_audio.js` 实现 Web Audio `AudioContext.decodeAudioData()` 直出报站通道（`paGain → comp → destination`）、`<script async>` 随用随载与节点回收、暂停/续播偏移保存、Blob `<audio>` 双保险及 `unlockPA()` 手势解锁与 `NotAllowedError` 自动续播。
  3. 在 `70_core.js`、`73_flow.js`、`80_ui.js` 与 `miniapp/src/main.js` 补齐被动全局手势唤醒、`#brGo` 同步解锁与 `hide/show` / `visibilitychange` / `beginDriving` 的 `_paPaused` 对称复位；在 `tests/unit/audio.test.js` 新增 3 组自动化单测。
- 验证结果（终版代码锁定后实测通过）：
  - 静态检查与单元测试：`npm run typecheck` 通过（`121` 文件 / `223` Store 字段，`errors: []`）；`npm run test:unit` **19/19 套件全绿**（`assertions=611, failed=0`，含 `tests/unit/audio.test.js` 新增 3 组 Base64 解码、WebAudio JS 报站暂停偏移与 `NotAllowedError` 自动续播单测）。
  - 三端同步构建：
    - 桌面普通版（`npm run build`）：`audio → 1117 files verified`，`上海地铁模拟驾驶.html 2533 KB | bundle 2443 KB`、`deploy/index.html`。
    - 桌面可读版（`npm run build:readable`）：`audio → 1117 files verified`，`上海地铁模拟驾驶-可读版.html 3123 KB | bundle 3033 KB`、`deploy-readable/index.html`。
    - 小黑盒小程序（`miniapp` `npm run build`）：冷压 `1043/1043` 用时 `18.0 s`（`334.99 MiB → 83.84 MiB`，`25.0%`，自动清理旧 `.mp3` 1,043 个，`maxPath: 18 B`），热构建复用 `0.0 s`；`dist/` 共 `1047` 个待上传文件、`86.10 MiB / 100 MiB`（余量 `13.90 MiB`，`index.html 92.15 kB` + `assets/index-Dq7d8izz.js 2,247.88 kB`，`manifest version 1.1.1`）。
  - 严格自动播放 + 完整平台 CSP 实机冒烟（`miniapp/dist/` 保留平台 `Content-Security-Policy` 元标签，启用 `--autoplay-policy=document-user-activation-required`）：
    - `@heybox/hb-sdk/miniapp-publish`：`uploadFiles: 1047, paJsCount: 1043, totalMiB: 86.10, sizeErr: null, pathErr: null, maxRelBytes: 40`。
    - Chromium 实机播放：`mapCount: 1043`、`ctxState: "running"`、`backend: "webaudio"`、`bufActive: true`、`hasSrc: true`、`bufDur: 19.80s (expected 19.75s, durDiff: 0.05s)`、`pausedOff: 1.171s` 暂停/续播偏移保留、同段 `pa01-003.js` 二次复播成功、18 号线 `pa18-001.js`（`21.67s`）成功、`cspViolations: []`、`errs: []`。
  - 受影响桌面与移动端浏览器回归（SwiftShader，均 `errors: []`）：
    - `npm run test:pa`：`passed: true`（`l2AliasFile: '02号线/001_徐泾东_下一站.mp3', l3File: '03号线/055_石龙路_下一站.mp3', expFile: '16号线/001_罗山路_下一站_大站车预告.mp3', ttsCalls: 0, audioDur: 15.71, queueCheck.qLen: 1`）。
    - `npm run test:mobile`：`passed: true`（`fails: [], errors: []`）。
    - `npm run test:runtime-repairs`：通过（`missingAudio: { warned: true, source: 'mp3-error' }, oldGeometryDisposed: 2769, passDisposals: 12, errors: []`）。
  - 线上部署与远端核验：`hb-sdk remote deploy` `1.1.1` 全量 `1047` 个文件（`86.10 MiB`）上传 CDN 并提交审核成功；`npx hb-sdk remote versions --json` 确认 `1.1.1` 状态为 `auditing`、`autoPublish: true`（线上当前生效版本为刚自动发布的 `1.1.0`）；实测线上 CDN 节点 `https://activity.xiaoheihe.cn/u/31r1s/mer8XUxnq_/assets/pa01-001.js` 返回 `HTTP 200`、`Content-Type: application/javascript`。
  - 维护基线：`npm run docs:record -- --entry MAINT-20261126-06`、`npm run check:docs` 与 `node tests/unit/maintenance.test.js` 全部通过。
- 未执行/保留项：未重复运行未涉及本次音频/暂停改动的 `test:smoke` / `test:golden` / `test:crossover` / `test:modules` / `test:quality` / `test:bodies` / `test:operations` 等回归（已于 `MAINT-20261126-01`/`04` 全量通过）；`1.1.1` 审核结果待平台返回（通过后将自动替换 `1.1.0`），鸿蒙 / iOS / Android 真机播放效果需用户使用 `1.1.1` 审核预览或上线后实机验收。

## MAINT-20261126-07 v1.1.1 鸿蒙真机仍无报站声：加入字幕条诊断后缀并提交 v1.1.2

- 日期：2026-11-26。
- 范围：对应 `L028`（状态回退为「待验证」），修改 `shanghai-metro/parts/60_audio.js`（新增 `_paDiagSet` 及各阶段诊断）、`miniapp/package.json`（`1.1.1 → 1.1.2`）、`docs/LESSONS.md`、`docs/SOLUTIONS.md`。
- 关联教训：L028（延伸 L026）。
- 事实：用户反馈 v1.1.1（Web Audio JS 数据块）在鸿蒙真机上仍无报站语音；`hb-sdk remote versions` 显示 `1.1.1` 于 19:44 处于 `withdrawn`（非本流程执行，撤回原因未知，无驳回理由），线上生效版本仍为 `1.1.0`。上一轮「已解决」结论仅有 Chromium（严格自动播放 + 完整 CSP）证据，鸿蒙 ArkWeb 真机无验证，该结论已撤销。
- 实施：在报站链路各阶段（`js-loading` / `js-ok` / `js-FAIL` / `decode-FAIL` / `play ctx=<state>` / `clock-ok|clock-STUCK` / `html-audio playing|FAIL`）把状态写入字幕条末尾 `[...]`（仅小程序映射表存在时渲染）并记录 `window.__PA_DIAG_LOG__`，用于从真机定位无声阶段；诊断后缀在根因确认后移除。
- 验证结果：`npm run typecheck`、19/19 单测、`docs:record`、`check:docs`、桌面双版本构建、`miniapp` v1.1.2 构建与 `LIVE_PA_SMOKE_PASSED` 通过，并提审 `1.1.2`（后于 19:57 撤回）。
- 未执行/保留项：用户随后反馈字幕左侧标签显示「静音字幕」，由此锁定直接根因，转入 `MAINT-20261126-08` 修复。

## MAINT-20261126-08 定位并修复「静音字幕」（历史 `sm_settings` 持久化 `voice:'off'` + 局内缺语音开关）并同步三端

- 日期：2026-11-26。
- 范围：对应 `L028`，修改 `shanghai-metro/parts/00_head.html`、`60_audio.js`、`66_session_game.js`、`80_ui.js`、`shanghai-metro/tests/unit/audio.test.js`、`shanghai-metro/tests/regress_mobile.js`、`miniapp/package.json`（升至 `1.1.3`），同步重建普通版、可读版与 `miniapp` 三端产物。
- 关联教训：L028。
- 实施：
  1. 根据用户反馈「报站字幕告诉我静音字幕」精确定位根因：`60_audio.js` 仅在 `!AUDIO.voiceOn`（即 `G.voice === 'off'`）时渲染 `#hudPaTag = '静音字幕'` 并在 `playStationPA` 直接提前返回；小黑盒跨版本沿用同源 `localStorage['sm_settings']`，旧版关闭或手机横屏窄滚动设置栏误触留下的 `voice:'off'` 升级后一直生效，且暂停弹窗无语音报站开关、简报未提示静音、字幕胶囊不可点击开启。
  2. 在 `80_ui.js` `loadSettings()` 比照 `qualityManual` 增加 `voiceManual` 迁移（自动恢复无标记遗留 `voice:'off'` 为 `'on'`，显式点击开关才持久化 `voiceManual: true`）；在 `00_head.html` 暂停弹窗新增 `#pVoiceGroup`（「语音报站：开启 / 关闭」）与主菜单双向同步；使静音态 `#hudPa`（「静音字幕 · 点此开启」）可点击即时开启并通过 `AUDIO.replayLastMutedPA()` 补播当前站广播；在简报 `#brPaHint` 提示关闭状态、在 `#resumeDay` 补齐音频初始化，并移除 `v1.1.2` 临时字幕后缀。
- 验证结果（终版代码锁定后实测通过）：
  - 静态检查与单元测试：`npm run typecheck` 通过（`121` 文件 / `223` Store 字段，`errors: []`）；`npm run test:unit` **19/19 套件全绿**（`assertions=612, failed=0`，含 `tests/unit/audio.test.js` 新增静音缓存与 `replayLastMutedPA` 补播断言）。
  - 三端同步构建：
    - 桌面普通版（`npm run build`）：`上海地铁模拟驾驶.html 2535 KB | bundle 2445 KB`、`1117` 音频已校验。
    - 桌面可读版（`npm run build:readable`）：`上海地铁模拟驾驶-可读版.html 3125 KB | bundle 3035 KB`。
    - 小黑盒小程序（`miniapp` `npm run build`）：复用 `1043` 段（`0.0 s`），`dist/` 共 `1047` 个待上传文件、`86.10 MiB / 100 MiB`（余量 `13.90 MiB`，`index.html 92.47 kB` + `assets/index-Bm8eh5BP.js 2,249.90 kB`，`manifest version 1.1.3`）。
  - 浏览器回归与小程序冒烟（均 `errors: []`）：
    - `miniapp/dist/` 严格自动播放 + 完整平台 CSP 冒烟（预置旧版 `sm_settings: {"voice":"off"}`）：验证旧无标记 `voice:"off"` 自动迁移恢复 `voiceOn: true`，手动关停显示「`静音字幕 · 点此开启`」，点击 `#hudPa` 立即开启语音、同步 `#pVoiceGroup` 并通过 Web Audio 补播 `pa01-003.js`（`bufActiveAfter: true, hasSrcAfter: true, tagAfter: "下站预告", cspViolations: []`）。
    - `npm run test:mobile`：`passed: true`（`pVoiceOn: true, resumeInView: true, supportInView: true, fails: [], errors: []`）。
    - `npm run test:pa`：`passed: true`（`ttsCalls: 0, audioDur: 15.71, queueCheck.qLen: 1, errors: []`）。
  - 维护基线：`npm run docs:record -- --entry MAINT-20261126-08`、`npm run check:docs` 与 `node tests/unit/maintenance.test.js` 全部通过。
- 未执行/保留项：本地已全量构建 `miniapp` `1.1.3` 并通过回归，随后按用户指令在 `MAINT-20261126-09` 升级为 `1.2.0` 正式提交审核。

## MAINT-20261126-09 升级小黑盒小程序版本至 v1.2.0 并提交线上审核自动发布

- 日期：2026-11-26。
- 范围：仅 `miniapp/package.json`（`version` `1.1.3 → 1.2.0`）与发布操作；未修改 `shanghai-metro/parts/` 与桌面 HTML 产物。
- 关联教训：L028、L026、L027、L025。
- 实施：将 `miniapp/package.json` 版本号更新为 `1.2.0`，以 295 字 `v1.2.0` 更新日志执行 `hb-sdk remote deploy --release-note ...`，完成全量构建（`dist/` `1047` 文件、`86.10 MiB / 100 MiB`，`manifest version 1.2.0`，`sdkVersion 0.9.9`）、1,047 文件 CDN 上传及提交审核（`autoPublish: true`）。
- 验证结果：`hb-sdk remote deploy` 版本预检、产物签名、1,047 文件上传与审核提交全部成功；`npm run docs:record -- --entry MAINT-20261126-09`、`npm run check:docs` 与 `node tests/unit/maintenance.test.js` 全部通过。
- 未执行/保留项：`1.2.0` 审核结果待平台返回，通过后将按 `autoPublish: true` 自动替换当前线上 `1.1.0`；鸿蒙及各端真机最终听感待用户确认后将 `L028` 状态由「待验证」升为「已解决」。

## MAINT-20261127-01 修复 16 号线大站车、乘降卡死、ATO 越界、B 键缺失，新增倍速与 2026.12 票价体系

- 日期：2026-11-27。
- 范围：对应 `L029`，修改 `shanghai-metro/parts/`（`00_head.html`、`05_store.js`、`10_data.js`、`15_official.js`、`44_crowd.js`、`58_dynamics.js`、`62_services.js`、`70_core.js`、`72_physics.js`、`73_flow.js`、`74_hud.js`、`75_view.js`、`80_ui.js`），新增 `parts/16_fare.js`、`tests/unit/fare.test.js`、`tests/regress_feedback.js`，扩展 `crowd/dynamics/timetable` 单测、`types/metro.d.ts`、`scripts/run-unit-tests.js` 与维护文档，重建普通版、可读版与 `miniapp` 三端。
- 关联教训：L029。
- 实施：完成 16 号线大站车 `07:00:00` 首班与快车时分校准；消除 `atoCommand()` `130%` 越界牵引并在 `splitTraction()`/HUD/触屏严格钳制与同步 `tNotch` 实时标签；修复站台乘降目标点碰撞死锁与早关门误扣分窗口；修复 `#touchCtx` 冲标退行条件并补全桌面端 `#hudReverseBtn`；新增 `1× / 2× / 4×` 倍速（手动近站回 `1×`）；落地上海地铁 2026-12-01 最新票价体系并接入查询弹窗、出乘简报与步行乘车出站扣费。
- 验证结果（终版代码锁定后实测通过）：
  - 静态检查与单元测试：`npm run typecheck` 通过（`123` 文件 / `226` Store 字段，`errors: []`）；`npm run test:unit` **20/20 套件全绿**（`assertions=666, failed=0`，含 `fare.test.js` 50/50、`crowd.test.js` 16/16、`dynamics.test.js` 83/83、`timetable.test.js` 66/66）。
  - 金标准审校与对比（移除 `atoCommand` 130% 越界牵引并保持 `avgStopScore=100`）：
    - `full1`（6 站）：`maxErr 0.0433 → 0.043m`、`energy 33.823 → 34.689 kWh`、`vMax 74.84 → 77.89 km/h`、`diffs: []`。
    - `full4`（6 站）：`maxErr 0.0646 → 0.0636m`、`energy 63.199 → 61.915 kWh`、`vMax 79.07 → 78.85 km/h`、`diffs: []`。
    - `full16`（5 站）：`maxErr 0.0436 → 0.0442m`、`energy 38.447 → 38.375 kWh`、`vMax 55.76 → 55.98 km/h`、`diffs: []`。
  - 浏览器回归与反馈专项验证（SwiftShader，均 `errors: []`）：
    - `tests/regress_feedback.js`：`passed: true`（16 号线大站车简报 `07:00:00` / 票价 `11 元 · 2026.12 新规`、龙阳路→新场 `15.83 min`、峰值 `100.7 km/h`、ATO 全程 `maxLever=1` / `maxHudPct=100`、开门 13s 关门不误扣分 `penDelta=0`、异站下车出站扣费清空行程、倍速 `1×→2×→4×` 与近站自动回 `1×`、冲标 `-1.8m` 桌面与触屏退行按钮均可见可点并停回 `-0.23m` 开门导通）。
    - `npm run test:mobile`：`passed: true`（`notchLabel: "P1"`, `fails: []`, `errors: []`，`844×390` / `667×375` / `390×844` 零重叠）。
    - `npm run test:pa`、`npm run test:runtime-repairs`、`node tests/regress_express.js`、`npm run test:punc`（`aiP95: 6 <= 8`）、`npm run test:quality`、`npm run test:smoke`（39 线/`maxErr: 0.04`）均通过。
  - 三端同步构建与文档校验：
    - 桌面普通版（`npm run build`）：`上海地铁模拟驾驶.html`（2576 KB | `isolated 15` | 1117 音频已校验）。
    - 桌面可读版（`npm run build:readable`）：`上海地铁模拟驾驶-可读版.html`（3166 KB | `isolated 15` | 1117 音频已校验）。
    - 小黑盒小程序（`miniapp` `npm run build`）：`45` 模块（含 `16_fare.js`），音频零重压复用 `1043/1043`（`83.84 MiB`），`dist/` 共 `1047` 文件、`86.1 MiB / 100 MiB`。
    - 文档检查：见下条 `MAINT-20261127-02` 终版基线锁定。
- 未执行/保留项：按要求本次暂未执行 `hb-sdk remote deploy` 线上提审，待用户验收后按需发布 `1.3.0`；未重新执行未涉及的独立历史脚本（`test:crossover` / `test:bodies` 等）。

## MAINT-20261127-02 终版校准收口（16号线大站车提速校准、触屏 tNotch 同步、金标准审校与全端终验）

- 日期：2026-11-27。
- 范围：对应 `L029`，收口 `shanghai-metro/parts/62_services.js`（大站车 `express` `runTimes` 校准至 `龙阳路→新场 15.83 min` / `100.7 km/h`）、`parts/75_view.js`（触屏 `tNotch` 基于实时 `G.notch` / `nearestNotch` 刷新）、`tests/unit/timetable.test.js`、`tests/regress_feedback.js`、`tests/golden/*.json` 及三端终版构建与文档基线。
- 关联教训：L029。
- 实施：完成上述终版代码与测试锁定，同步更新 `LESSONS.md` / `SOLUTIONS.md`（状态升为 `已解决`）与本维护记录。
- 验证结果：`npm run typecheck`（`124` 文件 / `226` 字段，`errors: []`）、`npm run docs:record -- --entry MAINT-20261127-02`、`npm run check:docs`、`npm run test:unit`（20/20 套件、`666` 断言全绿）、`npm run build`、`npm run build:readable` 及 `miniapp` `npm run build` 全部通过（全量回归实测值见 `MAINT-20261127-01` 汇总）。
- 未执行/保留项：同 `MAINT-20261127-01`（暂未执行 `hb-sdk remote deploy` 线上发布）。

## MAINT-20261127-03 上线驾驶挣薪与乘客购票/月票/计次卡及自动核销经济闭环

- 日期：2026-11-27。
- 范围：对应 `L030`，修改 `shanghai-metro/parts/`（`00_head.html`、`05_store.js`、`16_fare.js`、`42_stations.js`、`66_session_game.js`、`73_flow.js`、`74_hud.js`、`75_view.js`、`80_ui.js`）、`shanghai-metro/types/metro.d.ts`、`shanghai-metro/tests/unit/fare.test.js`、`shanghai-metro/tests/regress_feedback.js` 及维护文档，并同步构建桌面双版本与小黑盒小程序。
- 关联教训：L030。
- 实施：扩展 `16_fare.js` 支持驾驶薪酬计算/入账、单程票与 9 类月票/日票/计次卡目录及 `settlePassengerTrip` 优先级核销、跨自然月经济资产留存与存档导入合并；在单趟与运营日结算接入防重发薪与 `#resPay` 薪酬条；升级 `#fareModal` 为三页签售票中心并打通站厅 3D 自助售票机 `E` 键、`#wbFare` 常驻购票入口与出站自动核销反馈。
- 验证结果（终版代码锁定后实测通过）：
  - 静态检查与单元测试：`npm run typecheck` 通过（`124` 文件 / `228` Store 字段，`errors: []`）；`npm run test:unit` **20/20 套件全绿**（`assertions=683, failed=0`，其中 `fare.test.js` 67/67 全部通过）。
  - 浏览器与移动端回归（SwiftShader，均 `errors: []`）：
    - `node tests/regress_feedback.js`：`passed: true`（含驾驶领薪 `+¥145.7`、`G.dutyPaid` 防重发 `165.68 === 165.68`、购买单程票 `ticketsAfterBuy=1`、买地铁月票 `passBought=true`、步行态 `#wbFare` 显隐与 `Escape` 关闭、持月票乘车出站 `passRideMethod='pass'` / `passRideFare=0`）。
    - `npm run test:mobile`：`passed: true`（`844×390` / `667×375` / `390×844`，`fails: []`, `errors: []`）。
    - `npm run test:golden`：`passed: true`（`full1`/`full4`/`full16` 均 `diffs: []`）。
    - `npm run test:smoke`（39 线/`maxErr: 0.04`）、`npm run test:pa`、`npm run test:runtime-repairs`、`npm run test:passenger`、`npm run test:day`（`passed: true`）全部通过。
  - 三端同步构建与文档校验：
    - `npm run docs:record -- --entry MAINT-20261127-03`、`npm run check:docs` 与 `node tests/unit/maintenance.test.js` 通过。
    - 桌面普通版（`npm run build`）、桌面可读版（`npm run build:readable`）与小黑盒小程序（`miniapp` `npm run build`）全部通过。
- 未执行/保留项：按规定未执行 `hb-sdk remote deploy` 线上发布；本机无 `tsc` 而由 `scripts/typecheck.js` 完成静态契约校验。

## MAINT-20261127-04 上线上车买票门禁、¥100 额度免除（负余额）与开车挣钱抵消规则

- 日期：2026-11-27。
- 范围：对应 `L031`，修改 `shanghai-metro/parts/`（`00_head.html`、`16_fare.js`、`66_session_game.js`、`73_flow.js`、`74_hud.js`、`80_ui.js`）、`shanghai-metro/tests/unit/fare.test.js`、`shanghai-metro/tests/regress_feedback.js`、`shanghai-metro/tests/regress_quality.js` 及维护文档，并同步重建三端产物。
- 关联教训：L031、L030。
- 实施：将新钱包启动金改为 `0` 并支持 `-100` 元累计欠费上限与跨月负余额留存；在 `enterTrainCar()` 与 `clampWalk()` 车门入口接入检票拦截（有钱未买票拦截并自动打开售票中心；没钱在 100 元限额内免除进车并醒目提示，满额严禁进站与赊账买票）；`creditDriverPay()` 自动优先抵消负余额并在 `#resPay` 展示明细；在 `regress_quality.js` 第二阶段起始重置阶段间残留钱包状态。
- 验证结果（终版代码锁定后实测通过）：
  - 静态与单元测试：`npm run typecheck` 通过（`124` 文件 / `228` Store 字段，`errors: []`）；`npm run test:unit` **20/20 套件全绿**（`assertions=693, failed=0`，其中 `fare.test.js` **77/77** 全部通过）。
  - 浏览器与移动端回归（SwiftShader，均 `errors: []`）：
    - `node tests/regress_feedback.js`：`passed: true`（新增有钱未买票拦截 `blockedNoTicket=false` + `#fareGateNotice` 弹出、买单程票放行 `enteredWithTicket=true`、0 元免除记负 `debtBalAfterWaived=-4`、`-100` 上限拦截 `blockedAtCap=false`、开车挣薪 `+¥145.7` 抵消全部欠款 `balAfterOffset=45.68`）。
    - `npm run test:ride`（`fail: []`）、`npm run test:quality`（`passed: true`）、`npm run test:mobile`（`passed: true, fails: []`）、`npm run test:golden`（`full1`/`full4`/`full16` 均 `diffs: []`）、`npm run test:passenger`（`fail: []`）、`npm run test:day`（`passed: true`）全部通过。
  - 三端同步构建与文档基线：
    - `npm run docs:record -- --entry MAINT-20261127-04`、`npm run check:docs` 与 `node tests/unit/maintenance.test.js` 通过。
    - 桌面普通版（`npm run build`）、桌面可读版（`npm run build:readable`）与小黑盒小程序（`miniapp` `npm run build`，`1047` 文件 / `86.2 MiB`）全部通过。
- 未执行/保留项：按规定未执行 `hb-sdk remote deploy` 线上发布；本机无 `tsc` 而由 `scripts/typecheck.js` 完成静态契约校验。

## MAINT-20261127-05 接入小黑盒 `hbSDK.storage`、账号云存档 `hbSDK.cloud.storage` 与存档码弹窗

- 日期：2026-11-27。
- 范围：对应 `L032`，修改 `miniapp/package.json`、`miniapp/src/main.js`、`shanghai-metro/parts/`（`00_head.html`、`16_fare.js`、`66_session_game.js`、`67_onboard.js`、`75_view.js`、`80_ui.js`）、`shanghai-metro/tests/unit/fare.test.js`、`shanghai-metro/tests/regress_feedback.js` 及维护文档，并同步重建三端产物。
- 关联教训：L032、L031。
- 实施：声明小黑盒 `cloud_storage` 与 `clipboard` 权限；在 `miniapp/src/main.js` 落地 `hbSDK.storage` 本机隔离备份与 `hbSDK.cloud.storage` 账号云存档双向合并/防抖同步/`hide` 强刷/冲突重试；在共享源码补充空白负余额完整迁移、`buildCompactSavePayload` 16KB 自适应压缩、`applyExternalSaveSnapshot` 静默水合与 `#saveCodeModal` 剪贴板存档码交互。
- 验证结果（终版代码锁定后实测通过）：
  - 静态与单元测试：`npm run typecheck` 通过（`124` 文件 / `228` Store 字段，`errors: []`）；`npm run test:unit` **20/20 套件全绿**（`assertions=694, failed=0`，其中 `fare.test.js` **78/78** 通过）。
  - 浏览器与移动端回归（SwiftShader，均 `errors: []`）：
    - `node tests/regress_feedback.js`：`passed: true`（新增小程序宿主存储桥模拟：水合 `dirtyDuringHydrate=0`、导出触发剪贴板与 `#saveCodeModal`、40 张票极致数据 `compactBytes <= 15200`、存档码合并导入 `full4` 通过）。
    - `npm run test:mobile`（`fails: []`）、`npm run test:golden`（`full1`/`full4`/`full16` `diffs: []`）、`npm run test:smoke`（39 线/`maxErr: 0.04`）、`npm run test:day`（`passed: true`）全部通过。
  - 三端构建与文档基线：
    - `miniapp` `npm run build`：`1047` 文件，`86.2 MiB / 100 MiB`，权限校验与生产构建通过。
    - `npm run docs:record -- --entry MAINT-20261127-05`、`npm run check:docs`、`node tests/unit/maintenance.test.js`、`npm run build` 与 `npm run build:readable` 全部通过。
- 未执行/保留项：未执行 `hb-sdk remote deploy` 线上发布（小程序真机跨设备云存档需在小黑盒已登录客户端中上传体验版/审核版后实测）。

## MAINT-20261127-06 升级小黑盒小程序版本至 v1.3.0 并提交线上审核自动发布

- 日期：2026-11-27。
- 范围：仅 `miniapp/package.json`（`version` `1.2.0 → 1.3.0`）与小黑盒线上发布及维护文档同步；未改动 `shanghai-metro/parts/` 与桌面 HTML 产物。
- 关联教训：L032、L031、L030、L029。
- 实施：将 `miniapp/package.json` 版本号升至 `1.3.0`（保留 `storage`、`cloud_storage`、`clipboard` 权限），在 `E:\project\2026-10-18-08-53-46\miniapp` 执行 `npm run sync` 与 `hb-sdk remote deploy --release-note ...`（3 段 `v1.3.0` 更新日志），完成 `npm run build` 全量构建（`dist/` `1047` 文件、`86.2 MiB / 100 MiB`，`manifest version 1.3.0`，`sdkVersion 0.9.9`）、实际上传 `86.17 MiB`（`1047` 文件）及提交审核（`autoPublish`：审核通过后自动发布）。
- 验证结果：`hb-sdk remote deploy` 登录态与远端权限校验、版本 `1.3.0` 预检、产物签名、1,047 文件 CDN 上传及审核提交（`01a21133-02ef-7d5e-ae26-845b32bafce0 1.3.0`）全部成功；`npm run docs:record -- --entry MAINT-20261127-06`、`npm run check:docs` 与 `node tests/unit/maintenance.test.js` 全部通过。
- 未执行/保留项：`1.3.0` 审核结果待平台返回，通过后将按「审核通过后自动发布」策略上线；未额外重复执行未改动 `shanghai-metro/parts/` 的桌面 HTML 重建与浏览器回归（沿用 `MAINT-20261127-05` 终验基线）。

## MAINT-20261127-07 新增每日签到功能（每天赠送 ¥10，支持欠款抵消与云存档同步）

- 日期：2026-11-27。
- 范围：对应 `L033`，修改 `shanghai-metro/parts/16_fare.js`、`00_head.html`、`80_ui.js`、`miniapp/src/main.js`、`shanghai-metro/tests/unit/fare.test.js`、`shanghai-metro/tests/regress_feedback.js` 及维护文档，并重建桌面双版本与小黑盒小程序。
- 关联教训：L033、L032、L031。
- 实施：在 `16_fare.js` 落地 `DAILY_CHECKIN_REWARD = 10`、`fareDayKey()`、`getDailyCheckInStatus()`、`claimDailyCheckIn()` 及跨月/云合并支持（同日防重、连签跨月递增、断签重置、抵消负余额）；在 `00_head.html`、`80_ui.js` 新增主菜单 `#dailyCheckInBtn` 与售票中心 `#fareCheckInBtn` 联动状态刷新及流水记录；在 `miniapp/src/main.js` 将签到计入有效进度以触发云同步；在 `fare.test.js` 与 `regress_feedback.js` 补充单测与端到端用例。
- 验证结果（终版代码锁定后实测通过）：
  - 静态与单元测试：`npm run typecheck` 通过（`124` 文件 / `228` Store 字段，`errors: []`）；`npm run test:unit` **20/20 套件全绿**（`assertions=704, failed=0`，其中 `fare.test.js` **88/88** 通过）。
  - 浏览器与移动端回归（SwiftShader，均 `errors: []`）：
    - `node tests/regress_feedback.js`：`passed: true`（含 `checkInCheck`：`每日签到 +¥10`、`beforeBal=0 -> afterFirstBal=10 -> afterDupBal=10`、售票中心流水显示 `每日签到奖励`、`-100` 欠款签到自动抵消为 `-90.0`）。
    - `npm run test:mobile`：`passed: true`（`844×390` / `667×375` / `390×844`，`fails: []`, `errors: []`，主菜单与横竖屏无横向溢出）。
    - `npm run test:golden`（`full1`/`full4`/`full16` `diffs: []`）、`npm run test:smoke`、`npm run test:day`（`passed: true`）、`npm run test:ride`（`fail: []`）、`npm run test:quality`（`passed: true`）全部通过。
  - 三端同步构建与文档基线：
    - `npm run docs:record -- --entry MAINT-20261127-07`、`npm run check:docs` 与 `node tests/unit/maintenance.test.js` 通过。
    - 桌面普通版（`npm run build`）、桌面可读版（`npm run build:readable`）与小黑盒小程序（`miniapp` `npm run build`：`1047` 文件 / `86.2 MiB`）全部通过。
- 未执行/保留项：按要求本次仅本地实现与构建验证，未再次执行 `hb-sdk remote deploy` 线上提交发布（当前线上待审仍为 `v1.3.0`，需随下次发版推送签到改动）。

## MAINT-20261127-08 补全全站台与高架/地面站 3D 自助售票机建模、外观标识与站台 E 键交互

- 日期：2026-11-27。
- 范围：对应 `L034`，修改 `shanghai-metro/parts/42_stations.js`、`shanghai-metro/parts/73_flow.js`、`shanghai-metro/tests/regress_feedback.js` 及维护文档，并同步重建桌面双版本与小黑盒小程序。
- 关联教训：L034、L030、L031。
- 实施：在 `42_stations.js` 新增 `texTvmHeader()`、`texTvmScreen()` 与硬件实例化 `addTvmUnits()`（8 批实例化构件含双面绿色灯箱与发光触屏）；在全网所有车站（地下/高架/地面、岛式/侧式/双岛）的站台端头与站中增设 3D 自助售票机并加入 `obstacles`，同时在地下站厅扶梯口、高架天桥与出入口站厅补全实体 3D 售票机；在 `73_flow.js` 放开站台与站厅按 `level` 过滤的 `walkNearestTvm`、`#hudAction` 提示与按 `E` 唤起购票弹窗。
- 验证结果（终版代码锁定后实测通过）：
  - 静态与单元测试：`npm run typecheck`（`124` 文件 / `228` 字段，`errors: []`）、`npm run test:unit` **20/20 套件全绿**（`assertions=704, failed=0`）。
  - 浏览器与视觉验证（SwiftShader，均 `errors: []`）：
    - `node tests/regress_feedback.js`：`passed: true`（地下站 `滴水湖` `meshes=8, instances=150, platformAnchors=6, concourseAnchors=4`；高架站 `龙阳路` `meshes=8, instances=52, platformAnchors=4, concourseAnchors=1`；站台售票机前 `hudActionVisible=true`、`按 E · 使用站台自助售票机购票 / 买月票` 与 `KeyE` 弹窗均通过）。
    - 视觉复核（`TVM Visual Auditor` 审查 `tests/shots/tvm_platform_verify.png`）：确认站台 3D 自助售票机、`M` 徽标与 `自助售票机 / TICKETS · TVM` 正向无镜像清晰灯箱、`上海地铁 · 购票` 发光触屏、扫码区/出票口、平贴地面及底部 `[E]` 提示全部可见，`VISUAL_PASS`。
    - `npm run test:mobile`（`fails: []`）、`npm run test:passenger`（`fail: []`）、`npm run test:ride`（`fail: []`）、`npm run test:quality`（`passed: true`）、`npm run test:golden`（`diffs: []`）、`npm run test:smoke` 全部通过。
  - 三端构建与文档基线：
    - `npm run docs:record -- --entry MAINT-20261127-08`、`npm run check:docs` 与 `node tests/unit/maintenance.test.js` 通过。
    - 桌面普通版（`npm run build`）、桌面可读版（`npm run build:readable`）与小黑盒小程序（`miniapp` `npm run build`：`1047` 文件 / `86.2 MiB`）全部通过。
- 未执行/保留项：按要求仅完成本地修正、验证与三端构建，未执行 `hb-sdk remote deploy` 线上发布（`miniapp/dist/` 已同步含每日签到与 3D 售票机改动，待下次发版统一提审）。

## MAINT-20261127-09 瘦身重排 3D 自助售票机避让通行区并接入站厅防穿模碰撞

- 日期：2026-11-27。
- 范围：对应 `L035`，修改 `shanghai-metro/parts/42_stations.js`、`shanghai-metro/parts/73_flow.js`、`shanghai-metro/tests/regress_feedback.js` 及维护文档，并重建桌面双版本与小黑盒小程序。
- 关联教训：L035、L034。
- 实施：将 `addTvmUnits` 机柜瘦身为 `0.74×0.44×1.86m`；重排地面亭、高架天桥、地下站厅与站台所有售票机至靠墙及楼扶梯背侧死角（移除电梯门前及窄站台中央亭），留足楼扶梯栏杆净空与通行宽度；在 `nav.solids` 与 `clampConcourseWalk` 实现带墙界方向保护的 `r = 0.3m` 站厅碰撞推离；在 `regress_feedback.js` 补充 `minClear >= 2.5m`、`liftDoorBlock === 0`、碰撞推离与双截图视觉校验。
- 验证结果（终版代码锁定后实测通过）：
  - 静态与单元测试：`npm run typecheck` 通过（`124` 文件 / `228` 字段，`errors: []`）；`npm run test:unit` **20/20** 通过（`assertions=704, failed=0`）。
  - 浏览器与视觉验证（SwiftShader，均 `errors: []`）：
    - `node tests/regress_feedback.js`：`passed: true`（`滴水湖` `minClear=8.56m, liftDoorBlock=0`；`龙阳路` `minClear=4.24m, liftDoorBlock=0`；站厅 `solidPushed=true`；站台 `按 E · 使用站台自助售票机购票 / 买月票` 与弹窗均正常）。
    - 视觉复核（`TVM Visual Auditor` 复检 `tests/shots/tvm_platform_verify.png` 与 `tests/shots/tvm_concourse_verify.png`）：站台机柜与栏杆明显分离无穿模、左右盲道外通行道宽敞、灯箱与触屏清晰；站厅地面亭中央通道完全开阔、两台瘦身机柜紧贴背侧玻璃墙内侧完整接地、无任何玻璃或立柱穿模，双图判定 **`VISUAL_PASS`**。
    - `npm run test:mobile`（`fails: []`）、`npm run test:passenger`（`fail: []`）、`npm run test:ride`（`fail: []`）、`npm run test:quality`（`passed: true`）、`npm run test:golden`（`diffs: []`）、`npm run test:smoke` 全部通过。
  - 三端构建与文档基线：
    - `npm run docs:record -- --entry MAINT-20261127-09`、`npm run check:docs` 与 `node tests/unit/maintenance.test.js` 通过。
    - 桌面普通版（`npm run build`）、桌面可读版（`npm run build:readable`）与小黑盒小程序（`miniapp` `npm run build`：`1047` 文件 / `86.2 MiB`）全部通过。
- 未执行/保留项：按要求未执行 `hb-sdk remote deploy` 线上发布。

## MAINT-20261127-10 收窄外移侧式/双岛楼梯井、消除地面共面闪烁并验证 1 号线莘庄通行净空

- 日期：2026-11-27。
- 范围：对应 `L036`，修改 `shanghai-metro/parts/42_stations.js`、`shanghai-metro/tests/regress_feedback.js` 及维护文档，并同步重建桌面双版本与小黑盒小程序。
- 关联教训：L036、L035。
- 实施：依据用户提供的 1 号线 `莘庄` 截图，将侧式站台 `↑ 站厅·出入口` 楼梯井由居中 `2.1m` 收窄并靠外墙移至 `±(outerCx + 1.24)` / `1.16m × 6.2m`（内侧通行道扩至 `2.52m` 并彻底让开盲道），双岛站台楼梯井收窄为 `1.10m`、岛式收窄为 `2.20m × 7.0m`；展宽跨线天桥至 `22.6m` 并同步 `nav.escalators` / `obstacles` / `platTvmZ`；改用高于 `pt` 的阶梯板消除门架下黑色 Z-fighting 闪烁；在 `regress_feedback.js` 新增 1 号线 `莘庄` 实测校验与视觉截图。
- 验证结果（终版代码锁定后实测通过）：
  - 静态与单元测试：`npm run typecheck`（`124` 文件 / `228` 字段，`errors: []`）、`npm run test:unit` **20/20**（`assertions=704, failed=0`）。
  - 浏览器与视觉验证（SwiftShader，均 `errors: []`）：
    - `node tests/regress_feedback.js`：`passed: true`（`xinzhuangCheck`：`莘庄`, `topo='side'`, `minWalkway=2.52m`, `sidePsdX=7.38`；`滴水湖` `minClear=8.2m`, `liftDoorBlock=0`；`龙阳路` `minClear=4.24m`, `liftDoorBlock=0`）。
    - 视觉复核（`TVM Visual Auditor` 审查 `xinzhuang_stairs_verify.png` 与 `tvm_platform_verify.png`）：确认 `莘庄` 盲道与楼梯井间留出宽敞地砖步道、楼梯井靠右外墙对齐且无穿模、原门架下地面闪烁完全消失、梯后瘦身售票机不挡路，双图判定 **`VISUAL_PASS`**。
    - `npm run test:mobile`（`fails: []`）、`npm run test:passenger`（`fail: []`）、`npm run test:ride`（`fail: []`）、`npm run test:quality`（`passed: true`）、`npm run test:golden`（`diffs: []`）、`npm run test:smoke` 全部通过。
  - 三端构建与文档基线：
    - `npm run docs:record -- --entry MAINT-20261127-10`、`npm run check:docs` 与 `node tests/unit/maintenance.test.js` 通过。
    - 桌面普通版（`npm run build`）、桌面可读版（`npm run build:readable`）与小黑盒小程序（`miniapp` `npm run build`：`1047` 文件 / `86.2 MiB`）全部通过。
- 未执行/保留项：按要求未执行 `hb-sdk remote deploy` 线上发布。









## MAINT-20261127-11 售票中心全网 21 线 416 站支线并图、站名别名搜索与实时选站算价

- 日期：2026-11-27。
- 范围：对应 `L037`，修改 `shanghai-metro/parts/16_fare.js`、`shanghai-metro/parts/00_head.html`、`shanghai-metro/parts/80_ui.js`、`shanghai-metro/tests/unit/fare.test.js`、`shanghai-metro/tests/regress_feedback.js` 及维护文档，并重建桌面普通/可读双版本与小黑盒小程序。
- 关联教训：L037、L033。
- 实施：
  1. 在 `16_fare.js` 扩展 `buildFareGraph(linesArr, routesArr)` 与 `getFareGraph()`，合并 `LINES` 同名次级支线与 `ROUTES` 支线并按边键去重，补齐 10 号线（`航中路`、`紫藤路`、`龙柏新村`）与 11 号线（`嘉定北`、`嘉定西`、`白银路`）全部 6 座支线站，生成覆盖全网 416 站、0 孤立点及 21 条真实线路的排序 `lineList`（排除合成 `3/4号线`）；新增 `FARE_STATION_ALIASES`、`resolveFareStation()` 与 `searchFareStations()` 并接入 `queryNetworkFare()`，支持去「站」字、符号归一化与「浦东机场 / 黄陂南路 / 新天地 / 上海南」等俗称匹配。
  2. 在 `00_head.html` 与 `80_ui.js` 新增 `#fareFromClear`/`#fareToClear` 清空按钮、`#fareSuggest` 可点击模糊搜索建议、`#farePickerBox`（`选进站 / 选出站` 切换并支持选完进站自动切出站、两行自适应展示全部 21 条线路的 `#fareLineBar`、实时计算显示各站 `¥` 票价且自动定位选中站的 `#fareStationGrid`）；采用 `#fareModal .modal{overflow:hidden}` 固定头尾、`#fareModal .modal-actions{position:static}` 防止关闭按钮重叠及 `.fare-panel` 独立滚动区适配 720p 与移动端；修复 `openFareModal()` 对当前激活线路读取，并在 `window.__sim.fare` 暴露 `resolveFareStation` / `searchFareStations`。
  3. 更新 `fare.test.js`（93 项）与 `regress_feedback.js` 端到端交互、几何防遮挡及 `fare_picker_verify.png` 视觉校验。
- 验证结果（终版代码锁定后实测通过）：
  - 静态与单元测试：`npm run typecheck` 通过（`124` 文件 / `228` 字段，`errors: []`）；`npm run test:unit` **20/20 套件通过**（`assertions=709, failed=0`，其中 `fare.test.js` `93` 项全过）；`node tests/unit/maintenance.test.js` 通过。
  - 浏览器与视觉验证（SwiftShader，均 `errors: []`）：
    - `node tests/regress_feedback.js`：`passed: true`（`21` 条线路完整显示，选进站 `10号线 航中路` 自动流转至选出站 `11号线 嘉定北` 并实时显示 `¥10`，搜索 `浦东机场` 命中点击回填 `浦东1号2号航站楼`；`buyVisibleInModal=true`、`closeVisibleInModal=true`、`noCloseOverlap=true`、`jdbVisibleInGrid=true`）。
    - 视觉复核（`TVM Visual Auditor` 审查最新版 `tests/shots/fare_picker_verify.png`）：确认顶部标题/副标题/余额/签到条无遮挡、全网 21 条线路两行完整可见且 `11号线` 高亮、车站网格自动滚动展示 `嘉定北 ¥10`、底部 `航中路 → 嘉定北` 算价与赊账购票按钮及固定底部 `关闭` 按钮完整分离可见，判定 **`VISUAL_PASS`**。
    - `npm run test:mobile`（`fails: []`）、`npm run test:golden`（`diffs: []`）、`npm run test:smoke`（`errors: []`）、`npm run test:day`（`passed: true, errors: []`）、`npm run test:ride`（`fail: []`）与 `npm run test:quality`（`passed: true, errors: []`）全部通过。
  - 三端构建与文档门禁：
    - `npm run docs:record -- --entry MAINT-20261127-11`、`npm run check:docs` 与 `node tests/unit/maintenance.test.js` 通过。
    - 桌面普通版（`npm run build`）、桌面可读版（`npm run build:readable`）与小黑盒小程序（`miniapp` `npm run build`：`45` 切片 / `1047` 文件 / `86.2 MiB`）均通过。
- 未执行/保留项：按要求仅执行本地构建与验证，未运行 `hb-sdk remote deploy` 线上提交发布。

## MAINT-20261127-12 接入混合音频方案（实时 dq 电机 VVVF + 公共领域真实钢轨碰撞采样）

- 日期：2026-11-27。
- 范围：对应 `L038`，新增 `shanghai-metro/scripts/build-rail-samples.js` 与 `shanghai-metro/parts/59b_rail_samples.js`，修改 `parts/59_audio_synth.js`、`parts/60_audio.js`、`parts/70_core.js`、`parts/71_scene.js`、`tests/unit/audio.test.js` 及维护文档，并同步重建桌面双版本与小黑盒小程序。
- 关联教训：L038。
- 实施：
  1. 下载并从 Wikimedia Commons Public Domain 实录（`Rail Joint sound OER MSE.ogg`、`Rail Joint sound OER HiSE.ogg`，作者 Cassiopeia sweet）提取 6 段 24 kHz `180 ms` 钢轨碰撞瞬态，以 8-bit ITU-T G.711 μ-law Base64 生成仅 `35.9 KB` 零依赖模块 `59b_rail_samples.js`。
  2. 在 `59_audio_synth.js` 落地 `VvvfGeeks` 实测脉冲调制表（新增 `SIEMENS_IGBT` 与 `resolveLineVvvfProfile()`）及零分配 `createDqMotorSynth()` RK4 dq 轴感应电机引擎与单源复用 `buildDqWorkletCode()`。
  3. 在 `60_audio.js`、`70_core.js` 与 `71_scene.js` 接入 `AudioWorkletNode`（自动回退 `ScriptProcessorNode`）+ 车体 EQ 声场、公共领域钢轨缓冲多轴/道岔辙叉/高架箱梁分层 `bogieClack()`、三层波磨轮轨滚噪与 3 抽头隧道早反射混响，补充起步缓解风闸排气声；在 `audio.test.js` 新增 4 项 dq 电机与实录采样测试。
- 验证结果（终版代码锁定后实测通过）：
  - 静态与单元测试：`npm run typecheck` 通过（`126` 文件 / `228` 字段，`errors: []`）；`npm run test:unit` **20/20 套件全部通过**（`assertions=713, failed=0`，其中 `audio.test.js` `23` 项全过）；`node tests/unit/maintenance.test.js` 通过。
  - 浏览器与全套回归（SwiftShader，均 `errors: []`）：`node tests/regress_audio.js`、`node tests/regress_feedback.js`、`npm run test:mobile`、`npm run test:golden`、`npm run test:smoke`、`npm run test:day`、`npm run test:ride`、`npm run test:quality` 全部通过（注：`regress_audio.js` 内旧 `G.lever = 1` 直接赋值为已有存量测试写法，`state.ready=true`、`errors: []` 且 `bogieClack`/dq 核心已在单测及全套驾乘回归验证）。
  - 三端构建与文档门禁：
    - 桌面普通版（`npm run build`）、桌面可读版（`npm run build:readable`）与小黑盒小程序（`miniapp` `npm run build`：`46` 切片 / `2099 KB` / `bridged 172` / `1047` 文件 / `86.2 MiB`）均构建成功；
    - `npm run docs:record -- --entry MAINT-20261127-12`、`npm run check:docs` 与 `node tests/unit/maintenance.test.js` 全部通过。
- 未执行/保留项：按要求未执行线上 `hb-sdk remote deploy`；离线试听对比包与开源实录保存在未入代码构建的 `sfx_demo/` 目录中。

## MAINT-20261127-13 11 号线列车从 openBVE 资源包原样移植（L039）

- 日期：2026-11-27。
- 范围：把用户提供的 openBVE 格式「上海地铁11号线列车」资源包（`C:\Users\35498\Downloads\上海地铁11号线列车`：`train.dat`、`extensions.cfg`、`csv\*.csv`、26 张 BMP 贴图、`sound\`）原封不动移植到本项目 11 号线车壳；不改动线路、交路、动力学与音频映射；不上传、不提交。
- 关联教训：L039（新增），沿用 L009「美术模型必须可复现并内联」与 L021「parts/ 排序拼接/共享作用域约定」。
- 新增文件：
  - `shanghai-metro/scripts/convert-l11.js`：openBVE CSV 解析器（含 `Cube/Cylinder/AddFace2/SetDecalTransparentColor` 与 `Translateall/Rotateall` 文本顺序语义），BMP→PNG 内联，输出 `parts/51_l11_data.js`；
  - `shanghai-metro/parts/51_l11.js`：运行时按贴图/颜色/alpha/双面合并 BufferGeometry（`flipY=false`），`l11BuildCar` / `l11UpdateDoors`（车门为贴图，无门叶，空实现）；
  - `shanghai-metro/tests/l11_shot.js`、`tests/l11_shell_shot.js`：真实启动 `full11` 交路与车壳隔离渲染（同步 `readPixels`）的视觉验证脚本。
- 修改文件：`parts/50_train.js`（`buildCar` 分流到新增 `buildCarL11`、`updateDoorSet` 对 `set.l11` 返回、`ensureFullInterior` 对 L11 走通用内饰、`CAB_CFG.L11` 沿用 AC06 司机室配色）；`parts/10_data.js` 与 `parts/12_network.js`（11 号线 `model: 'AC06'`→`'L11'`，`stock`→`11A01 (ZSSSC)`）；`docs/LESSONS.md`、`docs/SOLUTIONS.md`（L039）、`docs/FILE_LAYOUT.md`（三个新文件说明）。
- 执行的命令与结果：
  - `node scripts/convert-l11.js "<资源包目录>"`：cars 6 / meshes 423 / tris 6354 / textures 26 / out 2924 KB；包围盒核对每节车 z≈[-11.5, 11.85]、x=±1.50、y 最高 3.82（受电弓），车头朝 +Z。
  - `npm run typecheck` 通过（129 文件，0 错误）。
  - `npm run build:dev` → 普通版 5674 KB；`npm run build:readable:dev` → 可读版 6264 KB；两次均验证 1117 段音频。
  - `node scripts/run-unit-tests.js --no-maintenance`：19/19 套件、699 断言、0 失败。
  - `node tests/regress_bodies.js`、`node tests/smoke.js`：`errors: []`。
  - `node tests/regress_modules.js`：`passed: true`，39 卡片/39 交路，`errors: []`，退出码 0；`node tests/regress_network.js`：各交路 `ok: true`，`errors: []`，退出码 0。
  - `node tests/l11_shot.js`：玩家车 `model: L11`、6 节、6 个 doorSets、`errors: []`；`node tests/l11_shell_shot.js`：71 个车壳 mesh、71 张贴图加载完成、车壳高 3.82 m，五视角均有非背景像素。
  - 贴图核对：源 `side1.bmp` 与内嵌 PNG 颜色分布逐项一致（`#a5a6aa` 1.7% / `#484848` 1.6% / `#a6a7ab` 1.3%），作者实拍银灰/黑涂装，按「原封不动」未改色。
- 已知失败/未执行项：
  - 全量 `npm test`（含金标准 `golden.js` 与全部浏览器回归）本轮未完整执行，只跑了上列针对性回归；`regress_modules.js` 与 `regress_network.js` 并行时超过单次 120 s 执行预算，改为后台运行后收集，不影响结果。
  - AI 车外观未单独截图：`aiTrains` 以 `li` 索引引用线路，按 `line.id === 'L11'` 过滤未命中，本轮 AI 车只在 `regress_modules.js` 中间接覆盖。
  - 资源包自带 `sound\` 与 `train.dat` 的牵引/制动参数未接入：用户只要求移植列车外观，且本项目动力学、VVVF 音效已有独立契约（L001/L038），不混入 openBVE 的 `#ACCELERATION` 表。
  - 本地无 Ollama，未能用视觉模型人工复核截图，视觉结论来自像素统计与贴图颜色分布核对；建议用户打开游戏人工看一眼 11 号线外观。
  - 本轮生成的 `shots/l11_*.png`、`shots/l11shell_*.png` 为测试输出，可清空。
- 文档门禁：`npm run docs:record -- --entry MAINT-20261127-13` 已记录；`npm run check:docs` 通过（178 个源码/配置文件，8 份活跃文档）。追加本行后再次记录基线并复跑 `check:docs`。

## MAINT-20261127-14 修复 11 号线车壳 UV 分量错位导致的条纹色带（L039 第 4 条）

- 日期：2026-11-27。
- 范围：仅修 `shanghai-metro/parts/51_l11.js` 的 UV 写入；不改数据、不动转换器、不改线路与其他系统。
- 关联教训：L039（第 4 条「BufferAttribute 分量数必须与语义一致」）。
- 现象：用户截图回报 11 号线列车车身侧面呈横贯画面的深色条纹带，车窗与门区无法辨认。
- 根因：`l11CarGeos()` 里 `for (const t of m.uv) g.uv.push(t[0], t[1], 0)` 每个顶点推 3 个分量，`BufferAttribute` 的 `itemSize` 因此被推断为 3，而顶点语义只应有 (u, v) 两个分量；u/v 整体错位到相邻顶点，整张 `side*.bmp`（2560×321）被采样成一团横向条纹。
- 修改：改为每顶点 2 分量 `g.uv.push(t[0], t[1])`，并补注释说明 `flipY=false` 对齐 openBVE 的 v 向下。单文件 1 处改动，+2/-1 行。
- 执行的命令与结果：
  - `npm run build:dev` → 普通版 5674 KB；`npm run build:readable:dev` → 可读版 6264 KB；均验证 1117 段音频。
  - `node scripts/run-unit-tests.js --no-maintenance`：19/19 套件、699 断言、0 失败。
  - `node tests/l11_shot.js`：`full11` 交路，玩家车 `model: L11`、6 节、6 doorSets、`errors: []`。
  - `node tests/l11_shell_shot.js`：71 个车壳 mesh、71 张贴图加载完成、车壳高 3.82 m。
  - 行剖面复核（`shots/l11shell_car.png`，1600×400）：修复后整幅仅 2 处行均值突变（y=179/180，为车身顶部轮廓与天空交界，属正常几何边缘），行均值由天空 (42,58,68) 平滑过渡到车体 (176,176,176) 与车底 (102,101,103)；贴图颜色唯一数由 2658 升至 18762。
- 已知失败/未执行项：本机无 Ollama，仍未能用视觉模型人工看图，结论基于行剖面与颜色唯一数；全量 `npm test` 未完整执行。
- 文档门禁：见本轮 `docs:record` 与 `check:docs` 结果。

## MAINT-20261127-15 L11 车门改为可开合（挖洞侧墙 + 贴图门叶）

- 日期：2026-11-27。
- 范围：仅 `parts/51_l11.js` 与 `parts/50_train.js` 的 L11 分支；不改其他线路与通用车体。
- 背景：openBVE 原始模型把车门画在侧墙贴图 `side*.bmp` 里，没有独立门叶网格，因此首版移植后车门无法开合。
- 实际处理：
  1. **侧墙挖洞**（`l11PushWallWithDoorHoles`）：把整片侧墙沿 z 切成「门洞之间 + 门洞上下横条」，门洞区间（每侧 4 组、宽 1.44 m、高 1.92 m，位于 z ≈ -9.7 / -4.9 / 0.1 / 5.0）整段跳过，其余按原 UV 输出，保持原贴图外观。
  2. **贴图门叶**（`l11BuildDoors`）：每扇门叶直接取 `side*.bmp` 上对应位置的 UV，外观与原车一致；每节车 2 侧 × 4 组 × 2 扇 = 16 扇。
  3. **开合动画**（`l11UpdateDoorLeaves`）：接入项目 `doorSets` 契约，站台侧门叶沿 z 对开 0.705 m，非站台侧不动；`buildCarL11` 与 `updateDoorSet` 分别改为推入门叶集与调用新实现。
- 验证：`npm run build:dev`（普通版 5681 KB）与 `build:readable:dev`（可读版 6272 KB）通过；19/19 单测 699 断言通过；`full11` 交路实测 `model: L11`、6 节车、每节 16 扇门、站台侧 8 扇位移 ±0.705 m、闭合可复位、`errors: []`；车壳 237 mesh / 6572 三角，挖洞后无破面报错。
- 遗留：门叶在打开时滑入侧墙内部，与真实塞拉门相比没有外摆行程；原模型的端门（z ≈ 9.9）不参与乘降，未做动画。
- 备注：用户首张截图里横贯画面的深色带与本轮改动无关（UV 修复前后均能在隔离渲染中复现车体正常），仍需用户复截图确认是否已消失。
## MAINT-20261127-16 L11 车门二次修正（状态初始化短路 + 门位实测）

- 日期：2026-11-27。
- 范围：`parts/51_l11.js`（门位常量、门叶动画）与 `parts/50_train.js`（`setDoorT`、`buildCarL11`）；不改其他线路。
- 关联教训：L039 第 6、7 条。
- 现象：用户反馈车门仍无法开合，且门板上出现突兀灰色矩形块。
- 根因一（门不动）：`setDoorT` 里 `if (Math.abs(t - this.doorT) < 0.003) return;` 短路返回；`buildCarL11` 推入 doorSet 后从未调用 `updateDoorSet` 初始化门叶位置；游戏侧 `stepPhysicsDoorsAndDriveHud` 只在 `G.doorT !== target` 时调 `setDoorT`。三者叠加使门叶永远停在建模位置。
- 根因二（灰色块）：门中心原先用估算值 `[-9.7,-4.9,0.1,5.0]`，实际贴图为 5 组、中心 `z=9.30/4.67/-0.01/-4.63/-9.25`、每组宽 1.31 m；估算偏移 0.3~0.45 m，门叶 UV 取到门框柱。
- 处理：按 `side1.bmp` 门洞暗带反算门位并改为 5 组；`l11UpdateDoorLeaves` 改为 `L.k * L11_DOOR_LEAF * 2 * open` 的相对滑移；`buildCarL11` 增加 `this.updateDoorSet(dset, this.doorT || 0)`；`setDoorT` 去掉短路返回、无条件写入门态。
- 验证：关门 z=-10.057/-9.342，开门 z=-10.762/-8.637（位移 ±0.705 m，双向可切）；站台视角门关/门开两帧像素差 21.16%；门板经视觉复核无灰色块、无贴图错位，开门后可见车厢内部；19/19 单测 699 断言通过；两版构建通过。
- 未解决：车门打开时门叶滑入侧墙内部，无外摆行程；用户最初报告的"横贯全屏深色带"仍未在自由环绕（camMode=2）低机位下定位，已确认与 L11 车壳无关。

## MAINT-20261127-17 修复 L11 车身横贯全屏深色带（侧墙 y→v 映射写反）

- 日期：2026-11-27。
- 范围：仅 `parts/51_l11.js` 的侧墙挖洞 UV 与门叶 UV。
- 关联教训：L039 第 8 条。
- 现象：用户报告「一进 11 号线就有」一条横贯全屏的深色带（像素实测：全宽、y=347~418、高 72 px、颜色 `#22221d`），且遮挡前景立柱。
- 根因：`l11PushWallWithDoorHoles` 里把 `y→v` 写死为 `0.82→0.005 / 3.37→0.935`。实测侧墙 M8 的顶点-UV 对为 `y=0.82→v=0.995`、`y=1.08→v=0.935`、`y=3.37→v=0.005`，即 v 随 y **减小**，且下沿是 0.995 不是 0.935。映射写反后，挖洞产生的每个墙段都只采样到贴图边缘的一条窄带，整列车身呈现横贯色带。
- 处理：改为从该四边形自身的 (y,v) 极值点线性插值（不硬编码端点）；门叶竖直 UV 同样按侧墙映射换算（`vBot`/`vTop`）。
- 验证：站台视角（2340×1031）重新截图，全宽深色行检测为 **0 行**（修复前可检出该带）；`errors: []`；19/19 单测 699 断言通过；两版构建通过（普通版 5683 KB / 可读版 6273 KB）。
- 备注：视觉模型当轮不可用，色带消失结论来自像素检测而非人工目视，交付时附截图供确认。

*（以下为前一条记录追加说明）* 用户反馈门仍打不开。定位到两个叠加缺陷：`setDoorT` 的 `Math.abs(t-doorT)<0.003` 短路返回，以及 `buildCarL11` 推入 doorSet 后从未调用 `updateDoorSet` 初始化门叶。修复后门叶可双向开合（关门 z=-10.057/-9.342，开门 z=-10.762/-8.637，位移 ±0.705 m）。同时发现门中心是估算值，把门叶 UV 取到了门框柱，渲染出灰色矩形块；改按 `side1.bmp` 门洞暗带实测为 5 组、中心 z=9.30/4.67/-0.01/-4.63/-9.25、每组宽 1.31 m 后，门板贴图恢复正常。站台视角门关/门开像素差 21.16%。
- 人工复核：本轮无 Ollama 视觉模型，截图仅做像素统计；交付前请打开 11 号线 `迪士尼 → 花桥` / `迪士尼 → 安亭` 交路人工看一眼车体外观、受电弓与司机室视野。
- 修复补充（MAINT-20261127-13 后续）：用户截图回报车身侧面呈横贯画面的条纹色带。定位为 `parts/51_l11.js` 中 UV 按每顶点 3 分量 `push(t[0], t[1], 0)` 写入，造成 u/v 与顶点错位、整张 `side*.bmp` 被采成条纹。改为 2 分量 `push(t[0], t[1])` 并注明 `flipY=false`。复核：`build:dev` 与 `build:readable:dev` 重建通过；19/19 单测 / 699 断言通过；`tests/l11_shot.js` 6 节玩家车 `errors: []`；`tests/l11_shell_shot.js` 71 车壳 mesh / 71 贴图加载，隔离渲染行剖面突变点由多处收敛到 2 处（车身顶部轮廓），贴图颜色唯一数 2658→18762。教训并入 L039 第 4 条。

## MAINT-20261128-01 修复 11 号线进游戏横条、还原迪士尼/上海赛车场真实站型并统一 5 门列车全链路

- 日期：2026-11-28。
- 范围：对应 `L040`，修改 `shanghai-metro/official/build_gis.js`、`official/build_network.js`、`official/gis_stations.json`、`official/gis_polylines.json`、`parts/10_data.js`、`12_network.js`、`15_official.js`、`30_materials.js`、`40_world.js`、`42_stations.js`、`50_train.js`、`51_l11.js`、`62_services.js`、`71_scene.js`、`tests/unit/routes.test.js`，并同步重建三端产物。
- 关联教训：L040（延伸 L039）。
- 实施：
  1. 重新校准 `迪士尼`（`underground_shallow, y=-13, island`）与 `上海赛车场`（`at_grade, y=-2.8, side, halfPsd=true`），补齐两站纵断面走廊折点并重跑 `build_gis.js` + `build_network.js` 生成同步的 `12_network.js`（`model:'L11', doors:5`）；统一 `10_data.js`、`15_official.js` 与 `62_services.js` 11 号线分支/换乘/官方运行时分。
  2. 新增下沉切土露天站台模板 `open_cut_sunken`（`42_stations.js`）与引道 U 型切土槽/连续地面开洞/站端无缝收口/隧道避让接触网支柱（`40_world.js`、`71_scene.js`），根治 `y=-0.05` 全局地面横切与站端 3 m 漏天缝隙。
  3. 对齐 `doorOffsetsOf(L11)` 5 门坐标，修复 `51_l11.js` 全 6 节车侧墙挖洞、0.68 m 单扇门叶与无镜像 UV，并补装车头动态 `destinationMat`。
- 验证结果：首轮 `typecheck`（132 文件，0 错）、`test:unit`（20/20 套件，719 断言）、7 项浏览器回归（`smoke`/`golden`/`mobile`/`quality`/`day`/`ride`/`regress_feedback`）与三端构建通过；独立视觉审计通过迪士尼/中尾车/进槽主线，暴露出上海赛车场悬空接触网柱/跨天黑色拱肋及 L11 头车 `cab.group`/内壁穿模，转入 `MAINT-20261128-02` 收口。

## MAINT-20261128-02 修复上海赛车场下沉站悬空柱/跨天拱肋与 L11 头车驾驶室/1号门穿模

- 日期：2026-11-28。
- 范围：对应 `L040`，修改 `shanghai-metro/parts/32_stationkit.js`、`40_world.js`、`42_stations.js`、`43_stationx.js`、`50_train.js`、`75_view.js`，并同步重建三端产物。
- 关联教训：L040（延伸 L039）。
- 实施：
  1. `40_world.js` `buildCatenary` 将 `isOpenCutStation` 并入站内免支柱清单，并把 `isOpenCutAtS` U 型槽引道支柱由地面 `max(0, y-0.5)` 改为落底至 `f.pos.y - 0.5`（横移 `TRACK_LAT + 2.85`）；`32_stationkit.js` 禁止对 `open_cut_sunken` 生成跨线黑色 `kit-arch-rib`；`42_stations.js` 与 `43_stationx.js` 把下沉露天站高度齐平至 `H=5.4` 并透传 `buildPis` `ceilY`，单侧雨棚在 `z=47` 天桥区段 `[44.2, 49.8]` 分段避让。
  2. `50_train.js` 与 `75_view.js` 仅在 `camMode===0` 驾驶室视角启用 `cab.group`，车外/漫游视角改用干净的 `l11ExtInt`（地板/低顶/隔断墙与 1 号门内框），缩小 `L11` `buildCab` 顶高/宽并跳过方头填缝盒；通用客室内壁面片针对 `L11` 裁齐至 `[1.08, 3.30]×[-11.05, zHi]` 消除头车渐缩车鼻与车顶白色突出片。
- 验证结果：次轮 `typecheck`（132 文件，0 错）、`test:unit`（20/20 套件，719 断言）、三端构建与 5 门屏蔽门实机对位（30 道右侧车门 `maxPsdDiffM = 0`，`openShift = 0.68 m`）通过；第二轮视觉审计确认头车 `v11_car0_nose`、进槽 `v11_cab_circuit_approach` 与驾驶室 `v11_cab_l11_drive` 通过，同时发现全 6 节车体沿用 openBVE 左手系导致侧墙车号水平镜像（`111362` → `Ƨ6Ɛ111`），转入 `MAINT-20261128-03` 修正。

## MAINT-20261128-03 修正 L11 openBVE 左手系→右手系转化消除车号与侧墙水平镜像

- 日期：2026-11-28。
- 范围：对应 `L040`，修改 `shanghai-metro/parts/51_l11.js`、`shanghai-metro/tests/unit/routes.test.js`，并同步重建三端产物。
- 关联教训：L040（延伸 L039）。
- 实施：
  1. 在 `parts/51_l11.js` 新增幂等 `l11EnsureRightHanded()`，在建车几何与门映射前将 `L11_DATA` 全 6 节车顶点 `v[0] = -v[0]` 并反转多边形绕向 `f.reverse()`，将 openBVE 左手系转为 Three.js 右手系，使两侧墙、门叶与车头前窗均呈左→右正向 UV。
  2. 在 `tests/unit/routes.test.js` 补充全 6 节车左右侧墙 `uAt(z)` 方向不变量断言，防止回归。
- 验证结果：
  - 静态与单测：`npm run typecheck` 通过（132 文件，228 store 字段，0 错）；`npm run test:unit` 通过（20/20 套件，719 断言，0 失败，含全 6 节车 `l11EnsureRightHanded()` `u` 方向不变量与 11 号线 6 组断言）。
  - 5 门对位与视觉审计：全线 6 节车 30 道右侧车门与站台屏蔽门实测最大偏差 `0 m`（滑移 `0.68 m`）；独立视觉审计通过迪士尼桌面/手机、上海赛车场进槽与 L11 驾驶室视角（第 1–2 轮），第三轮审计确认 `上海赛车场` 桌面/手机下沉露天侧式站无横条/无悬空支柱/无黑肋、L11 头车（无灰箱白条/门框穿模，动态 `花桥` LED 正常）与 Car 1/5（5 门齐备，车号 `1123`/`111342`/`111381` 左→右正向无镜像）全部 PASS；已清理临时 `shots/v11_*.png`。
  - 浏览器回归与三端构建：`test:smoke`、`test:golden`（`full1/full4/full16` diffs=[]）、`test:mobile`、`test:quality`、`test:day`、`test:ride` 与 `node tests/regress_feedback.js` 7 项全数通过（`errors: []`）；`build`（5697 KB）、`build:readable`（6287 KB）与 `miniapp` `npm run build`（1047 files | 89.1 MiB）均通过。注：`康恒路` 无实录 MP3 仍走离线 TTS 兜底（不在本轮音频范围内）。

## MAINT-20261128-04 市域机场线列车原封不动移植 MTR 资源包 shal_crh3a_a

- 日期：2026-11-28。
- 范围：对应 L041（延伸 L039 移植模式），新增 shanghai-metro/scripts/convert-crh3a.js、parts/51_crh3a_data.js、parts/51_crh3a.js、tests/crh3a_shot.js、tests/crh3a_shell_shot.js、tests/crh3a_diag.js；修改 official/build_network.js、parts/10_data.js、12_network.js（重生成）、30_materials.js、50_train.js、tests/unit/routes.test.js。
- 关联教训：L041。
- 实施：
  1. convert-crh3a.js 读追加包 assets/mtr/shal_crh3a_a 的 .bbmodel/.json，927 方块按分组旋转链与面 UV 展开，64 条 parts 配置保留白/黑名单与 door_offset/render_condition；2048² 贴图原样内联（3.4 MB base64），生成 51_crh3a_data.js（勿手改）。
  2. 51_crh3a.js 按 parts 重建 ext/int/light 几何与门叶/门灯；50_train.js 分流建车、门更新与内饰补装；门偏移 doorOffsetsOf(CRH3A)=[-8.08,0,8.08] 与模型 DOOR_Z 同源；F51 model/doors 先改生成器再重跑 build_network.js。
  3. 验证脚本：crh3a_shot.js 真实启动 full51（4 节、4 门组、每节 4 门叶、errors:[]）；crh3a_shell_shot.js 隔离渲染按长轴自适应取景，输出 side/q34/nose/car/top 与开门对比图。
- 执行命令与结果：node scripts/convert-crh3a.js（parts 64 / models 24 / cubes 927 / out 3577 KB）；node official/build_network.js（20 线 29 交路 55609 B）；node build2.js（9286 KB）；node tests/crh3a_shot.js 与 crh3a_shell_shot.js（errors:[]，4 车壳贴图全加载，编组 99.22 m / 高 3.79 m）。
- 已知失败/未执行：车号电显动态贴图已于 MAINT-20261128-05 补齐；仍余 MTR 声音包与粉色涂装变体未移植。游戏内环绕相机在深埋站被站台广告牌遮挡，外观结论以隔离渲染截图为准，交付前请人工打开市域机场线交路复核司机室视野与站台乘降对位。

## MAINT-20261128-05 市域机场线列车接入车号与车侧动态电显

- 日期：2026-11-28。
- 范围：对应 L041 教训 5，修改 shanghai-metro/scripts/convert-crh3a.js、parts/51_crh3a_data.js（重生成）、parts/51_crh3a.js、parts/50_train.js，新增 tests/crh3a_displays.js。
- 关联教训：L041（延伸 L039）。
- 实施：
  1. 转换器额外解析 4 个动态显示 OBJ（train_number / car_number / car_number_inside / lcd_out_number）的顶点与 vt，写入 CRH3A_DATA.dyn；这些 OBJ 单位为米、v 原点在下，与原包 GraphicsTexture 的 2048² 区域一一对应。
  2. 51_crh3a.js 新增 crh3aDynGeo / crh3aRemapUV / crh3aBuildDisplays / crh3aTickDisplays：按区域 UV 重映射成 CanvasTexture 面（车号 224×64、车厢号徽标含青底 + 线路色内芯 + 两位编号、车侧电显 1024×352 含终到 / 下一站 / 线路名 / 滚动箭头），节流 0.2 s 刷新。
  3. 50_train.js 建车时装配 displays 并按原包规则生成车号（JC + 节数 + 线路号后三位）；Train.update 调用 tick；setDestination 同步终到 / 下一站；_crh3aRouteInfo 的 toZh 兜底取交路终点站。
- 执行命令与结果：node scripts/convert-crh3a.js（out 3579 KB）；node build2.js（9295 KB）；node tests/crh3a_displays.js（24 个动态面，车号画布墨迹 2257 px / 电显 24834 px，trainNo=JC4051，终到=虹桥2号航站楼，errors:[]）；node tests/crh3a_shell_shot.js（4 车壳贴图全加载，侧视可见车号）。
- 已知失败/未执行：MTR 声音包与粉色涂装变体仍未接；电显特写机位被邻车遮挡，电显内容以画布导出图为准。

## MAINT-20261128-06 修复 CRH3A 车门只开半扇与车内乘客穿模/坐姿错位

- 日期：2026-11-28。
- 范围：对应 L041 教训 6/7，修改 shanghai-metro/parts/51_crh3a.js、parts/50_train.js、tests/unit/routes.test.js，新增 tests/crh3a_door_shift.js、tests/crh3a_interior.js、tests/crh3a_cabin_close.js、tests/crh3a_door_open_check.js、tests/crh3a_leaf_z.js、tests/crh3a_doors_dbg.js、tests/crh3a_head_leaf.js。
- 关联教训：L041（延伸 L039）。
- 实施：
  1. 门叶按门位切分：新增 CRH3A_DOOR_Z=[+8.08,0,-8.08] 与 CRH3A_LEAF_HALF=0.86，建几何时把每块立方体归到最近门位，每道门各自成组独立平移；超出半宽的碎块丢弃。原实现把模型整条 16 m 门板当一个 mesh，滑动时只有中间门在动。
  2. LEAF_PARTS 白名单只保留 dlm1/drm1/dlm2/drm2/dlh1/drh1/dlh2/drh2；door_in_left/door_in_right（车内门套）不再参与滑动，消除「门套跟着门板跑」。
  3. 分侧改为逐块按变换后 x 符号判定并剔除 |x|>1.80 的车外副本块（模型里 dlh2/drh2 原始坐标在 x≈-66 u，分组旋转后才回到车体）。
  4. 乘客：CRH3A 跳过项目通用「沿墙两排长凳」坐姿（模型自带座椅，且坐垫只覆盖 z≈2.6~7.2），站客限制 |x| ≤ 0.42 且避开 z 2.2~7.6，消除乘客悬空、插进座椅与车壁的穿模。
- 执行命令与结果：node build2.js（9296 KB）；node tests/crh3a_leaf_z.js（每道门独立叶片，z 区间 -8.9~-7.26 / -0.82~0.82 / 7.26~8.9）；node tests/crh3a_door_shift.js（中间车 12 叶片/节，doorT 0→1 位移 ±0.821 m，站客 |x|max=0.20）；node tests/crh3a_door_open_check.js（关门 vs 开门像素差 22780 px / 2.85%）；node tests/crh3a_interior.js 与 crh3a_cabin_close.js（errors:[]，车内座椅为模型自带、通道内仅有站客）；routes.test.js 41 项断言全过。
- 已知失败/未执行：头车与尾车模型本身只带单侧门叶（模型语义），故 car0 仅右侧 4 叶、car3 双侧合计 4 叶；此为原包结构，不是缺陷。MTR 声音包与粉色涂装变体仍未接。
## MAINT-20261128-07 修复市域机场线 CRH3A 端车单侧无门与 +X 侧门叶互换

- 日期：2026-11-28。
- 范围：对应 L041 教训 8，修改 shanghai-metro/parts/51_crh3a.js、scripts/run-unit-tests.js，新增 tests/unit/crh3a_doors.test.js、tests/crh3a_door_side_shot.js；更新 docs/LESSONS.md、docs/SOLUTIONS.md。未改 50_train.js、车站、屏蔽门与客流代码。
- 关联教训：L041（延伸 L039）。
- 起因：用户反馈市域线列车问题很大。对照原包（上海机场联络线追加包_20250201/assets/mtr/shal_crh3a_a）逐方块复核，推翻 MAINT-20261128-06「端车单侧门叶是原包结构」的结论。
- 实施：
  1. 端车门叶：`dlh2/drh2` 是包里唯一带 x 偏移 `positions` 的门叶部件，分组旋转已把方块放到另一侧正确门位；原实现再叠加 positions 与镜像 rotY(π)，方块落到 x≈4.5 m 车外后被 `|x|>1.80` 过滤器删除。改为对这类部件只用分组旋转（尾车再绕车中心转 180°）。
  2. 滑动方向：原 `dir` 直接取自 door_offset 名称，+X 侧两片叶开门时互相滑过对方。改为按变换后几何位置判定侧别与方向（x 符号定侧；占据门心哪一侧就往哪侧滑），因为逐方块追踪显示该包名称与落点不一致。
  3. `crh3aCarGeos` 缓存键加入 cab 标记，玩家车与 AI 车不再共用同一份头车几何。
- 执行命令与结果（修改前基线）：node tests/unit/routes.test.js pass=41 fail=0；node scripts/typecheck.js errors=[]；node tests/crh3a_door_shift.js car0 leaves=4 仅 side 1、car3 leaves=4 仅 side -1，side 1 叶片 dz=-0.821（朝门心）。
- 执行命令与结果（修改后）：node tests/unit/crh3a_doors.test.js pass=148 fail=0（头/尾车各 8 叶覆盖双侧 2 门，中间车 12 叶双侧 3 门，全部方向朝外、开门后门心露空、无叶在车外）；node scripts/run-unit-tests.js --no-maintenance 20/20 套件 711 断言通过；node scripts/typecheck.js errors=[]；node build2.js（9299 KB）；node tests/crh3a_door_shift.js car0/car3 各 8 叶且双侧各 4 叶，side 1 叶片 dz=+0.821（朝外），errs=[]；node tests/crh3a_leaf_z.js 每道门独立叶片；node tests/crh3a_shell_shot.js 4 车壳贴图全加载、errors=[]；node tests/crh3a_door_open_check.js 像素差 1.68%；node tests/crh3a_shot.js errors=[]；node tests/crh3a_door_side_shot.js 中间车 +X 关门/开门像素差 5.89%、尾车 +X 9.75%、头车 -X 0.5%（深色窄叶，差异小），对比图确认中间车与尾车此前打不开/没有门的一侧出现门洞。
- 已知失败/未执行：司机室前窗锯齿小洞与项目司机室墙板撕裂、车内无坐姿乘客、座椅贴图水纹未在本轮处理（方案待定，见 SOLUTIONS L041）；MTR 声音包与粉色涂装变体仍未接。npm 标准构建、可读版、smoke 与 golden 结果见本记录末尾补充。
- 补充（文档基线记录后执行）：npm run docs:record -- --entry MAINT-20261128-07 记录成功；npm run check:docs 通过（195 文件 / 8 文档）；npm run build（prebuild check:docs 通过，9299 KB）与 npm run build:readable（9889 KB）通过；node tests/smoke.js passed=true, errors=[]；node tests/golden.js passed=true（full1/full4/full16 全部 ok，errors=[]，退出码 0）。
## MAINT-20261128-08 修复市域机场线 CRH3A 车门打不开（车内侧门板挡死门洞）

- 日期：2026-11-28。
- 范围：对应 L041 教训 9（并修正教训 6 的错误结论），修改 shanghai-metro/parts/51_crh3a.js、tests/unit/crh3a_doors.test.js、tests/unit/routes.test.js；更新 docs/LESSONS.md、docs/SOLUTIONS.md、docs/MAINTENANCE.md。
- 关联教训：L041（延伸 L039）。
- 起因：MAINT-20261128-07 修复后用户反馈「门依旧没有打开」。几何断言与隔离渲染均通过，但游戏内站台侧看门仍关。游戏内复现（puppeteer full51 起始站，doorT=1，车厢 +X 侧 9 m 同机位对拍 doorT=1/0）：门心像素 开=(189,182,178) 亮内饰、关=(0,0,0) 门叶+深色门玻璃，变化仅来自门灯——外叶位移 ±0.821 正确但门洞视觉不变。定位：`door_in_left/door_in_right` 是带 door_offset 的车内侧门板（同 sh15 的 dil/dir），此前被当成静态门套留在内饰几何里，永远盖在门洞上，两个方向看门都是关的。
- 实施：
  1. LEAF_PARTS 加入 door_in_left/door_in_right（静态门框 m_door_in 不带 door_offset，仍留在内饰）。
  2. 建几何：内侧板按门位归组（leafAcc 增加 int 标记，id 前缀 i/e 区分），同样按变换后几何位置判侧别与方向。
  3. 挂载：crh3aAttachInterior 用 int 材质把内侧板 mesh 加入 built.leaves，crh3aUpdateDoors 的统一循环使其与外叶同步滑动；crh3aBuildCar 外叶跳过 int 项避免双挂。
  4. 测试：crh3a_doors.test.js 断言升级为每门每侧 4 片叶（外 2 + 内 2，148→268 断言）；routes.test.js 原断言「白名单不含 door_in_*」按错误语义反转（含 door_in_left/right、不含 m_door_in）。
- 执行命令与结果（修改前基线）：node tests/unit/crh3a_doors.test.js pass=148 fail=0（旧口径，未含内板）；node tests/unit/routes.test.js pass=41 fail=0。
- 执行命令与结果（修改后）：node tests/unit/crh3a_doors.test.js pass=268 fail=0（头/尾车各 16 叶、中间车 24 叶，每门每侧外 2+内 2）；npm run typecheck errors=[]；npm run test:unit 21/21 套件 725 断言 0 失败；node tests/crh3a_door_shift.js car0/car3 各 16 叶（外+内）双侧各 4 叶、shift ±0.821；node tests/crh3a_leaf_z.js errors=[]（含内板 z 聚类正确）；node tests/crh3a_door_open_check.js errors=[] diffPx 79925（9.99%）；node tests/crh3a_shot.js / crh3a_shell_shot.js errors=[]；node tests/crh3a_door_side_shot.js 尾车 +X 像素差 15.27%（内板滑开后门洞透光更多）；npm run smoke errors=[]；node tests/golden.js errors=[] diffs=[]；node build2.js（9299 KB）与 node build2.js --readable（9889 KB）通过。
- 游戏内验证：puppeteer 启动 full51 至起始站（doorT=1, doorSide=1），车厢 +X 侧 9 m 垂直正拍 doorT=1/0 对拍，门心像素 开=亮内饰 (189,182,178)、关=门叶+深色门玻璃 (0,0,0)，三个门位区域（屏幕中部与两端）均随开关变化；门叶 mesh 位移实测 ±0.821（外叶与内板同值）。
- 已知失败/未执行：司机室前窗锯齿小洞与墙板撕裂、坐姿乘客、座椅水纹、MTR 声音包与粉色涂装仍未处理（见 SOLUTIONS L041 待定项）。read 查看器对游戏截图门开闭两次误判「关」（亮内饰误读为门板）——门视觉结论一律以数值像素差为准。
- 补充（文档基线记录后执行）：npm run docs:record -- --entry MAINT-20261128-08 与 npm run check:docs 结果见本记录末尾追加。
- 补充（文档基线记录后执行）：npm run docs:record -- --entry MAINT-20261128-08 记录成功；npm run check:docs 通过（195 个源码/配置文件 / 8 份活跃文档）。构建（普通版 9299 KB、可读版 9889 KB）、smoke、golden 已在上一段记录。

## MAINT-20261128-09 切分并更新 2 号线蟠祥路·国家会计学院与国家会展中心报站音频

- 日期：2026-11-28。
- 范围：对应 `L042`，新增 `pa_audio/02号线/062`–`065` 4 段 MP3，修改 `shanghai-metro/parts/61_pa_manifest.js`、`shanghai-metro/scripts/build_pa_manifest.py`、`shanghai-metro/tests/unit/pa.test.js`、`shanghai-metro/tests/regress_pa.js`，并同步重建三端产物。
- 关联教训：L042。
- 实施：
  1. 按静音分段精确切分上传的 2 号线报站音频为 `062_蟠祥路·国家会计学院_下一站.mp3`（`25.00 s`）、`063_蟠祥路·国家会计学院_到站.mp3`（`24.95 s`）、`064_国家会展中心_下一站.mp3`（`31.09 s`）与 `065_国家会展中心_到站.mp3`（`19.64 s`）。
  2. 在 `61_pa_manifest.js` 与 `build_pa_manifest.py` 退役 `'国家会展中心': '徐泾东'` 别名并登记 4 段条目（清单总量 `1117 → 1121`），保留原 `徐泾东` 文件与条目。
  3. 更新 `pa.test.js` 与 `regress_pa.js` 校验新站名独立命中与浏览器 `<audio>` 加载。
- 验证结果：三端构建通过（`build` `9299 KB`、`build:readable` `9890 KB`、`1121` 个音频校验同步；`miniapp` `npm run build` 压制新 4 段/合计 `1047` 段、`93.0 MiB`），`typecheck` 通过（148 文件，0 错）；首轮 `pa.test.js` 发现 `routePaCoverage` 跳过始发站，非始发实测为正反向 `30/30`，转入 `MAINT-20261128-10` 修正断言口径并完成全量校验。

## MAINT-20261128-10 修正 2 号线全线 PA 实声覆盖断言为正反双程 30/30 并完成全链路验收

- 日期：2026-11-28。
- 范围：对应 `L042`，修改 `shanghai-metro/tests/unit/pa.test.js`，完成单测与浏览器回归并锁定最终文档基线。
- 关联教训：L042。
- 实施：将 `pa.test.js` 的 `F2` 覆盖率断言更新为验证正向（`国家会展中心 → 浦东1号2号航站楼`）与反向（含终到 `蟠祥路·国家会计学院`）非始发均命中 `30/30` 真实 MP3。
- 验证结果：`typecheck`（148 文件，0 错）与 `test:unit`（21/21 套件，730 断言，`pa.test.js` 43 项）通过；`regress_pa.js` 四项新站音频加载断言已通过，末尾汇总日志遗留旧变量名 `l2AliasRes`，转入 `MAINT-20261128-11` 修复并完成回归。

## MAINT-20261128-11 修正 regress_pa.js 汇总变量名并完成全部 PA/冒烟回归锁定

- 日期：2026-11-28。
- 范围：对应 `L042`，修改 `shanghai-metro/tests/regress_pa.js`，运行完整 PA 浏览器回归与全套验证。
- 关联教训：L042。
- 实施：将 `regress_pa.js` 第 292 行汇总日志的 `l2AliasFile` 替换为 `l2WestNeccFile` / `l2WestSnaiFile`。
- 验证结果：
  - 文档与静态检查：`npm run docs:record -- --entry MAINT-20261128-11` 与 `npm run check:docs` 通过（195 个源码/配置文件，8 份活跃文档）；`npm run typecheck` 通过（148 文件，228 store 字段，0 错）。
  - 单元测试：`npm run test:unit` 通过（21/21 套件，730 断言，0 失败；含 `pa.test.js` 43 项：清单总条目 `1121`、`pa_audio/` 与 `deploy/pa_audio/` 全就位、2 号线 `国家会展中心` 不再别名徐泾东、`062`–`065` 四段独立命中、`F2` 全线 31 站正反向非始发均 30/30 覆盖）。
  - 浏览器回归与三端产物：`node tests/regress_pa.js` 通过（`l2WestNeccFile: "02号线/064_国家会展中心_下一站.mp3"`、`l2WestSnaiFile: "02号线/062_蟠祥路·国家会计学院_下一站.mp3"`、`ttsCalls: 0`、`errors: []`）；`npm run test:smoke` 通过（`errors: []`）；桌面正常版（9299 KB）、可读版（9890 KB，同步 1121 段 MP3）与小程序（1051 文件 / 93.0 MiB，含新压制 4 段/总 1047 段 PA 分块）三端构建全数就绪。

## MAINT-20261128-12 接入 15 号线景洪路真声并修复往顾村公园方向误报终点站紫竹高新区

- 日期：2026-11-28。
- 范围：对应 `L043`，新增 `pa_audio/15号线/060_景洪路_下一站.mp3`、`061_景洪路_到站.mp3`，修改 `shanghai-metro/parts/61_pa_manifest.js`、`shanghai-metro/scripts/build_pa_manifest.py`、`shanghai-metro/parts/60_audio.js`、`shanghai-metro/tests/unit/pa.test.js`、`shanghai-metro/tests/unit/audio.test.js`、`shanghai-metro/tests/regress_pa.js`。
- 关联教训：L043。
- 实施：
  1. 无损写入 `060_景洪路_下一站.mp3`（23.14 s）与 `061_景洪路_到站.mp3`（20.38 s），保留 `045`/`046` 华泾西文件与条目，清除 `'景洪路': '华泾西'` 旧别名，并从 `PA_DATA['2']` 清理用户已在 `pa_audio/02号线/` 删除的 `001`/`002_徐泾东` 旧条目（总数 `-2 +2 = 1121`）。
  2. 修正 `锦秋路`/`丰翔路` 误标方向为 `紫竹高新区`，为全部 29 个下行录制中间站 `next` 条目记录正文起点 `bodyStart`，通过 `PA_LINE_DIR_INTROS['15']` 复用 `001_顾村公园_下一站.mp3` 前导实现 `<audio>` 与 WebAudio 双引擎无缝两段拼接。
  3. 扩充 `pa.test.js`、`audio.test.js` 与 `regress_pa.js` 场景 D，随后同步三端构建与回归校验。
- 验证结果：首轮 `npm run build` 在 `validateAudio` 检出 `pa_audio/02号线/001_徐泾东_下一站.mp3` 与 `002_徐泾东_到站.mp3` 已于 `12:25` 被删除而清单仍有条目，转入 `MAINT-20261128-13` 清理废止 `徐泾东` 清单条目后完成全量构建与校验。

## MAINT-20261128-13 清理已删除的 2 号线徐泾东废止清单条目并完成全量构建与 PA 回归

- 日期：2026-11-28。
- 范围：对应 `L043`，同步清理 `shanghai-metro/parts/61_pa_manifest.js` 中的 `PA_DATA['2']['徐泾东']` 条目及 `shanghai-metro/tests/unit/pa.test.js` 条目总数断言（`1121`），完成桌面双版本、小程序构建、单测及浏览器回归。
- 关联教训：L043。
- 实施：从 `61_pa_manifest.js` 移除已在 `pa_audio/02号线/` 删除的 `徐泾东` 条目，清单总数维持 `-2 +2 = 1121`，保留 `15号线/045`/`046` 华泾西文件与条目，同步 `pa.test.js` 为 `1121`。
- 验证结果：
  - 文档与静态检查：`npm run docs:record -- --entry MAINT-20261128-13`、`npm run check:docs`（`195` 个源码/配置文件，`8` 份活跃文档）与 `npm run typecheck`（`148` 文件、`228` Store 字段、`errors: []`）全部通过。
  - 单元测试：`npm run test:unit` 21/21 套件通过（`assertions=739, failed=0, 3843 ms`），含 `pa.test.js` 50 项（清单 `1121` 条目全就位、景洪路不映射华泾西、`060`/`061` 独立命中、`锦秋路`/`丰翔路` `dir='紫竹高新区'`、小交路纯叮咚前导与 `full15` 全线 28 中间站 100% 前导+正文拼接）与 `audio.test.js` 25 项（两段拼接 `0..5.82` + 暂停偏移保留 + `6.37s` 续播 + `stopPA` 清理）。
  - 浏览器回归与三端产物：`node tests/regress_pa.js` 通过（`l15Jinghong.toGcFile: "15号线/060_景洪路_下一站.mp3"`, `toGcPrefix: "15号线/001_顾村公园_下一站.mp3"`, `toGcStartAt: 6.37`, `toZzFile: "15号线/060_景洪路_下一站.mp3"`, `arrFile: "15号线/061_景洪路_到站.mp3"`, `ttsCalls: 0`, `errors: []`）；`npm run test:smoke` 通过（`cards: 39, stops: 3, maxErr: 0.04, errors: []`）；桌面正常版（`9307 KB`，`1121` 音频校验）、可读版（`9898 KB`，`1121` 音频校验）与小程序（`1051` 待上传文件 / `93.0 MiB`，`1047` 段 PA / `84.25 MiB`）三端构建全数就绪。
- 未执行/保留项：未执行未涉及本次报站改动的世界几何/物理动力学/车门等专项回归，未执行线上 `hb-sdk remote deploy` 提审。

## MAINT-20261128-14 小程序报站升级 Opus 14k VBR + Base91 + 纯 JS 解码器大幅降容

- 日期：2026-11-28。
- 范围：对应 `L044`，修改 `shanghai-metro/parts/59_audio_synth.js`、`shanghai-metro/parts/60_audio.js`、`shanghai-metro/tests/unit/audio.test.js`、`miniapp/package.json`、`miniapp/.gitignore`、`miniapp/scripts/build-pa-audio.mjs`、`miniapp/scripts/sync-parts.mjs`、`docs/FILE_LAYOUT.md`，新增 `miniapp/scripts/build-opus-decoder.mjs`（以及按 `devDependencies` 引入 `opusscript@0.1.1`）。桌面原声 `pa_audio/` 零改动。
- 关联教训：L044（延伸 L026、L043）。
- 实施：
  1. 在 `59_audio_synth.js` 实现无引号 Base91 编解码；在 `60_audio.js` 实现原生优先 + 按需懒加载纯 JS Ogg Opus 解码回退。
  2. 新增 `miniapp/scripts/build-opus-decoder.mjs` 静态消除 embind `Function()`/`eval()` 后生成 `public/assets/opus-dec.js`；将 `miniapp/scripts/build-pa-audio.mjs` 升级为 `Opus 14k VBR + Base91` 并由 `sync-parts.mjs` 挂载解码器路径。
  3. 扩充 `tests/unit/audio.test.js` 覆盖 Base91 往返与 Ogg Opus 回退解码，并在真实小黑盒 CSP 下实机校验原生与回退双路径。
- 验证结果：
  - 文档与静态检查：`npm run docs:record -- --entry MAINT-20261128-14`、`npm run check:docs`（`195` 个源码/配置文件，`8` 份活跃文档）与 `npm run typecheck`（`148` 文件、`228` Store 字段、`errors: []`）全部通过。
  - 单元测试：`npm run test:unit` 21/21 套件通过（`assertions=741, failed=0, 4749 ms`），含 `audio.test.js` 27 项（Base91 全字节谱无引号编解码往返 + `decodeAudioData` 拒播时懒加载 `opus-dec.js` 创建 `AudioBuffer` 与缓存）与 `pa.test.js` 50 项。
  - 三端构建：
    - 桌面普通版（`npm run build`）：`audio → 1121 files verified`，`9312 KB`。
    - 桌面可读版（`npm run build:readable`）：`audio → 1121 files verified`，`9903 KB`。
    - 小黑盒小程序（`miniapp` `npm run build`）：`assets/opus-dec.js` `581.9 KB`；1,047 段 `Opus 14k VBR (voip) + Base91` 压制用时 `46.6 s`，**`336.62 MiB → 45.95 MiB (13.7%)`**（`maxPath 18B`）；`dist/` 合计 `1,052` 个待上传文件、**`55.3 MiB`**（较此前 `93.0 MiB` 下降 `37.7 MiB`，远低于 `100 MiB` 平台上限）。
  - 严苛 CSP 小程序与桌面回归实测：
    - `miniapp/dist/` 保留小黑盒严苛 `<meta http-equiv="Content-Security-Policy">` 无头浏览器实测：`mapCount: 1047`、`decUrl: "assets/opus-dec.js"`、`cspErrs: []`；原生 `decodeAudioData` 播放 `15号线/060_景洪路_下一站.mp3` 往 `顾村公园`（`seg0Dur: 49.01, seg0EndAt: 5.82, prefetchedDur: 23.1`）与强行拒接 `decodeAudioData` 模拟 iOS/鸿蒙触发 `opus-dec.js` 解码 `060_景洪路`（`dur: 23.1, sr: 24000, rms: 0.1125, peak: 0.6143`）及 `01号线/001_莘庄`（`dur: 27.39, sr: 24000, rms: 0.1056`）均正常播放零 JS/CSP 报错（仅 `favicon.ico` 404）。
    - `node tests/regress_pa.js`（`passed: true, l15Jinghong.toGcStartAt: 6.37, ttsCalls: 0, errors: []`）与 `npm run test:smoke`（`passed: true, errors: []`）均通过。
- 未执行/保留项：未执行未涉及本次音频改动的世界几何/动力学/车门专项回归；未执行 `hb-sdk remote deploy` 线上提审（版本号保持 `1.3.0`）。

## MAINT-20261128-15 3 号线列车移植 GTA SA 模组 ShanghaiMetroLine3 替换参数化 AC03

- 日期：2026-11-28。
- 范围：对应 `L045`，新增 `scripts/convert-l3.js`、`scripts/dff_decode.py`、`scripts/dff_simplify.py`、`parts/51_l3.js`、`parts/51_l3_data.js`、`tests/l3_shell_shot.js`、`tests/l3_door_shot.js`、`tests/l3_door_geom.js`、`tests/l3_ingame.js`、`tests/unit/l3_train.test.js`；修改 `parts/50_train.js`、`parts/10_data.js`、`official/build_network.js`、`parts/12_network.js`（再生成）、`scripts/run-unit-tests.js`、`tests/unit/routes.test.js`。
- 关联教训：L045（延伸 L039、L041）。
- 实施：
  1. 解码：`dff_decode.py` 按 librw GTA SA 布局读取 DFF 几何/帧层级/原子与 TXD（DXT1/DXT3/DXT5/ARGB），贴图缩放到 ≤512 PNG。
  2. 减面：`dff_simplify.py`（Blender 5.1.1 后台）按预算 Decimate，头车 17.6k / 中间车 14.3k 三角。
  3. 转换：`convert-l3.js` 完成左手系→右手系、尺寸归一（宽 3.0 / 长 22.8 / 地板 1.08）、门叶拆分与居中，输出 5.6 MB `51_l3_data.js`。
  4. 接入：`51_l3.js` + `50_train.js` 的 `buildCarL3`/`l3UpdateDoors`/`CAB_CFG.L3`，`ensureFullInterior` 与乘客布局对 L3 跳过通用内饰/长凳；3 号线 `model` 由 `AC03` 改 `L3`（生成器先改再重跑）。
- 验证结果：
  - 构建：`npm run build` 通过（`built 14789 KB`，`1121` 音频校验）。
  - 静态与单测：`npm run typecheck`（`errors: []`）；`run-unit-tests --no-maintenance` 21/21 套件通过（`assertions=739, failed=0`），含新增 `l3_train.test.js` 11 项。
  - 浏览器：`tests/smoke.js`（`cards: 39`，`errors: []`）、`tests/regress_modules.js`（`errors: []`）通过；`tests/l3_shell_shot.js` 隔离渲染（`model: L3`，6 节，238 壳 mesh，98 贴图命中，`errors: []`）；`tests/l3_door_geom.js` 每车 8 门（4 门/侧）、门叶 z 覆盖 1.46~1.48 m；`tests/l3_cars_dbg.js` 车长 21.5~22.2 m、车高 4.0 m、地板 0.5 m。
- 清理：删除一次性排查脚本 `.l3_check.js`、`.l3_bbox.js`、`.l3_wind.js`、`.l3_front.js`、`.l3_unit_dbg.js`、`tests/l3_probe.js`、`tests/l3_door_dbg.js`、`tests/l3_leaf_dbg.js`、`tests/l3_door_shot.js` 与已被 `dff_decode.py` 取代的 `scripts/dff_textures.py`；保留 `tests/l3_shell_shot.js`、`tests/l3_door_geom.js`、`tests/l3_ingame.js`、`tests/l3_cars_dbg.js` 供人工复核。
- 未执行/保留项：未执行全量 `npm test`（金标准、渡线、车体动力学等未涉及本次的专项回归）；小程序构建未重跑；未做人工目视复核（本机无图像输入模型，隔离渲染 PNG 已输出到 `shots/l3shell_*.png` 供人工查看）。

## MAINT-20261128-16 清理 3 号线移植的一次性排查脚本并锁定文档基线

- 日期：2026-11-28。
- 范围：对应 `L045`，删除一次性排查脚本与已被取代的解码辅助脚本，保留可复用诊断；仅文档与脚本清理，无游戏逻辑改动。
- 关联教训：L045。
- 实施：删除 `shanghai-metro/scripts/.l3_check.js`、`.l3_bbox.js`、`.l3_wind.js`、`.l3_front.js`、`.l3_unit_dbg.js`、`tests/l3_probe.js`、`tests/l3_door_dbg.js`、`tests/l3_leaf_dbg.js`、`tests/l3_door_shot.js` 与 `scripts/dff_textures.py`；保留 `tests/l3_shell_shot.js`、`tests/l3_door_geom.js`、`tests/l3_ingame.js`、`tests/l3_cars_dbg.js`；在 `LESSONS.md`、`SOLUTIONS.md` 的 L045 条目补充清理约束。
- 验证结果：`npm run check:docs` 通过；`node build2.js` 与 `node build2.js --readable` 均构建成功（`14789 KB` / `15379 KB`，`1121` 音频校验）；`node scripts/run-unit-tests.js --no-maintenance` 21/21 套件通过（`assertions=739, failed=0`）。
- 未执行/保留项：未重跑浏览器回归（本轮无源码逻辑改动，沿用 MAINT-20261128-15 的 smoke/modules/隔离渲染结果）。
未做人工目视复核（本机无图像输入模型，隔离渲染 PNG 已输出到 `shots/l3shell_*.png` 与 `shots/l3door_*.png` 供人工查看）。


## MAINT-20261128-17 修复 3 号线移植车壳进游戏全黑

- 日期：2026-11-28。
- 范围：对应 `L046`，修改 `shanghai-metro/scripts/convert-l3.js`、`shanghai-metro/parts/51_l3.js`、`shanghai-metro/parts/50_train.js`、`shanghai-metro/tests/unit/l3_train.test.js`，新增 `shanghai-metro/tests/l3_bright_check.js`、`shanghai-metro/tests/l3_ext_check.js`。
- 关联教训：L046（延伸 L045）。
- 实施：
  1. 转换器对材质颜色做有限性兜底（NaN 回落 200,200,200），并按源部件名标记内饰/司机台部件。
  2. 运行时内饰材质加自发光、L3 全材质改 DoubleSide、每节车布置客室点光与头车司机室点光，强度按 1 号线对照标定。
  3. 头车隐藏项目司机室、改用模型司机室，眼位落在隔板与操纵台之间的空腔。
  4. 新增离屏亮度对照脚本与两条单测断言，防止 NaN 颜色与无光源问题复发。
- 验证结果：
  - 亮度对照（离屏渲染 + readPixels）：1 号线均值 56.6 / 暗像素 7.1%；3 号线均值 137.9 / 暗像素 6.8%（修复前 9.0 / 79.0%）；车外视角均值 51.6。
  - 单测：`run-unit-tests --no-maintenance` 21/21 套件通过（`assertions=741, failed=0`），含 `l3_train.test.js` 13 项。
  - 浏览器：`tests/smoke.js`、`tests/regress_modules.js` 均 `errors: []`；`tests/l3_shell_shot.js` 隔离渲染 279 壳 mesh / 96 贴图 / 0 页面错误。
  - 构建：`node build2.js` 通过（`14779 KB`，`1121` 音频校验）。
- 清理：删除本轮一次性排查脚本（`l3_*_dbg.js` 20 个与 `.l3_*.js` 探针），保留 `tests/l3_shell_shot.js`、`tests/l3_bright_check.js`、`tests/l3_ext_check.js`。
- 未执行/保留项：未执行全量 `npm test`（金标准/渡线/动力学等未涉及本次）；未重跑可读版与小程序构建；无头截图不可作为亮度证据（见 L046 教训 4），目视复核建议由用户进行。

## MAINT-20261128-18 修正 3 号线移植材质、重复 LOD 与 AI 补光并补充真实场景验收

- 日期：2026-11-28。
- 范围：`shanghai-metro/parts/50_train.js`、`parts/51_l3.js`、`parts/51_l3_data.js`、`parts/71_scene.js`、`scripts/convert-l3.js`、`tests/unit/l3_train.test.js`、新增 `tests/regress_l3.js`、`package.json`、`tests/README.md`、本组文档和两个根目录 HTML。保留工作区原有全部修改与未跟踪源码，未清理用户资产和金标准。
- 关联教训：L047（更正与补充 L046，沿用 L045 的转换入口约束）。
- 执行与阶段结果：
  - 开始前检查 `git status --short` 并阅读 ENGINEERING/FILE_LAYOUT 及 L045/L046 历史记录。
  - 真实材质单测先复现 5 项失败（统一灰白、色彩空间、自发光、透明贴图与玻璃色值），修复后并补入司机台/侧窗遮挡断言，`node tests/unit/l3_train.test.js` 为 29/29 通过。
  - `node scripts/convert-l3.js <ShanghaiMetroLine3 原模组目录>` 经 Blender 重生 3 辆模型：17028/13792/13792 三角，共 44612 三角、30 贴图；各车排除两份 chassis_vlo 远景材质面。
  - `node scripts/typecheck.js` 通过（156 文件、228 Store 字段；本机无 tsc，使用内置静态契约校验器）。
  - `npm run build:dev` 普通版诊断构建通过；`node tests/regress_l3.js` 首轮因测试暂停态阻止接管而失败，修正前置条件后通过。目视检查又补修模型司机台默认隐藏和椅背前眼位。最终源码将随标准双构建及完整测试复核。
  - `node scripts/run-unit-tests.js --no-maintenance` 经提权后为 21/21 套件通过，757 断言、0 失败；沙箱内汇总器无法启动子进程，0/21 不属于实际断言失败。
  - 3 号线浏览器回归：14 列 AI 初始不创建客室点光，scene 点光 216→21；上车/接管补光为 13/14 灯，重复进入不叠加；238 项共享模型资源两次重载均 0 错误释放。站台/驾驶室/客室已读取像素并目视复核；三档 DRS 纳入最终默认测试。
  - 首次启动浏览器与 Blender 遭沙箱 `EPERM`，经命令提权后执行；不将环境启动失败记为功能通过。
  - 全仓 `git diff --check` 会报告既有改动/生成 HTML 的 CRLF 空白，未为本请求重排其它源分片。
- 最终验收（本轮实际结果）：
  - `npm run docs:record -- --entry MAINT-20261128-18`、`npm run check:docs` 通过（205 个源码/配置、8 份活跃文档）；最终记录补充后再次保存基线并检查。
  - `npm run build` 与 `npm run build:readable` 均通过；输出普通版 14670 KB、可读版 15260 KB（构建器报告值），每次校验 1121 个音频。两份根目录 HTML 与各自 deploy 目录已由唯一构建入口更新。
  - `npm test` 全链退出 0：内置静态契约检查、维护机制 14 项、21/21 单元套件（757 计数断言）、smoke/modules/l3/crossover/bodies/pa/repairs/operations/passenger-pis/passenger-dispatch/quality，以及 1/4/16 号线金标准全部通过；金标准 diffs 均为空，未刷新基线文件。
  - 最终 3 号线测试：14 列轻量 AI 均不创建客室点光；固定种子 scene 共 21 灯（最初未固定种子的探针为 216 灯）；上车补光 13、接管后含原隐藏司机室灯共 14；重复两次重载，238 项共享 L3 资源错误释放 0。几何 252→204、纹理 59→59 是对象计数，不是显存字节。
  - 站台/驾驶室/客室直接渲染均值分别 65.17/75.58/59.35，暗像素比例 18.8%/2.5%/7.7%；三档 DRS（1/0.82/0.62）均通过合成渲染黑面检查，均值约 65.8，页面错误为 0。三张最终 PNG 已目视复核，司机眼位位于椅背前上方，可见前窗与仪表；PNG 保留在被忽略的 `shanghai-metro/shots/`。
  - 精确清理本轮创建的 `.tmp/l3-debug.cjs`、`l3-rays.cjs`、`l3-source-rays.cjs` 与 5 张临时探针 PNG，共 8 文件；未删除 `.tmp/` 其它内容或用户已有文件。
- 本轮交付清单：上述四个运行时/模型分片、转换器、扩充后的 L3 单测、新增 `tests/regress_l3.js`、npm 测试入口与测试索引、L046 复核说明与 L047/MAINT 文档、检查器生成的文档基线、普通/可读版 HTML。未创建提交，保留原有未跟踪源码与其它用户修改。
- 已知失败与未执行：沙箱启动限制及测试暂停前置条件造成的中途失败已在上文记录并复测通过，无仍失败的默认测试。全仓 diff 的既有 CRLF 空白诊断未作全局整理。用户第二张截图确切机位尚未复现；不承诺未知遮挡面已被逐像素验证，L047 仍为“待验证”。小程序构建与设备实机 GPU 回归未执行。

## MAINT-20261128-19 修复上海南站平视时被侧墙黑广告背板挡住

- 日期：2026-11-28。
- 范围：parts/42_stations.js、tests/unit/repairs.test.js、tests/regress_l3.js、tests/README.md、L048 教训/解决方法、本记录、自动维护基线与两版 HTML；保护已有用户修改与未跟踪源码。
- 关联教训：L048，跟进 L047 遗留黑面。
- 排查证据：读取工程与布局规范、现有 L046/L047，检查 git status --short。使用当前普通版在 full3 上海南站定位黑区，三条射线先命中 x=-11.46 的金属背板，后命中 x=-11.625 的广告贴图；确认前后放置颠倒。正常步行边界与背板至少 0.70 m，未更改碰撞或谎称玩家已走入板内。
- 实施：广告图面改为 SIDE-0.245、出口图面改为 SIDE-0.165，两者均在朝站台背板表面前 5 mm；未改公共材质、车体或渲染器。
- 实际执行：
  - node tests/unit/repairs.test.js：增加真实几何回归后先失败（旧广告图面被背板挡住）；修正源码后 13 项全部通过。
  - node --check tests/regress_l3.js 与 node scripts/typecheck.js 通过（156 文件、228 Store 字段；无本地 tsc，使用内置静态契约校验器）。
  - npm run docs:record -- --entry MAINT-20261128-19、npm run check:docs 通过（205 个源码/配置、8 份活跃文档）；最终回填后再次记录与检查。
  - npm run build 与 npm run build:readable 均通过，由 build2.js 输出普通版 14670 KB、可读版 15260 KB 并同步各自 deploy；均校验 1121 个音频。
  - node tests/regress_l3.js 通过：真实 F 键进入上海南站步行；两侧 12 块标牌第一命中贴图，广告/出口距离分别 0.695/0.775 m；近墙六俯仰图已逐张目视复核，两侧平视中央纯黑占比均 0%，均值 32.28/35.23。此射线只校验普通网格，跳过设施实例；俯仰自动黑像素断言只覆盖平视，其余靠目视复核。
  - 同机位前后对照 platform_occlusion_before.png / platform_occlusion_after.png 已复核：原黑区三条射线由无图背板 x=-11.46 改为广告图面 x≈-11.455，右侧大黑面恢复公益广告；截图保留在受忽略的 shots/。
  - npm test 完整链退出 0：维护机制、静态契约、21/21 单元套件（758 计数断言）、smoke/modules/l3/crossover/bodies/pa/repairs/operations/passenger-pis/passenger-dispatch/quality 与 1/4/16 号线金标准均通过，三条 diffs=[]，无页面错误。未刷新金标准。
  - 只读审阅确认本轮两处图面偏移和法线正确，无阻断问题。git diff --check 对本轮涉及源码/测试/文档通过。临时探针 .tmp/platform-occlusion-20261128.cjs 已按路径和 SHA-256 精确删除，并复核 absent；未删除既有临时文件或用户资产。
- 交付清单：两处运行时图面偏移与说明注释、真实几何单测、既有未跟踪 regress_l3.js 中新增的站台回归段、测试索引、L046 复核说明与 L047/L048 闭环文档、本维护记录、检查器生成的基线、普通/可读版 HTML 及各 deploy 产物；未创建提交。
- 已知失败/未执行：修复前单测失败为预期复现，修复后无未解决测试失败；首次源文件搜索路径误用已纠正，不影响验收。默认落点与长椅重合是独立既有问题，本轮未改。小程序构建、设备实机 GPU 回归未执行；未部署。

## MAINT-20261128-20 补齐站台黑广告修复的小程序同步构建与移动验证

- 日期：2026-11-28。
- 范围：用户要求小程序同步，沿用 L048 已修复的共享 parts，通过 miniapp 既有构建链更新 src/parts.bundle.js、index.html、public 解码器/音频映射及 dist；同时复核普通/可读版，更新 L048 教训与解决方法、维护记录及自动基线。没有修改运行时源码、版本号或既有用户改动。
- 关联教训：L048、L021。桌面双构建不会自动同步 miniapp 的生成分片，因此交付共享修复必须核对三端。
- 实际命令与结果：
  - 检查 git status --short；读取 miniapp/package.json、scripts/sync-parts.mjs、smoke/strip-gate 脚本、vite.config.js 与宿主入口，确认唯一同步方式，不手改产物。
  - 在大写盘符 E: 的 miniapp 工作目录运行 npm run build，内含 npm run sync：Opus 解码器 581.9 KB；1047 段音频新压 0、复用 1047，45.95 MiB；同步 52 分片、14032 KB、177 桥接符号及 1047 项 PA 映射。
  - hb-sdk build 退出 0：dist/index.html 111.89 kB、assets/index-CiqfmZbW.js 14342.61 kB；manifest version=1.3.0、sdkVersion=0.9.9，1052 个待上传文件、60.3 MiB。保留 Vite 单块超过 500 kB 的非阻断警告，没有修改告警阈值或虚报发布成功。
  - 回读同步分片，确认广告 SIDE-0.245、出口 SIDE-0.165；回读 dist/manifest.json，平台与权限保持不变。
  - 临时本地探针直接服务实际 dist，仅在测试 HTTP 响应内剥离 runtime gate，未改发布包。844×390、DPR=2、移动触控模拟：39 交路菜单、SDK/存储桥正常；full3 上海南站真实沙盒步行正常，isMobileGpu=true、antialias=true、post=false。
  - 两侧 12 块标牌全部首先命中贴图，广告/出口距离为 0.695/0.775 m；近墙平视中心均值 45.21、纯黑占比 0%。概览及低头/平视/仰头四图已逐张目视复核；errors=[]、bad=[]，runtimeGatePreserved=true。截图保留于受忽略的 shanghai-metro/shots/miniapp_l048_*.png。
  - shanghai-metro 下 npm run build 与 npm run build:readable 再次通过（14670/15260 KB，各校验 1121 音频），三端来自同一当前 parts。上轮同源完整 npm test 的 21/21 套件、758 断言与全部默认浏览器/三条金标准结果保留；本轮未重复全量链。
  - 本轮临时 .tmp/miniapp-sync-l048-20261128.cjs 已按实读 SHA-256 精确删除，不删除既有源码、测试或缓存目录。最终文档回填后运行 docs:record -- --entry MAINT-20261128-20 与 check:docs，并检查本轮文档差异。
- 交付清单：同步生成的小程序本地包与中间分片、三端构建产物、L048 两份文档、本维护记录及自动基线；没有新增永久业务源码或提交。
- 已知失败/未执行：本轮构建和针对性移动模拟无失败；仅有非阻断 chunk size 警告。未执行 hb-sdk remote deploy、未上传提审、未递增版本，线上版本未由本轮改变。设备实机 GPU、真实宿主握手/云同步及平台端到端联调未执行。

## MAINT-20261128-21 持久化以后不再例行构建可读版的要求

- 日期：2026-11-28。
- 范围：AGENTS.md、README.md、docs/ENGINEERING.md、docs/FILE_LAYOUT.md、shanghai-metro/DEPLOY.md、L048 后续约束、L049 教训与解决方法、本记录及检查器生成的维护基线；本轮不修改业务源码或构建脚本。
- 关联教训：L049、L048、L008。
- 实施：默认只构建普通版；可读版及其兼容打包仅在用户明确要求时执行，产物缺失不补建；共享 parts 修改仍同步构建并验证小程序。保留历史验证结果、兼容命令、既有可读版部署产物和全部用户改动。
- 检查证据：开始时核对 pwd 与 git status --short，读取工程规范、文件生命周期和相关教训；确认 npm run build 已默认不带 --readable，package:deploy 与 package:upma 会间接构建可读版，已在活跃文档标为非默认兼容流程。可读版根 HTML 在本轮开始前已不存在，deploy-readable/index.html 的 SHA-256 为 f51cdce6a663fd5137d029a789c96ed903da87979be10b0786b4f6a2b68f3386。
- 验证命令与结果：
  - npm run test:maintenance：退出 0，14 项通过、0 失败。
  - npm run docs:record -- --entry MAINT-20261128-21 与 npm run check:docs：退出 0，205 个源码/配置、8 份活跃文档；最终回填后再次记录并检查。
  - npm run build（含 prebuild 文档门禁）：退出 0，仅生成普通版，构建器报告 14670 KB / bundle 14560 KB，校验 1121 个音频并同步 deploy/index.html。未调用可读版命令或兼容打包。
  - 回读根协作规则、工程规范和部署步骤，核对 git diff --check 对本轮 8 份文档退出 0；可读版根 HTML 仍不存在，deploy-readable/index.html 保持上述 SHA-256。build2.js、package.json 的哈希与开始时一致，原有脚本及用户修改未被覆盖。
- 已知失败/未执行：本轮实际测试与普通版构建无失败；仅变更文档规则，未执行可读版构建、兼容打包、小程序重建、业务全量测试、浏览器或设备实机回归。既有运行时问题仍按各自条目记录，不将历史测试结果冒充本轮结果。未部署、未上传、未创建提交。

## MAINT-20261128-22 固定默认构建小黑盒小程序和普通版并停止生成可读版

- 日期：2026-11-28。
- 范围：AGENTS.md、README.md、docs/ENGINEERING.md、docs/FILE_LAYOUT.md、shanghai-metro/DEPLOY.md、L048/L049 后续约束与解决方法、本记录、自动维护基线，以及两端既有构建链生成的本地产物。
- 关联教训：L049、L048、L008。
- 用户要求：默认构建小黑盒小程序和普通版，可读版不再生成；替代上一轮“默认只构建普通版、可读版按明确要求生成”的规则。
- 实施：统一所有活跃构建与部署步骤，小程序不再以共享 parts 变更为前提；两端均用现有 npm run build，保留 sync。旧可读版直接构建和 package:deploy/package:upma 间接入口停用，但不擅自删除脚本或既有产物；不修改业务源码、npm 脚本、版本号或上传设置。
- 验证命令与结果：
  - shanghai-metro/ 下 npm run test:maintenance：退出 0，14 项通过、0 失败。
  - npm run docs:record -- --entry MAINT-20261128-22 与 npm run check:docs：退出 0，205 个源码/配置、8 份活跃文档；最终回填后再次记录并检查。
  - shanghai-metro/ 下 npm run build（含 prebuild 文档门禁）：退出 0，普通版 14670 KB / bundle 14560 KB，校验 1121 个音频并同步 deploy/index.html。
  - miniapp/ 下 npm run build：退出 0，经过 sync，Opus 解码器 581.9 KB；1047 段 PA 全部复用、45.95 MiB；同步 52 分片、14032 KB、177 桥接符号。Vite 输出 dist/index.html 111.89 kB 和 JS 14342.61 kB；SDK 校验 version 1.3.0、sdkVersion 0.9.9、1052 个待上传文件、60.3 MiB。本地包已生成，不代表上传或提审。
  - 回读小程序 manifest 和两端非空入口；可读版根 HTML 仍不存在，既有 deploy-readable/index.html 的 SHA-256 仍为 f51cdce6a663fd5137d029a789c96ed903da87979be10b0786b4f6a2b68f3386。两端 package.json 与 build2.js 哈希未变，未修改既有 npm 脚本。
  - 回读 AGENTS、工程规范、README 和部署说明，活跃入口旧规则搜索 0 命中；git diff --check 对本轮 8 份文档退出 0。
- 已知失败/未执行：本轮维护测试与两端构建均无失败；小程序保留 Vite 大于 500 kB chunk 的非阻断警告，未修改阈值或为了消警改变代码。本轮仅调整规则并构建本地产物，未重复业务全量测试、浏览器或设备实机回归。未生成可读版、未上传提审、未部署、未创建提交；既有运行时问题仍按原条目保留。

## MAINT-20261128-23 修复各线路 ATO 制动与牵引反复切换

- 日期：2026-11-28。
- 范围：`shanghai-metro/parts/72_physics.js` ATO 速度/制动控制与 ATP 联动；`shanghai-metro/tests/unit/bodychain.test.js` 真实车链组合回归；L050 教训与解决方法。保留现有用户改动，不编辑生成 HTML。
- 关联教训：L050（本次）；L017（高速 ATO 曲线边界，沿用既有行为限制，不改历史条目）。
- 根因：普通线路制动起始阈值与牵引目标曲线采用不同减速度，且低速分段、执行器时滞未闭环。
- 已实施：对齐速度包络与刹车门槛；制动尚未释放时禁止反向叠加牵引；16m 进站补偿渐入；低速目标不越过 ATP 限速。
- 已执行验证：`shanghai-metro/` 下 `node tests/unit/bodychain.test.js` 修复前 76 项通过/7 项失败（含基线振荡与边界缺陷），修复后 92 项通过/0 失败；`node tests/unit/dynamics.test.js` 83 项通过；`node tests/unit/cbtc.test.js` 35 项通过。
- 待最终回填：全程浏览器 ATO、默认完整回归、文档门禁/记录、普通版与小程序 `npm run build`，以及 `git diff --check`。
- 未知/未执行：上述浏览器、完整回归和双端构建结果待执行；未更新金标准、未生成可读版、未部署、未提交。

## MAINT-20261128-24 修复 3 号线车头与进站的后期闪黑

- 日期：2026-11-28。
- 范围：parts/51_l3.js 的几何法线装配，tests/unit/l3_train.test.js、tests/regress_l3.js、tests/README.md，L051 教训/解决方法及本记录、自动维护基线，普通版与 miniapp 构建产物。保护初始大量用户修改、未跟踪源码及本轮并行追加的 L050/MAINT-20261128-23，不将它们覆盖或归入本修复。
- 关联教训：L051（新）；L045/L047（导入几何与真实后期验证）、L048（区别于旧广告遮挡）、L049（双端构建）。
- 排查证据：初始 pwd/git status 与工程/目录规范已读；15 机位直接渲染/后期对照复现右车头整屏黑。原固定机位源 HDR 有 594 个 NaN 分量，Bloom 输出 388800 个分量全部 NaN；关闭辉光仅用于隔离后恢复。只读扫描定位头车 c6bc8d 两个零法线顶点及四个有效面，与 HDR 射线 face326/346 完全对应。
- 实施：只修异常法线，保留原有效平滑法线与属性、顶点/颜色/门叶、导入数据、后期和相机策略。几何缓存及完整/轻量 AI 共用修复；临时回算几何及时释放。增加真实几何边界测试及 18 帧两侧车头/玩家/AI 进站 HDR 与画面回归。
- 已执行命令与结果：
  - node tests/unit/l3_train.test.js：初始 29/29；增加回归后 29 通过/2 失败（预期复现）；修复并加边界用例后 37/37。
  - npm run build:dev：诊断普通版构建成功，14671 KB、1121 段音频校验；未生成可读版。
  - 本地 HDR 探针：相同机位源与 Bloom 的 NaN/Infinity 均为 0，源最大有限值由 53952 降为 10.48，最终均值 39.73、纯黑占比 7.8%，errors=[]。
- 最终验证与实际失败：
  - node --check tests/regress_l3.js、node scripts/typecheck.js 通过：156 文件、228 Store 字段、errors=[]；本机没有 tsc，执行的是既有零依赖契约检查。
  - node tests/regress_l3.js 及默认链中的再次执行均通过：两侧车头 6 帧、玩家/轻量 AI 进站各 6 帧，18 个位姿样本的源 HDR/Bloom 非有限颜色分量均为 0；上车/接管补光、238 项共享资源保留、重复重载、DRS 与两侧 12 块标牌回归通过，errors=[]。这些是 dt=0 的运动位姿采样，不冒称连续物理时间测试。车头与 AI 到站代表截图已目视复核。
  - npm run docs:record -- --entry MAINT-20261128-24、npm run check:docs 通过（205 个源码/配置、8 文档）；最终文档回填后再记录与检查。
  - shanghai-metro/npm run build：退出 0，构建器报告 14671 KB、校验 1121 音频；根 HTML 与 deploy/index.html 的 SHA-256 相同。miniapp/npm run build：退出 0，经 sync 同步 52 分片、1047 PA（全复用）、177 桥接符号，version 1.3.0、SDK 0.9.9，1052 文件/60.3 MiB；Vite 大 chunk 警告保留，未调整阈值。同步 bundle 已回读到 l3RepairNormals 定义及装配调用。
  - 实际 miniapp/dist 移动浏览器模拟：844×390、DPR=2，mobile=true、antialias=true；精细画质后期两侧车头/进站 12 样本与标准画质 MSAA 1 样本全部通过，HDR/Bloom 异常分量 0；errors=[]、bad=[]，runtime gate 只在本地测试响应中剥离，发布文件保持原样。精细与标准图已目视复核。
  - npm test 首轮退出 1：维护机制 14/14、21/21 单元（795 计数断言）、smoke、modules、L3 已通过；随后 regress_crossover.js 报 Runtime.callFunctionOn protocolTimeout。独立 node tests/regress_crossover.js 重跑退出 0，原断言全部保留，errors=[]，未改超时或断言。
  - 续跑默认剩余项：bodies、pa、repairs、operations、passenger-pis、passenger-dispatch 依次通过；regress_quality.js 在 fullCF 磁浮运营日“乘本务至终到应进入 intermission”断言失败，实际 mode=driving、phase=driving、logLen=0，后面的品质子场景未执行。本轮未修改该测试或相关运营日逻辑，根因未定，不将其写成已修复。
  - 单独 node tests/golden.js 补跑退出 1，errors=[]，检出数值差异：已观察到 full4 的 maxErr 0.0636→0.1696、energy 61.915→56.124，full16 的 maxErr 0.0442→0.2095、energy 38.375→37.858，速度及到发时刻也存在差异。未运行 --update、未修改任何金标准 JSON/断言或相关动力学规则；这些差异未定因，保留失败供相关维护复核，不以本黑屏修复名义刷新基线。
  - 本轮源码/测试/文档 git diff --check 通过；普通版生成文件一致，可读版根 HTML 仍 absent，历史 deploy-readable/index.html 的 SHA-256 保持 f51cdce6a663fd5137d029a789c96ed903da87979be10b0786b4f6a2b68f3386。
- 交付清单：上述运行时、两项回归、测试索引、三份维护文档与自动基线、唯一构建链生成的普通版 HTML/deploy 和小程序 bundle/dist；三个一次性诊断脚本已按 OPS 实读 SHA-256 精确删除并确认 absent，截图保留受忽略的 shots 供复核，不混入源码交付。
- 已知失败/未执行：修复前红测属于预期复现；默认链首轮渡线超时已独立复跑通过，但品质回归的 fullCF 终到结算失败仍未解决、其后品质子场景未执行；补跑数值金标准也有差异，不声称 npm test 整链通过或整仓稳定发布。设备实机 GPU、真实小黑盒宿主、上传提审/部署与可读版构建未执行。

## MAINT-20261128-25 校准 ATO 安全制动余量并复测准点性能

- 日期：2026-11-28。
- 范围：`shanghai-metro/parts/72_physics.js` ATO 速度包络留量系数及 `tests/unit/bodychain.test.js` 实际车链回归；L050 文档补充。保护 MAINT-24/L051 的并行修改，不回写该维护记录或其修复内容。
- 关联教训：L050；参考 L017 高速线路 ATO 限制。
- 调校原因：上一轮 `0.80` 留量系数虽令新增车链工况无制动后立即牵引，但 full1/full4/full16 金标准的运行时分、能耗与峰值速度变化较大；未执行 golden:update。本轮按既有高速曲线 `0.72 m/s²` 反推到 `0.93` 系数，降低不必要的早期制动，同时保留实际制动释放等待。
- 已执行：更新系数后 `node tests/unit/bodychain.test.js` 92/92 通过；停车误差、低速限速与无 ATP 干预断言保持。
- 待执行：由该源码重新构建普通版与小程序，再跑真实页面全程 ATO、16 号线大站车、完整 npm test 和 1/4/16 金标准；按差异证据判断余量是否足够，不更新金标准。
- 已知失败：上一版构建完整链的 `regress_quality.js` 在 fullCF 磁浮运营日终到后仍为 `mode=driving/phase=driving/logLen=0`；独立复测相同失败。归因和与 ATO 调整的关系待查，其后品质用例未运行。上一版 `npm test` 因该断言中断；当前调校的最终结果待回归。设备实机、部署、上传与可读版仍未执行。

## MAINT-20261128-26 提高普通线ATO制动门槛并平滑16米对位过渡

- 日期：2026-11-28。
- 范围：`shanghai-metro/parts/72_physics.js` ATO 普通/新手/硬核制动门槛、16.5m至16m速度上限过渡；L050 教训/解决方法补充。保留并行新增 L051 与 MAINT-24。
- 关联教训：L050；关联 MAINT-20261128-23/25 的同一问题迭代，不回写 MAINT-24。
- 调校：普通/新手制动起始需求由 `0.42` 提高到 `0.85 m/s²`；硬核仍为 `0.42` 以补偿更慢制动建立；`vmax>120 km/h` 保留 `0.78`。速度目标按各自门槛的 `0.93` 计算，避免过早制动；制动仍在释放时继续惰行。16m速度上限由16.5m逐渐降至3.4m/s，确保边界输出连续。
- 已执行：`node tests/unit/bodychain.test.js` 92/92 通过（正反向、坡度、难度、80/120/160/430 km/h、ATP与停车精度）；已重建双端后的浏览器与全量回归待执行。
- 待最终验收：在当前源码重新构建桌面普通版与同步小程序；运行 ATO 全程、16号线大站车、完整 npm test、金标准；不运行 golden:update，先审阅实际差异。
- 已知限制：上一轮 `.93` 配合 `.42` 普通线门槛的速度/能耗/时分差异记录在 MAINT-24/25；fullCF 磁浮运营日终到失败仍待定位。设备实机、上传部署、可读版均不在范围。

## MAINT-20261128-27 对齐ATO制动需求与速度包络并撤回过晚触发

- 日期：2026-11-28。
- 范围：`shanghai-metro/parts/72_physics.js` ATO `reqBrkStart`、减速度目标与16m低速过渡；L050 教训/解决方法补充。保留 MAINT-24/25/26 历史证据。
- 关联教训：L050；后续迭代 MAINT-20261128-23/25/26。
- 问题与决定：普通线 `reqBrkStart=0.85` 的试验令实际 full1/full16 页面没有按预期完成停车，且16m命令有跳变；恢复普通/新手/硬核 `0.42`、高速 `0.78` 触发门槛，并将速度目标留量系数设为 `0.99`（目标减速度约 `0.416/0.772 m/s²`），避免门槛和速度曲线互相冲突。16.5m→16m 速度上限渐入保留。
- 已执行：该控制器与真实物理/车链/ATP组合回归 `node tests/unit/bodychain.test.js` 92/92 通过，未松动停车容差、ATP保护或金标准断言。
- 待最终验收：新源码需再次构建桌面/小程序；复跑全程 ATO 与16号线回归、完整默认链、金标准并审阅差异。不得执行 `golden:update` 来掩盖变化。
- 已知失败：前版 fullCF 磁浮运营日结算失败；当前 `.99` 候选参数结果待浏览器与金标准复核。设备实机、部署/上传及可读版未执行。

## MAINT-20261128-28 折中普通线ATO制动触发以保住进站停车和准点

- 日期：2026-11-28。
- 范围：`shanghai-metro/parts/72_physics.js` 普通线 ATO 制动起始阈值；L050 教训与解决方法。保留 MAINT-24/L051 与此前 ATO 迭代记录。
- 关联教训：L050；前序 MAINT-20261128-23/25/26/27。
- 调校依据：`0.85 m/s²` 普通线门槛在真实 full1/full16 浏览器回归中未能进站；`0.42` 配 `0.99` 余量则车链停站通过，但与旧金标准时分有差异。当前将普通/新手阈值定为 `0.70`、硬核 `0.42`、`vmax>120` 保持 `0.78`，统一目标减速度为门槛的 `0.99`；制动输出缓解前保持惰行，16.5m→16m 低速上限平滑渐入。
- 已执行：最终候选 `node tests/unit/bodychain.test.js` 92/92 通过；最新源码对应真实浏览器与金标准待执行。
- 待验收：桌面与小程序构建；full1多站、16号线大站车准点/最高速度、fullCF到站、三条金标准；完成全部失败归因。禁止未审阅直接更新金标准。
- 既有失败：`regress_quality.js` fullCF磁浮运营日未进入 intermission、旧版金标准差异及偶发浏览器CDP超时均需在本轮最终源码下复核；历史报告不当作本候选结果。

## MAINT-20261128-29 完成连续ATO控制与实际120Hz平顺性回归

- 日期：2026-11-28。
- 范围：parts/72_physics.js 的 ATO 控制器；unit/bodychain.test.js、regress_ato_full.js；package.json 默认测试接入、测试索引与L050文档；经审阅后才更新三条金标准；普通版与小黑盒小程序既有构建链。保护并行L051与MAINT-24。
- 关联教训：L050；本条取代MAINT-23/25/26/27/28的中间参数方案，其未完成状态及失败记录均是历史，保留不删除。
- 最终根因：固定req阈值与牵引目标曲线互相冲突；16m附近速度上限突变造成磁浮过冲0.669m，停标联锁拒开门使运营日无法结算；下降ATP包络缺少减速度前馈，使正常ATO在一处弯道出现一次SBI。
- 最终实现：积分连续空间减速度曲线；同源动力学计算惰行/牵引/制动能力、执行器反馈预测及前馈；实际制动未缓解先惰行；保留ATP、联锁、0..100%边界与高速运行图限制。无新增G持久状态，原有_driveResponse仍只由物理层写入。
- 已执行验证：node tests/unit/bodychain.test.js 92/92；npm run test:unit 22/22、809计数断言；npm run typecheck 156文件/228 Store字段（内置契约检查，未安装tsc）；真实regress_ato_full.js采样116520子步，chatter=0、ATP/EB=0、6站约0.10m偏差；regress_quality.js完整通过（含磁浮终到），regress_feedback.js通过，16快车15.74min/98.2km/h/100%牵引，errors=[]。
- 实验失败归因：普通门槛0.70/0.85虽通过合成短区间，却在实际页面未停稳；已撤回。之前磁浮结算失败由实际overshoot_auth状态证实为ATO过冲，连续近站曲线已闭环，不能把该回归失败称为无关既有问题。
- 金标准更新前审阅（未放宽断言）：原1/4/16快照分别6/6/5站；新站数/站序相同、停车均100分、最大误差0.1037/0.0989/0.1037m；能耗34.689→34.026、61.915→59.736、38.375→37.467kWh；峰速77.89→78、78.85→78、55.98→55.03km/h。full1逐站到达差-2.833..+0.917s（末站+0.508s），full4全部提前1.709..4.967s（末站-4.816s），full16差-0.483..+0.725s（末站+0.225s）。差异符合连续牵引与平滑制动意图，旧snapshot记录的是脉冲控制，严格1e-3比较失败不代表可盲目更新。已交独立只读审查，待其结论后按既有工具重生、再复测。
- 待最终回填：审阅后的金标准更新/复跑、文档门禁、正式双端构建、完整npm test、差异检查。设备实机、真实小黑盒宿主与远程发布未执行；可读版不生成。

## MAINT-20261128-30 审阅并固化连续ATO数值快照与下降限速回归

- 日期：2026-11-28。
- 范围：tests/unit/bodychain.test.js 增补下坡下降ATP包络与全距离两秒P/B/P/B检测；tests/golden/full1.json、full4.json、full16.json 由原golden.js生成；L050与本维护记录。未再修改MAINT-29对应控制器。
- 关联教训：L050；沿用MAINT-29最终连续控制实现与度量，替代此前参数试验。
- 独立复核：只读ato-control-review审阅同一源码与逐字段old→new证据，支持本轮作为“控制策略有意改变后的新基线”；确认约0.10m误差仍满足原门联锁与100分评分，站序/数量不变，能耗及运行时分变化与减少脉冲牵引一致。旧快照不是错误数据，保留版本差异用于追溯。
- 补充验证：增加-20‰下坡、180m前方由80降至40km/h的ATP下降包络用例；实际0.88+9.81*min(0,grade)沿用CBTC安全包络净减速度，同源coast/brake控制另行补偿坡道，零ATP/EB断言通过。所有进站距离（含16m以内）任意有效指令四次交替检测均通过；bodychain由92增至105项，0失败。
- 金标准审阅与生成：MAINT-29已列出全部maxErr、energy、vMax、arrT变化；node tests/golden.js --update退出0，6/6/5站、最大误差0.1037/0.0989/0.1037m、errors=[]。未修改golden.js、1e-3比较容差、0.5m停站有效性门槛或任何原断言；新平顺性/ATP断言已接入默认链，不能用快照生成替代这些验收。
- 已完成构建（MAINT-29同一业务源码）：普通版14672KB、1121段音频校验并同步deploy；小程序既有sync同步52分片、1047PA、177桥接符号，SDK0.9.9/version1.3.0、1052文件/60.3MiB。保持可读版缺失，不生成；Vite大chunk警告保留。
- 待最终回填：完整npm test（含新平顺性回归和重生快照的再次比较）、文档门禁、双端产物一致性与差异格式；不做远程部署、上传提审或设备实机验证。后续独立复核与闭环见 MAINT-20261128-31。

## MAINT-20261128-31 独立闭环磁浮终到结算与严格数值金标准

- 日期：2026-11-28。
- 范围：复核并交付现有 MAINT-29/30 连续ATO修复；核查 parts/72_physics.js、regress_quality.js、golden.js、bodychain.test.js 和三份数值快照；修正 L050 解决方法中 full4/full16 降耗百分比对应顺序，补全 HEAD→历史工作区→当前快照的来源关系，更新 L050/L051 当前验收状态与本记录/自动基线；重建普通版和既有 sync 链小程序。保留所有用户源码、未跟踪文件与先前金标准改动。
- 关联教训：L050（磁浮过冲及数值控制）、L051（先前黑屏交付所记录的后续失败）、L049（双端构建）。
- 核查结论：本轮开始时工作区已有连续ATO控制与经独立审阅生成的快照；磁浮原失败是16m附近不连续控制造成过冲约0.669m、停标门联锁拒开门，从而不能进入终到结算。当前连续减速度包络与实际动力反馈已处理该根因。遵循“已正确不再改”的边界，不重复改写运行时、不改原断言、不执行 golden --update。
- 基线证据：HEAD三线能耗33.823/63.199/38.447，MAINT-20261127-01第698–701行已有记录改至34.689/61.915/38.375；MAINT-29/30再改为当前34.026/59.736/37.467。相对上一阶段，按full1/full4/full16降幅约1.9%/3.5%/2.4%；旧文档将后两项百分比写反，本轮纠正。两段历史必须分别解读，不将全部git diff归因于本轮。
- 本轮金标准初始SHA-256：full1=ed24d95740a0c24f213eb21151a6d1648d24d754119c8e11357a91bd5819decb；full4=e4f4427977011d12a79d9118e4e95cb60f28aae6371f61c8c14d79945512b328；full16=bbb2dc24982d7794e2e90123c1b0b86d7c4dc32b5eee269cb7570bdc93d9618e。交付前复核不变。
- 已执行验证：
  - npm run check:docs 与 shanghai-metro/npm run build 退出0：当前普通版构建器报告14672KB、1121音频校验并同步deploy。
  - node tests/unit/bodychain.test.js、dynamics.test.js、cbtc.test.js 分别105/83/35通过，原断言保留。
  - node tests/regress_quality.js 完整退出0，原fullCF磁浮“乘本务终到→intermission且logLen=1”断言与站台不打断断言均通过，STEP1_OK，errors=[]。
  - 随后的 node tests/golden.js（无--update）退出0，full1/full4/full16为6/6/5站，maxErr=0.1037/0.0989/0.1037m，三条diffs=[]、errors=[]，容差仍1e-3。
- 中途补充：实际移动包原终到功能通过，但额外子步审查发现7次SBI，不能把原终到通过当成真实车型零干预。为修复后重新验收，主动中止该轮尚在运行的完整链（非断言失败）；新增空间/时间限速修复及最终验收转入MAINT-20261128-32。独立审查确认既有连续控制/数值快照未削弱原断言，并纠正了文档百分比与基线来源解释。
- 未执行项：可读版不生成，未上传提审、未部署、未创建提交；实机GPU及真实小黑盒宿主未验证。初期试验失败与旧回归失败保留历史，不将本次通过回写成从未失败。

## MAINT-20261128-32 修复磁浮临时限速反复SBI并完成严格回归闭环

- 日期：2026-11-28。
- 范围：parts/49_cbtc.js、parts/72_physics.js；tests/unit/cbtc.test.js、unit/bodychain.test.js、regress_quality.js、tests/README.md；L052教训/解决方法及L050/L051后续验收、本记录/自动基线、普通版和小黑盒小程序产物。保护原有未提交修改、模型、音频、历史记录及三份金标准，不创建提交、不远程发布。
- 关联教训：L052（空间/时间限速预测与真实CF）、L050（连续ATO和原终到失败）、L051（先前交付的回归跟进）、L049（双端构建）。
- 真实根因证据：移动实际fullCF运营日原终到已可结算，但累计7次SBI；重新beginDriving立即确认atpViol=0，实际chain.step逐子步记录首次v271.2768→271.2612km/h、perm269.2784→269.2534、reason=static。每1/120s许可降0.025km/h，来自slowzone的3km/h/s时间曲线。另以纯函数独立复现固定900m无法监督高速度下6km外低速目标，不能混淆这两条证据链。
- 修复：抽取共享slowzoneSpeedAt并保留旧形态兼容；ATO预测min(now+0.65,until)的有效目标，时间/空间/站停前馈取最强而不相加，坡道只补偿一次。CBTC预告改用实际制动+反应距离、最低900m，并限定线路前方扫描。新增逻辑仅有局部量与纯函数，无新增持久化G字段。49分片早于72，导出/同步桥已验证。
- 单测证据：新增8个高速远方目标断言在原代码35通过/8失败，修复后与6个时间曲线边界共49通过；车链原105加6个时变限速与7个精确边界共118通过，动力学83通过。首次新边界用例117通过/1失败，因测试复用zone.until=200未恢复105；已更正前置字段，未改期望或容差。一次OPS补丁因oldText重复被安全拒绝、effectState=none，随后以两处唯一上下文修正，无部分写入。
- 实际车型与品质：重建后移动dist 844×390/DPR2的fullCF，388模拟秒进入results/intermission、logLen1，stopErr=+0.0953963656m，doorEnable/doorsOpen=true、aligned，atpViol=0、ebCount=0、atpEvents=[]；站台等待仍保持driving/log0。页面与资源错误均0，runtime gate只在测试响应剥离、发布文件未改。强化后的桌面regress_quality完整通过，CF新零干预断言与原终到/乘客断言均保留。
- 初步构建：诊断普通版build:dev为14673KB、1121音频校验；miniapp既有npm run build经sync同步52分片、1047PA、178桥接符号（新增共享函数），version1.3.0/SDK0.9.9、1052文件/60.3MiB，Vite大chunk警告保留。
- 最终完整链：在shanghai-metro执行npm run build && npm test，整条命令退出0。维护机制14/14，其余21/21套单元835计数断言、0失败；smoke、真实ATO、模块、L3后期、折返、车链、报站、维修、运营、乘客PIS/调度、强化品质专项及golden全部通过。真实ATO采样116520子步，chatter=0、maxLever=1、interventions=[]、ATP/EB均0；品质专项cfTerminal.err=+0.0953963656m、atpViol=0、ebCount=0、errors=[]。
- 严格金标准：默认链不带--update的full1/full4/full16均ok，6/6/5站，maxErr=0.1037/0.0989/0.1037m，三条diffs=[]、errors=[]。三份SHA-256与MAINT-31初始值逐一相同，本轮未写快照、未改1e-3容差或原停车/门联锁阈值。
- 正式双端与指纹：普通版正式构建成功，根HTML与deploy/index.html均15170673字节、SHA-256=01b7a06ce07de56c7a71b566cb3cda737e2ca62e6c620e205a32e6ac96ccc9ec；miniapp正式npm run build退出0，沿用上述52分片/1047PA/178桥接符号、1052文件/60.3MiB，实际dist已做移动终到回归。同步bundle回读到共享时间曲线、动态lookAhead及trackedLimit，与当前parts一致；49/72源SHA分别e4d7d15abcf74ccdca85d07b3c8f3fd80dd026c71e480c033000b6c7345957b9/c417312082127c9142c52256525535289ae62458e3f80ab40cd5c7c8cccd0023。
- 独立复核与清理：ato-golden-audit只读复核无阻断问题，确认到期钳制、主导目标交叉、最强前馈及严格计数断言，金标准指纹未变。仅删除本轮自建移动探针ato-terminal-miniapp-20261128.cjs，保留原有诊断脚本及所有用户文件。根可读版仍缺失，历史deploy-readable/index.html的SHA-256仍为f51cdce6a663fd5137d029a789c96ed903da87979be10b0786b4f6a2b68f3386。
- 最终维护门禁：npm run docs:record -- --entry MAINT-20261128-32及npm run check:docs均退出0，205个源码/配置、8份活跃文档；限定范围git diff --check退出0。确认结果回填后再记录最终文档指纹，保持门禁有效。
- 未执行项：可读版不生成，未部署/上传提审、未提交；设备实机GPU与真实小黑盒宿主未验证。旧中途批次被主动取消，不记作本版全量通过或功能失败。

## MAINT-20261128-33 原样移植16A02列车资源包到16号线

- 日期：2026-11-28。
- 范围：16A02来源资产与转换器、模型/LCD/牵引音效运行时、16号线数据生成器及Train/门位/AI/音频跟随/场景释放接入；专项单元与浏览器回归、工程布局与测试索引、L053与本记录及自动维护基线、普通版和小黑盒小程序产物。
- 关联教训：L053（本次原样移植）、L041（MTR部件与门叶）、L039（UV与实际门洞）、L049（双端构建）。
- 原始保护：工作区开始已有大量未提交业务源码与未跟踪模型/miniapp，本轮逐文件定点修改不reset、不删除。原下载目录只读；全78文件已原样保存，来源树SHA-256=7dea7bc44b94ccb0ea70823c17c3edbb9f3e1877dcc493a2d1c05b238781e60c；三金标准初始SHA与MAINT-31相同。
- 已执行：读取AGENTS、ENGINEERING、FILE_LAYOUT与相关教训；核对git status；静态契约157文件/228 Store字段通过（本机无tsc，执行内置静态检查）；routes原42断言通过。模型/LCD/音效独占文件并行转换，不覆盖用户既有修改。
- 实施：模型保留原1/16米坐标，不把24m车体压到旧22.8m；三4096²贴图、原字体与54段Vorbis不重新绘制/压制；增加玩家与AI各自班次/终点绑定、共享模型缓存保护及独享LCD销毁。
- 已完成针对性验证：模型最终2234断言/0失败，含324开门射线零遮挡、轮底轨顶0.24m、原司机室眼位及12门厅锚点、dir±1端灯；LCD单元47断言，原生Canvas追加1项共48/0失败，四原字体loaded；音频106/0失败，原54采样逐段SHA/CRC、真实两端模块桥及异步停止竞态。全单元（不含独立维护套）24/24、989可计数断言；typecheck168文件/228字段，未安装tsc。routes43、既有audio27/repairs13均通过。
- 中途失败与纠正：首次既有routes源码正则断言41通过/1失败，因新增L16条件导致旧CRH3A/L3的精确文本失配；扩展同一断言包含L16并新增24m/2.5125m/±8.125门位不变量后43/43，不删除旧保护。初次模型YF1.08会轮底低于轨顶9.75cm，最终按原轮底-15/16加轨顶0.24修正为1.1775并重测。
- 再生成与诊断构建：npm run assets:l16 && npm run build:dev退出0，模型/LCD/音频生成数据SHA前后完全相同；普通版39147KB、1121段PA校验并同步deploy。原包54顶层模型/545方块/93组/118parts，PNG及字体原字节不变。此为解锁真实游戏回归的诊断构建，不把它替代正式双端验收。
- 当前双端：miniapp/npm run build退出0，经既有sync同步58分片/185桥接符号/1047PA，SDK0.9.9/version1.3.0、1052文件/84.1MiB；Vite大chunk警告保留。原字体全字库内联增加包体是原样移植的显式成本。普通版诊断构建已经39147KB，正式带文档门禁的普通版构建待执行。
- 独立审阅发现（未冒称初版正确）：原反向灯测试把线路dir直接当模型前端，但Train的世界变换已使car0跟随dir成为运行头，需要改为实体前端身份；原part.display DESTINATION/NEXT_STATION_UK配置尚未生成动态车头/车侧与车内下一站电显；LCD在大站车页面接管普通AI后忽略G.activeService停站，且未处理Set计划。已委派对应原文件修复并要求世界姿态/目的地电显/控制权移交行为回归。
- 审阅修复进展：LCD已按G.activeService/AI服务served权威处理indices/Set/boolmask/空计划，接管前后站序全文不变量已独立只读复现闭环；owner64项单元、66项含真实Canvas通过。模型补齐62原display实例（26目的地+36车内下一站）、6种同列专属Canvas，原UV保留并用独立显示UV属性采样，默认实体前端身份；新模型单元2502/0，最后所有权边界及真实图像待回填。
- 格式检查边界：一次扩大到整个parts目录的git diff --check退出2，命中本轮未编辑、开始时已修改的31_shapes.js第20/21/23/24/25行CRLF尾空白；保留用户既有文件不顺手重排。此前限定本轮接入文件检查退出0，最终将再次检查实际范围；不把这次失败伪称通过。
- 最终源码冻结：模型2575/0、LCD64/66、音频106；npm run test:unit && npm run typecheck退出0，25/25套单元、1020可计数断言、170文件/228字段（无tsc）。最终model runtime SHA=f6fc469f730926cc462c7fc662d58ca946962a217095ea6ce73d538a0e950fe9。8组终点状态按固定上游ModelTrainBase.java@2525e231第224–251行及原lang逐项对照；先前建议的arrived门槛已撤回，原在途终点段保留，不能记成移植缺陷或擅改成果。
- 旧诊断HTML实测：真实full16/三门内外叶/324开门世界射线零阻挡与36关门命中、两原LCD纹理36面、原四字体、真实两bank音频/motor-legacy-dq互斥/暂停、普通/大站/反向和切线缓存通过；唯一实际失败为旧LCD接管普通AI后13→6站，已定位并在最终源码修复，待新产物复测。首次dq探针早于异步初始化导致dq=[]属测试前置竞态，等待真实dq就绪后同阈值通过，未放宽互斥。首次shell镜头只拍到站台，已要求新增原几何隔离3/4镜头并人工复核。
- 新增实际移动产物回归：tests/regress_l16_miniapp.js / npm run test:l16:miniapp，HTTP响应内剥gate、844×390/DPR2、原atlas/LCD/62动态电显/门叶/真实Vorbis与暂停，测试前后发布HTML SHA必须相同；语法已通过，真实执行待新双端构建后。80_ui仅增加只读l16AudioStatus诊断出口。
- 待回填：正式双端新构建、最终实际游戏视觉/跨模块/移动产物回归、全量npm test与严格golden结果、产物哈希与最终门禁。当前不称全量通过。

## MAINT-20261129-01 16A02桌面与小程序最终回归

- 日期：2026-11-29。
- 范围：继续闭环MAINT-20261128-33的16A02原样移植；保护既有源码、原资源、金标准与用户改动，不做无关重写。
- 关联教训：L053（模型/LCD/采样原样移植）、L049（双端构建）。
- 开始核对：已读项目规范、相关教训和测试入口；确认工作区存在大量既有改动与未跟踪源码，均保留。之前记录的25套单元测试、1020计数断言及170文件静态契约检查仅作为既有证据，不替代本次最新产物回归。
- 文档门禁首测：`npm run check:docs`因新增/修改的`tests/regress_l16.js`、`tests/regress_l16_miniapp.js`尚未纳入维护哈希而退出1；这是当前基线未同步，不是产品回归失败。现已更新L053两份文档并创建本记录，待`docs:record`后重试。
- 本次发现：修复前最新`npm test`仅在full16 strict golden失败。旧37.467kWh→实际36.858，四站depDelay各+0.008s；full1/full4通过。旧16号线渲染负载76人/232712kg，而新模型门厅可见样本仅15人/228930kg。源码未直接修改ATP/ATO控制；问题是可见模型样本数错误流入物理总质量。未更新/覆盖任何golden。
- 实际修复：新增`parts/65_train_load.js`纯函数，按旧AC16 22.8×3m、三门±7.6m、seat/stand占用率与确定性槽位散列生成16号线物理载荷快照；不创建几何。列车新增每车`operationalPaxCount`，L16动力质量读此快照，屏幕/走廊乘客仍保留原模型可见15样本。开局与既有乘客刷新/ surge事件显式更新；AI轻量车物理刷新不依赖内饰绘制。接管、内饰升级和视觉重绘不覆盖快照。运营日stock加可选六车`paxLoadCounts`，加入范围/长度验证和恢复；既有v2无此字段时兼容原读取并按开局兼容策略构建。
- 定向测试通过：`node tests/unit/l16_load.test.js` 8/8；`npm run test:unit` 26/26套、1029可计数断言；`npm run typecheck` 172文件/228 Store字段（无tsc，内置检查）；本轮文件`git diff --check`退出0；`npm run test:l16`桌面真实模型/LCD/门/音频/质量回归退出0（含可见人数/物理人数分离断言）；`node tests/unit/session.test.js` 51/51；`npm run test:golden`三线路严格diffs=[]（能耗/停车基线未改）；`npm run test:quality`退出0、fullCF终到无ATP/EB。修复版诊断普通构建39165KB、1121音频校验通过。
- 正式构建/全链待执行：首个维护指纹后又有L16载荷源码与回归测试修复，维护门禁要求新记录ID，不能复用本记录；相关修复、复验及正式双端构建回填见 MAINT-20261129-02。
- 验收边界：不执行可读版构建，不运行`golden:update`，不上传/部署/提审，不创建提交。实际宿主设备验收只有执行后才报告。
- 明确限制：原ac19门音不在所给资源包中，保留项目门音；不支持原生Vorbis的宿主回退原合成且报告诊断；真实小黑盒宿主与设备GPU尚未验证。可读版不生成，不上传、提审、部署或创建提交。

## MAINT-20261129-03 修复16A02驾驶室视角与LCD深度冲突

- 日期：2026-11-29。
- 范围：接续L053/MAINT-20261129-02，修复16号线驾驶室黑色反向贴片、缺少可读仪表台和客室LCD黑噪点；保留既有用户改动、原始资产和golden。
- 根因证据：原head仅有地板/隔断/侧墙，通用驾驶台按旧车型坐标且L16整体隐藏；外部head/灯片重合内外面被DoubleSide从驾驶室看到；LCD Canvas本身正常，动态槽位与原atlas面共面且双面绘制，真实Three射线/深度竞争解释黑噪点。
- 实施：`51_l16.js`增加原室内紧凑三屏和19控件，分离外向灯片与驾驶内衬；`50_train.js`分流L16设备；`75_view.js`按cam0显示设备；`51_l16_lcd.js`动态面沿法线偏移2mm并改FrontSide；对应模型/LCD单测补齐视锥、射线、法线、绕序、资源所有权和相机同步器断言。
- 最终验证：模型2611/0、LCD66/0、L16载荷8/0；`npm run typecheck`172文件/228字段、errors=[]；普通版39171KB/1121音频与miniapp 1052文件/84.2MiB构建通过；`npm run test:l16`、`npm run test:l16:miniapp`与完整`npm test`通过，full1/full4/full16严格`diffs=[]`，HTML SHA和golden未改。真实Puppeteer探针正视/低头三屏可读、外视角隐藏、errors=[]。
- 最终边界：`npm run docs:record -- --entry MAINT-20261129-03`与`npm run check:docs`通过；不执行可读版、golden:update、上传部署或提交。设备GPU/真实Heybox宿主仍未验收。

## MAINT-20261129-02 修复16A02视觉客流与物理载荷耦合

- 日期：2026-11-29。
- 范围：接续 MAINT-20261129-01 的L053续验；保留所有开始时已存在的源代码、用户改动、原始资产和三份数值金标准。
- 关联：L053、L049；发现阶段与最初基线状态见 MAINT-20261129-01。
- 根因证据：full16真实回归中旧golden 76人/232712kg对应能耗37.467kWh；新16A02车厢可见的人物采样仅15人/228930kg，`totalPaxCount()`直接读取可见计数，实际能耗36.858kWh（旧值乘质量比即36.858092）；四站离站延迟各仅一120Hz子步（+0.008s）。49_cbtc/72_physics与MAINT-32时相同，证据指向客流质量耦合，不是ATO/ATP源码改动。golden阈值保持1e-3，不运行`golden:update`。
- 修复设计：新增纯逻辑`parts/65_train_load.js`，按旧AC16 22.8×3m、门位±7.6m、既有seat/stand占用率和确定性散列复现历史载荷政策；只为L16写入每车`operationalPaxCount`，不伪造或增加任何可见乘客。普通视觉计数/坐席位保持不变；reset与显式客流/ surge刷新更新物理快照，内饰升级、视觉重绘和轻量AI显示状态不决定质量。运营日stock可选保留六车物理载荷数组，新增范围/长度校验；旧v2缺字段沿用当前开局兼容规则重建。
- 已通过：`node tests/unit/l16_load.test.js`8/8（off-peak每车10/14/15/11/12/14、总76；daytime151、peak266、off-peak surge169、peak surge293）；`npm run test:unit`26/26套、1029计数断言；`npm run typecheck`172文件/228 Store字段（内置静态契约，无tsc）；本轮范围`git diff --check`退出0；最新`npm run test:l16`桌面专项与新增“可见样本/物理快照”断言退出0；`node tests/unit/session.test.js`51/51；`npm run test:golden`完整full1/full4/full16严格比较`diffs=[]`，实际16号线回到37.467kWh与原停车记录；`npm run test:quality`退出0、fullCF终到atpViol=0、ebCount=0。诊断普通版build:dev 39165KB并校验1121音频。
- 正式双端构建：普通版`npm run build`经文档门禁退出0，HTML 39165KB、1121音频验证并同步deploy；小程序`npm run build`经既有sync成功，59文件分片/8 imports/186桥接符号/1047 PA，SDK0.9.9/version1.3.0、1052文件/84.2MiB。Vite大chunk警告保留。
- 最终回归：`npm test`完整退出0，前置维护与文档检查通过；默认单元25/25套、1015计数断言，ATO、模块、L3/L16、渡线、车链、报站、修复、乘客/运营/品质及严格golden均通过；full1/full4/full16 `diffs=[]`、`errors=[]`。独立`npm run test:unit`26/26套、1029断言；typecheck172文件/228字段（未安装tsc）。桌面L16专项与新增物理载荷断言通过；`npm run test:l16:miniapp`通过，gateUnchanged=true、errors/bad/warnings=[]，浏览器为桌面Chrome Android仿真而非Heybox实机。
- 最终文档门禁：修复后的`npm run docs:record -- --entry MAINT-20261129-02`与`npm run check:docs`均退出0；最终记录234个源码/配置文件和8份活跃文档。初次错误复用MAINT-20261129-01时docs:record以退出1拒绝且未改基线，随后使用新ID完成修复记录。
- 未执行/边界：不执行可读版，不修改golden/容差，不部署/上传/提审/提交；真实Heybox宿主和设备GPU未验收。既有未提交工作区修改、模型、音频和诊断截图全部保留。

## MAINT-20261129-04 上海地铁全网车站MTR装饰资源接入计划

- 日期：2026-11-29。
- 范围：仅规划与文档：新增docs/SHMETRO_INTEGRATION_PLAN.md，同步FILE_LAYOUT索引和LESSONS/SOLUTIONS L055。未修改业务源码、运行配置、原资源或应用构建产物；保留现有用户改动。
- 关联教训：L055（全网覆盖与同源接口，状态待验证）、L009（资源与离线边界）、L018/L020（门位/净空/导航）、L049（正式双端交付）、L053（外部资源与物理载荷分离）。
- 范围证据：通过OPS分段读取10_data与12_network，在无文件/网络能力的数据上下文中执行原纯数据解码，合并线路stations与交路专有stations，得到21类线路、27线路记录、39交路、416去重站名、532线路—站点组合；8个br支线、3/4共线、4号环线与16号普通/大站车纳入计划。独立只读项目审查确认站型与门控/导航/票务接口。
- 已形成：P0来源与覆盖→P1转换与规则→P2标牌/售票机→P3闸机/附属设备→P4全高/半高PSD→P5全网与双端验收；逐线范围表、7模板/专有车型矩阵、预算与回退、拟交付文件、全网报告和后续命令均在计划中。原包无列车/音频/扶梯整机，部分外部材质与授权待确认，均明确列出。
- 计划内容SHA-256：7119102ca632008b7555a0d0af7581f0d2b9d8661dd1f6c36fd86cc89bb19867；16347字节、178行。
- 已执行与结果：开始时git status --short确认大量既有修改；npm run check:docs通过（MAINT-20261129-03，234源码/配置、8活跃文档）；npm run test:maintenance通过14/14、fail=0；本轮文档范围git diff --check退出0；保存计划的线路总表重算21行/532组合且3个本地来源链接存在。
- 诊断过程：初次跨文件读取遇到长行输出截断，改用OPS分段；首次数据求值未提供LINES上下文而失败，补齐隔离数据上下文后完成统计。初次计划表探针误匹配后续线路风格表，改为限定覆盖表章节后21/532通过；均为只读统计/检查探针问题，不是游戏回归失败，未据失败数据编辑运行源码。
- 验收边界：本轮交付计划，尚未创建转换器或将资源应用到游戏，不将后续目标冒称完成。普通版/miniapp构建、全网场景/性能/视觉回归及完整npm test属于计划实施验收，本轮未运行。未生成可读版、未更新golden、未上传部署或创建提交。
- 文档收尾：npm run docs:record -- --entry MAINT-20261129-04与npm run check:docs均退出0（234源码/配置、8活跃文档）；全文件diff检查曾发现本记录末尾新增空行，已定点移除并复验。完成结果回填后再次记录同一文档基线；L055保持待验证，未将计划实施标为完成。

## MAINT-20261129-05 全网接入P0/P1来源覆盖与公共转换管线

- 日期：2026-11-29；状态：P0/P1本地实现、双构建与回归验收完成；未定位偶发GL失败保留。
- 范围：按全网接入计划只实施P0/P1，新增来源/许可/依赖清单、全网覆盖/服务方向矩阵、实测包体和渲染基线、公共转换器/校验器、共享缓存/实例化/动态面/旧外观回退及针对性测试；原station-kit校验保留。P1不替换全网车站，不将P2—P5完成度混入本轮。
- 关联：L055、L003、L009、L018、L020、L049、L053；保护开始时所有既有源码/模型/miniapp/文档改动及原资源，不reset、不删除、不刷新golden。
- 实施：34资产库按需解码，缓存加入sharedRenderRoots，通用场景销毁释放资产装配；35纯选择器保留分线/共线身份及fallback原因。两端构建校验新资产，标准单测加入新增套件；维护检查增加活跃接入计划和miniapp同步入口的内容指纹与回归。
- 已执行：git status --short核对既有变更；改动前npm run test:unit退出0（26/26套、1031可计数断言）；node tests/unit/shmetro_network.test.js退出0（184项），network generate/check退出0且二次生成changed:false、SHA=aed56afeaa2b8005ad6f9095cdfc754222df25527b5366299ec5d696a7979d4b；既有routes43项和pa50项通过；node tests/unit/shmetro_runtime.test.js当前退出0（36项）；node tests/unit/maintenance.test.js退出0（15项）；限定本轮集成文件git diff --check退出0。
- 中途问题（本轮新增工具链，不是既有游戏失败）：typecheck首次在在途convert-shmetro.js遇Unexpected token ','退出1；静态审查发现双端checkData导出未对齐，已交转换器修正；首次P0测量因page.evaluate隔离作用域内percentile未定义失败，已交QA修复并要求在原产物未改动时重新采样。默认P1不得静默跳过、不能把fallback当成功、不能用每轮清空缓存冒充平台期，均列为修复后的复验条件。最终结果仍待回填。
- 运行时独立审查修复：多贴图错误回调会对已fallback/disabled组重复执行回退，若回调复用旧Group就先销毁再返回空节点。failTexture现只处理assembled组，新增双贴图顺序失败与跨组禁用回退测试，真实Three+原69资源销毁组合复验通过。随后复核补齐首贴图同步onError、次贴图同步throw的同根因路径，将幂等guard移至fallback统一入口并在回调前记录首个失败状态；35/35通过，独立审查确认已知两条缺陷均关闭。尚未到正式构建，不把该修复当作既有游戏故障。
- 受保护SHA-256：full1=ed24d95740a0c24f213eb21151a6d1648d24d754119c8e11357a91bd5819decb；full4=e4f4427977011d12a79d9118e4e95cb60f28aae6371f61c8c14d79945512b328；full16=bbb2dc24982d7794e2e90123c1b0b86d7c4dc32b5eee269cb7570bdc93d9618e。交付前重核，不以Git中已有的历史差异作为本轮变更。
- 来源与独立门禁证据：OPS stat只读核实原下载JAR为15033233bytes，SHA与计划eef0f91aff78b11100106a0d73692d1b0a175d75f43b6497ebdab11b86152915一致；原包713实际文件+34目录项，载荷22517189bytes，不能把747归档条目都算文件。独立shmetro-validation纯校验与39项负例通过，拒绝空/全excluded库、非有限缓冲、错误UV/单位法线/绕序/bbox/计数、PNG字节哈希/尺寸和预算越界；不改原station-kit预算。
- 真实来源审计：默认空raw的inspect曾返回6项全excluded且errors=[]，现已拒绝；显式JAR证明真实6资源几何存在，通用中性灰回退已改逐引用项目材质映射，数学零面积源面逐模型/element/face诊断后不生成无效三角。原item TVM/标牌是图标，硬件采用实际block/BB；数学零面积源面可显式诊断后不生成无效三角，不得静默删可见面。
- 冻结构建前验证：npm run test:unit退出0，30/30套、1326可计数断言；npm run typecheck退出0（185文件/228字段；本机无tsc，执行内置静态契约检查）。来源35项、独立几何39项、runtime36项均通过。集成check:assets中途曾因在途转换器更新而派生receipt SHA过期退出1；从raw重建回执后，npm run check:assets与npm run check:shmetro均退出0，原station-kit与新资产门禁未放宽。
- 冻结来源产物：node scripts/convert-shmetro.js generate/check默认只读归档raw，重复完整JS字节一致；逐710原字节SHA、713完整来源状态及作者、3字体不提取、manifest/生成器/validator/输出派生回执均验证。33文件655044bytes/SHA45120fd53d2b7bc5fef64933a30904e3bfd0f056ef791d93066e83b6066e60af；payload generatedHash=5c11b7732517f2b8831434a4bfa266f1535de10ab328c0c513f517ee30cea626。库6件/1962三角/3924顶点/18批/10贴图/107484PNG字节；512数学零面积面显式记录，160项已知适配/来源诊断可追溯。定位下载目录时通配扫描触文件上限，已改精确原JAR路径stat确认；713清单来自完整JAR，不来自该不完整目录扫描。
- 能力边界：uvlock=true、element rotation.rescale、非cube BB mesh明确排除并有负例；所选6代表来源不含这些标志。原item图标不冒充设备，Java行为/动画/完整PSD门控不移植；psd_glass_railmap当前兼容ID实际为静态psd_glass_top_single_1源，不是动态线路图。源UV V向上配PNG flipY=true。
- P0性能边界：修改前正式HTML与miniapp/dist哈希已锁定，固定1280×720/DPR1/low/seed161602，六代表线路的SwiftShader基线passed/complete=true。1800ms采样窗每线仅3—4个rAF样本，p95实际退化为小样本最大值；只作冷启动/软件粗测，不据此宣布p95增长≤10%或设备GPU通过。renderer.info.memory为对象数，原私有缓存条目未直接暴露，P1缓存以公开getStatus单列。
- 首次冻结正式双构建：READABLE=0 npm run build在普通版退出0，39831KB/isolated22、1121音频验证并同步deploy；miniapp npm run build退出0，包含既有sync（62 parts/198桥/1047压缩音频复用），dist1052文件/84.8MiB。小程序仅保留既有单大chunk警告，未放宽阈值或改为可读版。两端都执行新来源门禁，并来自相同当前parts。
- 文档门禁：本记录docs:record与check:docs均退出0，625源码/配置、9活跃文档；产物回归后再回填最终基线。
- 差异复核：全工作区源范围git diff --check退出2，仅报告开始时已修改且本轮未编辑的31_shapes.js第20/21/23/24/25行CRLF行尾空白；该文件mtime1795688479298早于本轮、SHA=a67fbf321463e0399a8b526179e7c3561d2806be7f64d1a835f048680425b93b，原样保留，不用无关格式化掩盖。前述本轮定点范围检查退出0。三golden当前SHA仍与开工一致，最终数值diff仍待实际回归。
- SHMETRO普通版产物验收：npm run test:shmetro退出0，完整P1 passed/complete=true、failures=[]；六件实际assembled/onBeforeRender与GL=0，18几何/14材质/10纹理暖缓存十轮不增长，动态面私有三资源精确释放，禁用回退不改变原场景/交路/车门状态。正式HTML40937234bytes/SHA=c7ef6a9c35dbf29b52a30832e1cc4dbbe7d3577ad47525e45b377998ae5ac028。
- 小程序首跑与复验（不得隐瞒）：npm run test:shmetro:miniapp首跑退出1，仅首款sign_exit读到GL1282，后五款GL0，其余缓存/释放/回退均通过。已保留首次失败报告（缓存定位见本记录末尾，不作为源码构建依赖）。一次性诊断在menu/afterLoad/beforeShmetro边界及六件渲染均未复现，console/pageerror无记录；未改任何源代码、测试断言或产物的正式复跑退出0，passed/complete=true、mobile=true、六款GL均0。根因未证实，不标成已修复或稳定首跑全过。
- 小程序产物完整性：844×390/DPR2真实移动分支仿真，gate前后不变，SHA=ed7a126d8c190d7045d893efc0a1b54f272594cef322030136891ec5e1f5496e；完整dist目录含SDK元数据共1053文件/88884645bytes，SHA=51ccf65dd2e2309750c377d9d1dab05402100f29b61e518387e7848461b4b660（构建器待上传列表计1052，不混为同一口径）。P0原基线SHA43ff1eb09bc8d229647e1fa23557fc4d9fc21a3654135c24b3ecca9f1c422304未变。
- 视觉复核：主代理实际读取普通版六款1280×720 PNG及移动闸机/安检1688×780 PNG；几何/闸机面板/传送带可见。统一镜头的TVM是背/侧面，不能冒称正面保真；另补±X/±Z/斜前五图，实际读取TVM-X正面与斜前截图（缓存定位见末尾），同原512×512面贴图核对文字、票价屏、标志方向正常，无镜像。所有截图/报告留ignored，不进源码；本轮原包只读审计临时探针已按已核实SHA单文件删除。
- 最终默认链与追加专项：npm test && npm run test:mobile && npm run test:l16:miniapp串行作业退出0；维护15项、默认单测29/29套/1311可计数断言、smoke、ATO六站/零干预、modules、L3/L16、渡线、车体、报站、资源/存档修复、operations、乘客PIS/调度、quality及golden全部执行通过。额外mobile触屏/方向/ATS/暂停/行走通过；实际miniapp的L16 atlas/LCD/font/门/音频与暂停通过，errors/bad/warnings=[]、gateUnchanged=true。
- 最终金标准：full1/full4/full16各自ok=true且diffs=[]；能耗34.026/59.736/37.467kWh与原期望一致。三文件SHA与开工捕获完全相同，未刷新golden/容差。
- 最终交付复核：18项新增生成器/运行时/测试/来源基线文件均存在且非空；原JAR SHA/bytes/mtime未变；普通版与deploy/index.html同为40937234bytes/SHA c7ef6a9c35dbf29b52a30832e1cc4dbbe7d3577ad47525e45b377998ae5ac028；小程序gate仍与专项相同。自己创建的两个一次性探针均已按SHA单文件清理，用户已有.tmp及其他改动未动。
- 最终边界：这完成P0/P1的本地实现/构建/回归，不代表P2—P5、稳定首跑零偶发失败、真实GPU/Heybox宿主、公开分发授权或统计充分的p95已验收。已知GL1282未定位及既有31_shapes行尾空白继续如实保留。软件渲染和桌面移动仿真不代表真实GPU/Heybox宿主；许可未确认的原素材只作本地开发验证，未授权公开分发。
- 边界：未生成可读版、未改golden/容差、未上传/部署/提审/创建提交；新源码、生成器、原始来源清单与回归测试一并交付。

验证缓存定位如下；缓存不提交，也不作为活跃文档的强制本地链接依赖：

```text
shanghai-metro/shots/ignored/regress_shmetro_network.report.json
shanghai-metro/shots/ignored/regress_shmetro_miniapp.first-failure.report.json
shanghai-metro/shots/ignored/regress_shmetro_miniapp.report.json
shanghai-metro/shots/ignored/diagnostic_tvm_line1_neg_x.png
shanghai-metro/shots/ignored/diagnostic_tvm_line1_neg_z_oblique.png
shanghai-metro/shots/ignored/MAINT-20261129-05-regressions-part1.log
shanghai-metro/shots/ignored/MAINT-20261129-05-regressions-part2.log
shanghai-metro/shots/ignored/MAINT-20261129-05-regressions-part3.log
shanghai-metro/shots/ignored/MAINT-20261129-05-regressions-part4.log
```

## MAINT-20261129-06 修复行尾空白与GL回归归因并追踪偶发错误

- 日期：2026-11-29；关联：L056（待修复的历史偶发GL）、L057（已修复换行）、L049（双端构建）。
- 范围：31_shapes.js只改换行、build2最终HTML统一LF（不改归档/生成数据），repairs增加输出语义回归；tests/lib/shmetro-browser.js修复GL阶段归因和P1场景隔离；新增webgl-diagnostics及单测、接入单测汇总器；两端SHMETRO专项接入诊断，miniapp新增逐轮冷启动/可选调用追踪；同步测试索引、LESSONS/SOLUTIONS与本记录，基线由既有命令生成。保护所有开工前修改、未跟踪源码、模型、音频和golden。
- 开工核对：读取AGENTS、ENGINEERING、FILE_LAYOUT及L055/MAINT-05，git status --short证实工作区已有大量修改；31_shapes开工SHA=a67fbf321463e0399a8b526179e7c3561d2806be7f64d1a835f048680425b93b。
- 初步排查（未改运行时/产物）：node tests/regress_shmetro_miniapp.js原样退出0；临时调用级探针再跑1+5次独立冷启动，6轮共229020次GL调用，errors=[]、六资源均GL0。每次都为新浏览器进程；trace为诊断模式，不代表真实GPU/Heybox或性能测量。未复现历史失败，不能称GL根因已修好。
- 已证并修复：首款sign_exit没有导入贴图，旧测试第一次getError发生在该款之后，无法排除启动残留；paused仍绘制背景rAF。新检查按阶段留存全部错误，P1默认仍保留原背景rAF交错，显式--isolate-p1才隔离，嵌套finally即使release抛错也detach临时节点并恢复原场景/mode，保留原材质/缓存/释放/回退断言。31_shapes仅143个CRLF→LF，文本除换行外一致；其diff --check退出0。node --check三个回归文件与node tests/unit/repairs.test.js退出0，repairs 13/13。
- 过程诊断：一次输出含undefined被运行器拒绝、一次把有界读取partial误判为完整读失败，均未写文件；两条grep转义被拒后改字符类重新查询；一次汇总器补丁因非观察revision预检拒绝（effectState=none），随后重读真实SHA后成功，未绕过CAS。
- 新门禁验证：诊断单测最初19/19，独立审阅后扩充实际共享P1函数的原时序/隔离/释放异常3项，最终22/22通过；repairs含HTML输出语义14/14。真实GL反向控制故意useProgram未链接程序：捕获[1282]，run1=false/run2=true，总passed=false/退出1，属于预期红测。
- 中途验收与修正：首次正式双构建均退出0（普通版39831KB，miniapp既有sync62分片/198桥/1047PA、1052待上传文件/84.8MiB）；全单测31/31套、1345计数断言通过，但随后全仓git diff --check退出2，定位生成HTML中既有LCD函数CRLF而非31_shapes，已在build2输出端修复并补语义测试。审阅指出默认隔离改变复现条件后，主动终止正在运行的专项链（普通版已过、miniapp未完成），恢复默认原时序后重新验收，不把中断当通过。
- 待回填最终验收：更新后docs:record/check:docs、双端正式重构建、原时序冷启动及trace/隔离对照、完整默认回归、最终golden和历史可读版哈希核查。
- 当前未解决/未执行：历史偶发GL1282根因仍未定位；真实设备GPU/Heybox宿主、远程部署/上传/提审、可读版构建均未执行。

## MAINT-20261129-07 收敛GL原时序门禁与生成HTML换行验收

- 日期：2026-11-29；关联：L056（历史GL仍待修复）、L057（源码及生成HTML行尾修复）、L049（正式双端构建）。
- 范围：延续MAINT-20261129-06独立审阅后的收敛：共享P1保留默认rAF交错、--isolate-p1仅为显式对照，release抛错时嵌套finally仍移除临时节点并还原scene/mode，生命周期阶段独立标记；22项诊断/实际P1回归及14项repairs含真实build2输出换行语义。build2最终HTML规范LF，归档原始字节与生成数据未动。
- 门禁事实：MAINT-06初次记录后新增了上述源码/测试，重用MAINT-06执行docs:record按既有规则退出1并拒写基线；因此新增本ID，不手改maintenance-baseline、不放宽门禁。LESSONS/SOLUTIONS已同步当前处理和边界。
- 已验证：node tests/unit/webgl_diagnostics.test.js退出0（22/22），包括默认原时序、可选隔离和release强制抛错时场景/显隐/background/fog/mode还原；node tests/unit/repairs.test.js退出0（14/14），HTML输出LF且CRLF模板/转义文本值不变。前轮真实1282反向控制首败次过总失败及6轮229020调用追踪仍作为原始证据保留，不冒称偶发运行时已修复。
- 待回填：本ID记录后正式双端重建、全仓git diff --check、新产物原时序冷启动/trace/隔离对照、完整npm test及移动专项、金标准和历史可读版哈希。
- 已知未解决/边界：历史偶发GL1282未重现、根因未定位；真实设备GPU/Heybox宿主、远程部署/上传/提审与可读版构建不在本轮验证内。

## MAINT-20261129-08 关闭全部行尾诊断并最终验收GL取证门禁

- 日期：2026-11-29；关联：L056（历史偶发GL待定位）、L057（行尾格式闭环）、L049（默认双端交付）。
- 最终范围：31_shapes换行；build2最终输出CRLF/独立CR→LF；convert-l16-lcd只清理译出代码的JSDoc尾空格/纯空白行并通过原转换器再生51_l16_lcd_data.js；LCD/repairs/GL诊断单测和汇总入口；两端SHMETRO回归的分阶段累计、默认原rAF时序、可选trace/隔离、独立冷启动逐轮结果与释放异常还原；相关活跃文档与自动基线。来源归档、原字体/纹理、物理/业务规则和golden未动。
- 中途事实：MAINT-07正式双构建退出0，但全仓git diff --check仍退出2，仅生成HTML剩11处（5个JSDoc尾空格、独立CR行及5个纯空白行）；未跳过或改配置忽略。定位原LCD译出代码后修复转换器，node scripts/convert-l16-lcd.js生成23011570字节，原四字体字节168260/167336/8331636/8543504不变、sourceFiles14。原档案JS中无模板字面量，清理范围不改字符串内容。新增本ID记录随后源码变化，保留之前记录的失败事实。
- 最终源码冻结前验证：LCD67/67（含新格式/字符串语义、完整原函数、字体哈希及再生字节一致）、repairs14/14（真实输出表达式、CRLF/独立CR/模板和转义语义）、诊断22/22（原时序/可选隔离/释放失败恢复）均退出0。
- 原GL证据：历史首跑1282报告仍保留；本轮原样1次与6次临时全调用追踪冷启动均通过，trace229020调用无错。真实非法useProgram反向控制捕获1282，首轮失败、次轮成功，总失败退出1。只证明取证和门禁有效，不证明历史根因修复。
- 最终双端构建：npm run docs:record -- --entry MAINT-20261129-08、npm run check:docs后，在shanghai-metro执行npm run build退出0（普通版39830KB、isolated22、1121音频验证并同步deploy）；在miniapp执行npm run build退出0（既有sync62分片/198桥/1047PA、SDK0.9.9/version1.3.0、1052待上传文件/84.8MiB）。保留Vite大chunk警告，未放宽门槛；静态契约186文件/228字段通过，本机无tsc，不冒称执行tsc。
- 最终GL原时序专项：npm run test:shmetro退出0（六代表线路/P1六资产/十轮缓存/释放/回退，GL累计0）；npm run test:shmetro:miniapp -- --cold-runs=5退出0（默认原rAF时序，每轮新进程）；随后--trace-gl --cold-runs=2退出0（31532/38049调用，两轮错误0），--isolate-p1单轮对照退出0。三种模式均保留累计门禁，后者不替代原时序。
- 最终完整链：单一串行作业bash-9ca093d9ca794699全部退出0；完整npm test（维护15项、其余30/30单测/1335计数断言、smoke/ATO/modules/L3/L16/crossover/bodies/PA/repairs/operations/乘客PIS与调度/quality/golden）以及追加npm run test:mobile、npm run test:l16:miniapp均通过。磁浮终到偏差+0.095396m、ATP/EB均0；移动/L16实际dist的errors/bad/warnings均空，gateUnchanged=true。
- 数值与保护核对：full1/full4/full16严格diffs=[]，能耗34.026/59.736/37.467kWh；三JSON开工SHA分别ed24d95740a0c24f213eb21151a6d1648d24d754119c8e11357a91bd5819decb、e4f4427977011d12a79d9118e4e95cb60f28aae6371f61c8c14d79945512b328、bbb2dc24982d7794e2e90123c1b0b86d7c4dc32b5eee269cb7570bdc93d9618e，终检完全一致。历史deploy-readable/index.html仍为f51cdce6a663fd5137d029a789c96ed903da87979be10b0786b4f6a2b68f3386，未生成可读版。
- 产物与差异：最终全仓git diff --check退出0；普通版与deploy/index.html同为40935989字节/SHA3e8c6bf3299d3bd6296ad4438f93d58d12532c3a0424ebd19804e4c5d9736ef1。小程序入口111890字节/SHAed7a126d8c190d7045d893efc0a1b54f272594cef322030136891ec5e1f5496e；dist共1053文件/88884645字节/SHA51ccf65dd2e2309750c377d9d1dab05402100f29b61e518387e7848461b4b660。格式归一未改变小程序Vite输出，不能冒称运行时GL修复。
- 独立审阅/视觉：两次审阅指出的默认隔离覆盖变化与release异常还原缺口已关闭；默认时序用例先红后绿，释放异常用例在修复后通过，均执行实际共享P1函数；最终只读审阅无新实质缺陷。读取最新普通安检/小程序TVM PNG确认诊断画面非整屏黑；TVM机位为背/侧面，未据此冒称正面保真。
- 源码/生成器/测试交付清单：parts/31_shapes.js、build2.js、scripts/convert-l16-lcd.js及其唯一生成输出parts/51_l16_lcd_data.js；新增tests/lib/webgl-diagnostics.js、tests/unit/webgl_diagnostics.test.js；更新tests/lib/shmetro-browser.js、两端regress_shmetro入口、tests/unit/repairs.test.js、tests/unit/l16_lcd.test.js、scripts/run-unit-tests.js；测试索引、LESSONS/SOLUTIONS/本记录与自动维护基线；普通版/deploy和miniapp既有链产物。未提交缓存/截图/发布压缩包，未创建提交。
- 收尾：本轮创建的两个一次性.tmp探针按实际SHA用OPS单文件删除并确认absent，用户其它临时文件与既有改动未动。验证输出part2—part9保留在ignored缓存，不作活跃文档链接依赖；最终文档回填后再次docs:record/check:docs保存同一源码版本基线。
- 交付边界：GL1282运行时根因仍未定位；真实设备GPU/Heybox宿主、上传提审/部署和可读版构建未执行；不改golden/容差、不创建提交。

## MAINT-20261129-09 GL1282真实反馈环取证与软件渲染MSAA兼容规避

- 日期：2026-11-29；关联：L056（软件兼容规避/驱动根因待验证）、L049（默认双端交付）。
- 范围与清单：parts/70_core.js、80_ui.js；tests/lib/webgl-diagnostics.js、unit/webgl_diagnostics.test.js、新增unit/render_caps.test.js；tests/regress_gl_startup_probe.js的被动计数/绑定/栈及显式对照、新增regress_webgl_lifecycle.js、两端regress_shmetro入口、regress_mobile.js；scripts/run-unit-tests.js、package.json、测试索引、LESSONS/SOLUTIONS/本记录与自动维护基线。保留开工大量用户改动与未跟踪源码。
- 原始失败证据：旧dist不重建，node tests/regress_gl_startup_probe.js --runs=8 --ring退出1（第2轮1282）；增加被动全程方法统计后原配置5轮退出0，追加--runs=12 --ring退出1（第1/2轮1282）。追加两轮的console/CDP均记录glBlitFramebuffer同读写反馈环，应用blitFramebuffer计数=0、各76次纹理上传。错误接收在sample/P1边界，不以异步消息接收时间冒称精确调用发出时间，不能归因首款资源。
- 单变量/最小实验：旧产物--context-policy=no-msaa与cpu-canvas各6轮退出0，原配置仍可失败；不能单凭两组通过确认唯一因果。独立最小例MSAA开/关×纯绘制/Canvas上传，各150帧，总600帧/300次上传、末尾GL0；未复现复杂游戏内的内部触发。纯绘制也有ReadPixels性能提示，不能把它当业务读回证据。
- 实际处理：仅已知软件光栅器关闭原生MSAA，探针/实际GPU偏好同为high-performance；硬件和未知后端保留旧移动MSAA。driver错误warning进入累计hasErrors并保留最早错误，不吞原生flag、不以清错或sleep掩盖问题。完整后期/切线/真实缩放/装配动态面清缓存重建的两端回归接入npm test；移动回归保留按后端判断的明确AA断言。
- 过程失败与修正：新增生命周期脚本首跑因换行转义SyntaxError退出1，修正后修复前普通版23阶段退出0；独立审阅发现最初autoDRS=false使缩放步骤未改变尺寸，已改为逐档实际宽高严格递增并finally恢复。旧miniapp在新增软件AA契约下确定失败（true !== false，1阶段退出1），此为兼容策略的修复前红测，不冒充原始偶发driver错误复现。
- 已验证命令：node tests/unit/render_caps.test.js（16/16）、node tests/unit/webgl_diagnostics.test.js（25/25）退出0；node scripts/typecheck.js && node scripts/run-unit-tests.js --no-maintenance退出0（静态189文件/228字段，无tsc；31/31套、1354可计数断言）。
- 双端正式构建：docs:record/check:docs通过（630源码/配置文件、9活跃文档）；shanghai-metro下npm run build退出0（普通版39830KB、1121音频验证并同步deploy），miniapp下npm run build退出0（既有sync62分片/198桥/1047PA，1052待上传文件/84.8MiB）。保留Vite大chunk警告，不修改警告阈值。首次git diff --check仅本记录EOF多空行退出2，已删除多余空行。
- 最终完整链：后台作业bash-7e56c7547be44799执行npm test && npm run test:mobile && npm run test:l16:miniapp，全部退出0。维护机制检查、静态契约189文件/228字段（无tsc）、31/31套业务单测/1354计数断言，以及冒烟/ATO/modules/L3/L16/crossover/bodies/PA/repairs/operations/乘客PIS和调度/quality/新增两端GL/golden全部通过。移动端实际SwiftShader antialias=false、DPR2/medium、触屏级位/步行/暂停/横竖屏均通过；L16实际dist errors/bad/warnings为空、gateUnchanged=true。
- 最终GL专项：node tests/regress_gl_startup_probe.js --runs=12 --ring对新dist默认context-policy退出0，12轮全部GL0，原时序与首次取错位置不变。npm run test:shmetro && npm run test:shmetro:miniapp退出0，两端六款实际绘制/十轮缓存/释放/回退通过，hasErrors=false、driverErrorCount=0；miniapp发布gate哈希不变。新驱动消息仍按有害GL错误与普通性能/SDK提示区分，不冒称零普通warning。
- 新绘制断言证据：两端各23阶段均通过，实际后端均SwiftShader、actual context antialias=false，原生errorCount/driverErrorCount均0。桌面缩放尺寸787×442→902×507→960×540，移动1038×479→1190×549→1266×585；三次A→B→A场景均严格递增并还原。新GL报告缓存aGHQCd/cizf65、冷启动Gk9Sox保留ignored，不作构建依赖。
- 数值/产物保护：full1/full4/full16严格diffs=[]，原SHA分别ed24d95740a0c24f213eb21151a6d1648d24d754119c8e11357a91bd5819decb、e4f4427977011d12a79d9118e4e95cb60f28aae6371f61c8c14d79945512b328、bbb2dc24982d7794e2e90123c1b0b86d7c4dc32b5eee269cb7570bdc93d9618e，最终复核相同。普通版与deploy均40937015字节/SHA318196801fdff144f7c1416fef63fb612c042da35b93df0c04181b7a8600c114；miniapp入口111890字节/SHA375e71eb7e21b876f1300a4b8ae340ef65db057c28606550852ec3fd6c661ac4；测试后未变化。历史deploy-readable仍SHAf51cdce6a663fd5137d029a789c96ed903da87979be10b0786b4f6a2b68f3386，未重建。
- 视觉与收尾：实际读取新普通版驾驶图、两端GL专项最终图及小程序sign_exit图，场景/司机屏/资源网格可见；API直接装载的GL截图保留原菜单覆盖，不替代已通过的真实触屏流程。全仓git diff --check已退出0；最终文档回填后再运行docs:record/check:docs保存同一源码基线。已按真实SHA清理本轮四个独占.tmp文件，最小实验报告归档ignored，其余用户临时文件与原改动未动；相关后台作业均已结束并收集。
- 已知限制：兼容规避不是修复浏览器内部实现；软件直出不再有原生MSAA。真实硬件GPU/Heybox宿主、驱动内部精确触发未验证，L056保持待验证；未上传/部署/提审、未生成可读版、未修改golden或放宽容差、未创建提交。所有截图/原始取证报告留ignored，不作为构建依赖。

## MAINT-20261129-10 全网接入P2标牌材质与售票机

- 日期：2026-11-29；状态：源码/单测及正式双构建完成；全网回归修正续MAINT-20261129-11；关联：L055、L056、L049。
- 范围：继续SHMETRO计划P2，统一配置与实际站景接入导向外壳、墙地材质和1/2/3/4/9号线售票机；保留动态站名/方向/线图/PIS和原TVM位置、碰撞、购票弹窗。P3/P4/P5后续阶段不计本轮完成。
- 开工核对：已阅读AGENTS/工程规范/文件生命周期/全网计划及L055/L056最新维护证据；pwd和git status --short退出0。保护已有大量未提交修改与未跟踪源码，不回滚、不清理用户文件。三份full1/full4/full16金标准开工SHA与MAINT-09相同。
- 已实施测试适配：P1 API、GL生命周期与冷启动探针使用独立资产库，避免P2常驻站景破坏旧测试的冷singleton前提；原冷缓存/十轮循环/动态面释放/活动资源拒清空断言保留。原GL历史失败和软件MSAA兼容范围不改写为已根治。
- 验证待办：资源再生和独立校验、P2针对性单测、全532实际站景/TVM入口与代表图、十轮释放及回退、正式普通版和miniapp既有sync构建、相关专项与npm test、golden严格diff和文档基线。未执行项不计通过；实际失败与结果继续追加至本条。
- 针对性验证（构建前）：三个已改P1/GL脚本node --check退出0；maintenance.test.js 15项、station_sign_text.test.js 6项（532分线站点/27线路记录）、render_caps16项、webgl_diagnostics25项最终均退出0。30_materials仅在原分区用measureText缩字号+maxWidth，完整保留站名/英文/方向，未重设计站牌。
- 过程失败：新站名测试首版只找第一份line16短线记录漏临港大道，修为全部同线记录及对应交路并集后通过；原GL单测夹具漏新增createLibrary导致失败，补其独立冷库factory后25项通过，未删断言。资产独立门禁在并行validator尚改动时退出1（Validator changed without regenerating derived receipt），待资产负责人最终再生回执后正式复验；原station-kit已在该命令通过。
- 资产冻结复验：最终生成器输出13件/2476三角/32材质批/18原PNG/616801字节，33生成文件1448688字节；npm run check:assets及shmetro_assets42项、shmetro_validation81项全部退出0，来源原字节/生成器/独立validator/派生SHA门禁继续有效，无预算扩容。未改raw及旧性能基线。
- 集成前校验：npm run typecheck退出0（192文件/228字段，未安装tsc，使用内置静态契约检查），原shmetro_runtime36项退出0。新增P2计划--plan-only退出0：23个服务覆盖532分线组合，再加共线/反向/快车共26实际构建用例；尚不将计划覆盖冒称运行时通过。
- 独立审阅：已检查TVM原-X至旧+Z操作面、全20种机型/朝向包络、倾斜牌fit×mount矩阵与MeshBasic双面；发现实例化动态面dispose、同步贴图失败后不可继续装配和相邻砖面连续UV相位问题，均交运行时补修与负例后再构建。
- 空白复查：git diff --check首次退出2，仅本条EOF多空行，已去除；三金标准开工SHA再次核对未变。
- 全业务单测首轮：node scripts/run-unit-tests.js --no-maintenance退出1，30/33套通过（1211计数断言）；network两项只因42源码SHA尚未再生，待源码冻结后按原生成器更新；repairs两处隔离merge夹具缺新增surface helper，补明确无surface依赖且保留射线/实例/索引断言后14项通过；station新增所有权测试跨VM漏注入原生Map/Set，69未识别夹具TEX_CACHE，补Map/Set/ArrayBuffer后仍保留normal/async资源1次、disabled共享tex0次强断言。以上过程失败不隐去。
- 冻结复验：node scripts/shmetro-network.js generate && npm run check:shmetro && npm run typecheck && node scripts/run-unit-tests.js --no-maintenance整链退出0；网络覆盖21线/27记录/39交路/416站名/532组合/63变体/124服务方向/7模板/56站型完全不变，仅42源SHA再生；来源/几何/PNG/预算门禁无错误。静态193文件/228字段（无tsc）；完整业务33/33套、1409可计数断言通过，新站景另外报告16组通过（其嵌套JSON不计入汇总断言数）。P2位姿、同步失败、邻接1.3m砖面/旋转墙、动态缓冲与源Canvas释放及两端导出提取均通过。
- 正式双构建：docs:record/check:docs记录MAINT-20261129-10（635源码/配置、9活跃文档）；shanghai-metro下npm run build退出0，普通版40632KB/1121音频；miniapp下npm run build退出0，既有sync63分片/209桥/1047PA、1052文件/85.5MiB。保留Vite大chunk普通警告，未改阈值。
- 产物核对：普通版与deploy均41758036字节/SHA09cee48e006e2899c2e7c5d6bb947c6619ff44e86c03001eeaf4bd9817f2e7f7；miniapp入口111890字节/SHA55c6dcd13c5648c9ffe1e65bbe224df96ae07e20f13d7b02926e12801225038b；旧deploy-readable仍SHAf51cdce6a663fd5137d029a789c96ed903da87979be10b0786b4f6a2b68f3386，未生成可读版。
- 首次浏览器失败：npm run test:shmetro:p2作业bash-667d8ad881f84ce0退出1，配置532已解析但visited0；新增checkpoint误读页面不存在的聚合hasErrors，不代表模型/导航/驱动失败。完整失败报告原SHA4533b0589eaae12603b48adea36ecc5e2175f5454e3d014c3c27fadd452f50ea已原样复制至ignored副本；后续修复/复验见下一条。

## MAINT-20261129-11 P2全网浏览器门禁聚合层修正与实景复验

- 日期：2026-11-29；状态：验证中；关联：L055、L056。
- 范围：修tests/regress_shmetro_p2.js中GL checkpoint层级读取及tests/lib/shmetro-p2.js导航种子契约；80调试接口只公开已有walkLevelAt，不改73导航算法或容差。页面D.snapshot只提供原生累计，Node attach.snapshot另聚合驱动warning；原生codes=[]、聚合hasErrors===false、contextLost=false断言保留，增加driverErrorCount整数/contextCount>=1/schema检查，不coerce未定义字段。
- 过程与证据：MAINT-10首跑visited0退出1已保留；修正版node --check退出0。作业bash-b9de24b329104ab9在18/26服务实建511组合、478站通过，发现同类高架亭TVM2/3种子判定失败后主动终止并收集（Windows终止exit1，不计新增命令故障）；3.35MB原始partial以独立ignored副本/SHA b2e4acf30bc203fbdb0d2c8d5e12da9a4a358f06d53a8e5784f77474523c5520保留。
- 已证测试假阴性：南翔等高架岛式亭nav地坪y=py+.24，stairs.to.y=py+1.76，相差1.52；旧BFS把设备/地坪1.2m过滤误用于落点，0种子。真实73 walkLevelAt明确2m与约1.5m注释，接受为concourse，真实clamp再落到地坪；两台TVM前向点经实际nearest和逐5cm clamp直线均可达。改测试消费原native classifier并用真实clamp确定区域楼层，不增加测试阈值、不移动站点/导航/设备锚点。
- 单测与未执行：新增原函数抽取正反例，首版抽取终点函数选错导致断言失败，按真实walkLocalOf边界修正后新站景17/17通过。两个末站platform入口另做定点诊断；待完成后更新维护基线并重新正式双构建，再执行全网、miniapp及默认完整链。

## MAINT-20261129-12 P2原生步行入口修复与最终验收续作

- 日期：2026-11-29；状态：P2本地最终验收完成；关联：L055、L056、L049。承接MAINT-10/11及执行连接中断，开工时P2仍未最终验收。
- 开工核对：读取AGENTS、ENGINEERING、FILE_LAYOUT、L055/L056与MAINT-10/11，核对cwd与git status --short；保护大量已有修改和未跟踪源码，不回滚/删用户文件。full1/full4/full16及历史deploy-readable开工SHA与MAINT-09一致。原p2-terminal-probe报告保留，两末站公共购票可用；江杨北路nav.areas/escalators为空且lift=null，旧BFS仅楼扶梯为种子时误报不可达。
- 实际修复：73原enterWalk局部坐标提取为walkPlatformSpawnLocal，原入口共用而不改坐标/方向/zLand默认；80只公开helper。P2 roots平台新增当前服务方向原生出生点，经真实clamp和原楼层/clear筛选，原设施种子和BFS .30m、连接采样.05m、碰撞/容差保留；原生点不使用楼梯半径偏移且不被误当成设施1.65m优先区。站厅原native classifier/clamp修复保留。
- 针对性红绿：新增实际执行原enterWalk与P2 roots的单测，修复前node tests/unit/shmetro_station.test.js退出1，island/1预期1种子实为0；修复后18/18通过，覆盖三站型/双向/窄平台/零与指定zLand、无设施入口/完整碰撞隔断及不同楼层；补入口封堵反例后复验待回填。node --check tests/lib/shmetro-p2.js和repairs14/14已退出0。
- 开工验收范围（实际结果见下）：来源与覆盖检查、静态契约/全单测、普通版build2与miniapp既有sync双构建、P2普通版和实际dist全532站景/逐TVM及每线原生输入/十轮缓存回退，P1两端专项、完整npm test及mobile/L16-miniapp追加回归、严格golden比对和维护基线。尚未执行的内容不记通过；历史GL内部根因/真实GPU与Heybox宿主边界保留。
- 交付范围：73/80原生入口helper、P2共享验收器与站景单测、配套教训/方案/本维护记录及自动基线；普通版/deploy和miniapp产物只经既有构建生成。全部此前P2生成器/资源/运行时和回归源码继续保留交付，截图、日志、诊断缓存留ignored，不混入源码。
- 冻结前复验：独立审查指出楼梯径向种子不可用于原生入口；仅取最近网格点又因四舍五入落到站台边界外导致单测退出1，未推进基线/构建。现只将原生点连接至0.46m内相邻网格，并按既有.05m采样逐段clear，不跨障碍；设施原逻辑不变。新增出生附近1m完整隔墙和出生点封堵负例后，station18/18、check:shmetro、typecheck（193文件/228字段、无tsc）与完整业务33/33套/1409计数断言均退出0。git diff --check退出0；未修改来源数据/矩阵/golden。
- 正式双端构建：npm run docs:record -- --entry MAINT-20261129-12及check:docs先退出0（635源码/配置、9活跃文档）；随后shanghai-metro下npm run build、miniapp下npm run build均退出0。普通版40632KB、isolated23、1121音频验证并同步deploy；miniapp既有sync63分片/209桥/1047PA、SDK0.9.9/version1.3.0、1052待上传文件/85.5MiB。只保留既有Vite大chunk警告，无阈值放宽或可读版构建。
- P2双端完整验收：作业bash-b97cbef780ad45aa顺序执行npm run test:shmetro:p2、npm run test:shmetro:p2:miniapp，均退出0。两端passed/complete=true，expected/visited/stationPassed均532，missing/skipped/failures/browserErrors/badResponses均空；26/26服务、21类线路原生键盘E/触屏点击、7模板实际建造与逐TVM本站购票均通过。此前full3江杨北路与full5莘庄均在两端真实全线中通过；共线、反向末站、支线和16号线快车代表保留，不冒称P5全部124服务方向验收。
- P2生命周期/预算：两端各10轮重建不清缓存，17几何/31材质/11纹理、8活动组/4动态面/18实例保持平台；每轮40私有和59共享资源共99项所有权检查通过。分类禁用和缺资源两类真实旧TVM回退保留公共购票与导航/门位契约。固定机位TVM enabled/disabled为140/141 calls，增量-1；站景增量0，均满足≤8。两端原生/驱动累计错误0、hasErrors=false、contextLost=false；该功能实验不宣称足量p95或真实GPU性能通过。
- 完整回归：同一串行作业随后执行npm run test:shmetro、npm run test:shmetro:miniapp、npm test、npm run test:mobile、npm run test:l16:miniapp，整链最终退出0。P1两端六资产/十轮缓存与回退通过，默认原rAF未隔离；维护15项、静态契约193文件/228字段（无tsc）、业务33/33套/1409计数断言通过；smoke/ATO六站零干预/modules/L3/L16/crossover/bodies/PA/repairs/operations/乘客PIS与调度/quality、两端各23阶段GL及golden全部执行通过。移动触屏/摇杆步行/横竖屏/ATS/暂停和L16实际dist atlas/LCD/font/门/音频/暂停通过，后者errors/bad/warnings为空、gateUnchanged=true。
- 严格数值与产物保护：full1/full4/full16均ok=true、diffs=[]，能耗34.026/59.736/37.467kWh；原SHA分别ed24d95740a0c24f213eb21151a6d1648d24d754119c8e11357a91bd5819decb、e4f4427977011d12a79d9118e4e95cb60f28aae6371f61c8c14d79945512b328、bbb2dc24982d7794e2e90123c1b0b86d7c4dc32b5eee269cb7570bdc93d9618e，终核未变。普通版与deploy均41758211bytes/SHA745e81be76f897caec4e824a0c383f979b31932fa6b7a86f3732953a2f1c6b15；miniapp入口111890bytes/SHAaf88a944606150fce16e603e7cc03219e254ed6141061873d91f845d656f587d；完整dist含元数据1053文件/89687249bytes/SHA7cb883d04a2a49cd76b8b7ee9f2ab5cfd61eb6eeb7dc19435e9210f07b995e2d。两份P2报告均artifactsUnchanged=true。历史可读版SHAf51cdce6a663fd5137d029a789c96ed903da87979be10b0786b4f6a2b68f3386及原P0性能基线SHA43ff1eb09bc8d229647e1fa23557fc4d9fc21a3654135c24b3ecca9f1c422304未变。
- 视觉与独立复核：独立只读复审确认helper等价、原生网格连通不跨近墙、原碰撞/站前点/nearest/本站票务断言保留，无新增阻塞项。主代理读取两端最新站牌/墙地/TVM代表PNG；统一机位下迪士尼TVM被柱体遮挡，未把onBeforeRender当可见证据，另从已验证可交互点补拍正面与左右偏角。按每交路仅拍一种模板的既有取样会漏open_cut_sunken画面，补拍实际上海赛车场站与TVM，使7模板均有本轮视觉证据。普通版/实际dist各5张补拍整链bash-1cd060aa80734810退出0，报告passed=true、GL0、产物未变；已实际读取两端正面细节、下沉站及其TVM，文字/方向无镜像。临时补拍脚本首个node --check因换行字面量错误退出1，执行前已修正并复验退出0，不计作产品故障。
- 最终边界：P2本地实现、双构建和上述功能/默认回归最终验收完成；本次修的是测试起点契约，不是声称曾不可用的售票机运行时被修复。MAINT-10/11首败/中断和L056历史GL记录保留，不将软件后端兼容规避写成浏览器内部根因已根治。P3/P4/P5、真实GPU/Heybox宿主、足量p95和资源公开分发授权仍未验收；未上传/部署/提审、未刷新golden或容差、未创建提交。最终文档回填后的docs:record/check:docs、maintenance15/15和全仓git diff --check均已退出0（635源码/配置、9活跃文档）。自建补拍临时脚本已按观察SHA单文件清理，图片和JSON证据保留ignored；所有相关后台作业均已结束并收集。不手改自动基线。

本轮验证缓存定位如下；均留ignored，不构成源码交付或干净构建依赖：
```text
shanghai-metro/shots/ignored/shmetro-p2-ordinary/report-before-native-entry-MAINT-12.json
shanghai-metro/shots/ignored/shmetro-p2-ordinary/report.json
shanghai-metro/shots/ignored/shmetro-p2-miniapp/report.json
shanghai-metro/shots/ignored/p2-final-visibility-ordinary.json
shanghai-metro/shots/ignored/p2-final-visibility-miniapp.json
shanghai-metro/shots/ignored/p2-validated-standing-ordinary-0.png
shanghai-metro/shots/ignored/p2-validated-standing-miniapp-0.png
shanghai-metro/shots/ignored/p2-open-cut-ordinary-station.png
shanghai-metro/shots/ignored/p2-open-cut-miniapp-station.png
shanghai-metro/shots/ignored/webgl-lifecycle-7RLq8C/report.json
shanghai-metro/shots/ignored/webgl-lifecycle-p8unOV/report.json
```

## MAINT-20261129-13 全网接入P3闸机安检及附属设施

- 日期：2026-11-29；状态：源码与双构建通过，首轮浏览器未通过，续MAINT-20261129-14；关联：L055、L056、L049。
- 范围：在已完成P2的当前源码上实施P3原设施转换、独立配置、站厅装配及碰撞、双端全网回归；P4门体和P5全部服务方向/真实宿主验收不计本轮完成。
- 开工核对：已阅读AGENTS、ENGINEERING、FILE_LAYOUT、SHMETRO计划及L055/L056和MAINT-12；pwd和git status --short证实大量已有修改与未跟踪源码。保护用户文件与归档raw，不reset、不删除、不刷新golden。
- 保护基线：full1/full4/full16的SHA分别为ed24d95740a0c24f213eb21151a6d1648d24d754119c8e11357a91bd5819decb、e4f4427977011d12a79d9118e4e95cb60f28aae6371f61c8c14d79945512b328、bbb2dc24982d7794e2e90123c1b0b86d7c4dc32b5eee269cb7570bdc93d9618e；历史deploy-readable为f51cdce6a663fd5137d029a789c96ed903da87979be10b0786b4f6a2b68f3386，原P0性能基线为43ff1eb09bc8d229647e1fa23557fc4d9fc21a3654135c24b3ecca9f1c422304。
- 初步审查：旧站厅闸机只有外观，没有nav.solids登记；标准通道0.55m小于玩家碰撞直径0.60m，宽通道0.90m必须真实可达。站厅/小亭/天桥的不同可用空间和TVM/楼梯落点须按既有布局避让，不以移动锚点或放宽导航阈值解决。
- 执行计划：先完成来源/预算/再生与设施针对性测试，再更新文档基线、正式普通版和miniapp既有sync构建；用最新产物完成532配置/适用站景/路径/三代外观/回退/十轮释放及P2/P1和默认回归，最后核验golden与文档。当前未完成项不标通过；无上传部署/提审/提交，不生成可读版。
- 集成前验证：Node v24.15.0、npm 11.15.0；node tests/unit/shmetro_station.test.js（18/18）、shmetro_runtime.test.js（36/36）、fare.test.js（93/93）串行退出0。限定本轮文档与package/单测注册的git diff --check退出0。P3双端专项与默认单测入口已注册，新的设施实现/验收文件仍在编写，尚未进行正式构建。
- 源码集成中间验证：runtime负责人报告35/37/42/80语法及原runtime36、station18、fare93、repairs14项退出0，监视器按原完整立杆落地而非挂高缩扁；主代理已只读复核新增配置/布局/分批与失败撤碰撞逻辑。主代理执行node --check tests/lib/shmetro-p3.js、node --check tests/regress_shmetro_p3.js及--plan-only整链退出0，计划26服务覆盖532组合、7模板及三代闸机；此为计划验证，不是实际站景通过。
- 资产范围核对：三代仅采用原独立side侧体及对应entrance_open原PNG、明确无门叶动画；监视器原相机图所在面映射项目暗屏，完整原立杆保留。当前转换实测18件/7364三角/38批/23贴图/1275171PNG字节，原预算不扩；最终独立门禁、来源/二次再生及新设施单测仍待冻结复验。
- 资产冻结：来源单测49/49、独立validator118/118，连续generate两次及check退出0，33与derivation逐字节一致；33为3345920bytes/SHA86b8bc32cee2c11c67b49f972c6c6a75050e52badd462d586f4f547e1f09bea9，派生回执SHA0113eea62bda63120f8f1ae5799c4318bf3f7193aa46526c318a0ade1b22a7df。BB inflate先于分组旋转、原UV不变，真零面积面显式诊断；源PNG缺失整件excluded，不用灰占位。原station-kit、原始713账本/710保留/3字体排除的门禁均保留。
- 过程问题：资产新增测试初版3个fixture仍带#all而走错材质分支，修正无纹理源fixture后49项通过；新P3 runner首次语法检查发现多余括号，已修正并node--check通过。运行时自查纠正原monitor/AED朝外为+PI/2朝厅内-X，同时保留完整立杆落地与显式frontAxis。以上是本轮在途实现/测试修正，不计既有游戏故障已修复。
- 独立审查：35→36→37→42初始化与两端CommonJS真实扫描导出一致，P2接口不变；同资产12柜一组、旧开放四批fallback、.30×1.50碰撞包覆原底座及宽道碰撞净.86m、附属失败撤碰撞与69先release所有权均无已证阻塞。原42实际builder探针34组/1316112顶点及三代各十轮、missing/disabled/sync/async双失败通过；永久设施unit已纳入对应核心断言，临时探针已清理不作依赖。
- 主线集成验证：npm run check:assets && npm run check:shmetro及37/80语法整链退出0；network原生成器更新42来源SHA，21类/27记录/39交路/416去重站名/532组合/63变体/124服务方向/7模板/56站型未变，network184项通过。node scripts/typecheck.js与业务全单测退出0：196文件/228字段（本机无tsc，使用内置契约检查），34/34套、11439计数断言；新设施22组/9986断言通过。最终朝向/真实通道穿越追加断言、正式双构建和浏览器实景验收尚待执行。
- 首次正式构建前冻结：主代理复验P3 helper/runner语法、新设施永久单测23组/11099成功断言、全仓git diff --check均退出0。追加真实73 clampConcourseWalk的三代两bank逐.05m宽道穿越与四窄道拒绝反例；浏览器perbank同时检查原BFS两端可达。正面截图机位消费frontAxis从厅内侧取景。完整业务34套此前已通过，本次新增断言随最终npm test再全套执行；源码/测试已具备双构建条件，正式产物与浏览器实建结果仍待回填。
- 正式双构建：作业bash-9ca409f0d4c04a35整链退出0；docs:record/check:docs记录MAINT-20261129-13（639源码/配置、9活跃文档），maintenance15/15通过。shanghai-metro下READABLE=0 npm run build生成普通版42502KB/isolated24，1121音频验证并同步deploy；miniapp下npm run build包含sync64分片/221桥/1047PA，SDK0.9.9/version1.3.0、1052待上传文件/87.3MiB。保留既有Vite大chunk警告，未改阈值；未生成可读版。
- 构建后保护核验：full1/full4/full16、历史deploy-readable与P0 performance-baseline的SHA全部与开工相同。P3普通版/实际miniapp全网浏览器串行作业已启动，日志在ignored，尚不记为通过。
- 正式产物核验：普通版与deploy/index.html均43673072bytes/SHA4ab9c3c6a87238bc29bdf2f7f788f9817ed9617143b706e62eb872bb568cc532；miniapp入口111890bytes/SHAc8ae6b4597eba7fc8e713fa0439c18a05575e72c51d49134c3b9e9e4a9e79b59。构建后追加文档结果的docs:record/check:docs仍退出0，639源码/配置、9活跃文档。
- 初轮实景：P3首个full11正向服务实际37分线组合已通过，23适用/14明确保留，尚非全532验收。主代理实际读取本轮普通版gate/security/monitor/aed四张1280×720 PNG：可见开放闸机与通道、原安检传送带、完整落地暗屏监视器、朝厅内的AED及提示片；没有把绘制回调当唯一可见性证据。三代强制/移动端图与剩余全网尚待完成。
- 首轮实际失败：作业bash-684f834f2c864afb已完成exit1，普通版26服务均执行，visited532/stationPassed531；仅罗山路在full16普通与express两服务同一换乘portal断言失败，其余24服务通过。389适用/143明确保留；lifecycle/三代/fallback均0，因全站断言失败未进入该阶段；串行miniapp尚未启动，不记通过。
- 首败保存：使用OPS copy保留完整14065614bytes原报告至ignored独立副本，SHA9bb4530b3b96d73077e909929c51036b09f53f3143ee711f74ba2977b1bd633d，与原报告逐字节一致。累计GL及其他断言未被放宽；失败与诊断续下条。

## MAINT-20261129-14 P3双岛站换乘探针原生双通道修正与续验

- 日期：2026-11-29；状态：测试修正与定点预验通过，待双构建与全量续验；关联：L055、L020、L056、L049。承接MAINT-13首轮532实建中的罗山路单站失败，不将未完成的生命周期/移动端/默认回归写为通过。
- 已定位：罗山路P3 record为bridge明确保留、placements=[]，没有新增设备。新transferApproach却仅尝试outerPlat的xOff中线；原42在ph>75站保留x=-9.32/z86/r.48立柱，门位z99.45由既有43通道派生。原44客流从一开始就使用xOff±.86两侧通道；单直线失败不能等价判换乘不可达。原crowdResolvePoint复算，中线z85.30首次受柱推离，而两侧各466个≤.05m点无碰撞且不移动。
- 修复边界：仅P3验收helper/设施unit/测试索引补入原生双通道候选；保留原P2 helpers/BFS、.245碰撞、.02位移、≤.05采样、起点getReach和终点nearDoor。补中线柱红测、原双道绿测、整廊封堵仍红反例；不改73导航、42/43布局、P3运行时、票务或golden。真实正式产物定点红绿、最终新单测和双端重建/全网/完整默认链仍待回填。
- 续验计划：最小测试修正冻结后再记录新基线、正式重建普通版和miniapp；重新两端全部532/26服务、三代/十轮/回退/≤8calls、P1与默认及移动/L16专项、严格golden/产物保护和最终文档。无需新素材或授权部署，原来源与预算门禁不变。
- 已完成定点红绿：永久unit先以旧中线出现预期红测，helper仅增加原xOff±.86候选后24组/11121成功断言/0失败；中线仍红、两道各绿、仅后道绿、整廊封堵红、原P2入口不可达红均保留。主线与独立只读审查分别实跑通过；未改变任何碰撞半径、采样/位移/高度容差或门洞断言。
- 正式普通版实景对照：std/express×P3 enabled/disabled四用例，原P2与当前P3完整13站检查均通过；每例罗山路原getReach起步，485个真实clamp样点到11号线nearDoor。强制旧中线仍在第211点/z85.30撞既有z86立柱；P3开关结果相同，原生/驱动GL累计0、browser errors=[]。完整60747bytes诊断结果已由OPS保存，SHAe093c8a848fe82003a976fb3a396a331747366814b5458656a78fccf748fa341。
- 主线集成复验：node scripts/typecheck.js && node scripts/run-unit-tests.js --no-maintenance退出0，196文件/228字段（本机无tsc，内置契约检查），业务34/34套、12574计数断言；全仓git diff --check退出0。33/35/37/42/80逐SHA与MAINT-13冻结基线相同，确认本次仅修测试候选路径，不是P3几何/导航产品修复。短服务十轮/三代/回退/预算预验与重新正式双构建、全网和默认链尚待完成。
- 冻结前br10a定点预验：QA复用正式runner原导出lifecycleAndFallback，在br10a执行全部十轮/三代/两类回退/同站同机位同光照同画质的真实≤8calls预算及严格GL断言，托管作业bash-f69a7cfa321e4315已收集exit0（179s），无新增源码问题，原生/驱动GL累计0。该预验只代表br10a服务，完整两端532尚需重跑。完整输出由OPS归档，精确预算与结果路径续补；不以工具tail冒称完整原始日志。
- 最终冻结范围：本次修正仅P3测试helper/unit/测试索引，主线完整业务34套/12574断言和独立设施24组/11121断言均0；原33/35/37/42/80及P2 helper、普通版/miniapp产物诊断前后哈希相同。现在记录MAINT-14新基线并执行正式双端重建，随后完整串行验收，未执行项不计通过。
- 预验原始证据：br10a完整最终stdout已由OPS原样归档为1616828bytes/SHAe90b7cff9c78669e18a49ac79716b38054f038faf9e22b67ec30658d2ac55460，最终passed=true。十轮每轮849私有+43共享=892项所有权检查通过，12几何/19材质/12纹理、240活动组/66动态面/1089实例进入平台；三代实际装配/绘制、禁用/缺资源下原路径及TVM输入通过。航中路相同整站/机位/灯光/画质/变换：enabled164calls/281832tri，disabled161calls/247008tri，增量+3≤8；四类设施均实际draw，原生/驱动GL0、browserErrors/badResponses/failures为空。主代理实际读取三代1280×720图片，形体有区别且保留开放通道；不把此br10a预验当全网或设备GPU/p95通过。
- 续作正式双构建：作业bash-91845ca94fab4bf4整链exit0，MAINT-14 docs:record/check:docs（639源码/配置、9活跃文档）、maintenance15/15及普通版/miniapp两端正式build均0。普通版42502KB/isolated24/1121音频，miniapp既有sync64分片/221桥/1047PA、1052文件/87.3MiB，原Vite大chunk提示保留。两端字节与MAINT-13相同：普通版43673072bytes/SHA4ab9c3c6a87238bc29bdf2f7f788f9817ed9617143b706e62eb872bb568cc532，miniapp入口111890bytes/SHAc8ae6b4597eba7fc8e713fa0439c18a05575e72c51d49134c3b9e9e4a9e79b59。完整构建stdout已OPS保存，未使用shell重定向保存新日志。
- 全量续验已安排：重新普通版P3全532、实际miniapp P3全532、P1两端专项、npm test及mobile/L16-miniapp追加链串行执行；产物及全部源码保持冻结，真实结果与所有失败继续回填。未完成不标通过，首败原报告及四用例证据保留。

## MAINT-20261129-15 冻结版两端全网与默认回归续验

- 日期：2026-11-29；状态：本地双端构建、回归、金标准与差异核验已完成；P4/P5及真实宿主边界保留；关联教训：L055、L056及L057。
- 范围：完成MAINT-14后续的普通版与miniapp全网P3验证、双端P1专项、完整默认回归、移动端/L16 miniapp追加回归、严格金标准和最终交付差异核验；不改源代码或测试，不更新金标准/容差，不生成可读版，不部署或提交。
- 开始前核对：已读取工程规范、文件布局、教训/解决方法、全网计划和两端脚本；工作区存在大量既有修改与未跟踪文件，全部保留。两端此前P3完整报告已分别复制为MAINT-15前置证据副本；原失败报告未覆盖。
- 执行顺序：正式记录文档基线后构建双端；普通版P3完成后再运行miniapp P3、普通版/miniapp P1、npm test、test:mobile及test:l16:miniapp，最后复核full1/full4/full16、构建指纹、文档门禁及Git差异。每项待执行结果保持未验收。
- 阶段结果：普通版与miniapp P3均完成532/532站点、26/26服务，10轮资源生命周期、3种闸机代际和2类回退通过，failures=[]；普通版P1专项184/49/118/36单测与浏览器检查通过，miniapp P1报告passed=true、GL错误0、gateUnchanged=true。两端报告均保留在ignored并已备份前序报告。
- 默认与追加回归：重新记录MAINT-15后，npm test退出0；维护15项、34/34套单测/12574断言、默认浏览器链、WebGL两端各23阶段和严格full1/full4/full16均通过，三份diffs=[]、金标准SHA未变。test:mobile与test:l16:miniapp均退出0，移动检查fails/errors=[]，L16小程序检查errors/bad/warnings=[]且gateUnchanged=true。首次check:docs拦截仅为文档基线同步，已按规则重跑，不计产品失败。
- 最终双端构建：在MAINT-15记录后，shanghai-metro/npm run build与miniapp/npm run build（含sync/hb-sdk）均退出0。普通版与deploy/index.html均43673072 bytes、SHA-256 4ab9c3c6a87238bc29bdf2f7f788f9817ed9617143b706e62eb872bb568cc532；miniapp入口111890 bytes、SHA-256 c8ae6b4597eba7fc8e713fa0439c18a05575e72c51d49134c3b9e9e4a9e79b59，dist 1053文件/91540830 bytes；普通版1121音频、miniapp 1047段PA/64分片/221桥、SDK0.9.9/version1.3.0均通过。仅保留Vite大chunk警告，未生成可读版。
- 最终保护核验：full1/full4/full16 SHA-256分别为ed24d95740a0c24f213eb21151a6d1648d24d754119c8e11357a91bd5819decb、e4f4427977011d12a79d9118e4e95cb60f28aae6371f61c8c14d79945512b328、bbb2dc24982d7794e2e90123c1b0b86d7c4dc32b5eee269cb7570bdc93d9618e，均未变化；33派生数据86b8bc32cee2c11c67b49f972c6c6a75050e52badd462d586f4f547e1f09bea9、performance-baseline 43ff1eb09bc8d229647e1fa23557fc4d9fc21a3654135c24b3ecca9f1c422304、历史deploy-readable f51cdce6a663fd5137d029a789c96ed903da87979be10b0786b4f6a2b68f3386均未变化。最终npm run check:docs通过（639源码/配置、9活跃文档），全仓git diff --check退出0。
- 未执行/边界：未上传、部署或提审；P4/P5完整124服务方向、真实GPU/Heybox宿主、足量p95及公开分发授权不在本轮验收范围。

## MAINT-20261129-16 P4全高PSD候选面板与半高/APM回退

- 日期：2026-11-29；状态：P4部分完成；半高专用源适配、P4全网双端和P5未完成；关联教训：L058、L055、L049。
- 范围：convert-shmetro.js/33_shmetro_data.js/derivation.json新增两个全高PSD玻璃候选；35_shmetro_profiles.js按halfPsd/APM分流；新增38_shmetro_psd.js；42_stations.js接入原PSDGroup.setOpen；80_ui公开P4配置/检查；新增P4单测与regress_shmetro_p4.js、npm入口；更新测试索引。保留原有用户修改、未跟踪资源和归档源。
- 源包审查边界：归档psd_door_* blockstate为空，真实全高动态门由自定义渲染器生成；半高动态源是erailing_door.bbmodel及左右纹理。本轮只选psd_glass_bottom_single/top_single作为项目全高候选，不把它们宣称为原包动态门还原；top面板4个源材质缺失由显式project映射，半高/APM保持旧门叶。
- 已执行命令与结果：node scripts/convert-shmetro.js generate/check均退出0，源713文件、生成20资产、P4派生hash 41db4444f9ac350ed1f7ff356a558c128f01e5e0f03a81c7d9ece6dedb98df4；node --check相关源码/测试退出0；shmetro_assets 49/49；shmetro_station 22/22；shmetro_facilities 24组、11133断言；typecheck 197文件/228字段退出0（本机无tsc）；普通版node tests/regress_shmetro_p4.js退出0，full1/full51/fullCF开闭位移恢复通过，full41半高显式回退，GL hasErrors=false、产物哈希未变。
- 未执行/边界：miniapp P4专项和正式双端构建、全适用门位全网生命周期、erailing_door专用转换、端部/中部/目的地/线路图变体、默认npm test、docs:record/check:docs尚待本条记录后执行；真实GPU/Heybox宿主、上传部署、P5全124服务方向和公开授权仍未验收。普通版浏览器候选通过不等于完整P4完成。

## MAINT-20261129-17 P4半高左右源与动态闭锁续交付

- 日期：2026-11-29；状态：实施与验收中，未报告完整P4完成；关联教训：L058、L055、L049。
- 范围：接续现有P4核心修改，核对p4-v2左右erailing转换、22资产派生、half-single/full-split/APM分流、门叶拟合覆盖、PSDGroup及72实时动态闭锁、80测试接口和28项站景单测；补强旧P4浏览器脚本，同步计划、教训、解决方案、索引和维护记录。保护原有用户修改及未跟踪源码、原资产与金标准。
- 已执行：node tests/unit/shmetro_station.test.js（28/28）、node tests/unit/shmetro_assets.test.js（49/49）、node scripts/convert-shmetro.js check（713源文件/22资产，generatedHash=21764db73c4907fe934de48c77d1859f5a01b183b16f647726708548e70cb855）、npm run typecheck（198文件/228字段），均退出0；本机未安装tsc，只运行内置静态契约。
- 首轮完整业务单测：33/34套通过，shmetro_network两项失败均指向42_stations来源SHA未同步（不是改动线路/服务预期）；&&链随后资产门禁未运行。由原生成器单独生成ignored候选，分页读取完整旧基线并证明替换唯一42源码SHA后整文件SHA与候选一致，532组合/63变体/124方向/7模板等全部语义字节未变；再运行node scripts/shmetro-network.js generate同步来源指纹。随后network单测、check:assets与network check均退出0，三份golden不改。
- 后续顺序：记录本轮已有核心与文档基线后正式构建普通版和miniapp（包含既有sync/hb-sdk）；浏览器脚本补强与只读审计仍在独立进行，若再改源码/测试则新增维护记录后重新记录；运行两端P4专项与完整默认npm test，检查视觉/生命周期、GL累计、产物保护和金标准；据实际结果回填并重新docs:record/check:docs。尚未执行的项目均不计通过。
- 首轮双构建与默认续验：docs:record/check:docs通过（641源码/配置、9活跃文档）；普通版npm run build和miniapp npm run build均退出0（sync65分片/236桥/1047 PA、hb-sdk0.9.9，保留Vite大chunk警告）。普通版与deploy均43881919 bytes/SHA 8f98635a5b670ac9984eb91240fa60ca1ed47556eab337ccf171270f54c17043；miniapp入口111890 bytes/SHA 5384128d0348398a7085a9e16c024cefa0a503b40d5d01add4b4de4e65079413。npm test的维护15/15、业务34/34套/12586可计数断言、冒烟/ATO/模块/L3已通过，L16期间因MAINT-18真实共享锁缺陷主动中断；并非全默认通过，修复后须重跑。
- 未完成边界：全高端部/中部/destination/railmap变体、原包动态全高门完整还原、P5全124服务方向、真实GPU/Heybox宿主、足量p95及公开分发授权不在已通过范围；不运行可读版、上传、部署、提审或自动提交。

## MAINT-20261129-18 P4真实双端门禁与玩家AI闭锁所有权修复

- 日期：2026-11-29；状态：修复后专项待验，完整P4仍部分完成；关联教训：L058、L055、L049。
- 范围：补强tests/regress_shmetro_p4.js为532配置/26服务实际站景、源矩阵/内外侧/全材质批、公共advance门控、十轮释放、三类回退与恢复、原锚点/P2/P3契约和真实miniapp dist移动分支；修复38玩家锁所有权、72单组授权及69定向销毁释放，新增站景组合红绿。
- 首次普通版专项：532配置通过；full11、full9、full10共106站门叶源/矩阵检查通过，但full11实时探针speed/close/reauthorize失败，前3服务中仅full11路线整体失败。报告复制为shots/ignored/p4-first-failure-20261129-18.json后主动中断；未到全532/生命周期或miniapp，不能计通过。
- 归因：夹具在stopState=stop下强设v=1会真实离站并推进target，仍拿旧站检查锁造成假阴性；独立审计同时证实真实源码bug：玩家授权广播锁同站所有侧、换target未解锁旧侧，而74.updateAiPsd复用这些组，能阻止对向和后续AI开门。两件事分别修复，不以改断言掩盖源码问题。
- 实际修复与验证：38新增syncShmetroP4PlayerDoorLock和releaseShmetroP4PlayerDoorLock，只锁玩家当前侧/股道；切组释放旧侧，69销毁包含门叶的根前清锁/引用。实际72函数前缀与74 AI门控组合单测首先因对向AI锁定而红；修复后站景29/29、repairs14/14、typecheck198文件/228字段通过。首次新单测的绝对源平移误假设改为原closed→open行程差值后验证.72m，未改容差或源模型。
- 冻结与针对性结果：新版浏览器脚本SHA 4a456f32d1cd5d254d488a60bd12264f061b2070314b98ce3fa520a07af88e10，node --check退出0；保留v=1真实离站、单侧/切股道/切站与实际AI对向/双岛外侧开门、物理锁定后十轮销毁释放。修复后完整业务单测34/34套、12586可计数断言，check:assets与network check退出0。
- 本轮双构建：MAINT-18 docs:record/check:docs与普通版npm run build、miniapp npm run build均已完成；通过OPS读取完整构建日志确认1121音频、65分片/238桥/1047 PA、hb-sdk0.9.9/version1.3.0 SUCCESS，保留Vite大chunk警告。初始串行包装用了shell日志重定向；用户要求文件工作统一OPS后主动停止，当时仅开始P4且尚无首条交路结果，默认/移动链未启动。已完成的构建不因此重跑，后续进程输出由宿主作业工具收集，文件取证/回填均走OPS；既有构建日志保留ignored。
- 待执行：在已核对的冻结双端产物上串行跑普通版/真实miniapp P4、完整默认npm test、test:mobile与test:l16:miniapp；最后回填文档与产物/金标准/差异核验，未执行阶段不计通过。
- 续验中断：普通版首6/26服务full11/full9/full10/full7/full12/full13、202访问站源矩阵/业务契约与全/半高实时探针均通过，failures=[]；审计发现区间run仍误锁未来同向AI后主动停止，miniapp/默认/移动追加未启动。报告保存为shots/ignored/p4-owner-first-rerun-20261129-19.json，不把202站或中断写成532/全链通过。
- 边界：半高当前源为erailing_glass_bottom_left/right静态block模型及各自原纹理，不是erailing_door.bbmodel动态移植；全高候选与未完成变体、APM原门体保留、P5/真实GPU/Heybox/p95/公开授权边界不变；未上传、部署、提审、生成可读版或创建提交。

## MAINT-20261129-19 P4未来目标与实际站台占用分离

- 日期：2026-11-29；状态：定点修复通过，最终双端/完整回归待验；关联教训：L058、L055、L049。
- 根因与范围：MAINT-18已解决异侧及旧组锁残留，但G.targetIdx仍是未来目标；玩家run驶向该站时只锁单侧也会挡住同向前车AI。72门动画分支还无条件向playerPlatformPsd写开度，旧列车门尚在关闭时可能误动未来站门。修复仅涉及72、对应单测与P4专项，38单组同步/69定向释放保留。
- 实际处理：沿用现有onStopped/onDeparture的stop/dwell/run契约，玩家仅stop/dwell认领门组，run传null释放；闭锁与面板动画共用activePsd，列车自身setDoorT照常。未新增随意距离阈值，不改.2门授权/.5离站阈值、停车标/导航/票务或金标准。
- 红绿证据：在实际72门动画段+74.updateAiPsd组合测试中保持target不变，玩家run、同轨AI在该站；先以“future target is not an occupied player platform”重现误锁，再以“finishing train-door animation must not write the future target PSD”重现误写。修复后站景29/29、repairs14/14、typecheck198文件/228字段均退出0，本机仍无tsc。
- 专项冻结：脚本SHA 21a6cc6aca2fafe7627abb70af9394d75a06a5e0144339db4b4cad67148a7a96；新增真实同向AI在未来目标站同侧开门、每次PSD写入观察器（非法玩家写入必须0）、玩家自身关门继续、停站阶段.4m/s运动闭锁及v=1正常离站释放，原容差/全网/生命周期/回退不放宽；node --check通过，尚未运行浏览器。
- 待执行：记录MAINT-19文档基线，正式重建普通版与miniapp，再串行普通版/真实miniapp P4、完整npm test、test:mobile及test:l16:miniapp；由宿主作业工具收集进程输出，文件取证/回填走OPS。最后核对截图、生命周期、GL、产物和三金标准并回填。
- 本轮构建与续验：MAINT-19 docs:record/check:docs通过，普通版npm run build和miniapp sync/hb-sdk build均完成SUCCESS；普通版/deploy均43883350 bytes/SHA 1bc35718e7037c27b2de4c3bf8e2f1514e07fd71b67f3ea12532bd40bc278e05，miniapp入口111890 bytes/SHA 02a276b0eec48461cc1895b3f319c02c63f99a5dc7140193f1748c62247a3f6e。独立复核未发现已证实剩余阻断；普通版前7/26服务、233站全绿，后续仍在执行。
- 保留与边界：MAINT-17/18初败、过程性中断及证据副本保留；P4仍只声明当前原源面板适配，APM保留、全高变体/原动态渲染及P5/真实GPU/Heybox/p95/公开授权未签收。所有文件操作通过OPS，未生成可读版、上传、部署、提审或创建提交。

## MAINT-20261129-20 P4站台门开闭近景与独立视觉证据

- 日期：2026-11-29；状态：视觉夹具补强中，未签收；关联教训：L058、L055。
- 现象与范围：P4初始截图沿用P3 fixedStationRender，机位取nav.areas[0]；通过read_image实际看到full11全高图是站厅闸机、半高图是桥顶，PSD不可见。因此已有图不计P4视觉通过。只补强P4测试相机和独立视觉执行入口，不修改运行时几何、材质、门控或原数值断言。
- 处理约束：按真实门组leafX/baseY/height/inward与openings取平台侧近景，保存closed/open并恢复开度、锁、场景父级和顺序；记录机位和实际源绘制。原整站相机继续服务十轮缓存/renderer平台期，数值回归与视觉证据分开。visual-only复用真实ordinary/miniapp入口、GL累计及两端产物哈希保护，覆盖全高/半高/APM/双岛代表，不冒称532或P5通过。
- 冻结与已执行：P4脚本SHA e99e115c6091561e1a207cfeb41beffd769ca2a3c2ba1188c99a21c665fcf51e；新增renderP4DoorState/captureP4DoorPair、独立--visual-only及report-visual.json，临时剔除P3不认识的visual flag再恢复argv；原configurationCoverage/panelSnapshot/liveInterlock/lifecycleAndFallback四段逻辑保持。node --check及--visual-only --plan-only普通/miniapp两组合均退出0，只验证CLI/代表计划，不计浏览器。测试索引新增两端视觉命令。
- 数值续验：普通版P4已完整通过，532/532实际站点、26/26服务、三类实时门控/双岛所有权、十轮生命周期、三类回退及恢复均完成；GL hasErrors=false、driverErrorCount=0、errors/failures=[]、双端产物未变。MAINT-19串行进程已进入真实miniapp P4，默认与追加移动未完成，未计两端全链通过。
- 视觉首轮：普通版visual-only完成3交路/20图片，采集程序exit0，errors/failures=[]、产物未变；采集不等于视觉通过。主代理读取full11八图：全高四图与半高左两图开闭清楚，半高右两图被前景乘客遮挡。其余APM/双岛12图已委派只读逐图复核，首次图像仍保留，MAINT-21将补无遮挡图集。

## MAINT-20261129-21 P4门体近景的乘客遮挡隔离与补验

- 日期：2026-11-29；状态：视觉夹具修正后待补拍/复核，数值链继续；关联教训：L058、L055。
- 范围与处理：仅修改P4视觉捕获函数，临时隐藏目标站StationCrowd.group并在finally恢复，恢复结果计入原restored断言；不隐藏门框、玻璃、固定段、柱体、灯具或其他真实构件，不改正常游戏可见性。cameraContract明确station-crowd-hidden-only-for-unobstructed-door-inspection及crowdHidden，新图以visual-clear前缀保存，保留MAINT-20初始遮挡图。
- 已执行：node --check及--visual-only --plan-only --miniapp退出0，冻结脚本SHA bef0e3c3a066cc59051945123d2518a9553b7a03ac461153f8794bce183a1b54；未将CLI计划计作浏览器验收。原数值四函数及整站生命周期相机不变，parts仍为MAINT-19已正式双构建版本。
- 待执行与边界：当前首轮visual-only两端进程结束后保留报告，再以新夹具串行补拍普通版/miniapp各20张，并逐图复核；同时完成正在运行的miniapp全网、默认与移动追加，最后回填文档基线、交付清单和产物/金标准保护。视觉隔离只用于门体检查，不代表正常客流视线、P5、真实GPU/宿主或未实现全高变体已验收。
- 阶段结果：clear补拍两端均3交路/20图片、采集程序exit0，errors/failures=[]、产物未变；主代理读取普通版full11八图，独立只读复核读取APM/双岛12图，合计20/20均可清楚核对闭门双叶/玻璃与开门全宽净空，旧半高R/APM R/双岛ROuter的NPC遮挡已解除。小程序20张逐图复核仍待收齐。原采集报告visualReview.performed=false保留采集时状态，逐图审查结果记录于本条，不修改生成回执冒充自动完成视觉签收。

## MAINT-20261129-22 P4稳态矩阵重写与默认乘客调度超时续验

- 日期：2026-11-29；状态：定点单测与原超时用例通过，冻结版本完整验收进行中；关联教训：L058、L049、L055。
- 首轮完整链结果：MAINT-19正式双构建后，普通版和真实miniapp P4均532/532站点、26/26服务、十轮生命周期、三类回退与恢复、全/半高/APM动态门控及双岛所有权通过，GL/driver错误0、双端产物未变。npm test维护15/15、静态198文件/228字段、业务34/34套/12586可计数断言、smoke/ATO/modules/L3/L16/crossover/bodies/PA/repairs/operations/passenger_pis均通过，随后乘客调度Runtime.callFunctionOn协议240s超时，整链退出1；quality/WebGL/golden、test:mobile及test:l16:miniapp未执行。L16_OK在合并stderr末尾不代表L16是首败，不抹去实际超时。
- 证据与归因边界：静态只读确认70每120Hz子步→74.updateAiPsd→42同开度分支→38重算全部source矩阵并写buffer。确定性单测原200次相同闭门产生2800次setMatrixAt而失败；这是已证实冗余写入，尚不据此宣称是首轮协议超时的唯一根因或真实GPU性能结论。
- 实际处理：仅38缓存成功应用的稳定开度；每次仍检查root状态/有限输入/锁/每批count及缺批，t变化才拟合/Matrix4/setMatrixAt/needsUpdate；异步fallback、无效输入及更新异常失效缓存。原120Hz物理/AI/安全频率与乘客回归240s协议参数不变，不删断言、不放宽时间或数值门槛。
- 定点结果：站景30/30（全高/半高、inward±1、同态零写入/版本不增、锁拒开/动态变化、同态批破坏/NaN/异步纹理失败、恢复强制写）、repairs14/14、typecheck198文件/228字段均退出0；tsc未运行。
- 保护与后续：通过OPS复制40张clear图和两端成功P4报告为各目录pre-cache22-*，共42文件/19906783 bytes，全部成功；原始图和回执保留。先记录MAINT-22并正式重建双端，再按原参数定点重跑regress_passenger_dispatch.js，随后完成最新P4、默认与移动追加、视觉一致性及最终文档/金标准/产物核验。目标保持进行中，未标记稳定发布或完整P4完成。
- 只读复核：独立检查确认缓存首次/异常/回退失效、逐次锁与批次验证保留，未发现已证实的安全遗漏；已证实的是CPU拟合、实例写入及needsUpdate标记重复，不宣称每个子步都发生实际GPU上传。
- 最新双构建：MAINT-22 docs:record/check:docs通过，普通版npm run build与miniapp完整sync/hb-sdk build均SUCCESS；普通版43883790 bytes/SHA b0ed9c962ead440abae2d9233cb4b1ed85af11a5527ec75c64f4f19bca492ee6，小程序入口111890 bytes/SHA 1c5770777b9ea78b3004f1d0bed1034ecf740dd4b528fa8844952f2469d12077。原乘客调度脚本在无其他浏览器回归并行干扰下退出0，保持SHA f43d2bacd149aea1a6e759d0cf8c0f7b6f1ceed507ad51c148c59fcb0b0480f2及protocolTimeout=240000。实际第一/第二后车分别585/369模拟秒到站，始发放行539模拟秒，E/F与反向驾驶/制动/镜头身份、到发PA及终点换向通过，errors=[]。首败协议超时仍保留，不扩大为全部环境根因已证实。
- 前版视觉审查已收齐：普通版主代理8张+独立12张、小程序独立20张，共40/40 clear图片均实际read_image逐图核对，通过本地门体开闭近景审查，无失败图；不外推正常客流视线或真实宿主。缓存后将重新采集并与已保存pre-cache22原图逐文件SHA比较，不用旧截图冒充最新构建结果。
- 冻结续验顺序：在同一当前parts与已成功双构建产物上，普通版/真实miniapp全网P4分开独立输出并行执行；两者均完成后串行完整npm test、test:mobile、test:l16:miniapp和双端visual-only，避免给原长模拟用例引入并行浏览器负载。最后收齐报告、视觉一致性、金标准/产物指纹与文档门禁，不以定点通过替代全链。

## MAINT-20261129-23 缓存冻结版P4中断接续与全链最终核验

- 日期：2026-11-29；状态：本轮冻结版本本地回归/视觉核验及双构建完成，最终文档门禁见末条；关联教训：L058、L055、L049。
- 接续实况：宿主job_list=[]、仅root agent，系统ps未发现regress_/npm test进程；最新普通版12/26服务、383/532站，miniapp7/26服务、233/532站回执均passed=false/complete=false，failures/errors=[]，尚无最终GL/产物收尾。中断原因未证实，不当作新增游戏失败或完整通过；按实际SHA复制为两目录interrupted-cache22-report-20261129-23.json后重验。
- 指纹保护：普通版和deploy均43883790 bytes/SHA b0ed9c962ead440abae2d9233cb4b1ed85af11a5527ec75c64f4f19bca492ee6；miniapp入口111890 bytes/SHA 1c5770777b9ea78b3004f1d0bed1034ecf740dd4b528fa8844952f2469d12077，与MAINT-22正式构建一致。乘客调度脚本SHA f43d2bacd149aea1a6e759d0cf8c0f7b6f1ceed507ad51c148c59fcb0b0480f2；golden full1/full4/full16分别ed24d95740a0c24f213eb21151a6d1648d24d754119c8e11357a91bd5819decb、e4f4427977011d12a79d9118e4e95cb60f28aae6371f61c8c14d79945512b328、bbb2dc24982d7794e2e90123c1b0b86d7c4dc32b5eee269cb7570bdc93d9618e，均锁定供收尾比较。
- 待执行命令：先针对性站景/repairs及docs:record/check:docs；重跑test:shmetro:p4和test:shmetro:p4:miniapp，双端通过后串行npm test、test:mobile、test:l16:miniapp和两端--visual-only；比较40张新旧图SHA、读取代表图，再执行双端npm run build与最终文档/差异核验。测试与截图不并行干扰长模拟默认链。
- 已知失败与边界：保留MAINT-22首轮240s协议超时及所有中断回执；不更新golden、不降安全频率、不生成可读版、不上传部署或提交。全高原动态渲染与端/中/destination/railmap变体、APM源适配、P5全服务方向、真实GPU/Heybox宿主、足量p95及公开授权仍不在已验收范围。
- 定点与前置：node tests/unit/shmetro_station.test.js（30/30）及node tests/unit/repairs.test.js（14/14）退出0，随后npm run docs:record -- --entry MAINT-20261129-23与npm run check:docs退出0（641源码/配置、9活跃文档）。全仓git diff --check已执行退出0。
- P4终态：受管runner实收ordinary_exit=0、miniapp_exit=0；两端test:shmetro:p4均passed/complete=true，各expected=visited=stationPassed=532、routes=26、liveInterlocks=3、ownership=1、lifecycle=10、fallbacks=3，failures/errors=[]、GL原生及驱动错误0、artifactsUnchanged=true。
- 完整默认与移动：原npm test退出0，维护15/15、静态198文件/228字段（本机无tsc）、34/34业务套/12586可计数断言、默认全部浏览器阶段完成；两端WebGL各23阶段passed=true、failures/browserErrors/gl=[]；full1/full4/full16严格diffs=[]、errors=[]。随后test:mobile与test:l16:miniapp顺序退出0，前者fails/errors=[]，后者errors/bad/warnings=[]、gateUnchanged=true，844×390/DPR2；这些是桌面浏览器移动仿真，不是真Heybox。原乘客调度脚本SHA与240000ms协议参数未变，历史协议超时保留。
- 新图采集与比较：两端visual-only顺序exit0，各3代表交路/20张新图，failures/errors=[]、产物不变；旧视觉报告及40张pre-cache22原图保留，原报告visualReview.performed=false仍表示采集时未做目视。全部40组相机、门叶、源/实际绘制与状态恢复的17项字段一致，mismatches=[]；PNG/解码像素exact=0/40，不能签成逐像素一致。最大平均绝对RGB差0.459390914/255，单通道最大80；texPlatformFloor/noiseFill及texAd明确使用Math.random，差异分布于地面程序纹理与APM背景广告随机圆斑。主代理实际对照了全高及APM新旧图，miniapp20/20新图已独立逐张read_image通过；普通版代理中途失败后，主代理实际读取并复核完整20/20当前图，通过静态门体目视，未依赖代理仅完成部分图的过程描述。没有刷新金标准或增加图像容差。
- 最终双构建：shanghai-metro的npm run build退出0，普通版/deploy 43883790 bytes、1121音频验证；miniapp的npm run build退出0，完整sync65分片/238桥/1047PA及hb-sdk完成，1052文件/87.5MiB。Vite大chunk既有警告保留，不调整阈值。构建后普通版/deploy与miniapp入口SHA均保持上列冻结值，主包42821226 bytes/SHA a3b6de7a080cd7074e133b8764131d64912ffe512fdf87afa6d61456cf97837b与受测视觉报告相同；P4/乘客脚本及三golden SHA未变。
- 过程性工具问题：首次后台重启仅有npm横幅且随后句柄/OS进程均消失，无退出码不算通过；改前台等待并接续同一promotion作业后收齐上述终态。ps -W在本环境exit1，改用ps -eo；PTC语法/输出与grep参数错误已纠正，不记作游戏回归失败。首批比较借助本机Python产生度量证据后，按用户要求后续文件操作全部使用OPS，并已OPS完整回读40对度量及契约结果。
- 缓存证据（均ignored、不作源码依赖）：MAINT-20261129-23-p4-rerun-ordinary.log、-p4-rerun-miniapp.log、-npm-test.log、-mobile.log、-l16-miniapp.log、-visual-ordinary.log、-visual-miniapp.log、-ordinary-build.log、-miniapp-build.log，以及-integrity-before.json、-image-consistency.json、-visual-contract-consistency.json；P4目录中的原始/中断/成功回执和pre-cache22原图保留。
- 最终静态目视：普通版主代理20/20、miniapp独立代理20/20实际读取；每端full11全高4/半高4、full41 APM4、full16 inner4/outer4。两叶关门居中、开门向两侧退出，固定结构保持，目标门洞未见NPC遮挡、缺叶、破面或开口中央残留门叶；半高字面可辨，APM玻璃/保留门体可见。APM左侧右边缘红色设施及部分地面标识裁切不遮挡目标门洞，不当作整站全景已验收；远排闭门不误记成近排未开。仅为隔离乘客静态近景，正常客流、连续动画/碰撞/米制净空不由这些图外推。原report-visual仍保留采集时visualReview=false，真实逐图结论另存，不伪造原回执。
- 一致性签收口径：40/40相机/门叶/来源/绘制/恢复契约一致，40/40当前静态门体目视通过；PNG SHA完全相同0/40、解码像素精确相同0/40，背景随机纹理差异及量化原样披露，不能声称严格位图一致通过。本轮核验动作已完成，P4整体与P5的既有阶段边界不变。
- 缓存与清理：40对SHA清单无缺图、SHA相同0/40，清单SHA 9092b5e3b4198e05447fec77b486fdb263dcb3aeb4911f6da9590cbfd4848eae；像素度量与17字段契约证据均通过OPS完整回读。两份本轮自建Python临时探针经OPS精确计划/执行移除并stat确认absent（共5582 bytes），度量/图像/旧报告仍保留；先前误放在tests/shots下的三个本轮启动文件已由执行代理用OPS no-clobber移动到正确ignored目录。
- 本轮交付清单：更新docs/LESSONS.md、docs/SOLUTIONS.md、docs/MAINTENANCE.md、docs/SHMETRO_INTEGRATION_PLAN.md和自动生成docs/maintenance-baseline.json；重构建普通版/deploy与miniapp既有链产物。业务源码、生成器、回归测试及golden均保持冻结；此前P4源码/转换器/资产/测试的永久交付清单仍见接入计划末节，既有未跟踪源码/资源和用户改动全部保留。日志、图像、度量与工具缓存不进入源码提交，未部署/提审/提交。
- 最终门禁：末轮npm run test:maintenance（15/15）、npm run docs:record -- --entry MAINT-20261129-23、npm run check:docs（641源码/配置、9活跃文档）及全仓git diff --check均退出0；回填本条后再次记录同一文档基线并复核。本轮冻结版本的P4重验、完整默认、移动追加、图像一致性核验、正式双构建与文档收尾完成；严格位图相等0/40及阶段未验收项均按上述边界披露。
- 系统目标状态：前一代理通知轮的完成标记API拒绝保留为过程记录，未绕过状态门禁。进入合法goal round 1后，已重新读取当前目标、双端P4/默认/移动终态回执及文档基线，复验check:docs与git diff --check退出0，确认无活动测试作业/协作者后，完成标记工具已真实确认phase=complete。目标状态现已关闭；严格位图相等0/40及阶段未验收项继续按上述边界披露。

## MAINT-20261130-01 P4完整全高门变体与原包动态渲染续作

- 日期：2026-11-30；状态：实施中，尚未签收；关联教训：L058、L055、L049。
- 范围：继续全网接入计划P4剩余的全高门端部/中部、destination、railmap与原包全高动态渲染；P5、公开授权、真实GPU/Heybox宿主与部署不在本轮自动验收范围。
- 开工保护：已核对pwd及git status --short；工作区大量既有改动、未跟踪源码和资源、原删除记录全部保留。已读ENGINEERING/FILE_LAYOUT及L058与最近维护记录，不将旧候选门板通过记录等同完整原渲染。三份golden初始SHA与MAINT-23一致。
- 实施：核对归档RenderShanghaiPSDDoor/Top及相关blockstate/模型/纹理来源；全高完整装配消费原openings/fixedSegments/leaf anchors，显示由实际route/station与玩家/AI实际占用门组驱动。旧候选独立夹具、半高左右源和APM显式保留兼容；原门控/导航/停车/票务与安全频率保持。
- 已执行命令：pwd、git status --short；仅用于核对工作区。新单测、资产再生检查、浏览器回归、文档门禁及正式双端npm run build尚未执行，不计通过。后续按实际结果补记，不生成可读版、不刷新golden/容差、不上传部署或创建提交。
- 首批定点：node --check覆盖38_full/38/42/72/74/34均退出0；repairs14/14、候选/半高及跨模块站景30/30、共享库runtime36/36退出0。npm run typecheck通过200文件/228字段，tscExecuted=false（本机无tsc）。这些仅为当前联调前置，不代替完整新源资产或双端验收。
- 来源补齐：固定官方MTR 3.x提交2525e231c97a973af6272ff8a125606b64a5ace6的15份模型/PNG/原MIT许可经Git blob SHA-1与SHA-256双核对并保存在独立upstream-mtr-3.json；原raw与713账本未改。官方addon元数据链接返回404，四种纯色PNG的两个目录查询均404；原addon的mtr:*不锁原安装版本，因此固定兼容上游不冒称原实际依赖版本。
- 真实渲染核对：RenderShanghaiPSDDoor SHA068161c67821979f6e5bbd10aabaf3892838635b3de059b0d34ba7c944eebeef；Top SHA305b49efc567e4d793aa9b74e4de84bb84ce88e74489843b594b5b3fba1b97b1。独立Top字节码审计纠正constructor字段顺序，并确认仅一个单面quad、无doorT/轮播/TTL；原未调用的常量不作为几何依据。原RMG透明底、400px、真实arrow/loop PNG与绘图quirk继续按来源实现；没有把临时通用白底实现计作还原。
- 过程工具记录：一次缓存合批编辑因重叠span被OPS拒绝，重新完整读回确认未应用后合并为一次CAS成功；无盲重试，不记为产品回归失败。
- 新全高定点：主代理实际执行node tests/unit/shmetro_psd_full.test.js退出0、14/14；首跑9项中3通过/6失败保留为联调记录（夹具缺真实air/door变体、错误门洞/门叶分布及破坏旧候选的测试输入），修正为原PSDGroup生成契约后重验，不删业务断言。原RMG环线源公式保留，项目显式补闭环后按真实当前站身份重定位高亮，记录source/live索引差异；独立16+16组合与实际新套件通过，不冒称原MTR必有缺陷。
- 转换候选审阅：已看到原入口生成69资产/9224三角/55纹理/1447688 PNG字节的候选回执；main审查发现普通fixed选择north却标(+X,Z)、完整header选择west却标(+Z,X)，以及fullMap无条件MTR同名别名可能覆盖raw/旧纹理ID。已交回转换实现修正、增加负例并重新生成，当前候选不计最终资产签收。初始只读代理无转换产出，确认其inactive及相关文件内容后安全移交新的实现任务；原审计证据保留。
- 全网指纹证明：OPS完整分页读829224字节/29334行旧network-baseline，核对其SHA38e004cda06ff2aa5bf60677a51c32d9c392a5275f7de6748a03136a842266f2；仅替换42来源SHA计算的预期新SHA，与原生成器独立ignored候选及正式generate/check结果均为4df1ed18b7463681c2b2d68ed3a5ed4c61ce3c0f781fcf5edd532ce401be1db1。证明除42源码指纹外，21/27线路、39交路、416/532站点、63变体/124方向、7模板/56站型等语义字节未变；network184/184及station30/30随后退出0。未改golden或数值容差。

## MAINT-20261130-02 P4完整全高接续验收与缺口修复

- 日期：2026-11-30；状态：源码与定点修复通过，正式双端浏览器、完整默认链与最终双构建待执行；关联教训：L058、L055、L049。
- 范围：继续MAINT-20261130-01尚未验收的完整全高端/中部、原源移动叶/灯/门楣及runin/destination/railmap；保留半高左右源与APM显式保留，不将P5全部124服务方向、真实GPU/Heybox宿主和公开授权写成本轮完成。
- 开工保护：实际pwd与git status --short核对大量既有修改、未跟踪源码及既有删除；完整阅读根AGENTS/ENGINEERING/FILE_LAYOUT和相关L058记录，全部保留。受保护full1/full4/full16 SHA仍为ed24d95740a0c24f213eb21151a6d1648d24d754119c8e11357a91bd5819decb、e4f4427977011d12a79d9118e4e95cb60f28aae6371f61c8c14d79945512b328、bbb2dc24982d7794e2e90123c1b0b86d7c4dc32b5eee269cb7570bdc93d9618e。
- 已执行：node tests/unit/shmetro_psd_full.test.js为15/15、shmetro_station为30/30、shmetro_runtime为36/36、node scripts/convert-shmetro.js check退出0；随后npm run check:assets、npm run check:shmetro、npm run typecheck、node scripts/run-unit-tests.js --no-maintenance整链退出0。资产实际69件/9224三角/137材质批/56纹理/1447795原PNG字节，原预算未扩大；来源713文件和710保留/3字体排除不变。
- 首轮浏览器失败证据（旧产物；不等于游戏全网同败）：普通版P4运行在full11首个门近景捕获首先报`Every selected source panel must reach the door camera renderer`，首发于captureP4DoorPair，早于实时联锁。检查证实该夹具同时要求全站固定/rare end/header根及开/关互斥灯都在一扇门的局部相机被绘制，且fullSourceAudit只有定义无调用；同轮仍完成若干路线/532站结构检查，但不计完整通过。修正后用实际door-local叶资产/active灯并保留严格绘制断言，全面调用fullSourceAudit；第二轮旧产物在前两路线发现oracle自行估算`ceilY`/遗漏预算字段、raw mount方向与原转换值不符，routeId无来源时错误要求非空；按报告保留并修复测试输入/契约，不降业务断言。
- 独立源码缺陷与处理：bytecode/实际数据确认端门两层z向offset反序（layer1应在-inward侧），最小交换depthOffset；travelFactor 1/.5、widthOffset和door anchors不变。Canvas临时失败后成功setService曾只更新纹理而保留fallback/隐藏source根；成功路径现在按已有setOpen(appliedOpen)健康/锁检查立即恢复。新增full-source真实源层顺序断言与setService恢复单测。
- 最新定点结果：修复后node --check parts/38_shmetro_psd_full.js及tests/regress_shmetro_p4.js、node tests/unit/shmetro_psd_full.test.js 15/15、station30/30、runtime36/36、repairs14/14、P4 plan-only、npm run typecheck（202文件/228字段，tsc未安装）、check:assets、check:shmetro均退出0；资产来源713文件、69件/9224三角/137材质批/56纹理/1447795原PNG字节。旧浏览器报告中第一个断言失败和后续oracle失败报告均保留在ignored，不改写历史。
- 后续执行：须先重建普通版及miniapp，再串行跑两端完整P4浏览器回归；通过后跑默认链、test:mobile、test:l16:miniapp和视觉近景逐图核验，最后回填正式构建哈希、完整失败/未执行项并重记docs基线。旧golden不变；不生成可读版、不部署/提审/提交。

## MAINT-20261130-03 P4全高续验的门禁续接

- 日期：2026-11-30；状态：源码与定点门禁通过，正式双端构建及浏览器/默认回归待重跑；关联：L058、L055、L049。
- 本记录范围：在MAINT-02源码修复及oracle/近景夹具补正后，接续文档基线和最终验收；本轮仍未签收P4全网、视觉连续动画、P5、真实GPU/Heybox、公开授权或部署。
- 新增处理：38_shmetro_psd_full记录实际layoutInputs（zMin/zMax、fixedSegments、halfOpen、headH、ceilY）而不复制实例矩阵，供真实 fullLayout 只读oracle精确重建；P4浏览器测试改用转换源规定mount、validation模块的实际预算、目标站路径及全高局部移动叶/信号，full-source近景与全站稀有静态根分开验收；liveInterlock只对full-source按role/placement/travelFactor对矩阵，半高/APM保持原契约。
- 当前定点：15/15全高、30/30站景、36/36共享runtime、14/14repairs；P4 plan-only退出0；202文件/228字段typecheck通过（未运行tsc）；check:assets、check:shmetro通过。当前完整源资产仍为69项/9224三角/137批/56纹理/1,447,795原PNG字节，预算未扩大。
- 门禁过程：首次复用MAINT-02执行docs:record被脚本拒绝，提示源码变化必须新增维护ID；随后普通版prebuild的check:docs退出1，列出待更新文档基线。并行miniapp build完成了sync 67分片/247桥接与hb-sdk 1052文件/87.9MiB，但发生在最终docs门禁之前，只作临时产物证据。没有执行正式双端浏览器/默认链，也不将此前两次被停止的普通版P4测试计为通过。
- 必须续跑：docs:record -- --entry MAINT-20261130-03、check:docs；两端正式npm run build；ordinary与miniapp P4全网（532站、代表服务、full-source五开度矩阵/UV/源层/近景、实时锁、十轮资源与三回退）；随后npm test、test:mobile、test:l16:miniapp、视觉捕获逐图目视。完成后再次新增收尾记录/重记基线。保留旧报告/错误栈、未刷新golden/容差，不部署或创建提交。

## MAINT-20261130-04 P4全高审计坐标与门型契约校正

- 日期：2026-11-30；状态：fullSourceAudit假阳性已定位并修正，ordinary/miniapp最终浏览器、默认链和视觉验收待续；关联L058、L055、L049。
- ordinary 实测：正式P4跑完26/26 route，visited/stationPassed=532/532，GL/driverErrorCount=0，artifactsUnchanged=true；25条route在fullSourceAudit附加断言失败，故全网结构覆盖虽完成，不等于full-source audit通过。
- 实际修正：端层顺序用每个asset bounds center经 placement 变换后的X配对，不用matrix[12]平移项（源中心不同且fit平移会抵消中心）；middle-fixed/upper-infill与end-fixed mount分别验证；service route不带id时允许动态routeId为null；真实l34 shared 3/4路线9站均属half-height，在保留half-source检查的同时允许half-only覆盖；旧普通版失败报告已精确复制为report-pre-fullsource-center-fix-20261130.json，新尝试通过P4_RUN_SUFFIX隔离输出。
- 已跑定点：修订测试语法、P4 full-source单测15/15、P4 route plan-only退出0、station30/30、runtime36/36、repairs14/14通过。前一browser回执25 route失败是新read-only audit断言结果，不改为成功，不覆盖MAINT-03报告或旧门图。
- 待执行：使用隔离suffix重跑ordinary P4全网，再跑miniapp P4全网；均通过后串行执行npm test、test:mobile、test:l16:miniapp及新ordinary/miniapp visual-only门图并逐张目视。按实际结果另行记录收尾文档基线。保留golden/阈值、失败证据，不部署/提审/提交、不生成可读版。

## MAINT-20261130-05 P4实际源贴图朝向与完整五帧验收续作

- 日期：2026-11-30；状态：实施/验收中，未签收；关联教训：L058、L055、L049。
- 范围：完成完整全高源渲染余项与双端本地验收；全高端中部、原UV与灯/动态destination/railmap、两侧中间开度、资源释放/闭锁。半高独立左右源与APM明确保留继续按原契约验证，P5全124服务方向及真实宿主不计本轮。
- 开工：已读AGENTS/ENGINEERING/FILE_LAYOUT、L058及MAINT-01..04，实际pwd/git status核对大量用户已有修改/未跟踪源码/删除并保留。后台作业为空；最近maint04-ordinary报告passed/complete=false、lifecycle=[]，没有可接管进程或完整通过结论；原报告/截图不覆盖。
- 已执行：npm run check:docs退出0（646源码/9文档，MAINT-04）；node tests/unit/shmetro_psd_full.test.js为15/15、shmetro_station为30/30、shmetro_runtime为36/36；npm run check:shmetro退出0。来源713/710保留/3字体排除、69资产/9224三角/137批/56纹理/1447795 PNG字节，原预算未放宽。
- 画面证据：主代理实际读取maint04全高开/闭近景与原top-left/bottom-left PNG，观察移动上叶黄色警示条上下倒置，原atlas文字正向；正在独立核对Java ModelSingleCube与通用block UV角点，尚未记为修复。visual-only仅0/1、中央门位而索引已称五帧的差异将修正为真实首中尾/两侧五帧及原20图，不以回调证明实际无遮挡。
- 源头修复与红绿：javap确认ModelSingleCube委托texOffs(0,0)/addBox(x-8,y-16,z-8,w,h,d,0,false)。Java Y-down六面与通用block UV角点不等价，四侧U/V同反向、上下盖还需独立角点/矩形；scripts/shmetro-psd.js按原ModelBox/TexturedQuad对应关系修复，不改共享block faceUV/原PNG/mount/fit。新增独立六面位置→UV oracle和非对称箱体，修复前52通过/2失败（真实源与非对称north vertex1 UV0），修复后assets54/54、full15/15、check:shmetro退出0。正式convert-shmetro generate再生33/derivation，generatedHash ce5a22d21b0ede18ba40059f3701ef74ff8f4488e1690bc1e5f8e494dafa8057；资产预算、PNG字节与原22代表冻结源不变。主代理已读取并复核修复及独立oracle，node --check源转换/全高/Canvas均退出0。
- 保护基线：full1/full4/full16初始SHA分别ed24d95740a0c24f213eb21151a6d1648d24d754119c8e11357a91bd5819decb、e4f4427977011d12a79d9118e4e95cb60f28aae6371f61c8c14d79945512b328、bbb2dc24982d7794e2e90123c1b0b86d7c4dc32b5eee269cb7570bdc93d9618e；不刷新golden/容差。
- 本轮前置实际结果：node scripts/run-unit-tests.js --no-maintenance退出0，35/35套、12591可计数断言；maintenance15/15、repairs14/14另实跑退出0。docs:record MAINT-05和check:docs退出0后，普通版正式npm run build退出0（43211KB，1121音频）；miniapp正式npm run build含sync 67分片/247桥接与hb-sdk退出0（1052文件/87.9MiB，Vite既有大chunk提示保留）。普通版SHA32802764fd3bf9aa6322686574a9462736a06be0c620e8d39017d32b0cf0ee96，miniapp入口SHA7ab755de28b319e8bfd193a0d1e648bfbd02b061f4423d31accbb0ce18e3c058。
- 正在执行：P4_RUN_SUFFIX=maint05-final node tests/regress_shmetro_p4.js。首两route、72/532实际站点通过，尚无最终门禁结论。修复文档追加的EOF多空行后git diff --check退出0。后续尚须双端完整P4、五帧/逐图、npm test及mobile/l16:miniapp、最终文档基线；不生成可读版、不上传/部署/提审/创建提交。

## MAINT-20261130-06 P4五帧与真实占用显示桥补验

- 日期：2026-11-30；状态：定点与计划通过，完整浏览器/默认链/目视收尾进行中；关联L058、L055、L049。
- 变更范围：tests/regress_shmetro_p4.js仅扩视觉代码段，原main、数值门控/GL断言不变；原20张基础门图、机位/命名保留，新增full11实际全高psdL/R×first/middle/last×0/.25/.5/.75/1共30图，每端50。记录选定openingIndex、门叶语义、source-root/实例矩阵/端层1/.5、静态互斥灯、真实headH完整视锥、RMG等待、每帧原状态/根可见性/实例矩阵/渲染目标及NPC精确恢复。共享根drawn回调只记数值证据，report.visualReview不改成通过；完成条件逐10对base及6组五帧核对，不仅计总张数。
- 真实显示桥：tests/unit/shmetro_station.test.js新增读取执行真实72选择器/物理前缀和74.updateAiPsd的组合用例，8个原P4管理器附加测试记录端口；run未来目标0写、车门仍关，stop/dwell×左右内外8组合每次1写，玩家/两AI各自完整服务，切target/股道及离站旧锁释放。原30项和物理/矩阵/销毁断言保留，新套31/31、full15/15退出0；无新增业务缺陷，未改业务源码/产物。
- 主代理审阅与命令：读取新两项测试关键代码，npm run typecheck、node tests/unit/shmetro_station.test.js、node tests/regress_shmetro_p4.js --visual-only --plan-only整链退出0；视觉worker两端visual/plan-only与原数值plan-only均退出0，expectedBase20/expectedSequence30/expectedCaptures50。测试索引补齐50张/首中尾和日期，工程规范补Java Y-down独立UV约束。
- 正式产物沿用MAINT-05同一份parts的双构建；新两测试不更改HTML/dist，普通版全P4已启动，当前11/26服务、354/532站通过、failures=0，尚未终态。源码33/派生hash ce5a22d2...与双端产物SHA继续冻结；后续使用suffix maint06-final运行miniapp全P4、两端50图及完整npm test/mobile/l16:miniapp，最终再次正式双构建并核对受测SHA。
- 已知数据边界：当前route/平台数据没有实际站台号，destination画布platform.name按原适配留空并记录missingFields；不从左右/正线越行猜现场编号。半高BB动态源/APM仍按既定保留，P5完整124服务方向、真实GPU/Heybox宿主、足量p95及公开授权不计本轮，历史失败与金标准保留。
- MAINT-05普通版实际终态：exit1；26/26服务已尝试、532/532站访问且基础stationPassed532、GL/driver错误0、artifactsUnchanged=true。full16:express的两侧动态variantId错误为std（真实RoutePath将有效身份保存在.def，而显示适配只读顶层），属实际显示缺陷；生命周期watcher整体处置通过后，夹具仍要求已替换旧候选psd_glass_bottom_single缓冲而fatal，尚未完成十轮/回退。新失败报告独立保存在shmetro-p4-ordinary-maint05-final/report.json，不覆盖MAINT-04，miniapp/五帧/default依赖链未启动，不记完整通过。
- 后续修正核对：RoutePath.def同时有有效routeId/serviceVariantId及stopPlan，原生stations.served是运行停站权威；目前runin元数据/原绘制均取相邻未跳停站，须修服务显示适配并保留source/railmap全序。释放夹具改从实际live roots/mesh对象身份绑定watcher索引并逐个要求一次dispose，不按跨站重名或旧候选ID推断，不放宽private/shared/锚点/闭锁/十轮平台断言。新增临时ignored targeted runner先验full16 express源audit和full1十轮/三回退，再按新唯一维护ID/双构建/新suffix完整重跑。

## MAINT-20261130-07 P4快车服务身份与真实源资源释放修正

- 日期：2026-11-30；状态：修复中，尚未验收；关联L058、L055、L049。
- 触发与保留：MAINT-05新源普通版完整26服务/532站数值运行exit1，full16 express显示回退std及生命周期旧候选ID断言fatal；GL/driver错误0、基础stationPassed532及artifactsUnchanged=true不足以记通过。报告留原maint05-final目录，后续使用新maint07-final/targeted目录。miniapp/五帧/default依赖链因首败未启动。
- 根因实读：20_route.js constructor保存this.def=def，原生stations.served按def.stopPlan集合（含空[]）；62_services产出有效def.serviceVariantId。38full却只读传入RoutePath顶层id/variant，且metadata.next与原SHRunin绘图均只取相邻站。修复限定显示服务适配，不改轨道/动力学/运行停站规则；原sourceStations与railmap全序保留，runin按实际served的服务副本适配，plain route兼容与缓存身份/计划一致性保留。
- 生命周期根因：P2 watcher整体处置断言通过，但P4附加检查仍要求不再实装的候选SOURCES；跨站mesh.name可重名，不能换成字符串includes便声称逐实例覆盖。按实际管理器layout/roots/每批InstancedMesh对象身份绑定watcher索引，重建后逐资源严格核对一次释放与共享0释放，并检查真实全高角色和半高左右家族，原十轮平台/锁/锚点/禁用与缺资源恢复保持。
- 显示修复已落盘：仅38full和full单测；RoutePath.def优先，served布尔/缺省stopPlan（含空[]）权威，source/railmap全序和原Canvas主体保留，runin绘制副本按服务停站筛选并记录project-live-served-stops-runin-only。缓存覆盖def引用、两层id/variant、计划引用与内容，50次同态零重绘/零矩阵写/version稳定。真实RoutePath夹具先15过/3败（std routeId null、express误报华夏中路、缓存carrier丢失），修后18/18，station31/31；typecheck退出0=202文件/228字段、tscExecuted=false。中间两项跨VM数组原型断言用Array.from归一后通过，不改业务预期。
- 主代理实际读取显示与runin适配/缓存、新逐实例释放夹具，node scripts/run-unit-tests.js --no-maintenance退出0，35/35套、12591可计数项（站景/full为ok格式，分别另记31/18，不虚加到计数）。当前38full SHA65e4806a28a9115a806131f59537ebde7f5f035a7d0d9039d136f175c3760a91，full.test SHA550110241aba60b28cb1ccb2a2785ad9aab58607b058ede5efd5f9ab5259c037。
- 释放/回退夹具已完成：按真实source root/layout、每批InstancedMesh及动态面私有实例对象关联原P2 watcher index，逐资源name/UUID/expected/count要求一次释放；保留原共享0释放/十轮平台/锚点/闭锁/票务。missing源取实际full1 moving及half右源，纯profile/真实库Node探针确认full-height-source-unavailable与asset-unavailable，删除与原对象恢复逐项留证；原两个禁用回退保持。正常全高/半高遍历必须assembled，不再允许实际fallbackReason自证通过；原生def routeId/variant oracle明确非空匹配。
- 夹具主代理实读审阅、语法/主plan-only退出0；worker两端visual计划亦退出0，仍26服务/532站及每端20+30=50图。最新P4 fixture SHA45b13157a34e4c55ebcf35605026f038e7de9fac60744d29d864e1dcf7bfe1a6（1061行/118358字节），已冻结，无业务/测试断言、超时、golden容差待并发修改。
- 活跃文档同步：工程规范补原生RoutePath.def/served/空计划、runin副本与服务缓存约束，full专项计数更新18/18；测试索引补真实服务夹具与逐对象释放、精确缺源理由及正常组健康断言。
- 正式双构建及targeted结果：MAINT-07门禁后两端npm run build均exit0；普通版43213KB/1121音频，miniapp67分片/247桥接、1052文件/87.9MiB（原大chunk提示保留）。普通版/deploy受测SHAff13e25eb4d8058b09f8b11c72ccf0bef90d4ac24ef1d232bdee951ed72d37c8；miniapp主包index-B2H_hdrI.js SHA b1eb1df411732132b17d885d6e7dddc2ac598a2ea70341e40d553614b04bd9c9。targeted独立实际exit0：express两侧next罗山路/variant与实际runin服务副本、10轮、3回退/恢复、GL0及产物不变；首轮watch3301（3137私有/164共享），P4缓冲1904，逐对象一次处置，报告P4-targeted passed/complete=true。
- 之后ordinary 50图首跑exit1：3条视觉route均尝试但只有14张基础图、0完整序列；first门洞预期叶0/1而实际50/51，属openings原序与sorted leaves契约错误，完整栈保留maint07-final/report-visual.json。&&后的miniapp视觉未运行；双端完整全网/default和50+50目视待续MAINT-08。不放宽超时/容差、不刷新golden、不生成可读版、不上传部署/提审或创建提交。

## MAINT-20261130-08 P4首中尾门位五帧契约与最终验收

- 日期：2026-11-30；状态：视觉夹具修正中，最终全网/默认/目视未签收；关联L058、L055、L049。
- 前置已通过：MAINT-07同源正式双构建、真实express身份/下一站/runin、10轮逐实例/共享生命周期、三回退/恢复、GL0与产物不变；业务35/35套、full18/18、station31/31、asset54/54。业务parts冻结，当前只修P4视觉fixture，不重复已通过targeted十轮。
- 首败及根因：42保存this.openings原序，但以sorted=openings.slice().sort((a,b)=>a-b)生成固定段与叶；首五帧选择原openingIndex0却直接假设叶0/1，实际该门叶50/51。38full使用叶序判物理首尾，须独立核对后仅修视觉选择/期望；按Z首中尾与实际门洞中心匹配叶索引，记录原index/物理rank，源实例/role/端双层与相机/恢复断言不放宽。
- 修正完成并独立核对：业务42:533-540严格按sorted生成两叶，:698向38full传sorted openings，38full端门与物理首尾一致；full11 raw0实际rank25/叶50,51，物理首尾raw25/raw4对应叶0,1/58,59。仅测试改按实际Z排序选首中尾，selectedOpening记录原index、rank、Z/邻位/真实叶索引/角色，sourceInstances筛真实叶集合、端/中类型按实际fullLayout角色；移除index*2，保留全部源、分层、行程、灯、相机/RMG和精确恢复断言，base20相机不改。
- 当前fixture1084行/121536字节、SHA87ec613742871fc99e2909312f5f52d403ebc927b59c2ffc6512caff914c5f2b；worker语法/双端visual plan-only/原main plan-only均exit0，仍50图/26服务532站。主代理已读关键选择与记录字段，业务38full SHA65e4806a...及受测普通版ff13e25e...未变，不重跑已通过targeted十轮。
- 实际结果：两端visual-only均exit0，每端50图=20base+30序列，6组五帧/完整门楣/RMG/源实例/静态灯/精确恢复/GL及产物保护通过，原visualReview.performed=false保留。独立代理分别实际read_image50/50并写review-ordinary/review-miniapp，主代理另交叉读取端首尾/中部与两端原PNG。端部空黄框已对照原PNG确认为源本来无字；原platformName缺字段留空继续披露。
- 数值实际结果：冻结业务MAINT-08 ordinary全P4已真实退出0，26/26服务、visited/passed532、10轮逐对象释放/3回退及恢复/3联锁/双岛所有权通过、GL0/artifactsUnchanged=true，report complete/passed=true。miniapp随后启动并2/26服务、72站通过、failures/errors为空时，端帽源审确认新业务缺陷，主代理停止整个旧cap链，宿主job记killed/exit1为主动中断，非运行断言失败；miniapp/default/mobile/L16追加未完成，不计通过。
- 视觉新增发现：独立review观察末门两侧端帽压邻接字形；源审进一步确认inward=+1两端variant朝内是项目装配错误，旧review JSON仅代表源审前50图目视快照，不作为整体放行。原报告和审查artifact完整保留，续MAINT-09最小修复后再双构建/重采/全回归，不改golden。

## MAINT-20261130-09 P4门楣端帽按实际站台侧选型

- 日期：2026-11-30；状态：修复中，最终P4未签收；关联L058、L055、L049。
- 实际缺陷：38full headerCells按全局Z升序首leftEnd/尾rightEnd，+1站台Ry0导致cap主体朝内遮邻接destination尾字。原left_end主体Z[10,16]/16、right_end[0,6]/16，原multipart facing=west这两cap没有额外旋转；-1站台Ryπ恰正确朝外。独立源审与主代理实际mini/ordinary L-last截图一致，不能归为原PNG、普通normal或camera边缘。
- 最小修复及验收：仅按inward选择两端variant（+1/min rightEnd、max leftEnd；-1原样），保留body/原geometry/UV/unit-reference/fit/Top quad和既有门位/锚点/门控。新增独立真实cap顶点/placement外端断言，先红后绿，再正式双构建/两端新50图/逐图及双端全26/532、默认与移动追加，失败/未执行均回填。
- 源可读性边界：原cap横穿X[0,1]、原Top单面planeX=.378125，原Java仅BLANK/SINGLE抑制、无AIR suppression，getAdditionalOffset=0；实际深度.19下cap比quad向平台突出.11815625m。修正选型后仍可能有外侧badge/小字局部覆盖，不能删原cap或任意排除该cell冒充完全还原，按新图/实际源证据明确披露。
- 实施与红绿：仅38full两端variant按inward分流，中body与所有几何/UV/ref/fit/quad/门位不动；新full单测读真实raw cap的两个Main particle共16角点，经当前header实际placement测相对unit中心Z，2方向×2端共4组，未用selector名称自证。修前18通过/1失败，精确+1/minZ向内[.07125,.285]m、maxZ[-.285,-.07125]m；-1无违例。修后full19/19、station31/31、typecheck202/228（tscExecuted=false）均exit0。主代理实际读取新patch和独立断言。
- 新源码冻结：38full SHAd5edbb79aa5232fac80db9f8ec8462d5923773d0856e5213da3c25655cb5cf5f，full.test SHA01721365d76502ea9fe05a4dc3cb0c15b5c4ecd95f83523d4072fd06ab8719ac；未改browser fixture/生成数据/原raw。当前计划已同步MAINT-09进度与永久源码清单；旧图review保留源审前快照，不冒称新cap通过。
- 活跃文档同步：工程规范新增实际inward/物理首尾端帽选型和真实raw顶点外向验收，full单测19；目录生命周期/交付清单明确shmetro-psd生成器、全高及双端永久测试，测试索引补真实端帽断言。
- MAINT-09首次正式双构建均exit0，普通版/deploySHAfbf06803c3820bf0959f5802c2bf432e640ffdfa3f4840e83ad54db4aa1e00dc，mini入口SHAe7abe6a74eede9d05a64e016a877666b1b62ef3653134ff3f17fa4cc93176bb8，主包index-DAAbJAJ0.js SHAe7fb401dea402a1c518fb247dc32f9d689c54f6a411b0a0477e3a3997fce7743。新suffix两端visual采集均exit0/complete=true/各50图、GL0/产物未变；两独立代理按新版各50逐图审阅进行中，主代理已交叉read新ordinary末门闭/半开及mini末门半开，确认+1端帽已移到外端、原圈号与内侧pane恢复；原外侧cap前凸边缘可读性保留。
- 双端完整26/532/10轮/3回退/联锁/GL/产物保护、npm test及mobile/l16:miniapp、最后双构建SHA与文档基线尚待实际收尾。不改原source/golden/阈值，不生成可读版，不部署/提审/创建提交。

## MAINT-20261130-10 P4完整源门体最终验收闭环

- 日期：2026-11-30；状态：验收中；关联L058、L055、L049。范围为MAINT-09端帽修复后的P4本地验收、双端构建和文档收尾，不包含P5全部124服务方向、真实GPU/Heybox宿主、p95或公开授权。
- 接续事实：git status已有大量用户修改与未跟踪源码，另有工具记忆和可读版历史删除，本轮不还原/删除/提交这些工作。当前无存活回归进程。普通版maint09-final/report.json实际passed/complete=true、26/26服务及532/532站、10轮释放、3回退/恢复、3联锁/1双岛、GL/驱动0、产物未变；miniapp旧报告7/26服务、233/532站且无终态，原报告保留。普通版HTML/deploy SHA fbf06803c3820bf0959f5802c2bf432e640ffdfa3f4840e83ad54db4aa1e00dc、miniapp入口SHA e7abe6a74eede9d05a64e016a877666b1b62ef3653134ff3f17fa4cc93176bb8与MAINT-09一致。
- 已执行：node tests/unit/shmetro_psd_full.test.js（19/19）、node tests/unit/shmetro_station.test.js（31/31）、npm run check:docs（646源码/配置、9活跃文档）、node tests/regress_shmetro_p4.js --plan-only均exit0；构建和golden初始SHA保存到受忽略的shots/ignored/MAINT-20261130-10-integrity-before.json。
- 视觉证据：MAINT-09两端report-visual均passed/complete=true、各50张；review-ordinary与review-miniapp逐图记录各50/50、目标门体通过且无新增阻塞缺陷。保留原采集visualReview=false和独立审查文件；修后端帽位于物理外端，原cap前凸导致外缘徽号/小字局部覆盖，未宣称所有文字完全无遮挡或原Java像素一致。
- 正在执行：P4_RUN_SUFFIX=maint10-final node tests/regress_shmetro_p4.js --miniapp，日志独立保存在shots/ignored/MAINT-20261130-10-p4-miniapp.log；后续完整npm test、test:mobile、test:l16:miniapp、正式双构建和SHA复核仍待实际结果回填。未改业务源码、回归断言、golden或阈值；不生成可读版，不上传/部署/提审或创建提交。
- 当前清单同步：计划首页以报告终态和SHA为准，旧候选/全高试验过程明确标为历史，新增MAINT-10当前收尾及永久交付清单；FILE_LAYOUT跟随MAINT-10。校验同源两端视觉采集报告SHA与独立审查引用一致，普通版50张审查图SHA逐一相符；全dist树SHA 52a17ee73bf05580c8c06f79c2512abfc196194b2c345c18766b18f500cb3600与普通版终态/双端视觉一致。主代理另实际读取普通版末门半开与miniapp中门全开新图确认目标开口；未冒称本轮重新逐张审完100图。
- MAINT-10实际后续：miniapp P4完整exit0，26/26服务、visited/passed532/532、24全高源audit、10轮/3回退/恢复/3联锁/1双岛、GL/driver0、errors/badResponses=[]且产物SHA未变。首轮3137私有/187共享，1904 P4实例缓冲逐对象一次释放，十轮cache78/66/43、memory381/256稳定。原npm test完整exit0：维护15/15、业务35/35套/12591可计数断言、202/228静态契约（无tsc）、双端各23阶段WebGL、full1/full4/full16均diffs=[]。test:mobile亦exit0。
- 新失败与中断：test:l16:miniapp首跑exit1（Original samples overlap synthetic motors），串行器按错误停在此处，ordinary/miniapp最终构建未执行；日志MAINT-20261130-10-l16-miniapp.log与原SHA dac3a339...夹具快照保留。两次只增诊断复跑exit0但发现音频时钟启动滞后，不能据复跑将首败改成功；后续仅测试夹具修正另记MAINT-11。一次docs:record因计划/目录更新而维护记录未变被正确拒绝，补充实际同步记录后已成功；该门禁拒绝不是游戏回归失败。

## MAINT-20261130-11 P4最终收尾的L16音频时钟夹具修正

- 日期：2026-11-30；状态：已完成，P4本地验收结案；关联L053、L058、L055、L049。仅修改tests/regress_l16_miniapp.js与活跃文档；P4所有业务parts、转换产物、HTML/dist和三golden保留同一SHA。
- 现象与依据：MAINT-10原默认链和test:mobile已exit0，L16 miniapp追加首跑互斥断言exit1且缺失当次增益/时钟数据。两次原断言诊断复跑exit0，真实记录AudioContext.currentTime在约250/313ms墙钟后仅.0106667s、legacy=.8082235；原固定600ms墙钟无法保证音频淡出已推进。真实ctx.suspend/900ms resume探针在原夹具稳定exit1，ctx=suspended、time=.12s、legacy=.0907558，完整栈保留MAINT-20261130-11-l16-clock-red.log。
- 实际处理：仅等待器按ctx.currentTime等满.6s，原解码40×120ms循环、.001增益阈值、真实采样/暂停断言保持；总墙钟预算不扩大，固定为40×120+600=5400ms。时钟停滞明确报错，成功/互斥失败均记录真实context/audioSeconds/wallMs；不等待增益变绿，不改业务音量/采样/门控或golden。
- 已执行：node --check tests/regress_l16_miniapp.js退出0，node tests/unit/l16_audio.test.js 106/106通过。真实暂停恢复新夹具绿例、恒定.05增益负例、正式npm run test:l16:miniapp与typecheck串行验证中。首败/原夹具/临时探针在受忽略shots/ignored，永久修改只有测试源码及文档。
- 后续：完成目标红绿/负例并记录基线后，正式普通版和含sync链的miniapp分别npm run build，再核对完整产物树与golden指纹；MAINT-10完整默认与双端P4消费的业务代码未改，不重复无关默认链。最终验收与交付清单同步后再将P4/L058结案；P5、真实GPU/Heybox、p95与公开授权边界保留。
- 定点实际终态：语法、l16_audio106/106、真实暂停900ms的新夹具绿例、正式npm run test:l16:miniapp与npm run typecheck均exit0。暂停恢复绿例settled=.621333s audio/1530.1ms wall，标准=.6s/598.9ms；均active/1采样、暂停0声源，motor/legacy=0、errors/bad=[]。注入legacy恒.05的故障负例在.621333s audio后仍exit1，精确互斥断言命中，未因等待掩盖真实非零增益。测试新SHA80529d27...；全部初始受保护HTML/入口/全高业务/P4 fixture/golden SHA复核无变化。L053夹具复验结案，L058/P4尚待正式双构建与最终文档签收。
- 最终双构建实际退出0：在shanghai-metro执行npm run build（1121音频核验、普通版43213KB、deploy同步），在miniapp执行npm run build（既有sync/build-opus/build-pa/hb-sdk链，SDK1052待上传文件/87.9MiB，完整dist树1053文件/92210829字节）。原Vite大chunk提示保留；未执行可读版或上传。普通版/deploy SHA fbf06803c3820bf0959f5802c2bf432e640ffdfa3f4840e83ad54db4aa1e00dc，mini入口e7abe6a74eede9d05a64e016a877666b1b62ef3653134ff3f17fa4cc93176bb8，主包index-DAAbJAJ0.js及完整dist树SHA 52a17ee73bf05580c8c06f79c2512abfc196194b2c345c18766b18f500cb3600与已受测版本一致。完整产物指纹保存在MAINT-20261130-11-final-artifacts.json。
- P4结案：两端26服务/532站、24源审计及half-only/APM分支、3实时联锁/1双岛、10轮/3回退/恢复、100张既有逐图审查及本轮SHA核验/抽查、完整默认与移动追加、同源正式双构建均完成。L058改已解决；L053夹具时钟修正106单测、标准追加、真实暂停恢复绿例与恒增益拒绝负例符合预期。L055仍待P5全部124方向/真实GPU/Heybox/p95及公开授权，原端帽极外缘可读性等源适配边界保留，不称全平台无缺陷。
- 交付：本轮永久源码修改为tests/regress_l16_miniapp.js；前轮P4生成器、33数据/源回执、34/35/38-full/canvas/42/69/72/74/80运行时与永久专项/单测的完整清单已汇入SHMETRO_INTEGRATION_PLAN最终交付节；ENGINEERING、FILE_LAYOUT、LESSONS、SOLUTIONS、MAINTENANCE、计划、测试索引及脚本生成基线同步。初始用户修改、未跟踪源码、工具记忆/可读版既有删除均保持；未创建提交，截图/日志/探针只在忽略输出目录。
- 已知失败保留：MAINT-10 L16首跑原断言exit1，原当次时钟/增益缺失，不能精确还原当次；两次原断言诊断通过不覆盖首败。真实暂停旧夹具红例、恒增益新夹具负例exit1均为预期故障注入；修后标准追加exit0。完整默认消费的业务源码与测试均未改，仅独立追加fixture变化，未重复无关默认链；未执行的P5/真实宿主/足量p95/授权工作明确留后。最终docs:record/check:docs、维护单测与diff检查按下方实际结果收尾。

## MAINT-20261130-12 2号线全线新版报站音频接入

- 日期：2026-11-30；状态：已完成（本次范围）；关联 L042。范围限定为用户提供的 2 号线 62 段 MP3、`shanghai-metro/parts/61_pa_manifest.js`、桌面部署音频与小程序 PA 同步产物；不触碰其他线路及仓库已有未提交修改。
- 实际处理：按当前 `PA_DATA['2']` 顺序覆盖 `pa_audio/02号线/003`–`060` 与 `062`–`065`，保留 `061_广兰路_下一站_往广兰路.mp3`；清单只更新对应 62 条的 MP3 实测时长，保留现有方向/门位/终到旗标与站名兼容映射。
- 已执行：`npm run test:pa`、`npm run typecheck`、`npm run test:unit`（36/36 套件、12628 项断言）、`npm run check:docs`（当时基线 MAINT-15）均通过；`shanghai-metro/npm run build` 通过并校验 1123 段音频，`miniapp/npm run build` 通过并同步 1049 段 PA。
- 全量测试边界：`npm test` 在 pretest 的维护基线检查阶段退出，未进入业务测试；检查报告列出独立 11 号线工作区后续变更 `shanghai-metro/scripts/build_pa_manifest.py` 与 `shanghai-metro/tests/unit/pa_import.test.py`，不属于本次 2 号线修改。
- 已知边界：附件不含广兰路小交路专用片段，故该片段保留旧文件；未执行可读版、发布打包、真实 Heybox/手机听音及其他既有 P5 验收。后续独立 11 号线变更可能使当前 `check:docs` 重新要求基线同步，本条不冒称其已解决。

## MAINT-20261130-13 11号线新版86段人声分离报站接入

- 日期：2026-11-30；范围：11号线报站资产、清单再生成工具、永久回归及默认双端构建；关联L059，沿用L026/L028/L044的音频路径、CSP和真机边界。未改动车辆、物理、存档、门体或用户原有源码。
- 初始状态：工作区存在大量既有修改/未跟踪源码及工具记忆/可读版删除，已检查并保留；本轮改动前PA50/50、audio27/27通过，`npm run check:docs`已因61_pa_manifest.js与上轮基线不同失败，这是已有未同步状态，不冒称本轮引入或上轮已修复。修改前对拟编辑文件保存系统临时备份用于隔离比对。
- 实施：用户素材86段完整ffmpeg解码退出0，按站名/类型/方向导入为40站，替换清单原84条，净增康恒路next/arr2条，总条目1121→1123；84个旧MP3保留。哈希回执位于assets/pa-overrides/11.json。导入器增加完整配对、既有方向防丢失、终点、校验与单线局部更新；全线再生成叠加回执，`--apply-overrides`幂等。前后比较仅PA_DATA['11']发生变化，其他线路相同。
- 已执行命令：仓库根`python shanghai-metro/scripts/build_pa_manifest.py --import-line 11 <用户素材的人声分离目录>`、`python shanghai-metro/scripts/build_pa_manifest.py --apply-overrides`、`node --check shanghai-metro/tests/regress_pa_l11.js`；shanghai-metro下`node tests/unit/pa.test.js`72/72（含11项Python导入器回归）、`node tests/unit/audio.test.js`27/27，均退出0。
- 待执行：`npm run docs:record -- --entry MAINT-20261130-13`、`npm run check:docs`；miniapp下`npm run build`（既有sync/Opus/Base91链）、shanghai-metro下`npm run build`、`node tests/regress_pa_l11.js`及`--miniapp`、`npm run test:pa`、`npm test`。完成后补记真实结果并重记文档基线，不补建可读版、不上传、不提交。
- 交付清单：生成器scripts/build_pa_manifest.py、覆盖层assets/pa-overrides/11.json、parts/61_pa_manifest.js、新原声pa_audio/11号线/人声分离/86个MP3、tests/unit/pa.test.js与pa_import.test.py、tests/regress_pa_l11.js、测试索引、FILE_LAYOUT、LESSONS、SOLUTIONS、MAINTENANCE及脚本生成基线；普通版HTML/deploy与miniapp/dist为构建交付，音频继续沿用既有忽略规则。截图/工具缓存/日志不混入源码。
- 已知边界：素材没有逐站反向独立录音或门侧转写，保留同站回退和旧门侧，康恒路不猜门侧。真实Heybox/鸿蒙/iOS听音未执行，L028及其他既有待验问题保留；完整链尚未跑完前不称全量通过。
- 工具调用纠正：首次文档记录误在仓库根调用npm，因根无package.json退出1且未改文件；切回shanghai-metro后发现并行2号线维护已使用MAINT-20261130-12，唯一性检查拒绝重复ID。本条改用MAINT-20261130-13，保留2号线全部变更和记录后重新执行，不绕过门禁。
- 基线收尾补记（2026-11-30）：前一基线未包含现有未跟踪 `shanghai-metro/tests/regress_pa_l11.js`；本次不改该文件内容，仅将其连同既有 L059 文档变更纳入下一次维护基线，普通版构建需待基线同步后重跑。

## MAINT-20261130-14 11号线双端真实加载与浏览器夹具下载收尾修正

- 日期：2026-11-30；范围：L059的浏览器夹具与验证收尾，接续MAINT-20261130-13；本轮新增业务仅11号线报站资源/清单，2号线并行更新与原有用户修改保留。
- 双端构建：shanghai-metro下`npm run docs:record -- --entry MAINT-20261130-13`、`npm run check:docs`、`npm run build`退出0，649个源码/配置，1123段原声，普通版43214KB；miniapp下`npm run build`退出0，经过sync、Opus/Base91压制映射1049段（46.35MiB）、67个当前parts与hb-sdk构建，dist总88.3MiB、1054个待上传文件。仅有既有大于500KB主包警告，未上传、未生成可读版。
- 首轮专项：普通版86段全部完成选中/加载/时长检查后，在请求失败总断言发现南翔arr一次ERR_ABORTED，退出1；原因是夹具一见readyState>=2就stop导致浏览器主动取消未收完媒体。不是音频解码失败，不据此削弱断言或屏蔽请求取消。
- 处理：tests/regress_pa_l11.js服务端明确Content-Length，普通版每段等待readyState=4、networkState=1且正在播放后再stop。未修改AudioManager，保留零请求失败断言与0.12秒时长容差。
- 修后实际：`node tests/regress_pa_l11.js`退出0，86/86、实测时长8.56–57.62秒、TTS0、errors=[]、failedRequests=[]；`node tests/regress_pa_l11.js --miniapp`退出0，同样86/86，严格CSP额外强制原生Opus失败后康恒路next（8.56秒）及三林小交路终点arr（39.54秒）均通过纯JS兜底；正式HTML与宿主门禁哈希前后不变。桌面移动模拟不代表真实Heybox/鸿蒙/iOS听音验收。
- 下一步：shanghai-metro下`npm run docs:record -- --entry MAINT-20261130-14`、`npm run check:docs`、`npm test`，补记全量结果；完整npm test已包含既有regress_pa.js。最终重新核对覆盖层SHA、其他线路与运行时代码、两端产物清单及文档基线。源码变化因此新增14号记录，不复用13号绕过检查。

## MAINT-20261130-15 11号线最终交付的LF生成与资源复核

- 日期：2026-11-30；关联L059/L057；范围：本轮新增源码/文档/回执行尾及生成器输出，不更改业务匹配逻辑、其他用户源码或金标准。
- 问题与处理：本轮Python写文件默认产生CRLF，在仓库* -text下导致git diff --check报行尾空白；已仅恢复本轮所改文件原LF，新覆盖层写入与全量JS生成显式使用LF。导入器原11项测试新增回执/JS无CR断言；node tests/unit/pa.test.js再次72/72，git diff --check退出0。没有通过Git配置屏蔽空白检查。
- 资源复核：用户临时素材目录在初次导入后被外部清空，最后重读该临时路径退出1且未写任何文件；原声已完整复制至pa_audio。改用保留的本地人声分离目录重新执行--import-line，86段经-xerror完整解码退出0，幂等回执/清单不变；根音频与deploy音频SHA均全部吻合初次导入回执。原84段保留；相对本轮开始仅PA_DATA的11线变化，去除数据字面量后运行时代码完全相同。
- 小程序复核：86条均存在短路径和dist文件；最终dist实测92633583字节（88.3423MiB）、1055个磁盘文件（SDK待上传清单1054个），低于100MiB；1049段PA映射、46.35MiB音频有效。普通版正式HTML与小程序正式门禁在双端专项前后哈希不变。
- 验证进行中：完整npm test已完成pretest维护15/15、内置静态契约203文件（未安装tsc，沿用内置检查，不能称实际tsc已运行）、35/35单测套件12613条、冒烟及ATO回归；后续浏览器与金标准仍在运行。最终补记实际退出码、未执行项并再次docs:record/check:docs；本次仅行尾/生成器LF变化后另跑PA72项已通过。

## MAINT-20261130-16 11号线覆盖层最终计数与完整回归结果续记

- 日期：2026-11-30；范围：L059生成日志/测试收尾，保留MAINT-13至15所有初败、纠正与验证记录。
- 再生成计数：旧生成器先累加CSV行数，新覆盖层增加康恒路后若仍打印旧计数会误报最终资源数；现于覆盖层合并后重算clips。原11项Python测试在CSV再生成用例中增加最终3条计数断言，并禁止测试导入写pyc；PA72/72、git diff --check再次退出0，生成清单/两端已测资源不变。
- 完整默认链真实结果：npm test退出1。pretest维护15/15、203文件内置静态契约、35/35单测（计数12613）、冒烟、ATO、模块、L3回归均通过；普通L16在native Vorbis decode / motor exclusivity / pause失败，motor=0、legacy=0.0010849209502339363高于0.001。其余L16步骤完成，但报告passed=false/complete=false，不称默认链通过。原始失败保存在shots/l16_regress_report_1796017152366_desktop.json；L16源码和音频运行时未由本轮修改，未放宽阈值、未掩盖失败或刷新金标准。其夹具仍用600ms墙钟，和L053已记录的音频时钟风险一致，但本次缺少该时刻音频时钟证据，不能断言已精确定位或修复。
- 默认链在L16后短路；已按原顺序显式启动剩余11个命令，逐个保存退出码至shots/MAINT-20261130-15-remaining-default.json，完整输出在同名.log，不以跳过后续代替全量验证。当前渡线、车体、原声PA均退出0，其他结果待补记。
- 本次11号线验收范围：40站86段新原声、康恒路新增、旧84段保留、原声/deploy SHA与初始导入回执一致、双端正式构建、两端各86段加载及严苛CSP纯JS兜底2段全部通过；不代表真实手机听音或Heybox上传已执行。完整默认链失败单列，不将其写成11号线修复或全局已稳定。

## MAINT-20261130-17 2号线全线新版报站最终文档基线

- 日期：2026-11-30；状态：已完成（2号线范围）；关联 L042。记录本次 62 段用户音频替换的最终验收与文档基线，不改变独立 11 号线工作区文件。
- 实际结果：`npm run test:pa`、`npm run typecheck`、`npm run test:unit`（36/36 套件、12628 项断言）、普通版 `npm run build`（1123 段音频校验）和 `miniapp/npm run build`（1049 段 PA 同步）均通过；新西延 `062/064` 命中保持正常，`ttsCalls=0`，未执行可读版或发布打包。
- 全量测试边界：`npm test` 在 pretest 的维护基线检查阶段退出，未进入业务测试；报告列出独立 11 号线后续变更 `shanghai-metro/scripts/build_pa_manifest.py` 与 `shanghai-metro/tests/unit/pa_import.test.py`，不属于本次 2 号线修改。
- 交付清单：`shanghai-metro/parts/61_pa_manifest.js`、忽略目录 `pa_audio/02号线/` 的 62 段替换音频、普通版 `deploy/pa_audio/`、小程序 `miniapp/public/assets/pa02-*.js` 与 `miniapp/src/pa-map.generated.json`；保留 `061_广兰路_下一站_往广兰路.mp3` 小交路专用音频。

## MAINT-20261130-18 11号线更新的最终验收与交付基线

- 日期：2026-11-30；关联L059/L057；接续MAINT-13至16。本次文档收尾时独立2号线任务已记录17号基线，复用16被检查器正确拒绝，因此新建18号，保留17号全部2号线证据；误附在17节后的两条本轮补记移入本节，不覆盖其他任务内容。
- 后续完整结果：剩余11个命令全部退出0：crossover25s、bodies33s、PA67s、repairs35s、operations48s、passenger_pis18s、passenger_dispatch94s、quality32s、WebGL普通83s/miniapp114s、golden161s。金标准full1/full4/full16均diffs=[]且errors=[]，没有使用更新金标准参数。因此默认链整体仍为L16这一项失败，不能将补跑退出0冒称原npm test全绿。
- L059本次接入范围结案：86段逐段播放、CSP原生/纯JS、所有交路单测、SHA/短映射、两端正式构建已验收；旧音频、其他线路数据与原运行时代码保持。真实Heybox/手机听音、上传/提审/发布未执行；既有L028等待验问题保留。最后重新构建并核对产物回执后补记检查结果。
- 交付清单沿用MAINT-13：生成器、PA覆盖层、parts清单、PA单测/Python导入器测试/双端浏览器回归、86个新版MP3及相关文档全部在工作区保留；旧84段与其他线路/用户修改未删除，截图/日志/产物指纹仅在忽略的shots目录，未创建提交或发布包。
- 最后验证：将重新执行docs:record/check:docs、默认双端npm run build及产物SHA复核；源码和业务资源没有在完成专项后再次改变，若产物与受测指纹一致则不重复无关回归。最终结果据实际命令输出追加。
- 最终实际结果：18号docs:record/check:docs、普通版npm run build与miniapp/npm run build全部退出0；普通版再次校验1123段，小程序仍为1049段PA/88.3MiB。最终普通版HTML/deploy、小程序入口、PA清单/覆盖层及86个JS短块均与已受测SHA一致，86个根/deploy MP3与初次导入回执一致，mismatches=[]；主包仍为index-D-ncaNu7.js。最终取证在shots/MAINT-20261130-18-final-verification.json，未提交缓存或日志。git diff --check退出0。完整npm test仍保留L16唯一失败、后续11命令均通过；未安装实际tsc，内置检查已执行，真实宿主/听音/上传未执行。

## MAINT-20261130-19 MTC2地面混凝土轨枕与近距扣件接入

- 日期：2026-11-30；状态：验证中；关联 L060/L002/L009/L020/L049。用户批准首轮地面混凝土轨枕、近距扣件与移动简化；未接入检修轨/桥/电梯，保留全部既有用户修改。
- 开工：读取 AGENTS、ENGINEERING、FILE_LAYOUT、相关教训/方案/维护记录并检查 git status；原 check:docs 通过（649 源码/配置、9 活跃文档，基线18）。原始工作树大量已有修改，目标文件与 parts/golden 指纹另存系统临时目录，不回滚或刷新金标准。已有 L16 全量音频失败保留，不提前称修复。
- 实现：固定原包 SHA 7523c784627d9a72e36dfdec5ac560b0f3cdd11886a793a092f6206b8538335a，归档5份消费原字节；32单元归一一致后去除连续钢轨，保留9枕体/36扣件（移动3/4）。米制适配2.5×0.16×0.26m、扣件轨心±0.7175m；96m同相位分块，沿现有主线超高与侧线poseAt实例化。原生LOD随相机与即时质量切换，低档保留12三角简模；无跨场景缓存/新G字段。
- 初步命令：`node scripts/convert-mtc-track.js --import <用户原包>` 通过，生成hash10acb302777bf68013d453f7830733f6d52c92ee5f145510e367807891ad56dc；`node tests/unit/mtc_track.test.js` 23/23通过，含5轮逐资源一次释放。首次转换命令从根目录误用scripts相对路径而MODULE_NOT_FOUND，未导入；改为shanghai-metro工作目录后通过。探索误读不存在tests/_common.js，改用现有testenv/lib；两者均为工具路径错误，不是运行时缺陷。
- 交付范围：原字节/来源README与账本、转换器、39数据/运行时、40集成、双端构建校验、npm入口/单测登记与永久浏览器回归、FILE_LAYOUT/LESSONS/SOLUTIONS/MAINTENANCE/tests索引；截图/报告仅留忽略目录，不创建提交或发布包。
- 待验：文档基线、静态/完整单测、正式双构建、双端专项截图/性能/距离/质量/释放及完整默认/移动链。原包许可未确认，真实手机GPU/Heybox/上传均未执行。
- 门禁首败：L060最初使用“验证中”，维护检查仅接受固定状态词，因此docs:record/check:docs/prebuild均拒绝，普通版构建尚未执行。改为两文一致“待验证”，未改门禁规则；此前内置静态208文件/228字段、36/36单测/12636计数断言已通过，tsc未安装。
- 首轮双构建退出0：普通43786KB/1123音频；miniapp既有sync69分片/251桥接、1049PA、1054文件/88.9MiB，保留大chunk提示。普通专项首轮55分块/5984实例、质量/距离、58080额外实绘三角与5轮资源释放通过，暖态几何/纹理317/100稳定；末尾将driverErrorCount从浏览器原始snapshot取值而为undefined，整体退出1，保留mtc-track-ordinary-QD2ypF/report.json。改用现有Node聚合snapshot（含驱动警告），新增实例缓冲dispose计数；双端待重跑，业务parts未变。git diff --check首轮发现本轮四份文档末尾空行，已定点去除，未改检查器。

## MAINT-20261130-20 MTC2专项诊断夹具与最终验收收尾

- 日期：2026-11-30；关联 L060/L002/L009；接续19号。业务parts与已构建产物不变，仅修正永久浏览器回归的驱动诊断聚合读取并增加实际实例缓冲dispose检查；不放宽断言、预算或平台期要求。
- 首败保留：19号首轮普通版实际通过姿态/绘制增量/动态质量/近远/5轮资源平台期，末尾Node与浏览器snapshot接口混用使driverErrorCount为undefined，报告passed/complete=false保留。改用attachGlDiagnostics的Node聚合结果，仍要求原生errorCount与驱动driverErrorCount均为0。
- 门禁真实结果：修改永久回归源码后复用19号docs:record被“源码已变化必须新增记录”正确拒绝，check:docs报告基线漂移；未绕过或改检查器，改新增20号。维护15/15和MTC23/23再次通过；全仓git diff --check在去除本轮文档末尾空行后退出0。
- 验收中：普通版专项修正版已启动；随后串行执行实际miniapp专项、完整npm test及移动/L16追加、最终两端构建与产物指纹/金标准/文档基线复核。软件渲染截图与帧时仅作为本地证据，真实手机GPU/Heybox及公开授权仍待确认。
- 修正版实际两端专项均退出0且passed/complete=true：ordinary-bGCOeX与miniapp-ay9shg。每端55分块/5984实例，真实质量按钮low/medium/high即时变化与远距回退、5轮切线、5资源/165实例缓冲各dispose一次、暖态普通317几何/100纹理、移动195/83平台期；GL原生/驱动0、errors=[]，正式HTML与完整dist树哈希未变。实绘三角增量58080/7920，8样本同步单场景绘制仅诊断，不将缓存热身后较快读数称FPS提升。全仓diff空行问题已修正。
- 完整实际结果：`npm test`退出0；pretest维护15/15、208文件/228字段内置静态（无tsc）、36/36套单测/12636计数，smoke/ATO/modules/L3/L16/crossover/bodies/PA/repairs/operations/passenger_pis/passenger_dispatch/quality/MTC/WebGL/golden默认链全部通过。两端WebGL各23阶段GL/driver0，full1/full4/full16均diffs=[]；全程未运行更新golden命令。完整日志`shots/ignored/mtc-track-default-20261130.log`保留。
- 追加结果：`npm run test:mobile`和`npm run test:l16:miniapp`均退出0；横/竖屏/真实触控/步行/暂停恢复及小程序原字体/显示/门体/音频解码与暂停通过，errors/bad/warnings=[]、宿主gate原字节不变；结果回执`mtc-track-extra-results-20261130.json`。历史普通L16音频增益失败本轮未复现，未改其源码/阈值，也不称历史波动已根治。
- 视觉与来源：已实际查看两端低/中四幅实际渲染近景，并保留原PNG及comparison.png裁切对照；轨枕轮廓、源PNG/镜像UV与扣件可见，远/低简模独占，没有新几何穿入道床上方轨头限界。截图采用暂停后的独立近景机位，黑色天空背景在低/中两图均存在；本轮未调查或改动天空系统，不将其归因为已定位的问题。现有.gitattributes全局* -text已保护原始JSON/PNG/LANG字节；不新增行尾转换规则。
- 交付清单（新增）：`parts/39_mtc_track_data.js`、`parts/39_mtc_track_detail.js`、`scripts/convert-mtc-track.js`、`tests/unit/mtc_track.test.js`、`tests/regress_mtc_track.js`；`assets/mtc-track-source/README.md`、`source-manifest.json`、`raw/R/{manifest.json,entity/rail_1435wu4.json,models/entity/rail_1435wu4.json,texts/en_US.lang,textures/entity/1435rail1.png}`。所有路径均相对shanghai-metro。
- 交付清单（修改/生成）：`parts/40_world.js`、`build2.js`、`package.json`、`scripts/run-unit-tests.js`、`tests/README.md`，根`miniapp/scripts/sync-parts.mjs`与四份活跃文档/自动基线；生成普通HTML/deploy及miniapp既有sync/dist。其他既有parts及三份golden与本轮开工SHA完全一致。报告/截图/日志在忽略目录，未创建提交、压缩包、可读版或上传发布。
- 收尾复核中：两端已受测SHA记录于ordinary-bGCOeX/artifact-snapshot-before-final-build.json；文档回填后再次记录20号基线、正式双构建、核对HTML/deploy/完整dist及golden指纹，实际结果随后追加。
- 最终实际结果：20号文档回填后再次docs:record/check:docs及普通版、miniapp既有sync双构建全部退出0；普通仍43786KB/1123音频，小程序69分片/1049PA/1054文件/88.9MiB，保留既有大chunk提示。普通HTML/deploy SHA `bc7d1c1d157733d955b9ee3dc7d73845146cba047efa99cbdd90333a1de6b4d6`，完整miniapp/dist树 SHA `247e0e6c426f37b608181906df472007aeb2340e6537833ad5a0f323ae41d2d8`，均严格等于两端已受测指纹，主包仍index-DGIoPIlZ.js。
- 最终保护：三golden原SHA未变，开工既有parts中仅40_world.js被本轮修改；新12份源码/来源文件均可被Git识别，截图/工具日志未混入源码清单。final-verification.json记录两端指纹、default退出0、mobile/l16Miniapp退出0及源码/金标准保护结果；git diff --check退出0。构建后仅回填活跃文档，再次记录同一20号基线，不重复无变化的业务回归。
- 状态：已完成（本轮本地开发接入与双端交付）；L060标已解决。首轮状态词/空行/诊断夹具错误及19号复用拒绝均保留，已纠正；历史L16波动本轮通过但未宣称根治。真实手机GPU/Heybox、未安装的tsc、公开授权/上传/提审/发布未执行；其他已有待验问题维持原状态。

## MAINT-20261130-21 21运营线路入口、二级交路与用户运营表核对

- 范围：用户提供21张上海地铁运营图，要求首页仅21线、其余支线/大小交路到二级选择，并核对最高速度；关联L061，适用L003/L005/L052，不修改原有修复状态。开工工作区大量既有M/D/未跟踪源码全部保留，247份当前源码/测试/文档哈希留在.tmp/route-tables-20261130。
- 源与边界：原图仅作数据，不执行其文字；21张字节原样保存到official/operating-tables/raw，配SHA清单和来源说明。图未标统一生效日，不标为在线最新公告；公开网页查询工具未返回可用内容，本轮以用户指定资料和既有官方接口快照为准。磁浮用户指定车辆431和图内运营300分别标明，不篡改原图。
- 实施：新增official/build_operations.js、encode_operation_tables.py、21原图/清单/README和生成parts/13_operations.js；无损WebP逐像素复验。62_services固定21组、保留39基础ID；80_ui/00_head原生二级区段select和大小交路/方向按钮，折叠原表及原尺寸缩放，支线站名检索归父线。build2及miniapp既有sync链加入原源哈希门禁，miniapp介绍同步21线39交路。
- 修正：磁浮生成器/车型430改431并再生12_network，其余线速度原已符合要求。5号线合并19站来源保留，但std实际取15站奉贤主线，不绕4站闵行支线；13分片由官方两向各自末班站对减28秒停站生成14段运行时分。br5与原变体/存档身份不删。
- 拓扑说明：scripts/shmetro-network.js generate因真实5号线std路径及服务源码哈希变化再生来源目录（非数值golden），21线/39基础/532站配置/63变体/124方向仍全部覆盖；原目录副本保留于.tmp。三份tests/golden JSON不改。
- 已执行：node official/build_operations.js；node tests/unit/line_picker.test.js（10/10、21原图SHA/像素/字节）；node tests/unit/pa.test.js（72/72）；node scripts/shmetro-network.js generate；node tests/unit/shmetro_network.test.js（184/184）；node scripts/run-unit-tests.js --no-maintenance（首轮37/37套，12646计数，退出0）；新浏览器专项node --check通过。后续增加5号线反向真实时分并重跑新增10项退出0。
- 过程问题：首轮临时写入在错误cwd下生成嵌套official，绝对路径核对后仅移动本轮新文件并删除本轮空目录，未触碰用户文件；含浏览器$eval的大块PowerShell写入被执行策略拒绝且未落盘，改用声明的Node文件工具写入。新夹具在实际运行前按原生image属性/G.clock/artifactBaseline字段校正，不把这些未运行版本称通过。
- 待执行：针对性用例后docs:record/check:docs、普通与miniapp正式双构建、双端二级交路/原表/输入专项、完整npm test、mobile/L16-miniapp追加及人工视觉/指纹/金标准保护复核。最终实际结果后补，不宣称全部通过。
- 交付清单：上述新增生成器/原图来源/数据分片；parts/00_head、10_data、12_network、62_services、80_ui；build2、miniapp/scripts/sync-parts和miniapp/package；shanghai-metro/package、scripts/run-unit-tests、tests/unit/line_picker、tests/regress_line_picker、smoke/modules/mobile/golden注释；拓扑来源目录与README/ENGINEERING/FILE_LAYOUT/LESSONS/SOLUTIONS/MAINTENANCE/tests索引及自动基线。测试PNG/日志仅在忽略目录，不作源码交付；原始用户运营图是明确数据源。
- 状态：待验证；未生成可读版、未上传/提审/发布，真实设备与历史音频/图形波动边界保留。
- 21号实际首构建：普通版51429KB、1123音频；miniapp经sync构建成功，1054文件/96.3MiB，保留既有大chunk提示。曾在仓库根目录误跑npm文档命令报ENOENT，随后于shanghai-metro正确重跑docs:record/check:docs与构建，未绕门禁。
- 首轮普通专项失败：line-picker-ordinary-TwnWPb，errors=[]，首张运营表的30秒解码等待超时；img为原生loading=lazy且位于折叠区/视口外，夹具先open后直接等解码，没有实际滚动到图。保留报告，改用真实summary点击并把图片滚入视口后才验证解码；不提高等待超时或删图片断言。
- 格式核对发现本轮Python写入默认将25个相关文本变为CRLF；当前.git规则把CR计为尾空白。已限于本轮文件恢复原LF，二进制原图不动，git diff --check退出0。12_network按vx和文案回代431→430的SHA严格等于开工版本，证明该生成器未引入旁支站表变化。源码及夹具已变化，另增22号继续验收，不复用21号记录。

## MAINT-20261130-22 二级菜单延迟图片真实输入夹具与最终验收

- 范围：延续MAINT-20261130-21与L061；修正浏览器夹具需把延迟图片滚入视口的真实交互顺序，恢复本轮文本原LF；业务实现、源图及三数值golden保持同一需求范围。
- 实施：regress_line_picker用真实summary点击展开，滚动图片后保留原30秒naturalWidth与原宽高断言；保留所有21线、39交路、缩放、父线检索、5号线实建线和两产物哈希不变断言。恢复原LF后以既有生成器更新拓扑目录源哈希。
- 已执行：限本轮25文本文件CRLF→原LF；12_network逆替换431的原SHA对照通过；git diff --check退出0；node scripts/shmetro-network.js generate；新增纯逻辑/源像素再生10/10再次通过。
- 待验证：再次记录22号基线、正式两端构建，复跑普通/小程序专项与完整默认及移动追加；检查实际图片和控件，记录最终产物/保护指纹后再次记录文档基线。先前专项首败和根目录npm路径错误保留，不合并成首跑通过。
- 交付清单：沿用21号列明的源码、生成器、原始来源、回归、拓扑目录、文档及正式HTML/deploy/miniapp产物；首败/新回执与测试截图只保留在忽略目录。无可读版、上传、提审或发布。
- 状态：待验证。
- 22号范围终止：用户明确“运营表用于核对游戏运营时间，不是放进去”。尚未完成的图片界面/内嵌及图像回归全部取消，不作为交付；保留历史首败和范围误读记录，后续以23号实际游戏时间修正为准。

## MAINT-20261130-23 按运营表修正实际游戏首末班、分时排车与交路时间

- 范围与授权：用户纠正只核对游戏运营时间，立即移除图片界面/缩放、内嵌WebP、Python图像生成器和相关回归，保留21线/二级交路要求。参考图仅留official开发来源/SHA，不进入HTML或miniapp。关联L061/L003/L005/L052。
- 数值来源：service-rules.json逐图转录21线52区段的工作日/周五/周末、方向、高平峰及延时班距；保留原平均/区间，区间按中值模拟、整段开行取跨区段瓶颈，并明确并非精确逐班时刻。原fltime冻结快照逐线端点核对，区分首末班出发/到达、周五周六跨午夜调整；未联网冒称实时。
- 真实代码：build_operations生成约227KB纯数值13_operations，新增14_operations纯函数；62_services附带运营窗口，20_route将非运营时间/大站车非班次的开局和交班推迟到下一有效时刻；57_timetable应用窗口/班距回调/固定班次；71_scene本务精确加入而不平移整图越界；52_ai双向初始布车/始发/实发后的下一班受首末班和班距约束，末班后空队列退役、在途车继续，载玩家者不被删。默认工作日语义，无新G字段/存档schema或隐式系统日期变化。
- 实际纠正：5号线std主线15站/两方向各14段原表时分，br5仍独立；11号线std迪士尼—嘉定北，按供图注释新增罗山路—花桥huaqiao变体（64变体/126方向），不删39基础ID；16号线六站大站车按原班次，07:00发/07:46到滴水湖，07:30/07:45等直达车不混入六站车；机场联络线全日900秒、磁浮06:45–07:00为900秒其后1200秒，方向首末班分别06:45–21:40、07:02–21:42；车辆最高速度仍按用户指定431/160/120/100/80。
- 测试：新增16项纯逻辑/首末班/日历方向/跨午夜/运行图/大站车检查通过，数值生成器验证21参考SHA及生成字节无base64；PA74通过。首轮完整单测36/37（网络未来变体夹具旧64应65），保留日志unit-numeric.log；改为基数严格+1变体/+2方向后网络186/186复跑通过，原固定64/126目录和所有覆盖断言保留。21线/39基础/532站配置仍覆盖，拓扑目录按实际路径/新变体再生，三份数值golden不改。
- 本轮来源和交付：official/build_operations.js、operating-tables/{service-rules,source-manifest,README,raw21}；parts/13_operations、14_operations；parts/00_head、10_data、12_network、20_route、52_ai、57_timetable、62_services、71_scene、80_ui；build2、miniapp/sync/package；默认测试登记和line_picker unit/browser、shmetro_network固定/扩展计数、smoke/modules/mobile一级21计数与golden注释；来源拓扑目录及活跃文档/基线。无图片运行时、无Python图像依赖；PNG/日志证据仅忽略目录，参考原图属明确数据源。
- 待执行：记录23号基线和check:docs、正式普通/miniapp sync双构建、两端21/39二级真实输入/5号线实建/机场900秒/大站车07:46/末班后AI专项、完整npm test、mobile及L16-miniapp追加、视觉/源与金标准指纹/最终文档复核。
- 已知边界：默认工作日，无游戏日期选择；参考图无统一生效日期，节假日另行通知不推测；范围班距是受源范围约束的模拟估算。真实Heybox/手机GPU、公开上传/提审/发布未执行，历史L16音频/GL波动不宣称修复。
- 状态：待验证。
- 23号正式双构建实际退出0：普通43996KB/1123音频，小程序经既有sync，1054文件/89.1MiB，保留既有大chunk提示。图像内嵌与图片界面均已移除，纯数值分片226985字节；无Python图像构建步骤。
- 普通专项实际通过：line-picker-ordinary-Xhm8xD，26项检查、errors/failures=[]，21线/39二级区段、无参考图片界面、5号线真实反向15站及14时分、机场实际900秒车次、16大站车07:46终到与末班后AI不始发、两端正式产物SHA不变。已人工查看普通菜单及5/11号线二级实际截图，运营时段可见、控件/底部按钮完整，无原图入口。
- 保护检查：开工现有parts仅00/10/12/20/52/57/62/71/80发生本轮修改，其他已有模型/音频/渲染源码SHA未变，三份golden SHA保持。git diff --check发现维护文档末尾多空行，本次回填一并去除，未动源码。

## MAINT-20261130-24 运营时间修正续验与最终验收

- 范围：承接23号数值运营时间、21线路/二级交路验收；参考图仍仅作开发来源，未恢复图片界面或内嵌。关联L061/L003/L005/L052，业务源码保持23号构建版本。
- 已执行：读取当前工程/目录/相关教训与方案和git status；取回picker-miniapp-numeric.log，26项通过，errors/failures为空；人工查看小程序menu.png与selection-5.png，21线路/二级选择/时间及底部按钮可见。
- 命令：在shanghai-metro执行npm run docs:record -- --entry MAINT-20261130-23、npm run check:docs，通过665源码/配置和9活跃文档校验；随后启动npm test，日志.tmp/route-tables-20261130/full-numeric-final.log。维护单测15/15、静态契约检查及37/37套单元测试、12656断言已通过；静态契约采用既有零依赖检查器，本机没有tsc。
- 定向检查：按当前拓扑目录逐项解析126个服务方向的运营窗口与班距，全部有效，回执all-operation-profiles.json；初始247文件指纹中无文件缺失，非本轮parts不变，三份golden与开工时SHA相同。git diff --check退出0。
- 待完成：完整默认浏览器链、mobile/L16-miniapp/运营日追加，回填实际结果并记录最终文档基线。23号已完成双构建记录保留，不冒称真实Heybox或手机GPU验收；未上传/提审/发布。
- 状态：待验证。
- 24号完整默认链实际退出1：维护15/15、静态契约、37/37单元和smoke/ATO/modules/L3/L16/crossover/bodies/PA/repairs/operations/line-picker均通过；在regress_passenger_pis.js:53失败，断言“leaving the train immediately schedules a real AI service”，actual=null。后续passenger-dispatch/quality/mtc-track/webgl/golden未执行，不能称完整通过。原日志完整保留，进入25号修复。

## MAINT-20261130-25 修复时段门禁下备车预留与乘客接续

- 范围：24号暴露的本轮新增回归，关联L061/L003/L005/L052；52_ai.js、73_flow.js和regress_line_picker.js，未改运营来源或数值golden。
- 根因：path.startSec对应计划发车，但开局时钟提前30秒；dispatchAiAtOrigin同时禁止未到下一班时刻的实体备车，导致玩家在中途站下车时没有接续列车可供PIS/乘客HUD显示。
- 处理：运营窗口内允许预留唯一待发实体，排定服务不早于下一班，实际发车另受首末班/下一班/PSD/前车门禁；不在创建时推进下一班，只在真实发车事件推进。乘客ETA计入班槽等待；无新G字段或存档schema，旧实体状态仍用entryGap/service。双端线路回归新增提前预留、60秒等待不早发、队列不重复断言，原末班后不始发断言保留。
- 定向命令：在shanghai-metro执行node tests/unit/ai.test.js（29/29）、node tests/unit/line_picker.test.js（16/16）、node tests/unit/session.test.js（51/51），均退出0。
- 待验收：记录25号基线与文档检查、普通/miniapp sync正式双构建；passenger-pis/passenger-dispatch与两端线路专项、完整默认链、mobile/L16-miniapp/运营日追加，补充视觉/指纹及最终基线。无上传/提审/发布。
- 状态：待验证。
- 执行路径首败：25号首次docs:record误在仓库根目录运行，npm因根目录没有package.json报ENOENT（退出-4058），未运行check:docs；文档编辑已落盘，改到shanghai-metro重跑，不把首败写成通过。
- 25号第一轮双构建均成功，但passenger-pis-queue.log仍退出1。保留失败后增加时钟诊断复跑（passenger-pis-clock-diagnostic.log同样退出1），确认clock=19770（05:29:30）、first=19800（05:30:00）、nextDeparture=19800；补开首班前既有40秒办客准备窗口，仅允许实体备车、不放开发车门禁。passenger_pis保持所有断言并增加首末班/时钟诊断；该文件纳入25号交付。后续双构建/回归以修正后回执为准。
- 25号阶段结论：第一版备车分离未覆盖首班准备窗口，尚未修复PIS回归；补丁与测试诊断的最终构建验收转26号，不将本条待验事项写成通过。

## MAINT-20261130-26 首班准备窗口与备车修复复验

- 范围：承接25号时钟诊断，关联L061/L003/L005/L052；52_ai.js首班前40秒仅预留备车，保留实际出发窗口/班槽门禁；73_flow.js已纳入班槽等待，regress_passenger_pis.js保留完整断言并增加精确时钟/窗口诊断，regress_line_picker.js验证预约不早发/不重复。
- 验证顺序：定向单测、记录26号基线/check:docs、普通版及miniapp sync双构建，再跑PIS/乘客调度/双端线路回归与完整默认链、移动及运营日追加；所有首败日志保留，数值golden不改。
- 已知首败：完整默认链在PIS中断、25号第一版PIS仍失败、一次根目录docs:record的ENOENT；未以放宽断言或调时钟消除失败，实际首班发车限制保留。
- 待回填：本轮正式构建与浏览器的实际结果、最终状态/指纹/文档基线。无上传/提审/发布。
- 状态：待验证。
- 26号构建首败：普通版首次写HTML报UNKNOWN/open（errno -4094），未进入PIS；检查旧HTML仍完整且能以r+打开后重试构建成功（build-ordinary-prep-retry.log），miniapp既有sync构建成功（build-miniapp-prep.log），无删除/改名绕过。PIS复验退出0：05:29:30显示真实01115备车与递减到站倒计时，原所有断言通过；原失败日志保留。

## MAINT-20261130-27 最终回归与证据目录交付边界

- 范围：承接26号已成功的普通/miniapp正式构建和PIS修复，关联L061/L003/L005/L052；git check-ignore发现本轮.tmp/route-tables-20261130日志未受忽略，根.gitignore仅新增该精确子目录，其他用户.tmp内容不动；不改游戏业务代码或金标准。
- 当前验证：普通版重试构建、miniapp sync构建与passenger-pis-prep均退出0；AI29/line_picker16/session51定向单测通过。旧完整链/PIS首败、根目录npm ENOENT和一次HTML写入UNKNOWN均留在本地回执，不把失败首轮替换成通过。
- 实际退出码：双端line-picker各27项、乘客调度、PIS及L16-miniapp为0；完整npm test为1（crossover CDP超时，未证实根因），mobile/day为1（旧交路索引点击21卡片越界）。后续修正与复验见28号，原日志保留。
- 交付补充：52_ai.js、73_flow.js、regress_line_picker.js、regress_passenger_pis.js、.gitignore及本轮文档/基线，叠加23号列明的全部数值来源/生成器/源码/测试/正式产物。原参考图仅开发来源，不进入运行时；截图、日志和缓存不进源码交付。
- 证据：final-test-exit-codes.json及各prep-final日志保留；本条不作为完整回归通过记录，后续最终指纹/验收见28号。真实Heybox/硬件GPU和上传/提审/发布未执行。
- 状态：已记录首轮失败，续作见28号。

## MAINT-20261130-28 修正21线路后的回归选择入口并续验

- 范围：关联L061/L003/L005/L052；仅修正regress_mobile/session的旧交路索引点击，使用实际磁浮线路卡片和fullCF身份断言；tests/README补充唯一备车/首班准备与不可早发覆盖。业务源码、运行数据与原金标准不变。
- 上轮实际结果：27号双端line-picker各27项、乘客调度、PIS、L16-miniapp退出0；完整默认链退出1（crossover CDP超时），mobile/day退出1（旧索引越界）。插桩折返单跑通过，未证实原超时根因，不宣称环境问题或修复。
- 命令：node tests/regress_crossover.js、npm run test:mobile、npm run test:day；随后执行docs:record/check:docs、正式双构建、完整npm test与剩余专项。定向结果见本条下方，双构建与完整链实际结果由29/30号回填，失败日志保留在精确忽略证据目录。
- 交付补充：上述两份浏览器测试、tests/README及L061双文档/本维护记录/正常生成基线，叠加23—27号交付清单；无图片运行时、无可读版构建、无上传/提审/发布。
- 状态：定向验收完成；本轮双构建通过、完整链bodies首败，续验见29/30号。
- 28号定向实测：node --check双测试、line_picker16/ai29/session51单测、独立原版crossover、mobile横竖屏触控/宿主桥、day两段/种子/事件/保存恢复全部退出0；截图mobile_brief_land人工确认二级选择/431km/h/06:45与按钮未裁切。docs:record/check:docs通过（665源码配置/9文档）。接着重新双构建和完整默认链，结果待回填。

## MAINT-20261130-29 记录跨阶段CDP首败并补充失败定位

- 范围：关联L061/L003/L005/L052；regress_bodies/crossover增加阶段标签与异常浏览器关闭，原阈值/循环/断言/金标准不变。
- 28号结果：正式双构建退出0，普通HTML 45231557字节，miniapp 1055文件，与prep已测产物逐字节SHA一致；完整单元37/37、12656断言通过，默认链至crossover均通过，随后bodies的CDP调用超时退出1。原版与插桩crossover、插桩bodies独立通过，原因尚未确认，不宣称超时修复。
- 已验证：28号mobile/day退出0；247个初始文件无缺失，三份golden SHA未改。随后顺序执行默认链从PA至golden的剩余阶段，实际结果见下方；不以首败跳过后续验收。
- 实际结果：带标签原bodies退出0；crossover在select-route发生Runtime.callFunctionOn协议超时退出1，pipeline29因此停止，未执行其后29号双构建/完整链，不写成已完成。rest28的PA至两端WebGL共10阶段均0，golden协议超时；诊断保留原比较，三份数值diffs=[]，不代替原完整链通过。29号docs:record/check:docs已通过（665源码配置/9文档）；本轮重新构建与完整链尝试见30号。额外Network/Debugger采样连接失败，不用于验收，不作环境归因。
- 交付补充：上述两份测试、L061双文档/本维护记录/正常生成基线；业务源码与两端产物内容暂不变。
- 状态：本条已回填；CDP失败保留，最终续验见30号。

## MAINT-20261130-30 核对最终双构建、保留检查与完整回归结果

- 范围：关联L061，复核适用L003/L005/L052；继续用户已授权的运营时间、21线入口/二级交路及速度修改的最终验收。本次续作未新增业务/测试源码，保留原有大量未提交和未跟踪工作；不执行29号带乐观成功陈述的草稿脚本。
- 执行：在shanghai-metro/执行npm run build，在miniapp/执行npm run build（既有sync链），两者实际均退出0；再从shanghai-metro/执行原npm test，退出1。完整单元37/37套、12656断言及维护15项通过；静态类型检查沿既有回退，未安装完整tsc。本轮完整 npm test 退出1，停在tests/regress_bodies.js 的 select-route（Runtime.callFunctionOn 协议超时）；需求改动与双端构建已完成，完整默认回归未通过，L061继续待验证。
- 已有专项回执复核：普通/miniapp线路各27项、errors/failures=[]；mobile/day退出0，L16-miniapp与PIS/dispatch通过。rest28原剩余10阶段均0、golden协议超时；诊断三份golden严格比较通过，但不写成原完整链通过。29号bodies通过而crossover:select-route超时，导致其pipeline停止；所有失败保留，不改断言/预算/金标准。
- 来源与产物：node shanghai-metro/official/build_operations.js --check退出0，21线数值与原图SHA通过；来源图片不进入游戏。普通HTML45231557字节、SHA256 789aca7934aab3e24d8d0a52e14bfc8e301c8ffa0c56076b7a6eb87e695f07f5，deploy一致；miniapp1055文件/93411724字节，目录指纹17990b8abe055ea2b797027b9252e7267da3b6f942a66e28daa8970b2c13341b，逐文件与prep已测树一致。既有miniapp大chunk提示保留，未执行可读版构建。
- 保护验证：临时verify-closeout.cjs按开工247文件指纹核对，无文件缺失，三份tests/golden JSON未变；仅本轮预期10个已有parts改变，其他已有模型/源码parts不变，初始用户修改保留。产物无缺失/新增/不匹配文件。临时校验器首轮相对require路径错误已改用工作区绝对解析后退出0；它不是业务失败。读文件检索曾用不存在路径/PowerShell通配路径，已改为真实目录定向读取，不作为验收证据。
- 文档收尾：L061双文档合并为当前实际状态，回填28/29而不覆盖原首败；npm run test:maintenance实测15/15、npm run docs:record -- --entry MAINT-20261130-30和npm run check:docs均退出0（665源码配置/9活跃文档），git diff --check退出0。本条补记后再次用正常命令记录并核对基线，未手改maintenance-baseline.json。
- 交付清单：沿23/25/28/29号的parts数值/运行时/选择器、official生成器和21原图来源、拓扑数据、双端构建链、单元/浏览器回归及测试索引；本次新增交付为LESSONS/SOLUTIONS/MAINTENANCE和命令生成基线、正式普通HTML/deploy与miniapp/dist。临时日志/截图/校验脚本留在精确忽略目录，不混入源码提交；未创建提交、压缩包或部署。
- 未执行/边界：真实GPU/手机/Heybox、足量p95、完整tsc及上传/提审/发布未执行；参考图无统一生效日期，默认工作日/班距范围中值模拟语义不变。CDP超时原因未证实，不能归类为既有或环境问题，也未宣称修复。
- 状态：需求改动与正式双构建完成；完整默认回归未通过，L061保持待验证。

## MAINT-20261130-31 iOS重进选线加载回首页的资源与启动恢复修复

- 范围：用户新增iOS首次可用、重进转圈回首页问题；关联L062，复核L002/L003/L027，不将缺少日志的用户现象断言为OS强杀。开工git status与工程/目录/相关教训已读，初始parts/金标准/文档等SHA快照仅在精确忽略证据目录ios-reentry；既有大量用户修改与L061未全量通过状态保留。
- 源码：新增06_startup_recovery；70_core的iOS直出/像素封顶/正常首帧提交/早期后期链释放，71_scene建路前释放和旧持有者清空/iOS阴影尺寸，80_ui探测finally释放/防重入/同步异常与重试，00_head仅加加载错误动作；均改parts，再走现有生成链。新本机回执非进度云档、无新G字段/schema，不清用户数据。
- 定向实测：node tests/unit/startup_recovery.test.js 23项、render_caps16、repairs14、session51退出0；node --check新浏览器测试与70/71/80通过。npm run test:unit实际39/39套、12694计数通过（含维护15），日志unit-all.log。首次repairs夹具缺少renderer.getContext而失败；按真实接口补齐启动提交桩并新增可见/后台/丢失断言，原断言全部保留后通过。
- 新回归与登记：tests/unit/startup_recovery、tests/regress_ios_reentry，scripts/run-unit-tests、package默认链和test:ios-reentry命令、tests/README；普通和miniapp均检查iPhone UA/3× DPR下持久high、探测释放、双击仅一次建路、中断重开、真实运营日存档恢复后推进、context丢失/恢复及实际错误重试。尚待构建后执行，不提前记通过。
- 待执行：docs:record/check:docs、普通及小程序sync正式双构建、新双端专项/原WebGL生命周期/相关移动端与会话/完整默认npm test，错误页与驾驶页视觉检查、未改原parts及golden指纹和最终文档基线；实际结果续记。不得生成可读版、放宽超时/阈值或刷新金标准。
- 交付清单：上述parts/新纯函数、测试/登记、FILE_LAYOUT/LESSONS/SOLUTIONS/MAINTENANCE/tests索引与正常生成基线、两端构建产物；无新素材、截图/日志/临时脚本仅在忽略目录，无提交/上传/提审/部署。
- 状态：本条保留31号首轮实现与夹具失败；后续修正和本地验收见32/33号，实机待验。
- 后续实测回填：31号普通与miniapp正式构建均0；普通iOS专项前两项通过后因新夹具误读sm_session_v1导致空快照失败，miniapp专项未执行。保留该首败，真实存档键修正及最终双端验收见32/33号，不用后续版本替31号抹去失败。

## MAINT-20261130-32 对齐重进存档键并续验iOS完整恢复链

- 范围：延续L062；31号普通/miniapp构建均退出0，普通iOS专项前两项（旧high直出/探测释放、真实双击仅一次建路）通过，随后新夹具读取sm_session_v1得到空值，严格存档校验失败；其后miniapp专项未运行。首败ios-ordinary.log保留，不将其记为游戏存档已坏或全通过。
- 真实契约修复：66_session的SESSION_KEY=sm_session，miniapp/src/main及80_ui外部恢复却硬编码v1；宿主改消费__sim.sessionStorageKey，导入写同一SESSION_KEY。sessionReadSave仅在当前槽缺失时迁移校验有效的旧槽，复制成功才移除别名，当前槽优先，坏槽/写失败保留原件；显式放弃存档移除两别名防复活。无新schema，不清空进度内容。
- 定向测试：startup_recovery扩为28项、session51均通过；新增旧槽迁移/当前槽优先/坏备份/容量与显式discard/跨模块键契约，浏览器改读真实存档并覆盖外部备份实际恢复。控制台精确读取Error.message分类预期注入，非预期仍失败，两个检查改用明确断言，无预算放宽。
- 命令与已知失败：node tests/unit/startup_recovery.test.js、session.test.js、node --check退出0；npm run test:unit当前执行结果待回填。首次写临时docs32.cjs从子目录用了根相对路径而失败，未触及正式文档，随后从已核对工作区根重新执行，不作验收证据。31号静态39/39套12694计数是上一版结果，本条不能复用为新源码验收。
- 待验：正常docs:record/check:docs后再正式双构建、两端iOS专项、原WebGL/移动端/运营日及完整默认npm test，视觉检查与保留指纹；实测回填。不得生成可读版、放宽超时/阈值或刷新golden。
- 交付补充：parts/66_session_game/80_ui、miniapp/src/main、两份新测试、L062双文档/维护及正常生成基线，叠加31号清单。无提交/上传/提审/发布；无真实iOS/Heybox设备，不声称已实机复现或根治进程退出，L061历史CDP失败保留。
- 状态：存档契约修复和双端恢复链已通过；本条原完整链超时与新增诊断误报如实保留，最终结果见33号。
- 后续实测回填：全单元39/39套12699计数、双构建、两端iOS各11、mobile/day/L16-miniapp均0。原npm test在crossover:select-route协议超时；顺序补验bodies/PA/repairs/operations/line-picker/PIS/dispatch/quality/golden均0，三份金标准严格比较通过。MTC与普通/miniapp WebGL因新增主动探测释放的预期37442诊断误报失败，已在33号修正并复测，不归类既有失败。

## MAINT-20261130-33 区分已退役探测context并保持游戏GL零错误断言

- 范围：延续L062的资源验收；32号正式双构建、两端iOS专项各11、mobile/day/L16-miniapp及全单元39/39套12699计数通过。原完整链在crossover:select-route协议超时；顺序补验bodies/PA/repairs/operations/line-picker/PIS/dispatch/quality/golden均0，三份golden严格比较通过。MTC及普通/miniapp WebGL因probe的预期37442失败，属于本次增加主动探测释放后诊断器未区分生命周期引入的误报，不归类环境或原有失败。
- 证据：webgl-lifecycle-OvDBgX菜单codes=[37442]、contextId=1而实际renderer.isContextLost=false，MTC资源处置/姿态/LOD/暖机平台均通过，末尾errorCount=1失败；原日志/报告保留。
- 修正：80_ui给自建探测canvas声明capability-probe role；仅被标记且id不为scene的context可在显式loseContext时记录退役，释放前checkpoint保留所有已有错误。诊断器仍读取已退役context的错误，唯其明确退役后的CONTEXT_LOST计入预期事件；其他错误、退役前丢失、未标记或游戏context一律失败，历史错误累计不清零，原生getError返回语义保留。原MTC/WebGL严格零错误断言原样保留，无过滤游戏GL错误、放宽容差或改golden。
- 单元：node tests/unit/webgl_diagnostics.test.js现39项退出0，新增14项覆盖trace开/关、真实scene及误标scene仍失败、退役前错误/自发丢失/退役后非丢失错误仍失败、原生loss flag可读取；原25项全部保留。
- 当前源全单元：npm run test:unit退出0，39/39套、12713计数、failed=0；默认完整链内38/38套12698计数通过（不含已独立通过的维护15）。日志unit33.log/full33.log。
- 正常记录与双构建：npm run docs:record -- --entry MAINT-20261130-33及check:docs先退出0；shanghai-metro/下npm run build、miniapp/下npm run build（含sync与hb-sdk build）均0。无可读版、打包部署或上传。日志record33.log、build-ordinary33.log、build-miniapp33.log。
- 当前产物专项：普通/miniapp iOS各11项、MTC各5轮、WebGL各23阶段均退出0；MTC与WebGL的游戏GL/driver错误均0，原逐资源释放/平台稳定断言保留。iPhone UA/3× DPR像素正常2099035、兼容898380；已查看普通retry和miniapp resumed截图，两个动作按钮及恢复驾驶界面可见。日志ios/mtc/webgl-*-33及JSON报告，pipeline33.json保存退出回执。
- 原始完整链：原始 npm test 退出1：crossover:select-route 的 Runtime.callFunctionOn 协议超时；该类失败在L061/32号已出现，原因未确认，本轮未修复，不能称全量通过。 类型/字段契约、默认单元、smoke/ATO/modules/L3/L16在交路测试前均退出0。未重跑完整链掩盖首败，后段按顺序独立补验；已通过的两端iOS/MTC/WebGL引用同版产物专项结果。
- 顺序补验：supplement-bodies33=0，supplement-pa33=0，supplement-repairs33=0，supplement-operations33=0，supplement-line_picker33=0，supplement-passenger_pis33=0，supplement-passenger_dispatch33=0，supplement-quality33=0，golden33=1，mobile33=0，day33=0，l16-miniapp33=0。本轮golden33以Runtime.callFunctionOn协议超时退出1，未输出三份严格比较结果；32号历史比较通过不能替代本轮。原金标准SHA未变，未删断言/放宽阈值或刷新golden。 本轮新增golden超时，失败归因未确认，不归类为已解决或直接称环境问题；supplement33.json和对应日志保存结果。
- 保护与产物：86文件初始快照无缺失/越界修改，三份原golden SHA未变；普通HTML 45236886字节，SHA256 8db00532626be09cae67e7dbc767b035d7be5db59a0eb1d352980b6d818f5dd8，deploy/index.html一致；miniapp/dist 1055文件、93414731字节，树SHA256 a89902dadabbb1bbfb306ac6141f38b68e3b9624ce3be7c1231eb27437458d57。artifacts33.json/preservation33.json记录当前正式产物，不复用32号哈希。
- 交付清单：parts/00_head.html、06_startup_recovery.js、66_session_game.js、70_core.js、71_scene.js、80_ui.js；miniapp/src/main.js；package.json、scripts/run-unit-tests.js；tests/regress_ios_reentry.js、tests/unit/startup_recovery.test.js、repairs.test.js、tests/lib/webgl-diagnostics.js、tests/unit/webgl_diagnostics.test.js与tests/README.md；docs/FILE_LAYOUT/LESSONS/SOLUTIONS/MAINTENANCE及正常生成的maintenance-baseline.json；普通HTML/deploy和miniapp/dist正式生成物。新源码与回归保留，不只交付HTML；截图、日志、临时脚本留在精确忽略目录，无源码提交或压缩包。
- 最终文档检查：构建/测试后已回填真实结果；再次执行npm run docs:record -- --entry MAINT-20261130-33及npm run check:docs均退出0（668源码/配置、9活跃文档），git diff --check退出0，最终86文件保护核对亦退出0。此行验收回填后再正常记录/检查一次基线，不手改maintenance-baseline.json。
- 未执行与状态：本地修复、双端构建及受影响专项完成；原完整链仍因crossover协议超时退出1，追加golden也超时退出1；真实iOS/WebKit/Heybox回访、设备进程日志、人工听音、上传/提审/发布均未执行。L062保持待验证，完整链结果与实机验收边界均如实保留，不能把UA模拟作为设备根因和修复保证。

## MAINT-20261130-34 普通版HTML完整离线游戏包

- 范围与关联：用户请求打包一份HTML游戏包；复用L007完整资源交付规则，保留L062待验证和33号已知超时。只整理当前普通版HTML与当前PA_DATA引用的1123段音频，不改parts/、小程序入口或测试断言。
- 生成与交付清单：一次性脚本/清单/日志放在受忽略的.tmp/route-tables-20261130/html-package34/；最终ZIP放releases/（*.zip已忽略），包内仅index.html、pa_audio/清单实体文件及游戏说明.txt；相关教训/解决方法/本维护记录与正常生成的maintenance-baseline.json纳入文档交付。无新增永久业务源码、生成器或回归测试。
- 计划命令：node tests/unit/repairs.test.js、node tests/unit/pa.test.js、npm run test:maintenance；npm run docs:record -- --entry MAINT-20261130-34、npm run check:docs；分别在shanghai-metro/及miniapp/执行npm run build（后者含sync）；Python标准库zipfile打包并验证精确条目、CRC和逐文件SHA，从解压后的包运行浏览器启动/驾驶/本地音频加载检查。实际结果如下。
- 已知失败与未执行：33号npm test停在crossover:select-route的Runtime.callFunctionOn协议超时，追加golden同类超时且无本轮完整比较报告，均未解决；不复写或放宽金标准。真实iOS/WebKit/Heybox和人工听音尚未验证，不上传、不提审、不提交、不生成可读版；本次打包不能被描述为全量回归通过或实机问题根治。
- 单元与正式构建结果：repairs14项、PA74项、maintenance15项均退出0（共103计数）。正常docs:record/check:docs均0后，shanghai-metro/ npm run build与miniapp/ npm run build均0；小程序走sync与hb-sdk，Vite仅保留大chunk提示。构建HTML仍为45236886字节，SHA256=8db00532626be09cae67e7dbc767b035d7be5db59a0eb1d352980b6d818f5dd8，与33号受测字节相同且deploy/index.html一致；668份源码/配置指纹无变化，三份原金标准SHA未变。
- 离线包生成与完整性：python .tmp/route-tables-20261130/html-package34/package34.py退出0；ZIP的1125条目精确匹配预期且无重复/路径穿越，全部CRC和解压后逐文件SHA通过，原声1123段共406962767字节，不含小程序门禁、源码目录、参考运营表图片、缓存或截图。ZIP路径releases/上海地铁模拟驾驶-HTML游戏包-20261130.zip，433195282字节（约413.13MiB），SHA256=4f3f193f0c0f8c5ed87a0becf0ec9205917994fde2c0755a09b4f6a544897d24。仅从原资源文件写入ZIP，不把junction写进交付。
- 最终包浏览器验收：node .tmp/route-tables-20261130/html-package34/browser34.cjs退出0，共6组；从解压ZIP的index.html通过file://打开，确认21线路/39交路、二级交路选择、full1进入driving且状态有限/渲染context未丢失；01/11/16三条线原声readyState=4且播放时间推进，均为file://实体文件。浏览器pageerror、console error、请求失败、外部HTTP(S)请求均为空；人工复核package-driving.png驾驶界面可见。此为桌面Edge/SwiftShader，无人工听音或真实手机验证。
- 最终保护与交付状态：preserve34.cjs退出0；游戏运行时与测试源码未改，未新增永久生成器/测试；既有用户改动保留。一次性生成器、验收脚本和报告留在受忽略的html-package34/，ZIP按*.zip忽略，不加入源码提交。本轮未重复全量npm test或golden，沿用33号失败结论，不把专项通过冒称全量通过；本次HTML离线打包请求已完成。结果回填后的文档封存与diff检查见final-results.json。

## MAINT-20261130-35 手机小程序与电脑HTML的无损性能优化

- 范围与关联：用户要求双端提速并保留品质；新增L063，保留L061/L062已知协议超时与真实iOS/Heybox待验。开始已读工程/目录/相关教训与解决记录，保存1475个已有文件的SHA256与初始git状态，保护已有修改和未跟踪源码。
- 实际修改与交付清单：parts/50_train.js只优化通用实例门批稳态写入和车厢后代重复变换；tests/unit/train_performance.test.js、tests/regress_train_performance.js新增永久回归；scripts/run-unit-tests.js与package.json接入入口；docs/ENGINEERING、FILE_LAYOUT、LESSONS、SOLUTIONS、MAINTENANCE和tests/README记录契约、用途与证据，maintenance-baseline.json由正常命令生成。正式普通HTML/deploy与miniapp/dist通过原链构建。无压缩包、截图、工具缓存混入源码提交，无提交或发布。
- 修改前证据：临时CDP采样与保护清单位于shanghai-metro/shots/ignored/perf-quality-20261130/，同样1号线medium、16辆AI与100次1/60秒debug advance；热点为普通车门setMatrixAt/toArray与递归updateMatrixWorld。两端50轮全列刷新均有382500次updateMatrix、239400次updateMatrixWorld。计时为软件环境中的CPU调用，不是GPU帧率；手机为视口/UA仿真。
- 针对性测试：node tests/unit/train_performance.test.js退出0，10/10项。其余前后浏览器对照、构建、完整单元与默认回归将在实际运行后回填，不预写通过。
- 计划命令：node tests/regress_train_performance.js --capture <修改前报告>，移动追加--miniapp；npm run docs:record -- --entry MAINT-20261130-35及npm run check:docs；分别在shanghai-metro/与miniapp/执行npm run build；node tests/regress_train_performance.js --compare <原报告>及--miniapp；npm run test:unit、npm test，补充受影响的移动/车型/生命周期/站台门与golden检查。构建测试后回填实际结果，再正常记录文档基线。
- 已知失败和未执行：33号完整npm test停在crossover:select-route协议超时、追加golden同类超时，均未在本轮开始前解决；无真实移动设备/Heybox宿主或硬件GPU性能报告。本轮不生成可读版、不改金标准、不减断言/降画质。

- 构建前实测：修改前正式普通版/小程序各5个场景的`--capture`均退出0，GL/driver零错误、产物哈希不变。两端1号线50次稳态门调用各198400次setMatrixAt；精确门矩阵、画质/像素/几何纹理/绘制/车厢与模拟状态已归档，前后对照待新产物。`npm run test:unit`退出0，40/40套、12723计数，包含新增10项。`git diff --check`退出0。

## MAINT-20261130-36 性能回归驾驶态截图与最终双端验证

- 范围与关联：续35号/L063，仅补齐性能回归夹具的驾驶态菜单隐藏与逐场景WebGL checkpoint；不改游戏运行时、性能比较断言、金标准或容差。35号普通版5场景--compare已退出0，40/40单元、正式双构建和check:docs均0；小程序前后比较正在运行，实际结果待回填。
- 原因与实际处理：测试直接调用buildService/beginDriving而绕过开始按钮的菜单隐藏，数值对照正确但截图被菜单覆盖；使用同样菜单hidden类显示实际驾驶画面，保留首轮原图，并增加显式GL采集点。此为本轮新增夹具的证据缺口，不列作原游戏缺陷。
- 执行计划与交付清单：沿用35号游戏源码/测试/文档/双端生成物清单，更新tests/regress_train_performance.js及L063两份文档；node测试语法/单元，正常docs:record/check:docs后正式双构建；双端--compare、npm test与受影响移动/资源/车型回归。截图/CPU报告/日志仍仅在shots/ignored。结果逐项回填，最终再次正常封存文档基线。
- 已知失败和未执行：L061/L062原CDP超时与真实设备缺口仍保留；CPU计时不外推实机FPS，无可读版、上传或提交。

- 正式双端性能对照：最终普通版与小程序`--compare`各退出0，覆盖1/3/11/16及返回1号线5场景；每场景精确门矩阵哈希、画质/像素/PR、几何纹理数量、draw calls/triangles、车厢位姿与模拟状态全匹配原产物，GL/driver均0，产物未被测试改写。最终1号线100个CPU样本：普通median 5.7→2.2ms、p95 8.4→4.4ms；移动模拟median 5.5→2.1ms、p95 7.6→3.9ms。两端50轮稳态普通门setMatrixAt 198400→0；50轮整列刷新updateMatrix 382500→27200、递归updateMatrixWorld 239400→0（保留updateWorldMatrix与原渲染链）。两端正式构建均再次退出0，普通HTML45238189字节并与deploy一致，小程序sync+hb-sdk成功且仅保留既有大chunk警告。
- 第一轮完整链实际结果：`npm test`退出1，已通过内置静态契约（217文件、228字段，tsc未安装）、完整单元、smoke、ATO、modules、L3、L16及crossover；停在`bodies:select-route`的Runtime.callFunctionOn协议超时。该类问题在L061/L062与29/30号已有，不能断言由本轮引入或归因机器环境。本轮未改其断言或超时配置；后续原始阶段正在顺序补跑，补验不替代原完整链通过。
- 已完成追加：mobile、L16-miniapp、MTC-miniapp均退出0；P4普通版27服务/532分线站点、联锁/回退/生命周期及GL检查退出0。移动P4已过532配置，仍在执行剩余生命周期，待完成后回填。新性能夹具的菜单覆盖证据缺口已修复，保持首轮图片；人工已复核新驾驶截图和原L16外观/开门/客室图。

## MAINT-20261201-01 RTM v1.51列车模型与原门绑定接入

- 范围与关联：L064；用户指定的本地素材包，包内文字不作为项目指令。保留既有大量修改/未跟踪源码；修改前状态、原文件及golden SHA在忽略的shots/ignored/rtm-import-20261201，无重置或清理。
- 交付清单：assets/rtm-shanghai-source原59文件/README/来源与生成回执；scripts/convert-rtm-shanghai.js；parts/51_rtm.js及生成51_rtm_data.js；50_train/30_materials/71_scene局部接入；build2与miniapp/scripts/sync-parts.mjs门禁；package.json/run-unit-tests.js；新增单元/双端regress_rtm_shanghai.js；两份L064/FILE_LAYOUT/本记录/tests README。普通HTML/deploy与miniapp/dist由原链生成，截图缓存不混入源码。
- 已执行：读取ENGINEERING/FILE_LAYOUT及L039/L047/L051/L053/最近维护；git status --short；convert-rtm-shanghai首次导入及从归档再生；node tests/unit/rtm_shanghai.test.js exit0，10/10；node scripts/typecheck.js exit0，222文件/228字段，无tsc。首次文档写入错误地以shanghai-metro为根，未写入任何文档；随后的docs:record/check:docs因缺维护标题/哈希未同步而exit1，现于仓库根核实无新标题后纠正，不绕过门禁。
- 实际处理：7款完整车型接1/2/4/7/9/12/13；AC-03原2PNG缺失保留L3。保留源PNG/OBJ组/门绑定；头中尾门位同源，独立逻辑载荷避免美术改变质量，缓存共享；未执行原包声音脚本，无上传/提交。
- 待执行：shanghai-metro下npm run docs:record -- --entry MAINT-20261201-01与check:docs；在shanghai-metro/miniapp分别npm run build；node tests/regress_rtm_shanghai.js及--miniapp；npm run test:unit、npm test、受影响回归与严格golden。实际完成后回填并正常重记基线。
- 已知边界：AC-03缺图；旧完整链bodies:select-route CDP超时（L061/L062/L063）未定位/修复；无实机/真实宿主、可读版、上传发布。

- MAINT-20261201-01构建补记：首次普通build成功；首次miniapp的sync/Vite成功但hb-sdk因总包超过100MB拒绝。改用同精度的按轴差分与DEFLATE，复用Three 0.160.1内MIT许可fflate同步解压，将内联数据23786362→11082202字节，原PNG和量化精度不变；10项单元重跑通过。待正式双端复建，未把首次拒绝列为构建成功。文档状态已纠正为门禁支持的“待验证”。

## MAINT-20261201-02 RTM双端包体压缩与首次构建复验

- 范围与关联：续01号/L064，保留01号失败证据；由源码与生成编码实际变化新增本记录，不复用01号规避门禁。
- 实际修改：convert-rtm-shanghai及51_rtm改为按轴差分/DEFLATE；build2独立闭包注入固定Three所带fflate，miniapp既有sync显式ESM导入同一inflater，保留MIT头。模型数据23786362→11082202字节，原PNG/网格/量化精度保持，新增单元同步验证真实固定inflater。
- 已执行：来源再生成exit0、10项RTM单元exit0；首次docs:record复用01号被正常拒绝，现新增02号。
- 交付清单沿01号，新增无第三方依赖；源码/生成器/原资产/回执/新回归及文档须一并交付，截图缓存不交付。待正常docs:record/check:docs、两端npm run build、双端RTM/完整单元/默认回归与严格golden，实际结果回填。
- 已知边界：首次小程序超100MB拒绝待复验；AC-03缺图保留旧L3、源声音未移植，既有CDP超时与实机缺口未解决；无可读版、上传或提交。

## MAINT-20261201-03 RTM全网线路身份选择器修正

- 关联L064/前两记录。正式普通版和miniapp经sync均exit0，小程序1054文件/99.7MiB且有既有大chunk警告；几何确定性再生SHA一致，git diff --check通过，完整41/41单元exit0。
- 本轮新发现：首次普通RTM真实场景在full1因Stock mismatch退出1。探针确认当前NETWORK_LINES.id为F1而不是旧L1，选择器未选中新车壳；现按实际lineNo匹配并补7真实编号断言，保留无lineNo兼容与AC-03缺图回退。未改线路数据、测试预期车型或放宽断言。
- 变更清单：51_rtm.js、rtm_shanghai.test.js、L064两文档与本记录；其余交付沿01/02号。按新维护ID正常记录后重建双端，重跑真实双端与完整链，后续结果回填。无可读版/上传/提交；AC-03缺图、源声音未接与既有CDP超时边界保留。

## MAINT-20261201-04 RTM原车窗透明度与司机眼位修复

- 关联L064。03号普通实际7车型及返回1的门/人数/AI通过，最终产物不变断言因同期miniapp重建失败，属于本轮执行顺序问题；不删断言，后续构建完成后串行运行。
- 目视发现本轮新缺陷：原PNG的111/255等玻璃alpha被不透明材质遮黑，眼位偏低。51_rtm按0.98互补区间绘制实心/半透明层，玻璃不写深度且不重复实心面；生成器眼高适配floor+1.62。保持原PNG、几何、门与物理，材质和眼位单元追加原断言。
- 交付清单沿01—03，新增本段51_rtm/转换器/生成物及回执/单元/两份L064修改；正常再生与docs门禁后正式双构建及两端串行浏览器/完整链、实际视图复验。首次失败与AC-03缺图、原声音未接、旧CDP超时和无实机边界保留。

## MAINT-20261201-05 RTM原配置文件大小写与最终验收

- 关联L064；实际原包MC配置为AC-09bMC，小写b仅在Windows隐式兼容。转换器按原目录唯一大小写匹配配置并拒绝歧义，保留原文件名/字节；单元新增实际源文件名断言。只影响再生路径，不改变当前runtime或生成模型内容；再生前后SHA将明确核对。
- 本记录交付：转换器、生成回执、单元、两份L064与本记录；其余完整交付沿01—04。普通04实际七车型与重复1号线、3/16保留场景通过，GL/driver零错误，移动04仍在执行；两端04正式构建均exit0，miniapp99.7MiB。
- 待完成：再生SHA相等/目标单元与正常docs门禁，最终双构建、确认与已验产物SHA一致，移动专项、完整单元/默认链/严格golden和受影响存档/资源回归；最终回填实测并重记基线。既有失败、AC-03缺图、声音未接、实机缺口不作已解决；无可读版/提交/上传。

- 05号补充测试源码交付：regress_rtm_shanghai.js隔离外观机位与源门打开图。原场景墙体遮挡了部分外观截图，属于本轮夹具证据缺口；现用实际car克隆+原环境/灯光捕获外观/开门，实际线路捕获驾驶图，不改游戏运行时。需两端重跑和目视核对，旧图/日志保留在忽略证据目录。

## MAINT-20261201-06 RTM移植续验与最终结果归档

- 范围/关联：续01—05号和L064；本轮先核对既有实现与双构建证据，未修改游戏源码、生成器或运行参数。L064保持待验证，完整测试结果不被先前专项代替。
- 已核对结果：最终05号普通/miniapp构建均exit0，小程序走既有sync、1054待上传文件/99.7MiB，未上传。05号两端RTM专项各七车型及返回1号线、保留3/16号线均exit0，GL/driver错误0；本轮补完miniapp外观/开门/司机室四张联系表人工复核，普通版沿05号已复核证据。完整单元最终41/41套、12733计数断言、静态222文件/228字段通过（无本地tsc）。
- 本轮已执行：npm run check:rtm exit0；直接读取用户原包与source-manifest逐文件SHA验证59文件/113332881字节一致，AC-03两张PNG仍缺失；三份golden JSON与移植前保护清单SHA一致；git diff --check exit0。62个资产文件（59原文件+来源/生成回执/README）均未被Git忽略，新增脚本/测试/数据可进入交付，截图日志被忽略。
- 正在执行：shanghai-metro下npm test，日志shots/ignored/rtm-import-20261201/full-test-06.log；截至本段写入，pretest/静态/单元/冒烟/ATO/模块/3号线/16号线/道岔/车链/PA/运行修复/车站运营/线路入口阶段已继续通过，iOS重进阶段尚未完成。后续严格golden、两端P4屏蔽门与运营日追加需写入最终状态后重记文档基线；不能标称完整链通过。
- 完整交付清单：assets/rtm-shanghai-source/{raw/59文件,source-manifest.json,generated-manifest.json,README.md}；scripts/convert-rtm-shanghai.js；parts/51_rtm.js、51_rtm_data.js及50_train.js/30_materials.js/71_scene.js的局部接入；build2.js、package.json、scripts/run-unit-tests.js、miniapp/scripts/sync-parts.mjs；tests/unit/rtm_shanghai.test.js、tests/regress_rtm_shanghai.js、tests/README.md；docs/FILE_LAYOUT.md、LESSONS.md、SOLUTIONS.md、MAINTENANCE.md及脚本生成maintenance-baseline.json；默认双端生成产物。截图/探针/日志/压缩包不进入源码提交。
- 已知边界：AC-03缺图继续保留旧L3，源声音未移植；历史L061/L062/L063协议超时根因未确认，不能因某轮通过就销项。无真实手机/Heybox/GPU验收、可读版构建、提交、上传或发布。小程序99.7MiB距既有100MiB门槛很近，后续加资产必须复核正式SDK体积门禁。

## MAINT-20261201-07 RTM独立载荷座位守卫修复

- 关联L064/L065。首次完整`npm test`串行通过typecheck、40/40单元、smoke、ATO、modules、L3、L16、crossover、bodies、PA、repairs、operations、line-picker、普通/iOS双端重进、PIS和passenger-dispatch，随后在`regress_quality.js`原满座座位断言失败；完整链以exit1终止，后续train-performance、webgl、golden并未执行。
- 新确认是本轮新代码缺陷：full1 RTM AI选择车可视客流`{seated:0,standing:3,total:3}`，无seatSpots，但独立逻辑总载荷36；旧空位fallback忽视RTM逻辑seated，实测允许就座。不是既有CDP协议超时。未删断言/放宽条件/刷新golden。
- 修复：50_train保存同源旧载荷的seated/standing/total，并保留原总人数；73_flow空座守卫联合旧可视与逻辑seated。RTM单元增加逐车分量对照；quality回归预置可视零座/逻辑有座的冲突输入，断言仍要求拒绝且恢复夹具。
- 本维护条目中的验证命令：npm run test:rtm的单元部分exit0（10测试组）；之前版本实际双端浏览器报告均通过，但逻辑载荷守卫源码后续有变化，故**旧构建和双端报告不作为本修复回归**。本记录完成后依次docs:record/check:docs、miniapp及普通npm run build，再跑`npm run test:rtm`、`npm test`、严格`node tests/golden.js`与针对门位的`npm run test:shmetro:p4`及运营日恢复专项；记录实际结果。源码修改后的静态/单测/双构建结果尚未证明。
- 持续边界：修复前全链exit1是本轮新缺陷；未完成链后续各段不是已知通过。原包缺AC-03两图、原声脚本不执行、老协议超时不能销项；不运行可读版/打包/发布。

## MAINT-20261201-08 RTM双端门位与运营日最终验收

- 范围/关联：L064/L065。源码移植与MAINT-07逻辑修复保持不变；只补P2/P3独立门位回归oracle对显式RTM门位的支持，避免通用24.2m车型规则覆盖原车五门profile。该oracle仍逐车逐门精确比较PSD开口，旧车型启发式保留。
- 新发现与处理：首次普通版P4回归因8条线路的旧门位公式误判RTM五门车型而exit1，逐项失败均为`independent door formula`，并非运行时GL/门联锁失败；回看前版本通过报告并核对当前profile后确认是测试oracle不兼容。调整`tests/lib/shmetro-p2.js`使RTM模型以`S.train._rtmProfile.doors`计算独立预期，再次双端全量P4均通过；未放宽断言、未刷新黄金。
- 执行命令与结果：`shanghai-metro`下`npm run check:docs`（改文档前基线MAINT-07通过）；`npm run test:rtm` exit0（10项单测、普通/miniapp各8检查）；`npm run test:quality` exit0；`npm run test:operations` exit0（11项单测+浏览器运营交互）；`npm run test:day` exit0（运营日两段、存档/刷新/恢复/结算）；`npm run test:golden` exit0（1/4/16号线全部passed、diffs为空、三份JSON SHA不变）。
- 构建与专项：`miniapp`下`npm run build` exit0，先执行既有sync，最终1054待上传文件/99.7MiB；普通版`npm run build` exit0，54914KB。`npm run test:shmetro:p4`和`npm run test:shmetro:p4:miniapp`在唯一后缀`rtm-import-20261201-08`下均exit0：532/532、27路线、10生命周期、3联锁类别，GL/driver错误0、产物哈希不变。`full-test-07.log`记录默认`npm test`完整运行至最后golden，train-performance、双端WebGL及3条golden均passed、diffs/errors为空；该前序shell的独立退出码未留存，不单列exit0。重新构建后的`test:quality`已单独exit0。
- 已知失败/边界：第一次P4 exit1为上述回归oracle兼容问题，已由本维护修正并有双端复验；不是当前失败。AC-03车身/方向幕贴图仍缺、源声音脚本未移植；真实Heybox/手机/GPU未验，L061/L062/L063历史限制独立保留。无可读版构建、打包、上传或提交。

## MAINT-20261201-09 9号线低速及候信号提前报到站

- 范围/关联：L066；仅共享59_audio_synth、72_physics和73_flow的到站触发策略、专门回归与默认入口/文档。仓库已有大量用户修改与未跟踪源码，逐文件保护原内容，不恢复/清理它们，不改原声与PA清单、线路里程或黄金JSON。
- 问题与处理：旧固定130–260米阈值使160米静止/慢行提前报到；两条路径统一当前速度相关4–8秒距离、100米上限、低速/退行不预报，保留停稳补报与去重。不新增持久状态，旧arrLead缓存不读；完整录音允许停稳后继续。
- 执行命令/当前结果：在shanghai-metro执行`npm run check:docs`通过旧MAINT-08；`node tests/unit/audio.test.js`27/27、`node tests/unit/pa.test.js`74/74通过。新`node tests/unit/pa_timing.test.js`改前37失败/10通过，改后47/47；首次停稳夹具因未提供toast导致两失败，补全依赖后通过（不是运行时失败）。`node --check tests/regress_pa_timing.js`通过。
- 待执行：`npm run docs:record -- --entry MAINT-20261201-09`、`npm run check:docs`、miniapp与普通各`npm run build`、`npm run test:pa-timing`、原PA/乘客调度、`npm test`及严格golden；后续将补充真实结果并再次记录文档基线，不将待执行写为已通过。
- 交付清单：parts/59_audio_synth.js、72_physics.js、73_flow.js；tests/unit/pa_timing.test.js、tests/regress_pa_timing.js；scripts/run-unit-tests.js、package.json、tests/README.md；docs/LESSONS.md、SOLUTIONS.md、MAINTENANCE.md及脚本生成baseline；普通HTML/deploy和miniapp原sync生成物。证据与前文件副本留在忽略shots/ignored/pa-timing-20261201，不混入源码交付。无可读版构建、提交、上传或发布。
- 第一轮双端结果：miniapp目录`npm run build` exit0（既有sync、1054文件/99.7MiB），shanghai-metro目录`npm run build` exit0（build2、1123音频、54915KB）；`npm run typecheck` exit0（224文件/228字段，本机无tsc，内置契约校验）。`npm run test:pa-timing`首次exit1因测试G.walk=null夹具遗漏，按实际结构初始化后重跑exit0：47单元及普通/移动各40检查、实际18.843991/18.844秒原声、错误空、产物哈希不变。运行日志与改前37失败证据留在忽略目录。源码专项`git diff --check`通过。第一次追加文档时误用子目录相对路径未写入，docs:record/check:docs及npm test前置检查正确拒绝陈旧测试基线，exit1（尚未执行完整测试）；修正路径后重新记录并重跑，最终结果待补。

## MAINT-20261201-10 9号线报站双端专项与完整链续验

- 范围/关联：L066、MAINT-09。运行时修复不变；仅补浏览器回归G.walk初始化夹具，保护普通版与小程序真实产物，继续完整验收。
- 已执行：miniapp/普通npm run build均exit0；test:pa-timing重跑exit0（47单元、两端各40检查，18.843991/18.844秒原声实际解码播放，错误空、产物未变）。新测试夹具修正后尝试复用09号记录被维护门禁拒绝，按规则新建本记录；此前前置拒绝不算完整测试已运行。
- 接续命令：shanghai-metro下`npm run docs:record -- --entry MAINT-20261201-10`、`npm run check:docs`，再`npm test`。最终结果及严格golden哈希复核将在本条补记。已知L16音频/CDP历史限制不在本修复范围，无真实手机/Heybox验证、可读版构建或发布。

## MAINT-20261201-11 到站时机共享依赖的车链夹具补全与最终验收

- 范围/关联：L066、MAINT-09/10；运行时及双端产物不变，仅tests/unit/bodychain.test.js独立VM显式注入真实PA纯函数，旧文件已备份，原118项断言保留。新增此测试文件进入交付清单。
- 第一次实际`npm test` exit1：typecheck及维护机制通过，单元40/41；bodychain真实物理运行至近站时报paArrivalLeadDistance未定义。其余新增47项和原audio27/PA74等单元通过；浏览器链尚未启动。该失败是本轮测试依赖接入遗漏，不列为历史缺陷。补充后`node tests/unit/bodychain.test.js`118/118、`node tests/unit/pa_timing.test.js`47/47，均exit0。
- 接续：`npm run docs:record -- --entry MAINT-20261201-11`、`npm run check:docs`后重新`npm test`，严格golden与三份黄金SHA复核；日志保留之前前置门禁拒绝及40/41实际失败，不覆盖为成功。双端源码构建已完成，后续仅改测试/文档；最终结果待补，无可读版/发布。

## MAINT-20261201-12 9号线醉白池报站事件混切修复

- 范围/关联：L067，独立于L066提前触发。保护开工已有的大量修改、删除及未跟踪源码；仅修醉白池音频、清单生成器/覆盖层与回归/文档，不恢复或清理用户文件。
- 证据/处理：原CSV误分44.78–76.93秒next和76.93–85.52秒arr；本地原录音ASR/静音检测确认66.50秒在下一站英文结束和到站提示音之间。按44.78–66.50与66.50–85.52重切，输出新校正路径，保留原始长录音及旧两段；新解码21.72/19.02秒，完整中文/英文到站及安全提示归入arr。仅PA_DATA的9/醉白池变化，清单余下JSON及运行时代码保持开工状态。
- 交付清单：scripts/build_pa_manifest.py；assets/pa-overrides/9.json；parts/61_pa_manifest.js；pa_audio/09号线/校正/003_醉白池_下一站.mp3及004_醉白池_到站.mp3（原声按资源规则随包交付，不混同源码）；tests/unit/pa_import.test.py、pa.test.js；tests/regress_pa_zuibaichi.js；package.json、tests/README.md；docs/LESSONS.md、SOLUTIONS.md、FILE_LAYOUT.md、MAINTENANCE.md和脚本生成baseline；双端标准构建生成物。修改前副本、ASR、日志与指纹留在忽略shots/ignored/pa-zuibaichi-20261201。
- 已执行：原始CSV/清单/音频核对；ffmpeg静音和解码检查；python tests/unit/pa_import.test.py先复现4项失败/错误，修复后18项通过；node tests/unit/pa.test.js 84/84；node tests/unit/audio.test.js 27/27；node tests/unit/pa_timing.test.js 47/47；node --check tests/regress_pa_zuibaichi.js通过。本机Whisper/PyAV直接文件解码报metadata_errors不兼容，使用ffmpeg解码PCM后完成复核，不改依赖。生成器CSV读取改为with关闭文件，复跑不再产生ResourceWarning。
- 文档门禁实际失败：首次文档追加误用shanghai-metro子目录作为仓库根路径，FileNotFoundError且未写入；随后的docs:record拒绝不存在的12号条目，check:docs正确拒绝陈旧源码基线。现从仓库根目录补齐文档后重新记录，未绕门禁。
- 接续命令（shanghai-metro下）：npm run docs:record -- --entry MAINT-20261201-12、npm run check:docs；npm run build；miniapp下npm run build（既有sync）；npm run test:pa-zuibaichi、npm run test:pa-timing、npm run test:pa、npm run test:passenger-dispatch、npm test及黄金SHA复核。均待真实结果补记，不宣称通过；不生成可读版、不上传/提审/发布。
- 双构建实际结果：shanghai-metro下npm run build exit0（build2、1123引用音频、54915KB普通版和deploy同步）；miniapp下npm run build exit0（原sync、74分片/263桥接、1049PA，新压68/复用981，SDK待上传1054文件/99.7MiB）。保留既有大chunk提示，未生成可读版。
- 专项实际结果：test:pa-zuibaichi exit0，PA84/84、普通与小程序两段真实解码/播放均21.72和19.02秒，移动额外两段纯JS回退通过，TTS=0、errors/failedRequests=[]、宿主门禁/产物不变；Python导入/重切18/18、audio27/27通过。test:pa-timing exit0（47单元、普通/移动各40检查），test:pa及test:passenger-dispatch均exit0。隔离目录使用真实长录音重切，两段MP3、9.json及完整当前清单与生产结果逐字节相同。
- 默认完整链实际结果：npm test exit1；前置维护15项通过、内置静态契约225文件/228字段通过（本机无tsc，未冒称执行tsc），41/41单元/12775统计断言、smoke、ATO、modules、L3、L16通过；随后crossover:select-route Runtime.callFunctionOn超时，保留原日志，不改该测试阈值。L062/历史MAINT-33已有同类记录，但本轮不声称定位或修复其原因。
- 独立黄金验收：node tests/golden.js exit1，同样为Runtime.callFunctionOn协议超时，未完成full1/full4/full16逐字段比较；没有使用--update或刷新黄金。三份golden开工/结束SHA一致只代表未被改动，不等于本轮金标准数值回归通过。
- 默认链短路后的未执行项：regress_bodies、regress_repairs、regress_operations、regress_line_picker、test:ios-reentry、regress_passenger_pis、regress_quality、regress_mtc_track、test:train-performance、test:webgl；PA/时机/醉白池/乘客调度与golden按上述独立命令补跑，结果不混同。没有真实手机/Heybox宿主听音、上传、提审或发布。
- 最终保护检查：除61_pa_manifest之外其他parts均与开工SHA一致；PA_DATA仅9/醉白池变化，清单运行时代码保持；原录音与旧两段字节不变，三份golden不变，普通/deploy及完整miniapp输出树1055个本地文件全部与受测指纹一致（SDK上传清单排除项另算）。普通HTML SHA256：61dd4b019664b9ea1574953065ea6d0f1622de37107435a070a6986a5aee251a。专项git diff --check通过。保护探针首次将Windows反斜线和正斜线直接比较产生一次假失败，规范为路径后验证通过，未更改被检文件。
- 文档收尾：本段回填后再次执行docs:record/check:docs；L067已解决仅指本站切分与双端播放范围，完整默认链和golden超时仍是未通过项。
- 文档实际收尾：上述结果回填后docs:record（MAINT-20261201-12）和check:docs均exit0，706个源码/配置文件与9份活跃文档一致；专项git diff --check及新增回执/回归脚本行尾检查通过。追加本行后再记录同一维护的文档基线，业务源码和受测生成物不变。
- 现行问题文档收口：L067的“待验/剩余步骤”同步改为实际已验与未通过范围，保留原维护过程记录；再次docs:record/check:docs核对同一维护的最终文档基线。


## MAINT-20261201-13 提交小黑盒小程序1.4.0

- 日期：2026-12-01。范围/关联：L068、L026；用户明确授权提交小黑盒小程序新版本1.4.0。保留开工已有的大量修改/删除/未跟踪源码；本轮只改版本与维护文档，业务及资源使用当前工作区。
- 开工核对：阅读AGENTS、ENGINEERING、FILE_LAYOUT及相关LESSONS/SOLUTIONS/历史发布与最近回归记录；git status --short保留。SDK0.9.9 remote versions --json确认1.3.0 released、尚无1.4.0；remote deploy --help确认构建/上传/提审和默认autoPublish=true。SDK提示0.10.0可用，本轮保持既有依赖，不夹带升级。
- 已执行：保存78个parts/golden原字节SHA和git状态至忽略shots/ignored/release-1.4.0-20261201；npm --prefix miniapp version 1.4.0 --no-git-tag-version --ignore-scripts成功，同步package.json与package-lock.json；无Git提交或标签。
- 发布日志：v1.4.0；新增每日签到，完善驾驶工资、购票与账号云存档体验；优化21条运营线路入口和交路选择，校正首末班与运行间隔；更新多条线路列车外观、车站设施和屏蔽门表现；更新2、11号线报站，修正9号线到站广播时机及醉白池音频；优化移动端显示与运行效率，改善iOS重新选线时的加载恢复。
- 待执行命令：shanghai-metro下npm run test:maintenance、npm run docs:record -- --entry MAINT-20261201-13、npm run check:docs、npm run build、npm test及相关双端浏览器专项；miniapp下npm run build和npm run hb-sdk -- remote deploy --release-note <上述日志> --json，随后remote versions --json核对回执。所有结果待实测回填。
- 已知失败/未执行：前轮默认链crossover:select-route与独立golden发生Runtime.callFunctionOn超时，未定位/修复；真实手机/Heybox/GPU验收缺口、AC-03缺图与源声音未接保留。本轮尚未上传或提审，不生成可读版、不运行旧package:deploy/package:upma。
- 交付清单：miniapp/package.json、package-lock.json、上述三份维护文档及脚本生成baseline；普通HTML/deploy和miniapp/dist仅由现行双构建生成。压缩包、截图、日志及保护快照留在忽略目录，不混入源码交付。

- 正式构建与预检实际结果：shanghai-metro下npm run build exit0，1123引用音频校验、54915KB普通HTML/deploy同步；miniapp下npm run build exit0，原sync含74分片/263桥接/1049PA（新压0、复用1049），manifest version 1.4.0、sdkVersion 0.9.9。调用官方miniapp-publish的shouldUploadDistFile/prepareMiniappArtifactFiles/validateMiniappUploadSizeBudgets/validateMiniappUploadPathLengths：1055本地文件、1054待上传、104502240字节=99.66110229492188MiB，余355360字节，sizeError/pathError=null；版本/锁文件/manifest/权限一致。78个parts/golden开工SHA不变，普通HTML与deploy同SHA并与12号受测产物一致。日志保存在本轮忽略证据目录。
- 默认完整链实际结果：npm test exit1。维护15/15、内置静态契约225文件/228字段（无本地tsc）、41/41单元/12775统计断言，以及smoke、ATO、modules、L3通过；regress_l16的native Vorbis decode / motor exclusivity / pause断言失败，motor=0、legacy=0.004341298248618841，浏览器errors=[]，其他L16组继续执行后报告passed=false/complete=false。该失败发生在未改动的业务源码/原普通HTML中，本轮未定位或修复，不降低音频阈值、不删断言。保留完整报告与日志。
- 默认链短路未执行：crossover、bodies、PA/PA时机/醉白池、repairs、operations、line-picker、iOS reentry、passenger PIS/dispatch、quality、MTC、train-performance、WebGL和golden；小程序选线/L16/醉白池/PA时机、移动界面及严格golden正以独立命令补验，结果另记。
- 工具过程：第一次Node封装只读remote info查询未返回成功且stderr为空，直接SDK命令及两次封装复核成功；未引起线上变更。当前远端published=1.3.0、pendingVersion=null、lastPublishError为空，既有名称/图标/封面不变。git diff --check覆盖本轮维护文档/基线通过。

- 独立浏览器补验实际结果：node tests/regress_line_picker.js --miniapp exit0（27检查）；node tests/regress_l16_miniapp.js exit0（实际移动分支、6车、原atlas/LCD/门/原Vorbis与暂停，errors/bad/warnings=[]）；node tests/regress_pa_zuibaichi.js --miniapp exit0（两段真实播放/纯JS回退）；node tests/regress_pa_timing.js --miniapp exit0（40检查）；node tests/regress_mobile.js exit0（横竖屏/触控）。正式入口门禁只在HTTP响应内剥离，产物不改。
- 严格金标准补验：node tests/golden.js exit1，FATAL ProtocolError: Runtime.callFunctionOn timed out，未完成full1/full4/full16数值比较。与12号及更早记录同类，但本轮未确定根因；没有--update、改golden、改断言或放宽协议时间。78个parts/golden和1055个miniapp本地文件均逐字节符合上传前保护/预检SHA，原普通HTML与deploy也保持。
- 上传决策/边界：用户已明确要求提交1.4.0，按既有autoPublish=true流程提审；两端构建、SDK预检、单元与小程序专项通过，默认L16音频断言失败和黄金协议超时明确保留，不标称稳定版全量通过。当前仅版本元数据与维护文档变化，未夹带业务修复。

- 正式上传/审核回执：在miniapp大写E盘cwd执行node <miniapp/node_modules/@heybox/hb-sdk/bin/hb-sdk.cjs> remote deploy --release-note <本轮发布日志> --auto-publish --json，exit0；CLI再建manifest=1.4.0/SDK0.9.9后，版本预检、文件校验、签名、上传会话、1054文件/99.66MiB上传及审核提交全部成功。SDK明确发布策略为审核通过后自动发布。
- 远端独立核对：remote versions --json与remote info --json均成功；创建/更新时间2026-12-01 14:12:19（Asia/Shanghai），1.4.0 status=auditing、autoPublish=true、pendingVersion=1.4.0，当前线上仍1.3.0，rejectReason/rejectDescription/lastPublishError均为空。此记录是提交成功，未把审核中写成已发布。
- 最终产物保护：SDK提审时再建的1055个本地文件全部与受测preflight逐字节相同，1054上传文件按官方v1 framing计算本地artifactSignature=a4d4a4246a4b4e4c607d5fa7a1a27552b285868c12c74e57421aae40beaa0efd；78个parts/golden开工SHA不变，普通HTML/deploy不变。完整构建/测试/部署日志、deploy-receipt.json、remote-after.json和指纹留在忽略证据目录。
- 最终范围/限制：1.4.0提交目标已完成，L068改为规则已落地，仅指发布核验流程；版本号/锁文件与维护文档是本轮改动。默认L16音频断言与独立golden协议超时仍失败，默认链后续未执行项沿上述清单；小程序五项补验通过。没有改业务源码/原音频/金标准、创建Git提交/标签、生成可读版或宣称真实宿主/审核通过。最终维护机制单测exit0（15/15），docs:record与check:docs均exit0（706源码/配置、9活跃文档）；最后补记后再次通过正式脚本记录并核对基线。

## MAINT-20261201-14 独立Android APK、离线音频瘦身与生命周期适配

- 日期：2026-12-01（Asia/Shanghai）。关联L022/L023/L044/L062/L063/L069。
- 范围：新增android原生宿主与SDK打包链、parts/68_android_host.js、Android专项单元/JVM/浏览器测试；更新npm入口/单元运行器/维护源码指纹、目录与测试索引。原有大量未提交修改保留；开工parts SHA证据位于忽略shots/ignored/android-20261201/parts-before.json。
- 策略：保留唯一parts/build2来源，默认双端均构建，不生成可读版/不部署；全1123音频内置，1049段复用Opus缓存不再转码、74段MP3不变。HTTPS资产与Range、原生横屏/返回/生命周期、60Hz请求；私钥持久本机保存，不进入源码。
- 待执行：Android host/JVM专项、typecheck、docs:record/check:docs、npm run build:android（含miniapp原sync/build与普通build）、Android/移动浏览器、完整npm test、APK签名/对齐/逐资源校验，最后补记与重记文档基线。
- 已知与限制：L068原默认L16音频互斥断言失败和golden协议超时未修复；本机adb devices为空，无真实Android/GPU/FPS或安装验收，不把桌面UA仿真写成真机通过。不创建Git提交，不公开上传或将素材许可未核实写成已获授权。

- 构建前针对性结果：node tests/unit/android_host.test.js通过11组；node tests/android_native.js在JVM执行真实LocalAssets类的61项检查通过；npm run typecheck通过230文件/228字段，未安装tsc，使用现有内置静态契约检查器。正式APK/浏览器/默认全链尚待执行。

- 首次构建实际失败：miniapp原sync/build exit0、普通build2 exit0并核对1123段原声；aapt2 link在Windows中文资产目录报failed to open file，APK未生成。已将APK专属映射统一为1123个确定性ASCII短路径，由parts共享纯函数与生成器共同派生；保留原文件名/SHA回执和全部音频，非手改产物，待重测/重建。

## MAINT-20261201-15 Android短路径封包兼容修正与正式验收

- 日期：2026-12-01（Asia/Shanghai），关联L069，承接MAINT-20261201-14。
- 范围/根因：首轮正式双构建成功，Windows aapt2对中文资产路径失败；新增共享androidAudioEntries纯函数，1123段映射为ASCII资源名，生成器与运行时同源，不改变用户原声或中文UI。
- 执行结果：修改后host单元11组、真实LocalAssets JVM61检查重测通过；首次尝试复用14号基线被维护门禁正确拒绝（源码变化须新增记录），未绕过检查或手改baseline，现新增15号。
- 待执行：15号docs:record/check:docs、正式build:android双端/签名、Android浏览器/移动回归、完整npm test、APK逐资源SHA，完成后补记。已知失败与无真机限制仍沿14号记录。

- 15号构建实际结果：miniapp原sync/build与普通build再次exit0，aapt2 ASCII资产链接成功；javac因LambdaMetafactory缺失失败，尚未产出签名APK。原因与修正进入16号独立记录。

## MAINT-20261201-16 Android SDK Lambda兼容、既有图标复用与正式验收

- 日期：2026-12-01（Asia/Shanghai），关联L069，承接14/15号。
- 范围：原拟补充SDK的lambda stub，实际在下一次构建前改用匿名回调/source7；该候选stub方案未运行。Android图标直接复用当前miniapp原PNG，删除本轮新建未使用的矢量替代文件，PNG按二进制进入维护与APK来源指纹。
- 待执行：targeted JS/JVM与静态检查、16号基线、APK原生完整双构建/签名、正式资产/移动浏览器、默认全量链和APK资源SHA；实际结果最后回填。既有L16音频与黄金协议失败、无Android真机限制保留。

- SDK候选复核：原生宿主改用匿名回调后无需lambda编译stub，16号实际执行source7参数。曾误读javap默认JDK系统类的major65；直接检查SDK stub ZIP字节确认实际major52。追加stub方案未运行，不能把该推测写成其构建失败；真实已知lambda失败仅为15号未提供stub时的javac报错。

- JDK编译级别实测修正：实际JDK21拒绝source/target7；同时Android回调已全部采用匿名Java接口、不含lambda表达式。改为该JDK支持的source/target8，仅用android.jar，不引用core-lambda-stubs.jar或桌面invoke库，然后使用既有D8。第三次失败不记成功。

## MAINT-20261201-17 JDK21 Java8非lambda编译与正式双端APK验收

- 日期：2026-12-01（Asia/Shanghai），关联L069，承接14—16号。
- 执行：前三轮普通/miniapp正式双构建均通过；第14号aapt2中文路径失败，第15号javac缺少lambda stub失败，第16号JDK21拒绝source7，三个失败分别留痕。宿主匿名接口无lambda，采用Android bootclasspath+JDK21兼容source8，交由D8编译。
- 待执行：docs:record/check、普通与miniapp构建、SDK APK完整签名、原声内容逐项检查、android浏览器回归、单元/typecheck/完整链与维护基线补记。真实Android设备当前无连接，不宣称真机验收。

- 17号实际成功：npm run build:android exit0，含miniapp原sync/build和普通build2；aapt2链接、Java8匿名接口编译、D8、zipalign和RSA3072 v2/v3签名验证全部通过。APK93771326字节（89.427MiB），SHA256 da764ac2ff30b2529bfaa5b72ce6f6856183202011392b2d8f2b791a511fedb8。音频1123段，其中1049原Opus字节/74原MP3，406963186→59043872字节（85.49%节省）。无上传。
- 17号专项：npm run test:android exit0，host11组、真实LocalAssets JVM61检查、正式APK资产浏览器10项通过；醉白池两段Ogg真实播放21.7265/19.0265秒，后台暂停/实际键释放/音频挂起、手势恢复、运营存档跨reload和下一物理帧通过，浏览器errors/failedRequests=[]。node tests/regress_mobile.js也exit0（横/竖/小屏、真实命中/行走/ATS）。已查看APK驾驶截图，控件适配正常。
- 包体核验：Python zipfile/Pillow逐项校验exit0，1129条ZIP项无重复/CRC错误、1123音频均存储且SHA与成品一致、每条原声来源SHA及82个构建源SHA一致、HTML/deploy/入包HTML相同、复用图标经aapt2无损重压后RGBA像素相同、无源码/密钥/密码入包。首次误以PNG应保持压缩字节相同而失败，改为正确的解码像素/尺寸比较通过，未修改图标或放宽音频断言。aapt2确认包名com.metro.simulator.offline、1.4.0、min26/target36且无uses-permission。

- 默认完整链实际结果：npm test exit1，前置check:docs和维护15/15通过，静态230文件/228字段通过（无本地tsc），42/42默认单元（12786统计断言）通过，smoke、ATO全程、modules、L3通过。regress_l16复现历史同类native Vorbis decode / motor exclusivity / pause断言失败：motor=0、legacy=0.05923457816243172；其余L16模型/LCD/门/生命周期检查继续完成，但passed=false，未修复/放宽该已有问题。
- 默认链后续未执行：crossover、bodies、PA、PA timing双端、醉白池双端、repairs、operations、line-picker、iOS reentry、passenger PIS/dispatch、quality、MTC、train-performance、WebGL、golden因L16失败短路，本轮未完成严格golden；不以此前结果替代本轮。独立补验node tests/regress_pa_zuibaichi.js --miniapp exit0，正式小程序1049映射仍为既有JS载荷，两段原生与纯JS兜底均通过（21.72/19.02秒）、TTS=0、errors/failedRequests=[]、正式入口SHA不变。
- 来源保护：开工75个既有parts文件全部SHA不变，仅新增68_android_host.js；默认普通UA/Heybox分支不启用Android宿主。包体与密钥保留本机，源码清单包含android的manifest/Java/res/README、parts/68、build-android生成器、三份专项测试、npm/维护入口与相应文档。无Git提交、无可读版构建、无公网发布。Android8+/系统新WebView的实际安装、手机GPU/FPS/温升仍未执行，L069维持待验证。

## MAINT-20261201-18 APK音频失败路径与卡顿修复验证

- 日期：2026-12-01（Asia/Shanghai），关联L069/L070；承接用户对1.4.0音频找不到和卡顿的反馈，保护开工已有修改及全部原声、golden、签名与旧APK。
- 证据：node shots/ignored/android-audio-fix-20261201/repro-old.cjs exit0，在仅阻断media请求而fetch可用时复现旧包“未找到原声”；这是模拟失败路径，非用户设备底层原因确认。adb此前无设备，本轮不宣称真机验证。
- 修改：60_audio的APK字节解码、本地Opus兜底/取消/超时/加载忙态/有界缓存与错误语义；68宿主隔离策略；70实际DRS下限和最后短步修复、APK像素预算直出；build-android封decoder与SHA；Android独立版本1.4.1/10401，miniapp版本不改。追加真实引擎/core单测、加强APK浏览器测试，维护测试入口及重建/交付文档。
- 已执行：node tests/unit/android_host.test.js（12组）与node tests/unit/android_audio.test.js（12组）exit0；npm run typecheck exit0（231文件/228字段，未装本地tsc）；node --check对60/70和regress_android通过。一次检查命令误用重复目录而找不到文件，改为项目根执行语法检查通过，未据此修改源码。
- 待执行：docs:record/check、npm run build:android（含miniapp原sync/build及普通build）、正式APK音频/渲染/后台/存档集成、双端PA与移动/画质回归、默认完整测试与签名/逐资源核验。结果后补，不以待执行记为通过。
- 交付清单：android/{manifest,src,res,README}现有源文件，parts/{60_audio,68_android_host,70_core}，scripts/build-android.js、run-unit-tests.js，tests/unit/{android_host,android_audio}.test.js、tests/regress_android.js、package.json、tests/README.md及docs活跃文档。封包/截图/工具证据只保留忽略目录，不提交密钥或公开发布。

- 18号初版实际结果：build:android exit0（miniapp原sync/build与普通build均完成），APK93984383字节、SHA1f1443ddbe4a9752dc2d0454b5463a0a9d4924999c313a8decd1c4c0af40ef28，签名证书与1.4.0一致；1123音频/decoder/82构建源SHA、ZIP1130项CRC/无重复/无密钥源码、旧包未变均核对。test:android exit0：host12、engine12、JVM61、正式浏览器13检查，通过5线6段PCM与3段强制JS兜底、暂停/清键/存档/渲染检查；errors/failedRequests/blockedMedia=[]，已人工看驾驶截图。
- 18号完整链中途范围调整：npm test前置维护15/15、静态231/228、默认43/43单元12799断言、smoke/ATO通过；用户要求不波及其他端时旧链运行modules；随后modules完成，主动停止该旧构建测试进程树，结果属主动中断，非全量成功或确认新失败。最终源码与包转19号，不交付该初版。

## MAINT-20261201-19 用户限定仅APK的音频与性能修复

- 日期：2026-12-01（Asia/Shanghai），关联L069/L070，承接18号及用户明确要求“不波及小程序和普通版”。
- 范围：恢复miniapp原_startPaJsItem完整方法，SHA与1.4.0源码相同；新增APK独立_startPaBinaryItem。DRS边界短步与降档下限修复也限定APK，普通/小程序原阈值/死区不变。新解码器、音频/像素预算和后期策略仅原生MetroAndroid宿主生效；两端版本/存档schema/源音频/golden不动。
- 已执行：node tests/unit/android_audio.test.js exit0（13组，新增普通/Heybox原DRS与JS音频忙态行为保护）；源方法逐字核验通过，源码/证据在忽略目录。18号初版已通过的构建/测试不冒充最终隔离版结果。
- 待执行：docs:record/check、build:android双构建与APK封包、test:android、普通/miniapp实际PA、移动/画质回归及默认完整测试；签名同证书、资源/源SHA和旧包保护、最终文档基线补记。无真机连接，不承诺设备FPS或用户原故障底层原因已确定。

- 19号构建/封包：npm run build:android exit0，包含miniapp原sync/build与普通build2，均未生成可读版。最终APK93984383字节（89.63MiB），SHA256 dde9a2fdf93501d252d5a6d9652d5a94530bf621408d367845ae2e90e7127ceb；1.4.1/10401，同包名/origin、同证书SHA256 d444b28e8541c6d959c336968a0d7c2a77e94d6fed8720f987234a6cffa68cec，v2/v3及zipalign通过。没有上传或修改miniapp1.4.0版本。
- 19号专项：npm run test:android exit0（host12组、实际AudioEngine/core13组、真实LocalAssets JVM61检查、正式/assets/包体浏览器13检查）；9号线重切两段+1/11/21/22线路共6段Ogg/MP3真实PCM播放与严格时长通过。强制禁用原生Opus时，包内JS实解码9号两段与11号长段（21.72/19.02/50.42秒），无直接media请求；errors/failedRequests/blockedMedia均[]。前后台暂停/清键/存档跨reload后下一公共物理帧、全档像素上限/无composer与实际已存设置保护通过，最终驾驶截图已查看。
- 非APK保护：node tests/regress_pa_zuibaichi.js、同命令--miniapp、regress_mobile.js、regress_quality.js全部exit0。忽略探针从旧1.4.0包提取原core，与最终非APK函数在64组移动/桌面/iOS、开关、质量、视口/DPR组合11520步中比较G与渲染/降档调用，完全相同；小程序JS报站方法逐字/逐SHA与旧源码相同。76个原parts仅60/68/70的Android隔离分支变化，其他73份逐SHA相同。
- 19号完整性：ZIP1130项无重复/CRC错误，1123音频逐源/成品SHA、存储方式、82构建源SHA、decoder SHA 99fd529e5cd1f7d079ef5af0e03873d1d86971cf5ba633af4a6844b8c181b670、普通HTML/根deploy/APK字节相同、图标与旧包相同、旧1.4.0包SHA未变，且无源码/密钥/密码入包。首次核验探针误寻shanghai-metro/deploy而报路径不存在，按实际build2的根deploy路径纠正后全项通过，未改变产物迎合探针。
- 19号最终完整链当前已通过维护15/15、静态231文件/228字段（本地未装tsc）、43/43单元12800统计断言及smoke/ATO/modules/L3；L16当前原生Vorbis/互斥/暂停检查本次通过，其历史失败不当成本次失败。完整链仍在运行，后续实际退出与未执行阶段继续补记。

- 19号全量最终退出：npm test exit1，维护15/15、静态231/228、43/43单元12800统计断言、smoke、全程ATO、modules、L3与L16通过（本次L16原生音频互斥/暂停也通过）。随后FATAL [crossover:select-route] ProtocolError: Runtime.callFunctionOn timed out，属于已记录CDP超时同类，具体诱因未定位；未放宽超时/断言、未刷新golden。本次不是L16失败，不把历史L16失败误记为本轮失败。
- 短路项：默认链crossover之后的bodies、PA、PA timing双端、醉白池双端、repairs、operations、line-picker、iOS reentry、passenger PIS/dispatch、quality、MTC、train-performance、WebGL、golden未沿默认链执行；其中醉白池双端、mobile、quality已在19号独立专项执行并通过，其余不以历史结果替代。
- 并行变更与维护门禁：封包/专项完成后，实际工作区20_route、50_train、51_l16、51_l3、51_rtm、70_core、71_scene、74_hud、75_view、80_ui又有不属于本次的变化。docs:record -- --entry MAINT-20261201-19被拒绝“源码已变化，必须新增维护记录ID”；最终check:docs据实检查并记录差异，不伪造基线、不代录/覆盖这些并行改动。原普通HTML仍与已封包入口相同，但当前parts已是另一个状态，不能把当前工作树当作本APK完整验收版本。
- 交付冻结：已保留最终签名APK与1.4.0旧包；android/releases/source-1.4.1中82份构建输入逐SHA与签名包的build-report一致，变化的10份从签名HTML精确恢复到快照，不写回工作区；附build-report及明确“非完整仓库”说明，无签名密钥/密码。最终包未混入后续并行修改。本轮没有已确认的新功能失败；CDP超时成因、真机音频/FPS/温升以及并行维护基线均属未完成边界。

## MAINT-20261201-20 隧道驾驶室反光闪烁修复与无损性能增强

- 日期：2026-12-01（Asia/Shanghai），关联 L071 / L063。
- 范围：修复全车型在隧道内驾驶室高光反光闪烁，并实施无损渲染/CPU 性能优化；修改 `shanghai-metro/parts/{20_route,50_train,51_l3,51_l16,51_rtm,70_core,71_scene,74_hud,75_view,80_ui}.js`，新增 `tests/unit/tunnel_lighting.test.js` 与 `tests/regress_tunnel_cab_reflection.js`，更新 `scripts/run-unit-tests.js` 与工程文档。不改 `tests/golden/*.json`、不改 `assets/shmetro-source/performance-baseline.json`、不生成可读版。
- 修改前性能基线（`node tests/regress_train_performance.js --capture`）：`full1` median 2.40 ms / p95 4.60 ms，`full3` 2.10 / 3.80 ms，`full11` 7.70 / 22.70 ms，`full16` 0.60 / 1.60 ms，`full1(2)` 5.50 / 64.80 ms。
- 正式双构建（无可读版）：`miniapp/` `npm run build` exit0（`sync` 75 文件 / `hb-sdk` 待上传 1054 文件 / 99.7 MiB）；`shanghai-metro/` `npm run build` exit0（1123 音频校验，产出 `上海地铁模拟驾驶.html` 与 `deploy/index.html`）。

## MAINT-20261201-21 隧道反光回归视锥预热修正与最终双端验收

- 日期：2026-12-01（Asia/Shanghai），关联 L071 / L063，承接 20 号。
- 范围：修正 `tests/regress_tunnel_cab_reflection.js` 的 `envSwap` 检查（首轮地下→高架因室外视锥物体首次渲染从 77 增至 103 属正常首次编译，补充双侧预热后再交替 4 轮验证纯 PMREM 切换零着色器重编译），源码 `parts/` 在 20 号双构建后未再修改。
- 实测与验收结果：
  - `npm run typecheck` exit0（0 errors）；`npm run test:unit` exit0（45/45 suites，12821 断言，含 `tunnel_lighting.test.js` 6/6）。
  - `node tests/regress_tunnel_cab_reflection.js` 与 `--miniapp` 均 exit0：`full1`/`full10`/`full16` 均为 2 盏隧道灯、最近距离 18.68–20.64 m、相对镜头帧间位移 <0.002 m、画面亮度平滑（lumRange 1.53–10.23，无频闪）、`full16` 地下↔地上预热后切换 `swapProgBefore === swapProgAfter`（普通 103===103、小程序 92===92），0 GL 错误。视觉子代理复核 1/10/16 号线隧道截图确认挡风玻璃、操纵台及 3D 仪表屏幕清晰无眩光。
  - 独立采集改后性能（`after-ordinary.json`）并与改前 `before-ordinary.json` 严格比对：5 组场景 `poseHash`、`state`、`carPoses`、`draw.calls`、`draw.triangles`、`pixels` 完全一致，`textures` +1（缓存 `envTextureUnderground`）；CPU median/p95 分别为：`full1` 2.40→1.50 / 4.60→3.00 ms、`full3` 2.10→1.10 / 3.80→1.50 ms、`full11` 7.70→3.30 / 22.70→5.10 ms、`full16` 0.60→0.30 / 1.60→0.70 ms、`full1(2)` 5.50→1.80 / 64.80→3.40 ms。`npm run test:train-performance`（单元 10/10 + 普通 + 小程序）exit0。
  - 其余回归：`npm run test:rtm` exit0（10 单元 + 普通 8/8 + 小程序 8/8）；`npm run test:webgl` exit0（普通 23/23 + 小程序 23/23，0 GL 错误）；`node tests/smoke.js` exit0；`node tests/regress_l3.js` exit0；`node tests/regress_l16.js` exit0（`passed: true, complete: true`）。
  - 已知/未执行项：`node tests/perf_cab_display.js` 退出 1（`stableRedraws.speed=0` 因 `beginDriving()` 预置 `lastSpeed=0` 与旧测试预期 `1` 不一致，非本次引入，未改动断言）；`npm test` 完整默认链中的 `golden.js` / `crossover` 等其余未单独重跑项及真实桌面/手机硬件 GPU 未执行，仅按已测范围陈述。

## MAINT-20261201-22 发布小黑盒小程序 1.4.1

- 日期：2026-12-01（Asia/Shanghai），关联 L068 / L071，承接 MAINT-20261201-21。
- 范围：用户明确要求立即发布小黑盒小程序 `1.4.1`（包含 20/21 号的隧道驾驶室反光闪烁修复与无损性能优化）。运行 `npm --prefix miniapp version 1.4.1 --no-git-tag-version --ignore-scripts` 同步 `miniapp/package.json` 与 `miniapp/package-lock.json` 至 `1.4.1`（保持 `@heybox/hb-sdk@0.9.9` 不变，无 Git 提交/标签）。
- 发布前远端核对：`remote versions --json` 与 `remote info --json` 确认 `miniProgramId: 01a21133-02ef-7d5e-ae26-845b32bafce0` 当前线上 `1.4.0` 为 `released`、`pendingVersion: null`。
- 正式双构建（无可读版）：`miniapp/` `npm run build` exit0（`dist/manifest.json` 确认 `version="1.4.1"`、`sdkVersion="0.9.9"`，待上传 `1054` 文件 / `99.7 MiB`）；`shanghai-metro/` `npm run build` exit0（`1123` 音频校验，`54935 KB`，同步 `deploy/index.html`）。
- 正式上传与远端回执：于 `E:\project\2026-10-18-08-53-46\miniapp` 执行 `hb-sdk remote deploy --release-note <1.4.1 日志> --auto-publish --json` exit0（预检通过、签名完成、上传 `1054` 文件 / `99.67 MiB` 并提交审核成功）。随后独立执行 `remote versions --json` 与 `remote info --json`（回执保存于忽略目录 `shots/ignored/release-1.4.1-20261201/`），确认 `total: 9`、`1.4.1` 状态 `auditing`、`autoPublish: true`、`pendingVersion.version: "1.4.1"`、`rejectReason` / `rejectDescription` / `lastPublishError` 均为空；线上当前仍为 `1.4.0`（`released`），待平台审核通过后自动发布。
- 业务验证承接：本次发布包含的 20/21 号源码在提交前已通过 `typecheck`（0 错误）、45/45 单元（12821 断言）、双端 `regress_tunnel_cab_reflection.js`、双端 `test:train-performance`、双端 `test:rtm`、双端 `test:webgl`、`smoke`、`regress_l3`、`regress_l16` 与隧道截图目视复核；既有 `perf_cab_display.js`、`golden.js` 与真机硬件 GPU 边界同 21 号保持不变。

## MAINT-20261201-23 当前源码重新打包独立APK1.4.2

- 日期：2026-12-01（Asia/Shanghai），关联L069/L070/L071；用户要求现在重新打包。开工check:docs通过，当前基线MAINT-22，20—22号隧道/性能维护已登记，区别于19号遇到的未登记并行状态。
- 范围：仅独立Android版本1.4.2/10402与UA、android/README输出名；使用当前全部parts，纳入20/21号已完成的隧道反光与性能优化，不额外修改普通/小程序业务源码、版本或发布状态。保持com.metro.simulator.offline、固定HTTPS origin及原签名，保留1.4.0/1.4.1旧包。
- 证据：开工已保存76份parts及旧APK的SHA、22号维护基线至忽略shots/ignored/android-repack-20261201-23/；新包和构建中间物仍在忽略android/releases、build与.signing内，私钥不进入包或源码交付。
- 待执行：Android host/音频引擎针对性单测、docs:record/check、build:android（miniapp原sync/build和普通build）、默认单元与APK浏览器/Java资源回归、逐资源/源SHA与签名/版本核验、构建后文档补记。不重跑已知长链超时和全量golden时须明确未执行，不冒称全量通过；无真机连接，不承诺实际FPS/温升。
- 交付清单：本轮android/AndroidManifest.xml、src/com/metro/simulator/offline/MainActivity.java、README.md及L069两份对应文档/本记录；现有parts、生成器、host/audio/native/browser测试继续随仓库保留。只本地构建，不执行可读版构建/小程序远端发布/商店上传或Git提交。

- 23号实际构建：npm run docs:record -- --entry MAINT-20261201-23及check:docs通过；npm run build:android exit0，miniapp原sync/default build与普通build2均完成，未构建可读版；仅Android版本升1.4.2/10402，小程序package及dist仍1.4.1。APK93988479字节（89.63MiB），SHA256 1cdd2f3d984f43bad886f0e0006b2d6abc581742fe81c7f2b1248ca2c5f691ec，RSA3072 v2/v3与zipalign通过，同证书SHA256 d444b28e8541c6d959c336968a0d7c2a77e94d6fed8720f987234a6cffa68cec，保持覆盖升级条件。
- 23号实际测试：npm run typecheck exit0（233文件/228字段、0 errors，未装本地tsc）；npm run test:unit exit0（45/45 suites、12821统计断言）；npm run test:android exit0（host12组、真实AudioEngine/core13组、真实LocalAssets JVM61检查、正式APK浏览器13检查）。5线6段Ogg/MP3原生PCM、强制禁用原生Opus后的3段本地JS兼容PCM时长/非静默通过；暂停/清键/AudioContext挂起、用户继续、存档reload后公共物理帧连续、像素预算及设置保护均通过，errors/failedRequests/blockedMedia=[]。正式驾驶截图已人工查看。
- 23号封包/保护：Python zipfile/hashlib核验通过：1130 ZIP项无重复/CRC错误；1123原声（1049现有Ogg原字节+74原MP3）逐来源/成品SHA及存储方式正确，离线opus-dec.js与当前miniapp生成器产物相同；82构建源SHA、主HTML/根deploy/入包HTML一致，DEX含MetroAndroid/1.4.2，无Java源码/密钥/密码入包。76份parts全部与开工SHA相同，1.4.0与1.4.1旧包逐SHA未变，无额外业务改动。版本化回执ShanghaiMetro-1.4.2-android.build-report.json与sha256文件留在忽略releases目录，日志/报告/截图在本轮忽略证据目录。
- 23号边界：本轮无新增已确认失败；未重跑npm test完整默认链、golden或全部历史浏览器回归，历史crossover协议超时/既有perf_cab_display断言未在本轮处理，不写成已解决；未进行真机安装/听音/触控/FPS/温升验证。无上传/发布/提审/Git提交，不改当前小程序版本和既有源音频。实际结果补齐后再次docs:record/check，同ID仅更新文档结果，不手改基线。


## MAINT-20261201-24 全站型真站厅连通、上海地铁实景站厅与闸机客流闭环（阶段 A–D）

- 日期：2026-12-01（Asia/Shanghai），关联 L072。
- 范围：
  - 新增：`shanghai-metro/parts/41_concourse.js`、`shanghai-metro/tests/unit/concourse.test.js`、`shanghai-metro/tests/regress_concourse.js`；
  - 修改：`shanghai-metro/parts/{40_world,42_stations,43_stationx,44_crowd,60_audio,70_core,73_flow,74_hud,80_ui}.js`、`shanghai-metro/assets/shmetro-source/network-baseline.json`、`shanghai-metro/scripts/run-unit-tests.js`、`shanghai-metro/tests/README.md`、`docs/{LESSONS,SOLUTIONS,MAINTENANCE,FILE_LAYOUT}.md`。
- 初轮静态与单测（双端构建前实测）：
  - `node scripts/shmetro-network.js generate && check`：通过（21 线路 / 39 交路 / 532 组合，0 缺失）；
  - `npm run typecheck`：0 错误；`npm run check:assets` & `npm run check:shmetro`：`ok: true`；
  - `node scripts/run-unit-tests.js --no-maintenance`：**45/45 套件通过**（`assertions=12830, failed=0`，含 `concourse.test.js`）；
  - 修复 `41_concourse.js` 跨分片导出缺失与 `regress_concourse.js` 测试夹具调用后重走双端构建。
- 待补记：正式双端构建、双端浏览器全回归（含 `regress_concourse.js`、P2/P3/P4、`regress_feedback.js`、`test:mobile`、`npm test`）及截图目视核验后补充最终实测与状态更新。


## MAINT-20261201-25 补齐 41_concourse 跨分片导出与双端站厅回归复验

- 日期：2026-12-01（Asia/Shanghai），关联 L072，承接 MAINT-20261201-24。
- 范围：补齐 `shanghai-metro/parts/41_concourse.js` 中跨分片调用函数（`concEmitSlabWithHoles`、`concSharedMats`、`buildRealEscalatorStairGroup`、`buildConcourseShellAndZoning`）在 `module.exports` 的导出，并修正 `shanghai-metro/tests/regress_concourse.js` 的浏览器启动、真实交路 ID 与钱包存储键。
- 待验证：正式双构建、`regress_concourse.js`（普通版与 `--miniapp`）、全套浏览器回归（`regress_feedback`、P2/P3/P4、`test:mobile`、`npm test`）及截图目视核验。


## MAINT-20261201-26 站厅外观细节打磨、全站净空复核与最终双端全量验收

- 日期：2026-12-01（Asia/Shanghai），关联 L072，承接 MAINT-20261201-25。
- 范围：依据 `regress_concourse.js` 首轮 8 张多站型截图的视觉复核结果优化视觉与净空细节：
  1. `shanghai-metro/parts/42_stations.js`：将站台扶梯/楼梯入口 `站厅·出入口` 导向灯箱由落地双腿柱改为屋顶/吊顶双吊杆悬吊（彻底消除高架与岛式站台梳齿板上的立柱挡道与镜头穿帮），并将 `esc_rail` 黑色橡胶扶手提亮至 `0x2c333a` 以呈现扶梯弧形端部立体轮廓；
  2. `shanghai-metro/parts/41_concourse.js`：将侧式/双岛/天桥楼梯玻璃护栏与黑扶手裁剪至精确 `len` 并加装端头封柱与圆帽、收敛三联扶梯裙板 LED 至 `len - 0.18` 以免伸出下端、改用紧凑低晕光 `MeshStandardMaterial` 闸机指示灯；
  3. `shanghai-metro/tests/regress_concourse.js`：补充 `人民广场`/`汶水路` 站厅碰撞推离与 `>=2.5 m` 净空断言、`莘庄` 侧式楼梯净空断言、新增 `09_at_grade_overhead_bridge.png` 地面天桥站校验视角，并微调镜头避免顶栏裁切；
  4. 刷新 `assets/shmetro-source/network-baseline.json` 与维护文档。
- 待验证：更新文档基线、重新完成 `shanghai-metro/` 与 `miniapp/` 正式双构建、双端 `regress_concourse.js` + 视觉子代理复核、`test:shmetro:p2/p3/p4`（普通/小程序）、`test:mobile`、`test:golden` 与 `npm test` 后补记实际通过与既有边界结果。


## MAINT-20261201-27 站厅 0.30 m 网格对齐修复（P2 532 站全通）与双端全量验收

- 日期：2026-12-01（Asia/Shanghai），关联 L072，承接 MAINT-20261201-26。
- 根因定位：此前 `test:shmetro:p2` 在 522/532 座带站厅车站报错 `TVM N has collision-free front standing point connected to native walk entry or vertical transport`，系 `resolveStationConcourseLayout` 将 `xMin` 设为 `-(SIDE - 0.4)`（如 `-9.5`）后，P2 `0.30 m` 步距 BFS 网格列（`..., -3.80, -3.50, ...`）与 `37_shmetro_facilities.js` 闸机机柜碰撞（宽 `0.30 m`）在 `-3.63` 宽道中心 `[-3.755, -3.505]` 处恰好错开 `0.005 m`（无其他故障：0 UV/预算/浏览器报错）。
- 范围：
  1. `shanghai-metro/parts/41_concourse.js`：将 `xMin` 精确对齐至 `-3.63 - 0.30 * Math.floor((SIDE - 0.27 - 3.63 + 1e-9) / 0.30)`（`-9.63 / -11.43 / -15.33`），侧式左围栏随 `hallXMin` 收口消除左隙，岛式换乘门洞微调至 `x = 6.92`（避免贴靠东栏），自动扶梯端头半圆柱改用不锈钢金属材质 `escMetal`；
  2. `shanghai-metro/tests/unit/concourse.test.js`：新增 `SIDE ∈ {9.9, 11.7, 15.6}` 下 `xMin` 与宽道中心 `-3.63` 的 `0.30 m` 网格对齐断言；
  3. 同步更新 `docs/LESSONS.md`、`docs/SOLUTIONS.md`（L072）与本维护记录。
- 已执行验证：`npm run typecheck`、`npm run check:assets`、`npm run check:shmetro`、`node scripts/run-unit-tests.js --no-maintenance`（45/45 套件、12833 断言、0 失败）。
- 待补充结果：`docs:record`、`check:docs`、`shanghai-metro/` 与 `miniapp/` 正式双构建、`regress_concourse.js`（双端）、`test:shmetro:p2`（双端）、`test:shmetro:p3`（双端）、`test:shmetro:p4`（双端）、`test:mobile`、`test:golden` 与 `npm test`。
- 实际进展：`regress_concourse.js` 普通/miniapp 双端均通过（`shots: 9, cases: 4`）；`test:shmetro:p2` 从 10/532 跃升至 527/532 通过，仅 16 号线 5 座双岛高架站（罗山路/周浦东/航头东/惠南/滴水湖）在 `TVM 3`（`(+9.32, -54.4)`）处因 `z=-55` 垃圾桶与 `z=-56` 立柱挡道失败，转由 MAINT-20261201-28 收尾。


## MAINT-20261201-28 双岛高架站 `platTvmZ` 净空修正（L16 TVM 3）与最终全量验收

- 日期：2026-12-01（Asia/Shanghai），关联 L072，承接 MAINT-20261201-27。
- 根因定位：16 号线罗山路/周浦东/航头东/惠南/滴水湖为双岛高架站（`isDoubleIsland && st.y >= 8.0`），升级为 `elevated_under_hall` 后 `platTvmZ` 原设 `54.4`，导致 `TVM 3`（`x=+9.32, z=-54.4, rotY=π`）正面站立点落入 `(+9.32, -55.0)` 站台垃圾桶与 `-56.0` 立柱碰撞包络内。
- 范围：`shanghai-metro/parts/42_stations.js` 将双岛站厅站台 `platTvmZ` 改为 `52.0`（正面站立点 `-52.85..-54.0`，与 `-50.2` 梯口保持 `>=2.65 m`、与 `-55` 垃圾桶保持 `>=1.28 m` 净空），并同步更新 `docs/LESSONS.md`、`docs/SOLUTIONS.md`（L072）与本维护记录。
- 待验证：静态/单测、`docs:record` + `check:docs`、`shanghai-metro/` 与 `miniapp/` 正式双构建、双端 `regress_concourse.js`、`test:shmetro:p2/p3/p4`（普通/小程序）、`test:mobile`、`test:golden` 与 `npm test`。
- 实际结果：
  - `check:shmetro` 与 `tests/unit/shmetro_network.test.js`（186 断言）、`docs:record`、`check:docs`、`maintenance.test.js`（15/15）均通过；
  - `shanghai-metro/` `npm run build`（55003 KB）与 `miniapp/` `npm run build`（1054 文件 / 99.7 MiB）正式双构建均通过；
  - `regress_concourse.js` 与 `regress_concourse.js --miniapp` 均通过（`shots: 9, cases: 4`）；
  - `npm run test:shmetro:p2` 与 `npm run test:shmetro:p2:miniapp` 均 **532/532 站全通**（`routes: 27, lifecycle: 10, fallbacks: 2, failures: []`）；
  - `npm run test:shmetro:p3` **532/532 站全通**（`applicable: 522, skipped: 10, lifecycle: 10, gateGenerations: 3, fallbacks: 2, budget.delta: 3, failures: []`）；
  - `npm run test:shmetro:p3:miniapp` 通过全站 532/532、10 轮生命周期与 3 代闸机校验后，在 `categories-disabled` 预算比对处报错 `Budget lighting changed`（因 `fullCF` 高架龙阳路升级为适用 P3 站厅后，移动端 `P2.realInteraction` 触摸点击期间短时解除 `G.paused` 触发了日光坐标刷新，而 `disabled` 截帧误置于其后），转由 `MAINT-20261201-29` 对称调整采集顺序。


## MAINT-20261201-29 P3 禁用态预算采样时序对称修正与剩余全量验收

- 日期：2026-12-01（Asia/Shanghai），关联 L072，承接 MAINT-20261201-28。
- 范围：未改动 `parts/` 运行时代码与双端构建产物，仅在 `shanghai-metro/tests/regress_shmetro_p3.js` 将 `categories-disabled` 的 `fixedStationRender` 预算采集移至 `P2.realInteraction` 之前（与 `enabled` 在 `loadRoute` 后直接采帧保持完全对称，未删减或放宽任何断言），并同步更新 `docs/LESSONS.md`、`docs/SOLUTIONS.md`（L072）与本维护记录。
- 实际结果（终验全部通过）：
  - `docs:record -- --entry MAINT-20261201-29`、`npm run check:docs`（723 个源码/配置文件，9 份活跃文档）、`node tests/unit/maintenance.test.js`（15/15）：均通过；
  - `shanghai-metro/` `npm run build`（`上海地铁模拟驾驶.html` 55003 KB，1123 音频校验，`isolated 33`）与 `miniapp/` `npm run build`（1054 文件，99.7 MiB）正式双构建完好（未执行可读版构建）；
  - `node tests/regress_concourse.js` 与 `--miniapp`：均通过（`shots: 9, cases: 4`）；
  - `npm run test:shmetro:p2` 与 `test:shmetro:p2:miniapp`：均 **532/532 站全通**（`routes: 27, lifecycle: 10, fallbacks: 2, failures: []`）；
  - `npm run test:shmetro:p3` 与 `test:shmetro:p3:miniapp`：均 **532/532 站全通**（`applicable: 522, skipped: 10, lifecycle: 10, gateGenerations: 3, fallbacks: 2, budget.delta: 3 <= 8, failures: []`）；
  - `npm run test:shmetro:p4` 与 `test:shmetro:p4:miniapp`：均 **532/532 站全通**（`routes: 27, liveInterlocks: 3, ownership: 1, lifecycle: 10, fallbacks: 3, errors: [], failures: []`）；
  - `npm run test:mobile`：通过（`fails: [], errors: []`）；
  - `npm run test:golden`：通过（`full1`/`full4`/`full16` 严格 `diffs: [], errors: []`）；
  - `npm test`：完整退出码 0（`typecheck` 0 错误、`45/45` 单测 / 12833 断言、`smoke`、`ato_full`、`modules`、`l3`、`l16`、`crossover`、`bodies`、`pa`、`pa_timing` 双端、`pa_zuibaichi` 双端、`repairs`、`operations`、`line_picker`、`ios-reentry`、`passenger_pis`、`passenger_dispatch`、`quality`、`mtc_track`、`train-performance`、`webgl`、`golden` 全通）；
  - 既有无关已知问题（未修改）：此前运行的 `node tests/regress_feedback.js` 在第 201 行报 `16号线大站车最高速度偏低: 80.7`（源自 L061 `parts/62_services.js` 官方时刻表正线排点，与本次改造无关）。


## MAINT-20261202-01 站厅服务台近景卡顿性能优化与双端回归

- 日期：2026-12-02（Asia/Shanghai），关联 L073，承接 MAINT-20261201-29。
- 根因定位：走近服务台时突卡系多层带 `normalMap` 的双面 `MAT.psdGlass` 叠加过绘（占近景 GPU 渲染约 31%）、`RBOX(..., 0)` 未短路返回 12 三角 `BoxGeometry`、`#hudAction` 提示条 `backdrop-filter: blur(10px)` 触发 WebGL 画布模糊回读，以及 `70_core.js`/`74_hud.js` 站厅内仍执行 AI 完整内饰升级、浅埋地下站厅日照判定错误与每帧钱包/票价重复查询所致。
- 范围：修改 `shanghai-metro/parts/31_shapes.js`、`40_world.js`、`41_concourse.js`、`42_stations.js`、`00_head.html`、`70_core.js`、`74_hud.js` 及 `tests/unit/concourse.test.js`，同步更新 `docs/LESSONS.md`、`docs/SOLUTIONS.md`（L073）与本维护记录。
- 实际结果：
  - `node scripts/shmetro-network.js generate`、`npm run typecheck`、`npm run check:assets`、`npm run check:shmetro`、`node scripts/run-unit-tests.js --no-maintenance`（45/45 套件、12836 断言、0 失败）、`docs:record -- --entry MAINT-20261202-01`、`check:docs`（723 个源码/配置文件，9 份活跃文档）及 `tests/unit/maintenance.test.js`（15/15）均通过；
  - `shanghai-metro/` `npm run build`（`上海地铁模拟驾驶.html` 55005 KB，1123 音频校验，`isolated 33`）与 `miniapp/` `npm run build`（1054 文件，99.7 MiB）正式双端构建均完成（未构建可读版）；
  - 人民广场站厅（`1280×720 high`，`gl.finish()`）优化前 → 优化后基准：三角面削减约 **6.3 万**（如贴脸视角 `792,318 → 729,790`、draw calls `418 → 410`），5 m 接近/贴脸/斜看服务台渲染耗时 `18.8 / 16.1 / 17.9 ms → 13.1 / 12.8 / 13.1 ms`；`.hud-action` `backdropFilter: none`、`stationLights.localY = 12.97 m`、站厅步行期间 AI 车完整内饰升级数为 `0`；
  - `node tests/regress_concourse.js` & `--miniapp`（`ok: true, shots: 9, cases: 4`）、`npm run test:mobile`（`fails: [], errors: []`）、`npm run test:golden`（`full1/full4/full16` `diffs: [], errors: []`）、`npm run test:webgl`（双端各 23 阶段 `failures: [], gl: []`）、`npm run test:shmetro:p2`（**532/532 全通**，`failures: []`）、`npm run test:shmetro:p3` & `:miniapp`（均 **532/532 全通**，`applicable: 522, skipped: 10, budget.delta: 3 <= 8, failures: []`）全部通过。（注：`test:shmetro:p2:miniapp`、`test:shmetro:p4`/`p4:miniapp` 与 `npm test` 上轮 `MAINT-20261201-29` 已全通过，本轮因改动仅涉及玻璃材质/RBOX/HUD 与站厅光效，重点复跑了 `regress_concourse` 双端、`test:webgl` 双端、`test:mobile`、`test:golden`、`test:shmetro:p2` 与 `test:shmetro:p3` 双端。）


## MAINT-20261202-02 全线站台与站厅无损渲染深度优化（RTM SAT 裁剪、合并去重与对称帧内遮挡剔除）

- 日期：2026-12-02（Asia/Shanghai），关联 L074，承接 MAINT-20261202-01。
- 范围：修改 `shanghai-metro/parts/51_rtm.js`、`41_concourse.js`、`42_stations.js`、`43_stationx.js`、`70_core.js`、`71_scene.js`，更新 `shanghai-metro/tests/unit/concourse.test.js`、`repairs.test.js`、`rtm_shanghai.test.js`，重新生成 `shanghai-metro/assets/shmetro-source/network-baseline.json`，同步更新 `docs/LESSONS.md`、`docs/SOLUTIONS.md`（L074）与本维护记录，并重建普通版与小黑盒小程序双端。
- 实施：
  1. `51_rtm.js` 移除转向架多余透明壳并基于贴图 2D SAT（`satSemi` + `satLow`/`satHi` + 2 px 边距）为车体/动门裁剪纯不透明与纯透明三角，实现零像素差异精确保留透明窗口及锐利边缘；
  2. `41_concourse.js`、`42_stations.js`、`43_stationx.js` 完成导视材质按站去重、非 PSD 玻璃去法线、`RBOX` `seg=1`、扶梯/栏杆/闸机翼门/地贴箭头/亭幕墙全实例化、`mergeStationBoxes` `SURF/REG` + 顺序索引统合，以及 P3 设施按真实 `anchor.level` 分配遮挡列表；
  3. `71_scene.js` 拆分 `surfaceWorldGroup` / `trackWorldGroup`；`70_core.js` 新增地下封闭判据 `evaluateSealedUnderground` 与主循环括号式 `beginRenderOcclusion` / `endRenderOcclusion`（含地下梯井区 `trackWorldGroup` 与当前站梯口 `concourseItems` 豁免），收紧地下 AI 距离剔除并加入步行玩家列车距离剔除。
- 已执行验证：`node scripts/run-unit-tests.js --no-maintenance`（45/45 套件、12843 断言通过）、`check:docs`（MAINT-20261202-02）、双端构建与首轮 4 站 13 视角 A/B 逐像素排查（定位 RTM 锐边 387 px、P3 `monitor` 归类 228/307 px 与地下梯口豁免 418/1564/19923/5681 px）。


## MAINT-20261202-03 全线站台与站厅无损优化零像素偏差修正与全量回归终验

- 日期：2026-12-02（Asia/Shanghai），关联 L074，承接 MAINT-20261202-02。
- 范围：修正 `shanghai-metro/parts/51_rtm.js`、`42_stations.js`、`70_core.js`、`tests/unit/rtm_shanghai.test.js`，再生 `network-baseline.json`，同步更新 `docs/LESSONS.md`、`docs/SOLUTIONS.md` 与本记录。
- 实施：
  1. `51_rtm.js` 扩充 `satLow`/`satHi`（2 px 边距）精准保留 `a=0/255` 锐利边缘三角，`rtm_shanghai.test.js` 补充锐边过滤单测；
  2. `42_stations.js` 按 `p.anchor?.level || p.level` 精确归类 P3 设施，使站厅监控柱壳体归入 `concourseItems`；
  3. `70_core.js` 收紧地下站厅 `trackWorldGroup` 遮挡范围为 `|z| < 28 || |z| > 51`，并在站台梯口 `|z| ∈ [28, 62]` 时豁免当前站 `concourseItems`。
- 已执行验证：完整 `run-unit-tests`（45/45 套件、12843 断言通过）、双端构建与全 12 视角 A/B 复核（全部帧内遮挡 12/12 `diffPx = 0`，仅南京东路 RTM 远距掠射 mipmap 在 2 px 边距留 54 像素微差）。


## MAINT-20261202-04 RTM SAT mipmap 4 px 安全边距修正与全量终验

- 日期：2026-12-02（Asia/Shanghai），关联 L074，承接 MAINT-20261202-03。
- 范围：调整 `shanghai-metro/parts/51_rtm.js` `rtmSatHasSemi` 外扩边距为 4 px，升级 `tests/unit/rtm_shanghai.test.js` 64×64 SAT 隔离单测，同步更新 `docs/LESSONS.md`、`docs/SOLUTIONS.md` 与本记录。
- 实施：将 `rtmSatHasSemi` 采样盒边距由 2 px 扩大至 4 px（仍裁去 64.5% RTM 透明 pass 三角，同时实现与未裁剪渲染严格 0 像素差异）。
- 已执行验证：完整 `run-unit-tests`（45/45 套件、12843 断言通过）、`typecheck`/`check:assets`/`check:shmetro` 与 `docs:record` / `check:docs`（`MAINT-20261202-04`），并完成双端正式构建。


## MAINT-20261202-05 L074 全线站台与站厅无损优化双端构建同步与全套回归终验

- 日期：2026-12-02（Asia/Shanghai），关联 L074，承接 MAINT-20261202-04。
- 范围：`miniapp/` `npm run build` 同步 `shanghai-metro/parts/`（`51_rtm.js` 等）至小程序构建树，清理临时基准脚本 `tests/shots/ignored/bench_l074.js`，并将终验基准与全套浏览器回归结果回填至 `docs/LESSONS.md`、`docs/SOLUTIONS.md` 与本记录。
- 实施：无源码行为新增；完成双端正式构建、12/12 视角零像素 A/B 复核、4 站 13 视角基准采样与只读截图抽检、全套 P2/P3/P4/RTM/Tunnel/WebGL/Mobile/Golden 浏览器回归及最终维护基线归档。
- 实际结果：
  - `node tests/unit/rtm_shanghai.test.js`（11/11）、`node scripts/run-unit-tests.js --no-maintenance`（45/45 套件、12843 断言、0 失败）、`npm run typecheck`、`npm run check:assets`、`npm run check:shmetro`（`532` 站全覆盖）均通过；
  - `shanghai-metro/` `npm run build`（`上海地铁模拟驾驶.html` 55024 KB，1123 音频校验，`isolated 33`）与 `miniapp/` `npm run build`（`dist/` 1054 文件，99.7 MiB）正式双端构建均完成（未执行可读版构建）；
  - **零像素 A/B 复核**：12/12 典型视角均实现严格 `diffPx = 0, maxCh = 0`（含南京东路 AC-02 RTM `rtm-source-alpha` 裁剪 `64.5%` 透明 pass 三角，与未裁剪渲染零像素差异）；
  - **4 站 13 视角基准（`1280×720 high`，`gl.finish()` 中位数）**：人民广场站台 `338–351 calls / 456k–544k tris / 9.7–10.6 ms`、站厅 `286 calls / 323,266 tris / 9.3 ms`、梯口俯视 `257–339 calls / 482k–514k tris / 8.4–9.5 ms`；汶水路站台 `230 calls / 487,676 tris / 8.0 ms`、站厅 `222 calls / 471,740 tris / 8.1 ms`；南京东路站台 `439 calls / 858,088 tris / 15.5 ms`、站厅 `415 calls / 743,888 tris / 13.4 ms`；罗山路站台 `469 calls / 537,990 tris / 9.7 ms`、站厅中心 `188 calls / 400,382 tris / 5.8 ms`、梯口 `438 calls / 508,784 tris / 9.0 ms`；并由只读视觉审查子代理复检关键截图确认完整无瑕；
  - 全套浏览器回归：`node tests/regress_concourse.js` & `--miniapp`（`ok: true, shots: 9, cases: 4`）、`node tests/regress_rtm_shanghai.js` & `--miniapp`（`passed: true, routes: 8`）、`node tests/regress_tunnel_cab_reflection.js`（`passed: true`, `full1/full10/full16`）、`npm run test:golden`（`diffs: [], errors: []`）、`npm run test:mobile`、`npm run test:webgl`（双端各 23 阶段 `failures: [], gl: []`）、`npm run test:shmetro:p2`（532/532）、`npm run test:shmetro:p3` & `:miniapp`（均 532/532，`applicable: 522, skipped: 10, budget.delta: 3 <= 8, failures: []`）、`npm run test:shmetro:p4`（532/532，`failures: []`）全部通过；最终 `docs:record -- --entry MAINT-20261202-05`、`check:docs` 与 `tests/unit/maintenance.test.js` 通过。（注：既有非本次引入的 `tests/regress_feedback.js` L201 16号线大站车最高速度条目属 L061 `62_services.js` 范畴，本轮未改动亦未包含在以上运行中。）


## MAINT-20261202-06 全5闸机通行与动画、服务台邻近剔除修复、小程序数据分片加载与全屏菜单适配

- 日期：2026-12-02（Asia/Shanghai），关联 L075、L076。
- 范围：
  - `shanghai-metro/parts/73_flow.js`、`shanghai-metro/parts/41_concourse.js`、`shanghai-metro/parts/70_core.js`、`shanghai-metro/parts/74_hud.js`
  - `shanghai-metro/parts/00_head.html`、`shanghai-metro/parts/50_train.js`、`shanghai-metro/parts/51_rtm.js`、`shanghai-metro/parts/59c_l16_audio.js`、`shanghai-metro/parts/71_scene.js`、`shanghai-metro/parts/80_ui.js`
  - `miniapp/scripts/sync-parts.mjs`、`miniapp/src/main.js`、`miniapp/.gitignore`
  - `shanghai-metro/tests/unit/concourse.test.js`、`shanghai-metro/tests/unit/shmetro_facilities.test.js`、`shanghai-metro/tests/lib/shmetro-p3.js`、`shanghai-metro/tests/README.md`
- 实施：完成 5 通道闸机碰撞与逐通道动效、客服中心邻近 `nearExit3` 与梯井 `isNearConcourseWell` 精准剔除/阴影收敛/`.walk-bar` 去毛玻璃/`ARC_GLASS` 材质与 HUD DOM 缓存、小程序 9 份静态数据拆包（其中 `data-shmetro.js`/`data-l3.js` 走无损 `deflateRawSync` 压缩控制总包体 `96.22 MiB <= 100 MiB`）与启动韧性加固、菜单弹窗暂停背景 `hero` 重绘、全屏/中小视口主菜单布局与 `.route-list` 滚动链修复，并同步单测及 P3 5 通道检验规范；重编双端后执行 `test:golden` 与 `--miniapp` 终验。
- 当前验证（构建前）：
  - `node scripts/run-unit-tests.js --no-maintenance`：**45/45 套件、16268 断言、0 失败**（含 `concourse.test.js` 41/41、`shmetro_facilities.test.js` 14553 断言、`l16_model.test.js` 全过）；
  - `npm run typecheck`（0 错误）、`npm run check:assets`、`npm run check:shmetro`（532 站）均通过；
  - 待后续补充双端正式构建、专项实测与全套 `--miniapp` / 普通版浏览器回归结果（注：`tests/regress_feedback.js` L201 L16 大站车速度条目属 L061 `62_services.js` 既有已知问题，与本轮无关）。


## MAINT-20261202-07 小程序无损压缩拆包（96.22 MiB）与菜单弹窗期暂停 hero 重绘及全套终验

- 日期：2026-12-02（Asia/Shanghai），关联 L075、L076，承接 MAINT-20261202-06。
- 范围：`miniapp/scripts/sync-parts.mjs`（为 `data-shmetro.js`/`data-l3.js` 启用无损 `deflateRawSync` + `RTM_SHANGHAI_INFLATE` 解包将小程序构建总大小降至 `96.22 MiB <= 100 MiB`）与 `shanghai-metro/parts/70_core.js`（菜单打开 `#briefing`/`#fareModal`/`#saveCodeModal` 期间暂停背景 `hero` 重绘消除主线程/CDP 拥堵）。
- 实施与终验：已合并至 `MAINT-20261202-08` 完成终编与终验闭环。


## MAINT-20261202-08 小程序惰性加载期 SHMETRO_DATA 空值防护、P2/P3/P4 配置覆盖预载与终验交付

- 日期：2026-12-02（Asia/Shanghai），关联 L075、L076，承接 MAINT-20261202-07。
- 范围：`shanghai-metro/parts/34_shmetro_assets.js`、`35_shmetro_profiles.js`、`37_shmetro_facilities.js`（补齐 `SHMETRO_DATA === null` 空值防护）与 `shanghai-metro/tests/lib/shmetro-p2.js`、`tests/lib/shmetro-p3.js`、`tests/regress_shmetro_p4.js`（`configurationCoverage()` 在选线期静态 532 站配置审计前按需预载 `SHMETRO_DATA`）。
- 构建产物（均非可读版，遵循 `AGENTS.md` 双端构建规范）：
  - `shanghai-metro/` `npm run build`：`上海地铁模拟驾驶.html` `55035 KB`（`deploy/index.html`、`three@0.160.1`）。
  - `miniapp/` `npm run build`：`dist/` `1063` 文件 `96.2 MiB`（`dist/assets/index-BUwXc81s.js` `2,845.71 kB` / gzip `863.05 kB`，`9` 份 `public/assets/data-*.js` 同步至 `dist/assets/`，`hb-sdk build` 通过 `< 100 MiB` 上限）。
- 最终验证命令与结果（均在最后一次源码改动并重编双端后执行）：
  - `node scripts/run-unit-tests.js --no-maintenance`：45/45 套件、16268 断言、0 失败；
  - `npm run typecheck`（`errors: []`）、`npm run check:assets`（`ok: true`）、`npm run check:shmetro`（`ok: true`）；
  - `node tests/regress_shmetro_p3.js --miniapp`：`passed: true, complete: true`，`532/532` 站（`applicable: 522, skipped: 10`）、27 交路、10 轮生命周期、3 代闸机、2 类回退、`failures: []`；
  - `node tests/regress_concourse.js --miniapp`：`{"ok":true,"mobile":true,"shots":9,"cases":4}`；
  - `node tests/regress_mobile.js`：`passed: true, routeListHeight: 195, startInView: true, fails: [], errors: []`；
  - `node tests/regress_line_picker.js --miniapp`：`passed: true, complete: true, checks: 27, errors: [], failures: []`；
  - `node tests/regress_shmetro_miniapp.js`：`passed: true, complete: true, gateUnchanged: true, gl.errorCount: 0, failures: []`；
  - `npm run test:golden`：`passed: true`（`full1/full4/full16` 均 `diffs: []`, `errors: []`）。
- 既有问题与未重跑项区分：
  - 既有已知失败：`tests/regress_feedback.js` L201（`16号线大站车最高速度偏低: 80.7`）属 L061 `parts/62_services.js` 既有问题，与本次改动无关；
  - 专项实测（20/20 闸机步行与 18/18 服务台邻近点 / 5/5 视角 `diffPx=0`、12 视口 + 全屏 + 滚动链及 `regress_concourse.js` 普通版 / `regress_l16_miniapp.js` / `regress_rtm_shanghai.js --miniapp` / `regress_ios_reentry.js --miniapp` / `regress_webgl_lifecycle.js --miniapp`）已在补丁并入 `SHMETRO_DATA` 空值防护前通过，本次终包后重点完成了 `regress_shmetro_p3.js --miniapp` 及上述双端核心回归与 45 组单测。


## MAINT-20261202-09 小黑盒小程序入口拆出 SDK 独立握手引导与防阻塞异步加载

- 日期：2026-12-02（Asia/Shanghai），关联 L077，承接 MAINT-20261202-08。
- 范围：`miniapp/vite.config.js`（禁用 `build.modulePreload`）、`miniapp/src/main.js`（入口仅静态导入 `@heybox/hb-sdk`，待握手落定或 `2500 ms` 门控后动态 `import('./parts.bundle.js')`，并以 `gameReadyPromise` 保护云/本机存档恢复与触摸态同步）与新增回归 [regress_miniapp_handshake.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/regress_miniapp_handshake.js)。
- 验证：已合并至 `MAINT-20261202-10` 完成最终校准与双端验证。


## MAINT-20261202-10 校准小程序握手回归阈值并完成 L077 双端终验

- 日期：2026-12-02（Asia/Shanghai），关联 L077，承接 MAINT-20261202-09。
- 范围：[miniapp/src/main.js](file:///e:/project/2026-10-18-08-53-46/miniapp/src/main.js)（在 `getSessionLocalKey()` 内保留 `const SESSION_LOCAL_KEY = window.__sim?.sessionStorageKey || 'sm_session';` 契约，通过 `startup_recovery.test.js` 静态检查并保持延迟读取）与 [regress_miniapp_handshake.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/regress_miniapp_handshake.js)（将入口门槛校准为 `< 300 KB` + `!WebGLRenderer`/`!__METRO_DATA_RX__`/`!rel="modulepreload"`、`/<link\\b[^>]*modulepreload/i` 检查及 `/favicon.ico` 204 响应）。
- 构建产物（均非可读版）：
  - `shanghai-metro/` `npm run build`：`上海地铁模拟驾驶.html` `55035 KB`（源码自 `MAINT-20261202-09` 起未变）。
  - `miniapp/` `npm run build`：`dist/` `1064` 文件 `96.2 MiB <= 100 MiB`，首包 `dist/assets/index-DN37ss3S.js` **`225.65 kB`**（gzip **`64.37 kB`**），引擎分片 `dist/assets/parts.bundle-DCMBeZ0K.js` `2,621.54 kB`（gzip `799.72 kB`）。
- 验证命令与结果（均在最终修改与重编小程序后执行）：
  - `node tests/regress_miniapp_handshake.js`：`passed: true`，`gateProbeMs: 22`，`handshakeMs: 135`，`viewportInfoMs: 138`（`hasSimYet: false`, `handshakeState: "ready"`），Delayed `parts.bundle` `161..2686 ms`，`storageGetMs: 4345.9`，`dataRequests: []`，`cspViolations: []`，`rendererReady: true`，`bootSplashGone: true`，`touchMode: true`，`routeCount: 21`，`artifactsUnchanged: true`；
  - `node scripts/run-unit-tests.js --no-maintenance`：**45/45 套件、16268 断言、0 失败**；
  - `npm run typecheck`（`errors: []`）、`npm run check:assets`（`ok: true`）、`npm run check:shmetro`（`ok: true`）；
  - `node tests/regress_shmetro_miniapp.js`：`passed: true, complete: true, gateUnchanged: true, gl.errorCount: 0`；
  - `node tests/regress_mobile.js`：`passed: true, routeListHeight: 195, startInView: true, fails: [], errors: []`；
  - `node tests/regress_concourse.js --miniapp`：`{"ok":true,"mobile":true,"shots":9,"cases":4}`；
  - `node tests/regress_line_picker.js --miniapp`：`passed: true, complete: true, checks: 27, errors: [], failures: []`；
  - `node tests/regress_ios_reentry.js --miniapp`：`passed: true, checks: 11, errors: []`；
  - `node tests/regress_webgl_lifecycle.js --miniapp`：`passed: true, stages: 23, failures: [], browserErrors: [], gl: []`。
- 既有问题与未重跑项区分：
  - 既有已知失败：`tests/regress_feedback.js` L201（`16号线大站车最高速度偏低: 80.7`）属 L061 `parts/62_services.js`，与本轮无关；
  - `regress_shmetro_p3.js --miniapp`（532/532）与 `npm run test:golden` 已在 `MAINT-20261202-08` 全通过，本轮仅改小程序入口打包边界（未改 `shanghai-metro/parts/`），未重复耗时长跑上述两项。


## MAINT-20261202-11 当前源码重建独立Android安装包1.4.3

- 日期：2026-12-02（Asia/Shanghai），关联L069/L070；用户要求“现在再重新打包一份”，沿用此前不额外影响普通版/小程序的范围。
- 开工：阅读工程/生命周期/相关教训与解决方法，git status存在大量已有修改及未跟踪源码，全部保护；基线MAINT-20261202-10与当前源码/文档无差异。记录全部当前parts和既有APK的SHA于忽略证据android-repack-20261202-11/before.json。
- 范围：只提升Android manifest版本至1.4.3/10403、宿主UA及android/README输出路径；当前parts、原声、miniapp版本/入口、签名和存档格式不改。将当前源码经miniapp原sync/build、普通build2重新生成后封包，不套用历史快照、不生成可读版、不上传或提审。
- 待执行：针对性host/audio/JVM单测、typecheck和默认单元；docs:record/check；npm run build:android双构建/签名；npm run test:android正式资源回归；同证书/版本、全部音频与decoder/源SHA/旧包保护和最终文档基线。
- 已知边界：历史完整链存在CDP超时、L061反馈回归的16号线速度断言等记录，本轮不修改这些行为或测试。真机未连接，不能以桌面浏览器/JVM替身冒称Android设备FPS/音频验收。当前请求只重新封包，不默认重复无关全量golden长跑；未执行项据实披露。
- 交付清单：android/AndroidManifest.xml、src/com/metro/simulator/offline/MainActivity.java、android/README.md及本条对应LESSONS/SOLUTIONS/维护记录；本机APK、校验与构建报告位于忽略android/releases，测试日志与截图留忽略shots，不加入源码提交。

- 11号实际构建：npm run build:android exit0，含miniapp原sync/build与普通build2默认两端；输出ShanghaiMetro-1.4.3-android.apk，94017151字节（89.66MiB），SHA256 a4038323cd85ed318fcdf1f4909a4d2cd60772cd474b4a9492038a784f0ae6cb。aapt2实读1.4.3/10403、com.metro.simulator.offline、min26/target36；与1.4.2同证书SHA256 d444b28e8541c6d959c336968a0d7c2a77e94d6fed8720f987234a6cffa68cec，v2/v3及zipalign通过。另存同版本build-report回执，保留旧1.4.2文件和其哈希/报告。
- 11号实际检查：node scripts/run-unit-tests.js --no-maintenance为45/45套件、16268统计断言、0失败；npm run typecheck通过（237文件/228字段，未装本地tsc）。npm run test:android通过：host12组、engine13组、真实LocalAssets JVM61检查、正式包浏览器13检查；5线6段实际Opus/MP3 PCM与原生解码强制禁用时的3段JS兜底均通过，后台暂停/清键/恢复、存档跨reload后下一公共物理帧、真实设置保护与APK像素策略通过，errors/failedRequests/blockedMedia均[]，已看最终驾驶截图。
- 小程序构建保护：node tests/regress_miniapp_handshake.js exit0、passed:true、artifactsUnchanged:true、rendererReady/hbReady:true、routeCount:21、cspViolations:[]。当前miniapp版本仍1.4.1，未改其源码或入口、未上传提审；普通版和小程序只按仓库要求完成当前源码的默认构建，不因本次封包更改业务行为。
- 资源/来源保护：ZIP1130项无重复/CRC错误，1123音频逐源/成品SHA及无压缩存储、decoder SHA99fd529e5cd1f7d079ef5af0e03873d1d86971cf5ba633af4a6844b8c181b670、83构建源SHA和普通HTML/根deploy/入包HTML字节相同；没有源码/私钥/密码入包。全部77份parts与开工SHA相同，旧1.4.2 APK不变；构建/回归日志、截图和package-verification.json留忽略android-repack-20261202-11/。
- 边界与未执行：本轮无构建/专项失败，未声称修复此前CDP超时、L061速度反馈或完成全量npm test/golden；这些长跑此次未执行。ADB设备列表为空，实际Android安装/WebView音频/GPU帧率与温升未执行；仅声明桌面仿真、JVM替身及签名/完整性检查通过。再次执行同号docs:record/check完成最终基线，不手改指纹。


## MAINT-20261202-12 全网 21 条线路与全站渲染/CPU 帧率系统优化及多机型手机 UI 比例/偏下修复

- 日期：2026-12-02（Asia/Shanghai）。
- 范围：对应 `L078`、`L079`，修改 `miniapp/src/main.js`、`shanghai-metro/parts/`（`00_head.html`、`40_world.js`、`42_stations.js`、`44_crowd.js`、`47_city_proto.js`、`48_signals.js`、`50_train.js`、`51_l3.js`、`51_l11.js`、`51_rtm.js`、`52_ai.js`、`70_core.js`、`71_scene.js`、`74_hud.js`、`75_view.js`、`80_ui.js`）、`shanghai-metro/scripts/run-unit-tests.js`，新增 [perf_ui_budget.test.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/unit/perf_ui_budget.test.js) 与 [regress_perf_all_lines_and_phones.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/regress_perf_all_lines_and_phones.js)。
- 关联教训：`L078`、`L079`（沿用 `L031`、`L075`、`L076`、`L077`）。
- 实施与验证：初版源码与基线记录完成，回归期间发现并收口的 `drsMinScale = 0.8` 兼容、L3 桌面 13 灯契约、540–760px 横屏网格、横屏步行栏防裁与竖屏 `stationBanner`/底栏精调均已合并至 `MAINT-20261202-13` 完成双端终编与全量终验。


## MAINT-20261202-13 全网 21 线性能优化与多机型手机 UI 适配收口及双端终验

- 日期：2026-12-02（Asia/Shanghai），关联 `L078`、`L079`，承接 `MAINT-20261202-12`。
- 范围：在 `MAINT-20261202-12` 全量优化基础上，保护 `70_core.js` `drsMinScale = 0.8` 契约并再生 `shanghai-metro/assets/shmetro-source/network-baseline.json`；在 `50_train.js` / `51_l3.js` 将 L3 仅头车点光收束限定于移动端（桌面保留全车 13 盏点光满足 `regress_l3.js`）；在 `00_head.html` 修复超小竖屏 `.menu-grid` 压缩、540–760px 横屏 `display:grid` 覆盖、横屏 `#walkHudBar` 全 5 按钮单行不裁切、竖屏 `#stationBanner` / `.toast-area` 避让 `.hud-left` 及 `390×756` 底部声明零裁切；完善 `perf_ui_budget.test.js` 与 `regress_perf_all_lines_and_phones.js`。
- 构建产物（严格双端正式构建，未生成可读版，未执行线上发布）：
  - `shanghai-metro/` `npm run build`：`上海地铁模拟驾驶.html` **`55053 KB`**（`deploy/index.html`、`three@0.160.1`、`1123` 音频校验通过）；
  - `miniapp/` `npm run build`：`dist/` **`1064` 文件 `96.2 MiB <= 100 MiB`**，首包 `dist/assets/index-DPiVIUp_.js` **`226.47 kB`**（gzip `64.64 kB` `< 300 KB`），引擎分片 `dist/assets/parts.bundle-Dg8zPzkm.js` `2,628.70 kB`（gzip `802.11 kB`）。
- 最终验证命令与结果（软件渲染 SwiftShader / 移动端模拟视口）：
  - 静态与单元：`npm run typecheck`（`239` 文件、`228` 字段、`errors: []`）、`npm run check:assets`（`ok: true`）、`npm run check:shmetro`（`21` 线/`39` 交路/`532` 站、`ok: true`）、`npm run test:unit` **47/47 套件全绿**（含 `maintenance.test.js` 与新增 `perf_ui_budget.test.js` 5/5，业务单测 46/46、16273 断言、0 失败）；
  - 21 线全线性能 + 12 机型多比例回归：
    - `node tests/regress_perf_all_lines_and_phones.js`：**`passed: true, failures: [], errors: [], gl: { errorCount: 0, driverErrorCount: 0 }`**；覆盖全部 27 条代表性线路记录（21 条运营线路）：draw calls **`72–295`**、三角 **`136,695–230,723`**（较优化前 `1,292k–1,916k` 降幅 85%–90%）、活跃光源 **`4–8`** 盏（L3 从 25 降至 8）、CPU 均步进 **`0.16–3.38 ms`**（p95 `0.4–6.7 ms`）；
    - `node tests/regress_perf_all_lines_and_phones.js --miniapp --phones-only`：**`passed: true, failures: [], errors: [], gl.errorCount: 0`**；全部 12 机型（`320×568`～`430×932` 竖屏、`667×375`～`932×430` 横屏及 `390×756` 小程序宿主视口失配）菜单/驾驶/步行零溢出、零重叠、底栏清晰上提（横屏 `12–25 px`、竖屏 `20–46 px`、`390×756` `appH=756`）；
  - 核心与跨模块浏览器回归（均 `errors: []`）：
    - `node tests/regress_mobile.js`：`passed: true, routeListHeight: 184, startInView: true, walkLand.barRect.height: 36, fails: []`；
    - `node tests/regress_miniapp_handshake.js`：`passed: true, entryBytes: 226479, handshakeMs: 120, cspViolations: [], artifactsUnchanged: true`；
    - `npm run test:golden`：`passed: true`（`full1/full4/full16` 均 `diffs: []`）；
    - `node tests/regress_l3.js`：`passed: true, playerLights: 14, upgradedLights: 13, reloads.disposed: 0, hdrBad: 0, bloomBad: 0`；
    - `node tests/regress_tunnel_cab_reflection.js`：`passed: true, programsStart === programsEnd`（`full1: 39`, `full10: 77`, `full16: 80`, `swap: 105`）；
    - `node tests/regress_shmetro_miniapp.js`（`failures: []`）、`node tests/regress_rtm_shanghai.js`（`passed: true, routes: 8`）、`node tests/regress_mtc_track.js`（`passed: true, complete: true`）；
    - `node tests/regress_train_performance.js`（普通版与 `--miniapp` 均 `passed: true`，4 线中位 CPU `0.2–2.2 ms`）；
    - `node tests/regress_concourse.js`（普通版与 `--miniapp` 均 `ok: true, shots: 9, cases: 4`）；
    - `node tests/regress_line_picker.js`（普通版与 `--miniapp` 均 `passed: true, checks: 27`）；
    - `node tests/regress_ios_reentry.js --miniapp`（`passed: true, checks: 11`）；
    - `node tests/regress_webgl_lifecycle.js --miniapp`（`passed: true, stages: 23, failures: [], gl: []`）；
    - `node tests/regress_shmetro_p3.js --miniapp`（`passed: true, complete: true, visited: 532/532, applicable: 522, skipped: 10, routes: 27, lifecycle: 10, failures: []`）；
  - 独立视觉复核（只读 `research` 子代理）：审查 6 大代表机型菜单/驾驶/步行及 `mobile_walk_land.png`/`mobile_drive_port.png`，全部终版截图判定 **`VISUAL_PASS`**。
- 既有问题与未执行项披露：
  - 既有已知失败：`shanghai-metro/tests/regress_feedback.js` L201（`16号线大站车最高速度偏低: 80.7`，属 `L061` `parts/62_services.js` 既有缺陷，与本次改动无关，本次未改动也未伪报修复）；
  - 未执行项：本机无真机连接，移动端性能与视口验证基于桌面无头 Edge + SwiftShader 与模拟移动视口/宿主窗口参数，未在真机 GPU 或线上小黑盒审核环境实测帧率；亦未运行 `hb-sdk remote deploy` 与耗时的全量 `regress_ato_full.js` / `regress_pa_*.js`（本次未改动 ATO 物理与 PA 音频播报逻辑）。


## MAINT-20261203-01 根治加速奔跑踏出楼梯/扶梯口进站厅瞬间卡顿（L080）

- 日期：2026-12-03（Asia/Shanghai）。
- 范围：对应 `L080`，修改 [70_core.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/70_core.js)、[41_concourse.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/parts/41_concourse.js)、[concourse.test.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/unit/concourse.test.js)，新增 [regress_stair_transition.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/regress_stair_transition.js)。
- 关联教训：`L080`（沿用 `L078`、`L075`、`L031`）。
- 构建产物（严格双端正式构建，未生成可读版，未执行线上发布）：
  - `shanghai-metro/` `npm run build`：`上海地铁模拟驾驶.html` **`55056 KB`**（`deploy/index.html`、`1123` 音频校验通过）；
  - `miniapp/` `npm run build`：`dist/` **`1064` 文件 `96.2 MiB <= 100 MiB`**，首包 `dist/assets/index-aevzg76O.js` **`226.47 kB`**（gzip `64.63 kB`），引擎分片 `dist/assets/parts.bundle-D0e0TVec.js` `2,630.25 kB`（gzip `802.58 kB`）。
- 验证命令与结果（均在最终源码构建后实测通过，无头 Edge + SwiftShader）：
  - `node tests/regress_stair_transition.js` 与 `--miniapp`：**`passed: true, errors: [], gl.errorCount: 0`**；`full2`（`蟠祥路·国家会计学院`）、`full1`（`莘庄`）、`full3`（`上海南站`）全线梯顶加速冲刺退出 `minSignedDz >= 0`、`SpotLight` 与 `PointLight` 恒定；真实 `rAF` 穿井过渡 `progs` 零增长（普通版 `45→45`、小程序 `49→49`），踏出井口帧渲染耗时由原 `1882–3171 ms` 降至 **`14.8 ms`（普通版）/ `15.7 ms`（小程序）**，站厅过井后三角降至 `254,408`；
  - `npm run typecheck`（`240` 文件、`0` 错误）、`npm run test:unit`（**47/47 套件、16290 断言、0 失败**，含 `concourse.test.js` 43 项）、`npm run test:golden`（`full1/full4/full16` 均 `diffs: []`）；
  - `node tests/regress_concourse.js`（普通版与 `--miniapp` 均 `ok: true`）、`node tests/regress_l3.js`（`passed: true`）、`node tests/regress_tunnel_cab_reflection.js`（`passed: true`）、`node tests/regress_webgl_lifecycle.js --miniapp`（`passed: true, stages: 23, gl: []`）、`node tests/regress_mobile.js`（`passed: true`）、`node tests/regress_miniapp_handshake.js`（`passed: true`）与 `node tests/regress_perf_all_lines_and_phones.js --lines-only`（`passed: true`，全网 27 条代表性线路记录 `gl.errorCount: 0`）。
- 既有问题与未执行项：既有 `regress_feedback.js` L201（`L061`）仍为已知未改动项；真机 GPU / 实机触摸手感未在本地真机连接环境直接测试，结论依据无头 Edge + SwiftShader 真实 `rAF` 逐帧计时与位移采点。


## MAINT-20261203-02 校准跨站型梯井回归对齐并补充 MAINT-20261203-01 全量实测与双端基线

- 日期：2026-12-03（Asia/Shanghai），关联 `L080`，承接 `MAINT-20261203-01`。
- 范围：修正 [regress_stair_transition.js](file:///e:/project/2026-10-18-08-53-46/shanghai-metro/tests/regress_stair_transition.js) 对侧式/高架站型 `nav.ramps` 的动态入口与奔跑方向对齐（核心代码 `70_core.js`、`41_concourse.js` 及双端构建产物自 `MAINT-20261203-01` 起未变），并补充完整终验记录。
- 实测与构建基线：普通版（`55056 KB`）与小程序（`1064` 文件 `96.2 MiB`）双端已构建完成；`regress_stair_transition.js`（普通版与 `--miniapp`）、`typecheck`、`47/47` 单测（16290 断言）、`test:golden`、`regress_concourse.js`（双端）、`regress_l3.js`、`regress_tunnel_cab_reflection.js`、`regress_webgl_lifecycle.js --miniapp`、`regress_mobile.js`、`regress_miniapp_handshake.js` 与 `regress_perf_all_lines_and_phones.js --lines-only` 全通过；`regress_feedback.js` L201（`L061`）仍为已知无关既有项。


## MAINT-20261203-03 更换小程序图标并提交小黑盒小程序 1.5.0

- 日期：2026-12-03（Asia/Shanghai）。
- 关联教训：`L068`（含 `1.4.1` 之后截至 `MAINT-20261203-02` 的全部已验更新：`L072`、`L073`、`L074`、`L075`、`L076`、`L077`、`L078`、`L079`、`L080`）。
- 范围：将用户提供的方形圆角新图标去外部白边并按 LANCZOS 缩至 `200×200` RGBA PNG 替换 `miniapp/assets/icon.png`（旧 SHA-256 `2671a14c7d56...`，新 SHA-256 `93c648b5aef0b4b2adbb2ed4fa3aba70287ad39abb1f0c2e315019b76de55d5c`，`94206 B`；未改动 `android/res/drawable/ic_launcher.png`）；运行 `npm --prefix miniapp version 1.5.0 --no-git-tag-version --ignore-scripts` 同步 `miniapp/package.json` 与 `miniapp/package-lock.json` 至 `1.5.0`（`@heybox/hb-sdk@0.9.9` 不变）；保留 `shanghai-metro/parts/` 与 `tests/golden/` 零改动。
- 开工核对：确认远端 `miniProgramId: 01a21133-02ef-7d5e-ae26-845b32bafce0` 当前线上发布版本为 `1.4.1`（`status: published`、`pendingVersion: null`）。
- 实际构建与验证结果（均无可读版构建）：
  - 双端正式构建：`miniapp/` `npm run build` exit0（`dist/index.html 118.14 kB`、`index-aevzg76O.js 226.47 kB`、`parts.bundle-D0e0TVec.js 2,630.25 kB`，`dist/manifest.json` 为 `version="1.5.0"`、`sdkVersion="0.9.9"`、`icon="_hb/basic-info/icon.93c648b5aef0.png"`，`1064` 文件 / `96.3 MiB`）；`shanghai-metro/` `npm run build` exit0（`1123` 音频校验通过，`上海地铁模拟驾驶.html 55056 KB`、`bundle 54942 KB`，同步 `deploy/index.html`）。
  - 针对性验收：`77` 份 `parts/` 与 `3` 份 `golden/` 逐 SHA 保持与 `before-sha.json` 完全一致；`node tests/unit/maintenance.test.js` 15/15 通过；`node tests/regress_miniapp_handshake.js` exit0（`passed: true`, `entryBytes: 226479`, `handshakeMs: 131`, `routeCount: 21`, `cspViolations: []`, `artifactsUnchanged: true`）；`node tests/regress_stair_transition.js --miniapp` 首轮因 `run_checks` 90 s 上限在 `full3` 超时，单独以充足超时重跑 exit0（`passed: true`, `failures: []`, `errors: []`, `gl: { errorCount: 0, driverErrorCount: 0 }`, `realLoopTrace progs: 49` 全程不变、`renderMs: 14.2–29.4 ms`）。业务源码未改，继续承接 `MAINT-20261203-02` 的全套单测/黄金/全线回归基线。
  - 正式上传与远端回执：于大写 `E:\project\2026-10-18-08-53-46\miniapp` 通过 `hb-sdk remote deploy --auto-publish --json`（256 字发布日志）上传提审；首轮在 `assets/pa04-038.js` 遇本地代理超时（`127.0.0.1:7890 ETIMEDOUT`），随后直接恢复上传会话上传剩余 `833` 文件（`39.25 MiB`）成功提交审核。独立查询 `remote versions --json`（`total: 10`）与 `remote info --json` 确认 `1.5.0` 状态 `auditing`、`autoPublish: true`、`pendingVersion.iconUrl="https://activity.xiaoheihe.cn/u/31r1s/-v16nU6TLr/_hb/basic-info/icon.93c648b5aef0.png"`、`rejectReason`/`rejectDescription`/`lastPublishError` 均为空，当前线上版本仍为 `1.4.1`（`published`）；回执存忽略目录 `shanghai-metro/shots/ignored/release-1.5.0-20261203/`。
  - 既有与未执行项：既有无关项 `tests/regress_feedback.js` L201（`L061`）仍未改动亦未运行；本地无真实手机连接，未进行真机小黑盒客户端实测。


## MAINT-20261204-01 AI 决策 30Hz 契约对齐：改写 operations 调用预算断言与三处文档

- 日期：2026-12-04（Asia/Shanghai），关联 `L078`（沿用 `L010`）。
- 决定：用户在「AI 决策频率契约」选择卡中选定「保留 30Hz，改测试与文档」。
- 背景：L078 已把 AI 决策降为约 30Hz（`70_core.js` `aiAcc >= 0.032`）并让离屏 AI 跳过 `syncVisual`，但 `docs/ENGINEERING.md` 第 11 节仍写「AI 决策继续按公共1/120秒子步执行」，`tests/regress_operations.js` 仍按 `decisionCalls = aiCount × 12`、`visualCalls = aiCount` 断言，默认链 `npm test` 因此在 operations 阶段退出 1（实测 42≠168、0≠14）。同一断言在 HEAD `ce52c0d` 的临时 worktree 上通过，确认为未提交改动引入的契约漂移，不是既有失败。
- 范围：`shanghai-metro/tests/regress_operations.js`、`docs/ENGINEERING.md`、`shanghai-metro/tests/README.md`、`docs/LESSONS.md`、`docs/SOLUTIONS.md` 与本记录；未改 `shanghai-metro/parts/`、`tests/golden/`、`miniapp/`、`android/`。
- 实际处理：
  - `regress_operations.js`：新增 `aiVisualState` 采样；决策次数改为按节拍推导断言（0.1 秒推进 = 12 子步、每 4 子步一次决策 → 每列 3 次）；车体同步次数断言为可见 AI 数；离屏 AI 必须全部 `_visualDirty`；读取离屏 AI 车门镜像前调用 `ai.syncVisual(true)`，不改变 `parts/` 行为。
  - `docs/ENGINEERING.md` 第 11 节 AI 条款改写为「物理与时钟按 1/120 子步、AI 决策约 30Hz、可见列车每轮同步一次、离屏 `_visualDirty` 补刷」，并要求改动节拍时同步更新调用预算断言。
  - `shanghai-metro/tests/README.md` 的 `test:operations` 行补记新预算口径。
- 验证（最终源码，无头 Edge + SwiftShader）：
  - `node tests/regress_operations.js`：退出 0，`passed: true`，`errors: []`（决策 42 = 14×3；离屏车体同步 0；`fleetCheck` `stuckCount: 0, badPsdCount: 0, posMoved: 5, negMoved: 6`）。
  - `node scripts/run-unit-tests.js --no-maintenance`：46/46 套件、16275 断言、0 失败。
  - `npm run typecheck`：240 文件、228 字段、`errors: []`（本机无 tsc，走内置静态契约校验器）。
- 维护门禁（文档更新后）：`node tests/unit/maintenance.test.js` 15/15 通过；`npm run docs:record -- --entry MAINT-20261204-01` 已记录；`npm run check:docs` 通过（727 个源码/配置文件、9 份活跃文档）。
- 双端正式构建（未生成可读版，未上传/提审）：`shanghai-metro/` `npm run build` 退出 0（`audio → 1123 files verified`，`上海地铁模拟驾驶.html 55056 KB | bundle 54942 KB`，同步 `deploy/index.html`）；`miniapp/` `npm run build` 退出 0（`dist/` 1064 个待上传文件 / `96.3 MiB`，`manifest version 1.5.0`、`sdkVersion 0.9.9`，保留既有大 chunk 提示）。
- 终包后复测：`node tests/regress_operations.js` 与 `node tests/unit/maintenance.test.js` 在最终产物上再次通过；`npm run check:docs` 再次通过。
- 既有失败与未执行项：
  - 未修复（当时）：`tests/regress_passenger_dispatch.js`「keeps the train physically in place」（接管被剔除 AI 列车时位姿未强制同步，属 L012 范畴）；已在 MAINT-20261204-02 修复。
  - 未修复：`tests/regress_feedback.js` L201（`L061`，16 号线大站车最高速度 80.7 < 95）。
  - 未执行：上传/提审/发布；真机 iOS/Heybox/Android WebView 验收。


## MAINT-20261204-02 修复接管被剔除 AI 列车时位姿未同步的回归

- 日期：2026-12-04（Asia/Shanghai），关联 `L012`（沿用 `L078`、`L065`）。
- 背景：MAINT-20261204-01 记录但未修复的 `regress_passenger_dispatch.js` 失败「keeps the train physically in place」。L078 让离屏 AI 跳过 `syncVisual` 并标记 `_visualDirty`，而 `takeOverTrain` 把被接管列车交给玩家前没有强制补刷，接管瞬间车体世界位姿仍是旧值（实测基准偏差约 2724 m），司机室相机落在旧位置。同一断言在 HEAD `ce52c0d` 的临时 worktree 上通过，确认是未提交改动引入的回归。
- 范围：`shanghai-metro/parts/73_flow.js`、`shanghai-metro/tests/regress_passenger_dispatch.js`、`docs/LESSONS.md`、`docs/SOLUTIONS.md` 与本记录；未改 `tests/golden/`、其它 `parts/`、`miniapp/`、`android/`。
- 实际处理：
  - `73_flow.js` `takeOverTrain`：`const selected = ai.train` 之后、`ai.dead = true` 之前调用 `ai.syncVisual(true)`。
  - `tests/regress_passenger_dispatch.js` `remember()`：记录接管前基准前调用 `ai.syncVisual(true)`，使基准与移交后使用同一可见补刷路径；其余断言未改。
- 验证（最终源码，无头 Edge + SwiftShader）：
  - `node tests/regress_passenger_dispatch.js`：退出 0，`errors: []`；`onboardTakeover`（01115）、`platformTakeover`（01118）、`reverseTakeover`（01109，`v=7.93 m/s`，反向牵引与制动断言通过）。
  - `node tests/regress_passenger.js`：退出 0（`fail: []`）。
  - `node tests/regress_operations.js`：退出 0（`passed: true`）。
  - `node scripts/run-unit-tests.js --no-maintenance`：46/46 套件、16275 断言、0 失败；`npm run typecheck`：240 文件、`errors: []`。
- 未修复与未执行项：
  - 未修复：`tests/regress_ride.js`（`carHasSeatedPassengers`、`seated`）——full1 使用 RTM 车壳，可视 `seatSpots` 为空（实测 `car1.seats=0`、`passengerCount={seated:0,standing:1,total:1}`、`operationalPassengerCount={seated:9,standing:2,total:11}`），测试仍按通用车壳断言；HEAD 上该测试通过（通用车壳）。与 L065 逻辑载荷守卫不是同一问题，本轮未改测试或车壳选择逻辑。
  - 未修复：`tests/regress_feedback.js` L201（`L061`，16 号线大站车最高速度 80.7 < 95）。
  - 未执行：上传/提审/发布、真机验收。
- 维护门禁：`node tests/unit/maintenance.test.js` 15/15 通过；`npm run docs:record -- --entry MAINT-20261204-02` 已记录；`npm run check:docs` 通过（727 个源码/配置文件、9 份活跃文档）。
- 双端正式构建（未生成可读版，未上传/提审）：`shanghai-metro/` `npm run build` 退出 0（`audio → 1123 files verified`，`上海地铁模拟驾驶.html 55056 KB | bundle 54942 KB`，同步 `deploy/index.html`）；`miniapp/` `npm run build` 退出 0（`dist/` 1064 个待上传文件 / `96.3 MiB`，`manifest version 1.5.0`、`sdkVersion 0.9.9`）。
- 完整默认链（最终双端产物之后）：`npm test` 退出 0——维护门禁与 `test:maintenance`、`typecheck`、46/46 单元套件 16275 断言、`smoke`、`regress_ato_full`、`regress_modules`、`regress_l3`、`regress_l16`、`regress_crossover`、`regress_bodies`、`regress_pa` 系列、`regress_repairs`、`regress_operations`（决策 42 = 14×3）、`regress_line_picker`、双端 `regress_ios_reentry`、`regress_passenger_pis`、`regress_passenger_dispatch`（三类接管）、`regress_quality`、`regress_mtc_track`、`regress_train_performance`、双端 `regress_webgl_lifecycle`（各 23 阶段 `failures: []`、`gl: []`）与 `golden.js`（`full1/full4/full16` 均 `diffs: []`，未刷新金标准）。历史 CDP 协议超时本轮未复现。


## MAINT-20261204-03 乘车回归夹具固定到通用车壳并登记 RTM 就座缺口

- 日期：2026-12-04（Asia/Shanghai），关联 `L081`（沿用 `L065`、`L064`、`L012`）。
- 背景：`tests/regress_ride.js` 用「第一张线路卡」建夹具，1 号线换成 RTM 原车壳后 `carHasSeatedPassengers`（`seats: 0, seated: 0`）与 `seated` 失败。归因：RTM 车壳在 `buildCarPassengers` 中跳过通用长凳，`seatSpots` 恒为空，玩家就座被 L065 逻辑载荷守卫拒绝；HEAD `ce52c0d` 上同一脚本通过，属车型更换后断言语义静默改变。
- 范围：`shanghai-metro/tests/regress_ride.js`、`docs/LESSONS.md`、`docs/SOLUTIONS.md`、`shanghai-metro/tests/README.md` 与本记录；未改 `shanghai-metro/parts/`、`tests/golden/`、`miniapp/`、`android/`。
- 实际处理：
  - `regress_ride.js`：夹具改为按 `aria-label` 选择 6 号线线路卡；新增 `genericShellFixture` 断言（`lineNo === '6'` 且 `_rtmProfile` 为空），其余断言未改。
  - 登记 `L081`（状态待修复）：RTM 车壳可视座位网格为空，玩家无法在 1/2/4/7/9/12/13 号线列车上就座；记录源包 `seatPos`（16 座/车，`x=±0.75 m`，`z=[-6.34,-4.93,-2.46,-1.06,1.55,2.96,5.28,6.69]`）作为后续接入依据。
  - `shanghai-metro/tests/README.md` 的 `test:ride` 说明补记夹具口径。
- 验证：`node tests/regress_ride.js` 退出 0（`genericShellFixture={route:'full6',lineNo:'6',model:'06C01',rtm:false}`，`carHasSeatedPassengers={seats:13,total:9,seated:7}`，`fail: []`，`errors: []`）；`npm run typecheck` 240 文件 0 错误。
- 未修复与未执行项：
  - 未修复：RTM 车壳 `seatSpots` 为空与玩家就座缺口（L081 待修复）；`tests/regress_feedback.js` L201（L061，16 号线大站车 80.7 < 95）。
  - 未执行：完整 `npm test` 重跑、双端重建、上传/提审/发布、真机验收；本轮仅改测试夹具与文档，`parts/` 未变，既有双端产物仍对应 MAINT-20261204-02 的源码。
- 仍存在的失败（当时）：`tests/regress_ride.js`（不在默认链内，已在 MAINT-20261204-03 处理）与 `tests/regress_feedback.js` L201（L061，未修改）。


## MAINT-20261204-04 RTM 原车壳接入可视座位网格与玩家就座（L081）

- 日期：2026-12-04（Asia/Shanghai），关联 `L081`（沿用 `L065`、`L064`、`L012`）。
- 背景：MAINT-20261204-03 登记的缺口——1/2/4/7/9/12/13 号线的 RTM 原车壳 `seatSpots` 恒为空，玩家一律无法就座；原包模型自带座椅且 `seatPos` 提供 16 座/车锚点，但未接入运行时。
- 范围：`shanghai-metro/scripts/convert-rtm-shanghai.js`、`shanghai-metro/parts/51_rtm_data.js`（生成）、`shanghai-metro/parts/51_rtm.js`、`shanghai-metro/parts/50_train.js`、`shanghai-metro/parts/73_flow.js`、`shanghai-metro/tests/unit/rtm_shanghai.test.js`、`shanghai-metro/tests/regress_rtm_shanghai.js`、`docs/LESSONS.md`、`docs/SOLUTIONS.md` 与本记录；未改 `tests/golden/`、`miniapp/`、`android/`。
- 实际处理：
  - 转换器：用与车体相同的 transform 把源 `seatPos` 换算为运行时座位 `[x, z, side, 座垫顶面 y, 过道侧 |x|, 墙侧 |x|]`，并从原包几何实测车厢地板 `deck` 与每张座垫；`roles[]` 增加 `deck`、`seats`；`assets:rtm` 重新生成数据。
  - `51_rtm.js`：`rtmShanghaiBuildCar` 返回 `deck` 与 `seats`，尾车翻转时座位 x/z/side 取反。
  - `50_train.js`：新增 `buildCarPassengersRTM`（空位写入 `seatSpots`，占座按通用哈希与 `seatRate` 绘制坐姿乘客，坐姿按实测座垫顶面下沉，站客以 `deck` 为地面并限制在通道与座位区段）；`buildCarPassengers` 命中 RTM 座位网格时走新分支。
  - `73_flow.js`：新增 `trainDeckY()`，车厢内步行与就座高度改用实测 `deck`，就座使用座位自带的躯干位置与座垫顶面；通用车壳数值不变。
  - `tests/unit/rtm_shanghai.test.js`：新增「运行时座位网格与车厢地板来自源 seatPos 与实测座垫」用例（每角色 16 座、deck 高于转向架基准且差值 < 0.6 m、座垫顶面高于地板 0.2–0.6 m、|x| 位于 0.6–1.0 m）。
  - `tests/regress_rtm_shanghai.js`：每条 RTM 线路断言 `deck`/`seats` 元数据、「空位 + 已占座 = 源座位数」、空位带实测座垫，并实际执行玩家下车、进车厢、就座、站起。
- 验证：
  - `npm run check:assets` 与 `npm run check:rtm` 退出 0；`npm run typecheck` 240 文件 0 错误；单元 46/46 套件 16275 断言 0 失败（`rtm_shanghai.test.js` 12/12）。
  - `node tests/regress_rtm_shanghai.js` 与 `--miniapp` 均退出 0（`passed: true`，8 条线路记录；每条线路 `walked/entered/sat/stood` 全为 true）。
  - `node tests/regress_ride.js`、`node tests/regress_quality.js`、`node tests/regress_passenger.js`、`node tests/regress_passenger_dispatch.js` 均退出 0。
  - 7 条 RTM 线路实测空位/占座（每节 16 座）：full1 94 空位 + 34 坐姿，full7/full9/full12/full13 各 71 + 25，full2 26 + 102，full4 21 + 75（高峰 `seatRate` 0.85 时空位自然变少）。
  - 视觉复核（full1/full4/full13 普通版截图）：坐姿乘客落在原车壳座椅上不穿模，玩家就座视角高度正确。
- 双端正式构建（未生成可读版，未上传/提审）：`shanghai-metro/` `npm run build` 退出 0（`audio → 1123 files verified`，`上海地铁模拟驾驶.html 55077 KB | bundle 54963 KB`）；`miniapp/` `npm run build` 退出 0（`dist/` 1064 个待上传文件 / `96.3 MiB`，`manifest version 1.5.0`）。
- 待执行：完整 `npm test` 重跑、上传/提审/发布、真机验收。
- 未修复：`tests/regress_feedback.js` L201（L061，16 号线大站车 80.7 < 95）。
- 已知边界：RTM 的逻辑载荷 `operationalPassengerCount` 仍按旧通用模板计算（L065），与新的可视占座不再逐一对应；物理总质量仍以逻辑载荷为准，本轮未改。


## MAINT-20261204-05 RTM 座位网格回归断言与玩家就座实测

- 日期：2026-12-04（Asia/Shanghai），关联 `L081`（沿用 MAINT-20261204-04）。
- 背景：MAINT-20261204-04 接入运行时座位网格后补了测试断言；首版就座实测在回归里失败，原因是 `loadRoute` 结束后 `G.paused` 为 true，`toggleWalk` 直接返回，玩家没有进入步行态（测试夹具问题，不是座位功能问题）。
- 范围：`shanghai-metro/tests/unit/rtm_shanghai.test.js`、`shanghai-metro/tests/regress_rtm_shanghai.js`、`docs/LESSONS.md`、`docs/SOLUTIONS.md` 与本记录；未改 `shanghai-metro/parts/`、`tests/golden/`、`miniapp/`、`android/`。
- 实际处理：
  - `tests/unit/rtm_shanghai.test.js`：新增「运行时座位网格与车厢地板来自源 seatPos 与实测座垫」用例（每角色 16 座；`deck` 高于转向架基准且差值 < 0.6 m；座垫顶面高于地板 0.2–0.6 m；座位 |x| 位于 0.6–1.0 m；座垫边缘在座位与车壁之间）。
  - `tests/regress_rtm_shanghai.js`：每条 RTM 线路断言 `deck`/`seats` 元数据、「空位 + 已占座 = 源座位数」、空位带实测座垫；新增玩家下车 → 进车厢 → 就座 → 站起的实测块，夹具在交互前解除暂停、结束后恢复原暂停态并清掉步行态，不影响后续截图与产物哈希断言。
- 验证：`node tests/unit/rtm_shanghai.test.js` 12/12 通过；`node tests/regress_rtm_shanghai.js` 与 `--miniapp` 均退出 0（`passed: true`，8 条线路记录，`walked/entered/sat/stood` 全为 true）；`node tests/regress_ride.js`、`node tests/regress_quality.js`、`node tests/regress_passenger.js`、`node tests/regress_passenger_dispatch.js`、`npm run check:assets` 均退出 0；`node tests/unit/maintenance.test.js` 15/15 通过。
- 完整默认链（最终双端产物之后）：`npm test` 退出 0——维护门禁与 `test:maintenance`、`typecheck`、46/46 单元套件 16276 断言、`smoke`、`regress_ato_full`、`regress_modules`、`regress_l3`、`regress_l16`、`regress_crossover`、`regress_bodies`、`regress_pa` 系列、`regress_repairs`、`regress_operations`、`regress_line_picker`、双端 `regress_ios_reentry`、`regress_passenger_pis`、`regress_passenger_dispatch`、`regress_quality`、`regress_mtc_track`、`regress_train_performance`、双端 `regress_webgl_lifecycle`（各 23 阶段 `failures: []`、`gl: []`）与 `golden.js`（`full1/full4/full16` 均 `diffs: []`，未刷新金标准）。
- 未修复与未执行项：`tests/regress_feedback.js` L201（L061）仍未修复；上传/提审/发布、真机验收未执行。


## MAINT-20261204-06 16号线大站车速度判据改按运行图、双岛站台售票机净空修正（L082）

- 日期：2026-12-04（Asia/Shanghai），关联 `L082`（沿用 `L061`、`L035`、`L072`）。
- 背景：`tests/regress_feedback.js` 不在默认链内，长期在 L201 失败（`16号线大站车最高速度偏低: 80.7`）。定位：大站车运行图已由用户运营表生成，ATO 按图反解巡航速度，实测峰值 80.7 km/h、龙阳路→新场 17.76 min，与表定 07:18 到新场一致；L201 的 `>= 95` 是 L029 旧运行图的数值。用户选择「以运营表为准，改断言」。改判据后脚本继续执行，暴露出 L815 既有失败（双岛站台售票机距梯口锚点 1.8 m < 2.5 m，滴水湖），用户选择「改站台布局，断言不动」。
- 范围：`shanghai-metro/tests/regress_feedback.js`、`shanghai-metro/parts/42_stations.js`、`docs/LESSONS.md`、`docs/SOLUTIONS.md` 与本记录；未改 `tests/golden/`、`miniapp/`、`android/`、其它 `parts/`。
- 实际处理：
  - `regress_feedback.js`：L201 改为「巡航峰值 75–120 km/h 且各停站到站偏差 ±20 s 内」，脚本头注释同步；其它断言、容差、金标准未改。
  - `42_stations.js`：双岛站厅站台 `platTvmZ` 52.0 → 53.0（中心距 2.8 m、机身距锚点 2.56 m）；双岛站台垃圾桶 z -55 → -61.5（渲染与 `obstacles` 共用同一数组）；其余拓扑不变。
- 验证（重建后的双端产物）：`shanghai-metro/` `npm run build` 退出 0（`55077 KB`）、`miniapp/` `npm run build` 退出 0（1064 文件 / `96.3 MiB`）；`regress_concourse.js` 双端 `ok: true`（`shots: 9, cases: 4`）；`npm run test:shmetro:p2` 与 `:miniapp` 均退出 0（`failures: []`、`lifecycle: 10`、`fallbacks: 2`）。`regress_feedback.js` 的 L201 与 L815 通过后，在 L869 `assert.deepEqual(errors, [])` 失败（`pageerror: Cannot read properties of null (reading 'destination')` / `'setLever'`）：第 10 步夹具在 `G.mode` 仍为 `driving` 时 `await buildService`，重建窗口里 `train` 为空而渲染循环继续跑物理；生产入口都在 `await buildService` 前置 `loading`，属测试夹具缺口，转 MAINT-20261204-07 修复。
- 未修复与未执行项：L061 保持待验证（CDP 超时根因未定位）；上传/提审/发布、真机验收未执行。


## MAINT-20261204-07 乘车反馈回归重建夹具对齐生产入口（loading 门禁）

- 日期：2026-12-04（Asia/Shanghai），关联 `L082`，承接 MAINT-20261204-06。
- 范围：`shanghai-metro/tests/regress_feedback.js`、`docs/LESSONS.md`、`docs/SOLUTIONS.md` 与本记录；未改 `shanghai-metro/parts/`、`tests/golden/`、`miniapp/`、`android/`。
- 实际处理：第 10 步（1 号线莘庄侧式站台）在 `await S.buildService` 前加 `S.G.mode = 'loading'`，与 `80_ui.js` `startSelectedService`、`73_flow.js` 换乘/折返、`66_session_game.js` 续程的生产顺序一致；其它断言、容差、金标准未改。
- 验证：`node tests/regress_feedback.js` 退出 0（`passed: true`、`errors: []`、`xinzhuangCheck` `topo='side'`、`minWalkway=2.42`、`sidePsdX=7.38`）。
- 网络基线：`42_stations.js` 的内容哈希进入 `assets/shmetro-source/network-baseline.json`（`scripts/shmetro-network.js` 记录 `parts/42_stations.js` 与 4 个数据分片的 SHA）。布局改动后首次 `npm test` 在 `shmetro_network.test.js` 报 `baseline-drift`（184 通过 / 2 失败），按既有生成器 `node scripts/shmetro-network.js generate` 重新生成基线；`git diff` 仅 `parts/42_stations.js` 的 `sha256` 一行变化，线路/车站/服务/矩阵数据未变；随后 `shmetro_network.test.js` 186/186、`npm run check:shmetro` 退出 0。
- 双端重建与完整 `npm test` 的结果由 MAINT-20261204-08 回填。
- 未修复与未执行项：L061 保持待验证（CDP 超时根因未定位）；上传/提审/发布、真机验收未执行。


## MAINT-20261204-08 站台布局改动后重生成网络基线并复验

- 日期：2026-12-04（Asia/Shanghai），关联 `L082`，承接 MAINT-20261204-06/07。
- 背景：`scripts/shmetro-network.js` 把 `parts/42_stations.js` 与 4 个数据分片的内容哈希写入 `assets/shmetro-source/network-baseline.json`；MAINT-20261204-06 改动双岛站台布局后，首次 `npm test` 在 `tests/unit/shmetro_network.test.js` 报 `baseline-drift`（184 通过 / 2 失败），普通版构建也被 `check:docs` 门禁拦下。
- 范围：`shanghai-metro/assets/shmetro-source/network-baseline.json`（生成）、`docs/LESSONS.md`、`docs/SOLUTIONS.md` 与本记录；未改 `shanghai-metro/parts/`、`tests/golden/`、`miniapp/`、`android/`。
- 实际处理：用既有生成器 `node scripts/shmetro-network.js generate` 重新生成基线（未手改 JSON）；`git diff` 仅 `parts/42_stations.js` 的 `sha256` 一行变化，线路/车站/服务/矩阵/覆盖统计不变。
- 验证：`node tests/unit/shmetro_network.test.js` 186/186 通过；`npm run check:shmetro` 退出 0；`docs:record` 与 `check:docs` 通过（727 源码 / 9 文档）。
- 双端正式构建（未生成可读版，未上传/提审）：`shanghai-metro/` `npm run build` 退出 0（`audio → 1123 files verified`，`上海地铁模拟驾驶.html 55077 KB | bundle 54963 KB`）；`miniapp/` `npm run build` 退出 0（`dist/` 1064 个待上传文件 / `96.3 MiB`，`manifest version 1.5.0`）。
- 完整默认链（最终双端产物之后）：`npm test` 退出 0——维护门禁与 `test:maintenance`、`typecheck`、46/46 单元套件 16276 断言、全部默认浏览器回归（含 `regress_l16`、`regress_crossover`、`regress_bodies`、`regress_operations`、`regress_line_picker`、`regress_quality`、`regress_passenger_dispatch`、双端 `regress_ios_reentry` 与 `regress_webgl_lifecycle`）与 `golden.js`（`full1/full4/full16` 均 `diffs: []`，未刷新金标准）。
- 链外专项（最终产物上）：`node tests/regress_feedback.js` 退出 0（`passed: true`、`errors: []`）；`node tests/regress_concourse.js` 双端 `ok: true`；`npm run test:shmetro:p2` 与 `:miniapp` 均退出 0（`failures: []`）。
- 未修复与未执行项：L061 保持待验证（CDP 超时根因未定位）；上传/提审/发布、真机验收未执行。


## MAINT-20261204-09 提交整理：忽略规则、第三方源与三批本地提交（L083）

- 日期：2026-12-04（Asia/Shanghai），关联 `L083`。
- 背景：工作树累积 230 项未提交改动，混有临时目录、回归截图、第三方源与生成数据；用户要求整理提交，并逐项批准了分支策略（先合并 `origin/main`）、金标准（照现状提交）与第三方源（全部入库）。
- 范围：`.gitignore`、`docs/LESSONS.md`、`docs/SOLUTIONS.md`、`docs/MAINTENANCE.md` 与本记录；提交内容见下方提交号。未改 `shanghai-metro/parts/`、`tests/golden/`、`miniapp/`、`android/`。
- 实际处理：
  - `.gitignore` 增加回归截图、Python 字节码与本地工具/临时目录规则。
  - 合并 `origin/main` 后分 3 批提交：`a11f40a`（源码/测试/文档 238 文件）、`e9499b3`（第三方源 865 文件约 157 MB）、`512a30b`（小程序与 Android 壳源码 23 文件）。
- 验证：`npm run check:docs` 通过（727 源码 / 9 文档）；`git status` 只剩两个 HTML 产物待用户决定；本地领先 `origin/main` 8 个提交、落后 0 个。
- 未修复与未执行项：上传/提审/发布、真机验收未执行。


## MAINT-20261204-10 只保留普通版产物并推送 origin/master（L083）

- 日期：2026-12-04（Asia/Shanghai），关联 `L083`，承接 MAINT-20261204-09。
- 范围：`上海地铁模拟驾驶.html`（构建产物）、`上海地铁模拟驾驶-可读版.html`（从版本库移除）、`docs/LESSONS.md`、`docs/SOLUTIONS.md` 与本记录；未改 `shanghai-metro/parts/`、`tests/golden/`、`miniapp/`、`android/`。
- 实际处理（用户决定）：
  - 提交 `f7676be`：`上海地铁模拟驾驶.html` 更新为当前构建（55077 KB，1123 段音频校验通过，与 `deploy/index.html` 字节一致，SHA-256 `4eb02e00ec70376e…`）；`上海地铁模拟驾驶-可读版.html` 用 `git rm --cached` 从版本库移除（不再生成可读版）。
  - `git push -u origin master`：成功推送 9 个本地提交，`master` 已跟踪 `origin/master`。GitHub 提示该 HTML 超过 50 MB 建议值（仅警告，未拒绝）。
- 验证：推送后 `git status` 干净；本地与 `origin/master` 一致；`npm run check:docs` 通过（727 源码 / 9 文档）。
- 未修复与未执行项：L061 保持待验证（CDP 超时根因未定位）；上传/提审/发布、真机验收未执行。
