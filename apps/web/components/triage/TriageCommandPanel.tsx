"use client";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {TriageCasePicker,usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {ArrowRightLeft,BedDouble,CheckCheck,ChevronDown,ChevronUp,CircleAlert,CircleCheck,ClipboardCheck,FileText,FolderOpen,Inbox,ListOrdered,LoaderCircle,Lock,LogIn,Play,RefreshCw,Save,Send,ShieldCheck,UserX,X} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useEffect,useRef,useState,type MouseEvent} from "react";
import Link from "next/link";
import styles from "../../app/workforce/referrals/referrals.module.css";
import cx from "../../app/workforce/clinical/triage-review.module.css";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {FacilityDateTimeInput,PatientBanner,StaffPicker} from "../dashboards/kit";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {isEncounterNavigation} from "../encounters/encounter-context";
import {csrfHeader} from "../../lib/clinical-bff";
type Locale="en"|"fr";
export type TriageCommandScreen="M03-S03"|"M03-S04"|"M03-S05";
type Info={caseId:string;stage:string;revision:number;arrivedAt:string;waitSeconds:number|null;priority:null|{code:string;rank:number|null;labelEn:string|null;labelFr:string|null};reassessmentDueAt:string|null;overdue:boolean};
type Label={code:string;rank:number;labelEn:string;labelFr:string};
type Step={action:string;extra?:Record<string,unknown>};
type QueueRow={patientId:string;caseId:string;stage:string;arrivedAt:string};
/** Handover list state as a code, so the message always follows the selected language. */
type ListState="loading"|"ready"|"empty"|"signin"|"denied"|"failed";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/;
const dict={
 en:{language:"Language",patient:"Patient identifier for commands",kase:"Case identifier for commands",load:"Open patient",reload:"Refresh",
  hint:"Explicit patient and case identifiers only; there is no unrestricted patient search. Every command is checked again by the server (stage, role, revision).",
  state:"Case state",stage:"Stage",revision:"Revision",wait:"Wait since arrival",priority:"Recorded priority",due:"Reassessment due",overdue:"Reassessment overdue",none:"Not recorded",
  notSet:"Not governed",seconds:"s",yes:"Yes",no:"No",busy:"Working…",
  e401:"Hospital sign-in required.",e404:"Your role or scope cannot perform this step, or the case is not visible.",e409:"The case is not in a state that allows this step.",eMaker:"A second clinician must set the priority. The nurse who signed the assessment cannot set it too.",e412:"The case changed since it was loaded. Refresh and review before retrying.",e422:"The values entered were refused (for example no active acuity policy, or a label outside it).",e503:"The clinical service is not connected or is unavailable. Nothing was recorded.",
  invalid:"Check the entered values.",done:"Recorded.",replay:"Already processed; the original result stands.",
  needCase:"Open a patient first.",
  s03:{title:"Triage assessment",begin:"Start assessment",symptoms:"Symptoms (clinician free text)",addSymptoms:"Record symptoms",obsHeading:"Observation with unit",obsCode:"Observation name",obsValue:"Value",obsUnit:"Unit",obsTime:"Assessment time (leave empty for now)",addObs:"Record observation",
   scores:"Red flags and approved score inputs: no structured red-flag list or approved score is installed. No score is calculated and none is suggested; record clinical findings as free text.",
   submit:"Submit triage assessment",priorityHeading:"Priority from the facility's approved acuity policy",priorityLabel:"Approved priority label",setPriority:"Record priority",noPolicy:"No acuity policy is active for this facility, so no priority can be recorded. A governance proposal must be reviewed and activated by two different people first.",loadingLabels:"Loading approved labels…"},
  s04:{title:"Triage reassessment",previous:"Previous assessment",reason:"Reason for reassessment",request:"Request reassessment",start:"Start reassessment",changed:"Changed observations and findings (clinician free text)",record:"Record reassessment",
   newPriority:"New approved priority",reviseReason:"Reason for the change of priority",revise:"Revise priority",hint:"Recording documents the findings and completes the reassessment, which restarts the governed interval."},
  s05:{title:"Queue assignment and handover",lead:"Patients waiting for handover in your care scope. Select a patient to see the handover steps.",listCaption:"Waiting for handover",colStage:"Stage",colArrived:"Arrived",colCase:"Case",open:"Open handover",selected:"Open",close:"Close",refresh:"Refresh list",loading:"Loading the handover list…",empty:"No patients are waiting for handover.",signin:"Hospital sign-in required.",denied:"Your role cannot view handovers.",failed:"The handover list is unavailable. Nothing has changed; try again.",clinician:"Receiving clinician staff reference",destination:"Destination",note:"Handover note",assign:"Assign and request handover",
   receiverHeading:"Receiving clinician",accept:"Accept handover",ack:"Document acknowledgement",finalize:"Finalize handover",hint:"Acceptance and acknowledgement can only be done by the assigned receiving clinician; the requester cannot accept their own handover."},
  x:{noRole:"Your role cannot perform these steps. Ask a colleague who holds this responsibility.",notNow:"No step is available in the current case state.",
   historyOff:"The case timeline could not be read, so step progress is unknown. Only steps allowed at the current stage are offered.",
   compareCaption:"Before and after this reassessment",field:"Item",before:"Before",after:"Now",previousNone:"Record a reassessment or revise the priority to see the comparison.",
   lastAssessed:"Last assessment signed",lastReassessed:"Last reassessment completed",phase:"Reassessment progress",phaseNone:"No reassessment pending",phaseRequested:"Requested, not started",phaseStarted:"Started, findings not recorded",
   dueAt:"Due",overdueNow:"Overdue",onTime:"Not yet due",
   stepRequest:"Requested",stepAccept:"Accepted",stepAck:"Acknowledged",stepFinal:"Finalized",pending:"Waiting",at:"at",by:"Staff member",ref:"ref",
   unaccepted:"Handover requested and not yet accepted by the receiving clinician.",receiver:"Receiving clinician",
   requestGroup:"Request handover",receiveGroup:"Receiving clinician steps",finalGroup:"Complete handover",
   decline:"Decline handover",declineReason:"Reason for declining (required)",absentGroup:"Patient not present when called",absent:"Patient not present",absentReason:"Reason (required)",absentHint:"Returns the case to the waiting queue, paused, with the reason recorded.",
   handoffNav:"Direct patient handoffs",toQueue:"Triage queue",toAssess:"Assessment",toChart:"Consultation chart",toBeds:"Bed board"}},
 fr:{language:"Langue",patient:"Identifiant du patient pour les commandes",kase:"Identifiant du dossier pour les commandes",load:"Ouvrir le patient",reload:"Actualiser",
  hint:"Identifiants explicites du patient et du dossier uniquement ; aucune recherche libre de patients. Chaque commande est revérifiée par le serveur (étape, rôle, révision).",
  state:"État du dossier",stage:"Étape",revision:"Révision",wait:"Attente depuis l'arrivée",priority:"Priorité enregistrée",due:"Réévaluation due",overdue:"Réévaluation en retard",none:"Non enregistrée",
  notSet:"Non définie",seconds:"s",yes:"Oui",no:"Non",busy:"En cours…",
  e401:"Connexion hospitalière requise.",e404:"Votre rôle ou périmètre ne permet pas cette étape, ou le dossier n'est pas visible.",e409:"Le dossier n'est pas dans un état qui permet cette étape.",eMaker:"Un second clinicien doit fixer la priorité. La personne qui a signé l'évaluation ne peut pas aussi la fixer.",e412:"Le dossier a changé depuis son chargement. Actualisez et vérifiez avant de réessayer.",e422:"Les valeurs saisies ont été refusées (par exemple aucune politique d'acuité active, ou une étiquette hors politique).",e503:"Le service clinique n'est pas connecté ou est indisponible. Rien n'a été enregistré.",
  invalid:"Vérifiez les valeurs saisies.",done:"Enregistré.",replay:"Déjà traité ; le résultat initial est conservé.",
  needCase:"Ouvrez d'abord un patient.",
  s03:{title:"Évaluation de triage",begin:"Commencer l'évaluation",symptoms:"Symptômes (texte libre du clinicien)",addSymptoms:"Enregistrer les symptômes",obsHeading:"Observation avec unité",obsCode:"Nom de l'observation",obsValue:"Valeur",obsUnit:"Unité",obsTime:"Heure de l'évaluation (vide = maintenant)",addObs:"Enregistrer l'observation",
   scores:"Signes d'alerte et entrées de score approuvées : aucune liste structurée de signes d'alerte ni score approuvé n'est installé. Aucun score n'est calculé ni suggéré ; consignez les constats cliniques en texte libre.",
   submit:"Soumettre l'évaluation de triage",priorityHeading:"Priorité issue de la politique d'acuité approuvée de l'établissement",priorityLabel:"Étiquette de priorité approuvée",setPriority:"Enregistrer la priorité",noPolicy:"Aucune politique d'acuité n'est active pour cet établissement ; aucune priorité ne peut donc être enregistrée. Une proposition de gouvernance doit d'abord être revue et activée par deux personnes différentes.",loadingLabels:"Chargement des étiquettes approuvées…"},
  s04:{title:"Réévaluation de triage",previous:"Évaluation précédente",reason:"Motif de la réévaluation",request:"Demander la réévaluation",start:"Commencer la réévaluation",changed:"Observations et constats modifiés (texte libre du clinicien)",record:"Enregistrer la réévaluation",
   newPriority:"Nouvelle priorité approuvée",reviseReason:"Motif du changement de priorité",revise:"Réviser la priorité",hint:"L'enregistrement documente les constats et termine la réévaluation, ce qui relance l'intervalle défini."},
  s05:{title:"Affectation et transmission en file",lead:"Patients en attente de transmission dans votre périmètre de soins. Choisissez un patient pour voir les étapes de transmission.",listCaption:"En attente de transmission",colStage:"Étape",colArrived:"Arrivée",colCase:"Dossier",open:"Ouvrir la transmission",selected:"Ouvert",close:"Fermer",refresh:"Actualiser la liste",loading:"Chargement de la liste des transmissions…",empty:"Aucun patient en attente de transmission.",signin:"Connexion hospitalière requise.",denied:"Votre rôle ne permet pas de voir les transmissions.",failed:"La liste des transmissions est indisponible. Rien n'a changé ; réessayez.",clinician:"Référence du clinicien destinataire",destination:"Destination",note:"Note de transmission",assign:"Affecter et demander la transmission",
   receiverHeading:"Clinicien destinataire",accept:"Accepter la transmission",ack:"Documenter l'accusé de réception",finalize:"Finaliser la transmission",hint:"L'acceptation et l'accusé de réception ne peuvent être faits que par le clinicien destinataire affecté ; le demandeur ne peut pas accepter sa propre transmission."},
  x:{noRole:"Votre rôle ne permet pas ces étapes. Demandez à un collègue qui détient cette responsabilité.",notNow:"Aucune étape n'est possible dans l'état actuel du dossier.",
   historyOff:"La chronologie du dossier n'a pas pu être lue ; la progression des étapes est inconnue. Seules les étapes permises à l'étape actuelle sont proposées.",
   compareCaption:"Avant et après cette réévaluation",field:"Élément",before:"Avant",after:"Maintenant",previousNone:"Enregistrez une réévaluation ou révisez la priorité pour voir la comparaison.",
   lastAssessed:"Dernière évaluation signée",lastReassessed:"Dernière réévaluation terminée",phase:"Progression de la réévaluation",phaseNone:"Aucune réévaluation en attente",phaseRequested:"Demandée, non commencée",phaseStarted:"Commencée, constats non enregistrés",
   dueAt:"Échéance",overdueNow:"En retard",onTime:"Pas encore due",
   stepRequest:"Demandée",stepAccept:"Acceptée",stepAck:"Accusé de réception",stepFinal:"Finalisée",pending:"En attente",at:"à",by:"Membre du personnel",ref:"réf.",
   unaccepted:"Transmission demandée et pas encore acceptée par le clinicien destinataire.",receiver:"Clinicien destinataire",
   requestGroup:"Demander la transmission",receiveGroup:"Étapes du clinicien destinataire",finalGroup:"Terminer la transmission",
   decline:"Refuser la transmission",declineReason:"Motif du refus (obligatoire)",absentGroup:"Patient absent à l'appel",absent:"Patient absent",absentReason:"Motif (obligatoire)",absentHint:"Remet le dossier en file d'attente, en pause, avec le motif enregistré.",
   handoffNav:"Orientations directes du patient",toQueue:"File de triage",toAssess:"Évaluation",toChart:"Dossier consultation",toBeds:"Tableau des lits"}}
} as const;
/** Plain EN/FR names for triage stages and recorded triage operations. Unlisted codes fall back to stateLabel. */
const TRIAGE_WORDS:Record<string,[string,string]>={
 ARRIVED:["Arrived","Arrivé"],WAITING:["Waiting","En attente"],CALLED:["Called","Appelé"],ASSESSING:["Being assessed","Évaluation en cours"],ASSESSED:["Assessed","Évalué"],
 PRIORITIZED:["Priority recorded","Priorité enregistrée"],ASSIGNED:["Assigned to clinician","Affecté à un clinicien"],HANDED_OVER:["Handed over","Transmis"],CLOSED:["Closed","Clôturé"],
 ASSESSMENT_BEGIN:["Assessment started","Évaluation commencée"],OBSERVATION_RECORD:["Observation recorded","Observation enregistrée"],OBSERVATION_CORRECTION:["Observation corrected","Observation corrigée"],
 ASSESSMENT_NARRATIVE:["Symptoms recorded","Symptômes enregistrés"],MEASUREMENT_DECLINED:["Measurement declined","Mesure refusée"],ASSESSMENT_ATTEST:["Assessment signed","Évaluation signée"],ASSESSMENT_ADDENDUM:["Assessment addendum","Addendum à l'évaluation"],
 CLINICIAN_PRIORITY_SET:["Priority recorded","Priorité enregistrée"],CLINICIAN_PRIORITY_REVISED:["Priority revised","Priorité révisée"],
 REASSESSMENT_REQUESTED:["Reassessment requested","Réévaluation demandée"],REASSESSMENT_STARTED:["Reassessment started","Réévaluation commencée"],REASSESSMENT_DOCUMENTED:["Reassessment findings recorded","Constats de réévaluation enregistrés"],REASSESSMENT_COMPLETED:["Reassessment completed","Réévaluation terminée"],
 CLINICIAN_ASSIGNMENT:["Clinician assigned","Clinicien affecté"],CLINICIAN_REASSIGNMENT:["Clinician reassigned","Clinicien réaffecté"],HANDOVER_DESTINATION:["Destination recorded","Destination enregistrée"],
 HANDOVER_REQUEST:["Handover requested","Transmission demandée"],HANDOVER_NOTE:["Handover note recorded","Note de transmission enregistrée"],HANDOVER_ACCEPT:["Handover accepted","Transmission acceptée"],HANDOVER_REJECT:["Handover declined","Transmission refusée"],
 RECEIVER_ACKNOWLEDGEMENT:["Receipt acknowledged","Réception confirmée"],HANDOVER_FINALIZED:["Handover finalized","Transmission finalisée"],TRIAGE_CLOSED:["Triage closed","Triage clôturé"],
 QUEUE_ENQUEUE:["Added to queue","Ajouté à la file"],QUEUE_CALL:["Called from queue","Appelé depuis la file"],QUEUE_RECALL:["Called again","Rappelé"],QUEUE_RETURN:["Returned to queue","Remis dans la file"],QUEUE_PAUSE:["Queue paused","File suspendue"],QUEUE_RESUME:["Queue resumed","File reprise"],
 QUEUE_MOVE_STATION:["Moved to another station","Déplacé vers un autre poste"],QUEUE_PATIENT_UNAVAILABLE:["Patient not available when called","Patient absent à l'appel"],PAYMENT_CHECK:["Payment clearance checked","Validation du paiement vérifiée"],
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
export function TriageCommandPanel({screen}:{screen:TriageCommandScreen}){
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const [patient,setPatient]=useState(""),[kase,setKase]=useState("");
 const [info,setInfo]=useState<Info|null>(null),[labels,setLabels]=useState<Label[]|null|undefined>(undefined);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [f,setF]=useState({symptoms:"",obsCode:"",obsValue:"",obsUnit:"",obsTime:"",priority:"",reason:"",findings:"",reviseReason:"",clinician:"",destination:"",note:"",declineReason:"",absentReason:""});
 const ids=useRef(new Map<string,string>());
 const autoLoaded=useRef(false);
 useFacilityProfile();
 const statusRef=useRef<HTMLDivElement>(null);
 const [events,setEvents]=useState<Event[]|null>(null);
 const [denied,setDenied]=useState<Set<string>>(()=>new Set());
 const [before,setBefore]=useState<Info|null>(null);
 const [receiverRef,setReceiverRef]=useState("");
 const withHistory=screen==="M03-S04"||screen==="M03-S05";
 const isS05=screen==="M03-S05";
 const [queue,setQueue]=useState<QueueRow[]>([]),[listState,setListState]=useState<ListState>("loading");
 /** M03-S05 list: the existing PENDING_HANDOVERS server view of the facility queue. The server decides scope and order. */
 async function loadQueue(){
  setListState("loading");
  try{
   const res=await fetch("/api/clinical/triage/facility-queue?view=PENDING_HANDOVERS",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(res.status!==200){setQueue([]);setListState(res.status===401?"signin":res.status===403||res.status===404?"denied":"failed");return;}
   const v=await res.json() as {items?:unknown};
   const items=Array.isArray(v?.items)?(v.items as Record<string,unknown>[]).filter(x=>x&&UUID.test(String(x.patientId))&&UUID.test(String(x.caseId))&&typeof x.stage==="string"&&typeof x.arrivedAt==="string").map(x=>({patientId:String(x.patientId),caseId:String(x.caseId),stage:String(x.stage),arrivedAt:String(x.arrivedAt)})):null;
   if(!items){setQueue([]);setListState("failed");return;}
   setQueue(items);setListState(items.length?"ready":"empty");
  }catch{setQueue([]);setListState("failed");}
 }
 useEffect(()=>{if(isS05)void loadQueue();},[isS05]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{
  if(autoLoaded.current||typeof window==="undefined")return;
  autoLoaded.current=true;
  const params=new URLSearchParams(window.location.search);
  const p=(params.get("patient")??"").trim().toLowerCase();
  const c=(params.get("case")??"").trim().toLowerCase();
  if(UUID.test(p)&&UUID.test(c)){
   setPatient(p);setKase(c);
  }
 },[]);
 useEffect(()=>{if(UUID.test(patient)&&UUID.test(kase)&&!info)void load();},[patient,kase]);// eslint-disable-line react-hooks/exhaustive-deps
 const pick=(row:{patientId:string;caseId:string}|null)=>{setPatient(row?.patientId??"");setKase(row?.caseId??"");setInfo(null);setEvents(null);setBefore(null);setReceiverRef("");setNotice("");};
 const set=(k:keyof typeof f)=>(v:string)=>setF(s=>({...s,[k]:v}));
 const fail=(s:number,code?:unknown)=>s===409&&code==="maker_checker_required"?t.eMaker:s===401?t.e401:s===404||s===403?t.e404:s===409?t.e409:s===412?t.e412:s===422?t.e422:t.e503;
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
  if(withHistory)setEvents(await readEvents());
  const r=await post("/api/clinical/triage/annotations/"+patient,{caseIds:[kase]});
  const rows=(r.value as {cases?:Info[]}|null)?.cases;
  if(r.status!==200||!Array.isArray(rows)){setNotice(fail(r.status));setInfo(null);return null;}
  const row=rows[0]??null;setInfo(row);if(!row)setNotice(t.e404);
  return row;
 }
 async function loadLabels(){
  if(labels!==undefined)return;
  try{
   const res=await fetch("/api/clinical/triage/acuity-labels",{cache:"no-store",credentials:"same-origin",redirect:"error",headers:{Accept:"application/json"}});
   const v=res.status===200?await res.json():null;
   setLabels(v&&v.active?v.active.labels as Label[]:null);
  }catch{setLabels(null);}
 }
 async function load(){
  if(busy)return;setBusy(true);setNotice("");
  try{const row=await refresh();if(row&&(screen==="M03-S03"||screen==="M03-S04"))await loadLabels();}finally{setBusy(false);}
 }
 /** Runs commands in order; each uses the revision returned by the previous one. A retry of an identical step reuses its commandId (idempotent replay). */
 async function run(steps:Step[]){
  if(busy)return;
  if(!info){setNotice(t.needCase);return;}
  setBusy(true);setNotice("");
  const snapshot=info;
  let rev=info.revision,replayed=true;
  try{
   for(const s of steps){
    const body:Record<string,unknown>={screen,expectedRevision:rev,action:s.action,...(s.extra??{})};
    const key=JSON.stringify([patient,kase,body]);
    const commandId=ids.current.get(key)??crypto.randomUUID();ids.current.set(key,commandId);
    const r=await post("/api/clinical/triage/commands/"+patient+"/"+kase,{commandId,...body});
    const v=r.value as {revision?:number;replay?:boolean}|null;
    if(r.status!==200||!v||typeof v.revision!=="number"){
     if((r.status===403||r.status===404)&&CAP[s.action])setDenied(d=>new Set(d).add(CAP[s.action]));
     setNotice(fail(r.status,(r.value as {code?:unknown;error?:unknown}|null)?.code??(r.value as {error?:unknown}|null)?.error));await refresh();return;}
    ids.current.delete(key);rev=v.revision;replayed=replayed&&v.replay===true;
   }
   await refresh();
   if(screen==="M03-S04")setBefore(snapshot);
   if(isS05)void loadQueue();
   setNotice((replayed?t.replay+" ":"")+t.done);
  }catch{setNotice(t.e503);}
  finally{setBusy(false);requestAnimationFrame(()=>statusRef.current?.focus());}
 }
 const need=(...v:string[])=>v.every(x=>x.trim().length>0);
 const isoOrNow=(v:string)=>{if(!v.trim())return new Date().toISOString();const d=new Date(v);return Number.isFinite(d.getTime())?d.toISOString():"";};
 const priorityLabel=info?.priority?(lang==="fr"?info.priority.labelFr:info.priority.labelEn)??info.priority.code:null;
 const labelSelect=(id:string,value:string,onChange:(v:string)=>void)=>labels===undefined?<p>{t.s03.loadingLabels}</p>:labels===null?<p role="note" className={styles.warning}>{t.s03.noPolicy}</p>:
  <label className={styles.field} htmlFor={id}>{screen==="M03-S04"?t.s04.newPriority:t.s03.priorityLabel}<select id={id} value={value} onChange={e=>onChange(e.target.value)}><option value="">-</option>{labels.map(l=><option key={l.code} value={l.code}>{lang==="fr"?l.labelFr:l.labelEn}</option>)}</select></label>;
 const title=screen==="M03-S03"?t.s03.title:screen==="M03-S04"?t.s04.title:t.s05.title;
 const stage=info?.stage??"";
 const overdue=!!info&&(info.overdue||(!!info.reassessmentDueAt&&Date.parse(info.reassessmentDueAt)<Date.now()));
 const prog=events?deriveProgress(events):null;
 const when=(iso:string|null)=>iso?showTime(iso):t.x.pending;
 const whoIds=[...new Set([...queue.map(r=>r.patientId),...(UUID.test(patient)?[patient]:[])])];
 const who=usePatientIdentities(whoIds);
 const allergy=usePatientAllergyStatus(UUID.test(patient)?patient:null,lang);
 const handoff=(pid:string)=>(e:MouseEvent<HTMLAnchorElement>)=>{if(isEncounterNavigation(e))setPatientHandoff(pid);};
 const caseQs=UUID.test(patient)&&UUID.test(kase)?new URLSearchParams({patient,case:kase}).toString():"";
 const ListIcon=listState==="loading"?LoaderCircle:listState==="empty"?Inbox:listState==="signin"?LogIn:listState==="denied"?Lock:CircleAlert;
 const shortRef=(id:string)=>id?t.x.by+" · "+t.x.ref+" "+id.slice(0,8):t.x.by;
 return <section className={styles.root+" "+cx.cmd} lang={lang} aria-label={title} data-m03-command-screen={screen}>
  <div className={styles.head}>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  {isS05?<div className={cx.listCard}>
   <div className={cx.listHead}><h3 id="s05-list">{t.s05.listCaption}</h3><button type="button" className={cx.secondary} disabled={listState==="loading"} onClick={()=>void loadQueue()}><RefreshCw size={20} aria-hidden="true"/>{t.s05.refresh}</button></div>
   {listState!=="ready"?<p className={cx.calm} role={listState==="failed"?"alert":"status"}><ListIcon size={20} aria-hidden="true"/>{t.s05[listState]}</p>:
   <ul className={cx.caseList} aria-labelledby="s05-list">{queue.map(r=>{const open=r.caseId===kase;
    return <li key={r.caseId} className={open?cx.caseRow+" "+cx.caseOpen:cx.caseRow}>
     <button type="button" className={cx.caseButton} aria-expanded={open} aria-controls="s05-steps" onClick={()=>pick(open?null:r)}>
      <span className={cx.caseMain}><strong>{patientLabel(who[r.patientId],lang)}</strong><span>{triageWord(r.stage,lang)}</span></span>
      <span className={cx.caseMeta}>{t.s05.colArrived} {showTime(r.arrivedAt)}</span>
      <span className={cx.caseAction}>{open?<ChevronUp size={20} aria-hidden="true"/>:<ChevronDown size={20} aria-hidden="true"/>}{open?t.s05.close:t.s05.open}</span></button></li>;})}</ul>}
  </div>:
  <form className={styles.panel} onSubmit={e=>{e.preventDefault();void load();}} noValidate>
   <div className={styles.grid}>
    
    <TriageCasePicker id={screen+"-case"} lang={lang} value={kase} onChange={r=>{setPatient(r?.patientId??"");setKase(r?.caseId??"");setInfo(null);setEvents(null);setBefore(null);setReceiverRef("");}}/>
   </div>
   <div className={styles.actions}><button type="submit" disabled={busy}>{info?<RefreshCw size={20} aria-hidden="true"/>:<FolderOpen size={20} aria-hidden="true"/>}{info?t.reload:t.load}</button></div>
  </form>}
  <div aria-live="polite" ref={statusRef} tabIndex={-1}>{busy&&<p className={styles.notice}>{t.busy}</p>}{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {info&&isS05&&UUID.test(patient)&&(
   <div className={styles.panel}>
    <PatientBanner
     name={patientLabel(who[patient],lang)}
     identifier={kase.slice(0,8).toUpperCase()}
     location={triageWord(info.stage,lang)}
     allergy={allergy}
     lang={lang}
    />
    <nav className={styles.actions} aria-label={t.x.handoffNav}>
     <Link className={cx.secondary} href={`${screenPath("M03-S01")}?${caseQs}`} onClick={handoff(patient)}><ListOrdered size={16} aria-hidden="true"/>{t.x.toQueue}</Link>
     <Link className={cx.secondary} href={`${screenPath("M03-S03")}?${caseQs}`} onClick={handoff(patient)}><ClipboardCheck size={16} aria-hidden="true"/>{t.x.toAssess}</Link>
     <Link className={cx.secondary} href={`${screenPath("M05-S01")}?${new URLSearchParams({patientId:patient}).toString()}`} onClick={handoff(patient)}><FileText size={16} aria-hidden="true"/>{t.x.toChart}</Link>
     <Link className={cx.secondary} href={`${screenPath("M04-S04")}?${new URLSearchParams({patientId:patient}).toString()}`} onClick={handoff(patient)}><BedDouble size={16} aria-hidden="true"/>{t.x.toBeds}</Link>
    </nav>
   </div>
  )}
  {info&&<div className={styles.panel}><h3>{t.state}</h3><dl>
   <dt>{t.stage}</dt><dd>{triageWord(info.stage,lang)}</dd>
   <dt>{t.wait}</dt><dd>{info.waitSeconds===null?"—":info.waitSeconds+" "+t.seconds}</dd>
   <dt>{t.priority}</dt><dd>{priorityLabel??t.none}</dd>
   <dt>{t.due}</dt><dd>{info.reassessmentDueAt?showTime(info.reassessmentDueAt):t.notSet}</dd>
   <dt>{t.overdue}</dt><dd>{overdue?<strong className={cx.pill+" "+cx.overdue}>{t.yes}</strong>:t.no}</dd></dl></div>}
  {info&&screen==="M03-S03"&&<div className={styles.panel}>
   <div className={styles.actions}><button type="button" disabled={busy||stage!=="CALLED"} onClick={()=>void run([{action:"ASSESSMENT_BEGIN"}])}><Play size={20} aria-hidden="true"/>{t.s03.begin}</button></div>
   <label className={styles.field} htmlFor="s03-sym">{t.s03.symptoms}<textarea id="s03-sym" rows={3} maxLength={2000} value={f.symptoms} onChange={e=>set("symptoms")(e.target.value)}/></label>
   <div className={styles.actions}><button type="button" disabled={busy||stage!=="ASSESSING"||!need(f.symptoms)} onClick={()=>void run([{action:"ASSESSMENT_NARRATIVE",extra:{text:f.symptoms}}])}><Save size={20} aria-hidden="true"/>{t.s03.addSymptoms}</button></div>
   <h3>{t.s03.obsHeading}</h3>
   <div className={styles.grid}>
    <label className={styles.field} htmlFor="s03-oc">{t.s03.obsCode}<input id="s03-oc" value={f.obsCode} maxLength={64} autoComplete="off" onChange={e=>set("obsCode")(e.target.value)}/></label>
    <label className={styles.field} htmlFor="s03-ov">{t.s03.obsValue}<input id="s03-ov" value={f.obsValue} maxLength={256} autoComplete="off" onChange={e=>set("obsValue")(e.target.value)}/></label>
    <label className={styles.field} htmlFor="s03-ou">{t.s03.obsUnit}<input id="s03-ou" value={f.obsUnit} maxLength={48} autoComplete="off" onChange={e=>set("obsUnit")(e.target.value)}/></label>
    <FacilityDateTimeInput id="s03-ot" label={t.s03.obsTime} lang={lang} value={f.obsTime} onChange={v=>set("obsTime")(v)}/>
   </div>
   <div className={styles.actions}><button type="button" disabled={busy||stage!=="ASSESSING"||!need(f.obsCode,f.obsValue,f.obsUnit)} onClick={()=>{const at=isoOrNow(f.obsTime);if(!at){setNotice(t.invalid);return;}void run([{action:"OBSERVATION_RECORD",extra:{observation:{id:crypto.randomUUID(),code:f.obsCode,value:f.obsValue,unit:f.obsUnit,takenAt:at}}}]);}}><Save size={20} aria-hidden="true"/>{t.s03.addObs}</button></div>
   <p className={styles.footer}>{t.s03.scores}</p>
   <div className={styles.actions}><button type="button" disabled={busy||stage!=="ASSESSING"} onClick={()=>void run([{action:"ASSESSMENT_ATTEST"}])}><ClipboardCheck size={20} aria-hidden="true"/>{t.s03.submit}</button></div>
   <h3>{t.s03.priorityHeading}</h3>
   {labelSelect("s03-pr",f.priority,set("priority"))}
   <div className={styles.actions}><button type="button" disabled={busy||stage!=="ASSESSED"||!f.priority} onClick={()=>void run([{action:"CLINICIAN_PRIORITY_SET",extra:{text:f.priority}}])}><ShieldCheck size={20} aria-hidden="true"/>{t.s03.setPriority}</button></div>
  </div>}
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
     <div className={styles.actions}><button type="button" disabled={busy||!need(f.findings)} onClick={()=>void run([{action:"REASSESSMENT_DOCUMENTED",extra:{text:f.findings}},{action:"REASSESSMENT_COMPLETED"}])}><Save size={20} aria-hidden="true"/>{t.s04.record}</button></div></div>}
    {(stage==="PRIORITIZED"||stage==="ASSIGNED")&&<div className={cx.group}>
     {labelSelect("s04-pr",f.priority,set("priority"))}
     <label className={styles.field} htmlFor="s04-rr">{t.s04.reviseReason}<input id="s04-rr" value={f.reviseReason} maxLength={500} autoComplete="off" onChange={e=>set("reviseReason")(e.target.value)}/></label>
     <div className={styles.actions}><button type="button" className={cx.secondary} disabled={busy||!f.priority||!need(f.reviseReason)} onClick={()=>void run([{action:"CLINICIAN_PRIORITY_REVISED",extra:{text:f.priority,rationale:f.reviseReason}}])}><ShieldCheck size={20} aria-hidden="true"/>{t.s04.revise}</button></div></div>}
   </>}
  </div>}
  {info&&screen==="M03-S05"&&<div className={styles.panel} id="s05-steps">
   {!prog&&<p className={styles.warning} role="note">{t.x.historyOff}</p>}
   {prog&&<ol className={cx.stepper} aria-label={t.s05.title}>{([
     [t.x.stepRequest,prog.handover.requested],[t.x.stepAccept,prog.handover.accepted],[t.x.stepAck,prog.handover.acknowledged],[t.x.stepFinal,prog.handover.finalized]
    ] as [string,string|null][]).map(([label,at],n,all)=>{const current=!at&&(n===0||!!all[n-1][1]);
     return <li key={label} className={cx.step+" "+(at?cx.stepDone:current?cx.stepCurrent:"")} aria-current={current?"step":undefined}>
      <strong>{label}</strong><span>{at?t.x.at+" "+when(at):t.x.pending}</span>
      {n>0&&n<3&&<span>{t.x.receiver}: {shortRef(receiverRef)}</span>}</li>;})}</ol>}
   {prog&&prog.handover.requested&&!prog.handover.accepted&&<p className={cx.alert} role="alert">{t.x.unaccepted}</p>}
   <p className={styles.footer}>{t.s05.hint}</p>
   {(stage==="PRIORITIZED"||stage==="ASSIGNED"&&(!prog||!prog.handover.requested))&&<div className={cx.group}><h3>{t.x.requestGroup}</h3>
    {denied.has("handover")?<p className={styles.warning} role="note">{t.x.noRole}</p>:<>
    <div className={styles.grid}>
     <StaffPicker id="s05-cl" label={t.s05.clinician} value={f.clinician} onChange={v=>set("clinician")(v.trim().toLowerCase())} lang={lang} required/>
     <label className={styles.field} htmlFor="s05-dest">{t.s05.destination}<input id="s05-dest" value={f.destination} maxLength={128} autoComplete="off" onChange={e=>set("destination")(e.target.value)}/></label>
     <label className={styles.field} htmlFor="s05-note">{t.s05.note}<input id="s05-note" value={f.note} maxLength={2000} autoComplete="off" onChange={e=>set("note")(e.target.value)}/></label>
    </div>
    <div className={styles.actions}><button type="button" disabled={busy||!UUID.test(f.clinician)} onClick={()=>{
     const steps:Step[]=[];
     if(stage==="PRIORITIZED")steps.push({action:"CLINICIAN_ASSIGNMENT",extra:{reference:f.clinician}});
     if(need(f.destination))steps.push({action:"HANDOVER_DESTINATION",extra:{text:f.destination}});
     steps.push({action:"HANDOVER_REQUEST"});
     if(need(f.note))steps.push({action:"HANDOVER_NOTE",extra:{text:f.note}});
     setReceiverRef(f.clinician);void run(steps);}}><ArrowRightLeft size={20} aria-hidden="true"/>{t.s05.assign}</button></div></>}</div>}
   {stage==="ASSIGNED"&&(!prog||(prog.handover.requested&&!prog.handover.acknowledged))&&<div className={cx.group}><h3>{t.x.receiveGroup}</h3>
    {denied.has("receive")?<p className={styles.warning} role="note">{t.x.noRole}</p>:<>
    {(!prog||!prog.handover.accepted)&&<label className={styles.field} htmlFor="s05-decline">{t.x.declineReason}<input id="s05-decline" value={f.declineReason} maxLength={500} autoComplete="off" onChange={e=>set("declineReason")(e.target.value)}/></label>}
    <div className={styles.actions}>
     {(!prog||!prog.handover.accepted)&&<button type="button" disabled={busy} onClick={()=>void run([{action:"HANDOVER_ACCEPT"}])}><CircleCheck size={20} aria-hidden="true"/>{t.s05.accept}</button>}
     {(!prog||!prog.handover.accepted)&&<button type="button" className={cx.secondary} disabled={busy||!need(f.declineReason)} onClick={()=>void run([{action:"HANDOVER_REJECT",extra:{rationale:f.declineReason}}])}><X size={20} aria-hidden="true"/>{t.x.decline}</button>}
     {(!prog||prog.handover.accepted)&&<button type="button" className={prog?undefined:cx.secondary} disabled={busy} onClick={()=>void run([{action:"RECEIVER_ACKNOWLEDGEMENT"}])}><CheckCheck size={20} aria-hidden="true"/>{t.s05.ack}</button>}
    </div></>}</div>}
   {stage==="ASSIGNED"&&(!prog||prog.handover.acknowledged)&&<div className={cx.group}><h3>{t.x.finalGroup}</h3>
    {denied.has("handover")?<p className={styles.warning} role="note">{t.x.noRole}</p>:<div className={styles.actions}>
     <button type="button" disabled={busy} onClick={()=>void run([{action:"HANDOVER_FINALIZED"}])}><ClipboardCheck size={20} aria-hidden="true"/>{t.s05.finalize}</button></div>}</div>}
   {stage==="CALLED"&&<div className={cx.group}><h3>{t.x.absentGroup}</h3>
    {denied.has("queue")?<p className={styles.warning} role="note">{t.x.noRole}</p>:<>
    <p className={cx.note}>{t.x.absentHint}</p>
    <label className={styles.field} htmlFor="s05-absent">{t.x.absentReason}<input id="s05-absent" value={f.absentReason} maxLength={500} autoComplete="off" onChange={e=>set("absentReason")(e.target.value)}/></label>
    <div className={styles.actions}><button type="button" className={cx.secondary} disabled={busy||!need(f.absentReason)} onClick={()=>void run([{action:"QUEUE_PATIENT_UNAVAILABLE",extra:{rationale:f.absentReason}}])}><UserX size={20} aria-hidden="true"/>{t.x.absent}</button></div></>}</div>}
   {stage!=="PRIORITIZED"&&stage!=="ASSIGNED"&&stage!=="CALLED"&&<p className={cx.note}>{t.x.notNow}</p>}
  </div>}
 </section>;
}
