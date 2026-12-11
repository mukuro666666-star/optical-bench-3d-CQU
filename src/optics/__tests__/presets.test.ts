import { describe, expect, it, vi } from "vitest";
import { createBenchStore } from "../../main";

vi.mock("../../ui", () => ({ mountBenchUI: vi.fn() }));
vi.mock("../../scene", () => ({ createBenchScene: vi.fn() }));

describe("实验菜单的实际起步光路", () => {
  const store = createBenchStore();
  it.each(["conjugate", "single_convex", "parallel", "concave_distance"] as const)(
    "%s 预设加载后白屏合焦", layout => {
      store.loadStarterLayout(layout);
      const screen = Object.values(store.getOptics().screens)[0];
      expect(screen.isClear).toBe(true);
      expect(screen.fitsOnScreen).toBe(true);
    },
  );
  it.each(["autocollimation", "concave_auto"] as const)("%s 回像清晰", layout => {
    store.loadStarterLayout(layout);
    expect(store.getOptics().returnImage).toMatchObject({ isAutocollimated: true, isClear: true });
  });
  it("共轴练习有可归零的高度误差", () => {
    store.loadStarterLayout("coaxial");
    expect(store.getOptics().maxCoaxialOffsetMm).toBeGreaterThan(0);
    for (const c of store.getState().components) store.updateComponent(c.id, { heightOffsetMm: 0 });
    expect(store.getOptics().maxCoaxialOffsetMm).toBe(0);
  });
  it("显微镜的虚像与经半反镜观察的钢尺距眼均为 250 mm", () => {
    store.loadStarterLayout("microscope_base");
    const eye = store.getOptics().eyepieceImage!;
    expect(eye).toMatchObject({ instrumentMode: "microscope", opticalIntervalMm: 160,
      hasRulerComparison: true, rulerDistanceMm: 250, isClear: true });
    expect(50 - eye.virtualImageDistanceMm).toBeCloseTo(250, 6);
    expect(store.getOptics().rays.some(r => r.kind === "aux_reference")).toBe(true);
  });
  it.each([["telescope_base", "kepler", -1], ["galileo", "galileo", 1]] as const)(
    "%s 正倒与镜筒合焦", (layout, mode, sign) => {
      store.loadStarterLayout(layout);
      const eye = store.getOptics().eyepieceImage!;
      expect(eye).toMatchObject({ instrumentMode: mode, isClear: true });
      expect(eye.visualMagnification).toBeCloseTo(sign * 200 / 30, 6);
    },
  );
});

describe("导轨操作及器材尺寸", () => {
  it("空位、端点、碰撞、跨器材移动与副轨独立刻度", () => {
    const store = createBenchStore();
    store.loadStarterLayout("empty");
    store.addFromPreset("led_source");
    expect(store.getState().components).toHaveLength(0);
    store.placeAt("main", 0);
    store.addFromPreset("convex_100");
    store.placeAt("main", 5);
    expect(store.getState().placingPresetId).toBe("convex_100");
    store.placeAt("main", 100);
    const [source, lens] = store.getState().components;
    store.updateComponent(source.id, { xMm: 100 });
    expect(source.xMm).toBe(0);
    store.updateComponent(source.id, { xMm: 1000, lateralOffsetMm: 12, radiusMm: 100, objectHeightMm: 24 });
    expect(source).toMatchObject({ xMm: 1000, lateralOffsetMm: 0, radiusMm: 55, objectHeightMm: 12 });
    store.updateComponent(lens.id, { focalLengthMm: 35 });
    expect(lens.radiusMm).toBe(20);
    store.addFromPreset("steel_ruler");
    store.setAuxRailEnabled(true);
    store.placeAt("aux", 59);
    expect(store.getState().components).toHaveLength(2);
    store.placeAt("aux", 100);
    expect(store.getState().components.at(-1)).toMatchObject({ rail: "aux", xMm: 100 });
    store.addFromPreset("aperture");
    store.cancelPlacement();
    expect(store.getState().placingPresetId).toBeNull();
    expect(store.getState().components).toHaveLength(3);
  });
});
