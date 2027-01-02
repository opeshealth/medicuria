"use client";
import {uuidV4} from "../../lib/uuid";
import {answerCode} from "../../lib/answer-lost";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {printDocument} from "../print/PrintPreview";
import {docFromReport} from "../print/print-adapters";
import {PrintShownButton} from "../drawn-support/PrintShownButton";
import {useCallback,useEffect,useRef,useState} from "react";
import type {FormEvent} from "react";
import {BarChart3,Check,CircleCheck,Plus,Printer,ReceiptText as Receipt,Send,TriangleAlert,X} from "lucide-react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import styles from "../../app/workforce/operations/operations.module.css";
import {facilityInputToIso,FacilityDateTimeInput,InFrontDialog,StateMessage} from "../dashboards/kit";
import {codeLabel,langOf,useLabels,useT,type TFn} from "../OpsLang";
import type {Key} from "../../lib/ops-lang/i18n";
import {useFacilityCodes} from "../../lib/settings/use-facility-codes";

/**
 * M25 execution and exception actions mounted on the EXISTING canonical screens (no new route):
 * M25-S03 driver dispatch response, M25-S04 trip event log, M25-S05 trip exceptions (raise, independent resolution, list).
 * Every call is a same-origin request to the allow-listed operations routes; hospital and staff member come from the verified session,
 * never from this page. The service decides every outcome: this panel never moves a trip between states, never waives a proof
 * and never decides clinical priority. A refusal is shown as the service stated it.
 */
type Row=Record<string,string|number|boolean|null>;
type Notice={kind:"ok"|"error";text:string}|null;
const uuid=/^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}$/;
const base="/api/operations/proxy/M25/transport/";
/** Widest range the utilisation report accepts: operations-core TransportService refuses more than 366 days, so the form says so first. */
const REPORT_MAX_MS=366*86400000;
const L_K:Record<string,Key>={
 trip:"trans.tripIdentifier",
 respondTitle:"trans.driverDispatchResponse",
 accept:"trans.accept",reject:"trans.reject",decision:"trans.decision",
 reason:"trans.reasonRequiredWhenRejecting5",
 send:"trans.send",
 eventTitle:"trans.recordATripEvent",
 eventType:"trans.eventType",occurred:"trans.occurredAtUtc",
 lat:"trans.latitudeOptional",lon:"trans.longitudeOptional",
 record:"trans.recordEvent",
 exTitle:"trans.tripExceptions",raise:"trans.raiseException",
 kind:"trans.exceptionKind",delay:"trans.delayInMinutesDelayOnly",
 detail:"trans.operationalDescription5300Characters",
 filter:"trans.show",none:"trans.noExceptions",
 resolve:"trans.resolve",outcome:"trans.outcome",note:"trans.resolutionNote5300Characters",
 resolved:"trans.resolved",dismissed:"trans.dismissed",open:"trans.open",
 independence:"trans.anExceptionMustBeResolved",
 denied:"trans.youDoNotHavePermission",
 loading:"trans.loading",unavailable:"trans.transportDataIsTemporarilyUnavailable"
};
const KINDS_K:Record<string,Key>={
 DELAY:"trans.delay",VEHICLE_ISSUE:"trans.vehicleIssue",CANCELLATION_REQUEST:"trans.cancellationRequest",
 ESCALATION:"trans.escalation",OTHER:"trans.other"
};
const EVENTS_K:Record<string,Key>={PICKUP:"trans.pickup",DEPARTED:"trans.departed",ARRIVED:"trans.arrived",POSITION:"trans.positionFix"};
const ERRORS_K:Record<string,Key>={
 capability_denied:"trans.yourRoleDoesNotAllow",
 not_found:"trans.notFoundInYourFacility",
 not_assigned_driver:"trans.onlyTheAssignedDriverOr",
 trip_not_dispatched:"trans.theTripIsNotDispatched",
 already_responded:"trans.aResponseWasAlreadyRecorded",
 reason_required:"trans.aReasonOf5200",
 trip_not_trackable:"trans.thisTripCanNoLonger",
 trip_not_escalated:"trans.anEscalationExceptionNeedsAn",
 trip_not_cancellable_by_exception:"trans.theTripIsNotIn",
 maker_checker_denied:"trans.youRaisedThisExceptionSomeone",
 already_resolved:"trans.alreadyResolved",
 idempotency_key_reused:"trans.thisSubmissionConflictsWithAn",
 event_before_assignment:"trans.theEventPredatesTheAssignment",
 event_in_future:"trans.theEventTimeIsIn"
};
function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.split("=").slice(1).join("=")):"";
}
/** One call to the transport service. A refusal is thrown as an error with the service's code and status. */
async function call<T>(path:string,body?:unknown):Promise<T>{
 const method=body===undefined?"GET":"POST",lost=(code:string)=>answerCode("operations",method,path,code);
 const asked=fetch(base+path,{
  method,credentials:"same-origin",cache:"no-store",
  headers:{Accept:"application/json",...(body===undefined?{}:{"Content-Type":"application/json","x-synq-ops-csrf":csrf()})},
  ...(body===undefined?{}:{body:JSON.stringify(body)})
 });
 // A save whose answer was lost may be saved: its key is kept (settle) and the page says that it is not known yet.
 const res=body===undefined?await asked:await asked.catch(()=>{throw new Error(lost("operations_unavailable"));});
 let value:unknown;
 try{value=await res.json();}catch{throw new Error(lost("operations_unavailable"));}
 if(!res.ok){
  const code=value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable";
  throw new Error(res.status===401||res.status===403?"capability_denied":lost(code));
 }
 return value as T;
}
function message(e:unknown,t:TFn){
 const code=e instanceof Error?e.message:"operations_unavailable";
 return ERRORS_K[code]?t(ERRORS_K[code]):(code==="operations_unavailable"?t(L_K.unavailable):serverMessage(code,langOf(t)));
}
/** A new key for one action of this page. */
function newKey(){
 const c=uuidV4();
 return "ui-"+c;
}
/**
 * One key per user intent (the same inputs): kept while the answer is lost or the service is unreachable, so a retry is a replay the
 * service recognises; dropped after success or a definite refusal, so the next submission is a new intent.
 */
type Pending={key:string;id:string;occurredAt?:string};
function keep(ref:{current:Pending|null},key:string,occurredAt?:()=>string):Pending{
 if(ref.current?.key!==key)ref.current={key,id:newKey(),...(occurredAt?{occurredAt:occurredAt()}:{})};
 return ref.current;
}
function settle(ref:{current:Pending|null},err?:unknown){
 if(err===undefined||!(err instanceof Error)||!["operations_unavailable","operations_answer_lost"].includes(err.message))ref.current=null;
}
function text(v:unknown){return v===null||v===undefined||v===""?"—":String(v);}
function when(v:unknown){
 if(typeof v==="number")return showTime(v,{utc:true});
 if(typeof v!=="string")return "—";
 const d=new Date(v);
 return Number.isNaN(d.getTime())?"—":showTime(d,{utc:true});
}
function Message({notice}:{notice:Notice}){
 if(notice===null)return null;
 return notice.kind==="error"?<p role="alert">{notice.text}</p>:<p role="status">{notice.text}</p>;
}
/** Chooses an active trip from the board. */
function TripField({id,value,onChange}:{id:string;value:string;onChange:(v:string)=>void}){
 const {t,lang}=useT();const L=useLabels(L_K);
 const [trips,setTrips]=useState<{id:string;label:string}[]|null>(null),[failed,setFailed]=useState(false),[turn,setTurn]=useState(0);
 // The trip is picked from the active trips of the dispatch board, by its name and route: nobody types a trip reference.
 useEffect(()=>{let live=true;void call<{trips?:Record<string,unknown>[]}>("board?limit=30").then(res=>{
  if(!live)return;
  const rows=Array.isArray(res?.trips)?res.trips:[];
  const word=(v:unknown)=>typeof v==="string"&&v?v:"";
  setFailed(false);
  setTrips(rows.flatMap(r=>{const tid=word(r.trip_id);const route=[word(r.origin_ref),word(r.destination_ref)].filter(Boolean).join(" → ");
   return tid?[{id:tid,label:[word(r.title),route,word(r.status)?codeLabel(t,word(r.status)):""].filter(Boolean).join(" · ")||(lang==="fr"?"Trajet":"Trip")}]:[];}));
 }).catch(()=>{if(live)setFailed(true);});return()=>{live=false;};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[turn,lang]);
 return <><label className={styles.opsField} htmlFor={id}><span>{L.trip}</span>
  <select id={id} name="tripId" value={trips?.some(tr=>tr.id===value)?value:""} disabled={!trips?.length} onChange={e=>onChange(e.target.value)}>
   <option value="">{lang==="fr"?"Choisir un trajet actif…":"Choose an active trip…"}</option>
   {(trips??[]).map(tr=><option key={tr.id} value={tr.id}>{tr.label}</option>)}
  </select></label>
  {failed&&<StateMessage kind="error" message={lang==="fr"?"Les trajets actifs n’ont pas pu être chargés.":"The active trips could not be loaded."} onRetry={()=>setTurn(n=>n+1)} lang={lang}/>}
  {!failed&&trips?.length===0&&<span className="text-helper">{lang==="fr"?"Aucun trajet actif.":"No active trip."}</span>}
 </>;
}

/** Accepts a dispatched trip, or refuses it with a reason. */
function DispatchResponse(){
 const {t}=useT();const L=useLabels(L_K);
 const [trip,setTrip]=useState("");
 const [decision,setDecision]=useState("ACCEPT");
 const [reason,setReason]=useState("");
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<Notice>(null);
 const valid=uuid.test(trip.trim())&&(decision==="ACCEPT"||reason.trim().length>=5);
 async function submit(e:FormEvent){
  e.preventDefault();if(!valid||busy)return;
  setBusy(true);setNotice(null);
  try{
   const r=await call<{decision:string}>("trips/"+trip.trim()+"/dispatch-response",{accept:decision==="ACCEPT",reason:decision==="ACCEPT"?null:reason.trim()});
   // The outcome shown is the one the service recorded; any other answer is not presented as confirmed.
   if(r?.decision!=="ACCEPTED"&&r?.decision!=="REJECTED")throw new Error("operations_answer_lost");
   setNotice({kind:"ok",text:(r.decision==="ACCEPTED"?L.accept:L.reject)});
  }catch(err){setNotice({kind:"error",text:message(err,t)});}
  finally{setBusy(false);}
 }
 return <section className={styles.opsPanel} aria-labelledby="m25-respond-h">
  <div className={styles.opsHeader}><h3 id="m25-respond-h">{L.respondTitle}</h3></div>
  <form onSubmit={submit}>
   <div className={styles.opsFields}>
    <TripField id="m25-respond-trip" value={trip} onChange={setTrip}/>
    <label className={styles.opsField} htmlFor="m25-respond-decision"><span>{L.decision}</span>
     <select id="m25-respond-decision" value={decision} onChange={e=>setDecision(e.target.value)}>
      <option value="ACCEPT">{L.accept}</option><option value="REJECT">{L.reject}</option></select></label>
    {decision==="REJECT"&&<label className={styles.opsField} htmlFor="m25-respond-reason"><span>{L.reason}</span>
     <input id="m25-respond-reason" type="text" maxLength={200} value={reason} onChange={e=>setReason(e.target.value)} autoComplete="off"/></label>}
   </div>
   <div className={styles.opsActions}><button type="submit" className="button" disabled={!valid||busy}><Send aria-hidden="true"/>{L.send}</button></div>
  </form>
  <Message notice={notice}/>
 </section>;
}

/** Records an event of a trip (pick-up, arrival and so on). */
function TripEvent(){
 const {t,lang}=useT();const L=useLabels(L_K);const EVENTS=useLabels(EVENTS_K);
 const [trip,setTrip]=useState("");
 const [type,setType]=useState("PICKUP");
 const [at,setAt]=useState("");
 const [lat,setLat]=useState("");
 const [lon,setLon]=useState("");
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<Notice>(null);
 const atOk=at===""||!Number.isNaN(new Date(facilityInputToIso(at)).getTime());
 const pos=(lat===""&&lon==="")||(lat!==""&&lon!==""&&!Number.isNaN(Number(lat))&&!Number.isNaN(Number(lon)));
 const valid=uuid.test(trip.trim())&&atOk&&pos&&(type!=="POSITION"||lat!=="");
 const pendingEvent=useRef<Pending|null>(null);
 async function submit(e:FormEvent){
  e.preventDefault();if(!valid||busy)return;
  setBusy(true);setNotice(null);
  // The event id and, when no time was typed, the event time are frozen for this intent, so a retry is seen as the same event.
  const p=keep(pendingEvent,JSON.stringify([trip.trim(),type,at,lat,lon]),()=>(at===""?new Date():new Date(facilityInputToIso(at))).toISOString());
  try{
   const r=await call<{duplicate:boolean}>("trips/"+trip.trim()+"/events",{type,occurredAt:p.occurredAt,
    latitude:lat===""?null:Number(lat),longitude:lon===""?null:Number(lon),source:"web-console",sourceEventId:p.id});
   if(typeof r?.duplicate!=="boolean")throw new Error("operations_answer_lost");
   settle(pendingEvent);
   setNotice({kind:"ok",text:r.duplicate?t("trans.alreadyRecorded"):t("trans.recorded")});
  }catch(err){settle(pendingEvent,err);setNotice({kind:"error",text:message(err,t)});}
  finally{setBusy(false);}
 }
 return <section className={styles.opsPanel} aria-labelledby="m25-event-h">
  <div className={styles.opsHeader}><h3 id="m25-event-h">{L.eventTitle}</h3></div>
  <form onSubmit={submit}>
   <div className={styles.opsFields}>
    <TripField id="m25-event-trip" value={trip} onChange={setTrip}/>
    <label className={styles.opsField} htmlFor="m25-event-type"><span>{L.eventType}</span>
     <select id="m25-event-type" value={type} onChange={e=>setType(e.target.value)}>
      {Object.entries(EVENTS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <FacilityDateTimeInput id="m25-event-at" label={L.occurred} lang={lang} value={at} onChange={setAt}/>
    <label className={styles.opsField} htmlFor="m25-event-lat"><span>{L.lat}</span>
     <input id="m25-event-lat" type="text" inputMode="decimal" value={lat} onChange={e=>setLat(e.target.value)} autoComplete="off"/></label>
    <label className={styles.opsField} htmlFor="m25-event-lon"><span>{L.lon}</span>
     <input id="m25-event-lon" type="text" inputMode="decimal" value={lon} onChange={e=>setLon(e.target.value)} autoComplete="off"/></label>
   </div>
   <div className={styles.opsActions}><button type="submit" className="button" disabled={!valid||busy}><Plus aria-hidden="true"/>{L.record}</button></div>
  </form>
  <Message notice={notice}/>
 </section>;
}

/** Delays and problems of a trip: report and solve. */
function Exceptions(){
 const {lang,t}=useT();const L=useLabels(L_K);const shipped=useLabels(KINDS_K);
 const kinds=useFacilityCodes("/api/operations/proxy/M25/facility-settings","exception_kinds",Object.keys(KINDS_K),lang,c=>shipped[c]||stateLabel(c,lang));
 const KINDS:Record<string,string>={...shipped,...Object.fromEntries(kinds.map(k=>[k.code,k.label]))};
 const [state,setState]=useState("OPEN");
 const [rows,setRows]=useState<Row[]|null>(null);
 const [phase,setPhase]=useState<"loading"|"ready"|"denied"|"unavailable">("loading");
 const [tick,setTick]=useState(0);
 const [trip,setTrip]=useState("");
 const [kind,setKind]=useState("DELAY");
 const [delay,setDelay]=useState("");
 const [detail,setDetail]=useState("");
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<Notice>(null);
 const [target,setTarget]=useState<string|null>(null);
 const [outcome,setOutcome]=useState("RESOLVED");
 const [note,setNote]=useState("");
 /** The form that reports an exception, open in front of the list; a refusal is shown inside it (`formNotice`). */
 const [raising,setRaising]=useState(false);const [formNotice,setFormNotice]=useState<Notice>(null);
 const reload=useCallback(()=>setTick(n=>n+1),[]);
 useEffect(()=>{
  let current=true;setPhase("loading");
  call<Row[]>("exceptions?state="+state+"&limit=50")
   .then(v=>{if(current){setRows(v);setPhase("ready");}})
   .catch(e=>{if(current){setRows(null);setPhase(e instanceof Error&&e.message==="capability_denied"?"denied":"unavailable");}});
  return ()=>{current=false;};
 },[state,tick]);
 useAutoRefresh(reload,phase==="ready"&&!busy&&target===null&&!raising);
 const delayOk=kind==="DELAY"?/^\d{1,4}$/.test(delay)&&Number(delay)>=1&&Number(delay)<=1440:true;
 const raiseValid=uuid.test(trip.trim())&&delayOk&&detail.trim().length>=5;
 const pendingException=useRef<Pending|null>(null);
 async function raise(e:FormEvent){
  e.preventDefault();if(!raiseValid||busy)return;
  setBusy(true);setNotice(null);setFormNotice(null);
  const delayMinutes=kind==="DELAY"?Number(delay):null;
  const p=keep(pendingException,JSON.stringify([trip.trim(),kind,delayMinutes,detail.trim()]));
  try{
   await call("trips/"+trip.trim()+"/exceptions",{kind,delayMinutes,detail:detail.trim(),idempotencyKey:p.id});
   settle(pendingException);
   setDetail("");setDelay("");setRaising(false);setNotice({kind:"ok",text:t("trans.recorded")});reload();
  }catch(err){settle(pendingException,err);setFormNotice({kind:"error",text:message(err,t)});}
  finally{setBusy(false);}
 }
 async function resolve(e:FormEvent){
  e.preventDefault();if(target===null||busy||note.trim().length<5)return;
  setBusy(true);setNotice(null);setFormNotice(null);
  try{
   await call("exceptions/"+target+"/resolve",{outcome,note:note.trim()});
   setTarget(null);setNote("");setNotice({kind:"ok",text:t("trans.recorded")});reload();
  }catch(err){setFormNotice({kind:"error",text:message(err,t)});}
  finally{setBusy(false);}
 }
 return <section className={styles.opsPanel} aria-labelledby="m25-exc-h">
  {/* The action of this list stands in its head, right of the title, filled; the form opens in front, never under the list. */}
  <div className={styles.opsHeader}><div><h3 id="m25-exc-h">{L.exTitle}</h3></div>
   <PrintShownButton lang={lang==="fr"?"fr":"en"} title={L.exTitle} scope="section" filters={[state==="OPEN"?L.open:state==="CLOSED"?L.resolved:null]}/>
   <button type="button" className="button-primary" aria-haspopup="dialog" onClick={()=>{setFormNotice(null);setRaising(true);}}><TriangleAlert aria-hidden="true"/>{L.raise}</button></div>
  <p role="note">{L.independence}</p>
  <InFrontDialog open={raising} onClose={()=>setRaising(false)} title={L.raise} icon={TriangleAlert} lang={lang==="fr"?"fr":"en"} busy={busy}>
  <Message notice={formNotice}/>
  <form onSubmit={raise} aria-label={L.raise}>
   <div className={styles.opsFields}>
    <TripField id="m25-exc-trip" value={trip} onChange={setTrip}/>
    <label className={styles.opsField} htmlFor="m25-exc-kind"><span>{L.kind}</span>
     <select id="m25-exc-kind" value={kind} onChange={e=>setKind(e.target.value)}>
      {kinds.map(k=><option key={k.code} value={k.code}>{k.label}</option>)}</select></label>
    {kind==="DELAY"&&<label className={styles.opsField} htmlFor="m25-exc-delay"><span>{L.delay}</span>
     <input id="m25-exc-delay" type="text" inputMode="numeric" value={delay} onChange={e=>setDelay(e.target.value)} aria-invalid={delay!==""&&!delayOk} aria-describedby={delay!==""&&!delayOk?"m25-exc-delay-said":undefined} autoComplete="off"/>
     {delay!==""&&!delayOk&&<small id="m25-exc-delay-said" className="field-error" role="alert">{lang==="fr"?"Écrivez un nombre entier de minutes, de 1 à 1440.":"Write a whole number of minutes, from 1 to 1440."}</small>}</label>}
    <label className={styles.opsField} htmlFor="m25-exc-detail"><span>{L.detail}</span>
     <input id="m25-exc-detail" type="text" maxLength={300} value={detail} onChange={e=>setDetail(e.target.value)} autoComplete="off"/></label>
   </div>
   <div className={styles.opsActions}><button type="submit" className="button-primary" disabled={!raiseValid||busy}><TriangleAlert aria-hidden="true"/>{L.raise}</button></div>
  </form>
  </InFrontDialog>
  <Message notice={notice}/>
  <label className={styles.opsField} htmlFor="m25-exc-filter"><span>{L.filter}</span>
   <select id="m25-exc-filter" value={state} onChange={e=>setState(e.target.value)}>
    <option value="OPEN">{L.open}</option><option value="CLOSED">{L.resolved}</option><option value="ALL">{t("trans.all")}</option></select></label>
  {phase==="loading"&&<p role="status">{L.loading}</p>}
  {phase==="denied"&&<p role="alert">{L.denied}</p>}
  {phase==="unavailable"&&<p role="alert">{L.unavailable}</p>}
  {phase==="ready"&&rows&&(rows.length===0?<p>{L.none}</p>:
   <div className={styles.opsTableWrap} role="region" aria-label={L.exTitle} tabIndex={0}>
    <table className={styles.opsTable}>
     <thead><tr><th scope="col">{t("trans.raised")}</th><th scope="col">{t("trans.trip")}</th><th scope="col">{t("trans.kind")}</th><th scope="col">{t("trans.detail")}</th><th scope="col">{t("trans.status")}</th><th scope="col">{t("trans.action")}</th></tr></thead>
     <tbody>{rows.map(r=>{
      const id=text(r.exception_id);const closed=r.outcome!==null&&r.outcome!==undefined;
      return <tr key={id}>
       <td>{when(r.raised_at)}</td><td><small>{text(r.trip_ref)}</small></td>
       <td>{KINDS[text(r.kind)]||text(r.kind)}{r.delay_minutes?" ("+text(r.delay_minutes)+" min)":""}</td><td>{text(r.detail)}</td>
       <td>{closed?(r.outcome==="RESOLVED"?L.resolved:L.dismissed)+" — "+text(r.resolution_note):L.open}</td>
       <td>{closed?"—":<button type="button" className="button" aria-haspopup="dialog" onClick={()=>{setTarget(id);setNote("");setOutcome("RESOLVED");setFormNotice(null);}}><CircleCheck aria-hidden="true"/>{L.resolve}</button>}</td></tr>;})}</tbody>
    </table></div>)}
  <InFrontDialog open={target!==null} onClose={()=>setTarget(null)} title={L.resolve} icon={CircleCheck} lang={lang==="fr"?"fr":"en"} busy={busy}>
  <Message notice={formNotice}/>
  <form onSubmit={resolve} aria-label={L.resolve}>
   <div className={styles.opsFields}>
    <label className={styles.opsField} htmlFor="m25-exc-outcome"><span>{L.outcome}</span>
     <select id="m25-exc-outcome" value={outcome} onChange={e=>setOutcome(e.target.value)}>
      <option value="RESOLVED">{L.resolved}</option><option value="DISMISSED">{L.dismissed}</option></select></label>
    <label className={styles.opsField} htmlFor="m25-exc-note"><span>{L.note}</span>
     <input id="m25-exc-note" type="text" maxLength={300} value={note} onChange={e=>setNote(e.target.value)} autoComplete="off"/></label>
   </div>
   <div className={styles.opsActions}><button type="submit" className="button-primary" disabled={busy||note.trim().length<5}><Check aria-hidden="true"/>{L.resolve}</button>
    <button type="button" className="button-secondary" onClick={()=>setTarget(null)}><X aria-hidden="true"/>{t("trans.cancel")}</button></div>
  </form>
  </InFrontDialog>
 </section>;
}

/** PA-13 / PA-15: a cost reference for one trip (m25:cost) and the vehicle utilisation report with a print action. The currency is the
 * hospital's default currency from the facility profile; without it nothing is sent. The cost is a reference, not a ledger posting. */
const COST_TEXT={
 en:{costs:"Trip cost",amount:"Amount (in the currency's smallest unit, for example cents)",centre:"Cost centre code",note:"Note reference (optional)",record:"Record cost",recorded:"Cost reference recorded (not posted to the ledger).",
  noCurrency:"The hospital's default currency is not set in the facility settings, so a cost cannot be recorded.",invalid:"Choose a trip, enter a whole amount and a cost centre code.",
  report:"Vehicle utilisation",from:"From",to:"To",show:"Show report",print:"Print report",vehicle:"Vehicle",trips:"Trips",completed:"Completed",cancelled:"Cancelled",inProgress:"In progress",minutes:"Active minutes",none:"No trip in this period.",
  badRange:"Choose a start before the end, at most 366 days apart.",title:"Vehicle utilisation report"},
 fr:{costs:"Coût du trajet",amount:"Montant (dans la plus petite unité de la devise, par exemple les centimes)",centre:"Code du centre de coût",note:"Référence de note (facultatif)",record:"Enregistrer le coût",recorded:"Référence de coût enregistrée (non comptabilisée).",
  noCurrency:"La devise par défaut de l'hôpital n'est pas définie dans les paramètres de l'établissement ; aucun coût ne peut être enregistré.",invalid:"Choisissez un trajet, saisissez un montant entier et un code de centre de coût.",
  report:"Utilisation des véhicules",from:"Du",to:"Au",show:"Afficher le rapport",print:"Imprimer le rapport",vehicle:"Véhicule",trips:"Trajets",completed:"Terminés",cancelled:"Annulés",inProgress:"En cours",minutes:"Minutes actives",none:"Aucun trajet sur cette période.",
  badRange:"Choisissez un début avant la fin, au plus 366 jours d'écart.",title:"Rapport d'utilisation des véhicules"}
} as const;
/** Records the cost of a trip in the hospital's currency. */
function TripCosts(){
 const {t,lang}=useT();const C=COST_TEXT[lang==="fr"?"fr":"en"];
 const profile=useFacilityProfile();const currency=profile.values.defaultCurrency&&/^[A-Z]{3}$/.test(profile.values.defaultCurrency)?profile.values.defaultCurrency:null;
 const [trip,setTrip]=useState(""),[amount,setAmount]=useState(""),[centre,setCentre]=useState(""),[note,setNote]=useState("");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const valid=uuid.test(trip.trim())&&/^\d{1,13}$/.test(amount.trim())&&/^[A-Za-z0-9][A-Za-z0-9 ._:/#-]{0,159}$/.test(centre.trim())&&(note.trim()===""||/^[A-Za-z0-9][A-Za-z0-9 ._:/#-]{0,159}$/.test(note.trim()));
 async function submit(e:FormEvent){
  e.preventDefault();if(busy)return;
  if(!currency){setNotice({kind:"error",text:C.noCurrency});return;}
  if(!valid){setNotice({kind:"error",text:C.invalid});return;}
  setBusy(true);setNotice(null);
  try{
   await call("trips/"+trip.trim()+"/costs",{amountMinor:Number(amount.trim()),currency,costCentreRef:centre.trim(),noteRef:note.trim()||null});
   setNotice({kind:"ok",text:C.recorded});setAmount("");setNote("");
  }catch(err){setNotice({kind:"error",text:message(err,t)});}
  finally{setBusy(false);}
 }
 return <section className={styles.opsPanel} aria-labelledby="m25-cost-h">
  <div className={styles.opsHeader}><h3 id="m25-cost-h">{C.costs}</h3></div>
  {!currency&&<p role="alert">{C.noCurrency}</p>}
  <form onSubmit={submit}>
   <div className={styles.opsFields}>
    <TripField id="m25-cost-trip" value={trip} onChange={setTrip}/>
    <label className={styles.opsField} htmlFor="m25-cost-amount"><span>{C.amount}{currency?" · "+currency:""}</span>
     <input id="m25-cost-amount" inputMode="numeric" maxLength={13} value={amount} onChange={e=>setAmount(e.target.value)} autoComplete="off"/></label>
    <label className={styles.opsField} htmlFor="m25-cost-centre"><span>{C.centre}</span>
     <input id="m25-cost-centre" maxLength={80} value={centre} onChange={e=>setCentre(e.target.value)} autoComplete="off" spellCheck={false}/></label>
    <label className={styles.opsField} htmlFor="m25-cost-note"><span>{C.note}</span>
     <input id="m25-cost-note" maxLength={80} value={note} onChange={e=>setNote(e.target.value)} autoComplete="off" spellCheck={false}/></label>
   </div>
   <div className={styles.opsActions}><button type="submit" className="button" disabled={busy||!currency}><Receipt aria-hidden="true"/>{C.record}</button></div>
  </form>
  <Message notice={notice}/>
 </section>;
}
/** Use of the vehicles in a period. */
function Utilisation(){
 const {t,lang}=useT();const C=COST_TEXT[lang==="fr"?"fr":"en"];
 const [from,setFrom]=useState(""),[to,setTo]=useState("");
 const [rows,setRows]=useState<Record<string,unknown>[]|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const [names,setNames]=useState<Record<string,string>>({}),/* The days these figures were asked for: they stay when the fields are changed afterwards. */[covers,setCovers]=useState("");
 useEffect(()=>{let live=true;void fetch("/api/operations/proxy/M25/items",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
  .then(r=>r.ok?r.json():[]).then((items:{id?:string;fields?:Record<string,unknown>}[])=>{if(!live||!Array.isArray(items))return;
   const m:Record<string,string>={};for(const it of items)if(typeof it.id==="string"&&it.fields&&(it.fields.title||it.fields.plate||it.fields.registration))m[it.id]=String(it.fields.title??it.fields.plate??it.fields.registration);setNames(m);})
  .catch(()=>{});return()=>{live=false;};},[]);
 const vehicle=(ref:unknown)=>{const v=typeof ref==="string"?ref:"";return names[v]??(uuid.test(v)?(lang==="fr"?"Véhicule (nom indisponible)":"Vehicle (name not available)"):text(v));};
 async function show(e:FormEvent){
  e.preventDefault();
  const f=new Date(facilityInputToIso(from)),u=new Date(facilityInputToIso(to));
  if(Number.isNaN(f.getTime())||Number.isNaN(u.getTime())||u<=f||(u.getTime()-f.getTime())>REPORT_MAX_MS){setNotice({kind:"error",text:C.badRange});return;}
  setBusy(true);setNotice(null);
  try{setRows(await call<Record<string,unknown>[]>("reports/utilization?from="+encodeURIComponent(f.toISOString())+"&to="+encodeURIComponent(u.toISOString())+"&limit=200"));setCovers(when(f.toISOString())+" – "+when(u.toISOString()));}
  catch(err){setRows(null);setNotice({kind:"error",text:message(err,t)});}
  finally{setBusy(false);}
 }
 const line=(r:Record<string,unknown>)=>[vehicle(r.vehicle_ref??r.vehicleRef),r.trips,r.completed,r.cancelled,r.in_progress??r.inProgress,r.active_minutes??r.activeMinutes].map(v=>typeof v==="number"?v:text(v));
 const total=(a:string,b=a)=>(rows??[]).reduce((n,r)=>n+(Number(r[a]??r[b])||0),0);
 const print=()=>printDocument(docFromReport({title:C.title,period:covers,figures:(rows??[]).length&&(rows??[]).length<200?[{label:C.trips,value:total("trips")},{label:C.completed,value:total("completed")},{label:C.cancelled,value:total("cancelled")},{label:C.inProgress,value:total("in_progress","inProgress")}]:undefined,tables:[{columns:[C.vehicle,C.trips,C.completed,C.cancelled,C.inProgress,C.minutes],rows:(rows??[]).map(line)}],record:{kind:"TRANSPORT_REPORT"}}),lang==="fr"?"fr":"en");
 return <section className={styles.opsPanel} aria-labelledby="m25-util-h">
  <div className={styles.opsHeader}><h3 id="m25-util-h">{C.report}</h3></div>
  <form onSubmit={show}>
   <div className={styles.opsFields}>
    <FacilityDateTimeInput id="m25-util-from" label={C.from} lang={lang} value={from} onChange={setFrom}/>
    <FacilityDateTimeInput id="m25-util-to" label={C.to} lang={lang} value={to} onChange={setTo}/>
   </div>
   <div className={styles.opsActions}><button type="submit" className="button" disabled={busy}><BarChart3 aria-hidden="true"/>{C.show}</button>
    {rows&&rows.length>0&&<button type="button" className="button" aria-haspopup="dialog" onClick={print}><Printer aria-hidden="true"/>{C.print}</button>}</div>
  </form>
  <Message notice={notice}/>
  {rows&&(rows.length===0?<p>{C.none}</p>:<div className={styles.opsTableWrap} role="region" aria-label={C.title}><table className={styles.opsTable}>
   <caption>{C.title} · {covers}</caption>
   <thead><tr><th scope="col">{C.vehicle}</th><th scope="col">{C.trips}</th><th scope="col">{C.completed}</th><th scope="col">{C.cancelled}</th><th scope="col">{C.inProgress}</th><th scope="col">{C.minutes}</th></tr></thead>
   <tbody>{rows.map((r,i)=><tr key={i}><td>{vehicle(r.vehicle_ref??r.vehicleRef)}</td><td>{text(r.trips)}</td><td>{text(r.completed)}</td><td>{text(r.cancelled)}</td><td>{text(r.in_progress??r.inProgress)}</td><td>{text(r.active_minutes??r.activeMinutes)}</td></tr>)}</tbody>
  </table></div>)}
 </section>;
}

export function TransportActionsPanel({screenId}:{screenId:string}){
 if(screenId==="M25-S02")return <><TripCosts/><Utilisation/></>;
 if(screenId==="M25-S03")return <DispatchResponse/>;
 if(screenId==="M25-S04")return <TripEvent/>;
 if(screenId==="M25-S05")return <Exceptions/>;
 return null;
}
