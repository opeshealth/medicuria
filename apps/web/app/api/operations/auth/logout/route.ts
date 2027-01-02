/**
 * Staff sign-out. It needs the page's own origin and form token, reports the end of the session so a copied token is not renewed, and clears every
 * session cookie.
 */
import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig,opsCookieOptions}
 from "../../../../../lib/operations-auth";
import {claimsWithKeptKeys} from "../../../../../lib/issuer-keys.mjs";
import {reportSignOut} from "../../../../../lib/session-renewal.mjs";
import {clearReturnPage} from "../../../../../lib/app-shell/return-page.mjs";
import {resumeSession} from "../../../../../lib/app-shell/resume-session";
import {clearScreenLock} from "../../../../../lib/app-shell/screen-lock-cookies";

/** Signs out. The browser is signed out also when the end of the session could not be reported. */
export async function POST(request:NextRequest){
 try{
  const config=opsConfig();
  if(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))
   return NextResponse.json({error:"csrf_denied"},{status:403});
  // The session is not renewed again, also not from a copy of it. The browser is signed out whatever the answer is.
  const token=request.cookies.get(OPS_COOKIE.token)?.value;
  const running=token?await claimsWithKeptKeys(token,{issuer:config.issuer,audience:config.clientId}).catch(()=>null):null;
  // A sign-in that rests (the device slept) is ended for good too.
  const rested=running?null:await resumeSession(request,config).catch(()=>null);
  await reportSignOut(running??(rested?.state==="renewed"?rested.claims:null));
  const response=NextResponse.json({signedOut:true},{status:200});
  for(const name of [OPS_COOKIE.token,OPS_COOKIE.csrf,OPS_COOKIE.state,OPS_COOKIE.verifier,OPS_COOKIE.reviewer])
   response.cookies.set(name,"",opsCookieOptions({maxAge:0,httpOnly:name!==OPS_COOKIE.csrf}));
  clearScreenLock(response);clearReturnPage(response,opsCookieOptions({maxAge:0}));
  return response;
 }catch{return NextResponse.json({error:"operations_identity_unavailable"},{status:503});}
}
