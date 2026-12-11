import type * as THREE from "three";

/**
 * 全局物理与 3D 换算常量（所有模块必须引用，严禁硬编码不一致的值）
 * - 物理单位：全部为毫米 (mm)，角度为度 (deg)
 * - 3D 世界单位：1 Three.js unit = 10 mm (= 1 cm)
 */
export const WORLD_SCALE = 0.1;
export const OPTICAL_AXIS_Y_MM = 180;
export const CARRIAGE_TOP_Y_MM = 30;
export const MIN_COMPONENT_GAP_MM = 12;
export const NEAR_POINT_MM = 250; // 人眼明视距离 D = 250 mm

export const mmToWorld = (mm: number): number => mm * WORLD_SCALE;
export const worldToMm = (world: number): number => world / WORLD_SCALE;

/** 12 种第一版支持的光学实验器材 */
export type ComponentKind =
  | "light_source"  // LED 白光源 + 物屏
  | "convex_lens"   // 薄凸透镜（三爪弹簧圆镜架）
  | "concave_lens"  // 薄凹透镜（三爪弹簧圆镜架）
  | "white_screen"  // SZ13 十字刻度白屏
  | "ground_glass"  // 半透明毛玻璃磨砂屏
  | "plane_mirror"  // 方形平面反射镜
  | "half_mirror"   // 45° 半透明反射镜（显微镜测视放大率用）
  | "black_card"    // 黑纸遮光片
  | "aperture"      // 圆环带光阑（可变孔径）
  | "steel_ruler"   // 竖直毫米钢尺
  | "grating"       // 玻璃标尺 / 0.2 mm 光栅（显微镜微小物体）
  | "color_strip";  // 彩条屏（望远镜远处观测目标）

/** 物屏/光源的物标图案 */
export type ObjectPattern = "arrow_f" | "crosshair" | "micro_grating";

/** 导轨上单个已放置的器材实例 */
export type Rail = "main" | "aux";
export type StarterLayout = "empty" | "coaxial" | "single_convex" | "conjugate" | "autocollimation" | "parallel" | "concave_distance" | "concave_auto" | "microscope_base" | "telescope_base" | "galileo";

export interface BenchComponent {
  rail?: Rail;
  id: string;
  kind: ComponentKind;
  /** 显示名称，例如 "凸透镜 f=+100mm" */
  name: string;
  /** 导轨读数位置 (mm)，范围 [0, railLengthMm]，主光沿 +X 传播 */
  xMm: number;
  /** 相对标准光轴中心的竖直高度偏移 (mm)，范围 [-35, +35]，用于等高共轴调节 */
  heightOffsetMm: number;
  /** 相对标准光轴中心的横向偏移 (mm, Z 轴)，固定为 0，保留字段以兼容模型 */
  lateralOffsetMm: number;
  /** 通光/有效半径 (mm)，例如透镜 25 mm、白屏 65 mm、可变光阑 3–25 mm */
  radiusMm: number;

  // --- 透镜专用参数 ---
  /** 焦距 (mm)：凸透镜 > 0，凹透镜 < 0 */
  focalLengthMm?: number;

  // --- 光源/物屏专用参数 ---
  /** 光源是否开启 */
  lightOn?: boolean;
  /** 物标图案 */
  pattern?: ObjectPattern;
  /** 物标特征高度 (mm)，例如常规 F 物标 10 mm，光栅单格 0.2 mm */
  objectHeightMm?: number;

  // --- 平面镜 / 半反镜专用参数 ---
  /** 镜面绕 Z 轴俯仰/绕 Y 轴偏转微调角 (deg)，范围 [-5, +5] */
  tiltDeg?: number;
  /** 是否被黑纸遮挡（自准直复核用） */
  blocked?: boolean;

  // --- 彩条屏 / 远处目标专用参数 ---
  /** 是否按“远处目标”计算（望远镜用）；为 true 时按 farDistanceMm 算等效物距 */
  treatAsFarTarget?: boolean;
  /** 远处目标等效距离 (mm)，例如 5000 mm 或 Infinity */
  farDistanceMm?: number;
  /** 彩条单条宽度 (mm) */
  stripWidthMm?: number;

  // --- 光栅专用参数 ---
  /** 光栅/细刻线每格间距 (mm)，教材默认 0.2 mm */
  gratingPitchMm?: number;
}

/** 3D 场景背景风格模式（默认明亮实验室写实风，可一键切换白底工程网格或深色暗室） */
export type BackgroundMode = "lab" | "cad_grid" | "dark";

/** 实验室写实背景下的小组成员人形纸板立牌配置 */
export interface TeamStandeeSpec {
  id: string;
  name: string;
  role: string;
  /** 图片相对路径，例如 "/standees/member1.png"（未放照片时自动用占位纸板立牌） */
  imageUrl: string;
  /** 摆放位置 [xMm, zMm]（围绕在实验台后方与侧方，不遮挡正面操作） */
  positionMm: [number, number];
  /** 朝向偏角 (deg) */
  rotationYDeg: number;
  /** 立牌高度 (mm)，默认约 380 mm */
  heightMm: number;
}

/** 整个实验台的完整状态（唯一数据源） */
export interface BenchState {
  placingPresetId: string | null;
  auxRailEnabled: boolean;
  auxRailAnchorXMm: number;
  auxRailLengthMm: number;
  /** 光具座导轨总长 (mm)，支持 1000 / 1200 / 1500 / 2000 */
  railLengthMm: number;
  /** 当前导轨上的所有器材 */
  components: BenchComponent[];
  /** 当前选中的器材 ID */
  selectedId: string | null;
  /** 是否在 3D 场景中显示光线束 */
  showRays: boolean;
  /** 光线密度预设 */
  rayDensity: "low" | "medium" | "high";
  /** 当前背景与界面主题模式：默认 lab（明亮实验室写实） */
  backgroundMode: BackgroundMode;
  /** 在 lab 写实背景下是否显示小组成员纸板立牌 */
  showStandees: boolean;
  /** 放大观察弹窗当前查看的目标（null 表示关闭） */
  observerModal: ObserverTarget | null;
}

/** 放大观察窗的目标类型 */
export type ObserverTarget =
  | { mode: "screen"; componentId: string }   // 白屏或毛玻璃成像
  | { mode: "return"; componentId: string }   // 物屏自准直回像
  | { mode: "eyepiece"; componentId: string }; // 透过最后一片透镜目视（放大镜 / 显微镜 / 望远镜）

/** 3D 场景相机视角预设 */
export type CameraPreset =
  | "front"          // 0° 正视
  | "front_right_45" // +45° 右斜视
  | "front_left_45"  // -45° 左斜视
  | "top_oblique"    // 3DOptix 风格俯斜总览
  | "back";          // 180° 背面

/** 3D 空间中的一条物理光线段（单位：mm） */
export interface RaySegment3D {
  /** 起点 [xMm, yMm, zMm]（yMm 相对导轨顶面，光轴在 180） */
  startMm: [number, number, number];
  /** 终点 [xMm, yMm, zMm] */
  endMm: [number, number, number];
  /** 光线类别：正向主光、反射回光、虚像反向延长线 */
  kind: "forward" | "reflected" | "virtual_extension" | "aux_reference";
  /** 光线来源于物点中心(0) 还是物点顶端(1) 或远场平行光(2)，便于上色区分 */
  sourceGroup: 0 | 1 | 2;
  /** 相对光强 [0, 1]，受光阑截断或半反镜衰减影响 */
  intensity: number;
}

/** 单个像屏（白屏或毛玻璃）上的成像计算结果 */
export interface ScreenImageResult {
  componentId: string;
  componentKind: "white_screen" | "ground_glass";
  /** 是否有光到达屏幕 */
  hasLight: boolean;
  /** 状态简述，例如 "清晰 · 倒立 · 缩小实像" */
  statusTitle: string;
  /** 详细操作提示 */
  statusDetail: string;
  /** 像底端（原物轴上点）相对屏幕中心的 Y 偏移 (mm) */
  centerYmm: number;
  /** 像底端相对屏幕中心的 Z 偏移 (mm) */
  centerZmm: number;
  /** 像顶端相对屏幕中心的 Y 偏移 (mm) */
  tipYmm: number;
  /** 横向放大率 m（负值表示倒立） */
  magnification: number;
  /** 弥散斑直径 / 模糊度 (mm)，<= 0.65 mm 视为清晰 */
  blurDiameterMm: number;
  /** 是否清晰 */
  isClear: boolean;
  /** 像是否完整落在屏幕范围内 */
  fitsOnScreen: boolean;
  /** 相对亮度 [0, 1]，受光阑与通光口径影响 */
  brightness: number;
  /** 原物图案类型 */
  pattern: ObjectPattern;
  /** 实测提示：若形成清晰像，给出理论物距/像距参考（仅在观察窗可选折叠查看） */
  idealFocusHintMm?: number;
}

/** 物屏上的自准直回像结果 */
export interface ReturnImageResult {
  sourceId: string;
  hasReturnImage: boolean;
  statusTitle: string;
  statusDetail: string;
  /** 是否检测到反射前为近似平行光（自准直条件达成） */
  isAutocollimated: boolean;
  /** 是否被黑纸或平面镜遮挡拦截 */
  blockedByCard: boolean;
  /** 回像相对原物中心的 Y 偏移 (mm) */
  centerYmm: number;
  /** 回像顶端 Y (mm) */
  tipYmm: number;
  /** 原物高度 (mm) */
  objectHeightMm: number;
  /** 模糊度 (mm) */
  blurDiameterMm: number;
  isClear: boolean;
  magnification: number;
  pattern: ObjectPattern;
}

/** 透过最后一片透镜目视观察的结果（放大镜 / 显微镜 / 望远镜） */
export interface EyepieceImageResult {
  eyepieceId: string;
  /** 自动识别当前光路所处的目视场景类型 */
  instrumentMode: "magnifier" | "microscope" | "kepler" | "galileo" | "real_in_air" | "blocked" | "empty";
  statusTitle: string;
  statusDetail: string;
  /** 虚像（或远场像）是否清晰 */
  isClear: boolean;
  /** 视角正倒与倍率（负值为倒立，正值为正立） */
  visualMagnification: number;
  /** 理论倍率参考（显微镜/望远镜） */
  theoryMagnification?: number;
  /** 最终虚像距目镜的距离 (mm)，负数表示在目镜前方成虚像，Infinity 表示无穷远 */
  virtualImageDistanceMm: number;
  /** 显微镜光学间隔 Δ = L - fo - fe (mm) */
  opticalIntervalMm?: number;
  /** 望远镜镜筒长度 L (mm) */
  tubeLengthMm?: number;
  /** 视野半径内可见的标尺刻度或彩条比例 */
  fovHalfAngleRad: number;
  /** 若存在 45° 半反镜 + 钢尺，表示是否已开启双标尺对比模式 */
  hasRulerComparison: boolean;
  rulerDistanceMm?: number;
  /** 目标图案类型 */
  targetKind: "arrow_f" | "grating" | "color_strip";
  /** 目标基础刻距或高度 (mm) */
  targetUnitMm: number;
  /** 模糊度指标（0 为最清晰，越大越糊） */
  blurMetric: number;
  /** 相对亮度 [0, 1] */
  brightness: number;
}

/** 物理引擎 `evaluateOptics` 的完整输出 */
export interface OpticalHint {
  id: string;
  level: "success" | "info" | "warning";
  title: string;
  detail: string;
}

export interface OpticsResult {
  hints: OpticalHint[];
  /** 供 3D 场景渲染的所有发光光线段 */
  rays: RaySegment3D[];
  /** 每个白屏/毛玻璃 ID 对应的成像结果 */
  screens: Record<string, ScreenImageResult>;
  /** 物屏自准直回像结果（若无光源则为 null） */
  returnImage: ReturnImageResult | null;
  /** 透过最右端透镜目视的观察结果（若无透镜则为 null） */
  eyepieceImage: EyepieceImageResult | null;
  /** 共轴度检查摘要：最大中心高度偏差 (mm) */
  maxCoaxialOffsetMm: number;
  /** 顶部状态栏简要物理提示 */
  summaryText: string;
}

/** 实验记录本中的单条记录 */
export interface ExperimentRecord {
  id: string;
  timestamp: string;
  label: string;
  railLengthMm: number;
  /** 所有器材的读数快照 */
  snapshot: string;
  /** 观察结论（正倒、大小、虚实、倍率等） */
  observation: string;
  /** 用户手填备注或读数 */
  note: string;
}

/** 器材库模板定义（用于左侧器材架一键添加） */
export interface CatalogPreset {
  presetId: string;
  category: "source" | "lens" | "screen" | "mirror" | "accessory";
  label: string;
  shortDesc: string;
  defaults: Omit<BenchComponent, "id" | "xMm">;
}

/** 模块 3（3D 场景控制器）对外暴露给总装和 UI 的标准接口 */
export interface BenchSceneController {
  /** 同步最新实验台状态与物理计算结果，刷新 3D 元件和光束 */
  sync(state: BenchState, optics: OpticsResult): void;
  /** 切换到预设视角 */
  setCameraPreset(preset: CameraPreset): void;
  /** 魔方式步进旋转：delta = -1 向左转 45°，+1 向右转 45° */
  rotateStep45(delta: -1 | 1): void;
  /** 将镜头拉近聚焦到当前选中滑座的导轨刻度处 */
  focusComponent(componentId: string): void;
  /** 复位到默认总览视角 */
  resetCamera(): void;
  /** 释放 WebGL 资源 */
  dispose(): void;
}

/** 3D 场景向主控/UI 发出的交互回调 */
export interface SceneCallbacks {
  onPlace(rail: Rail, xMm: number): void;
  onCancelPlacement(): void;
  onSelectComponent(id: string | null): void;
  onMoveComponent(id: string, newXmm: number): void;
  onOpenObserver(target: ObserverTarget): void;
}

/** 单个 3D 元件模型工厂函数签名（供 models/core 与 models/extra 严格遵守） */
export type ComponentModelBuilder = (component: BenchComponent) => THREE.Group;

/** 主控状态操作接口（供 UI 模块调用，不直接 mutate 状态） */
export interface BenchActions {
  setAuxRailEnabled(enabled: boolean): void;
  setAuxRailAnchor(xMm: number): void;
  cancelPlacement(): void;
  placeAt(rail: Rail, xMm: number): void;
  getState(): BenchState;
  getOptics(): OpticsResult;
  setRailLength(lengthMm: number): void;
  addFromPreset(presetId: string): void;
  duplicateComponent(id: string): void;
  removeComponent(id: string): void;
  selectComponent(id: string | null): void;
  updateComponent(id: string, patch: Partial<BenchComponent>): void;
  setShowRays(show: boolean): void;
  setRayDensity(density: "low" | "medium" | "high"): void;
  setBackgroundMode(mode: BackgroundMode): void;
  setShowStandees(show: boolean): void;
  openObserver(target: ObserverTarget | null): void;
  loadStarterLayout(layout: StarterLayout): void;
  subscribe(listener: (state: BenchState, optics: OpticsResult) => void): () => void;
}
