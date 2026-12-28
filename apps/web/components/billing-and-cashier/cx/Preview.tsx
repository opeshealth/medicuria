"use client";
/**
 * The preview of a money paper: receipts, invoices, statements, shift and ledger papers. The billing service makes, numbers and stores the copy; it is
 * shown and printed by the one print preview of the hospital (components/print), which reads that stored copy (stored-copy.ts) and never makes a second
 * version of its words or figures. Printing it records nothing new: the copy was counted when it was made.
 *
 * The paper is the one the service chose for the document (settings print_a5_documents and print_receipt_paper_documents). A stored copy has one language:
 * another one is a fresh stored copy, asked from the service by the owner of the print action (usePrint below); a refusal is said and the copy stays.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {call} from "../../../lib/billing-and-cashier/client";
import {useBilling} from "../ui";
import {showTime} from "../../../lib/facility-profile";
import {printDocumentSrc} from "../../../lib/billing-and-cashier/stored-print.mjs";
import {storedCopyDoc} from "../../../lib/billing-and-cashier/stored-copy";
import type {PrintedDoc} from "../../../lib/billing-and-cashier/printed-doc";
import {PrintPreview} from "../../print/PrintPreview";
import {readPrintBranding} from "../../print/print-branding";
import {publicOrigin,readPublicOrigin} from "../../print/print-release";
import {usePrintSettings} from "../../print/print-settings";
import type {PaperLang,PrintDoc} from "../../print/print-doc";
import {Note} from "./Kit";
import {useW} from "./words";

type Locale="en"|"fr"|"bi";
/** 2026-12-27, written as the hospital writes its dates. */
const dayOf=(iso:string)=>showTime(iso+"T12:00:00Z",{part:"date"});

export function Preview({doc,title,onClose,onLanguage}:{doc:PrintedDoc|null;title:string;onClose:()=>void;onLanguage?:(locale:Locale)=>Promise<string>}){
 const w=useW(),{lang}=useBilling(),settings=usePrintSettings();
 const [read,setRead]=useState<{id:string;paper:PrintDoc|null}|null>(null);
 const id=doc?.documentId?String(doc.documentId):"";
 useEffect(()=>{
  if(!id||!doc){setRead(null);return;}
  let live=true;
  void Promise.all([fetch(printDocumentSrc(id),{credentials:"same-origin",cache:"no-store"}).then(r=>r.ok?r.text():""),readPrintBranding(true),readPublicOrigin()]).then(([html])=>html,()=>"").then(html=>{
   if(live)setRead({id,paper:html?storedCopyDoc(html,{...doc,title},{day:dayOf,origin:publicOrigin()}):null});
  });
  return ()=>{live=false;};
 },[id,doc,title]);
 if(!id)return null;
 // While a copy in another language is read, the one before it stays on the screen.
 if(!read)return <p role="status">{w("Working…")}</p>;
 if(read.id===id&&!read.paper)return <Note tone="urg">{w("The copy is stored, but it could not be read. Print it again from the reports.")}</Note>;
 const ask=onLanguage&&(async(to:PaperLang)=>{const refused=await onLanguage(to==="both"?"bi":to);return refused?w("The billing service refused this")+": "+refused:"";});
 return <PrintPreview doc={read.paper} lang={lang==="fr"?"fr":"en"} onClose={onClose} onLanguage={ask} quiet={!settings.previewFirst}/>;
}

/** Asks the billing service to make and store a numbered copy, then shows it in the print preview. A refusal is returned as its code.
 * Another language in the preview makes a fresh copy of the same document (en, fr, or one copy in both). */
export function usePrint(){
 const {lang}=useBilling();const [doc,setDoc]=useState<{d:PrintedDoc;title:string}|null>(null);const [busy,setBusy]=useState(false);
 const last=useRef<{path:string;title:string;body:Record<string,unknown>}|null>(null);
 const make=useCallback(async(path:string,title:string,body:Record<string,unknown>,locale:string):Promise<string>=>{
  const r=await call<PrintedDoc>("POST",path,{body:{...body,locale}});if(!r.ok)return r.code||"failed";setDoc({d:r.data,title});return "";},[]);
 const print=useCallback(async(path:string,title:string,body:Record<string,unknown>={}):Promise<string>=>{last.current={path,title,body};setBusy(true);
  const err=await make(path,title,body,lang);setBusy(false);return err;},[lang,make]);
 const relang=useCallback(async(loc:Locale):Promise<string>=>{const l=last.current;if(!l)return "failed";setBusy(true);
  const err=await make(l.path,l.title,l.body,loc);setBusy(false);return err;},[make]);
 const close=useCallback(()=>setDoc(null),[]);
 const node=<Preview doc={doc?.d??null} title={doc?.title??""} onClose={close} onLanguage={relang}/>;
 // showing: a copy is on the screen. The owner of several prints (the receipts of one payment for several bills) opens the next one when it is closed.
 return {print,node,busy,showing:!!doc};
}
