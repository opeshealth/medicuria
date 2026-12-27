import {serviceBearer} from "../../../../../lib/service-token";
import {NextRequest,NextResponse} from "next/server";
import {readBoundedBody} from "../../../../../lib/bounded-body";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../../../../../lib/operations-auth";
import {upstreamRoute} from "../../../../../lib/hospital-settings/proxy-policy";
/**
 * Hospital workflow rules (clinical-core V504), for the settings screen (operations session, as every settings row).
 *   GET  -> GET  /api/v1/clinical/workflow-rules          every triage blocker with its value in force
 *   POST {key,commandId,enabled,reasonCode,version?} -> POST /api/v1/clinical/workflow-rules/{key}   a new version of one rule
 * The rule is named in the body because the screen posts every rule to this one path. No query, no scope from the browser: the clinical service
 * checks the clinical:workflow_rules right, the facility scope and the stale version (contracts/openapi/medicuria-clinical-workflow-rules-v1.json).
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
/** Reads the rules or sends a new version of one. A change needs origin, form token and an idempotency key. */
async function proxy(request:NextRequest,method:"GET"|"POST"){
 let config,source;
 try{config=opsConfig();source=origin();}catch{return fail("cell_not_integrated",503);}
 if(request.nextUrl.searchParams.size!==0)return fail("unsupported_filter",400);
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"clinical");
 if(!exchange.ok)return fail(exchange.error,exchange.status);
 const access=exchange.token;
 if(!access||access.length<80||access.length>16000)return fail("identity_denied",401);
 let path=upstreamRoute("GET","workflow-rules") as string;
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
  const ruleUpstream=upstreamRoute("POST","workflow-rules",typeof value.key==="string"?value.key:undefined);
  if(!ruleUpstream)return fail("route_denied",404);
  path=ruleUpstream;
  const {key:_rule,...rest}=value;
  body=JSON.stringify(rest);
  headers["Idempotency-Key"]=key;headers["Content-Type"]="application/json";
 }
 try{
  const res=await fetch(new URL(path,source),{method,headers,body,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000)});
  if(![200,201,202,400,401,403,404,409,415,422,503].includes(res.status))return fail("workflow_rules_unavailable",503);
  const raw=await res.text();
  if(raw.length>262144)return fail("response_too_large",503);
  let value;
  try{value=JSON.parse(raw);}catch{return fail("workflow_rules_protocol_error",503);}
  return NextResponse.json(value,{status:res.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return fail("workflow_rules_unavailable",503);}
}
export async function GET(r:NextRequest){return proxy(r,"GET");}
export async function POST(r:NextRequest){return proxy(r,"POST");}
