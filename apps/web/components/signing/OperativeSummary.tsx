"use client";
import {FilePen,FilePlus2,PenLine} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {sha256Hex} from "../../lib/forms-and-documents/document-print";
import {attest,operations} from "../../lib/signing/client";
import type {SignatureRow} from "../../lib/signing/strings";
import {SignatureTable,SignerKeys,useSigning,useStaffNames} from "./Signatures";
import {CheckField,Field,FormActions} from "../dashboards/kit";

type Current={version:number;language:string;text:string;contentDigest:string};
type Summary={surgeonId:string;mine:boolean;canPrepare:boolean;current:Current|null;signatures:SignatureRow[]};
/** M14-S05: the exact operative summary of print P13, its versions and the signature of the responsible surgeon. */
export function OperativeSummary({caseId}:{caseId:string}){
 const {locale,t,busy,notice,run}=useSigning();
 const [data,setData]=useState<Summary|null>(null);
 const [matches,setMatches]=useState(false);
 const [read,setRead]=useState(false);
 const [language,setLanguage]=useState<string>(locale);
 const [amendment,setAmendment]=useState("");
 const who=useStaffNames();
 const path="M14/cases/"+caseId+"/operative-summary";
 const load=useCallback(async()=>{
  setRead(false);setMatches(false);
  try{
   const d=await operations<Summary>("M14/cases/"+caseId+"/operative-summary");
   if(!Array.isArray(d.signatures))throw Error();
   // the text on the screen, not a second copy of it, must have the digest that will be signed
   setMatches(!!d.current&&await sha256Hex(d.current.text)===d.current.contentDigest);setData(d);
  }catch{setData(null);}
 },[caseId]);
 useEffect(()=>{void load();},[load]);
 if(!data)return null;
 const c=data.current,version=c?.version??0,signed=data.signatures.some(s=>s.version===version&&s.status==="VALID");
 const taken=data.signatures.some(s=>s.version===version);
 const prepare=async()=>{
  const body={language,expectedVersion:version,...(c?{amendment:amendment.trim()}:{})};
  if(await run("prepare"+JSON.stringify(body),commandId=>operations(path,{...body,commandId}),t.done))setAmendment("");
  await load();
 };
 const sign=async()=>{
  if(!c)return;
  await run("sign"+c.contentDigest,async commandId=>operations(path+"/signatures",{summaryVersion:c.version,contentDigest:c.contentDigest,attestation:await attest(),commandId}),t.done);
  await load();
 };
 return <section className={styles.opsPanel} aria-labelledby="operative-summary" lang={locale}><h5 id="operative-summary">{t.summary}</h5><p>{t.summaryIntro}</p>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
  {!c?<p>{t.noSummary}</p>:<><pre lang={c.language} tabIndex={0} aria-label={t.summary} style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",border:"1px solid currentColor",padding:"1rem"}}>{c.text}</pre>
   <p style={{overflowWrap:"anywhere"}}>{t.version} {c.version} · {t.digest}: {c.contentDigest}</p>
   {!matches&&<p role="alert">{t.digestWrong}</p>}
   {!signed&&<p>{t.unsigned}</p>}
   {!taken&&(data.mine?<><CheckField lang={locale} label={t.readIt} checked={read} onChange={v=>setRead(v&&matches&&!busy)}/>
    <button type="button" className={styles.opsPrimary} disabled={busy||!read||!matches} onClick={()=>void sign()}><PenLine aria-hidden="true"/>{busy?t.busy:t.signSummary}</button></>
    :<p style={{overflowWrap:"anywhere"}}>{t.onlySurgeon}{who(data.surgeonId)}</p>)}</>}
  {data.canPrepare&&<form className="form-stack" onSubmit={e=>{e.preventDefault();void prepare();}}><fieldset className="form-section" disabled={busy}><legend>{c?t.amend:t.prepare}</legend>
   <Field label={t.language} lang={locale}><select value={language} onChange={e=>setLanguage(e.target.value)}><option value="en">English</option><option value="fr">Français</option></select></Field>
   {c&&<Field label={t.amendment} lang={locale}><textarea required maxLength={2000} rows={3} value={amendment} onChange={e=>setAmendment(e.target.value)}/></Field>}
   <FormActions primary={c?t.amend:t.prepare} busyLabel={t.busy} busy={busy} disabled={!!c&&!amendment.trim()} icon={c?<FilePen aria-hidden="true"/>:<FilePlus2 aria-hidden="true"/>}/></fieldset></form>}
  <SignatureTable rows={data.signatures} onRevoked={()=>void load()}/>
  <SignerKeys/>
 </section>;
}
