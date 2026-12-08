import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "../core/carriage";

/** 构建平面反射镜与 45° 半透明反射镜（WorkBuddy #2 领地） */
export function buildMirrorMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `mirror_${component.id}`;
  const mats = createSharedMaterials();
  group.add(buildCarriageAndPost(component.heightOffsetMm, selected));

  const yCenter = mmToWorld(OPTICAL_AXIS_Y_MM + component.heightOffsetMm);
  const zCenter = mmToWorld(component.lateralOffsetMm);
  const size = mmToWorld(component.radiusMm * 2);
  const isHalf = component.kind === "half_mirror";

  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(mmToWorld(isHalf ? 4 : 7), size, size),
    component.blocked ? mats.blackCard : isHalf ? mats.halfMirrorSurface : mats.mirrorSurface
  );
  plate.position.set(0, yCenter, zCenter);
  const tiltRad = ((component.tiltDeg ?? (isHalf ? 45 : 0)) * Math.PI) / 180;
  plate.rotation.y = tiltRad;
  plate.castShadow = true;
  group.add(plate);

  return group;
}
