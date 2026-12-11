import * as T from "three";
import { CATALOG_PRESETS, canPlaceAt } from "../catalog";
import { buildComponentMesh } from "../models";
import { mmToWorld as world, worldToMm, type BenchState, type ComponentKind, type Rail } from "../types";
import { release } from "./surfaces";

export function locate(
  mesh: T.Object3D, rail: Rail, xMm: number, anchorMm: number, kind?: ComponentKind,
) {
  const aux = rail === "aux";
  mesh.position.set(world(aux ? anchorMm : xMm), 0, aux ? -world(xMm) : 0);
  // 面板的发光面朝局部 +X，像屏迎光面朝局部 -X。
  const emits = kind === "light_source" || kind === "grating" || kind === "color_strip";
  mesh.rotation.y = aux ? (emits ? -1 : 1) * Math.PI / 2 : 0;
}

type Candidate = { rail: Rail; xMm: number; valid: boolean };

export function placementPreview(scene: T.Scene) {
  let presetId: string | null = null;
  let mesh: T.Group | undefined;
  let candidate: Candidate | undefined;
  let labelY = 0;
  const originals = new Map<T.Mesh, T.Material | T.Material[]>();
  const tint = new T.MeshBasicMaterial({
    color: 0x18beda, transparent: true, opacity: 0.32, depthWrite: false,
  });

  function clear() {
    if (mesh) {
      for (const [part, material] of originals) part.material = material;
      originals.clear();
      release(mesh);
      mesh = undefined;
    }
    candidate = undefined;
  }

  function sync(id: string | null) {
    if (presetId === id) return;
    clear();
    presetId = id;
    const preset = CATALOG_PRESETS.find(p => p.presetId === id);
    if (!preset) return;
    mesh = buildComponentMesh({ ...preset.defaults, id: "preview", xMm: 0 });
    mesh.traverse(part => {
      if (part instanceof T.Mesh) {
        originals.set(part, part.material);
        part.material = tint;
        part.castShadow = false;
        part.receiveShadow = false;
      }
    });
    labelY = new T.Box3().setFromObject(mesh).max.y + 1;
    mesh.visible = false;
    scene.add(mesh);
  }

  function hide() {
    if (mesh) mesh.visible = false;
    candidate = undefined;
  }

  function update(ray: T.Raycaster, main: T.Group, auxiliary: T.Group | undefined, state: BenchState) {
    hide();
    if (!mesh) return;
    // 拾取实际梁体和斜面刻度带，同一条视线先碰到的导轨优先。
    const roots = auxiliary ? [main, auxiliary] : [main];
    const hit = ray.intersectObjects(roots, true)[0];
    let rail: Rail = "main";
    let point: T.Vector3;
    if (hit) {
      point = hit.point;
      let root = hit.object;
      while (root.parent && !roots.some(r => r === root)) root = root.parent;
      if (root === auxiliary) rail = "aux";
    } else {
      // 在轨道边缘也可吸附；只接受靠近轨道的指针。
      point = new T.Vector3();
      const mainDistance = ray.ray.distanceSqToSegment(new T.Vector3(),
        new T.Vector3(world(state.railLengthMm), 0, 0), undefined, point);
      let distance = mainDistance;
      if (auxiliary) {
        const auxPoint = new T.Vector3();
        const x = world(state.auxRailAnchorXMm);
        const auxDistance = ray.ray.distanceSqToSegment(new T.Vector3(x, 0, 0),
          new T.Vector3(x, 0, -world(state.auxRailLengthMm)), undefined, auxPoint);
        if (auxDistance < mainDistance) {
          rail = "aux";
          point = auxPoint;
          distance = auxDistance;
        }
      }
      if (distance > world(65) ** 2) return;
    }
    const aux = rail === "aux";
    const snap = Math.round(worldToMm(aux ? -point.z : point.x) / 5) * 5;
    const xMm = T.MathUtils.clamp(snap, aux ? 60 : 0, aux ? state.auxRailLengthMm : state.railLengthMm);
    const valid = canPlaceAt(state, rail, xMm);
    locate(mesh, rail, xMm, state.auxRailAnchorXMm, CATALOG_PRESETS.find(p => p.presetId === presetId)?.defaults.kind);
    tint.color.set(valid ? 0x18beda : 0xed4554);
    candidate = { rail, xMm, valid };
    mesh.visible = true;
  }

  return {
    sync, update, hide,
    get candidate() { return candidate; },
    get labelPosition() { return mesh ? new T.Vector3(mesh.position.x, labelY, mesh.position.z) : undefined; },
    dispose() { clear(); tint.dispose(); },
  };
}
