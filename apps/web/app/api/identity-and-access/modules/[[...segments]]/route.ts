import {readBoundedBody} from "../../../../../lib/bounded-body";
import {NextRequest,NextResponse} from "next/server";
import {serviceBearer} from "../../../../../lib/service-token";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../../../../../lib/operations-auth";
import {resolveAdminIdentity} from "../../../../../lib/identity-and-access/screens-http.mjs";
import {signinChannel,signinFault} from "../../../../../lib/session-renewal.mjs";
import {modulesTarget,switchBody} from "../../../../../lib/identity-and-access/modules-proxy.mjs";
import {modulesSwitched} from "../../../../../lib/modules-off.mjs";

/**
 * The module switches of the control panel: the list, and one module switched on or off. A thin proxy to the sign-in service
 * (/internal/workforce/modules, contract medicuria-staff-signin-v1.yaml) over its back channel; its answer is passed on unchanged. The signed-in
 * person and facility come from the verified session, never from the browser. Who may switch, the modules that stay on, the audit and the replay of
 * a command are decided there.
 */
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** The service checks this token itself: the person it signs for must be the one the call names. */
const STAFF_TOKEN="X-Medicuria-Staff-Token";
type Context={params:Promise<{segments?:string[]}>};
const headers={"Cache-Control":"no-store, max-age=0","X-Content-Type-Options":"nosniff"};
const out=(status:number,body:unknown)=>NextResponse.json(body,{status,headers});

/** Sends one read or one switch with the person's own token beside it. After a switch this web server reads the list again, so the next page follows it. */
async function handle(request:NextRequest,context:Context,method:"GET"|"POST"){
 let config;
 try{config=opsConfig();}catch{return out(503,{error:"identity_not_configured"});}
 const channel=signinChannel();
 const audience=process.env.MEDICURIA_OPS_OIDC_AUDIENCE;
 if(!channel||!audience){signinFault("the module switches",channel?"the audience of the hospital services is not set":undefined);return out(503,{error:"not_configured"});}
 const path=modulesTarget(method,(await context.params).segments);
 if(!path)return out(404,{error:"route_denied"});
 if(method==="POST"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request)))return out(403,{error:"csrf_denied"});
 let identity:{adminId:string;cell:string;facility:string},own:string;
 try{
  const exchanged=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"operations");
  if(!exchanged.ok)return out(exchanged.status,{error:exchanged.error});
  identity=await resolveAdminIdentity(exchanged.token,{issuer:config.issuer,audience} as never) as typeof identity;
  own=exchanged.token;
 }catch(e){return (e as {status?:number}).status===401?out(401,{error:"identity_denied"}):out(503,{error:"identity_unavailable"});}
 try{
  let res:Response;
  if(method==="GET"){
   const q=new URLSearchParams({actor_ref:identity.adminId,facility_id:identity.facility});
   res=await fetch(channel.url+path+"?"+q.toString(),{headers:{Authorization:"Bearer "+channel.secret,[STAFF_TOKEN]:own},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
  }else{
   const sent=await readBoundedBody(request,4096);
   if(!sent.ok)return out(sent.status,{error:sent.status===413?"payload_too_large":"malformed_request"});
   let body:unknown;try{body=JSON.parse(sent.text);}catch{return out(400,{error:"malformed_request"});}
   const made=switchBody(body,identity) as {form?:URLSearchParams;error?:string};
   if(!made.form)return out(made.error==="malformed_request"||made.error==="forbidden_field"?400:422,{error:made.error});
   res=await fetch(channel.url+path,{method:"POST",headers:{Authorization:"Bearer "+channel.secret,[STAFF_TOKEN]:own,"Content-Type":"application/x-www-form-urlencoded"},
    body:made.form.toString(),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
  }
  const data=await res.json().catch(()=>({error:"unavailable"}));
  if(res.status>=500)signinFault("the module switches",res.status);
  if(method==="POST"&&res.status===200)await modulesSwitched(data?.listVersion);
  return out(res.status,data);
 }catch(e){signinFault("the module switches",e);return out(503,{error:"unavailable"});}
}
export const GET=(r:NextRequest,c:Context)=>handle(r,c,"GET");
export const POST=(r:NextRequest,c:Context)=>handle(r,c,"POST");
