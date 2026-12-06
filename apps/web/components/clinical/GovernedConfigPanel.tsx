"use client";
import {useState} from "react";
import {useOpsLang} from "../OpsLang";
import {Check,Eye,FilePlus2} from "lucide-react";

/**
 * Maker-checker screen for governed configuration. A maker proposes a DRAFT as hospital-supplied JSON; a different person reads that
 * DRAFT and approves it. Nothing here supplies clinical values, and the server enforces that the checker is not the maker.
 */
type Mode="safety"|"policy";
const TEXT={
 en:{title:"Governed configuration (maker-checker)",safety:"Safety configuration kind",policy:"Administration policy",payload:"Configuration payload (JSON, supplied by the hospital)",
  evidence:"Approval evidence reference",propose:"Propose draft",version:"Draft version",read:"Read draft",approve:"Approve this draft",proposedBy:"Proposed by",status:"Status",invalidJson:"The payload must be a JSON object.",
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
async function call<T>(path:string,method:"GET"|"POST",body?:unknown):Promise<T>{
 const res=await fetch(path,{method,credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json",...(method==="POST"?{"Content-Type":"application/json","x-synq-ops-csrf":csrf()}:{})},...(method==="POST"?{body:JSON.stringify(body)}:{})});
 const value=await res.json().catch(()=>null) as {code?:string}|null;
 if(!res.ok)throw new Error(value?.code||"request_failed");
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
 const run=async(work:()=>Promise<void>)=>{setBusy(true);setNotice("");try{await work();}catch(e){setNotice(L.refused+(e instanceof Error?e.message.replaceAll("_"," "):""));}finally{setBusy(false);}};
 const propose=()=>run(async()=>{
  let parsed:unknown;
  try{parsed=JSON.parse(payload);}catch{setNotice(L.invalidJson);return;}
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed)){setNotice(L.invalidJson);return;}
  const r=await call<{version?:number;policyVersion?:number}>(base,"POST",{commandId:crypto.randomUUID(),evidenceRef:evidence.trim(),payload:parsed});
  const v=String(r.version??r.policyVersion);
  setVersion(v);setNotice(L.done+v);
 });
 const read=()=>run(async()=>{setDraft(await call<Draft>(base+"/"+encodeURIComponent(version.trim()),"GET"));});
 const approve=()=>run(async()=>{await call(base+"/"+encodeURIComponent(version.trim())+"/approve","POST",{commandId:crypto.randomUUID()});setDraft(null);setNotice(L.approved);});
 const action={display:"inline-flex",alignItems:"center",gap:"var(--space-2)"} as const;
 const needsKind=mode==="safety"&&!kind.trim();
 return <section aria-labelledby="governed-config-title" lang={lang}>
  <h2 id="governed-config-title">{L.title}</h2>
  <p>{L.warn}</p>
  {mode==="safety"?<label>{L.safety}<input value={kind} maxLength={40} onChange={e=>setKind(e.target.value.toUpperCase())}/></label>:<p>{L.policy}</p>}
  <label>{L.payload}<textarea rows={8} value={payload} onChange={e=>setPayload(e.target.value)}/></label>
  <label>{L.evidence}<input value={evidence} maxLength={128} onChange={e=>setEvidence(e.target.value)}/></label>
  <button type="button" disabled={busy||needsKind||!payload.trim()||!evidence.trim()} onClick={()=>void propose()} style={action}><FilePlus2 className="icon-md" aria-hidden="true"/>{L.propose}</button>
  <hr/>
  <label>{L.version}<input value={version} inputMode="numeric" maxLength={9} onChange={e=>setVersion(e.target.value)}/></label>
  <button type="button" disabled={busy||needsKind||!version.trim()} onClick={()=>void read()} style={action}><Eye className="icon-md" aria-hidden="true"/>{L.read}</button>
  {draft&&<div>
   <p>{L.status}: {draft.status} · {L.proposedBy}: {draft.proposedBy} · {L.evidence}: {draft.evidenceRef}</p>
   <pre style={{maxWidth:"100%",overflowX:"auto"}}>{JSON.stringify(draft.payload,null,2)}</pre>
   <button type="button" disabled={busy} onClick={()=>void approve()} style={action}><Check className="icon-md" aria-hidden="true"/>{L.approve}</button>
  </div>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
