import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "./carriage";

const W = mmToWorld;

/** 镜架几何常量 (mm) */
const RING_INNER_EXTRA_MM = 14; // 外环内半径 = 镜片半径 + 14
const RING_OUTER_EXTRA_MM = 24; // 外环外半径 = 镜片半径 + 24（环中线比镜片大约 19 mm）
const RING_THICKNESS_MM = 12; // 外环轴向厚度
const STEM_LENGTH_MM = 8; // 立柱顶端到镜架底部的连接杆长度
/** 三个夹持爪的方位角：正上方一个，下方左右各一个（避开底部连接杆） */
const CLAW_ANGLES_DEG = [0, 120, 240];

let convexGlassMat: THREE.MeshPhysicalMaterial | null = null;
let concaveGlassMat: THREE.MeshPhysicalMaterial | null = null;
let frostedEdgeMat: THREE.MeshStandardMaterial | null = null;
let knurlBrassMat: THREE.MeshStandardMaterial | null = null;

/** 透亮浅青（凸透镜）/ 浅蓝（凹透镜）光学玻璃材质 */
function getGlassMaterial(convex: boolean): THREE.MeshPhysicalMaterial {
  if (convex) {
    convexGlassMat ??= new THREE.MeshPhysicalMaterial({
      color: 0x9cecf7,
      transparent: true,
      opacity: 0.42,
      roughness: 0.04,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      reflectivity: 0.9,
      ior: 1.5,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    return convexGlassMat;
  }
  concaveGlassMat ??= new THREE.MeshPhysicalMaterial({
    color: 0x8fb4ff,
    transparent: true,
    opacity: 0.46,
    roughness: 0.04,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    reflectivity: 0.9,
    ior: 1.5,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  return concaveGlassMat;
}

function getFrostedEdgeMaterial(): THREE.MeshStandardMaterial {
  frostedEdgeMat ??= new THREE.MeshStandardMaterial({
    color: 0xd3e2e8,
    roughness: 0.85,
    metalness: 0.05,
    transparent: true,
    opacity: 0.72
  });
  return frostedEdgeMat;
}

function getKnurlBrassMaterial(): THREE.MeshStandardMaterial {
  knurlBrassMat ??= new THREE.MeshStandardMaterial({
    color: 0xd4ad52,
    metalness: 0.85,
    roughness: 0.32,
    flatShading: true
  });
  return knurlBrassMat;
}

/** 沿 +Y 方向缠绕的螺旋线（用于表达拉力弹簧） */
class HelixCurve extends THREE.Curve<THREE.Vector3> {
  constructor(
    private readonly length: number,
    private readonly radius: number,
    private readonly turns: number
  ) {
    super();
  }

  override getPoint(t: number, optionalTarget = new THREE.Vector3()): THREE.Vector3 {
    const angle = t * this.turns * Math.PI * 2;
    return optionalTarget.set(
      Math.cos(angle) * this.radius,
      t * this.length,
      Math.sin(angle) * this.radius
    );
  }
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
  // 环轴线 local Z → 世界 X
  geometry.rotateY(Math.PI / 2);
  return geometry;
}

/**
 * 用 LatheGeometry 生成绕光轴的旋转体镜片（轴线最终对齐世界 X）。
 * - 凸透镜：中间厚、边缘薄的双凸球面，焦距越短曲面越鼓；
 * - 凹透镜：中间薄、边缘厚的双凹球面。
 * 对称薄透镜在 n ≈ 1.5 时球面曲率半径 R ≈ |f|。
 */
function createLensGeometry(
  lensRadiusMm: number,
  focalLengthMm: number,
  convex: boolean
): { geometry: THREE.BufferGeometry; centerThicknessMm: number; edgeThicknessMm: number } {
  const a = Math.max(8, lensRadiusMm);
  const absF = Math.max(15, Math.abs(focalLengthMm));
  const curvatureRadius = Math.max(absF, a * 1.12);
  const sagAt = (rho: number): number =>
    curvatureRadius - Math.sqrt(Math.max(0, curvatureRadius * curvatureRadius - rho * rho));
  const sagEdge = sagAt(a);

  let centerThicknessMm: number;
  let edgeThicknessMm: number;
  let sagScale: number;
  if (convex) {
    edgeThicknessMm = 2.0;
    centerThicknessMm = Math.min(edgeThicknessMm + 2 * sagEdge, a * 1.05);
    sagScale = sagEdge > 1e-6 ? (centerThicknessMm - edgeThicknessMm) / (2 * sagEdge) : 0;
  } else {
    centerThicknessMm = 2.2;
    edgeThicknessMm = Math.min(centerThicknessMm + 2 * sagEdge, a * 0.85);
    sagScale = sagEdge > 1e-6 ? (edgeThicknessMm - centerThicknessMm) / (2 * sagEdge) : 0;
  }

  const halfThicknessAt = (rho: number): number =>
    convex
      ? edgeThicknessMm / 2 + (sagEdge - sagAt(rho)) * sagScale
      : centerThicknessMm / 2 + sagAt(rho) * sagScale;

  const steps = 22;
  const points: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const rho = (a * i) / steps;
    points.push(new THREE.Vector2(W(rho), W(-halfThicknessAt(rho))));
  }
  for (let i = steps; i >= 0; i--) {
    const rho = (a * i) / steps;
    points.push(new THREE.Vector2(W(rho), W(halfThicknessAt(rho))));
  }

  const geometry = new THREE.LatheGeometry(points, 56);
  // 旋转轴 local Y → 世界 X
  geometry.rotateZ(-Math.PI / 2);
  return { geometry, centerThicknessMm, edgeThicknessMm };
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
    new THREE.CylinderGeometry(W(radiusMm), W(radiusMm), Math.max(length, 1e-3), 14),
    material
  );
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  if (length > 1e-6) {
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }
  return mesh;
}

/** 单个夹持爪：细拉杆 + 拉力弹簧 + 黄铜压紧顶针旋钮 + 外环固定螺栓（沿局部 +Y 径向排布） */
function buildClaw(
  lensRadiusMm: number,
  ringInnerMm: number,
  mats: ReturnType<typeof createSharedMaterials>
): THREE.Group {
  const claw = new THREE.Group();

  const rodLengthMm = ringInnerMm - lensRadiusMm + 2;
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(W(1.1), W(1.1), W(rodLengthMm), 10),
    mats.steel
  );
  rod.position.y = W(lensRadiusMm + rodLengthMm / 2);
  claw.add(rod);

  // 顶针（顶住镜片边缘）
  const tip = new THREE.Mesh(
    new THREE.CylinderGeometry(W(1.5), W(1.5), W(2.3), 10),
    mats.steel
  );
  tip.position.y = W(lensRadiusMm + 0.85);
  claw.add(tip);

  // 黄铜压紧旋钮
  const knob = new THREE.Mesh(
    new THREE.CylinderGeometry(W(3.4), W(3.4), W(4.5), 18),
    mats.brassKnob
  );
  knob.position.y = W(lensRadiusMm + 4.25);
  knob.castShadow = true;
  claw.add(knob);

  const knurl = new THREE.Mesh(
    new THREE.CylinderGeometry(W(3.9), W(3.9), W(2), 18),
    getKnurlBrassMaterial()
  );
  knurl.position.y = W(lensRadiusMm + 4.5);
  claw.add(knurl);

  // 拉力弹簧（螺旋管）
  const springStartMm = lensRadiusMm + 7.5;
  const springLengthMm = Math.max(4, ringInnerMm - 1 - springStartMm);
  const spring = new THREE.Mesh(
    new THREE.TubeGeometry(
      new HelixCurve(W(springLengthMm), W(2.3), 5),
      90,
      W(0.45),
      6,
      false
    ),
    mats.steel
  );
  spring.position.y = W(springStartMm);
  claw.add(spring);

  // 外环上的六角固定螺栓
  const bolt = new THREE.Mesh(
    new THREE.CylinderGeometry(W(2.4), W(2.4), W(3), 6),
    mats.steel
  );
  bolt.position.y = W(ringInnerMm + 0.5);
  claw.add(bolt);

  return claw;
}

/**
 * 构建薄凸透镜 / 薄凹透镜与黑色大圆环三爪弹簧镜架（WorkBuddy #1 领地）
 * 镜片中心位于 (0, mmToWorld(OPTICAL_AXIS_Y_MM + heightOffsetMm), mmToWorld(lateralOffsetMm))。
 */
export function buildLensMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `lens_${component.id}`;
  const mats = createSharedMaterials();

  const isConvex = component.kind === "convex_lens";
  const lensRadiusMm = Math.max(10, component.radiusMm);
  const ringInnerMm = lensRadiusMm + RING_INNER_EXTRA_MM;
  const ringOuterMm = lensRadiusMm + RING_OUTER_EXTRA_MM;
  const focalLengthMm = component.focalLengthMm ?? (isConvex ? 100 : -100);

  const centerMm = OPTICAL_AXIS_Y_MM + component.heightOffsetMm;
  const postTopMm = centerMm - ringOuterMm - STEM_LENGTH_MM;

  group.add(
    buildCarriageAndPost(component.heightOffsetMm, selected, {
      mountGapMm: ringOuterMm + STEM_LENGTH_MM,
      label: component.id
    })
  );

  const yCenter = W(centerMm);
  const zCenter = W(component.lateralOffsetMm);

  // ---------- 镜架总成（以镜片中心为原点） ----------
  const holder = new THREE.Group();
  holder.name = "lens_holder";
  holder.position.set(0, yCenter, zCenter);
  group.add(holder);

  // 外框大黑圆环
  const ring = new THREE.Mesh(
    createRingGeometry(ringInnerMm, ringOuterMm, RING_THICKNESS_MM),
    mats.blackAnodized
  );
  ring.castShadow = true;
  ring.receiveShadow = true;
  holder.add(ring);

  // 镜片（凸透镜中间厚边缘薄；凹透镜中间薄边缘厚）
  const lens = createLensGeometry(lensRadiusMm, focalLengthMm, isConvex);
  const glass = new THREE.Mesh(lens.geometry, getGlassMaterial(isConvex));
  glass.name = isConvex ? "convex_lens_glass" : "concave_lens_glass";
  holder.add(glass);

  // 镜片磨砂边缘
  const edge = new THREE.Mesh(
    new THREE.CylinderGeometry(
      W(lensRadiusMm),
      W(lensRadiusMm),
      W(lens.edgeThicknessMm),
      48,
      1,
      true
    ),
    getFrostedEdgeMaterial()
  );
  edge.rotation.z = Math.PI / 2;
  holder.add(edge);

  // 三根弹簧拉杆 + 三个黄铜压紧顶针旋钮，从外环向内夹住镜片
  for (const deg of CLAW_ANGLES_DEG) {
    const claw = buildClaw(lensRadiusMm, ringInnerMm, mats);
    claw.rotation.x = (deg * Math.PI) / 180;
    holder.add(claw);
  }

  // 镜架底部连接颈与连接杆（接到立柱顶端，横向偏移时自动倾斜）
  const neck = new THREE.Mesh(
    new THREE.BoxGeometry(W(12), W(6), W(12)),
    mats.blackAnodized
  );
  neck.position.set(0, W(-ringOuterMm - 2), 0);
  neck.castShadow = true;
  holder.add(neck);

  const stem = createRodBetween(
    new THREE.Vector3(0, W(postTopMm), 0),
    new THREE.Vector3(0, W(centerMm - ringOuterMm - 3), zCenter),
    4.2,
    mats.steel
  );
  stem.name = "lens_stem";
  stem.castShadow = true;
  group.add(stem);

  return group;
}
