# 测试索引

更新：2026-11-30。所有命令均从 `shanghai-metro/` 执行。测试使用根目录普通版 HTML；源码修改后先构建，避免验证旧产物。

## 9号线到站时机回归（L066，2026-12-01）

- `npm run test:pa-timing`：47项纯时机/真实驾驶及乘客状态机单测，再验证已正式构建的普通版与小程序dist；包含正反向、160米静止/慢行/高速不误报、近站降速重算、终点站、旧缓存、越站、停稳补报与单次播报，以及9号线原声实际加载。小程序只在HTTP响应内存剥离门禁，使用移动视口及严苛CSP，不改产物。
- 新测试进入默认单元运行器及`npm test`。生成物更改前先完成双端构建；报告放受忽略的`shots/ignored/pa-timing-20261201/`。浏览器虚拟时间0步定位状态机边界，原乘客调度回归另以公共时钟覆盖真实连续运行。

## 自动检查

| 命令 | 用途 |
|---|---|
| `npm run test:unit` | 纯逻辑与实际物理组合单测（含CBTC高速预告、临时限速时间边界、严格零干预、维护机制、客流/隧道净空及16A02载荷兼容策略） |
| `npm run check:assets` | 原Blender来源、二进制哈希、坐标和预算，以及SHMETRO来源/材质/再生成一致性 |
| `npm run check:shmetro` | P0全网/服务方向基线与P1转换输出/来源哈希/材质/UV/绕序/预算检查 |
| `npm run assets:shmetro` | 从已归档原字节确定性再生P1/P2/P3/P4资源（含半高左右源）、mount与铺面元数据；不依赖下载目录 |
| `npm run baseline:shmetro` | 显式采集修改前包体及固定场景软件渲染性能基线；默认测试不刷新此基线 |
| `npm run test:shmetro` | P0全532配置与实际服务矩阵、P1代表资源/懒解码/10轮缓存与回退；不等于P2—P5逐站实装 |
| `npm run test:shmetro:miniapp` | 最新实际dist移动分支的独立P1资源库/缓存/回退及分阶段GL错误累计；仅内存剥gate并校验文件哈希不变 |
| `npm run test:shmetro:p2` | 从真实覆盖矩阵选择服务集合，建造全532分线站景并检查P2标牌/墙地/TVM、逐锚点购票、代表方向/站型及生命周期；源码修改后先正式构建 |
| `npm run test:shmetro:p2:miniapp` | 最新实际dist移动分支复用P2契约及触屏检查；HTTP响应内存剥gate，产物哈希不得变化，非真实Heybox宿主 |
| `node tests/regress_shmetro_p2.js --plan-only` | 只校验532配置的服务覆盖计划；26服务用例与7模板，不将计划通过记为实际站景通过 |
| `node tests/unit/shmetro_station.test.js` | P2配置、TVM原顶点/朝向/包络、完整仿射面、资源释放及连续米制UV；原生步行出生与楼层契约、无楼扶梯/近墙/隔断/入口封堵负例；P4半高左右源/拟合/动态闭锁，以及实际玩家授权+AI门控的侧别隔离、同目标区间同轨前车、未来PSD不接收玩家关门动画、旧站释放和定向销毁；稳定开度零矩阵写入/版本不增与锁、损坏批、NaN、异步纹理失败及恢复反例 |
| `node tests/unit/shmetro_psd_full.test.js` | P4真实RoutePath.def的普通/快车/反向/AI身份与served/空停站计划、metadata及实际runin服务停站副本、身份/计划引用与原地变更缓存和同态零重绘；真实raw端帽两主体角点经实际placement的两方向/首尾外向约束；合成布局/端部双层开度/door-air变体、四种环线箭头下红标站、原序站表/中英实时文本、真实RMG Canvas透明400px/1536限宽、左右内外朝向、固定灯矩阵切换、pending图像卸载取消、真实sphere包络闭/中/开全顶点覆盖、稳态零写入；不宣称外部字体/灯/源图未适配 |
| `npm run test:shmetro:p3` | 全532配置/真实站景P3设施适用与跳过原因、源几何/三维轨区/碰撞、宽通道与楼扶梯换乘路径；原样复用P2全部逐TVM与真实输入断言，含三代闸机/十轮释放/回退/实测绘制预算 |
| `npm run test:shmetro:p3:miniapp` | 最新实际dist的同一P3全网专项，844×390/DPR2及真实触屏输入；内存剥gate，严格GL累计与双端产物哈希不变 |
| `npm run test:shmetro:p4` | 普通版P4全532配置/选定服务实站景；full-source端/中实例、原mount/UV/sphere预算、RMG图片wait/error、实时destination/railmap/方向/内外侧、全高/半高/APM联锁、正常组必须健康assembled、10轮真实root/每批实例对象→watcher index逐个一次释放、实际moving与half右源缺失的精确分类原因/原对象恢复、legacy恢复与GL/产物保护；不等于全P5/真实GPU/授权终审 |
| `npm run test:shmetro:p4:miniapp` | 最新实际dist移动分支的同一P4门控/闭锁/回退专项；HTTP响应内存剥gate并核验产物哈希，非真实Heybox宿主 |
| `node tests/regress_shmetro_p4.js --visual-only` | 保留原20张门洞近景，新增full11实际full-source左右两侧first/middle/last门位的0/0.25/0.5/0.75/1五帧，共50张；门楣按真实headH完整取景，等待RMG images pending=0/errors=[]，记录源mount/UV/布局/恢复/GL/产物，progress图须逐张人工复核，不替代数值或全网验收 |
| `node tests/regress_shmetro_p4.js --visual-only --miniapp` | 从真实dist移动分支采集同一50张PSD近景/五帧，内存剥gate并保留文件SHA；不代表真实Heybox宿主 |
| `node tests/regress_shmetro_p3.js --plan-only` | 只验证532配置/26服务覆盖计划，三代为side-only静态开放外壳；不记为浏览器或P5全部124服务方向通过 |
| `node tests/unit/shmetro_facilities.test.js` | P3全配置、原锚点/站厅边界、3D净空、三代源顶点/matrix/朝向、全5通道（4标准0.55m+1宽道0.90m）通行与6机柜实体碰撞、缺资源/禁用/同步异步失败撤碰撞及精确释放；输出实际assert计数 |
| `node tests/unit/station_sign_text.test.js` | 全532分线双语站名、27线路标识及长方向文字保持完整并限制在原分区 |
| `npm run test:shmetro:miniapp -- --cold-runs=5` | 串行5个独立浏览器冷启动，逐轮保留失败；任一轮失败都令总验收失败 |
| `npm run test:shmetro:miniapp -- --trace-gl --cold-runs=3` | 可选逐GL调用追踪方法/参数/栈并保留sticky错误；仅诊断，不用于性能基线 |
| `npm run test:webgl` | 普通版桌面与实际miniapp移动分支分别执行23阶段GL检查：完整后期切档、A→B→A切线、缩放及实际装配/动态面/缓存释放重建；软件后端实际context不得启用原生MSAA，已接默认链 |
| `npm run test:ios-reentry` | 普通版与miniapp的iPhone UA/3× DPR专项：旧high设置、首帧后提交、探测context释放、重复点击、中断后重进、真实运营日保存恢复/推进、丢失恢复及真实错误重试；桌面SwiftShader不能替代iOS/Heybox实机 |
| `npm run test:webgl:startup -- --runs=8 --ring` | 原时序低扰动冷启动，完整保存每轮失败、原生调用计数/帧缓冲绑定；默认不查询每个GL调用状态 |
| `npm run test:operations` | AI开门/办客/警示/闭锁/扣车/跟车单测，浏览器反向追踪及显示调用预算（AI 决策按约30Hz节拍推导、车体同步次数等于可见AI数、离屏AI必须标记 `_visualDirty`；读离屏车门镜像前以 `syncVisual(true)` 补刷）、站台截图 |
| `npm run test:repairs` | 合力守恒、存档身份/能耗、资源释放、帧率、音频同步组合测试 |
| `npm run test:runtime-repairs` | 反向小交路/大站车读档、能耗结算、重复切线/后期释放及缺音频提示 |
| `npm run test:maintenance` | 文档检查器的隔离临时目录测试，不修改真实工程基线 |
| `npm run check:docs` | 源码、活跃文档、问题编号和维护基线一致性 |
| `npm test` | 文档门禁与维护机制测试后，执行 package.json 定义的完整默认回归链 |
| `npm run test:smoke` | 菜单、进入驾驶、ATO 停站主链路 |
| `npm run test:ato` | 实际120Hz车链子步采样：六站停车、两秒内无P/B/P/B振荡、牵引上限与零ATP/EB介入；已接入默认测试链 |
| `npm run test:quality` | 真实磁浮运营日终到结算、站台乘客不打断及CF零ATP/EB；兼顾乘降门控、故障记账与显示品质 |
| `npm run test:l3` | 3 号线材质/LOD/异常法线、上车/接管补光与缓存保护、三视角/DRS、两侧车头及玩家/轻量 AI 进站 18 个位姿样本的源 HDR/Bloom 非有限像素与合成图（非连续物理推进）、侧墙标牌射线及近墙俯仰截图 |
| `npm run test:l16` | 16A02原模型/UV/门叶、原LCD绘图与字体、54段采样、可见客流与物理载荷隔离及真实游戏正反向/大站车/内饰/缓存生命周期专项（L053）；先构建普通版 |
| `npm run test:l16:miniapp` | 先构建miniapp，再以844×390/DPR2移动分支验证实际dist的16A02原atlas/LCD/车头侧面及车内动态电显/塞拉门/真实Vorbis与暂停；仅HTTP响应剥离门禁，校验发布HTML哈希不变，非真实宿主实机验收 |
| `npm run test:modules` | 驾驶、车门、步行、考试、环线、16 号线等模块 |
| `npm run test:crossover` | 渡线、折返与车体横向位置 |
| `npm run test:bodies` | 玩家列车车钩与停车收敛 |
| `npm run test:pa` | 原声报站、大小交路与方向 |
| `npm run test:golden` | 1、4、16 号线数值金标准比较 |

## 21线路、二级交路与运营时间（L061）

- npm run assets:operations：从参考源与service-rules生成纯数值13_operations；--check校验源SHA与数值再生。图片不进入游戏，也没有图片界面或外部Python依赖。
- tests/unit/line_picker.test.js：21入口/39基础ID、21线最高时速、5号线主线/双向14时分、11号线标准及花桥、方向首末班、周五跨午夜、工作日/周末与方向班距、机场15分钟运行图、16号线大站车列表及07:46终到，源数据不变。
- npm run test:line-picker：正式双构建后分别验证普通HTML和实际miniapp/dist；真实21线和39二级区段选择、父线站名检索、弹窗/横向溢出、5号线反向实建15站/时间窗口、机场实际900秒车次、大站车实际班次与终到、末班后AI不始发、首班前40秒准备窗口/下一班槽前的唯一备车、不可早发或重复推进班槽，以及产物哈希不变。保留39基础ID完整性和所有原数值golden，不把菜单计数修改当成删测试。
- 默认npm test增加普通专项；miniapp通过独立专项执行，test:mobile保留完整横竖屏/触控。默认运营日历为工作日，纯函数另测周五、周末和跨午夜，未添加日期选择或改变存档日历语义。

## 按改动选择的专项回归

- 乘客/接管：`npm run test:passenger-pis`覆盖下车即排车、站台PIS倒计时递减/到站/无车提示；`npm run test:passenger`、`npm run test:ride`覆盖接管与乘车流程（夹具固定 6 号线通用车壳并断言 `_rtmProfile` 为空；RTM 原车壳可视座位缺口见 L081）。 `npm run test:passenger-dispatch` 检查峰平真实站距、连续两班到站、乘客 HUD 和原车正反向接管。
- 运营日/恢复：`npm run test:day`。
- 运行图/准点：`npm run test:punc`、`npm run test:timetable`、`npm run test:schedule`。
- 进路/ATS：`npm run test:routes`、`npm run test:p3`。
- 存档/交互：`npm run test:p4`、`npm run test:mobile`（手机横竖屏安全区、触屏真实命中、虚拟摇杆步行、ATS/暂停与宿主横屏桥），以及相应 `regress_*.js`。
- 其他 `regress_*.js` 是专项或历史验证入口，没有 npm 别名也不能直接判断为无用；执行前阅读它的断言和场景。

## 视觉与性能脚本

`*shot*.js`、`shot_interior.js`、`perf_cab_display.js` 用于视觉或性能诊断。保留脚本，清理其生成 PNG；截图成功不等于测试断言通过。

公共 `testenv.js` 解析项目和浏览器路径，并自动创建 `shots/`。当前已知浏览器探测优先尝试 Windows 安装路径，再尝试 `BROWSER_PATH`。Puppeteer 使用软件渲染，结果不代表目标真实显卡的帧率。

## 基线与失败处理

- `golden/*.json` 是必要预期数据，禁止当作测试输出删除。
- 只有解释并审阅行为改变后，才可执行 `npm run golden:update`；不能用它掩盖力学错误。
- 2026-11-20 最终完整默认回归通过：342项单元检查、冒烟、模块、渡线、车体、报站、修复专项、三条金标准。金标准逐项审阅后更新，复跑差异为零，数值容差仍为1e-3；详见 [维护记录](../../docs/MAINTENANCE.md) 的04条目。
- 2026-11-29 SHMETRO miniapp专项首跑仅sign_exit出现GL1282，诊断及无代码/产物变更的正式复跑通过；首次失败报告保留，路径与事实详见[本轮维护记录](../../docs/MAINTENANCE.md#maint-20261129-05-全网接入p0p1来源覆盖与公共转换管线)，不将ignored缓存文件作为构建硬链接依赖。根因未证实，不可把它标成已修复或稳定首跑全过。P0 SwiftShader每线3—4帧只作粗测，不能证明p95增长≤10%或真实设备GPU性能。
- GL专项默认保留原始后台rAF交错时序；--isolate-p1只用于显式隔离对照，不替代原时序验收。诊断按菜单/构建/原场景/资源/读回累计错误，任何阶段或任一冷启动非零都失败。MAINT-20261129-09已在旧产物8轮中重现一次1282，驱动报glBlitFramebuffer读写同一帧缓冲。仅对已知软件光栅器关闭原生MSAA作兼容规避，硬件/未知后端沿用旧配置；两端门禁同时累计真实驱动错误警告，普通ReadPixels性能提示不判失败。浏览器内部根因仍待定位，连续通过不能证明所有GL1282已根治。启动探针可显式用--context-policy=no-msaa或--context-policy=cpu-canvas做单变量对照，默认不覆盖上下文属性。
- P2站景常驻后，原P1和GL资源夹具使用独立library，冷缓存/十轮释放/动态面销毁/活动资源拒清空断言全部保留；实际P2世界的生命周期由P2专项独立验证。P2逐站覆盖不冒称P5全部124服务方向、统计充分性能和真实宿主均通过。
- MAINT-20261129-12已完成P2本地最终验收：正式双构建后，两端各532配置/实际站景、26服务代表、21类线路原生输入、10轮生命周期与两类回退通过，完整npm test及mobile/L16-miniapp追加链退出0，三golden严格diffs=[]且原SHA保留。平台寻路种子包含经真实clamp的原生enterWalk落点，不能只依赖楼扶梯，也不能以任意空地或穿障半径偏移替代合法入口。7模板代表视觉补齐并经人工读取；真实GPU/Heybox宿主、足量p95和P3—P5仍不计本轮完成。
- P3专项的配置候选和实际站景证据分开统计：真实站厅可放置才装配，天桥/亭/无厅保留并列明确原因。默认2020侧体是项目美术规则，不按线路年份推断；三代均为原侧柜静态开放，无新增扣费/检票/安检玩法，监视器采用空白项目屏幕。站厅在轨道上方允许X/Z重合，按完整三维保护盒核零侵入。原P2步距、半径、原生出生点和断言不放宽，新增宽道/楼扶梯/换乘探针消费真实clamp。十轮重建不清缓存，私有资源恰一次释放；分类禁用及缺资源保留真实旧开放柜体，附属回退恢复无设备/无碰撞。预算只用相同整站、机位、灯光及画质的renderer.info实测≤8 calls，不更新P0基线、不声称足量p95或真实宿主通过。短单测或--plan-only通过不等于两端532浏览器验收完成，最终结果由当轮报告和维护记录确认。
- P3侧式/双岛换乘探针保留中线并采用原StationCrowd的xOff±0.86m双通道避开既有中线立柱；仍要求原P2网格起点可达、≤0.05m逐段真实clamp、原碰撞半径与≤0.02m偏移、终点原nearDoor匹配。永久单测执行当前探针与源NPC通道规则，验证中线遇柱为红、双道为绿、单侧封堵走另一侧、全廊封堵及P2入口不可达均为红；不以直线中线失败误判全站不可达，不修改旧导航或设备锚点。
- 默认完整回归遇错中断；不能把前面的通过项目描述为全量通过。需要时单独运行中断后未执行的案例。
- 每次验证记录命令、结果、是否使用新构建、已知失败和未执行项，写入 [维护记录](../../docs/MAINTENANCE.md)。

### 2026-11-30 P4本地最终验收（MAINT-10/11）

普通版与实际miniapp dist已各通过26服务/532站、24真实全高源审计、3联锁/1双岛、10轮逐实例释放/平台和3回退恢复；同源50+50门图已有完整逐图审查，本轮核对文件/报告SHA并抽查。完整默认35/35业务套、维护15项、两端23阶段WebGL及三golden diffs=[]通过，test:mobile和正式L16 miniapp追加通过，正式双构建SHA与受测HTML/dist完整树一致。

L16 miniapp追加首跑的互斥失败保留：原夹具固定600ms墙钟不能保证WebAudio自动化走过600ms音频时间。tests/regress_l16_miniapp.js现用AudioContext.currentTime验收，解码循环与5400ms总墙钟预算、.001增益阈值保持；返回settled时钟证据，时钟停滞明确失败。真实暂停900ms的旧红/新绿及恒.05增益故障仍拒绝均已实际验证，业务音频和P4产物未改。

该结果是P4本地范围：半高block源/APM原门体、原端帽极外缘小字局部覆盖和字体/实时文字适配均保留；P5全部124服务方向、真实GPU/Heybox、p95和公开授权仍待后续。永久测试源码与生成器进入交付，shots/ignored中的截图/日志/故障探针不进入源码提交。

## 11号线新版原声回归（L059）

- `node tests/unit/pa.test.js`：全清单1123条存在性，11线40站86段SHA/方向/终点/各交路正反向覆盖；同时执行`python tests/unit/pa_import.test.py`的11项隔离导入回归（需Python3，不需要原始素材或ffmpeg）。
- `node tests/regress_pa_l11.js`：普通版正式构建后验证86段通过AudioManager选中并实际加载/播放、时长匹配、零TTS。
- `node tests/regress_pa_l11.js --miniapp`：小程序正式构建后，以移动视口和严苛CSP逐段验证86段Opus/Base91短路径播放，另对康恒路next和三林小交路终点arr强制原生解码失败验证纯JS Opus；HTTP响应临时剥离宿主门禁且校验产物哈希不变。这是桌面浏览器移动模拟，不是真实Heybox或手机听音。
- 更新原声使用`python scripts/build_pa_manifest.py --import-line 11 <人声分离目录>`，随后重走两端正式构建；不手改产物、不删除旧原声、不生成可读版。回执可用`--apply-overrides`校验并重放。

## MTC2 地面轨枕与扣件（L060）

- `npm run assets:mtc-track`：仅用归档原字节再生；普通版和小程序同步入口均执行源 SHA / 生成字节校验。
- `node tests/unit/mtc_track.test.js`：源复现/重复单元负例、旋转/镜像 UV、预算/包络、真实 buildTrack 主线超高/侧线、地面以外排除、动态质量、5 轮逐资源释放。
- `node tests/regress_mtc_track.js [--miniapp]`：正式产物的近远/即时质量、曲线和坡度、主线/侧线姿态、重复切线释放/内存平台期、实渲染/截图；小程序仅在测试 HTTP 响应剥离宿主 gate，不改正式产物。
- `npm run test:mtc-track`：以上单测及两端专项。截图需要人工复核；软件帧时间/对象计数不代替真实设备帧率/显存。

## 无损性能回归（L063）

- `npm run test:train-performance`：10项实际Train单测、正式普通HTML与真实miniapp/dist的1/3/11/16号线及重复切线回归。稳态普通门须零实例写入，自建门按原逻辑逐次分发；核对渲染后的子对象矩阵、双端GL与产物哈希。修改源码后先正常完成两端构建。
- `node tests/regress_train_performance.js --capture <路径>`：在改动前正式产物上显式采集固定种子证据；修改后运行`node tests/regress_train_performance.js --compare <路径>`，移动产物两次命令均追加`--miniapp`。精确比较门矩阵、画质/像素、绘制/几何/纹理、车厢位姿及模拟状态，报告保存100个CPU样本的median/p95和截图；无golden刷新。CPU调用分位数不代表真实手机GPU或最终FPS。

## RTM上海列车v1.51（L064）

npm run test:rtm执行10项单元与普通/miniapp实际产物回归。覆盖7车型、92网格法线/索引、7原PNG、差分编码+DEFLATE边界、实际Train门setter双侧/镜像尾车、AI幂等/同VM共享释放；逻辑人数与真实旧构建器逐车型/客流对照。浏览器覆盖1/2/4/7/9/12/13及返回1，保存司机室/外观，检查门动画质量不变、AI补全、切线资源不误释放，最后确认3/16原模型与GL零错误。报告在shots/ignored/rtm-{ordinary,miniapp}；移动视口仿真不是实机验收。

## 醉白池报站重切（L067）

- npm run test:pa-zuibaichi运行PA单元及tests/regress_pa_zuibaichi.js的普通/miniapp两端正式产物验证：下一站与到站分别选中校正录音、完整播放时长、零TTS、移动原生Opus与两段纯JS回退；不写回宿主门禁或生成产物。
- tests/unit/pa_import.test.py校验站级覆盖不删除其他站、全CSV再生、非法scope、源SHA错误、重叠/间隙/非有限区间/路径越界和第二段解码失败；pa.test.js核对醉白池区间、实际成品SHA、事件和门侧。两者均由现有默认单元链执行，不要求安装Whisper。
- tests/regress_pa_zuibaichi.js和--miniapp已纳入npm test；先通过miniapp既有sync与普通build2构建再运行。音频语义原证据与本地ASR记录留在忽略shots目录，自动回归不声称代替真机听音。

## Android独立包（L069）

在shanghai-metro/运行npm run build:android，包含普通/miniapp原sync双构建并输出已签名APK；npm run test:android执行host单元、真实LocalAssets.java的JVM替身与正式APK资产浏览器回归。首次先构建再跑浏览器。单独运行node tests/unit/android_host.test.js、node tests/android_native.js无需APK。

浏览器回归不修改正式产物，覆盖触控实建线、原Ogg播放、后台暂停/清键/恢复、存档连续性；JVM覆盖HTTPS域和路径、Range/HEAD/错误范围与MIME。证据在shots/ignored/android-20261201/，不等于Android真机安装或性能验收。

## Android音频与移动DRS（L070）

npm run test:android还包括android_audio.test.js真实AudioEngine/core13组，覆盖字节读取、解码忙态、超时取消、暂停继续、token隔离、PCM缓存上限以及APK的DRS最后短步/自动降档、普通/小程序原DRS和JS音频解码行为不变。host现12组，JVM继续执行真实LocalAssets。

正式APK浏览器测试使用/assets/index.html与同源相对路径、实际CSP，禁止Ogg/MP3直接media请求并验证五线六段解码PCM与时长，再强制原生Opus解码失败验证包内opus-dec.js实解码播放。包含像素预算/后期策略和设置保护、实触控驾驶、真实按键释放、前后台暂停和存档恢复后公共物理帧；证据在shots/ignored/android-audio-fix-20261201/。桌面仿真不替代真实Android/WebView或设备FPS/温升验收。


## 全站型站厅与垂直交通回归（L072）

- `node tests/unit/concourse.test.js`：验证全站型站厅 layout、斜坡连续步进、闸机检票（拒止/单程票进站/同站免费退闸/异站出闸结算）与 `44_crowd.js` 仿真时钟累加；已纳入默认单元测试集。
- `node tests/regress_concourse.js [--miniapp]`：分别针对普通版与 `miniapp/dist` 验证 1 号线与 11 号线多类地下/高架/下沉站型、真实扶梯爬升与闸机核销闭环，并输出多视角校验截图至 `shots/ignored/concourse-verify/`。
