/** M18 browser may reach only the staff routes of the portal service: administration, and the care-team side of
 * patient messages and booking requests. Patient self-service goes through /api/patient-portal/patient with the patient session. */
const id="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89abAB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
/** Lists staff may read (GET, only ?limit=). */
const COLLECTIONS=["config","accounts","proxy-grants","releases","corrections","threads","appointments","proxy-requests","profile-requests"];
/** Lists that also take a new record (POST). Threads and booking requests are opened by patients only. */
const CREATE=["config","accounts","proxy-grants","releases","corrections"];
const ACTIONS:Record<string,string[]>={
 accounts:["verify","activate","suspend","reinstate","close"],
 "proxy-grants":["verify","activate","revoke"],
 releases:["approve","withdraw"],
 corrections:["resolve"],
 threads:["reply"],
 appointments:["decide"],
 // Drawing 20: a patient's own family-access request, accepted or refused by staff (never by the requester).
 "proxy-requests":["decide"],
 "profile-requests":["decide"]
};
const record=new RegExp("^("+Object.keys(ACTIONS).join("|")+")/"+id+"/([a-z]+)$");
/** One conversation with its messages (staff read; the service also requires the reply permission). */
const thread=new RegExp("^threads/"+id+"$");
/** Portal settings (two-person change) and the installer step log (contracts/openapi/medicuria-m18-portal-admin-v1.yaml). */
const ADMIN_READ=["admin/settings","admin/settings/history","admin/installer-steps"];
/** Whether one records officer may invite, check the identity and open (contracts/openapi/medicuria-m18-portal-accounts-v1.yaml). */
const RULE="accounts/opening-rule";
const ADMIN_CREATE=["admin/settings/changes","admin/installer-steps"];
const adminDecision=new RegExp("^admin/settings/changes/"+id+"/(approve|reject)$");
export function safeSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=5&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function isAllowed(method:"GET"|"POST",path:string){
 if(method==="GET")return COLLECTIONS.includes(path)||thread.test(path)||ADMIN_READ.includes(path)||path===RULE;
 if(CREATE.includes(path)||ADMIN_CREATE.includes(path)||adminDecision.test(path))return true;
 const m=record.exec(path);
 return !!m&&ACTIONS[m[1]].includes(m[2]);
}
export function safeQuery(path:string,search:URLSearchParams):URLSearchParams|null{
 const copy=new URLSearchParams();
 const keys=[...search.keys()];
 // The history of the settings: a period, a person and a page.
 if(path==="admin/settings/history"){
  for(const [k,v] of search){if(!["from","to","staff","offset","limit"].includes(k)||copy.has(k)||!/^[0-9A-Za-z:.-]{1,40}$/.test(v))return null;copy.set(k,v);}
  return copy;
 }
 if(!COLLECTIONS.includes(path))return keys.length?null:copy;
 if(keys.some(k=>k!=="limit")||keys.length>1)return null;
 if(search.has("limit")){
  const n=search.get("limit")!;
  if(!/^\d{1,3}$/.test(n)||Number(n)<1||Number(n)>100)return null;
  copy.set("limit",n);
 }
 return copy;
}
