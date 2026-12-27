/**
 * Web door for the patient, not for staff: it uses the patient's own session cookie and reaches only the "me" addresses of the portal service, so one
 * patient can never name another here. Each write also carries an idempotency key, so a retry after a lost answer is not done twice. Answers 503 until
 * the module is switched on with its authorisation reference.
 */
import {moduleAuthorized} from "../../../../../lib/issue71-module-gate.mjs";
import {readBoundedBody} from "../../../../../lib/bounded-body";
import {NextRequest,NextResponse} from "next/server";
import {safeSegments,isAllowed,safeQuery,patientCookieName,sameOrigin,threadFileUpload,threadFileDownload}
 from "../../../../../lib/patient-portal/patient-policy";

type Context={params:Promise<{segments:string[]}>};
function send(error:string,status:number){
 return NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});
}
/**
 * The address of the service, from the server's settings. Only a plain https origin is accepted, so a wrong setting is answered as "not configured"
 * and never receives a token.
 */
function portalOrigin(){
 const raw=process.env.MEDICURIA_PORTAL_API_ORIGIN;
 if(!raw)throw Error("portal_not_configured");
 const u=new URL(raw);
 if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash||u.pathname!=="/")
  throw Error("portal_not_configured");
 return u.origin;
}
/**
 * Carries one call of a signed-in patient to the "me" addresses of the portal service. Only the patient's own cookie is read, never a staff session.
 * A change needs the page's own origin and the portal's request header, and an idempotency key. Message files pass as bytes with a larger limit and a
 * longer wait; everything else is JSON.
 */
async function proxy(request:NextRequest,context:Context,method:"GET"|"POST"){
 if(!moduleAuthorized("M18",process.env))return send("module_not_authorized",503);
 const cookieName=patientCookieName();
 if(!cookieName)return send("patient_identity_unverified",401);
 let origin;
 try{origin=portalOrigin();}catch{return send("portal_not_configured",503);}
 const parts=(await context.params).segments;
 if(!safeSegments(parts))return send("invalid_path",404);
 const path=parts.join("/");
 if(!isAllowed(method,path))return send("route_denied",404);
 const token=request.cookies.get(cookieName)?.value;
 if(!token||token.length<80||token.length>16000)return send("patient_identity_unverified",401);
 if(method==="POST"&&(!sameOrigin(request.headers.get("origin"),request.headers.get("host"))||
   request.headers.get("x-requested-with")!=="synq-m18-patient"))return send("csrf_denied",403);
 const query=safeQuery(request.nextUrl.searchParams);
 if(!query)return send("unsupported_filter",400);
 const endpoint=new URL("/api/v1/portal/me/"+path,origin);
 query.forEach((v,k)=>endpoint.searchParams.set(k,v));
 let body:string|undefined;
 const headers:Record<string,string>={"Authorization":"Bearer "+token,"Accept":"application/json"};
 if(method==="POST"){
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")
   return send("json_required",415);
  const key=request.headers.get("idempotency-key")||"";
  if(!/^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/.test(key))
   return send("idempotency_key_required",422);
  const bound=threadFileUpload(path)?20*1048576:32768;
  const len=Number(request.headers.get("content-length")||"0");
  if(!Number.isFinite(len)||len>bound)return send("payload_too_large",413);
  const read=await readBoundedBody(request,bound);
  if(!read.ok)return send(read.status===413?"payload_too_large":"invalid_json",read.status);
  body=read.text;
  try{
   const data=JSON.parse(body);
   if(data===null||Array.isArray(data)||typeof data!=="object")throw Error();
  }catch{return send("invalid_json",400);}
  headers["Idempotency-Key"]=key;headers["Content-Type"]="application/json";
 }
 try{
  if(method==="GET"&&threadFileDownload(path))headers["Accept"]="application/octet-stream, application/json";
  const response=await fetch(endpoint,{method,headers,body,redirect:"error",
   cache:"no-store",signal:AbortSignal.timeout(threadFileUpload(path)||threadFileDownload(path)?40000:9000)});
  if(method==="GET"&&threadFileDownload(path)&&response.status===200){
   const bytes=await response.arrayBuffer();
   return new NextResponse(bytes,{status:200,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Type":"application/octet-stream",
    "Content-Disposition":response.headers.get("content-disposition")??"attachment"}});
  }
  if(![200,201,202,400,401,403,404,409,415,422,503].includes(response.status))
   return send("portal_upstream_unavailable",503);
  const raw=await response.text();
  if(raw.length>1048576)return send("response_too_large",503);
  let data;
  try{data=JSON.parse(raw);}catch{return send("portal_protocol_error",503);}
  return NextResponse.json(data,{status:response.status,headers:{
   "Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return send("portal_unavailable",503);}
}
export async function GET(request:NextRequest,context:Context){return proxy(request,context,"GET");}
export async function POST(request:NextRequest,context:Context){return proxy(request,context,"POST");}
