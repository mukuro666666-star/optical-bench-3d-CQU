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
  auxRailEnabled: false,
  auxRailAnchorXMm: 500,
  auxRailLengthMm: 500,
  placingPresetId: null,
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
  // Eye sits 25 mm behind the splitter, 50 mm behind the eyepiece.
  const ue = 1 / (1 / 30 + 1 / 200),
    vi = 215 - ue,
    uo = 1 / (1 / 25 - 1 / vi);
  const x = 100 + uo;
  const parts = [
    led,
    part("grating_02", 100),
    part("convex_25", x),
    part("convex_30", x + 215),
    part("half_mirror", x + 240),
    part("steel_ruler", 225, { rail: "aux" }),
  ];
  const bench = { ...state(parts), auxRailEnabled: true, auxRailAnchorXMm: x + 240 };
  const optics = evaluateOptics(bench);
  const result = optics.eyepieceImage!;
  const ref = optics.rays.filter(r => r.kind === "aux_reference");
  expect(ref).toHaveLength(2);
  expect(ref[0].endMm).toEqual(ref[1].startMm);
  expect(ref[0].endMm[2] - ref[0].startMm[2]).toBeCloseTo(225);
  expect(ref[1].endMm[0] - ref[1].startMm[0]).toBeCloseTo(25);
  expect(ref[0].endMm[0]).toBe(ref[0].startMm[0]);
  expect(ref[1].endMm[2]).toBe(ref[1].startMm[2]);
  expect(result.rulerDistanceMm).toBeCloseTo(250);
  expect(optics.hints.some(h => h.id === "microscope")).toBe(true);
  for (const modified of [
    { ...bench, auxRailEnabled: false },
    { ...bench, auxRailAnchorXMm: x + 285 },
    { ...bench, components: [...parts, part("black_card", 100, {rail: "aux"})] },
  ]) {
    const other = evaluateOptics(modified);
    expect(other.eyepieceImage?.hasRulerComparison).toBe(false);
    expect(other.rays.some(r => r.kind === "aux_reference")).toBe(false);
  }
  const near = evaluateOptics({ ...bench, components: parts.map(c =>
    c.kind === "steel_ruler" ? { ...c, xMm: 100 } : c) });
  expect(near.eyepieceImage?.rulerDistanceMm).toBeCloseTo(125);
  expect(near.eyepieceImage?.visualMagnification).toBeCloseTo(result.visualMagnification);
  expect(result).toMatchObject({
    instrumentMode: "microscope",
    hasRulerComparison: true,
    isClear: true,
    targetUnitMm: 0.2,
  });
  expect(result.opticalIntervalMm).toBeCloseTo(160);
  expect(result.virtualImageDistanceMm).toBeCloseTo(-200);
  expect(result.visualMagnification).toBeCloseTo(((-vi / uo) * 200) / ue);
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
it("旧主轨数据中的横向偏心归零", () => {
  const r = image(convex(200, { lateralOffsetMm: 5 }), screen(400));
  expect(r.centerZmm).toBeCloseTo(0);
  expect(r.isClear).toBe(true);
});

it("0 mm 物点位于焦平面：轴上出射水平，物顶平行下倾", () => {
  const physics = run(led, convex(100), screen(390));
  const outgoing = physics.rays.filter(r => r.kind === "forward" && r.startMm[0] === 100);
  expect(outgoing).toHaveLength(10);
  for (const ray of outgoing) {
    const [x, y, z] = ray.startMm;
    const dx = ray.endMm[0] - x;
    expect(z).toBe(0);
    expect(ray.endMm[2]).toBe(0);
    expect((ray.endMm[1] - y) / dx).toBeCloseTo(ray.sourceGroup === 0 ? 0 : -led.objectHeightMm! / 100, 12);
  }
  expect(physics.rays.some(r => r.kind === "virtual_extension")).toBe(false);
  expect(physics.screens.white_screen.idealFocusHintMm).toBeUndefined();
  expect(physics.screens.white_screen.isClear).toBe(false);
  expect(physics.hints.map(h => h.id)).toContain("collimated");
});
it.each([500, 560, 600, 700, 800])("共轭法 A = %i mm 两个清晰位置", A => {
  const d = Math.sqrt(A * (A - 400));
  const x1 = (A - d) / 2;
  const x2 = (A + d) / 2;
  const large = image(convex(x1), screen(A));
  const small = image(convex(x2), screen(A));
  for (const result of [large, small]) {
    expect(result).toMatchObject({ isClear: true, fitsOnScreen: true });
    expect(result.magnification).toBeLessThan(0);
    expect(result.blurDiameterMm).toBeLessThan(1e-8);
  }
  expect(large.magnification).toBeCloseTo(-x2 / x1, 8);
  expect(large.magnification * small.magnification).toBeCloseTo(1, 8);
  expect((A * A - (x2 - x1) ** 2) / (4 * A)).toBeCloseTo(100, 8);
});
it("像顶被裁切时焦平面仍可识别", () => {
  const s = image(convex(125), part("white_screen", 625, { radiusMm: 5 }));
  expect(s).toMatchObject({ fitsOnScreen: false, isClear: true });
  expect(s.statusDetail).toContain("超出");
});
it("自准直偏离焦点与复核遮挡", () => {
  const defocused = run(led, convex(106), mirror);
  expect(defocused.returnImage?.blurDiameterMm).toBeGreaterThan(0.65);
  expect(defocused.returnImage?.isClear).toBe(false);
  expect(defocused.hints.map(h => h.id)).not.toContain("autocollimation");
  const blocked = run(led, convex(100), part("black_card",130), mirror);
  expect(blocked.hints.map(h => h.id)).toContain("blocked-return");
});
it("平行光、像屏合焦与虚像提示随设置更新，隐藏光线保留提示", () => {
  const main = state([led, convex(100), part("convex_50",250),screen(300)]);
  expect(evaluateOptics({ ...main, showRays:false }).hints.map(h=>h.id))
    .toEqual(expect.arrayContaining(["collimated", "screen-focus"]));
  expect(run(led,convex(80)).hints.map(h=>h.id)).toContain("virtual-image");
  expect(run(led,part("black_card",40),convex(80)).hints.map(h=>h.id)).not.toContain("virtual-image");
});
