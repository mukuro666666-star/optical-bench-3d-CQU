import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "../core/carriage";

/** 构建彩条屏（望远镜观测目标，WorkBuddy #2 领地） */
export function buildColorStripMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `color_strip_${component.id}`;
  const mats = createSharedMaterials();
  group.add(buildCarriageAndPost(component.heightOffsetMm, selected));

  const size = mmToWorld(component.radiusMm * 2);
  const board = new THREE.Mesh(new THREE.BoxGeometry(mmToWorld(6), size, size), mats.whiteBoard);
  board.position.set(0, mmToWorld(OPTICAL_AXIS_Y_MM + component.heightOffsetMm), mmToWorld(component.lateralOffsetMm));
  group.add(board);
  return group;
}
