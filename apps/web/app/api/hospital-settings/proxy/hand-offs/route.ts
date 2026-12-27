import {serviceBearer} from "../../../../../lib/service-token";
import {NextRequest,NextResponse} from "next/server";
import {readBoundedBody} from "../../../../../lib/bounded-body";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../../../../../lib/operations-auth";
import {upstreamRoute} from "../../../../../lib/hospital-settings/proxy-policy";
/**
 * Links between services and undelivered hand-offs (clinical-core V1244), for the administrator's Health page (operations session).
 *   GET  -> GET  /api/v1/clinical/hand-offs                        every link, and the messages nobody received
 *   POST {eventId,commandId} -> POST /api/v1/clinical/hand-offs/{eventId}/send-again
 *   POST {eventId,commandId,reason} -> POST /api/v1/clinical/hand-offs/{eventId}/told-another-way
 * The event is named in the body because the page posts to this one path. No query, no scope from the browser: the clinical service checks the
 * clinical:hand_offs right and the facility scope (contracts/openapi/medicuria-clinical-hand-offs-v1.json).
 */
const UUID=/^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/;
function fail(error:string,status:number){return NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});}
function origin(){
 const value=process.env.MEDICURIA_CLINICAL_API_ORIGIN;
 if(!value)throw Error("missing_origin");
 const parsed=new URL(value);
 if(parsed.protocol!=="https:"||parsed.username||parsed.password||parsed.search||parsed.hash||parsed.pathname!=="/")throw Error("invalid_origin");
 return parsed.origin;
}
/**
 * Reads the hand-offs or sends one command about them. Only the command id, and the reason of "told another way", are taken from the body and sent on; anything else typed there is dropped.
 */
async function proxy(request:NextRequest,method:"GET"|"POST"){
 let config,source;
 try{config=opsConfig();source=origin();}catch{return fail("cell_not_integrated",503);}
 if(request.nextUrl.searchParams.size!==0)return fail("unsupported_filter",400);
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"clinical");
 if(!exchange.ok)return fail(exchange.error,exchange.status);
 const access=exchange.token;
 if(!access||access.length<80||access.length>16000)return fail("identity_denied",401);
 let path=upstreamRoute("GET","hand-offs") as string;
 let body:string|undefined;
 const headers:Record<string,string>={"Accept":"application/json","Authorization":"Bearer "+access};
 if(method==="POST"){
  if(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))return fail("csrf_denied",403);
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return fail("json_required",415);
  const key=request.headers.get("idempotency-key")||"";
  if(!UUID.test(key))return fail("idempotency_key_required",422);
  const read=await readBoundedBody(request,4096);
  if(!read.ok)return fail(read.status===413?"payload_too_large":"malformed_request",read.status);
  let value:Record<string,unknown>;
  try{const x=JSON.parse(read.text);if(x===null||typeof x!=="object"||Array.isArray(x))throw Error();value=x;}catch{return fail("invalid_json",400);}
  const told=value.reason!==undefined;
  if(told&&(typeof value.reason!=="string"||value.reason.trim().length<3||value.reason.trim().length>300))return fail("reason_required",422);
  const upstream=upstreamRoute("POST","hand-offs",typeof value.eventId==="string"?value.eventId:undefined,told?"told-another-way":"send-again");
  if(!upstream||typeof value.commandId!=="string"||!UUID.test(value.commandId))return fail("route_denied",404);
  path=upstream;
  body=JSON.stringify({commandId:value.commandId.toLowerCase(),...(told?{reason:(value.reason as string).trim()}:{})});
  headers["Idempotency-Key"]=key;headers["Content-Type"]="application/json";
 }
 try{
  const res=await fetch(new URL(path,source),{method,headers,body,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000)});
  if(![200,201,202,400,401,403,404,409,415,422,503].includes(res.status))return fail("hand_offs_unavailable",503);
  const raw=await res.text();
  if(raw.length>262144)return fail("response_too_large",503);
  let value;
  try{value=JSON.parse(raw);}catch{return fail("hand_offs_protocol_error",503);}
  return NextResponse.json(value,{status:res.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return fail("hand_offs_unavailable",503);}
}
export async function GET(r:NextRequest){return proxy(r,"GET");}
export async function POST(r:NextRequest){return proxy(r,"POST");}
