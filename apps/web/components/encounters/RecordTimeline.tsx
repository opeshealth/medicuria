"use client";
/**
 * The "Timeline" tab of the patient record: what happened to the patient, newest first, grouped by hospital day. It joins what the record has already
 * read (visits, diagnoses, orders, results, notes) with the doses given, the nursing care and the transfusions, read with the care chart's own rules.
 * Every line names the service it comes from; a source that could not be read is named, and what is not in the list is said.
 */
import {useMemo} from "react";
import {groupByDay,medicationEntries,mergeEntries,nursingEntries,patientUnits,transfusionEntries,MAX_UNIT_TRACES} from "../../lib/care-chart/care-chart.mjs";
import {CARE_CHART_TEXT} from "../../lib/care-chart/care-chart-text.mjs";
import {showDate,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {useReads} from "./record-data";
import r from "./record.module.css";
type Lang="en"|"fr";
type Phase="off"|"reading"|"ready"|"denied"|"failed";
/** One line. source is the service, in words. */
export type TimelineEntry={key:string;at:string|null;what:string;state?:string;by?:string|null};
export type TimelineSource={name:string;phase:Phase;entries:TimelineEntry[]};
type Care={givenLate?:boolean;key:string;kind:string;status:string;title:string;at:string;amount:string;route:string;actor:string|null;detail?:string};
/** The nursing care of the latest visits: one read per visit. */
const VISITS_READ=5;
const text={
 en:{date:"Time",what:"What",from:"Service",by:"By",reading:"Reading…",none:"Nothing recorded.",denied:"Your role cannot read:",failed:"Could not be read (this does not mean there is nothing):",
  doses:"Medicine administration",nursing:"Nursing care",blood:"Blood bank",more:"The list of doses, nursing care or blood units is long; only its latest part is shown.",
  limits:"Notes are those of the visit shown in this record; nursing care is that of the {n} latest visits. Operations, maternity and emergency events are not in this list: open their own pages."},
 fr:{date:"Heure",what:"Quoi",from:"Service",by:"Par",reading:"Lecture…",none:"Rien d’enregistré.",denied:"Votre rôle ne peut pas lire :",failed:"Lecture impossible (cela ne veut pas dire qu’il n’y a rien) :",
  doses:"Administration des médicaments",nursing:"Soins infirmiers",blood:"Banque de sang",more:"La liste des doses, des soins ou des poches de sang est longue ; seule sa partie la plus récente est affichée.",
  limits:"Les notes sont celles de la visite affichée dans ce dossier ; les soins infirmiers, ceux des {n} dernières visites. Les opérations, la maternité et les événements des urgences ne sont pas dans cette liste : ouvrez leurs propres pages."}
} as const;
export function RecordTimeline({patientId,lang,visits,known}:{patientId:string;lang:Lang;visits:readonly string[];known:TimelineSource[]}){
 const t=text[lang],words=CARE_CHART_TEXT[lang],zone=useFacilityProfile().timeZone??undefined,staff=useStaffNames();
 const MAR="/api/dose-administration/proxy/mar/"+patientId,units=["ADMINISTERED","ISSUED"].map(s=>"/api/blood-bank/proxy/units?state="+s+"&limit=200");
 const tasks=visits.slice(0,VISITS_READ).map(e=>"/api/nursing/proxy/encounters/"+e+"/tasks?limit=100");
 const reads=useReads([MAR,...units,...tasks]);
 const phaseOf=(urls:string[]):Phase=>{const all=urls.map(u=>reads[u]?.phase??"reading");
  return all.includes("reading")?"reading":all.includes("failed")?"failed":all.includes("denied")?"denied":"ready";};
 const bodies=(urls:string[])=>urls.filter(u=>reads[u]?.phase==="ready").map(u=>reads[u].body);
 const unitRows=bodies(units).flatMap(b=>Array.isArray(b)?b as unknown[]:[]),mine=patientUnits(unitRows,patientId).slice(0,MAX_UNIT_TRACES) as {unitId:string}[];
 // Who gave a unit, and when, is in the unit's own trace.
 const traces=useReads(mine.map(u=>"/api/blood-bank/proxy/trace/"+u.unitId));
 const traceOf=Object.fromEntries(mine.map(u=>[u.unitId,traces["/api/blood-bank/proxy/trace/"+u.unitId]?.body]));
 const care=(list:unknown):TimelineEntry[]=>(list as Care[]).map(e=>({key:e.key,at:e.at,what:[e.title,e.detail,e.amount,e.route].filter(Boolean).join(" · "),state:e.givenLate?words.givenLate:(words.status as Record<string,string>)[e.status]??e.status,by:e.actor}));
 const marBody=bodies([MAR])[0],doses=marBody===undefined?[]:medicationEntries(marBody,patientId);
 const taskBodies=bodies(tasks) as {tasks?:unknown[];nextAfter?:unknown}[];
 const sources:TimelineSource[]=[...known,
  {name:t.doses,phase:doses===null?"failed":phaseOf([MAR]),entries:care(doses??[])},
  {name:t.nursing,phase:tasks.length?phaseOf(tasks):"ready",entries:care(nursingEntries(taskBodies.flatMap(b=>Array.isArray(b?.tasks)?b.tasks:[]),{},patientId))},
  {name:t.blood,phase:phaseOf(units),entries:care(transfusionEntries(unitRows,traceOf,patientId))}];
 const cut=taskBodies.some(b=>typeof b?.nextAfter==="string")||bodies(units).some(b=>Array.isArray(b)&&b.length>=200);
 const rows=mergeEntries(sources.map(s=>s.entries.filter(e=>e.at&&Number.isFinite(Date.parse(e.at))).map(e=>({...e,key:s.name+":"+e.key,from:s.name})))) as (TimelineEntry&{at:string;from:string})[];
 const days=useMemo(()=>groupByDay(rows,zone) as {day:string;entries:typeof rows}[],[rows,zone]);
 const named=(p:Phase)=>sources.filter(s=>s.phase===p).map(s=>s.name).join(", ");
 return <div data-record-timeline="">
  {named("failed")&&<p role="alert" className={r.state}>{t.failed} {named("failed")}</p>}
  {named("denied")&&<p className={r.state}>{t.denied} {named("denied")}</p>}
  {named("reading")&&<p role="status" className={r.state}>{t.reading}</p>}
  {!rows.length&&!named("reading")&&<p className={r.state}>{t.none}</p>}
  {days.map(d=><section key={d.day} className={r.noteDl}><h2>{showDate(d.entries[0].at,lang)}</h2><div className={r.tw}><table className="tb list-rows">
   <thead><tr>{[t.date,t.what,t.from,t.by].map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead>
   <tbody>{d.entries.map(e=><tr key={e.key}><td>{showTime(e.at)}</td><td>{e.what||"—"}{e.state?" ("+e.state+")":""}</td><td>{e.from}</td><td>{e.by?staffName(staff,e.by,lang):"—"}</td></tr>)}</tbody></table></div></section>)}
  {cut&&<p className={r.state}>{t.more}</p>}
  <p className={r.state}>{t.limits.replace("{n}",String(VISITS_READ))}</p>
 </div>;
}
