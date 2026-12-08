import "./styles.css";
import { CATALOG_PRESETS } from "../catalog";
import type { BenchActions, BenchSceneController } from "../types";

/**
 * UI 面板与放大观察弹窗挂载入口（ChatGPT Plus 领地）
 * 当前为底座可运行骨架，待 Plus 任务升级为完整专业工业风工作台、参数细调、高清 Canvas 放大观察弹窗与实验记录本。
 */
export function mountBenchUI(
  root: HTMLElement,
  actions: BenchActions,
  createScene: (viewportEl: HTMLElement) => BenchSceneController
): void {
  root.innerHTML = `
    <div class="bench-shell">
      <header class="bench-topbar">
        <strong>薄透镜成像 · 3D 虚拟光学实验台</strong>
        <div id="camera-bar" style="display:flex;gap:6px;flex-wrap:wrap;">
          <button data-preset="front">正视 0°</button>
          <button data-preset="front_left_45">左斜 −45°</button>
          <button data-preset="front_right_45">右斜 +45°</button>
          <button data-step="-1">左转 45°</button>
          <button data-step="1">右转 45°</button>
          <button id="btn-rays">光线: 开</button>
        </div>
      </header>
      <aside class="bench-sidebar-left" id="catalog-panel"></aside>
      <main class="bench-viewport" id="viewport"></main>
      <aside class="bench-sidebar-right" id="inspector-panel"></aside>
      <footer class="bench-statusbar" id="status-bar"></footer>
    </div>
  `;

  const viewport = root.querySelector<HTMLElement>("#viewport")!;
  const scene = createScene(viewport);

  const catalogEl = root.querySelector<HTMLElement>("#catalog-panel")!;
  catalogEl.innerHTML = `<div style="font-weight:700;margin-bottom:8px;">器材库</div>`;
  for (const preset of CATALOG_PRESETS) {
    const btn = document.createElement("button");
    btn.style.cssText = "display:block;width:100%;text-align:left;margin-bottom:6px;";
    btn.textContent = `+ ${preset.label}`;
    btn.title = preset.shortDesc;
    btn.addEventListener("click", () => actions.addFromPreset(preset.presetId));
    catalogEl.appendChild(btn);
  }

  root.querySelector<HTMLElement>("#camera-bar")!.addEventListener("click", ev => {
    const btn = (ev.target as HTMLElement).closest("button");
    if (!btn) return;
    if (btn.dataset.preset) scene.setCameraPreset(btn.dataset.preset as never);
    if (btn.dataset.step) scene.rotateStep45(Number(btn.dataset.step) as -1 | 1);
    if (btn.id === "btn-rays") {
      const next = !actions.getState().showRays;
      actions.setShowRays(next);
      btn.textContent = next ? "光线: 开" : "光线: 关";
    }
  });

  const inspectorEl = root.querySelector<HTMLElement>("#inspector-panel")!;
  const statusEl = root.querySelector<HTMLElement>("#status-bar")!;

  const render = () => {
    const state = actions.getState();
    const optics = actions.getOptics();
    scene.sync(state, optics);
    statusEl.textContent = optics.summaryText;

    const sel = state.components.find(c => c.id === state.selectedId);
    if (!sel) {
      inspectorEl.innerHTML = `<div style="color:#8da4bc;">点击 3D 场景中的器材，查看并修改位置、高度和焦距。</div>`;
      return;
    }
    inspectorEl.innerHTML = `
      <div style="font-weight:700;margin-bottom:8px;">${sel.name}</div>
      <div style="margin-bottom:6px;">位置: ${(sel.xMm / 10).toFixed(2)} cm (${sel.xMm.toFixed(1)} mm)</div>
      <div style="margin-bottom:6px;">高度偏移: ${sel.heightOffsetMm.toFixed(1)} mm</div>
      ${sel.focalLengthMm !== undefined ? `<div style="margin-bottom:6px;">焦距: ${sel.focalLengthMm.toFixed(1)} mm</div>` : ""}
      <button id="btn-remove">移除此器材</button>
    `;
    inspectorEl.querySelector("#btn-remove")?.addEventListener("click", () => actions.removeComponent(sel.id));
  };

  actions.subscribe(render);
  render();
}
