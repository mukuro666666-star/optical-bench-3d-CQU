import * as THREE from "three";
import { OPTICAL_AXIS_Y_MM, mmToWorld, type BenchComponent } from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "./carriage";

const W = mmToWorld;

/** 白屏几何常量 (mm) */
const PANEL_HEIGHT_RATIO = 1.22; // 面板高 = 宽 × 1.22
const BOARD_SCALE = 1.04; // 黑色背板略大于白色面板
const BOARD_THICKNESS_MM = 5;
const BOARD_CENTER_X_MM = 0.5; // 背板中心略微偏向 +X，让迎光面贴近 x ≈ -2
const FACE_OFFSET_MM = 0.3; // 白色面板浮在背板迎光面之外
const STEM_LENGTH_MM = 6; // 立柱顶端到背板下沿的连接杆长度

/** 十字刻度范围 (mm) */
const H_AXIS_MIN_MM = -45;
const H_AXIS_MAX_MM = 45;
const V_AXIS_MIN_MM = -60;
const V_AXIS_MAX_MM = 50;

const screenTextureCache = new Map<string, THREE.CanvasTexture>();

/**
 * 动态绘制 SZ13 白屏十字毫米刻度贴图。
 * 贴图像素与面板物理尺寸严格按比例映射，保证屏上 1 mm 刻度与真实尺寸一致。
 */
function createScreenTexture(panelWidthMm: number, panelHeightMm: number): THREE.CanvasTexture {
  const key = `${panelWidthMm.toFixed(1)}x${panelHeightMm.toFixed(1)}`;
  const cached = screenTextureCache.get(key);
  if (cached) return cached;

  const pxPerMm = Math.min(10, Math.max(3, 2048 / panelWidthMm));
  const width = Math.max(64, Math.round(panelWidthMm * pxPerMm));
  const height = Math.max(64, Math.round(panelHeightMm * pxPerMm));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const cx = width / 2;
    const cy = height / 2;
    const toX = (mm: number): number => cx + mm * pxPerMm;
    const toY = (mm: number): number => cy - mm * pxPerMm;

    // 白纸底色
    ctx.fillStyle = "#f7f6ef";
    ctx.fillRect(0, 0, width, height);

    // 面板外框
    ctx.strokeStyle = "#2b2b2b";
    ctx.lineWidth = Math.max(1, pxPerMm * 0.25);
    ctx.strokeRect(
      pxPerMm * 1.2,
      pxPerMm * 1.2,
      width - pxPerMm * 2.4,
      height - pxPerMm * 2.4
    );

    const ink = "#111111";
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineCap = "butt";

    // 十字主轴线
    ctx.lineWidth = Math.max(1, pxPerMm * 0.32);
    ctx.beginPath();
    ctx.moveTo(toX(H_AXIS_MIN_MM), toY(0));
    ctx.lineTo(toX(H_AXIS_MAX_MM), toY(0));
    ctx.moveTo(toX(0), toY(V_AXIS_MIN_MM));
    ctx.lineTo(toX(0), toY(V_AXIS_MAX_MM));
    ctx.stroke();

    // 水平轴刻度：1 mm 细线 / 5 mm 中线 / 10 mm 粗线
    for (let mm = H_AXIS_MIN_MM; mm <= H_AXIS_MAX_MM; mm++) {
      const isTen = mm % 10 === 0;
      const isFive = mm % 5 === 0;
      const halfLen = isTen ? 5.2 : isFive ? 3.8 : 2.4;
      ctx.lineWidth = Math.max(1, pxPerMm * (isTen ? 0.42 : isFive ? 0.28 : 0.16));
      ctx.beginPath();
      ctx.moveTo(toX(mm), toY(-halfLen));
      ctx.lineTo(toX(mm), toY(halfLen));
      ctx.stroke();
    }

    // 竖直轴刻度
    for (let mm = V_AXIS_MIN_MM; mm <= V_AXIS_MAX_MM; mm++) {
      const isTen = mm % 10 === 0;
      const isFive = mm % 5 === 0;
      const halfLen = isTen ? 5.2 : isFive ? 3.8 : 2.4;
      ctx.lineWidth = Math.max(1, pxPerMm * (isTen ? 0.42 : isFive ? 0.28 : 0.16));
      ctx.beginPath();
      ctx.moveTo(toX(-halfLen), toY(mm));
      ctx.lineTo(toX(halfLen), toY(mm));
      ctx.stroke();
    }

    // 刻度数字
    const labelPx = Math.max(8, pxPerMm * 3.4);
    ctx.font = `600 ${labelPx}px "Arial", "Helvetica Neue", "Microsoft YaHei", sans-serif`;
    ctx.textBaseline = "middle";

    ctx.textAlign = "center";
    for (let mm = H_AXIS_MIN_MM; mm <= H_AXIS_MAX_MM; mm += 10) {
      if (mm === 0) continue;
      ctx.fillText(String(Math.abs(mm)), toX(mm), toY(7.2));
    }

    ctx.textAlign = "left";
    for (let mm = V_AXIS_MIN_MM; mm <= V_AXIS_MAX_MM; mm += 10) {
      if (mm === 0) continue;
      ctx.fillText(String(Math.abs(mm)), toX(6.4), toY(mm));
    }

    // 左下角型号字样
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#1c1c1c";
    ctx.font = `700 ${Math.max(10, pxPerMm * 4.2)}px "Microsoft YaHei", "SimHei", "Arial", sans-serif`;
    ctx.fillText(
      "SZ13 白屏",
      pxPerMm * 5,
      height - pxPerMm * 6
    );
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  screenTextureCache.set(key, texture);
  return texture;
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

/** 顶部粉色长尾夹：梯形夹体 + 两个银色金属握柄环 */
function buildBinderClip(mats: ReturnType<typeof createSharedMaterials>): THREE.Group {
  const clip = new THREE.Group();
  clip.name = "pink_binder_clip";

  const jawHalfMm = 3.2; // 夹口半宽（略大于背板厚度）
  const spineHalfMm = 11; // 夹背半宽
  const jawDropMm = 9; // 夹口咬住背板上沿的深度
  const spineRiseMm = 11; // 夹背高出背板上沿
  const clipLengthMm = 42;

  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-W(jawHalfMm), W(-jawDropMm));
  bodyShape.lineTo(W(jawHalfMm), W(-jawDropMm));
  bodyShape.lineTo(W(spineHalfMm), W(spineRiseMm));
  bodyShape.lineTo(-W(spineHalfMm), W(spineRiseMm));
  bodyShape.closePath();

  const body = new THREE.Mesh(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: W(clipLengthMm),
      bevelEnabled: true,
      bevelThickness: W(0.4),
      bevelSize: W(0.4),
      bevelSegments: 1
    }),
    mats.pinkClip
  );
  body.position.z = W(-clipLengthMm / 2);
  body.castShadow = true;
  clip.add(body);

  // 握柄环：从夹口两端铰接处向上伸出的 U 形钢丝
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, W(-15)),
    new THREE.Vector3(0, W(30), W(-17)),
    new THREE.Vector3(0, W(44), W(-12)),
    new THREE.Vector3(0, W(48), 0),
    new THREE.Vector3(0, W(44), W(12)),
    new THREE.Vector3(0, W(30), W(17)),
    new THREE.Vector3(0, 0, W(15))
  ]);
  const handleGeo = new THREE.TubeGeometry(handleCurve, 48, W(1.0), 6, false);
  for (const leanSign of [-1, 1]) {
    const handle = new THREE.Mesh(handleGeo, mats.steel);
    handle.position.y = W(-jawDropMm);
    handle.rotation.z = leanSign * 0.3;
    handle.castShadow = true;
    clip.add(handle);
  }

  return clip;
}

/**
 * 构建 SZ13 带十字毫米刻度白屏（WorkBuddy #1 领地）
 * 迎光面（面向 -X）的白色面板 Mesh 命名为 `screen_projection_face`，供 3D 场景叠加实时投影。
 */
export function buildWhiteScreenMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `white_screen_${component.id}`;
  const mats = createSharedMaterials();

  const panelWidthMm = Math.max(40, component.radiusMm * 2);
  const panelHeightMm = panelWidthMm * PANEL_HEIGHT_RATIO;
  const boardWidthMm = panelWidthMm * BOARD_SCALE;
  const boardHeightMm = panelHeightMm * BOARD_SCALE;

  const centerMm = OPTICAL_AXIS_Y_MM + component.heightOffsetMm;
  const postTopMm = centerMm - boardHeightMm / 2 - STEM_LENGTH_MM;

  group.add(
    buildCarriageAndPost(component.heightOffsetMm, selected, {
      mountGapMm: boardHeightMm / 2 + STEM_LENGTH_MM,
      label: component.id
    })
  );

  const yCenter = W(centerMm);
  const zCenter = W(component.lateralOffsetMm);

  // ---------- 黑色硬质背板 ----------
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(W(BOARD_THICKNESS_MM), W(boardHeightMm), W(boardWidthMm)),
    mats.blackCard
  );
  board.position.set(W(BOARD_CENTER_X_MM), yCenter, zCenter);
  board.castShadow = true;
  board.receiveShadow = true;
  group.add(board);

  // ---------- 迎光面白色刻度面板（面向 -X） ----------
  const faceXMm = BOARD_CENTER_X_MM - BOARD_THICKNESS_MM / 2 - FACE_OFFSET_MM;
  const screenTexture = createScreenTexture(panelWidthMm, panelHeightMm);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(W(panelWidthMm), W(panelHeightMm)),
    new THREE.MeshStandardMaterial({
      map: screenTexture,
      emissiveMap: screenTexture,
      emissive: 0xffffff,
      emissiveIntensity: 0.16,
      roughness: 0.86,
      metalness: 0.02
    })
  );
  face.name = "screen_projection_face";
  face.rotation.y = -Math.PI / 2; // 法线朝向 -X（迎光面）
  face.position.set(W(faceXMm), yCenter, zCenter);
  face.receiveShadow = true;
  face.userData.panelWidthMm = panelWidthMm;
  face.userData.panelHeightMm = panelHeightMm;
  group.add(face);

  // ---------- 底部两颗银色小铆钉 ----------
  for (const zSign of [-1, 1]) {
    const rivet = new THREE.Mesh(
      new THREE.CylinderGeometry(W(2.4), W(2.4), W(1.6), 16),
      mats.steel
    );
    rivet.rotation.z = Math.PI / 2;
    rivet.position.set(
      W(faceXMm - 0.8),
      W(centerMm - panelHeightMm / 2 + 12),
      W(component.lateralOffsetMm + zSign * 8)
    );
    group.add(rivet);
  }

  // ---------- 顶部粉色长尾夹 ----------
  const clip = buildBinderClip(mats);
  clip.position.set(W(BOARD_CENTER_X_MM), W(centerMm + boardHeightMm / 2), zCenter);
  group.add(clip);

  // ---------- 背板底部连接座与连接杆 ----------
  const neck = new THREE.Mesh(
    new THREE.BoxGeometry(W(12), W(6), W(12)),
    mats.blackAnodized
  );
  neck.position.set(0, W(centerMm - boardHeightMm / 2 - 2), zCenter);
  neck.castShadow = true;
  group.add(neck);

  const stem = createRodBetween(
    new THREE.Vector3(0, W(postTopMm), 0),
    new THREE.Vector3(0, W(centerMm - boardHeightMm / 2 - 3), zCenter),
    4.2,
    mats.steel
  );
  stem.name = "white_screen_stem";
  stem.castShadow = true;
  group.add(stem);

  return group;
}
