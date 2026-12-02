import {operationsSignInError} from "../../../../../lib/auth-navigation-error.mjs";
import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsBeginLogin,opsCheckOrigin,opsConfig,opsCookieDefaults} from "../../../../../lib/operations-auth";
import {demoLoginEnabled,demoRole} from "../../../../../lib/demo-login.mjs";

/** One-click demo sign-in: starts the ordinary OIDC code + PKCE flow with a login_hint. POST and same-origin only, so another site cannot sign a visitor in. */
export async function POST(request:NextRequest){
 if(!demoLoginEnabled(process.env))return NextResponse.json({error:"demo_login_disabled"},{status:404});
 try{
  if(!opsCheckOrigin(request,opsConfig()))return operationsSignInError(request,403,"csrf_denied");
  const role=demoRole((await request.formData()).get("role"));
  if(!role)return operationsSignInError(request,400,"unknown_demo_role");
  const response=await opsBeginLogin(role.persona);
  response.cookies.set(OPS_COOKIE.demoRole,role.id,{...opsCookieDefaults,maxAge:300});
  return response;
 }catch{return operationsSignInError(request,503,"operations_identity_unavailable");}
}
