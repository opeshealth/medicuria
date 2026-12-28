import {moduleAuthorized} from "../../../../../lib/issue71-module-gate.mjs";
import {serviceBearer} from "../../../../../lib/service-token";
import {askWithArrivingRights} from "../../../../../lib/identity-and-access/arriving-rights.mjs";
import {readBoundedBody} from "../../../../../lib/bounded-body";
import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../../../../../lib/operations-auth";
import {isAllowed,isSafeSegments,safeQuery,upstreamPath,isSettingsChange} from "../../../../../lib/billing-and-cashier/proxy-policy";
import {BILLING_FIELDS,plainFields} from "../../../../../lib/plain-label.mjs";

/**
 * Same-origin proxy for the M19 billing screens. Adds the bearer token from the HttpOnly operations session cookie,
 * enforces CSRF + Origin on writes, allow-lists every route and query key, and never exposes the M20 ledger
 * (/ledger/invoices, /ledger/allocations) routes. Scope (cell/facility) and grants come from the verified token on the
 * service; no IAM change is made here.
 */
type RouteContext={params:Promise<{segments:string[]}>};
function send(error:string,status:number){return NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});}
/**
 * Carries one call to the service. A module that is switched off refuses first, before anything else is read. The address must be on the fixed list;
 * the session token is exchanged for one the service accepts ("operations"); a change also needs origin and form token. A change without an
 * idempotency key is refused, because a repeat could then write twice. A status the service is not expected to give becomes 503.
 */
async function proxy(request:NextRequest,context:RouteContext,method:"GET"|"POST"){
 if(!moduleAuthorized("M19",process.env))return send("module_not_authorized",503);
 let config;
 try{config=opsConfig();}catch{return send("billing_not_configured",503);}
 const parts=(await context.params).segments;
 if(!isSafeSegments(parts))return send("invalid_path",404);
 const path=parts.join("/");
 if(!isAllowed(method,path))return send("route_denied",404);
 const exchanged=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"operations");
 if(!exchanged.ok)return send(exchanged.error,exchanged.status);
 const token=exchanged.token;
 if(!token||token.length>16000||token.length<80)return send("identity_denied",401);
 if(method==="POST"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request)))return send("csrf_denied",403);
 const query=safeQuery(request.nextUrl.searchParams,path);
 if(!query)return send("unsupported_filter",400);
 const url=new URL(upstreamPath(path),config.apiOrigin);
 query.forEach((v,k)=>url.searchParams.append(k,v));
 const headers:Record<string,string>={"Authorization":"Bearer "+token,"Accept":"application/json"};
 let body:string|undefined;
 if(method==="POST"){
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return send("json_required",415);
  const key=request.headers.get("idempotency-key")||"";
  if(!/^[0-9a-fA-F-]{36}$/.test(key))return send("idempotency_key_required",422);
  headers["Idempotency-Key"]=key;headers["Content-Type"]="application/json";
  const read=await readBoundedBody(request,16384);
  if(!read.ok)return send(read.status===413?"payload_too_large":"malformed_request",read.status);
  body=read.text;
  let parsed:Record<string,unknown>={};
  try{parsed=JSON.parse(body);if(!parsed||Array.isArray(parsed)||typeof parsed!=="object")throw Error();}
  catch{return send("malformed_request",400);}
  if(isSettingsChange(method,path)){
   if(parsed.commandId!==undefined&&String(parsed.commandId).toLowerCase()!==key.toLowerCase())return send("idempotency_key_mismatch",422);
   body=JSON.stringify({...parsed,commandId:key});
  }
 }
 // A share typed for an insurer is compared with the agreement of the insurance service (AgreedShare): billing reads it with the person's own insurance token.
 if(method==="POST"&&/^invoices\/[^/]+\/allocations(?:\/percent)?$/.test(path)){
  try{const ins=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"insurance");if(ins.ok&&ins.token&&ins.token.length>=80&&ins.token.length<=16000)headers["X-Medicuria-Insurance-Token"]=ins.token;}
  catch{/* insurance cannot be asked here: billing keeps the share and marks it as not checked */}
 }
 // A printed paper names the cashier: billing reads the staff register with the person's own HR token. Without it the paper says that the name is not available.
 if(method==="POST"&&path.startsWith("print/")&&!path.startsWith("print/templates")){
  try{const hr=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"hr");if(hr.ok&&hr.token&&hr.token.length>=80&&hr.token.length<=16000)headers["X-Medicuria-Hr-Token"]=hr.token;}
  catch{/* HR is not configured here: the paper is printed all the same */}
 }
 try{
  const upstream=await askWithArrivingRights(url,()=>({method,headers,body,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)}));
  if(![200,201,202,400,401,403,404,409,422,503].includes(upstream.status))return send("billing_unavailable",503);
  const raw=await upstream.text();
  if(raw.length>2097152)return send("billing_unavailable",503);
  let data;
  try{data=JSON.parse(raw);}catch{return send("billing_unavailable",503);}
  const plain=method==="GET"?plainFields(data,path.startsWith("config/")?[...BILLING_FIELDS,"name"]:BILLING_FIELDS):data;
  return NextResponse.json(plain,{status:upstream.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return send("billing_unavailable",503);}
}
export async function GET(request:NextRequest,context:RouteContext){return proxy(request,context,"GET");}
export async function POST(request:NextRequest,context:RouteContext){return proxy(request,context,"POST");}
