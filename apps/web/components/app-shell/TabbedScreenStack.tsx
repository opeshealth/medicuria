"use client";
import {useRef,useState,type ReactNode} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";

export interface StackedTab {
 id:string;
 labelEn:string;
 labelFr:string;
 content:ReactNode;
}

/**
 * Unstacks multi-panel clinical/operations screens into accessible WAI-ARIA tabs
 * while preserving every underlying component, permission gate, and stable route.
 */
export function TabbedScreenStack({tabs,ariaLabelEn="Workspace sections",ariaLabelFr="Sections de l’espace"}:{
 tabs:StackedTab[];
 ariaLabelEn?:string;
 ariaLabelFr?:string;
}){
 const [lang]=useShellLanguage();
 const [active,setActive]=useState(tabs[0]?.id??"");
 const refs=useRef<(HTMLButtonElement|null)[]>([]);
 if(!tabs.length)return null;
 const current=tabs.some(t=>t.id===active)?active:tabs[0].id;
 const move=(idx:number)=>{
  const next=tabs[idx];
  if(!next)return;
  setActive(next.id);
  refs.current[idx]?.focus();
 };
 return <div data-tabbed-screen-stack style={{display:"grid",gap:"16px"}}>
  <div role="tablist" aria-label={lang==="fr"?ariaLabelFr:ariaLabelEn}
   style={{display:"flex",flexWrap:"wrap",gap:"6px",borderBottom:"1px solid #CBD5E1",paddingBottom:"8px",background:"transparent"}}>
   {tabs.map((tab,i)=>{
    const selected=tab.id===current;
    return <button
     key={tab.id}
     ref={el=>{refs.current[i]=el;}}
     type="button"
     role="tab"
     id={`stack-tab-${tab.id}`}
     aria-selected={selected}
     aria-controls={`stack-panel-${tab.id}`}
     tabIndex={selected?0:-1}
     onClick={()=>setActive(tab.id)}
     onKeyDown={e=>{
      if(e.key==="ArrowRight"){e.preventDefault();move((i+1)%tabs.length);}
      else if(e.key==="ArrowLeft"){e.preventDefault();move((i-1+tabs.length)%tabs.length);}
      else if(e.key==="Home"){e.preventDefault();move(0);}
      else if(e.key==="End"){e.preventDefault();move(tabs.length-1);}
     }}
     style={{
      padding:"8px 14px",
      minHeight:"40px",
      borderRadius:"7px",
      border:selected?"1px solid #073656":"1px solid #CBD5E1",
      background:selected?"#073656":"#FFFFFF",
      color:selected?"#FFFFFF":"#0F2940",
      fontSize:"0.875rem",
      fontWeight:600,
      cursor:"pointer",
     }}>
     {lang==="fr"?tab.labelFr:tab.labelEn}
    </button>;
   })}
  </div>
  {tabs.map(tab=>(
   <div key={tab.id} role="tabpanel" id={`stack-panel-${tab.id}`} aria-labelledby={`stack-tab-${tab.id}`} hidden={tab.id!==current}>
    {tab.content}
   </div>
  ))}
 </div>;
}
