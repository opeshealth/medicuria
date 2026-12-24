"use client";
// One way to open a record from a list: the detail opens over the page where the user is, never below a long list.
// A native modal <dialog>: a side panel on wide screens, the full screen on a phone. Focus moves into it, Escape and the close button
// close it, and focus returns to the "Open" button that opened it. The list behind keeps its scroll position.
import {useEffect,useId,useRef,type ReactNode} from "react";
import {X} from "lucide-react";
import styles from "./detail-panel.module.css";

/** Panel over a page for one record; Escape closes it. */
export function DetailPanel({open,onClose,title,closeLabel,children,actions,wide=false}:{
 open:boolean;onClose:()=>void;title:ReactNode;closeLabel:string;children:ReactNode;actions?:ReactNode;wide?:boolean;
}){
 const ref=useRef<HTMLDialogElement>(null);
 const opener=useRef<Element|null>(null);
 const titleId=useId();
 useEffect(()=>{
  const d=ref.current;if(!d)return;
  if(open&&!d.open){opener.current=document.activeElement;d.showModal();d.querySelector<HTMLElement>("[data-detail-body]")?.scrollTo({top:0});}
  if(!open&&d.open){d.close();}
  if(!open&&opener.current instanceof HTMLElement){opener.current.focus();opener.current=null;}
 },[open]);
 return <dialog ref={ref} className={styles.panel} data-wide={wide||undefined} aria-labelledby={titleId}
  onCancel={e=>{e.preventDefault();onClose();}}
  onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  {open&&<div className={styles.frame}>
   <header className={styles.head}>
    <h2 id={titleId} className={styles.title}>{title}</h2>
    <button type="button" className={styles.close} onClick={onClose} aria-label={closeLabel} autoFocus><X aria-hidden="true"/></button>
   </header>
   <div className={styles.body} data-detail-body="">{children}</div>
   {actions&&<footer className={styles.foot}>{actions}</footer>}
  </div>}
 </dialog>;
}
