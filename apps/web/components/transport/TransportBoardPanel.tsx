"use client";
import {useCallback,useEffect,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {TransportActionsPanel} from "./TransportActionsPanel";

/**
 * Read-only M25 dispatch board and trip timeline mounted on the EXISTING canonical screens (no new route):
 * M25-S01/S03 board (active trips + latest vehicle fix with explicit freshness), M25-S04/S05 trip timeline with the status of the
 * patient-transfer proofs. Every call is a same-origin GET through the allow-listed operations proxy. This panel never creates,
 * transitions, issues a proof or dispatches anything; a missing fix is shown as "no fix", an old fix as "stale", never as current.
 */
type Row=Record<string,string|number|boolean|null>;
type Board={gpsProvider:string;trips:Row[];vehicles:Row[]};
type Phase="loading"|"ready"|"denied"|"unavailable";
const L={
 board:"Dispatch board · Tableau de répartition",trips:"Active trips · Courses en cours",vehicles:"Vehicle positions · Positions des véhicules",
 timeline:"Trip timeline · Chronologie de la course",none:"No active trips · Aucune course en cours",noEvents:"No recorded events · Aucun événement enregistré",
 denied:"You do not have permission to view this · Vous n'avez pas l'autorisation de voir ceci",
 unavailable:"Transport data is temporarily unavailable · Données de transport indisponibles",loading:"Loading… · Chargement…",
 refresh:"Refresh · Actualiser",gps:"GPS provider · Fournisseur GPS",
 gpsOff:"Not configured: positions only arrive from signed provider callbacks · Non configuré : les positions n'arrivent que par rappels signés",
 tripId:"Trip identifier · Identifiant de la course",show:"Show timeline · Afficher la chronologie",
 patientProofs:"Patient-transfer consent and receiving-facility acceptance are external proofs; handover is refused without them · Le consentement du patient et l'acceptation de l'établissement receveur sont des preuves externes ; le transfert est refusé sans elles"
};
const FRESH:Record<string,string>={CURRENT:"Current · Actuelle",STALE:"Stale · Périmée",NO_FIX:"No fix · Aucune position"};
const uuid=/^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}$/;
const base="/api/operations/proxy/M25/transport/";
async function get<T>(path:string):Promise<T>{
 const res=await fetch(base+path,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
 if(res.status===401||res.status===403)throw Object.assign(new Error("denied"),{denied:true});
 if(!res.ok)throw new Error("unavailable");
 return await res.json() as T;
}
function text(value:unknown){return value===null||value===undefined||value===""?"—":String(value);}
function when(value:unknown){
 if(typeof value==="number")return new Date(value).toISOString().replace("T"," ").slice(0,16)+" UTC";
 if(typeof value!=="string")return "—";
 const date=new Date(value);
 return Number.isNaN(date.getTime())?"—":date.toISOString().replace("T"," ").slice(0,16)+" UTC";
}
function Gate({phase}:{phase:Phase}){
 if(phase==="loading")return <p role="status">{L.loading}</p>;
 if(phase==="denied")return <p role="alert">{L.denied}</p>;
 if(phase==="unavailable")return <p role="alert">{L.unavailable}</p>;
 return null;
}
function useRead<T>(path:string|null){
 const [phase,setPhase]=useState<Phase>("loading");
 const [data,setData]=useState<T|null>(null);
 const [tick,setTick]=useState(0);
 useEffect(()=>{
  if(path===null){setData(null);return;}
  let current=true;setPhase("loading");
  get<T>(path).then(v=>{if(current){setData(v);setPhase("ready");}})
   .catch(e=>{if(current){setData(null);setPhase((e as {denied?:boolean}).denied?"denied":"unavailable");}});
  return ()=>{current=false;};
 },[path,tick]);
 return {phase,data,reload:useCallback(()=>setTick(n=>n+1),[])};
}
function BoardView(){
 const {phase,data,reload}=useRead<Board>("board?limit=50&staleAfterMinutes=15");
 return <section className={styles.opsPanel} aria-labelledby="m25-board-h">
  <div className={styles.opsHeader}><h3 id="m25-board-h">{L.board}</h3><button type="button" onClick={reload}>{L.refresh}</button></div>
  <Gate phase={phase}/>
  {phase==="ready"&&data&&<>
   <p role="note"><strong>{L.gps}:</strong> {data.gpsProvider==="NOT_CONFIGURED"?L.gpsOff:text(data.gpsProvider)}</p>
   <h4>{L.trips}</h4>
   {data.trips.length===0?<p>{L.none}</p>:
    <div className={styles.opsTableWrap} role="region" aria-label={L.trips} tabIndex={0}>
     <table className={styles.opsTable}>
      <thead><tr><th scope="col">Trip · Course</th><th scope="col">State · État</th><th scope="col">Priority · Priorité</th><th scope="col">Route · Trajet</th><th scope="col">Driver response · Réponse</th><th scope="col">Kind · Nature</th></tr></thead>
      <tbody>{data.trips.map(r=><tr key={text(r.trip_id)}>
       <td>{text(r.title)}<br/><small>{text(r.trip_id)}</small></td><td>{text(r.status).replaceAll("_"," ")}</td><td>{text(r.priority)}</td>
       <td>{text(r.origin_ref)} → {text(r.destination_ref)}</td><td>{text(r.driver_response)}</td><td>{text(r.transfer_kind)}</td></tr>)}</tbody>
     </table></div>}
   <h4>{L.vehicles}</h4>
   <div className={styles.opsTableWrap} role="region" aria-label={L.vehicles} tabIndex={0}>
    <table className={styles.opsTable}>
     <thead><tr><th scope="col">Vehicle · Véhicule</th><th scope="col">State · État</th><th scope="col">Position · Position</th><th scope="col">Fix time · Heure</th><th scope="col">Freshness · Fraîcheur</th><th scope="col">On trip · En course</th></tr></thead>
     <tbody>{data.vehicles.map(r=><tr key={text(r.vehicle_id)}>
      <td>{text(r.plate)}</td><td>{text(r.vehicle_status).replaceAll("_"," ")}</td>
      <td>{r.freshness==="NO_FIX"?"—":text(r.latitude)+", "+text(r.longitude)}</td>
      <td>{r.freshness==="NO_FIX"?"—":when(r.recorded_at)}</td>
      <td>{FRESH[text(r.freshness)]||text(r.freshness)}</td><td>{r.on_trip?"Yes · Oui":"No · Non"}</td></tr>)}</tbody>
    </table></div>
  </>}
 </section>;
}
function TimelineView(){
 const [input,setInput]=useState("");
 const [trip,setTrip]=useState<string|null>(null);
 const {phase,data,reload}=useRead<Row[]>(trip===null?null:"trips/"+trip+"/timeline?limit=200");
 const valid=uuid.test(input.trim());
 return <section className={styles.opsPanel} aria-labelledby="m25-timeline-h">
  <div className={styles.opsHeader}><h3 id="m25-timeline-h">{L.timeline}</h3></div>
  <form onSubmit={e=>{e.preventDefault();if(valid)setTrip(input.trim());}}>
   <label className={styles.opsField} htmlFor="m25-timeline-trip"><span>{L.tripId}</span>
    <input id="m25-timeline-trip" name="tripId" type="text" value={input} onChange={e=>setInput(e.target.value)} aria-invalid={input!==""&&!valid} autoComplete="off"/></label>
   <button type="submit" disabled={!valid}>{L.show}</button>{trip!==null&&<button type="button" onClick={reload}>{L.refresh}</button>}
  </form>
  <p role="note">{L.patientProofs}</p>
  {trip!==null&&<Gate phase={phase}/>}
  {trip!==null&&phase==="ready"&&data&&(data.length===0?<p>{L.noEvents}</p>:
   <div className={styles.opsTableWrap} role="region" aria-label={L.timeline} tabIndex={0}>
    <table className={styles.opsTable}>
     <thead><tr><th scope="col">Time · Heure</th><th scope="col">Source · Source</th><th scope="col">Event · Événement</th><th scope="col">Detail · Détail</th><th scope="col">Actor · Acteur</th></tr></thead>
     <tbody>{data.map((r,i)=><tr key={i}><td>{when(r.at)}</td><td>{text(r.source).replaceAll("_"," ")}</td><td>{text(r.kind).replaceAll("_"," ")}</td><td>{text(r.detail).replaceAll("_"," ")}</td><td><small>{text(r.actor_id)}</small></td></tr>)}</tbody>
    </table></div>)}
 </section>;
}
export function TransportBoardPanel({screenId}:{screenId:string}){
 // the write forms live in their own component (TransportActionsPanel); this file stays read-only
 if(screenId==="M25-S01")return <BoardView/>;
 if(screenId==="M25-S03")return <><BoardView/><TransportActionsPanel screenId={screenId}/></>;
 if(screenId==="M25-S04"||screenId==="M25-S05")return <><TimelineView/><TransportActionsPanel screenId={screenId}/></>;
 return null;
}
