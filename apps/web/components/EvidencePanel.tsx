"use client";
import {facilityInputToIso} from "./dashboards/kit";
import {showTime} from "../lib/facility-profile";
import {uuidV4} from "../lib/uuid";
import {serverMessage,stateLabel} from "../lib/clinical/server-message";
import {useCallback,useEffect,useRef,useState} from "react";
import {UnreadList,type ReadFailure} from "./app-shell/ListRead";
import {codeLabel,useT} from "./OpsLang";
import {Check,FileUp,Send,ShieldCheck,X} from "lucide-react";
import {FacilityDateTimeInput,Field,FormActions,FormError,FormSection,RequiredNote} from "./dashboards/kit";
import {digestFile} from "../lib/evidence/client";
import {useStaffDirectory} from "../lib/hr/staff-directory";
import {useStaffNames} from "./notes/use-staff-names";
import secondary from "./shared-pickers/actions.module.css";
import styles from "../app/workforce/operations/operations.module.css";

/**
 * Two-person evidence issuance on an operations record. One authorized person records a claim about an external artifact, a different
 * one issues or rejects it, and the server refuses the maker of the record and the requester. Issuing attests that two people reviewed
 * the reference; it verifies no signature and inspects no artifact, and the panel says so.
 */
export const EVIDENCE_MODULES=new Set(["M21","M22","M23","M25","M29","M31"]);
/** Evidence the server consumes outside the state machine: same map as EvidenceIssuanceService.DIRECT_ACTIONS. */
const DIRECT:Record<string,{action:string;evidence:string}[]>={
 M22:[{action:"RECEIVE_STOCK",evidence:"stock_receipt"},{action:"RETURN_STOCK",evidence:"stock_return"}],
 M23:[{action:"RECORD_CALIBRATION",evidence:"calibration_safe"}]
};
type Step={from:string;action:string;evidence?:string};
type Request={request_id:string;for_action:string;evidence_kind:string;external_ref:string;issuer_ref:string;digest_sha256:string;
 valid_from:string;valid_until:string;requested_by:string;state:string;decided_by:string|null;decision_reason:string|null};
type Call=<T>(path:string,init?:{method?:"POST";body?:unknown})=>Promise<T>;
const TEXT={
 en:{title:"Evidence issuance",caveat:"Issuing attests that two authorized people reviewed this reference. It does not verify a signature or inspect the document.",
  none:"No step of this record currently needs evidence.",action:"Step needing evidence",ref:"Document reference",issuer:"Issuing authority reference",
  digest:"Source document",from:"Valid from",until:"Valid until",request:"Request evidence",requests:"Requests",noRequests:"No evidence requests for this record.",
  reason:"Reason (required to reject)",issue:"Issue evidence",reject:"Reject",state:"State",denied:"You do not have permission to view evidence for this record.",
  invalid:"Enter a reference, choose the source document and give a validity period ending in the future.",recorded:"Saved.",failed:"Refused: ",rejectReason:"A reason is required to reject.",
  file:"Choose the scanned or electronic document. The server reads it once to compute its fingerprint and does not keep it.",reading:"Reading the document…",
  fingerprinted:"Fingerprint computed by the server from",bytes:"bytes",fileFailed:"The document could not be read. Choose it again.",technical:"Technical details",fingerprint:"Fingerprint (SHA-256)",
  review:"Check before issuing",requestedBy:"Requested by",unknownPerson:"Staff member (name not available)",validity:"Valid",
  confirmText:"I checked this document reference and issuing authority against the source document, and I did not request it.",confirmIssue:"Confirm and issue",cancel:"Cancel"},
 fr:{title:"Émission de preuves",caveat:"L'émission atteste que deux personnes habilitées ont examiné cette référence. Elle ne vérifie aucune signature et n'inspecte pas le document.",
  none:"Aucune étape de cet enregistrement ne requiert actuellement de preuve.",action:"Étape nécessitant une preuve",ref:"Référence du document",issuer:"Référence de l'autorité émettrice",
  digest:"Document source",from:"Valide à partir du",until:"Valide jusqu'au",request:"Demander la preuve",requests:"Demandes",noRequests:"Aucune demande de preuve pour cet enregistrement.",
  reason:"Motif (obligatoire pour rejeter)",issue:"Émettre la preuve",reject:"Rejeter",state:"État",denied:"Vous n'êtes pas autorisé à consulter les preuves de cet enregistrement.",
  invalid:"Saisissez une référence, choisissez le document source et indiquez une période de validité se terminant dans le futur.",recorded:"Enregistré.",failed:"Refusé : ",rejectReason:"Un motif est obligatoire pour rejeter.",
  file:"Choisissez le document numérisé ou électronique. Le serveur le lit une fois pour calculer son empreinte et ne le conserve pas.",reading:"Lecture du document…",
  fingerprinted:"Empreinte calculée par le serveur à partir de",bytes:"octets",fileFailed:"Le document n'a pas pu être lu. Choisissez-le à nouveau.",technical:"Détails techniques",fingerprint:"Empreinte (SHA-256)",
  review:"Vérifier avant d'émettre",requestedBy:"Demandée par",unknownPerson:"Membre du personnel (nom indisponible)",validity:"Validité",
  confirmText:"J'ai vérifié cette référence et l'autorité émettrice auprès du document source, et je ne suis pas l'auteur de la demande.",confirmIssue:"Confirmer et émettre",cancel:"Annuler"}
} as const;
const REF=/^[A-Za-z0-9_.:\/-]{1,160}$/;
const iso=(value:string)=>{const d=new Date(facilityInputToIso(value));return Number.isNaN(d.getTime())?null:d.toISOString();};

/**
 * The evidence requests of one record, with the form to ask for one and the decision of a second person. The maker of the request cannot decide it;
 * the service refuses that.
 */
export function EvidencePanel({call,moduleId,itemId,status,version,steps}:{call:Call;moduleId:string;itemId:string;status:string;version:number;steps:Step[]}){
 const {lang,t}=useT();
 const L=TEXT[lang];
 const options=[...steps.filter(s=>s.from===status&&s.evidence).map(s=>({action:s.action,evidence:s.evidence as string})),...(DIRECT[moduleId]||[])];
 const [rows,setRows]=useState<Request[]|null>(null);
 const [denied,setDenied]=useState(false),[failure,setFailure]=useState<ReadFailure|null>(null);
 const [notice,setNotice]=useState(""),[problem,setProblem]=useState("");
 const [busy,setBusy]=useState(false);
 const [form,setForm]=useState({choice:"",ref:"",issuer:"",digest:"",from:"",until:""});
 const [reasons,setReasons]=useState<Record<string,string>>({});
 const [file,setFile]=useState<{name:string;size?:number;phase:"reading"|"done"|"failed"}|null>(null);
 const [reviewing,setReviewing]=useState<string|null>(null),[confirmed,setConfirmed]=useState(false);
 const directory=useStaffDirectory(),practitioners=useStaffNames();
 const staffName=(id:string)=>directory.find(id)?.displayName??practitioners.people.find(p=>p.practitionerId.toLowerCase()===id.toLowerCase())?.displayName??L.unknownPerson;
 /** One command id per intent: a retry of the same request or decision reuses it, a different one gets a new id. */
 const keys=useRef(new Map<string,string>());
 const keyFor=(intent:string)=>{let k=keys.current.get(intent);if(!k){k=uuidV4();keys.current.set(intent,k);}return k;};
 const chooseFile=async(chosen:File|undefined)=>{
  setForm(f=>({...f,digest:""}));
  if(!chosen){setFile(null);return;}
  setFile({name:chosen.name,phase:"reading"});
  const r=await digestFile(moduleId as "M21",chosen);
  if(r.ok){setForm(f=>({...f,digest:r.value.sha256}));setFile({name:chosen.name,size:r.value.size,phase:"done"});}
  else setFile({name:chosen.name,phase:"failed"});
 };
 const path=moduleId+"/items/"+itemId+"/evidence-requests";
 const load=useCallback(async()=>{
  try{setRows(await call<Request[]>(path));setDenied(false);setFailure(null);}
  catch(e){const status=(e as {status?:number}).status;if(status===403||status===401)setDenied(true);setRows(null);setFailure({status,code:(e as Error).message});}
 },[call,path]);
 useEffect(()=>{void load();},[load,version]);
 const run=async(work:()=>Promise<unknown>,intent:string)=>{
  setBusy(true);setNotice("");setProblem("");
  try{await work();keys.current.delete(intent);setNotice(L.recorded);setReviewing(null);setConfirmed(false);await load();}
  catch(e){setProblem(L.failed+(e instanceof Error?serverMessage(e.message,lang):""));}
  finally{setBusy(false);}
 };
 const submit=()=>{
  const chosen=options.find(o=>o.action===(form.choice||options[0]?.action));
  const from=iso(form.from),until=iso(form.until);
  if(!chosen||!REF.test(form.ref.trim())||!REF.test(form.issuer.trim())||!/^[0-9a-f]{64}$/.test(form.digest.trim())||!from||!until||Date.parse(until)<=Date.parse(from)||Date.parse(until)<=Date.now()){
   setProblem(L.invalid);return;
  }
  const body={forAction:chosen.action,expectedVersion:version,evidenceKind:chosen.evidence,externalRef:form.ref.trim(),
   issuerRef:form.issuer.trim(),digestSha256:form.digest.trim(),validFrom:from,validUntil:until};
  const intent="request|"+path+"|"+JSON.stringify(body);
  void run(()=>call(path,{method:"POST",body:{...body,commandId:keyFor(intent)}}),intent).then(()=>{if(!keys.current.has(intent)){setForm({choice:"",ref:"",issuer:"",digest:"",from:"",until:""});setFile(null);}});
 };
 const decide=(id:string,decision:"ISSUE"|"REJECT")=>{
  const reason=(reasons[id]||"").trim();
  if(decision==="REJECT"&&!reason){setProblem(L.rejectReason);return;}
  const intent=decision+"|"+id+"|"+reason;
  void run(()=>call(path+"/"+id+"/decision",{method:"POST",body:{decision,reason:reason||null,commandId:keyFor(intent)}}),intent);
 };
 const set=(k:keyof typeof form)=>(e:{target:{value:string}})=>setForm(f=>({...f,[k]:e.target.value}));
 if(denied)return <section aria-label={L.title}><h4>{L.title}</h4><p className={styles.caption}>{L.denied}</p></section>;
 return <section aria-label={L.title}>
  <h4>{L.title}</h4>
  <p className={styles.caption}>{L.caveat}</p>
  {options.length===0?<p>{L.none}</p>:<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();submit();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={L.request} columns={2}>
    <Field label={L.action} lang={lang} required wide><select value={form.choice||options[0].action} onChange={set("choice")}>
     {options.map(o=><option key={o.action} value={o.action}>{codeLabel(t,o.action)} · {stateLabel(o.evidence,lang)}</option>)}</select></Field>
    <Field label={L.ref} lang={lang} required><input value={form.ref} maxLength={160} onChange={set("ref")}/></Field>
    <Field label={L.issuer} lang={lang} required><input value={form.issuer} maxLength={160} onChange={set("issuer")}/></Field>
    <Field label={L.digest} lang={lang} required wide hint={L.file} error={file?.phase==="failed"?L.fileFailed:null}><input type="file" disabled={busy||file?.phase==="reading"} onChange={e=>void chooseFile(e.currentTarget.files?.[0])}/></Field>
    {file?.phase==="reading"&&<p className="field-wide" role="status"><FileUp aria-hidden="true"/> {L.reading}</p>}
    {file?.phase==="done"&&form.digest&&<div className="field-wide"><p role="status"><ShieldCheck aria-hidden="true"/> {L.fingerprinted} {file.name} ({file.size} {L.bytes}).</p>
     <details><summary>{L.technical}</summary><p>{L.fingerprint}: <code>{form.digest}</code></p></details></div>}
    <Field label={L.from} lang={lang} required><FacilityDateTimeInput required lang={lang} value={form.from} onChange={val=>setForm(f=>({...f,from:val}))}/></Field>
    <Field label={L.until} lang={lang} required><FacilityDateTimeInput required lang={lang} value={form.until} onChange={val=>setForm(f=>({...f,until:val}))}/></Field>
   </FormSection>
   <FormActions primary={L.request} icon={<Send aria-hidden="true"/>} busy={busy}/>
  </form>}
  <FormError message={problem}/>
  <h5>{L.requests}</h5>
  {rows===null?<UnreadList failure={failure} reading={!failure}/>:rows.length===0?<p>{L.noRequests}</p>:<ul>{rows.map(r=><li key={r.request_id}>
   <p>{codeLabel(t,r.for_action)} · {stateLabel(r.evidence_kind,lang)} · {r.external_ref} · {L.state}: {codeLabel(t,r.state)}</p>
   {r.decision_reason&&<p className={styles.caption}>{r.decision_reason}</p>}
   {r.state==="PENDING"&&<div className="form-stack">
    <Field label={L.reason} lang={lang}><input maxLength={500} value={reasons[r.request_id]||""} onChange={e=>{const v=e.target.value;setReasons(x=>({...x,[r.request_id]:v}));}}/></Field>
    <div className="form-actions">
     <button type="button" disabled={busy} aria-expanded={reviewing===r.request_id} onClick={()=>{setReviewing(r.request_id);setConfirmed(false);setProblem("");}}><Check aria-hidden="true"/>{L.issue}</button>
     <button type="button" className={secondary.secondary} disabled={busy} onClick={()=>decide(r.request_id,"REJECT")}><X aria-hidden="true"/>{L.reject}</button>
    </div>
    {reviewing===r.request_id&&<section aria-label={L.review}><h6>{L.review}</h6>
     <dl>
      <div><dt>{L.requestedBy}</dt><dd>{staffName(r.requested_by)}</dd></div>
      <div><dt>{L.action}</dt><dd>{codeLabel(t,r.for_action)} · {stateLabel(r.evidence_kind,lang)}</dd></div>
      <div><dt>{L.ref}</dt><dd>{r.external_ref}</dd></div>
      <div><dt>{L.issuer}</dt><dd>{r.issuer_ref}</dd></div>
      <div><dt>{L.validity}</dt><dd>{showTime(r.valid_from)} – {showTime(r.valid_until)}</dd></div>
     </dl>
     <details><summary>{L.technical}</summary><p>{L.fingerprint}: <code>{r.digest_sha256}</code></p></details>
     <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> {L.confirmText}</label>
     <div className="form-actions">
      <button type="button" disabled={busy||!confirmed} aria-busy={busy||undefined} onClick={()=>decide(r.request_id,"ISSUE")}><ShieldCheck aria-hidden="true"/>{L.confirmIssue}</button>
      <button type="button" className={secondary.secondary} disabled={busy} onClick={()=>{setReviewing(null);setConfirmed(false);}}><X aria-hidden="true"/>{L.cancel}</button>
     </div></section>}
   </div>}
  </li>)}</ul>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
