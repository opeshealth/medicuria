"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {clinicalWorkspaceSessionBoundary,CLINICAL_WORKSPACE_ROUTE,handoffQueueWorkspace} from "../../lib/clinical-notes-and-diagnoses/clinical-workspace-entry";
import {QueueTriageRecord} from "./QueueTriageRecord";
import {DetailPanel} from "../ui/DetailPanel";
import {queueRowFacts} from "../../lib/consultation/patient-summary.mjs";
import {Check,CircleAlert,ClipboardList,Clock,CreditCard,PhoneCall,PhoneMissed,RefreshCw,Siren,Stethoscope,UserRound,UserX,X} from "lucide-react";
import {newIntentKey} from "../../lib/clinical-bff";
import {postQueueAction,QUEUE_API} from "../../lib/consultation/queue-client";
import {queueCommand,rowAction,sameCommand,sendQueueCommand,type QueueAction,type QueueCommand} from "../../lib/consultation/queue-commands.mjs";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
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
 /** First delivery: when the consultation started and the staff member who started it (null until it is started). */
 startedAt?:string|null;startedBy?:string|null;
 /** Arrival flow 2026-12-09: the day's queue number from registration and the registered age and sex, when the server sends them. */
 queueNumber?:number|string|null;ageYears?:number|null;ageEstimated?:boolean;administrativeSex?:string|null;waitedMinutes?:number|null};
type Data={entries:Entry[];assignedPoints:number;hidden:number;truncated:boolean};
type QueueStage="all"|"emergency"|"waiting"|"called"|"in_consultation";
const TEXT={
 en:{title:"Consultation queue",retry:"Try again",updated:"Updated",loading:"Loading the queue…",failed:"The consultation queue could not be loaded. This does not mean nobody is waiting.",stale:"The last refresh failed; this list may be out of date.",
  noPoint:"You are not assigned to a consultation point. Ask the administrator.",empty:"No patient is waiting at your consultation points.",stageEmpty:"No patients in this queue stage.",hidden:"Patients waiting who are not in your care area, not shown",truncated:"The list is long; not every patient is shown.",
  tabAll:"All",tabEmergency:"Emergency",tabWaiting:"Waiting",tabCalled:"Called",tabActive:"In Consultation",tabsLabel:"Queue stages",
  emergency:"Emergency",unranked:"Priority not set",ranked:"Priority set",unpaid:"Payment not cleared",waiting:"min waiting",SCAN:"Checked in by QR",TRIAGE:"Sent by triage",REGISTRATION:"From registration",
  WAITING:"Waiting",CALLED:"Called",IN_CONSULTATION:"In consultation",colPatient:"Patient",colWait:"Waiting time",colPriority:"Priority",colAction:"Action",triage:"Triage",call:"Call",recall:"Call again",noAnswer:"No answer",start:"Start consultation",resume:"Resume consultation",complete:"Finish",remove:"Remove",reason:"Reason for removing",confirm:"Confirm removal",cancel:"Cancel",
  withRole:"With {role}",withOther:"With another clinician",since:"since",
  refused:"The action could not be confirmed. Check the updated queue before trying again.",
  changed:"The queue changed before your action was recorded, so nothing was done. The list is now up to date: check it and try again.",
  noReply:"The server did not answer. Your action is kept: trying again will not record it twice.",
  view:"Triage",handoffFailed:"The chart could not be opened for this session. Refresh the queue and try again."},
 fr:{title:"File de consultation",retry:"Réessayer",updated:"Mis à jour à",loading:"Chargement de la file…",failed:"La file de consultation n'a pas pu être chargée. Cela ne signifie pas que personne n'attend.",stale:"La dernière actualisation a échoué ; cette liste peut être périmée.",
  noPoint:"Vous n'êtes affecté à aucun point de consultation. Contactez l'administrateur.",empty:"Aucun patient n'attend à vos points de consultation.",stageEmpty:"Aucun patient dans cette étape.",hidden:"Patients en attente hors de votre secteur de soins, non affichés",truncated:"La liste est longue ; tous les patients ne sont pas affichés.",
  tabAll:"Tous",tabEmergency:"Urgence",tabWaiting:"En attente",tabCalled:"Appelés",tabActive:"En consultation",tabsLabel:"Étapes de la file",
  emergency:"Urgence",unranked:"Priorité non définie",ranked:"Priorité définie",unpaid:"Paiement non validé",waiting:"min d'attente",SCAN:"Arrivée par code QR",TRIAGE:"Orienté par le triage",REGISTRATION:"Depuis l'accueil",
  WAITING:"En attente",CALLED:"Appelé",IN_CONSULTATION:"En consultation",colPatient:"Patient",colWait:"Attente",colPriority:"Priorité",colAction:"Action",triage:"Triage",call:"Appeler",recall:"Rappeler",noAnswer:"Sans réponse",start:"Commencer la consultation",resume:"Reprendre la consultation",complete:"Terminer",remove:"Retirer",reason:"Motif du retrait",confirm:"Confirmer le retrait",cancel:"Annuler",
  withRole:"Avec {role}",withOther:"Avec un autre clinicien",since:"depuis",
  refused:"L’action n’a pas pu être confirmée. Vérifiez la file actualisée avant de réessayer.",
  changed:"La file a changé avant l’enregistrement de votre action : rien n’a été fait. La liste est maintenant à jour : vérifiez-la puis réessayez.",
  noReply:"Le serveur n’a pas répondu. Votre action est conservée : réessayer ne l’enregistrera pas deux fois.",
  view:"Triage",handoffFailed:"Le dossier n’a pas pu être ouvert pour cette session. Actualisez la file et réessayez."}
} as const;
const CLEARED=["PAID","INSURED","CREDIT","EXEMPT","NOT_REQUIRED","EMERGENCY_BYPASS"];
const BASE=QUEUE_API;
type Notice=""|"refused"|"changed"|"noReply";
/** A colleague's consultation in progress: a plain state, never an action. The role is the colleague's position in the staff directory, when it can be read. */
function WithColleague({startedBy,startedAt,lang}:{startedBy:string;startedAt?:string|null;lang:"en"|"fr"}){
 const t=TEXT[lang],role=useStaffDirectory().find(startedBy)?.role?.trim();
 return <span className={q.state} data-with-colleague=""><UserRound aria-hidden="true"/>{(role?t.withRole.replace("{role}",role):t.withOther)+(startedAt?" "+t.since+" "+showTime(startedAt):"")}</span>;
}
export function ConsultationQueue({lang}:{lang:"en"|"fr"}){
 const t=TEXT[lang],me=useCurrentStaff();
 /** After a confirmed START the chart opens through a client-side link (no router hook, so the queue also renders outside the app router, e.g. on role homes). */
 const [go,setGo]=useState(""),goRef=useRef<HTMLAnchorElement>(null);
 useEffect(()=>{if(go){goRef.current?.click();setGo("");}},[go]);
 const [data,setData]=useState<Data|null>(null),[state,setState]=useState<"loading"|"ready"|"failed"|"hidden">("loading"),[stale,setStale]=useState(false);
 const [stage,setStage]=useState<QueueStage>("all"),[handoffFailed,setHandoffFailed]=useState(false);
 const [at,setAt]=useState<Date|null>(null),[removing,setRemoving]=useState(""),[reason,setReason]=useState(""),[notice,setNotice]=useState<Notice>(""),[busy,setBusy]=useState(false),[viewing,setViewing]=useState("");
 const sending=useRef(false);
 /** The action whose reply was lost, kept exactly as sent: "Try again" (or the same press again) repeats it with the same command id. */
 const kept=useRef<{command:QueueCommand;entry:Entry}|null>(null);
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
 /**
  * The selected patient, visit and ticket go to the chart in memory only (never in the address), bound to this session.
  * `startedVisit` is the visit clinical-core opened when this clinician pressed Start (null: the chart asks for the visit, as before).
  * The ticket is named only for a consultation in progress that this clinician may resume, so the chart can finish it.
  */
 function prepareChart(entry:Entry,started?:{encounterId:string|null}){
  const inProgress=started!==undefined||rowAction(entry,me)==="resume";
  const allowed=handoffQueueWorkspace({patient:entry.patientId,encounter:started?.encounterId??entry.encounterId??"",...(entry.triageCaseId?{triageEntryId:entry.entryId}:{}),...(inProgress?{ticketId:entry.entryId}:{})},clinicalWorkspaceSessionBoundary());
  setHandoffFailed(!allowed);
  return allowed;
 }

 /** Sends one command. A lost reply is repeated once with the identical request; clinical-core answers a repeat with the first answer. */
 async function send(entry:Entry,command:QueueCommand){
  if(sending.current)return;
  sending.current=true;setBusy(true);setNotice("");
  kept.current={command,entry};
  const outcome=await sendQueueCommand(command,body=>postQueueAction(command.entryId,body));
  if(outcome.kind!=="unreachable")kept.current=null;
  if(outcome.kind==="done"){setRemoving("");setReason("");}
  else setNotice(outcome.kind==="stale"?"changed":outcome.kind==="unreachable"?"noReply":"refused");
  // The queue is read again after every answer, so a refusal or a changed ticket is shown against the current list.
  await load();sending.current=false;setBusy(false);
  if(outcome.kind==="done"&&command.body.action==="START"&&prepareChart(entry,{encounterId:outcome.receipt.encounterId}))setGo(CLINICAL_WORKSPACE_ROUTE);
 }
 /** One press is one command id; the same press on the unchanged ticket after a lost reply reuses it. */
 function act(entry:Entry,action:QueueAction,why?:string){
  const last=kept.current;
  void send(entry,last&&sameCommand(last.command,entry,action,why)?last.command:queueCommand(entry,action,newIntentKey(),why));
 }
 function tryAgain(){const last=kept.current;if(last)void send(last.entry,last.command);}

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
  {(notice==="refused"||notice==="changed")&&<p className={styles.alert} role="alert"><CircleAlert aria-hidden="true"/>{notice==="changed"?t.changed:t.refused}</p>}
  {notice==="noReply"&&<div className={styles.alert} role="alert" data-queue-no-reply=""><CircleAlert aria-hidden="true"/><div className={q.lost}><span>{t.noReply}</span>
   <button type="button" className={styles.secondary} disabled={busy} onClick={tryAgain}><RefreshCw aria-hidden="true"/>{t.retry}</button></div></div>}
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
     const facts=queueRowFacts(e,lang),point=lang==="fr"?e.pointNameFr:e.pointNameEn,main=rowAction(e,me);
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
      {removing===e.entryId?<form className={q.remove} noValidate onSubmit={ev=>{ev.preventDefault();if(reason.trim())act(e,"REMOVE",reason.trim());}}>
        <label className={styles.field}>{t.reason}<input value={reason} maxLength={200} onChange={ev=>setReason(ev.target.value)} autoComplete="off"/></label>
        <div className={styles.actions}><button type="submit" className={styles.primary} disabled={busy||!reason.trim()}><Check aria-hidden="true"/>{t.confirm}</button>
         <button type="button" className={styles.secondary} onClick={()=>setRemoving("")}><X aria-hidden="true"/>{t.cancel}</button></div></form>:
       <div className={q.rowActions}>
        {/* One filled button per row, by state: Call, then Start consultation, then Resume consultation for the clinician who started it. */}
        {main==="call"&&<button type="button" className={styles.primary} disabled={busy} onClick={()=>act(e,"CALL")}><PhoneCall aria-hidden="true"/>{e.calledAt?t.recall:t.call}</button>}
        {main==="call"&&<button type="button" className={styles.secondary} disabled={busy} onClick={()=>act(e,"START")}><Stethoscope aria-hidden="true"/>{t.start}</button>}
        {main==="start"&&<button type="button" className={styles.primary} disabled={busy} onClick={()=>act(e,"START")}><Stethoscope aria-hidden="true"/>{t.start}</button>}
        {main==="start"&&<button type="button" className={styles.secondary} disabled={busy} onClick={()=>act(e,"NO_ANSWER")}><PhoneMissed aria-hidden="true"/>{t.noAnswer}</button>}
        {main==="resume"&&<Link href={CLINICAL_WORKSPACE_ROUTE} prefetch={false} className={styles.primary} onNavigate={ev=>{if(!prepareChart(e))ev.preventDefault();}}><Stethoscope aria-hidden="true"/>{t.resume}</Link>}
        {main==="resume"&&<button type="button" className={styles.secondary} disabled={busy} onClick={()=>act(e,"COMPLETE")}><Check aria-hidden="true"/>{t.complete}</button>}
        {main==="with-other"&&e.startedBy&&<WithColleague startedBy={e.startedBy} startedAt={e.startedAt} lang={lang}/>}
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
