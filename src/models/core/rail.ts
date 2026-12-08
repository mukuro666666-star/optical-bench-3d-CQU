import * as THREE from "three";
import { mmToWorld } from "../../types";
import { createSharedMaterials } from "../materials";

/**
 * 构建光具座导轨 3D 模型（WorkBuddy #1 领地）
 * 坐标系约定：导轨顶面位于 y = 0，x 范围 [0, mmToWorld(railLengthMm)]
 */
export function buildRailMesh(railLengthMm: number): THREE.Group {
  const group = new THREE.Group();
  group.name = "optical_rail";
  const mats = createSharedMaterials();
  const len = mmToWorld(railLengthMm);
  const body = new THREE.Mesh(new THREE.BoxGeometry(len, mmToWorld(55), mmToWorld(74)), mats.railMetal);
  body.position.set(len / 2, -mmToWorld(27.5), 0);
  body.receiveShadow = true;
  group.add(body);
  return group;
}
