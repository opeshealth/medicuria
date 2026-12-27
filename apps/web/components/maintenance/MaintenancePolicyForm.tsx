"use client";
/** Longest interval between two services, by safety class, inside MaintenancePanel. Calls the operations service; another person approves unless the hospital lets one person do both, and the
 * safe limit can only be made stricter. */
import {uuidV4} from "../../lib/uuid";
import {serverMessage} from "../../lib/clinical/server-message";
import {useCallback,useEffect,useState,useRef} from "react";
import {Check,Send,X} from "lucide-react";
import styles from "../../app/workforce/operations/operations.module.css";
import {useT} from "../OpsLang";
import {csrfHeader} from "../../lib/clinical-bff";
import {Field,FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import actions from "../shared-pickers/actions.module.css";
import {word} from "./MaintenancePanel";
import {useMaintenanceChoice} from "./hospital-choices";
import {intentKey} from "../../lib/operations/intent-call.mjs";
/**
 * M23-S03 maintenance interval settings. A proposal never applies by itself: a person with m23:pm_approve decides it, another one unless maintenance_plan_needs_second_person is 0 (checked in
 * operations-core, audited in the same transaction). A facility may tighten the safe default of a safety class but never loosen it; the service refuses.
 */
type Row=Record<string,unknown>;
const CLASSES=["CRITICAL","HIGH","MEDIUM","LOW"] as const;
const text={
 en:{title:"Change maintenance intervals",intro:"A new interval waits until another authorised person approves it. Values may only be shorter than the safe default of the class.",
  introAlone:"A new interval waits until it is approved; in this hospital the same person may do both. Values may only be shorter than the safe default of the class.",
  cls:"Safety class",interval:"Service interval (days, 1 to 730)",calibration:"Calibration interval (days, optional, 1 to 1095)",grace:"Grace (hours, 0 to 720)",escalate:"Escalate after (hours, 1 to 2160)",
  propose:"Propose",waiting:"Waiting for approval",approve:"Approve",reject:"Reject",none:"Nothing waits for approval.",ok:"Saved.",invalid:"Check the values against the bounds shown.",version:"Version",offline:"No answer from the service. Nothing is confirmed; try again.",
  summary:"Service {i} days, calibration {c} days, grace {g} h, escalation {e} h"},
 fr:{title:"Modifier les intervalles de maintenance",intro:"Un nouvel intervalle attend l'approbation d'une autre personne autorisée. Les valeurs ne peuvent qu'être plus courtes que la valeur sûre par défaut de la classe.",
  introAlone:"Un nouvel intervalle attend son approbation ; dans cet hôpital, la même personne peut faire les deux. Les valeurs ne peuvent qu'être plus courtes que la valeur sûre par défaut de la classe.",
  cls:"Classe de sécurité",interval:"Intervalle d'entretien (jours, 1 à 730)",calibration:"Intervalle d'étalonnage (jours, facultatif, 1 à 1095)",grace:"Délai de grâce (heures, 0 à 720)",escalate:"Escalade après (heures, 1 à 2160)",
  propose:"Proposer",waiting:"En attente d'approbation",approve:"Approuver",reject:"Rejeter",none:"Rien n'attend d'approbation.",ok:"Enregistré.",invalid:"Vérifiez les valeurs selon les limites indiquées.",version:"Version",offline:"Aucune réponse du service. Rien n’est confirmé ; réessayez.",
  summary:"Entretien {i} jours, étalonnage {c} jours, grâce {g} h, escalade {e} h"},
};
const int=(v:string,lo:number,hi:number)=>/^\d{1,4}$/.test(v)&&Number(v)>=lo&&Number(v)<=hi?Number(v):null;
const base="/api/operations/proxy/M23/maintenance/";
export function MaintenancePolicyForm(){
 const {lang}=useT();const l=lang==="fr"?"fr":"en";const t=text[l];
 const [rows,setRows]=useState<Row[]|null>(null),[failure,setFailure]=useState<ReadFailure|null>(null);
 const [f,setF]=useState<Record<string,string>>({cls:"HIGH"}),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
 const load=useCallback(async()=>{
  try{
   const r=await fetch(base+"policies",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
   if(!r.ok){setRows(null);setFailure({status:r.status,code:""});return;}
   setRows(await r.json() as Row[]);setFailure(null);
  }catch{setRows(null);setFailure({status:0,code:""});}
 },[]);
 useEffect(()=>{void load();},[load]);
 /** One command id per intent: a retry of the same proposal reuses it (SY-06). */
 const intents=useRef(new Map<string,string>());
 const alone=useMaintenanceChoice("maintenance_plan_needs_second_person")===0;
 const send=async(path:string,body:Record<string,unknown>)=>{
  if(busy)return;setBusy(true);setNotice("");setError("");
  try{
   const intent=intentKey(path,body);
   let commandId=intents.current.get(intent);
   if(!commandId){commandId=uuidV4();intents.current.set(intent,commandId);}
   const r=await fetch(base+path,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":commandId,...csrfHeader()},body:JSON.stringify({...body,commandId})});
   if(r.ok){intents.current.delete(intent);setNotice(t.ok);await load();}else{const e=await r.json().catch(()=>({})) as {error?:string};setError(serverMessage(String(e.error??r.status),l));}
  }catch{setError(t.offline);}
  finally{setBusy(false);}
 };
 const propose=()=>{
  const interval=int(f.interval??"",1,730),grace=int(f.grace??"",0,720),esc=int(f.escalate??"",1,2160);
  const cal=(f.calibration??"")===""?null:int(f.calibration,1,1095);
  if(interval===null||grace===null||esc===null||(f.calibration&&cal===null)){setNotice("");setError(t.invalid);return;}
  void send("policies",{safetyClass:f.cls,intervalDays:interval,calibrationIntervalDays:cal,graceHours:grace,escalateAfterHours:esc});
 };
 const set=(k:string)=>(e:{target:{value:string}})=>setF(x=>({...x,[k]:e.target.value}));
 const number=(k:string,label:string,required=true)=><Field label={label} lang={l} required={required}><input inputMode="numeric" maxLength={4} value={f[k]??""} onChange={set(k)}/></Field>;
 const waiting=(rows??[]).filter(r=>r.pending&&typeof r.pending==="object");
 return <section className={styles.opsPanel} aria-labelledby="m23-policy-form-h">
  <h3 id="m23-policy-form-h">{t.title}</h3><p>{alone?t.introAlone:t.intro}</p>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();propose();}}>
   <RequiredNote lang={l}/>
   <FormSection legend={t.title} columns={2}>
    <Field label={t.cls} lang={l} required><select value={f.cls} onChange={set("cls")}>{CLASSES.map(c=><option key={c} value={c}>{word(c,l)}</option>)}</select></Field>
    {number("interval",t.interval)}
    {number("calibration",t.calibration,false)}
    {number("grace",t.grace)}
    {number("escalate",t.escalate)}
   </FormSection>
   <FormError message={error}/>
   <div aria-live="polite">{notice&&<p role="status">{notice}</p>}</div>
   <FormActions primary={t.propose} icon={<Send aria-hidden="true"/>} busy={busy} primaryClassName="button"/>
  </form>
  <h4>{t.waiting}</h4>
  {rows===null?<UnreadList failure={failure} reading={!failure}/>:waiting.length===0?<p>{t.none}</p>:<ul>{waiting.map(r=>{const p=r.pending as Row;const cls=String(r.safetyClass);const v=Number(p.version);
   return <li key={cls}><p><strong>{word(cls,l)}</strong> · {t.version} {v} · {t.summary.replace("{i}",String(p.intervalDays)).replace("{c}",String(p.calibrationIntervalDays??"—")).replace("{g}",String(p.graceHours)).replace("{e}",String(p.escalateAfterHours))}</p>
    <div className="actions">
     <button type="button" className="button" disabled={busy} onClick={()=>void send("policies/"+cls+"/versions/"+v+"/decision",{approve:true})}><Check aria-hidden="true"/>{t.approve}</button>
     <button type="button" className={actions.secondary} disabled={busy} onClick={()=>void send("policies/"+cls+"/versions/"+v+"/decision",{approve:false})}><X aria-hidden="true"/>{t.reject}</button>
    </div></li>;})}</ul>}
 </section>;
}
