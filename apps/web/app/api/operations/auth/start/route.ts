/**
 * First step of staff sign-in: sends the browser to the sign-in service. The in-process branch is for the synthetic stack only and never runs where that
 * switch is off.
 */
import {NextRequest,NextResponse} from "next/server";
import {operationsSignInError} from "../../../../../lib/auth-navigation-error.mjs";
import {OPS_COOKIE,opsBeginLogin,opsCallback,opsChallenge,opsConfig,opsCookieOptions,opsRandom,opsRequestOrigin} from "../../../../../lib/operations-auth";
import {issueSyntheticAuthCode,syntheticInProcessEnabled} from "../../../../../lib/synthetic-preview/oidc.mjs";

/** Starts the sign-in. State and verifier are kept in short-lived cookies and checked by the callback. */
export async function GET(request:NextRequest){
 try{
  if(syntheticInProcessEnabled(process.env)){
   const config=opsConfig();
   const state=opsRandom(),verifier=opsRandom();
   const code=issueSyntheticAuthCode({
    roleId:"doctor",persona:"clinician",clientId:config.clientId,
    redirectUri:opsCallback(config),codeChallenge:opsChallenge(verifier)
   });
   const callbackUrl=new URL("/api/operations/auth/callback",opsRequestOrigin(request,config));
   callbackUrl.searchParams.set("code",code);
   callbackUrl.searchParams.set("state",state);
   const response=NextResponse.redirect(callbackUrl,302);
   response.cookies.set(OPS_COOKIE.state,state,opsCookieOptions({maxAge:300}));
   response.cookies.set(OPS_COOKIE.verifier,verifier,opsCookieOptions({maxAge:300}));
   response.cookies.set(OPS_COOKIE.demoRole,"doctor",opsCookieOptions({maxAge:300}));
   return response;
  }
  return await opsBeginLogin();
 }
 catch{return operationsSignInError(request,503,"operations_identity_unavailable");}
}
