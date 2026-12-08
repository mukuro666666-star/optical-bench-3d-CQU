import * as THREE from "three";
import { CARRIAGE_TOP_Y_MM, OPTICAL_AXIS_Y_MM, mmToWorld } from "../../types";
import { createSharedMaterials } from "../materials";

/**
 * 构建米黄色滑座 + 黑色立柱底座（WorkBuddy #1 领地）
 * 所有导轨上的器材都会复用该底座。
 * @param heightOffsetMm 相对标准光轴 180 mm 的竖直偏移 (mm)
 * @param selected 是否高亮选中
 */
export function buildCarriageAndPost(heightOffsetMm: number, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = "carriage_and_post";
  const mats = createSharedMaterials();

  const baseMat = selected
    ? new THREE.MeshStandardMaterial({ color: 0xf0cc66, metalness: 0.45, roughness: 0.35 })
    : mats.carriageBrass;

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(mmToWorld(72), mmToWorld(CARRIAGE_TOP_Y_MM), mmToWorld(80)),
    baseMat
  );
  base.position.set(0, mmToWorld(CARRIAGE_TOP_Y_MM / 2), 0);
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const postHeightMm = Math.max(20, OPTICAL_AXIS_Y_MM + heightOffsetMm - CARRIAGE_TOP_Y_MM - 30);
  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(mmToWorld(9), mmToWorld(11), mmToWorld(postHeightMm), 20),
    mats.blackAnodized
  );
  post.position.set(0, mmToWorld(CARRIAGE_TOP_Y_MM + postHeightMm / 2), 0);
  post.castShadow = true;
  group.add(post);

  return group;
}
