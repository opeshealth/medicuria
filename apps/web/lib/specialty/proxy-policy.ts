/** M17 browser BFF allow-list. Every route and query key is explicit; nothing is passed through. */
import {INSTALLED_SPECIALTY_CODES} from "./installed-specialty-codes.ts";
const uuid="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
export const STATUSES=["REGISTERED","ASSESSED","TREATMENT_FOLLOWUP","CLOSED","CANCELLED"];
export const PACKAGES=[...INSTALLED_SPECIALTY_CODES];
const reads=new RegExp("^(detail|history|session)/"+uuid+"$");
const idWrites=new RegExp("^(assess|start|followup|link|close|cancel|resolve|session|session-start|session-cancel)/"+uuid+"$");
const cfgActions=new RegExp("^cfg-(package|pathway)/"+uuid+"/(approve|suspend|retire)$");
/** Takes a closing reason off the list or puts it back: cfg-reason/<CODE>. */
const reasonSwitch=/^cfg-reason\/([A-Z][A-Z0-9_]{1,63})$/;
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=3&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function policy(method:"GET"|"POST",route:string){
 if(method==="GET")return route==="list"||route==="config"||reads.test(route);
 if(["enrol","cfg-package","cfg-pathway","cfg-reason","cfg-one-person","cfg-confidential"].includes(route)||idWrites.test(route)||reasonSwitch.test(route))return true;
 const m=route.match(cfgActions);
 if(!m)return false;
 return m[1]==="package"?m[2]!=="retire":m[2]!=="suspend";
}
export function upstreamRoute(route:string){
 const base="/api/v1/specialty";
 const fixed:Record<string,string>={list:base+"/episodes",enrol:base+"/episodes",config:base+"/config",
  "cfg-package":base+"/config/packages","cfg-pathway":base+"/config/pathways","cfg-reason":base+"/config/closure-reasons","cfg-one-person":base+"/config/one-person","cfg-confidential":base+"/config/confidential"};
 if(fixed[route])return fixed[route];
 let m=route.match(new RegExp("^(detail|history)/("+uuid+")$"));
 if(m)return base+"/episodes/"+m[2]+(m[1]==="history"?"/history":"");
 m=route.match(new RegExp("^(assess|start|followup|link|close|cancel|session|session-start|session-cancel)/("+uuid+")$"));
 if(m){
  const suffix:Record<string,string>={assess:"assessments",start:"start-treatment",followup:"followups",link:"order-links",close:"close",cancel:"cancel",
   session:"planned-session","session-start":"planned-session/start","session-cancel":"planned-session/cancel"};
  return base+"/episodes/"+m[2]+"/"+suffix[m[1]];
 }
 m=route.match(new RegExp("^resolve/("+uuid+")$"));
 if(m)return base+"/followups/"+m[1]+"/resolve";
 m=route.match(reasonSwitch);
 if(m)return base+"/config/closure-reasons/"+m[1];
 m=route.match(new RegExp("^cfg-(package|pathway)/("+uuid+")/(approve|suspend|retire)$"));
 return m?base+"/config/"+(m[1]==="package"?"packages":"pathways")+"/"+m[2]+"/"+m[3]:null;
}
const ALLOWED_GET=new Set(["limit","status","package","followupDue","patient"]);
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
 if(search.has("status")){const v=search.get("status")!;if(!STATUSES.includes(v))return null;out.set("status",v);}
 if(search.has("package")){const v=search.get("package")!;if(!PACKAGES.includes(v))return null;out.set("package",v);}
 if(search.has("patient")){const v=search.get("patient")!;if(!new RegExp("^"+uuid+"$").test(v))return null;out.set("patient",v.toLowerCase());}
 if(search.has("followupDue")){const v=search.get("followupDue")!;if(v!=="true")return null;out.set("followupDue",v);}
 return out;
}
