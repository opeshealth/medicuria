import {shownPatientNumber} from "../registry/patient-number.mjs";
import {dayWindow} from "./office.mjs";
import {consentUnanswered} from "../triage/consent-unanswered.mjs";
import {FINDING_WORDS,findingState} from "../imaging/finding-state.mjs";
// Doctor / clinician role home (G-S04, UIUX v1.1 pattern H): urgent exceptions, quick actions, then worklists with real rows.
// Every row comes from an existing authorised same-origin BFF read; each service re-authorises and limits the answer to the
// verified clinician's care scope. Nothing here invents a patient, a count or a hospital value. A read that fails, is refused or
// answers in an unrecognised shape is shown as unavailable or denied, never as "nothing waiting".

/** Work areas whose home is the clinician dashboard: emergency/triage, encounters, notes, observations, prescribing, theatre, referrals, specialty clinics. */
export const DOCTOR_AREAS=Object.freeze(["M03","M05","M06","M08","M14","M16","M17"]);
export function isDoctorHome(workArea){return typeof workArea==="string"&&DOCTOR_AREAS.includes(workArea);}

/** Hard ceilings on the extra per-patient reads (names, beds, allergies) so a large census never floods the services. */
export const LIMITS=Object.freeze({patients:20,names:40,rows:8,concurrency:6});

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isId=v=>typeof v==="string"&&UUID.test(v);
const isTime=v=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const str=v=>typeof v==="string"&&v.length>0&&v.length<=200?v:null;
const time=v=>isTime(v)?v:null;
export const camelKeys=r=>r&&typeof r==="object"?Object.fromEntries(Object.entries(r).map(([k,v])=>[k.replace(/_([a-z])/g,(_,c)=>c.toUpperCase()),v])):r;
const arr=(body,key)=>Array.isArray(body)?body:body&&typeof body==="object"&&Array.isArray(body[key])?body[key]:null;

/** The most rows each list of its service answers (laboratory, imaging, medication). A list this long may leave rows out, and the page says so. */
export const LIST_LIMITS=Object.freeze({labResults:500,labCritical:200,imagingResults:200,imagingCritical:200,imagingRequests:200,medication:200,blood:200});
/** Which of these lists (name: number of rows read, null when unread) came back full. */
export const fullLists=counts=>Object.keys(counts).filter(k=>LIST_LIMITS[k]!==undefined&&counts[k]!==null&&counts[k]>=LIST_LIMITS[k]);

/** The version of a laboratory order the doctor reviews: the newest verified or outside result that no report holds yet, otherwise the latest report. */
export const labVersion=r=>isId(r?.newestUnreported)?r.newestUnreported.toLowerCase():isId(r?.latestReportId)?r.latestReportId.toLowerCase():null;
/** A validated or outside result of the order is not in a released report yet. A service that does not name the reports says nothing, so neither does the page. */
export const labUnreleased=r=>!!r&&"latestReportId" in r&&(!isId(r.latestReportId)||isId(r.newestUnreported));

/** Said beside a value the laboratory validated and has not released, or that it corrected after the report the doctor read. */
export const NOT_RELEASED=Object.freeze({en:"Not released yet",fr:"Pas encore libéré"});

/** The hospital's calendar day as an ISO window the services accept; the computer's own day until the hospital's time zone is known. */
export function localDay(now=new Date(),zone){
 const {from,to}=dayWindow(now,zone);
 return {from,to};
}
const dayQuery=(now,zone,limit)=>{const d=localDay(now,zone);return "?from="+encodeURIComponent(d.from)+"&to="+encodeURIComponent(d.to)+(limit?"&limit="+limit:"");};

const QUEUE_STATES=["WAITING","CALLED","IN_CONSULTATION"];
// ---- parsers: body -> rows, or null when the body is not the documented contract (shown as unavailable)
const P={
 encounters(body){
  const items=arr(body,"items");if(!items)return null;
  return items.filter(r=>r&&isId(r.patientId)&&isId(r.encounterId)&&typeof r.stage==="string").map(r=>({patientId:r.patientId.toLowerCase(),encounterId:r.encounterId.toLowerCase(),stage:r.stage,startedAt:time(r.startedAt),updatedAt:time(r.updatedAt),
   responsibleIsMe:r.responsibleIsMe===true,onMyCareTeam:r.onMyCareTeam===true}));
 },
 appointments(body){
  const items=arr(body,"items");if(!items)return null;
  return items.filter(r=>r&&isId(r.appointmentId)&&isTime(r.startsAt)).map(r=>({id:r.appointmentId,patientId:isId(r.patientRef)?r.patientRef.toLowerCase():null,status:str(r.status)??"",startsAt:r.startsAt,endsAt:time(r.endsAt),resource:str(r.resourceCode)}));
 },
 labCritical(body){
  const items=arr(body,"notifications");if(!items)return null;
  return items.filter(r=>r&&isId(r.notificationId)&&isId(r.patientId)).map(r=>({id:r.notificationId,sourceId:isId(r.orderId)?r.orderId.toLowerCase():null,patientId:r.patientId.toLowerCase(),interpretation:str(r.interpretation),status:str(r.status)??"",at:time(r.createdAt),dueAt:time(r.dueAt),escalated:!!r.escalatedAt,critical:true}));
 },
 labResults(body){
  const items=arr(body,"orders");if(!items)return null;
  return items.filter(r=>r&&isId(r.orderId)&&isId(r.patientId)).map(r=>({id:r.orderId,sourceId:r.orderId.toLowerCase(),versionRef:labVersion(r),
   // A colleague confirmed reading the report: it is done for the others, while the doctor who asked keeps it until they read it themselves.
   readByColleague:r.reportAcknowledged===true&&r.orderedByMe===false&&!isId(r.newestUnreported),
   patientId:r.patientId.toLowerCase(),priority:str(r.priority),status:str(r.status)??"",at:time(r.acceptedAt)??time(r.requestedAt),critical:false}));
 },
 imagingResults(body){
  // The imaging service (M12) answers in camelCase (requestId); earlier code read request_id, which dropped every result, critical ones too.
  // Both spellings are read, so a result is never lost to its field names.
  const items=arr(body,"items")?.map(camelKeys);if(!items)return null;
  return items.filter(r=>r&&isId(r.requestId)&&isId(r.patientId)).map(r=>({id:r.versionId??r.requestId,sourceId:r.requestId.toLowerCase(),versionRef:isId(r.versionId)?r.versionId.toLowerCase():null,patientId:r.patientId.toLowerCase(),procedure:str(r.procedureDisplay),modality:str(r.modalityCode),at:time(r.verifiedAt),critical:r.criticalFinding===true}));
 },
 // Open alerts on critical findings (M12 critical-alerts). The alert is raised when the radiologist submits the report, before a second person verifies it;
 // the results list names verified reports only. One row for each examination: its newest alert.
 imagingCritical(body){
  const items=arr(body,"items")?.map(camelKeys);if(!items)return null;
  const seen=new Set();
  return items.filter(r=>r&&isId(r.alertId)&&isId(r.requestId)&&isId(r.patientId)&&r.status!=="ACKNOWLEDGED").sort((a,b)=>(Date.parse(b.raisedAt??"")||0)-(Date.parse(a.raisedAt??"")||0))
   .filter(r=>!seen.has(r.requestId.toLowerCase())&&!!seen.add(r.requestId.toLowerCase()))
   .map(r=>({id:r.alertId,sourceId:r.requestId.toLowerCase(),versionRef:isId(r.reportVersionId)?r.reportVersionId.toLowerCase():null,patientId:r.patientId.toLowerCase(),procedure:str(r.procedureDisplay),modality:str(r.modalityCode),at:time(r.raisedAt),
    critical:true,notVerified:r.reportStatus!=="VERIFIED",finding:findingState(r),escalated:!!r.escalatedAt}));
 },
 notes(body){
  const items=arr(body,"items");if(!items)return null;
  return items.filter(r=>r&&isId(r.noteId)&&isId(r.patientId)).map(r=>({id:r.noteId,patientId:r.patientId.toLowerCase(),kind:r.kind==="COSIGN"?"COSIGN":"SIGN",since:time(r.since)}));
 },
 medication(body){
  const items=arr(body,"items");if(!items)return null;
  return items.filter(r=>r&&isId(r.orderId)&&isId(r.patientId)).map(r=>({id:r.orderId,patientId:r.patientId.toLowerCase(),medication:str(r.medication),status:str(r.status)??"",priority:str(r.priority),reviewRequired:r.reviewRequired===true,openStop:r.openStop===true,at:time(r.updatedAt)}));
 },
 referrals(body){
  const items=arr(body,"items");if(!items)return null;
  return items.filter(r=>r&&isId(r.id)).map(r=>({id:r.id,patientId:isId(r.patient_ref)?r.patient_ref.toLowerCase():null,status:str(r.status)??"",urgency:str(r.urgency),side:str(r.owner_side),deadline:time(r.response_deadline),at:time(r.updated_at)??time(r.created_at)}));
 },
 theatre(body){
  const items=arr(body,"items");if(!items)return null;
  return items.filter(r=>r&&isId(r.caseId)).map(r=>({id:r.caseId,patientId:isId(r.patientRef)?r.patientRef.toLowerCase():null,procedure:str(r.procedureCode),laterality:str(r.laterality),room:str(r.roomCode),priority:str(r.priority),state:str(r.state)??"",startsAt:time(r.scheduledStart),signIn:r.signIn==="OK"?"OK":null,ready:r.readinessConfirmed===true}));
 },
 triage(body){
  const items=arr(body,"items");if(!items)return null;
  return items.filter(r=>r&&isId(r.caseId)&&isId(r.patientId)).map(r=>({id:r.caseId,patientId:r.patientId.toLowerCase(),stage:str(r.stage)??"",arrivedAt:time(r.arrivedAt),emergency:r.emergency===true,safetyHold:r.safetyHold===true,escalated:r.manualEscalation===true,paused:r.paused===true,assigned:!!r.assignee}));
 },
 // The doctor's consultation queue (the same read as the queue panel). Server order is kept: emergency, acuity, longest wait.
 // The entry id and revision travel unchanged: they are what the existing queue command (START) sends back.
 queue(body){
  const items=arr(body,"entries");if(!items)return null;
  return items.filter(r=>r&&isId(r.entryId)&&isId(r.patientId)&&QUEUE_STATES.includes(r.state)&&Number.isInteger(r.revision)).map(r=>({entryId:r.entryId,patientId:r.patientId.toLowerCase(),
   encounterId:isId(r.encounterId)?r.encounterId.toLowerCase():null,triageCaseId:isId(r.triageCaseId)?r.triageCaseId.toLowerCase():null,state:r.state,revision:r.revision,emergency:r.emergency===true,
   startedBy:str(r.startedBy),startedAt:time(r.startedAt),queuedAt:time(r.queuedAt),calledAt:time(r.calledAt),queueNumber:typeof r.queueNumber==="number"||typeof r.queueNumber==="string"?r.queueNumber:null}));
 },
 alerts(body){
  const items=arr(body,"items");if(!items)return null;
  return items.filter(r=>r&&isId(r.alertId)&&isId(r.patientId)&&r.resolved!==true).map(r=>({id:r.alertId,patientId:r.patientId.toLowerCase(),kind:r.kind==="CRITICAL"?"CRITICAL":"INTERPRETATION_UNAVAILABLE",direction:r.direction==="LOW"||r.direction==="HIGH"?r.direction:null,at:time(r.raisedAt),acknowledged:!!r.acknowledgedBy}));
 },
};
// The M14 route answers a bare array; normalise before parsing.
const theatreParse=body=>P.theatre(Array.isArray(body)?{items:body}:body);

/**
 * Panels and their reads. module gates the read on the server-derived status; the services still decide.
 * Every target is a canonical /workforce/clinical/<SCREEN_ID> screen.
 */
export const SOURCES=Object.freeze([
 {id:"encounters",module:"M04",url:()=>"/api/beds/proxy/encounter-worklist",parse:P.encounters,target:"M04-S01"},
 // V492: the visits assigned to the signed-in clinician (responsible clinician or care team). The service takes "me" from the session.
 {id:"assigned",module:"M04",url:()=>"/api/beds/proxy/encounter-worklist-mine",parse:P.encounters,target:"M04-S01"},
 {id:"clinic",module:"M02",url:(now,zone)=>"/api/scheduling/proxy/appointments/day"+dayQuery(now,zone,50),parse:P.appointments,target:"M02-S01"},
 {id:"labCritical",module:"M11",url:()=>"/api/lab/proxy/critical/open",parse:P.labCritical,target:"M11-S08"},
 {id:"labResults",module:"M11",url:()=>"/api/lab/proxy/orders/status/WITH_RESULTS",parse:P.labResults,target:"M11-S09"},
 {id:"imagingResults",module:"M12",url:()=>"/api/imaging/proxy/worklists/results",parse:P.imagingResults,target:"M12-S07"},
 // A critical finding whose report nobody verified yet: it opens in the Results inbox, where the alert is acknowledged.
 {id:"imagingCritical",module:"M12",url:()=>"/api/imaging/proxy/critical-alerts?state=open",parse:P.imagingCritical,target:"M11-S08"},
 {id:"notes",module:"M05",url:()=>"/api/clinical/notes/awaiting-signature?page=0&size=25",parse:P.notes,target:"M05-S04"},
 {id:"medication",module:"M08",url:()=>"/api/medication/proxy/worklist",parse:P.medication,target:"M08-S01"},
 {id:"reassessment",module:"M08",url:()=>"/api/medication/proxy/queue",parse:P.medication,target:"M08-S07"},
 {id:"referrals",module:"M16",url:()=>"/api/referrals/proxy/page?limit=50",parse:P.referrals,target:"M16-S01"},
 {id:"theatre",module:"M14",url:(now,zone)=>"/api/operations/proxy/M14/cases"+dayQuery(now,zone),parse:theatreParse,target:"M14-S01"},
 {id:"triage",module:"M03",url:()=>"/api/clinical/triage/facility-queue?view=FACILITY_QUEUE",parse:P.triage,target:"M03-S01"},
 {id:"alerts",module:"M06",url:()=>"/api/clinical/observation-governance/alerts?limit=50",parse:P.alerts,target:"M06-S02"},
]);
/** The consultation queue rows as the home uses them, from the queue panel's own read (ConsultationQueue onRead): the home never reads the queue twice. */
export const parseQueue=body=>P.queue(body);
export const sourceUrl=(source,now=new Date(),zone)=>source.url(now,zone);
export const navigable=status=>status==="available"||status==="check";
/** Reads this session may attempt: the module must be one the server lets it open. */
export function selectSources(statuses){return SOURCES.filter(s=>navigable(statuses?.[s.module]));}

/** The lists each page draws. The home and "Notes to sign" read only these; undefined (the full worklists) reads every list. */
export const VIEW_SOURCES=Object.freeze({
 home:Object.freeze(["clinic","labCritical","labResults","imagingResults","imagingCritical","medication","referrals","triage","alerts"]),
 notes:Object.freeze(["notes"]),
 lists:undefined,
});
/** Reads of one page: those its panels draw, among the reads this session may attempt. */
export function viewSources(statuses,view="lists"){const only=VIEW_SOURCES[view];return selectSources(statuses).filter(s=>!only||only.includes(s.id));}

/** ready | empty | denied | login | unavailable from an HTTP status and a parsed body. */
export function readPhase(status,rows){
 if(status===401)return "login";
 if(status===403||status===404)return "denied";
 if(status<200||status>=300||rows===null)return "unavailable";
 return rows.length?"ready":"empty";
}

// ---- per-patient enrichment parsers
export function parseName(body){
 if(!body||typeof body!=="object")return null;
 const name=str(body.legalName);
 return {name,dateOfBirth:typeof body.dateOfBirth==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(body.dateOfBirth)?body.dateOfBirth:null,provisional:body.identityStatus==="PROVISIONAL"};
}
export function parsePlacement(body){
 if(!body||typeof body!=="object")return null;
 const ward=str(body.ward),bed=str(body.bed),wardId=isId(body.wardId)?body.wardId.toLowerCase():null;
 return ward||bed?{wardId,ward,bed,assignedAt:time(body.assignedAt)}:null;
}
/** Allergy flag: "none-known", "not-assessed", or the active entries (high criticality first). null when unreadable. */
export function parseAllergies(body){
 if(!body||typeof body!=="object"||!Array.isArray(body.entries)||typeof body.assessmentState!=="string")return null;
 const active=body.entries.filter(e=>e&&e.clinicalStatus!=="inactive"&&e.clinicalStatus!=="resolved"&&e.verificationStatus!=="entered-in-error"&&e.verificationStatus!=="refuted");
 if(active.length)return {state:"present",count:active.length,high:active.some(e=>String(e.criticality).toLowerCase()==="high")};
 // Only an explicit NO_KNOWN_ALLERGIES assessment reads as "no known allergies"; UNKNOWN, NOT_ASSESSED or anything else is "not assessed".
 if(body.assessmentState==="NO_KNOWN_ALLERGIES")return {state:"none-known",count:0,high:false};
 return {state:"not-assessed",count:0,high:false};
}

/** Whole days (or hours under a day) since a start instant; null when unknown. */
export function lengthOfStay(start,now=new Date()){
 if(!isTime(start))return null;
 const ms=now.getTime()-Date.parse(start);if(ms<0)return null;
 const hours=Math.floor(ms/3600000);
 return hours<24?{unit:"h",value:hours}:{unit:"d",value:Math.floor(hours/24)};
}

/** My patients: active encounters in care scope (placements: encounterId -> placement, null = no active bed, "unavailable" = read failed), inpatients (with a bed) first, then longest stay. */
export function myPatients(encounters,placements={},now=new Date()){
 const active=(encounters??[]).filter(e=>e.stage==="ACTIVE"||e.stage==="DISCHARGE_PLANNED");
 return active.map(e=>{
  const raw=placements[e.encounterId],place=raw&&raw!=="unavailable"?raw:null,start=place?.assignedAt??e.startedAt;
  // location: pending (read not back), unknown (read failed: never shown as "no bed"), bed, or none (no active bed).
  const location=raw===undefined?"pending":raw==="unavailable"?"unknown":place?"bed":"none";
  return {...e,wardId:place?.wardId??null,ward:place?.ward??null,bed:place?.bed??null,inpatient:!!place,location,stay:lengthOfStay(start,now),since:start};
 }).sort((a,b)=>Number(b.inpatient)-Number(a.inpatient)||(Date.parse(a.since??"")||Infinity)-(Date.parse(b.since??"")||Infinity));
}

/**
 * Patients to attend, by what they need, from lists already read (nothing invented, nothing guessed by name):
 * waiting (arrived for the clinic or in the triage queue), results (critical first), sign (notes, orders to review or reassess),
 * round (admitted patients in care scope; the due time is on the ward-rounds screen) and referrals received.
 * Each row names the screen that acts on it and the record that travels with the patient. Urgent first, then the longest waiting.
 */
export const NEEDS=Object.freeze(["waiting","results","sign","round","referral"]);
export function patientNeeds(data,patients=[]){
 const rows=[];
 const add=(need,r)=>{if(r.patientId&&isId(r.patientId))rows.push({need,...r});};
 for(const a of data.clinic??[])if(a.status==="ARRIVED")add("waiting",{key:"clinic:"+a.id,patientId:a.patientId,screen:"M02-S03",urgent:false,at:a.startsAt,detail:"ARRIVED"});
 for(const c of data.triage??[])if(c.stage!=="CLOSED"&&c.stage!=="HANDED_OVER")add("waiting",{key:"triage:"+c.id,patientId:c.patientId,caseId:c.id,screen:"M03-S03",urgent:c.emergency||c.safetyHold||c.escalated,at:c.arrivedAt,detail:c.stage});
 for(const r of resultsToReview(data))add("results",{key:"result:"+r.source+":"+r.id,patientId:r.patientId,screen:r.source==="imaging"&&!r.notVerified?"M12-S01":r.critical?"M11-S08":"M11-S09",orderId:r.source==="lab"&&!r.critical?r.id:undefined,urgent:r.critical,at:r.at,detail:r.source==="imaging"?"IMAGING":"LAB"});
 for(const n of data.notes??[])add("sign",{key:"note:"+n.id,patientId:n.patientId,noteId:n.id,screen:"M05-S04",urgent:false,at:n.since,detail:n.kind});
 const reassess=new Set((data.reassessment??[]).map(o=>o.id));
 for(const o of data.reassessment??[])add("sign",{key:"order:"+o.id,patientId:o.patientId,orderId:o.id,screen:"M08-S07",urgent:o.openStop,at:o.at,detail:"REASSESS"});
 for(const o of data.medication??[])if(!reassess.has(o.id)&&(o.reviewRequired||o.openStop||o.status==="DRAFT"))add("sign",{key:"order:"+o.id,patientId:o.patientId,orderId:o.id,screen:"M08-S05",urgent:o.openStop,at:o.at,detail:o.openStop?"STOP":o.reviewRequired?"REVIEW":"DRAFT"});
 for(const p of patients)if(p.inpatient)add("round",{key:"round:"+p.encounterId,patientId:p.patientId,encounterId:p.encounterId,wardId:p.wardId??undefined,screen:"M04-S04",urgent:false,at:p.since,detail:p.stage});
 for(const r of data.referrals??[])if(r.side==="RECEIVING"&&!["CLOSED","CANCELLED","WITHDRAWN","ATTENDED","REJECTED"].includes(r.status))add("referral",{key:"referral:"+r.id,patientId:r.patientId,screen:"M16-S03",urgent:r.urgency==="EMERGENCY"||r.urgency==="URGENT",at:r.at,detail:r.urgency??r.status});
 return rows.sort((a,b)=>Number(b.urgent)-Number(a.urgent)||(Date.parse(a.at??"")||Infinity)-(Date.parse(b.at??"")||Infinity));
}
/** My patients: only the visits assigned to this clinician (V492 index). Placements as for myPatients. */
export function assignedPatients(assigned,placements={},now=new Date()){
 return myPatients((assigned??[]).filter(e=>e.responsibleIsMe||e.onMyCareTeam),placements,now);
}

/** Laboratory orders this doctor has not reviewed yet in exactly this version (clinical-core V1172, the inbox's own rule): a corrected report comes back,
 * one released with the values the doctor had read does not (unchangedReportRef). */
export function notReviewed(labResults,reviewsBody){
 const kept=arr(reviewsBody,"items");
 if(!labResults||!kept)return labResults;
 const done=new Set(kept.filter(v=>v&&v.source==="LAB")
  .flatMap(v=>[typeof v.versionRef==="string"?v.versionRef:"",...(typeof v.unchangedReportRef==="string"?[v.unchangedReportRef]:[])].map(version=>(v.sourceId+version).toLowerCase())));
 return labResults.filter(r=>!done.has(r.sourceId+(r.versionRef??"")));
}
/** The open imaging alerts the list of verified reports does not carry yet. An alert on a new version that waits for verification stays beside the earlier
 * verified report: the two do not say the same. */
export function openImagingAlerts(alerts,reports){
 return (alerts??[]).filter(a=>!(reports??[]).some(r=>r.sourceId===a.sourceId&&(!a.notVerified||r.versionRef===a.versionRef)));
}
/** Said beside an imaging finding: its report was sent back or replaced, or nobody verified it yet. Null when there is nothing to say. */
export const reportNote=(r,lang)=>r?.finding?FINDING_WORDS[lang][r.finding]:r?.notVerified?DOCTOR_TEXT[lang].reportNotVerified:null;
/** Results to review, critical first, then oldest first (the longest-waiting result is reviewed first). */
export function resultsToReview({labCritical,labResults,imagingResults,imagingCritical}){
 const rows=[...(labCritical??[]).map(r=>({...r,source:"lab"})),...openImagingAlerts(imagingCritical,imagingResults).map(r=>({...r,source:"imaging"})),...(imagingResults??[]).map(r=>({...r,source:"imaging"})),...(labResults??[]).filter(r=>!r.readByColleague).map(r=>({...r,source:"lab"}))];
 return rows.sort((a,b)=>Number(b.critical)-Number(a.critical)||(Date.parse(a.at??"")||0)-(Date.parse(b.at??"")||0));
}

/**
 * A critical value the laboratory told by telephone is acknowledged, so its alert has left the open ones, but the doctor has not read the result yet:
 * its row keeps the critical mark and its place among the critical ones. `told`: the acknowledged alerts, newest first; one whose value was corrected
 * or withdrawn since marks nothing. The row's own `critical` stays false: the read-back was given and is not asked for a second time.
 */
export function markCritical(rows,told){
 const orders=new Set((told??[]).filter(a=>a.orderId&&!a.replaced).map(a=>a.orderId));
 const marked=rows.map(r=>({...r,marked:r.critical||(r.item?.source==="LAB"&&orders.has(r.item.sourceId))}));
 return [...marked.filter(r=>r.marked),...marked.filter(r=>!r.marked)];
}

/** Urgent exceptions for the strip: only from successful reads. */
export function urgentItems(data){
 const out=[];
 const add=(id,count,target)=>{if(count>0)out.push({id,count,target});};
 add("labCritical",(data.labCritical??[]).filter(r=>r.status==="OPEN"||r.status==="").length,"M11-S08");
 add("imagingCritical",(data.imagingResults??[]).filter(r=>r.critical).length+openImagingAlerts(data.imagingCritical,data.imagingResults).length,"M12-S01");
 add("obsCritical",(data.alerts??[]).filter(r=>r.kind==="CRITICAL"&&!r.acknowledged).length,"M06-S02");
 add("triageEscalated",(data.triage??[]).filter(r=>r.stage!=="CLOSED"&&(r.escalated||r.safetyHold||r.emergency)).length,"M03-S01");
 add("referralsUrgent",(data.referrals??[]).filter(r=>r.urgency==="EMERGENCY"&&!["CLOSED","CANCELLED","WITHDRAWN","ATTENDED","REJECTED"].includes(r.status)).length,"M16-S01");
 add("medicationStop",(data.medication??[]).filter(r=>r.openStop).length,"M08-S01");
 return out;
}

/** Critical results not yet reviewed (open critical lab values and critical imaging findings), oldest first: the one critical alert of the home. */
export function criticalResults(data){
 return resultsToReview({labCritical:(data.labCritical??[]).filter(r=>r.status==="OPEN"||r.status===""),imagingResults:(data.imagingResults??[]).filter(r=>r.critical),imagingCritical:openImagingAlerts(data.imagingCritical,data.imagingResults)})
  .sort((a,b)=>(Date.parse(a.at??"")||0)-(Date.parse(b.at??"")||0));
}
/** The home names at most this many critical results in "Needs attention", and this many lines in "Results ready". */
export const HOME_LINES=2;
/** The lines of the drawn "Results ready" card: the results that are not already the critical alert, else the critical ones. */
export function readyOnHome(data){
 const results=resultsToReview(data),plain=results.filter(r=>!r.critical);
 return (plain.length?plain:results).slice(0,HOME_LINES);
}
/** The patients the home itself names (the queue panel names its own rows): no other patient record is read for this page. */
export function homePatients(data){return [criticalResults(data).slice(0,HOME_LINES),readyOnHome(data)];}
// ---- work sent back to the doctor: imaging returned or declined, laboratory orders returned, blood requests refused, pharmacist questions.
// Each parser gives null when the body is not the documented contract, so a broken read is said and never looks like "nothing sent back".
const longText=v=>typeof v==="string"&&v.trim()?v.trim().slice(0,1000):null;
const same=(a,b)=>typeof a==="string"&&typeof b==="string"&&a.toLowerCase()===b.toLowerCase();
/** The state a doctor needs to see on an imaging request: a declined safety review and a returned order come before the general lifecycle state. */
export function imagingState(r){
 if(r.lifecycleState==="REQUESTED"&&r.screeningState==="REVIEW_DECLINED")return "DECLINED";
 if(r.lifecycleState==="REQUESTED"&&r.vettingState==="RETURNED")return "RETURNED";
 return str(r.lifecycleState)??"";
}
/** GET worklists/requests: every request returned or declined and not cancelled; `owner` is the clinician who asked. */
export function parseReturnedImaging(body){
 const items=arr(body,"items")?.map(camelKeys);if(!items)return null;
 return items.filter(r=>r&&isId(r.requestId)&&isId(r.patientId)&&!r.cancelledAt&&["RETURNED","DECLINED"].includes(imagingState(r))).map(r=>({key:"img:"+r.requestId,kind:"img",state:imagingState(r),id:r.requestId.toLowerCase(),
  patientId:r.patientId.toLowerCase(),encounterId:isId(r.encounterId)?r.encounterId.toLowerCase():null,owner:str(r.requesterId),what:str(r.procedureDisplay)??str(r.modalityCode),
  // The reason of a declined safety review is only on the request's own detail read; the panel reads it there.
  reason:imagingState(r)==="RETURNED"?str(r.vettingReturnReasonCode):null,note:null,at:time(r.updatedAt)??time(r.createdAt),version:Number.isInteger(r.version)?r.version:null}));
}
/** GET orders/status/CANCELLED: only the orders the laboratory returned (they carry returnedAt); an ordinary cancellation is not shown as returned. */
export function parseReturnedLab(body){
 const items=arr(body,"orders");if(!items)return null;
 return items.filter(r=>r&&isId(r.orderId)&&isId(r.patientId)&&isTime(r.returnedAt)).map(r=>({key:"lab:"+r.orderId,kind:"lab",state:"RETURNED",id:r.orderId.toLowerCase(),patientId:r.patientId.toLowerCase(),
  encounterId:isId(r.encounterId)?r.encounterId.toLowerCase():null,owner:str(r.orderingClinicianId),what:null,codes:Array.isArray(r.testCodes)?r.testCodes.filter(x=>typeof x==="string"):[],
  reason:str(r.returnReasonCode),note:longText(r.returnNote),at:r.returnedAt,version:null}));
}
/** GET orders: what was ordered and when, to know that a returned test has been ordered again. */
export function parseLabOrdered(body){
 const items=arr(body,"orders");if(!items)return null;
 return items.filter(r=>r&&isId(r.patientId)&&isTime(r.requestedAt)&&r.status!=="CANCELLED").map(r=>({patientId:r.patientId.toLowerCase(),at:r.requestedAt,codes:Array.isArray(r.testCodes)?r.testCodes.filter(x=>typeof x==="string"):[]}));
}
/** GET blood-bank requests: each request with its owner, state and the reason of a refusal. */
export function parseBloodAsked(body){
 if(!Array.isArray(body))return null;
 return body.filter(r=>r&&isId(r.requestId)&&isId(r.patientRef)&&typeof r.status==="string").map(r=>({key:"blood:"+r.requestId,kind:"blood",state:r.status,id:r.requestId.toLowerCase(),patientId:r.patientRef.toLowerCase(),
  encounterId:null,owner:str(r.requestedBy),what:str(r.product),units:Number.isInteger(r.units)?r.units:null,reason:longText(r.refusalReason),note:null,at:time(r.decidedAt)??time(r.createdAt),createdAt:time(r.createdAt),version:null}));
}
/** GET questions/open (pharmacy): only which order has an open question; no patient and no text. */
export function parseOpenQuestions(body){
 if(!Array.isArray(body))return null;
 return body.filter(r=>r&&isId(r.questionId)&&isId(r.orderRef)).map(r=>({id:r.questionId.toLowerCase(),order:r.orderRef.toLowerCase()}));
}
/** GET orders/{order}/questions (pharmacy): the open questions of one prescription. */
export function parseOrderQuestions(body){
 if(!Array.isArray(body))return null;
 return body.filter(r=>r&&isId(r.questionId)&&isId(r.orderRef)&&isId(r.patientRef)&&r.status==="OPEN").map(r=>({key:"rx:"+r.questionId,kind:"rx",state:"QUESTION",id:r.questionId.toLowerCase(),order:r.orderRef.toLowerCase(),
  patientId:r.patientRef.toLowerCase(),encounterId:null,owner:null,what:null,reason:str(r.reasonCode),note:longText(r.message),at:time(r.askedAt),version:null}));
}
/**
 * What was sent back to this doctor, newest first. Imaging, laboratory and blood rows are the doctor's own (the person who asked); a pharmacist's
 * question reaches every doctor who has the prescription in their own list. A returned laboratory order or a refused blood request leaves the
 * list once the same test or product was asked again for the patient; nothing is hidden for any other reason.
 */
export function returnedWork({imaging,lab,ordered,blood,questions}={},me){
 const mine=r=>same(r.owner,me),later=(a,b)=>Date.parse(a??"")>Date.parse(b??"");
 const bloodMine=(blood??[]).filter(mine);
 return [
  ...(questions??[]),
  ...(imaging??[]).filter(mine),
  ...(lab??[]).filter(mine).filter(r=>!(ordered??[]).some(o=>o.patientId===r.patientId&&later(o.at,r.at)&&o.codes.some(c=>r.codes.includes(c)))),
  ...bloodMine.filter(r=>r.state==="REFUSED"&&!bloodMine.some(o=>o.patientId===r.patientId&&o.what===r.what&&later(o.createdAt,r.at))),
 ].sort((a,b)=>(Date.parse(b.at??"")||0)-(Date.parse(a.at??"")||0));
}

/** Needs attention: the urgent exceptions other than critical results (those are the critical alert above, not repeated). */
export function attentionItems(data){return urgentItems(data).filter(u=>u.id!=="labCritical"&&u.id!=="imagingCritical");}

const sameRef=(a,b)=>typeof a==="string"&&typeof b==="string"&&a.length>0&&a.toLowerCase()===b.toLowerCase();
/** Queue counts for the tiles: waiting (waiting or called in) and in consultation. */
export function queueCounts(rows){
 const list=rows??[];
 return {waiting:list.filter(r=>r.state==="WAITING"||r.state==="CALLED").length,inConsultation:list.filter(r=>r.state==="IN_CONSULTATION").length};
}
/**
 * My work, tabs "Awaiting investigations" and "Completed" (GET consultation-queue/my-stages, contract medicuria-m03-doctor-home-v1): the doctor's own
 * patients with the orders waited for, and the consultations the doctor finished today. Null when the body is not the documented one.
 */
export function parseStages(body){
 const waiting=arr(body,"investigations"),done=arr(body,"completed");if(!waiting||!done)return null;
 return {
  investigations:waiting.filter(r=>r&&isId(r.patientId)&&Array.isArray(r.orders)).map(r=>({patientId:r.patientId.toLowerCase(),encounterId:isId(r.encounterId)?r.encounterId.toLowerCase():null,
   orders:r.orders.filter(o=>o&&isId(o.orderId)).map(o=>({id:o.orderId.toLowerCase(),name:longText(o.name),at:time(o.orderedAt)}))})).filter(r=>r.orders.length>0),
  completed:done.filter(r=>r&&isId(r.entryId)&&isId(r.patientId)).map(r=>({entryId:r.entryId.toLowerCase(),patientId:r.patientId.toLowerCase(),encounterId:isId(r.encounterId)?r.encounterId.toLowerCase():null,endedAt:time(r.endedAt)})),
  hidden:Number.isInteger(body.hidden)?body.hidden:0,unanswered:consentUnanswered(body),partial:body.truncated===true||(Array.isArray(body.unavailable)&&body.unavailable.includes("imaging"))};
}
/** One page of the laboratory's expected results (GET expected-results): the tests this doctor ordered or answers for that have no report yet. */
export function parseExpected(body){
 const items=arr(body,"items");if(!items)return null;
 return items.filter(r=>r&&isId(r.itemId)).map(r=>({itemId:r.itemId,orderId:isId(r.orderId)?r.orderId.toLowerCase():"",patientId:isId(r.patientId)?r.patientId.toLowerCase():"",encounterId:isId(r.encounterId)?r.encounterId.toLowerCase():null,name:str(r.testCode)}));
}
/**
 * The patients waiting for a result, one line each: those of the doctor's consultations (tests and scans) and those the laboratory still expects a
 * result for (ward patients, older orders, tests taken over from a colleague). An order found in both is counted and named once.
 */
export function awaitingPatients(stages,expected){
 const rows=new Map();
 const row=(patientId,encounterId)=>{let r=rows.get(patientId);if(!r)rows.set(patientId,r={patientId,encounterId,orders:new Set(),names:[],since:null});if(!r.encounterId)r.encounterId=encounterId;return r;};
 for(const p of stages??[]){
  const r=row(p.patientId,p.encounterId);
  for(const o of p.orders){r.orders.add(o.id);if(o.name&&!r.names.includes(o.name))r.names.push(o.name);if(o.at&&(!r.since||Date.parse(o.at)<Date.parse(r.since)))r.since=o.at;}
 }
 const known=new Set([...rows.values()].flatMap(r=>[...r.orders]));
 for(const e of expected??[]){
  if(!e.patientId||known.has(e.orderId))continue;
  const r=row(e.patientId,e.encounterId);
  if(e.name&&!r.names.includes(e.name))r.names.push(e.name);
 }
 return [...rows.values()].map(({patientId,encounterId,names,since})=>({patientId,encounterId,names,since}));
}
/** Acuity as drawn on the queue: urgent (red, the warning sign) for emergencies and the urgent levels, routine (blue) for the others,
 * "not set" when triage gave no priority. The same reading as the queue's acuity pill, so the chart and the list agree. */
export const URGENT_LEVELS=Object.freeze(["P1","P2","RED","ORANGE","IMMEDIATE","VERY_URGENT","URGENT","EMERGENCY"]);
const LOW_WORDS=/\b(less|non|not|semi)[\s_-]*(urgent|emergency)/i;
export function queueAcuity(e){
 if(!e)return "unset";
 const code=String(e.priorityCode??"").toUpperCase(),name=e.priorityLabelEn??"";
 if(e.emergency||URGENT_LEVELS.includes(code))return "urgent";
 // A numbered level says by its number how high it is: the third of five is called "Urgent" and is not one of the two highest. "Less urgent" and "Non-urgent" never are.
 if(!/^P[3-9]$/.test(code)&&!LOW_WORDS.test(name)&&/urgent|immediate|emergency|urgence|immédiat/i.test(name))return "urgent";
 return e.priorityCode||e.priorityLabelEn||e.priorityLabelFr?"routine":"unset";
}
/** "Acuity of those waiting": the waiting and called tickets of the queue read, by acuity. */
export function acuityCounts(entries){
 const out={urgent:0,routine:0,unset:0};
 for(const e of entries??[])if(e&&(e.state==="WAITING"||e.state==="CALLED"))out[queueAcuity(e)]++;
 return out;
}
/** A ticket of the evening is not old at midnight: the day must have changed and this many hours passed (hospital setting oldTicketHours; this is its default). */
const OLD_AFTER_HOURS=6;
/**
 * A waiting ticket of an earlier hospital day: the person has most probably gone home. It stays in the list, marked, and its own Attend still works.
 * A patient called today is here, so the call counts. Without the hospital's time zone (`dayOf` answers null) nothing is judged.
 * @param {{state:string,queuedAt?:string|null,calledAt?:string|null}} row @param {number} now @param {(at:string|number)=>string|null} dayOf @param {number} [hours]
 */
export function ticketOfEarlierDay(row,now,dayOf,hours=OLD_AFTER_HOURS){
 if(row.state!=="WAITING"&&row.state!=="CALLED")return false;
 const at=row.state==="CALLED"&&row.calledAt?row.calledAt:row.queuedAt,ms=Date.parse(at??"");
 if(!Number.isFinite(ms)||now-ms<hours*3_600_000)return false;
 const day=dayOf(at),today=dayOf(now);
 return !!day&&!!today&&day<today;
}
/**
 * The next patient to attend: the first waiting or called ticket in the server's order (emergency, acuity, longest wait). `old` tells the tickets of an
 * earlier day, which are passed over; an emergency never is.
 */
export function nextToAttend(rows,old=()=>false){return (rows??[]).find(r=>(r.state==="WAITING"||r.state==="CALLED")&&(r.emergency===true||!old(r)))??null;}
/** The consultation this clinician may resume: in consultation and started by them (or with no recorded starter, as the queue does). */
export function consultationToResume(rows,me){
 return (rows??[]).filter(r=>r.state==="IN_CONSULTATION"&&(!r.startedBy||!me||sameRef(r.startedBy,me)))
  .sort((a,b)=>(Date.parse(b.startedAt??"")||0)-(Date.parse(a.startedAt??"")||0))[0]??null;
}

/** Order panels for the persona: the work area's own panel first (theatre for surgeons, triage for ED). */
export function panelOrder(workArea){
 const base=["patients","needs","clinic","results","notes","orders","referrals","theatre","triage"];
 const lead=workArea==="M14"?"theatre":workArea==="M03"?"triage":workArea==="M16"?"referrals":workArea==="M08"?"orders":null;
 return lead?[lead,...base.filter(p=>p!==lead)]:base;
}

/** Quick actions: canonical screens, each shown only when its module is navigable for this session. */
export const QUICK_ACTIONS=Object.freeze([
 {id:"note",screen:"M05-S02",module:"M05"},
 {id:"order",screen:"M08-S03",module:"M08",fallback:{screen:"M11-S02",module:"M11"}},
 {id:"find",screen:"M01-S01",module:"M01"},
 {id:"handover",screen:"M03-S05",module:"M03",fallback:{screen:"M16-S04",module:"M16"}},
 {id:"allergy",screen:"M07-S02",module:"M07"},
]);
/** Quick actions that lead the row on one work area's home (v2.4 role quick actions); same gate as the shared ones. */
export const AREA_QUICK_ACTIONS=Object.freeze({
 M03:[{id:"intake",screen:"M03-S02",module:"M03"},{id:"assess",screen:"M03-S01",module:"M03"},{id:"reassess",screen:"M03-S04",module:"M03"}],
 M14:[{id:"surgicalCase",screen:"M14-S01",module:"M14"},{id:"readiness",screen:"M14-S03",module:"M14"},{id:"operation",screen:"M14-S05",module:"M14"}],
 M16:[{id:"referral",screen:"M16-S01",module:"M16"},{id:"prepareReferral",screen:"M16-S02",module:"M16"},{id:"handoverReview",screen:"M16-S04",module:"M16"}],
 M17:[{id:"result",screen:"M11-S09",module:"M11"}],
});
/** One compact row: never more than this many quick actions. */
export const QUICK_ACTION_LIMIT=5;
export function quickActions(statuses,workArea){
 const pick=a=>navigable(statuses?.[a.module])?[{id:a.id,screen:a.screen}]:a.fallback&&navigable(statuses?.[a.fallback.module])?[{id:a.id,screen:a.fallback.screen}]:[];
 const lead=(typeof workArea==="string"&&Object.hasOwn(AREA_QUICK_ACTIONS,workArea)?AREA_QUICK_ACTIONS[workArea]:[]).flatMap(pick);
 const seen=new Set(lead.map(a=>a.screen));
 // The work area's own actions come first; a shared action that opens the same screen is not repeated.
 return [...lead,...QUICK_ACTIONS.flatMap(pick).filter(a=>!seen.has(a.screen))].slice(0,QUICK_ACTION_LIMIT);
}

/** Run async jobs with a fixed concurrency; results keep input order. */
export async function pool(items,limit,job){
 const out=new Array(items.length);let next=0;
 const worker=async()=>{while(next<items.length){const i=next++;out[i]=await job(items[i],i);}};
 await Promise.all(Array.from({length:Math.min(limit,items.length)},worker));
 return out;
}

/** Patients to resolve names for, most important first, de-duplicated and capped. */
export function patientsToName(groups,cap=LIMITS.names){
 const seen=new Set();
 for(const rows of groups)for(const r of rows??[])if(r?.patientId&&!seen.has(r.patientId)){seen.add(r.patientId);if(seen.size>=cap)return [...seen];}
 return [...seen];
}
/**
 * What a line may say about whose result it is. The name; or that it is being read, could not be read or was never recorded. The short record number is
 * shown beside it in every case, never in place of the name. `connected`: this session may read the patient register.
 */
export function nameState(detail,connected){
 if(detail&&typeof detail==="object")return detail.name?{state:"named",name:detail.name}:{state:"unrecorded",name:null};
 return {state:detail===undefined&&connected?"reading":"unread",name:null};
}
export const shortRef=id=>shownPatientNumber(id);

// Workflow codes shown as short words. Unknown codes are shown humanised, never dropped.
const CODES={
 // What was read of a record ("Who opened this record").
 "patient:read":["Identity and contacts","Identité et contacts"],"chart:read":["Visit record","Dossier de la visite"],"chart_history:read":["History of the visit record","Historique du dossier de la visite"],
 "note:read":["Clinical notes","Notes cliniques"],
 // The hospital director read signed notes; the activity log keeps it as NOTE_DIRECTOR_READ.
 "note:director_read":["Clinical notes, by the hospital director","Notes cliniques, par la direction de l’hôpital"],"note_director:read":["Clinical notes, by the hospital director","Notes cliniques, par la direction de l’hôpital"],"observation:read":["Vital signs and measurements","Constantes et mesures"],"diagnosis:read":["Diagnoses","Diagnostics"],
 "lab_result:read":["Laboratory results","Résultats de laboratoire"],"imaging_report:read":["Imaging reports","Comptes rendus d’imagerie"],
 "medication:read":["Medicines","Médicaments"],"allergy:read":["Allergies","Allergies"],"nursing:read":["Nursing work","Soins infirmiers"],
 "document:read":["Stored file","Fichier conservé"],"bill:read":["Bill","Facture"],
 ACTIVE:["Active","Actif"],DISCHARGE_PLANNED:["Discharge planned","Sortie prévue"],
 REQUESTED:["Requested","Demandé"],CONFIRMED:["Confirmed","Confirmé"],ARRIVED:["Arrived","Arrivé"],FULFILLED:["Seen","Vu"],CANCELLED:["Cancelled","Annulé"],NO_SHOW:["Did not attend","Absent"],
 DRAFT:["Draft","Brouillon"],AUTHORIZED:["Authorised","Autorisé"],HELD:["Held","Suspendu"],SENT:["Sent","Envoyé"],ACCEPTED:["Accepted","Accepté"],REJECTED:["Rejected","Refusé"],TRANSFERRED:["Transferred","Transféré"],ATTENDED:["Attended","Pris en charge"],
 PROPOSED:["Proposed","Proposé"],BOOKED:["Booked","Programmé"],PRE_OP_VERIFIED:["Pre-op verified","Préop. vérifié"],IN_PROCEDURE:["In theatre","Au bloc"],RECOVERY:["Recovery","Salle de réveil"],COMPLETED:["Completed","Terminé"],
 WAITING:["Waiting","En attente"],CALLED:["Called","Appelé"],ASSESSING:["Assessing","Évaluation"],ASSESSED:["Assessed","Évalué"],PRIORITIZED:["Prioritised","Priorisé"],ASSIGNED:["Assigned","Attribué"],HANDED_OVER:["Handed over","Transmis"],
 // Words of the privacy pages: decisions, purposes, recipients and record classes.
 APPROVED:["Approved","Approuvé"],DENIED:["Denied","Refusé"],PENDING:["Pending","En attente"],RETIRED:["Retired","Retiré"],RELEASED:["Released","Levé"],OPEN:["Open","Ouvert"],CLOSED:["Closed","Clos"],
 CARE:["Care","Soins"],CARE_TEAM:["Care team","Équipe de soins"],READ:["Read","Lecture"],TEACHING:["Teaching","Enseignement"],RESEARCH:["Research","Recherche"],HOSPITAL:["Hospital","Hôpital"],
 CLINICAL_SUMMARY:["Clinical summary","Résumé clinique"],CONTACT_DETAILS:["Contact details","Coordonnées"],CLINICAL_RECORD:["Clinical record","Dossier clinique"],LABORATORY_RESULT:["Laboratory result","Résultat de laboratoire"],
 IMAGING:["Imaging","Imagerie"],PRESCRIPTION:["Prescription","Ordonnance"],BLOOD_TRANSFUSION:["Blood transfusion","Transfusion sanguine"],BILLING:["Billing","Facturation"],STAFF_FILE:["Staff file","Dossier du personnel"],
 ACCESS_LOG:["Access log","Journal des accès"],KEEP_THIS_RECORD:["Keep this record","Conserver ce dossier"],
 ROUTINE:["Routine","Normal"],URGENT:["Urgent","Urgent"],EMERGENCY:["Emergency","Urgence"],ELECTIVE:["Elective","Programmée"],
};
export function codeLabel(code,lang="en"){
 if(typeof code!=="string"||!code)return "—";
 // The activity log keeps "patient:read" as PATIENT_READ.
 const known=CODES[code]??CODES[code.toLowerCase().replace(/_read$/,":read")];if(known)return known[lang==="fr"?1:0];
 const words=code.toLowerCase().replace(/_/g," ");return words.charAt(0).toUpperCase()+words.slice(1);
}

export const DOCTOR_TEXT=Object.freeze({
 en:{
  welcome:"Welcome back,",dayLabel:"Another date",today:"Today",refresh:"Refresh",pageActions:"Page actions",
  attendNext:"Consult next patient",findPatient:"Find patient",resume:"Resume consultation",nextIs:"Next: {name}",queueNumber:"patient No. {n}",thisPatient:"the next patient",
  noneWaiting:"No patient is waiting in your queue.",noneInProgress:"You have no consultation in progress.",queueLoading:"Reading your queue…",queueFailed:"Your queue could not be read. Try again.",
  attending:"Starting the consultation…",attendStale:"The queue changed before the consultation started, so nothing was recorded. It has been read again: try again.",
  attendRefused:"The consultation was not started: your role or consultation point does not allow it, or the patient is no longer waiting. Nothing was recorded.",
  attendNoReply:"No answer arrived, so it is not known whether the consultation started. Press again: it is never recorded twice.",handoffFailed:"The chart could not be opened for this session. Refresh and try again.",
  criticalOne:"1 critical result awaiting review",criticalMany:"{n} critical results awaiting review",criticalDetail:"{name} – {what} requires your review.",criticalLabWhat:"Laboratory result (critical)",criticalImagingWhat:"Imaging finding (critical)",reportNotVerified:"Report not verified yet",reviewResult:"Review result",
  counts:"Today's figures",countWaiting:"Waiting",countConsulting:"In consultation",countInvestigations:"Awaiting investigations",countResults:"Results to review",openCount:"Open the list",
  notYet:"Not available yet",investigationsNotYet:"Not available yet: no list of investigations awaiting results is connected.",
  attention:"Needs attention",attentionNone:"Nothing else needs your attention in the lists that could be read.",resultsReady:"Results ready",
  followUps:"Follow-ups (today)",followUpsTitle:"Follow-ups",followUpsWhen:"(Today)",verifiedWhat:"{what} (verified)",labResult:"Laboratory result",waitingFor:"Waiting {t}",attentionCount:"{n} to review",followUpsNotYet:"Not available yet: no follow-up list is connected.",
  lists:"Patient lists",updated:"Updated {t}",
  urgent:"Needs attention now",act:"Act now",urgentNone:"No urgent exceptions in the lists that could be read.",
  labCritical:"Critical lab results to acknowledge",imagingCritical:"Critical imaging findings",obsCritical:"Critical observation alerts",triageEscalated:"Triage escalations and safety holds",referralsUrgent:"Emergency referrals open",medicationStop:"Medication orders with an open stop",
  qa_note:"New note",qa_order:"New order",qa_find:"Find patient",qa_handover:"Handover",qa_allergy:"Record allergy",qa_intake:"Emergency intake",qa_assess:"Start assessment",qa_reassess:"Reassess",qa_surgicalCase:"Open surgical case",qa_readiness:"Review readiness",qa_operation:"Record operation",qa_referral:"Open pending referral",qa_prepareReferral:"Prepare referral",qa_handoverReview:"Review handover",qa_result:"Review result",
  patients:"My patients",patientsHint:"The open stays of your patients. Inpatients first, longest stay first.",
  assignedHint:"Visits where you are the responsible clinician or on the care team. Inpatients first, longest stay first.",
  scope:"Show",scopeMine:"Assigned to me",scopeAll:"Everyone in my care",assignedNote:"A visit assigned before this list existed appears after its next change.",responsible:"Responsible",careTeam:"Care team",
  needs:"Patients to attend",needsHint:"What each patient needs from you, urgent first, then the longest waiting.",need:"Need",needFilter:"Filter by need",allNeeds:"All needs",
  need_waiting:"Waiting to be seen",need_results:"Results to review",need_sign:"To sign or review",need_round:"Ward round",need_referral:"Referral received",
  needsNotYet:"Follow-ups due are not listed here yet: no follow-up list is connected.",
  clinic:"Today's clinic",clinicHint:"Appointments in your facility with a slot today, earliest first.",
  results:"Results to review",resultsHint:"Critical first, then the longest waiting.",
  notes:"Notes to sign",notesHint:"Notes waiting for your signature or co-signature.",
  orders:"Orders and prescriptions",ordersHint:"Draft, authorised and held orders in your scope, and orders to reassess after a safety change.",
  referrals:"Referrals",referralsHint:"Open referrals of your facility, newest first.",
  theatre:"Theatre list today",theatreHint:"Cases scheduled to start today.",
  triage:"Triage queue",triageHint:"Patients waiting in the emergency department, escalations first.",
  patient:"Patient",location:"Location",stay:"Stay",flags:"Flags",time:"Time",status:"Status",result:"Result",waiting:"Waiting",kind:"Task",order:"Order",side:"Responsibility",urgency:"Urgency",procedure:"Procedure",room:"Room",arrived:"Arrived",stage:"Stage",clinicResource:"Clinic",
  ref:"Ref.",provisional:"Provisional identity",nameUnavailable:"Name not available",nameReading:"Reading the name…",nameUnread:"Name could not be read",nameUnrecorded:"Name not recorded",outpatient:"No bed",bed:"Bed",h:"{n} h",d:"{n} d",
  allergy:"Allergy",allergyHigh:"High-risk allergy",nka:"No known allergies",allergyOpen:"Open allergies and record one",notAssessed:"Allergies not assessed",allergyUnknown:"Allergies unavailable",alert:"Observation alert",critical:"Critical",
  lab:"Laboratory",imaging:"Imaging",criticalLab:"Critical value",verified:"Verified",escalated:"Escalated",
  SIGN:"Sign",COSIGN:"Co-sign",review:"Review required",stop:"Open stop",reassess:"Reassess",
  REFERRING:"Referring team",RECEIVING:"Receiving team",ready:"Ready",notReady:"Readiness not confirmed",
  emergency:"Emergency",safetyHold:"Safety hold",paused:"Paused",
  open:"Open",openList:"Open full list",more:"{n} more in the full list",
  loading:"Loading…",empty:"Nothing waiting.",denied:"Your role cannot view this list.",login:"Sign in again to see this list.",unavailable:"Unavailable. This list could not be read, so this does not mean there is nothing waiting.",
  notConnected:"Not connected",mrn:"Record numbers are not shown: no medical record number scheme is configured. The reference is the first part of the patient identifier.",
  viewAll:"View all",viewAllNotYet:"Not available yet: no follow-up list is connected.",reviewRequired:"Review required",
  chartHours:"Patients by hour today",chartAcuity:"Acuity of those waiting",chartOrders:"Today's orders",activity:"Latest activity",
  hoursNotYet:"Not available yet: no count of today's patients by hour is connected.",ordersNotYet:"Not available yet: no count of today's orders by kind is connected.",
  activityNotYet:"Not available yet: no activity history is connected.",colWhat:"What happened",colAction:"Action",
  acuityUrgent:"Urgent",acuityRoutine:"Routine",acuityUnset:"Priority not set",acuityWaiting:"waiting",acuityNone:"Nobody is waiting.",acuityLabel:"Acuity of those waiting: {list}",
  
 },
 fr:{
  welcome:"Bon retour,",dayLabel:"Autre date",today:"Aujourd’hui",refresh:"Actualiser",pageActions:"Actions de la page",
  attendNext:"Consulter le patient suivant",findPatient:"Chercher un patient",resume:"Reprendre la consultation",nextIs:"Suivant : {name}",queueNumber:"le patient n° {n}",thisPatient:"le patient suivant",
  noneWaiting:"Aucun patient n’attend dans votre file.",noneInProgress:"Vous n’avez aucune consultation en cours.",queueLoading:"Lecture de votre file…",queueFailed:"Votre file n’a pas pu être lue. Réessayez.",
  attending:"Démarrage de la consultation…",attendStale:"La file a changé avant le début de la consultation : rien n’a été enregistré. Elle a été relue : réessayez.",
  attendRefused:"La consultation n’a pas commencé : votre rôle ou votre point de consultation ne le permet pas, ou le patient n’attend plus. Rien n’a été enregistré.",
  attendNoReply:"La réponse n’est pas arrivée : on ne sait pas si la consultation a commencé. Appuyez de nouveau : elle n’est jamais enregistrée deux fois.",handoffFailed:"Le dossier n’a pas pu être ouvert pour cette session. Actualisez et réessayez.",
  criticalOne:"1 résultat critique à lire",criticalMany:"{n} résultats critiques à lire",criticalDetail:"{name} – {what} à lire.",criticalLabWhat:"Résultat de laboratoire (critique)",criticalImagingWhat:"Résultat d’imagerie (critique)",reportNotVerified:"Compte rendu pas encore validé",reviewResult:"Lire le résultat",
  counts:"Chiffres du jour",countWaiting:"En attente",countConsulting:"En consultation",countInvestigations:"Examens en cours",countResults:"Résultats à lire",openCount:"Ouvrir la liste",
  notYet:"Pas encore disponible",investigationsNotYet:"Pas encore disponible : aucune liste d’examens en attente de résultats n’est connectée.",
  attention:"À traiter",attentionNone:"Rien d’autre ne requiert votre attention dans les listes qui ont pu être lues.",resultsReady:"Résultats prêts",
  followUps:"Suivis (aujourd’hui)",followUpsTitle:"Suivis",followUpsWhen:"(aujourd’hui)",verifiedWhat:"{what} (validé)",labResult:"Résultat de laboratoire",waitingFor:"En attente depuis {t}",attentionCount:"{n} à traiter",followUpsNotYet:"Pas encore disponible : aucune liste de suivi n’est connectée.",
  lists:"Listes de patients",updated:"Mis à jour à {t}",
  urgent:"À traiter maintenant",act:"À traiter",urgentNone:"Aucune urgence dans les listes qui ont pu être lues.",
  labCritical:"Résultats de laboratoire critiques à acquitter",imagingCritical:"Résultats d’imagerie critiques",obsCritical:"Alertes critiques de constantes",triageEscalated:"Escalades et blocages de sécurité au triage",referralsUrgent:"Orientations urgentes ouvertes",medicationStop:"Prescriptions avec un arrêt en cours",
  qa_note:"Nouvelle note",qa_order:"Nouvelle prescription",qa_find:"Chercher un patient",qa_handover:"Relève",qa_allergy:"Enregistrer une allergie",qa_intake:"Admission en urgence",qa_assess:"Commencer l’évaluation",qa_reassess:"Réévaluer",qa_surgicalCase:"Ouvrir le cas chirurgical",qa_readiness:"Examiner la préparation",qa_operation:"Enregistrer l’intervention",qa_referral:"Ouvrir une orientation en attente",qa_prepareReferral:"Préparer l’orientation",qa_handoverReview:"Examiner la transmission",qa_result:"Lire le résultat",
  patients:"Mes patients",patientsHint:"Les séjours en cours de vos patients. Patients hospitalisés d’abord, durée de séjour la plus longue d’abord.",
  assignedHint:"Séjours dont vous êtes le médecin responsable ou membre de l’équipe de soins. Patients hospitalisés d’abord, durée de séjour la plus longue d’abord.",
  scope:"Afficher",scopeMine:"Qui me sont attribués",scopeAll:"Tous mes patients",assignedNote:"Un séjour attribué avant cette liste y apparaît après sa prochaine modification.",responsible:"Responsable",careTeam:"Équipe de soins",
  needs:"Patients à prendre en charge",needsHint:"Ce dont chaque patient a besoin de votre part, urgences d’abord, puis l’attente la plus longue.",need:"Besoin",needFilter:"Filtrer par besoin",allNeeds:"Tous les besoins",
  need_waiting:"En attente d’être vu",need_results:"Résultats à lire",need_sign:"À signer ou revoir",need_round:"Tour de salle",need_referral:"Orientation reçue",
  needsNotYet:"Les suivis à échéance ne figurent pas encore ici : aucune liste de suivi n’est connectée.",
  clinic:"Consultations du jour",clinicHint:"Rendez-vous de votre établissement avec un créneau aujourd’hui, du plus tôt au plus tard.",
  results:"Résultats à lire",resultsHint:"Critiques d’abord, puis les plus anciens.",
  notes:"Notes à signer",notesHint:"Notes en attente de votre signature ou contre-signature.",
  orders:"Prescriptions et demandes",ordersHint:"Prescriptions en brouillon, autorisées ou suspendues de vos patients, et prescriptions à réévaluer après un changement de sécurité.",
  referrals:"Orientations",referralsHint:"Orientations ouvertes de votre établissement, les plus récentes d’abord.",
  theatre:"Programme opératoire du jour",theatreHint:"Interventions prévues aujourd’hui.",
  triage:"File de triage",triageHint:"Patients en attente aux urgences, escalades d’abord.",
  patient:"Patient",location:"Emplacement",stay:"Séjour",flags:"Alertes",time:"Heure",status:"Statut",result:"Résultat",waiting:"Attente",kind:"Tâche",order:"Prescription",side:"Responsabilité",urgency:"Urgence",procedure:"Intervention",room:"Salle",arrived:"Arrivée",stage:"Étape",clinicResource:"Consultation",
  ref:"Réf.",provisional:"Identité provisoire",nameUnavailable:"Nom non disponible",nameReading:"Lecture du nom…",nameUnread:"Le nom n’a pas pu être lu",nameUnrecorded:"Nom non renseigné",outpatient:"Sans lit",bed:"Lit",h:"{n} h",d:"{n} j",
  allergy:"Allergie",allergyHigh:"Allergie à haut risque",nka:"Aucune allergie connue",allergyOpen:"Ouvrir les allergies et en enregistrer une",notAssessed:"Allergies non évaluées",allergyUnknown:"Allergies indisponibles",alert:"Alerte de constantes",critical:"Critique",
  lab:"Laboratoire",imaging:"Imagerie",criticalLab:"Valeur critique",verified:"Validé",escalated:"Escaladé",
  SIGN:"Signer",COSIGN:"Contre-signer",review:"Lecture requise",stop:"Arrêt en cours",reassess:"À réévaluer",
  REFERRING:"Équipe d’origine",RECEIVING:"Équipe d’accueil",ready:"Prêt",notReady:"Préparation non confirmée",
  emergency:"Urgence",safetyHold:"Blocage de sécurité",paused:"En pause",
  open:"Ouvrir",openList:"Ouvrir la liste complète",more:"{n} de plus dans la liste complète",
  loading:"Chargement…",empty:"Rien en attente.",denied:"Votre rôle ne permet pas de consulter cette liste.",login:"Reconnectez-vous pour voir cette liste.",unavailable:"Indisponible. Cette liste n’a pas pu être lue ; cela ne signifie pas qu’il n’y a rien en attente.",
  notConnected:"Non connecté",mrn:"Les numéros de dossier ne sont pas affichés : aucun schéma de numéro de dossier n’est configuré. La référence est le début de l’identifiant du patient.",
  viewAll:"Tout voir",viewAllNotYet:"Pas encore disponible : aucune liste de suivi n’est connectée.",reviewRequired:"Lecture requise",
  chartHours:"Patients par heure",chartAcuity:"Priorité des patients en attente",chartOrders:"Demandes du jour",activity:"Activité récente",
  hoursNotYet:"Pas encore disponible : aucun décompte des patients du jour par heure n’est connecté.",ordersNotYet:"Pas encore disponible : aucun décompte des demandes du jour par type n’est connecté.",
  activityNotYet:"Pas encore disponible : aucun historique d’activité n’est connecté.",colWhat:"Ce qui s’est passé",colAction:"Action",
  acuityUrgent:"Urgent",acuityRoutine:"Normal",acuityUnset:"Priorité non définie",acuityWaiting:"en attente",acuityNone:"Personne n’attend.",acuityLabel:"Priorité des patients en attente : {list}",
  
 },
});
