"use client";
/**
 * "Print list" of the owner's cashier drawing (Price list page). It prints the whole price list as read, on the universal letterhead and
 * footer (owner's drawing 0-letterhead.html, filled from the facility settings), through the browser's own print: while printing, the page
 * holds only the copy rendered directly under <body>. Values are React text; nothing is written as HTML.
 */
import {useEffect,useState} from "react";
import {createPortal} from "react-dom";
import {Printer} from "lucide-react";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../print/Letterhead";
import {showTime} from "../../lib/facility-profile";
import "./price-list-print.css";

export type PriceLine={key:string;cells:string[]};

export function PriceListPrint({lang,label,title,head,lines}:{lang:"en"|"fr";label:string;title:string;head:string[];lines:PriceLine[]}){
 const model=usePrintLetterhead(lang);
 const [printedAt,setPrintedAt]=useState("");
 useEffect(()=>{
  if(!printedAt)return;
  document.body.dataset.billingPrint="price-list";
  const done=()=>{delete document.body.dataset.billingPrint;setPrintedAt("");};
  window.addEventListener("afterprint",done,{once:true});
  const frame=window.requestAnimationFrame(()=>window.print());
  return()=>{window.cancelAnimationFrame(frame);window.removeEventListener("afterprint",done);delete document.body.dataset.billingPrint;};
 },[printedAt]);
 return <>
  <button type="button" className="button-secondary" disabled={lines.length===0||!!printedAt} onClick={()=>setPrintedAt(new Date().toISOString())}><Printer aria-hidden="true"/>{label}</button>
  {printedAt&&typeof document!=="undefined"&&createPortal(<div className="billing-print-root" lang={lang} aria-hidden="true">
   <article className="billing-print-sheet mc-lh-paper">
    <PrintWatermark model={model}/><PrintLetterhead model={model} lang={lang}/><PrintTitle title={title} lang={lang} date={showTime(printedAt)}/>
    <table><thead><tr>{head.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
     <tbody>{lines.map(l=><tr key={l.key}>{l.cells.map((c,i)=><td key={i}>{c}</td>)}</tr>)}</tbody></table>
    <PrintFooter model={model} lang={lang} printedAt={showTime(printedAt)}/>
   </article>
  </div>,document.body)}
 </>;
}
