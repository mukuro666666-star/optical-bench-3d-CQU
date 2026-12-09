import { CATALOG_PRESETS, createStarterComponents } from "./catalog";
import { evaluateOptics } from "./optics";
import { createBenchScene } from "./scene";
import {
  MIN_COMPONENT_GAP_MM,
  type BenchActions,
  type BenchComponent,
  type BenchState,
  type ObserverTarget,
  type OpticsResult
} from "./types";
import { mountBenchUI } from "./ui";

let idCounter = 1;
const nextId = () => `comp_${idCounter++}`;

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

function createBenchStore(): BenchActions {
  const state: BenchState = {
    railLengthMm: 1500,
    components: createStarterComponents("single_convex", nextId),
    selectedId: null,
    showRays: true,
    rayDensity: "medium",
    backgroundMode: "lab",
    showStandees: true,
    observerModal: null
  };
  state.selectedId = state.components[1]?.id ?? null;

  let optics: OpticsResult = evaluateOptics(state);
  const listeners = new Set<(s: BenchState, o: OpticsResult) => void>();

  const notify = () => {
    optics = evaluateOptics(state);
    for (const listener of listeners) {
      listener(state, optics);
    }
  };

  const findFreeX = (preferredMm: number): number => {
    let x = clamp(preferredMm, 40, state.railLengthMm - 40);
    for (let step = 0; step < 60; step++) {
      const candidate = clamp(x + (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * 35, 30, state.railLengthMm - 30);
      if (state.components.every(c => Math.abs(c.xMm - candidate) >= MIN_COMPONENT_GAP_MM + 12)) {
        return Math.round(candidate);
      }
    }
    return Math.round(x);
  };

  return {
    getState: () => state,
    getOptics: () => optics,
    setRailLength(lengthMm: number) {
      state.railLengthMm = clamp(Math.round(lengthMm), 600, 2500);
      for (const c of state.components) {
        c.xMm = clamp(c.xMm, 20, state.railLengthMm - 20);
      }
      notify();
    },
    addFromPreset(presetId: string) {
      const preset = CATALOG_PRESETS.find(p => p.presetId === presetId);
      if (!preset) return;
      const newComp: BenchComponent = {
        ...preset.defaults,
        id: nextId(),
        xMm: findFreeX(state.railLengthMm * 0.5)
      };
      state.components.push(newComp);
      state.selectedId = newComp.id;
      notify();
    },
    duplicateComponent(id: string) {
      const src = state.components.find(c => c.id === id);
      if (!src) return;
      const copy: BenchComponent = {
        ...src,
        id: nextId(),
        xMm: findFreeX(src.xMm + 60)
      };
      state.components.push(copy);
      state.selectedId = copy.id;
      notify();
    },
    removeComponent(id: string) {
      state.components = state.components.filter(c => c.id !== id);
      if (state.selectedId === id) {
        state.selectedId = state.components.at(-1)?.id ?? null;
      }
      if (state.observerModal?.componentId === id) {
        state.observerModal = null;
      }
      notify();
    },
    selectComponent(id: string | null) {
      state.selectedId = id;
      notify();
    },
    updateComponent(id: string, patch: Partial<BenchComponent>) {
      const target = state.components.find(c => c.id === id);
      if (!target) return;
      const nextX = patch.xMm !== undefined ? clamp(patch.xMm, 10, state.railLengthMm - 10) : target.xMm;
      const collision = state.components.some(
        c => c.id !== id && Math.abs(c.xMm - nextX) < MIN_COMPONENT_GAP_MM
      );
      Object.assign(target, patch, { xMm: collision ? target.xMm : nextX });
      notify();
    },
    setShowRays(show: boolean) {
      state.showRays = show;
      notify();
    },
    setRayDensity(density: "low" | "medium" | "high") {
      state.rayDensity = density;
      notify();
    },
    setBackgroundMode(mode) {
      state.backgroundMode = mode;
      notify();
    },
    setShowStandees(show: boolean) {
      state.showStandees = show;
      notify();
    },
    openObserver(target: ObserverTarget | null) {
      state.observerModal = target;
      notify();
    },
    loadStarterLayout(layout) {
      state.components = createStarterComponents(layout, nextId);
      state.selectedId = state.components[0]?.id ?? null;
      state.observerModal = null;
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}

const root = document.getElementById("app");
if (root) {
  const actions = createBenchStore();
  mountBenchUI(root, actions, viewportEl =>
    createBenchScene(viewportEl, {
      onSelectComponent: id => actions.selectComponent(id),
      onMoveComponent: (id, newXmm) => actions.updateComponent(id, { xMm: newXmm }),
      onOpenObserver: target => actions.openObserver(target)
    })
  );
}
