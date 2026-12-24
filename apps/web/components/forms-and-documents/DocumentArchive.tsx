"use client";
/** Document archive page (clinical area, M31-S06): search a document, see its print history, the retention periods and what is due for review. Calls
 * the document service through the operations proxy. */
import {stayOpen,useForgetOnNewPerson} from "../../lib/ui/forget-on-new-person";
import {stateLabel} from "../../lib/clinical/server-message";
import {ChevronLeft,ChevronRight} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {STRINGS} from "../../lib/forms-and-documents/document-print";
import type {ArchiveRow,PrintBody} from "../../lib/forms-and-documents/document-print";
import {DocumentPrintPanel} from "./DocumentPrintPanel";
import {OperationsError,TemplateFrame,call,message,useLocale} from "./TemplateFrame";
import {RetentionCatalogueForm} from "./RetentionCatalogueForm";
import {RetentionReviewDue} from "./RetentionReviewDue";
import type {LoadState} from "./TemplateFrame";

const PAGE=50;
/** M31-S06 on its canonical route: the facility's document archive and the authorized print of one selected document. */
export function DocumentArchive({name,nameFr}:{name:string;nameFr:string}){
 const {locale,setLocale,t:frame}=useLocale();
 const t=STRINGS[locale];
 const [state,setState]=useState<LoadState>("loading");
 const [notice,setNotice]=useState("");
 const [rows,setRows]=useState<ArchiveRow[]>([]);
 const [offset,setOffset]=useState(0);
 const [signedOnly,setSignedOnly]=useState(true);
 const [selected,setSelected]=useState<string|null>(null);
 const attempts=useRef(new Map<string,PrintBody>());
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
   if(s===403){setRows([]);setSelected(null);attempts.current.clear();}
   setState(s===401?stayOpen("authorized","signin"):s===403?"forbidden":"unavailable");setNotice(message(e));
  }
 },[offset,signedOnly]);
 useEffect(()=>{load();},[load]);
 useForgetOnNewPerson(()=>{setRows([]);setSelected(null);attempts.current.clear();});
 return <TemplateFrame screenId="M31-S06" name={name} nameFr={nameFr} locale={locale} setLocale={setLocale} t={frame} state={state} notice={notice} onRefresh={load}>
  <div className={styles.opsColumns}>
   <section className={styles.opsPanel} aria-label={t.documents}><h2>{t.documents}</h2>
    <label><input type="checkbox" checked={signedOnly} onChange={e=>{setOffset(0);setSignedOnly(e.target.checked);}}/> {t.onlySigned}</label>
    {rows.length===0?<p>{t.none}</p>:<ul className={styles.opsRecords}>{rows.map(r=><li key={r.itemId}>
     <button type="button" className={styles.opsRecord} aria-pressed={selected===r.itemId} onClick={()=>setSelected(r.itemId)}>
      <strong>{r.title}</strong><small>{t[r.status]||stateLabel(r.status,locale)}{r.documentVersion?" · "+t.version+" "+r.documentVersion:""}</small></button></li>)}</ul>}
    <div className={styles.opsActions}>
     {offset>0&&<button type="button" onClick={()=>setOffset(Math.max(0,offset-PAGE))}><ChevronLeft aria-hidden="true"/>{t.previous}</button>}
     {rows.length===PAGE&&<button type="button" onClick={()=>setOffset(offset+PAGE)}><ChevronRight aria-hidden="true"/>{t.next}</button>}
    </div>
   </section>
   <div className={styles.opsPanel}>
    {selected?<DocumentPrintPanel key={selected} call={call} itemId={selected} locale={locale} onChanged={load} attempts={attempts.current}/>:<p>{t.select}</p>}
   </div>
  </div>
  <RetentionCatalogueForm lang={locale==="fr"?"fr":"en"}/>
  <RetentionReviewDue lang={locale==="fr"?"fr":"en"} titles={Object.fromEntries(rows.map(r=>[r.itemId,r.title]))}/>
 </TemplateFrame>;
}
