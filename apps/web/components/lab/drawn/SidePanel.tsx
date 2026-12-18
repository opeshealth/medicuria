"use client";
/** The drawing's side panel (#veil and #box) for a record opened from a drawn list: Close at the top right, the title, the body. Escape closes it and focus goes back to the button that opened it. */
import {useEffect,useId,useRef,type ReactNode} from "react";
import {X} from "lucide-react";
import {f} from "../lab-classes";

export function SidePanel({open,onClose,title,closeLabel,children}:{open:boolean;onClose:()=>void;title:ReactNode;closeLabel:string;children:ReactNode}){
 const id=useId(),opener=useRef<Element|null>(null),close=useRef(onClose);
 close.current=onClose;
 useEffect(()=>{
  if(!open)return;
  opener.current=document.activeElement;
  const key=(e:KeyboardEvent)=>{if(e.key==="Escape")close.current();};
  window.addEventListener("keydown",key);
  return()=>{window.removeEventListener("keydown",key);if(opener.current instanceof HTMLElement)opener.current.focus();};
 },[open]);
 if(!open)return null;
 return <div className={f.veil} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div className={f.box} role="dialog" aria-modal="true" aria-labelledby={id}>
   <button type="button" className={f.close} aria-label={closeLabel} onClick={onClose} autoFocus><X aria-hidden="true"/></button>
   <h3 id={id}>{title}</h3>
   {children}
  </div></div>;
}
