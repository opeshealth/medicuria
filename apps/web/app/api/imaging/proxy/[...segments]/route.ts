/**
 * Web door to the imaging service (clinical). Only the addresses and filters on its fixed list pass; the access token stays in the server-side cookie, a
 * change needs the page's own origin and form token, and bodies and answers have a size limit. Each write also carries an idempotency key, so a retry
 * after a lost answer is not done twice. The reason for opening a restricted record is passed on when one was given.
 */
import {serviceBearer} from "../../../../../lib/service-token";
import {ASK_HEADER} from "../../../../../lib/restricted-records/record-reason.mjs";
import {NextRequest,NextResponse} from "next/server";
import {readBoundedBody} from "../../../../../lib/bounded-body";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig}
 from "../../../../../lib/operations-auth";
import {validSegments,upstreamRoute,scopedQuery,moduleAuthorized,keyMatchesCommand,pinnedViewer,REFUSAL,NOT_INTEGRATED}
 from "../../../../../lib/imaging/proxy-policy";
type Context={params:Promise<{segments:string[]}>};
const MAX_BODY=65536;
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
 * Carries one call to the service. A module that is switched off refuses first, before anything else is read. The address must be on the fixed list;
 * the session token is exchanged for one the service accepts ("clinical"); a change also needs origin and form token. A change without an idempotency
 * key is refused, because a repeat could then write twice. A status the service is not expected to give becomes 503.
 */
async function proxy(request:NextRequest,context:Context,method:"GET"|"POST"){
 // 1. dark by default: nothing below runs unless the module is authorized (flag AND authorization reference)
 if(!moduleAuthorized(process.env))return fail(REFUSAL,503);
 // 2. fail closed until a trusted clinical cell is wired
 let config,source;
 try{config=opsConfig();source=origin();}catch{return fail(NOT_INTEGRATED,503);}
 const segments=(await context.params).segments;
 if(!validSegments(segments))return fail("invalid_path",404);
 const route=segments.join("/");
 const path=upstreamRoute(method,route);
 if(!path)return fail("route_denied",404);
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"clinical");
 if(!exchange.ok)return fail(exchange.error,exchange.status);
 const access=exchange.token;
 if(!access||access.length<80||access.length>16000)return fail("identity_denied",401);
 if(method==="POST"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request)))
  return fail("csrf_denied",403);
 const search=scopedQuery(method,request.nextUrl.searchParams);
 if(!search)return fail("unsupported_filter",400);
 const endpoint=new URL(path,source);
 let body:string|undefined;
 const headers:Record<string,string>={"Accept":"application/json","Authorization":"Bearer "+access};
 if(method==="GET")Object.assign(headers,ASK_HEADER); // a marked record asks its reader for a reason (record-reason.mjs)
 if(method==="POST"){
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")
   return fail("json_required",415);
  const key=request.headers.get("idempotency-key")||"";
  if(!/^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/.test(key))
   return fail("idempotency_key_required",422);
  const length=Number(request.headers.get("content-length")||"0");
  if(!Number.isFinite(length)||length>MAX_BODY)return fail("payload_too_large",413);
  const read=await readBoundedBody(request,MAX_BODY);
  if(!read.ok)return fail(read.status===413?"payload_too_large":"malformed_request",read.status);
  body=read.text;
  let parsed:unknown;
  try{parsed=JSON.parse(body);if(parsed===null||typeof parsed!=="object"||Array.isArray(parsed))throw Error();}
  catch{return fail("invalid_json",400);}
  if(!keyMatchesCommand(key,parsed))return fail("idempotency_key_mismatch",400);
  // The service accepts an Idempotency-Key only when it equals the body commandId; actions without one (approve, retire, sync) must not carry the header.
  if((parsed as Record<string,unknown>).commandId!==undefined)headers["Idempotency-Key"]=key;
  headers["Content-Type"]="application/json";
 }
 try{
  const res=await fetch(endpoint,{method,headers,body,cache:"no-store",
   redirect:"error",signal:AbortSignal.timeout(9000)});
  if(![200,201,202,400,401,403,404,409,415,422,503].includes(res.status))
   return fail("imaging_upstream_unavailable",503);
  const raw=await res.text();
  if(raw.length>1048576)return fail("response_too_large",503);
  let value;
  try{value=JSON.parse(raw);}catch{return fail("imaging_protocol_error",503);}
  if(route.endsWith("/viewer-launch"))value=pinnedViewer(value,process.env.MEDICURIA_M12_PACS_VIEWER_ORIGIN);
  return NextResponse.json(value,{status:res.status,headers:{
   "Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return fail("imaging_unavailable",503);}
}
export async function GET(r:NextRequest,c:Context){return proxy(r,c,"GET");}
export async function POST(r:NextRequest,c:Context){return proxy(r,c,"POST");}
