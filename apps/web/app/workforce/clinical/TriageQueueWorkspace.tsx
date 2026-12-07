"use client";
import {stateLabel} from "../../../lib/clinical/server-message";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../../../components/app-shell/ShellControls";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState,type MouseEvent} from "react";
import Link from "next/link";
import {WorkspaceHomeLink} from "../../../components/app-shell/WorkspaceHomeLink";
import "./clinical-read.css";
import q from "./triage-queue.module.css";
import act from "../../../components/shared-pickers/actions.module.css";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {csrfHeader} from "../../../lib/clinical-bff";
import {PatientSearch} from "../../../components/registry/PatientSearch";
import {RecordArrival} from "../../../components/triage/RecordArrival";
import {PatientBanner} from "../../../components/dashboards/kit";
import {usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {setPatientHandoff,takePatientHandoff} from "../../../components/encounters/patient-handoff";
import {isEncounterNavigation} from "../../../components/encounters/encounter-context";
import {Activity,BedDouble,Check,ClipboardCheck,Clock,CreditCard,FileText,ListPlus,MessagesSquare,PhoneCall,Play,RefreshCcw,RotateCcw,Siren,UserRoundCheck,X} from "lucide-react";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;
type View="FACILITY_QUEUE"|"PENDING_HANDOVERS";
/** Revision is kept for the expectedRevision fence on commands; it is never displayed. */
type Row={patientId:string;caseId:string;stage:string;revision:number;station:string|null;assignee:string|null;arrivedAt:string;paused:boolean;safetyHold:boolean;manualEscalation:boolean;emergency:boolean;firstLook:string|null;paymentState:string|null;paymentCheckedAt:string|null};
type Ann={caseId:string;waitSeconds:number|null;priority:null|{code:string;labelEn:string|null;labelFr:string|null};overdue:boolean;reassessmentDueAt:string|null};
const REFRESH_MS=30_000,STALE_MS=90_000;
const extra={en:{priority:"Priority",wait:"Wait",overdue:"overdue",start:"Start assessment",notAnnotated:"Unavailable",started:"Assessment started.",startFailed:"Could not start the assessment. Refresh and review the case.",unassessed:"Not yet assessed",sWaiting:"Waiting",sEmergency:"Emergency",sOverdue:"Reassessment overdue",sHeld:"Held or paused",sLongest:"Longest wait"},fr:{priority:"Priorité",wait:"Attente",overdue:"en retard",start:"Commencer l'évaluation",notAnnotated:"Indisponible",started:"Évaluation commencée.",startFailed:"Impossible de commencer l'évaluation. Actualisez et vérifiez le dossier.",unassessed:"Pas encore évalué",sWaiting:"En attente",sEmergency:"Urgence",sOverdue:"Réévaluation en retard",sHeld:"Bloqué ou suspendu",sLongest:"Attente la plus longue"}} as const;
/** Routine call rules (decision 1): first look, then payment. An emergency skips both and its debt stays with billing. */
const routine={
 en:{emergency:"Emergency: no payment check",pending:"First look needed",column:"Payment readiness",unchecked:"Payment not checked",checked:"checked",look:"No emergency signs",lookEmergency:"Emergency found",check:"Check payment",call:"Call patient",enqueue:"Add to queue",station:"Other station identifier (from the hospital station list)",reason:"Reason for the emergency",done:"Recorded.",failed:"Not recorded. Refresh and review the case.",
  first_look_required:"Record the first look before calling this patient.",payment_not_cleared:"Payment is not cleared. The patient keeps the original place. If the condition worsens, record an emergency first look.",payment_clearance_unavailable:"Billing cannot confirm payment now. Emergency patients can still be called.",payment_policy_not_configured:"The hospital payment policy is not set up, so routine patients cannot be called yet. Emergency patients can still be called. Ask the administrator to configure it.",
  NOT_REQUIRED:"Not required by hospital policy",EMERGENCY_BYPASS:"Called without a payment check",UNAVAILABLE:"Billing not available",NO_ACCOUNT:"Cashier pending: no billing account",NO_CHARGE:"Cashier pending: no charge yet",UNPAID:"Cashier pending: unpaid",PARTIAL:"Cashier pending: part paid",DISPUTED:"Cashier pending: disputed",UNVERIFIED_ELECTRONIC:"Cashier pending: transfer not verified",PAID:"Paid",INSURED:"Covered by insurance",CREDIT:"Approved credit",EXEMPT:"Approved exemption",POLICY_NOT_CONFIGURED:"Payment rule not set by the hospital"},
 fr:{emergency:"Urgence : aucun contrôle du paiement",pending:"Premier regard à faire",column:"Préparation du paiement",unchecked:"Paiement non vérifié",checked:"vérifié",look:"Aucun signe d'urgence",lookEmergency:"Urgence constatée",check:"Vérifier le paiement",call:"Appeler le patient",enqueue:"Ajouter à la file",station:"Autre identifiant de poste (liste des postes de l'hôpital)",reason:"Motif de l'urgence",done:"Enregistré.",failed:"Non enregistré. Actualisez et vérifiez le dossier.",
  first_look_required:"Enregistrez le premier regard avant d'appeler ce patient.",payment_not_cleared:"Le paiement n'est pas validé. Le patient garde sa place d'origine. Si son état s'aggrave, enregistrez un premier regard d'urgence.",payment_clearance_unavailable:"La facturation ne peut pas confirmer le paiement maintenant. Les patients en urgence peuvent toujours être appelés.",payment_policy_not_configured:"La politique de paiement de l'hôpital n'est pas configurée : les patients non urgents ne peuvent pas encore être appelés. Les patients en urgence peuvent toujours être appelés. Demandez à l'administrateur de la configurer.",
  NOT_REQUIRED:"Non exigé par la politique de l’hôpital",EMERGENCY_BYPASS:"Appelé sans contrôle du paiement",UNAVAILABLE:"Facturation indisponible",NO_ACCOUNT:"En attente de caisse : aucun compte de facturation",NO_CHARGE:"En attente de caisse : aucune prestation saisie",UNPAID:"En attente de caisse : impayé",PARTIAL:"En attente de caisse : payé en partie",DISPUTED:"En attente de caisse : litige",UNVERIFIED_ELECTRONIC:"En attente de caisse : virement non vérifié",PAID:"Payé",INSURED:"Couvert par l'assurance",CREDIT:"Crédit approuvé",EXEMPT:"Exonération approuvée",POLICY_NOT_CONFIGURED:"Règle de paiement non définie par l’hôpital"}
} as const;
type Phase="loading"|"ready"|"login"|"denied"|"unavailable";
const text={
 en:{handoverTitle:"Queue assignment and handover review",handoverSubtitle:"Cases waiting for handover in your care scope. Handover commands are in the panel below.",title:"Triage queue",subtitle:"Patients in your care scope, in the order set by the triage service. The list refreshes every 30 seconds while this page is open.",
  refresh:"Refresh now",loading:"Loading the triage queue",ready:"Triage queue",login:"Hospital sign-in required",denied:"Your role cannot view the triage queue",unavailable:"Triage service unavailable. No local copy is shown.",noRows:"No patients in the queue",noMatch:"No patient matches these filters",
  updated:"Updated",stale:"This list may be out of date: the last refresh did not succeed.",offline:"This device is offline. The list is not being updated.",
  patient:"Patient",position:"No.",verified:"Identity verified",provisional:"Provisional identity",merged:"Record merged",nameNote:"Names come from the patient registry",unnamed:"Name not known",years:"yrs",
  stage:"Stage",arrived:"Arrival",firstLook:"First look",acuity:"Acuity",reassess:"Reassessment due",station:"Station",assigned:"Assigned",actions:"Actions",
  unnamedStation:"Unnamed station",noStation:"No station",yes:"Assigned",noneAssigned:"Not assigned",
  hold:"Safety hold: do not call or move this patient until the hold is cleared.",paused:"Paused",escalated:"Manual escalation",
  fSearch:"Search patient",fSearchPlaceholder:"Name, queue no. or stage…",
  fStation:"Station",fUrgency:"Urgency",fLook:"First look",fReassess:"Reassessment",fReady:"Ready or held",all:"All",lookNeeded:"Needed",lookNone:"No emergency signs",lookEmergency:"Emergency",due:"Due",overdue:"Overdue",notDue:"Not due",ready_:"Ready",held:"Held or paused",
  enqueueStation:"Station",noStations:"No triage stations configured — ask your administrator",stationsLoading:"Loading stations…",pickStation:"Choose a station",results:"patients shown",back:"Workforce",
  open:"Open case",confirm:"Confirm",cancel:"Cancel",dialogLook:"Record an emergency first look",dialogEnq:"Add to queue",changed:"This case changed since the list was loaded. The list has been refreshed; review it and try again.",
  toAssess:"Assess",toReassess:"Reassess",toHandover:"Handover",toChart:"Chart",toBeds:"Bed board",clearFocus:"Clear selection",handoffNav:"Direct patient handoffs"},
 fr:{handoverTitle:"Affectation et transmission du triage",handoverSubtitle:"Dossiers en attente de transmission dans votre périmètre de soins. Les commandes de transmission sont dans le panneau ci-dessous.",title:"File de triage",subtitle:"Patients de votre périmètre de soins, dans l'ordre fixé par le service de triage. La liste s'actualise toutes les 30 secondes tant que la page est ouverte.",
  refresh:"Actualiser",loading:"Chargement de la file de triage",ready:"File de triage",login:"Connexion hospitalière requise",denied:"Votre rôle ne permet pas de voir la file de triage",unavailable:"Service de triage indisponible. Aucune copie locale n'est affichée.",noRows:"Aucun patient dans la file",noMatch:"Aucun patient ne correspond à ces filtres",
  updated:"Mis à jour",stale:"Cette liste peut être périmée : la dernière actualisation a échoué.",offline:"Cet appareil est hors ligne. La liste n'est plus mise à jour.",
  patient:"Patient",position:"N°",verified:"Identité vérifiée",provisional:"Identité provisoire",merged:"Dossier fusionné",nameNote:"Les noms viennent du registre des patients",unnamed:"Nom inconnu",years:"ans",
  stage:"Étape",arrived:"Arrivée",firstLook:"Premier regard",acuity:"Gravité",reassess:"Réévaluation prévue",station:"Poste",assigned:"Affecté",actions:"Actions",
  unnamedStation:"Poste sans nom",noStation:"Aucun poste",yes:"Affecté",noneAssigned:"Non attribué",
  hold:"Blocage de sécurité : ne pas appeler ni déplacer ce patient avant la levée du blocage.",paused:"Suspendu",escalated:"Escalade manuelle",
  fSearch:"Rechercher un patient",fSearchPlaceholder:"Nom, rang ou étape…",
  fStation:"Poste",fUrgency:"Urgence",fLook:"Premier regard",fReassess:"Réévaluation",fReady:"Prêt ou bloqué",all:"Tous",lookNeeded:"À faire",lookNone:"Aucun signe d'urgence",lookEmergency:"Urgence",due:"Prévue",overdue:"En retard",notDue:"Non prévue",ready_:"Prêt",held:"Bloqué ou suspendu",
  enqueueStation:"Poste",noStations:"Aucun poste de triage configuré — contactez votre administrateur",stationsLoading:"Chargement des postes…",pickStation:"Choisir un poste",results:"patients affichés",back:"Personnel",
  open:"Ouvrir le dossier",confirm:"Confirmer",cancel:"Annuler",dialogLook:"Enregistrer un premier regard d'urgence",dialogEnq:"Ajouter à la file",changed:"Ce dossier a changé depuis le chargement. La liste a été actualisée ; vérifiez-la puis réessayez.",
  toAssess:"Évaluer",toReassess:"Réévaluer",toHandover:"Transmettre",toChart:"Dossier",toBeds:"Tableau des lits",clearFocus:"Effacer la sélection",handoffNav:"Orientations directes du patient"}
};
const actionIcons:Record<string,typeof Check>={start:Play,call:PhoneCall,look:UserRoundCheck,lookE:Siren,enq:ListPlus,pay:CreditCard};
const fetchOpts={credentials:"same-origin" as const,cache:"no-store" as const,redirect:"error" as const};
export default function TriageQueueWorkspace({screenId="M03-S01",initialView="FACILITY_QUEUE",fixedView=false}:{screenId?:"M03-S01"|"M03-S05";initialView?:View;fixedView?:boolean}={}){
 const [locale,setLocale]=useShellLanguage();
 useFacilityProfile();
 const view=initialView,s1=screenId==="M03-S01";
 const [rows,setRows]=useState<Row[]>([]),[phase,setPhase]=useState<Phase>("loading"),[truncated,setTruncated]=useState(false);
 const [lastOk,setLastOk]=useState<number|null>(null),[failed,setFailed]=useState(false),[online,setOnline]=useState(true),[now,setNow]=useState(()=>Date.now());
 const [ann,setAnn]=useState<Record<string,Ann>>({}),[identity,setIdentity]=useState<Record<string,{status:string;name:string|null;age:number|null}>>({}),[canAssess,setCanAssess]=useState<boolean|null>(null);
 const [arriving,setArriving]=useState<string|null>(null),[arrivalOpen,setArrivalOpen]=useState(false);
 const [note,setNote]=useState(""),[pending,setPending]=useState<null|{row:Row;kind:"lookE"|"enq"}>(null),[reason,setReason]=useState(""),[queueStation,setQueueStation]=useState("");
 const [stationList,setStationList]=useState<{id:string;nameEn:string;nameFr:string;active:boolean}[]>([]),[stationsState,setStationsState]=useState<"loading"|"ready"|"none"|"error">("loading");
 const [fSearch,setFSearch]=useState(""),[fStation,setFStation]=useState("all"),[fUrgency,setFUrgency]=useState("all"),[fLook,setFLook]=useState("all"),[fReassess,setFReassess]=useState("all"),[fReady,setFReady]=useState("all");
 const [focusedCaseId,setFocusedCaseId]=useState<string>("");
 const deepLinkApplied=useRef(false);
 const dialogRef=useRef<HTMLDialogElement|null>(null),abort=useRef<AbortController|null>(null),probed=useRef(false),noteRef=useRef<HTMLParagraphElement|null>(null),t=text[locale],c=routine[locale],x2=extra[locale];
 const say=(key:string)=>(c as Record<string,string>)[key]??key;
 const announce=(message:string)=>{setNote(message);requestAnimationFrame(()=>noteRef.current?.focus());};
 async function annotate(result:Row[],controller:AbortController){
  // Annotations are per patient: one call for each patient group, so a case is only ever annotated in its own patient's scope.
  const groups=new Map<string,string[]>();
  for(const row of result)if(row.patientId)groups.set(row.patientId,[...(groups.get(row.patientId)??[]),row.caseId]);
  const next:Record<string,Ann>={};
  for(const [patient,ids] of groups){
   try{
    const r=await fetch("/api/clinical/triage/annotations/"+encodeURIComponent(patient),{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({caseIds:ids}),...fetchOpts,signal:controller.signal});
    if(r.status!==200||controller.signal.aborted)continue;
    const v=await r.json() as {cases?:Ann[]};
    if(!Array.isArray(v.cases))continue;
    for(const a of v.cases)if(ids.includes(a.caseId))next[a.caseId]=a;
   }catch{/* priority and wait stay unavailable; the queue itself is unaffected */}
  }
  if(!controller.signal.aborted)setAnn(next);
 }
 /** Name, age and identity status from the patient registry read (exact id, server-scoped). */
 async function identify(result:Row[],controller:AbortController){
  for(const patient of [...new Set(result.map(r=>r.patientId))]){
   if(controller.signal.aborted)return;
   try{
    const r=await fetch("/api/registry/proxy/read/"+encodeURIComponent(patient),{method:"GET",headers:{Accept:"application/json"},...fetchOpts,signal:controller.signal});
    if(r.status!==200)continue;
    const v=await r.json() as {patientId?:unknown;identityStatus?:unknown;legalName?:unknown;estimatedAgeYears?:unknown;dateOfBirth?:unknown;mergedInto?:unknown};
    if(v.patientId!==patient||controller.signal.aborted)continue;
    const status=v.mergedInto?"merged":v.identityStatus==="PROVISIONAL"?"provisional":v.identityStatus==="VERIFIED"||v.identityStatus==="ACTIVE"?"verified":"";
    const name=typeof v.legalName==="string"&&v.legalName.trim()?v.legalName.trim().slice(0,120):null;
    const dob=typeof v.dateOfBirth==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v.dateOfBirth)?new Date(v.dateOfBirth+"T00:00:00Z"):null;
    const age=dob?Math.floor((Date.now()-dob.getTime())/31557600000):Number.isInteger(v.estimatedAgeYears)?Number(v.estimatedAgeYears):null;
    setIdentity(p=>({...p,[patient]:{status,name,age}}));
   }catch{/* identity stays unknown */}
  }
 }
 /** FIRST_LOOK and ASSESSMENT_BEGIN need triage:assess; the shell exposes no per-capability flag, so one case read (which needs triage:assess) decides. */
 async function probeAssess(row:Row,controller:AbortController){
  try{
   const r=await fetch("/api/clinical/triage/"+encodeURIComponent(row.patientId)+"/"+encodeURIComponent(row.caseId),{headers:{Accept:"application/json"},...fetchOpts,signal:controller.signal});
   if(!controller.signal.aborted)setCanAssess(r.status===200);else probed.current=false;
  }catch{probed.current=false;/* stays unknown: assessment buttons stay hidden */}
 }
 const load=useCallback(async function load(background=false){
  abort.current?.abort();const controller=new AbortController();abort.current=controller;
  if(!background)setPhase(p=>p==="ready"?p:"loading");
  try{
   const r=await fetch("/api/clinical/triage/facility-queue?"+new URLSearchParams({view}).toString(),{headers:{Accept:"application/json"},...fetchOpts,signal:controller.signal});
   if(controller.signal.aborted)return;
   if(r.status===401||r.status===403||r.status===404){setRows([]);setPhase(r.status===401?"login":"denied");return;}
   if(r.status!==200||!r.headers.get("content-type")?.includes("application/json")){setFailed(true);setPhase(p=>p==="ready"?p:"unavailable");return;}
   const raw=await r.json() as {items?:unknown;truncated?:unknown};
   if(controller.signal.aborted)return;
   const result=Array.isArray(raw.items)?raw.items as Row[]:null;
   if(!result||result.some(row=>!uuid.test(row.caseId)||!uuid.test(row.patientId)||!Number.isInteger(row.revision))){setFailed(true);setPhase(p=>p==="ready"?p:"unavailable");return;}
   setRows(result);setTruncated(raw.truncated===true);setPhase("ready");setFailed(false);setLastOk(Date.now());
   if(!deepLinkApplied.current&&typeof window!=="undefined"){
    deepLinkApplied.current=true;
    const params=new URLSearchParams(window.location.search);
    const qCase=(params.get("case")??"").trim().toLowerCase();
    const qPat=(params.get("patient")??params.get("patientId")??takePatientHandoff()??"").trim().toLowerCase();
    const match=(uuid.test(qCase)?result.find(row=>row.caseId.toLowerCase()===qCase):undefined)
     ??(uuid.test(qPat)?result.find(row=>row.patientId.toLowerCase()===qPat):undefined);
    if(match)setFocusedCaseId(match.caseId);
   }
   void annotate(result,controller);void identify(result,controller);
   if(s1&&result.length&&!probed.current){probed.current=true;void probeAssess(result[0],controller);}
  }catch{if(!controller.signal.aborted){setFailed(true);setPhase(p=>p==="ready"?p:"unavailable");}}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[view,s1]);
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
 useEffect(()=>{
  const controller=new AbortController();
  fetch("/api/clinical/triage/stations",{headers:{Accept:"application/json"},...fetchOpts,signal:controller.signal}).then(async r=>{
   if(r.status!==200){setStationsState("error");return;}
   const v=await r.json() as {configured?:unknown;stations?:unknown};
   const list=Array.isArray(v.stations)?(v.stations as {id:string;nameEn:string;nameFr:string;active:boolean}[]).filter(s=>uuid.test(s.id)&&s.active===true&&typeof s.nameEn==="string"&&typeof s.nameFr==="string"):[];
   setStationList(list);setStationsState(v.configured===true&&list.length?"ready":"none");
  }).catch(()=>{if(!controller.signal.aborted)setStationsState("error");});
  return()=>controller.abort();
 },[]);
 async function send(row:Row,action:string,extraBody:Record<string,string>={}){
  setNote("");
  try{
   const r=await fetch("/api/clinical/triage/commands/"+encodeURIComponent(row.patientId)+"/"+encodeURIComponent(row.caseId),{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({screen:"M03-S01",commandId:crypto.randomUUID(),expectedRevision:row.revision,action,...extraBody}),...fetchOpts});
   if(r.status===200){await load(true);announce(action==="ASSESSMENT_BEGIN"?x2.started:c.done);return;}
   if(r.status===412){await load(true);announce(t.changed);return;}
   const code=((await r.json().catch(()=>({}))) as {code?:string}).code??"";
   announce(["first_look_required","payment_not_cleared","payment_clearance_unavailable","payment_policy_not_configured"].includes(code)?say(code):action==="ASSESSMENT_BEGIN"?x2.startFailed:c.failed);
  }catch{announce(action==="ASSESSMENT_BEGIN"?x2.startFailed:c.failed);}
 }
 const why:Record<string,string>=reason.trim()?{rationale:reason.trim()}:{};
 /** Emergency first look and queue entry need extra input; it is asked in a dialog for that row only. */
 useEffect(()=>{const d=dialogRef.current;if(!d)return;if(pending&&!d.open)d.showModal();else if(!pending&&d.open)d.close();},[pending]);
 const ask=(row:Row,kind:"lookE"|"enq")=>{setReason("");setQueueStation("");setPending({row,kind});};
 const confirmPending=()=>{if(!pending)return;const {row,kind}=pending;setPending(null);
  if(kind==="lookE")void send(row,"FIRST_LOOK",{text:"EMERGENCY",...why});else void send(row,"QUEUE_ENQUEUE",{reference:enqueueTo});};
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
 const visible=rows.filter(r=>{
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
 });// server order is kept: no client re-sort
 const position=(r:Row)=>rows.indexOf(r)+1;
 const wait=(a:Ann|undefined)=>a&&a.waitSeconds!==null?<span className={q.chip}><Clock className="icon-md" aria-hidden="true"/>{Math.floor(a.waitSeconds/60)+" min"}</span>:x2.notAnnotated;
 const look=(r:Row)=>r.firstLook===null?c.pending:r.firstLook==="EMERGENCY"?c.lookEmergency:c.look;
 const payment=(r:Row)=>r.emergency?c.emergency:r.firstLook===null?c.pending:r.paymentState===null?c.unchecked:say(r.paymentState)+(r.paymentCheckedAt?" ("+c.checked+" "+showTime(r.paymentCheckedAt)+")":"");
 const due=(a:Ann|undefined)=>!a?x2.notAnnotated:a.reassessmentDueAt?showTime(a.reassessmentDueAt)+(a.overdue?" · "+t.overdue:""):a.overdue?t.overdue:"—";
 const idLabel=(r:Row)=>{const s=identity[r.patientId]?.status;return s==="provisional"?t.provisional:s==="verified"?t.verified:s==="merged"?t.merged:null;};
 /** One navy primary per row: the next step for the current stage. Only actions the user's grants allow are rendered. */
 function rowActions(r:Row){
  if(!s1)return null;
  const held=r.safetyHold||r.paused;
  const list:{key:string;label:string;run:()=>void;disabled?:boolean}[]=[];
  const early=["ARRIVED","WAITING"].includes(r.stage);
  if(r.stage==="CALLED"&&canAssess&&!held)list.push({key:"start",label:x2.start,run:()=>void send(r,"ASSESSMENT_BEGIN")});
  if(r.stage==="WAITING"&&!held)list.push({key:"call",label:c.call,run:()=>void send(r,"QUEUE_CALL")});
  if(early&&canAssess&&r.firstLook===null){list.push({key:"look",label:c.look,run:()=>void send(r,"FIRST_LOOK",{text:"NO_EMERGENCY_SIGNS"})});list.push({key:"lookE",label:c.lookEmergency,run:()=>ask(r,"lookE")});}
  if(r.stage==="ARRIVED")list.push({key:"enq",label:c.enqueue,run:()=>ask(r,"enq")});
  if(early&&!r.emergency)list.push({key:"pay",label:c.check,run:()=>void send(r,"PAYMENT_CHECK")});
  if(r.stage==="ARRIVED"&&r.firstLook===null&&canAssess){const i=list.findIndex(a=>a.key==="look");if(i>0)list.unshift(...list.splice(i,1));}
  return <div className={q.actions} role="group" aria-label={t.actions}>
   {list.map((a,i)=>{const Icon=actionIcons[a.key]??Check;return <button key={a.key} type="button" disabled={a.disabled} className={i===0?q.primary:act.secondary} onClick={a.run}><Icon className="icon-md" aria-hidden="true"/>{a.label}</button>;})}
   <Link className={q.quickLink} href={caseHref(r)} onClick={handoff(r.patientId)}><ClipboardCheck className="icon-md" aria-hidden="true"/>{t.toAssess}</Link>
   <Link className={q.quickLink} href={`${screenPath("M03-S05")}?${caseQs(r)}`} onClick={handoff(r.patientId)}><MessagesSquare className="icon-md" aria-hidden="true"/>{t.toHandover}</Link>
  </div>;
 }
 function banners(r:Row){
  return <>{r.safetyHold&&<strong className={q.hold} role="note">{t.hold}</strong>}{r.paused&&<span className={q.flag}>{t.paused}</span>}{r.manualEscalation&&<span className={q.flag}>{t.escalated}</span>}</>;
 }
 const who=(r:Row)=><><Link className={q.open} href={caseHref(r)} onClick={handoff(r.patientId)} aria-label={t.open+" · "+(identity[r.patientId]?.name??t.unnamed)+" · "+t.position+" "+position(r)}>{identity[r.patientId]?.name??t.unnamed}</Link><span className={q.sub}>{t.position} {position(r)}{identity[r.patientId]?.age!=null?" · "+identity[r.patientId]!.age+" "+t.years:""}</span>{idLabel(r)&&<span className={q.badge}>{idLabel(r)}</span>}</>;
 const stale=phase==="ready"&&(failed||(lastOk!==null&&now-lastOk>STALE_MS));
 const statusText=phase==="ready"?t.ready:t[phase];
 const sel=(label:string,value:string,set:(v:string)=>void,opts:[string,string][])=><label>{label}<select value={value} onChange={e=>set(e.target.value)}><option value="all">{t.all}</option>{opts.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>;
 return <section className="syn-live-workspace" data-real-screen-id={screenId} lang={locale}>
  <WorkspaceHomeLink lang={locale}/>
  <header className="syn-live-header"><h1>{fixedView?t.handoverTitle:t.title}</h1><p>{fixedView?t.handoverSubtitle:t.subtitle}</p><OutsideShell><div className="syn-live-languages"><button type="button" aria-pressed={locale==="en"} onClick={()=>setLocale("en")}>English</button><button type="button" aria-pressed={locale==="fr"} onClick={()=>setLocale("fr")}>Français</button></div></OutsideShell></header>
  {s1&&<nav className={q.topNav} aria-label={t.handoffNav}>
   <Link className={q.quickLink} href={screenPath("M03-S02")}><Siren className="icon-md" aria-hidden="true"/>{locale==="fr"?"Admission en urgence":"Emergency intake"}</Link>
   <Link className={q.quickLink} href={screenPath("M03-S04")}><Activity className="icon-md" aria-hidden="true"/>{t.toReassess}</Link>
   <Link className={q.quickLink} href={screenPath("M03-S05")}><MessagesSquare className="icon-md" aria-hidden="true"/>{t.toHandover}</Link>
   <Link className={q.quickLink} href={screenPath("M04-S04")}><BedDouble className="icon-md" aria-hidden="true"/>{t.toBeds}</Link>
  </nav>}
  {focusedRow&&(
   <section className={q.focusedWrap} aria-label={t.handoffNav}>
    <PatientBanner
     name={identity[focusedRow.patientId]?.name??t.unnamed}
     identifier={`${t.position} ${position(focusedRow)}`}
     demographics={`${t.arrived}: ${showTime(focusedRow.arrivedAt)}`}
     location={`${stateLabel(focusedRow.stage,locale)} · ${stationName(focusedRow.station)}`}
     allergy={focusedAllergy}
     lang={locale}
     action={<button type="button" className={act.secondary} onClick={()=>setFocusedCaseId("")}><X className="icon-md" aria-hidden="true"/>{t.clearFocus}</button>}
    />
    <nav className={q.topNav} aria-label={t.handoffNav}>
     <Link className={q.quickLink} href={caseHref(focusedRow)} onClick={handoff(focusedRow.patientId)}><ClipboardCheck className="icon-md" aria-hidden="true"/>{t.toAssess}</Link>
     <Link className={q.quickLink} href={`${screenPath("M03-S04")}?${caseQs(focusedRow)}`} onClick={handoff(focusedRow.patientId)}><RotateCcw className="icon-md" aria-hidden="true"/>{t.toReassess}</Link>
     <Link className={q.quickLink} href={`${screenPath("M03-S05")}?${caseQs(focusedRow)}`} onClick={handoff(focusedRow.patientId)}><MessagesSquare className="icon-md" aria-hidden="true"/>{t.toHandover}</Link>
     <Link className={q.quickLink} href={`${screenPath("M05-S01")}?${new URLSearchParams({patientId:focusedRow.patientId}).toString()}`} onClick={handoff(focusedRow.patientId)}><FileText className="icon-md" aria-hidden="true"/>{t.toChart}</Link>
     <Link className={q.quickLink} href={`${screenPath("M04-S04")}?${new URLSearchParams({patientId:focusedRow.patientId}).toString()}`} onClick={handoff(focusedRow.patientId)}><BedDouble className="icon-md" aria-hidden="true"/>{t.toBeds}</Link>
    </nav>
   </section>
  )}
  {s1&&phase==="ready"&&<details className="syn-live-panel" onToggle={e=>{setArrivalOpen(e.currentTarget.open);if(!e.currentTarget.open)setArriving(null);}}>
   <summary>{locale==="fr"?"Enregistrer l'arrivée d'un patient enregistré":"Record the arrival of a registered patient"}</summary>
   {arrivalOpen&&<PatientSearch lang={locale} showRegister={false} onPick={p=>setArriving(p.patientId)}/>}
   {arriving&&(rows.some(r=>r.patientId===arriving)?<p role="status">{locale==="fr"?"Ce patient est déjà dans la file ci-dessous.":"This patient is already in the queue below."}</p>:<RecordArrival key={arriving} patientId={arriving} lang={locale} onRecorded={()=>void load(true)}/>)}
  </details>}
  <section className="syn-live-panel" aria-labelledby="triage-queue-list">
   <h2 id="triage-queue-list" className={q.heading}>{fixedView?t.handoverTitle:t.title}</h2>
   <div className={q.bar}>
    {phase!=="ready"&&<span role="status" aria-live="polite" className="syn-live-status" data-triage-queue-status={phase}>{statusText}</span>}
    {lastOk!==null&&<span className={q.updated}>{t.updated} {showTime(lastOk)}</span>}
    <button type="button" className={act.secondary} onClick={()=>void load(true)}><RefreshCcw className="icon-md" aria-hidden="true"/>{t.refresh}</button>
   </div>
   {!online&&<p className={q.offline} role="alert">{t.offline}</p>}
   {online&&stale&&<p className={q.warn} role="alert">{t.stale}</p>}
   {phase==="ready"&&<>
    {truncated&&<p role="note" className={q.warn}>{locale==="fr"?"Le service a tronqué cette liste : tous les dossiers ne sont pas affichés.":"The service truncated this list: not every case is shown."}</p>}
    <div className={q.filters}>
     <label>{t.fSearch}<input type="search" value={fSearch} onChange={e=>setFSearch(e.target.value)} placeholder={t.fSearchPlaceholder} autoComplete="off"/></label>
     {sel(t.fStation,fStation,setFStation,[...stations.map(s=>[s,stationName(s)] as [string,string]),["__none",t.noStation]])}
     {sel(t.fUrgency,fUrgency,setFUrgency,urgencies.map(u=>{const a=Object.values(ann).find(x=>(x.priority?.code??"__none")===u);return [u,u==="__none"?x2.unassessed:((locale==="fr"?a?.priority?.labelFr:a?.priority?.labelEn)??u)] as [string,string];}))}
     {sel(t.fLook,fLook,setFLook,[["needed",t.lookNeeded],["none",t.lookNone],["emergency",t.lookEmergency]])}
     {sel(t.fReassess,fReassess,setFReassess,[["due",t.due],["overdue",t.overdue],["none",t.notDue]])}
     {sel(t.fReady,fReady,setFReady,[["ready",t.ready_],["held",t.held]])}
    </div>
    <dl className={q.summary} aria-label={t.ready}>
     <div><dt>{x2.sWaiting}</dt><dd>{rows.length}</dd></div>
     <div data-tone={rows.some(r=>r.emergency||r.firstLook==="EMERGENCY")?"danger":undefined}><dt>{x2.sEmergency}</dt><dd>{rows.filter(r=>r.emergency||r.firstLook==="EMERGENCY").length}</dd></div>
     <div data-tone={Object.values(ann).some(a=>a.overdue)?"warning":undefined}><dt>{x2.sOverdue}</dt><dd>{Object.values(ann).filter(a=>a.overdue).length}</dd></div>
     <div data-tone={rows.some(r=>r.safetyHold||r.paused)?"warning":undefined}><dt>{x2.sHeld}</dt><dd>{rows.filter(r=>r.safetyHold||r.paused).length}</dd></div>
     <div><dt>{x2.sLongest}</dt><dd>{Object.values(ann).some(a=>a.waitSeconds!==null)?Math.floor(Math.max(...Object.values(ann).map(a=>a.waitSeconds??0))/60)+" min":"—"}</dd></div>
    </dl>
    <p ref={noteRef} tabIndex={-1} role="status" aria-live="polite" className={q.note}>{note}</p>
    <p className="syn-live-status">{visible.length} {t.results} · {t.nameNote}</p>
    <div className={q.table}><div className="syn-live-table-scroll"><table><caption className={q.srOnly}>{t.ready}</caption><thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.arrived}</th><th scope="col">{t.firstLook}</th><th scope="col">{c.column}</th><th scope="col">{t.acuity}</th><th scope="col">{extra[locale].wait}</th><th scope="col">{t.reassess}</th><th scope="col">{t.stage}</th><th scope="col">{t.station}</th><th scope="col">{t.assigned}</th>{s1&&<th scope="col">{t.actions}</th>}</tr></thead>
     <tbody>{visible.length?visible.map(r=><tr key={r.caseId} data-emergency={r.emergency||r.firstLook==="EMERGENCY"||undefined} data-focused={focusedCaseId===r.caseId||undefined} onClick={()=>setFocusedCaseId(r.caseId)}><th scope="row">{banners(r)}{who(r)}</th><td><time dateTime={r.arrivedAt}>{showTime(r.arrivedAt)}</time></td><td>{look(r)}</td><td>{payment(r)}</td><td>{priorityOf(r)??x2.notAnnotated}</td><td>{wait(ann[r.caseId])}</td><td>{due(ann[r.caseId])}</td><td>{stateLabel(r.stage,locale)}</td><td>{stationName(r.station)}</td><td>{r.assignee?t.yes:t.noneAssigned}</td>{s1&&<td>{rowActions(r)}</td>}</tr>):<tr><td colSpan={s1?11:10}>{rows.length?t.noMatch:t.noRows}</td></tr>}</tbody></table></div></div>
    <ul className={q.cards} aria-label={t.ready}>{visible.length?visible.map(r=><li key={r.caseId} className={q.card} data-emergency={r.emergency||r.firstLook==="EMERGENCY"||undefined} data-focused={focusedCaseId===r.caseId||undefined} onClick={()=>setFocusedCaseId(r.caseId)}>{banners(r)}<h3>{who(r)}</h3><dl>
     <dt>{t.acuity}</dt><dd>{priorityOf(r)??x2.notAnnotated}</dd><dt>{extra[locale].wait}</dt><dd>{wait(ann[r.caseId])}</dd><dt>{t.arrived}</dt><dd><time dateTime={r.arrivedAt}>{showTime(r.arrivedAt)}</time></dd>
     <dt>{t.firstLook}</dt><dd>{look(r)}</dd><dt>{c.column}</dt><dd>{payment(r)}</dd><dt>{t.reassess}</dt><dd>{due(ann[r.caseId])}</dd><dt>{t.stage}</dt><dd>{stateLabel(r.stage,locale)}</dd><dt>{t.station}</dt><dd>{stationName(r.station)}</dd><dt>{t.assigned}</dt><dd>{r.assignee?t.yes:t.noneAssigned}</dd></dl>{rowActions(r)}</li>):<li>{rows.length?t.noMatch:t.noRows}</li>}</ul>
   </>}
   {s1&&<dialog ref={dialogRef} className={q.dialog} aria-labelledby="triage-row-dialog" onClose={()=>setPending(null)}>
    {pending&&<form method="dialog" onSubmit={e=>{e.preventDefault();confirmPending();}}>
     <h2 id="triage-row-dialog">{pending.kind==="lookE"?t.dialogLook:t.dialogEnq} · {t.position} {position(pending.row)}</h2>
     {pending.kind==="lookE"&&<label className={q.field}>{c.reason}<input type="text" required maxLength={500} autoComplete="off" value={reason} onChange={e=>setReason(e.target.value)}/></label>}
     {pending.kind==="enq"&&(stationsState==="ready"?<label className={q.field}>{t.enqueueStation}<select required value={queueStation} onChange={e=>setQueueStation(e.target.value)}><option value="">{t.pickStation}</option>{stationList.map(s=><option key={s.id} value={s.id}>{stationName(s.id)}</option>)}</select></label>:<p className={q.stationsEmpty} role="status">{stationsState==="loading"?t.stationsLoading:t.noStations}</p>)}
     <div className={q.actions}><button type="submit" className={q.primary} disabled={pending.kind==="lookE"?!reason.trim():!uuid.test(enqueueTo)}><Check className="icon-md" aria-hidden="true"/>{t.confirm}</button><button type="button" className={act.secondary} onClick={()=>setPending(null)}><X className="icon-md" aria-hidden="true"/>{t.cancel}</button></div>
    </form>}
   </dialog>}
  </section>
 </section>;
}
