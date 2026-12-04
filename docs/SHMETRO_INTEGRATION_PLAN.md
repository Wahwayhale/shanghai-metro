# 上海地铁全网车站 MTR 资源接入计划

更新：2026-11-30。当前状态以MAINT-20261130-10/11为准：P0/P1/P2/P3/P4本地验收已完成。P4完整全高源动态门、端/中部、runin/destination/railmap、Java六面UV、普通/快车身份及侧别端帽已实现并验证；两端各26服务/532站、10轮释放/3回退、实时联锁与双岛所有权通过，同源两端50+50门图已有逐图审查，完整默认/移动追加与正式双构建完成。L16小程序追加首败保留，按真实音频时钟修正测试夹具后通过，未改变业务音频、P4门体或阈值。半高使用独立左右block源，APM保留原门体；原端帽极外缘小字局部遮盖及字体/实时文字适配显式保留。P5全部124服务方向、真实GPU/Heybox宿主、足量p95和公开授权仍未完成；原报告、金标准与历史失败均保留。

## 1. 目标与覆盖口径

将用户提供的车站装饰资源接到全部现有上海线路车站：共享转换与装配管线、按线路及站型选择外观、站点保留差异。基础设施布局、导航、票务和运营继续使用项目现有契约。

2026-11-29从当前源码只读计算的基线：

- 21类线路：1—18号线、浦江线（41）、市域机场线（51）、磁浮线（CF）。
- 27份运行时线路记录、39个交路；同一线路的核心区段与全线记录不是不同实体线路。
- 416个去重站名、532个“线路—车站”组合，均计入覆盖。416是当前项目数据口径，不等同于现实运营车站统计；同名换乘站按分线站型分别适配。
- 532组合来自每份线路的stations与交路专有stations的并集，不能只遍历主线数组。执行时重新生成清单；服务变体与正反向是在该清单上增加的运行时验收维度。
- 3/4号线共线段保留双线服务身份；渲染使用当前站台/服务数据，缓存不得把动态方向或两条线的内容混为一张图。
- 新增线路、延伸和车站自动进入通用规则与覆盖检查，不手工维护一个永不更新的白名单。

| 线路 | 当前分线站名数 | 必须包含的交路入口 |
|---|---:|---|
| 1号线 | 28 | full1、l1c |
| 2号线 | 31 | full2、l2e |
| 3号线 | 29 | full3、l3n、l34共线段 |
| 4号线 | 26 | full4、l4e、l4full，内外环 |
| 5号线 | 19 | full5、br5 |
| 6号线 | 28 | full6 |
| 7号线 | 33 | full7、br7 |
| 8号线 | 30 | full8 |
| 9号线 | 35 | full9、br9 |
| 10号线 | 37 | full10、br10a、br10b |
| 11号线 | 40 | full11、br11、l11a、l11b |
| 12号线 | 32 | full12 |
| 13号线 | 31 | full13、br13 |
| 14号线 | 30 | full14 |
| 15号线 | 30 | full15 |
| 16号线 | 13 | full16、l16s、l16e，普通/大站车 |
| 17号线 | 14 | full17 |
| 18号线 | 31 | full18、br18 |
| 浦江线 | 6 | full41 |
| 市域机场线 | 7 | full51 |
| 磁浮线 | 2 | fullCF |
| 合计 | 532 | 39个交路 |

## 2. 已核实资源与采用边界

来源：MTR-Shanghai-Metro-fabric-1.19.4-1.0.0.jar；SHA-256为eef0f91aff78b11100106a0d73692d1b0a175d75f43b6497ebdab11b86152915。JAR本体15,033,233字节；含713个实际文件与34个目录条目，文件解压载荷共22,517,189字节。目录条目不计资源文件；前期ZIP CRC未发现损坏，373份JSON均可解析。

- 141份方块模型JSON、108份物品模型JSON、117份blockstates；14份Blockbench模型、206张资源贴图，另有模组图标。
- 三代闸机：2000/2010/2020进出站样式，侧体与开闭静态模型。没有可直接搬入的完整Web开闭状态机。
- 售票机：1/2/3/4/9号线样式；另有加值机与标牌。原包物品图标用于资源选择预览，游戏内使用对应实际模型/面贴图，不能用小图标冒充三维模型。
- 站台：全高屏蔽门、1/3号线电动栏杆、门控器、确认灯、司机位监视器等。
- 通用设施：安检机与指引、AED/紧停提示、导向图案、站名牌、墙地砖、吊顶、照明外壳等。
- 不包含列车模型、报站/牵引音效，也没有可用的扶梯整机模型。扶梯仅替换适用的乘梯提示牌，结构、扶手和导航沿用当前项目。
- 原线路图和监视器图像是素材或渲染输入，不作为实时线路数据、实时视频或已实现的功能。
- Java/Fabric类只作行为参考，浏览器运行时不加载JVM，也不执行JAR。

### 权限与缺失依赖

原模组license为Not Common，未提供独立许可证；53份模型含All Right Reserved声明。为每项资源记录作者、来源、许可状态和拟使用范围；公开随项目分发原模型/贴图前须确认对应授权。许可未明确的Arial/黑体不随新资源集打包，优先沿用项目既有字体。权限工作不阻塞清单、转换设计、规则和测试框架等独立准备。

若干模型引用包外的mtr:block/metal、black、blue、transparent、psd_top等材质；另有5份静态模型共124处字面#missing引用。转换时区分“继承后可解析”“需要外部来源”“确实缺失”，逐项给出修复或项目自有材质映射，禁止用缺图占位符当作验收通过。

## 3. 统一接入方式

### 3.1 独立来源、转换和运行时

以下为P0/P1及后续阶段的文件职责；已创建与实际验收状态见第9节及维护记录：

| 位置 | 职责与交付要求 |
|---|---|
| shanghai-metro/assets/shmetro-source/ | 采用资源的原始字节及来源/授权/逐文件SHA-256清单；源JAR在下载目录保持只读，不直接作为运行资源发布 |
| shanghai-metro/scripts/convert-shmetro.js | 解析block JSON继承、命名空间、贴图别名、blockstates、分组旋转、面UV与box UV；离线生成，不写死个人路径 |
| shanghai-metro/scripts/shmetro-assets.js | 来源、解析、材质完整性、坐标、面绕序、预算及再生成一致性检查，接入标准资产检查 |
| shanghai-metro/parts/33_shmetro_data.js | 生成的几何、UV、材质和所需内联贴图数据；不手改 |
| shanghai-metro/parts/34_shmetro_assets.js | 共享几何/材质/纹理缓存、实例化装配、动态面与释放接口 |
| shanghai-metro/parts/35_shmetro_profiles.js | 全网默认、线路风格、站型规则与少量站点覆盖配置 |
| shanghai-metro/tests/unit/shmetro_assets.test.js | 转换与选择规则、缺资源、同名换乘、共线身份及契约测试 |
| shanghai-metro/tests/regress_shmetro_network.js | 按稳定交路ID遍历全网、生成覆盖报告并执行场景断言 |
| shanghai-metro/tests/regress_shmetro_miniapp.js | 小程序实际dist上的资源、触屏交互、缓存及样本站型回归 |

现有[32_stationkit.js](../shanghai-metro/parts/32_stationkit.js)只装配positions/normals；新贴图资产独立接入，不把原有Blender构件校验改成空壳。若借助Blender优化，保留工程源、生成器、导出结果及哈希。分片编号在使用前再次检查排序、共享顶层名称和build2的作用域导出；小程序sync同步桥接所需符号。

### 3.2 资源选择规则

统一入口拟为resolveStationAssets({line, station, templateId, platformSide, service})。选择优先级：站点明确配置 → 线路与站型规则 → 全网通用默认。

- 基础身份使用稳定lineNo/线路ID与站名；区分换乘分线与3/4共线服务。交路和方向作为动态内容/运行实例维度，不为同站重复复制静态资源。
- 输出标识、TVM、闸机、安检、墙地面和PSD外观配置，附sourceAssetId、适用条件、回退原因；每项明确标记已导入、适配使用或保留现有部件。
- 所有站都走选择入口；只在现有站厅/端头布局允许的位置放设备。不能为了“覆盖”把安检机和闸机塞进站台通道。
- 同款几何/贴图跨站共享；站名、终点、下一站、换乘线色、ETA继续由项目当前数据绘制。
- 新资产按需解码，离线打包沿用当前构建；低画质简化装饰细节，保留可读标识、门位和全部可交互设施。

### 3.3 线路风格分配原则

| 线路组 | 计划采用方式 |
|---|---|
| 1、2、3、4、9号线 | 优先使用原包对应售票机风格；3/4共线保持服务信息区分；1/3号线电动栏杆仅匹配实际半高门站型 |
| 5—8、10—18号线 | 使用通用上海导向、设施与已选售票机外壳；具体机型作为项目美术配置，不能宣称逐站实测还原 |
| 浦江线 | 适配APM车宽、门宽、短编组与全封闭站型；门位依现有APM参数 |
| 市域机场线 | 保留机场线文字、宽体限界和CRH3A三门几何；通用上海设施作外观补充 |
| 磁浮线 | 保留磁浮品牌和服务内容、宽体车型及专有门位；只采用兼容的通用设施和材质 |

闸机年代不能只按线路开通年硬套整条线。未核实的车站采用明确的通用美术配置；三代外观先作为配置项，现场依据明确后再写站点覆盖。

## 4. 分阶段执行与每阶段退出条件

| 阶段 | 执行内容 | 退出条件 |
|---|---|---|
| P0 来源与覆盖基线 | 建532组合及39交路/服务变体矩阵；列授权和依赖清单；记录当前包体、绘制调用与缓存基线 | 清单无漏站/漏支线，每项资源有状态，原文件哈希可追溯 |
| P1 公共转换管线 | 处理静态JSON、bbmodel、继承/别名/UV/旋转/材质；独立缓存、按需装配、旧外观回退 | 代表资源与原包对照通过；无缺材质；重复生成内容哈希一致；原station-kit检查继续通过 |
| P2 标牌、材质与售票机 | 用统一规则接所有站；保留动态站名/线图和既有购票弹窗，加入适用的外壳与墙地面 | 532组合均得到有效配置；所有TVM入口可达，贴图清晰、方向与站名正确 |
| P3 闸机、安检及附属设施 | 按站厅边界装配三代闸机、安检、监视器外壳和AED等；新设备登记碰撞 | 既有乘客/玩家路径可达、零轨行区侵入；新闸机若提供动画，开闭与通行一致且不改变既有票务扣费时点 |
| P4 PSD及半高门 | 门框/玻璃/灯具对接现有门控器，分别处理全高、半高、APM、磁浮、宽体和双岛 | 全部适用门位开关无遮挡、左右与内外侧正确、闭锁仍归零、门位/停车标/客流契约通过 |
| P5 全网回归与双端交付 | 逐交路/变体/方向/全站自动验收；站型视觉终审、性能/释放检查、正式双构建 | 覆盖矩阵完整；相关及默认回归通过；普通版与miniapp同源，文档基线同步 |

每阶段先用代表站排除转换问题，再运行全网检查后推广到该阶段全部适用站；样本站通过不等于全网完成。P2、P3、P4可分别交付可回退的完整批次。

## 5. 站型样板与差异保留

[stationTemplateOf](../shanghai-metro/parts/42_stations.js#L835)目前有七类模板，测试应覆盖实际存在的组合，不凭空凑满笛卡尔积。

| 模板/特殊情况 | 必须检查 |
|---|---|
| 地下深埋拱站 | 悬挂标牌净高、站名/PIS不互挡、拱下设施边界 |
| 地下浅埋柱廊 | 岛/侧站台两侧布置、立柱/盲道与设备避让 |
| 地面桁架站 | 站端世界声屏障排除区、8节长站台首尾无遮挡 |
| 高架雨棚站 | 半高/全高门分流、站厅天桥与雨棚下的标牌/设备 |
| 下沉露天站 | 上海赛车场：露天中央、侧向雨棚、天桥锚点与半高门保留 |
| 双岛四线越行站 | 罗山路等：内外四排PSD、不同开门侧与越行净空 |
| 磁浮/APM封闭舱 | 浦江/APM与磁浮各自验证车宽、门宽及两门编组 |
| 换乘/共线/终点 | 世纪大道等换乘站、3/4共线、长站名、反向终点、支线专有站 |
| 外部专有车型 | L3四门、L11/SH15五门、L16三门、CRH3A宽体三门，整列头中尾门洞与站端均检查 |

全部适用站型至少保留正反向视角、门开/门关、站台中段/首尾、站厅/垂直交通的截图；代表站以当次程序生成清单为准。

## 6. 必须保留的业务与几何契约

- 门位仍由doorOffsetsOf(line)、spec.carLen/pitch/cars、route.platHalf计算；PSDGroup.setOpen(t)、psdFor(lat)和门闭锁语义不变。新门叶必须消费同一组openings，不使用Minecraft方块固定间距覆盖站台。
- 半高门保留现有1.48m总高和门洞上方敞空；普通全高门保留现有2.00m净高及对应门楣适配。宽体、APM与双岛按现有配置派生，不机械缩放列车。
- 保留stopZ、停车标、站台包络与正线限界，以及nav.areas/escalators/lift/tvms/solids、obstacles、crowd与换乘通道。视觉件替换必须同步实体碰撞包络；不移动导航锚点来迁就模型。
- TVM沿用现有位置与openFareModal入口；不改票价、扣费、检票位置或旧存档语义。闸机刷卡通行与新的安检玩法不作为全站美术接入的隐含需求。
- PIS继续消费当前AI/运行服务的方向、ETA、提示与时钟；不得把原包静态线路图、监视器图像当实时状态。
- 客流数量、列车质量、能耗、ATP/ATO、运行时分与1/4/16数值金标准不因美术变更改变；特别延续L053的可见样本与物理载荷分离。

## 7. 资源预算、性能与回退

- 原有station-kit的每件≤1600三角、既有库预算与Blender来源门禁继续有效；新资源另列明确预算并检查，不能直接扩容后宣布性能通过。
- 已扫描安检机按原面定义约2208三角，2020闸机开闭模型各450方块：先统计实际可见面、实例数量与材质批次，再去隐藏面/分级细节；原始资源保持不变，派生版本单独记录。
- 不逐部件增加独立PointLight；复用材质、合并同材质/实例化。静态贴图共享，动态文字Canvas只在内容变化或既有节流点更新。
- 在同一浏览器、分辨率、画质、固定镜头和种子下记录前后drawCalls、三角、几何/纹理对象数、构建时长、JS堆和帧时间。renderer.info.memory是对象数，不冒充显存字节。
- 性能先建立P0实测基线；试点目标为同场景p95帧时间增长≤10%、站景绘制调用增加≤8。P0已记录SwiftShader六代表线路的包体/绘制调用/三角/对象数/构建/堆/帧样本，但每线只有3—4个rAF样本，小样p95不能作为稳定增长率验收。目标仍属后续试点门槛；设备GPU、足量帧统计和真实宿主单列未验收。
- 重复进入、切线、换乘、换画质至少10轮：共享缓存进入平台期，站景专有纹理/Canvas随销毁释放，无监听器和活动动画累积。
- 可按资源类别或站点配置关闭新外观并回退现有实现；回退不改变交路、票务、门控、乘降与存档。原样保留暂不适配的专有门型必须列入coverage状态及原因，不伪报完整原模组移植。

## 8. 验收与命令

### 全网自动验收

- 从运行时LINES、ROUTES及服务变体枚举交路ID和有效方向；按需创建/销毁各站场景，不一次把416站装进内存。
- 至少覆盖532个线路—车站配置；运行矩阵再覆盖39交路的有效正反方向、环线和服务变体。JSON报告列出expected、visited、passed、fallback、skipped及每条失败原因，未覆盖不计通过。
- 检查源资源存在、贴图解析、有限坐标/法线/UV、包围盒、标牌文字与方向；门开后的可见通道与NPC/玩家/TVM/上下楼/换乘可达。
- 现有[regress_network.js](../shanghai-metro/tests/regress_network.js)只做少量抽样，不能直接作为全网通过证据；新增检查按稳定交路ID驱动，不依赖菜单顺序。
- 每个资源类别在配置层有全网默认或明确适用条件；覆盖表示所有站执行规则，不能解释为每站都强行放同一台设备。

### 实施阶段的执行顺序

P0/P1新增check:shmetro、test:shmetro、test:shmetro:miniapp、assets:shmetro及baseline:shmetro入口；当前浏览器检查验证P0覆盖配置与P1样本管线，不等同于P2—P5全站实装验收。

1. 运行资产再生成一致性检查、check:assets、check:shmetro、相应单元与typecheck。
2. 更新LESSONS/SOLUTIONS同编号与唯一维护记录；执行npm run docs:record -- --entry <当轮ID>及npm run check:docs。
3. 在shanghai-metro执行npm run build，在miniapp执行npm run build（含既有sync）。仅普通版构建不等于双端完成；不生成可读版。
4. 用最新产物执行全网检查、test:modules、test:operations、test:passenger-pis、test:mobile、L3/L16相关专项与小程序资源回归，再运行npm test。1/4/16金标准必须diffs=[]，不刷新golden或放宽容差。
5. 回填实际结果、失败与未执行项，再次docs:record/check:docs。实际宿主设备验收、上传与部署为独立事项，未执行不得写成已完成。

## 9. 本轮交付与后续起点

P0/P1基础实现及本地双端构建/回归已完成：从当前LINES/ROUTES与真实服务规则生成532线路—站点、39交路及有效变体/方向矩阵；建立原始字节、许可与依赖清单、公共转换校验、独立缓存、实例化装配、动态面和旧外观回退。实际命令和通过/失败证据回填[维护记录](MAINTENANCE.md#maint-20261129-05-全网接入p0p1来源覆盖与公共转换管线)。

P1独立装配接口保持原默认；P2标识/TVM/墙地配置已接入实际站景并完成本地验收。两端均实际通过532组合、26服务代表、逐TVM购票与21类线路原生输入，10轮释放和两类回退通过；完整默认链及追加移动/L16小程序回归退出0，三金标准未变，最终证据见MAINT-20261129-12。P3设施、P4门体、P5全部124服务方向/性能/真实宿主的完整验收仍未完成；本轮七模板代表图复核不能替代P5。

### P0/P1已冻结的实际范围

- P0：21类/27线路记录/39交路/416去重站名/532分线组合；63真实服务变体、124有效服务方向记录、7模板/56实际站型，无未代表组合。不可逆的环线/停站方案按实际服务规则记录原因，不虚造方向。
- 来源：713实际文件完整账本、710原字节保留、3未明许可字体排除；原JAR只读，作者TKP30/DF11Z-003A/MMCJelly、原license字段Not Common，publishable=false。默认从raw再生，不依赖下载目录或JVM。
- P1：真实block/BB代表6件，1962三角/18材质批/10原贴图/107484PNG字节；512个数学零面积源面有逐面诊断，未删可见面凑预算。原始文件、manifest、转换器、validator和完整生成输出均有SHA与再生门禁。
- 继承/命名空间/别名/循环拒绝、显式blockstate选择、face/box UV与旋转、BB嵌套分组旋转已测试；uvlock=true、element rotation.rescale及非cube BB mesh明确排除。源模型/材质不齐时按原因排除，不能用物品图标或通用灰片冒充设备。
- 兼容ID以sourcePaths为准：sign_exit当前是railway_sign_end_zero静态构件；psd_glass_railmap是psd_glass_top_single_1静态top源，并非已实现的出口文字/动态线路图或完整PSD。动态内容仍由项目当前系统负责，后续阶段另行适配。
- 冻结验证：完整单测30/30套、1326可计数断言；原station-kit、新资产来源/再生/几何/预算、全网基线和静态契约检查均通过。普通版与miniapp正式构建均退出0；SHMETRO最新普通版/小程序专项通过（miniapp首次GL1282未定位偶发失败保留，非稳定首跑全过）；默认npm test及追加移动专项也退出0；三金标准diffs=[]且原文件未改，不以此替代P5逐站验收。

### 源码与验收交付清单

- 生成与门禁：[覆盖生成器](../shanghai-metro/scripts/shmetro-network.js)、[资源转换器](../shanghai-metro/scripts/convert-shmetro.js)、[来源完整性门禁](../shanghai-metro/scripts/shmetro-assets.js)、[独立几何/纹理校验](../shanghai-metro/scripts/shmetro-validation.js)。
- 运行时：[生成数据](../shanghai-metro/parts/33_shmetro_data.js)、[共享装配与回退](../shanghai-metro/parts/34_shmetro_assets.js)、[选择规则与身份](../shanghai-metro/parts/35_shmetro_profiles.js)。
- 归档与基线：[原始资源](../shanghai-metro/assets/shmetro-source/raw/)、[来源账本](../shanghai-metro/assets/shmetro-source/source-manifest.json)、[派生回执](../shanghai-metro/assets/shmetro-source/derivation.json)、[全网基线](../shanghai-metro/assets/shmetro-source/network-baseline.json)、[修改前软件性能基线](../shanghai-metro/assets/shmetro-source/performance-baseline.json)。
- 回归：[覆盖单测](../shanghai-metro/tests/unit/shmetro_network.test.js)、[转换单测](../shanghai-metro/tests/unit/shmetro_assets.test.js)、[几何破坏负例](../shanghai-metro/tests/unit/shmetro_validation.test.js)、[运行时组合测试](../shanghai-metro/tests/unit/shmetro_runtime.test.js)、[普通版入口](../shanghai-metro/tests/regress_shmetro_network.js)、[小程序入口](../shanghai-metro/tests/regress_shmetro_miniapp.js)、[浏览器公共夹具目录](../shanghai-metro/tests/lib/)（含shmetro-browser、shmetro-p2、shmetro-p3、webgl-diagnostics）。
- 集成还包括既有build2、miniapp sync、资源释放/共享根、__sim测试桥、npm/单测入口、维护门禁与同编号文档；构建产物由既有双构建链生成，截图/报告与临时探针不作为源码交付。

### P2本轮源码与验收清单（本地最终验收完成）

- 资产：[转换器](../shanghai-metro/scripts/convert-shmetro.js)、[独立校验](../shanghai-metro/scripts/shmetro-validation.js)和生成数据/派生回执扩为13件；五款TVM、sign_shell倾斜外壳及两种真实铺面PNG，不扩原预算。
- 运行时：[P2规则](../shanghai-metro/parts/35_shmetro_profiles.js)、[站景适配](../shanghai-metro/parts/36_shmetro_station.js)、[共享资源库](../shanghai-metro/parts/34_shmetro_assets.js)、[实际车站构造](../shanghai-metro/parts/42_stations.js)、[原生步行入口](../shanghai-metro/parts/73_flow.js)、[检查接口](../shanghai-metro/parts/80_ui.js)。原锚点、门控、票务与PIS归原系统；P2记录公开实际装配与回退。
- 文字：[既有站牌绘图](../shanghai-metro/parts/30_materials.js)在原三列布局内按测量缩字号，保留完整双语站名与方向；[边界测试](../shanghai-metro/tests/unit/station_sign_text.test.js)覆盖532分线站点和27线路记录。线路图消费当前交路站表，不冒称已有当前站高亮。
- 回归：[站景单测](../shanghai-metro/tests/unit/shmetro_station.test.js)、[全网浏览器夹具](../shanghai-metro/tests/lib/shmetro-p2.js)、[双端专项入口](../shanghai-metro/tests/regress_shmetro_p2.js)；26个服务用例实际构建532站点、逐TVM入口/21线路真实输入、7模板与10轮释放，并分开记录expected/visited/passed/missing。
- 既有回归适配：[P1夹具](../shanghai-metro/tests/lib/shmetro-browser.js)、[GL生命周期](../shanghai-metro/tests/regress_webgl_lifecycle.js)、[历史冷启动探针](../shanghai-metro/tests/regress_gl_startup_probe.js)、[售票交互反馈](../shanghai-metro/tests/regress_feedback.js)、相应GL单测与默认单测注册；活动资源保护、真实GL累计和原金标准不放宽。
- 最终结果见[维护记录](MAINTENANCE.md#maint-20261129-12-p2原生步行入口修复与最终验收续作)：正式双构建、两端P2全532实际检查、P1专项和完整默认及追加回归均通过；原生步行种子修复有红绿与障碍负例，7模板视觉证据经人工复核。报告/截图留ignored，不作为干净构建依赖；未上传部署、未生成可读版、未刷新golden/容差。

### P3本轮实施与验收清单（实施中）

- 来源转换：三代原side独立侧柜使用gate_2000_side、gate_2010_side、gate_2020_side，保留原PNG、源原点与BB inflate；仅静态开放外观，没有门叶动画。现有security_machine继续使用；新增platform_monitor_shell与aed，监视器屏面显式映射为项目暗屏，不展示原静态相机图为实时画面。
- 装配入口：[P3站厅设施](../shanghai-metro/parts/37_shmetro_facilities.js)独立于P2，配置和检查通过sim.shmetro.p3公开。现有地下站厅闸机锚点不移动，新设施只在可用厅边布置并登记碰撞；空间不足的小亭/天桥/无站厅场景保留并记录理由。默认2020是项目美术规则，支持三代覆盖，不代表逐站测绘年代。
- 门禁与待验收：资产库实测18件/7364三角/38批/23贴图/1275171原PNG字节，原预算不扩大；默认全网配置、实际装配、原TVM/楼扶梯/换乘路径、宽通道、三维轨区净空、禁用/缺资源回退与十轮释放均须以最新正式普通版及miniapp产物完成验证。当前这些运行时结果尚待回填，不以转换统计替代验收。
- 专项入口：npm run test:shmetro:p3、npm run test:shmetro:p3:miniapp，完整默认单测注册设施套件；同时保留P2/P1与默认npm test和golden契约。实际执行证据统一写入MAINT-20261129-13及必要续作记录。
- 永久源码交付：[独立P3选择器](../shanghai-metro/parts/35_shmetro_profiles.js)、[布局/批量装配与碰撞](../shanghai-metro/parts/37_shmetro_facilities.js)、[实际车站接入](../shanghai-metro/parts/42_stations.js)、[检查入口](../shanghai-metro/parts/80_ui.js)；生成器/来源校验/独立几何门禁和33派生输出继续通过P0/P1同源链维护，不手改原归档。
- 永久测试交付：[P3全网夹具](../shanghai-metro/tests/lib/shmetro-p3.js)、[普通版/miniapp统一入口](../shanghai-metro/tests/regress_shmetro_p3.js)、[设施与异常路径单测](../shanghai-metro/tests/unit/shmetro_facilities.test.js)、[默认单测注册](../shanghai-metro/scripts/run-unit-tests.js)、[npm入口](../shanghai-metro/package.json)及[测试索引](../shanghai-metro/tests/README.md)。报告、截图与一次性诊断留ignored，不作为干净构建依赖。
- 首轮状态：MAINT-13正式双构建和全部532实际建造完成，普通版531组合通过；罗山路原有中线立柱使新增单中线换乘探针假报失败，未进入十轮/三代/miniapp。MAINT-14按原NPC双通道修正探针并保留实际碰撞/夹紧与封堵反例；续验最终结果仍待回填，不删除首败事实。

### P4候选与半高阶段历史记录（截至MAINT-20261129-23）

- 来源与语义：p4-v2转换器保留两个全高候选，新增erailing_glass_bottom_left/right block源及左右lower state/纹理；erailing_door.bbmodel动态渲染尚未移植；全库22资产，半高不复用全高top/bottom。psd_door_* blockstate为空，全高top四处源材质仍是显式项目映射，不冒称原包动态门完整移植。APM保留原门体并记录原因。
- 运行时：38_shmetro_psd.js复用原PSDGroup.setOpen(t)，half-single按dir选左右实例，full-split用上下候选；拟合覆盖不移动doorOffsetsOf、门洞、停车标或导航锚点。72物理步仅在既有stop/dwell占用阶段按doorEnable/速度锁玩家实际侧/股道，并只向同一门组写动画；run未来目标不被认领或写入，切组释放旧锁并在69定向销毁时清引用，其他AI平台继续由自身门控驱动，80公开配置/检查/锁定接口，原门控与票务继续负责业务状态。
- 当前验证：MAINT-17已重跑站景28/28、资产49/49、转换一致性及198文件/228字段静态契约（无tsc），MAINT-17文档门禁和正式双构建通过；新专项首轮已通过配置与首批106实际站景的门叶检查，实时探针失败后保留报告并中断。MAINT-18修复玩家锁全站/旧站残留，29项站景与14项repairs/静态契约通过；MAINT-18续验前6/26服务、202站及全/半高实时探针通过，因MAINT-19补修区间run误认领同向前车与未来门动画写入而中断；新增两项组合红绿后29/29站景、14/14repairs及静态契约通过，最新两端P4、默认链和最终双构建待执行。MAINT-16候选普通版通过仅作历史证据，不能代替新增半高门验收。
- 最新续验（MAINT-22）：两端P4均完成532/26服务/十轮/三回退与恢复；原普通版20张clear门图已逐图复核，miniapp20图已采集待审。默认链到passenger_pis后在乘客调度出现240s协议超时，不计全量通过；38新增不变开度矩阵缓存，保持120Hz与全部错误/锁/实例数检查，定点30项与repairs/静态契约通过，最新正式双构建和原乘客用例（SHA/240s参数不变）已退出0，后续冻结版本双端全网/完整默认/移动链继续复验，首轮失败保留。
- 冻结版续验（MAINT-23）：两端各532/532站点、26/26服务、3实时门控、1双岛所有权、10轮资源及3回退/恢复通过；原npm test与mobile/l16:miniapp顺序退出0，两端WebGL各23阶段、三golden diffs=[]且SHA未变。正式双构建再次通过，受测入口/主包不变；40张新图全部重采、40组门体/相机/来源/绘制/恢复契约一致，PNG/像素不等同于逐一相同，量化与随机纹理说明见MAINT-23，普通版主代理20/20与miniapp独立20/20实际目视均通过；这仅为隔离乘客静态近景，不外推正常客流或连续动画。
- 阶段边界：端部/中部/destination/railmap变体、原包全高动态渲染完整还原、P5全部124服务方向、真实GPU/Heybox宿主及公开授权均未验收。
- 本轮永久交付：[转换器](../shanghai-metro/scripts/convert-shmetro.js)、[生成数据](../shanghai-metro/parts/33_shmetro_data.js)、[派生回执](../shanghai-metro/assets/shmetro-source/derivation.json)、[P4选择规则](../shanghai-metro/parts/35_shmetro_profiles.js)、[PSD运行时](../shanghai-metro/parts/38_shmetro_psd.js)、[站台接入](../shanghai-metro/parts/42_stations.js)、[物理联锁](../shanghai-metro/parts/72_physics.js)、[场景锁释放](../shanghai-metro/parts/69_resources.js)、[测试接口](../shanghai-metro/parts/80_ui.js)、[站景单测](../shanghai-metro/tests/unit/shmetro_station.test.js)、[双端浏览器专项](../shanghai-metro/tests/regress_shmetro_p4.js)、[npm入口](../shanghai-metro/package.json)和[测试索引](../shanghai-metro/tests/README.md)；维护文档及自动基线一并交付，截图/日志/缓存不进入源码提交。

### P4完整全高续作历史记录（MAINT-20261130-01至09）

- 当前验收与永久交付补充：原Java箱体六面位置→UV采用独立oracle，生成仍走[转换器](../shanghai-metro/scripts/convert-shmetro.js)与[PSD源派生](../shanghai-metro/scripts/shmetro-psd.js)，不改raw/PNG；runin按实际served派生的绘图副本适配、route身份来自RoutePath.def，sourceStations/railmap全序及原Canvas主体保留。新增真实路径/服务桥测试、逐root/实例对象释放和真实缺源回退、物理首中尾两侧五帧均属源码交付，不把截图/缓存当构建输入。
- MAINT-08实际ordinary全26服务/532站、10轮/3回退/恢复、联锁/双岛/GL0及产物保护通过；两端50+50采集与逐图完成。末门邻接文字端帽观察经源审确认+1侧选型朝内，MAINT-09仅交换该侧首尾header变体，新增真实cap主体顶点外向独立断言后重验。原cap与source quad的固有局部遮挡、端叶原空黄框和platform.name缺失均显式保留，不能宣称所有站台编号/小字已完整还原；最终双端完整回归、默认链与新正式构建待本轮收尾。

- 新完整运行时以原RenderShanghaiPSDDoor、ModelSingleCube和RenderShanghaiPSDTop字节码为依据；普通移动叶与端部双层伸缩分别建源资产，端部第二层按t/2，不将静态候选单块冒充动态门。固定段按原端接none/air/door状态分流，所有门位、停车、导航和门控锚点保留。
- 门楣动态面消费同KIND连续组：单面quad、源400px格式、透明ARGB、原L/R计数、仅组两端sidePadding=.0078125；topPadding=.46875、bottomPadding=.09375、z=.121875。不按未被render调用的常数字段推造条带/端部斜面；原RMG前当前后站、destination与railmap由项目当前服务数据适配，字体与分辨率差异明确记录。
- 独立上游依赖来源：assets/shmetro-source/upstream-mtr-3.json保存官方MTR 3.x固定commit 2525e231c97a973af6272ff8a125606b64a5ace6的15份原字节base64/Git blob SHA-1/SHA-256/来源URL，含父模型、真实门楣/灯PNG和MIT许可；原713文件账本与raw不改。原addon仅声明mtr:*，不能将此固定兼容依赖写成已确认原用户安装版本。纯色材质的显式语义映射继续单列，不能造父几何。
- 新源码与测试：parts/38_shmetro_psd_full.js、parts/38_shmetro_psd_canvas.js、tests/unit/shmetro_psd_full.test.js及原P4浏览器入口扩充；转换器、来源校验、生成数据/回执与现有共享库/42/72/74一并交付。MAINT-02将端部layer1修正到-inward侧，保持layer2半行程和横向伸缩；Canvas重绘成功后立即恢复旧fallback门组。真实fullLayout读oracle使用record.layoutInputs中的实际z范围/固定段/头高/天花值，测试不再推测。已通过full15/15、station30/30、runtime36/36、repairs14/14、资产与网络校验、typecheck（202文件/228字段，无tsc）。MAINT-03文档门禁后的正式ordinary与miniapp build均退出0。ordinary P4实测26/26路线访问532/532站，基础stationPassed=532/532、GL错误0，但25条route在fullSourceAudit附加断言失败；MAINT-04确认测试比较matrix[12]造成端门层序假阳性、middle/end mount误分类，并修复l34共享路线全半高适用分支。保留原回执并隔离下一轮P4_RUN_SUFFIX；新夹具尚未重跑双端全网、完整默认、移动追加与静态门图验收，不计阶段通过。P5/真实GPU/Heybox/p95/授权边界不变。

### P4最终本地验收与交付（MAINT-20261130-10/11，完成）

- 双端数值：普通版maint09-final完整终态经当前HTML/dist树SHA核验有效；miniapp maint10-final本轮完整exit0。两端各26/26服务、532/532分线站点、24组真实全高源审计及half-only/APM保留分支、3实时联锁/1双岛所有权、10轮逐对象释放/缓存平台、3缺源/禁用回退与恢复通过，GL/driver=0、错误与失败为空。每轮1904个P4实际实例缓冲按对象一次释放；miniapp首轮3137私有/187共享，十轮memory381几何/256纹理与cache78/66/43保持平台。
- 视觉：MAINT-09同一修后版本的50+50采集/独立逐图审查完整，本轮逐文件核对100图清单、报告引用SHA与受测产物，普通版50张审查SHA逐一相符，另抽查末门半开和中门全开。保留20基础图及左右首/中/尾各五开度30图、原visualReview=false及独立审查文件；目标门洞无残叶/阻塞，内向端帽已修。原cap前凸引起极外缘徽号/小字局部覆盖、缺platform.name、端门原空黄框与原字体未移植仍披露，不宣称Java像素一致、正常客流无遮挡或连续动画全帧验收。
- 默认与追加：原npm test完整exit0，维护15/15、业务35/35套/12591可计数断言、202文件/228字段静态契约（无tsc）、两端各23阶段WebGL及full1/full4/full16均diffs=[]；test:mobile退出0。L16 miniapp首次互斥断言失败保留，MAINT-11只修夹具以600ms真实音频时间验收淡出，总5400ms墙钟预算与.001阈值不变；正式追加、真实暂停恢复绿例及恒.05增益拒绝负例均符合预期。业务源码和默认链消费者未改，既有完整默认通过仍有效。
- 最终构建：普通版npm run build及miniapp npm run build（含原sync/build-opus/build-pa/hb-sdk链）均exit0，普通版43213KB/1121音频；SDK待上传清单1052文件/87.9MiB，完整dist树1053文件/92210829字节。普通版/deploy SHA fbf06803c3820bf0959f5802c2bf432e640ffdfa3f4840e83ad54db4aa1e00dc，miniapp完整树SHA 52a17ee73bf05580c8c06f79c2512abfc196194b2c345c18766b18f500cb3600，均与已测试版本一致；三golden SHA未变。原大chunk构建提示保留。
- 永久交付：parts/33_shmetro_data.js、34_shmetro_assets.js、35_shmetro_profiles.js、38_shmetro_psd.js、38_shmetro_psd_canvas.js、38_shmetro_psd_full.js及42/69/72/74/80相关接入；scripts/convert-shmetro.js、shmetro-psd.js和来源/派生回执（含upstream-mtr-3.json）；tests/unit/shmetro_assets.test.js、shmetro_station.test.js、shmetro_psd_full.test.js、tests/regress_shmetro_p4.js与共享测试库，以及本轮修改的tests/regress_l16_miniapp.js；工程、目录、教训、方案、维护、测试索引和自动文档基线一并交付。截图、探针、日志、压缩包与工具缓存不进入源码提交，未创建提交或上传。
- 阶段边界：P4本地范围完成；半高采用独立左右block源，APM显式保留，不冒称全部外部动态模型移植。P5完整124服务方向、真实GPU/Heybox宿主、足量p95和公开分发授权仍待后续工作，本次不生成可读版。
