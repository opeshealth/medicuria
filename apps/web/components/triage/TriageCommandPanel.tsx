"use client";
/** Reassessment and handover of a triage case. Each step names the revision it was read from, so an old page cannot overwrite a newer one. */
import {priorityRight} from "../../lib/triage/priority-names";
import {StaleBanner,isStale} from "../dashboards/kit/StaleBanner";
import {uuidV4} from "../../lib/uuid";
import {answerLostText,stateLabel} from "../../lib/clinical/server-message";
import {mayBeSaved} from "../../lib/answer-lost";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {IfOpen} from "../app-shell/IfOpen";
import {OutsideShell} from "../app-shell/ShellControls";
import {TriageCasePicker,usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {ArrowRightLeft,BedDouble,CheckCheck,CircleCheck,ClipboardCheck,FileText,FolderOpen,Play,RefreshCw,Save,Send,ShieldCheck,UserX,X} from "lucide-react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useEffect,useRef,useState,type MouseEvent} from "react";
import Link from "next/link";
import {ConsentCheckNotice} from "./ConsentCheckNotice";
import {StandardValuesNote} from "./StandardValuesNote";
import {consentUnanswered} from "../../lib/triage/consent-unanswered.mjs";
import styles from "../../app/workforce/referrals/referrals.module.css";
import cx from "../../app/workforce/clinical/triage-review.module.css";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {PatientBanner,StaffPicker,StateMessage,useConfirmDialog,type StateKind} from "../dashboards/kit";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {DetailPanel} from "../ui/DetailPanel";
import {PrintRowsButton} from "../drawn-support/PrintRowsButton";
import {isEncounterNavigation} from "../encounters/encounter-context";
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import {csrfHeader} from "../../lib/clinical-bff";
type Locale="en"|"fr";
export type TriageCommandScreen="M03-S04"|"M03-S05";
type Info={caseId:string;stage:string;revision:number;arrivedAt:string;waitSeconds:number|null;priority:null|{code:string;rank:number|null;labelEn:string|null;labelFr:string|null};reassessmentDueAt:string|null;overdue:boolean};
type Label={code:string;rank:number;labelEn:string;labelFr:string};
type Step={action:string;extra?:Record<string,unknown>};
type QueueRow={patientId:string;caseId:string;stage:string;arrivedAt:string};
/** Handover list state as a code, so the message always follows the selected language. */
type ListState="loading"|"ready"|"empty"|"signin"|"denied"|"failed";
const LIST_KIND:Record<Exclude<ListState,"ready">,StateKind>={loading:"loading",empty:"empty",signin:"login",denied:"denied",failed:"error"};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/;
const dict={
 en:{language:"Language",
  state:"Where this patient is",stage:"Step",wait:"Waiting since arrival",minutes:"min",priority:"Recorded priority",due:"Reassessment due",overdue:"Reassessment overdue",none:"Not recorded",
  notSet:"Not set",yes:"Yes",no:"No",busy:"Working…",retry:"Try again",confirm:"{action} for {name}?",pickHint:"Choose a patient from the triage queue to see the steps.",
  priorityLabel:"Priority",noPolicy:"The hospital has not published its priority levels yet, so no priority can be recorded. Ask the administrator.",loadingLabels:"Loading the priority levels…",labelsUnread:"The priority levels could not be read. The priority already recorded has not changed.",
  e401:"Hospital sign-in required.",e403:"Your role cannot perform this step.",e404:"This patient or triage case was not found in your care area. Check the patient, or ask the charge nurse to check the care-area assignment.",e409:"This step is not possible at the patient's current triage step.",eMaker:"A second clinician must set the priority. The nurse who signed the assessment cannot set it too.",e412:"Someone else updated this patient's triage record. It has been reloaded; review before retrying.",e422:"The values entered were refused. Check them and try again.",e503:"The step could not be recorded just now. Nothing was saved; try again.",
  invalid:"Check the entered values.",done:"Recorded.",replay:"Already processed; the original result stands.",
  needCase:"Choose a patient first.",
  s04:{title:"Triage reassessment",previous:"Previous assessment",reason:"Reason for reassessment",request:"Request reassessment",start:"Start reassessment",changed:"Changed observations and findings (clinician free text)",record:"Record reassessment",
   newPriority:"New priority",reviseReason:"Reason for the change of priority",revise:"Revise priority",hint:"Recording saves the findings and completes the reassessment. The time to the next reassessment starts again."},
  s05:{title:"Queue assignment and handover",lead:"Patients waiting for handover in your care area. Select a patient to see the handover steps.",listCaption:"Waiting for handover",colArrived:"Arrived",open:"Open handover",close:"Close",stale:"The list could not be updated just now. It may be out of date.",loading:"Loading the handover list…",empty:"No patients are waiting for handover.",signin:"Hospital sign-in required.",denied:"Your role cannot view handovers.",failed:"The handover list could not be loaded. This does not mean nobody is waiting.",clinician:"Receiving clinician",destination:"Destination",note:"Handover note",assign:"Assign and request handover",
   accept:"Accept handover",ack:"Document acknowledgement",finalize:"Finalize handover",hint:"Acceptance and acknowledgement can only be done by the assigned receiving clinician; the requester cannot accept their own handover."},
  x:{noRole:"Your role cannot perform these steps. Ask a colleague who holds this responsibility.",notNow:"No step is available at the patient's current triage step.",
   historyOff:"The history of this triage record could not be read, so progress is not shown. Only the steps allowed now are offered.",
   compareCaption:"Before and after this reassessment",field:"Item",before:"Before",after:"Now",previousNone:"Record a reassessment or revise the priority to see the comparison.",
   lastAssessed:"Last assessment signed",lastReassessed:"Last reassessment completed",phase:"Reassessment progress",phaseNone:"No reassessment pending",phaseRequested:"Requested, not started",phaseStarted:"Started, findings not recorded",
   dueAt:"Due",overdueNow:"Overdue",onTime:"Not yet due",
   stepRequest:"Requested",stepAccept:"Accepted",stepAck:"Acknowledged",stepFinal:"Finalized",pending:"Waiting",at:"at",
   unaccepted:"Handover requested and not yet accepted by the receiving clinician.",receiver:"Receiving clinician",
   requestGroup:"Request handover",receiveGroup:"Receiving clinician steps",finalGroup:"Complete handover",
   decline:"Decline handover",declineReason:"Reason for declining (required)",absentGroup:"Patient not present when called",absent:"Patient not present",absentReason:"Reason (required)",absentHint:"Returns the patient to the waiting queue, paused, with the reason recorded.",
   handoffNav:"Open for this patient",toChart:"Consultation chart",toBeds:"Bed board"}},
 fr:{language:"Langue",
  state:"Où en est ce patient",stage:"Étape",wait:"Attente depuis l'arrivée",minutes:"min",priority:"Priorité enregistrée",due:"Réévaluation due",overdue:"Réévaluation en retard",none:"Non enregistrée",
  notSet:"Non définie",yes:"Oui",no:"Non",busy:"En cours…",retry:"Réessayer",confirm:"{action} pour {name} ?",pickHint:"Choisissez un patient dans la file de triage pour voir les étapes.",
  priorityLabel:"Priorité",noPolicy:"L'hôpital n'a pas encore publié ses niveaux de priorité ; aucune priorité ne peut être enregistrée. Contactez l'administrateur.",loadingLabels:"Chargement des niveaux de priorité…",labelsUnread:"Les niveaux de priorité n’ont pas pu être lus. La priorité déjà enregistrée n’a pas changé.",
  e401:"Connexion hospitalière requise.",e403:"Votre rôle ne permet pas cette étape.",e404:"Ce patient ou ce dossier de triage est introuvable dans votre secteur de soins. Vérifiez le patient ou demandez à l'infirmier responsable de vérifier l'affectation du secteur.",e409:"Cette étape n'est pas possible à l'étape de triage actuelle du patient.",eMaker:"Un second clinicien doit fixer la priorité. La personne qui a signé l'évaluation ne peut pas aussi la fixer.",e412:"Quelqu'un d'autre a modifié le dossier de triage de ce patient. Il a été rechargé ; vérifiez avant de réessayer.",e422:"Les valeurs saisies ont été refusées. Vérifiez-les et réessayez.",e503:"L'étape n'a pas pu être enregistrée pour le moment. Rien n'a été enregistré ; réessayez.",
  invalid:"Vérifiez les valeurs saisies.",done:"Enregistré.",replay:"Déjà traité ; le résultat initial est conservé.",
  needCase:"Choisissez d'abord un patient.",
  s04:{title:"Réévaluation de triage",previous:"Évaluation précédente",reason:"Motif de la réévaluation",request:"Demander la réévaluation",start:"Commencer la réévaluation",changed:"Observations et constats modifiés (texte libre du clinicien)",record:"Enregistrer la réévaluation",
   newPriority:"Nouvelle priorité",reviseReason:"Motif du changement de priorité",revise:"Réviser la priorité",hint:"L'enregistrement consigne les constats et termine la réévaluation. Le délai avant la prochaine réévaluation repart."},
  s05:{title:"Affectation et transmission en file",lead:"Patients en attente de transmission dans votre secteur de soins. Choisissez un patient pour voir les étapes de transmission.",listCaption:"En attente de transmission",colArrived:"Arrivée",open:"Ouvrir la transmission",close:"Fermer",stale:"La liste n'a pas pu être mise à jour à l'instant. Elle peut être périmée.",loading:"Chargement de la liste des transmissions…",empty:"Aucun patient en attente de transmission.",signin:"Connexion hospitalière requise.",denied:"Votre rôle ne permet pas de voir les transmissions.",failed:"La liste des transmissions n'a pas pu être chargée. Cela ne signifie pas que personne n'attend.",clinician:"Clinicien destinataire",destination:"Destination",note:"Note de transmission",assign:"Affecter et demander la transmission",
   accept:"Accepter la transmission",ack:"Documenter l'accusé de réception",finalize:"Finaliser la transmission",hint:"L'acceptation et l'accusé de réception ne peuvent être faits que par le clinicien destinataire affecté ; le demandeur ne peut pas accepter sa propre transmission."},
  x:{noRole:"Votre rôle ne permet pas ces étapes. Demandez à un collègue qui détient cette responsabilité.",notNow:"Aucune étape n'est possible à l'étape de triage actuelle du patient.",
   historyOff:"L'historique de ce dossier de triage n'a pas pu être lu ; la progression n'est pas affichée. Seules les étapes permises maintenant sont proposées.",
   compareCaption:"Avant et après cette réévaluation",field:"Élément",before:"Avant",after:"Maintenant",previousNone:"Enregistrez une réévaluation ou révisez la priorité pour voir la comparaison.",
   lastAssessed:"Dernière évaluation signée",lastReassessed:"Dernière réévaluation terminée",phase:"Progression de la réévaluation",phaseNone:"Aucune réévaluation en attente",phaseRequested:"Demandée, non commencée",phaseStarted:"Commencée, constats non enregistrés",
   dueAt:"Échéance",overdueNow:"En retard",onTime:"Pas encore due",
   stepRequest:"Demandée",stepAccept:"Acceptée",stepAck:"Accusé de réception",stepFinal:"Finalisée",pending:"En attente",at:"à",
   unaccepted:"Transmission demandée et pas encore acceptée par le clinicien destinataire.",receiver:"Clinicien destinataire",
   requestGroup:"Demander la transmission",receiveGroup:"Étapes du clinicien destinataire",finalGroup:"Terminer la transmission",
   decline:"Refuser la transmission",declineReason:"Motif du refus (obligatoire)",absentGroup:"Patient absent à l'appel",absent:"Patient absent",absentReason:"Motif (obligatoire)",absentHint:"Remet le patient en file d'attente, en pause, avec le motif enregistré.",
   handoffNav:"Ouvrir pour ce patient",toChart:"Dossier consultation",toBeds:"Tableau des lits"}}
} as const;
/** Plain EN/FR names for triage stages and recorded triage operations. Unlisted codes fall back to stateLabel. */
const TRIAGE_WORDS:Record<string,[string,string]>={
 ARRIVED:["Arrived","Arrivé"],WAITING:["Waiting","En attente"],CALLED:["Called","Appelé"],ASSESSING:["Being assessed","Évaluation en cours"],ASSESSED:["Assessed","Évalué"],
 PRIORITIZED:["Priority recorded","Priorité enregistrée"],ASSIGNED:["Assigned to clinician","Affecté à un clinicien"],HANDED_OVER:["Handed over","Transmis"],CLOSED:["Closed","Clôturé"],
 ASSESSMENT_BEGIN:["Assessment started","Évaluation commencée"],OBSERVATION_RECORD:["Observation recorded","Observation enregistrée"],OBSERVATION_SET:["Vital signs recorded","Constantes enregistrées"],OBSERVATION_CORRECTION:["Observation corrected","Observation corrigée"],
 ASSESSMENT_NARRATIVE:["Symptoms recorded","Symptômes enregistrés"],MEASUREMENT_DECLINED:["Measurement declined","Mesure refusée"],ASSESSMENT_ATTEST:["Assessment signed","Évaluation signée"],ASSESSMENT_ADDENDUM:["Assessment addendum","Addendum à l'évaluation"],
 CLINICIAN_PRIORITY_SET:["Priority recorded","Priorité enregistrée"],CLINICIAN_PRIORITY_REVISED:["Priority revised","Priorité révisée"],
 REASSESSMENT_REQUESTED:["Reassessment requested","Réévaluation demandée"],REASSESSMENT_STARTED:["Reassessment started","Réévaluation commencée"],REASSESSMENT_DOCUMENTED:["Reassessment findings recorded","Constats de réévaluation enregistrés"],REASSESSMENT_COMPLETED:["Reassessment completed","Réévaluation terminée"],
 CLINICIAN_ASSIGNMENT:["Clinician assigned","Clinicien affecté"],CLINICIAN_REASSIGNMENT:["Clinician reassigned","Clinicien réaffecté"],HANDOVER_DESTINATION:["Destination recorded","Destination enregistrée"],
 HANDOVER_REQUEST:["Handover requested","Transmission demandée"],HANDOVER_NOTE:["Handover note recorded","Note de transmission enregistrée"],HANDOVER_ACCEPT:["Handover accepted","Transmission acceptée"],HANDOVER_REJECT:["Handover declined","Transmission refusée"],
 RECEIVER_ACKNOWLEDGEMENT:["Receipt acknowledged","Réception confirmée"],HANDOVER_FINALIZED:["Handover finalized","Transmission finalisée"],TRIAGE_CLOSED:["Triage closed","Triage clôturé"],
 QUEUE_ENQUEUE:["Added to queue","Ajouté à la file"],QUEUE_CALL:["Called from queue","Appelé depuis la file"],QUEUE_RECALL:["Called again","Rappelé"],QUEUE_RETURN:["Returned to queue","Remis dans la file"],QUEUE_PAUSE:["Queue paused","File suspendue"],QUEUE_RESUME:["Queue resumed","File reprise"],
 QUEUE_MOVE_STATION:["Moved to another station","Déplacé vers un autre poste"],QUEUE_PATIENT_UNAVAILABLE:["Patient not available when called","Patient absent à l'appel"],PATIENT_LEFT:["Patient left before being seen","Patient parti avant d’être vu"],PAYMENT_CHECK:["Payment clearance checked","Validation du paiement vérifiée"],
 SAFETY_HOLD:["Safety hold placed","Blocage de sécurité posé"],SAFETY_HOLD_RELEASE:["Safety hold released","Blocage de sécurité levé"],FIRST_LOOK:["First look recorded","Premier regard enregistré"],
 ESCALATION_RAISED:["Escalation raised","Escalade signalée"],ESCALATION_ACKNOWLEDGED:["Escalation acknowledged","Escalade prise en compte"],ESCALATION_RESOLVED:["Escalation resolved","Escalade résolue"]
};
export function triageWord(code:string,lang:string):string{const w=TRIAGE_WORDS[code];return w?w[lang==="fr"?1:0]:stateLabel(code,lang);}
/** Capability that the server requires for each S04/S05 action (mirrors lib/triage-connected.mjs; used only to hide steps after a role refusal). */
const CAP:Record<string,string>={REASSESSMENT_REQUESTED:"prioritize",REASSESSMENT_STARTED:"prioritize",REASSESSMENT_DOCUMENTED:"prioritize",REASSESSMENT_COMPLETED:"prioritize",CLINICIAN_PRIORITY_REVISED:"prioritize",
 CLINICIAN_ASSIGNMENT:"handover",HANDOVER_DESTINATION:"handover",HANDOVER_REQUEST:"handover",HANDOVER_NOTE:"handover",HANDOVER_FINALIZED:"handover",HANDOVER_ACCEPT:"receive",RECEIVER_ACKNOWLEDGEMENT:"receive",HANDOVER_REJECT:"receive",QUEUE_PATIENT_UNAVAILABLE:"queue"};
type Event={revision:number;operation:string;occurredAt:string};
/** Reassessment and handover progress, derived from the recorded case timeline (latest cycle only). */
export function deriveProgress(events:Event[]){
 const last=(op:string)=>{for(let i=events.length-1;i>=0;i--)if(events[i].operation===op)return events[i];return null;};
 const after=(e:Event|null,ref:Event|null)=>e&&(!ref||e.revision>ref.revision)?e:null;
 const completed=last("REASSESSMENT_COMPLETED"),requested=after(last("REASSESSMENT_REQUESTED"),completed),started=after(last("REASSESSMENT_STARTED"),completed);
 // A declined handover (HANDOVER_REJECT) clears the request on the server, so a new cycle starts after it.
 const hReq=after(last("HANDOVER_REQUEST"),last("HANDOVER_REJECT"));
 const hAcc=hReq?after(last("HANDOVER_ACCEPT"),hReq):null;
 const hAck=hAcc?after(last("RECEIVER_ACKNOWLEDGEMENT"),hAcc):null;
 const hFin=hAck?after(last("HANDOVER_FINALIZED"),hAck):null;
 return {reassessment:started?"STARTED":requested?"REQUESTED":"NONE" as "NONE"|"REQUESTED"|"STARTED",
  lastAssessed:last("ASSESSMENT_ATTEST")?.occurredAt??null,lastReassessed:completed?.occurredAt??null,
  handover:{requested:hReq?.occurredAt??null,accepted:hAcc?.occurredAt??null,acknowledged:hAck?.occurredAt??null,finalized:hFin?.occurredAt??null}};
}
/** Steps on one triage case: notes, reassessment and handover to the next nurse. Every command carries the revision that was read. */
export function TriageCommandPanel({screen}:{screen:TriageCommandScreen}){
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const [patient,setPatient]=useState(""),[kase,setKase]=useState("");
 const [info,setInfo]=useState<Info|null>(null),[labels,setLabels]=useState<Label[]|null|undefined>(undefined);
 const [labelsGap,setLabelsGap]=useState<""|"role"|"failed">(""),[standard,setStandard]=useState(false);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [stale,setStale]=useState(false);
 const [f,setF]=useState({priority:"",reason:"",findings:"",reviseReason:"",clinician:"",destination:"",note:"",declineReason:"",absentReason:""});
 const ids=useRef(new Map<string,string>());
 /** The step whose answer was lost, as it was sent. The case is read again after it, so a new revision would make the next press a second command. */
 const unanswered=useRef<{key:string;at:number;commandId:string;body:Record<string,unknown>}|null>(null);
 const autoLoaded=useRef(false);
 useFacilityProfile();
 const statusRef=useRef<HTMLDivElement>(null);
 const [events,setEvents]=useState<Event[]|null>(null);
 const [denied,setDenied]=useState<Set<string>>(()=>new Set());
 const [before,setBefore]=useState<Info|null>(null);
 const [pickedName,setPickedName]=useState(""),[receiverName,setReceiverName]=useState("");
 const {ask,dialog}=useConfirmDialog(lang);
 const isS05=screen==="M03-S05";
 const [unchecked,setUnchecked]=useState(0),[queue,setQueue]=useState<QueueRow[]>([]),[listState,setListState]=useState<ListState>("loading"),[listStale,setListStale]=useState(false);
 /** After the first read, a failed refresh keeps the rows on screen and says the list may be out of date. */
 const listLoaded=useRef(false);
 /** M03-S05 list: the existing PENDING_HANDOVERS server view of the facility queue. The server decides scope and order. */
 async function loadQueue(){
  const fail=(state:ListState)=>{if(listLoaded.current)setListStale(true);else{setQueue([]);setListState(state);}};
  try{
   const res=await fetch("/api/clinical/triage/facility-queue?view=PENDING_HANDOVERS",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(res.status!==200){fail(res.status===401?"signin":res.status===403||res.status===404?"denied":"failed");return;}
   const v=await res.json() as {items?:unknown};
   const items=Array.isArray(v?.items)?(v.items as Record<string,unknown>[]).filter(x=>x&&UUID.test(String(x.patientId))&&UUID.test(String(x.caseId))&&typeof x.stage==="string"&&typeof x.arrivedAt==="string").map(x=>({patientId:String(x.patientId),caseId:String(x.caseId),stage:String(x.stage),arrivedAt:String(x.arrivedAt)})):null;
   if(!items){fail("failed");return;}
   listLoaded.current=true;setListStale(false);setUnchecked(consentUnanswered(v));setQueue(items);setListState(items.length?"ready":"empty");
  }catch{fail("failed");}
 }
 useAutoRefresh(loadQueue,isS05&&!busy);
 useEffect(()=>{if(isS05)void loadQueue();},[isS05]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{
  if(autoLoaded.current||typeof window==="undefined")return;
  autoLoaded.current=true;
  const params=new URLSearchParams(fullAddress().search);
  const p=(params.get("patient")??"").trim().toLowerCase();
  const c=(params.get("case")??"").trim().toLowerCase();
  if(UUID.test(p)&&UUID.test(c)){
   setPatient(p);setKase(c);
  }
 },[]);
 // HAZ-23: the case now open. A late answer about the case before is dropped, and the case now open is read once that reading has ended.
 const caseNow=useRef("");caseNow.current=kase;
 const [again,setAgain]=useState(0);
 useEffect(()=>{if(UUID.test(patient)&&UUID.test(kase)&&!info)void load();},[patient,kase,again]);// eslint-disable-line react-hooks/exhaustive-deps
 const pick=(row:{patientId:string;caseId:string}|null)=>{setPatient(row?.patientId??"");setKase(row?.caseId??"");setInfo(null);setEvents(null);setBefore(null);setReceiverName("");setNotice("");};
 const set=(k:keyof typeof f)=>(v:string)=>setF(s=>({...s,[k]:v}));
 const fail=(s:number,code?:unknown)=>s===409&&code==="maker_checker_required"?t.eMaker:s===401?t.e401:s===403?t.e403:s===404?t.e404:s===409?t.e409:s===412?t.e412:s===422?t.e422:t.e503;
 async function post(url:string,body:unknown){
  const res=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",body:JSON.stringify(body)});
  let value:unknown=null;try{value=await res.json();}catch{value=null;}
  return {status:res.status,value};
 }
 /** Reads the recorded case timeline (existing GET history read) so steps can follow the real case progress. Null means unknown. */
 async function readEvents():Promise<Event[]|null>{
  const out:Event[]=[];let cursor=0;
  try{
   for(let page=0;page<20;page++){
    const res=await fetch("/api/clinical/triage/"+encodeURIComponent(patient)+"/"+encodeURIComponent(kase)+"/history?afterRevision="+cursor,{method:"GET",headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"});
    if(res.status!==200)return null;
    const v=await res.json() as {caseId?:unknown;history?:unknown;nextAfterRevision?:unknown};
    if(v?.caseId!==kase||!Array.isArray(v.history))return null;
    for(const e of v.history as Record<string,unknown>[]){
     if(!e||!Number.isSafeInteger(e.revision)||typeof e.operation!=="string"||typeof e.occurredAt!=="string"||!Number.isFinite(Date.parse(e.occurredAt)))return null;
     out.push({revision:Number(e.revision),operation:e.operation,occurredAt:e.occurredAt});
    }
    if(v.nextAfterRevision===null)return out;
    if(!Number.isSafeInteger(v.nextAfterRevision)||Number(v.nextAfterRevision)<=cursor)return null;
    cursor=Number(v.nextAfterRevision);
   }
   return null;
  }catch{return null;}
 }
 async function refresh():Promise<Info|null>{
  if(!UUID.test(patient)||!UUID.test(kase)){setNotice(t.invalid);return null;}
  const read=await readEvents();
  if(caseNow.current!==kase)return null;
  setEvents(read);
  const r=await post("/api/clinical/triage/annotations/"+patient,{caseIds:[kase]});
  if(caseNow.current!==kase)return null;
  const rows=(r.value as {cases?:Info[]}|null)?.cases;
  if(r.status!==200||!Array.isArray(rows)){setNotice(fail(r.status));setInfo(null);return null;}
  const row=rows[0]??null;setInfo(row);if(!row)setNotice(t.e404);
  return row;
 }
 async function loadLabels(){
  if(labels!==undefined)return;
  setLabelsGap("");
  if(priorityRight()===false){setLabelsGap("role");return;}// not this job's: the route would refuse
  try{
   const res=await fetch("/api/clinical/triage/acuity-labels",{cache:"no-store",credentials:"same-origin",redirect:"error",headers:{Accept:"application/json"}});
   // "Not published" is said only when the service answered so. A refusal and a failed reading have their own words.
   if(res.status!==200){setLabelsGap(res.status===403||res.status===404?"role":"failed");return;}
   const v=await res.json();
   setStandard(v?.active?.standard===true);setLabels(v&&v.active?v.active.labels as Label[]:null);
  }catch{setLabelsGap("failed");}
 }
 async function load(){
  if(busy)return;setBusy(true);setNotice("");
  try{const row=await refresh();if(row&&!isS05)await loadLabels();}finally{setBusy(false);if(caseNow.current!==kase)setAgain(n=>n+1);}
 }
 /** Runs commands in order; each uses the revision returned by the previous one. A retry of an identical step reuses its commandId (idempotent replay). */
 async function run(steps:Step[]){
  if(busy)return;
  if(!info){setNotice(t.needCase);return;}
  setBusy(true);setNotice("");setStale(false);
  const snapshot=info;
  let rev=info.revision,replayed=true;
  const whole=JSON.stringify([patient,kase,steps]),again=unanswered.current?.key===whole?unanswered.current:null;unanswered.current=null;
  try{
   for(const [i,s] of steps.entries()){
    // The same steps pressed again after a lost answer go on with the lost one, exactly as it was sent; those before it were answered.
    if(again&&i<again.at)continue;
    const body:Record<string,unknown>=again&&i===again.at?again.body:{screen,expectedRevision:rev,action:s.action,...(s.extra??{})};
    const key=JSON.stringify([patient,kase,body]);
    const commandId=again&&i===again.at?again.commandId:ids.current.get(key)??uuidV4();ids.current.set(key,commandId);
    const r=await post("/api/clinical/triage/commands/"+patient+"/"+kase,{commandId,...body}).catch(()=>({status:0,value:null as unknown}));
    const v=r.value as {revision?:number;replay?:boolean}|null;
    if(r.status!==200||!v||typeof v.revision!=="number"){
     if(r.status===403&&CAP[s.action])setDenied(d=>new Set(d).add(CAP[s.action]));
     const code=(r.value as {code?:unknown;error?:unknown}|null)?.code??(r.value as {error?:unknown}|null)?.error;
     // Sent, and no usable answer: it may be recorded. The case is read again to show what is true, and the step is kept as it was.
     if(r.status===200||mayBeSaved({status:r.status,code:typeof code==="string"?code:""})){unanswered.current={key:whole,at:i,commandId,body};await refresh().catch(()=>null);setNotice(answerLostText(lang));return;}
     // SY-14: the case changed after it was opened. Show the latest version with the shared banner, never a generic refusal.
     if(isStale(r.status,typeof code==="string"?code:null)){ids.current.delete(key);await refresh();setStale(true);return;}
     setNotice(fail(r.status,code));await refresh();return;}
    ids.current.delete(key);rev=v.revision;replayed=replayed&&v.replay===true;
   }
   // Every step is recorded here: a reading that fails now must not say that nothing was saved.
   await refresh().catch(()=>null);
   if(screen==="M03-S04")setBefore(snapshot);
   if(isS05)void loadQueue();
   setNotice((replayed?t.replay+" ":"")+t.done);
  }catch{setNotice(t.e503);}
  finally{setBusy(false);requestAnimationFrame(()=>statusRef.current?.focus());}
 }
 const need=(...v:string[])=>v.every(x=>x.trim().length>0);
 const priorityLabel=info?.priority?(lang==="fr"?info.priority.labelFr:info.priority.labelEn)??info.priority.code:null;
 const labelSelect=(id:string,value:string,onChange:(v:string)=>void)=>labels===undefined?labelsGap==="role"?<StateMessage kind="unavailable" message={t.x.noRole}/>:labelsGap?<StateMessage kind="unavailable" message={t.labelsUnread} action={<button type="button" className={cx.secondary} onClick={()=>void loadLabels()}><RefreshCw size={20} aria-hidden="true"/>{t.retry}</button>}/>:<StateMessage kind="loading" message={t.loadingLabels}/>:labels===null?<StateMessage kind="unavailable" message={t.noPolicy}/>:
  <><StandardValuesNote show={standard} lang={lang}/><label className={styles.field} htmlFor={id}>{t.s04.newPriority}<select id={id} value={value} onChange={e=>onChange(e.target.value)}><option value="">-</option>{labels.map(l=><option key={l.code} value={l.code}>{lang==="fr"?l.labelFr:l.labelEn}</option>)}</select></label></>;
 const title=isS05?t.s05.title:t.s04.title;
 const stage=info?.stage??"";
 const overdue=!!info&&(info.overdue||(!!info.reassessmentDueAt&&Date.parse(info.reassessmentDueAt)<Date.now()));
 const prog=events?deriveProgress(events):null;
 const when=(iso:string|null)=>iso?showTime(iso):t.x.pending;
 const whoIds=[...new Set([...queue.map(r=>r.patientId),...(UUID.test(patient)?[patient]:[])])];
 const who=usePatientIdentities(whoIds);
 const allergy=usePatientAllergyStatus(UUID.test(patient)?patient:null,lang);
 const handoff=(pid:string)=>(e:MouseEvent<HTMLAnchorElement>)=>{if(isEncounterNavigation(e))setPatientHandoff(pid);};
 const caseQs=UUID.test(patient)&&UUID.test(kase)?new URLSearchParams({patient,case:kase}).toString():"";
 const name=patientLabel(who[patient],lang);
 /** A step that changes the patient's triage record is confirmed in a dialog that names the patient. */
 const commit=async(label:string,steps:Step[],tone:"primary"|"danger"="primary")=>{if(await ask({title:label,message:t.confirm.replace("{action}",label).replace("{name}",name),confirmLabel:label,tone}))void run(steps);};
 const retry=<button type="button" className={cx.secondary} onClick={()=>void loadQueue()}><RefreshCw size={20} aria-hidden="true"/>{t.retry}</button>;
 return <section className={styles.root+" "+cx.cmd} lang={lang} aria-label={title} data-m03-command-screen={screen}>
  <div className={styles.head}>{isS05&&<div><h1 className="page-title">{title}</h1><p className={cx.lead}>{t.s05.lead}</p></div>}
   {isS05&&<PrintRowsButton lang={lang} className={cx.secondary} disabled={listState!=="ready"||!queue.length} make={()=>({title:t.s05.listCaption,warnings:[listStale&&t.s05.stale],
    cols:["Patient",lang==="fr"?"État":"State",t.s05.colArrived],rows:queue.map(r=>[{text:patientLabel(who[r.patientId],lang),strong:true},triageWord(r.stage,lang),showTime(r.arrivedAt)])})}/>}
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  {isS05?<div className={cx.listCard}>
   <h2 id="s05-list">{t.s05.listCaption}</h2>
   {listStale&&<StateMessage kind="unavailable" message={t.s05.stale} action={retry}/>}
   {(listState==="ready"||listState==="empty")&&<ConsentCheckNotice count={unchecked} lang={lang} onRetry={()=>void loadQueue()}/>}
   {listState==="empty"&&unchecked?null:listState!=="ready"?<StateMessage kind={LIST_KIND[listState]} message={t.s05[listState]} action={listState==="failed"?retry:undefined}/>:
   <ul className={cx.caseList} aria-labelledby="s05-list">{queue.map(r=>{const open=r.caseId===kase;
    return <li key={r.caseId} className={open?cx.caseRow+" "+cx.caseOpen:cx.caseRow}>
     <button type="button" className={cx.caseButton} aria-haspopup="dialog" onClick={()=>pick(r)}>
      <span className={cx.caseMain}><strong>{patientLabel(who[r.patientId],lang)}</strong><span>{triageWord(r.stage,lang)}</span></span>
      <span className={cx.caseMeta}>{t.s05.colArrived} {showTime(r.arrivedAt)}</span>
      <span className={cx.caseAction}><FolderOpen size={20} aria-hidden="true"/>{t.s05.open}</span></button></li>;})}</ul>}
  </div>:
  <div className={styles.panel}>
   <TriageCasePicker id={screen+"-case"} lang={lang} value={kase} onChange={pick}/>
   {!info&&!busy&&!notice&&<p className={cx.note}>{t.pickHint}</p>}
  </div>}
  {(()=>{const caseDetail=<>
  <StaleBanner lang={lang} show={stale}/>
  <div aria-live="polite" ref={statusRef} tabIndex={-1}>{busy&&<p className={styles.notice}>{t.busy}</p>}{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {info&&UUID.test(patient)&&(
   <div className={styles.panel}>
    <PatientBanner
     name={name}
     demographics={t.s05.colArrived+" "+showTime(info.arrivedAt)}
     location={triageWord(info.stage,lang)}
     allergy={allergy}
     lang={lang}
    />
    <nav className={styles.actions} aria-label={t.x.handoffNav}>
     <IfOpen screen="M05-S01"><Link className={cx.secondary} href={`${screenPath("M05-S01")}?${new URLSearchParams({patientId:patient}).toString()}`} onClick={handoff(patient)}><FileText size={20} aria-hidden="true"/>{t.x.toChart}</Link></IfOpen>
     <IfOpen screen="M04-S04"><Link className={cx.secondary} href={`${screenPath("M04-S04")}?${new URLSearchParams({patientId:patient}).toString()}`} onClick={handoff(patient)}><BedDouble size={20} aria-hidden="true"/>{t.x.toBeds}</Link></IfOpen>
    </nav>
   </div>
  )}
  {info&&<div className={styles.panel}><h2>{t.state}</h2><dl>
   <dt>{t.stage}</dt><dd>{triageWord(info.stage,lang)}</dd>
   <dt>{t.wait}</dt><dd>{info.waitSeconds===null?"—":Math.floor(info.waitSeconds/60)+" "+t.minutes}</dd>
   <dt>{t.priority}</dt><dd>{priorityLabel??t.none}</dd>
   <dt>{t.due}</dt><dd>{info.reassessmentDueAt?showTime(info.reassessmentDueAt):t.notSet}</dd>
   <dt>{t.overdue}</dt><dd>{overdue?<strong className={cx.pill+" "+cx.overdue}>{t.yes}</strong>:t.no}</dd></dl></div>}
  {info&&screen==="M03-S04"&&<div className={styles.panel}>
   <div className={cx.statusLine}>
    <span className={overdue?cx.pill+" "+cx.overdue:cx.pill}>{t.x.dueAt}: {info.reassessmentDueAt?showTime(info.reassessmentDueAt):t.notSet} · {overdue?t.x.overdueNow:info.reassessmentDueAt?t.x.onTime:t.notSet}</span>
    {prog&&<span className={cx.pill}>{t.x.phase}: {prog.reassessment==="STARTED"?t.x.phaseStarted:prog.reassessment==="REQUESTED"?t.x.phaseRequested:t.x.phaseNone}</span>}
   </div>
   {!prog&&<p className={styles.warning} role="note">{t.x.historyOff}</p>}
   <table className={cx.compare}><caption>{before?t.x.compareCaption:t.s04.previous}</caption>
    <thead><tr><th scope="col">{t.x.field}</th>{before&&<th scope="col">{t.x.before}</th>}<th scope="col">{t.x.after}</th></tr></thead>
    <tbody>{([
     [t.priority,(i:Info)=>i.priority?(lang==="fr"?i.priority.labelFr:i.priority.labelEn)??i.priority.code:t.none],
     [t.stage,(i:Info)=>triageWord(i.stage,lang)],
     [t.due,(i:Info)=>i.reassessmentDueAt?showTime(i.reassessmentDueAt):t.notSet],
     [t.overdue,(i:Info)=>i.overdue?t.yes:t.no]
    ] as [string,(i:Info)=>string][]).map(([label,get])=>{const now=get(info),was=before?get(before):null;
     return <tr key={label}><th scope="row">{label}</th>{before&&<td data-label={t.x.before}>{was}</td>}<td data-label={t.x.after} className={was!==null&&was!==now?cx.changed:undefined}>{now}</td></tr>;})}
     {prog&&<tr><th scope="row">{t.x.lastAssessed}</th>{before&&<td data-label={t.x.before}>—</td>}<td data-label={t.x.after}>{prog.lastAssessed?showTime(prog.lastAssessed):t.none}</td></tr>}
     {prog&&<tr><th scope="row">{t.x.lastReassessed}</th>{before&&<td data-label={t.x.before}>—</td>}<td data-label={t.x.after}>{prog.lastReassessed?showTime(prog.lastReassessed):t.none}</td></tr>}
    </tbody></table>
   {!before&&<p className={cx.note}>{t.x.previousNone}</p>}
   {denied.has("prioritize")?<p className={styles.warning} role="note">{t.x.noRole}</p>:!["ASSESSED","PRIORITIZED","ASSIGNED"].includes(stage)?<p className={cx.note}>{t.x.notNow}</p>:<>
    <p className={styles.footer}>{t.s04.hint}</p>
    {(!prog||prog.reassessment==="NONE")&&<div className={cx.group}>
     <label className={styles.field} htmlFor="s04-reason">{t.s04.reason}<textarea id="s04-reason" rows={2} maxLength={500} value={f.reason} onChange={e=>set("reason")(e.target.value)}/></label>
     <div className={styles.actions}><button type="button" disabled={busy||!need(f.reason)} onClick={()=>void run([{action:"REASSESSMENT_REQUESTED",extra:{rationale:f.reason}}])}><Send size={20} aria-hidden="true"/>{t.s04.request}</button></div></div>}
    {(!prog||prog.reassessment==="REQUESTED")&&<div className={cx.group}><div className={styles.actions}>
     <button type="button" className={prog?undefined:cx.secondary} disabled={busy} onClick={()=>void run([{action:"REASSESSMENT_STARTED"}])}><Play size={20} aria-hidden="true"/>{t.s04.start}</button></div></div>}
    {(!prog||prog.reassessment==="STARTED")&&<div className={cx.group}>
     <label className={styles.field} htmlFor="s04-find">{t.s04.changed}<textarea id="s04-find" rows={3} maxLength={2000} value={f.findings} onChange={e=>set("findings")(e.target.value)}/></label>
     <div className={styles.actions}><button type="button" disabled={busy||!need(f.findings)} onClick={()=>void commit(t.s04.record,[{action:"REASSESSMENT_DOCUMENTED",extra:{text:f.findings}},{action:"REASSESSMENT_COMPLETED"}])}><Save size={20} aria-hidden="true"/>{t.s04.record}</button></div></div>}
    {(stage==="PRIORITIZED"||stage==="ASSIGNED")&&<div className={cx.group}>
     {labelSelect("s04-pr",f.priority,set("priority"))}
     <label className={styles.field} htmlFor="s04-rr">{t.s04.reviseReason}<input id="s04-rr" value={f.reviseReason} maxLength={500} autoComplete="off" onChange={e=>set("reviseReason")(e.target.value)}/></label>
     <div className={styles.actions}><button type="button" className={cx.secondary} disabled={busy||!f.priority||!need(f.reviseReason)} onClick={()=>void commit(t.s04.revise,[{action:"CLINICIAN_PRIORITY_REVISED",extra:{text:f.priority,rationale:f.reviseReason}}])}><ShieldCheck size={20} aria-hidden="true"/>{t.s04.revise}</button></div></div>}
   </>}
  </div>}
  {info&&screen==="M03-S05"&&<div className={styles.panel} id="s05-steps">
   {!prog&&<p className={styles.warning} role="note">{t.x.historyOff}</p>}
   {prog&&<ol className={cx.stepper} aria-label={t.s05.title}>{([
     [t.x.stepRequest,prog.handover.requested],[t.x.stepAccept,prog.handover.accepted],[t.x.stepAck,prog.handover.acknowledged],[t.x.stepFinal,prog.handover.finalized]
    ] as [string,string|null][]).map(([label,at],n,all)=>{const current=!at&&(n===0||!!all[n-1][1]);
     return <li key={label} className={cx.step+" "+(at?cx.stepDone:current?cx.stepCurrent:"")} aria-current={current?"step":undefined}>
      <strong>{label}</strong><span>{at?t.x.at+" "+when(at):t.x.pending}</span>
      {n>0&&n<3&&receiverName&&<span>{t.x.receiver}: {receiverName}</span>}</li>;})}</ol>}
   {prog&&prog.handover.requested&&!prog.handover.accepted&&<p className={cx.alert} role="alert">{t.x.unaccepted}</p>}
   <p className={styles.footer}>{t.s05.hint}</p>
   {(stage==="PRIORITIZED"||stage==="ASSIGNED"&&(!prog||!prog.handover.requested))&&<div className={cx.group}><h3>{t.x.requestGroup}</h3>
    {denied.has("handover")?<p className={styles.warning} role="note">{t.x.noRole}</p>:<>
    <div className={styles.grid}>
     <StaffPicker id="s05-cl" accountOnly label={t.s05.clinician} value={f.clinician} onChange={(v,entry)=>{set("clinician")(v.trim().toLowerCase());setPickedName(entry?.name??"");}} lang={lang} required/>
     <label className={styles.field} htmlFor="s05-dest">{t.s05.destination}<input id="s05-dest" value={f.destination} maxLength={128} autoComplete="off" onChange={e=>set("destination")(e.target.value)}/></label>
     <label className={styles.field} htmlFor="s05-note">{t.s05.note}<input id="s05-note" value={f.note} maxLength={2000} autoComplete="off" onChange={e=>set("note")(e.target.value)}/></label>
    </div>
    <div className={styles.actions}><button type="button" disabled={busy||!UUID.test(f.clinician)} onClick={()=>{
     const steps:Step[]=[];
     if(stage==="PRIORITIZED")steps.push({action:"CLINICIAN_ASSIGNMENT",extra:{reference:f.clinician}});
     if(need(f.destination))steps.push({action:"HANDOVER_DESTINATION",extra:{text:f.destination}});
     steps.push({action:"HANDOVER_REQUEST"});
     if(need(f.note))steps.push({action:"HANDOVER_NOTE",extra:{text:f.note}});
     setReceiverName(pickedName);void commit(t.s05.assign,steps);}}><ArrowRightLeft size={20} aria-hidden="true"/>{t.s05.assign}</button></div></>}</div>}
   {stage==="ASSIGNED"&&(!prog||(prog.handover.requested&&!prog.handover.acknowledged))&&<div className={cx.group}><h3>{t.x.receiveGroup}</h3>
    {denied.has("receive")?<p className={styles.warning} role="note">{t.x.noRole}</p>:<>
    {(!prog||!prog.handover.accepted)&&<label className={styles.field} htmlFor="s05-decline">{t.x.declineReason}<input id="s05-decline" value={f.declineReason} maxLength={500} autoComplete="off" onChange={e=>set("declineReason")(e.target.value)}/></label>}
    <div className={styles.actions}>
     {(!prog||!prog.handover.accepted)&&<button type="button" disabled={busy} onClick={()=>void run([{action:"HANDOVER_ACCEPT"}])}><CircleCheck size={20} aria-hidden="true"/>{t.s05.accept}</button>}
     {(!prog||!prog.handover.accepted)&&<button type="button" className={cx.secondary} disabled={busy||!need(f.declineReason)} onClick={()=>void commit(t.x.decline,[{action:"HANDOVER_REJECT",extra:{rationale:f.declineReason}}],"danger")}><X size={20} aria-hidden="true"/>{t.x.decline}</button>}
     {(!prog||prog.handover.accepted)&&<button type="button" className={prog?undefined:cx.secondary} disabled={busy} onClick={()=>void run([{action:"RECEIVER_ACKNOWLEDGEMENT"}])}><CheckCheck size={20} aria-hidden="true"/>{t.s05.ack}</button>}
    </div></>}</div>}
   {stage==="ASSIGNED"&&(!prog||prog.handover.acknowledged)&&<div className={cx.group}><h3>{t.x.finalGroup}</h3>
    {denied.has("handover")?<p className={styles.warning} role="note">{t.x.noRole}</p>:<div className={styles.actions}>
     <button type="button" disabled={busy} onClick={()=>void commit(t.s05.finalize,[{action:"HANDOVER_FINALIZED"}])}><ClipboardCheck size={20} aria-hidden="true"/>{t.s05.finalize}</button></div>}</div>}
   {stage==="CALLED"&&<div className={cx.group}><h3>{t.x.absentGroup}</h3>
    {denied.has("queue")?<p className={styles.warning} role="note">{t.x.noRole}</p>:<>
    <p className={cx.note}>{t.x.absentHint}</p>
    <label className={styles.field} htmlFor="s05-absent">{t.x.absentReason}<input id="s05-absent" value={f.absentReason} maxLength={500} autoComplete="off" onChange={e=>set("absentReason")(e.target.value)}/></label>
    <div className={styles.actions}><button type="button" className={cx.secondary} disabled={busy||!need(f.absentReason)} onClick={()=>void commit(t.x.absent,[{action:"QUEUE_PATIENT_UNAVAILABLE",extra:{rationale:f.absentReason}}],"danger")}><UserX size={20} aria-hidden="true"/>{t.x.absent}</button></div></>}</div>}
   {stage!=="PRIORITIZED"&&stage!=="ASSIGNED"&&stage!=="CALLED"&&<p className={cx.note}>{t.x.notNow}</p>}
  </div>}
  </>;
   // On the handover list (S05) the chosen case opens in the detail panel over the list, never below it.
   return isS05?<DetailPanel open={Boolean(kase)} onClose={()=>pick(null)} title={info&&UUID.test(patient)?t.s05.open+" · "+name:t.s05.open} closeLabel={t.s05.close} wide>{caseDetail}</DetailPanel>:caseDetail;})()}
  {dialog}
 </section>;
}
