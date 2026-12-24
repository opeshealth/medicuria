/** Browser-reachable patient self-service routes of the portal service (/api/v1/portal/me/**).
 * The patient session is never created here: it must come from the P03-owned session cookie named by
 * MEDICURIA_PATIENT_SESSION_COOKIE. With no such configuration every call fails closed. */
const id="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89abAB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const GET_ROUTES=[
 /^home$/,/^record$/,/^record\/open$/,/^appointments$/,/^appointments\/slots$/,/^appointments\/services$/,/^threads\/teams$/,
 new RegExp("^appointments/"+id+"$"),/^threads$/,new RegExp("^threads/"+id+"$"),
 // Files of the patient's own thread (portal V350, kept in the operations document store V1140): list and download one.
 new RegExp("^threads/"+id+"/files$"),new RegExp("^threads/"+id+"/files/"+id+"$"),
 /^bills$/,/^bills\/currency-names$/,/^preferences$/,/^corrections$/,/^record-copies$/,/^time-zone$/,
 // M03 calling: the patient's queue number today and the call to act on now ("queue number N, please go to door X").
 /^queue-status$/,
 // Read-only views: notifications, my care, and who may act for the patient (own record only).
 /^notices$/,/^care$/,/^family$/,
 // Drawing 20: the patient's own family-access requests and past appointments.
 /^family\/requests$/,/^appointments\/history$/,
 // Drawing 20 "My profile": the account overview and the patient's requests to the hospital.
 /^profile$/,/^profile\/requests$/,
 // Drawing 20 "Consents and family": my portal consents in force; "Security": my open sessions.
 /^consents$/,/^sessions$/
];
const POST_ROUTES=[
 /^appointments$/,new RegExp("^appointments/"+id+"/(cancel|check-in)$"),/^threads$/,
 new RegExp("^threads/"+id+"/(messages|read|files|close)$"),/^bills\/pay$/,/^preferences$/,/^corrections$/,/^record-copies$/,
 // Drawing 20: My care "Mark as seen"; ask for family access and withdraw that request.
 /^care\/seen$/,/^family\/requests$/,new RegExp("^family/requests/"+id+"/withdraw$"),
 // Drawing 20 "Remove access": the patient ends a family member's access at once.
 new RegExp("^family/"+id+"/remove$"),
 /^profile\/requests$/,new RegExp("^profile/requests/"+id+"/cancel$"),
 // Drawing 20: give or withdraw one of my portal consents; sign out one of my other sessions.
 /^consents$/,new RegExp("^sessions/"+id+"/end$")
];
const QUERY:Record<string,RegExp>={
 subject:new RegExp("^"+id+"$"),resource:/^[\x21-\x7e]{3,160}$/,service:/^[A-Z][A-Z0-9_]{1,63}$/,
 from:/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/,to:/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/,invoice:/^[\x21-\x7e]{3,160}$/
};
export function safeSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=4&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function isAllowed(method:"GET"|"POST",path:string){
 return (method==="GET"?GET_ROUTES:POST_ROUTES).some(r=>r.test(path));
}
export function safeQuery(search:URLSearchParams):URLSearchParams|null{
 const out=new URLSearchParams();
 for(const [k,v] of search.entries()){
  const rule=QUERY[k];
  if(!rule||!rule.test(v)||out.has(k))return null;
  out.set(k,v);
 }
 return out;
}
/** Name of the P03 patient session cookie; unset => patient access is refused. */
export function patientCookieName():string|null{
 const n=process.env.MEDICURIA_PATIENT_SESSION_COOKIE;
 return n&&/^[A-Za-z0-9_-]{1,64}$/.test(n)?n:null;
}
export function sameOrigin(origin:string|null,host:string|null):boolean{
 if(!origin||!host)return false;
 try{return new URL(origin).host===host;}catch{return false;}
}

/** A thread file upload: the only patient POST that carries a file (base64); the portal and the store check the size setting. */
export const threadFileUpload=(path:string)=>new RegExp("^threads/[0-9a-fA-F-]{36}/files$").test(path);
export const threadFileDownload=(path:string)=>new RegExp("^threads/[0-9a-fA-F-]{36}/files/[0-9a-fA-F-]{36}$").test(path);
