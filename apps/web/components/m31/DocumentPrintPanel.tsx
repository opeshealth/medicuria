"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {STRINGS,errorKind,fill,latestSigned,printable,validPurpose} from "../../lib/m31/document-print";
import type {Locale,PrintDetails} from "../../lib/m31/document-print";

type Call=<T>(path:string,init?:{method?:"POST";body?:unknown})=>Promise<T>;
type Props={call:Call;itemId:string;status:string;version:number;onChanged:()=>void;locale?:Locale};

/**
 * M31 document PRINT action for a SIGNED document: shows the version lineage and prior prints, requires a purpose
 * and an explicit confirmation, then submits the PRINT transition. Permission (m31:print), the signed-version gate,
 * the render binding and idempotency are all enforced by the server; a refusal is shown as "forbidden".
 */
export function DocumentPrintPanel({call,itemId,status,version,onChanged,locale:initial="en"}:Props){
 const [locale,setLocale]=useState<Locale>(initial);
 const t=STRINGS[locale];
 const [details,setDetails]=useState<PrintDetails|null>(null);
 const [loadError,setLoadError]=useState("");
 const [purpose,setPurpose]=useState("");
 const [confirming,setConfirming]=useState(false);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<{kind:"ok"|"error";text:string}|null>(null);
 const confirmRef=useRef<HTMLButtonElement>(null);
 const base="M31/items/"+itemId;
 const load=useCallback(async()=>{
  setLoadError("");
  try{setDetails(await call<PrintDetails>(base+"/details"));}
  catch(e){setDetails(null);setLoadError(errorKind(e)==="forbidden"?"forbidden":"unavailable");}
 },[call,base]);
 useEffect(()=>{load();},[load,status,version]);
 useEffect(()=>{if(confirming)confirmRef.current?.focus();},[confirming]);
 if(status!=="DOCUMENT_SIGNED")return null;
 const latest=details?latestSigned(details.rows):null;
 const ok=printable(latest);
 const prints=details?.printEvents||[];
 const submit=async()=>{
  if(!latest||!ok||!validPurpose(purpose))return;
  setBusy(true);setNotice(null);
  try{
   await call(base+"/transitions",{method:"POST",body:{action:"PRINT",expectedVersion:version,
    commandId:crypto.randomUUID(),fields:{printPurpose:purpose.trim(),language:latest.language}}});
   setNotice({kind:"ok",text:t.done});setPurpose("");setConfirming(false);
   await load();onChanged();
  }catch(e){
   setConfirming(false);
   setNotice({kind:"error",text:errorKind(e)==="forbidden"?t.forbidden:t.failed+(e instanceof Error?e.message.replaceAll("_"," "):"")});
  }finally{setBusy(false);}
 };
 return <section className={styles.opsPanel} aria-labelledby="m31-print-heading" lang={locale}>
  <div className={styles.opsHeader}>
   <h4 id="m31-print-heading">{t.heading}</h4>
   <label className={styles.opsField}><span>EN / FR</span>
    <select value={locale} onChange={e=>setLocale(e.target.value as Locale)} aria-label="Language / Langue">
     <option value="en">English</option><option value="fr">Français</option></select></label>
  </div>
  <p className={styles.caption}>{t.intro}</p>
  <div role="status" aria-live="polite">
   {notice&&<p className={styles.caption}>{notice.text}</p>}
   {loadError==="forbidden"&&<p>{t.forbidden}</p>}
   {loadError==="unavailable"&&<p>{t.unavailable} <button type="button" onClick={()=>load()}>{t.retry}</button></p>}
  </div>
  {!details&&!loadError&&<p className={styles.caption}>{t.loading}</p>}
  {details&&<>
   <h5>{t.lineage}</h5>
   {details.rows.length===0?<p>{t.noLineage}</p>:
    <div className={styles.opsTableWrap} role="region" aria-label={t.lineage} tabIndex={0}>
     <table className={styles.opsTable}><thead><tr>
      <th scope="col">{t.version}</th><th scope="col">{t.disposition}</th><th scope="col">{t.language}</th>
      <th scope="col">{t.render}</th><th scope="col">{t.schema}</th><th scope="col">{t.retention}</th>
      <th scope="col">{t.digest}</th><th scope="col">{t.signedAt}</th></tr></thead>
      <tbody>{details.rows.map(r=><tr key={String(r.document_version)}>
       <td>{r.document_version}</td><td>{r.disposition}</td><td>{r.language||"—"}</td>
       <td>{r.render_version||"—"}</td><td title={r.field_schema_digest||""}>{r.field_schema_digest?r.field_schema_digest.slice(0,12)+"…":"—"}</td>
       <td>{r.retention_code||"—"}</td><td title={r.content_digest}>{r.content_digest.slice(0,12)}…</td>
       <td>{r.occurred_at}</td></tr>)}</tbody></table></div>}
   <h5>{t.prior}</h5>
   {prints.length===0?<p>{t.none}</p>:
    <div className={styles.opsTableWrap} role="region" aria-label={t.prior} tabIndex={0}>
     <table className={styles.opsTable}><thead><tr>
      <th scope="col">{t.sequence}</th><th scope="col">{t.version}</th><th scope="col">{t.language}</th>
      <th scope="col">{t.render}</th><th scope="col">{t.purpose}</th><th scope="col">{t.by}</th><th scope="col">{t.printedAt}</th></tr></thead>
      <tbody>{prints.map(p=><tr key={String(p.print_sequence)}>
       <td>{p.print_sequence}</td><td>{p.document_version}</td><td>{p.language}</td><td>{p.render_version||"—"}</td>
       <td>{p.purpose}</td><td>{p.actor_id}</td><td>{p.printed_at}</td></tr>)}</tbody></table></div>}
   {latest&&!ok&&<p role="alert">{t.notPrintable}</p>}
   {!latest&&details.rows.length>0&&<p role="alert">{t.noLineage}</p>}
   {latest&&ok&&<form onSubmit={e=>{e.preventDefault();if(validPurpose(purpose))setConfirming(true);}}>
    <label className={styles.opsField} htmlFor="m31-print-purpose"><span>{t.purpose}</span>
     <input id="m31-print-purpose" name="printPurpose" type="text" required maxLength={2048} autoComplete="off"
      value={purpose} onChange={e=>setPurpose(e.target.value)} disabled={busy||confirming}/></label>
    {!confirming&&<button type="submit" disabled={busy||!validPurpose(purpose)}>{t.review}</button>}
    {confirming&&<div role="alertdialog" aria-labelledby="m31-print-confirm-title" aria-describedby="m31-print-confirm-body">
     <strong id="m31-print-confirm-title">{t.confirmTitle}</strong>
     <p id="m31-print-confirm-body">{fill(t.confirmBody,{v:String(latest.document_version),lang:String(latest.language),r:String(latest.render_version)})}</p>
     <button type="button" ref={confirmRef} disabled={busy} onClick={submit}>{busy?t.busy:t.confirm}</button>{" "}
     <button type="button" disabled={busy} onClick={()=>setConfirming(false)}>{t.cancel}</button>
    </div>}
   </form>}
  </>}
 </section>;
}
