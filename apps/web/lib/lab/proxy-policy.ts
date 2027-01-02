/**
 * M11 laboratory browser BFF policy (GATED BUILD, Issue #71: DO NOT ENABLE until the independent sign-off).
 * Documented routes only, canonical lower-case ids, no query parameters, no scope from the browser. The module is DARK by default: it answers
 * 503 module_not_authorized unless BOTH MEDICURIA_M11_ENABLED=true and a well-formed MEDICURIA_M11_AUTHORIZATION_REF are set, and 503 cell_not_integrated
 * until a trusted clinical cell origin is configured. The routes mirror contracts/openapi/medicuria-m11-laboratory-v1.json under /api/v1/clinical/lab.
 */
const U="[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const K="[A-Z_]{4,30}";
/** Two hospital days, yyyy-MM-dd_yyyy-MM-dd (the From and To of the reports). */
const RANGE="[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{4}-[0-9]{2}-[0-9]{2}";
const GET_ROUTES:RegExp[]=[
 new RegExp("^config/"+K+"$"),
 new RegExp("^orders$"),
 new RegExp("^orders/status/"+K+"$"),
 new RegExp("^patients/"+U+"/orders$"),
 new RegExp("^orders/"+U+"$"),
 new RegExp("^orders/"+U+"/results$"),
 new RegExp("^orders/"+U+"/reports$"),
 new RegExp("^orders/"+U+"/critical$"),
 new RegExp("^results/"+U+"$"),
 new RegExp("^worklist$"),
 new RegExp("^expected-results(?:/(?:overdue|assigned|offered))?(?:/after/"+U+")?$"),
 new RegExp("^critical$"),
 new RegExp("^critical/open$"),
 new RegExp("^critical/sweep/last$"),
 new RegExp("^order-flow-settings$"),
 new RegExp("^qc-runs$"),
 new RegExp("^analyzers$"),
 // GET only: the analyser results waiting for review (read-only). POSTing a submission stays server-to-server (PA-14).
 new RegExp("^results/submissions$"),
 // What waits for a second person, with values and corrections (V1167).
 new RegExp("^results/pending$"),
 // The first result of up to 20 orders in one read, for the short lists of the home.
 new RegExp("^results/first/"+U+"(?:,"+U+"){0,19}$"),
 new RegExp("^reports/(?:today|week|month)$"),
 new RegExp("^lab-settings$"),
 // Send-outs to outside laboratories (V620).
 new RegExp("^outside-labs$"),
 new RegExp("^sendouts$"),
 // V1178 and V1179: chosen dates and section, dashboard tiles, control plan, tasks, proposals to retire, analyser messages without a known sample.
 new RegExp("^reports/range/"+RANGE+"(?:/[A-Za-z0-9_-]{1,64})?$"),
 new RegExp("^day-figures$"),
 new RegExp("^qc-summary$"),
 new RegExp("^tasks$"),
 new RegExp("^config/retirements$"),
 new RegExp("^config/standard-critical-limits$"),
 new RegExp("^analyser-(?:messages|connections)$"),
];
const POST_ROUTES:RegExp[]=[
 new RegExp("^config/"+K+"$"),
 new RegExp("^config/versions/"+U+"/(review|retire)$"),
 new RegExp("^order-flow-settings$"),
 new RegExp("^orders$"),
 new RegExp("^orders/"+U+"/(accept|cancel|report|call|return)$"),
 new RegExp("^specimens/"+U+"/(collect|receive|reject|results|close)$"),
 // results/submissions is the analyser/LIS server-to-server contract: never reachable from a browser (audit PA-14).
 new RegExp("^results/"+U+"/(supersede|verifications|amendments|accept|critical)$"),
 new RegExp("^critical/"+U+"/(attempts|acknowledge)$"),
 new RegExp("^critical/sweep$"),
 new RegExp("^expected-results/"+U+"/(plan|offer|accept|decline|chase)$"),
 new RegExp("^reports/"+U+"/(amendments|acknowledge)$"),
 new RegExp("^qc-runs$"),
 new RegExp("^qc-levels/retire$"),
 new RegExp("^analyzers$"),
 new RegExp("^analyzers/"+U+"/(fault|service|return)$"),
 new RegExp("^lab-settings$"),
 new RegExp("^outside-labs$"),
 new RegExp("^outside-labs/"+U+"/(approve|retire)$"),
 new RegExp("^sendouts$"),
 new RegExp("^sendouts/"+U+"/(dispatch|result|review|return|cancel)$"),
 new RegExp("^config/versions/"+U+"/retirement$"),
 new RegExp("^config/retirements/"+U+"/review$"),
 new RegExp("^analyser-messages/"+U+"/(match|reject)$"),
 new RegExp("^qc-plan$"),
 new RegExp("^tasks$"),
 new RegExp("^tasks/"+U+"/(assign|progress)$"),
];
export const LAB_UPSTREAM_BASE="/api/v1/clinical/lab/";
export const LAB_GET_ROUTE_COUNT=GET_ROUTES.length;
export const LAB_POST_ROUTE_COUNT=POST_ROUTES.length;
const REF=/^[A-Za-z0-9][A-Za-z0-9:/_.-]{5,255}$/;
export type LabModuleState="enabled"|"module_not_authorized";
/** Both settings are required; the literal string "true" only. Read on every request so revoking the reference closes the module without a restart. */
export function labModuleState(env:Record<string,string|undefined>):LabModuleState{
 return env.MEDICURIA_M11_ENABLED==="true"&&typeof env.MEDICURIA_M11_AUTHORIZATION_REF==="string"&&REF.test(env.MEDICURIA_M11_AUTHORIZATION_REF)?"enabled":"module_not_authorized";
}
/** Two to 20 order numbers with commas between them (results/first/...): longer than any other part of an address. */
const ORDER_LIST=new RegExp("^"+U+"(?:,"+U+"){1,19}$");
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=4&&
  parts.every(x=>typeof x==="string"&&(x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x)||ORDER_LIST.test(x)));
}
export function policy(method:"GET"|"POST",route:string){return (method==="GET"?GET_ROUTES:POST_ROUTES).some(r=>r.test(route));}
export function upstreamRoute(route:string){return LAB_UPSTREAM_BASE+route;}
export function scopedQuery(_method:"GET"|"POST",search:URLSearchParams){return search.size===0?new URLSearchParams():null;}
