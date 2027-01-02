"use client";
/**
 * The chart of one opened visit: ward and bed, active allergies, the consultation steps and five tabs
 * (vitals, notes and diagnoses, medicines, laboratory and imaging, referrals and follow-up).
 *
 * Read-only over the existing same-origin routes. No reference range or clinical threshold lives here: a value is
 * flagged only when the clinical service itself marked it. A section that cannot be read says so and offers "Try again".
 */
import {identityAge} from "../../lib/consultation/queue-row-words.mjs";
import {badgeTone} from "../../lib/status-colours";
import {inChart} from "../../lib/patients/chart-of.mjs";
import {Fragment,useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useModuleOn} from "../../lib/app-shell/viewer-access";
import {
 AlertTriangle,BedDouble,CalendarPlus,CheckCircle2,Circle,ClipboardList,FilePlus2,FileText,FlaskConical,
 ArrowDownRight,ArrowRight,ArrowUpRight,Eye,Check,ClipboardCheck,Droplet,HeartPulse,History,ListChecks,ListOrdered,ArrowLeft,Lock,LogOut,MessageSquareText,Pill,Printer,Radiation,RefreshCw,ScanLine,Send,ShieldAlert,Stethoscope,TestTube2,
 type LucideIcon,PenLine,RotateCcw} from "lucide-react";
import {countForVisit,progressSummary,stepState,type CountedStep} from "../../lib/consultation/consultation-progress.mjs";
import {orderTests,testLabel,testNameMap,type OrderTest} from "../../lib/consultation/lab-test-names.mjs";
import {bff} from "../../lib/clinical-bff";
import {lastDoseGiven} from "../../lib/dose-administration/last-dose-given";
import {cachedGetJson} from "../../lib/request-cache.mjs";
import {readTwice,unanswered} from "../../lib/read-again.mjs";
import {allergyCall} from "../../lib/allergies/client";
import {activeAllergies,allergyGapWords,allergyWords,readAllergySummary} from "../../lib/allergies/allergy-reading.mjs";
import {stateLabel} from "../../lib/clinical/server-message";
import {serviceName} from "../../lib/scheduling/client";
import {interpretationText} from "../../lib/observations/source-reasons.mjs";
import {showDate,showTime} from "../../lib/facility-profile";
import {PatientTaskLink,patientTaskHref} from "../encounters/PatientTaskLink";
import {AdmitDrawer} from "../encounters/AdmitDrawer";
import {readVisit} from "../encounters/visit-commands";
import {wardKnowsAdmission} from "../dashboards/doctor/drawn/ward-handoffs";
import {FollowUpDrawer} from "../encounters/FollowUpDrawer";
import {DischargeDrawer} from "../encounters/DischargeDrawer";
import {AllergyDrawer} from "../allergies/AllergyDrawer";
import {ReferDrawer} from "../dashboards/doctor/pages/ReferralsPage";
import {useSidebarRoutes} from "../app-shell/ShellControls";
import {setAllergyContext} from "../allergies/allergy-context";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {TransfusionRequestDrawer} from "../dashboards/doctor/drawn/TransfusionRequestForm";
import {amountWords,frequencyWords} from "../../lib/consultation/prescription-paper.mjs";
import {routeWords} from "../../lib/medication/route-words.mjs";
import {activeProblems} from "../../lib/consultation/active-problems.mjs";
import {parseDiagnoses,type Diagnosis as PatientDiagnosis} from "../encounters/record-data";
import {Badge,StateMessage,TabList,TabPanel,type TabItem,type Tone} from "../dashboards/kit";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import VitalsTrendChart from "../observations/VitalsTrendChart";
import {ReportDisease} from "./ReportDisease";
import {ConsultationDrawers,type DrawerKind,type DrawerPatient,type DrawerRecord} from "./ConsultationDrawers";
import {ConsultationRecord} from "../encounters/ConsultationRecord";
import {PatientRecord} from "../encounters/PatientRecord";
import {DetailPanel} from "../ui/DetailPanel";
import {PatientDemographicsCard} from "../encounters/PatientDemographicsCard";
import {PatientSummaryCard} from "./PatientSummaryCard";
import {DoctorPharmacyQuestions} from "../pharmacy/DoctorPharmacyQuestions";
import type {TriageRead} from "../triage/QueueTriageRecord";
import {everyPage,readingsOfCodes} from "../../lib/clinical/vitals-line.mjs";
import {withTriageReadings} from "../../lib/consultation/triage-vitals.mjs";
import {triageRows} from "../../lib/consultation/triage-rows.mjs";
import {triageNews} from "../../lib/triage-news.mjs";
import {ConsultationOnePage,SafetyLines,type RequestLine,type VitalTile} from "./ConsultationOnePage";
import {useVisitNote} from "./use-visit-note";
import {NOT_RELEASED,labUnreleased} from "../../lib/dashboards/doctor.mjs";
import "./consultation-overview.css";

type Lang="en"|"fr";
type TabKey="overview"|"vitals"|"notes"|"meds"|"diagnostics"|"history"|"visits"|"followup";
type ReadStatus="loading"|"ready"|"denied"|"unavailable";
/** The consultation page (2-doctor.html): everything on one page, the same one step at a time, or the full record with its tabs. */
export type ConsultView="one"|"steps"|"record";
export type ConsultPage={
 /** The visit itself is not confirmed yet: the chart reads, out of sight. */
 opening?:boolean;
 view:ConsultView;setView:(v:ConsultView)=>void;
 /** The triage answers as rows, and the record they were read from (its measurements fill the vital signs until the visit has its own). */
 triage:ReactNode;triageRead:TriageRead|null;
 /** Pause and the clinical documents, when this doctor may use them for this visit. */
 pause?:ReactNode;documents?:ReactNode;
 noTests:{on:boolean;set:(on:boolean)=>void};
 /** Told what is chosen on the page and not sent, so that finishing can name it. */
 onUnsent:(names:string[])=>void;
};
/** The six vital signs the drawing shows, with their short names. */
const PAGE_VITALS=[["temp","Temp","Temp."],["bp","BP","PA"],["pulse","Pulse","Pouls"],["spo2","SpO₂","SpO₂"],["resp","Breaths","Resp."],["wt","Weight","Poids"]] as const;

type Obs={id:string;code:string;value:string;unit:string;measuredAt:string;status:string;interpretation?:string};
type NoteMeta={id:string;status:string;title:string;confidential:boolean};
type FullNote={id:string;status:string;author:string;title:string;body:string;confidential:boolean;sections?:Record<string,string>};
type Placement={ward:string|null;bed:string|null;assignedAt:string|null};
type AllergyItem={clinicalStatus:string|null;verificationStatus:string;criticality:string|null;substance:{display:string|null;text:string|null}};
type Diagnosis={diagnosisId:string;code:string;display:string;certainty?:string;role?:string;status:string};
type MedOrder={orderId:string;medication:string;doseLine:string;/** The row as read, so that the dose follows the page's language. */raw?:Record<string,unknown>;status:string;openStop:boolean;reviewRequired:boolean;priority?:string;updatedAt?:string;prescriberId?:string};
type DispenseRow={dispenseId:string;status:string;quantity:string;unit:string;handedOverAt:string|null;handedOverQuantity:string|null;handedOverUnit:string|null};
type LabOrder={/** The laboratory validated something it has not released yet. */unreleased?:boolean;indication?:string;priority?:string;orderId:string;encounter:string;requestedAt:string;status:string;tests:OrderTest[];specimenStatus:string|null};
type LabResult={resultId:string;testCode:string;analyteCode:string;value:string;unit:string;interpretation:string;status:string;/** The outside laboratory that gave this answer. */outside?:string};
type ImagingReq={question?:string;requestId:string;encounter:string;accessionNumber:string;procedureDisplay:string;modalityCode:string;lifecycleState:string};
type ImagingRes={id:string;requestId:string;accessionNumber:string;procedureDisplay:string;criticalFinding:boolean;verifiedAt:string|null;kind:string};
type ReferralRow={id:string;status:string;urgency:string;side:string;updatedAt:string|null};
type AppointmentRow={id:string;status:string;startsAt:string|null;resource:{resource_code:string;name_en:string;name_fr:string}};
type VisitRow={encounterId:string;stage:string;startedAt:string|null;updatedAt:string|null};

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;
const READ_TIMEOUT_MS=20000;

/** Same codes the capture form offers; the clinical service owns every unit and limit. */
const VITALS=[
 {key:"temp",codes:["BODY_TEMPERATURE"],en:"Temperature",fr:"Température"},
 {key:"pulse",codes:["HEART_RATE"],en:"Pulse",fr:"Pouls"},
 {key:"resp",codes:["RESPIRATORY_RATE"],en:"Respiratory rate",fr:"Fréquence respiratoire"},
 {key:"bp",codes:["BP_SYSTOLIC","BP_DIASTOLIC"],en:"Blood pressure",fr:"Pression artérielle"},
 {key:"spo2",codes:["SPO2_ROOM_AIR"],en:"SpO2 (room air)",fr:"SpO2 (air ambiant)"},
 {key:"spo2o2",codes:["SPO2_ON_OXYGEN"],en:"SpO2 (on O2)",fr:"SpO2 (sous O2)"},
 {key:"avpu",codes:["AVPU"],en:"Consciousness (AVPU)",fr:"Conscience (AVPU)"},
 {key:"glu",codes:["BLOOD_GLUCOSE"],en:"Blood glucose",fr:"Glycémie"},
 {key:"wt",codes:["BODY_WEIGHT"],en:"Weight",fr:"Poids"},
 {key:"ht",codes:["HEIGHT"],en:"Height",fr:"Taille"},
 {key:"pain",codes:["PAIN_SCORE"],en:"Pain",fr:"Douleur"}
] as const;

const LAB_STAGES=["REQUESTED","COLLECTED","RECEIVED","PROCESSED","VERIFIED"] as const;
const NOTE_SECTIONS:Record<string,{en:string;fr:string}>={
 history:{en:"History",fr:"Anamnèse"},examination:{en:"Examination",fr:"Examen"},assessment:{en:"Assessment",fr:"Évaluation"},plan:{en:"Plan",fr:"Plan"}
};

const T={
 en:{
  chart:"Patient chart",thisVisit:"This visit",otherVisit:"Another visit",unknownVisit:"Visit unconfirmed",visit:"Visit",bed:"Bed",ward:"Ward",outpatient:"Outpatient, no bed",admitted:"Admitted",notAdmitted:"Not admitted",since:"since",admissionAsked:"Admission requested, waiting for a bed",admissionUntold:"Admission requested, but the ward was not told: press Admit",admissionUnknown:"Admission status could not be read",print:"Print summary",
  allergies:"Active allergies",high:"high risk",context:"Patient context",allergyState:"Allergy status",allergyUnread:"Allergies could not be read. Check the patient banner or the allergy screen.",
  sideVitals:"Latest vitals",sideMeds:"Medicines",seeVitals:"Vitals and trend",seeMeds:"All medicines",moreMeds:"more",
  flow:"Consultation in five steps",f_tests:"Tests",f_sign:"Sign and finish",f_signHint:"Sign the note, then finish the visit",f_testsHint:"Laboratory, imaging, blood",f_triage:"Triage",f_note:"History & exam",f_dx:"Diagnosis and plan",f_rx:"Prescription",f_lab:"Laboratory",f_img:"Imaging",f_blood:"Blood",
  f_triageState:"Reason, assessment and vitals",f_current:"Next step",
  done_note:"Notes",done_tests:"Tests",done_dx:"Diagnosis",done_rx:"Prescription",doneLabel:"What this visit holds",
  steps:"Consultation steps",stepSaved:"Saved for this visit",stepTodo:"Not yet saved",progress:"steps saved for this visit",
  prescribedBy:"Prescribed by",priority:"Priority",updatedAt:"Updated",
  openLabList:"Laboratory orders",openImaging:"Imaging requests",openPharmacy:"Pharmacy dispensing",
  a_vitals:"Record vitals",a_note:"Write note",a_dx:"Record diagnosis",a_rx:"Prescribe",a_lab:"Order lab test",a_img:"Order imaging",
  a_allergy:"Allergies",followShort:"Follow-up",followLate:"Overdue, not seen yet",a_followup:"Book follow-up",a_refer:"Refer",a_discharge:"Finish visit",
  tabsLabel:"Chart sections",
  tab_overview:"Overview",tab_vitals:"Vitals",tab_notes:"Notes and diagnoses",tab_meds:"Medicines",tab_diagnostics:"Lab and imaging",tab_history:"Allergies and history",tab_visits:"Visits",tab_followup:"Referrals and follow-up",
  backOne:"Back to the consultation",moreActions:"More for this patient",document:"Document",medicineOpen:"Open",viewResult:"View result",ready:"Result ready",critResult:"Critical",outside:"Out of range",normal:"Normal",resultUnread:"Result could not be read",noKnownAllergy:"No known allergies",lastVisit:"Last visit {d}",visitsUnread:"Earlier visits could not be read.",problemsUnread:"Earlier problems could not be read.",untitled:"Consultation note",
  actions:"Actions for this patient",a_admit:"Admit",a_discharge_plan:"Plan discharge",takenAt:"Taken",upFrom:"up from",downFrom:"down from",sameAs:"same as before",stepOf:"step",of:"of",dispensedNot:"Not yet dispensed",dispensedGiven:"Given to patient",atPharmacy:"At pharmacy",reason:"Reason for visit",noReason:"No reason recorded by triage for this visit.",todo:"To do this visit",waiting:"Results waiting",noWaiting:"No result waiting.",enteredWaiting:"Entered, waiting for validation",outsideLab:"Outside laboratory:",
  lastVisits:"Last visits",visitsTitle:"Visits of this patient",noVisits:"No other visit could be found in the loaded lists.",seeAll:"See all",viewVisit:"View",openRecord:"Patient record",problems:"Active problems",sinceDate:"since {d}",stepView:"Step view",backProfile:"Back to profile",
  visitsNote:"Visits are listed from the lab, imaging, referral and appointment records read for this patient. Open the encounter worklist for the full history.",
  vitals:"Latest vitals for this visit",noVitals:"No vitals recorded for this visit yet.",trend:"Trend",chartFor:"Show trend for",systolic:"Systolic",diastolic:"Diastolic",
  alerts:"Needs attention",unverified:"Not yet verified",atTriage:"Taken at triage",critical:"Critical value",critNote:"recorded as critical",
  diagnoses:"Active diagnoses for this visit",noDiagnoses:"No active diagnosis recorded for this visit.",
  dxCode:"Code",dxDisplay:"Diagnosis",dxCertainty:"Certainty",dxRole:"Role",status:"Status",
  notes:"Clinical notes for this visit",noNotes:"No notes yet for this visit.",readNote:"Read note",openEditor:"Open note",
  noteLoading:"Opening the note.",noteFailed:"This note could not be opened. Try again.",confidential:"Confidential",noteBody:"Note text",noteAuthor:"Written by",
  meds:"Medicines and dispensing across visits",noMeds:"No medicine prescribed for this patient.",
  colMed:"Medicine",colDose:"Dose, route, frequency",colOrderStatus:"Prescription",colDispense:"Pharmacy",colHandover:"Given to patient",colOpen:"Open",
  lastDose:"Last dose given",dosesUnread:"Doses given: not read",openOrder:"View prescription",detailNotLoaded:"Details not loaded",detailsUnavailable:"Details unavailable",noDispense:"Not yet dispensed",handedOver:"Given",openStop:"Stop requested",reviewReq:"Review needed",
  labTitle:"Laboratory orders and verified results across visits",noLab:"No laboratory test requested for this patient.",labRef:"Request ref.",
  colTests:"Test",colAnalyte:"Measure",colValue:"Result",colUnit:"Unit",colInterp:"Reading",colOrderStep:"Progress",colSpecimen:"Sample",
  noResults:"Waiting for verified results.",viewReport:"View report",
  imgTitle:"Imaging worklist for this patient across visits",noImg:"No matching imaging record in the loaded worklists.",
  colAccession:"Request number",colProcedure:"Examination",colModality:"Type",colLifecycle:"Progress",colFinding:"Report",
  criticalFinding:"Critical finding",verifiedReport:"Verified report",
  refTitle:"Referral worklist for this patient across visits",noRefs:"No matching referral in the loaded worklist.",colUrgency:"Urgency",colSide:"Direction",colUpdated:"Updated",
  apptTitle:"Appointment worklist for this patient across visits",noAppts:"No matching appointment in the loaded worklist.",colWhen:"Starts",colResource:"Clinic",
  loading:"Loading this section.",denied:"Your role cannot see this section.",unavailable:"This section could not be loaded.",retry:"Try again",
  stage_REQUESTED:"Requested",stage_COLLECTED:"Collected",stage_RECEIVED:"Received",stage_PROCESSED:"Processed",stage_VERIFIED:"Verified"
 },
 fr:{
  chart:"Dossier du patient",thisVisit:"Cette consultation",otherVisit:"Autre consultation",unknownVisit:"Consultation non confirmée",visit:"Consultation",bed:"Lit",ward:"Service",outpatient:"Ambulatoire, sans lit",admitted:"Hospitalisé",notAdmitted:"Non hospitalisé",since:"depuis le",admissionAsked:"Hospitalisation demandée, attend un lit",admissionUntold:"Hospitalisation demandée, mais le service n’est pas prévenu : appuyez sur Hospitaliser",admissionUnknown:"Le statut d’hospitalisation n’a pas pu être lu",print:"Imprimer le résumé",
  allergies:"Allergies actives",high:"risque élevé",context:"Contexte du patient",allergyState:"Statut allergique",allergyUnread:"Les allergies n’ont pas pu être lues. Vérifiez le bandeau du patient ou l’écran des allergies.",
  sideVitals:"Dernières constantes",sideMeds:"Médicaments",seeVitals:"Constantes et tendance",seeMeds:"Tous les médicaments",moreMeds:"de plus",
  flow:"La consultation en cinq étapes",f_tests:"Examens",f_sign:"Signer et terminer",f_signHint:"Signer la note, puis terminer la consultation",f_testsHint:"Laboratoire, imagerie, sang",f_triage:"Triage",f_note:"Anamnèse et examen",f_dx:"Diagnostic et conduite à tenir",f_rx:"Ordonnance",f_lab:"Laboratoire",f_img:"Imagerie",f_blood:"Sang",
  f_triageState:"Motif, évaluation et constantes",f_current:"Étape suivante",
  done_note:"Notes",done_tests:"Examens",done_dx:"Diagnostic",done_rx:"Ordonnance",doneLabel:"Ce que contient cette consultation",
  steps:"Étapes de la consultation",stepSaved:"Enregistré pour cette consultation",stepTodo:"Pas encore enregistré",progress:"étapes enregistrées pour cette consultation",
  prescribedBy:"Prescrit par",priority:"Priorité",updatedAt:"Mis à jour",
  openLabList:"Demandes de laboratoire",openImaging:"Demandes d’imagerie",openPharmacy:"Dispensation en pharmacie",
  a_vitals:"Saisir les constantes",a_note:"Rédiger la note",a_dx:"Saisir le diagnostic",a_rx:"Prescrire",a_lab:"Demander une analyse",a_img:"Demander une imagerie",
  a_allergy:"Allergies",followShort:"Suivi",followLate:"En retard, pas encore vu",a_followup:"Programmer le suivi",a_refer:"Orienter",a_discharge:"Terminer la consultation",
  tabsLabel:"Sections du dossier",
  tab_overview:"Vue d’ensemble",tab_vitals:"Constantes",tab_notes:"Notes et diagnostics",tab_meds:"Médicaments",tab_diagnostics:"Laboratoire et imagerie",tab_history:"Allergies et antécédents",tab_visits:"Consultations",tab_followup:"Orientations et suivi",
  backOne:"Retour à la consultation",moreActions:"Autres actions pour ce patient",document:"Document",medicineOpen:"Ouvrir",viewResult:"Voir le résultat",ready:"Résultat disponible",critResult:"Critique",outside:"Hors norme",normal:"Normal",resultUnread:"Résultat non lu",noKnownAllergy:"Aucune allergie connue",lastVisit:"Dernière consultation le {d}",visitsUnread:"Les consultations antérieures n’ont pas pu être lues.",problemsUnread:"Les problèmes antérieurs n’ont pas pu être lus.",untitled:"Note de consultation",
  actions:"Actions pour ce patient",a_admit:"Hospitaliser",a_discharge_plan:"Planifier la sortie",takenAt:"Mesuré",upFrom:"en hausse depuis",downFrom:"en baisse depuis",sameAs:"inchangé",stepOf:"étape",of:"sur",dispensedNot:"Pas encore dispensé",dispensedGiven:"Remis au patient",atPharmacy:"En pharmacie",reason:"Motif de la consultation",noReason:"Aucun motif enregistré par le triage pour cette consultation.",todo:"À faire pour cette consultation",waiting:"Résultats en attente",noWaiting:"Aucun résultat en attente.",enteredWaiting:"Saisi, en attente de validation",outsideLab:"Laboratoire extérieur :",
  lastVisits:"Dernières consultations",visitsTitle:"Consultations de ce patient",noVisits:"Aucune autre consultation trouvée dans les listes chargées.",seeAll:"Tout voir",viewVisit:"Voir",openRecord:"Dossier du patient",stepView:"Vue par étapes",backProfile:"Retour au profil",sinceDate:"depuis le {d}",problems:"Problèmes actifs",
  visitsNote:"Les consultations sont reprises des dossiers de laboratoire, d’imagerie, d’orientation et de rendez-vous lus pour ce patient. Ouvrez la liste des consultations pour l’historique complet.",
  vitals:"Dernières constantes de cette consultation",noVitals:"Aucune constante enregistrée pour cette consultation.",trend:"Tendance",chartFor:"Afficher la tendance de",systolic:"Systolique",diastolic:"Diastolique",
  alerts:"À surveiller",unverified:"Non vérifiée",atTriage:"Prise au triage",critical:"Valeur critique",critNote:"valeur enregistrée comme critique",
  diagnoses:"Diagnostics actifs de cette consultation",noDiagnoses:"Aucun diagnostic actif enregistré pour cette consultation.",
  dxCode:"Code",dxDisplay:"Diagnostic",dxCertainty:"Certitude",dxRole:"Rôle",status:"Statut",
  notes:"Notes cliniques de cette consultation",noNotes:"Aucune note pour cette consultation.",readNote:"Lire la note",openEditor:"Ouvrir la note",
  noteLoading:"Ouverture de la note.",noteFailed:"Cette note n’a pas pu être ouverte. Réessayez.",confidential:"Confidentielle",noteBody:"Texte de la note",noteAuthor:"Rédigée par",
  meds:"Médicaments et dispensation, toutes consultations",noMeds:"Aucun médicament prescrit à ce patient.",
  colMed:"Médicament",colDose:"Dose, voie, fréquence",colOrderStatus:"Prescription",colDispense:"Pharmacie",colHandover:"Remis au patient",colOpen:"Ouvrir",
  lastDose:"Dernière dose donnée",dosesUnread:"Doses données : non lues",openOrder:"Voir la prescription",detailNotLoaded:"Détails non chargés",detailsUnavailable:"Détails indisponibles",noDispense:"Pas encore dispensé",handedOver:"Remis",openStop:"Arrêt demandé",reviewReq:"Revue nécessaire",
  labTitle:"Analyses et résultats vérifiés, toutes consultations",noLab:"Aucune analyse demandée pour ce patient.",labRef:"Demande réf.",
  colTests:"Analyse",colAnalyte:"Mesure",colValue:"Résultat",colUnit:"Unité",colInterp:"Lecture",colOrderStep:"Avancement",colSpecimen:"Prélèvement",
  noResults:"En attente de résultats vérifiés.",viewReport:"Voir le compte rendu",
  imgTitle:"Liste d’imagerie du patient, toutes consultations",noImg:"Aucun dossier correspondant dans les listes chargées.",
  colAccession:"Numéro de demande",colProcedure:"Examen",colModality:"Type",colLifecycle:"Avancement",colFinding:"Compte rendu",
  criticalFinding:"Résultat critique",verifiedReport:"Compte rendu vérifié",
  refTitle:"Orientations du patient, toutes consultations",noRefs:"Aucune orientation correspondante dans la liste chargée.",colUrgency:"Urgence",colSide:"Sens",colUpdated:"Mise à jour",
  apptTitle:"Rendez-vous du patient, toutes consultations",noAppts:"Aucun rendez-vous correspondant dans la liste chargée.",colWhen:"Début",colResource:"Consultation",
  loading:"Chargement de cette section.",denied:"Votre rôle ne permet pas de voir cette section.",unavailable:"Cette section n’a pas pu être chargée.",retry:"Réessayer",
  stage_REQUESTED:"Demandé",stage_COLLECTED:"Prélevé",stage_RECEIVED:"Reçu",stage_PROCESSED:"Traité",stage_VERIFIED:"Vérifié"
 }
} as const;

/** The consultation actions in the order the page shows them (owner design 2026-12-12): the note first, then vitals, diagnosis, orders, follow-up or referral, finish. */
const STEPS=[
 ["note","M05-S02",FilePlus2,"a_note"],
 ["vitals","M06-S01",HeartPulse,"a_vitals"],
 ["dx","M05-S03",Stethoscope,"a_dx"],
 ["rx","M08-S03",Pill,"a_rx"],
 ["lab","M11-S02",TestTube2,"a_lab"],
 ["img","M12-S02",ScanLine,"a_img"],
 ["allergy","M07-S02",ShieldAlert,"a_allergy"],
 ["followup","M02-S02",CalendarPlus,"a_followup"],
 ["refer","M16-S02",Send,"a_refer"],
 ["discharge","M04-S06",LogOut,"a_discharge"],
] as const;

/** Tasks of the action row that open as a form over the patient instead of leaving the chart. */
type OverTask="refer"|"followup"|"allergy"|"discharge";
const OVER_TASKS:readonly string[]=["refer","followup","allergy","discharge"];
const isOver=(key:string):key is OverTask=>OVER_TASKS.includes(key);

/** The five drawn steps (2-doctor.html). */
const FIVE:readonly {key:"note"|"tests"|"dx"|"rx"|"sign";Icon:LucideIcon}[]=[
 {key:"note",Icon:Stethoscope},{key:"tests",Icon:FlaskConical},{key:"dx",Icon:ClipboardList},{key:"rx",Icon:Pill},{key:"sign",Icon:PenLine}];
/** Steps the step strip opens: the bottom bar no longer repeats them. */
const IN_FLOW=new Set(["note","dx","rx","lab","img"]);

/** The reading before this one (same code, earlier, not withdrawn), to show which way a vital moved; null when there is none. */
function previous(rows:Obs[],current:Obs):Obs|null{
 const time=(o:Obs)=>Date.parse(o.measuredAt)||0;
 return rows.filter(o=>o!==current&&o.id!==current.id&&time(o)<time(current)&&!/^(REJECTED|INVALIDATED|CORRECTED|SUPERSEDED)/.test(o.status))
  .sort((a,b)=>time(b)-time(a))[0]??null;
}
/** Up, down or the same, from two numeric readings; null when either is not a number. A direction only: never good or bad. */
function trend(now:string,before:string):"up"|"down"|"same"|null{
 const a=Number(now),b=Number(before);
 if(!Number.isFinite(a)||!Number.isFinite(b))return null;
 return a>b?"up":a<b?"down":"same";
}
const latestTime=(tiles:{found:{row:Obs|null}[]}[])=>tiles.flatMap(x=>x.found.map(f=>f.row?.measuredAt??"")).filter(Boolean).sort().at(-1)??"";
const isCritical=(o?:Obs)=>o?.interpretation==="CRITICAL_LOW"||o?.interpretation==="CRITICAL_HIGH";
const str=(v:unknown)=>typeof v==="string"&&v.trim()?v.trim():"";
const dropped=/CANCEL|REJECT|ENTERED_IN_ERROR/i;
/** The prescriptions the drawn page lists: those of this visit. One saved a moment ago carries no visit yet: it was made here. */
const onThisPage=(o:MedOrder,visit:string)=>!dropped.test(o.status)&&(!o.raw||!str(o.raw.encounterId)||str(o.raw.encounterId).toLowerCase()===visit.toLowerCase());

/** The newest reading that counts, as every other page picks it: an older verified value never stands in front of a newer one. */
function latest(rows:Obs[]):Obs|null{
 const time=(o:Obs)=>Date.parse(o.measuredAt)||0,sure=(o:Obs)=>o.status==="VERIFIED"?1:0;
 return rows.filter(o=>!/^(REJECTED|INVALIDATED|CORRECTED|SUPERSEDED)/.test(o.status))
  .reduce<Obs|null>((a,o)=>!a||time(o)>time(a)||time(o)===time(a)&&sure(o)>sure(a)?o:a,null);
}

/** A section whose service starts slowly is read once more by itself before it is said to be unavailable. */
const fetchStatus=(url:string,signal:AbortSignal):Promise<{status:number;body:unknown;error?:unknown}>=>readTwice(()=>fetchOnce(url,signal),{stopped:()=>signal.aborted,again:unanswered});
async function fetchOnce(url:string,signal:AbortSignal):Promise<{status:number;body:unknown;error?:unknown}>{
 // A read that does not answer in time is reported as failed, so no section can stay on "loading".
 const limit=new AbortController(),timer=setTimeout(()=>limit.abort(),READ_TIMEOUT_MS),stop=()=>limit.abort();
 signal.addEventListener("abort",stop,{once:true});
 try{
  const r=await fetch(url,{method:"GET",headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:limit.signal});
  if(r.status!==200){const said=await r.json().catch(()=>null) as {code?:unknown;error?:unknown}|null;return {status:r.status,body:null,error:said?.code??said?.error};}
  const body:unknown=await r.json();
  return {status:200,body};
 }catch{return {status:0,body:null};}
 finally{clearTimeout(timer);signal.removeEventListener("abort",stop);}
}

async function getJson(url:string,signal:AbortSignal):Promise<Record<string,unknown>|null>{
 const r=await fetchStatus(url,signal);
 return r.status===200&&r.body&&typeof r.body==="object"&&!Array.isArray(r.body)?r.body as Record<string,unknown>:null;
}

function listFrom(body:unknown,keys:string[]):Record<string,unknown>[]|null{
 if(Array.isArray(body))return body.filter((x):x is Record<string,unknown>=>Boolean(x&&typeof x==="object"));
 if(body&&typeof body==="object"){
  const obj=body as Record<string,unknown>;
  for(const k of keys){
   if(Array.isArray(obj[k]))return (obj[k] as unknown[]).filter((x):x is Record<string,unknown>=>Boolean(x&&typeof x==="object"));
  }
 }
 return null;
}

/** Dose, route and rhythm of a medicine in one line, from the plain list, the FHIR instruction or the coded fields, in that order. Shows a dash when
 * nothing is recorded, never a guess. */
function formatDose(o:Record<string,unknown>,lang:"en"|"fr"):string{
 const parts:string[]=[];
 // The patient's list names the dose, route and rhythm itself; codes are shown in plain words.
 if(str(o.dose))return [amountWords({value:o.dose,unitCode:o.doseUnit},lang),routeWords(str(o.route),lang),frequencyWords(str(o.frequency),lang)].filter(Boolean).join(" · ");
 const fhir=o.fhir&&typeof o.fhir==="object"?o.fhir as Record<string,unknown>:null;
 const instr=Array.isArray(fhir?.dosageInstruction)&&fhir.dosageInstruction[0]&&typeof fhir.dosageInstruction[0]==="object"
  ?fhir.dosageInstruction[0] as Record<string,unknown>:null;
 if(instr){
  const dar=Array.isArray(instr.doseAndRate)&&instr.doseAndRate[0]&&typeof instr.doseAndRate[0]==="object"?instr.doseAndRate[0] as Record<string,unknown>:null;
  const dq=dar?.doseQuantity&&typeof dar.doseQuantity==="object"?dar.doseQuantity as Record<string,unknown>:null;
  if(dq?.value!=null)parts.push(`${dq.value} ${str(dq.code)||str(dq.unit)}`.trim());
  const route=(instr.route as {coding?:{code?:string;display?:string}[]}|undefined)?.coding?.[0];
  if(route)parts.push(str(route.display)||str(route.code));
  const freq=(instr.timing as {code?:{coding?:{code?:string;display?:string}[]}}|undefined)?.code?.coding?.[0];
  if(freq)parts.push(str(freq.display)||str(freq.code));
 }
 if(!parts.length){
  if(o.dose!=null||o.doseQuantity!=null)parts.push(`${o.dose??o.doseQuantity} ${str(o.doseUnit)||str(o.unitCode)}`.trim());
  if(str(o.route)||str(o.routeCode))parts.push(str(o.route)||str(o.routeCode));
  if(str(o.frequency)||str(o.frequencyCode))parts.push(str(o.frequency)||str(o.frequencyCode));
 }
 return parts.filter(Boolean).join(" · ")||"—";
}

function labStageIndex(status:string):number{
 const s=status.toUpperCase();
 if(s==="VERIFIED"||s==="AMENDED"||s==="RELEASED")return 4;
 if(s==="PROCESSED"||s==="ENTERED")return 3;
 if(s==="RECEIVED")return 2;
 if(s==="COLLECTED")return 1;
 if(s==="REQUESTED"||s==="ACCEPTED")return 0;
 return -1;
}

function interpTone(code:string):Tone|undefined{
 const u=code.toUpperCase();
 if(u.includes("CRITICAL")||u==="HH"||u==="LL"||u==="AA")return "critical";
 if(u==="HIGH"||u==="LOW"||u==="H"||u==="L"||u==="ABNORMAL"||u==="A"||u==="OUTSIDE_REFERENCE")return "warning";
 if(u==="NORMAL"||u==="N"||u==="WITHIN_REFERENCE")return "good";
 return undefined;
}
/** Laboratory flags as words: the short letters of the analyser are not shown to staff. */
const INTERP_WORDS:Record<string,{en:string;fr:string}>={
 HH:{en:"Critical high",fr:"Critique haut"},LL:{en:"Critical low",fr:"Critique bas"},AA:{en:"Critical",fr:"Critique"},
 H:{en:"High",fr:"Élevé"},L:{en:"Low",fr:"Bas"},A:{en:"Abnormal",fr:"Anormal"},N:{en:"Normal",fr:"Normal"}
};
const interpWord=(code:string,lang:Lang)=>INTERP_WORDS[code.toUpperCase()]?.[lang]??stateLabel(code,lang);

export default function ConsultationOverview({
 patientId,encounterId,locale,onWriteNote,triageSummary,triageEntryId,triageReason,visitStage,extraActions,finishAction,page
}:{
 patientId:string;encounterId:string;locale:Lang;onWriteNote?:()=>void;
 /** The consultation queue entry the patient came from, when known; the registered details are read through it, otherwise through the visit. */
 triageEntryId?:string|null;
 /** What triage recorded for this visit (reason, assessment, addenda, vitals), shown at the top of the vitals tab. */
 triageSummary?:ReactNode;
 /** Why the patient came (reason, assessment), for the Overview; the full triage record stays in the Vitals tab. */
 triageReason?:ReactNode;
 /** The visit's stage from the encounter service, shown on the summary card. */
 visitStage?:string;
 /** More ways into this visit (care chart, clinical documents), as list items placed before the finish action. */
 extraActions?:ReactNode;
 /** Ends the consultation (from the queue): placed last in the action row. Discharge planning then keeps its own name. */
 finishAction?:ReactNode;
 /** Set on the doctor's consultation: the drawn page opens first and the chart below it becomes the full record. Without it the chart is the page. */
 page?:ConsultPage;
}){
 const t=T[locale];
 // Lab, imaging and pharmacy lists are linked only when the role's own menu holds them; the server still decides what opens.
 const sidebar=useSidebarRoutes();
 const inMenu=(screen:string)=>{const href=patientTaskHref(screen);return Boolean(href&&sidebar.includes(href));};
 const staff=useStaffNames();
 const identities=usePatientIdentities([patientId]);
 const [reload,setReload]=useState(0);
 const shownVisit=useRef("");
 // New results, dispenses and notes appear without a page reload: every minute while the page is visible and online.
 useAutoRefresh(()=>setReload(n=>n+1),uuid.test(patientId)&&uuid.test(encounterId),60_000);
 const [activeTab,setActiveTab]=useState<TabKey>("overview");
 const [drawer,setDrawer]=useState<DrawerKind>(null),[admitting,setAdmitting]=useState(false);
 /** The other tasks that open over the patient like "Admit" does; null when none is open. */
 const [over,setOver]=useState<OverTask|null>(null);
 const [again,setAgain]=useState<{orderId:string;turn:number}|null>(null);
 /** The full record or the printed summary is open. Only they show referrals, appointments, follow-ups and what was dispensed at other visits, so the
  * drawn page does not ask for these. Allergies, vital signs, results, diagnoses and the medicines themselves are always read at once. */
 const wholeRecord=!page||page.view==="record"||drawer==="print",wholeRead=useRef(false);
 /** 17 Dec: a consultation's read-only detail page, or the single patient record, opens in place of the chart; Back returns to it. */
 const [overlay,setOverlay]=useState<{kind:"visit";id:string}|{kind:"record"}|null>(null);
 // The doctor's note of this visit: written on the page, in the step view or in the note form, always the same one.
 const note=useVisitNote(patientId,encounterId,page!==undefined||drawer==="note"),written=note.state;
 /** Steps whose save the service confirmed from this chart; the read that follows each save replaces the list with the server's. */
 const [savedHere,setSavedHere]=useState<Set<string>>(()=>new Set());
 const afterSave=useCallback((step:CountedStep,tab:TabKey)=>{
  setSavedHere(prev=>new Set(prev).add(step));setActiveTab(tab);setReload(n=>n+1);
 },[]);

 // Header and vitals
 /** The bed of this visit: a placement, "none" (the bed service has no bed for the visit: not admitted), "unknown" (the read failed or is not permitted), null while reading. */
 const [placement,setPlacement]=useState<Placement|null|"none"|"unknown">(null);
 const [allergies,setAllergies]=useState<AllergyItem[]>([]);
 /** What the allergy service says about the assessment (for example not yet assessed); null while unread, "" when the read failed. */
 const [allergyState,setAllergyState]=useState<string|null>(null);
 /** Laboratory test names from the hospital's active test list; a test not listed keeps its code. */
 const [testNames,setTestNames]=useState<Record<string,string>>({});
 const [obs,setObs]=useState<Record<string,Obs[]>>({}),[obsUnread,setObsUnread]=useState<ReadonlySet<string>>(new Set());
 const [done,setDone]=useState(false);
 const [chart,setChart]=useState("");
 const [chartCode,setChartCode]=useState("");

 // Notes & Diagnoses state
 const [notes,setNotes]=useState<NoteMeta[]|null>(null);
 const [dxStatus,setDxStatus]=useState<ReadStatus>("loading");
 const [diagnoses,setDiagnoses]=useState<Diagnosis[]>([]);
 /** The patient's diagnoses in force over every visit; null until they are read, "denied"/"unavailable" when they could not be. */
 const [longDx,setLongDx]=useState<PatientDiagnosis[]|"denied"|"unavailable"|null>(null);
 const [bloodForm,setBloodForm]=useState<{product?:string}|null>(null),[bloodTurn,setBloodTurn]=useState(0),[step,setStep]=useState(0);
 const [openNotes,setOpenNotes]=useState<Record<string,"loading"|"failed"|FullNote>>({});
 const [readingNote,setReadingNote]=useState("");

 // Medications & Dispensing state
 const [medStatus,setMedStatus]=useState<ReadStatus>("loading");
 const [medOrders,setMedOrders]=useState<MedOrder[]>([]);
 const [dispenses,setDispenses]=useState<Record<string,DispenseRow[]|null>>({});
 /** The last dose given for each prescription, from the nurses' medicine chart. "unread": the chart could not be read, and then nothing is claimed. */
 const [dosesGiven,setDosesGiven]=useState<Record<string,string>|"unread"|null>(null);

 // Lab & Imaging state
 const [labStatus,setLabStatus]=useState<ReadStatus>("loading");
 const [labOrders,setLabOrders]=useState<LabOrder[]>([]);
 const [labResults,setLabResults]=useState<Record<string,LabResult[]|null>>({});
 const [labEntered,setLabEntered]=useState<Record<string,number>>({});
 const [imgStatus,setImgStatus]=useState<ReadStatus>("loading");
 const [imgRequests,setImgRequests]=useState<ImagingReq[]>([]);
 const [imgResults,setImgResults]=useState<ImagingRes[]>([]);

 // Referrals & Follow-up state
 const [refStatus,setRefStatus]=useState<ReadStatus>("loading");
 const [referrals,setReferrals]=useState<ReferralRow[]>([]);
 const booking=useModuleOn("M02"); // appointments switched off: nothing of them is read, shown or offered here
 // The same for the steps of the other modules this page opens: a module the hospital switched off offers no step.
 const stepOn:Partial<Record<string,boolean>>={followup:booking,allergy:useModuleOn("M07"),rx:useModuleOn("M08"),lab:useModuleOn("M11"),img:useModuleOn("M12"),blood:useModuleOn("M15"),refer:useModuleOn("M16")};
 const offSteps=Object.keys(stepOn).filter(k=>stepOn[k]===false).join(",");
 const [apptStatus,setApptStatus]=useState<ReadStatus>("loading");
 const [appointments,setAppointments]=useState<AppointmentRow[]>([]);
 // Follow-ups asked for this patient from today on that have no appointment yet; the booked ones stand among the appointments.
 const [followUps,setFollowUps]=useState<{id:string;due:string;reason:string;late:boolean}[]>([]),[followUpStatus,setFollowUpStatus]=useState<ReadStatus>("loading");
 // An admission was asked for and no bed is given yet: said at the top of the page, so nobody asks again or thinks it was lost.
 const [admissionAsked,setAdmissionAsked]=useState<""|"asked"|"not-told">("");
 useEffect(()=>{setAdmissionAsked("");},[patientId,encounterId]);
 useEffect(()=>{
  if(placement!=="none")return;
  let live=true;void readVisit(patientId,encounterId).then(async v=>{
   if(typeof v!=="object")return;
   // Requested, but the ward never had the reason: said here, because the patient is then on nobody's list. Admit finishes it with one press.
   const knows=v.admissionRequested&&v.stage==="ACTIVE"?await wardKnowsAdmission({patientId,encounterId}):null;
   if(live)setAdmissionAsked(!v.admissionRequested?"":knows==="not-told"?"not-told":"asked");
  });
  return()=>{live=false;};
 },[placement,patientId,encounterId,reload]);
 // The patient's visits: the same list the visit picker reads (bed service encounter worklist for one patient).
 const [visitStatus,setVisitStatus]=useState<ReadStatus>("loading");
 const [visits,setVisits]=useState<VisitRow[]>([]);
 useEffect(()=>{
  if(!uuid.test(patientId))return;
  let live=true;
  void bff<{items?:unknown}>("beds","GET","encounter-worklist-patient/"+patientId).then(r=>{
   if(!live)return;
   if(!r.ok){setVisitStatus(r.status===403||r.status===404?"denied":"unavailable");return;}
   const items=Array.isArray(r.data?.items)?r.data.items as Record<string,unknown>[]:null;
   if(!items){setVisitStatus("unavailable");return;}
   setVisits(items.filter(x=>x&&str(x.patientId).toLowerCase()===patientId.toLowerCase()&&uuid.test(str(x.encounterId)))
    .map(x=>({encounterId:str(x.encounterId),stage:str(x.stage),startedAt:str(x.startedAt)||null,updatedAt:str(x.updatedAt)||null}))
    .sort((a,b)=>(Date.parse(b.startedAt??b.updatedAt??"")||0)-(Date.parse(a.startedAt??a.updatedAt??"")||0)));
   setVisitStatus("ready");
  });
  return()=>{live=false;};
 },[patientId,reload]);

 // The patient and the visit travel to the next screen in memory (PatientTaskLink); the note editor link also tells the chart a note is being written.
 const carryExtras=useCallback((includeAllergy=false,triggerWriteNote=false)=>{
  if(includeAllergy)setAllergyContext({patient:patientId});
  if(triggerWriteNote)onWriteNote?.();
 },[patientId,onWriteNote]);

 useEffect(()=>{
  if(!uuid.test(patientId)||!uuid.test(encounterId))return;
  const abort=new AbortController(),{signal}=abort;
  const pidLower=patientId.toLowerCase();
  // These two reads are patient-scoped. Ignore an explicitly inconsistent patient on a returned row.
  const belongsToPatient=(row:Record<string,unknown>)=>!str(row.patientId)||inChart(row,pidLower);

  // Audit SY-11: a timed refresh keeps what is on screen (open notes, chosen chart) and replaces it when the new answers arrive;
  // only a different patient or visit starts again from empty.
  const visitKey=pidLower+"/"+encounterId.toLowerCase();
  if(shownVisit.current!==visitKey){
  shownVisit.current=visitKey;
  setPlacement(null);setAllergies([]);setAllergyState(null);setObs({});setObsUnread(new Set());setNotes(null);setDone(false);setChart("");setOpenNotes({});setReadingNote("");setSavedHere(new Set());
  setDxStatus("loading");setDiagnoses([]);setLongDx(null);
  setMedStatus("loading");setMedOrders([]);setDispenses({});
  setLabStatus("loading");setLabOrders([]);setLabResults({});
  setImgStatus("loading");setImgRequests([]);setImgResults([]);
  setRefStatus("loading");setReferrals([]);
  setApptStatus("loading");setAppointments([]);
  setFollowUpStatus("loading");setFollowUps([]);
  }

  void (async()=>{
   const base=`/api/clinical/longitudinal/${patientId}/${encounterId}/`;

   // 2. Ward / Bed placement
   const place=fetchStatus("/api/beds/proxy/placement/"+encodeURIComponent(encounterId),signal).then(r=>{
    if(signal.aborted)return;
    if(r.status===200&&r.body&&typeof r.body==="object"&&!Array.isArray(r.body)){
     const b=r.body as Record<string,unknown>;
     const ward=str(b.ward)||null,bed=str(b.bed)||null;
     setPlacement(ward||bed?{ward,bed,assignedAt:str(b.assignedAt)||null}:"none");
    }else if(r.status===404){setPlacement("none");}
    else setPlacement(prev=>prev&&typeof prev==="object"?prev:"unknown");
   });

   // 3. Allergies
   const allergyRead=allergyCall<{assessmentState:string;entries:AllergyItem[]}>("GET","summary/"+patientId).then(r=>{
    if(signal.aborted)return;
    const read=r.ok?readAllergySummary(r.data,patientId):null;
    // A later read that fails takes back an earlier "no known allergies"; substances already named stay on screen.
    if(!r.ok||!read||read.status==="unknown"&&read.why==="unread"){setAllergyState("");return;}
    setAllergies(r.data.entries);setAllergyState(read.status==="present"?"HAS_ALLERGIES":r.data.assessmentState);
   });

   // 4. Note index
   const noteIndex=everyPage<NoteMeta>(base+"note-index",a=>getJson(a,signal)).then(list=>{
    if(!signal.aborted)setNotes(list);
   });

   // 5. Vitals observations (all 12 codes)
   const codes=VITALS.flatMap(v=>v.codes);
   const vitalsRead=readingsOfCodes(base.slice(0,-1),codes,a=>fetchStatus(a,signal)).then(read=>{
    if(signal.aborted)return;
    // A sign that was not read in full leaves the page and is named as not read: an older value never stays there as the latest one.
    setObsUnread(new Set(codes.filter(code=>!read[code])));
    setObs(Object.fromEntries(codes.filter(code=>read[code]?.length).map(code=>[code,read[code] as Obs[]])));
   });

   // 6. Encounter diagnoses
   const dxRead=fetchStatus("/api/diagnoses/proxy/lineage/"+encodeURIComponent(encounterId),signal).then(r=>{
    if(signal.aborted)return;
    if(r.status===401||r.status===403){setDxStatus("denied");return;}
    if(r.status!==200){setDxStatus("unavailable");return;}
    const list=listFrom(r.body,["diagnoses","items"]);
    if(!list){setDxStatus("unavailable");return;}
    setDiagnoses(list.map(d=>({
     diagnosisId:str(d.diagnosisId)||str(d.id),
     code:str(d.code),
     display:str(d.display)||str(d.text)||"—",
     certainty:str(d.certainty),
     role:str(d.role),
     status:str(d.status)||"ACTIVE"
    })).filter(d=>d.diagnosisId||d.code||d.display!=="—"));
    setDxStatus("ready");
   });

   // 6b. The problems of the patient over every visit, so that a long-lasting illness of an earlier visit is seen today
   const longRead=fetchStatus("/api/diagnoses/proxy/patient/"+pidLower,signal).then(r=>{
    if(signal.aborted)return;
    setLongDx(r.status===200?parseDiagnoses(r.body)??"unavailable":r.status===401||r.status===403?"denied":"unavailable");
   });

   // 7. Medication orders (what the pharmacy dispensed is read below, for the orders on screen)
   const medRead=fetchStatus("/api/medication/proxy/patientOrders/"+encodeURIComponent(patientId),signal).then(r=>{
    if(signal.aborted)return;
    if(r.status===401||r.status===403){setMedStatus("denied");return;}
    if(r.status!==200){setMedStatus("unavailable");return;}
    const list=listFrom(r.body,["items","orders"]);
    if(!list){setMedStatus("unavailable");return;}
    const parsed:MedOrder[]=list.filter(belongsToPatient).map(o=>{
     const fhir=o.fhir&&typeof o.fhir==="object"?o.fhir as Record<string,unknown>:null;
     const ref=fhir?.medicationReference&&typeof fhir.medicationReference==="object"?fhir.medicationReference as Record<string,unknown>:null;
     return {
      orderId:str(o.orderId)||str(o.id),
      medication:str(o.medication)||str(ref?.display)||str(o.productCode)||"—",
      doseLine:"",raw:o,
      status:str(o.status)||"—",
      openStop:o.openStop===true,
      reviewRequired:o.reviewRequired===true,
      priority:str(o.priority),updatedAt:str(o.updatedAt),prescriberId:str(o.prescriberId)
     };
    }).filter(o=>uuid.test(o.orderId));
    setMedOrders(parsed);
    setMedStatus("ready");
   });

   // 7b. Doses given on the ward: without them the doctor saw the prescription only, and could not tell whether it was given.
   const doseRead=fetchStatus("/api/dose-administration/proxy/mar/"+pidLower,signal).then(r=>{
    if(signal.aborted)return;
    if(r.status===401||r.status===403){setDosesGiven(null);return;}
    setDosesGiven((r.status===200?lastDoseGiven(r.body,pidLower):null)??"unread");
   });

   // 8. Lab orders + verified results (up to 10 orders)
   const labRead=fetchStatus("/api/lab/proxy/patients/"+encodeURIComponent(patientId)+"/orders",signal).then(async r=>{
    if(signal.aborted)return;
    if(r.status===401||r.status===403){setLabStatus("denied");return;}
    if(r.status!==200){setLabStatus("unavailable");return;}
    const list=listFrom(r.body,["orders","items"]);
    if(!list){setLabStatus("unavailable");return;}
    const parsed:LabOrder[]=list.filter(belongsToPatient).map(o=>{
     const specs=Array.isArray(o.specimens)?o.specimens.filter((x):x is Record<string,unknown>=>Boolean(x&&typeof x==="object")):[];
     const tests=orderTests(o);
     return {
      orderId:str(o.orderId)||str(o.id),
      encounter:str(o.encounterId),requestedAt:str(o.requestedAt),
      indication:str(o.indication),priority:str(o.priority),
      status:str(o.status),unreleased:labUnreleased(o),
      tests,
      specimenStatus:specs.length?specs.map(sp=>str(sp.status)).filter(Boolean).join(", "):str(o.specimenStatus)||null
     };
    }).filter(o=>uuid.test(o.orderId));
    setLabOrders(parsed);
    setLabStatus("ready");
    // An order nobody accepted has no result to read. Any other may have one: one sample can be verified while another is still awaited.
    const recent=parsed.slice(0,10),early=(o:LabOrder)=>/^(REQUESTED|CANCELLED)$/.test(o.status),subset=recent.filter(o=>!early(o));
    setLabResults(prev=>({...prev,...Object.fromEntries(recent.filter(early).map(o=>[o.orderId,[]]))}));
    await Promise.allSettled(subset.map(async ord=>{
     const rr=await fetchStatus("/api/lab/proxy/orders/"+encodeURIComponent(ord.orderId)+"/results",signal);
     if(signal.aborted)return;
     const rlist=rr.status===200?listFrom(rr.body,["results","items"]):null;
     if(!rlist){setLabResults(prev=>({...prev,[ord.orderId]:null}));return;}
     const mapped:LabResult[]=rlist.filter(res=>res.status==="VERIFIED").map(res=>({
      resultId:str(res.resultId)||str(res.id),
      testCode:str(res.testCode),
      analyteCode:str(res.analyteCode),
      value:res.valueNumeric!=null?String(res.valueNumeric):str(res.valueText)||str(res.value)||"—",
      unit:str(res.unit),
      interpretation:str(res.interpretation),
      status:str(res.status)
     }));
     // The reviewed answer of an outside laboratory stands beside the hospital's own values, with the name of that laboratory.
     for(const x of listFrom(rr.body,["outsideResults"])??[])mapped.push({resultId:str(x.sendoutId),testCode:"",analyteCode:str(x.testText),value:str(x.resultText)||"—",unit:"",interpretation:"",status:"VERIFIED",outside:str(x.outsideLabName)||"—"});
     // How many values wait for the second person. The values themselves are not kept: they are not verified.
     const entered=rlist.filter(res=>res.status==="ENTERED").length;
     if(!signal.aborted)setLabEntered(prev=>({...prev,[ord.orderId]:entered}));
     if(!signal.aborted)setLabResults(prev=>({...prev,[ord.orderId]:mapped}));
    }));
   });

   // 9. Imaging requests & results filtered to patientId
   const imgRead=Promise.all([
    fetchStatus("/api/imaging/proxy/patients/"+pidLower+"/requests",signal),
    fetchStatus("/api/imaging/proxy/patients/"+pidLower+"/results",signal)
   ]).then(([reqR,resR])=>{
    if(signal.aborted)return;
    const anyOk=reqR.status===200||resR.status===200;
    if(!anyOk){
     if(reqR.status===401||reqR.status===403||resR.status===401||resR.status===403)setImgStatus("denied");
     else setImgStatus("unavailable");
     return;
    }
    const reqList=reqR.status===200?listFrom(reqR.body,["items","requests"])??[]:[];
    const resList=resR.status===200?listFrom(resR.body,["items","results"])??[]:[];
    setImgRequests(reqList.filter(x=>inChart(x,pidLower)).map(x=>({
     requestId:str(x.requestId)||str(x.request_id),
     encounter:str(x.encounterId)||str(x.encounter_id),question:str(x.indication),
     accessionNumber:str(x.accessionNumber)||str(x.accession_number),
     procedureDisplay:str(x.procedureDisplay)||str(x.procedure_display)||str(x.procedureCode)||"—",
     modalityCode:str(x.modalityCode)||str(x.modality_code)||"—",
     lifecycleState:str(x.lifecycleState)||str(x.lifecycle_state)||str(x.status)||"—"
    })));
    setImgResults(resList.filter(x=>inChart(x,pidLower)).map(x=>({
     id:str(x.versionId)||str(x.version_id)||str(x.requestId)||str(x.request_id),
     requestId:str(x.requestId)||str(x.request_id),
     accessionNumber:str(x.accessionNumber)||str(x.accession_number),
     procedureDisplay:str(x.procedureDisplay)||str(x.procedure_display)||"—",
     criticalFinding:x.criticalFinding===true||x.critical_finding===true,
     verifiedAt:str(x.verifiedAt)||str(x.verified_at)||null,
     kind:str(x.kind)||"FINAL"
    })));
    setImgStatus("ready");
   });

   await Promise.allSettled([place,allergyRead,noteIndex,vitalsRead,dxRead,longRead,medRead,doseRead,labRead,imgRead]);
   if(!signal.aborted)setDone(true);
  })();
  return()=>abort.abort();
 },[patientId,encounterId,reload]);

 useEffect(()=>{setChartCode("");},[chart]);
 // Test names, read once: the same active test list the order drawer offers, in the same request when both are drawn together. A failed read keeps the codes on screen.
 useEffect(()=>{
  let live=true;
  void cachedGetJson("/api/lab/proxy/config/TEST",{ttlMs:0,sameMoment:true}).then(r=>{if(live&&r.status===200)setTestNames(testNameMap((r.body as {versions?:unknown}|null)?.versions));});
  return()=>{live=false;};
 },[]);

 // What only the full record and the printed summary show: read when one of them opens, then every minute with the rest.
 useEffect(()=>{
  if(!wholeRecord){wholeRead.current=false;return;}
  if(!uuid.test(patientId)||!uuid.test(encounterId))return;
  // Opened again: an earlier answer may be old, so the lists say "loading" until the new one is there.
  if(!wholeRead.current){wholeRead.current=true;setRefStatus("loading");setApptStatus("loading");setFollowUpStatus("loading");}
  const abort=new AbortController(),{signal}=abort,pidLower=patientId.toLowerCase();

  // 10. Referrals filtered to patientId
  void fetchStatus("/api/referrals/proxy/page?limit=100&patient="+pidLower,signal).then(r=>{
   if(signal.aborted)return;
   if(r.status===401||r.status===403){setRefStatus("denied");return;}
   if(r.status!==200){setRefStatus("unavailable");return;}
   const list=listFrom(r.body,["items","referrals"]);
   if(!list){setRefStatus("unavailable");return;}
   setReferrals(list.filter(x=>(str(x.patient_ref)||str(x.patientRef)||str(x.patientId)).toLowerCase()===pidLower).map(x=>({
    id:str(x.id)||str(x.referralId),
    status:str(x.status)||"—",
    urgency:str(x.urgency)||"—",
    side:str(x.owner_side)||str(x.ownerSide)||"—",
    updatedAt:str(x.updated_at)||str(x.updatedAt)||str(x.created_at)||str(x.createdAt)||null
   })));
   setRefStatus("ready");
  });

  // 11. Scheduling appointments filtered to patientId
  if(!booking){setApptStatus("denied");setFollowUpStatus("denied");}
  else void fetchStatus("/api/scheduling/proxy/appointments/page?limit=100&patient="+pidLower,signal).then(r=>{
   if(signal.aborted)return;
   if(r.status===401||r.status===403){setApptStatus("denied");return;}
   if(r.status!==200){setApptStatus("unavailable");return;}
   const list=listFrom(r.body,["items","appointments"]);
   if(!list){setApptStatus("unavailable");return;}
   setAppointments(list.filter(x=>(str(x.patient_ref)||str(x.patientRef)||str(x.patientId)).toLowerCase()===pidLower).map(x=>({
    id:str(x.appointmentId)||str(x.id),
    status:str(x.status)||"—",
    startsAt:str(x.starts_at)||str(x.startsAt)||null,
    resource:{resource_code:str(x.resource_code)||str(x.resourceCode)||str(x.clinicCode),name_en:str(x.resource_name_en)||str(x.resourceNameEn),name_fr:str(x.resource_name_fr)||str(x.resourceNameFr)}
   })));
   setApptStatus("ready");
  });

  // 12. Follow-ups of this patient that nobody has booked yet, overdue ones first. The service picks the patient; its "stands" says what is still open.
  if(booking)void fetchStatus("/api/scheduling/proxy/follow-ups?limit=100&patient="+encodeURIComponent(pidLower),signal).then(r=>{
   if(signal.aborted)return;
   if(r.status===401||r.status===403){setFollowUpStatus("denied");return;}
   const list=r.status===200?listFrom(r.body,["items"]):null;
   if(!list){setFollowUpStatus("unavailable");return;}
   setFollowUps(list.filter(x=>(str(x.patient_ref)||str(x.patientRef)).toLowerCase()===pidLower&&str(x.status)==="OPEN"&&["DUE","MISSED"].includes(str(x.stands)))
    .map(x=>({id:str(x.followUpId)||str(x.id),due:str(x.due_on)||str(x.dueOn),reason:str(x.reason),late:str(x.stands)==="MISSED"})));
   setFollowUpStatus("ready");
  });
  return()=>abort.abort();
 },[patientId,encounterId,reload,wholeRecord,booking]);

 // What the pharmacy dispensed, for at most 12 of the prescriptions on screen: this visit's on the drawn page, every visit's in the full record.
 const dispensedFor=medStatus==="ready"?(wholeRecord?medOrders:medOrders.filter(o=>onThisPage(o,encounterId))).slice(0,12).map(o=>o.orderId).join(","):"";
 useEffect(()=>{
  if(!dispensedFor)return;
  const abort=new AbortController(),{signal}=abort;
  void Promise.allSettled(dispensedFor.split(",").map(async id=>{
   const dr=await fetchStatus("/api/pharmacy/proxy/orders/"+encodeURIComponent(id)+"/dispenses",signal);
   if(signal.aborted)return;
   const dlist=dr.status===200?listFrom(dr.body,["dispenses","items"]):null;
   setDispenses(prev=>({...prev,[id]:dlist?dlist.map(d=>({
    dispenseId:str(d.dispenseId)||str(d.id),
    status:str(d.status)||"—",
    quantity:d.quantity!=null?String(d.quantity):"",
    unit:str(d.unit)||str(d.unitCode),
    handedOverAt:str(d.handedOverAt)||null,
    handedOverQuantity:d.handedOverQuantity!=null?String(d.handedOverQuantity):null,
    handedOverUnit:str(d.handedOverUnitCode)||str(d.unit)||null
   })):null}));
  }));
  return()=>abort.abort();
 },[dispensedFor,reload]);

 // The note saved from the page joins the list at once; its earlier text is read again when it is opened.
 const writtenId=written.phase==="saved"||written.phase==="signed"?written.noteId:null,writtenTitle=written.fields.title.trim(),writtenState=written.phase==="signed"?"SIGNED":"DRAFT",writtenAt=written.savedAt;
 useEffect(()=>{
  if(!writtenId)return;
  const row:NoteMeta={id:writtenId,status:writtenState,title:writtenTitle,confidential:written.confidential};
  setNotes(prev=>prev===null?prev:prev.some(n=>n.id===writtenId)?prev.map(n=>n.id===writtenId?row:n):[row,...prev]);
  setOpenNotes(prev=>{if(!(writtenId in prev))return prev;const next={...prev};delete next[writtenId];return next;});
 },[writtenId,writtenTitle,writtenState,writtenAt,written.confidential]);

 // A note opens in the detail panel over the chart; a note already read is shown again without a second read.
 const openNote=useCallback(async(noteId:string)=>{
  setReadingNote(noteId);
  const known=openNotes[noteId];
  if(known==="loading"||(known&&typeof known==="object"))return;
  setOpenNotes(prev=>({...prev,[noteId]:"loading"}));
  try{
   const r=await fetch(`/api/clinical/longitudinal/${encodeURIComponent(patientId)}/${encodeURIComponent(encounterId)}/notes/${encodeURIComponent(noteId)}`,{
    method:"GET",headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"
   });
   if(r.status!==200){setOpenNotes(prev=>({...prev,[noteId]:"failed"}));return;}
   const json=await r.json() as {data?:FullNote};
   if(json?.data&&typeof json.data.body==="string"){
    setOpenNotes(prev=>({...prev,[noteId]:json.data as FullNote}));
   }else{
    setOpenNotes(prev=>({...prev,[noteId]:"failed"}));
   }
  }catch{setOpenNotes(prev=>({...prev,[noteId]:"failed"}));}
 },[openNotes,patientId,encounterId]);


 // The triage nurse's readings belong to this visit: they count, and show, beside the ones taken since.
 const triageObs=page?.triageRead?.observations;
 const readings=useMemo(()=>Object.fromEntries(Object.entries(withTriageReadings(obs,triageObs)).filter(([code])=>!obsUnread.has(code))) as Record<string,Obs[]>,[obs,triageObs,obsUnread]);
 const tiles=useMemo(()=>VITALS.map(v=>{
  const found=v.codes.map(c=>({code:c,row:latest(readings[c]??[])}));
  if(found.every(f=>!f.row))return null;
  return {def:v,found};
 }).filter((x):x is NonNullable<typeof x>=>x!==null),[readings]);

 const unreadSigns=VITALS.filter(v=>v.codes.some(c=>obsUnread.has(c))).map(v=>v[locale]);
 const vitalsUnread=unreadSigns.length?<p className="cvw-muted" role="status" data-vitals-unread="">{(locale==="fr"?"Non lu : ":"Not read: ")+unreadSigns.join(", ")}. <button type="button" className="sm cvw-noprint" onClick={()=>setReload(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.retry}</button></p>:null;
 const chartDef=tiles.find(x=>x.def.key===chart)??tiles[0]??null;
 const chartRows=chartDef?chartDef.found.find(f=>f.row)?.code:undefined;
 const activeChartCode=chartCode&&chartDef?.def.codes.some(c=>c===chartCode)?chartCode:chartRows;
 const criticals=tiles.filter(x=>x.found.some(f=>isCritical(f.row??undefined)));

 const liveAllergies=activeAllergies(allergies);
 /** What the drawers and their printed papers say when no substance is named; null for an explicit "no known allergies". */
 const allergyGap=allergyState==="NO_KNOWN_ALLERGIES"?null:allergyState==="HAS_ALLERGIES"?allergyWords({status:"present",summary:""},locale):allergyGapWords(allergyState===null?"reading":allergyState==="NOT_ASSESSED"?"not-assessed":allergyState==="UNKNOWN"?"incomplete":"unread",locale);

 const activeDx=useMemo(()=>diagnoses.filter(d=>d.status.toUpperCase()==="ACTIVE"),[diagnoses]);
 // Today's diagnoses first, then those of earlier visits: one line per illness.
 const problems=useMemo(()=>{
  if(!Array.isArray(longDx))return null;
  // Just saved from this chart: not in the list read when the chart opened.
  const justSaved:PatientDiagnosis[]=diagnoses.filter(d=>!longDx.some(x=>x.id===d.diagnosisId)).map(d=>({id:d.diagnosisId,code:d.code,display:d.display,status:d.status,certainty:d.certainty??"",recordedBy:null,recordedAt:new Date().toISOString()}));
  return activeProblems([...justSaved,...longDx]);
 },[longDx,diagnoses]);
 const steps=useMemo(()=>STEPS.map(([key,screen,Icon,label])=>{
  const href=offSteps.split(",").includes(key)?null:patientTaskHref(screen);
  return href?{key,screen,Icon,label}:null;
 }).filter((a):a is NonNullable<typeof a>=>a!==null),[offSteps]);
 // Record vitals opens in front of the chart (no page change); the bedside screen stays for nurses and ward links.
 const INLINE_DRAWER_KEYS:Partial<Record<string,DrawerKind>>={vitals:"vitals",note:"note",dx:"dx",rx:"rx",lab:"lab",img:"img"};
 // What this visit already holds, per step. Prescriptions are read per patient (no visit on the row), so only a save from this chart counts.
 const stepCounts={
  vitals:done||Object.keys(obs).length>0?Object.keys(obs).length:null,
  note:notes===null?null:notes.length,
  dx:dxStatus==="ready"?activeDx.length:null,
  rx:null,
  lab:labStatus==="ready"?countForVisit(labOrders,encounterId):null,
  img:imgStatus==="ready"?countForVisit(imgRequests,encounterId):null,
 };
 const stepStates=steps.map(s=>stepState(s.key,stepCounts,savedHere));
 const progress=progressSummary(stepStates);
 const stateOf=(key:string)=>{const i=steps.findIndex(s=>s.key===key);return i<0?null:stepStates[i]??null;};
 /** The first of the seven steps this visit does not hold yet (from the same saved states as the action row). */
 const nextStep=(["note","dx","rx"] as const).find(k=>stateOf(k)==="todo")??null;
 /** Triage opens the Overview tab and brings its reason card into view. */
 const showTriage=()=>{setActiveTab("overview");requestAnimationFrame(()=>{const el=document.getElementById("cvw-ov-reason");el?.scrollIntoView({block:"start"});(el?.closest("section") as HTMLElement|null)?.focus();});};
 const identity=identities[patientId];
 /** The lists of the printed summary (17 Dec: the complete record), from what this chart has read; a failed read stays null so the document says "not read". */
 const record:DrawerRecord=useMemo(()=>({
  reading:refStatus==="loading"||apptStatus==="loading",
  vitals:done?tiles.flatMap(x=>{const row=x.found.find(f=>f.row)?.row;return row?[{label:locale==="fr"?x.def.fr:x.def.en,value:row.value+(row.unit?" "+row.unit:""),at:showTime(row.measuredAt)}]:[];}):null,
  notes:notes===null?null:notes.filter(n=>!n.confidential).map(n=>({title:n.title,status:stateLabel(n.status,locale)})),
  labs:labStatus==="ready"?labOrders.map(o=>{const res=labResults[o.orderId];return {test:o.tests.map(x=>testLabel(x,testNames)).join(", ")||"—",state:stateLabel(o.status,locale)+(o.unreleased&&res?.length?" · "+NOT_RELEASED[locale]:""),
   results:Array.isArray(res)?res.map(r=>`${r.analyteCode||r.testCode} ${r.value}${r.unit?" "+r.unit:""}${r.outside?" ("+r.outside+")":""}`).join("; "):""};}):null,
  imaging:imgStatus==="ready"?imgRequests.map(r=>({study:r.procedureDisplay,state:stateLabel(r.lifecycleState,locale),critical:imgResults.some(x=>x.requestId===r.requestId&&x.criticalFinding)})):null,
  referrals:refStatus==="ready"?referrals.map(r=>({urgency:stateLabel(r.urgency,locale),status:stateLabel(r.status,locale),side:stateLabel(r.side,locale),at:r.updatedAt?showTime(r.updatedAt):""})):null,
  appointments:apptStatus==="ready"?appointments.map(a=>({when:a.startsAt?showTime(a.startsAt):"",status:stateLabel(a.status,locale),where:serviceName(a.resource,locale)})):null,
 }),[done,tiles,notes,labStatus,labOrders,labResults,testNames,imgStatus,imgRequests,imgResults,refStatus,referrals,apptStatus,appointments,locale]);
 const drawerPatient:DrawerPatient=useMemo(()=>({
  record,
  patientId,
  encounterId,
  name:patientLabel(identity,locale),nameReading:!identity||!!identity.loading,
  dob:null,
  age:identity?.age??null,ageText:identityAge(identity,locale),
  sex:/^m/i.test(identity?.sex??"")?(locale==="fr"?"Masculin":"Male"):/^f/i.test(identity?.sex??"")?(locale==="fr"?"Féminin":"Female"):"—",
  inBed:Boolean(placement&&typeof placement==="object"&&placement.bed),
  weight:(()=>{const w=tiles.find(x=>x.def.key==="wt")?.found.find(f=>f.row)?.row;return w?{value:String(w.value),unit:w.unit??"",at:showTime(w.measuredAt)}:null;})(),weightUnread:obsUnread.has("BODY_WEIGHT"),
  wardBed:placement&&typeof placement==="object"?[placement.ward,placement.bed?`${t.bed} ${placement.bed}`:""].filter(Boolean).join(" · "):placement==="none"?t.outpatient:"—",
  allergies:liveAllergies.map(e=>e.substance.display||e.substance.text||"").filter(Boolean),allergyGap,
  activeDx:dxStatus==="ready"?activeDx.map(d=>({code:d.code,display:d.display})):null,
  requests:labStatus==="ready"&&imgStatus==="ready"?[
   ...labOrders.filter(o=>o.encounter.toLowerCase()===encounterId.toLowerCase()&&!/CANCEL|REJECT|ENTERED_IN_ERROR/i.test(o.status)).map(o=>({what:o.tests.map(x=>testLabel(x,testNames)).join(", ")||"—",indication:o.indication??"",priority:o.priority?stateLabel(o.priority,locale):"",at:o.requestedAt?showTime(o.requestedAt):""})),
   ...imgRequests.filter(r=>r.encounter.toLowerCase()===encounterId.toLowerCase()&&!/CANCEL|REJECT/i.test(r.lifecycleState)).map(r=>({what:r.procedureDisplay,indication:r.question??"",priority:"",at:""}))]:null,
 }),[record,tiles,obsUnread,patientId,encounterId,identity,locale,placement,t.bed,t.outpatient,liveAllergies,allergyGap,activeDx,dxStatus,labStatus,labOrders,testNames,imgStatus,imgRequests]);

 const diagCount=(labStatus==="ready"?labOrders.length:0)+(imgStatus==="ready"?imgRequests.length+imgResults.length:0);
 const hasCritDiag=imgResults.some(r=>r.criticalFinding)||Object.values(labResults).some(list=>list?.some(r=>interpTone(r.interpretation)==="critical"));
 const followupCount=(refStatus==="ready"?referrals.length:0)+(apptStatus==="ready"?appointments.length:0)+followUps.length;

 const waitingLab=labStatus==="ready"?labOrders.filter(o=>labStageIndex(o.status)<4&&!/CANCEL|REJECT|ENTERED_IN_ERROR/i.test(o.status)):[];
 const waitingImg=imgStatus==="ready"?imgRequests.filter(r=>!imgResults.some(x=>x.requestId===r.requestId)&&!/CANCEL|REJECT/i.test(r.lifecycleState)):[];
 const LAST_VISITS=3;
 const tabItems:TabItem<TabKey>[]=[
  {key:"overview",label:t.tab_overview},
  {key:"vitals",label:t.tab_vitals,count:tiles.length,urgent:criticals.length>0},
  {key:"notes",label:t.tab_notes,count:notes===null?undefined:notes.length+activeDx.length},
  {key:"meds",label:t.tab_meds,count:medStatus==="ready"?medOrders.length:undefined,urgent:medOrders.some(o=>o.openStop)},
  {key:"diagnostics",label:t.tab_diagnostics,count:(labStatus==="ready"||imgStatus==="ready")?diagCount:undefined,urgent:hasCritDiag},
  {key:"history",label:t.tab_history,count:allergyState===null||allergyState===""?undefined:liveAllergies.length,urgent:liveAllergies.some(e=>String(e.criticality).toLowerCase()==="high")},
  {key:"visits",label:t.tab_visits,count:visitStatus==="ready"?visits.length:undefined},
  {key:"followup",label:t.tab_followup,count:(refStatus==="ready"||apptStatus==="ready"||followUpStatus==="ready")?followupCount:undefined},
 ];

 const visitLabel=(id:string)=>!uuid.test(id)?t.unknownVisit:id.toLowerCase()===encounterId.toLowerCase()?t.thisVisit:t.otherVisit;
 const retry=<button type="button" className="sm" onClick={()=>setReload(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.retry}</button>;
 /** Loading, not permitted and failed are three different messages; a failed read is never shown as an empty list. */
 const notReady=(status:ReadStatus)=>status==="loading"?<StateMessage kind="loading" message={t.loading}/>
  :status==="denied"?<StateMessage kind="denied" message={t.denied}/>
  :<StateMessage kind="unavailable" message={t.unavailable} action={retry}/>;
 const nothing=(message:string)=><StateMessage kind="empty" message={message}/>;

 // Admitted or not, from the bed service's placement of this visit: a word and an icon, never colour alone.
 const admission=placement&&typeof placement==="object"
  ?[t.admitted,placement.ward?`${t.ward} ${placement.ward}`:"",placement.bed?`${t.bed} ${placement.bed}`:""].filter(Boolean).join(" · ")+(placement.assignedAt?` ${t.since} ${showTime(placement.assignedAt)}`:"")
  :placement==="none"?(admissionAsked?(admissionAsked==="not-told"?t.admissionUntold:t.admissionAsked):t.notAdmitted):placement==="unknown"?t.admissionUnknown:"";
 const SIDE_MEDS=5;
 const recordView=!page||page.view==="record",opened=recordView?overlay:null;
 const overView=opened?.kind==="visit"?<ConsultationRecord patientId={patientId} encounterId={opened.id} lang={locale} onBack={()=>setOverlay(null)}/>
  :opened?.kind==="record"?<div><button type="button" className="sm cvw-noprint" onClick={()=>setOverlay(null)}><ArrowLeft aria-hidden="true"/>{t.backProfile}</button><PatientRecord patientId={patientId} encounterId={encounterId} lang={locale}/></div>:null;

 // ---- The drawn page: what its cards show, from the same reads as the chart.
 const hereOnly=(e:string)=>e.toLowerCase()===encounterId.toLowerCase();
 const lines=<R,>(status:ReadStatus,rows:R[],line:(row:R)=>RequestLine)=>status==="ready"?{lines:rows.map(line)}:{say:notReady(status)};
 const labLines=lines(labStatus,labOrders.filter(o=>hereOnly(o.encounter)&&!dropped.test(o.status)),o=>{
  // A result counts here only once the laboratory verified it (the read above keeps no other).
  const res=labResults[o.orderId],tones=(res??[]).map(x=>interpTone(x.interpretation)),out=tones.includes("critical"),off=tones.includes("warning");
  // Nobody here compared an outside laboratory's answer with a range: it is never shown as good.
  const unjudged=(res??[]).some(x=>x.outside);
  const word=res?.length===1?[res[0].value,res[0].unit].filter(Boolean).join(" "):"",said=out?t.critResult:off?t.outside:res?.length&&tones.every(x=>x==="good")?t.normal:t.ready;
  const unread=res===null,wait=(labEntered[o.orderId]??0)>0;
  return {key:o.orderId,what:o.tests.map(x=>testLabel(x,testNames)).join(", ")||t.labRef+" "+o.orderId.slice(0,8).toUpperCase(),state:stateLabel(o.status,locale)+(wait?" · "+t.enteredWaiting:"")+(o.unreleased&&res?.length?" · "+NOT_RELEASED[locale]:""),
   ...(res?.length?{tone:out?"critical" as const:off||unjudged?"warning" as const:"good" as const,result:word?(said===t.ready?word:word+" · "+said):said}:unread?{tone:"warning" as const,result:t.resultUnread}:{}),
   view:res?.length||unread?<PatientTaskLink screen="M11-S09" patient={patientId} encounter={encounterId} order={o.orderId} className="cv1-view" aria-label={t.viewResult+": "+o.tests.map(x=>testLabel(x,testNames)).join(", ")}><Eye aria-hidden="true"/>{t.viewResult}</PatientTaskLink>:undefined};});
 const scanLines=lines(imgStatus,imgRequests.filter(x=>hereOnly(x.encounter)&&!dropped.test(x.lifecycleState)),x=>{
  const report=imgResults.find(y=>y.requestId===x.requestId);
  return {key:x.requestId,what:x.procedureDisplay,state:stateLabel(x.lifecycleState,locale),...(report?{tone:report.criticalFinding?"critical" as const:"good" as const,result:report.criticalFinding?t.criticalFinding:t.verifiedReport,
   view:<PatientTaskLink screen="M12-S01" patient={patientId} encounter={encounterId} className="cv1-view" aria-label={t.viewResult+": "+x.procedureDisplay}><Eye aria-hidden="true"/>{t.viewResult}</PatientTaskLink>}:{})};});
 const dxLines=lines(dxStatus,activeDx,d=>({key:d.diagnosisId||d.code,what:[d.code,d.display].filter(Boolean).join(" · "),state:stateLabel(d.status,locale),tone:"good",result:d.certainty?stateLabel(d.certainty,locale):undefined}));
 const rxLines=lines(medStatus,medOrders.filter(o=>onThisPage(o,encounterId)),o=>{
  const given=dispenses[o.orderId]?.some(d=>d.handedOverAt);
  const doseAt=dosesGiven&&dosesGiven!=="unread"?dosesGiven[o.orderId.toLowerCase()]:undefined;
  return {key:o.orderId,what:o.medication+" · "+(o.raw?formatDose(o.raw,locale):o.doseLine),state:stateLabel(o.status,locale),...(o.openStop?{tone:"urgent" as const,result:t.openStop}:doseAt?{tone:"good" as const,result:t.lastDose+": "+showTime(doseAt)}:given?{tone:"good" as const,result:t.dispensedGiven}:dosesGiven==="unread"?{tone:"warning" as const,result:t.dosesUnread}:{}),
   view:<PatientTaskLink screen="M08-S05" patient={patientId} encounter={encounterId} order={o.orderId} className="cv1-view" aria-label={t.openOrder+": "+o.medication}><Eye aria-hidden="true"/>{t.medicineOpen}</PatientTaskLink>};});
 const pageVitals=((): VitalTile[]|null=>{
  if(!page)return null;
  // The newest reading of each sign, whether triage took it or this visit did.
  const triaged=page.triageRead?.observations??[],newest=(code:string)=>{
   if(obsUnread.has(code))return null;
   const own=latest(obs[code]??[]),first=triaged.filter(o=>o.code===code).sort((a,b)=>(Date.parse(b.takenAt)||0)-(Date.parse(a.takenAt)||0))[0];
   return own&&(!first||(Date.parse(own.measuredAt)||0)>=(Date.parse(first.takenAt)||0))?{value:own.value,unit:own.unit,at:own.measuredAt,critical:isCritical(own)}
    :first?{value:String(first.value),unit:first.unit??"",at:first.takenAt,critical:false}:null;};
  const read=VITALS.map(v=>({v,found:v.codes.map(code=>({code,row:newest(code)}))}));
  if(!done&&!page.triageRead&&read.every(x=>x.found.every(f=>!f.row)))return null;
  // Red follows the same early-warning points as triage (none for a child or a pregnancy), or the clinical service's own critical mark.
  const pregnant=/^(yes|oui)/i.test(triageRows(page.triageRead).find(x=>x.key==="pregnant")?.value??"");
  const points=triageNews(read.flatMap(x=>x.found.flatMap(f=>f.row?[{code:f.code,value:f.row.value,takenAt:f.row.at}]:[])),{age:identity?.age??null,pregnant})?.points??{};
  const tile=(key:string,label:string):VitalTile=>{
   const own=read.find(x=>x.v.key===key),oxygen=key==="spo2"?read.find(x=>x.v.key==="spo2o2"):undefined;
   const unread=[own,oxygen].some(x=>x?.v.codes.some(c=>obsUnread.has(c)));
   const onOxygen=Boolean(oxygen?.found[0].row&&(!own?.found[0].row||Date.parse(oxygen.found[0].row.at)>Date.parse(own.found[0].row.at)));
   const found=(onOxygen?oxygen:own)?.found??[],one=found.find(f=>f.row)?.row;
   if(unread)return {key,label,value:null,unit:"",at:"",abnormal:false,critical:false,unread:true};
   return {key,label,value:one?found.map(f=>f.row?.value??"—").join("/"):null,unit:one?.unit??"",at:one?showTime(one.at):"",abnormal:found.some(f=>f.row&&(points[f.code]??0)>0),critical:found.some(f=>f.row?.critical),
    // The same number means something else when the patient is given oxygen: the tile says so.
    ...(onOxygen?{note:locale==="fr"?"sous oxygène":"on oxygen"}:{})};
  };
  const six=PAGE_VITALS.map(([key,en,fr])=>tile(key,locale==="fr"?fr:en));
  // A critical value of any other sign is never left out for want of a drawn tile.
  return [...six,...read.filter(x=>!six.some(y=>y.key===x.v.key)&&x.v.key!=="spo2o2"&&x.found.some(f=>f.row?.critical)).map(x=>tile(x.v.key,x.v[locale]))];
 })();
 const earlier=visits.find(v=>!hereOnly(v.encounterId)),since=(d:{since?:string|null})=>d.since?" · "+t.sinceDate.replace("{d}",showDate(d.since,locale)):"";
 // Signed prescriptions still in force, whichever visit wrote them: what the patient takes is read before another medicine is added.
 const inForce=medOrders.filter(o=>o.status.toUpperCase()==="AUTHORIZED"),medicineWord=locale==="fr"?"Médicaments en cours\u00a0: ":"Current medicines: ";
 /** The last dose the nurses recorded as given for a prescription. No line when none was: a prescription for home has no doses here. */
 const doseBadge=(orderId:string)=>dosesGiven==="unread"?<Badge tone="warning">{t.dosesUnread}</Badge>
  :dosesGiven?.[orderId.toLowerCase()]?<Badge tone="good">{t.lastDose+": "+showTime(dosesGiven[orderId.toLowerCase()])}</Badge>:null;
 const currentMedicines=medStatus==="loading"?"":medStatus!=="ready"?medicineWord+(locale==="fr"?"non lus":"not read"):medicineWord+([...new Set(inForce.map(o=>o.medication))].slice(0,6).join(", ")+(inForce.length>6?" …":"")||(locale==="fr"?"aucun prescrit ici":"none prescribed here"));
 const safety=<SafetyLines allergies={liveAllergies.map(e=>(e.substance.display||e.substance.text||"—")+(String(e.criticality).toLowerCase()==="high"?" · "+t.high:""))} gap={allergyGap} none={t.noKnownAllergy}
  problems={problems?problems.slice(0,4).map(d=>(d.display||d.code)+since(d)):typeof longDx==="string"?[t.problemsUnread]:[]}
  medicines={currentMedicines}
  lastVisit={visitStatus==="ready"?(earlier?.startedAt?t.lastVisit.replace("{d}",showDate(earlier.startedAt,locale))+" · "+stateLabel(earlier.stage,locale):""):visitStatus==="loading"?"":t.visitsUnread}/>;
 const complaint=page?.triageRead?triageRows(page.triageRead)[0]?.value??undefined:undefined;
 /** One button that opens a task over the patient; the full page of the task stays one press away inside it. */
 const overButton=(task:OverTask,Icon:LucideIcon,word:string)=><button type="button" className="cvw-secondary" aria-haspopup="dialog" data-over={task} onClick={()=>setOver(task)}><Icon aria-hidden="true"/>{word}</button>;
 const dischargeLink=(word:string)=>overButton("discharge",LogOut,word);
 /** "Refer" signs the doctor's own note of this visit when nothing signed exists yet; a note that needs a second person is signed on its own page.
  * A confidential draft is never taken by itself: the doctor chooses the note in the form. */
 const signForReferral=written.created&&!written.confidential&&!written.secondReview&&written.phase!=="signed"?async()=>{
  if(!await note.flush()&&note.current().dirty)return null;
  return await note.sign()?note.current().noteId:null;}:undefined;
 const printButton=(word:string)=><button type="button" className="cvw-secondary" data-open-drawer="print" onClick={()=>setDrawer("print")}><Printer aria-hidden="true"/>{word}</button>;
 const overName=identity?.loading?"":patientLabel(identity,locale);
 const barActions=page&&<>
  {stepOn.refer&&<li className="cvw-step">{overButton("refer",Send,t.a_refer)}</li>}
  <li className="cvw-step">{page.documents??printButton(t.document)}</li>
  {booking&&<li className="cvw-step">{overButton("followup",CalendarPlus,t.followShort)}</li>}
  <li className="cvw-step"><button type="button" className="cvw-secondary" aria-haspopup="dialog" data-admit="" onClick={()=>setAdmitting(true)}><BedDouble aria-hidden="true"/>{t.a_admit}</button></li>
  {stepOn.allergy&&<li className="cvw-step">{overButton("allergy",ShieldAlert,t.a_allergy)}</li>}
  {page.pause&&<li className="cvw-step">{page.pause}</li>}
 </>;
 return <section className="cvw" aria-label={t.chart} data-chart-view={page?.view??"record"}>
  {overView}
  {!overView&&<PatientSummaryCard patientId={patientId} encounterId={encounterId} entryId={triageEntryId??null} lang={locale} view={page?.view} onView={page?.setView} complaint={complaint}
   nameHint={identity?.loading?undefined:patientLabel(identity,locale)} place={admission||undefined}
   allergies={allergyState===null?null:liveAllergies.map(e=>({label:e.substance.display||e.substance.text||"—",high:String(e.criticality).toLowerCase()==="high"}))}
   allergyState={allergyState} problems={(problems??activeDx).map(d=>d.display||d.code).filter(Boolean)} stage={visitStage} waiting={placement==="none"&&admissionAsked?admission:undefined}/>}
  <p className="visually-hidden" data-admission={placement&&typeof placement==="object"?"admitted":placement??"loading"} aria-live="polite">{admission}</p>

  {page&&!recordView&&criticals.length>0&&<p className="visually-hidden" role="alert">{t.alerts}: {criticals.map(c=>c.def[locale]).join(", ")}: {t.critNote}</p>}
  {recordView&&!overView&&<>
  {/* Everything the drawn page has no place for: reached with "Full record", and one press away from the consultation. */}
  {page&&<nav className="cvw-record-head cvw-noprint" aria-label={t.moreActions}><ul className="cvw-actions">
   <li className="cvw-step"><button type="button" className="cvw-primary" data-back-consultation="" onClick={()=>page.setView("one")}><ArrowLeft aria-hidden="true"/>{t.backOne}</button></li>
   {stepOn.allergy&&<li className="cvw-step">{overButton("allergy",ShieldAlert,t.a_allergy)}</li>}
   {extraActions}
   <li className="cvw-step">{printButton(t.print)}</li>
   <li className="cvw-step">{dischargeLink(finishAction?t.a_discharge_plan:t.a_discharge)}</li>
  </ul></nav>}
  {criticals.length>0&&<div className="cvw-alert" role="alert"><AlertTriangle aria-hidden="true"/><div><strong>{t.alerts}</strong><p>{criticals.map(c=>c.def[locale]).join(", ")}: {t.critNote}</p></div></div>}

  {!page&&<>{/* FINAL-doctor.html: the seven numbered steps, a check once this visit holds the step; the first step still to do is the next one. */}
  <p className="cvw-noprint"><button type="button" className="sm" onClick={()=>document.getElementById("cvw-steps")?.scrollIntoView({block:"start"})}><ListOrdered aria-hidden="true"/>{t.stepView}</button></p>
  <nav id="cvw-steps" className="cvw-flow cvw-noprint" aria-label={t.flow} data-consult-flow="">
   {/* 2-doctor.html consultation: five steps — History & exam → Tests → Diagnosis & plan → Prescription → Sign and finish.
       Nothing of the former seven-step strip is removed: triage sits in step 1, laboratory, imaging and blood in step 2. */}
   <ol className="cvw-flow-list" data-steps="5">{FIVE.filter(({key})=>key==="rx"?stepOn.rx:key!=="tests"||stepOn.lab||stepOn.img||stepOn.blood).map(({key,Icon},n)=>{
    const state=key==="tests"?(stateOf("lab")==="saved"||stateOf("img")==="saved"?"saved":stateOf("lab")??stateOf("img")):key==="sign"?null:stateOf(key);
    const current=key===nextStep;
    const sub=key==="tests"?t.f_testsHint:key==="sign"?t.f_signHint:state==="saved"?t.stepSaved:state==="todo"?t.stepTodo:"\u00a0";
    const head=<><span className="cvw-flow-n" aria-hidden="true">{state==="saved"?<Check/>:n+1}</span><Icon className="cvw-flow-icon" aria-hidden="true"/>
     <span className="cvw-flow-text"><b>{t[("f_"+key) as "f_note"]}</b><small>{sub}</small></span></>;
    return <li key={key} className="cvw-flow-step" data-step={key} data-step-state={state??undefined} data-current={current||undefined}>
     {key==="tests"?<span className="cvw-flow-card cvw-flow-group">{head}</span>
     :key==="sign"?<button type="button" className="cvw-flow-card" data-step-sign="" disabled={!finishAction} onClick={()=>{const el=document.getElementById("cvw-finish");el?.scrollIntoView({block:"center"});(el?.querySelector("button,a") as HTMLElement|null)?.focus();}}>{head}</button>
     :<button type="button" className="cvw-flow-card" data-open-drawer={INLINE_DRAWER_KEYS[key]} aria-current={current?"step":undefined} onClick={()=>{const k=INLINE_DRAWER_KEYS[key];if(k)setDrawer(k);}}>{head}</button>}
     {key==="note"&&<span className="cvw-flow-subs"><button type="button" className="sm" onClick={showTriage}><ClipboardCheck aria-hidden="true"/>{t.f_triage}</button></span>}
     {key==="tests"&&<span className="cvw-flow-subs">
      {stepOn.lab&&<button type="button" className="sm" data-open-drawer="lab" data-step-state={stateOf("lab")??undefined} onClick={()=>setDrawer("lab")}><FlaskConical aria-hidden="true"/>{t.f_lab}</button>}
      {stepOn.img&&<button type="button" className="sm" data-open-drawer="img" data-step-state={stateOf("img")??undefined} onClick={()=>setDrawer("img")}><Radiation aria-hidden="true"/>{t.f_img}</button>}
      {stepOn.blood&&<button type="button" className="sm" aria-haspopup="dialog" onClick={()=>setBloodForm({})}><Droplet aria-hidden="true"/>{t.f_blood}</button>}</span>}
    </li>;
   })}</ol>
  </nav></>}

  {/* The rest of the visit's actions sit in the drawn bar under the chart (below). */}

  <div className="cvw-layout">
  <div className="cvw-main">
  <TabList tabs={tabItems} active={activeTab} onChange={key=>setActiveTab(key as TabKey)} label={t.tabsLabel} idPrefix="chart" className="cvw-tabs"/>

  <TabPanel idPrefix="chart" tabKey="overview" active={activeTab==="overview"} className="cvw-panel">
   {/* Owner design 2026-12-12: the six things a doctor checks first. Cards keep their own height (no stretched empty boxes). */}
   <div className="cvw-overview">
    <section className="cvw-card" aria-labelledby="cvw-ov-vitals">
     <div className="cvw-card-head"><h3 className="cvw-h" id="cvw-ov-vitals"><HeartPulse aria-hidden="true"/>{t.sideVitals}</h3>
      {tiles.length>0&&<button type="button" className="sm cvw-noprint" onClick={()=>setActiveTab("vitals")}>{t.seeAll}</button>}</div>
     {vitalsUnread}
     {tiles.length===0?(done?(vitalsUnread?null:<p className="cvw-muted">{t.noVitals}</p>):<StateMessage kind="loading" message={t.loading}/>):<>
      <ul className="cvw-vitals">{tiles.map(({def,found})=>{
       const first=found.map(f=>f.row).find(Boolean) as Obs;
       const crit=found.some(f=>isCritical(f.row??undefined));
       const value=def.key==="bp"?found.map(f=>f.row?.value??"—").join("/"):first.value;
       const before=previous(readings[found.find(f=>f.row)?.code??""]??[],first);
       const move=before?trend(first.value,before.value):null;
       const Arrow=move==="up"?ArrowUpRight:move==="down"?ArrowDownRight:ArrowRight;
       return <li key={def.key} data-critical={crit||undefined}>
        <span className="cvw-vital-name">{def[locale]}</span>
        <span className="cvw-vital-value"><strong>{value}</strong> {first.unit}</span>
        <span className="cvw-vital-trend">{crit?<Badge tone="critical">{t.critical}</Badge>:move&&before?<><Arrow aria-hidden="true"/><span>{move==="same"?t.sameAs:(move==="up"?t.upFrom:t.downFrom)+" "+before.value}</span></>:null}</span>
       </li>;})}</ul>
      <p className="cvw-muted">{t.takenAt} {showTime(latestTime(tiles))}</p>
     </>}
    </section>
    <section className="cvw-card" aria-labelledby="cvw-ov-reason" tabIndex={-1}>
     <h3 className="cvw-h" id="cvw-ov-reason"><MessageSquareText aria-hidden="true"/>{t.reason}</h3>
     <div className="cvw-reason">{triageReason??triageSummary??<p className="cvw-muted">{t.noReason}</p>}</div>
    </section>
    <section className="cvw-card" aria-labelledby="cvw-ov-todo">
     <h3 className="cvw-h" id="cvw-ov-todo"><ListChecks aria-hidden="true"/>{t.todo}</h3>
     {progress.known>0&&<div className="cvw-progress" aria-hidden="true"><span style={{width:Math.round(progress.saved/progress.known*100)+"%"}}/></div>}
     <ul className="cvw-todo">{steps.map(({key,screen,label},i)=>{const state=stepStates[i];if(!state)return null;
      const inner=<>{state==="saved"?<CheckCircle2 aria-hidden="true"/>:<Circle aria-hidden="true"/>}<span>{t[label]}</span><span className="visually-hidden">: {state==="saved"?t.stepSaved:t.stepTodo}</span></>;
      const kind=INLINE_DRAWER_KEYS[key];
      return <li key={key} data-state={state}>{kind
       ?<button type="button" className="cvw-todo-item" onClick={()=>setDrawer(kind)}>{inner}</button>
       :<PatientTaskLink screen={screen} patient={patientId} encounter={encounterId} className="cvw-todo-item">{inner}</PatientTaskLink>}</li>;})}</ul>
     {progress.known>0&&<p className="cvw-muted" aria-live="polite">{progress.saved}/{progress.known} {t.progress}</p>}
    </section>
    <section className="cvw-card" aria-labelledby="cvw-ov-meds">
     <div className="cvw-card-head"><h3 className="cvw-h" id="cvw-ov-meds"><Pill aria-hidden="true"/>{t.sideMeds}</h3>
      {medStatus==="ready"&&medOrders.length>0&&<button type="button" className="sm cvw-noprint" onClick={()=>setActiveTab("meds")}>{t.seeAll}{medOrders.length>SIDE_MEDS?` (${medOrders.length-SIDE_MEDS} ${t.moreMeds})`:""}</button>}</div>
     {medStatus!=="ready"?notReady(medStatus):medOrders.length===0?<p className="cvw-muted">{t.noMeds}</p>:
      <ul className="cvw-side-list cvw-side-rows">{medOrders.slice(0,SIDE_MEDS).map(o=>{const d=dispenses[o.orderId];
       const given=Array.isArray(d)&&d.some(x=>x.handedOverAt);
       return <li key={o.orderId}>
        <strong>{o.medication}</strong>
        <span className="cvw-tile-meta">{o.raw?formatDose(o.raw,locale):o.doseLine}</span>
        <span className="cvw-tags"><Badge>{stateLabel(o.status,locale)}</Badge>{o.openStop&&<Badge tone="urgent">{t.openStop}</Badge>}{o.reviewRequired&&<Badge tone="warning">{t.reviewReq}</Badge>}
         {doseBadge(o.orderId)}
         {Array.isArray(d)&&<Badge tone={given?"good":undefined}>{given?t.dispensedGiven:d.length?t.atPharmacy+": "+stateLabel(d[0].status,locale):t.dispensedNot}</Badge>}</span>
       </li>;})}</ul>}
    </section>
    <section className="cvw-card" aria-labelledby="cvw-ov-waiting">
     <div className="cvw-card-head"><h3 className="cvw-h" id="cvw-ov-waiting"><FlaskConical aria-hidden="true"/>{t.waiting}</h3>
      {(waitingLab.length+waitingImg.length)>0&&<button type="button" className="sm cvw-noprint" onClick={()=>setActiveTab("diagnostics")}>{t.seeAll}</button>}</div>
     {labStatus!=="ready"&&imgStatus!=="ready"?notReady(labStatus==="loading"||imgStatus==="loading"?"loading":labStatus):
      waitingLab.length+waitingImg.length===0?<p className="cvw-muted">{t.noWaiting}</p>:
      <ul className="cvw-side-list cvw-side-rows">
       {waitingLab.map(o=>{const at=labStageIndex(o.status);return <li key={o.orderId}><strong>{o.tests.map(x=>testLabel(x,testNames)).join(", ")||t.colTests}</strong>
        {at>=0?<span className="cvw-stages" aria-label={`${stateLabel(o.status,locale)}: ${t.stepOf} ${at+1} ${t.of} ${LAB_STAGES.length}`}>
         {LAB_STAGES.map((st,k)=><span key={st} className="cvw-stage-dot" data-done={k<=at||undefined} aria-hidden="true"/>)}<span className="cvw-tile-meta" aria-hidden="true">{t[`stage_${LAB_STAGES[at]}`]}</span></span>
         :<span className="cvw-tags"><Badge>{stateLabel(o.status,locale)}</Badge></span>}{(labEntered[o.orderId]??0)>0&&<span className="cvw-tags"><Badge tone="warning">{t.enteredWaiting}</Badge></span>}</li>;})}
       {waitingImg.map(r=><li key={r.requestId}><strong>{r.procedureDisplay||r.accessionNumber}</strong><span className="cvw-tags"><Badge>{stateLabel(r.lifecycleState,locale)}</Badge></span></li>)}
      </ul>}
    </section>
    <section className="cvw-card" aria-labelledby="cvw-ov-visits">
     <div className="cvw-card-head"><h3 className="cvw-h" id="cvw-ov-visits"><History aria-hidden="true"/>{t.lastVisits}</h3>
      {visitStatus==="ready"&&visits.length>LAST_VISITS&&<button type="button" className="sm cvw-noprint" onClick={()=>setActiveTab("visits")}>{t.seeAll}</button>}</div>
     {visitStatus!=="ready"?notReady(visitStatus):visits.length===0?<p className="cvw-muted">{t.noVisits}</p>:
      <ul className="cvw-side-list cvw-side-rows">{visits.slice(0,LAST_VISITS).map(v=><li key={v.encounterId}>
       <strong>{v.startedAt?showTime(v.startedAt):v.updatedAt?showTime(v.updatedAt):"—"}</strong>
       <span className="cvw-tags"><Badge tone={v.encounterId.toLowerCase()===encounterId.toLowerCase()?"good":undefined}>{visitLabel(v.encounterId)}</Badge><Badge>{stateLabel(v.stage,locale)}</Badge></span>
      </li>)}</ul>}
    </section>
   </div>
  </TabPanel>

  <TabPanel idPrefix="chart" tabKey="vitals" active={activeTab==="vitals"} className="cvw-panel">
   {/* What the triage nurse recorded (reason, assessment and her observations), next to the visit's own vitals. */}
   {triageSummary}
   <h3 className="cvw-h"><HeartPulse aria-hidden="true"/>{t.vitals}</h3>
   {vitalsUnread}
   {tiles.length===0?(done?(vitalsUnread?null:nothing(t.noVitals)):notReady("loading")):
    <ul className="cvw-tiles">{tiles.map(({def,found})=>{
     const rows=found.map(f=>f.row);
     const crit=rows.some(r=>isCritical(r??undefined));
     const first=rows.find(Boolean) as Obs;
     const value=def.key==="bp"?(found.map(f=>f.row?.value??"—").join("/")):first.value;
     const unverified=rows.some(r=>r&&r.status!=="VERIFIED"&&r.status!=="TRIAGE");
     const selected=chartDef?.def.key===def.key;
     return <li key={def.key}><button type="button" className={"cvw-tile"+(crit?" cvw-crit":"")} aria-pressed={selected} aria-label={t.chartFor+" "+def[locale]} onClick={()=>setChart(def.key)}>
      <span className="cvw-tile-name">{def[locale]}</span>
      <span className="cvw-tile-val">{value}<small>{first.unit}</small></span>
      <span className="cvw-tile-meta">{showTime(first.measuredAt)}</span>
      {crit&&<Badge tone="critical">{first.interpretation&&isCritical(first)?interpretationText(first.interpretation,locale):t.critical}</Badge>}
      {rows.some(r=>r?.status==="TRIAGE")&&<Badge>{t.atTriage}</Badge>}
      {unverified&&<Badge>{t.unverified}: {stateLabel(first.status,locale)}</Badge>}
     </button></li>;})}</ul>}
   {chartDef&&chartDef.def.codes.length>1&&<div className="cvw-pick" role="group" aria-label={t.trend}>{chartDef.def.codes.map(c=><button key={c} type="button" className="sm" aria-pressed={activeChartCode===c} onClick={()=>setChartCode(c)}>{c==="BP_SYSTOLIC"?t.systolic:t.diastolic}</button>)}</div>}
   {chartDef&&activeChartCode&&readings[activeChartCode]&&<VitalsTrendChart rows={readings[activeChartCode]} locale={locale}/>}
  </TabPanel>

  <TabPanel idPrefix="chart" tabKey="notes" active={activeTab==="notes"} className="cvw-panel">
   <div className="cvw-section">
    <h3 className="cvw-h"><Stethoscope aria-hidden="true"/>{t.diagnoses}</h3>
    {dxStatus!=="ready"?notReady(dxStatus):activeDx.length===0?nothing(t.noDiagnoses):
     <div className="cvw-table-wrap"><table className="cvw-table list-look">
      <thead><tr><th scope="col">{t.dxCode}</th><th scope="col">{t.dxDisplay}</th><th scope="col">{t.dxCertainty}</th><th scope="col">{t.dxRole}</th></tr></thead>
      <tbody>{activeDx.map(d=><tr key={d.diagnosisId||d.code}>
       <td data-label={t.dxCode}>{d.code||"—"}</td><td data-label={t.dxDisplay}>{d.display}</td><td data-label={t.dxCertainty}>{d.certainty?stateLabel(d.certainty,locale):"—"}</td><td data-label={t.dxRole}>{d.role?stateLabel(d.role,locale):"—"}</td>
      </tr>)}</tbody>
     </table></div>}
    <ReportDisease lang={locale} patientId={patientId} encounterId={encounterId} diagnoses={activeDx} results={labOrders.filter(o=>o.encounter.toLowerCase()===encounterId.toLowerCase()).flatMap(o=>(labResults[o.orderId]??[]).filter(r=>!r.outside))}/>
   </div>

   <div className="cvw-section">
    <h3 className="cvw-h"><ClipboardList aria-hidden="true"/>{t.notes}</h3>
    {notes===null?notReady(done?"unavailable":"loading"):notes.length===0?nothing(t.noNotes):
     <ul className="cvw-notes">{notes.map(n=>{
      const editorScreen=n.status==="DRAFT"?"M05-S02":"M05-S04";
      return <li key={n.id} className="cvw-note-card">
       <div className="cvw-note-row">
        <span className="cvw-note-title">{n.confidential&&<Lock aria-label={t.confidential}/>}{n.title||t.untitled}</span>
        <div className="cvw-note-controls">
         <Badge>{stateLabel(n.status,locale)}</Badge>
         <button type="button" className="sm" aria-haspopup="dialog" aria-label={t.readNote+": "+(n.title||t.untitled)} onClick={()=>void openNote(n.id)}><FileText aria-hidden="true"/>{t.readNote}</button>
         <PatientTaskLink screen={editorScreen} patient={patientId} encounter={encounterId} note={n.id} className="cvw-secondary cvw-noprint"><FilePlus2 aria-hidden="true"/>{t.openEditor}</PatientTaskLink>
        </div>
       </div>
      </li>;})}</ul>}
   </div>
  </TabPanel>

  <TabPanel idPrefix="chart" tabKey="meds" active={activeTab==="meds"} className="cvw-panel">
   <div className="cvw-section-head">
    <h3 className="cvw-h"><Pill aria-hidden="true"/>{t.meds}</h3>
    {inMenu("M13-S01")&&<PatientTaskLink screen="M13-S01" patient={patientId} encounter={encounterId} className="cvw-secondary cvw-noprint"><Pill aria-hidden="true"/>{t.openPharmacy}</PatientTaskLink>}
   </div>
   {medStatus!=="ready"?notReady(medStatus):medOrders.length===0?nothing(t.noMeds):
    <div className="cvw-table-wrap"><table className="cvw-table list-look">
     <thead><tr><th scope="col">{t.colMed}</th><th scope="col">{t.colDose}</th><th scope="col">{t.colOrderStatus}</th><th scope="col">{t.colDispense}</th><th scope="col">{t.colHandover}</th><th scope="col">{t.colOpen}</th></tr></thead>
     <tbody>{medOrders.map(o=>{
      const history=dispenses[o.orderId];
      const latestD=history?.[0];
      return <tr key={o.orderId}>
       <td data-label={t.colMed}><strong>{o.medication}</strong>
        {/* What the pharmacy did with this prescription, and the box to answer its question. */}
        <DoctorPharmacyQuestions orderId={o.orderId} lang={locale==="fr"?"fr":"en"} canReply/>
        {(o.prescriberId||o.priority||o.updatedAt)&&<p className="cvw-muted">{[
         o.prescriberId?t.prescribedBy+": "+staffName(staff,o.prescriberId,locale):"",
         o.priority?t.priority+": "+stateLabel(o.priority,locale):"",
         o.updatedAt?t.updatedAt+": "+showTime(o.updatedAt):""
        ].filter(Boolean).join(" · ")}</p>}</td>
       <td data-label={t.colDose}>{o.raw?formatDose(o.raw,locale):o.doseLine}</td>
       <td data-label={t.colOrderStatus}><span className="cvw-tags">
        <Badge>{stateLabel(o.status,locale)}</Badge>
        {o.openStop&&<Badge tone="urgent">{t.openStop}</Badge>}
        {o.reviewRequired&&<Badge tone="warning">{t.reviewReq}</Badge>}
        {doseBadge(o.orderId)}
       </span></td>
       <td data-label={t.colDispense}>{latestD?<Badge>{stateLabel(latestD.status,locale)}</Badge>:<span className="cvw-muted">{history===undefined?t.detailNotLoaded:history===null?t.detailsUnavailable:t.noDispense}</span>}</td>
       <td data-label={t.colHandover}>{latestD?.handedOverAt?<span>{t.handedOver}: {latestD.handedOverQuantity??latestD.quantity} {latestD.handedOverUnit??latestD.unit} · {showTime(latestD.handedOverAt)}</span>:"—"}</td>
       <td data-label={t.colOpen}><span className="cvw-row-actions"><PatientTaskLink screen="M08-S05" patient={patientId} encounter={encounterId} order={o.orderId} className="cvw-secondary cvw-noprint"><Pill aria-hidden="true"/>{t.openOrder}</PatientTaskLink>
        {stepOn.rx&&<button type="button" className="cvw-secondary cvw-noprint" data-prescribe-again="" onClick={()=>{setAgain(a=>({orderId:o.orderId,turn:(a?.turn??0)+1}));setDrawer("rx");}}><RotateCcw aria-hidden="true"/>{locale==="fr"?"Prescrire à nouveau":"Prescribe again"}</button>}</span></td>
      </tr>;})}</tbody>
    </table></div>}
  </TabPanel>

  <TabPanel idPrefix="chart" tabKey="diagnostics" active={activeTab==="diagnostics"} className="cvw-panel">
   <div className="cvw-section">
    <div className="cvw-section-head">
     <h3 className="cvw-h"><FlaskConical aria-hidden="true"/>{t.labTitle}</h3>
     {inMenu("M11-S01")&&<PatientTaskLink screen="M11-S01" patient={patientId} encounter={encounterId} className="cvw-secondary cvw-noprint"><FlaskConical aria-hidden="true"/>{t.openLabList}</PatientTaskLink>}
    </div>
    {labStatus!=="ready"?notReady(labStatus):labOrders.length===0?nothing(t.noLab):
     <div className="cvw-cards">{labOrders.map(ord=>{
      const stageIdx=labStageIndex(ord.status);
      const resList=labResults[ord.orderId];
      return <article key={ord.orderId} className="cvw-card">
       <div className="cvw-card-head">
        <div>
         <strong>{ord.tests.length?ord.tests.map(x=>testLabel(x,testNames)).join(", "):t.labRef+" "+ord.orderId.slice(0,8).toUpperCase()}</strong>
         {ord.specimenStatus&&<span className="cvw-muted"> · {t.colSpecimen}: {ord.specimenStatus.split(", ").map(s=>stateLabel(s,locale)).join(", ")}</span>}
        </div>
        <div className="cvw-tags">
         <Badge>{visitLabel(ord.encounter)}</Badge>
         {ord.requestedAt&&<span className="cvw-muted">{showTime(ord.requestedAt)}</span>}
         <Badge>{stateLabel(ord.status,locale)}</Badge>
         <PatientTaskLink screen="M11-S09" patient={patientId} encounter={encounterId} order={ord.orderId} className="cvw-secondary cvw-noprint"><FileText aria-hidden="true"/>{t.viewReport}</PatientTaskLink>
        </div>
       </div>
       <ol className="cvw-stepper" aria-label={t.colOrderStep}>
        {LAB_STAGES.map((st,i)=><li key={st}><Badge tone={i<=stageIdx?"good":undefined}>{t[`stage_${st}`]}</Badge></li>)}
       </ol>
       {(labEntered[ord.orderId]??0)>0&&<p><Badge tone="warning">{t.enteredWaiting}</Badge></p>}
       {ord.unreleased&&!!resList?.length&&<p data-not-released=""><Badge tone="warning">{NOT_RELEASED[locale]}</Badge></p>}
       {!resList?.length?<p className="cvw-muted">{resList===undefined?t.detailNotLoaded:resList===null?t.detailsUnavailable:t.noResults}</p>:
        <div className="cvw-table-wrap"><table className="cvw-table list-look">
         <thead><tr><th scope="col">{t.colTests}</th><th scope="col">{t.colAnalyte}</th><th scope="col">{t.colValue}</th><th scope="col">{t.colUnit}</th><th scope="col">{t.colInterp}</th></tr></thead>
         <tbody>{resList.map(r=><tr key={r.resultId||`${r.testCode}-${r.analyteCode}`}>
          <td data-label={t.colTests}>{r.outside?t.outsideLab+" "+r.outside:r.testCode?testLabel(r.testCode,testNames):"—"}</td>
          <td data-label={t.colAnalyte}>{r.analyteCode||"—"}</td>
          <td data-label={t.colValue}><strong>{r.value}</strong></td>
          <td data-label={t.colUnit}>{r.unit||"—"}</td>
          <td data-label={t.colInterp}>{r.interpretation?<Badge tone={interpTone(r.interpretation)}>{interpWord(r.interpretation,locale)}</Badge>:"—"}</td>
         </tr>)}</tbody>
        </table></div>}
      </article>;})}</div>}
   </div>

   <div className="cvw-section">
    <div className="cvw-section-head">
     <h3 className="cvw-h"><ScanLine aria-hidden="true"/>{t.imgTitle}</h3>
     {inMenu("M12-S01")&&<PatientTaskLink screen="M12-S01" patient={patientId} encounter={encounterId} className="cvw-secondary cvw-noprint"><ScanLine aria-hidden="true"/>{t.openImaging}</PatientTaskLink>}
    </div>
    {imgStatus!=="ready"?notReady(imgStatus):imgRequests.length===0&&imgResults.length===0?nothing(t.noImg):
     <div className="cvw-table-wrap"><table className="cvw-table list-look">
      <thead><tr><th scope="col">{t.colAccession}</th><th scope="col">{t.visit}</th><th scope="col">{t.colProcedure}</th><th scope="col">{t.colModality}</th><th scope="col">{t.colLifecycle}</th><th scope="col">{t.colFinding}</th></tr></thead>
      <tbody>
       {imgRequests.map(req=>{
        const match=imgResults.find(r=>r.requestId===req.requestId);
        return <tr key={req.requestId}>
         <td data-label={t.colAccession}>{req.accessionNumber||"—"}</td><td data-label={t.visit}>{visitLabel(req.encounter)}</td>
         <td data-label={t.colProcedure}><strong>{req.procedureDisplay}</strong></td>
         <td data-label={t.colModality}>{req.modalityCode}</td>
         <td data-label={t.colLifecycle}><Badge>{stateLabel(req.lifecycleState,locale)}</Badge></td>
         <td data-label={t.colFinding}>{match?<span className="cvw-tags">
          <Badge tone={match.criticalFinding?"critical":"good"}>{match.criticalFinding?t.criticalFinding:t.verifiedReport}</Badge>
          {match.verifiedAt&&<span className="cvw-muted">{showTime(match.verifiedAt)}</span>}
         </span>:"—"}</td>
        </tr>;})}
       {imgResults.filter(res=>!imgRequests.some(req=>req.requestId===res.requestId)).map(res=><tr key={res.id}>
        <td data-label={t.colAccession}>{res.accessionNumber||"—"}</td><td data-label={t.visit}>{t.unknownVisit}</td>
        <td data-label={t.colProcedure}><strong>{res.procedureDisplay}</strong></td>
        <td data-label={t.colModality}>—</td>
        <td data-label={t.colLifecycle}><Badge>{stateLabel(res.kind,locale)}</Badge></td>
        <td data-label={t.colFinding}><span className="cvw-tags">
         <Badge tone={res.criticalFinding?"critical":"good"}>{res.criticalFinding?t.criticalFinding:t.verifiedReport}</Badge>
         {res.verifiedAt&&<span className="cvw-muted">{showTime(res.verifiedAt)}</span>}
        </span></td>
       </tr>)}
      </tbody>
     </table></div>}
   </div>
  </TabPanel>

  <TabPanel idPrefix="chart" tabKey="history" active={activeTab==="history"} className="cvw-panel">
   {/* Owner flow 2026-12-09 step 5: everything registration recorded (contacts, documents, insurance) with the full allergy record. */}
   <PatientDemographicsCard patientId={patientId} entryId={triageEntryId ?? null} encounterId={encounterId} lang={locale}/>
   <div className="cvw-section">
    <h3 className="cvw-h"><Stethoscope aria-hidden="true"/>{t.problems}</h3>
    {!problems?notReady(typeof longDx==="string"?longDx:"loading"):problems.length===0?nothing(t.noDiagnoses):
     <ul className="cvw-side-list">{problems.map(d=><li key={d.code||d.display}><Badge>{d.code||"—"}</Badge> {d.display}{d.last&&<span className="cvw-muted"> · {d.since&&d.since.slice(0,10)!==d.last.slice(0,10)?t.sinceDate.replace("{d}",showDate(d.since,locale))+" · ":""}{showDate(d.last,locale)}</span>}</li>)}</ul>}
   </div>
  </TabPanel>

  <TabPanel idPrefix="chart" tabKey="visits" active={activeTab==="visits"} className="cvw-panel">
   <div className="cvw-section">
    <h3 className="cvw-h"><History aria-hidden="true"/>{t.visitsTitle}</h3><button type="button" className="sm cvw-noprint" onClick={()=>setOverlay({kind:"record"})}>{t.openRecord}</button>
    {visitStatus!=="ready"?notReady(visitStatus):visits.length===0?nothing(t.noVisits):
     <div className="cvw-table-wrap"><table className="cvw-table list-look">
      <thead><tr><th scope="col">{t.colWhen}</th><th scope="col">{t.visit}</th><th scope="col">{t.status}</th><th scope="col"><span className="visually-hidden">{t.viewVisit}</span></th></tr></thead>
      <tbody>{visits.map(v=><tr key={v.encounterId}>
       <td data-label={t.colWhen}>{v.startedAt?showTime(v.startedAt):v.updatedAt?showTime(v.updatedAt):"—"}</td>
       <td data-label={t.visit}>{v.encounterId.toLowerCase()===encounterId.toLowerCase()?<Badge tone="good">{t.thisVisit}</Badge>:<PatientTaskLink screen="M05-S01" patient={patientId} encounter={v.encounterId} className="sm">{t.otherVisit}</PatientTaskLink>}</td>
       <td data-label={t.status}><Badge>{stateLabel(v.stage,locale)}</Badge></td><td><button type="button" className="sm cvw-noprint" onClick={()=>setOverlay({kind:"visit",id:v.encounterId})}>{t.viewVisit}</button></td>
      </tr>)}</tbody>
     </table></div>}
   </div>
  </TabPanel>

  <TabPanel idPrefix="chart" tabKey="followup" active={activeTab==="followup"} className="cvw-panel">
   <div className="cvw-section">
    <h3 className="cvw-h"><Send aria-hidden="true"/>{t.refTitle}</h3>
    {refStatus!=="ready"?notReady(refStatus):referrals.length===0?nothing(t.noRefs):
     <div className="cvw-table-wrap"><table className="cvw-table list-look">
      <thead><tr><th scope="col">{t.colUrgency}</th><th scope="col">{t.status}</th><th scope="col">{t.colSide}</th><th scope="col">{t.colUpdated}</th></tr></thead>
      <tbody>{referrals.map(r=><tr key={r.id}>
       <td data-label={t.colUrgency}><Badge tone={badgeTone(r.urgency)}>{stateLabel(r.urgency,locale)}</Badge></td>
       <td data-label={t.status}><Badge>{stateLabel(r.status,locale)}</Badge></td>
       <td data-label={t.colSide}>{stateLabel(r.side,locale)}</td>
       <td data-label={t.colUpdated}>{r.updatedAt?showTime(r.updatedAt):"—"}</td>
      </tr>)}</tbody>
     </table></div>}
   </div>

   {booking&&<div className="cvw-section">
    <h3 className="cvw-h"><CalendarPlus aria-hidden="true"/>{t.apptTitle}</h3>
    {/* A follow-up without an appointment yet stands above the appointments; a list that was refused is simply not this job's. */}
    {followUpStatus==="unavailable"&&notReady(followUpStatus)}
    {followUps.length>0&&<ul className="cv1-lines" data-follow-ups="">{followUps.map(f=><li key={f.id}>{t.followShort}: <strong>{showDate(f.due,locale)}</strong>{f.late&&<> · <strong data-follow-up-late="">{t.followLate}</strong></>}{f.reason?" · "+f.reason:""}</li>)}</ul>}
    {apptStatus!=="ready"?notReady(apptStatus):appointments.length===0?(followUps.length?null:nothing(t.noAppts)):
     <div className="cvw-table-wrap"><table className="cvw-table list-look">
      <thead><tr><th scope="col">{t.colWhen}</th><th scope="col">{t.colResource}</th><th scope="col">{t.status}</th></tr></thead>
      <tbody>{appointments.map(a=><tr key={a.id}>
       <td data-label={t.colWhen}>{a.startsAt?showTime(a.startsAt):"—"}</td>
       <td data-label={t.colResource}>{serviceName(a.resource,locale)||"—"}</td>
       <td data-label={t.status}><Badge>{stateLabel(a.status,locale)}</Badge></td>
      </tr>)}</tbody>
     </table></div>}
   </div>}
  </TabPanel>
  </div>

  </div>
  {(()=>{const note=notes?.find(n=>n.id===readingNote);const reader=readingNote?openNotes[readingNote]:undefined;
   return <DetailPanel open={Boolean(note)} onClose={()=>setReadingNote("")} title={note?.title||t.readNote} closeLabel={locale==="fr"?"Fermer":"Close"}>
    {reader==="loading"&&<StateMessage kind="loading" message={t.noteLoading}/>}
    {reader==="failed"&&<StateMessage kind="error" message={t.noteFailed}/>}
    {reader&&typeof reader==="object"&&<div className="cvw-note-reader">
     <p className="cvw-note-meta">{t.noteAuthor}: {staffName(staff,reader.author,locale)}</p>
     {reader.sections&&Object.keys(reader.sections).length>0&&<dl className="cvw-sections">
      {Object.entries(reader.sections).map(([k,v])=><div key={k}><dt>{NOTE_SECTIONS[k]?.[locale]??k}</dt><dd>{v}</dd></div>)}
     </dl>}
     {reader.body&&<div className="cvw-note-body"><strong>{t.noteBody}</strong><p>{reader.body}</p></div>}
    </div>}
   </DetailPanel>;})()}
  {/* One row of actions (FINAL-doctor.html bottom bar): what the visit holds, then the actions the strip does not open; finishing sits at the end. */}
  {!page&&<nav className="cvw-steps cvw-bar cvw-noprint" aria-label={t.actions}>
   <ul className="cvw-done" aria-label={t.doneLabel}>{([["note",stateOf("note")],["tests",stateOf("lab")==="saved"||stateOf("img")==="saved"?"saved":stateOf("lab")??stateOf("img")],["dx",stateOf("dx")],["rx",stateOf("rx")]] as const).map(([k,s])=>
    <li key={k} className="cvw-done-pill" data-step-state={s??undefined}>{s==="saved"?<CheckCircle2 aria-hidden="true"/>:<Circle aria-hidden="true"/>}{t[("done_"+k) as "done_note"]}<span className="visually-hidden">: {s==="saved"?t.stepSaved:t.stepTodo}</span></li>)}</ul>
   <ol className="cvw-actions">{steps.map(({key,screen,Icon,label},i)=>{
    if(IN_FLOW.has(key))return null;
    const inlineKind=INLINE_DRAWER_KEYS[key];
    const state=stepStates[i];
    const mark=state==="saved"?<><CheckCircle2 className="cvw-step-check" aria-hidden="true"/><span className="visually-hidden">{t.stepSaved}</span></>:null;
    const extra=key==="discharge"&&!finishAction?<>
     <li className="cvw-step"><button type="button" className="cvw-secondary" aria-haspopup="dialog" data-admit="" onClick={()=>setAdmitting(true)}><BedDouble aria-hidden="true"/><span className="cvw-step-label">{t.a_admit}</span></button></li>
     <li className="cvw-step"><button type="button" className="cvw-secondary" data-open-drawer="print" onClick={()=>setDrawer("print")}><Printer aria-hidden="true"/><span className="cvw-step-label">{t.print}</span></button></li>
    </>:null;
    const end=key==="discharge"&&!finishAction?" cvw-step-end":"";
    const stepLabel=key==="discharge"&&finishAction?t.a_discharge_plan:t[label];
    if(inlineKind){
     return <Fragment key={key}>{extra}<li className={"cvw-step"+end} data-step-state={state??undefined}><button type="button" data-open-drawer={inlineKind} className={key==="note"?"cvw-primary":"cvw-secondary"} onClick={()=>setDrawer(inlineKind)}><Icon aria-hidden="true"/><span className="cvw-step-label">{stepLabel}</span>{mark}</button></li></Fragment>;
    }
    if(isOver(key))return <Fragment key={key}>{extra}<li className={"cvw-step"+end} data-step-state={state??undefined}><button type="button" className="cvw-secondary" aria-haspopup="dialog" data-over={key} onClick={()=>setOver(key)}><Icon aria-hidden="true"/><span className="cvw-step-label">{stepLabel}</span>{mark}</button></li></Fragment>;
    return <Fragment key={key}>{extra}<li className={"cvw-step"+end} data-step-state={state??undefined}><PatientTaskLink screen={screen} patient={patientId} encounter={encounterId} className="cvw-secondary" onNavigate={()=>carryExtras(false,key==="note")}><Icon aria-hidden="true"/><span className="cvw-step-label">{stepLabel}</span>{mark}</PatientTaskLink></li></Fragment>;
   })}
   {finishAction&&<>
    <li className="cvw-step"><button type="button" className="cvw-secondary" aria-haspopup="dialog" data-admit="" onClick={()=>setAdmitting(true)}><BedDouble aria-hidden="true"/><span className="cvw-step-label">{t.a_admit}</span></button></li>
    <li className="cvw-step"><button type="button" className="cvw-secondary" data-open-drawer="print" onClick={()=>setDrawer("print")}><Printer aria-hidden="true"/><span className="cvw-step-label">{t.print}</span></button></li>
    {extraActions}
    <li className="cvw-step cvw-step-end" id="cvw-finish">{finishAction}</li>
   </>}
   {!finishAction&&extraActions}
   </ol>
  </nav>}
  </>}
  <ConsultationDrawers
   note={note}
   kind={drawer}
   locale={locale}
   patient={drawerPatient}
   again={again}
   onClose={()=>{setDrawer(null);setAgain(null);}}
   onVitalsSaved={()=>afterSave("vitals","vitals")}
   onNoteSaved={note=>{setNotes(prev=>[note,...(prev??[]).filter(n=>n.id!==note.id)]);afterSave("note","notes");}}
   onDxSaved={dx=>{setDiagnoses(prev=>[dx,...prev]);setDxStatus("ready");afterSave("dx","notes");}}
   onRxSaved={rx=>{setMedOrders(prev=>[rx,...prev.filter(x=>x.orderId!==rx.orderId)]);setMedStatus("ready");afterSave("rx","meds");}}
   onLabSaved={ord=>{setLabOrders(prev=>[{...ord,tests:ord.tests.map(code=>({code,name:""})),encounter:encounterId},...prev]);setLabStatus("ready");afterSave("lab","diagnostics");}}
   onImgSaved={req=>{setImgRequests(prev=>[{...req,encounter:encounterId},...prev]);setImgStatus("ready");afterSave("img","diagnostics");}}
  >{page?desk=>page.view==="record"?null:<ConsultationOnePage opening={page.opening} lang={locale} view={page.view==="steps"?"steps":"one"} step={step} onStep={setStep} patientId={patientId} desk={desk} note={note} openForm={setDrawer}
    openBlood={product=>setBloodForm({product})} bloodTurn={bloodTurn} triage={page.triage} vitals={pageVitals} safety={safety} diagnoses={dxLines} prescriptions={rxLines} labs={labLines} scans={scanLines}
    holds={{note:stateOf("note")==="saved"||written.created,tests:stateOf("lab")==="saved"||stateOf("img")==="saved",dx:stateOf("dx")==="saved",rx:stateOf("rx")==="saved"||("lines" in rxLines&&!!rxLines.lines?.length)}}
    noTests={page.noTests} onUnsent={page.onUnsent} actions={barActions} finish={finishAction??dischargeLink(t.a_discharge)}/>:undefined}</ConsultationDrawers>
  {admitting&&<AdmitDrawer patient={patientId} encounter={encounterId} name={identity?.loading?"":patientLabel(identity,locale)} lang={locale} onClose={()=>{setAdmitting(false);setReload(n=>n+1);}} onAsked={()=>setAdmissionAsked("asked")}/>}
  {over==="refer"&&<ReferDrawer lang={locale} start={{patient:patientId,encounter:encounterId,name:overName,...(signForReferral?{signNote:signForReferral}:{})}} onClose={()=>{setOver(null);setReload(n=>n+1);}}/>}
  {over==="followup"&&<FollowUpDrawer patient={patientId} encounter={encounterId} name={overName} lang={locale} onClose={()=>setOver(null)} onSaved={()=>setReload(n=>n+1)}/>}
  {over==="allergy"&&<AllergyDrawer patient={patientId} encounter={encounterId} name={overName} lang={locale} onClose={()=>setOver(null)} onSaved={()=>setReload(n=>n+1)}/>}
  {over==="discharge"&&<DischargeDrawer patient={patientId} encounter={encounterId} name={overName} lang={locale} onClose={()=>{setOver(null);setReload(n=>n+1);}}
   medicines={[...new Set(inForce.map(o=>o.medication+(o.raw?" · "+formatDose(o.raw,locale):"")))].join("\n")}/>}
  {bloodForm&&<TransfusionRequestDrawer lang={locale} firstProduct={bloodForm.product} onSent={()=>setBloodTurn(n=>n+1)} onClose={()=>setBloodForm(null)} patients={[{id:patientId.toLowerCase(),label:patientLabel(identity,locale)}]}/>}
 </section>;
}
