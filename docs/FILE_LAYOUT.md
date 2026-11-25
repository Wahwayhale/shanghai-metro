# 目录与文件生命周期

更新：2026-11-20。清理原则：先确认用途和消费者，再删除可再生成的冗余；无引用不等于无用。

## 当前结构

```text
项目根目录/
  AGENTS.md                         自动化助手的持续维护要求
  README.md                         玩家与开发入口
  docs/
    ENGINEERING.md                  工程规范
    FILE_LAYOUT.md                  本清单
    LESSONS.md                      教训、证据与问题状态
    SOLUTIONS.md                    同编号处理方案与验收
    MAINTENANCE.md                  每轮实际维护记录
    maintenance-baseline.json       维护检查脚本生成的内容指纹
    history/                        四份历史计划与还原记录
  shanghai-metro/
    parts/                          游戏源码、内联模型和生成数据
      69_resources.js               场景专有资源与后期Pass释放，共享缓存保留
    official/                       线路来源数据及生成器
    assets/station-kit/              Blender构件库、GLB、内联网格JSON及来源哈希，不是临时文件
    scripts/                        转换、发布与维护工具
      audio-assets.js               音频清单路径、实体目录同步与内容校验
      build-station-kit.py          Blender后台生成器，npm run assets:station
      station-assets.js             模型来源、网格预算和完整性校验
    tests/                          单测、集成回归和视觉脚本
      golden/                       必须保留的数值基线
      unit/                         纯逻辑及维护机制测试
    shots/                          可清空的测试截图，运行测试时自动创建
    build2.js                       唯一构建实现
    package.json / package-lock.json
    DEPLOY.md
    node_modules/                   本机依赖，不属于源码交付
  上海地铁模拟驾驶.html               普通版生成产物，保留现有直接游玩入口
  上海地铁模拟驾驶-可读版.html          可读版生成产物，保留现有托管入口
  pa_audio/                         完整原声资源，不能当作缓存删除
  deploy/ / deploy-readable/        可再生成的部署目录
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
| 旧发布 ZIP/RAR | 仅包含已保留的发布页面、配置和音频，没有唯一源码 | `npm run package:upma` 生成当前完整 ZIP，不承诺重现旧包的字节 |
| `entry.js`、`dist.js`、`dist.mjs` | 确认没有消费者的旧中间产物 | 当前构建不需要；若新工具确实需要，应重新说明用途 |
| `deploy*/index.html` | 确认源分片和依赖齐全 | `npm run build` / `npm run package:deploy` |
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
