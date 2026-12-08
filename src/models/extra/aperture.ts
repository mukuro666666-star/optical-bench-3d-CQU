import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "../core/carriage";

/** 构建圆环带可变光阑 & 黑纸遮光片（WorkBuddy #2 领地） */
export function buildApertureOrCardMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `${component.kind}_${component.id}`;
  const mats = createSharedMaterials();
  group.add(buildCarriageAndPost(component.heightOffsetMm, selected));

  const yCenter = mmToWorld(OPTICAL_AXIS_Y_MM + component.heightOffsetMm);
  const zCenter = mmToWorld(component.lateralOffsetMm);

  if (component.kind === "black_card") {
    const size = mmToWorld(component.radiusMm * 2);
    const card = new THREE.Mesh(new THREE.BoxGeometry(mmToWorld(3), size, size), mats.blackCard);
    card.position.set(0, yCenter, zCenter);
    group.add(card);
    return group;
  }

  const innerR = mmToWorld(Math.max(2, Math.min(component.radiusMm, 30)));
  const outerR = mmToWorld(36);
  const ring = new THREE.Mesh(new THREE.RingGeometry(innerR, outerR, 36), mats.blackAnodized);
  ring.material = mats.blackAnodized.clone();
  ring.material.side = THREE.DoubleSide;
  ring.rotation.y = Math.PI / 2;
  ring.position.set(0, yCenter, zCenter);
  group.add(ring);
  return group;
}
