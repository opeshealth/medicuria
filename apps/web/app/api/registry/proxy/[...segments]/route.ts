/**
 * Web door to the patient registry service (clinical). Only the addresses and filters on its fixed list pass; the access token stays in the server-side
 * cookie, a change needs the page's own origin and form token, and bodies and answers have a size limit. Each write also carries an idempotency key, so
 * a retry after a lost answer is not done twice.
 */
import {serviceBearer} from "../../../../../lib/service-token";
import {NextRequest,NextResponse} from "next/server";
import {readBoundedBody} from "../../../../../lib/bounded-body";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig}
 from "../../../../../lib/operations-auth";
import {validSegments,policy,upstreamRoute,scopedQuery,namesQuery} from "../../../../../lib/registry/proxy-policy";
type Context={params:Promise<{segments:string[]}>};
function fail(error:string,status:number){
 return NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});
}
/**
 * The address of the service, from the server's settings. Only a plain https origin is accepted, so a wrong setting is answered as "not configured"
 * and never receives a token.
 */
function origin(){
 const value=process.env.MEDICURIA_CLINICAL_API_ORIGIN;
 if(!value)throw Error("missing_origin");
 const parsed=new URL(value);
 if(parsed.protocol!=="https:"||parsed.username||parsed.password||parsed.search||
   parsed.hash||parsed.pathname!=="/")throw Error("invalid_origin");
 return parsed.origin;
}
/**
 * Carries one call to the service. The address must be on the fixed list; the session token is exchanged for one the service accepts ("clinical"); a
 * change also needs origin and form token. A change without an idempotency key is refused, because a repeat could then write twice. A status the
 * service is not expected to give becomes 503.
 */
async function proxy(request:NextRequest,context:Context,method:"GET"|"POST"){
 let config,source;
 try{config=opsConfig();source=origin();}catch{return fail("registry_not_configured",503);}
 const segments=(await context.params).segments;
 if(!validSegments(segments))return fail("invalid_path",404);
 const route=segments.join("/");
 if(!policy(method,route))return fail("route_denied",404);
 const path=upstreamRoute(route);
 if(!path)return fail("route_denied",404);
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"clinical");
 if(!exchange.ok)return fail(exchange.error,exchange.status);
 const access=exchange.token;
 if(!access||access.length<80||access.length>16000)return fail("identity_denied",401);
 if(method==="POST"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request)))
  return fail("csrf_denied",403);
 const search=route==="names"?namesQuery(request.nextUrl.searchParams):scopedQuery(method,request.nextUrl.searchParams,route.startsWith("candidates/")||route.startsWith("attributes/")||route.startsWith("unmerge-preview/")||["attribute-codes","reversal-items","identity-proof-settings"].includes(route),route==="provisional-worklist"?200:100,route==="page"); // provisional-worklist: keyset limit/after
 if(!search)return fail("unsupported_filter",400);
 const endpoint=new URL(path,source);
 if(route==="names")endpoint.search="ids="+search.get("ids"); // ids and commas only: sent as written, the service reads the raw list
 else search.forEach((value,key)=>endpoint.searchParams.set(key,value));
 let body:string|undefined;
 const headers:Record<string,string>={"Accept":"application/json","Authorization":"Bearer "+access};
 if(method==="POST"){
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")
   return fail("json_required",415);
  const key=request.headers.get("idempotency-key")||"";
  if(!/^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/.test(key))
   return fail("idempotency_key_required",422);
  const length=Number(request.headers.get("content-length")||"0");
  if(!Number.isFinite(length)||length>8192)return fail("payload_too_large",413);
  const read=await readBoundedBody(request,8192);
  if(!read.ok)return fail(read.status===413?"payload_too_large":"malformed_request",read.status);
  body=read.text;
  try{const x=JSON.parse(body);if(x===null||typeof x!=="object"||Array.isArray(x))throw Error();}
  catch{return fail("invalid_json",400);}
  headers["Idempotency-Key"]=key;headers["Content-Type"]="application/json";
 }
 try{
  const res=await fetch(endpoint,{method,headers,body,cache:"no-store",
   redirect:"error",signal:AbortSignal.timeout(9000)});
  if(![200,201,202,400,401,403,404,409,415,422,429,503].includes(res.status))
   return fail("registry_upstream_unavailable",503);
  const raw=await res.text();
  if(raw.length>1048576)return fail("response_too_large",503);
  let value;
  try{value=JSON.parse(raw);}catch{return fail("registry_protocol_error",503);}
  return NextResponse.json(value,{status:res.status,headers:{
   "Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return fail("registry_unavailable",503);}
}
export async function GET(r:NextRequest,c:Context){return proxy(r,c,"GET");}
export async function POST(r:NextRequest,c:Context){return proxy(r,c,"POST");}
