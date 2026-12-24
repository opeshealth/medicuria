"use client";
/** Preview, print and export of a statistics sheet; used by the figures, dashboard and report screens of this folder. Every print or export is first
 * recorded by the analytics service (lib/analytics/client); without that record nothing leaves the screen. */
import {Download,Eye,Printer,X} from "lucide-react";
import {useEffect,useRef,useState} from "react";
import type {MouseEvent} from "react";
import {createPortal} from "react-dom";
import {Button} from "../dashboards/kit";
import {useFacilityProfile} from "../../lib/facility-profile";
import {outputRecord,sheetCsv,sheetFilename} from "../../lib/analytics/sheet.mjs";
import {call} from "../../lib/analytics/client";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../print/Letterhead";
import {fmtTime,styles,useAn} from "./ui";
import {printWithRelease} from "../print/print-release";

/**
 * What the statistician previews, prints and exports. `rows` is text in the hospital's formats, for the eye; `csvRows` holds the same cells as
 * plain values (2026-12-01, 1234.5) for a spreadsheet or a statistics package. A hidden figure is an empty cell with its state, never zero.
 */
export type Sheet={title:string;period:string;day:string;columns:string[];rows:string[][];csvRows?:string[][];notes:string[];numeric?:number[];
 /** What this sheet is, for the audit trail: recorded before it is printed or saved. */
 record:{subject:"DASHBOARD"}|{subject:"RUN";runId:string}|{subject:"METRIC_VALUES";domain:string;periodStart?:string;periodEnd?:string}};
type Built=Sheet|null;

const W={
 en:{preview:"Preview",print:"Print",exportCsv:"Export CSV",close:"Close",prepared:"Prepared",row:"row",rows:"rows",empty:"Nothing to show for this choice.",previewOf:"Preview:",
  failed:"The figures could not be read. Try again.",refused:"This could not be recorded, so nothing was printed or saved. Try again.",source:"Figures come from Medicuria."},
 fr:{preview:"Aperçu",print:"Imprimer",exportCsv:"Exporter en CSV",close:"Fermer",prepared:"Préparé le",row:"ligne",rows:"lignes",empty:"Rien à afficher pour ce choix.",previewOf:"Aperçu :",
  failed:"Les chiffres n’ont pas pu être lus. Réessayez.",refused:"L’opération n’a pas pu être enregistrée : rien n’a été imprimé ni exporté. Réessayez.",source:"Les chiffres proviennent de Medicuria."},
} as const;

function save(sheet:Sheet,facility:string|null,generated:string){
 const csv=sheetCsv({...sheet,rows:sheet.csvRows??sheet.rows,facility:facility??"",generated});
 const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download=sheetFilename(sheet.title,sheet.day);document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}

/** Writes the print or the export to the audit trail. Nothing is printed or saved unless this answers true. */
async function recorded(sheet:Sheet,kind:"PRINT"|"EXPORT_CSV"):Promise<boolean>{
 try{return (await call("POST","outputs",{body:outputRecord(sheet,kind)})).ok;}catch{return false;}
}
const print=()=>void printWithRelease({documentKind:"STATISTICS_SHEET",documentRef:""});

/**
 * The three actions of every statistics view: Preview, Print and Export. `build` returns the sheet for what is on screen (it may read the server).
 * Print opens the preview and the print window in one click; Export saves the file at once. Nothing here waits for a second person:
 * the figures are the protected ones already on screen. `label` names the thing acted on where the same three buttons repeat in a list.
 */
export function SheetActions({build,disabled,label}:{build:()=>Built|Promise<Built>;disabled?:boolean;label?:string}){
 const {lang}=useAn();
 const w=W[lang];
 const profile=useFacilityProfile();
 const [open,setOpen]=useState<{sheet:Sheet;print:boolean}|null>(null);
 const [busy,setBusy]=useState(false);
 const [failed,setFailed]=useState(false);
 const [refused,setRefused]=useState(false);
 // The button is disabled while the sheet is read, which drops keyboard focus; it is put back when the action ends or the preview closes.
 const trigger=useRef<HTMLElement|null>(null);
 const back=()=>requestAnimationFrame(()=>trigger.current?.focus());
 const stamp=()=>`${w.prepared} ${fmtTime(lang,new Date().toISOString())}`;
 const get=async(e:MouseEvent<HTMLElement>,then:(s:Sheet)=>void|Promise<void>)=>{
  trigger.current=e.currentTarget;
  setBusy(true);setFailed(false);setRefused(false);
  let sheet:Built=null;
  try{sheet=await build();}catch{sheet=null;}
  if(sheet)await then(sheet);else{setFailed(true);back();}
  setBusy(false);
 };
 // Recorded first, then handed over. A refusal leaves nothing printed and nothing saved.
 const exportNow=async(sheet:Sheet)=>{
  setRefused(false);
  if(await recorded(sheet,"EXPORT_CSV"))save(sheet,profile.values.hospitalName,stamp());else setRefused(true);
 };
 const printNow=async(sheet:Sheet,show:()=>void)=>{
  setRefused(false);
  if(await recorded(sheet,"PRINT"))show();else setRefused(true);
 };
 const named=(verb:string)=>label?`${verb}${lang==="fr"?" : ":": "}${label}`:undefined;
 return <span className={styles.sheetActions}>
  <Button icon={Eye} disabled={disabled} busy={busy} aria-label={named(w.preview)} onClick={e=>get(e,sheet=>setOpen({sheet,print:false}))}>{w.preview}</Button>
  <Button icon={Printer} disabled={disabled} busy={busy} aria-label={named(w.print)} onClick={e=>get(e,async sheet=>{await printNow(sheet,()=>setOpen({sheet,print:true}));back();})}>{w.print}</Button>
  <Button icon={Download} disabled={disabled} busy={busy} aria-label={named(w.exportCsv)} onClick={e=>get(e,async sheet=>{await exportNow(sheet);back();})}>{w.exportCsv}</Button>
  {failed&&<span role="alert" className={styles.actionNote}>{w.failed}</span>}
  {refused&&!open&&<span role="alert" className={styles.actionNote}>{w.refused}</span>}
  {open&&<SheetPreview sheet={open.sheet} autoPrint={open.print} generated={stamp()} note={refused?w.refused:undefined}
   onPrint={()=>printNow(open.sheet,print)} onExport={()=>exportNow(open.sheet)} onClose={()=>{setOpen(null);setRefused(false);back();}}/>}
 </span>;
}

function SheetPage({sheet,generated,titleId}:{sheet:Sheet;generated:string;titleId?:string}){
 const {lang,t}=useAn();
 const w=W[lang];
 const head=usePrintLetterhead(lang);
 const numeric=new Set(sheet.numeric??[]);
 return <article className={styles.sheet+" mc-lh-paper"} lang={lang}>
  {/* Universal letterhead (owner's drawing): hospital identity from the settings only. */}
  <PrintWatermark model={head}/>
  <PrintLetterhead model={head} lang={lang}/>
  <PrintTitle title={sheet.title} lang={lang} date={generated} id={titleId} level="h3"/>
  <p className={styles.sheetPeriod}>{sheet.period} · {sheet.rows.length} {sheet.rows.length===1?w.row:w.rows}</p>
  {sheet.rows.length===0?<p>{w.empty}</p>:
  <table className={styles.sheetTable} aria-label={sheet.title}>
   <thead><tr>{sheet.columns.map((c,i)=><th key={i} scope="col" data-num={numeric.has(i)||undefined}>{c}</th>)}</tr></thead>
   <tbody>{sheet.rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j} data-num={numeric.has(j)||undefined}>{c||"—"}</td>)}</tr>)}</tbody>
  </table>}
  <footer className={styles.sheetFoot}>
   {sheet.notes.map(n=><p key={n}>{n}</p>)}
   <p>{w.source} {t("an.suppressedNote")}</p>
  </footer>
  <PrintFooter model={head} lang={lang} printedAt={generated}/>
 </article>;
}

/**
 * The sheet as it will print, in a modal dialog. Beside the dialog sits a plain copy of the same sheet, hidden on screen: printing shows that copy
 * alone (globals.css, data-m28-print), in normal page flow, so a long table runs over as many pages as it needs.
 */
export function SheetPreview({sheet,generated,autoPrint,note,onPrint,onExport,onClose}:{sheet:Sheet;generated:string;autoPrint?:boolean;note?:string;onPrint:()=>void;onExport:()=>void;onClose:()=>void}){
 const {lang}=useAn();
 const w=W[lang];
 const ref=useRef<HTMLDialogElement>(null);
 const [mounted,setMounted]=useState(false);
 useEffect(()=>setMounted(true),[]);
 useEffect(()=>{
  const d=ref.current;
  if(!mounted||!d)return;
  if(!d.open)d.showModal();
  if(!autoPrint)return;
  // One frame so the sheet is laid out before the print window opens. The print was recorded before this preview was opened.
  const id=requestAnimationFrame(print);
  return()=>cancelAnimationFrame(id);
 },[mounted,autoPrint]);
 if(!mounted)return null;
 return createPortal(<>
  <dialog ref={ref} className={styles.preview} aria-labelledby="m28-preview-h" onClose={onClose} onClick={e=>{if(e.target===ref.current)ref.current?.close();}}>
   <div className={styles.previewBar}>
    <h2 id="m28-preview-h">{w.previewOf} {sheet.title}</h2>
    <span className={styles.sheetActions}>
     <Button variant="primary" icon={Printer} onClick={onPrint}>{w.print}</Button>
     <Button icon={Download} onClick={onExport}>{w.exportCsv}</Button>
     <Button variant="quiet" icon={X} onClick={()=>ref.current?.close()}>{w.close}</Button>
    </span>
    {note&&<span role="alert" className={styles.actionNote}>{note}</span>}
   </div>
   <div className={styles.previewBody} tabIndex={0} role="region" aria-labelledby="m28-preview-h">
    <SheetPage sheet={sheet} generated={generated} titleId="m28-sheet-t"/>
   </div>
  </dialog>
  <div data-m28-print aria-hidden="true" className={styles.printCopy}><SheetPage sheet={sheet} generated={generated}/></div>
 </>,document.body);
}
