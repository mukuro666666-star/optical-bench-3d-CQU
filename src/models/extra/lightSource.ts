import * as THREE from "three";
import {
  CARRIAGE_TOP_Y_MM,
  OPTICAL_AXIS_Y_MM,
  mmToWorld,
  type BenchComponent,
  type ObjectPattern
} from "../../types";
import { createSharedMaterials } from "../materials";
import { buildCarriageAndPost } from "../core/carriage";

/**
 * LED 白光源 + 物屏（WorkBuddy #2 领地）
 *
 * 组成：
 * - 黑色物屏板（中央方形透光图案窗口，图案随 component.pattern 自发光）
 * - 透明亚克力折弯支架 + 电路板 + LED 灯珠（位于 -X 侧约 -22 mm，朝 +X 照射物屏）
 * - 垂向滑座的细黑电源线
 *
 * 图案的物理基准：物点底端位于光轴中心，向上延伸 objectHeightMm，
 * 与 src/optics 中 `height` 的取法保持一致（横向放大率按此高度计算）。
 */

const W = mmToWorld;

const PLATE_MIN_SIZE_MM = 105; // 任务卡要求的物屏板尺寸
const PLATE_THICKNESS_MM = 5;
const PLATE_EDGE_MARGIN_MM = 6; // 图案窗口距板边的最小留白
const WINDOW_MIN_MM = 30;
const WINDOW_RATIO = 2.6; // 窗口边长 = 物标高度 × 该比例
const FACE_OFFSET_MM = 0.2; // 图案面浮在板面之外
const STEM_LENGTH_MM = 8; // 立柱顶端到板下沿的连接杆长度

/** 亚克力支架与 LED（位于 -X 侧） */
const BRACKET_X_MM = -27; // 支架竖直段中心
const BRACKET_THICKNESS_MM = 4;
const BRACKET_WIDTH_MM = 22;
const FOOT_REACH_MM = -30; // 支架水平段在 -X 方向的端点
const PCB_X_MM = -24.2;
const LED_X_MM = -22; // 任务卡要求 LED 位于约 -22 mm

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const patternTextureCache = new Map<string, THREE.CanvasTexture>();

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

/**
 * 绘制物屏图案贴图。
 * 物理坐标 (p, q)：p 沿世界 +Z 方向，q 为自光轴向上的高度（mm）。
 * 画布映射时 p 轴取反，使图案在 +X 出光面观察时与放大观察窗的左右方向一致。
 */
function createPatternTexture(
  pattern: ObjectPattern,
  objectHeightMm: number,
  windowMm: number
): THREE.CanvasTexture {
  const key = `${pattern}|${objectHeightMm.toFixed(2)}|${windowMm.toFixed(2)}`;
  const cached = patternTextureCache.get(key);
  if (cached) return cached;

  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    // 物屏板不透光：只有图案窗口透光，其余为不透明黑底
    ctx.fillStyle = "#06080a";
    ctx.fillRect(0, 0, size, size);

    const pxPerMm = size / windowMm;
    const toX = (p: number): number => (windowMm / 2 - p) * pxPerMm;
    const toY = (q: number): number => ((windowMm + objectHeightMm) / 2 - q) * pxPerMm;
    const line = (p1: number, q1: number, p2: number, q2: number): void => {
      ctx.beginPath();
      ctx.moveTo(toX(p1), toY(q1));
      ctx.lineTo(toX(p2), toY(q2));
      ctx.stroke();
    };

    const glow = "#eaffff";
    ctx.strokeStyle = glow;
    ctx.fillStyle = glow;
    ctx.lineCap = "butt";
    ctx.lineJoin = "miter";

    const h = objectHeightMm;
    if (pattern === "arrow_f") {
      // 发光字母 F：主干顶端带向上箭头，便于一眼判断上下、左右与正倒翻转
      ctx.lineWidth = Math.max(2, 0.13 * h * pxPerMm);
      const stemTop = 0.86 * h;
      line(0, 0, 0, stemTop);
      line(0, stemTop, 0.64 * h, stemTop);
      line(0, 0.46 * h, 0.42 * h, 0.46 * h);
      ctx.beginPath();
      ctx.moveTo(toX(0), toY(h));
      ctx.lineTo(toX(-0.14 * h), toY(stemTop));
      ctx.lineTo(toX(0.14 * h), toY(stemTop));
      ctx.closePath();
      ctx.fill();
    } else if (pattern === "crosshair") {
      // 发光十字叉丝：竖丝自光轴向上，横丝在物高一半处左右对称
      ctx.lineWidth = Math.max(2, 0.13 * h * pxPerMm);
      line(0, 0, 0, h);
      line(-0.5 * h, 0.5 * h, 0.5 * h, 0.5 * h);
    } else {
      // 微小刻线背光窗：发光窗口内绘制细密竖直刻线
      const bandHalfMm = 0.38 * windowMm;
      const bandHeightMm = clamp(Math.max(h, 2.4), 2.4, 0.8 * windowMm);
      ctx.fillStyle = glow;
      ctx.fillRect(
        toX(bandHalfMm),
        toY(bandHeightMm),
        2 * bandHalfMm * pxPerMm,
        bandHeightMm * pxPerMm
      );
      // 刻线间距不小于 0.2 mm（教材光栅常量），并保证画布上至少 4 px 周期以免混叠
      const pitchMm = Math.max(0.2, 4 / pxPerMm);
      ctx.strokeStyle = "#06080a";
      ctx.lineWidth = Math.max(1, pitchMm * pxPerMm * 0.4);
      for (let p = -bandHalfMm + pitchMm / 2; p < bandHalfMm; p += pitchMm) {
        line(p, 0, p, bandHeightMm);
      }
      ctx.strokeStyle = glow;
      ctx.lineWidth = Math.max(1.5, 0.5 * pxPerMm);
      ctx.strokeRect(
        toX(bandHalfMm),
        toY(bandHeightMm),
        2 * bandHalfMm * pxPerMm,
        bandHeightMm * pxPerMm
      );
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  patternTextureCache.set(key, texture);
  return texture;
}

/** 带方形透光窗口的物屏板（挤出方向为世界 X） */
function createPlateGeometry(
  plateSizeMm: number,
  windowMm: number,
  windowOffsetYMm: number
): THREE.BufferGeometry {
  const half = W(plateSizeMm / 2);
  const shape = new THREE.Shape();
  shape.moveTo(-half, -half);
  shape.lineTo(half, -half);
  shape.lineTo(half, half);
  shape.lineTo(-half, half);
  shape.closePath();

  const winHalf = W(windowMm / 2);
  const oy = W(windowOffsetYMm);
  const hole = new THREE.Path();
  hole.moveTo(-winHalf, oy - winHalf);
  hole.lineTo(-winHalf, oy + winHalf);
  hole.lineTo(winHalf, oy + winHalf);
  hole.lineTo(winHalf, oy - winHalf);
  hole.closePath();
  shape.holes.push(hole);

  const depth = W(PLATE_THICKNESS_MM);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 4
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateY(Math.PI / 2); // 挤出轴 local Z → 世界 X
  return geometry;
}

export function buildLightSourceMesh(component: BenchComponent, selected = false): THREE.Group {
  const group = new THREE.Group();
  group.name = `light_source_${component.id}`;
  const mats = createSharedMaterials();

  const pattern: ObjectPattern = component.pattern ?? "arrow_f";
  const objectHeightMm = clamp(component.objectHeightMm ?? 12, 0.1, 50);
  const lit = component.lightOn !== false;

  const plateSizeMm = Math.max(
    PLATE_MIN_SIZE_MM,
    objectHeightMm * 2 + 40,
    component.radiusMm * 2 + 40
  );
  const windowMm = clamp(
    Math.max(objectHeightMm * WINDOW_RATIO, WINDOW_MIN_MM),
    WINDOW_MIN_MM,
    plateSizeMm - 2 * PLATE_EDGE_MARGIN_MM - 12
  );

  const axisMm = OPTICAL_AXIS_Y_MM + component.heightOffsetMm;
  const zCenter = W(component.lateralOffsetMm);
  const plateBottomMm = axisMm - plateSizeMm / 2;
  const postTopMm = plateBottomMm - STEM_LENGTH_MM;

  group.add(
    buildCarriageAndPost(component.heightOffsetMm, selected, {
      mountGapMm: plateSizeMm / 2 + STEM_LENGTH_MM,
      label: component.id
    })
  );

  // 图案窗口中心：让物标（底端在光轴、向上 objectHeightMm）居中于窗口内
  const winCenterMm = clamp(
    axisMm + objectHeightMm / 2,
    axisMm - plateSizeMm / 2 + windowMm / 2 + PLATE_EDGE_MARGIN_MM,
    axisMm + plateSizeMm / 2 - windowMm / 2 - PLATE_EDGE_MARGIN_MM
  );

  // ---------- 黑色物屏板 ----------
  const plate = new THREE.Mesh(
    createPlateGeometry(plateSizeMm, windowMm, winCenterMm - axisMm),
    mats.blackAnodized
  );
  plate.name = "light_source_plate";
  plate.position.set(0, W(axisMm), zCenter);
  plate.castShadow = true;
  plate.receiveShadow = true;
  group.add(plate);

  // ---------- 透光图案窗口（+X 出光面自发光） ----------
  const patternTexture = createPatternTexture(pattern, objectHeightMm, windowMm);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(W(windowMm - 0.4), W(windowMm - 0.4)),
    new THREE.MeshStandardMaterial({
      map: patternTexture,
      emissiveMap: patternTexture,
      color: lit ? 0xffffff : 0x2a3134,
      emissive: lit ? 0xffffff : 0x000000,
      emissiveIntensity: lit ? 1.5 : 0,
      roughness: 0.7,
      metalness: 0.02,
      side: THREE.DoubleSide
    })
  );
  face.name = "light_source_pattern_face";
  face.rotation.y = Math.PI / 2; // 法线朝向 +X（出光面）
  face.position.set(W(PLATE_THICKNESS_MM / 2 + FACE_OFFSET_MM), W(winCenterMm), zCenter);
  group.add(face);

  // ---------- 顶部小夹子 ----------
  const clip = buildClip(mats.blackAnodized, mats.steel, PLATE_THICKNESS_MM / 2 + 0.7, 30);
  clip.name = "light_source_clip";
  clip.position.set(0, W(axisMm + plateSizeMm / 2), zCenter);
  group.add(clip);

  // ---------- 板底连接座与连接杆 ----------
  const neck = new THREE.Mesh(
    new THREE.BoxGeometry(W(12), W(6), W(12)),
    mats.blackAnodized
  );
  neck.position.set(0, W(plateBottomMm - 2), zCenter);
  neck.castShadow = true;
  group.add(neck);

  const stem = createRodBetween(
    new THREE.Vector3(0, W(postTopMm), 0),
    new THREE.Vector3(0, W(plateBottomMm - 3), zCenter),
    4.2,
    mats.steel
  );
  stem.name = "light_source_stem";
  stem.castShadow = true;
  group.add(stem);

  // ---------- 透明亚克力折弯支架（-X 侧） ----------
  const ledYMm = axisMm + objectHeightMm / 2; // LED 对准物标中心
  const legTopMm = Math.max(ledYMm + 16, plateBottomMm + 20);
  const footYMm = postTopMm - 5;

  // 立柱上的黑色夹块
  const postClamp = new THREE.Mesh(
    new THREE.BoxGeometry(W(22), W(9), W(24)),
    mats.blackAnodized
  );
  postClamp.name = "led_post_clamp";
  postClamp.position.set(0, W(footYMm), 0);
  postClamp.castShadow = true;
  group.add(postClamp);

  // 水平段
  const footLengthMm = Math.abs(FOOT_REACH_MM) - 8;
  const foot = new THREE.Mesh(
    new THREE.BoxGeometry(W(footLengthMm), W(BRACKET_THICKNESS_MM), W(BRACKET_WIDTH_MM)),
    mats.acrylicClear
  );
  foot.name = "led_bracket_foot";
  foot.position.set(W(-8 - footLengthMm / 2), W(footYMm), zCenter);
  foot.castShadow = true;
  group.add(foot);

  // 竖直段
  const legHeightMm = Math.max(12, legTopMm - footYMm);
  const leg = new THREE.Mesh(
    new THREE.BoxGeometry(W(BRACKET_THICKNESS_MM), W(legHeightMm), W(BRACKET_WIDTH_MM)),
    mats.acrylicClear
  );
  leg.name = "led_bracket_leg";
  leg.position.set(W(BRACKET_X_MM), W(footYMm + legHeightMm / 2), zCenter);
  leg.castShadow = true;
  group.add(leg);

  // ---------- 电路板与 LED 灯珠 ----------
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(W(1.4), W(20), W(16)),
    new THREE.MeshStandardMaterial({ color: 0x1f5d3a, roughness: 0.55, metalness: 0.25 })
  );
  pcb.name = "led_pcb";
  pcb.position.set(W(PCB_X_MM), W(ledYMm), zCenter);
  pcb.castShadow = true;
  group.add(pcb);

  const ledMat = new THREE.MeshStandardMaterial({
    color: lit ? 0xe8fbff : 0x39434a,
    emissive: lit ? 0x9fe9ff : 0x000000,
    emissiveIntensity: lit ? 2.2 : 0,
    roughness: 0.25,
    metalness: 0.05
  });
  const led = new THREE.Mesh(
    new THREE.CylinderGeometry(W(3.2), W(3.2), W(4), 20),
    ledMat
  );
  led.name = "led_emitter";
  led.rotation.z = Math.PI / 2; // 轴线沿世界 X
  led.position.set(W(LED_X_MM), W(ledYMm), zCenter);
  group.add(led);

  if (lit) {
    // 柔和发光球：加色混合、不写深度，避免遮挡物屏板
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x9fe9ff,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });
    const glow = new THREE.Mesh(new THREE.SphereGeometry(W(10), 24, 24), glowMat);
    glow.name = "led_glow";
    glow.position.set(W(LED_X_MM + 1), W(ledYMm), zCenter);
    group.add(glow);

    const core = new THREE.Mesh(new THREE.SphereGeometry(W(5), 20, 20), glowMat.clone());
    core.name = "led_glow_core";
    core.position.set(W(LED_X_MM + 1), W(ledYMm), zCenter);
    group.add(core);
  }

  // ---------- 细黑电源线 ----------
  const wireZMm = clamp(component.lateralOffsetMm + 19, -36, 36);
  const wireCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(W(PCB_X_MM), W(ledYMm - 9), W(component.lateralOffsetMm + 6)),
    new THREE.Vector3(W(BRACKET_X_MM - 3), W(ledYMm - 28), W(component.lateralOffsetMm + 10)),
    new THREE.Vector3(W(BRACKET_X_MM - 2), W(footYMm + 6), W(component.lateralOffsetMm + 13)),
    new THREE.Vector3(W(-18), W(CARRIAGE_TOP_Y_MM + 40), W(wireZMm)),
    new THREE.Vector3(W(-14), W(CARRIAGE_TOP_Y_MM + 2), W(wireZMm))
  ]);
  const wire = new THREE.Mesh(
    new THREE.TubeGeometry(wireCurve, 48, W(0.9), 6, false),
    mats.blackCard
  );
  wire.name = "led_power_wire";
  wire.castShadow = true;
  group.add(wire);

  return group;
}
