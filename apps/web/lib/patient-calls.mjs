/**
 * Calls to patients BFF (M05, clinical-core V800, contract contracts/openapi/medicuria-m05-patient-calls-v1.json).
 * A fixed route table in front of /api/v1/triage/patient-calls...: clinical-core decides capability, patient scope and replays. This layer
 * admits the staff session, checks origin and CSRF on writes, and passes only the allowlisted members.
 */
import {csrfMatches} from "./clinical-csrf.mjs";
import {admission,ok,reject,safeFetch,validUuid} from "./clinical-cell.mjs";

const BASE="/api/v1/triage/patient-calls";
const lower=id=>validUuid(id)&&id===id.toLowerCase();
const REFUSALS=["command_id_reused","constraint_violation","conflict","serialization_conflict"];
const CONTROL=/[\u0000-\u001f\u007f]/;
export const CALL_OUTCOMES=["REACHED","NO_ANSWER","MESSAGE_LEFT","WRONG_NUMBER"];

/** Browser segments (under /api/clinical/triage/patient-calls) to {path, write}, or null. */
export function patientCallUpstream(method,segments,query){
 if(query)return null;
 const s=Array.isArray(segments)?segments:[];
 if(s.length===0)return method==="POST"?{path:BASE,write:true}:null;
 if(s.length===2&&s[0]==="patients"&&lower(s[1])&&method==="GET")return {path:BASE+"/patients/"+s[1],write:false};
 return null;
}

const optText=(v,max)=>{if(v===undefined)return undefined;if(typeof v!=="string")return null;const t=v.trim();if(!t)return undefined;return t.length>max||CONTROL.test(t)?null:t;};

/** The allowlisted body of a call record, or null. */
export function parsePatientCall(v){
 if(!v||typeof v!=="object"||Array.isArray(v)||!lower(v.commandId)||!lower(v.patientId)||!CALL_OUTCOMES.includes(v.outcome))return null;
 const allowed=new Set(["commandId","patientId","outcome","message","regarding","numberDialled"]);
 if(Object.keys(v).some(k=>!allowed.has(k)))return null;
 const message=optText(v.message,1000),regarding=optText(v.regarding,200),numberDialled=optText(v.numberDialled,40);
 if(message===null||regarding===null||numberDialled===null)return null;
 if(numberDialled!==undefined&&!/^[+0-9][0-9 ().-]{4,39}$/.test(numberDialled))return null;
 if(v.outcome==="REACHED"&&message===undefined)return null;
 const out={commandId:v.commandId,patientId:v.patientId,outcome:v.outcome};
 if(message!==undefined)out.message=message;
 if(regarding!==undefined)out.regarding=regarding;
 if(numberDialled!==undefined)out.numberDialled=numberDialled;
 return out;
}

async function readBounded(request,max){
 if(!request.body)return null;
 const reader=request.body.getReader(),chunks=[];let size=0;
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>max){await reader.cancel();return null;}chunks.push(r.value);}}
 catch{return null;}finally{reader.releaseLock();}
 const all=new Uint8Array(size);let o=0;for(const c of chunks){all.set(c,o);o+=c.length;}
 try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));}catch{return null;}
}

/** Reads or adds the phone calls made to a patient. Needs triage:read; a write also needs the right origin and CSRF. */
export async function patientCalls(request,segments,options={}){
 const env=options.env??process.env;
 const route=patientCallUpstream(request.method,segments,new URL(request.url).search.slice(1));
 if(!route)return reject(request.method==="GET"||request.method==="POST"?404:405,request.method==="GET"||request.method==="POST"?"not_found":"method_not_allowed");
 let body=null;
 if(route.write){
  let web;
  try{web=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??new URL(request.url).origin).origin;}catch{return reject(503,"web_origin_not_configured");}
  if(request.headers.get("origin")!==web)return reject(403,"origin_denied");
  if(!csrfMatches(request))return reject(403,"csrf_denied");
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
  body=parsePatientCall(await readBounded(request,8192));
  if(!body)return reject(400,"invalid_request");
 }
 const scope=await admission(request,{...options,capability:"triage:read"});
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,route.path,scope.staff.bearer,scope.fetcher,
  route.write?{method:"POST",body,maxBytes:65536,acceptStatus:[200,201],passthroughStatuses:[400],refusalCodes:REFUSALS}:{method:"GET",maxBytes:1048576});
 if(r.code)return reject(r.status,r.code);
 if(r.status!==200&&r.status!==201)return reject(r.status===401?401:r.status===403?403:r.status===404?404:r.status===400?400:503,r.status===400?"invalid_request":r.status===403?"permission_denied":r.status===404?"not_found":r.status===401?"authentication_required":"patient_calls_unavailable");
 return ok(r.body);
}
