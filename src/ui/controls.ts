import type { BenchComponent, ObserverTarget } from "../types";

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}
export function button(parent: HTMLElement, label: string, run: () => void) {
  const node = el("button", parent, label);
  node.type = "button";
  node.onclick = run;
  return node;
}
export function select<T extends string>(parent: HTMLElement, label: string, items: readonly (readonly [T,string])[], run: (v:T)=>void) {
  const node = el("select", parent);
  node.setAttribute("aria-label", label);
  for (const [key,title] of items) el("option",node,title).value=key;
  node.onchange=()=>run(node.value as T);
  return node;
}
export function modeFor(c:BenchComponent): ObserverTarget["mode"] | undefined {
  if(c.kind==="white_screen" || c.kind==="ground_glass") return "screen";
  if(c.kind==="light_source") return "return";
  if(c.kind.endsWith("_lens")) return "eyepiece";
}
export const fmt=(n:number|undefined)=>n===Infinity?"∞":n===-Infinity?"−∞":Number.isFinite(n)?Number(n).toFixed(2):"—";
