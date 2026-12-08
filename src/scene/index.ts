import * as THREE from "three";
import {
  OPTICAL_AXIS_Y_MM,
  mmToWorld,
  type BenchSceneController,
  type BenchState,
  type CameraPreset,
  type OpticsResult,
  type SceneCallbacks
} from "../types";
import { buildComponentMesh, buildRailMesh } from "../models";

/**
 * 3D 光学实验台场景控制器（ChatGPT Pro 领地）
 * 当前为底座可运行骨架，待 Pro 任务升级为完整 3DOptix 工业风工作台、45° 魔方旋转、滑座拖拽与点击弹窗交互。
 */
export function createBenchScene(
  container: HTMLElement,
  callbacks: SceneCallbacks
): BenchSceneController {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x131b24);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 2000);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  container.appendChild(renderer.domElement);

  const ambient = new THREE.AmbientLight(0xd9e8f5, 0.75);
  scene.add(ambient);
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
  dirLight.position.set(80, 140, 110);
  dirLight.castShadow = true;
  scene.add(dirLight);

  const grid = new THREE.GridHelper(320, 32, 0x35506b, 0x223244);
  grid.position.set(75, -mmToWorld(56), 0);
  scene.add(grid);

  const benchGroup = new THREE.Group();
  const rayGroup = new THREE.Group();
  scene.add(benchGroup, rayGroup);

  let azimuthDeg = 35;
  let elevationDeg = 22;
  let distance = 155;
  const target = new THREE.Vector3(75, mmToWorld(OPTICAL_AXIS_Y_MM * 0.6), 0);
  let lastState: BenchState | null = null;

  function applyCamera() {
    const az = (azimuthDeg * Math.PI) / 180;
    const el = (elevationDeg * Math.PI) / 180;
    camera.position.set(
      target.x + distance * Math.cos(el) * Math.sin(az),
      target.y + distance * Math.sin(el),
      target.z + distance * Math.cos(el) * Math.cos(az)
    );
    camera.lookAt(target);
  }

  function resize() {
    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 240);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();
  applyCamera();

  let rafId = 0;
  const animate = () => {
    rafId = requestAnimationFrame(animate);
    renderer.render(scene, camera);
  };
  animate();

  // 基础点击选择（占位）
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const onClick = (ev: MouseEvent) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(benchGroup.children, true);
    for (const hit of hits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur) {
        if (typeof cur.userData.componentId === "string") {
          const id = cur.userData.componentId;
          callbacks.onSelectComponent(id);
          const comp = lastState?.components.find(c => c.id === id);
          if (comp && (comp.kind === "white_screen" || comp.kind === "ground_glass")) {
            callbacks.onOpenObserver({ mode: "screen", componentId: id });
          }
          return;
        }
        cur = cur.parent;
      }
    }
  };
  renderer.domElement.addEventListener("click", onClick);

  return {
    sync(state: BenchState, optics: OpticsResult) {
      lastState = state;
      benchGroup.clear();
      rayGroup.clear();
      benchGroup.add(buildRailMesh(state.railLengthMm));

      for (const comp of state.components) {
        const mesh = buildComponentMesh(comp, comp.id === state.selectedId);
        mesh.position.x = mmToWorld(comp.xMm);
        mesh.userData.componentId = comp.id;
        benchGroup.add(mesh);
      }

      if (state.showRays) {
        for (const seg of optics.rays) {
          const geom = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(mmToWorld(seg.startMm[0]), mmToWorld(seg.startMm[1]), mmToWorld(seg.startMm[2])),
            new THREE.Vector3(mmToWorld(seg.endMm[0]), mmToWorld(seg.endMm[1]), mmToWorld(seg.endMm[2]))
          ]);
          const mat = new THREE.LineBasicMaterial({
            color: seg.kind === "reflected" ? 0xffc857 : 0x57e3ff
          });
          rayGroup.add(new THREE.Line(geom, mat));
        }
      }
    },
    setCameraPreset(preset: CameraPreset) {
      if (preset === "front") { azimuthDeg = 0; elevationDeg = 8; }
      else if (preset === "front_right_45") { azimuthDeg = 45; elevationDeg = 18; }
      else if (preset === "front_left_45") { azimuthDeg = -45; elevationDeg = 18; }
      else if (preset === "top_oblique") { azimuthDeg = 35; elevationDeg = 32; }
      else if (preset === "back") { azimuthDeg = 180; elevationDeg = 12; }
      applyCamera();
    },
    rotateStep45(delta: -1 | 1) {
      azimuthDeg = Math.round(azimuthDeg / 45) * 45 + delta * 45;
      applyCamera();
    },
    focusComponent(componentId: string) {
      const comp = lastState?.components.find(c => c.id === componentId);
      if (!comp) return;
      target.set(mmToWorld(comp.xMm), mmToWorld(OPTICAL_AXIS_Y_MM * 0.65), 0);
      distance = 55;
      applyCamera();
    },
    resetCamera() {
      azimuthDeg = 35;
      elevationDeg = 22;
      distance = 155;
      target.set(mmToWorld((lastState?.railLengthMm ?? 1500) / 2), mmToWorld(OPTICAL_AXIS_Y_MM * 0.6), 0);
      applyCamera();
    },
    dispose() {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener("click", onClick);
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
