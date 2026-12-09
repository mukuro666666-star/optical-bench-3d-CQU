import { describe, expect, it } from "vitest";
import { evaluateOptics } from "../index";
import { createStarterComponents } from "../../catalog";
import type { BenchState } from "../../types";

describe("optics engine baseline contract", () => {
  it("evaluates starter single convex bench without crashing", () => {
    let seq = 1;
    const state: BenchState = {
      railLengthMm: 1500,
      components: createStarterComponents("single_convex", () => `c_${seq++}`),
      selectedId: null,
      showRays: true,
      rayDensity: "medium",
      backgroundMode: "lab",
      showStandees: true,
      observerModal: null
    };
    const result = evaluateOptics(state);
    expect(result.rays.length).toBeGreaterThan(0);
    const screen = state.components.find(c => c.kind === "white_screen");
    expect(screen).toBeDefined();
    expect(result.screens[screen!.id]).toBeDefined();
  });
});
