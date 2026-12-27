/**
 * Emergency case events and settings BFF (M03, clinical-core V710/V711, contract contracts/openapi/medicuria-m03-emergency-case-events-v1.yaml).
 * A fixed route table in front of /api/v1/triage/emergency/{board,settings,cases/{caseId}/events}: clinical-core decides capability, patient
 * evidence, the open case, settings membership and replays. This layer admits the staff session, checks origin and CSRF on writes, and passes
 * only the allowlisted members.
 */
import {csrfMatches} from "./clinical-csrf.mjs";
import {admission,ok,reject,safeFetch,validUuid} from "./clinical-cell.mjs";

const BASE="/api/v1/triage/emergency";
const lower=id=>validUuid(id)&&id===id.toLowerCase();
const REFUSALS=["own_handover","already_sent","already_accepted","no_handover","wrong_outcome","not_confirmed","command_id_reused","case_closed","bed_in_use","stale_version","not_a_setting","already_decided","own_proposal","own_outcome","no_outcome","outcome_changed","already_confirmed","second_person_required","constraint_violation","conflict","serialization_conflict"];
export const KINDS=["ARRIVAL_MODE","STAGE","OBS_BED","OBS_REVIEW","OUTCOME","DOCUMENT","CARE_NOTE","ESCALATION","SECOND_OPINION","OUTCOME_CONFIRMED","HANDOVER_SENT","HANDOVER_ACCEPTED","MORTUARY_SENT","POLICE_CASE"];
const CODE=/^[A-Za-z0-9][A-Za-z0-9 _./-]{0,39}$/;
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/** True for the segments this library serves (under /api/clinical/triage/emergency). */
export function servesCaseEvents(segments){const s=Array.isArray(segments)?segments:[];return s[0]==="board"||s[0]==="settings"||s[0]==="cases"||s[0]==="patients"&&s[2]==="events";}

/** Browser segments to {path, write, action, capability}, or null. */
export function caseEventsUpstream(method,segments,query){
 if(query)return null;
 const s=Array.isArray(segments)?segments:[];
 if(s.length===1&&s[0]==="board")return method==="GET"?{path:BASE+"/board",write:false,capability:"triage:read"}:null;
 if(s.length===1&&s[0]==="settings")return method==="GET"?{path:BASE+"/settings",write:false,capability:["triage:read","clinical:workflow_rules"]}
  :method==="POST"?{path:BASE+"/settings",write:true,action:"settings",capability:"clinical:workflow_rules"}:null;
 // V844 second-person approval of emergency settings.
 if(s.length===2&&s[0]==="settings"&&s[1]==="proposals")return method==="GET"?{path:BASE+"/settings/proposals",write:false,capability:["triage:read","clinical:workflow_rules"]}:null;
 if(s.length===4&&s[0]==="settings"&&s[1]==="proposals"&&lower(s[2])&&s[3]==="decision")return method==="POST"?{path:BASE+"/settings/proposals/"+s[2]+"/decision",write:true,action:"decision",capability:"clinical:workflow_rules"}:null;
 if(s.length===3&&s[0]==="cases"&&lower(s[1])&&s[2]==="events")return method==="GET"?{path:BASE+"/cases/"+s[1]+"/events",write:false,capability:"triage:read"}
  :method==="POST"?{path:BASE+"/cases/"+s[1]+"/events",write:true,action:"event",capability:"triage:assess"}:null;
 // REC-14: the emergency events of one patient, for the timeline of the record.
 if(s.length===3&&s[0]==="patients"&&lower(s[1])&&s[2]==="events")return method==="GET"?{path:BASE+"/patients/"+s[1]+"/events",write:false,capability:"triage:read"}:null;
 return null;
}

const lines=(v,max,each)=>typeof v==="string"&&v.length<=8000&&(v===""||v.split("\n").length<=max&&v.split("\n").every(each));

/** The allowlisted body of a write, or null. */
export function parseCaseEventCommand(action,v){
 if(!v||typeof v!=="object"||Array.isArray(v)||!lower(v.commandId))return null;
 if(action==="event"){
  const keys=Object.keys(v);
  if(!["commandId","patientId","kind"].every(k=>keys.includes(k))||!keys.every(k=>["commandId","patientId","kind","code","note","party","sealNumber","dueMinutes"].includes(k)))return null;
  if(!lower(v.patientId)||!KINDS.includes(v.kind))return null;
  const out={commandId:v.commandId,patientId:v.patientId,kind:v.kind};
  if(v.code!==undefined&&v.code!==null){if(typeof v.code!=="string"||!CODE.test(v.code))return null;out.code=v.code;}
  if(v.note!==undefined&&v.note!==null){if(typeof v.note!=="string")return null;const n=v.note.trim();if(!n||n.length>2000||CONTROL.test(n))return null;out.note=n;}
  // V1169: who receives, the mortuary seal, and the minutes until the next observation review; clinical-core checks them against the kind.
  for(const [k,max] of [["party",160],["sealNumber",60]])if(v[k]!==undefined&&v[k]!==null){if(typeof v[k]!=="string")return null;const x=v[k].trim();if(!x||x.length>max||/[\u0000-\u001f\u007f]/.test(x))return null;out[k]=x;}
  if(v.dueMinutes!==undefined&&v.dueMinutes!==null){if(!Number.isInteger(v.dueMinutes)||v.dueMinutes<1||v.dueMinutes>1440)return null;out.dueMinutes=v.dueMinutes;}
  return out;
 }
 if(action==="settings"){
  const base=Object.keys(v).filter(k=>k!=="preAlertMaxMinutes"&&k!=="twoPerson"&&k!=="observationReviewMinutes").sort().join(",");
  if(base!=="arrivalModes,commandId,commonConcerns,expectedVersion,observationBeds,reason")return null;
  if(v.preAlertMaxMinutes!==undefined&&(!Number.isInteger(v.preAlertMaxMinutes)||v.preAlertMaxMinutes<1||v.preAlertMaxMinutes>1440))return null;
  if(v.twoPerson!==undefined&&typeof v.twoPerson!=="boolean")return null;
  if(v.observationReviewMinutes!==undefined&&(!Number.isInteger(v.observationReviewMinutes)||v.observationReviewMinutes<5||v.observationReviewMinutes>1440))return null;
  if(!Number.isSafeInteger(v.expectedVersion)||v.expectedVersion<0||typeof v.reason!=="string"||!/^[A-Z][A-Z0-9_]{2,63}$/.test(v.reason))return null;
  if(!lines(v.observationBeds,60,x=>CODE.test(x))||!lines(v.arrivalModes,30,x=>CODE.test(x))||v.arrivalModes===""||!lines(v.commonConcerns,60,x=>x.trim()===x&&x.length>=1&&x.length<=120&&!CONTROL.test(x)))return null;
  return {commandId:v.commandId,expectedVersion:v.expectedVersion,observationBeds:v.observationBeds,arrivalModes:v.arrivalModes,commonConcerns:v.commonConcerns,reason:v.reason,
   ...(v.preAlertMaxMinutes!==undefined?{preAlertMaxMinutes:v.preAlertMaxMinutes}:{}),...(v.twoPerson!==undefined?{twoPerson:v.twoPerson}:{}),...(v.observationReviewMinutes!==undefined?{observationReviewMinutes:v.observationReviewMinutes}:{})};
 }
 if(action==="decision"){
  if(Object.keys(v).sort().join(",")!=="commandId,decision"||(v.decision!=="APPROVED"&&v.decision!=="REJECTED"))return null;
  return {commandId:v.commandId,decision:v.decision};
 }
 return null;
}

async function readBounded(request,max){
 if(!request.body)return null;
 const reader=request.body.getReader(),chunks=[];let size=0;
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>max){await reader.cancel();return null;}chunks.push(r.value);}}
 catch{return null;}finally{reader.releaseLock();}
 const all=new Uint8Array(size);let o=0;for(const c of chunks){all.set(c,o);o+=c.length;}
 try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));}catch{return null;}
}

/** Reads or adds the events of an emergency case. A write needs the right origin, CSRF and a known body before the right is checked. */
export async function caseEvents(request,segments,options={}){
 const env=options.env??process.env;
 const route=caseEventsUpstream(request.method,segments,new URL(request.url).search.slice(1));
 if(!route)return reject(request.method==="GET"||request.method==="POST"?404:405,request.method==="GET"||request.method==="POST"?"not_found":"method_not_allowed");
 let body=null;
 if(route.write){
  let web;
  try{web=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??new URL(request.url).origin).origin;}catch{return reject(503,"web_origin_not_configured");}
  if(request.headers.get("origin")!==web)return reject(403,"origin_denied");
  if(!csrfMatches(request))return reject(403,"csrf_denied");
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
  body=parseCaseEventCommand(route.action,await readBounded(request,16384));
  if(!body)return reject(400,"invalid_request");
 }
 // An outcome can be confirmed by a person who holds only triage:confirm_outcome; clinical-core decides, so here reading the board is enough.
 const capability=route.action==="event"&&body?.kind==="OUTCOME_CONFIRMED"?"triage:read":route.capability;
 const scope=await admission(request,{...options,capability});
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,route.path,scope.staff.bearer,scope.fetcher,
  route.write?{method:"POST",body,maxBytes:262144,acceptStatus:[200,201,202],passthroughStatuses:[400],refusalCodes:REFUSALS}:{method:"GET",maxBytes:2097152});
 if(r.code)return reject(r.status,r.code);
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:r.status===400?400:503,r.status===400?"invalid_request":r.status===404?"not_found":r.status===401?"authentication_required":"emergency_unavailable");
 return ok(r.body);
}
