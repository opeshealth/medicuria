import {readFileSync} from "node:fs";
import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsConfig} from "../../../../lib/operations-auth";
import {serviceBearer} from "../../../../lib/service-token";
import {fetchIssuerJwks} from "../../../../lib/verified-oidc-session.mjs";
import {verifiedClaims} from "../../../../lib/app-shell/verified-claims.mjs";

/**
 * Director "Emergency access" card: proxy only (contracts/openapi/medicuria-staff-signin-v1.yaml, GET /internal/emergency-access-overview).
 * The viewer, facility and permission come from the operations token the session is exchanged for (as in the workforce route beside this
 * one) and its signature is checked: the session token itself carries no facility and no permissions. Nothing comes from the browser. The identity database
 * checks the viewer's own authority again (bg_authorities.can_view_overview or can_review). No SQL and no business rule here.
 */
export const dynamic="force-dynamic";
const PERMISSION="identity:emergency_access_overview";
const UUID_RE=/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const headers={"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"};
const send=(body:unknown,status:number)=>NextResponse.json(body,{status,headers});

/** Address and shared secret of the sign-in service's back channel, or null when one is missing or malformed. */
function backChannel():{url:string;secret:string}|null{
 const url=process.env.MEDICURIA_STAFF_SIGNIN_INTERNAL_URL?.replace(/\/$/,"");
 let secret=process.env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET??"";
 const file=process.env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET_FILE;
 if(!secret&&file){try{secret=readFileSync(file,"utf8").trim();}catch{return null;}}
 if(!url||secret.length<32)return null;
 try{const u=new URL(url);if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.search||u.hash)return null;}catch{return null;}
 return {url,secret};
}

/**
 * Reads the overview over the sign-in service's back channel. The person's permission is checked here first, from the verified token, because the
 * back channel itself does not know who is asking.
 */
export async function GET(request:NextRequest){
 let config;
 try{config=opsConfig();}catch{return send({error:"not_configured"},503);}
 const channel=backChannel();
 const audience=process.env.MEDICURIA_OPS_OIDC_AUDIENCE;
 if(!channel||!audience)return send({error:"not_configured"},503);
 try{
  const token=request.cookies.get(OPS_COOKIE.token)?.value;
  if(!token)return send({error:"sign_in_required"},401);
  const exchanged=await serviceBearer(token,"operations");
  if(!exchanged.ok)return send({error:exchanged.error},exchanged.status);
  const claims=verifiedClaims(exchanged.token,{issuer:config.issuer,audience,jwks:await fetchIssuerJwks(config.issuer)}) as
   {sub?:unknown;medicuria_facility?:unknown;medicuria_permissions?:unknown}|null;
  if(!claims||typeof claims.sub!=="string"||!UUID_RE.test(claims.sub))return send({error:"sign_in_required"},401);
  const facility=typeof claims.medicuria_facility==="string"?claims.medicuria_facility:"";
  if(!UUID_RE.test(facility))return send({error:"identity_denied"},401);
  const perms=Array.isArray(claims.medicuria_permissions)?claims.medicuria_permissions:[];
  if(!perms.includes(PERMISSION))return send({error:"capability_denied"},403);
  const url=new URL(channel.url+"/internal/emergency-access-overview");
  url.searchParams.set("viewer_ref",claims.sub);url.searchParams.set("facility_id",facility);url.searchParams.set("limit","100");
  const res=await fetch(url,{headers:{Authorization:"Bearer "+channel.secret,Accept:"application/json"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
  const text=await res.text();
  if(text.length>1_000_000)return send({error:"unavailable"},503);
  let body:unknown;try{body=JSON.parse(text);}catch{return send({error:"unavailable"},503);}
  return send(body,res.status);
 }catch{return send({error:"unavailable"},503);}
}
