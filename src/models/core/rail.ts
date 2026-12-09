import * as THREE from "three";
import { mmToWorld } from "../../types";
import { createSharedMaterials } from "../materials";

const W = mmToWorld;

/** 导轨截面关键尺寸 (mm) */
const HALF_DEPTH_MM = 38; // 导轨最大半深：z ∈ [-38, +38]
const TOP_HALF_MM = 30; // 顶面半宽：z ∈ [-30, +30]
const BOTTOM_Y_MM = -58; // 梁体底面
const BEVEL_BOTTOM_Y_MM = -14; // +Z 侧刻度斜坡下沿
const LAND_DROP_MM = 0.6; // 顶面钢条下沉量（钢条顶面正好落在 y = 0）
const SCALE_STRIP_MM = 14.4; // 刻度条物理宽度
const MAX_TEX_WIDTH = 8192; // 单张刻度贴图最大像素宽度（兼容主流显卡上限）

const scaleTextureCache = new Map<number, THREE.CanvasTexture>();
const plateTextureCache = new Map<number, THREE.CanvasTexture>();

/** 导轨 (z, y) 截面轮廓：工业灰梁体 + 顶部两条导轨滑槽 + 中间凹槽 + 两侧刻度斜坡 */
const RAIL_PROFILE: Array<[number, number]> = [
  [-30, BOTTOM_Y_MM],
  [30, BOTTOM_Y_MM],
  [HALF_DEPTH_MM, -46],
  [HALF_DEPTH_MM, BEVEL_BOTTOM_Y_MM],
  [TOP_HALF_MM, -LAND_DROP_MM],
  [24.5, -LAND_DROP_MM],
  [23.5, -5.5],
  [17, -5.5],
  [16, -LAND_DROP_MM],
  [8.5, -LAND_DROP_MM],
  [7.5, -9.5],
  [-7.5, -9.5],
  [-8.5, -LAND_DROP_MM],
  [-16, -LAND_DROP_MM],
  [-17, -5.5],
  [-23.5, -5.5],
  [-24.5, -LAND_DROP_MM],
  [-TOP_HALF_MM, -LAND_DROP_MM],
  [-HALF_DEPTH_MM, BEVEL_BOTTOM_Y_MM],
  [-HALF_DEPTH_MM, -46]
];

/** 顶面四条钢质导轨条（z 中心与宽度，mm） */
const STEEL_LANDS: Array<{ z: number; width: number }> = [
  { z: 27.25, width: 5.1 },
  { z: 12.25, width: 7.1 },
  { z: -12.25, width: 7.1 },
  { z: -27.25, width: 5.1 }
];

/**
 * 动态绘制导轨黑底白字毫米刻度尺贴图。
 * 每 1 mm 细刻度、每 5 mm 中刻度、每 10 mm 大刻度并标注厘米数字，
 * 其中每 50 mm（即 5 cm）用更大字号突出显示 0, 5, 10, 15 …
 */
function createRailScaleTexture(railLengthMm: number): THREE.CanvasTexture {
  const cached = scaleTextureCache.get(railLengthMm);
  if (cached) return cached;

  const pxPerMm = Math.max(2, Math.min(10, Math.floor(MAX_TEX_WIDTH / Math.max(1, railLengthMm))));
  const width = Math.max(64, Math.round(railLengthMm * pxPerMm));
  const height = Math.max(24, Math.round(SCALE_STRIP_MM * pxPerMm));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#0d1013";
    ctx.fillRect(0, 0, width, height);

    // 上下两条金属包边
    const edge = Math.max(1, pxPerMm * 0.35);
    ctx.fillStyle = "#454d54";
    ctx.fillRect(0, 0, width, edge);
    ctx.fillRect(0, height - edge, width, edge);

    const tickTop = pxPerMm * 1.1;
    const fineLen = pxPerMm * 3.0;
    const midLen = pxPerMm * 5.0;
    const longLen = pxPerMm * 7.2;

    ctx.strokeStyle = "#f4f6f7";
    ctx.lineCap = "butt";
    for (let mm = 0; mm <= railLengthMm; mm++) {
      const x = mm * pxPerMm;
      const isTen = mm % 10 === 0;
      const isFive = mm % 5 === 0;
      ctx.lineWidth = Math.max(1, pxPerMm * (isTen ? 0.42 : isFive ? 0.28 : 0.16));
      ctx.beginPath();
      ctx.moveTo(x, tickTop);
      ctx.lineTo(x, tickTop + (isTen ? longLen : isFive ? midLen : fineLen));
      ctx.stroke();
    }

    ctx.fillStyle = "#f4f6f7";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const textTop = tickTop + longLen + pxPerMm * 0.7;
    for (let mm = 0; mm <= railLengthMm; mm += 10) {
      const isMajor = mm % 50 === 0;
      const fontPx = Math.max(8, pxPerMm * (isMajor ? 4.6 : 3.2));
      ctx.font = `${isMajor ? 700 : 600} ${fontPx}px "Arial", "Helvetica Neue", "Microsoft YaHei", sans-serif`;
      const x = mm * pxPerMm;
      const clampedX = Math.min(Math.max(x, fontPx * 0.8), width - fontPx * 0.8);
      ctx.fillText(String(mm / 10), clampedX, textTop);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  scaleTextureCache.set(railLengthMm, texture);
  return texture;
}

/** 导轨侧面铝制铭牌贴图 */
function createNamePlateTexture(railLengthMm: number): THREE.CanvasTexture {
  const cached = plateTextureCache.get(railLengthMm);
  if (cached) return cached;

  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 88;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#1b2a3a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#c9d2da";
    ctx.lineWidth = 4;
    ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
    ctx.fillStyle = "#eef3f7";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '700 30px "Microsoft YaHei", "SimHei", "Arial", sans-serif';
    ctx.fillText("光具座", canvas.width / 2, 32);
    ctx.font = '600 22px "Arial", "Microsoft YaHei", sans-serif';
    ctx.fillText(`${railLengthMm} mm`, canvas.width / 2, 62);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  plateTextureCache.set(railLengthMm, texture);
  return texture;
}

/** 在导轨两端（及长导轨中部）添加重型支撑脚垫与调平底脚 */
function addSupportFoot(group: THREE.Group, xCenterMm: number, castIron: THREE.Material): void {
  const padHeightMm = 14;
  const pad = new THREE.Mesh(new THREE.BoxGeometry(W(64), W(padHeightMm), W(96)), castIron);
  pad.position.set(W(xCenterMm), W(BOTTOM_Y_MM - padHeightMm / 2), 0);
  pad.castShadow = true;
  pad.receiveShadow = true;
  group.add(pad);

  // 脚垫两侧加强筋
  for (const zSign of [-1, 1]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(W(20), W(padHeightMm + 10), W(6)), castIron);
    rib.position.set(W(xCenterMm), W(BOTTOM_Y_MM - padHeightMm / 2 + 5), W(zSign * 45));
    group.add(rib);
  }

  // 调平底脚：螺杆 + 调节环 + 底垫
  for (const zSign of [-1, 1]) {
    const zMm = zSign * 30;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(W(4), W(4), W(8), 12), castIron);
    stem.position.set(W(xCenterMm), W(BOTTOM_Y_MM - padHeightMm - 4), W(zMm));
    group.add(stem);

    const ring = new THREE.Mesh(new THREE.CylinderGeometry(W(11), W(11), W(4), 16), castIron);
    ring.position.set(W(xCenterMm), W(BOTTOM_Y_MM - padHeightMm - 6), W(zMm));
    group.add(ring);

    const foot = new THREE.Mesh(new THREE.CylinderGeometry(W(13), W(14), W(5), 20), castIron);
    foot.position.set(W(xCenterMm), W(BOTTOM_Y_MM - padHeightMm - 10.5), W(zMm));
    foot.castShadow = true;
    group.add(foot);
  }
}

/**
 * 构建光具座导轨 3D 模型（WorkBuddy #1 领地）
 * 坐标系约定：导轨顶面位于 y = 0，x 范围 [0, mmToWorld(railLengthMm)]，+Z 朝向操作者。
 * 刻度尺位于 +Z 侧斜坡上，刻度 0 点对齐导轨左端 x = 0。
 */
export function buildRailMesh(railLengthMm: number): THREE.Group {
  const group = new THREE.Group();
  group.name = "optical_rail";
  const mats = createSharedMaterials();

  const lengthMm = Math.max(200, Math.round(railLengthMm));
  const len = W(lengthMm);

  // 1) 梁体：截面沿 +X 拉伸
  const shape = new THREE.Shape();
  RAIL_PROFILE.forEach(([zMm, yMm], index) => {
    if (index === 0) shape.moveTo(W(zMm), W(yMm));
    else shape.lineTo(W(zMm), W(yMm));
  });
  shape.closePath();
  const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, steps: 1 });
  // 拉伸方向 local +Z → 世界 +X；截面 local X → 世界 Z
  bodyGeo.rotateY(-Math.PI / 2);
  bodyGeo.translate(len, 0, 0);
  const body = new THREE.Mesh(bodyGeo, mats.railMetal);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 2) 顶面四条钢质导轨条（顶面精确落在 y = 0）
  for (const land of STEEL_LANDS) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(len, W(LAND_DROP_MM), W(land.width)), mats.steel);
    strip.position.set(len / 2, W(-LAND_DROP_MM / 2), W(land.z));
    strip.receiveShadow = true;
    group.add(strip);
  }

  // 3) 两条滑槽与中间凹槽的深色槽底
  const grooveBottoms: Array<{ z: number; width: number; y: number }> = [
    { z: 20.25, width: 6.2, y: -5.5 },
    { z: -20.25, width: 6.2, y: -5.5 },
    { z: 0, width: 14.6, y: -9.5 }
  ];
  for (const groove of grooveBottoms) {
    const liner = new THREE.Mesh(new THREE.BoxGeometry(len, W(0.5), W(groove.width)), mats.railGroove);
    liner.position.set(len / 2, W(groove.y + 0.25), W(groove.z));
    group.add(liner);
  }

  // 4) 两侧凹槽的深色嵌条（增强工业细节）
  for (const zSign of [-1, 1]) {
    const inset = new THREE.Mesh(new THREE.BoxGeometry(len - W(24), W(5), W(0.6)), mats.railGroove);
    inset.position.set(len / 2, W(-32), W(zSign * (HALF_DEPTH_MM + 0.1)));
    group.add(inset);
  }

  // 5) +Z 侧斜坡上的黑底白字毫米刻度尺（CanvasTexture 动态绘制）
  const bevelDz = HALF_DEPTH_MM - TOP_HALF_MM;
  const bevelDy = -BEVEL_BOTTOM_Y_MM - LAND_DROP_MM;
  const bevelLen = Math.hypot(bevelDz, bevelDy);
  const tilt = Math.atan2(bevelDz, bevelDy);
  const normalZ = bevelDy / bevelLen;
  const normalY = bevelDz / bevelLen;
  const midZ = (HALF_DEPTH_MM + TOP_HALF_MM) / 2;
  const midY = (BEVEL_BOTTOM_Y_MM - LAND_DROP_MM) / 2;

  const scaleTexture = createRailScaleTexture(lengthMm);
  const scaleMat = new THREE.MeshStandardMaterial({
    map: scaleTexture,
    emissiveMap: scaleTexture,
    emissive: 0xffffff,
    emissiveIntensity: 0.28,
    roughness: 0.5,
    metalness: 0.15
  });
  const scale = new THREE.Mesh(new THREE.PlaneGeometry(len, W(SCALE_STRIP_MM)), scaleMat);
  scale.name = "rail_scale_strip";
  scale.rotation.x = -tilt;
  scale.position.set(len / 2, W(midY + normalY * 0.3), W(midZ + normalZ * 0.3));
  group.add(scale);

  // 6) 铝制铭牌
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(W(72), W(20)),
    new THREE.MeshStandardMaterial({
      map: createNamePlateTexture(lengthMm),
      roughness: 0.4,
      metalness: 0.5
    })
  );
  plate.position.set(W(110), W(-30), W(HALF_DEPTH_MM + 0.35));
  group.add(plate);

  // 7) 两端（及长导轨中部）重型支撑脚垫与调平底脚
  const castIron = new THREE.MeshStandardMaterial({ color: 0x2c3238, metalness: 0.6, roughness: 0.55 });
  addSupportFoot(group, 34, castIron);
  addSupportFoot(group, lengthMm - 34, castIron);
  if (lengthMm >= 1400) addSupportFoot(group, lengthMm / 2, castIron);

  return group;
}
