"use client";
/**
 * The drawn print preview (drawing: preview()/drawPreview(), "#cx-preview"): a bar with the document name, its code, Paper and Language,
 * Print and Close, over the paper. The paper shows the copy the billing service stored and numbered (never a second rendering), so what is
 * previewed is what is printed and later verified. Escape closes it; focus moves into it.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {call} from "../../../lib/billing-and-cashier/client";
import {useBilling} from "../ui";
import {Download,Printer,X} from "lucide-react";
import {printDocumentSrc} from "../../../lib/billing-and-cashier/stored-print.mjs";
import type {PrintedDoc} from "../PrintPreview";
import {c,cx} from "./Kit";
import {useW} from "./words";

const PAPERS=["A4","A5","80mm"] as const;
export function Preview({doc,title,paper:p0="A4",onClose}:{doc:PrintedDoc|null;title:string;paper?:typeof PAPERS[number];onClose:()=>void}){
 const w=useW();const frame=useRef<HTMLIFrameElement>(null);const box=useRef<HTMLDivElement>(null);
 const [paper,setPaper]=useState<typeof PAPERS[number]>(p0);
 useEffect(()=>{if(!doc)return;box.current?.querySelector("button")?.focus();const k=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose();};window.addEventListener("keydown",k);return()=>window.removeEventListener("keydown",k);},[doc,onClose]);
 if(!doc?.documentId)return null;
 const lang=(doc.locale??"").toUpperCase();
 return <div className={c["cx-preview"]} role="dialog" aria-modal="true" aria-label={w("Print preview")} ref={box}>
  <div className={c["pv-bar"]}><b>{title}</b><span className={c["pv-tag"]}>{doc.docCode?doc.docCode+" · "+w("in platform"):w("in platform")}</span>
   <label>{w("Paper")}<select value={paper} onChange={e=>setPaper(e.target.value as typeof PAPERS[number])}>{PAPERS.map(x=><option key={x}>{x}</option>)}</select></label>
   <label>{w("Language")}<select value={lang||"FR + EN"} disabled aria-describedby="cxpv-lang"><option>{lang||"FR + EN"}</option></select><span id="cxpv-lang" className={c.sr}>{w("The language was chosen when the copy was made; print again in the other language from the page.")}</span></label>
   <button type="button" className="button-primary" onClick={()=>frame.current?.contentWindow?.print()}><Printer aria-hidden="true"/>{w("Print")}</button>
   <button type="button" disabled aria-describedby="cxpv-xls"><Download aria-hidden="true"/>Excel<span id="cxpv-xls" className={c.sr}>{w("Not available yet: the billing service does not export its printed copies as a spreadsheet.")}</span></button>
   <button type="button" onClick={onClose}><X aria-hidden="true"/>{w("Close")}</button></div>
  <div className={c["pv-stage"]}><article className={cx("pv-paper","pv-"+paper,"cx-receipt")}>
   {doc.duplicate&&<div className={c["pv-mark"]} aria-hidden="true">DUPLICATA · DUPLICATE</div>}
   <iframe ref={frame} key={String(doc.documentId)} title={title} sandbox="allow-same-origin allow-modals" src={printDocumentSrc(String(doc.documentId))} className={c["pv-frame"]}/>
  </article></div>
 </div>;
}

/** Asks the billing service to make and store a numbered copy, then shows it in the drawn preview. A refusal is returned as its code. */
export function usePrint(){
 const {lang}=useBilling();const [doc,setDoc]=useState<{d:PrintedDoc;title:string}|null>(null);const [busy,setBusy]=useState(false);
 const print=useCallback(async(path:string,title:string,body:Record<string,unknown>={}):Promise<string>=>{setBusy(true);
  const r=await call<PrintedDoc>("POST",path,{body:{...body,locale:lang}});setBusy(false);if(!r.ok)return r.code||"failed";setDoc({d:r.data,title});return "";},[lang]);
 const node=<Preview doc={doc?.d??null} title={doc?.title??""} onClose={()=>setDoc(null)}/>;
 return {print,node,busy};
}
