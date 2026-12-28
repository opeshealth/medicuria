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
import {KIND_WORDS,MODE_WORDS,OUTCOME_WORDS,STAGE_WORDS,word,type EdEvent} from "../dashboards/triage/emergency/ed-events";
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
  doses:"Medicine administration",nursing:"Nursing care",blood:"Blood bank",maternity:"Maternity",pregnancy:"Pregnancy registered",due:"due",emergency:"Emergency",theatre:"Theatre",birth:"Birth",more:"The list of doses, nursing care, blood units or emergency events is long; only its latest part is shown.",
  limits:"Notes are those of the visit shown in this record; nursing care is that of the {n} latest visits. An operation is shown at its planned time; one without any time yet is not in this list."},
 fr:{date:"Heure",what:"Quoi",from:"Service",by:"Par",reading:"Lecture…",none:"Rien d’enregistré.",denied:"Votre rôle ne peut pas lire :",failed:"Lecture impossible (cela ne veut pas dire qu’il n’y a rien) :",
  doses:"Administration des médicaments",nursing:"Soins infirmiers",blood:"Banque de sang",maternity:"Maternité",pregnancy:"Grossesse enregistrée",due:"terme prévu",emergency:"Urgences",theatre:"Bloc opératoire",birth:"Naissance",more:"La liste des doses, des soins, des poches de sang ou des événements des urgences est longue ; seule sa partie la plus récente est affichée.",
  limits:"Les notes sont celles de la visite affichée dans ce dossier ; les soins infirmiers, ceux des {n} dernières visites. Une opération est affichée à son heure prévue ; sans heure, elle n’est pas dans cette liste."}
} as const;
/** The pregnancies registered for this patient; the visits, the labour and the birth stay on the maternity page. */
function pregnancyEntries(body:unknown,patientId:string,t:{pregnancy:string;due:string},lang:Lang):TimelineEntry[]{
 const items=body&&typeof body==="object"?(body as {items?:unknown}).items:null;
 return (Array.isArray(items)?items as Record<string,unknown>[]:[]).filter(p=>String(p?.patientId).toLowerCase()===patientId.toLowerCase())
  .map(p=>({key:String(p.pregnancyId),at:typeof p.registeredAt==="string"?p.registeredAt:null,what:t.pregnancy+" · G"+p.gravida+" P"+p.para+(typeof p.dueDate==="string"?" · "+t.due+" "+showDate(p.dueDate.slice(0,10)+"T12:00:00Z",lang):"")}));
}
/** In words: the state of an operation, how a baby was born and the outcome. [English, French] */
const OPERATION:Record<string,[string,string]>={PROPOSED:["asked","demandée"],BOOKED:["booked","programmée"],PRE_OP_VERIFIED:["ready","prête"],IN_PROCEDURE:["in progress","en cours"],RECOVERY:["in recovery","en salle de réveil"],COMPLETED:["done","terminée"]};
const BIRTH_WORDS:Record<string,[string,string]>={NORMAL:["normal","normale"],ASSISTED:["assisted","assistée"],CAESAREAN:["caesarean","césarienne"],LIVE_BIRTH:["live birth","né vivant"],STILLBIRTH:["stillbirth","mort-né"]};
const inWords=(list:Record<string,[string,string]>,code:unknown,fr:boolean)=>list[String(code)]?.[fr?1:0]??(code==null?"":String(code));
const itemsOf=(body:unknown)=>{const items=body&&typeof body==="object"?(body as {items?:unknown}).items:null;return Array.isArray(items)?items as Record<string,unknown>[]:[];};
/** The operations of the patient at their planned time (an emergency without one: when its operation record was written), with their state. */
function theatreEntries(body:unknown,fr:boolean):TimelineEntry[]{
 return itemsOf(body).map(c=>{const done=c.postOp as {procedureDone?:unknown;recordedAt?:unknown;recordedBy?:unknown}|null|undefined,at=c.scheduledStart??done?.recordedAt;
  return {key:String(c.caseId),at:typeof at==="string"?at:null,what:[(fr?c.procedureFr:c.procedureEn)??c.procedureCode,done?.procedureDone].filter(Boolean).join(" · "),state:inWords(OPERATION,c.state,fr),by:typeof done?.recordedBy==="string"?done.recordedBy:null};});
}
/** The babies this patient gave birth to. The answer names the mother, so a line of another record is never shown. */
function birthEntries(body:unknown,patientId:string,birth:string,fr:boolean):TimelineEntry[]{
 return itemsOf(body).filter(b=>String(b.motherPatientId).toLowerCase()===patientId.toLowerCase())
  .map(b=>({key:String(b.birthId),at:typeof b.bornAt==="string"?b.bornAt:null,what:[birth,inWords(BIRTH_WORDS,b.mode,fr),inWords(BIRTH_WORDS,b.outcome,fr),b.weightGrams==null?"":b.weightGrams+" g"].filter(Boolean).join(" · "),by:typeof b.recordedBy==="string"?b.recordedBy:null}));
}
/** What was done and decided in the emergency department, over every case of the patient; the note goes with its event. */
function emergencyEntries(body:unknown,patientId:string,fr:boolean):TimelineEntry[]{
 const b=body as {patientId?:unknown;events?:unknown}|null;
 if(!b||b.patientId!==patientId.toLowerCase()||!Array.isArray(b.events))return [];
 return (b.events as EdEvent[]).map(e=>({key:e.eventId,at:e.recordedAt,what:[word(KIND_WORDS,e.kind,fr),e.code&&word(e.kind==="STAGE"?STAGE_WORDS:/^OUTCOME/.test(e.kind)?OUTCOME_WORDS:e.kind==="ARRIVAL_MODE"?MODE_WORDS:{},e.code,fr),e.note].filter(Boolean).join(" · "),by:e.recordedBy}));
}
export function RecordTimeline({patientId,lang,visits,known}:{patientId:string;lang:Lang;visits:readonly string[];known:TimelineSource[]}){
 const t=text[lang],words=CARE_CHART_TEXT[lang],zone=useFacilityProfile().timeZone??undefined,staff=useStaffNames();
 const MAR="/api/dose-administration/proxy/mar/"+patientId,units=["ADMINISTERED","ISSUED"].map(s=>"/api/blood-bank/proxy/units?state="+s+"&limit=200&patientRef="+patientId.toLowerCase());
 const tasks=visits.slice(0,VISITS_READ).map(e=>"/api/nursing/proxy/encounters/"+e+"/tasks?limit=100");
 const PREGNANCIES="/api/maternity/proxy/pregnancies?patientId="+patientId;
 const EMERGENCY="/api/clinical/triage/emergency/patients/"+patientId.toLowerCase()+"/events";
 const BIRTHS="/api/maternity/proxy/births?patientId="+patientId,THEATRE="/api/operations/proxy/M14/patients/"+patientId.toLowerCase()+"/cases";
 const reads=useReads([MAR,...units,...tasks,PREGNANCIES,BIRTHS,EMERGENCY,THEATRE]);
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
  {name:t.blood,phase:phaseOf(units),entries:care(transfusionEntries(unitRows,traceOf,patientId))},
  {name:t.maternity,phase:phaseOf([PREGNANCIES,BIRTHS]),entries:[...pregnancyEntries(bodies([PREGNANCIES])[0],patientId,t,lang),...birthEntries(bodies([BIRTHS])[0],patientId,t.birth,lang==="fr")]},
  {name:t.theatre,phase:phaseOf([THEATRE]),entries:theatreEntries(bodies([THEATRE])[0],lang==="fr")},
  {name:t.emergency,phase:phaseOf([EMERGENCY]),entries:emergencyEntries(bodies([EMERGENCY])[0],patientId,lang==="fr")}];
 const cut=taskBodies.some(b=>typeof b?.nextAfter==="string")||bodies(units).some(b=>Array.isArray(b)&&b.length>=200)||bodies([EMERGENCY]).some(b=>(b as {more?:unknown}|null)?.more===true);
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
