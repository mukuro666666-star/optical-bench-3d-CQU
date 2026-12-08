import type * as THREE from "three";
import type { BenchComponent } from "../types";
import { buildRailMesh } from "./core/rail";
import { buildLensMesh } from "./core/lens";
import { buildWhiteScreenMesh } from "./core/whiteScreen";
import { buildMirrorMesh } from "./extra/mirror";
import { buildLightSourceMesh } from "./extra/lightSource";
import { buildSteelRulerMesh } from "./extra/ruler";
import { buildGratingMesh } from "./extra/grating";
import { buildGroundGlassMesh } from "./extra/groundGlass";
import { buildApertureOrCardMesh } from "./extra/aperture";
import { buildColorStripMesh } from "./extra/colorStrip";

export { buildRailMesh };

/**
 * 统一器材 3D 模型分发入口（主 Agent 维护，子模块无需修改此文件）
 */
export function buildComponentMesh(component: BenchComponent, selected = false): THREE.Group {
  switch (component.kind) {
    case "convex_lens":
    case "concave_lens":
      return buildLensMesh(component, selected);
    case "white_screen":
      return buildWhiteScreenMesh(component, selected);
    case "ground_glass":
      return buildGroundGlassMesh(component, selected);
    case "plane_mirror":
    case "half_mirror":
      return buildMirrorMesh(component, selected);
    case "light_source":
      return buildLightSourceMesh(component, selected);
    case "steel_ruler":
      return buildSteelRulerMesh(component, selected);
    case "grating":
      return buildGratingMesh(component, selected);
    case "aperture":
    case "black_card":
      return buildApertureOrCardMesh(component, selected);
    case "color_strip":
      return buildColorStripMesh(component, selected);
  }
}
