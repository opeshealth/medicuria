import {portalDocumentPath} from "../../lib/app-shell/public-page-routes.mjs";
import Link from "next/link";
import {ArrowLeft,Home,Languages} from "lucide-react";
import styles from "./portal-entry.module.css";
import documentCatalog from "../../../../registers/hospital-document-template-catalog-v1.json";
import fieldLibrary from "../../../../registers/hospital-document-field-library.json";
import {resolveTemplate} from "../../app/documents/document-runtime.mjs";
import type {DocumentTemplate} from "../../app/documents/DocumentRenderer";
import {DOC_STRINGS,configuredText,m18ReleaseGate,type Locale,type M18DocId} from "../../lib/patient-portal/documents";
import {PrintMark,PrintText,frenchText} from "../print-marks/PrintMark";
import {humanize} from "../../lib/patient-portal/words";
import "../../app/documents/document-print.css";
import {PagePaper} from "../print/PagePaper";
import {proofPaper,proofSections} from "../../app/documents/proof-paper";

/** Server component: read-only, no inputs, no actions. */
export function M18DocumentView({docId,locale}:{docId:M18DocId;locale:Locale}){
 const t=DOC_STRINGS[locale];
 const raw=documentCatalog.templates.find(x=>x.id===docId);
 if(!raw)return <p role="alert">{t.notFound}</p>;
 const tpl=resolveTemplate(raw,fieldLibrary.fieldGroups) as DocumentTemplate;
 const gate=m18ReleaseGate(docId);
 const intro=configuredText(docId,locale,"intro"),footer=configuredText(docId,locale,"footer");
 const other:Locale=locale==="fr"?"en":"fr";
 // The catalogue French title comes first (audit I18N-04); the shared print wording is the fallback.
 const title=locale==="fr"&&typeof (raw as {titleFr?:unknown}).titleFr==="string"&&(raw as {titleFr:string}).titleFr.trim()?(raw as {titleFr:string}).titleFr:tpl.title;
 // The same page on the hospital's paper, for the browser's own print menu: a patient has no preview of the staff.
 const own=(s:string)=>locale==="fr"?frenchText(s)??s:s;
 const paper=proofPaper({id:docId,title:own(title),lang:locale,media:"a4",status:null,warnings:[t.sample,t.readonly],record:"none",
  sections:[{type:"text",text:intro||t.notConfigured},{type:"notes",title:t.gate,items:gate.blockers.map(b=>humanize(b))},
   ...proofSections(tpl.sections.map(s=>({title:own(s.title),fields:s.fields.map(f=>({label:own(f.label)}))}))),...(footer?[{type:"text" as const,text:footer}]:[])]});
 return <div className={"syn-doc-app "+styles.document} lang={locale}><PagePaper doc={paper} lang={locale}/>
  <nav className="syn-doc-toolbar" aria-label={t.title}>
   <div><Link href={"/portal/documents?lang="+locale}><ArrowLeft className="icon-md" aria-hidden="true"/>{t.back}</Link> <span aria-hidden="true">/</span> <strong><PrintText text={title} locale={locale}/></strong></div>
   <div><Link href={portalDocumentPath(docId)+"?lang="+other} hrefLang={other}><Languages className="icon-md" aria-hidden="true"/>{t.lang}: {other.toUpperCase()}</Link>{" "}<Link href={"/portal/patient?lang="+locale}><Home className="icon-md" aria-hidden="true"/>{t.portal}</Link></div>
  </nav>
  <main className="syn-doc-paper print-marked" data-template-id={tpl.id} aria-label={locale==="fr"?frenchText(title)??title:title}>
   <PrintMark id={tpl.id} title={tpl.title} locale={locale}/>
   <div className="syn-doc-sample-ribbon">{t.sample}</div>
   <h1><PrintText text={title} locale={locale}/></h1>
   <p role="note">{t.readonly}</p>
   {intro?<p>{intro}</p>:<p><small>{t.notConfigured}</small></p>}
   <section aria-labelledby="gate-h"><h2 id="gate-h">{t.gate}</h2>
    <p>{t.blockers}:</p>
    <ul>{gate.blockers.map(b=><li key={b}>{humanize(b)}</li>)}</ul></section>
   {tpl.sections.map((s,i)=><section className="syn-doc-section" key={s.id} aria-labelledby={"s-"+i}>
    <h2 id={"s-"+i}><PrintText text={s.title} locale={locale}/></h2>
    <ul>{s.fields.map(f=><li key={f.id}><PrintText text={f.label} locale={locale}/> <span aria-label={t.blank}>______</span></li>)}</ul>
   </section>)}
   {footer&&<footer><p>{footer}</p></footer>}
  </main>
 </div>;
}
