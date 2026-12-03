"use client";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useEffect,useState} from "react";
import {checkPrintGate} from "../../app/ui/printables/issuance-gate";
import {NO_PRINT_EVIDENCE} from "../../lib/m18/documents";
import {STRINGS,bind,sources,validRef,type BoundCode,type Locale} from "../../lib/print-bound/bindings";
import type {DocumentTemplate} from "../../app/documents/DocumentRenderer";
import {PrintMark,PrintText,frenchText} from "../print-marks/PrintMark";
import "../../app/documents/document-print.css";
type Reason="badRef"|"noSource"|"notFound"|"signin"|"forbidden"|"dark"|"unavailable";
type State={k:"loading"}|{k:"ready";values:Record<string,string>}|{k:"refused";reason:Reason};
export function BoundDocument({code,tpl,reference}:{code:BoundCode;tpl:DocumentTemplate;reference:string|null}){
 const [lang,setLang]=useShellLanguage();const t=STRINGS[lang];
 const [state,setState]=useState<State>({k:"loading"});
 useEffect(()=>{
  let live=true;
  void (async()=>{
   if(!validRef(reference)){setState({k:"refused",reason:"badRef"});return;}
   const urls=sources(code,reference);
   if(!urls){setState({k:"refused",reason:"noSource"});return;}
   try{
    const out=await Promise.all(urls.map(async u=>{
     const r=await fetch(u,{credentials:"same-origin",cache:"no-store"});
     return {status:r.status,body:await r.json().catch(()=>({})) as unknown};
    }));
    if(!live)return;
    const bad=out.find(r=>r.status>=400);
    if(bad){
     const e=(bad.body as {error?:string}).error;
     setState({k:"refused",reason:bad.status===401?"signin":bad.status===403?"forbidden":bad.status===404?"notFound":e==="module_not_authorized"?"dark":"unavailable"});
     return;
    }
    const values=bind(code,reference,out.map(r=>r.body));
    setState(values?{k:"ready",values}:{k:"refused",reason:"notFound"});
   }catch{if(live)setState({k:"refused",reason:"unavailable"});}
  })();
  return ()=>{live=false;};
 },[code,reference]);
 const gate=checkPrintGate({kind:"clinical-document",context:"staff",status:"SAMPLE_ONLY"},NO_PRINT_EVIDENCE);
 const title=lang==="fr"?frenchText(tpl.title)??tpl.title:tpl.title;
 const values=state.k==="ready"?state.values:{};
 return <div className="syn-doc-app" lang={lang}>
  <nav className="syn-doc-toolbar" aria-label={title}><div><strong>{tpl.id}</strong> {title}</div>
   <div><button type="button" onClick={()=>setLang(lang==="en"?"fr":"en")}>{t.lang}</button>{" "}
    {state.k==="ready"&&<button type="button" onClick={()=>window.print()}>{t.print}</button>}</div></nav>
  <main className="syn-doc-paper print-marked" data-template-id={tpl.id} aria-label={title}>
   <PrintMark id={tpl.id} title={tpl.title} locale={lang} kind="preview" reference={state.k==="ready"?reference:null}/>
   <div className="syn-doc-sample-ribbon">{t.ribbon}</div>
   <h1><PrintText text={tpl.title} locale={lang}/></h1>
   <p role="note">{t.note}</p>
   {state.k==="loading"&&<p role="status">{t.loading}…</p>}
   {state.k==="refused"&&<p role="alert">{t[state.reason]}</p>}
   {state.k==="ready"&&tpl.sections.map((s,i)=><section className="syn-doc-section" key={s.id} aria-labelledby={"s-"+i}>
    <h2 id={"s-"+i}><PrintText text={s.title} locale={lang}/></h2>
    <ul>{s.fields.map(f=><li key={f.id}><PrintText text={f.label} locale={lang}/>: {values[f.id]?<strong>{values[f.id]}</strong>:<span aria-label={t.blank}>______</span>}</li>)}</ul>
   </section>)}
   <section aria-labelledby="gate-h"><h2 id="gate-h">{t.gate}</h2><p>{t.blockers}:</p><ul>{gate.blockers.map(b=><li key={b}><code>{b}</code></li>)}</ul></section>
  </main>
 </div>;
}
