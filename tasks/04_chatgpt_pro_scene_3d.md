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

### 1. 工业级光学实验室 3D 舞台（对标 3DOptix 视觉质感）
- 深蓝灰科技风实验室环境背景 + 细密精密网格工作台面（导轨下方略带金属反光地板感）。
- 三点布光（主定向光带清晰柔和阴影 PCFSoftShadowMap + 暖冷补光 + 半球环境光），开启 `ACESFilmicToneMapping`，让金属导轨、黄铜滑座和光学玻璃有立体层次感。
- 沿导轨中心高度 `y = mmToWorld(OPTICAL_AXIS_Y_MM)` 绘制一条极淡的虚线主光轴参考线（方便用户做等高共轴时用肉眼比对中心高度）。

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

### 4. 高颜值 3D 发光光束 + 白屏实时迷你投影
- **发光光束渲染**（`optics.rays`）：
  - 用双层视觉（实心高亮相位核心细管/线 + 外层柔和 `AdditiveBlending` 半透明光晕），按光线类型配色：
    - `forward` + `sourceGroup === 0`（轴上点）：明亮科技青蓝 `#5ce6ff`
    - `forward` + `sourceGroup === 1`（物顶端）：清透薄荷绿 `#6ff7b8`
    - `forward` + `sourceGroup === 2`（远场平行光）：柔和天蓝 `#78b4ff`
    - `reflected`（平面镜反射回光）：暖琥珀金 `#ffd166`
    - `virtual_extension`（虚像反向延长线）：淡紫/青色清晰虚线（`THREE.LineDashedMaterial`）
  - 透明度与 `seg.intensity` 联动，直观体现光阑遮光与半反镜分光。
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
