/**
 * Ambulance pre-alerts BFF (M03, clinical-core V843, contract contracts/openapi/medicuria-m03-emergency-pre-alerts-v1.yaml).
 * A fixed route table in front of /api/v1/triage/emergency/pre-alerts...: clinical-core decides capability and replays. This layer admits
 * the staff session, checks origin and CSRF on writes, and passes only the allowlisted members.
 */
import {csrfMatches} from "./clinical-csrf.mjs";
import {admission,ok,reject,safeFetch,validUuid} from "./clinical-cell.mjs";

const BASE="/api/v1/triage/emergency/pre-alerts";
const lower=id=>validUuid(id)&&id===id.toLowerCase();
const REFUSALS=["already_closed","over_setting","command_id_reused","constraint_violation","conflict","serialization_conflict"];
const CONTROL=/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/;

/** Browser segments (under /api/clinical/triage/emergency) to {path, write, action}, or null. */
export function preAlertUpstream(method,segments,query){
 if(query)return null;
 const s=Array.isArray(segments)?segments:[];
 if(s[0]!=="pre-alerts")return null;
 if(s.length===1)return method==="GET"?{path:BASE,write:false}:method==="POST"?{path:BASE,write:true,action:"record"}:null;
 if(s.length===3&&lower(s[1])&&s[2]==="close"&&method==="POST")return {path:BASE+"/"+s[1]+"/close",write:true,action:"close"};
 return null;
}

/** The allowlisted body of a write, or null. */
export function parsePreAlertCommand(action,v){
 if(!v||typeof v!=="object"||Array.isArray(v)||!lower(v.commandId))return null;
 const keys=Object.keys(v).sort().join(",");
 if(action==="record"){
  if(keys!=="commandId,etaMinutes,from,what"||typeof v.what!=="string"||typeof v.from!=="string")return null;
  const what=v.what.trim(),from=v.from.trim();
  if(!what||what.length>1000||!from||from.length>200||CONTROL.test(what)||CONTROL.test(from))return null;
  if(!Number.isInteger(v.etaMinutes)||v.etaMinutes<0||v.etaMinutes>1440)return null;
  return {commandId:v.commandId,what,from,etaMinutes:v.etaMinutes};
 }
 if(action==="close"){
  if(keys!=="commandId,outcome"||(v.outcome!=="ARRIVED"&&v.outcome!=="CANCELLED"))return null;
  return {commandId:v.commandId,outcome:v.outcome};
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
 * Reads or writes the announcements of patients on their way. Reading needs triage:read, writing triage:intake, the right origin and
 * CSRF.
 */
export async function preAlerts(request,segments,options={}){
 const env=options.env??process.env;
 const route=preAlertUpstream(request.method,segments,new URL(request.url).search.slice(1));
 if(!route)return reject(request.method==="GET"||request.method==="POST"?404:405,request.method==="GET"||request.method==="POST"?"not_found":"method_not_allowed");
 let body=null;
 if(route.write){
  let web;
  try{web=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??new URL(request.url).origin).origin;}catch{return reject(503,"web_origin_not_configured");}
  if(request.headers.get("origin")!==web)return reject(403,"origin_denied");
  if(!csrfMatches(request))return reject(403,"csrf_denied");
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
  body=parsePreAlertCommand(route.action,await readBounded(request,8192));
  if(!body)return reject(400,"invalid_request");
 }
 const scope=await admission(request,{...options,capability:route.write?"triage:intake":"triage:read"});
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,route.path,scope.staff.bearer,scope.fetcher,
  route.write?{method:"POST",body,maxBytes:65536,acceptStatus:[200,201],passthroughStatuses:[400],refusalCodes:REFUSALS}:{method:"GET",maxBytes:1048576});
 if(r.code)return reject(r.status,r.code);
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:r.status===400?400:503,r.status===400?"invalid_request":r.status===404?"not_found":r.status===401?"authentication_required":"pre_alerts_unavailable");
 return ok(r.body);
}
