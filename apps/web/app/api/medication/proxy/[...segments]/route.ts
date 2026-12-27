/**
 * Web door to the prescribing service. Answers 503 until the module is switched on with its authorisation reference. The address shape and the size of
 * what is sent are checked here; the service decides who may prescribe.
 */
import {handleMedicationRequest,moduleAuthorized,bodyLimit} from "../../../../../lib/medication/medication-bff.mjs";
import {readBoundedBody} from "../../../../../lib/bounded-body";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments:string[]}>};
const headers={"Cache-Control":"no-store, private","Content-Type":"application/json; charset=utf-8","X-Content-Type-Options":"nosniff"};
function fail(status:number,code:string):Response{return new Response(JSON.stringify({status,code}),{status,headers});}
/** M08 medication BFF [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]: /api/medication/proxy/<verb>[/<uuid>[-<version>]]. Every route is 503 module_not_authorized until MEDICURIA_M08_ENABLED=true AND MEDICURIA_M08_AUTHORIZATION_REF are set. */
async function run(request:Request,context:Context,method:"GET"|"POST"):Promise<Response>{
 if(!moduleAuthorized())return fail(503,"module_not_authorized");
 const segments=(await context.params).segments;
 if(!Array.isArray(segments)||segments.length<1||segments.length>2||!segments.every(x=>typeof x==="string"&&/^[a-zA-Z0-9-]{1,46}$/.test(x)))return fail(404,"not_found");
 let body:string|null=null;
 if(method==="POST"){
  const limit=bodyLimit(segments[0]);
  const length=Number(request.headers.get("content-length")||"0");
  if(!Number.isFinite(length)||length>limit)return fail(413,"payload_too_large");
  const read=await readBoundedBody(request,limit);
  if(!read.ok)return fail(read.status,read.status===413?"payload_too_large":"invalid_request");
  body=read.text;
 }
 return handleMedicationRequest(request,segments[0],segments[1]??null,body);
}
export async function GET(request:Request,context:Context):Promise<Response>{return run(request,context,"GET");}
export async function POST(request:Request,context:Context):Promise<Response>{return run(request,context,"POST");}
