"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import catalog from "../../lib/app-shell/catalog.json";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {CalendarPlus,Share2,Check,CircleAlert,ClipboardList,Clock,CreditCard,Siren,FileText,HeartPulse,PhoneCall,PhoneMissed,Play,RefreshCw,Stethoscope,UserRound,UserX,X} from "lucide-react";
import {csrfHeader} from "../../lib/clinical-bff";
import {showTime} from "../../lib/facility-profile";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {StateMessage} from "../dashboards/kit";
import styles from "./TriageAssessmentWorkspace.module.css";
import q from "./ConsultationQueue.module.css";

/** The signed-in clinician's consultation queue (points they are assigned to). Server order is kept: emergency, acuity, longest wait. */
type Entry={entryId:string;patientId:string;pointId:string;pointNameEn:string;pointNameFr:string;source:"SCAN"|"TRIAGE"|"REGISTRATION";state:"WAITING"|"CALLED"|"IN_CONSULTATION";revision:number;
 priorityCode:string|null;priorityLabelEn:string|null;priorityLabelFr:string|null;emergency:boolean;paymentState:string|null;queuedAt:string;calledAt:string|null};
type Data={entries:Entry[];assignedPoints:number;hidden:number;truncated:boolean};
const TEXT={
 en:{title:"My consultation queue",retry:"Try again",updated:"Updated",loading:"Loading the queue…",failed:"The consultation queue could not be loaded. This does not mean nobody is waiting.",stale:"The last refresh failed; this list may be out of date.",
  noPoint:"You are not assigned to a consultation point. Ask the administrator.",empty:"No patient is waiting at your consultation points.",hidden:"Patients waiting who are not in your care area, not shown",truncated:"The list is long; not every patient is shown.",
  emergency:"Emergency",unranked:"Priority not set",ranked:"Priority set",unpaid:"Payment not cleared",waiting:"min waiting",SCAN:"Checked in by QR",TRIAGE:"Sent by triage",REGISTRATION:"From registration",
  WAITING:"Waiting",CALLED:"Called",IN_CONSULTATION:"In consultation",call:"Call",recall:"Call again",noAnswer:"No answer — return to waiting",start:"Start consultation",complete:"Finish",remove:"Remove",reason:"Reason for removing",confirm:"Confirm removal",cancel:"Cancel",
  refused:"The action could not be confirmed. Check the updated queue before trying again.",
  record:"Patient record",noteOpen:"Consultation note",vitalsOpen:"Vital signs",followUp:"Book follow-up",refer:"Refer patient",
  view:"View triage",hide:"Hide triage",viewLoading:"Loading the triage record…",viewFailed:"The triage record could not be loaded. This does not mean nothing was recorded.",complaint:"Reason for visit",narrative:"Assessment",addenda:"Addenda",vitals:"Observations",noVitals:"No observation recorded.",unsigned:"The assessment is not signed yet.",other:"Other observation"},
 fr:{title:"Ma file de consultation",retry:"Réessayer",updated:"Mis à jour à",loading:"Chargement de la file…",failed:"La file de consultation n'a pas pu être chargée. Cela ne signifie pas que personne n'attend.",stale:"La dernière actualisation a échoué ; cette liste peut être périmée.",
  noPoint:"Vous n'êtes affecté à aucun point de consultation. Contactez l'administrateur.",empty:"Aucun patient n'attend à vos points de consultation.",hidden:"Patients en attente hors de votre secteur de soins, non affichés",truncated:"La liste est longue ; tous les patients ne sont pas affichés.",
  emergency:"Urgence",unranked:"Priorité non définie",ranked:"Priorité définie",unpaid:"Paiement non validé",waiting:"min d'attente",SCAN:"Arrivée par code QR",TRIAGE:"Orienté par le triage",REGISTRATION:"Depuis l'accueil",
  WAITING:"En attente",CALLED:"Appelé",IN_CONSULTATION:"En consultation",call:"Appeler",recall:"Rappeler",noAnswer:"Sans réponse — remettre en attente",start:"Commencer la consultation",complete:"Terminer",remove:"Retirer",reason:"Motif du retrait",confirm:"Confirmer le retrait",cancel:"Annuler",
  refused:"L’action n’a pas pu être confirmée. Vérifiez la file actualisée avant de réessayer.",
  record:"Dossier du patient",noteOpen:"Note de consultation",vitalsOpen:"Signes vitaux",followUp:"Rendez-vous de suivi",refer:"Orienter le patient",
  view:"Voir le triage",hide:"Masquer le triage",viewLoading:"Chargement du dossier de triage…",viewFailed:"Le dossier de triage n'a pas pu être chargé. Cela ne signifie pas que rien n'a été saisi.",complaint:"Motif de la visite",narrative:"Évaluation",addenda:"Addenda",vitals:"Observations",noVitals:"Aucune observation saisie.",unsigned:"L'évaluation n'est pas encore signée.",other:"Autre observation"}
} as const;
// An emergency is seen first and billed later, so it is never shown as "Payment not cleared".
const CLEARED=["PAID","INSURED","CREDIT","EXEMPT","NOT_REQUIRED","EMERGENCY_BYPASS"];
const BASE="/api/clinical/triage/consultation/queue";
const ROUTES=new Map<string,string>(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
const VITALS:Record<string,[string,string]>={HEART_RATE:["Heart rate","Fréquence cardiaque"],RESPIRATORY_RATE:["Respiratory rate","Fréquence respiratoire"],SPO2:["Oxygen saturation","Saturation en oxygène"],
 SPO2_ROOM_AIR:["Oxygen saturation (room air)","Saturation (air ambiant)"],SPO2_ON_OXYGEN:["Oxygen saturation (on oxygen)","Saturation (sous oxygène)"],BODY_TEMPERATURE:["Temperature","Température"],
 BP_SYSTOLIC:["Systolic blood pressure","Pression systolique"],BP_DIASTOLIC:["Diastolic blood pressure","Pression diastolique"],AVPU:["Consciousness (AVPU)","Conscience (AVPU)"],
 BODY_WEIGHT:["Weight","Poids"],HEIGHT:["Height","Taille"],PAIN_SCORE:["Pain score","Score de douleur"],BLOOD_GLUCOSE:["Blood glucose","Glycémie"]};
type Triage={signed:boolean;arrivalReason:string|null;narrative:string|null;addenda:string[];observations:{code:string;value:string|number;unit:string|null;takenAt:string}[]};

function TriageRecord({entryId,lang}:{entryId:string;lang:"en"|"fr"}){
 const t=TEXT[lang];
 const [record,setRecord]=useState<Triage|"failed"|null>(null);
 useEffect(()=>{let live=true;(async()=>{
  try{
   const r=await fetch(BASE+"/"+entryId+"/triage",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   const v=r.status===200?await r.json() as Triage:null;
   if(live)setRecord(v&&Array.isArray(v.observations)?v:"failed");
  }catch{if(live)setRecord("failed");}
 })();return()=>{live=false;};},[entryId]);
 if(record===null)return <StateMessage kind="loading" message={t.viewLoading}/>;
 if(record==="failed")return <StateMessage kind="error" message={t.viewFailed}/>;
 return <div>
  {!record.signed&&<p className={styles.hint} role="note">{t.unsigned}</p>}
  {record.arrivalReason&&<p><strong>{t.complaint}:</strong> {record.arrivalReason}</p>}
  {record.narrative&&<p><strong>{t.narrative}:</strong> {record.narrative}</p>}
  {record.addenda.length>0&&<p><strong>{t.addenda}:</strong> {record.addenda.join(" · ")}</p>}
  <p><strong>{t.vitals}</strong></p>
  {record.observations.length===0?<p className={styles.hint}>{t.noVitals}</p>:
   <ul>{record.observations.map((o,i)=><li key={i}>{VITALS[o.code]?.[lang==="fr"?1:0]??t.other}: {String(o.value)} {o.unit??""} ({showTime(o.takenAt)})</li>)}</ul>}
 </div>;
}

export function ConsultationQueue({lang}:{lang:"en"|"fr"}){
 const t=TEXT[lang];
 const [data,setData]=useState<Data|null>(null),[state,setState]=useState<"loading"|"ready"|"failed"|"hidden">("loading"),[stale,setStale]=useState(false);
 const [at,setAt]=useState<Date|null>(null),[removing,setRemoving]=useState(""),[reason,setReason]=useState(""),[refused,setRefused]=useState(false),[busy,setBusy]=useState(false),[viewing,setViewing]=useState("");
 const sending=useRef(false);
 const load=useCallback(async()=>{
  try{
   const r=await fetch(BASE,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(r.status===401||r.status===403||r.status===404){setData(null);setState("hidden");return;}
   const v=r.status===200?await r.json() as Data:null;
   if(!v||!Array.isArray(v.entries)){setStale(true);setState(s=>s==="ready"?s:"failed");return;}
   setData(v);setState("ready");setStale(false);setAt(new Date());
  }catch{setStale(true);setState(s=>s==="ready"?s:"failed");}
 },[]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,state!=="hidden",15_000);
 const who=usePatientIdentities((data?.entries??[]).map(e=>e.patientId));
 async function act(entry:Entry,action:"CALL"|"NO_ANSWER"|"START"|"COMPLETE"|"REMOVE",why?:string){
  if(sending.current)return;
  sending.current=true;setBusy(true);setRefused(false);
  try{
   const r=await fetch(BASE+"/"+entry.entryId,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",
    body:JSON.stringify({action,expectedRevision:entry.revision,...(why?{reason:why}:{})})});
   if(r.status===200){setRemoving("");setReason("");}else setRefused(true);
  }catch{setRefused(true);}
  await load();sending.current=false;setBusy(false);
 }
 if(state==="hidden")return null;
 const now=at?.getTime()??0;
 const retry=<button type="button" className={styles.secondary} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.retry}</button>;
 return <section className={styles.card} aria-label={t.title} data-consultation-queue>
  <div className={styles.cardHead}><h2><Stethoscope aria-hidden="true"/>{t.title}</h2>
   {at&&<span className={styles.hint}>{t.updated} {showTime(at.toISOString())}</span>}</div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="failed"&&<StateMessage kind="error" message={t.failed} action={retry}/>}
  {refused&&<p className={styles.alert} role="alert"><CircleAlert aria-hidden="true"/>{t.refused}</p>}
  {state==="ready"&&data&&<>
   {stale&&<StateMessage kind="unavailable" message={t.stale} action={retry}/>}
   {data.entries.length===0&&(data.assignedPoints===0?<StateMessage kind="unavailable" message={t.noPoint}/>:
     data.hidden===0&&<StateMessage kind="empty" message={t.empty}/>)}
   {data.hidden>0&&<p className={styles.note} role="note"><CircleAlert aria-hidden="true"/>{t.hidden}: {data.hidden}</p>}
   {data.truncated&&<p className={styles.hint} role="note">{t.truncated}</p>}
   <ol className={q.list}>{data.entries.map(e=>{const minutes=Math.max(0,Math.floor((now-Date.parse(e.queuedAt))/60000));
    return <li key={e.entryId} className={q.item} data-emergency={e.emergency||undefined}>
     <div className={q.who}><strong>{patientLabel(who[e.patientId],lang)}</strong>
      <span className={styles.hint}>{lang==="fr"?e.pointNameFr:e.pointNameEn} · {t[e.source]} · {showTime(e.queuedAt)}</span>
      <span className={q.chips}>
       {e.emergency&&<span className={q.chip} data-tone="danger"><Siren aria-hidden="true"/>{t.emergency}</span>}
       <span className={q.chip} data-tone={e.emergency?"danger":"neutral"}>{(lang==="fr"?e.priorityLabelFr:e.priorityLabelEn)??(e.priorityCode?t.ranked:t.unranked)}</span>
       <span className={q.chip} data-tone={e.state==="IN_CONSULTATION"?"success":e.state==="CALLED"?"info":"neutral"}>{t[e.state]}</span>
       <span className={q.chip} data-tone="wait"><Clock aria-hidden="true"/>{minutes} {t.waiting}</span>
       {e.paymentState&&!CLEARED.includes(e.paymentState)&&<span className={q.chip} data-tone="warning"><CreditCard aria-hidden="true"/>{t.unpaid}</span>}
      </span></div>
     {removing===e.entryId?<form className={q.remove} noValidate onSubmit={ev=>{ev.preventDefault();if(reason.trim())void act(e,"REMOVE",reason.trim());}}>
       <label className={styles.field}>{t.reason}<input value={reason} maxLength={200} onChange={ev=>setReason(ev.target.value)} autoComplete="off"/></label>
       <div className={styles.actions}><button type="submit" className={styles.primary} disabled={busy||!reason.trim()}><Check aria-hidden="true"/>{t.confirm}</button>
        <button type="button" className={styles.secondary} onClick={()=>setRemoving("")}><X aria-hidden="true"/>{t.cancel}</button></div></form>:
      <div className={styles.actions}>
       {e.state==="WAITING"&&<button type="button" className={styles.primary} disabled={busy} onClick={()=>void act(e,"CALL")}><PhoneCall aria-hidden="true"/>{e.calledAt?t.recall:t.call}</button>}
       {e.state==="CALLED"&&<button type="button" className={styles.secondary} disabled={busy} onClick={()=>void act(e,"NO_ANSWER")}><PhoneMissed aria-hidden="true"/>{t.noAnswer}</button>}
       {e.state!=="IN_CONSULTATION"&&<button type="button" className={e.state==="CALLED"?styles.primary:styles.secondary} disabled={busy} onClick={()=>void act(e,"START")}><Play aria-hidden="true"/>{t.start}</button>}
       {e.state==="IN_CONSULTATION"&&<button type="button" className={styles.primary} disabled={busy} onClick={()=>void act(e,"COMPLETE")}><Check aria-hidden="true"/>{t.complete}</button>}
       <button type="button" className={styles.secondary} disabled={busy} onClick={()=>{setRemoving(e.entryId);setReason("");}}><UserX aria-hidden="true"/>{t.remove}</button>
       <button type="button" className={styles.secondary} aria-expanded={viewing===e.entryId} onClick={()=>setViewing(viewing===e.entryId?"":e.entryId)}><ClipboardList aria-hidden="true"/>{viewing===e.entryId?t.hide:t.view}</button>
       {([["M05-S01",t.record,UserRound],["M05-S02",t.noteOpen,FileText],["M06-S04",t.vitalsOpen,HeartPulse],["M02-S02",t.followUp,CalendarPlus],["M16-S01",t.refer,Share2]] as const).map(([screen,label,Icon])=>{const base=ROUTES.get(screen);const href=base?`${base}?patientId=${encodeURIComponent(e.patientId)}`:"";return href?<Link key={screen} href={href} className={styles.secondary} onClick={()=>setPatientHandoff(e.patientId)}><Icon aria-hidden="true"/>{label}</Link>:null;})}
      </div>}
     {viewing===e.entryId&&<TriageRecord entryId={e.entryId} lang={lang}/>}
    </li>;})}</ol>
  </>}
 </section>;
}
export default ConsultationQueue;
