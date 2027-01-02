/**
 * M06 observation-governance BFF: reviewed-policy proposal/review/history and quarantine list/resolve.
 * Strict allow-lists mirroring ObservationGovernanceHttpHandler. No scope (tenant, facility, actor) and no clinical value or default
 * policy is ever supplied here: policy numbers are typed by a clinician and decided by a second person in the backend.
 * Fails closed (503 cell_not_integrated) until a trusted clinical cell exposing the governance handler is configured.
 */
import {admission,safeFetch,validUuid,reject,ok} from "./clinical-cell.mjs";
import {readBoundedJson,mutationPreflight,mapRefusal} from "./observation-bff-common.mjs";
import {OBSERVATION_REASON_CODES} from "./observations/source-reasons.mjs";
export const POLICY_KINDS=Object.freeze(["REFERENCE_RANGE","PLAUSIBILITY","CRITICAL","STALENESS"]);
export const POLICY_ACTIONS=Object.freeze({activate:{cap:"observation:policy_review",optional:["note"],required:[]},reject:{cap:"observation:policy_review",optional:[],required:["note"]},retire:{cap:"observation:policy_review",optional:[],required:[]}});
const CODE=/^[A-Za-z0-9._:\-]{1,128}$/;
const DECIMAL=/^-?(0|[1-9][0-9]{0,17})(\.[0-9]{1,12})?$/;
const RESOLUTION=/^[A-Z][A-Z0-9_]{2,63}$/;
const PROPOSE_REQUIRED=["commandId","kind","code","unit","sourceRef"];
const PROPOSE_OPTIONAL=["lower","upper","maxAgeSeconds","maxFutureSkewSeconds","populationNote","ageFromMonths","ageToMonths"];
const POLICY_KEYS="code,kind,lower,maxAgeSeconds,maxFutureSkewSeconds,policyId,proposedBy,reviewedBy,sourceRef,status,unit,upper,version";
/** The age span of a critical limit in months (end excluded): both or neither. An older record service does not send it. */
const AGE_KEYS=["ageFromMonths","ageToMonths"];
const ageSpan=p=>AGE_KEYS.every(k=>p[k]===undefined||p[k]===null)||(AGE_KEYS.every(k=>Number.isSafeInteger(p[k])&&p[k]>=0&&p[k]<=1800)&&p.ageFromMonths<p.ageToMonths);
const keysWithoutAge=o=>Object.keys(o).filter(k=>!AGE_KEYS.includes(k)).sort().join(",");
const QUARANTINE_KEYS="at,code,encounterId,operation,patientId,quarantineId,reason,status,unit";
const POLICY_STATUS=new Set(["PROPOSED","ACTIVE","REJECTED","RETIRED","SUPERSEDED"]);
const plainText=(x,max,min=1)=>typeof x==="string"&&x.length>=min&&x.length<=max&&x===x.trim()&&!/[\u0000-\u001f]/.test(x);
function exactKeys(o,required,optional){
 if(!o||typeof o!=="object"||Array.isArray(o))return false;
 const k=Object.keys(o);
 return required.every(r=>k.includes(r))&&k.every(x=>required.includes(x)||optional.includes(x));
}
/** Returns a frozen policy proposal or null. */
export function parsePolicyProposal(v){
 if(!exactKeys(v,PROPOSE_REQUIRED,PROPOSE_OPTIONAL))return null;
 if(!validUuid(v.commandId)||!POLICY_KINDS.includes(v.kind)||typeof v.code!=="string"||!CODE.test(v.code)||!plainText(v.unit,64)||!plainText(v.sourceRef,300,3))return null;
 const out={commandId:v.commandId.toLowerCase(),kind:v.kind,code:v.code,unit:v.unit,sourceRef:v.sourceRef};
 for(const k of ["lower","upper"])if(k in v){if(typeof v[k]!=="string"||!DECIMAL.test(v[k]))return null;out[k]=v[k];}
 for(const k of ["maxAgeSeconds","maxFutureSkewSeconds"])if(k in v){if(!Number.isSafeInteger(v[k])||v[k]<0||v[k]>2147483647)return null;out[k]=v[k];}
 for(const k of AGE_KEYS)if(k in v)out[k]=v[k];
 if(!ageSpan(out)||("ageFromMonths" in out&&out.kind!=="CRITICAL"))return null;
 if("populationNote" in v){if(!plainText(v.populationNote,200))return null;out.populationNote=v.populationNote;}
 return Object.freeze(out);
}
export function parsePolicyDecision(action,v){
 const spec=typeof action==="string"&&Object.hasOwn(POLICY_ACTIONS,action)?POLICY_ACTIONS[action]:null;
 if(!spec||!exactKeys(v,spec.required,spec.optional))return null;
 if("note" in v&&!plainText(v.note,512))return null;
 return Object.freeze({...("note" in v?{note:v.note}:{})});
}
export function parseReentry(v){
 if(!exactKeys(v,["expectedRevision"],[])||!Number.isSafeInteger(v.expectedRevision)||v.expectedRevision<0||v.expectedRevision>2147483647)return null;
 return Object.freeze({expectedRevision:v.expectedRevision});
}
export function parseResolution(v){
 if(!exactKeys(v,["release","resolutionCode"],[])||typeof v.release!=="boolean"||typeof v.resolutionCode!=="string"||!RESOLUTION.test(v.resolutionCode))return null;
 return Object.freeze({release:v.release,resolutionCode:v.resolutionCode});
}
const iso=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/;
function verifyPolicy(p){
 return p&&typeof p==="object"&&keysWithoutAge(p)===POLICY_KEYS&&ageSpan(p)&&validUuid(p.policyId)&&POLICY_KINDS.includes(p.kind)&&CODE.test(p.code)&&
  typeof p.unit==="string"&&Number.isSafeInteger(p.version)&&p.version>0&&POLICY_STATUS.has(p.status)&&typeof p.sourceRef==="string"&&
  ["lower","upper"].every(k=>p[k]===null||(typeof p[k]==="string"&&/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(p[k])))&&
  ["maxAgeSeconds","maxFutureSkewSeconds"].every(k=>p[k]===null||Number.isSafeInteger(p[k]))&&
  [p.proposedBy,p.reviewedBy].every(x=>x===null||validUuid(x));
}
function verifyQuarantine(r){
 return r&&typeof r==="object"&&Object.keys(r).sort().join(",")===QUARANTINE_KEYS.split(",").map(k=>k==="encounterId"?"encounterId":k).sort().join(",")&&
  validUuid(r.quarantineId)&&validUuid(r.patientId)&&(r.encounterId===null||validUuid(r.encounterId))&&typeof r.operation==="string"&&
  typeof r.code==="string"&&typeof r.unit==="string"&&typeof r.reason==="string"&&typeof r.status==="string"&&typeof r.at==="string"&&iso.test(r.at);
}
async function scoped(request,options,capability){
 const scope=await admission(request,{...options,capability});
 return scope;
}
/** The versions of one code (?code=), or every proposal that waits for a decision (?status=PROPOSED). */
export async function listPolicies(request,options={}){
 const u=new URL(request.url);
 const [[key,value]=[],...more]=[...u.searchParams];
 const waiting=key==="status"&&value==="PROPOSED";
 if(more.length||!(waiting||key==="code"&&CODE.test(value)))return reject(400,"invalid_request");
 const scope=await scoped(request,options,"observation:policy_read");
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,"/api/v1/clinical/observation-policies?"+key+"="+encodeURIComponent(value),scope.staff.bearer,scope.fetcher,{maxBytes:65536});
 if(r.status!==200)return mapRefusal(r.status);
 if(Object.keys(r.body).join(",")!=="policies"||!Array.isArray(r.body.policies)||r.body.policies.length>200||!r.body.policies.every(verifyPolicy))return reject(503,"invalid_source_record");
 if(waiting&&r.body.policies.some(p=>p.status!=="PROPOSED"))return reject(503,"invalid_source_record");
 return ok({...(waiting?{}:{code:value}),facilityId:scope.staff.facilityId,policies:r.body.policies});
}
/** Proposes an observation policy. Needs observation:policy_propose. It is not in force before it is activated. */
export async function proposePolicy(request,options={}){
 const env=options.env??process.env;
 const pre=mutationPreflight(request,env);if(pre)return pre;
 const p=parsePolicyProposal(await readBoundedJson(request,4096));
 if(!p)return reject(400,"invalid_request");
 const scope=await scoped(request,options,"observation:policy_propose");
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,"/api/v1/clinical/observation-policies",scope.staff.bearer,scope.fetcher,{method:"POST",body:p,maxBytes:1024,acceptStatuses:[200,201],passthroughStatuses:[409,422]});
 if(r.status!==200&&r.status!==201)return mapRefusal(r.status);
 const b=r.body;
 if(Object.keys(b).sort().join(",")!=="policyId,replay,status"||!validUuid(b.policyId)||b.status!=="PROPOSED"||typeof b.replay!=="boolean")return reject(503,"invalid_source_record");
 return ok({policyId:b.policyId,status:"PROPOSED",replay:b.replay,facilityId:scope.staff.facilityId});
}
/** Activates, rejects or retires an observation policy, each with its own right. */
export async function decidePolicy(request,policyId,action,options={}){
 if(!validUuid(policyId)||typeof action!=="string"||!Object.hasOwn(POLICY_ACTIONS,action))return reject(400,"invalid_request");
 const env=options.env??process.env;
 const pre=mutationPreflight(request,env);if(pre)return pre;
 const d=parsePolicyDecision(action,await readBoundedJson(request,2048));
 if(!d)return reject(400,"invalid_request");
 const scope=await scoped(request,options,POLICY_ACTIONS[action].cap);
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,"/api/v1/clinical/observation-policies/"+policyId.toLowerCase()+"/"+action,scope.staff.bearer,scope.fetcher,{method:"POST",body:d,maxBytes:512,passthroughStatuses:[409,422]});
 if(r.status!==200)return mapRefusal(r.status);
 const want={activate:"ACTIVE",reject:"REJECTED",retire:"RETIRED"}[action];
 if(Object.keys(r.body).join(",")!=="status"||r.body.status!==want)return reject(503,"invalid_source_record");
 return ok({policyId:policyId.toLowerCase(),status:want,facilityId:scope.staff.facilityId});
}
/** Lists device values that are held back, 50 at most per page. Needs observation:quarantine_read. */
export async function listQuarantine(request,options={}){
 const u=new URL(request.url);
 const allowed=new Set(["afterId","limit","state"]);
 for(const k of u.searchParams.keys())if(!allowed.has(k)||u.searchParams.getAll(k).length!==1)return reject(400,"invalid_request");
 const after=u.searchParams.get("afterId"),limit=u.searchParams.get("limit"),state=u.searchParams.get("state");
 if(state!==null&&state!=="open"&&state!=="released")return reject(400,"invalid_request");
 if(after!==null&&!validUuid(after))return reject(400,"invalid_request");
 if(limit!==null&&(!/^[1-9]\d?$/.test(limit)||Number(limit)>50))return reject(400,"invalid_request");
 const scope=await scoped(request,options,"observation:quarantine_read");
 if(scope.error)return scope.error;
 const q=[];if(after)q.push("afterId="+after.toLowerCase());if(limit)q.push("limit="+limit);if(state)q.push("state="+state);
 const r=await safeFetch(scope.origin,"/api/v1/clinical/observation-quarantine"+(q.length?"?"+q.join("&"):""),scope.staff.bearer,scope.fetcher,{maxBytes:65536});
 if(r.status!==200)return mapRefusal(r.status);
 const b=r.body;
 if(Object.keys(b).sort().join(",")!=="items,nextCursor"||!Array.isArray(b.items)||b.items.length>50||!b.items.every(verifyQuarantine)||(b.nextCursor!==null&&!validUuid(b.nextCursor)))return reject(503,"invalid_source_record");
 return ok({facilityId:scope.staff.facilityId,items:b.items,nextCursor:b.nextCursor});
}
/** Drawing 21: observation corrections waiting for a second person (V962 worklist). Read-only; facility and care scope applied by the service. */
const CORR_KEYS="code,correctedValue,correctionId,encounterId,measuredAt,patientId,priorId,recordedAt,recordedBy,status,unit";
function verifyCorrection(r){
 return r&&typeof r==="object"&&Object.keys(r).sort().join(",")===CORR_KEYS&&validUuid(r.correctionId)&&validUuid(r.priorId)&&validUuid(r.patientId)&&validUuid(r.encounterId)
  &&typeof r.code==="string"&&typeof r.correctedValue==="string"&&r.status==="PENDING"&&typeof r.recordedAt==="string";
}
/** Lists corrected observations. Needs observation.read. */
export async function listCorrections(request,options={}){
 const u=new URL(request.url);
 for(const k of u.searchParams.keys())if(k!=="limit"||u.searchParams.getAll(k).length!==1)return reject(400,"invalid_request");
 const limit=u.searchParams.get("limit");
 if(limit!==null&&(!/^[1-9]\d{0,2}$/.test(limit)||Number(limit)>200))return reject(400,"invalid_request");
 const scope=await scoped(request,options,"observation.read");
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,"/api/v1/clinical/observation-corrections"+(limit?"?limit="+limit:""),scope.staff.bearer,scope.fetcher,{maxBytes:262144});
 if(r.status!==200)return mapRefusal(r.status);
 const b=r.body;
 if(!b||Object.keys(b).join(",")!=="items"||!Array.isArray(b.items)||b.items.length>200||!b.items.every(verifyCorrection))return reject(503,"invalid_source_record");
 return ok({facilityId:scope.staff.facilityId,items:b.items});
}
/** The hospital's critical limits in force, read by the triage screens. An empty list means the hospital entered none. */
export async function listCriticalLimits(request,options={}){
 if([...new URL(request.url).searchParams.keys()].length)return reject(400,"invalid_request");
 const scope=await scoped(request,options,"observation.read");
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,"/api/v1/clinical/observation-critical-limits",scope.staff.bearer,scope.fetcher,{maxBytes:65536});
 if(r.status!==200)return mapRefusal(r.status);
 const b=r.body,bound=v=>v===null||(typeof v==="string"&&/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(v));
 if(!b||Object.keys(b).join(",")!=="limits"||!Array.isArray(b.limits)||b.limits.length>200||!b.limits.every(l=>l&&keysWithoutAge(l)==="code,lower,unit,upper"&&ageSpan(l)&&CODE.test(l.code)&&typeof l.unit==="string"&&bound(l.lower)&&bound(l.upper)))return reject(503,"invalid_source_record");
 return ok({facilityId:scope.staff.facilityId,limits:b.limits});
}
/** Published critical limits the hospital has not taken over yet, each with its source. They judge nothing until they are sent and approved. */
export async function listStandardLimits(request,options={}){
 if([...new URL(request.url).searchParams.keys()].length)return reject(400,"invalid_request");
 const scope=await scoped(request,options,"observation:policy_read");
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,"/api/v1/clinical/observation-critical-limits/standard",scope.staff.bearer,scope.fetcher,{maxBytes:65536});
 if(r.status!==200)return mapRefusal(r.status);
 const b=r.body,bound=v=>v===null||(typeof v==="string"&&/^-?\d+(\.\d+)?$/.test(v));
 if(!b||Object.keys(b).sort().join(",")!=="limits,sources"||!Array.isArray(b.limits)||b.limits.length>200||!Array.isArray(b.sources)||b.sources.length>20
  ||!b.sources.every(s=>s&&Object.keys(s).sort().join(",")==="sourceRef,title,url,year"&&[s.sourceRef,s.title,s.year].every(v=>plainText(v,300))&&typeof s.url==="string"&&/^https:\/\/[^\s"<>]{4,300}$/.test(s.url))
  ||!b.limits.every(l=>l&&keysWithoutAge(l)==="code,lower,sourceRef,unit,upper"&&ageSpan(l)&&CODE.test(l.code)&&typeof l.unit==="string"&&bound(l.lower)&&bound(l.upper)&&b.sources.some(s=>s.sourceRef===l.sourceRef)))return reject(503,"invalid_source_record");
 return ok({facilityId:scope.staff.facilityId,limits:b.limits,sources:b.sources});
}
/** Re-enters a RELEASED quarantine once: only the case revision comes from the browser; the backend reads the reviewed sealed payload under its original command id. */
export async function reenterQuarantine(request,quarantineId,options={}){
 if(!validUuid(quarantineId))return reject(400,"invalid_request");
 const env=options.env??process.env;
 const pre=mutationPreflight(request,env);if(pre)return pre;
 const d=parseReentry(await readBoundedJson(request,256));
 if(!d)return reject(400,"invalid_request");
 const scope=await scoped(request,options,"observation:quarantine_reenter");
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,"/api/v1/clinical/observation-quarantine/"+quarantineId.toLowerCase()+"/reenter",scope.staff.bearer,scope.fetcher,{method:"POST",body:d,maxBytes:512,passthroughStatuses:[409,422],refusalCodes:OBSERVATION_REASON_CODES});
 if(r.status!==200)return mapRefusal(r.status,r.code);
 const b=r.body;
 if(Object.keys(b).sort().join(",")!=="auditDigest,replay,revision"||!Number.isSafeInteger(b.revision)||b.revision<1||!/^[0-9a-f]{64}$/.test(b.auditDigest)||typeof b.replay!=="boolean")return reject(503,"invalid_source_record");
 return ok({quarantineId:quarantineId.toLowerCase(),facilityId:scope.staff.facilityId,revision:b.revision,auditDigest:b.auditDigest,replay:b.replay});
}
/** Releases or discards one held-back device value. Needs observation:quarantine_resolve. */
export async function resolveQuarantine(request,quarantineId,options={}){
 if(!validUuid(quarantineId))return reject(400,"invalid_request");
 const env=options.env??process.env;
 const pre=mutationPreflight(request,env);if(pre)return pre;
 const d=parseResolution(await readBoundedJson(request,1024));
 if(!d)return reject(400,"invalid_request");
 const scope=await scoped(request,options,"observation:quarantine_resolve");
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,"/api/v1/clinical/observation-quarantine/"+quarantineId.toLowerCase()+"/resolve",scope.staff.bearer,scope.fetcher,{method:"POST",body:d,maxBytes:512,passthroughStatuses:[409,422]});
 if(r.status!==200)return mapRefusal(r.status);
 const want=d.release?"RELEASED":"DISCARDED";
 if(Object.keys(r.body).join(",")!=="status"||r.body.status!==want)return reject(503,"invalid_source_record");
 return ok({quarantineId:quarantineId.toLowerCase(),status:want,facilityId:scope.staff.facilityId});
}
/** Critical and uninterpreted measurements. Acknowledgement and the documented action are separate, and an item stays open until both exist. */
export const ALERT_ACTIONS=Object.freeze({acknowledge:"observation:alert_acknowledge",action:"observation:alert_act",escalate:"observation:alert_escalate"});
export const ALERT_ACTION_CODES=Object.freeze(["PATIENT_ASSESSED","MEASUREMENT_REPEATED","CARE_CHANGED","SENIOR_REVIEW_REQUESTED","MEASUREMENT_ENTERED_IN_ERROR"]);
/** A standard answer or one the hospital added (V1621): the clinical service knows the list and refuses any other code. */
const ANSWER=/^[A-Z][A-Z0-9_]{2,39}$/;
export const ALERT_REFUSALS=Object.freeze(["acknowledger_is_recorder","already_acknowledged","action_already_recorded","alert_resolved","alert_not_critical","stale_version"]);
const ALERT_KEYS="acknowledgedAt,acknowledgedBy,actionAt,actionBy,actionCode,actionNoteId,alertId,direction,encounterId,escalatedAt,handoff,handoffAt,kind,observationId,patientId,raisedAt,reason,recipientId,resolved,route,version";
const orNull=(v,f)=>v===null||f(v),time=v=>typeof v==="string"&&iso.test(v);
function verifyAlert(a){
 return a&&typeof a==="object"&&Object.keys(a).sort().join(",")===ALERT_KEYS&&[a.alertId,a.patientId,a.encounterId,a.observationId].every(validUuid)&&
  ["CRITICAL","INTERPRETATION_UNAVAILABLE"].includes(a.kind)&&orNull(a.reason,v=>typeof v==="string"&&v.length<=128)&&orNull(a.direction,v=>v==="LOW"||v==="HIGH")&&
  ["RESPONSIBLE_CLINICIAN","ON_DUTY_TEAM"].includes(a.route)&&["NOT_SENT","PENDING","ACCEPTED"].includes(a.handoff)&&time(a.raisedAt)&&
  [a.recipientId,a.acknowledgedBy,a.actionBy,a.actionNoteId].every(v=>orNull(v,validUuid))&&[a.handoffAt,a.escalatedAt,a.acknowledgedAt,a.actionAt].every(v=>orNull(v,time))&&
  orNull(a.actionCode,v=>typeof v==="string"&&ANSWER.test(v))&&Number.isSafeInteger(a.version)&&a.version>0&&a.resolved===(a.acknowledgedBy!==null&&a.actionBy!==null);
}
export function parseAlertChange(action,v){
 if(typeof action!=="string"||!Object.hasOwn(ALERT_ACTIONS,action)||!exactKeys(v,["commandId","version",...(action==="action"?["actionCode"]:[])],action==="action"?["noteId"]:[]))return null;
 if(!validUuid(v.commandId)||!Number.isSafeInteger(v.version)||v.version<1||(action==="action"&&!(typeof v.actionCode==="string"&&ANSWER.test(v.actionCode)))||("noteId" in v&&!validUuid(v.noteId)))return null;
 return Object.freeze({commandId:v.commandId.toLowerCase(),version:v.version,...(action==="action"?{actionCode:v.actionCode}:{}),...("noteId" in v?{noteId:v.noteId.toLowerCase()}:{})});
}
/**
 * Lists observation alerts, or those of one observation. It also says when the hospital has no critical limit in force, because an empty
 * list then does not mean that all is well.
 */
export async function listAlerts(request,options={}){
 const u=new URL(request.url),q=u.searchParams;
 for(const k of q.keys())if(!["afterId","limit","observationId"].includes(k)||q.getAll(k).length!==1)return reject(400,"invalid_request");
 const after=q.get("afterId"),limit=q.get("limit"),observation=q.get("observationId");
 if((observation!==null&&(!validUuid(observation)||after!==null||limit!==null))||(after!==null&&!validUuid(after))||(limit!==null&&(!/^[1-9]\d?$/.test(limit)||Number(limit)>50)))return reject(400,"invalid_request");
 const scope=await scoped(request,options,observation===null?"observation:alert_read":"observation.read");
 if(scope.error)return scope.error;
 const p=[];if(after)p.push("afterId="+after.toLowerCase());if(limit)p.push("limit="+limit);if(observation)p.push("observationId="+observation.toLowerCase());
 const r=await safeFetch(scope.origin,"/api/v1/clinical/observation-alerts"+(p.length?"?"+p.join("&"):""),scope.staff.bearer,scope.fetcher,{maxBytes:65536});
 if(r.status!==200)return mapRefusal(r.status);
 // criticalLimitsSet: false when the hospital has no critical limit in force; absent from an older record service.
 const {criticalLimitsSet:limits,...b}=r.body;
 if((limits!==undefined&&typeof limits!=="boolean")||Object.keys(b).sort().join(",")!=="items,nextCursor"||!Array.isArray(b.items)||b.items.length>50||!b.items.every(verifyAlert)||(observation!==null&&b.items.some(a=>a.observationId!==observation.toLowerCase()))||(b.nextCursor!==null&&!validUuid(b.nextCursor)))return reject(503,"invalid_source_record");
 return ok({facilityId:scope.staff.facilityId,items:b.items,nextCursor:b.nextCursor,...(limits===undefined?{}:{criticalLimitsSet:limits})});
}
/** Moves one alert a step on, with the right of that step. A refusal keeps its reason, so that staff see why. */
export async function changeAlert(request,alertId,action,options={}){
 if(!validUuid(alertId)||typeof action!=="string"||!Object.hasOwn(ALERT_ACTIONS,action))return reject(400,"invalid_request");
 const env=options.env??process.env;
 const pre=mutationPreflight(request,env);if(pre)return pre;
 const d=parseAlertChange(action,await readBoundedJson(request,512));
 if(!d)return reject(400,"invalid_request");
 const scope=await scoped(request,options,ALERT_ACTIONS[action]);
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,"/api/v1/clinical/observation-alerts/"+alertId.toLowerCase()+"/"+action,scope.staff.bearer,scope.fetcher,{method:"POST",body:d,maxBytes:2048,passthroughStatuses:[409,422],refusalCodes:ALERT_REFUSALS});
 if(r.status!==200)return mapRefusal(r.status,r.code);
 if(!verifyAlert(r.body)||r.body.alertId!==alertId.toLowerCase())return reject(503,"invalid_source_record");
 return ok({facilityId:scope.staff.facilityId,alert:r.body});
}

const SETTING_KEY=/^[A-Z][A-Z0-9_]{2,63}$/,between=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const settingValues=v=>SETTING_KEY.test(v.onDutyRole)&&SETTING_KEY.test(v.alertTemplate)&&between(v.reminderMinutes,1,240)&&between(v.retryMaxSeconds,10,900);
export function parseSettings(v){
 if(!exactKeys(v,["commandId","version","onDutyRole","alertTemplate","reminderMinutes","retryMaxSeconds"],["scanMaxAgeSeconds"])||!validUuid(v.commandId)||!between(v.version,0,2147483646)||!settingValues(v))return null;
 if(v.scanMaxAgeSeconds!==undefined&&!between(v.scanMaxAgeSeconds,10,900))return null;
 return Object.freeze({...v});
}
/** GET reads the facility's operational settings; POST saves a new version, which applies at once. */
export async function facilitySettings(request,options={}){
 const write=request.method==="POST";let body;
 if(new URL(request.url).search)return reject(400,"invalid_request");
 if(write){
  const pre=mutationPreflight(request,options.env??process.env);if(pre)return pre;
  body=parseSettings(await readBoundedJson(request,512));
  if(!body)return reject(400,"invalid_request");
 }
 const scope=await scoped(request,options,"observation:settings_manage");
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,"/api/v1/clinical/observation-settings",scope.staff.bearer,scope.fetcher,write?{method:"POST",body,maxBytes:1024,passthroughStatuses:[409,422],refusalCodes:["stale_version","command_id_reused","invalid_settings"]}:{maxBytes:1024});
 if(r.status!==200)return mapRefusal(r.status,r.code);
 const b=r.body;
 if(!exactKeys(b,["version","onDutyRole","alertTemplate","reminderMinutes","retryMaxSeconds","scanMaxAgeSeconds","changedBy","changedAt"],[])||!between(b.version,0,2147483647)||!settingValues(b)||(b.scanMaxAgeSeconds!==null&&!between(b.scanMaxAgeSeconds,10,900)))return reject(503,"invalid_source_record");
 return ok({facilityId:scope.staff.facilityId,settings:b});
}

/** "Device readings must be verified" (drawing 21 Settings; V1061, default off) and its second-person mode (V1062, default off).
 *  sub: undefined (read or change), "mode" (approval on/off), or {proposalId, decision:"approve"|"reject"}. */
export function parseDeviceVerification(v){
 if(!exactKeys(v,["commandId","version","required","reason"],[])||!validUuid(v.commandId)||!between(v.version,0,2147483646)||typeof v.required!=="boolean"||typeof v.reason!=="string"||v.reason.trim().length<3||v.reason.length>512)return null;
 return Object.freeze({...v});
}
export function parseDeviceApprovalMode(v){
 if(!exactKeys(v,["commandId","version","secondPerson","reason"],[])||!validUuid(v.commandId)||!between(v.version,0,2147483646)||typeof v.secondPerson!=="boolean"||typeof v.reason!=="string"||v.reason.trim().length<3||v.reason.length>512)return null;
 return Object.freeze({...v});
}
const deviceShape=b=>exactKeys(b,["version","required","reason","changedBy","changedAt","secondPerson","modeVersion","pending"],[])&&between(b.version,0,2147483647)&&typeof b.required==="boolean"&&typeof b.secondPerson==="boolean"&&between(b.modeVersion,0,2147483647)&&(b.pending===null||(typeof b.pending==="object"&&validUuid(b.pending.proposalId)&&typeof b.pending.required==="boolean"));
/** Reads or changes how values from devices are verified. Changing needs observation:settings_manage. */
export async function deviceVerification(request,options={},sub){
 const write=request.method==="POST";let body;let path="/api/v1/clinical/observation-device-verification";
 if(new URL(request.url).search)return reject(400,"invalid_request");
 if(sub!==undefined&&!write)return reject(405,"method_not_allowed");
 if(sub==="mode")path+="/mode";
 else if(sub!==undefined){if(!sub||!validUuid(sub.proposalId)||!["approve","reject"].includes(sub.decision))return reject(404,"not_found");path+="/proposals/"+sub.proposalId.toLowerCase()+"/"+sub.decision;}
 if(write){
  const pre=mutationPreflight(request,options.env??process.env);if(pre)return pre;
  const raw=await readBoundedJson(request,1024);
  body=sub===undefined?parseDeviceVerification(raw):sub==="mode"?parseDeviceApprovalMode(raw):(exactKeys(raw,[],[])?{}:null);
  if(!body)return reject(400,"invalid_request");
 }
 // Who may change the rule may read it too, as the service allows.
 const scope=await scoped(request,options,write?"observation:settings_manage":["observation.read","observation:settings_manage"]);
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,path,scope.staff.bearer,scope.fetcher,write?{method:"POST",body,maxBytes:4096,acceptStatuses:[200,202],passthroughStatuses:[404,409,422],refusalCodes:["stale_version","command_id_reused","invalid_settings","proposal_pending","maker_checker","not_found"]}:{maxBytes:4096});
 if(r.status!==200)return mapRefusal(r.status,r.code);
 const b=r.body;
 if(!deviceShape(b))return reject(503,"invalid_source_record");
 const answer=ok({facilityId:scope.staff.facilityId,setting:b});
 // Waiting for a second person: the page must say "sent for approval", never "saved".
 return r.waits?new Response(answer.body,{status:202,headers:answer.headers}):answer;
}
