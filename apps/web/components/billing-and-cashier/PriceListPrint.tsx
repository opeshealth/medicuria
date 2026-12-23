"use client";
/**
 * "Print list" of the owner's cashier drawing (Price list page). It opens the drawn document preview of the price list: the numbered copy the
 * billing service stores (print/price-lists, the same document as Reports), or, when the service refuses it, the whole list as read, on the
 * universal letterhead and footer (owner's drawing 0-letterhead.html, filled from the facility settings), with the drawn two views:
 * "Print preview" (the paper, first) and "On screen" (the same list read in the app, letterhead and footer dropped; drawing mc-inapp).
 * Print uses the browser's own print: while printing, the page holds only the copy rendered directly under <body>. Values are React text;
 * nothing is written as HTML.
 */
import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {Download,Printer,X} from "lucide-react";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../print/Letterhead";
import {showTime} from "../../lib/facility-profile";
import {csvOf,separatorFor} from "../../lib/list-output";
import {cx} from "./cx/Kit";
import {Dw1} from "../drawn/Dw1";
import {usePrint} from "./cx/Preview";
import {useW} from "./cx/words";
import "./price-list-print.css";
import {printWithRelease} from "../print/print-release";

const PAPERS=["A4","A5","80mm"] as const;
type Paper=(typeof PAPERS)[number];

export type PriceLine={key:string;cells:string[]};

export function PriceListPrint({lang,label,title,head,load,empty}:{lang:"en"|"fr";label:string;title:string;head:string[];/** Every line of the list, read when it is needed; null when it could not be read to its end. */load:()=>Promise<PriceLine[]|null>;empty:boolean}){
 const w=useW();
 const [openedAt,setOpenedAt]=useState("");const [lines,setLines]=useState<PriceLine[]>([]);const [reading,setReading]=useState(false);const [cut,setCut]=useState(false);
 const [view,setView]=useState<"paper"|"screen">("paper");
 const [printing,setPrinting]=useState(false);
 // Drawn preview bar (drawing drawPreview()): Paper, Language and Excel. Paper sizes as drawn; the language sets the letterhead, title and footer.
 const [paper,setPaper]=useState<Paper>("A4");
 const [docLang,setDocLang]=useState<"en"|"fr">(lang);
 const model=usePrintLetterhead(docLang,!!openedAt);
 const pr=usePrint();
 const box=useRef<HTMLDivElement>(null);
 const close=()=>{setOpenedAt("");setView("paper");setPaper("A4");setDocLang(lang);};
 // Excel: the list as read, as a CSV file Excel opens (UTF-8 with BOM, quoted cells). Nothing is sent anywhere.
 const excel=(rows:PriceLine[]=lines)=>{
  const url=URL.createObjectURL(new Blob([csvOf(head,rows.map(l=>l.cells),separatorFor(docLang))],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=title.replace(/[^\p{L}\p{N}]+/gu,"-")+".csv";a.click();URL.revokeObjectURL(url);
 };
 useEffect(()=>{
  if(!openedAt)return;
  box.current?.querySelector("button")?.focus();
  const k=(e:KeyboardEvent)=>{if(e.key==="Escape")close();};
  window.addEventListener("keydown",k);
  return()=>window.removeEventListener("keydown",k);
 },[openedAt]);
 useEffect(()=>{
  if(!printing)return;
  document.body.dataset.billingPrint="price-list";
  const done=()=>{delete document.body.dataset.billingPrint;setPrinting(false);};
  window.addEventListener("afterprint",done,{once:true});
  const frame=window.requestAnimationFrame(()=>void printWithRelease({documentKind:"PRICE_LIST",documentRef:""}));
  return()=>{window.cancelAnimationFrame(frame);window.removeEventListener("afterprint",done);delete document.body.dataset.billingPrint;};
 },[printing]);
 // The numbered copy the billing service stores (full letterhead with the tax and authorisation numbers) is shown first; only when the service refuses, the list as read is previewed here.
 const open=async()=>{setCut(false);if(!(await pr.print("print/price-lists",title)))return;
  setReading(true);const all=await load().catch(()=>null);setReading(false);
  // A list that stopped part-way is not printed as if it were the whole price list.
  if(!all){setCut(true);return;}setLines(all);setOpenedAt(new Date().toISOString());};
 /** The same list straight to a file: the numbered copy the billing service keeps has no Excel button. */
 const exportAll=async()=>{setCut(false);setReading(true);const all=await load().catch(()=>null);setReading(false);if(!all){setCut(true);return;}excel(all);};
 const date=openedAt?showTime(openedAt,{zone:true}):"";
 const table=<table><thead><tr>{head.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
  <tbody>{lines.map(l=><tr key={l.key}>{l.cells.map((cell,i)=><td key={i}>{cell}</td>)}</tr>)}</tbody></table>;
 const sheet=(cls:string)=><article className={cls+" mc-lh-paper"}>
  <PrintWatermark model={model}/><PrintLetterhead model={model} lang={docLang}/><PrintTitle title={title} lang={docLang} date={date}/>
  {table}
  <PrintFooter model={model} lang={docLang} printedAt={date}/>
 </article>;
 return <>
  <button type="button" className="button-secondary" disabled={empty||reading||!!openedAt||pr.busy} onClick={()=>void open()}><Printer aria-hidden="true"/>{label}</button>
  <button type="button" className="button-secondary" disabled={empty||reading||!!openedAt||pr.busy} onClick={()=>void exportAll()}><Download aria-hidden="true"/>{lang==="fr"?"Exporter":"Export"}</button>
  {cut&&<span role="alert">{w("The whole price list could not be read. Try again.")}</span>}
  {openedAt&&typeof document!=="undefined"&&createPortal(<Dw1><div id="cx-preview" role="dialog" aria-modal="true" aria-label={w("Print preview")} ref={box} lang={docLang}>
   <div className="pv-bar"><b>{title}</b><span className="pv-tag">{w("Price list")} · {w("in platform")}</span>
    <label>{w("Paper")}<select value={paper} onChange={e=>setPaper(e.target.value as Paper)}>{PAPERS.map(x=><option key={x} value={x}>{x}</option>)}</select></label>
    <label>{w("Language")}<select value={docLang} onChange={e=>setDocLang(e.target.value==="fr"?"fr":"en")}><option value="fr">FR</option><option value="en">EN</option></select></label>
    <button type="button" className="button-primary" onClick={()=>setPrinting(true)}><Printer aria-hidden="true"/>{w("Print")}</button>
    <button type="button" onClick={()=>excel()}><Download aria-hidden="true"/>Excel</button>
    <button type="button" onClick={close}><X aria-hidden="true"/>{w("Close")}</button></div>
   <div className="pv-stage">
    <div className="mcv-bar" role="group" aria-label={w("Print preview")}>
     <button type="button" aria-pressed={view==="screen"} onClick={()=>setView("screen")}>{w("On screen")}</button>
     <button type="button" aria-pressed={view==="paper"} onClick={()=>setView("paper")}>{w("Print preview")}</button>
    </div>
    {view==="screen"
     ?<div className="mcv"><h1>{title}</h1>{table}</div>
     :sheet(cx("pv-paper","pv-"+paper,"cx-receipt","billing-print-sheet"))}
   </div>
  </div></Dw1>,document.body)}
  {pr.node}
  {printing&&typeof document!=="undefined"&&createPortal(<div className="billing-print-root" data-paper={paper} lang={docLang} aria-hidden="true">{sheet("billing-print-sheet")}</div>,document.body)}
 </>;
}
