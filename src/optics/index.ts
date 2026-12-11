import type {
  BenchComponent as Component,
  BenchState,
  OpticsResult,
  OpticalHint,
  RaySegment3D,
  ScreenImageResult,
} from "../types";
import { center, focal, lens, pencil, trace, withinFace, type Ray } from "./trace";
import { observeEye } from "./eye";

interface Spot {
  y: number;
  z: number;
  diameter: number;
  flux: number;
  inside: boolean;
}
function measure(hits: Ray[], c: Component, weight: number): Spot {
  let y = 0,
    z = 0,
    flux = 0,
    received = 0,
    inside = hits.length > 0;
  let minY = Infinity,
    maxY = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const r of hits) {
    const dy = r.y - center(c),
      dz = r.z - c.lateralOffsetMm;
    y += r.power * dy;
    z += r.power * dz;
    flux += r.power;
    minY = Math.min(minY, dy);
    maxY = Math.max(maxY, dy);
    minZ = Math.min(minZ, dz);
    maxZ = Math.max(maxZ, dz);
    const onScreen = withinFace(c, r);
    if (onScreen) received += r.power;
    inside &&= onScreen;
  }
  return {
    y: flux ? y / flux : 0,
    z: flux ? z / flux : 0,
    inside,
    diameter: Math.max(0, maxY - minY, maxZ - minZ),
    flux: Math.min(1, received * weight),
  };
}

function sample(
  source: Component,
  path: Component[],
  target: Component,
  height: number,
  far: boolean,
  end: number,
  outgoing?: Map<string, number[]>,
) {
  const p = pencil(source, path, height, far),
    hits: Ray[] = [],
    mirror: Ray[] = [];
  let blocked = false;
  const rings = 4,
    sectors = 16;
  for (let ring = 0; ring <= rings; ring++) {
    for (let k = 0; k < (ring === 0 ? 1 : sectors); k++) {
      const angle = (k * Math.PI * 2) / sectors;
      const radius = p.radius * Math.sqrt(ring / rings);
      const r = p.launch(
        p.u0 + radius * Math.cos(angle),
        p.v0 + radius * Math.sin(angle),
      );
      trace(r, path, source, end, (c, hit, reverse) => {
        if (outgoing && !reverse && lens(c)) {
          const angles = outgoing.get(c.id) ?? [];
          angles.push(Math.atan(hit.sy));
          outgoing.set(c.id, angles);
        }
        if (c.kind === "plane_mirror") mirror.push({ ...hit });
        if (c.kind === "black_card" || (c.kind === "plane_mirror" && c.blocked))
          blocked = true;
        if (
          c.id === target.id &&
          (target.id === source.id ? reverse : !reverse)
        )
          hits.push({ ...hit });
      });
    }
  }
  const reference = Math.max(25, path.find((c) => lens(c))?.radiusMm ?? 25);
  return {
    spot: measure(
      hits,
      target,
      Math.min(1, (p.radius / reference) ** 2) / (1 + rings * sectors),
    ),
    mirror,
    blocked,
    focus: p.focus.get(target.id),
  };
}

export function evaluateOptics(state: BenchState): OpticsResult {
  const sorted = state.components
    .filter(c => c.rail !== "aux")
    .map(c => c.lateralOffsetMm ? { ...c, lateralOffsetMm: 0 } : c)
    .sort((a, b) => a.xMm - b.xMm);
  const led = sorted.find(
    (c) => c.kind === "light_source" && c.lightOn !== false,
  );
  const strip = sorted[0]?.kind === "color_strip" ? sorted[0] : undefined;
  const grating =
    led && sorted.find((c) => c.kind === "grating" && c.xMm > led.xMm);
  let source = strip ?? led;
  let illumination = source ? 1 : 0;
  let incoming: OpticsResult | undefined;
  if (!strip && grating && led) {
    const receiver = { ...grating, kind: "white_screen" as const };
    incoming = evaluateOptics({
      ...state,
      components: [...sorted.filter((c) => c.xMm < grating.xMm), receiver],
    });
    const received = incoming.screens[grating.id].brightness;
    if (received > 0) {
      source = grating;
      illumination = received;
    } else incoming = undefined;
  }
  const far = !!strip && strip.treatAsFarTarget !== false;
  const path = sorted.filter((c) => source && c.xMm > source.xMm);
  const height = Math.max(
    1e-6,
    grating && source === grating
      ? (grating.gratingPitchMm ?? 0.2)
      : (source?.stripWidthMm ?? source?.objectHeightMm ?? 10),
  );
  const pattern =
    source?.kind === "grating"
      ? "micro_grating"
      : (source?.pattern ?? "arrow_f");
  const end = state.railLengthMm;
  const rays: RaySegment3D[] = incoming?.rays.slice() ?? [];
  if (source && illumination && state.showRays) {
    const n = { low: 3, medium: 5, high: 7 }[state.rayDensity];
    for (const h of [0, height]) {
      const p = pencil(source, path, h, far);
      for (let k = 0; k < n; k++) {
        const pupilHeight = (2 * k / (n - 1) - 1) * 0.88 * p.radius;
        const r = p.launch(p.u0 + pupilHeight, 0);
        const add = (a: Ray, b: Ray, kind: RaySegment3D["kind"]) =>
          rays.push({
            startMm: [a.x, a.y, a.z],
            endMm: [b.x, b.y, b.z],
            kind,
            sourceGroup: far ? 2 : h ? 1 : 0,
            intensity: a.power * illumination,
          });
        trace(
          r,
          path,
          source,
          end,
          () => {},
          (a, b, kind) => {
            add(a, b, kind);
            if (kind === "forward" && a.x === p.lastLensX && p.focusX < a.x) {
              const dx = Math.max(
                p.focusX - a.x,
                -600 / Math.hypot(1, a.sy, a.sz),
              );
              add(
                a,
                { ...a, x: a.x + dx, y: a.y + dx * a.sy, z: a.z + dx * a.sz },
                "virtual_extension",
              );
            }
          },
        );
      }
    }
  }
  const screens: Record<string, ScreenImageResult> = {};
  for (const c of sorted) {
    if (c.kind !== "white_screen" && c.kind !== "ground_glass") continue;
    if (incoming?.screens[c.id]) {
      screens[c.id] = incoming.screens[c.id];
      continue;
    }
    const prefix = path.slice(0, path.indexOf(c) + 1);
    const read = (h: number) =>
      source && illumination && prefix.length
        ? sample(source, prefix, c, h, far, end)
        : undefined;
    const bottom = read(0),
      top = read(height);
    const a = bottom?.spot,
      b = top?.spot;
    const brightness = (illumination * ((a?.flux ?? 0) + (b?.flux ?? 0))) / 2;
    const fitsOnScreen = !!a?.inside && !!b?.inside;
    const blur = Math.max(a?.diameter ?? 0, b?.diameter ?? 0);
    const focus = bottom?.focus;
    const realFocus = focus !== undefined && Number.isFinite(focus) &&
      focus > (prefix.filter(lens).at(-1)?.xMm ?? Infinity);
    const isClear = realFocus && brightness > 0 && blur <= 0.65;
    const m = ((b?.y ?? 0) - (a?.y ?? 0)) / height;
    const size = Math.abs(Math.abs(m) - 1) < 0.02 ? "等大" : Math.abs(m) > 1 ? "放大" : "缩小";
    screens[c.id] = {
      componentId: c.id,
      componentKind: c.kind,
      hasLight: brightness > 0,
      statusTitle: !brightness
        ? "无光到达"
        : isClear
          ? "清晰 · " + (m < 0 ? "倒立" : "正立") + size + "实像"
          : "尚未合焦",
      statusDetail: isClear
        ? fitsOnScreen ? "可读取像高和滑座刻度。" : "像较大，可缩小观察窗查看全貌。部分像超出物理屏面。"
        : "检查遮挡，移动像屏并调节共轴高度。",
      centerYmm: a?.y ?? 0,
      centerZmm: a?.z ?? 0,
      tipYmm: b?.y ?? 0,
      magnification: m,
      blurDiameterMm: blur,
      fitsOnScreen,
      isClear,
      brightness,
      pattern,
      idealFocusHintMm: Number.isFinite(bottom?.focus)
        ? bottom?.focus
        : undefined,
    };
  }
  let returnImage: OpticsResult["returnImage"] = null;
  if (source && !strip) {
    const mirrorIndex = path.findIndex((c) => c.kind === "plane_mirror");
    const prefix = path.slice(0, mirrorIndex + 1);
    const read = (h: number) =>
      illumination && prefix.length
        ? sample(source, prefix, source, h, far, end)
        : undefined;
    const a = read(0),
      b = read(height);
    const hasReturnImage = !!(
      a?.spot.flux &&
      b?.spot.flux &&
      a.spot.inside &&
      b.spot.inside
    );
    const blockedByCard = !hasReturnImage && !!(a?.blocked || b?.blocked);
    const spread = (key: "sy" | "sz") => {
      const values = a?.mirror.map((r) => r[key]) ?? [];
      return values.length
        ? Math.max(...values) - Math.min(...values)
        : Infinity;
    };
    const blur = Math.max(a?.spot.diameter ?? 0, b?.spot.diameter ?? 0);
    returnImage = {
      sourceId: source.id,
      hasReturnImage,
      blockedByCard,
      isAutocollimated:
        hasReturnImage && Math.hypot(spread("sy"), spread("sz")) < 0.004,
      isClear: hasReturnImage && blur <= 0.65,
      centerYmm: a?.spot.y ?? 0,
      tipYmm: b?.spot.y ?? 0,
      objectHeightMm: height,
      blurDiameterMm: blur,
      magnification: ((b?.spot.y ?? 0) - (a?.spot.y ?? 0)) / height,
      pattern,
      statusTitle: blockedByCard
        ? "回光被遮挡"
        : hasReturnImage
          ? "物屏收到回像"
          : "未见回像",
      statusDetail: "调节镜面倾角与透镜位置，使倒立回像清晰。",
    };
  }
  const exit: Component = {
    ...(source ?? sorted[0]),
    id: "",
    kind: "steel_ruler",
    xMm: end,
    heightOffsetMm: 0,
    lateralOffsetMm: 0,
    radiusMm: Infinity,
  };
  const lastLens = path.filter(lens).at(-1);
  const splitters = sorted.filter(c => c.kind === "half_mirror" &&
    c.xMm > (lastLens?.xMm ?? -Infinity));
  const aligned = state.auxRailEnabled ? splitters.find(c =>
    !c.blocked && Math.abs(c.xMm - state.auxRailAnchorXMm) <= 40) : undefined;
  const splitter = aligned ?? splitters[0];
  const eyeX = splitter
    ? Math.max(splitter.xMm, aligned ? state.auxRailAnchorXMm : splitter.xMm) + 25
    : lastLens?.xMm ?? end;
  const outgoing = new Map<string, number[]>();
  if (source) sample(source, path, exit, 0, far, end, outgoing);
  const eyePath = path.filter(c => c.xMm <= eyeX);
  const flux = source && lastLens
    ? sample(source, eyePath, exit, 0, far, eyeX).spot.flux * illumination : 0;
  const reference = foldedReference(state, sorted, splitter, eyeX);
  if (reference && state.showRays) rays.push(...reference.rays);
  const eyepieceImage = observeEye(sorted, source, far, flux, height,
    lastLens ? eyeX - lastLens.xMm : 0, reference?.rulerDistanceMm);
  const maxCoaxialOffsetMm = sorted.reduce(
    (n, c) => Math.max(n, Math.abs(c.heightOffsetMm)), 0,
  );
  const hints: OpticalHint[] = [];
  function hint(id: string, level: OpticalHint["level"], title: string, detail: string) {
    hints.push({ id, level, title, detail });
  }
  if (returnImage?.blockedByCard) {
    hint("blocked-return", "info", "黑纸遮挡复核生效", "平面镜回像已消失。");
  } else if (returnImage?.isAutocollimated && returnImage.isClear &&
    Math.abs(returnImage.magnification + 1) < 0.05) {
    hint("autocollimation", "success", "自准直法已合焦",
      path.filter(lens).length === 1 ? "当前物距 u ≈ f，回像倒立等大。" : "透镜组出射平行光，回像倒立等大。");
  }
  if (eyepieceImage?.isClear) {
    const eye = eyepieceImage;
    if (eye.instrumentMode === "microscope" && eye.hasRulerComparison &&
      Math.abs((eye.opticalIntervalMm ?? 0) - 160) <= 3 &&
      Math.abs((eye.rulerDistanceMm ?? 0) - 250) <= 15)
      hint("microscope", "success", "显微镜双尺对准", "光学间隔约 160 mm，虚像和折光钢尺均接近明视距离。");
    if (eye.instrumentMode === "kepler" || eye.instrumentMode === "galileo")
      hint("telescope", "success", "望远镜已合焦", "镜筒间距与目标距离匹配，可比较目视倍率。");
  }
  const sharp = Object.values(screens).find(s => s.isClear);
  if (sharp) hint("screen-focus", "success", sharp.statusTitle.replace("清晰", "精准合焦"), sharp.statusDetail);
  const collimated = [...outgoing.values()].map(angles =>
    angles.length >= 2 ? Math.max(...angles) - Math.min(...angles) : Infinity
  ).find(spread => spread < 0.004);
  if (collimated !== undefined) hint("collimated", "success", "平行光已达成",
    collimated < 1e-9 ? "同一物点出射光线严格平行。" : "同一物点出射角跨度低于 0.004 rad。");
  if (lastLens?.kind === "convex_lens" && path.filter(lens).length === 1 &&
    source && !far && lastLens.xMm - source.xMm < focal(lastLens) && outgoing.has(lastLens.id))
    hint("virtual-image", "info", "焦点以内（虚像区）", "像屏无实像，打开目视窗可观察正立放大虚像。");
  if (sorted.length >= 2) {
    if (maxCoaxialOffsetMm >= 2) hint("alignment", "warning", "请调节共轴高度", "检查器材中心相对导轨光轴的高度。");
    else if (maxCoaxialOffsetMm === 0) hint("alignment", "info", "等高共轴", "主导轨器材中心均位于标准光轴。");
  }
  return {
    hints: hints.slice(0, 3),
    rays,
    screens,
    returnImage,
    eyepieceImage,
    maxCoaxialOffsetMm,
    summaryText:
      Object.values(screens).at(-1)?.statusTitle ??
      eyepieceImage?.statusTitle ??
      returnImage?.statusTitle ??
      "请放置光源与光学器材",
  };
}

function foldedReference(state: BenchState, main: Component[], splitter: Component | undefined, eyeX: number) {
  if (!state.auxRailEnabled || !splitter || splitter.blocked ||
    Math.abs((splitter.tiltDeg ?? 45) - 45) > 1e-6 ||
    Math.abs(splitter.xMm - state.auxRailAnchorXMm) > 40) return;
  const aux = state.components.filter(c => c.rail === "aux").sort((a, b) => a.xMm - b.xMm);
  // Work outwards from the junction. The nearest opaque face is the visible reference.
  const face = aux.find(c => ["steel_ruler", "light_source", "white_screen", "black_card", "plane_mirror"].includes(c.kind));
  if (!face || face.kind === "black_card" || face.kind === "plane_mirror" ||
      face.kind === "light_source" && face.lightOn === false) return;
  if (main.some(c => c.xMm > splitter.xMm && c.xMm <= eyeX &&
    ["black_card", "white_screen", "plane_mirror"].includes(c.kind))) return;

  // In plan view the 45° surface satisfies z = x - splitter.xMm.
  // Thus an offset junction still gives a +Z incident and a +X reflected ray.
  const x = state.auxRailAnchorXMm;
  const y = center(face);
  if (Math.abs(y - center(splitter)) > splitter.radiusMm) return;
  const corner: [number, number, number] = [x, y, x - splitter.xMm];
  const rays: RaySegment3D[] = [
    { startMm: [x, y, -face.xMm], endMm: corner, kind: "aux_reference", sourceGroup: 2, intensity: 1 },
    { startMm: corner, endMm: [eyeX, y, corner[2]], kind: "aux_reference", sourceGroup: 2, intensity: 0.35 },
  ];
  return { rays, rulerDistanceMm: face.kind === "steel_ruler" ? face.xMm + eyeX - splitter.xMm : undefined };
}
