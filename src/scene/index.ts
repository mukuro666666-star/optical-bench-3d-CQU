import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildComponentMesh, buildRailMesh } from "../models";
import {
  mmToWorld as world,
  worldToMm,
  OPTICAL_AXIS_Y_MM,
  MIN_COMPONENT_GAP_MM,
  type BenchSceneController,
  type SceneCallbacks,
  type BenchState,
  type CameraPreset,
  type Rail,
} from "../types";
import { release, projection, loadStandees, tabletop } from "./surfaces";
import { beams } from "./beams";
import { locate, placementPreview } from "./placement";

export function createBenchScene(
  container: HTMLElement,
  callbacks: SceneCallbacks,
): BenchSceneController {
  const abort = new AbortController(),
    signal = abort.signal;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(42, 1, 0.3, 2400);
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const canvas = renderer.domElement,
    host = document.createElement("div"),
    label = document.createElement("div");
  host.style.cssText =
    "position:relative;width:100%;height:100%;overflow:hidden";
  label.style.cssText =
    "position:absolute;top:0;left:0;pointer-events:none;background:#223641ed;color:white;border-radius:4px;padding:4px 8px;font:13px sans-serif;white-space:nowrap";
  label.hidden = true;
  host.append(canvas, label);
  container.append(host);
  const controls = new OrbitControls(camera, canvas);
  controls.screenSpacePanning = true;
  controls.mouseButtons = { LEFT: T.MOUSE.ROTATE, MIDDLE: T.MOUSE.PAN, RIGHT: T.MOUSE.PAN };
  controls.maxPolarAngle = Math.PI * 0.488;
  controls.minDistance = 8;
  controls.maxDistance = 650;
  const ambient = new T.HemisphereLight(0xf3f8ff, 0xada18e, 2);
  const key = new T.DirectionalLight(0xfff4df, 2.7),
    fill = new T.DirectionalLight(0xd9eaff, 1.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, {
    left: -150,
    right: 150,
    top: 100,
    bottom: -100,
    near: 1,
    far: 430,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.035;
  fill.position.set(-70, 75, -70);
  const table = tabletop(),
    members = new T.Group(),
    grid = new T.GridHelper(460, 184, 0x8ca6b3, 0xb7ccd7);
  const darkGrid = new T.GridHelper(460, 184, 0x53677d, 0x344352);
  const axis = new T.Line(
    new T.BufferGeometry().setFromPoints([
      new T.Vector3(),
      new T.Vector3(1, 0, 0),
    ]),
    new T.LineDashedMaterial({
      color: 0x768995,
      transparent: true,
      opacity: 0.42,
      dashSize: 1,
      gapSize: 1,
    }),
  );
  axis.position.y = world(OPTICAL_AXIS_Y_MM);
  axis.computeLineDistances();
  const models = new T.Group();
  scene.add(
    ambient,
    key,
    key.target,
    fill,
    table,
    grid,
    darkGrid,
    members,
    axis,
    models,
  );
  void loadStandees(members, signal);
  let rail: T.Group | undefined,
    auxRail: T.Group | undefined,
    auxLength = 0,
    length = 0,
    rays = new T.Group(),
    state: BenchState | undefined;
  const preview = placementPreview(scene);
  const cache = new Map<
    string,
    { mesh: T.Group; key: string; draw?: ReturnType<typeof projection> }
  >();
  const overview = () => new T.Vector3(world(length || 1500) / 2, 8, 0);
  const distance = () =>
    Math.max(85, (world(length || 1500) * 1.55) / Math.min(camera.aspect, 1.8));
  const radians = T.MathUtils.degToRad;
  const presets: Record<CameraPreset, [number, number]> = {
    front: [0, 7],
    front_left_45: [-45, 18],
    front_right_45: [45, 18],
    back: [180, 12],
    top_oblique: [35, 28],
  };
  type Motion = {
    start: number;
    from: T.Spherical;
    to: T.Spherical;
    a: T.Vector3;
    b: T.Vector3;
  };
  let motion: Motion | undefined;
  function aim(az: number, el: number, dist: number, to: T.Vector3) {
    const from = new T.Spherical().setFromVector3(
      camera.position.clone().sub(controls.target),
    );
    const theta =
      from.theta +
      Math.atan2(Math.sin(az - from.theta), Math.cos(az - from.theta));
    motion = {
      start: performance.now(),
      from,
      to: new T.Spherical(dist, Math.PI / 2 - el, theta),
      a: controls.target.clone(),
      b: to.clone(),
    };
  }
  function preset(p: CameraPreset) {
    const [az, el] = presets[p];
    aim(radians(az), radians(el), distance(), overview());
  }
  controls.addEventListener("start", () => {
    motion = undefined;
  });
  function resize() {
    const w = Math.max(1, host.clientWidth),
      h = Math.max(1, host.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  controls.target.copy(overview());
  camera.position
    .setFromSpherical(new T.Spherical(distance(), radians(62), radians(35)))
    .add(controls.target);
  controls.update();
  const caster = new T.Raycaster();
  function pointRay(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    caster.setFromCamera(
      new T.Vector2(
        (2 * (e.clientX - r.left)) / r.width - 1,
        1 - (2 * (e.clientY - r.top)) / r.height,
      ),
      camera,
    );
  }
  function hit(e: PointerEvent) {
    pointRay(e);
    const intersection = caster.intersectObjects(models.children, true)[0];
    let node: T.Object3D | null = intersection?.object ?? null;
    while (node && !node.userData.componentId) node = node.parent;
    return {
      id: node?.userData.componentId as string | undefined,
      point: intersection?.point ?? new T.Vector3(),
    };
  }
  type Drag = {
    pointer: number;
    id?: string;
    x: number;
    y: number;
    startMm: number;
    plane: T.Plane;
    rail: Rail;
    grab: number;
    moved: boolean;
  };
  let drag: Drag | undefined,
    lastClick: { id: string; time: number } | undefined;
  let pendingMove: { id: string; x: number } | undefined;
  function flushMove() {
    if (!pendingMove) return;
    const move = pendingMove;
    pendingMove = undefined;
    callbacks.onMoveComponent(move.id, move.x);
  }
  function pixels(x: number, y: number, z: number) {
    const v = new T.Vector3(x, y, z).project(camera);
    return new T.Vector2(
      ((v.x + 1) * host.clientWidth) / 2,
      ((1 - v.y) * host.clientHeight) / 2,
    );
  }
  let hover: PointerEvent | undefined;
  function updatePreview() {
    if (!state?.placingPresetId || !rail || !hover) return;
    camera.updateMatrixWorld();
    pointRay(hover);
    preview.update(caster, rail, auxRail, state);
  }
  controls.addEventListener("change", updatePreview);
  canvas.addEventListener("pointerleave", () => { hover = undefined; preview.hide(); }, { signal });
  canvas.addEventListener("contextmenu", e => e.preventDefault(), { signal });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && state?.placingPresetId) {
      e.preventDefault();
      callbacks.onCancelPlacement();
    }
  }, { signal });
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (!e.isPrimary) return;
      if (state?.placingPresetId && (e.button === 0 || e.button === 2)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.button === 2) callbacks.onCancelPlacement();
        else {
          hover = e;
          updatePreview();
          const target = preview.candidate;
          if (target?.valid) callbacks.onPlace(target.rail, target.xMm);
        }
        return;
      }
      if (e.button !== 0) return;
      const { id, point } = hit(e),
        c = state?.components.find((c) => c.id === id);
      const normal = camera.position.clone().sub(point);
      const dragRail = c?.rail ?? "main";
      if (dragRail === "aux") normal.z = 0;
      else normal.x = 0;
      normal.normalize();
      const plane = new T.Plane().setFromNormalAndCoplanarPoint(normal, point);
      drag = {
        pointer: e.pointerId,
        id,
        x: e.clientX,
        y: e.clientY,
        startMm: c?.xMm ?? 0,
        plane,
        rail: dragRail,
        grab: dragRail === "aux" ? -point.z : point.x,
        moved: false,
      };
      if (id) {
        motion = undefined;
        controls.enabled = false;
        canvas.setPointerCapture(e.pointerId);
        e.stopImmediatePropagation();
      }
    },
    { capture: true, signal },
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      hover = e;
      if (state?.placingPresetId) {
        updatePreview();
        return;
      }
      if (!drag || e.pointerId !== drag.pointer) return;
      const delta = new T.Vector2(e.clientX - drag.x, e.clientY - drag.y);
      drag.moved ||= delta.length() >= 5;
      if (!drag.moved || !drag.id || !state) return;
      const step = e.shiftKey ? 0.05 : 0.5;
      pointRay(e);
      const position = caster.ray.intersectPlane(drag.plane, new T.Vector3());
      if (!position) return;
      const aux = drag.rail === "aux";
      const value = drag.startMm + worldToMm((aux ? -position.z : position.x) - drag.grab);
      let low = aux ? 60 : 0,
        high = aux ? state.auxRailLengthMm : state.railLengthMm;
      for (const c of state.components)
        if (c.id !== drag.id && (c.rail ?? "main") === drag.rail) {
          if (c.xMm < drag.startMm)
            low = Math.max(low, c.xMm + MIN_COMPONENT_GAP_MM);
          else high = Math.min(high, c.xMm - MIN_COMPONENT_GAP_MM);
        }
      pendingMove = {
        id: drag.id,
        x: Number(
          T.MathUtils.clamp(Math.round(value / step) * step, low, high).toFixed(
            2,
          ),
        ),
      };
    },
    { signal },
  );
  function finish(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pointer) return;
    flushMove();
    const d = drag;
    drag = undefined;
    controls.enabled = true;
    if (canvas.hasPointerCapture(e.pointerId))
      canvas.releasePointerCapture(e.pointerId);
    if (
      e.type !== "pointerup" ||
      d.moved ||
      Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 5
    ) {
      lastClick = undefined;
      return;
    }
    callbacks.onSelectComponent(d.id ?? null);
    const c = state?.components.find((c) => c.id === d.id);
    if (c) {
      if (c.kind === "white_screen" || c.kind === "ground_glass")
        callbacks.onOpenObserver({ mode: "screen", componentId: c.id });
      else if (
        lastClick?.id === c.id &&
        performance.now() - lastClick.time < 420
      ) {
        if (c.kind === "light_source")
          callbacks.onOpenObserver({ mode: "return", componentId: c.id });
        if (c.kind === "convex_lens" || c.kind === "concave_lens")
          callbacks.onOpenObserver({ mode: "eyepiece", componentId: c.id });
      }
    }
    lastClick = c ? { id: c.id, time: performance.now() } : undefined;
  }
  for (const event of [
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ] as const)
    canvas.addEventListener(event, finish, { signal });
  let frame = 0;
  function animate(now: number) {
    flushMove();
    if (motion) {
      const t = Math.min(1, (now - motion.start) / 260),
        s = t * t * (3 - 2 * t),
        { from, to, a, b } = motion;
      const mix = T.MathUtils.lerp;
      controls.target.lerpVectors(a, b, s);
      camera.position
        .setFromSpherical(
          new T.Spherical(
            mix(from.radius, to.radius, s),
            mix(from.phi, to.phi, s),
            mix(from.theta, to.theta, s),
          ),
        )
        .add(controls.target);
      if (t === 1) motion = undefined;
    }
    controls.update();
    const c = state?.components.find(
      (c) => c.id === (drag?.id ?? state?.selectedId),
    );
    const target = preview.candidate;
    const component = c && (c.rail !== "aux" || state?.auxRailEnabled) ? c : undefined;
    const selected = component && cache.get(component.id)?.mesh.position;
    const anchor = target ? preview.labelPosition : selected && component && new T.Vector3(
      selected.x, world(OPTICAL_AXIS_Y_MM + component.heightOffsetMm + component.radiusMm + 15), selected.z);
    label.hidden = !anchor || (!!state?.placingPresetId && !target);
    if (anchor && !label.hidden) {
      const p = pixels(anchor.x, anchor.y, anchor.z);
      if (target) {
        const railName = target.rail === "main" ? "主导轨" : "副导轨";
        const detail = target.valid ? "左键确认 / 右键或 Esc 取消" : "位置重叠，请移至空位";
        label.textContent = `放置在 ${railName} ${(target.xMm / 10).toFixed(1)} cm · ${detail}`;
      } else if (component) {
        label.textContent = component.name + " · " + (component.xMm / 10).toFixed(2) + " cm";
      }
      label.style.background = target ? (target.valid ? "#116779ed" : "#973545ed") : "#223641ed";
      const x = T.MathUtils.clamp(p.x, label.offsetWidth / 2 + 3, host.clientWidth - label.offsetWidth / 2 - 3);
      label.style.transform = `translate(${x}px,${Math.max(label.offsetHeight + 4, p.y)}px) translate(-50%,-100%)`;
    }
    renderer.render(scene, camera);
    frame = requestAnimationFrame(animate);
  }
  frame = requestAnimationFrame(animate);
  return {
    sync(next, optics) {
      state = next;
      if (length !== next.railLengthMm) {
        if (rail) release(rail);
        length = next.railLengthMm;
        rail = buildRailMesh(length);
        scene.add(rail);
        const mid = world(length) / 2,
          floor = new T.Box3().setFromObject(rail).min.y;
        table.scale.x = world(length) + 75;
        table.position.set(mid, floor - 0.5, 0);
        grid.position.set(mid, floor + 0.02, 0);
        darkGrid.position.copy(grid.position);
        members.position.y = floor;
        axis.geometry.setFromPoints([
          new T.Vector3(),
          new T.Vector3(world(length), 0, 0),
        ]);
        axis.computeLineDistances();
        key.position.set(mid - 65, 130, 85);
        key.target.position.set(mid, 0, 0);
        preset("top_oblique");
      }
      const auxSize = next.auxRailEnabled ? next.auxRailLengthMm : 0;
      if (auxLength !== auxSize) {
        if (auxRail) release(auxRail);
        auxLength = auxSize;
        auxRail = auxSize ? buildRailMesh(auxSize) : undefined;
        if (auxRail) scene.add(auxRail);
      }
      if (auxRail) {
        locate(auxRail, "aux", 0, next.auxRailAnchorXMm);
        auxRail.updateMatrixWorld(true);
      }
      preview.sync(next.placingPresetId);
      canvas.style.cursor = next.placingPresetId ? "crosshair" : "";
      updatePreview();
      // 给副轨和后移的立牌留足桌面纵深。
      members.position.z = next.auxRailEnabled ? -world(Math.max(300, auxSize - 200)) : 0;
      table.scale.z = next.auxRailEnabled ? 1 + Math.abs(members.position.z) / 130 : 1;
      table.position.z = members.position.z / 2;
      const dark = next.backgroundMode === "dark",
        lab = next.backgroundMode === "lab";
      host.style.background = lab
        ? "linear-gradient(#edf1f5,#f9fafb 68%,#dce3e7)"
        : dark
          ? "#141b24"
          : "#f6f8fb";
      table.visible = lab;
      grid.visible = !lab && !dark;
      darkGrid.visible = dark;
      members.visible = lab && next.showStandees;
      ambient.intensity = dark ? 0.7 : 2;
      key.intensity = dark ? 1.25 : 2.7;
      fill.intensity = dark ? 0.5 : 1.4;
      const visible = next.components.filter(c => c.rail !== "aux" || next.auxRailEnabled);
      const active = new Set(visible.map(c => c.id));
      for (const [id, entry] of cache)
        if (!active.has(id)) {
          release(entry.mesh);
          cache.delete(id);
        }
      for (const c of visible) {
        const { xMm, ...appearance } = c,
          key = JSON.stringify([appearance, c.id === next.selectedId]);
        let entry = cache.get(c.id);
        if (!entry || entry.key !== key) {
          if (entry) release(entry.mesh);
          const mesh = buildComponentMesh(c, c.id === next.selectedId);
          mesh.userData.componentId = c.id;
          models.add(mesh);
          entry = {
            mesh,
            key,
            draw:
              c.kind === "white_screen" || c.kind === "ground_glass"
                ? projection(mesh, c)
                : undefined,
          };
          cache.set(c.id, entry);
        }
        locate(entry.mesh, c.rail ?? "main", xMm, next.auxRailAnchorXMm, c.kind);
        entry.draw?.(optics.screens[c.id]);
      }
      release(rays);
      rays = beams(next.showRays ? optics.rays : [], dark);
      scene.add(rays);
    },
    setCameraPreset: preset,
    rotateStep45(delta) {
      const step = Math.PI / 4,
        az = motion?.to.theta ?? controls.getAzimuthalAngle();
      aim(
        (Math.round(az / step) + delta) * step,
        Math.PI / 2 - controls.getPolarAngle(),
        controls.getDistance(),
        controls.target,
      );
    },
    focusComponent(id) {
      const c = state?.components.find((c) => c.id === id);
      const position = cache.get(id)?.mesh.position;
      if (c && position)
        aim(
          controls.getAzimuthalAngle(),
          radians(18),
          40,
          new T.Vector3(position.x, 1, position.z),
        );
    },
    resetCamera() {
      preset("top_oblique");
    },
    dispose() {
      abort.abort();
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      preview.dispose();
      release(scene);
      key.shadow.dispose();
      renderer.dispose();
      host.remove();
    },
  };
}
