"use client";
import {Languages,Printer} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {OutsideShell} from "../app-shell/ShellControls";
import {Seal} from "../brand/Brand";
import {useCallback,useEffect,useState} from "react";
import {flushSync} from "react-dom";
import {checkPrintGate} from "../../app/ui/printables/issuance-gate";
import {NO_PRINT_EVIDENCE} from "../../lib/patient-portal/documents";
import {readFacilityProfile,type Profile} from "../../lib/facility-configuration/facility-settings";
import {STRINGS,at,letterhead,load,present,type BoundCode,type Cell,type Reason} from "../../lib/print-bound/bindings";
import type {DocumentTemplate} from "../../app/documents/DocumentRenderer";
import {PrintMark,PrintText,frenchText} from "../print-marks/PrintMark";
import {DocumentQrCode} from "../print-marks/DocumentQrCode";
import {blockerText} from "./blockers";
import "../../app/documents/document-print.css";
const sealText=(v:unknown)=>typeof v==="string"?v:null;
type State={k:"loading"}|{k:"ready";records:Record<string,unknown>;readAt:string}|{k:"refused";reason:Reason};
export function BoundDocument({code,tpl,reference}:{code:BoundCode;tpl:DocumentTemplate;reference:string|null}){
 const [lang,setLang]=useShellLanguage();const t=STRINGS[lang];
 const [state,setState]=useState<State>({k:"loading"});
 const [changed,setChanged]=useState(false);
 const [brand,setBrand]=useState<Record<string,string>>({});
 const [profile,setProfile]=useState<Profile|null>(null);
 useEffect(()=>{void readFacilityProfile().then(setProfile);},[]);
 useEffect(()=>{void fetch("/api/operations/proxy/M31/print-branding",{credentials:"same-origin",cache:"no-store"}).then(async r=>{if(r.ok)setBrand((await r.json()).branding??{});}).catch(()=>{});},[]);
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
  if(same)window.print();
 }
 const gate=checkPrintGate({kind:"clinical-document",context:"staff",status:"SAMPLE_ONLY"},NO_PRINT_EVIDENCE);
 const title=lang==="fr"?frenchText(tpl.title)??tpl.title:tpl.title;
 const doc=state.k==="ready"?present(code,state.records,lang):null;
 /** A missing value is always stated in words; it never looks like an empty answer. */
 const show=(c:Cell|undefined)=>c&&"value" in c?<strong style={{whiteSpace:"pre-wrap"}}>{c.value}</strong>:<em>[{t[c?c.gap:"noSource"]}]</em>;
 return <div className="syn-doc-app" lang={lang}>
  <nav className="syn-doc-toolbar" aria-label={title}><div><strong>{title}</strong></div>
   <div><OutsideShell><button type="button" onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{t.lang}</button>{" "}</OutsideShell>
    {state.k==="ready"&&<button type="button" onClick={()=>void print()}><Printer aria-hidden="true"/>{t.print}</button>}</div></nav>
  <main className="syn-doc-paper print-marked" data-template-id={tpl.id} aria-label={title}>
   <PrintMark id={tpl.id} title={tpl.title} locale={lang} kind="preview" reference={state.k==="ready"?reference:null}/>
   <div className="syn-doc-sample-ribbon">{t.ribbon}</div>
   {(()=>{const h=letterhead(profile,brand,lang);return <header className="syn-doc-letterhead" aria-label={t.facility}>
    {h.logo&&<img src={h.logo} alt="" style={{maxHeight:"48px",maxWidth:"160px"}}/>}
    <div><strong>{h.name??<em>[{t.noFacility}]</em>}</strong>{h.lines.map((x,i)=><p key={i} style={{whiteSpace:"pre-wrap",margin:0}}>{x}</p>)}</div>
    {/* The hospital's own seal when it uploaded one, else the default Medicuria seal with its name and city. Decorative: it certifies nothing. */}
    <span style={{marginLeft:"auto",color:"#0B5FA5"}} data-doc-seal aria-hidden="true"><Seal hospitalName={h.name} city={sealText(profile?.values.city)}
     sealMediaType={sealText(profile?.values.sealMediaType)} sealBase64={sealText(profile?.values.sealBase64)} size={72} id="doc-seal"/></span></header>;})()}
   <h1><PrintText text={tpl.title} locale={lang}/></h1>
   <p role="note">{t.note}</p>
   {state.k==="loading"&&<p role="status">{t.loading}…</p>}
   {state.k==="refused"&&<p role="alert">{t[state.reason]}</p>}
   {changed&&state.k==="ready"&&<p role="alert">{t.changed}</p>}
   {state.k==="ready"&&doc&&<section className="syn-doc-section" aria-labelledby="src-h"><h2 id="src-h">{t.source}</h2>
    <ul>{doc.facts.map(([label,c])=><li key={label}>{label}: {show(c)}</li>)}<li>{t.readAt}: <strong>{at(state.readAt)}</strong></li></ul></section>}
   {doc&&tpl.sections.map((s,i)=><section className="syn-doc-section" key={s.id} aria-labelledby={"s-"+i}>
    <h2 id={"s-"+i}><PrintText text={s.title} locale={lang}/></h2>
    <ul>{s.fields.map(f=><li key={f.id}><PrintText text={f.label} locale={lang}/>: {show(doc.fields[f.id])}</li>)}</ul>
   </section>)}
   {doc?.texts.map((x,i)=><section className="syn-doc-section" key={i} aria-labelledby={"x-"+i}><h2 id={"x-"+i}>{x.heading}</h2><p style={{whiteSpace:"pre-wrap"}}>{x.body}</p></section>)}
   {letterhead(profile,brand,lang).footer&&<p style={{whiteSpace:"pre-wrap"}}>{letterhead(profile,brand,lang).footer}</p>}
   <div className="syn-doc-footer-verify" style={{marginTop:16}}>
    <section aria-labelledby="gate-h" style={{flex:"1 1 320px"}}><h2 id="gate-h" style={{breakAfter:"avoid"}}>{t.gate}</h2><p>{t.blockers}:</p><ul>{gate.blockers.map(b=><li key={b}>{blockerText(b,lang)}</li>)}</ul></section>
    <DocumentQrCode templateId={code} title={title} reference={state.k==="ready"?reference:null} mode="preview" locale={lang}/>
   </div>
  </main>
 </div>;
}
