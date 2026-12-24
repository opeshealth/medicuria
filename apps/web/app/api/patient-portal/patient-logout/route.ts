import {NextRequest,NextResponse} from "next/server";
import {opsCheckOrigin,opsConfig,opsCookieOptions} from "../../../../lib/operations-auth";
import {patientCookieName} from "../../../../lib/patient-portal/patient-policy";

/** Patient sign-out. POST only, from this site's own origin, with the header only this site's own script can send
 * (the same two checks the patient routes use for every change). It only expires the patient cookie in this browser:
 * the cookie holds a short-lived token (15 minutes at most) and there is no server-held patient session to revoke. */
function send(body:Record<string,unknown>,status:number){
 return NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
}
/** Expires the patient's cookie in this browser. */
export async function POST(request:NextRequest){
 try{
  const config=opsConfig();
  if(!opsCheckOrigin(request,config)||request.headers.get("x-requested-with")!=="synq-m18-patient")
   return send({error:"csrf_denied"},403);
  const response=send({signedOut:true},200);
  const cookieName=patientCookieName();
  // Expired with the same attributes the sign-in callback set it with (opsCookieOptions).
  if(cookieName)response.cookies.set(cookieName,"",opsCookieOptions({maxAge:0}));
  return response;
 }catch{return send({error:"operations_identity_unavailable"},503);}
}
