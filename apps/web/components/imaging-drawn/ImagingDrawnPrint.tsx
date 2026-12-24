"use client";
/**
 * Preview and print of a drawn imaging register or report document: the sheet is previewed on the page on the universal
 * hospital letterhead (M29 profile and M31 branding, nothing invented), then printed through the browser's own print with only
 * the copy under <body> visible — the pattern of the M19 price list. Values are React text; nothing is written as HTML.
 * A document with no rows is not offered: an empty register would look like a finished one.
 */
import {useEffect,useState} from "react";
import {createPortal} from "react-dom";
import {Printer} from "lucide-react";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../print/Letterhead";
import {imagingTime as showTime} from "../../lib/imaging/department-settings";
import {cx,imagingCss as css} from "../drawn-work/DrawnWork";
import type {Lang} from "../drawn-work/DrawnWork";
import "./imaging-drawn-print.css";
import {printWithRelease} from "../print/print-release";

export type PrintLine={key:string;cells:string[]};
export function ImagingPrintDoc({lang,label,title,head,lines,note,startOpen,buttonClass}:{lang:Lang;label:string;title:string;head:string[];lines:PrintLine[];note?:string;startOpen?:boolean;buttonClass?:string}){
 const [preview,setPreview]=useState(startOpen??false),[printedAt,setPrintedAt]=useState("");
 const model=usePrintLetterhead(lang,preview||!!printedAt);
 useEffect(()=>{
  if(!printedAt)return;
  document.body.dataset.imagingPrint="register";
  const done=()=>{delete document.body.dataset.imagingPrint;setPrintedAt("");};
  window.addEventListener("afterprint",done,{once:true});
  const frame=window.requestAnimationFrame(()=>void printWithRelease({documentKind:"IMAGING_REGISTER",documentRef:""}));
  return()=>{window.cancelAnimationFrame(frame);window.removeEventListener("afterprint",done);delete document.body.dataset.imagingPrint;};
 },[printedAt]);
 const sheet=<article className="imaging-print-sheet mc-lh-paper" lang={lang}>
  <PrintWatermark model={model}/><PrintLetterhead model={model} lang={lang}/><PrintTitle title={title} lang={lang} date={printedAt?showTime(printedAt,{zone:true}):undefined}/>
  {note&&<p>{note}</p>}
  <table><thead><tr>{head.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
   <tbody>{lines.map(l=><tr key={l.key}>{l.cells.map((c,i)=><td key={i}>{c}</td>)}</tr>)}</tbody></table>
  <PrintFooter model={model} lang={lang} printedAt={printedAt?showTime(printedAt,{zone:true}):null}/>
 </article>;
 return <>
  <button type="button" className={buttonClass??cx("button-secondary",css.btn)} disabled={lines.length===0} aria-expanded={preview} onClick={()=>setPreview(p=>!p)}><Printer aria-hidden="true"/>{label}</button>
  {preview&&<div className={css.card}>{sheet}
   <button type="button" className={cx("button-primary",css.btn)} disabled={!!printedAt} onClick={()=>setPrintedAt(new Date().toISOString())}><Printer aria-hidden="true"/>{lang==="fr"?"Imprimer":"Print"}</button>
  </div>}
  {printedAt&&typeof document!=="undefined"&&createPortal(<div className="imaging-print-root" lang={lang} aria-hidden="true">{sheet}</div>,document.body)}
 </>;
}
