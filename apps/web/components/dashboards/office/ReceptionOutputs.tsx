"use client";
/** Printed lists, forms and exports of reception (4-reception.html), also used by the gate and the nurse pages. Built only from rows the page has read;
 * nothing is filled in. A sheet says what is on the paper; the one print engine (components/print) lays it out, in French, in English or in both. */
import {useMemo,useState} from "react";
import {Printer} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {showTime} from "../../../lib/facility-profile";
import {PrintPreview} from "../../print/PrintPreview";
import {inBoth,type Cell,type PrintDoc,type Section} from "../../print/print-doc";

type Lang="en"|"fr";
/** The record a print is counted under: a patient (subjectRef), or the printed record's own reference (a ticket, a list of the day, a check-in point). */
export type PrintRecord={documentType:string;subjectRef?:string;documentRef?:string};
/** head and rows are the exported CSV and, without sections, the printed table. An empty head means the rows are label and value lines (card, slip,
 *  registration form); an empty value is then a line to fill in by hand.
 *  sections: printed in place of the table (the queue ticket, the daily report). total: a line under the table. facts: label and value lines under a table
 *  (handover). noteHead and note: a small heading and a paragraph at the end. signs: the drawn signature lines.
 *  number: the "N°" beside the title. period: the day of a list or a report. report: laid out as a report.
 *  record: what the print is recorded as; without it a RECEPTION_SHEET whose reference is the file name. */
export type Sheet={title:string;file:string;head:string[];rows:string[][];sections?:Section[];total?:string;signs?:string[];
 number?:string;period?:string;report?:boolean;facts?:[string,string][];noteHead?:string;note?:string;record?:PrintRecord};
export type Paper="A4"|"A5"|"80mm";
/** "Printed by" on every sheet: the signed-in person's name, given by the reception page on each render. */
let PRINTED_BY:string|null=null;
export const setSheetPrinter=(name:string|null)=>{PRINTED_BY=name;};

const lines=(rows:string[][]):Section=>({type:"facts",rows:rows.map(([k,v]):[string,Cell]=>[k,v||{blank:true}])});
/** One sheet in one language as a paper of the print engine. */
function paperOf(s:Sheet,paper:Paper,at:string):PrintDoc{
 return {kind:paper==="80mm"?"receipt":s.report?"report":s.head.length&&!s.sections?"list":"document",title:s.title,number:s.number,period:s.period,date:s.period?undefined:at,file:s.file,
  sections:[...(s.sections??[s.head.length?{type:"table" as const,columns:s.head,rows:s.rows}:lines(s.rows)]),...(s.total?[{type:"text" as const,text:s.total}]:[]),
   ...(s.facts?[lines(s.facts)]:[]),...(s.note?[{type:"text" as const,title:s.noteHead,text:s.note}]:[])],
  signs:s.signs?.map(label=>({label})),markCopies:true,...(paper==="A5"?{paper}:{})};
}
/** The same sheet made in both languages, as one paper. When the two cannot be joined, the reader's own language is printed. */
export function sheetPaper(make:(lang:Lang)=>Sheet,lang:Lang,paper:Paper,at:string,printedBy=PRINTED_BY):PrintDoc{
 const fr=make("fr"),en=make("en"),both=inBoth(paperOf(en,paper,at),paperOf(fr,paper,at)),r=fr.record;
 return {...(both.bilingual?both:paperOf(lang==="fr"?fr:en,paper,at)),...(printedBy?{printedBy}:{}),
  // Each ticket and each day's list counts its own copies, always under the document's name in both languages.
  record:{kind:r?.documentType??"RECEPTION_SHEET",ref:r?r.documentRef??(r.subjectRef?"patient:"+r.subjectRef:""):fr.file,title:fr.title+" / "+en.title}};
}

/** CSV with every cell quoted and cells separated by ";" as drawn (what a spreadsheet in French opens as columns); a cell that a spreadsheet
 *  would read as a formula is prefixed so it stays text. */
export function csvOf(sheet:Sheet):string{
 const cell=(v:string)=>'"'+(/^[=+\-@\t\r]/.test(v)?"'"+v:v).replace(/"/g,'""')+'"';
 return [...(sheet.head.length?[sheet.head]:[]),...sheet.rows,...(sheet.total?[[sheet.total]]:[]),...(sheet.facts??[]),...(sheet.note?[[sheet.noteHead??"",sheet.note]]:[])].map(r=>r.map(cell).join(";")).join("\r\n");
}
export function downloadCsv(sheet:Sheet){
 const url=URL.createObjectURL(new Blob(["\ufeff"+csvOf(sheet)],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download=sheet.file+".csv";a.click();URL.revokeObjectURL(url);
}

/** The preview of one sheet. The sheet is laid out again only when something on it changed, not at each refresh of the page behind. */
export function SheetDialog({make,lang,paper,onClose}:{make:(lang:Lang)=>Sheet;lang:Lang;paper:Paper;onClose:()=>void}){
 const [at]=useState(()=>showTime(new Date())),key=JSON.stringify(sheetPaper(make,lang,paper,at)),doc=useMemo(()=>JSON.parse(key) as PrintDoc,[key]);
 return <PrintPreview doc={doc} lang={lang} onClose={onClose} onExport={()=>downloadCsv(make(lang))}/>;
}
/** A drawn print button and the preview it opens. */
/** doc: the document kind for the data-reception-print test hook (queue-list, registration-form ...); bare when not given. */
export function SheetButton({label,make,lang,paper="A4",icon:I=Printer,primary,disabled,doc}:{doc?:string;label:string;make:(lang:Lang)=>Sheet;lang:Lang;paper?:Paper;icon?:LucideIcon;primary?:boolean;disabled?:boolean}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className={primary?"button-primary":"button-secondary"} disabled={disabled} onClick={()=>setOpen(true)} data-reception-print={doc??""}><I aria-hidden="true"/><span>{label}</span></button>
  {open&&<SheetDialog make={make} lang={lang} paper={paper} onClose={()=>setOpen(false)}/>}</>;
}
