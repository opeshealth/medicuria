/**
 * Calling patients (M03, clinical-core V490). The BFF in front of /api/v1/triage/queue-calls and the words a patient hears and reads.
 * A fixed route table: clinical-core decides capability, patient scope and evidence; this layer admits the staff session and checks origin and
 * CSRF on the one write (the door of a point is set through the consultation BFF, which already guards writes; see consultation-bff.mjs).
 * Privacy: the display carries a queue number and a door only. Nothing here shows a name.
 */
import {admission,ok,reject,safeFetch,validUuid} from "../clinical-cell.mjs";
import {csrfMatches} from "../clinical-csrf.mjs";

const BASE="/api/v1/triage/queue-calls";
const lower=id=>validUuid(id)&&id===id.toLowerCase();

/** The browser path (segments under /api/clinical/triage/queue-calls) to the one clinical-core path it may reach, or null. GET only, no query. */
export function queueCallsUpstream(method,segments,query){
 if(method!=="GET"||query)return null;
 const [area,id,tail,...rest]=Array.isArray(segments)?segments:[];
 if(rest.length)return null;
 if(area==="display"&&lower(id)&&tail===undefined)return BASE+"/display/"+id;
 if(area==="patients"&&lower(id)&&tail===undefined)return BASE+"/patients/"+id;
 if(area==="subjects"&&lower(id)&&tail==="history")return BASE+"/subjects/"+id+"/history";
 if(area==="points"&&id===undefined)return BASE+"/points";
 // The waiting-room display setting (V1154, m03.queueDisplay.earlierCount): read here; written through queueCalls POST below.
 if(area==="display-settings"&&id===undefined)return BASE+"/display-settings";
 return null;
}

/** The display-setting write: exactly {commandId, expectedVersion, earlierCount 0-20, reasonCode}, as QueueCallHttpHandler expects; else null. */
export function parseDisplaySettings(v){
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).sort().join(",")!=="commandId,earlierCount,expectedVersion,reasonCode")return null;
 if(!validUuid(v.commandId)||!Number.isSafeInteger(v.expectedVersion)||v.expectedVersion<0||!Number.isInteger(v.earlierCount)||v.earlierCount<0||v.earlierCount>20
  ||typeof v.reasonCode!=="string"||!/^[A-Z][A-Z0-9_]{2,63}$/.test(v.reasonCode))return null;
 return {commandId:v.commandId,expectedVersion:v.expectedVersion,earlierCount:v.earlierCount,reasonCode:v.reasonCode};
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
 * POST /api/clinical/triage/queue-calls/display-settings, the only write here: same-origin, CSRF token, JSON, allowlisted body.
 * clinical-core checks consultation:manage, the version and the command replay.
 */
async function writeDisplaySettings(request,segments,options){
 const env=options.env??process.env;
 if(!(Array.isArray(segments)&&segments.length===1&&segments[0]==="display-settings")||new URL(request.url).search)return reject(404,"not_found");
 let web;
 try{web=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??new URL(request.url).origin).origin;}catch{return reject(503,"web_origin_not_configured");}
 if(request.headers.get("origin")!==web)return reject(403,"origin_denied");
 if(!csrfMatches(request))return reject(403,"csrf_denied");
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
 const body=parseDisplaySettings(await readBounded(request,1024));
 if(!body)return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"facility:view"});
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,BASE+"/display-settings",scope.staff.bearer,scope.fetcher,
  {method:"POST",body,maxBytes:4096,acceptStatus:[200],passthroughStatuses:[400],refusalCodes:["stale_revision","conflict","serialization_conflict"]});
 if(r.code)return reject(r.status,r.code);
 if(r.status!==200)return reject(r.status===401?401:r.status===403?403:r.status===400?400:503,r.status===400?"invalid_request":r.status===403?"forbidden":r.status===401?"authentication_required":"queue_calls_unavailable");
 return ok(r.body);
}

export async function queueCalls(request,segments,options={}){
 if(request.method==="POST")return writeDisplaySettings(request,segments,options);
 if(request.method!=="GET")return reject(405,"method_not_allowed");
 const path=queueCallsUpstream("GET",segments,new URL(request.url).search.slice(1));
 if(!path)return reject(404,"not_found");
 const scope=await admission(request,{...options,capability:"facility:view"});
 if(scope.error)return scope.error;
 const result=await safeFetch(scope.origin,path,scope.staff.bearer,scope.fetcher,{method:"GET",maxBytes:65536});
 if(result.status!==200)return reject(result.status,result.status===401?"authentication_required":result.status===403?"forbidden":result.status===404?"not_found":"queue_calls_unavailable");
 return ok(result.body);
}

/** Browser-safe readers and words, re-exported for server callers and tests. */
export {readDisplay,callText,speechText,toAnnounce,readPatientStatus} from "./queue-call-text.mjs";
