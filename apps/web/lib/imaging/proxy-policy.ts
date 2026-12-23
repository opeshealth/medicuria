/**
 * M12 imaging browser BFF policy (GATED BUILD, Issue #71): documented routes only, canonical ids, the two documented query
 * parameters (critical-alerts state, schedule day), no scope from the browser.
 * The BFF is DARK: unless MEDICURIA_M12_ENABLED=true AND MEDICURIA_M12_AUTHORIZATION_REF is set, every route answers 503 module_not_authorized.
 */
const U="[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const GET_RES=[
 /^worklists\/(requests|screening|schedule|acquisition|verification|results|modality-worklist|patient-identifiers|dose-log|repeat-reject|staff-badges|contrast-stock|machines|maintenance-records|audit-trail|my-drafts|summary)$/, // my-drafts (item 121), summary counts (item 122)
 new RegExp("^requests/"+U+"$","i"),
 new RegExp("^patients/"+U+"/(requests|results)$","i"),
 /^config\/(screening-protocols|report-templates|critical-finding-definitions|scheduling-resources|pacs-connections)$/,
 /^critical-alerts$/,
 /^settings$/,
 /^schedule$/
];
const POST_RES=[
 /^requests$/,
 new RegExp("^requests/"+U+"/(screening-review|book|acquire|cancel|reports|viewer-launch|vet|resend|check-in|no-show|release|repeat-reject|measurements|arrival-screening|arrival-screening-review)$","i"), // arrival safety screening (item 118)
 new RegExp("^reports/"+U+"/(edit|submit|verify|return|acknowledge)$","i"),
 /^modality-worklist\/sync$/,
 /^patient-identifiers$/,
 new RegExp("^patient-identifiers/"+U+"/(approve|retire)$","i"),
 /^config$/,
 new RegExp("^config/"+U+"/(approve|retire)$","i"),
 new RegExp("^critical-alerts/"+U+"/(acknowledge|attempts)$","i"),
 /^price-requests$/,
 /^settings$/,
 /^machines$/,
 new RegExp("^machines/"+U+"/state$","i"),
 /^maintenance$/,
 new RegExp("^maintenance/"+U+"/update$","i"),
 /^badges$/,
 new RegExp("^badges/"+U+"/send-for-reading$","i"),
 /^stock-items$/,
 new RegExp("^stock-items/"+U+"/movements$","i")
];
export const REFUSAL="module_not_authorized";
export const NOT_INTEGRATED="cell_not_integrated";
const REF=/^[A-Za-z0-9:._/#-]{8,200}$/;
/** Both the explicit flag (exactly "true") and a well-formed authorization reference are required. */
export function moduleAuthorized(env:Record<string,string|undefined>):boolean{
 return env.MEDICURIA_M12_ENABLED==="true"&&typeof env.MEDICURIA_M12_AUTHORIZATION_REF==="string"&&REF.test(env.MEDICURIA_M12_AUTHORIZATION_REF);
}
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=3&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function policy(method:"GET"|"POST",route:string){return (method==="GET"?GET_RES:POST_RES).some(re=>re.test(route));}
/** The upstream path is the BFF route itself under the documented API prefix; ids are lower-cased canonical UUIDs. */
export function upstreamRoute(method:"GET"|"POST",route:string){
 if(!policy(method,route))return null;
 return "/api/v1/imaging/"+route.toLowerCase();
}
/**
 * The only query parameters the service documents are `state=open|all` on GET critical-alerts and `day=YYYY-MM-DD` on
 * GET schedule. One parameter, once, with a documented value; every other query is refused. No scope ever comes from here.
 */
export function scopedQuery(_method:"GET"|"POST",search:URLSearchParams){
 if(search.size===0)return new URLSearchParams();
 if(search.size!==1)return null;
 const [key,value]=[...search.entries()][0];
 if(key==="state"&&(value==="open"||value==="all"))return new URLSearchParams([["state",value]]);
 if(key==="day"&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value))return new URLSearchParams([["day",value]]);
 return null;
}
/**
 * The browser is only ever given a viewer address on the one https origin configured for this web tier. Without that setting, or for any other origin, the address is removed and
 * the stored study metadata is kept.
 */
export function pinnedViewer(value:unknown,configured:string|undefined):unknown{
 if(value===null||typeof value!=="object"||Array.isArray(value))return value;
 const answer=value as Record<string,unknown>,pacs=answer.pacs;
 if(pacs===null||typeof pacs!=="object"||!("launchReference" in pacs))return value;
 const refuse=(reason:string)=>({...answer,pacs:{available:false,reason}});
 let allowed:string;
 try{const u=new URL(configured??"");if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash||u.pathname!=="/")throw Error();allowed=u.origin;}
 catch{return refuse("viewer_origin_not_configured");}
 try{const u=new URL(String(pacs.launchReference));if(u.origin!==allowed||u.username||u.password||u.hash)throw Error();}
 catch{return refuse("viewer_origin_mismatch");}
 return value;
}
/** The idempotency key and the command id of the body must be the same value. */
export function keyMatchesCommand(key:string,body:unknown):boolean{
 if(body===null||typeof body!=="object"||Array.isArray(body))return false;
 const c=(body as Record<string,unknown>).commandId;
 return c===undefined||(typeof c==="string"&&c.toLowerCase()===key.toLowerCase());
}
