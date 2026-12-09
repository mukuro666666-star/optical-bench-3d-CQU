import { expect, it } from "vitest";
import { CATALOG_PRESETS } from "../../catalog";
import type { BenchComponent, BenchState } from "../../types";
import { evaluateOptics } from "../index";

function part(
  id: string,
  xMm: number,
  patch: Partial<BenchComponent> = {},
): BenchComponent {
  return {
    ...CATALOG_PRESETS.find((p) => p.presetId === id)!.defaults,
    id,
    xMm,
    ...patch,
  };
}
const state = (components: BenchComponent[]): BenchState => ({
  components,
  railLengthMm: 1500,
  rayDensity: "medium",
  backgroundMode: "lab",
  showRays: true,
  showStandees: true,
  observerModal: null,
  selectedId: null,
});
const led = part("led_source", 0),
  screen = (x: number) => part("white_screen", x);
const convex = (x: number, patch: Partial<BenchComponent> = {}) =>
  part("convex_100", x, patch);
const run = (...c: BenchComponent[]) => evaluateOptics(state(c));
const image = (...c: BenchComponent[]) => run(led, ...c).screens.white_screen;
it.each([
  [300, 150, -0.5],
  [200, 200, -1],
  [150, 300, -2],
])("物距 %i 的实像", (u, v, m) => {
  const result = image(convex(u), screen(u + v));
  expect(result.isClear).toBe(true);
  expect(result.magnification).toBeCloseTo(m, 8);
  expect(result.idealFocusHintMm).toBeCloseTo(u + v, 8);
});
it("焦平面物与焦内虚像", () => {
  expect(run(led, convex(100)).eyepieceImage?.virtualImageDistanceMm).toBe(
    Infinity,
  );
  const r = run(led, convex(80));
  expect(r.eyepieceImage?.instrumentMode).toBe("magnifier");
  expect(r.eyepieceImage?.virtualImageDistanceMm).toBeCloseTo(-400);
  const extensions = r.rays.filter((r) => r.kind === "virtual_extension");
  expect(extensions.length).toBeGreaterThan(0);
  for (const r of extensions)
    expect(
      Math.hypot(...r.endMm.map((x, i) => x - r.startMm[i])),
    ).toBeLessThanOrEqual(600.00001);
});
it("独立扫描共轭焦点并还原焦距", () => {
  const scan = (from: number, to: number) => {
    let blur = Infinity,
      best = 0;
    for (let u = from; u <= to; u += 0.25) {
      const d = image(convex(u), screen(500)).blurDiameterMm;
      if (d < blur) {
        best = u;
        blur = d;
      }
    }
    return best;
  };
  const a = scan(130, 145),
    b = scan(355, 370);
  expect(Math.abs((500 ** 2 - (b - a) ** 2) / 2000 - 100)).toBeLessThan(0.5);
  const offset = (u: number, h: number) =>
    image(convex(u, { heightOffsetMm: h }), screen(500)).centerYmm;
  expect(Math.abs(offset(a, 10) - offset(b, 10))).toBeGreaterThan(15);
  expect(offset(a, 0)).toBeCloseTo(offset(b, 0), 7);
});
const mirror = part("plane_mirror", 160);
it("平面镜双程倒立等大，镜面微倾使中心移动", () => {
  const r = run(led, convex(100), mirror);
  expect(r.returnImage).toMatchObject({
    isClear: true,
    isAutocollimated: true,
  });
  expect(r.returnImage?.magnification).toBeCloseTo(-1);
  expect(r.rays.some((r) => r.kind === "reflected")).toBe(true);
  expect(
    run(led, convex(100), { ...mirror, tiltDeg: 1 }).returnImage?.centerYmm,
  ).toBeCloseTo(((2 * Math.PI) / 180) * 100);
});
it.each([[{ ...mirror, blocked: true }], [part("black_card", 130), mirror]])(
  "黑纸复核",
  (...parts) => {
    expect(run(led, convex(100), ...parts).returnImage).toMatchObject({
      hasReturnImage: false,
      blockedByCard: true,
    });
  },
);
it("平行光法", () =>
  expect(image(convex(100), part("convex_50", 250), screen(300)).isClear).toBe(
    true,
  ));
it("凹镜虚物成实像", () => {
  expect(image(convex(150), screen(450)).isClear).toBe(true);
  expect(
    image(convex(150), part("concave_100", 400), screen(500)).isClear,
  ).toBe(true);
});
it("凹镜自准直", () => {
  const result = run(
    { ...led, objectHeightMm: 2 },
    convex(150),
    part("concave_100", 350),
    part("plane_mirror", 380),
  );
  expect(result.returnImage).toMatchObject({
    isClear: true,
    isAutocollimated: true,
  });
  expect(result.returnImage?.magnification).toBeCloseTo(-1);
});
it("显微镜明视距离、精确倍率及钢尺比较", () => {
  const ue = 1 / (1 / 30 + 1 / 250),
    vi = 215 - ue,
    uo = 1 / (1 / 25 - 1 / vi);
  const x = 100 + uo;
  const result = run(
    led,
    part("grating_02", 100),
    part("convex_25", x),
    part("convex_30", x + 215),
    part("half_mirror", x + 260),
    part("steel_ruler", x + 300),
  ).eyepieceImage!;
  expect(result).toMatchObject({
    instrumentMode: "microscope",
    hasRulerComparison: true,
    isClear: true,
    targetUnitMm: 0.2,
  });
  expect(result.opticalIntervalMm).toBeCloseTo(160);
  expect(result.virtualImageDistanceMm).toBeCloseTo(-250);
  expect(result.visualMagnification).toBeCloseTo(((-vi / uo) * 250) / ue);
  expect(result.theoryMagnification).toBeCloseTo((-250 * 160) / (25 * 30));
});
const telescope = (f: number, L: number, d = Infinity) =>
  run(
    part("color_strip", 0, { farDistanceMm: d }),
    part("convex_200", 300),
    part(f > 0 ? "convex_30" : "concave_30", 300 + L),
  ).eyepieceImage!;
it("两类望远镜的符号、视场与离焦", () => {
  const k = telescope(30, 230),
    g = telescope(-30, 170);
  expect(k).toMatchObject({ instrumentMode: "kepler", isClear: true });
  expect(g).toMatchObject({ instrumentMode: "galileo", isClear: true });
  expect(k.visualMagnification).toBeCloseTo(-200 / 30);
  expect(g.visualMagnification).toBeCloseTo(200 / 30);
  expect(g.fovHalfAngleRad).toBeLessThan(k.fovHalfAngleRad);
  expect(telescope(30, 245).blurMetric).toBeGreaterThan(k.blurMetric);
  expect(telescope(30, 30 + 1 / (1 / 200 - 1 / 5000), 5000).isClear).toBe(true);
});
it("孔径面积与离焦弥散斑", () => {
  const stop = (r: number) =>
    image(convex(200), part("aperture", 205, { radiusMm: r }), screen(430));
  const wide = stop(25),
    small = stop(5);
  expect(small.blurDiameterMm).toBeLessThan(wide.blurDiameterMm * 0.25);
  expect(small.brightness / wide.brightness).toBeCloseTo(0.04, 2);
});
it("毛玻璃透射光强，白屏截止", () => {
  const r = run(
    led,
    convex(200),
    part("ground_glass", 380),
    screen(400),
    part("ground_glass", 420, { id: "back" }),
  );
  expect(r.screens.ground_glass.hasLight).toBe(true);
  expect(r.screens.white_screen.isClear).toBe(true);
  expect(r.screens.white_screen.brightness).toBeCloseTo(0.75);
  expect(r.screens.back.hasLight).toBe(false);
});
it("空台、关灯、全挡和极短焦距", () => {
  expect(run().rays).toEqual([]);
  expect(
    run({ ...led, lightOn: false }, screen(150)).screens.white_screen.hasLight,
  ).toBe(false);
  expect(
    run(led, part("black_card", 80), convex(100)).eyepieceImage?.instrumentMode,
  ).toBe("blocked");
  expect(
    run(led, convex(100, { focalLengthMm: 0 })).rays.every((r) =>
      r.endMm.every(Number.isFinite),
    ),
  ).toBe(true);
});
it.each([
  ["low", 3],
  ["medium", 5],
  ["high", 7],
] as const)("显示密度 %s 不改变读数", (rayDensity, n) => {
  const r = evaluateOptics({
    ...state([led, convex(200), screen(400)]),
    rayDensity,
  });
  expect(r.rays.filter((r) => r.startMm[0] === 0)).toHaveLength(2 * n);
  expect(r.screens.white_screen.magnification).toBeCloseTo(-1, 8);
});
it("屏缘裁切时仍能测到部分光，但像不完整", () => {
  const s = image(convex(200), screen(450)).hasLight;
  expect(s).toBe(true);
  const clipped = image(
    convex(200),
    part("white_screen", 450, { radiusMm: 8 }),
  );
  expect(clipped.hasLight).toBe(true);
  expect(clipped.fitsOnScreen).toBe(false);
  expect(clipped.brightness).toBeLessThan(1);
});
it("毛玻璃上游读数与光栅照明", () => {
  const result = run(
    led,
    part("ground_glass", 30),
    part("grating_02", 60),
    convex(260),
    screen(460),
  );
  expect(result.screens.ground_glass.hasLight).toBe(true);
  expect(result.screens.white_screen.pattern).toBe("micro_grating");
  expect(result.screens.white_screen.isClear).toBe(true);
  expect(result.screens.white_screen.brightness).toBeLessThanOrEqual(0.75);
});
it("半反镜透射比及毛玻璃后的挡光", () => {
  const s = image(convex(200), part("half_mirror", 220), screen(400));
  expect(s.brightness).toBeCloseTo(0.65);
  const r = run(
    led,
    part("ground_glass", 50),
    part("black_card", 80),
    convex(200),
    screen(400),
  );
  expect(r.screens.ground_glass.hasLight).toBe(true);
  expect(r.screens.white_screen.hasLight).toBe(false);
});
it("横向偏心按像距移动像心", () => {
  const r = image(convex(200, { lateralOffsetMm: 5 }), screen(400));
  expect(r.centerZmm).toBeCloseTo(10);
  expect(r.isClear).toBe(true);
});
