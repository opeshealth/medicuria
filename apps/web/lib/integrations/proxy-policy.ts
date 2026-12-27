/** No institution-issued keys, external source ingesters or replay senders are in this BFF; a developer app credential is only a reference to the hospital secret store (V403). */
const uuid="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const tables=["partners","api_products","developer_apps","mapping_versions","messages","replay_requests",
 "event_types","delivery_attempts","dead_letters","delivery_schedules","developer_app_credentials"];
const creates=["partners","api_products","developer_apps","mapping_versions","replay_requests",
 "event_types","deliveries/dispatch","deliveries/schedule","deliveries/run-due"];
const action=new RegExp("^(partners|api_products|developer_apps|mapping_versions|messages|replay_requests|event_types|dead_letters)/"+
 uuid+"/(verify|enable|suspend|retire|publish|approve|validate|review|activate|resolve)$");
const allowedActions:Record<string,string[]>={
 partners:["verify","enable","suspend","retire"],api_products:["publish"],
 developer_apps:["approve","suspend"],mapping_versions:["validate","approve"],
 messages:["review"],replay_requests:["review"],
 event_types:["activate","retire"],dead_letters:["resolve"]
};
export function safeSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=3&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[A-Za-z0-9_-]+$/.test(x));
}
export function allowed(method:"GET"|"POST",path:string):boolean{
 if(method==="GET")return tables.includes(path)||path==="facility-settings"||path==="facility-settings/history";
 if(/^facility-settings\/[a-z][a-z0-9_]{2,59}$/.test(path))return true;
 if(creates.includes(path))return true;
 // Drawing 15 Renew secret (V403): a new credential reference (never a secret) for an approved application.
 if(new RegExp("^developer_apps/"+uuid+"/credentials$").test(path))return true;
 const match=path.match(action);
 return !!match&&allowedActions[match[1]]?.includes(match[2]);
}
export function query(method:"GET"|"POST",route:string,q:URLSearchParams):URLSearchParams|null{
 if(method==="POST")return q.size===0?new URLSearchParams():null;
 // The history of the settings: a period, a person and a page.
 if(route==="facility-settings/history"){
  const copy=new URLSearchParams();
  for(const [k,v] of q){if(!["from","to","staff","offset","limit"].includes(k)||copy.has(k)||!/^[0-9A-Za-z:.-]{1,40}$/.test(v))return null;copy.set(k,v);}
  return copy;
 }
 if(route==="facility-settings")return q.size===0?new URLSearchParams():null;
 if(!tables.includes(route)||[...q.keys()].some(k=>k!=="limit")||[...q.keys()].length>1)return null;
 const copy=new URLSearchParams();
 if(q.has("limit")){
  const v=q.get("limit")!;
  if(!/^\d{1,3}$/.test(v)||Number(v)<1||Number(v)>100)return null;
  copy.set("limit",v);
 }
 return copy;
}
