import {serviceBearer} from "../../../../../lib/service-token";
import {NextRequest,NextResponse} from "next/server";
import {readBoundedBody} from "../../../../../lib/bounded-body";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../../../../../lib/operations-auth";
import {upstreamRoute} from "../../../../../lib/hospital-settings/proxy-policy";
/**
 * Signed notes of one patient for the hospital director, when the hospital opened this (clinical-core, rule note.director_reads; operations session).
 *   GET  -> GET  /api/v1/clinical/director-notes         whether it is open
 *   POST {patientNumber} -> the list; POST {patientNumber,encounterId,noteId} -> /open, one note
 * Reading only. The patient's number travels in the body, never in the address. The clinical service checks the right, the rule and the patient's consent, and
 * records every opening (contracts/openapi/medicuria-clinical-workflow-rules-v1.json).
 */
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/,NUMBER=/^[A-Za-z0-9-]{1,40}$/;
function fail(error:string,status:number){return NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});}
function origin(){
 const value=process.env.MEDICURIA_CLINICAL_API_ORIGIN;
 if(!value)throw Error("missing_origin");
 const parsed=new URL(value);
 if(parsed.protocol!=="https:"||parsed.username||parsed.password||parsed.search||parsed.hash||parsed.pathname!=="/")throw Error("invalid_origin");
 return parsed.origin;
}
/** Asks whether it is open, or reads the list or one note. A reading needs origin and form token, because it is recorded. */
async function proxy(request:NextRequest,method:"GET"|"POST"){
 let config,source;
 try{config=opsConfig();source=origin();}catch{return fail("cell_not_integrated",503);}
 if(request.nextUrl.searchParams.size!==0)return fail("unsupported_filter",400);
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"clinical");
 if(!exchange.ok)return fail(exchange.error,exchange.status);
 const access=exchange.token;
 if(!access||access.length<80||access.length>16000)return fail("identity_denied",401);
 let path=upstreamRoute("GET","director-notes") as string;
 let body:string|undefined;
 const headers:Record<string,string>={"Accept":"application/json","Authorization":"Bearer "+access};
 if(method==="POST"){
  if(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))return fail("csrf_denied",403);
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return fail("json_required",415);
  const read=await readBoundedBody(request,4096);
  if(!read.ok)return fail(read.status===413?"payload_too_large":"malformed_request",read.status);
  let value:Record<string,unknown>;
  try{const x=JSON.parse(read.text);if(x===null||typeof x!=="object"||Array.isArray(x))throw Error();value=x;}catch{return fail("invalid_json",400);}
  const {patientNumber,encounterId,noteId}=value,one=encounterId!==undefined||noteId!==undefined;
  if(typeof patientNumber!=="string"||!NUMBER.test(patientNumber)||one&&(typeof encounterId!=="string"||!UUID.test(encounterId)||typeof noteId!=="string"||!UUID.test(noteId)))return fail("invalid_request",400);
  path=upstreamRoute("POST","director-notes",undefined,one?"open":"list") as string;
  body=JSON.stringify(one?{patientNumber,encounterId,noteId}:{patientNumber});
  headers["Content-Type"]="application/json";
 }
 try{
  const res=await fetch(new URL(path,source),{method,headers,body,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000)});
  if(![200,201,202,400,401,403,404,409,415,422,503].includes(res.status))return fail("service_unavailable",503);
  const raw=await res.text();
  if(raw.length>1048576)return fail("response_too_large",503);
  let value;
  try{value=JSON.parse(raw);}catch{return fail("service_protocol_error",503);}
  return NextResponse.json(value,{status:res.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return fail("service_unavailable",503);}
}
export async function GET(r:NextRequest){return proxy(r,"GET");}
export async function POST(r:NextRequest){return proxy(r,"POST");}
