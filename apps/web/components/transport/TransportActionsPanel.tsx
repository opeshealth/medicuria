"use client";
import {showTime} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import type {FormEvent} from "react";
import {Check,CircleCheck,Plus,Send,TriangleAlert,X} from "lucide-react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import styles from "../../app/workforce/operations/operations.module.css";
import {FacilityDateTimeInput,StateMessage} from "../dashboards/kit";
import {codeLabel,useLabels,useT,type TFn} from "../OpsLang";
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
async function call<T>(path:string,body?:unknown):Promise<T>{
 const res=await fetch(base+path,{
  method:body===undefined?"GET":"POST",credentials:"same-origin",cache:"no-store",
  headers:{Accept:"application/json",...(body===undefined?{}:{"Content-Type":"application/json","x-synq-ops-csrf":csrf()})},
  ...(body===undefined?{}:{body:JSON.stringify(body)})
 });
 let value:unknown;
 try{value=await res.json();}catch{throw new Error("operations_unavailable");}
 if(!res.ok){
  const code=value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable";
  throw new Error(res.status===401||res.status===403?"capability_denied":code);
 }
 return value as T;
}
function message(e:unknown,t:TFn){
 const code=e instanceof Error?e.message:"operations_unavailable";
 return ERRORS_K[code]?t(ERRORS_K[code]):(code==="operations_unavailable"?t(L_K.unavailable):code.replaceAll("_"," "));
}
function newKey(){
 const c=typeof crypto!=="undefined"&&"randomUUID" in crypto?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2);
 return "ui-"+c;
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

function TripEvent(){
 const {t,lang}=useT();const L=useLabels(L_K);const EVENTS=useLabels(EVENTS_K);
 const [trip,setTrip]=useState("");
 const [type,setType]=useState("PICKUP");
 const [at,setAt]=useState("");
 const [lat,setLat]=useState("");
 const [lon,setLon]=useState("");
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<Notice>(null);
 const atOk=at===""||!Number.isNaN(new Date(at).getTime());
 const pos=(lat===""&&lon==="")||(lat!==""&&lon!==""&&!Number.isNaN(Number(lat))&&!Number.isNaN(Number(lon)));
 const valid=uuid.test(trip.trim())&&atOk&&pos&&(type!=="POSITION"||lat!=="");
 async function submit(e:FormEvent){
  e.preventDefault();if(!valid||busy)return;
  setBusy(true);setNotice(null);
  try{
   const occurredAt=(at===""?new Date():new Date(at)).toISOString();
   const r=await call<{duplicate:boolean}>("trips/"+trip.trim()+"/events",{type,occurredAt,
    latitude:lat===""?null:Number(lat),longitude:lon===""?null:Number(lon),source:"web-console",sourceEventId:newKey()});
   setNotice({kind:"ok",text:r.duplicate?t("trans.alreadyRecorded"):t("trans.recorded")});
  }catch(err){setNotice({kind:"error",text:message(err,t)});}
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

function Exceptions(){
 const {lang,t}=useT();const L=useLabels(L_K);const shipped=useLabels(KINDS_K);
 const kinds=useFacilityCodes("/api/operations/proxy/M25/facility-settings","exception_kinds",Object.keys(KINDS_K),lang,c=>shipped[c]||c.replaceAll("_"," "));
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
 const reload=useCallback(()=>setTick(n=>n+1),[]);
 useEffect(()=>{
  let current=true;setPhase("loading");
  call<Row[]>("exceptions?state="+state+"&limit=50")
   .then(v=>{if(current){setRows(v);setPhase("ready");}})
   .catch(e=>{if(current){setRows(null);setPhase(e instanceof Error&&e.message==="capability_denied"?"denied":"unavailable");}});
  return ()=>{current=false;};
 },[state,tick]);
 useAutoRefresh(reload,phase==="ready"&&!busy&&target===null);
 const delayOk=kind==="DELAY"?/^\d{1,4}$/.test(delay)&&Number(delay)>=1&&Number(delay)<=1440:true;
 const raiseValid=uuid.test(trip.trim())&&delayOk&&detail.trim().length>=5;
 async function raise(e:FormEvent){
  e.preventDefault();if(!raiseValid||busy)return;
  setBusy(true);setNotice(null);
  try{
   await call("trips/"+trip.trim()+"/exceptions",{kind,delayMinutes:kind==="DELAY"?Number(delay):null,detail:detail.trim(),idempotencyKey:newKey()});
   setDetail("");setDelay("");setNotice({kind:"ok",text:t("trans.recorded")});reload();
  }catch(err){setNotice({kind:"error",text:message(err,t)});}
  finally{setBusy(false);}
 }
 async function resolve(e:FormEvent){
  e.preventDefault();if(target===null||busy||note.trim().length<5)return;
  setBusy(true);setNotice(null);
  try{
   await call("exceptions/"+target+"/resolve",{outcome,note:note.trim()});
   setTarget(null);setNote("");setNotice({kind:"ok",text:t("trans.recorded")});reload();
  }catch(err){setNotice({kind:"error",text:message(err,t)});}
  finally{setBusy(false);}
 }
 return <section className={styles.opsPanel} aria-labelledby="m25-exc-h">
  <div className={styles.opsHeader}><h3 id="m25-exc-h">{L.exTitle}</h3></div>
  <p role="note">{L.independence}</p>
  <form onSubmit={raise} aria-label={L.raise}>
   <div className={styles.opsFields}>
    <TripField id="m25-exc-trip" value={trip} onChange={setTrip}/>
    <label className={styles.opsField} htmlFor="m25-exc-kind"><span>{L.kind}</span>
     <select id="m25-exc-kind" value={kind} onChange={e=>setKind(e.target.value)}>
      {kinds.map(k=><option key={k.code} value={k.code}>{k.label}</option>)}</select></label>
    {kind==="DELAY"&&<label className={styles.opsField} htmlFor="m25-exc-delay"><span>{L.delay}</span>
     <input id="m25-exc-delay" type="text" inputMode="numeric" value={delay} onChange={e=>setDelay(e.target.value)} aria-invalid={delay!==""&&!delayOk} autoComplete="off"/></label>}
    <label className={styles.opsField} htmlFor="m25-exc-detail"><span>{L.detail}</span>
     <input id="m25-exc-detail" type="text" maxLength={300} value={detail} onChange={e=>setDetail(e.target.value)} autoComplete="off"/></label>
   </div>
   <div className={styles.opsActions}><button type="submit" className="button" disabled={!raiseValid||busy}><TriangleAlert aria-hidden="true"/>{L.raise}</button></div>
  </form>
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
       <td>{closed?"—":<button type="button" className="button" onClick={()=>{setTarget(id);setNote("");setOutcome("RESOLVED");}}><CircleCheck aria-hidden="true"/>{L.resolve}</button>}</td></tr>;})}</tbody>
    </table></div>)}
  {target!==null&&<form onSubmit={resolve} aria-label={L.resolve}>
   <div className={styles.opsFields}>
    <label className={styles.opsField} htmlFor="m25-exc-outcome"><span>{L.outcome}</span>
     <select id="m25-exc-outcome" value={outcome} onChange={e=>setOutcome(e.target.value)}>
      <option value="RESOLVED">{L.resolved}</option><option value="DISMISSED">{L.dismissed}</option></select></label>
    <label className={styles.opsField} htmlFor="m25-exc-note"><span>{L.note}</span>
     <input id="m25-exc-note" type="text" maxLength={300} value={note} onChange={e=>setNote(e.target.value)} autoComplete="off"/></label>
   </div>
   <div className={styles.opsActions}><button type="submit" className="button" disabled={busy||note.trim().length<5}><Check aria-hidden="true"/>{L.resolve}</button>
    <button type="button" className="button" onClick={()=>setTarget(null)}><X aria-hidden="true"/>{t("trans.cancel")}</button></div>
  </form>}
 </section>;
}

export function TransportActionsPanel({screenId}:{screenId:string}){
 if(screenId==="M25-S03")return <DispatchResponse/>;
 if(screenId==="M25-S04")return <TripEvent/>;
 if(screenId==="M25-S05")return <Exceptions/>;
 return null;
}
