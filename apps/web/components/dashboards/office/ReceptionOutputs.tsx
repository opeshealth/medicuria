"use client";
/** Printed lists, forms and exports of reception (4-reception.html), also used by the nurse pages. Built only from rows the page has read; nothing is
 * filled in. */
import {Fragment,cloneElement,isValidElement,useEffect,useRef,useState,type ReactElement,type ReactNode} from "react";
import {Printer} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {LetterheadStyles,PrintDeskFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../../print/Letterhead";
import {paperOf} from "../../print/letterhead-model";
import {showTime} from "../../../lib/facility-profile";
import {stampFooter,type PrintRelease} from "../../print/print-release";
import {openPrintFrame,printAndReturn} from "../../print/print-frame";
import {PrintPreview,workflowText,type PrintLang,type PrintRecord} from "./ReceptionWorkflows";

/**
 * The reception drawing's printed lists and forms (arrivals register, queue ticket and list, appointment list, registration form, daily report,
 * stock request), built from the rows the page has really read, on the hospital's universal letterhead. Print copies the sheet alone; Export
 * writes the same rows as CSV.
 */
type Lang="en"|"fr";
/** head and rows are always the exported CSV and, without a body, the printed table. body: drawn content printed instead of the table (the queue
 *  ticket). total: a line under the table. signs: the drawn signature lines.
 *  An empty head means the rows are label and value lines (card, slip, registration form). facts: label and value lines under a table (handover).
 *  noteHead and note: a small heading and a paragraph at the end. number: the "N°" beside the title.
 *  record: what the print is recorded as; without it a RECEPTION_SHEET whose reference is the file name. */
export type Sheet={title:string;file:string;head:string[];rows:string[][];body?:ReactNode;total?:string;signs?:string[];
 number?:string;facts?:[string,string][];noteHead?:string;note?:string;record?:PrintRecord};
export type Paper="A4"|"A5"|"80mm";
/** The drawn dotted line of a form value nobody has given: it is completed by hand. */
const BLANK="……………………";
/** "Printed by" on every sheet: the signed-in person's name, given by the reception page on each render. */
let PRINTED_BY:string|null=null;
export const setSheetPrinter=(name:string|null)=>{PRINTED_BY=name;};

/* ---------------- FR + EN on one sheet, as drawn: "French / English" cell by cell ---------------- */
const two=(fr:string,en:string)=>fr===en||!en?fr:fr?fr+" / "+en:en;
/** Joins the same drawn content made in French and in English: texts that differ are written "French / English", everything else once. */
function twoNodes(fr:ReactNode,en:ReactNode):ReactNode{
 if(typeof fr==="string"&&typeof en==="string")return two(fr,en);
 if(Array.isArray(fr)&&Array.isArray(en))return fr.map((x:ReactNode,i)=>twoNodes(x,en[i] as ReactNode));
 if(isValidElement(fr)&&isValidElement(en)){
  const a=fr as ReactElement<{children?:ReactNode}>,kids=a.props.children;
  if(kids===undefined||kids===null)return fr;
  const joined=twoNodes(kids,(en as ReactElement<{children?:ReactNode}>).props.children);
  return cloneElement(a,undefined,...(Array.isArray(joined)?joined:[joined]) as ReactNode[]);
 }
 return fr;
}
export function bilingualSheet(fr:Sheet,en:Sheet):Sheet{
 const pairs=(a:string[][],b:string[][])=>a.map((r,i)=>r.map((c,k)=>two(c,b[i]?.[k]??"")));
 return {...fr,title:fr.title+" · "+en.title,head:fr.head.map((h,i)=>two(h,en.head[i]??"")),rows:pairs(fr.rows,en.rows),
  body:fr.body?twoNodes(fr.body,en.body):undefined,facts:fr.facts?pairs(fr.facts,en.facts??[]) as [string,string][]:undefined,
  total:fr.total?two(fr.total,en.total??""):undefined,noteHead:fr.noteHead?two(fr.noteHead,en.noteHead??""):undefined,note:fr.note?two(fr.note,en.note??""):undefined};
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

/**
 * Prints the sheet alone from a frame of its own (never a pop-up, which a browser may block), with the copy number and QR of the release PrintPreview records for this print. It records
 * nothing itself: the nursing printSheet also records a NURSING_SHEET release, which counted every reception print twice.
 * When the release service does not answer, the paper still prints and its footer keeps a dash for the code.
 * The chosen paper sets the page: A4 or A5 with 10 mm margins, or an 80 mm roll with 3 mm margins, as long as the ticket.
 */
async function printSheetOnly(node:HTMLElement|null,title:string,release:Promise<PrintRelease|null>,paper:Paper,lang:PrintLang){
 if(!node)return;
 const frame=openPrintFrame(title,lang==="en"?"en":"fr");
 if(!frame)return;
 const {win:w,doc:d}=frame;
 const roll=paper==="80mm";
 // The frame has none of the page's styles: the sheet's own rules, with the page's colour tokens as they are on the preview.
 const tokens=getComputedStyle(node),keep=["--navy","--border","--text","--font-ui","--paper-watermark"].map(n=>n+":"+(tokens.getPropertyValue(n).trim()||"currentColor")).join(";");
 const style=d.createElement("style");
 style.textContent=":root{"+keep+"}body{margin:0;color:var(--text);font-family:var(--font-ui),Inter,system-ui,sans-serif;font-size:"+(roll?"11px;width:74mm":"10.5pt")+";line-height:1.45}"
  +"table{border-collapse:collapse;width:100%}th,td{border:0;border-bottom:1px solid var(--border);padding:.25em .45em;text-align:left;vertical-align:top}thead th{border-bottom:2px solid var(--navy)}"
  +"h4{margin:12px 0 4px;color:var(--navy)}.cx-meta{display:grid;grid-template-columns:auto 1fr;gap:2px 12px;margin-bottom:8px}.cx-meta b{text-align:right}"
  +".cx-signs{display:flex;gap:18px;margin:44px 0 8px;flex-wrap:wrap}.cx-signs>div{flex:1;min-width:110px;border-top:1px solid currentColor;text-align:center;font-size:11px;padding-top:4px}"
  +".visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}"
  +".pv-mark{position:absolute;top:42%;left:0;right:0;text-align:center;transform:rotate(-24deg);font-size:34px;font-weight:800;color:var(--paper-watermark);-webkit-print-color-adjust:exact;print-color-adjust:exact}button{display:none}";
 d.head.appendChild(style);
 const copy=d.importNode(node,true) as HTMLElement;
 copy.hidden=false;
 d.body.appendChild(copy);
 const rel=await release;
 if(rel){
  stampFooter(d,rel);
  // From the second copy on, the drawn duplicate mark crosses the sheet.
  if(rel.copyNumber>1){const mark=d.createElement("div");mark.className="pv-mark";mark.textContent="DUPLICATA · DUPLICATE";copy.querySelector(".mc-lh-paper")?.prepend(mark);}
 }
 await Promise.all(Array.from(d.images).map(i=>i.decode().catch(()=>undefined)));
 // After the letterhead's own @page rule, so this one wins. A roll has no page height: the page is as long as the ticket, without page numbers.
 const page=d.createElement("style");
 page.textContent=roll?"@page{size:80mm "+(Math.ceil(copy.getBoundingClientRect().height*25.4/96)+8)+"mm;margin:3mm;@bottom-right{content:none}}":"@page{size:"+paper+";margin:10mm}";
 d.body.appendChild(page);
 printAndReturn(w);
}
/**
 * The preview of one sheet. FR + EN is one sheet with every label "French / English" and the title "FRENCH · ENGLISH", as drawn.
 * A print is recorded under the sheet's own record, or as a RECEPTION_SHEET with the sheet's file name as its reference (so each ticket and
 * each day's list counts its own copies), always under the document's name in both languages.
 */
export function SheetDialog({make,lang:first,paper,onClose}:{make:(lang:Lang)=>Sheet;lang:Lang;paper:Paper;onClose:()=>void}){
 const [lang,setLang]=useState<PrintLang>("both"),ref=useRef<HTMLDivElement>(null);   // the drawn preview opens on FR + EN
 const [size,setSize]=useState<Paper>(paper),[copy,setCopy]=useState<number|null>(null);
 const fr=make("fr"),en=make("en"),sheet=lang==="both"?bilingualSheet(fr,en):lang==="fr"?fr:en;
 const title=(first==="fr"?fr:en).title;
 const record:PrintRecord={title:fr.title+" / "+en.title,...(fr.record??{documentType:"RECEPTION_SHEET",documentRef:fr.file})};
 return <PrintPreview title={title} paper={paper} t={workflowText(first)} onClose={onClose} language={{value:lang,set:setLang}} onPaper={setSize} onCopy={setCopy}
  onPrint={release=>void printSheetOnly(ref.current,title,release,size,lang)} onExport={()=>downloadCsv(sheet)} record={record}>
  <div ref={ref} data-reception-sheet=""><OneSheet sheet={sheet} lang={lang} paper={size} copy={copy}/></div>
 </PrintPreview>;
}
/** The drawn cx-meta(): a label on the left, its value on the right; an empty value is a dotted line to fill in by hand. */
function Meta({rows}:{rows:string[][]}){
 return <div className="cx-meta">{rows.map(([k,v],i)=><Fragment key={i}><span>{k}</span><b>{v||BLANK}</b></Fragment>)}</div>;
}
/** One sheet on the hospital letterhead, in one language or in both (then the letterhead has the French name first, as drawn). */
/** The height in px of one printed page inside its 10 mm margins (96 px to the inch). */
const PAGE_PX={A4:277*96/25.4,A5:190*96/25.4} as const;
function OneSheet({sheet,lang,paper,copy}:{sheet:Sheet;lang:PrintLang;paper:Paper;copy:number|null}){
 const box=useRef<HTMLDivElement>(null),[pages,setPages]=useState(1);
 // How many pages the sheet fills, for the drawn "Page 1 / n" of the preview; the paper itself is numbered by the browser.
 useEffect(()=>{const el=box.current;if(!el||paper==="80mm"||typeof ResizeObserver==="undefined")return;
  const ro=new ResizeObserver(()=>setPages(Math.max(1,Math.ceil(el.scrollHeight/PAGE_PX[paper]))));ro.observe(el);return()=>ro.disconnect();},[paper]);
 const l:Lang=lang==="en"?"en":"fr",size=paperOf(paper),model=usePrintLetterhead(l),now=showTime(new Date());
 const w=(french:string,english:string)=>lang==="both"?two(french,english):lang==="fr"?french:english;
 return <><LetterheadStyles/><div className="mc-lh-paper" ref={box}>
   <PrintWatermark model={model}/><PrintLetterhead model={model} lang={l} paper={size}/><PrintTitle title={sheet.title.toUpperCase()} number={sheet.number} date={now} lang={l} paper={size}/>
   {sheet.body??(!sheet.head.length?<Meta rows={sheet.rows}/>:<table className="cx-items"><caption className="visually-hidden">{sheet.title}</caption><thead><tr>{sheet.head.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{sheet.rows.map((r,i)=><tr key={i}>{r.map((c,k)=><td key={k}>{c}</td>)}</tr>)}{!sheet.rows.length&&<tr><td colSpan={sheet.head.length}>—</td></tr>}</tbody></table>)}
   {sheet.total&&<p><b>{sheet.total}</b></p>}
   {sheet.facts&&<Meta rows={sheet.facts}/>}
   {sheet.noteHead&&<h4>{sheet.noteHead}</h4>}
   {sheet.note&&<p>{sheet.note}</p>}
   {sheet.signs&&sheet.signs.length>0&&<div className="cx-signs">{sheet.signs.map(s=><div key={s}>{s}</div>)}</div>}
   <PrintDeskFooter model={model} paper={size} printedAt={now} printedBy={PRINTED_BY} copyNumber={copy} pages={pages}
    words={{code:w("Code de vérification","Verification code"),printedBy:w("Imprimé par","Printed by"),copy:w("Exemplaire","Copy"),scan:w("Scannez pour vérifier","Scan to verify"),confidential:w("Confidentiel : informations médicales protégées.","Confidential: protected medical information.")}}/>
  </div></>;
}
/** A drawn print button and the preview it opens. */
/** doc: the document kind for the data-reception-print test hook (queue-list, registration-form ...); bare when not given. */
export function SheetButton({label,make,lang,paper="A4",icon:I=Printer,primary,disabled,doc}:{doc?:string;label:string;make:(lang:Lang)=>Sheet;lang:Lang;paper?:Paper;icon?:LucideIcon;primary?:boolean;disabled?:boolean}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className={primary?"button-primary":"button-secondary"} disabled={disabled} onClick={()=>setOpen(true)} data-reception-print={doc??""}><I aria-hidden="true"/><span>{label}</span></button>
  {open&&<div className="rc-sheet-host"><SheetDialog make={make} lang={lang} paper={paper} onClose={()=>setOpen(false)}/></div>}</>;
}
