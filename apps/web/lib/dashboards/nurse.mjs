import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {consentUnanswered} from "../triage/consent-unanswered.mjs";
import {shownPatientNumber} from "../registry/patient-number.mjs";
import {facilityDay} from "../facility-format.ts";
import {dayWindow as hospitalDay} from "./office.mjs";
import {allergyName,allergyWords,readAllergySummary} from "../allergies/allergy-reading.mjs";
// Nursing role home (G-S04) for the ward nurse, the ward manager / charge nurse and the administering nurse.
// Every row comes from an existing authorised BFF list route; each read is re-authorised by its service. Nothing is invented:
// a failed read is never shown as "nothing waiting", and data the platform does not hold yet is reported as not connected.
// Pure functions only (no React, no fetch) so they are unit-tested in tests/nurse_dashboard.test.mjs.

/** Work areas whose home is the nursing dashboard. M04 is the ward manager's area and adds the charge-nurse panels. */
export const NURSING_AREAS=Object.freeze(["M04","M06","M09","M10"]);
export const isNursingArea=area=>typeof area==="string"&&NURSING_AREAS.includes(area);
export const isChargeView=area=>area==="M04";

const U=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const validId=v=>typeof v==="string"&&U.test(v);

/** Canonical screens the rows open (/workforce/clinical/<SCREEN_ID>). */
export const SCREENS=Object.freeze({board:"M04-S04",encounters:"M04-S01",capacity:"M04-S04",doses:"M09-S01",tasks:"M10-S01",verify:"M10-S01",handovers:"M10-S04",observations:"M06-S02",capture:"M06-S01",duty:"M37-S01",roster:"M24-S03",allergies:"M07-S01",recordTask:"M10-S03",carePlan:"M10-S05"});
export const screenRoute=id=>screenPath(id);

/** The list reads. module: the catalog module whose server status gates the read. */
export const SOURCES=Object.freeze({
 occupancy:{module:"M04",url:"/api/beds/proxy/occupancy"},
 census:{module:"M04",url:"/api/beds/proxy/census"},
 throughput:{module:"M04",url:"/api/beds/proxy/throughput/1"},
 encounters:{module:"M04",url:"/api/beds/proxy/encounter-worklist"},
 doses:{module:"M09",url:"/api/dose-administration/proxy/worklist?page=0&size=100"},
 myTasks:{module:"M10",url:"/api/nursing/proxy/my-tasks?limit=100"},
 verify:{module:"M10",url:"/api/nursing/proxy/tasks-to-verify?limit=100"},
 handovers:{module:"M10",url:"/api/nursing/proxy/my-handovers"},
 observations:{module:"M06",url:"/api/clinical/observation-governance/alerts?limit=50"},
 duty:{module:"M37",url:"/api/operations/proxy/connectors/M37/inbox"},
 rosters:{module:"M24",url:"/api/hr/proxy/rosters?status=PUBLISHED&size=25"},
 // Patients at the consultation points this nurse is assigned to (consultation_point_staff, filtered by the server to the signed-in clinician).
 consultQueue:{module:"M03",url:"/api/clinical/triage/consultation/queue"},
 // V494: the beds (or whole wards) the ward manager assigned to this nurse for the running shift, with the patient in each bed now.
 myAssignments:{module:"M04",url:"/api/beds/proxy/my-shift-assignments"},
 // Patients waiting for triage in this facility.
 triageQueue:{module:"M03",url:"/api/clinical/triage/facility-queue?view=FACILITY_QUEUE"},
});
export const boardUrl=wardId=>validId(wardId)?"/api/beds/proxy/board/"+wardId.toLowerCase():null;
export const wardTasksUrl=wardId=>validId(wardId)?"/api/nursing/proxy/wards/"+wardId.toLowerCase()+"/tasks?limit=100":null;
export const allergyUrl=patientId=>validId(patientId)?"/api/allergies/proxy/summary/"+patientId.toLowerCase():null;
/** The summaries of the ward's patients in one read (at most 50). */
export const allergiesUrl=patientIds=>{const ids=[...new Set(patientIds.filter(validId).map(x=>x.toLowerCase()))].slice(0,50);return ids.length?"/api/allergies/proxy/summaries?patients="+ids.join(","):null;};
/** The answer of that read as {patientId: read}; null when it is not recognisable. A patient that could not be read says so, never "no allergies". */
export function allergiesOf(status,body){
 if(status!==200||!isObj(body)||!Array.isArray(body.items))return null;
 return new Map(body.items.filter(x=>isObj(x)&&validId(x.patientId)).map(x=>[x.patientId.toLowerCase(),x.summary?readPhase(200,x.summary,PARSERS.allergy):{phase:["not_found","permission_denied"].includes(x.code)?"denied":"unavailable"}]));
}
/** One patient's allergy read as the kit's allergy state: every substance is named (never cut short), and a gap says why. */
export function allergyStateOfRead(phase,x,lang){
 if(phase!=="ready"||!x)return phase==="denied"?{status:"unknown",why:"denied"}:phase==="loading"?{status:"unknown",why:"reading"}:!phase||phase==="unread"?{status:"unknown"}:{status:"unknown",why:"unread"};
 if(x.state==="HAS_ALLERGIES")return {status:"present",summary:(x.substances??[]).join(", ")||allergyWords({status:"present",summary:""},lang)};
 if(x.state==="NO_KNOWN_ALLERGIES")return {status:"none"};
 return {status:"unknown",why:x.state==="NOT_ASSESSED"?"not-assessed":x.state==="UNKNOWN"?"incomplete":"unread"};
}
export const rosterUrl=id=>validId(id)?"/api/hr/proxy/rosters/"+id.toLowerCase():null;
/** At most this many allergy summaries are read for one ward board (one bounded read per occupied bed). */
export const MAX_ALLERGY_READS=40;
/** Rows shown per panel before "open the full list". */
export const PANEL_ROWS=8;

/** Which sources this home reads. The charge view adds bed capacity and staffing. */
export function sourcesFor(area){
 const base=["occupancy","throughput","encounters","doses","myTasks","verify","handovers","observations","duty","consultQueue","triageQueue","myAssignments"];
 return isChargeView(area)?[...base,"census","rosters"]:base;
}
/**
 * What each nurse page shows, and so what it reads: a page never waits for the lists of another page.
 * lists: the sources above. board: the beds of the chosen ward. ward: that ward's tasks and its patients' allergies (the charge view and the
 * administering nurse work from them on the ward page; the drawn nurse page has neither). due: doctor's orders and samples waiting.
 */
const PAGE_READS=Object.freeze({
 home:{lists:["occupancy","triageQueue","doses","observations","myTasks","handovers","duty"],board:true,due:true},
 workday:{lists:["occupancy","triageQueue","doses","myTasks","handovers"],board:true,due:true},
 reports:{lists:["occupancy","triageQueue","doses","observations","myTasks","handovers"],board:true,due:true},
 vitals:{lists:["occupancy","observations"],board:true},
 incidents:{lists:["myTasks"]},
 team:{lists:["rosters"]},
 orders:{lists:[]},samples:{lists:[]},patientrecord:{lists:[]},
});
export function readsForPage(page,area,drawnNurse=false){
 const r=page==="ward"?(drawnNurse?{lists:["occupancy","handovers"],board:true}:{lists:sourcesFor(area),board:true,ward:true}):PAGE_READS[page]??{lists:sourcesFor(area),board:true,ward:true};
 return {lists:[...r.lists],board:!!r.board,ward:!!r.ward,due:!!r.due};
}
const navigable=s=>s==="available"||s==="check";
/** A source is read only when the server lets this session open its module. */
export const mayRead=(statuses,key)=>navigable(statuses?.[SOURCES[key]?.module]);

const isObj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const str=v=>typeof v==="string"&&v.length>0?v:null;
const time=v=>{const s=str(v);if(!s)return null;const t=Date.parse(s);return Number.isFinite(t)?s:null;};
const int=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const pick=(o,...keys)=>{for(const k of keys)if(o[k]!==undefined&&o[k]!==null)return o[k];return null;};

// ---------------------------------------------------------------- parsers: body -> rows, or null when the body is not recognisable
export const PARSERS=Object.freeze({
 myAssignments:b=>isObj(b)&&Array.isArray(b.patients)?b.patients.filter(x=>isObj(x)&&validId(x.patientId)&&validId(x.encounterId)&&validId(x.assignmentId)).map(x=>({assignmentId:x.assignmentId.toLowerCase(),wardId:validId(x.wardId)?x.wardId.toLowerCase():null,ward:str(x.ward)??"",bedId:validId(x.bedId)?x.bedId.toLowerCase():null,bed:str(x.bed),patientId:x.patientId.toLowerCase(),encounterId:x.encounterId.toLowerCase()})):null,
 consultQueue:b=>isObj(b)&&Array.isArray(b.entries)?b.entries.filter(x=>isObj(x)&&validId(x.entryId)&&validId(x.patientId)).map(x=>({entryId:x.entryId.toLowerCase(),patientId:x.patientId.toLowerCase(),encounterId:validId(x.encounterId)?x.encounterId.toLowerCase():null,pointNameEn:str(x.pointNameEn)??"",pointNameFr:str(x.pointNameFr)??"",state:str(x.state)??""})):null,
 triageQueue:b=>isObj(b)&&Array.isArray(b.items)?b.items.filter(x=>isObj(x)&&validId(x.caseId)&&validId(x.patientId)).map(x=>({caseId:x.caseId.toLowerCase(),patientId:x.patientId.toLowerCase(),stage:str(x.stage)??"",arrivedAt:time(x.arrivedAt),emergency:x.emergency===true,
  // absent (undefined) from an older service: the home then reads the record of the few rows it shows
  visitReason:x.visitReason===undefined?undefined:str(x.visitReason)})):null,
 occupancy:b=>isObj(b)&&Array.isArray(b.wards)?b.wards.filter(w=>isObj(w)&&validId(w.wardId)).map(w=>({wardId:w.wardId.toLowerCase(),ward:str(w.ward)??"",wardNumber:str(w.wardNumber)??"",name:str(w.name)??"",specialty:str(w.specialty)??"",floor:str(w.floor)??"",wing:str(w.wing)??"",roundingHours:int(w.roundingHours)>0?int(w.roundingHours):null,bedsInService:int(w.bedsInService)??0,bedsOutOfService:int(w.bedsOutOfService)??0,occupied:int(w.occupied)??0,free:int(w.free)??0})):null,
 census:b=>isObj(b)&&Array.isArray(b.wards)?b.wards.filter(isObj).map(w=>({wardId:str(w.wardId),ward:str(w.ward)??"",wardNumber:str(w.wardNumber)??"",name:str(w.name)??"",specialty:str(w.specialty)??"",floor:str(w.floor)??"",wing:str(w.wing)??"",bedsInService:int(w.bedsInService)??0,bedsOutOfService:int(w.bedsOutOfService)??0,occupied:int(w.occupied)??0,free:int(w.free)??0,occupancyPercent:typeof w.occupancyPercent==="number"?w.occupancyPercent:null})):null,
 throughput:b=>isObj(b)&&isObj(b.facility)?[{admissions:int(b.facility.admissions),discharged:int(b.facility.discharged),deceased:int(b.facility.deceased),transfersOut:int(b.facility.transfersOut),sentElsewhere:int(b.facility.sentElsewhere)}]:null,
 board:b=>isObj(b)&&Array.isArray(b.beds)?b.beds.filter(x=>isObj(x)&&validId(x.bedId)).map(x=>({bedId:x.bedId.toLowerCase(),bed:str(x.bed)??"",room:str(x.room)??"",status:str(x.status)??"",revision:int(x.revision)??1,assignmentId:validId(x.assignmentId)?x.assignmentId.toLowerCase():null,patientId:validId(x.patientId)?x.patientId.toLowerCase():null,encounterId:validId(x.encounterId)?x.encounterId.toLowerCase():null,assignedAt:time(x.assignedAt),equipment:Array.isArray(x.equipment)?x.equipment.filter(e=>typeof e==="string"):[],meta:isObj(x.meta)?x.meta:null,lastRoundAt:time(x.lastRoundAt),lastRoundBy:str(x.lastRoundBy),nextRoundDueAt:time(x.nextRoundDueAt),lastNews2:typeof x.lastNews2==="number"?x.lastNews2:null,lastNews2At:time(x.lastNews2At)})):null,
 encounters:b=>isObj(b)&&Array.isArray(b.items)?b.items.filter(x=>isObj(x)&&validId(x.encounterId)&&validId(x.patientId)).map(x=>({encounterId:x.encounterId.toLowerCase(),patientId:x.patientId.toLowerCase(),stage:str(x.stage)??"",startedAt:time(x.startedAt),updatedAt:time(x.updatedAt)})):null,
 doses:b=>isObj(b)&&Array.isArray(b.items)?b.items.filter(x=>isObj(x)&&validId(x.doseId)).map(x=>({doseId:x.doseId.toLowerCase(),patientId:validId(x.patientId)?x.patientId.toLowerCase():null,encounterId:validId(x.encounterId)?x.encounterId.toLowerCase():null,medication:str(x.medicationDisplay)??"",scheduledAt:time(x.scheduledAt),overdue:x.overdue===true})):null,
 tasks:b=>isObj(b)&&Array.isArray(b.tasks)?b.tasks.filter(x=>isObj(x)&&validId(x.taskId)).map(x=>({taskId:x.taskId.toLowerCase(),patientId:validId(x.patientId)?x.patientId.toLowerCase():null,encounterId:validId(x.encounterId)?x.encounterId.toLowerCase():null,description:str(x.description)??str(x.categoryDisplay)??"",category:str(x.categoryDisplay)??"",priority:str(x.priority)??"",status:str(x.status)??"",dueAt:time(x.dueAt),overdue:x.overdue===true,critical:x.critical===true,verificationPending:x.verificationPending===true,assignedBy:str(x.assignedBy)})):null,
 handovers:b=>isObj(b)&&Array.isArray(b.handovers)?b.handovers.filter(x=>isObj(x)&&validId(x.handoverId)).map(x=>({handoverId:x.handoverId.toLowerCase(),patientId:validId(x.patientId)?x.patientId.toLowerCase():null,encounterId:validId(x.encounterId)?x.encounterId.toLowerCase():null,status:str(x.status)??"",submittedAt:time(x.submittedAt),situation:str(x.situation),outstanding:Array.isArray(x.outstandingTaskIds)?x.outstandingTaskIds.length:0})):null,
 observations:b=>isObj(b)&&Array.isArray(b.items)?b.items.filter(x=>isObj(x)&&validId(x.alertId)).map(x=>({alertId:x.alertId.toLowerCase(),patientId:validId(x.patientId)?x.patientId.toLowerCase():null,kind:str(x.kind)??"",direction:str(x.direction),reason:str(x.reason),raisedAt:time(x.raisedAt),acknowledged:!!x.acknowledgedBy,resolved:x.resolved===true,route:str(x.route)??""})):null,
 duty:b=>{const list=Array.isArray(b)?b:isObj(b)&&Array.isArray(b.items)?b.items:null;if(!list)return null;
  return list.filter(isObj).map(x=>({id:str(pick(x,"item_id","itemId"))??"",title:str(x.title)??"",severity:str(x.severity),state:str(x.state)??"",escalated:!!pick(x,"local_escalated_at","localEscalatedAt")||x.state==="ESCALATED",ackDeadline:time(pick(x,"ack_deadline_at","ackDeadlineAt")),createdAt:time(pick(x,"created_at","createdAt"))})).filter(x=>x.id);},
 rosters:b=>isObj(b)&&Array.isArray(b.items)?b.items.filter(x=>isObj(x)&&validId(x.id)).map(x=>({id:x.id.toLowerCase(),department:str(x.departmentCode)??"",periodStart:str(x.periodStart),periodEnd:str(x.periodEnd),status:str(x.status)??""})):null,
 roster:b=>isObj(b)&&Array.isArray(b.shifts)?b.shifts.filter(isObj).map(x=>({id:str(x.id)??"",template:str(x.templateCode)??"",staffNumber:str(x.staffNumber),familyName:str(x.familyName),startsAt:time(x.startsAt),endsAt:time(x.endsAt),overtime:x.overtime===true,...(validId(x.staffId)?{staffId:x.staffId}:{}),...(typeof x.onLeave==="boolean"?{onLeave:x.onLeave}:{})})):null,
 // An unreadable list or an unknown state is "unavailable"; an active allergy always wins over "no known allergies".
 allergy:b=>{const read=readAllergySummary(b);if(read.status==="unknown"&&read.why==="unread")return null;
  return [{state:read.status==="present"?"HAS_ALLERGIES":b.assessmentState,substances:read.active.map(allergyName).filter(Boolean),high:read.active.some(e=>e.criticality==="high")}];},
});
const PARSER_OF={myTasks:"tasks",verify:"tasks",wardTasks:"tasks"};
export const parserFor=key=>PARSERS[PARSER_OF[key]??key];

/**
 * ready | empty | denied | login | off | unavailable. Only a successful, recognisable read may be "empty".
 * off: the service says the module is not switched on at this hospital (Issue #71 gate), which is not the same as nothing waiting.
 */
export function readPhase(status,body,parse){
 if(status===401)return {phase:"login"};
 if(status===403||status===404)return {phase:"denied"};
 if(status===503&&isObj(body)&&[body.code,body.error].includes("module_not_authorized"))return {phase:"off"};
 if(status<200||status>=300)return {phase:"unavailable"};
 const rows=parse?parse(body):null;
 if(!rows)return {phase:"unavailable"};
 const more=isObj(body)&&!!(body.nextAfter||body.nextCursor||body.truncated===true||(int(body.total)!==null&&int(body.total)>rows.length));
 const total=isObj(body)&&int(body.total)!==null?body.total:rows.length;
 // The dose worklist counts its overdue doses across every page.
 const overdue=isObj(body)&&int(body.overdue)!==null?body.overdue:undefined;
 // Patients left out because the consent check gave no answer (triage queue).
 const missing=consentUnanswered(body)?{unanswered:consentUnanswered(body)}:{};
 return rows.length===0?{phase:"empty",rows:[],total:0,...missing}:{phase:"ready",rows,more,total,...missing,...(overdue===undefined?{}:{overdue})};
}
/** Why a client call gave nothing: signed out, not part of the role, switched off, or not answered. A sign-out or a refusal is never called a list that could not be read. */
export const whyUnread=r=>readPhase(r.ok?0:r.status,{code:r.error},null).phase;
export const hasRows=s=>s?.phase==="ready"||s?.phase==="empty";

// ---------------------------------------------------------------- display helpers
/** A short, non-identifying reference for a row; never a substitute for checking two identifiers on the record. */
/** The hospital patient number; a dash while it is not known. */
export function patientRef(id){return shownPatientNumber(id);}
const DAY=86400000;
/** Calendar day [start,end) of now at the hospital; the computer's own day only while the hospital's time zone is not known. */
export function dayWindow(now=new Date(),zone){const {start,end}=hospitalDay(now,zone);return [start.getTime(),end.getTime()];}
export const isToday=(iso,now=new Date(),zone)=>{if(!iso)return false;const t=Date.parse(iso),[s,e]=dayWindow(now,zone);return t>=s&&t<e;};
/** Signed whole minutes from now to iso (negative: in the past). */
export const minutesFrom=(iso,now=new Date())=>iso?Math.round((Date.parse(iso)-now.getTime())/60000):null;
export function durationText(minutes,lang){
 const m=Math.abs(minutes),h=Math.floor(m/60),r=m%60;
 return h>0?(lang==="fr"?`${h} h ${String(r).padStart(2,"0")}`:`${h} h ${r} min`):`${r} min`;
}
/** "overdue 25 min" / "due in 10 min", from the service's own overdue flag when it gives one. */
export function dueText(iso,lang,now=new Date(),overdueFlag){
 const t=NURSE_TEXT[lang],m=minutesFrom(iso,now);
 if(m===null)return t.noTime;
 const late=overdueFlag===undefined?m<0:overdueFlag;
 if(late)return t.overdueBy.replace("{d}",durationText(Math.min(m,0),lang));
 return m<=0?t.dueNow:t.dueIn.replace("{d}",durationText(m,lang));
}

// ---------------------------------------------------------------- derived views
/** Tasks from the ward list and my own list, one row per task, overdue and critical first, then by due time. */
export function mergeTasks(...lists){
 const seen=new Map();
 for(const list of lists)for(const t of list??[])if(!seen.has(t.taskId))seen.set(t.taskId,t);
 return [...seen.values()].sort((a,b)=>Number(b.overdue)-Number(a.overdue)||Number(b.critical)-Number(a.critical)||(Date.parse(a.dueAt??"")||Infinity)-(Date.parse(b.dueAt??"")||Infinity));
}
export const sortDoses=doses=>[...doses].sort((a,b)=>Number(b.overdue)-Number(a.overdue)||(Date.parse(a.scheduledAt??"")||Infinity)-(Date.parse(b.scheduledAt??"")||Infinity));
/** Unresolved observation alerts, critical before "interpretation unavailable", newest first. */
export const openObservationAlerts=rows=>rows.filter(a=>!a.resolved).sort((a,b)=>Number(b.kind==="CRITICAL")-Number(a.kind==="CRITICAL")||(Date.parse(b.raisedAt??"")||0)-(Date.parse(a.raisedAt??"")||0));
/** On-duty alerts still waiting: not acknowledged, escalated first. */
export const openDutyAlerts=rows=>rows.filter(a=>a.state!=="ACKNOWLEDGED").sort((a,b)=>Number(b.escalated)-Number(a.escalated)||(Date.parse(b.createdAt??"")||0)-(Date.parse(a.createdAt??"")||0));

/**
 * One row per bed. Task, dose and alert counts join on the patient of the active assignment.
 * allergies: Map patientId -> {phase,rows}. Absent means not read (shown as not checked, never as "no allergies").
 */
export function buildBoard(beds,{tasks=null,doses=null,observations=null,allergies=new Map()}={}){
 const by=(rows,f)=>{if(!rows)return null;const m=new Map();for(const r of rows)if(r.patientId&&f(r))m.set(r.patientId,(m.get(r.patientId)??0)+1);return m;};
 const overdueTasks=by(tasks,t=>t.overdue),openTasks=by(tasks,()=>true),dueDoses=by(doses,()=>true),lateDoses=by(doses,d=>d.overdue),alerts=by(observations,a=>!a.resolved);
 const n=(m,id)=>m?(m.get(id)??0):null;
 return beds.map(b=>{
  const p=b.patientId,a=p?allergies.get(p):undefined;
  return {...b,occupied:!!p,
   tasksOpen:p?n(openTasks,p):null,tasksOverdue:p?n(overdueTasks,p):null,
   dosesDue:p?n(dueDoses,p):null,dosesOverdue:p?n(lateDoses,p):null,
   alerts:p?n(alerts,p):null,
   allergy:!p?null:!a?{phase:"unread"}:a.phase==="ready"?{phase:"ready",...a.rows[0]}:{phase:a.phase}};
 });
}
export const needsAttention=row=>!!row.occupied&&((row.tasksOverdue??0)>0||(row.dosesOverdue??0)>0||(row.alerts??0)>0);

/**
 * The patient a ward opens on: the most urgent occupied bed with a stay, in this order: an open critical observation alert, an overdue dose,
 * an overdue task, an overdue round, any other attention, then the first occupied bed in board order. A free bed or a bed without a stay is never chosen.
 * Only a navigation choice: nothing clinical is prefilled from it. critical: patient ids with an open CRITICAL alert.
 */
export function urgencyRank(row,{critical=new Set(),now=Date.now()}={}){
 if(!row?.occupied||!validId(row.patientId)||!validId(row.encounterId))return -1;
 if(critical.has(row.patientId))return 5;
 if((row.dosesOverdue??0)>0)return 4;
 if((row.tasksOverdue??0)>0)return 3;
 if(row.nextRoundDueAt&&Date.parse(row.nextRoundDueAt)<now)return 2;
 if(needsAttention(row))return 1;
 return 0;
}
export function pickMostUrgent(rows,options={}){
 let best=null,bestRank=-1;
 for(const r of rows??[]){const rank=urgencyRank(r,options);if(rank>bestRank){best=r;bestRank=rank;}}
 return best;
}
/** Patient ids with an open critical observation alert. */
export const criticalPatients=alerts=>new Set((alerts??[]).filter(a=>!a.resolved&&a.kind==="CRITICAL"&&a.patientId).map(a=>a.patientId));

/**
 * "My patients": only patients the server says are this nurse's, from stored assignments: the beds the ward manager assigned to the nurse for
 * the running shift (V494, the patient in the bed now), nursing tasks assigned to the nurse (my-tasks),
 * handovers addressed to the nurse and not yet acknowledged (my-handovers), and the queue of the consultation points the nurse is assigned to.
 * Nothing is inferred from the ward chosen on this page. Returns one row per patient with the reasons, most pressing first.
 * place: patientId -> {bed, encounterId} from the ward board, when the patient is in a bed of the chosen ward.
 */
export function myPatients({tasks=[],handovers=[],consult=[],assigned=[],place=new Map()}={}){
 const rows=new Map();
 const row=(pid,enc)=>{let r=rows.get(pid);if(!r){r={patientId:pid,encounterId:enc??place.get(pid)?.encounterId??null,bed:place.get(pid)?.bed??null,reasons:[],tasks:0,overdue:0,handovers:0,point:null,emergency:false,ward:null};rows.set(pid,r);}if(!r.encounterId&&enc)r.encounterId=enc;return r;};
 for(const x of assigned??[]){if(!validId(x.patientId))continue;const r=row(x.patientId,x.encounterId);if(x.bed&&!r.bed)r.bed=x.bed;if(x.ward&&!r.ward)r.ward=x.ward;if(!r.reasons.includes("assigned"))r.reasons.push("assigned");}
 for(const t of tasks??[]){if(!validId(t.patientId))continue;const r=row(t.patientId,t.encounterId);r.tasks++;if(t.overdue)r.overdue++;if(!r.reasons.includes("task"))r.reasons.push("task");}
 for(const h of handovers??[]){if(!validId(h.patientId)||h.status!=="SUBMITTED")continue;const r=row(h.patientId,h.encounterId);r.handovers++;if(!r.reasons.includes("handover"))r.reasons.push("handover");}
 for(const e of consult??[]){if(!validId(e.patientId))continue;const r=row(e.patientId,e.encounterId);r.point=e;if(!r.reasons.includes("point"))r.reasons.push("point");}
 return [...rows.values()].sort((a,b)=>b.overdue-a.overdue||b.handovers-a.handovers||b.tasks-a.tasks||(a.bed??"~").localeCompare(b.bed??"~",undefined,{numeric:true}));
}

/** The needs a patient can be filtered on in "Patients", in display order. */
export const NEEDS=Object.freeze(["doseOverdue","doseDue","vitalsDue","news2","taskDue","triage","handover","admission","discharge"]);
/**
 * "Patients": everyone needing attention, one row per patient, with the needs that come from successful reads only.
 * Ward patients come from the chosen ward's board (doses, tasks and alerts already joined); triage, handovers and ADT come from their own lists.
 */
export function attentionPatients({board=[],doses=[],observations=[],tasks=[],handovers=[],encounters=[],triage=[],now=new Date(),zone=null}={}){
 const t=now.getTime(),rows=new Map();
 const row=(pid,enc)=>{let r=rows.get(pid);if(!r){r={patientId:pid,encounterId:enc??null,bed:null,needs:new Set(),dosesOverdue:0,dosesDue:0,tasksDue:0,alerts:0,critical:false};rows.set(pid,r);}if(!r.encounterId&&enc)r.encounterId=enc;return r;};
 for(const b of board??[]){if(!b.occupied||!validId(b.patientId))continue;const r=row(b.patientId,b.encounterId);r.bed=b.bed;if(b.nextRoundDueAt&&Date.parse(b.nextRoundDueAt)<t)r.needs.add("vitalsDue");}
 for(const d of doses??[]){if(!validId(d.patientId))continue;const r=row(d.patientId,null);if(d.overdue){r.dosesOverdue++;r.needs.add("doseOverdue");}else{r.dosesDue++;r.needs.add("doseDue");}}
 for(const a of observations??[]){if(!validId(a.patientId)||a.resolved)continue;const r=row(a.patientId,null);r.alerts++;if(a.kind==="CRITICAL")r.critical=true;r.needs.add("news2");}
 for(const x of tasks??[]){if(!validId(x.patientId)||!x.overdue)continue;const r=row(x.patientId,x.encounterId);r.tasksDue++;r.needs.add("taskDue");}
 for(const q of triage??[]){if(!validId(q.patientId)||!["ARRIVED","WAITING"].includes(q.stage))continue;row(q.patientId,null).needs.add("triage");}
 for(const h of handovers??[]){if(!validId(h.patientId)||h.status!=="SUBMITTED")continue;row(h.patientId,h.encounterId).needs.add("handover");}
 const adt=adtToday(encounters,now,zone);
 for(const e of adt.admitted)row(e.patientId,e.encounterId).needs.add("admission");
 for(const e of adt.dischargePlanned)row(e.patientId,e.encounterId).needs.add("discharge");
 const weight=r=>(r.critical?100:0)+r.dosesOverdue*10+r.tasksDue*5+(r.needs.includes("vitalsDue")?4:0)+(r.needs.includes("triage")?3:0)+r.alerts*2+r.needs.length;
 return [...rows.values()].filter(r=>r.needs.size>0).map(r=>({...r,needs:NEEDS.filter(n=>r.needs.has(n))})).sort((a,b)=>weight(b)-weight(a)||(a.bed??"~").localeCompare(b.bed??"~",undefined,{numeric:true}));
}
/** Count of patients per need, for the filter chips. */
export const needCounts=rows=>Object.fromEntries(NEEDS.map(n=>[n,(rows??[]).filter(r=>r.needs.includes(n)).length]));
export const NEED_TEXT=Object.freeze({
 en:{doseOverdue:"Dose overdue",doseDue:"Dose due",vitalsDue:"Round or vitals due",news2:"NEWS2 or observation alert",taskDue:"Task overdue",triage:"Waiting for triage",handover:"Handover pending",admission:"Admitted today",discharge:"Discharge planned",
  assigned:"Your bed this shift",task:"Task assigned to you",point:"At your consultation point",all:"All"},
 fr:{doseOverdue:"Dose en retard",doseDue:"Dose prévue",vitalsDue:"Tournée ou constantes dues",news2:"Alerte NEWS2 ou d’observation",taskDue:"Tâche en retard",triage:"En attente de triage",handover:"Transmission en attente",admission:"Admis aujourd’hui",discharge:"Sortie prévue",
  assigned:"Votre lit pour ce poste",task:"Tâche qui vous est attribuée",point:"À votre point de consultation",all:"Tous"},
});

/** Admissions, discharges and planned movements in the caller's encounter scope, from the first page of the worklist. */
export function adtToday(encounters,now=new Date(),zone){
 const rows=encounters??[];
 return {
  admitted:rows.filter(e=>(e.stage==="ACTIVE"||e.stage==="DISCHARGE_PLANNED")&&isToday(e.startedAt,now,zone)),
  dischargePlanned:rows.filter(e=>e.stage==="DISCHARGE_PLANNED"),
  discharged:rows.filter(e=>e.stage==="DISCHARGED"&&isToday(e.updatedAt,now,zone)),
  expected:rows.filter(e=>e.stage==="PLANNED"),
 };
}
/** Published rosters whose period covers today. */
export const rostersToday=(rosters,now=new Date(),zone)=>{const day=facilityDay(now,zone);return (rosters??[]).filter(r=>r.status==="PUBLISHED"&&r.periodStart&&r.periodEnd&&r.periodStart<=day&&day<=r.periodEnd);};
/** Shifts on now, then the rest of today's shifts still to start. */
export function shiftsToday(shifts,now=new Date(),zone){
 const t=now.getTime(),[,end]=dayWindow(now,zone);
 const on=[],later=[];
 for(const s of shifts??[]){const a=Date.parse(s.startsAt??""),b=Date.parse(s.endsAt??"");if(!Number.isFinite(a)||!Number.isFinite(b))continue;
  if(a<=t&&t<b)on.push(s);else if(a>t&&a<end)later.push(s);}
 const order=(x,y)=>Date.parse(x.startsAt)-Date.parse(y.startsAt);
 return {on:on.sort(order),later:later.sort(order)};
}

/** The urgent strip: each figure only from a successful read; otherwise the state of that read. */
export function urgentFigures(loaded){
 const fig=(key,count,screen)=>{const s=loaded[key];return hasRows(s)?{key,count:count(s.rows,s),more:!!s.more,screen}:{key,phase:s?.phase??"loading",screen};};
 // Tasks: my own list, plus the ward's list once it has been read; a failed ward read does not hide my own overdue tasks.
 const ward=hasRows(loaded.wardTasks)?loaded.wardTasks.rows:[];
 return [
  fig("doses",(r,s)=>s.overdue??r.filter(d=>d.overdue).length,SCREENS.doses),
  fig("myTasks",r=>mergeTasks(r,ward).filter(t=>t.overdue).length,SCREENS.tasks),
  fig("observations",r=>openObservationAlerts(r).length,SCREENS.observations),
  fig("duty",r=>openDutyAlerts(r).length,SCREENS.duty),
  fig("handovers",r=>r.length,SCREENS.handovers),
 ];
}

/**
 * The top row as shown: a list this role may not read is left out, so the row holds only figures and real states.
 * A read that failed, is loading, needs a new sign-in or is switched off always stays. allLocked: every list was refused for the role.
 */
export function urgentView(figures){
 const shown=figures.filter(f=>f.count!==undefined||f.phase!=="denied");
 return {shown,locked:figures.length-shown.length,allLocked:figures.length>0&&shown.length===0};
}
/**
 * Tabs and side panels as shown: a part whose read this role may not open is left out, the same rule as the top row.
 * Loading, failed, sign-in or switched-off parts always stay. parts: [{key,phase}]. allLocked: every part was refused.
 */
export function readableParts(parts){
 const shown=parts.filter(p=>p.phase!=="denied").map(p=>p.key);
 return {shown,allLocked:parts.length>0&&shown.length===0};
}
/** Spec v2.4 quick actions: R06 ward nurse, R07 nursing supervisor (charge view). Gated by the caller on module status. */
export function quickActionKeys(charge){
 return charge?["board","qOverdue","qCarePlan","qReviewHandover"]:["board","qVitals","qDose","qRecordTask","qHandover"];
}
/** Bed figures of one ward for the charge view, exactly as the occupancy read gave them; null without a ward. */
export function wardFigures(ward){
 if(!ward)return null;
 return [{key:"bedsOccupied",value:ward.occupied,of:ward.bedsInService},{key:"bedsFree",value:ward.free},{key:"bedsOut",value:ward.bedsOutOfService}];
}

export const NURSE_TEXT=Object.freeze({
 en:{
  lists:"Worklists",listsLocked:"Your role cannot view the ward lists. Ask the system administrator if this is wrong.",panelsLocked:"Your role cannot view the other ward lists. Ask the system administrator if this is wrong.",qVitals:"Record vitals",qDose:"Open due dose",qRecordTask:"Record task",qHandover:"Handover",qOverdue:"Review overdue tasks",qCarePlan:"Review care plan",qReviewHandover:"Review handover",
  deniedAll:"Your role cannot view these lists. Ask the system administrator if this is wrong.",wardFigures:"Ward occupancy",bedsOccupied:"Beds occupied",bedsFree:"Beds free",bedsOut:"Beds out of service",ofBeds:"{n} of {t}",
  title:"Ward nursing",
  ward:"Ward",chooseWard:"Choose a ward",asOf:"Updated {t}",urgent:"Needs attention now",
  u_doses:"Doses overdue",u_myTasks:"Nursing tasks overdue",u_observations:"Observation alerts open",u_duty:"On-duty alerts waiting",u_handovers:"Handovers to acknowledge",
  u1_doses:"Dose overdue",u1_myTasks:"Nursing task overdue",u1_observations:"Observation alert open",u1_duty:"On-duty alert waiting",u1_handovers:"Handover to acknowledge",
  attention:"Act now",clear:"None waiting",open:"Open",openList:"Open full list",more:"more than ",firstPage:"From the first page of results.",
  loading:"Loading…",empty:"Nothing waiting.",denied:"Your role cannot view this list.",login:"Sign in again to see this list.",off:"This module is not switched on at this hospital.",unavailable:"Could not be read. This does not mean there is nothing waiting.",
  board:"Ward board",boardCaption:"Beds on {w}, with tasks, doses and alerts for each patient",boardNone:"Choose a ward to see its beds.",bed:"Bed",patient:"Patient",since:"In bed since",allergies:"Allergies",tasks:"Tasks",doses:"Doses",alerts:"Alerts",flags:"Flags",
  free:"Free",outOfService:"Out of service",noOverdue:"{n} open",overdueN:"{n} overdue",dueN:"{n} due",alertN:"{n} open",
  allergyHas:"Allergies",allergyNka:"No known allergies",allergyNot:"Not assessed",allergyUnread:"Not checked",allergyOff:"Not available",allergyHigh:"High risk",
  boardNotConnected:"This board shows beds, patient names where your role may read them, record references, tasks, doses and alerts. Acuity, isolation and fall-risk flags are on the patient record. Check two identifiers on the patient record before any care.",
  refNote:"Patient references are the start of the record number, not an identity check.",
  medRound:"Medication round",medCaption:"Doses due or overdue, earliest first",time:"Due",medication:"Medicine",status:"Status",overdue:"Overdue",due:"Due",
  obs:"Observations",obsCaption:"Observation alerts not yet resolved",kind:"Alert",raised:"Raised",critical:"Critical value",uninterpretable:"Value could not be interpreted",high:"high",low:"low",ack:"Acknowledged",notAck:"Not acknowledged",
  obsNotConnected:"Observation schedules and early-warning scores are not connected yet. Record observations as your care plan and local policy require.",recordObs:"Record observations",
  myTasks:"My nursing tasks",tasksCaption:"Your tasks and your ward's tasks, overdue first",task:"Task",priority:"Priority",critFlag:"Critical",
  verify:"Tasks to verify",verifyCaption:"Tasks performed and waiting for a second nurse",
  handovers:"Handovers to acknowledge",handoverCaption:"Handovers sent to you",received:"Sent",outstanding:"Outstanding tasks",
  adt:"Admissions, transfers and discharges",adtCaption:"Encounters in your care scope today",admittedToday:"Admitted today",dischargePlanned:"Discharge planned",dischargedToday:"Discharged today",expected:"Expected admissions",
  last24:"Last 24 hours, whole hospital",admissions:"Admissions",discharges:"Discharges",transfersOut:"Moved to another bed or ward",sentElsewhere:"Sent to another hospital",stage:"Stage",started:"Started",
  stage_PLANNED:"Expected",stage_ACTIVE:"Admitted",stage_DISCHARGE_PLANNED:"Discharge planned",stage_DISCHARGED:"Discharged",
  duty:"Critical and on-duty alerts",dutyCaption:"Alerts sent to you or your on-duty role",alert:"Alert",severity:"Severity",escalated:"Escalated",waiting:"Waiting",ackBy:"Acknowledge by",
  staffing:"Staffing on shift",staffCaption:"Staff on published rosters covering today",onNow:"On shift now",later:"Later today",staff:"Staff",shift:"Shift",ends:"Ends",starts:"Starts",dept:"Department",overtime:"Overtime",noRoster:"No published roster covers today.",
  capacity:"Bed capacity",capCaption:"Beds in service, occupied and free per ward",occupied:"Occupied",freeBeds:"Free",oos:"Out of service",occupancy:"Occupancy",inService:"In service",
  overdueBy:"overdue {d}",dueIn:"due in {d}",dueNow:"due now",noTime:"no time",
  noWards:"No ward has been created yet. The ward manager or the hospital administrator adds the wards and their beds on the Bed board.",notJoined:"Some columns could not be read and show a dash: {l}.",acknowledge:"Acknowledge",full:"Full",shownOf:"Showing {n} of {t}.",
  p_ROUTINE:"Routine",p_URGENT:"Urgent",p_ASAP:"As soon as possible",p_STAT:"Immediately",
 },
 fr:{
  lists:"Listes de travail",listsLocked:"Votre rôle ne permet pas de consulter les listes du service. Adressez-vous à l’administrateur du système si c’est une erreur.",panelsLocked:"Votre rôle ne permet pas de consulter les autres listes du service. Adressez-vous à l’administrateur du système si c’est une erreur.",qVitals:"Saisir les constantes",qDose:"Ouvrir une dose prévue",qRecordTask:"Enregistrer une tâche",qHandover:"Transmettre",qOverdue:"Examiner les tâches en retard",qCarePlan:"Examiner le plan de soins",qReviewHandover:"Examiner la transmission",
  deniedAll:"Votre rôle ne permet pas de consulter ces listes. Adressez-vous à l’administrateur du système si c’est une erreur.",wardFigures:"Occupation du service",bedsOccupied:"Lits occupés",bedsFree:"Lits libres",bedsOut:"Lits hors service",ofBeds:"{n} sur {t}",
  title:"Soins infirmiers du service",
  ward:"Service",chooseWard:"Choisir un service",asOf:"Mis à jour à {t}",urgent:"À traiter maintenant",
  u_doses:"Doses en retard",u_myTasks:"Tâches infirmières en retard",u_observations:"Alertes d’observation ouvertes",u_duty:"Alertes de garde en attente",u_handovers:"Transmissions à acquitter",
  u1_doses:"Dose en retard",u1_myTasks:"Tâche infirmière en retard",u1_observations:"Alerte d’observation ouverte",u1_duty:"Alerte de garde en attente",u1_handovers:"Transmission à acquitter",
  attention:"À traiter",clear:"Rien en attente",open:"Ouvrir",openList:"Ouvrir la liste complète",more:"plus de ",firstPage:"D’après la première page de résultats.",
  loading:"Chargement…",empty:"Rien en attente.",denied:"Votre rôle ne permet pas de consulter cette liste.",login:"Reconnectez-vous pour voir cette liste.",off:"Ce module n’est pas activé dans cet hôpital.",unavailable:"Lecture impossible. Cela ne signifie pas qu’il n’y a rien en attente.",
  board:"Tableau du service",boardCaption:"Lits de {w}, avec les tâches, doses et alertes de chaque patient",boardNone:"Choisissez un service pour voir ses lits.",bed:"Lit",patient:"Patient",since:"Au lit depuis",allergies:"Allergies",tasks:"Tâches",doses:"Doses",alerts:"Alertes",flags:"Signalements",
  free:"Libre",outOfService:"Hors service",noOverdue:"{n} ouvertes",overdueN:"{n} en retard",dueN:"{n} dues",alertN:"{n} ouvertes",
  allergyHas:"Allergies",allergyNka:"Aucune allergie connue",allergyNot:"Non évaluées",allergyUnread:"Non vérifiées",allergyOff:"Non disponibles",allergyHigh:"Risque élevé",
  boardNotConnected:"Ce tableau affiche les lits, les noms des patients lorsque votre rôle permet de les lire, les références de dossier, les tâches, les doses et les alertes. Le niveau de dépendance, l’isolement et le risque de chute figurent dans le dossier du patient. Vérifiez deux identifiants dans le dossier avant tout soin.",
  refNote:"Les références patient sont le début du numéro de dossier, pas une vérification d’identité.",
  medRound:"Tour des médicaments",medCaption:"Doses dues ou en retard, les plus anciennes d’abord",time:"Prévue",medication:"Médicament",status:"État",overdue:"En retard",due:"Due",
  obs:"Observations",obsCaption:"Alertes d’observation non résolues",kind:"Alerte",raised:"Émise",critical:"Valeur critique",uninterpretable:"Valeur non interprétable",high:"haute",low:"basse",ack:"Acquittée",notAck:"Non acquittée",
  obsNotConnected:"Les plans d’observation et les scores d’alerte précoce ne sont pas encore reliés. Relevez les observations selon le plan de soins et la politique locale.",recordObs:"Saisir des observations",
  myTasks:"Mes tâches infirmières",tasksCaption:"Vos tâches et celles du service, les retards d’abord",task:"Tâche",priority:"Priorité",critFlag:"Critique",
  verify:"Tâches à vérifier",verifyCaption:"Tâches réalisées en attente d’un second infirmier",
  handovers:"Transmissions à acquitter",handoverCaption:"Transmissions qui vous sont adressées",received:"Envoyée",outstanding:"Tâches en suspens",
  adt:"Admissions, transferts et sorties",adtCaption:"Séjours de votre périmètre de soins aujourd’hui",admittedToday:"Admis aujourd’hui",dischargePlanned:"Sortie prévue",dischargedToday:"Sortis aujourd’hui",expected:"Admissions attendues",
  last24:"Dernières 24 heures, tout l’hôpital",admissions:"Admissions",discharges:"Sorties",transfersOut:"Changements de lit ou de service",sentElsewhere:"Envoyés vers un autre hôpital",stage:"Étape",started:"Début",
  stage_PLANNED:"Attendu",stage_ACTIVE:"Admis",stage_DISCHARGE_PLANNED:"Sortie prévue",stage_DISCHARGED:"Sorti",
  duty:"Alertes critiques et de garde",dutyCaption:"Alertes qui vous sont adressées ou à votre rôle de garde",alert:"Alerte",severity:"Gravité",escalated:"Escaladée",waiting:"En attente",ackBy:"À acquitter avant",
  staffing:"Effectifs du poste",staffCaption:"Personnel des plannings publiés couvrant aujourd’hui",onNow:"En poste",later:"Plus tard aujourd’hui",staff:"Personnel",shift:"Poste",ends:"Fin",starts:"Début",dept:"Service",overtime:"Heures supplémentaires",noRoster:"Aucun planning publié ne couvre aujourd’hui.",
  capacity:"Capacité en lits",capCaption:"Lits en service, occupés et libres par service",occupied:"Occupés",freeBeds:"Libres",oos:"Hors service",occupancy:"Occupation",inService:"En service",
  overdueBy:"en retard de {d}",dueIn:"dans {d}",dueNow:"à faire maintenant",noTime:"sans heure",
  noWards:"Aucun service n’est encore créé. Le responsable du service ou l’administrateur de l’hôpital ajoute les services et leurs lits sur le tableau des lits.",notJoined:"Certaines colonnes n’ont pas pu être lues et affichent un tiret : {l}.",acknowledge:"Acquitter",full:"Complet",shownOf:"{n} affichés sur {t}.",
  p_ROUTINE:"Routine",p_URGENT:"Urgent",p_ASAP:"Dès que possible",p_STAT:"Immédiat",
 },
});
