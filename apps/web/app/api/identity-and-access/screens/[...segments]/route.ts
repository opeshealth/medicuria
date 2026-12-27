import {readBoundedBody} from "../../../../../lib/bounded-body";
import {serviceBearer} from "../../../../../lib/service-token";
import {NextRequest,NextResponse} from "next/server";
import pg from "pg";
import {OPS_COOKIE,opsConfig,opsCheckCsrf,opsCheckOrigin} from "../../../../../lib/operations-auth";
import {handleScreens,resolveAdminIdentity} from "../../../../../lib/identity-and-access/screens-http.mjs";
import {createScreensService} from "../../../../../lib/identity-and-access/screens-service.mjs";
import {recoveryChannel} from "../../../../../lib/identity-and-access/recovery-channel.mjs";
import {syntheticInProcessEnabled} from "../../../../../lib/synthetic-preview/oidc.mjs";
import {syntheticScreensService} from "../../../../../lib/synthetic-preview/identity-and-access.mjs";
import {breakGlassPinRequired,requireBreakGlassStepUp,signinBackChannel} from "../../../../../lib/identity-and-access/pin-step-up.mjs";
import {fetchIssuerJwks} from "../../../../../lib/verified-oidc-session.mjs";
import {verifiedClaims} from "../../../../../lib/app-shell/verified-claims.mjs";

/**
 * M33 screens API (accounts, privileges, sessions, break-glass review). Server-side only: verified staff session -> admin id and
 * cell/facility; request bodies can never supply them. Authority for every action (can_request/approve/revoke)
 * is enforced by the database, not here; every list read is refused by handleScreens without a fitting
 * authority of the signed-in person. Fails closed (503) when not configured.
 */
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments:string[]}>};
const HEADERS={"Cache-Control":"no-store, max-age=0","Pragma":"no-cache","Vary":"Cookie","X-Content-Type-Options":"nosniff"};
const out=(status:number,body:object)=>NextResponse.json(body,{status,headers:HEADERS});

type PgPool=InstanceType<typeof pg.Pool>;
let pool:PgPool|null=null;
/** One small shared pool to the identity database, made at the first call. Null when the database is not configured; the caller then answers 503. */
function adminPool():PgPool|null{
 if(pool)return pool;
 const url=process.env.MEDICURIA_IDENTITY_M33_SCREENS_DATABASE_URL;
 if(!url||!/^postgres(ql)?:\/\/[^?#]+$/.test(url))return null; // no options in the URL: sslmode there would replace the verified TLS below
 pool=new pg.Pool({connectionString:url,max:4,connectionTimeoutMillis:4000,statement_timeout:8000,
  ssl:{rejectUnauthorized:true,ca:process.env.MEDICURIA_IDENTITY_M33_SCREENS_DATABASE_CA||undefined}});
 return pool;
}
/**
 * Order of the checks: configuration, address, origin and form token, body, who the person is, and for emergency access their PIN. Only then does the
 * identity service run the action, and the database decides whether this person may.
 */
async function handle(request:NextRequest,context:Context,method:"GET"|"POST"){
 let config;
 try{config=opsConfig();}catch{return out(503,{error:"identity_not_configured"});}
 const audience=process.env.MEDICURIA_OPS_OIDC_AUDIENCE;
 const p=adminPool();
 const useSynthetic=!p&&syntheticInProcessEnabled();
 if(!audience||(!p&&!useSynthetic))return out(503,{error:"m33_not_configured"});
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
 // M33 emergency access: the PIN step-up (hospital setting emergency_access_pin_recheck, default on) is checked here on the server
 // by the sign-in service for the person of the verified session; the PIN never reaches the database or any log.
 if(method==="POST"&&segments.length===1&&segments[0]==="break-glass"){
  let sub:string|null=null;
  try{
   const claims=verifiedClaims(request.cookies.get(OPS_COOKIE.token)?.value??"",{issuer:config.issuer,audience:config.clientId,jwks:await fetchIssuerJwks(config.issuer)}) as {sub?:unknown}|null;
   sub=claims&&typeof claims.sub==="string"&&/^[0-9a-f-]{36}$/i.test(claims.sub)?claims.sub:null;
  }catch{return out(503,{error:"identity_unavailable"});}   // the issuer's keys could not be read
  if(!sub)return out(401,{error:"identity_denied"});
  const step=await requireBreakGlassStepUp({body,userRef:sub,channel:signinBackChannel()});
  if(!step.ok)return out(step.status??503,{error:step.error??"pin_check_unavailable"});
  if(body&&typeof body==="object")delete (body as {pin?:unknown}).pin;
 }
 const result=await handleScreens({method,segments,body,
  idempotencyKey:request.headers.get("idempotency-key")||"",identity,service:useSynthetic?syntheticScreensService():createScreensService({pool:p!}),
  recovery:recoveryChannel()});
 // The form of the emergency access asks for the PIN only where the hospital does (null: not known now, the form then asks).
 if(method==="GET"&&result.status===200&&segments.join("/")==="break-glass-eligible")
  return out(200,{...result.body,pinRequired:await breakGlassPinRequired(signinBackChannel())});
 return out(result.status,result.body);
}
export const GET=(r:NextRequest,c:Context)=>handle(r,c,"GET");
export const POST=(r:NextRequest,c:Context)=>handle(r,c,"POST");
