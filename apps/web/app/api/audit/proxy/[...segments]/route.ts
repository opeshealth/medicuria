/**
 * Web door to the audit service. Only the addresses and filters on its fixed list pass; the access token stays in the server-side cookie, a change needs
 * the page's own origin and form token, and bodies and answers have a size limit. Each write also carries an idempotency key, so a retry after a lost
 * answer is not done twice.
 */
import {serviceBearer} from "../../../../../lib/service-token";
import {readBoundedBody} from "../../../../../lib/bounded-body";
import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsConfig,opsCheckCsrf,opsCheckOrigin}
 from "../../../../../lib/operations-auth";
import {safeSegments,allowed,query,limitsOf} from "../../../../../lib/audit/proxy-policy";
import {lineNames} from "../../../../../lib/audit/line-names.mjs";

type Context={params:Promise<{segments:string[]}>};
function fail(error:string,status:number){
 return NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});
}
/**
 * The address of the service, from the server's settings. Only a plain https origin is accepted, so a wrong setting is answered as "not configured"
 * and never receives a token.
 */
function auditOrigin(){
 const raw=process.env.MEDICURIA_AUDIT_API_ORIGIN;
 if(!raw)throw Error("audit_not_configured");
 const url=new URL(raw);
 if(url.protocol!=="https:"||url.pathname!=="/"||url.username||url.password||
    url.search||url.hash)throw Error("audit_not_configured");
 return url.origin;
}
/**
 * Carries one call to the service. The address must be on the fixed list; the session token is exchanged for one the service accepts ("audit"); a
 * change also needs origin and form token. A change without an idempotency key is refused, because a repeat could then write twice. A status the
 * service is not expected to give becomes 503.
 */
async function proxy(request:NextRequest,context:Context,method:"GET"|"POST"){
 let config,origin;
 try{config=opsConfig();origin=auditOrigin();}catch{return fail("audit_not_configured",503);}
 const parts=(await context.params).segments;
 if(!safeSegments(parts))return fail("invalid_path",404);
 const route=parts.join("/");
 if(!allowed(method,route))return fail("route_denied",404);
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"audit");
 if(!exchange.ok)return fail(exchange.error,exchange.status);
 const bearer=exchange.token;
 if(!bearer||bearer.length<80||bearer.length>16000)return fail("identity_denied",401);
 if(method==="POST"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request)))
  return fail("csrf_denied",403);
 const qs=query(route,request.nextUrl.searchParams);
 if(!qs)return fail("unsupported_filter",400);
 const endpoint=new URL("/api/v1/audit/"+route,origin);
 qs.forEach((v,k)=>endpoint.searchParams.set(k,v));
 const headers:Record<string,string>={"Accept":"application/json","Authorization":"Bearer "+bearer};
 let body:string|undefined;
 if(method==="POST"){
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")
   return fail("json_required",415);
  const key=request.headers.get("idempotency-key")||"";
  if(!/^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/.test(key))
   return fail("idempotency_key_required",422);
  const hinted=Number(request.headers.get("content-length")||"0");
  if(!Number.isFinite(hinted)||hinted>32768)return fail("payload_too_large",413);
  const read=await readBoundedBody(request,32768);
  if(!read.ok)return fail(read.status===413?"payload_too_large":"malformed_request",read.status);
  body=read.text;
  try{
   const obj=JSON.parse(body);
   if(!obj||Array.isArray(obj)||typeof obj!=="object")throw Error();
  }catch{return fail("malformed_request",400);}
  headers["Idempotency-Key"]=key;headers["Content-Type"]="application/json";
 }
 const limits=limitsOf(route);
 try{
  const res=await fetch(endpoint,{method,headers,body,cache:"no-store",
   redirect:"error",signal:AbortSignal.timeout(limits.ms)});
  if(![200,201,202,400,401,403,404,409,415,422,503].includes(res.status))
   return fail("audit_upstream_unavailable",503);
  const raw=await res.text();
  if(raw.length>limits.bytes)return fail("response_too_large",503);
  let value;
  try{value=JSON.parse(raw);}catch{return fail("audit_protocol_error",503);}
  if(route==="activity/people"&&res.status===200){
   const names=await lineNames(value);
   return NextResponse.json(names.body,{status:names.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
  }
  return NextResponse.json(value,{status:res.status,headers:{
   "Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return fail("audit_unavailable",503);}
}
export async function GET(request:NextRequest,context:Context){return proxy(request,context,"GET");}
export async function POST(request:NextRequest,context:Context){return proxy(request,context,"POST");}
