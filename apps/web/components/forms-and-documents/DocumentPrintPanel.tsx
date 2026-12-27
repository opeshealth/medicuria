"use client";
/** Controlled print of one signed document, inside the archive page. Every copy is first recorded and numbered by the document service; nothing prints
 * without that record. */
import {uuidV4} from "../../lib/uuid";
import {stateLabel} from "../../lib/clinical/server-message";
import {Check,Printer,RotateCcw,X} from "lucide-react";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useRef,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {STRINGS,fill,isRelease,printKinds,printSrc,reason,uncertainOutcome,validPurpose} from "../../lib/forms-and-documents/document-print";
import type {ArchiveDetail,Locale,PrintBody,PrintKind,PrintRelease} from "../../lib/forms-and-documents/document-print";
import {Field,FormSection,InFrontDialog} from "../dashboards/kit";

type Call=<T>(path:string,init?:{method:"POST";body:unknown})=>Promise<T>;
type Props={call:Call;itemId:string;locale:Locale;onChanged:()=>void;attempts:Map<string,PrintBody>};
const status=(e:unknown)=>(e as {status?:number})?.status;

/**
 * M31-S06: one document's version, status, access scope, retention and print history, and the controlled print of its
 * stored signed rendition. Permission, printability, print numbering and idempotency are decided by the server. A print
 * window opens once per recorded print; printing again means recording another numbered copy. A print
 * whose answer was lost stays in `attempts` and is retried with the same command, so it is never counted twice.
 */
export function DocumentPrintPanel({call,itemId,locale,onChanged,attempts}:Props){
 useFacilityProfile();
 const t=STRINGS[locale];
 const [detail,setDetail]=useState<ArchiveDetail|null>(null);
 const [failed,setFailed]=useState(false);
 const [purpose,setPurpose]=useState("");
 const [chosen,setChosen]=useState<PrintKind>("COPY");
 const [confirming,setConfirming]=useState(false);
 const [busy,setBusy]=useState(false);
 const [uncertain,setUncertain]=useState(attempts.has(itemId));
 const [notice,setNotice]=useState("");
 const [release,setRelease]=useState<PrintRelease|null>(null);
 const confirmRef=useRef<HTMLButtonElement>(null);
 const frame=useRef<HTMLIFrameElement>(null);
 const opened=useRef("");
 const base="M31/documents/"+itemId;
 const load=useCallback(async()=>{
  setFailed(false);
  try{setDetail(await call<ArchiveDetail>(base));}
  catch(e){
   setFailed(true);
   // a refusal hides the document; an outage keeps what is already shown, including a print just released
   if(status(e)===401)onChanged();
   else if([403,404].includes(status(e)||0)){setDetail(null);setRelease(null);}
  }
 },[call,base,onChanged]);
 useEffect(()=>{load();},[load]);
 useEffect(()=>{if(confirming)confirmRef.current?.focus();},[confirming]);
 const openPrint=()=>{
  const view=frame.current?.contentWindow;
  try{
   if(!release||!view||view.document.body.dataset.printRelease!==release.printId)throw Error();
   if(opened.current===release.printId)return;
   opened.current=release.printId;
   // once the print window closes the page is taken away: a further paper copy needs its own recorded number
   view.addEventListener("afterprint",()=>setRelease(r=>r?.printId===release.printId?null:r));
   setNotice(fill(t.done,{n:String(release.printSequence),c:String(release.copyNumber)}));
   view.focus();view.print();
  }catch{setNotice(t.renderFailed);}
 };
 /** Records one print. With an uncertain answer the very same command is kept for the retry, so a copy is never counted twice; a definite refusal drops
  * it. */
 const send=async(body:PrintBody)=>{
  setBusy(true);setNotice("");setRelease(null);attempts.set(itemId,body);
  try{
   const result=await call<unknown>(base+"/print-releases",{method:"POST",body});
   if(!isRelease(result,itemId,body,detail?.contentDigest??null))throw Error();
   attempts.delete(itemId);setUncertain(false);setPurpose("");setRelease(result);
   await load();
  }catch(e){
   if(uncertainOutcome(status(e))){setUncertain(true);setNotice(t.uncertain);}
   else{attempts.delete(itemId);setUncertain(false);setNotice(t.notDone+reason(e instanceof Error?e.message:"",t));await load();}
  }finally{setConfirming(false);setBusy(false);}
 };
 const outage=failed&&<p role="alert">{t.unavailable} <button type="button" onClick={()=>load()}><RotateCcw aria-hidden="true"/>{t.retry}</button></p>;
 if(!detail)return outage||<p role="status">{t.loading}</p>;
 const kinds=printKinds(detail.prints.some(p=>p.documentVersion===detail.documentVersion&&p.printKind));
 const kind=kinds.includes(chosen)?chosen:kinds[0];
 const mayPrint=detail.accessScope.canPrint&&!detail.printRefusal;
 const when=(v:string|null)=>v?showTime(v):"—";
 const pending=attempts.get(itemId);
 return <section aria-labelledby="m31-print-heading">
  <h2 id="m31-print-heading">{detail.title}</h2>
  {outage}
  <dl className={styles.opsDetails}>
   <div><dt>{t.version}</dt><dd>{detail.documentVersion??"—"}</dd></div>
   <div><dt>{t.status}</dt><dd>{t[detail.status]||stateLabel(detail.status,locale)}</dd></div>
   <div><dt>{t.language}</dt><dd>{detail.language==="fr"?"Français":detail.language==="en"?"English":"—"}</dd></div>
   <div><dt>{t.access}</dt><dd>{t.accessText} {detail.accessScope.canPrint?t.canPrint:t.cannotPrint}</dd></div>
   <div><dt>{t.retention}</dt><dd>{detail.retentionCode||"—"}{detail.retentionPeriodMonths?" · "+detail.retentionPeriodMonths+" "+t.months:""}{detail.retentionBasisRef?" · "+t.basis+" "+detail.retentionBasisRef:""}</dd></div>
   <div><dt>{t.reviewAt}</dt><dd>{when(detail.retentionReviewAt)}</dd></div>
   <div><dt>{t.signature}</dt><dd>{detail.signatureRef||"—"}</dd></div>
   <div><dt>{t.signedAt}</dt><dd>{when(detail.signedAt)}</dd></div>
   <div><dt>{t.digest}</dt><dd>{detail.contentDigest||"—"}</dd></div>
   <div><dt>{t.printCount}</dt><dd>{detail.printCount}</dd></div>
   <div><dt>{t.lastPrint}</dt><dd>{when(detail.lastPrintedAt)}</dd></div>
  </dl>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
  {detail.printRefusal&&<p role="alert">{t.refused}{reason(detail.printRefusal,t)}</p>}
  {uncertain&&pending&&<p><button type="button" className={styles.opsPrimary} disabled={busy} onClick={()=>send(pending)}><RotateCcw aria-hidden="true"/>{busy?t.busy:t.retrySame}</button></p>}
  {mayPrint&&!uncertain&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(validPurpose(purpose))setConfirming(true);}}>
   <FormSection legend={t.action} columns={2}>
    <Field lang={locale} label={t.kind}>
     <select value={kind} disabled={busy||confirming||kinds.length===1} onChange={e=>setChosen(e.target.value as PrintKind)}>
      {kinds.map(k=><option key={k} value={k}>{t[k]}</option>)}</select></Field>
    <Field lang={locale} label={t.purpose}>
     <input name="printPurpose" type="text" required aria-required="true" maxLength={2048} autoComplete="off" list="print-purposes" value={purpose} onChange={e=>setPurpose(e.target.value)} disabled={busy||confirming}/></Field>
    <datalist id="print-purposes">{(detail.printPurposes??[]).map(p=><option key={p.code} value={locale==="fr"?p.fr:p.en}/>)}</datalist>
   </FormSection>
   {!confirming&&<button type="submit" className={styles.opsPrimary} disabled={busy||!validPurpose(purpose)}><Printer aria-hidden="true"/>{t.action}</button>}
   <InFrontDialog open={confirming} onClose={()=>setConfirming(false)} title={t.confirmTitle} icon={Printer} size="simple" lang={locale==="fr"?"fr":"en"} busy={busy} initialFocus={confirmRef}
    footer={<><button type="button" className="button-secondary" disabled={busy} onClick={()=>setConfirming(false)}><X aria-hidden="true"/>{t.cancel}</button>
     <button type="button" ref={confirmRef} className="button-primary" disabled={busy} onClick={()=>send({documentVersion:detail.documentVersion!,expectedVersion:detail.itemVersion,
      printPurpose:purpose.trim(),printKind:kind,commandId:uuidV4()})}><Check aria-hidden="true"/>{busy?t.busy:t.confirm}</button></>}>
    <p>{fill(t.confirmBody,{v:String(detail.documentVersion),lang:detail.language==="fr"?"français":"English",kind:t[kind]})}</p>
   </InFrontDialog>
  </form>}
  {release&&<div>
   <iframe key={release.printId} ref={frame} title={t.frame} src={printSrc(release.itemId,release.printId)} sandbox="allow-same-origin allow-modals" onLoad={openPrint} className={styles.opsScreenOnly}
    style={{width:"100%",height:"60vh",border:"1px solid currentColor",background:"#fff"}}/>
  </div>}
  <h3>{t.prior}</h3>
  {detail.prints.length===0?<p>{t.noPrints}</p>:
   <div className={styles.opsTableWrap} role="region" aria-label={t.prior} tabIndex={0}>
    <table className={styles.opsTable}><thead><tr><th scope="col">{t.sequence}</th><th scope="col">{t.version}</th><th scope="col">{t.kind}</th>
     <th scope="col">{t.purposeHead}</th><th scope="col">{t.by}</th><th scope="col">{t.printedAt}</th></tr></thead>
     <tbody>{detail.prints.map(p=><tr key={p.printId}><td>{p.printSequence}</td><td>{p.documentVersion}</td>
      <td>{p.printKind?t[p.printKind]+" · "+t.copyNo+" "+p.copyNumber:"—"}</td><td>{p.purpose}</td><td>{/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(p.printedBy)?(locale==="fr"?"Membre du personnel":"Staff member"):p.printedBy}</td><td>{when(p.printedAt)}</td></tr>)}</tbody></table></div>}
  <h3>{t.lineage}</h3>
  <div className={styles.opsTableWrap} role="region" aria-label={t.lineage} tabIndex={0}>
   <table className={styles.opsTable}><thead><tr><th scope="col">{t.version}</th><th scope="col">{t.status}</th><th scope="col">{t.language}</th>
    <th scope="col">{t.retention}</th><th scope="col">{t.digest}</th><th scope="col">{t.recorded}</th></tr></thead>
    <tbody>{detail.versions.map(v=><tr key={v.documentVersion}><td>{v.documentVersion}</td><td>{t[v.disposition]||v.disposition}</td><td>{v.language||"—"}</td>
     <td>{v.retentionCode||"—"}</td><td title={v.contentDigest}>{v.contentDigest.slice(0,12)}…</td><td>{when(v.recordedAt)}</td></tr>)}</tbody></table></div>
 </section>;
}
