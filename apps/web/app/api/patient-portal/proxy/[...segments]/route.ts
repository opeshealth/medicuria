/**
 * Web door to the patient portal service, staff side. Only the addresses and filters on its fixed list pass; the access token stays in the server-side
 * cookie, a change needs the page's own origin and form token, and bodies and answers have a size limit. Each write also carries an idempotency key, so
 * a retry after a lost answer is not done twice.
 */
import {serviceBearer} from "../../../../../lib/service-token";
import {readBoundedBody} from "../../../../../lib/bounded-body";
import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig}
 from "../../../../../lib/operations-auth";
import {safeSegments,isAllowed,safeQuery} from "../../../../../lib/patient-portal/proxy-policy";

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
 * Carries one call to the service. The address must be on the fixed list; the session token is exchanged for one the service accepts ("portal"); a
 * change also needs origin and form token. A change without an idempotency key is refused, because a repeat could then write twice. A status the
 * service is not expected to give becomes 503.
 */
async function proxy(request:NextRequest,context:Context,method:"GET"|"POST"){
 let auth,origin;
 try{auth=opsConfig();origin=portalOrigin();}catch{return send("portal_not_configured",503);}
 const parts=(await context.params).segments;
 if(!safeSegments(parts))return send("invalid_path",404);
 const path=parts.join("/");
 if(!isAllowed(method,path))return send("route_denied",404);
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"portal");
 if(!exchange.ok)return send(exchange.error,exchange.status);
 const token=exchange.token;
 if(!token||token.length<80||token.length>16000)return send("identity_denied",401);
 if(method==="POST"&&(!opsCheckOrigin(request,auth)||!opsCheckCsrf(request)))
  return send("csrf_denied",403);
 const query=safeQuery(path,request.nextUrl.searchParams);
 if(!query)return send("unsupported_filter",400);
 const endpoint=new URL("/api/v1/portal/"+path,origin);
 query.forEach((v,k)=>endpoint.searchParams.set(k,v));
 let body:string|undefined;
 const headers:Record<string,string>={"Authorization":"Bearer "+token,"Accept":"application/json"};
 if(method==="POST"){
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")
   return send("json_required",415);
  const key=request.headers.get("idempotency-key")||"";
  if(!/^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/.test(key))
   return send("idempotency_key_required",422);
  const len=Number(request.headers.get("content-length")||"0");
  if(!Number.isFinite(len)||len>32768)return send("payload_too_large",413);
  const read=await readBoundedBody(request,32768);
  if(!read.ok)return send(read.status===413?"payload_too_large":"invalid_json",read.status);
  body=read.text;
  try{
   const data=JSON.parse(body);
   if(data===null||Array.isArray(data)||typeof data!=="object")throw Error();
  }catch{return send("invalid_json",400);}
  headers["Idempotency-Key"]=key;headers["Content-Type"]="application/json";
 }
 try{
  const response=await fetch(endpoint,{method,headers,body,redirect:"error",
   cache:"no-store",signal:AbortSignal.timeout(9000)});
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
