"use client";
import {useEffect,useRef,useState} from "react";
import {showTime} from "../../lib/facility-profile";
import {TriangleAlert} from "lucide-react";
import {Badge,StateMessage} from "../dashboards/kit";
import {NEWS_NOT_FOR,NEWS_RESPONSE,newsApplies,newsSign,pregnancyInNote,triageNews} from "../../lib/triage-news.mjs";
import {answerIn,triageRows,type TriageRowKey} from "../../lib/consultation/triage-rows.mjs";
import {usePatientIdentities} from "../shared-pickers/pickers";
import styles from "./TriageAssessmentWorkspace.module.css";
const BASE="/api/clinical/triage/consultation/queue";
const labels={
  en:{viewLoading:"Loading the triage record…",viewFailed:"The triage record could not be loaded. This does not mean nothing was recorded.",none:"No triage record for this visit, or your role cannot read it.",otherPatient:"The triage record returned belongs to another patient and is not shown.",complaint:"Reason for visit",narrative:"Assessment",addenda:"Addenda",vitals:"Observations",noVitals:"No observation recorded.",unsigned:"The assessment is not signed yet.",other:"Other observation",news:"NEWS2 {total}",outside:"Outside normal range",danger:"Danger range",declined:"Not measured at triage",newsNote:"Early-warning score from the triage vital signs; a guide, not a decision."},
  fr:{viewLoading:"Chargement du dossier de triage…",viewFailed:"Le dossier de triage n'a pas pu être chargé. Cela ne signifie pas que rien n'a été saisi.",none:"Aucun dossier de triage pour cette consultation, ou votre rôle ne permet pas de le lire.",otherPatient:"Le dossier de triage reçu concerne un autre patient et n'est pas affiché.",complaint:"Motif de la visite",narrative:"Évaluation",addenda:"Addenda",vitals:"Observations",noVitals:"Aucune observation saisie.",unsigned:"L'évaluation n'est pas encore signée.",other:"Autre observation",news:"NEWS2 {total}",outside:"Hors des valeurs normales",danger:"Zone de danger",declined:"Non mesuré au triage",newsNote:"Score d’alerte précoce issu des constantes du triage ; une aide, pas une décision."}
} as const;
const VITALS:Record<string,[string,string]>={HEART_RATE:["Heart rate","Fréquence cardiaque"],RESPIRATORY_RATE:["Respiratory rate","Fréquence respiratoire"],SPO2:["Oxygen saturation","Saturation en oxygène"],
 SPO2_ROOM_AIR:["Oxygen saturation (room air)","Saturation (air ambiant)"],SPO2_ON_OXYGEN:["Oxygen saturation (on oxygen)","Saturation (sous oxygène)"],BODY_TEMPERATURE:["Temperature","Température"],
 BP_SYSTOLIC:["Systolic blood pressure","Pression systolique"],BP_DIASTOLIC:["Diastolic blood pressure","Pression diastolique"],AVPU:["Consciousness (AVPU)","Conscience (AVPU)"],
 BODY_WEIGHT:["Weight","Poids"],HEIGHT:["Height","Taille"],BODY_HEIGHT:["Height","Taille"],GCS_TOTAL:["Glasgow Coma Scale","Échelle de Glasgow"],OXYGEN_FLOW_RATE:["Oxygen flow rate","Débit d’oxygène"],PAIN_SCORE:["Pain score","Score de douleur"],BLOOD_GLUCOSE:["Blood glucose","Glycémie"]};
/** A reading's code in words, for every page that lists triage readings; an unknown code is written without its underscores. */
export const signWord=(code:string,fr:boolean)=>VITALS[code]?.[fr?1:0]??code.replace(/_/g," ").toLowerCase().replace(/^./,c=>c.toUpperCase());
/** The drawn triage card of the consultation page (2-doctor.html): one row per answer. */
const ROWS:Record<TriageRowKey,[string,string]>={complaint:["Complaint","Motif"],since:["Since","Depuis"],danger:["Danger signs","Signes de danger"],medicine:["Medicine taken","Médicament pris"],pregnant:["Pregnant","Enceinte"],pain:["Pain","Douleur"],
 reason:["Reason at arrival","Motif à l’arrivée"],allergies:["Allergies said","Allergies déclarées"],notes:["Notes","Notes"],free:["Assessment","Évaluation"],addendum:["Added","Ajout"]};
const NOT_SAID={en:"Not recorded",fr:"Non renseigné"};
export type TriageRead=Triage;
type Triage={patientId?:string;encounterId?:string|null;signed:boolean;arrivalReason:string|null;narrative:string|null;addenda:string[];declinedMeasurements?:{code:string;reason:string}[];observations:{code:string;value:string|number;unit:string|null;takenAt:string}[]};

/** What triage recorded: by queue entry (from the consultation queue), or by visit (a visit opened from a list). With `patientId` the record
 * is shown only when it belongs to that patient (wrong-patient check); the server has already checked scope and audited the read. */
/** `part="reason"` shows only why the patient came (reason, assessment, addenda), for the patient page's Overview; the observations stay in the Vitals tab. */
export function QueueTriageRecord({entryId,encounterId,patientId,lang,part="all",onRead}:{entryId?:string;encounterId?:string;patientId?:string;lang:"en"|"fr";part?:"all"|"reason"|"rows";/** Told what was read for this patient, so the page can show the triage measurements too. */onRead?:(record:Triage)=>void}){
 const t=labels[lang];
 const [record,setRecord]=useState<Triage|"failed"|"none"|"other"|null>(null);
 const url=entryId?BASE+"/"+entryId+"/triage":encounterId?BASE+"/encounter/"+encounterId.toLowerCase()+"/triage":"";
 const told=useRef(onRead);told.current=onRead;
 useEffect(()=>{let live=true;setRecord(null);(async()=>{
  if(!url){setRecord("none");return;}
  try{
   const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(!entryId&&(r.status===404||r.status===403)){if(live)setRecord("none");return;}
   const v=r.status===200?await r.json() as Triage:null;
   if(!live)return;
   if(v&&patientId&&typeof v.patientId==="string"&&v.patientId.toLowerCase()!==patientId.toLowerCase()){setRecord("other");return;}
   const read=v&&Array.isArray(v.observations)?v:null;
   setRecord(read??"failed");if(read)told.current?.(read);
  }catch{if(live)setRecord("failed");}
 })();return()=>{live=false;};},[url,entryId,patientId]);
 const subject=(patientId??(record&&typeof record==="object"?record.patientId:undefined)??"").toLowerCase(),known=usePatientIdentities(subject?[subject]:[])[subject];
 if(record===null)return <StateMessage kind="loading" message={t.viewLoading}/>;
 if(record==="failed")return <StateMessage kind="error" message={t.viewFailed}/>;
 if(record==="none")return <StateMessage kind="empty" message={t.none}/>;
 if(record==="other")return <StateMessage kind="error" message={t.otherPatient}/>;
 // The latest reading of each sign (room-air and on-oxygen saturation are one sign), for the score; every reading stays listed below with its time.
 const latest=Object.values(record.observations.reduce<Record<string,Triage["observations"][number]>>((m,o)=>{const k=newsSign(o.code);if(!m[k]||Date.parse(o.takenAt)>=Date.parse(m[k].takenAt))m[k]=o;return m;},{}));
 // The nurse's card writes the pregnancy answer into the triage note; NEWS2 is not for pregnancy or under-16s.
 const patient={age:known?.age??null,pregnant:pregnancyInNote(record.narrative)==="yes"};
 const news=triageNews(latest,patient);
 const label=(code:string)=>VITALS[code]?.[lang==="fr"?1:0]??t.other;
 const declined=Array.isArray(record.declinedMeasurements)?record.declinedMeasurements:[];
 const alarm=news&&(news.response==="emergency"||news.response==="urgent");
 if(part==="rows")return <div data-triage-rows="">
  {!record.signed&&<p className={styles.hint} role="note">{t.unsigned}</p>}
  {alarm&&<p className={styles.newsRow} role="alert"><TriangleAlert aria-hidden="true"/><span><strong>{t.news.replace("{total}",String(news.total))}</strong> · {NEWS_RESPONSE[news.response][lang]}</span></p>}
  <dl className={styles.rows}>{triageRows(record).map((r,i)=><div key={r.key+i} data-row={r.key} data-long={r.value!==null&&r.value.length>32||undefined}><dt>{ROWS[r.key][lang==="fr"?1:0]}</dt><dd data-empty={r.value===null||undefined}>{r.value===null?NOT_SAID[lang]:["danger","pregnant","allergies"].includes(r.key)?answerIn(r.value,lang):r.value}</dd></div>)}</dl>
 </div>;
 return <div>
  {!record.signed&&<p className={styles.hint} role="note">{t.unsigned}</p>}
  {news&&<div className={styles.newsBox} data-band={news.band} data-news-response={news.response} role={news.response==="emergency"||news.response==="urgent"?"alert":undefined}>
   <div className={styles.newsTop}><strong>{t.news.replace("{total}",String(news.total))}</strong>{(news.response==="emergency"||news.response==="urgent")&&<Badge tone="urgent" icon={TriangleAlert}>{NEWS_RESPONSE[news.response][lang].split(":")[0]}</Badge>}</div>
   <p className={styles.newsCue}>{NEWS_RESPONSE[news.response][lang]}</p>
   {part==="all"&&<p className={styles.hint}>{t.newsNote}</p>}
  </div>}
  {!newsApplies(patient)&&record.observations.length>0&&<p className={styles.hint} role="note">{NEWS_NOT_FOR[lang]}</p>}
  {record.arrivalReason&&<p><strong>{t.complaint}:</strong> {record.arrivalReason}</p>}
  {record.narrative&&<p className={styles.lines}><strong>{t.narrative}:</strong>{"\n"}{record.narrative}</p>}
  {record.addenda.length>0&&<p><strong>{t.addenda}:</strong> {record.addenda.join(" · ")}</p>}
  {part==="all"&&<><p><strong>{t.vitals}</strong></p>
  {record.observations.length===0?<p className={styles.hint}>{t.noVitals}</p>:
   <ul>{record.observations.map((o,i)=>{const points=latest.includes(o)?news?.points[o.code]??0:0;
    return <li key={i} data-news-points={points||undefined}>{label(o.code)}: <strong>{String(o.value)}</strong> {o.unit??""} ({showTime(o.takenAt)}){" "}
     {points>=3?<Badge tone="urgent" icon={TriangleAlert}>{t.danger}</Badge>:points>0?<Badge tone="warning" icon={TriangleAlert}>{t.outside}</Badge>:null}</li>;})}</ul>}
  {declined.length>0&&<><p><strong>{t.declined}</strong></p><ul>{declined.map((d,i)=><li key={i}>{VITALS[d.code.toUpperCase()]?.[lang==="fr"?1:0]??d.code}{d.reason?" · "+d.reason:""}</li>)}</ul></>}</>}
 </div>;
}
