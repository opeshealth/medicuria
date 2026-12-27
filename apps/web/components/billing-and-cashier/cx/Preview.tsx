"use client";
/**
 * The drawn print preview (drawing: preview()/drawPreview(), "#cx-preview"): a bar with the document name, its code, Paper and Language,
 * Print and Close, over the paper. The paper shows the copy the billing service stored and numbered (never a second rendering), so what is
 * previewed is what is printed and later verified. Escape closes it; focus moves into it.
 *
 * Paper sizes are the drawn three (A4, A5, 80mm), plus A4 landscape for the wide ledger and statement documents only. The preview opens on
 * the paper the service chose for the document; another choice changes the page size the browser prints on, never the stored copy. The language
 * choice is the drawn one (French and English on one copy, French, or English): choosing another language asks the owner of the
 * print action (usePrint below) to make a fresh stored copy in that language, because a stored copy's language is fixed at
 * generation; a refusal (for example no approved template in that language) is shown and the current copy stays. Previews opened
 * without such an owner keep the selector disabled and say why. The page count is the server copy's own approximate count.
 * Excel stays disabled: the billing service has a ledger export route, but this preview holds no currency or period to export by
 * and its print route has no spreadsheet export, so an enabled button could only export some other document.
 *
 * Two views of the same stored copy (drawing mc-inapp, 17 Dec 2026): "Print preview" first — the stored paper, unchanged, in the
 * frame — and "On screen", the same copy read in the app (letterhead, marks, signature blocks and footer dropped by on-screen.ts).
 * The frame stays mounted (hidden) in the On screen view so Print prints the paper either way.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {call} from "../../../lib/billing-and-cashier/client";
import {useBilling} from "../ui";
import {Download,Printer,X} from "lucide-react";
import {printDocumentSrc} from "../../../lib/billing-and-cashier/stored-print.mjs";
import {useOnScreenCopy} from "../../../lib/billing-and-cashier/on-screen";
import {applyPaper,copyPaper,printCopy} from "../../../lib/billing-and-cashier/print-paper";
import type {CopyPaper as Paper} from "../../../lib/billing-and-cashier/print-paper";
import type {PrintedDoc} from "../../../lib/billing-and-cashier/printed-doc";
import {cx} from "./Kit";
import {useW} from "./words";
import {InertHtml} from "../../print/InertHtml";
import "../../print/paper-preview.css";

const PAPERS:readonly Paper[]=["A4","A5","80mm"];
type PrintLang="en"|"fr"|"bi";
export function Preview({doc,title,paper:p0="A4",onClose,onLanguage}:{doc:PrintedDoc|null;title:string;paper?:Paper;onClose:()=>void;onLanguage?:(loc:PrintLang)=>Promise<string>}){
 const w=useW();const frame=useRef<HTMLIFrameElement>(null);const box=useRef<HTMLDivElement>(null);
 const [paper,setPaper]=useState<Paper>(p0);const [picked,setPicked]=useState(false);
 const [langErr,setLangErr]=useState("");
 const [langBusy,setLangBusy]=useState(false);
 const [view,setView]=useState<"paper"|"screen">("paper");
 const onScreen=useOnScreenCopy(doc?.documentId?String(doc.documentId):undefined,view==="screen");
 useEffect(()=>{if(!doc)return;box.current?.querySelector("button")?.focus();const k=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose();};window.addEventListener("keydown",k);return()=>window.removeEventListener("keydown",k);},[doc,onClose]);
 // A new stored copy always opens as Print preview (the drawn first view); the On screen copy is read from that copy only.
 useEffect(()=>{setView("paper");setPaper(copyPaper(doc?.paper,p0));setPicked(false);},[doc?.documentId,doc?.paper,p0]);
 // The stored copy carries its own page size; it is replaced only when another paper is chosen here.
 useEffect(()=>{if(picked)applyPaper(frame.current,paper);},[paper,picked]);
 if(!doc?.documentId)return null;
 const lang:PrintLang=doc.locale==="bi"?"bi":doc.locale==="fr"?"fr":"en";
 // The stored copy's approximate page count, when the service returned one (PrintedDoc carries the rest of the copy's facts).
 const pages=(doc as PrintedDoc&{pages?:number}).pages;
 const papers:readonly Paper[]=copyPaper(doc.paper,p0)==="A4 landscape"?["A4 landscape",...PAPERS]:PAPERS;
 const chooseLang=async(next:PrintLang)=>{
  if(!onLanguage||next===lang)return;
  setLangBusy(true);setLangErr("");
  const err=await onLanguage(next);
  setLangBusy(false);
  if(err)setLangErr(w("The billing service refused this")+": "+err);
 };
 return <div id="cx-preview" role="dialog" aria-modal="true" aria-label={w("Print preview")} ref={box}>
  <div className="pv-bar"><b>{title}</b><span className="pv-tag">{doc.docCode?doc.docCode+" · "+w("in platform"):w("in platform")}</span>
   {pages!=null&&<span className="pv-tag">{w("Page")} 1 / {pages}</span>}
   <label>{w("Paper")}<select value={paper} onChange={e=>{setPicked(true);setPaper(e.target.value as Paper);}}>{papers.map(x=><option key={x} value={x}>{x}</option>)}</select></label>
   <label>{w("Language")}<select value={lang} disabled={!onLanguage||langBusy} aria-describedby={onLanguage?undefined:"cxpv-lang"} onChange={e=>void chooseLang(e.target.value as PrintLang)}><option value="bi">FR + EN</option><option value="fr">FR</option><option value="en">EN</option></select>{!onLanguage&&<span id="cxpv-lang" className="sr">{w("The language was chosen when the copy was made; print again in the other language from the page.")}</span>}</label>
   <button type="button" className="button-primary" onClick={()=>printCopy(frame.current,picked?paper:null)}><Printer aria-hidden="true"/>{w("Print")}</button>
   <button type="button" disabled aria-describedby="cxpv-xls"><Download aria-hidden="true"/>Excel<span id="cxpv-xls" className="sr">{w("Not available yet: the billing service does not export its printed copies as a spreadsheet.")}</span></button>
   <button type="button" onClick={onClose}><X aria-hidden="true"/>{w("Close")}</button></div>
  {langErr&&<p role="alert" className="pv-tag">{langErr}</p>}
  <div className="pv-stage">
    <div className="mcv-bar" role="group">
     <button type="button" aria-pressed={view==="screen"} onClick={()=>setView("screen")}>{w("On screen")}</button>
     <button type="button" aria-pressed={view==="paper"} onClick={()=>setView("paper")}>{w("Print preview")}</button>
    </div>
    {view==="screen"&&(onScreen.failed?<p role="alert" className="pv-tag">{w("The on-screen copy could not be read.")}</p>:onScreen.html==null?<p className="pv-tag" role="status">{w("Working…")}</p>:<InertHtml className="mcv" html={onScreen.html}/>)}
    <article className={cx("pv-paper",paper==="A4 landscape"?"pv-A4":"pv-"+paper,"cx-receipt",view==="screen"&&"pv-hide")}>
   {doc.duplicate&&<div className="pv-mark" aria-hidden="true">DUPLICATA · DUPLICATE</div>}
   <iframe ref={frame} key={String(doc.documentId)} title={title} sandbox="allow-same-origin allow-modals" src={printDocumentSrc(String(doc.documentId))} onLoad={()=>{if(picked)applyPaper(frame.current,paper);}} className="pv-frame"/>
  </article></div>
 </div>;
}

/** Asks the billing service to make and store a numbered copy, then shows it in the drawn preview. A refusal is returned as its code.
 * Changing the preview's language makes a fresh copy of the same document in the chosen language (en, fr, or one bilingual copy). */
export function usePrint(){
 const {lang}=useBilling();const [doc,setDoc]=useState<{d:PrintedDoc;title:string}|null>(null);const [busy,setBusy]=useState(false);
 const last=useRef<{path:string;title:string;body:Record<string,unknown>}|null>(null);
 const make=useCallback(async(path:string,title:string,body:Record<string,unknown>,locale:string):Promise<string>=>{
  const r=await call<PrintedDoc>("POST",path,{body:{...body,locale}});if(!r.ok)return r.code||"failed";setDoc({d:r.data,title});return "";},[]);
 const print=useCallback(async(path:string,title:string,body:Record<string,unknown>={}):Promise<string>=>{last.current={path,title,body};setBusy(true);
  const err=await make(path,title,body,lang);setBusy(false);return err;},[lang,make]);
 const relang=useCallback(async(loc:PrintLang):Promise<string>=>{const l=last.current;if(!l)return "failed";setBusy(true);
  const err=await make(l.path,l.title,l.body,loc);setBusy(false);return err;},[make]);
 const node=<Preview doc={doc?.d??null} title={doc?.title??""} onClose={()=>setDoc(null)} onLanguage={relang}/>;
 return {print,node,busy};
}
