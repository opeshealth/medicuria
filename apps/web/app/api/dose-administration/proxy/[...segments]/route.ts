/**
 * Web door to the service that records doses given. Answers 503 until the module is switched on with its authorisation reference. The address shape and
 * the size of what is sent are checked here; the service decides who may record a dose.
 */
import {handleDoseAdministrationRequest,moduleAuthorized} from "../../../../../lib/dose-administration/dose-administration-bff.mjs";
import {readBoundedBody} from "../../../../../lib/bounded-body";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments:string[]}>};
const headers={"Cache-Control":"no-store, private","Content-Type":"application/json; charset=utf-8","X-Content-Type-Options":"nosniff"};
function fail(status:number,code:string):Response{return new Response(JSON.stringify({status,code}),{status,headers});}
/** M09 BFF [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]: /api/dose-administration/proxy/<verb>/<uuid>, and GET /api/dose-administration/proxy/worklist[?page=&size=], /witnessRequests and /pickLists. Every route is 503 module_not_authorized until MEDICURIA_M09_ENABLED=true AND MEDICURIA_M09_AUTHORIZATION_REF are set. */
async function run(request:Request,context:Context,method:"GET"|"POST"):Promise<Response>{
 if(!moduleAuthorized())return fail(503,"module_not_authorized");
 const segments=(await context.params).segments;
 if(!Array.isArray(segments)||!segments.every(x=>typeof x==="string"&&/^[a-zA-Z0-9-]{1,40}$/.test(x)))return fail(404,"not_found");
 // The role-home worklist is the one verb without a subject: /api/dose-administration/proxy/worklist.
 if(segments.length===1&&segments[0]==="worklist"&&method==="GET")return handleDoseAdministrationRequest(request,"worklist",null,null);
 // The witness worklist and the governed pick lists also take no subject.
 if(segments.length===1&&(segments[0]==="witnessRequests"||segments[0]==="pickLists"||segments[0]==="countersignQueue"||segments[0]==="daySummary")&&method==="GET")return handleDoseAdministrationRequest(request,segments[0],null,null);
 if(segments.length!==2)return fail(404,"not_found");
 let body:string|null=null;
 if(method==="POST"){
  const length=Number(request.headers.get("content-length")||"0");
  if(!Number.isFinite(length)||length>8192)return fail(413,"payload_too_large");
  const read=await readBoundedBody(request,8192);
  if(!read.ok)return fail(read.status,read.status===413?"payload_too_large":"invalid_request");
  body=read.text;
 }
 return handleDoseAdministrationRequest(request,segments[0],segments[1],body);
}
export async function GET(request:Request,context:Context):Promise<Response>{return run(request,context,"GET");}
export async function POST(request:Request,context:Context):Promise<Response>{return run(request,context,"POST");}
