"use client";
/**
 * Triage queue of the facility (M03): who waits, for how long, with priority and overdue reassessment, and the steps a nurse may take on a case.
 * Reads and sends through /api/clinical/triage; the clinical service decides every step.
 */
import {rememberPatientNumbers} from "../../../lib/registry/patient-number.mjs";
import {clientIntents,requestIntent,uuidV4} from "../../../lib/uuid";
import {stateLabel} from "../../../lib/clinical/server-message";
import {screenLabel,screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {IfOpen} from "../../../components/app-shell/IfOpen";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState,type MouseEvent} from "react";
import Link from "next/link";
import q from "./triage-queue.module.css";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {ageOf} from "../../../lib/registry/patient-search";
import {identityAge} from "../../../lib/consultation/queue-row-words.mjs";
import {csrfHeader} from "../../../lib/clinical-bff";
import {ConsentCheckNotice} from "../../../components/triage/ConsentCheckNotice";
import {StandardValuesNote} from "../../../components/triage/StandardValuesNote";
import {consentUnanswered} from "../../../lib/triage/consent-unanswered.mjs";
import {RecordArrival} from "../../../components/triage/RecordArrival";
import {usePatientIdentities} from "../../../components/shared-pickers/pickers";
import {useWaitingArrivals} from "../../../lib/triage/use-waiting-arrivals";
import {WAITING_TEXT,mergeByArrival,saidAtReception,saidEmergencyIn,showsEmergency,type WaitingArrival} from "../../../lib/triage/waiting-arrivals.mjs";
import {patientRef} from "../../../lib/dashboards/nurse.mjs";
import {SIGNED_LIST_ID,SignedPatients,useSignedCases} from "../../../components/triage/SignedPatients";
import {commandLedger,countText,fill,lostReply,sendTriageSteps,signedCounts,triageNextStep} from "../../../lib/triage-handoff.mjs";
import {Badge,InFrontDisclosure,PatientBanner,SameNameNote,StateMessage} from "../../../components/dashboards/kit";
import {sameNames} from "../../../lib/registry/same-name";
import {usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {setPatientHandoff,takePatientHandoff} from "../../../components/encounters/patient-handoff";
import {isEncounterNavigation} from "../../../components/encounters/encounter-context";
import {ChartCard,ChartGrid,DrawnHead,ListFoot,ListTools,listIn,drawnStyles} from "../../../components/nursing/NursePage";
import {Bars,Ring,type ChartRow} from "../../../components/dashboards/nurse/NurseCharts";
import {waitText} from "../../../lib/wait-text";
import {fullAddress} from "../../../lib/patient-context/plain-address.ts";
import {ArrowDown,RefreshCcw,BedDouble,Check,ClipboardCheck,CreditCard,FileText,ListPlus,MessagesSquare,PhoneCall,Play,RotateCcw,Siren,SlidersHorizontal,Stethoscope,TriangleAlert,UserRoundCheck,UserRoundPlus,Users,X} from "lucide-react";
/** Drawn "Arrivals" ring: the patients in the queue by their state, in the order the states first appear. */
function stateRows(labels:string[]):ChartRow[]{const m=new Map<string,number>();for(const l of labels)m.set(l,(m.get(l)??0)+1);return [...m.entries()];}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;
/** Revision is kept for the expectedRevision fence on commands; it is never displayed. */
type Row={patientId:string;caseId:string;stage:string;revision:number;station:string|null;assignee:string|null;arrivedAt:string;paused:boolean;safetyHold:boolean;manualEscalation:boolean;emergency:boolean;firstLook:string|null;paymentState:string|null;paymentCheckedAt:string|null;
 /** Live M19 clearance under the hospital policy (the routine call gate reads the same answer); null when not read, absent from an older service. Display only. */
 paymentCleared?:boolean|null;
 /** What the patient came for, one line; absent from an older service. */
 visitReason?:string|null};
type Ann={caseId:string;waitSeconds:number|null;priority:null|{code:string;labelEn:string|null;labelFr:string|null};overdue:boolean;reassessmentDueAt:string|null};
const REFRESH_MS=30_000,STALE_MS=90_000;
/** Longer than the web service waits for clinical-core, so its own answer normally arrives first. */
const REPLY_WAIT_MS=20_000;
const extra={en:{priority:"Priority",wait:"Wait",overdue:"overdue",start:"Start assessment",resume:"Continue assessment",lost:"The answer did not arrive. The list has been refreshed: check the patient's row, then repeat the step if it is still offered.",pending:"Recording…",notAnnotated:"Unavailable",started:"Assessment started.",startFailed:"Could not start the assessment. Refresh and review the case.",unassessed:"Not yet assessed",sWaiting:"Waiting",sEmergency:"Emergency",sOverdue:"Reassessment overdue",sHeld:"Held or paused",sLongest:"Longest wait"},fr:{priority:"Priorité",wait:"Attente",overdue:"en retard",start:"Commencer l'évaluation",resume:"Poursuivre l'évaluation",lost:"La réponse n'est pas arrivée. La liste a été actualisée\u00a0: vérifiez la ligne du patient, puis répétez l'étape si elle est encore proposée.",pending:"Enregistrement…",notAnnotated:"Indisponible",started:"Évaluation commencée.",startFailed:"Impossible de commencer l'évaluation. Actualisez et vérifiez le dossier.",unassessed:"Pas encore évalué",sWaiting:"En attente",sEmergency:"Urgence",sOverdue:"Réévaluation en retard",sHeld:"Bloqué ou suspendu",sLongest:"Attente la plus longue"}} as const;
/** Routine call rules (decision 1): first look, then payment. An emergency skips both and its debt stays with billing. */
const routine={
 en:{emergency:"Emergency: no payment check",pending:"First look needed",column:"Payment readiness",unchecked:"Payment not checked",checked:"checked",look:"No emergency signs",lookEmergency:"Emergency found",lookAction:"First look: no emergency signs",lookEmergencyAction:"First look: emergency",lookWithdraw:"Correct: no emergency",dialogWithdraw:"Correct the first look: no emergency signs",withdrawReason:"Why it is not an emergency",check:"Check payment",call:"Call patient",enqueue:"Add to queue",station:"Other station identifier (from the hospital station list)",reason:"Reason for the emergency",done:"Recorded.",failed:"Not recorded. Refresh and review the case.",lookTold:"Emergency recorded. The doctor is alerted.",lookNotTold:"The doctor was NOT alerted. Open this patient's triage and press Escalate now, or call the doctor.",
  first_look_required:"Record the first look before calling this patient.",payment_not_cleared:"Payment is not cleared. The patient keeps the original place. If the condition worsens, record an emergency first look.",payment_clearance_unavailable:"Billing does not answer, so the payment cannot be checked. Emergency patients can still be called.",payment_policy_not_configured:"The hospital payment policy is not set up, so routine patients cannot be called yet. Emergency patients can still be called. Ask the administrator to configure it.",
  NOT_REQUIRED:"Not required by hospital policy",EMERGENCY_BYPASS:"Called without a payment check",PAY_LATER:"Pay later (emergency)",EMERGENCY_PAYMENT_DEFERRED:"Pay later (emergency)",TO_BE_PAID:"To be paid: billing did not answer",UNAVAILABLE:"Billing not available",NO_ACCOUNT:"Cashier pending: no billing account",NO_CHARGE:"Cashier pending: no charge yet",UNPAID:"Cashier pending: unpaid",PARTIAL:"Cashier pending: part paid",DISPUTED:"Cashier pending: disputed",UNVERIFIED_ELECTRONIC:"Transfer or mobile payment, not checked yet",PAID:"Paid",INSURED:"Covered by insurance",CREDIT:"Approved credit",EXEMPT:"Approved exemption",POLICY_NOT_CONFIGURED:"Payment rule not set by the hospital",
  FEE_NOT_CONFIGURED:"Consultation fee not set up by the hospital",consultation_fee_not_configured:"The consultation fee is not set up, so routine patients cannot be released to triage. Emergency patients can still be called. Ask the finance manager to set it in Billing setup.",
  fPay:"Payment",payReady:"Released to triage (paid or emergency)",payCashier:"Waiting at the cashier",cashierHidden:"{n} patients are waiting at the cashier and are not shown. They appear here once the consultation fee is paid.",showCashier:"Show them",feeMissing:"The consultation fee is not set up: {n} patients cannot be released to triage. Ask the finance manager to set it in Billing setup."},
 fr:{emergency:"Urgence\u00a0: aucun contrôle du paiement",pending:"Premier regard à faire",column:"Préparation du paiement",unchecked:"Paiement non vérifié",checked:"vérifié",look:"Aucun signe d'urgence",lookEmergency:"Urgence constatée",lookAction:"Premier regard\u00a0: aucun signe d'urgence",lookEmergencyAction:"Premier regard\u00a0: urgence",lookWithdraw:"Corriger\u00a0: pas d'urgence",dialogWithdraw:"Corriger le premier regard\u00a0: aucun signe d'urgence",withdrawReason:"Pourquoi ce n'est pas une urgence",check:"Vérifier le paiement",call:"Appeler le patient",enqueue:"Ajouter à la file",station:"Autre identifiant de poste (liste des postes de l'hôpital)",reason:"Motif de l'urgence",done:"Enregistré.",failed:"Non enregistré. Actualisez et vérifiez le dossier.",lookTold:"Urgence enregistrée. Le médecin est alerté.",lookNotTold:"Le médecin n'a PAS été alerté. Ouvrez le triage de ce patient et appuyez sur Escalader maintenant, ou appelez le médecin.",
  first_look_required:"Enregistrez le premier regard avant d'appeler ce patient.",payment_not_cleared:"Le paiement n'est pas validé. Le patient garde sa place d'origine. Si son état s'aggrave, enregistrez un premier regard d'urgence.",payment_clearance_unavailable:"La facturation ne répond pas : le paiement ne peut pas être vérifié. Les patients en urgence peuvent toujours être appelés.",payment_policy_not_configured:"La politique de paiement de l'hôpital n'est pas configurée\u00a0: les patients non urgents ne peuvent pas encore être appelés. Les patients en urgence peuvent toujours être appelés. Demandez à l'administrateur de la configurer.",
  NOT_REQUIRED:"Non exigé par la politique de l’hôpital",EMERGENCY_BYPASS:"Appelé sans contrôle du paiement",PAY_LATER:"Payer plus tard (urgence)",EMERGENCY_PAYMENT_DEFERRED:"Payer plus tard (urgence)",TO_BE_PAID:"À payer\u00a0: la facturation n’a pas répondu",UNAVAILABLE:"Facturation indisponible",NO_ACCOUNT:"En attente de caisse\u00a0: aucun compte de facturation",NO_CHARGE:"En attente de caisse\u00a0: aucune prestation saisie",UNPAID:"En attente de caisse\u00a0: impayé",PARTIAL:"En attente de caisse\u00a0: payé en partie",DISPUTED:"En attente de caisse\u00a0: litige",UNVERIFIED_ELECTRONIC:"Virement ou paiement mobile, pas encore contrôlé",PAID:"Payé",INSURED:"Couvert par l'assurance",CREDIT:"Crédit approuvé",EXEMPT:"Exonération approuvée",POLICY_NOT_CONFIGURED:"Règle de paiement non définie par l’hôpital",
  FEE_NOT_CONFIGURED:"Frais de consultation non configurés par l’hôpital",consultation_fee_not_configured:"Les frais de consultation ne sont pas configurés\u00a0: les patients non urgents ne peuvent pas passer au triage. Les patients en urgence peuvent toujours être appelés. Demandez au responsable financier de les définir dans la configuration de la facturation.",
  fPay:"Paiement",payReady:"Admis au triage (payé ou urgence)",payCashier:"En attente à la caisse",cashierHidden:"{n} patients attendent à la caisse et ne sont pas affichés. Ils apparaissent ici une fois les frais de consultation payés.",showCashier:"Les afficher",feeMissing:"Les frais de consultation ne sont pas configurés\u00a0: {n} patients ne peuvent pas passer au triage. Demandez au responsable financier de les définir dans la configuration de la facturation."}
} as const;
type Phase="loading"|"ready"|"login"|"denied"|"unavailable";
const text={
 en:{refresh:"Refresh",loading:"Loading the triage queue.",ready:"Triage queue",login:"Your session has ended. Sign in again.",session:"Your session has ended. Sign in again.",noRight:"Your role cannot do this action.",denied:"Your role cannot see the triage queue. Ask the administrator if you need it.",unavailable:"The triage queue could not be loaded. Check the connection and try again.",noRows:"No patients in the queue",noMatch:"No patient matches these filters",
  updated:"Updated",stale:"This list may be out of date: the last refresh did not succeed.",offline:"This device is offline. The list is not being updated.",
  patient:"Patient",position:"No.",queueNo:"Queue no. {n}",verified:"Identity verified",provisional:"Provisional identity",merged:"Record merged",unnamed:"Name not known",years:"yrs",
  said:"Said at reception",waitingCol:"Waiting",stateCol:"State",sentTo:"Sent to",
  stage:"Stage",arrived:"Arrival",firstLook:"First look",acuity:"Acuity",reassess:"Reassessment due",station:"Station",assigned:"Assigned",actions:"Actions",
  unnamedStation:"Unnamed station",noStation:"No station",yes:"Assigned",noneAssigned:"Not assigned",
  hold:"Safety hold: do not call or move this patient until the hold is cleared.",paused:"Paused",escalated:"Manual escalation",
  fSearch:"Search patient",fSearchPlaceholder:"Name, queue no. or stage…",
  fStation:"Station",fUrgency:"Urgency",fLook:"First look",fReassess:"Reassessment",fReady:"Ready or held",all:"All",lookNeeded:"Needed",lookNone:"No emergency signs",lookEmergency:"Emergency",due:"Due",overdue:"Overdue",notDue:"Not due",ready_:"Ready",held:"Held or paused",
  enqueueStation:"Station",noStations:"No triage station is set up. Ask your administrator.",stationsUnread:"The triage stations could not be read. Close this window and open it again to retry.",stationsLoading:"Loading stations…",pickStation:"Choose a station",shown1:"{n} patient shown",shownN:"{n} patients shown",filters:"More filters",filtersActive:"More filters ({n} in use)",
  signedOut1:"{n} patient with a signed assessment is not in a doctor's queue.",signedOutN:"{n} patients with a signed assessment are not in a doctor's queue.",
  signedUnchecked1:"Where {n} patient with a signed assessment is could not be checked.",signedUncheckedN:"Where {n} patients with a signed assessment are could not be checked.",
  signedFailed:"The signed assessments could not be loaded. This does not mean every patient has been sent.",signedShow:"See the list",arrivalFind:"Patients registered today who wait for triage",arrivalPick:"Choose",partUnread:"Some priorities or names could not be read.",truncated:"This list is long: not every patient is shown. Use the filters to narrow it.",arrival:"Record the arrival of a registered patient",already:"This patient is already in the queue below.",
  open:"Open case",confirm:"Confirm",cancel:"Cancel",dialogLook:"Record an emergency first look",dialogEnq:"Add to queue",changed:"This case changed since the list was loaded. The list has been refreshed; review it and try again.",
  toAssess:"Assess",toReassess:"Reassess",toHandover:"Handover",toChart:"Chart",toBeds:"Bed board",clearFocus:"Clear selection",handoffNav:"Next steps for this patient",
  drawnSub1:"{n} waiting, longest wait first",drawnSubN:"{n} waiting, longest wait first",waitChart:"Waiting time, minutes",arrivalsChart:"Arrivals",arrivalsToday:"Today",arrivalsLabel:"arrivals",triageBtn:"Triage",factsLabel:"About this patient in the queue",noWaits:"No waiting time recorded yet."},
 fr:{refresh:"Actualiser",loading:"Chargement de la file de triage.",ready:"File de triage",login:"Votre session a expiré. Reconnectez-vous.",session:"Votre session a expiré. Reconnectez-vous.",noRight:"Votre rôle ne permet pas cette action.",denied:"Votre rôle ne permet pas de voir la file de triage. Adressez-vous à l'administrateur si nécessaire.",unavailable:"La file de triage n'a pas pu être chargée. Vérifiez la connexion et réessayez.",noRows:"Aucun patient dans la file",noMatch:"Aucun patient ne correspond à ces filtres",
  updated:"Mis à jour",stale:"Cette liste n'est peut-être plus à jour\u00a0: la dernière actualisation a échoué.",offline:"Cet appareil est hors ligne. La liste n'est plus mise à jour.",
  patient:"Patient",position:"N°",queueNo:"N° {n} dans la file",verified:"Identité vérifiée",provisional:"Identité provisoire",merged:"Dossier fusionné",unnamed:"Nom inconnu",years:"ans",
  said:"Dit à l’accueil",waitingCol:"En attente",stateCol:"État",sentTo:"Orienté vers",
  stage:"Étape",arrived:"Arrivée",firstLook:"Premier regard",acuity:"Gravité",reassess:"Réévaluation prévue",station:"Poste",assigned:"Affecté",actions:"Actions",
  unnamedStation:"Poste sans nom",noStation:"Aucun poste",yes:"Affecté",noneAssigned:"Non attribué",
  hold:"Blocage de sécurité\u00a0: ne pas appeler ni déplacer ce patient avant la levée du blocage.",paused:"Suspendu",escalated:"Escalade manuelle",
  fSearch:"Chercher un patient",fSearchPlaceholder:"Nom, rang ou étape…",
  fStation:"Poste",fUrgency:"Urgence",fLook:"Premier regard",fReassess:"Réévaluation",fReady:"Prêt ou bloqué",all:"Tous",lookNeeded:"À faire",lookNone:"Aucun signe d'urgence",lookEmergency:"Urgence",due:"Prévue",overdue:"En retard",notDue:"Non prévue",ready_:"Prêt",held:"Bloqué ou suspendu",
  enqueueStation:"Poste",noStations:"Aucun poste de triage n'est configuré. Contactez votre administrateur.",stationsUnread:"Les postes de triage n’ont pas pu être lus. Fermez cette fenêtre et rouvrez-la pour réessayer.",stationsLoading:"Chargement des postes…",pickStation:"Choisir un poste",shown1:"{n} patient affiché",shownN:"{n} patients affichés",filters:"Plus de filtres",filtersActive:"Plus de filtres ({n} utilisés)",
  signedOut1:"{n} patient dont l'évaluation est signée n'est dans la file d'aucun médecin.",signedOutN:"{n} patients dont l'évaluation est signée ne sont dans la file d'aucun médecin.",
  signedUnchecked1:"L'emplacement de {n} patient dont l'évaluation est signée n'a pas pu être vérifié.",signedUncheckedN:"L'emplacement de {n} patients dont l'évaluation est signée n'a pas pu être vérifié.",
  signedFailed:"Les évaluations signées n'ont pas pu être chargées. Cela ne signifie pas que tous les patients ont été envoyés.",signedShow:"Voir la liste",arrivalFind:"Patients enregistrés aujourd’hui qui attendent le triage",arrivalPick:"Choisir",partUnread:"Certaines priorités ou certains noms n'ont pas pu être lus.",truncated:"Cette liste est longue\u00a0: tous les patients ne sont pas affichés. Utilisez les filtres pour la réduire.",arrival:"Enregistrer l'arrivée d'un patient enregistré",already:"Ce patient est déjà dans la file ci-dessous.",
  open:"Ouvrir le dossier",confirm:"Confirmer",cancel:"Annuler",dialogLook:"Enregistrer un premier regard d'urgence",dialogEnq:"Ajouter à la file",changed:"Ce dossier a changé depuis le chargement. La liste a été actualisée\u00a0; vérifiez-la puis réessayez.",
  toAssess:"Évaluer",toReassess:"Réévaluer",toHandover:"Transmettre",toChart:"Dossier",toBeds:"Tableau des lits",clearFocus:"Effacer la sélection",handoffNav:"Étapes suivantes pour ce patient",
  drawnSub1:"{n} en attente, les plus anciens d’abord",drawnSubN:"{n} en attente, les plus anciens d’abord",waitChart:"Attente, minutes",arrivalsChart:"Arrivées",arrivalsToday:"Aujourd’hui",arrivalsLabel:"arrivées",triageBtn:"Trier",factsLabel:"Ce patient dans la file",noWaits:"Aucun temps d’attente enregistré pour l’instant."}
};
const actionIcons:Record<string,typeof Check>={start:Play,call:PhoneCall,look:UserRoundCheck,lookN:UserRoundCheck,lookE:Siren,enq:ListPlus,pay:CreditCard};
const fetchOpts={credentials:"same-origin" as const,cache:"no-store" as const,redirect:"error" as const};
/** The queue page. Nothing on it is taken as done before the clinical service has answered. */
export default function TriageQueueWorkspace(){
 const [locale]=useShellLanguage();
 useFacilityProfile();
 const [rows,setRows]=useState<Row[]>([]),[phase,setPhase]=useState<Phase>("loading"),[truncated,setTruncated]=useState(false),[unchecked,setUnchecked]=useState(0);
 const [lastOk,setLastOk]=useState<number|null>(null),[failed,setFailed]=useState(false),[online,setOnline]=useState(true),[now,setNow]=useState(()=>Date.now());
 const [ann,setAnn]=useState<Record<string,Ann>>({}),[identity,setIdentity]=useState<Record<string,{status:string;name:string|null;age:number|null;ageMonths:number|null;ageEstimated:boolean;dob:string|null}>>({}),[canAssess,setCanAssess]=useState<boolean|null>(null),[canSend,setCanSend]=useState(false);
 /** Whether a priority or a name of the list shown was refused or not read: said in one line, never left silent (F-08, F-09). */
 const [annUnread,setAnnUnread]=useState(false),[nameUnread,setNameUnread]=useState(false);
 const [arriving,setArriving]=useState<string|null>(null),[arrivingTicket,setArrivingTicket]=useState<string|undefined>(undefined),[arrivalOpen,setArrivalOpen]=useState(false);
 const [note,setNote]=useState<{from:"x2"|"c"|"t";key:string}|null>(null),[pressed,setPressed]=useState<{caseId:string;key:string}|null>(null),[filtersOpen,setFiltersOpen]=useState(false),[pending,setPending]=useState<null|{row:Row;kind:"lookE"|"lookN"|"enq"}>(null),[reason,setReason]=useState(""),[queueStation,setQueueStation]=useState("");
 const [stationList,setStationList]=useState<{id:string;nameEn:string;nameFr:string;active:boolean}[]>([]),[stationsState,setStationsState]=useState<"loading"|"ready"|"none"|"error">("loading");
 const [fSearch,setFSearch]=useState(""),[fStation,setFStation]=useState("all"),[fUrgency,setFUrgency]=useState("all"),[fLook,setFLook]=useState("all"),[fReassess,setFReassess]=useState("all"),[fReady,setFReady]=useState("all"),[fPay,setFPay]=useState("released");
 const [focusedCaseId,setFocusedCaseId]=useState<string>("");
 const deepLinkApplied=useRef(false);
 const dialogRef=useRef<HTMLDialogElement|null>(null),abort=useRef<AbortController|null>(null),probed=useRef(false),noteRef=useRef<HTMLParagraphElement|null>(null),t=text[locale],c=routine[locale],x2=extra[locale];
 const say=(key:string)=>(c as Record<string,string>)[key]??key;
 /** The answer to the last press, kept as the name of its sentence so that it follows a change of language. */
 const announce=(from:"x2"|"c"|"t",key:string)=>{setNote({from,key});requestAnimationFrame(()=>noteRef.current?.focus());};
 const noteText=note?(({x2,c,t} as Record<string,Record<string,unknown>>)[note.from][note.key] as string|undefined)??"":"";
 /** The signed assessments, read once for the count at the top of the page and for the list at its foot. */
 const signed=useSignedCases(phase==="ready");
 /** Whether the priorities shown are the published standard levels, not yet confirmed by the hospital (V1670). Not read: nothing is said. */
 const [standard,setStandard]=useState(false);
 useEffect(()=>{
  if(phase!=="ready")return;
  const c=new AbortController();
  void fetch("/api/clinical/triage/acuity-labels",{headers:{Accept:"application/json"},...fetchOpts,signal:c.signal}).then(async r=>{
   const v=r.status===200?await r.json() as {active?:{standard?:unknown}|null}:null;
   if(!c.signal.aborted)setStandard(v?.active?.standard===true);
  }).catch(()=>{});
  return()=>c.abort();
 },[phase]);
 async function annotate(result:Row[],controller:AbortController){
  // Annotations are per patient: one call for each patient group, so a case is only ever annotated in its own patient's scope.
  const groups=new Map<string,string[]>();
  for(const row of result)if(row.patientId)groups.set(row.patientId,[...(groups.get(row.patientId)??[]),row.caseId]);
  const next:Record<string,Ann>={};let unread=false;
  for(const [patient,ids] of groups){
   try{
    const r=await fetch("/api/clinical/triage/annotations/"+encodeURIComponent(patient),{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({caseIds:ids}),...fetchOpts,signal:controller.signal});
    if(controller.signal.aborted)return;
    if(r.status!==200){unread=true;continue;}
    const v=await r.json() as {cases?:Ann[]};
    if(!Array.isArray(v.cases)){unread=true;continue;}
    for(const a of v.cases)if(ids.includes(a.caseId))next[a.caseId]=a;
    if(ids.some(id=>!next[id]))unread=true;
   }catch{unread=true;/* priority and wait stay unavailable; the queue itself is unaffected */}
  }
  if(!controller.signal.aborted){setAnn(next);setAnnUnread(unread);}
 }
 /** Name, age and identity status from the patient registry read (exact id, server-scoped). */
 async function identify(result:Row[],controller:AbortController){
  let unread=false;
  for(const patient of [...new Set(result.map(r=>r.patientId))]){
   if(controller.signal.aborted)return;
   try{
    const r=await fetch("/api/registry/proxy/read/"+encodeURIComponent(patient),{method:"GET",headers:{Accept:"application/json"},...fetchOpts,signal:controller.signal});
    if(r.status!==200){unread=true;continue;}
    const v=await r.json() as {patientId?:unknown;identityStatus?:unknown;legalName?:unknown;estimatedAgeYears?:unknown;dateOfBirth?:unknown;mergedInto?:unknown};
    rememberPatientNumbers(v);
    if(controller.signal.aborted)return;
    if(v.patientId!==patient){unread=true;continue;}
    const status=v.mergedInto?"merged":v.identityStatus==="PROVISIONAL"?"provisional":v.identityStatus==="VERIFIED"||v.identityStatus==="ACTIVE"?"verified":"";
    const name=typeof v.legalName==="string"&&v.legalName.trim()?v.legalName.trim().slice(0,120):null;
    const dob=typeof v.dateOfBirth==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v.dateOfBirth)?v.dateOfBirth:null;
    const {ageYears:age,ageMonths,ageEstimated}=ageOf(dob,v.estimatedAgeYears);
    setIdentity(p=>({...p,[patient]:{status,name,age,ageMonths,ageEstimated,dob}}));
   }catch{unread=true;/* identity stays unknown */}
  }
  if(!controller.signal.aborted)setNameUnread(unread);
 }
 /** FIRST_LOOK and ASSESSMENT_BEGIN need triage:assess; the shell exposes no per-capability flag, so one case read (which needs triage:assess) decides. */
 async function probeAssess(row:Row,controller:AbortController){
  try{
   const r=await fetch("/api/clinical/triage/"+encodeURIComponent(row.patientId)+"/"+encodeURIComponent(row.caseId),{headers:{Accept:"application/json"},...fetchOpts,signal:controller.signal});
   if(controller.signal.aborted){probed.current=false;return;}
   // Only a refusal is a "no". A slow or failed answer says nothing about the right: the next refresh asks again, instead of hiding the buttons for good.
   if(r.status===200)setCanAssess(true);else if(r.status===403||r.status===404)setCanAssess(false);else probed.current=false;
  }catch{probed.current=false;/* stays unknown: assessment buttons stay hidden */}
 }
 const load=useCallback(async function load(background=false){
  abort.current?.abort();const controller=new AbortController();abort.current=controller;
  if(!background)setPhase(p=>p==="ready"?p:"loading");
  try{
   const r=await fetch("/api/clinical/triage/facility-queue?"+new URLSearchParams({view:"FACILITY_QUEUE"}).toString(),{headers:{Accept:"application/json"},...fetchOpts,signal:controller.signal});
   if(controller.signal.aborted)return;
   if(r.status===401||r.status===403||r.status===404){setRows([]);setPhase(r.status===401?"login":"denied");return;}
   if(r.status!==200||!r.headers.get("content-type")?.includes("application/json")){setFailed(true);setPhase(p=>p==="ready"?p:"unavailable");return;}
   const raw=await r.json() as {items?:unknown;truncated?:unknown;canSendToConsultation?:unknown};
   if(controller.signal.aborted)return;
   const result=Array.isArray(raw.items)?raw.items as Row[]:null;
   if(!result||result.some(row=>!uuid.test(row.caseId)||!uuid.test(row.patientId)||!Number.isInteger(row.revision))){setFailed(true);setPhase(p=>p==="ready"?p:"unavailable");return;}
   setRows(result);setTruncated(raw.truncated===true);setUnchecked(consentUnanswered(raw));setCanSend(raw.canSendToConsultation===true);setPhase("ready");setFailed(false);setLastOk(Date.now());
   if(!deepLinkApplied.current&&typeof window!=="undefined"){
    deepLinkApplied.current=true;
    const params=new URLSearchParams(fullAddress().search);
    const qCase=(params.get("case")??"").trim().toLowerCase();
    const qPat=(params.get("patient")??params.get("patientId")??takePatientHandoff()??"").trim().toLowerCase();
    const match=(uuid.test(qCase)?result.find(row=>row.caseId.toLowerCase()===qCase):undefined)
     ??(uuid.test(qPat)?result.find(row=>row.patientId.toLowerCase()===qPat):undefined);
    if(match){setFocusedCaseId(match.caseId);if(match.paymentCleared===false)setFPay("all");}// a patient opened on purpose is shown, also while the cashier is still waited for
   }
   void annotate(result,controller);void identify(result,controller);
   if(result.length&&!probed.current){probed.current=true;void probeAssess(result[0],controller);}
  }catch{if(!controller.signal.aborted){setFailed(true);setPhase(p=>p==="ready"?p:"unavailable");}}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 useEffect(()=>{
  setOnline(navigator.onLine);
  void load();
  const tick=setInterval(()=>{setNow(Date.now());if(document.visibilityState==="visible"&&navigator.onLine)void load(true);},REFRESH_MS);
  const clock=setInterval(()=>setNow(Date.now()),10_000);
  const onVis=()=>{if(document.visibilityState==="hidden"){abort.current?.abort();setRows([]);setAnn({});setIdentity({});setPhase("loading");}else void load();};
  const on=()=>{setOnline(true);void load(true);},off=()=>setOnline(false);
  document.addEventListener("visibilitychange",onVis);window.addEventListener("online",on);window.addEventListener("offline",off);
  return()=>{clearInterval(tick);clearInterval(clock);abort.current?.abort();document.removeEventListener("visibilitychange",onVis);window.removeEventListener("online",on);window.removeEventListener("offline",off);};
 },[load]);
 // Read when the page opens, and again when the window that needs them opens after a failed reading.
 const askStations=pending?.kind==="enq"&&stationsState==="error";
 const [stationsAsk,setStationsAsk]=useState(0),askedStations=useRef(false);
 useEffect(()=>{
  if(!pending)askedStations.current=false;
  else if(askStations&&!askedStations.current){askedStations.current=true;setStationsState("loading");setStationsAsk(n=>n+1);}
 },[pending,askStations]);
 useEffect(()=>{
  const controller=new AbortController();
  fetch("/api/clinical/triage/stations",{headers:{Accept:"application/json"},...fetchOpts,signal:controller.signal}).then(async r=>{
   if(r.status!==200){setStationsState("error");return;}
   const v=await r.json() as {configured?:unknown;stations?:unknown};
   const list=Array.isArray(v.stations)?(v.stations as {id:string;nameEn:string;nameFr:string;active:boolean}[]).filter(s=>uuid.test(s.id)&&s.active===true&&typeof s.nameEn==="string"&&typeof s.nameFr==="string"):[];
   setStationList(list);setStationsState(list.length?"ready":"none");
  }).catch(()=>{if(!controller.signal.aborted)setStationsState("error");});
  return()=>controller.abort();
 },[stationsAsk]);
 // One command id per intent (case, revision, action, inputs): a retry after a lost 200 replays and reads "done", not "changed".
 // One command at a time from this screen, so a double press cannot send two.
 const sending=useRef(false);
 const escalations=useRef(commandLedger(uuidV4));
 /** A first look that finds an emergency marks the case but alerts nobody: the escalation tells the doctor, as on the nurse's triage card. */
 async function tellDoctor(row:Row,revision:number,reasonGiven:string){
  if(row.manualEscalation===true)return true;
  const path="/api/clinical/triage/commands/"+encodeURIComponent(row.patientId)+"/"+encodeURIComponent(row.caseId);
  const result=await sendTriageSteps({ledger:escalations.current,caseId:row.caseId,revision,screen:"M03-S03",steps:[{action:"ESCALATION_RAISED",extra:{rationale:reasonGiven}}],
   post:text=>fetch(path,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:text,...fetchOpts,signal:AbortSignal.timeout(REPLY_WAIT_MS)})});
  return result.kind==="done";
 }
 async function send(row:Row,action:string,extraBody:Record<string,string>={},key=""){
  if(sending.current)return;
  sending.current=true;setNote({from:"x2",key:"pending"});setPressed({caseId:row.caseId,key});
  const begin=action==="ASSESSMENT_BEGIN";
  const path="/api/clinical/triage/commands/"+encodeURIComponent(row.patientId)+"/"+encodeURIComponent(row.caseId);
  const plain={screen:"M03-S01",expectedRevision:row.revision,action,...extraBody},intent=requestIntent("POST",path,plain);
  try{
   // A lost reply (no answer, or a gateway answering for the service) is repeated once, unchanged: the service then returns its first answer.
   const text=JSON.stringify({...plain,commandId:clientIntents.id(intent)});
   let r:Response|null=null;
   for(let attempt=0;attempt<2&&!r;attempt++){
    // The wait ends: a request that never answers must not leave the row waiting for ever. A timed-out wait (408) is a lost reply, not a refusal.
    try{const reply=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:text,...fetchOpts,signal:AbortSignal.timeout(REPLY_WAIT_MS)});if(!lostReply(reply.status))r=reply;}
    catch{/* sent again unchanged */}
   }
   // Still no answer: the list is read again so the row shows whether the step was recorded. The command id is kept for an unchanged repeat.
   if(!r){await load(true);if(key==="lookE")announce("c","lookNotTold");else announce("x2","lost");return;}
   clientIntents.settle(intent,r.status);
   // The answer is read in full even when only its status matters: left unread, the request stays open until the wait above ends it.
   const answer=await r.text().catch(()=>"");
   if(r.status===200&&key==="lookE"){
    let revision=row.revision+1;try{revision=(JSON.parse(answer) as {revision?:number}|null)?.revision??revision;}catch{/* a first look moves the case on by one */}
    const told=await tellDoctor(row,revision,extraBody.rationale);
    await load(true);announce("c",told?"lookTold":"lookNotTold");return;
   }
   if(r.status===200){await load(true);announce(begin?"x2":"c",begin?"started":"done");return;}
   if(r.status===412){await load(true);announce("t","changed");return;}
   if(r.status===401||r.status===403){announce("t",r.status===401?"session":"noRight");return;}
   let code="";try{code=(JSON.parse(answer) as {code?:string}|null)?.code??"";}catch{/* no reason given */}
   if(["first_look_required","payment_not_cleared","payment_clearance_unavailable","payment_policy_not_configured","consultation_fee_not_configured"].includes(code))announce("c",code);
   else announce(begin?"x2":"c",begin?"startFailed":"failed");
  }catch{announce(begin?"x2":"c",begin?"startFailed":"failed");}
  finally{sending.current=false;setPressed(null);}
 }
 const why:Record<string,string>=reason.trim()?{rationale:reason.trim()}:{};
 /** Emergency first look and queue entry need extra input; it is asked in a dialog for that row only. */
 useEffect(()=>{const d=dialogRef.current;if(!d)return;if(pending&&!d.open)d.showModal();else if(!pending&&d.open)d.close();},[pending]);
 const ask=(row:Row,kind:"lookE"|"lookN"|"enq")=>{setReason("");setQueueStation("");setPending({row,kind});};
 const confirmPending=()=>{if(!pending)return;const {row,kind}=pending;setPending(null);
  if(kind==="lookE")void send(row,"FIRST_LOOK",{text:"EMERGENCY",...why},"lookE");
  else if(kind==="lookN")void send(row,"FIRST_LOOK",{text:"NO_EMERGENCY_SIGNS",...why},"lookN");else void send(row,"QUEUE_ENQUEUE",{reference:enqueueTo},"enq");};
 const caseQs=(r:Row)=>new URLSearchParams({patient:r.patientId,case:r.caseId}).toString();
 const caseHref=(r:Row)=>screenPath("M03-S03")+"?"+caseQs(r);
 const handoff=(patientId:string)=>(e:MouseEvent<HTMLAnchorElement>)=>{if(isEncounterNavigation(e))setPatientHandoff(patientId);};
 const focusedRow=rows.find(r=>r.caseId===focusedCaseId)??null;
 const focusedAllergy=usePatientAllergyStatus(focusedRow?.patientId,locale);
 const configuredIds=stationList.map(s=>s.id);
 // Configured stations first, then any station still holding patients but no longer configured.
 const stations=[...configuredIds,...[...new Set(rows.map(r=>r.station).filter((s):s is string=>!!s))].filter(s=>!configuredIds.includes(s)).sort()];
 const stationName=(s:string|null)=>{if(!s)return t.noStation;const k=stationList.find(x=>x.id===s);return k?(locale==="fr"?k.nameFr:k.nameEn):t.unnamedStation+" "+(stations.indexOf(s)+1);};
 const enqueueTo=configuredIds.includes(queueStation)?queueStation:"";
 const priorityOf=(r:Row)=>{const a=ann[r.caseId];if(!a)return null;return a.priority?((locale==="fr"?a.priority.labelFr:a.priority.labelEn)??a.priority.code):x2.unassessed;};
 const urgencies=[...new Set(Object.values(ann).map(a=>a.priority?.code??"__none"))];
 const lookState=(r:Row)=>r.firstLook===null?"needed":r.firstLook==="EMERGENCY"?"emergency":"none";
 const searchClean=fSearch.trim().toLowerCase();
 // Owner patient-arrival flow: a routine patient reaches the triage nurse only after the cashier has taken the consultation fee; an emergency never waits.
 // What the service could not read (null) or an older service did not send (undefined) is shown, never hidden. The call gate still decides.
 const urgent=(r:Row)=>r.emergency||r.firstLook==="EMERGENCY";
 // Registered at reception and waiting for triage, with no case yet. The filters below need a case, so any filter in use leaves these out.
 const reception=useWaitingArrivals(rows,phase==="ready"),wt=WAITING_TEXT[locale];
 // What the lists show as an emergency: also the one reception sent, until the first look. The steps follow `urgent` and the service alone.
 const shows=(r:Row)=>urgent(r)||showsEmergency({firstLook:r.firstLook,saidEmergency:["ARRIVED","WAITING"].includes(r.stage)&&saidEmergencyIn(reception.arrivals,r.caseId)});
 const released=(r:Row)=>shows(r)||!["ARRIVED","WAITING"].includes(r.stage)||r.paymentCleared!==false;
 const atCashier=rows.filter(r=>!released(r)).length,feeMissing=rows.filter(r=>!released(r)&&r.paymentCleared===false&&r.paymentState==="FEE_NOT_CONFIGURED").length;
 const shown=rows.filter(r=>{
  if(fPay==="released"&&!released(r))return false;
  if(fPay==="cashier"&&released(r))return false;
  const a=ann[r.caseId];
  if(fStation!=="all"&&(r.station??"__none")!==fStation)return false;
  if(fUrgency!=="all"&&(!a||(a.priority?.code??"__none")!==fUrgency))return false;
  if(fLook!=="all"&&lookState(r)!==fLook)return false;
  if(fReassess==="overdue"&&!a?.overdue)return false;
  if(fReassess==="due"&&!a?.reassessmentDueAt)return false;
  if(fReassess==="none"&&(!a||a.reassessmentDueAt))return false;
  if(fReady==="ready"&&(r.safetyHold||r.paused))return false;
  if(fReady==="held"&&!(r.safetyHold||r.paused))return false;
  if(searchClean){
   const hay=[identity[r.patientId]?.name??"",String(rows.indexOf(r)+1),r.stage,stateLabel(r.stage,locale),stationName(r.station)].join(" ").toLowerCase();
   if(!hay.includes(searchClean))return false;
  }
  return true;
 });
 const receptionNames=usePatientIdentities(reception.waiting.map(a=>a.patientId));
 // The case's own words, else what reception wrote on the arrival it was opened from.
 const saidOf=(r:Row)=>r.visitReason||saidAtReception(reception.arrivals,r.caseId.toLowerCase())[locale];
 // HAZ-24: two people of the same name, triaged or still waiting for triage, are both marked.
 const same=sameNames([...rows.map(r=>r.patientId),...reception.waiting.map(a=>a.patientId)],id=>identity[id]??receptionNames[id]);
 const nameOfArrival=(a:WaitingArrival)=>receptionNames[a.patientId]?.name??patientRef(a.patientId);
 const [opening,setOpening]=useState("");
 // The way to the triage card after a press: a link that is pressed here, as in the consultation queue.
 const [goCard,setGoCard]=useState(""),cardRef=useRef<HTMLAnchorElement>(null);
 useEffect(()=>{if(goCard){cardRef.current?.click();setGoCard("");}},[goCard]);
 async function triageArrival(a:WaitingArrival){
  if(opening)return;
  setOpening(a.arrivalId);setReceptionSaid("");
  try{
   const answer=await reception.open(a);
   if(answer.kind!=="opened"){setReceptionSaid(wt[answer.kind]);void load(true);void reception.reload();return;}
   // One press: the triage card opens at once and sends the first look, queue, call and start itself when it is signed.
   if(canAssess!==false){setPatientHandoff(a.patientId);setGoCard(screenPath("M03-S03")+"?"+new URLSearchParams({patient:a.patientId,case:answer.caseId}).toString());return;}
   // The new case still waits for the first look, and often for the cashier: it is shown whatever the payment filter says.
   setFPay("all");await load(true);setFocusedCaseId(answer.caseId);
   requestAnimationFrame(()=>document.getElementById("m03-focused")?.focus());
  }finally{setOpening("");}
 }
 const [receptionSaid,setReceptionSaid]=useState("");
 // Emergencies are placed first; within each group the server order (arrival) is kept, so queue numbers do not change.
 const visible=[...shown.filter(shows),...shown.filter(r=>!shows(r))];
 const noFilter=[fStation,fUrgency,fLook,fReassess,fReady].every(v=>v==="all")&&fPay!=="cashier";
 const arrivalsShown=noFilter?reception.waiting.filter(a=>!searchClean||(nameOfArrival(a)+" "+(a.queueNumber??"")).toLowerCase().includes(searchClean)):[];
 const listed:({row:Row;arrivedAt:string}|{arrival:WaitingArrival;arrivedAt:string})[]=[
  ...mergeByArrival(visible.filter(shows).map(row=>({row,arrivedAt:row.arrivedAt})),arrivalsShown.filter(a=>a.saidEmergency).map(arrival=>({arrival,arrivedAt:arrival.arrivedAt}))),
  ...mergeByArrival(visible.filter(r=>!shows(r)).map(row=>({row,arrivedAt:row.arrivedAt})),arrivalsShown.filter(a=>!a.saidEmergency).map(arrival=>({arrival,arrivedAt:arrival.arrivedAt})))];
 const position=(r:Row)=>rows.indexOf(r)+1;
 const waitedMinutes=(a:WaitingArrival)=>Math.max(0,Math.floor((now-Date.parse(a.arrivedAt))/60_000));
 const wait=(a:Ann|undefined)=>a&&a.waitSeconds!==null?waitText(a.waitSeconds/60,locale):x2.notAnnotated;
 const look=(r:Row)=>r.firstLook===null?c.pending:r.firstLook==="EMERGENCY"?c.lookEmergency:c.look;
 const payment=(r:Row)=>r.emergency?c.emergency:r.firstLook===null?c.pending:r.paymentState===null?c.unchecked:say(r.paymentState)+(r.paymentCheckedAt?" ("+c.checked+" "+showTime(r.paymentCheckedAt)+")":"");
 const due=(a:Ann|undefined)=>!a?x2.notAnnotated:a.reassessmentDueAt?showTime(a.reassessmentDueAt)+(a.overdue?" · "+t.overdue:""):a.overdue?t.overdue:"—";
 const idLabel=(r:Row)=>{const s=identity[r.patientId]?.status;return s==="provisional"?t.provisional:s==="verified"?t.verified:s==="merged"?t.merged:null;};
 /** The next step for the current stage comes first. Only actions the user is allowed to take are shown. */
 function rowActions(r:Row,where:"row"|"panel"){
  const held=r.safetyHold||r.paused;
  const list:{key:string;label:string;run:()=>void;disabled?:boolean}[]=[];
  const early=["ARRIVED","WAITING"].includes(r.stage);
  if(r.stage==="CALLED"&&canAssess&&!held)list.push({key:"start",label:x2.start,run:()=>void send(r,"ASSESSMENT_BEGIN",{},"start")});
  if(r.stage==="WAITING"&&!held)list.push({key:"call",label:c.call,run:()=>void send(r,"QUEUE_CALL",{},"call")});
  if(early&&canAssess&&r.firstLook===null){list.push({key:"look",label:c.lookAction,run:()=>void send(r,"FIRST_LOOK",{text:"NO_EMERGENCY_SIGNS"},"look")});list.push({key:"lookE",label:c.lookEmergencyAction,run:()=>ask(r,"lookE")});}
  // An emergency recorded by mistake is corrected with a reason, also while its alert to the doctor is still open.
  if((early||r.stage==="CALLED")&&canAssess&&r.firstLook==="EMERGENCY")list.push({key:"lookN",label:c.lookWithdraw,run:()=>ask(r,"lookN")});
  if(r.stage==="ARRIVED")list.push({key:"enq",label:c.enqueue,run:()=>ask(r,"enq")});
  if(early&&!r.emergency)list.push({key:"pay",label:c.check,run:()=>void send(r,"PAYMENT_CHECK",{},"pay")});
  // One next step per row, filled and first: the first look, the queue, the call, the start of the assessment, then its continuation.
  const next=triageNextStep(r,canAssess);
  const main=next==="firstLook"?"look":next==="enqueue"?"enq":next==="call"?"call":next==="start"?"start":"";
  // Who may assess goes straight to the triage card, which sends the first look, queue, call and start on signing; no press for each step.
  const card=canAssess===true&&["firstLook","enqueue","call","start"].includes(next);
  const i=list.findIndex(a=>a.key===main);if(i>0)list.unshift(...list.splice(i,1));
  // Drawn row: one button. For who may assess it reads "Triage", as drawn; the other first steps (first look, queue, call) keep their own
  // words for the other jobs. Every single step and link is in the panel that opens on the row (Next steps for this patient).
  if(where==="row"){
   const first=list.find(a=>a.key===main),busy=(k:string)=>(pressed?.caseId===r.caseId&&pressed.key===k)||undefined;
   if(next==="continue"||card)return <Link className="button-primary" href={caseHref(r)} onClick={handoff(r.patientId)}><ClipboardCheck aria-hidden="true"/>{t.triageBtn}</Link>;
   if(first){const Icon=first.key==="start"?Stethoscope:actionIcons[first.key]??Check;return <button type="button" disabled={first.disabled} aria-busy={busy(first.key)} className="button-primary" onClick={first.run}><Icon aria-hidden="true"/>{first.key==="start"?t.triageBtn:first.label}</button>;}
   return <Link className="button-secondary" href={caseHref(r)} onClick={handoff(r.patientId)}><Stethoscope aria-hidden="true"/>{t.triageBtn}</Link>;
  }
  const rest=list.filter(a=>card||a.key!==main);// what the row no longer offers stays here
  return <div className={q.actions} role="group" aria-label={t.actions}>
   {rest.map(a=>{const Icon=actionIcons[a.key]??Check;return <button key={a.key} type="button" disabled={a.disabled} aria-busy={(pressed?.caseId===r.caseId&&pressed.key===a.key)||undefined} className="button-secondary" onClick={a.run}><Icon aria-hidden="true"/>{a.label}</button>;})}
  </div>;
 }
 function banners(r:Row){
  return <>{r.safetyHold&&<strong className={q.hold} role="note">{t.hold}</strong>}{(r.paused||r.manualEscalation)&&<span className={q.flags}>{r.paused&&<Badge tone="warning">{t.paused}</Badge>}{r.manualEscalation&&<Badge tone="warning">{t.escalated}</Badge>}</span>}</>;
 }
 // The drawn row has one button; the name opens the panel above the list with this patient's facts, other steps and links (keyboard too).
 const openPanel=(r:Row)=>{setFocusedCaseId(r.caseId);requestAnimationFrame(()=>document.getElementById("m03-focused")?.focus());};
 const who=(r:Row)=><><button type="button" className={q.open} aria-expanded={focusedCaseId===r.caseId} aria-controls="m03-focused" onClick={e=>{e.stopPropagation();openPanel(r);}} aria-label={t.handoffNav+" · "+(identity[r.patientId]?.name??t.unnamed)+" · "+t.position+" "+position(r)}>{identity[r.patientId]?.name??t.unnamed}</button><span className={q.sub}>{t.position} {position(r)}{identityAge(identity[r.patientId],locale)?" · "+identityAge(identity[r.patientId],locale):""}</span>{idLabel(r)&&<Badge>{idLabel(r)}</Badge>}<SameNameNote is={same.get(r.patientId)} lang={locale==="fr"?"fr":"en"}/></>;
 const stale=phase==="ready"&&(failed||(lastOk!==null&&now-lastOk>STALE_MS));
 const sel=(label:string,value:string,set:(v:string)=>void,opts:[string,string][])=><label>{label}<select value={value} onChange={e=>set(e.target.value)}><option value="all">{t.all}</option>{opts.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>;
 const pendingName=pending?identity[pending.row.patientId]?.name??t.unnamed:"";
 const filtersInUse=[fStation,fUrgency,fLook,fReassess,fReady].filter(v=>v!=="all").length+(fPay!=="released"?1:0);
 // Signed patients who are in no doctor's queue are said at the top of the page; the list itself is at its foot.
 const signedNow=signed.read?.state==="ready"?signedCounts(signed.read.rows,signed.read.standings):null;
 const signedTop=signed.read?.state==="failed"?[t.signedFailed]:signedNow?[...(signedNow.notInQueue?[countText(signedNow.notInQueue,t.signedOut1,t.signedOutN)]:[]),...(signedNow.unchecked?[countText(signedNow.unchecked,t.signedUnchecked1,t.signedUncheckedN)]:[])]:[];
 const toSigned=(e:MouseEvent<HTMLAnchorElement>)=>{const heading=document.getElementById(SIGNED_LIST_ID);if(!heading)return;e.preventDefault();heading.scrollIntoView({block:"start"});heading.focus({preventScroll:true});};
 return <section className={q.page+" "+drawnStyles.page} data-real-screen-id="M03-S01" data-triage-queue-status={phase} lang={locale}>
  {goCard&&<Link ref={cardRef} href={goCard} hidden tabIndex={-1} aria-hidden="true"/>}
  <DrawnHead icon={Users} title={screenLabel("M03-S01",locale)} sub={phase==="ready"?countText(rows.length+reception.waiting.length,t.drawnSub1,t.drawnSubN):undefined}/>
  {!online&&<StateMessage kind="unavailable" message={t.offline}/>}
  {online&&stale&&<StateMessage kind="unavailable" message={t.stale} onRetry={()=>void load(true)} lang={locale}/>}
  {phase==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {phase==="login"&&<StateMessage kind="login" message={t.login}/>}
  {phase==="denied"&&<StateMessage kind="denied" message={t.denied}/>}
  {phase==="unavailable"&&<StateMessage kind="unavailable" message={t.unavailable} onRetry={()=>void load()} lang={locale}/>}
  {focusedRow&&(
   <section id="m03-focused" tabIndex={-1} className={q.focusedWrap} aria-label={t.handoffNav}>
    <PatientBanner
     name={identity[focusedRow.patientId]?.name??t.unnamed}
     demographics={`${fill(t.queueNo,{n:String(position(focusedRow))})} · ${t.arrived} ${showTime(focusedRow.arrivedAt)}`}
     location={`${stateLabel(focusedRow.stage,locale)} · ${stationName(focusedRow.station)}`}
     allergy={focusedAllergy}
     lang={locale}
     action={<button type="button" className="button-secondary" onClick={()=>setFocusedCaseId("")}><X aria-hidden="true"/>{t.clearFocus}</button>}
    />
    <dl className={q.facts} aria-label={t.factsLabel}>
     <div><dt>{t.arrived}</dt><dd><time dateTime={focusedRow.arrivedAt}>{showTime(focusedRow.arrivedAt)}</time></dd></div>
     <div><dt>{t.firstLook}</dt><dd>{look(focusedRow)}</dd></div>
     <div><dt>{c.column}</dt><dd>{payment(focusedRow)}</dd></div>
     <div><dt>{t.acuity}</dt><dd>{priorityOf(focusedRow)??x2.notAnnotated}</dd></div>
     <div><dt>{t.reassess}</dt><dd>{due(ann[focusedRow.caseId])}</dd></div>
     <div><dt>{t.assigned}</dt><dd>{focusedRow.assignee?t.yes:t.noneAssigned}</dd></div>
    </dl>
    {rowActions(focusedRow,"panel")}
    <nav className={q.nextSteps} aria-label={t.handoffNav}>
     <Link className="button-secondary" href={caseHref(focusedRow)} onClick={handoff(focusedRow.patientId)}><ClipboardCheck aria-hidden="true"/>{t.toAssess}</Link>
     <Link className="button-secondary" href={`${screenPath("M03-S04")}?${caseQs(focusedRow)}`} onClick={handoff(focusedRow.patientId)}><RotateCcw aria-hidden="true"/>{t.toReassess}</Link>
     <Link className="button-secondary" href={`${screenPath("M03-S05")}?${caseQs(focusedRow)}`} onClick={handoff(focusedRow.patientId)}><MessagesSquare aria-hidden="true"/>{t.toHandover}</Link>
     <IfOpen screen="M05-S01"><Link className="button-secondary" href={screenPath("M05-S01")} onClick={handoff(focusedRow.patientId)}><FileText aria-hidden="true"/>{t.toChart}</Link></IfOpen>
     <IfOpen screen="M04-S04"><Link className="button-secondary" href={screenPath("M04-S04")} onClick={handoff(focusedRow.patientId)}><BedDouble aria-hidden="true"/>{t.toBeds}</Link></IfOpen>
    </nav>
   </section>
  )}
  {phase==="ready"&&<>
   {signedTop.length>0&&<p role="note" className={q.signedTop} data-m03-signed-count=""><TriangleAlert aria-hidden="true"/><span>{signedTop.join(" ")}</span>
    <a className="button-quiet" href={"#"+SIGNED_LIST_ID} onClick={toSigned}><ArrowDown aria-hidden="true"/>{t.signedShow}</a></p>}
   <div data-triage-arrival=""><InFrontDisclosure label={t.arrival} icon={UserRoundPlus} title={t.arrival} size="wide" lang={locale==="fr"?"fr":"en"} onOpenChange={open=>{setArrivalOpen(open);if(!open)setArriving(null);}}>
    {/* Only today's arrivals that wait for triage: the jobs of this page have no right to search every patient of the hospital. */}
    {arrivalOpen&&(reception.unread?<StateMessage kind="unavailable" message={wt.unread} onRetry={()=>void reception.reload()} lang={locale}/>:!reception.waiting.length&&!arriving?<StateMessage kind="empty" message={wt.none}/>
     :<div className="list-rows-wrap"><table className="list-rows"><caption>{t.arrivalFind}</caption><thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.waitingCol}</th><th scope="col">{t.actions}</th></tr></thead>
      <tbody>{reception.waiting.map(a=><tr key={a.arrivalId}><td data-primary="" data-label={t.patient}><span>{nameOfArrival(a)}{a.queueNumber!==null&&<span className={q.sub}>{wt.ticket.replace("{n}",String(a.queueNumber))}</span>}<SameNameNote is={same.get(a.patientId)} lang={locale==="fr"?"fr":"en"}/></span></td>
       <td data-label={t.waitingCol}>{waitText(waitedMinutes(a),locale)}</td>
       <td data-label={t.actions}><button type="button" className="button-secondary" aria-pressed={arriving===a.patientId} onClick={()=>{setArriving(a.patientId);setArrivingTicket(a.arrivalId);}}><Check aria-hidden="true"/>{t.arrivalPick}</button></td></tr>)}</tbody></table></div>)}
    {arriving&&(rows.some(r=>r.patientId===arriving)?<StateMessage kind="empty" message={t.already}/>:<RecordArrival key={arriving} patientId={arriving} arrivalId={arrivingTicket} lang={locale} onRecorded={()=>{setFPay("all");void load(true);}}/>)}
   </InFrontDisclosure></div>
   <StandardValuesNote show={standard&&Object.values(ann).some(a=>a.priority)} lang={locale}/>
   {rows.length>0&&(annUnread||nameUnread)&&<StateMessage kind="unavailable" message={t.partUnread} onRetry={()=>void load(true)} lang={locale}/>}
   {truncated&&<p role="note" className="form-note">{t.truncated}</p>}
   {/* The list of signed assessments below counts the same open cases: said once for both. */}
   <ConsentCheckNotice count={Math.max(unchecked,signed.read?.state==="ready"?signed.read.unanswered:0)} lang={locale==="fr"?"fr":"en"} onRetry={()=>{void load(true);void signed.reload();}}/>
   {/* On a phone only the search stays open; the other filters open with one control, which says how many are in use. */}
   <button type="button" className={"button-secondary "+q.filterToggle} aria-expanded={filtersOpen} aria-controls="m03-queue-filters" onClick={()=>setFiltersOpen(open=>!open)}><SlidersHorizontal aria-hidden="true"/>{filtersInUse?fill(t.filtersActive,{n:String(filtersInUse)}):t.filters}</button>
   <div id="m03-queue-filters" className={q.filters} data-open={filtersOpen||undefined}>
    {sel(t.fStation,fStation,setFStation,[...stations.map(s=>[s,stationName(s)] as [string,string]),["__none",t.noStation]])}
    {sel(t.fUrgency,fUrgency,setFUrgency,urgencies.map(u=>{const a=Object.values(ann).find(x=>(x.priority?.code??"__none")===u);return [u,u==="__none"?x2.unassessed:((locale==="fr"?a?.priority?.labelFr:a?.priority?.labelEn)??u)] as [string,string];}))}
    {sel(t.fLook,fLook,setFLook,[["needed",t.lookNeeded],["none",t.lookNone],["emergency",t.lookEmergency]])}
    {sel(t.fReassess,fReassess,setFReassess,[["due",t.due],["overdue",t.overdue],["none",t.notDue]])}
    {sel(t.fReady,fReady,setFReady,[["ready",t.ready_],["held",t.held]])}
    {sel(c.fPay,fPay,setFPay,[["released",c.payReady],["cashier",c.payCashier]])}
   </div>
   {feeMissing>0&&<p role="alert" className="form-note"><CreditCard aria-hidden="true"/>{c.feeMissing.replace("{n}",String(feeMissing))}</p>}
   {fPay==="released"&&atCashier>0&&<p role="note" className="form-note"><CreditCard aria-hidden="true"/>{c.cashierHidden.replace("{n}",String(atCashier))} <button type="button" className="button-quiet" onClick={()=>setFPay("cashier")}><ListPlus aria-hidden="true"/>{c.showCashier}</button></p>}
   <p ref={noteRef} tabIndex={-1} role="status" aria-live="polite" className={q.note}>{noteText}</p>
   <div className={drawnStyles.listCard} data-drawn-list="">
   <ListTools lang={locale==="fr"?"fr":"en"} query={fSearch} onQuery={setFSearch} shown={listed.length} total={rows.length+reception.waiting.length} label={t.fSearch}/>
   {reception.unread&&<p role="alert" className="form-note">{wt.unread}</p>}
   {reception.hidden>0&&<p role="note" className="form-note">{wt.hidden.replace("{n}",String(reception.hidden))}</p>}
   {receptionSaid&&<p role="alert" className="form-note">{receptionSaid}</p>}
   {listed.length===0?(rows.length+reception.waiting.length||!unchecked)&&<StateMessage kind="empty" message={rows.length+reception.waiting.length?t.noMatch:t.noRows}/>:<>
    <p className="visually-hidden">{countText(listed.length,t.shown1,t.shownN)}</p>
    <div className={"list-rows-wrap "+q.rows+" "+listIn}><table className="list-rows"><caption className="visually-hidden">{t.ready}</caption><thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.said}</th><th scope="col">{t.waitingCol}</th><th scope="col">{t.stateCol}</th><th scope="col">{t.sentTo}</th><th scope="col">{t.actions}</th></tr></thead>
     <tbody>{listed.map(item=>{
      if("arrival" in item){const a=item.arrival;return <tr key={a.arrivalId} data-waiting-arrival="" data-emergency={a.saidEmergency||undefined}><td data-primary="" data-label={t.patient}><span><span>{nameOfArrival(a)}</span>{a.queueNumber!==null&&<span className={q.sub}>{wt.ticket.replace("{n}",String(a.queueNumber))}</span>}<SameNameNote is={same.get(a.patientId)} lang={locale==="fr"?"fr":"en"}/></span></td>
       <td data-label={t.said}>{a.said[locale]??<span className={q.sub}>—</span>}</td><td data-label={t.waitingCol}>{waitText(waitedMinutes(a),locale)}</td><td data-label={t.stateCol}>{a.saidEmergency?<Badge tone="urgent">{locale==="fr"?"Urgence":"Emergency"}</Badge>:<Badge tone="warning">{wt.state}</Badge>}</td><td data-label={t.sentTo}><span className={q.sub}>—</span></td>
       <td data-label={t.actions}><button type="button" className="button-primary" disabled={!!opening&&opening!==a.arrivalId} aria-busy={opening===a.arrivalId||undefined} onClick={()=>void triageArrival(a)}><Stethoscope aria-hidden="true"/>{t.triageBtn}</button></td></tr>;}
      const r=item.row;return <tr key={r.caseId} data-emergency={shows(r)||undefined} data-handed={focusedCaseId===r.caseId||undefined} onClick={()=>setFocusedCaseId(r.caseId)}><td data-primary="" data-label={t.patient}><span>{banners(r)}{who(r)}</span></td><td data-label={t.said}>{saidOf(r)??<span className={q.sub}>—</span>}</td><td data-label={t.waitingCol}>{wait(ann[r.caseId])}</td><td data-label={t.stateCol}>{shows(r)&&!urgent(r)?<Badge tone="urgent">{locale==="fr"?"Urgence":"Emergency"}</Badge>:<Badge tone="warning">{stateLabel(r.stage,locale)}</Badge>}</td><td data-label={t.sentTo}>{stationName(r.station)}</td><td data-label={t.actions}>{rowActions(r,"row")}</td></tr>;})}</tbody></table></div>
   </>}
   {/* The drawing has no Refresh or Updated in the page head; both stay, at the foot of the list they refresh (the list also refreshes itself every 30 s). */}
   <ListFoot><div className={q.headActions}>{lastOk!==null&&<span className={q.updated}>{t.updated} {showTime(lastOk)}</span>}
    <button type="button" className="button-secondary" onClick={()=>void load(true)}><RefreshCcw aria-hidden="true"/>{t.refresh}</button></div></ListFoot>
   </div>
   <ChartGrid data-triage-charts="">
    <ChartCard title={t.waitChart}><Bars rows={rows.filter(r=>shown.includes(r)).flatMap(r=>{const a=ann[r.caseId];return a&&a.waitSeconds!==null?[[identity[r.patientId]?.name??t.unnamed,Math.floor(a.waitSeconds/60)] as ChartRow]:[];}).slice(0,8)} empty={t.noWaits} format={x=>x<60?String(x):waitText(x,locale)}/></ChartCard>
    <ChartCard title={t.arrivalsChart} sub={t.arrivalsToday}><Ring rows={stateRows(rows.map(r=>stateLabel(r.stage,locale)))} label={t.arrivalsLabel} empty={t.noRows}/></ChartCard>
   </ChartGrid>
   <SignedPatients lang={locale==="fr"?"fr":"en"} canSend={canSend} signed={signed}/>
  </>}
  <dialog ref={dialogRef} aria-labelledby="triage-row-dialog" onClose={()=>setPending(null)}>
   {pending&&<form method="dialog" className="form-stack" onSubmit={e=>{e.preventDefault();confirmPending();}}>
    <h2 id="triage-row-dialog">{pending.kind==="lookE"?t.dialogLook:pending.kind==="lookN"?c.dialogWithdraw:t.dialogEnq} · {pendingName}</h2>
    {pending.kind!=="enq"&&<label className={q.field}>{pending.kind==="lookN"?c.withdrawReason:c.reason}<input type="text" required maxLength={500} autoComplete="off" value={reason} onChange={e=>setReason(e.target.value)}/></label>}
    {pending.kind==="enq"&&(stationsState==="ready"?<label className={q.field}>{t.enqueueStation}<select required value={queueStation} onChange={e=>setQueueStation(e.target.value)}><option value="">{t.pickStation}</option>{stationList.map(s=><option key={s.id} value={s.id}>{stationName(s.id)}</option>)}</select></label>:<StateMessage kind={stationsState==="loading"?"loading":stationsState==="error"?"unavailable":"empty"} message={stationsState==="loading"?t.stationsLoading:stationsState==="error"?t.stationsUnread:t.noStations}/>)}
    <div className="form-actions"><button type="submit" className="button-primary" disabled={pending.kind!=="enq"?!reason.trim():!uuid.test(enqueueTo)}><Check aria-hidden="true"/>{t.confirm}</button><button type="button" className="button-secondary" onClick={()=>setPending(null)}><X aria-hidden="true"/>{t.cancel}</button></div>
   </form>}
  </dialog>
 </section>;
}
