import {NextRequest,NextResponse} from "next/server";
import {readBoundedBody} from "../../../../../lib/bounded-body";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig}
 from "../../../../../lib/operations-auth";
import {validSegments,policy,upstreamRoute,scopedQuery,pharmacyModuleState,answerLimit,requestLimit,answerWaitMs} from "../../../../../lib/pharmacy/proxy-policy";
import {serviceBearer} from "../../../../../lib/service-token";
import {pharmacyWitnessBody,subjectOf} from "../../../../../lib/pharmacy/witness-pin.mjs";
/** M13 pharmacy BFF. GATED BUILD (Issue #71): refuses with 503 module_not_authorized unless explicitly enabled AND authorised; 503 cell_not_integrated until a trusted origin exists. */
type Context={params:Promise<{segments:string[]}>};
function fail(error:string,status:number){
 return NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});
}
/**
 * The address of the service, from the server's settings. Only a plain https origin is accepted, so a wrong setting is answered as "not configured"
 * and never receives a token.
 */
function origin(){
 const value=process.env.MEDICURIA_PHARMACY_API_ORIGIN;
 if(!value)throw Error("missing_origin");
 const parsed=new URL(value);
 if(parsed.protocol!=="https:"||parsed.username||parsed.password||parsed.search||
   parsed.hash||parsed.pathname!=="/")throw Error("invalid_origin");
 return parsed.origin;
}
/**
 * Carries one call to the service. A module that is switched off refuses first, before anything else is read. The address must be on the fixed list;
 * a change needs origin and form token; then the session token is exchanged for one this service accepts and is itself never forwarded. A change
 * without an idempotency key is refused, because a repeat could then write twice. A status the service is not expected to give becomes 503.
 */
async function proxy(request:NextRequest,context:Context,method:"GET"|"POST"){
 // dark by default: nothing below this line runs, and no upstream is contacted, until both settings are present
 if(pharmacyModuleState(process.env)!=="enabled")return fail("module_not_authorized",503);
 let config,source;
 try{config=opsConfig();source=origin();}catch{return fail("cell_not_integrated",503);}
 const segments=(await context.params).segments;
 if(!validSegments(segments))return fail("invalid_path",404);
 const route=segments.join("/");
 if(!policy(method,route))return fail("route_denied",404);
 const access=request.cookies.get(OPS_COOKIE.token)?.value;
 if(!access||access.length<80||access.length>16000)return fail("identity_denied",401);
 if(method==="POST"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request)))
  return fail("csrf_denied",403);
 const search=scopedQuery(method,request.nextUrl.searchParams,route);
 if(!search)return fail("unsupported_filter",400);
 const endpoint=new URL(upstreamRoute(route),source);
 endpoint.search=search.toString();
 // The session token is for the web client only, so pharmacy-core would refuse it. It is exchanged (RFC 8693) and never forwarded; an exchange failure refuses the call.
 const exchanged=await serviceBearer(access,"pharmacy");
 if(!exchanged.ok)return fail(exchanged.error,exchanged.status);
 let body:string|undefined;
 const headers:Record<string,string>={"Accept":"application/json","Authorization":"Bearer "+exchanged.token};
 if(method==="POST"){
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")
   return fail("json_required",415);
  const key=request.headers.get("idempotency-key")||"";
  if(!/^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/.test(key))
   return fail("idempotency_key_required",422);
  const length=Number(request.headers.get("content-length")||"0");
  // 8192 bytes, except the two opening-stock routes that carry a file (requestLimit).
  const most=requestLimit(method,route);
  if(!Number.isFinite(length)||length>most)return fail("payload_too_large",413);
  const read=await readBoundedBody(request,most);
  if(!read.ok)return fail(read.status===413?"payload_too_large":"malformed_request",read.status);
  body=read.text;
  let given:Record<string,unknown>;
  try{const x=JSON.parse(body);if(x===null||typeof x!=="object"||Array.isArray(x))throw Error();given=x;}
  catch{return fail("invalid_json",400);}
  // The second person's staff ID and PIN stop here: pharmacy-core gets the signed proof instead.
  const witness=await pharmacyWitnessBody(route,given,subjectOf(exchanged.token));
  if(!witness.body)return fail(witness.error,witness.status);
  if(witness.body!==given)body=JSON.stringify(witness.body);
  headers["Idempotency-Key"]=key;headers["Content-Type"]="application/json";
 }
 try{
  const res=await fetch(endpoint,{method,headers,body,cache:"no-store",
   redirect:"error",signal:AbortSignal.timeout(answerWaitMs(route))});
  if(![200,201,202,400,401,403,404,405,409,415,422,503].includes(res.status))
   return fail("pharmacy_upstream_unavailable",503);
  const raw=await res.text();
  if(raw.length>answerLimit(route))return fail("response_too_large",503);
  let value;
  try{value=JSON.parse(raw);}catch{return fail("pharmacy_protocol_error",503);}
  return NextResponse.json(value,{status:res.status,headers:{
   "Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return fail("pharmacy_unavailable",503);}
}
export async function GET(r:NextRequest,c:Context){return proxy(r,c,"GET");}
export async function POST(r:NextRequest,c:Context){return proxy(r,c,"POST");}
