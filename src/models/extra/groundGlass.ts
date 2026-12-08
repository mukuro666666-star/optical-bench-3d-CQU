import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "../core/carriage";

/** 构建半透明毛玻璃磨砂屏（WorkBuddy #2 领地） */
export function buildGroundGlassMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `ground_glass_${component.id}`;
  const mats = createSharedMaterials();
  group.add(buildCarriageAndPost(component.heightOffsetMm, selected));

  const size = mmToWorld(component.radiusMm * 2);
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(mmToWorld(5), size, size),
    mats.groundGlass
  );
  glass.position.set(0, mmToWorld(OPTICAL_AXIS_Y_MM + component.heightOffsetMm), mmToWorld(component.lateralOffsetMm));
  group.add(glass);
  return group;
}
