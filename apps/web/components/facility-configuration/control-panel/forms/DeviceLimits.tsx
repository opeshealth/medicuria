"use client";
/** The limits for medical devices: how far their clock may differ and when a silent device counts as out of touch. A second person approves. */
import {Send,X} from "lucide-react";
import {useState} from "react";
import {deviceLimitsBody} from "../../../../lib/facility-configuration/office-forms";
import {Field,FormActions,FormSection,RequiredNote} from "../../../dashboards/kit";
import {words} from "../parts";
import {Outcome,Unread,Versions,formStyles as styles,useRead,useSend,type FormProps} from "./governed";

type Row={policy_id:string;max_clock_skew_seconds:number;heartbeat_stale_seconds:number;decision:string;proposed_by?:string|null};
const PATH="/api/devices-and-gateways/proxy/policy";

export function DeviceLimits({locale,onSaved}:FormProps){
 const tr=words(locale),{answer,load}=useRead<Row[]>(PATH);
 const [clock,setClock]=useState(""),[silent,setSilent]=useState(""),[tried,setTried]=useState(false);
 const {busy,done,error,run}=useSend(locale,()=>{void load();onSaved();});
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 const save=async()=>{
  setTried(true);const body=deviceLimitsBody(clock,silent);
  if(body&&await run(tr("Sent. Another person approves it before it is used.","Envoyé. Une autre personne l’approuve avant son application."),PATH,body,true)){setClock("");setSilent("");setTried(false);}
 };
 const decide=(id:string,decision:"APPROVE"|"REJECT")=>run(decision==="APPROVE"?tr("Approved. The limits are in force.","Approuvé. Les limites sont en vigueur."):tr("Refused.","Refusé."),PATH+"/"+id+"/decision",{decision},true);
 const bad=(v:string,max:number)=>tried&&!(/^\d+$/.test(v.trim())&&Number(v)>=1&&Number(v)<=max)?tr("Enter a whole number from 1 to "+max+".","Saisissez un nombre entier de 1 à "+max+"."):null;
 return <div className={styles.stack}>
  <Versions locale={locale} busy={busy} standard={tr("No limits are in force: every reading of a device waits for a person to check it.","Aucune limite en vigueur : chaque mesure d’un appareil attend la vérification d’une personne.")}
   versions={answer.data.filter(r=>r.decision==="PENDING"||r.decision==="APPROVED").map(r=>({id:r.policy_id,state:r.decision==="PENDING"?"waiting" as const:"inForce" as const,by:r.proposed_by,
    lines:[tr("Largest clock difference","Écart d’horloge maximal")+": "+r.max_clock_skew_seconds+" s",tr("Out of touch after","Hors contact après")+": "+r.heartbeat_stale_seconds+" s"]}))}
   approve={id=>decide(id,"APPROVE")}/>
  {answer.data.filter(r=>r.decision==="PENDING").map(r=><div key={r.policy_id} className={styles.buttons}><button type="button" className="button-secondary" disabled={busy} onClick={()=>void decide(r.policy_id,"REJECT")}><X aria-hidden="true"/>{tr("Refuse","Refuser")+" ("+r.max_clock_skew_seconds+" s, "+r.heartbeat_stale_seconds+" s)"}</button></div>)}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void save();}}>
   <RequiredNote lang={locale}/>
   <FormSection legend={tr("New limits","Nouvelles limites")} columns={2}>
    <Field lang={locale} label={tr("Largest clock difference (seconds)","Écart d’horloge maximal (secondes)")} required error={bad(clock,86400)}><input inputMode="numeric" value={clock} onChange={e=>setClock(e.target.value)}/></Field>
    <Field lang={locale} label={tr("Out of touch after (seconds)","Hors contact après (secondes)")} required error={bad(silent,604800)}><input inputMode="numeric" value={silent} onChange={e=>setSilent(e.target.value)}/></Field>
   </FormSection>
   <Outcome done={done} error={error}/>
   <FormActions primary={tr("Send for approval","Envoyer pour approbation")} icon={<Send aria-hidden="true"/>} busy={busy}/>
  </form>
 </div>;
}
