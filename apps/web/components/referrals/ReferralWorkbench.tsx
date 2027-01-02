"use client";
/**
 * Referral screens M16-S01 to S05 (drawings 16 and 17), through /api/referrals/proxy. A referral moves only by commands with an id that is kept until
 * the service has given a definite answer.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {badgeTone} from "../../lib/status-colours";
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import "../drawn/Dw16";
import "../drawn/Dw17";
import {StaleBanner,isStale} from "../dashboards/kit/StaleBanner";
import {RecordLink} from "../record-detail/RecordDetail";
import {DETAIL_TEXT} from "../record-detail/record-detail-text";
import {recordPath} from "../record-detail/detail-routes.mjs";
import {pageLang,serverMessage,stateLabel,refusedMessage} from "../../lib/clinical/server-message";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {EvidencePanel} from "../evidence/EvidencePanel";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import type {ReactNode} from "react";
import Link from "next/link";
import {CATALOGUE_REGISTER,DrawnOrClassic} from "../drawn-support/register/DrawnOrClassic";
import {ArrowRightLeft,Ban,CheckCheck,ChevronsDown,CircleAlert,CircleCheck,CircleX,Clock,FilePlus,FileText,FolderCheck,FolderOpen,Hourglass,Inbox,LayoutDashboard,Link2,ListChecks,MessageSquare,MousePointerClick,Printer,RefreshCw,RotateCcw,Send,ShieldCheck,TriangleAlert,Undo2,User,UserCheck,X,type LucideIcon} from "lucide-react";
import {DrawnCard,DrawnHead,DrawnTabs,ThIcon,drawn} from "../dashboards/doctor/DrawnPage";
import {referralLetterPrintPath} from "../../lib/print-bound/source-links";
import {printDocument} from "../print/PrintPreview";
import {PrintRowsButton,searchedFor} from "../drawn-support/PrintRowsButton";
import {paperAllergy} from "../consultation/prescription-doc";
import {allergyWords} from "../../lib/allergies/allergy-reading.mjs";
import {recordNumber} from "../../lib/registry/patient-search";
import {api,uuid,code,type Row,type History,type Detail,type Escalation,type Page} from "../../lib/referrals/client";
import {browserReferralIntents,type PendingIntent} from "../../lib/referrals/intents";
import styles from "./referral-workspace.module.css";
import {facilityInputToIso,Badge,FacilityDateTimeInput,Field,FormSection,FormActions,Panel,PanelAction,PatientBanner,RequiredNote,StateMessage,TabList,TabPanel,WorklistTable,InFrontDialog,useInFrontAwareConfirm} from "../dashboards/kit";
import type {Column,Tone} from "../dashboards/kit";
import {EncounterPicker,NotePicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {REFERRAL_REASONS,DOCUMENT_KIND_LABELS,TRANSPORT_MODES,isReferralReason,referralReasonLabel} from "../../lib/referrals/reason-codes";
import {DOCUMENT_KINDS} from "../../lib/referrals/document-kinds.mjs";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {joinFirstPage} from "../../lib/app-shell/first-page.mjs";
import {api as schedulingApi,type Row as AppointmentRow} from "../../lib/scheduling/client";
import {EvidenceProofPicker} from "./EvidenceProofPicker";
import {HospitalField} from "./ReceivingHospitals";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {useJsonRead} from "../dashboards/doctor/DrawnMore";
import {PatientContextBar} from "../encounters/PatientContext";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
/** M16 referrals: prepare (S02) -> authorize and send -> receiving decision (S03) -> handover (S04) -> attendance and closure (S05); S01 is the worklist of all of them.
 * The list loads when the screen opens and refreshes itself. A referral opened on one screen is carried to its next step with its patient. */
export type Screen="M16-S01"|"M16-S02"|"M16-S03"|"M16-S04"|"M16-S05";
type Locale="en"|"fr";
const I={"aria-hidden":true} as const;
const screens:{id:Screen;en:string;fr:string}[]=(["M16-S01","M16-S02","M16-S03","M16-S04","M16-S05"] as const).map(id=>({id,en:screenLabel(id,"en"),fr:screenLabel(id,"fr")}));
const dictionary={
 en:{language:"Language",refresh:"Refresh",loading:"Loading…",all:"All",subject:"Patient",recipient:"Receiving facility",
  reason:"Referral reason",summary:"Signed clinical summary",
  consent:"Patient consent",proof:"Receiving or handover proof",
  create:"Prepare referral",authorize:"Authorize referral",send:"Send referral",
  accept:"Record acceptance",reject:"Record refusal",
  transfer:"Confirm handover",attend:"Record attendance",
  close:"Close referral",cancel:"Cancel referral",
  work:"Referrals",status:"Status",time:"Created",action:"Action",line:"Refer in one screen, then follow where it is",referNew:"Refer a patient",showing:"Showing {a}–{b} of {n}",
  charts:"Referral charts",chartDirection:"Sent and received",chartUrgency:"Urgency",directionNotYet:"Not available yet: the referral list does not say which referrals were received from another hospital.",chartNone:"No referral read yet.",
  detail:"Referral",history:"History",empty:"Nothing waiting.",noMatch:"No referral matches this search.",search:"Search by patient or reason",
  invalid:"Check the marked fields.",
  uncertain:"This action is not confirmed yet. Try the same action again or check its outcome below.",
  changed:"An earlier attempt with different details is not settled. Check its outcome before sending the change.",
  localFailure:"The unconfirmed actions of this workstation could not be read. Refresh and check the list before trying again.",
  pendingTitle:"Actions not confirmed yet",reconcile:"Check outcome",attempt:"Attempt of",
  recordedOutcome:"The earlier action was recorded. Check the refreshed list.",
  retiredOutcome:"The earlier action was not recorded. You can do it again.",
  denied:"Not done: ",success:"Saved.",busy:"Working…",
  signin:"Your session has ended. Sign in again with your hospital account.",signinLink:"Sign in",forbidden:"Your role does not include referrals. Ask your administrator if you need it.",
  notRead:"The referrals could not be read. This does not mean there are none.",tryAgain:"Try again",
  noSelection:"Open a referral in the list first.",
  source:"From",to:"To",when:"When",
  withdraw:"Withdraw referral",withdrawReason:"Withdrawal reason code",reasonCol:"Reason",linkTitle:"Visit and appointment",
  encounter:"Visit",appointment:"Appointment",bind:"Link visit or appointment",noLink:"Not linked yet.",
  escalations:"Escalations",escalate:"Raise escalation",level:"Level",ack:"Acknowledge",noEsc:"No escalations.",
  urgency:"Urgency",deadline:"Reply needed by",owner:"Waiting on",attachments:"Attachments",
  rejectReason:"Refusal reason code",capacity:"Capacity code",transport:"Transport",risks:"Clinical risk codes (comma separated; empty if none)",
  outstanding:"Outstanding result codes (comma separated; empty if none)",advice:"Returned advice note",reopen:"Reopen as draft",reopenReason:"Reopen reason code",
  returned:"The receiving facility refused this referral. It is back with the referring team: reopen it or withdraw it.",recorded:"Recorded steps",
  more:"Load more",detailFailed:"This referral could not be opened: ",
  open:"Open",overdue:"Overdue",required:"This field is required.",badCode:"Use capital letters, digits and underscores.",badHash:"A fingerprint is 64 characters, digits and letters a to f.",
  badDate:"Choose a time in the future.",addAttachment:"Add attachment",removeAttachment:"Remove",document:"Signed note",kindCode:"Document type",digest:"Encounter",chooseReason:"Select a reason",recipientFromConsent:"Set by the patient consent you chose.",recipientPick:"Choose the patient consent, or choose the receiving hospital.",serverDigest:"Only signed notes can be sent. The server reads each note and calculates its fingerprint when you send.",reasonDetail:"Explain the reason in the signed summary note.",badRef:"This reference is not valid.",
  decision:"Receiving decision",request:"Clinical request",wrongState:"This step does not apply to the referral at its present status.",
  linked:"Linked",none:"None",appointmentsFail:"The appointment list could not be read.",escReason:"Escalation reason code",notSigned:"One of the chosen notes is not signed yet, so nothing was recorded. Sign it first, then try again.",openNote:"Open the note to sign it",closureProof:"Attendance proof",
  tabToSend:"To send",tabWaiting:"Awaiting reply",tabReturned:"Refused",tabAccepted:"Accepted",tabFollowup:"In follow-up",tabClosed:"Closed",
  viewNew:"New referral",viewList:"Referrals in progress",nextStep:"Continue",close2:"Close",print:"Print referral letter",printLetter:"Print the referral letter as sent",
  confirmBody:"{action}: {patient}, {reason}. Do you confirm?",consentOtherPatient:"This consent belongs to another patient. Choose the consent of the patient shown above, or change patient."},
 fr:{language:"Langue",refresh:"Actualiser",loading:"Chargement…",all:"Toutes",subject:"Patient",recipient:"Établissement receveur",
  reason:"Motif de référence",summary:"Résumé médical signé",
  consent:"Consentement du patient",proof:"Preuve de réception ou de transfert",
  create:"Préparer la référence",authorize:"Autoriser la référence",send:"Envoyer la référence",
  accept:"Enregistrer l'acceptation",reject:"Enregistrer le refus",
  transfer:"Confirmer le transfert",attend:"Enregistrer la présence",
  close:"Clore la référence",cancel:"Annuler la référence",
  work:"Références",status:"État",time:"Créée le",action:"Action",line:"Orientez en un seul écran, puis suivez où en est la référence",referNew:"Orienter un patient",showing:"Affichage {a}–{b} sur {n}",
  charts:"Graphiques des références",chartDirection:"Envoyées et reçues",chartUrgency:"Urgence",directionNotYet:"Pas encore disponible : la liste des références n'indique pas celles reçues d'un autre hôpital.",chartNone:"Aucune référence lue pour l'instant.",
  detail:"Référence",history:"Historique",empty:"Rien en attente.",noMatch:"Aucune référence ne correspond à cette recherche.",search:"Rechercher par patient ou motif",
  invalid:"Vérifiez les champs signalés.",
  uncertain:"Cette action n’est pas encore confirmée. Refaites la même action ou vérifiez son résultat ci-dessous.",
  changed:"Une tentative antérieure avec des informations différentes n’est pas réglée. Vérifiez son résultat avant d’envoyer la modification.",
  localFailure:"Les actions non confirmées de ce poste n’ont pas pu être lues. Actualisez et vérifiez la liste avant de réessayer.",
  pendingTitle:"Actions pas encore confirmées",reconcile:"Vérifier le résultat",attempt:"Tentative du",
  recordedOutcome:"L’action antérieure a été enregistrée. Vérifiez la liste actualisée.",
  retiredOutcome:"L’action antérieure n’a pas été enregistrée. Vous pouvez la refaire.",
  denied:"Non effectué : ",success:"Enregistré.",busy:"En cours…",
  signin:"Votre session est terminée. Reconnectez-vous avec votre compte hospitalier.",signinLink:"Se connecter",forbidden:"Votre rôle ne comprend pas les références. Adressez-vous à votre administrateur si vous en avez besoin.",
  notRead:"Les références n'ont pas pu être lues. Cela ne signifie pas qu'il n'y en a aucune.",tryAgain:"Réessayer",
  noSelection:"Ouvrez d'abord une référence dans la liste.",
  source:"De",to:"Vers",when:"Quand",
  withdraw:"Retirer la référence",withdrawReason:"Code du motif de retrait",reasonCol:"Motif",linkTitle:"Séjour et rendez-vous",
  encounter:"Séjour",appointment:"Rendez-vous",bind:"Lier le séjour ou le rendez-vous",noLink:"Pas encore lié.",
  escalations:"Escalades",escalate:"Déclencher une escalade",level:"Niveau",ack:"Accuser réception",noEsc:"Aucune escalade.",
  urgency:"Urgence",deadline:"Réponse attendue avant le",owner:"En attente de",attachments:"Pièces jointes",
  rejectReason:"Code du motif de refus",capacity:"Code de capacité",transport:"Transport",risks:"Codes de risque clinique (séparés par des virgules ; vide si aucun)",
  outstanding:"Codes des résultats en attente (séparés par des virgules ; vide si aucun)",advice:"Note d'avis retournée",reopen:"Rouvrir en brouillon",reopenReason:"Code du motif de réouverture",
  returned:"L'établissement receveur a refusé cette référence. Elle revient à l'équipe référente : rouvrez-la ou retirez-la.",recorded:"Étapes enregistrées",
  more:"Charger plus",detailFailed:"Cette référence n'a pas pu être ouverte : ",
  open:"Ouvrir",overdue:"En retard",required:"Ce champ est obligatoire.",badCode:"Utilisez des majuscules, des chiffres et des tirets bas.",badHash:"Une empreinte comporte 64 caractères, chiffres et lettres de a à f.",
  badDate:"Choisissez une heure future.",addAttachment:"Ajouter une pièce jointe",removeAttachment:"Retirer",document:"Note signée",kindCode:"Type de document",digest:"Consultation",chooseReason:"Choisir un motif",recipientFromConsent:"Défini par le consentement du patient choisi.",recipientPick:"Choisissez le consentement du patient, ou choisissez l’hôpital receveur.",serverDigest:"Seules les notes signées peuvent être envoyées. Le serveur lit chaque note et calcule son empreinte à l'envoi.",reasonDetail:"Expliquez le motif dans la note de résumé signée.",badRef:"Cette référence n'est pas valide.",
  decision:"Décision de réception",request:"Demande clinique",wrongState:"Cette étape ne s'applique pas à la référence dans son état actuel.",
  linked:"Lié",none:"Aucun",appointmentsFail:"La liste des rendez-vous n'a pas pu être lue.",escReason:"Code du motif d'escalade",notSigned:"Une des notes choisies n’est pas encore signée ; rien n’a été enregistré. Signez-la d’abord, puis réessayez.",openNote:"Ouvrir la note à signer",closureProof:"Preuve de présence",
  tabToSend:"À envoyer",tabWaiting:"En attente de réponse",tabReturned:"Refusées",tabAccepted:"Acceptées",tabFollowup:"En suivi",tabClosed:"Closes",
  viewNew:"Nouvelle référence",viewList:"Références en cours",nextStep:"Continuer",close2:"Fermer",print:"Imprimer la lettre de référence",printLetter:"Imprimer la lettre de référence envoyée",
  confirmBody:"{action} : {patient}, {reason}. Confirmez-vous ?",consentOtherPatient:"Ce consentement concerne un autre patient. Choisissez le consentement du patient affiché ci-dessus, ou changez de patient."}
} as const;
/** The consent rule among the referral settings; an unread list says nothing, and the service decides when the referral is saved. */
function parseConsentRule(body:unknown):{on:boolean}|null{
 const list=body&&typeof body==="object"?(body as {settings?:unknown}).settings:null;
 return Array.isArray(list)?{on:(list as {key?:unknown;value?:unknown}[]).some(x=>x?.key==="referral_consent_required"&&x.value===true)}:null;
}
type Form={patientRef:string;recipientFacility:string;reasonCode:string;summaryEncounter:string;summaryNote:string;adviceEncounter:string;
 consentProofId:string;transitionProofId:string;withdrawReason:string;encounterRef:string;appointmentRef:string;escReason:string;escLevel:string;
 urgency:string;responseDeadline:string;attachments:string;rejectReason:string;capacity:string;transport:string;risks:string;outstanding:string;advice:string;reopenReason:string};
const initial:Form={patientRef:"",recipientFacility:"",reasonCode:"",
 summaryEncounter:"",summaryNote:"",adviceEncounter:"",consentProofId:"",transitionProofId:"",withdrawReason:"",encounterRef:"",appointmentRef:"",escReason:"",escLevel:"URGENT",
 urgency:"ROUTINE",responseDeadline:"",attachments:"",rejectReason:"",capacity:"",transport:"",risks:"",outstanding:"",advice:"",reopenReason:""};
const codeList=(value:string)=>value.split(",").map(x=>x.trim()).filter(Boolean);
/** Reason, capacity and risk codes in the screen language; a list of codes is shown as names joined by " · ". */
const words=(value:string|null|undefined)=>{const parts=(value??"").split(",").map(x=>x.trim()).filter(Boolean);return parts.length?parts.map(x=>stateLabel(x,pageLang())).join(" · "):"—";};
/** Extra documents are signed notes picked from the record: encounter, note and type. */
const attachmentRows=(value:string)=>value?value.split("\n").map(line=>{const [encounterId="",noteId="",kindCode=""]=line.split(",");return {encounterId,noteId,kindCode};}):[];
const attachmentText=(rows:{encounterId:string;noteId:string;kindCode:string}[])=>rows.map(r=>[r.encounterId,r.noteId,r.kindCode].map(x=>x.replace(/[,\n]/g,"")).join(",")).join("\n");
const fill=(text:string,values:Record<string,string>)=>text.replace(/\{(\w+)\}/g,(_,k:string)=>values[k]??"");
/** Status tabs of the worklist, and the screen on which each status is worked. */
const GROUPS=[["toSend",["DRAFT","AUTHORIZED"],"M16-S02"],["waiting",["SENT"],"M16-S03"],["returned",["REJECTED"],"M16-S02"],["accepted",["ACCEPTED"],"M16-S04"],
 ["followup",["TRANSFERRED","ATTENDED"],"M16-S05"],["closed",["CLOSED","CANCELLED","WITHDRAWN"],null]] as const;
type GroupKey=(typeof GROUPS)[number][0];
const groupOf=(status:string)=>GROUPS.find(g=>(g[1] as readonly string[]).includes(status));
const FIRST_TAB:Record<Screen,"all"|GroupKey>={"M16-S01":"all","M16-S02":"toSend","M16-S03":"waiting","M16-S04":"accepted","M16-S05":"followup"};
const URGENCY:Record<string,number>={EMERGENCY:0,URGENT:1,ROUTINE:2};
/** Icons of the drawn referral tabs (FINAL-doctor.html), one per group of the app. */
const TAB_ICON:Record<GroupKey,LucideIcon>={toSend:Send,waiting:Hourglass,returned:X,accepted:CircleCheck,followup:UserCheck,closed:FolderCheck};
/** The drawn column icons, by column key. */
const COL_ICON:Record<string,LucideIcon>={patient:User,reason:MessageSquare,time:Clock,urgency:CircleAlert,status:ListChecks,deadline:Hourglass,owner:Inbox,action:MousePointerClick};
/** Drawn bar colours of the urgency chart, most urgent first. */
const URGENCY_COLOUR:Record<string,string>={EMERGENCY:"var(--danger)",URGENT:"var(--navy)",ROUTINE:"var(--chart-blue)"};
const overdue=(row:Row)=>row.status==="SENT"&&!!row.response_deadline&&Date.parse(row.response_deadline)<Date.now();
/** Most urgent first, then overdue replies, then the longest waiting. */
const byUrgency=(a:Row,b:Row)=>(URGENCY[a.urgency??""]??3)-(URGENCY[b.urgency??""]??3)||Number(overdue(b))-Number(overdue(a))||Date.parse(a.created_at)-Date.parse(b.created_at);
const urgencyTone=(u:string|null):Tone|undefined=>badgeTone(u);
/** A referral opened on one referral screen is handed to the next one in memory, never in the address. */
let carried:{id:string;expires:number}|null=null;
const takeCarried=()=>{const value=carried;carried=null;return value&&value.expires>=Date.now()?value.id:"";};
/** The drawn register of the drawing (17-insurance-referrals-transport); the working screen below stays at ?classic=1 for the steps the drawn forms cannot carry yet. */
export function ReferralWorkbench({screen}:{screen:Screen}){
 return <DrawnOrClassic id={CATALOGUE_REGISTER[screen]}><ClassicReferralWorkbench screen={screen}/></DrawnOrClassic>;
}
/**
 * Referrals: list, detail, history and every step. A command is written to a small ledger before it is sent; when the answer is lost, "reconcile"
 * asks the service what became of it.
 */
function ClassicReferralWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dictionary[lang];
 // Questions asked while a referral is open use that dialog's own bar (no stacked modal).
 const {ask,dialog,bridge}=useInFrontAwareConfirm(lang);
 const sending=useRef(false),arriving=useRef<string|null>(null);
 const [commandScope,setCommandScope]=useState("");
 const [pending,setPending]=useState<PendingIntent[]>([]);
 const [form,setForm]=useState<Form>(initial);
 // Hospital setting referral_consent_required (off by default, owner 22 December 2026): only then does a referral need the consent proof.
 const consentRequired=useJsonRead("/api/referrals/proxy/register-settings",parseConsentRule).data?.on===true;
 const [rows,setRows]=useState<Row[]>([]);
 const [selected,setSelected]=useState<Row|null>(null);
 const [history,setHistory]=useState<History[]>([]);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [stale,setStale]=useState(false);
 const [tab,setTab]=useState<string>(FIRST_TAB[screen]),[search,setSearch]=useState("");
 const [view,setView]=useState<"new"|"list">(screen==="M16-S02"?"new":"list");
 const [cursor,setCursor]=useState<string|undefined>();
 const [detail,setDetail]=useState<Detail|null>(null);
 const [escs,setEscs]=useState<Escalation[]>([]);
 const [detailState,setDetailState]=useState<"idle"|"loading"|"error">("idle");
 const [errors,setErrors]=useState<Partial<Record<keyof Form,string>>>({});
 const [appointments,setAppointments]=useState<AppointmentRow[]|null>(null),[appointmentsFailed,setAppointmentsFailed]=useState(false);
 const change=(key:keyof Form)=>(value:string)=>{setErrors(x=>({...x,[key]:undefined}));setForm(s=>({...s,[key]:value}));};
 /** The patient of the consent proof last chosen; must match the referral's patient. */
 const consentPatient=useRef("");
 /** Marks the unusable fields and reports whether the command may be sent. The service stays authoritative. */
 const check=(found:[keyof Form,boolean,string?][])=>{
  const bad=found.filter(([,ok])=>!ok);
  setErrors(Object.fromEntries(bad.map(([k,,text])=>[k,text??t.required])));
  if(bad.length)setNotice(t.invalid);
  return !bad.length;
 };
 const current=screens.find(x=>x.id===screen)!;
 /** Reads the worklist. A background refresh that fails leaves the rows and the selection as they are. */
 const onScreen=useRef<Row[]>([]);onScreen.current=rows;
 const refresh=useCallback(async(after?:string,quiet=false)=>{
  const query:Record<string,number|string>={limit:50};
  if(after)query.after=after;
  const response=await api<Page>("GET","page",{query});
  if(response.ok){
   const scope=response.commandScope??"";
   setCommandScope(scope);
   try{setPending(browserReferralIntents(scope).list());}catch{setPending([]);}
   const list=after?{rows:[...onScreen.current,...response.data.items],joined:false}:joinFirstPage(response.data.items,quiet?onScreen.current:[],50,(x:Row)=>x.id),items=list.rows;
   setRows(items);
   if(!list.joined)setCursor(response.data.nextCursor);
   setSelected(prev=>items.find(x=>x.id===prev?.id)||null);
   setState("ready");
  }else if(response.status===401){setState(stayOpen("ready","signin"));
  }else if(!quiet){
   setCommandScope("");setPending([]);setRows([]);setSelected(null);setHistory([]);setDetail(null);setEscs([]);setCursor(undefined);setNotice("");
   setState(response.status===403?"forbidden":"error");
  }
 },[]);
 // Each detail read gets an epoch and an abort signal; a reply for an earlier selection is dropped.
 const detailFence=useRef<{epoch:number;abort:AbortController|null}>({epoch:0,abort:null});
 const fenceDetail=useCallback(()=>{const f=detailFence.current;f.abort?.abort();f.epoch+=1;f.abort=null;return f.epoch;},[]);
 const loadDetail=useCallback(async(id:string)=>{
  const epoch=fenceDetail();const abort=new AbortController();detailFence.current.abort=abort;
  setDetailState("loading");
  const signal=abort.signal;
  const [d,e,h]=await Promise.all([api<Detail>("GET","detail/"+id,{signal}),api<Escalation[]>("GET","escalations/"+id,{signal}),
   api<History[]>("GET","history/"+id,{query:{limit:100},signal})]);
  if(detailFence.current.epoch!==epoch||signal.aborted)return;
  detailFence.current.abort=null;
  if(d.ok&&e.ok&&h.ok&&d.data&&d.data.id===id){setDetail(d.data);setEscs(e.data);setHistory(h.data);setDetailState("idle");}
  else{setDetail(null);setEscs([]);setDetailState("error");
   setNotice(serverMessage(!d.ok?d.error:!e.ok?e.error:!h.ok?h.error:"request_failed",lang));}
 },[lang,fenceDetail]);
 // A proof, link or reason typed for one referral is never carried to another.
 const select=useCallback((row:Row)=>{setErrors({});setNotice("");setForm(f=>({...f,transitionProofId:"",withdrawReason:"",encounterRef:"",appointmentRef:"",escReason:"",rejectReason:"",capacity:"",transport:"",risks:"",outstanding:"",advice:"",adviceEncounter:"",reopenReason:""}));setSelected(row);setHistory([]);setDetail(null);setEscs([]);void loadDetail(row.id);},[loadDetail]);
 useEffect(()=>()=>{fenceDetail();},[fenceDetail]);
 const closeSelected=()=>{fenceDetail();setDetailState("idle");setSelected(null);setDetail(null);setHistory([]);setEscs([]);setErrors({});};
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{
  const fresh=takeCarried();if(fresh)arriving.current=fresh;
  // The shared patient context: a patient opened elsewhere is referred at once, never searched for again. The visit also starts the summary.
  const handed=takeActivePatient();
  if(screen==="M16-S02"&&handed){
   setForm(s=>({...s,patientRef:handed.patient,...(handed.encounter?{encounterRef:handed.encounter,summaryEncounter:handed.encounter}:{})}));
  }
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 // The referral carried from the previous screen is opened as soon as the list holds it.
 useEffect(()=>{
  const id=arriving.current;if(!id||state!=="ready")return;
  arriving.current=null;
  const row=rows.find(r=>r.id===id);
  if(row){setTab("all");setView("list");select(row);}
 },[rows,state,select]);
 const identities=usePatientIdentities([...new Set(rows.map(r=>r.patient_ref).concat(uuid.test(form.patientRef)?[form.patientRef]:[]))]);
 const who=(id:string)=>patientLabel(identities[id],lang);
 const allergy=usePatientAllergyStatus(selected?.patient_ref??(view==="new"&&uuid.test(form.patientRef)?form.patientRef:null),lang);
 // The worklist refreshes by itself, also after a failed first read; pages added with "load more" stay.
 useAutoRefresh(()=>{if(!busy)void refresh(undefined,state==="ready");},state==="ready"||state==="error");
 useEffect(()=>{
  let live=true;setAppointments(null);setAppointmentsFailed(false);
  if(screen==="M16-S02"&&selected?.patient_ref)void schedulingApi<AppointmentRow[]>("GET","appointments",{query:{limit:100}}).then(r=>{
   if(!live)return;
   if(r.ok)setAppointments(r.data.filter(x=>x.patient_ref===selected.patient_ref));else setAppointmentsFailed(true);});
  return ()=>{live=false;};
 },[screen,selected?.patient_ref]);
 const run=async(route:string,body:object)=>{
  if(sending.current)return;
  sending.current=true;setBusy(true);setNotice("");setStale(false);
  try{
   const ledger=browserReferralIntents(commandScope);
   const intent=await ledger.begin(route,body);
   setPending(ledger.list());
   const response=await api<{status?:string}>("POST",route,{body,command:{key:intent.key,scope:commandScope}});
   if(!response.ok){
    // SY-14: the referral changed after it was opened. The refusal is definite, so the intent is closed; the latest version is shown with the banner.
    if(isStale(response.status,response.error)){
     await ledger.finish(intent.key);setPending(ledger.list());
     await refresh();if(selected)void loadDetail(selected.id);setStale(true);return;
    }
    const uncertain=response.status===0||response.status>=500;
    setNotice(response.error==="document_not_signed"?t.notSigned:uncertain?t.uncertain:refusedMessage(t.denied,response.error,lang));return;
   }
   await ledger.finish(intent.key);setPending(ledger.list());
   await refresh();if(selected)void loadDetail(selected.id);
   setNotice(response.data?.status?t.success+" "+stateLabel(response.data.status,lang)+".":t.success);
  }catch(error){setNotice(error instanceof Error&&error.message==="referral_pending_changed"?t.changed:t.localFailure);}
  finally{sending.current=false;setBusy(false);}
 };
 const reconcile=async(key:string)=>{
  if(sending.current)return;
  sending.current=true;setBusy(true);
  try{
   const ledger=browserReferralIntents(commandScope);
   const response=await api<{outcome:string}>("POST","reconcile/"+key,{body:{},command:{key,scope:commandScope}});
   if(!response.ok||!["recorded","retired"].includes(response.data?.outcome)){setNotice(t.uncertain);return;}
   await ledger.finish(key);setPending(ledger.list());await refresh();
   setNotice(response.data.outcome==="recorded"?t.recordedOutcome:t.retiredOutcome);
  }catch{setNotice(t.localFailure);}
  finally{sending.current=false;setBusy(false);}
 };
 /** A clinical commit is confirmed in a dialog that names the patient and the action. */
 const reasonText=(c:string|null|undefined)=>c&&isReferralReason(c)?referralReasonLabel(c,lang):words(c);
 /** The referral as it stands, before it is sent: said to be a draft while nobody has authorised it. */
 const print=(r:Row)=>{const patient=identities[r.patient_ref];
  printDocument({kind:"document",title:lang==="fr"?"Lettre de référence":"Referral letter",status:stateLabel(r.status,lang),warnings:r.status==="DRAFT"?[stateLabel(r.status,lang)]:undefined,record:{kind:"REFERRAL_LETTER",ref:r.id,version:r.version},
   subject:[["Patient",who(r.patient_ref)],[lang==="fr"?"N° de dossier":"Hospital number",recordNumber(r.patient_ref)],...(patient?.dob?[[lang==="fr"?"Date de naissance":"Date of birth",showTime(patient.dob,{part:"date"})] as [string,string]]:[]),["Allergies",paperAllergy(allergyWords(allergy,lang),allergy.status!=="none")]],
   sections:[{type:"text",title:t.reasonCol,text:reasonText(r.reason_code)},{type:"facts",title:t.detail,rows:[[t.status,stateLabel(r.status,lang)],[t.urgency,r.urgency?stateLabel(r.urgency,lang):"—"],[t.deadline,r.response_deadline?{text:showTime(r.response_deadline),note:overdue(r)?t.overdue:null}:"—"],[t.owner,stateLabel(r.owner_side,lang)],
    ...(detail?.lastTransitionReason?[[t.reasonCol,words(detail.lastTransitionReason)] as [string,string]]:[]),...(detail?[[t.linkTitle,detail.link?t.encounter+": "+(detail.link.encounter_ref?t.linked:t.none)+" · "+t.appointment+": "+(detail.link.appointment_ref?t.linked:t.none):t.noLink] as [string,string]]:[])]}],
   signs:"standard"},lang);
 };
 const confirmed=(action:string,danger=false)=>selected?ask({title:action,message:fill(t.confirmBody,{action,patient:who(selected.patient_ref),reason:reasonText(selected.reason_code)}),confirmLabel:action,tone:danger?"danger":"primary"}):Promise.resolve(false);
 const create=()=>{
  const deadline=new Date(facilityInputToIso(form.responseDeadline));
  const documents=attachmentRows(form.attachments);
  if(!check([["patientRef",uuid.test(form.patientRef)],["recipientFacility",uuid.test(form.recipientFacility),t.recipientPick],["consentProofId",!consentPatient.current||consentPatient.current===form.patientRef,t.consentOtherPatient],
   ["reasonCode",isReferralReason(form.reasonCode),t.chooseReason],["summaryNote",uuid.test(form.summaryEncounter)&&uuid.test(form.summaryNote)],["consentProofId",!consentRequired&&!form.consentProofId||uuid.test(form.consentProofId)],
   ["responseDeadline",!Number.isNaN(deadline.getTime())&&deadline.getTime()>Date.now(),t.badDate],
   ["attachments",documents.every(x=>uuid.test(x.encounterId)&&uuid.test(x.noteId)&&DOCUMENT_KINDS.includes(x.kindCode)),t.invalid]]))return;
  // Wrong-patient check: the dialog names the patient the referral is prepared for.
  void ask({title:t.create,message:fill(t.confirmBody,{action:t.create,patient:who(form.patientRef),reason:reasonText(form.reasonCode)}),confirmLabel:t.create,tone:"primary"}).then(ok=>{if(ok)void run("create",{patientRef:form.patientRef,recipientFacility:form.recipientFacility,
   reasonCode:form.reasonCode,consentProofId:form.consentProofId||null,
   summary:{encounterId:form.summaryEncounter,noteId:form.summaryNote},
   urgency:form.urgency,responseDeadline:deadline.toISOString(),documents});});
 };
 const action=async(name:string,label:string,external=false,danger=false)=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(external&&!check([["transitionProofId",uuid.test(form.transitionProofId)]]))return;
  if(!(await confirmed(label,danger)))return;
  void run("action/"+selected.id+"/"+name,{expectedVersion:selected.version,
   proofId:external?form.transitionProofId:null});
 };
 // The refusal does not say which note is unsigned: with further documents only the visit is opened, never a guessed note.
 const noteToSign=form.adviceEncounter&&selected?{patient:selected.patient_ref,encounter:form.adviceEncounter,note:form.advice}:{patient:form.patientRef,encounter:form.summaryEncounter,note:attachmentRows(form.attachments).length?null:form.summaryNote};
 const text=(key:keyof Form,label:string,required=false,upper=true)=><Field label={label} lang={lang} required={required} hint={upper?t.badCode:undefined} error={errors[key]}>
  <input value={form[key]} spellCheck={false} autoComplete="off" onChange={e=>change(key)(upper?e.target.value.toUpperCase():e.target.value.trim())}/></Field>;
 const proofPicker=(kind:string,label:string)=>selected&&<EvidenceProofPicker label={label} lang={lang} kind={kind} referralId={selected.id} required
  version={selected.version} value={form.transitionProofId} error={errors.transitionProofId} onChange={proof=>change("transitionProofId")(proof)}/>;
 const attachments=attachmentRows(form.attachments);
 const editAttachment=(i:number,patch:Partial<{encounterId:string;noteId:string;kindCode:string}>)=>change("attachments")(attachmentText(attachments.map((r,n)=>n===i?{...r,...patch}:r)));
 const reject=async()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!check([["transitionProofId",uuid.test(form.transitionProofId)],["rejectReason",code.test(form.rejectReason),t.badCode],["capacity",!form.capacity||code.test(form.capacity),t.badCode]])||!code.test(form.rejectReason))return;
  if(!(await confirmed(t.reject,true)))return;
  void run("action/"+selected.id+"/reject",{expectedVersion:selected.version,proofId:form.transitionProofId,
   reasonCode:form.rejectReason,capacityCode:form.capacity||null});
 };
 const accept=async()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!check([["transitionProofId",uuid.test(form.transitionProofId)],["capacity",code.test(form.capacity),t.badCode]]))return;
  if(!(await confirmed(t.accept)))return;
  void run("action/"+selected.id+"/accept",{expectedVersion:selected.version,proofId:form.transitionProofId,capacityCode:form.capacity});
 };
 const handover=async()=>{
  if(!selected){setNotice(t.noSelection);return;}
  const riskCodes=codeList(form.risks),outstandingResultCodes=codeList(form.outstanding);
  if(!check([["transitionProofId",uuid.test(form.transitionProofId)],["transport",TRANSPORT_MODES.some(m=>m.code===form.transport),t.chooseReason],["risks",riskCodes.every(x=>code.test(x)),t.badCode],["outstanding",outstandingResultCodes.every(x=>code.test(x)),t.badCode]]))return;
  if(!(await confirmed(t.transfer)))return;
  void run("action/"+selected.id+"/transfer",{expectedVersion:selected.version,proofId:form.transitionProofId,
   transportCode:form.transport,riskCodes,outstandingResultCodes});
 };
 const closeReferral=async()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!check([["advice",uuid.test(form.adviceEncounter)&&uuid.test(form.advice)]]))return;
  if(!(await confirmed(t.close)))return;
  void run("action/"+selected.id+"/close",{expectedVersion:selected.version,proofId:null,returnedAdvice:{patientRef:selected.patient_ref,encounterId:form.adviceEncounter,noteId:form.advice}});
 };
 const reopen=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!check([["reopenReason",code.test(form.reopenReason),t.badCode]]))return;
  void run("action/"+selected.id+"/reopen",{expectedVersion:selected.version,proofId:null,reasonCode:form.reopenReason});
 };
 const withdraw=async()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!check([["withdrawReason",code.test(form.withdrawReason),t.badCode]]))return;
  if(!(await confirmed(t.withdraw,true)))return;
  void run("action/"+selected.id+"/withdraw",{expectedVersion:selected.version,reasonCode:form.withdrawReason});
 };
 const bind=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  const e=form.encounterRef.trim(),a=form.appointmentRef.trim();
  if(!check([["encounterRef",!!(e||a)&&(!e||uuid.test(e))],["appointmentRef",!a||uuid.test(a),t.badRef]]))return;
  void run("link/"+selected.id,{encounterRef:e||null,appointmentRef:a||null});
 };
 const escalate=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!check([["escReason",code.test(form.escReason),t.badCode]]))return;
  void run("escalate/"+selected.id,{level:form.escLevel,reasonCode:form.escReason});
 };
 const secondary="button button-secondary";
 const needle=search.trim().toLowerCase();
 const found=[...rows].sort(byUrgency).filter(r=>!needle||[who(r.patient_ref),words(r.reason_code)].some(x=>x.toLowerCase().includes(needle)));
 const tabLabels:Record<GroupKey,string>={toSend:t.tabToSend,waiting:t.tabWaiting,returned:t.tabReturned,accepted:t.tabAccepted,followup:t.tabFollowup,closed:t.tabClosed};
 const tabs=[{key:"all",label:t.all,icon:LayoutDashboard,count:found.length},...GROUPS.map(g=>({key:g[0] as string,label:tabLabels[g[0]],icon:TAB_ICON[g[0]],count:found.filter(r=>(g[1] as readonly string[]).includes(r.status)).length}))];
 const shown=tab==="all"?found:found.filter(r=>groupOf(r.status)?.[0]===tab);
 const statusBadge=(row:Row)=><Badge tone={row.status==="REJECTED"?"urgent":["ATTENDED","ACCEPTED"].includes(row.status)?"good":["CLOSED","CANCELLED","WITHDRAWN"].includes(row.status)?undefined:"info"}>{stateLabel(row.status,lang)}</Badge>;
 const columns:Column<Row>[]=[
  {key:"patient",label:t.subject,render:row=><span className={styles.person}><User className={styles.personIcon} aria-hidden="true"/><b>{who(row.patient_ref)}</b></span>},
  {key:"reason",label:t.reasonCol,render:row=>reasonText(row.reason_code)},
  {key:"time",label:t.time,render:row=>showTime(row.created_at)},
  {key:"urgency",label:t.urgency,render:row=>row.urgency?<Badge tone={urgencyTone(row.urgency)}>{stateLabel(row.urgency,lang)}</Badge>:"—"},
  {key:"status",label:t.status,render:statusBadge},
  {key:"deadline",label:t.deadline,render:row=><>{row.response_deadline?showTime(row.response_deadline):"—"}{overdue(row)&&<Badge tone="urgent">{t.overdue}</Badge>}</>},
  {key:"owner",label:t.owner,render:row=>stateLabel(row.owner_side,lang)},
  {key:"action",label:t.action,render:row=><span className={styles.rowActions}><button type="button" className={"button-open "+styles.rowOpen} aria-haspopup="dialog" onClick={()=>select(row)}><FolderOpen {...I}/>{t.open}</button><RecordLink href={recordPath("referral",row.id)} label={DETAIL_TEXT[lang].openRecord}/></span>}];
 const urgencyCounts=Object.keys(URGENCY).map(k=>({k,n:found.filter(r=>r.urgency===k).length}));
 const urgencyMax=Math.max(1,...urgencyCounts.map(x=>x.n));
 const stepScreen=selected?groupOf(selected.status)?.[2]??null:null;
 const section=(title:string,children:ReactNode)=><Panel title={title} headingLevel={3}>{children}</Panel>;
 return <section className={styles.root} lang={lang} data-workstation-state={state}>
  <DrawnHead icon={Send} title={<span data-screen-id={screen}>{current[lang]}</span>} line={t.line} actions={<>
   {screen==="M16-S02"?<button type="button" className={"button-primary "+drawn.headAction} onClick={()=>setView("new")}><Send {...I}/>{t.referNew}</button>
    :<Link className={"button-primary "+drawn.headAction} href={screenPath("M16-S02")}><Send {...I}/>{t.referNew}</Link>}
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang}
    onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option>
   </select></label></OutsideShell></>}/>
  {state==="ready"&&<StaleBanner lang={lang} show={stale}/>}
  <div aria-live="polite">{notice&&state==="ready"&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {notice===t.notSigned&&state==="ready"&&noteToSign.patient&&noteToSign.encounter&&<p><PatientTaskLink screen="M05-S04" patient={noteToSign.patient} encounter={noteToSign.encounter} note={noteToSign.note} className="button-secondary"><FileText {...I}/>{t.openNote}</PatientTaskLink></p>}
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<StateMessage kind="login" message={t.signin} action={<a href="/login">{t.signinLink}</a>}/>}
  {state==="forbidden"&&<StateMessage kind="denied" message={t.forbidden}/>}
  {state==="error"&&<StateMessage kind="unavailable" message={t.notRead} action={<button type="button" className={secondary} onClick={()=>{setState("loading");void refresh();}}><RefreshCw {...I}/>{t.tryAgain}</button>}/>}
  {state==="ready"&&pending.length>0&&<Panel title={t.pendingTitle} tone="urgent">
   <ul className={styles.list}>{pending.map(item=><li key={item.key}>
    <span>{t.attempt} {showTime(new Date(item.created).toISOString(),{seconds:true})}</span>
    <button type="button" className={secondary} disabled={busy} onClick={()=>void reconcile(item.key)}><CheckCheck {...I}/>{t.reconcile}</button>
   </li>)}</ul>
  </Panel>}
  {state==="ready"&&screen==="M16-S02"&&<TabList tabs={[{key:"new",label:t.viewNew},{key:"list",label:t.viewList,count:rows.filter(r=>groupOf(r.status)?.[2]==="M16-S02").length}]} active={view} onChange={setView} label={current[lang]} idPrefix="rf-view"/>}
  {state==="ready"&&view==="new"&&screen==="M16-S02"&&<TabPanel idPrefix="rf-view" tabKey="new" active>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();create();}}>
    <RequiredNote lang={lang}/>
    <div><PatientContextBar idPrefix="rf" lang={lang} patient={form.patientRef} encounter="" visitRequired={false} disabled={busy}
      onChange={next=>{consentPatient.current="";setForm(s=>({...s,patientRef:next.patient,reasonCode:"",urgency:initial.urgency,responseDeadline:initial.responseDeadline,attachments:initial.attachments,consentProofId:"",recipientFacility:"",summaryEncounter:"",summaryNote:"",encounterRef:""}));setErrors({});}}/>
     {errors.patientRef&&<span className="field-error" role="alert">{errors.patientRef}</span>}</div>
    <FormSection legend={t.subject} columns={2}>
     {/* The consent list shows only the chosen patient's consents; a consent of another patient never replaces the patient. */}
     <EvidenceProofPicker label={t.consent} lang={lang} kind="PATIENT_CONSENT" referralId={null} required={consentRequired} value={form.consentProofId} error={errors.consentProofId}
      patient={uuid.test(form.patientRef)?form.patientRef:undefined}
      onChange={(proofId,proof)=>{
       if(proof&&uuid.test(form.patientRef)&&proof.patientRef.toLowerCase()!==form.patientRef.toLowerCase()){consentPatient.current=proof.patientRef.toLowerCase();change("consentProofId")("");setErrors(x=>({...x,consentProofId:t.consentOtherPatient}));return;}
       consentPatient.current=proof?proof.patientRef.toLowerCase():"";
       change("consentProofId")(proofId);if(proof){if(!uuid.test(form.patientRef))change("patientRef")(proof.patientRef);change("recipientFacility")(proof.recipientFacility);}}}/>
     {!consentRequired&&!form.consentProofId?<HospitalField id="rf-hospital" label={t.recipient+" *"} lang={lang} value={form.recipientFacility} error={errors.recipientFacility} onChange={change("recipientFacility")}/>
      :<Field label={t.recipient} lang={lang} required error={errors.recipientFacility}><output aria-live="polite">{uuid.test(form.recipientFacility)?t.recipientFromConsent:t.recipientPick}</output></Field>}
    </FormSection>
    <FormSection legend={t.request} columns={2}>
     <Field label={t.reason} lang={lang} required hint={t.reasonDetail} error={errors.reasonCode}><select value={form.reasonCode} onChange={e=>change("reasonCode")(e.target.value)}>
      <option value="">{t.chooseReason}</option>{REFERRAL_REASONS.map(r=><option key={r.code} value={r.code}>{r[lang]}</option>)}</select></Field>
     <Field label={t.urgency} lang={lang} required><select value={form.urgency} onChange={e=>change("urgency")(e.target.value)}>
      {Object.keys(URGENCY).reverse().map(v=><option key={v} value={v}>{stateLabel(v,lang)}</option>)}</select></Field>
     <Field label={t.deadline} lang={lang} required error={errors.responseDeadline}><FacilityDateTimeInput required lang={lang} value={form.responseDeadline} onChange={v=>change("responseDeadline")(v)}/></Field>
     <div className={styles.wide}><FormSection legend={t.summary} columns={2}>
      <EncounterPicker id="rf-summary-encounter" lang={lang} patient={form.patientRef} value={form.summaryEncounter} onChange={v=>{change("summaryEncounter")(v);change("summaryNote")("");}}/>
      <NotePicker id="rf-summary-note" lang={lang} label={t.summary} patient={form.patientRef} encounter={form.summaryEncounter} value={form.summaryNote} onChange={change("summaryNote")}/>
      {errors.summaryNote&&<span className="field-error field-wide" role="alert">{errors.summaryNote}</span>}
      <p className="field-hint field-wide">{t.serverDigest}</p>
     </FormSection></div>
    </FormSection>
    <FormSection legend={t.attachments} columns={2}>
     {attachments.map((x,i)=><FormSection key={i} legend={t.attachments+" "+(i+1)}>
      <EncounterPicker id={"rf-doc-encounter-"+i} lang={lang} label={t.digest} patient={form.patientRef} value={x.encounterId} onChange={v=>editAttachment(i,{encounterId:v,noteId:""})}/>
      <NotePicker id={"rf-doc-note-"+i} lang={lang} label={t.document} patient={form.patientRef} encounter={x.encounterId} value={x.noteId} onChange={v=>editAttachment(i,{noteId:v})}/>
      <Field label={t.kindCode} lang={lang} required><select value={x.kindCode} onChange={e=>editAttachment(i,{kindCode:e.target.value})}>
       <option value="">{t.chooseReason}</option>{DOCUMENT_KINDS.filter(k=>k!=="CLINICAL_SUMMARY").map(k=><option key={k} value={k}>{DOCUMENT_KIND_LABELS[k]?.[lang]??k}</option>)}</select></Field>
      <div className={styles.actions}><button className={secondary} type="button" onClick={()=>change("attachments")(attachmentText(attachments.filter((_,n)=>n!==i)))}><Ban {...I}/>{t.removeAttachment}</button></div>
     </FormSection>)}
     {errors.attachments&&<span className="field-error field-wide" role="alert">{errors.attachments}</span>}
     <div className={styles.wide+" "+styles.actions}><button className={secondary} type="button"
      disabled={attachments.length>=19||!uuid.test(form.patientRef)}
      onClick={()=>change("attachments")(attachmentText([...attachments,{encounterId:"",noteId:"",kindCode:""}]))}><FilePlus {...I}/>{t.addAttachment}</button></div>
    </FormSection>
    <FormActions primary={t.create} icon={<FilePlus {...I}/>} busy={busy} busyLabel={t.busy}/>
   </form>
  </TabPanel>}
  {view==="new"&&state==="ready"&&screen==="M16-S02"&&<EvidencePanel module="M16" lang={lang}/>}
  {state==="ready"&&view==="list"&&<div className={styles.tabBar}>
   <DrawnTabs tabs={tabs} active={tab} onChange={k=>setTab(k as typeof tab)} label={t.work} idPrefix="rf-list"/>
   <input id="rf-search" className={drawn.search+" "+styles.topSearch} type="search" value={search} autoComplete="off" placeholder={t.search} aria-label={t.search} onChange={e=>setSearch(e.target.value)}/>
  </div>}
  {state==="ready"&&view==="list"&&<DrawnCard icon={Send} title={t.work} titleId="rf-list-h" actions={<>
   <PrintRowsButton lang={lang} disabled={!shown.length} make={()=>({title:t.work,filters:[tab!=="all"&&tabLabels[tab as GroupKey],searchedFor(search,lang)],
    warnings:[cursor&&(lang==="fr"?"Seules les "+rows.length+" premières références ont été lues.":"Only the first "+rows.length+" referrals were read.")],
    cols:[t.subject,t.reasonCol,t.time,t.urgency,t.status,t.deadline,t.owner],
    rows:shown.map(r=>[{text:who(r.patient_ref),strong:true},reasonText(r.reason_code),showTime(r.created_at),r.urgency?{text:stateLabel(r.urgency,lang),tone:r.urgency==="EMERGENCY"?"critical" as const:undefined}:"—",stateLabel(r.status,lang),
     {text:r.response_deadline?showTime(r.response_deadline):"—",...(overdue(r)?{tone:"critical" as const,note:t.overdue}:{})},stateLabel(r.owner_side,lang)])})}/>
   <PanelAction icon={RefreshCw} onClick={()=>void refresh()}>{t.refresh}</PanelAction></>}>
   <TabPanel idPrefix="rf-list" tabKey={tab} active>
    <p className={drawn.count+" "+styles.showing} aria-live="polite">{t.showing.replace("{a}",shown.length?"1":"0").replace("{b}",String(shown.length)).replace("{n}",String(found.length))}</p>
    {!shown.length?<StateMessage kind="empty" message={needle?t.noMatch:t.empty}/>:
    <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
     <caption className="visually-hidden">{t.work}</caption>
     <thead><tr>{columns.map(col=><th key={col.key} scope="col"><ThIcon icon={COL_ICON[col.key]??ListChecks}/>{col.label}</th>)}</tr></thead>
     <tbody>{shown.map(row=><tr key={row.id} data-tone={row.urgency==="EMERGENCY"||overdue(row)?"urgent":undefined}>
      {columns.map((col,i)=><td key={col.key} data-label={col.label} data-primary={i===0?"":undefined} data-action={col.key==="action"?"":undefined}>{col.render(row)}</td>)}</tr>)}</tbody>
    </table></div>}
    {cursor&&<div className={styles.actions}><button className={secondary} type="button" disabled={busy} onClick={()=>void refresh(cursor)}><ChevronsDown {...I}/>{t.more}</button></div>}
   </TabPanel>
  </DrawnCard>}
  {state==="ready"&&view==="list"&&<section className={styles.charts} aria-label={t.charts} data-referral-charts="">
   <div className={styles.chart} data-phase="not-connected"><h3 className={styles.chartTitle}><ArrowRightLeft {...I}/>{t.chartDirection}</h3><p className={styles.chartEmpty}>{t.directionNotYet}</p></div>
   <div className={styles.chart}><h3 className={styles.chartTitle}><TriangleAlert {...I}/>{t.chartUrgency}</h3>
    {found.length?<dl className={styles.bars}>{urgencyCounts.map(({k,n})=><div key={k} className={styles.bar}><dt>{stateLabel(k,lang)}</dt>
     <dd className={styles.barTrack}><span className={styles.barFill} style={{width:Math.round(100*n/urgencyMax)+"%",background:URGENCY_COLOUR[k]}}/></dd><dd className={styles.barValue}>{n}</dd></div>)}</dl>
     :<p className={styles.chartEmpty}>{t.chartNone}</p>}</div>
  </section>}
  {state==="ready"&&view==="list"&&!selected&&screen!=="M16-S01"&&<StateMessage kind="empty" message={t.noSelection}/>}
  {/* The chosen referral (detail, next step, forms and history) opens in front of the worklist, not below it. */}
  <InFrontDialog open={state==="ready"&&view==="list"&&selected!==null} onClose={closeSelected} lang={lang} busy={busy} size="wide" icon={FolderOpen}
   title={selected?reasonText(selected.reason_code):t.detail} description={selected?who(selected.patient_ref):undefined}>
  {selected&&<>
   {bridge}
   <div aria-live="polite">{notice&&detailState!=="error"&&<p className={styles.notice} role="status">{notice}</p>}</div>
   <PatientBanner name={who(selected.patient_ref)} demographics={reasonText(selected.reason_code)} allergy={allergy} lang={lang}/>
   <Panel title={t.detail}>
    <dl className={styles.facts}>
     <div><dt>{t.status}</dt><dd>{statusBadge(selected)}</dd></div>
     <div><dt>{t.urgency}</dt><dd>{selected.urgency?<Badge tone={urgencyTone(selected.urgency)}>{stateLabel(selected.urgency,lang)}</Badge>:"—"}</dd></div>
     <div><dt>{t.deadline}</dt><dd>{selected.response_deadline?showTime(selected.response_deadline):"—"}{overdue(selected)&&<Badge tone="urgent">{t.overdue}</Badge>}</dd></div>
     <div><dt>{t.owner}</dt><dd>{stateLabel(selected.owner_side,lang)}</dd></div>
     {detail?.lastTransitionReason&&<div><dt>{t.reasonCol}</dt><dd>{words(detail.lastTransitionReason)}</dd></div>}
     {detail&&<div><dt>{t.linkTitle}</dt><dd>{detail.link?t.encounter+": "+(detail.link.encounter_ref?t.linked:t.none)+" · "+t.appointment+": "+(detail.link.appointment_ref?t.linked:t.none):t.noLink}</dd></div>}
    </dl>
    {(()=>{const href=referralLetterPrintPath(selected.id,selected.status);return href?<div className={styles.actions}><a className={secondary} href={href}><Printer {...I}/>{t.printLetter}</a></div>:null;})()}
    {detailState==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
    {detailState==="error"&&<div role="alert"><StateMessage kind="unavailable" message={t.detailFailed+notice} action={<button type="button" className={secondary} onClick={()=>void loadDetail(selected.id)}><RefreshCw {...I}/>{t.tryAgain}</button>}/></div>}
    {stepScreen&&stepScreen!==screen&&<div className={styles.actions}><Link href={screenPath(stepScreen)} onClick={event=>{if(!event.defaultPrevented&&event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey)carried={id:selected.id,expires:Date.now()+60_000};}}><ArrowRightLeft {...I}/>{t.nextStep}: {screenLabel(stepScreen,lang)}</Link></div>}
   </Panel>

   {screen==="M16-S02"&&<>
    {["DRAFT","AUTHORIZED"].includes(selected.status)&&<div className={styles.actions}>
     {selected.status==="DRAFT"&&<button type="button" disabled={busy} onClick={()=>void action("authorize",t.authorize)}><ShieldCheck {...I}/>{t.authorize}</button>}
     {selected.status==="AUTHORIZED"&&<button type="button" disabled={busy} onClick={()=>void action("send",t.send)}><Send {...I}/>{t.send}</button>}
     <button className="button button-danger" type="button" disabled={busy} onClick={()=>void action("cancel",t.cancel,false,true)}><Ban {...I}/>{t.cancel}</button>
     <button className={secondary} type="button" aria-haspopup="dialog" onClick={()=>print(selected)}><Printer {...I}/>{t.print}</button>
    </div>}
    {selected.status==="REJECTED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();reopen();}}>
     <FormSection legend={t.reopen} note={t.returned}>{text("reopenReason",t.reopenReason,true)}</FormSection>
     <FormActions primary={t.reopen} icon={<RotateCcw {...I}/>} busy={busy} busyLabel={t.busy}/></form>}
    {["AUTHORIZED","SENT","REJECTED"].includes(selected.status)&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void withdraw();}}>
     <FormSection legend={t.withdraw}>{text("withdrawReason",t.withdrawReason,true)}
      <div className={styles.actions}><button className="button button-danger" type="submit" disabled={busy}><Undo2 {...I}/>{t.withdraw}</button></div></FormSection></form>}
    {detail&&!detail.link&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();bind();}}>
     <FormSection legend={t.linkTitle} columns={2}>
      <div><EncounterPicker id="rf-encounter" patient={selected.patient_ref} lang={lang} label={t.encounter} value={form.encounterRef} onChange={change("encounterRef")}/>
       {errors.encounterRef&&<span className="field-error" role="alert">{errors.encounterRef}</span>}</div>
      <div><Field label={t.appointment} lang={lang} error={errors.appointmentRef}><select value={form.appointmentRef} disabled={!appointments} onChange={e=>change("appointmentRef")(e.target.value)}>
        <option value="">{t.none}</option>
        {appointments?.map(x=><option key={x.id} value={x.id}>{stateLabel(x.status,lang)} · {showTime(x.created_at)}</option>)}</select></Field>
       {appointmentsFailed&&<StateMessage kind="unavailable" message={t.appointmentsFail}/>}</div>
      <div className={styles.wide+" "+styles.actions}><button className={secondary} type="submit" disabled={busy}><Link2 {...I}/>{t.bind}</button></div>
     </FormSection></form>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();escalate();}}>
     <FormSection legend={t.escalate} columns={2}>
      <Field label={t.level} lang={lang} required><select value={form.escLevel} onChange={e=>change("escLevel")(e.target.value)}>
       {["URGENT","EMERGENCY"].map(v=><option key={v} value={v}>{stateLabel(v,lang)}</option>)}</select></Field>
      {text("escReason",t.escReason,true)}
      <div className={styles.wide+" "+styles.actions}><button className={secondary} type="submit" disabled={busy}><TriangleAlert {...I}/>{t.escalate}</button></div>
     </FormSection></form>
   </>}
   {screen==="M16-S03"&&(selected.status!=="SENT"?<StateMessage kind="empty" message={t.wrongState}/>:
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void accept();}}><RequiredNote lang={lang}/>
     <FormSection legend={t.decision} columns={2}>
      {proofPicker("RECEIVING_DECISION",t.proof)}
      {text("capacity",t.capacity,true)}
      {text("rejectReason",t.rejectReason)}
     </FormSection>
     <FormActions primary={t.accept} icon={<CircleCheck {...I}/>} busy={busy} busyLabel={t.busy}
      secondary={<button className="button button-danger" type="button" disabled={busy||!form.rejectReason} onClick={()=>void reject()}><CircleX {...I}/>{t.reject}</button>}/></form>)}
   {screen==="M16-S04"&&(selected.status!=="ACCEPTED"?<StateMessage kind="empty" message={t.wrongState}/>:
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void handover();}}><RequiredNote lang={lang}/>
     <FormSection legend={t.transfer} columns={2}>
      {proofPicker("HANDOVER_RECEIPT",t.proof)}
      <Field label={t.transport} lang={lang} required error={errors.transport}><select value={form.transport} onChange={e=>change("transport")(e.target.value)}>
       <option value="">{t.chooseReason}</option>{TRANSPORT_MODES.map(m=><option key={m.code} value={m.code}>{m[lang]}</option>)}</select></Field>
      {text("risks",t.risks)}
      {text("outstanding",t.outstanding)}
     </FormSection>
     <FormActions primary={t.transfer} icon={<ArrowRightLeft {...I}/>} busy={busy} busyLabel={t.busy}/></form>)}
   {screen==="M16-S05"&&<>
    {!["TRANSFERRED","ATTENDED"].includes(selected.status)&&<StateMessage kind="empty" message={t.wrongState}/>}
    {selected.status==="TRANSFERRED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void action("attend",t.attend,true);}}>
     <FormSection legend={t.attend}>{proofPicker("FOLLOWUP_VERIFICATION",t.closureProof)}</FormSection>
     <FormActions primary={t.attend} icon={<UserCheck {...I}/>} busy={busy} busyLabel={t.busy}/></form>}
    {selected.status==="ATTENDED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void closeReferral();}}>
     <FormSection legend={t.close}>
      <EncounterPicker id="rf-advice-encounter" lang={lang} patient={selected.patient_ref} value={form.adviceEncounter} onChange={v=>{change("adviceEncounter")(v);change("advice")("");}}/>
      <NotePicker id="rf-advice-note" lang={lang} label={t.advice} patient={selected.patient_ref} encounter={form.adviceEncounter} value={form.advice} onChange={change("advice")}/>
      {errors.advice&&<span className="field-error" role="alert">{errors.advice}</span>}
      <p className="field-hint">{t.serverDigest}</p>
     </FormSection>
     <FormActions primary={t.close} icon={<FolderCheck {...I}/>} busy={busy} busyLabel={t.busy}/></form>}
   </>}

   {detail&&section(t.escalations,!escs.length?<StateMessage kind="empty" message={t.noEsc}/>:<ul className={styles.list}>{escs.map(x=><li key={x.id}>
    <span><Badge tone={urgencyTone(x.level)}>{stateLabel(x.level,lang)}</Badge>{words(x.reason_code)}</span>
    {x.acknowledged_at?<span>{showTime(x.acknowledged_at)}</span>:
     <button className={secondary} type="button" disabled={busy} onClick={()=>void run("ack/"+x.id,{})}><CheckCheck {...I}/>{t.ack}</button>}</li>)}</ul>)}
   {detail&&(detail.attachments.length>0||detail.stepDetails.length>0)&&section(t.recorded,<>
    {detail.attachments.length>0&&<ul className={styles.list}>{detail.attachments.map(x=><li key={x.document_ref}><span>{t.attachments}: {words(x.kind_code)}</span></li>)}</ul>}
    {detail.stepDetails.length>0&&<ul className={styles.list}>{detail.stepDetails.map(x=><li key={x.version}><span>
     {x.capacity_code&&<>{t.capacity}: {words(x.capacity_code)}</>}
     {x.transport_code&&<>{t.transport}: {words(x.transport_code)} · {t.risks}: {words(x.risk_codes)} · {t.outstanding}: {words(x.outstanding_result_codes)}</>}
     {x.returned_advice_sha256&&<>{t.advice}: {t.linked}</>}</span></li>)}</ul>}</>)}
   {history.length>0&&section(t.history,
    <WorklistTable caption={t.history} rows={history} rowKey={h=>String(h.version)} columns={[
     {key:"when",label:t.when,render:h=>showTime(h.occurred_at)},
     {key:"from",label:t.source,render:h=>h.from_status==="NONE"?t.none:stateLabel(h.from_status,lang)},
     {key:"to",label:t.to,render:h=>stateLabel(h.to_status,lang)},
     {key:"reason",label:t.reasonCol,render:h=>words(h.reason_code)}]}/>)}
  </>}
  </InFrontDialog>
  {dialog}
 </section>;
}
