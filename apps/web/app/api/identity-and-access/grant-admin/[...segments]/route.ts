import {readBoundedBody} from "../../../../../lib/bounded-body";
import {serviceBearer} from "../../../../../lib/service-token";
import {NextRequest,NextResponse} from "next/server";
import pg from "pg";
import {OPS_COOKIE,opsConfig,opsCheckCsrf,opsCheckOrigin} from "../../../../../lib/operations-auth";
import {handleGrantAdmin,resolveAdminIdentity} from "../../../../../lib/identity-and-access/grant-admin-http.mjs";
import {createGrantAdminService} from "../../../../../lib/identity-and-access/grant-admin-service.mjs";
import {syntheticInProcessEnabled} from "../../../../../lib/synthetic-preview/oidc.mjs";
import {syntheticGrantAdminService} from "../../../../../lib/synthetic-preview/identity-and-access.mjs";

/**
 * M33 grant administration API. Server-side only: verified staff session -> admin id and
 * cell/facility; request bodies can never supply them. Authority (can_request/approve/revoke)
 * is enforced by the database, not here. Fails closed (503) when not configured.
 */
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments:string[]}>};
const HEADERS={"Cache-Control":"no-store, max-age=0","Pragma":"no-cache","Vary":"Cookie","X-Content-Type-Options":"nosniff"};
const out=(status:number,body:object)=>NextResponse.json(body,{status,headers:HEADERS});

type PgPool=InstanceType<typeof pg.Pool>;
let pool:PgPool|null=null;
/** One small shared pool to the identity database, made at the first call. Null when the database is not configured. */
function adminPool():PgPool|null{
 if(pool)return pool;
 const url=process.env.MEDICURIA_IDENTITY_ADMIN_DATABASE_URL;
 if(!url||!/^postgres(ql)?:\/\/[^?#]+$/.test(url))return null; // no options in the URL: sslmode there would replace the verified TLS below
 pool=new pg.Pool({connectionString:url,max:4,connectionTimeoutMillis:4000,statement_timeout:8000,
  ssl:{rejectUnauthorized:true,ca:process.env.MEDICURIA_IDENTITY_ADMIN_DATABASE_CA||undefined}});
 return pool;
}
/**
 * Order of the checks: configuration, address, origin and form token, body, then who the person is. The person and the facility come from the
 * verified token, never from the body.
 */
async function handle(request:NextRequest,context:Context,method:"GET"|"POST"){
 let config;
 try{config=opsConfig();}catch{return out(503,{error:"identity_not_configured"});}
 const audience=process.env.MEDICURIA_OPS_OIDC_AUDIENCE;
 const p=adminPool();
 const useSynthetic=!p&&syntheticInProcessEnabled();
 if(!audience||(!p&&!useSynthetic))return out(503,{error:"grant_admin_not_configured"});
 const segments=(await context.params).segments;
 if(!Array.isArray(segments)||segments.length>3||!segments.every(s=>/^[A-Za-z0-9-]{1,64}$/.test(s)))
  return out(404,{error:"invalid_path"});
 if(method==="POST"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request)))
  return out(403,{error:"csrf_denied"});
 let body:unknown;
 if(method==="POST"){
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")
   return out(415,{error:"json_required"});
  const sent=await readBoundedBody(request,16384);
  if(!sent.ok)return out(sent.status,{error:sent.status===413?"payload_too_large":"malformed_request"});
  try{body=JSON.parse(sent.text);}catch{return out(400,{error:"malformed_request"});}
 }
 let identity;
 try{
  const exchanged=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"operations");
  if(!exchanged.ok)return out(exchanged.status,{error:exchanged.error});
  identity=await resolveAdminIdentity(exchanged.token,
   {issuer:config.issuer,audience} as never);
 }catch(e){return (e as {status?:number}).status===401?out(401,{error:"identity_denied"}):out(503,{error:"identity_unavailable"});}
 const result=await handleGrantAdmin({method,segments,search:request.nextUrl.searchParams,body,
  idempotencyKey:request.headers.get("idempotency-key")||"",identity,service:useSynthetic?syntheticGrantAdminService():createGrantAdminService({pool:p!})});
 return out(result.status,result.body);
}
export const GET=(r:NextRequest,c:Context)=>handle(r,c,"GET");
export const POST=(r:NextRequest,c:Context)=>handle(r,c,"POST");
