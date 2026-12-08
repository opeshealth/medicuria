"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import catalog from "../../lib/app-shell/catalog.json";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {Check,CircleAlert,ClipboardList,Clock,CreditCard,PhoneCall,PhoneMissed,Play,RefreshCw,Siren,Stethoscope,UserRound,UserX,X} from "lucide-react";
import {csrfHeader} from "../../lib/clinical-bff";
import {showTime} from "../../lib/facility-profile";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {StateMessage} from "../dashboards/kit";
import {TabList,type TabItem} from "../dashboards/kit/Controls";
import styles from "./TriageAssessmentWorkspace.module.css";
import q from "./ConsultationQueue.module.css";

/** The signed-in clinician's consultation queue (points they are assigned to). Server order is kept: emergency, acuity, longest wait. */
type Entry={entryId:string;patientId:string;pointId:string;pointNameEn:string;pointNameFr:string;source:"SCAN"|"TRIAGE"|"REGISTRATION";state:"WAITING"|"CALLED"|"IN_CONSULTATION";revision:number;
 priorityCode:string|null;priorityLabelEn:string|null;priorityLabelFr:string|null;emergency:boolean;paymentState:string|null;queuedAt:string;calledAt:string|null};
type Data={entries:Entry[];assignedPoints:number;hidden:number;truncated:boolean};
type QueueStage="all"|"emergency"|"waiting"|"called"|"in_consultation";
const TEXT={
 en:{title:"My consultation queue",retry:"Try again",updated:"Updated",loading:"Loading the queue…",failed:"The consultation queue could not be loaded. This does not mean nobody is waiting.",stale:"The last refresh failed; this list may be out of date.",
  noPoint:"You are not assigned to a consultation point. Ask the administrator.",empty:"No patient is waiting at your consultation points.",stageEmpty:"No patients in this queue stage.",hidden:"Patients waiting who are not in your care area, not shown",truncated:"The list is long; not every patient is shown.",
  tabAll:"All",tabEmergency:"Emergency",tabWaiting:"Waiting",tabCalled:"Called",tabActive:"In Consultation",tabsLabel:"Queue stages",
  emergency:"Emergency",unranked:"Priority not set",ranked:"Priority set",unpaid:"Payment not cleared",waiting:"min waiting",SCAN:"Checked in by QR",TRIAGE:"Sent by triage",REGISTRATION:"From registration",
  WAITING:"Waiting",CALLED:"Called",IN_CONSULTATION:"In consultation",call:"Call",recall:"Call again",noAnswer:"No answer",start:"Start consultation",resume:"Resume chart",complete:"Finish",remove:"Remove",reason:"Reason for removing",confirm:"Confirm removal",cancel:"Cancel",
  refused:"The action could not be confirmed. Check the updated queue before trying again.",
  openChart:"Open chart",view:"Triage",hide:"Hide triage",viewLoading:"Loading the triage record…",viewFailed:"The triage record could not be loaded. This does not mean nothing was recorded.",complaint:"Reason for visit",narrative:"Assessment",addenda:"Addenda",vitals:"Observations",noVitals:"No observation recorded.",unsigned:"The assessment is not signed yet.",other:"Other observation"},
 fr:{title:"Ma file de consultation",retry:"Réessayer",updated:"Mis à jour à",loading:"Chargement de la file…",failed:"La file de consultation n'a pas pu être chargée. Cela ne signifie pas que personne n'attend.",stale:"La dernière actualisation a échoué ; cette liste peut être périmée.",
  noPoint:"Vous n'êtes affecté à aucun point de consultation. Contactez l'administrateur.",empty:"Aucun patient n'attend à vos points de consultation.",stageEmpty:"Aucun patient dans cette étape.",hidden:"Patients en attente hors de votre secteur de soins, non affichés",truncated:"La liste est longue ; tous les patients ne sont pas affichés.",
  tabAll:"Tous",tabEmergency:"Urgence",tabWaiting:"En attente",tabCalled:"Appelés",tabActive:"En consultation",tabsLabel:"Étapes de la file",
  emergency:"Urgence",unranked:"Priorité non définie",ranked:"Priorité définie",unpaid:"Paiement non validé",waiting:"min d'attente",SCAN:"Arrivée par code QR",TRIAGE:"Orienté par le triage",REGISTRATION:"Depuis l'accueil",
  WAITING:"En attente",CALLED:"Appelé",IN_CONSULTATION:"En consultation",call:"Appeler",recall:"Rappeler",noAnswer:"Sans réponse",start:"Commencer la consultation",resume:"Reprendre le dossier",complete:"Terminer",remove:"Retirer",reason:"Motif du retrait",confirm:"Confirmer le retrait",cancel:"Annuler",
  refused:"L’action n’a pas pu être confirmée. Vérifiez la file actualisée avant de réessayer.",
  openChart:"Ouvrir le dossier",view:"Triage",hide:"Masquer le triage",viewLoading:"Chargement du dossier de triage…",viewFailed:"Le dossier de triage n'a pas pu être chargé. Cela ne signifie pas que rien n'a été saisi.",complaint:"Motif de la visite",narrative:"Évaluation",addenda:"Addenda",vitals:"Observations",noVitals:"Aucune observation saisie.",unsigned:"L'évaluation n'est pas encore signée.",other:"Autre observation"}
} as const;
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
 /** After START the chart opens through a client-side link (no router hook, so the queue also renders outside the app router, e.g. on role homes). */
 const [go,setGo]=useState(""),goRef=useRef<HTMLAnchorElement>(null);
 useEffect(()=>{if(go){goRef.current?.click();setGo("");}},[go]);
 const [data,setData]=useState<Data|null>(null),[state,setState]=useState<"loading"|"ready"|"failed"|"hidden">("loading"),[stale,setStale]=useState(false);
 const [stage,setStage]=useState<QueueStage>("all");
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
 const chartHref=(patientId:string)=>{const base=ROUTES.get("M05-S01")??"/workforce/clinical-notes/clinical-workspace";return `${base}?patientId=${encodeURIComponent(patientId)}`;};

 async function act(entry:Entry,action:"CALL"|"NO_ANSWER"|"START"|"COMPLETE"|"REMOVE",why?:string){
  if(sending.current)return;
  sending.current=true;setBusy(true);setRefused(false);
  let ok=false;
  try{
   const r=await fetch(BASE+"/"+entry.entryId,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",
    body:JSON.stringify({action,expectedRevision:entry.revision,...(why?{reason:why}:{})})});
   if(r.status===200){ok=true;setRemoving("");setReason("");}else setRefused(true);
  }catch{setRefused(true);}
  await load();sending.current=false;setBusy(false);
  if(ok&&action==="START"){
   setPatientHandoff(entry.patientId);
   setGo(chartHref(entry.patientId));
  }
 }

 const entries=useMemo(()=>data?.entries??[],[data]);
 const stageTabs:TabItem<QueueStage>[]=useMemo(()=>[
  {key:"all",label:t.tabAll,count:entries.length},
  {key:"emergency",label:t.tabEmergency,count:entries.filter(e=>e.emergency).length,urgent:entries.some(e=>e.emergency)},
  {key:"waiting",label:t.tabWaiting,count:entries.filter(e=>e.state==="WAITING").length},
  {key:"called",label:t.tabCalled,count:entries.filter(e=>e.state==="CALLED").length},
  {key:"in_consultation",label:t.tabActive,count:entries.filter(e=>e.state==="IN_CONSULTATION").length},
 ],[entries,t]);
 const filtered=useMemo(()=>{
  if(stage==="emergency")return entries.filter(e=>e.emergency);
  if(stage==="waiting")return entries.filter(e=>e.state==="WAITING");
  if(stage==="called")return entries.filter(e=>e.state==="CALLED");
  if(stage==="in_consultation")return entries.filter(e=>e.state==="IN_CONSULTATION");
  return entries;
 },[entries,stage]);

 if(state==="hidden")return null;
 const now=at?.getTime()??0;
 const retry=<button type="button" className={styles.secondary} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.retry}</button>;
 return <section className={styles.card} aria-label={t.title} data-consultation-queue>
  {go&&<Link ref={goRef} href={go} hidden tabIndex={-1} aria-hidden="true"/>}
  <div className={styles.cardHead}>
   <h2><Stethoscope aria-hidden="true"/>{t.title}</h2>
   <div className={styles.actions}>
    {at&&<span className={styles.hint}>{t.updated} {showTime(at.toISOString())}</span>}
    <button type="button" className={styles.secondary} disabled={busy} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{lang==="fr"?"Actualiser":"Refresh"}</button>
   </div>
  </div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="failed"&&<StateMessage kind="error" message={t.failed} action={retry}/>}
  {refused&&<p className={styles.alert} role="alert"><CircleAlert aria-hidden="true"/>{t.refused}</p>}
  {state==="ready"&&data&&<>
   {stale&&<StateMessage kind="unavailable" message={t.stale} action={retry}/>}
   <TabList idPrefix="consult-queue" label={t.tabsLabel} tabs={stageTabs} active={stage} onChange={setStage}/>
   {entries.length===0&&(data.assignedPoints===0?<StateMessage kind="unavailable" message={t.noPoint}/>:
     data.hidden===0&&<StateMessage kind="empty" message={t.empty}/>)}
   {entries.length>0&&filtered.length===0&&<StateMessage kind="empty" message={t.stageEmpty}/>}
   {data.hidden>0&&<p className={styles.note} role="note"><CircleAlert aria-hidden="true"/>{t.hidden}: {data.hidden}</p>}
   {data.truncated&&<p className={styles.hint} role="note">{t.truncated}</p>}
   <ol className={q.list}>{filtered.map(e=>{const minutes=Math.max(0,Math.floor((now-Date.parse(e.queuedAt))/60000));
    const href=chartHref(e.patientId);
    return <li key={e.entryId} className={q.item} data-emergency={e.emergency||undefined}>
     <div className={q.who}>
      <Link href={href} onClick={()=>setPatientHandoff(e.patientId)}><strong>{patientLabel(who[e.patientId],lang)}</strong></Link>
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
       {e.state==="CALLED"&&<button type="button" className={styles.primary} disabled={busy} onClick={()=>void act(e,"START")}><Play aria-hidden="true"/>{t.start}</button>}
       {e.state==="IN_CONSULTATION"&&<Link href={href} className={styles.primary} onClick={()=>setPatientHandoff(e.patientId)}><UserRound aria-hidden="true"/>{t.resume}</Link>}
       {e.state==="IN_CONSULTATION"&&<button type="button" className={styles.secondary} disabled={busy} onClick={()=>void act(e,"COMPLETE")}><Check aria-hidden="true"/>{t.complete}</button>}
       {e.state==="WAITING"&&<button type="button" className={styles.secondary} disabled={busy} onClick={()=>void act(e,"START")}><Play aria-hidden="true"/>{t.start}</button>}
       {e.state==="CALLED"&&<button type="button" className={styles.secondary} disabled={busy} onClick={()=>void act(e,"NO_ANSWER")}><PhoneMissed aria-hidden="true"/>{t.noAnswer}</button>}
       <button type="button" className={styles.secondary} aria-expanded={viewing===e.entryId} onClick={()=>setViewing(viewing===e.entryId?"":e.entryId)}><ClipboardList aria-hidden="true"/>{viewing===e.entryId?t.hide:t.view}</button>
       <button type="button" className={styles.secondary} disabled={busy} onClick={()=>{setRemoving(e.entryId);setReason("");}}><UserX aria-hidden="true"/>{t.remove}</button>
      </div>}
     {viewing===e.entryId&&<TriageRecord entryId={e.entryId} lang={lang}/>}
    </li>;})}</ol>
  </>}
 </section>;
}
export default ConsultationQueue;
