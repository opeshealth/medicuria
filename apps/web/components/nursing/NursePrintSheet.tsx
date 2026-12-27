"use client";
/**
 * Papers of the nurses, the wards, maternity, the emergency department and theatre. Each page says what is on its paper; the one print engine
 * (components/print) lays it out, shows the preview, prints it and records the print. Values come from the caller's real reads; nothing is invented here.
 */
import {Printer} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {printDocument} from "../print/PrintPreview";
import {inBoth,type Cell,type Column,type PrintDoc,type PrintRecordOf,type Say,type Section} from "../print/print-doc";
import {downloadCsv} from "../dashboards/office/ReceptionOutputs";

type Lang="en"|"fr";
/** A paper of these pages. Without a record of its own it is counted as a nursing sheet of the day, as before. */
export type NursePaper=Omit<PrintDoc,"kind">&{kind?:PrintDoc["kind"]};
export function printNurse(paper:NursePaper,lang:Lang){printDocument({kind:"document",...paper,record:paper.record??{kind:"NURSING_SHEET"}},lang);}
/** One table of a paper. */
export const paperTable=(columns:(Say|Column)[],rows:Cell[][],title?:Say):Section=>({type:"table",title,columns,rows});
/** A list as it stands on the page; it turns to landscape by itself when it is wide. */
export const printNurseList=(title:string,columns:string[],rows:Cell[][],lang:Lang,more:Partial<NursePaper>={})=>
 printNurse({kind:"list",title,sections:[paperTable(columns,rows)],...more},lang);
/** What was printed from the shared preview of the drawings (registers, ward documents) keeps the kind it was counted under. */
export const REGISTER_PRINT:PrintRecordOf={kind:"REGISTER_PRINT"};

/** A register or report of the nurse: the same rows on paper and in the exported file. `file` is the name of that file. */
export type NurseSheet={title:string;file:string;head:string[];rows:string[][];signs?:string[]};
/** Dots stand for a value written by hand: on paper they are a line to write on. */
const cell=(v:string):Cell=>/^…+$/.test(v)?{blank:true}:v;
const sheetDoc=(s:NurseSheet):PrintDoc=>({kind:"list",title:s.title,file:s.file,sections:[paperTable(s.head,s.rows.map(r=>r.map(cell)))],signs:s.signs?.map(label=>({label}))});

/** A print button for a paper made in both languages: the preview offers French, English, or both on one sheet, and marks the second copy. */
export function NursePaperButton({make,documentRef,label,lang,icon:Icon=Printer,primary,disabled,doc,onExport}:{make:(lang:Lang)=>PrintDoc;/** What the copy numbers count by: a patient, or the day's list. */documentRef:string;
 label:string;lang:Lang;icon?:LucideIcon;primary?:boolean;disabled?:boolean;/** Name of the paper for the tests. */doc:string;onExport?:()=>void}){
 const open=()=>{const en=make("en"),fr=make("fr");
  printDocument({...inBoth(en,fr),markCopies:true,record:{kind:"NURSING_SHEET",ref:documentRef,title:fr.title+" / "+en.title}},lang,{onExport});};
 return <button type="button" className={primary?"button-primary":"button-secondary"} disabled={disabled} aria-haspopup="dialog" onClick={open} data-reception-print={doc}><Icon aria-hidden="true"/><span>{label}</span></button>;
}
/** The same button for a sheet of rows, which can be exported from the preview as well. */
export function NurseSheetButton({make,lang,...button}:{make:(lang:Lang)=>NurseSheet;documentRef:string;label:string;lang:Lang;icon?:LucideIcon;primary?:boolean;disabled?:boolean;doc:string}){
 return <NursePaperButton {...button} lang={lang} make={l=>sheetDoc(make(l))} onExport={()=>downloadCsv(make(lang))}/>;
}
