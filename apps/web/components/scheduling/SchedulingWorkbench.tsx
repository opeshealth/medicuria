"use client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {ArrowLeft,ArrowRight,Ban,Boxes,CalendarCheck,CalendarClock,CalendarDays,CalendarPlus,CalendarSearch,CheckCheck,ChevronRight,ChevronsDown,CircleCheck,Clock,FileText,Hourglass,Link2,Lock,LockOpen,PackagePlus,RefreshCw,Repeat,ShieldCheck,TimerOff,UserCheck,UserX} from "lucide-react";
import {api,uuid,code,type Row} from "../../lib/scheduling/client";
import {IdentityProofIssue} from "../registry/IdentityProofIssue";
import styles from "../../app/workforce/scheduling/scheduling.module.css";
import act from "../shared-pickers/actions.module.css";

export type Screen="M02-S01"|"M02-S02"|"M02-S03"|"M02-S04"|"M02-S05";
type Locale="en"|"fr";
const SCREEN_ICONS={"M02-S01":CalendarDays,"M02-S02":CalendarPlus,"M02-S03":FileText,"M02-S04":Hourglass,"M02-S05":Boxes};
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M02-S01",en:"Appointment calendar",fr:"Calendrier des rendez-vous"},
 {id:"M02-S02",en:"Appointment booking",fr:"Réservation d'un rendez-vous"},
 {id:"M02-S03",en:"Appointment details",fr:"Détails du rendez-vous"},
 {id:"M02-S04",en:"Waitlist and rescheduling",fr:"Liste d'attente et reprogrammation"},
 {id:"M02-S05",en:"Resource availability",fr:"Disponibilité des ressources"}
];
/* Plain names for the record fields listed under "details". Display only; the keys themselves are never sent anywhere. */
const FIELD_NAMES:Record<string,[string,string]>={
 id:["Record ID","ID de l'enregistrement"],status:["Status","Statut"],version:["Version","Version"],
 created_at:["Created","Créé le"],starts_at:["Starts","Début"],ends_at:["Ends","Fin"],
 patient_ref:["Patient reference","Référence du patient"],resource_id:["Resource ID","ID de la ressource"],
 resource_code:["Resource code","Code de ressource"],resource_type:["Resource type","Type de ressource"],
 slot_id:["Slot ID","ID du créneau"],proof_id:["Identity proof ID","ID de la preuve d'identité"],
 offered_slot_id:["Offered slot ID","ID du créneau proposé"],appointment_id:["Appointment ID","ID du rendez-vous"],
 recurrence_rule_id:["Repeat rule ID","ID de la règle de répétition"],roster_required:["Roster required","Planning requis"],
 required_qualification:["Required qualification","Qualification requise"],priority:["Priority","Priorité"],
 preferred_from:["Preferred from","Souhaité à partir du"],preferred_until:["Preferred until","Souhaité jusqu'au"],
 offer_expires_at:["Offer expires","Expiration de l'offre"],block_reason:["Block reason","Motif du blocage"]
};
const fieldName=(key:string,lang:Locale)=>Object.hasOwn(FIELD_NAMES,key)?FIELD_NAMES[key][lang==="fr"?1:0]:key.replaceAll("_"," ");
const dict={
 en:{language:"Language",reload:"Refresh",subject:"Verified patient",proof:"Independent patient proof ID",
  resource:"Resource ID",resourceCode:"Resource code",resourceType:"Resource type",slot:"Available slot ID",
  start:"Start time",end:"End time",book:"Book appointment",publish:"Publish availability",
  addResource:"Register resource",createWait:"Add to waitlist",offer:"Offer replacement slot",
  accept:"Accept slot offer",move:"Reschedule selected appointment",
  actions:"Lifecycle actions",confirm:"Confirm",arrive:"Mark arrived",fulfil:"Fulfil",cancel:"Cancel",
  noShow:"No-show",selected:"Selected record",select:"Select",status:"Status",date:"Scheduled/created",
  records:"Live hospital-scoped records",empty:"No authorized records found.",invalid:"Check IDs, dates and resource codes.",
  error:"Request denied: ",done:"Action accepted by the service.",busy:"Saving",session:"Hospital sign-in required.",
  forbidden:"Your assigned role cannot access these records.",unavailable:"Scheduling service unavailable.",
  warning:"Appointments require separately issued patient-identity evidence. No patient identity or consent is created by scheduling.",
  details:"Record details",offline:"Offline: commands unavailable.",resources:"Published resources and slots",
  work:"Select a row to inspect permitted actions",guidance:"No mock appointment data are displayed.",
  notCertified:"Institutional patient identity and scheduling release approval are outstanding.",
  loadMore:"Load more records",extraSlots:"Additional slot IDs to co-book (room, ward, equipment; comma separated, optional)",
  facilityZone:"Facility time zone",facilityZoneHelp:"Times are stored in UTC and shown in the facility time zone.",
  zoneNotSet:"Not configured: set the facility time zone before using recurrence rules.",setZone:"Save time zone",
  zoneInput:"IANA time zone (for example America/Toronto)",
  alternatives:"This slot is no longer available. Open slots for the same resource in the next 7 days.",noAlternatives:"This slot is no longer available and the resource has no open slots in the next 7 days.",altUnknown:"This slot is no longer available. Select a slot from a resource to see alternatives.",useSlot:"Use this slot",availability:"Open slots for a resource",checkAvailability:"Show open slots",noSlots:"No open slots in this window.",
  windowFrom:"Window start",windowTo:"Window end (at most 31 days)",bookSlot:"Use this slot for booking",
  recurrence:"Recurring availability",ruleStart:"Local start time (HH:MM)",ruleDuration:"Slot length in minutes",
  ruleDays:"Weekdays (1 = Monday to 7 = Sunday, comma separated)",ruleFrom:"First date",ruleUntil:"Last date (within 92 days)",
  expand:"Create recurring slots",created:"slots created",skipped:"skipped (past or overlapping)",
  rosterRequired:"Requires roster coverage",qualification:"Required qualification code (optional)",yes:"Yes",no:"No",
  links:"Encounter and referral links",noLinks:"No links recorded yet.",encounterRef:"Encounter ID (after arrival)",
  referralRef:"Referral ID",saveLinks:"Save links (set once)",encounter:"Encounter",referral:"Referral",linkedAt:"Linked at",
  roster:"Roster coverage is supplied by the workforce feed; this screen never creates shifts.",
  priority:"Priority (1 = served first, 9 = last)",prefFrom:"Preferred from (optional)",prefUntil:"Preferred until (optional)",
  offerExpiry:"Offer expires at (optional, within 30 days)",expire:"Return expired offer to queue",
  expiresAt:"Offer expires",preferredWindow:"Preferred window",blockSlot:"Block slot",unblockSlot:"Reopen slot",
  blockReason:"Block reason code (UPPER_SNAKE_CASE, for example MAINTENANCE)",closureReason:"Cancellation or no-show reason code (optional, UPPER_SNAKE_CASE)",blockedWith:"Blocked with reason",
  historyTitle:"Appointment history",historyEmpty:"No audit events recorded.",historyAction:"Action",historyVersion:"Version",
  historyTime:"Time",historyActor:"Staff identifier",
  governance:"Overrides and reminders are disabled until clinical governance and the notification service are connected.",
  conflict:"This record was changed by someone else. The list has been refreshed; review the record and try again.",
  unknown:"Outcome unknown: the service did not confirm this action. Refresh and check the record before trying again.",
  expired:"Your session has expired. Sign in again; unsaved entries on this screen are not sent.",
  leave:"You have unsaved entries on this screen. Leave without saving?",
  openDetail:"Open appointment detail",nextRecord:"Next record",backCalendar:"Back to appointment calendar",
  findSlots:"Find open slots for this resource",carried:"Carried over from the previous screen",
  workflow:"Scheduling workflow"},
 fr:{language:"Langue",reload:"Actualiser",subject:"Patient vérifié",proof:"Identifiant de preuve d'identité indépendante",
  resource:"Identifiant de la ressource",resourceCode:"Code de ressource",resourceType:"Type de ressource",slot:"Identifiant du créneau disponible",
  start:"Début du créneau",end:"Fin du créneau",book:"Réserver le rendez-vous",publish:"Publier la disponibilité",
  addResource:"Ajouter une ressource",createWait:"Ajouter à la liste d'attente",offer:"Proposer un autre créneau",
  accept:"Accepter le créneau proposé",move:"Reprogrammer le rendez-vous sélectionné",
  actions:"Actions de cycle",confirm:"Confirmer",arrive:"Marquer arrivé",fulfil:"Clore la consultation",cancel:"Annuler",
  noShow:"Absence",selected:"Élément sélectionné",select:"Sélectionner",status:"État",date:"Planifié/créé",
  records:"Enregistrements autorisés de l'hôpital",empty:"Aucun enregistrement autorisé.",invalid:"Vérifiez les identifiants, dates et codes.",
  error:"Requête refusée : ",done:"Action acceptée par le service.",busy:"Enregistrement",session:"Connexion hospitalière nécessaire.",
  forbidden:"Votre rôle ne permet pas l'accès à ces données.",unavailable:"Service de planification indisponible.",
  warning:"Les rendez-vous exigent une preuve d'identité patient délivrée séparément. Ce module ne crée ni identité ni consentement.",
  details:"Détails",offline:"Hors connexion : modifications indisponibles.",resources:"Ressources et créneaux publiés",
  work:"Choisissez une ligne pour consulter les actions autorisées",guidance:"Aucune donnée fictive n'est affichée.",
  notCertified:"L'identité patient institutionnelle et l'acceptation opérationnelle restent en attente.",
  loadMore:"Charger plus d'enregistrements",extraSlots:"Identifiant de créneaux supplémentaires à co-réserver (salle, unité, équipement ; séparés par des virgules, facultatif)",
  facilityZone:"Fuseau horaire de l'établissement",facilityZoneHelp:"Les heures sont stockées en UTC et affichées dans le fuseau de l'établissement.",
  zoneNotSet:"Non configuré : définissez le fuseau horaire avant d'utiliser les règles de récurrence.",setZone:"Enregistrer le fuseau horaire",
  zoneInput:"Fuseau horaire IANA (par exemple America/Toronto)",
  alternatives:"Ce créneau n'est plus disponible. Créneaux ouverts de la même ressource dans les 7 prochains jours :",noAlternatives:"Ce créneau n'est plus disponible et la ressource n'a aucun créneau ouvert dans les 7 prochains jours.",altUnknown:"Ce créneau n'est plus disponible. Sélectionnez un créneau d'une ressource pour voir les alternatives.",useSlot:"Utiliser ce créneau",availability:"Créneaux ouverts d'une ressource",checkAvailability:"Afficher les créneaux ouverts",noSlots:"Aucun créneau ouvert dans cette période.",
  windowFrom:"Début de la période",windowTo:"Fin de la période (31 jours au plus)",bookSlot:"Utiliser ce créneau pour la réservation",
  recurrence:"Disponibilité récurrente",ruleStart:"Heure locale de début (HH:MM)",ruleDuration:"Durée du créneau en minutes",
  ruleDays:"Jours (1 = lundi à 7 = dimanche, séparés par des virgules)",ruleFrom:"Première date",ruleUntil:"Dernière date (92 jours au plus)",
  expand:"Créer les créneaux récurrents",created:"créneaux créés",skipped:"ignorés (passés ou en chevauchement)",
  rosterRequired:"Exige une couverture de garde",qualification:"Code de qualification exigé (facultatif)",yes:"Oui",no:"Non",
  links:"Liens vers la consultation et l'orientation",noLinks:"Aucun lien enregistré.",encounterRef:"Identifiant de la consultation (après l'arrivée)",
  referralRef:"Identifiant de l'orientation",saveLinks:"Enregistrer les liens (une seule fois)",encounter:"Consultation",referral:"Orientation",linkedAt:"Lié le",
  roster:"La couverture de garde provient du flux des ressources humaines ; cet écran ne crée jamais de quarts.",
  priority:"Priorité (1 = servi en premier, 9 = en dernier)",prefFrom:"Souhaité à partir de (facultatif)",prefUntil:"Souhaité jusqu'à (facultatif)",
  offerExpiry:"Expiration de l'offre (facultatif, 30 jours au plus)",expire:"Remettre l'offre expirée dans la file",
  expiresAt:"Expiration de l'offre",preferredWindow:"Plage souhaitée",blockSlot:"Bloquer le créneau",unblockSlot:"Rouvrir le créneau",
  blockReason:"Code du motif de blocage (MAJUSCULES_SOULIGNÉES, par exemple MAINTENANCE)",closureReason:"Code du motif d’annulation ou d’absence (facultatif, MAJUSCULES_SOULIGNÉES)",blockedWith:"Bloqué pour le motif",
  historyTitle:"Historique du rendez-vous",historyEmpty:"Aucun événement d'audit enregistré.",historyAction:"Action",historyVersion:"Version",
  historyTime:"Heure",historyActor:"Identifiant du personnel",
  governance:"Les dérogations et les rappels restent désactivés tant que la gouvernance clinique et le service de notification ne sont pas connectés.",
  conflict:"Cet enregistrement a été modifié par quelqu'un d'autre. La liste a été actualisée ; vérifiez l'enregistrement et réessayez.",
  unknown:"Résultat inconnu : le service n'a pas confirmé cette action. Actualisez et vérifiez l'enregistrement avant de réessayer.",
  expired:"Votre session a expiré. Reconnectez-vous ; les saisies non enregistrées de cet écran ne sont pas envoyées.",
  leave:"Des saisies de cet écran ne sont pas enregistrées. Quitter sans enregistrer ?",
  openDetail:"Ouvrir le détail du rendez-vous",nextRecord:"Enregistrement suivant",backCalendar:"Retour au calendrier des rendez-vous",
  findSlots:"Chercher les créneaux ouverts de cette ressource",carried:"Repris de l'écran précédent",
  workflow:"Parcours de planification"}
} as const;
type Form={patientRef:string;proofId:string;resourceId:string;slotId:string;resourceCode:string;
 resourceType:string;startsAt:string;endsAt:string;offeredSlotId:string;extraSlots:string;rosterRequired:string;
 qualification:string;encounterRef:string;referralRef:string;availFrom:string;availTo:string;timeZone:string;
 ruleStart:string;ruleDuration:string;ruleDays:string;ruleFrom:string;ruleUntil:string;
 priority:string;prefFrom:string;prefUntil:string;offerExpiry:string;blockReason:string;closureReason:string};
const initial:Form={patientRef:"",proofId:"",resourceId:"",slotId:"",
 resourceCode:"",resourceType:"ROOM",startsAt:"",endsAt:"",offeredSlotId:"",extraSlots:"",rosterRequired:"no",
 qualification:"",encounterRef:"",referralRef:"",availFrom:"",availTo:"",timeZone:"",
 ruleStart:"09:00",ruleDuration:"30",ruleDays:"1,2,3,4,5",ruleFrom:"",ruleUntil:"",
 priority:"5",prefFrom:"",prefUntil:"",offerExpiry:"",blockReason:"",closureReason:""};
type Page={items:Row[];nextCursor?:string};
type Facility={configured:boolean;timeZone?:string;version?:number};
type Open={resourceId:string;resourceCode:string;slots:{slotId:string;startsAt:string;endsAt:string}[]};
type LinkView={encounterRef:string|null;referralRef:string|null;linkedAt:string};
type HistoryEvent={action:string;version:number;created_at:string;actor_id?:string};
type Reply={id?:string;status?:string;version?:number;linked?:boolean;slotsCreated?:number;slotsSkipped?:number};
function Field({label,value,onChange,type="text"}:{label:string;value:string;
 onChange:(v:string)=>void;type?:string}){
 return <label className={styles.field}>{label}
 <input type={type} value={value} onChange={e=>onChange(e.target.value)}
  autoComplete="off" spellCheck={false}/></label>;
}
function PatientProofPicker({id,lang,purpose,proofId,patientRef,onChange}:{id:string;lang:Locale;purpose:"BOOK"|"WAITLIST";
 proofId:string;patientRef:string;onChange:(proof:string,patient:string)=>void}){
 const generation=useRef(0);
 const [status,setStatus]=useState<"idle"|"checking"|"denied"|"unavailable">("idle");
 useEffect(()=>()=>{generation.current++;},[]);
 const t=dict[lang];
 const verify=async()=>{
  const request=++generation.current;
  setStatus("checking");
  const result=await api<{patientRef:string}>("POST","patient-selection",{body:{proofId,purpose}});
  if(request!==generation.current)return;
  if(result.ok&&uuid.test(result.data?.patientRef)){
   onChange(proofId,result.data.patientRef);setStatus("idle");
  }else{
   onChange(proofId,"");
   setStatus(!result.ok&&(result.status===0||result.status>=500)?"unavailable":"denied");
  }
 };
 return <div className={styles.field}>
  <IdentityProofIssue id={id+"-proof"} lang={lang} purpose={purpose} onProof={(proof,patient)=>{generation.current++;onChange(proof,patient);setStatus("idle");}}/>
  <details><summary>{lang==="fr"?"J'ai déjà une preuve":"I already have a proof"}</summary>
  <Field label={t.proof} value={proofId} onChange={value=>{generation.current++;onChange(value,"");setStatus("idle");}}/>
  <button type="button" disabled={!uuid.test(proofId)||status==="checking"} onClick={()=>void verify()}>
   <ShieldCheck aria-hidden="true"/>{lang==="fr"?"Vérifier le patient":"Verify patient"}
  </button></details>
  <output id={id} aria-live="polite">{patientRef?t.subject+" · "+patientRef:
   status==="checking"?(lang==="fr"?"Vérification en cours…":"Verifying…"):
   status==="denied"?(lang==="fr"?"Cette preuve ne permet pas de sélectionner le patient pour cette action.":"This proof could not be used to select a patient for this action."):
   status==="unavailable"?(lang==="fr"?"Le service de vérification est indisponible.":"Verification is unavailable."):""}</output>
 </div>;
}
const ids=(text:string)=>text.split(",").map(x=>x.trim()).filter(Boolean);
// Cross-screen context travels in this tab's sessionStorage, never in the URL, and holds record UUIDs only (no patient reference).
const HANDOFF="synq.m02.handoff";
type Handoff={slotId?:string;resourceId?:string;appointmentId?:string};
export function readHandoff():Handoff{
 try{
  const raw=JSON.parse(sessionStorage.getItem(HANDOFF)||"{}") as Record<string,unknown>;
  const out:Handoff={};
  for(const k of ["slotId","resourceId","appointmentId"] as const){const v=raw?.[k];if(typeof v==="string"&&uuid.test(v))out[k]=v;}
  return out;
 }catch{return {};}
}
export function writeHandoff(h:Handoff){try{sessionStorage.setItem(HANDOFF,JSON.stringify(h));}catch{/* storage unavailable: context is re-entered by hand */}}
export function SchedulingWorkbench({screen}:{screen:Screen}){
 const [lang,setLang]=useShellLanguage(),t=dict[lang];
 const [form,setForm]=useState<Form>(initial);
 const [rows,setRows]=useState<Row[]>([]);
 const [cursor,setCursor]=useState<string|undefined>();
 const [appointments,setAppointments]=useState<Row[]>([]);
 const [selected,setSelected]=useState<Row|null>(null);
 const [busy,setBusy]=useState(false);
 const [facility,setFacility]=useState<Facility>({configured:false});
 const [open,setOpen]=useState<Open|null>(null);
 const [alternatives,setAlternatives]=useState<Open|null>(null),[altNote,setAltNote]=useState("");
 const [links,setLinks]=useState<LinkView|null>(null);
 const [state,setState]=useState<"loading"|"ready"|"forbidden"|"signin"|"error">("loading");
 const [history,setHistory]=useState<HistoryEvent[]|null>(null);
 const [historyFailure,setHistoryFailure]=useState<ReadFailure|null>(null),[linksRead,setLinksRead]=useState<ReadFailure|"ready"|null>(null);
 const [message,setMessage]=useState("");
 const [online,setOnline]=useState(true);
 const [dirty,setDirty]=useState(false);
 const [carried,setCarried]=useState(false);
 const [booked,setBooked]=useState<string|null>(null);
 const wanted=useRef<string|undefined>(undefined);
 const locked=busy||!online;
 const current=screens.find(s=>s.id===screen)!;
 const table=screen==="M02-S01"?"slots":screen==="M02-S02"?"slots":
  screen==="M02-S03"?"appointments":screen==="M02-S04"?"waitlist":"resources";
 const change=(key:keyof Form)=>(v:string)=>{setDirty(true);setForm(f=>({...f,[key]:v}));};
 const selectPatient=(proofId:string,patientRef:string)=>{setDirty(true);setForm(f=>({...f,proofId,patientRef}));};
 const pick=(key:keyof Form,v:string)=>setForm(f=>({...f,[key]:v}));
 useEffect(()=>{
  const h=readHandoff();
  wanted.current=h.appointmentId;
  if(h.slotId||h.resourceId){
   setForm(f=>({...f,...(h.slotId?{slotId:h.slotId,offeredSlotId:h.slotId}:{}),...(h.resourceId?{resourceId:h.resourceId}:{})}));
   setCarried(true);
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
 const guard=(e:{preventDefault:()=>void})=>{if(dirty&&!window.confirm(t.leave))e.preventDefault();};
 const zone=facility.configured?facility.timeZone:undefined;
 const when=(iso:string)=>{
  try{return new Date(iso).toLocaleString(lang,zone?{timeZone:zone}:undefined);}
  catch{return new Date(iso).toLocaleString(lang);}
 };
 const refresh=useCallback(async()=>{
  const reply=await api<Page>("GET",table+"/page",{query:{limit:50}});
  if(reply.ok){
   setRows(reply.data.items);setCursor(reply.data.nextCursor);setState("ready");
   setSelected(previous=>reply.data.items.find(x=>x.id===(previous?.id||wanted.current))||null);
   if(screen==="M02-S04"){
    const a=await api<Row[]>("GET","appointments",{query:{limit:50}});
    if(a.ok)setAppointments(a.data);
   }
   const f=await api<Facility>("GET","facility/settings");
   if(f.ok)setFacility(f.data);
  }else{
   setRows([]);setCursor(undefined);setSelected(null);setMessage(serverMessage(reply.error,lang));
   setState(reply.status===401?"signin":reply.status===403?"forbidden":"error");
  }
 },[table,screen]);
 useEffect(()=>{void refresh();},[refresh]);
 const loadMore=async()=>{
  if(busy||!cursor)return;
  setBusy(true);
  try{
   const reply=await api<Page>("GET",table+"/page",{query:{limit:50,after:cursor}});
   if(reply.ok){setRows(r=>[...r,...reply.data.items]);setCursor(reply.data.nextCursor);}
   else setMessage(t.error+serverMessage(reply.error,lang));
  }finally{setBusy(false);}
 };
 const loadLinks=useCallback(async(id:string)=>{
  setLinksRead(null);
  const reply=await api<LinkView>("GET","appointments/"+id+"/links");
  setLinks(reply.ok?reply.data:null);
  // The service answers 404 for an appointment that has no links yet.
  setLinksRead(reply.ok||reply.status===404?"ready":{status:reply.status,code:reply.error});
 },[]);
 useEffect(()=>{
  if(screen==="M02-S03"&&selected)void loadLinks(selected.id);else setLinks(null);
 },[screen,selected,loadLinks]);
 const loadHistory=useCallback(async(id:string)=>{
  const reply=await api<{events:HistoryEvent[]}>("GET","appointments/"+id+"/history",{query:{limit:50}});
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
  if(!reply.ok){setAltNote(t.error+serverMessage(reply.error,lang));return;}
  if(reply.data.slots.length)setAlternatives(reply.data);else setAltNote(t.noAlternatives);
 };
 const run=async(route:string,body:object,after?:()=>Promise<void>)=>{
  if(busy)return;
  if(!online){setMessage(t.offline);return;}
  setBusy(true);setMessage("");
  try{
   const result=await api<Reply>("POST",route,{body});
   if(!result.ok){
    if(result.error==="offline"){setOnline(false);setMessage(t.offline);return;}
    if(result.status===401){setState("signin");setMessage(t.expired);return;}
    if(result.error==="booking_conflict"&&route==="appointments"){setMessage(lang==="fr"?"Cette réservation est en conflit avec une réservation existante. Choisissez un autre créneau.":"This booking conflicts with an existing booking. Choose another time.");await loadAlternatives();return;}
    if(result.status===409){
     if(result.error==="evidence_unavailable")setForm(f=>({...f,patientRef:""}));
     await refresh();setMessage(t.conflict);return;
    }
    if(result.status===0||result.status===503){await refresh();setMessage(t.unknown);return;}
    setMessage(t.error+serverMessage(result.error,lang));return;
   }
   setDirty(false);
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
  if(!uuid.test(form.patientRef)||!uuid.test(form.proofId)||!uuid.test(form.slotId)||
   extra.length>4||!extra.every(x=>uuid.test(x))){
   setMessage(t.invalid);return;
  }
  void run("appointments",{patientRef:form.patientRef,proofId:form.proofId,slotId:form.slotId,
   ...(extra.length?{additionalSlotIds:extra}:{})});
 };
 const waitlist=()=>{
  if(!uuid.test(form.patientRef)||!uuid.test(form.proofId)||!uuid.test(form.resourceId)){
   setMessage(t.invalid);return;
  }
  const priority=Number(form.priority);
  const from=form.prefFrom?Date.parse(form.prefFrom):undefined,until=form.prefUntil?Date.parse(form.prefUntil):undefined;
  if(!Number.isInteger(priority)||priority<1||priority>9||(from!==undefined&&!Number.isFinite(from))||
   (until!==undefined&&!Number.isFinite(until))||(from!==undefined&&until!==undefined&&until<=from)){
   setMessage(t.invalid);return;
  }
  void run("waitlist",{patientRef:form.patientRef,proofId:form.proofId,resourceId:form.resourceId,priority,
   ...(from!==undefined?{preferredFrom:new Date(from).toISOString()}:{}),
   ...(until!==undefined?{preferredUntil:new Date(until).toISOString()}:{})});
 };
 const addResource=()=>{
  if(!code.test(form.resourceCode)||!["CLINIC","ROOM","PROVIDER","EQUIPMENT","IMAGING"].includes(form.resourceType)||
   (form.qualification&&!code.test(form.qualification))){
   setMessage(t.invalid);return;
  }
  void run("resources",{resourceCode:form.resourceCode,resourceType:form.resourceType,
   ...(form.rosterRequired==="yes"?{rosterRequired:true}:{}),
   ...(form.qualification?{requiredQualification:form.qualification}:{})});
 };
 const publishSlot=()=>{
  if(!uuid.test(form.resourceId)||!form.startsAt||!form.endsAt||
   !Number.isFinite(Date.parse(form.startsAt))||!Number.isFinite(Date.parse(form.endsAt))||
   Date.parse(form.endsAt)<=Date.parse(form.startsAt)){setMessage(t.invalid);return;}
  void run("slots",{resourceId:form.resourceId,startsAt:new Date(form.startsAt).toISOString(),
   endsAt:new Date(form.endsAt).toISOString()});
 };
 const saveZone=()=>{
  if(!/^[A-Za-z][A-Za-z0-9_+/-]{1,63}$/.test(form.timeZone)){setMessage(t.invalid);return;}
  void run("facility/settings",{timeZone:form.timeZone,
   ...(facility.configured?{expectedVersion:facility.version}:{})});
 };
 const expand=()=>{
  const days=ids(form.ruleDays).map(Number);
  const minutes=Number(form.ruleDuration);
  if(!uuid.test(form.resourceId)||!/^[0-2]\d:[0-5]\d$/.test(form.ruleStart)||!Number.isInteger(minutes)||
   minutes<5||minutes>1440||!days.length||!days.every(d=>Number.isInteger(d)&&d>=1&&d<=7)||
   new Set(days).size!==days.length||!form.ruleFrom||!form.ruleUntil||form.ruleUntil<form.ruleFrom){
   setMessage(t.invalid);return;
  }
  void run("recurrence-rules",{resourceId:form.resourceId,localStart:form.ruleStart,durationMinutes:minutes,
   daysOfWeek:days,validFrom:form.ruleFrom,validUntil:form.ruleUntil});
 };
 const showOpen=async()=>{
  if(busy)return;
  const from=form.availFrom?new Date(form.availFrom):new Date();
  const to=form.availTo?new Date(form.availTo):new Date(from.getTime()+7*86400000);
  if(!uuid.test(form.resourceId)||!Number.isFinite(from.getTime())||!Number.isFinite(to.getTime())||
   to<=from||to.getTime()-from.getTime()>31*86400000){setMessage(t.invalid);return;}
  setBusy(true);setMessage("");
  try{
   const reply=await api<Open>("GET","resources/"+form.resourceId+"/availability",
    {query:{from:from.toISOString(),to:to.toISOString(),limit:50}});
   if(reply.ok)setOpen(reply.data);else{setOpen(null);setMessage(t.error+serverMessage(reply.error,lang));}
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
   const ms=Date.parse(form.offerExpiry);
   if(!Number.isFinite(ms)||ms<=Date.now()||ms>Date.now()+30*86400000){setMessage(t.invalid);return;}
   expiresAt=new Date(ms).toISOString();
  }
  const closing=name==="cancel"||name==="no-show";
  if(closing&&form.closureReason&&!code.test(form.closureReason)){setMessage(t.invalid);return;}
  void run(base,slot?{expectedVersion:selected.version,slotId:form.offeredSlotId,
   ...(expiresAt?{expiresAt}:{})}:
   {expectedVersion:selected.version,...(closing&&form.closureReason?{reasonCode:form.closureReason}:{})});
 };
 const blockAction=(name:"block"|"unblock")=>{
  if(!selected){setMessage(t.invalid);return;}
  if(name==="block"&&!code.test(form.blockReason)){setMessage(t.invalid);return;}
  void run("slots/"+selected.id+"/"+name,name==="block"?
   {expectedVersion:selected.version,reasonCode:form.blockReason}:{expectedVersion:selected.version});
 };
 const move=(id:string,version:number)=>{
  if(!uuid.test(form.offeredSlotId)){setMessage(t.invalid);return;}
  void run("appointments/"+id+"/reschedule",{expectedVersion:version,slotId:form.offeredSlotId});
 };
 return <main className={styles.root+" "+styles.iconed} lang={lang} data-screen-id={screen}>
  <div className={styles.head}><div>
   <h1>{current[lang]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang}
    onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning}>{t.warning}</p>
  <nav className={styles.nav} aria-label={t.workflow}>{screens.map(x=>
   <Link key={x.id} data-screen-id={x.id} href={screenPath(x.id)} aria-current={screen===x.id?"page":undefined} onClick={guard}>
    {(()=>{const NavIcon=SCREEN_ICONS[x.id];return <NavIcon aria-hidden="true"/>;})()}{x[lang]}</Link>)}</nav>
  <div className={styles.head}><h2>{t.records}</h2>
   <button className={act.secondary} type="button" disabled={locked} onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.reload}</button></div>
  {state==="loading"&&<p role="status">Loading / Chargement</p>}
  {!online&&<p role="alert" className={styles.warning}>{t.offline}</p>}
  {state==="signin"&&<div role="alert">{message===t.expired&&<p>{t.expired}</p>}<RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<p role="alert">{t.unavailable} ({message})</p>}
  {state==="ready"&&<div className={styles.panel}>
   <p className={styles.muted}>{t.work}</p>
   <p className={styles.muted}>{t.facilityZone}: {zone||t.zoneNotSet}. {zone&&t.facilityZoneHelp}</p>
   {!rows.length?<p role="status">{t.empty}</p>:
    <div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t.select}</th><th>{t.status}</th><th>{t.date}</th></tr></thead>
     <tbody>{rows.map(row=><tr key={row.id}>
      <td><button type="button" aria-pressed={selected?.id===row.id}
       onClick={()=>{setSelected(row);pick("slotId",row.id);if(row.resource_id)pick("resourceId",row.resource_id);}}>
       <ChevronRight aria-hidden="true"/>{row.id.slice(0,8)}</button></td><td>{stateLabel(row.status,lang)}</td>
      <td>{when(row.starts_at||row.created_at)}</td>
     </tr>)}</tbody></table></div>}
   {cursor&&<div className={styles.actions}><button type="button" disabled={locked}
    onClick={()=>void loadMore()}><ChevronsDown aria-hidden="true"/>{t.loadMore}</button></div>}
   {selected&&<details className={styles.details}><summary>{t.details}: {selected.id}</summary>
    <dl>{Object.entries(selected).map(([k,v])=><div key={k}><dt>{fieldName(k,lang)}</dt>
     <dd>{k==="status"?stateLabel(v,lang):typeof v==="boolean"?(v?(lang==="fr"?"Oui":"Yes"):(lang==="fr"?"Non":"No")):String(v??"—")}</dd></div>)}</dl></details>}
   {screen==="M02-S01"&&selected&&<Link href={screenPath("M02-S02")}
    onClick={e=>{guard(e);if(!e.defaultPrevented)writeHandoff({slotId:selected.id,...(selected.resource_id?{resourceId:selected.resource_id}:{})});}}>
    <CalendarPlus aria-hidden="true"/>{t.book} — {selected.id.slice(0,8)}</Link>}
   {screen==="M02-S01"&&<div>
    <h2>{t.blockSlot}</h2>
    {selected?.block_reason&&<p>{t.blockedWith}: {selected.block_reason}</p>}
    <form onSubmit={e=>{e.preventDefault();blockAction("block");}}>
     <div className={styles.grid}>
      <Field label={t.blockReason} value={form.blockReason} onChange={change("blockReason")}/>
     </div><div className={styles.actions}>
      <button disabled={locked||!selected||selected.status!=="OPEN"} type="submit"><Lock aria-hidden="true"/>{t.blockSlot}</button>
      <button type="button" disabled={locked||!selected||selected.status!=="BLOCKED"}
       onClick={()=>blockAction("unblock")}><LockOpen aria-hidden="true"/>{t.unblockSlot}</button></div></form></div>}
  </div>}
  {state==="ready"&&<div className={styles.panel}>
   {screen==="M02-S02"&&<form onSubmit={e=>{e.preventDefault();booking();}}>
    <h2>{t.book}</h2><div className={styles.grid}>
     <PatientProofPicker id="bk-patient" lang={lang} purpose="BOOK" proofId={form.proofId} patientRef={form.patientRef} onChange={selectPatient}/>
     <Field label={t.slot} value={form.slotId} onChange={change("slotId")}/>
     <Field label={t.extraSlots} value={form.extraSlots} onChange={change("extraSlots")}/>
    </div>{carried&&form.slotId&&<p className={styles.muted}>{t.carried}: {t.slot} {form.slotId.slice(0,8)}</p>}
    <button type="submit" disabled={locked}><CalendarCheck aria-hidden="true"/>{t.book}</button>
    {booked&&<p><Link href={screenPath("M02-S03")}><ArrowRight aria-hidden="true"/>{t.openDetail} — {booked.slice(0,8)}</Link></p>}</form>}
   {screen==="M02-S03"&&selected&&<div>
    <h2>{t.actions}</h2><p>{t.selected}: {selected.id} ({stateLabel(selected.status,lang)})</p>
    {["REQUESTED","CONFIRMED"].includes(selected.status)&&<details key={selected.id}><summary>{lang==="fr"?"La preuve de ce rendez-vous a expiré":"The proof of this appointment has expired"}</summary>
     <p className={styles.muted}>{lang==="fr"?"Contrôlez de nouveau l'identité du même patient, puis marquez l'arrivée.":"Check the same patient's identity again, then mark the arrival."}</p>
     <IdentityProofIssue id="ar-proof" lang={lang} purpose="ARRIVAL" onProof={()=>{}}/></details>}
    <div className={styles.grid}><Field label={t.closureReason} value={form.closureReason} onChange={change("closureReason")}/></div>
    <div className={styles.actions}>
     {selected.status==="REQUESTED"&&<button type="button" disabled={locked}
      onClick={()=>action("confirm")}><CircleCheck aria-hidden="true"/>{t.confirm}</button>}
     {selected.status==="CONFIRMED"&&<>
      <button type="button" disabled={locked} onClick={()=>action("arrive")}><UserCheck aria-hidden="true"/>{t.arrive}</button>
      <button className={act.secondary} type="button" disabled={locked} onClick={()=>action("no-show")}><UserX aria-hidden="true"/>{t.noShow}</button></>}
     {selected.status==="ARRIVED"&&<button type="button" disabled={locked}
      onClick={()=>action("fulfil")}><CheckCheck aria-hidden="true"/>{t.fulfil}</button>}
     {["REQUESTED","CONFIRMED","ARRIVED"].includes(selected.status)&&
      <button className={act.secondary} type="button" disabled={locked} onClick={()=>action("cancel")}><Ban aria-hidden="true"/>{t.cancel}</button>}
    </div>
    <h2>{t.historyTitle}</h2>
    {history&&history.length?<div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t.historyAction}</th><th>{t.historyVersion}</th><th>{t.historyTime}</th>
      {history.some(h=>h.actor_id)&&<th>{t.historyActor}</th>}</tr></thead>
     <tbody>{history.map((h,i)=><tr key={i}><td>{stateLabel(h.action,lang)}</td><td>{h.version}</td><td>{when(h.created_at)}</td>
      {history.some(x=>x.actor_id)&&<td>{h.actor_id||"—"}</td>}</tr>)}</tbody></table></div>:
     history?<p className={styles.muted} role="status">{t.historyEmpty}</p>:<UnreadList failure={historyFailure} reading={!historyFailure}/>}
    <h2>{t.links}</h2>
    {linksRead!=="ready"?<UnreadList failure={linksRead} reading={!linksRead}/>:links?<dl>
      <div><dt>{t.encounter}</dt><dd>{links.encounterRef||"—"}</dd></div>
      <div><dt>{t.referral}</dt><dd>{links.referralRef||"—"}</dd></div>
      <div><dt>{t.linkedAt}</dt><dd>{when(links.linkedAt)}</dd></div></dl>:
     <>
      <p className={styles.muted}>{t.noLinks}</p>
      {["REQUESTED","CONFIRMED","ARRIVED","FULFILLED"].includes(selected.status)&&
       <form onSubmit={e=>{e.preventDefault();saveLinks();}}>
        <div className={styles.grid}>
         <Field label={t.encounterRef} value={form.encounterRef} onChange={change("encounterRef")}/>
         <Field label={t.referralRef} value={form.referralRef} onChange={change("referralRef")}/>
        </div><button type="submit" disabled={locked}><Link2 aria-hidden="true"/>{t.saveLinks}</button></form>}
     </>}
    <p className={styles.muted}>{t.governance}</p>
    <div className={styles.actions}>
     {rows.findIndex(r=>r.id===selected.id)<rows.length-1&&<button type="button" disabled={locked}
      onClick={()=>{if(dirty&&!window.confirm(t.leave))return;setDirty(false);
       const next=rows[rows.findIndex(r=>r.id===selected.id)+1];wanted.current=next.id;setSelected(next);}}><ArrowRight aria-hidden="true"/>{t.nextRecord}</button>}
     <Link href={screenPath("M02-S01")} onClick={guard}><ArrowLeft aria-hidden="true"/>{t.backCalendar}</Link></div>
   </div>}
   {screen==="M02-S04"&&<>
    <h2>{t.createWait}</h2>
    <form onSubmit={e=>{e.preventDefault();waitlist();}}>
     <div className={styles.grid}>
      <PatientProofPicker id="wl-patient" lang={lang} purpose="WAITLIST" proofId={form.proofId} patientRef={form.patientRef} onChange={selectPatient}/>
      <Field label={t.resource} value={form.resourceId} onChange={change("resourceId")}/>
      <label className={styles.field}>{t.priority}<select value={form.priority}
       onChange={e=>change("priority")(e.target.value)}>
       {[1,2,3,4,5,6,7,8,9].map(v=><option key={v} value={String(v)}>{v}</option>)}</select></label>
      <Field label={t.prefFrom} type="datetime-local" value={form.prefFrom} onChange={change("prefFrom")}/>
      <Field label={t.prefUntil} type="datetime-local" value={form.prefUntil} onChange={change("prefUntil")}/>
     </div><button disabled={locked} type="submit"><Hourglass aria-hidden="true"/>{t.createWait}</button></form>
    {selected?.resource_id&&<p><Link href={screenPath("M02-S05")}
     onClick={e=>{guard(e);if(!e.defaultPrevented&&selected.resource_id)writeHandoff({resourceId:selected.resource_id});}}><CalendarSearch aria-hidden="true"/>{t.findSlots}</Link></p>}
    <h2>{t.offer}</h2><div className={styles.grid}>
     <Field label={t.slot} value={form.offeredSlotId} onChange={change("offeredSlotId")}/>
     <Field label={t.offerExpiry} type="datetime-local" value={form.offerExpiry} onChange={change("offerExpiry")}/></div>
    {selected&&<dl>
     <div><dt>{t.priority}</dt><dd>{selected.priority??"—"}</dd></div>
     <div><dt>{t.preferredWindow}</dt><dd>{selected.preferred_from||selected.preferred_until?
      (selected.preferred_from?when(selected.preferred_from):"…")+" → "+(selected.preferred_until?when(selected.preferred_until):"…"):"—"}</dd></div>
     <div><dt>{t.expiresAt}</dt><dd>{selected.offer_expires_at?when(selected.offer_expires_at):"—"}</dd></div></dl>}
    <div className={styles.actions}>
     {selected?.status==="WAITING"&&<button type="button" disabled={locked}
      onClick={()=>action("offer",true)}><CalendarClock aria-hidden="true"/>{t.offer}</button>}
     {selected?.status==="OFFERED"&&<button type="button" disabled={locked}
      onClick={()=>action("accept")}><CircleCheck aria-hidden="true"/>{t.accept}</button>}
     {selected?.status==="OFFERED"&&selected.offer_expires_at&&Date.parse(selected.offer_expires_at)<=Date.now()&&
      <button type="button" disabled={locked} onClick={()=>action("expire")}><TimerOff aria-hidden="true"/>{t.expire}</button>}
    </div>
    <h2>{t.move}</h2><p className={styles.muted}>{t.work}</p>
    <p>{lang==="fr"?"Les ressources associées restent réservées ensemble si elles sont toutes disponibles au nouvel horaire.":"All companion resources must be available at the new time to move the appointment."}</p>
    <div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t.select}</th><th>{t.status}</th><th>{t.date}</th></tr></thead>
     <tbody>{appointments.filter(x=>["REQUESTED","CONFIRMED"].includes(x.status)).map(x=>
      <tr key={x.id}><td><button type="button" disabled={locked} onClick={()=>move(x.id,x.version)}>
       <CalendarClock aria-hidden="true"/>{x.id.slice(0,8)}</button></td><td>{stateLabel(x.status,lang)}</td>
       <td>{when(x.created_at)}</td></tr>)}</tbody>
    </table></div>
   </>}
   {screen==="M02-S05"&&<>
    <h2>{t.facilityZone}</h2>
    <form onSubmit={e=>{e.preventDefault();saveZone();}}>
     <div className={styles.grid}>
      <Field label={t.zoneInput} value={form.timeZone} onChange={change("timeZone")}/>
     </div><button disabled={locked} type="submit"><Clock aria-hidden="true"/>{t.setZone}</button></form>
    <h2>{t.addResource}</h2>
    <form onSubmit={e=>{e.preventDefault();addResource();}}>
     <div className={styles.grid}>
      <Field label={t.resourceCode} value={form.resourceCode} onChange={change("resourceCode")}/>
      <label className={styles.field}>{t.resourceType}<select value={form.resourceType}
       onChange={e=>change("resourceType")(e.target.value)}>
       {["CLINIC","ROOM","PROVIDER","EQUIPMENT","IMAGING"].map(v=><option key={v} value={v}>{({CLINIC:["Clinic","Consultation"],ROOM:["Room","Salle"],PROVIDER:["Care provider","Soignant"],EQUIPMENT:["Equipment","Équipement"],IMAGING:["Imaging","Imagerie"]} as Record<string,[string,string]>)[v][lang==="fr"?1:0]}</option>)}</select></label>
      <label className={styles.field}>{t.rosterRequired}<select value={form.rosterRequired}
       onChange={e=>change("rosterRequired")(e.target.value)}>
       <option value="no">{t.no}</option><option value="yes">{t.yes}</option></select></label>
      <Field label={t.qualification} value={form.qualification} onChange={change("qualification")}/>
     </div><p className={styles.muted}>{t.roster}</p>
     <button disabled={locked} type="submit"><PackagePlus aria-hidden="true"/>{t.addResource}</button></form>
    <h2>{t.publish}</h2>
    <form onSubmit={e=>{e.preventDefault();publishSlot();}}>
     <div className={styles.grid}>
      <Field label={t.resource} value={form.resourceId} onChange={change("resourceId")}/>
      <Field label={t.start} type="datetime-local" value={form.startsAt} onChange={change("startsAt")}/>
      <Field label={t.end} type="datetime-local" value={form.endsAt} onChange={change("endsAt")}/>
     </div><button disabled={locked} type="submit"><CalendarPlus aria-hidden="true"/>{t.publish}</button></form>
    <h2>{t.recurrence}</h2>
    <form onSubmit={e=>{e.preventDefault();expand();}}>
     <div className={styles.grid}>
      <Field label={t.resource} value={form.resourceId} onChange={change("resourceId")}/>
      <Field label={t.ruleStart} value={form.ruleStart} onChange={change("ruleStart")}/>
      <Field label={t.ruleDuration} value={form.ruleDuration} onChange={change("ruleDuration")}/>
      <Field label={t.ruleDays} value={form.ruleDays} onChange={change("ruleDays")}/>
      <Field label={t.ruleFrom} type="date" value={form.ruleFrom} onChange={change("ruleFrom")}/>
      <Field label={t.ruleUntil} type="date" value={form.ruleUntil} onChange={change("ruleUntil")}/>
     </div><button disabled={locked} type="submit"><Repeat aria-hidden="true"/>{t.expand}</button></form>
    <h2>{t.availability}</h2>
    <form onSubmit={e=>{e.preventDefault();void showOpen();}}>
     <div className={styles.grid}>
      <Field label={t.resource} value={form.resourceId} onChange={change("resourceId")}/>
      <Field label={t.windowFrom} type="datetime-local" value={form.availFrom} onChange={change("availFrom")}/>
      <Field label={t.windowTo} type="datetime-local" value={form.availTo} onChange={change("availTo")}/>
     </div><button disabled={locked} type="submit"><CalendarSearch aria-hidden="true"/>{t.checkAvailability}</button></form>
    {open&&(open.slots.length?<div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t.select}</th><th>{t.start}</th><th>{t.end}</th></tr></thead>
     <tbody>{open.slots.map(s=><tr key={s.slotId}>
      <td><Link href={screenPath("M02-S02")}
       onClick={e=>{guard(e);if(!e.defaultPrevented)writeHandoff({slotId:s.slotId,resourceId:open.resourceId});}}>
       <CalendarPlus aria-hidden="true"/>{t.bookSlot} {s.slotId.slice(0,8)}</Link></td>
      <td>{when(s.startsAt)}</td><td>{when(s.endsAt)}</td></tr>)}</tbody></table></div>:
     <p role="status">{t.noSlots}</p>)}
   </>}
  </div>}
  {altNote&&state==="ready"&&<p className={styles.notice} role="status">{altNote}</p>}
  {alternatives&&state==="ready"&&<div className={styles.panel} data-booking-alternatives={alternatives.resourceId}><p role="status">{t.alternatives}</p>
   <ul>{alternatives.slots.map(a=><li key={a.slotId}>{when(a.startsAt)} – {when(a.endsAt)} <button type="button" onClick={()=>{change("slotId")(a.slotId);setAlternatives(null);}}><CalendarCheck aria-hidden="true"/>{t.useSlot}</button></li>)}</ul></div>}
  {message&&state==="ready"&&<p className={styles.notice} role="status" aria-live="polite">{message}</p>}
  <p className={styles.footer}>{t.guidance} {t.notCertified}</p>
 </main>;
}
