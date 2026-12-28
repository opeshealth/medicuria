"use client";
import {DeceasedNote} from "../registry/DeathMark";
import {CaseDeceased} from "./CaseDeceased";
import {nameAndDeath} from "../../lib/registry/deceased-words";
import {SIGN_IN_AGAIN,stayOpen} from "../../lib/ui/forget-on-new-person";
import {shortCode} from "../../lib/registry/patient-number.mjs";
import {stateLabel} from "../../lib/clinical/server-message";
import {PAYMENT_REFUSALS,UNPAID_WHY} from "../../lib/payment-state";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showDate,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OperativeSummary} from "../signing/OperativeSummary";
import {OutsideShell} from "../app-shell/ShellControls";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {colleague,staffName,useStaffNames} from "../notes/use-staff-names";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import workstationCatalog from "../../lib/app-shell/catalog.json";
import {useCallback,useEffect,useRef,useState} from "react";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../lib/allergies/allergy-reading.mjs";
import {identityShown,usePatientCards} from "./usePatientCards";
import {M14ConfigPanel} from "./M14ConfigPanel";
import {NowInput} from "./NowInput";
import {ListStartInput} from "./ListStartInput";
import {Ban,CalendarCheck,CalendarPlus,Check,CheckCheck,ClipboardCheck,FileText,FolderOpen,History,LayoutDashboard,Play,Plus,Printer,Scissors,Send,Settings,ShieldAlert,ShieldCheck,Activity,BedDouble,X,Bed,Calendar,ChartLine,Users,FlaskConical,Syringe} from "lucide-react";
import type {FormEvent,ReactNode} from "react";
import {FacilityDateTimeInput,StaffPicker,StateMessage,useInFrontAwareConfirm,facilityInputToIso,getFacilityZoneLabel} from "../dashboards/kit";
import {PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {TheatreDrawnHome} from "./TheatreDrawn";
import {TheatreShell} from "./TheatreShell";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {uuid} from "../../lib/clinical-bff";
import {answerCode,sameCommand} from "../../lib/answer-lost";
import {mayRead,useMayRead,useModuleOn} from "../../lib/app-shell/viewer-access";
import {paperTable,printNurse,type NursePaper} from "../nursing/NursePrintSheet";
import type {Cell,Section} from "../print/print-doc";
import {anaesthesiaPart,assessmentPart,consentPart} from "./theatre-papers";
import {fetchTwice,get} from "./theatre-data";
import {Card,Chips,Empty,Head,Line,Pill,Table as DTable,type PillTone} from "../drawn-work/DrawnWork";
import {DrawnDialog,Kv,PTabs,Profile,Stack,Timeline,type L} from "../drawn-work/DrawnKit";
import {w13} from "../drawn-work/words13";
import {STRINGS,SBAR,LATERALITY,PRIORITY,STATES,LoadFence,activeOf,configKindLabel,detailMatches,errorKind,errorText,intentKeys,itemsForPhase,missingConfig,operativeSummaryPrintPath,pendingItems,theatreCases,toInstant,validBookingInput}
 from "../../lib/surgery-and-theatre/theatre-workflow";
import type {CaseRow,ConfigRow,Details,Locale,Row,ScreenId} from "../../lib/surgery-and-theatre/theatre-workflow";

/**
 * M14 surgery workbench for screens M14-S01..S06, in the layout of 13-theatre.html: a drawn list, and one case opened as a drawn record page with
 * its tabs (Summary, Before theatre, WHO checklist, Anaesthesia, Operation record, Recovery, Documents, History).
 * Built at the product owner's direction (source unknown, Issue #71; awaiting independent review). M14 stays a gated module.
 * Every call is a same-origin request through the operations proxy, which decides who may do what; the screen only shows what it returns. Nothing clinical is pre-filled: checklist items, fields, criteria, rooms, destinations and procedures
 * come from approved facility configuration, and a screen whose configuration is missing is disabled with an explicit message.
 */
type Phase="loading"|"ready"|"forbidden"|"unauth"|"unavailable";
type Subject={patientRef?:unknown;procedureCode?:unknown};
const URGENCY=["EMERGENCY","URGENT","ELECTIVE"];
/** Words this screen needs beyond the shared theatre dictionary. */
const WORDS={
 en:{signIn:"Sign in to continue.",signInLink:"Sign in",denied:"You do not have access to this screen. Ask your administrator.",
  unavailable:"The theatre list could not be loaded. Nothing was changed.",notAllowed:"You are not allowed to do this step.",
  setup:"This screen is not ready yet. In Theatre settings, one theatre nurse proposes the entries and another theatre nurse approves them. Still missing:",all:"All",nameMissing:"Name not available",countOne:"Write the count of at least one item: what was counted first, and at closing.",
  surgeon:"Surgeon",staffMember:"Staff member",receiverOn:"Receiver on shift",close:"Close case",phases:"Safety checks",
  countBad:"The count does not match",countBadBody:"Check swabs, needles and instruments, then record a matching count before you close the case.",
  countOk:"Counts match. Items checked: ",idUnavailable:"Patient details unavailable — cannot confirm identity. Ask for access to the patient record, or check the patient's identity another way before going on.",
  idLoading:"Loading patient details…",configure:"Theatre configuration",recordPhase:"Record the answered items",waitingTitle:"Emergency exceptions waiting for a second person",notYet:"Not checked yet",pickOne:"Answer at least one item.",naNote:"Add a note for every item marked not applicable.",born:"Born",ageRecorded:"Recorded age",years:"yrs",record:"Record",external:"External reference",
  tabReadiness:"Readiness",tabAnaesthesia:"Anaesthesia",tabOperation:"Operation record",tabRecovery:"Recovery",caseTabs:"Case steps",
  back:"Back to the list",ownerHere:"This step is recorded on its own screen:",openThere:"Open it",readingCase:"Reading the case…",allergy:"Allergy",
  noConsent:"No consent proof on file.",teamNote:"The team is named on the operation record.",docPreview:"Print preview",none:"—"},
 fr:{signIn:"Connectez-vous pour continuer.",signInLink:"Se connecter",denied:"Vous n’avez pas accès à cet écran. Adressez-vous à votre administrateur.",
  unavailable:"La liste du bloc opératoire n’a pas pu être chargée. Rien n’a été modifié.",notAllowed:"Vous n’êtes pas autorisé à effectuer cette étape.",
  setup:"Cet écran n’est pas encore prêt. Dans les paramètres du bloc, un infirmier du bloc propose les éléments et un autre infirmier du bloc les approuve. Il manque encore :",all:"Tous",nameMissing:"Nom non disponible",countOne:"Écrivez le compte d’au moins un élément : le premier comptage, et celui de la fermeture.",
  surgeon:"Chirurgien",staffMember:"Membre du personnel",receiverOn:"Destinataire en poste",close:"Fermer le dossier",phases:"Contrôles de sécurité",
  countBad:"Le comptage ne concorde pas",countBadBody:"Vérifiez les compresses, les aiguilles et les instruments, puis enregistrez un comptage concordant avant de clôturer le dossier.",
  countOk:"Comptages concordants. Éléments vérifiés : ",idUnavailable:"Coordonnées du patient indisponibles — identité impossible à confirmer. Demandez l’accès au dossier du patient, ou vérifiez son identité autrement avant de continuer.",
  idLoading:"Chargement des coordonnées du patient…",configure:"Configuration du bloc opératoire",recordPhase:"Enregistrer les éléments renseignés",waitingTitle:"Exceptions d’urgence en attente d’une seconde personne",notYet:"Pas encore vérifié",pickOne:"Renseignez au moins un élément.",naNote:"Ajoutez une note pour chaque élément non applicable.",born:"Né(e) le",ageRecorded:"Âge enregistré",years:"ans",record:"Dossier",external:"Référence externe",
  tabReadiness:"Préparation",tabAnaesthesia:"Anesthésie",tabOperation:"Compte rendu opératoire",tabRecovery:"Réveil",caseTabs:"Étapes du dossier",
  back:"Retour à la liste",ownerHere:"Cette étape s’enregistre sur son propre écran :",openThere:"L’ouvrir",readingCase:"Lecture du dossier…",allergy:"Allergie",
  noConsent:"Aucune preuve de consentement au dossier.",teamNote:"L’équipe est nommée dans le compte rendu opératoire.",docPreview:"Aperçu avant impression",none:"—"},
} as const;
/** The case opened on one theatre screen stays open on the next one. Kept in memory only; a ?case= address opens it directly. */
let carried:{id:string;expires:number}|null=null;
/** What was just recorded, or what was refused, said once on the page the case moves on to. */
let saidNext:{kind:"ok"|"error";text:string}|null=null;
const base="/api/operations/proxy/M14/";
const surgeryModule=workstationCatalog.groups.flatMap(group=>group.modules).find(module=>module.id==="M14")!;
function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.slice("__Host-synq_ops_csrf=".length)):"";
}
/** One call to the theatre service. A refusal is thrown as an error with the service's code and status. */
async function call<T>(path:string,body?:unknown,signal?:AbortSignal):Promise<T>{
 // A save whose answer was lost may be saved: the page says that it is not known yet, and the next press is the same command (lib/answer-lost.ts).
 const method=body===undefined?"GET":"POST",sent=body===undefined?null:sameCommand("operations",method,"M14/"+path,body,"");
 const refused=(code:string)=>{const error=answerCode("operations",method,path,code);sent?.settle(error);return error;};
 const send=()=>fetch(base+path,{method,credentials:"same-origin",cache:"no-store",signal,
  headers:{Accept:"application/json",...(body===undefined?{}:{"Content-Type":"application/json","x-synq-ops-csrf":csrf()})},
  ...(body===undefined?{}:{body:JSON.stringify(sent?sent.command.body:body)})});
 const res=sent?await send().catch(()=>{throw Object.assign(new Error(refused("operations_unavailable")),{status:0});}):await fetchTwice(send,signal);
 let value:unknown=null;
 try{value=await res.json();}catch{/* handled below */}
 if(!res.ok){
  const code=value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable";
  throw Object.assign(new Error(refused(code)),{status:res.status});
 }
 sent?.settle(null);return value as T;
}
/** The six lines of the ward's drawn "Before theatre" form, as M14WardLinkService.TICKS names them. */
const WARD_TICKS=["nameBand","consentSigned","siteMarked","allergiesWritten","jewelleryRemoved","vitalsTaken"] as const;
/** The ward preparations the case details carry (M14Service.details "wardPreparation"); empty when an older service leaves it out. */
const wardPrep=(d:object):Record<string,unknown>[]=>{const v=(d as {wardPreparation?:unknown}).wardPreparation;return Array.isArray(v)?v as Record<string,unknown>[]:[];};
const s=(v:unknown)=>v===null||v===undefined||v===""?"—":String(v);
const when=(v:unknown)=>typeof v==="string"&&!Number.isNaN(new Date(v).getTime())?showTime(v):"—";
const askedCase=()=>{if(typeof window==="undefined")return "";const v=new URLSearchParams(fullAddress().search).get("case")??"";return uuid.test(v)?v.toLowerCase():"";};
const OWN_TAB:Record<ScreenId,string>={"M14-S01":"summary","M14-S02":"summary","M14-S03":"pre","M14-S04":"anaes","M14-S05":"op","M14-S06":"rec"};
const CASE_TABS:[string,string,typeof Check][]=[["summary","Summary",LayoutDashboard],["pre","Before theatre",ClipboardCheck],["who","WHO checklist",ShieldCheck],["anaes","Anaesthesia",Activity],["op","Operation record",Scissors],["rec","Recovery",BedDouble],["docs","Documents",FileText],["history","History",History]];
/** The screen that records each tab (its forms live there); the other screens show the tab read-only and link to it. */
const TAB_OWNER:Record<string,ScreenId>={pre:"M14-S03",who:"M14-S03",anaes:"M14-S04",op:"M14-S05",rec:"M14-S06"};
const tone=(st:string):PillTone=>st==="OK"||st==="COMPLETE"?"done":"waiting";

/** The viewer's job in drawing 13 (13-theatre.html can()): chooses which Summary "Next action" buttons are offered. Offers only; the service still decides. */
import {theatreViewerRole,type TheatreViewerRole} from "./viewer-role";
import {CaseSterileSets} from "./CaseSterileSets";
import {CasePatientSteps} from "./CasePatientSteps";
import {ListButtons} from "../drawn-support/ListButtons";
import {CaseImplants,CaseIncidents,CaseTimesCard,type CaseTimes} from "./CaseIncidentsImplants";
import {useCssd,useM14Setting} from "./cssd-data";
import {TheatreCareView} from "./TheatreCare";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import {AssessmentCard,FinishOperation,MedicationCard,OperativeNoteCard,VitalsChart,type Assessment,type Medication} from "./PeriopCards";
export {theatreViewerRole,type TheatreViewerRole};
/**
 * The theatre screens M14, from request to recovery. Every step carries a command id that a repeat uses again; details that belong to another case
 * are not shown.
 */
export function M14Workbench({screen,locale:initial,viewerRole=null}:{screen:ScreenId;locale?:Locale;viewerRole?:TheatreViewerRole|null}){
 useFacilityProfile();
 const [locale,setLocale]=useShellLanguage(initial);const t=STRINGS[locale],x=WORDS[locale];
 const l:L=locale;const w=(k:string)=>w13(l,k);
 const router=useRouter();
 const [phase,setPhase]=useState<Phase>("loading");
 // Questions asked while a case is open use the case page's own bar (no stacked modal).
 const {ask:askConfirm,dialog,bridge}=useInFrontAwareConfirm(locale);
 // The surgeon and the theatre nurse read the anaesthesia chart (drawing 13); only the anaesthetist records in it.
 const mayChart=useMayRead("theatreAnaesthesiaEntry"),mayGive=useMayRead("theatreMedicineEntry");
 // The surgeon orders tests and medicines in the patient's record; the team in theatre asks the blood bank for blood.
 const mayOrder=useMayRead("labOrder")&&viewerRole==="surgeon",bloodOn=useModuleOn("M15"),mayBlood=useMayRead("bloodRequests")&&bloodOn&&(viewerRole==="surgeon"||viewerRole==="anaes"||viewerRole==="nurse");
 const staffList=useStaffNames();
 const [config,setConfig]=useState<ConfigRow[]>([]);
 const [status,setStatus]=useState<Record<string,number>|null>(null);
 const [cases,setCases]=useState<CaseRow[]>([]);
 const [tab,setTab]=useState("all");
 const [ctab,setCtab]=useState("");
 const [selectedCase,setSelectedId]=useState(()=>{const a=askedCase();return a||(carried&&carried.expires>=Date.now()?carried.id:"");});
 // The booking page has no case page of its own: a case opened elsewhere a moment ago never leaves it empty.
 const selected=screen==="M14-S02"?"":selectedCase;
 // SY-03: a changed selection clears the detail at once; only the reply for the case selected now is shown.
 const selectedRef=useRef(selected);
 const detailFence=useRef(new LoadFence());
 const setSelected=(id:string)=>{carried=id?{id,expires:Date.now()+300_000}:null;if(id!==selectedRef.current){detailFence.current.cancel();setDetails(null);setCtab("");}selectedRef.current=id;setSelectedId(id);};
 const [details,setDetails]=useState<Details|null>(null);
 // A link inside the app draws this page before the address bar follows, so the first look above can miss the case: it is asked for once more here.
 useEffect(()=>{const asked=askedCase();if(asked&&asked!==selectedRef.current)setSelected(asked);},[]);// eslint-disable-line react-hooks/exhaustive-deps
 const [notice,setNotice]=useState<{kind:"ok"|"error";text:string}|null>(null);
 const [busy,setBusy]=useState(false);
 /** The case refused as not paid, and the reason to go on. */
 const [unpaid,setUnpaid]=useState({id:"",why:""});
 // M14-S06 only. receiverOnly: the account may acknowledge handovers but has no access to the theatre record.
 const [incoming,setIncoming]=useState<Row[]>([]);
 const [receivers,setReceivers]=useState<Row[]|null>([]);
 const [patient,setPatient]=useState(""),[externalRef,setExternalRef]=useState(""),[external,setExternal]=useState(false);
 const [surgeonId,setSurgeonId]=useState(""),[teamStaffId,setTeamStaffId]=useState("");
 const caseSets=useCssd<unknown[]>(selected?"cases/"+encodeURIComponent(selected)+"/sets":null);
 const teamRoles=useM14Setting<{code:string;en:string;fr:string}[]>("theatre_team_roles"),scoreToLeave=useM14Setting<number>("theatre_recovery_score_to_leave");
 // Drawn "Consent given by" (V1315): the patient, or the next of kin whose name and relationship are then asked for.
 const [consentGiver,setConsentGiver]=useState<""|"PATIENT"|"NEXT_OF_KIN">("");
 const [eventKind,setEventKind]=useState("COUNT"),[scope,setScope]=useState("CONSENT"),[identity,setIdentity]=useState<Record<string,boolean>>({});
 const [receiverOnly,setReceiverOnly]=useState(false);
 const [bookOpen,setBookOpen]=useState(false);
 /** What the booking form holds, for the proposed start: a room the person chose, and the priority. Forgotten when the form closes. */
 const [roomChosen,setRoomChosen]=useState(""),[bookPriority,setBookPriority]=useState("");
 useEffect(()=>{if(!bookOpen){setRoomChosen("");setBookPriority("");}},[bookOpen]);
 /** The booking was opened from a call for an emergency caesarean: "emergency" is then chosen beforehand. Every other booking leaves the priority to the person. */
 const [fromCall,setFromCall]=useState(false);
 useEffect(()=>{if(!bookOpen)setFromCall(false);},[bookOpen]);
 // M14-S02: patients the emergency department or maternity sent to theatre (13-H4, 13-H11), waiting until the surgeon books the case.
 const [sentIn,setSentIn]=useState<Row[]|null>(null),[sentInMore,setSentInMore]=useState(false);
 /** Parts of the page that gave no answer: the rest is shown, and the page says what is missing. */
 const [partUnread,setPartUnread]=useState(false);
 const mayBook=useMayRead("theatreBook");
 // The request a booking answers; once the case exists the request is ended with it, so it leaves the waiting list.
 const [fromRequest,setFromRequest]=useState<{id:string}|null>(null);
 const [closing,setClosing]=useState<string>("");
 // A form in front opens without the message of an earlier step; its own refusal is then said inside it (inFront below).
 useEffect(()=>{if(bookOpen||closing)setNotice(null);},[bookOpen,closing]);

 const fail=useCallback((e:unknown)=>{
  const k=errorKind(e);
  if(k==="forbidden")setNotice({kind:"error",text:x.notAllowed});
  else if(k==="unauthenticated"){setPhase(stayOpen("ready","unauth"));setNotice({kind:"error",text:SIGN_IN_AGAIN[locale==="fr"?"fr":"en"]});}
  else setNotice({kind:"error",text:e instanceof Error&&e.message!=="operations_unavailable"?errorText(e.message,locale,{n:scoreToLeave}):t.unavailable});
 },[locale,t,x]);
 // A refresh after a command keeps the screen mounted, so a refused or partial step never wipes what was typed elsewhere.
 const loadAll=useCallback(async(quiet?:boolean)=>{
  if(quiet!==true)setPhase("loading");
  let unread=false;
  // One list that is refused is left out; one that gives no answer is said, and never closes the whole page.
  const part=(e:unknown)=>{const k=errorKind(e);if(k==="unauthenticated")throw e;if(k!=="forbidden")unread=true;return null;};
  const optional=(path:string)=>call<Row[]>(path).catch(part);
  let mine:Row[]|null=null;
  try{
   // Only what this job may read is asked. Without the theatre record, a person who receives patients keeps the handovers; anyone else is told.
   const record=mayRead("theatre");
   if(!record&&screen!=="M14-S06"){setPhase("forbidden");return;}
   if(screen==="M14-S02"){
    // Read for anyone allowed to book; refused (no right) leaves the list hidden, never an error on the screen.
    const waitingRequests=mayRead("theatreBook")?await call<{items:Row[];truncated:boolean}>("theatre-requests").catch(part):null;
    if(waitingRequests||!unread){setSentIn(waitingRequests?waitingRequests.items:null);setSentInMore(waitingRequests?.truncated===true);}
   }
   if(screen==="M14-S06"){
    // Who hands over may also be the receiver, where the hospital lets one person do both: their own list is read too.
    const [inbox,staff]=await Promise.all([mayRead("theatreIncoming")||mayRead("theatreReceivers")?optional("handovers/incoming"):null,mayRead("theatreReceivers")?optional("handovers/receivers"):null]);
    mine=inbox;if(inbox||!unread)setIncoming(inbox??[]);if(staff||!unread)setReceivers(staff);
   }
   setPartUnread(unread);
   if(!record){if(!mine&&unread){if(quiet!==true)setPhase("unavailable");return;}setReceiverOnly(!!mine);setPhase(mine?"ready":"forbidden");return;}
   const [c,st,list]=await Promise.all([call<ConfigRow[]>("config"),call<Record<string,number>>("config/status"),
    theatreCases(path=>call<CaseRow[]>(path))]);
   setConfig(c);setStatus(st);setCases(list);setReceiverOnly(false);setPhase("ready");
  }catch(e){const k=errorKind(e);
   if(k==="forbidden"&&mine){setReceiverOnly(true);setPhase("ready");return;}
   // A background refresh that fails for a passing reason keeps the list on screen; the next one tries again.
   if(quiet===true&&k!=="forbidden"&&k!=="unauthenticated")return;
   setPhase(k==="forbidden"?"forbidden":k==="unauthenticated"?stayOpen("ready","unauth"):"unavailable");}
 },[screen]);
 const loadDetails=useCallback(async(id:string)=>{
  const read=detailFence.current.begin();
  if(!id){setDetails(null);return;}
  try{
   const found=await call<Details>("cases/"+id,undefined,read.signal);
   // A reply for another case, or one that arrives after the selection changed, is dropped.
   if(!read.current()||id!==selectedRef.current)return;
   setDetails(detailMatches(found,id)?found:null);
  }catch(e){if(!read.current()||id!==selectedRef.current)return;setDetails(null);fail(e);}
 },[fail]);
 useEffect(()=>{loadAll();},[loadAll]);
 useEffect(()=>{setIdentity({});},[selected]);
 useEffect(()=>{if(saidNext){setCtab("");setNotice(saidNext);saidNext=null;}},[screen]);
 /** After the start the case is worked on the operation page: it opens there by itself, and says what was saved. */
 const openOn=(id:ScreenId,caseId:string)=>{carried={id:caseId,expires:Date.now()+300_000};router.push(screenPath(id)+"?case="+caseId);};
 const goOn=(id:ScreenId)=>()=>{saidNext={kind:"ok",text:t.done};openOn(id,selected);};
 useEffect(()=>{selectedRef.current=selected;void loadDetails(selected);},[selected,loadDetails]);
 useEffect(()=>()=>detailFence.current.cancel(),[]);
 // R-W3-06: exceptions waiting for a second person, across the open emergency cases (no list route exists, so each case is read).
 const [waiting,setWaiting]=useState<{caseId:string;patientRef:string;procedureCode:string;exceptions:Row[]}[]|null>(null);
 const emergencyKey=screen==="M14-S03"?cases.filter(c=>c.priority==="EMERGENCY"&&["BOOKED","PRE_OP_VERIFIED","IN_PROCEDURE","RECOVERY"].includes(c.state)).map(c=>c.caseId+":"+c.version).sort().join(","):"";
 useEffect(()=>{
  if(!emergencyKey){setWaiting(screen==="M14-S03"?[]:null);return;}
  const controller=new AbortController();
  void (async()=>{
   const out:{caseId:string;patientRef:string;procedureCode:string;exceptions:Row[]}[]=[];
   for(const entry of emergencyKey.split(",").slice(0,25)){
    const id=entry.split(":")[0];
    try{const d=await call<Details>("cases/"+id,undefined,controller.signal);if(!detailMatches(d,id))continue;
     const pending=(d.exceptions||[]).filter(e=>!e.approvedBy);
     if(pending.length)out.push({caseId:id,patientRef:String(d.case.patientRef??""),procedureCode:String(d.case.procedureCode??""),exceptions:pending});}
    catch{if(controller.signal.aborted)return;}
   }
   if(!controller.signal.aborted)setWaiting(out);
  })();
  return()=>controller.abort();
 },[emergencyKey,screen,cases]);
 // R-W3-08: the open case is refreshed too, so checklist and counts recorded by others appear.
 useAutoRefresh(()=>{if(!busy){void loadAll(true);if(selectedRef.current)void loadDetails(selectedRef.current);}},phase==="ready");

 const identities=usePatientIdentities([...cases.map(c=>c.patientRef),...incoming.map(h=>String(h.patientRef??"")),...(sentIn??[]).map(r=>String(r.patientRef??""))]);
 const caseRow=details?details.case as unknown as CaseRow:null;
 // Hospital setting theatre_readiness_check (V1328, on by default). Off: the theatre nurse or the surgeon marks the case ready alone.
 const readinessAsked=details?.readinessCheckRequired!==false;
 /** False only when the service said this job may not: an older service says nothing, and its refusal is shown as before. */
 const may=(step:string)=>details?.may?.[step]!==false;
 // A patient handed over from the page before opens the booking already chosen, on their own waiting request when they have one.
 const taken=useRef(false);
 useEffect(()=>{
  if(screen!=="M14-S02"||phase!=="ready"||taken.current)return;
  taken.current=true;
  const handed=takeActivePatient()?.patient,asks=new URLSearchParams(fullAddress().search);
  // "Book a procedure" on the home asks for the form itself, not for this list.
  if(!handed){if(asks.get("book")==="1"&&mayBook)setBookOpen(true);return;}
  if(!mayBook)return;
  const request=(sentIn??[]).find(r=>String(r.patientRef??"").toLowerCase()===handed);
  setPatient(handed);setExternal(false);setExternalRef("");setFromRequest(request?{id:String(request.requestId)}:null);setFromCall(asks.get("urgent")==="1");setBookOpen(true);
 },[screen,phase,sentIn]);
 const cards=usePatientCards([...(caseRow?[String(caseRow.patientRef)]:[]),...incoming.map(h=>String(h.patientRef??""))]);
 const caseRef=caseRow?String(caseRow.patientRef):"";
 const caseAllergy=usePatientAllergyStatus(uuid.test(caseRef)?caseRef:null,locale);
 // One command id per user intent: a retry of the same step with the same inputs reuses it (W3-08).
 const intents=useRef(intentKeys());
 // The time of an anaesthesia note is taken once for the same words: a retry after a lost answer sends the same note, not a second one.
 const noteAt=useRef({sig:"",at:""});
 // The menu entry "Theatre settings" opens this page with ?view=settings: a query, unlike a #, reaches the server, so the right menu line is lit from
 // the start. Pressed again on the open page the address does not change, so the press itself is listened to. An old bookmark with the # still works.
 const [configOpen,setConfigOpen]=useState(false);
 useEffect(()=>{
  const show=()=>{setConfigOpen(true);window.requestAnimationFrame(()=>document.getElementById("theatre-configuration")?.scrollIntoView({block:"start"}));};
  const check=()=>{if(new URLSearchParams(window.location.search).get("view")==="settings"||window.location.hash==="#theatre-configuration")show();};
  const pressed=(event:Event)=>{if(/\/theatre-schedule\?view=settings$/.test(String((event as CustomEvent<unknown>).detail)))show();};
  check();window.addEventListener("hashchange",check);window.addEventListener("medicuria:navigation-intent",pressed);
  return()=>{window.removeEventListener("hashchange",check);window.removeEventListener("medicuria:navigation-intent",pressed);};
 },[phase]);
 const who=(ref:unknown)=>{const id=String(ref??"");if(!uuid.test(id))return s(ref);return identities[id]?.name?patientLabel(identities[id],locale):x.nameMissing;};
 // A surgeon who books is the surgeon of the case until another name is chosen: filled in once for each opening, so it can be emptied.
 const me=useCurrentStaff(),ownName=useRef(false);const iAmListed=viewerRole==="surgeon"&&!!me&&!!colleague(staffList,me);
 useEffect(()=>{if(!bookOpen){ownName.current=false;return;}if(iAmListed&&me&&!ownName.current){ownName.current=true;setSurgeonId(v=>v||me);}},[bookOpen,iAmListed,me]);
 const staff=(id:unknown)=>typeof id==="string"&&id?colleague(staffList,id)?.displayName??x.nameMissing:"—";
 /** The handover keeps the receiver's name beside the staff record; it comes from the staff list, nobody types it. While the name is not known the staff
  *  reference is kept: it leads to the person, words such as "Name not available" do not. */
 const receiverName=(id:unknown)=>staffName(staffList,typeof id==="string"?id:null,l);
 /** The receiver of a handover: the name known now, then the words kept with the handover (an older one may hold "Name not available"). */
 const receiverOf=(h:Row)=>colleague(staffList,typeof h.receiverId==="string"?h.receiverId:null)?.displayName??s(h.receiverName);
 const opt=(c:ConfigRow)=>locale==="fr"?c.labelFr:c.labelEn;
 const label=(kind:string,code:unknown)=>{const c=config.find(x=>x.kind===kind&&x.code===code);return c?(locale==="fr"?c.labelFr:c.labelEn):s(code);};
 const state=(v:unknown)=>v===null||v===undefined||v===""?"—":stateLabel(String(v),locale);
 const choose=<option value="">{t.select}</option>;
 const goOnUnpaid=unpaid.id===selected&&unpaid.why.trim()?{paymentOverrideReason:unpaid.why.trim()}:{};
 const missing=receiverOnly?[]:missingConfig(screen,status);
 const disabled=busy||missing.length>0;
 const act=async(path:string,body:Record<string,unknown>,after?:(reply:unknown)=>void)=>{
  setBusy(true);setNotice(null);
  const intent=intents.current.key(path,body);
  try{
   const reply=await call(path,{...body,commandId:intent.key});
   intents.current.done(intent.sig);
   setNotice({kind:"ok",text:t.done});after?.(reply);
  }catch(e){if(e instanceof Error&&PAYMENT_REFUSALS[e.message]){const id=selectedRef.current;setUnpaid(u=>({id,why:u.id===id?u.why:""}));}fail(e);setBusy(false);return;}
  // Recorded once the service confirmed it; a failed refresh is not reported as a failed save.
  try{await loadAll(true);await loadDetails(selectedRef.current);}catch{/* the screen keeps its read-failure state */}
  finally{setBusy(false);}
 };
 /** Records several checklist answers in order; stops at the first refusal so nothing after it is sent. Each keeps its own intent id. */
 /** saved: told after each answer the service has taken, so the form can empty it: a second press after a refusal then sends only the rest. */
 const recordMany=async(path:string,bodies:Record<string,unknown>[],after?:()=>void,saved?:(body:Record<string,unknown>)=>void)=>{
  setBusy(true);setNotice(null);
  let recorded=0;
  try{
   for(const body of bodies){const intent=intents.current.key(path,body);await call(path,{...body,commandId:intent.key});intents.current.done(intent.sig);recorded++;saved?.(body);}
   setNotice({kind:"ok",text:t.done});after?.();
  }catch(e){
   fail(e);
   // Say how many answers were recorded before the refusal, so the saved ones are not entered again.
   if(recorded>0)setNotice(n=>({kind:"error",text:(n?.text?n.text+" ":"")+(locale==="fr"?`${recorded} sur ${bodies.length} réponses enregistrées.`:`${recorded} of ${bodies.length} answers recorded.`)}));
  }
  finally{try{await loadAll(true);await loadDetails(selectedRef.current);}catch{/* the screen keeps its read-failure state */}setBusy(false);}
 };
 /** Room and time of a case from a form. An empty end takes the procedure's usual minutes ("Usual minutes", V1072); only an emergency starts in the past. */
 const slot=(f:FormData,procedureCode:unknown,priority:unknown):{roomCode:string;scheduledStart:string;scheduledEnd:string}|{refused:string}=>{
  const at=(name:string)=>{const v=String(f.get(name)||"");return facilityInputToIso(v)||toInstant(v);};
  const a=at("start"),usual=(config.find(p=>p.kind==="PROCEDURE"&&p.code===procedureCode) as {usualMinutes?:number|null}|undefined)?.usualMinutes;
  const b=at("end")||(a&&usual?new Date(new Date(a).getTime()+usual*60000).toISOString():null);
  if(!a||!b||b<=a)return {refused:errorText("invalid_time",locale)};
  if(priority!=="EMERGENCY"&&new Date(a).getTime()<Date.now()-300000)return {refused:w("The date is past.")};
  const room=String(f.get("room")||"");
  return room?{roomCode:room,scheduledStart:a,scheduledEnd:b}:{refused:locale==="fr"?"Choisissez la salle.":"Choose the room."};
 };
 /**
  * One booking form: the case, the waiting request it answers, and its room and time. The case then opens on its next step. A room that is taken does not
  * lose the booking: the case opens where another time is given, with the reason.
  */
 const book=async(input:Record<string,unknown>,place:Record<string,unknown>|null,request:string|null,clear:()=>void)=>{
  setBusy(true);setNotice(null);
  const send=async(path:string,body:Record<string,unknown>)=>{const intent=intents.current.key(path,body);const reply=await call<{caseId?:string;version?:number}|null>(path,{...body,commandId:intent.key});return {reply,sig:intent.sig};};
  let caseId="";
  try{
   const booked=await send("cases",input);caseId=String(booked.reply?.caseId??"");intents.current.done(booked.sig);
   if(!caseId)throw new Error("operations_unavailable");
   let refused="";
   const step=async(run:()=>Promise<unknown>)=>{try{await run();}catch(e){refused=errorText(e instanceof Error?e.message:"operations_unavailable",locale);}};
   // The request leaves the waiting list with the new case (same patient; the service checks it).
   if(request)await step(()=>send("theatre-requests/"+request+"/close",{caseId}));
   // The booking itself is saved; the room and time may belong to another person.
   let othersStep=false;
   const before=refused;if(place)await step(()=>send("cases/"+caseId+"/schedule",{...place,expectedVersion:booked.reply?.version??1}).catch((e:unknown)=>{othersStep=errorKind(e)==="forbidden";throw e;}));
   if(othersStep)refused=locale==="fr"?"L’opération est enregistrée, sans salle ni heure : c’est le chirurgien de l’opération qui les donne.":"The operation is booked, without a room or a time: the surgeon of the operation gives them.";
   clear();
   saidNext=refused?{kind:"error",text:refused}:{kind:"ok",text:t.done};
   // With its room and time the next step is the consent; without them it is the room and time.
   openOn(place&&refused===before?"M14-S03":"M14-S01",caseId);
  }catch(e){fail(e);}
  finally{setBusy(false);}
 };
 const form=(handler:(f:FormData,reset:()=>void,empty:(...names:string[])=>void)=>void)=>(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const el=e.currentTarget;if(!el.reportValidity())return;handler(new FormData(el),()=>el.reset(),
   (...names)=>{for(const n of names){const c=el.elements.namedItem(n);if(c&&"value" in c)c.value="";}});
 };
 // Every confirmation names the patient and the procedure it applies to.
 const ask=(title:string,body:string,run:()=>Promise<void>,subject:Subject|null=caseRow,danger=false)=>{
  void askConfirm({title,message:(subject?label("PROCEDURE",subject.procedureCode)+". ":"")+body,patientName:subject?who(subject.patientRef):undefined,
   confirmLabel:t.confirm,cancelLabel:t.cancel,tone:danger?"danger":"primary"}).then(ok=>{if(ok)void run();});
 };
 const V=caseRow?Number(caseRow.version):0;

 // ---- the drawn building blocks of this screen ----
 const F=(name:string,control:ReactNode,wide?:boolean,hint?:string)=><label key={name} className={wide?"w":undefined}><span>{name}</span>{control}{hint?<small>{hint}</small>:null}</label>;
 const chk=(name:string,checked:boolean,onChange:(v:boolean)=>void)=><label className="chk w"><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/> {name}</label>;
 const fields=(children:ReactNode,note?:ReactNode)=><>{note?<p className="fnote" role="status">{note}</p>:null}<div className="cx-fields">{children}</div></>;
 const submit=(text:string,icon:ReactNode,off:boolean,supporting?:boolean)=><div className="cx-row"><button type="submit" className={(supporting?"button-secondary":"button-primary")+" b"} disabled={off||busy}>{icon}<span>{busy?t.busy:text}</span></button></div>;
 const section=(title:string,children:ReactNode,id?:string)=><Card id={id??"m14-"+title.replace(/\W+/g,"-")} title={title}>{children}</Card>;
 const tbl=(caption:string,head:string[],rows:ReactNode[][],empty:string)=>rows.length===0?<Empty>{empty}</Empty>:<DTable caption={caption} cols={head} rows={rows.map((r,i)=>({key:String(i),cells:r}))}/>;
 const pill=(st:unknown)=><Pill tone={st==="PRE_OP_VERIFIED"?"done":st==="IN_PROCEDURE"?"info":st==="COMPLETED"?"done":st==="CANCELLED"?"idle":"waiting"}>{state(st)}</Pill>;

 const worklist=(states:readonly string[])=>{
  if(selected!=="")return null;
  const inStep=cases.filter(c=>states.includes(c.state));
  const tabs=[{key:"all",label:x.all,count:inStep.length},...states.map(k=>({key:k as string,label:state(k),count:inStep.filter(c=>c.state===k).length}))];
  const active=states.includes(tab)?tab:"all";
  const shown=(active==="all"?inStep:inStep.filter(c=>c.state===active)).sort((p,q)=>URGENCY.indexOf(p.priority)-URGENCY.indexOf(q.priority)||String(p.scheduledStart??"9").localeCompare(String(q.scheduledStart??"9")));
  return <section className="cx-card" aria-label={t.worklist}>
   <div className="ch"><h2>{t.worklist}</h2><div className="cx-row"><ListButtons l={l} file="theatre-cases" title={["Theatre cases","Cas du bloc"]} cols={[["Patient","Patient"],["Procedure","Acte"],["Room","Salle"],["Start","Début"],["Priority","Priorité"],["State","État"]]}
    rows={shown.map(c=>[nameAndDeath(who(c.patientRef),c,l),label("PROCEDURE",c.procedureCode)+" · "+state(c.laterality),c.roomCode?label("ROOM",c.roomCode):"—",when(c.scheduledStart),state(c.priority),state(c.state)])}/></div></div>
   <Chips label={t.worklist} items={tabs} active={active} onChange={setTab}/>
   {shown.length===0?<Empty>{t.noCases}</Empty>:<DTable caption={t.worklist} cols={[t.patient,t.procedure,t.room,t.start,t.priority,t.state,""]} rows={shown.map(c=>({key:c.caseId,urgent:c.priority==="EMERGENCY",cells:[
    <><b>{who(c.patientRef)}</b><CaseDeceased of={c} lang={l}/></>,<>{label("PROCEDURE",c.procedureCode)} · {state(c.laterality)}</>,c.roomCode?label("ROOM",c.roomCode):"—",when(c.scheduledStart),
    <Pill key="pr" tone={c.priority==="EMERGENCY"?"critical":c.priority==="URGENT"?"urgent":"idle"}>{state(c.priority)}</Pill>,<>{pill(c.state)}{waitsForTime(c.displacedAt)}</>,
    <button key="o" className="button-secondary b" type="button" onClick={()=>screen==="M14-S02"?openOn("M14-S01",c.caseId):setSelected(c.caseId)}><FolderOpen aria-hidden="true"/><span>{w("Open")}</span></button>]}))}/>}
  </section>;
 };
/** Drawn card "Handed over" of Recovery and handover: a case is completed by the recorded handover, so the completed cases are the ones handed over. */
 const handedOver=()=>{
  if(selected!=="")return null;
  const done=cases.filter(c=>c.state==="COMPLETED").sort((p,q)=>String(q.scheduledStart??"").localeCompare(String(p.scheduledStart??"")));
  return <section className="cx-card" aria-label={w("Handed over")} data-theatre-handed-over="">
   <div className="ch"><h2>{w("Handed over")}</h2></div>
   {done.length===0?<Empty>{t.noCases}</Empty>:<DTable caption={w("Handed over")} cols={[t.patient,t.procedure,t.room,t.start,t.priority,t.state,""]} rows={done.map(c=>({key:c.caseId,cells:[
    <><b>{who(c.patientRef)}</b><CaseDeceased of={c} lang={l}/></>,<>{label("PROCEDURE",c.procedureCode)} · {state(c.laterality)}</>,c.roomCode?label("ROOM",c.roomCode):"—",when(c.scheduledStart),
    <Pill key="pr" tone={c.priority==="EMERGENCY"?"critical":c.priority==="URGENT"?"urgent":"idle"}>{state(c.priority)}</Pill>,pill(c.state),
    <button key="o" className="button-secondary b" type="button" onClick={()=>setSelected(c.caseId)}><FolderOpen aria-hidden="true"/><span>{w("Open")}</span></button>]}))}/>}
  </section>;
 };
 /** Name, date of birth or recorded age and record number, or a blocking message when they cannot be shown. */
 const idDetails=(ref:unknown)=>{
  const card=cards[String(ref??"")];
  if(identityShown(card))return <p className="fnote"><strong>{card.name}</strong> · {card.dob?x.born+" "+showDate(card.dob,l,"UTC"):x.ageRecorded+": "+card.age+" "+x.years} · {x.record} {card.record}</p>;
  if(card?.state==="loading")return <StateMessage kind="loading" message={x.idLoading}/>;
  return <div role="alert"><StateMessage kind="error" message={x.idUnavailable}/></div>;
 };
 const idOk=(ref:unknown)=>identityShown(cards[String(ref??"")]);
 // checklist block for one phase: items come ONLY from approved configuration
 // The case state in which each WHO phase is recorded (V082 m14_checklist_guard).
 const PHASE_STATE={SIGN_IN:"BOOKED",TIME_OUT:"PRE_OP_VERIFIED",SIGN_OUT:"IN_PROCEDURE"} as const;
 const checklist=(ph:"SIGN_IN"|"TIME_OUT"|"SIGN_OUT")=>{
  if(!details)return null;
  const all=itemsForPhase(config,ph),todo=pendingItems(config,details.checklist,ph);
  const st=details.phaseStatus[ph];
  return <Card id={"ph-"+ph} title={t["phase"+ph]} actions={<Pill tone={tone(st)}>{t.phaseStatus}: {t["status"+st]||state(st)}</Pill>}>
   {all.length===0&&<StateMessage kind="unavailable" message={t.statusNOT_CONFIGURED}/>}
   {tbl(t["phase"+ph],[t.item,t.result,t.note,t.observedAt],details.checklist.filter(r=>r.phase===ph).map(r=>[label("CHECKLIST_ITEM",r.itemCode),state(r.result),s(r.note),when(r.recordedAt)]),t.none)}
   {/* AC-03: the whole phase on one page; every item answered here is recorded with one action, in the configured order. */}
   {todo.length>0&&may("checklist")&&<form className="cx-form" noValidate onSubmit={form((f,reset)=>{
     const bodies=todo.map(c=>({phase:ph,itemCode:c.code,result:String(f.get("r-"+c.code)||""),note:String(f.get("n-"+c.code)||"").trim()||undefined})).filter(b=>b.result);
     if(bodies.length===0){setNotice({kind:"error",text:x.pickOne});return;}
     if(bodies.some(b=>b.result==="NOT_APPLICABLE"&&!b.note)){setNotice({kind:"error",text:x.naNote});return;}
     void recordMany("cases/"+selected+"/checklist",bodies,reset);})}>
    <h3>{t["phase"+ph]}</h3>
    {fields(todo.map(c=><div key={c.code} className="cx-fields-pair">
     {F(opt(c),<select name={"r-"+c.code}><option value="">{x.notYet}</option><option value="CONFIRMED">{t.confirmed}</option><option value="NOT_APPLICABLE">{t.notApplicable}</option></select>)}
     {F(t.note+" — "+opt(c),<input name={"n-"+c.code} type="text" maxLength={500} autoComplete="off"/>)}
    </div>))}
    {submit(w("Complete check"),<Check aria-hidden="true"/>,disabled,true)}</form>}
   {todo.length>0&&caseRow&&String(caseRow.state)!==PHASE_STATE[ph]&&<Line>{ph==="SIGN_IN"?w("The patient is not ready."):w("Do the previous check first.")}</Line>}
  </Card>;
 };

 const workstationTitle=surgeryModule.screens.find(task=>task.id===screen)?.[locale]??surgeryModule[locale];
 // Page heads as drawn (13-theatre.html head(...) calls): title, icon and one-line subtitle per screen; screens the drawing has no page for keep their M14 title.
 const drawnHead=({
  "M14-S01":{icon:Calendar,en:["Theatre schedule","By room and time. Emergencies first."],fr:["Programme opératoire","Par salle et heure."]},
  "M14-S02":{icon:CalendarPlus,en:["Book a procedure","Procedure, side, surgeon, room, time and priority."],fr:["Programmer un acte","Acte, côté, chirurgien, salle, heure et priorité."]},
  "M14-S03":{icon:ClipboardCheck,en:["Readiness before theatre","Identity, consent, assessment, tests, fasting and sterile set."],fr:["Préparation avant le bloc","Identité, consentement, évaluation, examens, jeûne, boîte."]},
  "M14-S04":{icon:ChartLine,en:["Anaesthesia chart","Readings every few minutes, drawn as a chart."],fr:["Feuille d’anesthésie","Constantes en courbes."]},
  "M14-S06":{icon:Bed,en:["Recovery and handover","Observe, score, then hand over to a named person who accepts."],fr:["Réveil et transmission","Surveiller, puis transmettre à une personne qui accepte."]},
 } as Record<string,{icon:typeof Scissors;en:[string,string];fr:[string,string]}>)[screen];
 const pageHead=<Head variant="stock" icon={drawnHead?.icon??Scissors} title={drawnHead?drawnHead[locale][0]:workstationTitle} sub={drawnHead?.[locale][1]} actions={<OutsideShell><label className="fsel"><span>{t.lang}</span>
  <select value={locale} onChange={e=>setLocale(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell>}/>;
 const stateFrame=(children:ReactNode)=><section lang={locale} aria-labelledby="m14-h" data-real-screen-id={screen} data-workstation-state={phase}><TheatreShell><span id="m14-h" className="visually-hidden" data-screen-id={screen}>{workstationTitle}</span>{pageHead}{children}</TheatreShell></section>;
 if(phase==="loading")return stateFrame(<StateMessage kind="loading" message={t.loading}/>);
 if(phase==="forbidden")return stateFrame(<StateMessage kind="denied" message={x.denied}/>);
 if(phase==="unauth")return stateFrame(<StateMessage kind="login" message={x.signIn} action={<a href="/login">{x.signInLink}</a>}/>);
 if(phase==="unavailable")return stateFrame(<StateMessage kind="unavailable" message={x.unavailable} onRetry={()=>void loadAll()} lang={locale}/>);

 const procs=activeOf(config,"PROCEDURE"),rooms=activeOf(config,"ROOM");
 const proofs=(details?.consentProofs||[]).filter(p=>!p.revokedAt&&new Date(String(p.validFrom)).getTime()<=Date.now()&&Date.now()<new Date(String(p.validUntil)).getTime());
 // While the setting is on (default) an exception still waiting for its second person can be used; it is confirmed afterwards (V1331).
 const approvedConsentExc=(details?.exceptions||[]).filter(e=>e.scope==="CONSENT"&&(e.approvedBy||details?.exceptionBeforeConfirmation===true));
 const waitsForTime=(at:unknown)=>at?<Pill tone="urgent">{locale==="fr"?"À reprogrammer : urgence":"New time needed: emergency"}</Pill>:null;
 /** How a case ends when the patient does not go back to a ward (V1331). The surgeon or the anaesthetist closes it; from the table only for a death. */
 const closeCaseForm=()=>{
  const fr=locale==="fr",table=caseRow?.state==="IN_PROCEDURE";
  if(viewerRole&&viewerRole!=="surgeon"&&viewerRole!=="anaes")return null;
  const ends:[string,string][]=table?[["DIED",fr?"Décédé pendant l’opération":"Died during the operation"]]
   :[["INTENSIVE_CARE",fr?"Transféré en soins intensifs":"Went to intensive care"],["TRANSFERRED",fr?"Transféré dans un autre hôpital":"Went to another hospital"],["ABANDONED",fr?"Opération abandonnée":"Operation abandoned"],["DIED",fr?"Décédé":"Died"]];
  return <form className="cx-form" noValidate onSubmit={form((f,reset)=>ask(fr?"Clore le dossier ?":"Close the case?",fr?"Le dossier du bloc se ferme sans transmission au service. Cela ne peut pas être annulé.":"The theatre case closes without a ward handover. This cannot be undone.",
    ()=>act("cases/"+selected+"/closure",{outcome:f.get("how"),note:f.get("note"),expectedVersion:V},reset),caseRow,true))}>
   <h3>{table?(fr?"Le patient est décédé au bloc":"The patient died in theatre"):(fr?"Le patient ne retourne pas dans un service":"The patient does not go back to a ward")}</h3>
   {fields(<>
    {F((fr?"Issue":"How the case ended")+" *",<select name="how" required>{choose}{ends.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>)}
    {F((fr?"Ce qui s’est passé, et qui a reçu le patient":"What happened, and who received the patient")+" *",<textarea name="note" required minLength={3} maxLength={1000} rows={3}/>,true)}</>,
    fr?"Un médecin constate aussi le décès dans le dossier du patient.":"A doctor also confirms a death in the patient’s record.")}
   {submit(fr?"Clore le dossier":"Close the case",<Ban aria-hidden="true"/>,disabled,true)}</form>;
 };

 // ---- read-only tabs, from the case as the service returns it ----
 const ownerLink=(tabKey:string)=>{const o=TAB_OWNER[tabKey];if(!o||o===screen)return null;
  return <p className="fnote">{x.ownerHere} <Link className="lnk" href={screenPath(o)+"?case="+selected}>{x.openThere}</Link></p>;};
 // Drawn action words of the case page (drawing 13): each opens the screen that records it (the form lives there, real service writes).
 const drawnGo=(tabKey:string,word:string,icon:ReactNode)=>{const o=TAB_OWNER[tabKey];if(!o||o===screen)return null;
  return <Link className="button-secondary b" href={screenPath(o)+"?case="+selected}>{icon}<span>{w(word)}</span></Link>;};
 const roleWord=(code:unknown)=>{const r=(teamRoles??[]).find(x=>x.code===code);return r?(locale==="fr"?r.fr:r.en):s(code);};
 /** What was counted at closing. A first count has none yet: it must never read as a closing count that was right. */
 const closingCount=(e:Row)=>e.countPhase==="FIRST"?"—":s(e.countAfter);
 /** The first count, before the incision, is named as such: it is not the count at closing. */
 const countItem=(e:Row)=>label("COUNT_ITEM",e.itemCode)+(e.countPhase==="FIRST"?" · "+(locale==="fr"?"premier comptage":"first count"):"");
 const countRows=details?details.intraop.filter(e=>e.eventKind==="COUNT"):[];
 /** The papers of one case. Every paper names the patient, the procedure and the side: a loose sheet must never be anybody's. */
 const docButtons=(d:Details)=>{
  const card=cards[String(d.case.patientRef??"")],specimens=d.intraop.filter(e=>e.eventKind==="SPECIMEN"),caseId=selected,base="cases/"+encodeURIComponent(selected)+"/";
  const about:Section={type:"facts",rows:[[t.procedure,{text:label("PROCEDURE",d.case.procedureCode),strong:true}],[locale==="fr"?"Côté":"Side",state(d.case.laterality)],[t.room,d.case.roomCode?label("ROOM",d.case.roomCode):null],[t.start,d.case.scheduledStart?when(d.case.scheduledStart):null]]};
  const paper=(title:string,sections:Section[],more:Partial<NursePaper>={})=>printNurse({title,record:{kind:"NURSING_SHEET",ref:"theatre:"+caseId},
   subject:identityShown(card)?[[t.patient,{text:card.name,strong:true}],[x.record,card.record],card.dob?[x.born,showDate(card.dob,l,"UTC")]:[x.ageRecorded,card.age+" "+x.years]]:[[t.patient,null]],
   ...more,sections:[about,...sections],warnings:[...(identityShown(card)?[]:[x.idUnavailable]),...(more.warnings??[])]},locale);
  const anaesthesia=async()=>{const [medicines,times]=await Promise.all([get<{items:Medication[]}>(base+"medications"),get<{current:CaseTimes|null}>(base+"times")]);
   const part=anaesthesiaPart(l,medicines,times,staff);
   paper(w("Anaesthesia record"),[paperTable([t.entryKind,t.field,t.value,t.observedAt,t.by],d.anaesthesia.map(a=>[state(a.entryKind),label("MONITORING_FIELD",a.fieldCode),s(a.value),when(a.observedAt),staff(a.clinicianId)]),locale==="fr"?"Relevés":"Readings"),...part.sections],{warnings:part.warnings});};
  const assessment=async()=>{const part=assessmentPart(l,await get<{items:Assessment[]}>(base+"preop-assessments"));paper(w("Anaesthesia assessment"),part.sections,{warnings:part.warnings});};
  const counts=d.intraop.filter(e=>e.eventKind==="COUNT"),countResult=(e:Row):Cell=>e.countPhase==="FIRST"?null:Number(e.countBefore)+Number(e.countAdded??0)===Number(e.countAfter)?w("Correct"):{text:w("WRONG"),tone:"critical"};
  const items:{key:string;title:string;ready:boolean;print:()=>void}[]=[
   {key:"who",title:w("WHO checklist"),ready:d.checklist.length>0,print:()=>paper(w("WHO checklist"),[paperTable([t.phase,t.item,t.result,t.observedAt],d.checklist.map(r=>[state(r.phase),label("CHECKLIST_ITEM",r.itemCode),state(r.result),when(r.recordedAt)]))])},
   {key:"anaes",title:w("Anaesthesia record"),ready:d.anaesthesia.length>0,print:()=>void anaesthesia()},
   {key:"count",title:w("Count sheet"),ready:counts.length>0,print:()=>paper(w("Count sheet"),[paperTable([w("Item"),{label:w("Before"),align:"right"},{label:w("After"),align:"right"},w("Result")],counts.map(e=>[countItem(e),s(e.countBefore),closingCount(e),countResult(e)]))])},
   {key:"sbar",title:w("Recovery handover"),ready:!!d.handover,print:()=>paper(w("Recovery handover"),SBAR.map(p=>({type:"text",title:t[p],text:s(d.handover?.[p])})))},
  ];
  const button=(title:string,ready:boolean,print:()=>void)=><button key={title} type="button" className="button-secondary b" disabled={!ready} title={ready?undefined:t.none} onClick={print}><Printer aria-hidden="true"/><span>{title}</span></button>;
  return <div className="cx-row">{items.map(i=>button(i.title,i.ready,i.print))}
    {(()=>{const href=operativeSummaryPrintPath(selected,String(d.case.state??""),Boolean(d.outcome));return href?<a className="button-secondary b" href={href}><Printer aria-hidden="true"/><span>{w("Operative summary")}</span></a>:<button type="button" className="button-secondary b" disabled><Printer aria-hidden="true"/><span>{w("Operative summary")}</span></button>;})()}
    {/* A paper to sign, the assessment as recorded, and one label for each numbered specimen: all from what the case already holds. */}
    {button(w("Consent form"),true,()=>{const {signs,...part}=consentPart(l,staff(d.case.surgeonId));paper(w("Consent form"),part.sections,{signs});})}
    {button(w("Anaesthesia assessment"),true,()=>void assessment())}
    {button(w("Specimen labels"),specimens.length>0,()=>paper(w("Specimen labels"),specimens.map(e=>({type:"facts" as const,title:s(e.specimenNo),rows:[
     [t.patient,identityShown(card)?{text:card.name+" · "+card.record,strong:true}:null],[t.procedure,label("PROCEDURE",d.case.procedureCode)+" · "+state(d.case.laterality)],
     [locale==="fr"?"Prélèvement":"Specimen",s(e.value)+(e.note?" · "+s(e.note):"")],[w("Time"),when(e.recordedAt)]]})))) }
   </div>;
 };
 const readTab=(k:string,d:Details):ReactNode=>{
  switch(k){
   case "summary":{
    const c=d.case as unknown as CaseRow;
    const where=screenPath(c.state==="PROPOSED"?"M14-S01":c.state==="BOOKED"||c.state==="PRE_OP_VERIFIED"?"M14-S03":c.state==="IN_PROCEDURE"?"M14-S05":"M14-S06")+"?case="+selected;
    return <>
     {section(w("Next action"),(()=>{
      // Drawing 13, Summary tab: the buttons depend on the viewer's job and the case state. Without a known job the case's next screen is offered as before.
      if(!viewerRole)return <div className="cx-row"><Link className="button-primary b" href={where}><ClipboardCheck aria-hidden="true"/><span>{state(c.state)}</span></Link></div>;
      const fr=l==="fr";const go=(id:ScreenId)=>screenPath(id)+"?case="+selected;const is=(...r:TheatreViewerRole[])=>r.includes(viewerRole);
      const b:ReactNode[]=[];
      if(c.state==="BOOKED"&&is("nurse"))b.push(<Link key="ready" className="button-primary b" href={go("M14-S03")}><Check aria-hidden="true"/><span>{fr?"Confirmer prêt":"Confirm ready for theatre"}</span></Link>);
      if(c.state==="BOOKED"&&is("surgeon")&&!readinessAsked)b.push(<Link key="ready" className="button-primary b" href={go("M14-S03")}><Check aria-hidden="true"/><span>{fr?"Marquer prêt pour le bloc":"Mark ready for theatre"}</span></Link>);
      // The time out, the team, the first count and the start are all on the readiness page; the surgeon starts the operation.
      if(c.state==="PRE_OP_VERIFIED"&&is("nurse","anaes"))b.push(<Link key="timeout" className="button-primary b" href={go("M14-S03")}><ClipboardCheck aria-hidden="true"/><span>{fr?"Temps mort, équipe et premier comptage":"Time out, team and first count"}</span></Link>);
      if(c.state==="PRE_OP_VERIFIED"&&is("surgeon"))b.push(<Link key="enter" className="button-primary b" href={go("M14-S03")}><Play aria-hidden="true"/><span>{fr?"Entrée au bloc":"Patient enters theatre"}</span></Link>);
      if(c.state==="IN_PROCEDURE"&&is("nurse","surgeon"))b.push(<Link key="leave" className="button-primary b" href={go("M14-S05")}><BedDouble aria-hidden="true"/><span>{fr?"Sortie vers le réveil":"Leave theatre for recovery"}</span></Link>);
      if(["PROPOSED","BOOKED","PRE_OP_VERIFIED"].includes(String(c.state))&&is("surgeon"))b.push(<Link key="resched" className="button-secondary b" href={go("M14-S01")}><CalendarCheck aria-hidden="true"/><span>{fr?"Reprogrammer":"Reschedule"}</span></Link>,<Link key="cancel" className="button-secondary b" href={go("M14-S01")}><X aria-hidden="true"/><span>{fr?"Annuler":"Cancel"}</span></Link>);
      return b.length?<div className="cx-row">{b}</div>:<Line>{fr?"Aucune action pour votre poste.":"No action for your job now."}</Line>;
     })())}
     {section(w("Booking"),<Kv rows={[[w("Procedure"),label("PROCEDURE",c.procedureCode)+" · "+state(c.laterality)],[w("Surgeon"),staff(c.surgeonId)],[w("Room and time"),(c.roomCode?label("ROOM",c.roomCode):"—")+" · "+when(c.scheduledStart)],[w("Priority"),state(c.priority)]]}/>)}
     {section(w("Team"),tbl(w("Team"),[x.staffMember,t.role],d.intraop.filter(e=>e.eventKind==="TEAM_MEMBER").map(e=>[staff(e.staffId),roleWord(e.value)]),t.none))}<div className="cx-row">{drawnGo("op","Name the team",<Users aria-hidden="true"/>)}</div>
     {(()=>{const miss=[proofs.length===0&&w("Consent"),readinessAsked&&d.readiness.length===0&&wardPrep(d).length===0&&w("Ward readiness check"),Array.isArray(caseSets.data)&&caseSets.data.length===0&&w("Sterile set reserved")].filter(Boolean);
       return caseRow?.state==="BOOKED"&&miss.length?<Line>{locale==="fr"?"Manque : ":"Missing: "}{miss.join(", ")}</Line>:null;})()}
     {section(w("Sterile sets"),<CaseSterileSets caseId={selected} lang={l} canReserve={(may("readiness")||may("intraop"))&&!["COMPLETED","CANCELLED"].includes(String(caseRow?.state))}/>)}
     {section(w("Incidents on this case"),<CaseIncidents caseId={selected} lang={l}/>)}
    </>;}
   case "pre":return <>
    {ownerLink("pre")}
    {section(w("Consent"),tbl(w("Consent"),[x.record,l==="fr"?"Donné par":"Given by",t.state,t.observedAt],proofs.map(p=>[s(p.externalRef),
     // Who gave consent (V1315); an older proof without it shows a dash.
     p.givenBy==="PATIENT"?(l==="fr"?"Le patient":"The patient"):p.givenBy==="NEXT_OF_KIN"?`${s(p.givenByName)} (${s(p.givenByRelationship)})`:t.none,t.met,when(p.validFrom)]),w("No consent yet.")))}
    {section(w("Anaesthesia assessment"),<AssessmentCard caseId={selected} lang={l} canRecord={mayChart}/>)}
    {section(w("Anaesthesia assessment")+" · "+t.field,tbl(w("Anaesthesia assessment"),[t.field,t.value,t.observedAt,t.by],d.anaesthesia.filter(a=>a.entryKind==="ASSESSMENT").map(a=>[label("MONITORING_FIELD",a.fieldCode),s(a.value),when(a.observedAt),staff(a.clinicianId)]),t.none))}<div className="cx-row">{drawnGo("pre","Update assessment",<ClipboardCheck aria-hidden="true"/>)}</div>
    {/* 24: the ward nurse's "Before theatre" form (M14WardLinkService.recordPreparation) reaches theatre readiness: the six ticks and the
        last food and drink, newest first, so theatre sees what the ward checked before confirming readiness. Read-only here; the ward records it. */}
    {section(locale==="fr"?"Avant le bloc (service)":"Before theatre (ward)",tbl(locale==="fr"?"Avant le bloc (service)":"Before theatre (ward)",
     [locale==="fr"?"Coché":"Ticked",locale==="fr"?"Dernier repas":"Last food",locale==="fr"?"Dernière boisson":"Last drink",t.by,t.observedAt],
     wardPrep(d).map(p=>[WARD_TICKS.filter(k=>p[k]===true).length+" / "+WARD_TICKS.length,when(p.lastFoodAt),when(p.lastDrinkAt),staff(p.recordedBy),when(p.recordedAt)]),
     locale==="fr"?"Le service n’a pas encore rempli « Avant le bloc ».":"The ward has not filled in Before theatre yet."))}
    <Line>{w("Readiness check")}: {d.readiness.length===0&&d.case.readinessRequired===false?(()=>{const by=d.audit.find(e=>e.action==="READINESS_NOT_REQUIRED");
     return (l==="fr"?"non demandé par l’hôpital. Marqué prêt par ":"not asked by the hospital. Marked ready by ")+(by?staff(by.actorId)+" · "+when(by.occurredAt):"—");})():d.readiness.length?when(d.readiness[d.readiness.length-1].reviewedAt??d.readiness[d.readiness.length-1].confirmedAt??d.readiness[d.readiness.length-1].recordedAt):"—"}</Line>
    {section(w("Tests and blood"),tbl(w("Tests and blood"),[t.investigations,t.equipment,t.observedAt],d.readiness.map(r=>[s(r.investigationsNote),s(r.equipmentNote),when(r.reviewedAt??r.confirmedAt??r.recordedAt)]),t.none))}<div className="cx-row">{drawnGo("pre","Record tests and blood",<FlaskConical aria-hidden="true"/>)}</div>
   </>;
   case "who":return <>{ownerLink("who")}{(["SIGN_IN","TIME_OUT","SIGN_OUT"] as const).map(ph=>checklist(ph))}</>;
   case "anaes":return <>{ownerLink("anaes")}{section(w("Anaesthesia record"),tbl(w("Anaesthesia record"),[t.entryKind,t.field,t.value,t.observedAt,t.by],d.anaesthesia.map(a=>[state(a.entryKind),label("MONITORING_FIELD",a.fieldCode),s(a.value),when(a.observedAt),staff(a.clinicianId)]),w("No entry yet.")))}<Line>{w("Entries are only added. A correction is a new entry.")}</Line><div className="cx-row">{mayChart&&drawnGo("anaes","Reading",<Activity aria-hidden="true"/>)}{mayChart&&drawnGo("anaes","Medicine or fluid",<Syringe aria-hidden="true"/>)}</div>{section(w("Times"),<CaseTimesCard caseId={selected} lang={l} canRecord={mayChart}/>)}
    {section(w("Medicine or fluid given"),<MedicationCard caseId={selected} lang={l} canRecord={mayGive}/>)}
    {section(w("Chart over time"),<VitalsChart lang={l} readings={d.anaesthesia.filter(a=>a.entryKind==="RECORD").map(a=>({label:label("MONITORING_FIELD",a.fieldCode),value:String(a.value??""),observedAt:String(a.observedAt??"")}))}/>)}</>;
   case "op":return <>{ownerLink("op")}
    {section(w("Counts"),tbl(w("Counts"),[w("Item"),w("Before"),w("After"),w("Result")],countRows.map(e=>[countItem(e),s(e.countBefore),closingCount(e),e.countPhase==="FIRST"?"—":Number(e.countBefore)+Number(e.countAdded??0)===Number(e.countAfter)?<Pill key="r" tone="done">{w("Correct")}</Pill>:<Pill key="r" tone="urgent">{w("WRONG")}</Pill>]),w("Not counted")))}
    {section(w("Specimens and implants"),<>{tbl(w("Specimens and implants"),[w("Kind"),w("Detail"),w("Number")],d.intraop.filter(e=>e.eventKind==="SPECIMEN").map(e=>[t.specimen,[e.value,e.note].filter(Boolean).join(" · ")||"—",s(e.specimenNo)]),t.none)}<div className="cx-row">{drawnGo("op","Add specimen",<Plus aria-hidden="true"/>)}</div><CaseImplants caseId={selected} lang={l} canRecord={may("intraop")}/></>)}
    {section(w("Operation record"),<>{/* While the operation goes on the record is written in the form that ends it (Operation page), not in a second one. */}
     <OperativeNoteCard key={String(d.case.state)} caseId={selected} patient={String(d.case.patientRef??"")||undefined} lang={l} canRecord={may("outcome")} first={d.case.state!=="IN_PROCEDURE"}/>{d.outcome?<Kv rows={[[t.completedAt,when(d.outcome.completedAt)],[t.summary,s(d.outcome.summary)]]}/>:null}</>)}
   </>;
   case "rec":return <>{ownerLink("rec")}
    {section(w("Recovery observations"),tbl(w("Recovery observations"),[t.criterion,t.result,t.observation,t.by,t.observedAt],d.recovery.map(r=>[label("RECOVERY_CRITERION",r.criterionCode),r.met?t.met:t.notMet,s(r.observation),staff(r.assessedBy),when(r.assessedAt)]),w("No observation yet.")))}
    {section(w("Handover (SBAR)"),d.handover?<Kv rows={[[t.destination,label("DESTINATION",d.handover.destinationCode)],[t.receiver,receiverOf(d.handover)],...SBAR.map(p=>[t[p],s(d.handover?.[p])] as [string,string]),[w("Accepted"),d.handover.acknowledgedBy?staff(d.handover.acknowledgedBy):t.legacyReceipt]]}/>:d.handoverRequest?<p>{t.awaitingReceipt}: {label("DESTINATION",d.handoverRequest.destinationCode)} · {s(d.handoverRequest.receiverName)}</p>:<Empty>{w("Not sent.")}</Empty>)}
   </>;
   case "docs":return section(w("Print for this case"),docButtons(d));
   default:return section(w("History"),<Timeline empty={<Empty>{t.none}</Empty>} items={d.audit.map((a,i)=>({key:String(i),title:state(a.action)+(a.toState?" → "+state(a.toState):""),sub:when(a.occurredAt)+" · "+staff(a.actorId)}))}/>);
  }
 };
/** The open case as a drawn record page (crumb, allergy, profile, tabs); the screen's own forms sit under their tab. */
 const caseDialog=(nodes:Partial<Record<string,ReactNode>>|false|null|undefined|"")=>{
  if(selected==="")return null;
  // A case that is ready waits for the time out, the team, the first count and the start: they stand together on the checklist tab.
  const d=details,own=screen==="M14-S03"&&caseRow?.state==="PRE_OP_VERIFIED"?"who":OWN_TAB[screen];
  const active=ctab||own;
  const back=<p className="crumb"><button type="button" className="lnk" onClick={()=>setSelected("")}>{w("Theatre schedule")}</button> / {caseRow?label("PROCEDURE",caseRow.procedureCode):x.readingCase}</p>;
  if(!nodes||!d||!caseRow)return <>{back}<StateMessage kind="loading" message={x.readingCase}/>{notice&&<div role="status">{notice.kind==="error"?<StateMessage kind="error" message={notice.text}/>:<Line>{notice.text}</Line>}</div>}</>;
  const initials=who(caseRow.patientRef).split(/\s+/).map(p=>p[0]??"").join("").slice(0,2).toUpperCase();
  const owned=nodes[active];
  return <>
   {back}
   {/* The death came after the booking: said first, on every tab of the case. Nothing is cancelled by the page. */}
   {identityShown(cards[caseRef])&&<DeceasedNote patient={caseRef} lang={l} known={cards[caseRef].deceased}/>}
   {caseAllergy.status==="present"&&<div className="crit" role="alert"><ShieldAlert aria-hidden="true"/><div><b>{x.allergy}</b><span>{caseAllergy.summary}</span></div></div>}
   {/* Silence would read as "no allergy" in the theatre: a gap is said in words. */}
   {caseAllergy.status==="unknown"&&<Pill tone="waiting"><ShieldAlert aria-hidden="true"/> {allergyGapWords(caseAllergy.why,locale)}</Pill>}
   <Profile initials={initials} name={who(caseRow.patientRef)} line={(uuid.test(caseRef)?x.record+" "+(identityShown(cards[caseRef])?cards[caseRef].record:shortCode(caseRef)):x.external+" "+s(caseRow.patientRef))+" · "+label("PROCEDURE",caseRow.procedureCode)+" · "+state(caseRow.laterality)+(caseRow.roomCode?" · "+label("ROOM",caseRow.roomCode):"")}>
    <Pill tone={caseRow.priority==="EMERGENCY"?"critical":caseRow.priority==="URGENT"?"urgent":"idle"}>{state(caseRow.priority)}</Pill> {pill(caseRow.state)}
    {uuid.test(caseRef)&&<CasePatientSteps key={caseRef} patient={caseRef} name={who(caseRow.patientRef)} lang={l} record={mayOrder} blood={mayBlood&&!["COMPLETED","CANCELLED"].includes(String(caseRow.state))}/>}
   </Profile>
   <PTabs label={x.caseTabs} active={active} onChange={setCtab} tabs={CASE_TABS.map(([k,e,icon])=>({key:k,label:w(e),icon}))}/>
   <div role="status" aria-live="polite">{notice&&(notice.kind==="error"?<StateMessage kind="error" message={notice.text}/>:<Line>{notice.text}</Line>)}</div>
   <Stack>{owned??readTab(active,d)}</Stack>
  </>;
 };

 /** The form in front covers the page's message line, so a refusal is said in the form, beside its button. */
 const inFront=notice?.kind==="error"?<div role="alert"><StateMessage kind="error" message={notice.text}/></div>:null;
 const bookingDialog=bookOpen&&<DrawnDialog label={t.submitBooking} onClose={()=>{setBookOpen(false);setFromRequest(null);}} wide>
  <form className="cx-form" noValidate onSubmit={form((f,reset)=>{
   const input={patientRef:patient||externalRef.trim(),procedureCode:String(f.get("procedureCode")||""),laterality:String(f.get("laterality")||""),surgeonId:surgeonId.trim(),priority:String(f.get("priority")||"")};
   if(!validBookingInput(input)){setNotice({kind:"error",text:errorText("invalid_booking",locale)});return;}
   // Room and time belong to the same form; they may wait when the list of the day is not known yet.
   const place=f.get("start")?slot(f,input.procedureCode,input.priority):null;
   if(place&&"refused" in place){setNotice({kind:"error",text:place.refused});return;}
   void book({...input,resourceNeeds:f.get("resourceNeeds")||undefined},place,fromRequest?.id??null,
    ()=>{reset();setPatient("");setExternalRef("");setExternal(false);setSurgeonId("");setBookOpen(false);setFromRequest(null);});})}>
   <div className="ch"><h2>{w("Book a procedure")}</h2><button type="button" className="button-secondary b" onClick={()=>{setBookOpen(false);setFromRequest(null);}}><X aria-hidden="true"/><span>{w("Close")}</span></button></div>
   <p className="fnote">{locale==="fr"?"Les champs marqués * sont obligatoires.":"Fields marked * are required."}</p>
   <h3>{t.patient}</h3>
   <PatientPicker id="m14-patient" lang={locale} value={patient} onChange={setPatient}/>
   {/* A plain checkbox in the form (not a disclosure that expands below): ticking it shows the reference field right under it. */}
   {!patient&&chk(t.externalToggle,external,on=>{setExternal(on);if(!on)setExternalRef("");})}
   {external&&!patient&&F(t.patientRef,<input type="text" maxLength={160} autoComplete="off" value={externalRef} onChange={e=>setExternalRef(e.target.value)}/>)}
   <h3>{t.procedure}</h3>
   {fields(<>
    {F(t.procedure+" *",<select name="procedureCode" required>{choose}{procs.map(c=><option key={c.code} value={c.code}>{opt(c)}</option>)}</select>)}
    {F(t.laterality+" *",<select name="laterality" required>{choose}{LATERALITY.map(l2=><option key={l2} value={l2}>{state(l2)}</option>)}</select>)}
    <StaffPicker id="m14-surgeon" label={x.surgeon} value={surgeonId} onChange={setSurgeonId} accountOnly lang={locale} required roleFilter="surgeon|chirurgien|doctor|médecin|medecin"
     nobodyHint={locale==="fr"?"Aucun chirurgien n’a encore de compte : demandez aux ressources humaines. Vous pouvez choisir un autre collègue de la liste.":"No surgeon has an account yet: ask human resources. You can choose another colleague from the list."}/>
    {F(t.priority+" *",<select name="priority" required defaultValue={fromCall?"EMERGENCY":""} onChange={e=>setBookPriority(e.target.value)}>{choose}{PRIORITY.map(p=><option key={p} value={p}>{state(p)}</option>)}</select>)}
    {F(t.resources,<textarea name="resourceNeeds" maxLength={2000} rows={3}/>,true)}</>)}
   <h3>{w("Room and time")}</h3>
   {fields(<>
    {F(t.room,<select name="room" defaultValue={rooms.length===1?rooms[0].code:""} onChange={e=>setRoomChosen(e.target.value)}>{choose}{rooms.map(c=><option key={c.code} value={c.code}>{opt(c)}</option>)}</select>,true)}
    {/* Choosing a room offers the next list start; without a room the case still waits, as the line below says. */}
    <ListStartInput name="start" label={t.start} lang={locale} required={false} offered={!!roomChosen&&(bookPriority||(fromCall?"EMERGENCY":""))!=="EMERGENCY"}/>
    <FacilityDateTimeInput name="end" label={t.end} lang={locale}/></>,locale==="fr"?"Sans heure, l’acte est enregistré et attend une salle. Sans fin, la durée habituelle de l’acte est prise.":"Without a time the case is booked and waits for a room. Without an end the usual duration of the procedure is taken.")}
   {inFront}
   {submit(t.submitBooking,<CalendarPlus aria-hidden="true"/>,disabled)}
  </form></DrawnDialog>;
 const configDialog=configOpen&&<DrawnDialog label={x.configure} onClose={()=>setConfigOpen(false)} wide>
  <div className="ch"><h2>{x.configure}</h2><button type="button" className="button-secondary b" onClick={()=>setConfigOpen(false)}><X aria-hidden="true"/><span>{w("Close")}</span></button></div>
  <M14ConfigPanel lang={locale} onChanged={()=>void loadAll(true)}/>
 </DrawnDialog>;

 return <section lang={locale} aria-labelledby="m14-h" data-real-screen-id={screen} data-workstation-state={phase}>
  <TheatreShell>
   <span id="m14-h" className="visually-hidden" data-screen-id={screen}>{workstationTitle}</span>
   {pageHead}
   {missing.length>0&&<div role="alert" className="crit"><ShieldAlert aria-hidden="true"/><div><b>{x.setup}</b><span>{missing.map(m=>configKindLabel(m,locale)).join(" · ")}</span></div></div>}
   {missing.length>0&&<section id="theatre-configuration" aria-label={x.configure} style={{marginBlock:12}}>
    <div className="cx-row"><button type="button" className="button-secondary b" aria-haspopup="dialog" aria-expanded={configOpen} onClick={()=>setConfigOpen(true)}><Settings aria-hidden="true"/><span>{w("Theatre settings")}</span></button></div></section>}
   {selected===""&&!bookOpen&&!closing&&<div role="status" aria-live="polite">{notice&&(notice.kind==="error"?<StateMessage kind="error" message={notice.text}/>:<Line>{notice.text}</Line>)}</div>}

   {partUnread&&<p className="fnote" role="alert">{screen==="M14-S02"?(locale==="fr"?"Les patients envoyés au bloc n’ont pas pu être lus. Cela ne veut pas dire qu’il n’y en a pas : demandez aux urgences et à la maternité.":"The patients sent to theatre could not be read. This does not mean there is none: ask the emergency department and maternity.")
    :(locale==="fr"?"Les transmissions en attente ou le personnel de service n’ont pas pu être lus. Le reste de la page est à jour.":"The handovers that wait or the staff on shift could not be read. The rest of the page is up to date.")}</p>}

   {screen==="M14-S02"&&selected===""&&<>
    {sentIn&&<Card id="m14-sent-in" title={locale==="fr"?"Patients envoyés au bloc":"Patients sent to theatre"}>
     <p className="fnote">{locale==="fr"?"Envoyés par les urgences ou la maternité. Programmez l’acte ou fermez la demande avec la raison.":"Sent by the emergency department or maternity. Book the procedure or close the request with the reason."}</p>
     {sentInMore&&<p className="fnote">{locale==="fr"?"Les 200 plus anciennes demandes sont affichées ; il y en a d’autres.":"The 200 oldest requests are shown; there are more."}</p>}
     {tbl(locale==="fr"?"Patients envoyés au bloc":"Patients sent to theatre",[t.patient,locale==="fr"?"Envoyé par":"Sent by",locale==="fr"?"Raison":"Reason",locale==="fr"?"Envoyé à":"Sent at",""],sentIn.map(r=>[
      <b key="p">{who(r.patientRef)}</b>,
      r.source==="MATERNITY"?(locale==="fr"?"Maternité (césarienne)":"Maternity (caesarean)"):(locale==="fr"?"Urgences":"Emergency"),
      s(r.reason),when(r.requestedAt),
      <span key="a" className="cx-row">
       <button type="button" className="button-primary b" aria-haspopup="dialog" disabled={disabled} onClick={()=>{const ref=String(r.patientRef??"");
        // The patient is carried into the booking; a reference that is not a record number goes in the outside-reference field.
        if(uuid.test(ref)){setPatient(ref);setExternal(false);setExternalRef("");}else{setPatient("");setExternal(true);setExternalRef(ref);}
        setFromRequest({id:String(r.requestId)});setBookOpen(true);}}><CalendarPlus aria-hidden="true"/><span>{locale==="fr"?"Programmer":"Book"}</span></button>
       <button type="button" className="button-secondary b" aria-haspopup="dialog" disabled={busy} onClick={()=>setClosing(String(r.requestId))}><X aria-hidden="true"/><span>{locale==="fr"?"Fermer":"Close"}</span></button>
      </span>]),locale==="fr"?"Aucun patient n’attend le bloc.":"No patient is waiting for theatre.")}
    </Card>}
    {closing&&<DrawnDialog label={locale==="fr"?"Fermer la demande":"Close the request"} onClose={()=>setClosing("")}>
     <form className="cx-form" noValidate onSubmit={form((f)=>{const reason=String(f.get("reason")||"").trim();
       if(reason.length<3){setNotice({kind:"error",text:errorText("invalid_reason",locale)});return;}
       act("theatre-requests/"+closing+"/close",{reason},()=>setClosing(""));})}>
      <div className="ch"><h2>{locale==="fr"?"Fermer la demande":"Close the request"}</h2><button type="button" className="button-secondary b" onClick={()=>setClosing("")}><X aria-hidden="true"/><span>{w("Close")}</span></button></div>
      {F((locale==="fr"?"Pourquoi aucune opération n’est programmée":"Why no operation is booked")+" *",<textarea name="reason" required minLength={3} maxLength={500} rows={3}/>,true)}
      {inFront}
      {submit(locale==="fr"?"Fermer la demande":"Close the request",<X aria-hidden="true"/>,busy)}
     </form></DrawnDialog>}
    <Card id="m14-booking" title={w("Booking")}>
     <p className="fnote">{mayBook?w("The system refuses two cases in one room at the same time."):locale==="fr"?"Votre poste ne permet pas de programmer une opération. Demandez au chirurgien ou au responsable du service.":"Your job may not book an operation. Ask the surgeon or the ward manager."}</p>
     <div className="cx-row"><button type="button" className="button-primary b" aria-haspopup="dialog" disabled={disabled||!mayBook} onClick={()=>{setFromRequest(null);setBookOpen(true);}}><CalendarPlus aria-hidden="true"/><span>{w("Fill in the booking")}</span></button></div>
    </Card>
    {worklist(["PROPOSED","BOOKED","PRE_OP_VERIFIED","IN_PROCEDURE","RECOVERY"])}
   </>}

   {screen==="M14-S01"&&<>
    {/* Drawn home/list views (13-theatre.html): KPIs, room groups, week, print/CSV of the real cases.
        When the M14 service refuses, this stays silent (embedded) and the workbench's own states below explain. */}
    {selected===""&&<TheatreDrawnHome embedded/>}
    {worklist(STATES)}
    {caseDialog(caseRow&&details&&{summary:<>
     {/* Drawn "Reschedule": a BOOKED case takes a new room and time through the same form and the same server checks (V081 allows BOOKED to BOOKED). */}
     {details.case.displacedAt?<Line>{(locale==="fr"?"Une urgence a pris la salle. Donnez une nouvelle heure. Motif : ":"An emergency took the room. Give a new time. Reason: ")+s(details.case.displaceReason)}</Line>:null}
     {!may("schedule")&&caseRow.state==="PROPOSED"&&<Line>{locale==="fr"?"Il manque la salle et l’heure : c’est le chirurgien de l’opération qui les donne.":"The room and the time are missing: the surgeon of the operation gives them."}</Line>}
     {may("schedule")&&["PROPOSED","BOOKED","PRE_OP_VERIFIED"].includes(String(caseRow.state))&&<form className="cx-form" noValidate onSubmit={form((f)=>{
       const place=slot(f,caseRow.procedureCode,caseRow.priority);
       if("refused" in place){setNotice({kind:"error",text:place.refused});return;}
       act("cases/"+selected+"/schedule",{...place,...(f.get("displace")==="on"?{displace:true,displaceReason:String(f.get("displaceReason")||"").trim()}:{}),expectedVersion:V});})}>
      <h3>{caseRow.state!=="PROPOSED"?(locale==="fr"?"Reprogrammer":"Reschedule"):t.schedule}</h3>
      {fields(<>
       {F(t.room+" *",<select name="room" required defaultValue={caseRow.roomCode??(rooms.length===1?rooms[0].code:"")}>{choose}{rooms.map(c=><option key={c.code} value={c.code}>{opt(c)}</option>)}</select>,true)}
       {/* A case that has no time is offered the next list start of the hospital; a booked one is changed by hand. */}
       <ListStartInput name="start" label={t.start} lang={locale} offered={caseRow.priority!=="EMERGENCY"&&(!caseRow.scheduledStart||!!details.case.displacedAt)}/>
       <FacilityDateTimeInput name="end" label={t.end} lang={locale}/>
       {caseRow.priority==="EMERGENCY"&&details.emergencyMayDisplace===true&&<>
        <label className="chk w"><input type="checkbox" name="displace"/> {locale==="fr"?"Prendre la salle même si une opération programmée la tient":"Take the room even if a planned operation holds it"}</label>
        {F(locale==="fr"?"Motif, lu par l’équipe déplacée":"Reason, read by the team that must wait",<input name="displaceReason" type="text" maxLength={500} autoComplete="off"/>,true)}</>}</>,getFacilityZoneLabel())}
      {submit(caseRow.state!=="PROPOSED"?(locale==="fr"?"Reprogrammer":"Reschedule"):t.schedule,<CalendarCheck aria-hidden="true"/>,disabled)}</form>}
     {may("cancel")&&["PROPOSED","BOOKED","PRE_OP_VERIFIED"].includes(String(caseRow.state))&&<form className="cx-form" noValidate onSubmit={form((f,reset)=>{
       const reason=String(f.get("reason")||"").trim();if(!reason)return;
       ask(t.cancelTitle,t.cancelBody,()=>act("cases/"+selected+"/cancel",{reason,expectedVersion:V},reset),caseRow,true);})}>
      <h3>{w("Cancel the case")}</h3>
      {fields(F(t.cancelReason+" *",<input name="reason" type="text" required maxLength={500} autoComplete="off"/>,true))}
      <div className="cx-row"><button className="button-secondary b" type="submit" disabled={busy}><Ban aria-hidden="true"/><span>{w("Cancel the case")}</span></button></div></form>}
     {readTab("summary",details)}
    </>})}
   </>}

   {screen==="M14-S03"&&waiting&&waiting.length>0&&selected===""&&<Card id="m14-waiting" title={x.waitingTitle}>
    {tbl(x.waitingTitle,[t.patient,t.procedure,t.exceptionScope,t.reason,t.action],waiting.flatMap(w2=>w2.exceptions.map(e=>[who(w2.patientRef),label("PROCEDURE",w2.procedureCode),state(e.scope),label("EMERGENCY_REASON",e.reasonCode),
     <button key={String(e.exceptionId)} className="button-secondary b" type="button" onClick={()=>setSelected(w2.caseId)}><FolderOpen aria-hidden="true"/><span>{t.openCase}</span></button>])),t.none)}
   </Card>}
   {screen==="M14-S03"&&<>
    {worklist(["BOOKED","PRE_OP_VERIFIED"])}
    {caseDialog(caseRow&&details&&{pre:<>
     <div className="cx-row" role="group" aria-label={x.phases}>
      {(["SIGN_IN","TIME_OUT","SIGN_OUT"] as const).map(ph=>{const st=details.phaseStatus[ph];
       return <Pill key={ph} tone={tone(st)}>{t["phase"+ph]}: {t["status"+st]||state(st)}</Pill>;})}
     </div>
     {may("consent")&&["PROPOSED","BOOKED"].includes(String(caseRow.state))&&proofs.length===0&&<form className="cx-form" noValidate onSubmit={form((f,reset)=>
       ask(w13(locale==="fr"?"fr":"en","Record consent"),locale==="fr"?"Le formulaire signé devient la preuve de consentement de ce dossier.":"The signed form becomes this case's consent proof.",
        ()=>act("cases/"+selected+"/consent",{formRef:f.get("form"),givenBy:consentGiver,...(consentGiver==="NEXT_OF_KIN"?{givenByName:f.get("kinName"),givenByRelationship:f.get("kinRel")}:{}),expectedVersion:V},()=>{reset();setConsentGiver("");})))}>
      {/* Drawn "Record consent" (13-theatre.html, V781): the surgeon records the signed consent form; it becomes a consent proof. */}
      <h3>{w13(locale==="fr"?"fr":"en","Record consent")}</h3>
      {fields(<>{F((locale==="fr"?"Référence du formulaire signé":"Signed form reference")+" *",<input name="form" type="text" required maxLength={160} autoComplete="off"/>)}
       {F((locale==="fr"?"Consentement donné par":"Consent given by")+" *",<select name="givenBy" required value={consentGiver} onChange={e=>setConsentGiver(e.target.value as ""|"PATIENT"|"NEXT_OF_KIN")}>
        {choose}<option value="PATIENT">{locale==="fr"?"Le patient":"The patient"}</option><option value="NEXT_OF_KIN">{locale==="fr"?"Un proche":"The next of kin"}</option></select>)}
       {consentGiver==="NEXT_OF_KIN"&&<>
        {F((locale==="fr"?"Nom du proche":"Next of kin's name")+" *",<input name="kinName" type="text" required minLength={2} maxLength={160} autoComplete="off"/>)}
        {F((locale==="fr"?"Lien avec le patient":"Relationship to the patient")+" *",<input name="kinRel" type="text" required minLength={2} maxLength={80} autoComplete="off"/>)}</>}</>)}
      {submit(w13(locale==="fr"?"fr":"en","Record consent"),<ClipboardCheck aria-hidden="true"/>,disabled||consentGiver==="")}</form>}
     {caseRow.state==="BOOKED"&&unpaid.id===selected&&<div className="cx-form"><label><span>{UNPAID_WHY[locale==="fr"?1:0]}</span><input type="text" maxLength={500} autoComplete="off" value={unpaid.why} onChange={e=>setUnpaid({id:selected,why:e.target.value})}/></label></div>}
     {/* Setting theatre_readiness_check on: say what is still missing and who does it. Off: one person marks the case ready, recorded with their name. */}
     {caseRow.state==="BOOKED"&&(readinessAsked?(()=>{const fr=locale==="fr";
       const miss=[proofs.length===0&&approvedConsentExc.length===0&&(fr?"le consentement signé (le chirurgien l’enregistre)":"the signed consent (the surgeon records it)"),
        details.phaseStatus.SIGN_IN!=="OK"&&(fr?"la liste d’entrée (l’infirmier du bloc la remplit)":"the sign-in list (the theatre nurse fills it in)")].filter(Boolean);
       return <Line>{miss.length?(fr?"Il manque : ":"Still missing: ")+miss.join(", ")+". ":""}{fr?"L’infirmier du bloc confirme ensuite l’identité, le site et le consentement ci-dessous.":"The theatre nurse then confirms the identity, the site and the consent below."}</Line>;})()
      :<div className="cx-form"><h3>{locale==="fr"?"Prêt pour le bloc":"Ready for theatre"}</h3>
       <p className="fnote">{locale==="fr"?"Cet hôpital ne demande pas le contrôle de préparation. L’infirmier du bloc ou le chirurgien marque le dossier prêt ; son nom et l’heure sont enregistrés. Le contrôle ci-dessous reste possible.":"This hospital does not ask for the readiness check. The theatre nurse or the surgeon marks the case ready; their name and the time are recorded. The check below can still be done."}</p>
       <div className="cx-row"><button type="button" className="button-primary b" disabled={busy||!idOk(caseRow.patientRef)} onClick={()=>ask(locale==="fr"?"Marquer prêt pour le bloc ?":"Mark ready for theatre?",locale==="fr"?"Le dossier passe à « prêt » sans contrôle de préparation, à votre nom.":"The case becomes ready without a readiness check, in your name.",
        ()=>act("cases/"+selected+"/readiness",{withoutCheck:true,expectedVersion:V,...goOnUnpaid}))}><Check aria-hidden="true"/><span>{locale==="fr"?"Marquer prêt pour le bloc":"Mark ready for theatre"}</span></button></div></div>)}
     {may("readiness")&&caseRow.state==="BOOKED"&&<form className="cx-form" noValidate onSubmit={form((f,reset)=>{
       const proof=String(f.get("proof")||""),exc=String(f.get("exc")||"");
       ask(t.readinessTitle,t.readinessBody,()=>act("cases/"+selected+"/readiness",{identityConfirmed:identity.readiness===true,confirmedLaterality:f.get("site"),
        ...(proof?{consentProofId:proof}:{}),...(exc?{consentExceptionId:exc}:{}),investigationsNote:f.get("inv")||undefined,equipmentNote:f.get("eq")||undefined,expectedVersion:V,...goOnUnpaid},reset));})}>
      <h3>{t.confirmReadiness}</h3>
      <p className="fnote">{locale==="fr"?"Les champs marqués * sont obligatoires.":"Fields marked * are required."}</p>
      {idDetails(caseRow.patientRef)}
      {idOk(caseRow.patientRef)&&chk(t.identity+" *",identity.readiness===true,v=>setIdentity(x2=>({...x2,readiness:v})))}
      {fields(<>
       {F(t.confirmedSite+" *",<select name="site" required>{choose}{LATERALITY.map(l2=><option key={l2} value={l2}>{state(l2)}</option>)}</select>)}
       {F(t.consentProof,<select key={proofs.map(p=>String(p.proofId)).join()} name="proof" defaultValue={proofs.length===1?String(proofs[0].proofId):""}><option value="">—</option>{proofs.map(p=><option key={String(p.proofId)} value={String(p.proofId)}>{s(p.externalRef)}</option>)}</select>)}
       {approvedConsentExc.length>0&&F(t.useException,<select name="exc"><option value="">—</option>{approvedConsentExc.map(e=><option key={String(e.exceptionId)} value={String(e.exceptionId)}>{label("EMERGENCY_REASON",e.reasonCode)}{e.approvedBy?"":" · "+w("To be confirmed")}</option>)}</select>)}
       {F(t.investigations,<input name="inv" type="text" maxLength={1000} autoComplete="off"/>,true)}
       {F(t.equipment,<input name="eq" type="text" maxLength={1000} autoComplete="off"/>,true)}</>,proofs.length===0?t.noProof:undefined)}
      {submit(t.confirmReadiness,<ClipboardCheck aria-hidden="true"/>,disabled||identity.readiness!==true||!idOk(caseRow.patientRef))}</form>}
     {caseRow.priority==="EMERGENCY"&&(["BOOKED","PRE_OP_VERIFIED"].includes(String(caseRow.state))||details.exceptions.some(e=>!e.approvedBy))&&<Card id="m14-exc" title={t.emergency}>
      {idDetails(caseRow.patientRef)}
      {tbl(t.emergency,[t.exceptionScope,t.phase,t.reason,t.rationale,t.state,""],details.exceptions.map(e=>[state(e.scope),state(e.phase),label("EMERGENCY_REASON",e.reasonCode),s(e.rationale),e.scope==="CONSENT"?(e.approvedBy?w("Confirmed afterwards")+(e.confirmedLate?" · "+w("Overdue"):""):w("To be confirmed")+(e.confirmDueAt?" · "+when(e.confirmDueAt):"")):(e.approvedBy?t.exceptionApproved:t.exceptionPending),
       e.approvedBy?s(e.approvalNote):e.scope==="CONSENT"
        // "Confirm the exception": a second person confirms an emergency consent exception with a note, within theatre_consent_exception_confirm_hours.
        ?<form key={String(e.exceptionId)} className="cx-row" onSubmit={form(f=>{const note=String(f.get("note")||"").trim();if(note.length<3){setNotice({kind:"error",text:w("Your confirmation")+": "+w("Tick the confirmation.")});return;}
          act("cases/"+selected+"/exception-approvals",{exceptionId:String(e.exceptionId),note});})}>
          <input name="note" aria-label={w("Your confirmation")} placeholder={w("Your confirmation")} maxLength={500} autoComplete="off"/>
          <button className="button-secondary b" type="submit" disabled={busy||!idOk(caseRow.patientRef)}><ShieldCheck aria-hidden="true"/><span>{w("Confirm the exception")}</span></button></form>
        :<button className="button-secondary b" key={String(e.exceptionId)} type="button" disabled={busy||!idOk(caseRow.patientRef)} onClick={()=>act("cases/"+selected+"/exception-approvals",{exceptionId:String(e.exceptionId)})}><ShieldCheck aria-hidden="true"/><span>{t.approveException}</span></button>]),t.none)}
      <p className="fnote">{w("The exception is only for an emergency.")}</p>
      {["BOOKED","PRE_OP_VERIFIED"].includes(String(caseRow.state))&&<form className="cx-form" noValidate onSubmit={form((f,reset)=>act("cases/"+selected+"/exceptions",{scope:f.get("scope"),...(f.get("scope")==="CHECKLIST"?{phase:f.get("phase")}:{}),reasonCode:f.get("reason"),rationale:f.get("why")},()=>{reset();setScope("CONSENT");}))}>
       <h3>{t.recordException}</h3>
       {fields(<>
        {F(t.exceptionScope,<select name="scope" value={scope} onChange={e=>setScope(e.target.value)}><option value="CONSENT">{t.scopeCONSENT}</option><option value="CHECKLIST">{t.scopeCHECKLIST}</option></select>)}
        {scope==="CHECKLIST"&&F(t.phase+" *",<select name="phase" required>{choose}<option value="SIGN_IN">{t.phaseSIGN_IN}</option><option value="TIME_OUT">{t.phaseTIME_OUT}</option><option value="SIGN_OUT">{t.phaseSIGN_OUT}</option></select>)}
        {F(t.reason+" *",<select name="reason" required>{choose}{activeOf(config,"EMERGENCY_REASON").map(c=><option key={c.code} value={c.code}>{opt(c)}</option>)}</select>)}
        {F(w("What was explained, or why the exception")+" *",<textarea name="why" required maxLength={1000} rows={3}/>,true)}</>)}
       {submit(t.recordException,<ShieldAlert aria-hidden="true"/>,busy,true)}</form>}</Card>}
     {readTab("pre",details)}
    </>,who:<>
     {caseRow.state==="BOOKED"&&checklist("SIGN_IN")}
     {caseRow.state==="PRE_OP_VERIFIED"&&<>
      {checklist("TIME_OUT")}
      {/* Drawn "team named before entry" and "first count before incision" (V1315): recorded while the case is ready, before the start.
          The start is refused (m14_team_missing, m14_first_count_missing) while the hospital's settings ask for them (default on). */}
      {(()=>{const firstDone=new Set(details.intraop.filter(e=>e.eventKind==="COUNT"&&e.countPhase==="FIRST").map(e=>String(e.itemCode)));
       const missingFirst=activeOf(config,"COUNT_ITEM").filter(c=>!firstDone.has(c.code));
       const team=details.intraop.filter(e=>e.eventKind==="TEAM_MEMBER");
       return <>
        {(team.length===0||missingFirst.length>0)&&<Line>{locale==="fr"?"Avant le début : ":"Before the start: "}{[team.length===0&&(locale==="fr"?"nommer l’équipe":"name the team"),
         missingFirst.length>0&&(locale==="fr"?"premier comptage de ":"first count of ")+missingFirst.map(opt).join(", ")].filter(Boolean).join(" · ")}</Line>}
        {may("intraop")&&<form className="cx-form" noValidate onSubmit={form((f,reset)=>act("cases/"+selected+"/intraop",{eventKind:"TEAM_MEMBER",staffId:teamStaffId.trim(),value:f.get("value")},()=>{reset();setTeamStaffId("");}))}>
         <h3>{w("Name the team")}</h3>
         <p className="fnote">{locale==="fr"?"Les champs marqués * sont obligatoires.":"Fields marked * are required."}{team.length>0?" "+(locale==="fr"?"Déjà nommés : ":"Named so far: ")+team.map(e=>staff(e.staffId)+" ("+roleWord(e.value)+")").join(", "):""}</p>
         {fields(<>
           <StaffPicker id="m14-pre-team-staff" label={x.staffMember} value={teamStaffId} onChange={setTeamStaffId} accountOnly lang={locale} required/>
           {F(t.role+" *",<select name="value" required>{choose}{(teamRoles??[]).map(r=><option key={r.code} value={r.code}>{locale==="fr"?r.fr:r.en}</option>)}</select>)}</>)}
         {submit(t.recordEvent,<Check aria-hidden="true"/>,disabled,true)}</form>}
        {/* Every item on one form, saved with one press; an item already counted is not asked again. */}
        {may("intraop")&&missingFirst.length>0&&<form className="cx-form" noValidate onSubmit={form((f,reset)=>{
          const bodies=missingFirst.filter(c=>String(f.get("c-"+c.code)??"")!=="").map(c=>{const n=Number(f.get("c-"+c.code));return {eventKind:"COUNT",countPhase:"FIRST",itemCode:c.code,countBefore:n,countAfter:n};});
          if(bodies.length===0){setNotice({kind:"error",text:x.countOne});return;}
          void recordMany("cases/"+selected+"/intraop",bodies,reset);})}>
         <h3>{locale==="fr"?"Premier comptage":"First count"}</h3>
         {fields(missingFirst.map(c=><label key={c.code}><span>{opt(c)}</span><input name={"c-"+c.code} type="number" min={0} step={1} inputMode="numeric"/></label>))}
         {submit(t.recordEvent,<Check aria-hidden="true"/>,disabled,true)}</form>}</>;})()}
      {!may("start")?<Line>{locale==="fr"?"Le chirurgien commence l’opération.":"The surgeon starts the operation."}</Line>:<div className="cx-row"><button className="button-primary b" type="button" disabled={disabled} onClick={()=>ask(t.startTitle,t.startBody,()=>act("cases/"+selected+"/start",{expectedVersion:V},goOn("M14-S05")))}><Play aria-hidden="true"/><span>{t.startProcedure}</span></button></div>}</>}
     {caseRow.state!=="BOOKED"&&caseRow.state!=="PRE_OP_VERIFIED"&&readTab("who",details)}
    </>})}</>}

   {screen==="M14-S04"&&<>
    {worklist(["BOOKED","PRE_OP_VERIFIED","IN_PROCEDURE","RECOVERY"])}
    {caseDialog(caseRow&&details&&(mayChart?{anaes:<>
     {section(w("Anaesthesia record"),tbl(t.anaesthesia,[t.entryKind,t.field,t.value,t.observedAt,t.by,t.correctionOf],details.anaesthesia.map(a=>[a.entryKind==="NOTE"?(locale==="fr"?"Note":"Note"):a.entryKind==="SIGNATURE"?(locale==="fr"?"Signature":"Signature"):state(a.entryKind),a.entryKind==="NOTE"||a.entryKind==="SIGNATURE"?"—":label("MONITORING_FIELD",a.fieldCode),s(a.value),when(a.observedAt),staff(a.clinicianId),a.correctsEntryId?(()=>{const o=details.anaesthesia.find(x2=>x2.entryId===a.correctsEntryId);return o?label("MONITORING_FIELD",o.fieldCode)+" · "+when(o.observedAt):"—";})():"—"]),w("No entry yet.")))}
     <form className="cx-form" noValidate onSubmit={form((f,reset,empty)=>{
       const at=facilityInputToIso(String(f.get("at")||""))||toInstant(String(f.get("at")||""));if(!at){setNotice({kind:"error",text:errorText("invalid_time",locale)});return;}
       // One round of the chart: every reading taken at this time, saved with one press; each stays its own entry.
       const read=activeOf(config,"MONITORING_FIELD").map(c=>({c,value:String(f.get("v-"+c.code)||"").trim()})).filter(r=>r.value);
       if(read.length===0){setNotice({kind:"error",text:locale==="fr"?"Écrivez au moins une mesure.":"Write at least one reading."});return;}
       if(read.some(r=>/pressure|tension|\bbp\b|\bta\b/i.test(opt(r.c))&&!/^\d{2,3}\/\d{2,3}$/.test(r.value))){setNotice({kind:"error",text:w("Write the pressure as 120/80.")});return;}
       const corr=String(f.get("corr")||"");
       if(corr&&read.length>1){setNotice({kind:"error",text:locale==="fr"?"Une correction remplace une seule mesure : n’en écrivez qu’une.":"A correction replaces one reading: write only that one."});return;}
       void recordMany("cases/"+selected+"/anaesthesia",read.map(r=>({entryKind:f.get("kind"),fieldCode:r.c.code,value:r.value,observedAt:at,correctsEntryId:corr||undefined})),reset,b=>empty("v-"+String(b.fieldCode)));})}>
      <h3>{t.anaesthesia}</h3>
      <p className="fnote">{locale==="fr"?"Les champs marqués * sont obligatoires.":"Fields marked * are required."}</p>
      {fields(<>
       {F(t.entryKind,<select name="kind"><option value="RECORD">{t.RECORD}</option><option value="ASSESSMENT">{t.ASSESSMENT}</option></select>)}
       {activeOf(config,"MONITORING_FIELD").map(c=>F(opt(c),<input name={"v-"+c.code} type="text" maxLength={500} autoComplete="off"/>))}
       <NowInput key={details.anaesthesia.length} name="at" label={t.observedAt} lang={locale}/>
       {F(t.correctionOf,<select name="corr"><option value="">—</option>{details.anaesthesia.map(a=><option key={String(a.entryId)} value={String(a.entryId)}>{label("MONITORING_FIELD",a.fieldCode)} · {when(a.observedAt)}</option>)}</select>,true)}</>)}
      {submit(t.recordAnaesthesia,<Check aria-hidden="true"/>,disabled)}</form>
     {/* The anaesthetist gives medicines and notes the times here, on the chart: the button "Medicine or fluid" of a case leads to this page. */}
     {section(w("Medicine or fluid given"),<MedicationCard caseId={selected} lang={l} canRecord={mayGive}/>)}
     {section(w("Times"),<CaseTimesCard caseId={selected} lang={l} canRecord={mayChart}/>)}
     {/* Drawing 13, anaesthesia chart: "Add a note" (with its reason) and "Sign the chart" (once, with a confirmation).
         Both are append-only entries on the same endpoint (V1307); the server and the database refuse a second signature. */}
     {(()=>{const signed=details.anaesthesia.find(a=>a.entryKind==="SIGNATURE");return <>
      <form className="cx-form" noValidate onSubmit={form((f,reset)=>{
        const note=String(f.get("note")||"").trim(),why=String(f.get("why")||"").trim();
        if(!note||!why){setNotice({kind:"error",text:locale==="fr"?"Écrivez la note et sa raison.":"Write the note and its reason."});return;}
        const value=(note+" — "+why).slice(0,500),sig=selected+"|"+value;
        if(noteAt.current.sig!==sig)noteAt.current={sig,at:new Date().toISOString()};
        act("cases/"+selected+"/anaesthesia",{entryKind:"NOTE",value,observedAt:noteAt.current.at},()=>{noteAt.current={sig:"",at:""};reset();});})}>
       <h3>{locale==="fr"?"Ajouter une note":"Add a note"}</h3>
       {fields(<>
        {F((locale==="fr"?"Note":"Note")+" *",<textarea name="note" required maxLength={400}/>,true)}
        {F((locale==="fr"?"Raison":"Reason")+" *",<input name="why" type="text" required maxLength={90} autoComplete="off"/>,true)}</>)}
       {submit(locale==="fr"?"Ajouter la note":"Add the note",<Plus aria-hidden="true"/>,disabled,true)}</form>
      {signed
       ?<Line>{(locale==="fr"?"Feuille signée par ":"Chart signed by ")+staff(signed.clinicianId)+" · "+when(signed.observedAt)}</Line>
       :<div className="cx-row"><button type="button" className="button-primary b" disabled={disabled||busy||details.anaesthesia.length===0}
         onClick={()=>ask(locale==="fr"?"Signer la feuille d’anesthésie":"Sign the anaesthesia chart",locale==="fr"?"Une fois signée, la feuille ne se modifie plus ; une correction reste une nouvelle entrée.":"Once signed the chart is closed for edits; a correction is still a new entry.",
          ()=>act("cases/"+selected+"/anaesthesia",{entryKind:"SIGNATURE",value:"SIGNED",observedAt:new Date().toISOString()}))}>
         <CheckCheck aria-hidden="true"/><span>{locale==="fr"?"Signer la feuille":"Sign the chart"}</span></button></div>}
     </>;})()}</>}:{}))}</>}

   {screen==="M14-S05"&&<>
    {worklist(["IN_PROCEDURE","RECOVERY","COMPLETED"])}
    {caseDialog(caseRow&&details&&(()=>{
     // The first count, before the incision, says nothing about the closing: it only fills in the closing form.
     const cRows=details.intraop.filter(e=>e.eventKind==="COUNT"&&e.countPhase!=="FIRST");
     const firstCount=new Map(details.intraop.filter(e=>e.eventKind==="COUNT"&&e.countPhase==="FIRST").map(e=>[String(e.itemCode),String(e.countBefore??"")]));
     // A count is right when before + items added = after, the same rule as the service. Only the latest count of each item counts,
     // so a correct recount clears an earlier wrong one and the move to recovery is not closed by a count already put right.
     const latestCount=new Map<string,typeof cRows[number]>();
     for(const e of cRows){const k=String(e.itemCode);const p=latestCount.get(k);if(!p||String(e.recordedAt??"")>=String(p.recordedAt??""))latestCount.set(k,e);}
     const mismatches=[...latestCount.values()].filter(e=>Number(e.countBefore)+Number(e.countAdded??0)!==Number(e.countAfter));
     return {op:<>
     <h2>{t.intraop}</h2>
     {mismatches.length>0&&<div role="alert" className="crit"><ShieldAlert aria-hidden="true"/><div><b>{x.countBad}</b><span>{mismatches.map(m=>`${label("COUNT_ITEM",m.itemCode)} (${m.countBefore} → ${m.countAfter})`).join(", ")}. {x.countBadBody}</span></div></div>}
     {cRows.length>0&&mismatches.length===0&&<Line>{x.countOk+cRows.length}</Line>}
     {section(t.intraop,tbl(t.intraop,[t.entryKind,x.staffMember,t.countItem,t.value,t.before,t.after,t.note,t.observedAt],details.intraop.map(e=>[state(e.eventKind),staff(e.staffId),e.eventKind==="COUNT"?countItem(e):"—",e.eventKind==="TEAM_MEMBER"?roleWord(e.value):s(e.value),s(e.countBefore),closingCount(e),s(e.note),when(e.recordedAt)]),t.none))}
     {caseRow.state==="IN_PROCEDURE"&&<>
      {(()=>{
       const entry=may("intraop")&&<form className="cx-form" noValidate onSubmit={form((f,reset,empty)=>{
        const k=eventKind;
        const body:Record<string,unknown>={eventKind:k};
        if(k==="TEAM_MEMBER"){body.staffId=teamStaffId.trim();body.value=f.get("value");}
        else if(k==="COUNT"){
         // Every item counted at closing is saved with one press; a count that does not match needs the note, and nothing is sent before it is written.
         const note=String(f.get("note")||"").trim(),got=(p:string,code:string)=>String(f.get(p+"-"+code)??"");
         const bodies=activeOf(config,"COUNT_ITEM").filter(c=>got("a",c.code)!=="").map(c=>{const added=got("d",c.code);return {eventKind:"COUNT",itemCode:c.code,countBefore:got("b",c.code)===""?null:Number(got("b",c.code)),countAfter:Number(got("a",c.code)),...(added?{countAdded:Number(added)}:{})};});
         if(bodies.length===0||bodies.some(b=>b.countBefore===null)){setNotice({kind:"error",text:x.countOne});return;}
         const wrong=(b:typeof bodies[number])=>Number(b.countBefore)+Number(b.countAdded??0)!==b.countAfter;
         if(bodies.some(wrong)&&!note){setNotice({kind:"error",text:errorText("count_discrepancy_note_required",locale)});return;}
         void recordMany("cases/"+selected+"/intraop",bodies.map(b=>note?{...b,note}:b),reset,b=>empty("a-"+String(b.itemCode),"d-"+String(b.itemCode)));return;}
        else{body.value=f.get("value");body.note=f.get("note")||undefined;}
        act("cases/"+selected+"/intraop",body,()=>{reset();setTeamStaffId("");});})}>
       <h3>{t.intraop}</h3>
       <p className="fnote">{locale==="fr"?"Les champs marqués * sont obligatoires.":"Fields marked * are required."}</p>
       {fields(<>
        {F(t.entryKind,<select name="kind" value={eventKind} onChange={e=>setEventKind(e.target.value)}><option value="TEAM_MEMBER">{t.team}</option><option value="COUNT">{t.count}</option><option value="SPECIMEN">{t.specimen}</option><option value="EVENT">{t.event}</option></select>,true)}
        {eventKind==="TEAM_MEMBER"&&<>
         <StaffPicker id="m14-team-staff" label={x.staffMember} value={teamStaffId} onChange={setTeamStaffId} accountOnly lang={locale} required/>
         {F(t.role+" *",<select name="value" required>{choose}{(teamRoles??[]).map(r=><option key={r.code} value={r.code}>{locale==="fr"?r.fr:r.en}</option>)}</select>)}
         <p className="fnote">{w("Scrub and circulating are two people.")}</p></>}
        {eventKind==="COUNT"&&<>
         {activeOf(config,"COUNT_ITEM").map(c=><div key={c.code+(firstCount.get(c.code)??"")} role="group" aria-label={opt(c)} className="w"><b>{opt(c)}</b><div className="cx-fields">
          {F(w("Counted"),<input name={"b-"+c.code} type="number" min={0} step={1} inputMode="numeric" defaultValue={firstCount.get(c.code)??""}/>)}
          {F(w("Added during the operation"),<input name={"d-"+c.code} type="number" min={0} step={1} inputMode="numeric"/>)}
          {F(w("Counted at closing"),<input name={"a-"+c.code} type="number" min={0} step={1} inputMode="numeric"/>)}</div></div>)}</>}
        {(eventKind==="SPECIMEN"||eventKind==="EVENT")&&F(eventKind==="SPECIMEN"?t.label:t.description,<input name="value" type="text" maxLength={500} autoComplete="off"/>,true)}
        {eventKind==="SPECIMEN"&&<p className="fnote">{locale==="fr"?"Ceci numérote le prélèvement. Le laboratoire ne reçoit rien : faites aussi la demande d’examen dans le dossier du patient.":"This numbers the specimen. The laboratory is not told: also request the test from the patient’s record."}</p>}
        {eventKind!=="TEAM_MEMBER"&&F(t.note,<input name="note" type="text" maxLength={500} autoComplete="off"/>,true)}</>)}
       {submit(t.recordEvent,<Check aria-hidden="true"/>,disabled,true)}</form>;
       // The items counted at closing, all of them right: said in the record without asking again.
       const counted=activeOf(config,"COUNT_ITEM").every(c=>latestCount.has(c.code))&&mismatches.length===0;
       const finish=may("outcome")&&<FinishOperation key={selected} caseId={selected} lang={l} counted={counted} off={disabled||busy||mismatches.length>0} words={{title:t.outcome,time:t.completedAt,save:t.recordOutcome}}
        confirm={run=>ask(t.outcomeTitle,t.outcomeBody,run)} finish={(completedAt,summary)=>act("cases/"+selected+"/outcome",{completedAt,summary,expectedVersion:V})}/>;
       // The end of the operation is the surgeon's step, so the surgeon finds its form first; the theatre nurse finds the counts first.
       return viewerRole==="surgeon"?<>{finish}{entry}</>:<>{entry}{finish}</>;})()}
      {closeCaseForm()}</>}
     {details.outcome&&<OperativeSummary key={selected} caseId={selected}/>}
     {(()=>{const href=operativeSummaryPrintPath(selected,String(details.case.state??""),Boolean(details.outcome));return href?<div className="cx-row"><a className="button-secondary b" href={href}><Printer aria-hidden="true"/><span>{t.printOperativeSummary}</span></a></div>:null;})()}
     {readTab("op",details)}
    </>,who:<>{caseRow.state==="IN_PROCEDURE"?checklist("SIGN_OUT"):readTab("who",details)}</>};
    })())}</>}

   {screen==="M14-S06"&&incoming.length===0&&receiverOnly&&<StateMessage kind="empty" message={t.noIncoming}/>}
   {screen==="M14-S06"&&incoming.length>0&&<Card id="m14-in" title={t.incoming}>
    {incoming.map(h=>{const key=String(h.requestId);return <form key={key} className="cx-form" noValidate onSubmit={form((f,reset)=>ask(t.acceptTitle,t.acceptBody,()=>act("cases/"+String(h.caseId)+"/handover/acknowledge",
      {requestId:h.requestId,identityConfirmed:identity[key]===true,readBack:f.get("readBack"),expectedVersion:Number(h.version)},reset),h))}>
     <p><b>{who(h.patientRef)}</b> · {label("PROCEDURE",h.procedureCode)} · {state(h.laterality)} · {label("DESTINATION",h.destinationCode)} · {s(h.receiverName)} · {when(h.submittedAt)}</p>
     {idDetails(h.patientRef)}
     <Kv rows={SBAR.map(p=>[t[p],s(h[p])] as [string,string])}/>
     {/* What theatre already gave and ordered, read before the tick below, so the ward gives nothing twice. */}
     <TheatreCareView medications={h.medications} postOp={h.postOp} lang={l}/>
     {idOk(h.patientRef)&&<>
      <h3>{t.completeHandover}</h3>
      {chk(t.receiptIdentity+" *",identity[key]===true,v=>setIdentity(x2=>({...x2,[key]:v})))}
      {fields(F(t.readBack+" *",<textarea name="readBack" required maxLength={1000} rows={3}/>,true))}</>}
     {submit(t.completeHandover,<CheckCheck aria-hidden="true"/>,busy||identity[key]!==true||!idOk(h.patientRef))}</form>;})}</Card>}
   {screen==="M14-S06"&&!receiverOnly&&<>
    {worklist(["RECOVERY"])}
    {handedOver()}
    {caseDialog(caseRow&&details&&{rec:<>
     {section(t.recovery,tbl(t.recovery,[t.criterion,t.result,t.observation,"Aldrete",t.by,t.observedAt],details.recovery.map(r=>[r.criterionCode==="ALDRETE"?"Aldrete":label("RECOVERY_CRITERION",r.criterionCode),r.met?t.met:t.notMet,s(r.observation),r.aldreteScore==null?"—":r.aldreteScore+"/10",staff(r.assessedBy),when(r.assessedAt)]),w("No observation yet.")))}
     {caseRow.state==="RECOVERY"&&<>
      {/* One round of recovery: every criterion looked at, one observation, and the score (reserved ALDRETE entry, V1074), saved with one press. */}
      {may("recovery")&&<form className="cx-form" noValidate onSubmit={form((f,reset,empty)=>{const sc=String(f.get("aldrete")||"").trim(),obs=String(f.get("obs")||"").trim();
        if(sc!==""&&!/^(?:10|\d)$/.test(sc)){setNotice({kind:"error",text:w("Aldrete score (0 to 10)")});return;}
        const seen=activeOf(config,"RECOVERY_CRITERION").filter(c=>f.get("m-"+c.code));
        const bodies=[...seen.map(c=>({criterionCode:c.code,met:f.get("m-"+c.code)==="true",...(obs?{observation:obs}:{})})),
         ...(sc!==""?[{criterionCode:"ALDRETE",met:scoreToLeave==null||Number(sc)>=scoreToLeave,aldreteScore:Number(sc),...(obs&&!seen.length?{observation:obs}:{})}]:[])];
        if(bodies.length===0){setNotice({kind:"error",text:x.pickOne});return;}
        void recordMany("cases/"+selected+"/recovery",bodies,reset,b=>empty(b.criterionCode==="ALDRETE"?"aldrete":"m-"+String(b.criterionCode)));})}>
       <h3>{t.assess}</h3>
       <p className="fnote">{w("Recovery score needed to leave")}: {scoreToLeave??"—"} / 10</p>
       {fields(<>
        {activeOf(config,"RECOVERY_CRITERION").map(c=><div key={c.code} className="cx-fields-pair">{F(opt(c),<select name={"m-"+c.code}><option value="">{x.notYet}</option><option value="true">{t.met}</option><option value="false">{t.notMet}</option></select>)}</div>)}
        {F(w("Aldrete score (0 to 10)"),<input name="aldrete" inputMode="numeric" maxLength={2} autoComplete="off"/>)}
        {F(t.observation,<input name="obs" type="text" maxLength={500} autoComplete="off"/>,true)}</>,
        (()=>{const last=[...details.recovery].filter(r=>r.aldreteScore!=null).sort((a,b)=>String(b.assessedAt).localeCompare(String(a.assessedAt)))[0];return last?"Aldrete "+last.aldreteScore+"/10 · "+when(last.assessedAt):undefined;})())}
       {submit(w("Add observation"),<ClipboardCheck aria-hidden="true"/>,disabled,true)}</form>}
      {details.canRequestHandover&&<form className="cx-form" noValidate onSubmit={form((f,reset)=>ask(t.handoverTitle,t.handoverBody,()=>act("cases/"+selected+"/handover",
        {destinationCode:f.get("dest"),receiverName:receiverName(f.get("rid")),receiverId:f.get("rid"),...Object.fromEntries(SBAR.map(p=>[p,f.get(p)])),
         ...(details.handoverRequest?{previousRequestId:details.handoverRequest.requestId,reassignReason:f.get("reassign")}:{}),expectedVersion:V},reset)))}>
       <h3>{details.handoverRequest?t.reassign:t.handover}</h3>
       <p className="fnote">{locale==="fr"?"Les champs marqués * sont obligatoires.":"Fields marked * are required."}</p>
       {fields(<>
        {F(t.destination+" *",<select name="dest" required defaultValue={activeOf(config,"DESTINATION").length===1?activeOf(config,"DESTINATION")[0].code:""}>{choose}{activeOf(config,"DESTINATION").map(c=><option key={c.code} value={c.code}>{opt(c)}</option>)}</select>)}
        {F(x.receiverOn+" *",<select name="rid" required>{choose}{(receivers??[]).map(r=><option key={String(r.receiverId)} value={String(r.receiverId)}>{receiverName(r.receiverId)} ({t.shiftUntil} {when(r.shiftUntil)})</option>)}</select>,true)}
        {SBAR.map(p=>F(t[p]+" *",<textarea name={p} required maxLength={1000} rows={3}/>,true))}
        {details.handoverRequest&&F(t.reassignReason+" *",<input name="reassign" type="text" required minLength={8} maxLength={500} autoComplete="off"/>,true)}</>,receivers===null?x.notAllowed:receivers.length===0?t.noReceivers:undefined)}
       {submit(details.handoverRequest?t.reassign:t.requestHandover,<Send aria-hidden="true"/>,disabled||!receivers?.length)}</form>}
      {details.handoverRequest&&<Card id="m14-await" title={t.awaitingReceipt}><p>{label("DESTINATION",details.handoverRequest.destinationCode)} · {receiverOf(details.handoverRequest)} · {when(details.handoverRequest.submittedAt)}</p>
       {details.handoverRequest.receiverOnShift!==true&&<p role="alert">{t.receiverUnavailable}</p>}</Card>}
      {closeCaseForm()}</>}
     {details.closure&&<Line>{(locale==="fr"?"Dossier clos : ":"Case closed: ")+(({DIED:["Died","Décédé"],INTENSIVE_CARE:["Intensive care","Soins intensifs"],TRANSFERRED:["Another hospital","Autre hôpital"],ABANDONED:["Operation abandoned","Opération abandonnée"]} as Record<string,[string,string]>)[String(details.closure.outcome)]?.[locale==="fr"?1:0]??"")+" · "+s(details.closure.note)+" · "+staff(details.closure.closedBy)+" · "+when(details.closure.closedAt)}</Line>}
     {details.handoverHistory.length>1&&tbl(t.handover,[t.version,t.receiver,t.destination,t.reassignReason,t.observedAt],details.handoverHistory.map(h=>[s(h.revision),receiverOf(h),label("DESTINATION",h.destinationCode),s(h.reassignReason),when(h.submittedAt)]),t.none)}
     {details.handover?.readBack!=null&&<Line>{t.readBack}: {s(details.handover.readBack)}</Line>}
     {readTab("rec",details)}</>})}</>}

   {screen==="M14-S01"&&selected===""&&missing.length===0&&!receiverOnly&&<section id="theatre-configuration" aria-label={x.configure} style={{marginBlock:12}}>
    <div className="cx-row"><button type="button" className="button-secondary b" aria-haspopup="dialog" aria-expanded={configOpen} onClick={()=>setConfigOpen(true)}><Settings aria-hidden="true"/><span>{w("Theatre settings")}</span></button></div></section>}
   {bookingDialog}{configDialog}
  </TheatreShell>
  {bridge}{dialog}
 </section>;
}
