/** M18 browser may reach only staff administration routes of the portal service. Patient self-service
 * routes do not exist upstream (they need the P03 patient identity contract). */
const id="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89abAB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const COLLECTIONS=["config","accounts","proxy-grants","releases","corrections"];
const ACTIONS:Record<string,string[]>={
 accounts:["verify","activate","suspend","reinstate","close"],
 "proxy-grants":["verify","activate","revoke"],
 releases:["approve","withdraw"],
 corrections:["resolve"]
};
const record=new RegExp("^("+Object.keys(ACTIONS).join("|")+")/"+id+"/([a-z]+)$");
export function safeSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=3&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function isAllowed(method:"GET"|"POST",path:string){
 if(method==="GET")return COLLECTIONS.includes(path);
 if(COLLECTIONS.includes(path))return true;
 const m=record.exec(path);
 return !!m&&ACTIONS[m[1]].includes(m[2]);
}
export function safeQuery(path:string,search:URLSearchParams):URLSearchParams|null{
 const copy=new URLSearchParams();
 const keys=[...search.keys()];
 if(!COLLECTIONS.includes(path))return keys.length?null:copy;
 if(keys.some(k=>k!=="limit")||keys.length>1)return null;
 if(search.has("limit")){
  const n=search.get("limit")!;
  if(!/^\d{1,3}$/.test(n)||Number(n)<1||Number(n)>100)return null;
  copy.set("limit",n);
 }
 return copy;
}
