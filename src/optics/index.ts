import type {
  BenchComponent as Component,
  BenchState,
  OpticsResult,
  RaySegment3D,
  ScreenImageResult,
} from "../types";
import { center, lens, pencil, trace, type Ray } from "./trace";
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
    const onScreen = Math.hypot(dy, dz) <= c.radiusMm + 1e-8;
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
  const sorted = [...state.components].sort((a, b) => a.xMm - b.xMm);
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
        const angle = ((k - 1) * 2 * Math.PI) / (n - 1) + 0.38;
        const radius = k ? p.radius * 0.98 : 0;
        const r = p.launch(
          p.u0 + radius * Math.cos(angle),
          p.v0 + radius * Math.sin(angle),
        );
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
    const isClear = brightness > 0 && fitsOnScreen && blur <= 0.65;
    const m = ((b?.y ?? 0) - (a?.y ?? 0)) / height;
    screens[c.id] = {
      componentId: c.id,
      componentKind: c.kind,
      hasLight: brightness > 0,
      statusTitle: !brightness
        ? "无光到达"
        : isClear
          ? "清晰 · " + (m < 0 ? "倒立" : "正立") + "实像"
          : "离焦或像超出屏幕",
      statusDetail: isClear
        ? "可读取像高和滑座刻度。"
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
  const flux =
    source && illumination
      ? sample(source, path, exit, 0, far, end).spot.flux * illumination
      : 0;
  const eyepieceImage = observeEye(sorted, source, far, flux, height);
  const maxCoaxialOffsetMm = sorted.reduce(
    (n, c) => Math.max(n, Math.hypot(c.heightOffsetMm, c.lateralOffsetMm)),
    0,
  );
  return {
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
