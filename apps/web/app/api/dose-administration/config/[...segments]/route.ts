/**
 * Web door to the hospital's settings for giving medicines. Answers 503 until the module is switched on with its authorisation reference. Only the fixed
 * settings routes pass, with a size limit on what is sent.
 */
import {moduleAuthorized,upstream} from "../../../../../lib/dose-administration/dose-administration-bff.mjs";
import {handleGovernedConfig,administrationPolicyRoute,MAX_CONFIG_BODY} from "../../../../../lib/clinical/governed-config-bff.mjs";
import {readBoundedBody} from "../../../../../lib/bounded-body";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments:string[]}>};
const headers={"Cache-Control":"no-store, private","Content-Type":"application/json; charset=utf-8","X-Content-Type-Options":"nosniff"};
function fail(status:number,code:string):Response{return new Response(JSON.stringify({status,code}),{status,headers});}
/** Maker-checker governed configuration. Every route answers 503 module_not_authorized until the module gate is open. */
async function run(request:Request,context:Context,method:"GET"|"POST"):Promise<Response>{
 if(!moduleAuthorized())return fail(503,"module_not_authorized");
 const segments=(await context.params).segments;
 if(!Array.isArray(segments)||!segments.every(x=>typeof x==="string"&&/^[a-zA-Z0-9_-]{1,40}$/.test(x)))return fail(404,"not_found");
 const route=administrationPolicyRoute(segments);
 if(!route)return fail(404,"not_found");
 let body:string|null=null;
 if(method==="POST"){
  const read=await readBoundedBody(request,MAX_CONFIG_BODY);
  if(!read.ok)return fail(read.status,read.status===413?"payload_too_large":"invalid_request");
  body=read.text;
 }
 return handleGovernedConfig(request,route,body,{authorized:moduleAuthorized,upstream});
}
export async function GET(request:Request,context:Context):Promise<Response>{return run(request,context,"GET");}
export async function POST(request:Request,context:Context):Promise<Response>{return run(request,context,"POST");}
