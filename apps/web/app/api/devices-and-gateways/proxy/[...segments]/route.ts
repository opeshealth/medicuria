/**
 * Web door to the device and gateway service. Only the addresses and filters on its fixed list pass; the access token stays in the server-side cookie, a
 * change needs the page's own origin and form token, and bodies and answers have a size limit. Answers 503 until the module is switched on with its
 * authorisation reference.
 */
import {moduleAuthorized} from "../../../../../lib/issue71-module-gate.mjs";
import {serviceBearer} from "../../../../../lib/service-token";
import {readBoundedBody} from "../../../../../lib/bounded-body";
import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../../../../../lib/operations-auth";
import {allowed,safeSegments,query,commandIdOk} from "../../../../../lib/devices-and-gateways/proxy-policy.mjs";
type Context={params:Promise<{segments:string[]}>};
function error(code:string,status:number){
 return NextResponse.json({error:code},{status,headers:{"Cache-Control":"no-store"}});
}
/**
 * Carries one call to the service. A module that is switched off refuses first, before anything else is read. The address must be on the fixed list;
 * the session token is exchanged for one the service accepts ("operations"); a change also needs origin and form token. A change without a command id
 * is refused, because a repeat could then write twice. A status the service is not expected to give becomes 503.
 */
async function proxy(request:NextRequest,context:Context,method:"GET"|"POST"){
 if(!moduleAuthorized("M36",process.env))return error("module_not_authorized",503);
 let config;
 try{config=opsConfig();}catch{return error("devices_not_configured",503);}
 const parts=(await context.params).segments;
 if(!safeSegments(parts))return error("invalid_path",404);
 const path=parts.join("/");
 if(!allowed(method,path))return error("route_denied",404);
 const exchanged=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"operations");
 if(!exchanged.ok)return error(exchanged.error,exchanged.status);
 const token=exchanged.token;
 if(!token||token.length<80||token.length>16000)return error("sign_in_required",401);
 if(method==="POST"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request)))
  return error("csrf_denied",403);
 const qs=query(method,path,request.nextUrl.searchParams);
 if(!qs)return error("unsupported_filter",400);
 const target=new URL("/api/v1/operations/M36/"+path,config.apiOrigin);
 qs.forEach((v,k)=>target.searchParams.set(k,v));
 const headers:Record<string,string>={"Accept":"application/json","Authorization":"Bearer "+token};
 let body:string|undefined;
 if(method==="POST"){
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")
   return error("json_required",415);
  const read=await readBoundedBody(request,16384);
  if(!read.ok)return error(read.status===413?"payload_too_large":"invalid_json",read.status);
  body=read.text;
  let parsed:unknown;
  try{parsed=JSON.parse(body);}catch{return error("invalid_json",400);}
  if(!commandIdOk(parsed))return error("idempotency_key_required",422);
  headers["Content-Type"]="application/json";
 }
 try{
  const res=await fetch(target,{method,headers,body,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000)});
  if(![200,201,202,400,401,403,404,409,503].includes(res.status))return error("m36_upstream_unavailable",503);
  const raw=await res.text();
  if(raw.length>1048576)return error("response_too_large",503);
  let payload;
  try{payload=JSON.parse(raw);}catch{return error("m36_protocol_error",503);}
  return NextResponse.json(payload,{status:res.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return error("m36_unavailable",503);}
}
export async function GET(r:NextRequest,c:Context){return proxy(r,c,"GET");}
export async function POST(r:NextRequest,c:Context){return proxy(r,c,"POST");}
