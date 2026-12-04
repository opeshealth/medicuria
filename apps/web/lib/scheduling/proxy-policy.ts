/**
 * Browser route allowlist. A signed M01 identity proof may be presented here; proofs from other issuers, the roster feed (machine to machine), appointment overrides
 * (clinical governance) and reminder dispatch (M37 channel) are NOT proxied to browsers.
 */
const uuid="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const appointment=new RegExp("^appointments/"+uuid+"/(confirm|arrive|fulfil|cancel|no-show|reschedule)$");
const waitlist=new RegExp("^waitlist/"+uuid+"/(offer|accept|expire)$");
const slotBlock=new RegExp("^slots/"+uuid+"/(block|unblock)$");
const single=new RegExp("^appointments/"+uuid+"$");
const history=new RegExp("^appointments/"+uuid+"/history$");
const links=new RegExp("^appointments/"+uuid+"/links$");
const availability=new RegExp("^resources/"+uuid+"/availability$");
const tables=["resources","slots","appointments","waitlist"];
const pageRoute=new RegExp("^("+tables.join("|")+")/page$");
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=3&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function allowed(method:"GET"|"POST",route:string){
 if(method==="GET"){
  return tables.includes(route)||pageRoute.test(route)||single.test(route)||links.test(route)||availability.test(route)||history.test(route)||
   route==="facility/settings"||route==="roster/shifts"||route==="appointments/day";
 }
 return route==="patient-selection"||route==="patient-proofs"||tables.includes(route)||appointment.test(route)||waitlist.test(route)||slotBlock.test(route)||links.test(route)||
  route==="facility/settings"||route==="recurrence-rules";
}
const limitOk=(v:string)=>/^\d{1,3}$/.test(v)&&Number(v)>=1&&Number(v)<=100;
const instantOk=(v:string)=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
const rules:Record<string,Record<string,(v:string)=>boolean>>={
 list:{limit:limitOk},
 page:{limit:limitOk,after:v=>/^[A-Za-z0-9_-]{20,120}$/.test(v)},
 availability:{from:instantOk,to:instantOk,limit:limitOk},
 day:{from:instantOk,to:instantOk,limit:limitOk},
 roster:{resourceId:v=>new RegExp("^"+uuid+"$").test(v),from:instantOk,to:instantOk,limit:limitOk},
 history:{limit:limitOk},
 none:{}
};
const required:Record<string,string[]>={availability:["from","to"],day:["from","to"],roster:["resourceId","from","to"]};
/** Returns the sanitised query for a GET route, or null when any parameter is unknown, repeated or malformed. */
export function scopedQuery(route:string,q:URLSearchParams):URLSearchParams|null{
 const kind=tables.includes(route)?"list":pageRoute.test(route)?"page":availability.test(route)?"availability":
  route==="roster/shifts"?"roster":route==="appointments/day"?"day":history.test(route)?"history":(single.test(route)||links.test(route)||route==="facility/settings")?"none":null;
 if(!kind)return null;
 const keys=[...q.keys()];
 if(new Set(keys).size!==keys.length)return null;
 const copy=new URLSearchParams();
 for(const k of keys){
  const check=rules[kind][k];
  const v=q.get(k)!;
  if(!check||!check(v))return null;
  copy.set(k,v);
 }
 if((required[kind]||[]).some(k=>!copy.has(k)))return null;
 return copy;
}
