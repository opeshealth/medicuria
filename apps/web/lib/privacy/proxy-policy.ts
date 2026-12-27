/** M32 browser may reach only patient-consent governance routes, never upstream proof provisioning. */
const id="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89abAB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const CODE=/^[A-Z][A-Z0-9_]{1,63}$/;
const UUID=new RegExp("^"+id+"$");
/** Collections that can be listed (GET) and created (POST). */
export const COLLECTIONS=["directives","disclosures","cases","retention-policies","legal-holds","erasure-requests"] as const;
/** Create-only collections that accept POST without a record id. */
const creatable=["directives","disclosures","cases","retention-policies","legal-holds","erasure-requests"];
/** Allow-listed record transitions per collection. Nothing else may be POSTed. */
const transitions:Record<string,string[]>={
 directives:["verify","activate","revoke"],
 disclosures:["review"],
 cases:["close","breach"],
 "retention-policies":["activate","retire"],
 "legal-holds":["release"],
 "erasure-requests":["review","fulfil"]
};
// M32-S03 authority evidence: list and record requests, then a different person's issue/reject decision or a revocation. The evidence
// settings are read, proposed, and approved or rejected by a different person (PA-05/PA-07; the service refuses the proposer).
const evidenceAction=new RegExp("^evidence/requests/"+id+"/(?:decision|revocation)$");
const evidenceSettingWrite=/^evidence\/settings\/(?:issuers|max_validity_days)(?:\/[1-9][0-9]{0,8}\/decision)?$/;
export const EVIDENCE_STATES=["PENDING","ISSUED","REJECTED","REVOKED"];
export function safeSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&(parts.length<=3||(parts.length<=5&&parts[0]==="evidence"))&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
// Consent follow-ups (M32): list/raise, read/propose the due-hours setting, and close one by hand.
const followupClose=new RegExp("^consent-followups/"+id+"/close$");
// Which steps of the office need a second person (V013): read, change, and the second person's answer to switching one off.
const personRule=/^facility-settings\/[a-z][a-z0-9_]{2,59}(?:\/decision)?$/;
const breachRead=new RegExp("^cases/"+id+"/breach$");
/** Whether a browser may call this privacy route with this method. A route that is not listed is refused. */
export function isAllowed(method:"GET"|"POST",path:string){
 if(method==="GET"&&breachRead.test(path))return true;
 if(path==="consent-followups"||path==="consent-followups/settings")return true;
 // Consent for care: one patient's state, what the patient or relative said, and the facility settings.
 if(path==="care-consents"||path==="care-consents/settings")return true;
 if(method==="POST"&&followupClose.test(path))return true;
 if(path==="evidence/requests")return true;
 if(method==="GET"&&path==="facility-settings"||method==="POST"&&personRule.test(path))return true;
 if(method==="GET"&&path==="evidence/settings")return true;
 if(method==="POST"&&(evidenceAction.test(path)||evidenceSettingWrite.test(path)))return true;
 if(method==="GET")return (COLLECTIONS as readonly string[]).includes(path)||
  path==="authorization/evaluate"||path==="disclosure-accounting";
 if(creatable.includes(path)||path==="directives/expire-due"||path==="retention-policies/usual")return true;
 const parts=path.split("/");
 if(parts.length!==3||!UUID.test(parts[1]))return false;
 return (transitions[parts[0]]||[]).includes(parts[2]);
}
/** The question a browser may send with a privacy route, or null to refuse it. Each route has its own list of fields. */
export function safeQuery(path:string,search:URLSearchParams):URLSearchParams|null{
 const copy=new URLSearchParams();
 const keys=[...search.keys()];
 const unique=new Set(keys);
 if(unique.size!==keys.length)return null;
 const limit=(value:string|null)=>value!==null&&/^\d{1,3}$/.test(value)&&Number(value)>=1&&Number(value)<=100;
 const offset=(value:string|null)=>value!==null&&/^\d{1,6}$/.test(value)&&Number(value)<=100000;
 if(path==="evidence/requests"){
  if(keys.some(k=>k!=="state"))return null;
  const state=search.get("state");
  if(state!==null){if(!EVIDENCE_STATES.includes(state))return null;copy.set("state",state);}
 }else if(path==="authorization/evaluate"){
  if(keys.some(k=>!["subject","purpose","recipient","operation"].includes(k))||keys.length!==4)return null;
  const subject=search.get("subject");
  if(!subject||!UUID.test(subject))return null;
  copy.set("subject",subject);
  for(const key of ["purpose","recipient","operation"]){
   const value=search.get(key);
   if(!value||!CODE.test(value))return null;
   copy.set(key,value);
  }
 }else if(path==="disclosure-accounting"){
  if(keys.some(k=>!["subject","limit","offset"].includes(k)))return null;
  const subject=search.get("subject");
  if(!subject||!UUID.test(subject))return null;
  copy.set("subject",subject);
  if(search.has("limit")){if(!limit(search.get("limit")))return null;copy.set("limit",search.get("limit")!);}
  if(search.has("offset")){if(!offset(search.get("offset")))return null;copy.set("offset",search.get("offset")!);}
 }else if(path==="care-consents"){
  if(keys.some(k=>k!=="subjectRef"))return null;
  if(search.has("subjectRef")){const ref=search.get("subjectRef")!;if(!UUID.test(ref))return null;copy.set("subjectRef",ref);}
 }else if(path==="consent-followups"){
  // GET filters only; POST carries no query.
  if(keys.some(k=>!["status","overdueOnly","subjectRef","limit","offset"].includes(k)))return null;
  if(search.has("status")){const status=search.get("status")!;if(!CODE.test(status))return null;copy.set("status",status);}
  if(search.has("overdueOnly")){const o=search.get("overdueOnly")!;if(o!=="true"&&o!=="false")return null;copy.set("overdueOnly",o);}
  if(search.has("subjectRef")){const ref=search.get("subjectRef")!;if(!UUID.test(ref))return null;copy.set("subjectRef",ref);}
  if(search.has("limit")){if(!limit(search.get("limit")))return null;copy.set("limit",search.get("limit")!);}
  if(search.has("offset")){if(!offset(search.get("offset")))return null;copy.set("offset",search.get("offset")!);}
 }else if((COLLECTIONS as readonly string[]).includes(path)){
  // directives also take subjectRef (one patient's own directives, for the reception Consent cell); other collections do not.
  if(keys.some(k=>!["limit","offset","status",...(path==="directives"?["subjectRef"]:[])].includes(k)))return null;
  if(search.has("subjectRef")){const ref=search.get("subjectRef")!;if(!UUID.test(ref))return null;copy.set("subjectRef",ref);}
  if(search.has("limit")){if(!limit(search.get("limit")))return null;copy.set("limit",search.get("limit")!);}
  if(search.has("offset")){if(!offset(search.get("offset")))return null;copy.set("offset",search.get("offset")!);}
  if(search.has("status")){
   const status=search.get("status")!;
   if(!CODE.test(status))return null;
   copy.set("status",status);
  }
 }else if(keys.length)return null;
 return copy;
}
