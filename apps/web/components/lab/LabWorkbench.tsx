"use client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {CheckField,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,PatientBanner,RequiredNote,StateMessage,WorklistTable,useConfirmDialog,type Column} from "../dashboards/kit";
import {EncounterPicker,PatientPicker} from "../shared-pickers/pickers";
import actions from "../shared-pickers/actions.module.css";
import {isOutage,ListReadContext,UnreadList,useListReads} from "../app-shell/ListRead";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import Link from "next/link";
import {createContext,useCallback,useContext,useEffect,useRef,useState} from "react";
import type {MouseEvent as ReactMouseEvent,ReactNode} from "react";
import {bff,uuid,reason} from "../../lib/clinical-bff";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {sha256Hex} from "../../lib/ui/sha256";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import baseStyles from "../../app/workforce/referrals/referrals.module.css";
import workspace from "./lab-workspace.module.css";
import {ExpectedResultWorklist} from "./ExpectedResultWorklist";
import {LabSettings} from "./LabSettings";
import {printLabel} from "./specimen-label";
import {handoffLabTask,takeLabTask,clearLabTask,type LabContext} from "./lab-workflow";
import {takeEncounterContext,setEncounterContext} from "../encounters/encounter-context";
import {takePatientHandoff,setPatientHandoff} from "../encounters/patient-handoff";
import {ArrowLeft,ArrowRight,BellRing,Check,CheckCheck,FilePen,FileCheck2,MousePointerClick,PackageCheck,PackageX,Pencil,PhoneCall,Printer,RefreshCw,RotateCw,Send,ShieldCheck,TestTube,Undo2,X} from "lucide-react";
const I={size:20,"aria-hidden":true} as const;
const styles:Record<string,string>={...baseStyles,root:baseStyles.root+" "+workspace.root,panel:baseStyles.panel+" "+workspace.panel};
/**
 * M11 laboratory screens S01-S09 (GATED BUILD, Issue #71: DO NOT ENABLE until the independent sign-off). Every action goes through the /api/lab/proxy BFF, which
 * answers 503 module_not_authorized until the module is enabled and authorised and 503 cell_not_integrated until a trusted clinical cell exists; this component
 * then shows an unavailable state instead of a connected-looking screen. No clinical content is built in: tests, reasons, intervals and limits come only from the
 * server's governed configuration, and a result without a matching policy is displayed as NOT EVALUATED, never as normal.
 */
export type Screen="M11-S01"|"M11-S02"|"M11-S03"|"M11-S04"|"M11-S05"|"M11-S06"|"M11-S07"|"M11-S08"|"M11-S09";
type Locale="en"|"fr";
type Row=Record<string,unknown>;
const dict={
 en:{language:"Language",warning:"Results are shown as entered until your hospital configures reference ranges and critical limits.",
  names:{"M11-S01":"Laboratory orders","M11-S02":"Laboratory request","M11-S03":"Specimen collection","M11-S04":"Specimen receipt and rejection","M11-S05":"Laboratory bench worklist","M11-S06":"Result entry","M11-S07":"Result verification and release","M11-S08":"Critical result acknowledgement","M11-S09":"Laboratory report and amendment"} as Record<Screen,string>,
  order:"Laboratory order",patient:"Patient",encounter:"Encounter",load:"Load",status:"Status",priority:"Priority",tests:"Tests",panelRequired:"Required analytes",panelPending:"Awaiting verification",panelMissing:"Reviewed panel unavailable",testsHint:"Tests requested",activeTests:"Active test catalogue",none:"No test is set up yet, so ordering is not possible. One authorised person proposes tests under Laboratory settings (Laboratory orders page) and a different person activates them.",
  indication:"Indication (optional)",constraints:"Collection constraints (optional)",submit:"Submit laboratory request",openRequest:"Open laboratory request",accept:"Accept order",cancel:"Cancel order",cancelReason:"Reason code",
  specimen:"Specimen",accession:"Accession",type:"Type",identifiers:"Patient identifiers verified (at least two)",readback:"Label accession read back",container:"Container code",collectedAt:"Collection time",
  collect:"Confirm collection",labelNote:"Print the label first, stick it on the tube, then read the accession back from the label. Scanning the barcode is not relied on until the printer is validated on site.",printLabel:"Print label",recollectOf:"Recollection: the earlier specimen was rejected",rejectedBecause:"Reason",labelBlocked:"The browser blocked printing.",collectFirst:"Specimen must be collected before the receipt step.",condition:"Specimen condition acceptable",receive:"Record receipt",reject:"Reject specimen",rejectReason:"Rejection reason (governed set)",
  noReasons:"No rejection reasons configured: rejection is refused.",note:"Note (optional)",worklist:"Received specimens",openEntry:"Open result entry",test:"Test",analyte:"Analyte",kind:"Value kind",value:"Value",unit:"Unit",method:"Method (optional)",observed:"Observed at",enter:"Submit for verification",
  correct:"Correct selected entry",results:"Results",interp:"Interpretation",source:"Source",enteredBy:"Entered by",verifiedBy:"Verified by",verify:"Verify",returnIt:"Return for re-entry",returnNote:"Reason for return",release:"Verify and release report",m31:"Document id (optional)",m31v:"Document version",m31d:"Document content digest",
  ID_NAME:"Full name",ID_BIRTH_DATE:"Date of birth",ID_HOSPITAL_NUMBER:"Hospital number",ID_NATIONAL_ID:"National identity number",codeHint:"A short reason in words; it is recorded in capitals.",pickOrder:"Select an order",pickSpecimen:"Select a specimen",noOrders:"No laboratory order is waiting at this step.",collector:"The signed-in user is recorded as collector.",requester:"The signed-in clinician is recorded as the ordering clinician.",collected:"Collected",received:"Received",refInterval:"Reference interval",enteredAt:"Entered",verifiedAt:"Verified",finding:"Critical finding",ordering:"Ordering clinician",escalated:"Escalated",escalation:"Escalation",released:"Released",reportResults:"Results in report",lineage:"Signed document reference (optional)",
  
  delta:"Delta check",qc:"Quality control",notConfigured:"NOT CONFIGURED",notPerformed:"Not performed (reason code)",notEvaluated:"NOT EVALUATED (no governed policy matched)",critical:"Critical findings",recipient:"Recipient",due:"Due",attempts:"Attempts",method2:"Method code",outcome:"Outcome code",attempt:"Record attempt",
  readbackOk:"Read-back confirmed",ack:"Record clinical acknowledgement",sweep:"Record escalation of overdue",noTimeout:"Time alone never closes a critical result: an elapsed escalation timer only triggers escalation; only a recorded clinical acknowledgement closes it.",m37:"Delivery and escalation are carried out by the notifications service; publishing an event is not acceptance.",
  reports:"Report versions",amendResult:"Amend selected verified result",reasonCode:"Reason code",amendReport:"Create report amendment",original:"The original report is never changed; an amendment is a new version and affected recipients are re-notified.",select:"Select",empty:"Nothing to show.",
  invalid:"Check the entered values.",denied:"Action refused: ",ok:"The server accepted the action.",signin:"Hospital sign-in required.",forbidden:"Your role cannot access this.",dark:"This function is not yet enabled at your hospital.",noCell:"The laboratory service is not connected yet.",offline:"Offline: actions are unavailable."},
 fr:{language:"Langue",warning:"Les résultats sont affichés tels que saisis tant que votre établissement n’a pas configuré les intervalles de référence et les limites critiques.",
  names:{"M11-S01":"Demandes de laboratoire","M11-S02":"Demande de laboratoire","M11-S03":"Prélèvement d'échantillon","M11-S04":"Réception et rejet d'échantillon","M11-S05":"Liste de travail de paillasse","M11-S06":"Saisie des résultats","M11-S07":"Vérification et validation des résultats","M11-S08":"Accusé de réception des résultats critiques","M11-S09":"Rapport de laboratoire et rectification"} as Record<Screen,string>,
  order:"Demande de laboratoire",patient:"Patient",encounter:"Consultation",load:"Charger",status:"État",priority:"Priorité",tests:"Examens",panelRequired:"Analytes requis",panelPending:"En attente de vérification",panelMissing:"Panel approuvé indisponible",testsHint:"Examens demandés",activeTests:"Catalogue d'examens actif",none:"Aucun examen n'est encore configuré, la demande est donc impossible. Une personne autorisée propose les examens dans les paramètres du laboratoire (page des demandes) et une autre les active.",
  indication:"Indication (facultatif)",constraints:"Contraintes de prélèvement (facultatif)",submit:"Soumettre la demande de laboratoire",openRequest:"Ouvrir une demande de laboratoire",accept:"Accepter la demande",cancel:"Annuler la demande",cancelReason:"Code du motif",
  specimen:"Échantillon",accession:"Numéro d'accession",type:"Type",identifiers:"Identifiants patient vérifiés (au moins deux)",readback:"Numéro d'accession relu sur l'étiquette",container:"Code du contenant",collectedAt:"Heure du prélèvement",
  collect:"Confirmer le prélèvement",labelNote:"Imprimez d'abord l'étiquette, collez-la sur le tube, puis relisez le numéro d'accession sur l'étiquette. Le code-barres n'est pas utilisé tant que l'imprimante n'est pas validée sur site.",printLabel:"Imprimer l'étiquette",recollectOf:"Nouveau prélèvement : l'échantillon précédent a été rejeté",rejectedBecause:"Motif",labelBlocked:"Le navigateur a bloqué l'impression.",collectFirst:"L'échantillon doit être prélevé avant l'étape de réception.",condition:"État de l'échantillon acceptable",receive:"Enregistrer la réception",reject:"Rejeter l'échantillon",rejectReason:"Motif de rejet (ensemble gouverné)",
  noReasons:"Aucun motif de rejet configuré : le rejet est refusé.",note:"Note (facultatif)",worklist:"Échantillons reçus",openEntry:"Ouvrir la saisie des résultats",test:"Examen",analyte:"Analyte",kind:"Type de valeur",value:"Valeur",unit:"Unité",method:"Méthode (facultatif)",observed:"Observé le",enter:"Soumettre pour vérification",
  correct:"Corriger la saisie sélectionnée",results:"Résultats",interp:"Interprétation",source:"Source",enteredBy:"Saisi par",verifiedBy:"Vérifié par",verify:"Vérifier",returnIt:"Renvoyer pour nouvelle saisie",returnNote:"Motif du renvoi",release:"Vérifier et valider le rapport",m31:"Identifiant du document (facultatif)",m31v:"Version du document",m31d:"Empreinte du contenu du document",
  ID_NAME:"Nom complet",ID_BIRTH_DATE:"Date de naissance",ID_HOSPITAL_NUMBER:"Numéro d’hôpital",ID_NATIONAL_ID:"Numéro d’identité nationale",codeHint:"Un motif court en quelques mots ; il est enregistré en majuscules.",pickOrder:"Choisir une demande",pickSpecimen:"Choisir un échantillon",noOrders:"Aucune demande de laboratoire n’attend à cette étape.",collector:"L’utilisateur connecté est enregistré comme préleveur.",requester:"Le clinicien connecté est enregistré comme prescripteur.",collected:"Prélevé",received:"Reçu",refInterval:"Intervalle de référence",enteredAt:"Saisi",verifiedAt:"Vérifié",finding:"Résultat critique",ordering:"Prescripteur",escalated:"Escaladé",escalation:"Escalade",released:"Validé",reportResults:"Résultats du rapport",lineage:"Référence du document signé (facultatif)",
  
  delta:"Contrôle delta",qc:"Contrôle qualité",notConfigured:"NON CONFIGURÉ",notPerformed:"Non réalisé (motif codé)",notEvaluated:"NON ÉVALUÉ (aucune règle gouvernée applicable)",critical:"Résultats critiques",recipient:"Destinataire",due:"Échéance",attempts:"Tentatives",method2:"Code du moyen",outcome:"Code du résultat",attempt:"Enregistrer la tentative",
  readbackOk:"Relecture confirmée",ack:"Enregistrer l'accusé de réception clinique",sweep:"Escalader les retards",noTimeout:"Le temps seul ne clôt jamais un résultat critique : une minuterie écoulée ne fait que déclencher l'escalade ; seul un accusé de réception clinique enregistré le clôt.",m37:"L'acheminement et l'escalade relèvent du service de notifications ; publier un événement n'est pas une acceptation.",
  reports:"Versions du rapport",amendResult:"Rectifier le résultat vérifié sélectionné",reasonCode:"Code du motif",amendReport:"Créer une rectification du rapport",original:"Le rapport d'origine n'est jamais modifié ; une rectification est une nouvelle version et les destinataires concernés sont de nouveau notifiés.",select:"Sélectionner",empty:"Rien à afficher.",
  invalid:"Vérifiez les valeurs saisies.",denied:"Action refusée : ",ok:"Action acceptée par le serveur.",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",dark:"Cette fonction n’est pas encore activée dans votre établissement.",noCell:"Le service de laboratoire n’est pas encore connecté.",offline:"Hors ligne : actions indisponibles."}
} as const;
const PRIORITIES=["ROUTINE","URGENT","ASAP","STAT"] as const;
const s=(v:unknown)=>v==null?"":String(v);
// The bench worklist hands the specimen and order to result entry in memory, over a client-side navigation, read once, so no
// identifier is put in the URL, browser history or browser storage. A reload or a new tab starts result entry empty.
function TaskLink({screen,context,children}:{screen:Screen;context?:LabContext;children:ReactNode}){
 return <Link href={screenPath(screen)} onClick={event=>{if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;if(context)handoffLabTask(screen,context);else clearLabTask();}}>{children}<ArrowRight {...I}/></Link>;
}
function TaskReturn({order,t}:{order?:string;t:T}){return <div className={workspace.links}><TaskLink screen="M11-S01" context={order?{order}:undefined}><ArrowLeft {...I}/>{t.names["M11-S01"]}</TaskLink></div>;}
function DoctorActions({patientId,encounterId,lang}:{patientId:string;encounterId?:string;lang:Locale}){
 const pid=patientId.trim().toLowerCase();
 if(!uuid.test(pid))return null;
 const eid=encounterId&&uuid.test(encounterId.trim())?encounterId.trim().toLowerCase():"";
 const hrefFor=(target:string)=>{const q=new URLSearchParams({patientId:pid});if(eid)q.set("encounterId",eid);return screenPath(target)+"?"+q.toString();};
 const handoff=(event:ReactMouseEvent)=>{if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;setPatientHandoff(pid);if(eid)setEncounterContext({patient:pid,encounter:eid});};
 const items:[string,string][]=[
  ["M05-S01",lang==="fr"?"Dossier patient":"Back to patient chart"],
  ["M08-S03",lang==="fr"?"Prescrire":"Prescribe"],
  ["M11-S02",lang==="fr"?"Demander un suivi labo":"Order follow-up lab"],
  ["M12-S02",lang==="fr"?"Demander une imagerie":"Order imaging"],
  ["M05-S02",lang==="fr"?"Rédiger une note":"Write note"],
  ["M02-S02",lang==="fr"?"Planifier un suivi":"Schedule follow-up"],
 ];
 return <div className={styles.panel}><h3>{lang==="fr"?"Actions cliniques de suivi":"Follow-up clinical actions"}</h3>
  <div className={workspace.links}>{items.map(([target,label])=><Link key={target} href={hrefFor(target)} onClick={handoff}>{label}<ArrowRight {...I}/></Link>)}</div>
 </div>;
}
/** Now as a datetime-local value, so the time field shows the browser clock instead of a raw ISO string. */
const localNow=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
const LangContext=createContext<Locale>("en");
function Input({id,label,value,onChange,type,required,hint,maxLength}:{id:string;label:string;value:string;onChange:(v:string)=>void;type?:string;required?:boolean;hint?:string;maxLength?:number}){
 const lang=useContext(LangContext);
 return <Field label={label} lang={lang} required={required} hint={hint}><input id={id} type={type} value={value} maxLength={maxLength} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></Field>;
}
function Select({id,label,value,onChange,required,disabled,children}:{id:string;label:string;value:string;onChange:(v:string)=>void;required?:boolean;disabled?:boolean;children:ReactNode}){
 const lang=useContext(LangContext);
 return <Field label={label} lang={lang} required={required}><select id={id} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>{children}</select></Field>;
}
/** Staff type words; the record stores the same words as a code. */
const asCode=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+/,"");
const when=(v:unknown)=>v?showTime(String(v)):"—";
/** A lab interpretation flag stays the configured code (clinical wording review pending) and is shown as framed bold text, never by colour alone. */
function flag(code:string):ReactNode{const text=code.replaceAll("_"," ");return !code||code==="NORMAL"?text:<span className={workspace.flag}>{text}</span>;}
function Table({head,rows,pick,selected,idKey,empty,caption}:{head:string[];rows:ReactNode[][]|undefined;pick?:(i:number)=>void;selected?:number;idKey?:string;empty:string;caption?:string}){
 if(!rows)return <UnreadList/>;
 if(!rows.length)return <StateMessage kind="empty" message={empty}/>;
 const columns:Column<number>[]=[...(pick?[{key:"pick",label:idKey??"",render:(i:number)=><button type="button" aria-pressed={selected===i} onClick={()=>pick(i)}><MousePointerClick {...I}/>{idKey}</button>}]:[]),
  ...head.map((h,j)=>({key:j+":"+h,label:h,render:(i:number)=>rows[i][j]}))];
 return <WorklistTable caption={caption??head.join(", ")} columns={columns} rows={rows.map((_,i)=>i)} rowKey={i=>String(i)} clinical/>;
}
export function LabWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const activeScreen=useRef(screen);activeScreen.current=screen;
 const commandPending=useRef(false);
 const [notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[blocked,setBlocked]=useState<""|"signin"|"forbidden"|"dark"|"nocell">("");
 const {value:reads,track,reset}=useListReads();
 useEffect(()=>()=>{reset();},[screen,reset]);
 const explain=useCallback((status:number,error:string)=>{
  if(error==="module_not_authorized"){setBlocked("dark");return;}
  if(error==="cell_not_integrated"){setBlocked("nocell");return;}
  if(status===401){clearLabTask();setBlocked("signin");return;}
  if(status===403&&error==="permission_denied"){clearLabTask();setBlocked("forbidden");return;}
  setNotice(t.denied+serverMessage(error,lang));
 },[t.denied]);
 const get=useCallback(async<T,>(route:string):Promise<T|null>=>{
  const requestedScreen=activeScreen.current;
  const r=await track(route,bff<T>("lab","GET",route));
  if(activeScreen.current!==requestedScreen)return null;
  if(r.ok)return r.data;
  if(r.error==="cell_not_integrated"||!isOutage({status:r.status,code:r.error}))explain(r.status,r.error);
  return null;
 },[explain,track]);
 const post=async(route:string,body:Record<string,unknown>):Promise<boolean>=>{
  if(commandPending.current||blocked)return false;commandPending.current=true;setBusy(true);setNotice("");
  try{
   const r=await bff<Record<string,unknown>>("lab","POST",route,{body:{commandId:crypto.randomUUID(),...body}});
   if(!r.ok){explain(r.status,r.error);return false;}
   setNotice(t.ok);return true;
  }finally{commandPending.current=false;setBusy(false);}
 };
 useEffect(()=>{const block=(event:MouseEvent)=>{if(commandPending.current&&(event.target as Element)?.closest?.("a[href]")){event.preventDefault();event.stopPropagation();}};const unload=(event:BeforeUnloadEvent)=>{if(commandPending.current){event.preventDefault();event.returnValue="";}};document.addEventListener("click",block,true);window.addEventListener("beforeunload",unload);return()=>{document.removeEventListener("click",block,true);window.removeEventListener("beforeunload",unload);};},[]);
 const num=screen.slice(4);
 return <LangContext.Provider value={lang}><section className={styles.root} lang={lang} data-testid={"lab-"+screen} data-real-screen-id={screen}>
  <div className={styles.head}><h1>{t.names[screen]}</h1>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={workspace.intro}>{lang==="fr"?"Suivez la demande et son échantillon jusqu’au résultat vérifié. Vérifiez le contexte avant chaque action.":"Follow the request and its specimen through to a verified result. Confirm the context before each action."}</p>
  <p className={workspace.note} role="note">{t.warning}</p>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {blocked==="dark"&&<div role="alert"><StateMessage kind="unavailable" message={t.dark}/></div>}
  {blocked==="nocell"&&<div role="alert"><StateMessage kind="unavailable" message={t.noCell}/></div>}
  {blocked==="signin"&&<div role="alert"><StateMessage kind="login" message={t.signin}/></div>}
  {blocked==="forbidden"&&<div role="alert"><StateMessage kind="denied" message={t.forbidden}/></div>}
  {!blocked&&reads.failure&&isOutage(reads.failure)&&<div role="alert"><RefusalState status={reads.failure.status} code={reads.failure.code}/></div>}
  <ListReadContext.Provider value={reads}><fieldset disabled={busy} aria-busy={busy}>
  {!blocked&&num==="S01"&&<><Orders t={t} get={get} post={post} busy={busy} setNotice={setNotice}/><ExpectedResultWorklist lang={lang}/><LabSettings lang={lang} get={get} post={post} busy={busy}/></>}
  {!blocked&&num==="S02"&&<Request t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
  {!blocked&&num==="S03"&&<Collection t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
  {!blocked&&num==="S04"&&<Receipt t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
  {!blocked&&num==="S05"&&<Worklist t={t} get={get}/>}
  {!blocked&&num==="S06"&&<Entry t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
  {!blocked&&num==="S07"&&<Verification t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
  {!blocked&&num==="S08"&&<Critical t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
  {!blocked&&num==="S09"&&<ReportScreen t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
  </fieldset></ListReadContext.Provider>
  {blocked&&<button type="button" onClick={()=>{setBlocked("");setNotice("");}}><RotateCw {...I}/>{lang==="fr"?"Réessayer la connexion":"Retry connection"}</button>}
 </section></LangContext.Provider>;
}
type T=(typeof dict)["en"]|(typeof dict)["fr"];
const langOf=(t:unknown):"en"|"fr"=>t===(dict.fr as unknown)?"fr":"en";
type Props={t:T;get:<X,>(route:string)=>Promise<X|null>;post:(route:string,body:Record<string,unknown>)=>Promise<boolean>;busy:boolean;setNotice:(s:string)=>void};
const codes=(v:string)=>v.split(/\s+/).map(x=>x.trim()).filter(Boolean);

function Orders({t,get,post,busy,setNotice}:Props){
 const lang=langOf(t);
 const {ask,dialog}=useConfirmDialog(lang);
 const [names,setNames]=useState<Record<string,string>>({});
 useEffect(()=>{void get<{versions:Row[]}>("config/TEST").then(r=>{if(r&&Array.isArray(r.versions))setNames(Object.fromEntries(r.versions.filter(v=>v.status==="ACTIVE").map(v=>[s(v.testCode),s(v.display)||s(v.testCode)])));});},[get]);
 const label=(codes:unknown)=>((codes??[]) as string[]).map(c=>names[c]??c).join(", ")||"—";
 const [status,setStatus]=useState("");const [query,setQuery]=useState("");const [rows,setRows]=useState<Row[]>([]),[read,setRead]=useState(false);const [selId,setSelId]=useState("");const [detail,setDetail]=useState<Row|null>(null);const [cancel,setCancel]=useState("");
 const sequence=useRef(0),handedContext=useRef<LabContext|null>(null);
 useEffect(()=>{
  let initialFilter="";
  if(typeof window!=="undefined"){
   const params=new URLSearchParams(window.location.search);
   const p=(params.get("patientId")??"").trim().toLowerCase();
   if(uuid.test(p))initialFilter=p;
   if(params.has("patientId")){
    params.delete("patientId");
    const qs=params.toString();
    window.history.replaceState(window.history.state,"",window.location.pathname+(qs?"?"+qs:"")+window.location.hash);
   }
  }
  if(!initialFilter){const handoff=takePatientHandoff();if(handoff)initialFilter=handoff;}
  if(initialFilter)setQuery(initialFilter);
 },[]);
 const load=useCallback(async(initial?:string)=>{
  const request=++sequence.current;setRows([]);setRead(false);setSelId("");setDetail(null);
  const r=await get<{orders:Row[]}>(status?"orders/status/"+status:"orders");
  if(request!==sequence.current||!r||!Array.isArray(r.orders))return;
  setRows(r.orders);setRead(true);
  if(initial){const i=r.orders.findIndex(row=>s(row.orderId)===initial);if(i>=0){setSelId(initial);const d=await get<Row>("orders/"+initial);if(request===sequence.current&&d&&s(d.orderId)===initial){setDetail(d);handedContext.current=null;}}}
 },[get,status]);
 useEffect(()=>{handedContext.current=takeLabTask("M11-S01")??handedContext.current;void load(handedContext.current?.order);return()=>{sequence.current++;};},[load]);
 // Background refresh: rows are replaced in place and the open order stays selected; a failed read keeps the rows and shows the outage banner.
 const refreshRows=useCallback(async()=>{
  const request=sequence.current;
  const r=await get<{orders:Row[]}>(status?"orders/status/"+status:"orders");
  if(request!==sequence.current||!r||!Array.isArray(r.orders))return;
  setRows(r.orders);setRead(true);if(detail&&!r.orders.some(row=>s(row.orderId)===s(detail.orderId)))setSelId("");
 },[get,status,detail]);
 useAutoRefresh(refreshRows,!busy);
 const patientName=usePatientNames(rows.map(r=>s(r.patientId)));
 const detailAllergy=usePatientAllergyStatus(detail?s(detail.patientId):null,lang);
 const needle=query.trim().toLowerCase();
 const filteredRows=needle?rows.filter(r=>s(r.patientId).toLowerCase().includes(needle)||patientName(r.patientId).toLowerCase().includes(needle)||label(r.testCodes).toLowerCase().includes(needle)||s(r.orderId).toLowerCase().includes(needle)||stateLabel(r.priority,lang).toLowerCase().includes(needle)||stateLabel(r.status,lang).toLowerCase().includes(needle)):rows;
 const open=async(i:number)=>{const id=s(filteredRows[i]?.orderId);if(!uuid.test(id)||busy)return;const request=++sequence.current;setSelId(id);setDetail(null);setCancel("");const d=await get<Row>("orders/"+id);if(request===sequence.current&&d&&s(d.orderId)===id)setDetail(d);};
 const id=detail?s(detail.orderId):"";
 const selectedIndex=selId?filteredRows.findIndex(r=>s(r.orderId)===selId):-1;
 return <>
  <div className={styles.panel}><div className={styles.grid}>
   <label className={styles.field} htmlFor="lo-status">{t.status}<select id="lo-status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">—</option>{["REQUESTED","ACCEPTED","COLLECTED","RECEIVED","PROCESSED","VERIFIED","RECOLLECT_REQUIRED","CANCELLED"].map(x=><option key={x} value={x}>{stateLabel(x,langOf(t))}</option>)}</select></label>
   <label className={styles.field} htmlFor="lo-filter">{lang==="fr"?"Filtrer (patient, examen, état)":"Filter (patient, test, status)"}<input id="lo-filter" type="search" value={query} autoComplete="off" spellCheck={false} placeholder={lang==="fr"?"Nom du patient, examen ou identifiant...":"Patient name, test, or ID..."} onChange={e=>setQuery(e.target.value)}/></label></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.load}</button><TaskLink screen="M11-S02">{t.openRequest}</TaskLink></div></div>
  <Table head={[t.patient,t.tests,t.priority,t.status]} idKey={t.select} selected={selectedIndex} pick={i=>void open(i)} empty={t.empty} rows={!read?undefined:filteredRows.map(r=>[patientName(r.patientId),label(r.testCodes),stateLabel(r.priority,langOf(t)),stateLabel(r.status,langOf(t))])}/>
  {detail&&<div className={styles.panel}><h2>{t.names["M11-S02"]}</h2>
   <PatientBanner name={patientName(detail.patientId)} identifier={s(detail.patientId).slice(0,8)} demographics={`${label(detail.tests)} · ${stateLabel(detail.priority,lang)}`} location={stateLabel(detail.status,lang)} allergy={detailAllergy} lang={lang}/>
   <p>{t.patient}: {patientName(detail.patientId)} · {t.priority}: {stateLabel(detail.priority,langOf(t))} · {t.status}: {stateLabel(detail.status,langOf(t))}</p><p>{t.tests}: {label(detail.tests)}</p>{s(detail.indication)&&<p>{t.indication}: {s(detail.indication)}</p>}{s(detail.collectionConstraints)&&<p>{t.constraints}: {s(detail.collectionConstraints)}</p>}
   <Table head={[t.accession,t.type,t.status]} empty={t.empty} rows={((detail.specimens??[]) as Row[]).map(x=>[s(x.accessionNo),s(x.specimenTypeCode),stateLabel(x.status,langOf(t))])}/>
   <div className={workspace.links}>
    {["ACCEPTED","RECOLLECT_REQUIRED"].includes(s(detail.status))&&<TaskLink screen="M11-S03" context={{order:id}}>{t.names["M11-S03"]}</TaskLink>}
    {detail.status==="COLLECTED"&&<TaskLink screen="M11-S04" context={{order:id}}>{t.names["M11-S04"]}</TaskLink>}
    {["RECEIVED","PROCESSED"].includes(s(detail.status))&&<TaskLink screen="M11-S05" context={{order:id}}>{t.names["M11-S05"]}</TaskLink>}
    {["PROCESSED","VERIFIED"].includes(s(detail.status))&&<TaskLink screen="M11-S07" context={{order:id}}>{t.names["M11-S07"]}</TaskLink>}
    {detail.status==="VERIFIED"&&<TaskLink screen="M11-S09" context={{order:id}}>{t.names["M11-S09"]}</TaskLink>}
   </div>
   <div className={styles.actions}><button className={workspace.primaryAction} type="button" disabled={busy||detail.status!=="REQUESTED"} onClick={()=>void post("orders/"+id+"/accept",{}).then(ok=>{if(ok)void load(id);})}><Check {...I}/>{t.accept}</button></div>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!reason.test(cancel)){setNotice(t.invalid);return;}void ask({title:t.cancel,message:`${patientName(detail.patientId)} · ${label(detail.tests)} (${cancel})`,confirmLabel:t.cancel,tone:"danger"}).then(ok=>{if(ok)void post("orders/"+id+"/cancel",{reasonCode:cancel}).then(saved=>{if(saved)void load(id);});});}}>
    <Input id="lo-cr" label={t.cancelReason} hint={t.codeHint} value={cancel} maxLength={64} onChange={v=>setCancel(asCode(v))}/>
    <FormActions primary={t.cancel} primaryClassName={actions.secondary} icon={<X {...I}/>} disabled={busy||!reason.test(cancel)}/></form></div>}
  {dialog}
 </>;
}
function Request({t,get,post,busy}:Props){
 const lang=langOf(t);
 const blank={patient:"",encounter:"",priority:"ROUTINE",tests:[] as string[],indication:"",constraints:""};
 const [f,setF]=useState(blank),[error,setError]=useState(""),[testQuery,setTestQuery]=useState("");
 const [catalog,setCatalog]=useState<Row[]|null>(null);
 useEffect(()=>{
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
  if(initialPatient)setF(x=>({...x,patient:initialPatient,encounter:initialEncounter}));
 },[]);
 useEffect(()=>{void get<{versions:Row[]}>("config/TEST").then(r=>setCatalog(r?r.versions.filter(v=>v.status==="ACTIVE"&&Array.isArray(v.requiredAnalytes)&&v.requiredAnalytes.length>0):null));},[get]);
 const patientName=usePatientNames(f.patient?[f.patient]:[]);
 const allergyStatus=usePatientAllergyStatus(f.patient||null,lang);
 const needle=testQuery.trim().toLowerCase();
 const filteredCatalog=catalog&&needle?catalog.filter(c=>s(c.display).toLowerCase().includes(needle)||s(c.testCode).toLowerCase().includes(needle)||s(c.specimenTypeCode).toLowerCase().includes(needle)||(Array.isArray(c.requiredAnalytes)&&(c.requiredAnalytes as string[]).join(" ").toLowerCase().includes(needle))):catalog;
 const submit=async()=>{
  if(!uuid.test(f.patient)||!uuid.test(f.encounter)||!f.tests.length){setError(t.invalid);return;}
  setError("");
  if(await post("orders",{patientId:f.patient.toLowerCase(),encounterId:f.encounter.toLowerCase(),priority:f.priority,tests:f.tests,...(f.indication.trim()?{indication:f.indication.trim()}:{}),...(f.constraints.trim()?{collectionConstraints:f.constraints.trim()}:{})})){setF(blank);setTestQuery("");}
 };
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
  <RequiredNote lang={lang}/>
  <FormSection legend={t.patient} columns={2} note={t.requester}>
   <PatientPicker id="lr-pat" lang={lang} value={f.patient} onChange={patient=>setF(x=>({...x,patient,encounter:""}))}/>
   <EncounterPicker id="lr-enc" lang={lang} patient={f.patient} value={f.encounter} onChange={encounter=>setF(x=>({...x,encounter}))}/>
  </FormSection>
  {uuid.test(f.patient)&&<PatientBanner name={patientName(f.patient)} identifier={f.patient.slice(0,8)} location={t.names["M11-S02"]} allergy={allergyStatus} lang={lang}/>}
  <FormSection legend={t.testsHint+" *"} columns={2}>
   {catalog&&catalog.length>0&&<Field label={lang==="fr"?"Filtrer les examens (nom, code, échantillon)":"Filter tests (name, code, specimen)"} lang={lang} wide><input id="lr-search" type="search" value={testQuery} autoComplete="off" spellCheck={false} placeholder={lang==="fr"?"Rechercher un examen...":"Search tests by name, code, or specimen..."} onChange={e=>setTestQuery(e.target.value)}/></Field>}
   {!filteredCatalog?<UnreadList/>:catalog?.length===0?<StateMessage kind="empty" message={t.none}/>:filteredCatalog.length===0?<StateMessage kind="empty" message={t.empty}/>:filteredCatalog.map(c=>{const code=s(c.testCode);return <CheckField key={s(c.configId)} lang={lang} label={(s(c.display)||code)+(s(c.specimenTypeCode)?" · "+t.type+": "+s(c.specimenTypeCode):"")+" · "+t.panelRequired+": "+(c.requiredAnalytes as string[]).join(", ")} checked={f.tests.includes(code)} onChange={on=>setF(x=>({...x,tests:on?[...x.tests,code]:x.tests.filter(y=>y!==code)}))}/>;})}
  </FormSection>
  <FormSection legend={t.names["M11-S02"]} columns={2}>
   <Select id="lr-pri" label={t.priority} required value={f.priority} onChange={priority=>setF(x=>({...x,priority}))}>{PRIORITIES.map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</Select>
   <Input id="lr-ind" label={t.indication} maxLength={300} value={f.indication} onChange={indication=>setF(x=>({...x,indication}))}/>
   <Input id="lr-con" label={t.constraints} maxLength={300} value={f.constraints} onChange={constraints=>setF(x=>({...x,constraints}))}/>
  </FormSection>
  <FormError message={error}/>
  <FormActions primary={t.submit} primaryClassName={workspace.primaryAction} icon={<Send {...I}/>} busy={busy} disabled={!catalog?.length}/>
 </form>;
}
/** The orders waiting at this step, read on open and kept fresh: staff pick one instead of typing an identifier. */
/** Test names for order lists: the active catalogue display, the code only when the catalogue could not be read. */
function useTestNames(get:Props["get"]){
 const [names,setNames]=useState<Record<string,string>>({});
 useEffect(()=>{void get<{versions:Row[]}>("config/TEST").then(r=>{if(r&&Array.isArray(r.versions))setNames(Object.fromEntries(r.versions.filter(v=>v.status==="ACTIVE").map(v=>[s(v.testCode),s(v.display)||s(v.testCode)])));});},[get]);
 return (codes:unknown)=>((codes??[]) as string[]).map(c=>names[c]??c).join(", ")||"—";
}
function OrderPicker({id,t,get,statuses,value,onChange}:{id:string;t:T;get:Props["get"];statuses:string;value:string;onChange:(order:string)=>void}){
 const testNames=useTestNames(get);
 const [rows,setRows]=useState<Row[]|null>(null);
 const read=useCallback(async()=>{
  const pages=await Promise.all(statuses.split(",").map(status=>get<{orders:Row[]}>("orders/status/"+status)));
  if(pages.some(page=>!page||!Array.isArray(page.orders)))return;
  setRows([...new Map(pages.flatMap(page=>page!.orders).map(row=>[s(row.orderId),row])).values()]);
 },[get,statuses]);
 useEffect(()=>{void read();},[read]);
 useAutoRefresh(read);
 const patientName=usePatientNames((rows??[]).map(r=>s(r.patientId)));
 return <>
  <Select id={id} label={t.order} required value={value} onChange={onChange}>
   <option value="">{t.pickOrder}</option>
   {value&&!rows?.some(r=>s(r.orderId)===value)&&<option value={value}>{t.order}</option>}
   {(rows??[]).map(r=><option key={s(r.orderId)} value={s(r.orderId)}>{[patientName(r.patientId),testNames(r.testCodes),stateLabel(r.priority,langOf(t)),stateLabel(r.status,langOf(t)),when(r.requestedAt)].filter(Boolean).join(" · ")}</option>)}
  </Select>
  {!rows?<UnreadList/>:!rows.length&&<StateMessage kind="empty" message={t.noOrders}/>}
 </>;
}
const TO_COLLECT="ACCEPTED,COLLECTED,RECOLLECT_REQUIRED";
function useOrder(get:Props["get"],screen:Screen){
 const [orderId,assignOrderId]=useState("");const [order,setOrder]=useState<Row|null>(null);const [context,setContext]=useState<LabContext|null>(null);const request=useRef(0),handedContext=useRef<LabContext|null>(null);
 const load=useCallback(async(id?:string)=>{const value=(id??orderId).toLowerCase();if(!uuid.test(value))return false;const ticket=++request.current;setOrder(null);const d=await get<Row>("orders/"+value);if(ticket!==request.current)return false;if(!d||s(d.orderId)!==value)return false;setOrder(d);handedContext.current=null;return true;},[get,orderId]);
 const setOrderId=(value:string)=>{handedContext.current=null;request.current++;setOrder(null);assignOrderId(value);};
 useEffect(()=>{handedContext.current=takeLabTask(screen)??handedContext.current;const handed=handedContext.current;if(handed){setContext(handed);assignOrderId(handed.order);void load(handed.order);}return()=>{request.current++;};},[get,screen]);
 return {orderId,setOrderId,order,load,context};
}
function Collection({t,get,post,busy}:Props){
 const lang=langOf(t);
 const {orderId,setOrderId,order,load}=useOrder(get,"M11-S03");
 const [spec,setSpec]=useState("");const [ids,setIds]=useState<string[]>([]);const [rb,setRb]=useState("");const [cont,setCont]=useState("");const [at,setAt]=useState(localNow);const [error,setError]=useState("");
 const specimens=((order?.specimens??[]) as Row[]).filter(x=>x.status==="AWAITING_COLLECTION");
 const chosen=specimens.find(x=>s(x.specimenId)===spec);
 const testNames=useTestNames(get),patientName=usePatientNames([s(order?.patientId)]);
 const rejectedReason=(x:Row)=>{const earlier=((order?.specimens??[]) as Row[]).find(y=>s(y.specimenId)===s(x.replacesSpecimenId));return earlier?s(earlier.rejectReasonCode).replaceAll("_"," "):"";};
 const print=(x:Row)=>{if(!printLabel({accession:s(x.accessionNo),patient:patientName(order?.patientId),tests:testNames(order?.tests),type:s(x.specimenTypeCode),lang,recollect:!!x.replacesSpecimenId}))setError(t.labelBlocked);};
 const submit=()=>{
  if(!chosen||ids.length<2||!/^LAB[A-HJ-NP-Z2-9]{10}$/.test(rb)||!cont.trim()||Number.isNaN(Date.parse(at))){setError(t.invalid);return;}
  setError("");
  void post("specimens/"+spec+"/collect",{identifiersVerified:ids,labelReadback:rb,containerCode:cont.trim(),collectedAt:new Date(at).toISOString()}).then(ok=>{if(ok){setSpec("");setIds([]);setRb("");setCont("");void load();}});
 };
 const pick=(value:string)=>{setOrderId(value);setSpec("");setIds([]);setRb("");setCont("");setError("");if(value)void load(value);};
 const collectAllergy=usePatientAllergyStatus(order?s(order.patientId):null,lang);
 return <><TaskReturn t={t} order={orderId}/><form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();submit();}}>
  <RequiredNote lang={lang}/>
  <FormSection legend={t.order}><OrderPicker id="lc-ord" t={t} get={get} statuses={TO_COLLECT} value={orderId} onChange={pick}/></FormSection>
  {order&&<PatientBanner name={patientName(order.patientId)} identifier={s(order.patientId).slice(0,8)} demographics={testNames(order.tests)} location={stateLabel(order.status,lang)} allergy={collectAllergy} lang={lang}/>}
  <Table head={[t.accession,t.type,t.status]} idKey={t.select} selected={specimens.findIndex(x=>s(x.specimenId)===spec)} pick={i=>setSpec(s(specimens[i].specimenId))} empty={t.empty} rows={!order?undefined:specimens.map(x=>[s(x.accessionNo),s(x.specimenTypeCode),x.replacesSpecimenId?t.recollectOf+(rejectedReason(x)?" ("+t.rejectedBecause+": "+rejectedReason(x)+")":""):stateLabel(x.status,lang)])}/>
  <FormSection legend={t.identifiers+" *"} columns={2}>
   {(["NAME","BIRTH_DATE","HOSPITAL_NUMBER","NATIONAL_ID"] as const).map(code=><CheckField key={code} lang={lang} label={t[`ID_${code}`]} checked={ids.includes(code)} onChange={on=>setIds(x=>on?[...x,code]:x.filter(y=>y!==code))}/>)}
  </FormSection>
  <FormSection legend={t.specimen} columns={2} note={t.collector+" "+t.labelNote}>
   <Input id="lc-rb" label={t.readback} required maxLength={13} value={rb} onChange={v=>setRb(v.toUpperCase())}/>
   <Input id="lc-cont" label={t.container} required maxLength={64} value={cont} onChange={setCont}/>
   <FacilityDateTimeInput id="lc-at" label={t.collectedAt} lang={lang} required value={at} onChange={setAt}/>
  </FormSection>
  <FormError message={error}/>
  <FormActions primary={t.collect} primaryClassName={workspace.primaryAction} icon={<TestTube {...I}/>} busy={busy} disabled={!chosen}
   secondary={<button className={actions.secondary} type="button" disabled={busy||!chosen} onClick={()=>{if(chosen)print(chosen);}}><Printer {...I}/>{t.printLabel}</button>}/>
 </form>{order&&<div className={workspace.links}><TaskLink screen="M11-S04" context={{order:orderId}}>{t.names["M11-S04"]}</TaskLink></div>}</>;
}
function Receipt({t,get,post,busy,setNotice}:Props){
 const lang=langOf(t);
 const {ask,dialog}=useConfirmDialog(lang);
 const {orderId,setOrderId,order,load}=useOrder(get,"M11-S04");
 const patientName=usePatientNames([s(order?.patientId)]);
 const [spec,setSpec]=useState("");const [rb,setRb]=useState("");const [ok,setOk]=useState(false);const [why,setWhy]=useState("");const [note,setNote]=useState("");
 const [reasons,setReasons]=useState<Row[]>([]),[reasonsRead,setReasonsRead]=useState(false);
 useEffect(()=>{void get<{versions:Row[]}>("config/REJECTION_REASON").then(r=>{setReasons(r?r.versions.filter(v=>v.status==="ACTIVE"):[]);setReasonsRead(!!r);});},[get]);
 const specimens=((order?.specimens??[]) as Row[]).filter(x=>x.status==="COLLECTED");
 const chosen=specimens.some(row=>s(row.specimenId)===spec);
 const reset=()=>{setSpec("");setRb("");setOk(false);setWhy("");setNote("");};
 const pick=(value:string)=>{setOrderId(value);reset();if(value)void load(value);};
 const allergyStatus=usePatientAllergyStatus(s(order?.patientId)||null,lang);
 return <><TaskReturn t={t} order={orderId}/><form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!chosen||!ok)return;void post("specimens/"+spec+"/receive",{labelReadback:rb,conditionAcceptable:true}).then(d=>{if(d){reset();void load();}});}}>
  <RequiredNote lang={lang}/>
  <FormSection legend={t.order}><OrderPicker id="lp-ord" t={t} get={get} statuses={TO_COLLECT} value={orderId} onChange={pick}/></FormSection>
  {order&&<PatientBanner name={patientName(order.patientId)} identifier={s(order.patientId).slice(0,8)} location={stateLabel(order.status,lang)} allergy={allergyStatus} lang={lang}/>}
  <Table head={[t.accession,t.type,t.collected,t.status]} idKey={t.select} selected={specimens.findIndex(x=>s(x.specimenId)===spec)} pick={i=>setSpec(s(specimens[i].specimenId))} empty={t.empty} rows={!order?undefined:specimens.map(x=>[s(x.accessionNo),s(x.specimenTypeCode),when(x.collectedAt),stateLabel(x.status,lang)])}/>
  <FormSection legend={t.receive}>
   <Input id="lp-rb" label={t.readback} required maxLength={13} value={rb} onChange={v=>setRb(v.toUpperCase())}/>
   <CheckField id="lp-ok" lang={lang} label={t.condition} checked={ok} onChange={setOk}/>
  </FormSection>
  <FormActions primary={t.receive} primaryClassName={workspace.primaryAction} icon={<PackageCheck {...I}/>} busy={busy} disabled={!chosen||!ok}/>
  <FormSection legend={t.reject} columns={2}>
   <Select id="lp-why" label={t.rejectReason} value={why} disabled={!reasons.length} onChange={setWhy}><option value="">—</option>{reasons.map(r=><option key={s(r.configId)} value={s(r.reasonCode)}>{s(r.display)}</option>)}</Select>
   <Input id="lp-note" label={t.note} maxLength={300} value={note} onChange={setNote}/>
   {reasonsRead&&!reasons.length&&<StateMessage kind="empty" message={t.noReasons}/>}
   <div className="form-actions"><button className={actions.secondary} type="button" disabled={busy||!chosen||!why} onClick={()=>{if(!reason.test(why)){setNotice(t.invalid);return;}void ask({title:t.reject,message:`${patientName(order?.patientId)} · ${why}`,confirmLabel:t.reject,tone:"danger"}).then(confirmed=>{if(confirmed)void post("specimens/"+spec+"/reject",{reasonCode:why,...(note.trim()?{note:note.trim()}:{})}).then(d=>{if(d){reset();void load();}});});}}><PackageX {...I}/>{t.reject}</button></div>
  </FormSection>
 </form>{order&&<div className={workspace.links}><TaskLink screen="M11-S05" context={{order:orderId}}>{t.names["M11-S05"]}</TaskLink><TaskLink screen="M11-S03" context={{order:orderId}}>{t.names["M11-S03"]}</TaskLink></div>}{dialog}</>;
}
function Worklist({t,get}:{t:T;get:Props["get"]}){
 const testNames=useTestNames(get);
 const [rows,setRows]=useState<Row[]>([]),[read,setRead]=useState(false);const [sel,setSel]=useState(-1);const context=useRef<LabContext|null>(null);const sequence=useRef(0);
 const load=useCallback(async()=>{const request=++sequence.current;setRows([]);setRead(false);setSel(-1);const r=await get<{specimens:Row[]}>("worklist");if(request===sequence.current&&r&&Array.isArray(r.specimens)){setRows(r.specimens);setRead(true);if(context.current)setSel(r.specimens.findIndex(row=>s(row.orderId)===context.current?.order));}},[get]);
 useEffect(()=>{context.current=takeLabTask("M11-S05")??context.current;void load();return()=>{sequence.current++;};},[load]);
 const refreshRows=useCallback(async()=>{
  const request=sequence.current,chosen=sel>=0?s(rows[sel]?.specimenId):"";
  const r=await get<{specimens:Row[]}>("worklist");
  if(request!==sequence.current||!r||!Array.isArray(r.specimens))return;
  setRows(r.specimens);setRead(true);setSel(chosen?r.specimens.findIndex(row=>s(row.specimenId)===chosen):-1);
 },[get,rows,sel]);
 useAutoRefresh(refreshRows);
 const patientName=usePatientNames(rows.map(r=>s(r.patientId)));
 return <><TaskReturn t={t} order={context.current?.order}/><div className={styles.panel}><h2>{t.worklist}</h2>
  {read&&rows.length>0&&<div className={workspace.tally} role="status">{[[t.priority,Object.entries(rows.reduce<Record<string,number>>((a,r)=>{const k=s(r["priority"]);if(k)a[k]=(a[k]??0)+1;return a;},{}))],[t.status,Object.entries(rows.reduce<Record<string,number>>((a,r)=>{const k=s(r["orderStatus"]);if(k)a[k]=(a[k]??0)+1;return a;},{}))]].map(([h,list])=><span key={h as string} className={workspace.tallyGroup}><strong>{h as string}</strong>{(list as [string,number][]).map(([k,n])=><span key={k} className={workspace.tallyChip}>{stateLabel(k,langOf(t))}<b>{n}</b></span>)}</span>)}</div>}
  <Table head={[t.accession,t.patient,t.tests,t.type,t.received,t.priority,t.status]} idKey={t.select} selected={sel} pick={i=>{sequence.current++;setSel(i);}} empty={t.empty} rows={!read?undefined:rows.map(r=>[s(r.accessionNo),patientName(r.patientId),testNames(r.testCodes),s(r.specimenTypeCode),when(r.receivedAt),stateLabel(r.priority,langOf(t)),stateLabel(r.orderStatus,langOf(t))])}/>
  <div className={styles.actions}><button type="button" onClick={()=>void load()}><RefreshCw {...I}/>{t.load}</button>
   {sel>=0?<TaskLink screen="M11-S06" context={{specimen:s(rows[sel].specimenId),order:s(rows[sel].orderId)}}>{t.openEntry}</TaskLink>:<span>{t.openEntry}</span>}</div></div></>;
}
function Entry({t,get,post,busy,setNotice}:Props){
 const [orderId,setOrderId]=useState("");const [spec,setSpec]=useState("");const handedContext=useRef<LabContext|null>(null);
 useEffect(()=>{
  handedContext.current=takeLabTask("M11-S06")??handedContext.current;const h=handedContext.current;if(!h)return;
  if(uuid.test(h.order))setOrderId(h.order.toLowerCase());
  if(h.specimen&&uuid.test(h.specimen))setSpec(h.specimen.toLowerCase());
  void load(h.order);
 },[]);
 const sequence=useRef(0);
 useEffect(()=>()=>{sequence.current++;},[]);
 const [order,setOrder]=useState<Row|null>(null);const [results,setResults]=useState<Row[]>([]);const [sel,setSel]=useState(-1);
 const [f,setF]=useState({test:"",analyte:"",kind:"QUANTITY",value:"",unit:"",method:"",at:localNow()});
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 const load=useCallback(async(initial?:string)=>{
  const id=(initial??orderId).toLowerCase();if(!uuid.test(id))return;const request=++sequence.current;setOrder(null);setResults([]);setSel(-1);
  const d=await get<Row>("orders/"+id);if(request!==sequence.current||!d||s(d.orderId)!==id)return;
  const r=await get<{results:Row[]}>("orders/"+id+"/results");if(request!==sequence.current||!r||!Array.isArray(r.results))return;
  setOrder(d);setResults(r.results);handedContext.current=null;
 },[get,orderId]);
 const panel=((order?.panels??[]) as Row[]).find(row=>s(row.testCode)===f.test);
 const analytes=Array.isArray(panel?.requiredAnalytes)?panel.requiredAnalytes.filter((code):code is string=>typeof code==="string"):[];
 const body=()=>({testCode:f.test.trim(),analyteCode:f.analyte.trim(),valueKind:f.kind,value:f.value.trim(),observedAt:new Date(f.at).toISOString(),...(f.kind==="QUANTITY"?{unit:f.unit.trim()}:{}),...(f.method.trim()?{methodCode:f.method.trim()}:{})});
 const valid=()=>order&&s(order.orderId)===orderId.toLowerCase()&&((order.specimens??[]) as Row[]).some(row=>s(row.specimenId)===spec)&&uuid.test(spec)&&f.test.trim()&&analytes.includes(f.analyte.trim())&&f.value.trim()&&!Number.isNaN(Date.parse(f.at))&&(f.kind!=="QUANTITY"||f.unit.trim());
 const lang=langOf(t);
 const patientName=usePatientNames([s(order?.patientId)]);
 const allergyStatus=usePatientAllergyStatus(s(order?.patientId)||null,lang);
 const received=((order?.specimens??[]) as Row[]).filter(row=>row.status==="RECEIVED");
 const pickOrder=(value:string)=>{handedContext.current=null;sequence.current++;setOrderId(value);setOrder(null);setResults([]);setSel(-1);setSpec("");setF(x=>({...x,test:"",analyte:"",value:"",unit:""}));if(value)void load(value);};
 const send=(path:string)=>{if(!valid()){setNotice(t.invalid);return;}void post(path,body()).then(ok=>{if(ok){set("value")("");void load();}});};
 return <><TaskReturn t={t} order={orderId}/>
  {order&&<PatientBanner name={patientName(order.patientId)} identifier={s(order.patientId).slice(0,8)} location={stateLabel(order.status,lang)} allergy={allergyStatus} lang={lang}/>}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();send("specimens/"+spec+"/results");}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.specimen} columns={2}>
    <OrderPicker id="le-ord" t={t} get={get} statuses={"RECEIVED,PROCESSED,"+TO_COLLECT} value={orderId} onChange={pickOrder}/>
    <Select id="le-spec" label={t.specimen} required value={spec} onChange={setSpec}><option value="">{t.pickSpecimen}</option>
     {spec&&!received.some(row=>s(row.specimenId)===spec)&&<option value={spec}>{s(((order?.specimens??[]) as Row[]).find(row=>s(row.specimenId)===spec)?.accessionNo)||t.specimen}</option>}
     {received.map(row=><option key={s(row.specimenId)} value={s(row.specimenId)}>{s(row.accessionNo)+" · "+s(row.specimenTypeCode)}</option>)}</Select>
   </FormSection>
   <FormSection legend={t.results} columns={2}>
    <Select id="le-test" label={t.test} required value={f.test} onChange={test=>setF({...f,test,analyte:""})}><option value="">—</option>{((order?.tests??[]) as string[]).map(x=><option key={x}>{x}</option>)}</Select>
    <Select id="le-an" label={t.analyte} required value={f.analyte} disabled={!analytes.length} onChange={set("analyte")}><option value="">—</option>{analytes.map(code=><option key={code}>{code}</option>)}</Select>
    <Select id="le-kind" label={t.kind} required value={f.kind} onChange={set("kind")}><option value="QUANTITY">{stateLabel("QUANTITY",lang)}</option><option value="TEXT">{stateLabel("TEXT",lang)}</option><option value="NOT_PERFORMED">{t.notPerformed}</option></Select>
    <Input id="le-val" label={t.value} required value={f.value} onChange={v=>set("value")(f.kind==="NOT_PERFORMED"?asCode(v):v)} hint={f.kind==="NOT_PERFORMED"?t.codeHint:undefined}/>
    {f.kind==="QUANTITY"&&<Input id="le-unit" label={t.unit} required maxLength={64} value={f.unit} onChange={set("unit")}/>}
    <Input id="le-meth" label={t.method} maxLength={64} value={f.method} onChange={set("method")}/>
    <FacilityDateTimeInput id="le-at" label={t.observed} lang={lang} required value={f.at} onChange={set("at")}/>
   </FormSection>
   <FormActions primary={t.enter} primaryClassName={workspace.primaryAction} icon={<Send {...I}/>} busy={busy}
    secondary={<button className={actions.secondary} type="button" disabled={busy||sel<0||results[sel]?.status!=="ENTERED"} onClick={()=>send("results/"+s(results[sel].resultId)+"/supersede")}><Pencil {...I}/>{t.correct}</button>}/>
  </form>
  <ResultsTable t={t} read={!!order} results={results} order={order} sel={sel} setSel={setSel}/>
  {order&&<div className={workspace.links}><TaskLink screen="M11-S05" context={{order:orderId}}>{t.names["M11-S05"]}</TaskLink><TaskLink screen="M11-S07" context={{order:orderId}}>{t.names["M11-S07"]}</TaskLink></div>}
 </>;
}
function ResultsTable({t,read,results,order,sel,setSel}:{t:T;read:boolean;results:Row[];order:Row|null;sel:number;setSel:(i:number)=>void}){
 const accession=(id:unknown)=>s(((order?.specimens??[]) as Row[]).find(row=>row.specimenId===id)?.accessionNo)||"—";
 const interval=(r:Row)=>r.referenceLower==null&&r.referenceUpper==null?t.notConfigured:s(r.referenceLower??"…")+" – "+s(r.referenceUpper??"…");
 return <div className={styles.panel}><h2>{t.results}</h2>
  <Table head={[t.test,t.analyte,t.value,t.unit,t.refInterval,t.interp,t.specimen,t.method,t.source,t.enteredAt,t.verifiedAt,t.status]} idKey={t.select} selected={sel} pick={setSel} empty={t.empty}
   rows={!read?undefined:results.map(r=>[s(r.testCode),s(r.analyteCode),(r.valueKind==="NOT_PERFORMED"?t.notPerformed+": ":"")+s(r.valueNumeric??r.valueText),s(r.unit),interval(r),s(r.interpretation)==="NOT_EVALUATED"?t.notEvaluated:flag(s(r.interpretation)),accession(r.specimenId),s(r.methodCode)||"—",stateLabel(r.sourceSystem||r.source,langOf(t)),when(r.enteredAt),when(r.verifiedAt),stateLabel(r.status,langOf(t))])}/>
  <p>{t.delta}: {t.notConfigured} · {t.qc}: {t.notConfigured}</p></div>;
}
function Verification({t,get,post,busy,setNotice}:Props){
 const [orderId,setOrderId]=useState("");const [order,setOrder]=useState<Row|null>(null);const [results,setResults]=useState<Row[]>([]);const [sel,setSel]=useState(-1);
 const sequence=useRef(0),handedContext=useRef<LabContext|null>(null);
 useEffect(()=>{handedContext.current=takeLabTask("M11-S07")??handedContext.current;const context=handedContext.current;if(context){setOrderId(context.order);void load(context.order);}return()=>{sequence.current++;};},[]);
 const [note,setNote]=useState("");const [m31,setM31]=useState({id:"",version:"",digest:""});
 const load=useCallback(async(initial?:string)=>{
  const id=(initial??orderId).toLowerCase();if(!uuid.test(id))return;const request=++sequence.current;setOrder(null);setResults([]);setSel(-1);
  const d=await get<Row>("orders/"+id);if(request!==sequence.current||!d||s(d.orderId)!==id)return;
  const r=await get<{results:Row[]}>("orders/"+id+"/results");if(request===sequence.current&&r&&Array.isArray(r.results)){setOrder(d);setResults(r.results);handedContext.current=null;}
 },[get,orderId]);
 const panels=(order?.panels??[]) as Row[];
 const panelReady=panels.length>0&&panels.every(p=>Array.isArray(p.requiredAnalytes)&&p.requiredAnalytes.length>0&&Array.isArray(p.missingAnalytes)&&p.missingAnalytes.length===0);
 const rid=sel>=0?s(results[sel]?.resultId):"";const isEntered=sel>=0&&results[sel]?.status==="ENTERED";
 const link=()=>m31.id.trim()?{m31DocumentId:m31.id.trim().toLowerCase(),m31DocumentVersion:Number(m31.version),m31ContentDigest:m31.digest.trim()}:{};
 const lang=langOf(t);
 const pick=(value:string)=>{handedContext.current=null;sequence.current++;setOrderId(value);setOrder(null);setResults([]);setSel(-1);setNote("");setM31({id:"",version:"",digest:""});if(value)void load(value);};
 const patientName=usePatientNames([s(order?.patientId)]);
 const allergyStatus=usePatientAllergyStatus(s(order?.patientId)||null,lang);
 return <><TaskReturn t={t} order={orderId}/>
  <div className="form-stack"><FormSection legend={t.order}><OrderPicker id="lv-ord" t={t} get={get} statuses="PROCESSED,VERIFIED,RECEIVED" value={orderId} onChange={pick}/></FormSection></div>
  {order&&<PatientBanner name={patientName(order.patientId)} identifier={s(order.patientId).slice(0,8)} location={stateLabel(order.status,lang)} allergy={allergyStatus} lang={lang}/>}
  <ResultsTable t={t} read={!!order} results={results} order={order} sel={sel} setSel={setSel}/>
  {order&&<Table head={[t.test,"v",t.panelRequired,t.panelPending]} empty={t.panelMissing}
   rows={panels.map(p=>[s(p.testCode),s(p.version),Array.isArray(p.requiredAnalytes)?p.requiredAnalytes.join(", "):t.panelMissing,
    Array.isArray(p.requiredAnalytes)&&Array.isArray(p.missingAnalytes)?p.missingAnalytes.join(", ")||"—":t.panelMissing])}/>}
  <form className="form-stack" lang={lang} noValidate onSubmit={e=>{e.preventDefault();if(!isEntered)return;void post("results/"+rid+"/verifications",{decision:"VERIFIED"}).then(ok=>{if(ok)void load();});}}>
   <FormSection legend={t.verify}><Input id="lv-note" label={t.returnNote} maxLength={300} value={note} onChange={setNote}/></FormSection>
   <FormActions primary={t.verify} primaryClassName={workspace.primaryAction} icon={<ShieldCheck {...I}/>} busy={busy} disabled={!isEntered}
    secondary={<button className={actions.secondary} type="button" disabled={busy||!isEntered} onClick={()=>{if(!note.trim()){setNotice(t.invalid);return;}void post("results/"+rid+"/verifications",{decision:"RETURNED",note:note.trim()}).then(ok=>{if(ok){setNote("");void load();}});}}><Undo2 {...I}/>{t.returnIt}</button>}/>
  </form>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(m31.id.trim()&&(!uuid.test(m31.id.trim())||!/^\d+$/.test(m31.version)||!/^[0-9a-f]{64}$/.test(m31.digest.trim()))){setNotice(t.invalid);return;}void post("orders/"+orderId.toLowerCase()+"/report",link()).then(ok=>{if(ok)void load();});}}>
   <FormSection legend={t.lineage} columns={2}><Input id="lv-m31" label={t.m31} value={m31.id} onChange={v=>setM31(x=>({...x,id:v}))}/><Input id="lv-m31v" label={t.m31v} value={m31.version} onChange={v=>setM31(x=>({...x,version:v}))}/><Input id="lv-m31d" label={t.m31d} value={m31.digest} onChange={v=>setM31(x=>({...x,digest:v}))}/></FormSection>
   <FormActions primary={t.release} primaryClassName={workspace.primaryAction} icon={<FileCheck2 {...I}/>} busy={busy} disabled={order?.status!=="VERIFIED"||!panelReady||results.some(r=>r.status==="ENTERED")}
    secondary={m31.id.trim()?<button className={actions.secondary} type="button" onClick={()=>void sha256Hex(`${orderId}|${m31.id.trim()}|${m31.version.trim()||"1"}`).then(h=>setM31(x=>({...x,digest:h})))}>{lang==="fr"?"Générer l'empreinte":"Generate digest"}</button>:undefined}/>
  </form>
  {order&&<div className={workspace.links}><TaskLink screen="M11-S06" context={{order:orderId}}>{t.names["M11-S06"]}</TaskLink><TaskLink screen="M11-S09" context={{order:orderId}}>{t.names["M11-S09"]}</TaskLink></div>}
 </>;
}
function Critical({t,get,post,busy,setNotice}:Props){
 const lang=langOf(t);
 const [rows,setRows]=useState<Row[]>([]),[read,setRead]=useState(false);const [sel,setSel]=useState(-1);const [method,setMethod]=useState("");const [outcome,setOutcome]=useState("");const [rb,setRb]=useState(false);const [note,setNote]=useState("");
 const load=useCallback(async()=>{const r=await get<{notifications:Row[]}>("critical/open");setRows(r?.notifications??[]);setRead(!!r);setSel(-1);setRb(false);},[get]);
 useEffect(()=>{void load();},[load]);
 const id=sel>=0?s(rows[sel]?.notificationId):"";
 // Background refresh keeps the chosen notification; a failed read keeps the rows.
 useAutoRefresh(async()=>{const r=await get<{notifications:Row[]}>("critical/open");if(!r||!Array.isArray(r.notifications))return;setRows(r.notifications);setRead(true);setSel(id?r.notifications.findIndex(row=>s(row.notificationId)===id):-1);},!busy);
 const patientName=usePatientNames(rows.map(r=>s(r.patientId)));
 const finding=(r:Row)=>[s(r.testCode),s(r.analyteCode),s(r.value),s(r.unit)].filter(Boolean).join(" ")||"—";
 return <>
  <div className={styles.panel}><h2>{t.critical}</h2>
   <Table head={[t.patient,t.finding,t.interp,t.recipient,t.status,t.due,t.attempts,t.escalation]} idKey={t.select} selected={sel} pick={i=>{setSel(i);setRb(false);}} empty={t.empty}
    rows={!read?undefined:rows.map(r=>[patientName(r.patientId),finding(r),flag(s(r.interpretation)),t.ordering,stateLabel(r.status,lang),when(r.dueAt),s(r.attempts),r.escalatedAt?t.escalated+" "+when(r.escalatedAt):"—"])}/>
   <p>{t.m37}</p><div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.load}</button>
    <button type="button" disabled={busy} onClick={()=>void post("critical/sweep",{}).then(ok=>{if(ok)void load();})}><BellRing {...I}/>{t.sweep}</button></div></div>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(sel<0||!reason.test(method)||!reason.test(outcome)){setNotice(t.invalid);return;}void post("critical/"+id+"/attempts",{methodCode:method,outcomeCode:outcome}).then(ok=>{if(ok){setMethod("");setOutcome("");void load();}});}}>
   <FormSection legend={t.attempt} columns={2}>
    <Input id="lk-m" label={t.method2} hint={t.codeHint} maxLength={64} value={method} onChange={v=>setMethod(asCode(v))}/>
    <Input id="lk-o" label={t.outcome} hint={t.codeHint} maxLength={64} value={outcome} onChange={v=>setOutcome(asCode(v))}/>
   </FormSection>
   <FormActions primary={t.attempt} primaryClassName={actions.secondary} icon={<PhoneCall {...I}/>} busy={busy} disabled={sel<0}/>
  </form>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(sel<0||!rb)return;void post("critical/"+id+"/acknowledge",{readBackConfirmed:true,...(note.trim()?{note:note.trim()}:{})}).then(ok=>{if(ok){setNote("");void load();}});}}>
   <FormSection legend={t.ack} note={t.noTimeout}>
    <CheckField id="lk-rb" lang={lang} required label={t.readbackOk} checked={rb} onChange={setRb}/>
    <Input id="lk-n" label={t.note} maxLength={300} value={note} onChange={setNote}/>
   </FormSection>
   <FormActions primary={t.ack} primaryClassName={workspace.primaryAction} icon={<CheckCheck {...I}/>} busy={busy} disabled={sel<0||!rb}/>
  </form>
  {sel>=0&&rows[sel]&&<DoctorActions patientId={s(rows[sel].patientId)} encounterId={s(rows[sel].encounterId)} lang={lang}/>}
 </>;
}
function ReportScreen({t,get,post,busy,setNotice}:Props){
 const lang=langOf(t);
 const [orderId,setOrderId]=useState("");const [order,setOrder]=useState<Row|null>(null);const [reports,setReports]=useState<Row[]>([]),[read,setRead]=useState(false);const [results,setResults]=useState<Row[]>([]);const [sel,setSel]=useState(-1);
 const sequence=useRef(0),handedContext=useRef<LabContext|null>(null);
 const [f,setF]=useState({reason:"",note:"",test:"",analyte:"",kind:"QUANTITY",value:"",unit:"",at:localNow()});
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 const load=useCallback(async(initial?:string)=>{
  const id=(initial??orderId).toLowerCase();if(!uuid.test(id))return;const request=++sequence.current;setOrder(null);setReports([]);setResults([]);setRead(false);setSel(-1);
  const [d,r,x]=await Promise.all([get<Row>("orders/"+id),get<{reports:Row[]}>("orders/"+id+"/reports"),get<{results:Row[]}>("orders/"+id+"/results")]);
  if(request!==sequence.current)return;
  if(d&&s(d.orderId)===id)setOrder(d);
  if(!r||!Array.isArray(r.reports)||!x||!Array.isArray(x.results))return;
  setReports(r.reports);setRead(true);setResults(x.results.filter(y=>y.status==="VERIFIED"));handedContext.current=null;
 },[get,orderId]);
 useEffect(()=>{
  handedContext.current=takeLabTask("M11-S09")??handedContext.current;
  let initialOrder=handedContext.current?.order??"";
  if(!initialOrder&&typeof window!=="undefined"){
   const params=new URLSearchParams(window.location.search);
   const qOrder=(params.get("order")??"").trim().toLowerCase();
   if(uuid.test(qOrder))initialOrder=qOrder;
  }
  if(initialOrder){setOrderId(initialOrder);void load(initialOrder);}
  return()=>{sequence.current++;};
 },[]);
 const latest=reports.length?reports[reports.length-1]:null;
 const pick=(value:string)=>{handedContext.current=null;sequence.current++;setOrderId(value);setOrder(null);setReports([]);setResults([]);setRead(false);setSel(-1);if(value)void load(value);};
 const chosen=sel>=0?results[sel]:null;
 const reportPatientId=s(order?.patientId)||s(reports[0]?.patientId)||s(results[0]?.patientId);
 const reportEncounterId=s(order?.encounterId);
 const patientName=usePatientNames(reportPatientId?[reportPatientId]:[]);
 const allergyStatus=usePatientAllergyStatus(reportPatientId||null,lang);
 return <><TaskReturn t={t} order={orderId}/>
  <div className="form-stack"><FormSection legend={t.order}><OrderPicker id="lm-ord" t={t} get={get} statuses="VERIFIED" value={orderId} onChange={pick}/></FormSection></div>
  {uuid.test(reportPatientId)&&<PatientBanner name={patientName(reportPatientId)} identifier={reportPatientId.slice(0,8)} location={order?stateLabel(order.status,lang):t.names["M11-S09"]} allergy={allergyStatus} lang={lang}/>}
  {uuid.test(reportPatientId)&&<DoctorActions patientId={reportPatientId} encounterId={reportEncounterId} lang={lang}/>}
  <div className={styles.panel}><div className={styles.actions}><h2>{t.reports}</h2>{read&&reports.length>0&&<button className={actions.secondary} type="button" onClick={()=>window.print()}><Printer {...I}/>{langOf(t)==="fr"?"Imprimer le rapport":"Print lab report"}</button>}</div>
   <Table head={["v",t.released,t.reasonCode,t.note,t.reportResults,t.m31]} empty={t.empty} rows={!read?undefined:reports.map(r=>[s(r.reportVersion),when(r.releasedAt),s(r.amendmentReasonCode)||"—",s(r.amendmentNote)||"—",Array.isArray(r.resultIds)?String(r.resultIds.length):"—",s(r.m31DocumentId)?"v"+s(r.m31DocumentVersion):"—"])}/>
   <p>{t.original}</p></div>
  <div className={styles.panel}><h2>{t.results}</h2>
   <Table head={[t.test,t.analyte,t.value,t.unit,t.interp]} idKey={t.select} selected={sel} pick={setSel} empty={t.empty}
    rows={!read?undefined:results.map(r=>[s(r.testCode),s(r.analyteCode),(r.valueKind==="NOT_PERFORMED"?t.notPerformed+": ":"")+s(r.valueNumeric??r.valueText),s(r.unit),s(r.interpretation)==="NOT_EVALUATED"?t.notEvaluated:flag(s(r.interpretation))])}/></div>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
    if(!chosen||!reason.test(f.reason)||!f.value.trim()||(chosen.valueKind==="QUANTITY"&&!f.unit.trim())){setNotice(t.invalid);return;}
    // a correction keeps the original observation time and method
    void post("results/"+s(chosen.resultId)+"/amendments",{reasonCode:f.reason,testCode:s(chosen.testCode),analyteCode:s(chosen.analyteCode),valueKind:s(chosen.valueKind),value:f.value.trim(),observedAt:chosen.observedAt?s(chosen.observedAt):new Date().toISOString(),...(chosen.methodCode?{methodCode:s(chosen.methodCode)}:{}),...(chosen.valueKind==="QUANTITY"?{unit:f.unit.trim()}:{})}).then(ok=>{if(ok)void load();});}}>
   <FormSection legend={t.amendResult} columns={2}>
    <Input id="lm-val" label={t.value} required value={f.value} onChange={set("value")}/>
    <Input id="lm-unit" label={t.unit} maxLength={64} value={f.unit} onChange={set("unit")}/>
    <Input id="lm-rs" label={t.reasonCode} required hint={t.codeHint} maxLength={64} value={f.reason} onChange={v=>set("reason")(asCode(v))}/>
    <Input id="lm-note" label={t.note} maxLength={300} value={f.note} onChange={set("note")}/>
   </FormSection>
   <FormActions primary={t.amendResult} primaryClassName={workspace.primaryAction} icon={<FilePen {...I}/>} busy={busy} disabled={sel<0}
    secondary={<button className={actions.secondary} type="button" disabled={busy||!latest} onClick={()=>{if(!reason.test(f.reason)||!latest){setNotice(t.invalid);return;}void post("reports/"+s(latest.reportId)+"/amendments",{reasonCode:f.reason,...(f.note.trim()?{note:f.note.trim()}:{})}).then(ok=>{if(ok)void load();});}}><FilePen {...I}/>{t.amendReport}</button>}/>
  </form>
 </>;
}
