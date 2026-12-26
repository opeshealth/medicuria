"use client";
/** Document archive page (clinical area, M31-S06): search a document, see its print history, the retention periods and what is due for review. Calls
 * the document service through the operations proxy. */
import {stayOpen,useForgetOnNewPerson} from "../../lib/ui/forget-on-new-person";
import {stateLabel} from "../../lib/clinical/server-message";
import {ChevronLeft,ChevronRight} from "lucide-react";
import {useCallback,useContext,useEffect,useRef,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {STRINGS} from "../../lib/forms-and-documents/document-print";
import type {ArchiveRow,PrintBody} from "../../lib/forms-and-documents/document-print";
import type {DocumentDrafts} from "../../lib/forms-and-documents/document-draft";
import {FileText,PenLine,Printer} from "lucide-react";
import {useSearchParams} from "next/navigation";
import {ViewerAccess} from "../../lib/app-shell/viewer-access";
import {pressDone} from "../drawn-support/one-press";
import {fullAddress} from "../../lib/patient-context/plain-address";
import {DocumentContentPanel} from "./DocumentContentPanel";
import {DocumentSigningPanel} from "./DocumentSigningPanel";
import {DocumentPrintPanel} from "./DocumentPrintPanel";
import {OperationsError,TemplateFrame,call,message,useLocale} from "./TemplateFrame";
import {RetentionCatalogueForm} from "./RetentionCatalogueForm";
import {RetentionReviewDue} from "./RetentionReviewDue";
import type {LoadState} from "./TemplateFrame";

const PAGE=50;
/** What is done with the open document: its printed copy, its signature or its content. The document service checks the right to each. */
type Work="print"|"sign"|"fill";
const WORK={en:{print:"Print and history",sign:"Sign or amend",fill:"Fill in"},fr:{print:"Impression et historique",sign:"Signer ou modifier",fill:"Remplir"}};
/** M31-S06 on its canonical route: the facility's document archive and the authorized print of one selected document. */
export function DocumentArchive({name,nameFr}:{name:string;nameFr:string}){
 const {locale,setLocale,t:frame}=useLocale();
 const t=STRINGS[locale];
 const [state,setState]=useState<LoadState>("loading");
 const [notice,setNotice]=useState("");
 const [rows,setRows]=useState<ArchiveRow[]>([]);
 const [offset,setOffset]=useState(0);
 // Another list named the document and its step (?record=...&do=sign): it opens here, without being searched for a second time.
 const sp=useSearchParams(),named=sp?.get("record")??null,step=sp?.get("do")??null;
 const [signedOnly,setSignedOnly]=useState(!step||step==="print");
 const [selected,setSelected]=useState<string|null>(named);
 const [work,setWork]=useState<Work>(step==="sign"||step==="fill"?step:"print");
 // A job that only reads and prints is not offered to sign or to fill in: the service would refuse it. Unknown rights leave it to the service.
 const access=useContext(ViewerAccess),may=(read:string)=>access?.["read."+read]!=="role";
 const maySign=may("documentSign"),mayFill=may("documentCreate")||may("recordTrail");
 const pane=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!named)return;
  setSelected(named);if(step==="sign"||step==="fill"){setWork(step);setSignedOnly(false);}
  if(step)window.history.replaceState(null,"",pressDone(fullAddress().href));
 },[named]);// eslint-disable-line react-hooks/exhaustive-deps -- the step belongs to the document it came with
 // On a phone the open document is below the list: the press must be seen to do something.
 useEffect(()=>{if(selected){pane.current?.focus({preventScroll:true});pane.current?.scrollIntoView({block:"nearest"});}},[selected]);
 const attempts=useRef(new Map<string,PrintBody>());
 // Words typed under "Fill in" wait here while another step or document is open.
 const drafts=useRef<DocumentDrafts>(new Map());
 const epoch=useRef(0);
 const load=useCallback(async()=>{
  const mine=++epoch.current;
  try{
   const next=await call<ArchiveRow[]>("M31/documents?limit="+PAGE+"&offset="+offset+(signedOnly?"&status=DOCUMENT_SIGNED":""));
   if(mine!==epoch.current)return;
   setRows(next);setNotice("");setState("authorized");
  }catch(e){
   if(mine!==epoch.current)return;
   const s=e instanceof OperationsError?e.status:0;
   if(s===403){setRows([]);setSelected(null);attempts.current.clear();drafts.current.clear();}
   setState(s===401?stayOpen("authorized","signin"):s===403?"forbidden":"unavailable");setNotice(message(e));
  }
 },[offset,signedOnly]);
 useEffect(()=>{load();},[load]);
 useForgetOnNewPerson(()=>{setRows([]);setSelected(null);attempts.current.clear();drafts.current.clear();});
 return <TemplateFrame screenId="M31-S06" name={name} nameFr={nameFr} locale={locale} setLocale={setLocale} t={frame} state={state} notice={notice} onRefresh={load}>
  <div className={styles.opsColumns}>
   <section className={styles.opsPanel} aria-label={t.documents}><h2>{t.documents}</h2>
    <label><input type="checkbox" checked={signedOnly} onChange={e=>{setOffset(0);setSignedOnly(e.target.checked);}}/> {t.onlySigned}</label>
    {rows.length===0?<p>{t.none}</p>:<ul className={styles.opsRecords}>{rows.map(r=><li key={r.itemId}>
     <button type="button" className={styles.opsRecord} aria-pressed={selected===r.itemId} onClick={()=>{setSelected(r.itemId);setWork(r.status==="DOCUMENT_SIGNED"||!maySign?"print":"sign");}}>
      <strong>{r.title}</strong><small>{t[r.status]||stateLabel(r.status,locale)}{r.documentVersion?" · "+t.version+" "+r.documentVersion:""}</small></button></li>)}</ul>}
    <div className={styles.opsActions}>
     {offset>0&&<button type="button" onClick={()=>setOffset(Math.max(0,offset-PAGE))}><ChevronLeft aria-hidden="true"/>{t.previous}</button>}
     {rows.length===PAGE&&<button type="button" onClick={()=>setOffset(offset+PAGE)}><ChevronRight aria-hidden="true"/>{t.next}</button>}
    </div>
   </section>
   <div className={styles.opsPanel} ref={pane} tabIndex={-1}>
    {selected&&(maySign||mayFill)&&<div className={styles.opsActions} role="group" aria-label={t.documents}>
     {([["print",Printer],["sign",PenLine],["fill",FileText]] as const).filter(([k])=>k==="print"||(k==="sign"?maySign:mayFill)).map(([k,Icon])=><button key={k} type="button" aria-pressed={work===k} onClick={()=>setWork(k)}><Icon aria-hidden="true"/>{WORK[locale][k]}</button>)}</div>}
    {selected&&work==="sign"?<DocumentSigningPanel initial={selected} key={"sign"+selected} onChanged={load}/>:selected&&work==="fill"?<DocumentContentPanel initial={selected} key={"fill"+selected} onChanged={load} drafts={drafts.current}/>:selected?<DocumentPrintPanel key={selected} call={call} itemId={selected} locale={locale} onChanged={load} attempts={attempts.current}/>:<p>{t.select}</p>}
   </div>
  </div>
  <RetentionCatalogueForm lang={locale==="fr"?"fr":"en"}/>
  <RetentionReviewDue lang={locale==="fr"?"fr":"en"} titles={Object.fromEntries(rows.map(r=>[r.itemId,r.title]))}/>
 </TemplateFrame>;
}
