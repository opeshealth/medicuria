/**
 * Calling patients (M03, clinical-core V490). The BFF in front of /api/v1/triage/queue-calls and the words a patient hears and reads.
 * A fixed route table: clinical-core decides capability, patient scope and evidence; this layer admits the staff session and checks origin and
 * CSRF on the one write (the door of a point is set through the consultation BFF, which already guards writes; see consultation-bff.mjs).
 * Privacy: the display carries a queue number and a door only. Nothing here shows a name.
 */
import {admission,ok,reject,safeFetch,validUuid} from "../clinical-cell.mjs";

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
 return null;
}

export async function queueCalls(request,segments,options={}){
 if(request.method!=="GET")return reject(405,"method_not_allowed");
 const path=queueCallsUpstream("GET",segments,new URL(request.url).search.slice(1));
 if(!path)return reject(404,"not_found");
 const scope=await admission(request,{...options,capability:"facility:view"});
 if(scope.error)return scope.error;
 const result=await safeFetch(scope.origin,path,scope.staff.bearer,scope.fetcher,{method:"GET",maxBytes:65536});
 if(result.status!==200)return reject(result.status,result.status===401?"authentication_required":result.status===404?"not_found":"queue_calls_unavailable");
 return ok(result.body);
}

/** Browser-safe readers and words, re-exported for server callers and tests. */
export {readDisplay,callText,speechText,toAnnounce,readPatientStatus} from "./queue-call-text.mjs";
