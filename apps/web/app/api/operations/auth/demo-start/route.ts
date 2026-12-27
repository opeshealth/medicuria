import {readBoundedForm} from "../../../../../lib/bounded-bytes.mjs";
import {operationsSignInError} from "../../../../../lib/auth-navigation-error.mjs";
import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsBeginLogin,opsCallback,opsChallenge,opsCheckOrigin,opsConfig,opsCookieOptions,opsRandom,opsRequestOrigin} from "../../../../../lib/operations-auth";
import {demoLoginEnabled,demoReviewersOnly,demoRole} from "../../../../../lib/demo-login.mjs";
import {isReviewerToken} from "../../../../../lib/app-shell/reviewer.mjs";
import {proofCookieOptions,readReviewerProof,signReviewerProof} from "../../../../../lib/app-shell/reviewer-proof.mjs";
import {claimsWithKeptKeys} from "../../../../../lib/issuer-keys.mjs";
import {sessionId} from "../../../../../lib/session-renewal.mjs";
import {issueSyntheticAuthCode,syntheticInProcessEnabled} from "../../../../../lib/synthetic-preview/oidc.mjs";

/** One-click demo sign-in: starts the ordinary OIDC code + PKCE flow with a login_hint. POST and same-origin only, so another site cannot sign a visitor in. */
export async function POST(request:NextRequest){
 if(!demoLoginEnabled(process.env))return NextResponse.json({error:"demo_login_disabled"},{status:404});
 try{
  const config=opsConfig();
  if(!opsCheckOrigin(request,config))return operationsSignInError(request,403,"csrf_denied");
  const sent=await readBoundedForm(request,4096),role=sent.ok?demoRole(sent.form.get("role"),demoReviewersOnly(process.env)):null;
  if(!role)return operationsSignInError(request,400,"unknown_demo_role");
  // Reviewers only: this browser must hold a running session, and the server's own proof that this very session began with a reviewer's password.
  const reviewersOnly=demoReviewersOnly(process.env);
  let kept:{sub:string;sid:string;exp:number}|null=null;
  if(reviewersOnly){
   const token=request.cookies.get(OPS_COOKIE.token)?.value;
   const session=token?await claimsWithKeptKeys(token,{issuer:config.issuer,audience:config.clientId}):null;
   const proof=session?readReviewerProof(config.clientSecret,request.cookies.get(OPS_COOKIE.reviewer)?.value,sessionId(session)):null;
   if(!proof||!session)return operationsSignInError(request,403,"reviewer_sign_in_required");
   // The proof never outlives the sign-in it was given for, however often the reviewer switches.
   kept={...proof,exp:Math.min(proof.exp,Number.isSafeInteger(session.session_end)?session.session_end:proof.exp)};
  }
  if(syntheticInProcessEnabled(process.env)){
   const state=opsRandom(),verifier=opsRandom();
   const code=issueSyntheticAuthCode({
    roleId:role.id,persona:role.persona,clientId:config.clientId,
    redirectUri:opsCallback(config),codeChallenge:opsChallenge(verifier)
   });
   const callbackUrl=new URL("/api/operations/auth/callback",opsRequestOrigin(request,config));
   callbackUrl.searchParams.set("code",code);
   callbackUrl.searchParams.set("state",state);
   const response=NextResponse.redirect(callbackUrl,303);
   response.cookies.set(OPS_COOKIE.state,state,opsCookieOptions({maxAge:300}));
   response.cookies.set(OPS_COOKIE.verifier,verifier,opsCookieOptions({maxAge:300}));
   response.cookies.set(OPS_COOKIE.demoRole,role.id,opsCookieOptions({maxAge:300}));
   return response;
  }
  const response=await opsBeginLogin(role.persona,role.id);
  // "Switch account" stays in the menu of the job the reviewer opens. A menu entry only: the same job accounts are on the sign-in page.
  if(kept)response.cookies.set(OPS_COOKIE.reviewer,signReviewerProof(config.clientSecret,kept),proofCookieOptions(kept));
  else if(isReviewerToken(request.cookies.get(OPS_COOKIE.token)?.value))response.cookies.set(OPS_COOKIE.reviewer,"1",opsCookieOptions());
  response.cookies.set(OPS_COOKIE.demoRole,role.id,opsCookieOptions({maxAge:300}));
  return response;
 }catch{return operationsSignInError(request,503,"operations_identity_unavailable");}
}
