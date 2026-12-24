/**
 * Emergency resuscitation record BFF (M03, clinical-core V531, contract contracts/openapi/medicuria-m03-emergency-resuscitation-v1.yaml).
 * A fixed route table in front of /api/v1/triage/emergency/...: clinical-core decides capability, patient evidence, episode order and replays.
 * This layer admits the staff session, checks origin and CSRF on writes, and passes only the allowlisted members. The team leader "self"
 * is the signed-in staff member (the session's own actor id); no other scope is read from the browser.
 */
import {csrfMatches} from "./clinical-csrf.mjs";
import {admission,ok,reject,safeFetch,validUuid} from "./clinical-cell.mjs";

const BASE="/api/v1/triage/emergency";
export const ENTRY_KINDS=Object.freeze(["AIRWAY","BREATHING","CIRCULATION","MEDICINE_GIVEN","READING","OTHER"]);
export const RESULTS=Object.freeze(["STABILISED","TRANSFERRED_THEATRE_OR_ICU","DIED"]);
const lower=id=>validUuid(id)&&id===id.toLowerCase();
const REFUSALS=["already_running","not_running","command_id_reused","constraint_violation","conflict","serialization_conflict"];

/** Browser segments (under /api/clinical/triage/emergency) to {path, write, action}, or null. */
export function resuscitationUpstream(method,segments,query){
 if(query)return null;
 const s=Array.isArray(segments)?segments:[];
 if(method==="GET"&&s.length===1&&s[0]==="resuscitations")return {path:BASE+"/resuscitations",write:false};
 if(s[0]!=="files"||!lower(s[1])||s[2]!=="resuscitation")return null;
 const base=BASE+"/files/"+s[1]+"/resuscitation";
 if(s.length===3)return method==="GET"?{path:base,write:false}:method==="POST"?{path:base,write:true,action:"start"}:null;
 if(s.length===4&&method==="POST"&&(s[3]==="entries"||s[3]==="end"))return {path:base+"/"+s[3],write:true,action:s[3]};
 return null;
}

/** The allowlisted body of a write, or null. leaderStaffId "self" is resolved by the caller to the session's actor. */
export function parseResuscitationCommand(action,v){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const keys=Object.keys(v).sort().join(",");
 if(!lower(v.commandId))return null;
 if(action==="start"){
  if(keys!=="commandId,leaderStaffId,patientId"||!lower(v.patientId)||!(v.leaderStaffId==="self"||lower(v.leaderStaffId)))return null;
  return {commandId:v.commandId,patientId:v.patientId,leaderStaffId:v.leaderStaffId};
 }
 if(action==="entries"){
  if(keys!=="commandId,kind,note"||!ENTRY_KINDS.includes(v.kind)||typeof v.note!=="string")return null;
  const note=v.note.trim();
  if(!note||note.length>1000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(note))return null;
  return {commandId:v.commandId,kind:v.kind,note};
 }
 if(action==="end"){
  if(keys!=="commandId,result"||!RESULTS.includes(v.result))return null;
  return {commandId:v.commandId,result:v.result};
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

/**
 * Reads or writes the resuscitation record. Reading needs triage:read, writing triage:assess, the right origin and CSRF. The leader
 * "self" is replaced by the signed-in person.
 */
export async function resuscitation(request,segments,options={}){
 const env=options.env??process.env;
 const route=resuscitationUpstream(request.method,segments,new URL(request.url).search.slice(1));
 if(!route)return reject(request.method==="GET"||request.method==="POST"?404:405,request.method==="GET"||request.method==="POST"?"not_found":"method_not_allowed");
 let body=null;
 if(route.write){
  let web;
  try{web=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??new URL(request.url).origin).origin;}catch{return reject(503,"web_origin_not_configured");}
  if(request.headers.get("origin")!==web)return reject(403,"origin_denied");
  if(!csrfMatches(request))return reject(403,"csrf_denied");
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
  body=parseResuscitationCommand(route.action,await readBounded(request,4096));
  if(!body)return reject(400,"invalid_request");
 }
 const scope=await admission(request,{...options,capability:route.write?"triage:assess":"triage:read"});
 if(scope.error)return scope.error;
 if(body&&body.leaderStaffId==="self")body={...body,leaderStaffId:scope.staff.actorId};
 const r=await safeFetch(scope.origin,route.path,scope.staff.bearer,scope.fetcher,
  route.write?{method:"POST",body,maxBytes:262144,acceptStatus:[200,201],passthroughStatuses:[400],refusalCodes:REFUSALS}:{method:"GET",maxBytes:1048576});
 if(r.code)return reject(r.status,r.code);
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:r.status===400?400:503,r.status===400?"invalid_request":r.status===404?"not_found":r.status===401?"authentication_required":"resuscitation_unavailable");
 return ok(r.body);
}
