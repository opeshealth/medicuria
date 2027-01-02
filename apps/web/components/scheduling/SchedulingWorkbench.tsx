"use client";
/** Appointments: free times, booking, the day's list, the waiting list and resources. The patient's reference is never kept in the page
   address, and a retried booking does not book twice. */
import {facilityToday,useFacilityProfile} from "../../lib/facility-profile";
import {showDateTime} from "../../lib/facility-format";
import {useModuleOn} from "../../lib/app-shell/viewer-access";
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {DateInput} from "../ui/DateInput";
import {uuidV4} from "../../lib/uuid";
import {serverMessage,stateLabel,refusedMessage} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {detailedPath} from "../../lib/app-shell/detailed-view.mjs";
import {SHARED_ROWS} from "../identity-and-access/admin-it/shared-rows";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import Link from "next/link";
import {X,Search,ArrowLeft,ArrowRight,Ban,Bell,Boxes,CalendarCheck,CalendarClock,CalendarDays,CalendarPlus,CalendarSearch,CheckCheck,ChevronRight,ChevronsDown,CircleCheck,Clock,FileText,Activity,FolderOpen,History,Hourglass,LayoutGrid,Link2,List,ListChecks,Lock,LockOpen,PackagePlus,Printer,RefreshCw,Repeat,TimerOff,UserCheck,Stethoscope,UserX} from "lucide-react";
import {appointmentSlipPrintPath} from "../../lib/print-bound/source-links";
import {BLOCK_REASONS,CLOSURE_REASONS,reasonLabel} from "../../lib/scheduling/reason-codes";
import {referralReasonLabel} from "../../lib/referrals/reason-codes";
import {api,serviceName,uuid,code,type Row} from "../../lib/scheduling/client";
import {IdentityProofIssue} from "../registry/IdentityProofIssue";
import styles from "../../app/workforce/scheduling/scheduling.module.css";
import rd from "./reception-drawn.module.css";
import act from "../shared-pickers/actions.module.css";
import {facilityInputToIso,Badge,FacilityDateTimeInput,Field,FormSection,FormActions,InFrontDialog,RequiredNote,StateMessage,TabList,confirmAccessible} from "../dashboards/kit";
import {HeadAction} from "../ui/PanelHead";
import {sessionMemory} from "../../lib/ui/session-memory";
import {EncounterPicker} from "../shared-pickers/pickers";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {joinFirstPage} from "../../lib/app-shell/first-page.mjs";
import {dayStart} from "../../lib/dashboards/my-work-totals";
import {api as referralApi,type Page as ReferralPage,type Row as ReferralRow} from "../../lib/referrals/client";
import {ResourceSelect,SlotDayPicker,SlotSelect,kindName,resourceName,type ResourceList} from "./pickers";
import {AppointmentPatientBanner} from "./AppointmentPatientBanner";
import {actionTitle,appointmentActions,bookingStep,confirmationText,durationMinutes,durationText,historyLabel,needsConfirmation,reminderEvents,takesReason} from "./appointment-detail.mjs";
import {RosterPanel} from "./RosterPanel";
import {StaleBanner,isStale} from "../dashboards/kit/StaleBanner";
import {OfferedOperationsPicker} from "../content/OfferedOperationsPicker";
import {takeEncounterContext} from "../encounters/encounter-context";
import {setPatientHandoff,takePatientHandoff} from "../encounters/patient-handoff";
import {DetailPanel} from "../ui/DetailPanel";
import {PrintRowsButton,searchedFor} from "../drawn-support/PrintRowsButton";
import {AppointmentStatusTabs} from "./AppointmentStatusTabs";
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import {APPOINTMENT_FILTER_LABELS,APPOINTMENT_FILTER_PARAM,appointmentCounts,appointmentFilterOf,appointmentMatches} from "./appointment-status.mjs";

export type Screen="M02-S01"|"M02-S02"|"M02-S03"|"M02-S04"|"M02-S05";
type Locale="en"|"fr";
/** Badge tone for a slot, appointment or waiting-list status. The badge always shows the status word; colour only supports it. */
function statusTone(status:string|null|undefined):"good"|"info"|"warning"|"urgent"|undefined{
 const s=(status??"").toUpperCase();
 if(["ARRIVED","FULFILLED","COMPLETED","CONFIRMED","OPEN"].includes(s))return "good";
 if(["BOOKED","OFFERED"].includes(s))return "info";
 if(["NO_SHOW","BLOCKED"].includes(s))return "warning";
 return undefined;
}
const SCREEN_ICONS={"M02-S01":CalendarDays,"M02-S02":CalendarPlus,"M02-S03":FileText,"M02-S04":Hourglass,"M02-S05":Boxes};
/** The three tabs the reception drawing shows on Appointments, each one of the screens below. */
const DRAWN_TABS:{id:Screen;en:string;fr:string}[]=[{id:"M02-S01",en:"Calendar",fr:"Calendrier"},{id:"M02-S04",en:"Waiting list",fr:"Liste d’attente"},{id:"M02-S05",en:"Clinic slots",fr:"Créneaux de consultation"}];
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M02-S01",en:"Appointment calendar",fr:"Calendrier des rendez-vous"},
 {id:"M02-S02",en:"Appointment booking",fr:"Réservation d'un rendez-vous"},
 {id:"M02-S03",en:"Appointment details",fr:"Détails du rendez-vous"},
 {id:"M02-S04",en:"Waitlist and rescheduling",fr:"Liste d'attente et reprogrammation"},
 {id:"M02-S05",en:"Resource availability",fr:"Disponibilité des ressources"}
];
const dict={
 en:{language:"Language",subject:"Verified patient",proof:"Patient proof reference",
  resource:"Resource",resourceCode:"Resource code",resourceType:"Resource type",slot:"Open slot",
  start:"Start time",end:"End time",book:"Book appointment",publish:"Publish availability",
  addResource:"Register resource",createWait:"Add to waitlist",offer:"Offer replacement slot",
  accept:"Accept slot offer",move:"Reschedule selected appointment",
  actions:"Lifecycle actions",confirm:"Confirm",arrive:"Mark arrived",fulfil:"Fulfil",cancel:"Cancel",
  noShow:"No-show",select:"Select",status:"Status",date:"Scheduled/created",
  empty:"Nothing in this list yet.",invalid:"Check the marked fields.",allStatuses:"All",statusTabs:"Filter by status",loading:"Loading…",retry:"Try again",
  error:"Not saved: ",done:"Saved.",busy:"Saving",
  unavailable:"The appointments could not be read.",
  details:"Record details",offline:"Offline: commands unavailable.",resources:"Published resources and slots",
  
  
  loadMore:"Load more records",extraSlots:"Room, ward or equipment slot to co-book (optional, up to 4)",
  facilityZone:"Facility time zone",facilityZoneHelp:SHARED_ROWS.tz.note[0],
  zoneNotSet:"Not read yet",setZone:"Save time zone",
  zoneInput:"IANA time zone (for example America/Toronto)",
  alternatives:"This slot is no longer available. Open slots for the same resource in the next 7 days.",noAlternatives:"This slot is no longer available and the resource has no open slots in the next 7 days.",altUnknown:"This slot is no longer available. Select a slot from a resource to see alternatives.",useSlot:"Use this slot",availability:"Open slots for a resource",checkAvailability:"Show open slots",noSlots:"No open slots in this window.",
  windowFrom:"Window start",windowTo:"Window end (at most 31 days)",bookSlot:"Use this slot for booking",
  recurrence:"Recurring availability",ruleStart:"Local start time (HH:MM)",ruleDuration:"Slot length in minutes",
  ruleDays:"Weekdays (1 = Monday to 7 = Sunday, comma separated)",ruleFrom:"First date",ruleUntil:"Last date (within 92 days)",
  expand:"Create recurring slots",created:"slots created",skipped:"skipped (past or overlapping)",
  rosterRequired:"Requires roster coverage",qualification:"Required qualification code (optional)",yes:"Yes",no:"No",
  links:"Encounter and referral links",noLinks:"No links recorded yet.",encounterRef:"Encounter (after arrival)",
  referralRef:"Referral",saveLinks:"Save links (set once)",encounter:"Encounter",referral:"Referral",linkedAt:"Linked at",
  roster:"Roster coverage is supplied by the workforce feed; this screen never creates shifts.",
  priority:"Priority (1 = served first, 9 = last)",prefFrom:"Preferred from (optional)",prefUntil:"Preferred until (optional)",
  offerExpiry:"Offer expires at (optional, within 30 days)",expire:"Offer expired",
  nameEn:"Name in English",nameFr:"Name in French",nameResource:"Name a resource",saveNames:"Save the names",badName:"At most 120 characters",
  expiresAt:"Offer expires",preferredWindow:"Preferred window",blockSlot:"Block slot",unblockSlot:"Reopen slot",
  blockReason:"Block reason",closureReason:"Cancellation or no-show reason (optional)",chooseReason:"Select a reason",noReason:"No reason given",blockedWith:"Blocked with reason",
  historyTitle:"Appointment history",historyEmpty:"No audit events recorded.",historyAction:"Action",historyVersion:"Version",
  historyTime:"Time",historyActor:"Staff reference",
  governance:"Overrides and reminders are disabled until clinical governance and the notification service are connected.",
  unknown:"We could not confirm that this was saved. Check the list before trying again.",
  expired:"Your session has expired. Sign in again; unsaved entries on this screen are not sent.",
  leave:"You have unsaved entries on this screen. Leave without saving?",
  openDetail:"Open appointment detail",nextRecord:"Next record",backCalendar:"Back to appointment calendar",
  findSlots:"Find open slots for this resource",carried:"Carried over from the previous screen",
  workflow:"Scheduling workflow",
  patient:"Patient",time:"Date and time",kind:"Type",day:"Appointments of the day",dayDate:"Date",dayEmpty:"No appointment on this date.",dayMore:"More appointments exist on this date than are shown.",
  slotsTitle:"Slots",appointmentsTitle:"Appointments",waitTitle:"Waiting list",resourcesTitle:"Resources",moveHere:"Move to the chosen slot",moveEmpty:"No requested or confirmed appointment to move.",
  moveSlot:"New slot",moveResource:"Resource of the new slot",serviceDetail:"Resource",duration:"Duration",zoneLabel:"Time zone",slotDetail:"Chosen slot",closure:"Closure reason",
  linked:"Linked",none:"None",addSlot:"Add",removeSlot:"Remove",extraResource:"Co-booked resource",required:"This field is required.",badCode:"Use capital letters, digits and underscores.",
  badRange:"The end must be after the start.",chooseRow:"Select a row in the list to see its actions.",referralsFail:"The referral list could not be read.",handedContext:"Patient",clearContext:"Remove",
  nextClinical:"Next clinical steps",sendTriage:"Send to triage",openEncounter:"Open encounter",openChart:"Clinical chart",printSlip:"Print appointment and preparation slip",
  open:"Open",close:"Close",newAppointment:"New appointment",slotPanel:"Slot",waitPanel:"Waiting list entry",
  appointment:"Appointment",clinician:"Clinician or resource",remindersTitle:"Reminders",noReminders:"No reminder has been requested for this appointment.",
  reminderAt:"Reminder requested",rescheduleTitle:"Move to another slot",rescheduleNote:"Open times of the same clinician or resource. Co-booked rooms or equipment move with it when they are free at the new time.",
  rescheduleGo:"Move to the chosen time",newTime:"New time",goBack:"Go back",reasonNote:"The reason is kept with a cancellation or a no-show.",
  bookingSteps:"Booking steps",stepPatient:"Patient",stepResource:"Clinician or resource",stepSlot:"Date and time",stepBook:"Book",
  pickPatient:"Check the patient's identity, then pick the patient.",pickResource:"Choose the clinician or resource.",pickSlot:"Choose an open time.",
  noActions:"No further action is possible for this appointment.",bookedNote:"Appointment booked. The lists are up to date."},
 fr:{language:"Langue",subject:"Patient vérifié",proof:"Référence de la preuve du patient",
  resource:"Ressource",resourceCode:"Code de ressource",resourceType:"Type de ressource",slot:"Créneau ouvert",
  start:"Début du créneau",end:"Fin du créneau",book:"Réserver le rendez-vous",publish:"Publier la disponibilité",
  addResource:"Ajouter une ressource",createWait:"Ajouter à la liste d'attente",offer:"Proposer un autre créneau",
  accept:"Accepter le créneau proposé",move:"Reprogrammer le rendez-vous sélectionné",
  actions:"Actions de cycle",confirm:"Confirmer",arrive:"Marquer arrivé",fulfil:"Clore la consultation",cancel:"Annuler",
  noShow:"Absence",select:"Sélectionner",status:"État",date:"Planifié/créé",
  empty:"Rien dans cette liste pour le moment.",invalid:"Vérifiez les champs signalés.",allStatuses:"Tous",statusTabs:"Filtrer par état",loading:"Chargement…",retry:"Réessayer",
  error:"Non enregistré : ",done:"Enregistré.",busy:"Enregistrement",
  unavailable:"Les rendez-vous n'ont pas pu être lus.",
  details:"Détails",offline:"Hors connexion : modifications indisponibles.",resources:"Ressources et créneaux publiés",
  
  
  loadMore:"Charger plus d'enregistrements",extraSlots:"Créneau de salle, unité ou équipement à co-réserver (facultatif, 4 au plus)",
  facilityZone:"Fuseau horaire de l'établissement",facilityZoneHelp:SHARED_ROWS.tz.note[1],
  zoneNotSet:"Pas encore lu",setZone:"Enregistrer le fuseau horaire",
  zoneInput:"Fuseau horaire IANA (par exemple America/Toronto)",
  alternatives:"Ce créneau n'est plus disponible. Créneaux ouverts de la même ressource dans les 7 prochains jours :",noAlternatives:"Ce créneau n'est plus disponible et la ressource n'a aucun créneau ouvert dans les 7 prochains jours.",altUnknown:"Ce créneau n'est plus disponible. Sélectionnez un créneau d'une ressource pour voir les alternatives.",useSlot:"Utiliser ce créneau",availability:"Créneaux ouverts d'une ressource",checkAvailability:"Afficher les créneaux ouverts",noSlots:"Aucun créneau ouvert dans cette période.",
  windowFrom:"Début de la période",windowTo:"Fin de la période (31 jours au plus)",bookSlot:"Utiliser ce créneau pour la réservation",
  recurrence:"Disponibilité récurrente",ruleStart:"Heure locale de début (HH:MM)",ruleDuration:"Durée du créneau en minutes",
  ruleDays:"Jours (1 = lundi à 7 = dimanche, séparés par des virgules)",ruleFrom:"Première date",ruleUntil:"Dernière date (92 jours au plus)",
  expand:"Créer les créneaux récurrents",created:"créneaux créés",skipped:"ignorés (passés ou en chevauchement)",
  rosterRequired:"Exige une couverture de garde",qualification:"Code de qualification exigé (facultatif)",yes:"Oui",no:"Non",
  links:"Liens vers la consultation et l'orientation",noLinks:"Aucun lien enregistré.",encounterRef:"Consultation (après l'arrivée)",
  referralRef:"Orientation",saveLinks:"Enregistrer les liens (une seule fois)",encounter:"Consultation",referral:"Orientation",linkedAt:"Lié le",
  roster:"La couverture de garde provient du flux des ressources humaines ; cet écran ne crée jamais de quarts.",
  priority:"Priorité (1 = servi en premier, 9 = en dernier)",prefFrom:"Souhaité à partir de (facultatif)",prefUntil:"Souhaité jusqu'à (facultatif)",
  offerExpiry:"Expiration de l'offre (facultatif, 30 jours au plus)",expire:"Offre expirée",
  nameEn:"Nom en anglais",nameFr:"Nom en français",nameResource:"Nommer une ressource",saveNames:"Enregistrer les noms",badName:"120 caractères au plus",
  expiresAt:"Expiration de l'offre",preferredWindow:"Plage souhaitée",blockSlot:"Bloquer le créneau",unblockSlot:"Rouvrir le créneau",
  blockReason:"Motif de blocage",closureReason:"Motif d’annulation ou d’absence (facultatif)",chooseReason:"Choisir un motif",noReason:"Aucun motif donné",blockedWith:"Bloqué pour le motif",
  historyTitle:"Historique du rendez-vous",historyEmpty:"Aucun événement d'audit enregistré.",historyAction:"Action",historyVersion:"Version",
  historyTime:"Heure",historyActor:"Référence du personnel",
  governance:"Les dérogations et les rappels restent désactivés tant que la gouvernance clinique et le service de notification ne sont pas connectés.",
  unknown:"L'enregistrement n'a pas pu être confirmé. Vérifiez la liste avant de réessayer.",
  expired:"Votre session a expiré. Reconnectez-vous ; les saisies non enregistrées de cet écran ne sont pas envoyées.",
  leave:"Des saisies de cet écran ne sont pas enregistrées. Quitter sans enregistrer ?",
  openDetail:"Ouvrir le détail du rendez-vous",nextRecord:"Enregistrement suivant",backCalendar:"Retour au calendrier des rendez-vous",
  findSlots:"Chercher les créneaux ouverts de cette ressource",carried:"Repris de l'écran précédent",
  workflow:"Parcours de planification",
  patient:"Patient",time:"Date et heure",kind:"Type",day:"Rendez-vous du jour",dayDate:"Date",dayEmpty:"Aucun rendez-vous à cette date.",dayMore:"D'autres rendez-vous existent à cette date.",
  slotsTitle:"Créneaux",appointmentsTitle:"Rendez-vous",waitTitle:"Liste d'attente",resourcesTitle:"Ressources",moveHere:"Déplacer vers le créneau choisi",moveEmpty:"Aucun rendez-vous demandé ou confirmé à déplacer.",
  moveSlot:"Nouveau créneau",moveResource:"Ressource du nouveau créneau",serviceDetail:"Ressource",duration:"Durée",zoneLabel:"Fuseau horaire",slotDetail:"Créneau choisi",closure:"Motif de clôture",
  linked:"Lié",none:"Aucun",addSlot:"Ajouter",removeSlot:"Retirer",extraResource:"Ressource co-réservée",required:"Ce champ est obligatoire.",badCode:"Utilisez des majuscules, des chiffres et des tirets bas.",
  badRange:"La fin doit suivre le début.",chooseRow:"Choisissez une ligne de la liste pour voir ses actions.",referralsFail:"La liste des orientations n'a pas pu être lue.",handedContext:"Patient",clearContext:"Retirer",
  nextClinical:"Suite du parcours clinique",sendTriage:"Envoyer au triage",openEncounter:"Ouvrir la consultation",openChart:"Dossier clinique",printSlip:"Imprimer la fiche de rendez-vous et de préparation",
  open:"Ouvrir",close:"Fermer",newAppointment:"Nouveau rendez-vous",slotPanel:"Créneau",waitPanel:"Inscription sur la liste d'attente",
  appointment:"Rendez-vous",clinician:"Soignant ou ressource",remindersTitle:"Rappels",noReminders:"Aucun rappel n'a été demandé pour ce rendez-vous.",
  reminderAt:"Rappel demandé",rescheduleTitle:"Déplacer vers un autre créneau",rescheduleNote:"Horaires libres du même soignant ou de la même ressource. Les salles ou équipements co-réservés suivent s'ils sont libres au nouvel horaire.",
  rescheduleGo:"Déplacer vers l'horaire choisi",newTime:"Nouvel horaire",goBack:"Revenir",reasonNote:"Le motif est conservé avec une annulation ou une absence.",
  bookingSteps:"Étapes de la réservation",stepPatient:"Patient",stepResource:"Soignant ou ressource",stepSlot:"Date et heure",stepBook:"Réserver",
  pickPatient:"Vérifiez l'identité du patient, puis choisissez-le.",pickResource:"Choisissez le soignant ou la ressource.",pickSlot:"Choisissez un horaire libre.",
  noActions:"Aucune autre action n'est possible pour ce rendez-vous.",bookedNote:"Rendez-vous réservé. Les listes sont à jour."}
} as const;
type Form={patientRef:string;proofId:string;resourceId:string;slotId:string;resourceCode:string;
 resourceType:string;startsAt:string;endsAt:string;offeredSlotId:string;extraSlots:string;rosterRequired:string;
 qualification:string;encounterRef:string;referralRef:string;availFrom:string;availTo:string;timeZone:string;
 ruleStart:string;ruleDuration:string;ruleDays:string;ruleFrom:string;ruleUntil:string;
 priority:string;prefFrom:string;prefUntil:string;offerExpiry:string;blockReason:string;closureReason:string;
 nameEn:string;nameFr:string;renameEn:string;renameFr:string};
const initial:Form={patientRef:"",proofId:"",resourceId:"",slotId:"",
 resourceCode:"",resourceType:"ROOM",startsAt:"",endsAt:"",offeredSlotId:"",extraSlots:"",rosterRequired:"no",
 qualification:"",encounterRef:"",referralRef:"",availFrom:"",availTo:"",timeZone:"",
 ruleStart:"09:00",ruleDuration:"30",ruleDays:"1,2,3,4,5",ruleFrom:"",ruleUntil:"",
 priority:"5",prefFrom:"",prefUntil:"",offerExpiry:"",blockReason:"",closureReason:"",
 nameEn:"",nameFr:"",renameEn:"",renameFr:""};
type Page={items:Row[];nextCursor?:string};
/** defaultTimeZone: the zone given at installation, in use until the hospital saves its own. */
type Facility={configured:boolean;timeZone?:string;version?:number;defaultTimeZone?:string};
type Open={resourceId:string;resourceCode:string;slots:{slotId:string;startsAt:string;endsAt:string}[]};
type LinkView={encounterRef:string|null;referralRef:string|null;linkedAt:string};
type HistoryEvent={action:string;version:number;created_at:string;actor_id?:string};
type Reply={id?:string;status?:string;version?:number;linked?:boolean;slotsCreated?:number;slotsSkipped?:number};
type Detail={startsAt:string;endsAt:string;resourceCode:string;resourceType:string;resourceNameEn?:string|null;resourceNameFr?:string|null;closureReasonCode?:string;resourceId?:string;slotId?:string;version?:number};
type DayItem={appointmentId:string;status:string;patientRef?:string;startsAt:string;endsAt:string;resourceCode:string;resourceType:string;resourceNameEn?:string|null;resourceNameFr?:string|null};
/** The booked resource of a day or detail read, by name in the page language, else its code. */
const readName=(x:{resourceCode:string;resourceNameEn?:string|null;resourceNameFr?:string|null},lang:"en"|"fr")=>serviceName({resource_code:x.resourceCode,name_en:x.resourceNameEn,name_fr:x.resourceNameFr},lang);
type Day={items:DayItem[];truncated?:boolean};
const today=facilityToday;
/**
 * Identity proofs issued in this browser tab, kept in memory only (never in storage or the URL): reception checks a patient's identity once
 * and later bookings for the same patient and purpose reuse it. The scheduling service still decides whether the proof is live; when it has
 * expired the booking is refused and staff check the identity again. Nothing is remembered across a reload or another tab.
 */
type RememberedProof={proofId:string;patientRef:string;purpose:"BOOK"|"WAITLIST";at:number};
const rememberedProofs:RememberedProof[]=[];
function rememberProof(p:RememberedProof){const i=rememberedProofs.findIndex(x=>x.patientRef===p.patientRef&&x.purpose===p.purpose);if(i>=0)rememberedProofs.splice(i,1);rememberedProofs.unshift(p);rememberedProofs.splice(20);}
export function forgetProof(proofId:string){const i=rememberedProofs.findIndex(x=>x.proofId===proofId);if(i>=0)rememberedProofs.splice(i,1);}
/** The identity proof a booking needs: issue one, or take one issued earlier on this page. */
function PatientProofPicker({id,lang,purpose,proofId,patientRef,onChange}:{id:string;lang:Locale;purpose:"BOOK"|"WAITLIST";
 proofId:string;patientRef:string;onChange:(proof:string,patient:string)=>void}){
 const [, setTick]=useState(0);
 const earlier=rememberedProofs.filter(p=>p.purpose===purpose);
 const t=dict[lang],names=usePatientNames([patientRef||undefined,...earlier.map(p=>p.patientRef)]);
 const pickEarlier=(value:string)=>{const hit=earlier.find(p=>p.proofId===value);if(hit)onChange(hit.proofId,hit.patientRef);};
 return <div className={styles.field}>
  <IdentityProofIssue id={id+"-proof"} lang={lang} purpose={purpose} initialPatient={patientRef} onProof={(proof,patient)=>{if(uuid.test(proof)&&uuid.test(patient)){rememberProof({proofId:proof,patientRef:patient,purpose,at:Date.now()});setTick(n=>n+1);}onChange(proof,patient);}}/>
  {earlier.length>0&&<Field label={lang==="fr"?"Identité déjà vérifiée pendant cette session":"Identity already checked in this session"} lang={lang}>
   <select id={id+"-earlier"} value={earlier.some(p=>p.proofId===proofId)?proofId:""} onChange={e=>pickEarlier(e.target.value)}>
    <option value="">{lang==="fr"?"Choisir un patient":"Choose a patient"}</option>
    {earlier.map(p=><option key={p.proofId} value={p.proofId}>{names(p.patientRef)}</option>)}
   </select></Field>}
  <output id={id} aria-live="polite">{patientRef?t.subject+" · "+names(patientRef):""}</output>
 </div>;
}
const ids=(text:string)=>text.split(",").map(x=>x.trim()).filter(Boolean);
// Cross-screen context travels in memory, never in the URL or in browser storage, and holds record UUIDs only (no patient reference).
type Handoff={slotId?:string;resourceId?:string;appointmentId?:string};
const carriedOver=sessionMemory<Handoff>("synq.m02.handoff");
export function readHandoff():Handoff{
 const raw=carriedOver.read(),out:Handoff={};
 for(const k of ["slotId","resourceId","appointmentId"] as const){const v=raw?.[k];if(typeof v==="string"&&uuid.test(v))out[k]=v;}
 return out;
}
export function writeHandoff(h:Handoff){carriedOver.keep(h);}
/**
 * The appointment screens M02: day, booking, change, waiting list, check-in and settings, through /api/scheduling/proxy. The appointments service
 * decides about times and double bookings.
 */
export function SchedulingWorkbench({screen}:{screen:Screen}){
 const [lang,setLang]=useShellLanguage(),t=dict[lang];
 const [form,setForm]=useState<Form>(initial);
 const [rows,setRows]=useState<Row[]>([]);
 const [cursor,setCursor]=useState<string|undefined>();
 const [appointments,setAppointments]=useState<Row[]>([]);
 const [selected,setSelected]=useState<Row|null>(null);
 const [busy,setBusy]=useState(false);
 const [facility,setFacility]=useState<Facility>({configured:false});
 const hospital=useFacilityProfile(),arrivals=useModuleOn("M03");
 const [open,setOpen]=useState<Open|null>(null);
 const [alternatives,setAlternatives]=useState<Open|null>(null),[altNote,setAltNote]=useState("");
 const [links,setLinks]=useState<LinkView|null>(null);
 const [state,setState]=useState<"loading"|"ready"|"forbidden"|"signin"|"error">("loading");
 const [history,setHistory]=useState<HistoryEvent[]|null>(null);
 const [historyFailure,setHistoryFailure]=useState<ReadFailure|null>(null),[linksRead,setLinksRead]=useState<ReadFailure|"ready"|null>(null);
 const [message,setMessage]=useState("");
 const [stale,setStale]=useState(false);
 const [errors,setErrors]=useState<Partial<Record<keyof Form,string>>>({});
 const [resources,setResources]=useState<ResourceList>({rows:[],ready:false,failure:null});
 const [slotRows,setSlotRows]=useState<Row[]>([]);
 /** The times offered on the day of the calendar. The list above holds the latest 100 only, so with weeks of times published it never reached today. */
 const [daySlotRows,setDaySlotRows]=useState<Row[]>([]),[daySlotsGap,setDaySlotsGap]=useState(false);
 const [detail,setDetail]=useState<Detail|null>(null),[detailFailure,setDetailFailure]=useState<ReadFailure|null>(null);
 const [dayDate,setDayDate]=useState(today),[day,setDay]=useState<Day|null>(null),[dayFailure,setDayFailure]=useState<ReadFailure|null>(null);
 const [dayView,setDayView]=useState<"grid"|"table">("grid");
 const [referrals,setReferrals]=useState<ReferralRow[]|null>(null),[referralsFailed,setReferralsFailed]=useState(false);
 const [extraResource,setExtraResource]=useState(""),[extraSlot,setExtraSlot]=useState(""),[moveResource,setMoveResource]=useState("");
 const [version,setVersion]=useState(0);
 const [online,setOnline]=useState(true);
 const [dirty,setDirty]=useState(false);
 const [carried,setCarried]=useState(false);
 const [handedPatient,setHandedPatient]=useState("");
 const [booked,setBooked]=useState<string|null>(null);
 const wanted=useRef<string|undefined>(undefined);
 // What the DetailPanel shows: the opened row ("row") or the page's new-record form ("form"). The list behind keeps its place.
 const [panel,setPanel]=useState<"row"|"form"|null>(null);
 // Clinic slots (M02-S05): the form open in front of the lists (a new resource, an open time, or recurring times), from the buttons of the page head.
 const [setupForm,setSetupForm]=useState<null|"resource"|"publish"|"recurrence">(null);
 const openSetup=(next:"resource"|"publish"|"recurrence")=>{setErrors({});setMessage("");setStale(false);setSetupForm(next);};
 // An appointment handed over from another screen opens in the panel once, when its row has loaded.
 const openHanded=useRef(false);
 // Appointment status filter, kept in the URL (?status=) so it survives a reload.
 const [apptFilter,setApptFilter]=useState("all");
 const [listQuery,setListQuery]=useState("");
 const locked=busy||!online;
 const current=screens.find(s=>s.id===screen)!;
 const table=screen==="M02-S01"?"slots":screen==="M02-S02"?"slots":
  screen==="M02-S03"?"appointments":screen==="M02-S04"?"waitlist":"resources";
 const change=(key:keyof Form)=>(v:string)=>{setDirty(true);setErrors(x=>({...x,[key]:undefined}));setForm(f=>({...f,[key]:v}));};
 /** Marks the unusable fields and reports whether the form may be sent. The service stays authoritative. */
 const check=(found:[keyof Form,boolean,string?][])=>{
  const bad=found.filter(([,ok])=>!ok);
  setErrors(Object.fromEntries(bad.map(([k,,text])=>[k,text??t.required])));
  if(bad.length)setMessage(t.invalid);
  return !bad.length;
 };
 const selectPatient=(proofId:string,patientRef:string)=>{setDirty(true);setForm(f=>({...f,proofId,patientRef}));};
 const pick=(key:keyof Form,v:string)=>setForm(f=>({...f,[key]:v}));
 useEffect(()=>{
  const h=readHandoff();
  wanted.current=h.appointmentId;
  openHanded.current=Boolean(h.appointmentId);
  const q=new URLSearchParams(fullAddress().search);
  const urlRaw=q.get("patientId")?.trim().toLowerCase()??"";
  const urlPatient=uuid.test(urlRaw)?urlRaw:null;
  setApptFilter(appointmentFilterOf(q.get(APPOINTMENT_FILTER_PARAM)));
  // The patient reference never stays in the address; other parameters (the status filter) do.
  if(q.has("patientId")){q.delete("patientId");const rest=q.toString();window.history.replaceState(window.history.state,"",fullAddress().pathname+(rest?"?"+rest:""));}
  const enc=takeEncounterContext();
  const pat=!enc&&!urlPatient?takePatientHandoff():null;
  const handed=enc?.patient??urlPatient??pat;
  if(handed)setHandedPatient(handed);
  if(h.slotId||h.resourceId||handed||enc?.encounter){
   setForm(f=>({...f,...(h.slotId?{slotId:h.slotId,offeredSlotId:h.slotId}:{}),...(h.resourceId?{resourceId:h.resourceId}:{}),...(handed?{patientRef:handed}:{}),...(enc?.encounter?{encounterRef:enc.encounter}:{})}));
   if(h.slotId||h.resourceId)setCarried(true);
   // A slot chosen on another screen opens the booking form straight away.
   if(screen==="M02-S02"&&h.slotId)setPanel("form");
  }
  const sync=()=>setOnline(navigator.onLine!==false);
  sync();window.addEventListener("online",sync);window.addEventListener("offline",sync);
  return ()=>{window.removeEventListener("online",sync);window.removeEventListener("offline",sync);};
 },[]);
 useEffect(()=>{
  if(!dirty)return;
  const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};
  window.addEventListener("beforeunload",warn);
  return ()=>window.removeEventListener("beforeunload",warn);
 },[dirty]);
 const guard=(e:{preventDefault:()=>void;currentTarget?:{getAttribute?:(name:string)=>string|null}})=>{
  if(!dirty)return;
  e.preventDefault();
  const href=e.currentTarget?.getAttribute?.("href");
  void confirmAccessible(t.leave,lang).then(ok=>{if(ok){setDirty(false);if(href)window.location.assign(href);}});
 };
 const zone=facility.configured?facility.timeZone:facility.defaultTimeZone;
 /** In the date and time format of the hospital profile, on the clock of the diary. */
 const when=(iso:string)=>showDateTime(iso,hospital.values,{noZone:true},zone??hospital.timeZone);
 const hourOf=(iso:string)=>{
  try{
   const s=new Date(iso).toLocaleTimeString("en-GB",{hour:"2-digit",hour12:false,...(zone?{timeZone:zone}:{})});
   const h=Number.parseInt(s.slice(0,2),10);
   return Number.isFinite(h)?h:9;
  }catch{return 9;}
 };
 const dayIsoOf=(iso:string)=>{
  try{return new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",...(zone?{timeZone:zone}:{})}).format(new Date(iso));}
  catch{return iso.slice(0,10);}
 };
 const hhmm=(iso:string)=>showDateTime(iso,hospital.values,{noZone:true,part:"time"},zone??hospital.timeZone);
 /** A local day (YYYY-MM-DD) in words, for example "Thu 10 Dec 2026". */
 const dayWords=(isoDay:string)=>{
  try{return new Date(isoDay+"T12:00:00Z").toLocaleDateString(lang,{weekday:"short",day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});}
  catch{return isoDay;}
 };
 /** Start and end of a time range, the end as a time only when it falls on the same day. */
 const span=(from:string,to:string)=>when(from)+" – "+(dayIsoOf(from)===dayIsoOf(to)?hhmm(to):when(to));
 /** Reads the list. A timed read (quiet) that fails leaves the rows and the selection as they are; pages added by hand stay. */
 const shown=useRef<Row[]>([]);shown.current=rows;
 const refresh=useCallback(async(quiet=false)=>{
  const reply=await api<Page>("GET",table+"/page",{query:{limit:50}});
  if(reply.ok){
   const list=joinFirstPage(reply.data.items,quiet?shown.current:[],50,(x:Row)=>x.id);
   setRows(list.rows);if(!list.joined)setCursor(reply.data.nextCursor);setState("ready");
   setSelected(previous=>list.rows.find(x=>x.id===(previous?.id||wanted.current))||null);
   if(screen==="M02-S04"){
    const a=await api<Page>("GET","appointments/page",{query:{limit:50}}); // the page carries the time and the service of each
    if(a.ok)setAppointments(a.data.items);
   }
   const f=await api<Facility>("GET","facility/settings");
   if(f.ok)setFacility(f.data);
   const r=await api<Row[]>("GET","resources",{query:{limit:100}});
   setResources(r.ok?{rows:r.data,ready:true,failure:null}:{rows:[],ready:false,failure:{status:r.status,code:r.error}});
   const sl=await api<Row[]>("GET","slots",{query:{limit:100}});
   setSlotRows(sl.ok?sl.data:[]);
   setVersion(v=>v+1);
  }else if(reply.status===401){setMessage(t.expired);setState(stayOpen("ready","signin"));
  }else if(!quiet||reply.status===403){
   setRows([]);setCursor(undefined);setSelected(null);setMessage(serverMessage(reply.error,lang));
   setState(reply.status===403?"forbidden":"error");
  }
 },[table,screen]);
 useEffect(()=>{void refresh();},[refresh]);
 const dayAsked=useRef(0);
 const loadDay=useCallback(async(quiet=false)=>{
  if(screen!=="M02-S01"||!/^\d{4}-\d{2}-\d{2}$/.test(dayDate))return;
  // The day of the hospital, not of this computer.
  const clock=zone??hospital.timeZone;if(!clock)return;
  const from=dayStart(dayDate,clock);
  if(!Number.isFinite(from.getTime()))return;
  const query={from:from.toISOString(),to:new Date(from.getTime()+86400000).toISOString(),limit:100},asked=++dayAsked.current;
  const [r,offered]=await Promise.all([api<Day>("GET","appointments/day",{query}),api<Page>("GET","slots/page",{query})]);
  if(asked!==dayAsked.current)return; // another day was chosen meanwhile
  if(offered.ok){setDaySlotRows(offered.data.items);setDaySlotsGap(Boolean(offered.data.nextCursor));}else if(!quiet){setDaySlotRows([]);setDaySlotsGap(true);}
  if(!r.ok&&quiet&&r.status!==401&&r.status!==403)return;
  setDay(r.ok?r.data:null);setDayFailure(r.ok?null:{status:r.status,code:r.error});
 },[screen,dayDate,zone,hospital.timeZone]);
 useEffect(()=>{setDay(null);setDayFailure(null);setDaySlotRows([]);setDaySlotsGap(false);void loadDay();},[loadDay]);
 // Queues refresh by themselves, also after a failed first read, so a wall screen comes back with the service.
 useAutoRefresh(()=>{if(!busy){void refresh(state==="ready");void loadDay(true);}},state==="ready"||state==="error");
 useEffect(()=>{
  // The pane clears at once; a reply for an earlier selection is aborted and ignored.
  let live=true;const abort=new AbortController();setDetail(null);setDetailFailure(null);
  const wantedId=selected?.id;
  if(screen==="M02-S03"&&wantedId)void api<Detail>("GET","appointments/"+wantedId,{signal:abort.signal}).then(r=>{if(!live||abort.signal.aborted)return;if(r.ok)setDetail(r.data);else setDetailFailure({status:r.status,code:r.error});});
  return ()=>{live=false;abort.abort();};
 },[screen,selected]);
 useEffect(()=>{
  let live=true;setReferrals(null);setReferralsFailed(false);
  if(screen==="M02-S03"&&selected?.patient_ref)void referralApi<ReferralPage>("GET","page",{query:{limit:100}}).then(r=>{
   if(!live)return;
   if(r.ok)setReferrals(r.data.items.filter(x=>x.patient_ref===selected.patient_ref));else setReferralsFailed(true);});
  return ()=>{live=false;};
 },[screen,selected?.patient_ref]);
 const staff=useStaffDirectory();
 const names=usePatientNames([...rows.map(r=>r.patient_ref),...appointments.map(r=>r.patient_ref),...(day?.items??[]).map(r=>r.patientRef),handedPatient||undefined]);
 const resourceOf=(id:string|undefined)=>resources.rows.find(r=>r.id===id);
 const slotOf=(id:string|undefined)=>slotRows.find(x=>x.id===id);
 const slotTime=(id:string|undefined)=>{const slot=slotOf(id);return slot?.starts_at?when(slot.starts_at):"—";};
 const slotResource=(id:string|undefined)=>resourceName(resourceOf(slotOf(id)?.resource_id),lang);
 // Status tabs with counts over the rows on screen; a status that no longer has rows falls back to "All".
 const statusCounts=new Map<string,number>();
 for(const row of rows)statusCounts.set(row.status,(statusCounts.get(row.status)??0)+1);
 const statusTabs=[{key:"ALL",label:t.allStatuses,count:rows.length},...[...statusCounts].map(([key,count])=>({key,label:stateLabel(key,lang),count}))];
 const [statusTab,setStatusTab]=useState("ALL");
 const activeStatus=statusCounts.has(statusTab)?statusTab:"ALL";
 // The appointment list has fixed filters (all, upcoming, confirmed, arrived, missed, cancelled, completed) over the rows loaded.
 const isAppointments=table==="appointments";
 const nowMs=Date.now();
 const startOf=(row:Row)=>row.starts_at??slotOf(row.slot_id)?.starts_at;
 /** When and for which service a patient is booked: the row says so itself; the slot is asked only for a row that does not. */
 const bookedTime=(row:Row)=>{const at=startOf(row);return at?when(at):"—";};
 const bookedService=(row:Row)=>row.resource_id&&resourceOf(row.resource_id)?resourceName(resourceOf(row.resource_id),lang):row.resource_code?serviceName(row,lang):slotResource(row.slot_id);
 const apptCounts=isAppointments?appointmentCounts(rows,startOf,nowMs):{};
 const chooseApptFilter=(key:string)=>{
  const next=appointmentFilterOf(key);setApptFilter(next);
  const q=new URLSearchParams(fullAddress().search);
  if(next==="all")q.delete(APPOINTMENT_FILTER_PARAM);else q.set(APPOINTMENT_FILTER_PARAM,next);
  const rest=q.toString();window.history.replaceState(window.history.state,"",fullAddress().pathname+(rest?"?"+rest:""));
 };
 // The drawn search box (FINAL-reception.html list()): filters the rows already read, by patient name, state, service or number. No new read.
 const queryWords=listQuery.trim().toLowerCase();
 const matchesQuery=(row:Row)=>!queryWords||[row.patient_ref?names(row.patient_ref):"",row.patient_ref,stateLabel(row.status,lang),row.status,row.resource_code,row.id].filter(x=>typeof x==="string").join(" ").toLowerCase().includes(queryWords);
 const listedRows=isAppointments?rows.filter(row=>appointmentMatches(apptFilter,row,startOf(row),nowMs)):
  activeStatus==="ALL"?rows:rows.filter(row=>row.status===activeStatus);
 const shownRows=listedRows.filter(matchesQuery);
 /** Opens a list row in the DetailPanel, at the top of the viewport, instead of below the list. */
 const openRow=(row:Row)=>{
  setSelected(row);setErrors({});setMessage("");if(table==="slots")pick("slotId",row.id);
  if(table==="resources")pick("resourceId",row.id);else if(row.resource_id)pick("resourceId",row.resource_id);
  // On the booking screen a slot opens the booking form with that slot filled in. Resource availability only picks the
  // resource for its forms, which stay on the page.
  if(screen!=="M02-S05")setPanel(screen==="M02-S02"?"form":"row");
 };
 const closePanel=()=>setPanel(null);
 useEffect(()=>{
  if(screen==="M02-S03"&&openHanded.current&&selected&&selected.id===wanted.current){openHanded.current=false;setPanel("row");}
 },[screen,selected]);
 // A record that left the list after a refresh closes its panel rather than leaving it empty.
 useEffect(()=>{if(panel==="row"&&!selected)setPanel(null);},[panel,selected]);
 const loadMore=async()=>{
  if(busy||!cursor)return;
  setBusy(true);
  try{
   const reply=await api<Page>("GET",table+"/page",{query:{limit:50,after:cursor}});
   if(reply.ok){setRows(r=>[...r,...reply.data.items]);setCursor(reply.data.nextCursor);}
   else setMessage(refusedMessage(t.error,reply.error,lang));
  }finally{setBusy(false);}
 };
 /** The appointment on the page now: a slow answer for the one before is not shown under it. */
 const shownAppointment=useRef<string|null>(null);shownAppointment.current=selected?.id??null;
 const loadLinks=useCallback(async(id:string)=>{
  setLinksRead(null);
  const reply=await api<LinkView>("GET","appointments/"+id+"/links");
  if(shownAppointment.current!==id)return;
  setLinks(reply.ok?reply.data:null);
  // The service answers 404 for an appointment that has no links yet.
  setLinksRead(reply.ok||reply.status===404?"ready":{status:reply.status,code:reply.error});
 },[]);
 useEffect(()=>{
  if(screen==="M02-S03"&&selected)void loadLinks(selected.id);else setLinks(null);
 },[screen,selected,loadLinks]);
 const loadHistory=useCallback(async(id:string)=>{
  const reply=await api<{events:HistoryEvent[]}>("GET","appointments/"+id+"/history",{query:{limit:50}});
  if(shownAppointment.current!==id)return;
  setHistory(reply.ok?reply.data.events:null);
  setHistoryFailure(reply.ok?null:{status:reply.status,code:reply.error});
 },[]);
 useEffect(()=>{
  if(screen==="M02-S03"&&selected)void loadHistory(selected.id);else setHistory(null);
 },[screen,selected,loadHistory]);
 /** After a booking conflict: the resource's real open slots from the availability route. Nothing is suggested when the resource is unknown or has none. */
 const loadAlternatives=async()=>{
  setAlternatives(null);setAltNote("");
  if(!uuid.test(form.resourceId)){setAltNote(t.altUnknown);return;}
  const from=new Date(),to=new Date(from.getTime()+7*86400000);
  const reply=await api<Open>("GET","resources/"+form.resourceId+"/availability",{query:{from:from.toISOString(),to:to.toISOString(),limit:10}});
  if(!reply.ok){setAltNote(refusedMessage(t.error,reply.error,lang));return;}
  if(reply.data.slots.length)setAlternatives(reply.data);else setAltNote(t.noAlternatives);
 };
 const intents=useRef<Record<string,string>>({});
 const run=async(route:string,body:object,after?:()=>Promise<void>)=>{
  if(busy)return;
  if(!online){setMessage(t.offline);return;}
  setBusy(true);setMessage("");setStale(false);
  try{
   // The same route and body is the same intent: its key is kept until the service answers definitely, so a retry is a replay.
   const intent=route+"|"+JSON.stringify(body);
   const idempotencyKey=(intents.current[intent]??=uuidV4());
   const result=await api<Reply>("POST",route,{body,idempotencyKey});
   if(result.ok||(result.status>=400&&result.status<500&&result.status!==401))delete intents.current[intent];
   if(!result.ok){
    if(result.error==="offline"){setOnline(false);setMessage(t.offline);return;}
    if(result.status===401){setState(stayOpen("ready","signin"));setMessage(t.expired);return;}
    if(result.error==="booking_conflict"&&route==="appointments"){setMessage(lang==="fr"?"Cette réservation est en conflit avec une réservation existante. Choisissez un autre créneau.":"This booking conflicts with an existing booking. Choose another time.");await loadAlternatives();return;}
    // SY-14: the record changed after it was opened (412, or 409 stale_version): show the latest version and the shared banner.
    if(isStale(result.status,result.error)){await refresh();setStale(true);return;}
    if(result.status===409){
     // A proof the service no longer accepts is forgotten, so the next booking checks the identity again.
     if(result.error==="evidence_unavailable"||result.error==="identity_proof_expired"){forgetProof(form.proofId);setForm(f=>({...f,patientRef:"",proofId:""}));}
     // Any other 409 is a real refusal (slot in use, offer expired ...): the list is refreshed and the reason is named.
     await refresh();setMessage(refusedMessage(t.error,result.error,lang));return;
    }
    if(result.status===0||result.status===503){await refresh();setMessage(t.unknown);return;}
    setMessage(refusedMessage(t.error,result.error,lang));return;
   }
   setDirty(false);setSetupForm(null);
   if(route==="appointments"&&result.data.id&&uuid.test(result.data.id)){
    writeHandoff({appointmentId:result.data.id});setBooked(result.data.id);
   }
   await refresh();if(after)await after();
   if(screen==="M02-S03"&&route.startsWith("appointments/")&&selected)void loadHistory(selected.id);
   const d=result.data;
   const extra=d.slotsCreated!==undefined?" "+d.slotsCreated+" "+t.created+", "+(d.slotsSkipped??0)+" "+t.skipped:"";
   setMessage(t.done+(d.status?" ["+stateLabel(d.status,lang)+"]":"")+extra);
  }finally{setBusy(false);}
 };
 const booking=()=>{
  const extra=ids(form.extraSlots);
  if(!check([["proofId",uuid.test(form.proofId)&&uuid.test(form.patientRef),t.pickPatient],["resourceId",uuid.test(form.resourceId),t.pickResource],
   ["slotId",uuid.test(form.slotId),t.pickSlot],["extraSlots",extra.length<=4&&extra.every(x=>uuid.test(x)),t.invalid]]))return;
  // After a booking the slot is cleared, so a second press cannot book the same time again; the open times are read afresh.
  void run("appointments",{patientRef:form.patientRef,proofId:form.proofId,slotId:form.slotId,
   ...(extra.length?{additionalSlotIds:extra}:{})},async()=>{setForm(f=>({...f,slotId:"",extraSlots:""}));setCarried(false);});
 };
 const waitlist=()=>{
  const priority=Number(form.priority);
  const from=form.prefFrom?Date.parse(facilityInputToIso(form.prefFrom)):undefined,until=form.prefUntil?Date.parse(facilityInputToIso(form.prefUntil)):undefined;
  if(!check([["proofId",uuid.test(form.proofId)&&uuid.test(form.patientRef)],["resourceId",uuid.test(form.resourceId)],
   ["priority",Number.isInteger(priority)&&priority>=1&&priority<=9],["prefFrom",from===undefined||Number.isFinite(from),t.invalid],
   ["prefUntil",until===undefined||(Number.isFinite(until)&&(from===undefined||until>from)),t.badRange]]))return;
  void run("waitlist",{patientRef:form.patientRef,proofId:form.proofId,resourceId:form.resourceId,priority,
   ...(from!==undefined?{preferredFrom:new Date(from).toISOString()}:{}),
   ...(until!==undefined?{preferredUntil:new Date(until).toISOString()}:{})},async()=>setPanel(null));
 };
 const addResource=()=>{
  if(!check([["resourceCode",code.test(form.resourceCode),t.badCode],
   ["resourceType",["CLINIC","ROOM","PROVIDER","EQUIPMENT","IMAGING"].includes(form.resourceType)],
   ["nameEn",form.nameEn.trim().length<=120,t.badName],["nameFr",form.nameFr.trim().length<=120,t.badName],
   ["qualification",!form.qualification||code.test(form.qualification),t.badCode]]))return;
  void run("resources",{resourceCode:form.resourceCode,resourceType:form.resourceType,
   ...(form.nameEn.trim()?{nameEn:form.nameEn.trim()}:{}),...(form.nameFr.trim()?{nameFr:form.nameFr.trim()}:{}),
   ...(form.rosterRequired==="yes"?{rosterRequired:true}:{}),
   ...(form.qualification?{requiredQualification:form.qualification}:{})});
 };
 // Naming a resource: the chosen resource fills the two fields with its present names; saving replaces both (a blank one shows the code again).
 const named=resources.rows.find(r=>r.id===form.resourceId);
 useEffect(()=>{setForm(f=>({...f,renameEn:named?.name_en??"",renameFr:named?.name_fr??""}));},[named?.id,named?.version,named?.name_en,named?.name_fr]);
 const saveNames=()=>{
  if(!check([["resourceId",!!named],["renameEn",form.renameEn.trim().length<=120,t.badName],["renameFr",form.renameFr.trim().length<=120,t.badName]])||!named)return;
  void run("resources/"+named.id+"/names",{expectedVersion:named.version,nameEn:form.renameEn.trim(),nameFr:form.renameFr.trim()});
 };
 const publishSlot=()=>{
  if(!check([["resourceId",uuid.test(form.resourceId)],["startsAt",Number.isFinite(Date.parse(form.startsAt))],
   ["endsAt",Date.parse(form.endsAt)>Date.parse(form.startsAt),t.badRange]]))return;
  void run("slots",{resourceId:form.resourceId,startsAt:new Date(facilityInputToIso(form.startsAt)).toISOString(),
   endsAt:new Date(facilityInputToIso(form.endsAt)).toISOString()});
 };
 const saveZone=()=>{
  if(!check([["timeZone",/^[A-Za-z][A-Za-z0-9_+/-]{1,63}$/.test(form.timeZone),t.invalid]]))return;
  void run("facility/settings",{timeZone:form.timeZone,
   ...(facility.configured?{expectedVersion:facility.version}:{})});
 };
 const expand=()=>{
  const days=ids(form.ruleDays).map(Number);
  const minutes=Number(form.ruleDuration);
  if(!check([["resourceId",uuid.test(form.resourceId)],["ruleStart",/^[0-2]\d:[0-5]\d$/.test(form.ruleStart),t.invalid],
   ["ruleDuration",Number.isInteger(minutes)&&minutes>=5&&minutes<=1440,t.invalid],
   ["ruleDays",!!days.length&&days.every(d=>Number.isInteger(d)&&d>=1&&d<=7)&&new Set(days).size===days.length,t.invalid],
   ["ruleFrom",!!form.ruleFrom],["ruleUntil",!!form.ruleUntil&&form.ruleUntil>=form.ruleFrom,t.badRange]]))return;
  void run("recurrence-rules",{resourceId:form.resourceId,localStart:form.ruleStart,durationMinutes:minutes,
   daysOfWeek:days,validFrom:form.ruleFrom,validUntil:form.ruleUntil});
 };
 const showOpen=async()=>{
  if(busy)return;
  const from=form.availFrom?new Date(facilityInputToIso(form.availFrom)):new Date();
  const to=form.availTo?new Date(facilityInputToIso(form.availTo)):new Date(from.getTime()+7*86400000);
  if(!check([["resourceId",uuid.test(form.resourceId)],["availFrom",Number.isFinite(from.getTime()),t.invalid],
   ["availTo",to>from&&to.getTime()-from.getTime()<=31*86400000,t.badRange]]))return;
  setBusy(true);setMessage("");
  try{
   const reply=await api<Open>("GET","resources/"+form.resourceId+"/availability",
    {query:{from:from.toISOString(),to:to.toISOString(),limit:50}});
   if(reply.ok)setOpen(reply.data);else{setOpen(null);setMessage(refusedMessage(t.error,reply.error,lang));}
  }finally{setBusy(false);}
 };
 const saveLinks=()=>{
  if(!selected)return;
  const body:{encounterRef?:string;referralRef?:string}={};
  if(form.encounterRef){if(!uuid.test(form.encounterRef)){setMessage(t.invalid);return;}body.encounterRef=form.encounterRef;}
  if(form.referralRef){if(!uuid.test(form.referralRef)){setMessage(t.invalid);return;}body.referralRef=form.referralRef;}
  if(!body.encounterRef&&!body.referralRef){setMessage(t.invalid);return;}
  const id=selected.id;
  void run("appointments/"+id+"/links",body,()=>loadLinks(id));
 };
 const action=(name:string,slot=false)=>{
  if(!selected){setMessage(t.invalid);return;}
  if(slot&&!uuid.test(form.offeredSlotId)){setMessage(t.invalid);return;}
  const base=table+"/"+selected.id+"/"+name;
  let expiresAt:string|undefined;
  if(slot&&form.offerExpiry){
   const ms=Date.parse(facilityInputToIso(form.offerExpiry));
   if(!Number.isFinite(ms)||ms<=Date.now()||ms>Date.now()+30*86400000){setMessage(t.invalid);return;}
   expiresAt=new Date(ms).toISOString();
  }
  const closing=name==="cancel"||name==="no-show";
  if(closing&&form.closureReason&&!CLOSURE_REASONS.some(r=>r.code===form.closureReason)){setErrors({closureReason:t.chooseReason});setMessage(t.invalid);return;}
  const send=()=>void run(base,slot?{expectedVersion:selected.version,slotId:form.offeredSlotId,
   ...(expiresAt?{expiresAt}:{})}:
   {expectedVersion:selected.version,...(closing&&form.closureReason?{reasonCode:form.closureReason}:{})},
   async()=>{if(closing)setForm(f=>({...f,closureReason:""}));});
  // Closing an appointment asks first, in a dialog that names the patient, the time and the action (UI rules 5.4).
  if(table==="appointments"&&needsConfirmation(name)){
   const text=confirmationText({action:name,patient:names(selected.patient_ref),when:appointmentWhen(selected),
    reason:takesReason(name)&&form.closureReason?reasonLabel(CLOSURE_REASONS,form.closureReason,lang):"",lang});
   void confirmAccessible(text,lang,{title:actionTitle(name,lang),confirmLabel:actionTitle(name,lang),cancelLabel:t.goBack,tone:name==="fulfil"?"primary":"danger"})
    .then(ok=>{if(ok)send();});
   return;
  }
  send();
 };
 /** The start of an appointment: from its detail when open, otherwise from its slot in the list. */
 const appointmentWhen=(row:Row)=>detail&&selected?.id===row.id?when(detail.startsAt):startOf(row)?when(startOf(row)!):"";
 const blockAction=(name:"block"|"unblock")=>{
  if(!selected){setMessage(t.invalid);return;}
  if(name==="block"&&!BLOCK_REASONS.some(r=>r.code===form.blockReason)){setErrors({blockReason:t.chooseReason});setMessage(t.invalid);return;}
  void run("slots/"+selected.id+"/"+name,name==="block"?
   {expectedVersion:selected.version,reasonCode:form.blockReason}:{expectedVersion:selected.version});
 };
 /** Moves an appointment to the chosen open slot, after a confirmation that names the patient, the old and the new time. */
 const move=(row:Row)=>{
  if(!uuid.test(form.offeredSlotId)){setErrors({offeredSlotId:t.pickSlot});setMessage(t.invalid);return;}
  const slotId=form.offeredSlotId;
  const to=slotOf(slotId)?.starts_at?when(slotOf(slotId)!.starts_at!):"";
  const text=confirmationText({action:"reschedule",patient:names(row.patient_ref),when:appointmentWhen(row),to,lang});
  void confirmAccessible(text,lang,{title:actionTitle("reschedule",lang),confirmLabel:actionTitle("reschedule",lang),cancelLabel:t.goBack,tone:"primary"})
   .then(ok=>{if(ok)void run("appointments/"+row.id+"/reschedule",{expectedVersion:row.version,slotId},async()=>{setForm(f=>({...f,offeredSlotId:""}));});});
 };
 const panelShown=panel!==null&&screen!=="M02-S05";
 const panelTitle=screen==="M02-S01"?t.slotPanel+(selected?.starts_at?" · "+when(selected.starts_at):""):
  screen==="M02-S02"?t.book:
  screen==="M02-S03"?t.details+(selected?" · "+names(selected.patient_ref):""):
  panel==="form"?t.createWait:t.waitPanel+(selected?" · "+names(selected.patient_ref):"");
 // Save results, booking alternatives and the changed-record banner: inside the panel while it is open, on the page otherwise.
 const feedback=<>
  {altNote&&<p className={styles.notice} role="status">{altNote}</p>}
  {alternatives&&<div className={styles.panel+" "+rd.card} data-booking-alternatives={alternatives.resourceId}><p role="status">{t.alternatives}</p>
   <ul>{alternatives.slots.map(a=><li key={a.slotId}>{when(a.startsAt)} – {when(a.endsAt)} <button type="button" onClick={()=>{change("slotId")(a.slotId);setAlternatives(null);}}><CalendarCheck aria-hidden="true"/>{t.useSlot}</button></li>)}</ul></div>}
  <StaleBanner lang={lang} show={stale}/>
  {message&&<p className={styles.notice} role="status" aria-live="polite">{message}</p>}
 </>;
 return <section className={styles.root+" "+styles.iconed+" "+rd.page} lang={lang} data-screen-id={screen}>
  {/* The drawn page head (FINAL-reception.html appts()): icon mark, title and what the page is for. */}
  <div className={styles.head+" "+rd.head}><div className={rd.title}><span className={rd.mark}>{(()=>{const Mark=SCREEN_ICONS[screen];return <Mark aria-hidden="true"/>;})()}</span><div>
   <h1>{current[lang]}</h1><p>{lang==="fr"?"Réserver, déplacer, annuler, rappeler et enregistrer l’arrivée":"Book, move, cancel, remind and check in"}</p></div></div>
   {/* The calendar prints the chosen day; the other pages print the list as it is filtered. */}
   {state==="ready"&&(screen==="M02-S01"?<PrintRowsButton lang={lang} className={act.secondary} disabled={!day?.items.length} make={()=>({title:t.day,filters:[dayDate],warnings:[day?.truncated&&t.dayMore],
     cols:[t.time,t.patient,t.serviceDetail,t.status],rows:(day?.items??[]).map(x=>[when(x.startsAt),{text:names(x.patientRef),strong:true},readName(x,lang)+" · "+kindName(x.resourceType,lang),stateLabel(x.status,lang)])})}/>
    :<PrintRowsButton lang={lang} className={act.secondary} disabled={!shownRows.length} make={()=>({title:({slots:t.slotsTitle,appointments:t.appointmentsTitle,waitlist:t.waitTitle,resources:t.resourcesTitle})[table],
     filters:[isAppointments?apptFilter!=="all"&&(APPOINTMENT_FILTER_LABELS[lang] as Record<string,string>)[apptFilter]:activeStatus!=="ALL"&&stateLabel(activeStatus,lang),searchedFor(listQuery,lang)],
     warnings:[cursor&&(lang==="fr"?"Liste incomplète : d’autres lignes restent à charger sur la page.":"Not the whole list: the page has more lines to load.")],
     cols:[...(table==="slots"?[t.start,t.end,t.serviceDetail]:table==="appointments"?[t.time,t.patient,t.serviceDetail]:table==="waitlist"?[t.patient,t.serviceDetail,t.priority]:[t.resourceCode,t.kind,t.rosterRequired]),t.status],
     rows:shownRows.map(r=>[...(table==="slots"?[r.starts_at?when(r.starts_at):null,r.ends_at?when(r.ends_at):null,resourceName(resourceOf(r.resource_id),lang)]:table==="appointments"?[bookedTime(r),{text:names(r.patient_ref),strong:true},bookedService(r)]
      :table==="waitlist"?[{text:names(r.patient_ref),strong:true},resourceName(resourceOf(r.resource_id),lang),r.priority??null]:[[r.resource_code,serviceName(r,lang)].filter((v,i,a)=>v&&a.indexOf(v)===i).join(" · "),kindName(r.resource_type,lang),r.roster_required?t.yes:t.no]),stateLabel(r.status,lang)])})}/>)}
   {state==="ready"&&(screen==="M02-S02"||screen==="M02-S04")&&<div className={styles.actions+" "+rd.acts}>
    <button type="button" onClick={()=>{setErrors({});setMessage("");setPanel("form");}}>
     {screen==="M02-S02"?<><CalendarPlus aria-hidden="true"/>{t.newAppointment}</>:<><Hourglass aria-hidden="true"/>{t.createWait}</>}</button></div>}
   {/* Clinic slots: the create actions of the page, in the page head. Each form opens in front; none stands under the list. */}
   {state==="ready"&&screen==="M02-S05"&&<div className="button-row" data-head-actions="">
    <HeadAction primary hook="m02-add-resource" label={t.addResource} icon={PackagePlus} onClick={()=>openSetup("resource")}/>
    <HeadAction hook="m02-publish" label={t.publish} icon={CalendarPlus} onClick={()=>openSetup("publish")}/>
    <HeadAction hook="m02-recurrence" label={t.recurrence} icon={Repeat} onClick={()=>openSetup("recurrence")}/>
   </div>}
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang}
    onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  {/* The role menu already lists these pages; the strip is only for a page opened outside the menu frame. */}
  <OutsideShell><nav className={styles.nav} aria-label={t.workflow}>{screens.map(x=>
   <Link key={x.id} data-screen-id={x.id} href={detailedPath(x.id)} aria-current={screen===x.id?"page":undefined} onClick={guard}>
    {(()=>{const NavIcon=SCREEN_ICONS[x.id];return <NavIcon aria-hidden="true"/>;})()}{x[lang]}</Link>)}</nav></OutsideShell>
  {/* The drawn tabs of Appointments: Calendar, Waiting list, Clinic slots (the calendar, waitlist and resource availability screens). */}
  <nav className={rd.tabs} aria-label={lang==="fr"?"Rendez-vous":"Appointments"} data-drawn-tabs>{DRAWN_TABS.map(x=><Link key={x.id} href={detailedPath(x.id)} aria-current={screen===x.id?"page":undefined} onClick={guard}>{x[lang]}</Link>)}</nav>
  {handedPatient&&<div role="status" className={styles.notice+" "+styles.context}>
   <span><strong>{t.handedContext}:</strong> {names(handedPatient)}</span>
   <button type="button" className={act.secondary} onClick={()=>{setHandedPatient("");setForm(f=>f.proofId?f:{...f,patientRef:""});}}><X aria-hidden="true"/>{t.clearContext}</button>
  </div>}
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {!online&&<p role="alert" className={styles.warning}>{t.offline}</p>}
  {state==="signin"&&<div role="alert">{message===t.expired&&<p>{t.expired}</p>}<RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<StateMessage kind="error" message={t.unavailable} action={<button className={act.secondary} type="button" onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/>}
  {state==="ready"&&screen==="M02-S01"&&<div className={styles.panel+" "+rd.card}>
   <h2>{t.day}</h2>
   <div className={styles.dayToolbar}>
    <div className="form-stack"><Field label={t.dayDate} lang={lang}><DateInput type="date" value={dayDate} onChange={e=>setDayDate(e.target.value)}/></Field></div>
    <div className={styles.viewSwitch} role="group" aria-label={lang==="fr"?"Vue du calendrier":"Calendar view"}>
     <button type="button" className={act.secondary} aria-pressed={dayView==="grid"} onClick={()=>setDayView("grid")}><LayoutGrid size={16} aria-hidden="true"/>{lang==="fr"?"Grille horaire":"Time grid"}</button>
     <button type="button" className={act.secondary} aria-pressed={dayView==="table"} onClick={()=>setDayView("table")}><List size={16} aria-hidden="true"/>{lang==="fr"?"Tableau":"Table"}</button>
    </div>
   </div>
   {!day?<UnreadList failure={dayFailure} reading={!dayFailure}/>:dayView==="table"?(!day.items.length?<p role="status">{t.dayEmpty}</p>:
    <div className="list-rows-wrap"><table className="list-rows">
     <thead><tr><th>{t.time}</th><th>{t.patient}</th><th>{t.serviceDetail}</th><th>{t.status}</th><th><span className="visually-hidden">{t.openDetail}</span></th></tr></thead>
     <tbody>{day.items.map(x=><tr key={x.appointmentId} data-handed={handedPatient&&x.patientRef?.toLowerCase()===handedPatient||undefined}><td data-time="" data-label={t.time}>{when(x.startsAt)}</td><td data-primary="" data-label={t.patient}>{names(x.patientRef)}</td>
      <td data-label={t.serviceDetail}>{readName(x,lang)} · {kindName(x.resourceType,lang)}</td><td data-label={t.status}><Badge tone={statusTone(x.status)}>{stateLabel(x.status,lang)}</Badge></td>
      <td data-action=""><Link className="button-open" href={screenPath("M02-S03")} onClick={e=>{guard(e);if(!e.defaultPrevented)writeHandoff({appointmentId:x.appointmentId});}}><ArrowRight aria-hidden="true"/>{t.openDetail}</Link></td></tr>)}</tbody></table></div>)
   :(()=>{
    const daySlots=daySlotRows.filter(s=>s.starts_at&&dayIsoOf(s.starts_at)===dayDate);
    if(!day.items.length&&!daySlots.length)return <p role="status">{t.dayEmpty}</p>;
    const hourSet=new Set<number>([7,8,9,10,11,12,13,14,15,16,17,18,19]);
    for(const a of day.items)hourSet.add(hourOf(a.startsAt));
    for(const s of daySlots)if(s.starts_at)hourSet.add(hourOf(s.starts_at));
    const hours=[...hourSet].sort((a,b)=>a-b);
    const resMap=new Map<string,{code:string;name:string;kind:string;resourceId?:string}>();
    for(const r of resources.rows)if(r.resource_code)resMap.set(r.resource_code,{code:r.resource_code,name:serviceName(r,lang),kind:r.resource_type??"",resourceId:r.id});
    for(const a of day.items)if(!resMap.has(a.resourceCode))resMap.set(a.resourceCode,{code:a.resourceCode,name:readName(a,lang),kind:a.resourceType});
    const gridResources=[...resMap.values()].filter(r=>
     day.items.some(a=>a.resourceCode===r.code)||daySlots.some(s=>s.resource_id===r.resourceId)
    );
    return <div className={styles.timeGridWrap}><table className={styles.timeGrid}>
     <thead><tr><th scope="col">{t.serviceDetail}</th>{hours.map(h=><th key={h} scope="col">{String(h).padStart(2,"0")}:00</th>)}</tr></thead>
     <tbody>{gridResources.map(res=><tr key={res.code}>
      <th scope="row"><div>{res.name}</div><small className={styles.muted}>{kindName(res.kind,lang)}</small></th>
      {hours.map(h=>{
       const appts=day.items.filter(a=>a.resourceCode===res.code&&hourOf(a.startsAt)===h);
       const openOrBlocked=daySlots.filter(s=>s.resource_id===res.resourceId&&s.starts_at&&hourOf(s.starts_at)===h&&s.status!=="BOOKED");
       return <td key={h}><div className={styles.timeCellStack}>
        {appts.map(a=><Link key={a.appointmentId} className={styles.timeChip} data-handed={handedPatient&&a.patientRef?.toLowerCase()===handedPatient||undefined} href={screenPath("M02-S03")} onClick={e=>{guard(e);if(!e.defaultPrevented)writeHandoff({appointmentId:a.appointmentId});}}>
         <strong>{hhmm(a.startsAt)}</strong>
         <span>{names(a.patientRef)}</span>
         <small>{stateLabel(a.status,lang)}</small>
        </Link>)}
        {openOrBlocked.map(s=><button key={s.id} type="button" className={styles.timeSlotBtn} data-slot-status={s.status} aria-pressed={selected?.id===s.id} onClick={()=>openRow(s)}>
         {s.starts_at?hhmm(s.starts_at):""} · {stateLabel(s.status,lang)}
        </button>)}
       </div></td>;
      })}
     </tr>)}</tbody>
    </table></div>;
   })()}
   {day?.truncated&&<p role="note">{t.dayMore}</p>}
   {day&&dayView==="grid"&&daySlotsGap&&<p role="note" data-day-slots-gap="">{lang==="fr"?"Tous les créneaux libres de ce jour ne sont pas affichés.":"Not every free time of this day is shown."}</p>}
  </div>}
  {state==="ready"&&<div className={styles.panel+" "+rd.card}>
   <h2>{({slots:t.slotsTitle,appointments:t.appointmentsTitle,waitlist:t.waitTitle,resources:t.resourcesTitle})[table]}</h2>
   <p className={styles.muted}>{t.facilityZone}: {zone||t.zoneNotSet}. {zone&&t.facilityZoneHelp}</p>
   {isAppointments?<AppointmentStatusTabs idPrefix="m02-appt" lang={lang} label={t.statusTabs} active={apptFilter} counts={apptCounts} onChange={chooseApptFilter}/>:
    statusTabs.length>2&&<TabList idPrefix="m02-status" label={t.statusTabs} tabs={statusTabs} active={activeStatus} onChange={setStatusTab}/>}
   <div className={rd.bar}><label className={rd.search}><Search aria-hidden="true"/><input value={listQuery} onChange={e=>setListQuery(e.target.value)} placeholder={lang==="fr"?"Rechercher":"Search"} aria-label={lang==="fr"?"Rechercher dans cette liste":"Search this list"} autoComplete="off" data-drawn-search/></label>
    <span className={rd.count}>{shownRows.length} {lang==="fr"?"sur":"of"} {listedRows.length}</span></div>
   {!shownRows.length?<div {...(isAppointments?{role:"tabpanel",id:"m02-appt-panel","aria-labelledby":"m02-appt-tab-"+apptFilter}:{})}><StateMessage kind="empty" message={t.empty}/></div>:
    <div className="list-rows-wrap" {...(isAppointments?{role:"tabpanel",id:"m02-appt-panel","aria-labelledby":"m02-appt-tab-"+apptFilter}:{})}><table className="list-rows">
     <thead><tr>{table==="slots"&&<><th>{t.start}</th><th>{t.end}</th><th>{t.serviceDetail}</th></>}
      {table==="appointments"&&<><th>{t.time}</th><th>{t.patient}</th><th>{t.serviceDetail}</th></>}
      {table==="waitlist"&&<><th>{t.patient}</th><th>{t.serviceDetail}</th><th>{t.priority}</th></>}
      {table==="resources"&&<><th>{t.resourceCode}</th><th>{t.kind}</th><th>{t.rosterRequired}</th></>}
      <th>{t.status}</th><th><span className="visually-hidden">{screen==="M02-S05"?t.select:t.open}</span></th></tr></thead>
     <tbody>{shownRows.map(row=><tr key={row.id} data-handed={handedPatient&&row.patient_ref?.toLowerCase()===handedPatient||undefined}>
      {table==="slots"&&<><td data-time="" data-label={t.start}>{row.starts_at?when(row.starts_at):"—"}</td><td data-time="" data-label={t.end}>{row.ends_at?when(row.ends_at):"—"}</td><td data-label={t.serviceDetail}>{resourceName(resourceOf(row.resource_id),lang)}</td></>}
      {table==="appointments"&&<><td data-time="" data-label={t.time}>{bookedTime(row)}</td><td data-primary="" data-label={t.patient}>{names(row.patient_ref)}</td><td data-label={t.serviceDetail}>{bookedService(row)}</td></>}
      {table==="waitlist"&&<><td data-primary="" data-label={t.patient}>{names(row.patient_ref)}</td><td data-label={t.serviceDetail}>{resourceName(resourceOf(row.resource_id),lang)}</td><td data-label={t.priority}>{row.priority??"—"}</td></>}
      {table==="resources"&&<><td data-primary="" data-label={t.resourceCode}>{row.resource_code}{serviceName(row,lang)!==row.resource_code&&<> · {serviceName(row,lang)}</>}</td><td data-label={t.kind}>{kindName(row.resource_type,lang)}</td><td data-label={t.rosterRequired}>{row.roster_required?t.yes:t.no}{row.required_qualification?" · "+row.required_qualification:""}</td></>}
      <td data-label={t.status}><Badge tone={statusTone(row.status)}>{stateLabel(row.status,lang)}</Badge></td>
      <td data-action=""><button type="button" className="button-open" aria-pressed={selected?.id===row.id}
       onClick={()=>openRow(row)}>
       {screen==="M02-S05"?<><ChevronRight aria-hidden="true"/>{t.select}</>:<><ArrowRight aria-hidden="true"/>{t.open}</>}</button></td>
     </tr>)}</tbody></table></div>}
   {resources.failure&&<UnreadList failure={resources.failure} reading={false}/>}
   {cursor&&<div className={styles.actions}><button className={act.secondary} type="button" disabled={locked}
    onClick={()=>void loadMore()}><ChevronsDown aria-hidden="true"/>{t.loadMore}</button></div>}
  </div>}
  {/* Opened rows and new-record forms show in the DetailPanel, over the page at the top of the viewport, never below the list. */}
  {state==="ready"&&screen!=="M02-S05"&&<DetailPanel open={panelShown} onClose={closePanel} title={panelTitle} closeLabel={t.close} wide={screen==="M02-S02"||screen==="M02-S03"}>
   {screen==="M02-S01"&&selected&&<dl>
    <div><dt>{t.start}</dt><dd>{selected.starts_at?when(selected.starts_at):"—"}</dd></div>
    <div><dt>{t.end}</dt><dd>{selected.ends_at?when(selected.ends_at):"—"}</dd></div>
    <div><dt>{t.serviceDetail}</dt><dd>{resourceName(resourceOf(selected.resource_id),lang)}</dd></div>
    <div><dt>{t.status}</dt><dd><Badge tone={statusTone(selected.status)}>{stateLabel(selected.status,lang)}</Badge></dd></div></dl>}
   {screen==="M02-S01"&&selected&&<p><Link href={screenPath("M02-S02")}
    onClick={e=>{guard(e);if(!e.defaultPrevented)writeHandoff({slotId:selected.id,...(selected.resource_id?{resourceId:selected.resource_id}:{})});}}>
    <CalendarPlus aria-hidden="true"/>{t.book} — {selected.starts_at?when(selected.starts_at):""}</Link></p>}
   {screen==="M02-S01"&&selected&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();blockAction("block");}}>
    <FormSection legend={t.blockSlot} note={selected?.block_reason?t.blockedWith+": "+reasonLabel(BLOCK_REASONS,selected.block_reason,lang):!selected?t.chooseRow:undefined}>
     <Field label={t.blockReason} lang={lang} error={errors.blockReason}><select value={form.blockReason} onChange={e=>change("blockReason")(e.target.value)}>
      <option value="">{t.chooseReason}</option>{BLOCK_REASONS.map(r=><option key={r.code} value={r.code}>{r[lang]}</option>)}</select></Field>
    </FormSection>
    <div className="form-actions">
     <button disabled={locked||selected?.status!=="OPEN"} type="submit"><Lock aria-hidden="true"/>{t.blockSlot}</button>
     <button className={act.secondary} type="button" disabled={locked||selected?.status!=="BLOCKED"}
      onClick={()=>blockAction("unblock")}><LockOpen aria-hidden="true"/>{t.unblockSlot}</button></div></form>}
   {screen==="M02-S02"&&(()=>{
    const patientReady=uuid.test(form.proofId)&&uuid.test(form.patientRef);
    const step=bookingStep({patientReady,resourceId:form.resourceId,slotId:form.slotId});
    const steps=[t.stepPatient,t.stepResource,t.stepSlot,t.stepBook];
    const chosen=slotOf(form.slotId);
    const minutes=durationMinutes(chosen?.starts_at,chosen?.ends_at);
    return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();booking();}}>
    <ol className={styles.steps} aria-label={t.bookingSteps}>
     {steps.map((label,i)=><li key={label} aria-current={step===i+1?"step":undefined} data-done={step>i+1||undefined}>
      {step>i+1?<CircleCheck aria-hidden="true"/>:<span aria-hidden="true">{i+1}.</span>}{label}</li>)}
    </ol>
    <RequiredNote lang={lang}/>
    {booked&&!form.slotId&&<p className={styles.notice} role="status">{t.bookedNote}{" "}<Link href={screenPath("M02-S03")}><ArrowRight aria-hidden="true"/>{t.openDetail}</Link></p>}
    <FormSection legend={"1. "+t.stepPatient}>
     {uuid.test(form.patientRef)&&<AppointmentPatientBanner patient={form.patientRef} lang={lang} fallbackName={names(form.patientRef)}/>}
     <PatientProofPicker id="bk-patient" lang={lang} purpose="BOOK" proofId={form.proofId} patientRef={form.patientRef} onChange={selectPatient}/>
     {errors.proofId&&<span className="field-error" role="alert">{errors.proofId}</span>}
    </FormSection>
    <FormSection legend={"2. "+t.stepResource} note={carried&&form.resourceId?t.carried:undefined}>
     <ResourceSelect label={t.clinician} lang={lang} list={resources} required value={form.resourceId} error={errors.resourceId}
      onChange={v=>{change("resourceId")(v);pick("slotId","");setAlternatives(null);setAltNote("");}}/>
    </FormSection>
    <FormSection legend={"3. "+t.stepSlot} note={carried&&form.slotId?t.carried+": "+t.slot:undefined}>
     <SlotDayPicker id="bk-slot" label={t.slot} lang={lang} resource={form.resourceId} value={form.slotId} onChange={change("slotId")}
      dayOf={dayIsoOf} dayLabel={dayWords} hhmm={hhmm} required error={errors.slotId} version={version}/>
     {chosen?.starts_at&&chosen.ends_at&&<dl className={styles.facts}>
      <div><dt>{t.slotDetail}</dt><dd>{span(chosen.starts_at,chosen.ends_at)}</dd></div>
      <div><dt>{t.duration}</dt><dd>{durationText(minutes,lang)}</dd></div>
      <div><dt>{t.zoneLabel}</dt><dd>{zone||t.zoneNotSet}</dd></div></dl>}
    </FormSection>
    <FormSection legend={"4. "+t.extraSlots} columns={2}>
     <ResourceSelect label={t.extraResource} lang={lang} list={resources} value={extraResource} onChange={v=>{setExtraResource(v);setExtraSlot("");}}/>
     <SlotSelect label={t.slot} lang={lang} resource={extraResource} value={extraSlot} onChange={setExtraSlot} when={when} version={version} exclude={[form.slotId,...ids(form.extraSlots)]} error={errors.extraSlots}/>
     <div className="field-wide"><button className={act.secondary} type="button" disabled={!extraSlot||ids(form.extraSlots).length>=4}
      onClick={()=>{change("extraSlots")([...ids(form.extraSlots),extraSlot].join(","));setExtraSlot("");}}><PackagePlus aria-hidden="true"/>{t.addSlot}</button></div>
     {ids(form.extraSlots).map((id,i)=><p key={id} className="field-wide">{t.extraResource} {i+1}: {slotTime(id)} · {slotResource(id)}{" "}
      <button className={act.secondary} type="button" onClick={()=>change("extraSlots")(ids(form.extraSlots).filter(x=>x!==id).join(","))}><Ban aria-hidden="true"/>{t.removeSlot}</button></p>)}
    </FormSection>
    <FormActions primary={t.book} icon={<CalendarCheck aria-hidden="true"/>} busy={busy} busyLabel={t.busy} disabled={!online}/>
    </form>;
   })()}
   {screen==="M02-S03"&&selected&&(()=>{
    const allowed=appointmentActions(selected.status) as readonly string[];
    const canClose=allowed.some(x=>takesReason(x));
    const minutes=detail?durationMinutes(detail.startsAt,detail.endsAt):null;
    const reminders=reminderEvents(history??[]) as HistoryEvent[];
    const BUTTONS:Record<string,{label:string;icon:ReactNode;primary?:boolean}>={
     confirm:{label:t.confirm,icon:<CircleCheck aria-hidden="true"/>,primary:true},
     arrive:{label:t.arrive,icon:<UserCheck aria-hidden="true"/>,primary:true},
     fulfil:{label:t.fulfil,icon:<CheckCheck aria-hidden="true"/>,primary:true},
     "no-show":{label:t.noShow,icon:<UserX aria-hidden="true"/>},
     cancel:{label:t.cancel,icon:<Ban aria-hidden="true"/>}};
    return <div className="form-stack">
    {selected.patient_ref&&<AppointmentPatientBanner patient={selected.patient_ref} lang={lang} fallbackName={names(selected.patient_ref)}
     location={detail?readName(detail,lang)+" · "+kindName(detail.resourceType,lang):undefined}/>}
    <section className={styles.section} aria-labelledby="ap-summary">
     <h3 id="ap-summary"><CalendarDays aria-hidden="true"/>{t.appointment}</h3>
     {detail?<dl className={styles.facts}>
      <div><dt>{t.clinician}</dt><dd>{readName(detail,lang)} · {kindName(detail.resourceType,lang)}</dd></div>
      <div><dt>{t.time}</dt><dd>{span(detail.startsAt,detail.endsAt)}</dd></div>
      <div><dt>{t.duration}</dt><dd>{durationText(minutes,lang)}</dd></div>
      <div><dt>{t.zoneLabel}</dt><dd>{zone||t.zoneNotSet}</dd></div>
      <div><dt>{t.status}</dt><dd><Badge tone={statusTone(selected.status)}>{stateLabel(selected.status,lang)}</Badge></dd></div>
      {detail.closureReasonCode&&<div><dt>{t.closure}</dt><dd>{reasonLabel(CLOSURE_REASONS,detail.closureReasonCode,lang)}</dd></div>}</dl>:
      <UnreadList failure={detailFailure} reading={!detailFailure}/>}
     {(()=>{const href=detail?appointmentSlipPrintPath(selected.id,selected.status):"";return href?<p><a className="button-secondary" href={href}><Printer aria-hidden="true"/>{t.printSlip}</a></p>:null;})()}
    </section>
    <section className={styles.section} aria-labelledby="ap-actions">
     <h3 id="ap-actions"><ListChecks aria-hidden="true"/>{t.actions}</h3>
     {!allowed.length&&<p className={styles.muted} role="status">{t.noActions}</p>}
     {["REQUESTED","CONFIRMED"].includes(selected.status)&&<details key={selected.id}><summary>{lang==="fr"?"La preuve de ce rendez-vous a expiré":"The proof of this appointment has expired"}</summary>
      <p className={styles.muted}>{lang==="fr"?"Contrôlez de nouveau l'identité du même patient, puis marquez l'arrivée.":"Check the same patient's identity again, then mark the arrival."}</p>
      <IdentityProofIssue id="ar-proof" lang={lang} purpose="ARRIVAL" onProof={()=>{}}/></details>}
     {canClose&&<Field label={t.closureReason} lang={lang} optional hint={t.reasonNote} error={errors.closureReason}><select value={form.closureReason} onChange={e=>change("closureReason")(e.target.value)}>
      <option value="">{t.noReason}</option>{CLOSURE_REASONS.map(r=><option key={r.code} value={r.code}>{r[lang]}</option>)}</select></Field>}
     {allowed.some(x=>x!=="reschedule")&&<div className={styles.actions}>
      {allowed.filter(x=>x!=="reschedule").map(name=>{const b=BUTTONS[name];return b?<button key={name} type="button" disabled={locked}
       className={b.primary?"button-primary":name==="cancel"?"button-danger":act.secondary} onClick={()=>action(name)}>{b.icon}{b.label}</button>:null;})}
     </div>}
     {allowed.includes("reschedule")&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();move(selected);}}>
      <FormSection legend={t.rescheduleTitle} note={t.rescheduleNote}>
       <SlotDayPicker id="ap-move" label={t.newTime} lang={lang} resource={detail?.resourceId??slotOf(selected.slot_id)?.resource_id??""} value={form.offeredSlotId}
        onChange={change("offeredSlotId")} dayOf={dayIsoOf} dayLabel={dayWords} hhmm={hhmm} required error={errors.offeredSlotId} version={version}
        exclude={[detail?.slotId??selected.slot_id??""]}/>
      </FormSection>
      <div className={styles.actions}><button className={act.secondary} type="submit" disabled={locked||!form.offeredSlotId}><CalendarClock aria-hidden="true"/>{t.rescheduleGo}</button></div>
     </form>}
    </section>
    {selected.patient_ref&&["CONFIRMED","ARRIVED","FULFILLED"].includes(selected.status)&&<section className={styles.section} aria-labelledby="ap-next">
     <h3 id="ap-next"><ArrowRight aria-hidden="true"/>{t.nextClinical}</h3>
     <div className={styles.actions}>
      {arrivals&&<Link className="button-secondary" href={screenPath("M03-S01")} onClick={e=>{guard(e);if(!e.defaultPrevented&&selected.patient_ref)setPatientHandoff(selected.patient_ref);}}><Activity aria-hidden="true"/>{t.sendTriage}</Link>}
      <Link className="button-secondary" href={screenPath("M04-S01")} onClick={e=>{guard(e);if(!e.defaultPrevented&&selected.patient_ref)setPatientHandoff(selected.patient_ref);}}><Stethoscope aria-hidden="true"/>{t.openEncounter}</Link>
      <Link className="button-secondary" href={screenPath("M05-S01")} onClick={e=>{guard(e);if(!e.defaultPrevented&&selected.patient_ref)setPatientHandoff(selected.patient_ref);}}><FolderOpen aria-hidden="true"/>{t.openChart}</Link>
     </div>
    </section>}
    <section className={styles.section} aria-labelledby="ap-history">
     <h3 id="ap-history"><History aria-hidden="true"/>{t.historyTitle}</h3>
     {history&&history.length?<div className="list-rows-wrap"><table className="list-rows">
      <thead><tr><th>{t.historyTime}</th><th>{t.historyAction}</th>
       {history.some(h=>h.actor_id)&&<th>{t.historyActor}</th>}<th>{t.historyVersion}</th></tr></thead>
      <tbody>{history.map((h,i)=><tr key={i}><td data-time="" data-label={t.historyTime}>{when(h.created_at)}</td>
       <td data-primary="" data-label={t.historyAction}>{historyLabel(h.action,lang)??stateLabel(h.action,lang)}</td>
       {history.some(x=>x.actor_id)&&<td data-label={t.historyActor}>{h.actor_id?(staff.find(h.actor_id)?.displayName??(lang==="fr"?"Membre du personnel":"Staff member")):"—"}</td>}
       <td data-label={t.historyVersion}>{h.version}</td></tr>)}</tbody></table></div>:
      history?<p className={styles.muted} role="status">{t.historyEmpty}</p>:<UnreadList failure={historyFailure} reading={!historyFailure}/>}
    </section>
    <section className={styles.section} aria-labelledby="ap-reminders">
     <h3 id="ap-reminders"><Bell aria-hidden="true"/>{t.remindersTitle}</h3>
     {!history?<UnreadList failure={historyFailure} reading={!historyFailure}/>:reminders.length?<ul>
      {reminders.map((r,i)=><li key={i}>{t.reminderAt} · {when(r.created_at)}</li>)}</ul>:<p className={styles.muted} role="status">{t.noReminders}</p>}
     <p className={styles.muted}>{t.governance}</p>
    </section>
    <section className={styles.section} aria-labelledby="ap-links">
     <h3 id="ap-links"><Link2 aria-hidden="true"/>{t.links}</h3>
    {linksRead!=="ready"?<UnreadList failure={linksRead} reading={!linksRead}/>:links?<dl className={styles.facts}>
      <div><dt>{t.encounter}</dt><dd>{links.encounterRef?t.linked:t.none}</dd></div>
      <div><dt>{t.referral}</dt><dd>{links.referralRef?t.linked:t.none}</dd></div>
      <div><dt>{t.linkedAt}</dt><dd>{when(links.linkedAt)}</dd></div></dl>:
     <>
      <p className={styles.muted}>{t.noLinks}</p>
      {["REQUESTED","CONFIRMED","ARRIVED","FULFILLED"].includes(selected.status)&&
       <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();saveLinks();}}>
        <FormSection legend={t.links} columns={2}>
         {["ARRIVED","FULFILLED"].includes(selected.status)&&selected.patient_ref&&
          <EncounterPicker id="ln-encounter" patient={selected.patient_ref} lang={lang} label={t.encounterRef} value={form.encounterRef} onChange={change("encounterRef")}/>}
         <div><Field label={t.referralRef} lang={lang}><select value={form.referralRef} disabled={!referrals} onChange={e=>change("referralRef")(e.target.value)}>
           <option value="">{t.none}</option>
           {referrals?.map(x=><option key={x.id} value={x.id}>{referralReasonLabel(x.reason_code,lang)} · {stateLabel(x.status,lang)} · {when(x.created_at)}</option>)}</select></Field>
          {referralsFailed&&<p role="status">{t.referralsFail}</p>}</div>
        </FormSection>
        <FormActions primary={t.saveLinks} icon={<Link2 aria-hidden="true"/>} busy={busy} busyLabel={t.busy} disabled={!online}/></form>}
     </>}
    </section>
    <div className={styles.actions}>
     {shownRows.findIndex(r=>r.id===selected.id)>=0&&shownRows.findIndex(r=>r.id===selected.id)<shownRows.length-1&&<button className={act.secondary} type="button" disabled={locked}
      onClick={()=>{
       const goNext=()=>{setDirty(false);const next=shownRows[shownRows.findIndex(r=>r.id===selected.id)+1];wanted.current=next.id;setSelected(next);};
       if(!dirty){goNext();return;}
       void confirmAccessible(t.leave,lang).then(ok=>{if(ok)goNext();});
      }}><ArrowRight aria-hidden="true"/>{t.nextRecord}</button>}
     <Link className="button-secondary" href={screenPath("M02-S01")} onClick={guard}><ArrowLeft aria-hidden="true"/>{t.backCalendar}</Link></div>
   </div>;})()}
   {screen==="M02-S04"&&panel==="form"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();waitlist();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.patient}>
      <PatientProofPicker id="wl-patient" lang={lang} purpose="WAITLIST" proofId={form.proofId} patientRef={form.patientRef} onChange={selectPatient}/>
      {errors.proofId&&<span className="field-error" role="alert">{errors.proofId}</span>}
     </FormSection>
     <FormSection legend={t.preferredWindow} columns={2}>
      <ResourceSelect label={t.resource} lang={lang} list={resources} required value={form.resourceId} onChange={change("resourceId")} error={errors.resourceId}/>
      <Field label={t.priority} lang={lang} required error={errors.priority}><select value={form.priority} onChange={e=>change("priority")(e.target.value)}>
       {[1,2,3,4,5,6,7,8,9].map(v=><option key={v} value={String(v)}>{v}</option>)}</select></Field>
      <FacilityDateTimeInput label={t.prefFrom} lang={lang} value={form.prefFrom} onChange={change("prefFrom")}/>
      <FacilityDateTimeInput label={t.prefUntil} lang={lang} value={form.prefUntil} onChange={change("prefUntil")}/>
     </FormSection>
     <FormActions primary={t.createWait} icon={<Hourglass aria-hidden="true"/>} busy={busy} busyLabel={t.busy} disabled={!online}/></form>}
   {screen==="M02-S04"&&panel==="row"&&<>
    {selected?.resource_id&&<p><Link href={detailedPath("M02-S05")}
     onClick={e=>{guard(e);if(!e.defaultPrevented&&selected.resource_id)writeHandoff({resourceId:selected.resource_id});}}><CalendarSearch aria-hidden="true"/>{t.findSlots}</Link></p>}
    <h2>{t.offer}</h2>
    {selected?<dl>
     <div><dt>{t.patient}</dt><dd>{names(selected.patient_ref)}</dd></div>
     <div><dt>{t.priority}</dt><dd>{selected.priority??"—"}</dd></div>
     <div><dt>{t.preferredWindow}</dt><dd>{selected.preferred_from||selected.preferred_until?
      (selected.preferred_from?when(selected.preferred_from):"…")+" → "+(selected.preferred_until?when(selected.preferred_until):"…"):"—"}</dd></div>
     <div><dt>{t.expiresAt}</dt><dd>{selected.offer_expires_at?when(selected.offer_expires_at):"—"}</dd></div>
     {selected.offered_slot_id&&<div><dt>{t.slot}</dt><dd>{slotTime(selected.offered_slot_id)} · {slotResource(selected.offered_slot_id)}</dd></div>}</dl>:
     <p role="status">{t.chooseRow}</p>}
    {selected?.status==="WAITING"&&<div className="form-stack"><FormSection legend={t.offer} columns={2}>
     <SlotSelect label={t.slot} lang={lang} resource={selected.resource_id??""} value={form.offeredSlotId} onChange={change("offeredSlotId")} when={when} required error={errors.offeredSlotId} version={version}/>
     <FacilityDateTimeInput label={t.offerExpiry} lang={lang} value={form.offerExpiry} onChange={change("offerExpiry")}/>
    </FormSection></div>}
    <div className={styles.actions}>
     {selected?.status==="WAITING"&&<button type="button" disabled={locked}
      onClick={()=>action("offer",true)}><CalendarClock aria-hidden="true"/>{t.offer}</button>}
     {selected?.status==="OFFERED"&&<button type="button" disabled={locked}
      onClick={()=>action("accept")}><CircleCheck aria-hidden="true"/>{t.accept}</button>}
     {selected?.status==="OFFERED"&&
      <button className={act.secondary} type="button" disabled={locked} onClick={()=>action("expire")}><TimerOff aria-hidden="true"/>{t.expire}</button>}
    </div>
   </>}
   {feedback}
  </DetailPanel>}
  {state==="ready"&&(screen==="M02-S04"||screen==="M02-S05")&&<div className={styles.panel+" "+rd.card}>
   {screen==="M02-S04"&&<>
    <h2>{t.move}</h2>
    <p>{lang==="fr"?"Les ressources associées restent réservées ensemble si elles sont toutes disponibles au nouvel horaire.":"All companion resources must be available at the new time to move the appointment."}</p>
    <div className="form-stack"><FormSection legend={t.moveSlot} columns={2}>
     <ResourceSelect label={t.moveResource} lang={lang} list={resources} value={moveResource} onChange={v=>{setMoveResource(v);pick("offeredSlotId","");}}/>
     <SlotSelect label={t.moveSlot} lang={lang} resource={moveResource} value={form.offeredSlotId} onChange={change("offeredSlotId")} when={when} version={version}/>
    </FormSection></div>
    {!appointments.some(x=>["REQUESTED","CONFIRMED"].includes(x.status))?<p role="status">{t.moveEmpty}</p>:
     <div className="list-rows-wrap"><table className="list-rows">
     <thead><tr><th>{t.time}</th><th>{t.patient}</th><th>{t.serviceDetail}</th><th>{t.status}</th><th><span className="visually-hidden">{t.moveHere}</span></th></tr></thead>
     <tbody>{appointments.filter(x=>["REQUESTED","CONFIRMED"].includes(x.status)).map(x=>
      <tr key={x.id}><td data-time="" data-label={t.time}>{bookedTime(x)}</td><td data-primary="" data-label={t.patient}>{names(x.patient_ref)}</td><td data-label={t.serviceDetail}>{bookedService(x)}</td><td data-label={t.status}><Badge tone={statusTone(x.status)}>{stateLabel(x.status,lang)}</Badge></td>
       <td data-action=""><button className={act.secondary} type="button" disabled={locked||!form.offeredSlotId} onClick={()=>move(x)}>
        <CalendarClock aria-hidden="true"/>{t.moveHere}</button></td></tr>)}</tbody>
    </table></div>}
   </>}
   {screen==="M02-S05"&&<>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();saveZone();}}>
     <FormSection legend={t.facilityZone}>
      <Field label={t.zoneInput} lang={lang} required error={errors.timeZone}><input list="m02-zones" value={form.timeZone} autoComplete="off" onChange={e=>change("timeZone")(e.target.value)}/></Field>
      <datalist id="m02-zones">{(typeof Intl.supportedValuesOf==="function"?Intl.supportedValuesOf("timeZone"):[]).map(z=><option key={z} value={z}/>)}</datalist>
     </FormSection>
     <FormActions primary={t.setZone} icon={<Clock aria-hidden="true"/>} busy={busy} busyLabel={t.busy} disabled={!online}/></form>
    <InFrontDialog open={setupForm==="resource"} onClose={()=>setSetupForm(null)} title={t.addResource} icon={PackagePlus} lang={lang} busy={busy}>
    {setupForm==="resource"&&feedback}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();addResource();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.addResource} columns={2} note={t.roster}>
      <OfferedOperationsPicker kind="SERVICE" lang={lang} id="res-offered" onPick={(x,_name,code)=>{change("resourceCode")(code);change("nameEn")(x.labelEn);change("nameFr")(x.labelFr??"");}}/>
      <Field label={t.resourceCode} lang={lang} required error={errors.resourceCode}><input value={form.resourceCode} autoComplete="off" onChange={e=>change("resourceCode")(e.target.value.toUpperCase())}/></Field>
      <Field label={t.nameEn} lang={lang} error={errors.nameEn}><input value={form.nameEn} maxLength={120} autoComplete="off" onChange={e=>change("nameEn")(e.target.value)}/></Field>
      <Field label={t.nameFr} lang={lang} error={errors.nameFr}><input value={form.nameFr} maxLength={120} autoComplete="off" onChange={e=>change("nameFr")(e.target.value)}/></Field>
      <Field label={t.resourceType} lang={lang} required><select value={form.resourceType} onChange={e=>change("resourceType")(e.target.value)}>
       {["CLINIC","ROOM","PROVIDER","EQUIPMENT","IMAGING"].map(v=><option key={v} value={v}>{kindName(v,lang)}</option>)}</select></Field>
      <Field label={t.rosterRequired} lang={lang}><select value={form.rosterRequired} onChange={e=>change("rosterRequired")(e.target.value)}>
       <option value="no">{t.no}</option><option value="yes">{t.yes}</option></select></Field>
      <Field label={t.qualification} lang={lang} error={errors.qualification}><input value={form.qualification} autoComplete="off" onChange={e=>change("qualification")(e.target.value.toUpperCase())}/></Field>
     </FormSection>
     <FormActions primary={t.addResource} icon={<PackagePlus aria-hidden="true"/>} busy={busy} busyLabel={t.busy} disabled={!online}/></form>
    </InFrontDialog>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();saveNames();}} data-scheduling-resource-names>
     <h2>{t.nameResource}</h2>
     <FormSection legend={t.nameResource} columns={2}>
      <ResourceSelect label={t.resource} lang={lang} list={resources} required value={form.resourceId} onChange={change("resourceId")} error={errors.resourceId}/>
      <Field label={t.nameEn} lang={lang} error={errors.renameEn}><input value={form.renameEn} maxLength={120} autoComplete="off" onChange={e=>change("renameEn")(e.target.value)}/></Field>
      <Field label={t.nameFr} lang={lang} error={errors.renameFr}><input value={form.renameFr} maxLength={120} autoComplete="off" onChange={e=>change("renameFr")(e.target.value)}/></Field>
     </FormSection>
     <FormActions primary={t.saveNames} icon={<Boxes aria-hidden="true"/>} busy={busy} busyLabel={t.busy} disabled={!online}/></form>
    <InFrontDialog open={setupForm==="publish"} onClose={()=>setSetupForm(null)} title={t.publish} icon={CalendarPlus} lang={lang} busy={busy}>
    {setupForm==="publish"&&feedback}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();publishSlot();}}>
     <FormSection legend={t.publish} columns={2}>
      <ResourceSelect label={t.resource} lang={lang} list={resources} required value={form.resourceId} onChange={change("resourceId")} error={errors.resourceId}/>
      <FacilityDateTimeInput label={t.start} lang={lang} required value={form.startsAt} onChange={change("startsAt")}/>
      <FacilityDateTimeInput label={t.end} lang={lang} required value={form.endsAt} onChange={change("endsAt")}/>
     </FormSection>
     <FormActions primary={t.publish} icon={<CalendarPlus aria-hidden="true"/>} busy={busy} busyLabel={t.busy} disabled={!online}/></form>
    </InFrontDialog>
    <InFrontDialog open={setupForm==="recurrence"} onClose={()=>setSetupForm(null)} title={t.recurrence} icon={Repeat} lang={lang} busy={busy}>
    {setupForm==="recurrence"&&feedback}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();expand();}}>
     <FormSection legend={t.recurrence} columns={2}>
      <ResourceSelect label={t.resource} lang={lang} list={resources} required value={form.resourceId} onChange={change("resourceId")} error={errors.resourceId}/>
      <Field label={t.ruleStart} lang={lang} required error={errors.ruleStart}><DateInput type="time" value={form.ruleStart} onChange={e=>change("ruleStart")(e.target.value)}/></Field>
      <Field label={t.ruleDuration} lang={lang} required error={errors.ruleDuration}><input type="number" min={5} max={1440} step={1} value={form.ruleDuration} onChange={e=>change("ruleDuration")(e.target.value)}/></Field>
      <Field label={t.ruleDays} lang={lang} required error={errors.ruleDays}><input value={form.ruleDays} autoComplete="off" onChange={e=>change("ruleDays")(e.target.value)}/></Field>
      <Field label={t.ruleFrom} lang={lang} required error={errors.ruleFrom}><DateInput type="date" value={form.ruleFrom} onChange={e=>change("ruleFrom")(e.target.value)}/></Field>
      <Field label={t.ruleUntil} lang={lang} required error={errors.ruleUntil}><DateInput type="date" value={form.ruleUntil} onChange={e=>change("ruleUntil")(e.target.value)}/></Field>
     </FormSection>
     <FormActions primary={t.expand} icon={<Repeat aria-hidden="true"/>} busy={busy} busyLabel={t.busy} disabled={!online}/></form>
    </InFrontDialog>
    <RosterPanel lang={lang} resources={resources} staff={staff} online={online} when={when}/>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void showOpen();}}>
     <h2>{t.availability}</h2>
     <FormSection legend={t.availability} columns={2}>
      <ResourceSelect label={t.resource} lang={lang} list={resources} required value={form.resourceId} onChange={change("resourceId")} error={errors.resourceId}/>
      <FacilityDateTimeInput label={t.windowFrom} lang={lang} value={form.availFrom} onChange={change("availFrom")}/>
      <FacilityDateTimeInput label={t.windowTo} lang={lang} value={form.availTo} onChange={change("availTo")}/>
     </FormSection>
     <FormActions primary={t.checkAvailability} icon={<CalendarSearch aria-hidden="true"/>} busy={busy} busyLabel={t.busy} disabled={!online}/></form>
    {open&&(open.slots.length?<div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t.select}</th><th>{t.start}</th><th>{t.end}</th></tr></thead>
     <tbody>{open.slots.map(s=><tr key={s.slotId}>
      <td><Link href={screenPath("M02-S02")}
       onClick={e=>{guard(e);if(!e.defaultPrevented)writeHandoff({slotId:s.slotId,resourceId:open.resourceId});}}>
       <CalendarPlus aria-hidden="true"/>{t.bookSlot}</Link></td>
      <td>{when(s.startsAt)}</td><td>{when(s.endsAt)}</td></tr>)}</tbody></table></div>:
     <p role="status">{t.noSlots}</p>)}
   </>}
  </div>}
  {state==="ready"&&!panelShown&&!setupForm&&feedback}
 </section>;
}
