"use client";
// The drawing's own sheet first, so this page's overrides come after it.
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {handsSince} from "../../app-shell/person-now";
import {SavedNotice,useSavedNotice} from "../../ui/SavedNotice";
import {BedMark} from "../../ui/BedMark";
import {DosesToComplete} from "../../dose-administration/missing-details";
import "../../drawn/Dw3";
import {useEffect,useMemo,useRef,useState,type ReactNode,type RefObject} from "react";
import {NURSE_SCREEN_EXTRAS_DRAWN,readNurseScreenExtras,type NurseScreenExtras} from "../../nursing/nurse-doctor-report";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {READS_BACK,keepLast} from "../../../lib/steady-reads.mjs";
import {useOldLists} from "../../../lib/steady-reads-browser";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import Link from "next/link";
import {CalendarCheck,CalendarClock,ChartColumn,Eye,User,UsersRound,Printer,History,Activity,ArrowLeft,ArrowLeftRight,ArrowRight,BedDouble,BellRing,Building2,Check,ClipboardCheck,ClipboardList,Clock,FileText,HeartPulse,Info,LayoutGrid,List,ListChecks,Lock,MessagesSquare,Pill,Plus,RotateCcw,Search,ShieldAlert,TriangleAlert,Users,FolderOpen,Play,ChevronRight,CircleCheck,CloudOff,TestTube} from "lucide-react";
import {WordIcon} from "../../ui/WordIcon";
import {fetchTwice} from "../../../lib/read-again.mjs";
import {CriticalAlert,CriticalAlerts,Badge,Meter,Panel,PanelAction,PatientBanner,StatTile,StateMessage,TileList,WorklistTable,type AllergyState,type Column,type StateProps} from "../kit/index";
import {calculateNews2} from "../kit/clinical-scores";
import {DetailPanel} from "../../ui/DetailPanel";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {isEncounterNavigation} from "../../encounters/encounter-context";
import {handOffActivePatient} from "../../../lib/patient-context/active-patient";
import {PatientTaskLink} from "../../encounters/PatientTaskLink";
import {handOff as handOffDose} from "../../../lib/dose-administration/task-context";
import {bff,csrfHeader} from "../../../lib/clinical-bff";
import {medicationCall} from "../../../lib/medication/client";
import {listIncidents} from "../../../lib/nursing/incidents";
import {NurseSheetButton,printNurseList} from "../../nursing/NursePrintSheet";
import {PrintRowsButton,searchedFor} from "../../drawn-support/PrintRowsButton";
import {prepareBedsideCapture,sendBedsideCapture,type BedsideCapture,type VitalEntry} from "../../../lib/observations/bedside-capture";
import {readOpenAlerts} from "../../../lib/nursing/patient-alerts.mjs";
import {heldWords} from "../../../lib/observations/vital-set.mjs";
import {observationSessionBoundary} from "../../../lib/clinical-notes-and-diagnoses/observation-handoff";
import {facilityClock,facilityZone,homeTime,showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {countWords,oneOnly,unitWords} from "../../../lib/dashboards/count-words";
import {waitText} from "../../../lib/wait-text";
import {useWaitingArrivals} from "../../../lib/triage/use-waiting-arrivals";
import {saidEmergencyIn,showsEmergency} from "../../../lib/triage/waiting-arrivals.mjs";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {
 MAX_ALLERGY_READS,NEEDS,minutesFrom,NEED_TEXT,NURSE_TEXT,PANEL_ROWS,SCREENS,SOURCES,adtToday,attentionPatients,myPatients,needCounts,boardUrl,buildBoard,criticalPatients,dueText,hasRows,isChargeView,isToday,pickMostUrgent,
 allergyStateOfRead,mayRead,mergeTasks,needsAttention,openDutyAlerts,openObservationAlerts,parserFor,patientRef,readPhase,whyUnread,rosterUrl,rostersToday,screenRoute,
 readableParts,shiftsToday,sortDoses,readsForPage,sourcesFor,urgentFigures,urgentView,validId,wardFigures,wardTasksUrl,
 type Allergy,type AssignedPatient,type AttentionPatient,type BoardRow,type ConsultEntry,type Dose,type MyPatient,type Need,type TriageWaiting,type DutyAlert,type Encounter,type Handover,type ObservationAlert,type Phase,type Read,
 type Roster,type Shift,type Task,type Throughput,type Ward,
} from "../../../lib/dashboards/nurse.mjs";
import {readAllergies} from "../../../lib/dashboards/read-allergies";
import {PageMore,type MoreItem} from "../doctor/PageMore";
import {askForAttendance} from "../../app-shell/HomeOrWorkday";
import {ConsentCheckNotice} from "../../triage/ConsentCheckNotice";
import {consentWords} from "../../../lib/triage/consent-unanswered.mjs";
import styles from "./nurse.module.css";
import {Bars,Cols,Ring,type ChartRow} from "./NurseCharts";
import {ChartCard,ChartGrid,DrawnHead,ListFoot,ListTools,headAction,listClass,matches,usePages} from "../../nursing/NurseKit";
import {Dw3Page} from "../../nursing/Dw3Page";
import {HomeRetry} from "../../app-shell/RoleDashboard";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {call as hrCall} from "../../../lib/hr/client";
import {plainCode} from "../../lab/lab-text";
import {handoffLabTask} from "../../lab/lab-workflow";
import {NurseNewTask} from "../../nursing/NurseNewTask";
import {departmentName,jobTitle} from "../../../lib/service-names";
import {ON_LEAVE,shiftsOnLeave} from "../../../lib/hr/on-leave";
import {WardRoundsPanel} from "../../beds/WardRoundsPanel";
import {NurseAssignmentsPanel} from "../../beds/NurseAssignmentsPanel";
import {MyNursingTasks} from "../../nursing/MyNursingTasks";
import {dashboardProfile} from "../../../lib/app-shell/role-nav.mjs"; // NURSE TOTAL REPLACEMENT
import {TaskAssignment} from "../../nursing/TaskAssignment";
import {WardRound} from "../../nursing/WardRound";
import {resolveWardInfo} from "../../../lib/beds/ward-directory";
import {usePatientIdentities} from "../../shared-pickers/pickers";
import {NEWS_NOT_FOR,newsApplies} from "../../../lib/triage-news.mjs";
import {MORE_TEXT,MORE_VIEWS,MoreCard,MoreTabs,NurseDocuments,WorkdayShift,moreStyles} from "./NurseMorePages";
import {IncidentReportForm,IncidentReportsList} from "./NurseIncidents";
import {CarePlansChart,DosesByRouteChart,NurseDayPicker,OrdersSamplesCharts,PriorityGivenChart,ShiftReportActions,dayText,useDosesByDay,useNurseDayFigures,type DayFigure,useFluidDay,FluidsInChart,fluidText} from "./NurseReportsExtras";
import {NurseTellDoctor} from "../../nursing/NurseTellDoctor";
import {NursePatientRecord,NursePatientRecordRoute} from "../../nursing/NursePatientRecord";
import {MyLeave} from "../../hr/MyLeave";
import {INPATIENT_TEXT,InpatientCarePlans,useStayPlans,useStayReasons} from "../../nursing/NurseInpatientExtras";
import {AskSwapButton,MySwapRequests,ReportDeathButton} from "../../nursing/NurseDrawnForms";
import {ordersOf,toCheckToday,vitalsDone,vitalsDueCount,vitalsTime} from "../../nursing/ward-round.mjs";
import {impossible} from "../../../lib/triage-vitals.mjs";
import {facilityDay} from "../../../lib/facility-format";
import {ReportChart} from "../../reports/ReportParts";
import {dayWord} from "../../reports/report-model";
import {facilityInstant,facilityToday} from "../../../lib/facility-profile";
import {stateLabel} from "../../../lib/clinical/server-message";
// <total-nurse-3> begin: the nurse's drawn Record vital signs form, Doctor's orders and Samples (3-nurse.html, 13 Dec 2026)
import {NurseVitalsRecord,takeVitalsFlash} from "../../nursing/NurseVitalsRecord";
import {DOCTOR_POSITION,NurseDoctorOrders} from "../../nursing/NurseDoctorOrders";
import {NurseSamples} from "../../nursing/NurseSamples";
import tri from "../../nursing/nurse-triage.module.css";
// <total-nurse-3> end
// <total-nurse-2> begin: parts of the nurse's drawn My work (R06 only)
import {LatestActivity,useArrivalReasons} from "../../nursing/NurseMyWorkParts";
import {NotConnectedButton,notConnectedClass} from "../../nursing/NurseNotConnected"; // enable-nurse-2
// <total-nurse-2> end
import {wardPath} from "../../../lib/beds/ward-slug.mjs";

export {isNursingArea} from "../../../lib/dashboards/nurse.mjs";
type Lang="en"|"fr";
type T=Record<string,string>;
type Loaded=Record<string,Read<any>|undefined>;
/** Words of the drawn nurse home (FINAL-nurse.html, nur_app.js homeBody): welcome, three large actions, alert strip, six tiles, work queue,
 *  side list, charts and latest activity. The drawing is in English; every word here has its French. */
const HOME_TEXT={
 en:{today:"Today",welcome:"Welcome back,",pageActions:"Page actions",findPatient:"Find patient",startRound:"Start medication round",resume:"Resume",resumeWho:"Resume the triage of {p}",resumeNone:"No triage is in progress to resume.",
  toTriage:"To triage",medsDue:"Medicines due",vitalsDue:"Vital signs due",noRoundTime:"No round time set",ordersDue:"Doctor's orders",inpatients:"Inpatients",notYet:"Not available yet",
  ordersNotYet:"No list of doctor's orders is available yet.",
  triageNext:"Triage next patient",triage:"Triage",emergency:"Emergency",notSaid:"Not recorded",triageEmpty:"Nobody is waiting for triage.",
  queueTitle:"Work queue",queueSub:"Most urgent first. {n} items.",why:"Why",since:"Since",action:"Action",urgent:"Urgent",overdue:"Overdue",due:"Due",
  tellDoctorBtn:"Tell doctor",giveDose:"Give dose",allWaiting:"All waiting patients",queueEmpty:"Nothing is waiting.",
  sideList:"Next for you",medsTitle:"Medicines due",medsEmpty:"No medicines due in the loaded list.",
  samplesTitle:"Samples to collect",samplesNotYet:"No list of samples to collect is available yet.",
  handoverTitle:"Handover",toAccept:"{n} notes to accept",toAcceptOne:"{n} note to accept",allRead:"All notes read",tasksTitle:"Tasks",openForMe:"{n} open for me",wardRound:"Ward round",bedsToCheck:"{n} beds past their check time",bedsToCheckOne:"{n} bed past its check time",
  worseOne:"{n} patient getting worse",worseMany:"{n} patients getting worse",tellDoctor:"Tell the doctor.",criticalReading:"critical reading",seeReadings:"See readings",
  waitTitle:"Waiting time at triage",waitSub:"Minutes, longest first",openTitle:"Work still open",openSub:"By kind",openLabel:"open",
  kindTriage:"Triage",kindMeds:"Medicines",kindVitals:"Vital signs",kindOrders:"Orders",kindSamples:"Samples",
  scoreTitle:"Warning score by inpatient",scoreSub:"5 or more: tell the doctor now",dosesTitle:"Doses by time due",dosesSub:"Still to give",whenNeeded:"When needed",nothingYet:"Nothing yet",
  activityTitle:"Latest activity",activitySub:"What was recorded on this shift",activityNotYet:"No list of what was recorded on this shift is available yet.",
  waitingTriage:"Waiting for triage",notConnected:"No list available yet",
  inpatientsTitle:"Inpatients",inpatientsSub:"The same patients as the ward round and medication round",wardRoundBtn:"Ward round",recordBtn:"Patient record",
  wardAndBed:"Ward and bed",inFor:"In for",noAdmissionReason:"No admission reason recorded",warningScore:"Warning score",doctorsOrders:"Doctor's orders",noReadings:"No readings",openBtn:"Open",admissionBtn:"Admission",
  inpatientsEmpty:"No patient is in a bed on this ward.",inpatientsNone:"No patient matches this search.",carePlans:"Care plans",carePlansSub:"Written by nurses; a second nurse approves",
  checksTitle:"Checks still to do",byBed:"By bed",actNow:"act now",wardLists:"Ward lists",
  vitalsTitle:"Vital signs",vitalsSub:"Readings outside the normal range are flagged and sent to the doctor",where:"Where",dueCol:"Due",state:"State",record:"Record",
  dueNow:"Due",vitalsNoTime:"No time set",vitalsNone:"No time is set for the next vital signs on this ward. See the Ward round for the checks still to do.",vitalsOutpatients:"Outpatients waiting for vital signs are taken at triage (Triage queue).",
  worseTitle:"Getting worse",whatCol:"What",notAcknowledged:"Not acknowledged",acknowledged:"Acknowledged",worseNone:"No patient is getting worse.",
  readingsTitle:"Readings",readingsSub:"Due and recorded",stillDue:"Still due",recorded:"Recorded",patientsLabel:"patients",
  done:"Done",recordAgain:"Record again",notTold:"Doctor not told",toldAt:"Told {t}",sampleDue:"Sample due",collect:"Collect",given:"Given",
  mySwaps:"My swap requests",weekOf:"Week of {d}",printRoster:"Print roster",rosterNote:"The head of department prepares the roster. You can ask for a swap.",
  ordersTitle:"Doctor's orders",ordersSub:"Carry out, then sign. Medicines are recorded in the medication round.",orderCol:"Order",orderedBy:"Ordered by",
  wardOrders:"Ward orders",ordersByDoctor:"Orders by doctor",
  samplesPageTitle:"Samples",samplesSub:"Collect, label at the bedside, send to the laboratory",testsCol:"Tests",tubeCol:"Tube",
  printDispatch:"Print dispatch list",printHandoverSheet:"Print handover sheet",notBuilt:"Not available yet",samplesChart:"Samples",tubesNeeded:"Tubes needed"},
 fr:{today:"Aujourd’hui",welcome:"Bienvenue,",pageActions:"Actions de la page",findPatient:"Chercher un patient",startRound:"Commencer la tournée",resume:"Reprendre",resumeWho:"Reprendre le tri de {p}",resumeNone:"Aucun tri en cours à reprendre.",
  toTriage:"À trier",medsDue:"Médicaments à donner",vitalsDue:"Signes vitaux à prendre",noRoundTime:"Aucune heure de tour fixée",ordersDue:"Prescriptions médicales",inpatients:"Hospitalisés",notYet:"Pas encore disponible",
  ordersNotYet:"Aucune liste de prescriptions médicales n’est encore disponible.",
  triageNext:"Trier le patient suivant",triage:"Trier",emergency:"Urgence",notSaid:"Non renseigné",triageEmpty:"Personne n’attend le tri.",
  queueTitle:"File de travail",queueSub:"Les plus urgents d’abord. {n} éléments.",why:"Motif",since:"Depuis",action:"Action",urgent:"Urgent",overdue:"En retard",due:"À faire",
  tellDoctorBtn:"Prévenir le médecin",giveDose:"Donner la dose",allWaiting:"Tous les patients en attente",queueEmpty:"Rien n’attend.",
  sideList:"À faire ensuite",medsTitle:"Médicaments à donner",medsEmpty:"Aucun médicament à donner dans la liste chargée.",
  samplesTitle:"Prélèvements à faire",samplesNotYet:"Aucune liste de prélèvements à faire n’est encore disponible.",
  handoverTitle:"Transmissions",toAccept:"{n} notes à accepter",toAcceptOne:"{n} note à accepter",allRead:"Toutes les notes sont lues",tasksTitle:"Tâches",openForMe:"{n} à faire pour moi",wardRound:"Tour de salle",bedsToCheck:"{n} lits dont l’heure de contrôle est passée",bedsToCheckOne:"{n} lit dont l’heure de contrôle est passée",
  worseOne:"{n} patient dont l’état s’aggrave",worseMany:"{n} patients dont l’état s’aggrave",tellDoctor:"Prévenez le médecin.",criticalReading:"valeur critique",seeReadings:"Voir les mesures",
  waitTitle:"Attente au triage",waitSub:"Minutes, la plus longue d’abord",openTitle:"Travail restant",openSub:"Par type",openLabel:"à faire",
  kindTriage:"Triage",kindMeds:"Médicaments",kindVitals:"Signes vitaux",kindOrders:"Prescriptions",kindSamples:"Prélèvements",
  scoreTitle:"Score d’alerte par hospitalisé",scoreSub:"5 ou plus : prévenez le médecin tout de suite",dosesTitle:"Doses par heure prévue",dosesSub:"Restent à donner",whenNeeded:"Si besoin",nothingYet:"Rien pour l’instant",
  activityTitle:"Activité récente",activitySub:"Ce qui a été noté pendant ce poste",activityNotYet:"Aucune liste de ce qui a été enregistré pendant ce poste n’est encore disponible.",
  waitingTriage:"En attente de triage",notConnected:"Aucune liste connectée",
  inpatientsTitle:"Hospitalisés",inpatientsSub:"Les mêmes patients que le tour de salle et la tournée",wardRoundBtn:"Tour de salle",recordBtn:"Dossier patient",
  wardAndBed:"Service et lit",inFor:"Motif",noAdmissionReason:"Aucun motif d’admission enregistré",warningScore:"Score d’alerte",doctorsOrders:"Prescriptions médicales",noReadings:"Aucune mesure",openBtn:"Ouvrir",admissionBtn:"Admission",
  inpatientsEmpty:"Aucun patient n’occupe un lit dans ce service.",inpatientsNone:"Aucun patient ne correspond à cette recherche.",carePlans:"Plans de soins",carePlansSub:"Rédigés par les infirmières ; une seconde approuve",
  checksTitle:"Contrôles restants",byBed:"Par lit",actNow:"agir",wardLists:"Listes du service",
  vitalsTitle:"Signes vitaux",vitalsSub:"Les valeurs anormales sont signalées au médecin",where:"Lieu",dueCol:"À faire",state:"État",record:"Saisir",
  dueNow:"À faire",vitalsNoTime:"Pas d’heure fixée",vitalsNone:"Aucune heure n’est fixée pour les prochains signes vitaux dans ce service. Voir le Tour de salle pour les contrôles à faire.",vitalsOutpatients:"Les signes vitaux des patients externes sont pris au tri (File de triage).",
  worseTitle:"S’aggrave",whatCol:"Quoi",notAcknowledged:"Non pris en compte",acknowledged:"Pris en compte",worseNone:"Aucun patient dont l’état s’aggrave.",
  readingsTitle:"Mesures",readingsSub:"Dues et notées",stillDue:"À prendre",recorded:"Notées",patientsLabel:"patients",
  done:"Fait",recordAgain:"Saisir à nouveau",notTold:"Médecin non informé",toldAt:"Prévenu à {t}",sampleDue:"Prélèvement à faire",collect:"Prélever",given:"Données",
  mySwaps:"Mes demandes d’échange",weekOf:"Semaine du {d}",printRoster:"Imprimer le planning",rosterNote:"Le chef de service prépare le planning. Vous pouvez demander un échange.",
  ordersTitle:"Prescriptions médicales",ordersSub:"Exécuter puis signer. Les médicaments sont notés dans la tournée.",orderCol:"Prescription",orderedBy:"Prescrit par",
  wardOrders:"Prescriptions du service",ordersByDoctor:"Prescriptions par médecin",
  samplesPageTitle:"Prélèvements",samplesSub:"Prélever, étiqueter au lit, envoyer au laboratoire",testsCol:"Examens",tubeCol:"Tube",
  printDispatch:"Imprimer le bordereau",printHandoverSheet:"Imprimer la fiche de transmission",notBuilt:"Pas encore disponible",samplesChart:"Prélèvements",tubesNeeded:"Tubes nécessaires"},
} as const;
/** The drawn state screens (3-nurse.html stateScreen): a list that could not be read, a session that ended, a screen the role does not have.
 *  They replace the shared words of the same keys on every nurse page. The drawn offline sentence is not used: there is no offline queue yet. */
const STATE_TEXT={
 en:{unavailable:"The list could not be read. This is not an empty list. Try again.",login:"You are signed out. Sign in again to continue. Nothing you saved is lost.",
  denied:"Your role does not include this screen. Ask the charge nurse."},
 fr:{unavailable:"La liste n’a pas pu être lue. La liste n’est pas vide. Réessayez.",login:"Vous êtes déconnectée. Reconnectez-vous. Rien d’enregistré n’est perdu.",
  denied:"Votre rôle n’inclut pas cet écran. Demandez à la surveillante."},
} as const;
/** The seven days (YYYY-MM-DD), Monday first, of the week a hospital day is in; empty without a day. */
const weekOf=(day:string):string[]=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return [];
 const [y,m,d]=day.split("-").map(Number),back=(new Date(Date.UTC(y,m-1,d)).getUTCDay()+6)%7;
 return Array.from({length:7},(_,i)=>new Date(Date.UTC(y,m-1,d-back+i)).toISOString().slice(0,10));
};
/** Initials in the drawn round avatar: the first letter of the first two words of the name. */
const initials=(n:string)=>n.split(/\s+/).filter(Boolean).map(w=>w[0]).join("").slice(0,2).toUpperCase();
/** Drawn warning-score pill: 0 green, 1 to 4 amber, 5 or more red (the home's own words: "5 or more: tell the doctor now"). Display only. */
const scoreTone=(n:number)=>n>=5?"urg":n>=1?"warn":"ok";
type KpiProps={key:string;label:string;Icon:typeof Pill;tone?:"warn"|"urg"|"ok";value?:number|string;href?:string;state?:StateProps;pending?:string;note?:string};
/** One drawn count tile (.cx-kpi): round icon, label, figure; the whole tile opens its list. A refused, failed or not-yet-connected list says so
 *  in a dash of the figure's size, so the row keeps its height; KpiNote gives the reason and "Try again" under the tiles. */
function Kpi({label,Icon,tone,value,href,state,pending,note}:KpiProps){
 const body=<><span aria-hidden="true"><Icon/></span>
  <div><small>{label}</small>{pending?<><b aria-hidden="true">—</b><span className="visually-hidden">{pending}</span></>:state?<><b aria-hidden="true" title={state.message}>—</b><span className="visually-hidden">{state.message}</span></>:<><b>{value}</b>{note&&<small>{note}</small>}</>}</div></>;
 const cls=tone?"cx-kpi "+tone:"cx-kpi";
 return <li>{href&&!state&&!pending?<Link className={cls} href={href} onClick={e=>workspaceNavigationIntent(e,href)}>{body}</Link>:<div className={cls} title={pending}>{body}</div>}</li>;
}
/** A drawn list with the strip under it: the rows of the page shown, then Previous, "Page 1 / 3" and Next. view: the search and chip that chose the rows. */
function Paged<R>({rows,view,lang,children}:{rows:readonly R[];view:string;lang:Lang;children:(part:R[])=>ReactNode}){
 const {part,foot}=usePages(rows,view);
 return <>{children(part)}<ListFoot lang={lang} paging={foot}/></>;
}
const QUEUE_ROWS=8,MED_ROWS=2;
/** A rostered shift with its roster's department code and, when the service sends it, the staff record (for the name, the job and the phone). */
type RosterShift=Shift&{department:string};
type Staffing={phase:Phase;on?:RosterShift[];later?:RosterShift[];all?:RosterShift[]};
/** An observation alert with the time the doctor was told and who was told; undefined when the service did not say. */
type ToldAlert=ObservationAlert&{escalatedAt?:string|null;recipientId?:string|null};
type SampleDue={orderId:string;patientId:string;tests:string[]};

const WARD_KEY="medicuria.nurse.ward";
/** The lists that share the main card, in page order. */
const TABS=["board","mine","patients","rounds","doses","obs","tasks","verify"] as const;
/** Menu entries open these tabs on the Inpatients page (?view=my-patients, patients, inpatients or ward); the address carries no patient.
 *  Without a view the page is the drawn home ("My work"). */
/** Drawn nurse pages with no screen of their own: Vital signs (list of what is due), Doctor's orders and Samples (?view=vitals|orders|samples),
 *  and the drawn My workday, Incidents, Team & roster and Reports (?view=workday|incidents|team|reports). */
const VIEW_PAGES=["vitals","orders","samples","patientrecord",...MORE_VIEWS] as const;
type ViewPage=typeof VIEW_PAGES[number];
const VIEW_TABS:Record<string,Tab>={"my-patients":"mine","patients":"patients","inpatients":"board","ward":"board"};
type Tab=typeof TABS[number];
/** Under the tiles, only when a figure could not be read: which ones, why, and a way to read them again. */
function KpiNote({tiles,lang,onRetry}:{tiles:KpiProps[];lang:Lang;onRetry:()=>void}){
 const out=tiles.filter(x=>x.state&&["unavailable","login"].includes(x.state.kind));
 return out.length?<p className="cx-note warn" role="status" data-kind="unavailable" data-nurse-kpi-note=""><CloudOff aria-hidden="true"/><span><b>{out.map(x=>x.label).join(", ")}</b> · {out[0].state!.message}</span><HomeRetry lang={lang} onRetry={onRetry}/></p>:null;
}
const MAR_SLOTS=[
 {id:"00",label:"00:00–05:59",en:"Night",fr:"Nuit",from:0,to:5},
 {id:"06",label:"06:00–11:59",en:"Morning",fr:"Matin",from:6,to:11},
 {id:"12",label:"12:00–17:59",en:"Afternoon",fr:"Après-midi",from:12,to:17},
 {id:"18",label:"18:00–23:59",en:"Evening",fr:"Soir",from:18,to:23},
] as const;
type MarSlotId=typeof MAR_SLOTS[number]["id"];

/** The hour on the hospital's clock (this device's own while the time zone is not known). */
const hourOf=(at:Date)=>{const at24=facilityClock(at);return at24?Number(at24.slice(0,2)):at.getHours();};
const slotOfIso=(iso:string|null):MarSlotId=>{
 if(!iso)return "06";
 const dt=new Date(iso);
 const h=Number.isNaN(dt.getTime())?8:hourOf(dt);
 return MAR_SLOTS.find(s=>h>=s.from&&h<=s.to)?.id??"06";
};
const currentShiftSlot=():MarSlotId=>{
 const h=hourOf(new Date());
 return MAR_SLOTS.find(s=>h>=s.from&&h<=s.to)?.id??"06";
};

/** A count for a tab only after a successful read; "+" when the service has more than it sent. */
const tally=(read:Read<any>|undefined,shown:number,useTotal=false)=>{
 if(!read||!hasRows(read))return null;
 const n=useTotal?Math.max(read.total??shown,shown):shown;
 return String(n)+(read.more&&n<=shown?"+":"");
};

/** Fields the drawn nurse pages need that the shared parsers leave out: who a shift belongs to, and when and whom an alert was sent to. */
const EXTRA_FIELDS:Record<string,{list:string;id:string;keys:readonly string[]}>={
 roster:{list:"shifts",id:"id",keys:["staffId"]},
 observations:{list:"items",id:"alertId",keys:["escalatedAt","recipientId"]},
};
function withExtraFields(key:string,body:unknown,read:Read<any>):Read<any>{
 const e=EXTRA_FIELDS[key],raw=e&&body&&typeof body==="object"?(body as Record<string,unknown>)[e.list]:null;
 if(!e||!Array.isArray(raw)||!read.rows?.length)return read;
 const sent=new Map((raw as unknown[]).filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object").map(x=>[String(x[e.id]).toLowerCase(),x] as const));
 return {...read,rows:read.rows.map(r=>{const x=sent.get(String(r[e.id]).toLowerCase());
  return x?{...r,...Object.fromEntries(e.keys.map(k=>[k,typeof x[k]==="string"?x[k]:null]))}:r;})};
}
/** One bounded GET on the existing BFF; offline and network failures read as unavailable, never as empty. */
async function readList(key:string,url:string,signal:AbortSignal):Promise<Read<any>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {phase:"unavailable"};
 try{
  const res=await fetchTwice(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal});
  let body:unknown=res.body;
  // The alerts come oldest first, 50 at a time: a new critical one may stand on a later page. When not all were read, the count keeps its "+".
  if(key==="observations"&&res.status===200&&(body as {nextCursor?:unknown}|null)?.nextCursor){const items=await readOpenAlerts((u,i)=>fetch(u,{...i,signal}));if(items)body={items,nextCursor:null};}
  return withExtraFields(key,body,readPhase(res.status,body,parserFor(key)));
 }catch{return {phase:"unavailable"};}
}
/** L-07: the ward is shown by its name only ("Surgical Ward 03"); the code appears only when the ward has no name of its own. The code
 *  stays on the option (data-ward-code) for matching. */
const wardTitle=(w:{ward:string;name?:string},lang:Lang)=>{
 const name=w.name?.trim();
 if(name)return name;
 const number=resolveWardInfo(w,lang).wardNumber?.trim();
 return number||w.ward;
};
/** The ward chosen last on this browser; a convenience only, the server decides which wards may be read. */
const storedWard=()=>{try{return window.localStorage.getItem(WARD_KEY);}catch{return null;}};
const storeWard=(id:string)=>{try{window.localStorage.setItem(WARD_KEY,id);}catch{/* private mode: the choice lasts for this page only */}};

/** Read moments ago: not asked again when another page is opened. */
const JUST_READ_MS=10_000;
/** Longer than the automatic refresh: an answer older than this is not shown on return to a page. */
const KEEP_MS=60_000;
const ROSTER_AGAIN_MS=5*60_000;
/** Every read of the nursing home. Restarts when the session (user, facility, grants) changes or on Refresh. */
export function useNurseHome(state:ShellState,workArea:string|undefined,enabled:boolean,page="ward",drawnNurse=false){
 // Only what the page in front shows is read; what was read before stays while another page is opened, and is read again on return.
 const need=readsForPage(page,workArea,drawnNurse),pageKey=[...need.lists,need.board,need.ward].join(",");
 // Rosters are read for every nurse, not only the charge view: the drawn Team & roster page lists who is on duty. mayRead still asks M24.
 const keys=[...new Set([...sourcesFor(workArea),"rosters"])] as ReturnType<typeof sourcesFor>;
 const session=[state.scopeKey,state.user,state.facility,workArea,...keys.map(k=>k+":"+state.statuses[SOURCES[k].module])].join("|");
 const [loaded,setLoaded]=useState<Loaded>({});
 const [ward,setWard]=useState<string|null>(null);
 const [board,setBoard]=useState<Read<any>|undefined>();
 const [wardTasks,setWardTasks]=useState<Read<any>|undefined>();
 const [allergies,setAllergies]=useState<Map<string,Read<Allergy>>>(new Map());
 const [staffing,setStaffing]=useState<Staffing>({phase:"loading"});
 const [tick,setTick]=useState(0);
 const [asOf,setAsOf]=useState<number|null>(null);
 const shown=useRef(""),shownWard=useRef("");
 useAutoRefresh(()=>setTick(n=>n+1),enabled);
 // Hospital settings m10.nurseScreens.* (V1202): extra buttons the drawing does not show; all off until read, as drawn.
 const [extras,setExtras]=useState<NurseScreenExtras>(NURSE_SCREEN_EXTRAS_DRAWN);
 // When each list was last read well (keepLast): a failed read leaves the last good list on screen for a few minutes, marked with its time.
 const goodAt=useRef(new Map<string,number>());
 const readAt=useRef(new Map<string,number>()),listTick=useRef(-1),boardAt=useRef({at:0,ward:false}),boardTick=useRef(-1);
 useEffect(()=>{if(!enabled)return;let live=true;void readNurseScreenExtras().then(x=>{if(live)setExtras(x);});return ()=>{live=false;};},[enabled]);

 useEffect(()=>{
  if(!enabled)return;
  const c=new AbortController();
  if(shown.current!==session){shown.current=session;readAt.current.clear();goodAt.current.clear();setLoaded({});}
  setAsOf(Date.now());
  // A list last read a while ago is not shown again as if it were new: its place says "loading" until the new answer is here.
  const kept=(k:string)=>k==="rosters"?ROSTER_AGAIN_MS:KEEP_MS,now=Date.now();
  const opened=listTick.current===tick;listTick.current=tick; // another page was opened; a refresh changes the tick
  const old=opened?need.lists.filter(k=>{const at=readAt.current.get(k);return at!==undefined&&now-at>kept(k);}):[];
  if(old.length)setLoaded(p=>Object.fromEntries(Object.entries(p).filter(([k])=>!old.includes(k as typeof old[number]))) as Loaded);
  for(const k of need.lists){
   if(!mayRead(state.statuses,k)){setLoaded(p=>({...p,[k]:{phase:"denied"}}));continue;}
   const last=readAt.current.get(k);
   // Coming from another page: what was read moments ago is not asked again. The published rosters change rarely.
   if(last!==undefined&&(opened&&now-last<JUST_READ_MS||k==="rosters"&&now-last<ROSTER_AGAIN_MS))continue;
   void readList(k,SOURCES[k].url,c.signal).then(r=>{if(c.signal.aborted)return;const now=Date.now(),good=goodAt.current.get(k);if(hasRows(r)){readAt.current.set(k,now);goodAt.current.set(k,now);}else readAt.current.delete(k);setLoaded(p=>({...p,[k]:keepLast(p[k],r,good,now)}));});
  }
  return ()=>c.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[session,tick,enabled,pageKey]);

 // The ward: the one chosen before on this device if it is still listed, else the first ward with patients.
 const wards=(hasRows(loaded.occupancy)?loaded.occupancy!.rows:[]) as Ward[];
 const wardIds=wards.map(w=>w.wardId).join(",");
 useEffect(()=>{
  if(!wards.length||(ward&&wards.some(w=>w.wardId===ward)))return;
  const kept=storedWard();
  setWard(wards.find(w=>w.wardId===kept)?.wardId??wards.find(w=>w.occupied>0)?.wardId??wards[0].wardId);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[wardIds]);

 useEffect(()=>{
  const view=session+"|"+ward;
  if(shownWard.current!==view){shownWard.current=view;boardAt.current={at:0,ward:false};setBoard(undefined);setWardTasks(undefined);setAllergies(new Map());}
  const opened=boardTick.current===tick;boardTick.current=tick;
  if(!enabled||!ward||!validId(ward)||!need.board)return;
  const last=boardAt.current,age=Date.now()-last.at;
  if(opened&&age<JUST_READ_MS&&(last.ward||!need.ward))return;
  if(last.at&&opened&&age>KEEP_MS){setBoard(undefined);setWardTasks(undefined);setAllergies(new Map());}
  const c=new AbortController();
  void readList("board",boardUrl(ward)!,c.signal).then(async r=>{
   if(c.signal.aborted)return;const now=Date.now(),good=goodAt.current.get("board|"+ward);if(hasRows(r))goodAt.current.set("board|"+ward,now);setBoard(p=>keepLast(p,r,good,now));
   if(!hasRows(r)){boardAt.current={at:0,ward:false};return;}
   boardAt.current={at:Date.now(),ward:need.ward};
   if(!need.ward)return;
   const patients=[...new Set((r.rows as {patientId:string|null}[]).map(b=>b.patientId).filter((p):p is string=>!!p))].slice(0,MAX_ALLERGY_READS);
   // Allergy status is read per occupied bed, only when the server lets this session open M07; otherwise each row says not available.
   if(!(state.statuses.M07==="available"||state.statuses.M07==="check")){setAllergies(new Map(patients.map(p=>[p,{phase:"denied"}])));return;}
   await readAllergies(patients,read=>setAllergies(m=>new Map([...m,...read])),c.signal);
  });
  if(!need.ward)return ()=>c.abort();
  if(state.statuses.M10==="available"||state.statuses.M10==="check")void readList("wardTasks",wardTasksUrl(ward)!,c.signal).then(r=>{if(c.signal.aborted)return;const now=Date.now(),good=goodAt.current.get("tasks|"+ward);if(hasRows(r))goodAt.current.set("tasks|"+ward,now);setWardTasks(p=>keepLast(p,r,good,now));});
  else setWardTasks({phase:"denied"});
  return ()=>c.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[ward,tick,session,enabled,need.board,need.ward]);

 // Staffing: shifts of the published rosters that cover today, then those of the rest of this week (the drawn Week roster).
 const rosters=loaded.rosters,zone=facilityZone();
 useEffect(()=>{
  if(!rosters){setStaffing({phase:"loading"});return;}
  if(!hasRows(rosters)){setStaffing({phase:rosters.phase});return;}
  const listed=rosters.rows as Roster[],today=rostersToday(listed,undefined,zone),week=weekOf(facilityToday());
  const inWeek=week.length?listed.filter(r=>r.status==="PUBLISHED"&&!today.includes(r)&&!!r.periodStart&&!!r.periodEnd&&r.periodStart.slice(0,10)<=week[6]&&r.periodEnd.slice(0,10)>=week[0]):[];
  const wanted=[...today,...inWeek].slice(0,8);
  if(!wanted.length){setStaffing({phase:"empty"});return;}
  const c=new AbortController();setStaffing({phase:"loading"});
  void Promise.all(wanted.map(r=>readList("roster",rosterUrl(r.id)!,c.signal).then(x=>({x,department:r.department})))).then(all=>{
   if(c.signal.aborted)return;
   if(!all.every(a=>hasRows(a.x))){setStaffing({phase:all.find(a=>!hasRows(a.x))!.x.phase});return;}
   // Leave approved after the roster was published leaves the shift standing: Human Resources says who is away today.
   const day=facilityToday(),planned=all.map(a=>({unit:a.department,shifts:a.x.rows as Shift[]}));
   void shiftsOnLeave(planned,day,zone,(unit,date)=>hrCall<unknown>("GET","rosters/shifts",{query:{unit,date},signal:c.signal}).then(r=>r.ok?r.data:null)).then(away=>{
    if(c.signal.aborted)return;
    const shifts=planned.flatMap(p=>p.shifts.map(s=>({...s,department:p.unit,onLeave:away.has(s.id)})));
    const split=shiftsToday(shifts,undefined,zone) as {on:RosterShift[];later:RosterShift[]},works=(x:RosterShift)=>!x.onLeave;
    setStaffing({phase:split.on.length+split.later.length?"ready":"empty",on:split.on.filter(works),later:split.later.filter(works),all:[...shifts].sort((a,b)=>(Date.parse(a.startsAt??"")||0)-(Date.parse(b.startsAt??"")||0))});
   });
  });
  return ()=>c.abort();
 },[rosters,zone]);

 const marked=[...need.lists.map(k=>loaded[k]),need.board?board:undefined,need.ward?wardTasks:undefined].flatMap(r=>{const at=(r as {oldFrom?:number}|undefined)?.oldFrom;return at===undefined?[]:[at];});
 useOldLists(enabled&&marked.length?Math.min(...marked):null);
 const choose=(id:string)=>{if(validId(id)){storeWard(id);setWard(id);}};
 return {loaded:{...loaded,wardTasks} as Loaded,ward,wards,choose,board,allergies,staffing,asOf,screenExtras:extras,refresh:()=>setTick(n=>n+1)};
}

// ---------------------------------------------------------------- presentation helpers
const stateOf=(phase:Phase|undefined,t:T):StateProps=>{
 const p=phase??"loading";
 if(p==="loading")return {kind:"loading",message:t.loading};
 if(p==="empty")return {kind:"empty",message:t.empty};
 if(p==="denied")return {kind:"denied",message:t.denied};
 if(p==="login")return {kind:"login",message:t.login};
 if(p==="off")return {kind:"unavailable",message:t.off};
 return {kind:"unavailable",message:t.unavailable};
};
function Go({screen,patientId,encounterId,taskId,handoverId,wardId,doseId,className,tone,showArrow=true,children}:{screen:string;tone?:string;patientId?:string|null;encounterId?:string|null;taskId?:string|null;handoverId?:string|null;wardId?:string|null;doseId?:string|null;className?:string;showArrow?:boolean;children:ReactNode}){
 const base=screenRoute(screen);
 // The patient and the visit travel in memory only (hand-over below), never in the address.
 const params=new URLSearchParams();
 if(taskId&&validId(taskId))params.set("taskId",taskId.toLowerCase());
 if(handoverId&&validId(handoverId))params.set("handoverId",handoverId.toLowerCase());
 if(wardId&&validId(wardId))params.set("ward",wardId.toLowerCase());
 const href=params.size?`${base}?${params.toString()}`:base;
 return <Link className={className??styles.rowLink} data-tone={tone} href={href} onClick={e=>{
  // The shell's navigation intent runs first; the patient hand-over is written after it, so it is the one the next screen reads.
  workspaceNavigationIntent(e,base);
  if(!isEncounterNavigation(e)||!patientId||!validId(patientId))return;
  if(doseId&&validId(doseId))handOffDose({patient:patientId.toLowerCase(),dose:doseId.toLowerCase()});
  handOffActivePatient({patient:patientId,encounter:encounterId&&validId(encounterId)?encounterId:null,target:screen});
 }}>{children}{showArrow&&<ArrowRight aria-hidden="true"/>}</Link>;
}
function OpenAll({screen,wardId,t}:{screen:string;wardId?:string|null;t:T}){
 const base=screenRoute(screen);
 const href=wardId&&validId(wardId)?`${base}?ward=${encodeURIComponent(wardId)}`:base;
 return <PanelAction open href={href}>{t.openList}<ArrowRight aria-hidden="true"/></PanelAction>;
}
/** Time of day for today, the full date otherwise; in the hospital's format and time zone. */
const clock=(iso:string|null)=>{if(!iso)return "—";const s=homeTime(iso);return isToday(iso,undefined,facilityZone())?s.slice(s.indexOf(" ")+1):s;};
function Ref({id,nameOf}:{id:string|null;nameOf:(id:string|null|undefined)=>string}){
 if(!id)return <span className={styles.ref}>—</span>;
 const label=nameOf(id),at=label.lastIndexOf(" · ");
 return <span className={styles.ref}>{at>0?label.slice(0,at+3):label&&label!==id?`${label} · `:""}{patientRef(id)}</span>;
}
function Shown({read,shown,t}:{read:Read<any>|undefined;shown:number;t:T}){
 if(!read||!hasRows(read)||!read.rows?.length)return null;
 const total=Math.max(read.total??read.rows.length,read.rows.length);
 if(total<=shown&&!read.more)return null;
 return <p className={styles.muted}>{(t.shownOf??"").replace("{n}",String(shown)).replace("{t}",(read.more?t.more:"")+total)}</p>;
}

// ---------------------------------------------------------------- the home
/** page: the first page drawn before the address is read ("home" unless a caller or a server render asks for the Inpatients page). */
export function NurseDashboard({state,lang,workArea,page:firstPage="home"}:{state:ShellState;lang:Lang;workArea?:string;page?:"home"|"inpatients"|ViewPage}){
 const profile=useFacilityProfile() as {timeZone?:string|null}|undefined,zone=profile?.timeZone??null;
 // Who is signed in, for the welcome card: the words of the top bar (read by the server with the session), else those of the staff directory.
 const directory=useStaffDirectory(),me=directory.find(state.staffId??null);
 const t=useMemo(()=>({...NURSE_TEXT[lang],...STATE_TEXT[lang]}) as T,[lang]);
 const charge=isChargeView(workArea);
 const [tab,setTab]=useState<Tab>("board");
 const [needFilter,setNeedFilter]=useState<"all"|Need>("all");
 // Which page: the drawn home ("My work") or the Inpatients page (menu "Inpatients"), where the ward lists the drawn home does not show live.
 const firstOf=(p:typeof firstPage):"home"|"ward"|ViewPage=>p==="inpatients"?"ward":p;
 const [page,setPage]=useState<"home"|"ward"|ViewPage>(firstOf(firstPage));
 // Nothing is read before the address has said which page this is, so no list is asked for a page that is not shown.
 const [placed,setPlaced]=useState(false);
 const [vitalsChip,setVitalsChip]=useState("all");
 const [vitalsQuery,setVitalsQuery]=useState("");
 // <total-nurse-3> begin: the drawn "Record" opens the Record vital signs form on this page (the drawing's selected row); its toast shows on the list.
 const [recording,setRecording]=useState<{patientId:string;encounterId:string;where:string}|null>(null);
 const [recordPatient,setRecordPatient]=useState<{patientId:string;encounterId:string}|null>(null);
 const [incReload,setIncReload]=useState(0);
 // Home tile counts from the same reads their pages use: Doctor's orders due (doctor-given tasks in
 // my-tasks plus authorised medicine orders, as NurseDoctorOrders counts them) and samples to collect
 // (laboratory orders ACCEPTED or RECOLLECT_REQUIRED, as NurseSamples lists them). A failed read keeps
 // its tile saying so; nothing here counts a list that was not read.
 const [dueRead,setDueRead]=useState<{meds:number|null;medsFailed:Phase|null;samples:number|null;samplesFailed:Phase|null;sampleRows:SampleDue[]}>({meds:null,medsFailed:null,samples:null,samplesFailed:null,sampleRows:[]});
 // "Try again" under the tiles: the counts read here and the day figures of Reports are read again with the home's own lists.
 const [again,setAgain]=useState(0);
 useEffect(()=>{const back=()=>setAgain(n=>n+1);window.addEventListener(READS_BACK,back);return()=>window.removeEventListener(READS_BACK,back);},[]);
 const signedIn=state.signedIn&&state.identityReady,readDue=signedIn&&placed&&readsForPage(page).due;
 useEffect(()=>{if(!readDue)return;let live=true;void (async()=>{
  const [medsRes,samplesRes]=await Promise.all([
   medicationCall<{items?:unknown[]}>("GET","worklist"),
   bff<{orders?:unknown}>("lab","GET","orders"),
  ]);
  if(!live)return;
  const medRows=medsRes.ok&&Array.isArray(medsRes.data.items)?medsRes.data.items.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object"):[];
  const sampleRows=samplesRes.ok&&Array.isArray(samplesRes.data.orders)?samplesRes.data.orders.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object"):[];
  const toCollect=sampleRows.filter(x=>["ACCEPTED","RECOLLECT_REQUIRED"].includes(String(x.status??"")));
  const codes=(v:unknown)=>Array.isArray(v)?v.filter((c):c is string=>typeof c==="string"&&!!c):[];
  setDueRead({meds:medsRes.ok?medRows.filter(x=>x.status==="AUTHORIZED").length:null,medsFailed:medsRes.ok?null:whyUnread(medsRes),samples:samplesRes.ok?toCollect.length:null,samplesFailed:samplesRes.ok?null:whyUnread(samplesRes),
   sampleRows:toCollect.filter(x=>validId(x.orderId as string)&&validId(x.patientId as string)).map(x=>({orderId:String(x.orderId),patientId:String(x.patientId).toLowerCase(),tests:codes(x.testCodes??x.tests)}))});
 })();return()=>{live=false;};
 // Read again on coming back from a page, so a collected sample leaves the queue.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[readDue,again]);
 // Incidents home tiles (Open / Reported by me / With harm) from the incidents lists themselves.
 const [incCounts,setIncCounts]=useState<{open:number|null;mine:number|null;harm:number|null;failed:boolean}>({open:null,mine:null,harm:null,failed:false});
 useEffect(()=>{if(page!=="incidents")return;let live=true;void (async()=>{
  const [open,mine]=await Promise.all([listIncidents("open"),listIncidents("mine")]);
  if(!live)return;
  if(open.failed||mine.failed){setIncCounts({open:null,mine:null,harm:null,failed:true});return;}
  setIncCounts({open:open.rows?.length??0,mine:mine.rows?.length??0,harm:(open.rows??[]).filter(r=>r.severity!=="NO_HARM").length,failed:false});
 })();return()=>{live=false;};},[page,incReload]);
 // Vital signs saved from this page in this session, by stay: when, and the readings when the form hands them back. Memory only.
 const [recorded,setRecorded]=useState<Record<string,{at:number;readings:string}>>({});
 const [worseQuery,setWorseQuery]=useState("");
 // Team & roster: the list search, the colleague "Assign task" was pressed for ("" when that person has no account), and what the form said.
 const [teamQuery,setTeamQuery]=useState("");
 const [assignTo,setAssignTo]=useState<string|null>(null);
 /** The stay whose row was pressed for "Give a task", and what was said after it was sent. */
 /** The bed a nurse is being assigned to, from its row; "" when the form is closed. */
 const [assignBed,setAssignBed]=useState("");
 const [taskFor,setTaskFor]=useState(""),[taskSaid,setTaskSaid]=useState("");
 const [teamSaid,setTeamSaid]=useState("");
 const vitalsNotice=useSavedNotice(),setVitalsToast=vitalsNotice.say;
 useEffect(()=>{const m=takeVitalsFlash();if(m)setVitalsToast(m);},[setVitalsToast]);
 // <total-nurse-3> end
 // The drawn inpatient list of the Inpatients page: its search and its warning-score chip.
 const [inQuery,setInQuery]=useState("");
 const [inChip,setInChip]=useState("all");
 // The drawn tabs of Incidents, Team & roster and Reports, and the search of the missed-task list.
 const [incTab,setIncTab]=useState<"open"|"mine"|"closed">("open");
 const [teamTab,setTeamTab]=useState<"on"|"week"|"all"|"swaps">("on");
 const [reportTab,setReportTab]=useState<"triage"|"meds"|"ward"|"orders">("triage");
 // The count of the drawn "Cover & swaps" tab: the nurse's own swap requests, the same read as the list in it. Null (no count) when unread.
 const [swapCount,setSwapCount]=useState<number|null>(null);
 const onSwaps=teamTab==="swaps";
 useEffect(()=>{
  if(page!=="team")return;
  const c=new AbortController();
  void (async()=>{
   const p=await hrCall<{linked?:boolean;employment?:{id?:string}}>("GET","me/profile",{signal:c.signal});
   const own=p.ok&&p.data.linked?p.data.employment?.id:undefined;
   if(!own||c.signal.aborted)return;
   const r=await hrCall<{items?:unknown[]}>("GET","roster-swaps",{query:{staffId:own,size:50},signal:c.signal});
   if(!c.signal.aborted)setSwapCount(r.ok&&Array.isArray(r.data.items)?r.data.items.length:null);
  })();
  return()=>c.abort();
 },[page,onSwaps]);
 // 3-nurse.html "Today, 4 Dec 2026" date chooser: the hospital day the Reports figures are for (never after today).
 const [reportDay,setReportDay]=useState<string>(()=>facilityToday());
 const [missedQuery,setMissedQuery]=useState("");
 const [homeSaid,setHomeSaid]=useState(""); // enable-nurse-2
 useEffect(()=>{
  const choose=(v:string|null)=>{const known=!!v&&Object.hasOwn(VIEW_TABS,v),own=VIEW_PAGES.find(p=>p===v);setPage(own??(known?"ward":firstOf(firstPage)));if(known)setTab(VIEW_TABS[v as string]);};
  choose(new URLSearchParams(window.location.search).get("view"));setPlaced(true);
  const follow=()=>choose(new URLSearchParams(window.location.search).get("view"));
  window.addEventListener("medicuria:navigation-change",follow);window.addEventListener("popstate",follow);
  return()=>{window.removeEventListener("medicuria:navigation-change",follow);window.removeEventListener("popstate",follow);};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 const [boardFilter,setBoardFilter]=useState<"all"|"occupied"|"attention"|"allergies"|"free">("all");
 const [boardQuery,setBoardQuery]=useState("");
 // Patients are always a list (owner rule): the bed board is a patient list; a row's Open shows the patient in the detail panel.
 const [patientOpen,setPatientOpen]=useState(false);
 const [marSlotFilter,setMarSlotFilter]=useState<"all"|MarSlotId>("all");
 const [marOverdueOnly,setMarOverdueOnly]=useState(false);
 const [marQuery,setMarQuery]=useState("");
 const [marLayout,setMarLayout]=useState<"matrix"|"list">("matrix");
 const [news2BedKey,setNews2BedKey]=useState("");
 const [expandedPanels,setExpandedPanels]=useState<Record<string,boolean>>({});
 const [panelQuery,setPanelQuery]=useState("");
 const togglePanelExpand=(key:string)=>setExpandedPanels(prev=>({...prev,[key]:!prev[key]}));
 const rowLimit=(key:string)=>expandedPanels[key]?200:PANEL_ROWS;
 const tabRefs=useRef<(HTMLButtonElement|null)[]>([]);
 const [news2Open,setNews2Open]=useState(false);
 const home=useNurseHome(state,workArea,signedIn&&placed,page,dashboardProfile(state.roleProfile)==="R06");
 const screenExtras=home.screenExtras;
 const {loaded}=home;

 const rows=<R,>(key:string)=>(hasRows(loaded[key])?loaded[key]!.rows:[]) as R[];
 const wardRead=hasRows(loaded.wardTasks)?loaded.wardTasks:undefined;
 const tasks=mergeTasks(rows<Task>("myTasks"),wardRead?wardRead.rows as Task[]:[]);
 const taskRead:Read<Task>|undefined=hasRows(loaded.myTasks)||wardRead?{phase:tasks.length?"ready":"empty",rows:tasks,more:!!(loaded.myTasks?.more||wardRead?.more)}:loaded.myTasks;
 const doses=sortDoses(rows<Dose>("doses"));
 const obs=openObservationAlerts(rows<ObservationAlert>("observations"));
 const duty=openDutyAlerts(rows<DutyAlert>("duty"));
 const handovers=rows<Handover>("handovers");
 const encounters=rows<Encounter>("encounters");
 const verifyRows=rows<Task>("verify");
 // Doctor's orders due: the tasks a doctor gave me (my own task list, read once for the whole page) plus the authorised medicine orders.
 const dueCounts=useMemo(()=>{
  const doctor=(ref:unknown)=>{const e=typeof ref==="string"?directory.find(ref):null;return !!e&&DOCTOR_POSITION.test(e.role);};
  const mine=loaded.myTasks,known=!!mine&&hasRows(mine)&&dueRead.meds!==null&&directory.phase==="ready";
  return {...dueRead,orders:known?(mine!.rows as (Task&{assignedBy?:string|null})[]).filter(x=>x.status==="ASSIGNED"&&doctor(x.assignedBy)).length+(dueRead.meds as number):null,
   ordersFailed:known?null:dueRead.medsFailed??(mine&&mine.phase!=="loading"&&!hasRows(mine)?mine.phase:["ready","loading"].includes(directory.phase)?null:"unavailable" as Phase)};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[dueRead,loaded.myTasks,directory.phase]);
 const currentWard=home.wards.find(w=>w.wardId===home.ward);
 const boardRows=useMemo(()=>hasRows(home.board)?buildBoard(home.board!.rows as never,{
  tasks:taskRead&&hasRows(taskRead)?tasks:null,doses:hasRows(loaded.doses)?doses:null,observations:hasRows(loaded.observations)?rows<ObservationAlert>("observations"):null,allergies:home.allergies,
 }):[],
 // eslint-disable-next-line react-hooks/exhaustive-deps
 [home.board,loaded,home.allergies]);

 // Single batched patient-name resolver across every visible nursing worklist (bed board, MAR, observations, tasks, handovers, ADT).
 // Registered at reception with no triage case yet: they wait too, and the triage queue read does not list them.
 const queuedForTriage=useMemo(()=>rows<TriageWaiting>("triageQueue"),
 // eslint-disable-next-line react-hooks/exhaustive-deps
 [loaded.triageQueue]);
 const {waiting:fromReception,arrivals:receptionArrivals}=useWaitingArrivals(queuedForTriage,hasRows(loaded.triageQueue));
 const allVisiblePatientIds=useMemo(()=>{
  const set=new Set<string>();
  for(const r of boardRows)if(r.patientId&&(page!=="home"||typeof r.lastNews2==="number"))set.add(r.patientId); // the home names only the patients of its score chart
  for(const d of doses)if(d.patientId)set.add(d.patientId);
  for(const a of obs)if(a.patientId)set.add(a.patientId);
  for(const x of tasks)if(x.patientId)set.add(x.patientId);
  for(const v of verifyRows)if(v.patientId)set.add(v.patientId);
  for(const h of handovers)if(h.patientId)set.add(h.patientId);
  for(const e of encounters)if(e.patientId)set.add(e.patientId);
  for(const q of rows<ConsultEntry>("consultQueue"))set.add(q.patientId);
  for(const q of rows<TriageWaiting>("triageQueue"))set.add(q.patientId);
  for(const q of fromReception)set.add(q.patientId);
  for(const q of rows<AssignedPatient>("myAssignments"))set.add(q.patientId);
  for(const q of dueCounts.sampleRows)set.add(q.patientId);
  return [...set];
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[page,boardRows,doses,obs,tasks,verifyRows,handovers,encounters,loaded.consultQueue,loaded.triageQueue,fromReception,loaded.myAssignments,dueCounts.sampleRows]);
 const nameOf=usePatientNames(allVisiblePatientIds);

 const encounterByPatient=useMemo(()=>{
  const map=new Map<string,string>();
  for(const r of boardRows)if(r.patientId&&r.encounterId)map.set(r.patientId,r.encounterId);
  for(const d of doses)if(d.patientId&&d.encounterId&&!map.has(d.patientId))map.set(d.patientId,d.encounterId);
  for(const e of encounters)if(e.patientId&&e.encounterId&&!map.has(e.patientId))map.set(e.patientId,e.encounterId);
  return map;
 },[boardRows,encounters,doses]);
 const bedByPatient=useMemo(()=>{
  const map=new Map<string,string>();
  for(const r of boardRows)if(r.occupied&&r.patientId)map.set(r.patientId,r.bed);
  return map;
 },[boardRows]);

 const hasAllergy=(r:BoardRow)=>r.allergy?.phase==="ready"&&(r.allergy as {state?:string}).state==="HAS_ALLERGIES";
 const attentionBedsCount=useMemo(()=>boardRows.filter(needsAttention).length,[boardRows]);
 // Ward-check list of each stay, the same read as the ward round (a hook, so it runs before any page returns).
 const stayPlans=useStayPlans(page==="home"||page==="vitals"||page==="ward"||page==="reports"?boardRows.filter(r=>r.occupied&&!!r.patientId&&!!r.encounterId).map(r=>r.encounterId as string):[]);
 // Vital signs of the chosen ward: each occupied bed with its time from the ward round's list or the ward's round time.
 // Inpatients only: a stay without a coded main diagnosis still shows the reason written at its admission.
 const stayReasons=useStayReasons(page==="ward"?boardRows.flatMap(r=>{const p=r.occupied&&r.patientId&&r.encounterId?stayPlans[r.encounterId]:undefined;return p&&!(p.phase==="ready"&&p.admissionReason)?[r.encounterId as string]:[];}):[]);
 const roundRows=useMemo(()=>boardRows.filter(r=>r.occupied).map((r):BoardRow=>({...r,nextRoundDueAt:vitalsTime(r.nextRoundDueAt,r.encounterId?stayPlans[r.encounterId]:undefined)})),[boardRows,stayPlans]);
 /** Beds past their time; null when no time is set (shown as a dash with the reason, never 0). */
 const overdueRoundsCount=vitalsDueCount(roundRows.map(r=>r.nextRoundDueAt));
 const occupiedBedsWithStay=useMemo(()=>boardRows.filter((r):r is BoardRow&{patientId:string;encounterId:string}=>r.occupied&&!!r.patientId&&!!r.encounterId),[boardRows]);

 // The patient this nurse is attending to on the chosen ward. Choosing a ward selects its most urgent patient; a click on a bed or a name
 // switches to that patient in place, with no search. Identifiers stay in memory: the selection is never written to the address or storage.
 const [chosenPatient,setChosenPatient]=useState<string|null>(null);
 const [listScope,setListScope]=useState<"ward"|"patient">("ward");
 const selectedPanelRef=useRef<HTMLElement|null>(null);
 const critical=useMemo(()=>criticalPatients(rows<ObservationAlert>("observations")),
 // eslint-disable-next-line react-hooks/exhaustive-deps
 [loaded.observations]);
 const stayKey=occupiedBedsWithStay.map(b=>b.patientId+":"+b.encounterId).join(",");
 useEffect(()=>{
  if(!occupiedBedsWithStay.length){setChosenPatient(null);return;}
  setChosenPatient(current=>{
   if(current&&occupiedBedsWithStay.some(b=>b.patientId===current))return current;
   return pickMostUrgent(occupiedBedsWithStay,{critical})?.patientId??null;
  });
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[stayKey,critical]);
 const chosenBed=occupiedBedsWithStay.find(b=>b.patientId===chosenPatient)??null;
 const selectPatient=(patientId:string,reveal=true)=>{
  const bed=occupiedBedsWithStay.find(b=>b.patientId===patientId);
  if(!bed)return;
  setChosenPatient(patientId);
  setNews2BedKey(`${bed.patientId}:${bed.encounterId}`);
  if(reveal)setPatientOpen(true);
 };
 // A ward list narrowed to the chosen patient when the nurse asks for it; the whole ward stays the default so ward-wide overdue work is not hidden.
 const forScope=(pid:string|null|undefined)=>listScope==="ward"||!chosenPatient||pid===chosenPatient;

 const filteredBoardRows=useMemo(()=>{
  const q=boardQuery.trim().toLowerCase();
  return boardRows.filter(r=>{
   if(boardFilter==="occupied"&&!r.occupied)return false;
   if(boardFilter==="attention"&&!needsAttention(r))return false;
   if(boardFilter==="allergies"&&!hasAllergy(r))return false;
   if(boardFilter==="free"&&(r.occupied||r.status!=="IN_SERVICE"))return false;
   if(!q)return true;
   const resolvedName=r.patientId?nameOf(r.patientId).toLowerCase():"";
   const ref=r.patientId?patientRef(r.patientId).toLowerCase():"";
   return r.bed.toLowerCase().includes(q)||(r.room??"").toLowerCase().includes(q)||resolvedName.includes(q)||ref.includes(q);
  });
 },[boardRows,boardFilter,boardQuery,nameOf]);

 // 24-Hour MAR Round derived views
 const activeShift=currentShiftSlot();
 const marSlotCounts=useMemo(()=>{
  const counts:Record<MarSlotId,number>={"00":0,"06":0,"12":0,"18":0};
  for(const d of doses)counts[slotOfIso(d.scheduledAt)]++;
  return counts;
 },[doses]);
 const filteredDoses=useMemo(()=>{
  const q=marQuery.trim().toLowerCase();
  return doses.filter(d=>{
   if(!forScope(d.patientId))return false;
   if(marOverdueOnly&&!d.overdue)return false;
   if(marSlotFilter!=="all"&&slotOfIso(d.scheduledAt)!==marSlotFilter)return false;
   if(!q)return true;
   const pName=d.patientId?nameOf(d.patientId).toLowerCase():"";
   const ref=d.patientId?patientRef(d.patientId).toLowerCase():"";
   const bedLabel=d.patientId?(bedByPatient.get(d.patientId)??"").toLowerCase():"";
   return pName.includes(q)||ref.includes(q)||bedLabel.includes(q)||d.medication.toLowerCase().includes(q);
  });
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[doses,marOverdueOnly,marSlotFilter,marQuery,nameOf,bedByPatient,listScope,chosenPatient]);
 const marPatientsGrouped=useMemo(()=>{
  const map=new Map<string,{patientId:string|null;doses:Dose[]}>();
  for(const d of filteredDoses){
   const k=d.patientId??"unknown";
   const existing=map.get(k);
   if(existing)existing.doses.push(d);
   else map.set(k,{patientId:d.patientId,doses:[d]});
  }
  return [...map.values()];
 },[filteredDoses]);
 const qNorm=panelQuery.trim().toLowerCase();
 const matchesPatientOrText=(pid:string|null|undefined,...extras:(string|null|undefined)[])=>{
  if(!qNorm)return true;
  const pName=pid?nameOf(pid).toLowerCase():"";
  const ref=pid?patientRef(pid).toLowerCase():"";
  return pName.includes(qNorm)||ref.includes(qNorm)||extras.some(s=>(s??"").toLowerCase().includes(qNorm));
 };
 const filteredObs=useMemo(()=>obs.filter(a=>forScope(a.patientId)&&matchesPatientOrText(a.patientId,a.kind,a.direction)),[obs,qNorm,nameOf,listScope,chosenPatient]);
 const filteredTasks=useMemo(()=>tasks.filter(x=>forScope(x.patientId)&&matchesPatientOrText(x.patientId,x.description)),[tasks,qNorm,nameOf,listScope,chosenPatient]);
 // My own tasks are worked under "My patients" (MyNursingTasks); the tasks tab lists the ward's other tasks, so no task shows twice.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 const myTaskIds=useMemo(()=>new Set(rows<Task>("myTasks").map(x=>x.taskId)),[loaded.myTasks]);
 const wardOnlyTasks=useMemo(()=>filteredTasks.filter(x=>!myTaskIds.has(x.taskId)),[filteredTasks,myTaskIds]);
 const wardTasksLabel=lang==="fr"?"Tâches du service":"Ward tasks";
 const filteredVerify=useMemo(()=>verifyRows.filter(x=>forScope(x.patientId)&&matchesPatientOrText(x.patientId,x.description)),[verifyRows,qNorm,nameOf,listScope,chosenPatient]);
 const filteredHandovers=useMemo(()=>handovers.filter(h=>matchesPatientOrText(h.patientId,h.situation)),[handovers,qNorm,nameOf]);
 const filteredDuty=useMemo(()=>duty.filter(d=>!qNorm||(d.title??"").toLowerCase().includes(qNorm)||(d.severity??"").toLowerCase().includes(qNorm)),[duty,qNorm]);

 const launchBedsideNews2=(patientId:string,encounterId:string|null)=>{
  const enc=encounterId??encounterByPatient.get(patientId)??"";
  if(enc)setNews2BedKey(`${patientId}:${enc}`);
  setNews2Open(true);
 };

 const notRead=[["myTasks",t.tasks],["doses",t.doses],["observations",t.alerts]].filter(([k])=>!hasRows(loaded[k])&&loaded[k]?.phase!=="loading"&&loaded[k]!==undefined).map(([,label])=>label);

 // "My patients": stored assignments only (my beds this shift from the ward manager, tasks assigned to me, handovers addressed to me, my consultation points). The chosen ward does not make a patient "mine".
 const place=useMemo(()=>new Map(occupiedBedsWithStay.map(b=>[b.patientId,{bed:b.bed,encounterId:b.encounterId}])),[occupiedBedsWithStay]);
 const minePatients:MyPatient[]=useMemo(()=>myPatients({tasks:rows<Task>("myTasks"),handovers,consult:rows<ConsultEntry>("consultQueue"),assigned:rows<AssignedPatient>("myAssignments"),place}),
 // eslint-disable-next-line react-hooks/exhaustive-deps
 [loaded.myTasks,loaded.handovers,loaded.consultQueue,loaded.myAssignments,place]);
 const mineSources=[loaded.myAssignments,loaded.myTasks,loaded.handovers,loaded.consultQueue];
 const mineRead:{phase:Phase}=mineSources.some(r=>r&&hasRows(r))?{phase:minePatients.length?"ready":"empty"}
  :mineSources.every(r=>r?.phase==="denied")?{phase:"denied"}:{phase:(mineSources.find(r=>r&&r.phase!=="denied")?.phase??"loading") as Phase};
 const mineUnread=([["myAssignments",lang==="fr"?"lits attribués":"assigned beds"],["myTasks",t.tasks],["handovers",t.handovers],["consultQueue",lang==="fr"?"points de consultation":"consultation points"]] as const).filter(([k])=>loaded[k]&&!hasRows(loaded[k])&&loaded[k]!.phase!=="denied"&&loaded[k]!.phase!=="loading").map(([,l])=>l);
 // "Patients": everyone needing attention, filtered by need.
 const needRows:AttentionPatient[]=useMemo(()=>attentionPatients({board:boardRows,doses,observations:rows<ObservationAlert>("observations"),tasks,handovers,encounters,triage:rows<TriageWaiting>("triageQueue"),zone}),
 // eslint-disable-next-line react-hooks/exhaustive-deps
 [boardRows,doses,loaded.observations,tasks,handovers,encounters,loaded.triageQueue,zone]);
 const needTally=useMemo(()=>needCounts(needRows),[needRows]);
 const shownNeedRows=needFilter==="all"?needRows:needRows.filter(r=>r.needs.includes(needFilter));
 const figures=urgentFigures(loaded);
 // A list this role may not read is left out of the top row; a failed, loading or switched-off list always stays in it.
 const view=urgentView(figures);
 // Bed capacity figures belong to the charge (ward manager) view only.
 const wardTiles=charge?wardFigures(currentWard):null;
 const hot=figures.some(f=>(f.count??0)>0);
 const tabs:Record<Tab,{label:string;count:string|null;late:boolean}>={
  board:{label:t.board,count:tally(home.board,boardRows.filter(r=>r.occupied).length),late:boardRows.some(needsAttention)},
  rounds:{label:lang==="fr"?"Tournées du service":"Ward rounds",count:tally(home.board,boardRows.filter(r=>r.occupied).length),late:(overdueRoundsCount??0)>0},
  doses:{label:t.medRound,count:tally(loaded.doses,doses.length,true),late:hasRows(loaded.doses)&&doses.some(d=>d.overdue)},
  obs:{label:lang==="fr"?"Constantes & NEWS2":"Vitals & NEWS2",count:tally(loaded.observations,obs.length),late:obs.some(a=>a.kind==="CRITICAL")},
  tasks:{label:wardTasksLabel,count:tally(taskRead,tasks.length-myTaskIds.size),late:tasks.some(x=>x.overdue&&!myTaskIds.has(x.taskId))},
  verify:{label:t.verify,count:tally(loaded.verify,verifyRows.length,true),late:false},
  mine:{label:lang==="fr"?"Mes patients":"My patients",count:mineRead.phase==="ready"||mineRead.phase==="empty"?String(minePatients.length):null,late:minePatients.some(p=>p.overdue>0)},
  patients:{label:lang==="fr"?"Patients":"Patients",count:hasRows(loaded.occupancy)?String(needRows.length):null,late:needRows.some(r=>r.critical||r.dosesOverdue>0)},
 };
 // A tab or side list this role may not read is left out, as in the top row; failed or loading reads stay visible.
 const tabParts=readableParts([{key:"board",phase:loaded.occupancy?.phase},{key:"mine",phase:mineRead.phase},{key:"patients",phase:loaded.occupancy?.phase},{key:"rounds",phase:loaded.occupancy?.phase},{key:"doses",phase:loaded.doses?.phase},{key:"obs",phase:loaded.observations?.phase},{key:"tasks",phase:taskRead?.phase},{key:"verify",phase:loaded.verify?.phase}]);
 const shownTabs=TABS.filter(k=>tabParts.shown.includes(k));
 const active:Tab|undefined=shownTabs.includes(tab)?tab:shownTabs[0];
 const adtPhase=loaded.encounters?.phase==="denied"&&loaded.throughput?.phase==="denied"?"denied":loaded.encounters?.phase;
 const sideParts=readableParts([{key:"handovers",phase:loaded.handovers?.phase},{key:"duty",phase:loaded.duty?.phase},{key:"adt",phase:adtPhase},
  ...(charge?[{key:"staffing",phase:home.staffing.phase as Phase},{key:"capacity",phase:loaded.census?.phase}]:[])]);
 const side=(k:string)=>sideParts.shown.includes(k);

 // Facility-wide census totals across all visible wards
 const censusTotals=useMemo(()=>{
  if(!home.wards.length)return null;
  const inService=home.wards.reduce((s,w)=>s+w.bedsInService,0);
  const occupied=home.wards.reduce((s,w)=>s+w.occupied,0);
  const free=home.wards.reduce((s,w)=>s+w.free,0);
  const out=home.wards.reduce((s,w)=>s+w.bedsOutOfService,0);
  const pct=inService>0?Math.round((occupied/inService)*100):0;
  return {inService,occupied,free,out,pct};
 },[home.wards]);

 const readAgain=()=>{home.refresh();setAgain(n=>n+1);};
 /** The words for a part that was not read, by its reason. */
 const unread=(why:Phase)=>stateOf(why,t).message;
 const h=HOME_TEXT[lang];
 // Drawn "My work" (nurse-dashboard.html, first screen): welcome card, three large actions, the alert bar, four count tiles, then "Waiting for
 // triage" beside "Medicines due", "Samples to collect" and "Handover". Every block keeps its drawn place; a refused or failed read is said inside it.
 const countRows=(keys:string[]):ChartRow[]=>[...keys.reduce((m,k)=>m.set(k,(m.get(k)??0)+1),new Map<string,number>()).entries()].sort((a,b)=>b[1]-a[1]) as ChartRow[];
 const nameOnly=(id:string|null|undefined)=>{const l=nameOf(id),i=l.lastIndexOf(" · ");return i>0?l.slice(0,i):l;};
 const wardName=currentWard?wardTitle(currentWard,lang):"";
 const placeOf=(pid:string|null|undefined)=>{const b=pid?bedByPatient.get(pid):undefined;return b?[wardName,t.bed+" "+b].filter(Boolean).join(" · "):"";};
 // Patients getting worse: open critical observation alerts (the server's reviewed limits raised them), newest first as the service sends them.
 const worseAlerts=obs.filter(a=>a.kind==="CRITICAL"&&a.patientId);
 const worsePatients=[...new Set(worseAlerts.map(a=>a.patientId as string))];
 const worst=worseAlerts[0]??null;
 // Drawn "My work": arrivals waiting for triage, emergencies first, then the longest wait.
 const triageRead=loaded.triageQueue;
 const waitingTriage=useMemo(()=>[...rows<TriageWaiting>("triageQueue").filter(q=>["ARRIVED","WAITING"].includes(q.stage)).map(q=>({...q,emergency:showsEmergency({...q,saidEmergency:saidEmergencyIn(receptionArrivals,q.caseId)})})),
   ...fromReception.map((a):TriageWaiting=>({caseId:a.caseId,patientId:a.patientId,stage:"ARRIVED",arrivedAt:a.arrivedAt,emergency:a.saidEmergency===true,visitReason:a.said[lang]}))]
  .sort((a,b)=>Number(b.emergency)-Number(a.emergency)||(Date.parse(a.arrivedAt??"")||Infinity)-(Date.parse(b.arrivedAt??"")||Infinity)),
 // eslint-disable-next-line react-hooks/exhaustive-deps
 [loaded.triageQueue,fromReception,receptionArrivals,lang]);
 const retry=<HomeRetry lang={lang} onRetry={home.refresh}/>;
 // The large actions open a screen only when the server says its module is available for this session (the gate the page actions used before).
 const on=(m:string)=>state.statuses[m]==="available";
 const stateFor=(read:{phase:Phase}|undefined):StateProps|undefined=>read&&(read.phase==="ready"||read.phase==="empty")?undefined:stateOf(read?.phase,t);
 // Vital signs due: beds of the chosen ward whose ward round is past its time; no ward set up reads as none due.
 const vitalsState:StateProps|undefined=loaded.occupancy?.phase==="empty"?undefined:stateFor(loaded.occupancy)??(home.wards.length?stateFor(home.board):undefined);
 // Drawn FINAL nurse home (nur_app.js homeBody): six count tiles; a list with no service behind it yet keeps its tile and says so.
 // Inpatients of the chosen ward, as on the Inpatients page; the sum of all wards read as more patients than the list shows.
 const inpatients=boardRows.filter(r=>r.occupied&&!!r.patientId).length;
 const dueState=(n:number|null,failed:Phase|null):StateProps|undefined=>n!==null?undefined:stateOf(failed??"loading",t);
 const ordersState=dueState(dueCounts.orders,dueCounts.ordersFailed),samplesState=dueState(dueCounts.samples,dueCounts.samplesFailed);
 const kpis:KpiProps[]=[
  {key:"triage",label:h.toTriage,Icon:Users,tone:"warn",value:waitingTriage.length,href:screenRoute("M03-S01"),state:stateFor(triageRead)},
  {key:"meds",label:h.medsDue,Icon:Pill,tone:"warn",value:loaded.doses?.total??doses.length,href:screenRoute(SCREENS.doses),state:stateFor(loaded.doses)},
  {key:"vitals",label:h.vitalsDue,Icon:HeartPulse,value:overdueRoundsCount??"—",note:overdueRoundsCount===null?h.noRoundTime:undefined,href:"/workforce/nurse?view=vitals",state:vitalsState},
  {key:"orders",label:h.ordersDue,Icon:ClipboardList,value:dueCounts.orders??undefined,href:dueCounts.orders!==null?"/workforce/nurse?view=orders":undefined,state:ordersState},
  {key:"samples",label:h.samplesTitle,Icon:TestTube,value:dueCounts.samples??undefined,href:dueCounts.samples!==null?"/workforce/nurse?view=samples":undefined,state:samplesState},
  {key:"inpatients",label:h.inpatients,Icon:BedDouble,value:inpatients,href:screenRoute(SCREENS.board),state:vitalsState},
 ];
 const today=useMemo(()=>{
  const at=new Date(),locale=lang==="fr"?"fr-FR":"en-GB",zone=profile?.timeZone||undefined;
  const fmt=(o:Intl.DateTimeFormatOptions)=>{try{return new Intl.DateTimeFormat(locale,{...o,timeZone:zone});}catch{return new Intl.DateTimeFormat(locale,o);}};
  const p=Object.fromEntries(fmt({weekday:"long",day:"numeric",month:"long",year:"numeric"}).formatToParts(at).map(x=>[x.type,x.value]));
  const q=Object.fromEntries(fmt({weekday:"long",day:"numeric",month:"short",year:"numeric"}).formatToParts(at).map(x=>[x.type,x.value]));
  return {long:lang==="fr"?`${p.weekday} ${p.day} ${p.month} ${p.year}`:`${p.weekday}, ${p.day} ${p.month} ${p.year}`,
   short:`${q.weekday} ${q.day} ${q.month}`,date:`${q.day} ${q.month} ${q.year}`};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[lang,profile?.timeZone,home.asOf]);
 const todayDay=facilityToday();
 const fluidDay=useFluidDay(reportDay,facilityInstant,page==="reports",again);
 const dayFigures=useNurseDayFigures(lang,reportDay,todayDay,facilityInstant,hasRows(loaded.triageQueue)?rows<TriageWaiting>("triageQueue"):loaded.triageQueue&&loaded.triageQueue.phase!=="loading"?"failed":null,hasRows(loaded.doses)||loaded.doses?.phase==="empty"?(loaded.doses?.total??doses.length):null,page==="reports",again);
 const dosesByDay=useDosesByDay(reportDay,facilityInstant,page==="reports",again);
 const dayLabel=(()=>{try{return new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(reportDay+"T12:00:00Z"));}catch{return reportDay;}})();
 const dayPicker=(go?:boolean)=><NurseDayPicker lang={lang} day={reportDay} today={todayDay} label={dayLabel} onDay={d=>{setReportDay(d);if(go){setPage("reports");window.scrollTo(0,0);}}}/>;
 const ownJob=state.person?.title||me?.role?.trim(),job=ownJob?jobTitle(ownJob,lang):t.title;
 const welcome=<div className="cx-greet" data-nurse-welcome>
  <span>{h.welcome}</span>
  <b>{state.person?.name||me?.displayName?.trim()||state.user||"—"}</b>
  <span className="m" suppressHydrationWarning>{[job,departmentName(state.person?.department||me?.department?.trim(),lang)].filter(Boolean).join(" | ")} · {today.long}</span>
 </div>;
 const next=waitingTriage[0];
 // "Resume": a triage already called or under way (oldest first), opened where it was left. With none, the button stays, disabled, and says why.
 const resume=rows<TriageWaiting>("triageQueue").filter(q=>["CALLED","ASSESSING"].includes(q.stage)).sort((a,b)=>(Date.parse(a.arrivedAt??"")||Infinity)-(Date.parse(b.arrivedAt??"")||Infinity))[0];
 // Until the triage queue has answered, the two buttons wait: they must not say that nobody is there.
 const triageReading=on("M03")&&(!triageRead||triageRead.phase==="loading");
 // A queue that was not read says so ("not available"), never "no triage in progress".
 const noTriage=(none:string)=>setHomeSaid(triageRead&&hasRows(triageRead)?none:h.notYet);
 const bigActions=<nav aria-label={h.pageActions} data-home-actions className="cx-three">
  {next&&on("M03")?<PatientTaskLink screen="M03-S03" patient={next.patientId} triageCase={next.caseId} className="button-primary"><Play aria-hidden="true"/><span>{h.triageNext}</span></PatientTaskLink>
   :/* >>> enable-nurse-2 */<button type="button" className="button-primary" disabled={triageReading} aria-busy={triageReading||undefined} onClick={()=>noTriage(h.triageEmpty)}><Play aria-hidden="true"/><span>{h.triageNext}</span></button>/* <<< enable-nurse-2 */}
  {on("M01")?<Link className="button-secondary" href={screenRoute("M01-S01")} onClick={e=>workspaceNavigationIntent(e,screenRoute("M01-S01"))}><Search aria-hidden="true"/><span>{h.findPatient}</span></Link>
   :<button type="button" className="button-secondary" disabled><Search aria-hidden="true"/><span>{h.findPatient}</span></button>}
  {/* 3-nurse.html home: "Start medication round" opens the round (M09-S01) */}
  {/* Only with the setting m10.nurseScreens.homeExtras (default off, as drawn): the round stays in the menu and the day on Reports. */}
  {screenExtras.homeExtras&&on("M09")?<Link className="button-secondary" href={screenRoute("M09-S01")} onClick={e=>workspaceNavigationIntent(e,screenRoute("M09-S01"))} data-nurse-start-round=""><Pill aria-hidden="true"/><span>{h.startRound}</span></Link>:null}
  {/* 3-nurse.html home: the "Today, 4 Dec 2026" date chooser; another day opens Reports for that day */}
  {screenExtras.homeExtras&&dayPicker(true)}
  {resume&&on("M03")?<PatientTaskLink screen="M03-S03" patient={resume.patientId} triageCase={resume.caseId} className="button-secondary" title={h.resumeWho.replace("{p}",nameOnly(resume.patientId))}><History aria-hidden="true"/><span>{h.resume}</span></PatientTaskLink>
   :/* >>> enable-nurse-2 */<button type="button" className="button-secondary" disabled={triageReading} aria-busy={triageReading||undefined} onClick={()=>noTriage(h.resumeNone)}><History aria-hidden="true"/><span>{h.resume}</span></button>/* <<< enable-nurse-2 */}
  {/* >>> enable-nurse-2 */}<span className={notConnectedClass} role="status" aria-live="polite" data-nurse-home-said="">{homeSaid}</span>{/* <<< enable-nurse-2 */}
 </nav>;
 // The alert bar: what is waiting or could not be loaded. A zero is one quiet bar of the same size, not a row of tiles.
 const attention=view.shown.filter(f=>f.count===undefined?["unavailable","login"].includes(f.phase??"loading"):f.count>0);
 // The drawing has one alert bar: the most pressing figure is shown in it (a patient getting worse first, then overdue doses, overdue tasks,
 // on-duty alerts, handovers). The other figures stay on the cards and lists below. With nothing waiting, a list that could not be read is said in the bar.
 const ORDER=["observations","doses","myTasks","duty","handovers"];
 const waitingNow=attention.filter(f=>f.count!==undefined).sort((a,b)=>(a.key==="observations"&&worst?-1:0)-(b.key==="observations"&&worst?-1:0)||ORDER.indexOf(a.key)-ORDER.indexOf(b.key));
 const top=waitingNow[0],failed=attention.filter(f=>f.count===undefined);
 // Drawn strip: "{n} patient(s) getting worse." then each patient with the reading the server's limits raised, then "Tell the doctor."
 const reasonOf=(pid:string)=>worseAlerts.find(a=>a.patientId===pid)?.reason?.trim()||h.criticalReading;
 const worseWords=<><b>{(worsePatients.length===1?h.worseOne:h.worseMany).replace("{n}",String(worsePatients.length))}.</b> {worsePatients.map(p=><span key={p}><b>{nameOnly(p)}</b> <span>{reasonOf(p)}</span> · </span>)}<span>{h.tellDoctor}</span></>;
 const urgentStrip=(
  <section aria-labelledby="nurse-urgent" data-nurse-urgent data-hot={hot||undefined} data-locked={view.allLocked||undefined}>
   <h2 id="nurse-urgent" className="visually-hidden">{t.urgent}</h2>
   {view.allLocked?<p className="cx-note" role="status" data-nurse-locked><Lock aria-hidden="true"/>{t.deniedAll}</p>
   :attention.length?(top?(top.key==="observations"&&worst
     ?<CriticalAlerts label={t.urgent}><CriticalAlert id={top.key} title={worseWords} href={screenRoute(top.screen)} actionLabel={h.seeReadings}/></CriticalAlerts>
     :<CriticalAlerts label={t.urgent}><CriticalAlert id={top.key} title={<><b>{countWords(t,top)}.</b> <span>{t.attention}</span></>} href={screenRoute(top.screen)} actionLabel={t.open}/></CriticalAlerts>)
    :<p className="cx-note warn" role="status" data-kind={failed[0].phase}><CloudOff aria-hidden="true"/><span><b>{failed.map(f=>t["u_"+f.key]).join(", ")}</b> · {stateOf(failed[0].phase,t).message}</span><HomeRetry lang={lang} onRetry={home.refresh}/></p>)
   /* The bar always ends with one line (an alert, or nothing to attend to): it keeps that line from the start, so the list under it does not move. */
   :view.shown.some(f=>f.count===undefined&&(f.phase??"loading")==="loading")?<p className="cx-note" role="status" aria-busy="true"><Clock aria-hidden="true"/><span>{t.loading}</span></p>
   :triageRead?.unanswered?<p className="cx-note warn" role="status"><CloudOff aria-hidden="true"/><span>{consentWords(triageRead.unanswered,lang)}</span></p>
   :<p className="cx-note ok" role="status"><CircleCheck aria-hidden="true"/><span>{t.clear}</span></p>}
  </section>
 );
 // "Try again" only where a new read can help: a failed read or an expired sign-in, never a refusal or a switched-off module.
 const canRetry=(x:StateProps)=>x.kind==="unavailable"&&x.message!==t.off||x.kind==="login";
 // Drawn "Work queue": most urgent first. Patients getting worse (Tell doctor), then arrivals waiting for triage (Triage), then overdue doses
 // (Give dose), then samples to collect (Collect), as drawn. Eight rows are shown, as drawn.
 const who=(pid:string,sub?:string)=>{const n=nameOnly(pid);return <div className="cx-who"><span className="cx-av" aria-hidden="true">{initials(n)}</span><span><b>{n}</b><small>{sub??<>{patientRef(pid)}{placeOf(pid)?<> · <BedMark/>{placeOf(pid)}</>:null}</>}</small></span></div>;};
 const queue:{key:string;patient:string;why:ReactNode;since:ReactNode;action:ReactNode;urgent?:boolean}[]=[
  ...worsePatients.map(p=>({key:"w"+p,patient:p,urgent:true,why:reasonOf(p),since:<span className="pill urg"><TriangleAlert aria-hidden="true"/>{h.urgent}</span>,
   action:<NurseTellDoctor patientId={p}/>})),
  ...waitingTriage.map(q=>{const m=minutesFrom(q.arrivedAt);return {key:"t"+q.caseId,patient:q.patientId,urgent:!!q.emergency,
   why:q.emergency?<span className={styles.whyUrgent}>{h.emergency}</span>:<span className="g">{h.waitingTriage}</span>,
   since:<span>{m===null?"—":waitText(-m,lang)}</span>,
   action:<PatientTaskLink screen="M03-S03" patient={q.patientId} triageCase={q.caseId} className="button-primary"><span>{h.triage}</span></PatientTaskLink>};}),
  ...doses.filter((d):d is Dose&{patientId:string}=>d.overdue&&!!d.patientId).map(d=>({key:"d"+d.doseId,patient:d.patientId,why:d.medication||"—",since:<span className="pill urg">{h.overdue}</span>,
   action:<Go screen="M09-S02" patientId={d.patientId} encounterId={encounterByPatient.get(d.patientId)} doseId={d.doseId} className="button-secondary" showArrow={false}><Pill aria-hidden="true"/><span>{h.giveDose}</span></Go>})),
  ...dueCounts.sampleRows.map(s=>({key:"s"+s.orderId,patient:s.patientId,why:s.tests.map(c=>plainCode(c,lang)).join(", ")||"—",since:<span className="pill warn">{h.sampleDue}</span>,
   action:<Link className="button-secondary" href="/workforce/nurse?view=samples" onClick={e=>{workspaceNavigationIntent(e,"/workforce/nurse?view=samples");handoffLabTask("M11-S03",{order:s.orderId});}}><TestTube aria-hidden="true"/><span>{h.collect}</span></Link>})),
 ];
 // An empty queue is "nothing waiting" only when every list this role may read was read.
 const queueLists=[triageRead,loaded.observations,loaded.doses],allowedLists=queueLists.filter(r=>r?.phase!=="denied"),queueParts=allowedLists.length?allowedLists:queueLists;
 const uncheckedTriage=triageRead?.unanswered??0,consentNotice=<ConsentCheckNotice count={uncheckedTriage} lang={lang} onRetry={home.refresh}/>;
 const queueState=queue.length?null:queueParts.every(r=>r&&hasRows(r))?uncheckedTriage?null:{kind:"empty" as const,message:h.queueEmpty}:stateOf(queueParts.find(r=>!r||!hasRows(r))?.phase,t);
 // The count is given once every list was read; while one is missing the line only says the order.
 const queueSub=(n:number)=>!uncheckedTriage&&queueParts.every(r=>r&&hasRows(r))?h.queueSub.replace("{n}",String(n)):h.queueSub.split("{n}")[0].trim();
 const medsState=!loaded.doses||!hasRows(loaded.doses)?stateOf(loaded.doses?.phase,t):!doses.length?{kind:"empty" as const,message:h.medsEmpty}:null;
 const handoverState=!loaded.handovers||!hasRows(loaded.handovers)?stateOf(loaded.handovers?.phase,t):null;
 const myOpen=hasRows(loaded.myTasks)?rows<Task>("myTasks").length:null;
 const sideTile=(p:{id?:string;data?:string;Icon:typeof Pill;title:ReactNode;sub:ReactNode;tone?:string;href?:string;go?:ReactNode;kind?:string})=>{
  const body=<><span aria-hidden="true"><p.Icon/></span><div><b>{p.title}</b><small data-kind={p.kind}>{p.sub}</small></div>{(p.href||p.go)&&<ChevronRight aria-hidden="true"/>}</>;
  return <li id={p.id} {...(p.data?{[p.data]:"true"}:{})}>{p.go??(p.href?<Link className={p.tone?"cx-tile "+p.tone:"cx-tile"} href={p.href} onClick={e=>workspaceNavigationIntent(e,p.href as string)}>{body}</Link>:<div className={p.tone?"cx-tile "+p.tone:"cx-tile"}>{body}</div>)}</li>;
 };
 // The drawn Samples tile names the patients; a long list names the first three and says how many more.
 const samplePatients=[...new Set(dueCounts.sampleRows.map(s=>s.patientId))];
 const sampleWho=samplePatients.slice(0,3).map(p=>nameOnly(p)).join(", ")+(samplePatients.length>3?" +"+(samplePatients.length-3):"");
 const sideList=<ul className="cx-tiles" aria-label={h.sideList} data-nurse-side>
  {medsState?.kind==="empty"?sideTile({id:"nurse-meds-next",data:"data-nurse-meds-next",Icon:Pill,title:h.medsTitle,sub:medsState.message,href:screenRoute(SCREENS.doses)})
   :medsState?<li id="nurse-meds-next" data-nurse-meds-next="true"><div className="cx-tile"><span aria-hidden="true"><Pill/></span><div><b>{h.medsTitle}</b><small data-kind={medsState.kind} role="status">{medsState.message}</small></div>{canRetry(medsState)&&retry}</div></li>
   :doses.slice(0,MED_ROWS).map((d,i)=>{const tone=d.overdue?"urg":undefined;
    const body=<><span aria-hidden="true"><Pill/></span><div><b>{nameOnly(d.patientId)} · {d.medication||"—"}</b><small>{clock(d.scheduledAt)} · {d.overdue?h.overdue:h.due}</small></div><ChevronRight aria-hidden="true"/></>;
    return <li key={d.doseId} id={i===0?"nurse-meds-next":undefined} data-nurse-meds-next={i===0?"true":undefined}><Go screen="M09-S02" patientId={d.patientId} encounterId={d.patientId?encounterByPatient.get(d.patientId):undefined} doseId={d.doseId} className={tone?"cx-tile "+tone:"cx-tile"} tone={tone} showArrow={false}>{body}</Go></li>;})}
  {sideTile({id:"nurse-samples",data:"data-nurse-samples",Icon:TestTube,title:h.samplesTitle,sub:samplesState?samplesState.message:sampleWho||String(dueCounts.samples),kind:samplesState?.kind,href:dueCounts.samples!==null?"/workforce/nurse?view=samples":undefined})}
  {sideTile({id:"nurse-handover-next",data:"data-nurse-handover-next",Icon:ArrowLeftRight,title:h.handoverTitle,
   sub:handoverState?handoverState.message:handovers.length?(handovers.length===1?h.toAcceptOne:h.toAccept).replace("{n}",String(handovers.length)):h.allRead,kind:handoverState?.kind,href:handoverState?undefined:screenRoute(SCREENS.handovers)})}
  {sideTile({id:"nurse-tasks-next",Icon:ListChecks,title:h.tasksTitle,sub:myOpen===null?stateOf(loaded.myTasks?.phase,t).message:h.openForMe.replace("{n}",String(myOpen)),kind:myOpen===null?stateOf(loaded.myTasks?.phase,t).kind:undefined,href:myOpen===null?undefined:screenRoute(SCREENS.tasks)})}
  {sideTile({id:"nurse-ward-round",Icon:BedDouble,title:h.wardRound,sub:vitalsState?vitalsState.message:overdueRoundsCount===null?h.noRoundTime:(oneOnly(overdueRoundsCount,lang)?h.bedsToCheckOne:h.bedsToCheck).replace("{n}",String(overdueRoundsCount)),kind:vitalsState?.kind,href:vitalsState?undefined:screenRoute("M04-S08")})}
 </ul>;
 // Drawn charts, each from rows already read: waiting time per arrival, open work by kind, the last warning score per inpatient, doses by time due.
 const waitRows:ChartRow[]=[...waitingTriage].map(q=>[nameOnly(q.patientId),Math.max(0,-(minutesFrom(q.arrivedAt)??0))] as ChartRow).sort((a,b)=>b[1]-a[1]);
 const scoreRows:ChartRow[]=boardRows.filter(r=>r.occupied&&r.patientId&&typeof r.lastNews2==="number").map(r=>[nameOnly(r.patientId),r.lastNews2 as number]);
 // Drawn axis: one column per time due, written as the time of day only ("10:45"), earliest first; a dose with no time (given when needed)
 // goes in the last column, "When needed". Doses due at the same minute share a column; the same time on another day is its own column.
 const dueRows:ChartRow[]=Object.values(doses.reduce<Record<string,{at:number;label:string;n:number}>>((m,d)=>{const at=d.scheduledAt?Date.parse(d.scheduledAt):NaN;
  const k=Number.isFinite(at)?String(Math.floor(at/60000)):"~";m[k]??={at:Number.isFinite(at)?at:Infinity,label:Number.isFinite(at)?homeTime(d.scheduledAt as string,{part:"time"}):h.whenNeeded,n:0};m[k].n++;return m;},{}))
  .sort((a,b)=>a.at-b.at).map(c=>[c.label,c.n] as ChartRow);
 // "Work still open" by kind: the home's ring, drawn again on My workday.
 const openRing=<Ring label={h.openLabel} empty={h.nothingYet} rows={[...(stateFor(triageRead)?[]:[[h.kindTriage,waitingTriage.length] as ChartRow]),...(stateFor(loaded.doses)?[]:[[h.kindMeds,doses.length] as ChartRow]),...(vitalsState||overdueRoundsCount===null?[]:[[h.kindVitals,overdueRoundsCount] as ChartRow]),...(dueCounts.orders!==null?[[h.kindOrders,dueCounts.orders] as ChartRow]:[]),...(dueCounts.samples!==null?[[h.kindSamples,dueCounts.samples] as ChartRow]:[])]}
  missing={([[h.kindTriage,stateFor(triageRead)],[h.kindMeds,stateFor(loaded.doses)],[h.kindVitals,vitalsState],[h.kindOrders,ordersState],[h.kindSamples,samplesState]] as [string,StateProps|undefined][])
   .flatMap(([label,s])=>s?[{label,words:<><span aria-hidden="true">—</span><span className="visually-hidden">{s.message}</span></>}]:[])}/>;
 const chartState=(read:{phase:Phase}|undefined)=>{const s=stateFor(read);return s?<div><StateMessage {...s} action={canRetry(s)?retry:undefined}/></div>:null;};
 const charts=<div className="cx-grid2" data-nurse-charts>
  <section className="cx-card" aria-labelledby="nurse-chart-wait"><h2 id="nurse-chart-wait">{h.waitTitle}</h2><small>{h.waitSub}</small>{chartState(triageRead)??<Bars rows={waitRows} empty={h.nothingYet} format={x=>waitText(x,lang)}/>}</section>
  <section className="cx-card" aria-labelledby="nurse-chart-open"><h2 id="nurse-chart-open">{h.openTitle}</h2><small>{h.openSub}</small>
   {openRing}</section>
  <section className="cx-card" aria-labelledby="nurse-chart-score"><h2 id="nurse-chart-score">{h.scoreTitle}</h2><small>{h.scoreSub}</small>{chartState(loaded.occupancy)??(home.wards.length?chartState(home.board):null)??<Bars rows={scoreRows} empty={h.nothingYet}/>}</section>
  <section className="cx-card" aria-labelledby="nurse-chart-doses"><h2 id="nurse-chart-doses">{h.dosesTitle}</h2><small>{h.dosesSub}</small>{chartState(loaded.doses)??<Cols rows={dueRows} label={h.dosesTitle} empty={h.nothingYet}/>}</section>
 </div>;
 const drawnHome=<Dw3Page home>
  <div className="cx-top">{welcome}{bigActions}</div>
  {urgentStrip}
  <section aria-labelledby="nurse-today" data-nurse-today>
   <h2 id="nurse-today" className="visually-hidden">{h.today}</h2>
   <ul className="cx-kpis" aria-label={h.today}>{kpis.map(x=><Kpi {...x} key={x.key}/>)}</ul><KpiNote tiles={kpis} lang={lang} onRetry={readAgain}/>
  </section>
  <div className="cx-grid3" data-nurse-work>
   <section className="cx-card" id="nurse-work-queue" aria-labelledby="nurse-queue-title">
    <h2 id="nurse-queue-title">{h.queueTitle}</h2><small>{queueSub(queue.length)}</small>
    {consentNotice}
    {!queue.length&&!queueState?null:queueState?<div><StateMessage {...queueState} action={canRetry(queueState)?retry:undefined}/></div>
     :<table className={"list-rows cx-tb"} aria-labelledby="nurse-queue-title" data-nurse-triage-list>
      <thead><tr><th scope="col"><WordIcon words={t.patient}/>{t.patient}</th><th scope="col"><WordIcon words={h.why}/>{h.why}</th><th scope="col"><WordIcon words={h.since}/>{h.since}</th><th scope="col"><WordIcon words={h.action}/>{h.action}</th></tr></thead>
      <tbody>{queue.slice(0,QUEUE_ROWS).map(r=><tr key={r.key} data-urgent={r.urgent||undefined}>
       <td data-label={t.patient}>{who(r.patient)}</td>
       <td data-label={h.why}>{r.why}</td>
       <td data-label={h.since}>{r.since}</td>
       <td data-label={h.action} data-action>{r.action}</td>
      </tr>)}</tbody></table>}
    <div className="cx-row end"><Link className="button-secondary" href={screenRoute("M03-S01")} onClick={e=>workspaceNavigationIntent(e,screenRoute("M03-S01"))}><ChevronRight aria-hidden="true"/><span>{h.allWaiting}</span></Link></div>
   </section>
   {sideList}
  </div>
  {charts}
  <section className="cx-card" aria-labelledby="nurse-activity" data-nurse-activity>
   <h2 id="nurse-activity">{h.activityTitle}</h2><small>{h.activitySub}</small>
   <p className="g" role="status">{h.activityNotYet}</p>
  </section>
 </Dw3Page>;
 // The drawn home is the whole of "My work": nothing below it. The ward lists, census, handovers, on-duty alerts, admissions and discharges,
 // staffing and capacity live on the Inpatients page (menu "Inpatients", ?view=...), under the drawn inpatient list.
 // <total-nurse-2> begin: My work for the nurse (R06) only, as drawn in 3-nurse.html (13 Dec 2026). R07 and R57 keep the home below.
 // Drawn differences from that home: a triage row's "Why" is what the patient said at reception (the triage record's arrival reason, read for
 // the eight shown rows), and "Latest activity" is the drawn Time | Patient | What table (no service lists a shift's records yet: said in place).
 const nurseR06=dashboardProfile(state.roleProfile)==="R06";
 const reasonOf2=useArrivalReasons(nurseR06&&page==="home"?waitingTriage.slice(0,QUEUE_ROWS).map(q=>({patientId:q.patientId,caseId:q.caseId,visitReason:q.visitReason})):[]);
 if(nurseR06&&page==="home"){
  const queue2=queue.map(r=>{const q=waitingTriage.find(x=>"t"+x.caseId===r.key);if(!q)return r;
   const said=reasonOf2(q.caseId);
   return {...r,why:q.emergency?<span className={styles.whyUrgent}>{h.emergency}{said?" · "+said:""}</span>:said??<span className="g">{h.notSaid}</span>};});
  return <section aria-labelledby="my-work" lang={lang} data-role-home data-nurse-home={charge?"charge":"ward"} data-nurse-page="home" data-total-nurse-2="">
   <h1 id="my-work" className="visually-hidden">{lang==="fr"?"Mon travail":"My work"}</h1>
   <Dw3Page home>
    <div className="cx-top">{welcome}{bigActions}</div>
    {urgentStrip}
    <section aria-labelledby="nurse-today" data-nurse-today>
     <h2 id="nurse-today" className="visually-hidden">{h.today}</h2>
     <ul className="cx-kpis" aria-label={h.today}>{kpis.map(x=><Kpi {...x} key={x.key}/>)}</ul><KpiNote tiles={kpis} lang={lang} onRetry={readAgain}/>
    </section>
    <div className="cx-grid3" data-nurse-work>
     <section className="cx-card" id="nurse-work-queue" aria-labelledby="nurse-queue-title">
      <h2 id="nurse-queue-title">{h.queueTitle}</h2><small>{queueSub(queue2.length)}</small>
      {consentNotice}
    {!queue.length&&!queueState?null:queueState?<div><StateMessage {...queueState} action={canRetry(queueState)?retry:undefined}/></div>
       :<table className={"list-rows cx-tb"} aria-labelledby="nurse-queue-title" data-nurse-triage-list>
        <thead><tr><th scope="col"><WordIcon words={t.patient}/>{t.patient}</th><th scope="col"><WordIcon words={h.why}/>{h.why}</th><th scope="col"><WordIcon words={h.since}/>{h.since}</th><th scope="col"><WordIcon words={h.action}/>{h.action}</th></tr></thead>
        <tbody>{queue2.slice(0,QUEUE_ROWS).map(r=><tr key={r.key} data-urgent={r.urgent||undefined}>
         <td data-label={t.patient}>{who(r.patient)}</td>
         <td data-label={h.why}>{r.why}</td>
         <td data-label={h.since}>{r.since}</td>
         <td data-label={h.action} data-action>{r.action}</td>
        </tr>)}</tbody></table>}
      <div className="cx-row end"><Link className="button-secondary" href={screenRoute("M03-S01")} onClick={e=>workspaceNavigationIntent(e,screenRoute("M03-S01"))}><ChevronRight aria-hidden="true"/><span>{h.allWaiting}</span></Link></div>
     </section>
     {sideList}
    </div>
    {charts}
    <LatestActivity lang={lang}/>
   </Dw3Page>
  </section>;
 }
 // <total-nurse-2> end
 if(page==="home")return <section aria-labelledby="my-work" lang={lang} data-role-home data-nurse-home={charge?"charge":"ward"} data-nurse-page="home">
  <h1 id="my-work" className="visually-hidden">{lang==="fr"?"Mon travail":"My work"}</h1>
  {drawnHome}
 </section>;

 // Drawn Inpatients page: head with "Ward round", then the list of patients in beds on the chosen ward (search, score chips), then the charts.
 const inRows=boardRows.filter((r):r is BoardRow&{patientId:string}=>r.occupied&&!!r.patientId);
 // Drawn "In for" (reason for admission · day n of the stay in this bed) and "Doctor's orders": the stay's ward-check list, as on the ward round.
 const ip=INPATIENT_TEXT[lang];
 const stayDay=(at:string|null)=>{const from=at?facilityDay(at,profile?.timeZone):"",to=facilityToday();if(!from||!to)return null;const n=Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;return n>=1?n:null;};
 const inFor=(r:BoardRow)=>{const p=r.encounterId?stayPlans[r.encounterId]:undefined;if(!p)return null;const why=p.phase==="ready"&&p.admissionReason||stayReasons[r.encounterId as string];if(why===undefined)return null;if(!why)return "";const n=stayDay(r.assignedAt);return why+(n?" · "+ip.day.replace("{n}",String(n)):"");};
 const ordersFor=(r:BoardRow)=>{const p=r.encounterId?stayPlans[r.encounterId]:undefined;return p?ordersOf(p).map(o=>o.reason).filter((x):x is string=>!!x):null;};
 const freeBeds=boardRows.filter(r=>!r.occupied&&r.status==="IN_SERVICE").map(r=>[wardName,t.bed+" "+r.bed].filter(Boolean).join(" · "));
 const chipOf=(r:BoardRow)=>typeof r.lastNews2==="number"?String(r.lastNews2):"none";
 const inChips=[{id:"all",label:NEED_TEXT[lang].all,count:inRows.length},
  ...[...new Set(inRows.map(chipOf))].filter(c=>c!=="none").sort((a,b)=>Number(a)-Number(b)).map(c=>({id:c,label:c,count:inRows.filter(r=>chipOf(r)===c).length})),
  ...(inRows.some(r=>chipOf(r)==="none")?[{id:"none",label:h.noReadings,count:inRows.filter(r=>chipOf(r)==="none").length}]:[])];
 const chipNow=inChips.some(c=>c.id===inChip)?inChip:"all";
 const inShown=inRows.filter(r=>(chipNow==="all"||chipOf(r)===chipNow)&&matches(inQuery,nameOf(r.patientId),patientRef(r.patientId),r.bed,r.room,wardName));
 // "Checks still to do": how many checks each stay's ward-check list still asks for today. A list that could not be read is said, never drawn as none.
 const readPlans=inRows.flatMap(r=>{const p=r.encounterId?stayPlans[r.encounterId]:undefined;return p?[{r,p}]:[];});
 const checkRows:ChartRow[]=readPlans.filter(x=>x.p.phase==="ready").map(x=>[nameOnly(x.r.patientId),toCheckToday(x.p).length] as ChartRow);
 const checksChart=readPlans.length>0&&!checkRows.length?<p className="g" role="status">{t.unavailable}</p>:<Bars rows={checkRows} empty={h.nothingYet}/>;
 const inpatientsState:StateProps|undefined=stateFor(loaded.occupancy)??(home.wards.length?stateFor(home.board):undefined);
 // Drawn Vital signs page: inpatients whose round is due (bed board), then patients getting worse (critical observation alerts), then charts.
 const nowMs=Date.now();
 // A patient without a set time is listed after the others, so that vital signs can always be recorded from here.
 const dueAt=(r:BoardRow)=>r.nextRoundDueAt?Date.parse(r.nextRoundDueAt):Infinity;
 const vitalsRows=roundRows.filter((r):r is BoardRow&{patientId:string}=>!!r.patientId&&(!!r.nextRoundDueAt||!!r.encounterId))
  .map(r=>{const due=dueAt(r),late=due<nowMs;
   // "Done" also after a reload and for a colleague: from the bed board, until a later round is itself past its time.
   return {r,late,done:vitalsDone(r,r.encounterId?recorded[r.encounterId]:undefined,nowMs,iso=>facilityDay(iso,profile?.timeZone))};}).sort((a,b)=>{const x=dueAt(a.r),y=dueAt(b.r);return x===y?0:x-y;});
 const vitalsState3=(x:{r:BoardRow;late:boolean;done:unknown})=>x.done?"done":x.late?"late":x.r.nextRoundDueAt?"due":"free";
 // "Doctor not told" / "Told 10:42": undefined when the alert list did not say, null while one of the patient's critical alerts is unsent.
 const toldOf=(pid:string):{at:string;who:string}|null|undefined=>{
  const mine=(worseAlerts as ToldAlert[]).filter(a=>a.patientId===pid);
  if(mine.some(a=>a.escalatedAt===undefined))return undefined;
  if(!mine.length||mine.some(a=>!a.escalatedAt))return null;
  const last=[...mine].sort((a,b)=>Date.parse(b.escalatedAt as string)-Date.parse(a.escalatedAt as string))[0];
  return {at:last.escalatedAt as string,who:directory.find(last.recipientId)?.displayName??""};
 };
 const worseShown=worsePatients.filter(p=>matches(worseQuery,nameOf(p),patientRef(p),reasonOf(p)));
 const vitalsChips=[{id:"all",label:NEED_TEXT[lang].all,count:vitalsRows.length},{id:"late",label:h.overdue,count:vitalsRows.filter(x=>vitalsState3(x)==="late").length},{id:"due",label:h.dueNow,count:vitalsRows.filter(x=>vitalsState3(x)==="due").length},
  ...(vitalsRows.some(x=>x.done)?[{id:"done",label:h.done,count:vitalsRows.filter(x=>x.done).length}]:[])];
 const vitalsShown=vitalsRows.filter(x=>(vitalsChip==="all"||vitalsState3(x)===vitalsChip)&&matches(vitalsQuery,nameOf(x.r.patientId),patientRef(x.r.patientId),x.r.bed));
 const emptyTable=(cols:string[],label:string,words:string)=><><table className={listClass} aria-label={label}><thead><tr>{cols.map(c=><th scope="col" key={c}><WordIcon words={c}/>{c}</th>)}</tr></thead><tbody/></table><p className="g" role="status">{words}</p></>;
 // >>> enable-nurse-2: drawn buttons with no hospital service yet are on (owner order 14 Dec 2026); pressing one says nothing was saved.
 const notBuiltButton=(label:string,Icon:typeof Pill,id:string)=><NotConnectedButton lang={lang} label={label} icon={Icon} className="button-secondary" data={id}/>;
 // <<< enable-nurse-2
 const viewHead=(Icon:typeof Pill,title:string,sub:string,id:string)=><DrawnHead icon={Icon} title={<span id={id}>{title}</span>} sub={sub}/>;
 // Drawn My workday, Incidents, Team & roster and Reports (?view=workday|incidents|team|reports). Each figure comes from a list this home
 // already reads; a figure with no list behind it keeps its drawn place with a quiet dash, and its button is disabled with the reason.
 if(page==="patientrecord")return <section lang={lang} data-role-home data-nurse-page="patientrecord"><>
  {recordPatient?<><div className="cx-row end"><button type="button" className="button-secondary" onClick={()=>{setPage("ward");window.scrollTo(0,0);}}><ArrowLeft aria-hidden="true"/><span>{h.inpatientsTitle}</span></button></div>
   <NursePatientRecord patientId={recordPatient.patientId} encounterId={recordPatient.encounterId}/></>:<NursePatientRecordRoute/>}
 </></section>;
 if(page==="workday"||page==="incidents"||page==="team"||page==="reports"){
  const w=MORE_TEXT[lang];
  const id="nurse-"+page+"-title";
  const dept=me?.department?.trim()||"";
  const myName=state.person?.name||me?.displayName?.trim()||state.user||w.me;
  const count=(read:Read<any>|undefined,n:number)=>read&&hasRows(read)?String(n):"—";
  const pend=(key:string,label:string,Icon:typeof Pill):KpiProps=>({key,label,Icon,pending:w.figureNotYet});
  const minutesPlain=(x:number)=>waitText(x,lang);
  let body:ReactNode;
  if(page==="workday"){
   const open=[unitWords(count(loaded.myTasks,myOpen??0),[w.openTaskOne,w.openTasks],lang),unitWords(count(loaded.doses,loaded.doses?.total??doses.length),[w.openDose,w.openDoses],lang),unitWords(count(loaded.handovers,handovers.length),[w.openHandover,w.openHandovers],lang)].join(" · ");
   // Today's timeline from the lists already read: my tasks due today, doses due today, handovers received today.
   // Each line opens its own screen, as drawn: the task, the dose, the handover.
   const openWords=<><ArrowRight aria-hidden="true"/><span>{h.openBtn}</span></>;
   const dayEntries:{at:string;title:string;sub:ReactNode;open:ReactNode}[]=[
    ...rows<Task>("myTasks").filter(x=>x.dueAt&&isToday(x.dueAt,undefined,zone)).map(x=>({at:x.dueAt as string,title:x.description||x.category||t.task,sub:x.patientId?who(x.patientId):"",
     open:<Go screen={SCREENS.recordTask} taskId={x.taskId} patientId={x.patientId} encounterId={x.encounterId} className="button-secondary" showArrow={false}>{openWords}</Go>})),
    ...doses.filter(d=>d.scheduledAt&&isToday(d.scheduledAt,undefined,zone)).map(d=>({at:d.scheduledAt as string,title:d.medication||t.doses,sub:d.patientId?who(d.patientId):"",
     open:<Go screen="M09-S02" patientId={d.patientId} encounterId={d.patientId?encounterByPatient.get(d.patientId):undefined} doseId={d.doseId} className="button-secondary" showArrow={false}>{openWords}</Go>})),
    ...handovers.filter(x=>{const at=(x as {submittedAt?:string}).submittedAt;return at&&isToday(at,undefined,zone);}).map(x=>({at:(x as {submittedAt:string}).submittedAt,title:x.situation||h.handoverTitle,sub:x.patientId?who(x.patientId):"",
     open:<Go screen={SCREENS.handovers} handoverId={x.handoverId} patientId={x.patientId} encounterId={x.encounterId} className="button-secondary" showArrow={false}>{openWords}</Go>})),
   ].sort((a,b)=>String(a.at).localeCompare(String(b.at)));
   body=<>
    <DrawnHead back={w.back} icon={CalendarClock} title={<span id={id}>{w.workday} · <span suppressHydrationWarning>{today.short}</span></span>} sub={w.workdaySub}><PageMore always lang={lang} items={[{key:"attendance",icon:CalendarCheck,label:lang==="fr"?"Mes postes et ma présence":"My shifts and attendance",onClick:askForAttendance}]}/></DrawnHead>
    <div className="cx-grid2">
     <MoreCard icon={Clock} title={w.onDuty} id="nurse-on-duty" data-nurse-on-duty=""><WorkdayShift lang={lang} department={departmentName(dept,lang)}/></MoreCard>
     <MoreCard icon={CalendarCheck} title={w.stillOpen} id="nurse-still-open" data-nurse-still-open=""><p>{open}</p></MoreCard>
    </div>
    <MoreCard icon={CalendarClock} title={w.today} id="nurse-day" narrow data-nurse-day="">{dayEntries.length?<ol className={moreStyles.timeline}>{dayEntries.map((e,i)=><li key={i}><time dateTime={e.at}>{showTime(e.at,{part:"time"})}</time><span><b>{e.title}</b>{e.sub}</span>{e.open}</li>)}</ol>:<p className="g" role="status">{w.dayNotYet}</p>}</MoreCard>
    <div className="cx-row" data-nurse-leave=""><MyLeave lang={lang} label={w.askLeave}/></div>
    <MoreCard icon={ListChecks} title={w.workOpen} id="nurse-workday-open" data-nurse-workday-open="">{openRing}</MoreCard>
   </>;
  }else if(page==="incidents"){
   const missed=rows<Task>("myTasks").filter(x=>x.overdue);
   const missedState=stateFor(loaded.myTasks);
   const missedShown=missed.filter(x=>matches(missedQuery,x.description,nameOf(x.patientId)));
   body=<>
    <DrawnHead icon={LayoutGrid} title={<span id={id}>{w.incidents}</span>} sub={w.incidentsSub}><IncidentReportForm lang={lang} onReported={()=>setIncReload(n=>n+1)}/></DrawnHead>
    <ul className="cx-kpis" aria-label={w.incidents}>
     {([{key:"open",label:w.open,Icon:FolderOpen,value:incCounts.open??undefined,state:incCounts.failed?{kind:"unavailable",message:t.unavailable}:undefined,pending:incCounts.open===null&&!incCounts.failed?w.figureNotYet:undefined},
       {key:"mine",label:w.reportedByMe,Icon:User,value:incCounts.mine??undefined,state:incCounts.failed?{kind:"unavailable",message:t.unavailable}:undefined,pending:incCounts.mine===null&&!incCounts.failed?w.figureNotYet:undefined},
       {key:"harm",label:w.withHarm,Icon:TriangleAlert,value:incCounts.harm??undefined,state:incCounts.failed?{kind:"unavailable",message:t.unavailable}:undefined,pending:incCounts.harm===null&&!incCounts.failed?w.figureNotYet:undefined},
       {key:"missed",label:w.missedNow,Icon:Clock,value:missed.length,state:missedState}] as KpiProps[]).map(x=><Kpi {...x} key={x.key}/>)}
    </ul>
    <MoreCard icon={Clock} title={w.missedTitle} id="nurse-missed" data-nurse-missed="">
     {missedState?<StateMessage {...missedState} action={canRetry(missedState)?retry:undefined}/>
     :!missed.length?<p className="g" role="status">{w.noMissed}</p>
     :<><ListTools lang={lang} query={missedQuery} onQuery={setMissedQuery} shown={missedShown.length} total={missed.length} label={w.missedTitle}/>
      <table className={listClass} aria-labelledby="nurse-missed">
       <thead><tr><th scope="col"><WordIcon words={w.task}/>{w.task}</th><th scope="col"><WordIcon words={t.patient}/>{t.patient}</th><th scope="col"><WordIcon words={w.givenTo}/>{w.givenTo}</th><th scope="col"><WordIcon words={w.lateBy}/>{w.lateBy}</th><th scope="col"><WordIcon words={h.action}/>{h.action}</th></tr></thead>
       <tbody>{missedShown.map(x=>{const m=minutesFrom(x.dueAt);return <tr key={x.taskId}>
        <td data-label={w.task}><b>{x.description||x.category||"—"}</b></td>
        <td data-label={t.patient}>{x.patientId?who(x.patientId):"—"}</td>
        <td data-label={w.givenTo}>{w.me}</td>
        <td data-label={w.lateBy}>{m===null?"—":<span className="pill urg">{waitText(-m,lang)}</span>}</td>
        <td data-label={h.action} data-action><div className="cx-row">
         <Go screen={SCREENS.recordTask} taskId={x.taskId} patientId={x.patientId} encounterId={x.encounterId} className="button-primary" showArrow={false}><Eye aria-hidden="true"/><span>{w.openTask}</span></Go>
         <IncidentReportForm lang={lang} presetCategory="MISSED_OR_DELAYED_CARE" presetText={x.description||x.category||""} onReported={()=>setIncReload(n=>n+1)}/>
        </div></td></tr>;})}</tbody></table></>}
    </MoreCard>
    <MoreTabs idPrefix="nurse-inc" label={w.incidents} active={incTab} onChange={setIncTab} tabs={[{key:"open",label:w.open,icon:LayoutGrid,count:incCounts.open},{key:"mine",label:w.reportedByMe,icon:FileText,count:incCounts.mine},{key:"closed",label:w.closed,icon:LayoutGrid}]}/>
    <div id="nurse-inc-panel" role="tabpanel" aria-labelledby={"nurse-inc-"+incTab}>
     <MoreCard icon={ClipboardList} title={incTab==="open"?w.openReports:incTab==="mine"?w.reportedByMe:w.closed} id="nurse-reports-list" data-nurse-incident-reports="">
      <IncidentReportsList lang={lang} scope={incTab} reloadKey={incReload}/>
      
     </MoreCard>
    </div>
    <ChartGrid data-nurse-incident-charts=""><ChartCard title={w.missedByPerson}>{missedState?<p className="g">{missedState.message}</p>:<Bars rows={missed.length?[[myName,missed.length]]:[]} empty={w.noMissed}/>}</ChartCard></ChartGrid>
   </>;
  }else if(page==="team"){
   const st=home.staffing;
   const staffState:StateProps|undefined=st.phase==="ready"||st.phase==="empty"?undefined:stateOf(st.phase,t);
   const on=st.on??[],all=st.all??[];
   // The staff directory gives the name, the job, the department and the work phone; the roster alone has the family name, number and department code.
   const personOf=(x:RosterShift)=>directory.find(x.staffId);
   const nameOfShift=(x:RosterShift)=>personOf(x)?.displayName?.trim()||x.familyName?.trim()||x.staffNumber||"—";
   const jobOf=(role:string|undefined,l:Lang=lang)=>role?jobTitle(role,l):"";
   const areaOf=(x:RosterShift)=>personOf(x)?.department?.trim()||x.department||"—";
   const areaWords=(x:RosterShift)=>departmentName(areaOf(x),lang);
   const shiftWords=(x:Shift)=>x.onLeave?ON_LEAVE[lang]:[x.template,hours(x)].filter(Boolean).join(" ");
   const hours=(x:Shift)=>x.startsAt&&x.endsAt?`${showTime(x.startsAt,{part:"time"})}–${showTime(x.endsAt,{part:"time"})}`:"—";
   const phone=<span className="g" title={w.phoneNotSent}>—</span>;
    // The work phone comes with the staff directory when the hospital setting staff_work_phone_in_directory is on; a dash otherwise.
    const phoneOf=(x:unknown)=>{const v=(x as {phone?:string;workPhone?:string})?.phone??(x as {workPhone?:string})?.workPhone;return v?<a href={"tel:"+v.replace(/[^+0-9]/g,"")}>{v}</a>:phone;};
   // Drawn "Assign task": the New task form opens over the list with that colleague chosen.
   const assign=(ref:string|null|undefined,name:string)=><button type="button" className="button-primary" aria-label={w.assignTask+" · "+name} onClick={()=>{setTeamSaid("");setAssignTo(ref??"");window.scrollTo(0,0);}}><ListChecks aria-hidden="true"/><span>{w.assignTask}</span></button>;
   const areaRows=countRows(on.map(areaWords));
   const head=(cols:string[])=><thead><tr>{cols.map(c=><th scope="col" key={c}><WordIcon words={c}/>{c}</th>)}</tr></thead>;
   const onShown=on.filter(x=>matches(teamQuery,nameOfShift(x),jobOf(personOf(x)?.role),areaOf(x),areaWords(x),x.staffNumber));
   const staffShown=directory.entries.filter(x=>matches(teamQuery,x.displayName,jobOf(x.role),x.department,departmentName(x.department,lang)));
   const shiftDay=(x:Shift)=>x.startsAt?facilityDay(x.startsAt,profile?.timeZone):"";
   const todayShifts=(staffId:string)=>all.filter(x=>x.staffId===staffId&&shiftDay(x)===todayDay).map(shiftWords).join(", ");
   // Drawn Week roster: one line for each person, Monday to Sunday; the nurse's own department when its people are on a published roster.
   const week=weekOf(todayDay),thisWeek=all.filter(x=>week.includes(shiftDay(x)));
   const ownWeek=dept?thisWeek.filter(x=>areaOf(x)===dept):[],weekShifts=ownWeek.length?ownWeek:thisWeek;
   const weekStaff=[...weekShifts.reduce((m,x)=>{const k=x.staffId||x.staffNumber||x.familyName||x.id;m.set(k,[...(m.get(k)??[]),x]);return m;},new Map<string,RosterShift[]>()).entries()]
    .sort((a,b)=>nameOfShift(a[1][0]).localeCompare(nameOfShift(b[1][0]),lang));
   const dayName=(d:string,o:Intl.DateTimeFormatOptions,l:Lang=lang)=>new Intl.DateTimeFormat(l==="fr"?"fr-FR":"en-GB",{...o,timeZone:"UTC"}).format(new Date(d+"T12:00:00Z"));
   const weekTitle=(l:Lang=lang)=>week.length?[HOME_TEXT[l].weekOf.replace("{d}",dayName(week[0],{day:"numeric",month:"long"},l)),ownWeek.length?departmentName(dept,l):""].filter(Boolean).join(" · "):MORE_TEXT[l].weekRoster;
   const dayHeads=week.map(d=>({d,label:dayName(d,{weekday:"short",day:"numeric"})}));
   // "Print roster": the same grid on the hospital's sheet, in the language of the paper.
   const rosterPaper=(l:Lang)=>({title:weekTitle(l),file:"week-roster-"+(week[0]??""),head:[MORE_TEXT[l].staff,...week.map(d=>dayName(d,{weekday:"short",day:"numeric"},l))],
    rows:weekStaff.map(([,shifts])=>[[nameOfShift(shifts[0]),jobOf(personOf(shifts[0])?.role,l)].filter(Boolean).join(" · "),...week.map(d=>shifts.filter(x=>shiftDay(x)===d).map(shiftWords).join(", ")||"—")])});
   const weekTable=<table className={listClass} aria-labelledby="nurse-team-list">
    <thead><tr><th scope="col"><WordIcon words={w.staff}/>{w.staff}</th>{dayHeads.map(({d,label})=><th scope="col" key={d} aria-current={d===todayDay?"date":undefined}>{label}</th>)}</tr></thead>
    <tbody>{weekStaff.map(([k,shifts])=><tr key={k}><td data-label={w.staff}><b>{nameOfShift(shifts[0])}</b><small>{jobOf(personOf(shifts[0])?.role)||shifts[0].staffNumber}</small></td>
     {dayHeads.map(({d,label})=>{const day=shifts.filter(x=>shiftDay(x)===d);return <td key={d} data-label={label}>{day.length?day.map((x,n)=><span className={"pill"+(d===todayDay?" rou":"")} key={x.id||n}>{shiftWords(x)}</span>):"—"}</td>;})}</tr>)}</tbody></table>;
   const panel=teamTab==="on"?(staffState?<StateMessage {...staffState} action={canRetry(staffState)?retry:undefined}/>:!on.length?<p className="g" role="status">{st.phase==="empty"?w.noWeek:w.noOnDuty}</p>
     :<><ListTools lang={lang} query={teamQuery} onQuery={setTeamQuery} shown={onShown.length} total={on.length} label={w.onDutyNow}/>
      <Paged rows={onShown} view={"on|"+teamQuery} lang={lang}>{part=><table className={listClass} aria-labelledby="nurse-team-list">{head([w.staff,w.area,w.shiftToday,w.phone,h.action])}
      <tbody>{part.map((x,k)=><tr key={x.id||k}><td data-label={w.staff}><b>{nameOfShift(x)}</b><small>{jobOf(personOf(x)?.role)||x.staffNumber}</small></td><td data-label={w.area}>{areaWords(x)}</td>
       <td data-label={w.shiftToday}>{shiftWords(x)}</td><td data-label={w.phone}>{phoneOf(personOf(x))}</td><td data-label={h.action} data-action>{assign(personOf(x)?.userRef,nameOfShift(x))}</td></tr>)}</tbody></table>}</Paged></>)
    :teamTab==="week"?(staffState?<StateMessage {...staffState} action={canRetry(staffState)?retry:undefined}/>:!weekStaff.length?<p className="g" role="status">{w.noWeek}</p>
     :<>{weekTable}<small>{h.rosterNote}</small></>)
    :teamTab==="all"?(directory.phase==="loading"?<StateMessage kind="loading" message={t.loading}/>:directory.phase==="failed"?<StateMessage kind="unavailable" message={t.unavailable}/>:!directory.entries.length?<p className="g" role="status">{w.noStaff}</p>
     :<><ListTools lang={lang} query={teamQuery} onQuery={setTeamQuery} shown={staffShown.length} total={directory.entries.length} label={w.allStaff}/>
      <Paged rows={staffShown} view={"all|"+teamQuery} lang={lang}>{part=><table className={listClass} aria-labelledby="nurse-team-list">{head([w.staff,w.area,w.shiftToday,w.phone,h.action])}
      <tbody>{part.map(x=><tr key={x.id}><td data-label={w.staff}><b>{x.displayName}</b><small>{jobOf(x.role)}</small></td><td data-label={w.area}>{departmentName(x.department,lang)||"—"}</td><td data-label={w.shiftToday}>{todayShifts(x.id)||<span className="g" title={staffState?.message}>—</span>}</td><td data-label={w.phone}>{phoneOf(x)}</td><td data-label={h.action} data-action>{assign(x.userRef,x.displayName)}</td></tr>)}</tbody></table>}</Paged></>)
    :<><div className="cx-row end"><AskSwapButton lang={lang}/></div><MySwapRequests lang={lang}/></>;
   body=<>
    <DrawnHead icon={UsersRound} title={<span id={id}>{w.team}</span>} sub={`${w.nursing}${dept?", "+departmentName(dept,lang):""}.`}><Link className="button-secondary" href={screenRoute("M37-S01")} onClick={e=>workspaceNavigationIntent(e,screenRoute("M37-S01"))} data-nurse-messages=""><MessagesSquare aria-hidden="true"/>{w.messages}</Link></DrawnHead>
    <MoreTabs idPrefix="nurse-team" label={w.team} active={teamTab} onChange={setTeamTab} tabs={[
     {key:"on",label:w.onDutyNow,icon:Users,count:st.phase==="ready"||st.phase==="empty"?on.length:null},{key:"week",label:w.weekRoster,icon:CalendarClock},
     {key:"all",label:w.allStaff,icon:UsersRound,count:directory.phase==="ready"?directory.entries.length:null},{key:"swaps",label:w.coverSwaps,icon:ArrowLeftRight,count:swapCount}]}/>
    {/* Assign task: the form opens with the chosen colleague. */}
    {assignTo!==null&&<NurseNewTask key={assignTo||"nobody"} initialTo={assignTo} onClose={()=>setAssignTo(null)} onSaved={m=>{setAssignTo(null);setTeamSaid(m);home.refresh();}}/>}
    <p className="g" role="status" aria-live="polite" data-nurse-team-said="">{teamSaid}</p>
    <div id="nurse-team-panel" role="tabpanel" aria-labelledby={"nurse-team-"+teamTab}>
     <MoreCard icon={Users} title={teamTab==="on"?w.onDutyNow:teamTab==="week"?weekTitle():teamTab==="all"?w.allStaff:h.mySwaps} id="nurse-team-list" data-nurse-team=""
      actions={teamTab==="week"&&weekStaff.length?<NurseSheetButton label={h.printRoster} make={rosterPaper} lang={lang} doc="nurse-week-roster" documentRef={"nurse-week-roster-"+week[0]}/>
       :teamTab==="on"||teamTab==="all"?<PrintRowsButton lang={lang} disabled={!(teamTab==="on"?onShown:staffShown).length} make={()=>{
        const phoneText=(x:unknown)=>(x as {phone?:string})?.phone??(x as {workPhone?:string})?.workPhone??null;
        return {title:teamTab==="on"?w.onDutyNow:w.allStaff,filters:[searchedFor(teamQuery,lang)],cols:[w.staff,w.area,w.shiftToday,w.phone],
         rows:teamTab==="on"?onShown.map(x=>[{text:nameOfShift(x),strong:true,note:jobOf(personOf(x)?.role)||x.staffNumber||null},areaWords(x),shiftWords(x),phoneText(personOf(x))])
          :staffShown.map(x=>[{text:x.displayName,strong:true,note:jobOf(x.role)||null},departmentName(x.department,lang)||null,todayShifts(x.id)||null,phoneText(x)])};}}/>:undefined}>{panel}</MoreCard>
    </div>
    <ChartGrid data-nurse-team-charts=""><ChartCard title={w.byArea}>{staffState?<p className="g">{staffState.message}</p>:<Ring rows={areaRows} label={w.staffLabel} empty={w.noOnDuty}/>}</ChartCard></ChartGrid>
   </>;
  }else{
   const queueRows=rows<TriageWaiting>("triageQueue");
   const byState:ChartRow[]=[...queueRows.reduce((m,q)=>{const l=stateLabel(q.stage,lang);return m.set(l,(m.get(l)??0)+1);},new Map<string,number>()).entries()];
   const byHour:ChartRow[]=[...queueRows.filter(q=>q.arrivedAt).sort((a,b)=>Date.parse(a.arrivedAt as string)-Date.parse(b.arrivedAt as string))
    .reduce((m,q)=>{const k=showTime(q.arrivedAt as string,{part:"time"}).replace(/:\d\d$/,"");return m.set(k,(m.get(k)??0)+1);},new Map<string,number>()).entries()];
   const lateDoses=doses.filter(d=>d.overdue).length;
   const triageState=stateFor(triageRead),dosesState=stateFor(loaded.doses);
   const quiet=(s:StateProps|undefined)=>s?<p className="g">{s.message}</p>:null;
   const dayKpi=(key:string,label:string,Icon:typeof Pill,f:DayFigure):KpiProps=>f.value!==undefined?{key,label,Icon,value:f.value}:f.failed?{key,label,Icon,state:stateOf(f.why??"unavailable",t)}:{...pend(key,label,Icon),pending:f.loading?t.loading:w.figureNotYet};
   // Drawn "Doses given": "0 of 7" is the figure, not the label.
   const given=dayFigures.given,dosesKpi:KpiProps={...dayKpi("given",w.dosesGiven,Pill,given),...(given.value!==undefined&&given.of!==undefined?{value:`${given.value} ${dayText(lang).of} ${given.of}`}:{})};
   const givenBefore=dosesByDay?.[5]?.given??null;
   const reportKpis:KpiProps[]=[dayKpi("arrivals",w.arrivals,Users,dayFigures.arrivals),dayKpi("triaged",w.triaged,ClipboardCheck,dayFigures.triaged),
       {...dosesKpi,...(givenBefore!==null&&given.value!==undefined?{note:lang==="fr"?`${givenBefore} la veille`:`${givenBefore} the day before`}:{})},
       {key:"vitals",label:w.vitalsStillDue,Icon:HeartPulse,value:overdueRoundsCount??"—",note:overdueRoundsCount===null?h.noRoundTime:undefined,state:vitalsState} as KpiProps,
       {key:"inpatients",label:w.inpatients,Icon:BedDouble,value:inpatients,state:vitalsState} as KpiProps,
       dayKpi("samples",w.samplesSent,TestTube,dayFigures.samples)];
   const givenRows:ChartRow[]=reportDay===todayDay&&given.value!==undefined?[[h.given,given.value]]:[];
   body=<>
    <DrawnHead icon={ChartColumn} title={<span id={id}>{w.reports}</span>} sub={<span suppressHydrationWarning>{[dept,dayLabel].filter(Boolean).join(" · ")}</span>}>
     {/* The drawing shows today only; the day chooser follows m10.nurseScreens.dayChooser (default off). */}
     {screenExtras.dayChooser&&dayPicker()}
     {/* The drawn "Shift nursing report": its seven figures, in the drawn order; the sheet names them in the language of the paper. */}
     <ShiftReportActions lang={lang} day={reportDay} place={dept||null}
      arrivals={l=>triageState?null:countRows(queueRows.map(q=>stateLabel(q.stage,l)))} dosesByDay={dosesByDay} rows={[
       {figure:"arrivals",value:dayFigures.arrivals.value??"—"},
       {figure:"triaged",value:dayFigures.triaged.value??"—"},
       {figure:"given",value:dayFigures.given.value??"—"},
       {figure:"doses",value:dayFigures.given.of??"—"},...dayFigures.notGivenRows,
       {figure:"vitals",value:vitalsState?"—":overdueRoundsCount??"— ("+h.noRoundTime+")"},
       {figure:"inpatients",value:vitalsState?"—":inpatients},
       {figure:"samples",value:dayFigures.samples.value??"—"},
      ]}/>
    </DrawnHead>
    <ul className="cx-kpis" aria-label={w.reports}>
     {reportKpis.map(x=><Kpi {...x} key={x.key}/>)}
    </ul>
    <KpiNote tiles={reportKpis} lang={lang} onRetry={readAgain}/>
    <MoreTabs idPrefix="nurse-rep" label={w.reports} active={reportTab} onChange={setReportTab} tabs={[{key:"triage",label:w.tabTriage,icon:Users},{key:"meds",label:w.tabMeds,icon:Pill},{key:"ward",label:w.tabWard,icon:BedDouble},{key:"orders",label:w.tabOrders,icon:ClipboardList}]}/>
    <div id="nurse-rep-panel" role="tabpanel" aria-labelledby={"nurse-rep-"+reportTab}>
     {reportTab==="triage"?<ChartGrid data-nurse-report-charts="triage">
       <ChartCard title={w.arrivalsByState}>{quiet(triageState)??<Ring rows={byState} label={w.arrivalsLabel} empty={h.nothingYet}/>}</ChartCard>
       <ChartCard title={w.priorityGiven}><PriorityGivenChart lang={lang}/></ChartCard>
       <ChartCard title={w.waitMinutes}>{quiet(triageState)??<Bars rows={waitRows.slice(0,8)} empty={h.nothingYet} format={minutesPlain}/>}</ChartCard>
       <ChartCard title={w.arrivalsByHour} sub={w.today}>{quiet(triageState)??<Cols rows={byHour} label={w.arrivalsByHour} empty={h.nothingYet}/>}</ChartCard>
      </ChartGrid>
     :reportTab==="meds"?<ChartGrid data-nurse-report-charts="meds">
       <ChartCard title={w.dosesToday}>{quiet(dosesState)??<Ring rows={[...givenRows,[h.overdue,lateDoses],[h.due,doses.length-lateDoses]]} label={w.dosesLabel} empty={h.nothingYet}/>}</ChartCard>
       {/* 3-nurse.html Reports > Medicines: "Doses by patient", from the same dose list */}
       <ChartCard title={w.dosesByPatient}>{quiet(dosesState)??<Bars rows={countRows(doses.map(d=>nameOnly(d.patientId)||"—"))} empty={h.nothingYet}/>}</ChartCard>
       {/* 3-nurse.html Reports > Medicines: "Doses by route", doses recorded on the chosen day (M09 day summary) */}
       <ChartCard title={dayText(lang).byRoute} sub={dayLabel}><DosesByRouteChart lang={lang} rows={dayFigures.byRoute} notGiven={dayFigures.notGiven} failed={unread}/></ChartCard>
       <ChartCard title={h.dosesTitle} sub={h.dosesSub}>{quiet(dosesState)??<Cols rows={dueRows} label={h.dosesTitle} empty={h.nothingYet}/>}</ChartCard>
       <ReportChart lang={lang} chart={{key:"given7",title:lang==="fr"?"Doses données, 7 derniers jours":"Doses given, last 7 days",days:true,
        rows:(dosesByDay??[]).filter(d=>d.given!==null).map(d=>[dayWord(d.day,lang,{day:"numeric",month:"short"}),d.given!] as [string,number]),
        unread:dosesByDay===null?t.loading:dosesByDay.some(d=>d.given===null)?(lang==="fr"?"Tous les jours n’ont pas pu être lus. Cela ne signifie pas qu’aucune dose n’a été donnée.":"Not every day could be read. This does not mean no dose was given."):undefined}}/>
      </ChartGrid>
     :reportTab==="ward"?<ChartGrid data-nurse-report-charts="ward">
       <ChartCard title={w.warningScore}>{quiet(inpatientsState)??<Bars rows={scoreRows} empty={h.nothingYet}/>}</ChartCard>
       <ChartCard title={w.checksTitle} sub={h.byBed}>{quiet(inpatientsState)??checksChart}</ChartCard>
       {/* 3-nurse.html Reports > Ward: "Fluids in, mL" for the chosen day (clinical-core fluid totals) */}
       <ChartCard title={fluidText(lang).title} sub={dayLabel}><FluidsInChart lang={lang} v={fluidDay} failed={unread}/></ChartCard>
       <ChartCard title={w.carePlans}><CarePlansChart again={again} lang={lang} label={w.carePlans} empty={h.nothingYet} failed={unread}/></ChartCard>
      </ChartGrid>
     :<ChartGrid data-nurse-report-charts="orders">
       <OrdersSamplesCharts again={again} lang={lang} titleOrders={h.ordersDue} titleSamples={h.kindSamples} empty={h.nothingYet} failed={unread}/>
       {/* 3-nurse.html Reports > Orders and samples: "Tasks" by state and "Handover notes" by state, from the lists already read */}
       <ChartCard title={w.tasksChart}>{quiet(stateFor(loaded.myTasks))??<Bars rows={countRows(rows<Task>("myTasks").map(x=>stateLabel(x.status,lang)))} empty={h.nothingYet}/>}</ChartCard>
       <ChartCard title={w.handoverNotes}>{quiet(stateFor(loaded.handovers))??<Ring rows={countRows(handovers.map(x=>stateLabel(x.status,lang)))} label={w.notesLabel} empty={h.nothingYet}/>}</ChartCard>
       
      </ChartGrid>}
    </div>
    <MoreCard icon={FileText} title={w.docsTitle} id="nurse-docs" data-nurse-documents=""><NurseDocuments lang={lang}/></MoreCard>
   </>;
  }
  return <section aria-labelledby={id} lang={lang} data-role-home data-nurse-home={charge?"charge":"ward"} data-nurse-page={page}><Dw3Page>{body}</Dw3Page></section>;
 }
 // <total-nurse-3> begin: the nurse's drawn form and pages. Vital signs > Record opens the drawn form in place; Doctor's orders and Samples
 // are the drawn pages with their real lists and actions (NurseDoctorOrders, NurseSamples). R07 and R57 keep the pages below.
 if(page==="vitals"&&recording)return <section lang={lang} data-role-home data-nurse-page="vitals-record"><>
  <NurseVitalsRecord key={recording.patientId+":"+recording.encounterId} patientId={recording.patientId} encounterId={recording.encounterId} where={recording.where} onClose={(m:string,readings?:string)=>{if(m){const stay=recording.encounterId;setVitalsToast(m);setRecorded(x=>({...x,[stay]:{at:Date.now(),readings:readings??""}}));}setRecording(null);home.refresh();window.scrollTo(0,0);}}/></></section>;
 // every nurse profile (R06, R07 charge nurse, R57) gets the real orders and samples pages; a session with no nurse profile keeps the honest empty pages below
 if(["R06","R07","R57"].includes(dashboardProfile(state.roleProfile)??"")&&(page==="orders"||page==="samples"))return <section lang={lang} data-role-home data-nurse-page={page}><>
  {page==="orders"?<NurseDoctorOrders/>:<NurseSamples/>}</></section>;
 // <total-nurse-3> end
 if(page==="vitals"||page==="orders"||page==="samples"){
  const id="nurse-"+page+"-title";
  const body=page==="vitals"?<>
   {viewHead(HeartPulse,h.vitalsTitle,h.vitalsSub,id)}
   <section className="cx-card" aria-labelledby={id} data-nurse-vitals>
    {!inpatientsState&&vitalsRows.length>0&&<div className="cx-row end"><PrintRowsButton lang={lang} disabled={!vitalsShown.length} make={()=>({title:h.vitalsTitle,filters:[wardName,vitalsChip!=="all"&&vitalsChips.find(c=>c.id===vitalsChip)?.label,searchedFor(vitalsQuery,lang)],cols:[t.patient,h.where,h.dueCol,h.state],
     rows:vitalsShown.map(({r,late,done})=>[{text:nameOnly(r.patientId),strong:true,note:patientRef(r.patientId)||null},[wardName,t.bed+" "+r.bed].filter(Boolean).join(" · "),clock(r.nextRoundDueAt??null),
      done?{text:h.done,note:[showTime(done.at,{part:"time"}),done.readings].filter(Boolean).join(" · ")||null}:late?{text:h.overdue,tone:"urgent" as const}:r.nextRoundDueAt?h.dueNow:h.vitalsNoTime])})}/></div>}
    {inpatientsState?<div><StateMessage {...inpatientsState} action={canRetry(inpatientsState)?retry:undefined}/></div>
    :!vitalsRows.length?<p className="g" role="status">{home.wards.length?h.vitalsNone:t.noWards}</p>
    :<><ListTools lang={lang} query={vitalsQuery} onQuery={setVitalsQuery} shown={vitalsShown.length} total={vitalsRows.length} chips={vitalsChips} chip={vitalsChip} onChip={setVitalsChip} label={h.vitalsTitle}/>
     <Paged rows={vitalsShown} view={vitalsChip+"|"+vitalsQuery} lang={lang}>{part=><table className={listClass} aria-labelledby={id}>
      <thead><tr><th scope="col"><WordIcon words={t.patient}/>{t.patient}</th><th scope="col"><WordIcon words={h.where}/>{h.where}</th><th scope="col"><WordIcon words={h.dueCol}/>{h.dueCol}</th><th scope="col"><WordIcon words={h.state}/>{h.state}</th><th scope="col"><WordIcon words={h.action}/>{h.action}</th></tr></thead>
      <tbody>{part.map(({r,late,done})=><tr key={r.bedId}>
       <td data-label={t.patient}>{who(r.patientId)}</td>
       <td data-label={h.where}><BedMark/>{[wardName,t.bed+" "+r.bed].filter(Boolean).join(" · ")}</td>
       <td data-label={h.dueCol}><span>{clock(r.nextRoundDueAt??null)}</span></td>
       <td data-label={h.state}>{done?<><span className="pill ok">{h.done}</span><small>{[showTime(done.at,{part:"time"}),done.readings].filter(Boolean).join(" · ")}</small></>:<span className={late?"pill urg":"pill warn"}>{late?h.overdue:r.nextRoundDueAt?h.dueNow:h.vitalsNoTime}</span>}</td>
       {/* <total-nurse-3> begin: the drawn Record opens the drawn form on this page (a stay is needed to record against). */}
       <td data-label={h.action} data-action>{r.encounterId?<button type="button" className={done?"button-secondary":"button-primary"} data-nurse-vitals-open="" onClick={()=>{setRecording({patientId:r.patientId,encounterId:r.encounterId as string,where:[wardName,t.bed+" "+r.bed].filter(Boolean).join(" · ")});window.scrollTo(0,0);}}><Check aria-hidden="true"/><span>{done?h.recordAgain:h.record}</span></button>
        :<Go screen={SCREENS.capture} patientId={r.patientId} encounterId={r.encounterId} className="button-primary" showArrow={false}><Check aria-hidden="true"/><span>{h.record}</span></Go>}</td>
       {/* <total-nurse-3> end */}
      </tr>)}</tbody></table>}</Paged></>}
    <p className="g">{h.vitalsOutpatients}</p>
   </section>
   <section className="cx-card" aria-labelledby="nurse-worse-title" data-nurse-worse>
    <h2 id="nurse-worse-title">{h.worseTitle}</h2>
    {stateFor(loaded.observations)?<div><StateMessage {...stateFor(loaded.observations)!}/></div>
    :!worsePatients.length?<p className="g" role="status">{h.worseNone}</p>
    :<><ListTools lang={lang} query={worseQuery} onQuery={setWorseQuery} shown={worseShown.length} total={worsePatients.length} label={h.worseTitle}/>
     <table className={listClass} aria-labelledby="nurse-worse-title">
     <thead><tr><th scope="col"><WordIcon words={t.patient}/>{t.patient}</th><th scope="col"><WordIcon words={h.whatCol}/>{h.whatCol}</th><th scope="col"><WordIcon words={h.state}/>{h.state}</th><th scope="col"><WordIcon words={h.action}/>{h.action}</th></tr></thead>
     <tbody>{worseShown.map(p=>{const acknowledged=worseAlerts.filter(x=>x.patientId===p).every(x=>x.acknowledged),told=toldOf(p);return <tr key={p}>
      <td data-label={t.patient}>{who(p)}</td>
      <td data-label={h.whatCol}>{reasonOf(p)}</td>
      <td data-label={h.state}>{told?<><span className="pill ok">{h.done}</span><small>{[h.toldAt.replace("{t}",clock(told.at)),told.who].filter(Boolean).join(" · ")}</small></>
       :acknowledged?<span className="pill ok">{h.acknowledged}</span>:<span className={told===null?"pill urg":"pill warn"}>{told===null?h.notTold:h.notAcknowledged}</span>}</td>
      <td data-label={h.action} data-action>{told?"—":<NurseTellDoctor patientId={p}/>}</td>
     </tr>;})}</tbody></table></>}
   </section>
   <ChartGrid data-nurse-vitals-charts="">
    <ChartCard title={h.readingsTitle} sub={h.readingsSub}><Ring label={h.patientsLabel} empty={h.nothingYet} rows={[[h.stillDue,vitalsRows.filter(x=>!x.done&&x.r.nextRoundDueAt).length],[h.recorded,vitalsRows.filter(x=>x.done).length]]}/></ChartCard>
    <ChartCard title={h.scoreTitle} sub={h.scoreSub}>{inpatientsState?<p className="g">{inpatientsState.message}</p>:<Bars rows={scoreRows} empty={h.nothingYet}/>}</ChartCard>
   </ChartGrid>
   {/* <total-nurse-3> begin: the drawing's toast after Save readings */}
   <SavedNotice notice={vitalsNotice} className={tri.toast} data={{"data-nurse-vitals-toast":""}}/>
   {/* <total-nurse-3> end */}
  </>:page==="orders"?<>
   {viewHead(ClipboardList,h.ordersTitle,h.ordersSub,id)}
   <section className="cx-card" aria-labelledby={id} data-nurse-orders>
    {emptyTable([t.patient,h.orderCol,h.orderedBy,h.state,h.action],h.ordersTitle,h.ordersNotYet)}
   </section>
   <section className="cx-card" aria-labelledby="nurse-ward-orders" data-nurse-ward-orders><h2 id="nurse-ward-orders">{h.wardOrders}</h2><p className="g">{h.notConnected}</p></section>
   <ChartGrid data-nurse-orders-charts=""><ChartCard title={h.ordersByDoctor}><p className="g">{h.notConnected}</p></ChartCard></ChartGrid>
  </>:<>
   {viewHead(TestTube,h.samplesPageTitle,h.samplesSub,id)}
   <section className="cx-card" aria-labelledby={id} data-nurse-samples-page>
    {emptyTable([t.patient,h.testsCol,h.tubeCol,h.state,h.action],h.samplesPageTitle,h.samplesNotYet)}
   </section>
   <div className="cx-row end">{notBuiltButton(h.printDispatch,Printer,"nurse-dispatch-why")}</div>
   <ChartGrid data-nurse-samples-charts="">
    <ChartCard title={h.samplesChart}><p className="g">{h.notConnected}</p></ChartCard>
    <ChartCard title={h.tubesNeeded}><p className="g">{h.notConnected}</p></ChartCard>
   </ChartGrid>
  </>;
  return <section aria-labelledby={id} lang={lang} data-role-home data-nurse-home={charge?"charge":"ward"} data-nurse-page={page}><Dw3Page>{body}</Dw3Page></section>;
 }

 // The drawing has no ward selector: the ward shown stands under the title and the other wards are chosen under "More".
 const wardItems:MoreItem[]=home.wards.length>1?home.wards.map(w=>({key:w.wardId,icon:w.wardId===home.ward?Check:Building2,label:t.ward+": "+wardTitle(w,lang)+(w.wardId===home.ward?" ✓":""),onClick:()=>home.choose(w.wardId)})):[];
 const inpatientsSub=wardName?h.inpatientsSub+" · "+wardName:h.inpatientsSub;
 const openRecord=(r:{patientId:string;encounterId:string|null})=>{if(!r.encounterId)return;handOffActivePatient({patient:r.patientId,encounter:r.encounterId,target:"M31-S04"});setRecordPatient({patientId:r.patientId,encounterId:r.encounterId});setPage("patientrecord");window.scrollTo(0,0);};
 // One press on a bed: the assignment form with ward, bed and shift filled in; the manager says who. Only for those who assign nurses.
 const assignPanel=charge&&currentWard&&<DetailPanel open={!!assignBed} onClose={()=>setAssignBed("")} closeLabel={lang==="fr"?"Fermer":"Close"} wide title={lang==="fr"?"Attribuer un infirmier":"Assign a nurse"}>
  {assignBed&&<NurseAssignmentsPanel key={currentWard.wardId+assignBed} wardId={currentWard.wardId} initialBed={assignBed} beds={boardRows.map(b=>({bedId:b.bedId,bed:b.bed}))} lang={lang} onChanged={()=>home.refresh()}/>}</DetailPanel>;
 const inpatientsList=<>
 {assignPanel}
 {taskFor&&<NurseNewTask key={taskFor} initialWard={home.ward??""} initialEncounter={taskFor} onClose={()=>setTaskFor("")} onSaved={m=>{setTaskFor("");setTaskSaid(m);home.refresh();}}/>}
 <p className="g" role="status" aria-live="polite" data-nurse-row-task-said="">{taskSaid}</p>
 <section className="cx-card" aria-labelledby="nurse-inpatients-list" data-nurse-inpatients>
  <h2 id="nurse-inpatients-list" className="visually-hidden">{h.inpatientsTitle}</h2>
  {!inpatientsState&&inRows.length>0&&<div className="cx-row end"><PrintRowsButton lang={lang} disabled={!inShown.length} make={()=>({title:h.inpatientsTitle,filters:[wardName,chipNow!=="all"&&inChips.find(c=>c.id===chipNow)?.label,searchedFor(inQuery,lang)],cols:[h.wardAndBed,t.patient,h.inFor,h.warningScore,h.doctorsOrders],
   rows:inShown.map(r=>[[wardName,t.bed+" "+r.bed].filter(Boolean).join(" · "),{text:nameOnly(r.patientId),strong:true,note:patientRef(r.patientId)||null},inFor(r)||null,
    typeof r.lastNews2==="number"?scoreTone(r.lastNews2)==="urg"?{text:r.lastNews2+" · "+h.actNow,tone:"critical" as const}:r.lastNews2:h.noReadings,ordersFor(r)?.join("; ")||null])})}/></div>}
  {inpatientsState?<div><StateMessage {...inpatientsState} action={canRetry(inpatientsState)?retry:undefined}/></div>
   :!inRows.length?<p className="g" role="status">{h.inpatientsEmpty}</p>
   :<><ListTools lang={lang} query={inQuery} onQuery={setInQuery} shown={inShown.length} total={inRows.length} chips={inChips} chip={chipNow} onChip={setInChip} label={h.inpatientsTitle}/>
    {!inShown.length?<p className="g" role="status">{h.inpatientsNone}</p>
    :<Paged rows={inShown} view={chipNow+"|"+inQuery+"|"+(home.ward??"")} lang={lang}>{part=><table className={listClass} aria-labelledby="nurse-inpatients-list">
     <thead><tr><th scope="col"><WordIcon words={h.wardAndBed}/>{h.wardAndBed}</th><th scope="col"><WordIcon words={t.patient}/>{t.patient}</th><th scope="col"><WordIcon words={h.inFor}/>{h.inFor}</th><th scope="col"><WordIcon words={h.warningScore}/>{h.warningScore}</th><th scope="col"><WordIcon words={h.doctorsOrders}/>{h.doctorsOrders}</th><th scope="col"><WordIcon words={h.action}/>{h.action}</th></tr></thead>
     <tbody>{part.map(r=><tr key={r.bedId} data-patient-row>
      <td data-label={h.wardAndBed}><b><BedMark/>{[wardName,t.bed+" "+r.bed].filter(Boolean).join(" · ")}</b></td>
      <td data-label={t.patient}>{r.encounterId?<button type="button" className={styles.nameOpen} title={h.recordBtn} onClick={()=>openRecord(r)}><b>{nameOnly(r.patientId)}</b><span className="visually-hidden"> · {h.recordBtn}</span></button>:<b>{nameOnly(r.patientId)}</b>}<small>{patientRef(r.patientId)}</small></td>
      <td data-label={h.inFor}>{(()=>{const v=inFor(r);return v===null?"…":v||<span className="g" title={h.noAdmissionReason}>—</span>;})()}</td>
      <td data-label={h.warningScore}>{typeof r.lastNews2==="number"?<span className={"pill "+scoreTone(r.lastNews2)}>{r.lastNews2}{scoreTone(r.lastNews2)==="urg"?" · "+h.actNow:""}</span>:<span className="g">{h.noReadings}</span>}</td>
      <td data-label={h.doctorsOrders}>{(()=>{const o=ordersFor(r);return o===null?"…":o.length?o.map((x,i)=><span key={i} className={styles.orderLine}>{x}</span>):<span className="g">—</span>;})()}</td>
      <td data-label={h.action} data-action><div className="cx-row">
       {/* Drawn Open: the nurse goes to the ward-round bedside of this patient. R07 and R57 have the patient panel on this page. */}
       {nurseR06?<PatientTaskLink screen="M04-S08" patient={r.patientId} encounter={r.encounterId} className="button-primary"><BedDouble aria-hidden="true"/><span>{h.openBtn}</span></PatientTaskLink>
        :<button type="button" className="button-primary" onClick={()=>selectPatient(r.patientId)}><BedDouble aria-hidden="true"/><span>{h.openBtn}</span></button>}
       {/* One press: the task form with this patient, their nurse and the time filled in. */}
       {r.encounterId&&<button type="button" className="button-secondary" onClick={()=>{setTaskSaid("");setTaskFor(r.encounterId as string);}} data-row-task=""><ClipboardList aria-hidden="true"/><span>{lang==="fr"?"Confier une tâche":"Give a task"}</span></button>}
       {charge&&<button type="button" className="button-secondary" aria-haspopup="dialog" onClick={()=>setAssignBed(r.bedId)} data-row-assign=""><Users aria-hidden="true"/><span>{lang==="fr"?"Attribuer un infirmier":"Assign a nurse"}</span></button>}
        {/* As drawn: Open and Admission. The patient's name opens the record; its own button only with m10.nurseScreens.rowExtras. */}
        {screenExtras.rowExtras&&r.encounterId&&<button type="button" className="button-secondary" onClick={()=>openRecord(r)}><FileText aria-hidden="true"/><span>{h.recordBtn}</span></button>}
       <Go screen="M04-S03" patientId={r.patientId} encounterId={r.encounterId} className="button-secondary" showArrow={false}><ClipboardCheck aria-hidden="true"/><span>{h.admissionBtn}</span></Go>
      </div></td>
     </tr>)}</tbody></table>}</Paged>}</>}
 </section></>;
 // Drawn top right, above the page head.
 const reportDeath=!inpatientsState&&<ReportDeathButton lang={lang} patients={inRows.map(r=>({id:r.patientId,label:[nameOnly(r.patientId),patientRef(r.patientId)].filter(Boolean).join(" · ")}))}/>;
 // Drawn after the list: the "Beds" card (the free ones), the "Care plans" card, then "Print handover sheet"; the charts follow.
 const inpatientsMore=<>
  {!inpatientsState&&hasRows(home.board)&&<section className="cx-card" aria-labelledby="nurse-free-beds" data-nurse-free-beds=""><h2 id="nurse-free-beds"><BedMark/>{ip.freeBeds}</h2><p>{freeBeds.length?ip.free.replace("{l}",freeBeds.join(" · ")):ip.noFree}</p></section>}
  {!inpatientsState&&<InpatientCarePlans lang={lang} stays={inRows.filter(r=>!!r.encounterId).map(r=>({patientId:r.patientId,encounterId:r.encounterId as string,where:[wardName,t.bed+" "+r.bed].filter(Boolean).join(" · ")}))} nameOf={id=>nameOnly(id)} refOf={id=>patientRef(id)} initials={initials}/>}
  <div className="cx-row end"><button type="button" className="button-secondary" disabled={!handovers.length} aria-haspopup="dialog" onClick={()=>printNurseList(lang==="fr"?"Fiche de transmission":"Handover sheet",[t.patient,h.handoverTitle,t.state],
   handovers.map(x=>[x.patientId?nameOnly(x.patientId):null,(x as {situation?:string}).situation,(x.submittedAt?showTime(x.submittedAt):"—")+" · "+stateLabel(x.status,lang)]),lang)} data-nurse-inpatients-print=""><Printer aria-hidden="true"/>{h.printHandoverSheet}</button></div>
 </>;
 const inpatientsCharts=<ChartGrid data-nurse-inpatients-charts="">
  <ChartCard title={h.warningScore}>{inpatientsState?<p className="g">{inpatientsState.message}</p>:<Bars rows={scoreRows} empty={h.nothingYet}/>}</ChartCard>
  <ChartCard title={h.checksTitle}>{inpatientsState?<p className="g">{inpatientsState.message}</p>:checksChart}</ChartCard>
 </ChartGrid>;
 // ---- NURSE TOTAL REPLACEMENT (3-nurse.html, 13 Dec 2026): begin ----
 // A nurse (R06) sees the drawn Inpatients page only. The ward census, figures, work tabs, side panels and task assignment below are the
 // charge nurse's and ward manager's (R07, R57: no drawing yet) and are not rendered for her.
 if(dashboardProfile(state.roleProfile)==="R06")return <section aria-labelledby="nurse-inpatients-title" lang={lang} data-role-home data-nurse-home={charge?"charge":"ward"} data-nurse-page="inpatients">
  <Dw3Page>
   {reportDeath}
   <DrawnHead icon={BedDouble} title={<span id="nurse-inpatients-title">{h.inpatientsTitle}</span>} sub={inpatientsSub}>
    <Link className={"button-primary "+headAction} href={screenRoute("M04-S08")} onClick={e=>workspaceNavigationIntent(e,screenRoute("M04-S08"))}><BedDouble aria-hidden="true"/><span>{h.wardRoundBtn}</span></Link>
    <PageMore always lang={lang} items={wardItems}/>
   </DrawnHead>
   {inpatientsList}
   {inpatientsMore}
   {inpatientsCharts}
  </Dw3Page>
 </section>;
 // ---- NURSE TOTAL REPLACEMENT: end ----
 return <section className={styles.home} aria-labelledby="nurse-inpatients-title" lang={lang} data-role-home data-nurse-home={charge?"charge":"ward"} data-nurse-page="inpatients">
  <Dw3Page>
   {reportDeath}
   <DrawnHead icon={BedDouble} title={<span id="nurse-inpatients-title">{h.inpatientsTitle}</span>} sub={inpatientsSub}>
    <Link className={"button-primary "+headAction} href={screenRoute("M04-S08")} onClick={e=>workspaceNavigationIntent(e,screenRoute("M04-S08"))}><BedDouble aria-hidden="true"/><span>{h.wardRoundBtn}</span></Link>
    <PageMore always lang={lang} items={wardItems}/>
   </DrawnHead>
   {inpatientsList}
   {inpatientsMore}
   {inpatientsCharts}
  </Dw3Page>
  <h2 className={styles.srOnly}>{h.wardLists}</h2>

  {/* Multi-Ward Census Overview Strip: click any ward to inspect its live bed board */}
  {home.wards.length>1&&censusTotals&&<section className={styles.censusSection} aria-labelledby="nurse-ward-census" data-ward-census>
   <div className={styles.censusHeader}>
    <h2 id="nurse-ward-census"><Building2 aria-hidden="true"/>{lang==="fr"?"Recensement des unités":"Ward census"}</h2>
    <p className={styles.censusSummary}>
     <span>{censusTotals.occupied}/{censusTotals.inService} {t.occupied.toLowerCase()} ({censusTotals.pct}%)</span>
     <span aria-hidden="true">·</span>
     <span>{censusTotals.free} {t.freeBeds.toLowerCase()}</span>
     {censusTotals.out>0&&<><span aria-hidden="true">·</span><span>{censusTotals.out} {t.oos.toLowerCase()}</span></>}
    </p>
   </div>
   <div className={styles.censusGrid} role="list" aria-label={lang==="fr"?"Occupation par unité":"Occupancy by ward"}>
    {home.wards.map(w=>{
     const info=resolveWardInfo(w,lang);
     const WIcon=info.Icon;
     const pct=w.bedsInService>0?Math.round((w.occupied/w.bedsInService)*100):0;
     const isActive=w.wardId===home.ward;
     const pressure=w.bedsInService>0&&w.free===0?"full":pct>=85?"high":"ok";
     // Clicking a ward opens that ward's page with every bed and its state (readable address from the ward code).
     return <Link key={w.wardId} href={wardPath(w.ward)??`${screenRoute(SCREENS.board)}?ward=${encodeURIComponent(w.wardId)}`} role="listitem" className={styles.censusCard} aria-current={isActive?"true":undefined} data-pressure={pressure}>
      <div className={styles.censusCardTop}>
       <span className={styles.censusWardIdent}>
        <span className={styles.censusIconBox} aria-hidden="true"><WIcon size={15}/></span>
        <span className={styles.censusWardCode}>{w.ward}</span>
        {info.wardNumber&&info.wardNumber.toUpperCase()!==w.ward.trim().toUpperCase()?<span className={styles.censusWardNum}>{info.wardNumber}</span>:null}
       </span>
       <span className={styles.censusPct} data-pressure={pressure}>{pct}%</span>
      </div>
      {w.name&&<span className={styles.censusWardName}>{w.name}</span>}
      {/* Floor and wing come only from ward setup; when not set up they are left out, never invented. */}
      {(info.floor||info.wing)&&<div className={styles.censusMeta}>
       {info.floor&&<span>{info.floor}</span>}
       {info.floor&&info.wing&&<span aria-hidden="true">·</span>}
       {info.wing&&<span>{info.wing}</span>}
      </div>}
      <Meter now={w.occupied} max={w.bedsInService} tone={pressure==="full"?"urgent":pressure==="high"?"warning":"info"}/>
      <div className={styles.censusMeta}>
       <span>{w.occupied}/{w.bedsInService} {t.occupied.toLowerCase()}</span>
       <span aria-hidden="true">·</span>
       <span>{w.free} {t.freeBeds.toLowerCase()}</span>
      </div>
     </Link>;
    })}
   </div>
  </section>}

  {wardTiles&&currentWard&&<section className={styles.strip} aria-labelledby="nurse-ward-figures" data-nurse-ward-figures>
   <h2 id="nurse-ward-figures">{t.wardFigures}</h2>
   <TileList label={t.wardFigures}>
    {wardTiles.map(f=><StatTile key={f.key} label={t[f.key]} icon={BedDouble} hint={currentWard.ward+(currentWard.name?" — "+currentWard.name:"")}
     value={f.of===undefined?f.value:t.ofBeds.replace("{n}",String(f.value)).replace("{t}",String(f.of))} meter={f.of!==undefined&&f.of>0?{now:f.value,max:f.of}:undefined} href={`${screenRoute(SCREENS.board)}?ward=${encodeURIComponent(currentWard.wardId)}`} linkLabel={t.open}/>)}
    {hasRows(home.board)&&<StatTile key="bedsAttention" label={lang==="fr"?"Lits à surveiller":"Beds needing attention"} icon={TriangleAlert}
     value={attentionBedsCount} tone={attentionBedsCount>0?"urgent":"good"} badge={attentionBedsCount>0?t.attention:t.clear}
     hint={currentWard.ward+(currentWard.name?" — "+currentWard.name:"")} href={`${screenRoute(SCREENS.board)}?ward=${encodeURIComponent(currentWard.wardId)}`} linkLabel={t.open}/>}
   </TileList>
  </section>}

  <DetailPanel open={patientOpen&&Boolean(chosenBed)} onClose={()=>setPatientOpen(false)} closeLabel={lang==="fr"?"Fermer":"Close"} wide
   title={chosenBed?<>{nameOf(chosenBed.patientId)} · <BedMark/>{t.bed+" "+chosenBed.bed}</>:(lang==="fr"?"Patient pris en charge":"Patient you are attending")}>
   <SelectedPatient panelRef={selectedPanelRef} beds={occupiedBedsWithStay} chosen={chosenBed} critical={critical}
   doses={doses} tasks={tasks} alerts={obs} nameOf={nameOf} t={t} lang={lang} onSelect={id=>selectPatient(id,false)} onOpenNews2={launchBedsideNews2}
   wardLabel={currentWard?wardTitle(currentWard,lang):""}/>
  </DetailPanel>

  {assignPanel}
  <DetailPanel open={news2Open} onClose={()=>setNews2Open(false)} closeLabel={lang==="fr"?"Fermer":"Close"} wide
   title={lang==="fr"?"Score NEWS2 au chevet":"Bedside NEWS2 score"}>
    <News2QuickCard key={[state.scopeKey,state.user,state.facility,occupiedBedsWithStay.some(b=>b.patientId+":"+b.encounterId===news2BedKey)?news2BedKey:""].join("|")}
     lang={lang}
     recordLabel={t.recordObs}
     occupiedBeds={occupiedBedsWithStay}
     nameOf={nameOf}
     selectedBedKey={news2BedKey}
     onSelectBedKey={setNews2BedKey}
     onSaved={home.refresh}
     t={t}
    />
  </DetailPanel>

  <div className={styles.board}>
   <div className={styles.queue} data-nurse-queue>
   {home.wards.length>0&&<div className={styles.wardPick}><label htmlFor="nurse-ward"><WordIcon words={t.ward}/>{t.ward}</label>
    <select id="nurse-ward" value={home.ward??""} onChange={e=>home.choose(e.target.value)}>
     {home.wards.map(w=><option key={w.wardId} value={w.wardId} data-ward-code={w.ward}>{wardTitle(w,lang)}</option>)}
    </select></div>}
   {chosenBed&&!tabParts.allLocked&&<div className={styles.scopeToggle} role="group" aria-label={lang==="fr"?"Listes affichées":"Lists shown for"}>
    <button type="button" className={styles.filterBtn} aria-pressed={listScope==="ward"} onClick={()=>setListScope("ward")}><Building2 aria-hidden="true"/>{lang==="fr"?"Tout le service":"Whole ward"}</button>
    <button type="button" className={styles.filterBtn} aria-pressed={listScope==="patient"} onClick={()=>setListScope("patient")}><BedDouble aria-hidden="true"/>{(lang==="fr"?"Ce patient":"This patient")+" · "+t.bed+" "+chosenBed.bed}</button>
   </div>}
   {tabParts.allLocked?<p className={styles.note} role="status" data-nurse-lists-locked><Lock aria-hidden="true"/>{t.listsLocked}</p>
   :<div className={styles.tabs} role="tablist" aria-label={t.lists}>{shownTabs.map((k,i)=>{
    const selected=k===active;
    const move=(idx:number)=>{const next=shownTabs[idx];if(!next)return;setTab(next);tabRefs.current[idx]?.focus();};
    return <button key={k} ref={el=>{tabRefs.current[i]=el;}} type="button" role="tab" id={`nurse-tab-${k}`} aria-selected={selected} aria-controls={`nurse-panel-${k}`} tabIndex={selected?0:-1} data-late={tabs[k].late||undefined} onClick={()=>setTab(k)} onKeyDown={e=>{
     if(e.key==="ArrowRight"){e.preventDefault();move((i+1)%shownTabs.length);}
     else if(e.key==="ArrowLeft"){e.preventDefault();move((i-1+shownTabs.length)%shownTabs.length);}
     else if(e.key==="Home"){e.preventDefault();move(0);}
     else if(e.key==="End"){e.preventDefault();move(shownTabs.length-1);}
    }}>{tabs[k].label}{tabs[k].count!==null&&<span> ({tabs[k].count})</span>}</button>;})}</div>}

   {/* TAB 1: VISUAL BED BOARD */}
   {tabParts.shown.includes("board")&&<div role="tabpanel" id="nurse-panel-board" aria-labelledby="nurse-tab-board" hidden={active!=="board"}>
   <Panel id="nurse-board" title={t.board} icon={BedDouble} span={8} action={<OpenAll screen={SCREENS.board} wardId={currentWard?.wardId} t={t}/>}
    description={currentWard?`${currentWard.ward}${currentWard.name?" — "+currentWard.name:""}: ${currentWard.occupied} ${t.occupied.toLowerCase()}, ${currentWard.free} ${t.freeBeds.toLowerCase()}`:undefined}>
    {hasRows(home.board)&&boardRows.length>0&&<div className={styles.boardToolbar}>
     <label className={styles.boardSearch}>
      <Search aria-hidden="true"/>
      <input type="search" aria-label={lang==="fr"?"Filtrer par lit ou patient":"Search bed or patient"} value={boardQuery} onChange={e=>setBoardQuery(e.target.value)} placeholder={lang==="fr"?"Rechercher lit ou patient…":"Search bed or patient…"} autoComplete="off"/>
     </label>
     <div className={styles.boardFilters} role="group" aria-label={lang==="fr"?"Filtrer les lits":"Filter ward beds"}>
      {([
       ["all",lang==="fr"?"Tous":"All",boardRows.length],
       ["occupied",t.occupied,boardRows.filter(r=>r.occupied).length],
       ["attention",lang==="fr"?"À surveiller":"Attention",attentionBedsCount],
       ["allergies",t.allergies,boardRows.filter(hasAllergy).length],
       ["free",t.free,boardRows.filter(r=>!r.occupied&&r.status==="IN_SERVICE").length],
      ] as const).map(([key,label,cnt])=><button key={key} type="button" className={styles.filterBtn} aria-pressed={boardFilter===key} onClick={()=>setBoardFilter(key)}>{label} ({cnt})</button>)}
     </div>
    </div>}
    {!hasRows(loaded.occupancy)?<StateMessage {...stateOf(loaded.occupancy?.phase,t)}/>
     :!home.wards.length?<StateMessage kind="empty" message={t.noWards}/>
     :!home.board||!hasRows(home.board)?<StateMessage {...stateOf(home.board?.phase,t)}/>
     :filteredBoardRows.length===0?<StateMessage kind="empty" message={lang==="fr"?"Aucun lit ne correspond à ce filtre.":"No beds match the active filter."}/>
     :<WorklistTable<BoardRow> clinical caption={t.boardCaption.replace("{w}",currentWard?.ward??"")} rows={filteredBoardRows} rowKey={r=>r.bedId}
       rowTone={r=>needsAttention(r)?"urgent":undefined} columns={boardColumns(t,lang,nameOf,launchBedsideNews2,chosenPatient,selectPatient,charge?setAssignBed:undefined)}/>}
    {notRead.length>0&&hasRows(home.board)&&<p className={styles.note} role="status"><Info aria-hidden="true"/>{t.notJoined.replace("{l}",notRead.join(", "))}</p>}
   </Panel>
   </div>}

   {/* TAB: MY PATIENTS (stored assignments only) */}
   {tabParts.shown.includes("mine")&&<div role="tabpanel" id="nurse-panel-mine" aria-labelledby="nurse-tab-mine" hidden={active!=="mine"}>
   <Panel id="nurse-mine" title={lang==="fr"?"Mes patients":"My patients"} icon={Users} span={8}
    description={lang==="fr"?"Patients des lits que le responsable de service vous a attribués pour ce poste, ceux dont une tâche vous est attribuée, dont la transmission vous est adressée, ou qui attendent à vos points de consultation.":"Patients in the beds your ward manager assigned to you this shift, and patients with a task assigned to you, a handover addressed to you, or waiting at your consultation points."}>
    {mineRead.phase!=="ready"?<StateMessage {...(mineRead.phase==="empty"?{kind:"empty" as const,message:lang==="fr"?"Aucun patient ne vous est attribué pour le moment.":"No patients are assigned to you right now."}:stateOf(mineRead.phase,t))}/>
     :<PatientWorkTable label={lang==="fr"?"Mes patients":"My patients"} data-nurse-my-patients="" t={t} lang={lang}>
      {minePatients.slice(0,rowLimit("mine")).map(p=><PatientWorkRow key={p.patientId} patientId={p.patientId} encounterId={p.encounterId} bed={p.bed}
       tags={[...p.reasons.map(r=>({key:r,label:r==="point"&&p.point?`${NEED_TEXT[lang].point}: ${lang==="fr"?p.point.pointNameFr||p.point.pointNameEn:p.point.pointNameEn}`:NEED_TEXT[lang][r],urgent:r==="task"&&p.overdue>0})),
        ...(p.overdue>0?[{key:"late",label:t.overdueN.replace("{n}",String(p.overdue)),urgent:true}]:[])]}
       onWard={place.has(p.patientId)} onAttend={selectPatient} nameOf={nameOf} t={t} lang={lang}/>)}
     </PatientWorkTable>}
    {mineUnread.length>0&&<p className={styles.note} role="status"><Info aria-hidden="true"/>{t.notJoined.replace("{l}",mineUnread.join(", "))}</p>}
    <section className={styles.mineTasks} aria-labelledby="nurse-mine-tasks" data-nurse-my-tasks><h3 id="nurse-mine-tasks"><ClipboardList aria-hidden="true"/>{t.myTasks}</h3><MyNursingTasks heading={false} limit={20} onChanged={home.refresh}/></section>
    {minePatients.length>PANEL_ROWS&&<div className={styles.panelFooterAction}><button type="button" className={styles.expandBtn} onClick={()=>togglePanelExpand("mine")}>{expandedPanels.mine?(lang==="fr"?"Afficher les 8 premiers":"Show top 8"):`${lang==="fr"?"Tout afficher":"Show all"} (${minePatients.length})`}</button></div>}
   </Panel>
   </div>}

   {/* TAB: PATIENTS NEEDING ATTENTION, filtered by need */}
   {tabParts.shown.includes("patients")&&<div role="tabpanel" id="nurse-panel-patients" aria-labelledby="nurse-tab-patients" hidden={active!=="patients"}>
   <Panel id="nurse-patients" title={lang==="fr"?"Patients à prendre en charge":"Patients needing attention"} icon={ListChecks} span={8}
    description={currentWard?(lang==="fr"?`Service ${wardTitle(currentWard,lang)}, triage, transmissions et mouvements du jour.`:`${wardTitle(currentWard,lang)} ward, triage, handovers and today's movements.`):undefined}>
    <div className={styles.boardFilters} role="group" aria-label={lang==="fr"?"Filtrer par besoin":"Filter by need"}>
     <button type="button" className={styles.filterBtn} aria-pressed={needFilter==="all"} onClick={()=>setNeedFilter("all")}>{NEED_TEXT[lang].all} ({needRows.length})</button>
     {NEEDS.map(n=><button key={n} type="button" className={styles.filterBtn} aria-pressed={needFilter===n} data-need={n} disabled={needTally[n]===0&&needFilter!==n} onClick={()=>setNeedFilter(n)}>{NEED_TEXT[lang][n]} ({needTally[n]})</button>)}
    </div>
    {!hasRows(loaded.occupancy)&&!needRows.length?<StateMessage {...stateOf(loaded.occupancy?.phase,t)}/>
     :shownNeedRows.length===0?<StateMessage kind="empty" message={lang==="fr"?"Aucun patient pour ce filtre.":"No patients for this filter."}/>
     :<PatientWorkTable label={lang==="fr"?"Patients à prendre en charge":"Patients needing attention"} data-nurse-attention-patients="" t={t} lang={lang}>
      {shownNeedRows.slice(0,rowLimit("patients")).map(r=><PatientWorkRow key={r.patientId} patientId={r.patientId} encounterId={r.encounterId??place.get(r.patientId)?.encounterId??null} bed={r.bed}
       tags={r.needs.map(n=>({key:n,label:NEED_TEXT[lang][n]+(n==="doseOverdue"&&r.dosesOverdue>1?` (${r.dosesOverdue})`:n==="taskDue"&&r.tasksDue>1?` (${r.tasksDue})`:""),urgent:n==="doseOverdue"||n==="taskDue"||(n==="news2"&&r.critical)}))}
       triageCase={r.needs.includes("triage")?rows<TriageWaiting>("triageQueue").find(q=>q.patientId===r.patientId)?.caseId:undefined}
       onWard={place.has(r.patientId)} onAttend={selectPatient} nameOf={nameOf} t={t} lang={lang}/>)}
     </PatientWorkTable>}
    {notRead.length>0&&<p className={styles.note} role="status"><Info aria-hidden="true"/>{t.notJoined.replace("{l}",notRead.join(", "))}</p>}
    {shownNeedRows.length>PANEL_ROWS&&<div className={styles.panelFooterAction}><button type="button" className={styles.expandBtn} onClick={()=>togglePanelExpand("patients")}>{expandedPanels.patients?(lang==="fr"?"Afficher les 8 premiers":"Show top 8"):`${lang==="fr"?"Tout afficher":"Show all"} (${shownNeedRows.length})`}</button></div>}
   </Panel>
   </div>}

   {/* TAB 1B: NURSING & MULTIDISCIPLINARY WARD ROUNDS */}
   {tabParts.shown.includes("rounds")&&<div role="tabpanel" id="nurse-panel-rounds" aria-labelledby="nurse-tab-rounds" hidden={active!=="rounds"}>
   <Panel id="nurse-rounds" title={lang==="fr"?"Tournées infirmières et visites":"Nursing & ward rounds"} icon={ClipboardCheck} span={8} action={<OpenAll screen={SCREENS.board} wardId={currentWard?.wardId} t={t}/>}>
    {!home.ward||!currentWard?<StateMessage kind="empty" message={t.boardNone}/>
     :!home.board||!hasRows(home.board)?<StateMessage {...stateOf(home.board?.phase,t)}/>
     :<><WardRound lang={lang} role="nurse" wardId={home.ward} wardLabel={wardTitle(currentWard,lang)} nameOf={nameOf} initialPatient={chosenPatient}
       beds={boardRows.map(b=>({bedId:b.bedId,bed:b.bed,room:b.room,patientId:b.patientId,encounterId:b.encounterId,lastRoundAt:b.lastRoundAt,lastNews2:b.lastNews2,lastNews2At:b.lastNews2At,allergy:allergyOf(b,lang)}))}
       onRecorded={home.refresh}/>
      <WardRoundsPanel
       wardId={home.ward}
       wardLabel={wardTitle(currentWard,lang)}
       beds={boardRows}
       lang={lang}
       initialPatient={chosenPatient??undefined}
       onRoundRecorded={home.refresh}
      /></>}
   </Panel>
   </div>}

   {/* TAB 2: 24-HOUR MAR MEDICATION ROUND */}
   {tabParts.shown.includes("doses")&&<div role="tabpanel" id="nurse-panel-doses" aria-labelledby="nurse-tab-doses" hidden={active!=="doses"}>
   <Panel id="nurse-doses" title={lang==="fr"?"Tour des médicaments — MAR 24 h":"Medication Round — 24-Hour MAR"} icon={Pill} span={4} tone={hasRows(loaded.doses)&&doses.some(d=>d.overdue)?"urgent":undefined} action={<OpenAll screen={SCREENS.doses} t={t}/>}>
    {hasRows(loaded.doses)&&doses.length>0&&<div className={styles.marToolbar}>
     <div className={styles.marSlotBar} role="group" aria-label={lang==="fr"?"Tranches horaires 24 h":"24-hour shift windows"}>
      <button type="button" className={styles.filterBtn} aria-pressed={marSlotFilter==="all"} onClick={()=>setMarSlotFilter("all")}>{lang==="fr"?"Toutes 24 h":"All 24h"} ({doses.length})</button>
      {MAR_SLOTS.map(sl=><button key={sl.id} type="button" className={styles.filterBtn} aria-pressed={marSlotFilter===sl.id} data-current-shift={sl.id===activeShift||undefined} onClick={()=>setMarSlotFilter(sl.id)}>
       <Clock size={14} aria-hidden="true"/>{sl.label} ({marSlotCounts[sl.id]})
      </button>)}
     </div>
     <div className={styles.marControlsRow}>
      <label className={styles.boardSearch}>
       <Search aria-hidden="true"/>
       <input type="search" aria-label={lang==="fr"?"Rechercher patient, lit ou médicament":"Search patient, bed, or medication"} value={marQuery} onChange={e=>setMarQuery(e.target.value)} placeholder={lang==="fr"?"Patient, lit ou médicament…":"Patient, bed, or medication…"} autoComplete="off"/>
      </label>
      <button type="button" className={styles.filterBtn} aria-pressed={marOverdueOnly} onClick={()=>setMarOverdueOnly(v=>!v)}>
       {t.overdue} ({doses.filter(d=>d.overdue).length})
      </button>
      <div className={styles.boardViewToggle} role="group" aria-label={lang==="fr"?"Affichage MAR":"MAR layout"}>
       <button type="button" className={styles.viewBtn} aria-pressed={marLayout==="matrix"} onClick={()=>setMarLayout("matrix")}><LayoutGrid size={15} aria-hidden="true"/>{lang==="fr"?"Grille 24 h":"24h Grid"}</button>
       <button type="button" className={styles.viewBtn} aria-pressed={marLayout==="list"} onClick={()=>setMarLayout("list")}><List size={15} aria-hidden="true"/>{lang==="fr"?"Liste":"List"}</button>
      </div>
     </div>
    </div>}
    {!(hasRows(loaded.doses)&&doses.length)?<StateMessage {...stateOf(loaded.doses?.phase,t)}/>
     :filteredDoses.length===0?<StateMessage kind="empty" message={lang==="fr"?"Aucune dose prévue pour ce filtre.":"No scheduled doses match the active filter."}/>
     :marLayout==="matrix"?<div className={styles.marMatrixWrap}>
      <table className={styles.marMatrix}>
       <caption className={styles.srOnly}>{t.medCaption}</caption>
       <thead>
        <tr>
         <th scope="col"><WordIcon words={t.patient}/>{t.patient}</th>
         {MAR_SLOTS.map(sl=><th scope="col" key={sl.id} data-current-shift={sl.id===activeShift||undefined}>
          <span className={styles.marSlotTitle}>{sl[lang]}</span>
          <span className={styles.marSlotHours}>{sl.label}</span>
         </th>)}
        </tr>
       </thead>
       <tbody>
        {marPatientsGrouped.slice(0,rowLimit("doses")).map(group=>{
         const bedLabel=group.patientId?bedByPatient.get(group.patientId):undefined;
         const encId=group.patientId?encounterByPatient.get(group.patientId):undefined;
         return <tr key={group.patientId??"unknown"}>
          <th scope="row" className={styles.marPatientCell}>
           <div className={styles.marPatientStack}>
            <Ref id={group.patientId} nameOf={nameOf}/>
            {bedLabel&&<span className={styles.marPatientMeta}><BedMark/>{t.bed} {bedLabel}</span>}
            {group.patientId&&<Go screen={SCREENS.doses} patientId={group.patientId} encounterId={encId} className={styles.quickChip} showArrow={false}><Pill aria-hidden="true"/>{lang==="fr"?"MAR complet":"Full MAR"}</Go>}
           </div>
          </th>
          {MAR_SLOTS.map(sl=>{
           const cellDoses=group.doses.filter(d=>slotOfIso(d.scheduledAt)===sl.id);
           return <td key={sl.id} data-current-shift={sl.id===activeShift||undefined}>
            {cellDoses.length===0?<span className={styles.muted}>—</span>:cellDoses.map(d=><div key={d.doseId} className={styles.marDoseCard} data-overdue={d.overdue||undefined}>
             <div className={styles.marDoseTop}>
              <strong>{clock(d.scheduledAt)}</strong>
              <Badge tone={d.overdue?"urgent":"info"}>{d.overdue?t.overdue:t.due}</Badge>
             </div>
             <div className={styles.marDoseMed}>{d.medication||"—"}</div>
             <div className={styles.marDoseDue}>{dueText(d.scheduledAt,lang,new Date(),d.overdue)}</div>
             <div className={styles.marDoseLinks}>
              <Go screen="M09-S02" patientId={d.patientId} encounterId={encId} doseId={d.doseId} className={`${styles.quickChip} ${styles.quickChipPrimary}`} showArrow={false}>{lang==="fr"?"Administrer":"Check & Give"}</Go>
              <Go screen="M09-S04" patientId={d.patientId} encounterId={encId} doseId={d.doseId} className={styles.quickChip} showArrow={false}>{lang==="fr"?"Suspendre":"Hold"}</Go>
             </div>
            </div>)}
           </td>;
          })}
         </tr>;
        })}
       </tbody>
      </table>
     </div>
     :<WorklistTable<Dose> clinical caption={t.medCaption} rows={filteredDoses.slice(0,rowLimit("doses"))} rowKey={d=>d.doseId} rowTone={d=>d.overdue?"urgent":undefined}
      columns={[
       {key:"time",label:t.time,render:d=><span className={styles.cellStack}><strong>{clock(d.scheduledAt)}</strong><span className={styles.muted}>{dueText(d.scheduledAt,lang,new Date(),d.overdue)}</span></span>},
       {key:"patient",label:t.patient,render:d=><span className={styles.cellStack}><Ref id={d.patientId} nameOf={nameOf}/>{d.patientId&&bedByPatient.get(d.patientId)&&<span className={styles.muted}>· <BedMark/>{t.bed} {bedByPatient.get(d.patientId)}</span>}</span>},
       {key:"med",label:t.medication,render:d=>d.medication||"—"},
       {key:"status",label:t.status,render:d=><Badge tone={d.overdue?"urgent":"info"}>{d.overdue?t.overdue:t.due}</Badge>},
       {key:"go",label:t.open,render:d=>{
        const encId=d.patientId?encounterByPatient.get(d.patientId):undefined;
        return <div className={styles.quickRowActions}>
         <Go screen="M09-S02" patientId={d.patientId} encounterId={encId} doseId={d.doseId} className={`${styles.quickChip} ${styles.quickChipPrimary}`} showArrow={false}>{lang==="fr"?"Administrer":"Check & Give"}</Go>
         <Go screen="M09-S04" patientId={d.patientId} encounterId={encId} doseId={d.doseId} className={styles.quickChip} showArrow={false}>{lang==="fr"?"Suspendre":"Hold"}</Go>
         <Go screen={SCREENS.doses} patientId={d.patientId} encounterId={encId} className={styles.quickChip} showArrow={false}>MAR</Go>
        </div>;
       }},
      ]}/>}
    {((marLayout==="matrix"?marPatientsGrouped.length:filteredDoses.length)>PANEL_ROWS)&&<div className={styles.panelFooterAction}><button type="button" className={styles.expandBtn} onClick={()=>togglePanelExpand("doses")}>{expandedPanels.doses?(lang==="fr"?"Afficher les 8 premiers":"Show top 8"):`${lang==="fr"?"Tout afficher":"Show all"} (${marLayout==="matrix"?marPatientsGrouped.length:filteredDoses.length})`}</button></div>}
    <Shown read={loaded.doses} shown={Math.min(filteredDoses.length,rowLimit("doses"))} t={t}/>
   </Panel>
   </div>}

   {/* TAB 3: BEDSIDE VITALS & NEWS2 */}
   {tabParts.shown.includes("obs")&&<div role="tabpanel" id="nurse-panel-obs" aria-labelledby="nurse-tab-obs" hidden={active!=="obs"}>
   <Panel id="nurse-obs" title={t.obs} icon={HeartPulse} span={4} tone={obs.some(a=>a.kind==="CRITICAL")?"urgent":undefined} action={<OpenAll screen={SCREENS.observations} t={t}/>}>
    {obs.length>0&&<div className={styles.boardToolbar}><label className={styles.boardSearch}><Search aria-hidden="true"/><input type="search" aria-label={lang==="fr"?"Filtrer les alertes":"Filter alerts"} value={panelQuery} onChange={e=>setPanelQuery(e.target.value)} placeholder={lang==="fr"?"Rechercher patient ou sévérité…":"Filter patient or alert…"} autoComplete="off"/></label></div>}
    <WorklistTable<ObservationAlert> clinical caption={t.obsCaption} rows={filteredObs.slice(0,rowLimit("obs"))} rowKey={a=>a.alertId} rowTone={a=>a.kind==="CRITICAL"?"urgent":"warning"}
     state={hasRows(loaded.observations)&&filteredObs.length?undefined:hasRows(loaded.observations)?{kind:"empty",message:t.empty}:stateOf(loaded.observations?.phase,t)}
     columns={[
      {key:"kind",label:t.kind,render:a=><span className={styles.cellStack}><Badge tone={a.kind==="CRITICAL"?"critical":"warning"}>{a.kind==="CRITICAL"?t.critical:t.uninterpretable}</Badge>{a.direction&&<span>{a.direction==="HIGH"?t.high:t.low}</span>}</span>},
      {key:"patient",label:t.patient,render:a=><Ref id={a.patientId} nameOf={nameOf}/>},
      {key:"raised",label:t.raised,render:a=>clock(a.raisedAt)},
      {key:"ack",label:t.status,render:a=>a.acknowledged?t.ack:<strong>{t.notAck}</strong>},
      {key:"go",label:t.open,render:a=><Go screen={SCREENS.observations} patientId={a.patientId} encounterId={a.patientId?encounterByPatient.get(a.patientId):undefined} className="button-open" showArrow={false}><FolderOpen aria-hidden="true"/>{t.open}</Go>},
     ]}/>
    {filteredObs.length>PANEL_ROWS&&<div className={styles.panelFooterAction}><button type="button" className={styles.expandBtn} onClick={()=>togglePanelExpand("obs")}>{expandedPanels.obs?(lang==="fr"?"Afficher les 8 premiers":"Show top 8"):`${lang==="fr"?"Tout afficher":"Show all"} (${filteredObs.length})`}</button></div>}
    <div className={styles.panelFooterAction}><button type="button" className="button-secondary" aria-haspopup="dialog" onClick={()=>setNews2Open(true)}><HeartPulse aria-hidden="true"/>{lang==="fr"?"Saisir un score NEWS2":"Record a NEWS2 score"}</button></div>
   </Panel>
   </div>}

   {/* TAB 4: MY NURSING TASKS */}
   {tabParts.shown.includes("tasks")&&<div role="tabpanel" id="nurse-panel-tasks" aria-labelledby="nurse-tab-tasks" hidden={active!=="tasks"}>
   <Panel id="nurse-tasks" title={wardTasksLabel} icon={ClipboardList} span={4} tone={wardOnlyTasks.some(x=>x.overdue)?"urgent":undefined} action={<OpenAll screen={SCREENS.tasks} t={t}/>}>
    {tasks.length>0&&<div className={styles.boardToolbar}><label className={styles.boardSearch}><Search aria-hidden="true"/><input type="search" aria-label={lang==="fr"?"Filtrer les tâches":"Filter tasks"} value={panelQuery} onChange={e=>setPanelQuery(e.target.value)} placeholder={lang==="fr"?"Patient ou tâche…":"Filter patient or task…"} autoComplete="off"/></label></div>}
    <WorklistTable<Task> clinical caption={t.tasksCaption} rows={wardOnlyTasks.slice(0,rowLimit("tasks"))} rowKey={x=>x.taskId} rowTone={x=>x.overdue?"urgent":undefined}
     state={taskRead&&hasRows(taskRead)&&wardOnlyTasks.length?undefined:stateOf(taskRead?.phase,t)} columns={taskColumns(t,lang,SCREENS.recordTask,nameOf)}/>
    {wardOnlyTasks.length>PANEL_ROWS&&<div className={styles.panelFooterAction}><button type="button" className={styles.expandBtn} onClick={()=>togglePanelExpand("tasks")}>{expandedPanels.tasks?(lang==="fr"?"Afficher les 8 premiers":"Show top 8"):`${lang==="fr"?"Tout afficher":"Show all"} (${wardOnlyTasks.length})`}</button></div>}
    <Shown read={taskRead} shown={Math.min(wardOnlyTasks.length,rowLimit("tasks"))} t={t}/>
   </Panel>
   </div>}

   {/* TAB 5: TASKS TO VERIFY */}
   {tabParts.shown.includes("verify")&&<div role="tabpanel" id="nurse-panel-verify" aria-labelledby="nurse-tab-verify" hidden={active!=="verify"}>
   <Panel id="nurse-verify" title={t.verify} icon={ClipboardCheck} span={4} action={<OpenAll screen={SCREENS.verify} t={t}/>}>
    {verifyRows.length>0&&<div className={styles.boardToolbar}><label className={styles.boardSearch}><Search aria-hidden="true"/><input type="search" aria-label={lang==="fr"?"Filtrer les tâches à vérifier":"Filter verification tasks"} value={panelQuery} onChange={e=>setPanelQuery(e.target.value)} placeholder={lang==="fr"?"Patient ou tâche…":"Filter patient or task…"} autoComplete="off"/></label></div>}
    <WorklistTable<Task> clinical caption={t.verifyCaption} rows={filteredVerify.slice(0,rowLimit("verify"))} rowKey={x=>x.taskId}
     state={hasRows(loaded.verify)&&filteredVerify.length?undefined:stateOf(loaded.verify?.phase,t)} columns={taskColumns(t,lang,SCREENS.recordTask,nameOf)}/>
    {filteredVerify.length>PANEL_ROWS&&<div className={styles.panelFooterAction}><button type="button" className={styles.expandBtn} onClick={()=>togglePanelExpand("verify")}>{expandedPanels.verify?(lang==="fr"?"Afficher les 8 premiers":"Show top 8"):`${lang==="fr"?"Tout afficher":"Show all"} (${filteredVerify.length})`}</button></div>}
    <Shown read={loaded.verify} shown={Math.min(filteredVerify.length,rowLimit("verify"))} t={t}/>
   </Panel>
   </div>}
   </div>

   <div className={styles.side}>
   {sideParts.allLocked&&<p className={styles.note} role="status" data-nurse-panels-locked><Lock aria-hidden="true"/>{t.panelsLocked}</p>}

   {/* SIDE 1: NURSING HANDOVERS (SBAR INBOX + NEW SBAR LAUNCH) */}
   {side("handovers")&&<Panel id="nurse-handovers" title={t.handovers} icon={MessagesSquare} span={4} action={<OpenAll screen={SCREENS.handovers} t={t}/>}>
    {!(hasRows(loaded.handovers)&&filteredHandovers.length)?<StateMessage {...stateOf(loaded.handovers?.phase,t)}/>
     :<div className="list-rows-wrap"><table className="list-rows" aria-label={t.handoverCaption}>
      <thead><tr><th scope="col"><WordIcon words={t.patient}/>{t.patient}</th><th scope="col"><WordIcon words={t.received}/>{t.received}</th><th scope="col"><WordIcon words={t.outstanding}/>{t.outstanding}</th><th scope="col"><WordIcon words={lang==="fr"?"Actions":"Actions"}/>{lang==="fr"?"Actions":"Actions"}</th></tr></thead>
      <tbody>{filteredHandovers.slice(0,rowLimit("handovers")).map(h=>{
       const encId=h.encounterId??(h.patientId?encounterByPatient.get(h.patientId):undefined);
       const bedLabel=h.patientId?bedByPatient.get(h.patientId):undefined;
       return <tr key={h.handoverId}>
        <td data-primary="" data-label={t.patient}><span className={styles.cellStack}><Ref id={h.patientId} nameOf={nameOf}/>{bedLabel&&<span className={styles.muted}><BedMark/>{t.bed} {bedLabel}</span>}{h.situation&&<span className={styles.handoverSituation}>{h.situation}</span>}</span></td>
        <td data-time="" data-label={t.received}>{clock(h.submittedAt)}</td>
        <td data-label={t.outstanding}>{h.outstanding>0?<Badge tone="warning">{h.outstanding}</Badge>:<span className={styles.muted}>0</span>}</td>
        <td data-label={lang==="fr"?"Actions":"Actions"}><div className={styles.handoverActions}>
         <Go screen={SCREENS.handovers} patientId={h.patientId} encounterId={encId} handoverId={h.handoverId} className="button-open" showArrow={false}><FolderOpen aria-hidden="true"/>{t.acknowledge}</Go>
         {h.patientId&&<Go screen="M05-S01" patientId={h.patientId} encounterId={encId} className={styles.quickChip} showArrow={false}><FileText aria-hidden="true"/>{lang==="fr"?"Dossier":"Chart"}</Go>}
        </div></td>
       </tr>;
      })}</tbody></table></div>}
    <div className={styles.panelFooterAction}>
     <Go screen={SCREENS.handovers} wardId={currentWard?.wardId} className={styles.quickChip} showArrow={false}><Plus aria-hidden="true"/>{lang==="fr"?"Nouvelle transmission SBAR":"New SBAR handover"}</Go>
     {filteredHandovers.length>PANEL_ROWS&&<button type="button" className={styles.expandBtn} onClick={()=>togglePanelExpand("handovers")}>{expandedPanels.handovers?(lang==="fr"?"Afficher les 8 premiers":"Show top 8"):`${lang==="fr"?"Tout afficher":"Show all"} (${filteredHandovers.length})`}</button>}
    </div>
   </Panel>}

   {side("duty")&&<Panel id="nurse-duty" title={t.duty} icon={BellRing} span={4} tone={duty.length?"urgent":undefined} action={<OpenAll screen={SCREENS.duty} t={t}/>}>
    <WorklistTable<DutyAlert> clinical caption={t.dutyCaption} rows={filteredDuty.slice(0,rowLimit("duty"))} rowKey={a=>a.id} rowTone={a=>a.escalated?"urgent":"warning"}
     state={hasRows(loaded.duty)&&filteredDuty.length?undefined:hasRows(loaded.duty)?{kind:"empty",message:t.empty}:stateOf(loaded.duty?.phase,t)}
     columns={[
      {key:"title",label:t.alert,render:a=>a.title||"—"},
      {key:"sev",label:t.severity,render:a=>a.severity??"—"},
      {key:"state",label:t.status,render:a=><Badge tone={a.escalated?"urgent":"warning"}>{a.escalated?t.escalated:t.waiting}</Badge>},
      {key:"by",label:t.ackBy,render:a=>clock(a.ackDeadline)},
      {key:"go",label:t.open,render:()=><Go screen={SCREENS.duty} className="button-open" showArrow={false}><FolderOpen aria-hidden="true"/>{t.open}</Go>},
     ]}/>
    {filteredDuty.length>PANEL_ROWS&&<div className={styles.panelFooterAction}><button type="button" className={styles.expandBtn} onClick={()=>togglePanelExpand("duty")}>{expandedPanels.duty?(lang==="fr"?"Afficher les 8 premiers":"Show top 8"):`${lang==="fr"?"Tout afficher":"Show all"} (${filteredDuty.length})`}</button></div>}
   </Panel>}

   {side("adt")&&<Panel id="nurse-adt" title={t.adt} icon={ArrowLeftRight} span={4} action={<OpenAll screen={SCREENS.encounters} t={t}/>}>
    <Adt loaded={loaded} t={t} nameOf={nameOf}/>
   </Panel>}

   {charge&&side("staffing")&&<Panel id="nurse-staffing" title={t.staffing} icon={Users} span={4} action={<OpenAll screen={SCREENS.roster} t={t}/>}>
    <Staff staffing={home.staffing} t={t}/>
   </Panel>}

   {/* V1572: doses kept from the phone without the batch, expiry or place the hospital asks for. */}
   {charge&&<DosesToComplete lang={lang}/>}

   {/* V494: the ward manager assigns nurses to the beds of the chosen ward; the nurse then sees those patients under "My patients". */}
   {charge&&currentWard&&<Panel id="nurse-assignments" title={lang==="fr"?"Infirmiers du poste":"Nurses on this shift"} icon={Users} span={4}
    description={lang==="fr"?"Attribuez un infirmier à tout le service ou à un lit pour un poste.":"Assign a nurse to the whole ward or to one bed for a shift."}>
    <NurseAssignmentsPanel key={currentWard.wardId} wardId={currentWard.wardId} beds={boardRows.map(b=>({bedId:b.bedId,bed:b.bed}))} lang={lang}/>
   </Panel>}

   {/* The ward manager directs nursing tasks on the chosen ward (task-assignment component, V496). */}
   {charge&&currentWard&&<Panel id="nurse-task-assignment" title={lang==="fr"?"Attribuer des tâches":"Assign tasks"} icon={ClipboardList} span={8}>
    <TaskAssignment key={currentWard.wardId} initialWard={home.ward??""} heading={false}/>
   </Panel>}

   {charge&&side("capacity")&&<Panel id="nurse-capacity" title={t.capacity} icon={ListChecks} span={4} action={<OpenAll screen={SCREENS.capacity} t={t}/>}>
    <WorklistTable<Ward> clinical caption={t.capCaption} rows={rows<Ward>("census")} rowKey={w=>w.wardId??w.ward}
     rowTone={w=>w.bedsInService>0&&w.free===0?"warning":undefined}
     state={hasRows(loaded.census)&&rows<Ward>("census").length?undefined:stateOf(loaded.census?.phase,t)}
     columns={[
      {key:"ward",label:t.ward,render:w=><span className={styles.cellStack}><strong>{wardPath(w.ward)?<Link href={wardPath(w.ward)!}>{w.ward}</Link>:w.ward}</strong>{w.name&&<span className={styles.muted}>{w.name}</span>}</span>},
      {key:"in",label:t.inService,numeric:true,render:w=>w.bedsInService},
      {key:"occ",label:t.occupied,numeric:true,render:w=>w.occupied},
      {key:"free",label:t.freeBeds,numeric:true,render:w=>w.bedsInService>0&&w.free===0?<Badge tone="warning">{t.full}</Badge>:w.free},
      {key:"oos",label:t.oos,numeric:true,render:w=>w.bedsOutOfService},
      {key:"pct",label:t.occupancy,numeric:true,render:w=>w.occupancyPercent==null?"—":Math.round(w.occupancyPercent)+" %"},
     ]}/>
   </Panel>}
   </div>
  </div>
 </section>;
}

/**
 * One patient in "My patients" or "Patients": name, bed and why they are listed, then their work opened directly. A patient in a bed of the
 * chosen ward is attended to in place (their doses, tasks and vitals open above); every link hands the patient over in memory, never in the address.
 */
function PatientWorkRow({patientId,encounterId,bed,tags,triageCase,onWard,onAttend,nameOf,t,lang}:{patientId:string;encounterId:string|null;bed:string|null;
 tags:{key:string;label:string;urgent?:boolean}[];triageCase?:string;onWard:boolean;onAttend:(patientId:string)=>void;nameOf:(id:string|null|undefined)=>string;t:T;lang:Lang}){
 const fr=lang==="fr";
 return <tr data-patient-row>
  <td data-primary="" data-label={fr?"Patient":"Patient"}>{onWard?<button type="button" className={styles.bedPatient} data-patient-select onClick={()=>onAttend(patientId)}
     aria-label={(fr?"Prendre en charge ":"Attend to ")+nameOf(patientId)+(bed?(fr?", lit ":", bed ")+bed:"")}><Ref id={patientId} nameOf={nameOf}/></button>
     :<Ref id={patientId} nameOf={nameOf}/>}</td>
  <td data-label={t.bed}>{bed?<BedMark/>:null}{bed??"—"}</td>
  <td data-label={fr?"Motif":"Why listed"}><span className={styles.cellStack}>{tags.map(x=><Badge key={x.key} tone={x.urgent?"urgent":"info"}>{x.label}</Badge>)}</span></td>
  <td data-label={fr?"Actions":"Actions"}><div className={styles.handoverActions}>
   {onWard&&<button type="button" className="button-open" aria-haspopup="dialog" onClick={()=>onAttend(patientId)}><FolderOpen aria-hidden="true"/>{t.open}</button>}
   {triageCase&&<PatientTaskLink screen="M03-S03" patient={patientId} triageCase={triageCase} className={`${styles.quickChip} ${onWard?"":styles.quickChipPrimary}`}><ClipboardCheck aria-hidden="true"/>{fr?"Trier":"Triage"}</PatientTaskLink>}
   <Go screen={SCREENS.doses} patientId={patientId} encounterId={encounterId} className={styles.quickChip} showArrow={false}><Pill aria-hidden="true"/>MAR</Go>
   {encounterId&&<Go screen={SCREENS.capture} patientId={patientId} encounterId={encounterId} className={styles.quickChip} showArrow={false}><Activity aria-hidden="true"/>{fr?"Constantes":"Vitals"}</Go>}
   <Go screen={SCREENS.tasks} patientId={patientId} encounterId={encounterId} className={styles.quickChip} showArrow={false}><ClipboardList aria-hidden="true"/>{t.tasks}</Go>
   <Go screen="M05-S01" patientId={patientId} encounterId={encounterId} className={styles.quickChip} showArrow={false}><FileText aria-hidden="true"/>{fr?"Dossier":"Chart"}</Go>
  </div></td>
 </tr>;
}

/** Patients are always a list (owner rule): one row per patient, stacked as labelled rows on a phone. */
function PatientWorkTable({label,t,lang,children,...data}:{label:string;t:T;lang:Lang;children:ReactNode;[attr:`data-${string}`]:string}){
 const fr=lang==="fr";
 return <div className="list-rows-wrap"><table className="list-rows" aria-label={label} {...data}>
  <thead><tr><th scope="col"><WordIcon words={fr?"Patient":"Patient"}/>{fr?"Patient":"Patient"}</th><th scope="col"><WordIcon words={t.bed}/>{t.bed}</th><th scope="col"><WordIcon words={fr?"Motif":"Why listed"}/>{fr?"Motif":"Why listed"}</th><th scope="col"><WordIcon words={fr?"Actions":"Actions"}/>{fr?"Actions":"Actions"}</th></tr></thead>
  <tbody>{children}</tbody></table></div>;
}

/** The allergy line of the banner, from the board's own allergy read. A read that failed or was not made is "unverified", never "none". */
const allergyOf=(r:BoardRow,lang:Lang):AllergyState=>allergyStateOfRead(r.allergy?.phase,r.allergy as {state?:string;substances?:string[]}|null,lang);
type StayBed=BoardRow&{patientId:string;encounterId:string};
/**
 * The patient the nurse is attending to: chosen automatically (most urgent first) when the ward opens, switched with one tap.
 * Their due doses, tasks, alerts and the bedside actions are here; each action hands the patient over in memory, so the next screen opens on
 * them with no search. The banner keeps name, bed and allergy status in view; every write is still checked by its own service.
 */
function SelectedPatient({panelRef,beds,chosen,critical,doses,tasks,alerts,nameOf,t,lang,onSelect,onOpenNews2,wardLabel}:{panelRef:RefObject<HTMLElement|null>;beds:StayBed[];chosen:StayBed|null;critical:Set<string>;
 doses:Dose[];tasks:Task[];alerts:ObservationAlert[];nameOf:(id:string|null|undefined)=>string;t:T;lang:Lang;onSelect:(patientId:string)=>void;onOpenNews2:(patientId:string,encounterId:string|null)=>void;wardLabel:string}){
 const fr=lang==="fr";
 const now=Date.now();
 if(!chosen)return null;
 const pid=chosen.patientId,enc=chosen.encounterId;
 const myDoses=doses.filter(d=>d.patientId===pid);
 const myTasks=tasks.filter(x=>x.patientId===pid);
 const myAlerts=alerts.filter(a=>a.patientId===pid);
 const roundLate=Boolean(chosen.nextRoundDueAt&&Date.parse(chosen.nextRoundDueAt)<now);
 return <section ref={panelRef} className={styles.selPanel} aria-labelledby="nurse-selected-title" data-nurse-selected-patient data-patient={pid}>
  <div className={styles.selHead}>
   <h2 id="nurse-selected-title" tabIndex={-1}><BedDouble aria-hidden="true"/>{fr?"Patient pris en charge":"Patient you are attending"}</h2>
   {wardLabel&&<span className={styles.muted}>{wardLabel}</span>}
  </div>
  <PatientBanner name={nameOf(pid)} location={<><BedMark/>{`${t.bed} ${chosen.bed}${chosen.room?" · "+chosen.room:""}`}</>} allergy={allergyOf(chosen,lang)} lang={lang}/>
  <div className={styles.selActions} aria-label={fr?"Ouvrir pour ce patient":"Open for this patient"}>
   <Go screen={SCREENS.doses} patientId={pid} encounterId={enc} className={`${styles.quickChip} ${styles.quickChipPrimary}`} showArrow={false}><Pill aria-hidden="true"/>MAR</Go>
   <Go screen={SCREENS.capture} patientId={pid} encounterId={enc} className={styles.quickChip} showArrow={false}><Activity aria-hidden="true"/>{fr?"Constantes":"Vitals"}</Go>
   <button type="button" className={styles.quickChip} onClick={()=>onOpenNews2(pid,enc)}><HeartPulse aria-hidden="true"/>NEWS2</button>
   <Go screen={SCREENS.tasks} patientId={pid} encounterId={enc} className={styles.quickChip} showArrow={false}><ClipboardList aria-hidden="true"/>{t.tasks}</Go>
   <Go screen="M05-S02" patientId={pid} encounterId={enc} className={styles.quickChip} showArrow={false}><FileText aria-hidden="true"/>{fr?"Notes":"Notes"}</Go>
   <Go screen={SCREENS.handovers} patientId={pid} encounterId={enc} className={styles.quickChip} showArrow={false}><MessagesSquare aria-hidden="true"/>SBAR</Go>
   <Go screen="M05-S01" patientId={pid} encounterId={enc} className={styles.quickChip} showArrow={false}><FileText aria-hidden="true"/>{fr?"Dossier":"Chart"}</Go>
  </div>
  <div className={styles.selGrid}>
   <div className={styles.selSection} data-late={myDoses.some(d=>d.overdue)||undefined}>
    <h3><Pill aria-hidden="true"/>{t.doses} ({myDoses.length})</h3>
    {myDoses.length===0?<p className={styles.muted}>{fr?"Aucune dose prévue dans la liste chargée.":"No doses due in the loaded list."}</p>
     :<ul className={styles.selList}>{myDoses.slice(0,4).map(d=><li key={d.doseId}>
      <span className={styles.cellStack}><strong>{clock(d.scheduledAt)}</strong>{d.medication||"—"}{d.overdue&&<Badge tone="urgent">{t.overdue}</Badge>}</span>
      <Go screen="M09-S02" patientId={pid} encounterId={enc} doseId={d.doseId} className={`${styles.quickChip} ${styles.quickChipPrimary}`} showArrow={false}>{fr?"Administrer":"Check & Give"}</Go>
     </li>)}</ul>}
   </div>
   <div className={styles.selSection} data-late={myTasks.some(x=>x.overdue)||undefined}>
    <h3><ClipboardList aria-hidden="true"/>{t.tasks} ({myTasks.length})</h3>
    {myTasks.length===0?<p className={styles.muted}>{fr?"Aucune tâche ouverte dans la liste chargée.":"No open tasks in the loaded list."}</p>
     :<ul className={styles.selList}>{myTasks.slice(0,4).map(x=><li key={x.taskId}>
      <span className={styles.cellStack}><strong>{x.description||x.category||"—"}</strong>{dueText(x.dueAt,lang,new Date(),x.overdue)}{x.overdue&&<Badge tone="urgent">{t.overdue}</Badge>}</span>
      <Go screen={SCREENS.recordTask} patientId={pid} encounterId={x.encounterId??enc} taskId={x.taskId} className="button-open" showArrow={false}><FolderOpen aria-hidden="true"/>{t.open}</Go>
     </li>)}</ul>}
   </div>
   <div className={styles.selSection} data-late={myAlerts.some(a=>a.kind==="CRITICAL")||roundLate||undefined}>
    <h3><HeartPulse aria-hidden="true"/>{fr?"Constantes et tournée":"Vitals and round"}</h3>
    <ul className={styles.selList}>
     <li><span>{chosen.lastNews2!=null?`NEWS2 ${chosen.lastNews2}`:(fr?"Aucun NEWS2 enregistré":"No NEWS2 recorded")}</span></li>
     <li><span className={roundLate?styles.bedRoundLate:undefined}>{roundLate?(fr?"Tournée en retard":"Round overdue"):chosen.lastRoundAt?`${fr?"Visité":"Rounded"} ${clock(chosen.lastRoundAt)}`:(fr?"Aucune tournée":"No round yet")}</span></li>
     {myAlerts.slice(0,3).map(a=><li key={a.alertId}><span className={styles.cellStack}><Badge tone={a.kind==="CRITICAL"?"critical":"warning"}>{a.kind==="CRITICAL"?t.critical:t.uninterpretable}</Badge>{clock(a.raisedAt)}</span>
      <Go screen={SCREENS.observations} patientId={pid} encounterId={enc} className="button-open" showArrow={false}><FolderOpen aria-hidden="true"/>{t.open}</Go></li>)}
    </ul>
   </div>
  </div>
 </section>;
}

function renderAllergyBadge(r:BoardRow,t:T){
 const a=r.allergy;if(!a)return <span className={styles.muted}>—</span>;
 if(a.phase!=="ready")return <Badge tone="warning">{a.phase==="unread"||a.phase==="loading"?t.allergyUnread:t.allergyOff}</Badge>;
 const x=a as {state:string;substances:string[];high:boolean};
 if(x.state==="HAS_ALLERGIES")return <span className={styles.cellStack}><Badge tone="urgent">{x.high?t.allergyHigh:t.allergyHas}</Badge>{x.substances.join(", ")}</span>;
 return x.state==="NO_KNOWN_ALLERGIES"?<Badge tone="info">{t.allergyNka}</Badge>:<Badge tone="warning">{t.allergyNot}</Badge>;
}

function BedQuickActions({r,lang,onOpenNews2,onAssign}:{r:BoardRow;lang:Lang;/** Opens the nurse assignment of this bed; left out for those who do not assign. */onAssign?:(bedId:string)=>void;onOpenNews2:(patientId:string,encounterId:string|null)=>void}){
 if(!r.occupied||!r.patientId)return <span className={styles.muted}>—</span>;
 return <div className={styles.quickRowActions}>
  <Go screen="M05-S01" patientId={r.patientId} encounterId={r.encounterId} className={`${styles.quickChip} ${styles.quickChipPrimary}`} showArrow={false}><FileText aria-hidden="true"/>{lang==="fr"?"Dossier":"Chart"}</Go>
  {r.encounterId&&<button type="button" className={styles.quickChip} onClick={()=>onOpenNews2(r.patientId!,r.encounterId)}><HeartPulse aria-hidden="true"/>NEWS2</button>}
  <Go screen={SCREENS.capture} patientId={r.patientId} encounterId={r.encounterId} className={styles.quickChip} showArrow={false}><Activity aria-hidden="true"/>{lang==="fr"?"Constantes":"Vitals"}</Go>
  <Go screen={SCREENS.doses} patientId={r.patientId} encounterId={r.encounterId} className={styles.quickChip} showArrow={false}><Pill aria-hidden="true"/>MAR</Go>
  <Go screen={SCREENS.handovers} patientId={r.patientId} encounterId={r.encounterId} className={styles.quickChip} showArrow={false}><MessagesSquare aria-hidden="true"/>SBAR</Go>
  {onAssign&&<button type="button" className={styles.quickChip} aria-haspopup="dialog" onClick={()=>onAssign(r.bedId)}><Users aria-hidden="true"/>{lang==="fr"?"Infirmier":"Nurse"}</button>}
 </div>;
}

/** The patient's name on a bed: selects that patient on this page (their doses, tasks, vitals and notes open below), never a search. */
function PatientSelect({r,chosen,onSelect,nameOf,lang}:{r:BoardRow;chosen:string|null;onSelect:(patientId:string)=>void;nameOf:(id:string|null|undefined)=>string;lang:Lang}){
 if(!r.patientId)return <span className={styles.muted}>—</span>;
 const pid=r.patientId,selected=pid===chosen;
 // Without a stay there is no work to open: the name is shown, not offered as a choice.
 if(!r.encounterId)return <span className={styles.bedPatient}><Ref id={pid} nameOf={nameOf}/></span>;
 return <button type="button" className={styles.bedPatient} aria-pressed={selected} data-patient-select
  aria-label={(lang==="fr"?"Prendre en charge ":"Attend to ")+nameOf(pid)+(lang==="fr"?", lit ":", bed ")+r.bed} onClick={()=>onSelect(pid)}><Ref id={pid} nameOf={nameOf}/></button>;
}

function boardColumns(t:T,lang:Lang,nameOf:(id:string|null|undefined)=>string,onOpenNews2:(patientId:string,encounterId:string|null)=>void,chosen:string|null,onSelect:(patientId:string)=>void,onAssign?:(bedId:string)=>void):Column<BoardRow>[]{
 const count=(n:number|null,late:number|null,unit:{late:string;open:string})=>n===null?<span className={styles.muted}>—</span>
  :late?<span className={styles.nowrap}><Badge tone="urgent">{unit.late.replace("{n}",String(late))}</Badge></span>:n?unit.open.replace("{n}",String(n)):<span className={styles.muted}>0</span>;
 return [
  {key:"bed",label:t.bed,render:r=><span className={styles.cellStack}><strong><BedMark/>{r.bed}</strong>{!r.occupied&&<Badge tone={r.status==="IN_SERVICE"?"good":"warning"}>{r.status==="IN_SERVICE"?t.free:t.outOfService}</Badge>}</span>},
  {key:"patient",label:t.patient,render:r=>r.occupied?<PatientSelect r={r} chosen={chosen} onSelect={onSelect} nameOf={nameOf} lang={lang}/>:<span className={styles.muted}>—</span>},
  {key:"since",label:t.since,render:r=>r.occupied?clock(r.assignedAt):"—"},
  {key:"allergy",label:t.allergies,render:r=>renderAllergyBadge(r,t)},
  {key:"tasks",label:t.tasks,render:r=>r.occupied?count(r.tasksOpen,r.tasksOverdue,{late:t.overdueN,open:t.noOverdue}):"—"},
  {key:"doses",label:t.doses,render:r=>r.occupied?count(r.dosesDue,r.dosesOverdue,{late:t.overdueN,open:t.dueN}):"—"},
  {key:"round",label:lang==="fr"?"Tournée":"Round",render:r=>{if(!r.occupied)return "—";const late=Boolean(r.nextRoundDueAt&&Date.parse(r.nextRoundDueAt)<Date.now());
   return <span className={styles.cellStack}><span className={late?styles.bedRoundLate:undefined}>{late?(lang==="fr"?"Tournée en retard":"Round overdue"):r.lastRoundAt?`${lang==="fr"?"Visité":"Rounded"} ${clock(r.lastRoundAt)}`:(lang==="fr"?"Aucune tournée":"No round yet")}</span>
    {/* No due time from the service: the ward has no round frequency set up. Say so; never compute one from a default. */}
    {!r.nextRoundDueAt&&<><span data-round-frequency="not-set-up">{lang==="fr"?"Fréquence des tournées non configurée":"Round frequency not set up"}</span></>}</span>;}},
  {key:"news2",label:"NEWS2",render:r=>r.occupied&&r.lastNews2!=null?(r.lastNews2>=5?<Badge tone="urgent">{String(r.lastNews2)}</Badge>:String(r.lastNews2)):<span className={styles.muted}>—</span>},
  {key:"alerts",label:t.alerts,render:r=>r.occupied?(r.alerts===null?<span className={styles.muted}>—</span>:r.alerts?<span className={styles.nowrap}><Badge tone="urgent">{t.alertN.replace("{n}",String(r.alerts))}</Badge></span>:<span className={styles.muted}>0</span>):"—"},
  {key:"actions",label:lang==="fr"?"Actions au chevet":"Bedside actions",render:r=><BedQuickActions r={r} lang={lang} onOpenNews2={onOpenNews2} onAssign={onAssign}/>},
  {key:"open",label:t.open,render:r=>r.occupied&&r.patientId&&r.encounterId?<button type="button" className="button-open" aria-haspopup="dialog" aria-label={t.open+": "+nameOf(r.patientId)+", "+t.bed+" "+r.bed} onClick={()=>onSelect(r.patientId!)}><FolderOpen aria-hidden="true"/>{t.open}</button>:<span className={styles.muted}>—</span>},
 ];
}
function taskColumns(t:T,lang:Lang,screen:string,nameOf:(id:string|null|undefined)=>string):Column<Task>[]{
 return [
  {key:"task",label:t.task,render:x=><span className={styles.cellStack}><strong>{x.description||x.category||"—"}</strong>{x.critical&&<Badge tone="urgent">{t.critFlag}</Badge>}</span>},
  {key:"patient",label:t.patient,render:x=><Ref id={x.patientId} nameOf={nameOf}/>},
  {key:"due",label:t.time,render:x=><span className={styles.cellStack}>{clock(x.dueAt)}<span className={styles.muted}>{dueText(x.dueAt,lang,new Date(),x.overdue)}</span></span>},
  {key:"priority",label:t.priority,render:x=>t["p_"+x.priority]??x.priority},
  {key:"go",label:t.open,render:x=><Go screen={screen} patientId={x.patientId} encounterId={x.encounterId} taskId={x.taskId} className="button-open" showArrow={false}><FolderOpen aria-hidden="true"/>{t.open}</Go>},
 ];
}
/** Works out the early warning score for a patient in a bed and can save the readings to the visit. The score helps the nurse; it orders nothing. */
function News2QuickCard({lang,recordLabel,occupiedBeds,nameOf,selectedBedKey,onSelectBedKey,onSaved,t}:{lang:Lang;recordLabel:string;occupiedBeds:(BoardRow&{patientId:string;encounterId:string})[];nameOf:(id:string|null|undefined)=>string;selectedBedKey:string;onSelectBedKey:(k:string)=>void;onSaved?:()=>void;t:T}){
 const [rr,setRr]=useState("");
 const [spo2,setSpo2]=useState("");
 const [sbp,setSbp]=useState("");
 const [hr,setHr]=useState("");
 const [temp,setTemp]=useState("");
 const [o2,setO2]=useState(false);
 const [spo2Scale2,setSpo2Scale2]=useState(false);
 const [avpu,setAvpu]=useState<""|"A"|"C"|"V"|"P"|"U">("");
 const staff=useCurrentStaff(),attempt=useRef<BedsideCapture|null>(null),writing=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
 const [review,setReview]=useState(false);
 const [saving,setSaving]=useState(false);
 const [saveMsg,setSaveMsg]=useState<{kind:"ok"|"err";text:string}|null>(null);
 const target=occupiedBeds.find(b=>`${b.patientId}:${b.encounterId}`===selectedBedKey)??null;
 const targetId=target?.patientId.toLowerCase()??"",applies=newsApplies(usePatientIdentities(targetId?[targetId]:[])[targetId]);
 const targetAllergy=target?.allergy?.phase==="ready"?(target.allergy as {state:string;substances:string[];high:boolean}):null;

 // Every measurement must be typed in. A blank field is never scored as normal.
 const reading=(v:string)=>v.trim()!==""&&Number.isFinite(Number(v))?Number(v):undefined;
 const complete=!!avpu&&[rr,spo2,sbp,hr,temp].every(v=>reading(v)!==undefined);
 const res=calculateNews2({
  respiratoryRate:reading(rr),
  spo2:reading(spo2),
  onSupplementalOxygen:o2,
  spo2Scale2,
  systolicBp:reading(sbp),
  heartRate:reading(hr),
  temperatureC:reading(temp),
  avpu:avpu||undefined,
 });
 const tone=res.band==="high"?"urgent":res.band==="medium"||res.band==="low-medium"?"warning":"good";
 const bandLabel=res.band==="high"?(lang==="fr"?"Risque élevé":"High risk"):res.band==="medium"?(lang==="fr"?"Risque moyen":"Medium risk"):res.band==="low-medium"?(lang==="fr"?"Alerte paramètre":"Single extreme"):(lang==="fr"?"Risque faible":"Low risk");

 const resetReadings=()=>{
  setRr("");setSpo2("");setSbp("");setHr("");setTemp("");setO2(false);setSpo2Scale2(false);setAvpu("");setSaveMsg(null);setReview(false);attempt.current=null;
 };

 /** Saves the complete set of readings to the patient's visit. The ids stay with the attempt, so a retry resumes it. When somebody else signed in
  * meanwhile nothing is sent, and the nurse is asked to look at the chart first. */
 const saveToObservations=async()=>{
  if(!target||!complete||review||writing.current)return;
  // The one rule of every vital-sign form (lib/triage-vitals.mjs): a value no living person can have is never sent.
  if(([["respRate",rr],["spo2",spo2],["systolic",sbp],["heartRate",hr],["temperature",temp]] as const).some(([key,value])=>impossible(key,value))){
   setSaveMsg({kind:"err",text:lang==="fr"?"Une de ces valeurs est impossible chez une personne vivante. Corrigez-la.":"No living person can have one of these values. Correct it."});return;}
  const base=`/api/clinical/longitudinal/${encodeURIComponent(target.patientId)}/${encodeURIComponent(target.encounterId)}`;
  const boundary=observationSessionBoundary();
  const current=()=>mounted.current&&observationSessionBoundary()===boundary;
  const checkChart=lang==="fr"?"Consultez les observations enregistrées avant de recommencer.":"Review the recorded observations before starting a new set.";
  const uncertain=lang==="fr"?"Réponse non confirmée. Reprenez l’envoi avec les mêmes références.":"Save could not be confirmed. Retry to resume the same submission.";
  writing.current=true;setSaving(true);setSaveMsg(null);
  try{
   // The same person after signing in again goes on with the same command ids.
   if(attempt.current&&attempt.current.boundary!==boundary&&await handsSince(attempt.current.boundary,boundary,staff)==="same"&&current())attempt.current.boundary=boundary;
   if(attempt.current&&attempt.current.boundary!==boundary){setReview(true);setSaveMsg({kind:"err",text:checkChart});return;}
   if(!attempt.current){
    const response=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error"});
    if(!current())return;
    const summary=response.ok?await response.json():null;
    if(!current())return;
    if(summary?.patientId!==target.patientId||summary?.encounterId!==target.encounterId||!Number.isSafeInteger(summary?.data?.revision)){
     setSaveMsg({kind:"err",text:lang==="fr"?"Impossible de vérifier la consultation choisie.":"Could not verify the selected encounter."});return;
    }
    const entries:VitalEntry[]=[
     ["RESPIRATORY_RATE",rr.trim(),"/min"],[o2?"SPO2_ON_OXYGEN":"SPO2_ROOM_AIR",spo2.trim(),"%"],
     ["BP_SYSTOLIC",sbp.trim(),"mmHg"],["HEART_RATE",hr.trim(),"/min"],["BODY_TEMPERATURE",temp.trim(),"°C"],
     ["CONSCIOUSNESS_AVPU",avpu,"{AVPU}"]
    ];
    const source=applies?`MANUAL_ENTRY:NEWS2=${res.total}${spo2Scale2?":SCALE2":""}`:"MANUAL_ENTRY";
    attempt.current=prepareBedsideCapture(entries,summary.data.revision,source,boundary);
   }
   const result=await sendBedsideCapture(attempt.current,command=>fetch(base+"/observation-commands",{
    method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
    headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify(command),
   }),current);
   if(!current())return;
   const held=heldWords(attempt.current?.held,lang);
   if(result==="held"){resetReadings();setSaveMsg({kind:"err",text:held});return;}
   if(result!=="complete"){
    const refused=typeof result==="number"&&[400,403,404,409,422].includes(result);
    setReview(refused);
    setSaveMsg({kind:"err",text:refused?checkChart:uncertain});return;
   }
   resetReadings();
   setSaveMsg({kind:held?"err":"ok",text:(lang==="fr"?"Constantes enregistrées et soumises à vérification.":"Vitals recorded and submitted for verification.")+(held?" "+held:"")});
   onSaved?.();
  }catch{
   if(current())setSaveMsg({kind:"err",text:uncertain});
  }finally{writing.current=false;if(mounted.current)setSaving(false);}
 };

 return <div className={styles.news2Card}>
  <div className={styles.news2Head}>
   <strong className={styles.news2Title}>{lang==="fr"?"Calculateur et saisie rapide NEWS2 au chevet":"Bedside NEWS2 Vitals & Early-Warning Score"}</strong>
   <div className={styles.news2Badges}>
    <Badge tone={complete&&applies?tone:"info"}>{!applies?NEWS_NOT_FOR[lang]:complete?`NEWS2: ${res.total} · ${bandLabel}`:(lang==="fr"?"NEWS2 : saisie incomplète":"NEWS2: enter all readings")}</Badge>
    {target&&<Go screen="M05-S01" patientId={target.patientId} encounterId={target.encounterId} className={styles.quickChip} showArrow={false}><FileText aria-hidden="true"/>{lang==="fr"?"Dossier":"Chart"}</Go>}
    <Go screen={SCREENS.capture} patientId={target?.patientId} encounterId={target?.encounterId}>{recordLabel}</Go>
   </div>
  </div>
  <div className={styles.news2TargetRow}>
   <label className={styles.news2TargetLabel}>
    <span>{lang==="fr"?"Patient / Lit (pour enregistrement)":"Ward patient / bed (to record)"}</span>
    <select className={styles.news2Select} value={selectedBedKey} disabled={saving} onChange={e=>onSelectBedKey(e.target.value)}>
     <option value="">{occupiedBeds.length?(lang==="fr"?"Choisir un patient hospitalisé…":"Select occupied bed…"):(lang==="fr"?"Aucun lit occupé chargé":"No occupied beds loaded")}</option>
     {occupiedBeds.map(b=><option key={`${b.patientId}:${b.encounterId}`} value={`${b.patientId}:${b.encounterId}`}>{b.bed} · {nameOf(b.patientId)} ({patientRef(b.patientId)})</option>)}
    </select>
   </label>
   <button type="button" className={styles.quickChip} disabled={saving} onClick={resetReadings}><RotateCcw aria-hidden="true"/>{lang==="fr"?"Effacer":"Reset"}</button>
   <button type="button" className="button" disabled={!target||saving||review||!complete} onClick={()=>void saveToObservations()}>{saving?(lang==="fr"?"Enregistrement…":"Saving…"):(lang==="fr"?"Enregistrer les constantes":"Save NEWS2 to Chart")}</button>
  </div>
  {targetAllergy?.state==="HAS_ALLERGIES"&&<p className={styles.news2Allergy} role="status">
   <ShieldAlert size={16} aria-hidden="true"/>
   <span>{targetAllergy.high?t.allergyHigh:t.allergyHas}: {targetAllergy.substances.slice(0,4).join(", ")}</span>
  </p>}
  <fieldset className={styles.news2Grid} disabled={!target||saving||!!attempt.current}>
   <label className={styles.news2Field}><span><WordIcon words={lang==="fr"?"FR /min":"RR /min"}/>{lang==="fr"?"FR /min":"RR /min"}</span><input type="number" inputMode="decimal" value={rr} onChange={e=>setRr(e.target.value)} placeholder="12–20"/></label>
   <label className={styles.news2Field}><span><WordIcon words="SpO₂ %"/>SpO₂ %</span><input type="number" inputMode="decimal" value={spo2} onChange={e=>setSpo2(e.target.value)} placeholder={spo2Scale2?"88–92":"96–100"}/></label>
   <label className={styles.news2Field}><span><WordIcon words={lang==="fr"?"PAS mmHg":"SBP mmHg"}/>{lang==="fr"?"PAS mmHg":"SBP mmHg"}</span><input type="number" inputMode="decimal" value={sbp} onChange={e=>setSbp(e.target.value)} placeholder="115"/></label>
   <label className={styles.news2Field}><span><WordIcon words={lang==="fr"?"FC bpm":"HR bpm"}/>{lang==="fr"?"FC bpm":"HR bpm"}</span><input type="number" inputMode="decimal" value={hr} onChange={e=>setHr(e.target.value)} placeholder="72"/></label>
   <label className={styles.news2Field}><span><WordIcon words={lang==="fr"?"Temp °C":"Temp °C"}/>{lang==="fr"?"Temp °C":"Temp °C"}</span><input type="number" step="0.1" inputMode="decimal" value={temp} onChange={e=>setTemp(e.target.value)} placeholder="36.8"/></label>
   <label className={styles.news2Field}><span><WordIcon words="AVPU"/>AVPU</span><select value={avpu} onChange={e=>setAvpu(e.target.value as typeof avpu)}><option value="">{lang==="fr"?"Choisir":"Select"}</option><option value="A">A</option><option value="C">C</option><option value="V">V</option><option value="P">P</option><option value="U">U</option></select></label>
  </fieldset>
  <fieldset className={styles.news2ChecksRow} disabled={!target||saving||!!attempt.current}>
   <label className={styles.news2Check}><input type="checkbox" checked={o2} onChange={e=>setO2(e.target.checked)}/><span>{lang==="fr"?"Sous oxygène supplémentaire (+2)":"On supplemental O₂ (+2)"}</span></label>
   <label className={styles.news2Check}><input type="checkbox" checked={spo2Scale2} onChange={e=>setSpo2Scale2(e.target.checked)}/><span>{lang==="fr"?"Échelle 2 SpO₂ (BPCO 88–92 %)":"SpO₂ Scale 2 (hypercapnic 88–92%)"}</span></label>
  </fieldset>
  {complete&&applies&&res.breakdown.some(b=>b.score>0)&&<div className={styles.news2Breakdown} aria-label={lang==="fr"?"Détail des points NEWS2":"NEWS2 score breakdown"}>
   {res.breakdown.filter(b=>b.score>0).map(b=><span key={b.parameter} data-high={b.score>=3||undefined}>{b.parameter}: {b.value} (+{b.score})</span>)}
  </div>}
  {complete&&res.total>=5&&<p role="alert" className={styles.news2Alert}>{res.total>=7?(lang==="fr"?"Alerte critique NEWS2 ≥ 7 : évaluation médicale d'urgence immédiate et surveillance continue requises.":"Critical NEWS2 ≥ 7: Immediate emergency clinical review & continuous monitoring required."):(lang==="fr"?"Alerte NEWS2 ≥ 5 : revue médicale urgente recommandée.":"Elevated NEWS2 ≥ 5: Urgent clinician review recommended.")}</p>}
  {saveMsg&&<p role="status" aria-live="polite" className={styles.news2Status} data-kind={saveMsg.kind}>{saveMsg.text}</p>}
  {complete&&<p className={styles.news2Hint}>{res.clinicalResponse[lang]}</p>}
 </div>;
}
function Adt({loaded,t,nameOf}:{loaded:Loaded;t:T;nameOf:(id:string|null|undefined)=>string}){
 const enc=loaded.encounters,thr=loaded.throughput;
 const day=adtToday(hasRows(enc)?enc!.rows as Encounter[]:[],undefined,facilityZone());
 const list=[...day.admitted,...day.dischargePlanned,...day.discharged,...day.expected];
 const seen=new Set<string>(),rows=list.filter(e=>!seen.has(e.encounterId)&&!!seen.add(e.encounterId));
 const total=(hasRows(thr)?thr!.rows![0]:null) as Throughput|null;
 return <>
  <h3 className={styles.subhead}>{t.last24}</h3>
  {total?<dl className={styles.figures}>
   <div><dt>{t.admissions}</dt><dd>{total.admissions??"—"}</dd></div>
   <div><dt>{t.discharges}</dt><dd>{total.discharged??"—"}</dd></div>
   <div><dt>{t.transfersOut}</dt><dd>{total.transfersOut??"—"}</dd></div>
   <div><dt>{t.sentElsewhere}</dt><dd>{total.sentElsewhere??"—"}</dd></div>
  </dl>:<StateMessage {...stateOf(thr?.phase,t)}/>}
  <WorklistTable<Encounter> clinical caption={t.adtCaption} rows={rows.slice(0,PANEL_ROWS)} rowKey={e=>e.encounterId}
   state={hasRows(enc)&&rows.length?undefined:hasRows(enc)?{kind:"empty",message:t.empty}:stateOf(enc?.phase,t)}
   columns={[
    {key:"stage",label:t.stage,render:e=><Badge tone={e.stage==="DISCHARGE_PLANNED"?"warning":"info"}>{t["stage_"+e.stage]??e.stage}</Badge>},
    {key:"patient",label:t.patient,render:e=><Ref id={e.patientId} nameOf={nameOf}/>},
    {key:"started",label:t.started,render:e=>clock(e.stage==="DISCHARGED"?e.updatedAt:e.startedAt)},
    {key:"go",label:t.open,render:e=><Go screen={e.stage==="DISCHARGE_PLANNED"?"M04-S06":SCREENS.encounters} patientId={e.patientId} encounterId={e.encounterId} className="button-open" showArrow={false}><FolderOpen aria-hidden="true"/>{t.open}</Go>},
   ]}/>
  {hasRows(enc)&&enc!.more&&<p className={styles.muted}>{t.firstPage}</p>}
 </>;
}
function Staff({staffing,t}:{staffing:Staffing;t:T}){
 if(staffing.phase!=="ready")return staffing.phase==="empty"?<StateMessage kind="empty" message={t.noRoster}/>:<StateMessage {...stateOf(staffing.phase,t)}/>;
 type Row=Shift&{department:string};
 const cols=(when:"ends"|"starts"):Column<Row>[]=>[
  {key:"staff",label:t.staff,render:s=><span className={styles.cellStack}><strong>{s.familyName??"—"}</strong>{s.staffNumber&&<span className={styles.muted}>{s.staffNumber}</span>}</span>},
  {key:"dept",label:t.dept,render:s=>s.department||"—"},
  {key:"shift",label:t.shift,render:s=><span className={styles.cellStack}>{s.template||"—"}{s.overtime&&<Badge tone="warning">{t.overtime}</Badge>}</span>},
  {key:when,label:when==="ends"?t.ends:t.starts,render:s=>clock(when==="ends"?s.endsAt:s.startsAt)},
 ];
 return <>
  <h3 className={styles.subhead}>{t.onNow} ({staffing.on!.length})</h3>
  <WorklistTable<Row> clinical caption={t.onNow} rows={staffing.on!} rowKey={s=>s.id} columns={cols("ends")} state={staffing.on!.length?undefined:{kind:"empty",message:t.empty}}/>
  <h3 className={styles.subhead}>{t.later} ({staffing.later!.length})</h3>
  <WorklistTable<Row> clinical caption={t.later} rows={staffing.later!} rowKey={s=>s.id} columns={cols("starts")} state={staffing.later!.length?undefined:{kind:"empty",message:t.empty}}/>
 </>;
}
