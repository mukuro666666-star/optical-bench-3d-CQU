import type {BenchActions,BenchComponent,BenchSceneController} from "../types";
import {button,el,fmt,modeFor,select} from "./controls";

export function inspector(host:HTMLElement,a:BenchActions,scene:BenchSceneController,open:(mode:"return"|"eyepiece")=>void){
  let key:string|undefined;
  let updates:Array<(c:BenchComponent)=>void>=[];
  let fine=false;
  return ()=>{
    const state=a.getState(), c=state.components.find(x=>x.id===state.selectedId);
    const next=c?.id??"";
    if(!c){
      host.replaceChildren();
      el("h2",host,"共轴调节");
      el("strong",host,"最大中心偏差 "+fmt(a.getOptics().maxCoaxialOffsetMm)+" mm");
      el("p",host,"左键拖动滑座，按住 Shift 精调。点击白屏可放大观察。");
      button(host,"打开目视观察窗",()=>open("eyepiece"));
      button(host,"打开物屏回像窗",()=>open("return"));
      key=next;return;
    }
    if(key!==next){
      key=next; updates=[]; host.replaceChildren();
      const patch=(p:Partial<BenchComponent>)=>a.updateComponent(c.id,p);
      const current=()=>a.getState().components.find(x=>x.id===c.id)!;
      el("h2",host,"器件参数");
      const name=el("input",el("label",host,"器材名称"));
      name.onchange=()=>patch({name:name.value.trim()||current().name});
      updates.push(v=>{if(document.activeElement!==name) name.value=v.name});
      function number(label:string,k:keyof BenchComponent,min:number,max:()=>number,step:number,deltas=[-step,step],presets:number[]=[]){
        const box=el("section",host), head=el("label",box,label), out=el("output",head);
        const input=el("input",head), range=el("input",box);
        input.type="number"; range.type="range";range.setAttribute("aria-label",label);
        for(const n of [input,range]){n.min=String(min);n.step=String(step)}
        const set=(v:number)=>{if(Number.isFinite(v))patch({[k]:Math.min(max(),Math.max(min,Math.round(v*10000)/10000))})};
        input.onchange=()=>{set(input.valueAsNumber);input.value=String(current()[k]??0)};
        range.oninput=()=>set(range.valueAsNumber);
        const row=el("div",box);row.className="steps";
        for(const d of deltas)button(row,(d>0?"+":"")+d,()=>set(Number(current()[k])+d));
        for(const v of presets)button(row,v===0?"归零":String(v),()=>set(v));
        updates.push(v=>{
          const val=Number(v[k]??0);
          input.max=range.max=String(max());range.value=String(val);
          if(document.activeElement!==input)input.value=String(val);
          out.textContent=k==="xMm"?fmt(val/10)+" cm":"";
        });
      }
      number("导轨位置 · mm","xMm",0,()=>a.getState().railLengthMm,0.05,[-10,-1,-0.5,0.5,1,10]);
      const fineRow=el("div",host);
      const toggle=button(host,"精调模式 ±0.05 mm",()=>{fine=!fine;fineRow.hidden=!fine;toggle.setAttribute("aria-pressed",String(fine))});
      fineRow.hidden=!fine;toggle.setAttribute("aria-pressed",String(fine));
      for(const d of [-0.05,0.05])button(fineRow,(d>0?"+":"")+d,()=>patch({xMm:Math.min(a.getState().railLengthMm,Math.max(0,Math.round((current().xMm+d)*100)/100))}));
      number("中心高度偏移 · mm","heightOffsetMm",-35,()=>35,0.5,undefined,[0]);
      number("横向偏移 · mm","lateralOffsetMm",-30,()=>30,0.5,undefined,[0]);
      if(c.focalLengthMm!==undefined){
        const pos=c.kind==="convex_lens";
        number("焦距 · mm","focalLengthMm",pos?5:-1000,()=>pos?1000:-5,0.5,undefined,pos?[15,25,30,50,100,200]:[-30,-100]);
      }
      number("有效半径 · mm","radiusMm",1,()=>100,0.5);
      function toggleField(k:"lightOn"|"blocked"|"treatAsFarTarget",on:string,off:string){
        const b=button(host,"",()=>patch({[k]:!current()[k]}));
        updates.push(v=>{b.textContent=v[k]?on:off;b.setAttribute("aria-pressed",String(!!v[k]))});
      }
      if(c.kind==="light_source"){
        toggleField("lightOn","LED 已开启","LED 已关闭");
        const pattern=select(host,"物标图案",[["arrow_f","发光 F"],["crosshair","十字叉丝"],["micro_grating","细刻线"]] as const,v=>patch({pattern:v}));
        updates.push(v=>{pattern.value=v.pattern??"arrow_f"});
        number("物标高度 · mm","objectHeightMm",0.1,()=>50,0.1);
      }
      if(c.kind==="plane_mirror"){
        number("镜面偏角 · °","tiltDeg",-5,()=>5,0.05,undefined,[0]);
        toggleField("blocked","移开黑纸","遮挡黑纸");
      }
      if(c.kind==="color_strip"){
        toggleField("treatAsFarTarget","远距模式已开启","远距模式已关闭");
        number("等效物距 · mm","farDistanceMm",1,()=>100000,1);
        button(host,"目标在无穷远",()=>patch({farDistanceMm:Infinity}));
        number("彩条宽度 · mm","stripWidthMm",0.1,()=>100,0.1);
      }
      if(c.kind==="grating")number("光栅常量 · mm","gratingPitchMm",0.01,()=>5,0.01);
      const mode=modeFor(c);
      if(mode)button(host,"弹出放大观察窗",()=>a.openObserver({mode,componentId:c.id}));
      button(host,"拉近看刻度",()=>scene.focusComponent(c.id));
      button(host,"复制",()=>a.duplicateComponent(c.id));button(host,"移除",()=>a.removeComponent(c.id));
    }
    updates.forEach(update=>update(c));
  };
}
