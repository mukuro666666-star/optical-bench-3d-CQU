# 任务卡 04：3DOptix 风格光学实验台场景、45° 魔方旋转、滑座拖拽与实时光束

- **分配给**：ChatGPT Pro（Codex）— 核心交互重任 #2
- **目标分支**：`feat/scene-3d`
- **严格允许修改的目录（仅限 `src/scene/` 下所有文件，严禁修改其他任何目录）**：
  - `src/scene/index.ts`（必须保持导出 `createBenchScene(container: HTMLElement, callbacks: SceneCallbacks): BenchSceneController`）
  - 可在 `src/scene/` 下拆分辅助文件（如 `cameraRig.ts`, `rayRenderer.ts`, `dragController.ts`, `screenPreview.ts`）

---

## ⚠️ 最高铁律（必须严格遵守）

1. **禁止中途向人类提问或等待确认**：规范未覆盖的视觉/交互细节自行采用最流畅、最符合专业光学仿真软件（参照 `reference_photos/01_style_3doptix.jpg`）的方案实现，并在最终汇报「工程假设」中简述。
2. **严禁修改 `src/scene/` 之外的任何文件**：不得修改 `src/types.ts`、`src/models/*`、`src/optics/*`、`src/ui/*`、`package.json`。所需 Three.js 控件直接从已安装的 `three` 包引入（如 `import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";`）。
3. **先读规范**：完整阅读 `AGENTS.md`、`docs/SPEC.md`、`src/types.ts`、`src/models/index.ts`，并参考 `reference_photos/01_style_3doptix.jpg` 的色调与质感。

---

## 核心功能与体验要求

### 1. 三模式背景切换 + 写实实验室桌面与「小组成员纸板立牌」（核心特色！）
必须响应 `state.backgroundMode`（`"lab" | "cad_grid" | "dark"`）实时平滑切换 3D 环境背景、桌面、光照强度与光线配色：
- **`"lab"`（默认：明亮高校实验室写实风，参照 `reference_photos/02_bench_led_ruler.jpg` 与 `04_rail_scale_ruler.jpg`）**：
  - 柔和明亮的日光棚拍环境背景（浅灰白渐变 `#edf1f5`）+ **逼真的浅蓝灰纹理物理实验桌面**（带细微哑光桌面纹理，放在导轨支脚正下方，开启 `receiveShadow = true` 接收真实柔和阴影）。
  - 明亮自然三点光 + `PCFSoftShadowMap` 柔和阴影 + `ACESFilmicToneMapping`，让拉丝金属导轨、米黄滑座、黑色立柱、三爪弹簧镜架和粉色夹 SZ13 白屏像真实摄影照片一样有立体光影！
  - **小组成员人形纸板立牌（`state.showStandees === true` 时显示）**：
    - 异步加载 `public/standees/standees.json`（失败时回退内置 3 人默认数组）。
    - 为每个组员在实验台后方及左右侧摆一块**真实的纸板立牌（非 3D 人物建模，而是立体平板立牌）**：
      - 正面：薄平板贴透明底成员半身照纹理（若对应 `/standees/memberX.png` 尚不存在或加载失败，自动用 CanvasTexture 绘制一块精致的“白描边剪影 + 成员姓名与分工”纸板占位贴图，绝不报错或显示黑块！）；
      - 厚度与背面：给立牌做约 `5 mm` 的牛皮纸/卡纸边缘厚度 + 浅牛皮纸色背面 + 背后一个小三角形纸板折叠支架，立在浅蓝实验桌面上！
      - **必须保留真实光影**：立牌全部使用 `MeshStandardMaterial`（设 `alphaTest: 0.5`、`roughness: 0.78`、`castShadow = true`、`receiveShadow = true`），使实验室灯光真实照在纸板上并在桌面投出柔和影子，随 45° 视角切换能看到不同组员和纸板侧厚！
- **`"cad_grid"`（白底工程网格风）**：
  - 纯净极浅灰白背景（`#f6f8fb`）+ 清晰的浅冰蓝工程精密网格平面，隐藏人物立牌，适合答辩投影清晰讲解光路。
- **`"dark"`（深色暗室网格风）**：
  - 沉稳深灰蓝暗室背景（`#141b24`）+ 暗色精细网格，隐藏人物立牌，调暗环境光以凸显清晰光路。
- 沿导轨中心高度 `y = mmToWorld(OPTICAL_AXIS_Y_MM)` 绘制一条极淡的虚线主光轴参考线。

### 2. 魔方式 45° 步进视角切换 + 丝滑缓动动画
- 完美实现 `BenchSceneController` 的所有相机方法：
  - `setCameraPreset(preset)`：
    - `'front'`：正视 0°（正对导轨侧面，看光路与刻度最直观）
    - `'front_right_45'`：右斜 +45°（经典 3D 立体观察）
    - `'front_left_45'`：左斜 −45°
    - `'top_oblique'`：3DOptix 风格俯斜总览视角（约 35° 方位角、32° 仰角）
    - `'back'`：180° 背面视角
  - `rotateStep45(delta: -1 | 1)`：像转魔方一样，将当前方位角吸附到最近 45° 倍数再精准增减 `±45°`，并执行 **260ms 平滑球面插值动画**（`easeOutCubic`），不生硬跳变！
  - `focusComponent(componentId)`：将相机焦点平滑移动到选中滑座的导轨位置并适当拉近，方便看清滑座指针与毫米刻度尺！
  - `resetCamera()`：平滑恢复到最佳总览视角（自动适配 `railLengthMm` 长度）。
- 同时集成 `OrbitControls`：支持在空白区域左键/右键旋转、滚轮缩放、平移，且有合理的极角和距离限制（防止钻到地板下面）。

### 3. 丝滑 60 FPS 的 3D 滑座拖拽 + 实时读数悬浮标签
- **性能铁律**：千万不要在 `sync()` 中每次把整个导轨和所有器材全销毁重建！
  - 缓存导轨 Mesh（仅在 `railLengthMm` 变化时重建）。
  - 为每个器材 ID 缓存 Mesh 及其关键外观指纹（`kind|radiusMm|focalLengthMm|heightOffsetMm|lateralOffsetMm|tiltDeg|blocked|lightOn|pattern|selected`），**当仅拖动 `xMm` 时直接修改 `mesh.position.x`，零重建开销，确保拖动像原生软件一样丝滑！**
- **滑座沿导轨 X 轴拖拽**：
  - 鼠标左键点中任意器材并拖动时，暂停 `OrbitControls`，通过射线与过导轨的竖直/水平参考面求交，将鼠标位移实时换算为新 `xMm`：
    - 默认按 **`0.5 mm`** 步进吸附（符合实验导轨 1 mm 分度、0.5 mm 估读习惯）；
    - 按住 `Shift` 键时按 **`0.05 mm`** 超精调步进（方便显微镜精细调焦！）。
  - 实时调用 `callbacks.onMoveComponent(id, snappedXmm)`。
- **点击 vs 拖拽准确区分**：
  - 指针按下到抬起移动距离 `< 5 px` 才视为“点击”：
    - 单击任意器材调用 `callbacks.onSelectComponent(id)`；
    - **单击白屏（`white_screen`）/ 毛玻璃（`ground_glass`）** 自动弹出对应屏幕的放大观察窗 `callbacks.onOpenObserver({ mode: "screen", componentId: id })`；
    - **双击光源物屏（`light_source`）** 弹出自准直回像观察窗 `{ mode: "return", componentId: id }`；
    - **双击任意透镜（`convex_lens` / `concave_lens`）** 弹出透过该目镜的目视观察窗 `{ mode: "eyepiece", componentId: id }`；
    - 点击空白处取消选中（`onSelectComponent(null)`）。
- **悬停高亮 & 3D 位置标签**：
  - 鼠标悬停在器材上切换手型光标并微亮轮廓。
  - 在选中/正在拖动的器材上方（用轻量化 HTML overlay 浮标或 Sprite）实时显示清晰名称与厘米读数（如 `凸透镜 +100mm · 45.00 cm`）。

### 4. 自适应主题的 3D 几何光束 + 白屏实时迷你投影
- **光线渲染**（`optics.rays`）：
  - **严格按背景模式适配光束质感（不要在明亮实验室里画刺眼赛博荧光！）**：
    - 在 `"lab"` / `"cad_grid"` 浅色背景下：采用清晰利落、偏真实几何光学的**细实线/细圆柱光束**（轴上主光朱红 `#d6453a`、物顶端暖琥珀 `#e08b22`、远场平行光天蓝 `#2973b8`、平面镜反射回光青绿 `#188a72`、虚像反向延长线清晰虚线）。
    - 在 `"dark"` 深色背景下：启用柔和发光双层光束（柔和科技青 `#5ce6ff` / 薄荷绿 `#6ff7b8` / 反射暖金 `#ffd166`）。
  - 透明度随 `seg.intensity` 联动，直观体现光阑遮光与半反镜分光。
- **3D 屏幕上的迷你实时投影**（加分亮点！）：
  - 在 `white_screen` / `ground_glass` 模型中查找 `mesh.name === "screen_projection_face"`（或在屏幕迎光侧贴一个极薄的偏移平面），用小尺寸离屏 Canvas（如 128×128）根据 `optics.screens[id]` 实时绘制缩小/放大、正倒、模糊/清晰的发光像投影！这样操作者在 3D 界面拖动滑座时，肉眼就能直接看到白屏上的光斑由糊变清，再点一下就能弹高清放大窗细看！

### 5. 资源释放
- `dispose()` 必须完整清理 `requestAnimationFrame`、`ResizeObserver`、所有事件监听、`OrbitControls`、几何体、材质、贴图和 WebGLRenderer。

---

## 自动执行与提交流程（全自动完成）

1. 执行：
   ```bash
   git fetch origin
   git checkout -B feat/scene-3d origin/main
   ```
2. 完成 `src/scene/` 下全部模块开发并运行全量自检（退出码为 0）：
   ```bash
   npm run check
   ```
3. 执行 `git status`，确认仅修改了 `src/scene/` 下文件。
4. 提交并推送：
   ```bash
   git add src/scene/
   git commit -m "feat(scene): implement 3DOptix-style optical bench scene, 45-deg step camera, drag control, and glowing rays"
   git push -u origin feat/scene-3d
   ```
5. 交活汇报（简洁中文）：列出模块结构、主要视觉与交互特性、`npm run check` 结果、工程假设、推送分支名 `feat/scene-3d`。
