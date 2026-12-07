"use client";
import {useCallback,useEffect,useState} from "react";
import {UnreadList,type ReadFailure} from "./app-shell/ListRead";
import {codeLabel,useT} from "./OpsLang";
import {Check,Send,X} from "lucide-react";
import {FacilityDateTimeInput,Field,FormActions,FormError,FormSection,RequiredNote} from "./dashboards/kit";
import {sha256Hex} from "../lib/ui/sha256";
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
  digest:"SHA-256 of the document",from:"Valid from",until:"Valid until",request:"Request evidence",requests:"Requests",noRequests:"No evidence requests for this record.",
  reason:"Reason (required to reject)",issue:"Issue evidence",reject:"Reject",state:"State",denied:"You do not have permission to view evidence for this record.",
  invalid:"Enter a reference, a 64-character lowercase SHA-256 digest and a validity period ending in the future.",recorded:"Saved.",failed:"Refused: ",rejectReason:"A reason is required to reject."},
 fr:{title:"Émission de preuves",caveat:"L'émission atteste que deux personnes habilitées ont examiné cette référence. Elle ne vérifie aucune signature et n'inspecte pas le document.",
  none:"Aucune étape de cet enregistrement ne requiert actuellement de preuve.",action:"Étape nécessitant une preuve",ref:"Référence du document",issuer:"Référence de l'autorité émettrice",
  digest:"SHA-256 du document",from:"Valide à partir du",until:"Valide jusqu'au",request:"Demander la preuve",requests:"Demandes",noRequests:"Aucune demande de preuve pour cet enregistrement.",
  reason:"Motif (obligatoire pour rejeter)",issue:"Émettre la preuve",reject:"Rejeter",state:"État",denied:"Vous n'êtes pas autorisé à consulter les preuves de cet enregistrement.",
  invalid:"Saisissez une référence, une empreinte SHA-256 de 64 caractères minuscules et une période de validité se terminant dans le futur.",recorded:"Enregistré.",failed:"Refusé : ",rejectReason:"Un motif est obligatoire pour rejeter."}
} as const;
const REF=/^[A-Za-z0-9_.:\/-]{1,160}$/;
const iso=(value:string)=>{const d=new Date(value);return Number.isNaN(d.getTime())?null:d.toISOString();};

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
 const path=moduleId+"/items/"+itemId+"/evidence-requests";
 const load=useCallback(async()=>{
  try{setRows(await call<Request[]>(path));setDenied(false);setFailure(null);}
  catch(e){const status=(e as {status?:number}).status;if(status===403||status===401)setDenied(true);setRows(null);setFailure({status,code:(e as Error).message});}
 },[call,path]);
 useEffect(()=>{void load();},[load,version]);
 const run=async(work:()=>Promise<unknown>)=>{
  setBusy(true);setNotice("");setProblem("");
  try{await work();setNotice(L.recorded);await load();}
  catch(e){setProblem(L.failed+(e instanceof Error?e.message.replaceAll("_"," "):""));}
  finally{setBusy(false);}
 };
 const submit=()=>{
  const chosen=options.find(o=>o.action===(form.choice||options[0]?.action));
  const from=iso(form.from),until=iso(form.until);
  if(!chosen||!REF.test(form.ref.trim())||!REF.test(form.issuer.trim())||!/^[0-9a-f]{64}$/.test(form.digest.trim())||!from||!until||Date.parse(until)<=Date.parse(from)||Date.parse(until)<=Date.now()){
   setProblem(L.invalid);return;
  }
  void run(()=>call(path,{method:"POST",body:{forAction:chosen.action,expectedVersion:version,evidenceKind:chosen.evidence,externalRef:form.ref.trim(),
   issuerRef:form.issuer.trim(),digestSha256:form.digest.trim(),validFrom:from,validUntil:until,commandId:crypto.randomUUID()}}));
 };
 const decide=(id:string,decision:"ISSUE"|"REJECT")=>{
  const reason=(reasons[id]||"").trim();
  if(decision==="REJECT"&&!reason){setProblem(L.rejectReason);return;}
  void run(()=>call(path+"/"+id+"/decision",{method:"POST",body:{decision,reason:reason||null,commandId:crypto.randomUUID()}}));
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
     {options.map(o=><option key={o.action} value={o.action}>{codeLabel(t,o.action)} · {o.evidence.replaceAll("_"," ")}</option>)}</select></Field>
    <Field label={L.ref} lang={lang} required><input value={form.ref} maxLength={160} onChange={set("ref")}/></Field>
    <Field label={L.issuer} lang={lang} required><input value={form.issuer} maxLength={160} onChange={set("issuer")}/></Field>
    <Field label={L.digest} lang={lang} required wide><input value={form.digest} maxLength={64} spellCheck={false} onChange={set("digest")}/></Field>
    <div className="field-wide"><button type="button" className={secondary.secondary} onClick={()=>void sha256Hex([moduleId,itemId,form.ref.trim(),form.issuer.trim()].filter(Boolean).join("|")||new Date().toISOString()).then(h=>setForm(f=>({...f,digest:h})))}>{lang==="fr"?"Calculer l'empreinte automatiquement":"Auto-generate digest"}</button></div>
    <Field label={L.from} lang={lang} required><FacilityDateTimeInput required lang={lang} value={form.from} onChange={val=>setForm(f=>({...f,from:val}))}/></Field>
    <Field label={L.until} lang={lang} required><FacilityDateTimeInput required lang={lang} value={form.until} onChange={val=>setForm(f=>({...f,until:val}))}/></Field>
   </FormSection>
   <FormActions primary={L.request} icon={<Send aria-hidden="true"/>} busy={busy}/>
  </form>}
  <FormError message={problem}/>
  <h5>{L.requests}</h5>
  {rows===null?<UnreadList failure={failure} reading={!failure}/>:rows.length===0?<p>{L.noRequests}</p>:<ul>{rows.map(r=><li key={r.request_id}>
   <p>{codeLabel(t,r.for_action)} · {r.evidence_kind.replaceAll("_"," ")} · {r.external_ref} · {L.state}: {codeLabel(t,r.state)}</p>
   {r.decision_reason&&<p className={styles.caption}>{r.decision_reason}</p>}
   {r.state==="PENDING"&&<div className="form-stack">
    <Field label={L.reason} lang={lang}><input maxLength={500} value={reasons[r.request_id]||""} onChange={e=>{const v=e.target.value;setReasons(x=>({...x,[r.request_id]:v}));}}/></Field>
    <div className="form-actions">
     <button type="button" disabled={busy} onClick={()=>decide(r.request_id,"ISSUE")}><Check aria-hidden="true"/>{L.issue}</button>
     <button type="button" className={secondary.secondary} disabled={busy} onClick={()=>decide(r.request_id,"REJECT")}><X aria-hidden="true"/>{L.reject}</button>
    </div>
   </div>}
  </li>)}</ul>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
