# 任务卡 01：3D 核心光学器材建模（导轨、滑座、三爪透镜架、SZ13 白屏）

- **分配给**：WorkBuddy #1（MiniMax M4）
- **目标分支**：`feat/models-core`
- **严格允许修改的文件（仅限这 4 个文件，严禁修改其他任何文件）**：
  1. `src/models/core/rail.ts`
  2. `src/models/core/carriage.ts`
  3. `src/models/core/lens.ts`
  4. `src/models/core/whiteScreen.ts`

---

## ⚠️ 最高铁律（必须严格遵守）

1. **禁止中途向人类提问或等待确认**：不要问任何选择题或需求细节。凡规范未写明的次要外观细节，自行按最接近真实实验室器材与美观度实现，并在最终交活说明的「工程假设」中简述即可。
2. **禁止修改领地外文件**：严禁修改 `src/types.ts`、`src/models/index.ts`、`src/models/materials.ts`、`package.json` 或任何其他目录的文件。如需定制材质（如 CanvasTexture），直接在你负责的 4 个文件内部创建即可。
3. **先读规范与现场照片**：动手前务必先读取 `AGENTS.md`、`docs/SPEC.md`、`src/types.ts`，并查看 `reference_photos/` 下的：
   - `reference_photos/02_bench_led_ruler.jpg`（导轨刻度、米黄滑座、黑色立柱）
   - `reference_photos/03_lens_holders_row.jpg`（黑色大圆环三爪弹簧透镜架）
   - `reference_photos/04_rail_scale_ruler.jpg`（导轨双槽与滑座刻度对齐）
   - `reference_photos/05_white_screen_sz13.jpg`（SZ13 十字刻度白屏与顶部粉色长尾夹）
   - `reference_photos/01_style_3doptix.jpg`（整体金属工业质感参考）

---

## 具体建模规格要求

所有尺寸均以毫米（`mm`）思考，通过 `mmToWorld(mm)` 转换为 Three.js 世界单位（`10 mm = 1 unit`）。
导轨沿 `+X` 从 `0` 到 `railLengthMm`，顶面位于 `y = 0`，标准光轴中心在 `y = mmToWorld(OPTICAL_AXIS_Y_MM)`（即 `180 mm`）。

### 1. `src/models/core/rail.ts` — 保持导出 `buildRailMesh(railLengthMm: number): THREE.Group`
- 还原真实光学实验室双轨槽金属光具座（参照图 2、图 4）：
  - 主体呈工业灰金属截面的长梁（`y ∈ [-58, 0] mm`，`z ∈ [-38, +38] mm`），顶部有两条平行导轨滑槽与中间凹槽。
  - **动态高精度刻度尺贴图（CanvasTexture）**：在导轨面向操作者的 `+Z` 侧斜坡/顶部边条上，按 `railLengthMm` 动态绘制黑底白字毫米/厘米刻度尺（每 `10 mm` 一条大刻度并标厘米数字 `0, 5, 10, 15...`，每 `5 mm` 中刻度，每 `1 mm` 细刻度），确保拉近镜头时能清晰读出毫米数。
  - 两端及底部添加重型金属支撑脚垫与调平底脚。

### 2. `src/models/core/carriage.ts` — 保持导出 `buildCarriageAndPost(heightOffsetMm: number, selected = false): THREE.Group`
- 还原图 2、图 3 中的滑座与升降立柱：
  - **米黄色/黄铜烤漆倒 U 形滑座**（`x` 宽 `72 mm`、`y` 高 `30 mm`、`z` 深 `82 mm`），下沿两侧有包住导轨边缘的折耳。
  - `+Z` 正面中间做一个醒目的**红色/白色三角刻度对齐指针**指向导轨刻度条，旁贴一块小小的红框编号贴纸质感装饰。
  - 侧面加一个**黄铜滚花锁紧旋钮**。
  - 滑座上方立起**黑色阳极氧化粗套筒底座** + 内部**银色/黑色可升降伸缩细立柱**（高度随 `heightOffsetMm` 动态伸长或缩短，保证顶端精准托到 `OPTICAL_AXIS_Y_MM + heightOffsetMm` 下方！）+ 套筒锁紧螺丝。
  - 当 `selected === true` 时，给滑座边缘/底座增加清晰的金色/青色选中发光提示（不要把整个滑座涂成刺眼纯黄，保持金属质感）。

### 3. `src/models/core/lens.ts` — 保持导出 `buildLensMesh(component: BenchComponent, selected = false): THREE.Group`
- 高度还原图 3 中实验室经典的**黑色大圆环三爪弹簧透镜架**：
  - 底座调用 `buildCarriageAndPost(component.heightOffsetMm, selected)`，并把连接杆接到镜架底部。
  - **外框大黑圆环**（半径比镜片半径大约 `18–22 mm`，厚度扎实），环上对称分布 **3 根金属拉力弹簧/细拉杆**（用细圆柱或螺旋环装饰表达）和 **3 个黄铜压紧顶针旋钮**，从外环向内精准夹住中央透明镜片！
  - **真实区分凸透镜与凹透镜曲面（核心！）**：
    - 使用 `THREE.LatheGeometry` 绕光轴生成旋转体再旋转对齐 X 轴：
    - `convex_lens`（凸透镜）：中间厚、边缘薄的双凸球面镜片，透亮浅青色光学玻璃质感；焦距越短，曲面越鼓。
    - `concave_lens`（凹透镜）：中间薄、边缘厚的双凹球面镜片，透亮浅蓝色光学玻璃质感；一眼就能和凸透镜区分开。
  - 镜片中心位于 `(0, mmToWorld(OPTICAL_AXIS_Y_MM + component.heightOffsetMm), mmToWorld(component.lateralOffsetMm))`。

### 4. `src/models/core/whiteScreen.ts` — 保持导出 `buildWhiteScreenMesh(component: BenchComponent, selected = false): THREE.Group`
- 高度还原图 5 中的 **「SZ13 白屏」**：
  - 底座调用 `buildCarriageAndPost(component.heightOffsetMm, selected)`。
  - 黑色硬质背板 + 贴在面向 `-X`（迎光面）的白色刻度面板（宽 `radiusMm * 2`，高略大于宽，如 `1.22` 倍）。
  - **动态 CanvasTexture 十字毫米刻度**：白底黑色高清刻度——水平轴从 `-45` 到 `+45 mm`（每 1 mm 细线、5 mm 中线、10 mm 粗线并标注 `10, 20, 30, 40`），竖直轴从 `-60` 到 `+50 mm` 同样标毫米刻度，左下角印清晰的 `SZ13 白屏` 小字，底部有两颗银色小铆钉。
  - **顶部粉色长尾夹**：在白屏上沿正中用几何体搭一个辨识度极高的粉色长尾夹 + 两个银色金属握柄环（像图 5 那样夹住白纸和黑背板）。
  - **重要**：给白屏迎光面的 Mesh 设置 `mesh.name = "screen_projection_face"`，方便后续 3D 场景模块往上面叠加实时投影！

---

## 自动执行与提交流程（全自动完成）

1. 在项目根目录执行：
   ```bash
   git fetch origin
   git checkout -B feat/models-core origin/main
   ```
2. 编码完成这 4 个文件（注意释放或避免重复无意义创建巨大贴图，可按参数做简单缓存，保持流畅）。
3. 运行全量检查，确保退出码为 0：
   ```bash
   npm run check
   ```
4. 运行 `git status`，确认**只有**上述 4 个文件被修改。若有误改其他文件，立刻用 `git checkout -- <file>` 恢复。
5. 提交并推送到远端分支：
   ```bash
   git add src/models/core/rail.ts src/models/core/carriage.ts src/models/core/lens.ts src/models/core/whiteScreen.ts
   git commit -m "feat(models): build high-detail 3D rail, carriage, spring lens holder, and SZ13 white screen"
   git push -u origin feat/models-core
   ```
6. 交活汇报（简洁中文）：列出修改的 4 个文件、`npm run check` 输出结果、工程假设（2–4 行）、推送分支名 `feat/models-core`。
