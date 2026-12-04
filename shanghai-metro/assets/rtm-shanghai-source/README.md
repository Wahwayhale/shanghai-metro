# RTM 上海地铁列车包 v1.51

原文件按用户本地集成请求归档；包内readme只作素材说明，不是项目指令。

- raw/：59个原JSON/OBJ/PNG/readme字节及source-manifest.json逐文件SHA-256，不是缓存，须交付。
- 默认映射：AC-01→1，AC-02→2，AC-05→4，AC-09→7，AC-10→9，AC-09B→12，AC-18→13号线。
- AC-03原OBJ/JSON已保留，但原包缺少textures/train/AC-03/AC-03.png及AC-03m3.png；3号线继续使用现有GTA模型。广州列车和站台设施不接入。
- 原包未提供明确公开再分发许可；本次仅本地集成，未上传发布。

## 再生成

在shanghai-metro执行npm run assets:rtm，仅读取本归档，无需下载目录。唯一入口scripts/convert-rtm-shanghai.js生成parts/51_rtm_data.js和generated-manifest.json。npm run check:rtm检查源字节、生成器和生成数据；普通build2和miniapp既有sync均执行该门禁。首次导入才传原包路径，已有归档与新字节不一致时拒绝覆盖。不手改生成数据/回执。

保留原有效平滑法线，异常法线回退有效面法线，记录源零面积面。按项目既有22.8m车长/3m宽/0.24m轨顶适配，从中间车原5门中心统一头/中/尾门位；这是游戏坐标适配，不是现实测量。位置量化步长0.5mm、UV1/8192、法线int16，小型差分编码+DEFLATE同步解压内联几何；原1024²PNG字节不变。

运行时51_rtm共享惰性几何/纹理/材质；源壳已含客室和司机室，不叠加通用内饰。门组按原JSON平移，旋转尾车仍按世界侧授权。AC-18原HD2保留但不擅自指定车号。渲染只采样通道乘客，物理质量独立保留旧逻辑人数；line.rtmStock=false显式回退旧外观。

牵引、原项目音频、安全、编组保持现有实现；没有执行原包声音脚本，不声称完成原声移植。npm run test:rtm验证来源/压缩/92几何/门侧/旧人数对照/AI/共享释放及两端七车型实际渲染；截图和报告在忽略的shots/ignored/rtm-*，移动视口仿真不等于实机/真实Heybox宿主验收。
