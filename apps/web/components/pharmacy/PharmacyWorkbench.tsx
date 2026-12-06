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
import styles from "./pharmacy.module.css";
import {PharmacySettings} from "./PharmacySettings";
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
 en:{language:"Language",warning:"This function is not yet enabled at your hospital. Controlled-medicine rules, limits, reason codes and checks are set by your hospital; until they are set, nothing can be dispensed here.",
  names:{"M13-S01":"Dispensing queue","M13-S02":"Dispensing workbench","M13-S03":"Clinical release review","M13-S04":"Dispensing handover","M13-S05":"Dispensing exceptions","M13-S06":"Medication stock and expiry","M13-S07":"Medication receipt return and adjustment"},
  states:{RESERVED:"Stock reserved",RELEASE_REQUESTED:"Release review pending",PREPARED:"Release review pending",CONSUME_PENDING:"Outcome unknown",AUTHORIZED:"Authorized for handover",DENIED:"Release denied",HANDED_OVER:"Handed over",RECONCILED:"Reconciled",RESERVATION_RELEASED:"Reservation released"} as Record<string,string>,
  patient:"Patient",prescription:"Authorized prescription",priority:"Priority",reservation:"Reservation and release status",backToQueue:"Back to the dispensing queue",open:"Open dispensing workbench",select:"Select",load:"Load",empty:"Nothing to show.",retryRead:"Try again",
  discard:"Discard unsaved changes for this record?",reviewLink:"Review release",handoverLink:"Continue to handover",exceptionsLink:"Review exceptions",stockLink:"Review stock",movementsLink:"Receipts and returns",queueIntro:"Select an authorised prescription to continue dispensing. The release and handover decisions remain with the responsible services.",refresh:"Refresh queue",order:"Prescription reference",quantity:"Quantity",unit:"Unit",location:"Location code",product:"Product code",batch:"Batch",expiry:"Expiry",substitution:"Substitution approval ID (optional)",reserve:"Reserve selected stock",fefo:"The server selects the earliest-expiring eligible batch. Reservation is not permission to dispense.",
  subProduct:"Substitute product code",subReason:"Substitution reason",subPropose:"Propose substitution",subId:"Substitution ID",subApprove:"Approve substitution (different person)",
  checks:"Preparation checks (codes, space separated)",prepare:"Record preparation checks",requestRelease:"Request clinical release",releaseReservation:"Release reservation",
  dispense:"Dispensing reference",orderVersion:"Order version",safety:"Safety review (revision)",ticketExpiry:"Ticket expiry",decision:"Current decision",consume:"Consume release authorization",lookup:"Look up status by dispense ID",unknown:"Outcome unknown: do not hand over and do not request another ticket. Look up the status or reconcile.",none:"None",
  durable:"Durable authorization",recipient:"Patient or recipient reference",recipientCheck:"Recipient check code",instructions:"Instructions given to the recipient",witness:"Witness ID (required for products configured as needing one)",occurred:"Handover time",handover:"Confirm physical handover",reconcile:"Reconcile (different person)",retry:"Retry confirmation to prescribing service",stop:"Stop requested: do not hand over. Handover may have occurred until reconciled; this does not recall medication.",
  kind:"Exception",evidence:"Actual handover evidence / stock discrepancy",outcome:"Reconciled outcome",pendingStop:"Stop confirmation pending",confirmedStop:"Stop confirmed",retryStop:"Retry stop confirmation",propose:"Submit reconciled outcome",resolve:"Confirm outcome (different person)",openDiscrepancy:"Record stock discrepancy",opened:"Opened",escalated:"Escalated",noClose:"Time alone never resolves an exception and never repeats a dispense.",
  available:"Available",reserved:"Reserved",onHand:"On hand",status:"Status",openBatch:"Open batch record",ledger:"Immutable stock ledger",reason:"Reason",quarantine:"Quarantine batch",quarantineRelease:"Release quarantine (different person)",recall:"Recall batch",newBatch:"Register batch",batchNo:"Batch number",
  movementType:"Movement type",source:"Source",reasonCode:"Reason code",approval:"Approval",submit:"Submit stock movement",approve:"Approve (different person)",rejectIt:"Reject",batchId:"Batch ID",types:{RECEIPT:"Receipt",RETURN:"Return",ADJUST_IN:"Adjustment in",ADJUST_OUT:"Adjustment out"} as Record<string,string>,
  invalid:"Check the entered values.",denied:"Action refused: ",ok:"The server accepted the action.",signin:"Hospital sign-in required.",forbidden:"Your role cannot access this.",dark:"The pharmacy module is not authorized in this deployment (Issue #71 sign-off pending). Nothing is available.",noCell:"No trusted pharmacy service is connected to this deployment."},
 fr:{language:"Langue",warning:"Cette fonction n'est pas encore activée dans votre établissement. Les règles des médicaments contrôlés, les limites, les codes de motif et les contrôles sont définis par votre établissement ; tant qu'ils ne le sont pas, aucune dispensation n'est possible ici.",
  names:{"M13-S01":"File de dispensation","M13-S02":"Poste de dispensation","M13-S03":"Revue clinique de libération","M13-S04":"Remise de la dispensation","M13-S05":"Exceptions de dispensation","M13-S06":"Stock de médicaments et péremption","M13-S07":"Réception, retour et ajustement de médicaments"},
  states:{RESERVED:"Stock réservé",RELEASE_REQUESTED:"Revue de libération en attente",PREPARED:"Revue de libération en attente",CONSUME_PENDING:"Résultat inconnu",AUTHORIZED:"Autorisé pour la remise",DENIED:"Libération refusée",HANDED_OVER:"Remis",RECONCILED:"Rapproché",RESERVATION_RELEASED:"Réservation libérée"} as Record<string,string>,
  patient:"Patient",prescription:"Prescription autorisée",priority:"Priorité",reservation:"État de la réservation et de la libération",backToQueue:"Retour à la file de dispensation",open:"Ouvrir le poste de dispensation",select:"Sélectionner",load:"Charger",empty:"Rien à afficher.",retryRead:"Réessayer",
  discard:"Abandonner les modifications non enregistrées de ce dossier ?",reviewLink:"Revoir la libération",handoverLink:"Continuer vers la remise",exceptionsLink:"Consulter les exceptions",stockLink:"Consulter le stock",movementsLink:"Réceptions et retours",queueIntro:"Sélectionnez une prescription autorisée pour poursuivre la dispensation. Les décisions de libération et de remise restent prises par les services responsables.",refresh:"Actualiser la file",order:"Référence de la prescription",quantity:"Quantité",unit:"Unité",location:"Code d'emplacement",product:"Code du produit",batch:"Lot",expiry:"Péremption",substitution:"Identifiant de l'approbation de substitution (facultatif)",reserve:"Réserver le stock sélectionné",fefo:"Le serveur choisit le lot admissible qui périme en premier. La réservation n'est pas une autorisation de dispenser.",
  subProduct:"Code du produit de substitution",subReason:"Motif de la substitution",subPropose:"Proposer la substitution",subId:"Identifiant de la substitution",subApprove:"Approuver la substitution (autre personne)",
  checks:"Contrôles de préparation (codes séparés par des espaces)",prepare:"Enregistrer les contrôles de préparation",requestRelease:"Demander la libération clinique",releaseReservation:"Libérer la réservation",
  dispense:"Référence de dispensation",orderVersion:"Version de la prescription",safety:"Revue de sécurité (révision)",ticketExpiry:"Expiration du ticket",decision:"Décision actuelle",consume:"Consommer l'autorisation de libération",lookup:"Rechercher l'état par identifiant de dispensation",unknown:"Résultat inconnu : ne remettez pas et ne demandez pas d'autre ticket. Recherchez l'état ou effectuez le rapprochement.",none:"Aucune",
  durable:"Autorisation durable",recipient:"Référence du patient ou du destinataire",recipientCheck:"Code de vérification du destinataire",instructions:"Instructions données au destinataire",witness:"Identifiant du témoin (requis pour les produits ainsi configurés)",occurred:"Heure de la remise",handover:"Confirmer la remise physique",reconcile:"Rapprocher (autre personne)",retry:"Relancer la confirmation au service de prescription",stop:"Arrêt demandé : ne remettez pas. La remise a pu avoir lieu jusqu'au rapprochement ; ceci ne rappelle pas le médicament.",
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
function Field({id,label:text,value,onChange,type}:{id:string;label:string;value:string;onChange:(v:string)=>void;type?:string}){
 return <label className={styles.field} htmlFor={id}>{text}<input id={id} type={type} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></label>;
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
 return <><p className={styles.intro}>{t.queueIntro}</p><div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.refresh}</button><Link href={screenPath("M13-S06")}><Package {...I}/>{t.stockLink}</Link><Link href={screenPath("M13-S07")}><ArrowLeftRight {...I}/>{t.movementsLink}</Link></div><Table head={[t.patient,t.prescription,t.quantity,t.priority,t.reservation,""]} empty={t.empty} rows={rows?.map(r=>[s(r.patientLabel),s(r.productCode),s(r.quantity)+" "+s(r.unit),stateLabel(r.priority,langOf(t)),r.latestDispenseStatus?label(t,r.latestDispenseStatus):t.none,<Link key="o" href={screenPath("M13-S02")} onClick={()=>stashOrder(r)}><ArrowRight {...I}/>{t.open}</Link>])}/></>;
}
const emptyOrderDraft=(order="")=>({order,product:"",quantity:"",unit:"",location:"",substitution:"",subProduct:"",subReason:"",subId:"",dispense:"",checks:""});
function Workbench({t,get,post,busy,setNotice}:Props){
 const [f,setF]=useState(()=>emptyOrderDraft());
 const [rows,setRows]=useState<Row[]|null>(null);
 const orderRead=useRef(0),activeOrder=useRef("");
 // Changing prescription removes the previous record's actionable review links.
 const set=(k:keyof typeof f)=>(v:string)=>{
  if(k==="order"){const normalized=v.toLowerCase();if(activeOrder.current===normalized){setF(x=>({...x,order:v}));return;}orderRead.current++;activeOrder.current=normalized;setRows(null);setF(emptyOrderDraft(v));}
  else setF(x=>({...x,[k]:v}));
 };
 const load=useCallback(async()=>{
  const requested=f.order.toLowerCase();
  if(!uuid.test(requested)||activeOrder.current!==requested)return;
  const ticket=++orderRead.current;setRows(null);
  const r=await get<Row[]>("orders/"+requested+"/dispenses");
  if(ticket!==orderRead.current||activeOrder.current!==requested||!r)return;
  // dispensesOf returns orderRef: a mismatched list cannot offer review links.
  if(!Array.isArray(r)||!r.every(row=>row&&s(row.orderRef).toLowerCase()===requested&&uuid.test(s(row.dispenseId)))){setNotice(t.invalid);return;}
  setRows(r);
 },[get,f.order,setNotice,t.invalid]);
 useEffect(()=>()=>{orderRead.current++;},[]);
 const [handed,setHanded]=useState(false);
 useEffect(()=>{const h=takeOrder();if(h){activeOrder.current=h.order.toLowerCase();setF(x=>({...x,...h}));setHanded(true);}},[]);
 useEffect(()=>{if(handed){setHanded(false);void load();}},[handed,load]);
 const reserve=()=>{
  if(!uuid.test(f.order)||!f.product.trim()||!qty.test(f.quantity)||!f.unit.trim()||!f.location.trim()||(f.substitution&&!uuid.test(f.substitution))){setNotice(t.invalid);return;}
  void post("dispenses",{orderRef:f.order.toLowerCase(),productCode:f.product.trim(),quantity:f.quantity,unit:f.unit.trim(),locationCode:f.location.trim(),substitutionId:f.substitution?f.substitution.toLowerCase():null}).then(ok=>{if(ok)void load();});
 };
 const act=(path:string,body:Record<string,unknown>={})=>{if(!uuid.test(f.dispense)){setNotice(t.invalid);return;}void post("dispenses/"+f.dispense.toLowerCase()+"/"+path,body).then(ok=>{if(ok)void load();});};
 return <>
  <div className={styles.panel}><div className={styles.grid}>
   <Field id="pw-order" label={t.order} value={f.order} onChange={set("order")}/><Field id="pw-product" label={t.product} value={f.product} onChange={set("product")}/>
   <Field id="pw-qty" label={t.quantity} value={f.quantity} onChange={set("quantity")}/><Field id="pw-unit" label={t.unit} value={f.unit} onChange={set("unit")}/>
   <Field id="pw-loc" label={t.location} value={f.location} onChange={set("location")}/><Field id="pw-sub" label={t.substitution} value={f.substitution} onChange={set("substitution")}/></div>
   <p>{t.fefo}</p>
   <div className={styles.actions}><Link href={screenPath("M13-S01")}>{t.backToQueue}</Link><button className={styles.primaryAction} type="button" disabled={busy} onClick={reserve}><PackageCheck {...I}/>{t.reserve}</button><button type="button" disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.load}</button></div></div>
  <div className={styles.panel}><div className={styles.grid}>
   <Field id="pw-subp" label={t.subProduct} value={f.subProduct} onChange={set("subProduct")}/><Field id="pw-subr" label={t.subReason} value={f.subReason} onChange={set("subReason")}/><Field id="pw-subi" label={t.subId} value={f.subId} onChange={set("subId")}/></div>
   <div className={styles.actions}>
    <button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>{if(!uuid.test(f.order)||!f.subProduct.trim()||f.subReason.trim().length<3){setNotice(t.invalid);return;}void post("orders/"+f.order.toLowerCase()+"/substitutions",{substituteProductCode:f.subProduct.trim(),reason:f.subReason.trim()});}}><Send {...I}/>{t.subPropose}</button>
    <button type="button" disabled={busy} onClick={()=>{if(!uuid.test(f.subId)){setNotice(t.invalid);return;}void post("substitutions/"+f.subId.toLowerCase()+"/decision",{approve:true});}}><Check {...I}/>{t.subApprove}</button></div></div>
  <Table head={[t.dispense,t.product,t.batch,t.quantity,t.status]} empty={t.empty} rows={rows?.map(r=>[<Link key="review" href={screenPath("M13-S03")} onClick={()=>stashDispense(r.dispenseId)}><ShieldCheck {...I}/>{t.reviewLink}</Link>,s(r.productCode),s(r.batchId).slice(0,8),s(r.quantity)+" "+s(r.unit),label(t,r.status)])}/>
  <div className={styles.panel}><div className={styles.grid}><Field id="pw-disp" label={t.dispense} value={f.dispense} onChange={set("dispense")}/><Field id="pw-checks" label={t.checks} value={f.checks} onChange={set("checks")}/></div>
   <div className={styles.actions}>
    <button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>act("release-request")}><Send {...I}/>{t.requestRelease}</button>
    <button type="button" disabled={busy} onClick={()=>act("preparation",{checks:f.checks.split(/\s+/).filter(Boolean)})}><ClipboardCheck {...I}/>{t.prepare}</button>
    <button type="button" disabled={busy} onClick={()=>act("reservation-release")}><Undo2 {...I}/>{t.releaseReservation}</button></div></div>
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
 const tickets=(d?.tickets as Row[]|undefined)??[];const decision=((d?.decision as Row[]|undefined)??[])[0];
 const live=tickets.find(x=>x.status!=="EXPIRED")??tickets[0];
 const act=(path:string)=>{if(!uuid.test(id)){setNotice(t.invalid);return;}void post("dispenses/"+id+"/"+path,{}).then(()=>void load());};
 return <>
  <div className={styles.panel}><div className={styles.grid}><Field id="pr-id" label={t.dispense} value={id} onChange={setId}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.load}</button></div></div>
  {d&&<div className={styles.panel}>
   <dl><dt>{t.dispense}</dt><dd>{s(d.dispenseId)}</dd><dt>{t.orderVersion}</dt><dd>{s(d.orderVersion)}</dd><dt>{t.safety}</dt><dd>{live?s(live.safetyRevision):t.none}</dd><dt>{t.ticketExpiry}</dt><dd>{live&&live.expiresAt?showTime(String(live.expiresAt)):t.none}</dd><dt>{t.decision}</dt><dd>{decision?label(t,decision.outcome):label(t,d.status)}</dd></dl>
   <div className={styles.actions}><Link href={screenPath("M13-S01")}>{t.backToQueue}</Link>{["AUTHORIZED","HANDED_OVER"].includes(s(d.status))&&<Link href={screenPath("M13-S04")} onClick={()=>stashDispense(id)}><ArrowRight {...I}/>{t.handoverLink}</Link>}<Link href={screenPath("M13-S05")} onClick={()=>stashDispense(id)}><TriangleAlert {...I}/>{t.exceptionsLink}</Link></div>
   {d.status==="CONSUME_PENDING"&&<p role="alert">{t.unknown}</p>}
   {Boolean(d.stopRequested)&&<p role="alert">{t.stop}</p>}
   <div className={styles.actions}>
    {d.status==="CONSUME_PENDING"?<button type="button" disabled={busy} onClick={()=>act("status-lookup")}><Search {...I}/>{t.lookup}</button>
     :<button className={styles.primaryAction} type="button" disabled={busy||d.status!=="PREPARED"} onClick={()=>act("release-consumption")}><KeyRound {...I}/>{t.consume}</button>}</div></div>}
 </>;
}
function HandoverScreen({t,get,post,busy,setNotice}:Props){
 const {id,setId,d,load}=useDispense(get);
 const [f,setF]=useState({recipient:"",check:"",quantity:"",witness:"",occurred:localNow()});const [ack,setAck]=useState(false);
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 useEffect(()=>{setF({recipient:"",check:"",quantity:"",witness:"",occurred:localNow()});setAck(false);},[id]);
 const decision=((d?.decision as Row[]|undefined)??[])[0];
 const confirm=()=>{
  if(!uuid.test(id)||!f.recipient.trim()||!f.check.trim()||!qty.test(f.quantity)||(f.witness&&!uuid.test(f.witness))||Number.isNaN(Date.parse(f.occurred))||!ack){setNotice(t.invalid);return;}
  void post("dispenses/"+id+"/handover",{recipientRef:f.recipient.trim(),recipientCheckCode:f.check.trim(),quantity:f.quantity,instructionsAcknowledged:ack,witnessId:f.witness?f.witness.toLowerCase():null,occurredAt:new Date(f.occurred).toISOString()}).then(()=>void load());
 };
 return <>
  <div className={styles.panel}><div className={styles.grid}><Field id="ph-id" label={t.dispense} value={id} onChange={value=>{if(!(f.recipient||f.check||f.quantity||f.witness||ack)||window.confirm(t.discard))setId(value);}}/></div><div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}><RefreshCw {...I}/>{t.load}</button></div></div>
  {d&&<div className={styles.panel}>
   <div className={styles.actions}><Link href={screenPath("M13-S01")}>{t.backToQueue}</Link><Link href={screenPath("M13-S05")} onClick={()=>stashDispense(id)}><TriangleAlert {...I}/>{t.exceptionsLink}</Link></div>
   <p>{t.durable}: {decision?.outcome==="AUTHORIZED"?t.states.AUTHORIZED:t.none} · {t.status}: {label(t,d.status)}</p>
   {Boolean(d.stopRequested)&&<p role="alert">{t.stop}</p>}
   <div className={styles.grid}><Field id="ph-r" label={t.recipient} value={f.recipient} onChange={set("recipient")}/><Field id="ph-c" label={t.recipientCheck} value={f.check} onChange={set("check")}/><Field id="ph-q" label={t.quantity} value={f.quantity} onChange={set("quantity")}/><Field id="ph-w" label={t.witness} value={f.witness} onChange={set("witness")}/><Field id="ph-o" type="datetime-local" label={t.occurred} value={f.occurred} onChange={set("occurred")}/>
    <label className={styles.field} htmlFor="ph-a"><input id="ph-a" type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>{t.instructions}</label></div>
   <div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy||d.status!=="AUTHORIZED"||Boolean(d.stopRequested)} onClick={confirm}><HandHelping {...I}/>{t.handover}</button>
    <button type="button" disabled={busy||d.status!=="HANDED_OVER"} onClick={()=>void post("dispenses/"+id+"/reconciliation",{}).then(()=>void load())}><CheckCheck {...I}/>{t.reconcile}</button>
    <button type="button" disabled={busy||d.status!=="HANDED_OVER"} onClick={()=>void post("dispenses/"+id+"/handover-confirmation",{}).then(()=>void load())}><RotateCw {...I}/>{t.retry}</button></div></div>}
 </>;
}
function Exceptions({t,get,post,busy,setNotice}:Props){
 const [rows,setRows]=useState<Row[]|null>(null);const [sel,setSel]=useState(-1);const [outcome,setOutcome]=useState("HANDED_OVER");const [evidence,setEvidence]=useState("");const [disp,setDisp]=useState("");
 useEffect(()=>{const reference=takeDispense();if(reference)setDisp(reference);},[]);
 const load=useCallback(async()=>{setRows(await get<Row[]>("exceptions"));setSel(-1);},[get]);
 useEffect(()=>{void load();},[load]);
 const selected=sel>=0?rows?.[sel]:undefined;
 const id=s(selected?.exceptionId);
 const retryStop=selected?.stopConfirmationStatus==="PENDING";
 const changeDispense=(value:string)=>{if(disp.toLowerCase()!==value.toLowerCase()){setEvidence("");setOutcome("HANDED_OVER");setSel(-1);}setDisp(value);};
 const pickException=(index:number)=>{if(index!==sel){setEvidence("");setOutcome("HANDED_OVER");}setSel(index);};
 return <>
  <Table head={[t.kind,t.status,t.dispense,t.opened,t.escalated,t.outcome]} idKey={t.select} selected={sel} pick={pickException} empty={t.empty} rows={rows?.map(r=>[stateLabel(r.kind,langOf(t)),r.stopConfirmationStatus==="PENDING"?t.pendingStop:r.stopConfirmationStatus==="CONFIRMED"?t.confirmedStop:stateLabel(r.status,langOf(t)),s(r.dispenseId).slice(0,8),r.openedAt?showTime(String(r.openedAt)):"—",r.escalatedAt?showTime(String(r.escalatedAt)):"—",(r.proposedOutcome?stateLabel(r.proposedOutcome,langOf(t)):"—")])}/>
  <div className={styles.panel}><div className={styles.grid}>
   <label className={styles.field} htmlFor="pe-o">{t.outcome}<select id="pe-o" value={outcome} onChange={e=>setOutcome(e.target.value)}>{["HANDED_OVER","NOT_HANDED_OVER","NO_STOCK_EFFECT"].map(x=><option key={x} value={x}>{stateLabel(x,langOf(t))}</option>)}</select></label>
   <Field id="pe-e" label={t.evidence} value={evidence} onChange={setEvidence}/><Field id="pe-d" label={t.dispense} value={disp} onChange={changeDispense}/></div>
   <div className={styles.actions}>
    <button className={styles.primaryAction} type="button" disabled={busy||selected?.status!=="OPEN"} onClick={()=>{if(evidence.trim().length<3){setNotice(t.invalid);return;}void post("exceptions/"+id+"/proposal",{outcome,evidence:evidence.trim()}).then(ok=>{if(ok)void load();});}}><Send {...I}/>{t.propose}</button>
    <button type="button" disabled={busy||(selected?.status!=="PROPOSED"&&!retryStop)} onClick={()=>void post("exceptions/"+id+"/resolution",{}).then(ok=>{if(ok)void load();})}><CheckCheck {...I}/>{retryStop?t.retryStop:t.resolve}</button>
    <button type="button" disabled={busy} onClick={()=>{if(!uuid.test(disp)||evidence.trim().length<3){setNotice(t.invalid);return;}void post("exceptions",{dispenseId:disp.toLowerCase(),evidence:evidence.trim()}).then(ok=>{if(ok)void load();});}}><FilePlus {...I}/>{t.openDiscrepancy}</button></div>
   <p>{t.noClose}</p></div>
 </>;
}
function Stock({t,get,post,busy,setNotice}:Props){
 const [rows,setRows]=useState<Row[]|null>(null);const [sel,setSel]=useState(-1);const [batch,setBatch]=useState<Row|null>(null);const [reasonText,setReason]=useState("");
 const load=useCallback(async()=>{batchRead.current++;setRows(await get<Row[]>("stock"));setSel(-1);setBatch(null);},[get]);
 useEffect(()=>{void load();},[load]);
 const batchRead=useRef(0);useEffect(()=>()=>{batchRead.current++;},[]);
 const open=async(i:number)=>{if(reasonText.trim()&&!window.confirm(t.discard))return;const ticket=++batchRead.current;setBatch(null);setReason("");setSel(i);const d=await get<Row>("batches/"+s(rows?.[i]?.batchId));if(ticket===batchRead.current&&d)setBatch(d);};
 const id=sel>=0?s(rows?.[sel]?.batchId):"";
 const hold=(path:string)=>{if(reasonText.trim().length<3){setNotice(t.invalid);return;}void post("batches/"+id+"/"+path,{reason:reasonText.trim()}).then(ok=>{if(ok)void load();});};
 return <>
  <Table head={[t.product,t.batch,t.location,t.available,t.reserved,t.expiry,t.status]} idKey={t.openBatch} selected={sel} pick={i=>void open(i)} empty={t.empty}
   rows={rows?.map(r=>[s(r.productCode),s(r.batchNo),s(r.locationCode)||"—",s(r.available)||"0",s(r.reserved)||"0",s(r.expiryDate),stateLabel(r.status,langOf(t))])}/>
  {batch&&<div className={styles.panel}><h2>{s(batch.batchNo)}</h2>
   <div className={styles.grid}><Field id="ps-r" label={t.reason} value={reasonText} onChange={setReason}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>hold("quarantine")}><Lock {...I}/>{t.quarantine}</button>
    <button type="button" disabled={busy} onClick={()=>void post("batches/"+id+"/quarantine-release",{}).then(ok=>{if(ok)void load();})}><LockOpen {...I}/>{t.quarantineRelease}</button>
    <button type="button" disabled={busy} onClick={()=>hold("recall")}><TriangleAlert {...I}/>{t.recall}</button></div>
   <h3>{t.ledger}</h3>
   <Table head={["",t.onHand,t.reserved,t.status]} empty={t.empty} rows={((batch.ledger as Row[])??[]).map(r=>[s(r.entryType),s(r.onHandDelta),s(r.reservedDelta),r.createdAt?showTime(String(r.createdAt)):"—"])}/></div>}
 </>;
}
function Movements({t,get,post,busy,setNotice}:Props){
 const [rows,setRows]=useState<Row[]|null>(null);const [sel,setSel]=useState(-1);
 const [f,setF]=useState({type:"RECEIPT",batch:"",location:"",quantity:"",source:"",reason:"",product:"",batchNo:"",expiry:"",unit:""});
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 const load=useCallback(async()=>{setRows(await get<Row[]>("movements"));setSel(-1);},[get]);
 useEffect(()=>{void load();},[load]);
 const id=sel>=0?s(rows?.[sel]?.movementId):"";
 const submit=()=>{if(!uuid.test(f.batch)||!f.location.trim()||!qty.test(f.quantity)||!f.source.trim()||!f.reason.trim()){setNotice(t.invalid);return;}
  void post("movements",{movementType:f.type,batchId:f.batch.toLowerCase(),locationCode:f.location.trim(),quantity:f.quantity,sourceRef:f.source.trim(),reasonCode:f.reason.trim()}).then(ok=>{if(ok)void load();});};
 const decide=(approve:boolean)=>void post("movements/"+id+"/decision",{approve,note:null}).then(ok=>{if(ok)void load();});
 return <>
  <div className={styles.panel}><div className={styles.grid}>
   <label className={styles.field} htmlFor="pm-t">{t.movementType}<select id="pm-t" value={f.type} onChange={e=>set("type")(e.target.value)}>{Object.entries(t.types).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   <Field id="pm-b" label={t.batchId} value={f.batch} onChange={set("batch")}/><Field id="pm-l" label={t.location} value={f.location} onChange={set("location")}/><Field id="pm-q" label={t.quantity} value={f.quantity} onChange={set("quantity")}/><Field id="pm-s" label={t.source} value={f.source} onChange={set("source")}/><Field id="pm-r" label={t.reasonCode} value={f.reason} onChange={set("reason")}/></div>
   <div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy} onClick={submit}><Send {...I}/>{t.submit}</button></div></div>
  <div className={styles.panel}><div className={styles.grid}><Field id="pm-p" label={t.product} value={f.product} onChange={set("product")}/><Field id="pm-n" label={t.batchNo} value={f.batchNo} onChange={set("batchNo")}/><Field id="pm-e" label={t.expiry} value={f.expiry} onChange={set("expiry")}/><Field id="pm-u" label={t.unit} value={f.unit} onChange={set("unit")}/></div>
   <div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>{if(!f.product.trim()||!f.batchNo.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(f.expiry)||!f.unit.trim()){setNotice(t.invalid);return;}void post("batches",{productCode:f.product.trim(),batchNo:f.batchNo.trim(),expiryDate:f.expiry,unit:f.unit.trim()});}}><PackagePlus {...I}/>{t.newBatch}</button></div></div>
  <Table head={[t.movementType,t.batch,t.quantity,t.source,t.reason,t.approval]} idKey={t.select} selected={sel} pick={setSel} empty={t.empty} rows={rows?.map(r=>[t.types[s(r.movementType)]??s(r.movementType),s(r.batchId).slice(0,8),s(r.quantity),s(r.sourceRef),s(r.reasonCode),stateLabel(r.status,langOf(t))])}/>
  <div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy||sel<0} onClick={()=>decide(true)}><Check {...I}/>{t.approve}</button><button type="button" disabled={busy||sel<0} onClick={()=>decide(false)}><X {...I}/>{t.rejectIt}</button></div>
 </>;
}
