"use client";
/**
 * Consultations as drawn (2-doctor.html, menu "Consultations", 13 Dec 2026): head card with "Attend next patient", the four count tiles,
 * In progress / Waiting / Signed today, the "Open consultations" list with Continue, the other consultation screens, and the three charts.
 * Shown by the clinical workspace (M05-S01) when no patient is open; the chart itself is unchanged.
 *
 * Reads: the clinician's own consultations in progress (passed in, the workspace already reads them) and the consultation queue (the same
 * read as the doctor's queue). "Consult next patient" starts the first patient waiting and opens that chart in one press. Signed today, with its diagnosis, comes from the M05 signature worklist (scope=signed-today); the history from the paged
 * read of the clinician's own consultations; how far they have got from one M05 read for the whole list (consultations/progress); why it paused from the
 * queue ticket. Start sends the queue's own START, as "Attend next patient" on My work does; Continue lifts the pause (RESUME) and opens the chart.
 */
import {useEffect,useMemo,useRef,useState,type ComponentType,type SVGProps} from "react";
import Link from "next/link";
import {ArrowLeft,ArrowRight,BarChart3,CalendarDays,ChevronLeft,ChevronRight,ClipboardList,Clock,Eye,FileText,FlaskConical,Hash,History,Hourglass,ListTree,MessageSquareText,MousePointerClick,PauseCircle,Signature,SquarePen,Stethoscope,TriangleAlert,User,UserCheck,Users} from "lucide-react";
import {bff} from "../../lib/clinical-bff";
import {stateLabel} from "../../lib/clinical/server-message";
import {QUEUE_API} from "../../lib/consultation/queue-client";
import {nextToAttend,queueAcuity} from "../../lib/dashboards/doctor.mjs";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {rowFacts,waitPhrase} from "../../lib/consultation/queue-row-words.mjs";
import type {OwnConsultation,QueueCommand} from "../../lib/consultation/queue-commands.mjs";
import {parseWaitingQueue,consultTicket,type OwnTicket,type WaitingTicket} from "./consultation-pause";
import {PatientRecord} from "./PatientRecord";
import {cx} from "../dashboards/doctor/drawn/Kit";
import {showDate,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {ofEarlierDay} from "../../lib/consultation/earlier-day";
import {useHomeRules} from "../../lib/consultation/home-rules";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {StateMessage} from "../dashboards/kit";
import {DrawnCard,DrawnHead,DrawnStrip,DrawnTabs,DrawnTools,ThIcon,drawn} from "../dashboards/doctor/DrawnPage";
import {Dw2Page} from "../dashboards/doctor/Dw2Page";
import {CountRows,DrawnChart,DrawnCharts,NotConnected,drawnMore,minutesSince,steady,useJsonRead} from "../dashboards/doctor/DrawnMore";
import type {OwnPhase} from "./OwnConsultations";

type Lang="en"|"fr";
/** Today's signed notes (M05 signature worklist, scope=signed-today), through the web proxy. */
const SIGNED_API="/api/clinical/notes/signed-today?size=100";
const HISTORY_API="/api/clinical/consultations/summary?view=history";
const SUMMARY_API="/api/clinical/consultations/summary";
type Summary={diagnoses:{key:string;label:string;value:number}[];week:{day:string;value:number}[]};
export function parseSummary(body:unknown):Summary|null{
 const b=body as {diagnosesThisMonth?:unknown;consultationsThisWeek?:unknown}|null;
 if(!b||!Array.isArray(b.diagnosesThisMonth)||!Array.isArray(b.consultationsThisWeek))return null;
 const num=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0?v:null;
 const diagnoses=(b.diagnosesThisMonth as Record<string,unknown>[]).filter(r=>r&&num(r.count)!==null&&typeof r.code==="string").map(r=>({key:String(r.codeSystem)+":"+String(r.code),label:(typeof r.display==="string"&&r.display?r.display+" · ":"")+String(r.code),value:num(r.count)!}));
 const week=(b.consultationsThisWeek as Record<string,unknown>[]).filter(r=>r&&num(r.count)!==null&&typeof r.day==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(r.day as string)).map(r=>({day:String(r.day),value:num(r.count)!}));
 return week.length===7?{diagnoses,week}:null;
}
/** `diagnoses` is null when the service does not send them or this role may not read them. */
type SignedNote={patientId:string;encounterId:string;noteId:string;signedAt:string;diagnoses:DiagnosisName[]|null};
/** The notes signed today; `total` is how many there are, also when more were signed than one page holds. */
export function parseSignedPage(body:unknown):{items:SignedNote[];total:number}|null{
 const items=parseSigned(body),total=(body as {total?:unknown}|null)?.total;
 return items?{items,total:typeof total==="number"&&Number.isSafeInteger(total)&&total>=items.length?total:items.length}:null;
}
export function parseSigned(body:unknown):SignedNote[]|null{
 const items=(body as {items?:unknown})?.items;
 if(!Array.isArray(items))return null;
 return items.filter((r):r is Record<string,unknown>=>!!r&&typeof r==="object").map(r=>({patientId:String(r.patientId??""),encounterId:String(r.encounterId??""),noteId:String(r.noteId??""),signedAt:String(r.signedAt??""),diagnoses:parseDiagnosisNames(r.diagnoses)})).filter(r=>UUID.test(r.patientId)&&UUID.test(r.noteId)&&Number.isFinite(Date.parse(r.signedAt)));
}
type Tab="progress"|"waiting"|"signed";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Patients on one page of the history, and how many matches of a name search it can be asked for. */
const HISTORY_SIZE=25,HISTORY_MATCHES=50;
type DiagnosisName={display:string;certainty:string};
const parseDiagnosisNames=(v:unknown):DiagnosisName[]|null=>Array.isArray(v)?v.filter((d):d is Record<string,unknown>=>!!d&&typeof d==="object"&&typeof d.display==="string").map(d=>({display:String(d.display),certainty:String(d.certainty??"")})):null;
/** A diagnosis in words. One that is only suspected or provisional always says so. */
const diagnosisWords=(list:DiagnosisName[],lang:Lang)=>list.map(d=>d.display+(/^(SUSPECTED|PROVISIONAL)$/.test(d.certainty)?" ("+stateLabel(d.certainty,lang).toLocaleLowerCase(lang)+")":"")).join("; ");
type HistoryRow={patientId:string;consultations:number;lastEncounterId:string;lastSignedAt:string;lastReason:string|null;lastDiagnoses:DiagnosisName[]|null};
type HistoryPage={items:HistoryRow[];total:number};
/** One page of the clinician's own past consultations, by patient (contract medicuria-m05-consultation-summary-v1, /consultations/history). */
export function parseHistory(body:unknown):HistoryPage|null{
 const b=body as {items?:unknown;total?:unknown}|null;
 if(!b||!Array.isArray(b.items)||typeof b.total!=="number"||!Number.isSafeInteger(b.total)||b.total<0)return null;
 const items=(b.items as Record<string,unknown>[]).filter(r=>r&&UUID.test(String(r.patientId))&&UUID.test(String(r.lastEncounterId))&&Number.isSafeInteger(r.consultations)&&Number.isFinite(Date.parse(String(r.lastSignedAt))))
  .map(r=>({patientId:String(r.patientId).toLowerCase(),consultations:Number(r.consultations),lastEncounterId:String(r.lastEncounterId).toLowerCase(),lastSignedAt:String(r.lastSignedAt),
   lastReason:typeof r.lastReason==="string"&&r.lastReason?r.lastReason:null,lastDiagnoses:parseDiagnosisNames(r.lastDiagnoses)}));
 return {items,total:b.total};
}
/** The patients whose name matches, from the patient registry (the same search as the Patients page). `ids` is null while no name is searched. */
function useNameMatches(query:string):{phase:"off"|"busy"|"ready"|"failed";ids:string[]|null;more:boolean}{
 const [state,setState]=useState<{phase:"off"|"busy"|"ready"|"failed";ids:string[]|null;more:boolean}>({phase:"off",ids:null,more:false});
 const q=query.trim();
 useEffect(()=>{
  if(q.length<2){setState({phase:"off",ids:null,more:false});return;}
  let live=true;setState(p=>({...p,phase:"busy"}));
  const timer=setTimeout(()=>{void bff<{items?:{patientId?:unknown}[]}>("registry","POST","search",{body:{legalName:q}}).then(r=>{if(!live)return;
   const rows=r.ok&&Array.isArray(r.data?.items)?r.data.items:null;
   if(!rows){setState({phase:"failed",ids:null,more:false});return;}
   const ids=[...new Set(rows.map(x=>String(x?.patientId??"").toLowerCase()).filter(v=>UUID.test(v)))];
   setState({phase:"ready",ids:ids.slice(0,HISTORY_MATCHES),more:ids.length>HISTORY_MATCHES});});},300);
  return()=>{live=false;clearTimeout(timer);};
 },[q]);
 return state;
}

/** The drawn steps of a consultation (CSTEP): Notes, Tests sent, Results in, Diagnosis, Signed. */
type StepName="notes"|"sent"|"results"|"diagnosis"|"signed";
const CONSULT_STEPS:{key:StepName;icon:ComponentType<SVGProps<SVGSVGElement>>}[]=[{key:"notes",icon:SquarePen},{key:"sent",icon:FlaskConical},{key:"results",icon:FileText},{key:"diagnosis",icon:ClipboardList},{key:"signed",icon:Signature}];
/** true: done. false: not done. null: the service that knows could not be read, so the step stays empty and says so. */
type Progress=Record<StepName,boolean|null>;
/** The circles of the drawing, filled step by step: a step is filled only when its own service says it is done, so a signed note never claims that tests were sent. */
function ConsultSteps({done,t}:{done:Progress;t:Record<StepName|"justOpened"|"stepUnread",string>}){
 const last=[...CONSULT_STEPS].reverse().find(x=>done[x.key]===true),word=last?t[last.key]:t.justOpened;
 return <><ol className={cx.steps} aria-label={word}>{CONSULT_STEPS.map(({key,icon:I},i)=><li key={key} className={cx.f}>
  {i>0&&<span className={cx.joint} data-done={done[key]===true||undefined} aria-hidden="true"/>}
  <span className={cx.step} data-done={done[key]===true||undefined} title={t[key]+(done[key]===null?" · "+t.stepUnread:"")}><I className={cx.i} aria-hidden="true"/><span className={cx.why}>{t[key]}{done[key]===true?" ✓":done[key]===null?" · "+t.stepUnread:""}</span></span></li>)}</ol>
  <small>{word}</small></>;
}
/** Every own consultation in progress, answered together (M05 consultations/progress): never one read per row. */
const PROGRESS_API=SUMMARY_API+"?view=progress";
const NOT_READ:Progress={notes:null,sent:null,results:null,diagnosis:null,signed:null};
/** The steps by visit. Null when the answer is not the documented one. */
export function parseProgress(body:unknown):Map<string,Progress>|null{
 const items=(body as {items?:unknown}|null)?.items;
 if(!Array.isArray(items))return null;
 const step=(v:unknown)=>typeof v==="boolean"?v:null;
 return new Map((items as Record<string,unknown>[]).filter(r=>r&&UUID.test(String(r.encounterId))).map(r=>[String(r.encounterId).toLowerCase(),
  {notes:step(r.notes),sent:step(r.sent),results:step(r.results),diagnosis:step(r.diagnosis),signed:step(r.signed)}]));
}
/** How far each open consultation has got. A step nobody could read stays empty and says so; it is read again when the list changes. */
function useProgress(own:readonly OwnTicket[],beat:number):{of:(e:OwnTicket)=>Progress;partial:boolean}{
 const visits=own.map(e=>e.encounterId).filter(Boolean).sort().join(","),turn=useRef(0);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 const again=useMemo(()=>++turn.current,[visits,beat]);
 const read=steady(useJsonRead<Map<string,Progress>>(visits?PROGRESS_API:null,parseProgress,again));
 const steps=read.phase==="ready"?read.data:null;
 // A ticket whose visit could not be opened has nothing recorded on it yet.
 const of=(e:OwnTicket):Progress=>!e.encounterId?{notes:false,sent:false,results:false,diagnosis:false,signed:false}:steps?.get(e.encounterId.toLowerCase())??NOT_READ;
 return {of,partial:!!visits&&read.phase!=="reading"&&own.some(e=>!!e.encounterId&&Object.values(of(e)).includes(null))};
}
const TEXT={
 en:{title:"Consultations",line:"Carry on where you stopped, or take the next patient.",attend:"Consult next patient",strip:"Consultations today",
  history:"Consultation history by patient",historySearch:"Search patient",historyShowing:"Showing {a}–{b} of {n}",consultations:"Consultations",last:"Last",seeAll:"See all",
  reason:"Reason",priority:"Priority",emergency:"Emergency",urgent:"Urgent",routine:"Routine",noPriority:"No priority yet",start:"Start",openNow:"Open now",back:"Back to consultations",previous:"Previous",next:"Next",
  starting:"Starting the consultation.",startStale:"The queue has just changed. Check the list and press Start again.",startLost:"The answer did not arrive. Press Start again: it is never recorded twice.",startRefused:"The consultation was not started. Check the patient queue.",
  notes:"Notes",sent:"Tests sent",results:"Results in",diagnosis:"Diagnosis",justOpened:"Just opened",stepUnread:"not read",firstSigned:"The latest {n} of {t} notes signed today are listed.",
  searching:"Searching…",searchFailed:"The name search did not work, so nothing is listed. This does not mean there is nothing.",moreMatches:"More than {n} patients match: type more of the name.",historyFailedAll:"Your past consultations could not be read. This does not mean there are none.",historyDenied:"Your role cannot read past consultations.",noMatch:"None of your past consultations match this name.",
  noHistory:"You have no signed consultation yet.",
  inProgress:"In progress",waiting:"Waiting",signed:"Signed today",longest:"Longest wait",noCount:"No count yet",tabs:"Consultation lists",
  open:"Open consultations",waitingList:"Waiting to be seen",signedList:"Signed today",diagnosisCol:"Diagnosis",signedAt:"Signed at",stateCol:"State",patient:"Patient",howFar:"How far",whyPaused:"Why paused",since:"Since",
  action:"Action",continue:"Continue",waited:"Waiting",queue:"Patient queue",moreOpen:"The {n} latest are shown; you have more. Finish those that are over, or search the patient's name in Choose a patient below.",noneProgress:"You have no consultation in progress.",noneWaiting:"Nobody is waiting.",
  progressNotYet:"Some steps could not be read and stay empty. This does not mean they are not done.",signedNotYet:"No list of today's signed consultations is connected yet.",noneSigned:"You have signed nothing today.",signedFailed:"Today's signed notes could not be read. This does not mean there are none.",signedDenied:"Your role cannot read signed notes.",signedState:"Signed",open2:"Open record",diagnosisNotHere:"Your role cannot read diagnoses, so that column stays empty.",
  failedOwn:"Your consultations in progress could not be read. This does not mean you have none.",reading:"Reading…",
  queueFailed:"The queue could not be read. This does not mean nobody is waiting.",queueDenied:"Your role cannot read the consultation queue.",
  other:"Other consultations screens",charts:"Consultation charts",today:"Today's consultations",diagnoses:"Diagnoses this month (%)",week:"Consultations this week",
  diagnosesNotYet:"This month's diagnoses could not be read.",weekNotYet:"This week's consultations could not be read.",noDiagnoses:"You have recorded no diagnosis this month.",
  todayNotYet:"No consultation count is connected yet.",point:"Consultation point"},
 fr:{title:"Consultations",line:"Reprenez où vous étiez, ou prenez le patient suivant.",attend:"Consulter le patient suivant",strip:"Consultations du jour",
  history:"Historique des consultations par patient",historySearch:"Chercher un patient",historyShowing:"Affichage de {a} à {b} sur {n}",consultations:"Consultations",last:"Dernière",seeAll:"Voir tout",
  reason:"Motif",priority:"Priorité",emergency:"Urgence",urgent:"Urgent",routine:"Normal",noPriority:"Pas encore de priorité",start:"Commencer",openNow:"Ouverte",back:"Retour aux consultations",previous:"Précédent",next:"Suivant",
  starting:"Ouverture de la consultation.",startStale:"La file vient de changer. Vérifiez la liste et appuyez de nouveau sur Commencer.",startLost:"La réponse n’est pas arrivée. Appuyez de nouveau sur Commencer : ce n’est jamais enregistré deux fois.",startRefused:"La consultation n’a pas été commencée. Vérifiez la file d’attente.",
  notes:"Notes",sent:"Analyses envoyées",results:"Résultats reçus",diagnosis:"Diagnostic",justOpened:"Vient d’être ouverte",stepUnread:"non lu",firstSigned:"Les {n} dernières des {t} notes signées aujourd’hui sont listées.",
  searching:"Recherche…",searchFailed:"La recherche par nom n’a pas fonctionné : rien n’est listé. Cela ne signifie pas qu’il n’y a rien.",moreMatches:"Plus de {n} patients correspondent : précisez le nom.",historyFailedAll:"Vos consultations passées n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a aucune.",historyDenied:"Votre rôle ne peut pas lire les consultations passées.",noMatch:"Aucune de vos consultations passées ne correspond à ce nom.",
  noHistory:"Vous n’avez encore aucune consultation signée.",
  inProgress:"En cours",waiting:"En attente",signed:"Signées aujourd’hui",longest:"Plus longue attente",noCount:"Pas encore de chiffre",tabs:"Listes de consultations",
  open:"Consultations ouvertes",waitingList:"En attente d’être vus",signedList:"Signées aujourd’hui",diagnosisCol:"Diagnostic",signedAt:"Signée à",stateCol:"État",patient:"Patient",howFar:"Avancement",whyPaused:"Motif de la pause",since:"Depuis",
  action:"Action",continue:"Continuer",waited:"Attente",queue:"File d’attente",moreOpen:"Les {n} plus récentes sont affichées ; vous en avez d’autres. Terminez celles qui sont finies, ou cherchez le nom du patient dans Choisir un patient ci-dessous.",noneProgress:"Vous n’avez aucune consultation en cours.",noneWaiting:"Personne n’attend.",
  progressNotYet:"Certaines étapes n’ont pas pu être lues et restent vides. Cela ne signifie pas qu’elles ne sont pas faites.",signedNotYet:"Aucune liste des consultations signées aujourd’hui n’est encore reliée.",noneSigned:"Vous n’avez rien signé aujourd’hui.",signedFailed:"Les notes signées aujourd’hui n’ont pas pu être lues. Cela ne veut pas dire qu’il n’y en a pas.",signedDenied:"Votre rôle ne peut pas lire les notes signées.",signedState:"Signée",open2:"Ouvrir le dossier",diagnosisNotHere:"Votre rôle ne peut pas lire les diagnostics : cette colonne reste vide.",
  failedOwn:"Vos consultations en cours n’ont pas pu être lues. Cela ne signifie pas que vous n’en avez aucune.",reading:"Lecture…",
  queueFailed:"La file n’a pas pu être lue. Cela ne signifie pas que personne n’attend.",queueDenied:"Votre rôle ne peut pas lire la file de consultation.",
  other:"Autres écrans des consultations",charts:"Graphiques des consultations",today:"Consultations du jour",diagnoses:"Diagnostics ce mois (%)",week:"Consultations de la semaine",
  diagnosesNotYet:"Les diagnostics du mois n’ont pas pu être lus.",weekNotYet:"Les consultations de la semaine n’ont pas pu être lues.",noDiagnoses:"Vous n’avez enregistré aucun diagnostic ce mois-ci.",
  todayNotYet:"Aucun décompte des consultations n’est encore relié.",point:"Point de consultation"},
} as const;
/** The consultations menu's other pages, in the drawn order; each shows only when the signed-in menu can open it. */
export const CONSULTATION_SCREENS=Object.freeze(["M04-S02","M05-S02","M05-S04","M05-S05","M05-S03","M06-S01","M06-S02","M06-S03","M06-S04","M07-S01","M07-S02","M07-S03","M17-S01","M17-S02","M17-S03","M17-S04"]);

/** The drawn groups of the former "More screens" list (2-doctor.html mc-more); since 18 Dec 2026 shown in the patient record (PatientRecord.tsx). */
export const CONSULTATION_GROUPS=Object.freeze([
 {en:"Notes and visits",fr:"Notes et visites",ids:["M04-S02","M05-S02","M05-S04","M05-S05"]},
 {en:"Specialty care",fr:"Soins spécialisés",ids:["M17-S01","M17-S02","M17-S03","M17-S04"]},
 {en:"Diagnoses, vital signs and allergies",fr:"Diagnostics, constantes et allergies",ids:["M05-S03","M06-S01","M06-S02","M06-S03","M06-S04","M07-S01","M07-S02","M07-S03"]},
]);

export function ConsultationsPage({lang,own,ownMore=false,ownPhase,onResume,onRetryOwn,queueHref,initialTab="progress",now=Date.now()}:{lang:Lang;own:OwnTicket[]|null;/** The doctor has more open consultations than the list holds. */ownMore?:boolean;ownPhase:OwnPhase;
 /** Opens the chart of this consultation: one in progress, or the one Start has just begun. */
 onResume:(e:OwnTicket|OwnConsultation)=>void;onRetryOwn?:()=>void;queueHref:string;initialTab?:Tab;now?:number}){
 useFacilityProfile();
 const t=TEXT[lang];
 const [again,setAgain]=useState(0);
 // The queue moves while the page is open: it, the signed notes and the steps are read again; the last answer stays on screen meanwhile.
 useAutoRefresh(()=>setAgain(n=>n+1));
 const queue=steady(useJsonRead<WaitingTicket[]>(QUEUE_API,parseWaitingQueue,again));
 const signed=steady(useJsonRead<{items:SignedNote[];total:number}>(SIGNED_API,parseSignedPage,again));
 const signedRows=signed.data?.items??[],signedTotal=signed.data?.total??0;
 // The history and the charts stand below the lists: they are asked for once the queue and the open consultations have answered, never in front of them.
 const listsIn=queue.phase!=="reading"&&ownPhase!=="reading",[below,setBelow]=useState(false);
 useEffect(()=>{if(listsIn)setBelow(true);},[listsIn]);
 const waitingTurn={phase:"reading" as const,data:null};
 const summaryRead=useJsonRead<Summary>(below?SUMMARY_API:null,parseSummary),summary=below?summaryRead:waitingTurn;
 const progress=useProgress(own??[],again);
 const waiting=useMemo(()=>(queue.data??[]).filter(r=>r.state==="WAITING"||r.state==="CALLED"),[queue.data]);
 const mine=own??[];
 const [tab,setTab]=useState<Tab>(initialTab);
 // The history is read a page at a time; a name is searched in the patient registry first, and the history is then asked for the patients it found.
 const [hq,setHq]=useState(""),[hPage,setHPage]=useState(0);
 const match=useNameMatches(hq);
 useEffect(()=>setHPage(0),[match.ids]);
 const nameless=match.phase==="ready"&&match.ids?.length===0;
 const historyRead=useJsonRead<HistoryPage>(!below||match.phase==="failed"||nameless?null:HISTORY_API+"&page="+hPage+"&size="+HISTORY_SIZE+(match.ids?.length?"&patients="+match.ids.join(","):""),parseHistory),history=below?historyRead:waitingTurn;
 const historyRows=nameless||match.phase==="failed"?[]:history.data?.items??[],historyTotal=nameless||match.phase==="failed"?0:history.data?.total??0;
 const who=usePatientIdentities([...mine.map(e=>e.patientId),...waiting.map(e=>e.patientId),...signedRows.map(e=>e.patientId),...historyRows.map(e=>e.patientId)]);
 // "Open record" and "See all" show the one patient record here, on its Consultations tab, with a way back.
 const [record,setRecord]=useState<{patient:string;encounter:string|null}|null>(null);
 // Start: the queue's START for this row. A lost answer keeps the command, so pressing again repeats the same request.
 const [starting,setStarting]=useState<{entry:string|null;said:string|null}>({entry:null,said:null}),keptStart=useRef<QueueCommand|null>(null);
 const live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 const start=async(e:WaitingTicket)=>{
  if(starting.entry)return;
  setStarting({entry:e.entryId,said:null});
  const {started,problem,stale,command}=await consultTicket(e,keptStart.current,{live:()=>live.current});
  keptStart.current=command;
  // The doctor left the page while a lost answer was looked for: this patient is not opened over what they chose since.
  if(!live.current)return;
  if(started){
   setStarting({entry:null,said:null});
   onResume(started);
   onRetryOwn?.();return;
  }
  setStarting({entry:null,said:stale?t.startStale:problem==="unknown"?t.startLost:t.startRefused});
  // After a lost answer the row keeps its revision, so the kept command still matches it; any other answer reads the queue again.
  if(problem!=="unknown")setAgain(n=>n+1);
 };
 useHomeRules(); // from how many hours on a ticket of an earlier day is passed over
 /** "Consult next patient": the first of the queue's own order starts at once. With nobody to start, the waiting list opens and says why. */
 const startNext=()=>{const next=queue.phase==="ready"?nextToAttend(queue.data??[],ofEarlierDay) as WaitingTicket|null:null;setTab("waiting");if(next)void start(next);};
 const priority=(e:WaitingTicket)=>{const level=queueAcuity(e),label=lang==="fr"?e.priorityLabelFr??e.priorityLabelEn:e.priorityLabelEn??e.priorityLabelFr;
  return <span className={drawn.pill} data-tone={level==="urgent"?"urgent":level==="routine"?"info":"neutral"}>{level==="urgent"&&<TriangleAlert className="icon-md" aria-hidden="true"/>}{e.emergency?t.emergency:label??(level==="unset"?t.noPriority:level==="urgent"?t.urgent:t.routine)}</span>;};
 const longest=waiting.reduce<number|null>((m,r)=>{const w=minutesSince(r.queuedAt,now);return w===null?m:m===null?w:Math.max(m,w);},null);
 const queueReady=queue.phase==="ready",ownReady=ownPhase==="ready";
 const count=(ok:boolean,n:number)=>ok?n:<span className={drawn.notYet}>{t.noCount}</span>;
 const person=(id:string)=>{const w=who[id];return <span className={drawnMore.who}><span>{patientLabel(w?{...w,age:null}:undefined,lang)}</span>
  {w&&!w.loading&&<small>{rowFacts({administrativeSex:w.sex??null,ageYears:w.age,ageMonths:w.ageMonths,ageEstimated:w.ageEstimated},lang)}</small>}</span>;};
 const queueState=queue.phase==="reading"?<StateMessage kind="loading" message={t.reading}/>:queue.phase==="denied"||queue.phase==="off"?<NotConnected>{t.queueDenied}</NotConnected>
  :queue.phase!=="ready"?<StateMessage kind="unavailable" message={t.queueFailed}/>:null;
 if(record)return <Dw2Page data-drawn-consultations="record">
  <div><button type="button" className="sm" onClick={()=>setRecord(null)}><ArrowLeft className="icon-md" aria-hidden="true"/>{t.back}</button></div>
  <PatientRecord key={record.patient} patientId={record.patient} encounterId={record.encounter} lang={lang} initialTab="consultations"/>
 </Dw2Page>;
 return <Dw2Page data-drawn-consultations="">
  <DrawnHead icon={Stethoscope} title={t.title} line={t.line} id="consultations-title"
   actions={<button type="button" className={"button-primary "+drawn.headAction} disabled={queue.phase==="reading"||starting.entry!==null} aria-busy={starting.entry!==null||undefined} onClick={startNext}><Stethoscope aria-hidden="true"/>{t.attend}</button>}/>
  <DrawnStrip label={t.strip} tiles={[
   {key:"progress",icon:PauseCircle,label:t.inProgress,value:count(ownReady,mine.length)},
   {key:"waiting",icon:Users,label:t.waiting,value:count(queueReady,waiting.length)},
   {key:"signed",icon:Signature,label:t.signed,value:count(signed.phase==="ready",signedTotal)},
   {key:"longest",icon:Clock,label:t.longest,value:queueReady&&longest!==null?waitPhrase(longest,lang):queueReady?"—":count(false,0)},
  ]}/>
  <DrawnTabs idPrefix="cons" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"progress",label:t.inProgress,icon:PauseCircle,count:ownReady?mine.length:undefined},
   {key:"waiting",label:t.waiting,icon:Users,count:queueReady?waiting.length:undefined},
   {key:"signed",label:t.signed,icon:Signature,count:signed.phase==="ready"?signedTotal:undefined},
  ]}/>
  <div id={"cons-panel-"+tab} role="tabpanel" aria-labelledby={"cons-tab-"+tab}>
   {tab==="progress"&&<DrawnCard icon={Stethoscope} title={t.open} titleId="cons-open-h">
    {ownPhase==="reading"?<StateMessage kind="loading" message={t.reading}/>:ownPhase==="failed"?<StateMessage kind="unavailable" message={t.failedOwn} onRetry={onRetryOwn} lang={lang}/>
    :!mine.length?<p className={drawnMore.none}>{t.noneProgress}</p>:<>
     <div className="list-rows-wrap" data-own-consultations=""><table className={"list-rows "+drawn.list}>
      <caption className="visually-hidden">{t.open}</caption>
      <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={ListTree}/>{t.howFar}</th><th scope="col"><ThIcon icon={PauseCircle}/>{t.whyPaused}</th>
       <th scope="col"><ThIcon icon={Clock}/>{t.since}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
      <tbody>{mine.map((e,i)=>{const point=lang==="fr"?e.pointNameFr:e.pointNameEn,name=patientLabel(who[e.patientId],lang);return <tr key={e.entryId}>
       <td data-primary="" data-label={t.patient}>{person(e.patientId)}</td>
       <td data-label={t.howFar}><ConsultSteps done={progress.of(e)} t={{notes:t.notes,sent:t.sent,results:t.results,diagnosis:t.diagnosis,signed:t.signedState,justOpened:t.justOpened,stepUnread:t.stepUnread}}/></td>
       <td data-label={t.whyPaused}><span className={drawnMore.who}><span>{e.pausedReason??t.openNow}</span>{point&&<small>{t.point+": "+point}</small>}</span></td>
       <td data-time="" data-label={t.since}>{e.pausedAt??e.startedAt?showTime((e.pausedAt??e.startedAt)!):"—"}</td>
       <td data-action=""><button type="button" className={(i===0?"button-primary ":"button-open ")+drawn.rowAction} aria-label={t.continue+": "+name} onClick={()=>onResume(e)}><ArrowRight aria-hidden="true"/>{t.continue}</button></td>
      </tr>;})}</tbody>
     </table></div>
     {ownMore&&<p className={drawnMore.none} data-more-open="">{t.moreOpen.replace("{n}",String(mine.length))}</p>}
     {progress.partial&&<NotConnected>{t.progressNotYet}</NotConnected>}
    </>}
   </DrawnCard>}
   {tab==="waiting"&&<DrawnCard icon={Users} title={t.waitingList} titleId="cons-wait-h">
    {queueState??(!waiting.length?<p className={drawnMore.none}>{t.noneWaiting}</p>:
     <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
      <caption className="visually-hidden">{t.waitingList}</caption>
      <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={MessageSquareText}/>{t.reason}</th><th scope="col"><ThIcon icon={Hourglass}/>{t.waited}</th><th scope="col"><ThIcon icon={TriangleAlert}/>{t.priority}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
      <tbody>{waiting.map(e=>{const w=minutesSince(e.queuedAt,now);return <tr key={e.entryId}>
       <td data-primary="" data-label={t.patient}>{person(e.patientId)}</td>
       <td data-label={t.reason}>{e.reason??"—"}</td>
       <td data-label={t.waited}>{w===null?"—":waitPhrase(w,lang)}{ofEarlierDay(e)&&<> · <b data-queue-earlier-day="">{lang==="fr"?"D’un jour précédent":"From an earlier day"}</b></>}</td>
       <td data-label={t.priority}>{priority(e)}</td>
       {/* As on the queue, Start waits until the patient can be named. */}
       <td data-action=""><button type="button" className={"button-primary "+drawn.rowAction} disabled={starting.entry!==null||who[e.patientId]?.loading===true||!who[e.patientId]} aria-busy={starting.entry===e.entryId||undefined}
        aria-label={t.start+": "+patientLabel(who[e.patientId],lang)} onClick={()=>void start(e)}><Stethoscope aria-hidden="true"/>{t.start}</button></td>
      </tr>;})}</tbody>
     </table></div>)}
    <p className={drawnMore.none} role="status">{starting.entry?t.starting:starting.said??""}</p>
    <Link className={"button-open "+drawn.rowAction} href={queueHref} prefetch={false}><Users aria-hidden="true"/>{t.queue}</Link>
   </DrawnCard>}
   {tab==="signed"&&<DrawnCard icon={UserCheck} title={t.signedList} titleId="cons-signed-h">
    <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}><caption className="visually-hidden">{t.signedList}</caption>
     <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={ListTree}/>{t.diagnosisCol}</th><th scope="col"><ThIcon icon={Clock}/>{t.signedAt}</th><th scope="col"><ThIcon icon={UserCheck}/>{t.stateCol}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
     <tbody>{signedRows.map(e=>{const name=patientLabel(who[e.patientId],lang);return <tr key={e.noteId}>
      <td data-primary="" data-label={t.patient}>{person(e.patientId)}</td>
      <td data-label={t.diagnosisCol}>{e.diagnoses?.length?diagnosisWords(e.diagnoses,lang):"—"}</td>
      <td data-time="" data-label={t.signedAt}>{showTime(e.signedAt)}</td>
      <td data-label={t.stateCol}>{t.signedState}</td>
      <td data-action=""><button type="button" className={"button-open "+drawn.rowAction} aria-label={t.open2+": "+name} onClick={()=>setRecord({patient:e.patientId,encounter:e.encounterId||null})}><Eye aria-hidden="true"/>{t.open2}</button></td>
     </tr>;})}</tbody></table></div>
    {signed.phase==="reading"?<StateMessage kind="loading" message={t.reading}/>:signed.phase==="denied"||signed.phase==="off"?<NotConnected>{t.signedDenied}</NotConnected>
     :signed.phase!=="ready"?<StateMessage kind="unavailable" message={t.signedFailed}/>:!signedRows.length?<p className={drawnMore.none}>{t.noneSigned}</p>:<>{signedTotal>signedRows.length&&<p className={drawnMore.none}>{t.firstSigned.replace("{n}",String(signedRows.length)).replace("{t}",String(signedTotal))}</p>}
      {signedRows.every(e=>e.diagnoses===null)&&<p className={drawnMore.none}>{t.diagnosisNotHere}</p>}</>}
   </DrawnCard>}
  </div>
  <DrawnCard icon={History} title={t.history+(history.phase==="ready"&&match.phase==="off"?" ("+historyTotal+")":"")} titleId="cons-history-h" data-consultation-history="">
   <DrawnTools query={hq} onQuery={setHq} searchLabel={t.historySearch} showing={match.phase==="busy"?t.searching:t.historyShowing.replace("{a}",String(historyRows.length?hPage*HISTORY_SIZE+1:0)).replace("{b}",String(hPage*HISTORY_SIZE*(historyRows.length?1:0)+historyRows.length)).replace("{n}",String(historyTotal))}/>
   {match.phase==="failed"?<StateMessage kind="unavailable" message={t.searchFailed}/>:nameless?<p className={drawnMore.none}>{t.noMatch}</p>
   :history.phase==="reading"&&!historyRows.length?<StateMessage kind="loading" message={t.reading}/>:history.phase==="denied"?<NotConnected>{t.historyDenied}</NotConnected>
   :history.phase!=="ready"&&history.phase!=="reading"?<StateMessage kind="unavailable" message={t.historyFailedAll}/>
   :!historyRows.length?<p className={drawnMore.none}>{match.ids?t.noMatch:t.noHistory}</p>:
   <div className="list-rows-wrap" aria-busy={history.phase==="reading"||undefined}><table className={"list-rows "+drawn.list}>
    <caption className="visually-hidden">{t.history}</caption>
    <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={Hash}/>{t.consultations}</th><th scope="col"><ThIcon icon={Clock}/>{t.last}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
    <tbody>{historyRows.map(h=>{const name=patientLabel(who[h.patientId],lang);return <tr key={h.patientId}>
     <td data-primary="" data-label={t.patient}>{person(h.patientId)}</td>
     <td data-label={t.consultations}>{h.consultations}</td>
     {/* Drawn: the date and the reason of the last consultation; the diagnosis stands in when triage recorded no reason. */}
     <td data-label={t.last}>{[showDate(h.lastSignedAt,lang),h.lastReason??(h.lastDiagnoses?.length?diagnosisWords(h.lastDiagnoses,lang):"")].filter(Boolean).join(" · ")}</td>
     <td data-action=""><button type="button" className={"button-open "+drawn.rowAction} aria-label={t.seeAll+": "+name} onClick={()=>setRecord({patient:h.patientId,encounter:h.lastEncounterId})}><Eye aria-hidden="true"/>{t.seeAll}</button></td>
    </tr>;})}</tbody>
   </table></div>}
   {match.more&&<p className={drawnMore.none}>{t.moreMatches.replace("{n}",String(HISTORY_MATCHES))}</p>}
   {historyTotal>HISTORY_SIZE&&<nav className={cx.pager} aria-label={t.history}>
    <button type="button" className="sm" disabled={hPage===0||history.phase==="reading"} onClick={()=>setHPage(n=>n-1)}><ChevronLeft className="icon-md" aria-hidden="true"/>{t.previous}</button>
    <button type="button" className="sm" disabled={(hPage+1)*HISTORY_SIZE>=historyTotal||history.phase==="reading"} onClick={()=>setHPage(n=>n+1)}>{t.next}<ChevronRight className="icon-md" aria-hidden="true"/></button>
   </nav>}
  </DrawnCard>
  {/* 18 Dec 2026 (owner): every screen of the former "More screens" list is for one patient, so it opens from the patient record
      (PatientRecord.tsx, Summary tab, "More for this patient") with that patient handed over; none is left here. */}
  <DrawnCharts label={t.charts}>
   <DrawnChart icon={BarChart3} title={t.today} data-chart="today">
    {ownReady&&queueReady?<CountRows label={t.today} rows={[{key:"open",label:t.inProgress,value:mine.length,tone:"blue"},{key:"waiting",label:t.waiting,value:waiting.length,tone:"grey"},...(signed.phase==="ready"?[{key:"signed",label:t.signed,value:signedTotal,tone:"green" as const}]:[])]}/>:null}
    {signed.phase!=="ready"&&<NotConnected>{t.signedNotYet}</NotConnected>}
   </DrawnChart>
   <DrawnChart icon={BarChart3} title={t.diagnoses} data-chart="diagnoses">{summary.phase==="ready"&&summary.data?(summary.data.diagnoses.length?<CountRows label={t.diagnoses} rows={summary.data.diagnoses}/>:<p className={drawnMore.none}>{t.noDiagnoses}</p>):summary.phase==="reading"?<StateMessage kind="loading" message={t.reading}/>:<NotConnected>{t.diagnosesNotYet}</NotConnected>}</DrawnChart>
   <DrawnChart icon={CalendarDays} title={t.week} data-chart="week">{summary.phase==="ready"&&summary.data?<CountRows label={t.week} rows={summary.data.week.map(d=>({key:d.day,label:new Date(d.day+"T12:00:00Z").toLocaleDateString(lang==="fr"?"fr-FR":"en-GB",{weekday:"short",day:"numeric",timeZone:"UTC"}),value:d.value}))}/>:summary.phase==="reading"?<StateMessage kind="loading" message={t.reading}/>:<NotConnected>{t.weekNotYet}</NotConnected>}</DrawnChart>
  </DrawnCharts>
 </Dw2Page>;
}
export default ConsultationsPage;
