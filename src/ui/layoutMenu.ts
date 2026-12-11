import type { BenchActions, StarterLayout } from "../types";
import { button, el } from "./controls";

const experiments: ReadonlyArray<readonly [string, ReadonlyArray<readonly [StarterLayout, string]>]> = [
  ["实验 1 · 共轴调节与成像规律", [
    ["coaxial", "1.1 等高共轴调节（调平高低偏差）"],
    ["single_convex", "1.2 凸透镜成像规律（u > 2f）"],
  ]],
  ["实验 2 · 凸透镜焦距测量", [
    ["conjugate", "2.1 共轭法（A = 560 mm）"],
    ["autocollimation", "2.2 自准直法（平面镜回像）"],
    ["parallel", "2.3 平行光法（辅助凸透镜）"],
  ]],
  ["实验 3 · 凹透镜焦距测量", [
    ["concave_distance", "3.1 物距–像距法"],
    ["concave_auto", "3.2 自准直法"],
  ]],
  ["实验 4 · 显微镜组装与测视放大率", [
    ["microscope_base", "4.1 显微镜（副导轨、45° 半反镜与钢尺）"],
  ]],
  ["实验 5 · 望远镜组装与对比", [
    ["telescope_base", "5.1 开普勒望远镜"],
    ["galileo", "5.2 伽利略望远镜"],
  ]],
];

export function layoutMenu(host: HTMLElement, actions: BenchActions) {
  const menu = el("div", host);
  menu.className = "layout-menu";
  const trigger = button(menu, "实验 1–5 布局 ▾", () => show(true));
  const panel = el("div", menu);
  panel.className = "layout-panel";
  panel.hidden = true;
  trigger.setAttribute("aria-expanded", "false");
  let current: { toggle: HTMLButtonElement; children: HTMLElement } | undefined;

  function collapse() {
    if (!current) return;
    current.children.hidden = true;
    current.toggle.setAttribute("aria-expanded", "false");
    current = undefined;
  }
  function show(visible: boolean) {
    panel.hidden = !visible;
    trigger.setAttribute("aria-expanded", String(visible));
    if (!visible) { collapse(); return; }
    const left = menu.getBoundingClientRect().left;
    panel.style.left = Math.min(0, window.innerWidth - 6 - left - panel.offsetWidth) + "px";
  }
  function load(id: StarterLayout) {
    actions.loadStarterLayout(id);
    show(false);
    trigger.focus({ preventScroll: true });
  }
  const clear = button(panel, "清空工作台", () => load("empty"));
  clear.onpointerenter = collapse;
  for (const [title, methods] of experiments) {
    const row = el("div", panel);
    row.className = "layout-row";
    const toggle = button(row, title + " ▸", expand);
    toggle.setAttribute("aria-expanded", "false");
    const children = el("div", row);
    children.className = "layout-methods";
    children.hidden = true;
    function expand() {
      collapse();
      current = { toggle, children };
      children.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
      const bounds = row.getBoundingClientRect();
      children.classList.toggle("left", bounds.right + children.offsetWidth > window.innerWidth && bounds.left >= children.offsetWidth);
    }
    toggle.onpointerenter = expand;
    toggle.onfocus = expand;
    for (const [id, label] of methods) button(children, label, () => load(id));
  }
  trigger.onpointerenter = e => { if (e.pointerType === "mouse") show(true); };
  menu.onpointerleave = e => { if (e.pointerType === "mouse") show(false); };
  document.addEventListener("pointerdown", e => { if (!menu.contains(e.target as Node)) show(false); });
  menu.addEventListener("focusout", e => { if (!menu.contains(e.relatedTarget as Node | null)) show(false); });
  menu.onkeydown = e => {
    if (e.key === "Escape") { show(false); trigger.focus(); e.stopPropagation(); }
    if (e.key === "ArrowDown" && e.target === trigger) { e.preventDefault(); show(true); clear.focus(); }
    if (e.key === "ArrowRight" && e.target === current?.toggle) {
      e.preventDefault(); current?.children.querySelector("button")?.focus();
    }
  };
}
