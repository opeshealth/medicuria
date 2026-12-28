"use client";
/**
 * For a page that shows one paper: the browser's own print menu (and Ctrl+P) prints that paper from the one print engine, with its page breaks, its marks on
 * every sheet and its page numbers, and never the page around it. The page keeps its own Print button for the preview. Nothing is drawn on the screen.
 */
import {useEffect,useRef} from "react";
import {showTime} from "../../lib/facility-profile";
import {currentPrintRelease,verifyUrlOf} from "./print-release";
import {layOut,PRINT_CSS,stampSheets} from "./print-engine";
import {usePrintSettings} from "./print-settings";
import {useAnyLetterhead} from "./PrintPreview";
import {own} from "./print-text";
import type {PrintDoc} from "./print-doc";

/** `doc`: the paper, or `make`: called when the print starts; null leaves the page as it is (nothing was read yet). */
export function PagePaper({doc,make,lang}:{doc?:PrintDoc;make?:()=>PrintDoc|null;lang:"en"|"fr"}){
 const settings=usePrintSettings(),hospital=useAnyLetterhead(lang),now=useRef({doc,make,lang,settings,hospital});
 useEffect(()=>{now.current={doc,make,lang,settings,hospital};});
 useEffect(()=>{
  let host:HTMLElement|null=null,style:HTMLStyleElement|null=null;
  const clear=()=>{host?.remove();style?.remove();host=style=null;};
  const before=()=>{
   // An open preview puts its own sheets on the paper (PrintPreview.tsx).
   if(host||document.querySelector("[data-print-preview]"))return;
   const x=now.current,paper=x.doc??x.make?.();
   if(!paper)return;
   // Beside the page while it is measured, in its place on the paper.
   host=document.createElement("div");host.dataset.printSheets="";host.style.position="absolute";host.style.left="-20000px";host.style.top="0";
   const shade=host.attachShadow({mode:"open"}),rules=document.createElement("style"),root=document.createElement("div");
   rules.textContent=PRINT_CSS;shade.append(rules,root);document.body.append(host);
   try{
    layOut(document,root,{doc:paper,lang:paper.lang??x.lang,settings:x.settings,hospital:x.hospital,printedAt:showTime(new Date().toISOString(),{zone:true})});
    // Ctrl+P records the print first (print-release.ts); the browser menu cannot be held back, so its paper has no copy number and no code.
    const release=currentPrintRelease();stampSheets(root,release,verifyUrlOf(release),own("scan",x.lang),null);
   }catch(e){console.error("print layout",e);clear();return;}
   style=document.createElement("style");
   style.textContent="@media print{body>*:not([data-print-sheets]){display:none!important}[data-print-sheets]{position:static!important}}"+(root.querySelector(":scope>style:last-of-type")?.textContent??"");
   document.head.append(style);
  };
  window.addEventListener("beforeprint",before);window.addEventListener("afterprint",clear);
  return ()=>{window.removeEventListener("beforeprint",before);window.removeEventListener("afterprint",clear);clear();};
 },[]);
 return null;
}
