/** M01 browser BFF policy: only the documented patient-registry routes, canonical ids, bounded queries. No scope, tenant or role ever comes from the browser. */
const U="[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const re=(s:string)=>new RegExp("^"+s+"$","i");
const HISTORY=re("change-history/"+U), LINEAGE=re("lineage/"+U), UNMERGE_DECIDE=re("unmerge-decision/"+U), PREVIEW=re("unmerge-preview/"+U);
const POST_ID=re("(?:reversal-proposal|reversal-decision|identity-proof|provisional-reason)/"+U);
const READ=re("read/"+U), DEMO=re("demographics/"+U), VERIFY=re("verify/"+U), CAND=re("candidates/"+U), DECIDE=re("merge-decision/"+U), ATTR=re("attributes/"+U), ATTR_RETIRE=re("attribute-retire/"+U), CODE_DECIDE=re("attribute-code-decision/"+U), CODE_RETIRE=re("attribute-code-retire/"+U), DEATH=re("death-mark/"+U);
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=2&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function policy(method:"GET"|"POST",route:string){
 return method==="GET"?route==="page"||route==="merge-queue"||route==="counts"||route==="names"||route==="duplicate-pairs"||HISTORY.test(route)||LINEAGE.test(route)||PREVIEW.test(route)||route==="reversal-items"||route==="provisional-worklist"||route==="identity-proof-settings"||route==="reception-settings"||route==="reception-day-plan"||route==="attribute-codes"||READ.test(route)||CAND.test(route)||ATTR.test(route)||DEATH.test(route):
  route==="register"||route==="merge-request"||route==="unmerge-request"||UNMERGE_DECIDE.test(route)||POST_ID.test(route)||DEATH.test(route)||route==="identity-proof-settings"||route==="reception-settings"||route==="reception-day-plan"||route==="provisional-worklist"||route==="search"||route==="attribute-codes"||route==="attribute-code-defaults"||ATTR.test(route)||ATTR_RETIRE.test(route)||CODE_DECIDE.test(route)||CODE_RETIRE.test(route)||DEMO.test(route)||VERIFY.test(route)||DECIDE.test(route);
}
/** The address of a patient registry route in clinical-core, or null for a route it does not know. */
export function upstreamRoute(route:string){
 const base="/api/v1/clinical/patients";
 if(route==="page"||route==="register")return base;
 if(route==="merge-request")return base+"/merge-requests";
 if(route==="unmerge-request")return base+"/unmerge-requests";
 if(route==="merge-queue")return base+"/merge-queue";
 if(route==="attribute-code-defaults")return base+"/attribute-codes/defaults"; // POST only: proposes the installation default codes
 if(route==="search"||route==="counts"||route==="names"||route==="duplicate-pairs"||route==="attribute-codes"||route==="reversal-items"||route==="provisional-worklist"||route==="identity-proof-settings"||route==="reception-settings"||route==="reception-day-plan")return base+"/"+route; // reception-settings: read by reception, changed by an administrator; reception-day-plan: My workday and its Mark done
 const m=route.match(new RegExp("^(change-history|lineage|unmerge-preview|unmerge-decision|reversal-proposal|reversal-decision|identity-proof|provisional-reason|death-mark|read|demographics|verify|merge-decision|candidates|attributes|attribute-retire|attribute-code-decision|attribute-code-retire)/("+U+")$","i"));
 if(!m)return null;
 const id=m[2].toLowerCase();
 switch(m[1]){
  case "change-history":return base+"/"+id+"/change-history";
  case "lineage":return base+"/"+id+"/lineage";
  case "unmerge-preview":return base+"/"+id+"/unmerge-preview";
  case "reversal-proposal":return base+"/reversal-items/"+id+"/proposal";
  case "reversal-decision":return base+"/reversal-items/"+id+"/decision";
  case "identity-proof":return base+"/"+id+"/identity-proofs";
  case "provisional-reason":return base+"/"+id+"/provisional-reason";
  case "unmerge-decision":return base+"/unmerge-requests/"+id+"/decision";
  case "death-mark":return base+"/"+id+"/death-mark";
  case "read":return base+"/"+id;
  case "demographics":return base+"/"+id+"/demographics";
  case "verify":return base+"/"+id+"/identity-verification";
  case "candidates":return base+"/"+id+"/duplicate-candidates";
  case "attributes":return base+"/"+id+"/attributes";
  case "attribute-retire":return base+"/attributes/"+id+"/retire";
  case "attribute-code-decision":return base+"/attribute-codes/"+id+"/decision";
  case "attribute-code-retire":return base+"/attribute-codes/"+id+"/retire";
  default:return base+"/merge-requests/"+id+"/decision";
 }
}
/** maxLimit: the route's own page bound (provisional-worklist pages up to 200; the patient page up to 100). Only limit and after pass. */
/** pageRoute: the patient page (GET page) also accepts order=recent and status=PROVISIONAL|VERIFIED|MERGED (status only with order=recent), as its OpenAPI contract states. */
/** GET names: exactly one key, 1 to 50 canonical patient ids, as its OpenAPI contract states. */
export function namesQuery(search:URLSearchParams){
 const ids=search.get("ids")?.split(",")??[];
 return search.size===1&&ids.length>=1&&ids.length<=50&&ids.every(id=>re(U).test(id))?new URLSearchParams({ids:ids.join(",").toLowerCase()}):null;
}
export function scopedQuery(method:"GET"|"POST",search:URLSearchParams,candidates=false,maxLimit=100,pageRoute=false){
 if(method==="POST")return search.size===0?new URLSearchParams():null;
 if(candidates)return search.size===0?new URLSearchParams():null;
 const out=new URLSearchParams();
 for(const [k,v] of search){
  if(out.has(k))return null;
  if(k==="limit"){if(!/^\d{1,3}$/.test(v)||Number(v)<1||Number(v)>maxLimit)return null;}
  else if(k==="after"){if(!/^[A-Za-z0-9_-]{1,120}$/.test(v))return null;}
  else if(pageRoute&&k==="order"){if(v!=="recent")return null;}
  else if(pageRoute&&k==="status"){if(!["PROVISIONAL","VERIFIED","MERGED"].includes(v))return null;}
  else return null;
  out.set(k,v);
 }
 if(out.has("status")&&out.get("order")!=="recent")return null;
 return out;
}
