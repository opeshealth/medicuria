"use client";
import {uuidV4} from "../../lib/uuid";
import {Check,RefreshCw,X} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {operationsRefusalText} from "../../lib/operations/refusals.mjs";
import {intentKey} from "../../lib/operations/intent-call.mjs";
import {StateMessage} from "../dashboards/kit";
import {numberAnswers} from "../settings/ModuleSettingsPanel";
import styles from "../settings/settings.module.css";

/**
 * PA-05: second-person decisions on governed hospital settings (HR M24, nutrition M26). A proposal made in the settings panel does
 * not apply until a different authorised person approves it here. The service decides who may decide (canDecide) and refuses the
 * proposer (approver_must_be_independent); this panel shows who proposed what, the value in force and the proposed value.
 */
type Lang="en"|"fr";
type Proposal={proposalId:string;value:unknown;baseVersion:number;reason:string;proposedBy:string;proposedAt:string;canDecide:boolean};
type Setting={key:string;labelEn:string;labelFr:string;type?:string;min?:number;max?:number;value:unknown;version:number;source?:string;proposal?:Proposal|null};
const TEXT={
 en:{title:"Setting changes waiting for a decision",intro:"A change to a governed setting applies only after a second authorised person approves it. The person who proposed it cannot decide it.",
  none:"No setting change is waiting.",loading:"Loading proposals",denied:"Your role cannot view these settings.",unavailable:"The settings are not available now.",retry:"Try again",refresh:"Refresh",
  current:"In force",proposed:"Proposed",reason:"Reason given",by:"Proposed by",at:"Proposed on",unknown:"Staff member (name not available)",notSet:"Not set",
  note:"Note (required to reject, 5 to 300 characters)",approve:"Approve",reject:"Reject",own:"You proposed this change, or your role cannot decide it. Another authorised person must decide.",
  noteNeeded:"Give a note of at least 5 characters to reject.",done:"Decision recorded.",offline:"No answer from the service. Nothing is confirmed; try again."},
 fr:{title:"Modifications de paramètres en attente de décision",intro:"La modification d'un paramètre encadré ne s'applique qu'après l'approbation d'une seconde personne autorisée. L'auteur de la proposition ne peut pas en décider.",
  none:"Aucune modification n'est en attente.",loading:"Chargement des propositions",denied:"Votre rôle ne permet pas de voir ces paramètres.",unavailable:"Les paramètres ne sont pas disponibles.",retry:"Réessayer",refresh:"Actualiser",
  current:"En vigueur",proposed:"Proposé",reason:"Motif indiqué",by:"Proposé par",at:"Proposé le",unknown:"Membre du personnel (nom indisponible)",notSet:"Non défini",
  note:"Note (obligatoire pour rejeter, 5 à 300 caractères)",approve:"Approuver",reject:"Rejeter",own:"Vous avez proposé cette modification, ou votre rôle ne permet pas d'en décider. Une autre personne autorisée doit décider.",
  noteNeeded:"Indiquez une note d'au moins 5 caractères pour rejeter.",done:"Décision enregistrée.",offline:"Aucune réponse du service. Rien n'est confirmé ; réessayez."}
} as const;
function csrf():string{
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.slice(pair.indexOf("=")+1)):"";
}
/** A stored value in words: codes by their name in the chosen language, lists joined, nothing as "Not set". */
export function settingValueText(value:unknown,lang:Lang,notSet:string):string{
 if(value===null||value===undefined||value==="")return notSet;
 if(Array.isArray(value))return value.length===0?notSet:value.map(v=>v&&typeof v==="object"
  ?("code" in v?String((v as Record<string,unknown>)[lang]??(v as Record<string,unknown>).code):"payer" in v?String((v as Record<string,unknown>).payer)+" → "+String((v as Record<string,unknown>).category):JSON.stringify(v))
  :String(v)).join(", ");
 return String(value);
}

/** Proposed changes of settings that wait for a decision, for the module whose address is given. A decision keeps its key until it is confirmed. */
export function SettingProposals({base,lang}:{base:string;lang:Lang}){
 useFacilityProfile();
 const t=TEXT[lang];
 const directory=useStaffDirectory();
 const [settings,setSettings]=useState<Setting[]|null>(null);
 const [problem,setProblem]=useState<"denied"|"unavailable"|null>(null);
 const [notes,setNotes]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const intents=useRef(new Map<string,string>());
 const load=useCallback(async()=>{
  setProblem(null);
  try{
   const r=await fetch(base,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
   if(!r.ok){setProblem(r.status===401||r.status===403?"denied":"unavailable");return;}
   const v=await r.json() as {settings?:Setting[]};
   setSettings(Array.isArray(v.settings)?v.settings:[]);
  }catch{setProblem("unavailable");}
 },[base]);
 useEffect(()=>{void load();},[load]);
 const decide=async(s:Setting,decision:"APPROVE"|"REJECT")=>{
  const p=s.proposal!;const note=(notes[s.key]??"").trim();
  if(decision==="REJECT"&&note.length<5){setNotice(t.noteNeeded);return;}
  const body={proposalId:p.proposalId,decision,note:note||null};
  const path=base+"/"+s.key+"/decision",intent=intentKey(path,body);
  let key=intents.current.get(intent);if(!key){key=uuidV4();intents.current.set(intent,key);}
  setBusy(true);setNotice("");
  try{
   const r=await fetch(path,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
    headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,"x-synq-ops-csrf":csrf()},body:JSON.stringify(body)});
   const v=await r.json().catch(()=>null) as {error?:unknown;settings?:Setting[]}|null;
   if(r.ok){intents.current.delete(intent);setNotice(t.done);setNotes(o=>({...o,[s.key]:""}));if(Array.isArray(v?.settings))setSettings(v!.settings!);else await load();}
   else setNotice(operationsRefusalText(typeof v?.error==="string"?v.error:"status_"+r.status,lang));
  }catch{setNotice(t.offline);}
  finally{setBusy(false);}
 };
 const waiting=(settings??[]).filter(s=>s.proposal);
 return <section className={styles.panel} lang={lang} aria-labelledby={"proposals-"+base.replace(/\W/g,"")}>
  <h3 id={"proposals-"+base.replace(/\W/g,"")}>{t.title}</h3>
  <p className={styles.hint}>{t.intro}</p>
  <div className="form-actions"><button type="button" className="button-secondary" disabled={busy} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  {problem==="denied"&&<StateMessage kind="denied" message={t.denied}/>}
  {problem==="unavailable"&&<StateMessage kind="error" message={t.unavailable} action={<button type="button" className="button-secondary" onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/>}
  {!problem&&!settings&&<StateMessage kind="loading" message={t.loading+"…"}/>}
  {!problem&&settings&&(waiting.length===0?<p>{t.none}</p>:<ul>{waiting.map(s=>{const p=s.proposal!;const label=lang==="fr"?s.labelFr:s.labelEn,said=(v:unknown)=>numberAnswers(s,lang).find(o=>o.value===String(v))?.label??settingValueText(v,lang,t.notSet);
   return <li key={s.key+p.proposalId}><h4>{label}</h4>
    <dl>
     <div><dt>{t.current}</dt><dd>{said(s.value)}</dd></div>
     <div><dt>{t.proposed}</dt><dd><strong>{said(p.value)}</strong></dd></div>
     <div><dt>{t.reason}</dt><dd>{p.reason}</dd></div>
     <div><dt>{t.by}</dt><dd>{directory.find(p.proposedBy)?.displayName??t.unknown}</dd></div>
     <div><dt>{t.at}</dt><dd>{p.proposedAt?showTime(p.proposedAt):"—"}</dd></div>
    </dl>
    {p.canDecide?<div className="form-stack">
     <label>{t.note}<input maxLength={300} value={notes[s.key]??""} disabled={busy} onChange={e=>{const v=e.target.value;setNotes(o=>({...o,[s.key]:v}));}}/></label>
     <div className="form-actions">
      <button type="button" className="button-primary" disabled={busy} aria-busy={busy||undefined} onClick={()=>void decide(s,"APPROVE")}><Check aria-hidden="true"/>{t.approve}</button>
      <button type="button" className="button-secondary" disabled={busy} onClick={()=>void decide(s,"REJECT")}><X aria-hidden="true"/>{t.reject}</button>
     </div></div>:<p className={styles.hint}>{t.own}</p>}
   </li>;})}</ul>)}
  <p className={styles.hint} role="status" aria-live="polite">{notice}</p>
 </section>;
}
