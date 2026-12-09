import * as T from "three";
import {
  mmToWorld as world,
  OPTICAL_AXIS_Y_MM,
  type BenchComponent,
  type ScreenImageResult,
  type TeamStandeeSpec,
} from "../types";

export function release(root: T.Object3D) {
  const textures = new Set<T.Texture>(),
    materials = new Set<T.Material>(),
    geometry = new Set<T.BufferGeometry>();
  root.traverse((o) => {
    if (!(o instanceof T.Mesh || o instanceof T.Line)) return;
    geometry.add(o.geometry);
    if (o instanceof T.InstancedMesh) o.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      materials.add(m);
      for (const value of Object.values(m))
        if (value instanceof T.Texture && value.userData?.ownedByScene)
          textures.add(value);
    }
  });
  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
  geometry.forEach((g) => g.dispose());
  root.removeFromParent();
}

function surface(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext("2d")!;
}
function texture(ctx: CanvasRenderingContext2D) {
  const map = new T.CanvasTexture(ctx.canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.userData.ownedByScene = true;
  return map;
}
export function tabletop() {
  const ctx = surface(128, 128);
  ctx.fillStyle = "#9eafb7";
  ctx.fillRect(0, 0, 128, 128);
  let seed = 17;
  for (let i = 0; i < 6000; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    ctx.fillStyle = i % 2 ? "#e9f3f51b" : "#44576312";
    ctx.fillRect(seed % 128, (seed >>> 12) % 128, 1, 1);
  }
  const map = texture(ctx);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(16, 8);
  const mesh = new T.Mesh(
    new T.BoxGeometry(1, 1, 130),
    new T.MeshStandardMaterial({ map, roughness: 0.94 }),
  );
  mesh.receiveShadow = true;
  return mesh;
}

const defaults: TeamStandeeSpec[] = ["实验设计", "器材建模", "数据分析"].map(
  (role, i) => ({
    id: String(i),
    name: "组员 " + String.fromCharCode(65 + i),
    role,
    imageUrl: "",
    positionMm: [200 + 430 * i, -370],
    rotationYDeg: 15 - 15 * i,
    heightMm: 380,
  }),
);
async function portrait(spec: TeamStandeeSpec, signal: AbortSignal) {
  const pw = 512,
    ph = 768;
  const ctx = surface(pw, ph);
  if (spec.imageUrl) {
    try {
      const response = await fetch(spec.imageUrl, { signal });
      if (!response.ok) throw Error();
      const bitmap = await createImageBitmap(await response.blob());
      const scale = Math.min(pw / bitmap.width, ph / bitmap.height);
      ctx.drawImage(
        bitmap,
        (pw - bitmap.width * scale) / 2,
        ph - bitmap.height * scale,
        bitmap.width * scale,
        bitmap.height * scale,
      );
      bitmap.close();
      return ctx;
    } catch {
      /* Use the labeled stock portrait when an image is absent. */
    }
  }
  ctx.save();
  ctx.scale(2, 2);
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#faf7eb";
  ctx.fillStyle = "#4e6b78";
  ctx.beginPath();
  ctx.moveTo(18, 377);
  ctx.quadraticCurveTo(14, 196, 84, 173);
  ctx.quadraticCurveTo(128, 203, 172, 173);
  ctx.quadraticCurveTo(242, 196, 238, 377);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(128, 111, 52, 69, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#a59480";
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#fff9eb";
  ctx.textAlign = "center";
  ctx.font = "bold 23px sans-serif";
  ctx.fillText(spec.name, 128, 291, 202);
  ctx.font = "19px sans-serif";
  ctx.fillText(spec.role, 128, 329, 195);
  ctx.restore();
  return ctx;
}

export async function loadStandees(group: T.Group, signal: AbortSignal) {
  let specs = defaults;
  try {
    const list: TeamStandeeSpec[] = await (
      await fetch("/standees/standees.json", { signal })
    ).json();
    if (Array.isArray(list) && list.length >= 3) specs = list.slice(0, 6);
  } catch {
    /* Built-in group for offline sessions. */
  }
  for (const spec of specs) {
    if (signal.aborted) return;
    const ctx = await portrait(spec, signal);
    if (signal.aborted) return;
    const h = world(spec.heightMm),
      w = (h * 2) / 3,
      depth = world(5);
    const stand = new T.Group();
    const cw = ctx.canvas.width,
      ch = ctx.canvas.height;
    const pixels = ctx.getImageData(0, 0, cw, ch).data;
    const left: T.Vector2[] = [],
      right: T.Vector2[] = [];
    for (let row = 0; row < ch; row += 4) {
      let lo = cw,
        hi = -1;
      for (let x = 0; x < cw; x++)
        if (pixels[(row * cw + x) * 4 + 3] >= 128) {
          lo = Math.min(lo, x);
          hi = x;
        }
      if (hi >= lo) {
        left.push(new T.Vector2((lo / cw - 0.5) * w, (1 - row / ch) * h));
        right.push(
          new T.Vector2(((hi + 1) / cw - 0.5) * w, (1 - row / ch) * h),
        );
      }
    }
    if (left.length < 2) continue;
    const cardboard = new T.MeshStandardMaterial({
      color: 0xb99a70,
      roughness: 0.91,
    });
    const body = new T.Mesh(
      new T.ExtrudeGeometry(new T.Shape([...left, ...right.reverse()]), {
        depth,
        bevelEnabled: false,
      }),
      cardboard,
    );
    const face = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshStandardMaterial({
        map: texture(ctx),
        alphaTest: 0.5,
        roughness: 0.78,
      }),
    );
    face.position.set(0, h / 2, depth + 0.012);
    const triangle = new T.Shape();
    triangle.moveTo(0, 0);
    triangle.lineTo(h * 0.24, 0);
    triangle.lineTo(0, h * 0.46);
    triangle.closePath();
    const foot = new T.Mesh(
      new T.ExtrudeGeometry(triangle, { depth, bevelEnabled: false }),
      cardboard,
    );
    foot.rotation.y = Math.PI / 2;
    stand.add(body, face, foot);
    stand.traverse((o) => {
      o.castShadow = true;
      o.receiveShadow = true;
    });
    stand.position.set(world(spec.positionMm[0]), 0, world(spec.positionMm[1]));
    stand.rotation.y = T.MathUtils.degToRad(spec.rotationYDeg);
    group.add(stand);
  }
}

export function projection(mesh: T.Group, c: BenchComponent) {
  const ctx = surface(128, 128),
    map = texture(ctx);
  const size = world(c.radiusMm * 2);
  const face = new T.Mesh(
    new T.PlaneGeometry(size, size),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      toneMapped: false,
    }),
  );
  face.rotation.y = -Math.PI / 2;
  const screenFace = mesh.getObjectByName("screen_projection_face");
  const projX = screenFace
    ? screenFace.position.x - world(0.35)
    : -world(c.kind === "white_screen" ? 3.2 : 2.7);
  face.position.set(
    projX,
    world(OPTICAL_AXIS_Y_MM + c.heightOffsetMm),
    world(c.lateralOffsetMm),
  );
  mesh.add(face);
  return (s?: ScreenImageResult) => {
    ctx.clearRect(0, 0, 128, 128);
    if (s?.hasLight) {
      const scale = 64 / c.radiusMm;
      ctx.save();
      ctx.translate(64 + s.centerZmm * scale, 64 - s.centerYmm * scale);
      ctx.scale(1, s.magnification < 0 ? 1 : -1);
      const height = Math.max(2, Math.abs(s.tipYmm - s.centerYmm) * scale);
      ctx.filter =
        "blur(" + Math.min(28, s.blurDiameterMm * scale * 0.35) + "px)";
      ctx.globalAlpha = Math.sqrt(s.brightness);
      ctx.strokeStyle = "#c35727";
      ctx.lineWidth = Math.max(1, height * 0.13);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, height);
      if (s.pattern === "arrow_f") {
        ctx.lineTo(height * 0.52, height);
        ctx.moveTo(0, height * 0.6);
        ctx.lineTo(height * 0.39, height * 0.6);
      }
      if (s.pattern === "crosshair") {
        ctx.moveTo(-height * 0.5, height * 0.5);
        ctx.lineTo(height * 0.5, height * 0.5);
      }
      if (s.pattern === "micro_grating")
        for (let k = -4; k <= 4; k++) {
          ctx.moveTo(k * height, 0);
          ctx.lineTo(k * height, height * 4);
        }
      ctx.stroke();
      ctx.restore();
    }
    map.needsUpdate = true;
  };
}
