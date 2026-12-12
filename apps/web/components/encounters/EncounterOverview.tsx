"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {ArrowLeft,CheckCheck,FileText,RefreshCw} from "lucide-react";
import {roleHomes,screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {ticketToFinish} from "../../lib/consultation/consultation-progress.mjs";
import {postQueueAction,QUEUE_API} from "../../lib/consultation/queue-client";
import {queueCommand,sendQueueCommand,ticketForVisit,type OwnConsultation,type QueueCommand} from "../../lib/consultation/queue-commands.mjs";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {useSidebarRoutes} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {stateLabel} from "../../lib/clinical/server-message";
import {newIntentKey,uuid} from "../../lib/clinical-bff";
import {takeContext as takeTaskContext} from "../../lib/clinical-notes-and-diagnoses/task-context";
import {takeClinicalWorkspaceEntry} from "../../lib/clinical-notes-and-diagnoses/clinical-workspace-entry";
import {Badge,ConfirmDialog,StateMessage} from "../dashboards/kit";
import ConsultationOverview from "../consultation/ConsultationOverview";
import {useM05NavigationHandoff} from "../notes/M05TaskLinks";
import {StartVisit} from "../notes/StartVisit";
import baseStyles from "../../app/workforce/referrals/referrals.module.css";
import {CareChartLink} from "../care-chart/CareChartLink";
import {PatientTaskLink} from "./PatientTaskLink";
import {EncounterStatePanel} from "./EncounterCommands";
import {QueueTriageRecord} from "../triage/QueueTriageRecord";
import {PatientContextBar,takeHandedPatient,type PatientVisit} from "./PatientContext";
import {OwnConsultations,useOwnConsultations} from "./OwnConsultations";
import workspace from "./encounter-workspace.module.css";

/**
 * The consultation workspace (sidebar "Consultations"). A patient opened from the queue or from a worklist row arrives
 * with the visit and is shown at once; opened from the menu, the screen asks for the patient with the shared picker.
 * Every step of the consultation starts from here and carries the patient and the visit with it.
 */
type Phase="idle"|"loading"|"ready"|"login"|"denied"|"unavailable";
type Finish="idle"|"busy"|"gone"|"not-started"|"refused"|"no-reply";
const READ_TIMEOUT_MS=20000;
/** The consultation queue lives on the doctor's home; the chart returns there when the consultation is finished. */
const QUEUE_HOME=roleHomes.M05;
const finishText={
 en:{back:"Back to the consultation queue",finish:"Finish consultation",finishTitle:"Finish this consultation?",
  finishMessage:"The patient leaves your consultation queue. Notes, diagnoses and orders already saved stay on the chart; anything not saved is lost.",
  finishConfirm:"Finish and return to the queue",finishing:"Finishing the consultation.",
  finishGone:"This patient is no longer in your consultation queue: the consultation was already finished or the patient was removed.",
  finishNotStarted:"The consultation has not been started from the queue, so it cannot be finished here. Start it from the queue first.",
  finishRefused:"The consultation could not be confirmed as finished. Check the queue before trying again.",
  finishNoReply:"The server did not answer, so it is not known whether the consultation was finished. Try again: it will not be recorded twice."},
 fr:{back:"Retour à la file de consultation",finish:"Terminer la consultation",finishTitle:"Terminer cette consultation ?",
  finishMessage:"Le patient quitte votre file de consultation. Les notes, diagnostics et prescriptions déjà enregistrés restent au dossier ; ce qui n’est pas enregistré est perdu.",
  finishConfirm:"Terminer et revenir à la file",finishing:"Clôture de la consultation.",
  finishGone:"Ce patient n’est plus dans votre file de consultation : la consultation était déjà terminée ou le patient a été retiré.",
  finishNotStarted:"La consultation n’a pas été commencée depuis la file ; elle ne peut pas être terminée ici. Commencez-la d’abord depuis la file.",
  finishRefused:"La fin de la consultation n’a pas pu être confirmée. Vérifiez la file avant de réessayer.",
  finishNoReply:"Le serveur n’a pas répondu : on ne sait pas si la consultation a été terminée. Réessayez : elle ne sera pas enregistrée deux fois."}
} as const;
const text={
 en:{intro:"History, vitals, notes, diagnoses, orders and follow-up for one visit.",loading:"Opening the visit.",login:"Your session has ended. Sign in again to continue.",
  denied:"This visit is not in your care, or your role cannot open it. Choose another patient or ask the ward to assign you.",
  unavailable:"The visit could not be opened. Check the connection and try again.",retry:"Try again",status:"Visit status",documents:"Clinical documents"},
 fr:{intro:"Antécédents, constantes, notes, diagnostics, prescriptions et suivi pour une consultation.",loading:"Ouverture de la consultation.",login:"Votre session est terminée. Reconnectez-vous pour continuer.",
  denied:"Cette consultation n’est pas dans vos soins, ou votre rôle ne permet pas de l’ouvrir. Choisissez un autre patient ou demandez au service de vous l’affecter.",
  unavailable:"La consultation n’a pas pu être ouverte. Vérifiez la connexion et réessayez.",retry:"Réessayer",status:"État de la consultation",documents:"Documents cliniques"}
} as const;

export function EncounterOverview({screen="M04-S02"}:{screen?:"M04-S02"|"M05-S01"}){
 const [lang]=useShellLanguage(),t=text[lang],sidebar=useSidebarRoutes();
 const [visit,setVisit]=useState<PatientVisit>({patient:"",encounter:""});
 const [seeded,setSeeded]=useState(false),[phase,setPhase]=useState<Phase>("idle"),[stage,setStage]=useState(""),[attempt,setAttempt]=useState(0);
 const [noVisits,setNoVisits]=useState(false),[visitListKey,setVisitListKey]=useState(0);
 const opened=useRef("");
 const [unlinkedTicket,setUnlinkedTicket]=useState(""),[triage,setTriage]=useState<{patient:string;entry:string}|null>(null);
 // The queue ticket of the consultation in progress: handed over by the queue, or found again on the server (see below).
 const [ticket,setTicket]=useState<{patient:string;entry:string}|null>(null);
 // The hand-over from the queue lives in memory for the next screen only. After a reload, or when the screen is opened from the menu,
 // the consultation workspace asks the server for the clinician's own consultations in progress and restores itself from the answer.
 const own=useOwnConsultations(screen==="M05-S01");
 const restoreAtLoad=useRef(true);
 useEffect(()=>{
  // Every one-use hand-over is consumed here, so an older one can never reach a later screen.
  const entry=takeClinicalWorkspaceEntry(),task=takeTaskContext(),handed=takeHandedPatient(),chosen=entry??task??handed;
  if(entry&&!entry.encounter)setUnlinkedTicket(entry.patient);
  if(entry?.triageEntryId)setTriage({patient:entry.patient,entry:entry.triageEntryId});
  if(entry?.ticketId)setTicket({patient:entry.patient,entry:entry.ticketId});
  if(chosen){restoreAtLoad.current=false;setVisit({patient:chosen.patient,encounter:chosen.encounter});}
  setSeeded(true);
 },[]);
 const openOwn=useCallback((e:OwnConsultation)=>{
  restoreAtLoad.current=false;
  // A ticket without a visit (the service could not open one) asks for the visit explicitly, as a queue ticket always did.
  setUnlinkedTicket(e.encounterId?"":e.patientId);
  setTriage(e.hasTriage?{patient:e.patientId,entry:e.entryId}:null);
  setTicket({patient:e.patientId,entry:e.entryId});
  setNoVisits(false);
  setVisit({patient:e.patientId,encounter:e.encounterId});
 },[]);
 useEffect(()=>{
  // Opened with no patient in hand: exactly one consultation in progress opens directly; several are listed; none leaves the patient picker.
  if(!seeded||own.phase!=="ready"||!restoreAtLoad.current)return;
  restoreAtLoad.current=false;
  if(own.own?.length===1)openOwn(own.own[0]);
 },[seeded,own.phase,own.own,openOwn]);
 useEffect(()=>{
  if(!uuid.test(visit.patient)||!uuid.test(visit.encounter)){setPhase("idle");setStage("");return;}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),READ_TIMEOUT_MS);
  let live=true;
  // A refresh of the same visit keeps the chart on screen; only a newly chosen visit shows the opening message.
  const key=visit.patient+"/"+visit.encounter;
  setPhase(previous=>previous==="ready"&&opened.current===key?"ready":"loading");
  void (async()=>{
   try{
    const r=await fetch("/api/clinical/longitudinal/"+visit.patient+"/"+visit.encounter+"/summary",{method:"GET",headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
    if(!live)return;
    if(r.status!==200){setPhase(r.status===401?"login":r.status===403||r.status===404?"denied":"unavailable");return;}
    const body=await r.json() as {patientId?:unknown;encounterId?:unknown;data?:{stage?:unknown}};
    if(!live)return;
    if(body?.patientId!==visit.patient||body.encounterId!==visit.encounter||typeof body.data?.stage!=="string"){setPhase("unavailable");return;}
    opened.current=key;setStage(body.data.stage);setPhase("ready");
   }catch{if(live)setPhase("unavailable");}
   finally{clearTimeout(timer);}
  })();
  return()=>{live=false;clearTimeout(timer);controller.abort();};
 },[visit,attempt]);
 const again=useCallback(()=>setAttempt(n=>n+1),[]);
 const onVisitsLoaded=useCallback((rows:unknown[],listed?:boolean)=>setNoVisits(listed===true&&rows.length===0),[]);
 const chartReady=phase==="ready"&&opened.current===visit.patient+"/"+visit.encounter;
 const sendNoteContext=useM05NavigationHandoff(chartReady?visit:null);
 // Finishing from the chart: the queue ticket the patient came from is read again for its current revision, finished,
 // and only a receipt for that ticket at the next revision counts; then the doctor is back on the queue, which reads itself again.
 const f=finishText[lang];
 const router=useRouter();
 const who=usePatientIdentities(visit.patient?[visit.patient]:[]);
 const patientName=patientLabel(who[visit.patient],lang);
 const [confirmFinish,setConfirmFinish]=useState(false),[finish,setFinish]=useState<Finish>("idle");
 // "Finish consultation" is offered whenever the open visit belongs to a ticket in consultation that this clinician started:
 // the ticket the queue handed over, or (after a reload, or when the visit was opened from a list) the one the server returned.
 const ticketId=screen!=="M05-S01"?null:ticket&&ticket.patient===visit.patient?ticket.entry:ticketForVisit(own.own,visit.patient,visit.encounter)?.entryId??null;
 const fromQueue=ticketId!==null;
 /** The COMPLETE whose reply was lost, kept exactly as sent: trying again repeats it with the same command id and is not recorded twice. */
 const keptFinish=useRef<QueueCommand|null>(null);
 useEffect(()=>{setFinish("idle");setConfirmFinish(false);},[visit.patient,visit.encounter]);
 const forgetOwn=own.forget;
 const finishConsultation=useCallback(async()=>{
  if(!ticketId||finish==="busy")return;
  setFinish("busy");
  try{
   let command=keptFinish.current?.entryId===ticketId?keptFinish.current:null;
   if(!command){
    const r=await fetch(QUEUE_API,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
    const ticket=ticketToFinish(r.status===200?await r.json():null,ticketId);
    if(ticket.kind!=="ready"){setConfirmFinish(false);setFinish(ticket.kind==="gone"?"gone":ticket.kind==="not-started"?"not-started":"refused");return;}
    command=queueCommand(ticket,"COMPLETE",newIntentKey());
   }
   keptFinish.current=command;
   const sent=command;
   // Only a receipt for this ticket at the next revision counts (same rule as the queue); a lost reply is repeated once, unchanged.
   const outcome=await sendQueueCommand(sent,body=>postQueueAction(sent.entryId,body));
   setConfirmFinish(false);
   if(outcome.kind==="unreachable"){setFinish("no-reply");return;}
   keptFinish.current=null;
   if(outcome.kind!=="done"){setFinish("refused");return;}
   setFinish("idle");setTriage(null);setTicket(null);forgetOwn(ticketId);
   router.push(QUEUE_HOME);
  }catch{setConfirmFinish(false);setFinish("refused");}
 },[ticketId,finish,router,forgetOwn]);
 return <section className={baseStyles.root+" "+workspace.root+" "+workspace.stack} lang={lang} data-real-screen-id={screen}>
  <header className={workspace.stack}><h1>{screenLabel(screen,lang)}</h1><p className="form-note">{t.intro}</p>
   {screen==="M05-S01"&&<div className={workspace.context}>
    <Link href={QUEUE_HOME} className="button-secondary" prefetch={false}><ArrowLeft className="icon-md" aria-hidden="true"/>{f.back}</Link>
    {fromQueue&&chartReady&&<button type="button" className="button-primary" aria-haspopup="dialog" disabled={finish==="busy"} onClick={()=>setConfirmFinish(true)}><CheckCheck className="icon-md" aria-hidden="true"/>{f.finish}</button>}
   </div>}
   <div aria-live="polite">
    {finish==="busy"&&<StateMessage kind="loading" message={f.finishing}/>}
    {finish==="gone"&&<StateMessage kind="unavailable" message={f.finishGone}/>}
    {finish==="not-started"&&<StateMessage kind="unavailable" message={f.finishNotStarted}/>}
    {finish==="refused"&&<StateMessage kind="error" message={f.finishRefused}/>}
    {finish==="no-reply"&&<StateMessage kind="error" message={f.finishNoReply} onRetry={()=>void finishConsultation()} lang={lang}/>}
   </div>
  </header>
  <ConfirmDialog open={confirmFinish} lang={lang} title={f.finishTitle} message={f.finishMessage} patientName={patientName} confirmLabel={f.finishConfirm} busy={finish==="busy"}
   onConfirm={()=>void finishConsultation()} onCancel={()=>setConfirmFinish(false)}/>
  {seeded&&screen==="M05-S01"&&!uuid.test(visit.patient)&&<OwnConsultations phase={own.phase} own={own.own} lang={lang} onResume={openOwn} onRetry={own.retry}/>}
  {seeded&&!(own.phase==="reading"&&!uuid.test(visit.patient))&&<PatientContextBar idPrefix="cw" lang={lang} patient={visit.patient} encounter={visit.encounter} autoSelectSingle={unlinkedTicket!==visit.patient} onChange={next=>{restoreAtLoad.current=false;if(visit.patient!==next.patient){setTriage(null);setTicket(null);setUnlinkedTicket("");setNoVisits(false);}setVisit(next);}} visitListKey={String(visitListKey)} onVisitsLoaded={onVisitsLoaded}>
   {noVisits&&<StartVisit patient={visit.patient} lang={lang} onStarted={id=>{setVisitListKey(n=>n+1);setVisit({patient:visit.patient,encounter:id});}}/>}
  </PatientContextBar>}
  <div data-visit-status={phase}>
   {phase==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
   {phase==="login"&&<StateMessage kind="login" message={t.login}/>}
   {phase==="denied"&&<StateMessage kind="denied" message={t.denied}/>}
   {phase==="unavailable"&&<StateMessage kind="unavailable" message={t.unavailable} action={<button type="button" className="button-secondary" onClick={again}><RefreshCw className="icon-md" aria-hidden="true"/>{t.retry}</button>}/>}
  </div>
  {chartReady&&<>
   <p className={workspace.context}>{t.status} <Badge tone={stage==="ACTIVE"?"good":undefined}>{stateLabel(stage,lang)}</Badge> <CareChartLink patient={visit.patient} encounter={visit.encounter} lang={lang}/> {sidebar.includes(screenPath("M31-S04"))&&<PatientTaskLink screen="M31-S04" patient={visit.patient} encounter={visit.encounter} className="button-secondary"><FileText className="icon-md" aria-hidden="true"/>{t.documents}</PatientTaskLink>}</p>
   {stage==="PLANNED"&&<EncounterStatePanel embedded initialContext={visit} onCommandComplete={again}/>}
   <ConsultationOverview patientId={visit.patient} encounterId={visit.encounter} locale={lang} onWriteNote={sendNoteContext}
    triageEntryId={triage&&triage.patient===visit.patient?triage.entry:null}
    triageSummary={<section className={workspace.context} aria-labelledby="cw-triage-h" data-triage-summary>
     <h3 id="cw-triage-h">{lang==="fr"?"Triage : motif, évaluation et constantes":"Triage: reason, assessment and vitals"}</h3>
     {/* From the queue the ticket is in hand; from a list the visit's latest triaged ticket is read. No pre-consultation questionnaire exists. */}
     {triage&&triage.patient===visit.patient
      ?<QueueTriageRecord key={"e"+triage.entry} entryId={triage.entry} patientId={visit.patient} lang={lang}/>
      :<QueueTriageRecord key={"v"+visit.encounter} encounterId={visit.encounter} patientId={visit.patient} lang={lang}/>}
    </section>}/>
  </>}
 </section>;
}
