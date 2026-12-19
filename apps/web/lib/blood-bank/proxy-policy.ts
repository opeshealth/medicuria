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
/** Blood donors and collection (V621): list (m15:read), register and step (m15:intake). */
const donorStep=new RegExp("^donor-step/"+uuid+"$");
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=2&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function policy(method:"GET"|"POST",route:string){
 return method==="GET"?route==="units"||route==="policy"||route==="policy-proposals"||route==="policy-rows"||route==="custody-receivers"||route==="lab-results"||route==="open-reactions"||route==="requests"||route==="donors"||reads.test(route)
  :route==="receive"||route==="policy-proposals"||route==="lab-results"||writes.test(route)||decision.test(route)||labDecision.test(route)||route==="requests"||requestDecision.test(route)||route==="donors"||donorStep.test(route);
}
export function upstreamRoute(route:string){
 const base="/api/v1/operations/M15";
 if(route==="units")return base+"/units";
 if(route==="policy")return base+"/policy-status";
 if(route==="receive")return base+"/units";
 if(route==="policy-proposals")return base+"/policy-proposals";
 if(route==="policy-rows")return base+"/policies";
 if(route==="custody-receivers")return base+"/custody-receivers";
 if(route==="lab-results")return base+"/lab-results";
 if(route==="open-reactions")return base+"/open-reactions";
 if(route==="requests")return base+"/requests";
 if(route==="donors")return base+"/donors";
 const ds=route.match(new RegExp("^donor-step/("+uuid+")$"));
 if(ds)return base+"/donors/"+ds[1]+"/step";
 const q=route.match(new RegExp("^request-decision/("+uuid+")$"));
 if(q)return base+"/requests/"+q[1]+"/decision";
 const l=route.match(new RegExp("^lab-decision/("+uuid+")$"));
 if(l)return base+"/lab-results/"+l[1]+"/decision";
 const d=route.match(new RegExp("^policy-decision/("+uuid+")$"));
 if(d)return base+"/policy-proposals/"+d[1]+"/decision";
 let m=route.match(new RegExp("^(unit|screening|transfusion|trace)/("+uuid+")$"));
 if(m)return base+"/units/"+m[2]+(m[1]==="unit"?"":"/"+m[1]);
 m=route.match(new RegExp("^action/("+uuid+")$"));
 return m?base+"/units/"+m[1]+"/actions":null;
}
const ALLOWED_GET=new Set(["limit","state","status","patientRef"]);
const REQUEST_STATUS=["REQUESTED","ACKNOWLEDGED","CROSSMATCHED","RESERVED","ISSUED","CLOSED","CANCELLED"];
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
  if(!REQUEST_STATUS.includes(v))return null;
  out.set("status",v);
 }
 if(search.has("patientRef")){
  const v=search.get("patientRef")!;
  if(!new RegExp("^"+uuid+"$").test(v))return null;
  out.set("patientRef",v);
 }
 return out;
}
