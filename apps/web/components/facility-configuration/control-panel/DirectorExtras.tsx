"use client";
/**
 * What the hospital director could do on their old settings page and the other sections of the control panel do not have (27 December 2026):
 * propose a change of the hospital profile, decide or take back the one that waits, read the changes decided, and see the limit for two
 * signatures with the main fees. The services say what the person may do, and check it again on every step.
 */
import {Banknote,Building2,Check,ExternalLink,History,Pencil,Signature,SlidersHorizontal,Undo2,X} from "lucide-react";
import Link from "next/link";
import {useCallback,useContext,useEffect,useState} from "react";
import {ViewerAccess} from "../../../lib/app-shell/viewer-access";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {mayBeSaved} from "../../../lib/answer-lost";
import {answerLostText} from "../../../lib/clinical/server-message";
import {formatMinor} from "../../../lib/billing-and-cashier/format";
import {currencyNameNow,useCurrencyNames} from "../../../lib/currency-names";
import {call,OperationsError} from "../../../lib/facility-configuration/api";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {clientIntents,requestIntent} from "../../../lib/uuid";
import {StateMessage} from "../../dashboards/kit";
import {fieldWord,type Locale} from "../text";
import {Card,Pill,WhyDialog,styles,words,type PanelProps} from "./parts";

/** The parts of the profile a person types, with the longest text the service takes. The logo, the seal and the formats are changed in the form of the profile itself. */
const TYPED:[string,number][]=[["hospitalName",160],["city",60],["address",400],["phone",40],["email",160],["openingHours",120],["taxNumber",120],["authorisationNumber",120],["confidentialityLine",240]];
const PROFILE="M29/facility-profile";
/** The price list: a page of billing with no screen code of its own. */
const PRICE_LIST="/workforce/billing/billing-account?tab=prices";
type Decision="APPROVE"|"REFUSE"|"WITHDRAW";
type Waiting={proposalId:string;outdated:boolean;mine:boolean;mayDecide:boolean;reason?:string|null;proposedBy?:string|null;proposedAt?:string|null;changes?:{field:string;was:unknown;now:unknown}[]};
type Decided={proposalId:string;state:string;changedFields?:string[];decidedBy?:string|null;decidedAt?:string|null;reason?:string|null;note?:string|null};
type Changes={canSave:boolean;canPropose:boolean;waiting:Waiting|null;decided:Decided[]};
type Values=Record<string,unknown>;
type Read<T>=T|"loading"|"denied"|"failed"|"offline";
type Fee={row:string;chargeCode?:string|null;amountMinor?:number|null;currency?:string|null};

/** Why a read gave nothing: refused, no connection, or no answer. */
const why=(status:number):"denied"|"failed"|"offline"=>status===401||status===403?"denied":typeof navigator!=="undefined"&&navigator.onLine===false?"offline":"failed";
const clean=(text:string)=>text.replace(/\s+/g," ").trim();
/** An amount with the decimals of its own currency. */
function amount(minor:number,currency:string|null|undefined,locale:Locale){
 const code=currency??"";let digits=2;
 try{digits=new Intl.NumberFormat("en",{style:"currency",currency:code}).resolvedOptions().maximumFractionDigits??2;}catch{/* an unknown currency keeps two decimals */}
 return formatMinor(minor,digits,currencyNameNow(code,locale),locale);
}
/** A refusal of the profile service in words. */
export function refusalWords(code:string,locale:Locale){
 const tr=words(locale);
 switch(code){
  case "change_waiting_confirmation":return tr("A change already waits for a second person.","Un changement attend déjà une seconde personne.");
  case "facility_profile_unchanged":return tr("Nothing was changed.","Rien n’a été modifié.");
  case "decision_already_made":return tr("This was already decided.","Ceci a déjà été décidé.");
  case "stale_version":case "version_conflict":return tr("Someone changed this meanwhile. Open it again.","Quelqu’un l’a modifié entre-temps. Rouvrez-le.");
  case "self_approval_denied":case "self_approval_refused":case "self_decision_refused":case "maker_checker_denied":return tr("Nobody decides their own request.","Personne ne décide sa propre demande.");
  case "permission_denied":return tr("Your job may not do this.","Votre poste ne le permet pas.");
  case "invalid_facility_profile":return tr("Check the values: one of them is not accepted.","Vérifiez les valeurs : l’une d’elles n’est pas acceptée.");
  default:return tr("It was not saved. Try again.","Ce n’est pas enregistré. Réessayez.");
 }
}
/** One command to the profile service. Its number is kept after a lost answer, so pressing again never does it twice. */
async function send(path:string,body:Record<string,unknown>,locale:Locale):Promise<string|void>{
 const intent=requestIntent("POST",path,body);
 try{await call(path,{method:"POST",body:{...body,commandId:clientIntents.id(intent)}});clientIntents.settle(intent,200);}
 catch(e){const known=e instanceof OperationsError;clientIntents.settle(intent,known?e.status:0);
  // No answer is not a refusal: the change may be there, and the next press sends the same command.
  return mayBeSaved({status:known?e.status:0,code:known?e.message:""})?answerLostText(locale):refusalWords(known?e.message:"",locale);}
}
/** Loading, refused, no connection and failed: four different messages. */
function NotRead({state,locale,retry}:{state:"loading"|"denied"|"failed"|"offline";locale:Locale;retry:()=>void}){
 const tr=words(locale);
 if(state==="loading")return <StateMessage kind="loading" lang={locale} message={tr("Reading…","Lecture…")}/>;
 if(state==="denied")return <StateMessage kind="denied" lang={locale} message={tr("Your job may not see this.","Votre poste ne permet pas de voir ceci.")}/>;
 return <StateMessage kind={state==="offline"?"unavailable":"error"} lang={locale} onRetry={retry}
  message={state==="offline"?tr("No connection. Try again when it is back.","Pas de connexion. Réessayez à son retour."):tr("This could not be read.","Lecture impossible.")}/>;
}

/**
 * The changes of the hospital profile that need a second person. withPropose adds the button and the decided ones (section "profile"); without it only
 * the change that waits is shown (section "approvals"). onChanged: the page around reads its own copy of the profile again.
 */
export function ProfileProposals({locale,withPropose=true,onChanged}:{locale:Locale;withPropose?:boolean;onChanged?:()=>void}){
 const tr=words(locale),directory=useStaffDirectory();
 useFacilityProfile(); // times are shown in the hospital's own time zone
 const [changes,setChanges]=useState<Read<Changes>>("loading");
 const [profile,setProfile]=useState<{version:number;values:Values}|null>(null);
 const [draft,setDraft]=useState<Record<string,string>|null>(null);
 const [asking,setAsking]=useState<Decision|null>(null);
 const [note,setNote]=useState("");
 const [done,setDone]=useState("");
 const load=useCallback(async()=>{
  try{setChanges(await call<Changes>(PROFILE+"/changes"));}catch(e){setChanges(why(e instanceof OperationsError?e.status:0));return;}
  try{setProfile(await call<{version:number;values:Values}>(PROFILE));}catch{setProfile(null);}
 },[]);
 useEffect(()=>{void load();},[load]);
 if(typeof changes==="string")return <NotRead state={changes} locale={locale} retry={()=>{setChanges("loading");void load();}}/>;
 const x=changes.waiting,proposes=withPropose&&!changes.canSave&&changes.canPropose;
 const name=(id:string|null|undefined)=>directory.find(id)?.displayName??tr("Staff member","Membre du personnel");
 const said=(field:string,v:unknown)=>field==="logo"||field==="seal"?tr("Image","Image"):v===null||v===undefined||v===""?tr("Empty","Vide"):typeof v==="boolean"?v?tr("Yes","Oui"):tr("No","Non"):String(v);
 const finish=(text:string)=>{setDone(text);void load();onChanged?.();};
 const propose=async(reason:string)=>{
  if(!profile||!draft)return refusalWords("",locale);
  const values:Values={...profile.values,...Object.fromEntries(TYPED.map(([k])=>[k,clean(draft[k]??"")||null]))};
  if(!values.hospitalName)return tr("Write the name of the hospital.","Écrivez le nom de l’hôpital.");
  if(TYPED.every(([k])=>(values[k]??null)===(profile.values[k]??null)))return refusalWords("facility_profile_unchanged",locale);
  if(reason.length>200)return tr("Shorten the reason: at most 200 characters.","Raccourcissez le motif : 200 caractères au plus.");
  const refused=await send(PROFILE+"/changes",{expectedVersion:profile.version,reason,values},locale);
  if(refused)return refused;
  finish(tr("Sent for approval.","Envoyé pour approbation."));
 };
 const decide=async(reason:string)=>{
  if(!x||!asking)return;
  const text=clean(asking==="REFUSE"?reason:asking==="APPROVE"?note:"");
  if(text&&text.length<3)return tr("Write at least 3 characters.","Écrivez au moins 3 caractères.");
  if(text.length>200)return tr("At most 200 characters.","200 caractères au plus.");
  const refused=await send(PROFILE+"/changes/"+x.proposalId+"/decision",{decision:asking,note:text||null},locale);
  if(refused)return refused;
  finish(asking==="APPROVE"?tr("Approved.","Approuvé."):asking==="REFUSE"?tr("Refused.","Refusé."):tr("Taken back.","Retiré."));
 };
 const ask=(d:Decision)=>{setNote("");setDone("");setAsking(d);};
 const STATE:Record<string,string>={APPROVED:tr("Approved","Approuvé"),REFUSED:tr("Refused","Refusé"),WITHDRAWN:tr("Taken back","Retiré")};
 const STEP:Record<Decision,string>={APPROVE:tr("Approve","Approuver"),REFUSE:tr("Refuse","Refuser"),WITHDRAW:tr("Take back","Retirer")};
 return <div className={styles.main} data-profile-proposals="">
  {proposes&&<ul className={styles.rows}><li className={styles.row}>
   <div className={styles.what}><h4>{tr("Change the hospital profile","Modifier le profil de l’hôpital")}</h4>
    <p>{x?refusalWords("change_waiting_confirmation",locale):!profile?tr("The profile could not be read.","Le profil n’a pas pu être lu."):tr("Nothing changes until another person approves it.","Rien ne change avant l’approbation d’une autre personne.")}</p></div>
   <button type="button" className="button-primary" disabled={!profile||!!x} onClick={()=>{if(profile){setDone("");setDraft(Object.fromEntries(TYPED.map(([k])=>[k,String(profile.values[k]??"")])));}}}>
    <Pencil aria-hidden="true"/>{tr("Propose a change","Proposer un changement")}</button></li></ul>}
  {x&&<Card icon={Building2} title={tr("Hospital profile: a change waits for approval","Profil de l’hôpital : un changement attend une approbation")}>
   <p className={styles.n}>{tr("Proposed by ","Proposé par ")+name(x.proposedBy)+" · "+showTime(String(x.proposedAt??""))}{x.reason?" · "+x.reason:""}</p>
   <table><thead><tr><th scope="col">{tr("What","Quoi")}</th><th scope="col">{tr("Now","Actuel")}</th><th scope="col">{tr("Proposed","Proposé")}</th></tr></thead>
    <tbody>{(x.changes??[]).map(c=><tr key={c.field}><th scope="row">{fieldWord(c.field,locale)}</th><td>{said(c.field,c.was)}</td><td><b>{said(c.field,c.now)}</b></td></tr>)}</tbody></table>
   {x.outdated&&<p className={styles.n} role="note">{tr("The profile changed after this was proposed: refuse it or take it back, then propose it again.","Le profil a changé depuis cette proposition : refusez-la ou retirez-la, puis proposez-la de nouveau.")}</p>}
   <div className={styles.whyRow}>
    {x.mayDecide&&!x.outdated&&<button type="button" className="button-primary" onClick={()=>ask("APPROVE")}><Check aria-hidden="true"/>{STEP.APPROVE}</button>}
    {x.mayDecide&&<button type="button" className="button-secondary" onClick={()=>ask("REFUSE")}><X aria-hidden="true"/>{STEP.REFUSE}</button>}
    {x.mine&&<button type="button" className="button-secondary" onClick={()=>ask("WITHDRAW")}><Undo2 aria-hidden="true"/>{STEP.WITHDRAW}</button>}
   </div></Card>}
  {withPropose&&changes.decided.length>0&&<Card icon={History} title={tr("Changes decided","Changements décidés")}>
   <ul className={styles.log}>{changes.decided.map(d=><li key={d.proposalId}><span><Pill tone={d.state==="APPROVED"?"ok":"off"}>{STATE[d.state]??tr("Decided","Décidé")}</Pill> {(d.changedFields??[]).map(k=>fieldWord(k,locale)).join(", ")}</span>
    <small>{name(d.decidedBy)+" · "+showTime(String(d.decidedAt??""))}{[d.reason,d.note].filter(Boolean).map(t=>" · "+t).join("")}</small></li>)}</ul></Card>}
  <p className={styles.n} role="status" aria-live="polite">{done}</p>
  <WhyDialog open={draft!==null} title={tr("Propose a change","Proposer un changement")} locale={locale} icon={Pencil} min={3} confirm={tr("Send for approval","Envoyer pour approbation")} onClose={()=>setDraft(null)} send={propose}>
   {draft&&TYPED.map(([k,max])=><label key={k} className={styles.fl}>{fieldWord(k,locale)}<input name={k} value={draft[k]} maxLength={max} required={k==="hospitalName"} autoComplete="off" type={k==="email"?"email":"text"} onChange={e=>setDraft({...draft,[k]:e.target.value})}/></label>)}
  </WhyDialog>
  <WhyDialog open={asking!==null} title={asking?STEP[asking]:""} locale={locale} icon={asking==="APPROVE"?Check:asking==="REFUSE"?X:Undo2} min={asking==="REFUSE"?3:0} confirm={asking?STEP[asking]:""} onClose={()=>setAsking(null)} send={decide}>
   {x?.reason&&<p>{x.reason}</p>}
   {asking==="APPROVE"&&<label className={styles.fl}>{tr("Note (optional)","Note (facultatif)")}<textarea name="note" rows={2} maxLength={200} value={note} onChange={e=>setNote(e.target.value)}/></label>}
  </WhyDialog>
 </div>;
}

/** The limit for two signatures and the main fees in force, in amounts. They are changed where they are kept: stores and purchasing settings, and the price list. */
export function LimitsAndFees({locale,go}:PanelProps){
 const tr=words(locale),access=useContext(ViewerAccess),hospital=useFacilityProfile();useCurrencyNames();
 const [limit,setLimit]=useState<Read<number>>("loading"),[fees,setFees]=useState<Read<Fee[]>>("loading");
 const load=useCallback(async()=>{
  const limitRead=async()=>{try{const b=await call<{twoSignaturesAboveMinor?:unknown}>("governance/approvals-policy");setLimit(typeof b.twoSignaturesAboveMinor==="number"?b.twoSignaturesAboveMinor:"failed");}
   catch(e){setLimit(why(e instanceof OperationsError?e.status:0));}};
  const feesRead=async()=>{try{
   const r=await fetch("/api/billing-and-cashier/proxy/director-fees",{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store"});
   const b=r.ok?await r.json() as unknown:null,list=Array.isArray(b)?b:(b as {items?:unknown}|null)?.items;
   setFees(Array.isArray(list)?list as Fee[]:why(r.status));}catch{setFees(why(0));}};
  await Promise.all([limitRead(),feesRead()]);
 },[]);
 useEffect(()=>{void load();},[load]);
 const unread=(state:"loading"|"denied"|"failed"|"offline")=>state==="loading"?tr("Reading…","Lecture…"):state==="denied"?tr("Your job may not see this","Votre poste ne permet pas de le voir"):state==="offline"?tr("No connection","Pas de connexion"):tr("Could not be read","Lecture impossible");
 const fee=(row:string)=>{
  if(typeof fees==="string")return unread(fees);
  const f=fees.find(r=>r.row===row);
  return !f||f.chargeCode==null?tr("Not set","Non défini"):f.amountMinor==null?tr("No price in force","Aucun prix en vigueur"):amount(f.amountMinor,f.currency,locale);
 };
 const again=[limit,fees].some(v=>v==="failed"||v==="offline");
 const FEES:[string,string][]=[["GENERAL_CONSULTATION",tr("General consultation","Consultation générale")],["SPECIALIST_CONSULTATION",tr("Specialist consultation","Consultation spécialiste")],["DELIVERY",tr("Delivery","Accouchement")]];
 return <div className={styles.main} data-limits-and-fees="">
  <Card icon={Signature} help="twoSignatures" locale={locale} title={tr("Approvals","Approbations")}><dl>
   <dt>{tr("Purchases need two signatures above","Deux signatures pour les achats au-delà de")}</dt>
   <dd className="tnum">{typeof limit==="string"?unread(limit):limit===0?tr("Off: one approval is enough","Désactivé : une seule approbation suffit"):amount(limit,hospital.values.defaultCurrency,locale)}</dd></dl>
   <div className={styles.whyRow}><button type="button" className="button-secondary" onClick={()=>go("support","M21")}><SlidersHorizontal aria-hidden="true"/>{tr("Change the limit","Modifier la limite")}</button></div></Card>
  <Card icon={Banknote} help="mainFees" locale={locale} title={tr("Main fees","Principaux tarifs")}><dl>{FEES.map(([row,label])=><div key={row} style={{display:"contents"}}><dt>{label}</dt><dd className="tnum">{fee(row)}</dd></div>)}</dl>
   <p className={styles.n}>{tr("Prices come from the price list.","Les prix viennent du tarif.")}</p>
   {/* The price list itself (New item, Change price, Print, CSV) is a page of billing, read with the right to read billing. A job without it keeps the way to Billing set-up, under its own name. */}
   {access?.["read.billing"]==="available"?<div className={styles.whyRow}><Link className="button-secondary" href={PRICE_LIST}><ExternalLink aria-hidden="true"/>{tr("Open the price list","Ouvrir les tarifs")}</Link></div>
   :access?.M19==="available"&&<div className={styles.whyRow}><Link className="button-secondary" href={screenPath("M19-S08")}><ExternalLink aria-hidden="true"/>{tr("Open Billing setup","Ouvrir les paramètres de facturation")}</Link></div>}</Card>
  {again&&<div className={styles.whyRow}><button type="button" className="button-secondary" onClick={()=>{setLimit("loading");setFees("loading");void load();}}>{tr("Try again","Réessayer")}</button></div>}
 </div>;
}
