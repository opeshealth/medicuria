/**
 * BFF for the doctor's view of the whole registered patient (owner flow 2026-12-09, step 5). Read only, one fixed route per shape:
 *   GET /api/clinical/triage/consultation-patient/entry/{entryId}          -> /api/v1/triage/consultation-patients/{entryId}
 *   GET /api/clinical/triage/consultation-patient/encounter/{encounterId}  -> /api/v1/triage/consultation-patients/encounter/{encounterId}
 * Only identifiers travel in the path; no query is accepted, so no name, birth date or contact can ever be put in a URL. clinical-core decides the
 * capability, the consultation point, the care scope and the evidence, and audits the read; this layer admits the staff session and forwards
 * nothing else. Answers are no-store.
 */
import {admission,ok,reject,safeFetch,validUuid} from "./clinical-cell.mjs";

/** The browser path to the one clinical-core path it may reach, or null. Exported for the route test. */
export function upstream(method,segments,query){
 if(method!=="GET"||query||!Array.isArray(segments)||segments.length!==2)return null;
 const [kind,id]=segments;
 if(!validUuid(id)||id!==id.toLowerCase())return null;
 if(kind==="entry")return "/api/v1/triage/consultation-patients/"+id;
 if(kind==="encounter")return "/api/v1/triage/consultation-patients/encounter/"+id;
 return null;
}

export async function consultationPatient(request,segments,options={}){
 if(request.method!=="GET")return reject(405,"method_not_allowed");
 const path=upstream(request.method,segments,new URL(request.url).search.slice(1));
 if(!path)return reject(404,"not_found");
 const scope=await admission(request,{...options,capability:"facility:view"});
 if(scope.error)return scope.error;
 const result=await safeFetch(scope.origin,path,scope.staff.bearer,scope.fetcher,{method:"GET",maxBytes:65536,acceptStatuses:[200]});
 if(result.status!==200)return reject(result.status,result.code??(result.status===401?"authentication_required":result.status===403?"permission_denied":result.status===404?"not_found":"patient_summary_unavailable"));
 return ok(result.body);
}
