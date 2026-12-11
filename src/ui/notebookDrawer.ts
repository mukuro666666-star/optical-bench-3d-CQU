import type {BenchActions,ExperimentRecord} from "../types";
import {button,el,fmt} from "./controls";

export function notebook(host:HTMLElement,a:BenchActions,observation:()=>string,trigger:HTMLButtonElement){
  const key="optical-bench.records.v1";let records:ExperimentRecord[]=[];
  const drawer=el("aside",host);drawer.className="notebook";drawer.hidden=true;
  const head=el("header",drawer,"实验记录本");button(head,"收起",()=>toggle());
  const label=el("input",el("label",drawer,"记录标签")),note=el("input",el("label",drawer,"备注"));
  const message=el("output",drawer);
  try{
    const data:unknown=JSON.parse(localStorage.getItem(key)??"[]");
    if(Array.isArray(data))records=data.filter((v):v is ExperimentRecord=>v&&typeof v==="object"&&["id","timestamp","label","snapshot","observation","note"].every(k=>typeof v[k]==="string")&&typeof v.railLengthMm==="number");
  }catch{message.textContent="历史记录读取失败"}
  const bar=el("nav",drawer),table=el("table",drawer);
  const headers=["时间","标签","导轨 / cm","滑座读数","观察结果","备注"];
  const row=(r:ExperimentRecord)=>[new Date(r.timestamp).toLocaleString(),r.label,String(r.railLengthMm/10),r.snapshot,r.observation,r.note];
  function render(){
    trigger.textContent="实验记录本 · "+records.length;table.replaceChildren();
    const h=el("tr",el("thead",table));for(const s of [...headers,"操作"])el("th",h,s);
    const body=el("tbody",table);
    for(const r of records){const tr=el("tr",body);for(const s of row(r))el("td",tr,s);
      button(el("td",tr),"删除",()=>save(records.filter(v=>v.id!==r.id)))}
  }
  function save(next:ExperimentRecord[]){
    try{localStorage.setItem(key,JSON.stringify(next));records=next;message.textContent="已保存";render();return true}
    catch{message.textContent="保存失败，请检查浏览器存储空间";return false}
  }
  function toggle(){drawer.hidden=!drawer.hidden;trigger.setAttribute("aria-expanded",String(!drawer.hidden))}
  trigger.onclick=toggle;
  button(bar,"记录当前导轨与观察",()=>{
    const s=a.getState(),snapshot=[...s.components].sort((a,b)=>a.xMm-b.xMm).map(c=>(c.rail==="aux"?"副轨 ":"主轨 ")+c.name+" "+fmt(c.xMm/10)+" cm ("+c.xMm+" mm)").join("；");
    if(save([{id:crypto.randomUUID(),timestamp:new Date().toISOString(),railLengthMm:s.railLengthMm,label:label.value,snapshot,observation:s.observerModal?observation():a.getOptics().summaryText,note:note.value},...records])){label.value="";note.value=""}
  });
  button(bar,"导出 CSV",()=>{
    const csv=[headers,...records.map(row)].map(line=>line.map(value=>{
      const safe=/^[\s]*[=+@-]/.test(value)?"'"+value:value;
      return '"'+safe.replace(/"/g,'""')+'"';
    }).join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));
    const link=el("a",drawer);link.href=url;link.download="光学实验记录.csv";link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  button(bar,"清空记录",()=>{if(records.length&&confirm("清空全部实验记录？"))save([])});
  render();
}
