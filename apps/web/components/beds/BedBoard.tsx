"use client";
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {DateInput} from "../ui/DateInput";
import {BedMark} from "../ui/BedMark";
import {PrintListLink} from "../print-lists/PrintListLink";
import {announceQueueChanged} from "../../lib/billing-and-cashier/queue-events";
import {useCurrencyName} from "../../lib/billing-and-cashier/currency-name";
import {formatMinor} from "../../lib/billing-and-cashier/format";
import {uuidV4} from "../../lib/uuid";
import {Activity,AlertTriangle,ArrowRightLeft,Ban,BedDouble,BedSingle,Bookmark,Check,Clock,FileText,LogOut,Pill,Plus,Search,ShieldCheck,UserPlus,Wallet} from "lucide-react";
import {serverMessage,stateLabel,refusedMessage,refusedWith} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {PrintListButton,WardFormButton} from "../wards-maternity/WardDialogs";
import {EncounterPicker,PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {TransferCommandsPanel} from "../encounters/EncounterCommands";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {CareChartLink} from "../care-chart/CareChartLink";
import {WardRecordLink} from "./WardRecordLink";
import {readSavedWard,saveWard} from "../../lib/beds/ward-memory";
import {heldForAnother,oneAtATime,placeInBed,type ReserveAnswer} from "../../lib/beds/place-in-bed.mjs";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {ConfirmDialog,PatientBanner,StateMessage,useConfirmDialog,type TabItem} from "../dashboards/kit";
import {Field,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import Link from "next/link";
import {bff,uuid} from "../../lib/clinical-bff";
import {adtCommand,commandLedger,postEncounterCommand,readEncounterSummary,refusedWords} from "../dashboards/doctor/drawn/encounter-commands";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {projectionNotice,readNotice,type BedProjection} from "../../lib/beds/projection-status";
import {equipmentInfo,resolveWardInfo} from "../../lib/beds/ward-directory";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {CensusPanel,DispositionPanel} from "./AdtPanel";
import {WardAdminPanel} from "./WardAdminPanel";
import {useMayRead,useModuleOn} from "../../lib/app-shell/viewer-access";
import {WardRoundsPanel} from "./WardRoundsPanel";
import {DetailPanel} from "../ui/DetailPanel";
import act from "../shared-pickers/actions.module.css";
import bb from "./bed-board.module.css";
import {PaymentWait} from "./PaymentWait";
import {NotARelease} from "./NotARelease";
import {askedRelease,stillThere,type AskedRelease} from "../../lib/beds/release-question";
import {isDischargeWait,type DischargeWaitCode} from "../../lib/beds/discharge-payment.mjs";
import {ChartCard,ChartGrid,PrintRow,drawnStyles} from "../nursing/NursePage";
import {InpatientCarePlans,useStayPlans} from "../nursing/NurseInpatientExtras";
import {toCheckToday} from "../nursing/ward-round.mjs";
import {Card,Chips,Empty,Head,Kpis,SearchBox,Table,cx} from "../drawn-work/DrawnWork";
import {WardShell} from "../wards-maternity/WardShell";
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import {Bars,type ChartRow} from "../dashboards/nurse/NurseCharts";

/** The care plans of the ward's patients, the same card as on the nurse's Inpatients page. */
function WardCarePlans({lang,beds,nameOf}:{lang:"en"|"fr";beds:Bed[];nameOf:(id:string)=>string}){
 return <InpatientCarePlans lang={lang} nameOf={nameOf} refOf={id=>beds.find(b=>b.patientId===id)?.bed??""} initials={name=>name.split(/\s+/).slice(0,2).map(w=>w.charAt(0).toUpperCase()).join("")}
  stays={beds.flatMap(b=>b.patientId&&b.encounterId?[{patientId:b.patientId,encounterId:b.encounterId,where:""}]:[])}/>;
}
/** How many of today's checks each bed still waits for, from the same list as the ward round. A bed whose list cannot be read is not counted as done. */
function ChecksLeft({lang,beds}:{lang:"en"|"fr";beds:Bed[]}){
 const stays=beds.flatMap(b=>b.patientId&&b.encounterId?[{bed:b.bed,encounterId:b.encounterId}]:[]),plans=useStayPlans(stays.map(x=>x.encounterId));
 const rows=stays.flatMap(x=>{const p=plans[x.encounterId];return p?.phase==="ready"?[[x.bed,toCheckToday(p).length] as ChartRow]:[];});
 const unread=stays.some(x=>plans[x.encounterId])&&!rows.length;
 return <Bars rows={rows} empty={unread?(lang==="fr"?"Les contrôles n’ont pas pu être lus.":"The checks could not be read."):(lang==="fr"?"Aucun contrôle à afficher.":"No check to show.")}/>;
}

export type Screen="M04-S04"|"M04-S05";
type Locale="en"|"fr";
type Ward={
 wardId:string;
 ward:string;
 wardNumber?:string;
 name:string;
 specialty?:string;
 floor?:string;
 wing?:string;
 roundingHours?:number|null;
 bedsInService:number;
 bedsOutOfService:number;
 occupied:number;
 free:number;
};
type BedMeta={
 evs:"CLEAN"|"DIRTY"|"IN_PROGRESS";
 iso:"NONE"|"CONTACT"|"DROPLET"|"AIRBORNE";
 cohort:"ANY"|"F"|"M";
 acuity:"STANDARD"|"HIGH"|"CRITICAL";
 expectedDischarge:string;
};
type Bed={
 bedId:string;
 bed:string;
 room?:string;
 status:string;
 revision:number;
 assignmentId:string|null;
 encounterId:string|null;
 patientId:string|null;
 assignedAt:string|null;
 equipment?:string[];
 /** The visit a free bed is held for (V1176), or null. */
 reservation?:{encounterId:string;patientId:string}|null;
 meta?:Partial<BedMeta>|null;
 /** Revision of the bed's markers on the server (0 = none yet); sent back so a concurrent change is refused, not overwritten. */
 metaRevision?:number;
 /** Free, not clean yet, and the ward setting asks for a clean bed: nobody can be placed in it. */
 waitsForCleaning?:boolean;
 lastRoundAt?:string|null;
 lastRoundBy?:string|null;
 nextRoundDueAt?:string|null;
 lastNews2?:number|null;
 clearance?:{
  cleared:boolean;
  netPayableMinor:number;
  unbilledWipMinor:number;
  billedDueMinor:number;
  depositsHeldMinor:number;
  accountId?:string|null;
  currency:string;
 };
};

const ISO_LABEL:Record<BedMeta["iso"],{en:string;fr:string}>={NONE:{en:"none",fr:"aucun"},CONTACT:{en:"contact",fr:"contact"},DROPLET:{en:"droplet",fr:"gouttelettes"},AIRBORNE:{en:"airborne",fr:"air"}};
/** One money format on the bed board: grouped digits in the screen's language, then the hospital's name for the currency (M19 setting "currency_display_names", else the ISO code). XAF has no minor unit. */
const money=(minor:number,currency:string,lang:"en"|"fr",name:(code:string)=>string)=>formatMinor(minor,0,name(currency),lang);
const DEFAULT_META:BedMeta={evs:"CLEAN",iso:"NONE",cohort:"ANY",acuity:"STANDARD",expectedDischarge:""};

const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M04-S04",en:"Bed board",fr:"Tableau des lits"},
 {id:"M04-S05",en:"Transfer coordination",fr:"Coordination des transferts"}];
const RELEASE=["DISCHARGED","ASSIGNED_IN_ERROR","DECEASED"] as const;
const dict={
 en:{inpatientsSub:"The same patients as the ward round and medication round",freeBeds:"Free",noFreeBeds:"No free bed on this ward.",scoreChart:"Warning score",checksChart:"Checks still to do",noScores:"No warning score recorded on this ward yet.",
  language:"Language",wards:"Wards and occupancy",beds:"Beds",select:"Select ward",bed:"Bed",state:"State",occupant:"Occupant",since:"Since",patient:"Patient",chosen:"Selected bed",noBed:"No bed selected. Select a bed in the ward map above.",needStay:"Choose the patient and the stay.",needFree:"Select a free, in-service bed.",needOccupied:"Select an occupied bed.",needTarget:"Select a free destination bed.",serviceTitle:"Bed service status",free:"Free",
  occupied:"Occupied",inService:"In service",outOfService:"Out of service",signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",
  unavailable:"Bed information could not be loaded.",denied:"Action refused: ",success:"Saved.",invalid:"Check the entered values.",
  warning:"A bed holds one patient and a stay holds one bed. A transfer moves the patient completely or not at all.",
  assignBed:"Assign bed",releaseBed:"Release bed",assign:"Place the patient in this bed",reserve:"Reserve this bed for the admission",reserveHint:"Reserving proposes this bed for the approved admission; the patient is placed in a second step.",reserved:"The bed is reserved for this admission.",needApproval:"The admission must be approved before a bed can be reserved.",alreadyReserved:"A bed is already reserved for this admission.",
  reservedState:"Reserved",releaseHeld:"Release the reservation",heldReleased:"The reservation is released. The bed is free.",heldFor:"Held for an admission",releaseOther:"Release the other reservation",releaseOtherHint:"Release that reservation first, then place the patient in this bed.",otherReleased:"The other reservation is released. You can now reserve this bed or place the patient in it.",
  heldOther:"This bed is reserved for another patient. Choose another free bed, or ask a doctor or the ward manager to release the reservation.",
  whoReserves:"Your role cannot reserve a bed or release a reservation. Ask a doctor or the ward manager, then place the patient.",
  placeReleased:"The reservation made for this patient was released again.",placeKept:"The bed is still reserved for this patient. A doctor or the ward manager can release it.",placeUnsure:"The bed stays reserved for this patient. Check the bed on the board, then press again.",reserveFailed:"The reservation could not be checked. Try again.",release:"Release the bed",reason:"Release reason",
  takeOut:"Take out of service",putIn:"Return to service",transfer:"Transfer the patient to this bed",transferReason:"Transfer reason",
  pick:"Select a bed first.",noWards:"No ward has been created yet. The ward manager or the hospital administrator adds the wards and their beds on the Bed board.",noBeds:"No beds in this ward.",notCertified:"Bed information is shown as recorded at your hospital.",
  lookup:"Show current bed",found:"Current bed",none:"This stay has no bed at present.",
  all:"All",dirty:"To clean",isolation:"Isolation",filterLabel:"Filter beds by status",searchBeds:"Search bed, bay or occupant",noMatchingBeds:"No beds match the active filter.",
  confirmReleaseTitle:"Confirm bed release",releaseChanged:"Nothing was released: the patient in this bed changed while the question was open. Look at the bed again before you release it.",confirmReleaseAction:"Release bed",loading:"Loading…",confirmFor:"for",yes:"Confirm",chart:"Patient chart",vitals:"Vital signs",mar:"Medication chart",discharge:"Discharge",openFor:"Open for this patient",
  roundsTab:"Ward rounds",floorplan:"Floor plan",table:"Table",roundOverdue:"Round overdue",roundOk:"Rounded",noRoundFrequency:"Round frequency not set up",metaSynced:"Cleaning, isolation, cohort, acuity and discharge dates are synced across ward workstations.",
  bedPrep:"Bed preparation & safety",markClean:"Mark clean",selectForTransfer:"Move to another bed",moveWard:"To ward",moveBed:"To bed",chooseBed:"Choose a bed",moveNone:"No free bed on this ward. Choose another ward.",transferReady:"Patient selected for transfer. Now select a free destination bed.",
  confirmOutTitle:"Take bed out of service",confirmOutAction:"Take out of service",
  folioBalance:"Running hospital balance",cleared:"Cleared for discharge",balanceDue:"Balance due",wipShort:"Not billed yet",openFolio:"Open patient folio"},
 fr:{inpatientsSub:"Les mêmes patients que la tournée et la tournée des médicaments",freeBeds:"Libres",noFreeBeds:"Aucun lit libre dans ce service.",scoreChart:"Score d’alerte",checksChart:"Contrôles restant à faire",noScores:"Aucun score d’alerte enregistré dans ce service pour l’instant.",
  language:"Langue",wards:"Services et occupation",beds:"Lits",select:"Choisir le service",bed:"Lit",state:"État",occupant:"Occupant",since:"Depuis",patient:"Patient",chosen:"Lit sélectionné",noBed:"Aucun lit sélectionné. Choisissez un lit dans le plan ci-dessus.",needStay:"Choisissez le patient et le séjour.",needFree:"Sélectionnez un lit libre et en service.",needOccupied:"Sélectionnez un lit occupé.",needTarget:"Sélectionnez un lit de destination libre.",serviceTitle:"État de service du lit",free:"Libre",
  occupied:"Occupé",inService:"En service",outOfService:"Hors service",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",
  unavailable:"Les informations sur les lits n'ont pas pu être chargées.",denied:"Action refusée : ",success:"Enregistré.",invalid:"Vérifiez les valeurs saisies.",
  warning:"Un lit accueille un seul patient et un séjour occupe un seul lit. Un transfert déplace le patient entièrement ou pas du tout.",
  assignBed:"Attribuer un lit",releaseBed:"Libérer un lit",assign:"Placer le patient dans ce lit",reserve:"Réserver ce lit pour l’admission",reserveHint:"La réservation propose ce lit pour l’admission approuvée ; le patient est placé dans un second temps.",reserved:"Le lit est réservé pour cette admission.",needApproval:"L’admission doit être approuvée avant de réserver un lit.",alreadyReserved:"Un lit est déjà réservé pour cette admission.",
  reservedState:"Réservé",releaseHeld:"Libérer la réservation",heldReleased:"La réservation est libérée. Le lit est libre.",heldFor:"Réservé pour une admission",releaseOther:"Libérer l’autre réservation",releaseOtherHint:"Libérez d’abord cette réservation, puis placez le patient dans ce lit.",otherReleased:"L’autre réservation est libérée. Vous pouvez maintenant réserver ce lit ou y placer le patient.",
  heldOther:"Ce lit est réservé pour un autre patient. Choisissez un autre lit libre, ou demandez à un médecin ou au responsable du service de libérer la réservation.",
  whoReserves:"Votre rôle ne permet pas de réserver un lit ni de libérer une réservation. C’est un médecin ou le responsable du service qui le fait : demandez-lui, puis placez le patient.",
  placeReleased:"La réservation faite pour ce patient a été libérée.",placeKept:"Le lit reste réservé pour ce patient. Un médecin ou le responsable du service peut le libérer.",placeUnsure:"Le lit reste réservé pour ce patient. Vérifiez le lit sur le tableau, puis appuyez de nouveau.",reserveFailed:"La réservation n’a pas pu être vérifiée. Réessayez.",release:"Libérer le lit",reason:"Motif de sortie du lit",
  takeOut:"Mettre hors service",putIn:"Remettre en service",transfer:"Transférer le patient vers ce lit",transferReason:"Motif du transfert",
  pick:"Sélectionnez d'abord un lit.",noWards:"Aucun service n’est encore créé. Le responsable du service ou l’administrateur de l’hôpital ajoute les services et leurs lits sur le tableau des lits.",noBeds:"Aucun lit dans ce service.",notCertified:"Les informations de lit sont affichées telles qu'enregistrées dans votre établissement.",
  lookup:"Afficher le lit actuel",found:"Lit actuel",none:"Ce séjour n'a pas de lit pour le moment.",
  all:"Tous",dirty:"À nettoyer",isolation:"Isolement",filterLabel:"Filtrer les lits par état",searchBeds:"Rechercher un lit, secteur ou occupant",noMatchingBeds:"Aucun lit ne correspond au filtre actif.",
  confirmReleaseTitle:"Confirmer la libération du lit",releaseChanged:"Aucun lit n’a été libéré : le patient de ce lit a changé pendant la question. Regardez de nouveau le lit avant de le libérer.",confirmReleaseAction:"Libérer le lit",loading:"Chargement…",confirmFor:"pour",yes:"Confirmer",chart:"Dossier patient",vitals:"Signes vitaux",mar:"Feuille d'administration",discharge:"Sortie",openFor:"Ouvrir pour ce patient",
  roundsTab:"Tournées",floorplan:"Plan",table:"Tableau",roundOverdue:"Tournée en retard",roundOk:"Visité",noRoundFrequency:"Fréquence des tournées non configurée",metaSynced:"Les repères de nettoyage, d'isolement, de cohorte, d'acuité et de sortie sont synchronisés sur le service.",
  bedPrep:"Préparation & sécurité du lit",markClean:"Marquer propre",selectForTransfer:"Changer de lit",moveWard:"Vers le service",moveBed:"Vers le lit",chooseBed:"Choisir un lit",moveNone:"Aucun lit libre dans ce service. Choisissez un autre service.",transferReady:"Patient sélectionné pour le transfert. Choisissez maintenant un lit de destination libre.",
  confirmOutTitle:"Mettre le lit hors service",confirmOutAction:"Mettre hors service",
  folioBalance:"Encours hospitalier",cleared:"Quitus financier valide",balanceDue:"Solde à régler",wipShort:"Pas encore facturé",openFolio:"Ouvrir le folio patient"}
} as const;
/** Words for the refusal of a bed that is not cleaned yet (ward setting m04.wards.cleanBeforeReuse). */
/** What is missing when the service refuses a bed, and who completes it. */
const BED_REFUSED:Record<string,{en:string;fr:string}>={
 bed_occupied:{en:"another patient is in this bed now. Choose another free bed.",fr:"un autre patient occupe maintenant ce lit. Choisissez un autre lit libre."},
 encounter_already_placed:{en:"this patient already has a bed. Use “Move to another bed” on that bed.",fr:"ce patient a déjà un lit. Utilisez « Changer de lit » sur ce lit."},
 bed_out_of_service:{en:"this bed is out of service. Choose another free bed.",fr:"ce lit est hors service. Choisissez un autre lit libre."},
 same_bed:{en:"the patient is already in this bed. Choose another free bed.",fr:"le patient est déjà dans ce lit. Choisissez un autre lit libre."},
 not_placed:{en:"this patient has no bed now, so there is nothing to move. Give a bed first.",fr:"ce patient n’a pas de lit en ce moment : il n’y a rien à déplacer. Attribuez d’abord un lit."},
 encounter_not_active:{en:"this visit is not open, or the patient is on leave. Check the visit before giving a bed.",fr:"cette visite n’est pas ouverte, ou le patient est en permission. Vérifiez la visite avant de donner un lit."},
 already_released:{en:"the patient has already left this bed. Refresh the board.",fr:"le patient a déjà quitté ce lit. Actualisez le tableau."},
 bed_not_clean:{en:"this bed is not cleaned yet. Mark it clean once it is ready.",fr:"ce lit n’est pas encore nettoyé. Marquez-le propre dès qu’il est prêt."},
 ward_privilege_required:{en:"you are not named for this ward. Another person who manages beds must name you under the ward's staff rights.",fr:"vous n’êtes pas désigné pour ce service. Une autre personne qui gère les lits doit vous désigner dans les droits du personnel du service."},
 consent_required:{en:"the patient's consent to admission is not recorded. Record it first, then assign the bed.",fr:"le consentement du patient à l’admission n’est pas enregistré. Enregistrez-le d’abord, puis attribuez le lit."},
 bed_not_proposed:{en:"this is not the bed proposed for this admission. Choose the proposed bed or propose this one first.",fr:"ce n’est pas le lit proposé pour cette admission. Choisissez le lit proposé ou proposez d’abord celui-ci."},
 bed_reserved:{en:"this bed is reserved for another patient. Choose another free bed, or ask a doctor or the ward manager to release the reservation.",fr:"ce lit est réservé pour un autre patient. Choisissez un autre lit libre, ou demandez à un médecin ou au responsable du service de libérer la réservation."},
 admission_not_approved:{en:"the admission is not approved yet. A person other than the one who asked must approve it.",fr:"l’admission n’est pas encore approuvée. Une autre personne que le demandeur doit l’approuver."},
};
type BedFilter="all"|"free"|"reserved"|"occupied"|"dirty"|"isolation"|"out";

/** The ward number is shown only when it differs from the ward code, and the name only when it differs too, so "W-07" never appears twice. */
const sameCode=(a:string|null|undefined,b:string|null|undefined)=>!!a&&!!b&&a.trim().toUpperCase()===b.trim().toUpperCase();
const wardHead=(number:string|null|undefined,code:string)=>number&&number.trim()&&!sameCode(number,code)?number.trim()+" · "+code:code;
/** L-07: a heading shows the ward name only; without a name it falls back to the number or code. */
const wardTitle=(number:string|null|undefined,code:string,name?:string|null)=>name&&name.trim()?name.trim():wardHead(number,code);
/** fixedWard: the ward page (/workforce/wards/<ward>) shows one ward only, opens on the bed grid and titles the page with the ward. */
export function BedBoard({screen,fixedWard}:{screen:Screen;fixedWard?:string}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const currencyName=useCurrencyName(lang);
 const [wards,setWards]=useState<Ward[]>([]),[ward,setWard]=useState<string>(""),[beds,setBeds]=useState<Bed[]>([]),[bed,setBed]=useState<Bed|null>(null);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [mayAddBed,setMayAddBed]=useState(false);
 const [source,setSource]=useState<{asOf?:string;bedProjection?:BedProjection;readAt:number}|null>(null),[tick,setTick]=useState(()=>Date.now());
 const [f,setF]=useState({encounter:"",patient:"",releaseReason:"DISCHARGED" as typeof RELEASE[number],transferReason:"BED_CHANGE" as "BED_CHANGE"|"TRANSFERRED"});
 const [bedFilter,setBedFilter]=useState<BedFilter>("all");
 const [bedQuery,setBedQuery]=useState("");
 // Patients are always a list (owner rule): the board opens on the patient list; the floor plan of empty and occupied beds stays one tab away.
 const [bedView,setBedView]=useState<"grid"|"table"|"rounds">(fixedWard?"grid":"table");
 const [evsMeta,setEvsMeta]=useState<Record<string,BedMeta>>({});
 /** The question "Release bed": the patient and stay it was opened for, with the words shown. */
 const [releaseAsked,setReleaseAsked]=useState<(AskedRelease&{bed:string;name:string})|null>(null);
 const [confirmOutOfService,setConfirmOutOfService]=useState(false);
 const [clearanceBlocked,setClearanceBlocked]=useState<{route:string;body:Record<string,unknown>;code:DischargeWaitCode}|null>(null);
 const {ask,dialog}=useConfirmDialog(lang),chosenName=usePatientIdentities(uuid.test(f.patient)?[f.patient]:[]);

 const metaOf=(b:Bed):BedMeta=>{
  const local=evsMeta[b.bedId];
  return {...DEFAULT_META,...(b.meta??{}),...(local??{})};
 };

 const safetyNotesFor=(b:Bed|null)=>{
  if(!b)return "";
  const m=metaOf(b);
  const warnings:string[]=[];
  if(m.evs!=="CLEAN")warnings.push(lang==="fr"?"Lit non nettoyé":"Bed is not marked CLEAN");
  if(m.iso!=="NONE")warnings.push(lang==="fr"?`Précaution d'isolement : ${ISO_LABEL[m.iso].fr}`:`Isolation precaution: ${ISO_LABEL[m.iso].en}`);
  if(m.cohort!=="ANY")warnings.push(lang==="fr"?`Cohorte requise : ${m.cohort==="F"?"femmes":"hommes"}`:`Cohort restriction: ${m.cohort==="F"?"female":"male"}`);
  return warnings.length?` ⚠ ${warnings.join(" · ")}`:"";
 };

 const sure=(label:string,b:Bed|null=bed,extra="")=>ask({
  title:label,
  message:label+(b?" ("+t.bed+" "+b.bed+")":"")+" "+t.confirmFor+" "+patientLabel(chosenName[f.patient],lang)+(lang==="fr"?" ?":"?")+safetyNotesFor(b)+extra,
  confirmLabel:t.yes,
  tone:safetyNotesFor(b)||extra?"danger":"primary"
 });
 /** One press saves: the form already names the patient and the bed. It is asked again only when the bed has a safety note (not clean, isolation, cohort). */
 const sureIfNoted=async(label:string,b:Bed|null,extra="")=>safetyNotesFor(b)||extra?sure(label,b,extra):true;
 /** A patient leaving an isolation bed for an ordinary one: the nurse is asked first, unless the hospital switched this off (m04.wards.isolationWarning). When the setting cannot be read the question is asked. */
 const isolationNote=async(from:BedMeta["iso"],to:Bed)=>{
  if(from==="NONE"||metaOf(to).iso!=="NONE")return "";
  const r=await bff<{values?:{isolationWarning?:boolean}}>("beds","GET","ward-observation-settings");
  if(r.ok&&r.data?.values?.isolationWarning===false)return "";
  return lang==="fr"?` ⚠ Ce patient quitte un lit d'isolement (${ISO_LABEL[from].fr}) et le nouveau lit est ordinaire.`:` ⚠ This patient leaves an isolation bed (${ISO_LABEL[from].en}) and the new bed is an ordinary one.`;
 };
 /** No folio to open when billing is switched off. */
 const billingOn=useModuleOn("M19");
 /** What the nurse says of the patient when a first bed is given: no record holds it before the stay, so it is asked here. */
 const [isoNeed,setIsoNeed]=useState<BedMeta["iso"]>("NONE");
 /** First admission: a patient who needs isolation and gets an ordinary bed. Same setting and same rule as a move. */
 const admitNote=async(to:Bed|null)=>{
  if(!to||isoNeed==="NONE"||metaOf(to).iso!=="NONE")return "";
  const r=await bff<{values?:{isolationWarning?:boolean}}>("beds","GET","ward-observation-settings");
  if(r.ok&&r.data?.values?.isolationWarning===false)return "";
  return lang==="fr"?` ⚠ Ce patient a besoin d'un isolement (${ISO_LABEL[isoNeed].fr}) et ce lit est ordinaire.`:` ⚠ This patient needs isolation (${ISO_LABEL[isoNeed].en}) and this bed is an ordinary one.`;
 };
 const current=screens.find(x=>x.id===screen)!;

 const setMeta=async(b:Bed,patch:Partial<BedMeta>)=>{
  // The new cleaning, isolation or cohort marker is shown only after the service confirms it (no optimistic change).
  const next={...metaOf(b),...patch};
  const r=await bff<{bedId:string;metaRevision:number;meta:BedMeta}>("beds","POST","bed-meta/"+b.bedId,{body:{expectedRevision:b.metaRevision??0,...next}});
  if(r.ok){
   const savedMeta=r.data.meta??next;const metaRevision=r.data.metaRevision;
   setEvsMeta(m=>({...m,[b.bedId]:savedMeta}));
   setBeds(list=>list.map(x=>x.bedId===b.bedId?{...x,meta:savedMeta,metaRevision,waitsForCleaning:x.waitsForCleaning&&savedMeta.evs!=="CLEAN"}:x));
   setBed(cur=>cur?.bedId===b.bedId?{...cur,meta:savedMeta,metaRevision,waitsForCleaning:cur.waitsForCleaning&&savedMeta.evs!=="CLEAN"}:cur);
   setNotice(t.success);
  }else{
   setNotice(refusedMessage(t.denied,r.error,lang));
   // Someone else changed this bed's markers: show theirs instead of overwriting them.
   if(r.status===409&&ward)void loadBeds(ward);
  }
 };

 // Ward epoch: only the reply for the ward chosen last is shown, so ward A's beds never appear under ward B.
 const bedsEpoch=useRef(0);
 /** quiet: the timed read. When it fails, what is on screen stays; only a refusal takes the patients away. */
 const loadBeds=useCallback(async(id:string,quiet=false)=>{
  const epoch=++bedsEpoch.current;
  const r=await bff<{beds:Bed[]}>("beds","GET","board/"+id);
  if(epoch!==bedsEpoch.current)return;
  if(r.ok){
   setBeds(r.data.beds);
   setEvsMeta({});
   setBed(p=>r.data.beds.find(b=>b.bedId===p?.bedId)||null);
  }else if(!quiet||r.status===401||r.status===403){
   setBeds([]);setBed(null);setWard("");setNotice(refusedMessage(t.denied,r.error,lang));
  }
 },[t.denied,lang]);

 const load=useCallback(async(quiet=false)=>{
  const r=await bff<{wards:Ward[];asOf?:string;bedProjection?:BedProjection}>("beds","GET","occupancy");
  if(r.ok){const readAt=Date.now();setWards(r.data.wards);setSource({asOf:r.data.asOf,bedProjection:r.data.bedProjection,readAt});setTick(readAt);setState("ready");}
  else if(r.status===401){setNotice(serverMessage(r.error,lang));setState(stayOpen("ready","signin"));}
  else if(!quiet||r.status===403){setWards([]);setWard("");setBeds([]);setBed(null);setSource(null);setNotice(serverMessage(r.error,lang));setState(r.status===403?"forbidden":"error");}
 },[lang]);

 useEffect(()=>{void load();},[load]);
 useEffect(()=>{const id=setInterval(()=>setTick(Date.now()),15000);return()=>clearInterval(id);},[]);
 const refresh=async(quiet=false)=>{await load(quiet);if(ward)await loadBeds(ward,quiet);};
 // After a failed first read the board comes back by itself.
 useAutoRefresh(()=>refresh(true),(state==="ready"||state==="error")&&!busy);
 const at=(d:Date)=>showTime(d,{seconds:true});
 const feed=source&&projectionNotice(source.bedProjection,lang,at),read=source&&readNotice(source.asOf,source.readAt,tick,lang,at);
 const chooseWard=async(id:string)=>{bedsEpoch.current++;autoSelected.current="";setWard(id);setBed(null);setBeds([]);if(id)saveWard(id);if(id)await loadBeds(id);};

 const initialPatientRef=useRef<string|null>(null);
 const initialWardRef=useRef<string|null>(null);
 /** The name of the ward asked in the admission request ("Give a bed" sends it), so the board opens on that ward. */
 const askedWard=useRef("");
 /** The patient handed over by the screen before (in memory); the ward rounds open on that patient's bed too. */
 const [handedPatient,setHandedPatient]=useState("");
 useEffect(()=>{
  const q=new URLSearchParams(fullAddress().search);
  const qWard=q.get("ward");askedWard.current=q.get("asked")??"";
  if(fixedWard&&uuid.test(fixedWard))initialWardRef.current=fixedWard.toLowerCase();
  else if(qWard&&uuid.test(qWard))initialWardRef.current=qWard.toLowerCase();
  if(q.get("tab")==="rounds")setBedView("rounds");
  // The shared hand-over: in memory, read once; an older address with identifiers is honoured once and cleaned.
  const handed=takeActivePatient();
  const pat=handed?.patient??"",enc=handed?.encounter??"";
  if(pat){initialPatientRef.current=pat;setHandedPatient(pat);setF(s=>({...s,patient:s.patient||pat,encounter:s.encounter||enc}));}
 },[]);

 const opened=useRef(false);
 useEffect(()=>{
  if(opened.current||state!=="ready"||!wards.length)return;
  opened.current=true;
  const saved=readSavedWard();
  const asked=askedWard.current.trim().toLowerCase();
  const target=wards.find(w=>w.wardId===initialWardRef.current)
   ??(asked?wards.find(w=>w.name?.trim().toLowerCase()===asked||w.ward.trim().toLowerCase()===asked):undefined)
   ??wards.find(w=>w.wardId===saved)
   ??wards.find(w=>w.occupied>0)
   ??wards[0];
  setWard(target.wardId);
  void loadBeds(target.wardId);
 },[state,wards,loadBeds]);

 useEffect(()=>{
  if(!initialPatientRef.current||!beds.length||bed)return;
  const match=beds.find(b=>b.patientId?.toLowerCase()===initialPatientRef.current);
  if(match){setBed(match);initialPatientRef.current=null;}
 },[beds,bed]);
 // Choosing a ward on the bed board opens its most urgent patient: the first occupied bed whose round is overdue, else the first occupied bed.
 // Once per ward load, never over a bed the user picked, and never on the movement screen, where a selection fills the transfer form.
 const autoSelected=useRef("");
 useEffect(()=>{
  if(screen!=="M04-S04"||!ward||!beds.length||bed||initialPatientRef.current||autoSelected.current===ward)return;
  autoSelected.current=ward;
  const now=Date.now(),stays=beds.filter(b=>b.patientId&&b.encounterId);
  const first=stays.find(b=>b.nextRoundDueAt&&Date.parse(b.nextRoundDueAt)<now)??stays[0];
  if(first)setBed(first);
 },[screen,ward,beds,bed]);

 // Care plans and checks are nursing records: a job that may not read them, such as the IT administrator, is not shown empty cards.
 const mayNurse=useMayRead("nursingRecord"),mayAskStay=useMayRead("stayWrite");
 const who=usePatientIdentities(beds.flatMap(b=>b.patientId?[b.patientId]:b.reservation?[b.reservation.patientId]:[]));
 const bedAllergy=usePatientAllergyStatus(bed?.patientId,lang);
 const occupantOf=(b:Bed)=>b.patientId?patientLabel(who[b.patientId],lang):"—";
 const stateOf=(b:Bed)=>b.status==="OUT_OF_SERVICE"?t.outOfService:b.assignmentId?t.occupied:b.reservation?t.reservedState:t.free;
 const heldText=(b:Bed)=>b.reservation&&!b.assignmentId?t.heldFor+": "+patientLabel(who[b.reservation.patientId],lang):"";

 // One command id per user intent (route + target + choices); kept across retries, dropped only after a definite success.
 const intents=useRef<Record<string,string>>({});
 const commandFor=(intent:string)=>(intents.current[intent]??=uuidV4());
 const run=async(route:string,body:object,intent?:string)=>{
  if(busy)return;setBusy(true);setNotice("");setClearanceBlocked(null);
  try{
   const key=intent?commandFor(intent):undefined;
   const r=await bff<Record<string,unknown>>("beds","POST",route,{body,...(key?{idempotencyKey:key}:{})});
   if(intent&&(r.ok||(r.status>0&&r.status<500&&r.status!==401)))delete intents.current[intent];
   if(!r.ok){
    if(isDischargeWait(r.error)&&route.startsWith("release/"))setClearanceBlocked({route,body:body as Record<string,unknown>,code:r.error});
    setNotice(refusedWith(t.denied,r.error,BED_REFUSED[r.error]?.[lang]??serverMessage(r.error,lang)));
    return;
   }
   setNotice(t.success);
   announceQueueChanged();
   await load();if(ward)await loadBeds(ward);
   return true;
  }finally{setBusy(false);}
 };

 const stay=uuid.test(f.encounter)&&uuid.test(f.patient);
 const free=!!bed&&!bed.assignmentId&&bed.status==="IN_SERVICE";
 const heldElsewhere=free&&uuid.test(f.encounter)&&heldForAnother(bed,f.encounter);
 const assignWhy=!free?t.needFree:!stay?t.needStay:heldElsewhere?t.heldOther:"";
 const transferWhy=!free?t.needTarget:!uuid.test(f.encounter)?t.needStay:heldElsewhere?t.heldOther:"";
 const bedOnBoard=(b:Bed|null)=>!!b&&beds.some(x=>x.bedId===b.bedId);
 const oncePressed=useRef(oneAtATime());
 /** The visit whose other reservation can be released here: set when it stops this bed from being reserved. */
 const [elsewhere,setElsewhere]=useState("");
 /** The bed as the service has it now: it may have been reserved since the board was read. Without an answer, the bed as shown. */
 const bedNow=async(b:Bed):Promise<Bed>=>{
  const r=ward?await bff<{beds:Bed[]}>("beds","GET","board/"+ward):null;
  return r?.ok?r.data.beds.find(x=>x.bedId===b.bedId)??b:b;
 };
 /** AC-06: reserve a free bed for an approved admission (encounter.propose_bed on the encounter's governed command path, at the
  *  revision just read). One command id per stay and bed, kept until the service answers. why is "" when reserved, else why not. */
 const reserveBed=async(bedId:string,patient:string,encounter:string):Promise<ReserveAnswer>=>{
  const base="/api/clinical/longitudinal/"+patient+"/"+encounter;
  try{
   const read=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(read.status!==200)return {why:t.denied+serverMessage(read.status===403?"permission_denied":read.status===404?"not_found":"request_failed",lang)};
   const j=await read.json() as {patientId?:string;encounterId?:string;data?:{revision?:number;admissionApproved?:boolean;bedProposed?:boolean}};
   if(j.patientId!==patient||j.encounterId!==encounter||!Number.isSafeInteger(j.data?.revision))return {why:t.reserveFailed};
   if(j.data?.admissionApproved!==true)return {why:t.needApproval};
   if(j.data?.bedProposed===true){setElsewhere(encounter);return {why:t.alreadyReserved+" "+t.releaseOtherHint};}
   const intent=["reserve",encounter,bedId].join("|");
   // A lost answer is said as "not known yet", and the next press is the same command (postEncounterCommand).
   const r=await postEncounterCommand(patient,encounter,"adt-commands","encounter.propose_bed",{bedId},j.data!.revision!,commandFor(intent));
   if(r.ok){delete intents.current[intent];return {why:"",revision:r.revision};}
   if(r.status===403)return {why:t.whoReserves};
   return {why:refusedMessage(t.denied,r.code,lang)};
  }catch{return {why:t.reserveFailed};}
 };
 /** End the reservation made at this revision of the visit; "" when done. Without the revision nothing is sent: it could end another one. */
 const undoReservation=async(patient:string,encounter:string,revision:number|undefined):Promise<string>=>{
  if(!Number.isSafeInteger(revision))return "unavailable";
  const key=["unreserve",encounter,revision].join("|");
  const r=await postEncounterCommand(patient,encounter,"adt-commands","encounter.release_bed_proposal",{},revision!,commandFor(key));
  if(r.ok||(r.status>=400&&r.status<500&&r.status!==401))delete intents.current[key];
  return r.ok?"":r.code;
 };
 const reserve=()=>oncePressed.current(async()=>{
  if(assignWhy||!bed||!bedOnBoard(bed)){setNotice(assignWhy||t.pick);return;}
  if(busy)return;
  const patient=f.patient.toLowerCase(),encounter=f.encounter.toLowerCase();
  setBusy(true);setNotice("");setElsewhere("");
  try{
   const now=await bedNow(bed);
   if(heldForAnother(now,encounter))setNotice(t.heldOther);
   else setNotice(now.reservation?t.reserved:(await reserveBed(bed.bedId,patient,encounter)).why||t.reserved);
   if(ward)await loadBeds(ward);
  }finally{setBusy(false);}
 });
 /** Place the patient. A bed not yet reserved for this admission is reserved first, in the same press (lib/beds/place-in-bed.mjs). */
 const assign=()=>oncePressed.current(async()=>{
  if(assignWhy){setNotice(assignWhy);return;}
  if(!bed||!bedOnBoard(bed)){setNotice(t.pick);return;}
  if(busy)return;
  const bedId=bed.bedId,patient=f.patient.toLowerCase(),encounter=f.encounter.toLowerCase(),intent=["assign",bedId,encounter,patient].join("|");
  setBusy(true);setNotice("");setElsewhere("");setClearanceBlocked(null);
  try{
   const done=await placeInBed({
    held:async()=>heldForAnother(await bedNow(bed),encounter),
    place:async()=>{
     const key=commandFor(intent);
     const r=await bff<Record<string,unknown>>("beds","POST","assign/"+bedId,{body:{commandId:key,encounterId:encounter,patientId:patient},idempotencyKey:key});
     if(r.ok||(r.status>0&&r.status<500&&r.status!==401))delete intents.current[intent];
     return {ok:r.ok,status:r.status,code:r.ok?"":r.error};
    },
    reserve:()=>reserveBed(bedId,patient,encounter),
    release:revision=>undoReservation(patient,encounter,revision)});
   if(!done.ok){
    const kept=done.reservation==="released"?t.placeReleased:done.reservation==="kept"?(done.status>=400&&done.status<500&&done.status!==401?t.placeKept:t.placeUnsure):"";
    setNotice([done.why||refusedWith(t.denied,done.code,BED_REFUSED[done.code]?.[lang]??serverMessage(done.code,lang)),kept].filter(Boolean).join(" "));
    if((kept||done.code==="bed_reserved")&&ward)await loadBeds(ward);
    return;
   }
   // The precaution goes on the bed, so that the ward sees it and a later move asks again.
   const marked=isoNeed==="NONE"||metaOf(bed).iso!=="NONE"||(await bff("beds","POST","bed-meta/"+bedId,{body:{expectedRevision:bed.metaRevision??0,...metaOf(bed),iso:isoNeed}})).ok;
   setNotice(marked?t.success:lang==="fr"?"Le patient est dans ce lit, mais l'isolement n'a pas été noté. Notez-le sur le lit.":"The patient is in this bed, but the isolation was not noted. Note it on the bed.");announceQueueChanged();
   await load();if(ward)await loadBeds(ward);
   // The next "Assign a bed" starts with nobody, not with the patient just placed.
   setIsoNeed("NONE");setBedForm("");setF(s=>({...s,patient:"",encounter:""}));
  }finally{setBusy(false);}
 });
 /** End the reservation of a visit, after a confirmation that names the patient: the command of the doctor's Inpatients page. Any person with
  *  the right may do it, not only the one who reserved, so a forgotten reservation never keeps a bed for good. */
 const releaseReservation=(patient:string,encounter:string,label:string,name:string,done:string)=>oncePressed.current(async()=>{
  if(busy||!(await ask({title:label,message:label+" "+t.confirmFor+" "+name+(lang==="fr"?" ?":"?"),confirmLabel:t.yes,tone:"danger"})))return;
  setBusy(true);setNotice("");
  try{
   const r=await adtCommand(patient,encounter,"encounter.release_bed_proposal",{},ledger.current);
   if(!r.ok){setNotice(r.status===403?t.whoReserves:refusedWith(t.denied,r.code,refusedWords(r.code,lang)));return;}
   setElsewhere("");setNotice(done);
   if(ward)await loadBeds(ward);
  }finally{setBusy(false);}
 });
 /** This same visit has another bed reserved. */
 const releaseElsewhere=()=>releaseReservation(f.patient.toLowerCase(),f.encounter.toLowerCase(),t.releaseOther,patientLabel(chosenName[f.patient],lang),t.otherReleased);
 /** The chosen bed is held for a visit. */
 const releaseHeld=async()=>{
  const reservation=bed?.reservation;if(!reservation)return;
  await releaseReservation(reservation.patientId.toLowerCase(),reservation.encounterId.toLowerCase(),t.releaseHeld,patientLabel(who[reservation.patientId],lang),t.heldReleased);
 };
 const ledger=useRef(commandLedger());
 const release=()=>{if(!bed||!bed.assignmentId){setNotice(t.needOccupied);return;}
  const asked=askedRelease(bed);if(asked)setReleaseAsked({...asked,bed:bed.bed,name:occupantOf(bed)});};
 /** The name found meanwhile, else the one shown when the question opened (the patient may have left the board). */
 const askedName=(a:{patientId:string|null;name:string})=>a.patientId&&who[a.patientId]?patientLabel(who[a.patientId],lang):a.name;
 const executeRelease=()=>{
  const asked=releaseAsked;setReleaseAsked(null);
  if(!asked)return;
  // PATIENT SAFETY: the board was read again under the question and somebody else is in the bed, or nobody.
  if(!stillThere(asked,beds)){setNotice(t.releaseChanged);return;}
  const intent=["release",asked.assignmentId,f.releaseReason].join("|");
  void run("release/"+asked.assignmentId,{commandId:commandFor(intent),reason:f.releaseReason},intent).then(ok=>{if(ok)setBedForm("");});
 };
 const service=(inService:boolean)=>{
  if(!bed){setNotice(t.pick);return;}
  if(!inService){setConfirmOutOfService(true);return;}
  void run("service/"+bed.bedId,{expectedRevision:bed.revision,inService:true},["service",bed.bedId,bed.revision,"in"].join("|"));
 };
 const executeOutOfService=()=>{
  setConfirmOutOfService(false);
  if(!bed)return;
  void run("service/"+bed.bedId,{expectedRevision:bed.revision,inService:false},["service",bed.bedId,bed.revision,"out"].join("|"));
 };
 const transfer=()=>{if(transferWhy){setNotice(transferWhy);return;}
  if(!bedOnBoard(bed)){setNotice(t.pick);return;}
  const intent=["transfer",f.encounter.toLowerCase(),bed!.bedId,f.transferReason].join("|");
  void run("transfer/"+f.encounter.toLowerCase(),{commandId:commandFor(intent),toBedId:bed!.bedId,reason:f.transferReason},intent).then(ok=>{if(ok)void closeTransfer(f.patient,f.encounter,ward);});};
 /** After the move: when it carries out an accepted transfer to this ward, the transfer is recorded as done, so it leaves the Transfers list.
  *  Reading or recording may be refused for this role; the move itself is saved either way and the notice says when the transfer stays open. */
 const closeTransfer=async(patient:string,encounter:string,movedTo:string)=>{
  if(!uuid.test(patient)||!uuid.test(encounter))return;
  const s=await readEncounterSummary(patient,encounter);
  if(!("revision" in s)||!s.adt?.transferAccepted||s.adt.transferDestination?.toLowerCase()!==movedTo.toLowerCase())return;
  const key=["transfer-done",encounter.toLowerCase(),s.revision].join("|");
  const r=await postEncounterCommand(patient,encounter,"adt-commands","encounter.record_accepted_transfer",{},s.revision,commandFor(key));
  if(r.ok){delete intents.current[key];return;}
  setNotice(lang==="fr"?"Patient déplacé, mais le transfert reste ouvert dans la liste des transferts.":"Patient moved, but the transfer stays open in the Transfers list.");
 };
 const lookup=async()=>{
  if(!uuid.test(f.encounter)){setNotice(t.needStay);return;}
  const r=await bff<{ward:string;bed:string}>("beds","GET","placement/"+f.encounter.toLowerCase());
  setNotice(r.ok?t.found+": "+r.data.ward+" / "+r.data.bed:r.status===404?t.none:refusedMessage(t.denied,r.error,lang));
 };

 const activeWard=wards.find(w=>w.wardId===ward);
 const activeWardInfo=activeWard?resolveWardInfo(activeWard,lang):null;
 const bedKind=(b:Bed):"free"|"reserved"|"occupied"|"out"=>b.status==="OUT_OF_SERVICE"?"out":b.assignmentId?"occupied":b.reservation?"reserved":"free";
 const dirtyBedsCount=beds.filter(b=>metaOf(b).evs!=="CLEAN").length;
 const isoBedsCount=beds.filter(b=>metaOf(b).iso!=="NONE").length;
 const freeCleanCount=beds.filter(b=>bedKind(b)==="free"&&metaOf(b).evs==="CLEAN").length;
 const overdueRoundsCount=beds.filter(b=>Boolean(b.patientId&&b.nextRoundDueAt&&Date.parse(b.nextRoundDueAt)<tick)).length;
 const wardOccPct=activeWard&&activeWard.bedsInService>0?Math.round((activeWard.occupied/activeWard.bedsInService)*100):0;
 const wardPressure=activeWard&&activeWard.bedsInService>0&&activeWard.free===0?"full":wardOccPct>=85?"high":"ok";

 const bedTabs:TabItem<BedFilter>[]=[
  {key:"all",label:t.all,count:beds.length},
  {key:"free",label:t.free,count:beds.filter(b=>bedKind(b)==="free").length},
  {key:"reserved",label:t.reservedState,count:beds.filter(b=>bedKind(b)==="reserved").length},
  {key:"occupied",label:t.occupied,count:beds.filter(b=>bedKind(b)==="occupied").length},
  {key:"dirty",label:t.dirty,count:dirtyBedsCount,urgent:dirtyBedsCount>0},
  {key:"isolation",label:t.isolation,count:isoBedsCount,urgent:isoBedsCount>0},
  {key:"out",label:t.outOfService,count:beds.filter(b=>bedKind(b)==="out").length,urgent:true}
 ];

 const q=bedQuery.trim().toLowerCase();
 const visibleBeds=beds.filter(b=>{
  const m=metaOf(b);
  if(bedFilter==="dirty"&&m.evs==="CLEAN")return false;
  else if(bedFilter==="isolation"&&m.iso==="NONE")return false;
  else if((bedFilter==="free"||bedFilter==="reserved"||bedFilter==="occupied"||bedFilter==="out")&&bedKind(b)!==bedFilter)return false;
  if(!q)return true;
  return b.bed.toLowerCase().includes(q)||(b.room??"").toLowerCase().includes(q)||occupantOf(b).toLowerCase().includes(q)||heldText(b).toLowerCase().includes(q);
 });

 // Group visible beds by room/bay for clear spatial floor plan
 const groupedBays=useMemo(()=>{
  const map=new Map<string,Bed[]>();
  for(const b of visibleBeds){
   const key=b.room?.trim()||(lang==="fr"?"Secteur principal":"Main Bay");
   const arr=map.get(key);
   if(arr)arr.push(b);else map.set(key,[b]);
  }
  return [...map.entries()];
 },[visibleBeds,lang]);

 /** Opens the patient's work on another screen: the patient and the stay travel in memory, the address carries the screen only. */
 const bedsideLink=(target:string,patientId:string,encounterId:string|null,label:ReactNode)=>
  <PatientTaskLink key={target} screen={target} patient={patientId} encounter={encounterId} className="button-secondary b">{label}</PatientTaskLink>;

 // The chosen bed's detail opens in the detail panel over the board (full screen on a phone), never below the bed list.
 const [bedSheet,setBedSheet]=useState(false);
 // Assign and release open their forms in the detail panel: from the page actions or from the chosen bed's panel, never under the board.
 const [bedForm,setBedForm]=useState<""|"assign"|"release"|"move">("");
 /** A bed the person chose; the board also opens on a patient by itself, and that one is never taken for a choice in "Release bed". */
 const picked=useRef("");
 const openBedForm=(kind:"assign"|"release")=>{
  setBedSheet(false);setNotice("");
  // The cashier's wait and the reason belong to the patient before: kept, "Night release" would free that other patient's bed.
  setClearanceBlocked(null);if(kind==="release")setF(s=>({...s,releaseReason:"DISCHARGED"}));
  if(kind==="release"&&bed&&picked.current!==bed.bedId)setBed(null);
  // A bed held for an admission already names its patient and stay.
  if(kind==="assign"&&bed&&!bed.assignmentId&&bed.reservation)setF(s=>({...s,patient:bed.reservation!.patientId,encounter:bed.reservation!.encounterId}));
  setBedForm(kind);
 };
 /** Free, in-service beds; the ones ready for anybody (clean, no isolation, no cohort) come first. */
 const readyBed=(b:Bed)=>{const m=metaOf(b);return bedKind(b)==="free"&&m.evs==="CLEAN"&&m.iso==="NONE"&&m.cohort==="ANY";};
 const dirtyWhy=bed&&!bed.assignmentId&&bed.waitsForCleaning?(lang==="fr"?"Ce lit n’est pas encore nettoyé : marquez-le propre, ou choisissez un autre lit. Il peut déjà être réservé.":"This bed is not cleaned yet: mark it clean, or choose another bed. It can already be reserved."):"";
 const freeOf=(list:Bed[])=>{const open=list.filter(b=>b.status==="IN_SERVICE"&&!b.assignmentId);return [...open.filter(readyBed),...open.filter(b=>!readyBed(b))];};
 const bedChoice=(b:Bed)=>t.bed+" "+b.bed+(b.room?" ("+b.room+")":"")+(b.reservation?" · "+heldText(b):"")+safetyNotesFor(b);
 // "Give a bed": the bed held for this admission, else the first ready bed, is chosen already; every other free bed is one choice away.
 useEffect(()=>{
  if(bedForm!=="assign"||!beds.length||(bed&&bed.status==="IN_SERVICE"&&!bed.assignmentId))return;
  const enc=f.encounter.toLowerCase(),held=enc?beds.find(b=>!b.assignmentId&&b.reservation?.encounterId.toLowerCase()===enc):undefined;
  const next=held??freeOf(beds).find(readyBed);
  if(next){picked.current=next.bedId;setBed(next);}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[bedForm,beds,bed,f.encounter]);
 // "Give a bed" on a list hands the patient over: the form opens at once when the stay holds no bed yet. A stay that cannot be read opens nothing.
 const handedAsked=useRef(false);
 useEffect(()=>{
  if(handedAsked.current||screen!=="M04-S04"||state!=="ready"||!beds.length||!handedPatient||!uuid.test(f.encounter))return;
  handedAsked.current=true;
  if(beds.some(b=>b.patientId?.toLowerCase()===handedPatient.toLowerCase()))return;
  let live=true;
  void bff<{ward:string;bed:string}>("beds","GET","placement/"+f.encounter.toLowerCase()).then(r=>{if(live&&!r.ok&&r.status===404)setBedForm("assign");});
  return()=>{live=false;};
 },[screen,state,beds,handedPatient,f.encounter]);
 // "Give the bed" after an accepted transfer: the transfer page opens on the ward that accepted, with the bed asked for when it is still free.
 const destinationRead=useRef(false);
 useEffect(()=>{
  if(destinationRead.current||screen!=="M04-S05"||state!=="ready"||!uuid.test(handedPatient)||!uuid.test(f.encounter))return;
  destinationRead.current=true;
  let live=true;const enc=f.encounter.toLowerCase();
  void (async()=>{
   const s=await readEncounterSummary(handedPatient,enc);
   const to="revision" in s&&s.adt?.transferAccepted?s.adt.transferDestination?.toLowerCase():undefined;
   const target=to?wards.find(w=>w.wardId.toLowerCase()===to):undefined;
   if(!live||!target)return;
   setF(x=>({...x,transferReason:"TRANSFERRED"}));initialPatientRef.current=null;
   await chooseWard(target.wardId);
   const [d,b]=await Promise.all([bff<{details?:{reason?:string}|null}>("beds","GET","transfer-details/"+enc),bff<{beds:Bed[]}>("beds","GET","board/"+target.wardId)]);
   const code=(d.ok?d.data?.details?.reason??"":"").split(" · ").pop()!.trim().toLowerCase();
   const hit=code&&b.ok?b.data.beds.find(x=>x.bed.trim().toLowerCase()===code&&x.status==="IN_SERVICE"&&!x.assignmentId&&(!x.reservation||x.reservation.encounterId.toLowerCase()===enc)):undefined;
   if(live&&hit){picked.current=hit.bedId;setBed(hit);}
  })();
  return()=>{live=false;};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[screen,state,handedPatient,f.encounter]);
 /** "Move to another bed": the patient and the stay are known from the bed; only the new bed is chosen. */
 const [move,setMove]=useState<{ward:string;beds:Bed[]|null;bedId:string;from:string;iso:BedMeta["iso"]}>({ward:"",beds:null,bedId:"",from:"",iso:"NONE"});
 const moveRead=useRef(0);
 const moveTo=async(id:string)=>{
  const mine=++moveRead.current;
  setF(s=>({...s,transferReason:id===ward?"BED_CHANGE":"TRANSFERRED"}));
  if(id===ward){setMove(m=>({...m,ward:id,beds,bedId:""}));return;}
  setMove(m=>({...m,ward:id,beds:null,bedId:""}));
  const r=await bff<{beds:Bed[]}>("beds","GET","board/"+id);
  if(mine!==moveRead.current)return;
  if(!r.ok)setNotice(refusedMessage(t.denied,r.error,lang));
  setMove(m=>({...m,beds:r.ok?r.data.beds:[]}));
 };
 const openMove=(b:Bed)=>{
  if(!b.patientId||!b.encounterId)return;
  setF(s=>({...s,patient:b.patientId!,encounter:b.encounterId!}));setNotice("");
  setMove({ward,beds,bedId:"",from:b.bed,iso:metaOf(b).iso});void moveTo(ward);setBedSheet(false);setBedForm("move");
 };
 const closeMove=()=>{moveRead.current++;setBedForm("");setF(s=>({...s,patient:"",encounter:""}));};
 const submitMove=async()=>{
  const to=move.beds?.find(b=>b.bedId===move.bedId);
  if(!to){setNotice(t.needTarget);return;}
  if(!stay){setNotice(t.needStay);return;}
  if(heldForAnother(to,f.encounter)){setNotice(t.heldOther);return;}
  if(!(await sureIfNoted(t.transfer,to,await isolationNote(move.iso,to))))return;
  const encounter=f.encounter.toLowerCase(),patient=f.patient,toWard=move.ward,intent=["transfer",encounter,to.bedId,f.transferReason].join("|");
  if(await run("transfer/"+encounter,{commandId:commandFor(intent),toBedId:to.bedId,reason:f.transferReason},intent)){closeMove();void closeTransfer(patient,encounter,toWard);}
 };
 const selectBed=(b:Bed)=>{
  picked.current=b.bedId;
  setBedSheet(true);
  setBed(b);
  if(screen==="M04-S05"&&b.patientId&&b.encounterId&&!f.encounter){
   setF(s=>({...s,patient:b.patientId!,encounter:b.encounterId!}));
  }
 };

 const chosenBedMeta=bed?metaOf(bed):null;
 const chosenBed=<>
  <p role="status">{bed?<BedMark/>:null}{bed?t.chosen+": "+bed.bed+(bed.room?" ("+bed.room+")":"")+" · "+stateOf(bed)+(bed.patientId?" · "+occupantOf(bed):bed.reservation?" · "+heldText(bed):""):t.noBed}</p>
  <DetailPanel open={bedSheet&&!!bed} onClose={()=>setBedSheet(false)} closeLabel={lang==="fr"?"Fermer":"Close"} wide
   title={bed?<><BedMark/>{t.bed+" "+bed.bed+(bed.room?" ("+bed.room+")":"")}</>:t.noBed}>
  {bed&&<p className="fnote">{stateOf(bed)+(bed.patientId?" · "+occupantOf(bed):bed.reservation?" · "+heldText(bed):"")}</p>}
  {bed?.patientId&&<>
   <PatientBanner
    name={occupantOf(bed)}
    location={<><BedMark/>{`${activeWard?`${wardHead(activeWardInfo?.wardNumber,activeWard.ward)} · `:""}${t.bed} ${bed.bed}`}</>}
    demographics={bed.assignedAt?`${t.since}: ${showTime(bed.assignedAt)}`:undefined}
    allergy={bedAllergy}
    lang={lang}
   />
   <nav className="cx-row" aria-label={t.openFor}>
    <WardRecordLink patient={bed.patientId} encounter={bed.encounterId} bed={bed.bed} lang={lang}/>
    {bedsideLink("M05-S01",bed.patientId,bed.encounterId,<><FileText aria-hidden="true"/>{t.chart}</>)}
    {bedsideLink("M06-S01",bed.patientId,bed.encounterId,<><Activity aria-hidden="true"/>{t.vitals}</>)}
    {bedsideLink("M09-S01",bed.patientId,bed.encounterId,<><Pill aria-hidden="true"/>{t.mar}</>)}
    <CareChartLink patient={bed.patientId} encounter={bed.encounterId} lang={lang} className="button-secondary b"/>
    {bedsideLink("M04-S06",bed.patientId,bed.encounterId,<><LogOut aria-hidden="true"/>{t.discharge}</>)}
    {bed.encounterId&&<button type="button" className="button-secondary b" data-bed-move="" aria-haspopup={screen==="M04-S04"?"dialog":undefined} onClick={()=>{
     if(screen==="M04-S04"){openMove(bed);return;}
     // The transfer page has its own form under the board: it takes the patient from here.
     setF(s=>({...s,patient:bed.patientId!,encounter:bed.encounterId!}));
     setNotice(t.transferReady);setBedSheet(false);
    }}><ArrowRightLeft aria-hidden="true"/>{t.selectForTransfer}</button>}
    {screen==="M04-S04"&&bed.assignmentId&&<button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>openBedForm("release")}><LogOut aria-hidden="true"/>{t.releaseBed}</button>}
   </nav>
   {bed.clearance&&<div className={"cx-note "+(bed.clearance.cleared?"ok":"warn")+" "+bb.clearanceBox} data-cleared={bed.clearance.cleared?"true":"false"}>
    <div className={bb.clearanceMeta}>
     {bed.clearance.cleared?<ShieldCheck size={16} aria-hidden="true"/>:<AlertTriangle size={16} aria-hidden="true"/>}
     <strong>{t.folioBalance}: {money(bed.clearance.netPayableMinor,bed.clearance.currency,lang,currencyName)}</strong>
     <span>({t.wipShort}: {money(bed.clearance.unbilledWipMinor,bed.clearance.currency,lang,currencyName)})</span>
     <span>· {bed.clearance.cleared?t.cleared:t.balanceDue}</span>
    </div>
    {billingOn&&<Link href={`${screenPath("M19-S01")}?tab=folios&patientId=${bed.patientId.toLowerCase()}${bed.clearance.accountId?`&accountId=${bed.clearance.accountId}`:""}`} className="button-secondary b">
     <Wallet size={14} aria-hidden="true"/>{t.openFolio}
    </Link>}
   </div>}
  </>}
  {screen==="M04-S04"&&bed&&!bed.assignmentId&&bed.status==="IN_SERVICE"&&<div className="cx-row"><button type="button" className="button-primary" data-bed-assign="" aria-haspopup="dialog" onClick={()=>openBedForm("assign")}><UserPlus aria-hidden="true"/>{t.assignBed}</button>
   {bed.reservation&&<button type="button" className="button-secondary b" disabled={busy} onClick={()=>void releaseHeld()}><Bookmark aria-hidden="true"/>{t.releaseHeld}</button>}</div>}
  {bedSheet&&notice&&<p className="fnote" role="status">{notice}</p>}
  {bed&&chosenBedMeta&&<section className="cx-card" data-bed-prep="">
   <div className="cx-row between">
    <b className="cx-title"><span><BedMark/>{t.bedPrep} · {bed.bed}</span></b>
    {chosenBedMeta.evs!=="CLEAN"&&!bed.assignmentId&&<button type="button" className="button-secondary b" onClick={()=>void setMeta(bed,{evs:"CLEAN"})}><Check aria-hidden="true"/>{t.markClean}</button>}
   </div>
   <div className={"cx-fields "+bb.bedsideFields}>
    <label><span>{lang==="fr"?"Nettoyage":"Cleaning"}</span>
     <select className="in" aria-label={`${bed.bed} ${lang==="fr"?"Nettoyage":"Cleaning"}`} value={chosenBedMeta.evs} onChange={e=>void setMeta(bed,{evs:e.target.value as "CLEAN"|"DIRTY"|"IN_PROGRESS"})}>
      <option value="CLEAN">{lang==="fr"?"Propre":"Clean"}</option>
      <option value="DIRTY">{lang==="fr"?"À nettoyer":"To clean"}</option>
      <option value="IN_PROGRESS">{lang==="fr"?"En cours":"In progress"}</option>
     </select>
    </label>
    <label><span>{lang==="fr"?"Isolement":"Isolation"}</span>
     <select className="in" aria-label={`${bed.bed} ${lang==="fr"?"Isolement":"Isolation"}`} value={chosenBedMeta.iso} onChange={e=>void setMeta(bed,{iso:e.target.value as "NONE"|"CONTACT"|"DROPLET"|"AIRBORNE"})}>
      <option value="NONE">{lang==="fr"?"Aucun":"None"}</option>
      <option value="CONTACT">{lang==="fr"?"Contact":"Contact"}</option>
      <option value="DROPLET">{lang==="fr"?"Gouttelettes":"Droplet"}</option>
      <option value="AIRBORNE">{lang==="fr"?"Air":"Airborne"}</option>
     </select>
    </label>
    <label><span>{lang==="fr"?"Cohorte":"Cohort"}</span>
     <select className="in" aria-label={`${bed.bed} ${lang==="fr"?"Cohorte":"Cohort"}`} value={chosenBedMeta.cohort} onChange={e=>void setMeta(bed,{cohort:e.target.value as "ANY"|"F"|"M"})}>
      <option value="ANY">{lang==="fr"?"Indifférent":"Any"}</option><option value="F">{lang==="fr"?"Femme":"Female"}</option><option value="M">{lang==="fr"?"Homme":"Male"}</option>
     </select>
    </label>
    <label><span>{lang==="fr"?"Acuité":"Acuity"}</span>
     <select className="in" aria-label={`${bed.bed} ${lang==="fr"?"Acuité":"Acuity"}`} value={chosenBedMeta.acuity} onChange={e=>void setMeta(bed,{acuity:e.target.value as "STANDARD"|"HIGH"|"CRITICAL"})}>
      <option value="STANDARD">{lang==="fr"?"Standard":"Standard"}</option><option value="HIGH">{lang==="fr"?"Élevée":"High"}</option><option value="CRITICAL">{lang==="fr"?"Critique":"Critical"}</option>
     </select>
    </label>
   {bed.patientId&&<label>
    <span>{lang==="fr"?"Sortie prévue":"Expected discharge"}</span>
    <DateInput className="in" type="date" value={chosenBedMeta.expectedDischarge} onChange={e=>void setMeta(bed,{expectedDischarge:e.target.value})}/>
   </label>}
   </div>
  </section>}
  </DetailPanel>
 </>;

 const stayPickers=(prefix:string)=><>
  <PatientPicker id={prefix+"-pat"} lang={lang} value={f.patient} onChange={v=>setF(s=>({...s,patient:v,encounter:""}))}/>
  <EncounterPicker id={prefix+"-enc"} lang={lang} patient={f.patient} value={f.encounter} onChange={v=>setF(s=>({...s,encounter:v}))}/>
 </>;

  const searchLabel=lang==="fr"?"Rechercher dans cette liste":"Search this list";
  const wardDrawnTitle=fixedWard&&activeWard?wardTitle(activeWardInfo?.wardNumber,activeWard.ward,activeWard.name):current[lang];
  const viewChips=[{key:"table",label:t.table},{key:"grid",label:t.floorplan},...(screen==="M04-S04"?[{key:"rounds",label:t.roundsTab+(overdueRoundsCount>0?" ("+overdueRoundsCount+")":"")}]:[])];
  const bedLinks=(b:Bed)=>b.patientId?<div className="cx-row">
   <WardRecordLink patient={b.patientId} encounter={b.encounterId} bed={b.bed} lang={lang}/>
   {bedsideLink("M05-S01",b.patientId,b.encounterId,<><FileText aria-hidden="true"/>{t.chart}</>)}
   {/* Opens the vital-signs form of this patient at once. The list of past readings stays one press away in the bed's own panel. */}
   <WardRecordLink patient={b.patientId} encounter={b.encounterId} bed={b.bed} lang={lang} act="vitals" icon={Activity} label={t.vitals} className="button-secondary b"/>
   {bedsideLink("M09-S01",b.patientId,b.encounterId,<><Pill aria-hidden="true"/>{t.mar}</>)}
   <CareChartLink patient={b.patientId} encounter={b.encounterId} lang={lang} className="button-secondary b"/>
   {bedsideLink("M04-S06",b.patientId,b.encounterId,<><LogOut aria-hidden="true"/>{t.discharge}</>)}
  </div>:bedKind(b)==="free"&&metaOf(b).evs!=="CLEAN"?<div className="cx-row"><button type="button" className="button-secondary b" aria-label={t.markClean+" · "+b.bed} onClick={()=>void setMeta(b,{evs:"CLEAN"})}><Check aria-hidden="true"/>{t.markClean}</button></div>:"—";
  /** An empty bed that still waits for cleaning never reads as simply free. */
  const cleaningWords=(b:Bed)=>{const m=metaOf(b).evs;return bedKind(b)!=="free"||m==="CLEAN"?"":" · "+(m==="DIRTY"?(lang==="fr"?"À nettoyer":"To clean"):(lang==="fr"?"Nettoyage en cours":"Cleaning in progress"));};
  const drawnBoard=<>
   <Head variant="stock" icon={BedDouble} title={wardDrawnTitle} sub={screen==="M04-S04"?t.inpatientsSub:undefined} actions={<>
    {screen==="M04-S04"&&state==="ready"&&<>
     <button type="button" className="button-primary b" data-open-assign-bed="" aria-haspopup="dialog" onClick={()=>openBedForm("assign")}><UserPlus aria-hidden="true"/><span>{t.assignBed}</span></button>
     <button type="button" className="button-secondary b" data-open-release-bed="" aria-haspopup="dialog" onClick={()=>openBedForm("release")}><LogOut aria-hidden="true"/><span>{t.releaseBed}</span></button>
     {/* Drawn "Add a bed": goes to the bed form of the ward administration below, for those who may use it. */}
     {mayAddBed&&<button type="button" className="button-secondary b" onClick={()=>{const code=document.getElementById("wa-code");code?.scrollIntoView({block:"center"});code?.focus();}}><Plus aria-hidden="true"/><span>{lang==="fr"?"Ajouter un lit":"Add a bed"}</span></button>}</>}
    {state==="ready"&&<><PrintListLink list="beds" className="button-secondary b" label={["Print bed list","Imprimer la liste des lits"]}/><PrintListLink list="ward-census" className="button-secondary b" label={["Print ward patients","Imprimer les patients du service"]}/></>}
    {/* Asking for an admission is the doctor's or nurse's step; the ward manager gives the bed. */}
    {mayAskStay&&<WardFormButton k="admission" l={lang==="fr"?"fr":"en"}/>}
    <OutsideShell><label className="fsel" htmlFor="bb-lang">{t.language}<select id="bb-lang" value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></>}/>
   <p className="fnote" role="note">{t.warning}</p>
   <OutsideShell><nav className="cx-row" data-workspace-peer-navigation aria-label={lang==="fr"?"Gestion des lits":"Bed management"}>{screens.map(s2=><Link key={s2.id} className="button-secondary b" data-screen-id={s2.id} href={screenPath(s2.id)} aria-current={s2.id===screen?"page":undefined}>{s2.id==="M04-S04"?<BedDouble aria-hidden="true"/>:<ArrowRightLeft aria-hidden="true"/>}<span>{s2[lang]}</span></Link>)}</nav></OutsideShell>
   <div aria-live="polite">{notice&&<p className="fnote" role="status">{notice}</p>}</div>
   {state==="loading"&&<StateMessage kind="loading" message={t.loading} lang={lang}/>}
   {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
   {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
   {state==="error"&&<StateMessage kind="error" message={t.unavailable} onRetry={()=>void refresh()} lang={lang}/>}
   {state==="ready"&&feed&&read&&<div aria-live="polite" data-bed-projection-state={feed.state} data-bed-figures-old={read.old}>
    <p className={cx("fnote",read.old&&"crit")}>{read.message}</p>
    <p className={cx("fnote",feed.warn&&"crit")}>{feed.message}</p></div>}

   {/* Ward directory: only what ward setup holds is shown; a specialty, floor or wing that was not set up is left out, never invented. */}
   {state==="ready"&&!fixedWard&&<Card id="bb-wards" title={t.wards}>
    {!wards.length?<Empty icon={false}>{t.noWards}</Empty>:<div className="tiles" role="list" aria-label={t.select}>
     {wards.map(w=>{
      const info=resolveWardInfo(w,lang);const Icon=info.Icon;
      const pct=w.bedsInService>0?Math.round((w.occupied/w.bedsInService)*100):0;
      const full=w.bedsInService>0&&w.free===0;
      return <button key={w.wardId} type="button" role="listitem" className={cx("tile",full&&"od")} aria-pressed={ward===w.wardId} onClick={()=>void chooseWard(w.wardId)}>
       <Icon aria-hidden="true"/><b>{w.ward}{info.wardNumber&&!sameCode(info.wardNumber,w.ward)?" · "+info.wardNumber:""}</b>
       <small>{w.name}</small>
       {[info.specialtyLabel,info.floor,info.wing].some(Boolean)&&<small>{[info.specialtyLabel,info.floor,info.wing].filter((v):v is string=>Boolean(v)).join(" · ")}</small>}
       <small>{w.occupied}/{w.bedsInService} {t.occupied.toLowerCase()} · {w.free} {t.free.toLowerCase()}{w.bedsOutOfService>0?" · "+w.bedsOutOfService+" "+t.outOfService.toLowerCase():""} · {pct}%</small>
      </button>;
     })}
    </div>}
   </Card>}

   {ward&&<>
    <div className="cx-bar"><h2 style={{display:"flex",alignItems:"center",gap:8}}>{activeWardInfo&&<activeWardInfo.Icon aria-hidden="true"/>}{activeWard?<>{wardTitle(activeWardInfo?.wardNumber,activeWard.ward,activeWard.name)}{activeWard.name?.trim()&&<span className="visually-hidden"> ({wardHead(activeWardInfo?.wardNumber,activeWard.ward)})</span>}</>:t.beds}</h2>
     <Chips label={lang==="fr"?"Affichage du service":"Ward view"} items={viewChips} active={bedView} onChange={k=>setBedView(k as typeof bedView)}/></div>
    {activeWard&&<Kpis label={lang==="fr"?"Synthèse de l’unité":"Ward occupancy and turnover summary"} items={[
     {key:"occ",icon:BedDouble,label:lang==="fr"?"Occupation du service":"Ward occupancy",value:wardOccPct+"%",sub:activeWard.occupied+" / "+activeWard.bedsInService+" "+t.inService.toLowerCase(),tone:wardPressure==="full"?"urg":wardPressure==="high"?"warn":undefined},
     {key:"free",icon:Check,label:lang==="fr"?"Lits libres & propres":"Free & ready",value:freeCleanCount,sub:beds.filter(b=>bedKind(b)==="free").length+" "+t.free.toLowerCase(),tone:"ok"},
     {key:"dirty",icon:Ban,label:t.dirty,value:dirtyBedsCount,sub:lang==="fr"?"À nettoyer / en cours":"Dirty / in progress",tone:dirtyBedsCount>0?"warn":undefined},
     {key:"iso",icon:ShieldCheck,label:t.isolation,value:isoBedsCount,sub:lang==="fr"?"Précautions actives":"Active precautions",tone:isoBedsCount>0?"warn":undefined},
     {key:"rounds",icon:Clock,label:t.roundsTab,value:overdueRoundsCount,sub:lang==="fr"?"Tournées en retard":"Overdue rounds",tone:overdueRoundsCount>0?"urg":undefined}]}/>}

    {bedView!=="rounds"&&<>
     {beds.length>0&&<div className="cx-card"><div className="cx-bar fil">
      <SearchBox value={bedQuery} onChange={setBedQuery} label={t.searchBeds||searchLabel}/>
      <span className="cx-count" role="status">{visibleBeds.length} / {beds.length}</span></div>
      <Chips label={t.searchBeds||searchLabel} items={bedTabs.map(x=>({key:x.key,label:x.label,count:x.count??0}))} active={bedFilter} onChange={k=>setBedFilter(k as BedFilter)}/>
      <p className="fnote" role="note">{t.metaSynced}</p></div>}
     {!beds.length?<Empty icon={false}>{t.noBeds}</Empty>:!visibleBeds.length?<Empty icon={false}>{t.noMatchingBeds}</Empty>:bedView==="grid"?<>
      {groupedBays.map(([bayName,bayBeds])=><Card key={bayName} id={"bay-"+bayName} title={bayName} actions={<span className="cx-count">{bayBeds.filter(x=>bedKind(x)==="occupied").length}/{bayBeds.length} {t.occupied.toLowerCase()}</span>}>
       <div className="tiles">{bayBeds.map(b=>{
        const kind=bedKind(b),m=metaOf(b),isSel=bed?.bedId===b.bedId;
        const roundOverdue=Boolean(b.patientId&&b.nextRoundDueAt&&Date.parse(b.nextRoundDueAt)<tick);
        return <button key={b.bedId} type="button" className={cx("tile",(kind==="out"||roundOverdue)&&"od")} data-kind={kind} data-selected={isSel||undefined} aria-pressed={isSel} onClick={()=>selectBed(b)}>
         {kind==="reserved"?<Bookmark aria-hidden="true"/>:<BedSingle aria-hidden="true"/>}<b>{b.bed}{m.iso!=="NONE"?" · "+(lang==="fr"?"isolement":"isolation"):""}</b>
         <small className={kind==="reserved"?bb.bedStateLabel:undefined} data-kind={kind}>{stateOf(b)}{b.assignedAt?" · "+t.since+": "+showTime(b.assignedAt):""}</small>
         {b.patientId&&<small>{occupantOf(b)}</small>}
         {kind==="reserved"&&<small>{heldText(b)}</small>}
         {b.equipment&&b.equipment.length>0&&<small>{b.equipment.map(eq=>equipmentInfo(eq,lang).label).join(" · ")}</small>}
         {b.patientId&&<small data-due={roundOverdue?"overdue":undefined}>{roundOverdue?t.roundOverdue:b.lastRoundAt?`${t.roundOk} ${showTime(b.lastRoundAt)}`:(lang==="fr"?"Aucune tournée":"No round yet")}{!b.nextRoundDueAt?" · "+t.noRoundFrequency:""}{b.lastNews2!=null?" · NEWS2 "+b.lastNews2:""}</small>}
         {(m.iso!=="NONE"||m.acuity!=="STANDARD"||m.evs!=="CLEAN"||m.cohort!=="ANY"||Boolean(m.expectedDischarge))&&<small>
          {[m.acuity!=="STANDARD"?(m.acuity==="CRITICAL"?(lang==="fr"?"Acuité critique":"Critical acuity"):(lang==="fr"?"Acuité élevée":"High acuity")):"",
           m.iso!=="NONE"?(lang==="fr"?"Isolement : ":"Isolation: ")+(m.iso==="CONTACT"?"Contact":m.iso==="DROPLET"?(lang==="fr"?"Gouttelettes":"Droplet"):(lang==="fr"?"Air":"Airborne")):"",
           m.evs!=="CLEAN"?(m.evs==="DIRTY"?(lang==="fr"?"À nettoyer":"To clean"):(lang==="fr"?"Nettoyage en cours":"Cleaning in progress")):"",
           m.cohort!=="ANY"?(lang==="fr"?"Cohorte : ":"Cohort: ")+m.cohort:"",
           m.expectedDischarge?(lang==="fr"?"Sortie : ":"Discharge: ")+m.expectedDischarge:""].filter(Boolean).join(" · ")}</small>}
        </button>;})}</div>
      </Card>)}
     </>:<Card id="bb-beds" title={t.beds} flush><Table caption={t.beds} cols={[t.bed,lang==="fr"?"Secteur":"Bay / Room",t.state,t.occupant,t.since,t.openFor]} rows={visibleBeds.map(b=>({key:b.bedId,selected:bed?.bedId===b.bedId||undefined,cells:[
      <button key="b" className="button-secondary b" type="button" aria-pressed={bed?.bedId===b.bedId} onClick={()=>selectBed(b)}><BedSingle aria-hidden="true"/><span>{b.bed}</span></button>,
      b.room||"—",bedKind(b)==="reserved"?<span key="s" className={bb.bedStateLabel} data-kind="reserved">{stateOf(b)}</span>:stateOf(b)+cleaningWords(b),<b key="o">{heldText(b)||occupantOf(b)}</b>,b.assignedAt?showTime(b.assignedAt):"—",bedLinks(b)]}))}/></Card>}
    </>}
   </>}
  </>;

  return <div lang={lang} data-screen-id={screen}><WardShell>
  {drawnBoard}
  <section className={styles.root+" "+drawnStyles.page+" "+bb.lowerPart}>
  {ward&&bedView==="rounds"&&activeWard&&<div className="cx-card"><WardRoundsPanel
    wardId={activeWard.wardId}
    wardLabel={wardTitle(activeWardInfo?.wardNumber,activeWard.ward,activeWard.name)}
    beds={beds}
    lang={lang}
    initialPatient={handedPatient||bed?.patientId||undefined}
    onRoundRecorded={()=>loadBeds(activeWard.wardId)}
   /></div>}
  {screen==="M04-S04"&&state==="ready"&&activeWard&&bedView!=="rounds"&&<div data-inpatients-drawn="">
   <div className={drawnStyles.section} data-free-beds=""><b><BedMark/>{t.beds}</b><p>{beds.some(b=>bedKind(b)==="free")?t.freeBeds+": "+beds.filter(b=>bedKind(b)==="free").map(b=>{const words=cleaningWords(b).replace(" · ","");return b.bed+(words?" ("+words+")":"");}).join(" · "):t.noFreeBeds}</p></div>
   {mayNurse&&<WardCarePlans lang={lang} beds={beds} nameOf={id=>patientLabel(who[id],lang)}/>}
   {/* The sheet for the nurses who take over: every bed with a patient and its warning score, seen before it is printed. */}
   <PrintRow><PrintListButton l={lang} title={["Handover sheet","Feuille de relève"]} cols={[["Bed","Lit"],["Patient","Patient"],["Warning score","Score d’alerte"]]}
    rows={beds.filter(b=>b.patientId).map(b=>[b.bed,occupantOf(b),b.lastNews2==null?"—":String(b.lastNews2)])}/></PrintRow>
   <ChartGrid data-inpatients-charts="">
    <ChartCard title={t.scoreChart}><Bars rows={beds.filter(b=>b.patientId&&b.lastNews2!=null).map(b=>[b.bed,b.lastNews2 as number] as ChartRow)} empty={t.noScores}/></ChartCard>
    {mayNurse&&<ChartCard title={t.checksChart}><ChecksLeft lang={lang} beds={beds}/></ChartCard>}
   </ChartGrid>
  </div>}
  {screen==="M04-S04"&&<div className="cx-card">
   {chosenBed}
   <DetailPanel open={bedForm==="assign"} onClose={()=>{setBedForm("");setIsoNeed("NONE");}} title={t.assignBed} closeLabel={lang==="fr"?"Fermer":"Close"} wide>
   <p role="status">{bed?<BedMark/>:null}{bed?t.chosen+": "+bed.bed+(bed.room?" ("+bed.room+")":"")+" · "+stateOf(bed)+(bed.patientId?" · "+occupantOf(bed):bed.reservation?" · "+heldText(bed):""):t.noBed}</p>
   {notice&&<p className="fnote" role="status">{notice}</p>}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(assignWhy){void assign();return;}void admitNote(bed).then(note=>sureIfNoted(t.assign,bed,note)).then(ok=>{if(ok)void assign();});}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.assign} columns={2}>{stayPickers("bb")}
     {wards.length>1&&!fixedWard&&<Field label={t.moveWard} lang={lang}><select id="bb-as-ward" value={ward} onChange={e=>void chooseWard(e.target.value)}>{wards.map(w=><option key={w.wardId} value={w.wardId}>{wardTitle(resolveWardInfo(w,lang).wardNumber,w.ward,w.name)+" · "+w.free+" "+t.free.toLowerCase()}</option>)}</select></Field>}
     <Field label={t.moveBed} lang={lang} required><select id="bb-as-bed" value={free&&bed?bed.bedId:""} onChange={e=>{const b=beds.find(x=>x.bedId===e.target.value);if(b){picked.current=b.bedId;setBed(b);}}}>
      <option value="">{freeOf(beds).length?t.chooseBed:t.noFreeBeds}</option>{freeOf(beds).map(b=><option key={b.bedId} value={b.bedId}>{bedChoice(b)}</option>)}</select></Field>
     <Field label={lang==="fr"?"Isolement du patient":"Isolation for the patient"} lang={lang}><select id="bb-as-iso" value={isoNeed} onChange={e=>setIsoNeed(e.target.value as BedMeta["iso"])}>{(Object.keys(ISO_LABEL) as BedMeta["iso"][]).map(k=><option key={k} value={k}>{ISO_LABEL[k][lang]}</option>)}</select></Field>
    </FormSection>
    <div className="cx-row"><button className="button" type="submit" disabled={busy||Boolean(assignWhy||dirtyWhy)} aria-describedby={assignWhy||dirtyWhy?"bb-assign-why":undefined}><UserPlus aria-hidden="true"/>{t.assign}</button>
     <button className={act.secondary} type="button" disabled={busy||Boolean(assignWhy)} aria-describedby="bb-reserve-hint" onClick={()=>void admitNote(bed).then(note=>sureIfNoted(t.reserve,bed,note)).then(ok=>{if(ok)void reserve();})}><BedSingle aria-hidden="true"/>{t.reserve}</button></div>
    <p id="bb-reserve-hint" className={bb.roundsSub}>{t.reserveHint}</p>
    {(assignWhy||dirtyWhy)&&<small id="bb-assign-why">{assignWhy||dirtyWhy}</small>}
    {heldElsewhere&&<div className="cx-row"><button className={act.secondary} type="button" disabled={busy} onClick={()=>void releaseHeld()}><Bookmark aria-hidden="true"/>{t.releaseHeld}</button></div>}
    {elsewhere&&elsewhere===f.encounter.toLowerCase()&&<div className="cx-row"><button className={act.secondary} type="button" disabled={busy} onClick={()=>void releaseElsewhere()}><Bookmark aria-hidden="true"/>{t.releaseOther}</button></div>}
   </form>
   </DetailPanel>
   <DetailPanel open={bedForm==="release"} onClose={()=>setBedForm("")} title={t.releaseBed} closeLabel={lang==="fr"?"Fermer":"Close"}>
   <p role="status">{bed?<BedMark/>:null}{bed?t.chosen+": "+bed.bed+(bed.room?" ("+bed.room+")":"")+" · "+stateOf(bed)+(bed.patientId?" · "+occupantOf(bed):bed.reservation?" · "+heldText(bed):""):t.noBed}</p>
   {notice&&<p className="fnote" role="status">{notice}</p>}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();release();}}>
    <FormSection legend={t.release} columns={2}>
     <Field label={t.bed} lang={lang} required><select id="bb-rel-bed" value={bed?.assignmentId?bed.bedId:""} onChange={e=>{const b=beds.find(x=>x.bedId===e.target.value);if(b){picked.current=b.bedId;setClearanceBlocked(null);setBed(b);}}}>
      <option value="">{t.chooseBed}</option>{beds.filter(b=>b.assignmentId).map(b=><option key={b.bedId} value={b.bedId}>{t.bed+" "+b.bed+" · "+occupantOf(b)}</option>)}</select></Field>
     <Field label={t.reason} lang={lang} required><select id="bb-rel" value={f.releaseReason} onChange={e=>setF(s=>({...s,releaseReason:e.target.value as typeof RELEASE[number]}))}>{RELEASE.map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
    </FormSection>
    {bed?.assignmentId&&<NotARelease lang={lang} patient={bed.patientId} encounter={bed.encounterId} bed={bed.bed}/>}
    <div className="cx-row"><button className={act.secondary+" button"} type="submit" disabled={busy||!bed?.assignmentId} aria-describedby={bed?.assignmentId?undefined:"bb-release-why"}><LogOut aria-hidden="true"/>{t.release}</button></div>
    {!bed?.assignmentId&&<small id="bb-release-why">{t.needOccupied}</small>}
    {clearanceBlocked&&<PaymentWait lang={lang} code={clearanceBlocked.code} busy={busy} patientId={bed?.patientId}
     onGoOn={g=>{const {commandId:_first,...rest}=clearanceBlocked.body;const again={...rest,withoutPayment:g};const intent=[clearanceBlocked.route,JSON.stringify(again)].join("|");void run(clearanceBlocked.route,{commandId:commandFor(intent),...again},intent).then(ok=>{if(ok)setBedForm("");});}}/>}
   </form>
   </DetailPanel>
   <DetailPanel open={bedForm==="move"} onClose={closeMove} title={t.selectForTransfer} closeLabel={lang==="fr"?"Fermer":"Close"}>
   <p role="status"><BedMark/>{patientLabel(chosenName[f.patient],lang)+" · "+t.found+": "+move.from}</p>
   {notice&&<p className="fnote" role="status">{notice}</p>}
   <form className="form-stack" data-bed-move-form="" noValidate onSubmit={e=>{e.preventDefault();void submitMove();}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.transfer} columns={2}>
     {wards.length>1&&<Field label={t.moveWard} lang={lang} required><select id="bb-mv-ward" value={move.ward} onChange={e=>void moveTo(e.target.value)}>{wards.map(w=><option key={w.wardId} value={w.wardId}>{wardTitle(resolveWardInfo(w,lang).wardNumber,w.ward,w.name)+" · "+w.free+" "+t.free.toLowerCase()}</option>)}</select></Field>}
     <Field label={t.moveBed} lang={lang} required><select id="bb-mv-bed" value={move.bedId} disabled={!move.beds} onChange={e=>{const bedId=e.target.value;setMove(m=>({...m,bedId}));}}>
      <option value="">{!move.beds?t.loading:freeOf(move.beds).length?t.chooseBed:t.moveNone}</option>{freeOf(move.beds??[]).map(b=><option key={b.bedId} value={b.bedId} disabled={b.waitsForCleaning===true}>{bedChoice(b)}</option>)}</select></Field>
     <Field label={t.transferReason} lang={lang} required><select id="bb-mv-reason" value={f.transferReason} onChange={e=>setF(s=>({...s,transferReason:e.target.value as "BED_CHANGE"|"TRANSFERRED"}))}>{(["BED_CHANGE","TRANSFERRED"] as const).map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
    </FormSection>
    <div className="cx-row"><button className="button" type="submit" disabled={busy||!move.bedId} aria-describedby={move.bedId?undefined:"bb-mv-why"}><ArrowRightLeft aria-hidden="true"/>{t.selectForTransfer}</button></div>
    {!move.bedId&&<small id="bb-mv-why">{t.needTarget}</small>}
   </form>
   </DetailPanel>
   <h3>{t.serviceTitle}</h3>
   <div className="cx-row"><button className={act.secondary+" button"} type="button" disabled={busy||!bed||bed.status!=="IN_SERVICE"||!!bed.assignmentId} onClick={()=>service(false)}><Ban aria-hidden="true"/>{t.takeOut}</button><button className={act.secondary+" button"} type="button" disabled={busy||!bed||bed.status!=="OUT_OF_SERVICE"} onClick={()=>service(true)}><Check aria-hidden="true"/>{t.putIn}</button></div>
  </div>}

  {screen==="M04-S05"&&<div className="cx-card">
   {chosenBed}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(transferWhy){transfer();return;}void (async()=>{
    const from=beds.find(b=>!!b.encounterId&&b.encounterId.toLowerCase()===f.encounter.toLowerCase()),note=from&&bed?await isolationNote(metaOf(from).iso,bed):"";
    if(await sureIfNoted(t.transfer,bed,note))transfer();})();}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.transfer} columns={2}>
     {stayPickers("tc")}
     <Field label={t.moveBed} lang={lang} required><select id="tc-bed" value={free&&bed?bed.bedId:""} onChange={e=>{const b=beds.find(x=>x.bedId===e.target.value);if(b){picked.current=b.bedId;setBed(b);}}}>
      <option value="">{freeOf(beds).length?t.chooseBed:t.noFreeBeds}</option>{freeOf(beds).map(b=><option key={b.bedId} value={b.bedId} disabled={b.waitsForCleaning===true}>{bedChoice(b)}</option>)}</select></Field>
     <Field label={t.transferReason} lang={lang} required><select id="tc-reason" value={f.transferReason} onChange={e=>setF(s=>({...s,transferReason:e.target.value as "BED_CHANGE"|"TRANSFERRED"}))}>{(["BED_CHANGE","TRANSFERRED"] as const).map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
    </FormSection>
    <div className="cx-row"><button className="button" type="submit" disabled={busy||Boolean(transferWhy||dirtyWhy)} aria-describedby={transferWhy||dirtyWhy?"tc-why":undefined}><ArrowRightLeft aria-hidden="true"/>{t.transfer}</button><button className={act.secondary+" button"} type="button" disabled={busy||!uuid.test(f.encounter)} onClick={()=>void lookup()}><Search aria-hidden="true"/>{t.lookup}</button></div>
    {(transferWhy||dirtyWhy)&&<small id="tc-why">{transferWhy||dirtyWhy}</small>}
   </form>
  </div>}

  {screen==="M04-S04"&&<WardAdminPanel lang={lang} ward={ward} wardName={activeWard?wardTitle(activeWardInfo?.wardNumber,activeWard.ward,activeWard.name):undefined} onCreated={chooseWard} onManage={setMayAddBed} onChanged={async()=>{await load();if(ward)await loadBeds(ward);}}/>}
  {screen==="M04-S04"&&<CensusPanel lang={lang}/>}
  {screen==="M04-S05"&&<TransferCommandsPanel lang={lang}/>}
  {screen==="M04-S05"&&<DispositionPanel lang={lang}/>}
  <ConfirmDialog
   open={releaseAsked!==null}
   lang={lang}
   tone="danger"
   busy={busy}
   title={t.confirmReleaseTitle}
   message={releaseAsked?(lang==="fr"
    ?`Libérer le lit ${releaseAsked.bed} (${askedName(releaseAsked)}) avec le motif « ${stateLabel(f.releaseReason,lang)} » ?`
    :`Release bed ${releaseAsked.bed} (${askedName(releaseAsked)}) with reason "${stateLabel(f.releaseReason,lang)}"?`):""}
   confirmLabel={t.confirmReleaseAction}
   onCancel={()=>setReleaseAsked(null)}
   onConfirm={executeRelease}
  />
  <ConfirmDialog
   open={confirmOutOfService&&Boolean(bed)}
   lang={lang}
   tone="danger"
   busy={busy}
   title={t.confirmOutTitle}
   message={bed?(lang==="fr"
    ?`Mettre le lit ${bed.bed} hors service ? Il ne pourra recevoir aucun patient tant qu'il ne sera pas remis en service.`
    :`Take bed ${bed.bed} out of service? No patient can be assigned until it is returned to service.`):""}
   confirmLabel={t.confirmOutAction}
   onCancel={()=>setConfirmOutOfService(false)}
   onConfirm={executeOutOfService}
  />
  {dialog}
  <p className={styles.footer}>{t.notCertified}</p>
 </section></WardShell></div>;
}