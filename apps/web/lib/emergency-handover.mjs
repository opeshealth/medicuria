/**
 * Emergency shift handover BFF (M03, clinical-core V640, contract contracts/openapi/medicuria-m03-emergency-shift-handover-v1.yaml).
 * A fixed route table in front of /api/v1/triage/emergency/handovers...: clinical-core decides capability, patient evidence, who may accept and
 * replays. This layer admits the staff session, checks origin and CSRF on writes, and passes only the allowlisted members.
 */
import {csrfMatches} from "./clinical-csrf.mjs";
import {admission,ok,reject,safeFetch,validUuid} from "./clinical-cell.mjs";

const BASE="/api/v1/triage/emergency/handovers";
const lower=id=>validUuid(id)&&id===id.toLowerCase();
const REFUSALS=["already_accepted","own_handover","command_id_reused","constraint_violation","conflict","serialization_conflict"];
const PAIRS=/^$|^[0-9a-f-]{36}:[0-9a-f-]{36}(?:,[0-9a-f-]{36}:[0-9a-f-]{36}){0,99}$/;

/** Browser segments (under /api/clinical/triage/emergency) to {path, write, action}, or null. */
export function handoverUpstream(method,segments,query){
 if(query)return null;
 const s=Array.isArray(segments)?segments:[];
 if(s[0]!=="handovers")return null;
 if(s.length===1)return method==="GET"?{path:BASE,write:false}:method==="POST"?{path:BASE,write:true,action:"write"}:null;
 if(!lower(s[1]))return null;
 if(s.length===2&&method==="GET")return {path:BASE+"/"+s[1],write:false};
 if(s.length===3&&s[2]==="accept"&&method==="POST")return {path:BASE+"/"+s[1]+"/accept",write:true,action:"accept"};
 return null;
}

/** The allowlisted body of a write, or null. */
export function parseHandoverCommand(action,v){
 if(!v||typeof v!=="object"||Array.isArray(v)||!lower(v.commandId))return null;
 const keys=Object.keys(v).sort().join(",");
 if(action==="write"){
  if(keys!=="commandId,message,patients"||typeof v.message!=="string"||typeof v.patients!=="string"||!PAIRS.test(v.patients))return null;
  const message=v.message.trim();
  if(!message||message.length>4000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(message))return null;
  if(v.patients&&!v.patients.split(",").every(p=>lower(p.slice(0,36))&&lower(p.slice(37))))return null;
  return {commandId:v.commandId,message,patients:v.patients};
 }
 if(action==="accept"){
  if(keys!=="commandId")return null;
  return {commandId:v.commandId};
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

/** Reads or writes the handover of an emergency case. Reading needs triage:read, writing triage:assess, the right origin and CSRF. */
export async function handover(request,segments,options={}){
 const env=options.env??process.env;
 const route=handoverUpstream(request.method,segments,new URL(request.url).search.slice(1));
 if(!route)return reject(request.method==="GET"||request.method==="POST"?404:405,request.method==="GET"||request.method==="POST"?"not_found":"method_not_allowed");
 let body=null;
 if(route.write){
  let web;
  try{web=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??new URL(request.url).origin).origin;}catch{return reject(503,"web_origin_not_configured");}
  if(request.headers.get("origin")!==web)return reject(403,"origin_denied");
  if(!csrfMatches(request))return reject(403,"csrf_denied");
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
  body=parseHandoverCommand(route.action,await readBounded(request,32768));
  if(!body)return reject(400,"invalid_request");
 }
 const scope=await admission(request,{...options,capability:route.write?"triage:assess":"triage:read"});
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,route.path,scope.staff.bearer,scope.fetcher,
  route.write?{method:"POST",body,maxBytes:262144,acceptStatus:[200,201],passthroughStatuses:[400],refusalCodes:REFUSALS}:{method:"GET",maxBytes:1048576});
 if(r.code)return reject(r.status,r.code);
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:r.status===400?400:503,r.status===400?"invalid_request":r.status===404?"not_found":r.status===401?"authentication_required":"handover_unavailable");
 return ok(r.body);
}
