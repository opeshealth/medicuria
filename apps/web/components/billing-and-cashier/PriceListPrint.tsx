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
import {Printer,X} from "lucide-react";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../print/Letterhead";
import {showTime} from "../../lib/facility-profile";
import {cx} from "./cx/Kit";
import {Dw1} from "../drawn/Dw1";
import {usePrint} from "./cx/Preview";
import {useW} from "./cx/words";
import "./price-list-print.css";

export type PriceLine={key:string;cells:string[]};

export function PriceListPrint({lang,label,title,head,lines}:{lang:"en"|"fr";label:string;title:string;head:string[];lines:PriceLine[]}){
 const w=useW();
 const model=usePrintLetterhead(lang);
 const [openedAt,setOpenedAt]=useState("");
 const [view,setView]=useState<"paper"|"screen">("paper");
 const [printing,setPrinting]=useState(false);
 const pr=usePrint();
 const box=useRef<HTMLDivElement>(null);
 const close=()=>{setOpenedAt("");setView("paper");};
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
  const frame=window.requestAnimationFrame(()=>window.print());
  return()=>{window.cancelAnimationFrame(frame);window.removeEventListener("afterprint",done);delete document.body.dataset.billingPrint;};
 },[printing]);
 // The numbered copy the billing service stores (full letterhead with the tax and authorisation numbers) is shown first; only when the service refuses, the list as read is previewed here.
 const open=async()=>{if(!(await pr.print("print/price-lists",title)))return;setOpenedAt(new Date().toISOString());};
 const date=openedAt?showTime(openedAt):"";
 const table=<table><thead><tr>{head.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
  <tbody>{lines.map(l=><tr key={l.key}>{l.cells.map((cell,i)=><td key={i}>{cell}</td>)}</tr>)}</tbody></table>;
 const paper=(cls:string)=><article className={cls+" mc-lh-paper"}>
  <PrintWatermark model={model}/><PrintLetterhead model={model} lang={lang}/><PrintTitle title={title} lang={lang} date={date}/>
  {table}
  <PrintFooter model={model} lang={lang} printedAt={date}/>
 </article>;
 return <>
  <button type="button" className="button-secondary" disabled={lines.length===0||!!openedAt||pr.busy} onClick={()=>void open()}><Printer aria-hidden="true"/>{label}</button>
  {openedAt&&typeof document!=="undefined"&&createPortal(<Dw1><div id="cx-preview" role="dialog" aria-modal="true" aria-label={w("Print preview")} ref={box} lang={lang}>
   <div className="pv-bar"><b>{title}</b><span className="pv-tag">{w("Price list")}</span>
    <button type="button" className="button-primary" onClick={()=>setPrinting(true)}><Printer aria-hidden="true"/>{w("Print")}</button>
    <button type="button" onClick={close}><X aria-hidden="true"/>{w("Close")}</button></div>
   <div className="pv-stage">
    <div className="mcv-bar" role="group" aria-label={w("Print preview")}>
     <button type="button" aria-pressed={view==="screen"} onClick={()=>setView("screen")}>{w("On screen")}</button>
     <button type="button" aria-pressed={view==="paper"} onClick={()=>setView("paper")}>{w("Print preview")}</button>
    </div>
    {view==="screen"
     ?<div className="mcv"><h1>{title}</h1>{table}</div>
     :paper(cx("pv-paper","pv-A4","cx-receipt","billing-print-sheet"))}
   </div>
  </div></Dw1>,document.body)}
  {pr.node}
  {printing&&typeof document!=="undefined"&&createPortal(<div className="billing-print-root" lang={lang} aria-hidden="true">{paper("billing-print-sheet")}</div>,document.body)}
 </>;
}
