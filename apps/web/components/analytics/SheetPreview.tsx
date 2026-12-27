"use client";
/** Print (preview first) and export of a statistics sheet; used by the figures, dashboard and report screens of this folder. Every print or export is first
 * recorded by the analytics service (lib/analytics/client); without that record nothing leaves the screen. */
import {Download,Printer} from "lucide-react";
import {useRef,useState} from "react";
import type {MouseEvent} from "react";
import {Button} from "../dashboards/kit";
import {useFacilityProfile} from "../../lib/facility-profile";
import {outputRecord,sheetCsv,sheetFilename} from "../../lib/analytics/sheet.mjs";
import {call} from "../../lib/analytics/client";
import {printDocument} from "../print/PrintPreview";
import type {PrintDoc} from "../print/print-doc";
import {fmtTime,styles,useAn} from "./ui";

/**
 * What the statistician previews, prints and exports. `rows` is text in the hospital's formats, for the eye; `csvRows` holds the same cells as
 * plain values (2026-12-01, 1234.5) for a spreadsheet or a statistics package. A hidden figure is an empty cell with its state, never zero.
 */
export type Sheet={title:string;period:string;day:string;columns:string[];rows:string[][];csvRows?:string[][];notes:string[];numeric?:number[];
 /** What this sheet is, for the audit trail: recorded before it is printed or saved. */
 record:{subject:"DASHBOARD"}|{subject:"RUN";runId:string}|{subject:"METRIC_VALUES";domain:string;periodStart?:string;periodEnd?:string}};
type Built=Sheet|null;

const W={
 en:{print:"Preview and print",exportCsv:"Export CSV",prepared:"Prepared",row:"row",rows:"rows",empty:"Nothing to show for this choice.",
  failed:"The figures could not be read. Try again.",refused:"This could not be recorded, so nothing was printed or saved. Try again.",source:"Figures come from Medicuria."},
 fr:{print:"Aperçu et impression",exportCsv:"Exporter en CSV",prepared:"Préparé le",row:"ligne",rows:"lignes",empty:"Rien à afficher pour ce choix.",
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
/** The sheet on paper: the period, the figures, what they leave out and where they come from. */
export function sheetPaper(sheet:Sheet,w:(typeof W)["en"|"fr"],suppressed:string):PrintDoc{
 const numeric=new Set(sheet.numeric??[]);
 return {kind:"report",title:sheet.title,period:sheet.period+" · "+sheet.rows.length+" "+(sheet.rows.length===1?w.row:w.rows),
  sections:[{type:"table",columns:sheet.columns.map((label,i)=>numeric.has(i)?{label,align:"right" as const}:label),rows:sheet.rows.map(r=>r.map(x=>x||null)),empty:w.empty},
   {type:"notes",items:[...sheet.notes,w.source+" "+suppressed]}],record:{kind:"STATISTICS_SHEET",title:sheet.title}};
}

/**
 * The two actions of every statistics view: Print, which opens the one print preview, and Export, which saves the file at once. `build` returns the sheet
 * for what is on screen (it may read the server). Nothing here waits for a second person: the figures are the protected ones already on screen. `label`
 * names the thing acted on where the same buttons repeat in a list.
 */
export function SheetActions({build,disabled,label}:{build:()=>Built|Promise<Built>;disabled?:boolean;label?:string}){
 const {lang,t}=useAn();
 const w=W[lang];
 const profile=useFacilityProfile();
 const [busy,setBusy]=useState(false);
 const [failed,setFailed]=useState(false);
 const [refused,setRefused]=useState(false);
 // The button is disabled while the sheet is read, which drops keyboard focus; it is put back when the action ends.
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
 const print=(sheet:Sheet)=>printDocument(sheetPaper(sheet,w,t("an.suppressedNote")),lang,{beforePrint:async()=>await recorded(sheet,"PRINT")?null:w.refused,onExport:()=>void exportNow(sheet)});
 const named=(verb:string)=>label?`${verb}${lang==="fr"?" : ":": "}${label}`:undefined;
 return <span className={styles.sheetActions}>
  <Button icon={Printer} disabled={disabled} busy={busy} aria-haspopup="dialog" aria-label={named(w.print)} onClick={e=>get(e,print)}>{w.print}</Button>
  <Button icon={Download} disabled={disabled} busy={busy} aria-label={named(w.exportCsv)} onClick={e=>get(e,async sheet=>{await exportNow(sheet);back();})}>{w.exportCsv}</Button>
  {failed&&<span role="alert" className={styles.actionNote}>{w.failed}</span>}
  {refused&&<span role="alert" className={styles.actionNote}>{w.refused}</span>}
 </span>;
}
