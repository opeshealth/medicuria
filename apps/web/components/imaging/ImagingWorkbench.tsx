"use client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {isOutage,UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useRef,useState} from "react";
import type {ReactNode} from "react";
import {imaging,uuid,reason} from "../../lib/imaging/client";
import {PacsConnection,PacsPatientNumbers,ScannerWorklist} from "./ImagingCommissioning";
import baseStyles from "../../app/workforce/referrals/referrals.module.css";
import local from "./imaging.module.css";
import {CalendarPlus,Check,CheckCheck,ExternalLink,FileText,FolderOpen,RefreshCw,Save,Send,ShieldCheck,Undo2,X} from "lucide-react";
const I={size:20,"aria-hidden":true};
const styles:Record<string,string>={...baseStyles,root:baseStyles.root+" "+local.root,primaryAction:local.primaryAction,panel:baseStyles.panel+" "+local.panel};
/** M12 imaging and radiology workflow screens S01-S07 on the canonical /workforce/clinical/M12-S0x routes (GATED BUILD, Issue #71).
 * Dark by default: the BFF answers 503 module_not_authorized until the module flag and authorization reference are configured, and 503 cell_not_integrated until a trusted cell exists.
 * No clinical content is shipped: screening questions, report templates and critical-finding definitions are governed configuration that is empty by default.
 * No image is displayed or interpreted here; the PACS viewer is an external, authorized integration surface. */
export type Screen="M12-S01"|"M12-S02"|"M12-S03"|"M12-S04"|"M12-S05"|"M12-S06"|"M12-S07";
type Locale="en"|"fr";
type Row={requestId:string;accessionNumber:string;patientId:string;procedureCode:string;procedureDisplay:string;modalityCode:string;priority:string;screeningState:string;lifecycleState:string;version:number;cancelledAt:string|null};
type Report={versionId:string;versionNo:number;kind:string;status:string;findings:string;impression:string;comparison:string;criticalFinding:boolean;authorId:string;rowVersion:number;verifiedBy:string|null;amendmentReasonCode:string|null};
type Detail=Row&{bookings:{bookingId:string;appointmentRef:string;resourceRef:string;startsAt:string;status:string}[];acquisition:{studyInstanceUid:string;outcome:string;numberOfSeries:number;numberOfInstances:number}|null;reports:Report[];events:{seq:number;eventType:string;occurredAt:string;authorizationRef:string}[]};
type VerifyRow={versionId:string;requestId:string;accessionNumber:string;versionNo:number;kind:string;authorId:string;submittedAt:string;criticalFinding:boolean;rowVersion:number};
type ResultRow={requestId:string;versionId:string;versionNo:number;kind:string;accessionNumber:string;procedureDisplay:string;criticalFinding:boolean;verifiedAt:string;amendmentReasonCode:string|null};
type ViewerAnswer={pacs:{available:boolean;reason:string;launchReference?:string};study:Record<string,unknown>};
type ConfigRow={configId:string;configKey:string;version:number;status:string};
const dict={
 en:{language:"Language",warning:"Governed build: this module is disabled until the independent safety review is signed off. Screening protocols, report templates and critical-finding definitions are configuration supplied by the clinical authority and are empty by default; with none active the system refuses to act. No image interpretation is performed here.",
  notAuthorized:"This module is not authorized for use. It is disabled until the independent review and a written authorization reference are recorded.",notIntegrated:"No trusted clinical cell is connected to this screen yet.",signin:"Hospital sign-in required.",forbidden:"Your role cannot perform this action.",
  denied:"Action refused: ",ok:"The server accepted the action.",invalid:"Check the entered values.",load:"Load",refresh:"Refresh list",empty:"Nothing to show.",none:"None",select:"Select",
  request:"Request ID",patient:"Patient ID",encounter:"Encounter ID",accession:"Accession",procedure:"Procedure",modality:"Modality code",priority:"Priority",screening:"Screening",state:"Status",version:"Version",
  s01:"Imaging requests",s01a:"Open imaging request",s02:"Imaging request and screening",s02a:"Submit imaging request",s03:"Imaging schedule",s03a:"Book examination",s04:"Acquisition worklist",s04a:"Confirm acquisition outcome",
  s05:"Study viewer launch",s05a:"Open authorized PACS viewer",s06:"Radiology report editor",s06a:"Submit report for verification",s07:"Radiology verification and amendment",s07a:"Verify report",
  procSystem:"Procedure code system",procCode:"Procedure code",procDisplay:"Procedure display",indication:"Clinical indication",contrast:"Contrast required",screenOutcome:"Screening outcome (clinician judgement)",cleared:"Cleared",referred:"Refer to a reviewer",
  answers:"Screening answers (JSON object keyed by the approved protocol question ids)",protocols:"Active screening protocols (governed configuration)",noProtocol:"No approved screening protocol is active: requests are refused until the clinical authority supplies one.",
  reviewTitle:"Screening awaiting review",approve:"Approve screening",decline:"Decline screening",reasonCode:"Reason code (e.g. CLEARED_BY_REVIEW)",
  appointment:"Appointment reference",book:"Book examination",cancel:"Cancel request",cancelReason:"Cancellation reason code",
  study:"Study Instance UID (reference only)",outcome:"Outcome",series:"Number of series",instances:"Number of instances",performed:"Performed at",identity:"Patient identity confirmed at the modality",
  launch:"Open authorized PACS viewer",pacsUnavailable:"PACS unavailable. The study metadata below is preserved; no image data is held or shown by Medicuria.",pacsNote:"The external PACS viewer is an integration surface; Medicuria makes no claim of certified image interpretation.",
  launchUsed:"This viewer link was already issued and cannot be issued again. Select Open authorized PACS viewer once more to get a new link.",
  viewerReady:"Open the study in the PACS viewer (new tab)",viewerShort:"The link is for you and this study only and expires within minutes. Request it again if it has expired.",
  results:"My verified results awaiting receipt",amended:"Amended",openResult:"Open report",acknowledge:"Confirm receipt",readFirst:"Open the report before confirming receipt. An amended report needs a new receipt.",
  findings:"Findings",impression:"Impression",comparison:"Comparison",critical:"Critical finding (clinician decision)",criticalDef:"Critical-finding definition ID (optional, governed)",saveDraft:"Save as new draft",submit:"Submit report for verification",
  amend:"Amendment of verified version",amendReason:"Amendment reason code",reports:"Report versions (nothing is overwritten)",author:"Author",verifiedBy:"Verified by",
  verify:"Verify report",returnReport:"Return to author",queue:"Reports awaiting verification",sod:"The verifier must be a different person from the author.",history:"History (hash-chained ledger)",bookings:"Appointment bookings",study2:"Study reference"},
 fr:{language:"Langue",warning:"Version sous contrôle : ce module est désactivé tant que la revue de sécurité indépendante n'est pas signée. Les protocoles de dépistage, modèles de compte rendu et définitions de découverte critique sont une configuration fournie par l'autorité clinique et sont vides par défaut ; sans configuration active, le système refuse d'agir. Aucune interprétation d'image n'est faite ici.",
  notAuthorized:"Ce module n'est pas autorisé. Il reste désactivé tant que la revue indépendante et une référence d'autorisation écrite ne sont pas enregistrées.",notIntegrated:"Aucune cellule clinique de confiance n'est encore connectée à cet écran.",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cette action.",
  denied:"Action refusée : ",ok:"Action acceptée par le serveur.",invalid:"Vérifiez les valeurs saisies.",load:"Charger",refresh:"Actualiser la liste",empty:"Rien à afficher.",none:"Aucun",select:"Sélectionner",
  request:"Identifiant de la demande",patient:"Identifiant du patient",encounter:"Identifiant du séjour",accession:"Numéro d'accession",procedure:"Examen",modality:"Code de modalité",priority:"Priorité",screening:"Dépistage",state:"État",version:"Version",
  s01:"Demandes d'imagerie",s01a:"Ouvrir la demande d'imagerie",s02:"Demande d'imagerie et dépistage",s02a:"Soumettre la demande d'imagerie",s03:"Planning d'imagerie",s03a:"Réserver l'examen",s04:"Liste de travail d'acquisition",s04a:"Confirmer le résultat d'acquisition",
  s05:"Lancement du visualiseur d'étude",s05a:"Ouvrir le visualiseur PACS autorisé",s06:"Éditeur de compte rendu de radiologie",s06a:"Soumettre le compte rendu pour vérification",s07:"Vérification et rectificatif de radiologie",s07a:"Vérifier le compte rendu",
  procSystem:"Système de codage de l'examen",procCode:"Code de l'examen",procDisplay:"Libellé de l'examen",indication:"Indication clinique",contrast:"Produit de contraste requis",screenOutcome:"Résultat du dépistage (jugement clinique)",cleared:"Validé",referred:"Référer à un relecteur",
  answers:"Réponses de dépistage (objet JSON indexé par les identifiants de questions du protocole approuvé)",protocols:"Protocoles de dépistage actifs (configuration gouvernée)",noProtocol:"Aucun protocole de dépistage approuvé n'est actif : les demandes sont refusées tant que l'autorité clinique n'en fournit pas.",
  reviewTitle:"Dépistages en attente de relecture",approve:"Approuver le dépistage",decline:"Refuser le dépistage",reasonCode:"Code du motif (ex. CLEARED_BY_REVIEW)",
  appointment:"Référence du rendez-vous",book:"Réserver l'examen",cancel:"Annuler la demande",cancelReason:"Code du motif d'annulation",
  study:"UID de l'étude (référence uniquement)",outcome:"Résultat",series:"Nombre de séries",instances:"Nombre d'instances",performed:"Réalisé le",identity:"Identité du patient confirmée sur la modalité",
  launch:"Ouvrir le visualiseur PACS autorisé",pacsUnavailable:"PACS indisponible. Les métadonnées de l'étude ci-dessous sont conservées ; Medicuria ne détient ni n'affiche aucune image.",pacsNote:"Le visualiseur PACS externe est une surface d'intégration ; Medicuria ne revendique aucune interprétation d'image certifiée.",
  launchUsed:"Ce lien du visualiseur a déjà été émis et ne peut pas l'être de nouveau. Sélectionnez encore Ouvrir le visualiseur PACS autorisé pour obtenir un nouveau lien.",
  viewerReady:"Ouvrir l'étude dans le visualiseur PACS (nouvel onglet)",viewerShort:"Le lien est réservé à vous et à cette étude et expire en quelques minutes. Redemandez-le s'il a expiré.",
  results:"Mes résultats vérifiés en attente d'accusé de réception",amended:"Rectifié",openResult:"Ouvrir le compte rendu",acknowledge:"Confirmer la réception",readFirst:"Ouvrez le compte rendu avant de confirmer la réception. Un compte rendu rectifié exige un nouvel accusé.",
  findings:"Constatations",impression:"Conclusion",comparison:"Comparaison",critical:"Découverte critique (décision du clinicien)",criticalDef:"Identifiant de la définition de découverte critique (facultatif, gouverné)",saveDraft:"Enregistrer comme nouveau brouillon",submit:"Soumettre le compte rendu pour vérification",
  amend:"Rectificatif de la version vérifiée",amendReason:"Code du motif du rectificatif",reports:"Versions du compte rendu (rien n'est écrasé)",author:"Auteur",verifiedBy:"Vérifié par",
  verify:"Vérifier le compte rendu",returnReport:"Renvoyer à l'auteur",queue:"Comptes rendus en attente de vérification",sod:"Le vérificateur doit être une autre personne que l'auteur.",history:"Historique (registre chaîné)",bookings:"Réservations de rendez-vous",study2:"Référence d'étude"}
} as const;
function Field({id,label,value,onChange,area}:{id:string;label:string;value:string;onChange:(v:string)=>void;area?:boolean}){
 return <label className={styles.field} htmlFor={id}>{label}{area?<textarea id={id} value={value} rows={4} spellCheck={false} onChange={e=>onChange(e.target.value)}/>
  :<input id={id} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/>}</label>;
}
const title=(t:typeof dict["en"]|typeof dict["fr"],s:Screen)=>({"M12-S01":t.s01,"M12-S02":t.s02,"M12-S03":t.s03,"M12-S04":t.s04,"M12-S05":t.s05,"M12-S06":t.s06,"M12-S07":t.s07})[s];
const label=(v:string)=>v.replaceAll("_"," ");
const initialForm=()=>({request:"",patient:"",encounter:"",procSystem:"LOCAL",procCode:"",procDisplay:"",modality:"",priority:"ROUTINE",indication:"",contrast:false,screenOutcome:"CLEARED",answers:"{}",
  appointment:"",reasonCode:"",study:"",outcome:"COMPLETED",series:"1",instances:"1",performed:"",identity:false,findings:"",impression:"",comparison:"",critical:false,criticalDef:"",amends:"",amendReason:""});
const EMPTY_REPORT=JSON.stringify(["","","",false,"","",""]);
export function ImagingWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const [f,setF]=useState(initialForm);
 const [rows,setRows]=useState<Row[]|null>(null),[queue,setQueue]=useState<VerifyRow[]|null>(null),[review,setReview]=useState<Row[]|null>(null),[protocols,setProtocols]=useState<ConfigRow[]|null>(null);
 const [loadedDetail,setDetail]=useState<Detail|null>(null),[viewer,setViewer]=useState<ViewerAnswer|null>(null),[results,setResults]=useState<ResultRow[]|null>(null);
 const [state,setState]=useState<"idle"|"ready"|"signin"|"forbidden"|"dark"|"cell"|"error">("idle");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[failure,setFailure]=useState<ReadFailure|null>(null);
 const pending=useRef(false),live=useRef(true),scopeEpoch=useRef(0),detailEpoch=useRef(0),reads=useRef<Record<string,number>>({}),selected=useRef("");
 const reportState=JSON.stringify([f.findings,f.impression,f.comparison,f.critical,f.criticalDef,f.amends,f.amendReason]);
 const dirty=useRef(false);dirty.current=reportState!==EMPTY_REPORT;
 const locale=useRef(lang);locale.current=lang;
 const detail=loadedDetail?.requestId===f.request.trim().toLowerCase()?loadedDetail:null;
 const confirmDiscard=useCallback(()=>!pending.current&&(!dirty.current||window.confirm(locale.current==="fr"?"Abandonner le compte rendu non enregistré pour changer de demande ? Annulez pour continuer la saisie.":"Discard the unsaved report to change request? Cancel to keep editing.")),[]);
 const resetReport=useCallback(()=>{dirty.current=false;setF(previous=>({...previous,findings:"",impression:"",comparison:"",critical:false,criticalDef:"",amends:"",amendReason:""}));},[]);
 const clearPrivate=useCallback(()=>{scopeEpoch.current++;detailEpoch.current++;reads.current={};selected.current="";dirty.current=false;setF(initialForm());setDetail(null);setViewer(null);setRows(null);setQueue(null);setReview(null);setResults(null);setProtocols(null);},[]);
 useEffect(()=>{live.current=true;return()=>{live.current=false;scopeEpoch.current++;detailEpoch.current++;};},[]);
 const previousScreen=useRef(screen);useEffect(()=>{if(previousScreen.current!==screen){previousScreen.current=screen;clearPrivate();setState("idle");setNotice("");setFailure(null);}},[screen,clearPrivate]);
 useEffect(()=>{const unload=(event:BeforeUnloadEvent)=>{if(dirty.current||pending.current){event.preventDefault();event.returnValue="";}};const click=(event:MouseEvent)=>{if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;const anchor=(event.target as Element|null)?.closest?.("a[href]");if(!(anchor instanceof HTMLAnchorElement)||anchor.hasAttribute("download")||anchor.target&&anchor.target!=="_self")return;const next=new URL(anchor.href,location.href);if(next.origin===location.origin&&next.pathname===location.pathname&&next.search===location.search&&next.hash)return;if(!confirmDiscard()){event.preventDefault();event.stopImmediatePropagation();}};window.addEventListener("beforeunload",unload);document.addEventListener("click",click,true);return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",click,true);};},[confirmDiscard]);
 const set=<K extends keyof typeof f>(k:K)=>(v:(typeof f)[K])=>{if(pending.current)return;if(k==="request")detailEpoch.current++;setF(previous=>({...previous,[k]:v}));};
 const fail=useCallback((error:string,status:number)=>{
  if([401,403,404].includes(status)||error==="module_not_authorized"||error==="cell_not_integrated")clearPrivate();
  setState(error==="module_not_authorized"?"dark":error==="cell_not_integrated"?"cell":status===401?"signin":status===403?"forbidden":"error");setFailure({status,code:error});setNotice(isOutage({status,code:error})?"":serverMessage(error,lang));
 },[clearPrivate]);
 const readCurrent=useCallback(async<T,>(route:string)=>{const generation=scopeEpoch.current,ticket=(reads.current[route]??0)+1;reads.current[route]=ticket;const result=await imaging<T>("GET",route);return live.current&&generation===scopeEpoch.current&&reads.current[route]===ticket?result:null;},[]);
 const worklist=useCallback(async(name:string)=>{
  const r=await readCurrent<{items:Row[]}>("worklists/"+name);if(!r)return null;
  if(!r.ok){setRows(null);setReview(null);fail(r.error,r.status);return null;}
  setState("ready");setFailure(null);setNotice("");return r.data.items;
 },[fail,readCurrent]);
 const loadList=useCallback(async()=>{
  const name=screen==="M12-S03"?"schedule":screen==="M12-S04"?"acquisition":"requests";
  const items=await worklist(name);if(items)setRows(items);
 },[screen,worklist]);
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
  if(!r.ok){fail(r.error,r.status);return;}setProtocols(r.data.items.filter(x=>x.status==="ACTIVE"));setState("ready");setFailure(null);
 },[fail,readCurrent]);
 const open=useCallback(async(id:string,refresh=false)=>{
  if(pending.current&&!refresh)return;
  if(!uuid.test(id)){setNotice(t.invalid);return;}const requested=id.toLowerCase(),change=selected.current!==requested;
  if(change&&!refresh&&!confirmDiscard()){setF(previous=>({...previous,request:selected.current}));return;}
  if(change){resetReport();scopeEpoch.current++;}selected.current=requested;
  const generation=scopeEpoch.current,ticket=++detailEpoch.current;setF(previous=>({...previous,request:requested}));setDetail(null);setViewer(null);
  const r=await imaging<Detail>("GET","requests/"+requested);
  if(!live.current||ticket!==detailEpoch.current||generation!==scopeEpoch.current||selected.current!==requested)return;
  if(!r.ok){fail(r.error,r.status);return;}
  if(!r.data||r.data.requestId!==requested||!uuid.test(r.data.patientId)||!Array.isArray(r.data.reports)||!Array.isArray(r.data.bookings)||!Array.isArray(r.data.events)){clearPrivate();setState("error");setNotice(t.invalid);return;}
  setDetail(r.data);setState("ready");setFailure(null);setNotice("");
 },[fail,t.invalid,confirmDiscard,resetReport,clearPrivate]);
 const run=async(route:string,body:Record<string,unknown>,after?:()=>Promise<void>)=>{
  if(pending.current)return;pending.current=true;const generation=scopeEpoch.current;setBusy(true);setNotice("");
  try{
   const r=await imaging<Record<string,unknown>>("POST",route,{commandId:crypto.randomUUID(),...body});
   if(!live.current||generation!==scopeEpoch.current)return;
   if(!r.ok){if([401,403,404].includes(r.status)||r.error==="module_not_authorized"||r.error==="cell_not_integrated")fail(r.error,r.status);else setNotice(t.denied+serverMessage(r.error,lang));return;}
   setNotice(t.ok);if(after)await after();
   if(detail&&generation===scopeEpoch.current&&selected.current===detail.requestId)await open(detail.requestId,true);
  }finally{pending.current=false;if(live.current)setBusy(false);}
 };
 const needDetail=(fn:(d:Detail)=>void)=>{if(!detail){setNotice(t.invalid);return;}fn(detail);};
 const answersObject=():Record<string,unknown>|null=>{try{const v=JSON.parse(f.answers);return v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;}catch{return null;}};
 const submitRequest=()=>{
  const answers=answersObject();
  if(!uuid.test(f.patient)||!uuid.test(f.encounter)||!f.procCode.trim()||!f.procDisplay.trim()||!/^[A-Z]{1,4}$/.test(f.modality)||!f.indication.trim()||!answers){setNotice(t.invalid);return;}
  void run("requests",{patientId:f.patient.toLowerCase(),encounterId:f.encounter.toLowerCase(),procedureSystem:f.procSystem,procedureCode:f.procCode.trim(),procedureDisplay:f.procDisplay.trim(),modalityCode:f.modality,
   priority:f.priority,indication:f.indication.trim(),contrastRequired:f.contrast,screeningOutcome:f.screenOutcome,screeningAnswers:answers},loadReview);
 };
 const decide=(r:Row,decision:"APPROVED"|"DECLINED")=>{
  if(!reason.test(f.reasonCode)){setNotice(t.invalid);return;}
  void run("requests/"+r.requestId+"/screening-review",{decision,reasonCode:f.reasonCode},loadReview);
 };
 const book=(r:Row)=>{
  if(!uuid.test(f.appointment)){setNotice(t.invalid);return;}
  void run("requests/"+r.requestId+"/book",{appointmentRef:f.appointment.toLowerCase(),expectedVersion:r.version},loadList);
 };
 const cancel=(r:Row)=>{
  if(!reason.test(f.reasonCode)){setNotice(t.invalid);return;}
  void run("requests/"+r.requestId+"/cancel",{reasonCode:f.reasonCode,expectedVersion:r.version},loadList);
 };
 const acquire=(r:Row)=>{
  const series=Number(f.series),instances=Number(f.instances),at=new Date(f.performed);
  if(!/^[0-9]+(\.[0-9]+)*$/.test(f.study)||f.study.length>64||!Number.isInteger(series)||!Number.isInteger(instances)||Number.isNaN(at.getTime())||!/^[A-Z]{1,4}$/.test(f.modality)||!f.identity){setNotice(t.invalid);return;}
  void run("requests/"+r.requestId+"/acquire",{studyInstanceUid:f.study,outcome:f.outcome,modalityCode:f.modality,numberOfSeries:series,numberOfInstances:instances,performedAt:at.toISOString(),identityConfirmed:true,expectedVersion:r.version},loadList);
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
 const draft=()=>needDetail(d=>{
  if(!reportValid()||(f.amends&&!reason.test(f.amendReason))||(f.amends&&!uuid.test(f.amends))){setNotice(t.invalid);return;}
  void run("requests/"+d.requestId+"/reports",{...reportBody(),...(f.amends?{amendsVersionId:f.amends.toLowerCase(),amendmentReasonCode:f.amendReason}:{})});
 });
 const open1=detail?.reports.find(x=>x.status==="DRAFT");
 const submitDraft=()=>{if(!open1){setNotice(t.invalid);return;}void run("reports/"+open1.versionId+"/submit",{expectedRowVersion:open1.rowVersion});};
 const verify=(v:VerifyRow)=>void run("reports/"+v.versionId+"/verify",{expectedRowVersion:v.rowVersion},loadQueue);
 const acknowledge=(v:ResultRow)=>void run("reports/"+v.versionId+"/acknowledge",{},loadResults);
 const returnIt=(v:VerifyRow)=>{
  if(!reason.test(f.reasonCode)){setNotice(t.invalid);return;}
  void run("reports/"+v.versionId+"/return",{reasonCode:f.reasonCode,expectedRowVersion:v.rowVersion},loadQueue);
 };
 const requestTable=(actions:(r:Row)=>ReactNode)=>!rows?<UnreadList failure={failure}/>:!rows.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
  <thead><tr><th>{t.accession}</th><th>{t.patient}</th><th>{t.procedure}</th><th>{t.modality}</th><th>{t.priority}</th><th>{t.screening}</th><th>{t.state}</th><th>{t.version}</th><th>{t.select}</th></tr></thead>
  <tbody>{rows.map(r=><tr key={r.requestId}><td>{r.accessionNumber}</td><td>{r.patientId.slice(0,8)}</td><td>{r.procedureCode} · {r.procedureDisplay}</td><td>{r.modalityCode}</td><td>{stateLabel(r.priority,lang)}</td><td>{stateLabel(r.screeningState,lang)}</td>
   <td>{stateLabel(r.lifecycleState,lang)}{r.cancelledAt?" · "+stateLabel("CANCELLED",lang):""}</td><td>{r.version}</td><td>{actions(r)}</td></tr>)}</tbody></table></div>;
 const reportsTable=detail&&<div className={styles.panel}><h2>{t.reports}</h2>{!detail.reports.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
  <thead><tr><th>#</th><th>{t.state}</th><th>{t.author}</th><th>{t.verifiedBy}</th><th>{t.findings}</th><th>{t.impression}</th></tr></thead>
  <tbody>{detail.reports.map(r=><tr key={r.versionId}><td>{r.versionNo} {r.kind==="AMENDMENT"?"(+)":""}</td><td>{stateLabel(r.status,lang)}{r.criticalFinding?" · !":""}</td><td>{r.authorId.slice(0,8)}</td><td>{r.verifiedBy?r.verifiedBy.slice(0,8):"-"}</td><td>{r.findings}</td><td>{r.impression}</td></tr>)}</tbody></table></div>}</div>;
 const historyTable=detail&&<div className={styles.panel}><h2>{t.history}</h2><ol>{detail.events.map(e=><li key={e.seq}>{e.seq}. {e.eventType} · {e.occurredAt?showTime(e.occurredAt):"—"} · {e.authorizationRef}</li>)}</ol></div>;
 const refuse=state==="dark"?t.notAuthorized:state==="cell"?t.notIntegrated:state==="signin"?t.signin:state==="forbidden"?t.forbidden:"";
 return <main className={styles.root} lang={lang} data-real-screen-id={screen}>
  <div className={styles.head}><div><h1>{title(t,screen)}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.warning}</p>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {refuse&&<div role="alert"><RefusalState kind={state==="dark"?"off":state==="cell"?"setup":state==="signin"?"signin":"role"}/></div>}
  {state==="error"&&failure&&isOutage(failure)&&<div role="alert"><RefusalState status={failure.status} code={failure.code}/></div>}

  <fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0,display:"contents"}}>
  {(screen==="M12-S01"||screen==="M12-S03"||screen==="M12-S04")&&<div className={styles.panel}>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void loadList()}><RefreshCw {...I}/>{t.refresh}</button></div>
   {screen==="M12-S01"&&requestTable(r=><button type="button" onClick={()=>void open(r.requestId)}><FolderOpen {...I}/>{t.s01a}</button>)}
   {screen==="M12-S03"&&<>
    <div className={styles.grid}><Field id="im-appt" label={t.appointment} value={f.appointment} onChange={set("appointment")}/><Field id="im-rsn" label={t.cancelReason} value={f.reasonCode} onChange={set("reasonCode")}/></div>
    {requestTable(r=><><button type="button" disabled={busy||!!r.cancelledAt||r.screeningState==="PENDING_REVIEW"||r.screeningState==="REVIEW_DECLINED"} onClick={()=>book(r)}><CalendarPlus {...I}/>{t.s03a}</button>{" "}
     <button type="button" disabled={busy||!!r.cancelledAt} onClick={()=>cancel(r)}><X {...I}/>{t.cancel}</button></>)}</>}
   {screen==="M12-S04"&&<>
    <div className={styles.grid}><Field id="im-uid" label={t.study} value={f.study} onChange={set("study")}/>
     <label className={styles.field} htmlFor="im-out">{t.outcome}<select id="im-out" value={f.outcome} onChange={e=>set("outcome")(e.target.value)}><option value="COMPLETED">{stateLabel("COMPLETED",lang)}</option><option value="PARTIAL">{stateLabel("PARTIAL",lang)}</option></select></label>
     <Field id="im-mod" label={t.modality} value={f.modality} onChange={set("modality")}/><Field id="im-ser" label={t.series} value={f.series} onChange={set("series")}/>
     <Field id="im-ins" label={t.instances} value={f.instances} onChange={set("instances")}/>
     <label className={styles.field} htmlFor="im-at">{t.performed}<input id="im-at" type="datetime-local" value={f.performed} onChange={e=>set("performed")(e.target.value)}/></label>
     <label className={styles.field} htmlFor="im-id">{t.identity}<input id="im-id" type="checkbox" checked={f.identity} onChange={e=>set("identity")(e.target.checked)}/></label></div>
    {requestTable(r=><button type="button" disabled={busy} onClick={()=>acquire(r)}><CheckCheck {...I}/>{t.s04a}</button>)}</>}
  </div>}

  {(screen==="M12-S03"||screen==="M12-S04")&&<ScannerWorklist key={screen} lang={lang}/>}
  {screen==="M12-S05"&&<><PacsPatientNumbers lang={lang}/><PacsConnection lang={lang}/></>}

  {screen==="M12-S01"&&<div className={styles.panel}><h2>{t.results}</h2><p>{t.readFirst}</p>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void loadResults()}><RefreshCw {...I}/>{t.refresh}</button></div>
   {!results?<UnreadList failure={failure}/>:!results.length?<p role="status">{t.empty}</p>:<ul>{results.map(v=><li key={v.versionId}>{v.criticalFinding?"! ":""}{v.accessionNumber} · {v.procedureDisplay} · #{v.versionNo}{v.kind==="AMENDMENT"?" · "+t.amended+" ("+(v.amendmentReasonCode??"")+")":""} · {v.verifiedAt?showTime(v.verifiedAt):"—"}{" "}
    <button type="button" disabled={busy} onClick={()=>void open(v.requestId)}><FileText {...I}/>{t.openResult}</button>{" "}
    <button type="button" disabled={busy||!detail?.reports.some(x=>x.versionId===v.versionId&&x.status==="VERIFIED")} onClick={()=>acknowledge(v)}><CheckCheck {...I}/>{t.acknowledge}</button></li>)}</ul>}</div>}

  {screen==="M12-S01"&&<div className={styles.panel}><div className={styles.grid}><Field id="im-req" label={t.request} value={f.request} onChange={set("request")}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void open(f.request)}><RefreshCw {...I}/>{t.load}</button></div></div>}
  {screen==="M12-S01"&&detail&&<><div className={styles.panel}><h2>{detail.accessionNumber} · {detail.procedureDisplay}</h2><p>{stateLabel(detail.lifecycleState,lang)} · {t.screening}: {stateLabel(detail.screeningState,lang)}</p>
   {detail.acquisition&&<p>{t.study2}: {detail.acquisition.studyInstanceUid} ({detail.acquisition.numberOfSeries}/{detail.acquisition.numberOfInstances})</p>}
   {detail.bookings.length>0&&<><h3>{t.bookings}</h3><ul>{detail.bookings.map(b=><li key={b.bookingId}>{stateLabel(b.status,lang)} · {b.resourceRef} · {b.startsAt?showTime(b.startsAt):"—"}</li>)}</ul></>}</div>{reportsTable}{historyTable}</>}

  {screen==="M12-S02"&&<>
   <div className={styles.panel}><h2>{t.protocols}</h2><div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void loadProtocols()}><RefreshCw {...I}/>{t.load}</button></div>
    {protocols&&(protocols.length?<ul>{protocols.map(p=><li key={p.configId}>{p.configKey} v{p.version}</li>)}</ul>:<p role="status">{t.noProtocol}</p>)}</div>
   <div className={styles.panel}><div className={styles.grid}>
    <Field id="im-pat" label={t.patient} value={f.patient} onChange={set("patient")}/><Field id="im-enc" label={t.encounter} value={f.encounter} onChange={set("encounter")}/>
    <label className={styles.field} htmlFor="im-ps">{t.procSystem}<select id="im-ps" value={f.procSystem} onChange={e=>set("procSystem")(e.target.value)}>{["LOINC","SNOMED-CT","RADLEX","LOCAL"].map(x=><option key={x}>{x}</option>)}</select></label>
    <Field id="im-pc" label={t.procCode} value={f.procCode} onChange={set("procCode")}/><Field id="im-pd" label={t.procDisplay} value={f.procDisplay} onChange={set("procDisplay")}/>
    <Field id="im-mo" label={t.modality} value={f.modality} onChange={set("modality")}/>
    <label className={styles.field} htmlFor="im-pr">{t.priority}<select id="im-pr" value={f.priority} onChange={e=>set("priority")(e.target.value)}>{["ROUTINE","URGENT","ASAP","STAT"].map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></label>
    <Field id="im-in" label={t.indication} value={f.indication} onChange={set("indication")} area/>
    <label className={styles.field} htmlFor="im-co">{t.contrast}<input id="im-co" type="checkbox" checked={f.contrast} onChange={e=>set("contrast")(e.target.checked)}/></label>
    <label className={styles.field} htmlFor="im-so">{t.screenOutcome}<select id="im-so" value={f.screenOutcome} onChange={e=>set("screenOutcome")(e.target.value)}><option value="CLEARED">{t.cleared}</option><option value="REFERRED_TO_REVIEWER">{t.referred}</option></select></label>
    <Field id="im-an" label={t.answers} value={f.answers} onChange={set("answers")} area/></div>
    <div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy} onClick={submitRequest}><Send {...I}/>{t.s02a}</button></div></div>
   <div className={styles.panel}><h2>{t.reviewTitle}</h2><div className={styles.grid}><Field id="im-rc" label={t.reasonCode} value={f.reasonCode} onChange={set("reasonCode")}/></div>
    <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void loadReview()}><RefreshCw {...I}/>{t.refresh}</button></div>
    {!review?<UnreadList failure={failure}/>:!review.length?<p role="status">{t.empty}</p>:<ul>{review.map(r=><li key={r.requestId}>{r.accessionNumber} · {r.procedureDisplay}{" "}
     <button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>decide(r,"APPROVED")}><Check {...I}/>{t.approve}</button>{" "}<button type="button" disabled={busy} onClick={()=>decide(r,"DECLINED")}><X {...I}/>{t.decline}</button></li>)}</ul>}</div></>}

  {(screen==="M12-S05"||screen==="M12-S06")&&<div className={styles.panel}><div className={styles.grid}><Field id="im-rq" label={t.request} value={f.request} onChange={set("request")}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void open(f.request)}><RefreshCw {...I}/>{t.load}</button></div></div>}

  {screen==="M12-S05"&&detail&&<div className={styles.panel}><h2>{detail.accessionNumber} · {detail.procedureDisplay}</h2>
   {detail.acquisition?<p>{t.study2}: {detail.acquisition.studyInstanceUid} · {detail.acquisition.numberOfSeries} / {detail.acquisition.numberOfInstances}</p>:<p role="status">{t.empty}</p>}
   <div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy||!detail.acquisition} onClick={()=>void launch()}><ExternalLink {...I}/>{t.s05a}</button></div>
   {viewer&&<div role="status" aria-live="polite">{!viewer.pacs.available&&<p>{t.pacsUnavailable} ({viewer.pacs.reason.replaceAll("_"," ")})</p>}
    {viewer.pacs.available&&viewer.pacs.launchReference&&<p><a href={viewer.pacs.launchReference} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><ExternalLink {...I}/>{t.viewerReady}</a> {t.viewerShort}</p>}
    <dl>{Object.entries(viewer.study).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl></div>}
   <p>{t.pacsNote}</p></div>}

  {screen==="M12-S06"&&detail&&<><div className={styles.panel}><h2>{detail.accessionNumber} · {detail.procedureDisplay} · {stateLabel(detail.lifecycleState,lang)}</h2><div className={styles.grid}>
    <Field id="im-fi" label={t.findings} value={f.findings} onChange={set("findings")} area/><Field id="im-im" label={t.impression} value={f.impression} onChange={set("impression")} area/>
    <Field id="im-cm" label={t.comparison} value={f.comparison} onChange={set("comparison")} area/>
    <label className={styles.field} htmlFor="im-cr">{t.critical}<input id="im-cr" type="checkbox" checked={f.critical} onChange={e=>set("critical")(e.target.checked)}/></label>
    <Field id="im-cd" label={t.criticalDef} value={f.criticalDef} onChange={set("criticalDef")}/>
    <label className={styles.field} htmlFor="im-am">{t.amend}<select id="im-am" value={f.amends} onChange={e=>set("amends")(e.target.value)}><option value="">{t.none}</option>
     {detail.reports.filter(r=>r.status==="VERIFIED").map(r=><option key={r.versionId} value={r.versionId}>#{r.versionNo}</option>)}</select></label>
    <Field id="im-ar" label={t.amendReason} value={f.amendReason} onChange={set("amendReason")}/></div>
    <div className={styles.actions}><button type="button" disabled={busy} onClick={draft}><Save {...I}/>{t.saveDraft}</button><button className={styles.primaryAction} type="button" disabled={busy||!open1} onClick={submitDraft}><Send {...I}/>{t.s06a}</button></div></div>{reportsTable}</>}

  {screen==="M12-S07"&&<div className={styles.panel}><h2>{t.queue}</h2><p>{t.sod}</p><div className={styles.grid}><Field id="im-vr" label={t.reasonCode} value={f.reasonCode} onChange={set("reasonCode")}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void loadQueue()}><RefreshCw {...I}/>{t.refresh}</button></div>
   {!queue?<UnreadList failure={failure}/>:!queue.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t.accession}</th><th>#</th><th>{t.author}</th><th>{t.state}</th><th>{t.select}</th></tr></thead>
    <tbody>{queue.map(v=><tr key={v.versionId}><td>{v.accessionNumber}</td><td>{v.versionNo} {v.kind==="AMENDMENT"?"(+)":""}</td><td>{v.authorId.slice(0,8)}</td><td>{v.criticalFinding?"! ":""}{v.submittedAt?showTime(v.submittedAt):"—"}</td>
     <td><button type="button" disabled={busy} onClick={()=>verify(v)}><ShieldCheck {...I}/>{t.s07a}</button>{" "}<button type="button" disabled={busy} onClick={()=>returnIt(v)}><Undo2 {...I}/>{t.returnReport}</button></td></tr>)}</tbody></table></div>}</div>}
 </fieldset></main>;
}
