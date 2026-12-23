"use client";
/** Fills a document from its published template (M31-S04). The document service renders and stores it; the browser never makes the text that is signed. */
import {uuidV4} from "../../lib/uuid";
import {stateLabel} from "../../lib/clinical/server-message";
import {Save} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import styles from "../../app/workforce/operations/operations.module.css";
import {STRINGS,reason,renditionSrc,uncertainOutcome} from "../../lib/forms-and-documents/document-print";
import type {ArchiveRow} from "../../lib/forms-and-documents/document-print";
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
/** `initial`: the document a list or a link already named; it opens without being chosen again. `onChanged`: the list beside it is read again. */
export function DocumentContentPanel({initial="",onChanged}:{initial?:string;onChanged?:()=>void}){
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
 const attempt=useRef<Attempt|null>(null);
 const epoch=useRef(0);
 const list=useCallback(async()=>{
  try{setRows((await call<ArchiveRow[]>("M31/documents?limit=100")).filter(r=>r.status!=="DOCUMENT_AMENDED"));setListFailure(null);}
  catch(e){setRows([]);setListFailure({status:e instanceof OperationsError?e.status:0,code:e instanceof Error?e.message:""});}
 },[]);
 useEffect(()=>{list();},[list]);
 const show=(c:Content)=>{setContent(c);setValues(c.values);setLanguage(c.language);};
 const open=async(id:string)=>{
  const mine=++epoch.current;
  setSelected(id);setContent(null);setNotice("");attempt.current=null;
  if(!id)return;
  try{const c=await call<Content>("M31/documents/"+id+"/content");if(mine===epoch.current)show(c);}
  catch(e){if(mine===epoch.current)setNotice(reason(e instanceof Error?e.message:"",t));}
 };
 useEffect(()=>{if(initial)void open(initial);},[initial]);// eslint-disable-line react-hooks/exhaustive-deps -- once per document
 /** Saves the filled values against the version read. The same values keep their command id, and an answer for a document no longer open is dropped. */
 const save=async()=>{
  if(!content||busy)return;
  const mine=epoch.current,body={values,language,expectedVersion:content.itemVersion},key=JSON.stringify(body);
  if(attempt.current?.key!==key)attempt.current={key,commandId:uuidV4()};
  setBusy(true);setNotice("");
  try{
   const saved=await call<Content>("M31/documents/"+content.itemId+"/content",{method:"POST",body:{...body,commandId:attempt.current.commandId}});
   if(mine!==epoch.current)return;
   attempt.current=null;show(saved);setNotice(t.saved);onChanged?.();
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
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
  {content&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();save();}}>
   {content.status==="DOCUMENT_SIGNED"&&<p>{t.amendIntro}</p>}
   <fieldset disabled={busy} className="form-stack" style={{border:0,padding:0,minWidth:0}}>
    <Field lang={locale} label={t.language}>
     <select value={language} disabled={content.status==="DOCUMENT_SIGNED"} onChange={e=>setLanguage(e.target.value as "en"|"fr")}>
      <option value="en">English</option><option value="fr">Français</option></select></Field>
    {content.definition.sections.map(s=><div key={s.key} lang={language}><FormSection legend={s.title[language]} columns={content.definition.layout?.columns===2?2:1}>
     {s.fields.map(f=><PreviewField key={f.key} field={f} lang={language} idPrefix="document-" value={values[f.key]||""}
      onChange={v=>setValues(old=>({...old,[f.key]:v}))}/>)}</FormSection></div>)}
    <button type="submit" className={styles.opsPrimary} disabled={busy} aria-busy={busy||undefined}><Save aria-hidden="true"/>{busy?t.busy:t.save}</button>
   </fieldset>
  </form>}
  {content?.contentDigest&&<div><h3>{t.stored}</h3>
   <dl><dt>{t.digest}</dt><dd style={{overflowWrap:"anywhere"}}>{content.contentDigest}</dd><dt>{t.storageRef}</dt><dd style={{overflowWrap:"anywhere"}}>{content.storageRef}</dd></dl>
   <iframe title={t.stored} src={renditionSrc(content.itemId,content.contentDigest!)} sandbox="" className={styles.opsScreenOnly} style={{width:"100%",height:"40vh",border:"1px solid currentColor",background:"#fff"}}/></div>}
 </section>;
}
