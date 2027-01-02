/** M20 browser BFF. Every route and query key is allow-listed. Payer settings (create, rules, status) are reachable only for the M20-S01 settings form; the service
 * enforces m20:configure / m20:payer_activate, refuses rule changes on a payer in use and needs a second person to put it back in use. */
const uuid="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
export const CLAIM_STATUSES=["DRAFT","VALIDATED","SUBMITTED","ADJUDICATED","APPEALED","SETTLED","CANCELLED"];
export const AUTH_STATUSES=["DRAFT","SUBMITTED","APPROVED","DENIED","EXPIRED","CANCELLED"];
const reads=new RegExp("^(rules|terms|eligibility|authorization|auth-history|claim|claim-history|merge-check)/"+uuid+"$");
// coverage-desk: what the registration desk needs to record a cover (setting reception_records_cover, right m20:cover_record_desk).
const plainReads=new Set(["coverage-desk","payers","coverages","eligibility","authorizations","claims","claim-writeoffs"]);
/** Drawn registers of drawing 17 (V537): the list of one screen, the steps of one case, a new case, a drawn step. */
const registerRead=new RegExp("^(register-settings|registers/(eligibility|preauth|tracking|claims|submissions|appeals)|register-steps/"+uuid+")$");
const registerWrite=new RegExp("^(register-create|register-setting-propose|register-step/"+uuid+"|register-setting-decision/"+uuid+")$");
const idWrites=new RegExp("^(payer-status|payer-refuse|rule-add|rule-retire|rule-review|terms-propose|terms-decision|auth-submit|auth-decision|claim-revise|claim-validate|claim-submit|claim-cancel|claim-writeoff|claim-writeoff-decision|adjudication|adjudication-confirm|adjudication-refuse|appeal|appeal-decision|settlement|coverage-end)/"+uuid+"$");
const closeWrite=new RegExp("^auth-close/"+uuid+"/(cancel|expire)$");
const plainWrites=new Set(["payer-create","coverage-create","eligibility-record","auth-create","claim-prepare"]);
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=3&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function policy(method:"GET"|"POST",route:string){
 return method==="GET"?plainReads.has(route)||reads.test(route)||registerRead.test(route):plainWrites.has(route)||idWrites.test(route)||closeWrite.test(route)||registerWrite.test(route);
}
const base="/api/v1/insurance";
const postMap:Record<string,string>={"payer-status":"/payers/#/status","payer-refuse":"/payers/#/refuse","rule-add":"/payers/#/rules","rule-retire":"/rules/#/retire","rule-review":"/rules/#/review","terms-propose":"/payers/#/terms","terms-decision":"/term-proposals/#/decision","auth-submit":"/authorizations/#/submit","auth-decision":"/authorizations/#/decision","claim-revise":"/claims/#/revise",
 "claim-validate":"/claims/#/validate","claim-submit":"/claims/#/submit","claim-cancel":"/claims/#/cancel","claim-writeoff":"/claims/#/write-off","claim-writeoff-decision":"/claim-write-offs/#/decision","coverage-end":"/coverages/#/end",
 "appeal":"/claims/#/appeals","settlement":"/claims/#/settlement","adjudication":"/claims/#/adjudications",
 "adjudication-confirm":"/adjudications/#/confirm","adjudication-refuse":"/adjudications/#/refuse","appeal-decision":"/appeals/#/decision"};
const getMap:Record<string,string>={"rules":"/payers/#/rules","terms":"/payers/#/terms","eligibility":"/coverages/#/eligibility","authorization":"/authorizations/#",
 "auth-history":"/authorizations/#/history","claim":"/claims/#","claim-history":"/claims/#/history",
 // What a patient record still holds before a merge closes it (contract medicuria-merge-check-v1); numbers only.
 "merge-check":"/merge-check/#"};
/** The address of an insurance route in the insurance service, or null for a route it does not know. */
export function upstreamRoute(route:string):string|null{
 if(["payers","coverages","eligibility","authorizations","claims"].includes(route))return base+"/"+route;
 const plain:Record<string,string>={"payer-create":"/payers","coverage-create":"/coverages","eligibility-record":"/eligibility","auth-create":"/authorizations","claim-prepare":"/claims"};
 if(plain[route])return base+plain[route];
 if(route==="claim-writeoffs")return base+"/claim-write-offs";
 if(route==="coverage-desk")return base+"/coverages/desk";
 if(route==="register-create")return base+"/registers/cases";
 if(route==="register-settings")return base+"/registers/settings";
 if(route==="register-setting-propose")return base+"/registers/settings/proposals";
 const regDecision=route.match(new RegExp("^register-setting-decision/("+uuid+")$"));
 if(regDecision)return base+"/registers/settings/proposals/"+regDecision[1]+"/decision";
 const reg=route.match(registerRead);
 if(reg)return route.startsWith("registers/")?base+"/"+route:base+"/registers/cases/"+route.slice("register-steps/".length)+"/steps";
 const regStep=route.match(new RegExp("^register-step/("+uuid+")$"));
 if(regStep)return base+"/registers/cases/"+regStep[1]+"/step";
 let m=route.match(new RegExp("^auth-close/("+uuid+")/(cancel|expire)$"));
 if(m)return base+"/authorizations/"+m[1]+"/"+m[2];
 m=route.match(new RegExp("^([a-z-]+)/("+uuid+")$"));
 if(!m)return null;
 if(getMap[m[1]])return base+getMap[m[1]].replace("#",m[2]);
 if(postMap[m[1]])return base+postMap[m[1]].replace("#",m[2]);
 return null;
}
const ALLOWED_GET=new Set(["limit","offset","status","patientRef"]);
/** The question a browser may send with an insurance route, or null to refuse it. A command carries none. */
export function scopedQuery(method:"GET"|"POST",search:URLSearchParams){
 if(method==="POST")return search.size===0?new URLSearchParams():null;
 const keys=[...search.keys()];
 if(keys.some(k=>!ALLOWED_GET.has(k))||new Set(keys).size!==keys.length)return null;
 const out=new URLSearchParams();
 if(search.has("limit")){
  const v=search.get("limit")!;
  if(!/^\d{1,3}$/.test(v)||Number(v)<1||Number(v)>100)return null;
  out.set("limit",v);
 }
 // The next part of a list read in parts (claims): a whole number of rows to skip, as far as the service reads.
 if(search.has("offset")){
  const v=search.get("offset")!;
  if(!/^\d{1,6}$/.test(v)||Number(v)>100000)return null;
  out.set("offset",v);
 }
 if(search.has("status")){
  const v=search.get("status")!;
  if(!CLAIM_STATUSES.includes(v)&&!AUTH_STATUSES.includes(v))return null;
  out.set("status",v);
 }
 if(search.has("patientRef")){
  const v=search.get("patientRef")!;
  if(!new RegExp("^"+uuid+"$").test(v))return null;
  out.set("patientRef",v);
 }
 return out;
}
