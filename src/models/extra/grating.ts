import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "../core/carriage";

/** 构建玻璃标尺 / 0.2 mm 光栅（WorkBuddy #2 领地） */
export function buildGratingMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `grating_${component.id}`;
  const mats = createSharedMaterials();
  group.add(buildCarriageAndPost(component.heightOffsetMm, selected));

  const slide = new THREE.Mesh(
    new THREE.BoxGeometry(mmToWorld(3), mmToWorld(50), mmToWorld(70)),
    mats.acrylicClear
  );
  slide.position.set(0, mmToWorld(OPTICAL_AXIS_Y_MM + component.heightOffsetMm), mmToWorld(component.lateralOffsetMm));
  group.add(slide);
  return group;
}
