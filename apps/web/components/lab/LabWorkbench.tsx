"use client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {StateMessage,WorklistTable,type Column} from "../dashboards/kit";
import {isOutage,ListReadContext,UnreadList,useListReads} from "../app-shell/ListRead";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import Link from "next/link";
import {useCallback,useEffect,useRef,useState} from "react";
import type {ReactNode} from "react";
import {bff,uuid,reason} from "../../lib/clinical-bff";
import baseStyles from "../../app/workforce/referrals/referrals.module.css";
import workspace from "./lab-workspace.module.css";
import {handoffLabTask,takeLabTask,clearLabTask,type LabContext} from "./lab-workflow";
import {ArrowLeft,ArrowRight,BellRing,Check,CheckCheck,FilePen,FileCheck2,MousePointerClick,PackageCheck,PackageX,Pencil,PhoneCall,RefreshCw,RotateCw,Send,ShieldCheck,TestTube,Undo2,X} from "lucide-react";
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
  order:"Order UUID",patient:"Patient UUID",encounter:"Encounter UUID",load:"Load",status:"Status",priority:"Priority",tests:"Tests",panelRequired:"Required analytes",panelPending:"Awaiting verification",panelMissing:"Reviewed panel unavailable",testsHint:"Test codes (space separated)",activeTests:"Active test catalogue",none:"None configured. Ordering is refused until a reviewed test catalogue exists.",
  indication:"Indication (optional)",constraints:"Collection constraints (optional)",submit:"Submit laboratory request",openRequest:"Open laboratory request",accept:"Accept order",cancel:"Cancel order",cancelReason:"Reason code",
  specimen:"Specimen",accession:"Accession",type:"Type",identifiers:"Verified patient identifiers (at least two different, space separated)",readback:"Label accession read back",container:"Container code",collectedAt:"Collection time",
  collect:"Confirm collection",labelNote:"Label printing stays unavailable until barcode printer validation. The accession above is the label content.",condition:"Specimen condition acceptable",receive:"Record receipt",reject:"Reject specimen",rejectReason:"Rejection reason (governed set)",
  noReasons:"No rejection reasons configured: rejection is refused.",note:"Note (optional)",worklist:"Received specimens",openEntry:"Open result entry",test:"Test",analyte:"Analyte code",kind:"Value kind",value:"Value",unit:"Unit",method:"Method code (optional)",observed:"Observed at",enter:"Submit for verification",
  correct:"Correct selected entry",results:"Results",interp:"Interpretation",source:"Source",enteredBy:"Entered by",verifiedBy:"Verified by",verify:"Verify",returnIt:"Return for re-entry",returnNote:"Reason for return",release:"Verify and release report",m31:"Document id (optional)",m31v:"Document version",m31d:"Document content digest",
  delta:"Delta check",qc:"Quality control",notConfigured:"NOT CONFIGURED",notPerformed:"Not performed (reason code)",notEvaluated:"NOT EVALUATED (no governed policy matched)",critical:"Critical findings",recipient:"Recipient",due:"Due",attempts:"Attempts",method2:"Method code",outcome:"Outcome code",attempt:"Record attempt",
  readbackOk:"Read-back confirmed",ack:"Record clinical acknowledgement",sweep:"Record escalation of overdue",noTimeout:"Time alone never closes a critical result: an elapsed escalation timer only triggers escalation; only a recorded clinical acknowledgement closes it.",m37:"Delivery and escalation are carried out by the notifications service; publishing an event is not acceptance.",
  reports:"Report versions",amendResult:"Amend selected verified result",reasonCode:"Reason code",amendReport:"Create report amendment",original:"The original report is never changed; an amendment is a new version and affected recipients are re-notified.",select:"Select",empty:"Nothing to show.",
  invalid:"Check the entered values.",denied:"Action refused: ",ok:"The server accepted the action.",signin:"Hospital sign-in required.",forbidden:"Your role cannot access this.",dark:"This function is not yet enabled at your hospital.",noCell:"The laboratory service is not connected yet.",offline:"Offline: actions are unavailable."},
 fr:{language:"Langue",warning:"Les résultats sont affichés tels que saisis tant que votre établissement n’a pas configuré les intervalles de référence et les limites critiques.",
  names:{"M11-S01":"Demandes de laboratoire","M11-S02":"Demande de laboratoire","M11-S03":"Prélèvement d'échantillon","M11-S04":"Réception et rejet d'échantillon","M11-S05":"Liste de travail de paillasse","M11-S06":"Saisie des résultats","M11-S07":"Vérification et validation des résultats","M11-S08":"Accusé de réception des résultats critiques","M11-S09":"Rapport de laboratoire et rectification"} as Record<Screen,string>,
  order:"UUID de la demande",patient:"UUID du patient",encounter:"UUID du séjour",load:"Charger",status:"État",priority:"Priorité",tests:"Examens",panelRequired:"Analytes requis",panelPending:"En attente de vérification",panelMissing:"Panel approuvé indisponible",testsHint:"Codes d'examen (séparés par des espaces)",activeTests:"Catalogue d'examens actif",none:"Aucun configuré. La demande est refusée tant qu'un catalogue revu n'existe pas.",
  indication:"Indication (facultatif)",constraints:"Contraintes de prélèvement (facultatif)",submit:"Soumettre la demande de laboratoire",openRequest:"Ouvrir une demande de laboratoire",accept:"Accepter la demande",cancel:"Annuler la demande",cancelReason:"Code du motif",
  specimen:"Échantillon",accession:"Numéro d'accession",type:"Type",identifiers:"Identifiants patient vérifiés (au moins deux différents, séparés par des espaces)",readback:"Numéro d'accession relu sur l'étiquette",container:"Code du contenant",collectedAt:"Heure du prélèvement",
  collect:"Confirmer le prélèvement",labelNote:"L'impression de l'étiquette reste indisponible jusqu'à la validation de l'imprimante de codes-barres. Le numéro d'accession ci-dessus est le contenu de l'étiquette.",condition:"État de l'échantillon acceptable",receive:"Enregistrer la réception",reject:"Rejeter l'échantillon",rejectReason:"Motif de rejet (ensemble gouverné)",
  noReasons:"Aucun motif de rejet configuré : le rejet est refusé.",note:"Note (facultatif)",worklist:"Échantillons reçus",openEntry:"Ouvrir la saisie des résultats",test:"Examen",analyte:"Code de l'analyte",kind:"Type de valeur",value:"Valeur",unit:"Unité",method:"Code de méthode (facultatif)",observed:"Observé le",enter:"Soumettre pour vérification",
  correct:"Corriger la saisie sélectionnée",results:"Résultats",interp:"Interprétation",source:"Source",enteredBy:"Saisi par",verifiedBy:"Vérifié par",verify:"Vérifier",returnIt:"Renvoyer pour nouvelle saisie",returnNote:"Motif du renvoi",release:"Vérifier et valider le rapport",m31:"Identifiant du document (facultatif)",m31v:"Version du document",m31d:"Empreinte du contenu du document",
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
/** Now as a datetime-local value, so the time field shows the browser clock instead of a raw ISO string. */
const localNow=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
function Field({id,label,value,onChange,type}:{id:string;label:string;value:string;onChange:(v:string)=>void;type?:string}){
 return <label className={styles.field} htmlFor={id}>{label}<input id={id} type={type} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></label>;
}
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
 return <main className={styles.root} lang={lang} data-testid={"lab-"+screen} data-real-screen-id={screen}>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell>
  <p className={workspace.intro}>{lang==="fr"?"Suivez la demande et son échantillon jusqu’au résultat vérifié. Vérifiez le contexte avant chaque action.":"Follow the request and its specimen through to a verified result. Confirm the context before each action."}</p>
  <p className={workspace.note} role="note">{t.warning}</p>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {blocked==="dark"&&<div role="alert"><StateMessage kind="unavailable" message={t.dark}/></div>}
  {blocked==="nocell"&&<div role="alert"><StateMessage kind="unavailable" message={t.noCell}/></div>}
  {blocked==="signin"&&<div role="alert"><StateMessage kind="login" message={t.signin}/></div>}
  {blocked==="forbidden"&&<div role="alert"><StateMessage kind="denied" message={t.forbidden}/></div>}
  {!blocked&&reads.failure&&isOutage(reads.failure)&&<div role="alert"><RefusalState status={reads.failure.status} code={reads.failure.code}/></div>}
  <ListReadContext.Provider value={reads}><fieldset disabled={busy} aria-busy={busy}>
  {!blocked&&num==="S01"&&<Orders t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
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
 </main>;
}
type T=(typeof dict)["en"]|(typeof dict)["fr"];
const langOf=(t:unknown):"en"|"fr"=>t===(dict.fr as unknown)?"fr":"en";
type Props={t:T;get:<X,>(route:string)=>Promise<X|null>;post:(route:string,body:Record<string,unknown>)=>Promise<boolean>;busy:boolean;setNotice:(s:string)=>void};
const codes=(v:string)=>v.split(/\s+/).map(x=>x.trim()).filter(Boolean);

function Orders({t,get,post,busy,setNotice}:Props){
 const [status,setStatus]=useState("");const [rows,setRows]=useState<Row[]>([]),[read,setRead]=useState(false);const [sel,setSel]=useState(-1);const [detail,setDetail]=useState<Row|null>(null);const [cancel,setCancel]=useState("");
 const sequence=useRef(0),handedContext=useRef<LabContext|null>(null);
 const load=useCallback(async(initial?:string)=>{
  const request=++sequence.current;setRows([]);setRead(false);setSel(-1);setDetail(null);
  const r=await get<{orders:Row[]}>(status?"orders/status/"+status:"orders");
  if(request!==sequence.current||!r||!Array.isArray(r.orders))return;
  setRows(r.orders);setRead(true);
  if(initial){const i=r.orders.findIndex(row=>s(row.orderId)===initial);if(i>=0){setSel(i);const d=await get<Row>("orders/"+initial);if(request===sequence.current&&d&&s(d.orderId)===initial){setDetail(d);handedContext.current=null;}}}
 },[get,status]);
 useEffect(()=>{handedContext.current=takeLabTask("M11-S01")??handedContext.current;void load(handedContext.current?.order);return()=>{sequence.current++;};},[load]);
 const open=async(i:number)=>{const id=s(rows[i]?.orderId);if(!uuid.test(id)||busy)return;const request=++sequence.current;setSel(i);setDetail(null);setCancel("");const d=await get<Row>("orders/"+id);if(request===sequence.current&&d&&s(d.orderId)===id)setDetail(d);};
 const id=detail?s(detail.orderId):"";
 return <>
  <div className={styles.panel}><div className={styles.grid}>
   <label className={styles.field} htmlFor="lo-status">{t.status}<select id="lo-status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">—</option>{["REQUESTED","ACCEPTED","COLLECTED","RECEIVED","PROCESSED","VERIFIED","RECOLLECT_REQUIRED","CANCELLED"].map(x=><option key={x} value={x}>{stateLabel(x,langOf(t))}</option>)}</select></label></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.load}</button><TaskLink screen="M11-S02">{t.openRequest}</TaskLink></div></div>
  <Table head={[t.patient,t.priority,t.status]} idKey={t.select} selected={sel} pick={i=>void open(i)} empty={t.empty} rows={!read?undefined:rows.map(r=>[s(r.patientId).slice(0,8),stateLabel(r.priority,langOf(t)),stateLabel(r.status,langOf(t))])}/>
  {detail&&<div className={styles.panel}><h2>{t.names["M11-S02"]}</h2><p>{t.order}: <bdi>{id}</bdi></p><p>{t.tests}: {((detail.tests??[]) as string[]).join(", ")}</p>
   <Table head={[t.accession,t.type,t.status]} empty={t.empty} rows={((detail.specimens??[]) as Row[]).map(x=>[s(x.accessionNo),s(x.specimenTypeCode),stateLabel(x.status,langOf(t))])}/>
   <div className={workspace.links}>
    {["ACCEPTED","RECOLLECT_REQUIRED"].includes(s(detail.status))&&<TaskLink screen="M11-S03" context={{order:id}}>{t.names["M11-S03"]}</TaskLink>}
    {detail.status==="COLLECTED"&&<TaskLink screen="M11-S04" context={{order:id}}>{t.names["M11-S04"]}</TaskLink>}
    {["RECEIVED","PROCESSED"].includes(s(detail.status))&&<TaskLink screen="M11-S05" context={{order:id}}>{t.names["M11-S05"]}</TaskLink>}
    {["PROCESSED","VERIFIED"].includes(s(detail.status))&&<TaskLink screen="M11-S07" context={{order:id}}>{t.names["M11-S07"]}</TaskLink>}
    {detail.status==="VERIFIED"&&<TaskLink screen="M11-S09" context={{order:id}}>{t.names["M11-S09"]}</TaskLink>}
   </div>
   <div className={styles.actions}><button className={workspace.primaryAction} type="button" disabled={busy||detail.status!=="REQUESTED"} onClick={()=>void post("orders/"+id+"/accept",{}).then(ok=>{if(ok)void load(id);})}><Check {...I}/>{t.accept}</button></div>
   <div className={styles.grid}><Field id="lo-cr" label={t.cancelReason} value={cancel} onChange={setCancel}/></div>
   <div className={styles.actions}><button type="button" disabled={busy||!reason.test(cancel)} onClick={()=>void post("orders/"+id+"/cancel",{reasonCode:cancel}).then(ok=>{if(ok)void load(id);})}><X {...I}/>{t.cancel}</button></div></div>}
 </>;
}
function Request({t,get,post,busy,setNotice}:Props){
 const [f,setF]=useState({patient:"",encounter:"",priority:"ROUTINE",tests:"",indication:"",constraints:""});
 const [catalog,setCatalog]=useState<Row[]|null>(null);
 useEffect(()=>{void get<{versions:Row[]}>("config/TEST").then(r=>setCatalog(r?r.versions.filter(v=>v.status==="ACTIVE"&&Array.isArray(v.requiredAnalytes)&&v.requiredAnalytes.length>0):null));},[get]);
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 const submit=()=>{
  const list=codes(f.tests);
  if(!uuid.test(f.patient)||!uuid.test(f.encounter)||!list.length||new Set(list).size!==list.length){setNotice(t.invalid);return;}
  void post("orders",{patientId:f.patient.toLowerCase(),encounterId:f.encounter.toLowerCase(),priority:f.priority,tests:list,...(f.indication.trim()?{indication:f.indication.trim()}:{}),...(f.constraints.trim()?{collectionConstraints:f.constraints.trim()}:{})});
 };
 return <>
  <div className={styles.panel}><h2>{t.activeTests}</h2>{!catalog?<UnreadList/>:catalog.length===0?<StateMessage kind="empty" message={t.none}/>:<ul>{catalog.map(c=><li key={s(c.configId)}>{s(c.testCode)} · {s(c.display)} · {t.panelRequired}: {(c.requiredAnalytes as string[]).join(", ")}</li>)}</ul>}</div>
  <div className={styles.panel}><div className={styles.grid}>
   <Field id="lr-pat" label={t.patient} value={f.patient} onChange={set("patient")}/>
   <Field id="lr-enc" label={t.encounter} value={f.encounter} onChange={set("encounter")}/>
   <label className={styles.field} htmlFor="lr-pri">{t.priority}<select id="lr-pri" value={f.priority} onChange={e=>set("priority")(e.target.value)}>{PRIORITIES.map(x=><option key={x} value={x}>{stateLabel(x,langOf(t))}</option>)}</select></label>
   <Field id="lr-tests" label={t.testsHint} value={f.tests} onChange={set("tests")}/>
   <Field id="lr-ind" label={t.indication} value={f.indication} onChange={set("indication")}/>
   <Field id="lr-con" label={t.constraints} value={f.constraints} onChange={set("constraints")}/></div>
   <div className={styles.actions}><button className={workspace.primaryAction} type="button" disabled={busy} onClick={submit}><Send {...I}/>{t.submit}</button></div></div>
 </>;
}
function useOrder(get:Props["get"],screen:Screen){
 const [orderId,assignOrderId]=useState("");const [order,setOrder]=useState<Row|null>(null);const [context,setContext]=useState<LabContext|null>(null);const request=useRef(0),handedContext=useRef<LabContext|null>(null);
 const load=useCallback(async(id?:string)=>{const value=(id??orderId).toLowerCase();if(!uuid.test(value))return false;const ticket=++request.current;setOrder(null);const d=await get<Row>("orders/"+value);if(ticket!==request.current)return false;if(!d||s(d.orderId)!==value)return false;setOrder(d);handedContext.current=null;return true;},[get,orderId]);
 const setOrderId=(value:string)=>{handedContext.current=null;request.current++;setOrder(null);assignOrderId(value);};
 useEffect(()=>{handedContext.current=takeLabTask(screen)??handedContext.current;const handed=handedContext.current;if(handed){setContext(handed);assignOrderId(handed.order);void load(handed.order);}return()=>{request.current++;};},[get,screen]);
 return {orderId,setOrderId,order,load,context};
}
function Collection({t,get,post,busy,setNotice}:Props){
 const {orderId,setOrderId,order,load}=useOrder(get,"M11-S03");
 const [spec,setSpec]=useState("");const [ids,setIds]=useState("");const [rb,setRb]=useState("");const [cont,setCont]=useState("");const [at,setAt]=useState(localNow);
 const specimens=((order?.specimens??[]) as Row[]).filter(x=>x.status==="AWAITING_COLLECTION");
 const chosen=specimens.find(x=>s(x.specimenId)===spec);
 const submit=()=>{
  const list=codes(ids);
  if(!chosen||list.length<2||new Set(list).size!==list.length||!/^LAB[A-HJ-NP-Z2-9]{10}$/.test(rb)||!cont.trim()||Number.isNaN(Date.parse(at))){setNotice(t.invalid);return;}
  void post("specimens/"+spec+"/collect",{identifiersVerified:list,labelReadback:rb,containerCode:cont.trim(),collectedAt:new Date(at).toISOString()}).then(ok=>{if(ok)void load();});
 };
 return <><TaskReturn t={t} order={orderId}/><div className={styles.panel}><div className={styles.grid}>
   <Field id="lc-ord" label={t.order} value={orderId} onChange={value=>{setOrderId(value);setSpec("");setIds("");setRb("");setCont("");}}/></div>
  <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.load}</button></div>
  <Table head={[t.accession,t.type,t.status]} idKey={t.select} selected={specimens.findIndex(x=>s(x.specimenId)===spec)} pick={i=>setSpec(s(specimens[i].specimenId))} empty={t.empty} rows={!order?undefined:specimens.map(x=>[s(x.accessionNo),s(x.specimenTypeCode),stateLabel(x.status,langOf(t))])}/>
  <div className={styles.grid}><Field id="lc-ids" label={t.identifiers} value={ids} onChange={setIds}/><Field id="lc-rb" label={t.readback} value={rb} onChange={setRb}/>
   <Field id="lc-cont" label={t.container} value={cont} onChange={setCont}/><Field id="lc-at" type="datetime-local" label={t.collectedAt} value={at} onChange={setAt}/></div>
  <p>{t.labelNote}</p>
  <div className={styles.actions}><button className={workspace.primaryAction} type="button" disabled={busy||!chosen} onClick={submit}><TestTube {...I}/>{t.collect}</button></div></div>{order&&<div className={workspace.links}><TaskLink screen="M11-S04" context={{order:orderId}}>{t.names["M11-S04"]}</TaskLink></div>}</>;
}
function Receipt({t,get,post,busy,setNotice}:Props){
 const {orderId,setOrderId,order,load}=useOrder(get,"M11-S04");
 const [spec,setSpec]=useState("");const [rb,setRb]=useState("");const [ok,setOk]=useState(false);const [why,setWhy]=useState("");const [note,setNote]=useState("");
 const [reasons,setReasons]=useState<Row[]>([]),[reasonsRead,setReasonsRead]=useState(false);
 useEffect(()=>{void get<{versions:Row[]}>("config/REJECTION_REASON").then(r=>{setReasons(r?r.versions.filter(v=>v.status==="ACTIVE"):[]);setReasonsRead(!!r);});},[get]);
 const specimens=((order?.specimens??[]) as Row[]).filter(x=>x.status==="COLLECTED");
 const chosen=specimens.some(row=>s(row.specimenId)===spec);
 return <><TaskReturn t={t} order={orderId}/><div className={styles.panel}><div className={styles.grid}><Field id="lp-ord" label={t.order} value={orderId} onChange={value=>{setOrderId(value);setSpec("");setRb("");setOk(false);setWhy("");setNote("");}}/></div>
  <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.load}</button></div>
  <Table head={[t.accession,t.type,t.status]} idKey={t.select} selected={specimens.findIndex(x=>s(x.specimenId)===spec)} pick={i=>setSpec(s(specimens[i].specimenId))} empty={t.empty} rows={!order?undefined:specimens.map(x=>[s(x.accessionNo),s(x.specimenTypeCode),stateLabel(x.status,langOf(t))])}/>
  <div className={styles.grid}><Field id="lp-rb" label={t.readback} value={rb} onChange={setRb}/>
   <label className={styles.field} htmlFor="lp-ok"><span>{t.condition}</span><input id="lp-ok" type="checkbox" checked={ok} onChange={e=>setOk(e.target.checked)}/></label>
   <label className={styles.field} htmlFor="lp-why">{t.rejectReason}<select id="lp-why" value={why} disabled={!reasons.length} onChange={e=>setWhy(e.target.value)}><option value="">—</option>{reasons.map(r=><option key={s(r.configId)} value={s(r.reasonCode)}>{s(r.display)}</option>)}</select></label>
   <Field id="lp-note" label={t.note} value={note} onChange={setNote}/></div>
  {reasonsRead&&!reasons.length&&<StateMessage kind="empty" message={t.noReasons}/>}
  <div className={styles.actions}>
   <button className={workspace.primaryAction} type="button" disabled={busy||!chosen||!ok} onClick={()=>void post("specimens/"+spec+"/receive",{labelReadback:rb,conditionAcceptable:true}).then(d=>{if(d)void load();})}><PackageCheck {...I}/>{t.receive}</button>
   <button type="button" disabled={busy||!chosen||!why} onClick={()=>{if(!reason.test(why)){setNotice(t.invalid);return;}void post("specimens/"+spec+"/reject",{reasonCode:why,...(note.trim()?{note:note.trim()}:{})}).then(d=>{if(d)void load();});}}><PackageX {...I}/>{t.reject}</button></div></div>{order&&<div className={workspace.links}><TaskLink screen="M11-S05" context={{order:orderId}}>{t.names["M11-S05"]}</TaskLink><TaskLink screen="M11-S03" context={{order:orderId}}>{t.names["M11-S03"]}</TaskLink></div>}</>;
}
function Worklist({t,get}:{t:T;get:Props["get"]}){
 const [rows,setRows]=useState<Row[]>([]),[read,setRead]=useState(false);const [sel,setSel]=useState(-1);const context=useRef<LabContext|null>(null);const sequence=useRef(0);
 const load=useCallback(async()=>{const request=++sequence.current;setRows([]);setRead(false);setSel(-1);const r=await get<{specimens:Row[]}>("worklist");if(request===sequence.current&&r&&Array.isArray(r.specimens)){setRows(r.specimens);setRead(true);if(context.current)setSel(r.specimens.findIndex(row=>s(row.orderId)===context.current?.order));}},[get]);
 useEffect(()=>{context.current=takeLabTask("M11-S05")??context.current;void load();return()=>{sequence.current++;};},[load]);
 return <><TaskReturn t={t} order={context.current?.order}/><div className={styles.panel}><h2>{t.worklist}</h2>
  <Table head={[t.accession,t.type,t.priority,t.status]} idKey={t.select} selected={sel} pick={setSel} empty={t.empty} rows={!read?undefined:rows.map(r=>[s(r.accessionNo),s(r.specimenTypeCode),stateLabel(r.priority,langOf(t)),stateLabel(r.orderStatus,langOf(t))])}/>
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
 const valid=()=>order&&s(order.orderId)===orderId.toLowerCase()&&((order.specimens??[]) as Row[]).some(row=>s(row.specimenId)===spec)&&uuid.test(spec)&&f.test.trim()&&analytes.includes(f.analyte.trim())&&f.value.trim()&&!Number.isNaN(Date.parse(f.at))&&(f.kind==="TEXT"||f.unit.trim());
 return <><TaskReturn t={t} order={orderId}/>
  <div className={styles.panel}><div className={styles.grid}><Field id="le-ord" label={t.order} value={orderId} onChange={value=>{handedContext.current=null;sequence.current++;setOrderId(value);setOrder(null);setResults([]);setSel(-1);setSpec("");}}/><Field id="le-spec" label={t.specimen+" UUID"} value={spec} onChange={setSpec}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.load}</button></div></div>
  <div className={styles.panel}><div className={styles.grid}>
   <label className={styles.field} htmlFor="le-test">{t.test}<select id="le-test" value={f.test} onChange={e=>setF({...f,test:e.target.value,analyte:""})}><option value="">—</option>{((order?.tests??[]) as string[]).map(x=><option key={x}>{x}</option>)}</select></label>
   <label className={styles.field} htmlFor="le-an">{t.analyte}<select id="le-an" value={f.analyte} disabled={!analytes.length} onChange={e=>set("analyte")(e.target.value)}>
    <option value="">—</option>{analytes.map(code=><option key={code}>{code}</option>)}</select></label>
   <label className={styles.field} htmlFor="le-kind">{t.kind}<select id="le-kind" value={f.kind} onChange={e=>set("kind")(e.target.value)}><option value="QUANTITY">{stateLabel("QUANTITY",langOf(t))}</option><option value="TEXT">{stateLabel("TEXT",langOf(t))}</option><option value="NOT_PERFORMED">{t.notPerformed}</option></select></label>
   <Field id="le-val" label={t.value} value={f.value} onChange={set("value")}/>
   <Field id="le-unit" label={t.unit} value={f.unit} onChange={set("unit")}/>
   <Field id="le-meth" label={t.method} value={f.method} onChange={set("method")}/>
   <Field id="le-at" type="datetime-local" label={t.observed} value={f.at} onChange={set("at")}/></div>
   <div className={styles.actions}>
    <button className={workspace.primaryAction} type="button" disabled={busy} onClick={()=>{if(!valid()){setNotice(t.invalid);return;}void post("specimens/"+spec+"/results",body()).then(ok=>{if(ok)void load();});}}><Send {...I}/>{t.enter}</button>
    <button type="button" disabled={busy||sel<0||results[sel]?.status!=="ENTERED"} onClick={()=>{if(!valid()){setNotice(t.invalid);return;}void post("results/"+s(results[sel].resultId)+"/supersede",body()).then(ok=>{if(ok)void load();});}}><Pencil {...I}/>{t.correct}</button></div></div>
  <ResultsTable t={t} read={!!order} results={results} sel={sel} setSel={setSel}/>
  {order&&<div className={workspace.links}><TaskLink screen="M11-S05" context={{order:orderId}}>{t.names["M11-S05"]}</TaskLink><TaskLink screen="M11-S07" context={{order:orderId}}>{t.names["M11-S07"]}</TaskLink></div>}
 </>;
}
function ResultsTable({t,read,results,sel,setSel}:{t:T;read:boolean;results:Row[];sel:number;setSel:(i:number)=>void}){
 return <div className={styles.panel}><h2>{t.results}</h2>
  <Table head={[t.test,t.analyte,t.value,t.unit,t.interp,t.source,t.status]} idKey={t.select} selected={sel} pick={setSel} empty={t.empty}
   rows={!read?undefined:results.map(r=>[s(r.testCode),s(r.analyteCode),(r.valueKind==="NOT_PERFORMED"?t.notPerformed+": ":"")+s(r.valueNumeric??r.valueText),s(r.unit),s(r.interpretation)==="NOT_EVALUATED"?t.notEvaluated:flag(s(r.interpretation)),stateLabel(r.sourceSystem||r.source,langOf(t)),stateLabel(r.status,langOf(t))])}/>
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
 return <><TaskReturn t={t} order={orderId}/>
  <div className={styles.panel}><div className={styles.grid}><Field id="lv-ord" label={t.order} value={orderId} onChange={value=>{handedContext.current=null;sequence.current++;setOrderId(value);setOrder(null);setResults([]);setSel(-1);setNote("");setM31({id:"",version:"",digest:""});}}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.load}</button></div></div>
  <ResultsTable t={t} read={!!order} results={results} sel={sel} setSel={setSel}/>
  {order&&<Table head={[t.test,"v",t.panelRequired,t.panelPending]} empty={t.panelMissing}
   rows={panels.map(p=>[s(p.testCode),s(p.version),Array.isArray(p.requiredAnalytes)?p.requiredAnalytes.join(", "):t.panelMissing,
    Array.isArray(p.requiredAnalytes)&&Array.isArray(p.missingAnalytes)?p.missingAnalytes.join(", ")||"—":t.panelMissing])}/>}
  <div className={styles.panel}><div className={styles.grid}><Field id="lv-note" label={t.returnNote} value={note} onChange={setNote}/></div>
   <div className={styles.actions}>
    <button className={workspace.primaryAction} type="button" disabled={busy||!isEntered} onClick={()=>void post("results/"+rid+"/verifications",{decision:"VERIFIED"}).then(ok=>{if(ok)void load();})}><ShieldCheck {...I}/>{t.verify}</button>
    <button type="button" disabled={busy||!isEntered} onClick={()=>{if(!note.trim()){setNotice(t.invalid);return;}void post("results/"+rid+"/verifications",{decision:"RETURNED",note:note.trim()}).then(ok=>{if(ok)void load();});}}><Undo2 {...I}/>{t.returnIt}</button></div></div>
  <div className={styles.panel}><div className={styles.grid}><Field id="lv-m31" label={t.m31} value={m31.id} onChange={v=>setM31(x=>({...x,id:v}))}/><Field id="lv-m31v" label={t.m31v} value={m31.version} onChange={v=>setM31(x=>({...x,version:v}))}/><Field id="lv-m31d" label={t.m31d} value={m31.digest} onChange={v=>setM31(x=>({...x,digest:v}))}/></div>
   <div className={styles.actions}><button className={workspace.primaryAction} type="button" disabled={busy||order?.status!=="VERIFIED"||!panelReady||results.some(r=>r.status==="ENTERED")} onClick={()=>{if(m31.id.trim()&&(!uuid.test(m31.id.trim())||!/^\d+$/.test(m31.version)||!/^[0-9a-f]{64}$/.test(m31.digest.trim()))){setNotice(t.invalid);return;}void post("orders/"+orderId.toLowerCase()+"/report",link()).then(ok=>{if(ok)void load();});}}><FileCheck2 {...I}/>{t.release}</button></div></div>
  {order&&<div className={workspace.links}><TaskLink screen="M11-S06" context={{order:orderId}}>{t.names["M11-S06"]}</TaskLink><TaskLink screen="M11-S09" context={{order:orderId}}>{t.names["M11-S09"]}</TaskLink></div>}
 </>;
}
function Critical({t,get,post,busy,setNotice}:Props){
 const [rows,setRows]=useState<Row[]>([]),[read,setRead]=useState(false);const [sel,setSel]=useState(-1);const [method,setMethod]=useState("");const [outcome,setOutcome]=useState("");const [rb,setRb]=useState(false);const [note,setNote]=useState("");
 const load=useCallback(async()=>{const r=await get<{notifications:Row[]}>("critical/open");setRows(r?.notifications??[]);setRead(!!r);setSel(-1);},[get]);
 useEffect(()=>{void load();},[load]);
 const id=sel>=0?s(rows[sel]?.notificationId):"";
 return <>
  <div className={styles.panel}><h2>{t.critical}</h2>
   <Table head={[t.patient,t.interp,t.recipient,t.status,t.due,t.attempts]} idKey={t.select} selected={sel} pick={setSel} empty={t.empty}
    rows={!read?undefined:rows.map(r=>[s(r.patientId).slice(0,8),flag(s(r.interpretation)),s(r.recipientId).slice(0,8),stateLabel(r.status,langOf(t)),r.dueAt?showTime(String(r.dueAt)):"—",s(r.attempts)])}/>
   <p>{t.m37}</p><div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.load}</button>
    <button type="button" disabled={busy} onClick={()=>void post("critical/sweep",{}).then(ok=>{if(ok)void load();})}><BellRing {...I}/>{t.sweep}</button></div></div>
  <div className={styles.panel}><div className={styles.grid}><Field id="lk-m" label={t.method2} value={method} onChange={setMethod}/><Field id="lk-o" label={t.outcome} value={outcome} onChange={setOutcome}/>
   <label className={styles.field} htmlFor="lk-rb"><span>{t.readbackOk}</span><input id="lk-rb" type="checkbox" checked={rb} onChange={e=>setRb(e.target.checked)}/></label>
   <Field id="lk-n" label={t.note} value={note} onChange={setNote}/></div>
   <div className={styles.actions}>
    <button type="button" disabled={busy||sel<0} onClick={()=>{if(!reason.test(method)||!reason.test(outcome)){setNotice(t.invalid);return;}void post("critical/"+id+"/attempts",{methodCode:method,outcomeCode:outcome}).then(ok=>{if(ok)void load();});}}><PhoneCall {...I}/>{t.attempt}</button>
    <button className={workspace.primaryAction} type="button" disabled={busy||sel<0||!rb} onClick={()=>void post("critical/"+id+"/acknowledge",{readBackConfirmed:true,...(note.trim()?{note:note.trim()}:{})}).then(ok=>{if(ok)void load();})}><CheckCheck {...I}/>{t.ack}</button></div>
   <p>{t.noTimeout}</p></div>
 </>;
}
function ReportScreen({t,get,post,busy,setNotice}:Props){
 const [orderId,setOrderId]=useState("");const [reports,setReports]=useState<Row[]>([]),[read,setRead]=useState(false);const [results,setResults]=useState<Row[]>([]);const [sel,setSel]=useState(-1);
 const sequence=useRef(0),handedContext=useRef<LabContext|null>(null);
 useEffect(()=>{handedContext.current=takeLabTask("M11-S09")??handedContext.current;const context=handedContext.current;if(context){setOrderId(context.order);void load(context.order);}return()=>{sequence.current++;};},[]);
 const [f,setF]=useState({reason:"",note:"",test:"",analyte:"",kind:"QUANTITY",value:"",unit:"",at:localNow()});
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 const load=useCallback(async(initial?:string)=>{
  const id=(initial??orderId).toLowerCase();if(!uuid.test(id))return;const request=++sequence.current;setReports([]);setResults([]);setRead(false);setSel(-1);
  const r=await get<{reports:Row[]}>("orders/"+id+"/reports");if(request!==sequence.current||!r||!Array.isArray(r.reports))return;
  const x=await get<{results:Row[]}>("orders/"+id+"/results");if(request===sequence.current&&x&&Array.isArray(x.results)){setReports(r.reports);setRead(true);setResults(x.results.filter(y=>y.status==="VERIFIED"));handedContext.current=null;}
 },[get,orderId]);
 const latest=reports.length?reports[reports.length-1]:null;
 return <><TaskReturn t={t} order={orderId}/>
  <div className={styles.panel}><div className={styles.grid}><Field id="lm-ord" label={t.order} value={orderId} onChange={value=>{handedContext.current=null;sequence.current++;setOrderId(value);setReports([]);setResults([]);setRead(false);setSel(-1);}}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.load}</button></div></div>
  <div className={styles.panel}><h2>{t.reports}</h2>
   <Table head={["v",t.status,t.reasonCode,t.m31]} empty={t.empty} rows={!read?undefined:reports.map(r=>[s(r.reportVersion),r.releasedAt?showTime(String(r.releasedAt)):"—",s(r.amendmentReasonCode)||"—",s(r.m31DocumentId)?s(r.m31DocumentId).slice(0,8)+" v"+s(r.m31DocumentVersion):"—"])}/>
   <p>{t.original}</p></div>
  <div className={styles.panel}><h2>{t.results}</h2>
   <Table head={[t.test,t.analyte,t.value,t.unit,t.interp]} idKey={t.select} selected={sel} pick={setSel} empty={t.empty}
    rows={!read?undefined:results.map(r=>[s(r.testCode),s(r.analyteCode),(r.valueKind==="NOT_PERFORMED"?t.notPerformed+": ":"")+s(r.valueNumeric??r.valueText),s(r.unit),s(r.interpretation)==="NOT_EVALUATED"?t.notEvaluated:flag(s(r.interpretation))])}/>
   <div className={styles.grid}><Field id="lm-val" label={t.value} value={f.value} onChange={set("value")}/><Field id="lm-unit" label={t.unit} value={f.unit} onChange={set("unit")}/>
    <Field id="lm-rs" label={t.reasonCode} value={f.reason} onChange={set("reason")}/><Field id="lm-note" label={t.note} value={f.note} onChange={set("note")}/></div>
   <div className={styles.actions}>
    <button className={workspace.primaryAction} type="button" disabled={busy||sel<0} onClick={()=>{
      const r=results[sel];if(!reason.test(f.reason)||!f.value.trim()||(r.valueKind==="QUANTITY"&&!f.unit.trim())){setNotice(t.invalid);return;}
      void post("results/"+s(r.resultId)+"/amendments",{reasonCode:f.reason,testCode:s(r.testCode),analyteCode:s(r.analyteCode),valueKind:s(r.valueKind),value:f.value.trim(),observedAt:new Date().toISOString(),...(r.valueKind==="QUANTITY"?{unit:f.unit.trim()}:{})}).then(ok=>{if(ok)void load();});}}><FilePen {...I}/>{t.amendResult}</button>
    <button type="button" disabled={busy||!latest} onClick={()=>{if(!reason.test(f.reason)||!latest){setNotice(t.invalid);return;}void post("reports/"+s(latest.reportId)+"/amendments",{reasonCode:f.reason,...(f.note.trim()?{note:f.note.trim()}:{})}).then(ok=>{if(ok)void load();});}}><FilePen {...I}/>{t.amendReport}</button></div></div>
 </>;
}
