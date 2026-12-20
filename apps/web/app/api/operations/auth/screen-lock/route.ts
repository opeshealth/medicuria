import {readFileSync} from "node:fs";
import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig,opsCookieOptions} from "../../../../../lib/operations-auth";
import {fetchIssuerJwks} from "../../../../../lib/verified-oidc-session.mjs";
import {verifiedClaims} from "../../../../../lib/app-shell/verified-claims.mjs";
import {LOCKED_MARKER,SCREEN_LOCK_ROUTE} from "../../../../../components/app-shell/screen-lock.mjs";

/**
 * Screen lock of a signed-in person (doctor and nurse drawings, 13 December 2026; contracts/openapi/medicuria-staff-signin-v1.yaml).
 *
 * Lock: the session token leaves the session cookie for a held cookie that only this address receives, so no page and no proxy can read
 * patient data while the screen is locked, yet the sign-in is kept. Unlock: the person's own PIN is checked by the staff sign-in service,
 * for the user_ref (sub) of the held, signature-checked token; the browser never names who it is. A refusal says only refused; after
 * the hospital's number of wrong PINs the service answers signOut and the held session is dropped. GET gives the two hospital settings.
 * Same Origin and CSRF checks as sign-out. The PIN is forwarded once and never logged or kept.
 */
export const dynamic="force-dynamic";
const HELD="__Secure-medicuria_screen_lock";
const headers={"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"};
const json=(body:Record<string,unknown>,status:number)=>NextResponse.json(body,{status,headers});

/** The sign-in service's back channel, or null when the screen lock is not configured here (then the shell falls back to sign-out). */
function signinBackChannel():{url:string;secret:string}|null{
 const url=process.env.MEDICURIA_STAFF_SIGNIN_INTERNAL_URL?.replace(/\/$/,"");
 let secret=process.env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET??"";
 const file=process.env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET_FILE;
 if(!secret&&file){try{secret=readFileSync(file,"utf8").trim();}catch{return null;}}
 if(!url||secret.length<32)return null;
 try{const parsed=new URL(url);if(!/^https?:$/.test(parsed.protocol)||parsed.username||parsed.password||parsed.search||parsed.hash)return null;}catch{return null;}
 return {url,secret};
}

async function claimsOf(token:string|undefined,config:ReturnType<typeof opsConfig>):Promise<{sub:string;exp:number}|null>{
 if(!token)return null;
 const claims=verifiedClaims(token,{issuer:config.issuer,audience:config.clientId,jwks:await fetchIssuerJwks(config.issuer)}) as {sub?:unknown;exp?:unknown}|null;
 return claims&&typeof claims.sub==="string"&&typeof claims.exp==="number"?{sub:claims.sub,exp:claims.exp}:null;
}

function clearLock(response:NextResponse){
 response.cookies.set(HELD,"",opsCookieOptions({path:SCREEN_LOCK_ROUTE,maxAge:0}));
 response.cookies.set(LOCKED_MARKER,"",{...opsCookieOptions({maxAge:0}),httpOnly:false});
}

/** The hospital's settings: wrong PINs before sign-out, idle minutes before the screen locks itself. Only for a signed-in or locked session. */
export async function GET(request:NextRequest){
 let config;
 try{config=opsConfig();}catch{return json({error:"screen_lock_unavailable"},503);}
 const channel=signinBackChannel();
 if(!channel)return json({error:"screen_lock_unavailable"},503);
 try{
  const who=await claimsOf(request.cookies.get(OPS_COOKIE.token)?.value??request.cookies.get(HELD)?.value,config);
  if(!who)return json({error:"identity_denied"},401);
  const res=await fetch(channel.url+"/internal/screen-lock-settings",{headers:{Authorization:"Bearer "+channel.secret},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
  if(!res.ok)return json({error:"screen_lock_unavailable"},503);
  const body=await res.json() as {unlockTries?:unknown;idleMinutes?:unknown};
  if(!Number.isInteger(body.unlockTries)||!Number.isInteger(body.idleMinutes))return json({error:"screen_lock_unavailable"},503);
  return json({unlockTries:body.unlockTries,idleMinutes:body.idleMinutes},200);
 }catch{return json({error:"screen_lock_unavailable"},503);}
}

export async function POST(request:NextRequest){
 let config;
 try{config=opsConfig();}catch{return json({error:"screen_lock_unavailable"},503);}
 if(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))return json({error:"csrf_denied"},403);
 let body:{action?:unknown;pin?:unknown};
 try{body=await request.json();}catch{return json({error:"invalid_request"},400);}
 const channel=signinBackChannel();
 if(!channel&&body.action!=="signout")return json({error:"screen_lock_unavailable"},503);
 try{
  if(body.action==="lock"){
   const token=request.cookies.get(OPS_COOKIE.token)?.value;
   const who=await claimsOf(token,config);
   if(!token||!who)return json({error:"identity_denied"},401);
   const maxAge=Math.max(1,who.exp-Math.floor(Date.now()/1000));
   const response=json({locked:true},200);
   response.cookies.set(HELD,token,opsCookieOptions({path:SCREEN_LOCK_ROUTE,maxAge,sameSite:"strict"}));
   response.cookies.set(LOCKED_MARKER,"1",{...opsCookieOptions({maxAge}),httpOnly:false});
   response.cookies.set(OPS_COOKIE.token,"",opsCookieOptions({maxAge:0}));
   return response;
  }
  if(body.action==="unlock"){
   const held=request.cookies.get(HELD)?.value;
   const who=await claimsOf(held,config);
   if(!held||!who){
    // The held session expired or is gone: nothing can be unlocked, the person signs in again.
    const response=json({result:"refused",signOut:true},403);clearLock(response);return response;
   }
   const pin=typeof body.pin==="string"?body.pin:"";
   if(!pin||pin.length>256)return json({result:"refused",signOut:false},403);
   const res=await fetch(channel!.url+"/internal/unlock",{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000),
    headers:{Authorization:"Bearer "+channel!.secret,"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({user_ref:who.sub,pin}).toString()});
   if(res.status===200){
    const response=json({result:"ok"},200);
    response.cookies.set(OPS_COOKIE.token,held,opsCookieOptions({maxAge:Math.max(1,who.exp-Math.floor(Date.now()/1000))}));
    clearLock(response);
    return response;
   }
   if(res.status===403){
    const answer=await res.json().catch(()=>({})) as {signOut?:unknown};
    if(answer.signOut===true){
     const response=json({result:"refused",signOut:true},403);
     clearLock(response);
     return response;
    }
    return json({result:"refused",signOut:false},403);
   }
   // A sub that is not a sign-in account (400) cannot be unlocked with a PIN either.
   if(res.status===400){const response=json({result:"refused",signOut:true},403);clearLock(response);return response;}
   return json({error:"screen_lock_unavailable"},503);
  }
  if(body.action==="signout"){
   // "Not me: sign out" from the lock screen: the held session and the session cookies go together.
   const response=json({signedOut:true},200);
   clearLock(response);
   for(const name of [OPS_COOKIE.token,OPS_COOKIE.csrf,OPS_COOKIE.state,OPS_COOKIE.verifier])
    response.cookies.set(name,"",opsCookieOptions({maxAge:0,httpOnly:name!==OPS_COOKIE.csrf}));
   return response;
  }
  return json({error:"invalid_request"},400);
 }catch{return json({error:"screen_lock_unavailable"},503);}
}
