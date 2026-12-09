import "./styles.css";
import {CATALOG_PRESETS} from "../catalog";
import type {BenchActions,BenchSceneController,ObserverTarget} from "../types";
import {button,el,fmt,modeFor,select} from "./controls";
import {inspector} from "./inspector";
import {observer} from "./observerModal";
import {notebook} from "./notebookDrawer";

export function mountBenchUI(root:HTMLElement,actions:BenchActions,createScene:(viewportEl:HTMLElement)=>BenchSceneController):void{
  root.replaceChildren();root.classList.add("bench");
  const top=el("header",root),brand=el("div",top);brand.className="brand";
  el("h1",brand,"薄透镜成像 · 3D 光学实验台");
  const rail=select(brand,"导轨总长",[100,120,150,200].map(v=>[String(v*10),v+" cm"] as const),v=>actions.setRailLength(Number(v)));
  const cam=el("nav",top),tools=el("nav",top);
  const left=el("aside",root);left.className="catalog";
  const middle=el("main",root),viewport=el("div",middle);viewport.className="viewport";
  const right=el("aside",root);right.className="inspector";const status=el("footer",root);
  const scene=createScene(viewport);
  for(const [p,title] of [["front","正视 0°"],["front_left_45","左斜 −45°"],["front_right_45","右斜 +45°"],["top_oblique","俯斜总览"]] as const)button(cam,title,()=>scene.setCameraPreset(p));
  button(cam,"⟲ 左转 45°",()=>scene.rotateStep45(-1));button(cam,"⟳ 右转 45°",()=>scene.rotateStep45(1));
  const focus=button(cam,"聚焦刻度",()=>{const id=actions.getState().selectedId;if(id)scene.focusComponent(id)});
  button(cam,"复位视角",()=>scene.resetCamera());
  const themes=([["lab","实验室写实"],["cad_grid","白底网格"],["dark","深色背景"]] as const).map(([mode,title])=>({mode,b:button(tools,title,()=>actions.setBackgroundMode(mode))}));
  const stand=button(tools,"成员立牌",()=>actions.setShowStandees(!actions.getState().showStandees));
  const rays=button(tools,"光线显示",()=>actions.setShowRays(!actions.getState().showRays));
  const density=select(tools,"光线密度",[["low","低密度"],["medium","中密度"],["high","高密度"]] as const,v=>actions.setRayDensity(v));
  const layout=select(tools,"常用起步布局",[["","常用起步布局"],["empty","清空工作台"],["single_convex","单凸透镜起步"],["autocollimation","自准直法起步"],["microscope_base","显微镜起步"],["telescope_base","望远镜起步"]] as const,v=>{if(v)actions.loadStarterLayout(v);layout.value=""});
  const trigger=el("button",tools);
  el("h2",left,"器材库");
  for(const [k,title] of [["source","光源与目标"],["lens","透镜组"],["screen","像屏"],["mirror","反射镜"],["accessory","测量附件"]]){
    const group=el("details",left);group.open=k==="source"||k==="lens";el("summary",group,title);
    for(const p of CATALOG_PRESETS.filter(x=>x.category===k))button(group,"＋ "+p.label,()=>actions.addFromPreset(p.presetId)).title=p.shortDesc;
  }
  el("h2",left,"当前导轨");const list=el("div",left);
  function open(mode:ObserverTarget["mode"]){
    const s=actions.getState(),all=s.components.filter(c=>modeFor(c)===mode).sort((a,b)=>a.xMm-b.xMm);
    const target=mode==="eyepiece"?all.at(-1):all.find(c=>c.id===s.selectedId)??all[0];
    if(target)actions.openObserver({mode,componentId:target.id});
    else status.textContent="请先添加"+({screen:"像屏",return:"LED 光源与物屏",eyepiece:"透镜"}[mode]);
  }
  const view=observer(middle,actions,open),inspect=inspector(right,actions,scene,open);
  notebook(root,actions,view.observation,trigger);
  function render(){
    const s=actions.getState(),o=actions.getOptics();root.dataset.theme=s.backgroundMode==="dark"?"dark":"light";
    scene.sync(s,o);rail.value=String(s.railLengthMm);density.value=s.rayDensity;
    focus.disabled=!s.selectedId;stand.hidden=s.backgroundMode!=="lab";
    stand.setAttribute("aria-pressed",String(s.showStandees));rays.setAttribute("aria-pressed",String(s.showRays));
    themes.forEach(({b,mode})=>b.setAttribute("aria-pressed",String(mode===s.backgroundMode)));
    list.replaceChildren();for(const c of [...s.components].sort((a,b)=>a.xMm-b.xMm)){
      const row=el("div",list);row.className="component";row.dataset.selected=String(c.id===s.selectedId);
      const selectItem=button(row,c.name,()=>actions.selectComponent(c.id));selectItem.className="component-name";
      el("small",row,fmt(c.xMm/10)+" cm"+(c.focalLengthMm!==undefined?"　f "+c.focalLengthMm+" mm":""));
      const mode=modeFor(c);if(mode)button(row,"观察",()=>actions.openObserver({mode,componentId:c.id}));
      button(row,"复制",()=>actions.duplicateComponent(c.id));button(row,"删除",()=>actions.removeComponent(c.id));
    }
    inspect();view.render();status.textContent=o.summaryText;
  }
  actions.subscribe(render);render();
}
