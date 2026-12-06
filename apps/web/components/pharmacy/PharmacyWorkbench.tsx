"use client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {isOutage,ListReadContext,UnreadList,useListReads} from "../app-shell/ListRead";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import Link from "next/link";
import {useCallback,useEffect,useRef,useState} from "react";
import type {ReactNode} from "react";
import {bff,uuid} from "../../lib/clinical-bff";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import styles from "./pharmacy.module.css";
import {PharmacySettings} from "./PharmacySettings";
import {CheckField,Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit/Form";
import actions from "../shared-pickers/actions.module.css";
import {ArrowLeftRight,ArrowRight,Check,CheckCheck,ClipboardCheck,FilePlus,HandHelping,KeyRound,Lock,LockOpen,MousePointerClick,Package,PackageCheck,PackagePlus,RefreshCw,RotateCw,Search,Send,ShieldCheck,TriangleAlert,Undo2,X} from "lucide-react";
const I={size:20,"aria-hidden":true} as const;
/**
 * M13 pharmacy screens S01-S07 (GATED BUILD, Issue #71: DO NOT ENABLE until the independent sign-off). Every action goes through /api/pharmacy/proxy, which answers
 * 503 module_not_authorized until enabled and authorised and 503 cell_not_integrated until a trusted origin exists; the screen then shows an unavailable state.
 * No clinical content is built in: controlled-medicine rules, limits, reason codes and checks come only from the server's governed configuration, which ships empty.
 * A reservation is never shown as authorization; a lost consume response shows "Outcome unknown" with a status lookup, not a new command (UI/UX v1.1).
 */
export type Screen="M13-S01"|"M13-S02"|"M13-S03"|"M13-S04"|"M13-S05"|"M13-S06"|"M13-S07";
type Locale="en"|"fr";
type Row=Record<string,unknown>;
const dict={
 en:{pick:"Select",chosen:"Selected record",fieldRequired:"Complete this field.",badQty:"Enter a quantity above zero, with at most four decimals.",orderSection:"Prescription and stock",subSection:"Substitution",prepSection:"Preparation and release",subWaiting:"Substitution waiting for approval",subReject:"Reject substitution",noChecks:"Your hospital has not set these codes yet. Ask an authorised person to add them under pharmacy settings.",checksLegend:"Preparation checks",ref:"Ref.",prescribed:"Prescribed",denial:"Reason for denial",witnessNeeded:"This product needs a witness.",evidenceTitle:"Selected exception",recorded:"Recorded details",proposedEvidence:"Evidence of the proposed outcome",newException:"Outcome and evidence",when:"Time",statusReason:"Reason for hold",note:"Decision note (optional)",newMovement:"Stock movement",language:"Language",warning:"This function is not yet enabled at your hospital. Controlled-medicine rules, limits, reason codes and checks are set by your hospital; until they are set, nothing can be dispensed here.",
  names:{"M13-S01":"Dispensing queue","M13-S02":"Dispensing workbench","M13-S03":"Clinical release review","M13-S04":"Dispensing handover","M13-S05":"Dispensing exceptions","M13-S06":"Medication stock and expiry","M13-S07":"Medication receipt return and adjustment"},
  states:{RESERVED:"Stock reserved",RELEASE_REQUESTED:"Release review pending",PREPARED:"Release review pending",CONSUME_PENDING:"Outcome unknown",AUTHORIZED:"Authorized for handover",DENIED:"Release denied",HANDED_OVER:"Handed over",RECONCILED:"Reconciled",RESERVATION_RELEASED:"Reservation released"} as Record<string,string>,
  patient:"Patient",prescription:"Authorized prescription",priority:"Priority",reservation:"Reservation and release status",backToQueue:"Back to the dispensing queue",open:"Open dispensing workbench",select:"Select",load:"Load",empty:"Nothing to show.",retryRead:"Try again",
  discard:"Discard unsaved changes for this record?",reviewLink:"Review release",handoverLink:"Continue to handover",exceptionsLink:"Review exceptions",stockLink:"Review stock",movementsLink:"Receipts and returns",queueIntro:"Select an authorised prescription to continue dispensing. The release and handover decisions remain with the responsible services.",refresh:"Refresh queue",order:"Prescription reference",quantity:"Quantity",unit:"Unit",location:"Location code",product:"Product code",batch:"Batch",expiry:"Expiry",substitution:"Approved substitution (optional)",reserve:"Reserve selected stock",fefo:"The server selects the earliest-expiring eligible batch. Reservation is not permission to dispense.",
  subProduct:"Substitute product code",subReason:"Substitution reason",subPropose:"Propose substitution",subId:"Substitution ID",subApprove:"Approve substitution (different person)",
  checks:"Preparation checks",prepare:"Record preparation checks",requestRelease:"Request clinical release",releaseReservation:"Release reservation",
  dispense:"Dispensing reference",orderVersion:"Order version",safety:"Safety review (revision)",ticketExpiry:"Ticket expiry",decision:"Current decision",consume:"Consume release authorization",lookup:"Look up status by dispense ID",unknown:"Outcome unknown: do not hand over and do not request another ticket. Look up the status or reconcile.",none:"None",
  durable:"Durable authorization",recipient:"Patient or recipient reference",recipientCheck:"Recipient check code",instructions:"Instructions given to the recipient",witness:"Witness reference (required for products configured as needing one)",occurred:"Handover time",handover:"Confirm physical handover",reconcile:"Reconcile (different person)",retry:"Retry confirmation to prescribing service",stop:"Stop requested: do not hand over. Handover may have occurred until reconciled; this does not recall medication.",
  kind:"Exception",evidence:"Actual handover evidence / stock discrepancy",outcome:"Reconciled outcome",pendingStop:"Stop confirmation pending",confirmedStop:"Stop confirmed",retryStop:"Retry stop confirmation",propose:"Submit reconciled outcome",resolve:"Confirm outcome (different person)",openDiscrepancy:"Record stock discrepancy",opened:"Opened",escalated:"Escalated",noClose:"Time alone never resolves an exception and never repeats a dispense.",
  available:"Available",reserved:"Reserved",onHand:"On hand",status:"Status",openBatch:"Open batch record",ledger:"Immutable stock ledger",reason:"Reason",quarantine:"Quarantine batch",quarantineRelease:"Release quarantine (different person)",recall:"Recall batch",newBatch:"Register batch",batchNo:"Batch number",
  movementType:"Movement type",source:"Source",reasonCode:"Reason code",approval:"Approval",submit:"Submit stock movement",approve:"Approve (different person)",rejectIt:"Reject",batchId:"Batch ID",types:{RECEIPT:"Receipt",RETURN:"Return",ADJUST_IN:"Adjustment in",ADJUST_OUT:"Adjustment out"} as Record<string,string>,
  invalid:"Check the entered values.",denied:"Action refused: ",ok:"The server accepted the action.",signin:"Hospital sign-in required.",forbidden:"Your role cannot access this.",dark:"The pharmacy module is not authorized in this deployment (Issue #71 sign-off pending). Nothing is available.",noCell:"No trusted pharmacy service is connected to this deployment."},
 fr:{pick:"Choisir",chosen:"Dossier choisi",fieldRequired:"Remplissez ce champ.",badQty:"Saisissez une quantité supérieure à zéro, avec quatre décimales au plus.",orderSection:"Prescription et stock",subSection:"Substitution",prepSection:"Préparation et libération",subWaiting:"Substitution en attente d'approbation",subReject:"Rejeter la substitution",noChecks:"Votre établissement n'a pas encore défini ces codes. Demandez à une personne autorisée de les ajouter dans les paramètres de la pharmacie.",checksLegend:"Contrôles de préparation",ref:"Réf.",prescribed:"Prescrit",denial:"Motif du refus",witnessNeeded:"Ce produit exige un témoin.",evidenceTitle:"Exception choisie",recorded:"Détails enregistrés",proposedEvidence:"Preuve du résultat proposé",newException:"Résultat et preuve",when:"Heure",statusReason:"Motif du blocage",note:"Note de décision (facultatif)",newMovement:"Mouvement de stock",language:"Langue",warning:"Cette fonction n'est pas encore activée dans votre établissement. Les règles des médicaments contrôlés, les limites, les codes de motif et les contrôles sont définis par votre établissement ; tant qu'ils ne le sont pas, aucune dispensation n'est possible ici.",
  names:{"M13-S01":"File de dispensation","M13-S02":"Poste de dispensation","M13-S03":"Revue clinique de libération","M13-S04":"Remise de la dispensation","M13-S05":"Exceptions de dispensation","M13-S06":"Stock de médicaments et péremption","M13-S07":"Réception, retour et ajustement de médicaments"},
  states:{RESERVED:"Stock réservé",RELEASE_REQUESTED:"Revue de libération en attente",PREPARED:"Revue de libération en attente",CONSUME_PENDING:"Résultat inconnu",AUTHORIZED:"Autorisé pour la remise",DENIED:"Libération refusée",HANDED_OVER:"Remis",RECONCILED:"Rapproché",RESERVATION_RELEASED:"Réservation libérée"} as Record<string,string>,
  patient:"Patient",prescription:"Prescription autorisée",priority:"Priorité",reservation:"État de la réservation et de la libération",backToQueue:"Retour à la file de dispensation",open:"Ouvrir le poste de dispensation",select:"Sélectionner",load:"Charger",empty:"Rien à afficher.",retryRead:"Réessayer",
  discard:"Abandonner les modifications non enregistrées de ce dossier ?",reviewLink:"Revoir la libération",handoverLink:"Continuer vers la remise",exceptionsLink:"Consulter les exceptions",stockLink:"Consulter le stock",movementsLink:"Réceptions et retours",queueIntro:"Sélectionnez une prescription autorisée pour poursuivre la dispensation. Les décisions de libération et de remise restent prises par les services responsables.",refresh:"Actualiser la file",order:"Référence de la prescription",quantity:"Quantité",unit:"Unité",location:"Code d'emplacement",product:"Code du produit",batch:"Lot",expiry:"Péremption",substitution:"Substitution approuvée (facultatif)",reserve:"Réserver le stock sélectionné",fefo:"Le serveur choisit le lot admissible qui périme en premier. La réservation n'est pas une autorisation de dispenser.",
  subProduct:"Code du produit de substitution",subReason:"Motif de la substitution",subPropose:"Proposer la substitution",subId:"Identifiant de la substitution",subApprove:"Approuver la substitution (autre personne)",
  checks:"Contrôles de préparation",prepare:"Enregistrer les contrôles de préparation",requestRelease:"Demander la libération clinique",releaseReservation:"Libérer la réservation",
  dispense:"Référence de dispensation",orderVersion:"Version de la prescription",safety:"Revue de sécurité (révision)",ticketExpiry:"Expiration du ticket",decision:"Décision actuelle",consume:"Consommer l'autorisation de libération",lookup:"Rechercher l'état par identifiant de dispensation",unknown:"Résultat inconnu : ne remettez pas et ne demandez pas d'autre ticket. Recherchez l'état ou effectuez le rapprochement.",none:"Aucune",
  durable:"Autorisation durable",recipient:"Référence du patient ou du destinataire",recipientCheck:"Code de vérification du destinataire",instructions:"Instructions données au destinataire",witness:"Référence du témoin (requise pour les produits ainsi configurés)",occurred:"Heure de la remise",handover:"Confirmer la remise physique",reconcile:"Rapprocher (autre personne)",retry:"Relancer la confirmation au service de prescription",stop:"Arrêt demandé : ne remettez pas. La remise a pu avoir lieu jusqu'au rapprochement ; ceci ne rappelle pas le médicament.",
  kind:"Exception",evidence:"Preuve de la remise réelle / écart de stock",outcome:"Résultat rapproché",pendingStop:"Confirmation de l’arrêt en attente",confirmedStop:"Arrêt confirmé",retryStop:"Réessayer la confirmation de l’arrêt",propose:"Soumettre le résultat rapproché",resolve:"Confirmer le résultat (autre personne)",openDiscrepancy:"Enregistrer un écart de stock",opened:"Ouverte",escalated:"Escaladée",noClose:"Le temps seul ne résout jamais une exception et ne répète jamais une dispensation.",
  available:"Disponible",reserved:"Réservé",onHand:"En stock",status:"État",openBatch:"Ouvrir la fiche du lot",ledger:"Registre de stock immuable",reason:"Motif",quarantine:"Mettre le lot en quarantaine",quarantineRelease:"Lever la quarantaine (autre personne)",recall:"Rappeler le lot",newBatch:"Enregistrer un lot",batchNo:"Numéro de lot",
  movementType:"Type de mouvement",source:"Source",reasonCode:"Code du motif",approval:"Approbation",submit:"Soumettre le mouvement de stock",approve:"Approuver (autre personne)",rejectIt:"Rejeter",batchId:"Identifiant du lot",types:{RECEIPT:"Réception",RETURN:"Retour",ADJUST_IN:"Ajustement positif",ADJUST_OUT:"Ajustement négatif"} as Record<string,string>,
  invalid:"Vérifiez les valeurs saisies.",denied:"Action refusée : ",ok:"Action acceptée par le serveur.",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",dark:"Le module de pharmacie n'est pas autorisé dans ce déploiement (validation Issue #71 en attente). Rien n'est disponible.",noCell:"Aucun service de pharmacie de confiance n'est connecté à ce déploiement."},
};
type T=(typeof dict)["en"];
type Props={t:T;get:<X,>(route:string)=>Promise<X|null>;post:(route:string,body:Record<string,unknown>)=>Promise<boolean>;busy:boolean;setNotice:(s:string)=>void};
const s=(v:unknown)=>v==null?"":String(v);
const qty=/^[0-9]{1,14}([.][0-9]{1,4})?$/;
// Worklist > record hand-off: the selected order is held in memory for one read across the client-side navigation to S02.
// It never goes in the URL or in browser storage (no patient-linked identifiers in URLs, logs or storage); a reload starts empty.
type Handoff={order:string;product:string;quantity:string;unit:string};
let handoff:Handoff|null=null;
function stashOrder(r:Row){handoff={order:s(r.orderRef),product:s(r.productCode),quantity:s(r.quantity),unit:s(r.unit)};}
function takeOrder():Handoff|null{const h=handoff;handoff=null;return h&&uuid.test(h.order)?h:null;}
let dispenseHandoff:{id:string;at:number}|null=null;
function stashDispense(value:unknown){const id=s(value);dispenseHandoff=uuid.test(id)?{id:id.toLowerCase(),at:Date.now()}:null;}
function takeDispense(){const value=dispenseHandoff;dispenseHandoff=null;return value&&Date.now()-value.at<120000?value.id:"";}
const langOf=(t:unknown):"en"|"fr"=>t===(dict.fr as unknown)?"fr":"en";
const label=(t:T,v:unknown)=>t.states[s(v)]??stateLabel(s(v),langOf(t));
/** Now as a datetime-local value, so the time field shows the browser clock instead of a raw ISO string. */
const localNow=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
const langOfT=(t:unknown):Locale=>t===(dict.fr as unknown)?"fr":"en";
type Err=Record<string,string>;
type Option={value:string;label:string};
type InputProps={t:T;id:string;label:string;value:string;onChange:(v:string)=>void;required?:boolean;error?:string;hint?:string;type?:string;list?:string[]};
function Input({t,id,label:text,value,onChange,required,error,hint,type,list}:InputProps){
 return <div><Field lang={langOfT(t)} label={text} required={required} error={error} hint={hint}><input id={id} type={type} value={value} list={list?id+"-list":undefined} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></Field>{list&&<datalist id={id+"-list"}>{list.map(v=><option key={v} value={v}/>)}</datalist>}</div>;
}
/** A list to pick from. options null means the list was not read: that is said, never shown as "none". A value outside the list stays selected. */
function Pick({t,id,label:text,value,onChange,options,required,error,hint}:{t:T;id:string;label:string;value:string;onChange:(v:string)=>void;options:Option[]|null;required?:boolean;error?:string;hint?:string}){
 return <div><Field lang={langOfT(t)} label={text} required={required} error={error} hint={options&&!options.length?t.empty:hint}>
  <select id={id} value={value} onChange={e=>onChange(e.target.value)}><option value="">{t.pick}</option>
   {value&&!options?.some(o=>o.value===value)&&<option value={value}>{t.chosen}</option>}
   {options?.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>{!options&&<UnreadList/>}</div>;
}
function useList(get:Props["get"],route:string){
 const [rows,setRows]=useState<Row[]|null>(null);const epoch=useRef(0);
 const load=useCallback(async()=>{const ticket=++epoch.current;const r=await get<Row[]>(route);if(ticket===epoch.current)setRows(Array.isArray(r)?r:null);},[get,route]);
 useEffect(()=>{setRows(null);void load();return()=>{epoch.current++;};},[load]);
 return [rows,load] as const;
}
/** Codes of the hospital's approved configuration; null while unread, empty when none is in use. */
function useCodes(get:Props["get"],kind:string,key:string):string[]|null{
 const [rows]=useList(get,"config/"+kind);
 if(!rows)return null;
 const body=rows.find(r=>r.status==="ACTIVE"&&r.configKey===key)?.body;
 try{const value=(typeof body==="string"?JSON.parse(body):body) as {codes?:unknown}|undefined;return Array.isArray(value?.codes)?value.codes.map(String):[];}catch{return null;}
}
const codeText=(t:T,code:unknown)=>stateLabel(s(code),langOfT(t));
const unique=(values:string[])=>[...new Set(values.filter(Boolean))];
/** Free-form recorded details as readable text, never as raw JSON. */
function details(v:unknown):string{
 if(typeof v==="string"){try{const parsed=JSON.parse(v);return parsed&&typeof parsed==="object"?details(parsed):v;}catch{return v;}}
 if(!v||typeof v!=="object")return s(v)||"—";
 return Object.entries(v as Row).filter(([k])=>k==="note"||k==="evidence").map(([,x])=>s(x)).join(" · ")||"—";
}
function useDispenseOptions(t:T,get:Props["get"]){
 const [rows,load]=useList(get,"dispenses");
 const patientName=usePatientNames(rows?.map(r=>s(r.patientRef))??[]);
 const options=rows?.map(r=>({value:s(r.dispenseId).toLowerCase(),label:[patientName(r.patientRef),s(r.productCode),s(r.quantity)+" "+s(r.unit),label(t,r.status),t.ref+" "+s(r.dispenseId).slice(0,8)].join(" · ")}))??null;
 return [options,load] as const;
}
function Table({head,rows,pick,selected,idKey,empty}:{head:string[];rows:ReactNode[][]|undefined;pick?:(i:number)=>void;selected?:number;idKey?:string;empty:string}){
 if(!rows)return <UnreadList/>;
 if(!rows.length)return <p role="status">{empty}</p>;
 return <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{pick&&<th scope="col">{idKey}</th>}{head.map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead>
  <tbody>{rows.map((r,i)=><tr key={i}>{pick&&<td><button type="button" aria-pressed={selected===i} onClick={()=>pick(i)}><MousePointerClick {...I}/>{idKey}</button></td>}{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table></div>;
}
export function PharmacyWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dict[lang] as T;
 const requestScope=useRef(screen),admissionDenied=useRef(false),pending=useRef(false);requestScope.current=screen;
 const [notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[blocked,setBlocked]=useState<""|"signin"|"forbidden"|"dark"|"nocell">("");
 const {value:reads,track,reset}=useListReads(),[attempt,setAttempt]=useState(0);
 useEffect(()=>{admissionDenied.current=false;setBlocked("");setNotice("");return()=>{admissionDenied.current=true;reset();};},[screen,reset]);
 const explain=useCallback((status:number,error:string)=>{
  if(status===401||status===403||error==="module_not_authorized"||error==="cell_not_integrated"){admissionDenied.current=true;handoff=null;dispenseHandoff=null;}
  if(error==="module_not_authorized"){setBlocked("dark");return;}
  if(error==="cell_not_integrated"){setBlocked("nocell");return;}
  if(status===401){setBlocked("signin");return;}
  if(status===403){setBlocked("forbidden");return;}
  setNotice(t.denied+serverMessage(error,lang));
 },[t.denied]);
 const get=useCallback(async<X,>(route:string):Promise<X|null>=>{
  const requested=screen;const r=await track(route,bff<X>("pharmacy","GET",route));
  if(requestScope.current!==requested||admissionDenied.current)return null;
  if(r.ok)return r.data;
  // An outage is a page state, not a refused action. A new attempt gives every list reader a new `get`, which reads again.
  if(r.error==="cell_not_integrated"||!isOutage({status:r.status,code:r.error}))explain(r.status,r.error);
  return null;
 },[explain,screen,track,attempt]);
 const post=async(route:string,body:Record<string,unknown>):Promise<boolean>=>{
  if(pending.current||admissionDenied.current)return false;pending.current=true;setBusy(true);setNotice("");
  try{
   const r=await bff<Row>("pharmacy","POST",route,{body});
   if(!r.ok){explain(r.status,r.error);return false;}
   if(!r.data||typeof r.data!=="object"){setNotice(t.denied+"invalid_response");return false;}
   setNotice(r.data.stopConfirmationStatus==="PENDING"?t.pendingStop:t.ok);return true;
  }finally{pending.current=false;setBusy(false);}
 };
 const num=screen.slice(4);
 const p:Props={t,get,post,busy,setNotice};
 return <main className={styles.root} lang={lang} data-testid={"pharmacy-"+screen}>
  <div className={styles.head}><div><h1>{t.names[screen]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.warning}</p>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {blocked==="dark"&&<div role="alert"><RefusalState kind="off"/></div>}
  {blocked==="nocell"&&<div role="alert"><RefusalState kind="setup"/></div>}
  {blocked==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {blocked==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {!blocked&&reads.failure&&isOutage(reads.failure)&&<div role="alert"><RefusalState status={reads.failure.status} code={reads.failure.code}>
   {num!=="S02"&&<button type="button" disabled={busy||reads.reading} onClick={()=>setAttempt(n=>n+1)}><RotateCw {...I}/>{t.retryRead}</button>}</RefusalState></div>}
  <ListReadContext.Provider value={reads}>{!blocked&&<fieldset key={screen} disabled={busy} className={styles.content}>
  {num==="S01"&&<Queue {...p}/>}
  {num==="S02"&&<Workbench {...p}/>}
  {num==="S03"&&<><Release {...p}/><PharmacySettings lang={lang} get={get} post={post} busy={busy} setNotice={setNotice}/></>}
  {num==="S04"&&<HandoverScreen {...p}/>}
  {num==="S05"&&<Exceptions {...p}/>}
  {num==="S06"&&<Stock {...p}/>}
  {num==="S07"&&<Movements {...p}/>}
  </fieldset>}</ListReadContext.Provider>
 </main>;
}
function Queue({t,get,busy}:Props){
 const [rows,setRows]=useState<Row[]|null>(null);
 const load=useCallback(async()=>{setRows(await get<Row[]>("queue"));},[get]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,!busy);
 const patientName=usePatientNames(rows?.map(r=>s(r.patientRef))??[]);
 return <><p className={styles.intro}>{t.queueIntro}</p><div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.refresh}</button><Link href={screenPath("M13-S06")}><Package {...I}/>{t.stockLink}</Link><Link href={screenPath("M13-S07")}><ArrowLeftRight {...I}/>{t.movementsLink}</Link></div><Table head={[t.patient,t.prescription,t.quantity,t.priority,t.reservation,""]} empty={t.empty} rows={rows?.map(r=>[orderName(r,patientName),s(r.productCode),s(r.quantity)+" "+s(r.unit),stateLabel(r.priority,langOf(t)),r.latestDispenseStatus?label(t,r.latestDispenseStatus):t.none,<Link key="o" href={screenPath("M13-S02")} onClick={()=>stashOrder(r)}><ArrowRight {...I}/>{t.open}</Link>])}/></>;
}
/** The name on the pharmacy order; orders fed before names were sent carry the reference, resolved as before. */
const orderName=(row:Row,fallback:(id:unknown)=>string)=>{const label=s(row.patientLabel);return label&&!uuid.test(label)?label:fallback(row.patientRef);};
const emptyOrderDraft=(order="")=>({order,product:"",quantity:"",unit:"",location:"",substitution:"",subProduct:"",subReason:"",subId:"",dispense:"",checks:""});
function Workbench({t,get,post,busy,setNotice}:Props){
 const lang=langOfT(t);
 const [f,setF]=useState(()=>emptyOrderDraft()),[errors,setErrors]=useState<Err>({});
 const [rows,setRows]=useState<Row[]|null>(null),[subs,setSubs]=useState<Row[]|null>(null);
 const orderRead=useRef(0),activeOrder=useRef("");
 const [queue]=useList(get,"queue");
 const [stock]=useList(get,"stock");
 const checks=useCodes(get,"PREPARATION_CHECKS","DEFAULT");
 const patientName=usePatientNames(queue?.map(r=>s(r.patientRef))??[]);
 // Changing prescription removes the previous record's actionable review links.
 const set=(k:keyof typeof f)=>(v:string)=>{
  setErrors(x=>({...x,[k]:""}));
  if(k==="order"){const normalized=v.toLowerCase();if(activeOrder.current===normalized){setF(x=>({...x,order:v}));return;}orderRead.current++;activeOrder.current=normalized;setRows(null);setSubs(null);setErrors({});setF(emptyOrderDraft(v));}
  else setF(x=>({...x,[k]:v}));
 };
 const load=useCallback(async()=>{
  const requested=f.order.toLowerCase();
  if(!uuid.test(requested)||activeOrder.current!==requested)return;
  const ticket=++orderRead.current;setRows(null);setSubs(null);
  const [r,substitutions]=await Promise.all([get<Row[]>("orders/"+requested+"/dispenses"),get<Row[]>("orders/"+requested+"/substitutions")]);
  if(ticket!==orderRead.current||activeOrder.current!==requested)return;
  if(Array.isArray(substitutions))setSubs(substitutions.filter(row=>row&&s(row.orderRef).toLowerCase()===requested));
  if(!r)return;
  // dispensesOf returns orderRef: a mismatched list cannot offer review links.
  if(!Array.isArray(r)||!r.every(row=>row&&s(row.orderRef).toLowerCase()===requested&&uuid.test(s(row.dispenseId)))){setNotice(t.invalid);return;}
  setRows(r);
 },[get,f.order,setNotice,t.invalid]);
 useEffect(()=>()=>{orderRead.current++;},[]);
 useEffect(()=>{const h=takeOrder();if(h){activeOrder.current=h.order.toLowerCase();setF(x=>({...x,...h}));}},[]);
 // A newly chosen or handed-over prescription reads its dispenses and substitutions without a second click.
 useEffect(()=>{void load();},[load]);
 const choose=(value:string)=>{
  set("order")(value);
  const row=queue?.find(r=>s(r.orderRef).toLowerCase()===value);
  if(row)setF(x=>({...x,order:value,product:s(row.productCode),quantity:s(row.quantity),unit:s(row.unit)}));
 };
 const check=(found:Err)=>{setErrors(found);if(Object.keys(found).length){setNotice(t.invalid);return false;}return true;};
 const missing=(keys:(keyof typeof f)[])=>Object.fromEntries(keys.filter(k=>!f[k].trim()).map(k=>[k,t.fieldRequired])) as Err;
 const done=(ok:boolean)=>{if(ok)void load();};
 const reserve=()=>{
  const found=missing(["order","product","quantity","unit","location"]);
  if(f.quantity&&!qty.test(f.quantity))found.quantity=t.badQty;
  if(!check(found)||!uuid.test(f.order))return;
  void post("dispenses",{orderRef:f.order.toLowerCase(),productCode:f.product.trim(),quantity:f.quantity,unit:f.unit.trim(),locationCode:f.location.trim(),substitutionId:f.substitution?f.substitution.toLowerCase():null}).then(done);
 };
 const act=(path:string,body:Record<string,unknown>={})=>{if(!uuid.test(f.dispense)){check({dispense:t.fieldRequired});return;}void post("dispenses/"+f.dispense.toLowerCase()+"/"+path,body).then(done);};
 const propose=()=>{
  const found=missing(["order","subProduct","subReason"]);if(f.subReason.trim()&&f.subReason.trim().length<3)found.subReason=t.fieldRequired;
  if(!check(found)||!uuid.test(f.order))return;
  void post("orders/"+f.order.toLowerCase()+"/substitutions",{substituteProductCode:f.subProduct.trim(),reason:f.subReason.trim()}).then(done);
 };
 const decide=(approve:boolean)=>{if(!uuid.test(f.subId)){check({subId:t.fieldRequired});return;}void post("substitutions/"+f.subId.toLowerCase()+"/decision",{approve}).then(done);};
 const selected=queue?.find(r=>s(r.orderRef).toLowerCase()===f.order.toLowerCase());
 const subOptions=(status:string)=>!f.order?[]:subs?.filter(r=>r.status===status).map(r=>({value:s(r.substitutionId),label:s(r.substituteProductCode)+" · "+s(r.reason)}))??null;
 const picked=f.checks.split(/\s+/).filter(Boolean);
 return <>
  <form className={"form-stack "+styles.panel} noValidate onSubmit={e=>{e.preventDefault();reserve();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.orderSection} columns={2}>
    <Pick t={t} id="pw-order" label={t.order} required error={errors.order} value={f.order.toLowerCase()} onChange={choose} options={queue?.map(r=>({value:s(r.orderRef).toLowerCase(),label:orderName(r,patientName)+" · "+s(r.productCode)+" · "+s(r.quantity)+" "+s(r.unit)}))??null} hint={selected?t.prescribed+": "+s(selected.quantity)+" "+s(selected.unit):undefined}/>
    <Input t={t} id="pw-product" label={t.product} required error={errors.product} value={f.product} onChange={set("product")}/>
    <Input t={t} id="pw-qty" label={t.quantity} required error={errors.quantity} value={f.quantity} onChange={set("quantity")}/>
    <Input t={t} id="pw-unit" label={t.unit} required error={errors.unit} value={f.unit} onChange={set("unit")}/>
    <Input t={t} id="pw-loc" label={t.location} required error={errors.location} value={f.location} onChange={set("location")} list={unique(stock?.filter(r=>s(r.productCode)===f.product).map(r=>s(r.locationCode))??[])}/>
    <Pick t={t} id="pw-sub" label={t.substitution} value={f.substitution} onChange={set("substitution")} options={subOptions("APPROVED")}/>
   </FormSection>
   <p className="form-note">{t.fefo}</p>
   <FormActions primary={t.reserve} icon={<PackageCheck {...I}/>} primaryClassName={styles.primaryAction} disabled={busy}
    secondary={<><button type="button" className={actions.secondary} disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.load}</button><Link href={screenPath("M13-S01")}>{t.backToQueue}</Link></>}/>
  </form>
  <form className={"form-stack "+styles.panel} noValidate onSubmit={e=>{e.preventDefault();propose();}}>
   <FormSection legend={t.subSection} columns={2}>
    <Input t={t} id="pw-subp" label={t.subProduct} required error={errors.subProduct} value={f.subProduct} onChange={set("subProduct")}/>
    <Input t={t} id="pw-subr" label={t.subReason} required error={errors.subReason} value={f.subReason} onChange={set("subReason")}/>
    <Pick t={t} id="pw-subi" label={t.subWaiting} error={errors.subId} value={f.subId} onChange={set("subId")} options={subOptions("PROPOSED")}/>
   </FormSection>
   <FormActions primary={t.subPropose} icon={<Send {...I}/>} primaryClassName={styles.primaryAction} disabled={busy}
    secondary={<><button type="button" className={actions.secondary} disabled={busy} onClick={()=>decide(true)}><Check {...I}/>{t.subApprove}</button><button type="button" className={actions.secondary} disabled={busy} onClick={()=>decide(false)}><X {...I}/>{t.subReject}</button></>}/>
  </form>
  {f.order&&<Table head={[t.dispense,t.product,t.batch,t.expiry,t.quantity,t.status]} empty={t.empty} rows={rows?.map(r=>[<Link key="review" href={screenPath("M13-S03")} onClick={()=>stashDispense(r.dispenseId)}><ShieldCheck {...I}/>{t.reviewLink}</Link>,s(r.productCode),s(r.batchNo)||"—",s(r.expiryDate)||"—",s(r.quantity)+" "+s(r.unit),label(t,r.status)])}/>}
  <form className={"form-stack "+styles.panel} noValidate onSubmit={e=>{e.preventDefault();act("release-request");}}>
   <FormSection legend={t.prepSection}>
    <Pick t={t} id="pw-disp" label={t.dispense} required error={errors.dispense} value={f.dispense} onChange={set("dispense")} options={!f.order?[]:rows?.map(r=>({value:s(r.dispenseId),label:s(r.productCode)+" · "+s(r.quantity)+" "+s(r.unit)+" · "+label(t,r.status)+" · "+t.ref+" "+s(r.dispenseId).slice(0,8)}))??null}/>
   </FormSection>
   <FormSection legend={t.checksLegend} columns={2}>
    {!checks?<UnreadList/>:!checks.length?<p role="status">{t.noChecks}</p>:checks.map(c=><CheckField key={c} lang={lang} label={codeText(t,c)} checked={picked.includes(c)} onChange={on=>set("checks")((on?[...picked,c]:picked.filter(x=>x!==c)).join(" "))}/>)}
   </FormSection>
   <FormActions primary={t.requestRelease} icon={<Send {...I}/>} primaryClassName={styles.primaryAction} disabled={busy}
    secondary={<><button type="button" className={actions.secondary} disabled={busy} onClick={()=>act("preparation",{checks:picked})}><ClipboardCheck {...I}/>{t.prepare}</button><button type="button" className={actions.secondary} disabled={busy} onClick={()=>act("reservation-release")}><Undo2 {...I}/>{t.releaseReservation}</button></>}/>
  </form>
 </>;
}
function useDispense(get:Props["get"]){
 const [id,setRawId]=useState(""),[d,setD]=useState<Row|null>(null);const epoch=useRef(0),active=useRef("");
 const setId=useCallback((value:string)=>{const normalized=value.toLowerCase();if(active.current===normalized)return;epoch.current++;active.current=normalized;setD(null);setRawId(normalized);},[]);
 useEffect(()=>{const reference=takeDispense();if(reference)setId(reference);},[setId]);
 const load=useCallback(async()=>{const requested=id.toLowerCase();if(!uuid.test(requested)||active.current!==requested)return;const ticket=++epoch.current;setD(null);const r=await get<Row>("dispenses/"+requested);if(ticket===epoch.current&&active.current===requested&&r&&s(r.dispenseId).toLowerCase()===requested)setD(r);},[get,id]);
 useEffect(()=>{void load();return()=>{epoch.current++;};},[load]);
 return {id:id.toLowerCase(),setId,d,load};
}
function Release({t,get,post,busy,setNotice}:Props){
 const {id,setId,d,load}=useDispense(get);
 const [options,reload]=useDispenseOptions(t,get);
 const patientName=usePatientNames([d?s(d.patientRef):""]);
 const tickets=(d?.tickets as Row[]|undefined)??[];const decision=((d?.decision as Row[]|undefined)??[])[0];
 const live=tickets.find(x=>x.status!=="EXPIRED")??tickets[0];
 const act=(path:string)=>{if(!uuid.test(id)){setNotice(t.invalid);return;}void post("dispenses/"+id+"/"+path,{}).then(()=>{void load();void reload();});};
 return <>
  <form className={"form-stack "+styles.panel} noValidate onSubmit={e=>{e.preventDefault();void load();void reload();}}>
   <Pick t={t} id="pr-id" label={t.dispense} value={id} onChange={setId} options={options}/>
   <div className={styles.actions}><button type="submit" className={actions.secondary} disabled={busy}><RefreshCw {...I}/>{t.load}</button></div></form>
  {d&&<div className={styles.panel}>
   <dl><dt>{t.dispense}</dt><dd>{t.ref} {s(d.dispenseId).slice(0,8)}</dd><dt>{t.patient}</dt><dd>{patientName(d.patientRef)}</dd><dt>{t.product}</dt><dd>{s(d.productCode)} · {s(d.quantity)} {s(d.unit)}</dd><dt>{t.batch}</dt><dd>{s(d.batchNo)||"—"} · {t.expiry} {s(d.expiryDate)||"—"}</dd><dt>{t.orderVersion}</dt><dd>{s(d.orderVersion)}</dd><dt>{t.safety}</dt><dd>{live?s(live.safetyRevision):t.none}</dd><dt>{t.ticketExpiry}</dt><dd>{live&&live.expiresAt?showTime(String(live.expiresAt)):t.none}</dd><dt>{t.decision}</dt><dd>{decision?label(t,decision.outcome):label(t,d.status)}</dd>{Boolean(decision?.denialCode)&&<><dt>{t.denial}</dt><dd>{codeText(t,decision?.denialCode)}</dd></>}</dl>
   <div className={styles.actions}><Link href={screenPath("M13-S01")}>{t.backToQueue}</Link>{["AUTHORIZED","HANDED_OVER"].includes(s(d.status))&&<Link href={screenPath("M13-S04")} onClick={()=>stashDispense(id)}><ArrowRight {...I}/>{t.handoverLink}</Link>}<Link href={screenPath("M13-S05")} onClick={()=>stashDispense(id)}><TriangleAlert {...I}/>{t.exceptionsLink}</Link></div>
   {d.status==="CONSUME_PENDING"&&<p role="alert">{t.unknown}</p>}
   {Boolean(d.stopRequested)&&<p role="alert">{t.stop}</p>}
   <div className={styles.actions}>
    {d.status==="CONSUME_PENDING"?<button type="button" disabled={busy} onClick={()=>act("status-lookup")}><Search {...I}/>{t.lookup}</button>
     :<button className={styles.primaryAction} type="button" disabled={busy||d.status!=="PREPARED"} onClick={()=>act("release-consumption")}><KeyRound {...I}/>{t.consume}</button>}</div></div>}
 </>;
}
function HandoverScreen({t,get,post,busy,setNotice}:Props){
 const lang=langOfT(t);
 const {id,setId,d,load}=useDispense(get);
 const [options,reload]=useDispenseOptions(t,get);
 const codes=useCodes(get,"RECIPIENT_CHECKS","DEFAULT");
 const patientName=usePatientNames([d?s(d.patientRef):""]);
 const [f,setF]=useState({recipient:"",check:"",quantity:"",witness:"",occurred:localNow()});const [ack,setAck]=useState(false),[errors,setErrors]=useState<Err>({});
 const set=(k:keyof typeof f)=>(v:string)=>{setErrors(x=>({...x,[k]:""}));setF(x=>({...x,[k]:v}));};
 useEffect(()=>{setF({recipient:"",check:"",quantity:"",witness:"",occurred:localNow()});setAck(false);setErrors({});},[id]);
 const decision=((d?.decision as Row[]|undefined)??[])[0];
 const witnessRequired=Boolean(d?.witnessRequired);
 const refresh=()=>{void load();void reload();};
 const confirm=()=>{
  const found:Err={};
  if(!f.recipient.trim())found.recipient=t.fieldRequired;
  if(!f.check.trim())found.check=t.fieldRequired;
  if(!qty.test(f.quantity))found.quantity=t.badQty;
  if(witnessRequired&&!f.witness)found.witness=t.witnessNeeded;else if(f.witness&&!uuid.test(f.witness))found.witness=t.invalid;
  if(Number.isNaN(Date.parse(f.occurred)))found.occurred=t.fieldRequired;
  if(!ack)found.ack=t.fieldRequired;
  setErrors(found);
  if(!uuid.test(id)||Object.keys(found).length){setNotice(t.invalid);return;}
  void post("dispenses/"+id+"/handover",{recipientRef:f.recipient.trim(),recipientCheckCode:f.check.trim(),quantity:f.quantity,instructionsAcknowledged:ack,witnessId:f.witness?f.witness.toLowerCase():null,occurredAt:new Date(f.occurred).toISOString()}).then(refresh);
 };
 return <>
  <div className={"form-stack "+styles.panel}><Pick t={t} id="ph-id" label={t.dispense} value={id} options={options} onChange={value=>{if(!(f.recipient||f.check||f.quantity||f.witness||ack)||window.confirm(t.discard))setId(value);}}/><div className={styles.actions}><button type="button" className={actions.secondary} disabled={busy} onClick={refresh}><RefreshCw {...I}/>{t.load}</button></div></div>
  {d&&<form className={"form-stack "+styles.panel} noValidate onSubmit={e=>{e.preventDefault();confirm();}}>
   <div className={styles.actions}><Link href={screenPath("M13-S01")}>{t.backToQueue}</Link><Link href={screenPath("M13-S05")} onClick={()=>stashDispense(id)}><TriangleAlert {...I}/>{t.exceptionsLink}</Link></div>
   <p>{patientName(d.patientRef)} · {s(d.productCode)} · {s(d.quantity)} {s(d.unit)} · {t.batch} {s(d.batchNo)||"—"}</p>
   <p>{t.durable}: {decision?.outcome==="AUTHORIZED"?t.states.AUTHORIZED:t.none} · {t.status}: {label(t,d.status)}</p>
   {Boolean(d.stopRequested)&&<p role="alert">{t.stop}</p>}
   <RequiredNote lang={lang}/>
   <FormSection legend={t.names["M13-S04"]} columns={2}>
    <Input t={t} id="ph-r" label={t.recipient} required error={errors.recipient} value={f.recipient} onChange={set("recipient")}/>
    <Pick t={t} id="ph-c" label={t.recipientCheck} required error={errors.check} value={f.check} onChange={set("check")} options={codes?.map(c=>({value:c,label:codeText(t,c)}))??null} hint={codes&&!codes.length?t.noChecks:undefined}/>
    <Input t={t} id="ph-q" label={t.quantity} required error={errors.quantity} value={f.quantity} onChange={set("quantity")} hint={t.prescribed+": "+s(d.quantity)+" "+s(d.unit)}/>
    <Input t={t} id="ph-w" label={t.witness} required={witnessRequired} error={errors.witness} value={f.witness} onChange={set("witness")}/>
    <Input t={t} id="ph-o" type="datetime-local" label={t.occurred} required error={errors.occurred} value={f.occurred} onChange={set("occurred")}/>
   </FormSection>
   <CheckField id="ph-a" lang={lang} label={t.instructions} required error={errors.ack} checked={ack} onChange={setAck}/>
   <FormActions primary={t.handover} icon={<HandHelping {...I}/>} primaryClassName={styles.primaryAction} disabled={busy||d.status!=="AUTHORIZED"||Boolean(d.stopRequested)}
    secondary={<><button type="button" className={actions.secondary} disabled={busy||d.status!=="HANDED_OVER"} onClick={()=>void post("dispenses/"+id+"/reconciliation",{}).then(refresh)}><CheckCheck {...I}/>{t.reconcile}</button>
     <button type="button" className={actions.secondary} disabled={busy||d.status!=="HANDED_OVER"} onClick={()=>void post("dispenses/"+id+"/handover-confirmation",{}).then(refresh)}><RotateCw {...I}/>{t.retry}</button></>}/></form>}
 </>;
}
function Exceptions({t,get,post,busy,setNotice}:Props){
 const [rows,setRows]=useState<Row[]|null>(null);const [sel,setSel]=useState(-1);const [outcome,setOutcome]=useState("HANDED_OVER");const [evidence,setEvidence]=useState("");const [disp,setDisp]=useState("");const [errors,setErrors]=useState<Err>({});
 const [options]=useDispenseOptions(t,get);
 useEffect(()=>{const reference=takeDispense();if(reference)setDisp(reference);},[]);
 const load=useCallback(async()=>{setRows(await get<Row[]>("exceptions"));setSel(-1);},[get]);
 useEffect(()=>{void load();},[load]);
 const selected=sel>=0?rows?.[sel]:undefined;
 const id=s(selected?.exceptionId);
 const retryStop=selected?.stopConfirmationStatus==="PENDING";
 const changeDispense=(value:string)=>{setErrors({});if(disp.toLowerCase()!==value.toLowerCase()){setEvidence("");setOutcome("HANDED_OVER");setSel(-1);}setDisp(value);};
 const pickException=(index:number)=>{if(index!==sel){setEvidence("");setOutcome("HANDED_OVER");setErrors({});}setSel(index);};
 const done=(ok:boolean)=>{if(ok){setEvidence("");void load();}};
 const check=(found:Err)=>{setErrors(found);if(Object.keys(found).length){setNotice(t.invalid);return false;}return true;};
 const evidenceError=():Err=>evidence.trim().length<3?{evidence:t.fieldRequired}:{};
 return <>
  <Table head={[t.kind,t.status,t.dispense,t.opened,t.escalated,t.outcome]} idKey={t.select} selected={sel} pick={pickException} empty={t.empty} rows={rows?.map(r=>[stateLabel(r.kind,langOf(t)),r.stopConfirmationStatus==="PENDING"?t.pendingStop:r.stopConfirmationStatus==="CONFIRMED"?t.confirmedStop:stateLabel(r.status,langOf(t)),t.ref+" "+s(r.dispenseId).slice(0,8),r.openedAt?showTime(String(r.openedAt)):"—",r.escalatedAt?showTime(String(r.escalatedAt)):"—",(r.proposedOutcome?stateLabel(r.proposedOutcome,langOf(t)):"—")])}/>
  {selected&&<div className={styles.panel}><h2>{t.evidenceTitle}</h2><dl><dt>{t.recorded}</dt><dd>{details(selected.evidence)}</dd><dt>{t.proposedEvidence}</dt><dd>{s(selected.proposedEvidence)||"—"}</dd></dl></div>}
  <form className={"form-stack "+styles.panel} noValidate onSubmit={e=>{e.preventDefault();if(!check(evidenceError()))return;void post("exceptions/"+id+"/proposal",{outcome,evidence:evidence.trim()}).then(done);}}>
   <FormSection legend={t.newException} columns={2}>
    <Field lang={langOfT(t)} label={t.outcome}><select id="pe-o" value={outcome} onChange={e=>setOutcome(e.target.value)}>{["HANDED_OVER","NOT_HANDED_OVER","NO_STOCK_EFFECT"].map(x=><option key={x} value={x}>{stateLabel(x,langOf(t))}</option>)}</select></Field>
    <Pick t={t} id="pe-d" label={t.dispense} error={errors.disp} value={disp} onChange={changeDispense} options={options}/>
    <Field lang={langOfT(t)} label={t.evidence} required error={errors.evidence} wide><textarea id="pe-e" rows={4} maxLength={1000} value={evidence} onChange={e=>setEvidence(e.target.value)}/></Field>
   </FormSection>
   <FormActions primary={t.propose} icon={<Send {...I}/>} primaryClassName={styles.primaryAction} disabled={busy||selected?.status!=="OPEN"}
    secondary={<><button type="button" className={actions.secondary} disabled={busy||(selected?.status!=="PROPOSED"&&!retryStop)} onClick={()=>void post("exceptions/"+id+"/resolution",{}).then(done)}><CheckCheck {...I}/>{retryStop?t.retryStop:t.resolve}</button>
     <button type="button" className={actions.secondary} disabled={busy} onClick={()=>{const found=evidenceError();if(!uuid.test(disp))found.disp=t.fieldRequired;if(!check(found))return;void post("exceptions",{dispenseId:disp.toLowerCase(),evidence:evidence.trim()}).then(done);}}><FilePlus {...I}/>{t.openDiscrepancy}</button></>}/>
   <p className="form-note">{t.noClose}</p></form>
 </>;
}
function Stock({t,get,post,busy,setNotice}:Props){
 const [rows,setRows]=useState<Row[]|null>(null);const [sel,setSel]=useState(-1);const [batch,setBatch]=useState<Row|null>(null);const [reasonText,setReason]=useState(""),[error,setError]=useState("");
 const load=useCallback(async()=>{batchRead.current++;setRows(await get<Row[]>("stock"));setSel(-1);setBatch(null);},[get]);
 useEffect(()=>{void load();},[load]);
 const batchRead=useRef(0);useEffect(()=>()=>{batchRead.current++;},[]);
 const open=async(i:number)=>{if(reasonText.trim()&&!window.confirm(t.discard))return;const ticket=++batchRead.current;setBatch(null);setReason("");setError("");setSel(i);const d=await get<Row>("batches/"+s(rows?.[i]?.batchId));if(ticket===batchRead.current&&d)setBatch(d);};
 const id=sel>=0?s(rows?.[sel]?.batchId):"";
 const done=(ok:boolean)=>{if(ok){setReason("");void load();}};
 const hold=(path:string)=>{if(reasonText.trim().length<3){setError(t.fieldRequired);setNotice(t.invalid);return;}setError("");void post("batches/"+id+"/"+path,{reason:reasonText.trim()}).then(done);};
 return <>
  <Table head={[t.product,t.batch,t.location,t.available,t.reserved,t.expiry,t.status]} idKey={t.openBatch} selected={sel} pick={i=>void open(i)} empty={t.empty}
   rows={rows?.map(r=>[s(r.productCode),s(r.batchNo),s(r.locationCode)||"—",s(r.available)||"0",s(r.reserved)||"0",s(r.expiryDate),stateLabel(r.status,langOf(t))])}/>
  {batch&&<div className={styles.panel}><h2>{s(batch.batchNo)}</h2>
   <dl><dt>{t.product}</dt><dd>{s(batch.productCode)}</dd><dt>{t.expiry}</dt><dd>{s(batch.expiryDate)}</dd><dt>{t.unit}</dt><dd>{s(batch.unit)}</dd><dt>{t.status}</dt><dd>{stateLabel(batch.status,langOf(t))}</dd>{Boolean(batch.statusReason)&&<><dt>{t.statusReason}</dt><dd>{s(batch.statusReason)}</dd></>}</dl>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();hold("quarantine");}}>
    <Input t={t} id="ps-r" label={t.reason} required error={error} value={reasonText} onChange={v=>{setError("");setReason(v);}}/>
    <FormActions primary={t.quarantine} icon={<Lock {...I}/>} primaryClassName={styles.primaryAction} disabled={busy}
     secondary={<><button type="button" className={actions.secondary} disabled={busy} onClick={()=>void post("batches/"+id+"/quarantine-release",{}).then(done)}><LockOpen {...I}/>{t.quarantineRelease}</button>
      <button type="button" className={actions.secondary} disabled={busy} onClick={()=>hold("recall")}><TriangleAlert {...I}/>{t.recall}</button></>}/></form>
   <h3>{t.ledger}</h3>
   <Table head={[t.movementType,t.location,t.onHand,t.reserved,t.when]} empty={t.empty} rows={((batch.ledger as Row[])??[]).map(r=>[stateLabel(r.entryType,langOf(t)),s(r.locationCode)||"—",s(r.onHandDelta),s(r.reservedDelta),r.createdAt?showTime(String(r.createdAt)):"—"])}/></div>}
 </>;
}
function Movements({t,get,post,busy,setNotice}:Props){
 const lang=langOfT(t);
 const [rows,setRows]=useState<Row[]|null>(null);const [sel,setSel]=useState(-1);const [note,setNote]=useState(""),[errors,setErrors]=useState<Err>({});
 const [f,setF]=useState({type:"RECEIPT",batch:"",location:"",quantity:"",source:"",reason:"",product:"",batchNo:"",expiry:"",unit:""});
 const set=(k:keyof typeof f)=>(v:string)=>{setErrors(x=>({...x,[k]:""}));setF(x=>({...x,[k]:v,...(k==="type"?{reason:""}:{})}));};
 const load=useCallback(async()=>{setRows(await get<Row[]>("movements"));setSel(-1);},[get]);
 useEffect(()=>{void load();},[load]);
 const [stock,reloadStock]=useList(get,"stock");
 const reasons=useCodes(get,"MOVEMENT_REASONS",f.type);
 const batches=stock?[...new Map<string,Option>(stock.map((r):[string,Option]=>[s(r.batchId).toLowerCase(),{value:s(r.batchId).toLowerCase(),label:s(r.productCode)+" · "+s(r.batchNo)+" · "+t.expiry+" "+s(r.expiryDate)}])).values()]:null;
 const id=sel>=0?s(rows?.[sel]?.movementId):"";
 const check=(keys:(keyof typeof f)[])=>{const found=Object.fromEntries(keys.filter(k=>!f[k].trim()).map(k=>[k,t.fieldRequired])) as Err;if(keys.includes("quantity")&&f.quantity&&!qty.test(f.quantity))found.quantity=t.badQty;setErrors(found);if(Object.keys(found).length){setNotice(t.invalid);return false;}return true;};
 const submit=()=>{if(!check(["batch","location","quantity","source","reason"])||!uuid.test(f.batch))return;
  void post("movements",{movementType:f.type,batchId:f.batch.toLowerCase(),locationCode:f.location.trim(),quantity:f.quantity,sourceRef:f.source.trim(),reasonCode:f.reason.trim()}).then(ok=>{if(ok){setF(x=>({...x,quantity:"",source:""}));void load();}});};
 const register=()=>{if(!check(["product","batchNo","expiry","unit"]))return;
  void post("batches",{productCode:f.product.trim(),batchNo:f.batchNo.trim(),expiryDate:f.expiry,unit:f.unit.trim()}).then(ok=>{if(ok){setF(x=>({...x,product:"",batchNo:"",expiry:"",unit:""}));void reloadStock();}});};
 const decide=(approve:boolean)=>void post("movements/"+id+"/decision",{approve,note:note.trim()||null}).then(ok=>{if(ok){setNote("");void load();void reloadStock();}});
 return <>
  <form className={"form-stack "+styles.panel} noValidate onSubmit={e=>{e.preventDefault();submit();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.newMovement} columns={2}>
    <Field lang={lang} label={t.movementType} required><select id="pm-t" value={f.type} onChange={e=>set("type")(e.target.value)}>{Object.entries(t.types).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>
    <Pick t={t} id="pm-b" label={t.batch} required error={errors.batch} value={f.batch} onChange={set("batch")} options={batches}/>
    <Input t={t} id="pm-l" label={t.location} required error={errors.location} value={f.location} onChange={set("location")} list={unique(stock?.map(r=>s(r.locationCode))??[])}/>
    <Input t={t} id="pm-q" label={t.quantity} required error={errors.quantity} value={f.quantity} onChange={set("quantity")}/>
    <Input t={t} id="pm-s" label={t.source} required error={errors.source} value={f.source} onChange={set("source")}/>
    <Pick t={t} id="pm-r" label={t.reasonCode} required error={errors.reason} value={f.reason} onChange={set("reason")} options={reasons?.map(c=>({value:c,label:codeText(t,c)}))??null} hint={reasons&&!reasons.length?t.noChecks:undefined}/>
   </FormSection>
   <FormActions primary={t.submit} icon={<Send {...I}/>} primaryClassName={styles.primaryAction} disabled={busy}/>
  </form>
  <form className={"form-stack "+styles.panel} noValidate onSubmit={e=>{e.preventDefault();register();}}>
   <FormSection legend={t.newBatch} columns={2}>
    <Input t={t} id="pm-p" label={t.product} required error={errors.product} value={f.product} onChange={set("product")} list={unique(stock?.map(r=>s(r.productCode))??[])}/>
    <Input t={t} id="pm-n" label={t.batchNo} required error={errors.batchNo} value={f.batchNo} onChange={set("batchNo")}/>
    <Input t={t} id="pm-e" type="date" label={t.expiry} required error={errors.expiry} value={f.expiry} onChange={set("expiry")}/>
    <Input t={t} id="pm-u" label={t.unit} required error={errors.unit} value={f.unit} onChange={set("unit")}/>
   </FormSection>
   <FormActions primary={t.newBatch} icon={<PackagePlus {...I}/>} primaryClassName={styles.primaryAction} disabled={busy}/>
  </form>
  <Table head={[t.movementType,t.product,t.batch,t.location,t.quantity,t.source,t.reason,t.approval]} idKey={t.select} selected={sel} pick={setSel} empty={t.empty} rows={rows?.map(r=>[t.types[s(r.movementType)]??s(r.movementType),s(r.productCode)||"—",s(r.batchNo)||"—",s(r.locationCode)||"—",s(r.quantity),s(r.sourceRef),codeText(t,r.reasonCode),stateLabel(r.status,langOf(t))])}/>
  <div className="form-stack"><Input t={t} id="pm-note" label={t.note} value={note} onChange={setNote}/>
   <div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy||sel<0} onClick={()=>decide(true)}><Check {...I}/>{t.approve}</button><button type="button" className={actions.secondary} disabled={busy||sel<0} onClick={()=>decide(false)}><X {...I}/>{t.rejectIt}</button></div></div>
 </>;
}
