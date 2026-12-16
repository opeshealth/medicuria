/** M20 browser BFF. Every route and query key is allow-listed. Payer settings (create, rules, status) are reachable only for the M20-S01 settings form; the service
 * enforces m20:configure / m20:payer_activate, refuses rule changes on a payer in use and needs a second person to put it back in use. */
const uuid="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
export const CLAIM_STATUSES=["DRAFT","VALIDATED","SUBMITTED","ADJUDICATED","APPEALED","SETTLED","CANCELLED"];
export const AUTH_STATUSES=["DRAFT","SUBMITTED","APPROVED","DENIED","EXPIRED","CANCELLED"];
const reads=new RegExp("^(rules|eligibility|authorization|auth-history|claim|claim-history)/"+uuid+"$");
const plainReads=new Set(["payers","coverages","authorizations","claims"]);
const idWrites=new RegExp("^(payer-status|rule-add|rule-retire|auth-submit|auth-decision|claim-revise|claim-validate|claim-submit|claim-cancel|claim-writeoff|adjudication|adjudication-confirm|appeal|appeal-decision|settlement|coverage-end)/"+uuid+"$");
const closeWrite=new RegExp("^auth-close/"+uuid+"/(cancel|expire)$");
const plainWrites=new Set(["payer-create","coverage-create","eligibility-record","auth-create","claim-prepare"]);
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=3&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function policy(method:"GET"|"POST",route:string){
 return method==="GET"?plainReads.has(route)||reads.test(route):plainWrites.has(route)||idWrites.test(route)||closeWrite.test(route);
}
const base="/api/v1/insurance";
const postMap:Record<string,string>={"payer-status":"/payers/#/status","rule-add":"/payers/#/rules","rule-retire":"/rules/#/retire","auth-submit":"/authorizations/#/submit","auth-decision":"/authorizations/#/decision","claim-revise":"/claims/#/revise",
 "claim-validate":"/claims/#/validate","claim-submit":"/claims/#/submit","claim-cancel":"/claims/#/cancel","claim-writeoff":"/claims/#/write-off","coverage-end":"/coverages/#/end",
 "appeal":"/claims/#/appeals","settlement":"/claims/#/settlement","adjudication":"/claims/#/adjudications",
 "adjudication-confirm":"/adjudications/#/confirm","appeal-decision":"/appeals/#/decision"};
const getMap:Record<string,string>={"rules":"/payers/#/rules","eligibility":"/coverages/#/eligibility","authorization":"/authorizations/#",
 "auth-history":"/authorizations/#/history","claim":"/claims/#","claim-history":"/claims/#/history"};
export function upstreamRoute(route:string):string|null{
 if(["payers","coverages","authorizations","claims"].includes(route))return base+"/"+route;
 const plain:Record<string,string>={"payer-create":"/payers","coverage-create":"/coverages","eligibility-record":"/eligibility","auth-create":"/authorizations","claim-prepare":"/claims"};
 if(plain[route])return base+plain[route];
 let m=route.match(new RegExp("^auth-close/("+uuid+")/(cancel|expire)$"));
 if(m)return base+"/authorizations/"+m[1]+"/"+m[2];
 m=route.match(new RegExp("^([a-z-]+)/("+uuid+")$"));
 if(!m)return null;
 if(getMap[m[1]])return base+getMap[m[1]].replace("#",m[2]);
 if(postMap[m[1]])return base+postMap[m[1]].replace("#",m[2]);
 return null;
}
const ALLOWED_GET=new Set(["limit","status","patientRef"]);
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
