/**
 * How the hospital prints: its choices, read once with the print branding (GET M31/print-branding, field "printing") and used by every paper. This is the one
 * place that knows them. A service that does not send them yet leaves the standard of each, which is the approved drawing (docs/drawings/0-letterhead.html).
 *
 * Kept elsewhere and not asked twice: the logo, the seal, the faint seal behind the page and the address (hospital profile); the footer words
 * (m31.branding.footerEn, footerFr); which billing papers are A5 or on the roll (print_a5_documents, print_receipt_paper_documents).
 */
import {useSyncExternalStore} from "react";
import type {PaperLang,PaperSize,PrintDoc,PrintKind} from "./print-doc.ts";
import type {PrintLang} from "./letterhead-model.ts";
import {CHOICES,type PaperColours} from "./print-colours.ts";

export type PrintSettings={
 paperDocuments:"A4"|"A5";paperReports:"A4"|"A5";paperLists:"A4"|"A5";receiptRoll:"MM80"|"MM58";
 orientationReports:"AUTO"|"PORTRAIT"|"LANDSCAPE";margins:"NARROW"|"NORMAL"|"WIDE";
 letterheadPages:"FIRST"|"EVERY";logo:boolean;languages:"BOTH"|"READER";textSize:"SMALL"|"NORMAL"|"LARGE";tableLines:"ROWS"|"GRID"|"NONE";colour:"COLOUR"|"BLACK";
 pageNumbers:boolean;printedBy:boolean;signatureLines:boolean;checkCode:boolean;
 previewFirst:boolean;copies:number;
}&PaperColours;
/** The key of each choice in the service, and its standard. The register (registers/facility-settings.d/printing.json) and the service name the same ones. */
export const PRINT_KEYS:{[K in keyof PrintSettings]:readonly [key:string,standard:PrintSettings[K],allowed:readonly string[]|"yes/no"|readonly [number,number]]}={
 paperDocuments:["print_paper_documents","A4",["A4","A5"]],
 paperReports:["print_paper_reports","A4",["A4","A5"]],
 paperLists:["print_paper_lists","A4",["A4","A5"]],
 receiptRoll:["print_receipt_roll","MM80",["MM80","MM58"]],
 orientationReports:["print_orientation_reports","AUTO",["AUTO","PORTRAIT","LANDSCAPE"]],
 margins:["print_margins","NORMAL",["NARROW","NORMAL","WIDE"]],
 letterheadPages:["print_letterhead_pages","FIRST",["FIRST","EVERY"]],
 logo:["print_logo",true,"yes/no"],
 languages:["print_languages","BOTH",["BOTH","READER"]],
 textSize:["print_text_size","NORMAL",["SMALL","NORMAL","LARGE"]],
 tableLines:["print_table_lines","ROWS",["ROWS","GRID","NONE"]],
 colour:["print_colour","COLOUR",["COLOUR","BLACK"]],
 pageNumbers:["print_page_numbers",true,"yes/no"],
 printedBy:["print_printed_by",true,"yes/no"],
 signatureLines:["print_signature_lines",true,"yes/no"],
 checkCode:["print_check_code",true,"yes/no"],
 previewFirst:["print_preview_first",true,"yes/no"],
 copies:["print_copies",1,[1,5]],
 // What each colour means on paper, and the shades to pick from: print-colours.ts.
 colourMain:["print_colour_main","NAVY",CHOICES.colourMain],
 colourCritical:["print_colour_critical","RED",CHOICES.colourCritical],
 colourUrgent:["print_colour_urgent","RED",CHOICES.colourUrgent],
 colourAttention:["print_colour_attention","AMBER",CHOICES.colourAttention],
 colourDone:["print_colour_done","GREEN",CHOICES.colourDone],
 colourInfo:["print_colour_info","BLUE",CHOICES.colourInfo],
 colourOff:["print_colour_off","GREY",CHOICES.colourOff],
 colourNegative:["print_colour_negative","RED",CHOICES.colourNegative],
};
/** What the service sent, each value checked: an unknown or missing one is the standard, never an error on a paper. */
export function printSettingsOf(sent:unknown):PrintSettings{
 const v=(sent&&typeof sent==="object"&&!Array.isArray(sent)?sent:{}) as Record<string,unknown>;
 return Object.fromEntries(Object.entries(PRINT_KEYS).map(([name,[key,standard,allowed]])=>{
  const x=v[key];
  if(allowed==="yes/no")return [name,["1","true"].includes(String(x))||!["0","false"].includes(String(x))&&standard];
  if(typeof standard==="number"){const [low,high]=allowed as readonly [number,number];return [name,Number.isInteger(x)&&Number(x)>=low&&Number(x)<=high?x:standard];}
  return [name,(allowed as readonly string[]).includes(x as string)?x:standard];
 })) as PrintSettings;
}
export const STANDARD_PRINTING:PrintSettings=printSettingsOf(null);

let current=STANDARD_PRINTING,known=false;
const listeners=new Set<()=>void>();
/** Keeps what the service sent (print-branding.ts). */
export function takePrintSettings(sent:unknown):void{known=true;const next=printSettingsOf(sent);if(JSON.stringify(next)!==JSON.stringify(current)){current=next;listeners.forEach(f=>f());}}
export const printSettings=():PrintSettings=>current;
/** Has the service been asked? The branding the server puts in a French page carries no printing choices. */
export const printSettingsKnown=():boolean=>known;
export function subscribePrintSettings(f:()=>void){listeners.add(f);return ()=>{listeners.delete(f);};}
export function usePrintSettings():PrintSettings{return useSyncExternalStore(subscribePrintSettings,printSettings,()=>STANDARD_PRINTING);}

/** The paper a kind of print comes out on, when neither the paper itself nor the reader asked for another. */
export function paperFor(kind:PrintKind,s:PrintSettings):PaperSize{
 return kind==="receipt"?(s.receiptRoll==="MM58"?"58mm":"80mm"):kind==="report"?s.paperReports:kind==="list"?s.paperLists:s.paperDocuments;
}
/** The language a paper opens in: both only when all its words are given in both. */
export const languageFor=(doc:PrintDoc,s:PrintSettings,reader:PrintLang):PaperLang=>doc.lang??(doc.bilingual&&s.languages==="BOTH"?"both":reader);
