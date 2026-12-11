import {
  OPTICAL_AXIS_Y_MM,
  type BenchComponent as Component,
  type RaySegment3D,
} from "../types";

export const center = (c: Component) => OPTICAL_AXIS_Y_MM + c.heightOffsetMm;
export const lens = (c: Component) =>
  c.kind === "convex_lens" || c.kind === "concave_lens";
export const focal = (c: Component) => {
  const f = c.focalLengthMm ?? (c.kind === "concave_lens" ? -100 : 100);
  return Math.abs(f) < 1e-8 ? (f < 0 ? -1 : 1) * 1e-8 : f;
};
export interface Ray {
  x: number;
  y: number;
  z: number;
  sy: number;
  sz: number;
  power: number;
}
export function advance(r: Ray, x: number, dir = 1) {
  const d = dir * (x - r.x);
  r.y += d * r.sy;
  r.z += d * r.sz;
  r.x = x;
}
function bend(r: Ray, c: Component) {
  r.sy -= (r.y - center(c)) / focal(c);
  r.sz -= (r.z - c.lateralOffsetMm) / focal(c);
}
export type Visit = (c: Component, r: Ray, reverse: boolean) => void;
export function withinFace(c: Component, ray: Ray) {
  const dy = Math.abs(ray.y - center(c));
  const dz = Math.abs(ray.z - c.lateralOffsetMm);
  if (c.kind === "white_screen" || c.kind === "ground_glass") {
    const halfHeight = c.radiusMm * (c.kind === "white_screen" ? 1.22 : 1);
    return dy <= halfHeight + 1e-8 && dz <= c.radiusMm + 1e-8;
  }
  return Math.hypot(dy, dz) <= c.radiusMm + 1e-8;
}
export function trace(
  ray: Ray,
  path: Component[],
  source: Component,
  end: number,
  visit: Visit,
  segment?: (a: Ray, b: Ray, kind: RaySegment3D["kind"]) => void,
) {
  let dir = 1;
  const travel = (x: number) => {
    const before = { ...ray };
    advance(ray, x, dir);
    segment?.(before, ray, dir === 1 ? "forward" : "reflected");
  };
  for (let i = 0; i >= 0 && i < path.length; i += dir) {
    const c = path[i];
    travel(c.xMm);
    const inside = withinFace(c, ray);
    if (
      (lens(c) || c.kind === "aperture" || c.kind === "plane_mirror") &&
      !inside
    )
      return;
    if (c.kind === "black_card" && inside) {
      visit(c, ray, dir < 0);
      return;
    }
    if (lens(c)) {
      bend(ray, c);
      visit(c, ray, dir < 0);
    }
    if (c.kind === "white_screen" || c.kind === "ground_glass") {
      visit(c, ray, dir < 0);
      if (c.kind === "white_screen") return;
      if (inside) ray.power *= 0.75;
    } else if (c.kind === "plane_mirror") {
      visit(c, ray, false);
      if (c.blocked) return;
      dir = -1;
      ray.sy += (2 * (c.tiltDeg ?? 0) * Math.PI) / 180;
    } else if (c.kind === "half_mirror" && inside) {
      if (c.blocked) return;
      ray.power *= 0.65;
    }
  }
  travel(dir < 0 ? source.xMm : end);
  visit(
    dir < 0 ? source : { ...source, id: "", kind: "steel_ruler" },
    ray,
    dir < 0,
  );
}

// Parameterize the incident pencil by its intercept on the first optical plane.
// Every circular stop maps back to a disk in these coordinates. Sampling the
// smallest disk resolves even a tiny iris without increasing the ray count.
export function pencil(
  source: Component,
  path: Component[],
  height: number,
  far: boolean,
) {
  const first = path.find((c) => lens(c) || c.kind === "aperture") ?? path[0];
  const distance = Math.max(
    1e-6,
    (first?.xMm ?? source.xMm + 100) - source.xMm,
  );
  const objectDistance = far ? (source.farDistanceMm ?? Infinity) : distance;
  const angle = far
    ? -height /
      (Number.isFinite(objectDistance) ? Math.max(1, objectDistance) : 5000)
    : 0;
  const launch = (u: number, v: number): Ray => {
    const sy = far ? angle + u / objectDistance : (u - height) / distance;
    const sz = far ? v / objectDistance : v / distance;
    return {
      x: source.xMm,
      y: center(source) + (far ? u - distance * sy : height),
      z: source.lateralOffsetMm + (far ? v - distance * sz : 0),
      sy,
      sz,
      power: 1,
    };
  };
  const chief = launch(0, 0),
    edge = launch(1, 0);
  let radius = Infinity,
    u0 = 0,
    v0 = 0;
  const focus = new Map<string, number>();
  const spreads = new Map<string, number>();
  let slopePerMm = Infinity;
  let lastLensX: number | undefined,
    focusX = Infinity;
  for (const c of path) {
    advance(chief, c.xMm);
    advance(edge, c.xMm);
    const scale = edge.y - chief.y;
    if (
      (lens(c) || c.kind === "aperture" || c.kind === "plane_mirror") &&
      Math.abs(scale) > 1e-10
    ) {
      const limit = c.radiusMm / Math.abs(scale);
      if (limit < radius) {
        radius = limit;
        u0 = (center(c) - chief.y) / scale;
        v0 = (c.lateralOffsetMm - chief.z) / scale;
      }
    }
    if (lens(c)) {
      bend(chief, c);
      bend(edge, c);
      const spread = edge.sy - chief.sy;
      slopePerMm = Math.abs(spread);
      focusX = Math.abs(spread) < 1e-10 ? Infinity : c.xMm - scale / spread;
      lastLensX = c.xMm;
    }
    focus.set(c.id, focusX);
    spreads.set(c.id, slopePerMm);
    if (c.kind === "white_screen" || c.kind === "plane_mirror") break;
  }
  if (!Number.isFinite(radius)) radius = 25;
  // Convert the slope difference per millimetre into the full pupil spread.
  for (const [id, spread] of spreads) {
    if (2 * radius * spread < 1e-4) focus.set(id, Infinity);
  }
  if (2 * radius * slopePerMm < 1e-4) focusX = Infinity;
  return { launch, radius, u0, v0, focus, focusX, lastLensX };
}
