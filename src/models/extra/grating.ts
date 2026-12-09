import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "../core/carriage";

/**
 * 玻璃标尺 / 0.2 mm 光栅（WorkBuddy #2 领地）
 *
 * 显微镜微小观测物：黑色金属载片框 + 中央透明玻璃载片，
 * 玻片中央区域蚀刻精细刻线纹理与 `0.2mm` 标签字样。
 * 刻线间距取 component.gratingPitchMm（教材默认 0.2 mm）。
 */

const W = mmToWorld;

const FRAME_WIDTH_MM = 7;
const FRAME_THICKNESS_MM = 6;
const GLASS_THICKNESS_MM = 1.6;
const STEM_LENGTH_MM = 8;
const MIN_GLASS_WIDTH_MM = 60;
const MIN_GLASS_HEIGHT_MM = 44;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const rulingTextureCache = new Map<string, THREE.CanvasTexture>();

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

/** 矩形金属载片框（挤出方向为世界 X） */
function createFrameGeometry(
  outerZMm: number,
  outerYMm: number,
  innerZMm: number,
  innerYMm: number,
  thicknessMm: number,
  bevelMm = 0.5
): THREE.BufferGeometry {
  const hz = W(outerZMm / 2);
  const hy = W(outerYMm / 2);
  const shape = new THREE.Shape();
  shape.moveTo(-hz, -hy);
  shape.lineTo(hz, -hy);
  shape.lineTo(hz, hy);
  shape.lineTo(-hz, hy);
  shape.closePath();

  const iz = W(innerZMm / 2);
  const iy = W(innerYMm / 2);
  const hole = new THREE.Path();
  hole.moveTo(-iz, -iy);
  hole.lineTo(-iz, iy);
  hole.lineTo(iz, iy);
  hole.lineTo(iz, -iy);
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

/** 绘制玻璃载片上的蚀刻刻线与标签（透明底，可从两面观察） */
function createRulingTexture(
  glassZMm: number,
  glassYMm: number,
  pitchMm: number
): THREE.CanvasTexture {
  const key = `${glassZMm.toFixed(1)}x${glassYMm.toFixed(1)}|${pitchMm.toFixed(3)}`;
  const cached = rulingTextureCache.get(key);
  if (cached) return cached;

  const width = 1024;
  const height = Math.max(64, Math.round((width * glassYMm) / glassZMm));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const pxPerMm = width / glassZMm;
    const cx = width / 2;
    const cy = height / 2;

    // 玻璃本身的淡青色调
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "rgba(206, 232, 240, 0.14)";
    ctx.fillRect(0, 0, width, height);

    // 载片边框
    ctx.strokeStyle = "rgba(58, 76, 88, 0.85)";
    ctx.lineWidth = Math.max(1.5, 0.5 * pxPerMm);
    ctx.strokeRect(
      1.2 * pxPerMm,
      1.2 * pxPerMm,
      width - 2.4 * pxPerMm,
      height - 2.4 * pxPerMm
    );

    // 中央刻线区
    const ruleZMm = Math.min(glassZMm * 0.6, 24);
    const ruleYMm = Math.min(glassYMm * 0.46, 16);
    const left = cx - (ruleZMm / 2) * pxPerMm;
    const top = cy - (ruleYMm / 2) * pxPerMm;
    const ruleW = ruleZMm * pxPerMm;
    const ruleH = ruleYMm * pxPerMm;

    ctx.fillStyle = "rgba(236, 246, 250, 0.5)";
    ctx.fillRect(left, top, ruleW, ruleH);

    // 刻线间距取真实光栅常量，但不小于 3 px 以免混叠；线数上限 400
    const renderPitchMm = Math.max(pitchMm, 3 / pxPerMm);
    const lineCount = Math.min(400, Math.max(1, Math.floor(ruleZMm / renderPitchMm)));
    ctx.strokeStyle = "rgba(18, 24, 28, 0.92)";
    ctx.lineWidth = Math.max(1, Math.min(2.2, renderPitchMm * pxPerMm * 0.36));
    ctx.beginPath();
    for (let i = 0; i <= lineCount; i++) {
      const x = left + (i / lineCount) * ruleW;
      ctx.moveTo(x, top);
      ctx.lineTo(x, top + ruleH);
    }
    ctx.stroke();

    ctx.strokeStyle = "rgba(18, 24, 28, 0.9)";
    ctx.lineWidth = Math.max(1.2, 0.35 * pxPerMm);
    ctx.strokeRect(left, top, ruleW, ruleH);

    // 刻线区下沿的毫米标尺（每 1 mm 一格，逢 5 mm 加长并标数字）
    const scaleTop = top + ruleH + 1.2 * pxPerMm;
    ctx.fillStyle = "rgba(18, 24, 28, 0.9)";
    ctx.strokeStyle = "rgba(18, 24, 28, 0.9)";
    ctx.lineWidth = Math.max(1, 0.22 * pxPerMm);
    ctx.beginPath();
    for (let mm = 0; mm <= ruleZMm; mm += 1) {
      const x = left + mm * pxPerMm;
      const len = (mm % 5 === 0 ? 2.6 : 1.5) * pxPerMm;
      ctx.moveTo(x, scaleTop);
      ctx.lineTo(x, scaleTop + len);
    }
    ctx.stroke();
    ctx.font = `600 ${Math.max(9, 2.3 * pxPerMm)}px "Arial", "Helvetica Neue", "Microsoft YaHei", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let mm = 0; mm <= ruleZMm; mm += 5) {
      ctx.fillText(String(mm), left + mm * pxPerMm, scaleTop + 3 * pxPerMm);
    }

    // 左上角标签字样
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "rgba(18, 24, 28, 0.92)";
    ctx.font = `700 ${Math.max(11, 3.4 * pxPerMm)}px "Arial", "Helvetica Neue", "Microsoft YaHei", sans-serif`;
    const label = `${Number(pitchMm.toFixed(3))}mm`;
    ctx.fillText(label, 3 * pxPerMm, top - 1.6 * pxPerMm);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  rulingTextureCache.set(key, texture);
  return texture;
}

export function buildGratingMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `grating_${component.id}`;
  const mats = createSharedMaterials();

  const pitchMm = clamp(component.gratingPitchMm ?? 0.2, 0.01, 5);
  const glassZMm = clamp(component.radiusMm * 2 + 24, MIN_GLASS_WIDTH_MM, 110);
  const glassYMm = clamp(component.radiusMm * 2 + 14, MIN_GLASS_HEIGHT_MM, 90);
  const outerZMm = glassZMm + 2 * FRAME_WIDTH_MM;
  const outerYMm = glassYMm + 2 * FRAME_WIDTH_MM;

  const axisMm = OPTICAL_AXIS_Y_MM + component.heightOffsetMm;
  const zCenter = W(component.lateralOffsetMm);
  const frameBottomMm = axisMm - outerYMm / 2;
  const postTopMm = frameBottomMm - STEM_LENGTH_MM;

  group.add(
    buildCarriageAndPost(component.heightOffsetMm, selected, {
      mountGapMm: outerYMm / 2 + STEM_LENGTH_MM,
      label: component.id
    })
  );

  // ---------- 黑色金属载片框 ----------
  const frame = new THREE.Mesh(
    createFrameGeometry(outerZMm, outerYMm, glassZMm, glassYMm, FRAME_THICKNESS_MM),
    mats.blackAnodized
  );
  frame.name = "grating_frame";
  frame.position.set(0, W(axisMm), zCenter);
  frame.castShadow = true;
  frame.receiveShadow = true;
  group.add(frame);

  // ---------- 中央透明玻璃载片（不写深度，保证刻线可从两面透视） ----------
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(W(GLASS_THICKNESS_MM), W(glassYMm), W(glassZMm)),
    new THREE.MeshPhysicalMaterial({
      color: 0xe6f3fa,
      transparent: true,
      opacity: 0.34,
      roughness: 0.08,
      metalness: 0,
      depthWrite: false
    })
  );
  glass.name = "grating_glass_slide";
  glass.position.set(0, W(axisMm), zCenter);
  glass.renderOrder = 0;
  group.add(glass);

  // ---------- 蚀刻刻线与标签（双面可见，背面观察时左右镜像符合实物） ----------
  const ruling = new THREE.Mesh(
    new THREE.PlaneGeometry(W(glassZMm), W(glassYMm)),
    new THREE.MeshStandardMaterial({
      map: createRulingTexture(glassZMm, glassYMm, pitchMm),
      transparent: true,
      roughness: 0.35,
      metalness: 0.02,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  ruling.name = "grating_ruling";
  ruling.rotation.y = Math.PI / 2; // 法线朝向 +X（主光传播方向）
  ruling.position.set(0, W(axisMm), zCenter);
  ruling.renderOrder = 1;
  group.add(ruling);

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
  stem.name = "grating_stem";
  stem.castShadow = true;
  group.add(stem);

  return group;
}
