import * as THREE from "three";
import { CARRIAGE_TOP_Y_MM, OPTICAL_AXIS_Y_MM, mmToWorld } from "../../types";
import { createSharedMaterials } from "../materials";

const W = mmToWorld;

/** 滑座可选参数（保持原有两参数签名完全兼容） */
export interface CarriageOptions {
  /**
   * 立柱顶端距光轴中心的落差 (mm)，默认 30（与旧版骨架一致）。
   * 体积较大的器材（如 SZ13 白屏）可传入更大的值，让立柱顶端精确托在其下沿。
   */
  mountGapMm?: number;
  /** 正面编号贴纸上的编号来源（一般是器材 id），内部会提取其中的数字 */
  label?: string;
}

const WIDTH_X_MM = 72; // 滑座 X 向宽度
const DEPTH_Z_MM = 82; // 滑座 Z 向深度
const BODY_GAP_MM = 0.4; // 与导轨顶面的间隙
const EAR_DROP_MM = 9; // 折耳向下包住导轨边缘的高度
const EAR_THICK_MM = 2.2;
const EAR_INNER_Z_MM = 38.6; // 折耳内侧面（导轨最宽处 ±38 之外）
const NOTCH_HALF_MM = 11; // +Z 侧读数缺口半宽
const SLEEVE_TOP_MM = 52; // 黑色套筒顶面高度
const ROD_BOTTOM_MM = 40; // 伸缩立柱在套筒内的起点
const MIN_POST_TOP_MM = CARRIAGE_TOP_Y_MM + 20;

const stickerCache = new Map<string, THREE.CanvasTexture>();

/** 从器材 id 中提取两位数字作为编号贴纸内容 */
function resolveLabelText(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(-2);
  return digits.length > 0 ? digits.padStart(2, "0") : "07";
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 红框编号贴纸贴图（白色底 + 红色圆角框 + 手写体编号） */
function createStickerTexture(raw: string): THREE.CanvasTexture {
  const text = resolveLabelText(raw);
  const cached = stickerCache.get(text);
  if (cached) return cached;

  const canvas = document.createElement("canvas");
  canvas.width = 200;
  canvas.height = 140;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#f7f4ea";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#c9281d";
    ctx.lineWidth = 12;
    roundRectPath(ctx, 10, 10, 180, 120, 18);
    ctx.stroke();
    ctx.fillStyle = "#1b1b1b";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = 'italic 700 74px "Segoe Script", "Comic Sans MS", "Arial", sans-serif';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 4);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  stickerCache.set(text, texture);
  return texture;
}

/** 倒三角指针几何体（XY 平面内，沿 +Z 拉伸） */
function createPointerGeometry(
  halfWidthMm: number,
  baseYMm: number,
  apexYMm: number,
  depthMm: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-W(halfWidthMm), W(baseYMm));
  shape.lineTo(W(halfWidthMm), W(baseYMm));
  shape.lineTo(0, W(apexYMm));
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: W(depthMm), bevelEnabled: false });
}

/** 轴线沿世界 X 方向的圆柱 */
function createXAxisCylinder(
  radiusMm: number,
  lengthMm: number,
  segments: number,
  material: THREE.Material
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(W(radiusMm), W(radiusMm), W(lengthMm), segments),
    material
  );
  mesh.rotation.z = Math.PI / 2;
  return mesh;
}

/** 轴线沿世界 Y 方向的圆柱 */
function createYAxisCylinder(
  radiusMm: number,
  heightMm: number,
  segments: number,
  material: THREE.Material
): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.CylinderGeometry(W(radiusMm), W(radiusMm), W(heightMm), segments),
    material
  );
}

/**
 * 构建米黄色倒 U 形滑座 + 黑色套筒底座 + 可升降伸缩立柱（WorkBuddy #1 领地）
 * 所有导轨上的器材都会复用该底座。
 * @param heightOffsetMm 相对标准光轴 180 mm 的竖直偏移 (mm)
 * @param selected 是否高亮选中
 * @param options 可选：立柱顶端落差、编号贴纸内容
 */
export function buildCarriageAndPost(
  heightOffsetMm: number,
  selected = false,
  options: CarriageOptions = {}
): THREE.Group {
  const group = new THREE.Group();
  group.name = "carriage_and_post";
  const mats = createSharedMaterials();
  const mountGapMm = options.mountGapMm ?? 30;
  const label = options.label ?? "";

  // ---------- 1) 滑座本体（倒 U 形：顶板 + 两侧包住导轨边缘的折耳） ----------
  const bodyHeightMm = CARRIAGE_TOP_Y_MM - BODY_GAP_MM;
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(W(WIDTH_X_MM), W(bodyHeightMm), W(DEPTH_Z_MM)),
    mats.carriageBrass
  );
  body.position.set(0, W(BODY_GAP_MM + bodyHeightMm / 2), 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 顶板与下体的装配接缝
  const seam = new THREE.Mesh(
    new THREE.BoxGeometry(W(WIDTH_X_MM + 0.4), W(0.8), W(DEPTH_Z_MM + 0.4)),
    mats.railGroove
  );
  seam.position.set(0, W(20), 0);
  group.add(seam);

  // -Z 侧完整折耳；+Z 侧折耳中间留出读数缺口，露出导轨刻度条
  const earHeightMm = EAR_DROP_MM + BODY_GAP_MM;
  const earCenterYMm = (BODY_GAP_MM - EAR_DROP_MM) / 2;
  const earCenterZMm = EAR_INNER_Z_MM + EAR_THICK_MM / 2;

  const backEar = new THREE.Mesh(
    new THREE.BoxGeometry(W(WIDTH_X_MM), W(earHeightMm), W(EAR_THICK_MM)),
    mats.carriageBrass
  );
  backEar.position.set(0, W(earCenterYMm), W(-earCenterZMm));
  backEar.castShadow = true;
  group.add(backEar);

  const frontEarWidthMm = (WIDTH_X_MM - 2 * NOTCH_HALF_MM) / 2;
  const frontEarGeo = new THREE.BoxGeometry(W(frontEarWidthMm), W(earHeightMm), W(EAR_THICK_MM));
  for (const xSign of [-1, 1]) {
    const ear = new THREE.Mesh(frontEarGeo, mats.carriageBrass);
    ear.position.set(
      W(xSign * (NOTCH_HALF_MM + frontEarWidthMm / 2)),
      W(earCenterYMm),
      W(earCenterZMm)
    );
    ear.castShadow = true;
    group.add(ear);
  }

  // ---------- 2) +Z 正面红色/白色三角刻度对齐指针 ----------
  const frontZMm = DEPTH_Z_MM / 2;
  const pointerWhite = new THREE.Mesh(
    createPointerGeometry(6.2, 8, -1.8, 0.7),
    new THREE.MeshStandardMaterial({ color: 0xf6f6f1, roughness: 0.55, metalness: 0.05 })
  );
  pointerWhite.name = "carriage_index_pointer";
  pointerWhite.position.set(0, 0, W(frontZMm + 0.15));
  group.add(pointerWhite);

  const pointerRed = new THREE.Mesh(
    createPointerGeometry(4.4, 6.8, -0.6, 0.7),
    new THREE.MeshStandardMaterial({ color: 0xd4261c, roughness: 0.4, metalness: 0.1 })
  );
  pointerRed.position.set(0, 0, W(frontZMm + 0.5));
  group.add(pointerRed);

  // ---------- 3) 正面红框编号贴纸 ----------
  const sticker = new THREE.Mesh(
    new THREE.PlaneGeometry(W(20), W(14)),
    new THREE.MeshStandardMaterial({
      map: createStickerTexture(label),
      roughness: 0.65,
      metalness: 0.05
    })
  );
  sticker.position.set(W(23), W(21), W(frontZMm + 0.25));
  group.add(sticker);

  // 正面两颗固定螺丝
  for (const xSign of [-1, 1]) {
    const screw = new THREE.Mesh(
      new THREE.CylinderGeometry(W(2.6), W(2.6), W(1.4), 12),
      mats.steel
    );
    screw.rotation.x = Math.PI / 2;
    screw.position.set(W(xSign * 25), W(7), W(frontZMm + 0.5));
    group.add(screw);
  }

  // ---------- 4) 侧面黄铜滚花锁紧旋钮（+X 侧） ----------
  const knurlBrass = new THREE.MeshStandardMaterial({
    color: 0xd4ad52,
    metalness: 0.85,
    roughness: 0.32,
    flatShading: true
  });
  const sideX = WIDTH_X_MM / 2;
  const knobStem = createXAxisCylinder(2.4, 7, 12, mats.steel);
  knobStem.position.set(W(sideX + 3.5), W(14), 0);
  group.add(knobStem);

  const knobBody = createXAxisCylinder(6.8, 7, 20, mats.brassKnob);
  knobBody.position.set(W(sideX + 10.5), W(14), 0);
  knobBody.castShadow = true;
  group.add(knobBody);

  const knobKnurl = createXAxisCylinder(7.4, 3, 20, knurlBrass);
  knobKnurl.position.set(W(sideX + 10.5), W(14), 0);
  group.add(knobKnurl);

  // ---------- 5) 黑色阳极氧化粗套筒底座 ----------
  const flange = createYAxisCylinder(16, 4, 28, mats.blackAnodized);
  flange.position.set(0, W(CARRIAGE_TOP_Y_MM + 2), 0);
  flange.castShadow = true;
  group.add(flange);

  const sleeveHeightMm = SLEEVE_TOP_MM - (CARRIAGE_TOP_Y_MM + 4);
  const sleeve = createYAxisCylinder(12.5, sleeveHeightMm, 28, mats.blackAnodized);
  sleeve.position.set(0, W(CARRIAGE_TOP_Y_MM + 4 + sleeveHeightMm / 2), 0);
  sleeve.castShadow = true;
  group.add(sleeve);

  const collar = createYAxisCylinder(14.2, 8, 18, mats.blackAnodized);
  collar.position.set(0, W(SLEEVE_TOP_MM - 4), 0);
  collar.castShadow = true;
  group.add(collar);

  // 套筒锁紧螺丝（黄铜滚花）
  const lockStem = createXAxisCylinder(1.8, 8, 10, mats.steel);
  lockStem.position.set(W(14.2 + 4), W(SLEEVE_TOP_MM - 4), 0);
  group.add(lockStem);

  const lockKnob = createXAxisCylinder(4.6, 5, 14, knurlBrass);
  lockKnob.position.set(W(14.2 + 10.5), W(SLEEVE_TOP_MM - 4), 0);
  lockKnob.castShadow = true;
  group.add(lockKnob);

  // ---------- 6) 可升降伸缩细立柱（顶端精确托到光轴中心下方） ----------
  const postTopMm = Math.max(
    MIN_POST_TOP_MM,
    OPTICAL_AXIS_Y_MM + heightOffsetMm - mountGapMm
  );
  const rodHeightMm = Math.max(6, postTopMm - ROD_BOTTOM_MM);
  const rod = createYAxisCylinder(8, rodHeightMm, 24, mats.steel);
  rod.name = "carriage_post_rod";
  rod.position.set(0, W(ROD_BOTTOM_MM + rodHeightMm / 2), 0);
  rod.castShadow = true;
  group.add(rod);

  // ---------- 7) 选中态：金色棱边发光 + 青色底座光环（保持金属质感） ----------
  if (selected) {
    const goldGlow = new THREE.MeshStandardMaterial({
      color: 0xffc94d,
      emissive: 0xffb300,
      emissiveIntensity: 1.5,
      roughness: 0.35,
      metalness: 0.2
    });
    const barMm = 1.6;
    const topYMm = CARRIAGE_TOP_Y_MM + barMm / 2 - 0.2;
    const xEdge = WIDTH_X_MM / 2;
    const zEdge = DEPTH_Z_MM / 2;

    for (const zSign of [-1, 1]) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(W(WIDTH_X_MM + barMm), W(barMm), W(barMm)),
        goldGlow
      );
      bar.position.set(0, W(topYMm), W(zSign * zEdge));
      group.add(bar);
    }
    for (const xSign of [-1, 1]) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(W(barMm), W(barMm), W(DEPTH_Z_MM + barMm)),
        goldGlow
      );
      bar.position.set(W(xSign * xEdge), W(topYMm), 0);
      group.add(bar);
    }

    const cyanGlow = new THREE.MeshStandardMaterial({
      color: 0x4de3ff,
      emissive: 0x18c8ff,
      emissiveIntensity: 1.7,
      roughness: 0.3,
      metalness: 0.1
    });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(W(17.2), W(1.1), 10, 40), cyanGlow);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, W(CARRIAGE_TOP_Y_MM + 2), 0);
    group.add(halo);
  }

  return group;
}
