"use client";
import {useRef,useState} from "react";
import {Printer} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {LetterheadStyles,PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../../print/Letterhead";
import {stampFooter,type PrintRelease} from "../../print/print-release";
import {PrintPreview,workflowText,type PrintLang} from "./ReceptionWorkflows";

/**
 * The reception drawing's printed lists and forms (arrivals register, queue ticket and list, appointment list, registration form, daily report,
 * stock request), built from the rows the page has really read, on the hospital's universal letterhead. Print copies the sheet alone; Export
 * writes the same rows as CSV.
 */
type Lang="en"|"fr";
export type Sheet={title:string;file:string;head:string[];rows:string[][]};
export type Paper="A4"|"A5"|"80mm";

/** CSV with every cell quoted; a cell that a spreadsheet would read as a formula is prefixed so it stays text. */
export function csvOf(sheet:Sheet):string{
 const cell=(v:string)=>'"'+(/^[=+\-@\t\r]/.test(v)?"'"+v:v).replace(/"/g,'""')+'"';
 return [sheet.head,...sheet.rows].map(r=>r.map(cell).join(",")).join("\r\n");
}
export function downloadCsv(sheet:Sheet){
 const url=URL.createObjectURL(new Blob(["\ufeff"+csvOf(sheet)],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download=sheet.file+".csv";a.click();URL.revokeObjectURL(url);
}

/**
 * Prints the sheet alone in its own window, with the copy number and QR of the release PrintPreview records for this print. It records
 * nothing itself: the nursing printSheet also records a NURSING_SHEET release, which counted every reception print twice.
 * When the release service does not answer, the paper still prints and its footer keeps "Not connected".
 */
async function printSheetOnly(node:HTMLElement|null,title:string,release:Promise<PrintRelease|null>){
 if(!node)return;
 const w=window.open("","_blank","width=820,height=900");
 if(!w)return;
 const d=w.document;
 d.title=title;
 const style=d.createElement("style");
 style.textContent="body{margin:0;color:#000;font-family:Inter,system-ui,sans-serif;font-size:10.5pt;line-height:1.45}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:.25em .45em;text-align:left;vertical-align:top}button{display:none}";
 d.head.appendChild(style);
 const copy=d.importNode(node,true) as HTMLElement;
 copy.hidden=false;
 d.body.appendChild(copy);
 const rel=await release;
 if(rel)stampFooter(d,rel);
 w.focus();w.print();
}
/**
 * The preview of one sheet. Language FR + EN prints the French sheet then the English one on the same paper run (one letterhead each).
 * Every print is recorded as a RECEPTION_SHEET with the sheet's file name as its subject.
 */
export function SheetDialog({make,lang:first,paper,onClose}:{make:(lang:Lang)=>Sheet;lang:Lang;paper:Paper;onClose:()=>void}){
 const [lang,setLang]=useState<PrintLang>(first),ref=useRef<HTMLDivElement>(null);
 const langs:Lang[]=lang==="both"?["fr","en"]:[lang];
 const sheets=langs.map(l=>({l,sheet:make(l)}));
 const title=sheets.map(x=>x.sheet.title).join(" / ");
 return <PrintPreview title={title} paper={paper} t={workflowText(first)} onClose={onClose} language={{value:lang,set:setLang}}
  onPrint={release=>void printSheetOnly(ref.current,title,release)} onExport={()=>downloadCsv(sheets[0].sheet)} record={{documentType:"RECEPTION_SHEET",}}>
  <div ref={ref} data-reception-sheet="">{sheets.map(x=><OneSheet key={x.l} sheet={x.sheet} lang={x.l}/>)}</div>
 </PrintPreview>;
}
/** One sheet on the hospital letterhead in one language. */
function OneSheet({sheet,lang}:{sheet:Sheet;lang:Lang}){
 const model=usePrintLetterhead(lang);
 return <><LetterheadStyles/><div className="mc-lh-paper">
   <PrintWatermark model={model}/><PrintLetterhead model={model} lang={lang}/><PrintTitle title={sheet.title} lang={lang}/>
   <table className="list-rows"><caption className="visually-hidden">{sheet.title}</caption><thead><tr>{sheet.head.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{sheet.rows.map((r,i)=><tr key={i}>{r.map((c,k)=><td key={k}>{c}</td>)}</tr>)}</tbody></table>
   <PrintFooter model={model} lang={lang} printedAt={new Date().toISOString()}/>
  </div></>;
}
/** A drawn print button and the preview it opens. */
/** doc: the document kind for the data-reception-print test hook (queue-list, registration-form ...); bare when not given. */
export function SheetButton({label,make,lang,paper="A4",icon:I=Printer,primary,disabled,doc}:{doc?:string;label:string;make:(lang:Lang)=>Sheet;lang:Lang;paper?:Paper;icon?:LucideIcon;primary?:boolean;disabled?:boolean}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className={primary?"button-primary":"button-secondary"} disabled={disabled} onClick={()=>setOpen(true)} data-reception-print={doc??""}><I aria-hidden="true"/><span>{label}</span></button>
  {open&&<div className="rc-sheet-host"><SheetDialog make={make} lang={lang} paper={paper} onClose={()=>setOpen(false)}/></div>}</>;
}
