"use client";
import {useEffect,useId,useRef,type ReactNode} from "react";
import {X} from "lucide-react";
import d from "./drawing.module.css";

/**
 * The drawing's side panel (2-doctor.html: #veil and #box, 560px wide from the right, title and the × button). A native modal <dialog>, so
 * focus stays inside, Escape closes it and the page behind is inert; focus goes back to the button that opened it.
 */
export function DrawnSidePanel({open,title,closeLabel,onClose,width,children}:{open:boolean;title:ReactNode;closeLabel:string;onClose:()=>void;width?:number;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null),opener=useRef<Element|null>(null),id=useId();
 useEffect(()=>{
  const dlg=ref.current;if(!dlg)return;
  if(open&&!dlg.open){opener.current=document.activeElement;try{dlg.showModal();}catch{dlg.setAttribute("open","");}}
  if(!open&&dlg.open){dlg.close();(opener.current as HTMLElement|null)?.focus?.();}
 },[open]);
 return <dialog ref={ref} className={d.root+" "+d.veil} aria-labelledby={id} onCancel={e=>{e.preventDefault();onClose();}}
  onClick={e=>{if(e.target===e.currentTarget)onClose();}} data-drawn-panel>
  {open&&<div className={d.box} style={width?{width}:undefined}>
   <div className={d.boxHead}><h2 id={id} className={d.h2}>{title}</h2>
    <button type="button" className={d.boxClose+" noPrint"} aria-label={closeLabel} onClick={onClose}><X aria-hidden="true" width={18} height={18}/></button></div>
   {children}
  </div>}
 </dialog>;
}
