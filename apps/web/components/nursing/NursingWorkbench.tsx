"use client";
/** Nursing screens M10-S01 to S05 (drawings 3 and 14): tasks, plans, rounds and handover, through /api/nursing/proxy. */
// The drawing's own sheet first, so this page's overrides come after it.
import {SIGN_IN_AGAIN,useForgetOnNewPerson} from "../../lib/ui/forget-on-new-person";
import {DateInput} from "../ui/DateInput";
import {useModuleOn} from "../../lib/app-shell/viewer-access";
import {WordIcon} from "../ui/WordIcon";
import "../drawn/Dw3";
import "../drawn/Dw14";
import {uuidV4} from "../../lib/uuid";
import {answerCode,sameCommand} from "../../lib/answer-lost";
import {serverMessage,stateLabel,refusedWith} from "../../lib/clinical/server-message";
import {refusal} from "../../lib/nursing/task-direction";
import {handoverRefusal} from "./handover-records.mjs";
import {containDialogFocus} from "../../lib/ui/dialog";

import {screenPath,screenIdForHref} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState,refusalTitle} from "../app-shell/RefusalState";
import {isOutage,UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useRef,useState,type FormEvent,type ReactNode} from "react";
import {FacilityDateTimeInput,Field,FormActions,FormSection,InFrontDialog,PatientBanner,RequiredNote,StateMessage,TabList,TabPanel,facilityInputToIso,useConfirmDialog} from "../dashboards/kit";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {patientLabel,usePatientIdentities,WardPicker} from "../shared-pickers/pickers";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../lib/allergies/allergy-reading.mjs";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import actions from "../shared-pickers/actions.module.css";
import {Activity,ChevronRight,Ban,Check,ClipboardCheck,CircleAlert,CircleCheck,Eraser,Eye,FilePen,FileText,History,Inbox,LayoutGrid,ListChecks,MessagesSquare,Pencil,Pill,Plus,Printer,Search,TriangleAlert,Undo2,RefreshCw,Save,Send,Trash2,UserPlus,X} from "lucide-react";
import styles from "./nursing-workspace.module.css";
import {cx,ChartCard,ChartGrid,DrawnHead,ListTools,NotYet,PrintRow,SortHead,kit,listClass,listIn,matches,printButton,ofText,headAction,ListFoot,usePages} from "./NurseKit";
import {Dw3Page} from "./Dw3Page";
import {Ring,type ChartRow} from "../dashboards/nurse/NurseCharts";
import {NursingTaskRules} from "./NursingTaskRules";
import {NurseNewTask} from "./NurseNewTask"; // NURSE TOTAL REPLACEMENT
// <total-nurse-3> begin: the drawn full Write handover page replaces the side panel for the nurse
import {NurseWriteHandover} from "./NurseWriteHandover";
// <total-nurse-3> end
import {printNurse,printNurseList} from "./NursePrintSheet";
import {ReceiverOptions} from "./ReceiverOptions";
import {PrintRowsButton,searchedFor} from "../drawn-support/PrintRowsButton";
import {nursingStaff} from "../../lib/nursing/handover-receivers";
import {ReportIncident} from "../profile/ReportIncident";
import {useSidebarRoutes} from "../app-shell/ShellControls";
import {TaskAssignment} from "./TaskAssignment";
import {NurseTasksList,initials} from "./NurseTasksList";
import {NurseHandoverRound,senderOf} from "./NurseHandoverRound";
import {WardNotes} from "../wards-maternity/WardScreens";
import d2 from "./nurse-drawn-2.module.css";
import {DetailPanel} from "../ui/DetailPanel";
import {HandoverCarryOver,HandoverCarryOverSummary,carryOverWords,type CarryOverSelection} from "./HandoverCarryOver";
import {fullAddress,linkAddress} from "../../lib/patient-context/plain-address.ts";
import {NURSING_REASONS,isNursingReason,type ReasonContext} from "../../lib/nursing/reason-codes";
/**
 * M10 nursing screens M10-S01..S05 on the EXISTING canonical routes (GATED BUILD, Issue #71: disabled by default, fail closed).
 * Talks only to the same-origin BFF /api/nursing/proxy; no tenant, facility, actor or status is ever sent. The server answers
 * 503 module_not_authorized until the module is explicitly authorized; this screen then shows a plain refusal and offers no action.
 * No clinical content is built in: policies, categories, reason sets and wording are governed configuration or clinician-entered.
 */
export type Screen="M10-S01"|"M10-S02"|"M10-S03"|"M10-S04"|"M10-S05";
type Locale="en"|"fr";
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const HANDOFF="synq.m10.worklist.encounter";
const dict={
 en:{hoNotesTitle:"Shift handover: notes to accept",hoNightTitle:"Night shift handover: notes to accept",hoFrom:"From",hoState:"State",hoAction:"Action",hoSearch:"Search patient or note",writeHandover:"Write handover",
  tWaiting:"Waiting for me",tUnstable:"Unstable patients",tSentOpen:"Sent, not accepted",tAccepted:"Accepted",tilesLabel:"Handover figures",noFigure:"No list yet",
  hoForMe:"For me",hoSentByMe:"Sent by me",hoHistory:"History",hoTabs:"Handover lists",hoList:"Handovers",hoNumber:"Number",hoShift:"Shift",hoTo:"To",hoForWard:"For the next shift of your ward",hoLate:"Late: nobody has accepted it",hoNextShift:"Next shift of the ward",hoTakenBy:"Accepted by",hoPatients:"Patients",hoProgress:"Progress",hoOpen:"Open",me:"Me",
  stWritten:"Written",stSent:"Sent",stRead:"Read",stAccepted:"Accepted",
  historyNotYet:"The history of past handovers is not listed yet: the service has no list of them.",sendBackTitle:"Send this note back",withdrawTitle:"Withdraw this handover",sentWaiting:"Sent by you, waiting to be accepted",sendBackReason:"Reason",chooseReasonFirst:"Choose a reason first.",
  dTasks:"Tasks",reportIncident:"Report incident",dHandover:"Handover",accept:"Accept",sendBack:"Send back",notesToAccept:"Notes to accept",acceptSub:"Accept each note, or send it back with a reason",sheetTitle:"Handover sheet",colNote:"Note",colReceived:"Received",colState:"State",waitingAccept:"Waiting",
  sub01:"What you must do, and what you asked others to do",sub04:"Pass your patients safely to the next shift. Nothing is handed over until the receiver accepts it.",kForMe:"For me",kToVerify:"To verify",kMissed:"Missed",kDone:"Completed",byState:"Tasks by state",byPerson:"Tasks by person",allTasks:"All",inboxSub:"Accept each note, or send it back with a reason",printSheet:"Print handover sheet",
  openTask:"Open task",context:"Selected patient",start:"Tasks are listed most urgent first. Open a task to carry its patient into the care plan or the task.",loading:"Loading…",unsaved:"You have unsaved changes. Use the action for this form to save them before leaving.",discardTitle:"Leave these changes?",keep:"Keep editing",discard:"Discard changes and continue",clear:"Clear form",noContext:"No patient is selected. Open a task from the worklist, or choose the patient below.",language:"Language",gated:"Clinical use is not certified. Nursing actions require independent hospital authorization.",
  ok:"Saved.",refused:"Action refused: ",invalid:"Check the entered values.",
  ward:"Ward",patient:"Patient",task:"Care task",assignee:"Assigned nurse",receiver:"Receiving nurse",
  empty:"No task is waiting.",overdue:"Overdue",onTime:"on time",due:"Due",status:"Status",priority:"Priority",assigned:"Assigned to",category:"Category",open:"Open care plan",
  s01:"Ward nursing worklist",s02:"Nursing care plan",s03:"Nursing task execution",s04:"Shift handover",s05:"Care plan review",
  title:"Title",goals:"Goals (one per line)",activities:"Interventions (one per line, entered by the nurse)",frequency:"Frequency (text)",reviewDate:"Review date",
  createDraft:"Create draft",publish:"Publish care plan",proposeRevision:"Propose revision",revisions:"Revision history (nothing is overwritten)",
  perform:"Record task outcome",note:"Note (optional)",notDone:"Cannot do",reasonCode:"Reason",verify:"Verify (independent)",assign:"Assign",cancel:"Cancel task",events:"Task history",
  mine:"My open tasks",toVerify:"Awaiting verification",situation:"Situation",background:"Background",assessment:"Assessment",recommendation:"Recommendation",
  submit:"Submit handover",inbox:"My handover inbox",acknowledge:"Acknowledge handover",reject:"Reject",newHandover:"New handover",handoverNote:"A handover is complete only after the designated receiving nurse acknowledges it.",
  pickInpatient:"Patient in a bed on this ward",select:"Select",chooseWard:"Choose a ward, then the patient.",noInpatient:"No patient holds a bed on this ward.",bed:"Bed",patientName:"Patient",chosenPatient:"Patient from the worklist",changePatient:"Change patient",chosenTask:"Task from the worklist",chooseTask:"Choose a task",
  plans:"Care plans of this stay",noPlans:"No care plan for this stay yet.",choosePlan:"Choose a care plan",saveDraft:"Save draft changes",planDetails:"Care plan content",targetDate:"Target date for these goals",currentContent:"Plan content",created:"created",
  newTask:"New care task",newTaskBtn:"New task",taskPolicy:"Task category",categoryName:"Category name",taskDescription:"Task description",dueAt:"Due date and time",carePlanLink:"Care plan (optional)",createTask:"Create task",noPolicy:"The hospital has not set up task categories yet, so tasks cannot be created. Ask the administrator.",
  routine:"Routine",urgent:"Urgent",asap:"As soon as possible",stat:"Immediate",outcome:"Outcome",assignment:"Assignment and cancellation",unassigned:"Not assigned",isAssigned:"Assigned",critical:"Critical",needsCheck:"Needs independent verification",escalated:"Escalated",
  refHint:"The staff list could not be loaded. Enter the staff reference issued by the hospital.",openTasks:"Outstanding tasks to hand over",noOpenTasks:"No open task for this stay.",sent:"Handovers of this stay",noHandovers:"No handover is waiting for you.",noSent:"No handover recorded for this stay.",withdraw:"Withdraw",submittedAt:"Submitted",
  wholeWard:"Whole ward",seeOpenTasks:"Open tasks",reviewQueue:"Plans waiting for publication or review",noReview:"No plan is waiting.",openPlan:"Open plan",closePlan:"Close the care plan",complete:"Complete plan",cancelPlan:"Cancel plan",
  approve:"Approve revised plan",pending:"Pending revision",decisionReason:"Decision reason",noPending:"No revision is waiting for review.",retry:"Try again",roleRefused:"Your role does not allow this step. Your entries and the selected patient are kept.",noRole:"Your role cannot do this step.",chooseReason:"Choose a reason",staffDown:"The staff directory is unavailable, so a colleague cannot be chosen now. Nothing is lost; try again.",noStaff:"No colleague with a sign-in is listed in the staff directory.",policyWhere:"Task category rules are set on the Care plan review screen.",confirm:"{action} for {name}?",badAnswer:"The answer could not be read. Check the list before trying again.",tabs:"Task lists",tabWard:"Ward tasks",noVerify:"No task is waiting for verification.",wardFirst:"Choose a ward to see its tasks.",search:"Search patient, category or task",openFor:"Open for this patient",chart:"Patient chart",vitals:"Vital signs",mar:"Medication chart",print:"Print handover",colleague:"Choose a colleague"},
 fr:{hoNotesTitle:"Transmission de l’équipe : notes à accepter",hoNightTitle:"Transmission de nuit : notes à accepter",hoFrom:"De",hoState:"État",hoAction:"Action",hoSearch:"Chercher un patient ou une note",writeHandover:"Écrire la transmission",
  tWaiting:"À accepter",tUnstable:"Patients instables",tSentOpen:"Envoyées, non acceptées",tAccepted:"Acceptées",tilesLabel:"Chiffres des transmissions",noFigure:"Pas encore de liste",
  hoForMe:"Pour moi",hoSentByMe:"Envoyées par moi",hoHistory:"Historique",hoTabs:"Listes de transmissions",hoList:"Transmissions",hoNumber:"Numéro",hoShift:"Équipe",hoTo:"À",hoForWard:"Pour la relève de votre service",hoLate:"En retard : personne ne l’a acceptée",hoNextShift:"Relève du service",hoTakenBy:"Acceptée par",hoPatients:"Patients",hoProgress:"Avancement",hoOpen:"Ouvrir",me:"Moi",
  stWritten:"Écrite",stSent:"Envoyée",stRead:"Lue",stAccepted:"Acceptée",
  historyNotYet:"L’historique des transmissions n’est pas encore listé : le service n’en a pas la liste.",sendBackTitle:"Renvoyer cette note",withdrawTitle:"Retirer cette transmission",sentWaiting:"Envoyées par vous, en attente d’acceptation",sendBackReason:"Motif",chooseReasonFirst:"Choisissez d’abord un motif.",
  dTasks:"Tâches",reportIncident:"Déclarer un incident",dHandover:"Transmissions",accept:"Accepter",sendBack:"Renvoyer",notesToAccept:"Notes à accepter",acceptSub:"Acceptez chaque note ou renvoyez-la avec un motif",sheetTitle:"Fiche de transmission",colNote:"Note",colReceived:"Reçue",colState:"État",waitingAccept:"En attente",
  sub01:"Ce que vous devez faire et ce que vous avez demandé",sub04:"Transmettez vos patients en sécurité. Rien n'est transmis avant acceptation.",kForMe:"Pour moi",kToVerify:"À vérifier",kMissed:"En retard",kDone:"Terminées",byState:"Tâches par état",byPerson:"Tâches par personne",allTasks:"Toutes",inboxSub:"Acceptez chaque note, ou renvoyez-la avec un motif",printSheet:"Imprimer la fiche de transmission",
  openTask:"Ouvrir la tâche",context:"Patient sélectionné",start:"Les tâches sont classées de la plus urgente à la moins urgente. Ouvrez une tâche pour emporter son patient vers le plan de soins ou la tâche.",loading:"Chargement…",unsaved:"Des modifications ne sont pas enregistrées. Utilisez l’action du formulaire pour les enregistrer avant de quitter.",discardTitle:"Quitter ces modifications ?",keep:"Continuer la saisie",discard:"Abandonner et continuer",clear:"Effacer le formulaire",noContext:"Aucun patient n’est sélectionné. Ouvrez une tâche de la liste ou choisissez le patient ci-dessous.",language:"Langue",gated:"L’utilisation clinique n’est pas certifiée. Les actions infirmières nécessitent une autorisation hospitalière indépendante.",
  ok:"Enregistré.",refused:"Action refusée : ",invalid:"Vérifiez les valeurs saisies.",
  ward:"Service",patient:"Patient",task:"Tâche de soins",assignee:"Infirmier assigné",receiver:"Infirmier destinataire",
  empty:"Aucune tâche en attente.",overdue:"En retard",onTime:"dans les temps",due:"Échéance",status:"État",priority:"Priorité",assigned:"Assigné à",category:"Catégorie",open:"Ouvrir le plan de soins",
  s01:"Liste de travail infirmière du service",s02:"Plan de soins infirmiers",s03:"Exécution des tâches infirmières",s04:"Transmission de relève",s05:"Revue du plan de soins",
  title:"Titre",goals:"Objectifs (un par ligne)",activities:"Interventions (une par ligne, saisies par l'infirmier)",frequency:"Fréquence (texte)",reviewDate:"Date de revue",
  createDraft:"Créer un brouillon",publish:"Publier le plan de soins",proposeRevision:"Proposer une révision",revisions:"Historique des révisions (rien n'est écrasé)",
  perform:"Enregistrer le résultat de la tâche",note:"Note (facultative)",notDone:"Impossible à faire",reasonCode:"Motif",verify:"Vérifier (indépendant)",assign:"Assigner",cancel:"Annuler la tâche",events:"Historique de la tâche",
  mine:"Mes tâches ouvertes",toVerify:"En attente de vérification",situation:"Situation",background:"Contexte",assessment:"Évaluation",recommendation:"Recommandation",
  submit:"Soumettre la transmission",inbox:"Ma boîte de transmissions",acknowledge:"Accuser réception",reject:"Rejeter",newHandover:"Nouvelle transmission",handoverNote:"Une transmission n'est terminée qu'après l'accusé de réception de l'infirmier destinataire désigné.",
  pickInpatient:"Patient alité dans ce service",select:"Choisir",chooseWard:"Choisissez un service, puis le patient.",noInpatient:"Aucun patient n’occupe un lit dans ce service.",bed:"Lit",patientName:"Patient",chosenPatient:"Patient de la liste de travail",changePatient:"Changer de patient",chosenTask:"Tâche de la liste de travail",chooseTask:"Choisir une tâche",
  plans:"Plans de soins de ce séjour",noPlans:"Aucun plan de soins pour ce séjour.",choosePlan:"Choisir un plan de soins",saveDraft:"Enregistrer le brouillon",planDetails:"Contenu du plan de soins",targetDate:"Date cible de ces objectifs",currentContent:"Contenu du plan",created:"créé",
  newTask:"Nouvelle tâche de soins",newTaskBtn:"Nouvelle tâche",taskPolicy:"Catégorie de tâche",categoryName:"Nom de la catégorie",taskDescription:"Description de la tâche",dueAt:"Date et heure d’échéance",carePlanLink:"Plan de soins (facultatif)",createTask:"Créer la tâche",noPolicy:"L’hôpital n’a pas encore défini de catégories de tâches ; aucune tâche ne peut être créée. Contactez l’administrateur.",
  routine:"Courante",urgent:"Urgente",asap:"Dès que possible",stat:"Immédiate",outcome:"Résultat",assignment:"Assignation et annulation",unassigned:"Non assignée",isAssigned:"Assignée",critical:"Critique",needsCheck:"Vérification indépendante requise",escalated:"Escaladée",
  refHint:"La liste du personnel n’a pas pu être chargée. Saisissez la référence délivrée par l’hôpital.",openTasks:"Tâches en cours à transmettre",noOpenTasks:"Aucune tâche en cours pour ce séjour.",sent:"Transmissions de ce séjour",noHandovers:"Aucune transmission ne vous attend.",noSent:"Aucune transmission pour ce séjour.",withdraw:"Retirer",submittedAt:"Envoyée",
  wholeWard:"Tout le service",seeOpenTasks:"Ouvrir les tâches",reviewQueue:"Plans en attente de publication ou de revue",noReview:"Aucun plan en attente.",openPlan:"Ouvrir le plan",closePlan:"Clôturer le plan de soins",complete:"Terminer le plan",cancelPlan:"Annuler le plan",
  approve:"Approuver le plan révisé",pending:"Révision en attente",decisionReason:"Motif de la décision",noPending:"Aucune révision n'attend de revue.",retry:"Réessayer",roleRefused:"Votre rôle ne permet pas cette étape. Vos saisies et le patient sélectionné sont conservés.",noRole:"Votre rôle ne permet pas cette étape.",chooseReason:"Choisir un motif",staffDown:"L’annuaire du personnel est indisponible ; aucun collègue ne peut être choisi pour l’instant. Rien n’est perdu ; réessayez.",noStaff:"Aucun collègue disposant d’un compte n’est inscrit dans l’annuaire du personnel.",policyWhere:"Les règles des catégories de tâches se définissent dans l’écran Revue du plan de soins.",confirm:"{action} pour {name} ?",badAnswer:"La réponse n’a pas pu être lue. Vérifiez la liste avant de réessayer.",tabs:"Listes de tâches",tabWard:"Tâches du service",noVerify:"Aucune tâche n’attend de vérification.",wardFirst:"Choisissez un service pour voir ses tâches.",search:"Rechercher patient, catégorie ou tâche",openFor:"Ouvrir pour ce patient",chart:"Dossier patient",vitals:"Signes vitaux",mar:"Feuille d’administration",print:"Imprimer la transmission",colleague:"Choisir un collègue"}
} as const;
type Json=Record<string,unknown>;
type Res={ok:true;data:Json;status:number}|{ok:false;error:string;status:number};
function csrf(){
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";
}
/** Refusals that end by themselves (a shift is published, Human Resources lifts a stop): the button stays usable. */
const NOT_THE_ROLE=["handover_needs_shift","withheld_by_hr","not_on_shift","assignee_not_on_shift","shift_authority_unavailable"];
/** One call to the nursing service. Offline and refusals come back as a result, never as an exception. */
async function call(method:"GET"|"POST",route:string,body?:unknown,query?:string):Promise<Res>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";headers["x-synq-ops-csrf"]=csrf();}
 const sent=method==="POST"?sameCommand("nursing",method,route,body??{},""):null;
 const refused=(code:string,status:number)=>{const error=answerCode("nursing",method,route,code);sent?.settle(error);return {ok:false as const,error,status};};
 try{
  const res=await fetch("/api/nursing/proxy/"+route+(query?"?"+query:""),{method,headers,cache:"no-store",credentials:"same-origin",body:sent?JSON.stringify(sent.command.body):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return refused("invalid_response",503);}
  const o=(value&&typeof value==="object"?value:{}) as Json;
  if(res.ok){sent?.settle(null);return {ok:true,data:o,status:res.status};}
  return refused(typeof o.code==="string"?o.code:typeof o.error==="string"?o.error:"request_failed",res.status);
 }catch{return refused("nursing_unavailable",0);}
}
const lines=(s:string)=>s.split("\n").map(x=>x.trim()).filter(Boolean);
const arr=(v:unknown):Json[]=>Array.isArray(v)?v.filter(item=>item&&typeof item==="object"&&!Array.isArray(item)) as Json[]:[];
const str=(v:unknown)=>typeof v==="string"?v:"";

type Listing={rows:Json[]|null;failure:ReadFailure|null};
/** One side list, read as soon as its route is known. A failed read keeps rows null, so it is never shown as an empty list. */
function useList(route:string|null,key:string,tick:number,onLock:(r:{error:string;status:number})=>void,query?:string):Listing{
 const [state,setState]=useState<Listing&{route:string|null}>({route:null,rows:null,failure:null});
 useEffect(()=>{
  let live=true;
  setState(s=>({route,rows:s.route===route?s.rows:null,failure:null}));
  if(!route)return;
  void call("GET",route,undefined,query).then(r=>{
   if(!live)return;
   if(!r.ok){if(r.error==="module_not_authorized"||r.error==="cell_not_integrated"||r.status===401)onLock(r);setState({route,rows:null,failure:{status:r.status,code:r.error}});return;}
   const rows=r.data[key];
   setState({route,rows:Array.isArray(rows)?arr(rows):null,failure:Array.isArray(rows)?null:{status:503,code:"invalid_response"}});
  });
  return()=>{live=false;};
 },[route,key,tick,query]);
 return state.route===route?state:{rows:null,failure:null};
}

/** Patients holding a bed on the chosen ward (M04 bed board): one choice gives the patient and the stay together. */
type PickerText={ward:string;pickInpatient:string;select:string;chooseWard:string;noInpatient:string;bed:string;chosenPatient:string};
/** Picks an admitted patient by ward and bed, so that no patient or stay reference is ever typed. */
function InpatientPicker({lang,t,encounter,patientName,disabled,onPick,initialWard=""}:{lang:Locale;t:PickerText;encounter:string;patientName:string;disabled:boolean;onPick:(patient:string,encounter:string)=>void;
 /** The ward already chosen (nursing home, worklist or the ward handed over): the nurse is not asked for it again. */
 initialWard?:string}){
 const [ward,setWard]=useState(UUID.test(initialWard)?initialWard.toLowerCase():"");
 useEffect(()=>{if(!ward&&UUID.test(initialWard))setWard(initialWard.toLowerCase());},[initialWard,ward]);
 const [result,setResult]=useState<{ward:string;rows:{bed:string;patientId:string;encounterId:string}[]|null;failure:ReadFailure|null}>({ward:"",rows:null,failure:null});
 useEffect(()=>{
  let live=true;setResult({ward,rows:null,failure:null});
  if(!ward)return;
  void (async()=>{
   try{
    const response=await fetch("/api/beds/proxy/board/"+encodeURIComponent(ward),{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"});
    const body=response.ok?await response.json() as {beds?:unknown}:null;
    if(!live)return;
    if(!body||!Array.isArray(body.beds)){setResult({ward,rows:null,failure:{status:response.ok?503:response.status,code:"beds_unavailable"}});return;}
    setResult({ward,failure:null,rows:arr(body.beds).filter(b=>UUID.test(str(b.patientId))&&UUID.test(str(b.encounterId))).map(b=>({bed:str(b.bed),patientId:str(b.patientId),encounterId:str(b.encounterId)}))});
   }catch{if(live)setResult({ward,rows:null,failure:{status:0,code:"unreachable"}});}
  })();
  return()=>{live=false;};
 },[ward]);
 const rows=result.ward===ward?result.rows??[]:[];
 const who=usePatientIdentities(rows.map(r=>r.patientId));
 return <>
  <fieldset className={styles.picker} disabled={disabled}><WardPicker id="nw-pick-ward" value={ward} onChange={setWard} lang={lang} label={t.ward}/></fieldset>
  <Field lang={lang} label={t.pickInpatient} required hint={ward?undefined:t.chooseWard}>
   <select disabled={disabled} id="nw-enc" value={encounter} onChange={e=>{const row=rows.find(r=>r.encounterId===e.target.value);if(row)onPick(row.patientId,row.encounterId);else if(!e.target.value)onPick("","");}}>
    <option value="">{t.select}</option>
    {encounter&&!rows.some(r=>r.encounterId===encounter)&&<option value={encounter}>{patientName||t.chosenPatient}</option>}
    {rows.map(r=><option key={r.encounterId} value={r.encounterId}>{patientLabel(who[r.patientId],lang)} · {t.bed} {r.bed}</option>)}
   </select></Field>
  {ward&&result.failure&&<UnreadList failure={result.failure} reading={false}/>}
  {ward&&result.rows&&!result.rows.length&&<p role="status">{t.noInpatient}</p>}
 </>;
}

/** Colleague picker from the staff directory. If the directory cannot be read, staff are told so and can retry; a raw account reference is never typed. */
type StaffText={colleague:string;staffDown:string;noStaff:string;retry:string;loading:string};
type StaffProps={/** The person who takes the patients over: nurses first, never the sender. */receiver?:boolean;id:string;lang:Locale;label:string;required?:boolean;value:string;onChange:(v:string)=>void;text:StaffText};
/** Colleague list with "Try again". */
function StaffSelect(props:StaffProps){
 const [round,setRound]=useState(0);
 return <StaffSelectRead key={round} {...props} retry={()=>setRound(n=>n+1)}/>;
}
/** The colleague list itself. "Try again" replaces this whole component, which reads the directory afresh. */
function StaffSelectRead({receiver,id,lang,label,required,value,onChange,text,retry}:StaffProps&{retry:()=>void}){
 const staff=useStaffDirectory();
 // A task is given to nursing staff; the receiver list makes its own groups from the whole directory.
 const people=(receiver?staff.entries:nursingStaff(staff.entries)).filter(e=>e.userRef);
 if(staff.phase==="loading")return <StateMessage kind="loading" message={text.loading}/>;
 if(staff.phase==="failed")return <div className={styles.unread}><StateMessage kind="unavailable" message={label+": "+text.staffDown}/><button type="button" className={actions.secondary} onClick={retry}><RefreshCw aria-hidden="true"/>{text.retry}</button></div>;
 if(!people.length)return <StateMessage kind="empty" message={label+": "+text.noStaff}/>;
 return <Field lang={lang} label={label} required={required}><select id={id} value={value} onChange={e=>onChange(e.target.value)}><option value="">{text.colleague}</option>{receiver?<ReceiverOptions entries={people} lang={lang}/>:people.map(e=><option key={e.userRef} value={e.userRef!}>{e.displayName+" - "+e.role}</option>)}</select></Field>;
}

// ---- NURSE TOTAL REPLACEMENT (3-nurse.html, 13 Dec 2026): begin ----
// drawnOnly (the nurse, R06): the drawn Tasks and Handover pages alone. M10-S02 (new task) and M10-S05 (task rules) open the drawn Tasks
// page, M10-S02 with its New task card open; the old task panel, care-plan forms, review queue, task rules, the patient strip and the
// "gated" note are not rendered. Other roles are unchanged.
const nurseView=(screen:Screen,drawnOnly:boolean):Screen=>drawnOnly&&(screen==="M10-S02"||screen==="M10-S05")?"M10-S03":screen;
// ---- NURSE TOTAL REPLACEMENT: end ----
/** The nurse has the page Incidents of the nurse menu; the incident desk (M40) refuses a nurse. */
const NURSE_INCIDENTS="/workforce/nurse?view=incidents";
export function NursingWorkbench({screen,drawnOnly=false}:{screen:Screen;drawnOnly?:boolean}){
 const incidentsOn=useModuleOn("M40");
 useFacilityProfile();
 const [view,setView]=useState<Screen>(nurseView(screen,drawnOnly));
 useEffect(()=>{setView(nurseView(screen,drawnOnly));},[screen,drawnOnly]);
 const [newTask,setNewTask]=useState(drawnOnly&&screen==="M10-S02"),[listRound,setListRound]=useState(0); // NURSE TOTAL REPLACEMENT
 const [assignRound,setAssignRound]=useState(0); // the one "New task" of the ward worklist opens the task form of TaskAssignment
 useEffect(()=>{const sync=()=>{const id=screenIdForHref(fullAddress().pathname+fullAddress().search+location.hash);if(id&&/^M10-S0[1-5]$/.test(id))setView(nurseView(id as Screen,drawnOnly));};window.addEventListener("popstate",sync);return()=>window.removeEventListener("popstate",sync);},[]);
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 // The list of incidents is not a page of every job here (the ward manager): the report is then written on this page.
 const menu=useSidebarRoutes(),reportsHere=!drawnOnly&&menu.length>0&&!menu.includes(screenPath("M40-S02"));
 const enumLabels:Record<string,readonly [string,string]>={PLANNED:["Planned","Planifiée"],ASSIGNED:["Assigned","Assignée"],PERFORMED:["Performed","Réalisée"],REVIEWED:["Reviewed","Revue"],NOT_DONE:["Not performed","Non réalisée"],CANCELLED:["Cancelled","Annulée"],DRAFT:["Draft","Brouillon"],ACTIVE:["Active","Actif"],REVISED:["Revised","Révisé"],CLOSED:["Closed","Clôturé"],PROPOSED:["Proposed","Proposée"],APPROVED:["Approved","Approuvée"],REJECTED:["Rejected","Rejetée"],SUBMITTED:["Submitted","Soumise"],ACKNOWLEDGED:["Acknowledged","Accusée reçue"],ROUTINE:["Routine","Courante"],URGENT:["Urgent","Urgente"],ASAP:["As soon as possible","Dès que possible"],STAT:["Immediate","Immédiate"]};
 const display=(value:unknown)=>{const code=str(value);return enumLabels[code]?.[lang==="fr"?1:0]??stateLabel(code,lang);};
 const changeLang=(v:Locale)=>{setLang(v);};
 const [f,setF]=useState({ward:"",encounter:"",patient:"",plan:"",task:"",assignee:"",receiver:"",title:"",goals:"",activities:"",frequency:"",reviewDate:"",note:"",reason:"",outstanding:"",
  situation:"",background:"",assessment:"",recommendation:"",targetDate:"",policy:"",categoryName:"",taskDescription:"",priority:"",dueAt:"",taskPlan:""});
 const [tick,setTick]=useState(0);
 const [loading,setLoading]=useState(false);
 const loadingEpoch=useRef(0);
 const taskListEpoch=useRef(0);
 const writing=useRef(false);
 const draftKeys=["title","goals","activities","frequency","reviewDate","note","reason","outstanding","situation","background","assessment","recommendation","assignee","receiver","targetDate","policy","categoryName","taskDescription","priority","dueAt","taskPlan"] as const;
 const baseline=useRef(JSON.stringify(draftKeys.map(()=>"")));
 const draftValue=JSON.stringify(draftKeys.map(key=>f[key]));
 const dirty=draftValue!==baseline.current;
 const [confirmLeave,setConfirmLeave]=useState(false);
 const leaveAction=useRef<null|(()=>void)>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 const allowLeave=useRef(false);
 const context=useRef(f);context.current=f;
 const clearDrafts=()=>{baseline.current=JSON.stringify(draftKeys.map(()=>""));setF(previous=>{const next={...previous};for(const key of draftKeys)next[key]="";return next;});};
 const set=(key:keyof typeof f)=>(value:string)=>{
  if(writing.current)return;
  if(["patient","encounter","task","plan"].includes(key)){loadingEpoch.current++;setPlanDoc(null);setTaskDoc(null);setNotice("");}
  setF(previous=>({...previous,[key]:value}));
 };
 const askLeave=(action:()=>void)=>{if(writing.current)return;if(dirty){leaveAction.current=action;setConfirmLeave(true);}else action();};
 // Opening a row swaps the screen in place: the opened screen starts at the top of the page, not at the scroll position of the list.
 const navigate=(next:Screen)=>{setView(next);window.history.pushState(null,"",screenPath(next));window.dispatchEvent(new Event("medicuria:navigation-change"));window.scrollTo({top:0});};
 const openContext=(row:Json,next:Screen)=>{
  if(!UUID.test(str(row.taskId))||!UUID.test(str(row.encounterId))||!UUID.test(str(row.patientId))){setNotice(t.invalid);return;}
  askLeave(()=>{loadingEpoch.current++;setPlanDoc(null);setTaskDoc(null);clearDrafts();setF(previous=>({...previous,task:str(row.taskId),encounter:str(row.encounterId),patient:str(row.patientId),plan:""}));opening.current=true;navigate(next);});
 };
 // Leaving a screen clears the chosen task and plan, so the S03 task panel or the S05 plan panel never reopens by itself on the next screen.
 // A row opened on purpose (openContext) keeps what it carries.
 const opening=useRef(false),shownView=useRef(view);
 useEffect(()=>{
  if(shownView.current===view)return;
  shownView.current=view;
  if(opening.current){opening.current=false;return;}
  loadingEpoch.current++;setPlanDoc(null);setTaskDoc(null);setHandoverOpen(false);setF(previous=>({...previous,task:"",plan:""}));
 },[view]);
 useEffect(()=>{if(!confirmLeave)return;dialog.current?.showModal();return()=>dialog.current?.close();},[confirmLeave]);
 useEffect(()=>{
  const before=(event:BeforeUnloadEvent)=>{if(!allowLeave.current&&(dirty||writing.current)){event.preventDefault();event.returnValue="";}};
  const click=(event:MouseEvent)=>{if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;const anchor=event.target instanceof Element?event.target.closest("a[href]"):null;if(!(anchor instanceof HTMLAnchorElement)||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download"))return;const next=linkAddress(anchor);if(next.href===fullAddress().href||next.pathname===fullAddress().pathname&&next.search===fullAddress().search&&next.hash)return;if(!dirty&&!writing.current)return;event.preventDefault();event.stopImmediatePropagation();if(!writing.current)askLeave(()=>{allowLeave.current=true;location.assign(next.href);});};
  window.addEventListener("beforeunload",before);document.addEventListener("click",click,true);return()=>{window.removeEventListener("beforeunload",before);document.removeEventListener("click",click,true);};
 },[dirty]);
 const [state,setState]=useState<"idle"|"ready"|"gated"|"integrated"|"signin"|"forbidden"|"error">("idle");
 const stateRef=useRef(state);stateRef.current=state;
 /** Actions the server refused for this role (403). Their buttons stay visible but disabled with a reason; nothing else is cleared. */
 const [deniedActs,setDeniedActs]=useState<Set<string>>(()=>new Set());
 const actKind=(route:string)=>route.replace(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi,"{id}").replace(/\/\d+\//g,"/{n}/");
 const deny=(route:string)=>deniedActs.has(actKind(route));
 const [notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const [tasks,setTasks]=useState<Json[]>([]),[planDoc,setPlanDoc]=useState<Json|null>(null),[taskDoc,setTaskDoc]=useState<Json|null>(null);
 const [readFailure,setReadFailure]=useState<ReadFailure|null>(null);
 /** Which task list the worklist shows. Each list loads when its tab opens; nothing needs a "Load" click. */
 const [source,setSource]=useState<"mine"|"ward"|"verify">("mine");
 const {ask,dialog:confirmDialog}=useConfirmDialog(lang);
 const [workQuery,setWorkQuery]=useState(""),[overdueOnly,setOverdueOnly]=useState(false),[criticalOnly,setCriticalOnly]=useState(false);
 const [focusHandoverId,setFocusHandoverId]=useState("");
 // "New handover" opens the SBAR form in the detail panel over the inbox; a submitted handover closes it.
 const [handoverOpen,setHandoverOpen]=useState(false);
 // <total-nurse-3> begin
 const [writingHandover,setWritingHandover]=useState(false);
 // <total-nurse-3> end
 // Drawn Handover page: the search and sort of "notes to accept", the tab under the figures, the handover opened with "Open", and "Send back" with its reason.
 const [hoQuery,setHoQuery]=useState(""),[hoSort,setHoSort]=useState<{key:"patient"|"note"|"from"|"state";dir:1|-1}>({key:"patient",dir:1});
 const [hoTab,setHoTab]=useState<"me"|"sent"|"history">("me"),[hoOpenId,setHoOpenId]=useState("");
 const [sendBack,setSendBack]=useState<{h:Json;reason:string;error:string;withdraw?:boolean}|null>(null); // withdraw: the sender takes the note back, otherwise the receiver sends it back
 const [changingStay,setChangingStay]=useState(false);
 const [hoChecks,setHoChecks]=useState({allergies:false,mar:false,vitals:false,tasks:false});
 // V497: the open tasks and due doses the sender carries over to the receiving nurse (HandoverCarryOver).
 const [carry,setCarry]=useState<CarryOverSelection>({outstandingTaskIds:[],dueDoseIds:[]});
 const pending=useRef<Record<string,string>>({});
 /** A command id is kept until the action succeeds, so a retry after a lost response is an idempotent replay, not a second action. */
 const commandId=(key:string)=>(pending.current[key]??=uuidV4());
 useEffect(()=>{
  // Hydrate patient, encounter, task, handover, and ward from URL query params, in-memory handoffs, or legacy M10 handoff without marking drafts dirty.
  // The patient and stay handed over in memory (an older address with identifiers is honoured once and cleaned by the same call).
  const handed=takeActivePatient();
  const q=new URLSearchParams(fullAddress().search);
  const qTask=q.get("taskId")??q.get("task")??"";
  const qHo=q.get("handoverId")??q.get("handover")??"";
  const qWard=q.get("ward")??"";
  if(q.has("patientId")||q.has("patient")||q.has("encounterId")||q.has("encounter")||q.has("taskId")||q.has("task")||q.has("handoverId")||q.has("handover")||q.has("ward")){
   window.history.replaceState(window.history.state,"",fullAddress().pathname);
  }
  let legacyEnc="";
  try{const h=window.sessionStorage.getItem(HANDOFF)||"";window.sessionStorage.removeItem(HANDOFF);if(UUID.test(h))legacyEnc=h.toLowerCase();}catch{/* ignore */}
  let savedWard="";
  try{const w=window.localStorage.getItem("medicuria.nurse.ward")||"";if(UUID.test(w))savedWard=w.toLowerCase();}catch{/* ignore */}
  const pat=handed?.patient||"";
  const enc=handed?.encounter||(screen==="M10-S02"?legacyEnc:"");
  const tsk=UUID.test(qTask)?qTask.toLowerCase():"";
  const wrd=(UUID.test(qWard)?qWard.toLowerCase():"")||savedWard;
  if(UUID.test(qHo))setFocusHandoverId(qHo.toLowerCase());
  if(wrd)setSource("ward");
  if(pat||enc||tsk||wrd){
   setF(s=>({...s,patient:s.patient||pat,encounter:s.encounter||enc,task:s.task||tsk,ward:s.ward||wrd}));
  }
 },[screen]);
 /** Something was read or typed here: from then on an ended sign-in leaves the page open. */
 const opened=useRef(false);opened.current||=dirty;
 const fail=useCallback((r:{error:string;status:number})=>{
  if(r.error==="module_not_authorized"){setState("gated");return;}
  if(r.error==="cell_not_integrated"){setState("integrated");return;}
  // The sign-in ended: what was typed and the command ids stay, so the same person signs in again and presses the same button.
  if(r.status===401){if(!opened.current)setState(now=>now==="idle"?"signin":now);setNotice(SIGN_IN_AGAIN[lang]);return;}
  // A refusal after the page has loaded is shown inline: drafts and the selected patient are kept. Only a refused first read shows the role refusal.
  // A refusal about the shift, Human Resources or an open handover says so: it is not the role that is missing.
  const own=NOT_THE_ROLE.includes(r.error)?refusal(r.error,lang,serverMessage):handoverRefusal(r.error,lang);
  if(r.status===403){if(stateRef.current==="idle"){setState("forbidden");return;}setNotice(own?t.refused+own:t.roleRefused);return;}
  setNotice(refusedWith(t.refused,r.error,own||serverMessage(r.error,lang)));
 },[t.refused,lang]);
 const read=useCallback(async(route:string,query?:string)=>{
  const epoch=loadingEpoch.current;
  const r=await call("GET",route,undefined,query);
  if(epoch!==loadingEpoch.current)return null;
  if(!r.ok){setReadFailure({status:r.status,code:r.error});fail(r);if(isOutage({status:r.status,code:r.error}))setNotice(refusalTitle("unreachable",lang));return null;}
  setReadFailure(null);setState("ready");setNotice("");return r.data;
 },[fail,lang]);
 const act=async(key:string,route:string,body:Json,after?:(data:Json)=>Promise<void>)=>{
  if(writing.current)return;writing.current=true;setBusy(true);setNotice("");
  try{
   const r=await call("POST",route,{commandId:commandId(key+JSON.stringify(body)),...body});
   if(!r.ok){if(r.status===403&&!NOT_THE_ROLE.includes(r.error))setDeniedActs(d=>new Set(d).add(actKind(route)));fail(r);if(r.status!==0&&r.status!==401&&r.status!==503)delete pending.current[key+JSON.stringify(body)];return;}
   const identity=route.includes("care-plans")?"planId":route.startsWith("tasks/")||route.endsWith("/tasks")?"taskId":"handoverId";
   const expected=route.match(/^(?:care-plans|tasks|handovers)\/([a-f0-9-]{36})(?:\/|$)/)?.[1];
   if(!UUID.test(str(r.data[identity]))||expected&&r.data[identity]!==expected||typeof r.data.status!=="string"||identity!=="handoverId"&&(typeof r.data.version!=="number"||!Number.isSafeInteger(r.data.version)||r.data.version<1)){setNotice(t.badAnswer);return;}
   delete pending.current[key+JSON.stringify(body)];baseline.current=draftValue;setState("ready");if(typeof window!=="undefined")window.dispatchEvent(new Event("medicuria:nursing-tasks-changed"));if(after)await after(r.data);setTick(n=>n+1);setNotice(current=>current||t.ok);
  }finally{writing.current=false;setBusy(false);}
 };
 const ok=(v:string)=>UUID.test(v);
 const version=(d:Json|null)=>typeof d?.version==="number"?d.version:0;

 /** A quiet reload (auto-refresh) keeps the rows on screen while it reads. */
 const loadTasks=async(route:string,query="limit=100",quiet=false)=>{const epoch=++taskListEpoch.current;if(!quiet){setLoading(true);setTasks([]);}const data=await read(route,query);if(epoch!==taskListEpoch.current)return;if(data&&Array.isArray(data.tasks))setTasks(arr(data.tasks));else if(data)setNotice(t.badAnswer);setLoading(false);};
 const reload=async(quiet=false)=>{
  if(view==="M10-S03"||view==="M10-S01"&&source==="mine")await loadTasks("my-tasks","limit=100",quiet);
  else if(view==="M10-S01"&&source==="ward"&&ok(f.ward))await loadTasks("wards/"+f.ward.toLowerCase()+"/tasks","limit=100",quiet);
 };
 const loadPlan=async(id=f.plan)=>{const visit=planEpoch.current;setPlanDoc(null);if(!ok(id)){setNotice(t.invalid);return;}const d=await read("care-plans/"+id.toLowerCase());if(!d||visit!==planEpoch.current)return;if(str(d.planId)!==id.toLowerCase()||context.current.patient&&d.patientId!==context.current.patient||context.current.encounter&&d.encounterId!==context.current.encounter){setNotice(t.invalid);return;}setPlanDoc(d);};
 /** An answer that arrives after another visit was opened belongs to the previous patient: it is dropped (HAZ-23). */
 const planEpoch=useRef(0);
 const loadPlans=async()=>{
  const epoch=++planEpoch.current;setPlanDoc(null);
  if(!ok(f.encounter)){setNotice(t.invalid);return;}
  const d=await read("encounters/"+f.encounter.toLowerCase()+"/care-plans");
  if(epoch!==planEpoch.current)return;
  const all=d?arr(d.carePlans):[];
  const chosen=all.find(p=>p.planId===context.current.plan)??[...all].reverse().find(p=>p.status!=="COMPLETED"&&p.status!=="CANCELLED")??all[all.length-1];
  if(chosen&&typeof chosen.planId==="string"){setF(s=>({...s,plan:chosen.planId as string}));await loadPlan(chosen.planId as string);}else setPlanDoc(null);
 };
 const loadTask=async(id=f.task)=>{setTaskDoc(null);if(!ok(id)){setNotice(t.invalid);return;}const d=await read("tasks/"+id.toLowerCase());if(!d)return;if(str(d.taskId)!==id.toLowerCase()||!ok(str(d.patientId))||!ok(str(d.encounterId))||context.current.patient&&d.patientId!==context.current.patient||context.current.encounter&&d.encounterId!==context.current.encounter){setNotice(t.invalid);return;}setTaskDoc(d);setF(previous=>({...previous,patient:str(d.patientId),encounter:str(d.encounterId)}));};

 useEffect(()=>{void reload();},[view,source,f.ward]);
 // The worklist and the handover inbox refresh themselves; a form being filled in is never disturbed.
 useAutoRefresh(()=>{void reload(true);setTick(n=>n+1);},(view==="M10-S01"||view==="M10-S04")&&!busy&&!dirty&&state!=="gated"&&state!=="integrated"&&state!=="signin"&&state!=="forbidden");
 useEffect(()=>{if(view==="M10-S02"&&ok(f.encounter))void loadPlans();},[view,f.encounter]);
 useEffect(()=>{if(view==="M10-S03"&&ok(f.task))void loadTask(f.task);},[view,f.task]);

 const content=()=>({title:f.title.trim(),
  ...(lines(f.goals).length?{goals:lines(f.goals).map(description=>({description,...(f.targetDate?{targetDate:f.targetDate}:{})}))}:{}),
  ...(lines(f.activities).length?{activities:lines(f.activities).map(description=>({description,...(f.frequency.trim()?{frequencyText:f.frequency.trim()}:{})}))}:{}),
  ...(f.reviewDate.trim()?{reviewDate:f.reviewDate.trim()}:{})});
 const contentOk=()=>f.title.trim().length>0&&f.title.length<=200;

 const toVerify=useList(view==="M10-S01"||view==="M10-S03"?"tasks-to-verify":null,"tasks",tick,fail,"limit=100");
 const planList=useList((view==="M10-S02"||view==="M10-S04"||view==="M10-S05")&&ok(f.encounter)?"encounters/"+f.encounter.toLowerCase()+"/care-plans":null,"carePlans",tick,fail);
 const reviewQueue=useList(view==="M10-S05"?"care-plans-to-review":null,"carePlans",tick,fail);
 const policies=useList(view==="M10-S02"&&ok(f.encounter)?"policies":null,"policies",tick,fail);
 const stayTasks=useList(view==="M10-S04"&&ok(f.encounter)?"encounters/"+f.encounter.toLowerCase()+"/tasks":null,"tasks",tick,fail,"limit=100");
 const stayHandovers=useList(view==="M10-S04"&&ok(f.encounter)?"encounters/"+f.encounter.toLowerCase()+"/handovers":null,"handovers",tick,fail);
 // Every handover this person sent, whichever the patient, newest first (V515).
 const sentByMe=useList(view==="M10-S04"?"handovers":null,"handovers",tick,fail,"scope=mine&limit=100");
 const received=useList(view==="M10-S04"?"my-handovers":null,"handovers",tick,fail);
 opened.current||=[toVerify,planList,reviewQueue,policies,stayTasks,stayHandovers,received].some(list=>list.rows!==null);
 const allergyStatus=usePatientAllergyStatus(f.patient,lang);
 const who=usePatientIdentities([f.patient,...[...tasks,...(toVerify.rows??[]),...(reviewQueue.rows??[]),...(received.rows??[]),...(sentByMe.rows??[])].map(r=>str(r.patientId))].filter(id=>UUID.test(id)));
 const patientName=(id:unknown)=>patientLabel(who[str(id)],lang);
 const urgency=(r:Json)=>(r.overdue===true?0:2)+(r.critical===true?0:1);
 const filteredTasks=tasks.filter(r=>{
  if(overdueOnly&&r.overdue!==true)return false;
  if(criticalOnly&&r.critical!==true)return false;
  const q=workQuery.trim().toLowerCase();
  if(!q)return true;
  return patientName(r.patientId).toLowerCase().includes(q)||str(r.categoryDisplay).toLowerCase().includes(q)||str(r.description).toLowerCase().includes(q);
 }).sort((a,b)=>urgency(a)-urgency(b)||str(a.dueAt).localeCompare(str(b.dueAt)));
 /** A step that changes the patient's record is confirmed in a dialog that names the patient. */
 const sure=async(label:string,patientId:unknown,run:()=>void,danger=false)=>{if(await ask({title:label,message:t.confirm.replace("{action}",label).replace("{name}",patientName(patientId)),confirmLabel:label,tone:danger?"danger":"primary"}))run();};
 const unread=(failure:ReadFailure,again:()=>void)=><div className={styles.unread}><UnreadList failure={failure} reading={false}/><button type="button" className={actions.secondary} onClick={again}><RefreshCw aria-hidden="true"/>{t.retry}</button></div>;
 const when=(value:unknown)=>str(value)?showTime(str(value)):"—";
 /** No published shift covered the sender (or, once accepted, the receiver): the handover stands and says so. */
 const unverified=(h:Record<string,unknown>)=>h.senderShiftVerified===false||h.receiverShiftVerified===false?" · "+(lang==="fr"?"Service non vérifié":"Shift not verified"):"";
 const side=(list:Listing,empty:string,body:(rows:Json[])=>ReactNode)=>list.failure?unread(list.failure,()=>setTick(n=>n+1)):!list.rows?<StateMessage kind="loading" message={t.loading}/>:!list.rows.length?<StateMessage kind="empty" message={empty}/>:body(list.rows);

 /** A task for the whole ward has no patient and no stay: there is no care plan to open; it is done on the Tasks page. */
 const wardTask=(r:Json)=>!str(r.patientId)&&!str(r.encounterId);
 const taskTable=(rows:Json[],open:(row:Json)=>void,label:string=t.open)=>!rows.length?<StateMessage kind="empty" message={t.empty}/>:<>
  <div className="button-row"><PrintRowsButton lang={lang} make={()=>({title:source==="verify"?t.toVerify:source==="ward"?t.tabWard:t.mine,filters:source==="verify"?[]:[overdueOnly&&t.overdue,criticalOnly&&t.critical,searchedFor(workQuery,lang)],
   cols:[t.patientName,t.category,t.priority,t.due,t.status,t.assigned],rows:rows.map(r=>[{text:wardTask(r)?t.wholeWard:patientName(r.patientId),strong:true},{text:str(r.categoryDisplay)||str(r.description)||null,note:str(r.categoryDisplay)?str(r.description)||null:null},
    r.critical===true?{text:display(r.priority)+" · "+t.critical,tone:"critical" as const}:display(r.priority),when(r.dueAt),
    {text:display(r.status)+(r.verificationPending===true?" · "+t.toVerify:""),...(r.overdue===true?{note:t.overdue,tone:"urgent" as const}:{})},str(r.assignedTo)?t.isAssigned:t.unassigned])})}/></div>
  <div className={styles.tableWrap+" "+listIn}><table className={styles.table}><thead><tr><th>{t.patientName}</th><th>{t.category}</th><th>{t.priority}</th><th>{t.due}</th><th>{t.status}</th><th>{t.assigned}</th><th></th></tr></thead>
   <tbody>{rows.map(r=><tr key={str(r.taskId)}><td data-label={t.patientName}>{wardTask(r)?t.wholeWard:patientName(r.patientId)}</td><td data-label={t.category}>{str(r.categoryDisplay)}<br/><span className={styles.muted}>{str(r.description)}</span></td><td data-label={t.priority}>{display(r.priority)}{r.critical===true?" · "+t.critical:""}</td><td data-label={t.due}>{when(r.dueAt)}</td>
    <td data-label={t.status}>{display(r.status)}{r.verificationPending===true?" · "+t.toVerify:""}{" "}<strong>{r.overdue===true?t.overdue:r.overdue===false?t.onTime:""}</strong></td><td data-label={t.assigned}>{str(r.assignedTo)?t.isAssigned:t.unassigned}</td>
    <td>{wardTask(r)?view==="M10-S03"?null:<a className="button-secondary" href={screenPath("M10-S03")} data-whole-ward-task=""><ListChecks size={20} aria-hidden="true"/>{t.seeOpenTasks}</a>:<button type="button" disabled={busy||loading} onClick={()=>open(r)}><ChevronRight size={20} aria-hidden="true"/>{label}</button>}</td></tr>)}</tbody></table></div></>;

 const locked=state==="gated"||state==="integrated"||state==="signin"||state==="forbidden";
 const head=<>
  <DrawnHead icon={view==="M10-S01"?ListChecks:view==="M10-S02"?FileText:view==="M10-S03"?ClipboardCheck:view==="M10-S04"?MessagesSquare:FilePen} title={t[view==="M10-S01"?"s01":view==="M10-S02"?"s02":view==="M10-S03"?"dTasks":view==="M10-S04"?"dHandover":"s05"]} sub={view==="M10-S01"||view==="M10-S03"?t.sub01:view==="M10-S04"?t.sub04:undefined}>
   {(view==="M10-S01"||view==="M10-S03")&&!locked&&(drawnOnly?<button type="button" className={"button-primary "+headAction} aria-expanded={newTask} aria-controls="nt-new-title" data-nurse-new-task-open="" onClick={()=>setNewTask(true)}><Plus aria-hidden="true"/>{t.newTaskBtn}</button>
    :view==="M10-S01"?<button type="button" className={"button-primary "+headAction} aria-haspopup="dialog" data-open-task-form="" onClick={()=>setAssignRound(n=>n+1)}><Plus aria-hidden="true"/>{t.newTaskBtn}</button>
    :<a className={"button-primary "+headAction} href={screenPath("M10-S02")}><Plus aria-hidden="true"/>{t.newTaskBtn}</a>)}
   {(view==="M10-S01"||view==="M10-S03")&&incidentsOn&&(reportsHere?<ReportIncident className={"button-secondary "+headAction}/>:<a className={"button-secondary "+headAction} href={drawnOnly?NURSE_INCIDENTS:screenPath("M40-S02")} data-report-incident=""><CircleAlert aria-hidden="true"/>{t.reportIncident}</a>)}
   {view==="M10-S04"&&!locked&&<button type="button" className={"button-primary "+headAction} data-open-new-handover="" aria-haspopup={drawnOnly?undefined:"dialog"} onClick={()=>drawnOnly?(setWritingHandover(true),window.scrollTo(0,0)):setHandoverOpen(true)}>{/* <total-nurse-3>: drawnOnly opens the drawn page */}<Pencil aria-hidden="true"/>{t.writeHandover}</button>}
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>changeLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></DrawnHead>
  {/* The release gate's own sentence: only when the service refused the module, never above a working ward list. */}
  {state==="gated"&&!drawnOnly&&<p className={styles.warning} role="note">{t.gated}</p>}
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {state==="gated"&&<div role="alert"><RefusalState kind="off"/></div>}
  {state==="integrated"&&<div role="alert"><RefusalState kind="setup"/></div>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
 </>;
 const wipe=state==="gated"||state==="integrated";
 const forget=()=>{loadingEpoch.current++;taskListEpoch.current++;setLoading(false);pending.current={};setTasks([]);setPlanDoc(null);setTaskDoc(null);clearDrafts();setF(previous=>({...previous,patient:"",encounter:"",task:"",plan:""}));};
 useEffect(()=>{if(wipe)forget();},[wipe]);
 useForgetOnNewPerson(()=>{forget();setCarry({outstandingTaskIds:[],dueDoseIds:[]});setSendBack(null);setHandoverOpen(false);setWritingHandover(false);});
 const revs=arr(planDoc?.revisions);
 const pendingRev=revs.find(r=>r.status==="PROPOSED");
 const activePolicies=(policies.rows??[]).filter(p=>p.status==="ACTIVE");
 const taskReady=!busy&&ok(f.encounter)&&ok(f.patient)&&activePolicies.some(p=>p.policyId===f.policy)&&!!f.categoryName.trim()&&!!f.taskDescription.trim()&&!!f.priority&&!Number.isNaN(Date.parse(f.dueAt));
 const handoverReady=!busy&&ok(f.encounter)&&ok(f.patient)&&ok(f.receiver)&&[f.situation,f.background,f.assessment,f.recommendation].every(x=>x.trim().length>0);
 const taskOptions=[...tasks,...(toVerify.rows??[]).filter(v=>!tasks.some(r=>r.taskId===v.taskId))];
 const taskLabel=(r:Json)=>(wardTask(r)?t.wholeWard:patientName(r.patientId))+" · "+str(r.categoryDisplay)+" · "+str(r.description)+" · "+when(r.dueAt);
 const planContent=(c:Json|undefined)=><><h3>{str(c?.title)}</h3><h4>{t.goals}</h4><ul>{arr(c?.goals).map((goal,index)=><li key={index}>{str(goal.description)}{str(goal.targetDate)?" · "+str(goal.targetDate):""}</li>)}</ul><h4>{t.activities}</h4><ul>{arr(c?.activities).map((activity,index)=><li key={index}>{str(activity.description)}{str(activity.frequencyText)?" · "+str(activity.frequencyText):""}</li>)}</ul>{str(c?.reviewDate)?<p>{t.reviewDate}: {str(c?.reviewDate)}</p>:null}</>;
 /** One handover note on paper: who sent it, where it stands, the four parts, and what is carried over. */
 const printNote=(h:Json)=>{const tasks=Array.isArray(h.outstandingTaskIds)?h.outstandingTaskIds.length:0,dosesDue=Array.isArray(h.dueDoseIds)?h.dueDoseIds.length:0;
  printNurse({title:t.dHandover,subject:[[t.patient,patientName(h.patientId)]],record:{kind:"NURSING_SHEET",ref:"handover:"+str(h.handoverId)},
   sections:[{type:"facts",rows:[[t.submittedAt,when(h.submittedAt)+unverified(h)],[t.hoFrom,staffName(senderOf(h))],[t.hoProgress,display(h.status)]]},
    ...(["situation","background","assessment","recommendation"] as const).map(key=>({type:"text" as const,title:t[key],text:str(h[key])||"—"})),
    ...(tasks||dosesDue?[{type:"notes" as const,items:[carryOverWords(lang,tasks,dosesDue)]}]:[])]},lang);};
 const sbar=(h:Json)=><dl className={styles.sbar}>{(["situation","background","assessment","recommendation"] as const).map(key=><div key={key}><dt>{t[key]}</dt><dd>{str(h[key])}</dd></div>)}</dl>;
 const planOption=(p:Json)=><option key={str(p.planId)} value={str(p.planId)}>{display(p.status)} · {t.created} {when(p.createdAt)}</option>;
 const pickStay=(patient:string,encounter:string)=>{set("patient")(patient);set("encounter")(encounter);set("plan")("");set("outstanding")("");set("taskPlan")("");};
 /** Reasons come from a pick list for the step being refused or stopped; a code that does not belong to this list is never sent. */
 const reasonField=(context:ReasonContext)=><Field lang={lang} label={t.reasonCode}><select id={"nw-rs-"+context} value={isNursingReason(context,f.reason)?f.reason:""} onChange={e=>set("reason")(e.target.value)}><option value="">{t.chooseReason}</option>{NURSING_REASONS[context].map(r=><option key={r.code} value={r.code}>{lang==="fr"?r.fr:r.en}</option>)}</select></Field>;
 const why=(context:ReasonContext)=>isNursingReason(context,f.reason);
 const staffText={colleague:t.colleague,staffDown:t.staffDown,noStaff:t.noStaff,retry:t.retry,loading:t.loading};
 const roleNote=(route:string)=>deny(route)?<p className={styles.muted} role="note">{t.noRole}</p>:null;
 // A patient and stay already chosen (handed over, from the worklist or the nursing home) are shown, not asked for again; "Change patient" opens the ward picker.
 const stayPicker=ok(f.patient)&&ok(f.encounter)&&!changingStay
  ?<div className={`${styles.actions} field-wide`} data-stay-chosen><p><strong>{patientName(f.patient)}</strong></p><button type="button" disabled={dirty} onClick={()=>setChangingStay(true)}><Pencil aria-hidden="true"/>{t.changePatient}</button></div>
  :<InpatientPicker lang={lang} t={t} disabled={dirty} encounter={f.encounter} patientName={f.patient?patientName(f.patient):""} initialWard={f.ward} onPick={(patient,encounter)=>{pickStay(patient,encounter);if(patient&&encounter)setChangingStay(false);}}/>;
 const noSubmit=(e:FormEvent)=>e.preventDefault();

 // Drawn Handover page (3-nurse.html): the page heading, the notes to accept, then "Print handover sheet" and "From today's ward round".
 const staff=useStaffDirectory();
 const staffName=(ref:unknown)=>staff.find(str(ref))?.displayName??(staff.phase==="loading"?"…":"—");
 const hoOpen=(received.rows??[]).find(h=>str(h.handoverId)===hoOpenId)??null;
 /** V1642: given to the next shift of a ward and not to one person; whoever accepts it is named on it afterwards. */
 const toWard=(h:Json)=>UUID.test(str(h.receiverWardId));
 const takenBy=(h:Json)=>toWard(h)&&str(h.acceptedBy)?" · "+t.hoTakenBy+" "+staffName(h.acceptedBy)+" "+when(h.acceptedAt):"";
 /** Written, sent, read, accepted: from the handover's own status (a note in the inbox is written and sent; acknowledged is accepted). */
 const progress=(h:Json)=>{const st=str(h.status),done=[true,true,st==="ACKNOWLEDGED",st==="ACKNOWLEDGED"],words=[t.stWritten,t.stSent,t.stRead,t.stAccepted],last=done.lastIndexOf(true);
  return <div><ol className={d2.steps} aria-label={t.hoProgress}>{words.map((w,i)=><li key={w}><span className={d2.step} data-done={done[i]||undefined} title={w}>{done[i]?<Check aria-hidden="true"/>:null}<span className="visually-hidden">{w}{done[i]?" ✓":""}</span></span></li>)}</ol><span className={d2.stepWord}>{words[last]}</span></div>;};
 const hoKey=(h:Json):string=>hoSort.key==="patient"?patientName(h.patientId):hoSort.key==="note"?str(h.situation):hoSort.key==="from"?staffName(senderOf(h)):t.waitingAccept;
 const hoShown=(received.rows??[]).filter(h=>matches(hoQuery,patientName(h.patientId),str(h.situation),staffName(senderOf(h)))).sort((a,b)=>hoKey(a).localeCompare(hoKey(b),lang)*hoSort.dir);
 // Eight notes a page, as drawn; the note a notification opened is on the first page.
 const hoFocused=(h:Json)=>!!focusHandoverId&&str(h.handoverId).toLowerCase()===focusHandoverId;
 const hoPaged=usePages([...hoShown.filter(hoFocused),...hoShown.filter(h=>!hoFocused(h))],hoQuery);
 const hoHead=(k:typeof hoSort.key,label:string)=><SortHead label={label} on={hoSort.key===k} dir={hoSort.dir===1?"asc":"desc"} onSort={()=>setHoSort(x=>({key:k,dir:x.key===k?(-x.dir as 1|-1):1}))}/>;
 // The drawn title names the night shift: said when every note received was written for that shift.
 const fromNight=!!received.rows?.length&&received.rows.every(h=>/\bnight\b|\bnuit\b/i.test(str(h.shiftLabel)));
 const sentOpen=(sentByMe.rows??[]).filter(h=>str(h.status)==="SUBMITTED");
 const hoTop=<>
  <section className={d2.notesCard} aria-labelledby="ho-notes-title" data-handover-notes="">
   <h2 id="ho-notes-title">{fromNight?t.hoNightTitle:t.hoNotesTitle}</h2><small>{t.acceptSub}</small>
   {side(received,t.noHandovers,rows=><>
    <ListTools lang={lang} query={hoQuery} onQuery={setHoQuery} shown={hoShown.length} total={rows.length} label={t.hoSearch}/>
    <div className={listIn}><table className={listClass}>
     <thead><tr>{hoHead("patient",t.patient)}{hoHead("note",t.colNote)}{hoHead("from",t.hoFrom)}{hoHead("state",t.hoState)}<th scope="col"><WordIcon words={t.hoAction}/>{t.hoAction}</th></tr></thead>
     <tbody>{hoPaged.part.map(h=>{const id=str(h.handoverId),name=patientName(h.patientId);return <tr key={id} data-focused={hoFocused(h)||undefined}>
      <td data-label={t.patient}><span className={d2.who}><span className={d2.avatar} aria-hidden="true">{initials(who[str(h.patientId)]?.name??"")}</span><b>{name}</b></span></td>
      <td data-label={t.colNote}>{str(h.situation)||"—"}</td>
      <td data-label={t.hoFrom}>{staffName(senderOf(h))}</td>
      <td data-label={t.hoState}><span className={d2.pill} data-tone="warn">{t.waitingAccept}</span>{toWard(h)?<> <span className={d2.pill} data-tone={h.late===true?"urg":"info"} data-handover-for-ward="">{h.late===true?t.hoLate:t.hoForWard}</span></>:null}</td>
      <td data-label={t.hoAction} data-action=""><div className={d2.acts}>
       <button type="button" className={"button-primary "+d2.rowBtn} data-handover-accept="" disabled={busy} onClick={()=>void sure(t.acknowledge,h.patientId,()=>void act("ho-ack-"+id,"handovers/"+id+"/acknowledge",{}))}><Check aria-hidden="true"/>{t.accept}</button>
       {/* Given to the ward's next shift: there is nobody to send it back to. It is accepted, or its sender withdraws it. */}
       {toWard(h)?null:<button type="button" className={"button-secondary "+d2.rowBtn} disabled={busy} onClick={()=>setSendBack({h,reason:"",error:""})}><Undo2 aria-hidden="true"/>{t.sendBack}</button>}
      </div></td>
     </tr>;})}</tbody></table></div>
    <ListFoot lang={lang} paging={hoPaged.foot}/>
   </>)}
  </section>
  {/* A patient has one open handover at a time: a second one is refused until the first is accepted or withdrawn. The sender withdraws it here. */}
  {sentOpen.length?<section className={d2.notesCard} aria-labelledby="ho-sent-title" data-handover-sent-open="">
   <h2 id="ho-sent-title">{t.sentWaiting}</h2>
   <div className={listIn}><table className={listClass}>
    <thead><tr><th scope="col"><WordIcon words={t.patient}/>{t.patient}</th><th scope="col"><WordIcon words={t.colNote}/>{t.colNote}</th><th scope="col"><WordIcon words={t.hoTo}/>{t.hoTo}</th><th scope="col"><WordIcon words={t.hoAction}/>{t.hoAction}</th></tr></thead>
    <tbody>{sentOpen.map(h=><tr key={str(h.handoverId)}>
     <td data-label={t.patient}><b>{patientName(h.patientId)}</b></td>
     <td data-label={t.colNote}>{str(h.situation)||"—"}</td>
     <td data-label={t.hoTo}>{toWard(h)?<>{t.hoNextShift}{h.late===true?<> <span className={d2.pill} data-tone="urg">{t.hoLate}</span></>:null}</>:staffName(h.receiverId)}</td>
     <td data-label={t.hoAction} data-action=""><button type="button" className={"button-secondary "+d2.rowBtn} disabled={busy} onClick={()=>setSendBack({h,reason:"",error:"",withdraw:true})}><Undo2 aria-hidden="true"/>{t.withdraw}</button></td>
    </tr>)}</tbody></table></div>
  </section>:null}
  <PrintRow start><button type="button" className={printButton} disabled={!received.rows?.length} aria-haspopup="dialog" onClick={()=>printNurseList(t.sheetTitle,[t.patient,t.colNote,t.colReceived,t.colState],
   (received.rows??[]).map(h=>[patientName(h.patientId),str(h.situation),when(h.submittedAt)+unverified(h),t.waitingAccept]),lang)}><Printer aria-hidden="true"/>{t.printSheet}</button></PrintRow>
  <NurseHandoverRound lang={lang} onSent={()=>setTick(n=>n+1)}/>
 </>;
 // <total-nurse-3> begin: Handover > Write handover is the drawn full page for the nurse (the side panel below stays for the other roles)
 if(drawnOnly&&view==="M10-S04"&&writingHandover&&!locked)return <section className={styles.root} lang={lang} data-real-screen-id={view}>
  <NurseWriteHandover received={received.rows??[]} onClose={message=>{setWritingHandover(false);if(message)setNotice(message);setTick(n=>n+1);window.scrollTo(0,0);}}/>
 </section>;
 // <total-nurse-3> end
 return <Dw3Page className={styles.root+" "+kit.page} lang={lang} data-real-screen-id={view}>
  {head}
  {view==="M10-S04"&&!locked&&hoTop}
  {/* PATIENT SAFETY: the handover the last shift wrote for the whole ward, accepted here by another nurse. Not drawn: after the drawn page head. */}
  {view==="M10-S04"&&!locked&&<WardNotes l={lang==="fr"?"fr":"en"}/>}
  {/* Drawn Tasks and Handover have no patient strip: it shows there only once a patient is chosen (a task or a handover opened). */}
  {!drawnOnly&&!locked&&(ok(f.patient)||(view!=="M10-S03"&&view!=="M10-S04"))?<section className={styles.context} aria-label={t.context}>
   {f.patient&&ok(f.patient)?<>
    <div id="nw-pat" data-patient={f.patient}>
     <PatientBanner name={patientName(f.patient)} allergy={allergyStatus} lang={lang}/>
    </div>
    <div className={styles.actions} aria-label={t.openFor}>
     {([["M05-S01",FileText,t.chart],["M06-S01",Activity,t.vitals],["M09-S01",Pill,t.mar]] as const).map(([target,Icon,label])=>
      <PatientTaskLink key={target} screen={target} patient={f.patient} encounter={ok(f.encounter)?f.encounter:null} className={styles.linkAction}><Icon aria-hidden="true"/>{label}</PatientTaskLink>)}
    </div>
   </>:<StateMessage kind="empty" message={t.noContext}/>}
  </section>:null}
  {dirty&&<div className={styles.notice}><p role="status">{t.unsaved}</p><button type="button" disabled={busy} onClick={()=>askLeave(clearDrafts)}><Eraser aria-hidden="true"/>{t.clear}</button></div>}
  <dialog onKeyDown={containDialogFocus} ref={dialog} aria-labelledby="nursing-leave-title" onCancel={event=>{event.preventDefault();setConfirmLeave(false);leaveAction.current=null;}}><h2 id="nursing-leave-title">{t.discardTitle}</h2><p>{t.unsaved}</p><div className={styles.actions}><button type="button" onClick={()=>{setConfirmLeave(false);leaveAction.current=null;}}><Pencil aria-hidden="true"/>{t.keep}</button><button type="button" onClick={()=>{const action=leaveAction.current;leaveAction.current=null;clearDrafts();setConfirmLeave(false);action?.();}}><Trash2 aria-hidden="true"/>{t.discard}</button></div></dialog>
  <fieldset disabled={busy} className={styles.work} aria-busy={busy}>
  {view==="M10-S01"&&!locked&&<div className={kit.kpis} data-nursing-kpis="">
   {([[t.kForMe,source==="mine"&&state==="ready"&&!loading?tasks.length:null,ListChecks,""],[t.kToVerify,toVerify.rows?toVerify.rows.length:null,ClipboardCheck,"warn"],[t.kMissed,state==="ready"&&!loading?tasks.filter(r=>r.overdue===true).length:null,CircleAlert,"urg"]] as const).filter(([label])=>label!==t.kToVerify||!toVerify.failure).map(([label,value,Icon,tone])=>
    <div key={label} className={cx(kit.kpi,tone||undefined)} data-tone={tone||undefined}><span aria-hidden="true"><Icon/></span><div><b>{value??"—"}</b><small>{label}</small></div></div>)}
  </div>}
  {view==="M10-S01"&&!locked&&<div className={styles.panel+" "+kit.listCard} data-drawn-list="">
   <p>{t.start}</p>
   <TabList idPrefix="nw-list" label={t.tabs} active={source} onChange={setSource} tabs={[
    {key:"mine",label:t.mine,count:source==="mine"&&state==="ready"&&!loading?tasks.length:undefined},
    {key:"ward",label:t.tabWard,count:source==="ward"&&ok(f.ward)&&state==="ready"&&!loading?tasks.length:undefined},
    {key:"verify",label:t.toVerify,count:toVerify.rows?.length,urgent:!!toVerify.rows?.length}]}/>
   <TabPanel idPrefix="nw-list" tabKey={source} active>
   {source==="verify"?side(toVerify,t.noVerify,rows=>taskTable(rows,row=>openContext(row,"M10-S03"),t.openTask)):<>
    {source==="ward"&&<div className={"form-stack "+styles.picker}><WardPicker id="nw-ward" value={f.ward} onChange={set("ward")} lang={lang} label={t.ward}/></div>}
    {source==="ward"&&!ok(f.ward)?<StateMessage kind="empty" message={t.wardFirst}/>:<>
     {state==="ready"&&tasks.length>0&&<div data-drawn-tools="">
      <div className={kit.bar}><label className={kit.search}><Search aria-hidden="true"/><input type="search" aria-label={t.search} placeholder={t.search} value={workQuery} onChange={e=>setWorkQuery(e.target.value)}/></label><span className={kit.count} role="status">{ofText(lang,filteredTasks.length,tasks.length)}</span></div>
      <div className={kit.chips} role="group" aria-label={t.search}>
       <button type="button" className={kit.chip} aria-pressed={!overdueOnly&&!criticalOnly} onClick={()=>{setOverdueOnly(false);setCriticalOnly(false);}}><span>{t.allTasks}</span><em>{tasks.length}</em></button>
       <button type="button" className={kit.chip} aria-pressed={overdueOnly} onClick={()=>setOverdueOnly(v=>!v)}><span>{t.overdue}</span><em>{tasks.filter(r=>r.overdue===true).length}</em></button>
       <button type="button" className={kit.chip} aria-pressed={criticalOnly} onClick={()=>setCriticalOnly(v=>!v)}><span>{t.critical}</span><em>{tasks.filter(r=>r.critical===true).length}</em></button>
      </div>
     </div>}
     {loading?<StateMessage kind="loading" message={t.loading}/>:readFailure?unread(readFailure,()=>void reload()):state==="ready"?taskTable(filteredTasks,row=>openContext(row,"M10-S02")):null}
    </>}
   </>}
   </TabPanel>
   <TaskAssignment initialWard={f.ward} openRequest={assignRound} ownOpenButton={false}/>
  </div>}
  {view==="M10-S01"&&!locked&&<ChartGrid data-nursing-charts="">
   <ChartCard title={t.byState}><Ring rows={[...tasks.reduce((m,r)=>{const k=display(r.status);m.set(k,(m.get(k)??0)+1);return m;},new Map<string,number>())] as ChartRow[]} label={t.byState} empty={t.empty}/></ChartCard>
   <ChartCard title={t.byPerson}><NotYet lang={lang}/></ChartCard>
  </ChartGrid>}

  {view==="M10-S02"&&!locked&&<div className={styles.panel}>
   <form className="form-stack" noValidate onSubmit={noSubmit}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.patient} columns={2}>{stayPicker}</FormSection>
    {f.encounter?<FormSection legend={t.plans}>
     {side(planList,t.noPlans,rows=><Field lang={lang} label={t.choosePlan}><select disabled={dirty} id="nw-plan" value={f.plan} onChange={e=>{const id=e.target.value;set("plan")(id);if(id)void loadPlan(id);}}><option value="">{t.select}</option>{rows.map(planOption)}</select></Field>)}
    </FormSection>:null}
    <FormSection legend={t.planDetails} columns={2}>
     <Field lang={lang} label={t.title} required><input id="nw-title" value={f.title} maxLength={200} onChange={e=>set("title")(e.target.value)}/></Field>
     <Field lang={lang} label={t.reviewDate}><DateInput type="date" id="nw-rd" value={f.reviewDate} onChange={e=>set("reviewDate")(e.target.value)}/></Field>
     <Field lang={lang} label={t.goals} wide><textarea id="nw-goals" rows={3} value={f.goals} onChange={e=>set("goals")(e.target.value)}/></Field>
     <Field lang={lang} label={t.targetDate}><DateInput type="date" id="nw-gd" value={f.targetDate} onChange={e=>set("targetDate")(e.target.value)}/></Field>
     <Field lang={lang} label={t.frequency}><input id="nw-fr" value={f.frequency} maxLength={100} onChange={e=>set("frequency")(e.target.value)}/></Field>
     <Field lang={lang} label={t.activities} wide><textarea id="nw-acts" rows={3} value={f.activities} onChange={e=>set("activities")(e.target.value)}/></Field>
    </FormSection>
    <div className={styles.actions}>
     <button className={planDoc?.status==="DRAFT"?undefined:styles.primaryAction} type="button" disabled={busy||!ok(f.encounter)||!ok(f.patient)||!contentOk()} onClick={()=>void act("plan-create","encounters/"+f.encounter.toLowerCase()+"/care-plans",{patientId:f.patient.toLowerCase(),content:content()},async data=>{setF(previous=>({...previous,plan:str(data.planId)}));await loadPlan(str(data.planId));})}><Save aria-hidden="true"/>{t.createDraft}</button>
     {planDoc?.status==="DRAFT"&&<button type="button" disabled={busy||!contentOk()} onClick={()=>void act("plan-draft-"+f.plan+version(planDoc),"care-plans/"+f.plan.toLowerCase()+"/draft-revision",{expectedVersion:version(planDoc),content:content()},()=>loadPlan())}><Pencil aria-hidden="true"/>{t.saveDraft}</button>}
     <button className={planDoc?.status==="DRAFT"?styles.primaryAction:undefined} type="button" disabled={busy||!planDoc||planDoc.status!=="DRAFT"||deny("care-plans/"+f.plan+"/publish")} onClick={()=>void sure(t.publish,f.patient,()=>void act("plan-publish-"+f.plan+version(planDoc),"care-plans/"+f.plan.toLowerCase()+"/publish",{expectedVersion:version(planDoc)},()=>loadPlan()))}><Send aria-hidden="true"/>{t.publish}</button>
     <button type="button" disabled={busy||!planDoc||planDoc.status!=="ACTIVE"||!contentOk()} onClick={()=>void act("plan-revise-"+f.plan+version(planDoc),"care-plans/"+f.plan.toLowerCase()+"/revisions",{expectedVersion:version(planDoc),baseRevision:typeof planDoc?.approvedRevision==="number"?planDoc.approvedRevision:1,content:content()},()=>loadPlan())}><FilePen aria-hidden="true"/>{t.proposeRevision}</button></div>
   </form>
   {planDoc&&<><h2>{t.revisions}</h2><p>{display(planDoc.status)}</p>
    <ul>{revs.map(r=><li key={String(r.revision)}>#{String(r.revision)} · {display(r.status)} · {str((r.content as Json|undefined)?.title)}</li>)}</ul>
    {revs.length>0&&<section className={styles.revision}><h2>{t.currentContent} #{String(revs[revs.length-1].revision)}</h2>{planContent(revs[revs.length-1].content as Json|undefined)}</section>}</>}
   {f.encounter?<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();const policy=activePolicies.find(p=>p.policyId===f.policy);if(!taskReady||!policy)return;
     void act("task-create","encounters/"+f.encounter.toLowerCase()+"/tasks",{patientId:f.patient.toLowerCase(),categorySystem:str(policy.categorySystem),categoryCode:str(policy.categoryCode),categoryDisplay:f.categoryName.trim(),description:f.taskDescription.trim(),priority:f.priority,dueAt:facilityInputToIso(f.dueAt)||new Date(f.dueAt).toISOString(),...(f.taskPlan?{carePlanId:f.taskPlan}:{})},
      async()=>{baseline.current=JSON.stringify(draftKeys.map(()=>""));setF(previous=>({...previous,policy:"",categoryName:"",taskDescription:"",priority:"",dueAt:"",taskPlan:""}));});}}>
    <h2>{t.newTask}</h2>
    {side(policies,t.noPolicy+" "+t.policyWhere,()=>!activePolicies.length?<p role="status">{t.noPolicy} {t.policyWhere}</p>:<>
     <FormSection legend={t.newTask} columns={2}>
      <Field lang={lang} label={t.taskPolicy} required><select id="nw-tpol" value={f.policy} onChange={e=>set("policy")(e.target.value)}><option value="">{t.select}</option>{activePolicies.map(p=><option key={str(p.policyId)} value={str(p.policyId)}>{stateLabel(p.categoryCode,lang)} · {str(p.sourceRef)}</option>)}</select></Field>
      <Field lang={lang} label={t.categoryName} required><input id="nw-tcat" value={f.categoryName} maxLength={200} onChange={e=>set("categoryName")(e.target.value)}/></Field>
      <Field lang={lang} label={t.taskDescription} required wide><textarea id="nw-tdesc" rows={3} maxLength={500} value={f.taskDescription} onChange={e=>set("taskDescription")(e.target.value)}/></Field>
      <Field lang={lang} label={t.priority} required><select id="nw-tpri" value={f.priority} onChange={e=>set("priority")(e.target.value)}><option value="">{t.select}</option><option value="ROUTINE">{t.routine}</option><option value="URGENT">{t.urgent}</option><option value="ASAP">{t.asap}</option><option value="STAT">{t.stat}</option></select></Field>
      <FacilityDateTimeInput id="nw-tdue" lang={lang} label={t.dueAt} required value={f.dueAt} onChange={set("dueAt")}/>
      <Field lang={lang} label={t.carePlanLink}><select id="nw-tplan" value={f.taskPlan} onChange={e=>set("taskPlan")(e.target.value)}><option value="">{t.select}</option>{(planList.rows??[]).filter(p=>p.status==="ACTIVE"||p.status==="REVISED").map(planOption)}</select></Field>
     </FormSection>
     <FormActions primary={t.createTask} icon={<Plus aria-hidden="true"/>} primaryClassName={styles.primaryAction} busy={busy} disabled={!taskReady}/></>)}
   </form>:null}
  </div>}

  {/* Drawn Tasks (3-nurse.html): figures, tabs, the list with its chips and the charts. A task opened from the list opens in the task panel below. */}
  {drawnOnly&&view==="M10-S03"&&!locked&&newTask&&<NurseNewTask onClose={()=>setNewTask(false)} onSaved={message=>{setNewTask(false);setNotice(message);setListRound(n=>n+1);}}/>}
  {view==="M10-S03"&&!locked&&<NurseTasksList key={listRound} lang={lang} onOpen={drawnOnly?undefined:row=>openContext(row,"M10-S03")} onChanged={()=>setTick(n=>n+1)}/>}
  {!drawnOnly&&view==="M10-S03"&&!locked&&<div className={styles.panel}>
   <form className="form-stack" noValidate onSubmit={noSubmit}>
    <FormSection legend={t.task}>
     <Field lang={lang} label={t.chooseTask} required><select disabled={dirty} id="nw-task" value={f.task} onChange={e=>{const row=taskOptions.find(r=>r.taskId===e.target.value);if(row)openContext(row,"M10-S03");else if(!e.target.value)set("task")("");}}>
      <option value="">{t.select}</option>
      {f.task&&!taskOptions.some(r=>r.taskId===f.task)&&<option value={f.task}>{taskDoc?taskLabel(taskDoc):t.chosenTask}</option>}
      {taskOptions.map(r=><option key={str(r.taskId)} value={str(r.taskId)}>{taskLabel(r)}</option>)}</select></Field>
    </FormSection>
    {loading?<StateMessage kind="loading" message={t.loading}/>:readFailure?unread(readFailure,()=>void (ok(f.task)?loadTask():reload())):state==="ready"&&!taskOptions.length&&!f.task?<StateMessage kind="empty" message={t.empty}/>:null}
    {toVerify.failure&&unread(toVerify.failure,()=>setTick(n=>n+1))}
    {/* The chosen task opens in the detail panel over the task lists, never below them. */}
    <DetailPanel open={ok(f.task)} onClose={()=>askLeave(()=>{clearDrafts();set("task")("");})} title={taskDoc?patientName(taskDoc.patientId)+" · "+str(taskDoc.categoryDisplay):t.task} closeLabel={lang==="fr"?"Fermer":"Close"} wide>
    {notice&&<p className={styles.notice} role="status">{notice}</p>}
    {!taskDoc&&(readFailure?unread(readFailure,()=>void loadTask()):!notice&&<StateMessage kind="loading" message={t.loading}/>)}
    {taskDoc&&<>
     <p><strong>{patientName(taskDoc.patientId)}</strong> · {str(taskDoc.categoryDisplay)} · {str(taskDoc.description)}</p>
     <p>{display(taskDoc.status)} · {display(taskDoc.priority)} · {t.due} {when(taskDoc.dueAt)} · <strong>{taskDoc.overdue===true?t.overdue:t.onTime}</strong>{taskDoc.critical===true?" · "+t.critical:""}{taskDoc.requiresVerification===true?" · "+t.needsCheck:""}{str(taskDoc.escalatedAt)?" · "+t.escalated+" "+when(taskDoc.escalatedAt):""}</p>
     <FormSection legend={t.outcome} columns={2}>
      <Field lang={lang} label={t.note} wide><textarea id="nw-note" rows={3} maxLength={500} value={f.note} onChange={e=>set("note")(e.target.value)}/></Field>
      {reasonField("task")}
     </FormSection>
     <div className={styles.actions}>
      <button className={taskDoc.status==="PERFORMED"?undefined:styles.primaryAction} type="button" disabled={busy||taskDoc.status!=="ASSIGNED"} onClick={()=>void sure(t.perform,f.patient,()=>void act("perform-"+f.task+version(taskDoc),"tasks/"+f.task.toLowerCase()+"/perform",{expectedVersion:version(taskDoc),...(f.note.trim()?{note:f.note.trim()}:{})},()=>loadTask()))}><ClipboardCheck aria-hidden="true"/>{t.perform}</button>
      <button type="button" disabled={busy||taskDoc.status!=="ASSIGNED"||!why("task")||deny("tasks/"+f.task+"/not-done")} onClick={()=>void sure(t.notDone,f.patient,()=>void act("notdone-"+f.task+version(taskDoc),"tasks/"+f.task.toLowerCase()+"/not-done",{expectedVersion:version(taskDoc),reasonCode:f.reason,...(f.note.trim()?{note:f.note.trim()}:{})},()=>loadTask()),true)}><Ban aria-hidden="true"/>{t.notDone}</button>
      <button className={taskDoc.status==="PERFORMED"?styles.primaryAction:undefined} type="button" disabled={busy||taskDoc.status!=="PERFORMED"||taskDoc.requiresVerification!==true||deny("tasks/"+f.task+"/verify")} onClick={()=>void sure(t.verify,f.patient,()=>void act("verify-"+f.task+version(taskDoc),"tasks/"+f.task.toLowerCase()+"/verify",{expectedVersion:version(taskDoc)},()=>loadTask()))}><Check aria-hidden="true"/>{t.verify}</button></div>
     {roleNote("tasks/"+f.task+"/verify")}{roleNote("tasks/"+f.task+"/not-done")}
     <FormSection legend={t.assignment}>
      <StaffSelect id="nw-asg" lang={lang} label={t.assignee} value={f.assignee} onChange={set("assignee")} text={staffText}/>
     </FormSection>
     <div className={styles.actions}>
      <button type="button" disabled={busy||!ok(f.assignee)||(taskDoc.status!=="PLANNED"&&taskDoc.status!=="ASSIGNED")} onClick={()=>void act("assign-"+f.task+version(taskDoc)+f.assignee,"tasks/"+f.task.toLowerCase()+"/assign",{expectedVersion:version(taskDoc),assigneeId:f.assignee.toLowerCase()},()=>loadTask())}><UserPlus aria-hidden="true"/>{t.assign}</button>
      <button type="button" disabled={busy||!why("task")||(taskDoc.status!=="PLANNED"&&taskDoc.status!=="ASSIGNED")||deny("tasks/"+f.task+"/cancel")} onClick={()=>void sure(t.cancel,f.patient,()=>void act("cancel-"+f.task+version(taskDoc),"tasks/"+f.task.toLowerCase()+"/cancel",{expectedVersion:version(taskDoc),reasonCode:f.reason},()=>loadTask()),true)}><X aria-hidden="true"/>{t.cancel}</button></div>
     <h2>{t.events}</h2><ol>{arr(taskDoc.events).map(e=><li key={String(e.seq)}>{display(e.type)} · {when(e.at)}</li>)}</ol></>}
    </DetailPanel>
   </form>
  </div>}

  {view==="M10-S04"&&!locked&&<>
   <ul className={d2.tiles} aria-label={t.tilesLabel} data-handover-tiles="">
    {([[t.tWaiting,received.rows?received.rows.length:null,Inbox],[t.tUnstable,null,TriangleAlert],[t.tSentOpen,null,Send],[t.tAccepted,null,CircleCheck]] as const).map(([label,value,Icon])=>
     <li key={label} className={d2.tile}><span aria-hidden="true"><Icon/></span><div><small>{label}</small><b>{value??"—"}</b>{value===null&&<span className="visually-hidden">{t.noFigure}</span>}</div></li>)}
   </ul>
   <div className={d2.boxTabs} role="tablist" aria-label={t.hoTabs}>
    {([["me",t.hoForMe,LayoutGrid,received.rows?.length],["sent",t.hoSentByMe,Send,f.encounter?stayHandovers.rows?.length:sentByMe.rows?.length],["history",t.hoHistory,History,undefined]] as const).map(([k,label,Icon,n])=>
     <button key={k} id={"ho-tab-"+k} type="button" role="tab" aria-selected={hoTab===k} aria-controls="ho-panel" className={d2.boxTab} onClick={()=>setHoTab(k)}><Icon aria-hidden="true"/>{label}{typeof n==="number"?" ("+n+")":""}</button>)}
   </div>
   <section id="ho-panel" role="tabpanel" aria-labelledby={"ho-tab-"+hoTab} className={d2.hoCard} data-handover-list="">
    <div className={d2.hoHead}><span aria-hidden="true"><LayoutGrid/></span><h2>{t.hoList}</h2></div>
    {hoTab==="me"?side(received,t.noHandovers,rows=><div className={listIn}><table className={listClass}>
     <thead><tr><th scope="col"><WordIcon words={t.hoNumber}/>{t.hoNumber}</th><th scope="col"><WordIcon words={t.hoShift}/>{t.hoShift}</th><th scope="col"><WordIcon words={t.hoFrom}/>{t.hoFrom}</th><th scope="col"><WordIcon words={t.hoTo}/>{t.hoTo}</th><th scope="col"><WordIcon words={t.hoPatients}/>{t.hoPatients}</th><th scope="col"><WordIcon words={t.hoProgress}/>{t.hoProgress}</th><th scope="col"><WordIcon words={t.hoAction}/>{t.hoAction}</th></tr></thead>
     <tbody>{rows.map(h=>{const id=str(h.handoverId);return <tr key={id} data-focused={focusHandoverId&&id.toLowerCase()===focusHandoverId||undefined}>
      <td data-label={t.hoNumber}><span title={t.noFigure}>—</span></td>
      <td data-label={t.hoShift}>{when(h.submittedAt)}{unverified(h)}</td>
      <td data-label={t.hoFrom}>{staffName(senderOf(h))}</td>
      <td data-label={t.hoTo}>{toWard(h)?t.hoNextShift:t.me}</td>
      <td data-label={t.hoPatients}>{patientName(h.patientId)}</td>
      <td data-label={t.hoProgress}>{progress(h)}</td>
      <td data-label={t.hoAction}><button type="button" className={"button-primary "+d2.rowBtn} onClick={()=>setHoOpenId(id)}><Eye aria-hidden="true"/>{t.hoOpen}</button></td>
     </tr>;})}</tbody></table></div>)
    :hoTab==="sent"?(f.encounter?<>
     <div className="form-stack"><FormSection legend={t.reject+" / "+t.withdraw}>{reasonField("handover")}</FormSection></div>
     {side(stayHandovers,t.noSent,rows=><ul className={styles.cards}>{rows.map(h=><li className={styles.revision} key={str(h.handoverId)}><p>{display(h.status)} · {t.submittedAt} {when(h.submittedAt)}{unverified(h)}{takenBy(h)}</p>{progress(h)}{sbar(h)}
      {h.status==="SUBMITTED"&&<div className={styles.actions}><button type="button" disabled={busy||!why("handover")} onClick={()=>void sure(t.withdraw,f.patient,()=>void act("ho-withdraw-"+str(h.handoverId),"handovers/"+str(h.handoverId)+"/withdraw",{reasonCode:f.reason}),true)}><Undo2 aria-hidden="true"/>{t.withdraw}</button></div>}</li>)}</ul>)}
    </>:side(sentByMe,t.noSent,rows=><ul className={styles.cards}>{rows.map(h=><li className={styles.revision} key={str(h.handoverId)}><p data-handover-taken-by={str(h.acceptedBy)||undefined}><b>{patientName(h.patientId)}</b> · {toWard(h)?t.hoNextShift+" · ":""}{display(h.status)} · {t.submittedAt} {when(h.submittedAt)}{unverified(h)}{takenBy(h)}</p>{progress(h)}{sbar(h)}</li>)}</ul>))
    :<p className={d2.quiet} role="status">{t.historyNotYet}</p>}
   </section>
   {/* "Open": the whole note (SBAR, what is carried over), with Accept, Send back, the chart and printing. */}
   <DetailPanel open={!!hoOpen} onClose={()=>setHoOpenId("")} title={hoOpen?patientName(hoOpen.patientId):t.hoList} closeLabel={lang==="fr"?"Fermer":"Close"} wide>
    {hoOpen&&<>
     <p>{t.submittedAt} {when(hoOpen.submittedAt)} · {t.hoFrom} {staffName(senderOf(hoOpen))}{unverified(hoOpen)}</p>
     {progress(hoOpen)}
     <HandoverCarryOverSummary handover={hoOpen}/>
     {sbar(hoOpen)}
     <div className={styles.actions}>
      <button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>void sure(t.acknowledge,hoOpen.patientId,()=>void act("ho-ack-"+str(hoOpen.handoverId),"handovers/"+str(hoOpen.handoverId)+"/acknowledge",{},async()=>setHoOpenId("")))}><Check aria-hidden="true"/>{t.accept}</button>
      {toWard(hoOpen)?null:<button type="button" disabled={busy} onClick={()=>setSendBack({h:hoOpen,reason:"",error:""})}><Undo2 aria-hidden="true"/>{t.sendBack}</button>}
      {ok(str(hoOpen.patientId))&&<PatientTaskLink screen="M05-S01" patient={str(hoOpen.patientId)} encounter={ok(str(hoOpen.encounterId))?str(hoOpen.encounterId):null} className={styles.linkAction}><FileText aria-hidden="true"/>{t.chart}</PatientTaskLink>}
      <button type="button" className={actions.secondary} aria-haspopup="dialog" onClick={()=>printNote(hoOpen)}><Printer aria-hidden="true"/>{t.print}</button>
     </div>
    </>}
   </DetailPanel>
   <InFrontDialog open={sendBack!==null} onClose={()=>setSendBack(null)} title={sendBack?.withdraw?t.withdrawTitle:t.sendBackTitle} icon={Undo2} lang={lang} busy={busy} size="simple"
    patient={sendBack&&ok(str(sendBack.h.patientId))?{name:patientName(sendBack.h.patientId)}:undefined}>
    {sendBack&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();const reason=sendBack.reason;
      if(!isNursingReason("handover",reason)){setSendBack({...sendBack,error:t.chooseReasonFirst});return;}
      const h=sendBack.h;setSendBack(null);void act((sendBack.withdraw?"ho-withdraw-":"ho-rej-")+str(h.handoverId),"handovers/"+str(h.handoverId)+(sendBack.withdraw?"/withdraw":"/reject"),{reasonCode:reason},async()=>setHoOpenId(""));}}>
     <p>{str(sendBack.h.situation)}</p>
     <Field lang={lang} label={t.sendBackReason} required><select id="ho-back-reason" value={sendBack.reason} required onChange={e=>setSendBack(x=>x&&{...x,reason:e.target.value,error:""})}><option value="">{t.chooseReason}</option>{NURSING_REASONS.handover.map(r=><option key={r.code} value={r.code}>{lang==="fr"?r.fr:r.en}</option>)}</select></Field>
     {sendBack.error&&<p role="alert" className={d2.alert}>{sendBack.error}</p>}
     <div className={styles.actions}><button type="submit" className={styles.primaryAction}><Undo2 aria-hidden="true"/>{sendBack.withdraw?t.withdraw:t.sendBack}</button></div>
    </form>}
   </InFrontDialog>
   <DetailPanel open={handoverOpen} onClose={()=>setHandoverOpen(false)} title={t.newHandover} closeLabel={lang==="fr"?"Fermer":"Close"} wide>
   {notice&&<p className={styles.notice} role="status">{notice}</p>}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!handoverReady)return;
     void sure(t.submit,f.patient,()=>void act("ho-submit","encounters/"+f.encounter.toLowerCase()+"/handovers",{patientId:f.patient.toLowerCase(),receiverId:f.receiver.toLowerCase(),situation:f.situation.trim(),background:f.background.trim(),assessment:f.assessment.trim(),recommendation:f.recommendation.trim(),outstandingTaskIds:carry.outstandingTaskIds,dueDoseIds:carry.dueDoseIds},
      async()=>{setHandoverOpen(false);baseline.current=JSON.stringify(draftKeys.map(()=>""));setHoChecks({allergies:false,mar:false,vitals:false,tasks:false});setF(previous=>({...previous,situation:"",background:"",assessment:"",recommendation:"",outstanding:"",receiver:"",reason:""}));}));}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.patient} columns={2}>
     {stayPicker}
     <StaffSelect receiver id="nw-rcv" lang={lang} label={t.receiver} required value={f.receiver} onChange={set("receiver")} text={staffText}/>
    </FormSection>
    {f.encounter&&<div className={styles.hoHelperBar}>
     <div>
      <strong>{lang==="fr"?"Aide à la rédaction SBAR depuis le séjour":"Draft SBAR from live stay context"}</strong>
      <p className={styles.muted}>{lang==="fr"?"Pré-remplit les champs SBAR vides uniquement avec les données réelles chargées (allergies, plans de soins actifs et tâches ouvertes).":"Pre-fills empty SBAR fields using only loaded stay data (allergies, active care plans, and open nursing tasks)."}</p>
     </div>
     <button type="button" className={actions.secondary} onClick={()=>{
      const open=(stayTasks.rows??[]).filter(r=>r.status==="PLANNED"||r.status==="ASSIGNED");
      const overdueCount=open.filter(r=>r.overdue===true).length;
      const criticalCount=open.filter(r=>r.critical===true).length;
      const activePlans=(planList.rows??[]).filter(p=>p.status==="ACTIVE"||p.status==="REVISED");
      const allergyLine=allergyStatus.status==="present"?(lang==="fr"?`Allergies connues : ${allergyStatus.summary||"oui"}`:`Known allergies: ${allergyStatus.summary||"yes"}`):allergyStatus.status==="none"?(lang==="fr"?"Aucune allergie connue (NKDA)":"No known allergies (NKDA)"):allergyGapWords(allergyStatus.why,lang);
      setF(prev=>({
       ...prev,
       situation:prev.situation.trim()?prev.situation:(lang==="fr"?`${patientName(f.patient)} — Relève de poste. ${allergyLine}.`:`${patientName(f.patient)} — Shift handover. ${allergyLine}.`),
       background:prev.background.trim()?prev.background:(activePlans.length?(lang==="fr"?`Plans de soins actifs (${activePlans.length}) : ${activePlans.map(p=>str(p.title)||display(p.status)).join("; ")}.`:`Active care plans (${activePlans.length}): ${activePlans.map(p=>str(p.title)||display(p.status)).join("; ")}.`):(lang==="fr"?"Aucun plan de soins actif enregistré pour ce séjour.":"No active care plan recorded for this stay.")),
       assessment:prev.assessment.trim()?prev.assessment:(lang==="fr"?`${open.length} tâche(s) infirmière(s) ouverte(s)${overdueCount?`, dont ${overdueCount} en retard`:""}${criticalCount?` et ${criticalCount} critique(s)`:""}. Constantes / NEWS2 à vérifier selon protocole.`:`${open.length} open nursing task(s)${overdueCount?` (${overdueCount} overdue)`:""}${criticalCount?`, ${criticalCount} critical`:""}. Review latest vitals/NEWS2 per ward protocol.`),
       recommendation:prev.recommendation.trim()?prev.recommendation:(open.length?open.map(r=>`- ${str(r.categoryDisplay)}: ${str(r.description)} (${when(r.dueAt)})`).join("\n").slice(0,950):(lang==="fr"?"Poursuivre la surveillance habituelle du service.":"Continue routine ward monitoring and scheduled MAR round.")),
       outstanding:prev.outstanding.trim()?prev.outstanding:open.map(r=>str(r.taskId)).filter(Boolean).join(","),
      }));
     }}><ClipboardCheck aria-hidden="true"/>{lang==="fr"?"Pré-remplir le SBAR":"Draft SBAR from stay"}</button>
    </div>}
    <FormSection legend="SBAR" columns={2}>
     {(["situation","background","assessment","recommendation"] as const).map(key=><Field key={key} lang={lang} label={t[key]} required><textarea id={"nw-"+key} rows={4} maxLength={1000} value={f[key]} onChange={e=>set(key)(e.target.value)}/></Field>)}
    </FormSection>
    <div className={styles.hoChecklist} role="group" aria-label={lang==="fr"?"Liste de contrôle de sécurité de relève":"Shift handover safety checklist"}>
     <div className={styles.hoCheckHead}>
      <strong>{lang==="fr"?"Contrôle de sécurité au chevet avant transmission":"Bedside handover safety check"}</strong>
      <span>{Object.values(hoChecks).filter(Boolean).length} / 4</span>
     </div>
     <div className={styles.hoCheckGrid}>
      <label className={styles.check} htmlFor="nw-hocheck-allergies"><input id="nw-hocheck-allergies" type="checkbox" checked={hoChecks.allergies} onChange={e=>setHoChecks(c=>({...c,allergies:e.target.checked}))}/><span>{lang==="fr"?"Allergies et bracelet patient vérifiés":"Patient ID & allergies verified"}</span></label>
      <label className={styles.check} htmlFor="nw-hocheck-mar"><input id="nw-hocheck-mar" type="checkbox" checked={hoChecks.mar} onChange={e=>setHoChecks(c=>({...c,mar:e.target.checked}))}/><span>{lang==="fr"?"Doses MAR 24 h dues / en retard vérifiées":"24-Hr MAR due / overdue doses reviewed"}</span></label>
      <label className={styles.check} htmlFor="nw-hocheck-vitals"><input id="nw-hocheck-vitals" type="checkbox" checked={hoChecks.vitals} onChange={e=>setHoChecks(c=>({...c,vitals:e.target.checked}))}/><span>{lang==="fr"?"Dernières constantes & NEWS2 vérifiés":"Latest bedside vitals & NEWS2 reviewed"}</span></label>
      <label className={styles.check} htmlFor="nw-hocheck-tasks"><input id="nw-hocheck-tasks" type="checkbox" checked={hoChecks.tasks} onChange={e=>setHoChecks(c=>({...c,tasks:e.target.checked}))}/><span>{lang==="fr"?"Tâches en cours jointes à la relève":"Outstanding care tasks attached"}</span></label>
     </div>
    </div>
    {/* V497: the open tasks and due doses carried over to the receiver replace the old outstanding-task checkboxes (one picker, not two). */}
    {ok(f.encounter)&&ok(f.patient)&&<HandoverCarryOver key={f.encounter} encounterId={f.encounter} patientId={f.patient} onChange={sel=>setCarry(sel)}/>}
    <FormActions primary={t.submit} icon={<Send aria-hidden="true"/>} primaryClassName={styles.primaryAction} busy={busy} disabled={!handoverReady}/>
   </form>
   </DetailPanel>
  </>}

  {!drawnOnly&&view==="M10-S05"&&!locked&&<div className={styles.panel}>
   <h2>{t.reviewQueue}</h2>
   {side(reviewQueue,t.noReview,rows=><ul className={styles.cards}>{rows.map(p=><li className={styles.revision} key={str(p.planId)}><p><strong>{patientName(p.patientId)}</strong> · {str(p.title)} · {display(p.status)} · {when(p.proposedAt)}</p>
    <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>askLeave(()=>{loadingEpoch.current++;setPlanDoc(null);clearDrafts();setF(previous=>({...previous,patient:str(p.patientId),encounter:str(p.encounterId),plan:str(p.planId),task:""}));void read("care-plans/"+str(p.planId)).then(d=>{if(d&&d.planId===p.planId&&d.patientId===p.patientId&&d.encounterId===p.encounterId)setPlanDoc(d);});})}><ChevronRight aria-hidden="true"/>{t.openPlan}</button></div></li>)}</ul>)}
   <form className="form-stack" noValidate onSubmit={noSubmit}>
    <FormSection legend={t.patient} columns={2}>
     {stayPicker}
     {f.encounter?side(planList,t.noPlans,rows=><Field lang={lang} label={t.choosePlan}><select id="nw-plan" value={f.plan} onChange={e=>{const id=e.target.value;set("plan")(id);if(id)void loadPlan(id);}}><option value="">{t.select}</option>{rows.map(planOption)}</select></Field>):null}
    </FormSection>
    {/* A plan opened from the review queue opens in the detail panel over the queue, never below it. */}
    <DetailPanel open={ok(f.plan)} onClose={()=>askLeave(()=>{clearDrafts();set("plan")("");})} title={planDoc?patientName(planDoc.patientId)+" · "+(str(planDoc.title)||t.openPlan):t.openPlan} closeLabel={lang==="fr"?"Fermer":"Close"} wide>
    {notice&&<p className={styles.notice} role="status">{notice}</p>}
    {!planDoc&&(readFailure?unread(readFailure,()=>void loadPlan()):!notice&&<StateMessage kind="loading" message={t.loading}/>)}
    {planDoc&&<><p><strong>{patientName(planDoc.patientId)}</strong> · {display(planDoc.status)}</p>
     {revs.filter(r=>r.revision===planDoc.approvedRevision).map(r=><section className={styles.revision} key="approved"><h2>{t.currentContent} #{String(r.revision)}</h2>{planContent(r.content as Json|undefined)}</section>)}
     {pendingRev?<><h2>{t.pending} #{String(pendingRev.revision)}</h2><section className={styles.revision}>{planContent(pendingRev.content as Json|undefined)}</section></>:<p role="status">{t.noPending}</p>}
     {planDoc.status==="DRAFT"&&<div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy||deny("care-plans/"+f.plan+"/publish")} onClick={()=>void sure(t.publish,f.patient,()=>void act("plan-publish-"+f.plan+version(planDoc),"care-plans/"+f.plan.toLowerCase()+"/publish",{expectedVersion:version(planDoc)},()=>loadPlan()))}><Send aria-hidden="true"/>{t.publish}</button></div>}
     <FormSection legend={t.decisionReason}>{reasonField("plan")}</FormSection>
     {planDoc.status==="REVISED"&&pendingRev&&<div className={styles.actions}>
      <button className={styles.primaryAction} type="button" disabled={busy||deny("care-plans/"+f.plan+"/revisions/1/decision")} onClick={()=>void sure(t.approve,f.patient,()=>void act("plan-approve-"+f.plan+String(pendingRev.revision),"care-plans/"+f.plan.toLowerCase()+"/revisions/"+String(pendingRev.revision)+"/decision",{expectedVersion:version(planDoc),decision:"APPROVE"},()=>loadPlan()))}><Check aria-hidden="true"/>{t.approve}</button>
      <button type="button" disabled={busy||!why("plan")||deny("care-plans/"+f.plan+"/revisions/1/decision")} onClick={()=>void sure(t.reject,f.patient,()=>void act("plan-reject-"+f.plan+String(pendingRev.revision),"care-plans/"+f.plan.toLowerCase()+"/revisions/"+String(pendingRev.revision)+"/decision",{expectedVersion:version(planDoc),decision:"REJECT",reasonCode:f.reason},()=>loadPlan()),true)}><X aria-hidden="true"/>{t.reject}</button></div>}
     {roleNote("care-plans/"+f.plan+"/publish")}{roleNote("care-plans/"+f.plan+"/revisions/1/decision")}
     {["DRAFT","ACTIVE","REVISED"].includes(str(planDoc.status))&&<><h2>{t.closePlan}</h2><div className={styles.actions}>
      <button type="button" disabled={busy||planDoc.status!=="ACTIVE"||!why("plan")||deny("care-plans/"+f.plan+"/close")} onClick={()=>void sure(t.complete,f.patient,()=>void act("plan-complete-"+f.plan+version(planDoc),"care-plans/"+f.plan.toLowerCase()+"/close",{expectedVersion:version(planDoc),outcome:"COMPLETE",reasonCode:f.reason},()=>loadPlan()))}><CircleCheck aria-hidden="true"/>{t.complete}</button>
      <button type="button" disabled={busy||!why("plan")||deny("care-plans/"+f.plan+"/close")} onClick={()=>void sure(t.cancelPlan,f.patient,()=>void act("plan-cancel-"+f.plan+version(planDoc),"care-plans/"+f.plan.toLowerCase()+"/close",{expectedVersion:version(planDoc),outcome:"CANCEL",reasonCode:f.reason},()=>loadPlan()),true)}><Ban aria-hidden="true"/>{t.cancelPlan}</button></div></>}
    </>}
    </DetailPanel>
   </form>
  </div>}
  {!drawnOnly&&view==="M10-S05"&&!locked&&<NursingTaskRules lang={lang}/>}
  </fieldset>
  {confirmDialog}
 </Dw3Page>;
}
