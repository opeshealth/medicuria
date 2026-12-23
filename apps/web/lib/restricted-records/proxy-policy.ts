/**
 * Restricted records browser proxy policy (contracts/openapi/medicuria-clinical-restricted-records-v1.json, clinical-core V1332).
 * records and <patient>/openings: the privacy officer's lists; <patient>/mark sets or takes away the mark; <patient>/reasons says why a marked record is
 * opened; settings: whether a reason is asked and how long it holds. The service checks the right of each. No query, no scope from the browser.
 */
const U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const GET_ROUTES:RegExp[]=[/^records$/,/^settings$/,new RegExp("^"+U+"/openings$")];
const POST_ROUTES:RegExp[]=[/^settings$/,new RegExp("^"+U+"/(mark|reasons)$")];
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=2&&parts.every(x=>typeof x==="string"&&/^[a-z0-9-]{1,40}$/.test(x));
}
export function policy(method:"GET"|"POST",route:string){return (method==="GET"?GET_ROUTES:POST_ROUTES).some(r=>r.test(route));}
export function upstreamRoute(route:string):string|null{
 if(!policy("GET",route)&&!policy("POST",route))return null;
 return "/api/v1/clinical/restricted-records"+(route==="records"?"":"/"+route);
}
