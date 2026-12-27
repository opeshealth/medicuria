import {NextRequest,NextResponse} from "next/server";
import {moduleAuthorized} from "../../../../../lib/issue71-module-gate.mjs";
import {serviceBearer} from "../../../../../lib/service-token";
import {askWithArrivingRights} from "../../../../../lib/identity-and-access/arriving-rights.mjs";
import {readBoundedBody} from "../../../../../lib/bounded-body";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../../../../../lib/operations-auth";
import {isSearchedList,searchQuestion,searchedPath,upstreamPath} from "../../../../../lib/billing-and-cashier/proxy-policy";
import {BILLING_FIELDS,plainFields} from "../../../../../lib/plain-label.mjs";

/**
 * Search in the patient accounts, invoices, payments, deposits or charges not yet invoiced. The typed words can be a patient's name or phone number, so the browser sends
 * them in the body, like the patient search, and they are never part of its address. This stays a read: the service is asked with GET, by the
 * person's own token, and it decides who may read the list and records the search. Nothing is written, so no idempotency key is asked for.
 */
function send(error:string,status:number){return NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});}
export async function POST(request:NextRequest,context:{params:Promise<{list:string}>}){
 if(!moduleAuthorized("M19",process.env))return send("module_not_authorized",503);
 let config;
 try{config=opsConfig();}catch{return send("billing_not_configured",503);}
 const {list}=await context.params;
 if(!isSearchedList(list))return send("route_denied",404);
 const exchanged=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"operations");
 if(!exchanged.ok)return send(exchanged.error,exchanged.status);
 const token=exchanged.token;
 if(!token||token.length>16000||token.length<80)return send("identity_denied",401);
 if(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))return send("csrf_denied",403);
 if(request.nextUrl.search)return send("unsupported_filter",400);
 if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return send("json_required",415);
 const read=await readBoundedBody(request,2048);
 if(!read.ok)return send(read.status===413?"payload_too_large":"malformed_request",read.status);
 let question:URLSearchParams|null=null;
 try{question=searchQuestion(JSON.parse(read.text));}catch{/* not JSON: refused below */}
 if(!question)return send("malformed_request",400);
 const url=new URL(upstreamPath(searchedPath(list)),config.apiOrigin);
 url.search=question.toString();
 const headers={"Authorization":"Bearer "+token,"Accept":"application/json"};
 try{
  const upstream=await askWithArrivingRights(url,()=>({method:"GET",headers,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)}));
  if(![200,400,401,403,404,409,422,503].includes(upstream.status))return send("billing_unavailable",503);
  const raw=await upstream.text();
  if(raw.length>2097152)return send("billing_unavailable",503);
  return NextResponse.json(plainFields(JSON.parse(raw),BILLING_FIELDS),{status:upstream.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return send("billing_unavailable",503);}
}
