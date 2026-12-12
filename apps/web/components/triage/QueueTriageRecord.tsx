"use client";
import {useEffect,useState} from "react";
import {showTime} from "../../lib/facility-profile";
import {StateMessage} from "../dashboards/kit";
import styles from "./TriageAssessmentWorkspace.module.css";
const BASE="/api/clinical/triage/consultation/queue";
const labels={
  en:{viewLoading:"Loading the triage record…",viewFailed:"The triage record could not be loaded. This does not mean nothing was recorded.",none:"No triage record for this visit, or your role cannot read it.",otherPatient:"The triage record returned belongs to another patient and is not shown.",complaint:"Reason for visit",narrative:"Assessment",addenda:"Addenda",vitals:"Observations",noVitals:"No observation recorded.",unsigned:"The assessment is not signed yet.",other:"Other observation"},
  fr:{viewLoading:"Chargement du dossier de triage…",viewFailed:"Le dossier de triage n'a pas pu être chargé. Cela ne signifie pas que rien n'a été saisi.",none:"Aucun dossier de triage pour cette consultation, ou votre rôle ne permet pas de le lire.",otherPatient:"Le dossier de triage reçu concerne un autre patient et n'est pas affiché.",complaint:"Motif de la visite",narrative:"Évaluation",addenda:"Addenda",vitals:"Observations",noVitals:"Aucune observation saisie.",unsigned:"L'évaluation n'est pas encore signée.",other:"Autre observation"}
} as const;
const VITALS:Record<string,[string,string]>={HEART_RATE:["Heart rate","Fréquence cardiaque"],RESPIRATORY_RATE:["Respiratory rate","Fréquence respiratoire"],SPO2:["Oxygen saturation","Saturation en oxygène"],
 SPO2_ROOM_AIR:["Oxygen saturation (room air)","Saturation (air ambiant)"],SPO2_ON_OXYGEN:["Oxygen saturation (on oxygen)","Saturation (sous oxygène)"],BODY_TEMPERATURE:["Temperature","Température"],
 BP_SYSTOLIC:["Systolic blood pressure","Pression systolique"],BP_DIASTOLIC:["Diastolic blood pressure","Pression diastolique"],AVPU:["Consciousness (AVPU)","Conscience (AVPU)"],
 BODY_WEIGHT:["Weight","Poids"],HEIGHT:["Height","Taille"],PAIN_SCORE:["Pain score","Score de douleur"],BLOOD_GLUCOSE:["Blood glucose","Glycémie"]};
type Triage={patientId?:string;encounterId?:string|null;signed:boolean;arrivalReason:string|null;narrative:string|null;addenda:string[];observations:{code:string;value:string|number;unit:string|null;takenAt:string}[]};

/** What triage recorded: by queue entry (from the consultation queue), or by visit (a visit opened from a list). With `patientId` the record
 * is shown only when it belongs to that patient (wrong-patient check); the server has already checked scope and audited the read. */
/** `part="reason"` shows only why the patient came (reason, assessment, addenda), for the patient page's Overview; the observations stay in the Vitals tab. */
export function QueueTriageRecord({entryId,encounterId,patientId,lang,part="all"}:{entryId?:string;encounterId?:string;patientId?:string;lang:"en"|"fr";part?:"all"|"reason"}){
 const t=labels[lang];
 const [record,setRecord]=useState<Triage|"failed"|"none"|"other"|null>(null);
 const url=entryId?BASE+"/"+entryId+"/triage":encounterId?BASE+"/encounter/"+encounterId.toLowerCase()+"/triage":"";
 useEffect(()=>{let live=true;setRecord(null);(async()=>{
  if(!url){setRecord("none");return;}
  try{
   const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(!entryId&&(r.status===404||r.status===403)){if(live)setRecord("none");return;}
   const v=r.status===200?await r.json() as Triage:null;
   if(!live)return;
   if(v&&patientId&&typeof v.patientId==="string"&&v.patientId.toLowerCase()!==patientId.toLowerCase()){setRecord("other");return;}
   setRecord(v&&Array.isArray(v.observations)?v:"failed");
  }catch{if(live)setRecord("failed");}
 })();return()=>{live=false;};},[url,entryId,patientId]);
 if(record===null)return <StateMessage kind="loading" message={t.viewLoading}/>;
 if(record==="failed")return <StateMessage kind="error" message={t.viewFailed}/>;
 if(record==="none")return <StateMessage kind="empty" message={t.none}/>;
 if(record==="other")return <StateMessage kind="error" message={t.otherPatient}/>;
 return <div>
  {!record.signed&&<p className={styles.hint} role="note">{t.unsigned}</p>}
  {record.arrivalReason&&<p><strong>{t.complaint}:</strong> {record.arrivalReason}</p>}
  {record.narrative&&<p><strong>{t.narrative}:</strong> {record.narrative}</p>}
  {record.addenda.length>0&&<p><strong>{t.addenda}:</strong> {record.addenda.join(" · ")}</p>}
  {part==="all"&&<><p><strong>{t.vitals}</strong></p>
  {record.observations.length===0?<p className={styles.hint}>{t.noVitals}</p>:
   <ul>{record.observations.map((o,i)=><li key={i}>{VITALS[o.code]?.[lang==="fr"?1:0]??t.other}: {String(o.value)} {o.unit??""} ({showTime(o.takenAt)})</li>)}</ul>}</>}
 </div>;
}
