/**
 * Browser route to the production encounter provisioning command (POST /api/v1/clinical/patients/{patientId}/encounters/{encounterId}/provision).
 * Same-origin, CSRF-bound, empty body; scope comes only from the verified staff session and the service stays authoritative for encounter.provision and M32 evidence.
 */
import {admission,safeFetch,validUuid,reject,ok} from "./clinical-cell.mjs";
const CSRF_COOKIE="__Host-synq_ops_csrf";

function csrfMatches(request){
 const cookies=(request.headers.get("cookie")||"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(CSRF_COOKIE+"="));
 const header=request.headers.get("x-synq-ops-csrf");
 return cookies.length===1&&!!header&&cookies[0].slice(CSRF_COOKIE.length+1)===header&&header.length>=32;
}
export async function writeEncounterProvisioning(request,patientId,encounterId,options={}){
 const env=options.env??process.env;
 if(!validUuid(patientId)||!validUuid(encounterId)||patientId!==patientId.toLowerCase()||encounterId!==encounterId.toLowerCase())return reject(400,"invalid_request");
 const expected=env.SYNQORIA_WEB_PUBLIC_ORIGIN;
 if(typeof expected!=="string"||!expected)return reject(503,"web_origin_not_configured");
 if(request.headers.get("origin")!==expected)return reject(403,"origin_denied");
 if(!csrfMatches(request))return reject(403,"csrf_denied");
 const scope=await admission(request,{...options,capability:"encounter.provision",additionalCapabilities:["patient:view"]});
 if(scope.error)return scope.error;
 const path="/api/v1/clinical/patients/"+patientId+"/encounters/"+encounterId+"/provision";
 const r=await safeFetch(scope.origin,path,scope.staff.bearer,scope.fetcher,{method:"POST",noContentType:true,acceptStatuses:[201],passthroughStatuses:[409]});
 if(r.status===409)return reject(409,"state_conflict");
 if(r.status!==200||r.body?.provisioned!==true||Object.keys(r.body).length!==1)return reject(r.status===401?401:r.status===404?404:503,"provisioning_unavailable");
 return ok({provisioned:true,patientId,encounterId,facilityId:scope.staff.facilityId});
}
