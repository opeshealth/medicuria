"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {clinicalWorkspaceSessionBoundary,CLINICAL_WORKSPACE_ROUTE,handoffQueueWorkspace} from "../../lib/clinical-notes-and-diagnoses/clinical-workspace-entry";
import {QueueTriageRecord} from "./QueueTriageRecord";
import {DetailPanel} from "../ui/DetailPanel";
import {queueRowFacts} from "../../lib/consultation/patient-summary.mjs";
import {Check,CircleAlert,ClipboardList,Clock,CreditCard,PhoneCall,PhoneMissed,RefreshCw,Siren,Stethoscope,UserX,X} from "lucide-react";
import {csrfHeader} from "../../lib/clinical-bff";
import {showTime} from "../../lib/facility-profile";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {StateMessage} from "../dashboards/kit";
import {TabList,type TabItem} from "../dashboards/kit/Controls";
import styles from "./TriageAssessmentWorkspace.module.css";
import q from "./ConsultationQueue.module.css";

/** The signed-in clinician's consultation queue (points they are assigned to). Server order is kept: emergency, acuity, longest wait. */
type Entry={entryId:string;patientId:string;encounterId?:string|null;triageCaseId?:string|null;pointId:string;pointNameEn:string;pointNameFr:string;source:"SCAN"|"TRIAGE"|"REGISTRATION";state:"WAITING"|"CALLED"|"IN_CONSULTATION";revision:number;
 priorityCode:string|null;priorityLabelEn:string|null;priorityLabelFr:string|null;emergency:boolean;paymentState:string|null;queuedAt:string;calledAt:string|null;
 /** Arrival flow 2026-12-09: the day's queue number from registration and the registered age and sex, when the server sends them. */
 queueNumber?:number|string|null;ageYears?:number|null;ageEstimated?:boolean;administrativeSex?:string|null;waitedMinutes?:number|null};
type Data={entries:Entry[];assignedPoints:number;hidden:number;truncated:boolean};
type QueueStage="all"|"emergency"|"waiting"|"called"|"in_consultation";
const TEXT={
 en:{title:"Consultation queue",retry:"Try again",updated:"Updated",loading:"Loading the queue…",failed:"The consultation queue could not be loaded. This does not mean nobody is waiting.",stale:"The last refresh failed; this list may be out of date.",
  noPoint:"You are not assigned to a consultation point. Ask the administrator.",empty:"No patient is waiting at your consultation points.",stageEmpty:"No patients in this queue stage.",hidden:"Patients waiting who are not in your care area, not shown",truncated:"The list is long; not every patient is shown.",
  tabAll:"All",tabEmergency:"Emergency",tabWaiting:"Waiting",tabCalled:"Called",tabActive:"In Consultation",tabsLabel:"Queue stages",
  emergency:"Emergency",unranked:"Priority not set",ranked:"Priority set",unpaid:"Payment not cleared",waiting:"min waiting",SCAN:"Checked in by QR",TRIAGE:"Sent by triage",REGISTRATION:"From registration",
  WAITING:"Waiting",CALLED:"Called",IN_CONSULTATION:"In consultation",colPatient:"Patient",colWait:"Waiting time",colPriority:"Priority",colAction:"Action",consult:"Consult",triage:"Triage",call:"Call",recall:"Call again",noAnswer:"No answer",start:"Start consultation",resume:"Resume chart",complete:"Finish",remove:"Remove",reason:"Reason for removing",confirm:"Confirm removal",cancel:"Cancel",
  refused:"The action could not be confirmed. Check the updated queue before trying again.",
  view:"Triage",handoffFailed:"The chart could not be opened for this session. Refresh the queue and try again."},
 fr:{title:"File de consultation",retry:"Réessayer",updated:"Mis à jour à",loading:"Chargement de la file…",failed:"La file de consultation n'a pas pu être chargée. Cela ne signifie pas que personne n'attend.",stale:"La dernière actualisation a échoué ; cette liste peut être périmée.",
  noPoint:"Vous n'êtes affecté à aucun point de consultation. Contactez l'administrateur.",empty:"Aucun patient n'attend à vos points de consultation.",stageEmpty:"Aucun patient dans cette étape.",hidden:"Patients en attente hors de votre secteur de soins, non affichés",truncated:"La liste est longue ; tous les patients ne sont pas affichés.",
  tabAll:"Tous",tabEmergency:"Urgence",tabWaiting:"En attente",tabCalled:"Appelés",tabActive:"En consultation",tabsLabel:"Étapes de la file",
  emergency:"Urgence",unranked:"Priorité non définie",ranked:"Priorité définie",unpaid:"Paiement non validé",waiting:"min d'attente",SCAN:"Arrivée par code QR",TRIAGE:"Orienté par le triage",REGISTRATION:"Depuis l'accueil",
  WAITING:"En attente",CALLED:"Appelé",IN_CONSULTATION:"En consultation",colPatient:"Patient",colWait:"Attente",colPriority:"Priorité",colAction:"Action",consult:"Consulter",triage:"Triage",call:"Appeler",recall:"Rappeler",noAnswer:"Sans réponse",start:"Commencer la consultation",resume:"Reprendre le dossier",complete:"Terminer",remove:"Retirer",reason:"Motif du retrait",confirm:"Confirmer le retrait",cancel:"Annuler",
  refused:"L’action n’a pas pu être confirmée. Vérifiez la file actualisée avant de réessayer.",
  view:"Triage",handoffFailed:"Le dossier n’a pas pu être ouvert pour cette session. Actualisez la file et réessayez."}
} as const;
const CLEARED=["PAID","INSURED","CREDIT","EXEMPT","NOT_REQUIRED","EMERGENCY_BYPASS"];
const BASE="/api/clinical/triage/consultation/queue";
export function ConsultationQueue({lang}:{lang:"en"|"fr"}){
 const t=TEXT[lang];
 /** After a confirmed START the chart opens through a client-side link (no router hook, so the queue also renders outside the app router, e.g. on role homes). */
 const [go,setGo]=useState(""),goRef=useRef<HTMLAnchorElement>(null);
 useEffect(()=>{if(go){goRef.current?.click();setGo("");}},[go]);
 const [data,setData]=useState<Data|null>(null),[state,setState]=useState<"loading"|"ready"|"failed"|"hidden">("loading"),[stale,setStale]=useState(false);
 const [stage,setStage]=useState<QueueStage>("all"),[handoffFailed,setHandoffFailed]=useState(false);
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
 /** The selected patient, visit and triage ticket go to the chart in memory only (never in the address), bound to this session. */
 function prepareChart(entry:Entry){
  const allowed=handoffQueueWorkspace({patient:entry.patientId,encounter:entry.encounterId??"",...(entry.triageCaseId?{triageEntryId:entry.entryId}:{})},clinicalWorkspaceSessionBoundary());
  setHandoffFailed(!allowed);
  return allowed;
 }

 async function act(entry:Entry,action:"CALL"|"NO_ANSWER"|"START"|"COMPLETE"|"REMOVE",why?:string){
  if(sending.current)return;
  sending.current=true;setBusy(true);setRefused(false);
  let ok=false;
  try{
   const r=await fetch(BASE+"/"+entry.entryId,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",
    body:JSON.stringify({action,expectedRevision:entry.revision,...(why?{reason:why}:{})})});
   if(r.status===200){
    const receipt=await r.json() as {entryId?:unknown;revision?:unknown;state?:unknown}|null;
    // Only a receipt for this ticket at the next revision (and, for START, now in consultation) counts as confirmed.
    if(receipt?.entryId!==entry.entryId||receipt.revision!==entry.revision+1||(action==="START"&&receipt.state!=="IN_CONSULTATION"))setRefused(true);
    else{ok=true;setRemoving("");setReason("");}
   }else setRefused(true);
  }catch{setRefused(true);}
  await load();sending.current=false;setBusy(false);
  if(ok&&action==="START"&&prepareChart(entry))setGo(CLINICAL_WORKSPACE_ROUTE);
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
  {handoffFailed&&<p className={styles.alert} role="alert">{t.handoffFailed}</p>}
  {refused&&<p className={styles.alert} role="alert"><CircleAlert aria-hidden="true"/>{t.refused}</p>}
  {state==="ready"&&data&&<>
   {stale&&<StateMessage kind="unavailable" message={t.stale} action={retry}/>}
   <TabList idPrefix="consult-queue" label={t.tabsLabel} tabs={stageTabs} active={stage} onChange={setStage}/>
   {entries.length===0&&(data.assignedPoints===0?<StateMessage kind="unavailable" message={t.noPoint}/>:
     data.hidden===0&&<StateMessage kind="empty" message={t.empty}/>)}
   {entries.length>0&&filtered.length===0&&<StateMessage kind="empty" message={t.stageEmpty}/>}
   {data.hidden>0&&<p className={styles.note} role="note"><CircleAlert aria-hidden="true"/>{t.hidden}: {data.hidden}</p>}
   {data.truncated&&<p className={styles.hint} role="note">{t.truncated}</p>}
   {/* The platform list pattern (globals.css .list-rows): one separate strip per patient, labelled columns, actions with their words. */}
   {filtered.length>0&&<div className="list-rows-wrap"><table className={"list-rows "+q.table}>
    <thead><tr><th scope="col">{t.colPatient}</th><th scope="col">{t.colWait}</th><th scope="col">{t.colPriority}</th><th scope="col">{t.colAction}</th></tr></thead>
    <tbody>{filtered.map(e=>{const minutes=Math.max(0,Math.floor((now-Date.parse(e.queuedAt))/60000)),ranked=Boolean(e.priorityCode||e.priorityLabelEn||e.priorityLabelFr);
     const facts=queueRowFacts(e,lang),point=lang==="fr"?e.pointNameFr:e.pointNameEn;
     return <tr key={e.entryId} className={e.emergency?q.emergencyRow:undefined} data-emergency={e.emergency||undefined} data-state={e.state}>
      <td data-label={t.colPatient} data-primary="">
       <Link href={CLINICAL_WORKSPACE_ROUTE} className={q.patientLink} prefetch={false} onNavigate={ev=>{if(!prepareChart(e))ev.preventDefault();}}><strong>{patientLabel(who[e.patientId],lang)}</strong></Link>
       {facts&&<span className={q.sub} title={point||undefined}>{facts}</span>}
      </td>
      <td data-label={t.colWait} data-time="">
       <span className={q.wait}><Clock aria-hidden="true"/>{minutes>=60?Math.floor(minutes/60)+" h "+(minutes%60)+" min":minutes+" min"}</span>
       <span className={q.sub} title={t[e.source]+" · "+showTime(e.queuedAt)}>{t[e.state]}</span>
      </td>
      <td data-label={t.colPriority}><span className={q.chips}>
       {e.emergency&&<span className={q.chip} data-tone="danger"><Siren aria-hidden="true"/>{t.emergency}</span>}
       {ranked?<span className={q.chip} data-tone={e.emergency?"danger":"neutral"}>{(lang==="fr"?e.priorityLabelFr:e.priorityLabelEn)??t.ranked}</span>:!e.emergency&&<span className={q.sub}>{t.unranked}</span>}
       {e.paymentState&&!CLEARED.includes(e.paymentState)&&<span className={q.chip} data-tone="warning"><CreditCard aria-hidden="true"/>{t.unpaid}</span>}
      </span></td>
      <td data-label={t.colAction} data-action="">
      {removing===e.entryId?<form className={q.remove} noValidate onSubmit={ev=>{ev.preventDefault();if(reason.trim())void act(e,"REMOVE",reason.trim());}}>
        <label className={styles.field}>{t.reason}<input value={reason} maxLength={200} onChange={ev=>setReason(ev.target.value)} autoComplete="off"/></label>
        <div className={styles.actions}><button type="submit" className={styles.primary} disabled={busy||!reason.trim()}><Check aria-hidden="true"/>{t.confirm}</button>
         <button type="button" className={styles.secondary} onClick={()=>setRemoving("")}><X aria-hidden="true"/>{t.cancel}</button></div></form>:
       <div className={q.rowActions}>
        {e.state==="WAITING"&&<button type="button" className={styles.primary} disabled={busy} onClick={()=>void act(e,"CALL")}><PhoneCall aria-hidden="true"/>{e.calledAt?t.recall:t.call}</button>}
        {e.state==="WAITING"&&<button type="button" className={styles.secondary} title={t.start} disabled={busy} onClick={()=>void act(e,"START")}><Stethoscope aria-hidden="true"/>{t.consult}</button>}
        {e.state==="CALLED"&&<button type="button" className={styles.primary} title={t.start} disabled={busy} onClick={()=>void act(e,"START")}><Stethoscope aria-hidden="true"/>{t.consult}</button>}
        {e.state==="CALLED"&&<button type="button" className={styles.secondary} disabled={busy} onClick={()=>void act(e,"NO_ANSWER")}><PhoneMissed aria-hidden="true"/>{t.noAnswer}</button>}
        {e.state==="IN_CONSULTATION"&&<Link href={CLINICAL_WORKSPACE_ROUTE} prefetch={false} className={styles.primary} onNavigate={ev=>{if(!prepareChart(e))ev.preventDefault();}}><Stethoscope aria-hidden="true"/>{t.resume}</Link>}
        {e.state==="IN_CONSULTATION"&&<button type="button" className={styles.secondary} disabled={busy} onClick={()=>void act(e,"COMPLETE")}><Check aria-hidden="true"/>{t.complete}</button>}
        <button type="button" className={styles.secondary} aria-haspopup="dialog" aria-label={t.view+": "+patientLabel(who[e.patientId],lang)} onClick={()=>setViewing(e.entryId)}><ClipboardList aria-hidden="true"/>{t.triage}</button>
        <button type="button" className={q.iconBtn} aria-label={t.remove+": "+patientLabel(who[e.patientId],lang)} title={t.remove} disabled={busy} onClick={()=>{setRemoving(e.entryId);setReason("");}}><UserX aria-hidden="true"/></button>
       </div>}
      </td>
     </tr>;})}</tbody></table></div>}
  </>}
  {(()=>{const v=entries.find(e=>e.entryId===viewing);
   return <DetailPanel open={Boolean(v)} onClose={()=>setViewing("")} title={v?t.view+" · "+patientLabel(who[v.patientId],lang):t.view} closeLabel={lang==="fr"?"Fermer":"Close"}>
    {v&&<QueueTriageRecord entryId={v.entryId} lang={lang}/>}
   </DetailPanel>;})()}
 </section>;
}
export default ConsultationQueue;
