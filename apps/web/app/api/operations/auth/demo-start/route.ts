import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsBeginLogin,opsCheckOrigin,opsConfig,opsCookieDefaults} from "../../../../../lib/operations-auth";
import {demoLoginEnabled,demoRole} from "../../../../../lib/demo-login.mjs";

/** One-click demo sign-in: starts the ordinary OIDC code + PKCE flow with a login_hint. POST and same-origin only, so another site cannot sign a visitor in. */
export async function POST(request:NextRequest){
 if(!demoLoginEnabled(process.env))return NextResponse.json({error:"demo_login_disabled"},{status:404});
 try{
  if(!opsCheckOrigin(request,opsConfig()))return NextResponse.json({error:"csrf_denied"},{status:403});
  const role=demoRole((await request.formData()).get("role"));
  if(!role)return NextResponse.json({error:"unknown_demo_role"},{status:400});
  const response=await opsBeginLogin(role.persona);
  response.cookies.set(OPS_COOKIE.demoRole,role.id,{...opsCookieDefaults,maxAge:300});
  return response;
 }catch{return NextResponse.json({error:"operations_identity_unavailable"},{status:503});}
}
