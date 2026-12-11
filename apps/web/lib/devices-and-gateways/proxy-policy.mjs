// M36 browser-facing allowlist. Gateway-only writes (readings ingest, gateway reports, diagnostic pickup) are deliberately NOT reachable from a browser.
const uuid="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const gets=[/^models$/,/^policy$/,/^devices$/,/^associations$/,/^readings$/,/^gateways$/,
 new RegExp("^devices/"+uuid+"$"),new RegExp("^devices/"+uuid+"/mappings$"),
 new RegExp("^gateways/"+uuid+"/(reports|keys|diagnostics)$"),new RegExp("^entities/"+uuid+"/audit$")];
const posts=[/^models$/,/^policy$/,/^devices$/,/^associations$/,/^gateways$/,
 new RegExp("^models/"+uuid+"/decision$"),new RegExp("^policy/"+uuid+"/decision$"),
 new RegExp("^devices/"+uuid+"/actions$"),new RegExp("^devices/"+uuid+"/mappings$"),
 new RegExp("^mappings/"+uuid+"/decision$"),new RegExp("^associations/"+uuid+"/actions$"),
 new RegExp("^readings/"+uuid+"/review$"),new RegExp("^gateways/"+uuid+"/(keys|diagnostics)$"),
 new RegExp("^gateway-keys/"+uuid+"/decision$")];
const filters={devices:["state"],readings:["status","deviceId"],associations:["deviceId"]};
const limited=new Set(["models","devices","associations","readings","gateways"]);
const states=["ENROLLED","MAPPED","ACTIVE","QUARANTINED","RETIRED"];
const statuses=["ACCEPTED","QUARANTINED","RELEASED","REJECTED"];
export function safeSegments(parts){
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=3&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[A-Za-z0-9_-]+$/.test(x));
}
export function allowed(method,path){
 if(method==="GET")return gets.some(r=>r.test(path));
 if(method==="POST")return posts.some(r=>r.test(path));
 return false;
}
/** Returns the sanitised query to forward, or null when any parameter is unsupported or malformed. */
export function query(method,path,q){
 const out=new URLSearchParams();
 if(method!=="GET")return q.size===0?out:null;
 const extra=filters[path]??[];
 for(const k of q.keys()){
  if(k!=="limit"&&!extra.includes(k))return null;
 }
 if(q.has("limit")){
  const v=q.get("limit");
  if(!limited.has(path)&&!/^gateways\/.+\/(reports|diagnostics)$/.test(path)||!/^\d{1,3}$/.test(v)||Number(v)<1||Number(v)>100)return null;
  out.set("limit",v);
 }
 if(q.has("state")){if(!states.includes(q.get("state")))return null;out.set("state",q.get("state"));}
 if(q.has("status")){if(!statuses.includes(q.get("status")))return null;out.set("status",q.get("status"));}
 if(q.has("deviceId")){if(!new RegExp("^"+uuid+"$").test(q.get("deviceId")))return null;out.set("deviceId",q.get("deviceId"));}
 return out;
}
export function commandIdOk(body){
 return !!body&&typeof body==="object"&&!Array.isArray(body)&&typeof body.commandId==="string"&&
  new RegExp("^"+uuid+"$").test(body.commandId);
}
