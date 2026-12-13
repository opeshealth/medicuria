/**
 * M10 nursing browser BFF policy (GATED BUILD, Issue #71, disabled by default). Documented routes only (the same allow-list as
 * NursingHttpHandler), canonical lower-case ids, only limit/after on the paged task lists, and NO scope from the browser: tenant, facility and
 * actor are derived from the bearer by the clinical cell.
 */
const U="[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const GET_ROUTES=[
 "policies","care-plans-to-review",
 "encounters/"+U+"/care-plans","care-plans/"+U,
 "wards/"+U+"/tasks","encounters/"+U+"/tasks","my-tasks","tasks-to-verify","tasks/"+U,
 // V496: the tasks the caller assigned (head of department / administrator status view)
 "tasks-assigned-by-me",
 "encounters/"+U+"/handovers","my-handovers","handovers/"+U,
 // V507 shared ward round: the checks of a stay, and the hospital's ward-round settings
 "encounters/"+U+"/ward-checks","ward-round-settings"
];
const POST_ROUTES=[
 "policies","policies/"+U+"/review","policies/"+U+"/retire",
 "encounters/"+U+"/care-plans","care-plans/"+U+"/draft-revision","care-plans/"+U+"/publish","care-plans/"+U+"/revisions","care-plans/"+U+"/revisions/[1-9][0-9]{0,5}/decision","care-plans/"+U+"/close",
 "encounters/"+U+"/tasks","tasks/escalation-sweep","tasks/"+U+"/(?:assign|accept|perform|not-done|verify|cancel)",
 // V496: a ward-level task directed by the head of department or an administrator
 "wards/"+U+"/tasks",
 "encounters/"+U+"/handovers","handovers/"+U+"/(?:acknowledge|reject|withdraw)",
 // V507 shared ward round: add a check with its reason, record a wound/drip/falls-skin/incident entry, change the ward-round settings
 "encounters/"+U+"/ward-checks","encounters/"+U+"/ward-check-entries","ward-round-settings"
];
const compile=(list:string[])=>list.map(x=>new RegExp("^"+x+"$","i"));
const GET_RE=compile(GET_ROUTES),POST_RE=compile(POST_ROUTES);
const PAGED=[/^wards\/[^/]+\/tasks$/i,/^encounters\/[^/]+\/tasks$/i,/^my-tasks$/i,/^tasks-to-verify$/i,/^tasks-assigned-by-me$/i];

/** The module gate, evaluated by the BFF before anything else. Both the flag and a well-formed authorization reference are required. */
export function moduleAuthorized(env:Record<string,string|undefined>):boolean{
 return env.MEDICURIA_M10_ENABLED==="true"&&/^[A-Za-z0-9][A-Za-z0-9._:/#-]{2,127}$/.test((env.MEDICURIA_M10_AUTHORIZATION_REF||"").trim());
}
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=5&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function policy(method:"GET"|"POST",route:string){return (method==="GET"?GET_RE:POST_RE).some(r=>r.test(route));}
export function upstreamRoute(route:string){return "/api/v1/clinical/nursing/"+route.toLowerCase();}
/** Only the keyset paging parameters are allowed, and only on the paged task lists. */
export function scopedQuery(method:"GET"|"POST",route:string,search:URLSearchParams){
 if(search.size===0)return new URLSearchParams();
 if(method!=="GET"||!PAGED.some(r=>r.test(route)))return null;
 const out=new URLSearchParams();
 for(const [k,v] of search.entries()){
  if(out.has(k))return null;
  if(k==="limit"&&/^[1-9][0-9]{0,2}$/.test(v)&&Number(v)<=100)out.set(k,v);
  else if(k==="after"&&new RegExp("^"+U+"$","i").test(v))out.set(k,v.toLowerCase());
  else return null;
 }
 return out;
}
