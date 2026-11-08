/** M15 browser BFF allow-list. Every route and query key is explicit; nothing is passed through. No policy, evidence or authority route is reachable from the browser. */
const uuid="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
export const STATES=["RECEIVED","QUARANTINED","AVAILABLE","RESERVED","ISSUED","ADMINISTERED","RETURNED","DISCARDED"];
const reads=new RegExp("^(unit|screening|transfusion|trace)/"+uuid+"$");
const writes=new RegExp("^action/"+uuid+"$");
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=2&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function policy(method:"GET"|"POST",route:string){
 return method==="GET"?route==="units"||route==="policy"||reads.test(route):route==="receive"||writes.test(route);
}
export function upstreamRoute(route:string){
 const base="/api/v1/operations/M15";
 if(route==="units")return base+"/units";
 if(route==="policy")return base+"/policy-status";
 if(route==="receive")return base+"/units";
 let m=route.match(new RegExp("^(unit|screening|transfusion|trace)/("+uuid+")$"));
 if(m)return base+"/units/"+m[2]+(m[1]==="unit"?"":"/"+m[1]);
 m=route.match(new RegExp("^action/("+uuid+")$"));
 return m?base+"/units/"+m[1]+"/actions":null;
}
const ALLOWED_GET=new Set(["limit","state"]);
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
 return out;
}
