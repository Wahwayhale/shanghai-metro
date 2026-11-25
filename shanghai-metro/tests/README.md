# 测试索引

更新：2026-11-20。所有命令均从 `shanghai-metro/` 执行。测试使用根目录普通版 HTML；源码修改后先构建，避免验证旧产物。

## 自动检查

| 命令 | 用途 |
|---|---|
| `npm run test:unit` | 原九组纯逻辑测试、维护机制及修复组合单测 |
| `npm run check:assets` | Blender来源、二进制哈希、坐标单位和网格预算 |
| `npm run test:operations` | AI开门/办客/警示/闭锁/扣车/跟车单测，浏览器反向追踪及显示调用预算、站台截图 |
| `npm run test:repairs` | 合力守恒、存档身份/能耗、资源释放、帧率、音频同步组合测试 |
| `npm run test:runtime-repairs` | 反向小交路/大站车读档、能耗结算、重复切线/后期释放及缺音频提示 |
| `npm run test:maintenance` | 文档检查器的隔离临时目录测试，不修改真实工程基线 |
| `npm run check:docs` | 源码、活跃文档、问题编号和维护基线一致性 |
| `npm test` | 文档门禁与维护机制测试后，执行 package.json 定义的完整默认回归链 |
| `npm run test:smoke` | 菜单、进入驾驶、ATO 停站主链路 |
| `npm run test:modules` | 驾驶、车门、步行、考试、环线、16 号线等模块 |
| `npm run test:crossover` | 渡线、折返与车体横向位置 |
| `npm run test:bodies` | 玩家列车车钩与停车收敛 |
| `npm run test:pa` | 原声报站、大小交路与方向 |
| `npm run test:golden` | 1、4、16 号线数值金标准比较 |

## 按改动选择的专项回归

- 乘客/接管：`npm run test:passenger-pis`覆盖下车即排车、站台PIS倒计时递减/到站/无车提示；`npm run test:passenger`、`npm run test:ride`覆盖接管与乘车流程。 `npm run test:passenger-dispatch` 检查峰平真实站距、连续两班到站、乘客 HUD 和原车正反向接管。
- 运营日/恢复：`npm run test:day`。
- 运行图/准点：`npm run test:punc`、`npm run test:timetable`、`npm run test:schedule`。
- 进路/ATS：`npm run test:routes`、`npm run test:p3`。
- 存档/交互：`npm run test:p4`，以及相应 `regress_*.js`。
- 其他 `regress_*.js` 是专项或历史验证入口，没有 npm 别名也不能直接判断为无用；执行前阅读它的断言和场景。

## 视觉与性能脚本

`*shot*.js`、`shot_interior.js`、`perf_cab_display.js` 用于视觉或性能诊断。保留脚本，清理其生成 PNG；截图成功不等于测试断言通过。

公共 `testenv.js` 解析项目和浏览器路径，并自动创建 `shots/`。当前已知浏览器探测优先尝试 Windows 安装路径，再尝试 `BROWSER_PATH`。Puppeteer 使用软件渲染，结果不代表目标真实显卡的帧率。

## 基线与失败处理

- `golden/*.json` 是必要预期数据，禁止当作测试输出删除。
- 只有解释并审阅行为改变后，才可执行 `npm run golden:update`；不能用它掩盖力学错误。
- 2026-11-20 最终完整默认回归通过：342项单元检查、冒烟、模块、渡线、车体、报站、修复专项、三条金标准。金标准逐项审阅后更新，复跑差异为零，数值容差仍为1e-3；详见 [维护记录](../../docs/MAINTENANCE.md) 的04条目。
- 默认完整回归遇错中断；不能把前面的通过项目描述为全量通过。需要时单独运行中断后未执行的案例。
- 每次验证记录命令、结果、是否使用新构建、已知失败和未执行项，写入 [维护记录](../../docs/MAINTENANCE.md)。
