import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig,opsCookieOptions}
 from "../../../../../lib/operations-auth";
import {clearScreenLock} from "../../../../../lib/app-shell/screen-lock-cookies";

export async function POST(request:NextRequest){
 try{
  const config=opsConfig();
  if(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))
   return NextResponse.json({error:"csrf_denied"},{status:403});
  const response=NextResponse.json({signedOut:true},{status:200});
  for(const name of [OPS_COOKIE.token,OPS_COOKIE.csrf,OPS_COOKIE.state,OPS_COOKIE.verifier,OPS_COOKIE.reviewer])
   response.cookies.set(name,"",opsCookieOptions({maxAge:0,httpOnly:name!==OPS_COOKIE.csrf}));
  clearScreenLock(response);
  return response;
 }catch{return NextResponse.json({error:"operations_identity_unavailable"},{status:503});}
}
