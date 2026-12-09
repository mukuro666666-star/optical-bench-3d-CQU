import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "../core/carriage";

/**
 * 圆环带可变光阑 & 黑纸遮光片（WorkBuddy #2 领地）
 *
 * - aperture：黑色外圆环座 + 8 片交错排列的深灰金属虹膜叶片，
 *   中心通光孔径真实跟随 component.radiusMm（3–30 mm）实时缩放，
 *   外环配一个可拨动的小黄铜调节拨杆。
 * - black_card：哑光深黑硬卡纸板 + 顶部银色长尾夹，侧面印极淡灰字「遮光黑纸」。
 *
 * 叶片内沿是半径等于通光孔径的圆弧，8 片各跨 66°、相邻重叠 21°，
 * 因此合围出的通光孔是标准正圆（而非多边形），与物理引擎的圆形截断一致。
 */

const W = mmToWorld;

const MAX_APERTURE_RADIUS_MM = 30; // 任务卡规定的可变孔径上限
const MIN_APERTURE_RADIUS_MM = 3;
const RING_INNER_RADIUS_MM = 32;
const RING_OUTER_RADIUS_MM = 46;
const RING_THICKNESS_MM = 10;
const BLADE_COUNT = 8;
const BLADE_HALF_SPAN_DEG = 33; // 单片叶片角宽 66°，相邻（间隔 45°）重叠 21°
const BLADE_SKEW_DEG = 8; // 叶片外沿相对内沿的旋向偏角，形成虹膜特有的交错感
const BLADE_THICKNESS_MM = 0.8;
const BLADE_OFFSET_X_MM = 1.3; // 奇偶叶片沿 X 错开，避免共面闪烁
const BLADE_OUTER_RADIUS_MM = RING_INNER_RADIUS_MM + 2; // 叶片外沿藏入外环内孔
const CARD_THICKNESS_MM = 2.5;
const STEM_LENGTH_MM = 8;
const MIN_CARD_SIZE_MM = 20;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const cardTextureCache = new Map<string, THREE.CanvasTexture>();

let bladeMaterials: THREE.MeshStandardMaterial[] | null = null;

/** 两片深浅略有差别的深灰金属叶片材质，便于分辨交错层次 */
function getBladeMaterials(): THREE.MeshStandardMaterial[] {
  bladeMaterials ??= [
    new THREE.MeshStandardMaterial({ color: 0x3b4349, metalness: 0.7, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0x31383e, metalness: 0.7, roughness: 0.5 })
  ];
  return bladeMaterials;
}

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

/** 带倒角的平环（轴线沿世界 X 方向） */
function createRingGeometry(
  innerMm: number,
  outerMm: number,
  thicknessMm: number,
  bevelMm = 0.6
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, W(outerMm - bevelMm), 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, W(innerMm + bevelMm), 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const depth = W(thicknessMm - 2 * bevelMm);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: W(bevelMm),
    bevelSize: W(bevelMm),
    bevelSegments: 2,
    curveSegments: 56
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateY(Math.PI / 2); // 环轴线 local Z → 世界 X
  return geometry;
}

/**
 * 单片虹膜叶片：内沿是半径 apertureRadiusMm 的圆弧（合围出正圆通光孔），
 * 外沿是半径 BLADE_OUTER_RADIUS_MM 的圆弧并相对内沿偏转 BLADE_SKEW_DEG。
 */
function createBladeGeometry(apertureRadiusMm: number, centerAngleRad: number): THREE.BufferGeometry {
  const half = (BLADE_HALF_SPAN_DEG * Math.PI) / 180;
  const skew = (BLADE_SKEW_DEG * Math.PI) / 180;
  const steps = 20;
  const points: THREE.Vector2[] = [];

  for (let i = 0; i <= steps; i++) {
    const phi = centerAngleRad - half + (2 * half * i) / steps;
    points.push(
      new THREE.Vector2(W(apertureRadiusMm) * Math.cos(phi), W(apertureRadiusMm) * Math.sin(phi))
    );
  }
  for (let i = 0; i <= steps; i++) {
    const phi = centerAngleRad + half + skew - (2 * half * i) / steps;
    points.push(
      new THREE.Vector2(
        W(BLADE_OUTER_RADIUS_MM) * Math.cos(phi),
        W(BLADE_OUTER_RADIUS_MM) * Math.sin(phi)
      )
    );
  }

  const depth = W(BLADE_THICKNESS_MM);
  const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(points), {
    depth,
    bevelEnabled: false,
    curveSegments: 4
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateY(Math.PI / 2); // 挤出轴 local Z → 世界 X
  return geometry;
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

/** 黑纸遮光片的极淡灰字标签贴图 */
function createCardTexture(sizeMm: number): THREE.CanvasTexture {
  const key = sizeMm.toFixed(1);
  const cached = cardTextureCache.get(key);
  if (cached) return cached;

  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#131618";
    ctx.fillRect(0, 0, size, size);

    // 哑光卡纸的细微颗粒
    let seed = 20261209;
    for (let i = 0; i < 5000; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const x = seed % size;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const y = seed % size;
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.22)";
      ctx.fillRect(x, y, 1.5, 1.5);
    }

    // 极淡灰字「遮光黑纸」，位于面板下部
    ctx.fillStyle = "rgba(168, 178, 186, 0.34)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${Math.round(size * 0.085)}px "Microsoft YaHei", "SimHei", "Arial", sans-serif`;
    ctx.fillText("遮光黑纸", size / 2, size * 0.8);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  cardTextureCache.set(key, texture);
  return texture;
}

export function buildApertureOrCardMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `${component.kind}_${component.id}`;
  const mats = createSharedMaterials();

  const axisMm = OPTICAL_AXIS_Y_MM + component.heightOffsetMm;
  const zCenter = W(component.lateralOffsetMm);

  if (component.kind === "black_card") {
    // ---------- 黑纸遮光片 ----------
    const sizeMm = Math.max(MIN_CARD_SIZE_MM, component.radiusMm * 2);
    const bottomMm = axisMm - sizeMm / 2;
    const postTopMm = bottomMm - STEM_LENGTH_MM;

    group.add(
      buildCarriageAndPost(component.heightOffsetMm, selected, {
        mountGapMm: sizeMm / 2 + STEM_LENGTH_MM,
        label: component.id
      })
    );

    const labelMaterial = new THREE.MeshStandardMaterial({
      map: createCardTexture(sizeMm),
      roughness: 0.95,
      metalness: 0.02
    });
    const card = new THREE.Mesh(
      new THREE.BoxGeometry(W(CARD_THICKNESS_MM), W(sizeMm), W(sizeMm)),
      // BoxGeometry 面序：+X, -X, +Y, -Y, +Z, -Z
      [labelMaterial, labelMaterial, mats.blackCard, mats.blackCard, mats.blackCard, mats.blackCard]
    );
    card.name = "black_card_body";
    card.position.set(0, W(axisMm), zCenter);
    card.castShadow = true;
    card.receiveShadow = true;
    group.add(card);

    // 顶部银色长尾夹
    const clip = buildBinderClip(mats.steel, mats.steel, CARD_THICKNESS_MM / 2 + 0.5, 34);
    clip.name = "black_card_clip";
    clip.position.set(0, W(axisMm + sizeMm / 2), zCenter);
    group.add(clip);

    // 板底连接座与连接杆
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
    stem.name = "black_card_stem";
    stem.castShadow = true;
    group.add(stem);

    return group;
  }

  // ---------- 圆环带可变光阑 ----------
  const apertureRadiusMm = clamp(
    component.radiusMm,
    MIN_APERTURE_RADIUS_MM,
    MAX_APERTURE_RADIUS_MM
  );
  const bottomMm = axisMm - RING_OUTER_RADIUS_MM;
  const postTopMm = bottomMm - STEM_LENGTH_MM;

  group.add(
    buildCarriageAndPost(component.heightOffsetMm, selected, {
      mountGapMm: RING_OUTER_RADIUS_MM + STEM_LENGTH_MM,
      label: component.id
    })
  );

  const iris = new THREE.Group();
  iris.name = "aperture_iris";
  iris.position.set(0, W(axisMm), zCenter);
  group.add(iris);

  // 黑色外圆环座
  const ring = new THREE.Mesh(
    createRingGeometry(RING_INNER_RADIUS_MM, RING_OUTER_RADIUS_MM, RING_THICKNESS_MM),
    mats.blackAnodized
  );
  ring.name = "aperture_ring";
  ring.castShadow = true;
  ring.receiveShadow = true;
  iris.add(ring);

  // 8 片交错排列的虹膜叶片
  const bladeMats = getBladeMaterials();
  for (let i = 0; i < BLADE_COUNT; i++) {
    const centerAngle = (i * 2 * Math.PI) / BLADE_COUNT;
    const blade = new THREE.Mesh(
      createBladeGeometry(apertureRadiusMm, centerAngle),
      bladeMats[i % 2]
    );
    blade.name = `aperture_blade_${i}`;
    // 奇偶叶片沿 X 错开，形成真实虹膜的层叠关系
    blade.position.x = W(i % 2 === 0 ? -BLADE_OFFSET_X_MM : BLADE_OFFSET_X_MM);
    blade.castShadow = true;
    iris.add(blade);
  }

  // 外环上的小黄铜调节拨杆（朝向操作者一侧斜上方）
  const leverDir = new THREE.Vector3(0, Math.sin((55 * Math.PI) / 180), Math.cos((55 * Math.PI) / 180));
  const leverBase = leverDir.clone().multiplyScalar(W(RING_OUTER_RADIUS_MM - 1.5));
  const leverTip = leverDir.clone().multiplyScalar(W(RING_OUTER_RADIUS_MM + 12));
  const leverStem = createRodBetween(leverBase, leverTip, 2.2, mats.steel);
  leverStem.name = "aperture_lever_stem";
  iris.add(leverStem);

  const leverKnob = new THREE.Mesh(new THREE.SphereGeometry(W(3.8), 18, 18), mats.brassKnob);
  leverKnob.name = "aperture_lever_knob";
  leverKnob.position.copy(leverTip);
  leverKnob.castShadow = true;
  iris.add(leverKnob);

  // 环底连接座与连接杆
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
  stem.name = "aperture_stem";
  stem.castShadow = true;
  group.add(stem);

  return group;
}
