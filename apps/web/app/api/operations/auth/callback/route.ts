/**
 * Last step of staff sign-in: exchanges the one-time code for a session. The state and the verifier must match the cookies set at the start, so an
 * answer meant for another browser is refused. The session cookie is short, and a new sign-in clears the screen lock and the session of the person
 * before.
 */
import {operationsSignInError} from "../../../../../lib/auth-navigation-error.mjs";
import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsCallback,opsConfig,opsCookieOptions,
 opsDiscovery,opsEqual,opsRandom,opsRequestOrigin} from "../../../../../lib/operations-auth";
import {demoLoginEnabled,demoReviewersOnly,demoRole} from "../../../../../lib/demo-login.mjs";
import {patientCookieName} from "../../../../../lib/patient-portal/patient-policy";
import {serviceBearer} from "../../../../../lib/service-token";
import {claimsWithKeptKeys} from "../../../../../lib/issuer-keys.mjs";
import {reportSignOut,sessionId} from "../../../../../lib/session-renewal.mjs";
import {nextReviewerProof,proofCookieOptions,signReviewerProof} from "../../../../../lib/app-shell/reviewer-proof.mjs";
import {keepResting,restSeconds} from "../../../../../lib/app-shell/resting-session.mjs";
import {resumeSession} from "../../../../../lib/app-shell/resume-session";
import {clearScreenLock} from "../../../../../lib/app-shell/screen-lock-cookies";
import {LAST_PERSON_COOKIE,LAST_PERSON_SECONDS,RETURN_PAGE_COOKIE,returnFor} from "../../../../../lib/app-shell/return-page.mjs";
import {personMark} from "../../../../../lib/app-shell/person-mark.mjs";
import {CHECKIN_RETURN_COOKIE,checkInPath} from "../../../../../lib/check-in/return.mjs";

const FLOW_COOKIES=[OPS_COOKIE.state,OPS_COOKIE.verifier,OPS_COOKIE.demoRole];

/**
 * Checks state and code, exchanges the code, then chooses where to land: the scanned check-in point, the page this same person left, the home of a
 * demo role, or the staff home. A patient gets a portal token only and no staff cookie.
 */
export async function GET(request:NextRequest){
 const state=request.nextUrl.searchParams.get("state")||"";
 const code=request.nextUrl.searchParams.get("code")||"";
 const stored=request.cookies.get(OPS_COOKIE.state)?.value||"";
 const verifier=request.cookies.get(OPS_COOKIE.verifier)?.value||"";
 try{
  const config=opsConfig();
  const redirectBase=opsRequestOrigin(request,config);
  if(!state||!stored||!opsEqual(state,stored)||!code||code.length>4096||
    !/^[A-Za-z0-9_~-]{40,128}$/.test(verifier))
   return operationsSignInError(request,400,"invalid_oauth_callback",FLOW_COOKIES);
  const discovery=await opsDiscovery(config);
  const params=new URLSearchParams({
   grant_type:"authorization_code",client_id:config.clientId,code,
   redirect_uri:opsCallback(config),code_verifier:verifier
  });
  if(config.clientSecret)params.set("client_secret",config.clientSecret);
  const exchange=await fetch(discovery.token_endpoint,{
   method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
   body:params.toString(),cache:"no-store",signal:AbortSignal.timeout(8000)
  });
  if(!exchange.ok)return operationsSignInError(request,401,"oauth_exchange_rejected",FLOW_COOKIES);
  const result=await exchange.json() as Record<string,unknown>;
  if(result.token_type!=="Bearer"||typeof result.access_token!=="string"||
     result.access_token.length>16000||result.access_token.length<80 ||
     !Number.isFinite(Number(result.expires_in))||Number(result.expires_in)<60)
   return operationsSignInError(request,401,"invalid_oidc_response",FLOW_COOKIES);
  const maxAge=Math.min(Math.floor(Number(result.expires_in)),900);
  // The demo role only chooses the landing page and session kind; grants still come from the issuer for whoever actually signed in.
  const demo=demoLoginEnabled(process.env)?demoRole(request.cookies.get(OPS_COOKIE.demoRole)?.value):null;
  // A scanned consultation-point check-in resumes after sign-in; only the point token is remembered.
  const back=checkInPath(request.cookies.get(CHECKIN_RETURN_COOKIE)?.value);
  const clear=(target:NextResponse)=>{
   target.cookies.set(RETURN_PAGE_COOKIE,"",opsCookieOptions({maxAge:0}));
   target.cookies.set(CHECKIN_RETURN_COOKIE,"",opsCookieOptions({maxAge:0}));
   for(const name of FLOW_COOKIES)
    target.cookies.set(name,"",opsCookieOptions({maxAge:0}));
  // A new sign-in never starts behind the lock of the person who used this computer before, and drops the session held for them.
  clearScreenLock(target);
   return target;
  };
  if(demo?.portal){
   // A patient gets only a portal-audience token and no staff session cookies.
   const cookieName=patientCookieName(),portal=await serviceBearer(result.access_token,"portal");
   if(!cookieName||!portal.ok)return clear(NextResponse.redirect(redirectBase+"/login?error=demo",303));
   const landing=clear(NextResponse.redirect(redirectBase+(back??demo.home),303));
   landing.cookies.set(cookieName,portal.token,opsCookieOptions({maxAge}));
   return landing;
  }
  // Only the person whose sign-in ran out here returns to the page they were on; anybody else starts at their own first page.
  const signedIn=await claimsWithKeptKeys(result.access_token,{issuer:config.issuer,audience:config.clientId}).catch(()=>null) as {sub?:unknown}|null;
  const mark=personMark(config.clientSecret,signedIn?.sub);
  const kept=returnFor(request.cookies.get(RETURN_PAGE_COOKIE)?.value,request.cookies.get(LAST_PERSON_COOKIE)?.value,mark);
  const response=clear(NextResponse.redirect(redirectBase+(back??kept??demo?.home??"/workforce"),303));
  // The session this browser had until now ("Switch account", another person at the same computer) is not renewed again.
  const before=request.cookies.get(OPS_COOKIE.token)?.value;
  if(before)await reportSignOut(await claimsWithKeptKeys(before,{issuer:config.issuer,audience:config.clientId}).catch(()=>null));
  // The same for one that only rests here.
  else{const rested=await resumeSession(request,config).catch(()=>null);if(rested?.state==="renewed")await reportSignOut(rested.claims);}
  // Somebody signed in with their own account: what the reviewer left in this browser ends.
  if(!demo)response.cookies.set(OPS_COOKIE.reviewer,"",opsCookieOptions({maxAge:0}));
  if(demoLoginEnabled(process.env)&&demoReviewersOnly(process.env)){
   // Reviewers only: the issuer's signed word on how this sign-in was made decides, never the cookies of the browser alone.
   const claims=await claimsWithKeptKeys(result.access_token,{issuer:config.issuer,audience:config.clientId}).catch(()=>null);
   const proof=nextReviewerProof(config.clientSecret,claims,claims?sessionId(claims):null,request.cookies.get(OPS_COOKIE.reviewer)?.value);
   if(proof)response.cookies.set(OPS_COOKIE.reviewer,signReviewerProof(config.clientSecret,proof),proofCookieOptions(proof));
   else response.cookies.set(OPS_COOKIE.reviewer,"",opsCookieOptions({maxAge:0}));
  }
  response.cookies.set(LAST_PERSON_COOKIE,mark??"",opsCookieOptions({maxAge:mark?LAST_PERSON_SECONDS:0}));
  // Kept short on purpose: while the person works, the screen-lock address renews it after a new check of the account (lib/session-renewal.mjs).
  response.cookies.set(OPS_COOKIE.token,result.access_token,opsCookieOptions({sameSite:"strict",maxAge}));
  response.cookies.set(OPS_COOKIE.csrf,opsRandom(),opsCookieOptions({sameSite:"strict",httpOnly:false,maxAge:restSeconds(signedIn)}));
  keepResting(response,result.access_token,signedIn,opsCookieOptions);
  return response;
 }catch{return operationsSignInError(request,503,"operations_identity_unavailable",FLOW_COOKIES);}
}
