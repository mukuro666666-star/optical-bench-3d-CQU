import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "../core/carriage";

/** 构建 LED 白光源 + 物屏（WorkBuddy #2 领地） */
export function buildLightSourceMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `light_source_${component.id}`;
  const mats = createSharedMaterials();
  group.add(buildCarriageAndPost(component.heightOffsetMm, selected));

  const yCenter = mmToWorld(OPTICAL_AXIS_Y_MM + component.heightOffsetMm);
  const zCenter = mmToWorld(component.lateralOffsetMm);

  const maskPlate = new THREE.Mesh(
    new THREE.BoxGeometry(mmToWorld(6), mmToWorld(100), mmToWorld(100)),
    mats.blackAnodized
  );
  maskPlate.position.set(0, yCenter, zCenter);
  group.add(maskPlate);

  const emitterMat = new THREE.MeshStandardMaterial({
    color: component.lightOn === false ? 0x3a464a : 0xdff8ff,
    emissive: component.lightOn === false ? 0x000000 : 0x7ce8ff,
    emissiveIntensity: component.lightOn === false ? 0 : 1.4
  });
  const led = new THREE.Mesh(new THREE.SphereGeometry(mmToWorld(7), 16, 16), emitterMat);
  led.position.set(-mmToWorld(14), yCenter, zCenter);
  group.add(led);

  return group;
}
