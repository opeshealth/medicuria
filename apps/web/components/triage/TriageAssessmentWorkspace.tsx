"use client";
import {uuidV4} from "../../lib/uuid";
import {useCallback,useEffect,useMemo,useRef,useState,type MouseEvent} from "react";
import Link from "next/link";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {csrfHeader,uuid} from "../../lib/clinical-bff";
import {Badge,FacilityDateTimeInput,PatientBanner,StateMessage,calculateNews2,useConfirmDialog,type AvpuLevel} from "../dashboards/kit";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {isEncounterNavigation} from "../encounters/encounter-context";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {Activity,BedDouble,CircleAlert,CircleCheck,ClipboardList,FileText,HeartPulse,Info,MessagesSquare,PenLine,Play,RefreshCw,Save,Send,Stethoscope,Users} from "lucide-react";
import {VITAL_FIELDS,AVPU,bodyMassIndex,buildObservations,readDeepLink} from "../../lib/triage-vitals.mjs";
import {arrivalPoint,commandLedger,defaultPoint,fill,readHandoff,sendTriageSteps,signRefusal,signedPlacement,staleChange,type HandoffKind,type SignedPlacement,type StepsResult,type TriageStep} from "../../lib/triage-handoff.mjs";
import {SecondClinicianStep} from "./TriagePriorityPanel";
import {ConsultationAssignStep} from "./ConsultationAssignStep";
import {AcuityPolicyGovernance} from "./AcuityPolicyGovernance";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import styles from "./TriageAssessmentWorkspace.module.css";

/**
 * M03-S03 triage assessment for the nurse: pick a case from the care-scope facility queue, start the assessment,
 * record the presenting complaint and vital signs, then sign. Uses only existing triage commands
 * (ASSESSMENT_BEGIN, ASSESSMENT_NARRATIVE, OBSERVATION_RECORD, ASSESSMENT_ATTEST). Priority is set by a second
 * clinician (maker-checker) and is never offered here.
 */
type Locale="en"|"fr";
type Row={patientId:string;caseId:string;stage:string;revision:number;arrivedAt:string;paused:boolean;safetyHold:boolean;manualEscalation:boolean};
type VitalKey=typeof VITAL_FIELDS[number]["key"];
type Form={complaint:string;redFlags:string;takenAt:string;oxygen:string;avpu:string}&Record<VitalKey,string>;
const blank=():Form=>({complaint:"",redFlags:"",takenAt:"",oxygen:"",avpu:"",systolic:"",diastolic:"",heartRate:"",respRate:"",spo2:"",temperature:"",gcs:"",pain:"",glucose:"",weight:"",height:"",oxygenFlow:""});
const SCREEN="M03-S03";

const parseNum=(v:string)=>{
 const clean=v.trim().replace(",",".");
 if(!clean)return null;
 const n=Number(clean);
 return Number.isFinite(n)?n:null;
};

export const ASSESSMENT_TEXT={
 en:{title:"Triage assessment",lead:"Choose a patient from your triage queue, start the assessment, record the complaint and vital signs, then sign.",language:"Language",
  queue:"Your triage queue",pick:"Patient",pickNone:"Select a patient",arrived:"Arrived",retry:"Try again",
  loading:"Loading the triage queue…",empty:"No patient is waiting for triage.",signin:"Your session has ended. Sign in again.",denied:"You do not have access to the triage queue.",failed:"The triage queue could not be loaded. This does not mean nobody is waiting.",stale:"The queue could not be updated just now. The list below may be out of date.",
  hold:"Safety hold",paused:"Queue paused",escalated:"Escalated",
  stageCalled:"The patient has been called. Start the assessment to record findings.",begin:"Start assessment",
  stageOther:"This patient is not at the assessment step. Assessment opens once the patient is called from the queue.",
  stageSigned:"The assessment is signed. A second clinician now sets the priority.",
  complaintHeading:"Presenting complaint",complaint:"Presenting complaint and symptoms",complaintHint:"In the patient's words where possible. Up to 2000 characters.",
  vitalsHeading:"Vital signs",vitalsHint:"Fill in the measurements you took. Leave a field empty if it was not measured.",
  takenAt:"Time taken",takenAtHint:"Leave empty to use the current time.",
  systolic:"Blood pressure, systolic",diastolic:"Blood pressure, diastolic",heartRate:"Heart rate",respRate:"Respiratory rate",spo2:"Oxygen saturation (SpO2)",
  oxygen:"Breathing",oxygenNone:"Select",roomAir:"On room air",onOxygen:"On oxygen",
  temperature:"Temperature",gcs:"Glasgow Coma Scale (GCS)",avpu:"Consciousness (AVPU)",avpuNone:"Not assessed",avpuA:"A: Alert",avpuV:"V: Responds to voice",avpuP:"P: Responds to pain",avpuU:"U: Unresponsive",
  pain:"Pain score (0 none, 10 worst)",glucose:"Blood glucose",weight:"Weight",height:"Height",oxygenFlow:"Oxygen flow rate",range:"Accepted range",
  redFlags:"Red flags observed",redFlagsHint:"Danger signs you saw or were told about. Up to 500 characters. Saving again replaces the earlier complaint and red flags.",redFlagsPrefix:"Red flags: ",
  groupCirculation:"Circulation and breathing",groupNeuro:"Temperature, consciousness and pain",groupBody:"Glucose and body measurements",bmi:"Body mass index (calculated, not saved)",bmiNone:"Enter weight and height",
  newsHeading:"NEWS2 early-warning score, shown as a guide only. A second clinician sets the priority.",newsExtreme:"Single parameter score ≥ 3",newsBands:{low:"Low risk",["low-medium"]:"Low-medium risk",medium:"Medium risk",high:"High risk"} as Record<string,string>,
  handoffLabel:"Next steps for this patient",toHandover:"Handover",toChart:"Consultation chart",toBeds:"Bed board",stageUnknown:"In triage",
  errFlow:"A flow rate applies only when the patient is on oxygen.",errArrival:"The time is before the patient arrived.",errComplaint:"Enter the presenting complaint with the red flags (2000 characters in total at most).",
  errRange:"Outside the accepted range. Check the value.",errNumber:"Enter a number.",errInteger:"Enter a whole number.",errPair:"Enter both systolic and diastolic, with diastolic lower than systolic.",
  errOxygen:"Say whether the patient is on room air or on oxygen.",errTime:"Enter a valid time that is not in the future.",errEmpty:"Enter the complaint or at least one vital sign.",
  save:"Save complaint and vital signs",saving:"Saving…",saved:"Saved to the patient's triage record.",
  signHeading:"Sign the assessment",signHint:"Signing confirms the documented complaint and vital signs. After signing, entries can only be added as an addendum.",sign:"Sign assessment",signing:"Signing…",signed:"Assessment signed.",signConfirm:"Sign the triage assessment for {name}? After signing, entries can only be added as an addendum.",
  checker:"Priority is set by a second clinician. The nurse who signs this assessment cannot also set the priority.",
  e401:"Your session has ended. Sign in again.",e404:"Your role cannot perform this step, or the patient is no longer in your care area.",e409:"The patient's record is not at a step that allows this. The queue has been updated.",
  e412:"Someone else updated this record. The queue has been updated; review before retrying.",e422:"The values were refused. Check them and try again.",e503:"The service is unavailable. Your entries are kept; try again.",
  partial:"Some entries were saved before the error. Review the updated queue before retrying.",
  signSend:"Sign and send to the doctor",signSendHeading:"Sign and send to the doctor",signSendConfirm:"Sign the triage assessment for {name} and send to {point}? After signing, entries can only be added as an addendum.",
  point:"Consultation point",pointNone:"Select",doctors:"Doctors",thePoint:"the consultation point",
  sendHint:"The patient joins the doctor's queue at this point. If payment is still due, they join once it is confirmed; an emergency joins at once.",
  needPoint:"Choose the consultation point to send the patient to.",pointClosed:"That consultation point is closed. Choose another.",
  noPoint:"No consultation point is open, so the patient cannot be sent yet. You can still sign the assessment.",pointsFailed:"The consultation points could not be loaded. You can sign now and send the patient afterwards.",
  saveFirst:"Save the complaint and vital signs before signing.",
  lost:"The answer did not arrive. Your entries are kept: press the button again, and nothing is recorded twice.",
  lostSign:"The answer did not arrive, so it is not known yet whether the assessment for {patient} was signed. Try again: it is never signed or sent twice.",
  staleGone:"This patient is no longer in your triage queue: someone else has signed or moved the record. Nothing was recorded from this screen.",
  staleStage:"Someone else changed this record: it is now at the step “{stage}”. Your last entry was not recorded. Check the record, then continue.",
  staleEdited:"Someone else added to this record while you were working. Your last entry was not recorded. Check it, then save or sign again.",
  outHeading:"Assessment signed",outQueued:"Signed. {patient} is now waiting for {point}.",outHeldPayment:"Signed. {patient} will appear in {point}'s queue when payment is confirmed.",
  outHeldVitals:"Signed. {patient} will appear in {point}'s queue once the triage record has been checked. Nothing more is needed from you.",
  outHeldTriage:"Signed. {patient} will appear in {point}'s queue once the triage record has been read. Nothing more is needed from you.",
  outNone:"Signed. Not sent to a doctor yet.",outUnknown:"Signed.",outElsewhere:"Signed. {patient} already has a ticket at {point} and stays there.",
  whereChecking:"Checking where the patient is…",whereSent:"{patient} is waiting for {point}.",whereDoctor:"{patient} is with the doctor at {point}.",whereNot:"{patient} is not in a doctor's queue yet.",
  sendToDoctor:"Send to the doctor",backToQueue:"Back to the triage queue",
  stages:{ARRIVED:"Arrived",WAITING:"Waiting",CALLED:"Called",ASSESSING:"Being assessed",ASSESSED:"Assessment signed",PRIORITIZED:"Priority set",ASSIGNED:"Assigned",HANDED_OVER:"Handed over",CLOSED:"Closed"} as Record<string,string>},
 fr:{title:"Évaluation de triage",lead:"Choisissez un patient dans votre file de triage, commencez l'évaluation, saisissez le motif et les signes vitaux, puis signez.",language:"Langue",
  queue:"Votre file de triage",pick:"Patient",pickNone:"Sélectionner un patient",arrived:"Arrivé",retry:"Réessayer",
  loading:"Chargement de la file de triage…",empty:"Aucun patient n'attend le triage.",signin:"Votre session a expiré. Reconnectez-vous.",denied:"Vous n'avez pas accès à la file de triage.",failed:"La file de triage n'a pas pu être chargée. Cela ne signifie pas que personne n'attend.",stale:"La file n'a pas pu être mise à jour à l'instant. La liste ci-dessous peut être périmée.",
  hold:"Blocage de sécurité",paused:"File suspendue",escalated:"Escaladé",
  stageCalled:"Le patient a été appelé. Commencez l'évaluation pour saisir les constats.",begin:"Commencer l'évaluation",
  stageOther:"Ce patient n'est pas à l'étape d'évaluation. L'évaluation s'ouvre dès que le patient est appelé depuis la file.",
  stageSigned:"L'évaluation est signée. Un second clinicien définit maintenant la priorité.",
  complaintHeading:"Motif de consultation",complaint:"Motif de consultation et symptômes",complaintHint:"Avec les mots du patient si possible. 2000 caractères maximum.",
  vitalsHeading:"Signes vitaux",vitalsHint:"Saisissez les mesures effectuées. Laissez vide ce qui n'a pas été mesuré.",
  takenAt:"Heure de la mesure",takenAtHint:"Laisser vide pour utiliser l'heure actuelle.",
  systolic:"Pression artérielle systolique",diastolic:"Pression artérielle diastolique",heartRate:"Fréquence cardiaque",respRate:"Fréquence respiratoire",spo2:"Saturation en oxygène (SpO2)",
  oxygen:"Respiration",oxygenNone:"Sélectionner",roomAir:"À l'air ambiant",onOxygen:"Sous oxygène",
  temperature:"Température",gcs:"Score de Glasgow (GCS)",avpu:"Conscience (AVPU)",avpuNone:"Non évaluée",avpuA:"A : Alerte",avpuV:"V : Réagit à la voix",avpuP:"P : Réagit à la douleur",avpuU:"U : Aréactif",
  pain:"Score de douleur (0 aucune, 10 maximale)",glucose:"Glycémie",weight:"Poids",height:"Taille",oxygenFlow:"Débit d'oxygène",range:"Plage acceptée",
  redFlags:"Signes d'alarme observés",redFlagsHint:"Signes de danger observés ou rapportés. 500 caractères maximum. Un nouvel enregistrement remplace le motif et les signes d'alarme précédents.",redFlagsPrefix:"Signes d'alarme : ",
  groupCirculation:"Circulation et respiration",groupNeuro:"Température, conscience et douleur",groupBody:"Glycémie et mesures corporelles",bmi:"Indice de masse corporelle (calculé, non enregistré)",bmiNone:"Saisissez le poids et la taille",
  newsHeading:"Score d'alerte précoce NEWS2, affiché à titre indicatif. Un second clinicien définit la priorité.",newsExtreme:"Paramètre isolé ≥ 3",newsBands:{low:"Risque faible",["low-medium"]:"Risque faible-modéré",medium:"Risque modéré",high:"Risque élevé"} as Record<string,string>,
  handoffLabel:"Étapes suivantes pour ce patient",toHandover:"Transmission",toChart:"Dossier consultation",toBeds:"Tableau des lits",stageUnknown:"Au triage",
  errFlow:"Un débit ne s'applique que si le patient est sous oxygène.",errArrival:"L'heure précède l'arrivée du patient.",errComplaint:"Saisissez le motif de consultation avec les signes d'alarme (2000 caractères au total au maximum).",
  errRange:"Hors de la plage acceptée. Vérifiez la valeur.",errNumber:"Saisissez un nombre.",errInteger:"Saisissez un nombre entier.",errPair:"Saisissez la systolique et la diastolique, la diastolique étant inférieure.",
  errOxygen:"Indiquez si le patient est à l'air ambiant ou sous oxygène.",errTime:"Saisissez une heure valide qui n'est pas dans le futur.",errEmpty:"Saisissez le motif ou au moins un signe vital.",
  save:"Enregistrer le motif et les signes vitaux",saving:"Enregistrement…",saved:"Enregistré dans le dossier de triage du patient.",
  signHeading:"Signer l'évaluation",signHint:"La signature confirme le motif et les signes vitaux saisis. Après signature, seul un addendum est possible.",sign:"Signer l'évaluation",signing:"Signature…",signed:"Évaluation signée.",signConfirm:"Signer l'évaluation de triage de {name} ? Après signature, seul un addendum est possible.",
  checker:"La priorité est définie par un second clinicien. L'infirmier ou l'infirmière qui signe cette évaluation ne peut pas aussi définir la priorité.",
  e401:"Votre session a expiré. Reconnectez-vous.",e404:"Votre rôle ne permet pas cette étape, ou le patient n'est plus dans votre secteur de soins.",e409:"Le dossier du patient n'est pas à une étape qui permet cette action. La file a été mise à jour.",
  e412:"Quelqu'un d'autre a modifié ce dossier. La file a été mise à jour ; vérifiez avant de réessayer.",e422:"Les valeurs ont été refusées. Vérifiez-les et réessayez.",e503:"Le service est indisponible. Vos saisies sont conservées ; réessayez.",
  partial:"Certaines saisies ont été enregistrées avant l'erreur. Vérifiez la file mise à jour avant de réessayer.",
  signSend:"Signer et envoyer au médecin",signSendHeading:"Signer et envoyer au médecin",signSendConfirm:"Signer l'évaluation de triage de {name} et l'envoyer à {point} ? Après signature, seul un addendum est possible.",
  point:"Point de consultation",pointNone:"Sélectionner",doctors:"Médecins",thePoint:"le point de consultation",
  sendHint:"Le patient rejoint la file du médecin de ce point. Si un paiement est encore dû, il la rejoint dès sa confirmation ; une urgence la rejoint aussitôt.",
  needPoint:"Choisissez le point de consultation où envoyer le patient.",pointClosed:"Ce point de consultation est fermé. Choisissez-en un autre.",
  noPoint:"Aucun point de consultation n'est ouvert : le patient ne peut pas encore être envoyé. Vous pouvez tout de même signer l'évaluation.",pointsFailed:"Les points de consultation n'ont pas pu être chargés. Vous pouvez signer maintenant et envoyer le patient ensuite.",
  saveFirst:"Enregistrez le motif et les signes vitaux avant de signer.",
  lost:"La réponse n'est pas arrivée. Vos saisies sont conservées : appuyez de nouveau sur le bouton, rien n'est enregistré deux fois.",
  lostSign:"La réponse n'est pas arrivée : on ne sait pas encore si l'évaluation de {patient} a été signée. Réessayez : elle n'est jamais signée ni envoyée deux fois.",
  staleGone:"Ce patient n'est plus dans votre file de triage : quelqu'un d'autre a signé ou déplacé le dossier. Rien n'a été enregistré depuis cet écran.",
  staleStage:"Quelqu'un d'autre a modifié ce dossier : il est maintenant à l'étape « {stage} ». Votre dernière saisie n'a pas été enregistrée. Vérifiez le dossier, puis continuez.",
  staleEdited:"Quelqu'un d'autre a complété ce dossier pendant votre saisie. Votre dernière saisie n'a pas été enregistrée. Vérifiez, puis enregistrez ou signez de nouveau.",
  outHeading:"Évaluation signée",outQueued:"Signé. {patient} est maintenant en attente pour {point}.",outHeldPayment:"Signé. {patient} apparaîtra dans la file de {point} dès que le paiement sera confirmé.",
  outHeldVitals:"Signé. {patient} apparaîtra dans la file de {point} dès que le dossier de triage aura été vérifié. Vous n'avez rien d'autre à faire.",
  outHeldTriage:"Signé. {patient} apparaîtra dans la file de {point} dès que le dossier de triage aura été lu. Vous n'avez rien d'autre à faire.",
  outNone:"Signé. Pas encore envoyé à un médecin.",outUnknown:"Signé.",outElsewhere:"Signé. {patient} a déjà un ticket à {point} et y reste.",
  whereChecking:"Vérification de l'emplacement du patient…",whereSent:"{patient} est en attente pour {point}.",whereDoctor:"{patient} est avec le médecin à {point}.",whereNot:"{patient} n'est pas encore dans la file d'un médecin.",
  sendToDoctor:"Envoyer au médecin",backToQueue:"Retour à la file de triage",
  stages:{ARRIVED:"Arrivé",WAITING:"En attente",CALLED:"Appelé",ASSESSING:"Évaluation en cours",ASSESSED:"Évaluation signée",PRIORITIZED:"Priorité définie",ASSIGNED:"Attribué",HANDED_OVER:"Transféré",CLOSED:"Clôturé"} as Record<string,string>}
} as const;

type T=typeof ASSESSMENT_TEXT.en|typeof ASSESSMENT_TEXT.fr;
const errText=(t:T,code?:string)=>!code?null:code==="range"?t.errRange:code==="integer"?t.errInteger:code==="pair"?t.errPair:code==="oxygen"?t.errOxygen:code==="time"?t.errTime:code==="flow"?t.errFlow:code==="arrival"?t.errArrival:code==="complaint"?t.errComplaint:code==="empty"?t.errEmpty:t.errNumber;
const outcomeText=(t:T,kind:HandoffKind)=>kind==="queued"?t.outQueued:kind==="heldPayment"?t.outHeldPayment:kind==="heldVitals"?t.outHeldVitals:kind==="heldTriage"?t.outHeldTriage:kind==="none"?t.outNone:t.outUnknown;
const fmt=(n:number,lang:Locale)=>lang==="fr"?String(n).replace(".",","):String(n);
const OPEN=["ARRIVED","WAITING","CALLED","ASSESSING","ASSESSED"];
type Point={pointId:string;nameEn:string;nameFr:string;active:boolean;staff?:{role:string;displayName:string}[]};
type Entry={triageCaseId?:string|null;pointId:string;pointNameEn:string;pointNameFr:string;state:string};
type Step=TriageStep<(keyof Form)[]>;
type Target={patientId:string;caseId:string;revision:number;stage:string};
/** One signing press, kept whole so that "Try again" can repeat it after the patient has left the list. */
type SignTarget=Target&{name:string;pointId:string|null};
/** `elsewhere`: the patient already had a ticket at another point than the one asked for, and stays there. */
type Outcome={patientId:string;caseId:string;name:string;kind:HandoffKind;pointId:string|null;elsewhere:boolean};
const READ={credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}} as const;
const CONSULTATION="/api/clinical/triage/consultation";
/** Longer than the web service waits for clinical-core, so its own answer normally arrives first. */
const REPLY_WAIT_MS=20_000;

export function TriageAssessmentWorkspace(){
 const [lang,setLang]=useShellLanguage();const locale=(lang==="fr"?"fr":"en") as Locale;const t=ASSESSMENT_TEXT[locale];
 useFacilityProfile();
 const [rows,setRows]=useState<Row[]|null>(null),[queueState,setQueueState]=useState<""|"login"|"denied"|"error">(""),[stale,setStale]=useState(false);
 /** Whether this session may send a patient to a consultation point, as the triage queue read says. clinical-core decides on every request. */
 const [canSend,setCanSend]=useState(false);
 const [points,setPoints]=useState<Point[]>([]),[pointsState,setPointsState]=useState<"idle"|"ready"|"failed">("idle");
 const [arrivals,setArrivals]=useState<unknown[]>([]);
 /** The point the nurse chose for one case. Until she chooses, the point of the arrival ticket or the only open point is offered. */
 const [chosen,setChosen]=useState<{caseId:string;pointId:string}|null>(null),[pointMissing,setPointMissing]=useState(false);
 const [outcome,setOutcome]=useState<Outcome|null>(null),[where,setWhere]=useState<SignedPlacement|"checking"|null>(null);
 const [lostSign,setLostSign]=useState<SignTarget|null>(null);
 const [sendCase,setSendCase]=useState<{caseId:string;token:number}|null>(null);
 const outcomeRef=useRef<HTMLDivElement>(null),pointRef=useRef<HTMLSelectElement>(null);
 /** Unanswered commands, kept exactly as sent: a retry after a lost reply repeats the same request (same command id, same revision). */
 const [ledger]=useState(()=>commandLedger(()=>uuidV4()));
 /** Once the queue has been read, a failed refresh keeps the rows and the selected patient on screen and says the list may be out of date. */
 const loaded=useRef(false);
 const {ask,dialog}=useConfirmDialog(locale);
 const [caseId,setCaseId]=useState("");
 const [form,setForm]=useState<Form>(blank);
 const [errors,setErrors]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState<""|"begin"|"save"|"sign">("");
 const [notice,setNotice]=useState<{kind:"ok"|"error";text:string}|null>(null);
 const noticeRef=useRef<HTMLDivElement>(null);
 /** An unchanged measurement keeps its id and time across retries, so a retry replays instead of recording it twice. */
 const measured=useRef(new Map<string,Record<string,string>>());
 const [signedCount,setSignedCount]=useState(0);

 const loadQueue=useCallback(async()=>{
  const fail=(state:"login"|"denied"|"error")=>{if(loaded.current)setStale(true);else{setRows([]);setQueueState(state);}return null;};
  try{
   const r=await fetch("/api/clinical/triage/facility-queue?view=FACILITY_QUEUE",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(r.status!==200)return fail(r.status===401?"login":r.status===403||r.status===404?"denied":"error");
   const v=await r.json() as {items?:Row[];canSendToConsultation?:unknown};
   if(!Array.isArray(v.items))return fail("error");
   const open=v.items.filter(x=>OPEN.includes(x.stage));
   loaded.current=true;setRows(open);setQueueState("");setStale(false);setCanSend(v.canSendToConsultation===true);return open;
  }catch{return fail("error");}
 },[]);
 const loadPoints=useCallback(async()=>{
  try{
   const r=await fetch(CONSULTATION+"/points",READ);
   const v=r.status===200?await r.json() as {points?:Point[]}:null;
   if(!v||!Array.isArray(v.points)){setPointsState("failed");return;}
   setPoints(v.points.filter(p=>p&&p.active===true&&typeof p.pointId==="string"));setPointsState("ready");
  }catch{setPointsState("failed");}
 },[]);
 /** The patient's arrival ticket only preselects the point; when it cannot be read the nurse chooses. */
 const loadArrivals=useCallback(async()=>{
  try{
   const r=await fetch("/api/clinical/triage/arrivals",READ);
   const v=r.status===200?await r.json() as {arrivals?:unknown}:null;
   if(v&&Array.isArray(v.arrivals))setArrivals(v.arrivals);
  }catch{/* no preselection */}
 },[]);
 useEffect(()=>{if(canSend)void loadPoints();},[canSend,loadPoints]);
 useEffect(()=>{void (async()=>{
  // The patient (and triage case) handed over by the queue, intake or home, read once before the queue loads; older ?patient=&case= links are honoured and removed.
  const legacy=typeof window==="undefined"?null:readDeepLink(window.location.search);
  const handed=takeActivePatient(legacy?{patient:legacy.patientId,triageCase:legacy.caseId}:null);
  const open=await loadQueue();
  if(!open||!handed)return;
  const matched=(handed.triageCase?open.find(r=>r.caseId===handed.triageCase&&r.patientId.toLowerCase()===handed.patient):undefined)
   ??open.find(r=>r.patientId.toLowerCase()===handed.patient);
  if(matched)setCaseId(matched.caseId);
  // A case that is no longer open for assessment was handed over to be sent: the form below takes it once its list holds the case.
  else if(handed.triageCase)setSendCase({caseId:handed.triageCase,token:Date.now()});
 })();},[loadQueue]);

 useAutoRefresh(loadQueue,!busy);
 const row=rows?.find(r=>r.caseId===caseId)??null;
 const patientId=row?.patientId;
 useEffect(()=>{if(canSend&&patientId)void loadArrivals();},[canSend,patientId,loadArrivals]);
 const pointName=(id:string|null)=>{const p=points.find(x=>x.pointId===id);return p?(locale==="fr"?p.nameFr:p.nameEn):t.thePoint;};
 /** Sign and send is offered when the session may send and a point is open. Otherwise the nurse signs only, as before. */
 const sendMode=canSend&&points.length>0;
 const pointId=!sendMode||!row?"":chosen&&chosen.caseId===row.caseId&&points.some(p=>p.pointId===chosen.pointId)?chosen.pointId:defaultPoint(points,arrivalPoint(arrivals,row.patientId));
 const allergy=usePatientAllergyStatus(row?.patientId,locale);
 const set=(k:keyof Form)=>(e:{target:{value:string}})=>setForm(f=>({...f,[k]:e.target.value}));
 const say=(kind:"ok"|"error",text:string)=>{setNotice({kind,text});requestAnimationFrame(()=>noticeRef.current?.focus());};

 const newsPreview=useMemo(()=>{
  const respiratoryRate=parseNum(form.respRate);
  const spo2=parseNum(form.spo2);
  const systolicBp=parseNum(form.systolic);
  const heartRate=parseNum(form.heartRate);
  const temperatureC=parseNum(form.temperature);
  const onSupplementalOxygen=form.oxygen==="SUPPLEMENTAL_OXYGEN";
  const avpu=form.avpu?(form.avpu as AvpuLevel):undefined;
  const hasAny=respiratoryRate!==null||spo2!==null||systolicBp!==null||heartRate!==null||temperatureC!==null||onSupplementalOxygen||Boolean(avpu);
  if(!hasAny)return null;
  return calculateNews2({respiratoryRate,spo2,onSupplementalOxygen,systolicBp,heartRate,temperatureC,avpu});
 },[form.respRate,form.spo2,form.oxygen,form.systolic,form.heartRate,form.temperature,form.avpu]);

 const dirty=Object.values(form).some(v=>v!=="");
 const post=(target:Target)=>(text:string)=>fetch("/api/clinical/triage/commands/"+encodeURIComponent(target.patientId)+"/"+encodeURIComponent(target.caseId),{method:"POST",
  headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",body:text,signal:AbortSignal.timeout(REPLY_WAIT_MS)});
 /**
  * Sends steps in order, each fenced on the revision the previous one returned, then reads the queue again. A step whose reply was lost
  * is kept exactly as sent (same command id, same revision) and repeated unchanged by the next press; nothing rebuilds a sent request.
  */
 async function run(target:Target,steps:Step[]){
  const result=await sendTriageSteps<(keyof Form)[]>({ledger,caseId:target.caseId,revision:target.revision,screen:SCREEN,steps,post:post(target),
   // Clear what is already on the record, so saving again after a later failure does not duplicate it.
   onStepDone:s=>{const done=s.tag;if(done?.length)setForm(f=>({...f,...Object.fromEntries(done.map(k=>[k,""]))}));}});
  return {result,fresh:await loadQueue()};
 }
 /** Says why a step was not recorded. A record changed by someone else has been read again and what changed is named; it is never resent silently. */
 function explain(result:Exclude<StepsResult<(keyof Form)[]>,{kind:"done"}>,target:Target,fresh:Row[]|null,withPoint=false){
  const before=result.sent?t.partial+" ":"";
  if(result.kind==="unreachable"){say("error",before+t.lost);return;}
  if(result.kind==="stale"){
   if(!fresh){say("error",before+t.e412);return;}
   const after=fresh.find(r=>r.caseId===target.caseId)??null,change=staleChange(target,after);
   say("error",before+(change==="gone"||!after?t.staleGone:change==="stage"?fill(t.staleStage,{stage:t.stages[after.stage]??t.stageUnknown}):t.staleEdited));return;
  }
  const key=signRefusal(result.status,withPoint);
  // A closed point leaves the list once it is read again; the nurse chooses another.
  if(key==="pointClosed"){setChosen(null);void loadPoints();}
  say("error",before+t[key]);
 }
 async function begin(){if(busy||!row)return;setBusy("begin");setNotice(null);try{const {result,fresh}=await run(row,[{action:"ASSESSMENT_BEGIN"}]);if(result.kind!=="done")explain(result,row,fresh);}finally{setBusy("");}}
 async function save(e:React.FormEvent){
  e.preventDefault();if(busy||!row)return;setNotice(null);
  const built=buildObservations(form,new Date(),()=>uuidV4(),row?.arrivedAt) as {errors:Record<string,string>;observations:Record<string,string>[]};
  const complaint=form.complaint.trim(),flags=form.redFlags.trim();
  const narrative=flags?complaint+"\n"+t.redFlagsPrefix+flags:complaint;
  const errs={...built.errors};
  if(errs.form==="empty"&&complaint)delete errs.form;
  if(flags&&(!complaint||narrative.length>2000))errs.complaint="complaint";
  setErrors(errs);
  if(Object.keys(errs).length){say("error",errs.form?t.errEmpty:t.e422);return;}
  setBusy("save");
  try{
   const stable=built.observations.map(o=>{const key=[row?.caseId,o.code,o.value,form.takenAt].join("|");const kept=measured.current.get(key)??o;measured.current.set(key,kept);return kept;});
   const fieldsOf=(code:string):(keyof Form)[]=>code==="AVPU"?["avpu"]:code.startsWith("SPO2")?["spo2"]:VITAL_FIELDS.filter(f=>f.code===code).map(f=>f.key as keyof Form);
   const steps:Step[]=[...(narrative?[{action:"ASSESSMENT_NARRATIVE",extra:{text:narrative},tag:["complaint","redFlags"] as (keyof Form)[]}]:[]),...stable.map(o=>({action:"OBSERVATION_RECORD",extra:{observation:o},tag:fieldsOf(o.code)}))];
   const {result,fresh}=await run(row,steps);
   if(result.kind==="done"){measured.current.clear();setForm(blank());setErrors({});say("ok",t.saved);}else explain(result,row,fresh);
  }finally{setBusy("");}
 }
 async function sign(){
  if(busy||!row)return;
  // Signing does not save: entries still in the form would be left out of the signed record.
  if(dirty){say("error",t.saveFirst);return;}
  if(sendMode&&!pointId){setPointMissing(true);requestAnimationFrame(()=>pointRef.current?.focus());return;}
  // The confirmation identifies the patient by name and age; the sentences after signing use the name alone.
  const label=patientLabel(who[row.patientId],locale),to=sendMode?pointId:null;
  if(!await ask({title:to?t.signSend:t.sign,message:fill(to?t.signSendConfirm:t.signConfirm,{name:label,point:pointName(to)}),confirmLabel:to?t.signSend:t.sign,tone:"primary"}))return;
  await attest({patientId:row.patientId,caseId:row.caseId,revision:row.revision,stage:row.stage,name:who[row.patientId]?.name??label,pointId:to});
 }
 /** Signs, and sends when a point is named. "Try again" after a lost reply calls it with the same target, which repeats the same request. */
 async function attest(target:SignTarget){
  if(busy)return;
  setBusy("sign");setNotice(null);setLostSign(null);
  try{
   const {result,fresh}=await run(target,[{action:"ASSESSMENT_ATTEST",...(target.pointId?{extra:{reference:target.pointId}}:{})}]);
   if(result.kind==="unreachable"){setLostSign(target);return;}
   if(result.kind!=="done"){explain(result,target,fresh,!!target.pointId);return;}
   const handoff=readHandoff(result.receipts[0]);
   // The service names the point of the patient's live ticket, which is not always the one asked for (the patient may already be with a doctor elsewhere).
   const elsewhere=handoff.kind==="queued"&&!!target.pointId&&handoff.pointId!==target.pointId;
   setOutcome({patientId:target.patientId,caseId:target.caseId,name:target.name,kind:handoff.kind,pointId:handoff.pointId,elsewhere});
   setWhere(null);setCaseId(c=>c===target.caseId?"":c);setPointMissing(false);setSendCase(null);setSignedCount(n=>n+1);
   requestAnimationFrame(()=>outcomeRef.current?.focus());
   // No handoff in the answer: the assessment is signed, and only the doctors' queues say where the patient is. Nothing is claimed before they are read.
   // The same read says whether a patient kept at another point is waiting there or already with the doctor.
   if((handoff.kind==="unknown"||elsewhere)&&points.length)void locate(target.caseId);
  }finally{setBusy("");}
 }
 async function locate(signedCase:string){
  setWhere("checking");
  const entries:Entry[]=[];let unread=false;
  await Promise.all(points.map(async p=>{
   try{
    const r=await fetch(CONSULTATION+"/queue?pointId="+p.pointId,READ);
    const v=r.status===200?await r.json() as {entries?:Entry[]}:null;
    if(v&&Array.isArray(v.entries))entries.push(...v.entries);else unread=true;
   }catch{unread=true;}
  }));
  const found=signedPlacement(signedCase,entries);
  // "Not in a queue" is said only when every queue was read.
  setWhere(found.kind==="notSent"&&unread?null:found);
 }
 function choosePatient(next:string){
  // A signing press still waiting for its answer keeps its request until "Try again" settles it.
  if(caseId&&lostSign?.caseId!==caseId)ledger.forget(caseId);
  setCaseId(next);setForm(blank());setErrors({});setNotice(null);setOutcome(null);setWhere(null);setPointMissing(false);setSendCase(null);
 }

 const who=usePatientIdentities((rows??[]).map(r=>r.patientId));
 const label=(r:Row)=>patientLabel(who[r.patientId],locale)+" · "+(t.stages[r.stage]??t.stageUnknown)+" · "+t.arrived+" "+showTime(r.arrivedAt)+(r.safetyHold?" · "+t.hold:"")+(r.manualEscalation?" · "+t.escalated:"");
 const vital=(key:VitalKey)=>{const f=VITAL_FIELDS.find(x=>x.key===key)!;const id="m03-s03-"+key;const err=errText(t,errors[key]);
  return <div className={styles.field} key={key}>
   <label htmlFor={id}>{(t as unknown as Record<string,string>)[key]}</label>
   <div className={styles.measure}><input id={id} inputMode="decimal" autoComplete="off" value={form[key]} onChange={set(key)} aria-invalid={err?true:undefined} aria-describedby={id+"-hint"+(err?" "+id+"-err":"")}/>
    <span className={styles.unit} aria-hidden="true">{f.unit}</span></div>
   <span id={id+"-hint"} className={styles.hint}>{t.range}: {fmt(f.min,locale)}–{fmt(f.max,locale)} {f.unit}</span>
   {err&&<span id={id+"-err"} className={styles.error}>{err}</span>}
  </div>;};
 const bmi=bodyMassIndex(form.weight,form.height);
 const calm=(Icon:typeof Info,text:string,role:"status"|"alert"="status")=><p className={styles.calm} role={role}><Icon aria-hidden="true"/>{text}</p>;
 const handoffClick=(patientId:string)=>(e:MouseEvent<HTMLAnchorElement>)=>{if(isEncounterNavigation(e))setPatientHandoff(patientId);};
 const caseQs=(r:Row)=>new URLSearchParams({patient:r.patientId,case:r.caseId}).toString();
 const retry=<button type="button" className={styles.secondary} onClick={()=>void loadQueue()}><RefreshCw aria-hidden="true"/>{t.retry}</button>;
 const doctors=points.find(p=>p.pointId===pointId)?.staff?.filter(x=>x.role==="DOCTOR").map(x=>x.displayName)??[];
 /** The patient still has to be sent: the answer said nobody was queued, or the queues were read and do not hold the patient. */
 const notSent=canSend&&!!outcome&&(outcome.kind==="none"||(outcome.kind==="unknown"&&where!==null&&where!=="checking"&&where.kind==="notSent"));

 return <section className={styles.root} lang={locale} aria-label={t.title} data-m03-assessment="M03-S03">
  <OutsideShell><label className={styles.lang}>{t.language}<select value={locale} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell>

  <header className={styles.pageHead}><h1 className="page-title">{t.title}</h1><p className={styles.lead}>{t.lead}</p></header>

  <div className={styles.card} id="m03-s03-queue">
   <h2><Users aria-hidden="true"/>{t.queue}</h2>
   {stale&&<StateMessage kind="unavailable" message={t.stale} action={retry}/>}
   {rows===null?<StateMessage kind="loading" message={t.loading}/>:
    queueState?<StateMessage kind={queueState} message={queueState==="login"?t.signin:queueState==="denied"?t.denied:t.failed} action={queueState==="error"?retry:undefined}/>:
    rows.length===0?<StateMessage kind="empty" message={t.empty}/>:
    <div className={styles.field}><label htmlFor="m03-s03-case">{t.pick}</label>
     <select id="m03-s03-case" value={caseId} onChange={e=>choosePatient(e.target.value)}>
      <option value="">{t.pickNone}</option>{rows.map(r=><option key={r.caseId} value={r.caseId}>{label(r)}</option>)}</select></div>}
  </div>

  <div aria-live="polite" ref={noticeRef} tabIndex={-1}>{notice&&<p role={notice.kind==="error"?"alert":"status"} className={notice.kind==="error"?styles.alert:styles.ok}>{notice.kind==="error"?<CircleAlert aria-hidden="true"/>:<CircleCheck aria-hidden="true"/>}{notice.text}</p>}</div>

  {lostSign&&<div className={styles.card} data-m03-lost-sign="">
   <p className={styles.alert} role="alert"><CircleAlert aria-hidden="true"/>{fill(t.lostSign,{patient:lostSign.name})}</p>
   <div className={styles.actions}><button type="button" className={styles.primary} disabled={!!busy} aria-busy={busy==="sign"||undefined} onClick={()=>void attest(lostSign)}><RefreshCw aria-hidden="true"/>{busy==="sign"?t.signing:t.retry}</button></div>
  </div>}

  {outcome&&<div className={styles.card} ref={outcomeRef} tabIndex={-1} data-m03-outcome={outcome.kind} aria-labelledby="m03-s03-outcome">
   <h2 id="m03-s03-outcome"><CircleCheck aria-hidden="true"/>{t.outHeading}</h2>
   <p className={styles.ok} role="status"><CircleCheck aria-hidden="true"/>{fill(outcome.elsewhere?t.outElsewhere:outcomeText(t,outcome.kind),{patient:outcome.name,point:pointName(outcome.pointId)})}</p>
   {where==="checking"&&calm(Info,t.whereChecking)}
   {where&&where!=="checking"&&!(outcome.elsewhere&&where.kind==="notSent")&&calm(Info,fill(where.kind==="sent"?t.whereSent:where.kind==="withDoctor"?t.whereDoctor:t.whereNot,{patient:outcome.name,point:where.kind==="notSent"?t.thePoint:(locale==="fr"?where.nameFr:where.nameEn)}))}
   <div className={styles.actions}>
    {notSent&&<button type="button" className={styles.primary} onClick={()=>setSendCase({caseId:outcome.caseId,token:Date.now()})}><Send aria-hidden="true"/>{t.sendToDoctor}</button>}
    <Link className={notSent?styles.secondary:styles.primary} href={screenPath("M03-S01")}><Users aria-hidden="true"/>{t.backToQueue}</Link>
   </div>
  </div>}

  {row&&<>
   <PatientBanner
    name={patientLabel(who[row.patientId],locale)}
    demographics={`${t.arrived} ${showTime(row.arrivedAt)}`}
    allergy={allergy}
    lang={locale}
   />
   <nav className={styles.handoffBar} aria-label={t.handoffLabel}>
    <Link className={styles.handoffLink} href={`${screenPath("M03-S05")}?${caseQs(row)}`} onClick={handoffClick(row.patientId)}><MessagesSquare aria-hidden="true"/>{t.toHandover}</Link>
    <Link className={styles.handoffLink} href={`${screenPath("M05-S01")}?${new URLSearchParams({patientId:row.patientId}).toString()}`} onClick={handoffClick(row.patientId)}><FileText aria-hidden="true"/>{t.toChart}</Link>
    <Link className={styles.handoffLink} href={`${screenPath("M04-S04")}?${new URLSearchParams({patientId:row.patientId}).toString()}`} onClick={handoffClick(row.patientId)}><BedDouble aria-hidden="true"/>{t.toBeds}</Link>
   </nav>
   <div className={styles.badges}><Badge tone="info">{t.stages[row.stage]??t.stageUnknown}</Badge>{row.safetyHold&&<Badge tone="urgent">{t.hold}</Badge>}{row.paused&&<Badge tone="warning">{t.paused}</Badge>}{row.manualEscalation&&<Badge tone="urgent">{t.escalated}</Badge>}</div>
   {row.stage==="CALLED"&&<div className={styles.card}><p className={styles.calm}><Info aria-hidden="true"/>{t.stageCalled}</p>
    <div className={styles.actions}><button type="button" className={styles.primary} disabled={!!busy} onClick={()=>void begin()}><Play aria-hidden="true"/>{busy==="begin"?t.saving:t.begin}</button></div></div>}
   {(row.stage==="ARRIVED"||row.stage==="WAITING")&&calm(Info,t.stageOther)}
   {row.stage==="ASSESSED"&&calm(CircleCheck,t.stageSigned)}
   {row.stage==="ASSESSING"&&<>
    <form className={styles.root} onSubmit={e=>void save(e)} noValidate>
     <div className={styles.card}><h2><ClipboardList aria-hidden="true"/>{t.complaintHeading}</h2>
      <div className={styles.field}><label htmlFor="m03-s03-complaint">{t.complaint}</label>
       <textarea id="m03-s03-complaint" rows={3} maxLength={2000} value={form.complaint} onChange={set("complaint")} aria-describedby="m03-s03-complaint-hint"/>
       <span id="m03-s03-complaint-hint" className={styles.hint}>{t.complaintHint}</span>{errors.complaint&&<span role="alert" className={styles.error}>{errText(t,errors.complaint)}</span>}</div>
      <div className={styles.field}><label htmlFor="m03-s03-redflags">{t.redFlags}</label>
       <textarea id="m03-s03-redflags" rows={2} maxLength={500} value={form.redFlags} onChange={set("redFlags")} aria-describedby="m03-s03-redflags-hint"/>
       <span id="m03-s03-redflags-hint" className={styles.hint}>{t.redFlagsHint}</span></div></div>
     <div className={styles.card}><h2><Activity aria-hidden="true"/>{t.vitalsHeading}</h2><p className={styles.hint}>{t.vitalsHint}</p>
      {newsPreview&&(
       <aside className={styles.newsBox} data-band={newsPreview.band} aria-live="polite">
        <div className={styles.newsTop}>
         <strong>NEWS2: {newsPreview.total} · {t.newsBands[newsPreview.band]??newsPreview.band}</strong>
         {newsPreview.hasExtremeSingleParameter&&<Badge tone="urgent">{t.newsExtreme}</Badge>}
        </div>
        <p className={styles.newsCue}>{newsPreview.clinicalResponse[locale]}</p>
        <p className={styles.hint}>{t.newsHeading}</p>
       </aside>
      )}
      <div className={styles.grid}>
       <div className={styles.field}><label htmlFor="m03-s03-time">{t.takenAt}</label>
        <FacilityDateTimeInput id="m03-s03-time" lang={locale} value={form.takenAt} onChange={v=>setForm(prev=>({...prev,takenAt:v}))}/>
        <span id="m03-s03-time-hint" className={styles.hint}>{t.takenAtHint}</span>{errors.takenAt&&<span id="m03-s03-time-err" className={styles.error}>{errText(t,errors.takenAt)}</span>}</div>
      </div>
      <fieldset className={styles.group}><legend><HeartPulse aria-hidden="true"/>{t.groupCirculation}</legend><div className={styles.grid}>
       {vital("systolic")}{vital("diastolic")}{vital("heartRate")}{vital("respRate")}{vital("spo2")}
       <div className={styles.field}><label htmlFor="m03-s03-oxygen">{t.oxygen}</label>
        <select id="m03-s03-oxygen" value={form.oxygen} onChange={set("oxygen")} aria-invalid={errors.oxygen?true:undefined} aria-describedby={errors.oxygen?"m03-s03-oxygen-err":undefined}>
         <option value="">{t.oxygenNone}</option><option value="ROOM_AIR">{t.roomAir}</option><option value="SUPPLEMENTAL_OXYGEN">{t.onOxygen}</option></select>
        {errors.oxygen&&<span id="m03-s03-oxygen-err" className={styles.error}>{errText(t,errors.oxygen)}</span>}</div>
       {(form.oxygen==="SUPPLEMENTAL_OXYGEN"||form.oxygenFlow!=="")&&vital("oxygenFlow")}
      </div></fieldset>
      <fieldset className={styles.group}><legend><Activity aria-hidden="true"/>{t.groupNeuro}</legend><div className={styles.grid}>
       {vital("temperature")}
       <div className={styles.field}><label htmlFor="m03-s03-avpu">{t.avpu}</label>
        <select id="m03-s03-avpu" value={form.avpu} onChange={set("avpu")}><option value="">{t.avpuNone}</option>
         {AVPU.map(a=><option key={a} value={a}>{t[("avpu"+a) as "avpuA"]}</option>)}</select></div>
       {vital("gcs")}{vital("pain")}
      </div></fieldset>
      <fieldset className={styles.group}><legend><ClipboardList aria-hidden="true"/>{t.groupBody}</legend><div className={styles.grid}>
       {vital("glucose")}{vital("weight")}{vital("height")}
       <div className={styles.field}><span id="m03-s03-bmi-label">{t.bmi}</span>
        <output className={styles.derived} aria-labelledby="m03-s03-bmi-label">{bmi===null?t.bmiNone:fmt(bmi,locale)+" kg/m²"}</output></div>
      </div></fieldset>
      <div className={styles.actions}><button type="submit" className={dirty?styles.primary:styles.secondary} disabled={!!busy} aria-busy={busy==="save"||undefined}><Save aria-hidden="true"/>{busy==="save"?t.saving:t.save}</button></div>
     </div>
    </form>
    {lostSign?.caseId!==row.caseId&&<div className={styles.card} id="m03-s03-sign"><h2><PenLine aria-hidden="true"/>{sendMode?t.signSendHeading:t.signHeading}</h2><p className={styles.hint}>{t.signHint}</p>
     {sendMode&&<div className={styles.field}><label htmlFor="m03-s03-send-point">{t.point}</label>
      <select id="m03-s03-send-point" ref={pointRef} required value={pointId} aria-invalid={pointMissing&&!pointId?true:undefined} aria-describedby={"m03-s03-send-point-hint"+(pointMissing&&!pointId?" m03-s03-send-point-err":"")}
       onChange={e=>{setChosen({caseId:row.caseId,pointId:e.target.value});setPointMissing(false);}}>
       <option value="">{t.pointNone}</option>{points.map(p=><option key={p.pointId} value={p.pointId}>{locale==="fr"?p.nameFr:p.nameEn}</option>)}</select>
      <span id="m03-s03-send-point-hint" className={styles.hint}>{t.sendHint}</span>
      {doctors.length>0&&<span className={styles.hint}>{t.doctors}: {doctors.join(", ")}</span>}
      {pointMissing&&!pointId&&<span id="m03-s03-send-point-err" role="alert" className={styles.error}>{t.needPoint}</span>}</div>}
     {canSend&&pointsState==="ready"&&points.length===0&&<p className={styles.note} role="note"><Info aria-hidden="true"/>{t.noPoint}</p>}
     {canSend&&pointsState==="failed"&&<StateMessage kind="unavailable" message={t.pointsFailed} action={<button type="button" className={styles.secondary} onClick={()=>void loadPoints()}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/>}
     <p className={styles.note} role="note"><Stethoscope aria-hidden="true"/>{t.checker}</p>
     {/* One filled button at a time: saving comes first while the form holds entries, then signing. */}
     <div className={styles.actions}><button type="button" className={dirty?styles.secondary:styles.primary} disabled={!!busy||row.safetyHold} aria-busy={busy==="sign"||undefined} onClick={()=>void sign()}>{sendMode?<Send aria-hidden="true"/>:<PenLine aria-hidden="true"/>}{busy==="sign"?t.signing:sendMode?t.signSend:t.sign}</button></div></div>}
   </>}
   {row.stage!=="ASSESSING"&&<p className={styles.note} role="note"><Stethoscope aria-hidden="true"/>{t.checker}</p>}
  </>}
  <SecondClinicianStep lang={locale} refreshKey={signedCount} onChanged={()=>setSignedCount(n=>n+1)}/>
  <ConsultationAssignStep lang={locale} refreshKey={signedCount} preselect={sendCase}/>
  {/* Governed acuity policy (maker/checker). Hidden for roles that cannot read the policy history. */}
  <AcuityPolicyGovernance lang={locale}/>
  {dialog}
 </section>;
}
export default TriageAssessmentWorkspace;
