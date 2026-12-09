import {NEAR_POINT_MM} from "../types";
import type {BenchActions,ObserverTarget,ObjectPattern} from "../types";
import {button,el,fmt} from "./controls";

function mark(g:CanvasRenderingContext2D,x:number,y:number,h:number,pattern:ObjectPattern,color:string,blur:number){
  if(![x,y,h,blur].every(Number.isFinite)||!h)return;
  g.save();g.translate(x,y);g.filter="blur("+Math.min(36,Math.max(0,blur))+"px)";
  g.scale(h,-h);g.strokeStyle=color;g.lineWidth=0.13;g.beginPath();
  if(pattern==="arrow_f"){
    g.moveTo(0,0);g.lineTo(0,1);g.lineTo(.64,1);g.moveTo(0,.55);g.lineTo(.42,.55);
  }else if(pattern==="crosshair"){
    g.moveTo(0,0);g.lineTo(0,1);g.moveTo(-.5,.5);g.lineTo(.5,.5);
  }else{
    g.lineWidth=.035;
    for(let i=-4;i<=4;i++){g.moveTo(i/8,0);g.lineTo(i/8,1)}
  }
  g.stroke();g.restore();
}
function ticks(g:CanvasRenderingContext2D,s:number){
  g.strokeStyle="#45505a";g.fillStyle="#364352";g.font="9px sans-serif";g.beginPath();
  for(let i=-45;i<=45;i++){
    const p=i*s,t=i%10===0?6:i%5===0?4:2;
    g.moveTo(p,-t);g.lineTo(p,t);g.moveTo(-t,-p);g.lineTo(t,-p);
    if(i%10===0&&i!==0){g.fillText(String(i),p-4,17);g.fillText(String(i),8,-p+3)}
  }
  g.moveTo(-45*s,0);g.lineTo(45*s,0);g.moveTo(0,-45*s);g.lineTo(0,45*s);g.stroke();
}
export function observer(host:HTMLElement,a:BenchActions,open:(m:ObserverTarget["mode"])=>void){
  const box=el("article",host);box.className="observer";box.hidden=true;
  const head=el("header",box,"放大观察");button(head,"关闭",()=>a.openObserver(null));
  const modes=el("nav",box);
  const tabs=(["screen","return","eyepiece"] as const).map((m,i)=>button(modes,["像屏","物屏回像","目视"][i],()=>open(m)));
  const canvas=el("canvas",box);canvas.setAttribute("aria-label","光学观察视场");
  const title=el("strong",box),detail=el("p",box),readout=el("output",box);
  const overlay=el("label",box),check=el("input",overlay);check.type="checkbox";overlay.append("叠加 250 mm 参考毫米尺");
  const theory=el("details",box);el("summary",theory,"理论倍率参考");const answer=el("span",theory);
  let offset:{x:number,y:number}|null=null;
  head.onpointerdown=e=>{if((e.target as HTMLElement).closest("button"))return;
    const r=box.getBoundingClientRect();offset={x:e.clientX-r.left,y:e.clientY-r.top};head.setPointerCapture(e.pointerId)};
  head.onpointermove=e=>{if(!offset)return;const r=host.getBoundingClientRect();
    box.style.right="auto";box.style.left=Math.max(0,Math.min(r.width-box.offsetWidth,e.clientX-r.left-offset.x))+"px";
    box.style.top=Math.max(0,Math.min(r.height-box.offsetHeight,e.clientY-r.top-offset.y))+"px"};
  head.onpointerup=head.onpointercancel=()=>{offset=null};
  function render(){
    const state=a.getState(),o=a.getOptics(),t=state.observerModal;
    box.hidden=!t;if(!t)return;
    tabs.forEach((b,i)=>b.setAttribute("aria-pressed",String(["screen","return","eyepiece"][i]===t.mode)));
    const w=canvas.clientWidth||390,h=canvas.clientHeight||235,d=window.devicePixelRatio||1;
    if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}
    const g=canvas.getContext("2d");if(!g)return;
    g.setTransform(d,0,0,d,0,0);g.fillStyle="#152028";g.fillRect(0,0,w,h);g.translate(w/2,h/2);
    const s=Math.min(w,h)/100;
    const r=t.mode==="screen"?o.screens[t.componentId]:t.mode==="return"&&o.returnImage?.sourceId===t.componentId?o.returnImage:t.mode==="eyepiece"&&o.eyepieceImage?.eyepieceId===t.componentId?o.eyepieceImage:null;
    title.textContent=r?.statusTitle??"暂无该器件的观察结果";detail.textContent=r?.statusDetail??"请选择对应的像屏、物屏或末端目镜。";
    readout.textContent="";overlay.hidden=theory.hidden=true;title.removeAttribute("data-quality");
    if(!r)return;
    title.dataset.quality=r.isClear?"clear":"soft";
    if("hasLight" in r){
      const glass=r.componentKind==="ground_glass";
      g.fillStyle=glass?"#b7cdca":"#f7f8f4";g.fillRect(-w/2,-h/2,w,h);
      if(glass){
        g.fillStyle="rgba(53,88,91,.12)";
        for(let i=0;i<950;i++)g.fillRect((i*117.37)%w-w/2,(i*i*7.13)%h-h/2,1,1);
        g.strokeStyle="#708a89";g.beginPath();g.moveTo(-w/2,0);g.lineTo(w/2,0);g.moveTo(0,-h/2);g.lineTo(0,h/2);g.stroke();
      }else ticks(g,s);
      const height=r.tipYmm-r.centerYmm;
      if(r.hasLight){g.globalAlpha=Math.min(1,Math.max(0,r.brightness));mark(g,r.centerZmm*s,-r.centerYmm*s,height*s,r.pattern,"#1b8463",r.blurDiameterMm*s/2);g.globalAlpha=1}
      else title.dataset.quality="off";
      readout.textContent="像高 "+fmt(height)+" mm　m "+fmt(r.magnification)+"　弥散斑 Ø "+fmt(r.blurDiameterMm)+" mm　中心 (Y, Z) = ("+fmt(r.centerYmm)+", "+fmt(r.centerZmm)+") mm";
    }else if("hasReturnImage" in r){
      mark(g,-w/4,0,r.objectHeightMm*s,r.pattern,"#aab4bc",0);
      if(r.hasReturnImage&&!r.blockedByCard)mark(g,w/4,-r.centerYmm*s,(r.tipYmm-r.centerYmm)*s,r.pattern,"#9ce8ae",r.blurDiameterMm*s/2);
      if(r.blockedByCard){title.textContent="已被黑纸遮挡，回像消失";title.dataset.quality="off"}
      else if(r.isAutocollimated)title.textContent="自准直平行光达成";
      readout.textContent="左：原物标　右：回像　m "+fmt(r.magnification)+"　偏移 "+fmt(r.centerYmm)+" mm";
    }else{
      const radius=Math.min(w,h)*(r.instrumentMode==="galileo"?.37:.46);
      g.save();g.beginPath();g.arc(0,0,radius,0,2*Math.PI);g.clip();
      g.fillStyle="#293639";g.fillRect(-radius,-radius,2*radius,2*radius);
      const angle=Math.min(1.4,Math.max(.002,Math.abs(r.fovHalfAngleRad)||.12));
      const px=radius/(NEAR_POINT_MM*Math.tan(angle)),m=r.visualMagnification;
      const pitch=Math.abs(px*r.targetUnitMm*m);
      g.globalAlpha=Math.max(0,Math.min(1,r.brightness));g.filter="blur("+Math.min(16,Math.max(0,r.blurMetric))+"px)";
      if(r.instrumentMode==="microscope"){
        overlay.hidden=false;const period=Math.max(.8,pitch);
        g.fillStyle="#e4efe4";
        for(let x=0;x<=radius;x+=period){g.fillRect(x,-radius,1,2*radius);if(x)g.fillRect(-x,-radius,1,2*radius)}
        if(r.hasRulerComparison||check.checked){g.filter="none";g.globalAlpha=.85;g.fillStyle="#ffc778";
          for(let i=-Math.ceil(radius/px);i<=radius/px;i++){g.fillRect(i*px,8,1,i%5===0?24:12);if(i%10===0)g.fillText(String(i),i*px+2,43)}
        }
      }else if(r.instrumentMode==="kepler"||r.instrumentMode==="galileo"){
        const target=state.components.find(c=>c.kind==="color_strip");
        const distance=target?.farDistanceMm;
        const base=distance&&Number.isFinite(distance)?radius*r.targetUnitMm/(distance*Math.tan(angle)):radius/45;
        const colors=["#f3c851","#347cb2","#e16054","#c8dfdb","#47604c"];
        function stripes(y:number,height:number,period:number,reversed:boolean){
          period=Math.max(.8,period);
          for(let i=-Math.ceil(radius/period)-1;i<=Math.ceil(radius/period);i++){
            const index=reversed?-i-1:i;g!.fillStyle=colors[((index%5)+5)%5];g!.fillRect(i*period,y,period+.4,height);
          }
        }
        stripes(-radius,radius*1.35,base*Math.abs(m),m<0);g.filter="none";stripes(radius*.4,radius*.6,base,false);
        readout.textContent="上：望远镜　下：裸眼参照　";
      }else if(r.instrumentMode==="magnifier")mark(g,-pitch*.22,pitch*.45,pitch,"arrow_f","#e5f3cf",r.blurMetric);
      g.filter="none";g.globalAlpha=1;const vignette=g.createRadialGradient(0,0,radius*.65,0,0,radius);
      vignette.addColorStop(0,"transparent");vignette.addColorStop(1,"rgba(0,0,0,.7)");g.fillStyle=vignette;g.fillRect(-radius,-radius,radius*2,radius*2);g.restore();
      readout.textContent+=(r.opticalIntervalMm!==undefined?"Δ "+fmt(r.opticalIntervalMm)+" mm　":"")+"像距 "+fmt(r.virtualImageDistanceMm)+" mm"+(r.instrumentMode==="microscope"?"　明视距离参考 250 mm":"");
      theory.hidden=r.theoryMagnification===undefined;answer.textContent=fmt(r.theoryMagnification)+" ×";
    }
  }
  check.onchange=render;new ResizeObserver(render).observe(canvas);
  return {render,observation:()=>[title.textContent,detail.textContent,readout.textContent].join(" ")};
}
