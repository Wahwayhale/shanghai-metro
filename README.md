# 上海地铁模拟驾驶 · Shanghai Metro Driver Simulator

基于 Three.js 的离线上海地铁模拟驾驶。游戏代码、Three.js 与内联模型打包为一个 HTML 文件，双击即可运行基础模拟，不需要服务器或 CDN。**完整原声报站需要同目录的 `pa_audio/` 音频资源，不能只发送 HTML 就声称包含全部体验。**

- 39 条交路：1–18 号线全线、浦江线、市域机场线、磁浮线，以及若干特色交路（浦东段、环线、共线段、大站车等）
- 全手动操作：牵引/制动手柄、屏蔽门、ATP、信号、停站对标
- 车站内可下车步行、进出车厢、就座乘车，换乘通道有双向客流
- 离开驾驶室 1 分钟后 AI 接管并驶离，玩家成为乘客，可在站台等下一列车再接管任意列车

## 直接玩

打开根目录的 **`上海地铁模拟驾驶.html`** 即可。浏览器需要支持 WebGL2，建议桌面 Chrome / Edge。2026-11-25 的普通版约 2.38 MiB，可读版约 2.95 MiB；实际大小随构建变化。

如果所在平台会拦截「单行压缩脚本」，改用 **`上海地铁模拟驾驶-可读版.html`**（未压缩的 Three.js）。完整原声音频共 1117 段，约 353.65 MiB；保留 `pa_audio/` 的相对路径与中文文件名。

## 工程文档

- [工程规范](docs/ENGINEERING.md)：编码、模块边界、测试、资产、发布与完成标准。
- [目录与文件生命周期](docs/FILE_LAYOUT.md)：什么必须保留、什么可以清理、如何再生成。
- [教训记录](docs/LESSONS.md)：问题证据、根因、状态与防复发规则。
- [解决方法](docs/SOLUTIONS.md)：逐项修复步骤与验收条件；未修复项不会标记为完成。
- [持续维护记录](docs/MAINTENANCE.md)：每次变更的范围、验证结果及维护基线。
- [部署说明](shanghai-metro/DEPLOY.md) / [测试索引](shanghai-metro/tests/README.md)。

历史计划统一保存在 `docs/history/`，仅供追溯，不代表当前实现或测试结果。自动化助手同时遵守根目录 `AGENTS.md`。

## 操作

| 按键 | 功能 |
|---|---|
| `W` / `S` | 牵引 / 制动（松开保持手柄位置） |
| `A` | ATO 自动运行开关 |
| `O` / `P` | 开门 / 关门 |
| `空格` | 紧急制动 |
| `F` | 下车步行 / 返回驾驶室 |
| `E` | 步行时：进车厢 / 就座 / 站起 |
| `G` | 步行时：打开「接管任意列车」面板 |
| `C` | 切换视角（司机室 / 追车 / 自由环绕 / 站台） |
| `F1` | 显示 / 隐藏 HUD |
| `F3` | 性能徽章（fps / 帧时间 / 渲染分辨率） |
| `F4` | 逐项关效果做性能诊断 |
| `Esc` | 暂停 |

设置里可切换**时段**（白天/黄昏/夜间）、**天气**（晴/雨/雾）、**难度**与**画质**。正线默认启用 CBTC 连续速度监督（超速触发 ATP 常用/紧急制动干预），也可在司机室切换后备固定闭塞或 NRM 非限制人工模式。

## 从源码构建

```bash
cd shanghai-metro
npm ci               # 按 package-lock.json 安装；首次使用需有 Node.js/npm
npm run check:docs   # 验证源码与维护文档没有失同步
npm run build        # → ../上海地铁模拟驾驶.html
npm run build:readable   # → ../上海地铁模拟驾驶-可读版.html
```

`build2.js` 是一个不依赖 esbuild 的纯 JS 打包器：它把 `parts/*.js` 按文件名顺序拼接，并把 `three.module.min.js` 与用到的 jsm 模块提升到同一个 IIFE 里，最终产出单文件 HTML。

旧的 `build.js` 已移除；`build2.js` 是唯一构建入口，不再额外生成无人消费的 `entry.js`。新增功能或修复后必须先更新教训、解决方法及维护记录，再执行 `npm run docs:record -- --entry <维护记录ID>`。

## 目录结构

```
shanghai-metro/
  parts/          游戏源码，按编号顺序拼接（10_data → 80_ui）
    00_head.html    HTML 骨架 + 全部 CSS
    10_data.js      线路/交路/车站数据、车辆常量
    12_network.js   39 条交路与官方运行图（生成文件）
    20_route.js     经纬度 → 世界坐标、样条中心线、纵断面、曲线限速
    30_materials.js 全部程序化贴图与材质、三套主题（日/黄昏/夜）
    40_world.js     轨道、隧道、高架、地面、黄浦江、城市、地标
    42_stations.js  车站（站台、屏蔽门、楼扶梯、导向、灯光）
    43_stationx.js  换乘通道、出入口、PIS 屏
    44_crowd.js     站台乘客与换乘客流
    50_train.js     列车（车体、车门、司机室、车厢内饰、车内乘客）
    51_sh15.js      15 号线列车（移植自 MTR/Blockbench 模型）
    52_ai.js        AI 列车（对向车、同向车、按图运行）
    70_core.js      主循环、渲染管线、画质/动态分辨率
    71_scene.js     场景构建流程
    72_physics.js   动力学、ATP、车门联锁
    73_flow.js      流程控制、步行、换乘、AI 接管
    74_hud.js       HUD
    75_view.js      相机与输入
    80_ui.js        主菜单与设置
  official/       线路数据的生成脚本（从官方里程/时刻表生成 12_network.js）
  scripts/        convert-sh15.js：把 .bbmodel 转成 51_sh15_data.js
  tests/          回归测试（puppeteer-core 驱动真实浏览器）
  build2.js       打包器
```

## 测试

```bash
cd shanghai-metro
npm test              # 全量：类型检查 + 17 组单元 + 冒烟 + 模块 + 交路 + 车体 + 金标准
npm run test:unit     # 精简汇总运行全套 17 组单元测试
npm run test:ride     # 车厢自由进出 / 就座 / AI 接管
npm run test:passenger # 乘客流程 + 换乘与接管回归
npm run smoke         # 只跑冒烟
```

测试用 `puppeteer-core` 驱动本机 Edge/Chrome，需要浏览器路径可被 `tests/testenv.js` 自动探测（或用 `BROWSER_PATH` 指定）。

## 已知边界

- 线路走向、站名依据公开资料近似还原，**不用于任何运营或培训用途**。
- 车站与列车是程序化建模 + 少量手工移植资产，不追求逐构件 1:1。
- 帧率受显卡影响较大；内置动态分辨率（DRS）会自动缩放，最低只降到「标准」档，不会自动降到「流畅」。

## 致谢

- [Three.js](https://threejs.org/) 0.160.1
- 15 号线列车模型来自 Minecraft MTR 资源包 `sh15_pth`（Blockbench 制作）
