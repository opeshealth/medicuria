import {readFileSync} from "node:fs";
import {NextRequest,NextResponse} from "next/server";
import {serviceBearer} from "../../../../../lib/service-token";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../../../../../lib/operations-auth";
import {resolveAdminIdentity} from "../../../../../lib/identity-and-access/screens-http.mjs";
import {formBody,target} from "../../../../../lib/identity-and-access/workforce-proxy.mjs";

/**
 * Drawing 15 staff accounts and roles: Suspend, Reactivate, Change job or department, Close; role New, Approve, Refuse, Propose a change,
 * Retire. A thin proxy to the identity deployable (staff-signin, /internal/workforce/..., contract medicuria-staff-signin-v1.yaml) over its
 * back channel. The signed-in person and facility come from the verified session, never from the browser. Every rule (authority, second
 * person, nobody on their own account, audit and outbox, replay of the command id) is in the identity database; nothing is decided here.
 */
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments:string[]}>};
const headers={"Cache-Control":"no-store, max-age=0","X-Content-Type-Options":"nosniff"};
const out=(status:number,body:unknown)=>NextResponse.json(body,{status,headers});

function backChannel():{url:string;secret:string}|null{
 const url=process.env.MEDICURIA_STAFF_SIGNIN_INTERNAL_URL?.replace(/\/$/,"");
 let secret=process.env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET??"";
 const file=process.env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET_FILE;
 if(!secret&&file){try{secret=readFileSync(file,"utf8").trim();}catch{return null;}}
 if(!url||secret.length<32)return null;
 try{const u=new URL(url);if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.search||u.hash)return null;}catch{return null;}
 return {url,secret};
}

async function handle(request:NextRequest,context:Context,method:"GET"|"POST"){
 let config;
 try{config=opsConfig();}catch{return out(503,{error:"identity_not_configured"});}
 const channel=backChannel();
 const audience=process.env.MEDICURIA_OPS_OIDC_AUDIENCE;
 if(!channel||!audience)return out(503,{error:"not_configured"});
 const path=target(method,(await context.params).segments);
 if(!path)return out(404,{error:"route_denied"});
 if(method==="POST"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request)))return out(403,{error:"csrf_denied"});
 let identity:{adminId:string;cell:string;facility:string};
 try{
  const exchanged=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"operations");
  if(!exchanged.ok)return out(exchanged.status,{error:exchanged.error});
  identity=await resolveAdminIdentity(exchanged.token,{issuer:config.issuer,audience} as never) as typeof identity;
 }catch{return out(401,{error:"identity_denied"});}
 try{
  let res:Response;
  if(method==="GET"){
   const q=new URLSearchParams({actor_ref:identity.adminId,facility_id:identity.facility});
   res=await fetch(channel.url+path+"?"+q.toString(),{headers:{Authorization:"Bearer "+channel.secret},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
  }else{
   const text=await request.text();
   if(text.length>16384)return out(413,{error:"payload_too_large"});
   let body:unknown;try{body=JSON.parse(text);}catch{return out(400,{error:"malformed_request"});}
   const made=formBody(path,body,identity) as {form?:URLSearchParams;error?:string};
   if(!made.form)return out(made.error==="malformed_request"||made.error==="forbidden_field"?400:422,{error:made.error});
   res=await fetch(channel.url+path,{method:"POST",headers:{Authorization:"Bearer "+channel.secret,"Content-Type":"application/x-www-form-urlencoded"},
    body:made.form.toString(),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
  }
  const data=await res.json().catch(()=>({error:"unavailable"}));
  return out(res.status,data);
 }catch{return out(503,{error:"unavailable"});}
}
export const GET=(r:NextRequest,c:Context)=>handle(r,c,"GET");
export const POST=(r:NextRequest,c:Context)=>handle(r,c,"POST");
