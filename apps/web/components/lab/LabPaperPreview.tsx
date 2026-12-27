"use client";
/**
 * The laboratory's document preview (6-laboratory.html, "Print preview" and the mc-inapp block of 17 December 2026): one dialog with two views of the
 * same document. Print preview opens first and shows the paper as it prints (letterhead, title, rows, footer); On screen reads the same rows in the
 * app without letterhead or footer. Print uses the browser's own print on the copy the caller keeps directly under <body>; nothing is looked up here.
 */
import {useEffect,useRef,useState,type ReactNode} from "react";
import {createPortal} from "react-dom";
import {Printer,X} from "lucide-react";
import "./lab-print.css";
import "../print/paper-preview.css";

export function LabPaperPreview({title,lang,paper,screen,onPrint,onClose,printDisabled}:{title:string;lang:"en"|"fr";paper:ReactNode;screen:ReactNode;onPrint:()=>void;onClose:()=>void;printDisabled?:boolean}){
 const fr=lang==="fr";
 const [view,setView]=useState<"paper"|"screen">("paper");
 const box=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const back=document.activeElement as HTMLElement|null;
  box.current?.querySelector<HTMLElement>("button")?.focus();
  const key=(e:KeyboardEvent)=>{
   if(e.key==="Escape"){onClose();return;}
   if(e.key!=="Tab"||!box.current)return;
   const f=[...box.current.querySelectorAll<HTMLElement>("button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled)")];
   if(!f.length)return;
   if(e.shiftKey&&document.activeElement===f[0]){e.preventDefault();f[f.length-1].focus();}
   else if(!e.shiftKey&&document.activeElement===f[f.length-1]){e.preventDefault();f[0].focus();}
  };
  addEventListener("keydown",key);
  return()=>{removeEventListener("keydown",key);back?.focus?.();};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 // Over the whole page, outside the drawing's scope, so the drawing's resets do not reach the paper.
 return createPortal(<div className="lab-preview-veil" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div ref={box} className="lab-preview-box" role="dialog" aria-modal="true" aria-label={title} lang={lang}>
   <div className="lab-preview-head">
    <h2>{title}</h2>
    <button type="button" className="lab-preview-btn lab-preview-primary" disabled={printDisabled} onClick={onPrint}><Printer aria-hidden="true"/>{fr?"Imprimer":"Print"}</button>
    <button type="button" className="lab-preview-btn" onClick={onClose}><X aria-hidden="true"/>{fr?"Fermer":"Close"}</button>
   </div>
   <div className="lab-preview-views" role="group" aria-label={fr?"Affichage du document":"Document view"}>
    <button type="button" className="lab-preview-btn" aria-pressed={view==="screen"} onClick={()=>setView("screen")}>{fr?"À l’écran":"On screen"}</button>
    <button type="button" className="lab-preview-btn" aria-pressed={view==="paper"} onClick={()=>setView("paper")}>{fr?"Aperçu avant impression":"Print preview"}</button>
   </div>
   {view==="screen"?<div className="lab-preview-screen">{screen}</div>:<div className="lab-preview-stage paper-stage"><article className="lab-preview-paper paper-sheet mc-lh-paper">{paper}</article></div>}
  </div>
 </div>,document.body);
}
