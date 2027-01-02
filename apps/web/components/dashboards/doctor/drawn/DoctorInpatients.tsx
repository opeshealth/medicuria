"use client";
/**
 * Inpatients and Ward & beds, exactly as drawn (2-doctor.html, menus "Inpatients" and "Ward & beds", 13 Dec 2026): the page buttons above
 * (Ward round; Theatre list, Death record; Admit or transfer, Discharge), the head with Admit a patient, the four tiles, the tabs My patients
 * / Ward & beds / Discharges, the list (Bed, Patient, MRN, Day, Diagnosis, Latest vitals, State, Action: Open), the bed tiles per ward with
 * the four counts, the head's More button and the two charts; the drawers: the patient's bed (Item/Detail, Ward round note, Save ward
 * round, Order or prescribe, Give a task, Transfer, Discharge, Full record), a free or reserved bed, Admit a patient, Transfer, Discharge.
 *
 * Reads (beds service, M04): the stays the doctor is responsible for (/api/beds/proxy/encounter-worklist-my-stays), each stay's bed
 * (/placement/<stay>), the wards and free beds (/occupancy) and each ward's beds (/board/<ward>). V1176: "Still to see today" and "Seen today"
 * come from /doctor-rounds (a saved ward round note, or a doctor's round recorded at the bed, on the hospital's day); a reserved bed carries the
 * visit it is held for, and Release ends that reservation (encounter.release_bed_proposal). Discharge keeps asking who authorises it: a rule.
 */
import {useModuleOn} from "../../../../lib/app-shell/viewer-access";
import {DateInput} from "../../../ui/DateInput";
import {BedMark} from "../../../ui/BedMark";
import {useEffect,useMemo,useRef,useState} from "react";
import {ArrowRight,ArrowRightLeft,Ban,Bed,BedDouble,Bookmark,Building2,Check,ClipboardCheck,ClipboardList,Clock,DoorOpen,FileBadge,HeartPulse,IdCard,ListChecks,LogOut,MousePointerClick,Eye,Pill as PillIcon,Scissors,Send,SprayCan,User,Users,UserRound,X} from "lucide-react";
import {cachedGetJson,invalidateRequests} from "../../../../lib/request-cache.mjs";
import {bff} from "../../../../lib/clinical-bff";
import {readTwice} from "../../../../lib/read-again.mjs";
import {dischargeSummaryPrintPath} from "../../../../lib/print-bound/source-links";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {facilityDayOf,facilityToday,showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {useCurrentStaff} from "../../../app-shell/CurrentStaff";
import {usePatientIdentities,patientLabel} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {OpenOrdersNotice} from "../../../encounters/OpenOrdersNotice";
import {StayOpenWork} from "../../../encounters/StayOpenWork";
import {latestReading,vitalsLine,type VitalRead} from "../../../../lib/clinical/vitals-line.mjs";
import {fewAtOnce} from "../../../../lib/clinical/few-at-once.mjs";
import {dischargePlan,dischargeSummaryRoom,leftWords,tooLong} from "../../../../lib/clinical/kept-text.mjs";
import {nursingCall} from "../../../../lib/nursing/client";
import {commandIds,directedTaskRequest,refusal} from "../../../../lib/nursing/task-direction";
import {serverMessage,stateLabel,refusedMessage,refusedWith} from "../../../../lib/clinical/server-message";
import {confirmAccessible,facilityInputToIso,SameNameNote} from "../../kit";
import {recordNumber} from "../../../../lib/registry/patient-search";
import {sameNames} from "../../../../lib/registry/same-name";
import {intentIds,uuidV4} from "../../../../lib/uuid";
import {printDocument} from "../../../print/PrintPreview";
import {useAutoRefresh} from "../../../../lib/app-shell/auto-refresh";
import {pool} from "../../../../lib/dashboards/doctor.mjs";
import {heldForAnother,placeInBed} from "../../../../lib/beds/place-in-bed.mjs";
import {EncounterPicker,PatientPicker} from "../../../shared-pickers/pickers";
import {adtCommand,commandLedger,createNoteDraft,readEncounterSummary,refusedWords} from "./encounter-commands";
import {isDischargeWait,type DischargeWaitCode,type WithoutPayment} from "../../../../lib/beds/discharge-payment.mjs";
import {bedKind} from "../../../../lib/beds/bed-kind";
import {PaymentWait} from "../../../beds/PaymentWait";
import {NotARelease} from "../../../beds/NotARelease";
import {askFollowUp,confirmStayOutcome,proposeStayOutcome,sendAdmissionDetails,sendDischargeFollowUp} from "./ward-handoffs";
import {steady,useJsonRead} from "../DrawnMore";
import {PageMore} from "../PageMore";
import {GenericDrawn,type GenericScreen} from "./GenericDrawn";
import {AdmissionAssessmentDrawn,TransferCoordinationDrawn} from "./DoctorAdtForms";
import {Acts,Bars,Btn,Card,Chart,Charts,Detail,Drawer,Field,Head,Ic,ListBar,Page,Panel,PatientWho,Pill,Ring,Table,Tabs,Tiles,Unread,cx,matches,useLang,useToast,type Lang} from "./Kit";
import {PrintRowsButton,searchedFor} from "../../../drawn-support/PrintRowsButton";
import {PrintListLink} from "../../../print-lists/PrintListLink";

type Visit={encounterId:string;patientId:string;stage:string;startedAt:string|null;recordNumber:string|null};
type Placement={ward:string|null;bed:string|null;/** null: not known. */nurses:string[]|null}|null|"unread";
/** Reads of one kind sent at the same time, so a large hospital does not flood the services. */
const AT_ONCE=6;
type Ward={wardId:string;ward:string;name:string;free:number;occupied:number};
type BedMeta={evs:string;iso:string;cohort:string;acuity:string;expectedDischarge:string};
type BedRow={bedId:string;bed:string;status:string;assignmentId:string|null;patientId:string|null;encounterId:string|null;assignedAt:string|null;evs:string|null;reserved:boolean;heldEncounter:string|null;heldPatient:string|null;meta:BedMeta;metaRevision:number};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** The active diagnoses of a stay (M05 lineage, GET /api/v1/clinical/encounters/{id}/diagnoses through /api/diagnoses/proxy/lineage). */
export type StayDx="reading"|"unread"|string[];
export function activeDiagnoses(body:unknown):string[]|null{
 const o=body&&typeof body==="object"?body as Record<string,unknown>:null;
 const list=o&&Array.isArray(o.diagnoses)?o.diagnoses:o&&Array.isArray(o.items)?o.items:null;
 if(!list)return null;
 return (list.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]).filter(d=>{const st=String(d.status??"ACTIVE").toUpperCase();return st==="ACTIVE"||st==="CONFIRMED";})
  .map(d=>{const name=typeof d.display==="string"&&d.display?d.display:typeof d.text==="string"?d.text:"";const code=typeof d.code==="string"?d.code:"";return name&&code?name+" ("+code+")":name||code;}).filter(Boolean);
}
/** Reads the diagnoses of every stay, a few at a time; a refusal or failure is "unread", never "none". */
function useStayDiagnoses(encounters:readonly string[]):Record<string,StayDx>{
 const [out,setOut]=useState<Record<string,StayDx>>({});
 const key=encounters.join(",");
 useEffect(()=>{const ids=key?key.split(","):[];const c=new AbortController();
  void pool(ids.filter(id=>UUID.test(id)),AT_ONCE,async id=>{if(c.signal.aborted)return;setOut(o=>id in o?o:{...o,[id]:"reading"});
   await readTwice(()=>fetch("/api/diagnoses/proxy/lineage/"+encodeURIComponent(id),{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:c.signal}),{stopped:()=>c.signal.aborted})
    .then(async r=>{const v=r.status===200?activeDiagnoses(await r.json().catch(()=>null)):null;if(!c.signal.aborted)setOut(o=>({...o,[id]:v??"unread"}));},()=>{if(!c.signal.aborted)setOut(o=>({...o,[id]:"unread"}));});});
  return()=>c.abort();},[key]);
 return out;
}
const str=(v:unknown)=>typeof v==="string"&&v?v:null;
function parseVisits(body:unknown):Visit[]|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return items.filter((r):r is Record<string,unknown>=>!!r&&typeof r==="object"&&UUID.test(String((r as Record<string,unknown>).encounterId))&&UUID.test(String((r as Record<string,unknown>).patientId)))
  .map(r=>({encounterId:String(r.encounterId).toLowerCase(),patientId:String(r.patientId).toLowerCase(),stage:String(r.stage??""),startedAt:str(r.startedAt),recordNumber:typeof r.recordNumber==="string"&&/^[0-9A-F]{8}$/.test(r.recordNumber)?r.recordNumber:null}))
  // DISCHARGED comes only while the patient still lies in the bed.
  .filter(v=>["ACTIVE","DISCHARGE_PLANNED","DISCHARGED"].includes(v.stage));
}
function parseWards(body:unknown):Ward[]|null{
 const wards=body&&typeof body==="object"&&Array.isArray((body as {wards?:unknown}).wards)?(body as {wards:unknown[]}).wards:null;
 if(!wards)return null;
 return wards.filter((w):w is Record<string,unknown>=>!!w&&typeof w==="object"&&typeof (w as Record<string,unknown>).wardId==="string")
  .map(w=>({wardId:String(w.wardId),ward:String(w.ward??""),name:String(w.name??w.ward??""),free:Number(w.free)||0,occupied:Number(w.occupied)||0}));
}
/** When a doctor last saw each of the caller's stays (V1176); a list the service had to shorten counts as not known, never as "all seen". */
function parseRounds(body:unknown):Record<string,string|null>|null{
 const b=body&&typeof body==="object"?body as {items?:unknown;truncated?:unknown}:null;
 if(!b||!Array.isArray(b.items)||b.truncated!==false)return null;
 const out:Record<string,string|null>={};
 for(const x of b.items as unknown[])if(x&&typeof x==="object"){const r=x as Record<string,unknown>;if(typeof r.encounterId==="string")out[r.encounterId.toLowerCase()]=str(r.lastDoctorRoundAt);}
 return out;
}
type Tab="mine"|"beds"|"discharges";
const pTasks=(body:unknown)=>{const v=body&&typeof body==="object"?(body as {tasks?:unknown}).tasks:null;return Array.isArray(v)?v.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]:null;};
const TEXT={
 en:{title:"Inpatients",line:"Your admitted patients, ward rounds and discharges.",admit:"Admit a patient",tiles:"Inpatients",mine:"My patients",toSee:"Still to see today",dischargesPlanned:"Discharges planned",
  freeBeds:"Free beds",tabs:"Inpatient lists",wardBeds:"Ward & beds",discharges:"Discharges",bed:"Bed",patient:"Patient",mrn:"MRN",day:"Day",diagnosis:"Diagnosis",vitals:"Latest vitals",state:"State",
  action:"Action",open:"Open",assignments:"Assignments",bedBoard:"Bed board",
  charts:"Inpatient charts",daysIn:"Days in hospital",byWard:"Patients by ward",patients:"patients",wardRound:"Ward round",theatre:"Theatre list",death:"Death record",admitTransfer:"Admit or transfer",
  discharge:"Discharge",pageButtons:"Inpatient pages",occupied:"Occupied",free:"Free",reserved:"Reserved",cleaning:"Cleaning",out:"Out of service",outLine:"Choose another bed",readyFor:"Ready for a patient",heldFor:"Held for an admission",
  beingCleaned:"Being cleaned",what:"your patients",whatBeds:"wards and beds",planned:"Discharge planned",active:"Admitted",bedWord:"Bed {b}",nurse:"Nurse in charge",note:"Ward round note",
  notePh:"How is the patient today? What changes?",saveRound:"Save ward round",order:"Order or prescribe",task:"Give a task",transfer:"Transfer",full:"Open record",admitBed:"Admit to this bed",
  reserve:"Reserve",release:"Release the bed",needsCleaning:"Needs cleaning",reason:"Reason",ward:"Ward",request:"Request admission",toWard:"To ward",doTransfer:"Transfer",condition:"Condition",
  summary:"Summary for the patient",fuDate:"Follow-up date",sign:"Sign discharge",improved:"Improved",unchanged:"Unchanged",against:"Against advice",
  notBuilt:"Not available yet: the theatre list and the death record are other modules' pages (theatre is a gated module), not drawn for the doctor here.",tasksWhat:"your tasks",me:"Me",due:"Due",
  dueW:"Due",lateW:"Late",doneW:"Done",notWired:"Not available yet: this button does not work yet.",
  noWards:"No ward or bed is set up in this hospital yet. The administrator adds the wards and their beds; until then no patient can be placed in a bed.",noneMine:"No admitted patient is in your care yet. Use Admit a patient to ask for a bed.",noneLeaving:"No discharge is planned for your patients.",
  noDetail:"The record number was not sent with the list.",seeWhy:"The ward rounds of today could not be read.",seenToday:"Seen today",roundNotMarked:"The note is saved, but the round of today was not recorded. Press Save ward round again. ",dxUnread:"Diagnoses could not be read.",dxNone:"No diagnosis recorded",bill:"Bill not cleared: the cashier is told when you sign.",unknown:"Not known",noBed:"No bed",
  noteSaved:"Ward round note saved as a draft note on the visit.",writeNoteFirst:"Write the ward round note first.",refused:"Not recorded: ",saved:"Saved.",
  taskWhat:"What needs doing",taskTo:"Give to",taskDue:"Due",taskPriority:"Priority",taskAssign:"Assign task",taskSaved:"Task given to {n}.",needTask:"Write what to do, choose who does it and when it is due.",
  noPolicy:"No active task category is set up, so a task cannot be given yet. An administrator sets this up.",policyDown:"The task categories could not be read.",
  acceptTransfer:"Accept transfer",recordTransfer:"Record transfer",cancelTransfer:"Cancel transfer",transferSent:"Transfer requested.",transferTaken:"Transfer accepted.",transferDone:"Transfer recorded.",
  authority:"Authorised by (name and title)",needAuthority:"Enter who authorises the discharge.",confirmDischarge:"Sign this discharge? Signing ends the visit.",
  dischargeSummaryFirst:"Write the summary for the patient first.",dischargedDone:"Discharge signed and confirmed.",bedNotFreed:"Discharge signed, but not confirmed yet, so the bed is not free. Press Sign discharge again. ",discharged:"Discharge signed. The ward sees it under Discharges, To authorise.",dischargedFollow:"Follow-up booked.",wardNotTold:"Discharge signed, but the ward was not told. Press Sign discharge again. ",followNotBooked:"Discharge signed and sent to the ward, but the follow-up was not booked. Press Sign discharge again. ",followPast:"The follow-up date cannot be in the past.",afterDischarge:"After discharge",admissionRequested:"Admission requested. The ward and the admissions desk see it under Waiting for a bed.",detailsNotSent:"Admission requested, but the ward asked and the reason were not sent. Press Request admission again. ",needWard:"Choose the ward.",planFold:"Summary for the patient",routine:"Routine",urgent:"Urgent",
  bedAssigned:"Patient admitted to this bed.",bedReserved:"Bed reserved for this admission.",heldOther:"This bed is reserved for another patient. Choose another free bed, or release the reservation first.",placeReleased:"The reservation made for this patient was released again.",placeKept:"The bed stays reserved for this patient. Check the bed on the board, then press again or release it.",bedReleased:"Bed released.",bedCleanMarked:"Bed marked: needs cleaning.",cleaningFinished:"Cleaning finished",bedCleanDone:"Cleaning finished: the bed is ready for a patient.",transferPatient:"Transfer a patient",needPatientStay:"Choose the patient and the visit first.",releaseReason:"Release reason",
  relDischarge:"Discharged",relError:"Assigned in error",relDeceased:"Deceased",
  reservationEnded:"Reservation ended. The bed is free.",letter:"Discharge letter",previewLetter:"Preview letter",openLetter:"Open letter",close:"Close",
  deathTitle:"Death record",deathPatient:"Patient",deathVisit:"Visit",tickId:"Identity checked against the wristband or identity card",tickExamined:"I examined the body myself",tickNoLife:"No signs of life",idWitness:"Identity and witness",confirmation:"Confirmation",signHeart:"No heart sounds or pulse",signBreath:"No breathing",signPupils:"Pupils fixed",signObserved:"Observed for 5 minutes",toMortuary:"Body transferred to mortuary",belongings:"Belongings listed and handed over",previewDeath:"Preview death confirmation",deathDraft:"Not signed. This is what is typed so far, not the death record.",
  causeDirect:"Direct cause",causeDue:"Due to",causeUnder:"Underlying cause",manner:"Manner",manNatural:"Natural",manAccident:"Accident",manViolence:"Violence",manUnknown:"Unknown",
  signedInBed:"Discharge signed, still in bed",familyTold:"Family told",nextSteps:"Next steps explained to the family",witness:"Witness name",signDeath:"Sign death record",deathSaved:"Death recorded. The bed is freed.",mortuaryTold:"The mortuary sees the body in its intake list.",deathTicksNeeded:"Tick every sign of death and both identity checks, and give the direct cause and the witness name.",
  witnessNote:"The witness confirms in person: their name is recorded with this confirmation.",
  wordWardBed:"Ward and bed",wordStay:"Length of stay",wordDays:"day(s)",wordCondition:"Condition at discharge",wordSummary:"Summary",wordFollow:"Follow-up",wordDestination:"Destination",wordHome:"Home",wordAgainst:"Home against medical advice"},
 fr:{title:"Hospitalisés",line:"Vos patients hospitalisés, tours de salle et sorties.",admit:"Admettre un patient",tiles:"Hospitalisés",mine:"Mes patients",toSee:"Encore à voir aujourd’hui",dischargesPlanned:"Sorties prévues",
  freeBeds:"Lits libres",tabs:"Listes des hospitalisés",wardBeds:"Salles et lits",discharges:"Sorties",bed:"Lit",patient:"Patient",mrn:"N° de dossier",day:"Jour",diagnosis:"Diagnostic",vitals:"Dernières constantes",state:"État",
  action:"Action",open:"Ouvrir",assignments:"Affectations",bedBoard:"Tableau des lits",
  charts:"Graphiques des hospitalisés",daysIn:"Jours d’hospitalisation",byWard:"Patients par service",patients:"patients",wardRound:"Tour de salle",theatre:"Programme opératoire",death:"Constat de décès",admitTransfer:"Admettre ou transférer",
  discharge:"Sortie",pageButtons:"Pages des hospitalisés",occupied:"Occupés",free:"Libres",reserved:"Réservés",cleaning:"Nettoyage",out:"Hors service",outLine:"Choisissez un autre lit",readyFor:"Prêt pour un patient",heldFor:"Réservé pour une admission",
  beingCleaned:"En nettoyage",what:"vos patients",whatBeds:"services et lits",planned:"Sortie prévue",active:"Hospitalisé",bedWord:"Lit {b}",nurse:"Infirmier responsable",note:"Note de tournée",
  notePh:"Comment va le patient aujourd’hui ? Qu’est-ce qui change ?",saveRound:"Enregistrer la tournée",order:"Prescrire ou demander",task:"Donner une tâche",transfer:"Transférer",full:"Ouvrir le dossier",admitBed:"Admettre dans ce lit",
  reserve:"Réserver",release:"Libérer le lit",needsCleaning:"À nettoyer",reason:"Motif",ward:"Service",request:"Demander l’admission",toWard:"Vers le service",doTransfer:"Transférer",condition:"État",
  summary:"Résumé pour le patient",fuDate:"Date de suivi",sign:"Signer la sortie",improved:"Amélioré",unchanged:"Inchangé",against:"Contre avis médical",
  notBuilt:"Pas encore disponible : le programme opératoire et l’acte de décès sont des pages d’autres modules (le bloc est un module soumis à autorisation), non dessinées ici pour le médecin.",tasksWhat:"vos tâches",me:"Moi",due:"Échéance",
  dueW:"À faire",lateW:"En retard",doneW:"Fait",notWired:"Pas encore disponible : cette commande dessinée n’est pas encore branchée sur le service des lits.",
  noWards:"Aucun service ni lit n’est encore configuré dans cet hôpital. L’administrateur ajoute les services et leurs lits ; d’ici là, aucun patient ne peut être placé dans un lit.",noneMine:"Aucun patient hospitalisé n’est encore sous votre responsabilité. Utilisez Admettre un patient pour demander un lit.",noneLeaving:"Aucune sortie n’est prévue pour vos patients.",
  noDetail:"Le n° de dossier n’a pas été envoyé avec la liste.",seeWhy:"Les tournées d’aujourd’hui n’ont pas pu être lues.",seenToday:"Vu aujourd’hui",roundNotMarked:"La note est enregistrée, mais la tournée d’aujourd’hui n’a pas été notée. Appuyez de nouveau sur Enregistrer la tournée. ",dxUnread:"Les diagnostics n’ont pas pu être lus.",dxNone:"Aucun diagnostic enregistré",bill:"Facture non réglée : la caisse est prévenue à la signature.",unknown:"Inconnu",noBed:"Pas de lit",
  noteSaved:"Note de tournée enregistrée comme brouillon sur la visite.",writeNoteFirst:"Écrivez d’abord la note de tournée.",refused:"Non enregistré : ",saved:"Enregistré.",
  taskWhat:"Ce qu’il faut faire",taskTo:"La confier à",taskDue:"Échéance",taskPriority:"Priorité",taskAssign:"Attribuer une tâche",taskSaved:"Tâche confiée à {n}.",needTask:"Écrivez quoi faire, choisissez qui le fait et l’échéance.",
  noPolicy:"Aucun type de tâche actif n’est configuré : une tâche ne peut pas encore être confiée. Un administrateur le configure.",policyDown:"Les types de tâche n’ont pas pu être lus.",
  acceptTransfer:"Accepter le transfert",recordTransfer:"Enregistrer le transfert",cancelTransfer:"Annuler le transfert",transferSent:"Transfert demandé.",transferTaken:"Transfert accepté.",transferDone:"Transfert enregistré.",
  authority:"Autorisée par (nom et fonction)",needAuthority:"Indiquez qui autorise la sortie.",confirmDischarge:"Signer cette sortie ? La signature termine la visite.",
  dischargeSummaryFirst:"Écrivez d’abord le résumé pour le patient.",dischargedDone:"Sortie signée et confirmée.",bedNotFreed:"Sortie signée, mais pas encore confirmée : le lit n’est pas libre. Appuyez de nouveau sur Signer la sortie. ",discharged:"Sortie signée. Le service la voit dans Sorties, À autoriser.",dischargedFollow:"Suivi programmé.",wardNotTold:"Sortie signée, mais le service n’a pas été prévenu. Appuyez de nouveau sur Signer la sortie. ",followNotBooked:"Sortie signée et envoyée au service, mais le suivi n’a pas été programmé. Appuyez de nouveau sur Signer la sortie. ",followPast:"La date de suivi ne peut pas être passée.",afterDischarge:"Après la sortie",admissionRequested:"Admission demandée. Le service et le bureau des admissions la voient dans Attendent un lit.",detailsNotSent:"Admission demandée, mais le service demandé et le motif n’ont pas été envoyés. Appuyez de nouveau sur Demander l’admission. ",needWard:"Choisissez le service.",planFold:"Résumé pour le patient",routine:"Normal",urgent:"Urgente",
  bedAssigned:"Patient admis dans ce lit.",bedReserved:"Lit réservé pour cette admission.",heldOther:"Ce lit est réservé pour un autre patient. Choisissez un autre lit libre, ou libérez d’abord la réservation.",placeReleased:"La réservation faite pour ce patient a été libérée.",placeKept:"Le lit reste réservé pour ce patient. Vérifiez le lit sur le tableau, puis appuyez de nouveau ou libérez-le.",bedReleased:"Lit libéré.",bedCleanMarked:"Lit marqué : à nettoyer.",cleaningFinished:"Nettoyage terminé",bedCleanDone:"Nettoyage terminé : le lit est prêt pour un patient.",transferPatient:"Transférer un patient",needPatientStay:"Choisissez d’abord le patient et la consultation.",releaseReason:"Motif de sortie du lit",
  relDischarge:"Sortie",relError:"Attribué par erreur",relDeceased:"Décès",
  reservationEnded:"Réservation levée. Le lit est libre.",letter:"Lettre de sortie",previewLetter:"Aperçu de la lettre",openLetter:"Ouvrir la lettre",close:"Fermer",
  deathTitle:"Constat de décès",deathPatient:"Patient",deathVisit:"Consultation",tickId:"Identité vérifiée avec le bracelet ou la carte d’identité",tickExamined:"J’ai examiné moi-même le corps",tickNoLife:"Aucun signe de vie",idWitness:"Identité et témoin",confirmation:"Constat",signHeart:"Pas de bruits du cœur ni de pouls",signBreath:"Pas de respiration",signPupils:"Pupilles fixes",signObserved:"Observé pendant 5 minutes",toMortuary:"Corps transféré à la morgue",belongings:"Effets personnels listés et remis",previewDeath:"Aperçu du constat de décès",deathDraft:"Non signé. Ceci est la saisie en cours, pas le constat de décès.",
  causeDirect:"Cause directe",causeDue:"Due à",causeUnder:"Cause sous-jacente",manner:"Circonstances",manNatural:"Naturelle",manAccident:"Accident",manViolence:"Violence",manUnknown:"Inconnu",
  signedInBed:"Sortie signée, encore au lit",familyTold:"Famille prévenue",nextSteps:"Suite expliquée à la famille",witness:"Nom du témoin",signDeath:"Signer le constat de décès",deathSaved:"Décès enregistré. Le lit est libéré.",mortuaryTold:"La morgue voit le corps dans sa liste d’admission.",deathTicksNeeded:"Cochez chaque signe de décès et les deux vérifications d’identité, et indiquez la cause directe et le nom du témoin.",
  witnessNote:"Le témoin confirme en personne : son nom est consigné avec ce constat.",
  wordWardBed:"Service et lit",wordStay:"Durée du séjour",wordDays:"jour(s)",wordCondition:"État à la sortie",wordSummary:"Résumé",wordFollow:"Suivi",wordDestination:"Destination",wordHome:"Domicile",wordAgainst:"Domicile contre avis médical"},
} as const;
const daysSince=(at:string|null,now:number)=>{const t=Date.parse(at??"");return Number.isFinite(t)&&t<=now?Math.floor((now-t)/86400000)+1:null;};
export const INPATIENT_SCREENS:readonly GenericScreen[]=[
 {en:"Admitted patients",fr:"Patients hospitalisés",lineEn:"Your admitted patients",lineFr:"Vos patients hospitalisés",icon:Bed},
 {en:"Assignments",fr:"Affectations",lineEn:"Patients and jobs given to you, and by you",lineFr:"Les patients et les tâches qui vous sont confiés, et par vous",icon:ClipboardList,list:{actionEn:"Assign a task",actionFr:"Confier une tâche",cols:[{en:"Task",fr:"Tâche"},{en:"Patient",fr:"Patient"},{en:"From",fr:"De"},{en:"To",fr:"À"},{en:"Due",fr:"Échéance"},{en:"State",fr:"État"}]}},
 {en:"Bed board",fr:"Tableau des lits",lineEn:"Beds and who is in them",lineFr:"Les lits et qui les occupe",icon:Bed,list:{actionEn:"Open patient",actionFr:"Ouvrir le patient",cols:[{en:"Ward / bed",fr:"Service / lit"},{en:"Patient",fr:"Patient"},{en:"Since",fr:"Depuis"},{en:"State",fr:"État"}]}},
 {en:"Admission assessment",fr:"Évaluation à l’admission",lineEn:"Admit a patient",lineFr:"Admettre un patient",icon:Bed},
 {en:"Transfer coordination",fr:"Coordination du transfert",lineEn:"Move a patient to another ward or facility",lineFr:"Déplacer un patient vers un autre service ou établissement",icon:Send},
];

export function DoctorInpatients({lang:asked,initialTab="mine",initialSub=0}:{lang?:Lang;initialTab?:Tab;initialSub?:number}){
 const lang=useLang(asked),t=TEXT[lang];
 const facility=useFacilityProfile();
 const [now]=useState(()=>Date.now());
 const [stayTick,setStayTick]=useState(0);
 const mine=steady(useJsonRead<Visit[]>("/api/beds/proxy/encounter-worklist-my-stays",parseVisits,stayTick));
 const occupancy=steady(useJsonRead<Ward[]>("/api/beds/proxy/occupancy",parseWards,stayTick));
 const visits=useMemo(()=>mine.data??[],[mine.data]);
 const [places,setPlaces]=useState<Record<string,Placement>>({});
 const [boards,setBoards]=useState<Record<string,BedRow[]|"unread">>({}),[boardTick,setBoardTick]=useState(0);
 const [roundTick,setRoundTick]=useState(0);
 const rounds=steady(useJsonRead<Record<string,string|null>>("/api/beds/proxy/doctor-rounds",parseRounds,roundTick));
 const [toast,say]=useToast();
 useEffect(()=>{const c=new AbortController();
  void pool(visits,AT_ONCE,async v=>{if(c.signal.aborted)return;const r=await readTwice(()=>cachedGetJson("/api/beds/proxy/placement/"+v.encounterId,{signal:c.signal,ttlMs:25000}),{stopped:()=>c.signal.aborted});if(c.signal.aborted)return;
   const b=r.status===200&&r.body&&typeof r.body==="object"?r.body as Record<string,unknown>:null;
   setPlaces(p=>({...p,[v.encounterId]:r.status===404?null:b?{ward:str(b.ward),bed:str(b.bed),nurses:Array.isArray(b.nursesInCharge)?(b.nursesInCharge as {name?:unknown}[]).map(n=>str(n.name)).filter((n):n is string=>!!n):null}:"unread"}));});
  return()=>c.abort();},[visits]);
 useEffect(()=>{const c=new AbortController();
  void pool(occupancy.data??[],AT_ONCE,async w=>{if(c.signal.aborted)return;const r=await readTwice(()=>cachedGetJson("/api/beds/proxy/board/"+encodeURIComponent(w.wardId),{signal:c.signal,ttlMs:25000}),{stopped:()=>c.signal.aborted});if(c.signal.aborted)return;
   const list=r.status===200&&r.body&&typeof r.body==="object"&&Array.isArray((r.body as {beds?:unknown}).beds)?((r.body as {beds:Record<string,unknown>[]}).beds):null;
   setBoards(b=>({...b,[w.wardId]:list?list.map(x=>{const m=x.meta&&typeof x.meta==="object"?x.meta as Record<string,unknown>:{};
    const held=x.reservation&&typeof x.reservation==="object"?x.reservation as Record<string,unknown>:null;
    return {bedId:String(x.bedId),bed:String(x.bed??""),status:String(x.status??""),assignmentId:str(x.assignmentId),patientId:str(x.patientId),encounterId:str(x.encounterId),assignedAt:str(x.assignedAt),
    evs:str(m.evs),reserved:!!held||String(x.status??"").toUpperCase()==="RESERVED",heldEncounter:str(held?.encounterId)?.toLowerCase()??null,heldPatient:str(held?.patientId)?.toLowerCase()??null,
    meta:{evs:String(m.evs??"CLEAN"),iso:String(m.iso??"NONE"),cohort:String(m.cohort??"ANY"),acuity:String(m.acuity??"STANDARD"),expectedDischarge:String(m.expectedDischarge??"")},
    metaRevision:Number(x.metaRevision)||0};}):"unread"}));});
  return()=>c.abort();},[occupancy.data,boardTick]);
 const bedPatients=Object.values(boards).flatMap(b=>b==="unread"?[]:b.map(x=>x.patientId)).filter((x):x is string=>!!x&&UUID.test(x)).map(x=>x.toLowerCase());
 const who=usePatientIdentities([...visits.map(v=>v.patientId),...bedPatients]);
 const same=sameNames([...visits.map(v=>v.patientId),...bedPatients],id=>who[id]);
 const [tab,setTab]=useState<Tab>(initialTab),[q,setQ]=useState(""),[sub,setSub]=useState(initialSub);
 const [drawer,setDrawer]=useState<{kind:"stay";v:Visit}|{kind:"bed";ward:string;b:BedRow}|{kind:"admit"}|{kind:"transfer"|"discharge";v:Visit}|{kind:"letter";v:Visit;condition:string;summary:string;follow:string}|{kind:"death"}|null>(null);
 // Every minute; the beds and places follow the lists. Never behind an open drawer or one of the forms of the other pages.
 useAutoRefresh(()=>{setStayTick(n=>n+1);setRoundTick(n=>n+1);},!drawer&&sub===0,60_000);
 const [bedPatient,setBedPatient]=useState(""),[bedEncounter,setBedEncounter]=useState(""),[bedReleaseReason,setBedReleaseReason]=useState("DISCHARGED");
 // A reserved bed opens on the admission it is held for, so "Admit to this bed" needs no second choice.
 useEffect(()=>{const b=drawer?.kind==="bed"?drawer.b:null;setBedPatient(b?.heldPatient??"");setBedEncounter(b?.heldEncounter??"");},[drawer?.kind==="bed"?(drawer as {b?:BedRow}).b?.bedId:""]);
 // Drawer commands (note draft, directed task, transfer, discharge, admission request): the
 // stay drawers' own state, kept per drawer opening and cleared when the drawer changes.
 const [noteText,setNoteText]=useState(""),[drawerMsg,setDrawerMsg]=useState(""),[drawerError,setDrawerError]=useState(""),[drawerBusy,setDrawerBusy]=useState(false);
 const [showTask,setShowTask]=useState(false),[taskWhat,setTaskWhat]=useState(""),[taskTo,setTaskTo]=useState(""),[taskDue,setTaskDue]=useState(""),[taskPri,setTaskPri]=useState("ROUTINE"),[taskPolicy,setTaskPolicy]=useState("");
 const [policies,setPolicies]=useState<{rows:Record<string,unknown>[];failed:boolean}|null>(null);
 const [transferWard,setTransferWard]=useState(""),[disCondition,setDisCondition]=useState("Improved"),[disSummary,setDisSummary]=useState(""),[disFollow,setDisFollow]=useState(""),[disAuthority,setDisAuthority]=useState("");
 const [admitPatient,setAdmitPatient]=useState(""),[admitEncounter,setAdmitEncounter]=useState(""),[admitReason,setAdmitReason]=useState(""),[admitWard,setAdmitWard]=useState("");
 const encounters=useRef(commandLedger()).current;
 const taskCmds=useRef(commandIds(uuidV4)).current;
 /** Follow-ups already booked by a discharge on this page: pressing Sign discharge again for the ward makes no second one. */
 const followsBooked=useRef(new Set<string>()).current;
 useEffect(()=>{setNoteText("");setDrawerMsg("");setDrawerError("");setShowTask(false);setTaskWhat("");setTaskTo("");setTaskDue("");setDisSummary("");setDisFollow("");setDisAuthority("");setTransferWard("");},[drawer]);
 useEffect(()=>{let live=true;void readTwice(()=>nursingCall("GET","policies"),{stopped:()=>!live}).then(r=>{if(!live)return;const p=r.ok?r.data.policies:null;
  setPolicies(Array.isArray(p)?{rows:p.filter(x=>x&&typeof x==="object"&&(x as Record<string,unknown>).status==="ACTIVE") as Record<string,unknown>[],failed:false}:{rows:[],failed:true});});
  return()=>{live=false;};},[]);
 const activePolicies=policies?.rows??[];
 /** A note already saved whose round was not recorded yet: pressing again sends only what is missing, never a second note. */
 const roundOwed=useRef(new Map<string,string>()).current;
 const saveRoundNote=async(v:Visit)=>{
  if(!noteText.trim()){setDrawerError(t.writeNoteFirst);return;}
  setDrawerBusy(true);setDrawerError("");setDrawerMsg("");
  const owed=v.encounterId+"|"+noteText.trim();let note=roundOwed.get(owed);
  if(!note){
   const r=await createNoteDraft(v.patientId,v.encounterId,noteText.trim(),encounters);
   if(!r.ok){setDrawerBusy(false);setDrawerError(refusedWith(t.refused,r.code,refusedWords(r.code,lang)));return;}
   note=r.noteId;roundOwed.set(owed,note);
  }
  // V1176: the stay counts as seen today. The round names the note; the text stays in the visit.
  const key="doctor-round|"+note,id=encounters.id(key);
  const m=await bff("beds","POST","doctor-round/"+v.encounterId,{body:{commandId:id,patientId:v.patientId,noteId:note},idempotencyKey:id});
  setDrawerBusy(false);
  if(!m.ok){setDrawerError(refusedWith(t.roundNotMarked,m.error,refusedWords(m.error,lang)));return;}
  encounters.done(key);roundOwed.delete(owed);
  setDrawerMsg(t.noteSaved);setNoteText("");setRoundTick(n=>n+1);};
 const assignTask=async(v:Visit)=>{
  const policy=activePolicies.length===1?activePolicies[0]:activePolicies.find(p=>String(p.policyId)===taskPolicy);
  const req=directedTaskRequest({scope:"patient",ward:"",encounter:v.encounterId,patient:v.patientId,
   policy:policy?{categorySystem:String(policy.categorySystem??""),categoryCode:String(policy.categoryCode??"")}:null,
   categoryDisplay:taskWhat.trim().slice(0,200),description:taskWhat,instructions:"",priority:taskPri,
   dueAt:taskDue?facilityInputToIso(taskDue,facility.timeZone||undefined):"",assignee:taskTo});
  if(!req.ok){setDrawerError(policies?.failed?t.policyDown:!activePolicies.length?t.noPolicy:t.needTask);return;}
  setDrawerBusy(true);setDrawerError("");setDrawerMsg("");
  const r=await nursingCall("POST",req.route,{commandId:taskCmds.id("create",req),...req.body});
  setDrawerBusy(false);
  if(!r.ok){setDrawerError(refusedWith(t.refused,r.error,refusal(r.error,lang,serverMessage)));return;}
  taskCmds.done("create",req);
  setDrawerMsg(t.taskSaved.replace("{n}",staff.find(taskTo)?.displayName??"—"));setShowTask(false);setTaskWhat("");};
 const transferCmd=async(v:Visit,operation:string,inputs:Record<string,string>,okWords:string)=>{
  setDrawerBusy(true);setDrawerError("");setDrawerMsg("");
  const r=await adtCommand(v.patientId,v.encounterId,operation,inputs,encounters);
  setDrawerBusy(false);
  if(!r.ok){setDrawerError(refusedWith(t.refused,r.code,refusedWords(r.code,lang)));return;}
  freshBoards();setDrawerMsg(okWords);};
 /** Drawn "Admit a patient": the request itself, then the ward asked and the reason for the waiting list. A second press sends only what is missing. */
 const requestAdmission=async()=>{
  if(!admitPatient||!admitEncounter){setDrawerError(t.needPatientStay);return;}
  if((occupancy.data??[]).length>0&&!admitWard){setDrawerError(t.needWard);return;}
  if(!admitReason.trim()){setDrawerError(t.reason);return;}
  setDrawerBusy(true);setDrawerError("");setDrawerMsg("");
  try{
   const summary=await readEncounterSummary(admitPatient,admitEncounter);
   if(!("revision" in summary)){setDrawerError(t.refused+refusedWords(summary.code,lang));return;}
   if(!summary.adt?.admissionRequested){
    const r=await adtCommand(admitPatient,admitEncounter,"encounter.request_admission",{reason:admitReason.trim()},encounters);
    if(!r.ok){setDrawerError(refusedWith(t.refused,r.code,refusedWords(r.code,lang)));return;}
   }
   const sent=await sendAdmissionDetails({patientId:admitPatient,encounterId:admitEncounter},admitWard,admitReason,encounters);
   if(!sent.ok){setDrawerError(refusedWith(t.detailsNotSent,sent.code,refusedWords(sent.code,lang)));return;}
   setDrawerMsg(t.admissionRequested);
  }finally{setDrawerBusy(false);}};
 /** Signs the discharge, proposes its outcome to the ward (the bed is freed when it is confirmed; the doctor may confirm it unless the hospital asks for a second person) and books the follow-up. Each step
  *  already done is skipped, so pressing again after a failure sends only what is missing. */
 /** The plan the service keeps: the summary whole, the condition and the follow-up date. The box says how much room the summary has. */
 const condWord=disCondition==="Improved"?t.improved:disCondition==="Unchanged"?t.unchanged:t.against;
 const planParts={summaryLabel:t.planFold,conditionLabel:t.condition,condition:condWord,followLabel:t.fuDate,follow:disFollow},summaryRoom=dischargeSummaryRoom(planParts);
 const signDischarge=async(v:Visit)=>{
  if(!disSummary.trim()){setDrawerError(t.dischargeSummaryFirst);return;}
  const long=tooLong(lang,t.summary,disSummary.trim(),summaryRoom);if(long){setDrawerError(long);document.getElementById("ip-ds")?.focus();return;}
  if(!disAuthority.trim()){setDrawerError(t.needAuthority);return;}
  if(disFollow&&disFollow<facilityToday()){setDrawerError(t.followPast);return;}
  if(!(await confirmAccessible(t.confirmDischarge,lang,{title:t.discharge,confirmLabel:t.sign,tone:"primary"})))return;
  setDrawerBusy(true);setDrawerError("");setDrawerMsg("");
  const summary=await readEncounterSummary(v.patientId,v.encounterId);
  if(!("revision" in summary)){setDrawerBusy(false);setDrawerError(t.refused+refusedWords(summary.code,lang));return;}
  const against=disCondition==="Against advice",why=condWord+": "+disSummary.trim();
  // Leaving against advice is proposed while the visit is still open (the bed service refuses it on a closed one).
  if(against&&summary.stage!=="DISCHARGED"){
   const left=await proposeStayOutcome(v,"LEFT_AGAINST_ADVICE",why,encounters);
   if(!left.ok){setDrawerBusy(false);setDrawerError(refusedWith(t.refused,left.code,refusedWords(left.code,lang)));return;}
  }
  if(summary.stage==="ACTIVE"){
   const planned=await adtCommand(v.patientId,v.encounterId,"encounter.submit_discharge_plan",{plan:dischargePlan({...planParts,summary:disSummary})},encounters);
   if(!planned.ok){setDrawerBusy(false);setDrawerError(refusedWith(t.refused,planned.code,refusedWords(planned.code,lang)));return;}
  }
  if(summary.stage!=="DISCHARGED"){
   const r=await adtCommand(v.patientId,v.encounterId,"encounter.authorize_discharge",{authority:disAuthority.trim()},encounters);
   if(!r.ok){setDrawerBusy(false);setDrawerError(refusedWith(t.refused,r.code,refusedWords(r.code,lang)));return;}
  }
  // The follow-up date goes into the ward's discharge plan, which the person who authorises reads; while the patient still holds the bed.
  if(disFollow){
   const noted=await sendDischargeFollowUp(v,disFollow,encounters);
   if(!noted.ok){setDrawerBusy(false);setDrawerError(refusedWith(t.refused,noted.code,refusedWords(noted.code,lang)));return;}
  }
  if(!against){
   const told=await proposeStayOutcome(v,"DISCHARGED",why,encounters);
   if(!told.ok){setDrawerBusy(false);setDrawerError(refusedWith(t.wardNotTold,told.code,refusedWords(told.code,lang)));return;}
  }
  // The outcome is confirmed at once and the bed is free. It waits on the ward's list only where the hospital asks for a second person.
  const end=await confirmStayOutcome(v,encounters);
  if(!end.ok&&!end.waiting){setDrawerBusy(false);setDrawerError(refusedWith(t.bedNotFreed,end.code,refusedWords(end.code,lang)));return;}
  if(disFollow&&!followsBooked.has(v.encounterId)){
   const follow=await askFollowUp(v.patientId,disFollow,t.afterDischarge,encounters);
   if(!follow.ok){setDrawerBusy(false);setDrawerError(refusedWith(t.followNotBooked,follow.code,refusedWords(follow.code,lang)));return;}
   followsBooked.add(v.encounterId);
  }
  setDrawerBusy(false);
  // The lists behind the form are read again: the stay is no longer "Seen today" but signed, or gone with its bed.
  freshBoards();
  setDrawerMsg((end.ok?t.dischargedDone:t.discharged)+(!end.ok&&isDischargeWait(end.code)?" "+serverMessage(end.code,lang):"")+(disFollow?" "+t.dischargedFollow:""));};
 const bedBusyRef=useRef(false);
 /** Whether the service holds the bed for another visit now: it may have been reserved since the page was read. Without an answer, as shown. */
 const heldNow=async(b:BedRow,encounter:string)=>{
  const ward=Object.keys(boards).find(id=>{const list=boards[id];return list!=="unread"&&list.some(x=>x.bedId===b.bedId);});
  const r=ward?await bff<{beds:{bedId:string;reservation?:{encounterId:string}|null}[]}>("beds","GET","board/"+ward):null;
  const now=r?.ok?r.data.beds.find(x=>x.bedId===b.bedId):undefined;
  return heldForAnother(now??{reservation:b.heldEncounter?{encounterId:b.heldEncounter}:null},encounter);
 };
 /** Admit to this bed: reserved first when needed, in the same press. The rules are those of the bed board (lib/beds/place-in-bed.mjs):
  *  a reservation made here is released when the placing is refused, never after a lost reply; one command id until the service answers. */
 const bedAssign=async(b:BedRow)=>{
  if(!bedPatient||!bedEncounter){setDrawerError(t.needPatientStay);return;}
  if(bedBusyRef.current)return;bedBusyRef.current=true;setDrawerBusy(true);setDrawerError("");setDrawerMsg("");
  const patient=bedPatient.toLowerCase(),encounter=bedEncounter.toLowerCase(),key=["assign",b.bedId,encounter,patient].join("|");
  try{
   const r=await placeInBed({
    held:()=>heldNow(b,encounter),
    place:async()=>{
     const p=await bff("beds","POST","assign/"+b.bedId,{body:{commandId:encounters.id(key),encounterId:encounter,patientId:patient}});
     if(p.ok||(p.status>=400&&p.status<500&&p.status!==401))encounters.done(key);
     return {ok:p.ok,status:p.status,code:p.ok?"":p.error};
    },
    reserve:async()=>{
     const kept=await adtCommand(patient,encounter,"encounter.propose_bed",{bedId:b.bedId},encounters);
     return kept.ok?{why:"",revision:kept.revision}:{why:refusedWith(t.refused,kept.code,refusedWords(kept.code,lang))};
    },
    release:async revision=>{
     if(revision===undefined)return "unavailable";
     const freed=await adtCommand(patient,encounter,"encounter.release_bed_proposal",{},encounters,revision);
     return freed.ok?"":freed.code;
    }});
   if(r.ok){freshBoards();setDrawerMsg(t.bedAssigned);return;}
   const kept=r.reservation==="released"?t.placeReleased:r.reservation==="kept"?t.placeKept:"";
   setDrawerError([r.why||(r.code==="bed_reserved"?t.heldOther:refusedMessage(t.refused,r.code,lang)),kept].filter(Boolean).join(" "));
   if(kept||r.code==="bed_reserved")freshBoards();
  }finally{bedBusyRef.current=false;setDrawerBusy(false);}
 };
 const bedReserve=async(b:BedRow)=>{
  if(!bedPatient||!bedEncounter){setDrawerError(t.needPatientStay);return;}
  if(bedBusyRef.current)return;bedBusyRef.current=true;setDrawerBusy(true);setDrawerError("");setDrawerMsg("");
  try{
   if(await heldNow(b,bedEncounter)){setDrawerError(t.heldOther);freshBoards();return;}
   const r=await adtCommand(bedPatient,bedEncounter,"encounter.propose_bed",{bedId:b.bedId},encounters);
   if(!r.ok){setDrawerError(refusedWith(t.refused,r.code,refusedWords(r.code,lang)));return;}
   freshBoards();setDrawer(null);say(t.bedReserved);
  }finally{bedBusyRef.current=false;setDrawerBusy(false);}
 };
 /** After a change of a bed or a transfer: the boards, the doctor's stays and their places are read again. */
 const freshBoards=()=>{invalidateRequests("/api/beds/proxy/board/");invalidateRequests("/api/beds/proxy/placement/");setBoardTick(n=>n+1);setStayTick(n=>n+1);};
 /** Release of a reserved bed: ends the reservation on the visit it is held for. The service checks the right, the stage and the revision. */
 const bedUnreserve=async(b:BedRow)=>{
  if(!b.heldPatient||!b.heldEncounter){setDrawerError(t.unknown);return;}
  if(!(await confirmAccessible(t.release+": "+t.bedWord.replace("{b}",b.bed)+"?",lang,{title:t.release,confirmLabel:t.release})))return;
  setDrawerBusy(true);setDrawerError("");setDrawerMsg("");
  const r=await adtCommand(b.heldPatient,b.heldEncounter,"encounter.release_bed_proposal",{},encounters);
  setDrawerBusy(false);
  if(!r.ok){setDrawerError(refusedWith(t.refused,r.code,refusedWords(r.code,lang)));return;}
  freshBoards();setDrawer(null);say(t.reservationEnded);};
 const [bedWait,setBedWait]=useState<{assignment:string;code:DischargeWaitCode}|null>(null);
 /** One command id per release: pressing again after a lost reply replays it. */
 const releaseIds=useRef(intentIds()).current;
 const bedRelease=async(b:BedRow,ground?:WithoutPayment)=>{
  if(!b.assignmentId){setDrawerError(t.unknown);return;}
  if(!(await confirmAccessible(t.release+": "+t.bedWord.replace("{b}",b.bed)+"?",lang,{title:t.release,tone:"danger"})))return;
  if(bedBusyRef.current)return;bedBusyRef.current=true;setDrawerBusy(true);setDrawerError("");setDrawerMsg("");
  const body={reason:bedReleaseReason,...(ground?{withoutPayment:ground}:{})},intent=JSON.stringify([b.assignmentId,body]);
  const r=await bff("beds","POST","release/"+b.assignmentId,{body:{commandId:releaseIds.id(intent),...body}});
  releaseIds.settle(intent,r.status);
  bedBusyRef.current=false;setDrawerBusy(false);setBedWait(!r.ok&&isDischargeWait(r.error)?{assignment:b.assignmentId,code:r.error}:null);
  if(!r.ok){setDrawerError(refusedWith(t.refused,r.error,refusedWords(r.error,lang)));return;}
  freshBoards();setDrawer(null);say(t.bedReleased);};
 const bedNeedsCleaning=async(b:BedRow,evs:"DIRTY"|"CLEAN"="DIRTY")=>{
  if(bedBusyRef.current)return;bedBusyRef.current=true;setDrawerBusy(true);setDrawerError("");setDrawerMsg("");
  const r=await bff<{bedId:string;metaRevision:number;meta:BedMeta}>("beds","POST","bed-meta/"+b.bedId,{body:{expectedRevision:b.metaRevision,...b.meta,evs}});
  bedBusyRef.current=false;setDrawerBusy(false);
  if(!r.ok){setDrawerError(refusedWith(t.refused,r.error,refusedWords(r.error,lang)));return;}
  freshBoards();setDrawer(null);say(evs==="CLEAN"?t.bedCleanDone:t.bedCleanMarked);};
 const ready=mine.phase==="ready";
 /** A new hospital has no ward yet: that is said with who sets it up, never shown as an empty page. */
 const noWards=occupancy.phase==="ready"&&!(occupancy.data??[]).length;
 const wardNote=noWards?<p className={cx.note} role="status">{t.noWards}</p>:occupancy.phase!=="ready"?<Unread phase={occupancy.phase} lang={lang} what={t.whatBeds}/>:null;
 const planned=visits.filter(v=>v.stage!=="ACTIVE");
 /** Seen on the hospital's day; null when the rounds or the hospital's time zone are not known. */
 const seenToday=(v:Visit):boolean|null=>{if(rounds.phase!=="ready"||!rounds.data)return null;const at=rounds.data[v.encounterId];if(!at)return false;const day=facilityDayOf(at);return day===null?null:day===facilityToday();};
 const seen=visits.map(seenToday),toSee=ready&&!seen.includes(null)?seen.filter(x=>x===false).length:null;
 const freeBeds=occupancy.phase==="ready"?(occupancy.data??[]).reduce((n,w)=>n+w.free,0):null;
 const where=(v:Visit)=>{const p=places[v.encounterId];return p===undefined?"…":p==="unread"?t.unknown:p===null?t.noBed:[p.ward,p.bed].filter(Boolean).join(" · ");};
 const name=(id:string)=>patientLabel(who[id]?{...who[id],age:null}:undefined,lang);
 const list=(tab==="discharges"?planned:visits).filter(v=>matches(q,name(v.patientId),where(v)));
 const kind=bedKind,allBeds=Object.values(boards).flatMap(b=>b==="unread"?[]:b);
 const counts={occupied:0,free:0,reserved:0,cleaning:0,out:0};for(const b of allBeds)counts[kind(b)]++;
 // The totals are shown once every ward is read; a part of the wards never passes for the whole hospital.
 const wardReads=(occupancy.data??[]).map(w=>boards[w.wardId]),bedCount=(n:number)=>wardReads.includes("unread")?"—":wardReads.some(b=>b===undefined)?"…":String(n);
 const byWard=new Map<string,number>();for(const v of visits){const p=places[v.encounterId];if(p&&p!=="unread"&&p.ward)byWard.set(p.ward,(byWard.get(p.ward)??0)+1);}
 const tasksMine=useJsonRead<Record<string,unknown>[]>(sub===1?"/api/nursing/proxy/my-tasks?limit=100":null,pTasks);
 const tasksGiven=useJsonRead<Record<string,unknown>[]>(sub===1?"/api/nursing/proxy/tasks-assigned-by-me?limit=100":null,pTasks);
 const staff=useStaffDirectory();
 const taskWho=usePatientIdentities([...(tasksMine.data??[]),...(tasksGiven.data??[])].map(x=>String(x.patientId??"").toLowerCase()).filter(x=>UUID.test(x)));
 // The doctor who opens the discharge is proposed as the one who authorises it; the field stays theirs to change.
 const me=useCurrentStaff(),myName=staff.entries.find(x=>me&&x.userRef?.toLowerCase()===me.toLowerCase())?.displayName??"";
 useEffect(()=>{if(drawer?.kind==="discharge"&&myName)setDisAuthority(a=>a||myName);},[drawer,myName]);
 const sname=(ref:unknown)=>typeof ref==="string"?staff.find(ref)?.displayName??"—":"—";
 const taskState=(x:Record<string,unknown>)=>["PERFORMED","REVIEWED","CHECKED","VERIFIED"].includes(String(x.status??"").toUpperCase())?<Pill tone="ok">{t.doneW}</Pill>:x.overdue===true?<Pill tone="urg">{t.lateW}</Pill>:<Pill tone="warn">{t.dueW}</Pill>;
 /** A patient on paper: the name with the record number. */
 const paperWho=(p:(typeof who)[string]|undefined)=>({text:patientLabel(p?{...p,age:null}:undefined,lang),strong:true,note:p?.number||null});
 const wired={
  1:(q:string)=>{const rows=[...(tasksMine.data??[]).map(x=>({x,mine:true})),...(tasksGiven.data??[]).map(x=>({x,mine:false}))];const pid=(x:Record<string,unknown>)=>String(x.patientId??"").toLowerCase();
   return {phase:tasksMine.phase==="ready"||tasksGiven.phase==="ready"?"ready" as const:tasksMine.phase,what:t.tasksWhat,
    paper:()=>({warnings:[(tasksMine.phase!=="ready"||tasksGiven.phase!=="ready")&&(lang==="fr"?"Liste incomplète : une partie des affectations n’a pas pu être lue.":"Not the whole list: part of the assignments could not be read.")],
     rows:rows.filter(({x})=>matches(q,String(x.description??""),taskWho[pid(x)]?.name)).map(({x,mine})=>{const done=["PERFORMED","REVIEWED","CHECKED","VERIFIED"].includes(String(x.status??"").toUpperCase());
      return [String(x.description??x.categoryDisplay??"—"),UUID.test(pid(x))?paperWho(taskWho[pid(x)]):null,mine?sname(x.assignedBy):t.me,mine?t.me:sname(x.assignedTo),typeof x.dueAt==="string"?showTime(x.dueAt):null,
       done?t.doneW:x.overdue===true?{text:t.lateW,tone:"urgent" as const}:t.dueW];})}),
    rows:rows.filter(({x})=>matches(q,String(x.description??""),taskWho[pid(x)]?.name)).map(({x,mine})=><tr key={String(x.taskId)}>
    <td>{String(x.description??x.categoryDisplay??"—")}</td><td>{UUID.test(pid(x))?<PatientWho who={taskWho[pid(x)]} lang={lang}/>:"—"}</td>
    <td>{mine?sname(x.assignedBy):t.me}</td><td>{mine?t.me:sname(x.assignedTo)}</td><td>{typeof x.dueAt==="string"?showTime(x.dueAt):"—"}</td><td>{taskState(x)}</td>
    <td><span data-row-actions=""><Btn primary icon={ArrowRight} href={screenPath("M10-S03")}>{t.open}</Btn></span></td></tr>)};},
  2:(q:string)=>({phase:occupancy.phase,what:t.whatBeds,
   paper:()=>({warnings:[(occupancy.data??[]).some(w=>!Array.isArray(boards[w.wardId]))&&(lang==="fr"?"Liste incomplète : les lits d’un ou de plusieurs services n’ont pas été lus.":"Not the whole list: the beds of one or more wards were not read.")],
    rows:(occupancy.data??[]).flatMap(w=>{const b=boards[w.wardId];return Array.isArray(b)?b.map(x=>({w,x})):[];})
     .filter(({w,x})=>matches(q,w.name,x.bed,x.patientId?who[x.patientId.toLowerCase()]?.name:null))
     .map(({w,x})=>[(w.name||w.ward)+" · "+t.bedWord.replace("{b}",x.bed),x.patientId&&UUID.test(x.patientId)?paperWho(who[x.patientId.toLowerCase()]):null,x.assignedAt?showTime(x.assignedAt):null,
      ({occupied:t.occupied,free:t.free,reserved:t.reserved,cleaning:t.cleaning,out:t.out} as const)[kind(x)]])}),
   rows:(occupancy.data??[]).flatMap(w=>{const b=boards[w.wardId];return Array.isArray(b)?b.map(x=>({w,x})):[];})
   .filter(({w,x})=>matches(q,w.name,x.bed,x.patientId?who[x.patientId.toLowerCase()]?.name:null)).map(({w,x})=><tr key={x.bedId}>
    <td><BedMark/>{(w.name||w.ward)+" · "+t.bedWord.replace("{b}",x.bed)}</td><td>{x.patientId&&UUID.test(x.patientId)?<PatientWho who={who[x.patientId.toLowerCase()]} lang={lang}/>:"—"}</td>
    <td>{x.assignedAt?showTime(x.assignedAt):"—"}</td><td>{({occupied:t.occupied,free:t.free,reserved:t.reserved,cleaning:t.cleaning,out:t.out} as const)[kind(x)]}</td>
    <td><span data-row-actions=""><Btn primary icon={ArrowRight} onClick={()=>{setSub(0);setDrawer({kind:"bed",ward:w.name||w.ward,b:x});}}>{t.open}</Btn></span></td></tr>)}),
 };
 // Read before the early return below: a hook that is sometimes skipped makes the page fail when Admission or Transfer is opened.
 const dx=useStayDiagnoses(visits.map(v=>v.encounterId)),theatreOn=useModuleOn("M14");
 if(sub>0)return <Page data-drawn-doctor="inpatients-other"><GenericDrawn item={{en:"Inpatients",fr:"Hospitalisés"}} icon={Bed} screens={INPATIENT_SCREENS} sub={sub} onSub={setSub} lang={lang} wired={wired}>{sub===3?<AdmissionAssessmentDrawn lang={lang}/>:sub===4?<TransferCoordinationDrawn lang={lang}/>:undefined}</GenericDrawn><div className={cx.end}/></Page>;
 const dxText=(id:string)=>{const d=dx[id];return d===undefined||d==="reading"?"…":d==="unread"?<small>{t.dxUnread}</small>:d.length?d.join("; "):t.dxNone;};
 const BEDWORD={occupied:t.occupied,free:t.free,reserved:t.reserved,cleaning:t.cleaning,out:t.out},BEDLINE={free:t.readyFor,reserved:t.heldFor,cleaning:t.beingCleaned,out:t.outLine,occupied:""};
 return <Page data-drawn-doctor="inpatients">
  {/* Page actions belong in the heading row, one size, the main one last at the right. */}
  <Head icon={Bed} title={t.title} line={t.line} id="ip-title" actions={<>
   {tab==="beds"?<PrintListLink list="beds" className={cx.sm}/>:<PrintRowsButton lang={lang} className={cx.sm} disabled={!ready||!list.length} make={()=>({title:t.title,filters:[tab==="discharges"?t.discharges:t.mine,searchedFor(q,lang)],
    cols:[t.bed,t.patient,t.mrn,t.day,t.diagnosis,lang==="fr"?"État":"State"],
    rows:list.map(v=>{const d=dx[v.encounterId];return [where(v),{text:name(v.patientId),strong:true},v.recordNumber||who[v.patientId]?.number||null,daysSince(v.startedAt,now)??null,Array.isArray(d)?d.length?d.join("; "):t.dxNone:d==="unread"?t.dxUnread:null,
     v.stage==="DISCHARGED"?t.signedInBed:v.stage==="DISCHARGE_PLANNED"?t.planned:seenToday(v)?t.seenToday:t.active];})})}/>}
   <Btn icon={BedDouble} href={screenPath("M04-S08")}>{t.wardRound}</Btn>{theatreOn&&<Btn icon={Scissors} href={screenPath("M14-S01")}>{t.theatre}</Btn>}<Btn icon={FileBadge} onClick={()=>setDrawer({kind:"death"})}>{t.death}</Btn>
   <Btn icon={Bed} onClick={()=>setSub(3)}>{t.admitTransfer}</Btn><Btn icon={LogOut} onClick={()=>setTab("discharges")}>{t.discharge}</Btn>
   <Btn primary icon={Bed} onClick={()=>setDrawer({kind:"admit"})}>{t.admit}</Btn>
   <PageMore lang={lang} items={[{key:"transfer",icon:ArrowRightLeft,label:t.transferPatient,onClick:()=>setSub(4)},{key:"assignments",icon:Users,label:t.assignments,onClick:()=>setSub(1)},{key:"beds",icon:Bed,label:t.bedBoard,onClick:()=>setSub(2)}]}/></>}/>
  <Tiles label={t.tiles} items={[
   {key:"mine",icon:Users,label:t.mine,value:ready?visits.length:null,why:t.what},
   {key:"see",icon:ClipboardCheck,label:t.toSee,value:toSee,why:t.seeWhy},
   {key:"dis",icon:DoorOpen,label:t.dischargesPlanned,value:ready?planned.length:null,why:t.what},
   {key:"free",icon:Bed,label:t.freeBeds,value:freeBeds,why:t.whatBeds}]}/>
  <Tabs variant="screens" idPrefix="ip" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"mine",label:t.mine,icon:User,count:ready?visits.length:null},{key:"beds",label:t.wardBeds,icon:Bed},{key:"discharges",label:t.discharges,icon:LogOut,count:ready?planned.length:null}]}/>
  <Panel idPrefix="ip" active={tab}>
   {tab==="beds"?<>
    <Unread phase={occupancy.phase} lang={lang} what={t.whatBeds}/>
    {noWards&&<p className={cx.empty} role="status">{t.noWards}</p>}
    {occupancy.phase==="ready"&&!noWards&&<><div className={cx.bar}>
     <span className={cx.pill+" "+cx.rou}><Ic icon={BedDouble}/>{t.occupied}: {bedCount(counts.occupied)}</span><span className={cx.pill+" "+cx.ok}><Ic icon={Bed}/>{t.free}: {bedCount(counts.free)}</span>
     <span className={cx.pill+" "+cx.warn}><Ic icon={Bookmark}/>{t.reserved}: {bedCount(counts.reserved)}</span><span className={cx.pill+" "+cx.grey}><Ic icon={SprayCan}/>{t.cleaning}: {bedCount(counts.cleaning)}</span>
     {counts.out>0&&<span className={cx.pill+" "+cx.grey}><Ic icon={Ban}/>{t.out}: {bedCount(counts.out)}</span>}</div>
     {(occupancy.data??[]).map(w=>{const beds=boards[w.wardId];return <div key={w.wardId} className={cx.gap10+" "+cx.wardBlock}>
      <Card icon={Building2} title={w.name||w.ward} id={"ip-w-"+w.wardId}>
       {beds===undefined?<Unread phase="reading" lang={lang} what={t.whatBeds}/>:beds==="unread"?<Unread phase="failed" lang={lang} what={w.name}/>:
        <div className={cx.beds}>{beds.map(b=>{const k=kind(b),pid=(b.patientId??"").toLowerCase();return <button key={b.bedId} type="button" className={cx.bedTile} data-kind={k} onClick={()=>setDrawer({kind:"bed",ward:w.name||w.ward,b})}>
         <span className={cx.f+" "+cx.between}><b><Ic icon={k==="occupied"?BedDouble:k==="reserved"?Bookmark:k==="out"?Ban:Bed}/> {t.bedWord.replace("{b}",b.bed)}</b><span className={cx.bedState} data-kind={k}>{BEDWORD[k]}</span></span>
         {k==="occupied"&&UUID.test(pid)?<span className={cx.bedWho}><PatientWho who={who[pid]} lang={lang} line={(lang==="fr"?"Jour ":"Day ")+(daysSince(b.assignedAt,now)??"—")}/></span>:<small className={cx.bedLine}>{BEDLINE[k]}</small>}
        </button>;})}</div>}
      </Card></div>;})}</>}
   </>:<Card icon={User} title={tab==="discharges"?t.discharges:t.mine} id="ip-list-h">
    <ListBar q={q} onQ={setQ} shown={list.length} total={list.length} lang={lang}/>
    <Unread phase={mine.phase} lang={lang} what={t.what}/>
    {ready&&(tab==="discharges"?planned:visits).length===0?<p className={cx.empty}>{tab==="discharges"?t.noneLeaving:t.noneMine}</p>:ready&&<Table lang={lang} caption={t.mine} empty={list.length===0} cols={[{icon:Bed,label:t.bed},{icon:User,label:t.patient},{icon:IdCard,label:t.mrn},{icon:Clock,label:t.day},{icon:ClipboardList,label:t.diagnosis},{icon:HeartPulse,label:t.vitals},{icon:ListChecks,label:t.state},{icon:MousePointerClick,label:t.action}]}>
     {list.map(v=><tr key={v.encounterId}>
      <td>{places[v.encounterId]&&places[v.encounterId]!=="unread"?<BedMark/>:null}{where(v)}</td><td><PatientWho who={who[v.patientId]} lang={lang}/><SameNameNote is={same.get(v.patientId)} lang={lang}/></td>
      <td>{v.recordNumber||who[v.patientId]?.number?v.recordNumber||who[v.patientId]?.number:who[v.patientId]?.loading?"…":<><span aria-hidden="true">—</span><span className={cx.why}>{t.noDetail}</span></>}</td><td>{daysSince(v.startedAt,now)??"—"}</td>
      <td>{dxText(v.encounterId)}</td><td><LatestVitals patientId={v.patientId} encounterId={v.encounterId} lang={lang}/></td>
      <td>{v.stage==="DISCHARGED"?<Pill tone="warn">{t.signedInBed}</Pill>:v.stage==="DISCHARGE_PLANNED"?<Pill tone="warn">{t.planned}</Pill>:seenToday(v)?<Pill tone="ok">{t.seenToday}</Pill>:<Pill tone="rou">{t.active}</Pill>}</td>
      <td><span data-row-actions=""><Btn primary icon={ArrowRight} onClick={()=>setDrawer({kind:"stay",v})}>{t.open}</Btn></span></td>
     </tr>)}
    </Table>}
   </Card>}
  </Panel>
  {ready&&visits.length>0&&<Charts label={t.charts}>
   <Chart icon={Bed} title={t.daysIn}><Bars label={t.daysIn} rows={visits.map((v,i)=>({key:v.encounterId,label:name(v.patientId),value:daysSince(v.startedAt,now)??0,tone:(["navy","blue","green","amber"] as const)[i%4]}))}/></Chart>
   <Chart icon={Building2} title={t.byWard}><Ring word={t.patients} label={t.byWard} rows={[...byWard].map(([w,n],i)=>({key:w,label:w,value:n,tone:(["navy","blue","green","amber"] as const)[i%4]}))}/></Chart>
  </Charts>}
  <div className={cx.end}/>
  {drawer?.kind==="stay"&&<Drawer title={where(drawer.v)} onClose={()=>setDrawer(null)} lang={lang}>
   <PatientWho who={who[drawer.v.patientId]} lang={lang}/><div className={cx.gap10}/>
   <Detail lang={lang} rows={[[t.diagnosis,dxText(drawer.v.encounterId)],[t.day,String(daysSince(drawer.v.startedAt,now)??"—")],[t.vitals,<LatestVitals key="v" patientId={drawer.v.patientId} encounterId={drawer.v.encounterId} lang={lang}/>],[t.nurse,(()=>{const p=places[drawer.v.encounterId];if(p===undefined)return "…";if(p===null)return "—";if(p==="unread"||!p.nurses)return t.unknown;return p.nurses.join(", ")||(lang==="fr"?"Personne n’est affecté":"Nobody is assigned");})()]]}/>
   <div className={cx.gap10}/>
   <Field id="ip-note" label={t.note}><textarea id="ip-note" className={cx.in} placeholder={t.notePh} value={noteText} onChange={e=>setNoteText(e.target.value)}/></Field>
   {showTask&&<><div className={cx.gap10}/>
    <Field id="ip-tw" label={t.taskWhat}><input id="ip-tw" className={cx.in} maxLength={500} value={taskWhat} onChange={e=>setTaskWhat(e.target.value)}/></Field>
    <Field id="ip-tt" label={t.taskTo}><select id="ip-tt" className={cx.in} value={taskTo} onChange={e=>setTaskTo(e.target.value)}>
     <option value="">—</option>{staff.entries.filter(x=>x.userRef).map(x=><option key={x.userRef!} value={x.userRef!}>{x.displayName}</option>)}</select></Field>
    <Field id="ip-td" label={t.taskDue}><DateInput id="ip-td" type="datetime-local" className={cx.in} value={taskDue} onChange={e=>setTaskDue(e.target.value)}/></Field>
    <Field id="ip-tp" label={t.taskPriority}><select id="ip-tp" className={cx.in} value={taskPri} onChange={e=>setTaskPri(e.target.value)}>
     <option value="ROUTINE">{t.routine??"Routine"}</option><option value="URGENT">{t.urgent??"Urgent"}</option><option value="ASAP">ASAP</option><option value="STAT">STAT</option></select></Field>
    {activePolicies.length>1&&<Field id="ip-tk" label={t.taskWhat}><select id="ip-tk" className={cx.in} value={taskPolicy} onChange={e=>setTaskPolicy(e.target.value)}>
     <option value="">—</option>{activePolicies.map(p=><option key={String(p.policyId)} value={String(p.policyId)}>{p.categoryDisplay?String(p.categoryDisplay):stateLabel(p.categoryCode,lang)}</option>)}</select></Field>}
    {!activePolicies.length&&<span className={cx.note} role="status">{policies?.failed?t.policyDown:t.noPolicy}</span>}
   </>}
   {drawerError&&<p role="alert">{drawerError}</p>}{drawerMsg&&<p role="status">{drawerMsg}</p>}
   <Acts>
    <Btn primary icon={Check} busy={drawerBusy} onClick={()=>void saveRoundNote(drawer.v)}>{t.saveRound}</Btn>
    <PatientTaskLink screen="M08-S01" patient={drawer.v.patientId} encounter={drawer.v.encounterId} className={cx.sm}><Ic icon={PillIcon}/>{t.order}</PatientTaskLink>
    {showTask?<Btn icon={ListChecks} busy={drawerBusy} onClick={()=>void assignTask(drawer.v)}>{t.taskAssign}</Btn>
     :<Btn icon={ListChecks} onClick={()=>setShowTask(true)}>{t.task}</Btn>}
    <Btn icon={ArrowRightLeft} onClick={()=>setDrawer({kind:"transfer",v:drawer.v})}>{t.transfer}</Btn>
    <Btn icon={LogOut} onClick={()=>setDrawer({kind:"discharge",v:drawer.v})}>{t.discharge}</Btn>
    <PatientTaskLink screen="M01-S03" patient={drawer.v.patientId} encounter={drawer.v.encounterId} className={cx.sm}><Ic icon={UserRound}/>{t.full}</PatientTaskLink>
   </Acts>
  </Drawer>}
  {drawer?.kind==="bed"&&<Drawer title={drawer.ward+" · "+t.bedWord.replace("{b}",drawer.b.bed)} onClose={()=>setDrawer(null)} lang={lang}>
   <Pill tone={kind(drawer.b)==="reserved"?"warn":kind(drawer.b)==="occupied"?"rou":kind(drawer.b)==="out"?"grey":"ok"}>{BEDWORD[kind(drawer.b)]}</Pill><div className={cx.gap10}/>
   {kind(drawer.b)==="occupied"&&drawer.b.patientId&&drawer.b.assignmentId?<><PatientWho who={who[drawer.b.patientId.toLowerCase()]} lang={lang}/><div className={cx.gap10}/>
    <Field id="ip-brel" label={t.releaseReason}><select id="ip-brel" className={cx.in} value={bedReleaseReason} onChange={e=>setBedReleaseReason(e.target.value)}>
     <option value="DISCHARGED">{t.relDischarge}</option>
     <option value="ASSIGNED_IN_ERROR">{t.relError}</option><option value="DECEASED">{t.relDeceased}</option></select></Field>
    <NotARelease lang={lang} patient={drawer.b.patientId} encounter={drawer.b.encounterId} bed={drawer.b.bed}/>
    {drawerError&&<p role="alert">{drawerError}</p>}{drawerMsg&&<p role="status">{drawerMsg}</p>}
    {bedWait?.assignment===drawer.b.assignmentId&&<PaymentWait lang={lang} code={bedWait.code} busy={drawerBusy} onGoOn={g=>void bedRelease(drawer.b,g)}/>}
    <Acts><Btn red icon={LogOut} busy={drawerBusy} onClick={()=>void bedRelease(drawer.b)}>{t.release}</Btn>
     <Btn icon={SprayCan} busy={drawerBusy} onClick={()=>void bedNeedsCleaning(drawer.b)}>{t.needsCleaning}</Btn></Acts></>
   :kind(drawer.b)==="occupied"?<PatientWho who={drawer.b.patientId?who[drawer.b.patientId.toLowerCase()]:undefined} lang={lang}/>
   :kind(drawer.b)==="out"?<>
    {/* No admission and no reservation here: the bed service refuses both. A place still kept in it can be given back. */}
    <p>{t.outLine}</p>{drawerError&&<p role="alert">{drawerError}</p>}{drawerMsg&&<p role="status">{drawerMsg}</p>}
    {drawer.b.reserved&&<Acts><Btn icon={Bookmark} busy={drawerBusy} onClick={()=>void bedUnreserve(drawer.b)}>{t.release}</Btn></Acts>}</>
   :<>
    <PatientPicker id="ip-bp" lang={lang} label={t.patient} value={bedPatient} onChange={v=>{setBedPatient(v);setBedEncounter("");}}/>
    {bedPatient&&<EncounterPicker id="ip-be" lang={lang} patient={bedPatient} value={bedEncounter} onChange={setBedEncounter}/>}
    {drawerError&&<p role="alert">{drawerError}</p>}{drawerMsg&&<p role="status">{drawerMsg}</p>}
    <Acts><Btn primary icon={Bed} busy={drawerBusy} onClick={()=>void bedAssign(drawer.b)}>{t.admitBed}</Btn>
     {kind(drawer.b)==="reserved"?<Btn icon={Bookmark} busy={drawerBusy} onClick={()=>void bedUnreserve(drawer.b)}>{t.release}</Btn>:<Btn icon={Bookmark} busy={drawerBusy} onClick={()=>void bedReserve(drawer.b)}>{t.reserve}</Btn>}
     {kind(drawer.b)==="cleaning"?<Btn icon={Check} busy={drawerBusy} onClick={()=>void bedNeedsCleaning(drawer.b,"CLEAN")}>{t.cleaningFinished}</Btn>
     :<Btn icon={SprayCan} busy={drawerBusy} onClick={()=>void bedNeedsCleaning(drawer.b)}>{t.needsCleaning}</Btn>}</Acts></>}
  </Drawer>}
  {drawer?.kind==="admit"&&<Drawer title={t.admit} onClose={()=>setDrawer(null)} lang={lang}>
   <PatientPicker id="ip-ap" lang={lang} label={t.patient} value={admitPatient} onChange={v=>{if(v!==admitPatient){setAdmitReason("");setAdmitWard("");}setAdmitPatient(v);setAdmitEncounter("");}}/>
   {admitPatient&&<EncounterPicker id="ip-ae" lang={lang} patient={admitPatient} value={admitEncounter} onChange={setAdmitEncounter}/>}
   <Field id="ip-aw" label={t.ward}><select id="ip-aw" className={cx.in} value={admitWard} onChange={e=>setAdmitWard(e.target.value)}>
    <option value="">—</option>{(occupancy.data??[]).map(w=><option key={w.wardId} value={w.wardId}>{w.name||w.ward}</option>)}</select></Field>
   {wardNote}
   <Field id="ip-ar" label={t.reason}><input id="ip-ar" className={cx.in} maxLength={1000} value={admitReason} onChange={e=>setAdmitReason(e.target.value)}/></Field>
   {drawerError&&<p role="alert">{drawerError}</p>}{drawerMsg&&<p role="status">{drawerMsg}</p>}
   <Acts><Btn primary icon={Bed} busy={drawerBusy} onClick={()=>void requestAdmission()}>{t.request}</Btn></Acts>
  </Drawer>}
  {drawer?.kind==="transfer"&&<Drawer title={t.transfer+" "+name(drawer.v.patientId)} onClose={()=>setDrawer(null)} lang={lang}>
   <PatientWho who={who[drawer.v.patientId]} lang={lang}/><div className={cx.gap10}/>
   <Field id="ip-tw" label={t.toWard}><select id="ip-tw" className={cx.in} value={transferWard} onChange={e=>setTransferWard(e.target.value)}>
    <option value="">—</option>{(occupancy.data??[]).map(w=><option key={w.wardId} value={w.wardId}>{w.name||w.ward}</option>)}</select></Field>
   {wardNote}
   {drawerError&&<p role="alert">{drawerError}</p>}{drawerMsg&&<p role="status">{drawerMsg}</p>}
   <Acts>
    <Btn primary icon={Check} busy={drawerBusy} why={!transferWard?t.toWard:null} onClick={()=>void transferCmd(drawer.v,"encounter.request_transfer",{destinationId:transferWard},t.transferSent)}>{t.doTransfer}</Btn>
    <Btn icon={Check} busy={drawerBusy} onClick={()=>void transferCmd(drawer.v,"encounter.accept_transfer",{},t.transferTaken)}>{t.acceptTransfer}</Btn>
    <Btn icon={Check} busy={drawerBusy} onClick={()=>void transferCmd(drawer.v,"encounter.record_accepted_transfer",{},t.transferDone)}>{t.recordTransfer}</Btn>
    <Btn red icon={X} busy={drawerBusy} onClick={()=>void transferCmd(drawer.v,"encounter.cancel_transfer",{},t.saved)}>{t.cancelTransfer}</Btn>
   </Acts>
  </Drawer>}
  {drawer?.kind==="discharge"&&<Drawer title={t.discharge+" "+name(drawer.v.patientId)} onClose={()=>setDrawer(null)} lang={lang}>
   <PatientWho who={who[drawer.v.patientId]} lang={lang}/><div className={cx.gap10}/>
   {/* What is still open, before the doctor signs. It informs; signing never waits for it. */}
   <OpenOrdersNotice patient={drawer.v.patientId} encounter={drawer.v.encounterId} lang={lang}/><div className={cx.gap10}/>
   <StayOpenWork patient={drawer.v.patientId} encounter={drawer.v.encounterId} lang={lang}/><div className={cx.gap10}/>
   <Field id="ip-dc" label={t.condition}><select id="ip-dc" className={cx.in} value={disCondition} onChange={e=>setDisCondition(e.target.value)}><option value="Improved">{t.improved}</option><option value="Unchanged">{t.unchanged}</option><option value="Against advice">{t.against}</option></select></Field>
   <Field id="ip-ds" label={t.summary}><textarea id="ip-ds" className={cx.in} value={disSummary} aria-describedby="ip-ds-left" aria-invalid={disSummary.trim().length>summaryRoom||undefined} onChange={e=>setDisSummary(e.target.value)}/><small id="ip-ds-left">{leftWords(lang,disSummary.trim().length,summaryRoom)}</small></Field>
   <Field id="ip-dd" label={t.fuDate}><DateInput id="ip-dd" type="date" min={facilityToday()} className={cx.in} value={disFollow} onChange={e=>setDisFollow(e.target.value)}/></Field>
   <Field id="ip-da" label={t.authority}><input id="ip-da" className={cx.in} maxLength={256} autoComplete="off" value={disAuthority} onChange={e=>setDisAuthority(e.target.value)}/></Field>
   {drawerError&&<p role="alert">{drawerError}</p>}{drawerMsg&&<p role="status">{drawerMsg}</p>}
   <Acts><Btn icon={FileBadge} onClick={()=>setDrawer({kind:"letter",v:drawer.v,condition:disCondition,summary:disSummary,follow:disFollow})}>{t.previewLetter}</Btn><Btn primary icon={Check} busy={drawerBusy} onClick={()=>void signDischarge(drawer.v)}>{t.sign}</Btn></Acts>
  </Drawer>}
  {drawer?.kind==="letter"&&<Drawer title={t.letter} onClose={()=>setDrawer(null)} lang={lang} width={860}>
   <PatientWho who={who[drawer.v.patientId]} lang={lang}/><div className={cx.gap10}/>
   <Detail lang={lang} rows={[
    [t.wordWardBed,where(drawer.v)],
    [t.wordStay,(daysSince(drawer.v.startedAt,now)??"—")+" "+t.wordDays],
    [t.wordDestination,drawer.condition==="Against advice"?t.wordAgainst:t.wordHome],
    [t.wordCondition,drawer.condition==="Improved"?t.improved:drawer.condition==="Unchanged"?t.unchanged:t.against],
    [t.wordSummary,drawer.summary.trim()||"—"],
    [t.wordFollow,drawer.follow||"—"],
   ]}/>
   <div className={cx.gap10}/>
   <Acts><Btn icon={X} onClick={()=>setDrawer(null)}>{t.close}</Btn>
    <a className={cx.sm+" "+cx.p} href={dischargeSummaryPrintPath(drawer.v.encounterId,"CONFIRMED",drawer.condition)} target="_blank" rel="noopener"><Ic icon={FileBadge}/>{t.openLetter}</a></Acts>
  </Drawer>}
  {drawer?.kind==="death"&&<DeathRecordDrawn lang={lang} onClose={()=>setDrawer(null)}/>}
  {toast}
 </Page>;
}
/** Death record, as drawn (2-doctor.html): confirmation ticks, cause (Direct / Due to / Underlying), manner, family/next steps,
 *  Sign records the confirmation (V518, AdtWorkflowJdbc.confirmDeath) and frees the bed in the same transaction;
 *  the witness is named and confirms in person (no PIN is taken or stored). "Body transferred to mortuary" puts the body on the
 *  mortuary's list (V1164, death-confirmations/sent-to-mortuary). Mortuary intake still needs its
 *  own independent authority proofs (M27). */
function DeathRecordDrawn({lang,onClose}:{lang:Lang;onClose:()=>void}){
 const t=TEXT[lang];
 const [patient,setPatient]=useState(""),[encounter,setEncounter]=useState("");
 const [t1,setT1]=useState(false),[t2,setT2]=useState(false);
 // The four drawn signs of death; "no signs of life" is sent only when all four are ticked (the existing rule, stricter).
 const [signs,setSigns]=useState({heart:false,breath:false,pupils:false,observed:false}),t3=signs.heart&&signs.breath&&signs.pupils&&signs.observed;
 const [mortuary,setMortuary]=useState(false),[belong,setBelong]=useState(false);
 const [direct,setDirect]=useState(""),[due,setDue]=useState(""),[under,setUnder]=useState(""),[manner,setManner]=useState("NATURAL");
 const [family,setFamily]=useState(""),[nextSteps,setNextSteps]=useState(""),[witness,setWitness]=useState("");
 const [err,setErr]=useState("");
 const intent=useRef<{key:string;id:string}|null>(null);const [saved,setSaved]=useState(""),[busy,setBusy]=useState(false);
 const sign=async()=>{if(busy)return;
  if(!patient||!encounter||!t1||!t2||!t3||!direct.trim()||!witness.trim()){setErr(t.deathTicksNeeded);return;}
  const body={patientId:patient.toLowerCase(),encounterId:encounter.toLowerCase(),identityConfirmed:t1,examined:t2,noSignsOfLife:t3,
   causeDirect:direct.trim(),causeDueTo:due.trim()||null,causeUnderlying:under.trim()||null,manner,familyTold:!!family,
   // One line: the service refuses line breaks here. The two ticks travel as facts of their own (V1164), so the mortuary's list shows the body.
   familyNextSteps:nextSteps.replace(/\s+/g," ").trim()||null,witnessName:witness.trim(),sentToMortuary:mortuary,belongingsListed:belong};
  const key=JSON.stringify(body);const id=intent.current&&intent.current.key===key?intent.current.id:uuidV4();intent.current={key,id};
  setBusy(true);setErr("");
  try{const r=await bff("beds","POST","death-confirmations",{body:{commandId:id,...body},idempotencyKey:id});
   if(!r.ok){setErr(serverMessage(r.error,lang));return;}
   intent.current=null;setSaved(t.deathSaved+(mortuary?" "+t.mortuaryTold:""));
  }finally{setBusy(false);} };
 // The confirmation as typed so far; nothing is saved until "Sign death record", and the paper says so.
 const dead=usePatientIdentities(patient?[patient]:[])[patient];
 const print=()=>printDocument({kind:"document",title:t.deathTitle,warnings:saved?undefined:[t.deathDraft],record:{kind:"DEATH_CONFIRMATION",ref:encounter||null},signs:[{label:lang==="fr"?"Médecin":"Doctor"},{label:t.witness}],
  subject:[[t.deathPatient,dead?.name??"—"],[lang==="fr"?"N° de dossier":"Hospital number",patient?recordNumber(patient):"—"]],
  sections:[{type:"facts",columns:1,rows:[[t.causeDirect,direct||"—"],[t.causeDue,due||"—"],[t.causeUnder,under||"—"],[t.manner,manner==="NATURAL"?t.manNatural:manner==="ACCIDENT"?t.manAccident:manner==="VIOLENCE"?t.manViolence:t.manUnknown],
   [t.confirmation,[signs.heart&&t.signHeart,signs.breath&&t.signBreath,signs.pupils&&t.signPupils,signs.observed&&t.signObserved].filter(Boolean).join(" · ")||"—"],
   [t.witness,witness||"—"],[t.nextSteps,[nextSteps.trim(),family?t.familyTold:"",mortuary?t.toMortuary:"",belong?t.belongings:""].filter(Boolean).join(" · ")||"—"]]}]},lang);
 return <Drawer title={t.deathTitle} onClose={onClose} lang={lang}>
  <PatientPicker id="dr-patient" lang={lang} label={t.deathPatient} value={patient} onChange={v=>{setPatient(v);setEncounter("");}}/>
  {patient&&<EncounterPicker id="dr-encounter" lang={lang} patient={patient} value={encounter} onChange={setEncounter}/>}
  <StayOpenWork patient={patient} encounter={encounter} lang={lang}/>
  <fieldset><legend>{t.confirmation}</legend>
   {([["heart",t.signHeart],["breath",t.signBreath],["pupils",t.signPupils],["observed",t.signObserved]] as const).map(([k,w])=><div key={k}><label><input type="checkbox" checked={signs[k]} onChange={e=>setSigns(v=>({...v,[k]:e.target.checked}))}/> {w}</label><div className={cx.gap10}/></div>)}
  </fieldset>
  <div className={cx.gap10}/>
  <Field id="dr-direct" label={t.causeDirect+" *"}><input id="dr-direct" className={cx.in} maxLength={500} value={direct} onChange={e=>setDirect(e.target.value)}/></Field>
  <Field id="dr-due" label={t.causeDue}><input id="dr-due" className={cx.in} maxLength={500} value={due} onChange={e=>setDue(e.target.value)}/></Field>
  <Field id="dr-under" label={t.causeUnder}><input id="dr-under" className={cx.in} maxLength={500} value={under} onChange={e=>setUnder(e.target.value)}/></Field>
  <Field id="dr-manner" label={t.manner}><select id="dr-manner" className={cx.in} value={manner} onChange={e=>setManner(e.target.value)}>
   <option value="NATURAL">{t.manNatural}</option><option value="ACCIDENT">{t.manAccident}</option><option value="VIOLENCE">{t.manViolence}</option><option value="UNKNOWN">{t.manUnknown}</option></select></Field>
  <label><input type="checkbox" checked={!!family} onChange={e=>setFamily(e.target.checked?"yes":"")}/> {t.familyTold}</label><div className={cx.gap10}/>
  <label><input type="checkbox" checked={mortuary} onChange={e=>setMortuary(e.target.checked)}/> {t.toMortuary}</label><div className={cx.gap10}/>
  <label><input type="checkbox" checked={belong} onChange={e=>setBelong(e.target.checked)}/> {t.belongings}</label><div className={cx.gap10}/>
  <fieldset><legend>{t.idWitness}</legend>
   <label><input type="checkbox" checked={t1} onChange={e=>setT1(e.target.checked)}/> {t.tickId}</label><div className={cx.gap10}/>
   <label><input type="checkbox" checked={t2} onChange={e=>setT2(e.target.checked)}/> {t.tickExamined}</label><div className={cx.gap10}/>
   <Field id="dr-witness" label={t.witness+" *"}><input id="dr-witness" className={cx.in} maxLength={160} autoComplete="off" value={witness} onChange={e=>setWitness(e.target.value)}/></Field>
   <Field id="dr-next" label={t.nextSteps}><textarea id="dr-next" className={cx.in} maxLength={1000} value={nextSteps} onChange={e=>setNextSteps(e.target.value)}/></Field>
   <Btn icon={Eye} onClick={print}>{t.previewDeath}</Btn>
  </fieldset>
  <div className={cx.gap10}/>
  <p className={cx.why}>{t.witnessNote}</p>
  {/* Beside the button: above an open preview the answer was out of sight. */}
  {saved&&<p role="status">{saved}</p>}{err&&<p role="alert">{err}</p>}
  <Acts><Btn icon={X} onClick={onClose}>{t.close}</Btn><Btn primary icon={FileBadge} busy={busy} onClick={sign}>{t.signDeath}</Btn></Acts>
 </Drawer>;
}
export default DoctorInpatients;

/** The latest vital signs of a stay, each measure read to its newest value from the longitudinal record (the chart's own read): "—" when none is recorded, words when a read failed. */
// Oxygen is written as "on room air" or "on oxygen"; the newer of the two is shown.
const VITAL_CODES=[["BP_SYSTOLIC"],["BP_DIASTOLIC"],["HEART_RATE"],["BODY_TEMPERATURE"],["SPO2","SPO2_ROOM_AIR","SPO2_ON_OXYGEN"]] as const;
/** At most this many reads at once for the whole list: each patient takes seven, and a long list used to ask them all in the same second. Software limit, not a hospital choice. */
const readVitals=fewAtOnce(4);
/** What was just read for a stay, so opening its drawer does not read the same seven again. Only complete answers are kept, and for a short time. */
const JUST_READ_MS=20_000,justRead=new Map<string,{at:number;reads:VitalRead[]}>();
function LatestVitals({patientId,encounterId,lang}:{patientId:string;encounterId:string;lang:Lang}){
 const [line,setLine]=useState<string|null>(null);
 useEffect(()=>{
  const c=new AbortController();
  const base="/api/clinical/longitudinal/"+encodeURIComponent(patientId)+"/"+encodeURIComponent(encounterId);
  const kept=justRead.get(base);
  if(kept&&Date.now()-kept.at<JUST_READ_MS){setLine(vitalsLine(kept.reads,lang));return;}
  const get=(address:string):Promise<unknown>=>readVitals(()=>fetch(address,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:c.signal}).then(r=>r.ok?r.json():null));
  void Promise.all(VITAL_CODES.map(codes=>latestReading(base,codes,get).catch(():VitalRead=>({ok:false}))))
   .then(v=>{if(c.signal.aborted)return;if(v.every(r=>r.ok))justRead.set(base,{at:Date.now(),reads:v});setLine(vitalsLine(v,lang));});
  return()=>c.abort();
 },[patientId,encounterId,lang]);
 return <>{line??"…"}</>;
}
