"use client";
/** Fills a document from its published template (M31-S04). The document service renders and stores it; the browser never makes the text that is signed. */
import {uuidV4} from "../../lib/uuid";
import {stateLabel} from "../../lib/clinical/server-message";
import {RotateCcw,Save,X} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import styles from "../../app/workforce/operations/operations.module.css";
import {STRINGS,reason,renditionSrc,uncertainOutcome} from "../../lib/forms-and-documents/document-print";
import type {ArchiveDetail,ArchiveRow} from "../../lib/forms-and-documents/document-print";
import {DRAFT_WORDS,draftOnOpen,draftSaved,keepDraft,withDraft} from "../../lib/forms-and-documents/document-draft";
import type {DocumentDrafts} from "../../lib/forms-and-documents/document-draft";
import {PATIENT_WORDS,emptyPatientFields,patientWords} from "../../lib/forms-and-documents/patient-words";
import type {PatientFacts} from "../../lib/forms-and-documents/patient-words";
import {bff} from "../../lib/clinical-bff";
import type {Definition} from "../../lib/forms-and-documents/template-designer";
import {PreviewField} from "./TemplatePreview";
import {Field,FormSection} from "../dashboards/kit";
import {UnreadList} from "../app-shell/ListRead";
import {OperationsError,call} from "./TemplateFrame";

type Content={itemId:string;itemVersion:number;status:string;definition:Definition;values:Record<string,string>;language:"en"|"fr";
 contentDigest?:string;storageRef?:string};
type Attempt={key:string;commandId:string};
/**
 * M31-S04: fills a document from its published template. The server renders and stores the exact document, and derives the
 * digest that is later signed (M31-S05) and the rendition that is later printed (M31-S06).
 */
/** `initial`: the document a list or a link already named; it opens without being chosen again. `onChanged`: the list beside it is read again.
 * `drafts`: where the page keeps words that are not saved yet while this panel is closed. */
export function DocumentContentPanel({initial="",onChanged,drafts}:{initial?:string;onChanged?:()=>void;drafts?:DocumentDrafts}){
 const [locale]=useShellLanguage();
 const t=STRINGS[locale];
 const [rows,setRows]=useState<ArchiveRow[]>([]);
 const [listFailure,setListFailure]=useState<{status:number;code:string}|null>(null);
 const [content,setContent]=useState<Content|null>(null);
 const [selected,setSelected]=useState("");
 const [values,setValues]=useState<Record<string,string>>({});
 const [language,setLanguage]=useState<"en"|"fr">("en");
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const [waiting,setWaiting]=useState<"none"|"back"|"ask">("none");
 const attempt=useRef<Attempt|null>(null);
 const epoch=useRef(0);
 const list=useCallback(async()=>{
  try{setRows((await call<ArchiveRow[]>("M31/documents?limit=100")).filter(r=>r.status!=="DOCUMENT_AMENDED"));setListFailure(null);}
  catch(e){setRows([]);setListFailure({status:e instanceof OperationsError?e.status:0,code:e instanceof Error?e.message:""});}
 },[]);
 useEffect(()=>{list();},[list]);
 const show=(c:Content)=>{setContent(c);setValues(c.values);setLanguage(c.language);};
 /** The person's words that were not saved, put into the document as it is stored now. */
 const putBack=(c:Content)=>{
  const draft=drafts?.get(c.itemId);
  if(!draft)return;
  // The language of a signed document stays: only its words can be corrected.
  const next={...withDraft(c,draft),...(c.status==="DOCUMENT_SIGNED"?{language:c.language}:{})};
  setValues(next.values);setLanguage(next.language);keepDraft(drafts,c,next.values,next.language);setWaiting("back");
 };
 const edit=(next:Record<string,string>,lang:"en"|"fr")=>{
  setValues(next);setLanguage(lang);
  if(content)keepDraft(drafts,content,next,lang);
 };
 /**
  * A document nobody has filled in yet starts with what the patient's record says. The registry decides whether this person may read the patient; when
  * it does not answer, the fields stay empty as before. Words typed in the meantime stay.
  */
 const fromRecord=async(c:Content,mine:number)=>{
  if(c.contentDigest||c.status!=="DOCUMENT_DRAFT"||!emptyPatientFields(c.definition,c.values).length)return;
  const about=(await call<ArchiveDetail>("M31/documents/"+c.itemId).catch(()=>null))?.patientRef;
  if(!about||mine!==epoch.current)return;
  const who=await bff<PatientFacts>("registry","GET","read/"+encodeURIComponent(about));
  if(mine!==epoch.current||!who.ok||who.data.patientId!==about)return;
  if(!Object.keys(patientWords(c.definition,c.values,who.data)).length)return;
  setValues(old=>({...old,...patientWords(c.definition,old,who.data)}));setNotice(PATIENT_WORDS[locale]);
 };
 const open=async(id:string)=>{
  const mine=++epoch.current;
  setSelected(id);setContent(null);setNotice("");setWaiting("none");attempt.current=null;
  if(!id)return;
  try{const c=await call<Content>("M31/documents/"+id+"/content");if(mine!==epoch.current)return;show(c);const kept=draftOnOpen(drafts,c);setWaiting(kept);if(kept==="back")putBack(c);if(kept==="none")void fromRecord(c,mine);}
  catch(e){if(mine===epoch.current)setNotice(reason(e instanceof Error?e.message:"",t));}
 };
 useEffect(()=>{if(initial)void open(initial);},[initial]);// eslint-disable-line react-hooks/exhaustive-deps -- once per document
 /** Saves the filled values against the version read. The same values keep their command id, and an answer for a document no longer open is dropped. */
 const save=async()=>{
  if(!content||busy)return;
  // A new number: an answer about the patient that is still on its way must not touch what is being saved.
  const mine=++epoch.current,body={values,language,expectedVersion:content.itemVersion},key=JSON.stringify(body),sent=drafts?.get(content.itemId);
  if(attempt.current?.key!==key)attempt.current={key,commandId:uuidV4()};
  setBusy(true);setNotice("");
  try{
   const saved=await call<Content>("M31/documents/"+content.itemId+"/content",{method:"POST",body:{...body,commandId:attempt.current.commandId}});
   draftSaved(drafts,saved.itemId,sent);
   if(mine!==epoch.current)return;
   attempt.current=null;show(saved);setWaiting("none");setNotice(t.saved);onChanged?.();
  }catch(e){
   if(mine!==epoch.current)return;
   setNotice(uncertainOutcome(e instanceof OperationsError?e.status:0)?t.contentUncertain:t.contentFailed+reason(e instanceof Error?e.message:"",t));
  }finally{setBusy(false);}
 };
 return <section className={styles.opsPanel} aria-labelledby="m31-content-heading" lang={locale}>
  <h2 id="m31-content-heading">{t.content}</h2>
  <p>{t.contentIntro}</p>
  <div className={styles.opsToolbar}>
   <label className={styles.opsField}><span>{t.contentDocuments}</span>
    <select value={selected} disabled={busy} onFocus={list} onChange={e=>open(e.target.value)}><option value="">{t.select}</option>
     {rows.map(r=><option key={r.itemId} value={r.itemId}>{r.title} · {t[r.status]||stateLabel(r.status,locale)}</option>)}</select></label>
  </div>
  {listFailure&&<UnreadList failure={listFailure} reading={false}/>}
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}
   {content&&waiting!=="none"&&<p className={styles.opsAlert}>{DRAFT_WORDS[locale][waiting]}</p>}</div>
  {content&&waiting==="ask"&&<div className={styles.opsActions}>
   <button type="button" onClick={()=>putBack(content)}><RotateCcw aria-hidden="true"/>{DRAFT_WORDS[locale].putBack}</button>
   <button type="button" onClick={()=>{drafts?.delete(content.itemId);setWaiting("none");}}><X aria-hidden="true"/>{DRAFT_WORDS[locale].leaveOut}</button></div>}
  {content&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();save();}}>
   {content.status==="DOCUMENT_SIGNED"&&<p>{t.amendIntro}</p>}
   <fieldset disabled={busy||waiting==="ask"} className="form-stack" style={{border:0,padding:0,minWidth:0}}>
    <Field lang={locale} label={t.language}>
     <select value={language} disabled={content.status==="DOCUMENT_SIGNED"} onChange={e=>edit(values,e.target.value as "en"|"fr")}>
      <option value="en">English</option><option value="fr">Français</option></select></Field>
    {content.definition.sections.map(s=><div key={s.key} lang={language}><FormSection legend={s.title[language]} columns={content.definition.layout?.columns===2?2:1}>
     {s.fields.map(f=><PreviewField key={f.key} field={f} lang={language} idPrefix="document-" value={values[f.key]||""}
      onChange={v=>edit({...values,[f.key]:v},language)}/>)}</FormSection></div>)}
    <button type="submit" className={styles.opsPrimary} disabled={busy} aria-busy={busy||undefined}><Save aria-hidden="true"/>{busy?t.busy:t.save}</button>
   </fieldset>
  </form>}
  {content?.contentDigest&&<div><h3>{t.stored}</h3>
   <dl><dt>{t.digest}</dt><dd style={{overflowWrap:"anywhere"}}>{content.contentDigest}</dd><dt>{t.storageRef}</dt><dd style={{overflowWrap:"anywhere"}}>{content.storageRef}</dd></dl>
   <iframe title={t.stored} src={renditionSrc(content.itemId,content.contentDigest!)} sandbox="" className={styles.opsScreenOnly} style={{width:"100%",height:"40vh",border:"1px solid currentColor",background:"#fff"}}/></div>}
 </section>;
}
