import {serviceBearer} from "../../../../../lib/service-token";
import {NextRequest,NextResponse} from "next/server";
import {readBoundedBody} from "../../../../../lib/bounded-body";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../../../../../lib/operations-auth";
import {validSegments,policy,upstreamRoute,scopedQuery,validBody} from "../../../../../lib/attachments/proxy-policy";
/** M05 note attachment references (PA-04). Same token exchange, origin, CSRF and bounds as the diagnoses proxy; see lib/attachments/proxy-policy. */
type Context={params:Promise<{segments:string[]}>};
function fail(error:string,status:number){return NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});}
function origin(){
 const value=process.env.MEDICURIA_CLINICAL_API_ORIGIN;
 if(!value)throw Error("missing_origin");
 const parsed=new URL(value);
 if(parsed.protocol!=="https:"||parsed.username||parsed.password||parsed.search||parsed.hash||parsed.pathname!=="/")throw Error("invalid_origin");
 return parsed.origin;
}
/**
 * Carries one call to the service. The address must be on the fixed list; the session token is exchanged for one the service accepts ("clinical"); a
 * change also needs origin and form token. A status the service is not expected to give becomes 503.
 */
async function proxy(request:NextRequest,context:Context,method:"GET"|"POST"){
 let config,source;
 try{config=opsConfig();source=origin();}catch{return fail("attachments_not_configured",503);}
 const segments=(await context.params).segments;
 if(!validSegments(segments))return fail("invalid_path",404);
 const route=segments.join("/");
 if(!policy(method,route))return fail("route_denied",404);
 const path=upstreamRoute(method,route);
 if(!path)return fail("route_denied",404);
 const search=scopedQuery(request.nextUrl.searchParams);
 if(!search)return fail("unsupported_filter",400);
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"clinical");
 if(!exchange.ok)return fail(exchange.error,exchange.status);
 const access=exchange.token;
 if(!access||access.length<80||access.length>16000)return fail("identity_denied",401);
 if(method==="POST"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request)))return fail("csrf_denied",403);
 let body:string|undefined;
 const headers:Record<string,string>={"Accept":"application/json","Authorization":"Bearer "+access};
 if(method==="POST"){
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return fail("json_required",415);
  const length=Number(request.headers.get("content-length")||"0");
  if(!Number.isFinite(length)||length>4096)return fail("payload_too_large",413);
  const read=await readBoundedBody(request,4096);
  if(!read.ok)return fail(read.status===413?"payload_too_large":"malformed_request",read.status);
  let parsed:unknown;
  try{parsed=JSON.parse(read.text);}catch{return fail("invalid_json",400);}
  if(!validBody(route,parsed))return fail("invalid_request",400);
  // Re-serialised so the upstream length check sees exactly what is sent.
  body=JSON.stringify(parsed);
  headers["Content-Type"]="application/json";
 }
 try{
  const res=await fetch(new URL(path,source),{method,headers,body,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000)});
  if(![200,201,202,400,401,403,404,409,415,422,503].includes(res.status))return fail("attachments_upstream_unavailable",503);
  const raw=await res.text();
  if(raw.length>1048576)return fail("response_too_large",503);
  let value:unknown;
  try{value=JSON.parse(raw);}catch{return fail("attachments_protocol_error",503);}
  // The clinical service answers problems as {status,error|code,...}; pass its code through as {error}.
  if(!res.ok&&value&&typeof value==="object"&&!("error" in value)){const v=value as Record<string,unknown>;value={error:typeof v.code==="string"?v.code:typeof v.title==="string"?v.title:"request_failed"};}
  return NextResponse.json(value,{status:res.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return fail("attachments_unavailable",503);}
}
export async function GET(r:NextRequest,c:Context){return proxy(r,c,"GET");}
export async function POST(r:NextRequest,c:Context){return proxy(r,c,"POST");}
