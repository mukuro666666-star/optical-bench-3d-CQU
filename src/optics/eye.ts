import {
  NEAR_POINT_MM as D,
  type BenchComponent,
  type EyepieceImageResult,
} from "../types";
import { focal, lens } from "./trace";

export function observeEye(
  all: BenchComponent[],
  source: BenchComponent | undefined,
  far: boolean,
  brightness: number,
  height: number,
  eyeReliefMm: number,
  rulerDistanceMm?: number,
): EyepieceImageResult | null {
  const lenses = all.filter((c) => lens(c) && (!source || c.xMm > source.xMm));
  const eye = lenses.at(-1);
  if (!eye) return null;
  const targetKind =
    source?.kind === "color_strip"
      ? "color_strip"
      : source?.kind === "grating" || source?.pattern === "micro_grating"
        ? "grating"
        : "arrow_f";
  const result: EyepieceImageResult = {
    eyepieceId: eye.id,
    instrumentMode: source ? "blocked" : "empty",
    statusTitle: source ? "目镜无光" : "缺少物标",
    statusDetail: "检查物标、光源与目镜之间的遮挡。",
    isClear: false,
    visualMagnification: 0,
    virtualImageDistanceMm: Infinity,
    fovHalfAngleRad: 0,
    hasRulerComparison: false,
    targetKind,
    targetUnitMm: height,
    blurMetric: 1,
    brightness,
  };
  if (!source || brightness <= 0) return result;
  const objective = lenses[0],
    fo = focal(objective),
    fe = focal(eye);
  const length = eye.xMm - objective.xMm;
  /* Ray-transfer matrix from the objective entrance to the eye, including
     extra lenses. This stays finite across an intermediate collimated beam. */
  let A = 1,
    B = 0,
    C = 0,
    E = 1,
    x = objective.xMm;
  for (const c of lenses) {
    const gap = c.xMm - x;
    A += gap * C;
    B += gap * E;
    C -= A / focal(c);
    E -= B / focal(c);
    x = c.xMm;
  }
  const u = far
    ? (source.farDistanceMm ?? Infinity)
    : objective.xMm - source.xMm;
  const invU = 1 / u,
    spread = C + E * invU,
    footprint = A + B * invU;
  const v = Math.abs(spread) < 1e-12 ? Infinity : -footprint / spread;
  const eyeFootprint = footprint + eyeReliefMm * spread;
  const angular = Math.abs(eyeFootprint) < 1e-12 ? 0 : (D * invU) / eyeFootprint;
  const transverse = Number.isFinite(v) ? -(B + v * E) * invU : angular;
  const telescope = far && lenses.length >= 2;
  result.instrumentMode = telescope
    ? fe > 0
      ? "kepler"
      : "galileo"
    : lenses.length >= 2 && fo > 0 && fe > 0
      ? "microscope"
      : v > 0 && Number.isFinite(v)
        ? "real_in_air"
        : "magnifier";
  result.virtualImageDistanceMm = v;
  result.tubeLengthMm = length;
  result.visualMagnification = angular;
  if (telescope) {
    const u = source.farDistanceMm ?? Infinity;
    const intermediate = 1 / (1 / fo - 1 / u);
    result.theoryMagnification = -fo / fe;
    result.visualMagnification =
      Math.abs(footprint) < 1e-12 ? 0 : 1 / footprint;
    result.blurMetric = Math.abs(length - intermediate - fe) / Math.abs(fe);
  } else if (result.instrumentMode === "microscope") {
    result.opticalIntervalMm = length - fo - fe;
    result.theoryMagnification = (-D * result.opticalIntervalMm) / (fo * fe);
    result.blurMetric = Math.abs(1 - D / (eyeReliefMm - v));
    result.hasRulerComparison = rulerDistanceMm !== undefined;
    result.rulerDistanceMm = rulerDistanceMm;
  } else {
    result.blurMetric = v < 0 ? Math.max(0, D / -v - 1) : 0;
    if (result.instrumentMode === "real_in_air")
      result.visualMagnification = transverse;
  }
  result.fovHalfAngleRad =
    Math.atan2(eye.radiusMm, Math.max(25, length)) *
    (result.instrumentMode === "galileo" ? 0.55 : 1);
  result.isClear = result.blurMetric <= 0.1;
  const names = {
    kepler: "开普勒望远镜",
    galileo: "伽利略望远镜",
    microscope: "显微镜",
    magnifier: "放大镜",
    real_in_air: "空中实像",
  };
  result.statusTitle =
    names[result.instrumentMode] +
    (result.visualMagnification < 0 ? " · 倒立" : " · 正立");
  result.statusDetail = result.isClear
    ? "已合焦，可读取倍率。"
    : "沿导轨微调镜距，使目视图案清晰。";
  if (result.instrumentMode === "microscope" && Number.isFinite(v) && v < 0)
    result.statusDetail += ` 眼至虚像 ${(eyeReliefMm - v).toFixed(1)} mm。`;
  return result;
}
