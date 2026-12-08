import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "./carriage";

/**
 * 构建薄凸透镜 / 薄凹透镜与三爪弹簧圆形镜架（WorkBuddy #1 领地）
 */
export function buildLensMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `lens_${component.id}`;
  const mats = createSharedMaterials();
  group.add(buildCarriageAndPost(component.heightOffsetMm, selected));

  const yCenter = mmToWorld(OPTICAL_AXIS_Y_MM + component.heightOffsetMm);
  const zCenter = mmToWorld(component.lateralOffsetMm);
  const r = mmToWorld(Math.max(10, component.radiusMm));
  const isConvex = component.kind === "convex_lens";

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(r + mmToWorld(14), mmToWorld(5), 14, 36),
    mats.blackAnodized
  );
  ring.rotation.y = Math.PI / 2;
  ring.position.set(0, yCenter, zCenter);
  ring.castShadow = true;
  group.add(ring);

  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, mmToWorld(isConvex ? 8 : 5), 32),
    isConvex ? mats.convexGlass : mats.concaveGlass
  );
  glass.rotation.z = Math.PI / 2;
  glass.position.set(0, yCenter, zCenter);
  group.add(glass);

  return group;
}
