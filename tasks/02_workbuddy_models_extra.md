# 任务卡 02：3D 扩展光学器材建模（光源物屏、平面镜/半反镜、钢尺、光栅、毛玻璃、光阑、彩条屏）

- **分配给**：WorkBuddy #2（MiniMax M4）
- **目标分支**：`feat/models-extra`
- **严格允许修改的文件（仅限这 7 个文件，严禁修改其他任何文件）**：
  1. `src/models/extra/lightSource.ts`
  2. `src/models/extra/mirror.ts`
  3. `src/models/extra/ruler.ts`
  4. `src/models/extra/grating.ts`
  5. `src/models/extra/groundGlass.ts`
  6. `src/models/extra/aperture.ts`
  7. `src/models/extra/colorStrip.ts`

---

## ⚠️ 最高铁律（必须严格遵守）

1. **禁止中途向人类提问或等待确认**：不要问任何选择题。未注明的次要外观细节请自行按实验室真实器材和工业美观度决定，并在交活汇报的「工程假设」中简述。
2. **禁止修改领地外文件**：严禁修改 `src/types.ts`、`src/models/index.ts`、`src/models/core/*`、`src/models/materials.ts`、`package.json` 等任何其他文件。底座统一调用已导出的 `buildCarriageAndPost(component.heightOffsetMm, selected)`。
3. **先读规范与现场照片**：动手前先读取 `AGENTS.md`、`docs/SPEC.md`、`src/types.ts`，并查看 `reference_photos/` 下的：
   - `reference_photos/02_bench_led_ruler.jpg`（亚克力 LED 支架 + 竖直钢尺）
   - `reference_photos/03_lens_holders_row.jpg`（黑色带夹子物屏板）
   - `reference_photos/04_rail_scale_ruler.jpg`（钢尺与平面镜比例）
   - `reference_photos/06_plane_mirror.jpg`（黑框方形平面反射镜 + 顶部粉色长尾夹）

---

## 具体建模规格要求

所有尺寸通过 `mmToWorld(mm)` 转换（`10 mm = 1 unit`），光沿 `+X` 传播，光轴标准中心高度 `OPTICAL_AXIS_Y_MM = 180 mm`。

### 1. `src/models/extra/lightSource.ts` — 保持导出 `buildLightSourceMesh(component: BenchComponent, selected = false): THREE.Group`
- 还原图 2 的**透明亚克力 LED 支架** + 图 3 的**黑色物屏板**：
  - 左侧（`-X` 方向约 `-22 mm`）：一根透明亚克力折弯支架 + 小型电路板芯片 + 发光白/冷蓝 LED 灯珠（`component.lightOn !== false` 时发亮带柔和发光球，`lightOn === false` 时熄灭）+ 一条细黑电源线垂向滑座。
  - 中央（`x = 0`）：黑色物屏板（约 `105 × 105 mm`）带顶部小夹子，中心开一个透光图案窗口，用 CanvasTexture 随 `component.pattern` 渲染清晰的发光图案：
    - `'arrow_f'`：高对比度发光字母 **F**（带向上箭头特征，一眼看出上下左右正倒翻转！）
    - `'crosshair'`：发光十字叉丝
    - `'micro_grating'`：发光微小刻线背光窗
  - 迎向 `+X` 方向为出光面，确保光源开启时物标图案自发光清晰可见。

### 2. `src/models/extra/mirror.ts` — 保持导出 `buildMirrorMesh(component: BenchComponent, selected = false): THREE.Group`
- 当 `component.kind === "plane_mirror"`（参照图 6）：
  - 黑色金属细边框 + 高金属度低粗糙度方形镜面（尺寸 `radiusMm * 2`），顶部配一个与图 6 一致的粉色长尾夹 + 银色握柄环。
  - 整体随 `component.tiltDeg` 绕 Y 轴微调偏转。
  - **遮挡黑纸状态**：当 `component.blocked === true` 时，在镜面迎光侧（`-X` 侧紧贴处）渲染一张哑光黑纸遮光板（带顶部夹子），直观表明平面镜已被黑纸遮挡！
- 当 `component.kind === "half_mirror"`（45° 半透明反射镜，用于显微镜测倍率）：
  - 精致黑色金属细框 + 半透明镀膜玻璃片，按 `component.tiltDeg ?? 45` 倾斜 45° 安装，边缘清晰可见光学镀膜反光感。

### 3. `src/models/extra/ruler.ts` — 保持导出 `buildSteelRulerMesh(component: BenchComponent, selected = false): THREE.Group`
- 还原图 2、图 4 中的**竖直不锈钢毫米尺**：
  - 银灰色金属拉丝竖直长尺（高 `260 mm`、宽 `28 mm`、厚 `2.5 mm`），通过侧方黑色锁紧夹具与黄铜旋钮固定在立柱上。
  - 双面使用高清 CanvasTexture 绘制毫米与厘米刻度线及清晰数字（`0, 5, 10, 15, 20, 25 cm`，红字或黑字标明厘米数）。

### 4. `src/models/extra/grating.ts` — 保持导出 `buildGratingMesh(component: BenchComponent, selected = false): THREE.Group`
- 显微镜微小观测物「0.2 mm 玻璃标尺 / 光栅」：
  - 黑色圆形或矩形金属载片框 + 中央透明玻璃载片，玻片中央区域绘制精细的微米/0.2 mm 标尺蚀刻线条纹理与标签字样 `0.2mm`。

### 5. `src/models/extra/groundGlass.ts` — 保持导出 `buildGroundGlassMesh(component: BenchComponent, selected = false): THREE.Group`
- 「毛玻璃（磨砂屏）」：
  - 黑色铝边框 + 半透明磨砂玻璃板（使用带细微磨砂噪点与淡十字参考线的 CanvasTexture + `MeshPhysicalMaterial` 半透明高粗糙度质感），让它与不透明白屏一眼区分开。
  - 迎光面 Mesh 设置 `mesh.name = "screen_projection_face"`。

### 6. `src/models/extra/aperture.ts` — 保持导出 `buildApertureOrCardMesh(component: BenchComponent, selected = false): THREE.Group`
- 当 `component.kind === "aperture"`（圆环带可变光阑）：
  - 黑色外圆环座 + **8 片交错排列的深灰金属虹膜光阑叶片**，中心圆形通光孔径真实跟随 `component.radiusMm`（3–30 mm）实时放大缩小，外环配一个可拨动的小黄铜调节拨杆。
- 当 `component.kind === "black_card"`（黑纸遮光片）：
  - 哑光深黑硬卡纸板（`radiusMm * 2`）+ 顶部银色长尾夹，侧面印极淡灰字 `遮光黑纸` 便于识别。

### 7. `src/models/extra/colorStrip.ts` — 保持导出 `buildColorStripMesh(component: BenchComponent, selected = false): THREE.Group`
- 望远镜观测用「彩条屏」：
  - 黑色背板 + 高对比度等宽彩色竖条纹 CanvasTexture（红、橙、黄、绿、青、蓝、紫循环排列，每条带清晰边界黑线与顶部编号 `-4..+4`），便于通过望远镜观察放大倍率和正倒翻转。

---

## 自动执行与提交流程（全自动完成）

1. 在项目根目录执行：
   ```bash
   git fetch origin
   git checkout -B feat/models-extra origin/main
   ```
2. 完成上述 7 个文件的精细建模。
3. 运行全量自检，确保退出码为 0：
   ```bash
   npm run check
   ```
4. 运行 `git status`，确认**只有**上述 7 个文件被修改。若误改其他文件，立刻 `git checkout -- <file>` 恢复。
5. 提交并推送到远端分支：
   ```bash
   git add src/models/extra/lightSource.ts src/models/extra/mirror.ts src/models/extra/ruler.ts src/models/extra/grating.ts src/models/extra/groundGlass.ts src/models/extra/aperture.ts src/models/extra/colorStrip.ts
   git commit -m "feat(models): build 3D LED source, mirror, half-mirror, ruler, grating, ground glass, aperture, and color strip"
   git push -u origin feat/models-extra
   ```
6. 交活汇报（简洁中文）：改了哪 7 个文件、`npm run check` 结果、工程假设、推送分支名 `feat/models-extra`。
