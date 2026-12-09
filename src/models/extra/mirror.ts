import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "../core/carriage";

/**
 * 平面反射镜与 45° 半透明反射镜（WorkBuddy #2 领地）
 *
 * - plane_mirror：黑框方形高反光镜面 + 顶部粉色长尾夹（还原 reference_photos/06）
 * - half_mirror：黑色细框 + 半透明镀膜玻璃，按 tiltDeg ?? 45 倾斜安装
 * - blocked === true：在镜面迎光侧（-X）紧贴一张哑光黑纸遮光板 + 顶部夹子
 *
 * 镜面反射面朝向 -X（主光沿 +X 入射后原路返回）。
 */

const W = mmToWorld;

const FRAME_WIDTH_MM = 5; // 边框宽度
const MIRROR_FRAME_THICKNESS_MM = 8;
const HALF_FRAME_THICKNESS_MM = 5;
const MIRROR_GLASS_THICKNESS_MM = 2;
const BACKING_THICKNESS_MM = 2;
const CARD_THICKNESS_MM = 1.2; // 黑纸遮光板
const CARD_MARGIN_MM = 4;
const STEM_LENGTH_MM = 8;
const MIN_SIZE_MM = 20;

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

/** 长尾夹：梯形夹体 + 两个银色 U 形握柄环（夹口沿 X，夹身沿 Z） */
function buildBinderClip(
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

/** 方形金属边框（挤出方向为世界 X） */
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

export function buildMirrorMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `mirror_${component.id}`;
  const mats = createSharedMaterials();

  const isHalf = component.kind === "half_mirror";
  const blocked = component.blocked === true;
  const sizeMm = Math.max(MIN_SIZE_MM, component.radiusMm * 2);
  const frameThicknessMm = isHalf ? HALF_FRAME_THICKNESS_MM : MIRROR_FRAME_THICKNESS_MM;
  const tiltDeg = component.tiltDeg ?? (isHalf ? 45 : 0);

  const axisMm = OPTICAL_AXIS_Y_MM + component.heightOffsetMm;
  const zCenter = W(component.lateralOffsetMm);
  const outerMm = sizeMm + 2 * FRAME_WIDTH_MM;
  const assemblyBottomMm = axisMm - outerMm / 2;
  const postTopMm = assemblyBottomMm - STEM_LENGTH_MM;

  group.add(
    buildCarriageAndPost(component.heightOffsetMm, selected, {
      mountGapMm: outerMm / 2 + STEM_LENGTH_MM,
      label: component.id
    })
  );

  // ---------- 可偏转的镜体总成（绕 Y 轴按 tiltDeg 偏转） ----------
  const assembly = new THREE.Group();
  assembly.name = "mirror_assembly";
  assembly.position.set(0, W(axisMm), zCenter);
  assembly.rotation.y = (tiltDeg * Math.PI) / 180;
  group.add(assembly);

  // 黑色金属细边框
  const frame = new THREE.Mesh(
    createFrameGeometry(outerMm, sizeMm, frameThicknessMm),
    mats.blackAnodized
  );
  frame.name = "mirror_frame";
  frame.castShadow = true;
  frame.receiveShadow = true;
  assembly.add(frame);

  if (isHalf) {
    // 半透明镀膜玻璃片（两面可见，边缘带镀膜反光感）
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(W(1.6), W(sizeMm), W(sizeMm)),
      mats.halfMirrorSurface
    );
    glass.name = "half_mirror_glass";
    assembly.add(glass);

    const coating = new THREE.Mesh(
      new THREE.PlaneGeometry(W(sizeMm), W(sizeMm)),
      new THREE.MeshPhysicalMaterial({
        color: 0xd6ecff,
        transparent: true,
        opacity: 0.28,
        metalness: 0.9,
        roughness: 0.06,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    coating.name = "half_mirror_coating";
    coating.rotation.y = Math.PI / 2;
    coating.position.x = W(0.9);
    assembly.add(coating);
  } else {
    // 高金属度低粗糙度镜面，反射面朝向 -X，略微内凹于边框迎光面
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(W(MIRROR_GLASS_THICKNESS_MM), W(sizeMm), W(sizeMm)),
      mats.mirrorSurface
    );
    glass.name = "plane_mirror_glass";
    glass.position.x = W(-(frameThicknessMm / 2) + MIRROR_GLASS_THICKNESS_MM / 2 + 0.8);
    assembly.add(glass);

    // 镜背衬板
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(W(BACKING_THICKNESS_MM), W(sizeMm), W(sizeMm)),
      mats.blackCard
    );
    backing.name = "plane_mirror_backing";
    backing.position.x = W(frameThicknessMm / 2 - BACKING_THICKNESS_MM / 2 - 0.8);
    assembly.add(backing);

    // 顶部粉色长尾夹 + 银色握柄环（还原 reference_photos/06）
    const clip = buildBinderClip(mats.pinkClip, mats.steel, frameThicknessMm / 2 + 0.7, 42);
    clip.name = "mirror_binder_clip";
    clip.position.set(0, W(outerMm / 2), 0);
    assembly.add(clip);
  }

  // ---------- 黑纸遮挡状态 ----------
  if (blocked) {
    const cardSizeMm = sizeMm + CARD_MARGIN_MM;
    const cardXMm = -(frameThicknessMm / 2 + CARD_THICKNESS_MM / 2 + 0.2);
    const card = new THREE.Mesh(
      new THREE.BoxGeometry(W(CARD_THICKNESS_MM), W(cardSizeMm), W(cardSizeMm)),
      mats.blackCard
    );
    card.name = "mirror_blocking_card";
    card.position.set(W(cardXMm), 0, 0);
    card.castShadow = true;
    assembly.add(card);

    const cardClip = buildBinderClip(mats.steel, mats.steel, CARD_THICKNESS_MM / 2 + 0.5, 30);
    cardClip.name = "mirror_blocking_card_clip";
    cardClip.position.set(W(cardXMm), W(cardSizeMm / 2), 0);
    assembly.add(cardClip);
  }

  // ---------- 底部连接座与连接杆（不随镜体偏转） ----------
  const neck = new THREE.Mesh(
    new THREE.BoxGeometry(W(12), W(6), W(12)),
    mats.blackAnodized
  );
  neck.position.set(0, W(assemblyBottomMm - 2), zCenter);
  neck.castShadow = true;
  group.add(neck);

  const stem = createRodBetween(
    new THREE.Vector3(0, W(postTopMm), 0),
    new THREE.Vector3(0, W(assemblyBottomMm - 3), zCenter),
    4.2,
    mats.steel
  );
  stem.name = "mirror_stem";
  stem.castShadow = true;
  group.add(stem);

  return group;
}
