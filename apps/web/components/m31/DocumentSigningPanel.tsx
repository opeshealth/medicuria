"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import styles from "../../app/workforce/operations/operations.module.css";
import {STRINGS,reason,renditionSrc,sha256Hex,uncertainOutcome} from "../../lib/m31/document-print";
import type {ArchiveDetail,ArchiveRow} from "../../lib/m31/document-print";
import {OperationsError,call} from "./TemplateFrame";

/** What the server handed over: the stored bytes to sign, or the stored amended content of a signed document. */
type Stored={itemId:string;itemVersion:number;status:string;contentDigest:string;language:"en"|"fr";amendmentReason?:string;previousRef?:string};
type Pending={path:string;key:string;commandId:string};
/**
 * M31-S05: the signer opens the exact stored document (recorded by the server), this browser recomputes the SHA-256 of the
 * bytes it displays, and only those bytes can be signed. An amendment takes its digest from the stored content; none is typed.
 */
export function DocumentSigningPanel(){
 const [locale]=useShellLanguage();
 const t=STRINGS[locale];
 const [rows,setRows]=useState<ArchiveRow[]>([]);
 const [selected,setSelected]=useState("");
 const [detail,setDetail]=useState<ArchiveDetail|null>(null);
 const [stored,setStored]=useState<Stored|null>(null);
 const [verified,setVerified]=useState(false);
 const [shown,setShown]=useState(false);
 const [read,setRead]=useState(false);
 const [reference,setReference]=useState("");
 const [why,setWhy]=useState("");
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const pending=useRef<Pending|null>(null);
 const epoch=useRef(0);
 const list=useCallback(async()=>{
  try{setRows(await call<ArchiveRow[]>("M31/documents?limit=100"));}
  catch{setRows([]);} // the workbench above already reports sign-in, permission and outage states
 },[]);
 useEffect(()=>{list();},[list]);
 const clear=()=>{setStored(null);setVerified(false);setShown(false);setRead(false);setReference("");setWhy("");};
 const failure=(e:unknown)=>reason(e instanceof Error?e.message:"",t);
 const open=useCallback(async(id:string)=>{
  const mine=++epoch.current;
  setSelected(id);setDetail(null);pending.current=null;clear();
  if(!id)return;
  try{const d=await call<ArchiveDetail>("M31/documents/"+id);if(mine===epoch.current)setDetail(d);}
  catch(e){if(mine===epoch.current)setNotice(reason(e instanceof Error?e.message:"",STRINGS[locale]));}
 },[locale]);
 const show=async(mine:number,d:Stored)=>{
  // hash what the frame will load, not a second copy of it
  let digest:string|null=null;
  try{const page=await fetch(renditionSrc(d.itemId,d.contentDigest),{credentials:"same-origin",cache:"no-store"});if(page.ok)digest=await sha256Hex(await page.text());}catch{/* shown as not verified */}
  if(mine!==epoch.current)return;
  setStored(d);setVerified(digest!==null&&digest===d.contentDigest);
 };
 const review=async()=>{
  if(!detail)return;
  const mine=epoch.current;setBusy(true);setNotice("");clear();
  try{
   if(detail.status==="DOCUMENT_SIGNED"){
    const c=await call<Stored>("M31/documents/"+detail.itemId+"/content");
    if(mine!==epoch.current)return;
    if(!c.contentDigest||c.contentDigest===detail.contentDigest)setNotice(t.document_amendment_not_stored);
    else await show(mine,c);
   }else await show(mine,await call<Stored>("M31/documents/"+detail.itemId+"/signing-reviews",{method:"POST",
    body:{expectedVersion:detail.itemVersion,commandId:crypto.randomUUID()}}));
  }catch(e){if(mine===epoch.current)setNotice(t.notOpened+failure(e));}
  finally{setBusy(false);}
 };
 /** A command whose answer was lost is repeated with the same id, so it is never recorded twice. */
 const send=async(path:string,fields:Record<string,unknown>,done:string)=>{
  if(!stored)return;
  const mine=epoch.current,key=JSON.stringify(fields);
  if(pending.current?.path!==path||pending.current.key!==key)pending.current={path,key,commandId:crypto.randomUUID()};
  setBusy(true);setNotice("");
  try{
   await call("M31/documents/"+stored.itemId+path,{method:"POST",body:{...fields,commandId:pending.current.commandId}});
   if(mine!==epoch.current)return;
   await list();await open(stored.itemId);setNotice(done);
  }catch(e){
   if(mine!==epoch.current)return;
   if(uncertainOutcome(e instanceof OperationsError?e.status:0))setNotice(t.signUncertain);
   else{
    const text=t.notRecorded+failure(e);
    if((e as OperationsError).status===409)await open(stored.itemId); // the document or its review is out of date: start again from the server's state
    setNotice(text);
   }
  }finally{setBusy(false);}
 };
 const signing=stored&&stored.status!=="DOCUMENT_SIGNED";
 const ready=!!stored&&verified&&shown&&read&&!!reference.trim();
 return <section className={styles.opsPanel} aria-labelledby="m31-signing-heading" lang={locale}>
  <h2 id="m31-signing-heading">{t.signing}</h2>
  <p>{t.signingIntro}</p>
  <div className={styles.opsToolbar}>
   <label className={styles.opsField}><span>{t.documents}</span>
    <select value={selected} disabled={busy} onFocus={list} onChange={e=>{setNotice("");open(e.target.value);}}><option value="">{t.select}</option>
     {rows.map(r=><option key={r.itemId} value={r.itemId}>{r.title} · {t[r.status]||r.status}</option>)}</select></label>
   {detail&&<button type="button" disabled={busy} onClick={review}>{busy?t.busy:detail.status==="DOCUMENT_SIGNED"?t.openAmendment:t.openForSignature}</button>}
  </div>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
  {stored&&<div>
   <h3>{signing?t.toSign:t.toAmend}</h3>
   <dl><dt>{t.language}</dt><dd>{stored.language==="fr"?"Français":"English"}</dd>
    <dt>{t.digest}</dt><dd style={{overflowWrap:"anywhere"}}>{stored.contentDigest}</dd>
    {signing&&stored.amendmentReason&&<><dt>{t.amendmentReason}</dt><dd>{stored.amendmentReason}</dd><dt>{t.previousRef}</dt><dd>{stored.previousRef}</dd></>}</dl>
   <iframe key={stored.itemId+stored.itemVersion} title={t.stored} src={renditionSrc(stored.itemId,stored.contentDigest)} sandbox="" onLoad={()=>setShown(true)} className={styles.opsScreenOnly}
    style={{width:"100%",height:"60vh",border:"1px solid currentColor",background:"#fff"}}/>
   {!verified&&<p role="alert">{t.notVerified}</p>}
   {verified&&<form onSubmit={e=>{e.preventDefault();if(!ready)return;
    if(signing)send("/signatures",{expectedVersion:stored.itemVersion,contentDigest:stored.contentDigest,signatureRef:reference.trim()},t.signed);
    else send("/amendments",{expectedVersion:stored.itemVersion,amendmentReason:why.trim(),previousRef:reference.trim()},t.amended);}}>
    <fieldset disabled={busy}>
     <div className={styles.opsFields}>
      {!signing&&<label className={styles.opsField}><span>{t.amendmentReason}</span>
       <input name="amendmentReason" required maxLength={2048} autoComplete="off" value={why} onChange={e=>setWhy(e.target.value)}/></label>}
      <label className={styles.opsField}><span>{signing?t.signatureRefField:t.previousRef}</span>
       <input name="reference" required maxLength={160} autoComplete="off" value={reference} onChange={e=>setReference(e.target.value)}/></label>
     </div>
     <p><label><input type="checkbox" checked={read} disabled={!shown} onChange={e=>setRead(e.target.checked)}/> {signing?t.readToSign:t.readToAmend}</label></p>
     <button type="submit" className={styles.opsPrimary} disabled={!ready||!signing&&!why.trim()}>{busy?t.busy:signing?t.signAction:t.amendAction}</button>
    </fieldset>
   </form>}
  </div>}
  {detail&&<><h3>{t.lineage}</h3>
   <div className={styles.opsTableWrap} role="region" aria-label={t.lineage} tabIndex={0}>
    <table className={styles.opsTable}><thead><tr><th scope="col">{t.version}</th><th scope="col">{t.status}</th><th scope="col">{t.digest}</th><th scope="col">{t.recorded}</th></tr></thead>
     <tbody>{detail.versions.map(v=><tr key={v.documentVersion}><td>{v.documentVersion}</td><td>{t[v.disposition]||v.disposition}</td>
      <td title={v.contentDigest}>{v.contentDigest.slice(0,12)}…</td><td>{new Date(v.recordedAt).toLocaleString(locale)}</td></tr>)}</tbody></table></div></>}
 </section>;
}
