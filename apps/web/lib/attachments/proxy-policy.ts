/**
 * M05 note attachment browser BFF policy (PA-04). The documented AttachmentAuthorityHttpHandler routes only, lower-case canonical ids, no query
 * parameters and no scope from the browser. The scan-result route is NOT exposed: only an external scanner identity may record a scan, never a
 * browser session. Authority grants stay on the diagnoses proxy. The clinical service checks attachment:read, attachment:register and
 * attachment:withdraw-consent on the user's own token; this policy only narrows which routes can be reached.
 *   GET  note/{noteId}             -> /api/v1/clinical/notes/{noteId}/attachments
 *   GET  release/{attachmentId}    -> /api/v1/clinical/attachments/{attachmentId}/release
 *   POST register/{encounterId}    -> /api/v1/clinical/encounters/{encounterId}/attachments
 *   POST withdraw/{attachmentId}   -> /api/v1/clinical/attachments/{attachmentId}/consent-withdrawal
 */
const U="[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const GET_RE=new RegExp("^(note|release)/("+U+")$");
const POST_RE=new RegExp("^(register|withdraw)/("+U+")$");
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length===2&&parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-z0-9-]+$/.test(x));
}
export function policy(method:"GET"|"POST",route:string){return method==="GET"?GET_RE.test(route):POST_RE.test(route);}
export function upstreamRoute(method:"GET"|"POST",route:string):string|null{
 const m=route.match(method==="GET"?GET_RE:POST_RE);
 if(!m)return null;
 const base="/api/v1/clinical";
 switch(m[1]){
  case "note":return base+"/notes/"+m[2]+"/attachments";
  case "release":return base+"/attachments/"+m[2]+"/release";
  case "register":return base+"/encounters/"+m[2]+"/attachments";
  default:return base+"/attachments/"+m[2]+"/consent-withdrawal";
 }
}
/** Body fields each POST accepts, exactly as the clinical handler's allow-list. Anything else is refused before it leaves the web tier. */
export const POST_FIELDS:Record<"register"|"withdraw",string[]>={
 register:["commandId","patientId","noteRef","storageRef","contentSha256","mediaType","sizeBytes","consentRef"],
 withdraw:[],
};
export function validBody(route:string,body:unknown):boolean{
 if(body===null||typeof body!=="object"||Array.isArray(body))return false;
 const kind=route.split("/")[0] as "register"|"withdraw";
 const allowed=POST_FIELDS[kind];if(!allowed)return false;
 const keys=Object.keys(body);
 return keys.length===allowed.length&&allowed.every(k=>Object.hasOwn(body,k));
}
export function scopedQuery(search:URLSearchParams){return search.size===0?new URLSearchParams():null;}
