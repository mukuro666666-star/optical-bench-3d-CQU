import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "../core/carriage";

/**
 * 毛玻璃（磨砂屏，WorkBuddy #2 领地）
 *
 * 黑色铝边框 + 半透明磨砂玻璃板，与不透明白屏一眼区分。
 * 迎光面（面向 -X）的磨砂面 Mesh 命名为 `screen_projection_face`，
 * 供 src/scene 的 `projection()` 自动对齐 3D 实时投影面。
 *
 * 该 Mesh 必须是返回 Group 的直接子节点且不做旋转偏移，
 * 因为 `projection()` 只读取它的 `position.x` 来定位投影面。
 */

const W = mmToWorld;

const FRAME_WIDTH_MM = 6;
const FRAME_THICKNESS_MM = 8;
const GLASS_THICKNESS_MM = 3;
const FACE_OFFSET_MM = 0.15; // 磨砂面浮在玻璃体迎光面之外
const STEM_LENGTH_MM = 8;
const MIN_SIZE_MM = 20;

const frostTextureCache = new Map<string, THREE.CanvasTexture>();

/** 在空间两点之间生成一根圆柱连杆 */
function createRodBetween(
  from: THREE.Vector3,
  to: THREE.Vector3,
  radiusMm: number,
  material: THREE.Material
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(to, from);
  const length = dir.length();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(W(radiusMm), W(radiusMm), W(Math.max(length, 1e-3)), 14),
    material
  );
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  if (length > 1e-6) {
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }
  return mesh;
}

/** 方形铝边框（挤出方向为世界 X） */
function createFrameGeometry(
  outerMm: number,
  innerMm: number,
  thicknessMm: number,
  bevelMm = 0.5
): THREE.BufferGeometry {
  const half = W(outerMm / 2);
  const shape = new THREE.Shape();
  shape.moveTo(-half, -half);
  shape.lineTo(half, -half);
  shape.lineTo(half, half);
  shape.lineTo(-half, half);
  shape.closePath();

  const ih = W(innerMm / 2);
  const hole = new THREE.Path();
  hole.moveTo(-ih, -ih);
  hole.lineTo(-ih, ih);
  hole.lineTo(ih, ih);
  hole.lineTo(ih, -ih);
  hole.closePath();
  shape.holes.push(hole);

  const depth = W(Math.max(0.1, thicknessMm - 2 * bevelMm));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: W(bevelMm),
    bevelSize: W(bevelMm),
    bevelSegments: 1,
    curveSegments: 4
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateY(Math.PI / 2); // 挤出轴 local Z → 世界 X
  return geometry;
}

/** 绘制磨砂噪点 + 淡十字参考线贴图 */
function createFrostTexture(sizeMm: number): THREE.CanvasTexture {
  const key = sizeMm.toFixed(1);
  const cached = frostTextureCache.get(key);
  if (cached) return cached;

  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    // 磨砂玻璃底色
    ctx.fillStyle = "#dde8ec";
    ctx.fillRect(0, 0, size, size);

    // 细微磨砂噪点（固定种子，保证多次重建外观一致）
    let seed = 20261209;
    for (let i = 0; i < 9000; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const x = seed % size;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const y = seed % size;
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.22)" : "rgba(96,118,130,0.14)";
      ctx.fillRect(x, y, 1.5, 1.5);
    }

    // 淡十字参考线：横线与竖线各一条，标出光轴中心
    const cx = size / 2;
    const cy = size / 2;
    ctx.strokeStyle = "rgba(64, 86, 98, 0.42)";
    ctx.lineWidth = Math.max(1.5, size / 220);
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(size, cy);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, size);
    ctx.stroke();

    // 淡边框
    ctx.strokeStyle = "rgba(64, 86, 98, 0.3)";
    ctx.lineWidth = Math.max(1, size / 300);
    ctx.strokeRect(size * 0.02, size * 0.02, size * 0.96, size * 0.96);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  frostTextureCache.set(key, texture);
  return texture;
}

export function buildGroundGlassMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `ground_glass_${component.id}`;
  const mats = createSharedMaterials();

  const sizeMm = Math.max(MIN_SIZE_MM, component.radiusMm * 2);
  const outerMm = sizeMm + 2 * FRAME_WIDTH_MM;

  const axisMm = OPTICAL_AXIS_Y_MM + component.heightOffsetMm;
  const zCenter = W(component.lateralOffsetMm);
  const frameBottomMm = axisMm - outerMm / 2;
  const postTopMm = frameBottomMm - STEM_LENGTH_MM;

  group.add(
    buildCarriageAndPost(component.heightOffsetMm, selected, {
      mountGapMm: outerMm / 2 + STEM_LENGTH_MM,
      label: component.id
    })
  );

  // ---------- 黑色铝边框 ----------
  const frame = new THREE.Mesh(
    createFrameGeometry(outerMm, sizeMm, FRAME_THICKNESS_MM),
    mats.blackAnodized
  );
  frame.name = "ground_glass_frame";
  frame.position.set(0, W(axisMm), zCenter);
  frame.castShadow = true;
  frame.receiveShadow = true;
  group.add(frame);

  // ---------- 半透明磨砂玻璃板 ----------
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(W(GLASS_THICKNESS_MM), W(sizeMm), W(sizeMm)),
    mats.groundGlass
  );
  glass.name = "ground_glass_body";
  glass.position.set(0, W(axisMm), zCenter);
  glass.renderOrder = 0;
  group.add(glass);

  // ---------- 迎光面磨砂面（供场景叠加实时投影，必须为 Group 的直接子节点） ----------
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(W(sizeMm), W(sizeMm)),
    new THREE.MeshPhysicalMaterial({
      map: createFrostTexture(sizeMm),
      transparent: true,
      opacity: 0.72,
      roughness: 0.92,
      metalness: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  face.name = "screen_projection_face";
  face.rotation.y = -Math.PI / 2; // 法线朝向 -X（迎光面）
  face.position.set(
    W(-(GLASS_THICKNESS_MM / 2 + FACE_OFFSET_MM)),
    W(axisMm),
    zCenter
  );
  face.userData.panelWidthMm = sizeMm;
  face.userData.panelHeightMm = sizeMm;
  face.renderOrder = 1;
  group.add(face);

  // ---------- 框底连接座与连接杆 ----------
  const neck = new THREE.Mesh(
    new THREE.BoxGeometry(W(12), W(6), W(12)),
    mats.blackAnodized
  );
  neck.position.set(0, W(frameBottomMm - 2), zCenter);
  neck.castShadow = true;
  group.add(neck);

  const stem = createRodBetween(
    new THREE.Vector3(0, W(postTopMm), 0),
    new THREE.Vector3(0, W(frameBottomMm - 3), zCenter),
    4.2,
    mats.steel
  );
  stem.name = "ground_glass_stem";
  stem.castShadow = true;
  group.add(stem);

  return group;
}
