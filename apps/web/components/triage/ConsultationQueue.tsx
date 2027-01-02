"use client";
import {useCallback,useEffect,useId,useMemo,useRef,useState,type MouseEvent,type ReactNode} from "react";
import Link from "next/link";
import {clinicalWorkspaceSessionBoundary,CLINICAL_WORKSPACE_ROUTE,handoffQueueWorkspace} from "../../lib/clinical-notes-and-diagnoses/clinical-workspace-entry";
import {QueueTriageRecord} from "./QueueTriageRecord";
import {PatientBackButton,QueueStepPanel} from "./QueueSteps";
import {DetailPanel} from "../ui/DetailPanel";
import {queueNumberText,rowIdentified} from "../../lib/consultation/patient-summary.mjs";
import {rowFacts,waitParts,waitPhrase} from "../../lib/consultation/queue-row-words.mjs";
import {ArrowRightLeft,CalendarPlus,CheckCheck,ChevronLeft,ChevronRight,CircleAlert,ClipboardList,ClipboardPlus,Clock,CreditCard,Dot,EllipsisVertical,Eye,FileHeart,FlaskConical,FolderOpen,History,IdCard,Info,LogIn,MessageSquare,MousePointerClick,PhoneCall,PhoneMissed,Pill,MessagesSquare,Play,Plus,RefreshCw,Send,Siren,Stethoscope,TriangleAlert,CornerUpLeft,User,UserCheck,Users,UserX,X,type LucideIcon} from "lucide-react";
import {newIntentKey} from "../../lib/clinical-bff";
import {isLastConsultPress,newConsultPress,postQueueAction,QUEUE_API} from "../../lib/consultation/queue-client";
import {focusAfterAction,holdQueueRows,queueCommand,queueWait,refusalReason,rowAction,sameCommand,sendQueueCommand,type QueueAction,type QueueChange,type QueueCommand,type QueueRefusal} from "../../lib/consultation/queue-commands.mjs";
import {frenchRoleTitle} from "../../lib/app-shell/role-titles-fr.mjs";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useModuleOn} from "../../lib/app-shell/viewer-access";
import {ofEarlierDay} from "../../lib/consultation/earlier-day";
import {useHomeRules} from "../../lib/consultation/home-rules";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import {handOffActivePatient} from "../../lib/patient-context/active-patient";
import {recordNumber} from "../../lib/registry/patient-search";
import {awaitingPatients,parseExpected,parseStages,type AwaitingPatient,type Expected,type Stages} from "../../lib/dashboards/doctor.mjs";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {parseDiagnoses,type Diagnosis} from "../encounters/record-data";
import {useJsonRead} from "../dashboards/doctor/DrawnMore";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {SameNameNote,StateMessage} from "../dashboards/kit";
import {sameNames} from "../../lib/registry/same-name";
import {TabPanel} from "../dashboards/kit/Controls";
import {queueAcuity} from "../../lib/dashboards/doctor.mjs";
import {screenRoute} from "../../lib/dashboards/triage.mjs";
import {FinishConsultationDialog} from "../encounters/OwnConsultations";
import {ConsentCheckNotice} from "./ConsentCheckNotice";
import {StandardValuesNote} from "./StandardValuesNote";
import {consentUnanswered} from "../../lib/triage/consent-unanswered.mjs";
import {PrintRowsButton,searchedFor} from "../drawn-support/PrintRowsButton";
import q from "./ConsultationQueue.module.css";

/**
 * The signed-in clinician's consultation queue (points they are assigned to). Server order is kept: emergency, acuity, longest wait.
 * The platform's patient list (globals.css .list-rows): the name as plain text, the kit's badges, a status column, the shared buttons.
 * While the pointer or the keyboard focus is inside the list, a refresh never moves a row: the changes wait behind "Show changes".
 */
type Entry={entryId:string;patientId:string;encounterId?:string|null;triageCaseId?:string|null;pointId:string;pointNameEn:string;pointNameFr:string;source:"SCAN"|"TRIAGE"|"REGISTRATION";state:"WAITING"|"CALLED"|"IN_CONSULTATION";revision:number;
 priorityCode:string|null;priorityLabelEn:string|null;priorityLabelFr:string|null;emergency:boolean;paymentState:string|null;queuedAt:string;calledAt:string|null;
 /** First delivery: when the consultation started and the staff member who started it (null until it is started). */
 startedAt?:string|null;startedBy?:string|null;
 /** Arrival flow 2026-12-09: the day's queue number from registration and the registered age and sex, when the server sends them. */
 queueNumber?:number|string|null;ageYears?:number|null;ageMonths?:number|null;ageEstimated?:boolean;administrativeSex?:string|null;
 /** Minutes since the patient was queued, counted by clinical-core when it answered. */
 waitedMinutes?:number|null;
 /** Shown when the server sends them (drawing 2026-12-13): the record number, the reason for the visit with the triage time. */
 recordNumber?:string|null;reasonForVisit?:string|null;triagedAt?:string|null;
 /** V1238: a patient who came back to the doctor (returnTo) or was sent on by one, and a paused consultation whose patient is back. */
 pausedAt?:string|null;returnOf?:string|null;returnTo?:string|null;returnedAt?:string|null};
/** A row as shown: `gone` marks a patient who left the queue while the list was held in place. */
type Row=Entry&{gone?:boolean};
type Data={entries:Entry[];assignedPoints:number;hidden:number;/** Those of hidden whose consent check gave no answer; absent from an older service. */consentUnanswered?:number;truncated:boolean;/** The priorities shown are the standard levels, which nobody in the hospital has confirmed yet; absent from an older service. */standardPriorities?:boolean};
/** The drawing's five stage tabs. The queue API fills "Waiting" and "In consultation"; "Awaiting investigations", "Results ready" and
 * "Completed" need data the queue does not send yet: their tabs are drawn, carry no count, and say "Not available yet" (never an empty list). */
type QueueStage="waiting"|"in_consultation"|"investigations"|"results"|"completed";
const READ_STAGES:readonly QueueStage[]=["waiting","in_consultation"];
/** The other three stages (home only): "Awaiting investigations" and "Completed" are read here (useStageReads); "Results ready" is given by the home,
 * which has already read the results. `partial`: patients may be missing (a kind of order this person may not read, or a list that was cut). */
export type StagePhase="reading"|"ready"|"denied"|"login"|"failed";
export type Investigations={phase:StagePhase;count:number|null;partial:boolean};
export type ReadyResult={key:string;patientId:string;screen:string;orderId?:string;result?:string|null;what:string;critical:boolean};
export type ReadyResults={phase:StagePhase;rows:ReadyResult[]};
/** What the queue read gives the page around it (the doctor's home): its state, the rows and the names read, so the page never reads the queue twice. */
export type QueueRead={state:"loading"|"ready"|"failed"|"hidden"|"login"|"denied";entries:Entry[];names:Record<string,{name:string|null;loading:boolean}>;investigations?:Investigations};
export type {Entry as QueueEntry};
/** Rows per page of the list: four, as drawn ("Showing 1–4 of 8"). */
const PAGE_SIZE=4;
type Lang="en"|"fr";
const TEXT={
 en:{title:"Patient queue",refresh:"Refresh",retry:"Try again",signIn:"Sign in",updated:"Updated {time}",loading:"Loading the queue…",failed:"The consultation queue could not be loaded. This does not mean nobody is waiting.",stale:"The last refresh failed; this list may be out of date.",
  session:"Your session has ended. Sign in again.",actSession:"Your session has ended, so nothing was recorded. Sign in again, then repeat the action.",
  lostAccess:"You can no longer see this consultation queue. If you are still assigned to a consultation point, refresh; otherwise ask the administrator.",
  noPoint:"You are not assigned to a consultation point. Ask the administrator.",empty:"No patient is waiting at your consultation points.",stageEmpty:"No patients in this queue stage.",hiddenOne:"1 patient waiting outside your care area is not shown.",hiddenMany:"{n} patients waiting outside your care area are not shown.",truncated:"The list is long; not every patient is shown.",
  tabWaiting:"Waiting",tabActive:"In consultation",tabInvestigations:"Awaiting investigations",tabResults:"Results ready",tabCompleted:"Completed",tabsLabel:"Queue stages",
  stageDenied:"Your account cannot read this list.",stageFailed:"This list could not be read. This does not mean it is empty.",stagePartial:"Some patients may be missing from this list: part of it could not be read.",
  stageHidden:"Patients outside your care area who are not shown: {n}",stageResults:"results ready",stageCompleted:"completed",
  colWaitingFor:"Waiting for",colState:"State",colResult:"Result",colDiagnosis:"Diagnosis",requested:"Requested",critical:"Critical",newResult:"New",endedAt:"Completed {time}",
  noTestName:"Test name not sent",noDiagnosis:"No diagnosis recorded",diagnosisUnread:"Diagnosis not read",open:"Open",openRecord:"Open record",healthRecord:"Health record",book:"Book appointment",refer:"Refer",
  emergency:"Emergency",unranked:"Not set",unrankedFull:"Priority not set",ranked:"Priority set",unpaid:"Payment not cleared",paysLater:"Pays later",toPay:"To be paid",SCAN:"Checked in by QR code",TRIAGE:"Sent by triage",REGISTRATION:"From registration",
  WAITING:"Waiting",CALLED:"Called",IN_CONSULTATION:"In consultation",gone:"No longer in this queue",colNumber:"#",colPatient:"Patient",colRecord:"MRN",colReason:"Reason for visit",colWait:"Waiting",colPriority:"Acuity",colAction:"Action",
  triaged:"Triage:",waitedFor:"Waiting {t}",more:"More",prescribeOrder:"Prescribe or order",messageColleague:"Message a colleague",moreFor:"More actions: {name}",showing:"Showing {from}–{to} of {n} {stage} patients",pageTitle:"Triage queue",pageSearch:"Search patient or MRN",pageShowing:"Showing {from}–{to} of {n}",pageAttendNone:"Nobody is waiting.",stageWaiting:"waiting",stageActive:"in consultation",page:"Page {page}",previous:"Previous",next:"Next",pages:"Pages of the queue",
  since:"Since",seen:"Being seen",point:"Consultation point: ",thisPatient:"this patient",patientNo:"patient No. {n}",labelFor:"{action}: {name}",
  triage:"Triage",call:"Call",recall:"Call again",noAnswer:"Record no answer",attend:"Consult",start:"Start consultation",resume:"Resume consultation",complete:"Finish",remove:"Remove",
  removeFor:"Remove {name} from the queue",reason:"Reason for removing (required)",reasonMissing:"Give the reason before removing the patient from the queue.",confirm:"Confirm removal",cancel:"Cancel",close:"Close",
  withOther:"With another clinician",withNamed:"With another clinician: {who}",
  sending:"Recording: {action} for {name}…",doneCALL:"Called: {name}.",doneNO_ANSWER:"No answer recorded for {name}: back to waiting.",doneSTART:"Consultation started for {name}. Opening the chart.",doneCOMPLETE:"Consultation finished for {name}.",doneREMOVE:"Removed from the queue: {name}.",doneSENT_IN:"Sent in: {name}.",sentIn:"gone in",takeOver:"Take over",sendOn:"Send to another point",isBack:"Patient is back",doneTAKE_OVER:"The consultation of {name} is now yours.",doneSEND_TO:"Sent to the other point: {name}.",doneRETURN:"Back: {name}.",paused:"Paused",earlierDay:"From an earlier day",cameBack:"Back, to be seen again",sentOn:"Sent on by a doctor",upToDate:"The queue is up to date.",
  held:"The queue has changed.",heldAdded:"New patients: {n}",heldEmergencies:"emergencies: {n}",heldRemoved:"Left or changed stage: {n}",heldMoved:"Order changed",showChanges:"Show changes",
  changed:"The queue changed before your action was recorded, so nothing was done. The list is now up to date: check it and try again.",
  taken:"A colleague has just started the consultation for {name}. Nothing was recorded for you.",
  left:"No longer in your queue: {name}. A colleague finished the consultation or removed the patient; nothing was recorded.",
  denied:"“{action}” is not available to you for {name}: your role or consultation point does not allow it, or the patient is no longer at your point. Nothing was recorded.",
  refused:"“{action}” was not recorded for {name}. Check the queue, then try again.",
  noReply:"The answer did not arrive, so it is not known yet whether “{action}” was recorded for {name}. Try again: it is never recorded twice.",
  handoffFailed:"The chart could not be opened for this session. Refresh the queue and try again.",
  otherDay:"The queue shows the patients waiting now; it cannot be shown for another day yet."},
 fr:{title:"File d’attente",refresh:"Actualiser",retry:"Réessayer",signIn:"Se connecter",updated:"Mis à jour à {time}",loading:"Chargement de la file…",failed:"La file de consultation n’a pas pu être chargée. Cela ne signifie pas que personne n’attend.",stale:"La dernière actualisation a échoué\u00a0; cette liste n’est peut-être plus à jour.",
  session:"Votre session a expiré. Reconnectez-vous.",actSession:"Votre session a expiré\u00a0: rien n’a été enregistré. Reconnectez-vous, puis refaites l’action.",
  lostAccess:"Vous n’avez plus accès à cette file de consultation. Si vous êtes toujours affecté à un point de consultation, actualisez\u00a0; sinon, adressez-vous à l’administrateur.",
  noPoint:"Vous n’êtes affecté à aucun point de consultation. Adressez-vous à l’administrateur.",empty:"Aucun patient n’attend à vos points de consultation.",stageEmpty:"Aucun patient à cette étape de la file.",hiddenOne:"1 patient en attente hors de votre secteur de soins n’est pas affiché.",hiddenMany:"{n} patients en attente hors de votre secteur de soins ne sont pas affichés.",truncated:"La liste est longue\u00a0; tous les patients ne sont pas affichés.",
  tabWaiting:"En attente",tabActive:"En consultation",tabInvestigations:"Examens en cours",tabResults:"Résultats prêts",tabCompleted:"Terminés",tabsLabel:"Étapes de la file",
  stageDenied:"Votre compte ne permet pas de lire cette liste.",stageFailed:"Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.",stagePartial:"Des patients peuvent manquer dans cette liste\u00a0: une partie n’a pas pu être lue.",
  stageHidden:"Patients hors de votre secteur de soins, non affichés\u00a0: {n}",stageResults:"avec résultats prêts",stageCompleted:"terminés",
  colWaitingFor:"Examens attendus",colState:"État",colResult:"Résultat",colDiagnosis:"Diagnostic",requested:"Demandé",critical:"Critique",newResult:"Nouveau",endedAt:"Terminé à {time}",
  noTestName:"Nom de l’examen non envoyé",noDiagnosis:"Aucun diagnostic enregistré",diagnosisUnread:"Diagnostic non lu",open:"Ouvrir",openRecord:"Ouvrir le dossier",healthRecord:"Dossier de santé",book:"Prendre rendez-vous",refer:"Orienter",
  emergency:"Urgence",unranked:"Non définie",unrankedFull:"Priorité non définie",ranked:"Priorité définie",unpaid:"Paiement non validé",paysLater:"Paie plus tard",toPay:"À payer",SCAN:"Arrivée par code QR",TRIAGE:"Envoyé par le triage",REGISTRATION:"Depuis l’accueil",
  WAITING:"En attente",CALLED:"Appelé",IN_CONSULTATION:"En consultation",gone:"N’est plus dans cette file",colNumber:"N°",colPatient:"Patient",colRecord:"N° de dossier",colReason:"Motif",colWait:"Attente",colPriority:"Priorité",colAction:"Action",
  triaged:"Triage\u00a0:",waitedFor:"Attente\u00a0: {t}",more:"Plus",prescribeOrder:"Prescrire ou demander",messageColleague:"Écrire à un collègue",moreFor:"Plus d’actions\u00a0: {name}",showing:"{from}–{to} sur {n} patients {stage}",pageTitle:"File de triage",pageSearch:"Chercher un patient ou un n° de dossier",pageShowing:"Affichage de {from} à {to} sur {n}",pageAttendNone:"Personne n’attend.",stageWaiting:"en attente",stageActive:"en consultation",page:"Page {page}",previous:"Précédente",next:"Suivante",pages:"Pages de la file",
  since:"Depuis",seen:"Pris en charge",point:"Point de consultation\u00a0: ",thisPatient:"ce patient",patientNo:"le patient n°\u00a0{n}",labelFor:"{action}\u00a0: {name}",
  triage:"Triage",call:"Appeler",recall:"Rappeler",noAnswer:"Noter l’absence de réponse",attend:"Consulter",start:"Commencer la consultation",resume:"Reprendre la consultation",complete:"Terminer",remove:"Retirer",
  removeFor:"Retirer {name} de la file",reason:"Motif du retrait (obligatoire)",reasonMissing:"Indiquez le motif avant de retirer le patient de la file.",confirm:"Confirmer le retrait",cancel:"Annuler",close:"Fermer",
  withOther:"Avec un autre clinicien",withNamed:"Avec un autre clinicien\u00a0: {who}",
  sending:"Enregistrement\u00a0: {action} pour {name}…",doneCALL:"Appelé\u00a0: {name}.",doneNO_ANSWER:"Absence de réponse notée pour {name}\u00a0: retour en attente.",doneSTART:"Consultation commencée pour {name}. Ouverture du dossier.",doneCOMPLETE:"Consultation terminée pour {name}.",doneREMOVE:"Retiré de la file\u00a0: {name}.",doneSENT_IN:"Entré\u00a0: {name}.",sentIn:"entré",takeOver:"Reprendre à mon compte",sendOn:"Envoyer à un autre point",isBack:"Le patient est revenu",doneTAKE_OVER:"La consultation de {name} est maintenant la vôtre.",doneSEND_TO:"Envoyé à l’autre point\u00a0: {name}.",doneRETURN:"De retour\u00a0: {name}.",paused:"En pause",earlierDay:"D’un jour précédent",cameBack:"De retour, à revoir",sentOn:"Envoyé par un médecin",upToDate:"La file est à jour.",
  held:"La file a changé.",heldAdded:"Nouveaux patients\u00a0: {n}",heldEmergencies:"urgences\u00a0: {n}",heldRemoved:"Sortis ou passés à une autre étape\u00a0: {n}",heldMoved:"Ordre modifié",showChanges:"Afficher les changements",
  changed:"La file a changé avant l’enregistrement de votre action\u00a0: rien n’a été fait. La liste est maintenant à jour\u00a0: vérifiez-la puis réessayez.",
  taken:"Un collègue vient de commencer la consultation de {name}. Rien n’a été enregistré pour vous.",
  left:"N’est plus dans votre file\u00a0: {name}. Un collègue a terminé la consultation ou retiré le patient\u00a0; rien n’a été enregistré.",
  denied:"«\u00a0{action}\u00a0» ne vous est pas possible pour {name}\u00a0: votre rôle ou votre point de consultation ne le permet pas, ou le patient n’est plus à votre point. Rien n’a été enregistré.",
  refused:"«\u00a0{action}\u00a0» n’a pas été enregistré pour {name}. Vérifiez la file, puis réessayez.",
  noReply:"La réponse n’est pas arrivée\u00a0: on ne sait pas encore si «\u00a0{action}\u00a0» a été enregistré pour {name}. Réessayez\u00a0: l’action n’est jamais enregistrée deux fois.",
  handoffFailed:"Le dossier n’a pas pu être ouvert pour cette session. Actualisez la file et réessayez.",
  otherDay:"La file montre les patients qui attendent maintenant\u00a0; elle ne peut pas encore être affichée pour un autre jour."}
} as const;
type Words=typeof TEXT[Lang];
const CLEARED=["PAID","INSURED","CREDIT","EXEMPT","NOT_REQUIRED","EMERGENCY_BYPASS"];
/** Treated first and paid afterwards, as the hospital's rule allows (admitted and emergency patients): nothing is owed before the consultation. */
const PAYS_LATER=["EMERGENCY_PAYMENT_DEFERRED","PAY_LATER"];
const BASE=QUEUE_API;
/** The wait for the queue read; past it the read counts as failed (shown as such, never as an empty queue). */
const READ_TIMEOUT_MS=20000;
/** The button label that names each action in a sentence ("Call" was not recorded for …). */
const ACTION_WORD={CALL:"call",NO_ANSWER:"noAnswer",START:"attend",COMPLETE:"complete",REMOVE:"remove",SENT_IN:"sentIn",TAKE_OVER:"takeOver",SEND_TO:"sendOn",RETURN:"isBack"} as const satisfies Record<QueueAction,keyof Words>;
/** The rows of one stage tab. */
/** Waiting holds the patients waiting and those already called in; In consultation the ones being seen. */
const inStage=(stage:QueueStage)=>(e:Entry)=>stage==="waiting"?e.state==="WAITING"||e.state==="CALLED":stage==="in_consultation"&&e.state==="IN_CONSULTATION";
type Shown={rows:Row[];change:QueueChange|null};
const NOTHING:Shown={rows:[],change:null};
/** What the last action did (said in the status line) and why one was not recorded (said in an alert). Kept as codes, so both follow a language switch. */
type Said={code:"sending"|"done";action:QueueAction;entry:Entry}|{code:"upToDate"}|null;
type Notice={reason:Exclude<QueueRefusal,"">;action:QueueAction;entry:Entry}|null;

/** One worded, iconed action of a row. While its own command is on the way it stays focusable and says it is busy; it never fires twice. */
/** The list's panel: a tab panel under the stage tabs on the home; a plain block on the Patient queue page, which draws no stage tabs. */
function QueuePanel({onPage,stage,children}:{onPage:boolean;stage:QueueStage;children:ReactNode}){
 return onPage?<div className={q.panel}>{children}</div>:<TabPanel idPrefix="consult-queue" tabKey={stage} active className={q.panel}>{children}</TabPanel>;
}
function RowButton({className,icon:I,children,label,describedBy,main=false,remove=false,popup=false,more=false,expanded,controls,pressed=false,blocked=false,onPress}:{
 className:string;icon?:LucideIcon;children:ReactNode;label?:string;describedBy?:string;main?:boolean;remove?:boolean;popup?:boolean;more?:boolean;expanded?:boolean;controls?:string;pressed?:boolean;blocked?:boolean;onPress:(event:MouseEvent<HTMLButtonElement>)=>void;
}){
 return <button type="button" className={className} data-main={main?"":undefined} data-remove={remove?"":undefined} data-more={more?"":undefined} aria-expanded={expanded} aria-controls={expanded?controls:undefined} aria-label={label} aria-describedby={describedBy} aria-haspopup={popup?"dialog":undefined}
  disabled={blocked} aria-busy={pressed||undefined} aria-disabled={pressed||undefined} onClick={event=>{if(!pressed)onPress(event);}}>{I&&<I aria-hidden="true"/>}{children}</button>;
}

const STAGES_API=BASE+"/my-stages",EXPECTED_API="/api/lab/proxy/expected-results",CARE_CHART="/workforce/patients/care-chart";
/** The laboratory sends its expected results 100 at a time; a shorter page is the last one. The page limit only stops a read that would never end. */
const EXPECTED_PAGE=100,EXPECTED_PAGES=30;
type StageRead<T>={phase:StagePhase;data:T|null};
/** One GET with the queue's own time limit. A failure keeps its reason and never becomes an empty list. */
async function readStageList<T>(url:string,parse:(body:unknown)=>T|null):Promise<StageRead<T>>{
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),READ_TIMEOUT_MS);
 try{
  const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:controller.signal});
  if(r.status===401)return {phase:"login",data:null};
  if(r.status===403||r.status===404)return {phase:"denied",data:null};
  const data=r.ok?parse(await r.json()):null;
  return data===null?{phase:"failed",data:null}:{phase:"ready",data};
 }catch{return {phase:"failed",data:null};}
 finally{clearTimeout(timer);}
}
type ExpectedAll={rows:Expected[];partial:boolean};
/** Every page of the laboratory's expected results, one after the other. */
async function readExpected():Promise<StageRead<ExpectedAll>>{
 const rows:Expected[]=[];
 let after="";
 for(let page=0;page<EXPECTED_PAGES;page++){
  const one=await readStageList(EXPECTED_API+after,parseExpected);
  if(one.phase!=="ready"||!one.data)return {phase:one.phase,data:null};
  rows.push(...one.data);
  const last=one.data.at(-1);
  if(one.data.length<EXPECTED_PAGE||!last)return {phase:"ready",data:{rows,partial:false}};
  after="/after/"+last.itemId;
 }
 return {phase:"ready",data:{rows,partial:true}};
}
/**
 * The home's stages after the consultation has started: the doctor's own patients waiting for a result and those finished today. Read once a
 * minute (they change more slowly than the queue), again when the page asks and after a consultation is finished.
 */
function useStageReads(on:boolean,reload?:number){
 const [stages,setStages]=useState<StageRead<Stages>>({phase:"reading",data:null}),[expected,setExpected]=useState<StageRead<ExpectedAll>>({phase:"reading",data:null});
 const turn=useRef(0);
 const read=useCallback(async()=>{
  const mine=++turn.current;
  const [a,b]=await Promise.all([readStageList(STAGES_API,parseStages),readExpected()]);
  // An older read that answers late never replaces a newer one.
  if(mine===turn.current){setStages(a);setExpected(b);}
 },[]);
 useEffect(()=>{if(on)void read();},[on,reload,read]);
 useAutoRefresh(read,on,60_000);
 const awaiting=useMemo(()=>{
  const phases=[stages.phase,expected.phase];
  // A list this person may not read leaves the other one; a list that failed leaves no figure, because a figure without it would be too low.
  const phase:StagePhase=phases.includes("login")?"login":phases.includes("failed")?"failed":phases.includes("reading")?"reading":phases.includes("ready")?"ready":"denied";
  const rows:AwaitingPatient[]=phase==="ready"?awaitingPatients(stages.data?.investigations,expected.data?.rows):[];
  return {phase,rows,partial:phase==="ready"&&(!stages.data||stages.data.partial||expected.data?.partial===true)};
 },[stages,expected]);
 return {stages,awaiting,read};
}
/** The diagnosis of a finished consultation (the visit's own list; the first that is not ruled out). */
function VisitDiagnosis({encounterId,t}:{encounterId:string|null;t:Words}){
 const read=useJsonRead<Diagnosis[]>(encounterId?"/api/diagnoses/proxy/lineage/"+encounterId:null,parseDiagnoses);
 if(encounterId&&read.phase==="reading")return <span className={q.sub}>…</span>;
 if(encounterId&&read.phase!=="ready")return <span className={q.sub}>{t.diagnosisUnread}</span>;
 const found=(read.data??[]).find(d=>!/REFUTED|RULED_OUT|ENTERED_IN_ERROR/i.test(d.certainty+" "+d.status));
 return found?<span>{found.display}</span>:<span className={q.sub}>{t.noDiagnosis}</span>;
}
type StageLine={key:string;patientId:string;what:ReactNode;tone:"critical"|"urgent"|"routine"|"warning"|"ok";state:string;open:{screen:string;encounter?:string|null;order?:string;result?:string|null};/** The patient may be put in the doctor's queue again from this line. */back?:boolean};
/** The rows of the three later stages as drawn: number, patient, MRN, what it is about, the state and Open. */
function StageTable({lines,first,heading,names,same,lang,t,onBack}:{onBack:()=>void;same:ReturnType<typeof sameNames>;lines:StageLine[];first:number;heading:string;names:ReturnType<typeof usePatientIdentities>;lang:Lang;t:Words}){
 return <div className="list-rows-wrap"><table className={"list-rows "+q.table} data-stage-table="">
  <colgroup><col className={q.colNumber}/><col className={q.colPatient}/><col className={q.colRecord}/><col className={q.colReason}/><col className={q.colAcuity}/><col className={q.colAction}/></colgroup>
  <thead><tr><th scope="col" data-number="">{t.colNumber}</th><th scope="col"><User className={q.thIconBig} aria-hidden="true"/>{t.colPatient}</th><th scope="col"><IdCard className={q.thIcon} aria-hidden="true"/>{t.colRecord}</th>
   <th scope="col"><MessageSquare className={q.thIconBig} aria-hidden="true"/>{heading}</th><th scope="col"><CircleAlert className={q.thIconBig} aria-hidden="true"/>{t.colState}</th>
   <th scope="col"><MousePointerClick className={q.thIcon} aria-hidden="true"/>{t.colAction}</th></tr></thead>
  <tbody>{lines.map((r,i)=>{const name=patientLabel(names[r.patientId],lang);return <tr key={r.key}>
   <td data-label={t.colNumber} data-number=""><span className={q.number}>{first+i+1}</span></td>
   <td data-label={t.colPatient} data-primary=""><b className={q.name}><User className={q.person} aria-hidden="true"/> <span>{name}</span></b><SameNameNote is={same.get(r.patientId)} lang={lang}/></td>
   <td data-label={t.colRecord}><span className={q.nowrap}>{recordNumber(r.patientId)}</span></td>
   <td data-label={heading}><div className={q.cell}>{r.what}</div></td>
   <td data-label={t.colState}><span className={q.pill} data-tone={r.tone}>{r.state}</span></td>
   <td data-label={t.colAction} data-action=""><div className={q.rowActions}><PatientTaskLink screen={r.open.screen} patient={r.patientId} encounter={r.open.encounter} order={r.open.order} result={r.open.result} className={"button-open "+q.attend}
    aria-label={t.labelFor.replace("{action}",t.open).replace("{name}",name)}><Eye aria-hidden="true"/>{t.open}</PatientTaskLink>{r.back&&<PatientBackButton patientId={r.patientId} name={name} lang={lang} onDone={onBack}/>}</div></td>
  </tr>;})}</tbody></table></div>;
}

type StageTab={key:QueueStage;label:string;icon?:LucideIcon};
/** The drawn stage tabs: one tab stop; ArrowLeft/ArrowRight/Home/End move and select (as the kit's TabList), with the drawn icons. */
function StageTabs({tabs,active,onChange,label}:{tabs:StageTab[];active:QueueStage;onChange:(key:QueueStage)=>void;label:string}){
 const refs=useRef<(HTMLButtonElement|null)[]>([]);
 const move=(index:number)=>{const next=tabs[(index+tabs.length)%tabs.length];if(!next)return;onChange(next.key);refs.current[(index+tabs.length)%tabs.length]?.focus();};
 return <div role="tablist" aria-label={label} className={q.tabs}>{tabs.map((tab,index)=>{const selected=tab.key===active,I=tab.icon;
  return <button key={tab.key} ref={el=>{refs.current[index]=el;}} type="button" role="tab" id={"consult-queue-tab-"+tab.key} aria-selected={selected} aria-controls={"consult-queue-panel-"+tab.key}
   tabIndex={selected?0:-1} data-tab-key={tab.key} className={q.tab} onClick={()=>onChange(tab.key)}
   onKeyDown={event=>{const k=event.key;if(k==="ArrowRight"||k==="ArrowLeft"||k==="Home"||k==="End"){event.preventDefault();move(k==="ArrowRight"?index+1:k==="ArrowLeft"?index-1:k==="Home"?0:tabs.length-1);}}}>
   {I&&<I className={q.tabIcon} aria-hidden="true"/>}{tab.label}</button>;})}</div>;
}

/**
 * `onRead` hands each read (state, rows, names) to the page around the queue, so a home's counts and "Attend next patient" come from this read.
 * Changing `reload` reads the queue again (after an action the page sent itself).
 */
export function ConsultationQueue({lang,onRead,reload,headerAction,otherDay=false,results,variant="home"}:{lang:Lang;onRead?:(read:QueueRead)=>void;reload?:number;
 /** "page": the Patient queue page as drawn (2-doctor.html, menu "Patient queue"): "Triage queue (n)" with its search and Attend, the waiting
  * patients only, eight to a page, the columns Patient, Reason for visit, Waiting, Acuity, Action. The home keeps its own layout. */variant?:"home"|"page";
 /** The results ready to read, as the home has read them: the rows of the tab "Results ready". */results?:ReadyResults;
 /** Drawn at the right of the card's title (the doctor's home puts its day button there). */headerAction?:ReactNode;
 /** True when the page around the queue shows another day: the queue says it shows the patients waiting now. */otherDay?:boolean}){
 // Times are shown on the hospital's clock: the list renders again when the hospital profile arrives.
 const hospital=useFacilityProfile(),booking=useModuleOn("M02");
 useHomeRules(); // from how many hours on a ticket of an earlier day is passed over
 const t=TEXT[lang],me=useCurrentStaff(),ids=useId();
 // One read of the staff directory for the whole queue, to name the colleague a patient is with.
 const directory=useStaffDirectory();
 /** After a confirmed START the chart opens through a client-side link (no router hook, so the queue also renders outside the app router, e.g. on role homes). */
 const [go,setGo]=useState(""),goRef=useRef<HTMLAnchorElement>(null);
 useEffect(()=>{if(go){goRef.current?.click();setGo("");}},[go]);
 const [data,setData]=useState<Data|null>(null),[state,setState]=useState<"loading"|"ready"|"failed"|"hidden"|"login"|"denied">("loading"),[stale,setStale]=useState(false);
 const [shown,setShown]=useState<Shown>(NOTHING);
 const [stage,setStage]=useState<QueueStage>("waiting"),[handoffFailed,setHandoffFailed]=useState(false);
 const [page,setPage]=useState(0),[menuFor,setMenuFor]=useState(""),[query,setQuery]=useState("");
 const onPage=variant==="page";
 const [at,setAt]=useState(0),[removing,setRemoving]=useState(""),[reason,setReason]=useState(""),[reasonMissing,setReasonMissing]=useState(false);
 const [notice,setNotice]=useState<Notice>(null),[said,setSaid]=useState<Said>(null),[busy,setBusy]=useState(""),[viewing,setViewing]=useState(""),[finishing,setFinishing]=useState<Entry|null>(null),[stepping,setStepping]=useState<{step:"TAKE_OVER"|"SEND_TO";entry:Entry}|null>(null);
 const sending=useRef(false),reads=useRef(0),latest=useRef<Data|null>(null),stageNow=useRef<QueueStage>("waiting");
 /** The list and the "queue has changed" line: while the pointer or the focus is in there, a new read moves nothing. */
 const zone=useRef<HTMLDivElement>(null),statusLine=useRef<HTMLParagraphElement>(null);
 /** Where the focus goes once an action has been answered: the row's main action, or its "Remove" after the form is cancelled. */
 const wantFocus=useRef<{entryId:string;before:Row[];part:"main"|"remove"}|null>(null);
 /** The action whose reply was lost, kept exactly as sent: "Try again" (or the same press again) repeats it with the same command id. */
 const kept=useRef<{command:QueueCommand;entry:Entry}|null>(null);
 const handInList=()=>{const el=zone.current;return Boolean(el&&(el.matches(":hover")||el.contains(document.activeElement)));};
 /**
  * Reads the queue. Only the newest read started is shown (an older answer arriving late never replaces a fresher list).
  * `dropped` is the row the clinician has just finished or removed: it leaves at once, the other rows stay where they are.
  */
 const load=useCallback(async(dropped?:string):Promise<Data|null>=>{
  const mine=++reads.current;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),READ_TIMEOUT_MS);
  let status=0,read:Data|null=null;
  try{
   const r=await fetch(BASE,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:controller.signal});
   status=r.status;
   const v=r.status===200?await r.json() as Data:null;
   read=v&&Array.isArray(v.entries)?v:null;
  }catch{/* no answer in time, or no network: said as a failed refresh */}
  finally{clearTimeout(timer);}
  if(mine!==reads.current)return read;
  // An ended session says so and offers the sign-in; a queue this person may not read is not shown (or says so, if it was on screen).
  if(status===401||status===403||status===404){
   latest.current=null;setData(null);setShown(NOTHING);
   setState(previous=>status===401?"login":previous==="ready"||previous==="denied"?"denied":"hidden");
   return null;
  }
  if(!read){setStale(true);setState(s=>s==="ready"?s:"failed");return null;}
  const fresh=read,belongs=inStage(stageNow.current),held=handInList();
  latest.current=fresh;setData(fresh);setState("ready");setStale(false);setAt(Date.now());
  setShown(previous=>{
   const rows=typeof dropped==="string"?previous.rows.filter(e=>e.entryId!==dropped):previous.rows;
   return held&&rows.length?holdQueueRows(rows,fresh.entries,belongs):{rows:fresh.entries.filter(belongs),change:null};
  });
  return fresh;
 },[]);
 useEffect(()=>{void load();},[load]);
 // A read asked for by the page around the queue (the first value is the initial read above).
 const reloadSeen=useRef(reload);
 useEffect(()=>{if(reload!==reloadSeen.current){reloadSeen.current=reload;void load();}},[reload,load]);
 useAutoRefresh(load,state==="loading"||state==="ready"||state==="failed",15_000);
 /** Lays the list out again from the latest read: asked for by "Show changes" and by a change of stage. */
 const layOut=(next:QueueStage)=>{stageNow.current=next;setPage(0);setMenuFor("");setShown({rows:(latest.current?.entries??[]).filter(inStage(next)),change:null});};
 // The three later stages: read here for the home only (the Patient queue page draws no stage tabs).
 // They start once the queue itself has answered: the queue never waits behind them.
 const {stages,awaiting,read:readLater}=useStageReads(!onPage&&state!=="loading",reload);
 const investigations=useMemo<Investigations>(()=>({phase:awaiting.phase,count:awaiting.phase==="ready"?awaiting.rows.length:null,partial:awaiting.partial}),[awaiting]);
 /** The open later stage: how its read went, its lines and what may be missing. Null while a stage of the queue itself is open. */
 const laterStage=():{phase:StagePhase;lines:StageLine[];partial:boolean;hidden:number;unanswered:number;heading:string;words:string}|null=>{
  if(stage==="investigations")return {phase:awaiting.phase,partial:awaiting.partial,hidden:stages.data?.hidden??0,unanswered:stages.data?.unanswered??0,heading:t.colWaitingFor,words:t.tabInvestigations.toLocaleLowerCase(),
   lines:awaiting.rows.map((r):StageLine=>({key:r.patientId,patientId:r.patientId,what:<><span>{r.names.join(", ")||t.noTestName}</span>{r.since&&<small className={q.sub}>{t.since} {showTime(r.since)}</small>}</>,tone:"warning",state:t.requested,open:{screen:"M01-S03",encounter:r.encounterId},back:true}))};
  if(stage==="results")return {phase:results?.phase??"denied",partial:false,hidden:0,unanswered:0,heading:t.colResult,words:t.stageResults,
   lines:(results?.rows??[]).map((r):StageLine=>({key:r.key,patientId:r.patientId,what:<span>{r.what}</span>,tone:r.critical?"critical":"routine",state:r.critical?t.critical:t.newResult,open:{screen:r.screen,order:r.orderId,result:r.result},back:true}))};
  if(stage==="completed")return {phase:stages.phase,partial:false,hidden:stages.data?.hidden??0,unanswered:stages.data?.unanswered??0,heading:t.colDiagnosis,words:t.stageCompleted,
   lines:(stages.data?.completed??[]).map((r):StageLine=>({key:r.entryId,patientId:r.patientId,what:<VisitDiagnosis encounterId={r.encounterId} t={t}/>,tone:"ok",state:t.endedAt.replace("{time}",r.endedAt?showTime(r.endedAt,{part:"time"}):"—"),open:{screen:"M01-S03",encounter:r.encounterId},back:true}))};
  return null;
 };
 const stageView=laterStage();
 // A patient nobody could check is not "outside your care area": the two reasons are said apart.
 const unchecked=consentUnanswered(data),outside=Math.max(0,(data?.hidden??0)-unchecked),stageOutside=Math.max(0,(stageView?.hidden??0)-(stageView?.unanswered??0));
 const stagePages=Math.max(1,Math.ceil((stageView?.lines.length??0)/PAGE_SIZE)),stagePage=Math.min(page,stagePages-1),stageAt=stagePage*PAGE_SIZE,stageLines=stageView?.lines.slice(stageAt,stageAt+PAGE_SIZE)??[];
 // Names are read for the queue and for the lines on screen, not for every patient of a long later stage.
 const who=usePatientIdentities([...(data?.entries??[]).map(e=>e.patientId),...(stageView?.lines??[]).map(r=>r.patientId)]);
 // The page around the queue gets every read; it never reads the queue itself.
 const told=useRef(onRead);told.current=onRead;
 // HAZ-24: two people of the same name in this queue are both marked, on every tab and page of it.
 const same=sameNames([...(data?.entries??[]),...(stageView?.lines??[])].map(e=>e.patientId),id=>who[id]);
 useEffect(()=>{told.current?.({state,entries:data?.entries??[],names:Object.fromEntries((data?.entries??[]).map(e=>[e.patientId,{name:who[e.patientId]?.name??null,loading:who[e.patientId]?.loading===true}])),...(onPage?{}:{investigations})});},[state,data,who,onPage,investigations]);
 // The "More" menu of a row closes on Escape (focus back on its button) and on a press anywhere else.
 useEffect(()=>{
  if(!menuFor)return;
  // A press inside a dialog the menu opened (Finish, Triage) keeps it open, so the focus returns to its item when the dialog closes.
  const away=(event:PointerEvent)=>{const target=event.target as HTMLElement|null;if(target?.closest?.("dialog"))return;const box=target?.closest?.("[data-more-box]");if(!box||box.getAttribute("data-more-box")!==menuFor)setMenuFor("");};
  document.addEventListener("pointerdown",away);
  return()=>document.removeEventListener("pointerdown",away);
 },[menuFor]);
 /** The patient in a sentence: the name, else the day's queue number, else "this patient" (never "Name not known" or "Loading name…" mid-sentence). */
 const named=(e:Entry)=>{
  const name=who[e.patientId]?.name,number=queueNumberText(e);
  return name??(number?t.patientNo.replace("{n}",number):t.thisPatient);
 };
 // The action is named by the words its button showed: "Call again" for a patient who was already called.
 const sentence=(words:string,action:QueueAction,e:Entry)=>words.replace("{action}",action==="CALL"&&e.calledAt?t.recall:t[ACTION_WORD[action]]).replace("{name}",named(e));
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

 const live=useRef(true);
 useEffect(()=>{live.current=true;window.addEventListener("medicuria:navigation-intent",newConsultPress);return()=>{live.current=false;window.removeEventListener("medicuria:navigation-intent",newConsultPress);};},[]);
 /** Sends one command. A lost reply is repeated once with the identical request; clinical-core answers a repeat with the first answer. */
 async function send(entry:Entry,command:QueueCommand){
  if(sending.current)return;
  const action=command.body.action,press=newConsultPress();
  sending.current=true;setBusy(entry.entryId+":"+action);setNotice(null);setSaid({code:"sending",action,entry});
  kept.current={command,entry};
  wantFocus.current={entryId:entry.entryId,before:shown.rows,part:"main"};
  const outcome=await sendQueueCommand(command,body=>postQueueAction(command.entryId,body));
  if(outcome.kind!=="unreachable")kept.current=null;
  const done=outcome.kind==="done";
  // The queue is read again after every answer, so a refusal or a changed ticket is shown against the current list.
  let fresh=await load(done&&(action==="COMPLETE"||action==="REMOVE"||action==="SEND_TO")?entry.entryId:undefined);
  // On a slow minute the first read can fail as well, or come before the start is seen: a lost START is looked for up to three times more.
  const startedByMe=(e:Entry|null|undefined)=>!!me&&e?.state==="IN_CONSULTATION"&&e.startedBy?.toLowerCase()===me.toLowerCase();
  for(let n=0;n<3&&live.current&&action==="START"&&outcome.kind==="unreachable"&&me&&fresh?.entries.find(e=>e.entryId===entry.entryId)?.state!=="IN_CONSULTATION";n++){
   await new Promise(done=>setTimeout(done,2000));
   fresh=await load()??fresh;
  }
  // The doctor left the page meanwhile: nothing is shown here any more, and nobody is handed to the page they are on now.
  if(!live.current)return;
  sending.current=false;setBusy("");
  setFinishing(null);setStepping(null);
  // A finished consultation moves to "Completed".
  if(done&&(action==="COMPLETE"||action==="SEND_TO")&&!onPage)void readLater();
  // The doctor pressed something else meanwhile: that press wins, and this patient stands under "In consultation".
  const opens=isLastConsultPress(press);
  if(done){
   setRemoving("");setReason("");setReasonMissing(false);setSaid(action!=="START"||opens?{code:"done",action,entry}:null);
   if(action==="START"&&opens&&prepareChart(entry,{encounterId:outcome.receipt.encounterId})){wantFocus.current=null;setGo(CLINICAL_WORKSPACE_ROUTE);}
   return;
  }
  // The sentence depends on what the queue says now: the ticket as read after the answer, none when it has left, unknown when unread.
  const after=fresh?fresh.entries.find(e=>e.entryId===entry.entryId)??null:undefined;
  // The answer was lost but the queue shows this patient in consultation with this very doctor: the press worked, so the consultation opens as it would have.
  if(action==="START"&&outcome.kind==="unreachable"&&after&&startedByMe(after)){
   kept.current=null;setSaid(opens?{code:"done",action,entry}:null);
   if(opens&&prepareChart(after,{encounterId:after.encounterId??null})){wantFocus.current=null;setGo(CLINICAL_WORKSPACE_ROUTE);}
   return;
  }
  const why=refusalReason(outcome,after,me);
  setSaid(null);setNotice(why===""?null:{reason:why,action,entry});
 }
 /** One press is one command id; the same press on the unchanged ticket after a lost reply reuses it. */
 function act(entry:Entry,action:QueueAction,why?:string,pointId?:string,seen?:readonly string[]){
  const last=kept.current;
  void send(entry,last&&sameCommand(last.command,entry,action,why,pointId)?last.command:queueCommand(entry,action,newIntentKey(),why,pointId,seen));
 }
 function tryAgain(){const last=kept.current;if(last)void send(last.entry,last.command);}
 /** A press on a row. The second click of a double-click is not a second decision: after "Call", the same place holds "Start consultation". */
 function press(event:MouseEvent<HTMLElement>,entry:Entry,action:QueueAction){if(event.detail<=1)act(entry,action);}
 function openRemove(entry:Entry){setRemoving(entry.entryId);setReason("");setReasonMissing(false);}
 function closeRemove(entry:Entry){setRemoving("");setReason("");setReasonMissing(false);wantFocus.current={entryId:entry.entryId,before:shown.rows,part:"remove"};}
 function showChanges(){layOut(stage);setSaid({code:"upToDate"});statusLine.current?.focus();}

 // After an answer the focus is on the row's main action (the next patient's when the row has left, the status line when the list is empty).
 // It is moved only while it is still in the list or was lost with a control that went away: never from where the person has gone since.
 useEffect(()=>{
  const want=wantFocus.current;
  if(!want||busy)return;
  wantFocus.current=null;
  const list=zone.current,active=document.activeElement;
  if(active&&active!==document.body&&!list?.contains(active))return;
  const id=want.part==="remove"?want.entryId:focusAfterAction(want.before,want.entryId,shown.rows);
  const row=id&&list?[...list.querySelectorAll<HTMLElement>("tr[data-entry]")].find(r=>r.dataset.entry===id):undefined;
  const target=row?.querySelector<HTMLElement>(want.part==="remove"?"[data-remove],[data-more]":"[data-main]")??row?.querySelector<HTMLElement>("button:not(:disabled)");
  (target??statusLine.current)?.focus();
 },[shown.rows,busy,removing]);

 const entries=useMemo(()=>data?.entries??[],[data]);
 // Drawn as "Waiting (8)": the count is part of the words. A stage that was not read carries no count, never a zero; "+" says there may be more.
 // Drawn icons: the stethoscope on "In consultation" and the report on "Results ready"; the other three tabs have none.
 const stageTabs:StageTab[]=useMemo(()=>{
  const n=(stage:QueueStage)=>" ("+entries.filter(inStage(stage)).length+")";
  const m=(phase:StagePhase|undefined,count:number,more=false)=>phase==="ready"?" ("+count+(more?"+":"")+")":"";
  return [
   {key:"waiting",label:t.tabWaiting+n("waiting"),icon:Clock},
   {key:"in_consultation",label:t.tabActive+n("in_consultation"),icon:Stethoscope},
   {key:"investigations",label:t.tabInvestigations+m(awaiting.phase,awaiting.rows.length,awaiting.partial),icon:FlaskConical},{key:"results",label:t.tabResults+m(results?.phase,results?.rows.length??0),icon:ClipboardPlus},
   {key:"completed",label:t.tabCompleted+m(stages.phase,stages.data?.completed.length??0),icon:CheckCheck},
  ];},[entries,t,awaiting,results,stages]);

 if(state==="hidden")return null;
 const signIn=<a className="button-secondary" href="/login"><LogIn aria-hidden="true"/>{t.signIn}</a>;
 const retry=<button type="button" className="button-secondary" onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.retry}</button>;
 const title=ids+"-title";
 /** Today at the hospital is said as a time; any other day carries its date. The whole moment stays on one line. */
 // On a device set to another time zone the hospital's zone is written after the time; it is its own piece so a narrow card wraps between the two, never inside one.
 const moment=(value:string)=>{
  const text=showTime(value,showTime(value,{part:"date"})===showTime(at||Date.now(),{part:"date"})?{part:"time"}:{}),zone=hospital.timeZone?" "+hospital.timeZone:"";
  return zone&&text.endsWith(zone)?<><span className={q.nowrap}>{text.slice(0,-zone.length)}</span> <span className={q.nowrap}>{zone.trim()}</span></>:<span className={q.nowrap}>{text}</span>;
 };
 /** The colleague a patient is with: the name from the staff directory and the position in the reader's language; never a stored English title inside French. */
 const colleague=(ref:string|null|undefined)=>{
  const person=directory.find(ref),name=person?.displayName?.trim(),position=person?.role?.trim();
  if(!name)return t.withOther;
  const role=position?(lang==="fr"?frenchRoleTitle(position):position):null;
  return t.withNamed.replace("{who}",role?name+" ("+role+")":name);
 };
 const change=shown.change;
 const heldWords=change?[
  change.added>0?t.heldAdded.replace("{n}",String(change.added))+(change.emergencies>0?" ("+t.heldEmergencies.replace("{n}",String(change.emergencies))+")":""):"",
  change.removed>0?t.heldRemoved.replace("{n}",String(change.removed)):"",
  change.moved?t.heldMoved:""].filter(Boolean).join(" · "):"";
 const noticeWords=notice?sentence(notice.reason==="gone"?t.left:notice.reason==="session"?t.actSession:t[notice.reason],notice.action,notice.entry):"";
 const saidWords=!said?"":said.code==="upToDate"?t.upToDate:sentence(said.code==="sending"?t.sending:t[`done${said.action}`],said.action,said.entry);
 const viewed=viewing?entries.find(e=>e.entryId===viewing)??shown.rows.find(e=>e.entryId===viewing):undefined;
 // Pages: the held list is cut into pages; a page that no longer exists after a read shows the last one.
 // The page variant: eight to a page, and the drawn search over the name, the reason and the record number.
 const size=onPage?8:PAGE_SIZE,needle=onPage?query.trim().toLocaleLowerCase():"";
 const listed=needle?shown.rows.filter(e=>[patientLabel(who[e.patientId],lang),e.reasonForVisit??"",e.recordNumber??""].some(x=>x.toLocaleLowerCase().includes(needle))):shown.rows;
 const pages=Math.max(1,Math.ceil(listed.length/size)),current=Math.min(page,pages-1),first=current*size,pageRows=listed.slice(first,first+size);
 /** The page's Attend: the queue's own START for the first patient waiting (the drawn "+ Attend"), the same command as the row's Attend. */
 // A ticket of an earlier day is passed over: the person has most probably gone. Its row says so, and its own Attend still works. An emergency is never passed over.
 const old=(e:Entry)=>ofEarlierDay(e),mayBeNext=(e:Entry)=>e.state==="WAITING"&&(e.emergency||!old(e));
 const nextUp=entries.find(e=>mayBeNext(e)&&rowAction(e,me)==="start")??entries.find(mayBeNext);
 const readStage=READ_STAGES.includes(stage);
 /** The acuity pill: red with the warning sign for the urgent levels and emergencies, blue with the info sign otherwise. */
 const urgentLevel=(e:Entry)=>queueAcuity(e)==="urgent";
 return <section className={q.card} aria-labelledby={title} data-consultation-queue data-queue-state={state} data-variant={variant}>
  {go&&<Link ref={goRef} href={go} hidden tabIndex={-1} aria-hidden="true"/>}
  <div className={q.head}>
   <h2 id={title}>{onPage?<><ClipboardList aria-hidden="true"/>{t.pageTitle}{state==="ready"&&<> ({entries.filter(inStage("waiting")).length})</>}</>:<><Users aria-hidden="true"/>{t.title}</>}</h2>
   {/* What the last action did, said once and kept until the next one (no message leaves by itself). It sits beside the title, so nothing moves when it speaks. */}
   <p ref={statusLine} className={q.status} role="status" tabIndex={-1} data-queue-status={said?.code??""}>{saidWords}</p>
   {at>0&&<p className="visually-hidden" data-queue-updated="">{t.updated.replace("{time}",showTime(at,{part:"time"}))}</p>}
   {headerAction}
   {state==="ready"&&<PrintRowsButton lang={lang} disabled={readStage?!listed.length:stageView?.phase!=="ready"||!stageView.lines.length} make={()=>{
    const part=stageTabs.find(x=>x.key===stage)?.label.replace(/ \(\d+\+?\)$/,"");
    if(!readStage)return {title:t.title,filters:[part],warnings:[stageView?.partial&&t.stagePartial,stageOutside>0&&t.stageHidden.replace("{n}",String(stageOutside))],cols:[t.colPatient,t.colRecord,t.colState],
     rows:(stageView?.lines??[]).map(r=>[{text:patientLabel(who[r.patientId],lang),strong:true},recordNumber(r.patientId),r.tone==="critical"||r.tone==="urgent"?{text:r.state,tone:r.tone}:r.state])};
    return {title:onPage?t.pageTitle:t.title,filters:[part,searchedFor(onPage?query:"",lang)],warnings:[stale&&t.stale,data?.truncated&&t.truncated,outside>0&&(outside===1?t.hiddenOne:t.hiddenMany.replace("{n}",String(outside)))],
     cols:[t.colPatient,t.colRecord,t.colReason,t.colWait,t.colPriority],
     rows:listed.map(e=>{const wait=queueWait(e,at),level=(lang==="fr"?e.priorityLabelFr:e.priorityLabelEn)||e.priorityCode||null;
      return [{text:patientLabel(who[e.patientId],lang),strong:true},e.recordNumber??null,e.reasonForVisit??null,wait.kind==="waiting"?waitPhrase(wait.minutes,lang)||null:t.seen,
       e.emergency?{text:t.emergency,tone:"critical" as const}:level&&urgentLevel(e)?{text:level,tone:"urgent" as const}:level];})};}}/>}
   {onPage&&state==="ready"&&<span className={q.pageTools} data-queue-page-tools="">
    <input type="search" className={q.pageSearch} value={query} placeholder={t.pageSearch} aria-label={t.pageSearch} onChange={event=>{setQuery(event.target.value);setPage(0);}}/>
    {nextUp?<RowButton className={"button-open "+q.next} icon={Plus} label={t.labelFor.replace("{action}",t.attend).replace("{name}",named(nextUp))} pressed={busy===nextUp.entryId+":START"} blocked={!rowIdentified(nextUp,who[nextUp.patientId]?.loading===true)||(busy!==""&&busy!==nextUp.entryId+":START")} onPress={event=>press(event,nextUp,"START")}>{t.attend}</RowButton>
     :<span className={q.sub}>{t.pageAttendNone}</span>}
   </span>}
  </div>
  {otherDay&&<p className={q.hint} role="note" data-queue-other-day="">{t.otherDay}</p>}
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="failed"&&<StateMessage kind="error" message={t.failed} action={retry}/>}
  {state==="login"&&<StateMessage kind="login" message={notice?.reason==="session"?noticeWords:t.session} action={signIn}/>}
  {state==="denied"&&<StateMessage kind="denied" message={t.lostAccess} action={retry}/>}
  {handoffFailed&&<StateMessage kind="error" message={t.handoffFailed}/>}
  {notice&&notice.reason!=="noReply"&&!(notice.reason==="session"&&state==="login")&&<div className={q.states} data-queue-refusal={notice.reason}><StateMessage kind="error" message={noticeWords} action={notice.reason==="session"?signIn:undefined}/></div>}
  {notice?.reason==="noReply"&&<div className={q.states} data-queue-no-reply=""><StateMessage kind="error" message={noticeWords}
   action={<button type="button" className="button-secondary" disabled={busy!==""} onClick={tryAgain}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/></div>}
  {state==="ready"&&data&&<>
   {stale&&<StateMessage kind="unavailable" message={t.stale} action={retry}/>}
   {!onPage&&<StageTabs label={t.tabsLabel} tabs={stageTabs} active={stage} onChange={next=>{setStage(next);layOut(next);}}/>}
   {onPage&&listed.length>0&&<p className={q.showing} data-queue-showing-top="">{t.pageShowing.replace("{from}",String(first+1)).replace("{to}",String(first+pageRows.length)).replace("{n}",String(listed.length))}</p>}
   <QueuePanel onPage={onPage} stage={stage}>
    {!readStage&&stageView&&<div data-stage={stage} data-stage-phase={stageView.phase}>
     {stageView.phase==="reading"&&<StateMessage kind="loading" message={t.loading}/>}
     {/* The results are read by the home, so its own reload is asked for through the page; the two other stages are read again here. */}
     {stageView.phase==="failed"&&<StateMessage kind="error" message={t.stageFailed} action={stage==="results"?undefined:<button type="button" className="button-secondary" onClick={()=>void readLater()}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/>}
     {stageView.phase==="denied"&&<StateMessage kind="denied" message={t.stageDenied}/>}
     {stageView.phase==="login"&&<StateMessage kind="login" message={t.session} action={signIn}/>}
     {stageView.phase==="ready"&&<>
      {stageView.partial&&<p className={q.note} role="note"><CircleAlert aria-hidden="true"/>{t.stagePartial}</p>}
      {stageOutside>0&&<p className={q.note} role="note"><CircleAlert aria-hidden="true"/>{t.stageHidden.replace("{n}",String(stageOutside))}</p>}
      <ConsentCheckNotice count={stageView.unanswered} lang={lang} onRetry={()=>void readLater()}/>
      {stageLines.length?<div className={q.zone}><StageTable lines={stageLines} first={stageAt} heading={stageView.heading} names={who} same={same} lang={lang} t={t} onBack={()=>void load()}/></div>:!stageView.unanswered&&<StateMessage kind="empty" message={t.stageEmpty}/>}
     </>}
    </div>}
    {readStage&&entries.length===0&&(data.assignedPoints===0?<StateMessage kind="unavailable" message={t.noPoint}/>:
      data.hidden===0&&<StateMessage kind="empty" message={t.empty}/>)}
    {readStage&&entries.length>0&&shown.rows.length===0&&!change&&<StateMessage kind="empty" message={t.stageEmpty}/>}
    {readStage&&outside>0&&<p className={q.note} role="note"><CircleAlert aria-hidden="true"/>{outside===1?t.hiddenOne:t.hiddenMany.replace("{n}",String(outside))}</p>}
    {readStage&&<StandardValuesNote show={data.standardPriorities===true&&entries.length>0} lang={lang}/>}
    {readStage&&<ConsentCheckNotice count={unchecked} lang={lang} onRetry={()=>void load()}/>}
    {readStage&&data.truncated&&<p className={q.hint} role="note">{t.truncated}</p>}
    {/* Enter held down does not press the next button that takes the focus. */}
    <div ref={zone} className={q.zone} onKeyDown={event=>{if(event.repeat&&event.key==="Enter"&&(event.target as HTMLElement).closest("button,a"))event.preventDefault();}}>
     {/* The platform list pattern (globals.css .list-rows), drawn as one table: a grey header band, one 57px line per patient. */}
     {readStage&&pageRows.length>0&&<div className="list-rows-wrap"><table className={"list-rows "+q.table}>
      <colgroup>{!onPage&&<col className={q.colNumber}/>}<col className={q.colPatient}/>{!onPage&&<col className={q.colRecord}/>}<col className={q.colReason}/><col className={q.colWait}/><col className={q.colAcuity}/><col className={q.colAction}/></colgroup>
      {/* The drawn header: each column word after its icon (navy 15px, or 1.2em in the header colour for Patient, Reason and Acuity). */}
      <thead><tr>{!onPage&&<th scope="col" data-number=""><Dot className={q.thIcon} aria-hidden="true"/>{t.colNumber}</th>}<th scope="col"><User className={q.thIconBig} aria-hidden="true"/>{t.colPatient}</th>
       {!onPage&&<th scope="col"><IdCard className={q.thIcon} aria-hidden="true"/>{t.colRecord}</th>}<th scope="col"><MessageSquare className={q.thIconBig} aria-hidden="true"/>{t.colReason}</th>
       <th scope="col"><Dot className={q.thIcon} aria-hidden="true"/>{t.colWait}</th><th scope="col"><CircleAlert className={q.thIconBig} aria-hidden="true"/>{t.colPriority}</th><th scope="col"><MousePointerClick className={q.thIcon} aria-hidden="true"/>{t.colAction}</th></tr></thead>
      <tbody>{pageRows.map((e,i)=>{const ranked=Boolean(e.priorityCode||e.priorityLabelEn||e.priorityLabelFr),wait=queueWait(e,at);
       const facts=rowFacts(e,lang),point=lang==="fr"?e.pointNameFr:e.pointNameEn,main=e.gone?null:rowAction(e,me);
       const identity=who[e.patientId],hasAge=Number.isInteger(e.ageYears),nameId=ids+"-n-"+e.entryId,menuId=ids+"-m-"+e.entryId,open=menuFor===e.entryId;
       // Call, Start and the other commands wait until the row says who the patient is: the name, or the day's queue number.
       const identified=rowIdentified(e,identity?.loading===true);
       const key=(action:QueueAction)=>e.entryId+":"+action,blocked=(action:QueueAction)=>!identified||(busy!==""&&busy!==key(action));
       const labelFor=(action:string)=>t.labelFor.replace("{action}",action).replace("{name}",named(e));
       /** A command or the removal form closes the "More" menu first; the focus then follows the answer as for any row action.
        * Finish and Triage open a dialog and leave the menu open, so the focus comes back to the item that opened it. */
       const fromMenu=(run:()=>void)=>()=>{setMenuFor("");run();};
       // Drawn waiting time: minutes, then hours and minutes, then days; each part keeps its number and unit together and the cell wraps between parts.
       const parts=wait.kind==="waiting"?waitParts(wait.minutes,lang):[];
       // The next patient to attend is the drawn highlighted line: the first of the waiting list.
       const isNext=stage==="waiting"&&first+i===0&&!e.gone;
       return <tr key={e.entryId} className={e.emergency?q.emergencyRow:undefined} data-entry={e.entryId} data-next={isNext||undefined} data-emergency={e.emergency||undefined} data-state={e.gone?undefined:e.state} data-gone={e.gone||undefined}>
        {!onPage&&<td data-label={t.colNumber} data-number=""><span className={q.number}>{first+i+1}</span></td>}
        <td data-label={t.colPatient} data-primary=""><div className={q.who}><div className={q.cell}>
         {/* Plain text, as in every patient list: the chart opens with Attend or Resume, which also keep the ticket in step. The row's own age is not said twice. */}
         <b className={q.name} data-name={identity?.loading?"loading":identity?.name?"read":"none"}><User className={q.person} aria-hidden="true"/> <span id={nameId}>{patientLabel(identity&&hasAge?{...identity,age:null}:identity,lang)}</span></b>
         {onPage?<small className={q.sub}>{e.recordNumber?(lang==="fr"?"N° de dossier : ":"MRN: ")+e.recordNumber:facts}</small>:facts&&<small className={q.sub}>{facts}</small>}
         <SameNameNote is={same.get(e.patientId)} lang={lang}/>
        </div></div></td>
        {!onPage&&<td data-label={t.colRecord}>{e.recordNumber?<span className={q.nowrap}>{e.recordNumber}</span>:<span className={q.sub}>—</span>}</td>}
        <td data-label={t.colReason}><div className={q.cell}>
         {e.reasonForVisit?<span>{e.reasonForVisit}</span>:<span className={q.sub}>—</span>}
         {e.triagedAt&&<small className={q.sub}>{t.triaged} {moment(e.triagedAt)}</small>}
         {/* Not drawn, kept from the app: the consultation point, only for a clinician who covers more than one. */}
         {data.assignedPoints!==1&&point&&<small className={q.sub} data-queue-point=""><span className="visually-hidden">{t.point}</span>{point}</small>}
        </div></td>
        <td data-label={t.colWait}><div className={q.cell}>
         {/* Drawn: the clock, the minutes in bold, then "min". A patient being seen says so, with the time it started. */}
         {wait.kind==="waiting"
          ?<span className={q.wait} data-queue-wait="">{parts.length?<><Clock aria-hidden="true"/><span className="visually-hidden">{t.waitedFor.replace("{t}",waitPhrase(wait.minutes,lang))}</span>
            {parts.map(p=><span key={p.unit} className={q.waitPart} aria-hidden="true"><b>{p.value}</b> {p.unit}</span>)}</>:<><Clock aria-hidden="true"/><b>—</b></>}</span>
          :<><span className={q.wait}><Stethoscope aria-hidden="true"/><b>{t.seen}</b></span>
            {wait.at&&<small className={q.sub}>{t.since} {moment(wait.at)}</small>}</>}
         {e.gone?<small className={q.subWarn}><UserX aria-hidden="true"/>{t.gone}</small>:e.state==="CALLED"&&<small className={q.sub}><PhoneCall aria-hidden="true"/>{t.CALLED}</small>}
         {!e.gone&&old(e)&&<small className={q.subWarn} data-queue-earlier-day=""><History aria-hidden="true"/>{t.earlierDay}</small>}
         {/* A colleague's consultation in progress: a plain state, never an action. */}
         {main==="with-other"&&<span className={q.sub} data-with-colleague="">{colleague(e.startedBy)}</span>}
         {e.state==="IN_CONSULTATION"&&e.pausedAt&&<small className={q.sub}>{e.returnedAt?t.cameBack:t.paused}</small>}
         {e.state!=="IN_CONSULTATION"&&e.returnOf&&<small className={q.sub} data-queue-return="">{e.returnTo?t.cameBack+(e.returnTo===me||!directory.find(e.returnTo)?"":" · "+(directory.find(e.returnTo)?.displayName??"")):t.sentOn}</small>}
        </div></td>
        <td data-label={t.colPriority}><div className={q.badges}>
         {e.emergency&&<span className={q.pill} data-tone="critical"><Siren aria-hidden="true"/>{t.emergency}</span>}
         {ranked?<span className={q.pill} data-tone={urgentLevel(e)?"urgent":"routine"}>{urgentLevel(e)?<TriangleAlert aria-hidden="true"/>:<Info aria-hidden="true"/>}{(lang==="fr"?e.priorityLabelFr:e.priorityLabelEn)??t.ranked}</span>:!e.emergency&&<span className={q.sub} data-queue-unranked=""><span className="visually-hidden">{t.unrankedFull}</span><span aria-hidden="true">{t.unranked}</span></span>}
         {e.paymentState&&!CLEARED.includes(e.paymentState)&&<span className={q.pill} data-tone={PAYS_LATER.includes(e.paymentState)?undefined:"warning"}><CreditCard aria-hidden="true"/>{PAYS_LATER.includes(e.paymentState)?t.paysLater:e.paymentState==="TO_BE_PAID"?t.toPay:t.unpaid}</span>}
        </div></td>
        <td data-label={t.colAction} data-action="">
        {e.gone?<span className={q.sub}>—</span>:removing===e.entryId?<form className={q.remove} noValidate aria-label={t.removeFor.replace("{name}",named(e))}
          onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();closeRemove(e);}}}
          onSubmit={event=>{event.preventDefault();if(!reason.trim()){setReasonMissing(true);return;}if(identified)act(e,"REMOVE",reason.trim());}}>
          <label htmlFor={ids+"-reason"}>{t.reason}</label>
          <input id={ids+"-reason"} value={reason} maxLength={200} required aria-required="true" aria-invalid={reasonMissing||undefined} aria-describedby={reasonMissing?ids+"-reason-error":undefined}
           autoComplete="off" enterKeyHint="done" autoFocus onChange={event=>{setReason(event.target.value);if(event.target.value.trim())setReasonMissing(false);}}/>
          {reasonMissing&&<span id={ids+"-reason-error"} className={q.fieldError}><CircleAlert aria-hidden="true"/>{t.reasonMissing}</span>}
          <div className={q.rowActions}>
           {/* Removing is the one destructive step of the queue: the danger button, after a reason. */}
           <button type="submit" className="button-danger" aria-busy={busy===key("REMOVE")||undefined} disabled={busy!==""&&busy!==key("REMOVE")}><UserX aria-hidden="true"/>{t.confirm}</button>
           <button type="button" className="button-secondary" onClick={()=>closeRemove(e)}><X aria-hidden="true"/>{t.cancel}</button>
          </div></form>:
         <div className={q.rowActions}>
          {/* One main button per row (drawing 2026-12-13): Attend (the queue's START) while waiting or called, Resume consultation for the clinician who started it. Drawn with its word only. */}
          {main==="call"&&<RowButton className={"button-open "+q.attend} icon={Play} main describedBy={nameId} pressed={busy===key("START")} blocked={blocked("START")} onPress={event=>press(event,e,"START")}>{t.attend}</RowButton>}
          {main==="start"&&<RowButton className={"button-open "+q.attend} icon={Play} main describedBy={nameId} pressed={busy===key("START")} blocked={blocked("START")} onPress={event=>press(event,e,"START")}>{t.attend}</RowButton>}
          {main==="resume"&&<Link href={CLINICAL_WORKSPACE_ROUTE} prefetch={false} className={"button-open "+q.attend} data-main="" aria-describedby={nameId} onNavigate={ev=>{newConsultPress();if(!prepareChart(e))ev.preventDefault();}}><Play aria-hidden="true"/>{t.resume}</Link>}
          {/* The other actions of the row sit in its "More" menu (a disclosure: a button and the list it opens), drawn as the three dots. */}
          <div className={q.moreBox} data-more-box={e.entryId} onKeyDown={event=>{if(event.key==="Escape"&&open){event.preventDefault();event.stopPropagation();setMenuFor("");(event.currentTarget.querySelector("[data-more]") as HTMLElement|null)?.focus();}}}>
           <RowButton className={"button-secondary "+q.dots} icon={EllipsisVertical} more expanded={open} controls={menuId} label={t.moreFor.replace("{name}",named(e))} onPress={()=>setMenuFor(open?"":e.entryId)}><span className="visually-hidden">{t.more}</span></RowButton>
           {open&&<div id={menuId} className={q.menu} data-more-menu="">
            {/* The drawn "More actions" (2-doctor.html), in the drawn order; the queue's own commands follow. The patient travels in memory, never in the address. */}
            <PatientTaskLink screen="M01-S03" patient={e.patientId} encounter={e.encounterId} className="button-quiet" aria-label={labelFor(t.openRecord)}><FolderOpen aria-hidden="true"/>{t.openRecord}</PatientTaskLink>
            <Link href={CARE_CHART} prefetch={false} className="button-quiet" aria-label={labelFor(t.healthRecord)} onClick={event=>{workspaceNavigationIntent(event,CARE_CHART);handOffActivePatient({patient:e.patientId,encounter:e.encounterId,target:"care-chart"});}}><FileHeart aria-hidden="true"/>{t.healthRecord}</Link>
            {(main==="call"||main==="start")&&<RowButton className="button-quiet" icon={Stethoscope} describedBy={nameId} pressed={busy===key("START")} blocked={blocked("START")} onPress={event=>{if(event.detail<=1){setMenuFor("");act(e,"START");}}}>{t.start}</RowButton>}
            <PatientTaskLink screen="M08-S01" patient={e.patientId} encounter={e.encounterId} className="button-quiet" aria-label={labelFor(t.prescribeOrder)}><Pill aria-hidden="true"/>{t.prescribeOrder}</PatientTaskLink>
            {booking&&<PatientTaskLink screen="M02-S02" patient={e.patientId} encounter={e.encounterId} className="button-quiet" aria-label={labelFor(t.book)}><CalendarPlus aria-hidden="true"/>{t.book}</PatientTaskLink>}
            <PatientTaskLink screen="M16-S02" patient={e.patientId} encounter={e.encounterId} className="button-quiet" aria-label={labelFor(t.refer)}><Send aria-hidden="true"/>{t.refer}</PatientTaskLink>
            <Link href={screenRoute("M37-S03")} prefetch={false} className="button-quiet" onClick={()=>setMenuFor("")}><MessagesSquare aria-hidden="true"/>{t.messageColleague}</Link>
            {main==="call"&&<RowButton className="button-quiet" icon={PhoneCall} describedBy={nameId} pressed={busy===key("CALL")} blocked={blocked("CALL")} onPress={event=>{if(event.detail<=1){setMenuFor("");act(e,"CALL");}}}>{e.calledAt?t.recall:t.call}</RowButton>}
            {main==="start"&&<RowButton className="button-quiet" icon={PhoneMissed} describedBy={nameId} pressed={busy===key("NO_ANSWER")} blocked={blocked("NO_ANSWER")} onPress={event=>{if(event.detail<=1){setMenuFor("");act(e,"NO_ANSWER");}}}>{t.noAnswer}</RowButton>}
            {/* Finishing asks first, with the same question as the chart, and names the patient. */}
            {main==="resume"&&<RowButton className="button-quiet" icon={CheckCheck} popup describedBy={nameId} pressed={busy===key("COMPLETE")} blocked={blocked("COMPLETE")} onPress={()=>setFinishing(e)}>{t.complete}</RowButton>}
            {main==="resume"&&<RowButton className="button-quiet" icon={ArrowRightLeft} popup describedBy={nameId} blocked={blocked("SEND_TO")} onPress={()=>setStepping({step:"SEND_TO",entry:e})}>{t.sendOn}</RowButton>}
            {main==="with-other"&&<RowButton className="button-quiet" icon={UserCheck} popup describedBy={nameId} blocked={blocked("TAKE_OVER")} onPress={()=>setStepping({step:"TAKE_OVER",entry:e})}>{t.takeOver}</RowButton>}
            {e.state==="IN_CONSULTATION"&&e.pausedAt&&!e.returnedAt&&<RowButton className="button-quiet" icon={CornerUpLeft} describedBy={nameId} pressed={busy===key("RETURN")} blocked={blocked("RETURN")} onPress={event=>{if(event.detail<=1){setMenuFor("");act(e,"RETURN");}}}>{t.isBack}</RowButton>}
            <RowButton className="button-quiet" icon={ClipboardList} popup label={labelFor(t.triage)} onPress={()=>setViewing(e.entryId)}>{t.triage}</RowButton>
            {main!=="with-other"&&<RowButton className="button-quiet" icon={UserX} remove label={labelFor(t.remove)} blocked={blocked("REMOVE")} onPress={fromMenu(()=>openRemove(e))}>{t.remove}</RowButton>}
           </div>}
          </div>
         </div>}
        </td>
       </tr>;})}</tbody></table></div>}
     {/* What waits behind "Show changes". It comes after the list, so no row moves when it appears; it is not removed by a timer. */}
     <div className={q.listBar} data-tone={change&&change.emergencies>0?"urgent":undefined} data-queue-held={change?"":undefined}>
      <p role="status">{change&&<>{change.emergencies>0?<Siren aria-hidden="true"/>:<RefreshCw aria-hidden="true"/>}<span>{t.held} {heldWords}</span></>}</p>
      {change&&<button type="button" className="button-secondary" onClick={showChanges}><RefreshCw aria-hidden="true"/>{t.showChanges}</button>}
     </div>
    </div>
   </QueuePanel>
   {/* The foot of the card as drawn: how many are shown, and the pages (arrows and page numbers). */}
   {readStage&&listed.length>0&&<nav className={q.pager} aria-label={t.pages} data-queue-pager="">
    <p className={q.showing}>{onPage?t.pageShowing.replace("{from}",String(first+1)).replace("{to}",String(first+pageRows.length)).replace("{n}",String(listed.length))
     :t.showing.replace("{from}",String(first+1)).replace("{to}",String(first+pageRows.length)).replace("{n}",String(shown.rows.length)).replace("{stage}",stage==="waiting"?t.stageWaiting:t.stageActive)}</p>
    <div className={q.pages}>
     <button type="button" className={q.pageBtn} disabled={current===0} onClick={()=>{setMenuFor("");setPage(current-1);}}><ChevronLeft aria-hidden="true"/><span className="visually-hidden">{t.previous}</span></button>
     {Array.from({length:pages},(_,n)=>n).filter(n=>pages<=7||n===0||n===pages-1||Math.abs(n-current)<=1).map(n=><button key={n} type="button" className={q.pageBtn} data-page={n+1} aria-current={n===current?"page":undefined} aria-label={t.page.replace("{page}",String(n+1))} onClick={()=>{setMenuFor("");setPage(n);}}>{n+1}</button>)}
     <button type="button" className={q.pageBtn} disabled={current>=pages-1} onClick={()=>{setMenuFor("");setPage(current+1);}}><ChevronRight aria-hidden="true"/><span className="visually-hidden">{t.next}</span></button>
    </div>
   </nav>}
   {!readStage&&stageView?.phase==="ready"&&stageLines.length>0&&<nav className={q.pager} aria-label={t.pages} data-stage-pager="">
    <p className={q.showing}>{t.showing.replace("{from}",String(stageAt+1)).replace("{to}",String(stageAt+stageLines.length)).replace("{n}",String(stageView.lines.length)).replace("{stage}",stageView.words)}</p>
    <div className={q.pages}>
     <button type="button" className={q.pageBtn} disabled={stagePage===0} onClick={()=>setPage(stagePage-1)}><ChevronLeft aria-hidden="true"/><span className="visually-hidden">{t.previous}</span></button>
     <span className={q.showing} aria-current="page">{stagePage+1} / {stagePages}</span>
     <button type="button" className={q.pageBtn} disabled={stagePage>=stagePages-1} onClick={()=>setPage(stagePage+1)}><ChevronRight aria-hidden="true"/><span className="visually-hidden">{t.next}</span></button>
    </div>
   </nav>}
  </>}
  <FinishConsultationDialog open={finishing!==null} where="queue" lang={lang} patientId={finishing?.patientId??""} patientName={finishing?patientLabel(who[finishing.patientId],lang):""} busy={busy!==""}
   onConfirm={seen=>{if(finishing)act(finishing,"COMPLETE",undefined,undefined,seen);}} onCancel={()=>setFinishing(null)}/>
  <QueueStepPanel step={stepping?.step??null} patientName={stepping?patientLabel(who[stepping.entry.patientId],lang):""} currentPoint={stepping?.entry.pointId??""} busy={busy!==""} lang={lang}
   onClose={()=>setStepping(null)} onConfirm={(why,pointId)=>{if(stepping)act(stepping.entry,stepping.step,why,pointId);}}/>
  <DetailPanel open={Boolean(viewed)} onClose={()=>setViewing("")} title={viewed?t.triage+" · "+patientLabel(who[viewed.patientId],lang):t.triage} closeLabel={t.close}>
   {viewed&&<QueueTriageRecord entryId={viewed.entryId} lang={lang}/>}
  </DetailPanel>
 </section>;
}
export default ConsultationQueue;
