"use client";
import {useCallback,useEffect,useState} from "react";
import type {FormEvent} from "react";
import styles from "../../app/workforce/operations/operations.module.css";

/**
 * M25 execution and exception actions mounted on the EXISTING canonical screens (no new route):
 * M25-S03 driver dispatch response, M25-S04 trip event log, M25-S05 trip exceptions (raise, independent resolution, list).
 * Every call is a same-origin request through the allow-listed operations proxy; tenant, facility and actor come from the verified session
 * on the server, never from this page. The service decides every outcome: this panel never moves a trip between states, never waives a proof
 * and never decides clinical priority. A refusal is shown as the server stated it.
 */
type Row=Record<string,string|number|boolean|null>;
type Notice={kind:"ok"|"error";text:string}|null;
const uuid=/^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}$/;
const base="/api/operations/proxy/M25/transport/";
const L={
 trip:"Trip identifier · Identifiant de la course",
 respondTitle:"Driver dispatch response · Réponse du conducteur à la répartition",
 accept:"Accept · Accepter",reject:"Reject · Refuser",decision:"Decision · Décision",
 reason:"Reason (required when rejecting, 5-200 characters) · Motif (obligatoire en cas de refus, 5-200 caractères)",
 send:"Send · Envoyer",
 eventTitle:"Record a trip event · Enregistrer un événement de course",
 eventType:"Event type · Type d'événement",occurred:"Occurred at (UTC) · Survenu à (UTC)",
 lat:"Latitude (optional) · Latitude (facultatif)",lon:"Longitude (optional) · Longitude (facultatif)",
 record:"Record event · Enregistrer l'événement",
 exTitle:"Trip exceptions · Exceptions de course",raise:"Raise exception · Signaler une exception",
 kind:"Exception kind · Nature de l'exception",delay:"Delay in minutes (delay only) · Retard en minutes (retard seulement)",
 detail:"Operational description, 5-300 characters, no patient identifiers · Description opérationnelle, 5-300 caractères, sans identifiant patient",
 filter:"Show · Afficher",refresh:"Refresh · Actualiser",none:"No exceptions · Aucune exception",
 resolve:"Resolve · Traiter",outcome:"Outcome · Issue",note:"Resolution note, 5-300 characters · Note de traitement, 5-300 caractères",
 resolved:"Resolved · Résolue",dismissed:"Dismissed · Écartée",open:"Open · Ouverte",
 independence:"An exception must be resolved by someone other than the person who raised it. Resuming an escalated trip or cancelling a dispatched trip is only possible after such a resolution. · Une exception doit être traitée par une autre personne que celle qui l'a signalée. La reprise d'une course escaladée ou l'annulation d'une course répartie n'est possible qu'après ce traitement.",
 denied:"You do not have permission for this · Vous n'avez pas l'autorisation pour ceci",
 loading:"Loading… · Chargement…",unavailable:"Transport data is temporarily unavailable · Données de transport indisponibles"
};
const KINDS:Record<string,string>={
 DELAY:"Delay · Retard",VEHICLE_ISSUE:"Vehicle issue · Problème de véhicule",CANCELLATION_REQUEST:"Cancellation request · Demande d'annulation",
 ESCALATION:"Escalation · Escalade",OTHER:"Other · Autre"
};
const EVENTS:Record<string,string>={PICKUP:"Pickup · Prise en charge",DEPARTED:"Departed · Départ",ARRIVED:"Arrived · Arrivée",POSITION:"Position fix · Position"};
const ERRORS:Record<string,string>={
 capability_denied:"Your role does not allow this action · Votre rôle n'autorise pas cette action",
 not_found:"Not found in your facility · Introuvable dans votre établissement",
 not_assigned_driver:"Only the assigned driver or a dispatcher can do this · Seuls le conducteur assigné ou un régulateur le peuvent",
 trip_not_dispatched:"The trip is not dispatched · La course n'est pas répartie",
 already_responded:"A response was already recorded · Une réponse est déjà enregistrée",
 reason_required:"A reason of 5-200 characters is required · Un motif de 5-200 caractères est requis",
 trip_not_trackable:"This trip can no longer be tracked · Cette course n'est plus suivie",
 trip_not_escalated:"An escalation exception needs an escalated trip · Une exception d'escalade exige une course escaladée",
 trip_not_cancellable_by_exception:"The trip is not in a state that can be cancelled by request · La course ne peut pas être annulée sur demande dans cet état",
 maker_checker_denied:"You raised this exception; someone else must resolve it · Vous avez signalé cette exception ; une autre personne doit la traiter",
 already_resolved:"Already resolved · Déjà traitée",
 idempotency_key_reused:"This submission conflicts with an earlier one · Cet envoi est en conflit avec un envoi précédent",
 event_before_assignment:"The event predates the assignment · L'événement précède l'affectation",
 event_in_future:"The event time is in the future · L'heure de l'événement est dans le futur"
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
function message(e:unknown){
 const code=e instanceof Error?e.message:"operations_unavailable";
 return ERRORS[code]||(code==="operations_unavailable"?L.unavailable:code.replaceAll("_"," "));
}
function newKey(){
 const c=typeof crypto!=="undefined"&&"randomUUID" in crypto?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2);
 return "ui-"+c;
}
function text(v:unknown){return v===null||v===undefined||v===""?"—":String(v);}
function when(v:unknown){
 if(typeof v==="number")return new Date(v).toISOString().replace("T"," ").slice(0,16)+" UTC";
 if(typeof v!=="string")return "—";
 const d=new Date(v);
 return Number.isNaN(d.getTime())?"—":d.toISOString().replace("T"," ").slice(0,16)+" UTC";
}
function Message({notice}:{notice:Notice}){
 if(notice===null)return null;
 return notice.kind==="error"?<p role="alert">{notice.text}</p>:<p role="status">{notice.text}</p>;
}
function TripField({id,value,onChange}:{id:string;value:string;onChange:(v:string)=>void}){
 const ok=value===""||uuid.test(value.trim());
 return <label className={styles.opsField} htmlFor={id}><span>{L.trip}</span>
  <input id={id} name="tripId" type="text" value={value} onChange={e=>onChange(e.target.value)} aria-invalid={!ok} autoComplete="off"/></label>;
}

function DispatchResponse(){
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
  }catch(err){setNotice({kind:"error",text:message(err)});}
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
   <div className={styles.opsActions}><button type="submit" disabled={!valid||busy}>{L.send}</button></div>
  </form>
  <Message notice={notice}/>
 </section>;
}

function TripEvent(){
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
   setNotice({kind:"ok",text:r.duplicate?"Already recorded · Déjà enregistré":"Recorded · Enregistré"});
  }catch(err){setNotice({kind:"error",text:message(err)});}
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
    <label className={styles.opsField} htmlFor="m25-event-at"><span>{L.occurred}</span>
     <input id="m25-event-at" type="datetime-local" value={at} onChange={e=>setAt(e.target.value)} aria-invalid={!atOk}/></label>
    <label className={styles.opsField} htmlFor="m25-event-lat"><span>{L.lat}</span>
     <input id="m25-event-lat" type="text" inputMode="decimal" value={lat} onChange={e=>setLat(e.target.value)} autoComplete="off"/></label>
    <label className={styles.opsField} htmlFor="m25-event-lon"><span>{L.lon}</span>
     <input id="m25-event-lon" type="text" inputMode="decimal" value={lon} onChange={e=>setLon(e.target.value)} autoComplete="off"/></label>
   </div>
   <div className={styles.opsActions}><button type="submit" disabled={!valid||busy}>{L.record}</button></div>
  </form>
  <Message notice={notice}/>
 </section>;
}

function Exceptions(){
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
 const delayOk=kind==="DELAY"?/^\d{1,4}$/.test(delay)&&Number(delay)>=1&&Number(delay)<=1440:true;
 const raiseValid=uuid.test(trip.trim())&&delayOk&&detail.trim().length>=5;
 async function raise(e:FormEvent){
  e.preventDefault();if(!raiseValid||busy)return;
  setBusy(true);setNotice(null);
  try{
   await call("trips/"+trip.trim()+"/exceptions",{kind,delayMinutes:kind==="DELAY"?Number(delay):null,detail:detail.trim(),idempotencyKey:newKey()});
   setDetail("");setDelay("");setNotice({kind:"ok",text:"Recorded · Enregistré"});reload();
  }catch(err){setNotice({kind:"error",text:message(err)});}
  finally{setBusy(false);}
 }
 async function resolve(e:FormEvent){
  e.preventDefault();if(target===null||busy||note.trim().length<5)return;
  setBusy(true);setNotice(null);
  try{
   await call("exceptions/"+target+"/resolve",{outcome,note:note.trim()});
   setTarget(null);setNote("");setNotice({kind:"ok",text:"Recorded · Enregistré"});reload();
  }catch(err){setNotice({kind:"error",text:message(err)});}
  finally{setBusy(false);}
 }
 return <section className={styles.opsPanel} aria-labelledby="m25-exc-h">
  <div className={styles.opsHeader}><h3 id="m25-exc-h">{L.exTitle}</h3><button type="button" onClick={reload}>{L.refresh}</button></div>
  <p role="note">{L.independence}</p>
  <form onSubmit={raise} aria-label={L.raise}>
   <div className={styles.opsFields}>
    <TripField id="m25-exc-trip" value={trip} onChange={setTrip}/>
    <label className={styles.opsField} htmlFor="m25-exc-kind"><span>{L.kind}</span>
     <select id="m25-exc-kind" value={kind} onChange={e=>setKind(e.target.value)}>
      {Object.entries(KINDS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    {kind==="DELAY"&&<label className={styles.opsField} htmlFor="m25-exc-delay"><span>{L.delay}</span>
     <input id="m25-exc-delay" type="text" inputMode="numeric" value={delay} onChange={e=>setDelay(e.target.value)} aria-invalid={delay!==""&&!delayOk} autoComplete="off"/></label>}
    <label className={styles.opsField} htmlFor="m25-exc-detail"><span>{L.detail}</span>
     <input id="m25-exc-detail" type="text" maxLength={300} value={detail} onChange={e=>setDetail(e.target.value)} autoComplete="off"/></label>
   </div>
   <div className={styles.opsActions}><button type="submit" disabled={!raiseValid||busy}>{L.raise}</button></div>
  </form>
  <Message notice={notice}/>
  <label className={styles.opsField} htmlFor="m25-exc-filter"><span>{L.filter}</span>
   <select id="m25-exc-filter" value={state} onChange={e=>setState(e.target.value)}>
    <option value="OPEN">{L.open}</option><option value="CLOSED">{L.resolved}</option><option value="ALL">All · Toutes</option></select></label>
  {phase==="loading"&&<p role="status">{L.loading}</p>}
  {phase==="denied"&&<p role="alert">{L.denied}</p>}
  {phase==="unavailable"&&<p role="alert">{L.unavailable}</p>}
  {phase==="ready"&&rows&&(rows.length===0?<p>{L.none}</p>:
   <div className={styles.opsTableWrap} role="region" aria-label={L.exTitle} tabIndex={0}>
    <table className={styles.opsTable}>
     <thead><tr><th scope="col">Raised · Signalée</th><th scope="col">Trip · Course</th><th scope="col">Kind · Nature</th><th scope="col">Detail · Détail</th><th scope="col">Status · Statut</th><th scope="col">Action · Action</th></tr></thead>
     <tbody>{rows.map(r=>{
      const id=text(r.exception_id);const closed=r.outcome!==null&&r.outcome!==undefined;
      return <tr key={id}>
       <td>{when(r.raised_at)}</td><td><small>{text(r.trip_ref)}</small></td>
       <td>{KINDS[text(r.kind)]||text(r.kind)}{r.delay_minutes?" ("+text(r.delay_minutes)+" min)":""}</td><td>{text(r.detail)}</td>
       <td>{closed?(r.outcome==="RESOLVED"?L.resolved:L.dismissed)+" — "+text(r.resolution_note):L.open}</td>
       <td>{closed?"—":<button type="button" onClick={()=>{setTarget(id);setNote("");setOutcome("RESOLVED");}}>{L.resolve}</button>}</td></tr>;})}</tbody>
    </table></div>)}
  {target!==null&&<form onSubmit={resolve} aria-label={L.resolve}>
   <div className={styles.opsFields}>
    <label className={styles.opsField} htmlFor="m25-exc-outcome"><span>{L.outcome}</span>
     <select id="m25-exc-outcome" value={outcome} onChange={e=>setOutcome(e.target.value)}>
      <option value="RESOLVED">{L.resolved}</option><option value="DISMISSED">{L.dismissed}</option></select></label>
    <label className={styles.opsField} htmlFor="m25-exc-note"><span>{L.note}</span>
     <input id="m25-exc-note" type="text" maxLength={300} value={note} onChange={e=>setNote(e.target.value)} autoComplete="off"/></label>
   </div>
   <div className={styles.opsActions}><button type="submit" disabled={busy||note.trim().length<5}>{L.resolve}</button>
    <button type="button" onClick={()=>setTarget(null)}>Cancel · Annuler</button></div>
  </form>}
 </section>;
}

export function TransportActionsPanel({screenId}:{screenId:string}){
 if(screenId==="M25-S03")return <DispatchResponse/>;
 if(screenId==="M25-S04")return <TripEvent/>;
 if(screenId==="M25-S05")return <Exceptions/>;
 return null;
}
