/** M01 browser BFF policy: only the documented patient-registry routes, canonical ids, bounded queries. No scope, tenant or role ever comes from the browser. */
const U="[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const re=(s:string)=>new RegExp("^"+s+"$","i");
const READ=re("read/"+U), DEMO=re("demographics/"+U), VERIFY=re("verify/"+U), CAND=re("candidates/"+U), DECIDE=re("merge-decision/"+U);
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=2&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function policy(method:"GET"|"POST",route:string){
 return method==="GET"?route==="page"||READ.test(route)||CAND.test(route):
  route==="register"||route==="merge-request"||DEMO.test(route)||VERIFY.test(route)||DECIDE.test(route);
}
export function upstreamRoute(route:string){
 const base="/api/v1/clinical/patients";
 if(route==="page"||route==="register")return base;
 if(route==="merge-request")return base+"/merge-requests";
 const m=route.match(new RegExp("^(read|demographics|verify|merge-decision|candidates)/("+U+")$","i"));
 if(!m)return null;
 const id=m[2].toLowerCase();
 switch(m[1]){
  case "read":return base+"/"+id;
  case "demographics":return base+"/"+id+"/demographics";
  case "verify":return base+"/"+id+"/identity-verification";
  case "candidates":return base+"/"+id+"/duplicate-candidates";
  default:return base+"/merge-requests/"+id+"/decision";
 }
}
export function scopedQuery(method:"GET"|"POST",search:URLSearchParams,candidates=false){
 if(method==="POST")return search.size===0?new URLSearchParams():null;
 if(candidates)return search.size===0?new URLSearchParams():null;
 const out=new URLSearchParams();
 for(const [k,v] of search){
  if(out.has(k))return null;
  if(k==="limit"){if(!/^\d{1,3}$/.test(v)||Number(v)<1||Number(v)>100)return null;}
  else if(k==="after"){if(!/^[A-Za-z0-9_-]{1,120}$/.test(v))return null;}
  else return null;
  out.set(k,v);
 }
 return out;
}
