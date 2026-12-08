"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {clinicalWorkspaceSessionBoundary,CLINICAL_WORKSPACE_ROUTE,handoffQueueWorkspace} from "../../lib/m05/clinical-workspace-entry";
import {Check,CircleAlert,Clock,CreditCard,Siren,PhoneCall,PhoneMissed,Play,RefreshCw,Stethoscope,UserX,X} from "lucide-react";
import {csrfHeader} from "../../lib/clinical-bff";
import {showTime} from "../../lib/facility-profile";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {StateMessage} from "../dashboards/kit";
import styles from "./TriageAssessmentWorkspace.module.css";
import q from "./ConsultationQueue.module.css";

/** The signed-in clinician's consultation queue (points they are assigned to). Server order is kept: emergency, acuity, longest wait. */
type Entry={entryId:string;patientId:string;encounterId?:string|null;triageCaseId?:string|null;pointId:string;pointNameEn:string;pointNameFr:string;source:"SCAN"|"TRIAGE"|"REGISTRATION";state:"WAITING"|"CALLED"|"IN_CONSULTATION";revision:number;
 priorityCode:string|null;priorityLabelEn:string|null;priorityLabelFr:string|null;emergency:boolean;paymentState:string|null;queuedAt:string;calledAt:string|null};
type Data={entries:Entry[];assignedPoints:number;hidden:number;truncated:boolean};
const TEXT={
 en:{title:"My consultation queue",retry:"Try again",updated:"Updated",loading:"Loading the queue…",failed:"The consultation queue could not be loaded. This does not mean nobody is waiting.",stale:"The last refresh failed; this list may be out of date.",
  noPoint:"You are not assigned to a consultation point. Ask the administrator.",empty:"No patient is waiting at your consultation points.",hidden:"Patients waiting who are not in your care area, not shown",truncated:"The list is long; not every patient is shown.",
  emergency:"Emergency",unranked:"Priority not set",ranked:"Priority set",unpaid:"Payment not cleared",waiting:"min waiting",SCAN:"Checked in by QR",TRIAGE:"Sent by triage",REGISTRATION:"From registration",
  WAITING:"Waiting",CALLED:"Called",IN_CONSULTATION:"In consultation",call:"Call",recall:"Call again",noAnswer:"No answer — return to waiting",start:"Start consultation",complete:"Finish",remove:"Remove",reason:"Reason for removing",confirm:"Confirm removal",cancel:"Cancel",
  refused:"The action could not be confirmed. Check the updated queue before trying again.",
  resume:"Resume consultation",more:"Queue actions",all:"All statuses",filter:"Queue status",noMatch:"No patients with this status.",handoffFailed:"The chart could not be opened for this session. Refresh the queue and try again."},
 fr:{title:"Ma file de consultation",retry:"Réessayer",updated:"Mis à jour à",loading:"Chargement de la file…",failed:"La file de consultation n'a pas pu être chargée. Cela ne signifie pas que personne n'attend.",stale:"La dernière actualisation a échoué ; cette liste peut être périmée.",
  noPoint:"Vous n'êtes affecté à aucun point de consultation. Contactez l'administrateur.",empty:"Aucun patient n'attend à vos points de consultation.",hidden:"Patients en attente hors de votre secteur de soins, non affichés",truncated:"La liste est longue ; tous les patients ne sont pas affichés.",
  emergency:"Urgence",unranked:"Priorité non définie",ranked:"Priorité définie",unpaid:"Paiement non validé",waiting:"min d'attente",SCAN:"Arrivée par code QR",TRIAGE:"Orienté par le triage",REGISTRATION:"Depuis l'accueil",
  WAITING:"En attente",CALLED:"Appelé",IN_CONSULTATION:"En consultation",call:"Appeler",recall:"Rappeler",noAnswer:"Sans réponse — remettre en attente",start:"Commencer la consultation",complete:"Terminer",remove:"Retirer",reason:"Motif du retrait",confirm:"Confirmer le retrait",cancel:"Annuler",
  refused:"L’action n’a pas pu être confirmée. Vérifiez la file actualisée avant de réessayer.",
  resume:"Reprendre la consultation",more:"Actions de la file",all:"Tous les statuts",filter:"Statut dans la file",noMatch:"Aucun patient à ce statut.",handoffFailed:"Le dossier n’a pas pu être ouvert pour cette session. Actualisez la file et réessayez."}
} as const;
// An emergency is seen first and billed later, so it is never shown as "Payment not cleared".
const CLEARED=["PAID","INSURED","CREDIT","EXEMPT","NOT_REQUIRED","EMERGENCY_BYPASS"];
const BASE="/api/clinical/triage/consultation/queue";
export function ConsultationQueue({lang}:{lang:"en"|"fr"}){
 const t=TEXT[lang],router=useRouter();
 const [filter,setFilter]=useState<Entry["state"]|"ALL">("ALL"),[handoffFailed,setHandoffFailed]=useState(false);
 const [data,setData]=useState<Data|null>(null),[state,setState]=useState<"loading"|"ready"|"failed"|"hidden">("loading"),[stale,setStale]=useState(false);
 const [at,setAt]=useState<Date|null>(null),[removing,setRemoving]=useState(""),[reason,setReason]=useState(""),[refused,setRefused]=useState(false),[busy,setBusy]=useState(false);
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
 function prepareChart(entry:Entry){
  const allowed=handoffQueueWorkspace({patient:entry.patientId,encounter:entry.encounterId??"",...(entry.triageCaseId?{triageEntryId:entry.entryId}:{})},clinicalWorkspaceSessionBoundary());
  setHandoffFailed(!allowed);
  return allowed;
 }
 async function act(entry:Entry,action:"CALL"|"NO_ANSWER"|"START"|"COMPLETE"|"REMOVE",why?:string){
  if(sending.current)return;
  sending.current=true;setBusy(true);setRefused(false);
  try{
   const r=await fetch(BASE+"/"+entry.entryId,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",
    body:JSON.stringify({action,expectedRevision:entry.revision,...(why?{reason:why}:{})})});
   if(r.status===200){
    const receipt=await r.json();
    if(receipt?.entryId!==entry.entryId||receipt.revision!==entry.revision+1||(action==="START"&&receipt.state!=="IN_CONSULTATION")){setRefused(true);}
    else{
     setRemoving("");setReason("");
     if(action==="START"&&prepareChart(entry))router.push(CLINICAL_WORKSPACE_ROUTE);
    }
   }else setRefused(true);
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
  {handoffFailed&&<p className={styles.alert} role="alert">{t.handoffFailed}</p>}
  {refused&&<p className={styles.alert} role="alert"><CircleAlert aria-hidden="true"/>{t.refused}</p>}
  {state==="ready"&&data&&<>
   {stale&&<StateMessage kind="unavailable" message={t.stale} action={retry}/>}
   {data.entries.length===0&&(data.assignedPoints===0?<StateMessage kind="unavailable" message={t.noPoint}/>:
     data.hidden===0&&<StateMessage kind="empty" message={t.empty}/>)}
   {data.hidden>0&&<p className={styles.note} role="note"><CircleAlert aria-hidden="true"/>{t.hidden}: {data.hidden}</p>}
   {data.truncated&&<p className={styles.hint} role="note">{t.truncated}</p>}
   {data.entries.length>0&&<label className={q.filter}>{t.filter}<select value={filter} onChange={ev=>setFilter(ev.target.value as typeof filter)}>
    <option value="ALL">{t.all}</option>{(["WAITING","CALLED","IN_CONSULTATION"] as const).map(key=><option value={key} key={key}>{t[key]}</option>)}
   </select></label>}
   {data.entries.length>0&&filter!=="ALL"&&!data.entries.some(e=>e.state===filter)&&<p role="status">{t.noMatch}</p>}
   <ol className={q.list}>{data.entries.filter(e=>filter==="ALL"||e.state===filter).map(e=>{const minutes=Math.max(0,Math.floor((now-Date.parse(e.queuedAt))/60000));
    return <li key={e.entryId} className={q.item} data-emergency={e.emergency||undefined}>
     <div className={q.who}><Link href={CLINICAL_WORKSPACE_ROUTE} className={q.patientLink} prefetch={false} onNavigate={ev=>{if(!prepareChart(e))ev.preventDefault();}}>{patientLabel(who[e.patientId],lang)}</Link>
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
      <div className={q.rowActions}>
       {e.state==="WAITING"&&<button type="button" className={styles.primary} disabled={busy} onClick={()=>void act(e,"CALL")}><PhoneCall aria-hidden="true"/>{e.calledAt?t.recall:t.call}</button>}
       {e.state==="CALLED"&&<button type="button" className={styles.primary} disabled={busy} onClick={()=>void act(e,"START")}><Play aria-hidden="true"/>{t.start}</button>}
       {e.state==="IN_CONSULTATION"&&<Link href={CLINICAL_WORKSPACE_ROUTE} prefetch={false} className={styles.primary} onNavigate={ev=>{if(!prepareChart(e))ev.preventDefault();}}><Stethoscope aria-hidden="true"/>{t.resume}</Link>}
       <details className={q.more}><summary>{t.more}</summary><div className={q.options}>
        {e.state==="WAITING"&&<button className={styles.secondary} disabled={busy} onClick={()=>void act(e,"START")}><Play aria-hidden="true"/>{t.start}</button>}
        {e.state==="CALLED"&&<button className={styles.secondary} disabled={busy} onClick={()=>void act(e,"NO_ANSWER")}><PhoneMissed aria-hidden="true"/>{t.noAnswer}</button>}
        {e.state==="IN_CONSULTATION"&&<button className={styles.secondary} disabled={busy} onClick={()=>void act(e,"COMPLETE")}><Check aria-hidden="true"/>{t.complete}</button>}
        <button className={styles.secondary} disabled={busy} onClick={()=>{setRemoving(e.entryId);setReason("");}}><UserX aria-hidden="true"/>{t.remove}</button>
       </div></details>
      </div>}

    </li>;})}</ol>
  </>}
 </section>;
}
export default ConsultationQueue;
