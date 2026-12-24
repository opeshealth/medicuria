/**
 * Web door to the allergy service. Answers 503 until the module is switched on with its authorisation reference. One verb and at most one identifier per
 * address, with a size limit on what is sent.
 */
import {handleAllergyRequest,moduleAuthorized} from "../../../../../lib/allergies/allergy-bff.mjs";
import {readBoundedBody} from "../../../../../lib/bounded-body";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments:string[]}>};
const headers={"Cache-Control":"no-store, private","Content-Type":"application/json; charset=utf-8","X-Content-Type-Options":"nosniff"};
function fail(status:number,code:string):Response{return new Response(JSON.stringify({status,code}),{status,headers});}
/** M07 allergies BFF [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]: /api/allergies/proxy/<verb>/<uuid> (and /api/allergies/proxy/pending). Every route is 503 module_not_authorized until MEDICURIA_M07_ENABLED=true AND MEDICURIA_M07_AUTHORIZATION_REF are set. */
async function run(request:Request,context:Context,method:"GET"|"POST"):Promise<Response>{
 if(!moduleAuthorized())return fail(503,"module_not_authorized");
 const segments=(await context.params).segments;
 if(!Array.isArray(segments)||segments.length<1||segments.length>2||!segments.every(x=>typeof x==="string"&&/^[a-zA-Z0-9-]{1,40}$/.test(x)))return fail(404,"not_found");
 // Only the facility checker worklist and the summaries of a list have no subject; every other verb needs exactly one identifier (the BFF refuses a mismatch either way).
 if(segments.length===1&&!["pending","summaries"].includes(segments[0]))return fail(404,"not_found");
 let body:string|null=null;
 if(method==="POST"){
  const length=Number(request.headers.get("content-length")||"0");
  if(!Number.isFinite(length)||length>8192)return fail(413,"payload_too_large");
  const read=await readBoundedBody(request,8192);
  if(!read.ok)return fail(read.status,read.status===413?"payload_too_large":"invalid_request");
  body=read.text;
 }
 return handleAllergyRequest(request,segments[0],segments.length===2?segments[1]:null,body);
}
export async function GET(request:Request,context:Context):Promise<Response>{return run(request,context,"GET");}
export async function POST(request:Request,context:Context):Promise<Response>{return run(request,context,"POST");}
