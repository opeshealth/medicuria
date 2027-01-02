/**
 * M03-S01/S03/S04/S05 connected-screen BFF. Strict allowlists mirroring TriageCommandHttpHandler, TriageQueueAnnotationHttpHandler and the acuity policy read.
 * Scope (tenant, facility, actor, time) is never read from the browser. Every route fails closed (503 cell_not_integrated) until a trusted clinical cell is
 * configured; the backend stays authoritative for stage guards, maker-checker policy labels and revisions. No priority label, score or interval exists here.
 */
import {demoLoginEnabled} from "./demo-login.mjs";
import {csrfMatches} from "./clinical-csrf.mjs";
import {admission,safeFetch,validUuid,verifyPatient,reject,ok} from "./clinical-cell.mjs";

/** action -> {capability (mirrors TriageAuthenticatedCommandGateway.capability), screens allowed to send it, extra members}. */
function disconnectedDemo(env){
 return demoLoginEnabled(env)&&!env.MEDICURIA_TRUSTED_CELL_ORIGIN&&!["staging","production"].includes(env.MEDICURIA_RUNTIME_MODE);
}
export const TRIAGE_ACTIONS=Object.freeze({
 FIRST_LOOK:{cap:"triage:assess",screens:["M03-S01"],shape:"text",rationale:"emergency"},
 ARRIVAL_REASON:{cap:"triage:intake",screens:["M03-S02"],shape:"text"},
 PAYMENT_CHECK:{cap:"triage:queue",screens:["M03-S01"],shape:"none"},
 QUEUE_ENQUEUE:{cap:"triage:queue",screens:["M03-S01"],shape:"reference"},
 QUEUE_CALL:{cap:"triage:queue",screens:["M03-S01"],shape:"none"},
 QUEUE_PATIENT_UNAVAILABLE:{cap:"triage:queue",screens:["M03-S01","M03-S05"],shape:"none",rationale:true},
 // The patient left before being seen: the case, the tickets and the arrival end together. The reason is required; an emergency is refused (it needs an outcome).
 PATIENT_LEFT:{cap:"triage:queue",screens:["M03-S01"],shape:"none",rationale:true},
 ASSESSMENT_BEGIN:{cap:"triage:assess",screens:["M03-S01","M03-S03"],shape:"none"},
 OBSERVATION_RECORD:{cap:"triage:assess",screens:["M03-S03","M03-S04"],shape:"observation"},
 // One set of vital signs, saved together or not at all.
 OBSERVATION_SET:{cap:"triage:assess",screens:["M03-S03","M03-S04"],shape:"observations"},
 ASSESSMENT_NARRATIVE:{cap:"triage:assess",screens:["M03-S03"],shape:"text"},
 // The reason is required by the service (contract: rationale); without it the measurement not taken could never be recorded from the web.
 MEASUREMENT_DECLINED:{cap:"triage:assess",screens:["M03-S03","M03-S04"],shape:"text",rationale:true},
 // Sign and send (first delivery): signing may name the consultation point in `reference`; the sender must then also hold one of sendTo.
 ASSESSMENT_ATTEST:{cap:"triage:sign",screens:["M03-S03"],shape:"none",sendTo:["triage:queue","triage:handover"]},
 // Also from the repeat triage, when the first triage was signed without a priority.
 CLINICIAN_PRIORITY_SET:{cap:"triage:prioritize",screens:["M03-S03","M03-S04"],shape:"text"},
 // Owner decision 2026-12-12: the nurse escalates from the assessment (a NEWS2 in the urgent or emergency range prompts it). The reason is required.
 // Asking for help is part of the assessment: it needs triage:assess, never the right to set a priority.
 ESCALATION_RAISED:{cap:"triage:assess",screens:["M03-S03","M03-S04"],shape:"none",rationale:true},
 REASSESSMENT_REQUESTED:{cap:"triage:prioritize",screens:["M03-S04"],shape:"none",rationale:true},
 REASSESSMENT_STARTED:{cap:"triage:prioritize",screens:["M03-S04"],shape:"none"},
 REASSESSMENT_DOCUMENTED:{cap:"triage:prioritize",screens:["M03-S04"],shape:"text"},
 REASSESSMENT_SEND_TO:{cap:"triage:prioritize",screens:["M03-S04"],shape:"text"},
 CLINICIAN_PRIORITY_REVISED:{cap:"triage:prioritize",screens:["M03-S04"],shape:"text",rationale:true},
 REASSESSMENT_COMPLETED:{cap:"triage:prioritize",screens:["M03-S04"],shape:"none"},
 CLINICIAN_ASSIGNMENT:{cap:"triage:handover",screens:["M03-S05"],shape:"reference"},
 HANDOVER_DESTINATION:{cap:"triage:handover",screens:["M03-S05"],shape:"text"},
 HANDOVER_NOTE:{cap:"triage:handover",screens:["M03-S05"],shape:"text"},
 HANDOVER_REQUEST:{cap:"triage:handover",screens:["M03-S05"],shape:"none"},
 HANDOVER_ACCEPT:{cap:"triage:receive",screens:["M03-S05"],shape:"none"},
 HANDOVER_REJECT:{cap:"triage:receive",screens:["M03-S05"],shape:"none",rationale:true},
 RECEIVER_ACKNOWLEDGEMENT:{cap:"triage:receive",screens:["M03-S05"],shape:"none"},
 HANDOVER_FINALIZED:{cap:"triage:handover",screens:["M03-S05"],shape:"none"}
});
/** A routine call waits for these; an emergency never does. */
const ROUTINE_CALL_REFUSALS=["first_look_required","payment_not_cleared","payment_clearance_unavailable","payment_policy_not_configured","consultation_fee_not_configured","maker_checker_required"];
const ISO=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/;
async function readBounded(request,max){
 if(!request.body)return null;
 const len=request.headers.get("content-length");
 if(len!==null&&(!/^\d{1,6}$/.test(len)||Number(len)>max))return null;
 const reader=request.body.getReader(),chunks=[];let size=0;
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>max){await reader.cancel();return null;}chunks.push(r.value);}}
 catch{return null;}finally{reader.releaseLock();}
 const all=new Uint8Array(size);let o=0;for(const c of chunks){all.set(c,o);o+=c.length;}
 try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));}catch{return null;}
}
function originOk(request,options){
 const env=options.env??process.env;
 try{
  const u=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??new URL(request.url).origin);
  if(u.username||u.password||u.search||u.hash||u.pathname!=="/"||(u.protocol!=="https:"&&!(u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname))))return reject(503,"web_origin_not_configured");
  const o=request.headers.get("origin");
  if(!o||o!==u.origin)return reject(403,"origin_denied");
 }catch{return reject(503,"web_origin_not_configured");}
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
 return null;
}
const text=(v,max)=>typeof v==="string"&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u0008\u000b-\u001f]/.test(v);
/** One reading as clinical-core takes it, or null. */
function reading(o){
 if(!o||typeof o!=="object"||Array.isArray(o)||Object.keys(o).some(k=>!["id","code","value","unit","takenAt"].includes(k)))return null;
 if(!validUuid(o.id)||!text(o.code,64)||!text(o.value,256)||!text(o.unit,48)||typeof o.takenAt!=="string"||!ISO.test(o.takenAt)||!Number.isFinite(Date.parse(o.takenAt)))return null;
 return {id:o.id,code:o.code,value:o.value,unit:o.unit,takenAt:o.takenAt};
}
/** Returns a frozen upstream command body or null. Unknown members, scope, time and other screens' actions are refused. */
export function parseTriageCommand(v){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 if(typeof v.action!=="string"||!Object.hasOwn(TRIAGE_ACTIONS,v.action))return null;
 const spec=TRIAGE_ACTIONS[v.action];
 if(!spec.screens.includes(v.screen))return null;
 const allowed=new Set(["screen","commandId","expectedRevision","action"]);
 if(spec.shape==="text")allowed.add("text");
 if(spec.shape==="reference")allowed.add("reference");
 if(spec.shape==="observation")allowed.add("observation");
 if(spec.shape==="observations")allowed.add("observations");
 if(spec.rationale)allowed.add("rationale");
 if(spec.sendTo)allowed.add("reference");
 if(Object.keys(v).some(k=>!allowed.has(k)))return null;
 if(!validUuid(v.commandId)||v.commandId!==v.commandId.toLowerCase())return null;
 if(!Number.isSafeInteger(v.expectedRevision)||v.expectedRevision<1||v.expectedRevision>2147483647)return null;
 const out={commandId:v.commandId,expectedRevision:v.expectedRevision,action:v.action};
 if(spec.shape==="text"){if(!text(v.text,spec.cap==="triage:prioritize"&&v.action.startsWith("CLINICIAN_PRIORITY")?64:2000))return null;out.text=v.text;}
 if(spec.shape==="reference"||(spec.sendTo&&v.reference!==undefined)){if(!validUuid(v.reference)||v.reference!==v.reference.toLowerCase())return null;out.reference=v.reference;}
 if(v.action==="FIRST_LOOK"&&!["EMERGENCY","NO_EMERGENCY_SIGNS"].includes(v.text))return null;
 // a first look needs a reason only when it finds an emergency; the server asks for one again when an emergency is withdrawn
 if(spec.rationale&&!(spec.rationale==="emergency"&&v.text!=="EMERGENCY"&&v.rationale===undefined)){if(!text(v.rationale,500))return null;out.rationale=v.rationale;}
 if(spec.shape==="observation"){
  const o=reading(v.observation);if(!o)return null;out.observation=o;
 }
 if(spec.shape==="observations"){
  if(!Array.isArray(v.observations)||!v.observations.length||v.observations.length>20)return null;
  const set=v.observations.map(reading);
  if(set.includes(null)||new Set(set.map(o=>o.id)).size!==set.length)return null;
  out.observations=set;
 }
 return Object.freeze(out);
}
const HELD_REASONS=["AWAITING_TRIAGE","AWAITING_VITALS","AWAITING_PAYMENT"];
/**
 * The handoff of a signed assessment exactly as the contract describes it, or null. QUEUED, CONSULTED and HELD name the point, HELD says
 * what is awaited, NONE names nothing. Anything else is left out of the answer: the assessment is signed all the same, and the screen then reads
 * the queue instead of being told the patient was sent.
 */
export function verifiedHandoff(h){
 if(!h||typeof h!=="object"||Array.isArray(h))return null;
 const keys=Object.keys(h).sort().join(",");
 if(h.outcome==="NONE")return keys==="outcome,pointId"&&h.pointId===null?{outcome:"NONE",pointId:null}:null;
 if(!validUuid(h.pointId))return null;
 if(h.outcome==="QUEUED")return keys==="outcome,pointId"?{outcome:"QUEUED",pointId:h.pointId}:null;
 // A doctor has finished the consultation of this triage case, at this point: nothing is left to send.
 if(h.outcome==="CONSULTED")return keys==="outcome,pointId"?{outcome:"CONSULTED",pointId:h.pointId}:null;
 if(h.outcome==="HELD")return keys==="outcome,pointId,waitingReason"&&HELD_REASONS.includes(h.waitingReason)?{outcome:"HELD",pointId:h.pointId,waitingReason:h.waitingReason}:null;
 return null;
}
/**
 * Sends one triage step to clinical-core. Needs triage:read and the right of that step; sending the patient on needs a right for that
 * too.
 */
export async function writeTriageCommand(request,patientId,caseId,options={}){
 if(!validUuid(patientId)||!validUuid(caseId))return reject(400,"invalid_request");
 const bad=originOk(request,options);if(bad)return bad;
 if(!csrfMatches(request))return reject(403,"csrf_denied");
 const raw=await readBounded(request,8192);
 const cmd=parseTriageCommand(raw);
 if(!cmd)return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:TRIAGE_ACTIONS[cmd.action].cap,additionalCapabilities:["triage:read"]});
 if(scope.error)return scope.error;
 // Sending needs triage:queue or triage:handover as well as the right to sign; clinical-core checks the same and answers alike.
 const sendTo=TRIAGE_ACTIONS[cmd.action].sendTo;
 if(sendTo&&cmd.reference!==undefined&&!sendTo.some(c=>scope.staff.capabilities.includes(c)))return reject(404,"not_found");
 const r=await safeFetch(scope.origin,"/api/v1/triage/patients/"+encodeURIComponent(patientId)+"/cases/"+encodeURIComponent(caseId)+"/commands",scope.staff.bearer,scope.fetcher,{method:"POST",body:cmd,maxBytes:1024,passthroughStatuses:[409,412,422],refusalCodes:ROUTINE_CALL_REFUSALS});
 if(r.status===409)return reject(409,r.code??"state_conflict");
 if(r.status===412)return reject(412,"stale_revision");
 if(r.status===422)return reject(422,"invalid_request");
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:503,"triage_command_unavailable");
 const b=r.body;
 if(Object.keys(b).filter(k=>k!=="handoff").sort().join(",")!=="eventDigest,replay,revision"||!Number.isSafeInteger(b.revision)||b.revision<1||typeof b.replay!=="boolean"||typeof b.eventDigest!=="string"||!/^[0-9a-f]{64}$/.test(b.eventDigest))return reject(503,"invalid_source_record");
 const handoff=sendTo?verifiedHandoff(b.handoff):null;
 return ok({revision:b.revision,replay:b.replay,eventDigest:b.eventDigest,...(handoff?{handoff}:{})});
}
const STAGES=new Set(["ARRIVED","WAITING","CALLED","ASSESSING","ASSESSED","PRIORITIZED","ASSIGNED","HANDED_OVER","CLOSED"]);
const nullableText=v=>v===null||(typeof v==="string"&&v.length<=200);
export function verifyAnnotationResult(b,ids){
 if(!b||Object.keys(b).sort().join(",")!=="cases,policy")return false;
 if(b.policy!==null&&(typeof b.policy!=="object"||Object.keys(b.policy).sort().join(",")!=="policyId,version"||!validUuid(b.policy.policyId)||!Number.isSafeInteger(b.policy.version)||b.policy.version<1))return false;
 if(!Array.isArray(b.cases)||b.cases.length>ids.length)return false;
 return b.cases.every(c=>c&&typeof c==="object"&&Object.keys(c).sort().join(",")==="arrivedAt,caseId,overdue,priority,reassessmentDueAt,revision,stage,waitSeconds"&&
  ids.includes(c.caseId)&&STAGES.has(c.stage)&&Number.isSafeInteger(c.revision)&&c.revision>0&&typeof c.arrivedAt==="string"&&ISO.test(c.arrivedAt)&&
  (c.waitSeconds===null||(Number.isSafeInteger(c.waitSeconds)&&c.waitSeconds>=0))&&typeof c.overdue==="boolean"&&
  (c.reassessmentDueAt===null||(typeof c.reassessmentDueAt==="string"&&ISO.test(c.reassessmentDueAt)))&&
  (c.priority===null||(typeof c.priority==="object"&&Object.keys(c.priority).sort().join(",")==="code,labelEn,labelFr,rank"&&typeof c.priority.code==="string"&&c.priority.code.length<=64&&
    nullableText(c.priority.labelEn)&&nullableText(c.priority.labelFr)&&(c.priority.rank===null||Number.isSafeInteger(c.priority.rank)))));
}
/** POST {caseIds[,overdueOnly]} -> wait duration, priority label, due/overdue for explicit cases (patient-scoped, no search). */
export async function readQueueAnnotations(request,patientId,options={}){
 if(!validUuid(patientId))return reject(400,"invalid_request");
 const bad=originOk(request,options);if(bad)return bad;
 const v=await readBounded(request,4096);
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>k!=="caseIds"&&k!=="overdueOnly")||
    !Array.isArray(v.caseIds)||v.caseIds.length<1||v.caseIds.length>50||!v.caseIds.every(validUuid)||new Set(v.caseIds).size!==v.caseIds.length||
    ("overdueOnly" in v&&typeof v.overdueOnly!=="boolean"))return reject(400,"invalid_request");
 if(disconnectedDemo(options.env??process.env))return ok({policy:null,cases:[]});
 const scope=await admission(request,{...options,capability:"triage:read"});
 if(scope.error)return scope.error;
 const path="/api/v1/triage/patients/"+encodeURIComponent(patientId)+(v.overdueOnly===true?"/overdue-reassessments":"/queue-annotations");
 const r=await safeFetch(scope.origin,path,scope.staff.bearer,scope.fetcher,{method:"POST",body:{caseIds:v.caseIds},maxBytes:32768});
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:503,"annotations_unavailable");
 if(!verifyAnnotationResult(r.body,v.caseIds))return reject(503,"invalid_source_record");
 return ok(r.body);
}
/** GET the ACTIVE acuity policy labels (governed configuration) so the screen offers only labels the facility approved. */
export async function readActiveAcuityLabels(request,options={}){
 if(disconnectedDemo(options.env??process.env))return ok({active:null});
 const scope=await admission(request,{...options,capability:"triage:prioritize"});
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,"/api/v1/triage/acuity-policy",scope.staff.bearer,scope.fetcher,{maxBytes:16384});
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:503,"policy_unavailable");
 const a=r.body.active;
 if(a===null)return ok({active:null});
 if(!a||typeof a!=="object"||!validUuid(a.policyId)||!Number.isSafeInteger(a.version)||!Array.isArray(a.labels)||a.labels.length>32)return reject(503,"invalid_source_record");
 const labels=[];
 for(const l of a.labels){
  if(!l||typeof l.code!=="string"||l.code.length>64||typeof l.labelEn!=="string"||typeof l.labelFr!=="string"||!Number.isSafeInteger(l.rank))return reject(503,"invalid_source_record");
  // How long after an assessment the patient is seen again; null when the hospital's policy gives none.
  labels.push({code:l.code,rank:l.rank,labelEn:l.labelEn,labelFr:l.labelFr,reassessAfterSeconds:Number.isSafeInteger(l.reassessAfterSeconds)&&l.reassessAfterSeconds>0?l.reassessAfterSeconds:null});
 }
 // standard: the published levels in use until the hospital confirms its own; every screen that offers them says so.
 return ok({active:{policyId:a.policyId,version:a.version,...(a.standard===true?{standard:true}:{}),labels}});
}

/**
 * Admission of the two reads of one triage case below, exactly as the case read beside them (readTriageCase): the session must hold
 * triage:read and patient:view, the request names nothing but the patient and the case, and the patient is read first. Returns
 * {scope, stem} or {error}. clinical-core checks access to the patient again on the read itself.
 */
async function admitCaseRead(request,patientId,caseId,options){
 if(!validUuid(patientId)||!validUuid(caseId))return {error:reject(400,"invalid_request")};
 let query;
 try{query=new URL(request.url).search;}catch{return {error:reject(400,"invalid_request")};}
 if(query)return {error:reject(400,"invalid_request")};
 const scope=await admission(request,{...options,capability:"triage:read",additionalCapabilities:["patient:view"]});
 if(scope.error)return {error:scope.error};
 const patient=await safeFetch(scope.origin,"/api/v1/patients/"+encodeURIComponent(patientId),scope.staff.bearer,scope.fetcher);
 if(patient.status!==200)return {error:reject(patient.status===401?401:patient.status===404?404:503,"patient_unavailable")};
 if(!verifyPatient(patient.body,patientId))return {error:reject(503,"invalid_source_record")};
 return {scope,stem:"/api/v1/triage/patients/"+encodeURIComponent(patientId.toLowerCase())+"/cases/"+encodeURIComponent(caseId.toLowerCase())};
}
const TICKET_STATES=["WAITING","CALLED","IN_CONSULTATION"];
/**
 * GET where the patient of one triage case stands for the doctor's queue (contract operation readTriageHandoff): the handoff a signature
 * answers with, read again at this moment, and the state of the live ticket when the patient is queued. Read only. An answer that is not
 * exactly the contract's shape is refused: the screen then says the place could not be checked, never a guessed one.
 */
export async function readTriageHandoff(request,patientId,caseId,options={}){
 const admitted=await admitCaseRead(request,patientId,caseId,options);
 if(admitted.error)return admitted.error;
 const {scope,stem}=admitted;
 const r=await safeFetch(scope.origin,stem+"/handoff",scope.staff.bearer,scope.fetcher,{maxBytes:1024});
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:503,"handoff_unavailable");
 const b=r.body;
 if(Object.keys(b).sort().join(",")!=="handoff,ticketState")return reject(503,"invalid_source_record");
 const handoff=verifiedHandoff(b.handoff);
 if(!handoff||(handoff.outcome==="QUEUED"?!TICKET_STATES.includes(b.ticketState):b.ticketState!==null))return reject(503,"invalid_source_record");
 return ok({handoff,ticketState:b.ticketState});
}
const RECORD_KEYS="addenda,arrivalReason,caseId,declinedMeasurements,narrative,observations,patientId,priorityCode,revision,signed,stage";
const RECORDED_KEYS="code,id,recordedBy,replacedBy,replaces,takenAt,unit,value";
const savedText=(v,max)=>typeof v==="string"&&v.length<=max;
const nullableSaved=(v,max)=>v===null||savedText(v,max);
const nullableId=v=>v===null||validUuid(v);
/**
 * The assessment record exactly as the contract describes it (TriageAssessmentRecord), reduced to the members the nurse's screen shows,
 * or null. Left on the server: `recordedBy` (a staff identifier the screen has no name for) and `priorityCode` (the signer is never
 * shown or offered a priority).
 */
export function verifiedAssessmentRecord(b,patientId,caseId){
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).sort().join(",")!==RECORD_KEYS)return null;
 if(b.caseId!==caseId.toLowerCase()||b.patientId!==patientId.toLowerCase()||!STAGES.has(b.stage)||!Number.isSafeInteger(b.revision)||b.revision<1||b.revision>2147483647||typeof b.signed!=="boolean")return null;
 if(!nullableSaved(b.arrivalReason,2000)||!nullableSaved(b.narrative,4000)||!nullableSaved(b.priorityCode,64))return null;
 if(!Array.isArray(b.addenda)||b.addenda.length>200||!b.addenda.every(a=>savedText(a,4000)))return null;
 if(!Array.isArray(b.declinedMeasurements)||b.declinedMeasurements.length>64||!Array.isArray(b.observations)||b.observations.length>1000)return null;
 const declinedMeasurements=[];
 for(const d of b.declinedMeasurements){
  if(!d||typeof d!=="object"||Array.isArray(d)||Object.keys(d).sort().join(",")!=="code,reason"||!savedText(d.code,64)||!savedText(d.reason,2000))return null;
  declinedMeasurements.push({code:d.code,reason:d.reason});
 }
 const observations=[];
 for(const o of b.observations){
  if(!o||typeof o!=="object"||Array.isArray(o)||Object.keys(o).sort().join(",")!==RECORDED_KEYS)return null;
  if(!validUuid(o.id)||!savedText(o.code,64)||!o.code||!savedText(o.value,256)||!savedText(o.unit,48)||typeof o.takenAt!=="string"||!ISO.test(o.takenAt)||!Number.isFinite(Date.parse(o.takenAt)))return null;
  if(!validUuid(o.recordedBy)||!nullableId(o.replaces)||!nullableId(o.replacedBy))return null;
  observations.push({id:o.id,code:o.code,value:o.value,unit:o.unit,takenAt:o.takenAt,replaces:o.replaces,replacedBy:o.replacedBy});
 }
 return {caseId:b.caseId,patientId:b.patientId,stage:b.stage,revision:b.revision,signed:b.signed,arrivalReason:b.arrivalReason,narrative:b.narrative,addenda:[...b.addenda],declinedMeasurements,observations};
}
/**
 * GET what is saved on one triage case (contract operation readTriageAssessment), so that the nurse sees what she is about to sign: the
 * complaint text and every measurement, corrected ones included. Read only; nothing is cached by the browser.
 */
export async function readTriageAssessment(request,patientId,caseId,options={}){
 const admitted=await admitCaseRead(request,patientId,caseId,options);
 if(admitted.error)return admitted.error;
 const {scope,stem}=admitted;
 const r=await safeFetch(scope.origin,stem+"/assessment",scope.staff.bearer,scope.fetcher,{maxBytes:524288,timeoutMs:15000});
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:503,"assessment_unavailable");
 const record=verifiedAssessmentRecord(r.body,patientId,caseId);
 if(!record)return reject(503,"invalid_source_record");
 return ok(record);
}
