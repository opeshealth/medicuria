"use client";
import {OfferedImagingPicker} from "./OfferedImagingPicker";
import {serverMessage as generalMessage,stateLabel} from "../../lib/clinical/server-message";
import {imagingMessage} from "../../lib/imaging/messages";
const serverMessage=(code:unknown,lang:string)=>imagingMessage(code,lang)??generalMessage(code,lang);
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {isOutage,UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import type {FormEvent,MouseEvent as ReactMouseEvent,ReactNode} from "react";
import {CheckField,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,PatientBanner,RequiredNote,confirmAccessible} from "../dashboards/kit";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {takeEncounterContext,setEncounterContext} from "../encounters/encounter-context";
import {takePatientHandoff,setPatientHandoff} from "../encounters/patient-handoff";
import {EncounterPicker,PatientPicker} from "../shared-pickers/pickers";
import actions from "../shared-pickers/actions.module.css";
import {api} from "../../lib/scheduling/client";
import {imaging,uuid,reason} from "../../lib/imaging/client";
import {PacsConnection,PacsPatientNumbers,ScannerWorklist} from "./ImagingCommissioning";
import baseStyles from "../../app/workforce/referrals/referrals.module.css";
import local from "./imaging.module.css";
import {ArrowRight,CalendarPlus,Check,CheckCheck,ExternalLink,FileText,FolderOpen,Plus,RefreshCw,Save,Send,ShieldCheck,Undo2,X} from "lucide-react";
const I={size:20,"aria-hidden":true};
const styles:Record<string,string>={...baseStyles,root:baseStyles.root+" "+local.root,primaryAction:local.primaryAction,panel:baseStyles.panel+" "+local.panel};
/** M12 imaging and radiology workflow screens S01-S07 on the canonical /workforce/clinical/M12-S0x routes (GATED BUILD, Issue #71).
 * Dark by default: the BFF answers 503 module_not_authorized until the module flag and authorization reference are configured, and 503 cell_not_integrated until a trusted cell exists.
 * No clinical content is shipped: screening questions, report templates and critical-finding definitions are governed configuration that is empty by default.
 * No image is displayed or interpreted here; the PACS viewer is an external, authorized integration surface. */
export type Screen="M12-S01"|"M12-S02"|"M12-S03"|"M12-S04"|"M12-S05"|"M12-S06"|"M12-S07";
const SCREENS:readonly Screen[]=["M12-S01","M12-S02","M12-S03","M12-S04","M12-S05","M12-S06","M12-S07"];
type Locale="en"|"fr";
type Row={requestId:string;accessionNumber:string;patientId:string;encounterId?:string;procedureCode:string;procedureDisplay:string;modalityCode:string;priority:string;screeningState:string;lifecycleState:string;version:number;cancelledAt:string|null;indication?:string;contrastRequired?:boolean};
type Report={versionId:string;versionNo:number;kind:string;status:string;findings:string;impression:string;comparison:string;criticalFinding:boolean;authorId:string;rowVersion:number;verifiedBy:string|null;amendmentReasonCode:string|null;amendsVersionId?:string|null;criticalDefinitionId?:string|null;returnReasonCode?:string|null};
type Detail=Row&{screeningAnswers?:Record<string,unknown>;bookings:{bookingId:string;appointmentRef:string;resourceRef:string;startsAt:string;status:string}[];acquisition:{studyInstanceUid:string;outcome:string;numberOfSeries:number;numberOfInstances:number}|null;reports:Report[];events:{seq:number;eventType:string;occurredAt:string;authorizationRef:string}[]};
type VerifyRow={patientId?:string;versionId:string;requestId:string;accessionNumber:string;versionNo:number;kind:string;authorId:string;submittedAt:string;criticalFinding:boolean;rowVersion:number};
type ResultRow={patientId?:string;requestId:string;versionId:string;versionNo:number;kind:string;accessionNumber:string;procedureDisplay:string;criticalFinding:boolean;verifiedAt:string;amendmentReasonCode:string|null};
type ViewerAnswer={pacs:{available:boolean;reason:string;launchReference?:string};study:Record<string,unknown>};
type ConfigRow={configId:string;configKey:string;version:number;status:string;content?:Record<string,unknown>};
type Slot={appointmentId:string;status:string;patientRef?:string;startsAt:string;resourceCode:string;resourceType:string};
const dict={
 en:{language:"Language",warning:"Governed build: this module is disabled until the independent safety review is signed off. Screening protocols, report templates and critical-finding definitions are configuration supplied by the clinical authority and are empty by default; with none active the system refuses to act. No image interpretation is performed here.",
  notAuthorized:"This module is not authorized for use. It is disabled until the independent review and a written authorization reference are recorded.",notIntegrated:"No trusted clinical cell is connected to this screen yet.",signin:"Hospital sign-in required.",forbidden:"Your role cannot perform this action.",
  denied:"Action refused: ",ok:"The server accepted the action.",invalid:"Check the entered values.",load:"Load",refresh:"Refresh list",empty:"Nothing to show.",none:"None",select:"Select",
  request:"Imaging request",patient:"Patient",encounter:"Encounter",accession:"Accession",procedure:"Procedure",modality:"Modality code",priority:"Priority",screening:"Screening",state:"Status",version:"Version",
  s01:"Imaging requests",s01a:"Open imaging request",s02:"Imaging request and screening",s02a:"Submit imaging request",s03:"Imaging schedule",s03a:"Book examination",s04:"Acquisition worklist",s04a:"Confirm acquisition outcome",
  s05:"Study viewer launch",s05a:"Open authorized PACS viewer",s06:"Radiology report editor",s06a:"Submit report for verification",s07:"Radiology verification and amendment",s07a:"Verify report",
  procSystem:"Procedure code system",procCode:"Procedure code",procDisplay:"Procedure display",indication:"Clinical indication",contrast:"Contrast required",screenOutcome:"Screening outcome (clinician judgement)",cleared:"Cleared",referred:"Refer to a reviewer",
  answers:"Screening answers, one for each question of the approved protocol",protocols:"Active screening protocols (governed configuration)",noProtocol:"No approved screening protocol is active: requests are refused until the clinical authority supplies one.",
  reviewTitle:"Screening awaiting review",approve:"Approve screening",decline:"Decline screening",reasonCode:"Reason code (e.g. CLEARED_BY_REVIEW)",
  appointment:"Appointment reference",book:"Book examination",cancel:"Cancel request",cancelReason:"Cancellation reason code",
  study:"Study Instance UID (reference only)",outcome:"Outcome",series:"Number of series",instances:"Number of instances",performed:"Performed at",identity:"Patient identity confirmed at the modality",
  launch:"Open authorized PACS viewer",pacsUnavailable:"PACS unavailable. The study metadata below is preserved; no image data is held or shown by Medicuria.",pacsNote:"The external PACS viewer is an integration surface; Medicuria makes no claim of certified image interpretation.",
  launchUsed:"This viewer link was already issued and cannot be issued again. Select Open authorized PACS viewer once more to get a new link.",
  viewerReady:"Open the study in the PACS viewer (new tab)",viewerShort:"The link is for you and this study only and expires within minutes. Request it again if it has expired.",
  results:"My verified results awaiting receipt",amended:"Amended",openResult:"Open report",acknowledge:"Confirm receipt",readFirst:"Open the report before confirming receipt. An amended report needs a new receipt.",
  findings:"Findings",impression:"Impression",comparison:"Comparison",critical:"Critical finding (clinician decision)",criticalDef:"Critical-finding definition ID (optional, governed)",saveDraft:"Save as new draft",submit:"Submit report for verification",
  amend:"Amendment of verified version",amendReason:"Amendment reason code",reports:"Report versions (nothing is overwritten)",author:"Author",verifiedBy:"Verified by",
  verify:"Verify report",returnReport:"Return to author",queue:"Reports awaiting verification",sod:"The verifier must be a different person from the author.",history:"History (hash-chained ledger)",bookings:"Appointment bookings",study2:"Study reference",
  who:"Patient and encounter",pickBoth:"Choose the patient and the encounter.",pickModality:"Choose the modality to see its screening protocol.",question:"Question code",answer:"Answer",addAnswer:"Add answer",answersError:"Give each answer its own question code and a value.",check:"Check this value.",codeHint:"Capital letters, digits and underscores, at least 3.",
  day:"Appointment date",slot:"Imaging appointment",noSlot:"No confirmed imaging appointment for this patient on this date. Book it in scheduling first.",appointmentHint:"The appointment list could not be read. Enter the reference given by scheduling.",close:"Close",record:"Record acquisition",noneWaiting:"No request is ready for this step.",
  yes:"Yes",no:"No",staffRef:"Staff ref.",criticalShort:"Critical",returnReason:"Return reason code",submitted:"Submitted",draftOpen:"Editing draft",saveChanges:"Save changes to draft",saveFirst:"Save the draft before submitting it.",recorded:"Recorded definition"},
 fr:{language:"Langue",warning:"Version sous contrôle : ce module est désactivé tant que la revue de sécurité indépendante n'est pas signée. Les protocoles de dépistage, modèles de compte rendu et définitions de découverte critique sont une configuration fournie par l'autorité clinique et sont vides par défaut ; sans configuration active, le système refuse d'agir. Aucune interprétation d'image n'est faite ici.",
  notAuthorized:"Ce module n'est pas autorisé. Il reste désactivé tant que la revue indépendante et une référence d'autorisation écrite ne sont pas enregistrées.",notIntegrated:"Aucune cellule clinique de confiance n'est encore connectée à cet écran.",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cette action.",
  denied:"Action refusée : ",ok:"Action acceptée par le serveur.",invalid:"Vérifiez les valeurs saisies.",load:"Charger",refresh:"Actualiser la liste",empty:"Rien à afficher.",none:"Aucun",select:"Sélectionner",
  request:"Demande d'imagerie",patient:"Patient",encounter:"Séjour",accession:"Numéro d'accession",procedure:"Examen",modality:"Code de modalité",priority:"Priorité",screening:"Dépistage",state:"État",version:"Version",
  s01:"Demandes d'imagerie",s01a:"Ouvrir la demande d'imagerie",s02:"Demande d'imagerie et dépistage",s02a:"Soumettre la demande d'imagerie",s03:"Planning d'imagerie",s03a:"Réserver l'examen",s04:"Liste de travail d'acquisition",s04a:"Confirmer le résultat d'acquisition",
  s05:"Lancement du visualiseur d'étude",s05a:"Ouvrir le visualiseur PACS autorisé",s06:"Éditeur de compte rendu de radiologie",s06a:"Soumettre le compte rendu pour vérification",s07:"Vérification et rectificatif de radiologie",s07a:"Vérifier le compte rendu",
  procSystem:"Système de codage de l'examen",procCode:"Code de l'examen",procDisplay:"Libellé de l'examen",indication:"Indication clinique",contrast:"Produit de contraste requis",screenOutcome:"Résultat du dépistage (jugement clinique)",cleared:"Validé",referred:"Référer à un relecteur",
  answers:"Réponses de dépistage, une par question du protocole approuvé",protocols:"Protocoles de dépistage actifs (configuration gouvernée)",noProtocol:"Aucun protocole de dépistage approuvé n'est actif : les demandes sont refusées tant que l'autorité clinique n'en fournit pas.",
  reviewTitle:"Dépistages en attente de relecture",approve:"Approuver le dépistage",decline:"Refuser le dépistage",reasonCode:"Code du motif (ex. CLEARED_BY_REVIEW)",
  appointment:"Référence du rendez-vous",book:"Réserver l'examen",cancel:"Annuler la demande",cancelReason:"Code du motif d'annulation",
  study:"UID de l'étude (référence uniquement)",outcome:"Résultat",series:"Nombre de séries",instances:"Nombre d'instances",performed:"Réalisé le",identity:"Identité du patient confirmée sur la modalité",
  launch:"Ouvrir le visualiseur PACS autorisé",pacsUnavailable:"PACS indisponible. Les métadonnées de l'étude ci-dessous sont conservées ; Medicuria ne détient ni n'affiche aucune image.",pacsNote:"Le visualiseur PACS externe est une surface d'intégration ; Medicuria ne revendique aucune interprétation d'image certifiée.",
  launchUsed:"Ce lien du visualiseur a déjà été émis et ne peut pas l'être de nouveau. Sélectionnez encore Ouvrir le visualiseur PACS autorisé pour obtenir un nouveau lien.",
  viewerReady:"Ouvrir l'étude dans le visualiseur PACS (nouvel onglet)",viewerShort:"Le lien est réservé à vous et à cette étude et expire en quelques minutes. Redemandez-le s'il a expiré.",
  results:"Mes résultats vérifiés en attente d'accusé de réception",amended:"Rectifié",openResult:"Ouvrir le compte rendu",acknowledge:"Confirmer la réception",readFirst:"Ouvrez le compte rendu avant de confirmer la réception. Un compte rendu rectifié exige un nouvel accusé.",
  findings:"Constatations",impression:"Conclusion",comparison:"Comparaison",critical:"Découverte critique (décision du clinicien)",criticalDef:"Identifiant de la définition de découverte critique (facultatif, gouverné)",saveDraft:"Enregistrer comme nouveau brouillon",submit:"Soumettre le compte rendu pour vérification",
  amend:"Rectificatif de la version vérifiée",amendReason:"Code du motif du rectificatif",reports:"Versions du compte rendu (rien n'est écrasé)",author:"Auteur",verifiedBy:"Vérifié par",
  verify:"Vérifier le compte rendu",returnReport:"Renvoyer à l'auteur",queue:"Comptes rendus en attente de vérification",sod:"Le vérificateur doit être une autre personne que l'auteur.",history:"Historique (registre chaîné)",bookings:"Réservations de rendez-vous",study2:"Référence d'étude",
  who:"Patient et séjour",pickBoth:"Choisissez le patient et le séjour.",pickModality:"Choisissez la modalité pour voir son protocole de dépistage.",question:"Code de la question",answer:"Réponse",addAnswer:"Ajouter une réponse",answersError:"Donnez à chaque réponse son propre code de question et une valeur.",check:"Vérifiez cette valeur.",codeHint:"Majuscules, chiffres et traits de soulignement, au moins 3.",
  day:"Date du rendez-vous",slot:"Rendez-vous d'imagerie",noSlot:"Aucun rendez-vous d'imagerie confirmé pour ce patient à cette date. Réservez-le d'abord dans le planning.",appointmentHint:"La liste des rendez-vous n'a pas pu être lue. Saisissez la référence donnée par le planning.",close:"Fermer",record:"Saisir l'acquisition",noneWaiting:"Aucune demande n'est prête pour cette étape.",
  yes:"Oui",no:"Non",staffRef:"Réf. agent",criticalShort:"Critique",returnReason:"Code du motif de renvoi",submitted:"Soumis",draftOpen:"Brouillon en cours",saveChanges:"Enregistrer les modifications du brouillon",saveFirst:"Enregistrez le brouillon avant de le soumettre.",recorded:"Définition enregistrée"}
} as const;
type Text={[K in keyof typeof dict["en"]]:string};
const title=(t:Text,s:Screen)=>({"M12-S01":t.s01,"M12-S02":t.s02,"M12-S03":t.s03,"M12-S04":t.s04,"M12-S05":t.s05,"M12-S06":t.s06,"M12-S07":t.s07})[s];
const initialForm=()=>({request:"",patient:"",encounter:"",procSystem:"LOCAL",procCode:"",procDisplay:"",modality:"",priority:"ROUTINE",indication:"",contrast:false,screenOutcome:"CLEARED",answers:[{q:"",a:""}],
  appointment:"",day:"",reasonCode:"",cancelReason:"",study:"",outcome:"COMPLETED",series:"1",instances:"1",performed:"",identity:false,findings:"",impression:"",comparison:"",critical:false,criticalDef:"",amends:"",amendReason:""});
type FormState=ReturnType<typeof initialForm>;
const reportKey=(f:Pick<FormState,"findings"|"impression"|"comparison"|"critical"|"criticalDef"|"amends"|"amendReason">)=>JSON.stringify([f.findings,f.impression,f.comparison,f.critical,f.criticalDef,f.amends,f.amendReason]);
const EMPTY_REPORT=reportKey(initialForm());
const blankReport={findings:"",impression:"",comparison:"",critical:false,criticalDef:"",amends:"",amendReason:""};
const screeningDone=(r:Row)=>r.screeningState==="CLEARED"||r.screeningState==="REVIEW_APPROVED";
export function ImagingWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t:Text=dict[lang];
 const [f,setF]=useState(initialForm);
 const [rows,setRows]=useState<Row[]|null>(null),[queue,setQueue]=useState<VerifyRow[]|null>(null),[review,setReview]=useState<Row[]|null>(null),[protocols,setProtocols]=useState<ConfigRow[]|null>(null);
 const [loadedDetail,setDetail]=useState<Detail|null>(null),[viewer,setViewer]=useState<ViewerAnswer|null>(null),[results,setResults]=useState<ResultRow[]|null>(null);
 const [pick,setPick]=useState<Row[]|null>(null),[pickFailure,setPickFailure]=useState<ReadFailure|null>(null),[definitions,setDefinitions]=useState<ConfigRow[]|null>(null),[definitionsFailure,setDefinitionsFailure]=useState<ReadFailure|null>(null);
 const [slots,setSlots]=useState<Slot[]|null>(null),[slotsFailure,setSlotsFailure]=useState<ReadFailure|null>(null);
 const [target,setTarget]=useState<{id:string;mode:"book"|"cancel"|"acquire"}|null>(null),[tried,setTried]=useState("");
 const [state,setState]=useState<"idle"|"ready"|"signin"|"forbidden"|"dark"|"cell"|"error">("idle");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[failure,setFailure]=useState<ReadFailure|null>(null);
 const pending=useRef(false),live=useRef(true),scopeEpoch=useRef(0),detailEpoch=useRef(0),reads=useRef<Record<string,number>>({}),selected=useRef(""),commands=useRef<Record<string,string>>({}),slotTicket=useRef(0);
 const baseline=useRef(EMPTY_REPORT),current=useRef(f);current.current=f;
 const dirty=useRef(false);dirty.current=reportKey(f)!==baseline.current;
 const locale=useRef(lang);locale.current=lang;
 const detail=loadedDetail?.requestId===f.request.trim().toLowerCase()?loadedDetail:null;
 const confirmDiscard=useCallback(async()=>{if(pending.current)return false;if(!dirty.current)return true;return confirmAccessible(locale.current==="fr"?"Abandonner le compte rendu non enregistré pour changer de demande ? Annulez pour continuer la saisie.":"Discard the unsaved report to change request? Cancel to keep editing.",locale.current,{confirmLabel:locale.current==="fr"?"Abandonner":"Discard",tone:"danger"});},[]);
 const resetReport=useCallback(()=>{dirty.current=false;baseline.current=EMPTY_REPORT;setF(previous=>({...previous,...blankReport}));},[]);
 const clearPrivate=useCallback(()=>{scopeEpoch.current++;detailEpoch.current++;slotTicket.current++;reads.current={};selected.current="";dirty.current=false;baseline.current=EMPTY_REPORT;commands.current={};setF(initialForm());setDetail(null);setViewer(null);setRows(null);setQueue(null);setReview(null);setResults(null);setProtocols(null);setPick(null);setDefinitions(null);setSlots(null);setTarget(null);setTried("");},[]);
 useEffect(()=>{live.current=true;return()=>{live.current=false;scopeEpoch.current++;detailEpoch.current++;};},[]);
 const previousScreen=useRef(screen);useEffect(()=>{if(previousScreen.current!==screen){previousScreen.current=screen;clearPrivate();setState("idle");setNotice("");setFailure(null);}},[screen,clearPrivate]);
 useEffect(()=>{
  if(screen!=="M12-S02")return;
  const encCtx=takeEncounterContext();
  let urlPatient="",urlEncounter="";
  if(typeof window!=="undefined"){
   const params=new URLSearchParams(window.location.search);
   const p=(params.get("patientId")??"").trim().toLowerCase();
   const e=(params.get("encounterId")??"").trim().toLowerCase();
   if(uuid.test(p))urlPatient=p;
   if(uuid.test(e))urlEncounter=e;
   if(params.has("patientId")||params.has("encounterId")){
    params.delete("patientId");params.delete("encounterId");
    const qs=params.toString();
    window.history.replaceState(window.history.state,"",window.location.pathname+(qs?"?"+qs:"")+window.location.hash);
   }
  }
  const initialPatient=encCtx?.patient||urlPatient||takePatientHandoff()||"";
  const initialEncounter=encCtx?.encounter||(urlEncounter&&(!encCtx?.patient||encCtx.patient===urlPatient)?urlEncounter:"");
  if(initialPatient)setF(previous=>({...previous,patient:initialPatient,encounter:initialEncounter}));
 },[screen]);
 useEffect(()=>{const unload=(event:BeforeUnloadEvent)=>{if(dirty.current||pending.current){event.preventDefault();event.returnValue="";}};const click=(event:MouseEvent)=>{if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;if(!dirty.current&&!pending.current)return;const anchor=(event.target as Element|null)?.closest?.("a[href]");if(!(anchor instanceof HTMLAnchorElement)||anchor.hasAttribute("download")||anchor.target&&anchor.target!=="_self")return;const next=new URL(anchor.href,location.href);if(next.origin===location.origin&&next.pathname===location.pathname&&next.search===location.search&&next.hash)return;event.preventDefault();event.stopImmediatePropagation();void confirmDiscard().then(ok=>{if(ok){dirty.current=false;location.assign(anchor.href);}});};window.addEventListener("beforeunload",unload);document.addEventListener("click",click,true);return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",click,true);};},[confirmDiscard]);
 const set=<K extends keyof FormState>(k:K)=>(v:FormState[K])=>{if(pending.current)return;if(k==="request")detailEpoch.current++;setF(previous=>({...previous,[k]:v}));};
 const fail=useCallback((error:string,status:number)=>{
  if([401,403,404].includes(status)||error==="module_not_authorized"||error==="cell_not_integrated")clearPrivate();
  setState(error==="module_not_authorized"?"dark":error==="cell_not_integrated"?"cell":status===401?"signin":status===403?"forbidden":"error");setFailure({status,code:error});setNotice(isOutage({status,code:error})?"":serverMessage(error,lang));
 },[clearPrivate,lang]);
 const readCurrent=useCallback(async<T,>(route:string)=>{const generation=scopeEpoch.current,ticket=(reads.current[route]??0)+1;reads.current[route]=ticket;const result=await imaging<T>("GET",route);return live.current&&generation===scopeEpoch.current&&reads.current[route]===ticket?result:null;},[]);
 const worklist=useCallback(async(name:string)=>{
  const r=await readCurrent<{items:Row[]}>("worklists/"+name);if(!r)return null;
  if(!r.ok){setRows(null);setReview(null);fail(r.error,r.status);return null;}
  setState("ready");setFailure(null);return r.data.items;
 },[fail,readCurrent]);
 const listName=screen==="M12-S03"?"schedule":screen==="M12-S04"?"acquisition":"requests";
 const loadList=useCallback(async()=>{const items=await worklist(listName);if(items)setRows(items);},[listName,worklist]);
 // Background refresh of the open list: notices and typed values stay; a failed read keeps the rows and Refresh reports it.
 const quietList=useCallback(async()=>{
  const r=await readCurrent<{items:Row[]}>("worklists/"+listName);
  if(r?.ok)setRows(r.data.items);
 },[listName,readCurrent]);
 useAutoRefresh(quietList,(screen==="M12-S01"||screen==="M12-S03"||screen==="M12-S04")&&state==="ready");
 // Choice lists of the viewer and report screens: a failed read is said beside the list and never discards the report being written.
 const loadPick=useCallback(async()=>{
  const r=await readCurrent<{items:Row[]}>("worklists/requests");if(!r)return;
  if(r.ok&&Array.isArray(r.data?.items)){setPick(r.data.items);setPickFailure(null);}else{setPick(null);setPickFailure(r.ok?{status:503,code:"invalid_response"}:{status:r.status,code:r.error});}
 },[readCurrent]);
 const loadDefinitions=useCallback(async()=>{
  const r=await readCurrent<{items:ConfigRow[]}>("config/critical-finding-definitions");if(!r)return;
  if(r.ok&&Array.isArray(r.data?.items)){setDefinitions(r.data.items.filter(x=>x.status==="ACTIVE"));setDefinitionsFailure(null);}else{setDefinitions(null);setDefinitionsFailure(r.ok?{status:503,code:"invalid_response"}:{status:r.status,code:r.error});}
 },[readCurrent]);
 const patientName=usePatientNames([...(rows??[]),...(pick??[]),...(review??[]),...(queue??[]),...(results??[]),...(detail?[detail]:[])].map(r=>r.patientId).concat(f.patient?[f.patient]:[]));
 const formAllergy=usePatientAllergyStatus(screen==="M12-S02"&&uuid.test(f.patient)?f.patient:null,lang);
 const loadReview=useCallback(async()=>{const items=await worklist("screening");if(items)setReview(items);},[worklist]);
 const loadQueue=useCallback(async()=>{
  const r=await readCurrent<{items:VerifyRow[]}>("worklists/verification");if(!r)return;
  if(!r.ok){setQueue(null);fail(r.error,r.status);return;}setQueue(r.data.items);setState("ready");setFailure(null);
 },[fail,readCurrent]);
 const loadResults=useCallback(async()=>{
  const r=await readCurrent<{items:ResultRow[]}>("worklists/results");if(!r)return;
  if(!r.ok){setResults(null);fail(r.error,r.status);return;}setResults(r.data.items);setState("ready");setFailure(null);
 },[fail,readCurrent]);
 const loadProtocols=useCallback(async()=>{
  const r=await readCurrent<{items:ConfigRow[]}>("config/screening-protocols");if(!r)return;
  if(!r.ok){setProtocols(null);fail(r.error,r.status);return;}setProtocols(r.data.items.filter(x=>x.status==="ACTIVE"));setState("ready");setFailure(null);
 },[fail,readCurrent]);
 // Pending work is shown when the screen opens.
 useEffect(()=>{
  if(screen==="M12-S01"){void loadList();void loadResults();}
  else if(screen==="M12-S02"){void loadProtocols();void loadReview();}
  else if(screen==="M12-S03"||screen==="M12-S04")void loadList();
  else if(screen==="M12-S07")void loadQueue();
  else{void loadPick();if(screen==="M12-S06")void loadDefinitions();}
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per screen; a language switch must not reload over typed values
 },[screen]);
 const open=useCallback(async(id:string,refresh=false)=>{
  if(pending.current&&!refresh)return;
  if(!uuid.test(id)){setNotice(t.invalid);return;}const requested=id.toLowerCase(),change=selected.current!==requested;
  if(change&&!refresh&&!(await confirmDiscard())){setF(previous=>({...previous,request:selected.current}));return;}
  if(change){resetReport();scopeEpoch.current++;}selected.current=requested;
  const generation=scopeEpoch.current,ticket=++detailEpoch.current;setF(previous=>({...previous,request:requested}));setDetail(null);setViewer(null);
  const r=await imaging<Detail>("GET","requests/"+requested);
  if(!live.current||ticket!==detailEpoch.current||generation!==scopeEpoch.current||selected.current!==requested)return;
  if(!r.ok){fail(r.error,r.status);return;}
  if(!r.data||r.data.requestId!==requested||!uuid.test(r.data.patientId)||!Array.isArray(r.data.reports)||!Array.isArray(r.data.bookings)||!Array.isArray(r.data.events)){clearPrivate();setState("error");setNotice(t.invalid);return;}
  // The saved draft is brought into the editor, but never over text that is not saved yet.
  if(screen==="M12-S06"&&(change||reportKey(current.current)===baseline.current)){
   const d=r.data.reports.find(x=>x.status==="DRAFT");
   const values=d?{findings:d.findings,impression:d.impression,comparison:d.comparison,critical:d.criticalFinding,criticalDef:d.criticalDefinitionId??"",amends:d.amendsVersionId??"",amendReason:d.amendmentReasonCode??""}:blankReport;
   baseline.current=reportKey(values);setF(previous=>({...previous,...values}));
  }
  setDetail(r.data);setState("ready");setFailure(null);if(!refresh)setNotice("");
 },[screen,fail,t.invalid,confirmDiscard,resetReport,clearPrivate]);
 /** The command id of an action is kept until the server gives a definite answer, so a retry after an outage cannot act twice. */
 const run=async(route:string,body:Record<string,unknown>,after?:()=>Promise<void>|void)=>{
  if(pending.current)return;pending.current=true;const generation=scopeEpoch.current;setBusy(true);setNotice("");
  const key=route+JSON.stringify(body),commandId=commands.current[key]??=crypto.randomUUID();
  try{
   const r=await imaging<Record<string,unknown>>("POST",route,{commandId,...body});
   if(r.ok||(r.status>0&&r.status<500))delete commands.current[key];
   if(!live.current||generation!==scopeEpoch.current)return;
   if(!r.ok){if([401,403,404].includes(r.status)||r.error==="module_not_authorized"||r.error==="cell_not_integrated")fail(r.error,r.status);else setNotice(t.denied+serverMessage(r.error,lang));return;}
   baseline.current=reportKey(current.current);setTried("");setNotice(t.ok);if(after)await after();
   if(detail&&generation===scopeEpoch.current&&selected.current===detail.requestId)await open(detail.requestId,true);
  }finally{pending.current=false;if(live.current)setBusy(false);}
 };
 const invalid=(form:string)=>{setTried(form);setNotice(t.invalid);};
 const answersObject=():Record<string,string>|null=>{
  const out:Record<string,string>={};
  for(const {q,a} of f.answers){const id=q.trim(),value=a.trim();if(!id&&!value)continue;if(!id||!value||id in out)return null;out[id]=value;}
  return out;
 };
 const resetTarget=()=>{slotTicket.current++;setTarget(null);setSlots(null);setSlotsFailure(null);setTried("");setF(previous=>({...previous,appointment:"",day:"",cancelReason:"",study:"",outcome:"COMPLETED",series:"1",instances:"1",performed:"",identity:false,reasonCode:""}));};
 const choose=(r:Row,mode:"book"|"cancel"|"acquire")=>{resetTarget();setNotice("");setTarget({id:r.requestId,mode});if(mode==="acquire")setF(previous=>({...previous,modality:r.modalityCode}));};
 const done=async()=>{resetTarget();await loadList();};
 const chosen=rows?.find(r=>r.requestId===target?.id)??null;
 const loadSlots=async(day:string,patient:string)=>{
  const mine=++slotTicket.current;setF(previous=>({...previous,day,appointment:""}));setSlots(null);setSlotsFailure(null);
  const from=new Date(day+"T00:00:00");if(!day||Number.isNaN(from.getTime()))return;
  const r=await api<{items:Slot[]}>("GET","appointments/day",{query:{from:from.toISOString(),to:new Date(from.getTime()+86400000).toISOString(),limit:100}});
  if(!live.current||mine!==slotTicket.current)return;
  if(r.ok&&Array.isArray(r.data?.items))setSlots(r.data.items.filter(x=>x.resourceType==="IMAGING"&&x.patientRef?.toLowerCase()===patient&&(x.status==="CONFIRMED"||x.status==="ARRIVED")));
  else setSlotsFailure(r.ok?{status:503,code:"invalid_response"}:{status:r.status,code:r.error});
 };
 const submitRequest=()=>{
  const answers=answersObject();
  if(!uuid.test(f.patient)||!uuid.test(f.encounter)||!f.procCode.trim()||!f.procDisplay.trim()||!/^[A-Z]{1,4}$/.test(f.modality)||!f.indication.trim()||!answers){invalid("request");return;}
  void run("requests",{patientId:f.patient.toLowerCase(),encounterId:f.encounter.toLowerCase(),procedureSystem:f.procSystem,procedureCode:f.procCode.trim(),procedureDisplay:f.procDisplay.trim(),modalityCode:f.modality,
   priority:f.priority,indication:f.indication.trim(),contrastRequired:f.contrast,screeningOutcome:f.screenOutcome,screeningAnswers:answers},async()=>{setF(initialForm());await loadReview();});
 };
 const decide=(r:Detail,decision:"APPROVED"|"DECLINED")=>{
  if(!reason.test(f.reasonCode)){invalid("review");return;}
  void run("requests/"+r.requestId+"/screening-review",{decision,reasonCode:f.reasonCode},async()=>{resetTarget();await loadReview();});
 };
 const book=(r:Row)=>{
  if(!uuid.test(f.appointment.trim())){invalid("book");return;}
  void run("requests/"+r.requestId+"/book",{appointmentRef:f.appointment.trim().toLowerCase(),expectedVersion:r.version},done);
 };
 const cancel=(r:Row)=>{
  if(!reason.test(f.cancelReason)){invalid("cancel");return;}
  void run("requests/"+r.requestId+"/cancel",{reasonCode:f.cancelReason,expectedVersion:r.version},done);
 };
 const acquire=(r:Row)=>{
  const series=Number(f.series),instances=Number(f.instances),at=new Date(f.performed);
  if(!/^[0-9]+(\.[0-9]+)*$/.test(f.study)||f.study.length>64||!Number.isInteger(series)||series<0||!Number.isInteger(instances)||instances<0||Number.isNaN(at.getTime())||!/^[A-Z]{1,4}$/.test(f.modality)||!f.identity){invalid("acquire");return;}
  void run("requests/"+r.requestId+"/acquire",{studyInstanceUid:f.study,outcome:f.outcome,modalityCode:f.modality,numberOfSeries:series,numberOfInstances:instances,performedAt:at.toISOString(),identityConfirmed:true,expectedVersion:r.version},done);
 };
 const launch=async()=>{
  if(!detail||pending.current)return;pending.current=true;const generation=scopeEpoch.current,requested=detail.requestId;setBusy(true);setNotice("");
  try{
   const r=await imaging<ViewerAnswer>("POST","requests/"+detail.requestId+"/viewer-launch",{commandId:crypto.randomUUID()});
   if(!live.current||generation!==scopeEpoch.current||selected.current!==requested)return;
   if(!r.ok){if([401,403,404].includes(r.status)||r.error==="module_not_authorized"||r.error==="cell_not_integrated")fail(r.error,r.status);else setNotice(r.error==="viewer_launch_already_used"?t.launchUsed:t.denied+serverMessage(r.error,lang));return;}
   setViewer(r.data);
  }finally{pending.current=false;if(live.current)setBusy(false);}
 };
 const reportBody=()=>({findings:f.findings,impression:f.impression,comparison:f.comparison,criticalFinding:f.critical,...(f.criticalDef.trim()?{criticalDefinitionId:f.criticalDef.trim().toLowerCase()}:{})});
 const reportValid=()=>{const d=f.criticalDef.trim();return d===""||(f.critical&&uuid.test(d));};
 const open1=detail?.reports.find(x=>x.status==="DRAFT");
 const unsaved=reportKey(f)!==baseline.current;
 const draft=()=>{
  if(!detail){setNotice(t.invalid);return;}
  if(!reportValid()||(!open1&&((f.amends&&!reason.test(f.amendReason))||(f.amends&&!uuid.test(f.amends))))){invalid("report");return;}
  if(open1)void run("reports/"+open1.versionId+"/edit",{...reportBody(),expectedRowVersion:open1.rowVersion});
  else void run("requests/"+detail.requestId+"/reports",{...reportBody(),...(f.amends?{amendsVersionId:f.amends.toLowerCase(),amendmentReasonCode:f.amendReason}:{})});
 };
 const submitDraft=()=>{if(!open1||unsaved){setNotice(t.saveFirst);return;}void run("reports/"+open1.versionId+"/submit",{expectedRowVersion:open1.rowVersion});};
 const closeReport=()=>{selected.current="";detailEpoch.current++;setDetail(null);setF(previous=>({...previous,request:"",reasonCode:""}));};
 const verify=(v:VerifyRow)=>void run("reports/"+v.versionId+"/verify",{expectedRowVersion:v.rowVersion},async()=>{closeReport();await loadQueue();});
 const acknowledge=(v:ResultRow)=>void run("reports/"+v.versionId+"/acknowledge",{},loadResults);
 const returnIt=(v:VerifyRow)=>{
  if(!reason.test(f.reasonCode)){invalid("return");return;}
  void run("reports/"+v.versionId+"/return",{reasonCode:f.reasonCode,expectedRowVersion:v.rowVersion},async()=>{closeReport();await loadQueue();});
 };
 const need=(form:string,ok:boolean)=>tried===form&&!ok?t.check:null;
 const submit=(fn:()=>void)=>(e:FormEvent)=>{e.preventDefault();fn();};
 const secondary=actions.secondary,primary=local.primaryAction;
 const refreshButton=(load:()=>unknown)=><button type="button" className={secondary} disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.refresh}</button>;
 const requestName=(r:Row)=>r.accessionNumber+" · "+patientName(r.patientId)+" · "+r.procedureDisplay;
 const requestTable=(actionsFor:(r:Row)=>ReactNode)=>!rows?<UnreadList failure={failure}/>:!rows.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
  <thead><tr><th>{t.accession}</th><th>{t.patient}</th><th>{t.procedure}</th><th>{t.modality}</th><th>{t.priority}</th><th>{t.screening}</th><th>{t.state}</th><th>{t.select}</th></tr></thead>
  <tbody>{rows.map(r=><tr key={r.requestId}><td>{r.accessionNumber}</td><td>{patientName(r.patientId)}</td><td>{r.procedureCode} · {r.procedureDisplay}</td><td>{r.modalityCode}</td><td>{stateLabel(r.priority,lang)}</td><td>{stateLabel(r.screeningState,lang)}</td>
   <td>{stateLabel(r.lifecycleState,lang)}{r.cancelledAt?" · "+stateLabel("CANCELLED",lang):""}</td><td><div className={styles.actions}>{actionsFor(r)}</div></td></tr>)}</tbody></table></div>;
 const staff=(id:string|null)=>id?t.staffRef+" "+id.slice(0,8):"—";
 const requestFacts=detail&&<dl><dt>{t.patient}</dt><dd>{patientName(detail.patientId)}</dd><dt>{t.procedure}</dt><dd>{detail.procedureCode} · {detail.procedureDisplay} · {detail.modalityCode}</dd>
  {detail.indication&&<><dt>{t.indication}</dt><dd>{detail.indication}</dd></>}
  {detail.contrastRequired!==undefined&&<><dt>{t.contrast}</dt><dd>{detail.contrastRequired?t.yes:t.no}</dd></>}
  {detail.acquisition&&<><dt>{t.study2}</dt><dd>{detail.acquisition.studyInstanceUid} ({detail.acquisition.numberOfSeries}/{detail.acquisition.numberOfInstances})</dd></>}</dl>;
 const reportText=(r:Report)=><article key={r.versionId}><h3>#{r.versionNo} · {stateLabel(r.status,lang)}{r.kind==="AMENDMENT"?" · "+t.amended:""}{r.criticalFinding?" · "+t.criticalShort:""}</h3>
  <dl><dt>{t.findings}</dt><dd>{r.findings||"—"}</dd><dt>{t.impression}</dt><dd>{r.impression||"—"}</dd><dt>{t.comparison}</dt><dd>{r.comparison||"—"}</dd>
   <dt>{t.author}</dt><dd>{staff(r.authorId)}</dd>{r.verifiedBy&&<><dt>{t.verifiedBy}</dt><dd>{staff(r.verifiedBy)}</dd></>}
   {r.amendmentReasonCode&&<><dt>{t.amendReason}</dt><dd>{r.amendmentReasonCode}</dd></>}{r.returnReasonCode&&<><dt>{t.returnReason}</dt><dd>{r.returnReasonCode}</dd></>}</dl></article>;
 const reportsList=detail&&<div className={styles.panel}><h2>{t.reports}</h2>{!detail.reports.length?<p role="status">{t.empty}</p>:detail.reports.map(reportText)}</div>;
 const historyTable=detail&&<div className={styles.panel}><h2>{t.history}</h2><ul>{detail.events.map(e=><li key={e.seq}>{e.seq}. {stateLabel(e.eventType,lang)} · {e.occurredAt?showTime(e.occurredAt):"—"} · {e.authorizationRef}</li>)}</ul></div>;
 const doctorActionsBar=detail?.patientId&&uuid.test(detail.patientId)?(()=>{
  const pid=detail.patientId.toLowerCase();
  const eid=detail.encounterId&&uuid.test(detail.encounterId)?detail.encounterId.toLowerCase():"";
  const hrefFor=(target:string)=>{const q=new URLSearchParams({patientId:pid});if(eid)q.set("encounterId",eid);return screenPath(target)+"?"+q.toString();};
  const handoff=(event:ReactMouseEvent)=>{if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;setPatientHandoff(pid);if(eid)setEncounterContext({patient:pid,encounter:eid});};
  const items:[string,string][]=[
   ["M05-S01",lang==="fr"?"Dossier patient":"Back to patient chart"],
   ["M08-S03",lang==="fr"?"Prescrire":"Prescribe"],
   ["M11-S02",lang==="fr"?"Demander un examen labo":"Order lab"],
   ["M12-S02",lang==="fr"?"Demander une imagerie de suivi":"Order follow-up imaging"],
   ["M05-S02",lang==="fr"?"Rédiger une note":"Write note"],
  ];
  return <div className={styles.panel}><h3>{lang==="fr"?"Actions cliniques de suivi":"Follow-up clinical actions"}</h3>
   <div className={styles.nav}>{items.map(([target,label])=><Link key={target} href={hrefFor(target)} onClick={handoff}>{label}<ArrowRight {...I}/></Link>)}</div>
  </div>;
 })():null;
 const requestChooser=()=>{const choices=pick?.filter(r=>!r.cancelledAt&&["ACQUIRED","REPORTED","VERIFIED"].includes(r.lifecycleState))??[];return <form className={styles.panel+" form-stack"} noValidate onSubmit={submit(()=>void open(f.request))}>
  <Field label={t.request} lang={lang}><select id="im-rq" value={f.request} onChange={e=>set("request")(e.target.value)}><option value="">{t.select}</option>
   {choices.map(r=><option key={r.requestId} value={r.requestId}>{requestName(r)} · {stateLabel(r.lifecycleState,lang)}</option>)}</select></Field>
  {!pick?<UnreadList failure={pickFailure}/>:!choices.length&&<p role="status">{t.noneWaiting}</p>}
  <FormActions primary={t.load} primaryClassName={primary} icon={<FolderOpen {...I}/>} disabled={busy||!f.request} secondary={refreshButton(loadPick)}/></form>;};
 const refuse=state==="dark"?t.notAuthorized:state==="cell"?t.notIntegrated:state==="signin"?t.signin:state==="forbidden"?t.forbidden:"";
 const modalities=[...new Set(protocols?.map(p=>p.configKey)??[])];
 const protocol=protocols?.find(p=>p.configKey===f.modality);
 const verifying=detail&&queue?.find(v=>v.requestId===detail.requestId);
 const underReview=detail&&review?.find(r=>r.requestId===detail.requestId);
 const shown=(v:unknown)=>typeof v==="string"?v:JSON.stringify(v);
 return <section className={styles.root} lang={lang} data-real-screen-id={screen}>
  <div className={styles.head}><div><h1>{title(t,screen)}</h1></div>
   <OutsideShell><label className={styles.lang} htmlFor="im-lang">{t.language}<select id="im-lang" value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <nav className={styles.nav} aria-label={lang==="fr"?"Écrans d'imagerie":"Imaging screens"}>{SCREENS.map(sc=><Link key={sc} href={screenPath(sc)} aria-current={sc===screen?"page":undefined}>{title(t,sc)}</Link>)}</nav>
  <p className={styles.warning} role="note">{t.warning}</p>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {refuse&&<div role="alert"><RefusalState kind={state==="dark"?"off":state==="cell"?"setup":state==="signin"?"signin":"role"}/></div>}
  {state==="error"&&failure&&isOutage(failure)&&<div role="alert"><RefusalState status={failure.status} code={failure.code}/></div>}

  <fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0,display:"contents"}}>
  {(screen==="M12-S01"||screen==="M12-S03"||screen==="M12-S04")&&<div className={styles.panel}>
   <div className={styles.actions}>{refreshButton(loadList)}</div>
   {screen==="M12-S01"&&requestTable(r=><button type="button" className={secondary} onClick={()=>void open(r.requestId)}><FolderOpen {...I}/>{t.s01a}</button>)}
   {screen==="M12-S03"&&requestTable(r=><><button type="button" className={secondary} disabled={busy||!!r.cancelledAt||!screeningDone(r)} onClick={()=>choose(r,"book")}><CalendarPlus {...I}/>{t.s03a}</button>
    <button type="button" className={secondary} disabled={busy||!!r.cancelledAt} onClick={()=>choose(r,"cancel")}><X {...I}/>{t.cancel}</button></>)}
   {screen==="M12-S04"&&requestTable(r=><button type="button" className={secondary} disabled={busy||!!r.cancelledAt} onClick={()=>choose(r,"acquire")}><CheckCheck {...I}/>{t.record}</button>)}
  </div>}

  {screen==="M12-S03"&&chosen&&target?.mode==="book"&&<form key={"book"+chosen.requestId} className={styles.panel+" form-stack"} noValidate onSubmit={submit(()=>book(chosen))}>
   <h2>{t.s03a}: {requestName(chosen)}</h2><RequiredNote lang={lang}/>
   <FormSection legend={t.bookings} columns={2}>
    <Field label={t.day} lang={lang}><input id="im-day" type="date" value={f.day} onChange={e=>void loadSlots(e.target.value,chosen.patientId.toLowerCase())}/></Field>
    <Field label={t.slot} lang={lang} required error={need("book",uuid.test(f.appointment.trim()))}><select id="im-slot" value={slots?.some(x=>x.appointmentId===f.appointment)?f.appointment:""} disabled={!slots?.length} onChange={e=>set("appointment")(e.target.value)}><option value="">{t.select}</option>
     {slots?.map(x=><option key={x.appointmentId} value={x.appointmentId}>{showTime(x.startsAt)} · {x.resourceCode} · {stateLabel(x.status,lang)}</option>)}</select></Field>
   </FormSection>
   {f.day&&!slots&&<UnreadList failure={slotsFailure} reading={!slotsFailure}/>}{slots&&!slots.length&&<p role="status">{t.noSlot}</p>}
   {slotsFailure&&<Field label={t.appointment} lang={lang} hint={t.appointmentHint}><input id="im-appt" value={f.appointment} autoComplete="off" spellCheck={false} onChange={e=>set("appointment")(e.target.value)}/></Field>}
   <FormActions primary={t.s03a} primaryClassName={primary} icon={<CalendarPlus {...I}/>} busy={busy} secondary={<button type="button" className={secondary} onClick={resetTarget}><X {...I}/>{t.close}</button>}/></form>}

  {screen==="M12-S03"&&chosen&&target?.mode==="cancel"&&<form className={styles.panel+" form-stack"} noValidate onSubmit={submit(()=>cancel(chosen))}>
   <h2>{t.cancel}: {requestName(chosen)}</h2><RequiredNote lang={lang}/>
   <Field label={t.cancelReason} lang={lang} required hint={t.codeHint} error={need("cancel",reason.test(f.cancelReason))}><input id="im-rsn" value={f.cancelReason} maxLength={64} autoComplete="off" spellCheck={false} onChange={e=>set("cancelReason")(e.target.value.toUpperCase())}/></Field>
   <FormActions primary={t.cancel} primaryClassName={primary} icon={<X {...I}/>} busy={busy} secondary={<button type="button" className={secondary} onClick={resetTarget}><Undo2 {...I}/>{t.close}</button>}/></form>}

  {screen==="M12-S04"&&chosen&&<form key={chosen.requestId} className={styles.panel+" form-stack"} noValidate onSubmit={submit(()=>acquire(chosen))}>
   <h2>{t.s04a}: {requestName(chosen)}</h2><RequiredNote lang={lang}/>
   <FormSection legend={t.study2} columns={2}>
    <Field label={t.study} lang={lang} required wide error={need("acquire",/^[0-9]+(\.[0-9]+)*$/.test(f.study)&&f.study.length<=64)}><input id="im-uid" value={f.study} maxLength={64} autoComplete="off" spellCheck={false} onChange={e=>set("study")(e.target.value.trim())}/></Field>
    <Field label={t.outcome} lang={lang} required><select id="im-out" value={f.outcome} onChange={e=>set("outcome")(e.target.value)}><option value="COMPLETED">{stateLabel("COMPLETED",lang)}</option><option value="PARTIAL">{stateLabel("PARTIAL",lang)}</option></select></Field>
    <Field label={t.modality} lang={lang} required error={need("acquire",/^[A-Z]{1,4}$/.test(f.modality))}><input id="im-mod" value={f.modality} maxLength={4} autoComplete="off" onChange={e=>set("modality")(e.target.value.toUpperCase())}/></Field>
    <Field label={t.series} lang={lang} required><input id="im-ser" type="number" min={0} max={10000} step={1} inputMode="numeric" value={f.series} onChange={e=>set("series")(e.target.value)}/></Field>
    <Field label={t.instances} lang={lang} required><input id="im-ins" type="number" min={0} max={1000000} step={1} inputMode="numeric" value={f.instances} onChange={e=>set("instances")(e.target.value)}/></Field>
    <FacilityDateTimeInput id="im-at" label={t.performed} lang={lang} required value={f.performed} onChange={set("performed")}/>
   </FormSection>
   <CheckField id="im-id" label={t.identity} lang={lang} required checked={f.identity} onChange={set("identity")} error={need("acquire",f.identity)}/>
   <FormActions primary={t.s04a} primaryClassName={primary} icon={<CheckCheck {...I}/>} busy={busy} secondary={<button type="button" className={secondary} onClick={resetTarget}><X {...I}/>{t.close}</button>}/></form>}

  {(screen==="M12-S03"||screen==="M12-S04")&&<ScannerWorklist key={screen} lang={lang}/>}
  {screen==="M12-S05"&&<><PacsPatientNumbers lang={lang}/><PacsConnection lang={lang}/></>}

  {screen==="M12-S01"&&<div className={styles.panel}><h2>{t.results}</h2><p>{t.readFirst}</p>
   <div className={styles.actions}>{refreshButton(loadResults)}</div>
   {!results?<UnreadList failure={failure}/>:!results.length?<p role="status">{t.empty}</p>:<ul>{results.map(v=><li key={v.versionId}>{v.criticalFinding?t.criticalShort+" · ":""}{v.accessionNumber} · {patientName(v.patientId)} · {v.procedureDisplay} · #{v.versionNo}{v.kind==="AMENDMENT"?" · "+t.amended+" ("+(v.amendmentReasonCode??"")+")":""} · {v.verifiedAt?showTime(v.verifiedAt):"—"}
    <div className={styles.actions}><button type="button" className={secondary} disabled={busy} onClick={()=>void open(v.requestId)}><FileText {...I}/>{t.openResult}</button>
    <button type="button" className={secondary} disabled={busy||!detail?.reports.some(x=>x.versionId===v.versionId&&x.status==="VERIFIED")} onClick={()=>acknowledge(v)}><CheckCheck {...I}/>{t.acknowledge}</button></div></li>)}</ul>}</div>}

  {screen==="M12-S01"&&detail&&<><div className={styles.panel}><h2>{detail.accessionNumber} · {detail.procedureDisplay}</h2><p>{stateLabel(detail.lifecycleState,lang)} · {t.screening}: {stateLabel(detail.screeningState,lang)}</p>{requestFacts}
   {detail.bookings.length>0&&<><h3>{t.bookings}</h3><ul>{detail.bookings.map(b=><li key={b.bookingId}>{stateLabel(b.status,lang)} · {b.resourceRef} · {b.startsAt?showTime(b.startsAt):"—"}</li>)}</ul></>}</div>{doctorActionsBar}{reportsList}{historyTable}</>}

  {screen==="M12-S02"&&<>
   <form className={styles.panel+" form-stack"} noValidate onSubmit={submit(submitRequest)}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.who}>
     <PatientPicker id="im-pat" lang={lang} value={f.patient} onChange={v=>setF(previous=>({...previous,patient:v,encounter:""}))}/>
     <EncounterPicker id="im-enc" lang={lang} patient={f.patient} value={f.encounter} onChange={set("encounter")}/>
     {tried==="request"&&!(uuid.test(f.patient)&&uuid.test(f.encounter))&&<FormError message={t.pickBoth}/>}
    </FormSection>
    {uuid.test(f.patient)&&<PatientBanner name={patientName(f.patient)} identifier={f.patient.slice(0,8)} demographics={f.contrast?t.contrast:undefined} location={title(t,"M12-S02")} allergy={formAllergy} lang={lang}/>}
    <FormSection legend={t.procedure} columns={2}>
     <Field label={t.modality} lang={lang} required error={need("request",!!f.modality)}><select id="im-mo" value={f.modality} onChange={e=>set("modality")(e.target.value)}><option value="">{t.select}</option>{modalities.map(m=><option key={m}>{m}</option>)}</select></Field>
     <Field label={t.priority} lang={lang} required><select id="im-pr" value={f.priority} onChange={e=>set("priority")(e.target.value)}>{["ROUTINE","URGENT","ASAP","STAT"].map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
     <OfferedImagingPicker lang={lang} value={f.procCode} onPick={(e,display)=>setF(previous=>({...previous,procSystem:"LOCAL",procCode:e.refCode,procDisplay:display.slice(0,200),modality:modalities.includes(e.modalityCode)?e.modalityCode:previous.modality}))}/>
     <Field label={t.procSystem} lang={lang} required><select id="im-ps" value={f.procSystem} onChange={e=>set("procSystem")(e.target.value)}>{["LOINC","SNOMED-CT","RADLEX","LOCAL"].map(x=><option key={x}>{x}</option>)}</select></Field>
     <Field label={t.procCode} lang={lang} required error={need("request",!!f.procCode.trim())}><input id="im-pc" value={f.procCode} maxLength={32} autoComplete="off" spellCheck={false} onChange={e=>set("procCode")(e.target.value)}/></Field>
     <Field label={t.procDisplay} lang={lang} required wide error={need("request",!!f.procDisplay.trim())}><input id="im-pd" value={f.procDisplay} maxLength={200} onChange={e=>set("procDisplay")(e.target.value)}/></Field>
     <Field label={t.indication} lang={lang} required wide error={need("request",!!f.indication.trim())}><textarea id="im-in" rows={3} maxLength={1000} value={f.indication} onChange={e=>set("indication")(e.target.value)}/></Field>
    </FormSection>
    <CheckField id="im-co" label={t.contrast} lang={lang} checked={f.contrast} onChange={set("contrast")}/>
    <FormSection legend={t.screening}>
     {!protocols?<UnreadList failure={failure}/>:!protocols.length?<p role="status">{t.noProtocol}</p>:!f.modality?<p>{t.pickModality}</p>:protocol&&<><p>{t.protocols}: {protocol.configKey} v{protocol.version}</p>
      <dl>{Object.entries(protocol.content??{}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{shown(v)}</dd></div>)}</dl></>}
     <p>{t.answers}</p>
     {f.answers.map((row,i)=><FormSection key={i} legend={t.answer+" "+(i+1)} columns={2}>
      <Field label={t.question} lang={lang}><input id={"im-q"+i} value={row.q} maxLength={200} autoComplete="off" onChange={e=>set("answers")(f.answers.map((x,j)=>j===i?{...x,q:e.target.value}:x))}/></Field>
      <Field label={t.answer} lang={lang}><input id={"im-a"+i} value={row.a} maxLength={1000} autoComplete="off" onChange={e=>set("answers")(f.answers.map((x,j)=>j===i?{...x,a:e.target.value}:x))}/></Field></FormSection>)}
     {tried==="request"&&!answersObject()&&<FormError message={t.answersError}/>}
     <div className={styles.actions}><button type="button" className={secondary} onClick={()=>set("answers")([...f.answers,{q:"",a:""}])}><Plus {...I}/>{t.addAnswer}</button></div>
     <Field label={t.screenOutcome} lang={lang} required><select id="im-so" value={f.screenOutcome} onChange={e=>set("screenOutcome")(e.target.value)}><option value="CLEARED">{t.cleared}</option><option value="REFERRED_TO_REVIEWER">{t.referred}</option></select></Field>
    </FormSection>
    <FormActions primary={t.s02a} primaryClassName={primary} icon={<Send {...I}/>} busy={busy} secondary={refreshButton(loadProtocols)}/></form>

   <div className={styles.panel}><h2>{t.reviewTitle}</h2><div className={styles.actions}>{refreshButton(loadReview)}</div>
    {!review?<UnreadList failure={failure}/>:!review.length?<p role="status">{t.empty}</p>:<ul>{review.map(r=><li key={r.requestId}>{requestName(r)} · {stateLabel(r.priority,lang)}
     <div className={styles.actions}><button type="button" className={secondary} onClick={()=>{set("reasonCode")("");void open(r.requestId);}}><FolderOpen {...I}/>{t.s01a}</button></div></li>)}</ul>}</div>
   {underReview&&detail&&<form className={styles.panel+" form-stack"} noValidate onSubmit={submit(()=>decide(detail,"APPROVED"))}>
    <h2>{detail.accessionNumber} · {detail.procedureDisplay}</h2>{requestFacts}
    <h3>{t.screening}</h3><dl>{Object.entries(detail.screeningAnswers??{}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{shown(v)}</dd></div>)}</dl>
    <Field label={t.reasonCode} lang={lang} required hint={t.codeHint} error={need("review",reason.test(f.reasonCode))}><input id="im-rc" value={f.reasonCode} maxLength={64} autoComplete="off" spellCheck={false} onChange={e=>set("reasonCode")(e.target.value.toUpperCase())}/></Field>
    <FormActions primary={t.approve} primaryClassName={primary} icon={<Check {...I}/>} busy={busy} secondary={<button type="button" className={secondary} onClick={()=>decide(detail,"DECLINED")}><X {...I}/>{t.decline}</button>}/></form>}</>}

  {(screen==="M12-S05"||screen==="M12-S06")&&requestChooser()}

  {screen==="M12-S05"&&detail&&<div className={styles.panel}><h2>{detail.accessionNumber} · {detail.procedureDisplay}</h2>{requestFacts}
   {!detail.acquisition&&<p role="status">{t.empty}</p>}
   <div className={styles.actions}><button className={primary} type="button" disabled={busy||!detail.acquisition} onClick={()=>void launch()}><ExternalLink {...I}/>{t.s05a}</button></div>
   {viewer&&<div role="status" aria-live="polite">{!viewer.pacs.available&&<p>{t.pacsUnavailable} ({serverMessage(viewer.pacs.reason,lang)})</p>}
    {viewer.pacs.available&&viewer.pacs.launchReference&&<p><a href={viewer.pacs.launchReference} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><ExternalLink {...I}/>{t.viewerReady}</a> {t.viewerShort}</p>}
    <dl>{Object.entries(viewer.study).map(([k,v])=><div key={k}><dt>{({accessionNumber:t.accession,studyInstanceUid:t.study,numberOfSeries:t.series,numberOfInstances:t.instances,outcome:t.outcome} as Record<string,string>)[k]??k}</dt><dd>{k==="outcome"?stateLabel(v,lang):String(v)}</dd></div>)}</dl></div>}
   <p>{t.pacsNote}</p></div>}

  {screen==="M12-S06"&&detail&&<><form className={styles.panel+" form-stack"} noValidate onSubmit={submit(submitDraft)}>
    <h2>{detail.accessionNumber} · {detail.procedureDisplay} · {stateLabel(detail.lifecycleState,lang)}</h2>{requestFacts}
    {open1&&<p>{t.draftOpen} #{open1.versionNo} · {t.author}: {staff(open1.authorId)}</p>}<RequiredNote lang={lang}/>
    <FormSection legend={t.s06}>
     <Field label={t.findings} lang={lang} required><textarea id="im-fi" rows={8} maxLength={20000} value={f.findings} onChange={e=>set("findings")(e.target.value)}/></Field>
     <Field label={t.impression} lang={lang} required><textarea id="im-im" rows={4} maxLength={4000} value={f.impression} onChange={e=>set("impression")(e.target.value)}/></Field>
     <Field label={t.comparison} lang={lang}><textarea id="im-cm" rows={3} maxLength={4000} value={f.comparison} onChange={e=>set("comparison")(e.target.value)}/></Field>
    </FormSection>
    <CheckField id="im-cr" label={t.critical} lang={lang} checked={f.critical} onChange={v=>{if(!pending.current)setF(previous=>({...previous,critical:v,criticalDef:v?previous.criticalDef:""}));}}/>
    <FormSection legend={t.criticalShort+" / "+t.amend} columns={2}>
     <Field label={t.criticalDef} lang={lang}><select id="im-cd" value={f.criticalDef} disabled={!f.critical} onChange={e=>set("criticalDef")(e.target.value)}><option value="">{t.none}</option>
      {f.criticalDef&&!definitions?.some(d=>d.configId===f.criticalDef)&&<option value={f.criticalDef}>{t.recorded}</option>}
      {definitions?.map(d=><option key={d.configId} value={d.configId}>{d.configKey} v{d.version}</option>)}</select></Field>
     <Field label={t.amend} lang={lang}><select id="im-am" value={f.amends} disabled={!!open1} onChange={e=>set("amends")(e.target.value)}><option value="">{t.none}</option>
      {detail.reports.filter(r=>r.status==="VERIFIED").map(r=><option key={r.versionId} value={r.versionId}>#{r.versionNo}</option>)}</select></Field>
     <Field label={t.amendReason} lang={lang} hint={t.codeHint} error={need("report",!f.amends||reason.test(f.amendReason))}><input id="im-ar" value={f.amendReason} maxLength={64} disabled={!!open1} autoComplete="off" spellCheck={false} onChange={e=>set("amendReason")(e.target.value.toUpperCase())}/></Field>
    </FormSection>
    {f.critical&&definitionsFailure&&<UnreadList failure={definitionsFailure}/>}
    {open1&&unsaved&&<p role="status">{t.saveFirst}</p>}
    <FormActions primary={t.s06a} primaryClassName={primary} icon={<Send {...I}/>} disabled={busy||!open1||unsaved} secondary={<button type="button" className={secondary} disabled={busy} onClick={draft}><Save {...I}/>{open1?t.saveChanges:t.saveDraft}</button>}/></form>{reportsList}</>}

  {screen==="M12-S07"&&<><div className={styles.panel}><h2>{t.queue}</h2><p>{t.sod}</p>
   <div className={styles.actions}>{refreshButton(loadQueue)}</div>
   {!queue?<UnreadList failure={failure}/>:!queue.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t.accession}</th><th>{t.patient}</th><th>#</th><th>{t.author}</th><th>{t.submitted}</th><th>{t.select}</th></tr></thead>
    <tbody>{queue.map(v=><tr key={v.versionId}><td>{v.accessionNumber}</td><td>{v.patientId?patientName(v.patientId):"—"}</td><td>{v.versionNo} {v.kind==="AMENDMENT"?"· "+t.amended:""}</td><td>{staff(v.authorId)}</td><td>{v.criticalFinding?t.criticalShort+" · ":""}{v.submittedAt?showTime(v.submittedAt):"—"}</td>
     <td><button type="button" className={secondary} disabled={busy} onClick={()=>{set("reasonCode")("");void open(v.requestId);}}><FolderOpen {...I}/>{t.openResult}</button></td></tr>)}</tbody></table></div>}</div>
   {detail&&verifying&&<><form className={styles.panel+" form-stack"} noValidate onSubmit={submit(()=>verify(verifying))}>
    <h2>{detail.accessionNumber} · {detail.procedureDisplay}</h2>{requestFacts}
    {detail.reports.filter(r=>r.versionId===verifying.versionId).map(reportText)}
    <Field label={t.returnReason} lang={lang} hint={t.codeHint} error={need("return",reason.test(f.reasonCode))}><input id="im-vr" value={f.reasonCode} maxLength={64} autoComplete="off" spellCheck={false} onChange={e=>set("reasonCode")(e.target.value.toUpperCase())}/></Field>
    <FormActions primary={t.s07a} primaryClassName={primary} icon={<ShieldCheck {...I}/>} busy={busy} disabled={!detail.reports.some(r=>r.versionId===verifying.versionId)} secondary={<><button type="button" className={secondary} disabled={busy} onClick={()=>returnIt(verifying)}><Undo2 {...I}/>{t.returnReport}</button><button type="button" className={secondary} onClick={()=>window.print()}>{lang==="fr"?"Imprimer le compte rendu":"Print report"}</button></>}/></form>{doctorActionsBar}</>}</>}
 </fieldset></section>;
}
