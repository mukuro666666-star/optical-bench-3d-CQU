import { CATALOG_PRESETS, canPlaceAt, createStarterComponents } from "./catalog";
import { evaluateOptics } from "./optics";
import { createBenchScene } from "./scene";
import {
  MIN_COMPONENT_GAP_MM,
  type Rail,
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

export function createBenchStore(): BenchActions {
  const state: BenchState = {
    railLengthMm: 1000,
    placingPresetId: null,
    auxRailEnabled: false,
    auxRailAnchorXMm: 500,
    auxRailLengthMm: 500,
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

  const railEnd = (rail: Rail) => rail === "aux" ? state.auxRailLengthMm : state.railLengthMm;

  return {
    getState: () => state,
    getOptics: () => optics,
    setRailLength(lengthMm: number) {
      if (!Number.isFinite(lengthMm)) return;
      const main = state.components.filter(c => c.rail !== "aux").sort((a, b) => b.xMm - a.xMm);
      const length = clamp(Math.round(lengthMm), 600, 2500);
      if ((main.length - 1) * MIN_COMPONENT_GAP_MM > length) return;
      state.railLengthMm = length;
      let limit = length;
      for (const c of main) {
        c.xMm = Math.min(c.xMm, limit);
        limit = c.xMm - MIN_COMPONENT_GAP_MM;
      }
      state.auxRailAnchorXMm = Math.min(state.auxRailAnchorXMm, state.railLengthMm);
      notify();
    },
    setAuxRailEnabled(enabled) {
      state.auxRailEnabled = enabled;
      if (!enabled && state.components.some(c => c.id === state.observerModal?.componentId && c.rail === "aux")) {
        state.observerModal = null;
      }
      if (!enabled && state.components.some(c => c.id === state.selectedId && c.rail === "aux")) {
        state.selectedId = null;
      }
      notify();
    },
    setAuxRailAnchor(xMm) {
      if (!Number.isFinite(xMm)) return;
      state.auxRailAnchorXMm = clamp(xMm, 0, state.railLengthMm);
      notify();
    },
    addFromPreset(presetId) {
      if (!CATALOG_PRESETS.some(p => p.presetId === presetId)) return;
      state.placingPresetId = presetId;
      state.observerModal = null;
      notify();
    },
    cancelPlacement() {
      if (!state.placingPresetId) return;
      state.placingPresetId = null;
      notify();
    },
    placeAt(rail, xMm) {
      const preset = CATALOG_PRESETS.find(p => p.presetId === state.placingPresetId);
      if (!preset || !canPlaceAt(state, rail, xMm)) return;
      const component = { ...preset.defaults, rail, xMm, id: nextId() };
      state.components.push(component);
      state.selectedId = component.id;
      state.placingPresetId = null;
      notify();
    },
    duplicateComponent(id) {
      const src = state.components.find(c => c.id === id);
      if (!src) return;
      const rail = src.rail ?? "main";
      let xMm: number | undefined;
      for (let gap = MIN_COMPONENT_GAP_MM; gap <= railEnd(rail); gap++) {
        xMm = [src.xMm + gap, src.xMm - gap].find(x => canPlaceAt(state, rail, x));
        if (xMm !== undefined) break;
      }
      if (xMm === undefined) return;
      const copy: BenchComponent = { ...src, id: nextId(), xMm };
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
      const rail = target.rail ?? "main";
      const nextX = clamp(patch.xMm ?? target.xMm, rail === "aux" ? 60 : 0, railEnd(rail));
      const xMm = canPlaceAt(state, rail, nextX, id) ? nextX : target.xMm;
      const next = { ...target, ...patch, id, kind: target.kind, rail, xMm, lateralOffsetMm: 0 };
      if (next.kind === "aperture") next.radiusMm = clamp(next.radiusMm, 3, 32);
      else if (next.kind === "convex_lens" || next.kind === "concave_lens") {
        next.radiusMm = Math.abs(next.focalLengthMm ?? 100) <= 35 ? 20 : 32;
      } else next.radiusMm = target.radiusMm;
      if (next.kind === "light_source") next.objectHeightMm = clamp(next.objectHeightMm ?? 6, 2.4, 12);
      Object.assign(target, next);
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
      state.railLengthMm = 1000;
      state.placingPresetId = null;
      state.auxRailEnabled = layout === "microscope_base";
      state.auxRailAnchorXMm = state.components.find(c => c.kind === "half_mirror")?.xMm ?? 500;
      state.auxRailLengthMm = 500;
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

const root = typeof document === "undefined" ? null : document.getElementById("app");
if (root) {
  const actions = createBenchStore();
  mountBenchUI(root, actions, viewportEl =>
    createBenchScene(viewportEl, {
      onPlace: (rail, xMm) => actions.placeAt(rail, xMm),
      onCancelPlacement: () => actions.cancelPlacement(),
      onSelectComponent: id => actions.selectComponent(id),
      onMoveComponent: (id, newXmm) => actions.updateComponent(id, { xMm: newXmm }),
      onOpenObserver: target => actions.openObserver(target)
    })
  );
}
