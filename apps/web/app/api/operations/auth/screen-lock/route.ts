import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig,opsCookieOptions,opsDiscovery} from "../../../../../lib/operations-auth";
import {claimsWithKeptKeys} from "../../../../../lib/issuer-keys.mjs";
import {KEEP_SECONDS,markLocked,markUnlocked,renewToken,reportLock,reportSignOut,sameSession,sessionId,secondsLeft,sessionLocked,sessionTimes,signinChannel,signinFault} from "../../../../../lib/session-renewal.mjs";
import {sessionTag} from "../../../../../lib/app-shell/scope-key.mjs";
import {clearReturnPage} from "../../../../../lib/app-shell/return-page.mjs";
import {clearResting,keepResting,restSeconds} from "../../../../../lib/app-shell/resting-session.mjs";
import {resumeSession} from "../../../../../lib/app-shell/resume-session";
import {HELD_SESSION,clearScreenLock} from "../../../../../lib/app-shell/screen-lock-cookies";
import {LOCKED_MARKER,SCREEN_LOCK_ROUTE} from "../../../../../components/app-shell/screen-lock.mjs";

/**
 * Screen lock of a signed-in person (doctor and nurse drawings, 13 December 2026; contracts/openapi/medicuria-staff-signin-v1.yaml).
 *
 * Lock: the session token leaves the session cookie for a held cookie that only this address receives, so no page and no proxy can read
 * patient data while the screen is locked, yet the sign-in is kept. Unlock: the person's own PIN is checked by the staff sign-in service,
 * for the user_ref (sub) of the held, signature-checked token; the browser never names who it is. A refusal says only refused; after
 * the hospital's number of wrong PINs the service answers signOut and the held session is dropped. GET gives the two hospital settings.
 * Renew: the running session, held or not, gets its next short token from the issuer, which checks the account again (session-renewal.mjs). A
 * locked session stays locked: its new token goes to the held cookie only. A session that slept past its short token goes on here too, within the
 * hospital's idle time (lib/app-shell/resting-session.mjs).
 * Same Origin and CSRF checks as sign-out. The PIN is forwarded once and never logged or kept.
 */
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"};
const json=(body:Record<string,unknown>,status:number)=>NextResponse.json(body,{status,headers});
/** 503, with the cause in the server log (signinFault), so a lock that does not work is never silent. */
const unavailable=(found?:unknown)=>{signinFault("the screen lock",found);return json({error:"screen_lock_unavailable"},503);};

type Claims={sub:string;exp:number;sid?:unknown;jti?:unknown;session_end?:unknown;auth_time?:unknown;iat?:unknown};
/** The signature-checked claims of a session token, or null when it is missing, expired or not ours. */
async function sessionClaims(token:string|undefined,config:ReturnType<typeof opsConfig>):Promise<Claims|null>{
 if(!token)return null;
 const claims=await claimsWithKeptKeys(token,{issuer:config.issuer,audience:config.clientId}) as Partial<Claims>|null;
 return claims&&typeof claims.sub==="string"&&typeof claims.exp==="number"?claims as Claims:null;
}

/** The session cookie for as long as the token lasts, its resting copy and the form token for as long as the sign-in may last. */
function keepSession(response:NextResponse,request:NextRequest,token:string,claims:Claims){
 response.cookies.set(OPS_COOKIE.token,token,opsCookieOptions({sameSite:"strict",maxAge:Math.max(1,secondsLeft(claims))}));
 // The same value again, only for longer: every open tab keeps working with the one it reads.
 response.cookies.set(OPS_COOKIE.csrf,request.cookies.get(OPS_COOKIE.csrf)!.value,opsCookieOptions({sameSite:"strict",httpOnly:false,maxAge:restSeconds(claims)}));
 keepResting(response,token,claims,opsCookieOptions);
}

/** The next short token of this browser's session. The answer gives the times and whose session it is (the reference the page already has), so a tab sees when somebody else has signed in. */
async function renew(request:NextRequest,config:ReturnType<typeof opsConfig>){
 const locked=request.cookies.get(LOCKED_MARKER)?.value==="1",token=request.cookies.get(locked?HELD_SESSION:OPS_COOKIE.token)?.value;
 const who=await sessionClaims(token,config);
 if(!token||!who){
  // The device slept longer than the short token: within the hospital's idle time the sign-in goes on. Behind the lock there is nothing to go on with.
  const found=locked?{state:"ended" as const}:await resumeSession(request,config);
  if(found.state==="renewed"){
   const response=json({state:"active",resumed:true,person:found.claims.sub,tag:sessionTag(found.claims.sub,found.claims.auth_time??found.claims.iat),...sessionTimes(found.claims)},200);
   keepSession(response,request,found.token,found.claims);
   return response;
  }
  if(found.state==="waiting")return json({state:"waiting"},200);
  const response=json({state:"ended"},200);
  clearResting(response,opsCookieOptions);
  return response;
 }
 const answer=(state:string,claims:Claims)=>json({state,person:claims.sub,tag:sessionTag(claims.sub,claims.auth_time??claims.iat),...sessionTimes(claims)},200);
 // Locked, but asked without the lock: only the PIN continues this session.
 if(!locked&&sessionLocked(who))return answer("waiting",who);
 if(secondsLeft(who)>KEEP_SECONDS)return answer("active",who);
 if(!config.clientSecret)return answer("waiting",who);
 // The issuer cannot be reached: nothing is renewed, but the answer still names the person, or their other open tabs would stay covered.
 const next=await opsDiscovery(config).then(found=>renewToken(token,{tokenEndpoint:found.token_endpoint,clientId:config.clientId,clientSecret:config.clientSecret!})).catch(()=>null);
 if(!next)return answer("waiting",who);
 if(next.state==="ended"){
  // The account or this session may not go on: the session ends here and now, not when the token runs out.
  const response=json({state:"ended"},200);
  clearScreenLock(response);
  response.cookies.set(OPS_COOKIE.reviewer,"",opsCookieOptions({maxAge:0}));
  response.cookies.set(OPS_COOKIE.token,"",opsCookieOptions({maxAge:0}));
  return response;
 }
 const claims=next.state==="renewed"?await sessionClaims(next.token,config):null;
 if(next.state!=="renewed"||!claims||!sameSession(who,claims))return answer("waiting",who);
 const response=answer("active",claims),maxAge=Math.max(1,secondsLeft(claims));
 if(locked){
  // The new token is as locked as the one before it.
  markLocked(claims,typeof claims.iat==="number"?claims.iat*1000:Date.now());
  response.cookies.set(HELD_SESSION,next.token,opsCookieOptions({path:SCREEN_LOCK_ROUTE,maxAge,sameSite:"strict"}));
  response.cookies.set(LOCKED_MARKER,"1",{...opsCookieOptions({maxAge}),httpOnly:false});
  response.cookies.set(OPS_COOKIE.token,"",opsCookieOptions({maxAge:0}));
  response.cookies.set(OPS_COOKIE.csrf,request.cookies.get(OPS_COOKIE.csrf)!.value,opsCookieOptions({sameSite:"strict",httpOnly:false,maxAge:restSeconds(claims)}));
 }else keepSession(response,request,next.token,claims);
 return response;
}

/** The hospital's settings: wrong PINs before sign-out, idle minutes before the screen locks itself. Only for a signed-in or locked session. */
export async function GET(request:NextRequest){
 let config;
 try{config=opsConfig();}catch{return unavailable();}
 const channel=signinChannel();
 if(!channel)return unavailable();
 try{
  const who=await sessionClaims(request.cookies.get(OPS_COOKIE.token)?.value??request.cookies.get(HELD_SESSION)?.value,config);
  if(!who)return json({error:"identity_denied"},401);
  const res=await fetch(channel.url+"/internal/screen-lock-settings",{headers:{Authorization:"Bearer "+channel.secret},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
  if(!res.ok)return unavailable(res.status);
  const body=await res.json() as {unlockTries?:unknown;idleMinutes?:unknown};
  if(!Number.isInteger(body.unlockTries)||!Number.isInteger(body.idleMinutes))return unavailable("the sign-in service gave no usable lock settings");
  return json({unlockTries:body.unlockTries,idleMinutes:body.idleMinutes},200);
 }catch(e){return unavailable(e);}
}

/**
 * One of four actions: renew, lock, unlock or signout. Origin and form token are checked first for all of them. Sign-out works without the sign-in
 * service, so nobody is kept signed in because it is down.
 */
export async function POST(request:NextRequest){
 let config;
 try{config=opsConfig();}catch{return unavailable();}
 if(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))return json({error:"csrf_denied"},403);
 let body:{action?:unknown;pin?:unknown};
 try{body=await request.json();}catch{return json({error:"invalid_request"},400);}
 if(body.action==="renew"){try{return await renew(request,config);}catch{return json({state:"waiting"},200);}}
 const channel=signinChannel();
 if(!channel&&body.action!=="signout")return unavailable();
 try{
  if(body.action==="lock"){
   let token=request.cookies.get(OPS_COOKIE.token)?.value,who=await sessionClaims(token,config);
   // After a rest the lock holds the next token, so the person's own PIN still opens the screen.
   if(!who){const found=await resumeSession(request,config);if(found.state==="renewed"){token=found.token;who=found.claims as Claims;}}
   if(!token||!who)return json({error:"identity_denied"},401);
   const maxAge=Math.max(1,who.exp-Math.floor(Date.now()/1000));
   markLocked(who);
   await reportLock(who);
   const response=json({locked:true},200);
   response.cookies.set(HELD_SESSION,token,opsCookieOptions({path:SCREEN_LOCK_ROUTE,maxAge,sameSite:"strict"}));
   response.cookies.set(LOCKED_MARKER,"1",{...opsCookieOptions({maxAge}),httpOnly:false});
   response.cookies.set(OPS_COOKIE.token,"",opsCookieOptions({maxAge:0}));
   // No resting copy behind the lock: only the PIN goes on.
   clearResting(response,opsCookieOptions);
   return response;
  }
  if(body.action==="unlock"){
   const held=request.cookies.get(HELD_SESSION)?.value;
   const who=await sessionClaims(held,config);
   if(!held||!who){
    // The held session expired or is gone: nothing can be unlocked, the person signs in again.
    const response=json({result:"refused",signOut:true},403);clearScreenLock(response);return response;
   }
   const pin=typeof body.pin==="string"?body.pin:"";
   if(!pin||pin.length>256)return json({result:"refused",signOut:false},403);
   const res=await fetch(channel!.url+"/internal/unlock",{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000),
    headers:{Authorization:"Bearer "+channel!.secret,"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({user_ref:who.sub,pin,...(sessionId(who)?{session_id:sessionId(who)!}:{})}).toString()});
   if(res.status===200){
    // The person continues with a new short token of the same sign-in; when the issuer does not answer, with the held one.
    let token=held,claims=who;
    try{
     const next=config.clientSecret?await renewToken(held,{tokenEndpoint:(await opsDiscovery(config)).token_endpoint,clientId:config.clientId,clientSecret:config.clientSecret}):null;
     if(next?.state==="ended"){
      const response=json({result:"refused",signOut:true},403);
      clearScreenLock(response);
      response.cookies.set(OPS_COOKIE.reviewer,"",opsCookieOptions({maxAge:0}));
      return response;
     }
     const renewed=next?.state==="renewed"?await sessionClaims(next.token,config):null;
     if(next?.state==="renewed"&&renewed&&sameSession(who,renewed)){token=next.token;claims=renewed;}
    }catch{/* the held token is still good */}
    markUnlocked(who);
    const response=json({result:"ok"},200);
    clearScreenLock(response);
    keepSession(response,request,token,claims);
    return response;
   }
   if(res.status===403){
    const answer=await res.json().catch(()=>({})) as {signOut?:unknown};
    if(answer.signOut===true){
     await reportSignOut(who);
     const response=json({result:"refused",signOut:true},403);
     clearScreenLock(response);
     response.cookies.set(OPS_COOKIE.reviewer,"",opsCookieOptions({maxAge:0}));
     return response;
    }
    return json({result:"refused",signOut:false},403);
   }
   // A sub that is not a sign-in account (400) cannot be unlocked with a PIN either.
   if(res.status===400){const response=json({result:"refused",signOut:true},403);clearScreenLock(response);return response;}
   return unavailable(res.status);
  }
  if(body.action==="signout"){
   // "Not me: sign out" from the lock screen: the held session and the session cookies go together, and the session is not renewed again.
   const running=await sessionClaims(request.cookies.get(HELD_SESSION)?.value??request.cookies.get(OPS_COOKIE.token)?.value,config).catch(()=>null);
   // A resting sign-in is ended for good too: its copy is of no use to anybody afterwards.
   const rested=running?null:await resumeSession(request,config).catch(()=>null);
   await reportSignOut(running??(rested?.state==="renewed"?rested.claims:null));
   const response=json({signedOut:true},200);
   clearScreenLock(response);clearReturnPage(response,opsCookieOptions({maxAge:0}));
   for(const name of [OPS_COOKIE.token,OPS_COOKIE.csrf,OPS_COOKIE.state,OPS_COOKIE.verifier,OPS_COOKIE.reviewer])
    response.cookies.set(name,"",opsCookieOptions({maxAge:0,httpOnly:name!==OPS_COOKIE.csrf}));
   return response;
  }
  return json({error:"invalid_request"},400);
 }catch(e){return unavailable(e);}
}
