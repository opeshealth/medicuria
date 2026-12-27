/** M16 browser never receives authority-proof minting, source clinical exports or cross-cell routes. Every route and query key is allow-listed; nothing is passed through. */
const uuid="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
export const STATUSES=["DRAFT","AUTHORIZED","SENT","ACCEPTED","REJECTED","TRANSFERRED","ATTENDED","CLOSED","CANCELLED","WITHDRAWN"];
const reads=new RegExp("^(detail|history|links|escalations|notices)/"+uuid+"$");
const action=new RegExp("^action/"+uuid+"/(authorize|send|accept|reject|reopen|transfer|attend|close|close-outside|cancel|withdraw)$");
const reconciliation=new RegExp("^reconcile/"+uuid+"$");
const writes=new RegExp("^(link|escalate|ack|notice)/"+uuid+"$");
// M16-S02 authority evidence: list and record requests, then a different person's issue/reject decision or a revocation. The evidence
// settings are read here (PA-07), proposed, and approved or rejected by a different person (PA-05; the service refuses the proposer).
// Signing is not proxied.
const evidenceList="evidence/requests";
const evidenceSettings="evidence/settings";
const evidenceAction=new RegExp("^evidence/requests/"+uuid+"/(decision|revocation)$");
const evidenceSettingWrite=/^evidence\/settings\/(?:issuers|max_validity_days)(?:\/[1-9][0-9]{0,8}\/decision)?$/;
export const EVIDENCE_STATES=["PENDING","ISSUED","REJECTED","REVOKED"];
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&(parts.length<=3||(parts.length<=5&&parts[0]==="evidence"))&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
/** Drawn registers of drawing 17 (V500): one screen's list, one case's steps, a new case, a drawn step. */
/** What a record holds before a merge closes it (m16:merge_check). */
const mergeCheck=new RegExp("^merge-check/"+uuid+"$");
const registerRead=new RegExp("^(hospitals|register-settings|registers/(rworklist|rprep|raccept|rhandover|rfollow)|register-steps/"+uuid+")$");
const registerWrite=new RegExp("^(hospital-add|hospital-change/"+uuid+"|register-create|register-setting-propose|register-step/"+uuid+"|register-setting-decision/"+uuid+")$");
export function policy(method:"GET"|"POST",route:string){
 if(method==="GET"?registerRead.test(route):registerWrite.test(route))return true;
 return method==="GET"?route==="list"||route==="page"||mergeCheck.test(route)||route==="my-totals"||route==="received"||route===evidenceList||route===evidenceSettings||reads.test(route):
   route==="create"||reconciliation.test(route)||route===evidenceList||evidenceAction.test(route)||evidenceSettingWrite.test(route)||action.test(route)||writes.test(route);
}
const suffixes:Record<string,string>={detail:"",history:"/history",links:"/links",escalations:"/escalations",link:"/links",escalate:"/escalations",notices:"/notices",notice:"/notices"};
/** The address of a referral route in the referral service, or null for a route it does not know. */
export function upstreamRoute(route:string){
 if(mergeCheck.test(route))return "/api/v1/referrals/"+route;
 const base="/api/v1/referrals";
 if(route==="list"||route==="create")return base;
 // The hospitals patients are referred to (V568): read and add by who refers, corrected by the administrator (the service checks).
 if(route==="hospitals"||route==="hospital-add")return base+"/registers/hospitals";
 if(route.startsWith("hospital-change/")&&registerWrite.test(route))return base+"/registers/hospitals/"+route.slice("hospital-change/".length);
 if(route==="register-create")return base+"/registers/cases";
 if(route==="register-settings")return base+"/registers/settings";
 if(route==="register-setting-propose")return base+"/registers/settings/proposals";
 const regDecision=route.match(new RegExp("^register-setting-decision/("+uuid+")$"));
 if(regDecision)return base+"/registers/settings/proposals/"+regDecision[1]+"/decision";
 if(route.startsWith("registers/")&&registerRead.test(route))return base+"/"+route;
 const reg=route.match(new RegExp("^register-(steps|step)/("+uuid+")$"));
 if(reg)return base+"/registers/cases/"+reg[2]+"/"+reg[1];
 if(reconciliation.test(route))return base+"/commands/"+route.slice("reconcile/".length)+"/reconcile";
 if(route==="page")return base+"/page";
 // Referrals other facilities sent to this one (V100 received_read), m16:read.
 if(route==="received")return base+"/received";
 // 19 Dec: the caller's own referral count for a period (My reports)
 if(route==="my-totals")return base+"/my-totals";
 if(route===evidenceList||route===evidenceSettings||evidenceAction.test(route)||evidenceSettingWrite.test(route))return base+"/"+route;
 let m=route.match(new RegExp("^(detail|history|links|escalations|link|escalate|notices|notice)/("+uuid+")$"));
 if(m)return base+"/"+m[2]+suffixes[m[1]];
 m=route.match(new RegExp("^ack/("+uuid+")$"));
 if(m)return base+"/escalations/"+m[1]+"/acknowledge";
 m=route.match(new RegExp("^action/("+uuid+")/([a-z-]+)$"));
 return m?base+"/"+m[1]+"/"+m[2]:null;
}
// patient: one patient's referrals, for the page read only.
const ALLOWED_GET=new Set(["limit","status","after","patient"]);
/** The question a browser may send with a referral route, or null to refuse it. A command carries none. */
export function scopedQuery(method:"GET"|"POST",search:URLSearchParams,route?:string){
 if(method==="POST")return search.size===0?new URLSearchParams():null;
 if(route===evidenceSettings)return search.size===0?new URLSearchParams():null;
 if(route==="my-totals"){
  const keys=[...search.keys()];
  if(keys.length!==2||!keys.includes("from")||!keys.includes("to"))return null;
  const ok=(v:string|null)=>v!==null&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(v);
  return ok(search.get("from"))&&ok(search.get("to"))?new URLSearchParams({from:search.get("from")!,to:search.get("to")!}):null;
 }
 if(route===evidenceList){
  const keys=[...search.keys()];
  if(keys.some(k=>k!=="state")||keys.length>1)return null;
  const v=search.get("state");
  if(v!==null&&!EVIDENCE_STATES.includes(v))return null;
  return v===null?new URLSearchParams():new URLSearchParams({state:v});
 }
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
  if(!STATUSES.includes(v))return null;
  out.set("status",v);
 }
 if(search.has("patient")){
  const v=search.get("patient")!;
  if(route!=="page"||!new RegExp("^"+uuid+"$","i").test(v))return null;
  out.set("patient",v.toLowerCase());
 }
 if(search.has("after")){
  const v=search.get("after")!;
  if(!/^[A-Za-z0-9_-]{20,120}$/.test(v))return null;
  out.set("after",v);
 }
 return out;
}
