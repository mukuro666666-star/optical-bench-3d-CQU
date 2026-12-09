import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "../core/carriage";

/**
 * 彩条屏（望远镜观测目标，WorkBuddy #2 领地）
 *
 * 黑色背板 + 高对比度等宽彩色竖条纹（红、橙、黄、绿、青、蓝、紫循环），
 * 每条带清晰黑色边界线，顶部带编号（以光轴正中的条纹为 0，向两侧递增），
 * 便于通过望远镜观察放大倍率与正倒翻转。
 *
 * 条纹宽度取 component.stripWidthMm（与物理引擎的 `height` 及观察窗的
 * `targetUnitMm` 一致），条纹数取奇数，保证中心条纹正对光轴。
 */

const W = mmToWorld;

const BOARD_THICKNESS_MM = 6;
const FACE_OFFSET_MM = 0.2;
const EDGE_MARGIN_MM = 4; // 条纹区距板边的留白
const LABEL_BAND_RATIO = 0.2; // 顶部编号带占贴图高度的比例
const MIN_SIZE_MM = 20;
const STEM_LENGTH_MM = 8;
const MIN_STRIPE_PX = 3; // 单条条纹在贴图上的最小像素宽度，避免混叠

/** 红、橙、黄、绿、青、蓝、紫循环 */
const STRIPE_PALETTE = [
  "#d8322a",
  "#f08a24",
  "#f2d23c",
  "#3fa85a",
  "#2fb6c4",
  "#2f6fd0",
  "#8a4fc0"
];

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const stripeTextureCache = new Map<string, THREE.CanvasTexture>();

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

/** 顶部小夹子：梯形夹体 + 两个银色 U 形握柄环（夹口沿 X，夹身沿 Z） */
function buildClip(
  bodyMaterial: THREE.Material,
  handleMaterial: THREE.Material,
  jawHalfMm: number,
  lengthMm: number
): THREE.Group {
  const clip = new THREE.Group();
  const jawDropMm = 9;
  const spineHalfMm = 11;
  const spineRiseMm = 11;

  const shape = new THREE.Shape();
  shape.moveTo(-W(jawHalfMm), W(-jawDropMm));
  shape.lineTo(W(jawHalfMm), W(-jawDropMm));
  shape.lineTo(W(spineHalfMm), W(spineRiseMm));
  shape.lineTo(-W(spineHalfMm), W(spineRiseMm));
  shape.closePath();

  const body = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, {
      depth: W(lengthMm),
      bevelEnabled: true,
      bevelThickness: W(0.4),
      bevelSize: W(0.4),
      bevelSegments: 1
    }),
    bodyMaterial
  );
  body.position.z = W(-lengthMm / 2);
  body.castShadow = true;
  clip.add(body);

  const half = lengthMm * 0.36;
  const top = spineRiseMm + jawDropMm + 26;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, W(-half)),
    new THREE.Vector3(0, W(top * 0.62), W(-half * 1.12)),
    new THREE.Vector3(0, W(top * 0.92), W(-half * 0.8)),
    new THREE.Vector3(0, W(top), 0),
    new THREE.Vector3(0, W(top * 0.92), W(half * 0.8)),
    new THREE.Vector3(0, W(top * 0.62), W(half * 1.12)),
    new THREE.Vector3(0, 0, W(half))
  ]);
  const handleGeo = new THREE.TubeGeometry(curve, 40, W(0.9), 6, false);
  for (const lean of [-1, 1]) {
    const handle = new THREE.Mesh(handleGeo, handleMaterial);
    handle.position.y = W(-jawDropMm);
    handle.rotation.z = lean * 0.3;
    handle.castShadow = true;
    clip.add(handle);
  }
  return clip;
}

/** 绘制彩条贴图。返回条纹半宽数量（half），编号范围为 [-half, +half]。 */
function createStripeTexture(
  sizeMm: number,
  stripWidthMm: number
): { texture: THREE.CanvasTexture; half: number } {
  const key = `${sizeMm.toFixed(1)}|${stripWidthMm.toFixed(2)}`;
  const cached = stripeTextureCache.get(key);
  const width = 1024;
  const height = 1024;
  const pxPerMm = width / sizeMm;
  // 条纹宽度取真实值，但不小于 MIN_STRIPE_PX 以免在贴图上混叠
  const renderStripMm = Math.max(stripWidthMm, MIN_STRIPE_PX / pxPerMm);
  const maxCount = Math.max(1, Math.floor((sizeMm - 2 * EDGE_MARGIN_MM) / renderStripMm));
  const count = maxCount % 2 === 0 ? Math.max(1, maxCount - 1) : maxCount;
  const half = (count - 1) / 2;
  if (cached) return { texture: cached, half };

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const ink = "#0b0d0f";
    const cx = width / 2;
    const stripPx = renderStripMm * pxPerMm;
    const bandPx = Math.round(height * LABEL_BAND_RATIO);

    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, width, height);

    // 等宽彩色竖条纹
    for (let i = -half; i <= half; i++) {
      const x0 = cx + i * stripPx - stripPx / 2;
      ctx.fillStyle = STRIPE_PALETTE[((i % STRIPE_PALETTE.length) + STRIPE_PALETTE.length) % STRIPE_PALETTE.length];
      ctx.fillRect(x0, bandPx, stripPx, height - bandPx);
    }

    // 清晰的黑色边界线
    ctx.fillStyle = ink;
    const linePx = Math.max(1.5, stripPx * 0.06);
    for (let i = -half; i <= half + 1; i++) {
      const x = cx + i * stripPx - stripPx / 2;
      ctx.fillRect(x - linePx / 2, bandPx, linePx, height - bandPx);
    }

    // 顶部编号带：白底标签 + 黑色编号
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, width, bandPx);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const fontFamily = '"Arial", "Helvetica Neue", "Microsoft YaHei", sans-serif';
    for (let i = -half; i <= half; i++) {
      const xc = cx + i * stripPx;
      const tabW = Math.max(4, stripPx - 3);
      const tabH = bandPx * 0.68;
      ctx.fillStyle = "#f4f6f7";
      ctx.fillRect(xc - tabW / 2, (bandPx - tabH) / 2, tabW, tabH);
      ctx.fillStyle = "#111417";
      const fontPx = clamp(tabW * 0.46, 8, tabH * 0.82);
      ctx.font = `700 ${fontPx}px ${fontFamily}`;
      ctx.fillText(String(i), xc, bandPx / 2);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  stripeTextureCache.set(key, texture);
  return { texture, half };
}

export function buildColorStripMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `color_strip_${component.id}`;
  const mats = createSharedMaterials();

  const sizeMm = Math.max(MIN_SIZE_MM, component.radiusMm * 2);
  const stripWidthMm = clamp(component.stripWidthMm ?? 10, 0.1, 100);

  const axisMm = OPTICAL_AXIS_Y_MM + component.heightOffsetMm;
  const zCenter = W(component.lateralOffsetMm);
  const bottomMm = axisMm - sizeMm / 2;
  const postTopMm = bottomMm - STEM_LENGTH_MM;

  group.add(
    buildCarriageAndPost(component.heightOffsetMm, selected, {
      mountGapMm: sizeMm / 2 + STEM_LENGTH_MM,
      label: component.id
    })
  );

  // ---------- 黑色背板 ----------
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(W(BOARD_THICKNESS_MM), W(sizeMm), W(sizeMm)),
    mats.blackCard
  );
  board.name = "color_strip_board";
  board.position.set(0, W(axisMm), zCenter);
  board.castShadow = true;
  board.receiveShadow = true;
  group.add(board);

  // ---------- 彩条面（朝向 +X，作为远处目标向望远镜出光） ----------
  const { texture } = createStripeTexture(sizeMm, stripWidthMm);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(W(sizeMm - 1), W(sizeMm - 1)),
    new THREE.MeshStandardMaterial({
      map: texture,
      emissiveMap: texture,
      emissive: 0xffffff,
      emissiveIntensity: 0.35,
      roughness: 0.78,
      metalness: 0.02
    })
  );
  face.name = "color_strip_face";
  face.rotation.y = Math.PI / 2; // 法线朝向 +X（主光传播方向）
  face.position.set(W(BOARD_THICKNESS_MM / 2 + FACE_OFFSET_MM), W(axisMm), zCenter);
  group.add(face);

  // ---------- 顶部小夹子 ----------
  const clip = buildClip(mats.blackAnodized, mats.steel, BOARD_THICKNESS_MM / 2 + 0.7, 30);
  clip.name = "color_strip_clip";
  clip.position.set(0, W(axisMm + sizeMm / 2), zCenter);
  group.add(clip);

  // ---------- 板底连接座与连接杆 ----------
  const neck = new THREE.Mesh(
    new THREE.BoxGeometry(W(12), W(6), W(12)),
    mats.blackAnodized
  );
  neck.position.set(0, W(bottomMm - 2), zCenter);
  neck.castShadow = true;
  group.add(neck);

  const stem = createRodBetween(
    new THREE.Vector3(0, W(postTopMm), 0),
    new THREE.Vector3(0, W(bottomMm - 3), zCenter),
    4.2,
    mats.steel
  );
  stem.name = "color_strip_stem";
  stem.castShadow = true;
  group.add(stem);

  return group;
}
