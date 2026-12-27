/** M15 browser BFF allow-list. Every route and query key is explicit; nothing is passed through. No direct evidence or authority write is reachable from the browser:
 * authority rows (storage, screening, compatibility) are reachable only as proposals and decisions for the M15 settings form (V210), and a patient's grouping or
 * crossmatch only as a laboratory result that a second person must verify before the service writes the evidence row (V443). */
const uuid="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
export const STATES=["RECEIVED","QUARANTINED","AVAILABLE","RESERVED","ISSUED","ADMINISTERED","RETURNED","DISCARDED"];
const reads=new RegExp("^(unit|screening|transfusion|trace)/"+uuid+"$");
const writes=new RegExp("^action/"+uuid+"$");
const decision=new RegExp("^policy-decision/"+uuid+"$");
const labDecision=new RegExp("^lab-decision/"+uuid+"$");
/** Doctor blood requests (V600): list and send (m15:request), acknowledge or cancel. */
const requestDecision=new RegExp("^request-decision/"+uuid+"$");
/** Another doctor ended the stay: the bank is told, the request is not changed (m15:request). */
const requestStayEnded=new RegExp("^request-stay-ended/"+uuid+"$");
/** Emergency release of blood (V1334): a doctor signs with a reason; another person reviews it afterwards. */
const requestEmergency=new RegExp("^request-emergency-(release|review)/"+uuid+"$");
/** Blood donors and collection (V621): list (m15:read), register and step (m15:intake). */
const donorStep=new RegExp("^donor-step/"+uuid+"$");
/** M15 facility settings (donor limits): read (m15:read), propose a change (m15:configure), decide by another person (V656). The control panel changes every module at facility-settings/<key>. */
const settingChange=/^(?:facility-settings|setting)\/[a-z][a-z0-9_]{2,59}$/;
const settingDecision=new RegExp("^setting-decision/"+uuid+"$");
/** Correct details of a donor (V780): append-only correction with a reason (m15:intake). */
const donorCorrection=new RegExp("^donor-correction/"+uuid+"$");
/** What a record holds before a merge closes it (m15:merge_check, contract medicuria-merge-check-v1). */
const mergeCheck=new RegExp("^merge-check/"+uuid+"$");
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=2&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function policy(method:"GET"|"POST",route:string){
 return method==="GET"?mergeCheck.test(route)||route==="units"||route==="policy"||route==="policy-proposals"||route==="policy-rows"||route==="custody-receivers"||route==="lab-results"||route==="open-reactions"||route==="requests"||route==="request-options"||route==="donors"||route==="facility-settings"||reads.test(route)
  :route==="receive"||route==="policy-proposals"||route==="lab-results"||writes.test(route)||decision.test(route)||labDecision.test(route)||route==="requests"||requestDecision.test(route)||requestStayEnded.test(route)||requestEmergency.test(route)||route==="donors"||donorStep.test(route)||settingChange.test(route)||settingDecision.test(route)||donorCorrection.test(route);
}
export function upstreamRoute(route:string){
 const base="/api/v1/operations/M15";
 if(route==="units")return base+"/units";
 if(mergeCheck.test(route))return base+"/"+route;
 if(route==="policy")return base+"/policy-status";
 if(route==="receive")return base+"/units";
 if(route==="policy-proposals")return base+"/policy-proposals";
 if(route==="policy-rows")return base+"/policies";
 if(route==="custody-receivers")return base+"/custody-receivers";
 if(route==="lab-results")return base+"/lab-results";
 if(route==="open-reactions")return base+"/open-reactions";
 if(route==="requests")return base+"/requests";
 // The products, the largest number of units and the validity of a sample of this hospital (V1690).
 if(route==="request-options")return base+"/requests/options";
 if(route==="donors")return base+"/donors";
 if(route==="facility-settings")return base+"/facility-settings";
 const sc=route.match(/^(?:facility-settings|setting)\/([a-z][a-z0-9_]{2,59})$/);
 if(sc)return base+"/facility-settings/"+sc[1];
 const sd=route.match(new RegExp("^setting-decision/("+uuid+")$"));
 if(sd)return base+"/facility-settings/proposals/"+sd[1]+"/decision";
 const dc=route.match(new RegExp("^donor-correction/("+uuid+")$"));
 if(dc)return base+"/donors/"+dc[1]+"/corrections";
 const ds=route.match(new RegExp("^donor-step/("+uuid+")$"));
 if(ds)return base+"/donors/"+ds[1]+"/step";
 const q=route.match(new RegExp("^request-decision/("+uuid+")$"));
 if(q)return base+"/requests/"+q[1]+"/decision";
 const x=route.match(new RegExp("^request-stay-ended/("+uuid+")$"));
 if(x)return base+"/requests/"+x[1]+"/stay-ended";
 const e=route.match(new RegExp("^request-emergency-(release|review)/("+uuid+")$"));
 if(e)return base+"/requests/"+e[2]+"/emergency-"+e[1];
 const l=route.match(new RegExp("^lab-decision/("+uuid+")$"));
 if(l)return base+"/lab-results/"+l[1]+"/decision";
 const d=route.match(new RegExp("^policy-decision/("+uuid+")$"));
 if(d)return base+"/policy-proposals/"+d[1]+"/decision";
 let m=route.match(new RegExp("^(unit|screening|transfusion|trace)/("+uuid+")$"));
 if(m)return base+"/units/"+m[2]+(m[1]==="unit"?"":"/"+m[1]);
 m=route.match(new RegExp("^action/("+uuid+")$"));
 return m?base+"/units/"+m[1]+"/actions":null;
}
const ALLOWED_GET=new Set(["limit","offset","state","status","patientRef","open","unitRef","awaitingIntake"]);
const REQUEST_STATUS=["REQUESTED","ACKNOWLEDGED","CROSSMATCHED","RESERVED","ISSUED","CLOSED","CANCELLED","REFUSED"];
const DONOR_STATUS=["REGISTERED","ELIGIBLE","COLLECTED","DEFERRED"];
export function scopedQuery(method:"GET"|"POST",search:URLSearchParams){
 if(method==="POST")return search.size===0?new URLSearchParams():null;
 const keys=[...search.keys()];
 if(keys.some(k=>!ALLOWED_GET.has(k))||new Set(keys).size!==keys.length)return null;
 const out=new URLSearchParams();
 if(search.has("limit")){
  const v=search.get("limit")!;
  if(!/^\d{1,3}$/.test(v)||Number(v)<1||Number(v)>200)return null;
  out.set("limit",v);
 }
 if(search.has("state")){
  const v=search.get("state")!;
  if(!STATES.includes(v))return null;
  out.set("state",v);
 }
 if(search.has("status")){
  const v=search.get("status")!;
  if(!REQUEST_STATUS.includes(v)&&!DONOR_STATUS.includes(v))return null;
  out.set("status",v);
 }
 // The unit list is read page by page, without finished units (open), or for one bag number; the donor list for bags not yet received.
 if(search.has("offset")){
  const v=search.get("offset")!;
  if(!/^\d{1,7}$/.test(v))return null;
  out.set("offset",v);
 }
 for(const k of ["open","awaitingIntake"])if(search.has(k)){
  if(search.get(k)!=="true")return null;
  out.set(k,"true");
 }
 if(search.has("unitRef")){
  const v=search.get("unitRef")!;
  if(!/^[A-Za-z0-9_.:/-]{1,160}$/.test(v))return null;
  out.set("unitRef",v);
 }
 if(search.has("patientRef")){
  const v=search.get("patientRef")!;
  if(!new RegExp("^"+uuid+"$").test(v))return null;
  out.set("patientRef",v);
 }
 return out;
}
