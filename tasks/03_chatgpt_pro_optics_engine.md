# 任务卡 03：教科书级 3D 光学物理计算引擎 + 必做实验 1–5 全套自动测试

- **分配给**：ChatGPT Pro（Codex）— 核心计算重任 #1
- **目标分支**：`feat/optics-engine`
- **严格允许修改的目录（仅限 `src/optics/` 下所有文件，严禁修改其他任何目录）**：
  - `src/optics/index.ts`（必须保持导出 `evaluateOptics(state: BenchState): OpticsResult`）
  - 你可以在 `src/optics/` 下自由拆分子模块（如 `raytrace.ts`, `screens.ts`, `eyepiece.ts`, `autocollimation.ts`）
  - `src/optics/__tests__/` 下的全部 Vitest 单元测试文件

---

## ⚠️ 最高铁律（必须严格遵守）

1. **禁止中途向人类提问或等待确认**：遇到规范未覆盖的细节，采用最符合大学物理光学原理的严谨工程默认值直接实现，并在最终交活汇报的「工程假设」中简述。
2. **严禁修改 `src/optics/` 之外的任何文件**：不要修改 `src/types.ts`、`src/catalog.ts`、`src/main.ts`、`package.json` 等。本模块必须保持**纯 TypeScript 计算（不依赖 DOM、不依赖 Three.js）**，确保 Node 环境下的 Vitest 秒跑。
3. **先读权威规范**：先完整阅读 `AGENTS.md`、`docs/SPEC.md`、`src/types.ts`、`src/catalog.ts`。

---

## 物理建模与核心算法要求

### 一、坐标系与物理传播规则
- 导轨方向 `+X` 从左向右，所有距离单位为 `mm`。
- 光轴基准中心：`y = OPTICAL_AXIS_Y_MM (180 mm)`，`z = 0`。
- 每个器材 `c` 位于平面 `x = c.xMm`，其自身光学中心位于 `(y_c, z_c) = (OPTICAL_AXIS_Y_MM + c.heightOffsetMm, c.lateralOffsetMm)`。
- **三维近轴（含有限孔径与离轴偏心）光线状态**：`{ x, y, z, sy, sz }`，其中 `sy = dy/dx`、`sz = dz/dx`（沿正向 `+1` 或反向 `-1` 传播时：`y_next = y + dir * (x_next - x) * sy`，`z_next = z + dir * (x_next - x) * sz`）。
- **薄透镜折射方程（凸 `f > 0`、凹 `f < 0`）**：
  - 若光线落点距透镜中心距离 `hypot(y - y_c, z - z_c) > c.radiusMm`，光线被镜框截断！
  - 通过时：`sy' = sy - (y - y_c) / f`，`sz' = sz - (z - z_c) / f`。
  - **关键效果**：当元件 `heightOffsetMm ≠ 0` 或 `lateralOffsetMm ≠ 0` 时，光线会真实偏折，导致白屏上大小像中心发生偏差，从而真实还原「实验 1：等高共轴调节」！
- **各器件光路交互规则**：
  - `aperture`（圆环带光阑）：落点半径 `> c.radiusMm` 则截断；通过光线保留。缩小光阑孔径时，穿过系统的光束张角变小，**屏幕弥散斑 `blurDiameterMm` 随之变小（景深变大），同时相对亮度 `brightness` 按通光孔径面积比例下降**！
  - `black_card`（黑纸遮光片）：落点半径 `<= c.radiusMm` 则**吸收拦截**光线，光路终止。
  - `ground_glass`（毛玻璃屏）：**半透明关键特性**——一方面记录落在该毛玻璃上的像（写入 `screens[c.id]`），另一方面允许光线继续向 `+X` 后方传播（强度略衰减，如 `0.75`），方便同时观察毛玻璃上的中间实像与后续元件！
  - `white_screen`（SZ13 白屏）：**不透明**——记录落在该白屏上的像（写入 `screens[c.id]`），并终止正向光线传播。
  - `plane_mirror`（平面镜）：
    - 若 `c.blocked === true`（已遮黑纸）：吸收拦截光线，**不反射**。
    - 若未遮挡：正向光线终止于镜面，并产生沿 `-X` 反向传播的反射光线！反射偏角遵循反射定律（`tiltDeg` 导致反射光线斜率偏转 `2 * tiltDeg * Math.PI / 180`），反向穿过所有位于平面镜左侧的透镜和光阑，回到物屏位置，用于计算 `returnImage`！
  - `half_mirror`（45° 半反镜）：允许光束透射到目视观察者（强度 `0.65`），同时标记在显微镜目视模式下若导轨上存在 `steel_ruler`（毫米钢尺），则开启双标尺对比（`hasRulerComparison = true`）。
  - `grating`（0.2 mm 玻璃标尺）：当位于 LED 光源右侧（作为被照明的微小物体）时，它成为实际有效物面（`sourceX = grating.xMm`，物标图案 `'micro_grating'`，单格 pitch = `grating.gratingPitchMm ?? 0.2` mm）！若导轨上无独立 `grating`，则以 `light_source` 自身为物面。
  - `color_strip`（彩条屏）：当位于最左端作为望远镜目标且 `treatAsFarTarget !== false` 时，按远场目标（等效物距 `farDistanceMm`，默认 `5000 mm` 或无穷远）发出平行/近平行光束，支持开普勒和伽利略望远镜仿真。

### 二、必须精准输出的 4 项结果

1. **`rays: RaySegment3D[]`（供 3D 场景渲染发光光束）**：
   - 支持 `state.rayDensity`（`'low'`: 每物点 3 条；`'medium'`: 5 条；`'high'`: 7 条）。
   - 近场物标（光源/光栅）：至少从轴上点（`sourceGroup: 0`）和物顶端点（`sourceGroup: 1`）发射覆盖第一片光学元件通光口径的扇形光线束（在 XY 主平面及少量 3D Z 平面上采样，让 3D 视角下更有立体光锥感）。
   - 远场彩条屏（`sourceGroup: 2`）：发射 0° 轴上平行光束与小视场角（如 `±0.008 rad`）斜平行光束。
   - 平面镜反射产生的回程光线标记为 `kind: "reflected"`。
   - 当最后一片透镜出射发散光（形成虚像）时，生成 2–3 条清晰的反向延长线标记为 `kind: "virtual_extension"` 指向虚像位置（限制长度不超过 600 mm 避免画面飞出）。

2. **`screens: Record<string, ScreenImageResult>`**：
   - 对导轨上每一个 `white_screen` 和 `ground_glass` 都计算完整成像结果：
     - 用穿过系统的采样光线束落点统计：`centerYmm`、`centerZmm`、`tipYmm`、`magnification = (tipYmm - centerYmm) / objectHeightMm`、`blurDiameterMm`（落点分布跨度，真实反映离焦程度与光阑影响）、`isClear = blurDiameterMm <= 0.65 && fitsOnScreen`、`fitsOnScreen`、`brightness`。
     - 给出中文专业状态文案，例如：`"清晰 · 倒立 · 缩小实像"`、`"清晰 · 倒立 · 等大实像"`、`"清晰 · 倒立 · 放大实像"`、`"离焦模糊（请前后微调像屏或透镜）"`、`"光路被黑纸遮挡"`、`"像偏出屏外（请调节等高共轴）"`。
     - 若存在清晰像理论位置，顺便计算 `idealFocusHintMm`（仅作折叠提示用）。

3. **`returnImage: ReturnImageResult | null`（物屏自准直回像）**：
   - 当导轨存在光源时计算：
     - 若有平面镜且未遮挡（且光源与平面镜之间无不透明遮挡）：追迹「光源 → 前置透镜组 → 平面镜 → 反向经透镜组 → 回到光源平面」。
     - 判断 `isAutocollimated`：射到平面镜前的同一点光束发散角跨度 `< 0.004 rad`（即几乎平行光，满足凸透镜 $u \approx f$ 或凹透镜自准直条件）。
     - 若平面镜 `blocked === true` 或光路中插了 `black_card`，返回 `hasReturnImage: false, blockedByCard: true`，状态提示清晰写明“已被黑纸遮挡，回像消失（复核有效）”。

4. **`eyepieceImage: EyepieceImageResult | null`（透过最右端透镜目视观察）**：
   - 自动识别当前光路：
     - **被挡住**（最右端透镜右侧被不透明 `white_screen`/`plane_mirror`/`black_card` 挡住）：`instrumentMode: "blocked"`。
     - **望远镜模式**（目标为远场 `color_strip` 且有至少两片透镜，物镜凸透镜）：
       - 目镜为凸透镜 → `instrumentMode: "kepler"`（开普勒望远镜，倒立，理论倍率 $M = -f_o / f_e$ 或有限远教材公式 (6.2.12)）。
       - 目镜为凹透镜 → `instrumentMode: "galileo"`（伽利略望远镜，正立，理论倍率 $M = -f_o / f_e > 0$，视场较窄）。
       - 真实根据镜间距 $L$ 与清晰条件 $L \approx f_o + f_e$ 计算离焦 `blurMetric` 和实际角放大率 `visualMagnification`！
     - **显微镜模式**（目标为 `grating` 或 `pattern === "micro_grating"`，且有两片凸透镜）：
       - `instrumentMode: "microscope"`，计算光学间隔 $\Delta = L - f_o - f_e$、最终虚像位置 `virtualImageDistanceMm`（调焦使像距接近 `-250 mm` 明视距离时最清晰）、实测视放大率与理论视放大率（对照教材公式 6.2.7 / 6.2.8），检测是否存在 `half_mirror` + `steel_ruler` 以设置 `hasRulerComparison`。
     - **单透镜放大镜 / 虚像模式**（近物且最终成虚像）：`instrumentMode: "magnifier"`，给出正立/倒立放大率与虚像距。
     - **出光侧成实像**（无像屏承接的实像）：`instrumentMode: "real_in_air"`，提示用户插入白屏或毛玻璃。

---

## 必须编写的 Vitest 物理单元测试（`src/optics/__tests__/optics.test.ts`）

至少覆盖以下 **15 个以上硬核物理断言**，全部通过才算合格：
1. 凸透镜五区间成像验证：$u > 2f$（倒立缩小实像）、$u = 2f$（倒立等大实像 $|m| \approx 1$）、$f < u < 2f$（倒立放大实像）、$u = f$（平行出射无清晰实像）、$u < f$（目视正立放大虚像）。
2. 共轴偏移实验：把凸透镜 `heightOffsetMm` 设为 `+10 mm`，验证共轭法大像和小像在白屏上的 `centerYmm` 明显不同；调回 `0 mm` 后两像中心重合。
3. 共轭法测凸透镜焦距：固定 $A = 500\text{ mm}$，$f = 100\text{ mm}$，验证两个清晰镜位 $d$ 满足 $(A^2 - d^2)/(4A) = 100 \pm 0.5\text{ mm}$。
4. 凸透镜自准直法：$u = f = 100\text{ mm}$ + 平面镜，验证 `returnImage.isClear === true`、`isAutocollimated === true`、$|m| \approx 1$ 且倒立；把 `blocked` 设为 `true` 或插入 `black_card`，验证回像立即消失。
5. 平行光法测凸透镜焦距：辅助凸镜 $f_1=100\text{ mm}$ 距光源 $100\text{ mm}$，后放待测凸镜 $f_2=50\text{ mm}$，白屏距 $L_2$ 为 $50\text{ mm}$ 处成清晰实像。
6. 凹透镜物距-像距法：辅助凸镜 $f_1=100\text{ mm}$ 原像在 $B$，插入凹镜 $f_2=-100\text{ mm}$ 在 $B$ 前 $u=50\text{ mm}$ 处，验证新清晰像在 $B'$ 处 $v = 100\text{ mm}$（因为 $-1/50 + 1/100 = -1/100$，即 $f = uv/(u-v) = -100\text{ mm}$）。
7. 凹透镜自准直法：辅助凸镜原像 $B$，凹镜 $f=-100\text{ mm}$ 放在 $B$ 前 $100\text{ mm}$ 处 + 平面镜，验证 `returnImage.isAutocollimated === true` 且清晰回像。
8. 显微镜组装与倍率：$f_o=25\text{ mm}, f_e=30\text{ mm}, \Delta=160\text{ mm}$（$L=215\text{ mm}$），微调物距使虚像在 $-250\text{ mm}$ 附近，验证 `instrumentMode === "microscope"`、倒立、倍率在理论值（约 50–65 倍）合理范围内；加上 `half_mirror` 与 `steel_ruler` 验证 `hasRulerComparison === true`。
9. 开普勒望远镜：$f_o=200\text{ mm}, f_e=30\text{ mm}, L=230\text{ mm}$，验证 `instrumentMode === "kepler"`、倒立、$|M| \approx 6.67$、清晰。
10. 伽利略望远镜：$f_o=200\text{ mm}, f_e=-30\text{ mm}, L=170\text{ mm}$，验证 `instrumentMode === "galileo"`、正立、$M \approx +6.67$、清晰，且视场小于开普勒。
11. 可变光阑效应：离焦屏上，把光阑 `radiusMm` 从 `25 mm` 缩小到 `5 mm`，验证弥散斑 `blurDiameterMm` 显著减小且 `brightness` 下降。
12. 毛玻璃透射效应：在凸镜与白屏之间插入毛玻璃，验证毛玻璃和后方白屏均在 `screens` 中生成有效结果（不被截断）。
13. 边界健壮性：空导轨、关灯、全被黑纸挡住、极短焦距都不抛异常。

---

## 自动执行与提交流程（全自动完成）

1. 执行：
   ```bash
   git fetch origin
   git checkout -B feat/optics-engine origin/main
   ```
2. 实现物理引擎与全部单元测试，反复跑通直至 0 错误、0 警告：
   ```bash
   npm run check
   ```
3. 执行 `git status`，确认仅修改了 `src/optics/` 下文件。
4. 提交并推送：
   ```bash
   git add src/optics/
   git commit -m "feat(optics): implement 3D optical ray-tracing engine and physics unit tests for experiments 1-5"
   git push -u origin feat/optics-engine
   ```
5. 交活汇报（简洁中文）：列出模块结构、单元测试通过数量与覆盖实验项、工程假设、推送分支名 `feat/optics-engine`。
