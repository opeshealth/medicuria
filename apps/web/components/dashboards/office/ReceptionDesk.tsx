"use client";
/** Reception home and its Arrivals, Check-in points, Patient phone and Waiting room pages (4-reception.html, /workforce?desk=...). Uses the arrivals
 * and consultation point services; the other reception pages are in ReceptionPages.tsx. */
import {SavedNotice,useSavedNotice} from "../../ui/SavedNotice";
import {SAVED_NOTICE_MS} from "../../../lib/saved-notice.mjs";
import {useModuleOn} from "../../../lib/app-shell/viewer-access";
import {Home} from "./reception-home";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import qrcode from "qrcode-generator";
import Link from "next/link";
import {useRouter,useSearchParams} from "next/navigation";
import {Ambulance,ArrowRight,ArrowRightLeft,Banknote,Calendar,Check,CheckCheck,CircleCheck,DoorOpen,ExternalLink,History,IdCard,Info,Languages,Lock,LockOpen,Pencil,PieChart,Play,Plus,QrCode,RefreshCw,Search,Smartphone,TriangleAlert,Tv,UserCheck,Users,X,Volume2} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import catalog from "../../../lib/app-shell/catalog.json";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {pointHint,pointPaper} from "../../consultation/PointPosters";
import {PrintPreview} from "../../print/PrintPreview";
import type {PrintDoc} from "../../print/print-doc";
import {readPlaces,usePointPlace,type PointPlace} from "../../consultation/PointDoor";
import {POINTS_BASE,checkInUrl,readPoints,request,type Point} from "../../../lib/consultation/admin";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {facilityZone,homeTime,useFacilityProfile} from "../../../lib/facility-profile";
import {useHomeSeal} from "../../../lib/nursing/home-seal";
import {facilityDay} from "../../../lib/facility-format";
import {departmentName,jobTitle} from "../../../lib/service-names";
import {useHospitalName} from "../../../lib/hospital-name";
import {statusText,type Loaded} from "../../../lib/dashboards/office.mjs";
import {PointWizard,workflowText} from "./ReceptionWorkflows";
import {downloadCsv,setSheetPrinter} from "./ReceptionOutputs";
import {PrintRowsButton} from "../../drawn-support/PrintRowsButton";
import {csrfHeader} from "../../../lib/clinical-bff";
import {uuidV4} from "../../../lib/uuid";
import {List,ticketNo as screenNo,useReceptionSettings as usePlaceLists,type Col} from "./reception-kit";   // check-in points, phone and waiting room screen pages
import {alertOutcome} from "../../../lib/alert-outcome";
import {Chart,Columns,Donut,Empty,HBars,Head,NoPointNote,Note,Pill,Problem,Who,call,reason,receptionStage,shownCount,ticketNo,useDisplayLocale,useRead,type Arrival,type Day,type DayState} from "./reception-kit";
import {readTwice} from "../../../lib/read-again.mjs";
import {RECEPTION_QUEUE_API} from "../../../lib/consultation/reception-queue-client";
import {nursingCall} from "../../../lib/nursing/client";
import {RECEPTION_VIEWS} from "./reception-views";
import {unnamedPatients,withPatientNames} from "../../../lib/consultation/arrival-names";
import {readNamesTogether} from "../../../lib/registry/names-together";
import {CLEARED_PAY,DocWait,ReceptionPage,payWords,useNames,type ReceptionPageId} from "./ReceptionPages";
import {serviceName} from "../../../lib/scheduling/client";
import {serviceWords} from "../../../lib/service-words";

type Lang="en"|"fr";
type Statuses=Record<string,string|undefined>|undefined;
export type ReceptionWho={name:string|null;job:string|null;department:string|null};

const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
const navigable=(s?:string)=>s==="available"||s==="check";
/** The reception pages the drawing draws on their own, opened from the reception menu: /workforce?desk=arrivals, ?desk=points, ?desk=phone
 *  (Patient phone) and ?desk=screen (Waiting room screen). */
type View=(typeof RECEPTION_VIEWS)[number];
export const receptionViewHref=(v:View)=>"/workforce?desk="+v;
/** The drawn Confirm identity page for one ticket. */
const identifyHref=(a:{arrivalId:string})=>"/workforce?desk=identify&arrival="+encodeURIComponent(a.arrivalId);

/* Wording of the drawing (4-reception.html, 13 December 2026: "My work", Arrivals, Check-in points, Patient phone, Waiting room screen), with the French. */
const TEXT={
 en:{welcome:"Welcome back,",receptionist:"Receptionist",reception:"Reception",takeNext:"Take next arrival",find:"Find patient",resume:"Resume",actions:"Page actions",
  emergency:"Emergency? Send to the emergency room first. Register and pay afterwards.",alertNurse:"Alert emergency nurse",alertSent:"Emergency nurse alerted",alertUnsure:"Alert sent, not confirmed yet. Call or go to the emergency room now.",alertFailed:"The alert could not be sent. Try again.",alertDenied:"Your role cannot send this alert",alertOff:"Messages are switched off at this hospital: go to or call the emergency room.",alertHeld:"Nobody has been alerted: no receiver is named for this alert, or nobody is on duty. Go to or call the emergency room, and tell the administrator.",alertBody:"Reception: a patient at the front desk needs the emergency nurse now.",notYet:"Not connected: no service for this yet",
  toConfirm:"To confirm",atDesk:"at the desk",atCashier:"At cashier",toPay:"waiting to pay",inQueue:"In the queue",called:"called",apptsLeft:"Appointments left",today:"today",
  arrivalsToday:"Arrivals today",seen:"seen",counts:"Counts",
  desk:"Waiting at the desk",viewAll:"View all",number:"Number",person:"Person",cameBy:"Came by",action:"Action",nobody:"Nobody is waiting",
  confirm:"Confirm identity",cashierConfirmed:"Cashier confirmed",cashierPending:"Waiting for the cashier",refreshPay:"Refresh payment",payRead:"Payment state of {n} read again",register:"Register patient",
  nextAppts:"Next appointments",noAppts:"None left today.",checkIn:"Self check-in",noPoints:"No check-in point has been set up.",open:"Open",closed:"Closed",openPage:"Open the check-in page in a new window",
  block:"Block",door:"Door",floor:"Floor",SELF:"QR code",GATE:"Desk",TRIAGE:"Triage",APPOINTMENT:"Appointment",
  byHour:"Arrivals by hour",byHourSub:"Today",byHow:"How they came",byHowSub:"Today's arrivals",byPoint:"Queue by service",byPointSub:"Waiting or called now",
  byWeek:"Arrivals, last 7 days",byWeekSub:"Today is the dark column",nothing:"Nothing yet",total:"total",activity:"Latest activity",arrived:"arrived",scannedQr:"scanned the QR code",addedDesk:"added at the desk",calledTo:"called to Door {d}",calledNow:"called",nothingHalf:"Nothing is half done",
  loading:"Loading…",denied:"Not available to your role",signedOut:"You are signed out",failed:"Could not be read",retry:"Retry",
  arrivals:"Arrivals",arrivalsNote:"People who scanned a check-in QR code or were given a number at the desk. Give a number to a walk-in, confirm who they are, then they join the queue.",
  arrivalsSub:"to handle · from QR codes, the desk and appointments",
  identifyTitle:"Confirm who this person is",identifyBody:"Choose the registered patient this ticket belongs to. The ticket keeps its number and joins the queue.",
  patient:"Registered patient *",choose:"Choose the patient.",close:"Close",confirmShort:"Confirm",no:"No.",
  stale:"Someone changed this ticket. The list has been read again.",already:"This patient already holds a ticket at this point today.",inactive:"This point is closed.",
  scope:"This patient is not available to you.",forbidden:"Your role cannot do this.",unknown:"Not confirmed. Try again: nothing is recorded twice.",
  department:"Department",state:"State",place:"Place",notSet:"Not set",staff:"Staff at this point",noStaff:"No assisting nurse",
  points:"Check-in points",pointsSub:"Each point has its own QR code, a poster for the wall and a card for the door.",point:"Point",doctorNurse:"Doctor and nurse",noDoctor:"No doctor",
  screen:"Waiting room screen",phone:"Patient phone",noQr:"No QR code yet",all:"All",search:"Search",searchLabel:"Search this list",of:"of",noMatch:"Nothing matches",changeSearch:"Change the search or the filter.",
  handoverFailed:"Handover notes could not be read.",handoverToRead:"handover notes to read.",
  phoneSub:"What the patient sees after scanning. No account, no password.",phoneFrame:"The patient check-in page of this point",pickPoint:"Check-in point",noPhone:"No open check-in point has a QR code yet.",
  screenSub:"Numbers and rooms only: no names, no reasons for visit.",nowCalling:"Now calling · Appel en cours",nextUp:"Next · Suivants",earlier:"Earlier · Déjà appelés",fullScreen:"Open full screen",
  openHandover:"Open handover",newPoint:"New point",poster:"Poster",doorCard:"Door card",edit:"Edit",closePoint:"Close",openPoint:"Open",scans:"Scans and desk arrivals",scansSub:"Today",
  play:"Play announcement",voices:{en:"Voice: English",fr:"Voice: Français"},nobodyCalled:"Nobody is being called",say:"Number {n}, please go to {d}",sayDoor:"door ",posterTitle:"Poster and door card",posterSheet:"Check-in wall poster",noOrigin:"The web address of this system is not configured, so no QR code can be made.",inactivePrint:"This point is closed. Open it before printing its poster and door card."},
 fr:{welcome:"Bon retour,",receptionist:"Réceptionniste",reception:"Accueil",takeNext:"Prendre l’arrivée suivante",find:"Chercher un patient",resume:"Reprendre",actions:"Actions de la page",
  emergency:"Urgence ? Envoyez d’abord aux urgences. Enregistrer et payer après.",alertNurse:"Alerter l’infirmier des urgences",alertSent:"Infirmier des urgences alerté",alertUnsure:"Alerte envoyée, pas encore confirmée. Appelez les urgences ou allez-y maintenant.",alertFailed:"L’alerte n’a pas pu être envoyée. Réessayez.",alertDenied:"Votre rôle ne peut pas envoyer cette alerte",alertOff:"La messagerie est désactivée dans cet hôpital : allez aux urgences ou appelez-les.",alertHeld:"Personne n’a été alerté : aucun destinataire n’est désigné pour cette alerte, ou personne n’est de garde. Allez ou appelez aux urgences, et prévenez l’administrateur.",alertBody:"Accueil : un patient à l’accueil a besoin de l’infirmier des urgences maintenant.",notYet:"Non relié : pas encore de service pour cela",
  toConfirm:"À confirmer",atDesk:"au guichet",atCashier:"À la caisse",toPay:"en attente de paiement",inQueue:"Dans la file",called:"appelés",apptsLeft:"Rendez-vous restants",today:"aujourd’hui",
  arrivalsToday:"Arrivées du jour",seen:"vus",counts:"Compteurs",
  desk:"En attente au guichet",viewAll:"Tout voir",number:"Numéro",person:"Personne",cameBy:"Venu par",action:"Action",nobody:"Personne n’attend",
  confirm:"Confirmer l’identité",cashierConfirmed:"Caissier : confirmé",cashierPending:"En attente de la caisse",refreshPay:"Actualiser le paiement",payRead:"État du paiement de {n} relu",register:"Enregistrer un patient",
  nextAppts:"Prochains rendez-vous",noAppts:"Plus aucun aujourd’hui.",checkIn:"Auto-enregistrement",noPoints:"Aucun point d’enregistrement n’a été créé.",open:"Ouvert",closed:"Clôturé",openPage:"Ouvrir la page d’enregistrement dans une nouvelle fenêtre",
  block:"Bloc",door:"Porte",floor:"Étage",SELF:"QR code",GATE:"Guichet",TRIAGE:"Triage",APPOINTMENT:"Rendez-vous",
  byHour:"Arrivées par heure",byHourSub:"Aujourd’hui",byHow:"Mode d’arrivée",byHowSub:"Arrivées du jour",byPoint:"File par service",byPointSub:"En attente ou appelé",
  byWeek:"Arrivées, 7 derniers jours",byWeekSub:"La colonne foncée est aujourd’hui",nothing:"Rien pour l’instant",total:"total",activity:"Activité récente",arrived:"est arrivé(e)",scannedQr:"a scanné le QR code",addedDesk:"ajouté au guichet",calledTo:"appelé(e) à la porte {d}",calledNow:"appelé(e)",nothingHalf:"Rien n’est en cours",
  loading:"Chargement…",denied:"Non accessible à votre rôle",signedOut:"Vous êtes déconnecté(e)",failed:"Lecture impossible",retry:"Réessayer",
  arrivals:"Arrivées",arrivalsNote:"Personnes qui ont scanné un QR code d’enregistrement ou reçu un numéro à l’accueil. Donnez un numéro à une personne sans rendez-vous, confirmez son identité, puis elle rejoint la file.",
  arrivalsSub:"à traiter · QR codes, guichet et rendez-vous",
  identifyTitle:"Confirmer l’identité de cette personne",identifyBody:"Choisissez le patient enregistré à qui appartient ce ticket. Le ticket garde son numéro et rejoint la file.",
  patient:"Patient enregistré *",choose:"Choisissez le patient.",close:"Fermer",confirmShort:"Confirmer",no:"N°",
  stale:"Quelqu’un a modifié ce ticket. La liste a été relue.",already:"Ce patient a déjà un ticket à ce point aujourd’hui.",inactive:"Ce point est fermé.",
  scope:"Ce patient ne vous est pas accessible.",forbidden:"Votre rôle ne permet pas cette action.",unknown:"Non confirmé. Réessayez : rien n’est enregistré deux fois.",
  department:"Département",state:"État",place:"Lieu",notSet:"Non défini",staff:"Personnel à ce point",noStaff:"Aucun infirmier assistant",
  points:"Points d’enregistrement",pointsSub:"Chaque point a son QR code, une affiche et une carte de porte.",point:"Point",doctorNurse:"Médecin et infirmier",noDoctor:"Aucun médecin",
  screen:"Écran de la salle d’attente",phone:"Téléphone du patient",noQr:"Pas encore de QR code",all:"Tout",search:"Rechercher",searchLabel:"Chercher dans la liste",of:"sur",noMatch:"Aucun résultat",changeSearch:"Modifiez la recherche ou le filtre.",
  handoverFailed:"Les notes de transmission n’ont pas pu être lues.",handoverToRead:"notes de transmission à lire.",
  phoneSub:"Ce que voit le patient après le scan. Sans compte ni mot de passe.",phoneFrame:"La page d’enregistrement du patient de ce point",pickPoint:"Point d’enregistrement",noPhone:"Aucun point ouvert n’a encore de QR code.",
  screenSub:"Numéros et salles seulement : ni noms ni motifs.",nowCalling:"Now calling · Appel en cours",nextUp:"Next · Suivants",earlier:"Earlier · Déjà appelés",fullScreen:"Ouvrir en plein écran",
  openHandover:"Ouvrir la transmission",newPoint:"Nouveau point",poster:"Affiche",doorCard:"Affiche de porte",edit:"Modifier",closePoint:"Fermer",openPoint:"Ouvrir",scans:"Scans et arrivées au guichet",scansSub:"Aujourd’hui",
  play:"Diffuser l’annonce",voices:{en:"Voix : anglais",fr:"Voix : Français"},nobodyCalled:"Personne n’est appelé",say:"Numéro {n}, veuillez vous rendre à {d}",sayDoor:"la porte ",posterTitle:"Affiche et carte de porte",posterSheet:"Affiche d’enregistrement",noOrigin:"L’adresse web de ce système n’est pas configurée : aucun QR code ne peut être créé.",inactivePrint:"Ce point est fermé. Ouvrez-le avant d’imprimer son affiche et sa carte de porte."}
} as const;
type T=(typeof TEXT)[Lang];

/* The day's arrivals (M03): the same read and the same identify command as the arrivals desk. */
function useArrivals(on:boolean){
 const [state,setState]=useState<DayState>({kind:on?"loading":"off"});
 const misses=useRef(0);
 const read=useCallback(async()=>{
  if(!on){setState({kind:"off"});return;}
  const r=await call<Day>("");
  // A refresh that got no answer keeps the list already on the page, three times at most: one slow answer must not take the desk away. A refusal
  // still closes it at once, and without a network the page says so at once.
  misses.current=r.ok?0:misses.current+1;
  const keep=misses.current<=3&&navigator.onLine!==false;
  setState(was=>r.ok&&Array.isArray(r.data?.arrivals)?{kind:"ready",day:r.data}:!r.ok&&r.status===401?{kind:"signedout"}:!r.ok&&(r.status===403||r.status===404)?{kind:"denied"}:was.kind==="ready"&&keep?was:{kind:"failed"});
 },[on]);
 useEffect(()=>{void read();},[read]);
 useAutoRefresh(()=>void read(),on,15000);
 return {state,read};
}
/** The day with the registry's names on the registered patients. mayRead: the job may read the patient registry; otherwise nothing is asked. */
function useNamedDay(state:DayState,mayRead:boolean):DayState{
 const [names,setNames]=useState<Record<string,string>>({});
 const settled=useRef(new Set<string>());   // answered already (a name, or a refusal): not asked again at each refresh
 const key=mayRead&&state.kind==="ready"?unnamedPatients(state.day.arrivals).join(","):"";
 useEffect(()=>{
  const want=key?key.split(",").filter(id=>!settled.current.has(id)):[];
  if(!want.length)return;
  const controller=new AbortController();
  void readNamesTogether(want,answers=>{
   const found:Record<string,string>={};
   for(const [id,v] of Object.entries(answers)){if(v!==undefined)settled.current.add(id);if(typeof v?.legalName==="string"&&v.legalName.trim())found[id]=v.legalName.trim();}
   if(Object.keys(found).length)setNames(n=>({...n,...found}));
  },{signal:controller.signal,ttlMs:30_000});
  return()=>controller.abort();
 },[key,state]);
 return useMemo(()=>state.kind==="ready"?{kind:"ready",day:{...state.day,arrivals:withPatientNames(state.day.arrivals,names)}}:state,[state,names]);
}
/** The handover notes counted at the last visit to the home: the yellow note keeps its place on return, while they are counted again. */
let lastNotes:number|null=null;
if(typeof window!=="undefined"&&typeof window.addEventListener==="function")window.addEventListener("medicuria:session-reset",()=>{lastNotes=null;});
/** Stages counted as "In the queue": in the queue, or waiting for triage or vital signs. */
const WAITING_STAGES=new Set(["WAITING","AWAITING_TRIAGE","AWAITING_VITALS"]);
/* The check-in points (M03 consultation points). */
type PointsState={kind:"loading"|"denied"|"failed"}|{kind:"ready";points:Point[];canManage:boolean};
function usePoints(on:boolean){
 const [state,setState]=useState<PointsState>({kind:on?"loading":"denied"});
 const load=useCallback(async()=>{
  if(!on){setState({kind:"denied"});return;}
  // A read without an answer has no status here; it is asked once more by itself.
  const {r}=await readTwice(async()=>{const r=await request(POINTS_BASE+"/points");return {r,status:r.ok?200:r.status??0};},{stopped:()=>!navigator.onLine});
  const read=r.ok?readPoints(r.data):null;
  setState(read?{kind:"ready",points:read.points,canManage:read.canManage}:!r.ok&&(r.status===401||r.status===403||r.status===404)?{kind:"denied"}:{kind:"failed"});
 },[on]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(()=>void load(),on&&state.kind!=="denied",60000);
 return {state,load};
}

/* The appointment day read by the office board (source "day", M02). */
type Appt={id?:unknown;appointmentId?:unknown;patientId?:unknown;patientRef?:unknown;startsAt?:unknown;status?:unknown;resourceCode?:unknown;
 /* The service's names (V567), and the reason told to reception: sent only to viewers who may read patients. */
 resourceNameEn?:unknown;resourceNameFr?:unknown;reason?:unknown};
const textOr=(v:unknown)=>typeof v==="string"?v:null;
const apptPatient=(a:Appt)=>textOr(a.patientRef)??textOr(a.patientId);
/** As drawn: the service by name in the page language (its code while it has none), then the reason. */
const apptLine=(a:Appt,lang:Lang)=>[serviceName({resource_code:textOr(a.resourceCode),name_en:textOr(a.resourceNameEn),name_fr:textOr(a.resourceNameFr)},lang),textOr(a.reason)].filter(Boolean).join(" · ");
export function dayAppointments(loaded:Loaded|undefined):{phase:string;rows:Appt[];left:number|null}{
 const s=loaded?.day;
 if(!s)return {phase:"off",rows:[],left:null};
 if(s.phase!=="ready")return {phase:s.phase,rows:[],left:null};
 const body=s.body as unknown;
 const items=(Array.isArray(body)?body:body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null) as Appt[]|null;
 if(!items)return {phase:"unavailable",rows:[],left:null};
 const open=items.filter(r=>r&&(r.status==="REQUESTED"||r.status==="CONFIRMED"));
 const counts=!Array.isArray(body)&&body&&typeof body==="object"?(body as {statusCounts?:Record<string,unknown>}).statusCounts:undefined;
 const num=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?v:0;
 const left=counts&&typeof counts==="object"?num(counts.REQUESTED)+num(counts.CONFIRMED):open.length;
 const at=(r:Appt)=>{const v=typeof r.startsAt==="string"?Date.parse(r.startsAt):Number.NaN;return Number.isNaN(v)?Number.MAX_SAFE_INTEGER:v;};
 return {phase:"ready",rows:[...open].sort((a,b)=>at(a)-at(b)),left};
}

/** "Friday, 4 December 2026" (English) or "vendredi 4 décembre 2026" (French): the hospital's day, as drawn. */
function dayWords(now:Date,lang:Lang,timeZone?:string|null,locale?:string){
 const day=facilityDay(now,timeZone);if(!day)return "";
 const d=new Date(day+"T00:00:00Z");
 if(lang==="fr")return new Intl.DateTimeFormat(locale??"fr-CM",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(d);
 const p=Object.fromEntries(new Intl.DateTimeFormat(locale??"en-CM",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"}).formatToParts(d).map(x=>[x.type,x.value]));
 return `${p.weekday}, ${p.day} ${p.month} ${p.year}`;
}
/** The hour (0-23) of a moment at the hospital, or null. */
function hourAt(value:string,timeZone?:string|null):number|null{
 const v=Date.parse(value);if(Number.isNaN(v))return null;
 try{const h=Number(new Intl.DateTimeFormat("en-GB",{hour:"2-digit",hourCycle:"h23",...(timeZone?{timeZone}:{})}).format(new Date(v)));return Number.isInteger(h)?h:null;}catch{return null;}
}
/** Arrivals per hour, as drawn: 07:00 to 12:00 at least, widened to the first and last hour anyone arrived. */
export function arrivalsByHour(times:(number|null)[]):[string,number][]{
 const hs=times.filter((h):h is number=>h!==null);
 const from=Math.min(7,...hs),to=Math.max(12,...hs);
 const out:[string,number][]=[];
 for(let h=from;h<=to;h++)out.push([String(h).padStart(2,"0")+":00",hs.filter(x=>x===h).length]);
 return out;
}

/**
 * Reception "My work" as the owner's approved drawing (4-reception.html, 13 December 2026): the welcome card beside three actions, the
 * emergency rule, the yellow notes (late appointments, provisional identities, handover), five count tiles, the people waiting at the desk, the next appointments and the self check-in points, four charts and the
 * latest activity. Every figure comes from a real read (arrivals M03, appointment day M02, check-in points M03); a read that is refused or
 * fails says so inside its drawn block, never as zero. Blocks with no read behind them keep their drawn place and say "Not available yet".
 * The drawn Arrivals, Check-in points, Patient phone and Waiting room screen pages are views of the same component (?desk=arrivals, ?desk=points,
 * ?desk=phone, ?desk=screen), opened from the menu. The home shows nothing the drawing does not: the day's lists live on Appointments
 * (calendar, waiting list) and Register patient (provisional identities).
 */
export function ReceptionDesk({lang,arrivals,statuses,loaded,now,who}:{lang:Lang;arrivals:boolean;statuses?:Statuses;loaded?:Loaded;now?:Date;
 who?:ReceptionWho}){
 const params=useSearchParams();
 const router=useRouter();
 const asked=params?.get("desk")??"";
 const view:View|null=(RECEPTION_VIEWS as readonly string[]).includes(asked)?asked as View:null;
 const profile=useFacilityProfile() as {timeZone?:string|null}|undefined;
 const locale=useDisplayLocale(lang);   // display locale setting (fr-CM / en-CM by default)
 const seal=useHomeSeal();
 const timeZone=profile?.timeZone;
 const t=TEXT[lang];
 const {state:unnamedDay,read}=useArrivals(arrivals);
 const {state:points,load:loadPoints}=usePoints(arrivals);
 /* The queue tickets' payment states (the billing answer the gate holds): the drawn Cashier confirmed is this read, never a reception write. */
 const queueRead=useRead<{entries:QEntry[]}>(arrivals?RECEPTION_QUEUE_API:null,15000,(v):v is {entries:QEntry[]}=>!!v&&Array.isArray((v as {entries?:unknown}).entries));
 /* AGENTS §6: nothing is fetched that the viewer has no permission for. `can` reads the shell's module statuses (built on the server from
    the session's grants; no grant reaches the browser) and gates every read below; a missing permission hides the tile, never shows "denied". */
 const can=useCallback((module:string)=>navigable(statuses?.[module]),[statuses]);
 const canHandover=can("M10");
 // A registered patient added at the desk arrives with a record, not a declared name: the registry names them, once for every list, sheet and search.
 const day=useNamedDay(unnamedDay,can("M01"));
 /* The drawn yellow handover note: the count of open handover notes for this desk (M10 inbox read). Nothing while it is read (null); "failed" says so. */
 const [hoCount,setHoCount]=useState<number|"failed"|null>(()=>lastNotes);
 useEffect(()=>{if(!arrivals||!canHandover)return;let live=true;
  void nursingCall("GET","handover-notes",undefined,"scope=inbox&limit=100").then(r=>{if(!live)return;const n=r.ok&&Array.isArray(r.data.notes)?r.data.notes.length:null;lastNotes=n;setHoCount(n??"failed");}).catch(()=>{if(live)setHoCount("failed");});
  return()=>{live=false;};},[arrivals,canHandover]);
 /* The drawing's toast on the home: one short line (SavedNotice). */
 const said=useSavedNotice(),setSaid=said.say;
 const appts=dayAppointments(loaded);
 // The names of the next appointments shown on the home, read from the registry when the viewer may (M01).
 const apptNames=useNames(can("M01")&&!view?appts.rows.slice(0,3).map(apptPatient).filter((x):x is string=>!!x):[]);
 const list=useMemo(()=>day.kind==="ready"?day.day.arrivals:[],[day]);
 const stage=(a:Arrival)=>receptionStage(a);
 const why=day.kind==="loading"?t.loading:day.kind==="failed"?t.failed:day.kind==="signedout"?t.signedOut:t.denied;
 const toConfirm=list.filter(a=>a.state==="AWAITING_IDENTITY").sort((a,b)=>a.queueNumber-b.queueNumber);
 const atDesk=list.filter(a=>a.state==="AWAITING_IDENTITY"||stage(a)==="AWAITING_PAYMENT").sort((a,b)=>a.queueNumber-b.queueNumber);
 const canIdentify=day.kind==="ready"&&day.day.canIdentify;
 const count=(n:number)=>day.kind==="ready"?n:null;
 // Tile figures: the server's uncapped counts when the arrivals reply carries them; otherwise the list, shown "N+" when it was cut.
 const dc=day.kind==="ready"?day.day.counts:undefined;
 const tile=(server:number|undefined,listCount:number)=>day.kind==="ready"?shownCount(day.day,server,listCount):null;
 const go=useCallback((href:string)=>router.push(href),[router]);
 const job=who?.job?jobTitle(who.job,lang):t.receptionist;
 const words=dayWords(now??new Date(),lang,timeZone,locale);
 const line=[[job,departmentName(who?.department,lang)||t.reception].filter(Boolean).join(" | "),words].filter(Boolean).join(" · ");
 const apptWhy=appts.phase==="loading"?t.loading:appts.phase==="off"||appts.phase==="denied"?t.denied:t.failed;
 const pointsWhy=points.kind==="loading"?t.loading:points.kind==="failed"?t.failed:t.denied;
 const called=list.filter(a=>stage(a)==="CALLED").length;

 /* The drawing's charts, from today's arrivals and the check-in points. */
 const notRead=<Problem text={why} t={t}/>;
 // Charts leave cancelled arrivals out, like the tiles; the server's counts are used when present.
 const live=list.filter(a=>a.state!=="CANCELLED");
 const how=(["APPOINTMENT","GATE","SELF","TRIAGE"] as const).map(c=>[t[c],dc?.byChannel[c]??live.filter(a=>a.channel===c).length] as [string,number]).filter(x=>x[1]>0);
 // Queue by service from the arrivals reply's own points (no consultation-admin read needed), counting every queued stage like tile 3.
 const dayPoints=day.kind==="ready"?day.day.points??[]:[];
 const queueByPoint:[string,number][]=dc?.byPoint?.length?dc.byPoint.map(p=>[lang==="fr"?p.nameFr:p.nameEn,p.queued] as [string,number])
  :dayPoints.map(p=>[lang==="fr"?p.nameFr:p.nameEn,live.filter(a=>a.pointId===p.pointId&&(WAITING_STAGES.has(stage(a))||stage(a)==="CALLED")).length] as [string,number]);
 const hourRows=dc?.byHour&&Object.keys(dc.byHour).length?arrivalsByHour(Object.entries(dc.byHour).flatMap(([h,n])=>Array<number>(n).fill(Number(h))))
  :arrivalsByHour(live.map(a=>hourAt(a.recordedAt,timeZone??facilityZone())));
 const byHour=<Chart title={t.byHour} sub={t.byHourSub}>{day.kind==="ready"?<Columns rows={hourRows} label={t.byHour}/>:notRead}</Chart>;
 const byHow=<Chart title={t.byHow} sub={t.byHowSub}>{day.kind==="ready"?<Donut rows={how} label={t.byHow} t={t}/>:notRead}</Chart>;
 const byPoint=<Chart title={t.byPoint} sub={t.byPointSub}>{day.kind!=="ready"?notRead:<HBars rows={queueByPoint} t={t}/>}</Chart>;
 const week=day.kind==="ready"&&Array.isArray(day.day.lastSevenDays)?day.day.lastSevenDays:null;
 const byWeek=<Chart title={t.byWeek} sub={t.byWeekSub}>{week?<Columns rows={week.map(w=>[new Date(w.serviceDay+"T12:00:00Z").toLocaleDateString(locale,{day:"numeric",month:"short",timeZone:"UTC"}),w.arrivals] as [string,number])} label={t.byWeek}/>
  :day.kind==="ready"?<div className="rc-cols-empty" data-not-available><Empty icon={PieChart} title={t.notYet}/></div>:notRead}</Chart>;
 const scans=<Chart title={t.scans} sub={t.scansSub}>{day.kind==="ready"?<Donut rows={how} label={t.scans} t={t}/>:notRead}</Chart>;

 setSheetPrinter(who?.name??null);   // "Printed by" on every reception sheet
 const ctx={lang,day,read,points,loaded,why,dayLine:line,dayWords:words,now:now??new Date(),timeZone,can,
  poster:(point:Point,sheet:"poster"|"card",onClose:()=>void)=><PosterPreview point={point} sheet={sheet} lang={lang} onClose={onClose}/>,
  href:(id:string)=>id.startsWith("G-")?routes.get(id):navigable(statuses?.[id.split("-")[0]])?routes.get(id):undefined,
  appts,params:{get:(k:string)=>params?.get(k)??null},go,charts:{byHour,byHow,byPoint,byWeek}};
 if(view&&view!=="points"&&view!=="phone"&&view!=="screen")return <Home data-reception-home data-reception-view={view}>
  {/* A new search (?search=) or chosen patient (?patient=) from the top bar opens the page afresh on it. */}
  <ReceptionPage key={[view,params?.get("arrival"),params?.get("search"),params?.get("patient")].join("|")} page={view as ReceptionPageId} ctx={ctx}/>
 </Home>;
 if(view==="points"){
  // The people waiting or called at a point: Edit warns that they will see the change on their phones.
  const waitingAt=(id:string)=>live.filter(a=>a.pointId===id&&(WAITING_STAGES.has(stage(a))||stage(a)==="CALLED")).length;
  return <PointsPage points={points} load={loadPoints} lang={lang} waitingAt={waitingAt} charts={<div className="cx-grid2">{byPoint}{scans}</div>}/>;
 }
 if(view==="phone")return <Home data-reception-home data-reception-view="phone">
  <Head icon={Smartphone} title={t.phone} sub={t.phoneSub}/>
  <PhonePreview state={points} retry={loadPoints} lang={lang}/>
 </Home>;
 if(view==="screen")return <Home data-reception-home data-reception-view="screen">
  <RoomScreen day={day} points={points} lang={lang} why={why}/>
 </Home>;

 // Before the day's arrivals have answered, "Resume" would say that nothing is half done although a ticket still waits.
 const reading=day.kind==="loading";
 const take=()=>{if(toConfirm[0])go(identifyHref(toConfirm[0]));else setSaid(t.nobody);};
 /* Resume, as drawn: back to the half-done identity confirmation (while its ticket still waits for one) or registration; otherwise "Nothing is half done".
    ReceptionPages keeps "<page>|<arrival id>" for this browser session: never a patient's data. */
 const resume=()=>{
  let kept="";try{kept=sessionStorage.getItem("medicuria.reception.resume")??"";}catch{/* storage refused */}
  const [page,arrival=""]=kept.split("|"),waiting=toConfirm.find(a=>a.arrivalId===arrival);
  if(page==="identify"&&waiting)go(identifyHref(waiting));
  else if(page==="register"&&(!arrival||waiting))go(receptionViewHref("register")+(arrival?"&arrival="+encodeURIComponent(arrival):""));
  else setSaid(arrival&&day.kind!=="ready"?why:t.nothingHalf);
 };
 return <Home className={seal.on?"mc-glass cx-homepage":undefined} style={seal.style} data-reception-home>
  <div className="cx-top">
   <header className="cx-greet" data-reception-welcome>
    <span>{t.welcome}</span>
    <b>{who?.name||"—"}</b>
    <span className="m" suppressHydrationWarning>{line}</span>
   </header>
   <nav className="cx-three" aria-label={t.actions} data-home-actions data-reception-actions>
    <button type="button" className="button-primary" data-reception-next data-primary="true" disabled={!canIdentify} aria-busy={reading||undefined} onClick={take}><Play aria-hidden="true"/><span>{t.takeNext}</span></button>
    <ActionLink href={receptionViewHref("patients")} icon={Search} data="find">{t.find}</ActionLink>
    <button type="button" className="button-secondary" data-reception-action="resume" disabled={reading} aria-busy={reading||undefined} onClick={resume}><History aria-hidden="true"/><span>{t.resume}</span></button>
   </nav>
  </div>
  <SavedNotice notice={said} className="toast" data={{"data-reception-said":""}}/>

  <div className="cx-note urg" role="note" data-reception-emergency>
   <TriangleAlert aria-hidden="true"/><span className="rc-grow">{t.emergency}</span>
   <AlertNurse t={t} lang={lang}/>
  </div>
  {/* The drawn handover note: the drawn count, shown only when notes wait. Nothing while it is read; a failed read says so (no count is invented). */}
   {!canHandover||hoCount===null?null:hoCount==="failed"?<>
  <div className="cx-note warn" role="note" data-reception-handover data-not-available><Info aria-hidden="true"/>
   <span>{t.handoverFailed} <Link href={receptionViewHref("handover")} className="button-secondary rc-note-act" onClick={e=>workspaceNavigationIntent(e,receptionViewHref("handover"))}><ArrowRightLeft aria-hidden="true"/><span>{t.openHandover}</span></Link></span></div></>
    :hoCount>0?<div className="cx-note warn" role="note" data-reception-handover><Info aria-hidden="true"/>
    <span>{hoCount} {/* one note is said in the singular, in both languages */hoCount===1?t.handoverToRead.replace("notes","note"):t.handoverToRead} <Link href={receptionViewHref("handover")} className="button-secondary rc-note-act" onClick={e=>workspaceNavigationIntent(e,receptionViewHref("handover"))}><ArrowRightLeft aria-hidden="true"/><span>{t.openHandover}</span></Link></span></div>
    :null}
  <div className="cx-kpis" role="group" aria-label={t.counts} data-reception-counts>
   <Kpi n={1} tone="warn" icon={UserCheck} label={t.toConfirm} value={tile(dc?.byStage.TO_CONFIRM,toConfirm.length)} sub={t.atDesk} why={why} href={receptionViewHref("arrivals")}/>
   <Kpi n={2} icon={Banknote} label={t.atCashier} value={tile(dc?.byStage.AT_CASHIER,list.filter(a=>stage(a)==="AWAITING_PAYMENT").length)} sub={t.toPay} why={why} href={receptionViewHref("arrivals")}/>
   <Kpi n={3} icon={Users} label={t.inQueue} value={tile(dc?.byStage.WAITING,list.filter(a=>WAITING_STAGES.has(stage(a))).length)} sub={`${dc?.byStage.CALLED??called} ${t.called}`} why={why} href={receptionViewHref("queue")}/>
   <Kpi n={4} icon={Calendar} label={t.apptsLeft} value={appts.phase==="ready"?appts.left:null} sub={t.today} why={apptWhy} href={receptionViewHref("appointments")}/>
   <Kpi n={5} tone="ok" icon={CheckCheck} label={t.arrivalsToday} value={tile(dc?.total,list.filter(a=>a.state!=="CANCELLED").length)} sub={`${dc?.byStage.SEEN??list.filter(a=>stage(a)==="COMPLETED").length} ${t.seen}`} why={why} href={receptionViewHref("reports")}/>
  </div>

  <div className="cx-grid3">
   <Box title={t.desk} id="reception-desk-title" min="desk" data={{"data-reception-arrivals":day.kind}}
    acts={<Link href={receptionViewHref("arrivals")} className="button-secondary" onClick={e=>workspaceNavigationIntent(e,receptionViewHref("arrivals"))} data-reception-desk-all><ArrowRight aria-hidden="true"/><span>{t.viewAll}</span></Link>}>
    {day.kind!=="ready"?<Problem text={why} retry={day.kind==="failed"?()=>void read():undefined} t={t}/>
     :atDesk.length===0?<Empty icon={CircleCheck} title={t.nobody}/>
     :<table className="list-rows cx-tb"><thead><tr><th scope="col">{t.number}</th><th scope="col">{t.person}</th><th scope="col">{t.cameBy}</th><th scope="col">{t.action}</th></tr></thead>
      <tbody>{atDesk.map(a=><tr key={a.arrivalId} data-arrival={a.arrivalId}>
       <td data-label={t.number}><b>{ticketNo(a.queueNumber)}</b></td>
       <td data-label={t.person}><Who name={a.declaredName||"—"} sub={reason(a,lang)}/></td>
       <td data-label={t.cameBy}>{t[a.channel]??a.channel} · {homeTime(a.recordedAt,{part:"time"})}</td>
       <td data-label={t.action}>{a.state==="AWAITING_IDENTITY"
        ?(canIdentify?<Link href={identifyHref(a)} className="button-primary" onClick={e=>workspaceNavigationIntent(e,identifyHref(a))}><IdCard aria-hidden="true"/><span>{t.confirm}</span></Link>
         :<button type="button" className="button-primary" disabled title={t.denied}><IdCard aria-hidden="true"/><span>{t.confirm}</span></button>)
        :<CashierConfirmed a={a} entries={queueRead.state.phase==="ready"?queueRead.state.data.entries:null} t={t} lang={lang}
          onRefresh={async()=>{await Promise.all([queueRead.read(),read()]);setSaid(t.payRead.replace("{n}",ticketNo(a.queueNumber)));}}/>}</td>
      </tr>)}</tbody></table>}
   </Box>
   <div className="rc-stack">
    <Box title={t.nextAppts} id="reception-appts-title" min="appts" data={{"data-reception-appointments":appts.phase}}
     acts={<Link href={receptionViewHref("appointments")} className="button-secondary" data-reception-action="appointments" onClick={e=>workspaceNavigationIntent(e,receptionViewHref("appointments"))}><ArrowRight aria-hidden="true"/><span>{t.viewAll}</span></Link>}>
     {appts.phase!=="ready"?<Problem text={apptWhy} t={t}/>
      :appts.rows.length===0?<p className="g">{t.noAppts}</p>
      :appts.rows.slice(0,3).map((a,k)=>{
       const pid=apptPatient(a);
       const name=(pid?apptNames[pid]:null)||"—";
       const ok=a.status==="CONFIRMED";
       const at=typeof a.startsAt==="string"?homeTime(a.startsAt,{part:"time"}):"—";
       return <Line key={String(a.appointmentId??a.id??k)} title={at+" · "+name} sub={apptLine(a,lang)}
        right={<Pill tone={ok?"ok":"warn"}>{statusText(a.status,lang)}</Pill>}/>;})}
    </Box>
    <Box title={t.checkIn} id="reception-points-title" min="points" data={{"data-reception-points":points.kind}}
     acts={<Link href={receptionViewHref("points")} className="button-secondary" data-reception-action="points" onClick={e=>workspaceNavigationIntent(e,receptionViewHref("points"))}><ArrowRight aria-hidden="true"/><span>{t.viewAll}</span></Link>}>
     {points.kind!=="ready"?<Problem text={pointsWhy} retry={points.kind==="failed"?()=>void loadPoints():undefined} t={t}/>
      :points.points.length===0?<NoPointNote lang={lang} canManage={points.canManage}/>
      :<>{points.points.every(p=>!p.active)&&<NoPointNote lang={lang} canManage={points.canManage}/>}{points.points.map(p=><PointLine key={p.pointId} point={p} lang={lang}/>)}</>}
    </Box>
   </div>
  </div>

  <div className="cx-grid2" data-reception-charts>{byHour}{byHow}{byPoint}{byWeek}</div>
  <Box title={t.activity} id="reception-activity-title" data={{"data-reception-activity":day.kind}}>
   {day.kind!=="ready"?notRead
    :<Activity list={list} entries={queueRead.state.phase==="ready"?queueRead.state.data.entries:[]} t={t}/>}
  </Box>
 </Home>;
}

function Box({title,id,acts,data,min,children}:{title:string;id:string;acts?:ReactNode;data?:Record<string,string>;min?:"desk"|"appts"|"points";children:ReactNode}){
 return <section className="cx-card" data-min={min} aria-labelledby={id} {...data}>
  <div className="cx-row between"><h2 id={id}>{title}</h2>{acts&&<div className="cx-acts">{acts}</div>}</div>
  {children}
 </section>;
}
/** A desk queue row (consultation:arrival): the arrival it came through and its payment state; no triage data. */
type QEntry={arrivalId:string;pointId:string;paymentState:string|null;calledAt?:string|null};
/** Latest activity, as drawn: who arrived and how, and who was called to which door, newest first, six lines. The door comes from the point's
 *  recorded place; without one the line says only that the person was called. */
function Activity({list,entries,t}:{list:Arrival[];entries:QEntry[];t:T}){
 const [places,setPlaces]=useState<Map<string,PointPlace>|null>(null);
 useEffect(()=>{let live=true;void readPlaces(false).then(m=>{if(live)setPlaces(m);});return()=>{live=false;};},[]);
 const byId=new Map(list.map(a=>[a.arrivalId,a] as [string,Arrival]));
 const words=(a:Arrival,did:string)=>`${a.declaredName||"—"} ${did} (${ticketNo(a.queueNumber)})`;
 const lines=[
  ...list.map(a=>({key:a.arrivalId,at:a.recordedAt,text:words(a,a.channel==="SELF"?t.scannedQr:a.channel==="GATE"?t.addedDesk:t.arrived)})),
  ...entries.flatMap(e=>{const a=byId.get(e.arrivalId),door=places?.get(e.pointId)?.door;
   return a&&e.calledAt?[{key:"called-"+a.arrivalId,at:e.calledAt,text:words(a,door?t.calledTo.replace("{d}",door):t.calledNow)}]:[];}),
 ].sort((x,y)=>Date.parse(y.at)-Date.parse(x.at)).slice(0,6);
 return lines.length===0?<p className="g">{t.nothing}</p>
  :<>{lines.map(l=><div key={l.key} className="cx-line"><span>{l.text}</span><b>{homeTime(l.at,{part:"time"})}</b></div>)}</>;
}
/**
 * The drawn "Cashier confirmed" on the home desk, as a real read: the queue entry's paymentState (the billing answer the gate holds), or
 * the arrival's own, says whether the cashier has cleared this ticket. Cleared shows the drawn confirmed state. Anything else is said in
 * plain words, with a second button that reads the payment again and is named for that: a switched-off main button "Cashier confirmed"
 * on an unpaid patient looked like a way for the desk to pass the patient as paid (launch test R14, as RA7 on the Arrivals page). Only
 * the cashier confirms a payment; no write is invented here: the gate re-checks payment itself once billing clears.
 */
function CashierConfirmed({a,entries,t,lang,onRefresh}:{a:Arrival;entries:QEntry[]|null;t:T;lang:Lang;onRefresh:()=>Promise<void>}){
 const [busy,setBusy]=useState(false);
 const e=entries?.find(x=>x.arrivalId===a.arrivalId)??null;
 const state=e?.paymentState??a.paymentState??null;
 if(state&&CLEARED_PAY.has(state))return <Pill tone="ok">{payWords(state,lang)}</Pill>;
 const words=state&&state!=="AWAITING_PAYMENT"?payWords(state,lang):t.cashierPending;
 return <div className="rc-row-acts" data-reception-cashier-wait=""><Pill tone="warn">{words}</Pill>
  <button type="button" className="button-secondary" disabled={busy} aria-busy={busy||undefined} onClick={()=>{setBusy(true);void onRefresh().finally(()=>setBusy(false));}} data-reception-action="refresh-payment"><RefreshCw aria-hidden="true"/><span>{t.refreshPay}</span></button></div>;
}
/** "Alert emergency nurse": one urgent M37 message to alert:emergency; the server resolves the role from the hospital setting m37.emergencyAlertRole, and who forms the role is the
 * facility's two-person m37 role route). One Idempotency-Key per press, kept until the server answers, so a retry after a lost reply sends once. */
function AlertNurse({t,lang}:{t:T;lang:Lang}){
 const key=useRef<string|null>(null);
 const [st,setSt]=useState<"idle"|"busy"|"sent"|"held"|"unsure"|"failed"|"denied"|"off">("idle"),messages=useModuleOn("M37");
 /** Calls the emergency nurse with a critical message. The key is kept until the message is accepted, and the screen then says whether somebody received
  * it, so the desk knows when to phone. */
 const send=async()=>{
  if(st==="busy")return;
  if(!messages){setSt("off");return;}
  key.current??=uuidV4();setSt("busy");
  try{
   const r=await fetch("/api/operations/proxy/connectors/M37/compose",{method:"POST",credentials:"same-origin",
    headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key.current,...csrfHeader()},
    body:JSON.stringify({recipientRef:"alert:emergency",title:t.alertNurse,body:t.alertBody,severity:"CRITICAL",locale:lang,commandId:key.current})});
   if(r.ok){key.current=null;const item=await r.json().catch(()=>null) as {id?:unknown}|null;setSt("unsure");const seen=await alertOutcome(item?.id);setSt(seen==="told"?"sent":seen);}else if(r.status===401||r.status===403){key.current=null;setSt("denied");}else setSt("failed");
  }catch{setSt("failed");}
 };
 // The answer is a toast, as drawn: a success goes after a few seconds, a failure or refusal stays until the next press.
 useEffect(()=>{if(st!=="sent")return;const timer=setTimeout(()=>setSt("idle"),SAVED_NOTICE_MS);return()=>clearTimeout(timer);},[st]);
 const msg=st==="sent"?t.alertSent:st==="held"?t.alertHeld:st==="unsure"?t.alertUnsure:st==="failed"?t.alertFailed:st==="denied"?t.alertDenied:st==="off"?t.alertOff:"";
 return <><button type="button" className="button-secondary" disabled={st==="busy"} aria-busy={st==="busy"} title={msg||undefined} onClick={()=>void send()} data-reception-action="alert-nurse">
  <Ambulance aria-hidden="true"/><span>{t.alertNurse}</span></button><SavedNotice notice={{text:msg,error:st!=="sent",clear:()=>setSt("idle")}} className="toast" data={{"data-reception-said":""}}/></>;
}
function Line({title,sub,right,href,onOpen}:{title:string;sub:string;right:ReactNode;href?:string;onOpen?:()=>void}){
 const body=<><span>{title}<small>{sub}</small></span><b>{right}</b></>;
 if(href)return <Link href={href} className="cx-line" onClick={e=>workspaceNavigationIntent(e,href)}>{body}</Link>;
 if(onOpen)return <button type="button" className="cx-line" onClick={onOpen}>{body}</button>;
 return <div className="cx-line">{body}</div>;
}
function ActionLink({href,icon:I,data,children}:{href?:string;icon:LucideIcon;data:string;children:ReactNode}){
 if(!href)return <button type="button" className="button-secondary" disabled data-reception-action={data}><I aria-hidden="true"/><span>{children}</span></button>;
 return <Link href={href} className="button-secondary" data-reception-action={data} onClick={e=>workspaceNavigationIntent(e,href)}><I aria-hidden="true"/><span>{children}</span></Link>;
}
/** One count tile as drawn (kpis()): round icon, label over the number over a note. An unknown count shows "—" and why, never 0. */
function Kpi({n,tone,icon:I,label,value,sub,why,href,onOpen}:{n:number;tone?:"ok"|"warn";icon:LucideIcon;label:string;value:number|string|null;sub:string;why:string;href?:string;onOpen?:()=>void}){
 const body=<><span aria-hidden="true"><I/></span>
  <div><small>{label}</small><b>{value===null?"—":value}</b><small>{value===null?why:sub}</small></div></>;
 const p={className:"cx-kpi"+(tone?" "+tone:""),"data-tone":tone,"data-reception-count":n};
 return <>{href?<Link href={href} {...p} onClick={e=>workspaceNavigationIntent(e,href)}>{body}</Link>
  :onOpen?<button type="button" {...p} onClick={onOpen}>{body}</button>:<div {...p}>{body}</div>}</>;
}

/** The words of a stored floor code in the screen's language, from the hospital's own list of floors (m01.reception.pointFloors). */
function useFloorWord(lang:Lang){
 const {floors}=usePlaceLists();
 return useCallback((code:string)=>floors.find(f=>f.code===code)?.[lang]??code,[floors,lang]);
}
/** "Block A · Ground floor · Door 3", or in French "Bloc A · rez-de-chaussée · Porte 3" (the floor is lower case after the block, as drawn). */
function placeWords(t:T,place:{block?:string|null;floor?:string|null;door?:string|null}|null|undefined,floorWord:(code:string)=>string=c=>c){
 const named=place?.floor?floorWord(place.floor):null,floor=named&&place?.block&&t.block==="Bloc"?named.charAt(0).toLowerCase()+named.slice(1):named;
 return [place?.block?t.block+" "+place.block:null,floor,place?.door?t.door+" "+place.door:null].filter(Boolean).join(" · ");
}
/** A point's service in the reader's language: the hospital's own department list first, then the known service words. Never a code. */
export function departmentWord(department:string|null|undefined,lang:Lang,list:readonly {code:string;en:string;fr:string}[]):string{
 const d=(department??"").trim(),known=list.find(x=>[x.code,x.en,x.fr].some(v=>v.toLowerCase()===d.toLowerCase()));
 return known?known[lang]:serviceWords(d,lang);
}
function PointLine({point:p,lang}:{point:Point;lang:Lang}){
 const t=TEXT[lang],{departments}=usePlaceLists();
 const page=p.active&&p.qrToken?pointLinks(p,lang).phone:null;
 const floorWord=useFloorWord(lang),where=placeWords(t,usePointPlace(p.pointId,p.revision),floorWord);
 return <Line title={lang==="fr"?p.nameFr:p.nameEn} sub={where||departmentWord(p.department,lang,departments)} right={<>
  {/* As drawn, the "open in a new window" mark stands before the state of an open point: it opens the page its QR code leads to. */}
  {page&&<a className="rc-point-open" href={page} target="_blank" rel="noopener noreferrer" aria-label={t.openPage+": "+(lang==="fr"?p.nameFr:p.nameEn)} title={t.openPage}><ExternalLink aria-hidden="true"/></a>}
  <Pill tone={p.active?"ok":"off"}>{p.active?t.open:t.closed}</Pill></>}/>;
}
/** The check-in points page as drawn (points()): New point, the saved note, search, Open/Closed chips, one row per point with its place, doctor and
 *  nurse, state, and Poster, Door card, Edit and Close/Open; New point and Edit open the drawn five steps (wizard()). Poster and Door card open the
 *  drawn print preview of the point's real sheet. Changing a point is the points service's own command; a session that may not manage points sees
 *  New point, Edit and Close/Open switched off, with the reason. */
function PointsPage({points,load,lang,charts,waitingAt}:{points:PointsState;load:()=>Promise<void>;lang:Lang;charts:ReactNode;waitingAt:(pointId:string)=>number}){
 const t=TEXT[lang],w=workflowText(lang);
 const [mode,setMode]=useState<null|{edit?:Point}>(null),[saved,setSaved]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState("");
 const [print,setPrint]=useState<{point:Point;sheet:"poster"|"card"}|null>(null);
 // Every point's block, floor and door in one read (the shared cache, renewed by a save): the Place column shows it and sorts by it.
 const [places,setPlaces]=useState<Map<string,PointPlace>|null>(null);
 useEffect(()=>{let live=true;void readPlaces(false).then(m=>{if(live)setPlaces(m);});return()=>{live=false;};},[points]);
 const lists=usePlaceLists(),floorWord=useFloorWord(lang);
 const placeOf=(p:Point)=>placeWords(t,places?.get(p.pointId),floorWord);
 const deptOf=(p:Point)=>departmentWord(p.department,lang,lists.departments);
 const manage=points.kind==="ready"&&points.canManage;
 const keys=useRef<Record<string,string>>({});
 /** Opens or closes a consultation point, sent with the revision read. The list is read again whatever the answer. */
 async function toggle(p:Point){
  const body={expectedRevision:p.revision,nameEn:p.nameEn,nameFr:p.nameFr,department:p.department,active:!p.active};
  const intent=p.pointId+"|"+JSON.stringify(body),key=(keys.current[intent]??=uuidV4());
  setBusy(p.pointId);setError("");
  const r=await request(POINTS_BASE+"/points/"+p.pointId,{body,headers:{...csrfHeader(),"Idempotency-Key":key}});
  setBusy("");if(r.ok||(r.status>=400&&r.status<500&&r.status!==401))delete keys.current[intent];
  if(!r.ok)setError(r.status===409?w.stale:r.status===403?w.forbidden:w.unknown);
  await load();
 }
 const off=(icon:LucideIcon,label:string,data:string)=>{const I=icon;return <button type="button" className="button-secondary" disabled title={t.denied} data-point-admin={data}><I aria-hidden="true"/><span>{label}</span><span className="visually-hidden"> ({t.denied})</span></button>;};
 if(mode&&manage)return <Home data-reception-home data-reception-view="points">
  <Head icon={QrCode} title={mode.edit?w.editPoint:w.newPoint} sub={mode.edit?(lang==="fr"?mode.edit.nameFr:mode.edit.nameEn):w.fiveSteps}
   acts={<button type="button" className="button-secondary" onClick={()=>setMode(null)}><X aria-hidden="true"/><span>{w.cancel}</span></button>}/>
  <PointWizard key={mode.edit?.pointId??"new"} point={mode.edit} waiting={mode.edit?waitingAt(mode.edit.pointId):0} points={points.kind==="ready"?points.points:[]} lang={lang} t={w} onDone={m=>{setMode(null);if(m)setSaved(m);void load();}}/>
 </Home>;
 const staffOf=(p:Point,doctor:boolean)=>(p.staff??[]).filter(s=>(s.role==="DOCTOR")===doctor).map(s=>s.displayName).join(", ");
 /** Poster, Door card, Edit and Close/Open. A closed point prints too, as drawn; only a point without a QR code cannot. */
 const acts=(p:Point)=>{const printable=!!p.qrToken;return <div className="rc-row-acts" data-point={p.pointId}>
  <button type="button" className="button-primary" disabled={!printable} title={printable?undefined:t.noQr} onClick={()=>setPrint({point:p,sheet:"poster"})} data-point-poster><QrCode aria-hidden="true"/><span>{t.poster}</span>{!printable&&<span className="visually-hidden"> ({t.noQr})</span>}</button>
  <button type="button" className="button-secondary" disabled={!printable} title={printable?undefined:t.noQr} onClick={()=>setPrint({point:p,sheet:"card"})} data-point-door-card><DoorOpen aria-hidden="true"/><span>{t.doorCard}</span>{!printable&&<span className="visually-hidden"> ({t.noQr})</span>}</button>
  {manage?<button type="button" className="button-secondary" onClick={()=>{setSaved("");setMode({edit:p});}} data-point-admin="edit"><Pencil aria-hidden="true"/><span>{t.edit}</span></button>:off(Pencil,t.edit,"edit")}
  {manage?<button type="button" className="button-secondary" disabled={busy!==""} aria-busy={busy===p.pointId||undefined} onClick={()=>void toggle(p)} data-point-admin="toggle">{p.active?<Lock aria-hidden="true"/>:<LockOpen aria-hidden="true"/>}<span>{p.active?t.closePoint:t.openPoint}</span></button>
   :off(p.active?Lock:LockOpen,p.active?t.closePoint:t.openPoint,"toggle")}
 </div>;};
 const nameOf=(p:Point)=>lang==="fr"?p.nameFr:p.nameEn;
 const cols:Col<Point>[]=[
  {t:t.point,f:p=><><b>{nameOf(p)}</b><small>{[lang==="fr"?p.nameEn:p.nameFr,deptOf(p)].filter(Boolean).join(" · ")}</small></>,sort:nameOf},
  {t:t.place,f:p=>placeOf(p)||t.notSet,sort:placeOf},
  {t:t.doctorNurse,f:p=>staffOf(p,true)?<><b>{staffOf(p,true)}</b><small>{staffOf(p,false)||t.noStaff}</small></>:<Pill tone="warn">{t.noDoctor}</Pill>},
  {t:t.state,f:p=><Pill tone={p.active?"ok":"off"}>{p.active?t.open:t.closed}</Pill>},
  {t:t.action,f:acts}];
 return <Home data-reception-home data-reception-view="points">
  <Head icon={QrCode} title={t.points} sub={t.pointsSub} acts={<><PrintRowsButton lang={lang} disabled={points.kind!=="ready"||!points.points.length} make={()=>({title:t.points,cols:[t.point,t.place,t.doctorNurse,t.state],
   rows:points.kind==="ready"?points.points.map(p=>[{text:nameOf(p),strong:true,note:deptOf(p)||null},placeOf(p)||t.notSet,[staffOf(p,true)||t.noDoctor,staffOf(p,false)||t.noStaff].join(" · "),p.active?t.open:{text:t.closed,tone:"off" as const}]):[]})}/>
   {manage?<button type="button" className="button-primary" onClick={()=>{setSaved("");setMode({});}} data-point-new><Plus aria-hidden="true"/><span>{t.newPoint}</span></button>
   :<button type="button" className="button-primary" disabled title={t.denied} data-point-new><Plus aria-hidden="true"/><span>{t.newPoint}</span><span className="visually-hidden"> ({t.denied})</span></button>}</>}/>
  {saved&&<Note icon={Check} tone="ok" role="status">{saved}</Note>}
  {error&&<p className="cx-note urg" role="alert">{error}</p>}
  {points.kind!=="ready"?<section className="cx-card"><Problem text={points.kind==="loading"?t.loading:points.kind==="failed"?t.failed:t.denied} retry={points.kind==="failed"?()=>void load():undefined} t={t}/></section>
   :<div data-reception-points-page>
    <List rows={points.points} cols={cols} rowKey={p=>p.pointId} rowIds lang={lang} empty={t.noPoints} data="points" chips={[["open",t.open],["closed",t.closed]]} chipOf={p=>p.active?"open":"closed"}
     search={p=>[p.nameEn,p.nameFr,p.department,deptOf(p),...(p.staff??[]).map(s=>s.displayName)].join(" ")}/>
   </div>}
  {charts}
  {print&&<PosterPreview point={print.point} sheet={print.sheet} lang={lang} onClose={()=>setPrint(null)}/>}
 </Home>;
}
/** Poster or Door card in the print preview: the point's real sheet, from its real QR code (the configured web address and the point's token). */
function PosterPreview({point:p,sheet,lang,onClose}:{point:Point;sheet:"poster"|"card";lang:Lang;onClose:()=>void}){
 const t=TEXT[lang],profile=useFacilityProfile().values,place=usePointPlace(p.pointId,p.revision);
 const lists=usePlaceLists(),floor=lists.floors.find(f=>f.code===place?.floor);
 const [origin,setOrigin]=useState<string|null|undefined>(undefined),[doc,setDoc]=useState<PrintDoc|null>(null);
 useEffect(()=>{let live=true;void request<{origin:string}>("/api/consultation/web-origin").then(o=>{if(live)setOrigin(o.ok?o.data.origin:null);});return()=>{live=false;};},[]);
 const url=checkInUrl(origin??null,p.qrToken);
 const image=useMemo(()=>{if(!url)return "";const qr=qrcode(0,"M");qr.addData(url);qr.make();return qr.createDataURL(8,32);},[url]);
 const department=(l:Lang)=>departmentWord(p.department,l,lists.departments),door=place?.door;
 const point={...p,department:department("en"),departmentFr:department("fr"),block:place?.block??null,floor:floor?.en??place?.floor??null,floorFr:floor?.fr??null};
 // The sheet is made once its place is read, and again when something on it changed, not at each refresh of the page behind.
 const facts=JSON.stringify([point,door,profile]);
 useEffect(()=>{if(!image)return;const id=setTimeout(()=>setDoc(pointPaper({kind:sheet,point,door,qrImage:image,lang,drawn:true,profile})),0);return()=>clearTimeout(id);},[facts,image,sheet,lang]);   // eslint-disable-line react-hooks/exhaustive-deps
 // Export: the facts printed on the sheet, in both languages.
 const staff=(role:string)=>(p.staff??[]).filter(s=>s.role===role).map(s=>s.displayName).join(", ")||"—",two=(...x:(string|null|undefined)[])=>[...new Set(x.filter(Boolean))].join(" / ")||"—";
 const exportFacts=()=>downloadCsv({title:p.code,file:(sheet==="poster"?"poster-":"door-card-")+p.code,head:[],rows:[["Français",p.nameFr],["English",p.nameEn],["Département / Department",two(point.departmentFr,point.department)],
  ["Bloc / Block",place?.block||"—"],["Étage / Floor",two(point.floorFr,point.floor)],["Porte / Door",door||"—"],
  ...(sheet==="card"?[["Médecin / Doctor",staff("DOCTOR")],["Infirmier(e) / Nurse",staff("NURSE")]]:[])]});
 if(origin!==undefined&&!url)return <DocWait text={t.noOrigin} onClose={onClose}/>;
 return doc?<PrintPreview doc={doc} lang={lang} onClose={onClose} onExport={exportFacts} hint={pointHint(point,door,profile,lang)}/>:<DocWait text={t.loading}/>;
}
/** The point's waiting room screen (/queue-display?point=<id>) and its patient phone page (/check-in?point=<QR token>). */
export function pointLinks(p:Pick<Point,"pointId"|"qrToken">,lang:Lang){
 const token=p.qrToken&&/^[A-Za-z0-9_-]{43}$/.test(p.qrToken)?p.qrToken:null;
 return {screen:"/queue-display?point="+encodeURIComponent(p.pointId)+"&lang="+lang,phone:token?"/check-in?point="+token+"&lang="+lang:null};
}

/** Patient phone as drawn (phonePage()): what a patient sees after scanning, inside a phone frame. It is the point's real check-in page
 *  (/check-in?point=<QR token>), in the language picked on the frame; nothing here is a copy or a mock. */
function PhonePreview({state,retry,lang}:{state:PointsState;retry:()=>Promise<void>;lang:Lang}){
 const t=TEXT[lang];
 const hospitalName=useHospitalName(lang);
 const {phonePointPicker}=usePlaceLists();   // m01.reception.phonePointPicker: the drawing has only the phone, showing the first open point
 const [pick,setPick]=useState("");
 const [shown,setShown]=useState<Lang>("en");  // the drawn phone opens in English; its button says Français
 if(state.kind!=="ready")return <section className="cx-card"><Problem text={state.kind==="loading"?t.loading:state.kind==="failed"?t.failed:t.denied} retry={state.kind==="failed"?()=>void retry():undefined} t={t}/></section>;
 const usable=state.points.filter(p=>p.active&&pointLinks(p,shown).phone);
 const point=usable.find(p=>p.pointId===pick)??usable[0];
 // view=patient: the patient's own form, not the staff check-in that the receptionist's sign-in would open in the frame.
 const link=point?pointLinks(point,shown).phone:null,phone=link?link+"&view=patient":null;
 const other:Lang=shown==="en"?"fr":"en";
 return <>
  {phonePointPicker&&usable.length>1&&<label className="rc-pick"><span>{t.pickPoint}</span><select className="in" value={point?.pointId??""} onChange={e=>setPick(e.target.value)}>
   {usable.map(p=><option key={p.pointId} value={p.pointId}>{lang==="fr"?p.nameFr:p.nameEn}</option>)}</select></label>}
  <div className="rc-phone" data-reception-phone>
   <div className="cx-row between"><b>{hospitalName||"—"}</b>
    <button type="button" className="button-secondary" onClick={()=>setShown(other)} lang={other} data-reception-phone-lang><Languages aria-hidden="true"/><span>{other==="fr"?"Français":"English"}</span></button></div>
   <section className="cx-card rc-phone-card">{phone?<PhoneFrame key={phone} src={phone} title={t.phoneFrame}/>:<Empty icon={Smartphone} title={t.noPhone}/>}</section>
  </div>
 </>;
}
/** The patient's page in the phone, as tall as what it shows (the drawn phone hugs its form); its first height is the drawing's until it is read. */
function PhoneFrame({src,title}:{src:string;title:string}){
 const [height,setHeight]=useState<number|null>(null),watch=useRef<ResizeObserver|null>(null);
 useEffect(()=>()=>watch.current?.disconnect(),[]);
 const fit=(frame:HTMLIFrameElement)=>{
  watch.current?.disconnect();
  const body=frame.contentDocument?.body;
  if(!body||typeof ResizeObserver==="undefined")return;
  // The content's own bottom edge, not the document height, which is never less than the frame itself.
  const read=()=>{const at=Math.max(0,...[...body.querySelectorAll("form,section,p,button,[role=status]")].map(e=>e.getBoundingClientRect().bottom+(frame.contentWindow?.scrollY??0)));if(at>0)setHeight(Math.ceil(at)+16);};
  watch.current=new ResizeObserver(read);watch.current.observe(body);for(const e of body.children)watch.current.observe(e);read();
 };
 return <iframe className="rc-phone-frame" src={src} title={title} onLoad={e=>fit(e.currentTarget)} style={height?{height}:undefined}/>;
}
/** Waiting room screen as drawn (screen()): numbers and doors only, from today's arrivals: called now, next in line, already seen; with the drawn
 *  Play announcement (spoken by the browser, in the voice chosen) and Voice buttons. Each open point's own full-screen display (/queue-display,
 *  for the waiting room television) stays reachable from the links under it. */
function RoomScreen({day,points,lang,why}:{day:DayState;points:PointsState;lang:Lang;why:string}){
 const t=TEXT[lang];
 const [voice,setVoice]=useState<Lang>("en");   // the drawn voice starts in English
 const floorWord=useFloorWord(lang);
 // What was announced, also written on the screen for a few seconds (drawn toast), so it works in a browser that cannot speak.
 const said=useSavedNotice(),setSaid=said.say;
 const list=day.kind==="ready"?day.day.arrivals:[];
 const stage=(a:Arrival)=>receptionStage(a);
 const order=(l:Arrival[])=>[...l].sort((a,b)=>a.queueNumber-b.queueNumber);
 const called=order(list.filter(a=>stage(a)==="CALLED")),next=order(list.filter(a=>WAITING_STAGES.has(stage(a))));   // everyone Today's queue shows as Waiting
 const byId=new Map(points.kind==="ready"?points.points.map(p=>[p.pointId,p] as [string,Point]):[]);
 // "Earlier" comes from the same read as the public waiting-room screen (/queue-display): the display endpoint of each open point,
 // whose `earlier` list the server already caps at m03.queueDisplay.earlierCount. Both screens therefore show the same numbers.
 const earlier=useEarlierNumbers(points);
 const [doors,setDoors]=useState<Record<string,string>>({});
 const speakable=typeof window!=="undefined"&&"speechSynthesis" in window;
 /** Announces the first number being called, as drawn: spoken when the browser can, and always written on the screen. */
 function play(){
  const a=called[0];
  if(!a){setSaid(t.nobodyCalled);return;}
  // The door is worded in the voice's language, whatever the screen shows; a point without a door is announced by its name.
  const v=TEXT[voice],door=doors[a.arrivalId],to=door?v.sayDoor+door:(voice==="fr"?a.pointNameFr:a.pointNameEn)||"";
  const words=v.say.replace("{n}",screenNo(a.queueNumber)).replace("{d}",to);
  setSaid(words);
  if(!speakable)return;
  window.speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(words);u.lang=voice==="fr"?"fr-FR":"en-GB";window.speechSynthesis.speak(u);
 }
 return <>
  <Head icon={Tv} title={t.screen} sub={t.screenSub} acts={<>
   <button type="button" className="button-secondary" disabled={day.kind!=="ready"} title={day.kind!=="ready"?why:undefined} onClick={play} data-reception-announce><Volume2 aria-hidden="true"/><span>{t.play}</span></button>
   <button type="button" className="button-secondary" onClick={()=>setVoice(voice==="en"?"fr":"en")} data-reception-voice><Languages aria-hidden="true"/><span>{t.voices[voice]}</span></button></>}/>
  <SavedNotice notice={said} className="toast" data={{"data-reception-said":""}} lang={said.text===t.nobodyCalled?undefined:voice}/>
  {day.kind!=="ready"?<section className="cx-card"><Problem text={why} t={t}/></section>
   :<section className="rc-screen" aria-label={t.screen} aria-live="polite" data-reception-screen>
    <div className="rc-screen-head">{t.nowCalling}</div>
    {called.length?called.map(a=><CalledLine key={a.arrivalId} arrival={a} point={byId.get(a.pointId)} t={t} floorWord={floorWord} onDoor={d=>setDoors(x=>x[a.arrivalId]===d?x:{...x,[a.arrivalId]:d})}/>):<p>—</p>}
    <div className="rc-screen-next">{t.nextUp}: {next.map(a=>screenNo(a.queueNumber)).join("  ·  ")||"—"}</div>
    <div className="rc-screen-earlier">{t.earlier}: {earlier.map(screenNo).join(" · ")||"—"}</div>
   </section>}
 </>;
}
/** The numbers already called today at the open points, from GET /api/clinical/triage/queue-calls/display/{pointId} (the public screen's read).
 * Each point's list is capped by the server (m03.queueDisplay.earlierCount); the lists are joined in point order without repeats.
 * A point whose display cannot be read adds nothing; the line then shows a dash like an empty list. Refreshed every 15 s like the page. */
function useEarlierNumbers(points:PointsState):number[]{
 const ids=points.kind==="ready"?points.points.filter(p=>p.active).map(p=>p.pointId).join(","):"";
 const [numbers,setNumbers]=useState<number[]>([]);
 const read=useCallback(async()=>{
  if(!ids){setNumbers([]);return;}
  const lists=await Promise.all(ids.split(",").map(async id=>{
   try{
    const r=await fetch("/api/clinical/triage/queue-calls/display/"+encodeURIComponent(id),{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
    const b=r.ok?await r.json() as {earlier?:unknown}:null;
    return Array.isArray(b?.earlier)?(b.earlier as unknown[]).filter((n):n is number=>typeof n==="number"):[];
   }catch{return [];}
  }));
  setNumbers([...new Set(lists.flat())]);
 },[ids]);
 useEffect(()=>{void read();},[read]);
 useAutoRefresh(()=>void read(),!!ids,15000);
 return numbers;
}
/** One called number. onDoor hands up the bare door ("3"), so the announcement can word it in the voice's language. */
function CalledLine({arrival:a,point,t,floorWord,onDoor}:{arrival:Arrival;point?:Point;t:T;floorWord:(code:string)=>string;onDoor:(door:string)=>void}){
 const place=usePointPlace(a.pointId,point?.revision??0);
 const door=place?.door||null;
 useEffect(()=>{if(door)onDoor(door);},[door,onDoor]);
 const where=[place?.block?t.block+" "+place.block:null,place?.floor?floorWord(place.floor):null].filter(Boolean).join(" · ");
 return <><div className="rc-screen-call"><span data-screen-called-number>{screenNo(a.queueNumber)}</span>{door&&<> → {t.door} {door}</>}</div>{where&&<div className="rc-screen-where">{where}</div>}</>;
}
