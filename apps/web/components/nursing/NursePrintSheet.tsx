"use client";
/**
 * A nurse sheet printed on the universal letterhead (owner's drawing 0-letterhead.html): watermark, letterhead, title, the sheet's own rows,
 * footer. The sheet is kept out of the screen; "print" copies it, with the letterhead styles that travel inside it, into a window of its own,
 * so the page and the shell never print with it. Rows come from the caller's real reads; nothing is invented here.
 */
import {useRef,useState,type ReactNode} from "react";
import {LetterheadStyles,PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../print/Letterhead";
import {PrintPreview,workflowText} from "../dashboards/office/ReceptionWorkflows";
import {printFrameWithRelease} from "../print/print-release";
import {openPrintFrame} from "../print/print-frame";
import {showTime} from "../../lib/facility-profile";
import {SheetButton,type Paper,type Sheet} from "../dashboards/office/ReceptionOutputs";
import type {LucideIcon} from "lucide-react";

type Lang="en"|"fr";

/** Copies one printable node into a frame of its own and prints it. */
export function printSheet(node:HTMLElement|null,title:string){
 if(!node)return;
 const frame=openPrintFrame(title,document.documentElement.lang.startsWith("fr")?"fr":"en");
 if(!frame)return;
 const {win:w,doc:d}=frame;
 const style=d.createElement("style");
 style.textContent="body{margin:0;color:#000;font-family:Inter,system-ui,sans-serif;font-size:10.5pt;line-height:1.45}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:.25em .45em;text-align:left;vertical-align:top}button{display:none}";
 d.head.appendChild(style);
 const copy=d.importNode(node,true) as HTMLElement;
 copy.hidden=false;
 d.body.appendChild(copy);
 void printFrameWithRelease(w,{documentKind:"NURSING_SHEET",documentRef:"",documentTitle:title});
}

/**
 * sheet(title, rows): place once in the page; print(title): opens the drawn preview (17 Dec 2026): "Print preview" (the paper on the letterhead,
 * unchanged) first, then "On screen" (the same rows to read, no letterhead). Print there copies the paper alone into a window of its own.
 * Nothing is stored or issued here.
 */
export function useNurseSheet(lang:Lang){
 const ref=useRef<HTMLDivElement>(null);
 const [open,setOpen]=useState<string|null>(null);
 const model=usePrintLetterhead(lang,open!==null);
 const sheet=(title:string,children:ReactNode)=>open===null?null:<PrintPreview title={open||title} paper="A4" t={workflowText(lang)} onClose={()=>setOpen(null)} onPrint={()=>printSheet(ref.current,open||title)}>
  <div ref={ref} data-nurse-sheet=""><LetterheadStyles/>
   <div className="mc-lh-paper">
    <PrintWatermark model={model}/>
    <PrintLetterhead model={model} lang={lang}/>
    <PrintTitle title={title} lang={lang}/>
    {children}
    <PrintFooter model={model} lang={lang} printedAt={showTime(new Date().toISOString(),{zone:true})}/>
   </div>
  </div>
 </PrintPreview>;
 return {sheet,print:(title:string)=>setOpen(title)};
}

/**
 * A drawn nurse document (3-nurse.html, doc()): the button and the preview it opens, with Paper, Language (FR + EN on one sheet), Print and Export.
 * The sheet, its signature lines, copy number and code are Reception's finished printing; only the record kept of the print is the nurse's.
 * documentRef: what the copy numbers count by (a patient, or the day's list).
 */
export function NurseSheetButton({make,documentRef,...button}:{make:(lang:Lang)=>Sheet;documentRef:string;label:string;lang:Lang;paper?:Paper;icon?:LucideIcon;primary?:boolean;disabled?:boolean;doc:string}){
 return <SheetButton {...button} make={l=>({...make(l),record:{documentType:"NURSING_SHEET",documentRef}})}/>;
}
