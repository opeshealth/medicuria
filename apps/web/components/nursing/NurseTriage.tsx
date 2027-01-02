"use client";
/**
 * The nurse's triage, exactly as drawn in 3-nurse.html (13 Dec 2026, "<NFL> triage"): the Triage queue (head, search and "n of t", the list
 * Patient | Said at reception | Waiting | State | Sent to | Action with one "Triage" button, "Triaged today", the charts "Waiting time,
 * minutes" and "Arrivals") and, on the same page, the one triage card (patient banner; Arrived; Main complaint, Since when; Danger signs,
 * Allergies, Pregnant?, Weight; the six vital signs and Pain; Notes; Priority, Send to; Cancel and Sign triage).
 * It is the only triage screen a nurse sees (M03-S01 and M03-S03). The other roles keep TriageQueueWorkspace and TriageAssessmentWorkspace.
 *
 * Every write is a real clinical-core command through the existing BFF (/api/clinical/triage/commands), sent with sendTriageSteps:
 * one command id per intent, kept unchanged until answered, so a lost reply is repeated and the service replays its first answer
 * (no duplicate). The pre-steps the service requires (first look, queue, call, begin) are sent for the nurse; clinical-core still decides
 * the payment gate, the role (403) and the revision (412). Emergencies stay first in the list (AGENTS section 5): the server order is kept
 * and emergencies are put on top, even though the drawn sub-line says "longest wait first".
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {PaperSheetLine} from "../notes/PaperSheetLine";
import {notePriorityRight,usePriorityRight} from "../../lib/triage/priority-names";
import {SavedNotice,useSavedNotice} from "../ui/SavedNotice";
import "../drawn/Dw3";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {AlertOctagon,ArrowLeft,Check,Droplet,Flag,History,Info,MousePointerClick,RefreshCw,Send,Stethoscope,TriangleAlert,Users,UserX} from "lucide-react";
import {ActivityBeatIcon,HeartbeatIcon,KidIcon,LungsIcon,MessageIcon,NotesIcon,SadIcon,ScaleIcon,TemperatureIcon,WalkIcon} from "../ui/drawn-glyphs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {patientRef} from "../../lib/dashboards/nurse.mjs";
import {csrfHeader} from "../../lib/clinical-bff";
import {uuidV4} from "../../lib/uuid";
import {useWaitingArrivals} from "../../lib/triage/use-waiting-arrivals";
import {WAITING_TEXT,mergeByArrival,saidAtReception,saidEmergencyIn,showsEmergency,type WaitingArrival} from "../../lib/triage/waiting-arrivals.mjs";
import {waitText} from "../../lib/wait-text";
import {emergencyCodes,priorityWords,routineCodes} from "../../lib/triage/next-patient.mjs";
import {StandardValuesNote} from "../triage/StandardValuesNote";
import {MoreDetails} from "../lab/MoreDetails";
import {buildObservations} from "../../lib/triage-vitals.mjs";
import {doctorRoomsFirst,hasDoctor,roomLabel,roomWarning,usualRoom,type RoomStaff} from "../../lib/consultation-rooms.mjs";
import {arrivalPoint,commandLedger,observationSteps,readHandoff,sendTriageSteps,type TriageStep} from "../../lib/triage-handoff.mjs";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../lib/allergies/allergy-reading.mjs";
import {allergyCall} from "../../lib/allergies/client";
import {saveTriageAllergy} from "../../lib/triage/allergy-answer.mjs";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {identityAge} from "../../lib/consultation/queue-row-words.mjs";
import {readConsultationPoints,readRecordedAssessment} from "../triage/signed-cases";
import {useSignedCases} from "../triage/SignedPatients";
import {ConsentCheckNotice} from "../triage/ConsentCheckNotice";
import {consentUnanswered} from "../../lib/triage/consent-unanswered.mjs";
import {ChartCard,ChartGrid,DrawnHead,ListFoot,ListTools,SortHead,kit,listClass,matches,usePages} from "./NurseKit";
import {Dw3Page} from "./Dw3Page";
import {PrintRowsButton,searchedFor} from "../drawn-support/PrintRowsButton";
import {EscalationReminder} from "../triage/EscalationReminder";
import {noteServiceTime,serviceNow} from "../triage/service-clock";
import {VITAL_KEY,VitalField,declinedSteps,vitalProblem,type NotMeasured} from "./VitalField";
import type {Reading} from "../../lib/triage/limit-reminder.mjs";
import {NOT_FOR_PREGNANCY,NO_RANGE,PREGNANT_ROUTINE,GLUCOSE_UNITS,ageInMonths,glucoseToMmol,judgeVitals} from "../../lib/triage/vital-range.mjs";
import {useTriageOptions} from "../../lib/triage/use-triage-options";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {useMeasureAgain} from "../../lib/triage/use-measure-again";
import {Bars,Ring,type ChartRow} from "../dashboards/nurse/NurseCharts";
import s from "./nurse-triage.module.css";
// <total-nurse-3> begin: the drawn "Triage again" (repeat triage, M03-S04 reassessment)
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import {NurseTriageAgain} from "./NurseTriageAgain";
import {tooLong} from "../../lib/clinical/kept-text.mjs";
import {arrivalAnswer} from "../../lib/triage/arrival.mjs";
import {complaintOf} from "../../lib/consultation/triage-rows.mjs";
// <total-nurse-3> end

type Lang="en"|"fr";
type Row={patientId:string;caseId:string;stage:string;revision:number;station:string|null;arrivedAt:string;paused:boolean;safetyHold:boolean;manualEscalation?:boolean;emergency:boolean;/** What reception said, for the lists only: never for calling or starting. */saidEmergency?:boolean;firstLook:string|null;paymentCleared?:boolean|null;/** Absent from an older service. */visitReason?:string|null;/** How the patient was registered: ambulance, without appointment… */arrivalChannel?:string|null;paymentState?:string|null;
 /** Registered at reception and waiting for triage; the case is opened by the "Triage" press. */arrival?:WaitingArrival};
type Point={pointId:string;nameEn:string;nameFr:string;active:boolean}&RoomStaff;
type Label={code:string;labelEn:string;labelFr:string};
type Station={id:string;nameEn:string;nameFr:string;active:boolean};

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OPEN=["ARRIVED","WAITING","CALLED","ASSESSING"];
const READ={credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}} as const;
const REPLY_WAIT_MS=20_000;
const DANGER=["breathing","bleeding","unconscious","chest","convulsions"] as const;

export const NURSE_TRIAGE_TEXT={
 en:{queue:"Triage queue",sub:"{n} waiting, longest wait first",patient:"Patient",said:"Said at reception",waiting:"Waiting",state:"State",sentTo:"Sent to",action:"Action",
  triage:"Triage",triageAgain:"Triage again",awaiting:"Awaiting triage",emergency:"Emergency",held:"On hold",cashier:"Waiting for payment",being:"Being triaged",
  nobody:"Nobody is waiting.",triagedToday:"Triaged today ({n})",complaint:"Complaint",triaged:"Triaged",priority:"Priority",
  waitChart:"Waiting time",retry:"Try again",arrivals:"Arrivals",today:"Today",arrivalsLabel:"arrivals",triagedState:"Triaged",
  title:"Triage",outpatients:"Outpatients, no bed",formSub:"{name} · waiting {n}",years:"years",female:"Female",male:"Male",allergy:"Allergy: {a}",
  arrived:"Arrived",arrivedOpts:["Walking","Wheelchair","Stretcher","Ambulance"],main:"Main complaint",since:"Since when",
  danger:"Danger signs",choose:"Choose",none:"None",dangerOpts:["Difficulty breathing","Severe bleeding","Unconscious or confused","Severe chest pain","Convulsions"],
  allergies:"Allergies",noAllergy:"No known allergy",penicillin:"Penicillin",otherAllergy:"Other (write below)",
  pregnant:"Pregnant?",no:"No",yes:"Yes",notKnown:"Not known",notApplicable:"Not applicable",weight:"Weight (kg)",
  temp:"Temperature (°C)",sys:"BP top (mmHg)",dia:"BP bottom (mmHg)",hr:"Pulse (per minute)",rr:"Breathing (per minute)",o2:"SpO₂ (%)",pain:"Pain (0 to 10)",
  oxygen:"SpO₂ taken on",air:"Room air",onOxygen:"Oxygen",notes:"Notes",routine:"Routine",urgent:"Urgent",
  cancel:"Cancel",sign:"Sign triage",signing:"Signing…",measureAgain:"Measure again",allergyTodo:"{p}: the allergy answer given at triage ({a}) is only in the triage note. Add it to the allergy record: the medicine checks read that record.",allergyAdd:"Add to the allergy record",allergyLater:"Later",outside:"Outside normal range: {l}",
  noPoint:"No consultation point is open",listsUnread:"Could not be read: {l}. What is shown may be incomplete.",listNames:{priorities:"priority names",points:"consultation points",stations:"triage stations"},
  eArrived:"Choose how the patient arrived, or sign again to leave it out",eComplaint:"Enter the main complaint",eDanger:"Record the danger signs, or None",eAllergy:"Ask about allergies",ePregnant:"Ask about pregnancy",eChild:"Weigh the child: doses depend on it",
  eVital:"Enter {l}",eWrong:"{l} looks wrong. Check and retype.",eBp:"BP bottom must be lower than BP top",ePain:"Pain is 0 to 10",eOxygen:"Say whether SpO₂ was taken on room air or oxygen",ePriority:"Choose the priority",
  eDangerEm:"A danger sign means this priority: {p}",eAbnormal:"Readings are abnormal. Choose a higher priority.",
  okQueued:"Triage signed. Patient is in the doctor's queue.",okHeldPayment:"Triage signed. The patient joins the doctor's queue when payment is confirmed at the cashier.",
  okHeld:"Triage signed. The patient joins the doctor's queue once the triage record has been checked.",okNone:"Triage signed. Not sent to a doctor yet.",okUnknown:"Triage signed.",
  priorityOther:" A second clinician sets the priority; yours is in the triage note.",
  noPriorityList:"This hospital has not approved its list of priorities yet. The priority is written in the triage note only and does not reach the doctor’s queue: tell the doctor, and ask an administrator to approve the list.",notStored:" Priority NOT recorded: tell the doctor.",priorityUnsure:" It is not confirmed that the priority was recorded: tell the doctor the priority.",emergencyPriority:"Emergency priority chosen at triage",
  lost:"The answer did not arrive. Press the sign button again: nothing is recorded twice.",stale:"Someone else changed this patient's record. The list has been read again; check it and sign again.",
  noRight:"Your role cannot do this.",session:"Your session has ended. Sign in again.",refused:"Not recorded. Check the patient's row and try again.",
  payment:"Waiting for payment at the cashier: a routine patient is triaged once the consultation fee is paid. An emergency never waits.",
  billingSilent:"Billing does not answer, so the payment cannot be checked. Take an emergency now. For the others, tell the cashier and the administrator.",
  heldWhy:"This patient is on hold: do not call or move them until the hold is cleared.",
  feeMissing:"The consultation fee is not set up, so routine patients cannot be triaged yet. Emergencies can. Ask the finance manager to set the fee in Billing setup.",
  againWhy:"A signed triage is changed by a reassessment, which a clinician with the priority right records.",
  loading:"Loading the triage queue.",failed:"The triage queue could not be loaded. Check the connection and try again.",denied:"Your role cannot see the triage queue.",notRead:"—",
  narrative:{arrived:"Arrived",main:"Main complaint",since:"Since",danger:"Danger signs",allergies:"Allergies",pregnant:"Pregnant",notes:"Notes",priority:"Proposed priority",sendTo:"Send to"}},
 fr:{queue:"File de triage",sub:"{n} en attente, les plus anciens d’abord",patient:"Patient",said:"Dit à l’accueil",waiting:"En attente",state:"État",sentTo:"Orienté vers",action:"Action",
  triage:"Trier",triageAgain:"Trier à nouveau",awaiting:"Attend le triage",emergency:"Urgence",held:"En suspens",cashier:"En attente de paiement",being:"Triage en cours",
  nobody:"Personne n’attend.",triagedToday:"Triés aujourd’hui ({n})",complaint:"Motif",triaged:"Trié",priority:"Priorité",
  waitChart:"Attente",retry:"Réessayer",arrivals:"Arrivées",today:"Aujourd’hui",arrivalsLabel:"arrivées",triagedState:"Triés",
  title:"Triage",outpatients:"Consultations externes, sans lit",formSub:"{name} · attend depuis {n}",years:"ans",female:"Féminin",male:"Masculin",allergy:"Allergie : {a}",
  arrived:"Arrivée",arrivedOpts:["À pied","Fauteuil roulant","Brancard","Ambulance"],main:"Motif principal",since:"Depuis quand",
  danger:"Signes de danger",choose:"Choisir",none:"Aucun",dangerOpts:["Difficulté à respirer","Saignement important","Inconscient ou confus","Douleur thoracique intense","Convulsions"],
  allergies:"Allergies",noAllergy:"Aucune allergie connue",penicillin:"Pénicilline",otherAllergy:"Autre (écrire ci-dessous)",
  pregnant:"Enceinte ?",no:"Non",yes:"Oui",notKnown:"Ne sait pas",notApplicable:"Sans objet",weight:"Poids (kg)",
  temp:"Température (°C)",sys:"TA systolique (mmHg)",dia:"TA diastolique (mmHg)",hr:"Pouls (par minute)",rr:"Respiration (par minute)",o2:"SpO₂ (%)",pain:"Douleur (0 à 10)",
  oxygen:"SpO₂ prise sous",air:"Air ambiant",onOxygen:"Oxygène",notes:"Notes",routine:"Normal",urgent:"Urgent",
  cancel:"Annuler",sign:"Signer le triage",signing:"Signature…",outside:"Hors de la plage normale : {l}",
  measureAgain:"À remesurer",allergyTodo:"{p} : l’allergie dite au triage ({a}) figure seulement dans la note de triage. Ajoutez-la au dossier d’allergies : les contrôles des médicaments lisent ce dossier.",allergyAdd:"Ajouter au dossier d’allergies",allergyLater:"Plus tard",
  listsUnread:"Lecture impossible : {l}. L’affichage peut être incomplet.",listNames:{priorities:"noms des priorités",points:"points de consultation",stations:"postes de triage"},
  noPoint:"Aucun point de consultation n’est ouvert",
  eArrived:"Choisissez comment le patient est arrivé, ou signez de nouveau pour ne pas le noter",eComplaint:"Saisissez le motif principal",eDanger:"Notez les signes de danger, ou Aucun",eAllergy:"Demandez les allergies",ePregnant:"Demandez si la patiente est enceinte",eChild:"Pesez l’enfant : les doses en dépendent",
  eVital:"Saisissez {l}",eWrong:"{l} semble faux. Vérifiez et ressaisissez.",eBp:"La TA diastolique doit être plus basse que la TA systolique",ePain:"La douleur va de 0 à 10",eOxygen:"Indiquez si la SpO₂ a été prise à l’air ambiant ou sous oxygène",ePriority:"Choisissez la priorité",
  eDangerEm:"Un signe de danger impose cette priorité : {p}",eAbnormal:"Les mesures sont anormales. Choisissez une priorité plus haute.",
  okQueued:"Triage signé. Le patient est dans la file du médecin.",okHeldPayment:"Triage signé. Le patient rejoint la file du médecin dès que le paiement est confirmé à la caisse.",
  okHeld:"Triage signé. Le patient rejoint la file du médecin dès que le dossier de triage a été vérifié.",okNone:"Triage signé. Pas encore envoyé à un médecin.",okUnknown:"Triage signé.",
  priorityOther:" Un second clinicien définit la priorité ; la vôtre figure dans la note de triage.",
  noPriorityList:"Cet hôpital n’a pas encore approuvé sa liste de priorités. La priorité figure seulement dans la note de triage et n’arrive pas dans la file du médecin : prévenez le médecin et demandez à un administrateur d’approuver la liste.",notStored:" Priorité NON enregistrée : prévenez le médecin.",priorityUnsure:" Rien ne confirme que la priorité est enregistrée : dites-la au médecin.",emergencyPriority:"Priorité Urgence choisie au triage",
  lost:"La réponse n’est pas arrivée. Appuyez de nouveau sur le bouton de signature : rien n’est enregistré deux fois.",stale:"Quelqu’un d’autre a modifié le dossier de ce patient. La liste a été relue ; vérifiez-la et signez de nouveau.",
  noRight:"Votre rôle ne permet pas cette action.",session:"Votre session a pris fin. Reconnectez-vous.",refused:"Non enregistré. Vérifiez la ligne du patient et réessayez.",
  payment:"En attente de paiement à la caisse : un patient non urgent est trié une fois les frais de consultation payés. Une urgence n’attend jamais.",
  billingSilent:"La facturation ne répond pas : le paiement ne peut pas être vérifié. Prenez une urgence tout de suite. Pour les autres, prévenez la caisse et l’administrateur.",
  heldWhy:"Ce patient est en suspens : ne l’appelez pas et ne le déplacez pas tant que la suspension n’est pas levée.",
  feeMissing:"Les frais de consultation ne sont pas configurés : les patients non urgents ne peuvent pas encore être triés. Les urgences le peuvent. Demandez au responsable financier de fixer les frais dans la configuration de la facturation.",
  againWhy:"Un triage signé se modifie par une réévaluation, enregistrée par un clinicien qui a le droit de définir la priorité.",
  loading:"Chargement de la file de triage.",failed:"La file de triage n’a pas pu être chargée. Vérifiez la connexion et réessayez.",denied:"Votre rôle ne permet pas de voir la file de triage.",notRead:"—",
  narrative:{arrived:"Arrivée",main:"Motif principal",since:"Depuis",danger:"Signes de danger",allergies:"Allergies",pregnant:"Enceinte",notes:"Notes",priority:"Priorité proposée",sendTo:"Envoyé à"}}
} as const;
/** The readings behind "More measurements", in the words of the full assessment screen. */
const MORE={
 en:{left:"Patient left",leftFor:"{p} left before being seen",leftReason:"Why did the patient leave?",leftMissing:"Write the reason.",leftConfirm:"Confirm: patient left",leftSaid:"{p} has left. The visit is closed.",toCashier:"Send to the cashier",dangerRow:"Danger signs",waitsTitle:"Waiting for payment",orDanger:"Is there a danger sign? Choose it: the visit becomes an emergency and the form opens at once.",cashierSaid:"{p} goes to the cashier. The row opens here once the consultation fee is paid.",paidNow:"The fee is paid: triage can start.",more:"More measurements",signSend:"Sign and send to the doctor",avpu:"Consciousness (AVPU)",none:"Not assessed",A:"A: Alert",V:"V: Responds to voice",P:"P: Responds to pain",U:"U: Unresponsive",gcs:"Glasgow Coma Scale (3 to 15)",glucose:"Blood glucose",height:"Height (cm)",flow:"Oxygen flow (L/min)"},
 fr:{left:"Patient parti",leftFor:"{p} est parti(e) avant d’être vu(e)",leftReason:"Pourquoi le patient est-il parti ?",leftMissing:"Écrivez le motif.",leftConfirm:"Confirmer le départ",leftSaid:"{p} est parti(e). La visite est clôturée.",toCashier:"Envoyer à la caisse",dangerRow:"Signes de danger",waitsTitle:"En attente de paiement",orDanger:"Y a-t-il un signe de danger ? Choisissez-le : la visite devient une urgence et la fiche s’ouvre tout de suite.",cashierSaid:"{p} va à la caisse. La ligne s’ouvre ici dès que les frais de consultation sont payés.",paidNow:"Les frais sont payés : le triage peut commencer.",more:"Autres mesures",signSend:"Signer et envoyer au médecin",avpu:"Conscience (AVPU)",none:"Non évaluée",A:"A : Alerte",V:"V : Réagit à la voix",P:"P : Réagit à la douleur",U:"U : Aréactif",gcs:"Score de Glasgow (3 à 15)",glucose:"Glycémie",height:"Taille (cm)",flow:"Débit d’oxygène (L/min)"}} as const;
/** The measurement of the service behind each of these fields. */
const EXTRA:Record<string,"avpu"|"gcs"|"glucose"|"height"|"flow">={avpu:"avpu",gcs:"gcs",glucose:"glucose",height:"height",oxygenFlow:"flow"};
type T=typeof NURSE_TRIAGE_TEXT.en|typeof NURSE_TRIAGE_TEXT.fr;

/** The drawn vital signs: id and form key of lib/triage-vitals. The normal range for the patient's age is in lib/triage/vital-range. */
const VIT=[
 {id:"t",key:"temperature",label:"temp",icon:TemperatureIcon},
 {id:"sys",key:"systolic",label:"sys",icon:ActivityBeatIcon},
 {id:"dia",key:"diastolic",label:"dia",icon:ActivityBeatIcon},
 {id:"hr",key:"heartRate",label:"hr",icon:HeartbeatIcon},
 {id:"rr",key:"respRate",label:"rr",icon:LungsIcon},
 {id:"o2",key:"spo2",label:"o2",icon:Droplet},
] as const;
type Form={arr:string;cc:string;since:string;ds:string;al:string;pg:string;wt:string;t:string;sys:string;dia:string;hr:string;rr:string;o2:string;oxygen:string;pain:string;tn:string;ac:string;to:string;/** The line of the paper sheet this triage is copied from, and the real time of its measurements. */paper:string;paperAt:string;/** Measured when needed: consciousness, Glasgow score, glucose, height, oxygen flow. */avpu:string;gcs:string;glucose:string;height:string;flow:string};
const blank=(cc="",arr=""):Form=>({arr,cc,since:"",ds:"",al:"",pg:"",wt:"",t:"",sys:"",dia:"",hr:"",rr:"",o2:"",oxygen:"",pain:"",tn:"",ac:"",to:"",paper:"",paperAt:"",avpu:"",gcs:"",glucose:"",height:"",flow:""});
const num=(v:string)=>Number(v.replace(",","."));
const minutesSince=(iso:string,now:number)=>{const t=Date.parse(iso);return Number.isFinite(t)?Math.max(0,Math.round((now-t)/60000)):0;};
const post=(patientId:string,caseId:string)=>async(text:string)=>{
 const r=await fetch("/api/clinical/triage/commands/"+encodeURIComponent(patientId)+"/"+encodeURIComponent(caseId),{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
  headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:text,signal:AbortSignal.timeout(REPLY_WAIT_MS)});
 return {status:r.status,json:()=>r.json()};
};

/** One list of the triage service; null when it was not answered. A job without the right to it has nothing to read, which is not a failure. */
async function readList(path:string):Promise<Record<string,unknown>|null>{
 try{const r=await fetch("/api/clinical/triage/"+path,READ);return r.status===200?await r.json() as Record<string,unknown>:r.status===403||r.status===404?{}:null;}catch{return null;}
}

/**
 * First triage as the nurse sees it: the queue, the triage form, and where each signed patient is now. The clinical service decides who may assess
 * and send.
 */
export function NurseTriage({again:openAgain=false}:{again?:boolean}={}){
 useFacilityProfile();
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t:T=NURSE_TRIAGE_TEXT[L];
 const [rows,setRows]=useState<Row[]>([]),[phase,setPhase]=useState<"loading"|"ready"|"failed"|"denied">("loading");
 const [canSend,setCanSend]=useState(false),[points,setPoints]=useState<Point[]>([]),[labels,setLabels]=useState<Label[]|null>(null),[stations,setStations]=useState<Station[]>([]);
 const [asked,setAsked]=useState<Record<string,string|null>>({});
 const options=useTriageOptions(),[allergyTodo,setAllergyTodo]=useState<{patientId:string;said:string}|null>(null);
 const [now,setNow]=useState(()=>Date.now());
 const [query,setQuery]=useState(""),[sort,setSort]=useState<{col:number;dir:"asc"|"desc"}|null>(null);
 const [sel,setSel]=useState<string>(""),[starting,setStarting]=useState(""),[form,setForm]=useState<Form>(blank()),[busy,setBusy]=useState(false),[bad,setBad]=useState<string>("");
 // Signs that could not be measured (with the reason), and unusual values the nurse confirmed.
 const [why,setWhy]=useState<NotMeasured>({}),[sure,setSure]=useState<string[]>([]);
 const ledger=useRef(commandLedger(()=>uuidV4())),done=useRef(new Set<string>()),measured=useRef(new Map<string,Record<string,string>>()),revs=useRef(new Map<string,number>()),flagged=useRef(new Set<string>()),marked=useRef(new Set<string>());
 const stepKey=(caseId:string,st:TriageStep)=>caseId+"|"+st.action+"|"+JSON.stringify(st.extra??null);
 const signed=useSignedCases(true);
 // <total-nurse-3> begin: "Triage again" opens the drawn repeat triage card for a triaged patient (M03-S04 opens it from ?case=).
 const [again,setAgain]=useState<{patientId:string;caseId:string}|null>(null);
 // A case in the address that is already triaged reopens its repeat triage (M03-S04, or a reload of the open card).
 const wantAgain=useRef(openAgain||typeof window!=="undefined"&&new URLSearchParams(fullAddress().search).has("case"));
 // <total-nurse-3> end
 const signedRows=signed.read?.state==="ready"?signed.read.rows:[];
 // <total-nurse-3> begin
 useEffect(()=>{if(!wantAgain.current||!signedRows.length)return;const q=(new URLSearchParams(fullAddress().search).get("case")??"").toLowerCase();
  const r=signedRows.find(x=>x.caseId===q);wantAgain.current=false;if(r){setSel("");setAgain({patientId:r.patientId,caseId:r.caseId});}},[signedRows]);
 // <total-nurse-3> end
 // Registered at reception, no triage case yet: listed with the queue, in the order they came.
 const {waiting,hidden,unread:arrivalsUnread,arrivals,reload:reloadArrivals,open:openArrival}=useWaitingArrivals(rows,phase==="ready"),w=WAITING_TEXT[L];
 const all:Row[]=mergeByArrival(rows.map(r=>saidEmergencyIn(arrivals,r.caseId)?{...r,saidEmergency:true}:r),waiting.map(a=>({patientId:a.patientId,caseId:a.caseId,stage:"ARRIVED",revision:0,station:null,arrivedAt:a.arrivedAt,paused:false,safetyHold:false,emergency:false,saidEmergency:a.saidEmergency,firstLook:null,...(a.owes?{paymentCleared:false}:{}),visitReason:a.said[L],arrival:a})));
 const who=usePatientIdentities([...all.map(r=>r.patientId),...signedRows.map(r=>r.patientId)]);
 const row=rows.find(r=>r.caseId===sel)??null;
 const allergy=usePatientAllergyStatus(row?.patientId,L);

 const [unchecked,setUnchecked]=useState(0);
 const load=useCallback(async()=>{
  try{
   const r=await fetch("/api/clinical/triage/facility-queue?view=FACILITY_QUEUE",READ);noteServiceTime(r);
   if(r.status===401||r.status===403||r.status===404){setRows([]);setPhase("denied");return null;}
   if(r.status!==200){setPhase(p=>p==="ready"?p:"failed");return null;}
   const v=await r.json() as {items?:Row[];canSendToConsultation?:boolean};notePriorityRight(v);
   const list=Array.isArray(v.items)?v.items.filter(x=>UUID.test(x.caseId)&&UUID.test(x.patientId)&&Number.isInteger(x.revision)):[];
   setRows(list);setUnchecked(consentUnanswered(v));setCanSend(v.canSendToConsultation===true);setPhase("ready");return list;
  }catch{setPhase(p=>p==="ready"?p:"failed");return null;}
 },[]);
 // F-11: a list that could not be read is said, with a way to read it again; it never looks like an empty list.
 const [unreadLists,setUnreadLists]=useState<string[]>([]),[again2,setAgain2]=useState(0);
 /** The hospital has no approved list of priorities: the service then refuses every one, so the nurse is told before the signature, not after. */
 const [noPriorityList,setNoPriorityList]=useState(false),[standardList,setStandardList]=useState(false);
 const missed=(list:string,failed:boolean)=>setUnreadLists(l=>failed?(l.includes(list)?l:[...l,list]):l.filter(x=>x!==list));
 // The priority names, only for a job that may read them; the others see the recorded codes.
 const may=usePriorityRight();
 useEffect(()=>{
  if(may)void readList("acuity-labels").then(v=>{if(v){const active=v.active as {standard?:boolean;labels?:Label[]}|null|undefined;setStandardList(active?.standard===true);setLabels(active&&Array.isArray(active.labels)?active.labels:null);setNoPriorityList(!active);}missed("priorities",!v);});
 },[may,again2]);
 useEffect(()=>{
  void load();
  const tick=setInterval(()=>{setNow(Date.now());if(document.visibilityState==="visible")void load();},30_000);
  // A case named in the address (from the home, a deep link or a reload) opens its triage card.
  const q=new URLSearchParams(fullAddress().search).get("case")??"";if(UUID.test(q))setSel(q.toLowerCase());
  return()=>clearInterval(tick);
 },[load]);
 useEffect(()=>{
  void readConsultationPoints().then(r=>{if(r.points)setPoints(doctorRoomsFirst(r.points.filter(p=>p.active&&UUID.test(p.pointId))));missed("points",!r.points&&r.status!==403&&r.status!==404);}).catch(()=>missed("points",true));
  void readList("stations").then(v=>{if(v)setStations(((v.stations as Station[]|undefined)??[]).filter(x=>x.active&&UUID.test(x.id)));missed("stations",!v);});
 },[again2]);
 // What the patient said at reception (the arrival reason on the triage record): the lists carry it. Only an older service, whose rows do
 // not have the member, is asked case by case, for the first rows only.
 const said:Record<string,string|null|undefined>={...asked};
 for(const r of [...all,...signedRows])if(r.visitReason!==undefined)said[r.caseId]=r.visitReason;
 const wanted=[...rows,...signedRows].slice(0,30).filter(r=>!(r.caseId in said)).map(r=>r.patientId+"|"+r.caseId).join(",");
 useEffect(()=>{if(!wanted)return;let live=true;void (async()=>{const queue=wanted.split(",");
  const worker=async()=>{for(let k=queue.shift();k&&live;k=queue.shift()){const [p,c]=k.split("|");const r=await readRecordedAssessment(p,c);if(!live)return;
   setAsked(m=>({...m,[c]:r.state==="ready"?complaintOf(r.record):null}));}};
  await Promise.all([worker(),worker(),worker(),worker()]);})();return()=>{live=false;};},[wanted]);// eslint-disable-line react-hooks/exhaustive-deps
 // A patient opened from another page (home, "Take next", a link) finds the form as if the row had been pressed here: what was said at reception is
 // filled in and, when the service can already call them, they are called and started. Once per patient, and never over what the nurse typed.
 const greeted=useRef(""),looked=useRef(0),atReception=row?row.visitReason??said[row.caseId]??saidAtReception(arrivals,row.caseId)[L]:null;
 useEffect(()=>{if(sel&&atReception)setForm(f=>f.cc?f:{...f,cc:atReception});},[sel,atReception]);
 // A case opened by its address starts from how the patient was registered, like a pressed row; what is not known stays empty and is asked.
 const arrivedBy=arrivalAnswer(row?.arrivalChannel);
 useEffect(()=>{if(sel&&arrivedBy)setForm(f=>f.arr?f:{...f,arr:arrivedBy});},[sel,arrivedBy]);
 useEffect(()=>{
  if(!sel||phase!=="ready"||greeted.current===sel)return;
  // The place in the queue needs the station: a patient who can be called now is greeted once the stations are read.
  if(row&&row.stage==="ARRIVED"&&!row.station&&!stations.length&&canStart(row))return;
  if(row){greeted.current=sel;void greet(row);return;}
  // From reception, with no triage visit yet ("Take next" on the home): it is opened on the way, once however often it is asked.
  const fresh=all.find(r=>r.caseId===sel&&r.arrival);
  if(fresh?.arrival){greeted.current=sel;void startArrival(fresh,fresh.arrival);return;}
  // The visit was opened a moment ago and the list may be older: it is read again a few times before the queue is shown.
  if(looked.current>=4||signedRows.some(r=>r.caseId===sel))return;
  const again=setTimeout(()=>{looked.current++;void load();},700);return()=>clearTimeout(again);
 },[sel,phase,row,rows,stations,waiting]);// eslint-disable-line react-hooks/exhaustive-deps
 // setToast: what was refused or must be corrected (stays until closed); say: what was saved.
 const notice=useSavedNotice(),setToast=notice.fail,say=notice.say;

 const name=(id:string)=>who[id]?.name??(who[id]?.loading?"…":t.notRead);
 const stationName=(id:string|null)=>{const x=stations.find(y=>y.id===id);return x?(L==="fr"?x.nameFr:x.nameEn):"";};
 const pointName=(id:string|null|undefined)=>{const x=points.find(y=>y.pointId===id);return x?(L==="fr"?x.nameFr:x.nameEn):"";};
 const urgent=(r:Row)=>r.emergency||r.firstLook==="EMERGENCY";
 const unpaid=(r:Row)=>!showsEmergency(r)&&["ARRIVED","WAITING"].includes(r.stage)&&r.paymentCleared===false;
 const blocked=(r:Row)=>r.safetyHold||r.paused?"held":unpaid(r)?"payment":"";
 // Waiting for payment never closes the card: the danger signs on it are the first look, a patient can get worse while waiting, and an emergency
 // never waits for payment. A routine patient is still refused at the call until the fee is paid.
 const shut=(r:Row)=>{const why=blocked(r);return why==="payment"?"":why;};
 const feeMissing=(r:Row)=>unpaid(r)&&r.paymentState==="FEE_NOT_CONFIGURED";
 const stateOf=(r:Row):[string,string]=>showsEmergency(r)?[t.emergency,"urg"]:r.safetyHold||r.paused?[t.held,"urg"]:unpaid(r)?[t.cashier,"warn"]:r.stage==="ASSESSING"?[t.being,"rou"]:[t.awaiting,"warn"];
 const open=all.filter(r=>OPEN.includes(r.stage));
 // Emergencies first, then the server's order (AGENTS.md section 5); a sorted column applies within that.
 const cols=(r:Row):(string|number)[]=>[name(r.patientId),said[r.caseId]??"",minutesSince(r.arrivedAt,now),stateOf(r)[0],""];
 const listed=useMemo(()=>{
  const f=open.filter(r=>matches(query,name(r.patientId),said[r.caseId],stateOf(r)[0]));
  const by=sort?[...f].sort((a,b)=>{const x=cols(a)[sort.col],y=cols(b)[sort.col];const c=typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y),L);return sort.dir==="asc"?c:-c;}):f;
  return [...by.filter(showsEmergency),...by.filter(r=>!showsEmergency(r))];
 },[open,query,sort,asked,signedRows,who,L,now]);// eslint-disable-line react-hooks/exhaustive-deps
 const paged=usePages(listed,query),due=useMeasureAgain(useMemo(()=>signedRows.filter(r=>r.priorityCode),[signedRows]));
 // TRI-12: past the re-triage time first, then by the hospital's priority rank, then the longest since signing.
 const rankOf=(code:string|null|undefined)=>{const i=(labels??[]).findIndex(l=>l.code===code);return i<0?99:i;};
 const signedOrder=useMemo(()=>[...signedRows].sort((a,b)=>Number(due.get(b.caseId)?.overdue??false)-Number(due.get(a.caseId)?.overdue??false)||rankOf(a.priorityCode)-rankOf(b.priorityCode)||String(a.signedAt??"").localeCompare(String(b.signedAt??""))),[signedRows,due,labels]);// eslint-disable-line react-hooks/exhaustive-deps
 const donePaged=usePages(signedOrder);

 /** The drawn "Triage" press. A patient whose first look is on record (or an emergency) is first called and the assessment started, as
  *  the service requires (queue, call, ASSESSMENT_BEGIN); the card opens once that is recorded. A patient with no first look yet opens
  *  the card at once: the first look is the card's "Danger signs", sent with the other steps when the nurse signs. */
 async function choose(r:Row){
  if(starting)return;
  if(r.arrival){await startArrival(r,r.arrival);return;}
  // Not yet known to be paid: the card opens at once, and the steps are sent when the nurse signs.
  if(canStart(r)){
   setStarting(r.caseId);
   try{if(await preSteps(r)===null)return;}finally{setStarting("");}
  }
  openCard(r);
 }
 /** A patient from reception: opens the triage case (the same one however often it is pressed), then the card. */
 async function startArrival(r:Row,a:WaitingArrival){
  setStarting(r.caseId);setToast("");
  try{
   const answer=await openArrival(a);
   if(answer.kind!=="opened"){setToast(w[answer.kind]);void load();void reloadArrivals();return;}
   // The service may answer the list from a moment before; it is asked again until it shows the case.
   let found:Row|undefined;
   for(let i=0;i<4&&!found;i++){if(i)await new Promise(ok=>setTimeout(ok,700));found=(await load())?.find(x=>x.caseId===answer.caseId);}
   if(!found){setToast(w.failed);return;}
   openCard(found.visitReason==null&&a.said[L]?{...found,visitReason:a.said[L]}:found);
  }finally{setStarting("");}
 }
 /** Whether the service can call and start this patient now. Otherwise the nurse's first look or the payment comes first, and the steps go with the signature. */
 const canStart=(r:Row)=>!shut(r)&&(r.firstLook!==null||r.emergency)&&(urgent(r)||r.paymentCleared===true||!["ARRIVED","WAITING"].includes(r.stage));
 /** Why this patient waits for the cashier, in words. */
 const payWords=(r:Row)=>feeMissing(r)?t.feeMissing:r.paymentState==="UNAVAILABLE"?t.billingSilent:t.payment;
 /** "Send to the cashier": billing is asked once more and the answer is kept on the visit. Paid by now: the form opens. Otherwise the patient goes to pay. */
 async function toCashier(r:Row){
  if(busy)return;setBusy(true);setToast("");
  try{
   // No triage visit yet: reception charged the fee, so the arrivals are read again and nothing is recorded.
   if(r.arrival){
    const now=(await reloadArrivals())?.find(x=>x.arrivalId===r.arrival!.arrivalId);
    if(now&&!now.owes){say(MORE[L].paidNow);await startArrival(r,now);return;}
    say(MORE[L].cashierSaid.replace("{p}",name(r.patientId)));return;
   }
   const result=await sendTriageSteps({ledger:ledger.current,caseId:r.caseId,revision:Math.max(r.revision,revs.current.get(r.caseId)??0),screen:"M03-S01",steps:[{action:"PAYMENT_CHECK"}],post:post(r.patientId,r.caseId)});
   if(result.kind!=="done"){explain(result);void load();return;}
   revs.current.set(r.caseId,result.revision);
   const now=(await load())?.find(x=>x.caseId===r.caseId);
   if(now&&!unpaid(now)){say(MORE[L].paidNow);if(sel!==r.caseId)openCard(now);return;}
   say(MORE[L].cashierSaid.replace("{p}",name(r.patientId)));if(sel)back();
  }finally{setBusy(false);}
 }
 // "Patient left": asked with a reason, on the row itself. An emergency has no such button: it is ended by an outcome.
 const [leaving,setLeaving]=useState(""),[leftWhy,setLeftWhy]=useState(""),[leftMissing,setLeftMissing]=useState(false);
 const stopLeaving=()=>{setLeaving("");setLeftWhy("");setLeftMissing(false);};
 const mayLeave=(r:Row)=>!r.arrival&&!showsEmergency(r)&&!r.manualEscalation;
 async function patientLeft(r:Row){
  if(busy)return;
  const reason=leftWhy.trim();if(!reason){setLeftMissing(true);return;}
  setBusy(true);setToast("");
  try{
   const result=await sendTriageSteps({ledger:ledger.current,caseId:r.caseId,revision:Math.max(r.revision,revs.current.get(r.caseId)??0),screen:"M03-S01",steps:[{action:"PATIENT_LEFT",extra:{rationale:reason}}],post:post(r.patientId,r.caseId)});
   if(result.kind!=="done"){explain(result);void load();return;}
   stopLeaving();say(MORE[L].leftSaid.replace("{p}",name(r.patientId)));void load();void reloadArrivals();void signed.reload();
  }finally{setBusy(false);}
 }
 /** The queue, call and start that run while the nurse already types. A signature or an escalation pressed meanwhile waits for them: two at once refuse each other. */
 const greeting=useRef<Promise<unknown>>(Promise.resolve());
 async function greet(r:Row){
  if(canStart(r)){const run=preSteps(r);greeting.current=run.catch(()=>null);await run;}
 }
 function openCard(r:Row){
  greeted.current=r.caseId;
  const short=r.visitReason??said[r.caseId]??"";
  setSel(r.caseId);setForm(blank(short,arrivalAnswer(r.arrivalChannel)));setWhy({});setSure([]);setBad("");setToast("");
  // The list carries one short line. The opened card starts from the whole text, unless the nurse has already changed it.
  if(short&&r.visitReason!==undefined)void readRecordedAssessment(r.patientId,r.caseId).then(x=>{const whole=x.state==="ready"?complaintOf(x.record):"";
   if(whole&&whole!==short&&whole.startsWith(short))setForm(f=>f.cc===short?{...f,cc:whole}:f);});
  const u=new URL(fullAddress().href);u.searchParams.set("case",r.caseId);window.history.replaceState(null,"",u.toString());
  window.scrollTo(0,0);
 }
 function back(){setSel("");setBad("");const u=new URL(fullAddress().href);u.searchParams.delete("case");u.searchParams.delete("patient");window.history.replaceState(null,"",u.toString());}
 /** The service's own order before an assessment: first look, queue, call, begin. Each answers with the revision the next one is fenced on. */
 function pre(r:Row,danger:string|null):TriageStep[]{
  const steps:TriageStep[]=[];
  // An emergency found now replaces an earlier "no emergency signs"; an emergency on record is never withdrawn here.
  if(danger&&!urgent(r))steps.push({action:"FIRST_LOOK",extra:{text:"EMERGENCY",rationale:danger}});
  else if(r.firstLook===null&&!r.emergency&&danger!==null)steps.push({action:"FIRST_LOOK",extra:{text:"NO_EMERGENCY_SIGNS"}});
  if(r.stage==="ARRIVED"){// The hospital's first station is the default; the stations read always has one.
   const st=r.station??stations[0]?.id;if(st)steps.push({action:"QUEUE_ENQUEUE",extra:{reference:st}});}
  if(r.stage==="ARRIVED"||r.stage==="WAITING")steps.push({action:"QUEUE_CALL"});
  if(r.stage!=="ASSESSING")steps.push({action:"ASSESSMENT_BEGIN"});
  return steps;
 }
 const begun=(r:Row)=>r.stage==="ASSESSING"||done.current.has(stepKey(r.caseId,{action:"ASSESSMENT_BEGIN"}));
 async function preSteps(r:Row,danger:string|null=null):Promise<number|null>{
  // The newest revision this screen has seen for the case: a step answered before the list was read again is not sent twice.
  const known=Math.max(r.revision,revs.current.get(r.caseId)??0);
  const steps=begun(r)?[]:pre(r,danger).filter(st=>!done.current.has(stepKey(r.caseId,st)));
  if(!steps.length)return known;
  const result=await sendTriageSteps({ledger:ledger.current,caseId:r.caseId,revision:known,screen:"M03-S01",steps,post:post(r.patientId,r.caseId),
   onStepDone:(st,receipt)=>{done.current.add(stepKey(r.caseId,st));if(st.action==="FIRST_LOOK"&&st.extra?.text==="EMERGENCY")marked.current.add(r.caseId);revs.current.set(r.caseId,receipt.revision);}});
  if(result.kind==="done")revs.current.set(r.caseId,result.revision);
  // A first look that finds an emergency marks the case but alerts nobody: the escalation tells the doctor, at once, also when a later step was refused.
  if(danger&&marked.current.has(r.caseId)&&!flagged.current.has(r.caseId)&&r.manualEscalation!==true)await escalateNow(r,danger);
  if(result.kind==="done"){void load();return Math.max(result.revision,revs.current.get(r.caseId)??0);}
  explain(result);void load();return null;
 }
 function explain(result:{kind:string;status?:number;code?:string|null}){
  if(result.kind==="unreachable")setToast(t.lost);else if(result.kind==="stale")setToast(t.stale);
  else if(result.status===401)setToast(t.session);else if(result.status===403)setToast(t.noRight);
  else if(result.code==="consultation_fee_not_configured")setToast(t.feeMissing);
  else if(result.code==="payment_clearance_unavailable")setToast(t.billingSilent);
  else if(result.code&&["payment_not_cleared","payment_policy_not_configured"].includes(result.code))setToast(t.payment);
  else setToast(t.refused);
 }
 const female=row?/^f/i.test(who[row.patientId]?.sex??""):false,age=row?who[row.patientId]?.age??null:null;
 const child=age!==null&&age<13,pregnancyAsked=female&&age!==null&&age>=12&&age<=55;
 // TRI-13: the range of the patient's age. A sign without one for that age is named, and never blocks a priority.
 const months=row?ageInMonths(who[row.patientId]):null;
 const judged=judgeVitals(Object.fromEntries(VIT.map(v=>[v.id,why[v.id]===undefined?form[v.id]:""])),months,options.vitalRanges,form.pg==="yes");
 const vitalName=(id:string)=>t[VIT.find(v=>v.id===id)!.label].replace(/ \(.*/,"");
 const abnormal=judged.outside.map(id=>vitalName(id)+" "+form[id]);
 // In pregnancy a reading compared with the adult range warns and is confirmed once; it does not forbid a routine priority.
 const notMade=(judged.notMade??[]).map(id=>vitalName(id)+" "+form[id]).join(", "),keptRoutine=useRef(""),askedArrival=useRef("");
 // Which levels of the hospital's own list are an emergency, and which are too low for abnormal readings: a list without the word "Emergency" still signs.
 const emergencyLevels=emergencyCodes(labels),routineLevels=routineCodes(labels);
 const priorities:{value:string;label:string}[]=labels?labels.map(l=>({value:l.code,label:L==="fr"?l.labelFr:l.labelEn})):[{value:"ROUTINE",label:t.routine},{value:"URGENT",label:t.urgent},{value:"EMERGENCY",label:t.emergency}];
 // Sent back to the point reception chose, unless the nurse chooses another. A room without a doctor is never chosen by itself.
 const reception=row?arrivalPoint(arrivals,row.patientId):null;
 const sendTo=form.to||usualRoom(points,reception,!!row&&urgent(row)||emergencyLevels.includes(form.ac)||!!form.ds&&form.ds!=="none"),roomNote=canSend?roomWarning(points,sendTo,L):"";
 const set=(k:keyof Form)=>(e:{target:{value:string}})=>setForm(f=>({...f,[k]:e.target.value}));

 function check():string{
  // Asked once, never a stop: a second press signs, and the note then does not say how the patient arrived.
  if(!form.arr&&askedArrival.current!==sel){askedArrival.current=sel;return "arr:"+t.eArrived;}
  if(!form.cc.trim())return "cc:"+t.eComplaint;
  if(!form.ds)return "ds:"+t.eDanger;
  if(!form.al)return "al:"+t.eAllergy;
  if(pregnancyAsked&&!form.pg)return "pg:"+t.ePregnant;
  if(child&&why.wt===undefined&&!form.wt.trim())return "wt:"+t.eChild;
  const vital=vitalProblem([...VIT.map(v=>({id:v.id,label:t[v.label]})),...(why.wt!==undefined?[{id:"wt",label:t.weight}]:[])],form,why,sure,L,t.eVital,t.eWrong);if(vital)return vital;
  if(why.sys===undefined&&why.dia===undefined&&num(form.dia)>=num(form.sys)&&num(form.sys)>0)return "dia:"+t.eBp;
  if(form.pain.trim()&&!(num(form.pain)>=0&&num(form.pain)<=10))return "pain:"+t.ePain;
  if(why.o2===undefined&&!form.oxygen)return "oxygen:"+t.eOxygen;
  if(!form.ac)return "ac:"+t.ePriority;
  // The triage note keeps 2000 characters; the choices, the priority and the paper sheet take their part, so 1500 are for what is typed. Refused, never cut.
  const typed=tooLong(L,[t.main,t.since,t.notes].join(" + "),form.cc.trim()+form.since.trim()+form.tn.trim(),1500);if(typed)return "tn:"+typed;
  const em=emergencyLevels.includes(form.ac),rou=routineLevels.includes(form.ac);
  if(form.ds!=="none"&&!em)return "ac:"+t.eDangerEm.replace("{p}",emergencyLevels.map(c=>priorities.find(p=>p.value===c)?.label??c).join(" / "));
  if((judged.outside.length>(judged.notMade?.length??0)||Object.values(why).includes("UNOBTAINABLE"))&&rou)return "ac:"+t.eAbnormal;
  if(notMade&&rou&&keptRoutine.current!==(row?.caseId??"")+notMade){keptRoutine.current=(row?.caseId??"")+notMade;return "ac:"+PREGNANT_ROUTINE[L].replace("{l}",notMade);}
  return "";
 }
 /** "Escalate now" from this card: the same case command as on the assessment screen. It works before the readings are signed. */
 async function escalateNow(r:Row,reason:string):Promise<boolean>{
  await greeting.current;
  const known=Math.max(r.revision,revs.current.get(r.caseId)??0);
  const result=await sendTriageSteps({ledger:ledger.current,caseId:r.caseId,revision:known,screen:"M03-S03",steps:[{action:"ESCALATION_RAISED",extra:{rationale:reason.slice(0,500)}}],post:post(r.patientId,r.caseId),
   onStepDone:(_,receipt)=>{flagged.current.add(r.caseId);revs.current.set(r.caseId,receipt.revision);}});
  void load();return result.kind==="done";
 }
 async function sign(){
  if(!row||busy)return;
  const problem=check();
  if(problem){const [field,words]=[problem.slice(0,problem.indexOf(":")),problem.slice(problem.indexOf(":")+1)];setBad(field);setToast(words);requestAnimationFrame(()=>document.getElementById("nt-"+field)?.focus());return;}
  const read=(id:"t"|"sys"|"dia"|"hr"|"rr"|"o2"|"wt")=>why[id]===undefined?form[id]:"",keys=(ids:string[])=>ids.map(id=>VITAL_KEY[id]);
  const built=buildObservations({takenAt:form.paperAt&&Date.parse(form.paperAt)<Date.parse(row.arrivedAt)?row.arrivedAt:form.paperAt,temperature:read("t"),systolic:read("sys"),diastolic:read("dia"),heartRate:read("hr"),respRate:read("rr"),spo2:read("o2"),oxygen:form.oxygen,pain:form.pain,weight:read("wt"),avpu:form.avpu,gcs:form.gcs,glucose:glucoseToMmol(form.glucose,options.glucoseUnit),height:form.height,oxygenFlow:form.oxygen==="SUPPLEMENTAL_OXYGEN"?form.flow:""},serviceNow(),()=>uuidV4(),row.arrivedAt,{confirmed:keys(sure),notMeasured:keys(Object.keys(why))}) as {errors:Record<string,string>;observations:Record<string,string>[]};
  if(Object.keys(built.errors).length){const k=Object.keys(built.errors)[0];const v=VIT.find(x=>x.key===k),more=EXTRA[k];if(more){setBad(more);setToast(t.eWrong.replace("{l}",MORE[L][more]));requestAnimationFrame(()=>document.getElementById("nt-"+more)?.focus());return;}setBad(v?.id??(k==="weight"?"wt":k==="pain"?"pain":"t"));setToast(v?t.eWrong.replace("{l}",t[v.label]):t.refused);return;}
  setBusy(true);setBad("");
  greeted.current=row.caseId;// no greeting starts behind the signature
  try{
   await greeting.current;
   const danger=form.ds==="none"?"":t.dangerOpts[DANGER.indexOf(form.ds as typeof DANGER[number])];
   // The Emergency priority itself is the first look when no danger sign was ticked, so the queue and the doctor see an emergency.
   const emergency=emergencyLevels.includes(form.ac);
   const revision=await preSteps(row,danger||(emergency?t.emergencyPriority:""));
   if(revision===null)return;
   // Once the assessment has begun a first look is no longer possible: the emergency is raised as an escalation, which tells the doctor. So is one whose alert
   // did not go through right after the first look.
   const raise=emergency&&(!urgent(row)||marked.current.has(row.caseId))&&row.manualEscalation!==true&&!flagged.current.has(row.caseId);
   const n=t.narrative,al=form.al==="none"?t.noAllergy:form.al==="penicillin"?t.penicillin:t.otherAllergy;
   const text=[[n.arrived,form.arr&&t.arrivedOpts[Number(form.arr)]],[n.main,form.cc.trim()],[n.since,form.since.trim()],[n.danger,form.ds==="none"?t.none:danger],[n.allergies,al],
    [n.pregnant,pregnancyAsked?({no:t.no,yes:t.yes,unknown:t.notKnown} as Record<string,string>)[form.pg]:""],[n.notes,form.tn.trim()],
    [n.priority,priorities.find(p=>p.value===form.ac)?.label??""],[n.sendTo,pointName(sendTo)]].filter(([,v])=>v).map(([k,v])=>k+": "+v).join("\n").slice(0,form.paper?1999-form.paper.length:2000)+(form.paper?"\n"+form.paper:"");
   // The same values keep the same observation (same id) across presses, so a repeat after a lost reply is a replay, never a second reading.
   const obs=built.observations.map(o=>{const key=[row.caseId,o.code,o.value,form.paperAt].join("|");const kept=measured.current.get(key)??o;measured.current.set(key,kept);return kept;});
   const to=canSend?sendTo:"";
   const steps:TriageStep[]=[...(raise?[{action:"ESCALATION_RAISED",extra:{rationale:danger||t.emergencyPriority}}]:[]),{action:"ASSESSMENT_NARRATIVE",extra:{text}},...declinedSteps(why,L).map(extra=>({action:"MEASUREMENT_DECLINED",extra})),...observationSteps(obs),{action:"ASSESSMENT_ATTEST",...(to?{extra:{reference:to}}:{})}]
    .filter(st=>!done.current.has(stepKey(row.caseId,st)));
   const result=await sendTriageSteps({ledger:ledger.current,caseId:row.caseId,revision,screen:"M03-S03",steps,post:post(row.patientId,row.caseId),
    onStepDone:(st,receipt)=>{done.current.add(stepKey(row.caseId,st));if(st.action==="ESCALATION_RAISED")flagged.current.add(row.caseId);revs.current.set(row.caseId,receipt.revision);}});
   if(result.kind!=="done"){
    // A refused set was not recorded: the next press measures the time again, instead of sending the refused one for ever.
    if(result.kind==="refused"&&observationSteps(obs).some(st=>!done.current.has(stepKey(row.caseId,st))))measured.current.clear();
    explain(result);void load();return;
   }
   const attest=result.receipts[result.receipts.length-1],h=readHandoff(attest);
   // The priority: clinical-core lets a second clinician set it when the hospital asks for that (maker-checker); the nurse is told so.
   // Any other answer means the priority is not stored, and that is said in red: the doctor's queue then shows no priority.
   let extra="",missing=false;
   {
    const p=await sendTriageSteps({ledger:ledger.current,caseId:row.caseId,revision:result.revision,screen:"M03-S03",steps:[{action:"CLINICIAN_PRIORITY_SET",extra:{text:form.ac}}],post:post(row.patientId,row.caseId)});
    if(p.kind==="refused"&&p.code==="maker_checker_required")extra=t.priorityOther;else if(p.kind!=="done"){extra=p.kind==="unreachable"?t.priorityUnsure:t.notStored;missing=true;}
   }
   // A room without a doctor (or no room at all) is said in red with the answer: "in the doctor's queue" alone would mislead.
   const alone=!!roomNote&&(!to||hasDoctor(points.find(x=>x.pointId===to))===false);if(alone)extra+=" "+roomNote;
   (missing||alone?setToast:say)((h.kind==="queued"?alone?t.okUnknown:t.okQueued:h.kind==="heldPayment"?t.okHeldPayment:h.kind==="heldVitals"||h.kind==="heldTriage"?t.okHeld:h.kind==="none"?t.okNone:t.okUnknown)+extra);
   // The answer goes to the allergy record, which the medicine checks read. What could not be saved there is asked for on the card below.
   const answered={patientId:row.patientId,said:al};
   void saveTriageAllergy({patientId:row.patientId,answer:form.al,known:allergy,commandId:uuidV4(),child,call:allergyCall}).then(r=>{if(r==="todo")setAllergyTodo(answered);});
   measured.current.clear();back();void load();void reloadArrivals();void signed.reload();
  }finally{setBusy(false);}
 }

 const toastEl=<SavedNotice notice={notice} textId="nt-said" className={s.toast} data={{"data-nurse-triage-toast":""}}/>;
 // <total-nurse-3> begin: the repeat triage card
 if(again)return <NurseTriageAgain patientId={again.patientId} caseId={again.caseId} labels={labels} waited={null}
  priority={signedRows.find(r=>r.caseId===again.caseId)?.priorityCode??null}
  onAllergyTodo={setAllergyTodo}
  onClose={(m,alarm)=>{setAgain(null);if(m)(alarm?setToast:say)(m);const u=new URL(fullAddress().href);u.searchParams.delete("case");window.history.replaceState(null,"",u.toString());void signed.reload();void load();window.scrollTo(0,0);}}/>;
 // <total-nurse-3> end
 const pointsUnread=unreadLists.includes("points")?t.listsUnread.replace("{l}",t.listNames.points):"";
 const listsNote=unreadLists.length?<p className={s.g} role="alert" data-nurse-triage-lists-unread={unreadLists.join(" ")}>{t.listsUnread.replace("{l}",unreadLists.map(x=>t.listNames[x as keyof T["listNames"]]).join(", "))} <button type="button" className={"button-secondary "+s.btn} onClick={()=>setAgain2(n=>n+1)}>{t.retry}</button></p>:null;
 // ---- the triage card ----
 if(sel&&row){
  const mins=minutesSince(row.arrivedAt,now),ident=who[row.patientId];
  const demo=[ident?.sex?(female?t.female:t.male):"",identityAge(ident,L),patientRef(row.patientId),stationName(row.station)||(urgent(row)?t.emergency:t.outpatients)].filter(Boolean).join(" · ");
  const fld=(id:keyof Form,label:string,Icon:typeof Users,extra:Record<string,string>={})=><div className={s.field} key={id}>
   <label className={s.label} htmlFor={"nt-"+id}><Icon aria-hidden="true"/>{label}</label>
   <input className={s.in} id={"nt-"+id} autoComplete="off" value={form[id]} onChange={set(id)} aria-invalid={bad===id||undefined} aria-describedby={bad===id?"nt-said":undefined} {...extra}/></div>;
  const opt=(id:keyof Form,label:string,Icon:typeof Users,options:[string,string][],value:string=form[id])=><div className={s.field} key={id}>
   <label className={s.label} htmlFor={"nt-"+id}><Icon aria-hidden="true"/>{label}</label>
   <select className={s.in} id={"nt-"+id} value={value} onChange={set(id)} aria-invalid={bad===id||undefined} aria-describedby={bad===id?"nt-said":undefined}>{options.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>;
  const vital=(id:"t"|"sys"|"dia"|"hr"|"rr"|"o2"|"wt",label:string,Icon:typeof Users)=><VitalField key={id} prefix="nt" id={id} label={label} icon={Icon} lang={L} invalid={bad===id} value={form[id]}
   onValue={x=>{setForm(f=>({...f,[id]:x}));setSure(l=>l.filter(y=>y!==id));}} why={why[id]} onWhy={x=>setWhy(m=>{const {[id]:_,...rest}=m;return x===undefined?rest:{...rest,[id]:x};})} sure={sure.includes(id)} onSure={()=>setSure(l=>[...l,id])}/>;
  const typed:Reading[]=[["t","BODY_TEMPERATURE","°C"],["sys","BP_SYSTOLIC","mmHg"],["dia","BP_DIASTOLIC","mmHg"],["hr","HEART_RATE","/min"],["rr","RESPIRATORY_RATE","/min"],["o2",form.oxygen==="SUPPLEMENTAL_OXYGEN"?"SPO2_ON_OXYGEN":"SPO2_ROOM_AIR","%"]]
   .map(([id,code,unit])=>({code,unit,value:why[id]===undefined?form[id as keyof Form]:"",label:t[VIT.find(v=>v.id===id)!.label].replace(/ \(.*/,"")}));
  // The fee is asked first here: nothing is typed that would be refused at the end. A danger sign makes it an emergency, and the whole form opens.
  const waitsPay=unpaid(row)&&(!form.ds||form.ds==="none");
  const dangerField=opt("ds",t.danger,AlertOctagon,[["",t.choose],["none",t.none],...DANGER.map((d,i)=>[d,t.dangerOpts[i]] as [string,string])]);
  return <Dw3Page className={kit.page+" "+s.page} data-real-screen-id="M03-S03" data-nurse-triage="form" data-case-id={row.caseId}>
   <DrawnHead icon={Users} title={t.title} sub={t.formSub.replace("{name}",name(row.patientId)).replace("{n}",waitText(mins,L))}/>
   <section className={s.card} aria-label={name(row.patientId)} data-nurse-triage-banner="">
    <b className={s.who}>{name(row.patientId)}</b>
    {demo?<div className={s.g}>{demo}</div>:null}
    {allergy.status==="present"?<div className={s.pill+" "+s.mt8} data-tone="urg"><TriangleAlert aria-hidden="true"/>{t.allergy.replace("{a}",allergy.summary)}</div>
    :allergy.status==="unknown"?<div className={s.pill+" "+s.mt8} data-tone="warn"><TriangleAlert aria-hidden="true"/>{allergyGapWords(allergy.why,L)}</div>:null}
   </section>
   {waitsPay?<form className={s.card} onSubmit={e=>{e.preventDefault();void toCashier(row);}} noValidate data-nurse-triage-card="" data-triage-waits-payment="">
    <p className={s.pill+" "+s.warn} data-tone="warn" role="status"><Info aria-hidden="true"/>{MORE[L].waitsTitle}</p>
    <p className={s.g}>{payWords(row)}</p>
    <div className={s.row}>{dangerField}</div><p className={s.g}>{MORE[L].orDanger}</p>
    <div className={s.end}>
     <button type="button" className={"button-secondary "+s.btn} onClick={back}><ArrowLeft aria-hidden="true"/>{t.cancel}</button>
     <button type="submit" className={"button-primary "+s.btn} disabled={busy} aria-busy={busy||undefined} data-triage-to-cashier=""><Send aria-hidden="true"/>{MORE[L].toCashier}</button>
    </div>
   </form>:<form className={s.card} onSubmit={e=>{e.preventDefault();void sign();}} noValidate data-nurse-triage-card="">
    {opt("arr",t.arrived,WalkIcon,[["",t.choose],...t.arrivedOpts.map((l,i)=>[String(i),l] as [string,string])])}
    <div className={s.row}>{fld("cc",t.main,MessageIcon)}{fld("since",t.since,History)}</div>
    <div className={s.row}>
     {dangerField}
     {opt("al",t.allergies,TriangleAlert,[["",t.choose],["none",t.noAllergy],["penicillin",t.penicillin],["other",t.otherAllergy]])}
     {opt("pg",t.pregnant,KidIcon,pregnancyAsked?[["",t.choose],["no",t.no],["yes",t.yes],["unknown",t.notKnown]]:[["",t.notApplicable]])}
     {vital("wt",t.weight,ScaleIcon)}
    </div>
    <div className={s.row+" "+s.vitals}>
     {VIT.map(v=>vital(v.id,t[v.label],v.icon))}
     {fld("pain",t.pain,SadIcon,{inputMode:"numeric"})}
    </div>
    <div role="alert" aria-live="polite">{abnormal.length?<div className={s.pill+" "+s.warn} data-tone="urg"><TriangleAlert aria-hidden="true"/>{t.outside.replace("{l}",abnormal.join(", "))}</div>:null}{notMade?<p className={s.g} data-not-for-pregnancy="">{NOT_FOR_PREGNANCY[L].replace("{l}",notMade)}</p>:null}{judged.unset.length?<p className={s.g} data-no-range="">{NO_RANGE[L].replace("{l}",judged.unset.map(vitalName).join(", "))}</p>:null}</div>
    {/* Not drawn: whether SpO₂ was taken on room air or oxygen. NEWS2 scores the two differently, so it is asked (CONFLICTS in FILES.md). */}
    <div className={s.row}>{opt("oxygen",t.oxygen,Droplet,[["",t.choose],["ROOM_AIR",t.air],["SUPPLEMENTAL_OXYGEN",t.onOxygen]])}{fld("tn",t.notes,NotesIcon)}</div>
    <MoreDetails lang={L} label={MORE[L].more} show={Object.values(EXTRA).some(x=>x===bad)}><div className={s.row}>
     {opt("avpu",MORE[L].avpu,AlertOctagon,[["",MORE[L].none],...(["A","V","P","U"] as const).map(x=>[x,MORE[L][x]] as [string,string])])}
     {fld("gcs",MORE[L].gcs,AlertOctagon,{inputMode:"numeric"})}{fld("glucose",MORE[L].glucose+" ("+GLUCOSE_UNITS[options.glucoseUnit].word+")",Droplet,{inputMode:"decimal"})}{fld("height",MORE[L].height,ScaleIcon,{inputMode:"decimal"})}
     {form.oxygen==="SUPPLEMENTAL_OXYGEN"?fld("flow",MORE[L].flow,LungsIcon,{inputMode:"decimal"}):null}
    </div></MoreDetails>
    <PaperSheetLine lang={L} disabled={busy} onAdd={(paper,paperAt)=>setForm(f=>({...f,paper,paperAt}))}/>{form.paper&&<p role="status">{form.paper}</p>}
    <div className={s.row}>
     {opt("ac",t.priority,Flag,[["",t.choose],...priorities.map(p=>[p.value,p.label] as [string,string])])}
     {canSend&&points.length?opt("to",t.narrative.sendTo,Send,[...(sendTo?[]:[["",t.choose] as [string,string]]),...points.map(p=>[p.pointId,roomLabel(p,L)] as [string,string])],sendTo):<div className={s.field}><label className={s.label} htmlFor="nt-to"><Send aria-hidden="true"/>{t.narrative.sendTo}</label><select className={s.in} id="nt-to" aria-describedby="nt-to-why"><option>{pointsUnread||t.noPoint}</option></select><span id="nt-to-why" className={s.sr}>{canSend?pointsUnread||t.noPoint:t.noRight}</span></div>}
    </div>
    {roomNote?<p className={s.pill+" "+s.warn} role="status" data-tone="urg" data-room-without-doctor=""><TriangleAlert aria-hidden="true"/>{roomNote}</p>:null}
    <StandardValuesNote show={standardList} lang={L}/>
    {noPriorityList?<p className={s.pill+" "+s.warn} role="status" data-tone="urg" data-no-priority-list=""><TriangleAlert aria-hidden="true"/>{t.noPriorityList}</p>:null}
    {listsNote}
    <EscalationReminder key={row.caseId} lang={L} readings={typed} months={months} escalated={row.manualEscalation===true} onEscalate={reason=>escalateNow(row,reason)} disabled={busy} className={s.g}/>
    <div className={s.end}>
     <button type="button" className={"button-secondary "+s.btn} onClick={back}><ArrowLeft aria-hidden="true"/>{t.cancel}</button>
     <button type="submit" className={"button-primary "+s.btn} disabled={busy} aria-busy={busy||undefined}><Check aria-hidden="true"/>{busy?t.signing:canSend&&sendTo?MORE[L].signSend:t.sign}</button>
    </div>
   </form>}
   {toastEl}
  </Dw3Page>;
 }
 // ---- the queue ----
 const head=[t.patient,t.said,t.waiting,t.state,t.sentTo];
 const done2=signedRows;
 const standing=(caseId:string)=>{const st=signed.read?.state==="ready"?signed.read.standings[caseId]:undefined;if(!st)return "—";
  if(st.kind==="waiting"||st.kind==="withDoctor")return pointName(st.pointId)||(L==="fr"?st.nameFr:st.nameEn)||"—";
  if(st.kind==="heldPayment")return t.cashier;return "—";};
 const waitRows:ChartRow[]=listed.map(r=>[name(r.patientId),minutesSince(r.arrivedAt,now)]);
 const arrivalRing:ChartRow[]=[[t.waiting,open.length],[t.triagedState,done2.length]];
 // No figure and no "nobody" before the list has been read: a loading list is not an empty one.
 const ready=phase==="ready",unread=phase==="loading"?t.loading:phase==="denied"?t.denied:t.failed;
 return <Dw3Page className={kit.page+" "+s.page} data-real-screen-id="M03-S01" data-nurse-triage="queue">
  <DrawnHead icon={Users} title={t.queue} sub={ready?t.sub.replace("{n}",String(open.length)):unread}>
   <PrintRowsButton lang={L} disabled={!ready||!listed.length} make={()=>({title:t.queue,filters:[searchedFor(query,L)],warnings:[arrivalsUnread&&w.unread,!!hidden&&w.hidden.replace("{n}",String(hidden))],cols:[t.patient,L==="fr"?"N° de dossier":"Record number",t.said,t.waiting,t.state],
    rows:listed.map(r=>{const [word]=stateOf(r);return [{text:name(r.patientId),strong:true,note:r.arrival?.queueNumber?w.ticket.replace("{n}",String(r.arrival.queueNumber)):null},patientRef(r.patientId)||null,said[r.caseId]??null,waitText(minutesSince(r.arrivedAt,now),L),showsEmergency(r)?{text:word,tone:"critical" as const}:word];})})}/></DrawnHead>
  <section className={kit.listCard} aria-label={t.queue} data-nurse-triage-list="">
   <ListTools lang={L} query={query} onQuery={setQuery} shown={listed.length} total={ready?open.length:null}/>
   {listsNote}
   {ready&&<ConsentCheckNotice count={unchecked} lang={L} onRetry={()=>void load()}/>}
   {ready&&arrivalsUnread?<p className={s.g} role="alert">{w.unread}</p>:null}
   {ready&&hidden?<p className={s.g} role="status">{w.hidden.replace("{n}",String(hidden))}</p>:null}
   {open.some(feeMissing)?<p className={s.g} role="alert">{t.feeMissing}</p>:null}
   {phase==="loading"?<p className={s.g} role="status">{t.loading}</p>:phase==="denied"?<p className={s.g} role="status">{t.denied}</p>:phase==="failed"?<div className="cx-row"><p className={s.g} role="alert">{t.failed}</p><button type="button" className="button-secondary" onClick={()=>{setPhase("loading");void load();}}><RefreshCw aria-hidden="true"/><span>{t.retry}</span></button></div>
   :!listed.length?!(unchecked&&!open.length)&&<p className={s.g} role="status">{t.nobody}</p>
   :<table className={listClass}><thead><tr>
     {head.map((h,i)=><SortHead key={h} label={h} on={sort?.col===i} dir={sort?.col===i?sort.dir:"asc"} onSort={()=>setSort(p=>p?.col===i?{col:i,dir:p.dir==="asc"?"desc":"asc"}:{col:i,dir:"asc"})}/>)}
     <th scope="col"><MousePointerClick aria-hidden="true" className={s.thIcon}/>{t.action}</th></tr></thead>
    <tbody>{paged.part.map(r=>{const [st,tone]=stateOf(r),why=shut(r),whyId="nt-why-"+r.caseId;
     return <tr key={r.caseId} data-case-id={r.caseId} data-emergency={showsEmergency(r)||undefined} data-urgent={showsEmergency(r)||undefined}>
      <td data-label={t.patient}><b className={s.n}>{name(r.patientId)}</b><small className={s.small}>{[r.arrival?.queueNumber?w.ticket.replace("{n}",String(r.arrival.queueNumber)):stationName(r.station),patientRef(r.patientId)].filter(Boolean).join(" · ")}</small></td>
      <td data-label={t.said}>{said[r.caseId]??<span className={s.dash}>—</span>}</td>
      <td data-label={t.waiting} data-time="">{waitText(minutesSince(r.arrivedAt,now),L)}</td>
      <td data-label={t.state}><span className={s.pill} data-tone={tone}>{st}</span></td>
      <td data-label={t.sentTo}><span className={s.dash}>—</span></td>
      <td data-label={t.action} data-action="">
       {unpaid(r)&&!why?<button type="button" className={"button-primary "+s.btn} disabled={busy} onClick={()=>void toCashier(r)} data-triage-to-cashier=""><Send aria-hidden="true"/>{MORE[L].toCashier}</button>:null}
       <button type="button" className={(unpaid(r)?"button-secondary ":"button-primary ")+s.btn} disabled={!!why||(!!starting&&starting!==r.caseId)} aria-busy={starting===r.caseId||undefined} aria-describedby={why?whyId:undefined} onClick={()=>void choose(r)} data-nurse-triage-start=""><Stethoscope aria-hidden="true"/>{unpaid(r)?MORE[L].dangerRow:t.triage}</button>
       {why?<span id={whyId} className={s.sr}>{why==="held"?t.heldWhy:feeMissing(r)?t.feeMissing:t.payment}</span>:null}
       {!mayLeave(r)?null:leaving!==r.caseId?<button type="button" className={"button-secondary "+s.btn} disabled={busy} onClick={()=>{stopLeaving();setLeaving(r.caseId);}} data-nurse-triage-left=""><UserX aria-hidden="true"/>{MORE[L].left}</button>
       :<form noValidate aria-label={MORE[L].leftFor.replace("{p}",name(r.patientId))} data-nurse-triage-left-form="" onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();stopLeaving();}}} onSubmit={e=>{e.preventDefault();void patientLeft(r);}}>
        <label className={s.label} htmlFor={"nt-left-"+r.caseId}><UserX aria-hidden="true"/>{MORE[L].leftReason}</label>
        <input className={s.in} id={"nt-left-"+r.caseId} value={leftWhy} maxLength={200} required autoFocus autoComplete="off" aria-invalid={leftMissing||undefined} aria-describedby={leftMissing?"nt-left-missing":undefined} onChange={e=>{setLeftWhy(e.target.value);if(e.target.value.trim())setLeftMissing(false);}}/>
        {leftMissing?<span id="nt-left-missing" className={s.g} role="alert">{MORE[L].leftMissing}</span>:null}
        <div className={s.end}><button type="button" className={"button-secondary "+s.btn} disabled={busy} onClick={stopLeaving}><ArrowLeft aria-hidden="true"/>{t.cancel}</button>
         <button type="submit" className={"button-danger "+s.btn} disabled={busy} aria-busy={busy||undefined}><Check aria-hidden="true"/>{MORE[L].leftConfirm}</button></div>
       </form>}
      </td></tr>;})}</tbody></table>}
   <ListFoot lang={L} paging={paged.foot}/>
  </section>
  {done2.length?<>
   <h2 className={s.h2}><Stethoscope aria-hidden="true"/>{t.triagedToday.replace("{n}",String(done2.length))}</h2>
   <div className={s.end}><PrintRowsButton lang={L} make={()=>({title:t.triagedToday.replace("{n}",String(done2.length)),cols:[t.patient,L==="fr"?"N° de dossier":"Record number",t.complaint,t.triaged,t.priority,t.sentTo],
    rows:done2.map(r=>{const lab=(labels??[]).find(l=>l.code===r.priorityCode),level=lab?(L==="fr"?lab.labelFr:lab.labelEn):r.priorityCode?({ROUTINE:t.routine,URGENT:t.urgent,EMERGENCY:t.emergency} as Record<string,string>)[r.priorityCode]??priorityWords(r.priorityCode,L):null,sent=standing(r.caseId);
     return [{text:name(r.patientId),strong:true},patientRef(r.patientId)||null,said[r.caseId]??null,r.signedAt?showTime(r.signedAt):null,{text:level,note:due.get(r.caseId)?.overdue?t.measureAgain:null,...(level&&r.emergency?{tone:"critical" as const}:{})},sent==="—"?null:sent];})})}/></div>
   <section className={kit.listCard} aria-label={t.triagedToday.replace("{n}",String(done2.length))} data-nurse-triaged="">
    <table className={listClass}><thead><tr>{[[t.patient,Users],[t.complaint,MessageIcon],[t.triaged,Stethoscope],[t.priority,Flag],[t.sentTo,Send],[t.action,MousePointerClick]].map(([h,I])=>{const Icon=I as typeof Users;return <th scope="col" key={h as string}><Icon aria-hidden="true" className={s.thIcon}/>{h as string}</th>;})}</tr></thead>
     <tbody>{donePaged.part.map(r=>{const lab=(labels??[]).find(l=>l.code===r.priorityCode),level=lab?(L==="fr"?lab.labelFr:lab.labelEn):r.priorityCode?({ROUTINE:t.routine,URGENT:t.urgent,EMERGENCY:t.emergency} as Record<string,string>)[r.priorityCode]??priorityWords(r.priorityCode,L):"";return <tr key={r.caseId} data-case-id={r.caseId}>
      <td data-label={t.patient}><b className={s.n}>{name(r.patientId)}</b></td>
      <td data-label={t.complaint}>{said[r.caseId]??<span className={s.dash}>—</span>}</td>
      <td data-label={t.triaged}>{r.signedAt?<time dateTime={r.signedAt}>{showTime(r.signedAt)}</time>:<span className={s.dash}>—</span>}</td>
      <td data-label={t.priority}>{level?<span className={s.pill} data-tone={r.emergency?"urg":"rou"}><Info aria-hidden="true"/>{level}</span>:<span className={s.dash}>—</span>}{due.get(r.caseId)?.overdue?<> <span className={s.pill} data-tone="urg" data-measure-again=""><TriangleAlert aria-hidden="true"/>{t.measureAgain}</span></>:null}</td>
      <td data-label={t.sentTo}>{standing(r.caseId)}</td>
      {/* <total-nurse-3> begin: Triage again opens the repeat triage (the service decides the priority right and says so if refused) */}
      <td data-label={t.action} data-action=""><button type="button" className={"button-secondary "+s.btn} data-nurse-triage-again="" onClick={()=>{setAgain({patientId:r.patientId,caseId:r.caseId});const u=new URL(fullAddress().href);u.searchParams.set("case",r.caseId);window.history.replaceState(null,"",u.toString());window.scrollTo(0,0);}}><Stethoscope aria-hidden="true"/>{t.triageAgain}</button></td>
      {/* <total-nurse-3> end */}
     </tr>;})}</tbody></table>
    <ListFoot lang={L} paging={donePaged.foot}/>
   </section></>:null}
  <ChartGrid data-nurse-triage-charts="">
   <ChartCard title={t.waitChart}><Bars rows={ready?waitRows:[]} empty={ready?t.nobody:unread} format={x=>waitText(x,L)}/></ChartCard>
   <ChartCard title={t.arrivals} sub={t.today}><Ring rows={ready?arrivalRing:[]} label={t.arrivalsLabel} empty={ready?t.nobody:unread}/></ChartCard>
  </ChartGrid>
  {allergyTodo?<div className={s.card} role="status" data-allergy-todo=""><p className={s.g}>{t.allergyTodo.replace("{p}",name(allergyTodo.patientId)).replace("{a}",allergyTodo.said)}</p>
   <div className={s.end}><button type="button" className={"button-secondary "+s.btn} onClick={()=>setAllergyTodo(null)}><Check aria-hidden="true"/>{t.allergyLater}</button>
    <PatientTaskLink screen="M07-S02" patient={allergyTodo.patientId} className={"button-primary "+s.btn}><TriangleAlert aria-hidden="true"/>{t.allergyAdd}</PatientTaskLink></div></div>:null}
  {toastEl}
 </Dw3Page>;
}
export default NurseTriage;
