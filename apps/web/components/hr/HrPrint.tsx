"use client";
/**
 * Printed HR lists on the universal letterhead (0-letterhead.html, components/print/Letterhead.tsx): the staff register, a roster, the swap list.
 * The sheet is printed alone through the app's hidden print frame (printElement). Every cell is the server's record; nothing is made up.
 */
import {facilityToday} from "../../lib/facility-profile";
import {Printer} from "lucide-react";
import {useEffect,useRef,useState} from "react";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../print/Letterhead";
import {readPrintBranding} from "../print/print-branding";
import {printElement} from "../consultation/print-document";
import type {Failure} from "../../lib/hr/client";
import {ActionError,styles,useHr} from "./ui";

const SHEET_CSS=`.hr-doc{font:11pt/1.45 Inter,system-ui,Arial,sans-serif;color:#17202A}
.hr-doc-table{width:100%;border-collapse:collapse;font-size:10pt;margin:8px 0}
.hr-doc-table th,.hr-doc-table td{padding:5px 6px;border-bottom:1px solid #CBD5E1;text-align:left;vertical-align:top}
.hr-doc-table th{color:#52606D;font-weight:600}
.hr-doc-note{color:#52606D;font-size:9.5pt}`;

export type PrintRows=string[][]|Failure;

export function PrintListButton({title,columns,load,label,number}:{title:string;columns:string[];load:()=>Promise<PrintRows>|PrintRows;label?:string;number?:string}){
 const {t,lang}=useHr();
 // Read with the list when the button is pressed: the paper is made and printed in one go.
 const model=usePrintLetterhead(lang,false);
 const paper=useRef<HTMLElement>(null);
 const [rows,setRows]=useState<string[][]|null>(null);
 const [busy,setBusy]=useState(false);const [failure,setFailure]=useState<Failure|null>(null);
 useEffect(()=>{
  if(rows&&paper.current){printElement(paper.current,title,lang);setRows(null);}
 },[rows,title,lang]);
 async function go(){
  if(busy)return;setBusy(true);setFailure(null);
  const [got]=await Promise.all([load(),readPrintBranding()]);
  setBusy(false);
  if(!Array.isArray(got)){setFailure(got);return;}
  setRows(got);
 }
 const today=facilityToday();
 return <>
  <button type="button" className="button-secondary" disabled={busy} onClick={()=>void go()}><Printer aria-hidden="true"/>{label??t("pr.printList")}</button>
  <ActionError failure={failure}/>
  {rows&&<div hidden className={styles.hint}>
   <article ref={paper} className="mc-lh-paper hr-doc">
    <style>{SHEET_CSS}</style>
    <PrintWatermark model={model}/>
    <PrintLetterhead model={model} lang={lang}/>
    <PrintTitle level="h1" lang={lang} title={title} number={number} date={today}/>
    {rows.length===0?<p className="hr-doc-note">{t("state.empty")}</p>:
     <table className="hr-doc-table"><thead><tr>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead>
      <tbody>{rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>}
    <PrintFooter model={model} lang={lang} printedAt={today}/>
   </article>
  </div>}
 </>;
}
