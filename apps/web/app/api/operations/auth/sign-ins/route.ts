import {readFileSync} from "node:fs";
import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsConfig} from "../../../../../lib/operations-auth";
import {fetchIssuerJwks} from "../../../../../lib/verified-oidc-session.mjs";
import {verifiedClaims} from "../../../../../lib/app-shell/verified-claims.mjs";
import {parseOwnStaffId,parseSignIns} from "../../../../../lib/identity-and-access/sign-ins.mjs";

/**
 * GET /api/operations/auth/sign-ins: "My profile > Security, last sign-in and devices" (2-doctor.html; staff-signin V430).
 * The person's own staff ID and last 30 sign-in attempts. The user_ref is the sub of the signature-checked session token; the browser never names
 * whose history it wants, so nobody reads another person's. The web server asks the staff sign-in service over its back channel
 * (GET /internal/sign-ins, contracts/openapi/medicuria-staff-signin-v1.yaml) with the same secret as the screen lock.
 */
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"};
const json=(body:Record<string,unknown>,status:number)=>NextResponse.json(body,{status,headers});

function signinBackChannel():{url:string;secret:string}|null{
 const url=process.env.MEDICURIA_STAFF_SIGNIN_INTERNAL_URL?.replace(/\/$/,"");
 let secret=process.env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET??"";
 const file=process.env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET_FILE;
 if(!secret&&file){try{secret=readFileSync(file,"utf8").trim();}catch{return null;}}
 if(!url||secret.length<32)return null;
 try{const parsed=new URL(url);if(!/^https?:$/.test(parsed.protocol)||parsed.username||parsed.password||parsed.search||parsed.hash)return null;}catch{return null;}
 return {url,secret};
}

/** The person's own recent sign-ins. Whose they are comes from the checked token only, so nobody can ask for a colleague's. */
export async function GET(request:NextRequest){
 let config;
 try{config=opsConfig();}catch{return json({error:"sign_ins_unavailable"},503);}
 const channel=signinBackChannel();
 if(!channel)return json({error:"sign_ins_unavailable"},503);
 try{
  const token=request.cookies.get(OPS_COOKIE.token)?.value;
  if(!token)return json({error:"identity_denied"},401);
  const claims=verifiedClaims(token,{issuer:config.issuer,audience:config.clientId,jwks:await fetchIssuerJwks(config.issuer)}) as {sub?:unknown}|null;
  const sub=claims&&typeof claims.sub==="string"?claims.sub:null;
  if(!sub)return json({error:"identity_denied"},401);
  // A session whose subject has no staff sign-in account (a one-click demo persona) has no history here.
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sub))return json({staffId:null,items:[]},200);
  const res=await fetch(channel.url+"/internal/sign-ins?user_ref="+encodeURIComponent(sub),{headers:{Authorization:"Bearer "+channel.secret},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000)});
  if(res.status!==200)return json({error:"sign_ins_unavailable"},503);
  const answer=await res.json(),items=parseSignIns(answer);
  return items?json({staffId:parseOwnStaffId(answer),items},200):json({error:"sign_ins_unavailable"},503);
 }catch{return json({error:"sign_ins_unavailable"},503);}
}
