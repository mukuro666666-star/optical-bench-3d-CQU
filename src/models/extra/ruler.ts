import * as THREE from "three";
import {
  CARRIAGE_TOP_Y_MM,
  OPTICAL_AXIS_Y_MM,
  mmToWorld,
  type BenchComponent
} from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "../core/carriage";

/**
 * 竖直不锈钢毫米尺（WorkBuddy #2 领地）
 *
 * 还原 reference_photos/02 与 04 中的竖直钢尺：
 * - 银灰拉丝不锈钢尺身（高 260 mm、宽 28 mm、厚 2.5 mm）
 * - 双面（±X 两个宽面）高清毫米/厘米刻度，厘米数用黑字、逢 5 cm 用红字
 * - 通过黑色锁紧夹具 + 黄铜滚花旋钮固定在立柱顶端
 *
 * 刻度 0 位于尺身下沿，向上递增；尺身整体以光轴高度为中心，
 * 下沿在高度偏移较小时自动上移，避免与滑座顶面穿模。
 */

const W = mmToWorld;

const RULER_HEIGHT_MM = 260;
const RULER_WIDTH_MM = 28;
const RULER_THICKNESS_MM = 2.5;
const CLAMP_SIZE_X_MM = 18;
const CLAMP_SIZE_Y_MM = 16;
const CLAMP_SIZE_Z_MM = 34;
const CLAMP_BOTTOM_OFFSET_MM = -2; // 夹具下沿略低于立柱顶端，包住立柱
const CARRIAGE_CLEARANCE_MM = 12; // 尺身下沿距滑座顶面的最小间隙
const MIN_POST_TOP_MM = CARRIAGE_TOP_Y_MM + 20; // 与 core/carriage.ts 的下限保持一致

const scaleTextureCache = new Map<string, THREE.CanvasTexture>();

/** 绘制双面共用的毫米/厘米刻度贴图（0 在下沿，向上递增） */
function createScaleTexture(): THREE.CanvasTexture {
  const key = `${RULER_HEIGHT_MM}x${RULER_WIDTH_MM}`;
  const cached = scaleTextureCache.get(key);
  if (cached) return cached;

  const pxPerMm = 10;
  const width = RULER_WIDTH_MM * pxPerMm;
  const height = RULER_HEIGHT_MM * pxPerMm;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    // 拉丝不锈钢底色：沿尺身长度方向的细密明暗条纹
    ctx.fillStyle = "#d7dce0";
    ctx.fillRect(0, 0, width, height);
    let seed = 20261209;
    for (let i = 0; i < 520; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const x = seed % width;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const alpha = 0.03 + ((seed % 100) / 100) * 0.07;
      ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(70,84,94,${alpha})`;
      ctx.fillRect(x, 0, 1, height);
    }

    const toY = (mm: number): number => (RULER_HEIGHT_MM - mm) * pxPerMm;
    const ink = "#14181b";

    // 两侧边缘的毫米刻度：1 mm 细线 / 5 mm 中线 / 10 mm 粗线
    ctx.strokeStyle = ink;
    ctx.lineCap = "butt";
    for (let mm = 0; mm <= RULER_HEIGHT_MM; mm++) {
      const isTen = mm % 10 === 0;
      const isFive = mm % 5 === 0;
      const len = (isTen ? 7.5 : isFive ? 5.5 : 3.4) * pxPerMm;
      ctx.lineWidth = Math.max(1, (isTen ? 0.5 : isFive ? 0.36 : 0.24) * pxPerMm);
      const y = toY(mm);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(len, y);
      ctx.moveTo(width, y);
      ctx.lineTo(width - len, y);
      ctx.stroke();
    }

    // 厘米数字：每 1 cm 一个黑字，逢 5 cm 用红字并略放大
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const fontFamily = '"Arial", "Helvetica Neue", "Microsoft YaHei", sans-serif';
    for (let cm = 0; cm * 10 <= RULER_HEIGHT_MM; cm++) {
      const isFive = cm % 5 === 0;
      ctx.fillStyle = isFive ? "#c0271c" : ink;
      ctx.font = `700 ${(isFive ? 5.4 : 4.2) * pxPerMm}px ${fontFamily}`;
      ctx.fillText(String(cm), width / 2, toY(cm * 10));
    }

    // 顶部单位标注
    ctx.fillStyle = ink;
    ctx.font = `600 ${3.2 * pxPerMm}px ${fontFamily}`;
    ctx.fillText("mm", width / 2, toY(RULER_HEIGHT_MM - 9));
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  scaleTextureCache.set(key, texture);
  return texture;
}

export function buildSteelRulerMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `steel_ruler_${component.id}`;
  const mats = createSharedMaterials();

  const axisMm = OPTICAL_AXIS_Y_MM + component.heightOffsetMm;
  const zCenter = W(component.lateralOffsetMm);

  // 尺身下沿：默认以光轴为中心，高度偏移较小时上移以避开滑座顶面
  const rulerBottomMm = Math.max(
    axisMm - RULER_HEIGHT_MM / 2,
    CARRIAGE_TOP_Y_MM + CARRIAGE_CLEARANCE_MM
  );
  // 立柱顶端与 core/carriage.ts 的下限保持一致
  const postTopMm = Math.max(MIN_POST_TOP_MM, rulerBottomMm);

  group.add(
    buildCarriageAndPost(component.heightOffsetMm, selected, {
      mountGapMm: axisMm - postTopMm,
      label: component.id
    })
  );

  // ---------- 尺身：±X 两个宽面贴刻度，其余面为素面不锈钢 ----------
  const scaleTexture = createScaleTexture();
  const scaleMaterial = new THREE.MeshStandardMaterial({
    map: scaleTexture,
    emissiveMap: scaleTexture,
    emissive: 0xffffff,
    emissiveIntensity: 0.12,
    metalness: 0.55,
    roughness: 0.42
  });
  const ruler = new THREE.Mesh(
    new THREE.BoxGeometry(W(RULER_THICKNESS_MM), W(RULER_HEIGHT_MM), W(RULER_WIDTH_MM)),
    // BoxGeometry 面序：+X, -X, +Y, -Y, +Z, -Z
    [scaleMaterial, scaleMaterial, mats.steel, mats.steel, mats.steel, mats.steel]
  );
  ruler.name = "steel_ruler_body";
  ruler.position.set(0, W(rulerBottomMm + RULER_HEIGHT_MM / 2), zCenter);
  ruler.castShadow = true;
  ruler.receiveShadow = true;
  group.add(ruler);

  // ---------- 黑色锁紧夹具（包住立柱顶端与尺身下沿） ----------
  const clampCenterYMm = postTopMm + CLAMP_BOTTOM_OFFSET_MM + CLAMP_SIZE_Y_MM / 2;
  const clampBlock = new THREE.Mesh(
    new THREE.BoxGeometry(W(CLAMP_SIZE_X_MM), W(CLAMP_SIZE_Y_MM), W(CLAMP_SIZE_Z_MM)),
    mats.blackAnodized
  );
  clampBlock.name = "steel_ruler_clamp";
  clampBlock.position.set(0, W(clampCenterYMm), zCenter);
  clampBlock.castShadow = true;
  clampBlock.receiveShadow = true;
  group.add(clampBlock);

  // ---------- 黄铜滚花锁紧旋钮（夹具 +X 侧） ----------
  const knobStem = new THREE.Mesh(
    new THREE.CylinderGeometry(W(2.4), W(2.4), W(7), 12),
    mats.steel
  );
  knobStem.rotation.z = Math.PI / 2;
  knobStem.position.set(W(CLAMP_SIZE_X_MM / 2 + 3.5), W(clampCenterYMm), zCenter);
  group.add(knobStem);

  const knobBody = new THREE.Mesh(
    new THREE.CylinderGeometry(W(6.8), W(6.8), W(7), 20),
    mats.brassKnob
  );
  knobBody.name = "steel_ruler_knob";
  knobBody.rotation.z = Math.PI / 2;
  knobBody.position.set(W(CLAMP_SIZE_X_MM / 2 + 10.5), W(clampCenterYMm), zCenter);
  knobBody.castShadow = true;
  group.add(knobBody);

  const knobKnurl = new THREE.Mesh(
    new THREE.CylinderGeometry(W(7.4), W(7.4), W(3), 20),
    new THREE.MeshStandardMaterial({
      color: 0xd4ad52,
      metalness: 0.85,
      roughness: 0.32,
      flatShading: true
    })
  );
  knobKnurl.rotation.z = Math.PI / 2;
  knobKnurl.position.set(W(CLAMP_SIZE_X_MM / 2 + 10.5), W(clampCenterYMm), zCenter);
  group.add(knobKnurl);

  return group;
}
