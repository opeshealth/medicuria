"use client";
/** Prints a document filled from a real record. When the record cannot be read, the page says why instead of printing an empty form. */
import {Languages,Printer} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {OutsideShell} from "../app-shell/ShellControls";
import {useCallback,useEffect,useState} from "react";
import {flushSync} from "react-dom";
import {checkPrintGate} from "../../app/ui/printables/issuance-gate";
import {NO_PRINT_EVIDENCE} from "../../lib/patient-portal/documents";
import {readFacilityProfile,type Profile} from "../../lib/facility-configuration/facility-settings";
import {STRINGS,at,load,present,type BoundCode,type Cell,type Reason} from "../../lib/print-bound/bindings";
import {facilityZone} from "../../lib/facility-profile";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {letterheadModel} from "../print/letterhead-model";
import {usePrintBranding} from "../print/print-branding";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark} from "../print/Letterhead";
import type {DocumentTemplate} from "../../app/documents/DocumentRenderer";
import {PrintMark,PrintText,frenchText} from "../print-marks/PrintMark";
import {DocumentQrCode} from "../print-marks/DocumentQrCode";
import {blockerText} from "./blockers";
import "../../app/documents/document-print.css";
import {printDocument} from "../print/PrintPreview";
import {PagePaper} from "../print/PagePaper";
import {sectionsFrom} from "../print/print-page";
import {proofPaper,proofSections} from "../../app/documents/proof-paper";
type State={k:"loading"}|{k:"ready";records:Record<string,unknown>;readAt:string}|{k:"refused";reason:Reason};
const STAFF_ID=/[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}/gi;
/**
 * One printed document filled from the real record it belongs to. The record is read again here; nothing on the paper comes from the page that opened
 * it.
 */
export function BoundDocument({code,tpl,reference}:{code:BoundCode;tpl:DocumentTemplate;reference:string|null}){
 const [lang,setLang]=useShellLanguage();const t=STRINGS[lang];
 const [state,setState]=useState<State>({k:"loading"});
 const [changed,setChanged]=useState(false);
 const brand=usePrintBranding(),staff=useStaffNames();
 const [profile,setProfile]=useState<Profile|null>(null);
 useEffect(()=>{void readFacilityProfile().then(setProfile);},[]);
 const fetchState=useCallback(async():Promise<State>=>{
  const out=await load(code,reference,async url=>{
   const r=await fetch(url,{credentials:"same-origin",cache:"no-store"});
   return {status:r.status,body:await r.json().catch(()=>({})) as unknown};
  });
  return "reason" in out?{k:"refused",reason:out.reason}:{k:"ready",records:out.records,readAt:new Date().toISOString()};
 },[code,reference]);
 useEffect(()=>{
  let live=true;setState({k:"loading"});setChanged(false);
  void fetchState().then(next=>{if(live)setState(next);});
  return ()=>{live=false;};
 },[fetchState]);
 // A preview left open can be out of date (rescheduled, amended, refused since): read again and print only what is still current.
 async function print(){
  if(state.k!=="ready")return;
  const next=await fetchState();
  const same=next.k==="ready"&&JSON.stringify(next.records)===JSON.stringify(state.records);
  flushSync(()=>{setState(next);setChanged(!same);});
  if(same&&next.k==="ready")printDocument(paper(next),lang);
 }
 const gate=checkPrintGate({kind:"clinical-document",context:"staff",status:"SAMPLE_ONLY"},NO_PRINT_EVIDENCE);
 const title=lang==="fr"?frenchText(tpl.title)??tpl.title:tpl.title;
 const zone=facilityZone()??"UTC",doc=state.k==="ready"?present(code,state.records,lang,zone):null;
 /** A member of staff is written by name; a reference of a record stays, it is what the paper is traced by. */
 const named=(v:string)=>v.replace(STAFF_ID,id=>colleague(staff,id)?.displayName??id);
 const head=letterheadModel(profile,brand,lang);
 /** A missing value is always stated in words; it never looks like an empty answer. */
 const show=(c:Cell|undefined)=>c&&"value" in c?<strong style={{whiteSpace:"pre-wrap"}}>{named(c.value)}</strong>:<em>[{t[c?c.gap:"noSource"]}]</em>;
 /** The same content on the hospital's paper, read again a moment before; a missing value is said in words there too. */
 const paper=(ready:Extract<State,{k:"ready"}>)=>{
  const now=present(code,ready.records,lang,zone),own=(s:string)=>lang==="fr"?frenchText(s)??s:s,said=(c:Cell|undefined)=>c&&"value" in c?named(c.value):"["+t[c?c.gap:"noSource"]+"]";
  return proofPaper({id:tpl.id,title,lang,media:"a4",kind:"preview",status:null,number:reference,warnings:[t.ribbon,t.note],record:{kind:"BOUND_DOCUMENT",ref:reference,title},
   sections:[...proofSections([{title:t.source,fields:[...now.facts.map(([label,c])=>({label,value:said(c)})),{label:t.readAt,value:at(ready.readAt,zone)}]},...tpl.sections.map(s=>({title:own(s.title),fields:s.fields.map(f=>({label:own(f.label),value:said(now.fields[f.id])}))}))]),
    ...now.texts.map(x=>({type:"text" as const,title:named(x.heading),text:x.body})),{type:"notes" as const,title:t.gate,items:gate.blockers.map(b=>blockerText(b,lang))},
    ...sectionsFrom(<DocumentQrCode templateId={code} title={title} reference={reference} mode="preview" locale={lang}/>).sections]});
 };
 return <div className="syn-doc-app" lang={lang}><PagePaper make={()=>state.k==="ready"?paper(state):null} lang={lang}/>
  <nav className="syn-doc-toolbar" aria-label={title}><div><strong>{title}</strong></div>
   <div><OutsideShell><button type="button" onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{t.lang}</button>{" "}</OutsideShell>
    {state.k==="ready"&&<button type="button" onClick={()=>void print()}><Printer aria-hidden="true"/>{t.print}</button>}</div></nav>
  <main className="syn-doc-paper mc-lh-paper print-marked" data-template-id={tpl.id} aria-label={title}>
   <PrintMark id={tpl.id} title={tpl.title} locale={lang} kind="preview" reference={state.k==="ready"?reference:null}/>
   <PrintWatermark model={head}/>
   <div className="syn-doc-sample-ribbon">{t.ribbon}</div>
   {/* Universal letterhead (owner's drawing): hospital identity from the M29 profile and M31 branding only. */}
   <PrintLetterhead model={head} lang={lang}/>
   <PrintTitle title={title} lang={lang}/>
   <p role="note">{t.note}</p>
   {state.k==="loading"&&<p role="status">{t.loading}…</p>}
   {state.k==="refused"&&<p role="alert">{t[state.reason]}</p>}
   {changed&&state.k==="ready"&&<p role="alert">{t.changed}</p>}
   {state.k==="ready"&&doc&&<section className="syn-doc-section" aria-labelledby="src-h"><h2 id="src-h">{t.source}</h2>
    <ul>{doc.facts.map(([label,c])=><li key={label}>{label}: {show(c)}</li>)}<li>{t.readAt}: <strong>{at(state.readAt,zone)}</strong></li></ul></section>}
   {doc&&tpl.sections.map((s,i)=><section className="syn-doc-section" key={s.id} aria-labelledby={"s-"+i}>
    <h2 id={"s-"+i}><PrintText text={s.title} locale={lang}/></h2>
    <ul>{s.fields.map(f=><li key={f.id}><PrintText text={f.label} locale={lang}/>: {show(doc.fields[f.id])}</li>)}</ul>
   </section>)}
   {doc?.texts.map((x,i)=><section className="syn-doc-section" key={i} aria-labelledby={"x-"+i}><h2 id={"x-"+i}>{named(x.heading)}</h2><p style={{whiteSpace:"pre-wrap"}}>{x.body}</p></section>)}
   <div className="syn-doc-footer-verify" style={{marginTop:16}}>
    <section aria-labelledby="gate-h" style={{flex:"1 1 320px"}}><h2 id="gate-h" style={{breakAfter:"avoid"}}>{t.gate}</h2><p>{t.blockers}:</p><ul>{gate.blockers.map(b=><li key={b}>{blockerText(b,lang)}</li>)}</ul></section>
    <DocumentQrCode templateId={code} title={title} reference={state.k==="ready"?reference:null} mode="preview" locale={lang}/>
   </div>
   <PrintFooter model={head} lang={lang} printedAt={state.k==="ready"?at(state.readAt,zone):null}/>
  </main>
 </div>;
}
