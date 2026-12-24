"use client";
/** Rules of the allergy and medicine-administration services, shown on their configuration screens in the clinical area. One person proposes, another
 * approves; both services refuse the proposer. The content comes from the hospital: nothing clinical is suggested here. */
import {clientIntents,requestIntent} from "../../lib/uuid";
import {useState} from "react";
import {useOpsLang} from "../OpsLang";
import {Check,Eye,FilePlus2} from "lucide-react";
import {Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {StructuredInspector} from "../dashboards/kit";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";

/**
 * Maker-checker screen for governed configuration. A maker proposes a DRAFT as hospital-supplied JSON; a different person reads that
 * DRAFT and approves it. Nothing here supplies clinical values, and the server enforces that the checker is not the maker.
 */
type Mode="safety"|"policy";
const TEXT={
 en:{title:"Governed configuration (maker-checker)",safety:"Safety configuration kind",policy:"Administration policy",payload:"Configuration content (JSON, supplied by the hospital)",
  evidence:"Approval evidence reference",propose:"Propose draft",version:"Draft version",read:"Read draft",approve:"Approve this draft",proposedBy:"Proposed by",status:"Status",invalidJson:"The content must be a JSON object.",
  warn:"No configuration ships with Medicuria. Approval must be a different person from the maker.",done:"Saved. Draft version: ",approved:"Approved.",refused:"Refused: "},
 fr:{title:"Configuration gouvernée (double contrôle)",safety:"Type de configuration de sécurité",policy:"Politique d'administration",payload:"Contenu de la configuration (JSON, fourni par l'hôpital)",
  evidence:"Référence de la preuve d'approbation",propose:"Proposer le brouillon",version:"Version du brouillon",read:"Lire le brouillon",approve:"Approuver ce brouillon",proposedBy:"Proposé par",status:"État",invalidJson:"Le contenu doit être un objet JSON.",
  warn:"Medicuria ne fournit aucune configuration. L'approbateur doit être une personne différente de l'auteur.",done:"Enregistré. Version du brouillon : ",approved:"Approuvé.",refused:"Refusé : "}
} as const;
type Draft={version?:number;policyVersion?:number;status:string;proposedBy:string;evidenceRef:string;payload:unknown};
function csrf(){
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.split("=").slice(1).join("=")):"";
}
/** POST carries ONE command id per intent (path + inputs): a retry after a lost or 5xx answer replays it, a definite answer settles it. */
async function call<T>(path:string,method:"GET"|"POST",body?:Record<string,unknown>):Promise<T>{
 const intent=method==="POST"?requestIntent(method,path,body??{}):"";
 const commandId=method==="POST"?clientIntents.id(intent):"";
 let res:Response;
 try{
  res=await fetch(path,{method,credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json",...(method==="POST"?{"Content-Type":"application/json","Idempotency-Key":commandId,"x-synq-ops-csrf":csrf()}:{})},...(method==="POST"?{body:JSON.stringify({commandId,...body})}:{})});
 }catch{throw new Error("service_unavailable");}
 if(method==="POST")clientIntents.settle(intent,res.status);
 const value=await res.json().catch(()=>null) as {code?:string}|null;
 if(!res.ok)throw new Error(value?.code||"request_failed");
 if(value===null)throw new Error("invalid_response");
 return value as T;
}
export function GovernedConfigPanel({mode}:{mode:Mode}){
 const {lang}=useOpsLang();
 const L=TEXT[lang];
 const [kind,setKind]=useState("");
 const [payload,setPayload]=useState("");
 const [evidence,setEvidence]=useState("");
 const [version,setVersion]=useState("");
 const [draft,setDraft]=useState<Draft|null>(null);
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const base=mode==="safety"?"/api/allergies/config/"+encodeURIComponent(kind):"/api/dose-administration/config/policies";
 const run=async(work:()=>Promise<void>)=>{setBusy(true);setNotice("");try{await work();}catch(e){setNotice(L.refused+(e instanceof Error?serverMessage(e.message,lang):""));}finally{setBusy(false);}};
 const propose=()=>run(async()=>{
  let parsed:unknown;
  try{parsed=JSON.parse(payload);}catch{setNotice(L.invalidJson);return;}
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed)){setNotice(L.invalidJson);return;}
  const r=await call<{version?:number;policyVersion?:number}>(base,"POST",{evidenceRef:evidence.trim(),payload:parsed});
  // Saved only when the service returns the draft version it stored.
  const n=r.version??r.policyVersion;
  if(typeof n!=="number"||!Number.isFinite(n))throw new Error("invalid_response");
  const v=String(n);
  setVersion(v);setNotice(L.done+v);
 });
 const read=()=>run(async()=>{setDraft(await call<Draft>(base+"/"+encodeURIComponent(version.trim()),"GET"));});
 const approve=()=>run(async()=>{
  const path=base+"/"+encodeURIComponent(version.trim());
  await call(path+"/approve","POST",{});setNotice(L.approved);
  // Read the approved draft back so the screen shows the stored state, not the state before approval.
  try{setDraft(await call<Draft>(path,"GET"));}catch{setDraft(null);}
 });
 const needsKind=mode==="safety"&&!kind.trim();
 const icon=(Icon:typeof Check)=><Icon className="icon-md" aria-hidden="true"/>;
 return <section aria-labelledby="governed-config-title" lang={lang} className="content-form">
  <h2 id="governed-config-title">{L.title}</h2>
  <p>{L.warn}</p>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!(busy||needsKind||!payload.trim()||!evidence.trim()))void propose();}}>
   <FormSection legend={L.propose}>
    <RequiredNote lang={lang}/>
    {mode==="safety"?<Field lang={lang} label={L.safety} required><input value={kind} maxLength={40} onChange={e=>{setKind(e.target.value.toUpperCase());setDraft(null);}}/></Field>:<p className="form-note">{L.policy}</p>}
    <Field lang={lang} label={L.payload} required wide><textarea rows={8} value={payload} spellCheck={false} onChange={e=>setPayload(e.target.value)}/></Field>
    <Field lang={lang} label={L.evidence} required><input value={evidence} maxLength={128} onChange={e=>setEvidence(e.target.value)}/></Field>
    <FormActions primary={L.propose} icon={icon(FilePlus2)} busy={busy} disabled={needsKind||!payload.trim()||!evidence.trim()}/>
   </FormSection>
  </form>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!(busy||needsKind||!version.trim()))void read();}}>
   <FormSection legend={L.read}>
    <Field lang={lang} label={L.version} required><input value={version} inputMode="numeric" maxLength={9} onChange={e=>{setVersion(e.target.value);setDraft(null);}}/></Field>
    <FormActions primary={L.read} icon={icon(Eye)} busy={busy} disabled={needsKind||!version.trim()}/>
   </FormSection>
  </form>
  {draft&&<div>
   <p>{L.status}: {stateLabel(draft.status,lang)} · {L.proposedBy}: {draft.proposedBy.slice(0,8)} · {L.evidence}: {draft.evidenceRef}</p>
   <StructuredInspector data={draft.payload} lang={lang} title={L.payload}/>
   <div className="form-actions"><button type="button" disabled={busy} onClick={()=>void approve()}>{icon(Check)}{L.approve}</button></div>
  </div>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
