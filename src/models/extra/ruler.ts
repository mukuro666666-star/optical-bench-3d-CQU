import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "../core/carriage";

/** 构建竖直金属毫米钢尺（WorkBuddy #2 领地） */
export function buildSteelRulerMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `steel_ruler_${component.id}`;
  const mats = createSharedMaterials();
  group.add(buildCarriageAndPost(component.heightOffsetMm, selected));

  const ruler = new THREE.Mesh(
    new THREE.BoxGeometry(mmToWorld(3), mmToWorld(260), mmToWorld(28)),
    mats.steel
  );
  ruler.position.set(0, mmToWorld(OPTICAL_AXIS_Y_MM + component.heightOffsetMm), mmToWorld(component.lateralOffsetMm));
  ruler.castShadow = true;
  group.add(ruler);
  return group;
}
