"use client";
import {stateLabel} from "../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import {History,LayoutGrid,Table2} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import styles from "../../app/workforce/operations/operations.module.css";
import {RefusalState} from "../app-shell/RefusalState";
import {PrintRowsButton} from "../drawn-support/PrintRowsButton";
import {TransportActionsPanel} from "./TransportActionsPanel";
import {codeLabel,langOf,useLabels,useT} from "../OpsLang";
import type {Key} from "../../lib/ops-lang/i18n";

/**
 * Read-only M25 dispatch board and trip timeline mounted on the EXISTING canonical screens (no new route):
 * M25-S01/S03 board (active trips + latest vehicle fix with explicit freshness), M25-S04/S05 trip timeline with the status of the
 * patient-transfer proofs. Every call is a same-origin GET through the allow-listed operations proxy. This panel never creates,
 * transitions, issues a proof or dispatches anything; a missing fix is shown as "no fix", an old fix as "stale", never as current.
 */
type Row=Record<string,string|number|boolean|null>;
/** registerTrips: the trips sent from Dispatch assignment. They stand on this board like the others, and are finished on Trips and handover. */
type Board={gpsProvider:string;trips:Row[];registerTrips?:Row[];vehicles:Row[]};
type Phase="loading"|"ready"|"denied"|"unavailable";
const L_K:Record<string,Key>={
 board:"board.dispatchBoard",trips:"board.activeTrips",vehicles:"board.vehiclePositions",
 timeline:"board.tripTimeline",none:"board.noActiveTrips",noEvents:"board.noRecordedEvents",
 denied:"board.youDoNotHavePermission",
 unavailable:"board.transportDataIsTemporarilyUnavailable",loading:"board.loading",
 gps:"board.gpsProvider",
 gpsOff:"board.notConfiguredPositionsOnlyArrive",
 show:"board.showTimeline",
 patientProofs:"board.patientTransferConsentAndReceiving"
};
const FRESH_K:Record<string,Key>={CURRENT:"board.current",STALE:"board.stale",NO_FIX:"board.noFix"};
const KANBAN_COLS=[
 {id:"requested",en:"Requested",fr:"Demandé",statuses:["REQUESTED","OPEN","PENDING","SCHEDULED"]},
 {id:"dispatched",en:"Dispatched / Assigned",fr:"Affecté / Dispatché",statuses:["DISPATCHED","ASSIGNED","ACCEPTED"]},
 {id:"enroute",en:"En Route / Arriving",fr:"En route / Arrivée",statuses:["EN_ROUTE","IN_TRANSIT","ARRIVING","ON_SITE","PICKED_UP","ARRIVED","HANDED_OVER","ESCALATED"]},
 {id:"closed",en:"Completed / Closed",fr:"Terminé / Clôturé",statuses:["COMPLETED","CLOSED","DELIVERED","CANCELLED"]}
] as const;
const base="/api/operations/proxy/M25/transport/";
async function get<T>(path:string):Promise<T>{
 const res=await fetch(base+path,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
 if(res.status===401||res.status===403){
  let code:string|undefined;
  try{const body=await res.json();if(typeof body?.error==="string")code=body.error;}catch{/* Preserve the existing generic refusal for non-JSON responses. */}
  throw Object.assign(new Error("denied"),{denied:true,status:res.status,code});
 }
 if(!res.ok)throw new Error("unavailable");
 return await res.json() as T;
}
function text(value:unknown){return value===null||value===undefined||value===""?"—":String(value);}
function when(value:unknown){
 if(typeof value==="number")return showTime(value,{utc:true});
 if(typeof value!=="string")return "—";
 const date=new Date(value);
 return Number.isNaN(date.getTime())?"—":showTime(date,{utc:true});
}
function kanbanBucket(status:unknown):typeof KANBAN_COLS[number]["id"]{
 const s=String(status??"").toUpperCase();
 for(const col of KANBAN_COLS){
  if((col.statuses as readonly string[]).includes(s))return col.id;
 }
 return "requested";
}
/** Loading, refused or failed, in words. An inactive shift has its own message. */
function Gate({phase,failure,retry}:{phase:Phase;failure:{status?:number;code?:string}|null;retry:()=>void}){
 const {lang}=useT();const L=useLabels(L_K);
 if(phase==="loading")return <StateMessage kind="loading" message={L.loading} lang={lang}/>;
 if(phase==="denied"&&failure?.status===403&&failure.code==="workforce_shift_inactive")return <div role="alert"><RefusalState status={failure.status} code={failure.code}/></div>;
 if(phase==="denied")return <StateMessage kind="denied" message={L.denied} lang={lang}/>;
 if(phase==="unavailable")return <StateMessage kind="error" message={L.unavailable} onRetry={retry} lang={lang}/>;
 return null;
}
/** Reads one address and keeps it fresh. A background refresh leaves the rows on screen. */
function useRead<T>(path:string|null){
 const [phase,setPhase]=useState<Phase>("loading");
 const [data,setData]=useState<T|null>(null);
 const [failure,setFailure]=useState<{status?:number;code?:string}|null>(null);
 const [tick,setTick]=useState(0);
 const [quiet,setQuiet]=useState(false);
 useEffect(()=>{
  if(path===null){setData(null);return;}
  // A background refresh keeps the rows on screen; only the first read and a retry show the loading state.
  let current=true;if(!quiet)setPhase("loading");setFailure(null);
  get<T>(path).then(v=>{if(current){setData(v);setPhase("ready");}})
   .catch(e=>{if(current){setData(null);setFailure({status:(e as {status?:number}).status,code:(e as {code?:string}).code});setPhase((e as {denied?:boolean}).denied?"denied":"unavailable");}});
  return ()=>{current=false;};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[path,tick]);
 useAutoRefresh(()=>{setQuiet(true);setTick(n=>n+1);},path!==null&&phase==="ready");
 return {phase,data,failure,reload:useCallback(()=>{setQuiet(false);setTick(n=>n+1);},[])};
}
/** Active trips as columns by state or as a table. */
function BoardView(){
 const {lang,t}=useT();const L=useLabels(L_K);const FRESH=useLabels(FRESH_K);
 const {phase,data,failure,reload}=useRead<Board>("board?limit=50");
 const [viewMode,setViewMode]=useState<"kanban"|"table">("kanban");
 const trips=[...(data?.trips??[]),...(data?.registerTrips??[])],cut=(data?.trips.length??0)>=50||(data?.registerTrips?.length??0)>=50;
 const fromPages=(r:Row)=>r.source==="REGISTER"?(lang==="fr"?"Envoyé depuis Affectation. À terminer dans Trajets et remise.":"Sent from Dispatch assignment. Finish it on Trips and handover."):null;
 return <section className={styles.opsPanel} aria-labelledby="m25-board-h">
  <div className={styles.opsHeader}>
   <h3 id="m25-board-h">{L.board}</h3>
   <div className={styles.opsToolbar}>
    <div className={styles.opsViewSwitch} role="group" aria-label={lang==="fr"?"Affichage des trajets":"Trip view mode"}>
     <button type="button" aria-pressed={viewMode==="kanban"} onClick={()=>setViewMode("kanban")}><LayoutGrid aria-hidden="true"/>{lang==="fr"?"Colonnes":"Columns"}</button>
     <button type="button" aria-pressed={viewMode==="table"} onClick={()=>setViewMode("table")}><Table2 aria-hidden="true"/>{lang==="fr"?"Tableau":"Table"}</button>
    </div>
    {/* The trips, as columns or as a table on the screen, print as one table. */}
    <PrintRowsButton lang={lang==="fr"?"fr":"en"} disabled={phase!=="ready"||!trips.length} make={()=>({title:L.trips,warnings:[cut&&(lang==="fr"?"Seuls les 50 premiers trajets ont été lus.":"Only the first 50 trips were read.")],
     cols:[t("board.trip"),t("board.vehicle"),t("board.state"),t("board.priority"),t("board.route"),t("board.driverResponse"),t("board.kind")],
     rows:trips.map(r=>[{text:text(r.title),strong:true},text(r.plate),codeLabel(t,text(r.status)),text(r.priority),text(r.origin_ref)+" → "+text(r.destination_ref),text(r.driver_response),text(r.transfer_kind)])})}/>
   </div>
  </div>
  <Gate phase={phase} failure={failure} retry={reload}/>
  {phase==="ready"&&data&&<>
   <p role="note"><strong>{L.gps}:</strong> {data.gpsProvider==="NOT_CONFIGURED"?L.gpsOff:text(data.gpsProvider)}</p>
   <h4>{L.trips}</h4>
   {trips.length===0?<p>{L.none}</p>:
    viewMode==="kanban"?<div className={styles.opsKanban} role="region" aria-label={L.trips}>
     {KANBAN_COLS.map(col=>{
      const cards=trips.filter(r=>kanbanBucket(r.status)===col.id);
      return <div key={col.id} className={styles.opsKanbanCol}>
       <div className={styles.opsKanbanHead}>
        <span>{lang==="fr"?col.fr:col.en}</span>
        <span>{cards.length}</span>
       </div>
       {cards.length===0?<small className={styles.caption}>{lang==="fr"?"Aucun":"None"}</small>:cards.map(r=><article key={text(r.trip_id)} className={styles.opsKanbanCard}>
        <div className={styles.opsKanbanMeta}>
         <span className={styles.opsPriorityBadge}>{text(r.priority)}</span>
         <span>{codeLabel(t,text(r.status))}</span>
        </div>
        <strong>{text(r.title)}</strong>
        <div>{t("board.vehicle")}: {text(r.plate)}</div>
        {fromPages(r)&&<small>{fromPages(r)}</small>}
        <div className={styles.opsRouteTrack}>{text(r.origin_ref)} → {text(r.destination_ref)}</div>
        <div className={styles.opsKanbanMeta}>
         <span>{t("board.driverResponse")}: {text(r.driver_response)}</span>
         <span>·</span>
         <span>{text(r.transfer_kind)}</span>
        </div>
       </article>)}
      </div>;
     })}
    </div>:
    <div className={styles.opsTableWrap} role="region" aria-label={L.trips} tabIndex={0}>
     <table className={styles.opsTable}>
      <thead><tr><th scope="col">{t("board.trip")}</th><th scope="col">{t("board.vehicle")}</th><th scope="col">{t("board.state")}</th><th scope="col">{t("board.priority")}</th><th scope="col">{t("board.route")}</th><th scope="col">{t("board.driverResponse")}</th><th scope="col">{t("board.kind")}</th></tr></thead>
      <tbody>{trips.map(r=><tr key={text(r.trip_id)}>
       <td>{text(r.title)}<br/><small>{fromPages(r)??text(r.trip_id)}</small></td><td>{text(r.plate)}</td><td>{codeLabel(t,text(r.status))}</td><td>{text(r.priority)}</td>
       <td>{text(r.origin_ref)} → {text(r.destination_ref)}</td><td>{text(r.driver_response)}</td><td>{text(r.transfer_kind)}</td></tr>)}</tbody>
     </table></div>}
   <h4>{L.vehicles}</h4>
   <div className={styles.opsTableWrap} role="region" aria-label={L.vehicles} tabIndex={0}>
    <table className={styles.opsTable}>
     <thead><tr><th scope="col">{t("board.vehicle")}</th><th scope="col">{t("board.state")}</th><th scope="col">{t("board.position")}</th><th scope="col">{t("board.fixTime")}</th><th scope="col">{t("board.freshness")}</th><th scope="col">{t("board.onTrip")}</th></tr></thead>
     <tbody>{data.vehicles.map(r=><tr key={text(r.vehicle_id)}>
      <td>{text(r.plate)}</td><td>{codeLabel(t,text(r.vehicle_status))}</td>
      <td>{r.freshness==="NO_FIX"?"—":text(r.latitude)+", "+text(r.longitude)}</td>
      <td>{r.freshness==="NO_FIX"?"—":when(r.recorded_at)}</td>
      <td>{FRESH[text(r.freshness)]||text(r.freshness)}</td><td>{r.on_trip?t("board.yes"):t("board.no")}</td></tr>)}</tbody>
    </table></div>
  </>}
 </section>;
}
/** All events of one trip in order. */
function TimelineView(){
 const {t}=useT();const L=useLabels(L_K);
 const [trip,setTrip]=useState<string|null>(null);
 const board=useRead<Board>("board?limit=30");
 const {phase,data,failure,reload}=useRead<Row[]>(trip===null?null:"trips/"+trip+"/timeline?limit=200");
 const trips=board.data?.trips??[];
 return <section className={styles.opsPanel} aria-labelledby="m25-timeline-h">
  <div className={styles.opsHeader}><h3 id="m25-timeline-h">{L.timeline}</h3><PrintRowsButton lang={langOf(t)==="fr"?"fr":"en"} disabled={trip===null||phase!=="ready"||!data?.length} make={()=>({title:L.timeline,filters:[text(trips.find(r=>text(r.trip_id)===trip)?.title??null)],
   cols:[t("board.time"),t("board.source"),t("board.event"),t("board.detail")],rows:(data??[]).map(r=>[when(r.at),codeLabel(t,text(r.source)),codeLabel(t,text(r.kind)),stateLabel(text(r.detail),langOf(t))])})}/></div>
  {board.phase==="ready"&&trips.length>0&&<div className={styles.opsTableWrap} role="region" aria-label={L.trips} tabIndex={0}>
   <table className={styles.opsTable}>
    <thead><tr><th scope="col">{t("board.trip")}</th><th scope="col">{t("board.state")}</th><th scope="col">{t("board.route")}</th><th scope="col">{L.show}</th></tr></thead>
    <tbody>{trips.map(r=>{const id=text(r.trip_id);const selected=trip===id;return <tr key={id}>
     <td>{text(r.title)}</td><td>{codeLabel(t,text(r.status))}</td><td>{text(r.origin_ref)} → {text(r.destination_ref)}</td>
     <td><button type="button" className="button button-secondary" aria-pressed={selected} onClick={()=>setTrip(id)}><History aria-hidden="true"/>{L.show}</button></td>
    </tr>;})}</tbody>
   </table>
  </div>}
  <Gate phase={board.phase} failure={board.failure} retry={board.reload}/>
  <p role="note">{L.patientProofs}</p>
  {trip!==null&&<Gate phase={phase} failure={failure} retry={reload}/>}
  {trip!==null&&phase==="ready"&&data&&(data.length===0?<p>{L.noEvents}</p>:
   <div className={styles.opsTableWrap} role="region" aria-label={L.timeline} tabIndex={0}>
    <table className={styles.opsTable}>
     <thead><tr><th scope="col">{t("board.time")}</th><th scope="col">{t("board.source")}</th><th scope="col">{t("board.event")}</th><th scope="col">{t("board.detail")}</th><th scope="col">{t("board.actor")}</th></tr></thead>
     <tbody>{data.map((r,i)=><tr key={i}><td>{when(r.at)}</td><td>{codeLabel(t,text(r.source))}</td><td>{codeLabel(t,text(r.kind))}</td><td>{stateLabel(text(r.detail),langOf(t))}</td><td><small>{text(r.actor_id)}</small></td></tr>)}</tbody>
    </table></div>)}
 </section>;
}
export function TransportBoardPanel({screenId}:{screenId:string}){
 useFacilityProfile();
 // the write forms live in their own component (TransportActionsPanel); this file stays read-only
 if(screenId==="M25-S01")return <BoardView/>;
 if(screenId==="M25-S02")return <TransportActionsPanel screenId={screenId}/>;
 if(screenId==="M25-S03")return <><BoardView/><TransportActionsPanel screenId={screenId}/></>;
 if(screenId==="M25-S04"||screenId==="M25-S05")return <><TimelineView/><TransportActionsPanel screenId={screenId}/></>;
 return null;
}
