import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "./carriage";

/**
 * 构建 SZ13 带十字毫米刻度白屏（WorkBuddy #1 领地）
 */
export function buildWhiteScreenMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `white_screen_${component.id}`;
  const mats = createSharedMaterials();
  group.add(buildCarriageAndPost(component.heightOffsetMm, selected));

  const yCenter = mmToWorld(OPTICAL_AXIS_Y_MM + component.heightOffsetMm);
  const zCenter = mmToWorld(component.lateralOffsetMm);
  const size = mmToWorld(component.radiusMm * 2);

  const board = new THREE.Mesh(
    new THREE.BoxGeometry(mmToWorld(6), size * 1.15, size),
    mats.whiteBoard
  );
  board.position.set(0, yCenter, zCenter);
  board.castShadow = true;
  group.add(board);

  return group;
}
