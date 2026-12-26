"use client";
/** Signing and countersigning of a document (M31-S05). The person signs the stored bytes the document service hands over, after reading them here, and
 * never a text made by the browser. */
import {uuidV4} from "../../lib/uuid";
import {stateLabel} from "../../lib/clinical/server-message";
import {FileSearch,PenLine} from "lucide-react";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useRef,useState} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import styles from "../../app/workforce/operations/operations.module.css";
import {STRINGS,reason,renditionSrc,sha256Hex,uncertainOutcome} from "../../lib/forms-and-documents/document-print";
import type {ArchiveDetail,ArchiveRow} from "../../lib/forms-and-documents/document-print";
import {OperationsError,call,callOnce} from "./TemplateFrame";
import {Field,FormSection,RequiredNote} from "../dashboards/kit";
import {UnreadList} from "../app-shell/ListRead";
import {SignatureTable,SignerKeys} from "../signing/Signatures";
import {SigningSettings} from "../signing/SigningSettings";
import {STRINGS as SIGNING} from "../../lib/signing/strings";
import type {SignatureRow} from "../../lib/signing/strings";
import {attest} from "../../lib/signing/client";

/** What the server handed over: the stored bytes to sign, or the stored amended content of a signed document. */
type Stored={itemId:string;itemVersion:number;status:string;contentDigest:string;language:"en"|"fr";amendmentReason?:string;previousRef?:string};
type Pending={path:string;key:string;commandId:string};
/**
 * M31-S05: the signer opens the exact stored document (recorded by the server), this browser recomputes the SHA-256 of the
 * bytes it displays, and only those bytes can be signed. An amendment takes its digest from the stored content; none is typed.
 */
/** `initial`: the document a list or a link already named; it opens without being chosen again. `onChanged`: the list beside it is read again. */
export function DocumentSigningPanel({initial="",onChanged}:{initial?:string;onChanged?:()=>void}){
 useFacilityProfile();
 const [locale]=useShellLanguage();
 const t=STRINGS[locale],n=SIGNING[locale];
 const [rows,setRows]=useState<ArchiveRow[]>([]);
 const [listFailure,setListFailure]=useState<{status:number;code:string}|null>(null);
 const [selected,setSelected]=useState("");
 const [detail,setDetail]=useState<ArchiveDetail|null>(null);
 const [stored,setStored]=useState<Stored|null>(null);
 const [verified,setVerified]=useState(false);
 const [shown,setShown]=useState(false);
 const [read,setRead]=useState(false);
 const [reference,setReference]=useState("");
 const [why,setWhy]=useState("");
 const [countersigning,setCountersigning]=useState(false);
 const [signatures,setSignatures]=useState<SignatureRow[]>([]),[reasons,setReasons]=useState<string[]|undefined>();
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const pending=useRef<Pending|null>(null);
 const epoch=useRef(0);
 const list=useCallback(async()=>{
  try{setRows(await call<ArchiveRow[]>("M31/documents?limit=100"));setListFailure(null);}
  catch(e){setRows([]);setListFailure({status:e instanceof OperationsError?e.status:0,code:e instanceof Error?e.message:""});}
 },[]);
 useEffect(()=>{list();},[list]);
 const clear=()=>{setCountersigning(false);setStored(null);setVerified(false);setShown(false);setRead(false);setReference("");setWhy("");};
 const failure=(e:unknown)=>{const c=e instanceof Error?e.message:"";return !t[c]&&n[c]?n[c]:reason(c,t);};
 const open=useCallback(async(id:string)=>{
  const mine=++epoch.current;
  setSelected(id);setDetail(null);setSignatures([]);pending.current=null;clear();
  if(!id)return;
  try{const d=await call<ArchiveDetail>("M31/documents/"+id);if(mine===epoch.current)setDetail(d);
   const found=await call<{signatures:SignatureRow[];revocationReasons?:string[]}>("M31/documents/"+id+"/signatures").catch(()=>null);if(mine===epoch.current){setSignatures(found?.signatures??[]);setReasons(found?.revocationReasons);}}
  catch(e){if(mine===epoch.current)setNotice(reason(e instanceof Error?e.message:"",STRINGS[locale]));}
 },[locale]);
 useEffect(()=>{if(initial)void open(initial);},[initial]);// eslint-disable-line react-hooks/exhaustive-deps -- a change of language does not open it again
 const show=async(mine:number,d:Stored)=>{
  // hash what the frame will load, not a second copy of it
  let digest:string|null=null;
  try{const page=await fetch(renditionSrc(d.itemId,d.contentDigest),{credentials:"same-origin",cache:"no-store"});if(page.ok)digest=await sha256Hex(await page.text());}catch{/* shown as not verified */}
  if(mine!==epoch.current)return;
  setStored(d);setVerified(digest!==null&&digest===d.contentDigest);
 };
 /** Opens the stored document for reading before it is signed. For a signed document it opens the amended content, and says so when there is none. */
 const review=async()=>{
  if(!detail)return;
  const mine=epoch.current;setBusy(true);setNotice("");clear();
  try{
   if(detail.status==="DOCUMENT_SIGNED"){
    const c=await call<Stored>("M31/documents/"+detail.itemId+"/content");
    if(mine!==epoch.current)return;
    if(!c.contentDigest||c.contentDigest===detail.contentDigest)setNotice(t.document_amendment_not_stored);
    else await show(mine,c);
   }else await show(mine,await callOnce<Stored>("M31/documents/"+detail.itemId+"/signing-reviews",{method:"POST",
    body:{expectedVersion:detail.itemVersion,commandId:uuidV4()}}));
  }catch(e){if(mine===epoch.current)setNotice(t.notOpened+failure(e));}
  finally{setBusy(false);}
 };
 /** Opens the document for the second signature. */
 const reviewCounter=async()=>{
  if(!detail)return;
  const mine=epoch.current;setBusy(true);setNotice("");clear();
  try{
   const d=await callOnce<Stored>("M31/documents/"+detail.itemId+"/countersigning-reviews",{method:"POST",body:{expectedVersion:detail.itemVersion,commandId:uuidV4()}});
   if(mine===epoch.current)setCountersigning(true);
   await show(mine,d);
  }catch(e){if(mine===epoch.current)setNotice(t.notOpened+failure(e));}
  finally{setBusy(false);}
 };
 /** The attestation is fetched for this one request and is not part of what makes a repeat the same command. */
 const native=async()=>{
  if(!stored)return;
  const mine=epoch.current;let attestation:string;setBusy(true);setNotice("");
  try{attestation=await attest();}catch(e){if(mine===epoch.current)setNotice(t.notRecorded+failure(e));setBusy(false);return;}
  if(mine===epoch.current)await send(countersigning?"/countersignatures":"/native-signatures",{expectedVersion:stored.itemVersion,contentDigest:stored.contentDigest},countersigning?n.countersigned:n.signedNative,{attestation});
 };
 /** A command whose answer was lost is repeated with the same id, so it is never recorded twice. */
 const send=async(path:string,fields:Record<string,unknown>,done:string,fresh:Record<string,unknown>={})=>{
  if(!stored)return;
  const mine=epoch.current,key=JSON.stringify(fields);
  if(pending.current?.path!==path||pending.current.key!==key)pending.current={path,key,commandId:uuidV4()};
  setBusy(true);setNotice("");
  try{
   await call("M31/documents/"+stored.itemId+path,{method:"POST",body:{...fields,...fresh,commandId:pending.current.commandId}});
   if(mine!==epoch.current)return;
   await list();await open(stored.itemId);setNotice(done);onChanged?.();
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
 const signing=stored&&!countersigning&&stored.status!=="DOCUMENT_SIGNED";
 const ready=!!stored&&verified&&shown&&read&&!!reference.trim();
 return <section className={styles.opsPanel} aria-labelledby="m31-signing-heading" lang={locale}>
  <h2 id="m31-signing-heading">{t.signing}</h2>
  <p>{t.signingIntro}</p>
  <div className={styles.opsToolbar}>
   <label className={styles.opsField}><span>{t.documents}</span>
    <select value={selected} disabled={busy} onFocus={list} onChange={e=>{setNotice("");open(e.target.value);}}><option value="">{t.select}</option>
     {rows.map(r=><option key={r.itemId} value={r.itemId}>{r.title} · {t[r.status]||stateLabel(r.status,locale)}</option>)}</select></label>
   {detail&&<button type="button" disabled={busy} onClick={review}><FileSearch aria-hidden="true"/>{busy?t.busy:detail.status==="DOCUMENT_SIGNED"?t.openAmendment:t.openForSignature}</button>}
   {detail?.status==="DOCUMENT_SIGNED"&&<button type="button" disabled={busy} onClick={reviewCounter}><FileSearch aria-hidden="true"/>{n.openCountersign}</button>}
  </div>
  {listFailure&&<UnreadList failure={listFailure} reading={false}/>}
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
  {stored&&<div>
   <h3>{countersigning?n.toCountersign:signing?t.toSign:t.toAmend}</h3>
   <dl><dt>{t.language}</dt><dd>{stored.language==="fr"?"Français":"English"}</dd>
    <dt>{t.digest}</dt><dd style={{overflowWrap:"anywhere"}}>{stored.contentDigest}</dd>
    {signing&&stored.amendmentReason&&<><dt>{t.amendmentReason}</dt><dd>{stored.amendmentReason}</dd><dt>{t.previousRef}</dt><dd>{stored.previousRef}</dd></>}</dl>
   <iframe key={stored.itemId+stored.itemVersion} title={t.stored} src={renditionSrc(stored.itemId,stored.contentDigest)} sandbox="" onLoad={()=>setShown(true)} className={styles.opsScreenOnly}
    style={{width:"100%",height:"60vh",border:"1px solid currentColor",background:"#fff"}}/>
   {!verified&&<p role="alert">{t.notVerified}</p>}
   {verified&&(signing||countersigning)&&<p><label><input type="checkbox" name="readNative" checked={read} disabled={!shown||busy} onChange={e=>setRead(e.target.checked)}/> {t.readToSign}</label>{" "}
    <button type="button" className={styles.opsPrimary} disabled={busy||!shown||!read} onClick={()=>void native()}><PenLine aria-hidden="true"/>{busy?t.busy:countersigning?n.countersign:n.signNative}</button></p>}
   {verified&&!countersigning&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ready)return;
    if(signing)send("/signatures",{expectedVersion:stored.itemVersion,contentDigest:stored.contentDigest,signatureRef:reference.trim()},t.signed);
    else send("/amendments",{expectedVersion:stored.itemVersion,amendmentReason:why.trim(),previousRef:reference.trim()},t.amended);}}>
    <fieldset disabled={busy} className="form-stack" style={{border:0,padding:0,minWidth:0}}>
     <RequiredNote lang={locale}/>
     <FormSection legend={signing?t.signAction:t.amendAction} columns={2}>
      {!signing&&<Field lang={locale} label={t.amendmentReason} required>
       <input name="amendmentReason" maxLength={2048} autoComplete="off" value={why} onChange={e=>setWhy(e.target.value)}/></Field>}
      <Field lang={locale} label={signing?t.signatureRefField:t.previousRef} required>
       <input name="reference" maxLength={160} autoComplete="off" value={reference} onChange={e=>setReference(e.target.value)}/></Field>
      {!signing&&<div className="field-check"><label><input type="checkbox" checked={read} disabled={!shown} onChange={e=>setRead(e.target.checked)}/> <span>{t.readToAmend}</span></label></div>}
     </FormSection>
     <button type="submit" className={styles.opsPrimary} disabled={!ready||!signing&&!why.trim()}><PenLine aria-hidden="true"/>{busy?t.busy:signing?t.signAction:t.amendAction}</button>
    </fieldset>
   </form>}
  </div>}
  {detail&&<><h3>{t.lineage}</h3>
   <div className={styles.opsTableWrap} role="region" aria-label={t.lineage} tabIndex={0}>
    <table className={styles.opsTable}><thead><tr><th scope="col">{t.version}</th><th scope="col">{t.status}</th><th scope="col">{t.digest}</th><th scope="col">{t.recorded}</th></tr></thead>
     <tbody>{detail.versions.map(v=><tr key={v.documentVersion}><td>{v.documentVersion}</td><td>{t[v.disposition]||v.disposition}</td>
      <td title={v.contentDigest}>{v.contentDigest.slice(0,12)}…</td><td>{showTime(v.recordedAt)}</td></tr>)}</tbody></table></div>
   <SignatureTable rows={signatures} reasons={reasons} onRevoked={()=>void open(detail.itemId)}/></>}
  <SignerKeys/>
  <SigningSettings/>
 </section>;
}
