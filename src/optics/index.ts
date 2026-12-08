import {
  OPTICAL_AXIS_Y_MM,
  type BenchState,
  type OpticsResult,
  type RaySegment3D,
  type ScreenImageResult
} from "../types";

/**
 * 3D 光学物理计算引擎入口（ChatGPT Pro 领地）
 * 当前为底座占位实现：仅支持基础薄透镜单次近轴检查，待 Pro 任务替换升级为完整 3D 光线追迹引擎。
 */
export function evaluateOptics(state: BenchState): OpticsResult {
  const sorted = [...state.components].sort((a, b) => a.xMm - b.xMm);
  const maxCoaxialOffsetMm = sorted.reduce(
    (max, item) => Math.max(max, Math.abs(item.heightOffsetMm), Math.abs(item.lateralOffsetMm)),
    0
  );

  const rays: RaySegment3D[] = [];
  const screens: Record<string, ScreenImageResult> = {};

  const source = sorted.find(c => c.kind === "light_source" || c.kind === "color_strip");
  if (source && (source.kind !== "light_source" || source.lightOn !== false)) {
    const startY = OPTICAL_AXIS_Y_MM + source.heightOffsetMm;
    const startZ = source.lateralOffsetMm;
    const endX = sorted.at(-1)?.xMm ?? state.railLengthMm;
    rays.push({
      startMm: [source.xMm, startY, startZ],
      endMm: [Math.max(endX, source.xMm + 50), startY, startZ],
      kind: "forward",
      sourceGroup: 0,
      intensity: 1
    });
  }

  for (const item of sorted) {
    if (item.kind === "white_screen" || item.kind === "ground_glass") {
      screens[item.id] = {
        componentId: item.id,
        componentKind: item.kind,
        hasLight: Boolean(source),
        statusTitle: source ? "占位成像（待物理引擎升级）" : "无光源",
        statusDetail: "物理引擎模块接管后将实时计算精确成像、模糊度与放大率。",
        centerYmm: 0,
        centerZmm: 0,
        tipYmm: -6,
        magnification: -0.5,
        blurDiameterMm: 0.2,
        isClear: Boolean(source),
        fitsOnScreen: true,
        brightness: 0.9,
        pattern: source?.pattern ?? "arrow_f"
      };
    }
  }

  return {
    rays,
    screens,
    returnImage: null,
    eyepieceImage: null,
    maxCoaxialOffsetMm,
    summaryText: `底座骨架就绪 · 当前共 ${sorted.length} 件器材 · 最大共轴偏差 ${maxCoaxialOffsetMm.toFixed(1)} mm`
  };
}
