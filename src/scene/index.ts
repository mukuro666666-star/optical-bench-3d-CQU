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
} from "../types";
import { release, projection, loadStandees, tabletop } from "./surfaces";
import { beams } from "./beams";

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
    length = 0,
    rays = new T.Group(),
    state: BenchState | undefined;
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
    grabX: number;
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
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      const { id, point } = hit(e),
        c = state?.components.find((c) => c.id === id);
      const normal = camera.position.clone().sub(point);
      normal.x = 0;
      normal.normalize();
      const plane = new T.Plane().setFromNormalAndCoplanarPoint(normal, point);
      drag = {
        pointer: e.pointerId,
        id,
        x: e.clientX,
        y: e.clientY,
        startMm: c?.xMm ?? 0,
        plane,
        grabX: point.x,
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
      if (!drag || e.pointerId !== drag.pointer) return;
      const delta = new T.Vector2(e.clientX - drag.x, e.clientY - drag.y);
      drag.moved ||= delta.length() >= 5;
      if (!drag.moved || !drag.id || !state) return;
      const step = e.shiftKey ? 0.05 : 0.5;
      pointRay(e);
      const position = caster.ray.intersectPlane(drag.plane, new T.Vector3());
      if (!position) return;
      const value = drag.startMm + worldToMm(position.x - drag.grabX);
      let low = 0,
        high = state.railLengthMm;
      for (const c of state.components)
        if (c.id !== drag.id) {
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
    label.hidden = !c;
    if (c) {
      const p = pixels(
        world(c.xMm),
        world(OPTICAL_AXIS_Y_MM + c.heightOffsetMm + c.radiusMm + 15),
        world(c.lateralOffsetMm),
      );
      label.textContent = c.name + " · " + (c.xMm / 10).toFixed(2) + " cm";
      label.style.transform =
        "translate(" + p.x + "px," + p.y + "px) translate(-50%,-100%)";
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
      const active = new Set(next.components.map((c) => c.id));
      for (const [id, entry] of cache)
        if (!active.has(id)) {
          release(entry.mesh);
          cache.delete(id);
        }
      for (const c of next.components) {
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
        entry.mesh.position.x = world(xMm);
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
      if (c)
        aim(
          controls.getAzimuthalAngle(),
          radians(18),
          40,
          new T.Vector3(world(c.xMm), 1, 0),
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
      release(scene);
      key.shadow.dispose();
      renderer.dispose();
      host.remove();
    },
  };
}
