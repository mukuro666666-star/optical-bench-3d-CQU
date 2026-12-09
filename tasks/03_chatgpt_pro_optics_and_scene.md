# 任务卡 03（合并重任）：3D 光学物理引擎 + 写实 3D 实验台场景与交互（全栈核心）

- **分配给**：同学 ChatGPT Pro 100（Codex）
- **目标分支**：`feat/optics-and-scene`
- **严格允许修改的目录（仅限以下两个目录，严禁修改其他任何文件）**：
  1. `src/optics/`（含 `src/optics/index.ts`、内部子模块、以及 `src/optics/__tests__/` 全套 Vitest 物理测试）
  2. `src/scene/`（含 `src/scene/index.ts` 及内部辅助模块）

---

## ⚠️ 最高铁律（必须严格遵守）

1. **禁止中途向人类提问或等待确认**：人类协作者不是专业程序员，严禁停下来抛技术选择题。凡规范未写明的次要细节，直接采用最严谨、最美观的工程默认值自行实现，并在最终交活汇报的「工程假设」中用 3–5 行简述。
2. **严禁修改领地外文件**：不得修改 `src/types.ts`、`src/catalog.ts`、`src/main.ts`、`src/models/*`、`src/ui/*`、`package.json`、`src-tauri/`、`.github/`。
   - `src/optics/` 必须保持**纯 TypeScript（零 DOM / 零 Three.js 依赖）**，确保 Node 环境下的 Vitest 秒跑。
   - `src/scene/` 所需 3D 控件直接从已安装的 `three` 包引入（如 `three/examples/jsm/controls/OrbitControls.js`），器材模型统一调用 `src/models/index.ts` 已导出的 `buildRailMesh` 和 `buildComponentMesh`。
3. **先读全部规范与参考图**：动手前务必完整阅读 `AGENTS.md`、`docs/SPEC.md`、`src/types.ts`、`src/catalog.ts`、`src/models/index.ts`、`public/standees/standees.json`，并查看 `reference_photos/` 下的现场照片（尤其是 `02_bench_led_ruler.jpg`、`04_rail_scale_ruler.jpg`、`05_white_screen_sz13.jpg`、`01_style_3doptix.jpg`）。

---

## 第一部分：3D 光学物理计算引擎（`src/optics/`）

必须保持导出 `evaluateOptics(state: BenchState): OpticsResult`。

### 1. 坐标系与物理传播规则
- 导轨沿 `+X` 从左向右，所有距离单位为 `mm`；光轴标准中心 `(y, z) = (OPTICAL_AXIS_Y_MM = 180, 0)`。
- 每个器材 `c` 位于平面 `x = c.xMm`，其光学中心位于 `(y_c, z_c) = (180 + c.heightOffsetMm, c.lateralOffsetMm)`。
- 三维近轴（含有限孔径与离轴偏心）光线状态 `{ x, y, z, sy, sz }`，传播公式：`y_next = y + dir * (x_next - x) * sy`、`z_next = z + dir * (x_next - x) * sz`。
- **薄透镜折射（凸 `f > 0`、凹 `f < 0`）**：
  - 落点距透镜中心 `hypot(y - y_c, z - z_c) > c.radiusMm` 则被镜框截断。
  - 通过时：`sy' = sy - (y - y_c) / f`，`sz' = sz - (z - z_c) / f`（元件偏心会真实引起共轭法大小像中心分离，支持实验 1 等高共轴调节）。
- **12 种器材交互规则**：
  - `aperture`（圆环可变光阑）：落点半径 `> c.radiusMm` 截断；缩小孔径会**显著减小屏幕弥散斑 `blurDiameterMm`（增大景深）并按面积比例降低 `brightness`**。
  - `black_card`（黑纸遮光片）：落点半径 `<= c.radiusMm` 吸收拦截，光路终止。
  - `ground_glass`（毛玻璃）：**半透明**——既计算并写入 `screens[c.id]`，又允许光束继续向 `+X` 传播（光强乘 `0.75`）。
  - `white_screen`（SZ13 白屏）：**不透明**——计算并写入 `screens[c.id]`，终止正向光线。
  - `plane_mirror`（平面镜）：若 `c.blocked === true`（已遮黑纸）则吸收不反射；未遮挡时按反射定律（含 `tiltDeg` 导致 `2 * tiltDeg * Math.PI / 180` 偏转）沿 `-X` 反射，反向穿过前置透镜和光阑回到物屏，计算 `returnImage`。
  - `half_mirror`（45° 半反镜）：允许光束透射（光强 `0.65`）；在显微镜目视模式下若导轨上同时存在 `steel_ruler`，将 `eyepieceImage.hasRulerComparison` 设为 `true`。
  - `grating`（0.2 mm 玻璃标尺）：位于 LED 右侧时作为有效微小发光物面（`sourceX = grating.xMm`，`pattern = "micro_grating"`，刻距 `gratingPitchMm ?? 0.2` mm）。
  - `color_strip`（彩条屏）：作为最左端目标且 `treatAsFarTarget !== false` 时，按远场目标（`farDistanceMm` 默认 5000 mm 或无穷远）发出平行/近平行光束，支持开普勒/伽利略望远镜。

### 2. 四项精准输出
1. **`rays: RaySegment3D[]`**：
   - 按 `state.rayDensity`（`low`: 3 / `medium`: 5 / `high`: 7 条每物点）采样，覆盖轴上物点（`sourceGroup: 0`）、物顶端点（`sourceGroup: 1`）或远场平行光（`sourceGroup: 2`），包含少量 Z 方向 3D 采样使光锥具有立体感。
   - 反射回程标记 `kind: "reflected"`；虚像发散光生成反向延长线标记 `kind: "virtual_extension"`（长度限制 `<= 600 mm`）。
2. **`screens: Record<string, ScreenImageResult>`**：
   - 为每个白屏/毛玻璃计算 `centerYmm`、`centerZmm`、`tipYmm`、`magnification`、`blurDiameterMm`、`isClear`（`blurDiameterMm <= 0.65 && fitsOnScreen`）、`fitsOnScreen`、`brightness`、中文状态文案与 `idealFocusHintMm`。
3. **`returnImage: ReturnImageResult | null`**：
   - 判定反射前近似平行光（发散角跨度 `< 0.004 rad`）为 `isAutocollimated = true`；若被黑纸或 `blocked` 挡住，返回 `hasReturnImage: false, blockedByCard: true`。
4. **`eyepieceImage: EyepieceImageResult | null`**：
   - 自动识别 `blocked` / `kepler` / `galileo` / `microscope` / `magnifier` / `real_in_air` / `empty`。
   - 精确计算显微镜光学间隔 $\Delta = L - f_o - f_e$、虚像距（调至 `-250 mm` 明视距离最清晰）与理论/视放大率；精确计算开普勒（倒立、较宽视场）与伽利略（正立、较窄视场）望远镜倍率与镜筒离焦模糊度。

### 3. 必写物理单元测试（`src/optics/__tests__/optics.test.ts`）
至少编写并全部跑通 **15 个以上严格物理断言**：
1. 凸透镜五区间成像（$u > 2f$、$u = 2f$、$f < u < 2f$、$u = f$、$u < f$ 虚像）。
2. 共轴偏移实验：凸镜 `heightOffsetMm = +10 mm` 时共轭法大小像中心明显偏移，归零后重合。
3. 共轭法测焦距：$A = 500\text{ mm}, f = 100\text{ mm}$，验证 $(A^2 - d^2)/(4A) = 100 \pm 0.5\text{ mm}$。
4. 凸镜自准直法：$u = f = 100\text{ mm}$ 清晰倒立等大回像；设 `blocked = true` 或插 `black_card` 回像消失。
5. 平行光法：$L_1 (f_1=100)$ 距光源 100 mm + 待测 $L_2 (f_2=50)$，屏距 $L_2$ 50 mm 处清晰。
6. 凹镜物距-像距法：辅助凸镜成实像 $B$，凹镜 $f=-100\text{ mm}$ 置于 $B$ 前 $u=50\text{ mm}$，新像 $B'$ 在 $v=100\text{ mm}$ 处清晰。
7. 凹镜自准直法：凹镜 $f=-100\text{ mm}$ 置于原像 $B$ 前 100 mm 处 + 平面镜，自准直清晰回像。
8. 显微镜组装：$f_o=25\text{ mm}, f_e=30\text{ mm}, \Delta=160\text{ mm}$，微调物距至虚像距约 `-250 mm`，验证 `microscope` 倒立高倍放大；加 `half_mirror` + `steel_ruler` 验证 `hasRulerComparison === true`。
9. 开普勒望远镜（$f_o=200, f_e=30, L=230$）：`kepler` 倒立 $|M| \approx 6.67$ 清晰。
10. 伽利略望远镜（$f_o=200, f_e=-30, L=170$）：`galileo` 正立 $M \approx +6.67$ 清晰，且视场小于开普勒。
11. 可变光阑效应：孔径从 25 mm 缩到 5 mm，离焦屏 `blurDiameterMm` 明显减小且 `brightness` 下降。
12. 毛玻璃透射：凸镜与白屏之间插毛玻璃，毛玻璃与后方白屏均有有效成像结果。
13. 边界健壮性：空导轨、关灯、全挡光、极端焦距不崩溃。

---

## 第二部分：写实 3D 实验台场景、三背景切换、纸板立牌与交互（`src/scene/`）

必须保持导出 `createBenchScene(container: HTMLElement, callbacks: SceneCallbacks): BenchSceneController`。

### 1. 三模式背景切换 + 写实实验室桌面与「小组成员纸板立牌」
实时响应 `state.backgroundMode`（`"lab" | "cad_grid" | "dark"`）切换 3D 背景、桌台、光照与光路风格：
- **`"lab"`（默认：明亮高校实验室写实风，对照 `reference_photos/02_bench_led_ruler.jpg` 与 `04_rail_scale_ruler.jpg`）**：
  - 柔和明亮的教室日光棚拍背景（浅灰白渐变 `#edf1f5`）+ **逼真的浅蓝灰哑光纹理物理实验桌面**（在导轨支脚正下方，`receiveShadow = true` 接收真实柔和阴影）。
  - 自然三点布光 + `PCFSoftShadowMap` 柔和阴影 + `ACESFilmicToneMapping`，还原真实物理实验室的质感。
  - **小组成员人形纸板立牌（`state.showStandees === true` 时显示）**：
    - 异步加载 `/standees/standees.json`（失败时回退内置 3 人默认数据）。
    - 在实验台后方及左右侧摆出 **3–6 块带真实厚度的平板纸板立牌（非 3D 人物建模）**：
      - 正面贴透明底成员半身照（若图片加载失败或暂未放置，自动用 CanvasTexture 生成“精致人物剪影 + 成员姓名与分工”的白色描边纸板占位图，绝不黑块报错）；
      - 纸板厚度约 `5 mm`、牛皮纸边缘与背面 + 背后小三角形折叠纸板支撑脚；
      - **必须保留真实光影**：使用 `MeshStandardMaterial`（`alphaTest: 0.5`, `roughness: 0.78`, `castShadow = true`, `receiveShadow = true`），使灯光照亮纸板并在浅蓝桌面上投出真实影子，随 45° 转视角能看到纸板侧厚与不同组员！
- **`"cad_grid"`（白底工程网格风）**：
  - 纯净浅白背景（`#f6f8fb`）+ 浅冰蓝精密工程网格平面，隐藏立牌，教室投影极致清晰。
- **`"dark"`（深色暗室网格风）**：
  - 沉稳深灰蓝暗室背景（`#141b24`）+ 精细暗网格，隐藏立牌，调低环境光凸显发光光路。
- 沿光轴 `y = mmToWorld(OPTICAL_AXIS_Y_MM)` 绘制极淡虚线参考轴。

### 2. 魔方式 45° 步进旋转 + 丝滑缓动动画
- `setCameraPreset`：`'front'`（0°）、`'front_left_45'`（−45°）、`'front_right_45'`（+45°）、`'top_oblique'`（约 35°/28° 俯斜总览）、`'back'`（180°）。
- `rotateStep45(delta: -1 | 1)`：方位角吸附到最近 45° 倍数后精准旋转 `±45°`，配 **260ms 平滑缓动动画**。
- `focusComponent(id)`：平滑拉近对准选中滑座的导轨毫米刻度；`resetCamera()` 复位总览。
- 集成 `OrbitControls` 支持空白区自由微调旋转、滚轮缩放、平移（限制极角防穿地板）。

### 3. 60 FPS 滑座拖拽 + 精准点击触发放大观察窗
- **性能缓存**：导轨 Mesh 仅在 `railLengthMm` 变化时重建；器材 Mesh 按外观指纹缓存，**仅拖动 `xMm` 时只更新 `mesh.position.x` 不重建几何体**！
- **滑座沿导轨 X 轴拖拽**：左键拖器材时锁定 `OrbitControls`，默认 `0.5 mm` 步进吸附（按住 `Shift` 为 `0.05 mm` 精调），调用 `callbacks.onMoveComponent(id, snappedXmm)`；拖动与选中时上方显示清晰位置浮标（如 `凸透镜 +100mm · 45.00 cm`）。
- **点击判定（位移 `< 5 px`）**：
  - 单击选中器材；单击 `white_screen` / `ground_glass` 自动触发 `callbacks.onOpenObserver({ mode: "screen", componentId: id })`；
  - 双击 `light_source` 触发 `{ mode: "return", componentId: id }`；
  - 双击透镜触发 `{ mode: "eyepiece", componentId: id }`；
  - 单击空白处取消选中。

### 4. 自适应主题光束 + 3D 白屏实时迷你投影
- 在 `"lab"` / `"cad_grid"` 浅色背景下：绘制清晰克制的细几何光线/细圆柱（轴上朱红 `#d6453a`、物顶暖琥珀 `#e08b22`、远场天蓝 `#2973b8`、反射青绿 `#188a72`、虚像反向延长线清晰虚线）。
- 在 `"dark"` 深色背景下：切换为柔和双层发光光束（科技青 `#5ce6ff` / 薄荷绿 `#6ff7b8` / 反射暖金 `#ffd166`）。
- 在白屏/毛玻璃的 `screen_projection_face`（或迎光侧极薄偏移面）上用 128×128 离屏 Canvas 实时绘制迷你投影预览，拖动滑座时 3D 屏上就能直观看见像由糊变清！
- `dispose()` 彻底清理全部事件监听、动画帧、贴图与 WebGL 资源。

---

## 自动执行与提交流程（全自动完成）

1. 在项目根目录执行：
   ```bash
   git fetch origin
   git checkout -B feat/optics-and-scene origin/main
   ```
2. 实现 `src/optics/` 与 `src/scene/` 全部代码及物理单元测试，反复运行全量自检直到退出码为 0：
   ```bash
   npm run check
   ```
3. 运行 `git status`，确认**只有** `src/optics/` 和 `src/scene/` 下文件被修改。若误改其他文件，立刻用 `git checkout -- <file>` 恢复。
4. 提交并推送到远端分支：
   ```bash
   git add src/optics/ src/scene/
   git commit -m "feat(core): implement 3D optical ray-tracing engine with unit tests and realistic 3D lab scene with standees"
   git push -u origin feat/optics-and-scene
   ```
5. 交活汇报（简洁中文）：列出模块结构、单元测试通过数、`npm run check` 结果、工程假设、推送分支名 `feat/optics-and-scene`。
