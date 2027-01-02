"use client";
/** Equipment maintenance on the M23 screens: calendar, planner state and what waits for a second check. Also mounts the plans and the interval
 * settings. The panel's own reads change nothing. */
import {stateLabel} from "../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import {Printer,RefreshCw} from "lucide-react";
import {printDocument} from "../print/PrintPreview";
import {docFromList} from "../print/print-adapters";
import styles from "../../app/workforce/operations/operations.module.css";
import {OpsLangProvider,useLabels,useOpsLang,useT} from "../OpsLang";
import type {Key} from "../../lib/ops-lang/i18n";
import {MaintenancePolicyForm} from "./MaintenancePolicyForm";
import {MaintenancePlans} from "./MaintenancePlans";
import {useMaintenanceChoice} from "./hospital-choices";
import {readAgain} from "../../lib/facility-configuration/api";

/**
 * Read-only preventive-maintenance views mounted on the EXISTING M23 canonical screens (no new route or screen):
 * M23-S01 servicing calendar, M23-S03 planner health + calendar + policy, M23-S05 independent inspection queue.
 * Every call is a same-origin GET through the allow-listed operations proxy. Planning, linking, calibration and approvals stay
 * API-only; this panel never creates, transitions or approves anything, and shows nothing the server did not return for the
 * caller's verified cell and facility.
 */
type Row=Record<string,string|number|boolean|null>;
type Phase="loading"|"ready"|"denied"|"unavailable";
const L_K:Record<string,Key>={
 calendar:"maint.servicingCalendar",health:"maint.plannerHealth",
 policy:"maint.maintenancePolicy",queue:"maint.awaitingIndependentVerification",
 none:"maint.nothingScheduledInThisWindow",noQueue:"maint.noWorkAwaitsYourIndependent",
 denied:"maint.youDoNotHavePermission",
 unavailable:"maint.maintenanceDataIsTemporarilyUnavailable",
 loading:"maint.loading",refresh:"maint.refresh",
 unknown:"maint.unknownIsNeverShownAs"
};
const PROJECTION_K:Record<string,Key>={SCHEDULED:"maint.scheduled",DUE:"maint.due",OVERDUE:"maint.overdue",BLOCKED:"maint.blocked",
 IN_SERVICE:"maint.inService",DONE:"maint.done",CANCELLED:"maint.cancelled"};
const base="/api/operations/proxy/M23/maintenance/";
/** Server codes in words; staff never see the raw code. */
const WORDS:Record<string,{en:string;fr:string}>={
 CRITICAL:{en:"Critical",fr:"Critique"},HIGH:{en:"High",fr:"Élevée"},MEDIUM:{en:"Medium",fr:"Moyenne"},LOW:{en:"Low",fr:"Faible"},
 PREVENTIVE:{en:"Preventive",fr:"Préventive"},CALIBRATION:{en:"Calibration",fr:"Étalonnage"},PREVENTIVE_AND_CALIBRATION:{en:"Preventive and calibration",fr:"Préventive et étalonnage"},
 HEALTHY:{en:"Healthy",fr:"Opérationnel"},STALE:{en:"Stale",fr:"Périmé"},DEGRADED:{en:"Degraded",fr:"Dégradé"},UNKNOWN:{en:"Unknown",fr:"Inconnu"},
 SAFE_DEFAULT:{en:"Safe default",fr:"Valeur sûre par défaut"},APPROVED_FACILITY_POLICY:{en:"Approved hospital policy",fr:"Politique approuvée de l’hôpital"},
 source:{en:"Source",fr:"Origine"},asset:{en:"Asset",fr:"Équipement"},unnamed:{en:"Unnamed work order",fr:"Ordre de travail sans titre"},
};
export function word(code:unknown,lang:string){const known=WORDS[String(code)];return known?known[lang==="fr"?"fr":"en"]:stateLabel(text(code),lang);}
/** "Print list" of a maintenance table: its columns and rows on the letterhead. */
type Cells=Parameters<typeof docFromList>[0]["rows"];
export function PrintRows({title,columns,rows,lang,note}:{title:string;columns:string[];rows:Cells;lang:string;/** What the paper leaves out. */note?:string}){
 const fr=lang==="fr";
 return <button type="button" className="button" disabled={!rows.length} aria-haspopup="dialog" onClick={()=>printDocument(docFromList({title,columns,rows,record:{kind:"MAINTENANCE_LIST",title},more:{business:true,...(note?{warnings:[note]}:{})}}),fr?"fr":"en")}><Printer aria-hidden="true"/>{fr?"Imprimer la liste":"Print list"}</button>;
}
/** A list that came back full may have more lines than were read. */
const firstLines=(n:number,most:number,lang:string)=>n<most?undefined:lang==="fr"?`Seules les ${n} premières lignes ont été lues.`:`Only the first ${n} lines were read.`;
/** A reading that came too late is asked once more by itself; a refusal or another answer is not. */
const get=<T,>(path:string)=>readAgain(()=>getOnce<T>(path),e=>[0,502,503,504].includes((e as {status?:number}).status??0)&&!(e as {denied?:boolean}).denied);
async function getOnce<T>(path:string):Promise<T>{
 const res=await fetch(base+path,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
 if(res.status===401||res.status===403)throw Object.assign(new Error("denied"),{denied:true});
 if(!res.ok)throw Object.assign(new Error("unavailable"),{status:res.status});
 return await res.json() as T;
}
function text(value:unknown){return value===null||value===undefined?"—":String(value);}
function when(value:unknown){
 if(typeof value!=="string")return "—";
 const date=new Date(value);
 return Number.isNaN(date.getTime())?"—":showTime(date,{utc:true});
}
function useRead<T>(path:string){
 const [phase,setPhase]=useState<Phase>("loading");
 const [data,setData]=useState<T|null>(null);
 const [tick,setTick]=useState(0);
 useEffect(()=>{
  let current=true;setPhase("loading");
  get<T>(path).then(v=>{if(current){setData(v);setPhase("ready");}})
   .catch(e=>{if(current){setData(null);setPhase((e as {denied?:boolean}).denied?"denied":"unavailable");}});
  return ()=>{current=false;};
 },[path,tick]);
 return {phase,data,reload:useCallback(()=>setTick(n=>n+1),[])};
}
function Gate({phase}:{phase:Phase}){
 const {t}=useT();const L=useLabels(L_K);
 if(phase==="loading")return <p role="status">{L.loading}</p>;
 if(phase==="denied")return <p role="alert">{L.denied}</p>;
 if(phase==="unavailable")return <p role="alert">{L.unavailable}</p>;
 return null;
}
/** As far ahead as the hospital plans its maintenance (planner_horizon_days); 90 days when that could not be read. */
function Calendar(){
 const ahead=useMaintenanceChoice("planner_horizon_days");
 return ahead===undefined?<Gate phase="loading"/>:<CalendarOf ahead={ahead??90}/>;
}
function CalendarOf({ahead}:{ahead:number}){
 const {lang,t}=useT();const L=useLabels(L_K);const PROJECTION=useLabels(PROJECTION_K);
 // The window is fixed by the client clock only to choose a range; the server bounds it (366 days, 200 rows) and scopes it.
 const [range]=useState(()=>{const now=Date.now();return {from:new Date(now-30*86400000).toISOString(),to:new Date(now+ahead*86400000).toISOString()};});
 const [filter,setFilter]=useState<"all"|"attention"|"critical">("all");
 const {phase,data,reload}=useRead<Row[]>("calendar?from="+encodeURIComponent(range.from)+"&to="+encodeURIComponent(range.to)+"&limit=100");
 const counts=data?{
  total:data.length,
  scheduled:data.filter(r=>r.projection==="SCHEDULED").length,
  due:data.filter(r=>r.projection==="DUE").length,
  overdue:data.filter(r=>r.projection==="OVERDUE").length,
  blocked:data.filter(r=>r.projection==="BLOCKED").length
 }:null;
 const rows=data?data.filter(r=>{
  if(filter==="attention")return r.projection==="DUE"||r.projection==="OVERDUE"||r.projection==="BLOCKED";
  if(filter==="critical")return r.safetyClass==="CRITICAL"||r.safetyClass==="HIGH";
  return true;
 }):[];
 return <section className={styles.opsPanel} aria-labelledby="m23-calendar-h">
  <div className={styles.opsHeader}><h3 id="m23-calendar-h">{L.calendar}</h3><button type="button" className="button" onClick={reload}><RefreshCw aria-hidden="true"/>{L.refresh}</button>
   <PrintRows title={L.calendar} lang={lang} note={firstLines(data?.length??0,100,lang)} columns={[t("maint.due2"),t("maint.asset"),t("maint.kind"),t("maint.state"),t("maint.escalation")]}
    rows={rows.map(r=>[when(r.dueAt),{text:text(r.assetTitle),strong:true,note:text(r.locationRef)+" · "+word(r.safetyClass,lang)},word(r.kind,lang),r.projection==="OVERDUE"?{text:PROJECTION.OVERDUE,tone:"critical" as const}:PROJECTION[text(r.projection)]||text(r.projection),Number(r.escalationLevel)>0?"L"+text(r.escalationLevel):"—"])}/></div>
  <Gate phase={phase}/>
  {phase==="ready"&&data&&counts&&<>
   <div className={styles.opsKpiGrid} role="region" aria-label={lang==="fr"?"Résumé de maintenance":"Maintenance KPI summary"}>
    <div className={styles.opsKpiCard}><span>{PROJECTION.SCHEDULED||"Scheduled"}</span><strong>{counts.scheduled}</strong></div>
    <div className={styles.opsKpiCard}><span>{PROJECTION.DUE||"Due"}</span><strong>{counts.due}</strong></div>
    <div className={styles.opsKpiCard}><span>{PROJECTION.OVERDUE||"Overdue"}</span><strong>{counts.overdue}</strong></div>
    <div className={styles.opsKpiCard}><span>{PROJECTION.BLOCKED||"Blocked"}</span><strong>{counts.blocked}</strong></div>
   </div>
   <div className={styles.opsFilterChips} role="group" aria-label={lang==="fr"?"Filtrer le calendrier":"Filter calendar"}>
    <button type="button" aria-pressed={filter==="all"} onClick={()=>setFilter("all")}>{lang==="fr"?"Tous":"All"} ({counts.total})</button>
    <button type="button" aria-pressed={filter==="attention"} onClick={()=>setFilter("attention")}>{lang==="fr"?"Échus et en retard":"Due & overdue"} ({counts.due+counts.overdue+counts.blocked})</button>
    <button type="button" aria-pressed={filter==="critical"} onClick={()=>setFilter("critical")}>{lang==="fr"?"Critique / Élevée":"Critical / High"}</button>
   </div>
   {rows.length===0?<p>{L.none}</p>:
    <div className={styles.opsTableWrap} role="region" aria-label={L.calendar}>
     <table className={styles.opsTable}>
      <thead><tr><th scope="col">{t("maint.due2")}</th><th scope="col">{t("maint.asset")}</th><th scope="col">{t("maint.kind")}</th><th scope="col">{t("maint.state")}</th><th scope="col">{t("maint.escalation")}</th></tr></thead>
      <tbody>{rows.map(r=><tr key={text(r.occurrenceId)}>
       <td>{when(r.dueAt)}</td><td>{text(r.assetTitle)}<br/><small>{text(r.locationRef)} · {word(r.safetyClass,lang)}</small></td>
       <td>{word(r.kind,lang)}</td>
       <td>{PROJECTION[text(r.projection)]||text(r.projection)}</td>
       <td>{Number(r.escalationLevel)>0?"L"+text(r.escalationLevel):"—"}</td>
      </tr>)}</tbody>
     </table>
    </div>}
  </>}
 </section>;
}
function Health(){
 const {lang,t}=useT();const L=useLabels(L_K);
 const {phase,data,reload}=useRead<Row>("planner/health");
 return <section className={styles.opsPanel} aria-labelledby="m23-health-h">
  <div className={styles.opsHeader}><h3 id="m23-health-h">{L.health}</h3><button type="button" className="button" onClick={reload}><RefreshCw aria-hidden="true"/>{L.refresh}</button></div>
  <Gate phase={phase}/>
  {phase==="ready"&&data&&<dl className={styles.opsDetails}>
   <div><dt>{t("maint.status")}</dt><dd>{word(data.status,lang)}</dd></div>
   <div><dt>{t("maint.lastSuccess")}</dt><dd>{when(data.lastSuccessAt)}</dd></div>
   <div><dt>{t("maint.dueNotYetLinked")}</dt><dd>{text(data.unprocessedDue)}</dd></div>
   <div><dt>{t("maint.overdue")}</dt><dd>{text(data.overdue)}</dd></div>
   <div><dt>{t("maint.overdueNotEscalated")}</dt><dd>{text(data.overdueUnescalated)}</dd></div>
  </dl>}
  <p className={styles.caption}>{L.unknown}</p>
 </section>;
}
function Policy(){
 const {lang,t}=useT();const L=useLabels(L_K);
 const {phase,data}=useRead<Row[]>("policies");
 return <section className={styles.opsPanel} aria-labelledby="m23-policy-h">
  <h3 id="m23-policy-h">{L.policy}</h3>
  <Gate phase={phase}/>
  {phase==="ready"&&data&&<div className={styles.opsTableWrap} role="region" aria-label={L.policy}><table className={styles.opsTable}>
   <thead><tr><th scope="col">{t("maint.class")}</th><th scope="col">{t("maint.intervalDays")}</th><th scope="col">{t("maint.calibrationDays")}</th><th scope="col">{t("maint.graceH")}</th><th scope="col">{word("source",lang)}</th></tr></thead>
   <tbody>{data.map(r=><tr key={text(r.safetyClass)}><td>{word(r.safetyClass,lang)}</td><td>{text(r.intervalDays)}</td><td>{text(r.calibrationIntervalDays)}</td><td>{text(r.graceHours)}</td><td>{word(r.source,lang)}</td></tr>)}</tbody>
  </table></div>}
 </section>;
}
function Queue(){
 const {lang,t}=useT();const L=useLabels(L_K);
 const {phase,data,reload}=useRead<Row[]>("inspections/pending?limit=50");
 return <section className={styles.opsPanel} aria-labelledby="m23-queue-h">
  <div className={styles.opsHeader}><h3 id="m23-queue-h">{L.queue}</h3><button type="button" className="button" onClick={reload}><RefreshCw aria-hidden="true"/>{L.refresh}</button>
   <PrintRows title={L.queue} lang={lang} note={firstLines(data?.length??0,50,lang)} columns={[t("maint.workOrder"),word("asset",lang),t("maint.due2"),t("maint.evidence")]}
    rows={(data??[]).map(r=>[r.title?text(r.title):word("unnamed",lang),{text:text(r.assetTitle),note:text(r.locationRef)},when(r.dueAt),r.evidenceReady===true?t("maint.ready"):t("maint.notReadyCannotBeVerified")])}/></div>
  <Gate phase={phase}/>
  {phase==="ready"&&data&&(data.length===0?<p>{L.noQueue}</p>:
   <div className={styles.opsTableWrap} role="region" aria-label={L.queue}><table className={styles.opsTable}>
    <thead><tr><th scope="col">{t("maint.workOrder")}</th><th scope="col">{word("asset",lang)}</th><th scope="col">{t("maint.due2")}</th><th scope="col">{t("maint.evidence")}</th></tr></thead>
    <tbody>{data.map(r=><tr key={text(r.workOrderId)}><td>{r.title?text(r.title):word("unnamed",lang)}</td><td>{text(r.assetTitle)}<br/><small>{text(r.locationRef)}</small></td><td>{when(r.dueAt)}</td>
     <td>{r.evidenceReady===true?t("maint.ready"):t("maint.notReadyCannotBeVerified")}</td></tr>)}</tbody>
   </table></div>)}
 </section>;
}
/** Rendered beside (not inside) the operations workbench, so it follows the shared shell language through its own provider. */
export function MaintenancePanel({screenId}:{screenId:string}){
 useFacilityProfile();
 const {lang}=useOpsLang();
 return <OpsLangProvider lang={lang}><MaintenanceViews screenId={screenId}/></OpsLangProvider>;
}
function MaintenanceViews({screenId}:{screenId:string}){
 if(screenId==="M23-S01")return <Calendar/>;
 if(screenId==="M23-S03")return <><Health/><Calendar/><Policy/><MaintenancePolicyForm/><MaintenancePlans/></>;
 if(screenId==="M23-S05")return <Queue/>;
 return null;
}
export default MaintenancePanel;
