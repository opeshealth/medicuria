/** M05 diagnosis and practitioner-registry browser BFF policy: documented routes only, canonical ids, no query parameters, no scope from the browser. */
const U="[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const GET_RE=new RegExp("^(?:lineage/"+U+"|patient/"+U+"|practitioners/all|settings/work-by-job|practitioner/"+U+")$","i");
const POST_RE=new RegExp("^(?:(record|correct|error|credential|verify|credential-revoke|privilege-revoke)/"+U+"|register/new|settings/work-by-job|privilege/new|attestation/self)$","i");
const FIXED:Record<string,string>={"practitioners/all":"/practitioners","register/new":"/practitioners","privilege/new":"/authority-grants","attestation/self":"/signing-attestation","settings/work-by-job":"/authority-settings"};
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length===2&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function policy(method:"GET"|"POST",route:string){return method==="GET"?GET_RE.test(route):POST_RE.test(route);}
export function upstreamRoute(route:string){
 if(Object.hasOwn(FIXED,route))return "/api/v1/clinical"+FIXED[route];
 const m=route.match(new RegExp("^(lineage|patient|record|correct|error|practitioner|credential|verify|credential-revoke|privilege-revoke)/("+U+")$","i"));
 if(!m)return null;
 const id=m[2].toLowerCase(),base="/api/v1/clinical";
 switch(m[1]){
  case "lineage":case "record":return base+"/encounters/"+id+"/diagnoses";
  case "patient":return base+"/diagnoses/patients/"+id;
  case "practitioner":return base+"/practitioners/"+id;
  case "credential":return base+"/practitioners/"+id+"/credentials";
  case "verify":return base+"/practitioner-credentials/"+id+"/verification";
  case "credential-revoke":return base+"/practitioner-credentials/"+id+"/revocation";
  case "privilege-revoke":return base+"/authority-grants/"+id+"/revocation";
  case "correct":return base+"/diagnoses/"+id+"/correction";
  default:return base+"/diagnoses/"+id+"/error";
 }
}
export function scopedQuery(_method:"GET"|"POST",search:URLSearchParams){return search.size===0?new URLSearchParams():null;}
