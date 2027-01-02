"use client";
/** Consultation workspace (sidebar "Consultations", clinical area M05), with the drawn consultation of 2-doctor.html inside. Reads the visit from the
 * clinical service and its tests and pictures from the laboratory and imaging services. Patient and visit stay in memory, never in the address. */
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {handsSince} from "../app-shell/person-now";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {AlertTriangle,ArrowLeft,CheckCheck,FileText,LogIn,PauseCircle,RefreshCw} from "lucide-react";
import {roleHomes,screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {ticketToFinish} from "../../lib/consultation/consultation-progress.mjs";
import {OWN_CONSULTATIONS_API,postQueueAction,QUEUE_API} from "../../lib/consultation/queue-client";
import {queueCommand,sendQueueCommand,ticketForVisit,type OwnConsultation,type QueueCommand} from "../../lib/consultation/queue-commands.mjs";
import {usePatientIdentities,patientLabel,type EncounterRow} from "../shared-pickers/pickers";
import {useSidebarRoutes} from "../app-shell/ShellControls";
import {finishWarnings,type FinishWarning} from "../../lib/consultation/active-problems.mjs";
import {finishGate,seenResults,type FinishGate,type GateRead} from "../../lib/consultation/finish-gate.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {everyPage} from "../../lib/clinical/vitals-line.mjs";
import {stateLabel} from "../../lib/clinical/server-message";
import {newIntentKey,uuid} from "../../lib/clinical-bff";
import {takeContext as takeTaskContext} from "../../lib/clinical-notes-and-diagnoses/task-context";
import {observationSessionBoundary} from "../../lib/clinical-notes-and-diagnoses/observation-handoff";
import {takeClinicalWorkspaceEntry} from "../../lib/clinical-notes-and-diagnoses/clinical-workspace-entry";
import {Badge,StateMessage} from "../dashboards/kit";
import ConsultationOverview,{type ConsultView} from "../consultation/ConsultationOverview";
import {useVisitNote} from "../consultation/use-visit-note";
import {DeceasedNote} from "../registry/DeathMark";
import {useM05NavigationHandoff} from "../notes/M05TaskLinks";
import {StartVisit} from "../notes/StartVisit";
import baseStyles from "../../app/workforce/referrals/referrals.module.css";
import {CareChartLink} from "../care-chart/CareChartLink";
import {CareConsentNotice} from "../privacy/CareConsentNotice";
import {PatientTaskLink} from "./PatientTaskLink";
import {EncounterStatePanel} from "./EncounterCommands";
import {openPlannedVisit} from "./visit-commands";
import {takeConsultPress} from "./consult-press";
import {QueueTriageRecord,type TriageRead} from "../triage/QueueTriageRecord";
import {PatientContextBar,takeHandedPatient,type PatientVisit} from "./PatientContext";
import {useOwnConsultations} from "./OwnConsultations";
import {ConsultationsPage} from "./ConsultationsPage";
import workspace from "./encounter-workspace.module.css";
import {Acts,Btn,Drawer,Field,Page as DrawnPage2} from "../dashboards/doctor/drawn/Kit";
import {nextToAttend} from "../../lib/dashboards/doctor.mjs";
import {ofEarlierDay} from "../../lib/consultation/earlier-day";
import {useHomeRules} from "../../lib/consultation/home-rules";
import {startWords,type StartProblem} from "../../lib/consultation/start-lookup.mjs";
import {parseWaitingQueue,pauseReason,consultTicket,readOwnTickets,setPause,type OwnTicket} from "./consultation-pause";
import {notSavedMessage,SIGNING_RIGHT_MISSING} from "../consultation/drawer-commands";

/**
 * The consultation workspace (sidebar "Consultations"). A patient opened from the queue or from a worklist row arrives
 * with the visit and is shown at once; opened from the menu, the screen asks for the patient with the shared picker.
 * Every step of the consultation starts from here and carries the patient and the visit with it.
 */
type Phase="idle"|"loading"|"ready"|"login"|"denied"|"unavailable";
type Finish="idle"|"busy"|"gone"|"not-started"|"refused"|"no-reply"|"unread"|"login";
const READ_TIMEOUT_MS=20000;
/** Moves the focus to a heading when it appears (a stable ref, so later renders leave the focus alone): a keyboard or screen reader user lands on what opened. */
const focusOnOpen=(heading:HTMLElement|null)=>{heading?.focus();};
/** The consultation queue lives on the doctor's home; the chart returns there when the consultation is finished. */
const QUEUE_HOME=roleHomes.M05;
/** The words around "Sign and finish". The doctor's queue row asks its own question (FinishConsultationDialog); on the chart the press itself is the answer. */
const finishText={
 en:{back:"Back to the consultation queue",finish:"Sign and finish",finishing:"Finishing the consultation.",
  finishGone:"This patient is no longer in your consultation queue: the consultation was already finished or the patient was removed.",
  finishNotStarted:"The consultation has not been started from the queue, so it cannot be finished here. Start it from the queue first.",
  finishRefused:"The consultation was not finished. Check the consultation queue before trying again.",
  finishUnread:"The consultation queue could not be read, so nothing was sent and the consultation is not finished. Try again.",
  finishNoReply:"The answer did not arrive, so it is not known yet whether the consultation was finished. Try again: it is never recorded twice.",
  signMine:"Sign my note when I finish",unsent:"Chosen on the page but not sent: {l}",
  noteNotKept:"Your note is not saved yet, so nothing was finished. Your text is kept: see the message under it and try again.",
  noteNoRight:"To finish without signing, press Sign and finish again and untick “Sign my note when I finish”.",
  noteNotSigned:"Your note was not signed, so the consultation is not finished. Try again, or untick “Sign my note when I finish”.",
  signIn:"Sign in"},
 fr:{back:"Retour à la file de consultation",finish:"Signer et terminer",finishing:"Clôture de la consultation.",
  finishGone:"Ce patient n’est plus dans votre file de consultation\u00a0: la consultation était déjà terminée ou le patient a été retiré.",
  finishNotStarted:"La consultation n’a pas été commencée depuis la file\u00a0; elle ne peut pas être terminée ici. Commencez-la d’abord depuis la file.",
  finishRefused:"La consultation n’a pas été terminée. Vérifiez la file de consultation avant de réessayer.",
  finishUnread:"La file de consultation n’a pas pu être lue\u00a0: rien n’a été envoyé et la consultation n’est pas terminée. Réessayez.",
  finishNoReply:"La réponse n’est pas arrivée\u00a0: on ne sait pas encore si la consultation a été terminée. Réessayez\u00a0: elle n’est jamais enregistrée deux fois.",
  signMine:"Signer ma note en terminant",unsent:"Choisi sur la page mais non envoyé\u00a0: {l}",
  noteNotKept:"Votre note n’est pas encore enregistrée\u00a0: rien n’a été terminé. Votre texte est conservé\u00a0; voyez le message sous la note et réessayez.",
  noteNoRight:"Pour terminer sans signer, appuyez de nouveau sur Signer et terminer et décochez «\u00a0Signer ma note en terminant\u00a0».",
  noteNotSigned:"Votre note n’a pas été signée\u00a0: la consultation n’est pas terminée. Réessayez, ou décochez «\u00a0Signer ma note en terminant\u00a0».",
  signIn:"Se connecter"}
} as const;
/** The drawn "Pause and see next": why the consultation is set aside is written on the queue ticket, then the next waiting patient is opened. */
const pauseText={
 en:{short:"Pause",note:"Your note is not saved yet, so the consultation was not paused. Your text is kept. Try again.",pause:"Pause and see next",title:"Pause the consultation",why:"Why is it paused? *",hint:"Shown under “Why paused” in your open consultations.",cancel:"Cancel",need:"Write the reason first.",pausing:"Pausing the consultation.",
  gone:"This consultation is no longer open in your queue, so it was not paused.",unread:"Your consultations could not be read, so nothing was sent. Try again.",lost:"The answer did not arrive. Press Pause again: it is never recorded twice.",refused:"The consultation was not paused. Check your open consultations.",
  noNext:"Paused. Nobody else is waiting.",nextFailed:"Paused. The next patient could not be opened: choose one from the list.",stillPaused:"The chart is open, but the consultation still shows as paused in the queue."},
 fr:{short:"Pause",note:"Votre note n’est pas encore enregistrée : la consultation n’a pas été mise en pause. Votre texte est conservé. Réessayez.",pause:"Mettre en pause et voir le suivant",title:"Mettre la consultation en pause",why:"Pourquoi est-elle en pause ? *",hint:"Affiché sous « Motif de la pause » dans vos consultations ouvertes.",cancel:"Annuler",need:"Indiquez d’abord le motif.",pausing:"Mise en pause de la consultation.",
  gone:"Cette consultation n’est plus ouverte dans votre file : elle n’a pas été mise en pause.",unread:"Vos consultations n’ont pas pu être lues : rien n’a été envoyé. Réessayez.",lost:"La réponse n’est pas arrivée. Appuyez de nouveau : ce n’est jamais enregistré deux fois.",refused:"La consultation n’a pas été mise en pause. Vérifiez vos consultations ouvertes.",
  noNext:"En pause. Personne d’autre n’attend.",nextFailed:"En pause. Le patient suivant n’a pas pu être ouvert : choisissez-le dans la liste.",stillPaused:"Le dossier est ouvert, mais la consultation apparaît encore en pause dans la file."}
} as const;
/** What is read when "Sign and finish" is pressed (2-doctor.html journey: tests ordered, critical results before signing). It opens only when something needs the doctor:
 *  the visit's real lab/imaging orders are read and either ticked as ordered or marked "No tests needed". A critical result of this patient
 *  that is still open is named here; the doctor has the final say, so "I have seen it" is enough to finish and is written to the audit with
 *  the result. A failed read is said, never hidden, and does not stop the doctor either. */
const READING_GATE:{phase:"reading"}&Omit<FinishGate,"phase">={phase:"reading",unread:[],tests:0,critical:[]};
const gateText={
 en:{title:"Before you finish",testsOrdered:"Tests were ordered for this visit",testsNone:"No test was ordered for this visit",testsCount:"Tests ordered for this visit: {n}",criticalOk:"No critical result is waiting for your acknowledgement",criticalBlocked:"A critical result for this patient has not been acknowledged yet. Read it in the Results inbox before finishing.",criticalSeen:"I have seen it",criticalTick:"Tick “I have seen it” to finish now. Your confirmation is recorded; the result stays in the Results inbox until it is acknowledged.",unread:"{l} could not be read. This does not mean there are none. Try again, or check them yourself: you can still finish.",unread_lab:"This patient's laboratory orders",unread_imaging:"This patient's imaging requests",unread_critical:"This patient's critical results",unread_imagingCritical:"This patient's critical imaging findings",cancelGate:"Cancel",readingGate:"Reading this visit's tests and critical results.",openResults:"Open Results inbox",retryGate:"Try again"},
 fr:{title:"Avant de terminer",testsOrdered:"Des examens ont été demandés pour cette consultation",testsNone:"Aucun examen n’a été demandé pour cette consultation",testsCount:"Examens demandés pour cette consultation : {n}",criticalOk:"Aucun résultat critique n’attend votre acquittement",criticalBlocked:"Un résultat critique de ce patient n’a pas encore été acquitté. Lisez-le dans la boîte des résultats avant de terminer.",criticalSeen:"Je l’ai vu",criticalTick:"Cochez « Je l’ai vu » pour terminer maintenant. Votre confirmation est enregistrée ; le résultat reste dans la boîte des résultats jusqu’à son acquittement.",unread:"Lecture impossible : {l}. Cela ne veut pas dire qu’il n’y en a pas. Réessayez ou vérifiez vous-même : vous pouvez tout de même terminer.",unread_lab:"les demandes de laboratoire de ce patient",unread_imaging:"les demandes d’imagerie de ce patient",unread_critical:"les résultats critiques de ce patient",unread_imagingCritical:"les constatations critiques d’imagerie de ce patient",cancelGate:"Annuler",readingGate:"Lecture des examens et résultats critiques de cette consultation.",openResults:"Ouvrir la boîte des résultats",retryGate:"Réessayer"},
} as const;
const finishWarnText={
 en:{noNote:"This visit has no note yet.",unsignedNote:"A note of this visit is not signed yet.",notesUnread:"The notes of this visit could not be read: check that yours is signed.",noDiagnosis:"No diagnosis is recorded for this visit.",diagnosisUnread:"The diagnoses of this visit could not be read.",sign:"Sign now",dx:"Add diagnosis"},
 fr:{noNote:"Cette consultation n’a pas encore de note.",unsignedNote:"Une note de cette consultation n’est pas encore signée.",notesUnread:"Les notes de cette consultation n’ont pas pu être lues : vérifiez que la vôtre est signée.",noDiagnosis:"Aucun diagnostic n’est enregistré pour cette consultation.",diagnosisUnread:"Les diagnostics de cette consultation n’ont pas pu être lus.",sign:"Signer maintenant",dx:"Ajouter un diagnostic"}
} as const;
const text={
 en:{intro:"History, vitals, notes, diagnoses, orders and follow-up for one visit.",loading:"Opening the visit.",login:"Your session has ended. Sign in again.",
  denied:"This visit is not in your care, or your role cannot open it. Choose another patient or ask the ward to assign you.",
  unavailable:"The visit could not be opened. Check the connection and try again.",retry:"Try again",status:"Visit status",documents:"Clinical documents"},
 fr:{intro:"Antécédents, constantes, notes, diagnostics, prescriptions et suivi pour une consultation.",loading:"Ouverture de la consultation.",login:"Votre session a expiré. Reconnectez-vous.",
  denied:"Cette consultation n’est pas dans vos soins, ou votre rôle ne permet pas de l’ouvrir. Choisissez un autre patient ou demandez au service de vous l’affecter.",
  unavailable:"La consultation n’a pas pu être ouverte. Vérifiez la connexion et réessayez.",retry:"Réessayer",status:"État de la consultation",documents:"Documents cliniques"}
} as const;

export function EncounterOverview({screen="M04-S02"}:{screen?:"M04-S02"|"M05-S01"}){
 const [lang]=useShellLanguage(),t=text[lang],staff=useCurrentStaff(),sidebar=useSidebarRoutes();
 const [visit,setVisit]=useState<PatientVisit>({patient:"",encounter:""});
 const [seeded,setSeeded]=useState(false),[phase,setPhase]=useState<Phase>("idle"),[stage,setStage]=useState(""),[attempt,setAttempt]=useState(0);
 // V1140: the patient withdrew "care team can read my record" in the portal. The chart still opens (treatment is never blocked); the
 // opening is recorded on the server and said here.
 const [againstChoice,setAgainstChoice]=useState(false);
 /** The chart is closed because consent for care is missing or refused: said by CareConsentNotice instead of "could not be opened". */
 const [consentStops,setConsentStops]=useState(false);
 useEffect(()=>setConsentStops(false),[visit.patient]);
 const [noVisits,setNoVisits]=useState(false),[visitListKey,setVisitListKey]=useState(0);
 const opened=useRef("");
 /** The visit is being checked in or activated: the patient stays as shown until the answer is there. */
 const [stateBusy,setStateBusy]=useState(false);
 const [unlinkedTicket,setUnlinkedTicket]=useState(""),[triage,setTriage]=useState<{patient:string;entry:string}|null>(null);
 // The queue ticket of the consultation in progress: handed over by the queue, or found again on the server (see below).
 const [ticket,setTicket]=useState<{patient:string;entry:string}|null>(null);
 /** "Consult" was pressed on a row: `busy` while the patient's place in the queue is taken; `fresh` when no queue holds them, so a missing visit is opened at once;
  *  `problem` when the start was not confirmed: the chart then says so and is not a started consultation. */
 const [consult,setConsult]=useState<{patient:string;busy:boolean;fresh:boolean;problem?:StartProblem}|null>(null),startKept=useRef<QueueCommand|null>(null),plannedTried=useRef("");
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
  const pressed=takeConsultPress();
  if(chosen)restoreAtLoad.current=false;
  if(chosen&&pressed&&screen==="M05-S01"&&!entry)setConsult({patient:chosen.patient,busy:true,fresh:false});
  else if(chosen)setVisit({patient:chosen.patient,encounter:chosen.encounter});
  setSeeded(true);
  if(!chosen||!pressed||screen!=="M05-S01"||entry)return;
  // One press on "Consult": a patient waiting in the queue is started there, exactly as "Consult next patient" does, so that finishing is offered too.
  // When the queue could not be read, or refused, the patient still opens and the page says that nothing was started; nothing is then created without the doctor's own press.
  void pressConsult(chosen.patient).then(done=>{if(!done&&live.current)setVisit({patient:chosen.patient,encounter:chosen.encounter});});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 /** Takes the patient's place in the queue and opens the consultation. False: nothing was confirmed as started, and `consult.problem` says why when it should have been. */
 async function pressConsult(patient:string):Promise<boolean>{
   setConsult({patient,busy:true,fresh:false});
   let fresh=false,started:OwnConsultation|null=null,problem:StartProblem|undefined;
   try{
    const r=await fetch(QUEUE_API,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:AbortSignal.timeout(READ_TIMEOUT_MS)});
    const body:unknown=r.status===200?await r.json():null,rows=body?parseWaitingQueue(body):null;
    // A person who may not read the queue simply has none; every other failure is said.
    if(!rows&&![401,403,404].includes(r.status))problem="unread";
    if(rows){
     const mine=rows.filter(e=>e.patientId.toLowerCase()===patient.toLowerCase()),next=nextToAttend(mine) as typeof mine[number]|null;
     fresh=mine.length===0&&(body as {truncated?:unknown}).truncated!==true;
     if(next){
      const taken=await consultTicket(next,startKept.current,{live:()=>live.current});
      startKept.current=taken.command;started=taken.started;problem=taken.problem;
     // Already in consultation: with this doctor (an earlier press that was recorded late) it opens as theirs; with a colleague it is not theirs.
     }else if(mine.length)started=(await readOwnTickets())?.find(e=>e.patientId.toLowerCase()===patient.toLowerCase())??null;
    }
   }catch{problem="unread";}
   if(!live.current)return started!==null;
   setConsult({patient,busy:false,fresh,problem});
   if(started)openOwn(started);
   return started!==null;
 }
 const live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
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
  // A paused consultation is not reopened by itself: it waits in the list, with its reason, until the doctor continues it.
  if(own.own?.length===1&&!own.own[0].pausedReason)openOwn(own.own[0]);
 },[seeded,own.phase,own.own,openOwn]);
 useEffect(()=>{
  if(!uuid.test(visit.patient)||!uuid.test(visit.encounter)){setPhase("idle");setStage("");return;}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),READ_TIMEOUT_MS);
  let live=true;
  // A refresh of the same visit keeps the chart on screen; only a newly chosen visit shows the opening message.
  const key=visit.patient+"/"+visit.encounter,session=observationSessionBoundary();
  setPhase(previous=>previous==="ready"&&opened.current===key?"ready":"loading");
  const changedHands=async()=>{const hands=await handsSince(session,observationSessionBoundary(),staff);if(!live||hands==="same")return !live;if(hands==="wait"){setPhase("login");return true;}setVisit({patient:"",encounter:""});setTicket(null);setTriage(null);return true;};
  void (async()=>{
   try{
    const r=await fetch("/api/clinical/longitudinal/"+visit.patient+"/"+visit.encounter+"/summary",{method:"GET",headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
    if(!live)return;
    // Another person signed in while this visit was being read: nothing asked for by the first person is shown to the second.
    if(await changedHands())return;
    if(r.status!==200){setPhase(r.status===401?"login":r.status===403||r.status===404?"denied":"unavailable");return;}
    const body=await r.json() as {patientId?:unknown;encounterId?:unknown;data?:{encounterId?:unknown;stage?:unknown;openedAgainstPortalChoice?:unknown}};
    if(!live||await changedHands())return;
    if(body?.patientId!==visit.patient||body.encounterId!==visit.encounter||(body.data?.encounterId!==undefined&&body.data.encounterId!==visit.encounter)||typeof body.data?.stage!=="string"){setPhase("unavailable");return;}
    opened.current=key;setStage(body.data.stage);setAgainstChoice(body.data.openedAgainstPortalChoice===true);setPhase("ready");
   }catch{if(live)setPhase("unavailable");}
   finally{clearTimeout(timer);}
  })();
  return()=>{live=false;clearTimeout(timer);controller.abort();};
 },[visit,attempt]);
 const again=useCallback(()=>setAttempt(n=>n+1),[]);
 // The visit of a pressed "Consult" is only planned: it is checked in and made active once, without two more buttons. Refused, the buttons stay.
 useEffect(()=>{
  const key=visit.patient+"/"+visit.encounter;
  if(phase!=="ready"||stage!=="PLANNED"||consult?.patient!==visit.patient||consult.busy||plannedTried.current===key)return;
  plannedTried.current=key;setStateBusy(true);
  void openPlannedVisit(visit.patient,visit.encounter,newIntentKey).then(()=>{setStateBusy(false);again();});
 },[phase,stage,consult,visit,again]);
 const onVisitsLoaded=useCallback((rows:EncounterRow[],listed?:boolean)=>{
  setNoVisits(listed===true&&rows.length===0);
  // A ticket whose visit is not known: when the patient has one visit and it is active, that is the visit, and there is nothing to choose.
  // Any other case (several visits, or one that is not active) still asks.
  const only=listed===true&&rows.length===1&&rows[0].stage==="ACTIVE"?rows[0]:null;
  if(only)setVisit(v=>!v.encounter&&v.patient.toLowerCase()===only.patientId.toLowerCase()?{patient:v.patient,encounter:only.encounterId}:v);
 },[]);
 const chartReady=phase==="ready"&&opened.current===visit.patient+"/"+visit.encounter;
 // The drawn consultation page (2-doctor.html) opens first; "Full record" and "Step view" switch it. Another patient or visit starts on it again.
 const consulting=screen==="M05-S01"&&chartReady;
 /** The visit is being opened. Its chart and note are asked for at the same moment, out of sight: the server decides each read by itself, and nothing is
  * shown before the visit itself is confirmed. A refusal, or another person signing in, takes them away. */
 const opening=phase==="loading"&&uuid.test(visit.patient)&&uuid.test(visit.encounter);
 const [view,setView]=useState<ConsultView>("one"),[triageRead,setTriageRead]=useState<TriageRead|null>(null),[noteStop,setNoteStop]=useState<""|"kept"|"signed"|"right">("");
 const unsent=useRef<string[]>([]),[gateUnsent,setGateUnsent]=useState<string[]>([]),onUnsent=useCallback((names:string[])=>{unsent.current=names;},[]);
 useEffect(()=>{setView("one");setTriageRead(null);setNoteStop("");unsent.current=[];},[visit.patient,visit.encounter]);
 const note=useVisitNote(visit.patient,visit.encounter,consulting||(opening&&screen==="M05-S01"));
 /** true when nothing the doctor wrote is still unsaved: the consultation is never finished or paused over a note that did not arrive. */
 const noteKept=async()=>await note.flush()||!note.current().dirty;
 const [signNote,setSignNote]=useState(true),[onlyMine,setOnlyMine]=useState(false);
 /** A draft of this doctor that the service lets its author sign alone; a note that needs a second person keeps its own signing page. */
 const maySign=consulting&&note.state.created&&!note.state.secondReview&&note.state.phase!=="signed";
 const sendNoteContext=useM05NavigationHandoff(chartReady?visit:null);
 // Finishing from the chart: the queue ticket the patient came from is read again for its current revision, finished,
 // and only a receipt for that ticket at the next revision counts; then the doctor is back on the queue, which reads itself again.
 const f=finishText[lang];
 const router=useRouter();
 const who=usePatientIdentities(visit.patient?[visit.patient]:[]);
 const patientName=patientLabel(who[visit.patient],lang);
 // The death mark comes with the name. Nothing is said while it is read; a name that could not be read leaves it undefined, and the note then reads it itself.
 const deceased=who[visit.patient]?.loading?false:who[visit.patient]?.deceased;
 const [finish,setFinish]=useState<Finish>("idle");
 const [gateOpen,setGateOpen]=useState(false),[gateNoTests,setGateNoTests]=useState(false),[gateRetry,setGateRetry]=useState(0),[gateWarn,setGateWarn]=useState<FinishWarning[]>([]),[warnRead,setWarnRead]=useState(false);
 /** "Sign and finish" was pressed and the record is being checked: the list of points opens only when one of them needs the doctor. */
 const [quick,setQuick]=useState(false);
 const [gate,setGate]=useState<FinishGate|typeof READING_GATE>(READING_GATE);
 /** "I have seen it", for exactly the critical results shown: other results ask again. */
 const [gateSeen,setGateSeen]=useState("");
 useEffect(()=>{setGateNoTests(false);setGateOpen(false);setQuick(false);},[visit.patient,visit.encounter]);
 // Every opening starts as "reading": the answer of an earlier opening is never shown, nor lets the finish be pressed, before the new one arrives.
 const openingGate=useRef(false);
 const openGate=async()=>{
  if(openingGate.current)return;
  openingGate.current=true;
  try{
   // After a signature that did not come through the list opens, so that "Sign my note when I finish" can be unticked.
   const signFailed=noteStop==="signed"||noteStop==="right";
   setNoteStop("");
   if(!await noteKept()){setNoteStop("kept");return;}
   setSignNote(true);setGateSeen("");setGateUnsent(unsent.current);setGate(READING_GATE);setWarnRead(false);setQuick(!signFailed);setGateOpen(true);setGateRetry(n=>n+1);
  }finally{openingGate.current=false;}
 };
 useEffect(()=>{if(!gateOpen||!uuid.test(visit.patient)||!uuid.test(visit.encounter))return;
  const c=new AbortController();setGate(READING_GATE);setWarnRead(false);
  void (async()=>{
   const get=async(u:string):Promise<GateRead>=>{try{const r=await fetch(u,{method:"GET",headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error",signal:AbortSignal.any([c.signal,AbortSignal.timeout(READ_TIMEOUT_MS)])});return {status:r.status,body:await r.json().catch(()=>null) as unknown};}catch{return {status:0,body:null};}};
   setGateWarn([]);
   // Every page of the visit's notes: one that waits for a signature may stand on a later page.
   const allNotes=async():Promise<GateRead>=>{let status=0;const notes=await everyPage("/api/clinical/longitudinal/"+visit.patient+"/"+visit.encounter+"/note-index",async a=>{const r=await get(a);status=r.status;return r.status===200?r.body:null;});
    return notes?{status:200,body:{data:{notes}}}:{status:status===200?0:status,body:null};};
   const [lab,imaging,critical,imagingCritical]=await Promise.all([
    get("/api/lab/proxy/patients/"+visit.patient+"/orders"),
    get("/api/imaging/proxy/patients/"+visit.patient.toLowerCase()+"/requests"),
    get("/api/lab/proxy/critical/open"),
    get("/api/imaging/proxy/critical-alerts?state=open")]);
   if(c.signal.aborted)return;
   // What the record still lacks is said in the same place; it warns and never stops the doctor.
   void Promise.all([allNotes(),get("/api/diagnoses/proxy/lineage/"+visit.encounter)])
    .then(([notes,diagnoses])=>{if(c.signal.aborted)return;
     setGateWarn(finishWarnings({notes,diagnoses}));
     // When the only unsigned note is the one signed on finishing, saying "not signed yet" would be wrong.
     const listed=(notes.body as {data?:{notes?:{id?:string;status?:string}[]}}|null)?.data?.notes,open=Array.isArray(listed)?listed.filter(n=>["DRAFT","REVIEW","READY"].includes(String(n.status))):[];
     setOnlyMine(open.length>0&&open.every(n=>n.id===ownNote.current));setWarnRead(true);});
   // "No tests" and "no critical result" may only be said after all of them were really read; a read that failed is named.
   setGate(finishGate({lab,imaging,critical,imagingCritical},visit.patient,visit.encounter));
  })();
  return()=>c.abort();},[gateOpen,gateRetry,visit.patient,visit.encounter]);
 const ownNote=useRef<string|null>(null);ownNote.current=note.state.noteId;
 const warnings=gateWarn.filter(w=>w!=="unsignedNote"||!(maySign&&signNote&&onlyMine));
 const g=gateText[lang];
 const unreadParts=gate.unread.map(x=>g[`unread_${x}`]).join(", "),gateUnread=g.unread.replace("{l}",unreadParts);
 const testsRead=gate.phase!=="reading"&&!gate.unread.includes("lab")&&!gate.unread.includes("imaging"),criticalRead=gate.phase!=="reading"&&(gate.critical.length>0||!gate.unread.includes("critical")&&!gate.unread.includes("imagingCritical"));
 const criticalKey=visit.patient+"|"+gate.critical.map(r=>r.resultId+"="+r.words).join(","),criticalSeen=gate.critical.length>0&&gateSeen===criticalKey;
 // One tick of the doctor's own, never a refusal: "I have seen it" when a critical result is open. That no test was ordered is said, not asked.
 const gateBlocked=gate.critical.length>0&&!criticalSeen?g.criticalTick:null;
 const seenIds=criticalSeen?seenResults(gate.critical):[],seenRef=useRef<string[]>([]);seenRef.current=seenIds;
 // "Finish consultation" is offered whenever the open visit belongs to a ticket in consultation that this clinician started:
 // the ticket the queue handed over, or (after a reload, or when the visit was opened from a list) the one the server returned.
 const ticketId=screen!=="M05-S01"?null:ticket&&ticket.patient===visit.patient?ticket.entry:ticketForVisit(own.own,visit.patient,visit.encounter)?.entryId??null;
 const fromQueue=ticketId!==null;
 /** The COMPLETE whose reply was lost, kept exactly as sent: trying again repeats it with the same command id and is not recorded twice. */
 const keptFinish=useRef<QueueCommand|null>(null);
 useEffect(()=>{setFinish("idle");},[visit.patient,visit.encounter]);
 const forgetOwn=own.forget;
 const finishConsultation=useCallback(async()=>{
  if(!ticketId||finish==="busy"||gateBlocked)return;
  setFinish("busy");
  try{
   let command=keptFinish.current?.entryId===ticketId?keptFinish.current:null;
   if(!command){
    // The ticket's current revision is read first. The read has its own time limit: without one, a queue that never answers left "Finishing" on screen for good.
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),READ_TIMEOUT_MS);
    let listed:unknown=null,status=0;
    try{
     const r=await fetch(QUEUE_API,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:controller.signal});
     status=r.status;listed=r.status===200?await r.json():null;
    }catch{/* no answer in time, or no network: nothing was sent */}
    finally{clearTimeout(timer);}
    let ticket=ticketToFinish(listed,ticketId);
    // A doctor who has since left the point no longer lists the ticket there, but can always finish the consultation they started (V1238).
    if(ticket.kind==="gone"){
     const mine=await fetch(OWN_CONSULTATIONS_API,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:AbortSignal.timeout(READ_TIMEOUT_MS)}).then(r=>r.ok?r.json():null).catch(()=>null);
     if(mine===null)listed={truncated:true};
     // This list can be a shortened one too: then a ticket it does not hold is not "gone".
     else{ticket=ticketToFinish(mine,ticketId);if((mine as {truncated?:unknown}).truncated===true)listed=mine;}
    }
    if(ticket.kind!=="ready"){
     // "Gone" is certain only when the whole queue was returned: a shortened list that does not hold the ticket proves nothing.
     const gone=ticket.kind==="gone"&&(listed as {truncated?:unknown}|null)?.truncated!==true;
     setFinish(status===401?"login":gone?"gone":ticket.kind==="gone"?"refused":ticket.kind==="not-started"?"not-started":"unread");
     // A ticket that has left the queue cannot be finished any more: the button goes with it, the sentence stays.
     if(gone){setTicket(null);forgetOwn(ticketId);}
     return;
    }
    command=queueCommand(ticket,"COMPLETE",newIntentKey(),undefined,undefined,seenRef.current);
   }
   keptFinish.current=command;
   const sent=command;
   // Only a receipt for this ticket at the next revision counts (same rule as the queue); a lost reply is repeated once, unchanged.
   const outcome=await sendQueueCommand(sent,body=>postQueueAction(sent.entryId,body));
   if(outcome.kind==="unreachable"){setFinish("no-reply");return;}
   keptFinish.current=null;
   if(outcome.kind!=="done"){setFinish(outcome.kind==="refused"&&outcome.status===401?"login":"refused");return;}
   setFinish("idle");setTriage(null);setTicket(null);forgetOwn(ticketId);
   router.push(QUEUE_HOME);
  }catch{setFinish("refused");}
 },[ticketId,finish,router,forgetOwn,gateBlocked]);
 /** Sign and finish: the note is signed first, by the service; a signature that did not come through stops the finish. */
 const signAndFinish=async()=>{
  setQuick(false);setGateOpen(false);
  // Something typed while the record was being checked is saved first.
  if(!await noteKept()){setNoteStop("kept");return;}
  if(maySign&&signNote){
   setFinish("busy");
   const signed=await note.sign();
   setFinish("idle");
   // Without the right to sign, trying again cannot help: the page says who can put it right and how to finish meanwhile.
   if(!signed&&note.current().refusal?.code===SIGNING_RIGHT_MISSING){setNoteStop("right");return;}
   if(!signed){setNoteStop("signed");return;}
  }
  await finishConsultation();
 };
 // One press: when the record holds nothing the doctor has to read or decide, the consultation is signed and finished at once. A critical result,
 // a part that could not be read, a chosen item that was not sent, or a missing note or diagnosis opens the list below with one button.
 const checked=gateOpen&&quick&&gate.phase!=="reading"&&warnRead;
 const nothingOpen=gate.phase==="ready"&&gate.critical.length===0&&gateUnsent.length===0&&warnings.length===0;
 useEffect(()=>{
  if(!checked)return;
  setQuick(false);
  if(nothingOpen)void signAndFinish();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[checked]);
 // Pause and see next: PAUSE with its reason, then START for the first patient waiting; with nobody waiting the list of consultations opens.
 const pt=pauseText[lang];
 const [pauseOpen,setPauseOpen]=useState(false),[pauseWhy,setPauseWhy]=useState(""),[pauseBusy,setPauseBusy]=useState(false),[pauseError,setPauseError]=useState(""),[pauseSaid,setPauseSaid]=useState("");
 const keptPause=useRef<QueueCommand|null>(null),pausing=useRef(false),currentTicket=useRef<string|null>(null);
 currentTicket.current=ticketId;
 const retryOwn=own.retry;
 useHomeRules(); // from how many hours on a ticket of an earlier day is passed over
 const pauseAndSeeNext=async()=>{
  if(!ticketId||pausing.current)return;
  const reason=pauseReason(pauseWhy);
  if(!reason){setPauseError(pt.need);return;}
  pausing.current=true;setPauseBusy(true);setPauseError("");
  try{
   if(!await noteKept()){setPauseError(pt.note);return;}
   const {outcome,command}=await setPause(ticketId,"PAUSE",reason,keptPause.current);
   keptPause.current=command;
   if(outcome.kind!=="done"){setPauseError(outcome.kind==="gone"?pt.gone:outcome.kind==="unread"?pt.unread:outcome.kind==="unreachable"?pt.lost:pt.refused);return;}
   setPauseOpen(false);setPauseWhy("");
   // Read the queue as it is now and start the first patient of the server's order. A failure here leaves the pause in place and says so.
   let next:ReturnType<typeof nextToAttend>=null,said:string=pt.nextFailed;
   try{
    const r=await fetch(QUEUE_API,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:AbortSignal.timeout(READ_TIMEOUT_MS)});
    const rows=r.status===200?parseWaitingQueue(await r.json()):null;
    if(rows){next=nextToAttend(rows,ofEarlierDay);if(!next)said=pt.noNext;}
   }catch{/* the queue was not read: the list opens instead */}
   const taken=next?await consultTicket(next,null,{live:()=>live.current}):null;
   if(!live.current)return;
   retryOwn();
   if(taken?.started){setPauseSaid("");openOwn(taken.started);return;}
   setPauseSaid(said);setTriage(null);setTicket(null);setUnlinkedTicket("");setVisit({patient:"",encounter:""});
  }finally{pausing.current=false;setPauseBusy(false);}
 };
 /** Continue on a paused consultation: the chart opens at once (care never waits for the queue) and the pause is lifted with RESUME. */
 const continueOwn=(e:OwnTicket|OwnConsultation)=>{
  setPauseSaid("");openOwn(e);
  if(!("pausedReason" in e)||!e.pausedReason)return;
  void setPause(e.entryId,"RESUME",null,null).then(({outcome})=>{if(outcome.kind!=="done"&&currentTicket.current===e.entryId)setPauseSaid(pt.stillPaused);retryOwn();});
 };
 // An ended session always comes with the way back in: the sign-in page.
 const signIn=<a className="sm" href="/login"><LogIn className="icon-md" aria-hidden="true"/>{f.signIn}</a>;
 // No patient open on the clinical workspace: the drawn Consultations page (own consultations, the queue, Continue), then the patient picker.
 const listing=seeded&&!consult?.busy&&screen==="M05-S01"&&!uuid.test(visit.patient);
 const backToQueue=<Link href={QUEUE_HOME} className="sm" prefetch={false}><ArrowLeft className="icon-md" aria-hidden="true"/>{f.back}</Link>;
 return <DrawnPage2 data-drawn-doctor="consultation"><section className={baseStyles.root+" "+workspace.root+" "+workspace.stack+(consulting?" "+workspace.consult:"")} lang={lang} data-real-screen-id={screen}>
  {/* Opened with no patient: the drawn Consultations page (2-doctor.html) carries the page title; the chart keeps its own heading. */}
  <header className={workspace.stack}>{!listing&&<>{/* The drawn page has no heading above the patient; it stays for screen readers and the document outline. */}<h1 className={consulting?"visually-hidden":undefined}>{screenLabel(screen,lang)}</h1>{!(screen==="M05-S01"&&chartReady)&&<p className="form-note">{t.intro}</p>}
   {screen==="M05-S01"&&!chartReady&&<div className={workspace.context}>{backToQueue}</div>}</>}
   {/* Each message announces itself (status, or alert for a failure); none is removed by a timer. */}
   <div data-finish-status={finish}>
    {consult?.problem&&consult.patient===visit.patient&&!ticket&&!own.own?.some(e=>e.patientId.toLowerCase()===visit.patient.toLowerCase())&&<div data-consult-problem={consult.problem}>
     <StateMessage kind="error" message={startWords(consult.problem,lang)} onRetry={()=>void pressConsult(consult.patient)} lang={lang}/></div>}
    {noteStop&&<StateMessage kind="error" message={noteStop==="kept"?f.noteNotKept:noteStop==="right"?notSavedMessage({kind:"refused",status:403,code:SIGNING_RIGHT_MISSING},lang)+" "+f.noteNoRight:f.noteNotSigned}/>}
    {gateOpen&&quick&&<StateMessage kind="loading" message={g.readingGate}/>}
    {finish==="busy"&&<StateMessage kind="loading" message={f.finishing}/>}
    {finish==="gone"&&<StateMessage kind="unavailable" message={f.finishGone}/>}
    {finish==="not-started"&&<StateMessage kind="unavailable" message={f.finishNotStarted}/>}
    {finish==="refused"&&<StateMessage kind="error" message={f.finishRefused}/>}
    {finish==="unread"&&<StateMessage kind="error" message={f.finishUnread} onRetry={()=>void finishConsultation()} lang={lang}/>}
    {finish==="login"&&<StateMessage kind="login" message={t.login} action={signIn}/>}
    {finish==="no-reply"&&<StateMessage kind="error" message={f.finishNoReply} onRetry={()=>void finishConsultation()} lang={lang}/>}
   </div>
  </header>
  {pauseSaid&&<p role="status">{pauseSaid}</p>}
  {pauseOpen&&<Drawer title={pt.title+(patientName?" · "+patientName:"")} onClose={()=>{if(!pauseBusy)setPauseOpen(false);}} lang={lang}>
   <Field id="cw-pause-why" label={pt.why}><textarea id="cw-pause-why" className="in" rows={3} maxLength={200} value={pauseWhy} aria-describedby="cw-pause-hint" onChange={e=>setPauseWhy(e.target.value)}/></Field>
   <p id="cw-pause-hint" className="form-note">{pt.hint}</p>
   {pauseError&&<p role="alert">{pauseError}</p>}
   <Acts><Btn primary icon={PauseCircle} busy={pauseBusy} onClick={()=>void pauseAndSeeNext()}>{pt.pause}</Btn><Btn onClick={()=>{if(!pauseBusy)setPauseOpen(false);}}>{pt.cancel}</Btn></Acts>
   {pauseBusy&&<p role="status">{pt.pausing}</p>}
  </Drawer>}
  {gateOpen&&!quick&&screen==="M05-S01"&&<section aria-labelledby="cw-gate-h" data-finish-gates="">
    <h2 id="cw-gate-h" tabIndex={-1} ref={focusOnOpen}>{g.title+(patientName?" · "+patientName:"")}</h2>
    {gate.phase==="reading"&&<StateMessage kind="loading" message={g.readingGate}/>}
    {gate.phase==="failed"&&<StateMessage kind="error" message={gateUnread} onRetry={()=>setGateRetry(n=>n+1)} lang={lang}/>}
    {gate.phase!=="reading"&&<>
     {!testsRead?null:gate.tests>0?<p role="status">✓ {g.testsCount.replace("{n}",String(gate.tests))}</p>
     :<p role="status">{g.testsNone}</p>}
     {criticalRead&&<div className={workspace.context}>{gate.critical.length>0
      ?<><p role="alert"><AlertTriangle className="icon-md" aria-hidden="true"/> {gate.critical.map(r=>r.words).filter(Boolean).join(", ")}{gate.critical.some(r=>r.words)?". ":""}{g.criticalBlocked}</p>
       <label><input type="checkbox" data-critical-seen="" checked={criticalSeen} onChange={e=>setGateSeen(e.target.checked?criticalKey:"")}/> {g.criticalSeen}</label><p className="form-note">{g.criticalTick}</p><PatientTaskLink screen="M11-S08" patient={visit.patient} encounter={visit.encounter} className="sm"><FileText className="icon-md" aria-hidden="true"/>{g.openResults}</PatientTaskLink></>
      :<p role="status">✓ {g.criticalOk}</p>}</div>}
     {gateUnsent.length>0&&<p role="alert" data-finish-unsent=""><AlertTriangle className="icon-md" aria-hidden="true"/> {f.unsent.replace("{l}",gateUnsent.join(", "))}</p>}
     {maySign&&<label><input type="checkbox" data-sign-note="" checked={signNote} onChange={e=>setSignNote(e.target.checked)}/> {f.signMine}</label>}
     {warnings.length>0&&<div role="status" data-finish-warnings="">{warnings.map(w=><p key={w}><AlertTriangle className="icon-md" aria-hidden="true"/> {finishWarnText[lang][w]}</p>)}
      <div className={workspace.context}>{warnings.some(w=>w==="unsignedNote"||w==="notesUnread")&&<PatientTaskLink screen="M05-S04" patient={visit.patient} encounter={visit.encounter} className="sm"><FileText className="icon-md" aria-hidden="true"/>{finishWarnText[lang].sign}</PatientTaskLink>}
       {warnings.some(w=>w==="noDiagnosis"||w==="diagnosisUnread")&&<PatientTaskLink screen="M05-S03" patient={visit.patient} encounter={visit.encounter} className="sm"><FileText className="icon-md" aria-hidden="true"/>{finishWarnText[lang].dx}</PatientTaskLink>}</div></div>}
    </>}
    <div className={workspace.context}>
     <button type="button" className="sm" onClick={()=>setGateOpen(false)}>{g.cancelGate}</button>{" "}
     <button type="button" className="sm p" disabled={gateBlocked!==null||gate.phase==="reading"} aria-describedby={gateBlocked?"cw-gate-why":undefined} onClick={()=>void signAndFinish()}><CheckCheck className="icon-md" aria-hidden="true"/>{f.finish}</button>
     {gateBlocked&&<span id="cw-gate-why" className="visually-hidden">{gateBlocked}</span>}
    </div>
   </section>}
  {listing&&<ConsultationsPage lang={lang} own={own.own} ownMore={own.more} ownPhase={own.phase} onResume={continueOwn} onRetryOwn={own.retry} queueHref={QUEUE_HOME}/>}
  {/* Changing patient and going back to the queue sit in the full record; that a patient has died is said on every view. */}
  {consulting&&view!=="record"&&<DeceasedNote patient={visit.patient} lang={lang} known={deceased}/>}
  {consult?.busy&&<StateMessage kind="loading" message={t.loading}/>}
  {seeded&&!consult?.busy&&!(own.phase==="reading"&&!uuid.test(visit.patient))&&!(consulting&&view!=="record")&&<PatientContextBar idPrefix="cw" lang={lang} disabled={stateBusy} compact={screen==="M05-S01"} deceased={deceased} leading={screen==="M05-S01"&&chartReady?backToQueue:undefined} patient={visit.patient} encounter={visit.encounter} autoSelectSingle={unlinkedTicket!==visit.patient} onChange={next=>{restoreAtLoad.current=false;if(visit.patient!==next.patient){setTriage(null);setTicket(null);setUnlinkedTicket("");setNoVisits(false);}setVisit(next);}} visitListKey={String(visitListKey)} onVisitsLoaded={onVisitsLoaded}>
   {noVisits&&<StartVisit auto={consult?.patient===visit.patient&&consult.fresh} patient={visit.patient} lang={lang} onStarted={id=>{setVisitListKey(n=>n+1);setVisit({patient:visit.patient,encounter:id});}}/>}
  </PatientContextBar>}
  {uuid.test(visit.patient)&&(phase==="ready"||phase==="denied"||phase==="unavailable")&&<CareConsentNotice patientId={visit.patient} lang={lang} source="CONSULTATION" onStop={setConsentStops} onSaved={again}/>}
  <div data-visit-status={phase}>
   {phase==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
   {phase==="login"&&<StateMessage kind="login" message={t.login} action={signIn}/>}
   {phase==="denied"&&!consentStops&&<StateMessage kind="denied" message={t.denied}/>}
   {phase==="unavailable"&&!consentStops&&<StateMessage kind="unavailable" message={t.unavailable} action={<button type="button" className="sm" onClick={again}><RefreshCw className="icon-md" aria-hidden="true"/>{t.retry}</button>}/>}
  </div>
  {chartReady&&<>
   {againstChoice&&<p className={workspace.context} role="note">{lang==="fr"
    ?"Ce patient a retiré dans son portail l’accord « L’équipe soignante peut lire mon dossier ». Vous pouvez soigner : cette ouverture du dossier est enregistrée."
    :"This patient withdrew “Care team can read my record” in their portal. You can still treat them: this opening of the chart is recorded."}</p>}
   {screen!=="M05-S01"&&<p className={workspace.context}>{t.status} <Badge tone={stage==="ACTIVE"?"good":undefined}>{stateLabel(stage,lang)}</Badge> <CareChartLink patient={visit.patient} encounter={visit.encounter} lang={lang}/> {sidebar.includes(screenPath("M31-S04"))&&<PatientTaskLink screen="M31-S04" patient={visit.patient} encounter={visit.encounter} className="sm"><FileText className="icon-md" aria-hidden="true"/>{t.documents}</PatientTaskLink>}</p>}
   {/* Hidden, never taken away, while Consult starts the visit: taking the busy panel away says "not busy", which brings it back, without end. */}
   {stage==="PLANNED"&&<div hidden={consult?.patient===visit.patient&&stateBusy}><EncounterStatePanel embedded initialContext={visit} onBusyChange={setStateBusy} onCommandComplete={again}/></div>}
  </>}
  {(chartReady||opening)&&<div hidden={!chartReady} style={{minWidth:0}}>
   <ConsultationOverview key={visit.patient+"/"+visit.encounter} patientId={visit.patient} encounterId={visit.encounter} locale={lang} onWriteNote={sendNoteContext}
    visitStage={chartReady&&stage||undefined}
    // On the patient page the visit's other ways in sit in the one action row, and finishing the consultation ends it (owner design 2026-12-12).
    extraActions={screen==="M05-S01"?<>
     <li className="cvw-step"><CareChartLink patient={visit.patient} encounter={visit.encounter} lang={lang} className="cvw-secondary"/></li>
     {sidebar.includes(screenPath("M31-S04"))&&<li className="cvw-step"><PatientTaskLink screen="M31-S04" patient={visit.patient} encounter={visit.encounter} className="cvw-secondary"><FileText aria-hidden="true"/>{t.documents}</PatientTaskLink></li>}
    </>:undefined}
    page={screen==="M05-S01"?{opening:!chartReady,view,setView,triageRead,noTests:{on:gateNoTests,set:setGateNoTests},onUnsent,
     triage:triage&&triage.patient===visit.patient
      ?<QueueTriageRecord key={"ro"+triage.entry} entryId={triage.entry} patientId={visit.patient} lang={lang} part="rows" onRead={setTriageRead}/>
      :<QueueTriageRecord key={"rw"+visit.encounter} encounterId={visit.encounter} patientId={visit.patient} lang={lang} part="rows" onRead={setTriageRead}/>,
     pause:fromQueue?<button type="button" className="cvw-secondary" aria-haspopup="dialog" disabled={finish==="busy"||pauseBusy} onClick={()=>{setPauseError("");setPauseOpen(true);}}><PauseCircle aria-hidden="true"/>{view==="steps"?pt.pause:pt.short}</button>:undefined,
     documents:sidebar.includes(screenPath("M31-S04"))?<PatientTaskLink screen="M31-S04" patient={visit.patient} encounter={visit.encounter} className="cvw-secondary"><FileText aria-hidden="true"/>Document</PatientTaskLink>:undefined}:undefined}
    finishAction={screen==="M05-S01"&&fromQueue?<button type="button" className="cvw-secondary" disabled={finish==="busy"||(gateOpen&&quick)||who[visit.patient]?.loading===true} onClick={()=>void openGate()}><CheckCheck aria-hidden="true"/>{f.finish}</button>:undefined}
    triageReason={triage&&triage.patient===visit.patient
     ?<QueueTriageRecord key={"re"+triage.entry} entryId={triage.entry} patientId={visit.patient} lang={lang} part="reason"/>
     :<QueueTriageRecord key={"rv"+visit.encounter} encounterId={visit.encounter} patientId={visit.patient} lang={lang} part="reason"/>}
    triageEntryId={triage&&triage.patient===visit.patient?triage.entry:null}
    triageSummary={<section className={workspace.context} aria-labelledby="cw-triage-h" data-triage-summary>
     <h3 id="cw-triage-h">{lang==="fr"?"Triage\u00a0: motif, évaluation et constantes":"Triage: reason, assessment and vitals"}</h3>
     {/* From the queue the ticket is in hand; from a list the visit's latest triaged ticket is read. No pre-consultation questionnaire exists. */}
     {triage&&triage.patient===visit.patient
      ?<QueueTriageRecord key={"e"+triage.entry} entryId={triage.entry} patientId={visit.patient} lang={lang}/>
      :<QueueTriageRecord key={"v"+visit.encounter} encounterId={visit.encounter} patientId={visit.patient} lang={lang}/>}
    </section>}/>
  </div>}
 </section></DrawnPage2>;
}
